# Crescent & Co. — Production & Deployment Guide

## 1. Environment Variables

Copy `.env.example` to `.env` (or configure these keys in your hosting provider's environment manager):

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Database connection string (`file:./dev.db` for local SQLite, `mysql://...` for XAMPP MySQL, or `postgresql://...` for PostgreSQL). |
| `SESSION_SECRET` | Yes (Prod) | Minimum 32-character random secret used to HMAC-sign HTTP-only administrator session cookies. Generate with `openssl rand -hex 32`. |
| `NEXT_PUBLIC_SITE_URL` | Yes | Canonical public URL (e.g. `https://www.crescentandco.law`), used for `sitemap.xml`, `robots.txt`, and Open Graph metadata. |
| `CLOUDINARY_CLOUD_NAME` | Recommended | Cloudinary cloud name for managed production image delivery. |
| `CLOUDINARY_API_KEY` | Recommended | Cloudinary API key. |
| `CLOUDINARY_API_SECRET` | Recommended | Cloudinary API secret. |

> **Media Storage Behaviour**: When the three `CLOUDINARY_*` variables are configured, uploaded images are stored and served via Cloudinary (`res.cloudinary.com`). When left blank locally, images are validated and stored safely under `public/uploads/`.

---

## 2. Database Setup & Migration

### Option A: Local SQLite (Zero-Config Development)
```bash
npx prisma db push
npm run db:seed
```

### Option B: XAMPP MySQL (Local MySQL / MariaDB)
1. Start **MySQL** in the XAMPP Control Panel (`C:\xampp\xampp-control.exe`).
2. Create an empty database (e.g., `crescent_co`) in phpMyAdmin or MySQL CLI.
3. In `prisma/schema.prisma`, change `provider = "sqlite"` to `provider = "mysql"`.
4. Update `.env`:
   ```env
   DATABASE_URL="mysql://root:@localhost:3306/crescent_co"
   ```
5. Push schema and seed initial data:
   ```bash
   npx prisma generate
   npx prisma db push
   npm run db:seed
   ```

### Option C: Production PostgreSQL
1. Provision a PostgreSQL instance (Neon, Supabase, RDS, or Railway).
2. In `prisma/schema.prisma`, change `provider = "sqlite"` to `provider = "postgresql"`.
3. Set `DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/crescent_co?schema=public"`.
4. Run migrations and seed initial baseline settings:
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   npm run db:seed
   ```

---

## 3. Creating or Rotating the Single Administrator Account

There is **no public registration page**. Only one `AdminUser` record is permitted.

Run the CLI helper with a strong password (minimum 10 characters):

```bash
node scripts/create-admin.mjs admin@crescentandco.law "YourStrongUniquePassword!" "Managing Administrator"
```

If an administrator already exists, running this command securely updates that single administrator's email, name, and salted `scrypt` password hash without creating duplicate accounts.

---

## 4. Build & Production Start

```bash
npm run build
npm run start
```

Verify:
- Public site: `http://localhost:3000`
- Admin Portal: `http://localhost:3000/admin/login`
