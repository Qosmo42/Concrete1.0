-- PentestGuard read-only role for PentAGI's database. Run ONCE on Kali, from ~/pentagi, as the database owner:
--   sudo docker compose exec -T pgvector sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < pentagi_readonly_role.sql
--
-- The role has no password. It connects because pg_hba.conf trusts the container's local clients: the Unix socket
-- AND loopback TCP (127.0.0.1, ::1), as read on the lab instance on 2026-12-20. Under "trust" any process inside the
-- container can connect as ANY role, the owner included: this role adds no authentication, it only limits what the
-- export connection can do. Its real restriction is its privileges: SELECT on six tables, nothing else.
-- default_transaction_read_only = on is only a session default the role itself can override (SET ... = off,
-- BEGIN READ WRITE): a guard against accidental writes, not a permission. PentestGuard itself never receives any
-- database credential: it only receives the exported file. See docs/integration/pentagi-import.md.
CREATE ROLE pentestguard_ro LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT;
ALTER ROLE pentestguard_ro SET default_transaction_read_only = on;
GRANT USAGE ON SCHEMA public TO pentestguard_ro;
GRANT SELECT ON flows, tasks, subtasks, toolcalls, termlogs, agentlogs TO pentestguard_ro;
