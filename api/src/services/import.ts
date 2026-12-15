import { db } from '../db';
import { chatIsSupported, phoneFromChatId } from '../types';
import { extractWahaMessageId } from './delivery';
import { waha } from './waha';
import { mapImportedType, normalizeAck, previewForType } from './wa-extras';

interface RawChat {
  id?: unknown;
  chatId?: unknown;
  jid?: unknown;
  name?: unknown;
  subject?: unknown;
  title?: unknown;
}

function asArray(raw: unknown): any[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    for (const key of ['chats', 'messages', 'data', 'items']) {
      if (Array.isArray(obj[key])) return obj[key] as any[];
    }
  }
  return [];
}

function chatIdOf(item: any): string | null {
  const candidates = [item?.id, item?.chatId, item?.jid, item?.id?._serialized];
  for (const c of candidates) {
    if (typeof c === 'string' && c.includes('@')) return c;
    if (c && typeof c === 'object' && typeof c._serialized === 'string') return c._serialized;
  }
  return null;
}

function chatNameOf(item: any): string | null {
  for (const c of [item?.name, item?.subject, item?.title, item?.pushName]) {
    if (typeof c === 'string' && c.trim()) return c.trim().slice(0, 100);
  }
  return null;
}

function inferRawType(msg: any): string {
  const direct = msg?.type ?? msg?._data?.type;
  if (typeof direct === 'string' && direct.trim()) return direct.toLowerCase();
  const message = msg?._data?.message || msg?.message || {};
  const keys = Object.keys(message);
  if (keys.some((k) => /imageMessage/i.test(k))) return 'image';
  if (keys.some((k) => /videoMessage/i.test(k))) return 'video';
  if (keys.some((k) => /audioMessage|pttMessage/i.test(k))) return 'audio';
  if (keys.some((k) => /documentMessage/i.test(k))) return 'document';
  if (keys.some((k) => /locationMessage/i.test(k))) return 'location';
  if (keys.some((k) => /contactMessage|contactsArrayMessage/i.test(k))) return 'contact';
  return msg?.hasMedia ? 'image' : 'text';
}

function timestampOf(msg: any): Date | null {
  const raw = msg?.timestamp ?? msg?._data?.messageTimestamp;
  const num = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof num !== 'number' || !Number.isFinite(num) || num <= 0) return null;
  const ms = num > 1e12 ? num : num > 1e10 ? num : num * 1000;
  const date = new Date(ms);
  return date.getFullYear() >= 2000 && date.getTime() <= Date.now() + 60_000 ? date : null;
}

export interface ImportSummary {
  importedMessages: number;
  importedConversations: number;
  skipped: number;
  chatsChecked: number;
}

/** Import recent WhatsApp chats and their messages from WAHA into the tenant inbox. */
export async function importChatHistory(params: {
  tenantId: string;
  session: string;
  allowGroups: boolean;
  limitChats?: number;
  limitMessages?: number;
}): Promise<ImportSummary> {
  const { tenantId, session, allowGroups } = params;
  const limitChats = Math.min(Math.max(params.limitChats || 20, 1), 50);
  const limitMessages = Math.min(Math.max(params.limitMessages || 50, 1), 100);

  let overview: unknown;
  try {
    overview = await waha.getChatsOverview(session, limitChats);
  } catch {
    overview = await waha.getChats(session, limitChats);
  }
  const chats = asArray(overview).slice(0, limitChats);

  const summary: ImportSummary = {
    importedMessages: 0,
    importedConversations: 0,
    skipped: 0,
    chatsChecked: 0,
  };

  for (const chat of chats) {
    const chatId = chatIdOf(chat);
    if (!chatId || !chatId.includes('@')) continue;
    if (chatId.endsWith('@newsletter')) continue;
    if (!chatIsSupported(chatId, allowGroups)) continue;
    const isGroup = chatId.endsWith('@g.us');
    const name = chatNameOf(chat);
    summary.chatsChecked += 1;

    const existing = await db.conversation.findUnique({
      where: { tenantId_chatId: { tenantId, chatId } },
      select: { id: true, contactName: true },
    });
    const contactNumber = isGroup || chatId.endsWith('@lid') ? null : phoneFromChatId(chatId);
    const conversation = existing
      ? await db.conversation.update({
          where: { id: existing.id },
          data: {
            ...(isGroup ? { isGroup: true } : {}),
            ...(name && (isGroup || !existing.contactName) ? { contactName: name } : {}),
            ...(contactNumber ? { contactNumber } : {}),
          },
        })
      : await db.conversation.create({
          data: {
            tenantId,
            chatId,
            contactName: name,
            contactNumber,
            isGroup,
            lastMessageAt: new Date(),
          },
        });
    if (!existing) summary.importedConversations += 1;

    let rawMessages: unknown;
    try {
      rawMessages = await waha.getChatMessages(session, chatId, limitMessages);
    } catch (err) {
      console.warn(`[import] Could not fetch messages for ${chatId}: ${(err as Error).message}`);
      continue;
    }
    const messages = asArray(rawMessages);
    let latestAt: Date | null = null;
    let latestPreview: string | null = null;

    for (const msg of messages) {
      const wahaMessageId = extractWahaMessageId(msg);
      if (!wahaMessageId) {
        summary.skipped += 1;
        continue;
      }
      const fromMe = msg?.fromMe === true || msg?._data?.key?.fromMe === true;
      const rawType = inferRawType(msg);
      const mapped = mapImportedType(rawType, Boolean(msg?.hasMedia));
      if (mapped === 'system') {
        summary.skipped += 1;
        continue;
      }
      const type = ['image', 'video', 'audio', 'document', 'location', 'contact'].includes(mapped)
        ? mapped
        : 'text';
      const body = String(msg?.body || msg?.caption || msg?.text || '').trim();
      const createdAt = timestampOf(msg) || new Date();
      const ack = fromMe ? normalizeAck(msg?.ack, msg?.ackName) || 'SERVER' : null;
      const meta: Record<string, unknown> = { imported: true, rawType: rawType.slice(0, 40) };

      try {
        await db.message.create({
          data: {
            tenantId,
            conversationId: conversation.id,
            direction: fromMe ? 'out' : 'in',
            type,
            body: body || (type !== 'text' ? `[${type}]` : null),
            wahaMessageId,
            meta: JSON.stringify(meta),
            ack,
            ackUpdatedAt: fromMe ? createdAt : null,
            reactions: '[]',
            createdAt,
          },
        });
        summary.importedMessages += 1;
        if (!latestAt || createdAt > latestAt) {
          latestAt = createdAt;
          latestPreview = previewForType(type, body);
        }
      } catch (err) {
        if ((err as { code?: string }).code === 'P2002') {
          summary.skipped += 1;
        } else {
          console.warn(`[import] Skipped message ${wahaMessageId}: ${(err as Error).message}`);
          summary.skipped += 1;
        }
      }
    }

    if (latestAt) {
      await db.conversation
        .update({
          where: { id: conversation.id },
          data: { lastMessageAt: latestAt, lastMessagePreview: latestPreview },
        })
        .catch(() => undefined);
    }
  }

  return summary;
}

