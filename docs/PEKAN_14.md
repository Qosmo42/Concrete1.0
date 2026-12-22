# Pekan 14 • Deployment Bengkelin

- [Aplikasi React](https://bengkelin-103022430006.vercel.app)
- [API NestJS](https://bengkelin-api-103022430006.vercel.app)

Gunakan akun uji dan data fiktif. Semua akun terautentikasi melihat antrean yang sama.

## Pengembangan lokal

Gunakan Node.js 22.x terbaru. Jalankan npm ci di masing-masing folder. Jika belum ada .env, salin .env.example sebagai .env tanpa menimpa konfigurasi yang ada.

1. Di backend, isi DATABASE_URL untuk PostgreSQL lokal, JWT_SECRET acak, GROQ_API_KEY dan CORS_ORIGIN. Jalankan npx prisma migrate dev dan npm run start:dev.
2. Di frontend, gunakan VITE_API_URL=http://localhost:3001 dan jalankan npm run dev. Untuk build, pastikan VITE_API_URL diisi sebelum npm run build.
3. Jalankan npm test di kedua direktori.

## Production

Dua proyek Vercel terpisah memakai folder frontend dan backend. Frontend membaca VITE_API_URL saat build. Backend memerlukan JWT_SECRET, GROQ_API_KEY, GROQ_MODEL serta CORS_ORIGIN yang cocok dengan domain frontend. Integrasi Supabase menyediakan POSTGRES_PRISMA_URL untuk Prisma dan POSTGRES_URL_NON_POOLING untuk migrate.mjs. Jangan masukkan kredensial ke variabel VITE_ atau Git.

Vercel menjalankan nest build dan menerapkan migrasi tersimpan hanya untuk production. api/index.mjs mengekspor aplikasi Express dari hasil kompilasi. Uji GET /, registrasi, login, GET /servis dan POST /ai/parse-servis setelah deploy. Build dan deploy dari folder lokal dilakukan terpisah dari git push.
