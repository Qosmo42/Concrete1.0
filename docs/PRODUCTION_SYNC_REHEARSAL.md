# Isolated production-guard rehearsal — provisioning request

Status: **isolated migration, synthetic historical seed, backup, restore and target dry-run completed on Phantom; operator sealing of backup and permit pending** (2026-12-13). Do not run these commands against NETISH or the existing `plai_collectiva`, test, migration-rehearsal or legacy-rehearsal databases. The operator created the dedicated role, both databases and protected evidence directories. Codex did not create or modify any existing database or role. A separate application copy exists at `/tmp/plai-prod-rehearsal-app-20261213` (mode `0700`, no developer `.env` or organizer presentation). Its `.env` symlinks to the private, external rehearsal credential file; both credential files are mode `0600` under a mode-`0700` directory. Its release-revision value `458255858a5c1bff9f3af0b986e8e9080494fa31` is a **rehearsal-only source fingerprint**, not an approved Git commit.

## Names and identity

The approved new databases are `plai_collectiva_prod_rehearsal_20261212` and `plai_collectiva_prod_rehearsal_restore_20261212`. The approved new LOGIN role is `collectiva_prod_rehearsal`. Read-only inspection after operator provisioning found the role with LOGIN, NOINHERIT and all high-privilege flags false; both databases exist with that role as owner. The operator's separate TCP connections to both showed the exact database and role identity at `127.0.0.1:5432`. The observed Phantom application connection is PostgreSQL **18.7** at `127.0.0.1/32:5432`, database `plai_collectiva`, role `collectiva`; `/run/postgresql/.s.PGSQL.5432` exists. No existing database was modified by Codex.

For this rehearsal, `nobody` UID/GID **65534:65534** simulates the denied application runtime identity. The actual applying CLI actor is `partrick`, UID/GID **1000:1000**. No PLAI FPM or web runtime is running on Phantom, so there is no actual Phantom application worker UID to inspect; do not describe `nobody` as an observed PLAI worker. The guard rejects apply by UID 65534. The operator-controlled evidence directories use `root:partrick`; their group grants the CLI actor read/traverse only and gives `nobody` no access. On NETISH, replace these values with the verified dedicated FPM UID/GID and deployment actor; do not copy Phantom identities.

## Manual PostgreSQL provisioning (operator only)

1. Before **initial** creation, run these read-only commands. The database query must return zero rows. The role query was zero before 2026-12-13 provisioning and must now return exactly the approved role. The first two commands must show the intended local PostgreSQL 18.7 cluster and configured port 5432. `inet_server_port()` is null over a Unix socket, so use `SHOW port`. Stop if any observation differs.

```sh
sudo -u postgres psql -X -h /run/postgresql -p 5432 -d postgres -v ON_ERROR_STOP=1 -c 'SELECT version(), current_user'
sudo -u postgres psql -X -h /run/postgresql -p 5432 -d postgres -v ON_ERROR_STOP=1 -c 'SHOW port'
sudo -u postgres psql -X -h /run/postgresql -p 5432 -d postgres -v ON_ERROR_STOP=1 -c "SELECT datname FROM pg_database WHERE datname IN ('plai_collectiva_prod_rehearsal_20261212', 'plai_collectiva_prod_rehearsal_restore_20261212')"
sudo -u postgres psql -X -h /run/postgresql -p 5432 -d postgres -v ON_ERROR_STOP=1 -c "SELECT rolname FROM pg_roles WHERE rolname = 'collectiva_prod_rehearsal'"
```

2. The role was created by the operator. During that attempt, a pasted `\password` meta-command consumed following SQL as extra arguments. The operator then created both databases and ran both `REVOKE` statements separately; connections as the dedicated role succeeded. Do not repeat `CREATE ROLE` or either `CREATE DATABASE`. Never paste `\password` together with following commands.

3. After the zero-row database check, run **each** remaining statement as a separate command. This avoids `psql` meta-command parsing and makes each outcome visible. The new database owner is the existing dedicated role. `CREATE DATABASE` must run outside a transaction.

```sh
sudo -u postgres psql -X -h /run/postgresql -p 5432 -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE plai_collectiva_prod_rehearsal_20261212 OWNER collectiva_prod_rehearsal TEMPLATE template0 ENCODING 'UTF8'"
sudo -u postgres psql -X -h /run/postgresql -p 5432 -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE plai_collectiva_prod_rehearsal_restore_20261212 OWNER collectiva_prod_rehearsal TEMPLATE template0 ENCODING 'UTF8'"
sudo -u postgres psql -X -h /run/postgresql -p 5432 -d postgres -v ON_ERROR_STOP=1 -c 'REVOKE CONNECT ON DATABASE plai_collectiva_prod_rehearsal_20261212 FROM PUBLIC'
sudo -u postgres psql -X -h /run/postgresql -p 5432 -d postgres -v ON_ERROR_STOP=1 -c 'REVOKE CONNECT ON DATABASE plai_collectiva_prod_rehearsal_restore_20261212 FROM PUBLIC'
```

