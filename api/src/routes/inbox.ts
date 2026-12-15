import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../db';
import { requireTenant } from '../lib/context';
import { HttpError } from '../lib/http';
import { endOwnerChat, refreshSessionState } from '../services/bot';
import {
  sendContactOutbound,
  sendLocationOutbound,
  sendOutbound,
  type OutboundContent,
} from '../services/delivery';
import { importChatHistory } from '../services/import';
import { normalizeButtons } from '../services/menu';
import { waha } from '../services/waha';
import { normalizePhoneInput } from '../services/wa-extras';
import { isOwnerHandoffReason, ownerChatStatus } from '../services/owner-relay';

const replySchema = z.object({
  type: z
    .enum(['text', 'image', 'video', 'audio', 'document', 'buttons', 'location', 'contact'])
    .default('text'),
  text: z.string().trim().max(4000).optional(),
  mediaId: z.string().trim().min(1).optional(),
  buttons: z
    .array(
      z.union([
        z.string(),
        z.object({ id: z.string().optional(), text: z.string().optional(), label: z.string().optional() }),
      ])
    )
    .max(3)
    .optional(),
  replyTo: z.string().trim().max(400).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  title: z.string().trim().max(200).optional(),
  address: z.string().trim().max(300).optional(),
  contactName: z.string().trim().max(120).optional(),
  contactPhone: z.string().trim().max(40).optional(),
  contactOrg: z.string().trim().max(120).optional(),
});

const aiToggleSchema = z.object({ paused: z.boolean() });
const phoneSchema = z.object({ phone: z.string().trim().min(3).max(40) });
const newConversationSchema = z.object({
  phone: z.string().trim().min(3).max(40),
  name: z.string().trim().max(120).optional(),
});
const reactionSchema = z.object({
  messageId: z.string().trim().min(1),
  emoji: z.string().trim().max(24),
});
const importSchema = z.object({
  limitChats: z.number().int().min(1).max(50).optional(),
  limitMessages: z.number().int().min(1).max(100).optional(),
});

interface StoredReaction {
  emoji: string;
  from: string;
  fromMe?: boolean;
}

