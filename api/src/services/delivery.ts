import type { Message } from '@prisma/client';
import { db } from '../db';
import { mediaAbsoluteUrl } from '../config';
import { normalizeButtons, type MenuButton } from './menu';
import { supportsNativeButtons, waha } from './waha';

export interface OutboundMedia {
  mediaId?: string;
  url: string; // relative /uploads/...
  mimetype: string;
  filename: string;
  kind: 'image' | 'video';
  caption?: string;
}

export interface OutboundContent {
  text?: string;
  media?: OutboundMedia | null;
  buttons?: MenuButton[];
}

export interface SendOutboundParams {
  tenantId: string;
  conversationId: string;
  chatId: string;
  session: string;
  content: OutboundContent;
  humanize?: boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Random human-like typing delay between 1.2s and 2.5s. */
export function typingDelayMs(): number {
  return 1200 + Math.floor(Math.random() * 1301);
}

async function safeStep(label: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.warn(`[delivery] ${label} failed: ${(err as Error).message}`);
  }
}

export function extractWahaMessageId(response: unknown): string | null {
  if (!response || typeof response !== 'object') return null;
  const res = response as Record<string, any>;
  const candidates = [
    res.id?._serialized,
    res.id,
    res.key?.id,
    res._data?.id?._serialized,
    res._data?.id,
    res._data?.key?.id,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.length > 0) return candidate;
    if (candidate && typeof candidate === 'object' && typeof candidate._serialized === 'string') {
      return candidate._serialized;
    }
  }
  return null;
}

export interface InteractiveResult {
  kind: 'buttons' | 'poll' | 'menu';
  response: unknown;
  meta: Record<string, unknown>;
}

/**
 * Send up to 3 quick replies with automatic fallback:
 * native buttons (WEBJS/WPP) -> poll -> numbered text menu.
 */
export async function deliverInteractive(
  session: string,
  chatId: string,
  body: string,
  buttonsInput: MenuButton[]
): Promise<InteractiveResult> {
  const buttons = normalizeButtons(buttonsInput);
  if (buttons.length === 0) throw new Error('No interactive options supplied');

  if (supportsNativeButtons()) {
    try {
      const response = await waha.sendButtons(session, chatId, body, buttons);
      return { kind: 'buttons', response, meta: { options: buttons, fallback: false } };
    } catch (err) {
      console.warn(`[delivery] Native buttons failed (${(err as Error).message}); falling back to poll.`);
    }
  }

  try {
    const pollTitle = (body.split('\n')[0] || 'Choose an option').slice(0, 120);
    const response = await waha.sendPoll(session, chatId, pollTitle, buttons.map((b) => b.text));
    return { kind: 'poll', response, meta: { options: buttons, fallback: true } };
  } catch (err) {
    console.warn(`[delivery] Poll fallback failed (${(err as Error).message}); using numbered text menu.`);
  }

  const lines = [
    body.trim(),
    '',
    ...buttons.map((b, i) => `${i + 1}. ${b.text}`),
    '',
    'Reply with the number of your choice.',
  ].filter((line, index) => line !== '' || index > 0);
  const response = await waha.sendText(session, chatId, lines.join('\n').trim());
  return { kind: 'menu', response, meta: { options: buttons, fallback: true } };
}

async function recordOutbound(params: {
  tenantId: string;
  conversationId: string;
  type: string;
  body?: string;
  mediaUrl?: string;
  mediaId?: string;
  wahaMessageId?: string | null;
  meta?: Record<string, unknown>;
}): Promise<Message> {
  const message = await db.message.create({
    data: {
      tenantId: params.tenantId,
      conversationId: params.conversationId,
      direction: 'out',
      type: params.type,
      body: params.body?.trim() || null,
      mediaUrl: params.mediaUrl || null,
      mediaId: params.mediaId || null,
      wahaMessageId: params.wahaMessageId || null,
      meta: params.meta ? JSON.stringify(params.meta) : null,
    },
  });

  const preview =
    params.body?.trim().slice(0, 160) ||
    (params.type === 'image' ? 'Photo' : params.type === 'video' ? 'Video' : 'Menu');
  await db.conversation
    .update({
      where: { id: params.conversationId },
      data: { lastMessageAt: new Date(), lastMessagePreview: preview },
    })
    .catch(() => undefined);

  return message;
}

async function setPendingMenu(conversationId: string, buttons: MenuButton[]): Promise<void> {
  await db.conversation
    .update({
      where: { id: conversationId },
      data: { pendingMenu: buttons.length ? JSON.stringify(buttons) : null },
    })
    .catch(() => undefined);
}

/**
 * Send text, image, video and/or quick-reply buttons in a humanised sequence:
 * sendSeen -> startTyping -> random 1.2-2.5s delay -> send -> stopTyping.
 * Every outbound message is persisted for the tenant inbox.
 */
export async function sendOutbound(params: SendOutboundParams): Promise<Message[]> {
  const { tenantId, conversationId, chatId, session } = params;
  const text = (params.content.text || '').trim();
  const media = params.content.media || null;
  const buttons = normalizeButtons(params.content.buttons);
  const humanize = params.humanize !== false;

  if (!text && !media && buttons.length === 0) {
    throw new Error('Nothing to send');
  }

  if (humanize) {
    await safeStep('sendSeen', () => waha.sendSeen(session, chatId));
    await safeStep('startTyping', () => waha.startTyping(session, chatId));
    await sleep(typingDelayMs());
  }

  const created: Message[] = [];
  try {
    if (media) {
      const file = {
        url: mediaAbsoluteUrl(media.url),
        mimetype: media.mimetype,
        filename: media.filename,
      };
      const caption = text || media.caption || undefined;
      const response =
        media.kind === 'video'
          ? await waha.sendVideo(session, chatId, file, caption, true)
          : await waha.sendImage(session, chatId, file, caption);

      created.push(
        await recordOutbound({
          tenantId,
          conversationId,
          type: media.kind,
          body: caption,
          mediaUrl: media.url,
          mediaId: media.mediaId,
          wahaMessageId: extractWahaMessageId(response),
          meta: { mimetype: media.mimetype, filename: media.filename },
        })
      );

      if (buttons.length > 0) {
        const followUp = 'Choose an option below.';
        const interactive = await deliverInteractive(session, chatId, followUp, buttons);
        await setPendingMenu(conversationId, buttons);
        created.push(
          await recordOutbound({
            tenantId,
            conversationId,
            type: interactive.kind,
            body: followUp,
            wahaMessageId: extractWahaMessageId(interactive.response),
            meta: { ...interactive.meta, followUpAfterMedia: true },
          })
        );
      }
      return created;
    }

    if (buttons.length > 0) {
      const body = text || 'Choose an option:';
      const interactive = await deliverInteractive(session, chatId, body, buttons);
      await setPendingMenu(conversationId, buttons);
      created.push(
        await recordOutbound({
          tenantId,
          conversationId,
          type: interactive.kind === 'buttons' ? 'buttons' : 'menu',
          body,
          wahaMessageId: extractWahaMessageId(interactive.response),
          meta: { ...interactive.meta, originalKind: interactive.kind },
        })
      );
      return created;
    }

    const response = await waha.sendText(session, chatId, text);
    created.push(
      await recordOutbound({
        tenantId,
        conversationId,
        type: 'text',
        body: text,
        wahaMessageId: extractWahaMessageId(response),
      })
    );
    return created;
  } finally {
    if (humanize) {
      await safeStep('stopTyping', () => waha.stopTyping(session, chatId));
    }
  }
}
