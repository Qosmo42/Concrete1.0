# Backup and recovery

## Pre-cutover checkpoint — 16 December 2026

### Consistent backup and isolated restore — 16 December 2026

Before CI/CD preparation, a newer protected maintenance-window snapshot was created because the live audit records had changed. Database archive: `/home/partrick/.local/share/collectiva-backups/plai_collectiva_pipeline_cutover_20261216.dump`, SHA-256 `c71752f1350e238014fbc421e33e9af71522c9d2e167a8c88ddded7ff1f00b1e`; `pg_restore --list` passed. Private storage: `/home/partrick/.local/share/collectiva-backups/private_pipeline_cutover_20261216.tar.gz`, SHA-256 `72d6ec881394462f7a3cd5da781e637ffa989325e3cca387c435af7e437a8a8c`; archive comparison passed. Project processes resumed. This newer snapshot has not itself been restored; the previous restore rehearsal below remains evidence for the backup mechanism.

The operator provisioned the empty `plai_collectiva_restore_cutover_20261216` database, owned by `collectiva` on local PostgreSQL. During a controlled local window, the project HTTP server and both project queue listeners/workers were paused; no active database sessions, HTTP connections, or incomplete upload sessions were observed. Processes were resumed afterwards and the homepage returned HTTP 200. Earlier backups remain untouched.

- Database archive: `/home/partrick/.local/share/collectiva-backups/plai_collectiva_consistent_cutover_20261216.dump`, SHA-256 `09f6c09909abbdcdca6925d6b2521ebdc8c4b49e3f1707955cfd2617f1de7e61`. `pg_restore --list` passed and a full single-transaction restore succeeded into the verified empty isolated database.
- Private storage archive: `/home/partrick/.local/share/collectiva-backups/private_consistent_cutover_20261216.tar.gz`, SHA-256 `3b628b1d5a12b482abf62844bbe07ff17be04fda90df2260af911e157de95362`. Its files matched the original during the maintenance window and were extracted separately to `/home/partrick/.local/share/collectiva-backups/private_restore_cutover_20261216`.
- Restore verification matched 33 tables, 381 constraints after exact PostgreSQL array-cast rewriting, 99 indexes, 27 migrations, and stable-table row fingerprints. The one active document matched its restored size and SHA-256; there were no upload chunk records. The application migration-status command read the isolated database with mail and cache set to in-memory drivers. No operational jobs or mail were deliberately run against restored data.
- A subsequent isolated application smoke check returned HTTP 200 for `/`, `/competitions`, `/announcements`, `/login`, and `/register` using the restored database in read-only mode, restored private disk, fake mail, fake queue, and in-memory sessions and cache. Authenticated participant and admin flows were not exercised against the restored database.
- For rollback, use the pre-cutover source checkpoint, the matching archived database and private storage, and the protected local configuration copy together. Restore first to a newly provisioned isolated destination; coordinate any live replacement separately so new data is not lost. Reinstall dependencies from the matching lockfiles and rebuild and verify assets as described in `DEPLOYMENT.md`; restore routing with the checkpoint. Do not overwrite the running database as a rehearsal.

The operator subsequently reported that the two-student UAT passed. A fresh read of the local 2027 event still showed FLAGHUNT minimum 3 and PLAITHON minimum 4, with no audit records for the protected minimum update. The discrepancy must be resolved and the UAT verified against the updated local configuration before cutover. Legal terms still contain the previous counts.

- Global feature freeze is in effect; changes required to satisfy the release gates remain in scope.
- The local PostgreSQL target was verified as `plai_collectiva` on `127.0.0.1`, using role `collectiva`; all 27 listed migrations were applied. The custom archive `/home/partrick/.local/share/collectiva-backups/plai_collectiva_pre_cutover_20261216.dump` has SHA-256 `1d1c724889f82fe8a82370d38c18df4f0f227ed719eaf364d506e8313ab5f8a1` and passed `pg_restore --list`.
- The private-storage archive `/home/partrick/.local/share/collectiva-backups/private_pre_cutover_20261216.tar.gz` has SHA-256 `3b628b1d5a12b482abf62844bbe07ff17be04fda90df2260af911e157de95362`; its archive listing passed. A mode-0600 local configuration copy is stored in the same private backup directory. These backups were taken while the local application remained running, so cross-resource consistency remains unverified.
- At the original checkpoint, full restore rehearsal was pending because the application role could not create a database. The subsequent isolated restore is recorded above. Previously restored databases remain populated and must not be overwritten.
- The operator confirmed both panel UATs, but the actual local 2027 FLAGHUNT and PLAITHON minimums remain 3 and 4. The protected admin actions and two-student UAT remain outstanding. Approved terms still state the earlier counts; no legal text was changed.

