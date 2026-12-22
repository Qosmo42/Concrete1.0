#!/bin/sh
# Arranque del contenedor de demo: levanta PostgreSQL local, migra, siembra datos ficticios y
# levanta la API. Todo lo que se pasa por variable de entorno tiene prioridad sobre estos valores.
set -e
PGBIN=/usr/lib/postgresql/16/bin
PGDATA=/var/lib/postgresql/data
mkdir -p "$PGDATA" && chown -R postgres:postgres /var/lib/postgresql && chmod 700 "$PGDATA"

if [ ! -s "$PGDATA/PG_VERSION" ]; then
  su postgres -c "$PGBIN/initdb -D $PGDATA -U plataforma_admin --auth=trust" >/dev/null
fi
su postgres -c "$PGBIN/pg_ctl -D $PGDATA -w -l /tmp/postgres.log -o '-c listen_addresses=127.0.0.1 -c shared_buffers=64MB -c max_connections=40' start" >/dev/null
"$PGBIN/psql" -h 127.0.0.1 -U plataforma_admin -d postgres -tc "select 1 from pg_database where datname='plataforma'" | grep -q 1 \
  || "$PGBIN/createdb" -h 127.0.0.1 -U plataforma_admin plataforma

BASE=127.0.0.1:5432/plataforma
aleatoria() { head -c 24 /dev/urandom | base64 | tr -d '/+=\n'; }
export DATABASE_URL="${DATABASE_URL:-postgres://plataforma_admin@$BASE}"
export APP_DATABASE_URL="${APP_DATABASE_URL:-postgres://app:demo@$BASE}"
export AUTH_DATABASE_URL="${AUTH_DATABASE_URL:-postgres://auth:demo@$BASE}"
export PLATAFORMA_DATABASE_URL="${PLATAFORMA_DATABASE_URL:-postgres://plataforma:demo@$BASE}"
export CLAVE_CIFRADO="${CLAVE_CIFRADO:-$(aleatoria)}"
export CLAVE_HASH="${CLAVE_HASH:-$(aleatoria)}"
export SESSION_SECRET="${SESSION_SECRET:-$(aleatoria)}"
export DEV_ORG_SLUGS="${DEV_ORG_SLUGS:-comercio-litoral,mutual-parana}"
# Render informa su URL pública: los enlaces de validación y el origen del panel salen de ahí.
if [ -n "${RENDER_EXTERNAL_URL:-}" ]; then
  export WEB_URL="${WEB_URL:-$RENDER_EXTERNAL_URL}"
  export PUBLIC_URL="${PUBLIC_URL:-$RENDER_EXTERNAL_URL}"
fi
export API_PORT="${PORT:-${API_PORT:-3000}}"

cd /app
pnpm --filter @plataforma/db migrate
pnpm --filter @plataforma/db seed

cd apps/api
/app/node_modules/.bin/tsx src/main.ts &
API=$!
parar() {
  kill "$API" 2>/dev/null || true
  su postgres -c "$PGBIN/pg_ctl -D $PGDATA -m fast stop" >/dev/null 2>&1 || true
  exit 0
}
trap parar TERM INT
wait "$API"
parar
