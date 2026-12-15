import fs from 'node:fs';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { Prisma } from '@prisma/client';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { config } from './config';
import { db } from './db';
import { HttpError } from './lib/http';
import { authRoutes } from './routes/auth';
import { dashboardRoutes } from './routes/dashboard';
import { inboxRoutes } from './routes/inbox';
import { knowledgeRoutes } from './routes/knowledge';
import { leadsRoutes } from './routes/leads';
import { mediaRoutes } from './routes/media';
import { tenantRoutes } from './routes/tenant';
import { wahaRoutes } from './routes/waha';
import { webhookRoutes } from './routes/webhooks';
import { WahaError } from './services/waha';

export async function buildServer() {
  if (config.isProd && config.jwtSecret === 'dev-insecure-secret-change-me') {
    throw new Error('JWT_SECRET must be set to a strong random value in production');
  }

  const app = Fastify({
    logger: {
      level: config.isProd ? 'info' : 'info',
    },
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
  });

  await app.register(cors, {
    origin: config.corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await app.register(jwt, { secret: config.jwtSecret });
  await app.register(rateLimit, {
    max: 600,
    timeWindow: '1 minute',
    keyGenerator: (request) => request.ip,
  });
  await app.register(multipart, {
    limits: {
      fileSize: config.maxUploadMb * 1024 * 1024,
      files: 1,
      fields: 10,
    },
  });

  fs.mkdirSync(config.uploadDir, { recursive: true });
  await app.register(fastifyStatic, {
    root: config.uploadDir,
    prefix: '/uploads/',
    cacheControl: true,
    maxAge: '30d',
  });

  app.decorate(
    'authenticate',
    async function (request: FastifyRequest, reply: FastifyReply): Promise<void> {
      try {
        await request.jwtVerify();
      } catch {
        await reply.code(401).send({ error: 'Authentication required' });
      }
    }
  );

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('X-Frame-Options', 'DENY');
    return payload;
  });

  app.get('/api/health', async (_request, reply) => {
    try {
      await db.$queryRaw`SELECT 1`;
      return {
        status: 'ok',
        time: new Date().toISOString(),
        aiConfigured: Boolean(config.nvidiaApiKey),
        engine: config.wahaEngine,
      };
    } catch (err) {
      app.log.error({ err }, 'Health check failed');
      return reply.code(503).send({ status: 'degraded' });
    }
  });

  app.setNotFoundHandler((_request, reply) => {
    return reply.code(404).send({ error: 'Not found' });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send({
        error: error.message,
        ...(error.details !== undefined ? { details: error.details } : {}),
      });
    }
    if (error instanceof WahaError) {
      request.log.error({ err: error }, 'WAHA request failed');
      return reply.code(502).send({
        error: 'WhatsApp gateway error',
        detail: error.message.slice(0, 400),
      });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        return reply.code(409).send({ error: 'A record with these details already exists' });
      }
      if (error.code === 'P2025') {
        return reply.code(404).send({ error: 'Record not found' });
      }
    }

    const message = error instanceof Error ? error.message : 'Unexpected error';
    const statusCode = (error as { statusCode?: number }).statusCode;
    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send({ error: message });
    }

    request.log.error({ err: error }, 'Unhandled request error');
    return reply.code(500).send({
      error: config.isProd ? 'Internal server error' : message,
    });
  });

  await app.register(authRoutes, { prefix: '/api' });
  await app.register(tenantRoutes, { prefix: '/api' });
  await app.register(wahaRoutes, { prefix: '/api' });
  await app.register(knowledgeRoutes, { prefix: '/api' });
  await app.register(mediaRoutes, { prefix: '/api' });
  await app.register(inboxRoutes, { prefix: '/api' });
  await app.register(leadsRoutes, { prefix: '/api' });
  await app.register(dashboardRoutes, { prefix: '/api' });
  await app.register(webhookRoutes, { prefix: '/api' });

  return app;
}

async function main(): Promise<void> {
  const app = await buildServer();
  await app.listen({ port: config.port, host: config.host });

  if (!config.nvidiaApiKey) {
    app.log.warn(
      'NVIDIA_API_KEY is not set. Tenants must paste their own NVIDIA key in the dashboard before the AI can reply.'
    );
  }
  if (!config.wahaApiKey) {
    app.log.warn('WAHA_API_KEY is empty — WAHA API calls will be unauthenticated.');
  }

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    app.log.info(`${signal} received, shutting down`);
    await app.close().catch(() => undefined);
    await db.$disconnect().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Failed to start API:', err);
    process.exit(1);
  });
}
