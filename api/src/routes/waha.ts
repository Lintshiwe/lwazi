import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../db';
import { requireTenant } from '../lib/context';
import { HttpError } from '../lib/http';
import { invalidateSessionStateCache, refreshSessionState } from '../services/bot';
import { WahaError, waha, type WahaSession } from '../services/waha';
import { normalizePhoneInput } from '../services/wa-extras';

const createGroupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  phones: z.array(z.string().trim().min(3).max(40)).min(1).max(20),
});

export interface NormalizedGroup {
  id: string;
  name: string;
  participantsCount: number | null;
}

export function normalizeGroups(raw: unknown): NormalizedGroup[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { groups?: unknown[] }).groups)
      ? (raw as { groups: unknown[] }).groups
      : [];
  return list
    .map((item): NormalizedGroup | null => {
      if (!item || typeof item !== 'object') return null;
      const g = item as Record<string, any>;
      const id =
        typeof g.id === 'string'
          ? g.id
          : typeof g.id?._serialized === 'string'
            ? g.id._serialized
            : typeof g.chatId === 'string'
              ? g.chatId
              : typeof g.jid === 'string'
                ? g.jid
                : '';
      if (!id) return null;
      const name = String(g.name || g.subject || g.title || 'Group').trim().slice(0, 100);
      const participantsCount =
        typeof g.participantsCount === 'number'
          ? g.participantsCount
          : Array.isArray(g.participants)
            ? g.participants.length
            : null;
      return { id, name, participantsCount };
    })
    .filter((g): g is NormalizedGroup => Boolean(g));
}

async function getSessionOrNull(name: string): Promise<WahaSession | null> {
  try {
    return await waha.getSession(name);
  } catch (err) {
    if (err instanceof WahaError && err.status === 404) return null;
    throw err;
  }
}

export async function wahaRoutes(app: FastifyInstance): Promise<void> {
  /** Start (or resume) this tenant's WhatsApp session. The dashboard Connect
   * button calls this, then polls /waha/status and /waha/qr. */
  app.post('/waha/connect', { preHandler: app.authenticate }, async (request) => {
    const { tenant, settings } = await requireTenant(request);
    const name = settings.wahaSession;

    let session = await getSessionOrNull(name);
    let created = false;

    if (!session) {
      session = await waha.createSession(name);
      created = true;
    } else if (session.status === 'FAILED') {
      // An expired QR leaves the session unusable; recreate it cleanly.
      try {
        await waha.logoutSession(name);
      } catch (err) {
        if (!(err instanceof WahaError && err.status === 404)) throw err;
      }
      session = await waha.createSession(name);
      created = true;
    } else if (session.status === 'STOPPED') {
      try {
        session = await waha.startSession(name);
      } catch {
        session = await waha.restartSession(name);
      }
    }

    await db.tenantSettings.update({
      where: { tenantId: tenant.id },
      data: { wahaStatus: session.status },
    });
    invalidateSessionStateCache(tenant.id);
    const state = await refreshSessionState(tenant.id, settings);

    return {
      ok: true,
      created,
      session: name,
      status: state.status,
      phone: state.phone,
      pushName: state.pushName,
    };
  });

  /** Live status + QR (when the session is waiting for a scan). */
  app.get('/waha/status', { preHandler: app.authenticate }, async (request) => {
    const { tenant, settings } = await requireTenant(request);
    const state = await refreshSessionState(tenant.id, settings);

    let qr: string | null = null;
    if (state.status === 'SCAN_QR_CODE') {
      try {
        qr = await waha.getQrDataUrl(settings.wahaSession);
      } catch {
        qr = null;
      }
    }

    return { session: settings.wahaSession, ...state, qr };
  });

  app.get('/waha/qr', { preHandler: app.authenticate }, async (request) => {
    const { tenant, settings } = await requireTenant(request);
    const state = await refreshSessionState(tenant.id, settings);
    if (state.status !== 'SCAN_QR_CODE') {
      return { status: state.status, qr: null, message: 'Session is not waiting for a QR scan' };
    }
    try {
      const qr = await waha.getQrDataUrl(settings.wahaSession);
      return { status: state.status, qr };
    } catch {
      return { status: state.status, qr: null, message: 'QR is not ready yet — try again in a moment' };
    }
  });

  app.post('/waha/restart', { preHandler: app.authenticate }, async (request) => {
    const { tenant, settings } = await requireTenant(request);
    const session = await waha.restartSession(settings.wahaSession);
    await db.tenantSettings.update({
      where: { tenantId: tenant.id },
      data: { wahaStatus: session.status },
    });
    invalidateSessionStateCache(tenant.id);
    const state = await refreshSessionState(tenant.id, settings);
    return { ok: true, session: settings.wahaSession, ...state };
  });

  app.post('/waha/disconnect', { preHandler: app.authenticate }, async (request) => {
    const { tenant, settings } = await requireTenant(request);
    try {
      await waha.logoutSession(settings.wahaSession);
    } catch (err) {
      if (!(err instanceof WahaError && err.status === 404)) throw err;
    }
    await db.tenantSettings.update({
      where: { tenantId: tenant.id },
      data: { wahaStatus: 'STOPPED', wahaPhone: null, wahaPushName: null },
    });
    invalidateSessionStateCache(tenant.id);
    return { ok: true, status: 'STOPPED' };
  });

  /** List WhatsApp groups on this tenant's linked account. */
  app.get('/waha/groups', { preHandler: app.authenticate }, async (request) => {
    const { tenant, settings } = await requireTenant(request);
    const state = await refreshSessionState(tenant.id, settings);
    if (state.status !== 'WORKING') {
      throw new HttpError(409, 'Connect your WhatsApp session to load groups');
    }
    const groups = normalizeGroups(await waha.getGroups(settings.wahaSession));
    return { groups };
  });

  /** Create a WhatsApp group after confirming every participant is on WhatsApp. */
  app.post('/waha/groups', { preHandler: app.authenticate }, async (request, reply) => {
    const input = createGroupSchema.parse(request.body || {});
    const { tenant, settings } = await requireTenant(request);
    const state = await refreshSessionState(tenant.id, settings);
    if (state.status !== 'WORKING') {
      throw new HttpError(409, 'Connect your WhatsApp session before creating a group');
    }
    const phones: string[] = [];
    for (const raw of input.phones) {
      const phone = normalizePhoneInput(raw);
      if (!phone) throw new HttpError(400, `Invalid phone number: ${raw}`);
      if (!phones.includes(phone)) phones.push(phone);
    }
    const invalid: string[] = [];
    for (const phone of phones) {
      const result = await waha.checkNumberExists(settings.wahaSession, phone);
      if (!result.numberExists) invalid.push(`+${phone}`);
    }
    if (invalid.length > 0) {
      throw new HttpError(400, `These numbers are not on WhatsApp: ${invalid.join(', ')}`);
    }
    const raw = await waha.createGroup(settings.wahaSession, input.name, phones);
    const obj = raw && typeof raw === 'object' ? ((raw as any).group ?? raw) : raw;
    const group = normalizeGroups(Array.isArray(obj) ? obj : [obj])[0] || null;
    return reply.code(201).send({ ok: true, group });
  });
}
