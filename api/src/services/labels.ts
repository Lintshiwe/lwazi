import { db } from '../db';
import { LEAD_LABEL_PREFIX, LEAD_STATUS_COLORS, leadStatusLabelName } from './wa-extras';
import { waha } from './waha';

interface WahaLabel {
  id?: string;
  name?: string;
}

function labelList(raw: unknown): WahaLabel[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): WahaLabel | null => {
      if (typeof item === 'string') return { id: item };
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const id = typeof obj.id === 'string' ? obj.id : undefined;
        const name = typeof obj.name === 'string' ? obj.name : undefined;
        return id || name ? { id, name } : null;
      }
      return null;
    })
    .filter((l): l is WahaLabel => Boolean(l));
}

/**
 * Best-effort sync of a lead's status to a WhatsApp label on the linked chat.
 * Lwazi only touches labels starting with "Lwazi: "; any other labels on the
 * chat (added by the business owner in WhatsApp) are preserved.
 */
export async function syncLeadLabel(
  tenantId: string,
  conversationId: string | null | undefined,
  status: string
): Promise<void> {
  if (!conversationId) return;
  try {
    const settings = await db.tenantSettings.findUnique({ where: { tenantId } });
    if (!settings || !settings.labelsEnabled || settings.wahaStatus !== 'WORKING') return;

    const conversation = await db.conversation.findFirst({
      where: { id: conversationId, tenantId },
      select: { chatId: true },
    });
    if (!conversation) return;

    const session = settings.wahaSession;
    const targetName = leadStatusLabelName(status);
    let labels = labelList(await waha.getLabels(session));
    let target = labels.find((l) => l.name === targetName);
    if (!target) {
      await waha.createLabel(session, targetName, LEAD_STATUS_COLORS[status] || '#128c4a').catch(() => undefined);
      labels = labelList(await waha.getLabels(session));
      target = labels.find((l) => l.name === targetName);
    }
    if (!target?.id) return;

    const lwaziIds = new Set(
      labels
        .filter((l) => typeof l.name === 'string' && l.name.startsWith(LEAD_LABEL_PREFIX) && l.id)
        .map((l) => l.id as string)
    );

    const current = await waha.getChatLabels(session, conversation.chatId);
    const keep = labelList(current)
      .map((l) => l.id)
      .filter((id): id is string => Boolean(id) && !lwaziIds.has(id as string) && id !== target!.id);

    const ids = Array.from(new Set([...keep, target.id]));
    await waha.setChatLabels(session, conversation.chatId, ids);
  } catch (err) {
    console.warn(`[labels] Could not sync lead label for tenant ${tenantId}: ${(err as Error).message}`);
  }
}