4. Verify the exact new objects, restrictive role flags and database ownership. The role's six privilege flags must all be `false`; both databases must be owned by that role. Connect as the new role to **each new database** using the password prompt (`-W`) and verify the server-side identity. No existing database should be modified.

```sh
sudo -u postgres psql -X -h /run/postgresql -p 5432 -d postgres -v ON_ERROR_STOP=1 -c "SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls FROM pg_roles WHERE rolname = 'collectiva_prod_rehearsal'"
sudo -u postgres psql -X -h /run/postgresql -p 5432 -d postgres -v ON_ERROR_STOP=1 -c "SELECT datname, pg_get_userbyid(datdba) AS owner, datallowconn FROM pg_database WHERE datname IN ('plai_collectiva_prod_rehearsal_20261212', 'plai_collectiva_prod_rehearsal_restore_20261212') ORDER BY datname"
psql -X -W -h 127.0.0.1 -p 5432 -U collectiva_prod_rehearsal -d plai_collectiva_prod_rehearsal_20261212 -c 'SELECT current_database(), current_user, inet_server_addr(), inet_server_port(), version()'
psql -X -W -h 127.0.0.1 -p 5432 -U collectiva_prod_rehearsal -d plai_collectiva_prod_rehearsal_restore_20261212 -c 'SELECT current_database(), current_user, inet_server_addr(), inet_server_port()'
```

## Protected evidence directory (operator only)

The operator created the approved paths. Do not rerun `install -d` or change their ownership without inspecting the current state. The original commands are retained below for the record:

```sh
sudo test ! -e /var/lib/collectiva-rehearsal
sudo install -d -o root -g partrick -m 0750 /var/lib/collectiva-rehearsal
sudo install -d -o root -g partrick -m 0750 /var/lib/collectiva-rehearsal/20261212
sudo install -d -o root -g partrick -m 0750 /var/lib/collectiva-rehearsal/20261212/permits
sudo install -d -o root -g partrick -m 0750 /var/lib/collectiva-rehearsal/20261212/backups
sudo install -d -o root -g partrick -m 0750 /var/lib/collectiva-rehearsal/20261212/restore-evidence
sudo install -d -o root -g partrick -m 0750 /var/lib/collectiva-rehearsal/20261212/reports
```

