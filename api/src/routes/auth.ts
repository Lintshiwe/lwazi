import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../db';
import { requireTenant } from '../lib/context';
import { HttpError } from '../lib/http';
import { publicTenant } from '../types';
import { seedDemoMedia } from '../services/demo-media';

function businessNameFromEmail(email: string): string {
  const local = email.split('@')[0] || '';
  const name = local
    .replace(/[._-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return name || 'My business';
}

const emailSchema = z
  .string()
  .trim()
  .email()
  .max(200)
  .transform((value) => value.toLowerCase());

const registerSchema = z.object({
  email: emailSchema,
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
  businessName: z.string().trim().max(120).optional(),
  ownerName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/auth/register',
    { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const input = registerSchema.parse(request.body);
      const existing = await db.tenant.findUnique({ where: { email: input.email } });
      if (existing) throw new HttpError(409, 'An account with this email already exists');

      const passwordHash = await bcrypt.hash(input.password, 10);
      const { tenant, settings } = await db.$transaction(async (tx) => {
        const created = await tx.tenant.create({
          data: {
            email: input.email,
            passwordHash,
            businessName: input.businessName || businessNameFromEmail(input.email),
            ownerName: input.ownerName || null,
            phone: input.phone || null,
            onboardingStep: 1,
          },
        });
        const createdSettings = await tx.tenantSettings.create({
          data: {
            tenantId: created.id,
            wahaSession: `tenant_${created.id}`,
          },
        });
        return { tenant: created, settings: createdSettings };
      });

      await seedDemoMedia(tenant.id).catch(() => 0);
      const token = app.jwt.sign({ tenantId: tenant.id, email: tenant.email }, { expiresIn: '30d' });
      return reply.code(201).send({ token, tenant: publicTenant(tenant, settings) });
    }
  );

  app.post(
    '/auth/login',
    { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } },
    async (request) => {
      const input = loginSchema.parse(request.body);
      const tenant = await db.tenant.findUnique({
        where: { email: input.email },
        include: { settings: true },
      });
      if (!tenant || !tenant.settings) throw new HttpError(401, 'Invalid email or password');
      const ok = await bcrypt.compare(input.password, tenant.passwordHash);
      if (!ok) throw new HttpError(401, 'Invalid email or password');

      const { settings, ...rest } = tenant;
      const token = app.jwt.sign({ tenantId: tenant.id, email: tenant.email }, { expiresIn: '30d' });
      return { token, tenant: publicTenant(rest, settings) };
    }
  );

  app.get('/auth/me', { preHandler: app.authenticate }, async (request) => {
    const { tenant, settings } = await requireTenant(request);
    return { tenant: publicTenant(tenant, settings) };
  });

  app.post('/auth/logout', { preHandler: app.authenticate }, async () => ({ ok: true }));
}
