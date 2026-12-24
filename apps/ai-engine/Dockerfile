ARG PYTHON_IMAGE=python:3.12-slim
ARG PIP_INDEX_URL=https://pypi.org/simple
FROM ${PYTHON_IMAGE}

RUN if ! command -v curl >/dev/null 2>&1; then \
      apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*; \
    fi

WORKDIR /app/apps/ai-engine

COPY apps/ai-engine/pyproject.toml ./pyproject.toml
COPY apps/ai-engine/app ./app

RUN pip install --no-cache-dir -i ${PIP_INDEX_URL} .

ENV PYTHONUNBUFFERED=1
ENV OMNIDESK_SUPERVISED=true

EXPOSE 8100

ENTRYPOINT []
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100"]
