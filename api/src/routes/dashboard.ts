import type { FastifyInstance } from 'fastify';
import { db } from '../db';
import { requireTenant } from '../lib/context';
import { hasNvidiaAccess } from '../services/bot';

export async function dashboardRoutes(app: FastifyInstance): Promise<void> {
  app.get('/dashboard', { preHandler: app.authenticate }, async (request) => {
    const { tenant, settings } = await requireTenant(request);
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [
      conversations,
      newConversations,
      inbound24h,
      leads,
      newLeads,
      handoffs,
      unreadAgg,
      knowledgeCount,
      mediaCount,
      recentConversations,
    ] = await Promise.all([
      db.conversation.count({ where: { tenantId: tenant.id } }),
      db.conversation.count({ where: { tenantId: tenant.id, createdAt: { gte: since24h } } }),
      db.message.count({
        where: { tenantId: tenant.id, direction: 'in', createdAt: { gte: since24h } },
      }),
      db.lead.count({ where: { tenantId: tenant.id } }),
      db.lead.count({ where: { tenantId: tenant.id, status: 'new' } }),
      db.conversation.count({ where: { tenantId: tenant.id, handoff: true } }),
      db.conversation.aggregate({ where: { tenantId: tenant.id }, _sum: { unread: true } }),
      db.knowledgeEntry.count({ where: { tenantId: tenant.id } }),
      db.mediaAsset.count({ where: { tenantId: tenant.id } }),
      db.conversation.findMany({
        where: { tenantId: tenant.id },
        orderBy: { lastMessageAt: 'desc' },
        take: 5,
        select: {
          id: true,
          contactName: true,
          contactNumber: true,
          chatId: true,
          lastMessagePreview: true,
          lastMessageAt: true,
          unread: true,
          handoff: true,
          aiPaused: true,
        },
      }),
    ]);

    const aiReady = hasNvidiaAccess(settings);
    const checklist = [
      { key: 'profile', label: 'Add your business profile', done: Boolean(tenant.businessName && tenant.timezone) },
      { key: 'whatsapp', label: 'Connect your WhatsApp number', done: settings.wahaStatus === 'WORKING' },
      { key: 'knowledge', label: 'Add your FAQ, pricing and services', done: knowledgeCount > 0 },
      { key: 'media', label: 'Upload product photos or videos', done: mediaCount > 0 },
      { key: 'ai', label: 'Activate your NVIDIA AI assistant', done: aiReady },
    ];

    return {
      stats: {
        conversations,
        newConversations,
        inbound24h,
        leads,
        newLeads,
        handoffs,
        unread: unreadAgg._sum.unread || 0,
      },
      connection: {
        status: settings.wahaStatus,
        phone: settings.wahaPhone,
        pushName: settings.wahaPushName,
        session: settings.wahaSession,
      },
      ai: {
        enabled: settings.aiEnabled,
        hasKey: aiReady,
        model: settings.nvidiaModel,
      },
      setup: {
        complete: tenant.onboardingComplete,
        step: tenant.onboardingStep,
        checklist,
      },
      recentConversations,
    };
  });
}
