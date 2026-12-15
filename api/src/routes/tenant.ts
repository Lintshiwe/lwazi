import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { INDUSTRY_TEMPLATES, renderTemplateMessage } from '../data/templates';
import { db } from '../db';
import { requireTenant } from '../lib/context';
import { encryptSecret } from '../lib/crypto';
import { HttpError } from '../lib/http';
import { AI_MODELS } from '../services/ai';
import { normalizeButtons, normalizeUrl } from '../services/menu';
import { seedDemoMedia } from '../services/demo-media';
import { normalizePhoneInput } from '../services/wa-extras';
import { getOwnerRelayConfig, updateOwnerRelayConfig } from '../services/owner-relay-store';
import { publicTenant } from '../types';
import { config } from '../config';

const hoursDaySchema = z.object({
  open: z.string().trim().max(10).default('09:00'),
  close: z.string().trim().max(10).default('17:00'),
  closed: z.boolean().default(false),
});

const updateTenantSchema = z.object({
  businessName: z.string().trim().min(1).max(120).optional(),
  ownerName: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  industry: z.string().trim().max(80).nullable().optional(),
  website: z.string().trim().max(300).nullable().optional(),
  operatingHours: z.record(hoursDaySchema).optional(),
  onboardingStep: z.number().int().min(1).max(4).optional(),
  onboardingComplete: z.boolean().optional(),
});

const updateSettingsSchema = z.object({
  aiEnabled: z.boolean().optional(),
  handoffEnabled: z.boolean().optional(),
  groupsEnabled: z.boolean().optional(),
  labelsEnabled: z.boolean().optional(),
  ownerWhatsApp: z.string().trim().max(40).nullable().optional(),
  ownerRelayEnabled: z.boolean().optional(),
  nvidiaApiKey: z.string().trim().min(8).max(200).optional(),
  clearNvidiaKey: z.boolean().optional(),
  nvidiaModel: z.string().trim().min(1).max(120).optional(),
  welcomeMessage: z.string().trim().max(1000).nullable().optional(),
  menuHeader: z.string().trim().max(200).nullable().optional(),
  menuFooter: z.string().trim().max(300).nullable().optional(),
  welcomeButtons: z
    .array(
      z.union([
        z.string(),
        z.object({
          id: z.string().optional(),
          text: z.string().optional(),
          label: z.string().optional(),
          icon: z.string().max(16).optional(),
          url: z.string().max(400).optional(),
        }),
      ])
    )
    .max(12)
    .optional(),
});

const DAY_KEYS = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);

