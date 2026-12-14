#!/bin/sh
set -eu

echo "[entrypoint] Preparing database provider..."
node scripts/prepare-db.mjs

echo "[entrypoint] Generating Prisma client..."
npx prisma generate >/dev/null

echo "[entrypoint] Applying schema..."
npx prisma db push --skip-generate

echo "[entrypoint] Starting API..."
exec node dist/server.js
