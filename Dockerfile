FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.8 /uv /usr/local/bin/uv

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_LINK_MODE=copy \
    UV_NO_DEV=1 \
    VAGAXCORE_DATA_DIR=/app/data \
    PATH="/app/.venv/bin:$PATH"

WORKDIR /app

COPY pyproject.toml uv.lock README.md LICENSE ./
COPY src ./src
COPY packs ./packs
COPY examples ./examples

RUN uv sync --frozen --no-dev --no-editable \
    && groupadd --gid 1000 vagaxcore \
    && useradd --uid 1000 --gid 1000 --home-dir /app --no-create-home --shell /usr/sbin/nologin vagaxcore \
    && mkdir -p /app/data \
    && chown 1000:1000 /app/data

USER 1000:1000

EXPOSE 7433

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:7433/health', timeout=3)"]

ENTRYPOINT ["vxcore"]
CMD ["serve", "--host", "0.0.0.0", "--port", "7433", "--no-reload"]
