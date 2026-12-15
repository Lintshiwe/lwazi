import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { config } from '../config';
import { db } from '../db';
import { requireTenant } from '../lib/context';
import { HttpError } from '../lib/http';
import { kindFromMime } from '../services/wa-extras';

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
  'audio/wav': '.wav',
  'audio/webm': '.webm',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/csv': '.csv',
  'text/plain': '.txt',
  'application/zip': '.zip',
};

function fieldValue(fields: Record<string, any> | undefined, name: string): string {
  const field = fields?.[name];
  if (!field) return '';
  const value = Array.isArray(field) ? field[0] : field;
  if (typeof value?.value === 'string') return value.value;
  return '';
}

export async function mediaRoutes(app: FastifyInstance): Promise<void> {
  app.get('/media', { preHandler: app.authenticate }, async (request) => {
    const { tenant } = await requireTenant(request);
    const assets = await db.mediaAsset.findMany({
      where: { tenantId: tenant.id },
      orderBy: { createdAt: 'desc' },
    });
    return { assets };
  });

  app.post('/media', { preHandler: app.authenticate }, async (request, reply) => {
    const { tenant } = await requireTenant(request);
    const file = await request.file();
    if (!file) throw new HttpError(400, 'No file uploaded');
    if (file.fieldname !== 'file') throw new HttpError(400, 'Upload the file in a field named "file"');

    const mimetype = (file.mimetype || '').toLowerCase();
    const ext = MIME_EXTENSIONS[mimetype];
    if (!ext) {
      throw new HttpError(
        400,
        'Unsupported file type. Upload images (JPEG, PNG, WebP), video (MP4), audio (OGG, MP3, M4A, WAV), PDF/Office documents, CSV, TXT or ZIP.'
      );
    }

    const buffer = await file.toBuffer();
    const maxBytes = config.maxUploadMb * 1024 * 1024;
    if (buffer.length === 0) throw new HttpError(400, 'The uploaded file is empty');
    if (buffer.length > maxBytes) {
      throw new HttpError(413, `File is larger than the ${config.maxUploadMb} MB limit`);
    }

    const kind = kindFromMime(mimetype);
    if (!kind) throw new HttpError(400, 'Unsupported file type');
    const originalName = path.basename(file.filename || `upload${ext}`).slice(0, 200);
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    const tenantDir = path.join(config.uploadDir, tenant.id);
    await fs.mkdir(tenantDir, { recursive: true });
    await fs.writeFile(path.join(tenantDir, filename), buffer);

    const caption = fieldValue(file.fields, 'caption').trim().slice(0, 400) || null;
    const tags = fieldValue(file.fields, 'tags').trim().slice(0, 400) || null;
    const url = `/uploads/${tenant.id}/${filename}`;

    const asset = await db.mediaAsset.create({
      data: {
        tenantId: tenant.id,
        url,
        filename,
        originalName,
        mimetype,
        kind,
        size: buffer.length,
        caption,
        tags,
      },
    });

    return reply.code(201).send({ asset });
  });

  app.delete('/media/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const { tenant } = await requireTenant(request);
    const asset = await db.mediaAsset.findFirst({ where: { id, tenantId: tenant.id } });
    if (!asset) throw new HttpError(404, 'Media asset not found');

    await db.mediaAsset.delete({ where: { id: asset.id } });
    await fs
      .unlink(path.join(config.uploadDir, tenant.id, path.basename(asset.filename)))
      .catch(() => undefined);

    return { ok: true };
  });
}
