# Database migrations

Set `DATABASE_URL` to a PostgreSQL `postgresql+psycopg://` URL, then run:

```text
alembic upgrade head
```

The initial migration enables `pgvector` and creates only metadata, encrypted
artifact references, task state, and derived vector-index records. It does not
create a plaintext knowledge-content column.
