# Backups and restore

OpenModmail stores its data in three named Docker volumes:

| Volume                   | Contents                                      | Mounted in                               |
| ------------------------ | --------------------------------------------- | ---------------------------------------- |
| `openmail_postgres_data` | Threads, messages, customers, staff, settings | `postgres` at `/var/lib/postgresql/data` |
| `openmail_redis_data`    | Redis append-only file                        | `redis` at `/data`                       |
| `openmail_uploads`       | Uploaded files                                | `api` at `/app/uploads`                  |

PostgreSQL holds the authoritative thread history. Back it up regularly. Redis and uploads should be backed up too if you rely on them.

All commands below run from the directory that contains `docker-compose.yml`.

## Logical backup with pg_dump

Create a plain SQL dump of the database. `--clean --if-exists` makes the dump drop existing objects before recreating them when you restore it.

```bash
docker compose exec -T postgres pg_dump -U openmail --clean --if-exists -d openmail > openmail-backup.sql
```

Store the file somewhere safe. It contains personal data, so treat it like the database itself.

## Restore from a pg_dump file

1. Stop the services that write to the database:

   ```bash
   docker compose stop api bot dashboard
   ```

2. Restore the dump into the running PostgreSQL container:

   ```bash
   docker compose exec -T postgres psql -U openmail -d openmail < openmail-backup.sql
   ```

3. Start the services again:

   ```bash
   docker compose start api bot dashboard
   ```

To restore into an empty database instead, drop and recreate it first with `dropdb` and `createdb` run through `docker compose exec postgres`.

## Volume-level backup

You can also archive the raw volumes. Stop the stack first so the files are consistent.

```bash
docker compose stop
docker run --rm -v openmail_postgres_data:/data -v "$(pwd)":/backup alpine \
  tar czf /backup/openmail_postgres_data.tar.gz -C /data .
docker run --rm -v openmail_redis_data:/data -v "$(pwd)":/backup alpine \
  tar czf /backup/openmail_redis_data.tar.gz -C /data .
docker run --rm -v openmail_uploads:/data -v "$(pwd)":/backup alpine \
  tar czf /backup/openmail_uploads.tar.gz -C /data .
docker compose start
```

To restore a volume, extract the archive into an empty volume while the stack is stopped:

```bash
docker run --rm -v openmail_postgres_data:/data -v "$(pwd)":/backup alpine \
  sh -c "cd /data && tar xzf /backup/openmail_postgres_data.tar.gz"
```

## Checklist

- [ ] Backups run on a schedule that matches how much data you can afford to lose.
- [ ] Backups are stored off the host.
- [ ] A restore has been tested on a separate machine or stack.
- [ ] Backup files are protected, because they contain personal data and secrets.
