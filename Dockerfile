# Small image that runs the whole pipeline: extract -> DuckDB -> dbt -> checks -> export.
FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /usr/local/bin/uv
ENV UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv PATH="/opt/venv/bin:$PATH" \
    PYTHONUNBUFFERED=1

WORKDIR /opt/project
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY pipeline ./pipeline
COPY dbt_project ./dbt_project
COPY dags ./dags

# A non-root user is safer than running as root.
RUN useradd --create-home app && mkdir -p data && chown -R app /opt/project
USER app

CMD ["python", "-m", "pipeline.run", "--months", "2024-01", "2024-02"]
