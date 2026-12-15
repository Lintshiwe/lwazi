import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { db } from '../db';
import { requireTenant } from '../lib/context';
import { HttpError } from '../lib/http';
import { syncLeadLabel } from '../services/labels';

const leadStatus = z.enum(['new', 'contacted', 'won', 'lost']);
const leadSource = z.enum(['whatsapp', 'ai', 'manual']);

const createSchema = z.object({
  name: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(60).optional(),
  email: z.string().trim().max(200).optional(),
  interest: z.string().trim().max(400).optional(),
  notes: z.string().trim().max(2000).optional(),
  status: leadStatus.optional(),
  source: leadSource.optional(),
  conversationId: z.string().trim().optional(),
});

const updateSchema = createSchema.partial();

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export async function leadsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/leads', { preHandler: app.authenticate }, async (request) => {
    const { tenant } = await requireTenant(request);
    const query = request.query as { status?: string; q?: string };
    const search = (query.q || '').trim();

    const where: Prisma.LeadWhereInput = { tenantId: tenant.id };
    if (query.status && leadStatus.safeParse(query.status).success) where.status = query.status;
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { phone: { contains: search } },
        { email: { contains: search } },
        { interest: { contains: search } },
      ];
    }

    const leads = await db.lead.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        conversation: { select: { chatId: true, contactName: true } },
      },
    });
    return { leads };
  });

  app.get('/leads/export.csv', { preHandler: app.authenticate }, async (request, reply) => {
    const { tenant } = await requireTenant(request);
    const leads = await db.lead.findMany({
      where: { tenantId: tenant.id },
      orderBy: { createdAt: 'desc' },
    });

    const headers = ['ID', 'Name', 'Phone', 'Email', 'Interest', 'Notes', 'Status', 'Source', 'Created at'];
    const rows = leads.map((lead) =>
      [
        lead.id,
        lead.name,
        lead.phone,
        lead.email,
        lead.interest,
        lead.notes,
        lead.status,
        lead.source,
        lead.createdAt.toISOString(),
      ]
        .map(csvCell)
        .join(',')
    );
    const csv = [headers.map(csvCell).join(','), ...rows].join('\r\n');
    const date = new Date().toISOString().slice(0, 10);

    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="leads-${date}.csv"`)
      .send(`\uFEFF${csv}`);
  });

  app.post('/leads', { preHandler: app.authenticate }, async (request, reply) => {
    const input = createSchema.parse(request.body || {});
    const { tenant } = await requireTenant(request);

    if (input.conversationId) {
      const conversation = await db.conversation.findFirst({
        where: { id: input.conversationId, tenantId: tenant.id },
        select: { id: true },
      });
      if (!conversation) throw new HttpError(404, 'Conversation not found');
    }

    const lead = await db.lead.create({
      data: {
        tenantId: tenant.id,
        conversationId: input.conversationId || null,
        name: input.name || null,
        phone: input.phone || null,
        email: input.email || null,
        interest: input.interest || null,
        notes: input.notes || null,
        status: input.status || 'new',
        source: input.source || 'manual',
      },
    });
    void syncLeadLabel(tenant.id, lead.conversationId, lead.status);
    return reply.code(201).send({ lead });
  });

  app.patch('/leads/:id', { preHandler: app.authenticate }, async (request) => {
    const input = updateSchema.parse(request.body || {});
    const { id } = request.params as { id: string };
    const { tenant } = await requireTenant(request);

    const existing = await db.lead.findFirst({ where: { id, tenantId: tenant.id } });
    if (!existing) throw new HttpError(404, 'Lead not found');

    if (input.conversationId) {
      const conversation = await db.conversation.findFirst({
        where: { id: input.conversationId, tenantId: tenant.id },
        select: { id: true },
      });
      if (!conversation) throw new HttpError(404, 'Conversation not found');
    }

    const lead = await db.lead.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.interest !== undefined ? { interest: input.interest || null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.source !== undefined ? { source: input.source } : {}),
        ...(input.conversationId !== undefined
          ? { conversationId: input.conversationId || null }
          : {}),
      },
    });
    if (input.status !== undefined || input.conversationId !== undefined) {
      void syncLeadLabel(tenant.id, lead.conversationId, lead.status);
    }
    return { lead };
  });

  app.delete('/leads/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const { tenant } = await requireTenant(request);
    const result = await db.lead.deleteMany({ where: { id, tenantId: tenant.id } });
    if (result.count === 0) throw new HttpError(404, 'Lead not found');
    return { ok: true };
  });
}
