import fs from 'fs';
import path from 'path';
import { config } from '../config';

export interface OwnerRelayConfig {
  /** Normalised digits of the private owner / customer-care WhatsApp number. */
  ownerWhatsApp: string | null;
  /** True when WhatsApp session requests should be sent to the number above. */
  enabled: boolean;
}

interface RelayStoreFile {
  [tenantId: string]: OwnerRelayConfig;
}

function storeFilePath(): string {
  if (process.env.OWNER_RELAY_STORE) return process.env.OWNER_RELAY_STORE;
  // Sibling of the public uploads directory: inside the persistent /app/data volume in Docker.
  return path.resolve(config.uploadDir, '..', 'data', 'owner-relay.json');
}

function readStore(): RelayStoreFile {
  try {
    const raw = fs.readFileSync(storeFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as RelayStoreFile) : {};
  } catch {
    return {};
  }
}

function writeStore(data: RelayStoreFile): void {
  const target = storeFilePath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, target);
}

export function getOwnerRelayConfig(tenantId: string): OwnerRelayConfig {
  const stored = readStore()[tenantId];
  const ownerWhatsApp = stored?.ownerWhatsApp || null;
  return {
    ownerWhatsApp,
    enabled: Boolean(stored?.enabled && ownerWhatsApp),
  };
}

export function updateOwnerRelayConfig(
  tenantId: string,
  patch: Partial<OwnerRelayConfig>
): OwnerRelayConfig {
  const store = readStore();
  const current = getOwnerRelayConfig(tenantId);
  const ownerWhatsApp =
    patch.ownerWhatsApp !== undefined ? patch.ownerWhatsApp || null : current.ownerWhatsApp;
  const enabled =
    patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled;
  const next: OwnerRelayConfig = {
    ownerWhatsApp,
    enabled: Boolean(enabled && ownerWhatsApp),
  };
  if (!next.ownerWhatsApp && !next.enabled) {
    delete store[tenantId];
  } else {
    store[tenantId] = next;
  }
  writeStore(store);
  return next;
}
