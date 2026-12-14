import type { FastifyInstance } from 'fastify';
import { config } from '../config';
import { timingSafeEqual } from '../lib/crypto';
import { handleWahaWebhook } from '../services/bot';

export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/webhooks/waha',
    { config: { rateLimit: { max: 3000, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (config.wahaWebhookSecret) {
        const header = request.headers['x-webhook-secret'];
        const provided = Array.isArray(header) ? header[0] : header;
        if (!provided || !timingSafeEqual(String(provided), config.wahaWebhookSecret)) {
          return reply.code(401).send({ error: 'Invalid webhook secret' });
        }
      }

      const body = request.body as Record<string, unknown> | null;
      if (!body || typeof body !== 'object' || typeof body.event !== 'string') {
        return reply.code(400).send({ error: 'Invalid webhook payload' });
      }

      // Acknowledge immediately: WAHA expects a fast 2xx response. AI replies can
      // take several seconds, and WAHA retries slow requests (which would cause
      // duplicate answers). Message dedupe by WAHA id protects against retries.
      setImmediate(() => {
        handleWahaWebhook(body).catch((err) => {
          request.log.error({ err }, 'WAHA webhook processing failed');
        });
      });

      return { ok: true };
    }
  );
}
