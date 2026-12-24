# Back up and restore the database

The Supabase Free plan has **no backups**. This template includes a GitHub Actions workflow
(`.github/workflows/backup.yml`) that saves an encrypted copy of your data every day. It does
nothing until you give it two secrets.

## What gets backed up

All **data** in the `public`, `auth` and `storage` schemas: users, password hashes, two-factor
factors, profiles, your tables, and the list of uploaded files. The **schema** is not in the
backup because it is already in `supabase/migrations/`.

Uploaded **file contents** are not included (only their records). If files matter, also download
the bucket from the dashboard now and then, or see the
[Storage docs](https://supabase.com/docs/guides/storage) for copying buckets.

## Turn it on

1. Dashboard → **Connect** → copy the **Session pooler** connection string and put your database
   password in it.
2. Generate a long random passphrase (for example `openssl rand -base64 32`). **Save it in your
   password manager**: without it the backups cannot be opened.
3. GitHub → your repository → **Settings → Secrets and variables → Actions → New repository
   secret**:
   - `SUPABASE_DB_URL` = the connection string
   - `BACKUP_PASSPHRASE` = the passphrase
4. **Actions → Database backup → Run workflow** to test it. A file named
   `backup-<date>.sql.gpg` appears under the run's **Artifacts**.

Backups run daily and are kept for 14 days. They are encrypted before upload because anyone with
read access to the repository can download workflow artifacts.

## Restore

Practice this once on your local stack so you know it works before you need it.

1. Download the artifact (a zip) from the workflow run and unzip it.
2. Decrypt:

   ```bash
   gpg --decrypt backup-<date>.sql.gpg > data.sql
   ```

3. Get an **empty** database with the right schema:
   - Local practice: `npx supabase db reset --no-seed`
   - New hosted project: create it, `npx supabase link --project-ref <new-ref>`,
     `npx supabase db push`
4. Load the data with triggers paused, all or nothing:

   ```bash
   # Local: postgresql://postgres:postgres@127.0.0.1:54322/postgres
   # Hosted: the Session pooler connection string
   psql "<connection string>" --single-transaction -v ON_ERROR_STOP=1 \
     -c 'SET session_replication_role = replica' -f data.sql
   ```

   `session_replication_role = replica` stops the sign-up trigger from creating duplicate
   profiles while users are restored.

5. Sign in with an existing account to confirm. Delete `data.sql` afterwards: it contains every
   user's data in plain text.

You need `psql` ([PostgreSQL client tools](https://www.postgresql.org/download/)) and `gpg`
([GnuPG](https://gnupg.org/download/)).

## When you upgrade

Paid Supabase plans include daily backups and point-in-time recovery. You can then delete the two
secrets (the workflow skips itself) or keep it as an extra copy.
