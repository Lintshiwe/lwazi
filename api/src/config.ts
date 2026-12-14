import 'dotenv/config';
import path from 'node:path';

function int(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: int(process.env.PORT, 3000),
  host: process.env.HOST || '0.0.0.0',
  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-secret-change-me',
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:8080')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  wahaBaseUrl: (process.env.WAHA_BASE_URL || 'http://localhost:3001').replace(/\/+$/, ''),
  wahaApiKey: process.env.WAHA_API_KEY || '',
  wahaEngine: (process.env.WAHA_ENGINE || 'GOWS').toUpperCase(),
  wahaMediaBaseUrl: (process.env.WAHA_MEDIA_BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  wahaWebhookSecret: process.env.WAHA_WEBHOOK_SECRET || '',

  nvidiaApiKey: process.env.NVIDIA_API_KEY || '',
  nvidiaBaseUrl: (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, ''),
  nvidiaModel: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b',

  uploadDir: path.resolve(process.env.UPLOAD_DIR || './uploads'),
  maxUploadMb: int(process.env.MAX_UPLOAD_MB, 25),
  databaseUrl: process.env.DATABASE_URL || 'file:./dev.db',
};

export function mediaAbsoluteUrl(relativeUrl: string): string {
  const clean = relativeUrl.startsWith('/') ? relativeUrl : `/${relativeUrl}`;
  return `${config.wahaMediaBaseUrl}${clean}`;
}
