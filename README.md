# Cheat Sheet N5 Jepang & Latihan

<p>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black">
  <img alt="TypeScript 7" src="https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white">
  <img alt="Node.js 20.9+" src="https://img.shields.io/badge/Node.js-20.9%2B-339933?logo=nodedotjs&logoColor=white">
</p>

🌸 **Belajar hiragana & kosakata N5 lewat cheat sheet interaktif dan kuis pilihan ganda — termasuk soal yang dibuat AI.**

> Japanese N5 cheat sheet & practice quiz built with Next.js and TypeScript.

🌍 **Demo:** [https://afikri99.github.io/Practice-Nihon-5/](https://afikri99.github.io/Practice-Nihon-5/)

<!-- Tambahkan tangkapan layar: ![Tampilan latihan](docs/screenshot.png) -->

## 📑 Daftar Isi

- [📖 Tentang](#-tentang)
- [✨ Fitur](#-fitur)
- [🧰 Tech Stack](#-tech-stack)
- [📋 Prasyarat](#-prasyarat)
- [📦 Instalasi](#-instalasi)
- [🚀 Menjalankan](#-menjalankan)
- [🎯 Cara Pakai](#-cara-pakai)
- [🔌 API Internal](#-api-internal)
- [📁 Struktur Proyek](#-struktur-proyek)
- [🔧 Troubleshooting](#-troubleshooting)
- [🌐 Deploy](#-deploy)
- [🔒 Keamanan](#-keamanan)
- [🚧 Batasan yang Diketahui](#-batasan-yang-diketahui)
- [📝 Catatan](#-catatan)
- [🤝 Kontribusi](#-kontribusi)

## 📖 Tentang

🎌 Proyek ini adalah website belajar mandiri untuk pemula bahasa Jepang (level JLPT N5). Materi disajikan dalam satu halaman bergaya buku catatan: sidebar navigasi, grid hiragana, dan tabel kosakata. Selain membaca materi, pengguna dapat menguji diri lewat kuis pilihan ganda dan mode soal AI.

✅ Latihan **Huruf** dan **Kosakata** berjalan sepenuhnya tanpa API. Mode **Soal AI** memakai layanan OpenAI-compatible dan menyimpan kredensial hanya di server.

## ✨ Fitur

- 📚 **Materi lengkap**: huruf hiragana (gojuon, dakuon, yoon), kata tanya, keterangan waktu, angka, hari/bulan/tanggal, jam, posisi, partikel, kata kerja, kata sifat, dan kosakata N5.
- 📝 **Latihan 10 soal** dengan tiga mode:
  - 🔤 **Huruf** — membaca hiragana menjadi romaji.
  - 📖 **Kosakata** — menebak arti kata N5.
  - 🤖 **Soal AI** — soal dibuat melalui API AI (OpenAI-compatible), dengan fallback ke kuis lokal jika gagal.
- 🌸 **Hiragana saja**: soal latihan tidak memakai katakana. Prompt AI dibatasi ke hiragana dan hasilnya difilter di server + client.
- 📱 **Sidebar responsif** dengan drawer untuk mobile dan scroll spy yang tetap menyorot section **Latihan** saat halaman berada di paling bawah.
- 💡 Pembahasan langsung muncul setelah menjawab, lengkap dengan skor, progress, dan tombol ulangi.
- 🔐 Kunci API hanya dibaca di server melalui Route Handler; tidak pernah dikirim ke browser.

## 🧰 Tech Stack

| Bagian | Teknologi |
| --- | --- |
| ⚡ Framework | Next.js 16 (App Router, Turbopack) |
| 🎨 UI | React 19 + TypeScript |
| 💅 Styling | CSS global dengan design token (`app/globals.css`), tanpa framework CSS |
| 🔌 API AI | Route Handler `app/api/generate/route.ts` |
| 🤖 AI provider | Endpoint OpenAI-compatible Chat Completions |

## 📋 Prasyarat

- 🟢 Node.js **20.9+** (diuji dengan Node.js 22)
- 📦 npm 10+
- 🔑 Akun dan API key dari provider AI yang mendukung Chat Completions (hanya untuk mode **Soal AI**)

## 📦 Instalasi

```bash
git clone https://github.com/afikri99/Practice-Nihon-5.git
cd Practice-Nihon-5
npm install
```

📄 Buat file `.env` dari contoh:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```bash
# macOS / Linux
cp .env.example .env
```

🔧 Isi konfigurasi AI di `.env`:

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `AI_API_URL` | Ya | Endpoint Chat Completions provider OpenAI-compatible. Boleh berakhir di `/v1`; route akan menormalkan ke `/v1/chat/completions`. |
| `AI_API_KEY` | Ya | Secret key provider. Jangan di-commit atau dibagikan. |
| `AI_MODEL` | Ya | Nama model yang mendukung Chat Completions. |
| `ACCESS_SECRET` | Ya | Rahasia server untuk kode akses harian semua fitur Soal AI. Jangan di-commit. |
| `ACCESS_GATE_ENABLED` | Tidak | Saklar gerbang: `on` (default) / `off`. Saat `off`, Soal AI tidak meminta kode dan bypass batas kode. |

💡 Contoh:

```env
AI_API_URL=https://api.openai.com/v1/chat/completions
AI_API_KEY=isi-secret-key-anda
AI_MODEL=gpt-4o-mini
ACCESS_SECRET=string-acak-panjang-anda
ACCESS_GATE_ENABLED=on
```

🙈 `.env` sudah masuk `.gitignore`. Next.js membaca `.env` secara otomatis di server; **restart** dev/server setelah mengubahnya.

> 🔑 Buat `ACCESS_SECRET` acak panjang, misalnya `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Jangan memakai nilai contoh dan jangan meng-commit nilainya.

> [!IMPORTANT]
> 🚨 Jangan pernah meng-commit `.env`, secret key, atau token API. Kredensial AI hanya dibaca oleh Route Handler di server dan tidak dikirim ke browser.

## 🚀 Menjalankan

```bash
npm run dev      # development, http://localhost:3000
npm run build    # build produksi
npm start        # menjalankan hasil build
npm run typecheck # cek TypeScript tanpa emit
npm run kode     # cetak kode akses harian dari ACCESS_SECRET
```

> 📌 Mode **Soal AI** (Latihan maupun Contoh Ujian) memerlukan server berjalan (bukan `file://`) dan `.env` AI yang valid. Jika `ACCESS_GATE_ENABLED=on` (default), diperlukan **kode akses harian**; jika `off`, kode tidak diminta. Mode **Huruf** dan **Kosakata** selalu bebas tanpa API/kode.

## 🎯 Cara Pakai

1. 🚀 Jalankan `npm run dev`, lalu buka `http://localhost:3000`.
2. 🧭 Pilih materi lewat sidebar, atau langsung menuju section **Latihan**.
3. 🎮 Pilih mode **Huruf**, **Kosakata**, atau **Soal AI**. Jika gerbang kode aktif (`ACCESS_GATE_ENABLED=on`), isi **Kode akses** harian (lihat `npm run kode`) lalu klik **Gunakan kode**.
4. ✅ Jawab soal pilihan ganda; skor, progress, dan pembahasan muncul langsung setelah menjawab.
5. 🔁 Klik **Soal berikutnya**, lalu **Lihat hasil** di akhir sesi. Gunakan **Ulangi** / **Buat soal baru** untuk sesi berikutnya.

🤖 Mode **Soal AI** memerlukan `.env` AI valid. Jika `ACCESS_GATE_ENABLED=on`, kode disimpan di `sessionStorage` per tab, dikirim lewat header `x-access-code`, dan kedaluwarsa saat tanggal Asia/Jakarta berganti. Jika kode salah/kedaluwarsa, kode tersimpan dihapus dan muncul pesan **"Kode salah atau sudah kedaluwarsa"**. Saat gerbang `off`, kolom kode tidak ditampilkan. Jika AI gagal, kuis lokal tetap tersedia sebagai fallback.

🌸 Semua soal latihan bebas katakana: prompt AI meminta hiragana dan soal yang mengandung katakana difilter sebelum ditampilkan.

## 🔌 API Internal

> 🔐 Saat gerbang aktif (`ACCESS_GATE_ENABLED=on`, default), kedua endpoint di bawah wajib menyertakan header `x-access-code` berisi kode harian. Tanpa kode atau kode salah → **401**; terlalu banyak percobaan → **429**; `ACCESS_SECRET` belum diatur di server → **503**. Saat gerbang `off`, header/ kode tidak diperlukan dan limit kode dilewati. Kode tidak pernah dicatat di log.

### `GET /api/generate?action=status`

Mengecek konfigurasi tanpa membocorkan key.

```json
{
  "ok": true,
  "configured": true,
  "model": "nama-model",
  "accessRequired": true
}
```

### `POST /api/generate`

Header: `x-access-code: <kode-harian>`

Body:

```json
{ "mode": "mixed", "count": 10 }
```

- `mode`: `hiragana` | `vocab` | `mixed` | `exam`
- `count`: 1–20 (default 10; tidak dipakai `exam`)

Respons mode latihan berisi array `questions` dengan bentuk:

```json
{
  "text": "みず",
  "prompt": "Apa arti kata ini?",
  "options": ["air", "api", "tanah", "batu"],
  "answer": "air",
  "explanation": "Kata みず (mizu) berarti air."
}
```

Mode `exam` mengembalikan `set` berisi `parts` (A–D) dan `essay` (E) untuk Contoh Ujian N5.

Soal yang mengandung katakana pada `text` akan dibuang sebelum dikirim ke client. Kode dibuat dari `HMAC-SHA256(ACCESS_SECRET, YYYY-MM-DD Asia/Jakarta)`, diambil 8 hex pertama, dan berubah otomatis tiap tengah malam WIB.

## 📁 Struktur Proyek

```
app/
  api/generate/route.ts   # status + generate soal AI (server-side)
  globals.css             # seluruh style & token desain
  layout.tsx              # root layout + metadata
  page.tsx                # materi cheat sheet + section Latihan
components/
  Sidebar.tsx             # navigasi, drawer mobile, scroll spy
  Table.tsx               # tabel materi (+ RawTable)
  KanaGrid.tsx            # grid hiragana
  Latihan.tsx             # kuis: Huruf, Kosakata, Soal AI
lib/
  content.ts, words.ts    # data materi hasil ekstraksi (hiragana & kosakata)
  romaji.ts               # konversi kana ke romaji
  quizData.ts             # pembuat soal lokal
  japanese.ts             # deteksi katakana
  scrollSpy.ts            # pemilihan section aktif di sidebar
  quizTypes.ts
```

## 🔧 Troubleshooting

- 🛑 **HTTP 503 — AI belum dikonfigurasi**: isi `AI_API_URL`, `AI_API_KEY`, dan `AI_MODEL` di `.env`, lalu restart server.
- 🔑 **HTTP 401 / 403**: `AI_API_KEY` salah, kedaluwarsa, atau tidak punya akses ke model yang dipilih.
- 🔍 **HTTP 404 “Data tidak ditemukan”**: biasanya `AI_API_URL` bukan endpoint Chat Completions. URL yang berakhiran `/v1` otomatis dinormalkan; pastikan provider mendukung `/v1/chat/completions`.
- ⏳ **HTTP 502 / timeout**: model atau upstream provider lambat/tidak merespons. Coba model lain yang tersedia di provider, lalu restart server.
- 🔐 **HTTP 401 — Kode salah atau sudah kedaluwarsa**: minta kode hari ini (WIB) dan masukkan lagi lewat kolom **Kode akses**.
- 🚦 **HTTP 429 — Batas percobaan/kuota**: tunggu sesuai `Retry-After`. 10 kode salah per IP per 10 menit, atau 30 permintaan sukses per kode per jam.
- 🔑 **HTTP 503 — ACCESS_SECRET belum diatur**: isi `ACCESS_SECRET` di `.env` server, lalu restart.
- 🔌 **Server AI tidak terjangkau**: jalankan lewat `npm run dev`/`npm start`, bukan membuka file HTML langsung.

## 🌐 Deploy

### 🆓 GitHub Pages (gratis, tanpa Soal AI)

Situs dipublikasikan sebagai situs statis di GitHub Pages. Cheat sheet serta latihan **Huruf** dan **Kosakata** berjalan penuh. Tab **Soal AI** dinonaktifkan karena GitHub Pages tidak menjalankan server, dan kunci API tidak boleh berada di sisi klien.

1. 📄 Pastikan file `.github/workflows/deploy.yml` ada di repository.
2. ⚙️ Di GitHub, buka **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. 🚢 Push ke branch `main`. Workflow akan build dan publish otomatis.
4. 🌍 Situs tersedia di [https://afikri99.github.io/Practice-Nihon-5/](https://afikri99.github.io/Practice-Nihon-5/).

Build statis diaktifkan lewat variabel `NEXT_PUBLIC_STATIC=1` yang sudah diatur di workflow. Pengembangan lokal tetap memakai `npm run dev` seperti biasa, dan Soal AI tetap aktif di sana jika `.env` terisi.

### 🖥️ Server Node.js (dengan Soal AI)

Untuk mengaktifkan **Soal AI**, deploy ke platform yang menjalankan Node.js (misalnya Vercel atau server sendiri):

1. 🔗 Hubungkan repository ke platform hosting.
2. 🔑 Isi `AI_API_URL`, `AI_API_KEY`, `AI_MODEL`, `ACCESS_SECRET`, dan `ACCESS_GATE_ENABLED=on` lewat pengaturan environment variables di platform tersebut, bukan lewat file di repository.
3. 🔢 Cetak kode harian dengan `npm run kode` (dari `ACCESS_SECRET`), lalu bagikan ke murid lewat kanal privat. Kode berganti otomatis tiap 00:00 WIB.
4. 🚢 Build dengan `npm run build`, jalankan dengan `npm start`.

Sebelum membuka situs ke publik, baca bagian [Keamanan](#-keamanan).

## 🔒 Keamanan

- 🚫 **Jangan pernah meng-commit** `.env`, secret key, atau token API. Hanya `.env.example` (berisi nilai contoh, bukan key asli) yang ikut di repository. Sebelum push, pastikan `git check-ignore -v .env` menampilkan aturan `.gitignore`, dan `git status` tidak menyertakan `.env`.
- 🔁 Jika key pernah ikut ter-commit (walau sudah dihapus), anggap bocor: cabut dan buat key baru di provider, karena riwayat Git tetap menyimpannya.
- 💸 **Semua fitur Soal AI** (Latihan dan Contoh Ujian) dilindungi **kode akses harian** bila `ACCESS_GATE_ENABLED=on` (default). `GET /api/generate?action=status` dan `POST /api/generate` menolak permintaan tanpa header `x-access-code` yang cocok dengan `HMAC-SHA256(ACCESS_SECRET, YYYY-MM-DD Asia/Jakarta)` (8 hex pertama). Tanpa `ACCESS_SECRET`, endpoint AI mengembalikan 503. Jika saklar `off`, gerbang dan limit kode dilewati — **jangan** dipakai di deployment publik.
- 🚦 Batas bawaan (saat gerbang ON): maksimal **10 kegagalan kode per IP per 10 menit** dan **30 permintaan AI sukses per kode per jam**. Header `Retry-After` disertakan saat 429. Probe status tanpa header tidak dihitung sebagai kegagalan agar UI bisa mendeteksi status gerbang; kode yang salah tetap dihitung. Hitungan disimpan di memori proses server: reset saat restart dan tidak dibagi antar-instance (serverless multi-instance).
- 🗝️ Kode akses **bukan pengganti keamanan penuh**: bagikan hanya ke pengguna yang berhak, jangan lewat saluran publik, dan tetap pasang batas pengeluaran di dashboard provider AI.
- 🧩 `ACCESS_SECRET`, `AI_API_KEY`, dan kode harian tidak pernah dikirim ke browser. Jangan menaruhnya di variabel `NEXT_PUBLIC_*` atau kode klien.
- 🌐 IP klien dibaca dari `x-forwarded-for` (entri pertama) atau `x-real-ip`. Di belakang reverse proxy, pastikan proxy menimpa header ini; jika tidak, klien dapat memalsukannya untuk menghindari batas percobaan per IP.

## 🚧 Batasan yang Diketahui

- 🤖 **Soal AI bisa salah.** Model bahasa kadang keliru pada hal dasar (misalnya bacaan huruf atau konjugasi), dan kunci jawabannya ikut salah. Gunakan mode **Huruf** dan **Kosakata** (data lokal) sebagai acuan, dan periksa soal AI yang meragukan terhadap cheat sheet.
- 🧠 Kualitas soal AI bergantung pada model yang dipilih di `AI_MODEL`.
- 🚦 Batas percobaan kode & kuota per jam disimpan di memori proses; pada deployment multi-instance/serverless batas dapat berbeda per instance dan ter-reset saat restart.
- 🎓 Cakupan materi mengikuti level N5; beberapa pola tata bahasa tingkat lanjut belum tercakup.

## 📝 Catatan

- 📌 Materi & bank soal lokal berada di `lib/content.ts` dan `lib/words.ts`. Saat memperbarui materi, jaga agar teks soal tetap hiragana.

## 🤝 Kontribusi

💖 Kontribusi berupa perbaikan materi, tambahan kosakata, atau perbaikan UI sangat diterima.

1. 🍴 Fork repository dan buat branch baru (`feat/nama-fitur` atau `fix/nama-bug`).
2. 🔒 Pastikan tidak ada secret di kode atau commit.
3. ✅ Jalankan `npm run typecheck` dan `npm run build` sebelum membuka Pull Request.
4. 📝 Jelaskan perubahan secara singkat di deskripsi PR.

💬 Untuk perubahan besar (misalnya menambah dukungan katakana atau kanji), sebaiknya buka issue terlebih dahulu agar arahnya bisa didiskusikan.