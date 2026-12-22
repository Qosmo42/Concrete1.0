## Informasi Mahasiswa & Proyek

- **Nama Lengkap:** Thoriq Abdurrohman Taqy
- **NIM:** 103022430006
- **Kelas:** SE-48-04
- **Program Studi:** S1 Rekayasa Perangkat Lunak (Software Engineering)
- **Mata Kuliah:** Perancangan dan Pemrograman Web (CCK3DAB3)
- **Nama Aplikasi:** **Bengkelin** (Sistem Manajemen Servis Motor Konvensional & Motor Listrik)

---

# Bengkelin Fullstack (Pekan 13: Integrasi Layanan AI Berbasis API)

Proyek ini adalah pengembangan lanjutan aplikasi **Bengkelin** (React + Vite Frontend & NestJS + PostgreSQL + Prisma ORM Backend) dengan fokus pada **Unit Testing menggunakan Vitest** dan **Optimisasi Performa Frontend** berdasarkan audit Lighthouse.

---

## Ringkasan Pekerjaan Pekan 13

Fitur **"Isi Form dengan AI"**: pengguna menulis keluhan servis dalam bahasa bebas, lalu AI (Groq, model `openai/gpt-oss-20b`) mengubahnya menjadi **draf** form jadwal servis. Data baru tersimpan setelah pengguna menekan tombol simpan (*human-in-the-loop*).

1. **Endpoint AI `POST /ai/parse-servis` (`backend/src/ai/`)**
   - Dilindungi `JwtAuthGuard` dan dibatasi 5 request/menit (`@Throttle`).
   - Input divalidasi dengan `ParseServisDto` (10–500 karakter) sebelum dikirim ke model.
   - API key disimpan hanya di `backend/.env` (`GROQ_API_KEY`) dan tidak pernah ada di kode frontend.
   - Error provider (key kosong/salah, limit, timeout) dibalas dengan pesan yang jelas (503/502/504), bukan crash.
2. **Fungsi `normalize()` (`backend/src/ai/ai.normalize.ts`)**
   - Memvalidasi ulang setiap field dari model (plat nomor, enum jenis motor dan bengkel, rentang biaya, format tanggal, kata kunci layanan).
   - Field yang tidak valid diisi `null` dan dicatat di `peringatan`. Balasan mentah model tidak pernah diteruskan ke frontend.
   - 4 unit test Vitest (`ai.normalize.spec.ts`), termasuk kasus *prompt injection* "HACKED".
3. **Frontend (`FormTambahServis.jsx` + `api.js`)**
   - Panel AI mengisi form sebagai draf dengan banner peringatan. Pengguna tetap harus memeriksa dan menekan **"Tambahkan ke Jadwal"**.

Laporan lengkap (diagram arsitektur, trust boundary, pengujian kegagalan, dan OWASP Top 10 for LLM) ada di [docs/PENJELASAN_TUGAS_13.md](docs/PENJELASAN_TUGAS_13.md).

---

## Ringkasan Pekerjaan Pekan 12

1. **Ekstraksi & Kontrak Fungsi Murni (`frontend/src/utils/servisUtils.js`)**
   - `formatRupiah(nilai)`, memformat angka ke mata uang IDR secara aman (fallback ke `Rp 0` untuk input tidak valid).
   - `validasiFormServis(data)`, memvalidasi field wajib, biaya non-negatif, dan menormalkan spasi serta plat nomor kapital.
   - `filterDaftarServis(daftarServis, filterAktif, kataKunci)`, memfilter daftar servis berdasarkan kategori dan kata kunci tanpa memutasi data asli.
2. **Unit Testing dengan Vitest (`frontend/src/utils/servisUtils.test.js`)**
   - Total **12 test case** (4 per fungsi) dengan pola **Arrange-Act-Assert**, mencakup *happy path*, *edge case*, dan input tidak valid.
   - Seluruh **12 test lulus** (`npm test`).
3. **Optimisasi Performa Frontend**
   - **Code Splitting (`React.lazy` + `Suspense`)** pada komponen dashboard di `App.jsx` untuk mengurangi ukuran bundle awal (`244.93 kB` -> `235.71 kB`).
   - **Memoization (`useMemo` + `React.memo`)** pada `RingkasanStatistik.jsx`, `DaftarServis.jsx`, `KartuServis.jsx`, dan `KartuMotor.jsx`.
   - **Debouncing (300 ms)** pada input pencarian jadwal servis di `DaftarServis.jsx`.
   - **Paginasi "Muat Lebih Banyak"** di `DaftarServis.jsx` dan `ReferensiMotor.jsx`.

---

## Cara Menjalankan Proyek & Testing

### 1. Menjalankan Unit Test Frontend (Vitest)

```bash
cd frontend
npm install
npm test
```

### 2. Menjalankan Frontend React

```bash
cd frontend
npm run dev                   # Berjalan di http://localhost:5173
```

### 3. Menjalankan Backend NestJS + PostgreSQL (Opsional / Mode Fullstack)

```bash
cd backend
npm install --legacy-peer-deps
cp .env.example .env          # Sesuaikan DATABASE_URL, JWT_SECRET & GROQ_API_KEY
npx prisma migrate dev --name add_user_auth
npm run start:dev             # Backend berjalan di http://localhost:3001
```

### 4. Menjalankan Unit Test Backend (normalize AI - Pekan 13)

```bash
cd backend
npm test
```

---

## Dokumentasi & Screenshot

Laporan lengkap (kontrak fungsi, hasil unit test, perbandingan Lighthouse Before vs After, dan penjelasan optimisasi) tersedia di [docs/PENJELASAN_TUGAS_12.md](docs/PENJELASAN_TUGAS_12.md).

### Screenshot Tahapan (`docs/screenshots/`)

| Tahapan                   | Screenshot                                                      |
| ------------------------- | --------------------------------------------------------------- |
| Hasil Unit Test Vitest (12/12 Passed) | ![Vitest](docs/screenshots/01_vitest_unit_test.jpg) |
| Audit Lighthouse (Before) | ![Lighthouse Before](docs/screenshots/02_lighthouse_before.png) |
| Audit Lighthouse (After)  | ![Lighthouse After](docs/screenshots/03_lighthouse_after.png)   |
| Tampilan Desktop          | ![Desktop](docs/screenshots/04_desktop_bengkelin_week12.png)    |
| Tampilan Mobile           | ![Mobile](docs/screenshots/05_mobile_bengkelin_week12.png)      |

### Screenshot Pengujian AI Pekan 13 (`docs/screenshots/`)

| Tahapan                          | Screenshot                                                      |
| -------------------------------- | --------------------------------------------------------------- |
| API Key Kosong (503)             | ![Key Kosong](docs/screenshots/06_ai_key_kosong.png)            |
| API Key Rusak (502)              | ![Key Rusak](docs/screenshots/07_ai_key_rusak.png)              |
| Uji Prompt Injection             | ![Injection](docs/screenshots/08_ai_prompt_injection.png)       |
| Unit Test normalize() (4/4)      | ![Test](docs/screenshots/09_ai_normalize_test.png)              |
| Happy Path (Draf Form dari AI)   | ![Happy Path](docs/screenshots/10_ai_happy_path.png)            |
