#!/bin/sh
set -eu

# Official PostgreSQL runs this only when initializing an empty data directory.
app_password="$(cat /run/secrets/app_password)"
test -n "$app_password"
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    --set ON_ERROR_STOP=1 \
    --set app_password="$app_password" <<'SQL'
CREATE ROLE collectiva_app LOGIN PASSWORD :'app_password';
ALTER DATABASE collectiva OWNER TO collectiva_app;
SQL
