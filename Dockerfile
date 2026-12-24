FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends build-essential && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN pip install --no-cache-dir uv==0.14.0

COPY pyproject.toml uv.lock README.md ./
COPY src ./src
COPY scripts ./scripts

ENV UV_PROJECT_ENVIRONMENT=/app/.venv
RUN uv sync --frozen --no-dev
ENV PATH="/app/.venv/bin:${PATH}"

RUN python -c "import crewai, fastapi, streamlit, chromadb, pymupdf, numpy as np, pyarrow as pa; assert pa.table({'v': np.asarray([1, 2], dtype=np.int64)}).to_pylist() == [{'v': 1}, {'v': 2}]"

COPY data/source ./data/source

EXPOSE 8000 8501

CMD ["uvicorn", "hr_assistant.main:app", "--host", "0.0.0.0", "--port", "8000"]
