# Slice 0: Backup and Restore Checklist

**Rule:** a backup does not count until it has been restored somewhere safe and checked. Never test a restore on production.

**Conventions**
- Backup folder: `backups/YYYY-MM-DD/` with one subfolder per store (`json/`, `d1/`, `do/`, `b2/`). Keep it **outside** the site repository.
- Keep **two copies** in two places (for example your computer and an encrypted cloud drive).
- These backups hold private data. Do not commit them, share them or paste them into chats. Encrypt the folder before it leaves your computer.
- Take backups in a **quiet window** (ask both partners not to use the site) so the stores agree with each other. Repeat the whole checklist just before cutover (Slice 12).
- Commands assume you are logged in (`npx wrangler login`). Placeholders in `<angle brackets>` come from your config. Anything marked **verify in code** could not be known from the inventory.

---

## 0. Before you start: write down the setup

- [ ] List every binding, secret and env variable each function and the worker use. Do not copy secret **values** into a file; record the names and where each value is stored.
- [ ] Copy the config files that define bindings (`wrangler.toml` or `wrangler.jsonc` for Pages and for the worker).
- [ ] Note the Cloudflare account ID, the Pages project name, the D1 database name and ID, the worker name, the DO class names, and the B2 bucket name and endpoint.
- [ ] **Encryption key for the Google token:** confirm where the key lives (**verify in code**) and that it is stored safely outside the D1 backup. Without the key, the encrypted token in the backup cannot be used. (The user can reconnect Google, but do not rely on that.)

---

## 1. JSON data files (`data/`)

The 15 files: `apart`, `calendar-events`, `custom-moods`, `heart`, `journal`, `notes`, `open-when`, `plant`, `profiles`, `rules`, `tiktok-plans`, `timeline`, `watch-queue`, `wishlist`, `would-you-rather` (each `.json`, **verify the extension in code**).

**Important:** the repo copy of `data/` may not be the live copy. Pages Functions cannot write to a deployed folder, so find out where the live data is written (**verify in code**, for example a repository commit, a storage binding, or another store). Back up the **live** source, not just the repo.

**Back up**
1. [ ] Identify the live source of truth for each file (**verify in code**).
2. [ ] If the live files are in a git repository:
```
git fetch --all
git tag pre-rebuild-YYYY-MM-DD
git push origin pre-rebuild-YYYY-MM-DD
git bundle create backups/YYYY-MM-DD/json/repo.bundle --all
```
3. [ ] Copy the files out of the live source into `backups/YYYY-MM-DD/json/`. If the live source is not git, export each file through the same read path the functions use (**verify in code**).
4. [ ] Confirm all 15 files are present and none is empty:
```
ls -l backups/YYYY-MM-DD/json/
```
5. [ ] Check every file is valid JSON (needs `jq`):
```
for f in backups/YYYY-MM-DD/json/*.json; do jq empty "$f" && echo "ok $f"; done
```
6. [ ] Record checksums and sizes:
```
cd backups/YYYY-MM-DD/json && sha256sum *.json > SHA256SUMS.txt
```
7. [ ] Record an item count for each file (entries, events, etc.) in `json/COUNTS.txt` so you can compare after a restore.

**Verify the restore**
1. [ ] Copy the backup into a scratch location (a scratch branch, or the staging data source).
2. [ ] Re-run `sha256sum -c SHA256SUMS.txt`. Every line must say OK.
3. [ ] Point the staging project at the restored copy and replay the Slice 0 fixtures for each JSON-backed endpoint (see `endpoint-store-map.md`). Responses must match the recorded ones.
4. [ ] Compare the item counts against `COUNTS.txt`.

---

## 2. D1 database (whiteboard and the encrypted Google token)

Replace `<DB_NAME>` with the database name from your config. Use `--remote`; without it, wrangler works on a local copy.

**Back up**
1. [ ] List the tables and note them down:
```
npx wrangler d1 execute <DB_NAME> --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
```
2. [ ] Record the row count for every table into `d1/COUNTS.txt`:
```
npx wrangler d1 execute <DB_NAME> --remote --command "SELECT COUNT(*) AS n FROM <table>;"
```
3. [ ] Export schema and data (the export may briefly block other queries on the database, so do it in the quiet window):
```
npx wrangler d1 export <DB_NAME> --remote --output=backups/YYYY-MM-DD/d1/full.sql
```
Also export schema only, as a readable reference:
```
npx wrangler d1 export <DB_NAME> --remote --no-data --output=backups/YYYY-MM-DD/d1/schema.sql
```
Note: export does not work on databases that use virtual tables (such as full-text search). If it fails for that reason, record it and **verify in code** which tables are affected.
4. [ ] Note the Time Travel restore point as a second safety net:
```
npx wrangler d1 time-travel info <DB_NAME>
```
Save the bookmark it prints into `d1/BOOKMARK.txt`.
5. [ ] Record `sha256sum` of `full.sql` into `d1/SHA256SUMS.txt`.
6. [ ] Confirm the dump contains the encrypted token row (it should appear as encrypted data, not readable text), without printing it. For example, search the table name in the dump: `grep -c "INSERT INTO" backups/YYYY-MM-DD/d1/full.sql`. Which table holds the token is **verify in code**.

**Verify the restore** (always into a scratch database, never the live one)
1. [ ] Create a scratch database:
```
npx wrangler d1 create couple-site-restore-test
```
2. [ ] Load the dump into it:
```
npx wrangler d1 execute couple-site-restore-test --remote --file=backups/YYYY-MM-DD/d1/full.sql
```
3. [ ] Compare per-table row counts to `d1/COUNTS.txt`. Every table must match.
4. [ ] Spot-check whiteboard data: pull a few rows from each whiteboard table in both databases and compare.
5. [ ] Token check: confirm the token row exists in the scratch copy and its stored length matches the original. Do **not** print the value. If the staging project has the same encryption key, confirm the Google connection works from staging (**verify in code** for how the key is bound).
6. [ ] Delete the scratch database when finished:
```
npx wrangler d1 delete couple-site-restore-test
```