| Path                                                                           | Owner/group                                                      | Mode   | Allowed access                                                                                                                                                           |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/var/lib/collectiva-rehearsal` and `20261212/`                                | `root:partrick`                                                  | `0750` | Root controls; applying CLI actor traverses; UID 65534 cannot replace children.                                                                                          |
| `permits/`, `backups/`, `restore-evidence/`, `reports/`                        | `root:partrick`                                                  | `0750` | Root writes; applying CLI actor reads/traverses only.                                                                                                                    |
| Sealed permit and backup files, when later installed                           | `root:partrick`                                                  | `0640` | Root writes; applying CLI actor reads; UID 65534 cannot read or modify. The guard now requires root ownership for outside-release evidence and every ancestor directory. |
| Isolated release `bootstrap/cache/config.php` and `bootstrap/release-revision` | Owner other than UID 65534, group readable by applying CLI actor | `0640` | Runtime UID cannot modify file or parent; no symlink.                                                                                                                    |

Read-only inspection on 2026-12-13 found all six directories `root:partrick 0750`, no symlinks under `20261212`, and ACLs consisting only of owner `rwx`, group `r-x`, other `---` for the parent, date, permits and backups paths. The operator ran all four explicit `sudo -u nobody` read/write denial checks for `permits/` and `backups/`; the combined command returned `status=0`. If `getfacl` is unavailable later, stop and obtain an equivalent ACL inspection.

```sh
namei -l /var/lib/collectiva-rehearsal/20261212/permits
sudo stat -c '%n %U:%G %a' /var/lib/collectiva-rehearsal /var/lib/collectiva-rehearsal/20261212 /var/lib/collectiva-rehearsal/20261212/*
sudo getfacl -p /var/lib/collectiva-rehearsal /var/lib/collectiva-rehearsal/20261212 /var/lib/collectiva-rehearsal/20261212/permits /var/lib/collectiva-rehearsal/20261212/backups
sudo find /var/lib/collectiva-rehearsal/20261212 -type l -print
sudo -u nobody test ! -w /var/lib/collectiva-rehearsal/20261212/permits
sudo -u nobody test ! -w /var/lib/collectiva-rehearsal/20261212/backups
sudo -u nobody test ! -r /var/lib/collectiva-rehearsal/20261212/permits
sudo -u nobody test ! -r /var/lib/collectiva-rehearsal/20261212/backups
```

The guard also requires production environment, protected cached configuration, a protected release-revision file, an exact target/role/address, fresh backup and matching protected permit. For the rehearsal, the applying CLI actor must differ from runtime UID 65534. The current source revision remains uncommitted; any 40-hex rehearsal revision must be explicitly labeled **rehearsal only**, never presented as an approved Git commit. A later production release must use its actual approved full commit SHA.

## Execution plan after operator confirmation

Codex will recheck the two empty databases and role, create a separate no-network rehearsal application copy and synthetic storage, run only the reviewed migrations on the new target, seed synthetic historical 2026 records, capture their fingerprints, take a fresh custom-format backup, have the operator seal it in the protected directory, restore into the second new database, compare schema/data, obtain a target dry-run and plan, and have the operator seal the short-lived permit. Then Codex will run the production guard with the exact rehearsal target, verify 2027 draft data and the single-use audit, and perform negative and independent-process concurrency checks. All operations will stop if the 2 GiB available-memory floor is crossed. No step touches the existing local development database or NETISH.

The isolated copy and synthetic storage are prepared. The operator chose `/home/partrick/.config/collectiva-rehearsal/20261212/` for private credentials. Create the two directory levels with mode `0700`, inspect `/tmp/plai-prod-rehearsal-create-credentials-20261213.py`, then run that helper manually. It prompts twice and creates mode-0600 `.pgpass` and `.env.rehearsal` files for only the two approved databases and dedicated role; it does not print the password. The `.pgpass` format is `host:port:database:role:password`, with `:` and `\` escaped in the password. `.env.rehearsal` holds the quoted Laravel `DB_PASSWORD`, a synthetic APP_KEY, production-like fail-closed flags, and the rehearsal-only fingerprint. Do not send file contents in chat. After confirmation, Codex will attach that external `.env.rehearsal` to the isolated copy only, build its own configuration cache, and verify the database identity without printing credentials. The production sync flag stays `false` until backup, restore, plan and permit are reviewed.

## Evidence recorded on 2026-12-13

The operator's four negative read/write probes as UID `nobody` for `permits/` and `backups/` returned combined `status=0`. The isolated target and restore each accepted the dedicated role over `127.0.0.1:5432`; no existing database was accessed for writes. The isolated target ran all **15** migrations. A synthetic 2026 event, one draft registration, one member and one document metadata row were inserted. `pg_dump` produced a custom-format archive and `pg_restore --single-transaction --exit-on-error` restored it into the approved empty restore database. Both databases reported 15 migration rows, one historical event, one historical registration, one historical document, and zero 2027 events. Archive SHA-256: `c0545ccdd3492bf55a3f876fab3f2ce278756264a588485eafacecd18e24a32d` (this is an integrity checksum, not authorization). The unsealed temporary archive is mode `0600` at `/tmp/plai-prod-rehearsal-backup-20261213.dump`; the operator must install a root-owned protected copy before apply. The target-specific dry-run plan ID is `4d8567d0a634d80ab7a58ea29251ba7bc0269243bdf17c20944784b1d3a26c6c`; refresh it if any relevant source or target data changes. No positive apply has run.

The guard now rejects any outside-release permit or backup unless both the file and every ancestor directory are owned by UID 0, in addition to its no-symlink and runtime non-writable checks. A locally created unsealed permit is therefore rejected. The focused guard test passed **4 tests, 30 assertions**; Pint and PHPStan passed after the guard change. The full database test suite was not rerun because this rehearsal approval excludes modifying the existing isolated test database.

## Safe stop and recovery

If provisioning partially fails, stop before migrations or apply. Record the exact objects created and keep them isolated. Do not automatically drop or overwrite anything. After separate operator approval and verification that the names and owners still match this plan, the operator may drop only the two new databases (without `FORCE`, so active sessions cause a safe failure), then the new role. Preserve backup and report evidence until its retention decision is made. This recovery action never targets an existing database.

```sql
SELECT datname, pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname IN ('plai_collectiva_prod_rehearsal_20261212', 'plai_collectiva_prod_rehearsal_restore_20261212');
DROP DATABASE plai_collectiva_prod_rehearsal_restore_20261212;
DROP DATABASE plai_collectiva_prod_rehearsal_20261212;
DROP ROLE collectiva_prod_rehearsal;
```
