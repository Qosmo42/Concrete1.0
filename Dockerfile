FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/srv/mitma/backend

WORKDIR /srv/mitma

COPY backend/requirements.txt /srv/mitma/backend/requirements.txt
RUN python -m pip install --no-cache-dir --upgrade pip \
    && python -m pip install --no-cache-dir -r /srv/mitma/backend/requirements.txt

COPY backend /srv/mitma/backend
COPY frontend /srv/mitma/frontend
COPY alembic.ini /srv/mitma/alembic.ini

RUN addgroup --system mitma \
    && adduser --system --ingroup mitma mitma \
    && chown -R mitma:mitma /srv/mitma

USER mitma

EXPOSE 8000

# Apply reviewed database migrations separately before deploying a new release:
# alembic -c /srv/mitma/alembic.ini upgrade head
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
