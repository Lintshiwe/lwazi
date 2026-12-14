import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../db';
import { requireTenant } from '../lib/context';
import { HttpError } from '../lib/http';

const knowledgeTypes = z.enum(['faq', 'pricing', 'service', 'hours', 'policy']);

const createSchema = z.object({
  type: knowledgeTypes.default('faq'),
  title: z.string().trim().min(1, 'Title is required').max(160),
  content: z.string().trim().min(1, 'Content is required').max(8000),
  tags: z.string().trim().max(400).optional(),
});

const updateSchema = createSchema.partial();

export async function knowledgeRoutes(app: FastifyInstance): Promise<void> {
  app.get('/knowledge', { preHandler: app.authenticate }, async (request) => {
    const { tenant } = await requireTenant(request);
    const entries = await db.knowledgeEntry.findMany({
      where: { tenantId: tenant.id },
      orderBy: [{ type: 'asc' }, { createdAt: 'desc' }],
    });
    return { entries };
  });

  app.post('/knowledge', { preHandler: app.authenticate }, async (request, reply) => {
    const input = createSchema.parse(request.body);
    const { tenant } = await requireTenant(request);
    const entry = await db.knowledgeEntry.create({
      data: {
        tenantId: tenant.id,
        type: input.type,
        title: input.title,
        content: input.content,
        tags: input.tags || null,
      },
    });
    return reply.code(201).send({ entry });
  });

  app.put('/knowledge/:id', { preHandler: app.authenticate }, async (request) => {
    const input = updateSchema.parse(request.body || {});
    const { id } = request.params as { id: string };
    const { tenant } = await requireTenant(request);

    const existing = await db.knowledgeEntry.findFirst({ where: { id, tenantId: tenant.id } });
    if (!existing) throw new HttpError(404, 'Knowledge entry not found');

    const entry = await db.knowledgeEntry.update({
      where: { id: existing.id },
      data: {
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.content !== undefined ? { content: input.content } : {}),
        ...(input.tags !== undefined ? { tags: input.tags || null } : {}),
      },
    });
    return { entry };
  });

  app.delete('/knowledge/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const { tenant } = await requireTenant(request);
    const result = await db.knowledgeEntry.deleteMany({ where: { id, tenantId: tenant.id } });
    if (result.count === 0) throw new HttpError(404, 'Knowledge entry not found');
    return { ok: true };
  });
}