export async function inboxRoutes(app: FastifyInstance): Promise<void> {
  async function requireWorkingSession(tenantId: string, settings: Parameters<typeof refreshSessionState>[1]) {
    const state = await refreshSessionState(tenantId, settings);
    if (state.status !== 'WORKING') {
      throw new HttpError(409, 'Connect your WhatsApp session before using this feature');
    }
    return state;
  }

  app.get('/inbox/conversations', { preHandler: app.authenticate }, async (request) => {
    const { tenant } = await requireTenant(request);
    const query = request.query as { q?: string };
    const search = (query.q || '').trim();

    const conversations = await db.conversation.findMany({
      where: {
        tenantId: tenant.id,
        ...(search
          ? {
              OR: [
                { contactName: { contains: search } },
                { contactNumber: { contains: search } },
                { lastMessagePreview: { contains: search } },
                { chatId: { contains: search } },
              ],
            }
          : {}),
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
    });

    const unread = await db.conversation.aggregate({
      where: { tenantId: tenant.id },
      _sum: { unread: true },
    });

    return { conversations, unread: unread._sum.unread || 0 };
  });

  /** Check whether a phone number is on WhatsApp before starting a chat. */
  app.post('/inbox/validate-number', { preHandler: app.authenticate }, async (request) => {
    const input = phoneSchema.parse(request.body || {});
    const { tenant, settings } = await requireTenant(request);
    const phone = normalizePhoneInput(input.phone);
    if (!phone) throw new HttpError(400, 'Enter a valid phone number with country code, e.g. +27 82 123 4567');

    await requireWorkingSession(tenant.id, settings);
    const result = await waha.checkNumberExists(settings.wahaSession, phone);
    return {
      phone,
      numberExists: Boolean(result.numberExists),
      chatId: result.chatId || null,
      pn: result.pn || null,
    };
  });

  /** Start a new conversation after validating the number with WhatsApp. */
  app.post('/inbox/conversations', { preHandler: app.authenticate }, async (request, reply) => {
    const input = newConversationSchema.parse(request.body || {});
    const { tenant, settings } = await requireTenant(request);
    const phone = normalizePhoneInput(input.phone);
    if (!phone) throw new HttpError(400, 'Enter a valid phone number with country code, e.g. +27 82 123 4567');

    await requireWorkingSession(tenant.id, settings);
    const result = await waha.checkNumberExists(settings.wahaSession, phone);
    if (!result.numberExists || (!result.chatId && !result.pn)) {
      throw new HttpError(400, 'This number is not on WhatsApp');
    }
    const chatId = (result.chatId || result.pn) as string;
    const contactName = input.name?.trim() || null;
    const existing = await db.conversation.findUnique({
      where: { tenantId_chatId: { tenantId: tenant.id, chatId } },
    });
    const conversation = await db.conversation.upsert({
      where: { tenantId_chatId: { tenantId: tenant.id, chatId } },
      create: {
        tenantId: tenant.id,
        chatId,
        contactName,
        contactNumber: phone,
        lastMessageAt: new Date(),
      },
      update: {
        ...(contactName ? { contactName } : {}),
        contactNumber: phone,
      },
    });
    return reply.code(existing ? 200 : 201).send({
      conversation,
      created: !existing,
      validation: { numberExists: true, chatId },
    });
  });

  /** Import recent chats + messages from WAHA into this tenant's inbox. */
  app.post('/inbox/import', { preHandler: app.authenticate }, async (request) => {
    const input = importSchema.parse(request.body || {});
    const { tenant, settings } = await requireTenant(request);
    await requireWorkingSession(tenant.id, settings);
    const summary = await importChatHistory({
      tenantId: tenant.id,
      session: settings.wahaSession,
      allowGroups: settings.groupsEnabled,
      limitChats: input.limitChats,
      limitMessages: input.limitMessages,
    });
    return { ok: true, ...summary };
  });

  app.get('/inbox/conversations/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const { tenant } = await requireTenant(request);

    const conversation = await db.conversation.findFirst({
      where: { id, tenantId: tenant.id },
      include: {
        leads: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!conversation) throw new HttpError(404, 'Conversation not found');

    const recent = await db.message.findMany({
      where: { conversationId: conversation.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    const messages = recent.reverse();

    if (conversation.unread > 0) {
      await db.conversation.update({ where: { id: conversation.id }, data: { unread: 0 } });
    }

    return { conversation: { ...conversation, unread: 0 }, messages };
  });

  app.post('/inbox/conversations/:id/read', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const { tenant } = await requireTenant(request);
    const result = await db.conversation.updateMany({
      where: { id, tenantId: tenant.id },
      data: { unread: 0 },
    });
    if (result.count === 0) throw new HttpError(404, 'Conversation not found');
    return { ok: true };
  });

  app.post('/inbox/conversations/:id/reply', { preHandler: app.authenticate }, async (request) => {
    const input = replySchema.parse(request.body || {});
    const { id } = request.params as { id: string };
    const { tenant, settings } = await requireTenant(request);

    const conversation = await db.conversation.findFirst({ where: { id, tenantId: tenant.id } });
    if (!conversation) throw new HttpError(404, 'Conversation not found');

    const text = (input.text || '').trim();
    const buttons = normalizeButtons(input.buttons);

    let replyTo: string | null = null;
    let replyPreview: string | null = null;
    if (input.replyTo) {
      const target = await db.message.findFirst({
        where: {
          tenantId: tenant.id,
          conversationId: conversation.id,
          OR: [{ wahaMessageId: input.replyTo }, { id: input.replyTo }],
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!target) throw new HttpError(400, 'The quoted message is no longer available');
      if (!target.wahaMessageId) throw new HttpError(400, 'This message cannot be quoted');
      replyTo = target.wahaMessageId;
      replyPreview = target.body || `[${target.type}]`;
    }

    const base = {
      tenantId: tenant.id,
      conversationId: conversation.id,
      chatId: conversation.chatId,
      session: settings.wahaSession,
      humanize: true,
      replyTo,
      replyPreview,
    };

    let messages;
    if (input.type === 'location') {
      if (input.latitude === undefined || input.longitude === undefined) {
        throw new HttpError(400, 'Latitude and longitude are required');
      }
      messages = await sendLocationOutbound({
        ...base,
        latitude: input.latitude,
        longitude: input.longitude,
        title: input.title || undefined,
        address: input.address || undefined,
      });
    } else if (input.type === 'contact') {
      if (!input.contactName || !input.contactPhone) {
        throw new HttpError(400, 'Contact name and phone number are required');
      }
      messages = await sendContactOutbound({
        ...base,
        contactName: input.contactName,
        contactPhone: input.contactPhone,
        contactOrg: input.contactOrg || undefined,
      });
    } else {
      let media: OutboundContent['media'] = null;
      if (['image', 'video', 'audio', 'document'].includes(input.type)) {
        if (!input.mediaId) throw new HttpError(400, `Choose a ${input.type} to send`);
        const asset = await db.mediaAsset.findFirst({
          where: { id: input.mediaId, tenantId: tenant.id },
        });
        if (!asset) throw new HttpError(404, 'Media asset not found');
        if (asset.kind !== input.type) throw new HttpError(400, `Selected media is not a ${input.type}`);
        media = {
          mediaId: asset.id,
          url: asset.url,
          mimetype: asset.mimetype,
          filename: asset.filename,
          kind: asset.kind as 'image' | 'video' | 'audio' | 'document',
          caption: asset.caption || undefined,
        };
      }

      if (input.type === 'text' && !text) throw new HttpError(400, 'Message text is required');
      if (input.type === 'buttons' && buttons.length === 0) {
        throw new HttpError(400, 'Add at least one quick-reply button');
      }

      messages = await sendOutbound({
        ...base,
        content: {
          text: text || (buttons.length ? 'Choose an option:' : ''),
          media,
          buttons: input.type === 'buttons' ? buttons : [],
        },
      });
    }

    // A manual agent reply takes over the chat so the AI does not talk over the agent.
    const updated = await db.conversation.update({
      where: { id: conversation.id },
      data: { aiPaused: true },
    });

    return { messages, conversation: { ...updated, unread: 0 } };
  });

  /** Send or remove a reaction on a message in this conversation. */
  app.post('/inbox/conversations/:id/reactions', { preHandler: app.authenticate }, async (request) => {
    const input = reactionSchema.parse(request.body || {});
    const { id } = request.params as { id: string };
    const { tenant, settings } = await requireTenant(request);

    const message = await db.message.findFirst({
      where: { id: input.messageId, tenantId: tenant.id, conversation: { id, tenantId: tenant.id } },
    });
    if (!message) throw new HttpError(404, 'Message not found');
    if (!message.wahaMessageId) throw new HttpError(400, 'This message cannot be reacted to');

    await waha.sendReaction(settings.wahaSession, message.wahaMessageId, input.emoji);

    let reactions: StoredReaction[] = [];
    try {
      const parsed = JSON.parse(message.reactions || '[]');
      if (Array.isArray(parsed)) reactions = parsed as StoredReaction[];
    } catch {
      reactions = [];
    }
    reactions = reactions.filter((r) => !r.fromMe && r.from !== 'me');
    if (input.emoji) reactions.push({ emoji: input.emoji, from: 'me', fromMe: true });

    const updated = await db.message.update({
      where: { id: message.id },
      data: { reactions: JSON.stringify(reactions) },
    });
    return { message: updated };
  });

  app.patch('/inbox/conversations/:id/ai', { preHandler: app.authenticate }, async (request) => {
    const input = aiToggleSchema.parse(request.body || {});
    const { id } = request.params as { id: string };
    const { tenant } = await requireTenant(request);

    const existing = await db.conversation.findFirst({ where: { id, tenantId: tenant.id } });
    if (!existing) throw new HttpError(404, 'Conversation not found');

    if (!input.paused && isOwnerHandoffReason(existing.handoffReason)) {
      const result = await endOwnerChat(tenant.id, existing.id);
      if (!result) throw new HttpError(404, 'Conversation not found');
      return { conversation: result.conversation };
    }

    const conversation = await db.conversation.update({
      where: { id: existing.id },
      data: input.paused
        ? { aiPaused: true }
        : { aiPaused: false, handoff: false, handoffReason: null },
    });
    return { conversation };
  });

  /** End the current owner relay chat (or remove a waiting customer) and activate the next in queue. */
  app.post('/inbox/conversations/:id/owner-chat/end', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const { tenant } = await requireTenant(request);
    const existing = await db.conversation.findFirst({ where: { id, tenantId: tenant.id } });
    if (!existing) throw new HttpError(404, 'Conversation not found');
    if (ownerChatStatus(existing.handoffReason) === 'none') {
      throw new HttpError(400, 'This conversation is not in the owner chat queue');
    }
    const result = await endOwnerChat(tenant.id, id);
    if (!result) throw new HttpError(404, 'Conversation not found');
    return result;
  });
}
