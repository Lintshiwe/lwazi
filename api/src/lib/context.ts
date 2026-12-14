import type { Tenant, TenantSettings } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { db } from '../db';
import { HttpError } from './http';

/** Load the authenticated tenant and settings, enforcing ownership from the JWT. */
export async function requireTenant(
  request: FastifyRequest
): Promise<{ tenant: Tenant; settings: TenantSettings }> {
  const tenantId = request.user?.tenantId;
  if (!tenantId) throw new HttpError(401, 'Authentication required');

  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    include: { settings: true },
  });
  if (!tenant || !tenant.settings) throw new HttpError(401, 'Account no longer exists');

  const { settings, ...rest } = tenant;
  return { tenant: rest as Tenant, settings };
}
