import type { FastifyInstance } from 'fastify';
import { db } from '../db';
import { requireTenant } from '../lib/context';
import { refreshSessionState } from '../services/bot';
import { WahaError, waha, type WahaSession } from '../services/waha';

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
    return { ok: true, status: 'STOPPED' };
  });
}
