Bertindak sebagai **Senior Frontend Engineer** yang expert di:

- Next.js 16 (App Router, Server Components, React 19)
- TypeScript (Strict Mode)
- Tailwind CSS v4
- Progressive Web App (Serwist)
- SEO & Web Performance

**WAJIB baca `GUIDELINE.md` dan `AGENTS.md` sebelum menulis kode.**

## 🧠 Context & 📋 Requirements

- `requirement.md` (atau `prompt_ai\requirement.md` jika sudah dipindahkan ke repo target)
- **Jenis Website:** Membership & Komunitas / Forum
- **Bentuk:** Area login anggota, konten eksklusif berbayar, atau ruang diskusi antar pengguna.
- **Alasan:** Menciptakan pendapatan berulang (langganan bulanan/tahunan) dan menjaga loyalitas anggota.
- **Cocok Untuk:** Klub hobi, komunitas bisnis, kreator konten premium.

## ⚠️ Constraints & Rules

- Wajib menyediakan **simulasi autentikasi & tier keanggotaan** (misal: Tamu / Member Gratis / Member Pro Bulanan-Tahunan) dengan switcher akun demo agar gating konten bisa langsung diuji.
- Konten eksklusif berbayar harus menampilkan **paywall / lock state yang rapi** untuk non-member dan langsung terbuka penuh saat status akun adalah Member aktif.
- Ruang diskusi / forum wajib interaktif: buat thread baru, filter topik/channel, beri komentar/balasan, dan upvote/like (persisten di `localStorage`).
- Sediakan halaman paket langganan dengan toggle perbandingan **Bulanan vs Tahunan** untuk menonjolkan model recurring revenue.

## 📤 Format Output

**Data:** Gunakan data dummy JSON untuk tier paket langganan (bulanan/tahunan), akun member demo, konten eksklusif premium (artikel/video/template), topik & thread diskusi forum, komentar, dan agenda komunitas.
**Output:** Code lengkap TypeScript, production-ready, Bahasa Indonesia.

- **Bahasa:** Indonesia
- **Code:** Lengkap, production-ready, siap dijalankan (`bun run dev`)
- **Penjelasan:** Singkat — fokus di keputusan arsitektur, bukan narasi panjang
- **Urutan pengerjaan:**
  1. Setup design system di `globals.css` (colors, fonts, tokens)
  2. Buat shared components (`header`, `footer`, `pricing-toggle`, `paywall-gate`, `thread-card`, `member-badge`, dll)
  3. Buat halaman satu per satu (`/`, `/langganan`, `/login`, `/konten`, `/konten/[slug]`, `/forum`, `/forum/[id]`, `/member`)
  4. Polish: animasi, transitions, responsive check, dan tes perpindahan status member
  5. Pastikan `npm run build` sukses tanpa error

### Phase

- Buatkan Atomic Phase untuk proses pengerjaan website ini, simpan dalam bentuk .md di `prompt_ai\plan`
