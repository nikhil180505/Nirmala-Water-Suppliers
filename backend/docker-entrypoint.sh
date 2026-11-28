#!/bin/sh
set -e

echo "Applying database migrations..."

if [ ! -d ./prisma/migrations ] || [ -z "$(find ./prisma/migrations -type f -name migration.sql -print -quit 2>/dev/null)" ]; then
  echo "ERROR: No Prisma migration files were found in ./prisma/migrations."
  echo "The database schema cannot be initialized safely."
  exit 1
fi

npx prisma migrate deploy

exec "$@"