export async function tenantRoutes(app: FastifyInstance): Promise<void> {
  app.get('/tenant', { preHandler: app.authenticate }, async (request) => {
    const { tenant, settings } = await requireTenant(request);
    return { tenant: publicTenant(tenant, settings) };
  });

  app.put('/tenant', { preHandler: app.authenticate }, async (request) => {
    const input = updateTenantSchema.parse(request.body || {});
    const { tenant, settings } = await requireTenant(request);

    if (input.timezone) {
      try {
        new Intl.DateTimeFormat('en-ZA', { timeZone: input.timezone });
      } catch {
        throw new HttpError(400, 'Invalid timezone. Use an IANA name such as Africa/Johannesburg.');
      }
    }

    let website: string | null | undefined;
    if (input.website !== undefined) {
      if (!input.website) website = null;
      else {
        const clean = normalizeUrl(input.website);
        if (!clean) throw new HttpError(400, 'Enter a valid website URL (for example https://example.co.za).');
        website = clean;
      }
    }

    let operatingHours: string | undefined;
    if (input.operatingHours) {
      const cleaned: Record<string, { open: string; close: string; closed: boolean }> = {};
      for (const [key, value] of Object.entries(input.operatingHours)) {
        if (DAY_KEYS.has(key)) cleaned[key] = value;
      }
      operatingHours = JSON.stringify(cleaned);
    }

    const updated = await db.tenant.update({
      where: { id: tenant.id },
      data: {
        ...(input.businessName !== undefined ? { businessName: input.businessName } : {}),
        ...(input.ownerName !== undefined ? { ownerName: input.ownerName || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.industry !== undefined ? { industry: input.industry || null } : {}),
        ...(website !== undefined ? { website } : {}),
        ...(operatingHours !== undefined ? { operatingHours } : {}),
        ...(input.onboardingStep !== undefined ? { onboardingStep: input.onboardingStep } : {}),
        ...(input.onboardingComplete !== undefined ? { onboardingComplete: input.onboardingComplete } : {}),
      },
    });

    return { tenant: publicTenant(updated, settings) };
  });

  app.put('/tenant/settings', { preHandler: app.authenticate }, async (request) => {
    const input = updateSettingsSchema.parse(request.body || {});
    const { tenant, settings } = await requireTenant(request);

    // Validate the private owner/customer-care number before writing other settings.
    if (input.ownerWhatsApp !== undefined || input.ownerRelayEnabled !== undefined) {
      const current = getOwnerRelayConfig(tenant.id);
      let nextPhone = current.ownerWhatsApp;
      let nextEnabled = current.enabled;
      if (input.ownerWhatsApp !== undefined) {
        if (!input.ownerWhatsApp) {
          nextPhone = null;
          nextEnabled = false;
        } else {
          const digits = normalizePhoneInput(input.ownerWhatsApp);
          if (!digits) {
            throw new HttpError(400, 'Enter a valid customer care WhatsApp number with country code, e.g. +27 82 123 4567');
          }
          // South African local numbers starting with 0 are stored in international form.
          nextPhone = digits.length === 10 && digits.startsWith('0') ? `27${digits.slice(1)}` : digits;
          if (input.ownerRelayEnabled === undefined) nextEnabled = true;
        }
      }
      if (input.ownerRelayEnabled !== undefined) {
        if (input.ownerRelayEnabled && !nextPhone) {
          throw new HttpError(400, 'Add a customer care WhatsApp number before enabling WhatsApp requests');
        }
        nextEnabled = input.ownerRelayEnabled;
      }
      updateOwnerRelayConfig(tenant.id, { ownerWhatsApp: nextPhone, enabled: nextEnabled });
    }

    const data: Record<string, unknown> = {};
    if (input.aiEnabled !== undefined) data.aiEnabled = input.aiEnabled;
    if (input.handoffEnabled !== undefined) data.handoffEnabled = input.handoffEnabled;
    if (input.groupsEnabled !== undefined) data.groupsEnabled = input.groupsEnabled;
    if (input.labelsEnabled !== undefined) data.labelsEnabled = input.labelsEnabled;
    if (input.nvidiaModel !== undefined) data.nvidiaModel = input.nvidiaModel;
    if (input.welcomeMessage !== undefined) data.welcomeMessage = input.welcomeMessage || null;
    if (input.menuHeader !== undefined) data.menuHeader = input.menuHeader || null;
    if (input.menuFooter !== undefined) data.menuFooter = input.menuFooter || null;
    if (input.welcomeButtons !== undefined) {
      for (const option of input.welcomeButtons) {
        if (option && typeof option === 'object' && typeof option.url === 'string' && option.url.trim()) {
          if (!normalizeUrl(option.url)) {
            throw new HttpError(400, 'One of the menu links is not a valid URL. Use a full http(s) link or a domain like example.co.za.');
          }
        }
      }
      data.welcomeButtons = JSON.stringify(normalizeButtons(input.welcomeButtons));
    }
    if (input.clearNvidiaKey) {
      data.nvidiaApiKey = null;
    } else if (input.nvidiaApiKey) {
      data.nvidiaApiKey = encryptSecret(input.nvidiaApiKey);
    }

    const updated = await db.tenantSettings.update({ where: { tenantId: tenant.id }, data });
    return { tenant: publicTenant(tenant, updated) };
  });

  app.get('/ai/models', { preHandler: app.authenticate }, async (request) => {
    const { settings } = await requireTenant(request);
    return {
      models: AI_MODELS,
      defaultModel: config.nvidiaModel,
      platformKeyAvailable: Boolean(config.nvidiaApiKey),
      hasTenantKey: Boolean(settings.nvidiaApiKey),
      selectedModel: settings.nvidiaModel,
    };
  });

  app.get('/templates', { preHandler: app.authenticate }, async () => {
    return {
      templates: Object.values(INDUSTRY_TEMPLATES).map((template) => ({
        key: template.key,
        name: template.name,
        description: template.description,
        welcomeMessage: template.welcomeMessage,
        welcomeButtons: template.welcomeButtons,
        knowledgeCount: template.knowledge.length,
        knowledge: template.knowledge,
      })),
    };
  });

  app.post('/tenant/templates/:key/apply', { preHandler: app.authenticate }, async (request) => {
    const { key } = request.params as { key: string };
    const template = INDUSTRY_TEMPLATES[key];
    if (!template) throw new HttpError(404, 'Unknown industry template');
    const { tenant, settings } = await requireTenant(request);

    const existing = await db.knowledgeEntry.findMany({
      where: { tenantId: tenant.id },
      select: { title: true },
    });
    const titles = new Set(existing.map((entry) => entry.title.toLowerCase()));
    const toCreate = template.knowledge.filter((entry) => !titles.has(entry.title.toLowerCase()));

    const welcomeMessage = renderTemplateMessage(template.welcomeMessage, tenant.businessName);

    const [, updatedSettings] = await db.$transaction([
      db.knowledgeEntry.createMany({
        data: toCreate.map((entry) => ({
          tenantId: tenant.id,
          type: entry.type,
          title: entry.title,
          content: entry.content,
          tags: entry.tags,
        })),
      }),
      db.tenantSettings.update({
        where: { tenantId: tenant.id },
        data: {
          welcomeMessage,
          welcomeButtons: JSON.stringify(normalizeButtons(template.welcomeButtons)),
        },
      }),
      db.tenant.update({
        where: { id: tenant.id },
        data: { industry: tenant.industry || template.key },
      }),
    ]);

    await seedDemoMedia(tenant.id, template.key).catch((err) => {
      console.warn(`[demo] seed failed for ${tenant.id}: ${(err as Error).message}`);
    });

    const updatedTenant = await db.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
    return {
      tenant: publicTenant(updatedTenant, updatedSettings),
      added: toCreate.length,
      skipped: template.knowledge.length - toCreate.length,
    };
  });
}