On 2026-12-12 a custom-format `pg_dump` of local PostgreSQL database `plai_collectiva` was saved privately to `storage/app/private/backups/plai_collectiva_20261212_phase988.dump` with mode 0600. Size 98138 bytes; SHA-256 `de5112fb60eeeb7f03705b341ed84404a6b026fd3aea2ac1bbaf577e342f1c32`. `pg_restore --list` succeeded. PostgreSQL client and server version 18.7 matched.

Restore rehearsal could not begin: `createdb --no-password -h 127.0.0.1 -U collectiva plai_restore_phase988_20261212` returned `permission denied to create database`. A database administrator must provision a uniquely named isolated rehearsal database owned by the application role or grant appropriately scoped creation permission. Never restore over the existing database. After provisioning, an operator can use `pg_restore --no-password -h 127.0.0.1 -U collectiva -d <isolated-rehearsal-database> <private-backup-file>` and compare schema and aggregate record counts. Do not put credentials in arguments. A readable archive listing is not a verified restore.

## Restore rehearsal completed

The administrator provisioned `plai_collectiva_restore` on 127.0.0.1. Before restore, it was owned by `collectiva` and contained no non-system relations, extra extensions or other active sessions. The existing archive checksum and mode 0600 matched the original record. This command completed with exit 0:

```sh
pg_restore --no-password -h 127.0.0.1 -U collectiva -d plai_collectiva_restore --single-transaction --exit-on-error --no-owner --no-privileges storage/app/private/backups/plai_collectiva_20261212_phase988.dump
```

The destination is now populated and must not be restored over without a separately reviewed empty target. Source and restored database each had 22 public tables, 253 constraints, 71 indexes and 11 migration records. All 22 public table row fingerprints matched the source at verification time. Previous backup-time counts also matched: one event, four competitions, zero timelines, registrations, competition requirements and announcements. The source counts did not change during restore.

Column definitions, index definitions, migration history and constraint name/type/validation inventories matched. The textual definitions of 20 CHECK constraints differed in cast serialization; semantic equivalence was not independently proved. Review these expressions before treating recovery verification as complete. See `docs/evidence/phase_9_8_8/recovery-verification.md`.

## Constraint equivalence closure

All 20 differing CHECK expressions were individually compared using catalog expression trees, resolved operators, collation and cast properties. All are classified equivalent: the same fixed varchar literal array is converted to text as an array in the source and element-by-element in the restore. Both resolve to the same text comparison operator and default collation; PostgreSQL records varchar-to-text as an implicit binary coercion. Read-only evaluation of 541 synthetic combinations on both databases showed no three-valued truth or CHECK-acceptance differences. Empty, NULL and NULL-containing arrays were also explored separately. The detailed inventory, exact expressions, per-constraint cases and reasoning are in `docs/evidence/phase_9_8_8/constraint-equivalence.md`.

This closes the CHECK-expression comparison for this database restore. The archive covers the PostgreSQL database only. It does not include private uploaded documents, application configuration or a complete application disaster-recovery backup. The full-table row fingerprints were captured after the restore, rather than at backup time. Both source and recovered database fingerprints were unchanged by this comparison.

## Task B.3 readiness check

The private archive checksum remains `de5112fb60eeeb7f03705b341ed84404a6b026fd3aea2ac1bbaf577e342f1c32`. Current source and preserved restore table fingerprints match except for the `sessions` table, which changed after the backup. A current pre-migration backup and review are required before an authorized migration. A separate migration rehearsal database has not been provisioned; do not overwrite the preserved restore database. Database backup does not include private participant files or application configuration.

The verified archive was also restored to the separately provisioned, previously empty `plai_collectiva_migration_rehearsal` database. The preserved `plai_collectiva_restore` evidence database was not modified. Subsequent migrations and synthetic tests occurred only on migration rehearsal. The current local source has changed `sessions` data compared with the archived snapshot and requires a fresh backup decision before migration.

## Fresh pre-migration backup procedure

Before a separately approved migration, independently query the intended PostgreSQL database identity and confirm database `plai_collectiva`, host and operator authorization. Create a new uniquely named custom-format archive outside public and Git with a restrictive umask, for example `umask 077` followed by `pg_dump --no-password -h 127.0.0.1 -U collectiva -Fc -f <new-private-path> plai_collectiva`. Do not overwrite the earlier verified archive or put credentials in arguments. Verify file owner/mode, size, SHA-256 and `pg_restore --list`; restore into a separately provisioned empty rehearsal database and compare schema, migrations, business records and relevant private files before relying on the backup. Session records are volatile and have changed since the existing snapshot; plan whether they should be restored after recovery without exposing session contents. This database archive excludes private uploads and configuration.

A separate administrator-provisioned empty `plai_collectiva_legacy_rehearsal` database was restored from the existing private archive. Synthetic historical registration, member, reviewer and document records were inserted before the four pending migrations. Record fingerprints and the synthetic private document checksum remained unchanged after migration and 2027 rehearsal synchronization. See `docs/evidence/phase_9_8_8/legacy-migration-rehearsal.md`. This does not include real private uploads in the database backup.
