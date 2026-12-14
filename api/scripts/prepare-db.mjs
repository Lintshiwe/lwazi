// Rewrites the Prisma provider to match the DATABASE_URL scheme so the same
// image can run on SQLite (default) or PostgreSQL.
import fs from 'node:fs';
import path from 'node:path';

const schemaPath = path.join(process.cwd(), 'prisma', 'schema.prisma');
let schema = fs.readFileSync(schemaPath, 'utf8');
const url = process.env.DATABASE_URL || 'file:./dev.db';
const provider = /^postgres(ql)?:\/\//i.test(url) ? 'postgresql' : 'sqlite';

const next = schema.replace(
  /(datasource\s+db\s*\{[^}]*?provider\s*=\s*)"[^"]+"/m,
  `$1"${provider}"`
);

if (next !== schema) {
  fs.writeFileSync(schemaPath, next);
  console.log(`[db] Prisma provider set to ${provider}`);
} else {
  console.log(`[db] Prisma provider already ${provider}`);
}
