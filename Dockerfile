FROM php:8.4-fpm-alpine@sha256:ff9e382560ae37f74671aacae0803d72bb60604a6b06e196be4adc3bf80a9b5c AS php-base
RUN set -eux; \
    apk add --no-cache ca-certificates ffmpeg icu-libs libpq libzip nginx oniguruma poppler-utils; \
    apk add --no-cache --virtual .build-deps $PHPIZE_DEPS icu-dev linux-headers oniguruma-dev postgresql-dev libzip-dev; \
    docker-php-ext-install -j2 pdo_pgsql mbstring pcntl opcache intl zip; \
    pecl install redis-6.3.0; \
    docker-php-ext-enable redis; \
    apk del --no-network .build-deps; \
    rm -rf /tmp/pear; \
    addgroup -g 33 collectiva; adduser -D -H -u 33 -G collectiva collectiva
RUN apk add --no-cache icu-data-full
COPY config/infra/php/php.ini /usr/local/etc/php/conf.d/collectiva.ini
COPY config/infra/php/fpm.conf /usr/local/etc/php-fpm.d/zz-collectiva.conf

FROM php-base AS builder
RUN apk add --no-cache unzip
COPY --from=composer:2@sha256:8de2184c6de224f4689e8f80ed5f5edaf0030b6b8b7839a22a2bcb6722ac87d0 /usr/bin/composer /usr/local/bin/composer
COPY --from=node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f /usr/local/bin/node /usr/local/bin/node
COPY --from=node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm
WORKDIR /var/www/html
COPY composer.json composer.lock package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/tmp/composer-cache COMPOSER_CACHE_DIR=/tmp/composer-cache composer install --no-dev --no-scripts --prefer-dist --no-interaction --no-progress --optimize-autoloader
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund --maxsockets=1 --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000
COPY app ./app
COPY bootstrap ./bootstrap
COPY config ./config
COPY database ./database
COPY infra/deploy/check-vite-assets.php ./infra/deploy/check-vite-assets.php
COPY lang ./lang
COPY public ./public
COPY resources ./resources
COPY routes ./routes
COPY artisan vite.config.ts tsconfig.json ./
RUN mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs \
    && composer dump-autoload --no-dev --optimize --no-scripts \
    && php artisan package:discover --ansi \
    && php artisan filament:assets \
    && php artisan wayfinder:generate --with-form -vvv \
    && npm run build \
    && composer check-platform-reqs --no-dev \
    && test ! -e public/hot

FROM php-base
WORKDIR /var/www/html
COPY --from=builder /var/www/html/app ./app
COPY --from=builder /var/www/html/artisan ./artisan
COPY --from=builder /var/www/html/bootstrap ./bootstrap
COPY --from=builder /var/www/html/composer.json /var/www/html/composer.lock ./
COPY --from=builder /var/www/html/config ./config
COPY --from=builder /var/www/html/database ./database
COPY --from=builder /var/www/html/lang ./lang
COPY --from=builder /var/www/html/public ./public
COPY --from=builder /var/www/html/resources ./resources
COPY SOP-PERSETUJUAN-DATA-ANAK-DAN-PENGUNDURAN-DIRI.md ./SOP-PERSETUJUAN-DATA-ANAK-DAN-PENGUNDURAN-DIRI.md
COPY --from=builder /var/www/html/routes ./routes
COPY --from=builder /var/www/html/vendor ./vendor
COPY config/infra/nginx/nginx.conf /etc/nginx/nginx.conf
COPY config/infra/nginx/default.conf /etc/nginx/http.d/default.conf
COPY infra/docker/entrypoint.sh /usr/local/bin/collectiva-entrypoint
COPY infra/docker/preflight.php /usr/local/bin/collectiva-preflight.php
COPY infra/docker/serve.php /usr/local/bin/collectiva-serve.php
RUN chmod 0555 /usr/local/bin/collectiva-entrypoint \
    && chmod 0444 /usr/local/bin/collectiva-preflight.php /usr/local/bin/collectiva-serve.php \
    && chmod -R a+rX public \
    && mkdir -p storage/app/private/participant-documents storage/framework/cache storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
    && chown -R 33:33 storage bootstrap/cache
USER 33:33
ENTRYPOINT ["/usr/local/bin/collectiva-entrypoint"]
CMD ["php", "/usr/local/bin/collectiva-serve.php"]
