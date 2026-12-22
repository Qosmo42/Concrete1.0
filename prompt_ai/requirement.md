## 🧠 Context

- **Nama Website:** Diserahkan ke AI (sesuai contoh klub hobi / komunitas bisnis / kreator konten premium)
- **Jenis Website:** Membership & Komunitas / Forum
- **Bentuk:** Area login anggota, konten eksklusif berbayar, atau ruang diskusi antar pengguna.
- **Alasan:** Menciptakan pendapatan berulang (langganan bulanan/tahunan) dan menjaga loyalitas anggota.
- **Cocok Untuk:** Klub hobi, komunitas bisnis, kreator konten premium.
- **Objective:** Membangun platform Membership & Komunitas / Forum dengan area login anggota, akses konten eksklusif berbayar berbasis paket langganan (bulanan/tahunan), serta ruang diskusi interaktif antar anggota.
- **Project Base:** Repository ini (`Init-nextjs-app`) — sudah ter-setup dengan Next.js 16, Tailwind CSS v4, TypeScript strict, Serwist PWA
- **Target Audience:** Anggota komunitas, penggemar niche/hobi tertentu, pelaku bisnis, atau audiens setia kreator yang mencari akses eksklusif dan jejaring diskusi.
- **Tujuan Bisnis:** Menciptakan pendapatan berulang (recurring revenue) dari langganan bulanan/tahunan sekaligus meningkatkan retensi dan loyalitas anggota.

## 📋 Requirements

### Halaman yang dibutuhkan

1. **Homepage** (`/`) — Value proposition komunitas, preview konten eksklusif & diskusi aktif, manfaat keanggotaan, testimoni member, dan CTA gabung membership.
2. **Paket Langganan (Membership Pricing)** (`/langganan`) — Toggle Bulanan vs Tahunan (hemat X%), perbandingan fitur tiap tier, FAQ langganan, dan simulasi aktivasi paket.
3. **Login / Area Anggota** (`/login` & `/member`) — Form login/registrasi (dengan tombol demo login instan untuk Member Gratis & Member Premium) serta dashboard status langganan, masa aktif, dan profil anggota.
4. **Perpustakaan Konten Eksklusif** (`/konten` & `/konten/[slug]`) — Daftar konten premium (artikel mendalam, video rekaman, resource) lengkap dengan paywall untuk non-member dan akses penuh untuk member berbayar.
5. **Ruang Diskusi / Forum** (`/forum` & `/forum/[id]`) — Daftar thread berdasarkan topik/channel, fitur buat topik baru, sistem komentar/balasan, upvote/like, dan badge tier member.

### Fitur Utama
- [ ] Sistem simulasi login anggota & pengaturan tier langganan (Tamu / Gratis / Member Berbayar)
- [ ] Mekanisme gating / paywall konten eksklusif berbasis status keanggotaan
- [ ] Toggle paket langganan Bulanan vs Tahunan dengan simulasi berlangganan
- [ ] Forum diskusi interaktif (buat thread, filter kategori, komentar/balasan, upvote — persisten di `localStorage`)
- [ ] Direktori & badge anggota aktif untuk menumbuhkan rasa memiliki di komunitas

### Desain & UI

- **Style:** Modern Community Hub & Exclusive Club — Serahkan ke AI sesuaikan dengan Thema Website
- **Color Palette:** Hangat, eksklusif, ramah interaksi komunitas — Serahkan ke AI sesuaikan dengan Thema Website
- **Typography:** Gunakan Geist (sudah setup) atau font lain dari Google Fonts
- **Layout:** Mobile-first, responsive
- **Dark Mode:** Wajib support

### Referensi Web
- Platform komunitas dan keanggotaan modern (gaya Circle/Substack/Patreon community hub) dengan navigasi forum dan konten premium yang menyatu mulus.
