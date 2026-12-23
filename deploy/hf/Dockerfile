# Image for a free Hugging Face Space (Docker SDK). The Space runs it as user 1000,
# and its disk is wiped on restart: deploy/hf/sync.py keeps the data in a private dataset repo.
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 FLASK_ENV=production \
    HOME=/home/user HF_HUB_DISABLE_TELEMETRY=1
RUN useradd -m -u 1000 user
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt "huggingface_hub==2.6.0"
COPY --chown=user . .
COPY --from=web --chown=user /web/dist ./frontend/dist
RUN mkdir -p /data/database /data/uploads \
 && rm -rf /app/database /app/uploads \
 && ln -s /data/database /app/database && ln -s /data/uploads /app/uploads \
 && chown -R user:user /data /app
USER user
EXPOSE 7860
CMD ["sh", "deploy/hf/entrypoint.sh"]
