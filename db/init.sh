#!/usr/bin/env bash
set -euo pipefail
for v in a c d; do
  db="benchmark_${v}"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres -c "CREATE DATABASE $db;"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db" -f /benchmark-db/schema.sql
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db" -f /benchmark-db/seed.sql
done
