import type { Message } from '@prisma/client';
import { db } from '../db';
import { mediaAbsoluteUrl } from '../config';
import { formatMenuOption, normalizeButtons, type MenuButton } from './menu';
import { supportsNativeButtons, waha } from './waha';
import { previewForType } from './wa-extras';

export interface OutboundMedia {
  mediaId?: string;
  url: string; // relative /uploads/...
  mimetype: string;
  filename: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  caption?: string;
}

export interface OutboundContent {
  text?: string;
  media?: OutboundMedia | null;
  mediaList?: OutboundMedia[] | null;
  buttons?: MenuButton[];
  menuHeader?: string | null;
  menuFooter?: string | null;
}

export interface SendOutboundParams {
  tenantId: string;
  conversationId: string;
  chatId: string;
  session: string;
  content: OutboundContent;
  humanize?: boolean;
  replyTo?: string | null;
  replyPreview?: string | null;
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

export interface MenuDecorations {
  header?: string | null;
  footer?: string | null;
}

/**
 * Send up to 12 menu options with automatic fallback:
 * native buttons (WEBJS/WPP, at most 3 options without links) -> poll
 * (options without links) -> numbered text menu with clickable links.
 */
export async function deliverInteractive(
  session: string,
  chatId: string,
  body: string,
  buttonsInput: MenuButton[],
  replyTo?: string | null,
  decorations: MenuDecorations = {}
): Promise<InteractiveResult> {
  const buttons = normalizeButtons(buttonsInput);
  if (buttons.length === 0) throw new Error('No interactive options supplied');
  const header = decorations.header?.trim() || '';
  const footer = decorations.footer?.trim() || '';

  if (buttons.length <= 3 && supportsNativeButtons()) {
    try {
      const nativeButtons = buttons.map((b) => ({
        ...b,
        text: `${b.icon ? `${b.icon} ` : ''}${b.text}`.slice(0, 60),
      }));
      const response = await waha.sendButtons(session, chatId, body, nativeButtons);
      return {
        kind: 'buttons',
        response,
        meta: { options: buttons, fallback: false, ...(header ? { header } : {}), ...(footer ? { footer } : {}) },
      };
    } catch (err) {
      console.warn(`[delivery] Native buttons failed (${(err as Error).message}); falling back to poll.`);
    }
  }

  if (buttons.length <= 12) {
    try {
      const firstLine = body.split('\n').map((line) => line.trim()).find(Boolean) || 'Choose an option';
      const pollTitle = (header || firstLine).slice(0, 120);
      const options = buttons.map((b) => `${b.icon ? `${b.icon} ` : ''}${b.text}`.slice(0, 100));
      const response = await waha.sendPoll(session, chatId, pollTitle, options);
      return {
        kind: 'poll',
        response,
        meta: { options: buttons, fallback: true, ...(header ? { header } : {}), ...(footer ? { footer } : {}) },
      };
    } catch (err) {
      console.warn(`[delivery] Poll fallback failed (${(err as Error).message}); using numbered text menu.`);
    }
  }

  const lines = [body.trim(), '', ...(header ? [header, ''] : []), ...buttons.map((b, i) => formatMenuOption(b, i)), '', 'Reply with the number of your choice.', ...(footer ? ['', footer] : [])];
  const response = await waha.sendText(session, chatId, lines.join('\n').trim(), replyTo || undefined);
  return {
    kind: 'menu',
    response,
    meta: { options: buttons, fallback: true, ...(header ? { header } : {}), ...(footer ? { footer } : {}) },
  };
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
  ack?: string | null;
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
      ack: params.ack === undefined ? 'SERVER' : params.ack,
      ackUpdatedAt: params.ack === null ? null : new Date(),
    },
  });

  const preview = previewForType(params.type, params.body);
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

function replyMeta(replyTo?: string | null, replyPreview?: string | null): Record<string, unknown> {
  if (!replyTo) return {};
  return {
    replyTo,
    ...(replyPreview ? { replyPreview: replyPreview.slice(0, 240) } : {}),
  };
}

/**
 * Send text, media (image, video, voice note, document) and/or quick-reply buttons
 * in a humanised sequence:
 * sendSeen -> startTyping -> random 1.2-2.5s delay -> send -> stopTyping.
 * Every outbound message is persisted for the tenant inbox.
 */
