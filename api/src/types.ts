import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Tenant, TenantSettings } from '@prisma/client';
import { normalizeButtons, type MenuButton } from './services/menu';
import { getOwnerRelayConfig } from './services/owner-relay-store';

export interface JwtPayload {
  tenantId: string;
  email: string;
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtPayload;
    user: JwtPayload;
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export interface PublicSettings {
  wahaSession: string;
  wahaStatus: string;
  wahaPhone: string | null;
  wahaPushName: string | null;
  aiEnabled: boolean;
  nvidiaModel: string;
  hasNvidiaKey: boolean;
  welcomeMessage: string | null;
  welcomeButtons: MenuButton[];
  menuHeader: string | null;
  menuFooter: string | null;
  handoffEnabled: boolean;
  groupsEnabled: boolean;
  labelsEnabled: boolean;
  ownerWhatsApp: string | null;
  ownerRelayEnabled: boolean;
}

export function publicSettings(settings: TenantSettings): PublicSettings {
  const ownerRelay = getOwnerRelayConfig(settings.tenantId);
  return {
    wahaSession: settings.wahaSession,
    wahaStatus: settings.wahaStatus,
    wahaPhone: settings.wahaPhone,
    wahaPushName: settings.wahaPushName,
    aiEnabled: settings.aiEnabled,
    nvidiaModel: settings.nvidiaModel,
    hasNvidiaKey: Boolean(settings.nvidiaApiKey),
    welcomeMessage: settings.welcomeMessage,
    welcomeButtons: normalizeButtons(parseJson<unknown>(settings.welcomeButtons, [])),
    menuHeader: settings.menuHeader,
    menuFooter: settings.menuFooter,
    handoffEnabled: settings.handoffEnabled,
    groupsEnabled: settings.groupsEnabled,
    labelsEnabled: settings.labelsEnabled,
    ownerWhatsApp: ownerRelay.ownerWhatsApp,
    ownerRelayEnabled: ownerRelay.enabled,
  };
}

export function publicTenant(tenant: Tenant, settings: TenantSettings) {
  return {
    id: tenant.id,
    email: tenant.email,
    businessName: tenant.businessName,
    ownerName: tenant.ownerName,
    phone: tenant.phone,
    timezone: tenant.timezone,
    industry: tenant.industry,
    website: tenant.website,
    operatingHours: parseJson<Record<string, { open: string; close: string; closed: boolean }>>(
      tenant.operatingHours,
      {}
    ),
    onboardingStep: tenant.onboardingStep,
    onboardingComplete: tenant.onboardingComplete,
    createdAt: tenant.createdAt,
    settings: publicSettings(settings),
  };
}

export function chatIsSupported(chatId: string | undefined | null, allowGroups = false): boolean {
  if (!chatId) return false;
  if (chatId === 'status@broadcast') return false;
  if (chatId.endsWith('@broadcast')) return false;
  if (chatId.endsWith('@g.us') && !allowGroups) return false;
  return true;
}

export function phoneFromChatId(chatId: string): string | null {
  const at = chatId.indexOf('@');
  if (at <= 0) return null;
  const raw = chatId.slice(0, at);
  return /^\d{6,20}$/.test(raw) ? raw : null;
}
