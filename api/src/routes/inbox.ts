import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../db';
import { requireTenant } from '../lib/context';
import { HttpError } from '../lib/http';
import { sendOutbound, type OutboundContent } from '../services/delivery';
import { normalizeButtons } from '../services/menu';

const replySchema = z.object({
  type: z.enum(['text', 'image', 'video', 'buttons']).default('text'),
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
});

const aiToggleSchema = z.object({ paused: z.boolean() });

export async function inboxRoutes(app: FastifyInstance): Promise<void> {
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
    let media: OutboundContent['media'] = null;

    if (input.type === 'image' || input.type === 'video') {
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
        kind: asset.kind === 'video' ? 'video' : 'image',
        caption: asset.caption || undefined,
      };
    }

    if (input.type === 'text' && !text) throw new HttpError(400, 'Message text is required');
    if (input.type === 'buttons' && buttons.length === 0) {
      throw new HttpError(400, 'Add at least one quick-reply button');
    }

    const messages = await sendOutbound({
      tenantId: tenant.id,
      conversationId: conversation.id,
      chatId: conversation.chatId,
      session: settings.wahaSession,
      content: {
        text: text || (buttons.length ? 'Choose an option:' : ''),
        media,
        buttons: input.type === 'buttons' ? buttons : [],
      },
      humanize: true,
    });

    // A manual agent reply takes over the chat so the AI does not talk over the agent.
    const updated = await db.conversation.update({
      where: { id: conversation.id },
      data: { aiPaused: true },
    });

    return { messages, conversation: { ...updated, unread: 0 } };
  });

  app.patch('/inbox/conversations/:id/ai', { preHandler: app.authenticate }, async (request) => {
    const input = aiToggleSchema.parse(request.body || {});
    const { id } = request.params as { id: string };
    const { tenant } = await requireTenant(request);

    const existing = await db.conversation.findFirst({ where: { id, tenantId: tenant.id } });
    if (!existing) throw new HttpError(404, 'Conversation not found');

    const conversation = await db.conversation.update({
      where: { id: existing.id },
      data: input.paused
        ? { aiPaused: true }
        : { aiPaused: false, handoff: false, handoffReason: null },
    });
    return { conversation };
  });
}
