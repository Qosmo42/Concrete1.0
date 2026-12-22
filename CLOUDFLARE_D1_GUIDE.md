# Panduan Migrasi & Deployment Cloudflare Workers + D1

Dokumen ini menjelaskan langkah lengkap untuk menjalankan **AI Creator Studio** di Cloudflare Workers dengan **Cloudflare D1 (SQLite)** sebagai satu-satunya database (tanpa Firebase, Supabase, atau Cloudflare R2).

## Arsitektur
- **Frontend**: React + Vite (hasil build di folder `dist/` disajikan via `[assets]` Worker).
- **Backend**: Cloudflare Workers (`worker/index.ts`).
- **Database**: Cloudflare D1 (`binding = "DB"`), seluruh skema ada di `schema.sql`.
- **AI**: Gemini Interactions API melalui `worker/gemini.ts` menggunakan Cloudflare Secret `GEMINI_API_KEY`.
- **File Media (gambar/video/audio)**: Disimpan di Google Drive; hanya nama file, tipe, ukuran, dan URL Google Drive yang dicatat di tabel `assets`.

## 1. Prasyarat
- Akun Cloudflare (paket gratis sudah mendukung Workers & D1).
- Repositori GitHub yang menyimpan kode ini.
- Node.js v20+ di komputer lokal.

```bash
npm install
npx wrangler login
```

## 2. Buat & Pasang Binding Database Cloudflare D1
Buat database di Cloudflare Dashboard (**Storage & Databases > D1 SQL Database > Create**) atau lewat CLI:
```bash
npx wrangler d1 create ai-creator-studio-db
```
Setelah database terbuat, hubungkan ke Worker dengan **salah satu** cara berikut (agar tidak muncul error `code: 10021`):

- **Cara A (Paling mudah — via Dashboard):** Buka Worker Anda > **Settings > Bindings > Add > D1 Database** → isi **Variable name**: `DB` → pilih database Anda → **Save & Deploy**.
- **Cara B (via `wrangler.toml`):** Hapus tanda `#` pada blok `[[d1_databases]]` di `wrangler.toml`, lalu ganti `database_id` dengan UUID asli dari Cloudflare (bukan teks placeholder):

```toml
[[d1_databases]]
binding = "DB"
database_name = "ai-creator-studio-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

> Catatan: Nama Worker pada `wrangler.toml` (`name = "ai-creator-studio"`) sebaiknya disamakan dengan nama Worker di Cloudflare Dashboard Anda jika berbeda.

## 3. Jalankan Migrasi `schema.sql`
Skema berisi 10 tabel utama (`users`, `projects`, `ideas`, `scripts`, `prompts`, `clients`, `calendar`, `assets`, `analytics`, `chat_history`) ditambah tabel pendukung autentikasi `sessions`.

**Migrasi lokal (untuk pengujian `wrangler dev`):**
```bash
npm run db:migrate:local
```

**Migrasi produksi (Cloudflare D1 remote):**
```bash
npm run db:migrate:remote
```

Verifikasi daftar tabel yang sudah terbuat:
```bash
npx wrangler d1 execute ai-creator-studio-db --remote --command="SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
```

## 4. Simpan Gemini API Key sebagai Cloudflare Secret
**Jangan pernah** menaruh `GEMINI_API_KEY` di `wrangler.toml`, kode frontend, atau GitHub.

```bash
npx wrangler secret put GEMINI_API_KEY
```
Masukkan kunci API Gemini Anda saat diminta. Untuk pengujian lokal di `wrangler dev`, buat file `.dev.vars` (sudah diabaikan git):
```env
GEMINI_API_KEY=isi_kunci_api_gemini_anda
```

## 5. Uji Secara Lokal dengan `wrangler dev`
```bash
npm run build
npm run worker:dev
```
Kemudian uji endpoint health check D1:
```bash
curl http://127.0.0.1:8787/api/health/d1
```
Pastikan respons menampilkan `"d1Connected": true`, `"status": "ok"`, dan seluruh 11 tabel berada di `tablesFound` (`missingTables: []`).

## 6. Deploy ke Cloudflare Workers
```bash
npm run worker:deploy
```
Atau hubungkan repositori GitHub di **Cloudflare Dashboard > Workers & Pages**:
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Tambahkan Secret `GEMINI_API_KEY` dan Binding D1 `DB -> ai-creator-studio-db` pada pengaturan Worker.

## 7. Verifikasi Setelah Deploy
1. Buka `https://<nama-worker>.workers.dev/api/health/d1` — pastikan `"d1Connected": true`.
2. Buka aplikasi di browser — layar login/daftar akun akan muncul otomatis saat D1 aktif.
3. Buat akun baru; setiap pengguna hanya dapat mengakses data miliknya sendiri (`WHERE user_id = ?`).
4. Catat metadata file media di menu **Aset Google Drive** (hanya tautan HTTPS Google Drive yang diterima).
5. Buka menu **Pengaturan** dan tekan **Uji Koneksi D1** untuk memverifikasi status dan latensi database secara langsung.

## Catatan Keamanan
- Password di-hash dengan **PBKDF2-SHA256** (100.000 iterasi, salt acak per pengguna) menggunakan Web Crypto API.
- Token sesi disimpan hanya sebagai hash **SHA-256** di tabel `sessions`.
- Seluruh query D1 memakai parameterized statement (`.prepare(...).bind(...)`).
- Tidak ada file binary gambar/video/audio yang disimpan di D1.
