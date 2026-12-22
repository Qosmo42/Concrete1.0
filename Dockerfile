# Demo en un solo contenedor: PostgreSQL 16, la API (que sirve el panel y la página pública ya
# compilados) y las tareas periódicas. Sin worker ni Valkey. Los datos viven en el disco del
# contenedor: se pierden al redesplegar y se vuelven a sembrar (datos ficticios) al arrancar.
FROM postgres:16
COPY --from=node:24-slim /usr/local /usr/local
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@12.30.1
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @plataforma/web build \
 && pnpm --filter @plataforma/public build \
 && chmod +x despliegue/entrada.sh
ENV NODE_ENV=development \
    DIR_WEB=/app/apps/web/dist \
    DIR_PUBLICA=/app/apps/public/dist
EXPOSE 3000
ENTRYPOINT []
CMD ["despliegue/entrada.sh"]
