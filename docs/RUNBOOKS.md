# Operator runbooks

## Recover deleted or changed files

1. Pause the affected policy in Policies. Isolate a compromised source before reconnecting it.
2. In Restore, choose the source and a known good point before the incident. Use Verify. The agent authenticates the manifest, checks chunk lengths and validates available plaintext against SHA-256. Cold objects need retrieval first.
3. Select files or filter to a folder and choose Select visible. With no selection, Restore all restores the entire point. Choose Replica only to require the replica.
4. Wait for Verified. The console writes into a unique directory in the workspace’s restored folder and offers a single file or ZIP download. Compare the recovered contents in a separate location before copying them back. Failed files never replace a destination with partial bytes.
5. Review Restore history and Audit log. Resume the policy after checking the source. Remove local plaintext exports when they are no longer needed.

The command line can restore the last retained point at or before a UTC timestamp. Use a new destination that does not exist.

```sh
python -m snapthyr --home .local restore "Documents" ./verified-copy --at 2026-12-20T06:30:00Z --path Projects --replica
```

## Recover a database

For SQLite, download the verified .sqlite copy and open it in a separate location. Run PRAGMA integrity_check and inspect representative rows. Close all writers before any planned switch. Preserve the old database and its WAL sidecars together.

For MySQL, the agent runs mysqldump with single-transaction, routines, triggers and events. Use transactional tables and avoid schema changes during the dump. Require TLS on the database and configure certificate verification in the client option file. Restore into a new empty staging schema. In the MySQL client, select that schema and load the verified file with the source command.

```sql
USE recovery_staging;
source C:/recovery/verified.sql
SHOW TABLES;
SELECT COUNT(*) FROM items;
```

Compare counts and application behaviour before redirecting application traffic. The web console never executes SQL dumps against a live source.

## Retrieve archived data

The class changes after 30, 90 and 365 days. Select Retrieve archive to start primary retrieval. A restore encountering an archived chunk also requests retrieval. Retry after the provider finishes. The local model uses four hours for Glacier Flexible and twelve hours for Deep Archive. AWS retrieval times and charges vary.

## Recover a lost catalogue

Stop the agent. Preserve the existing workspace. Recover a copy of config.json, the local kms directory and sim-cloud store or the AWS profiles, buckets and matching multi-region key. Local key material is essential. The catalogue includes account and source metadata and is encrypted before upload.

```sh
python -m snapthyr --home .local recover-catalog ./candidate.db --replica
```

The command authenticates the latest catalogue copy and writes only a new file. Check candidate.db with SQLite PRAGMA integrity_check. In an isolated workspace, preserve the old catalog.db and any sidecars, install the verified candidate as catalog.db, confirm paths and access, then verify a restore before resuming schedules. A catalogue backup can predate subsequent audit events, policy changes and expiry. Never start two independent writers against the same bucket pair.

## Integrity alert or missed replication

- A failed authentication tag, hash or size check marks the chunk suspect. The verifier attempts to repair the primary by writing a new version from a verified secondary copy. Run Verify again. If the replica also fails, keep both originals and retrieve a prior version with an authorised recovery role.
- A failed job preserves earlier restore points. Check the path, account access and key status. Use a full backup after repairing the source. Check the oldest pending replication age before declaring a point recoverable off-site.
- During an outage, an explicit replica-only drill fails if the latest replica is unavailable. Choose an earlier point manually if necessary. Check the timestamp against the recovery target before using it.

## Pilot light and controlled failback

Run a drill in Disaster recovery to check the selected tier against the replica. This checks data recovery only. Validate the running application before routing traffic to it.

For AWS, inspect the Step Functions execution and SNS notices. Confirm that the recovered database is the intended point. If a stage fails, stop automatic retries before manual takeover. Never route users to an endpoint that failed its health or database checks. Fence the old writer to avoid split-brain.

Before live failback, pause writes, take a final DR snapshot and synchronise all changes back using the database team's approved migration procedure. Verify application data and the primary endpoint. Change the service CNAME back to the primary hostname and monitor clients through DNS propagation. Keep the DR stack available for rollback until checks pass. Rebuild any promoted replica before rearming the alarm. Live reverse synchronisation is application-specific and remains operator-controlled.