export async function sendOutbound(params: SendOutboundParams): Promise<Message[]> {
  const { tenantId, conversationId, chatId, session } = params;
  const text = (params.content.text || '').trim();
  const media = params.content.media || null;
  const buttons = normalizeButtons(params.content.buttons);
  const humanize = params.humanize !== false;
  const replyTo = params.replyTo || null;
  const reply = replyMeta(replyTo, params.replyPreview);

  const mediaList = (params.content.mediaList || []).filter(Boolean);
  if (!text && !media && mediaList.length === 0 && buttons.length === 0) {
    throw new Error('Nothing to send');
  }

  if (humanize) {
    await safeStep('sendSeen', () => waha.sendSeen(session, chatId));
    await safeStep('startTyping', () => waha.startTyping(session, chatId));
    await sleep(typingDelayMs());
  }

  const created: Message[] = [];
  try {
    if (mediaList.length > 0) {
      for (let index = 0; index < mediaList.length; index += 1) {
        const item = mediaList[index];
        const file = {
          url: mediaAbsoluteUrl(item.url),
          mimetype: item.mimetype,
          filename: item.filename,
        };
        if (item.kind === 'audio') {
          const response = await waha.sendVoice(session, chatId, file);
          created.push(
            await recordOutbound({
              tenantId,
              conversationId,
              type: 'audio',
              mediaUrl: item.url,
              mediaId: item.mediaId,
              wahaMessageId: extractWahaMessageId(response),
              meta: { mimetype: item.mimetype, filename: item.filename, batchIndex: index },
            })
          );
        } else {
          const caption = item.caption || undefined;
          const response =
            item.kind === 'video'
              ? await waha.sendVideo(session, chatId, file, caption, true)
              : item.kind === 'document'
                ? await waha.sendFile(session, chatId, file, caption)
                : await waha.sendImage(session, chatId, file, caption);
          created.push(
            await recordOutbound({
              tenantId,
              conversationId,
              type: item.kind,
              body: caption,
              mediaUrl: item.url,
              mediaId: item.mediaId,
              wahaMessageId: extractWahaMessageId(response),
              meta: { mimetype: item.mimetype, filename: item.filename, batchIndex: index },
            })
          );
        }
        if (index < mediaList.length - 1) await sleep(350);
      }

      if (buttons.length > 0) {
        const followUp = text || 'Choose an option below.';
        const interactive = await deliverInteractive(session, chatId, followUp, buttons, null, {
          header: params.content.menuHeader,
          footer: params.content.menuFooter,
        });
        await setPendingMenu(conversationId, buttons);
        created.push(
          await recordOutbound({
            tenantId,
            conversationId,
            type: interactive.kind === 'buttons' ? 'buttons' : 'menu',
            body: followUp,
            wahaMessageId: extractWahaMessageId(interactive.response),
            meta: { ...interactive.meta, followUpAfterMedia: true, mediaBatch: mediaList.length },
          })
        );
      } else if (text) {
        const followUp = await waha.sendText(session, chatId, text, replyTo || undefined);
        created.push(
          await recordOutbound({
            tenantId,
            conversationId,
            type: 'text',
            body: text,
            wahaMessageId: extractWahaMessageId(followUp),
            meta: { ...reply, followUpAfterMedia: true },
          })
        );
      }
      return created;
    }

    if (media) {
      const file = {
        url: mediaAbsoluteUrl(media.url),
        mimetype: media.mimetype,
        filename: media.filename,
      };

      if (media.kind === 'audio') {
        const response = await waha.sendVoice(session, chatId, file, replyTo || undefined);
        created.push(
          await recordOutbound({
            tenantId,
            conversationId,
            type: 'audio',
            mediaUrl: media.url,
            mediaId: media.mediaId,
            wahaMessageId: extractWahaMessageId(response),
            meta: { mimetype: media.mimetype, filename: media.filename, ...reply },
          })
        );
        if (text) {
          const followUp = await waha.sendText(session, chatId, text, replyTo || undefined);
          created.push(
            await recordOutbound({
              tenantId,
              conversationId,
              type: 'text',
              body: text,
              wahaMessageId: extractWahaMessageId(followUp),
              meta: { ...reply },
            })
          );
        }
      } else {
        const caption = text || media.caption || undefined;
        const response =
          media.kind === 'video'
            ? await waha.sendVideo(session, chatId, file, caption, true, replyTo || undefined)
            : media.kind === 'document'
              ? await waha.sendFile(session, chatId, file, caption, replyTo || undefined)
              : await waha.sendImage(session, chatId, file, caption, replyTo || undefined);

        created.push(
          await recordOutbound({
            tenantId,
            conversationId,
            type: media.kind,
            body: caption,
            mediaUrl: media.url,
            mediaId: media.mediaId,
            wahaMessageId: extractWahaMessageId(response),
            meta: { mimetype: media.mimetype, filename: media.filename, ...reply },
          })
        );
      }

      if (buttons.length > 0) {
        const followUp = 'Choose an option below.';
        const interactive = await deliverInteractive(session, chatId, followUp, buttons, null, {
          header: params.content.menuHeader,
          footer: params.content.menuFooter,
        });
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
      const interactive = await deliverInteractive(session, chatId, body, buttons, replyTo, {
        header: params.content.menuHeader,
        footer: params.content.menuFooter,
      });
      await setPendingMenu(conversationId, buttons);
      created.push(
        await recordOutbound({
          tenantId,
          conversationId,
          type: interactive.kind === 'buttons' ? 'buttons' : 'menu',
          body,
          wahaMessageId: extractWahaMessageId(interactive.response),
          meta: { ...interactive.meta, originalKind: interactive.kind, ...reply },
        })
      );
      return created;
    }

    const response = await waha.sendText(session, chatId, text, replyTo || undefined);
    created.push(
      await recordOutbound({
        tenantId,
        conversationId,
        type: 'text',
        body: text,
        wahaMessageId: extractWahaMessageId(response),
        meta: { ...reply },
      })
    );
    return created;
  } finally {
    if (humanize) {
      await safeStep('stopTyping', () => waha.stopTyping(session, chatId));
    }
  }
}

export interface StructuredOutboundParams {
  tenantId: string;
  conversationId: string;
  chatId: string;
  session: string;
  humanize?: boolean;
  replyTo?: string | null;
  replyPreview?: string | null;
}

export async function sendLocationOutbound(
  params: StructuredOutboundParams & {
    latitude: number;
    longitude: number;
    title?: string;
    address?: string;
  }
): Promise<Message[]> {
  const { tenantId, conversationId, chatId, session } = params;
  const humanize = params.humanize !== false;
  if (humanize) {
    await safeStep('sendSeen', () => waha.sendSeen(session, chatId));
    await safeStep('startTyping', () => waha.startTyping(session, chatId));
    await sleep(typingDelayMs());
  }
  try {
    const response = await waha.sendLocation(
      session,
      chatId,
      {
        latitude: params.latitude,
        longitude: params.longitude,
        title: params.title,
        address: params.address,
      },
      params.replyTo || undefined
    );
    return [
      await recordOutbound({
        tenantId,
        conversationId,
        type: 'location',
        body: params.title || params.address || 'Location',
        wahaMessageId: extractWahaMessageId(response),
        meta: {
          latitude: params.latitude,
          longitude: params.longitude,
          title: params.title || null,
          address: params.address || null,
          ...replyMeta(params.replyTo, params.replyPreview),
        },
      }),
    ];
  } finally {
    if (humanize) await safeStep('stopTyping', () => waha.stopTyping(session, chatId));
  }
}

export async function sendContactOutbound(
  params: StructuredOutboundParams & {
    contactName: string;
    contactPhone: string;
    contactOrg?: string;
  }
): Promise<Message[]> {
  const { tenantId, conversationId, chatId, session } = params;
  const humanize = params.humanize !== false;
  if (humanize) {
    await safeStep('sendSeen', () => waha.sendSeen(session, chatId));
    await safeStep('startTyping', () => waha.startTyping(session, chatId));
    await sleep(typingDelayMs());
  }
  try {
    const response = await waha.sendContacts(
      session,
      chatId,
      [
        {
          fullName: params.contactName,
          phoneNumber: params.contactPhone,
          organization: params.contactOrg,
        },
      ],
      params.replyTo || undefined
    );
    return [
      await recordOutbound({
        tenantId,
        conversationId,
        type: 'contact',
        body: params.contactName,
        wahaMessageId: extractWahaMessageId(response),
        meta: {
          fullName: params.contactName,
          phoneNumber: params.contactPhone,
          organization: params.contactOrg || null,
          ...replyMeta(params.replyTo, params.replyPreview),
        },
      }),
    ];
  } finally {
    if (humanize) await safeStep('stopTyping', () => waha.stopTyping(session, chatId));
  }
}