Do **not** use `d1 time-travel restore` to test, because it rewinds the live database. Keep it for emergencies.

---

## 3. Durable Object: `question-room-worker`

Wrangler has **no command to export Durable Object storage**. You need one of the options below. Which one applies depends on whether the class uses SQLite-backed or key-value storage (**verify in code**, see the `new_sqlite_classes` or `new_classes` entry in the worker config).

**Back up**
1. [ ] Record the DO class names, the namespace, and how instance names or IDs are chosen (for example one per room code) (**verify in code**). There is no API on the binding to list instances, so you need a way to enumerate them. Options:
- the Cloudflare API, which can list objects in a namespace (**verify in the Cloudflare API docs**), or
- a list the worker itself keeps (**verify in code**).
2. [ ] **Option A: temporary read-only dump route** (recommended for portability). Add a route to the worker that:
- requires a long random secret passed in a header,
- for each known instance, reads all stored keys (for key-value storage, `storage.list()`; for SQLite storage, `SELECT` from each table) and returns JSON,
- changes nothing and is removed or disabled after the backup.
Deploy it to a **separate copy** of the worker if you can, so production is untouched. Save the output as `do/dump-<instance>.json`. This route is new code: **verify in code** how the worker is structured and test it on staging first.
3. [ ] **Option B (SQLite-backed classes only):** note the point-in-time recovery bookmark for each instance, if the worker exposes it (**verify in code**). Bookmarks are not a file backup, so still take Option A if you can.
4. [ ] Include `sticker-photo` data: it saves into Durable Object storage. Confirm whether it is the same class as `question-room` (**verify in code**) and that the dump covers it.
5. [ ] Record key counts per instance in `do/COUNTS.txt`.
6. [ ] Record `sha256sum` of the dump files in `do/SHA256SUMS.txt`.

**Verify the restore**
1. [ ] Restore into a **staging worker** with its own DO namespace, never production. Write a small one-off import route or script that writes the dumped keys back into fresh instances (**verify in code**).
2. [ ] Compare key counts per instance with `do/COUNTS.txt`.
3. [ ] In staging, open a restored question-night room and confirm the questions and answers match, and that sticker placements on a photo match.
4. [ ] Confirm the live production worker was never modified by the restore.

---

## 4. B2 object storage

Use the B2 command line tool or `rclone` (rclone is simplest for a verified copy). Replace `<BUCKET>` with the bucket name. Exact B2 CLI syntax depends on the tool version, so check `b2 --help` (**verify**).

**Back up**
1. [ ] Record bucket details: name, region or endpoint, whether it is private, versioning and lifecycle rules. Make sure no lifecycle rule deletes old versions or files during the rebuild (**verify in the B2 console**).
2. [ ] Count objects and total size:
```
rclone size b2:<BUCKET>
```
Save the output to `b2/COUNTS.txt`.
3. [ ] List all object keys:
```
rclone lsf -R b2:<BUCKET> > backups/YYYY-MM-DD/b2/keys.txt
```
4. [ ] Copy everything down (this can be large; check disk space first):
```
rclone copy b2:<BUCKET> backups/YYYY-MM-DD/b2/files --checksum --progress
```
If the bucket is too large to download, copy to a second B2 bucket instead (`rclone copy b2:<BUCKET> b2:<BACKUP_BUCKET>`).
5. [ ] Check the copy against the source:
```
rclone check b2:<BUCKET> backups/YYYY-MM-DD/b2/files --one-way
```
It must report no differences.
6. [ ] Confirm the application keys the site uses are not rotated or deleted during the rebuild.

**Verify the restore**
1. [ ] Restore a **sample** (for example 20 files across photos and videos) into a scratch bucket:
```
rclone copy backups/YYYY-MM-DD/b2/files b2:<SCRATCH_BUCKET> --include "<sample pattern>"
```
2. [ ] Run `rclone check` between the scratch bucket and the backup for those files. They must match.
3. [ ] Open a few restored files and confirm they display or play.
4. [ ] Confirm that the gallery records (wherever they are stored, **verify in code**) point to keys that exist in `keys.txt`. List any record whose object is missing.
5. [ ] Delete the scratch bucket when finished.

---

## 5. "Backup done" checklist (tick before any slice starts)

- [ ] Setup notes written (bindings, secret names, config files, IDs); no secret values stored in the notes
- [ ] Encryption key for the Google token confirmed safe and stored separately from the D1 backup
- [ ] **JSON:** all 15 files backed up from the live source, valid JSON, checksums and counts recorded
- [ ] **JSON:** restore verified (checksums OK, fixtures match on staging)
- [ ] **D1:** `full.sql`, `schema.sql`, row counts and Time Travel bookmark saved
- [ ] **D1:** restored into a scratch database, row counts match, token row present, scratch database deleted
- [ ] **Durable Object:** dump produced for every known instance, counts and checksums recorded
- [ ] **Durable Object:** restored into a staging worker, counts match, one question room and one sticker placement checked
- [ ] **B2:** bucket details recorded, full copy made, `rclone check` clean
- [ ] **B2:** sample restore verified, gallery records checked against object keys
- [ ] Backups stored in two places, encrypted, outside the repository
- [ ] Nothing in production was changed by this process (dump route removed or disabled, no restore run against live stores)
- [ ] Backup date and folder name written in the parity sheet header
- [ ] Re-run date set: repeat this checklist before cutover (Slice 12)
