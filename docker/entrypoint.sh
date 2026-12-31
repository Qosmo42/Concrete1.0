#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-10000}"

# Bind Apache dynamically to Render's assigned $PORT
sed -ri "s/^Listen [0-9]+/Listen ${PORT}/" /etc/apache2/ports.conf
sed -ri "s/<VirtualHost \*:[0-9]+>/<VirtualHost *:${PORT}>/" /etc/apache2/sites-available/000-default.conf

# Ensure Laravel runtime directories are writable
mkdir -p storage/framework/cache/data \
         storage/framework/sessions \
         storage/framework/views \
         storage/logs \
         storage/app/public \
         bootstrap/cache
chown -R www-data:www-data storage bootstrap/cache

# Ensure local public symlink exists (fallback when MEDIA_DISK=public)
php artisan storage:link --force >/dev/null 2>&1 || true

# Clear any stale build-time caches before loading runtime env vars
php artisan config:clear >/dev/null 2>&1 || true
php artisan route:clear >/dev/null 2>&1 || true
php artisan view:clear >/dev/null 2>&1 || true

# Run TiDB/MySQL migrations and idempotent Super Admin seeder
if [ -n "${DB_HOST:-}" ]; then
    echo "[Bee2Bix] Running database migrations..."
    php artisan migrate --force
    echo "[Bee2Bix] Ensuring Super Admin account exists..."
    php artisan db:seed --class=UserSeeder --force
fi

# Cache configuration, routes, views, and Filament components for fast production response times
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan filament:cache-components >/dev/null 2>&1 || true

echo "[Bee2Bix] Starting Apache on port ${PORT}..."
exec apache2-foreground
