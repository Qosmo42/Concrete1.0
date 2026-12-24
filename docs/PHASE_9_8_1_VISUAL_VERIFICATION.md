# Phase 9.8.1 — Visual Verification

Tanggal pemeriksaan: 12 Desember 2026

## Status implementasi aktual

- Four Arenas sekarang benar-benar dirender di `Home.vue` dari `resolveArenas()`
  menggunakan data kompetisi Inertia; tidak menggantikan sumber data backend.
- `ArenaBadge.vue` aktif pada setiap arena.
- `home.css` diimpor dari `app.css` dan dipakai oleh section `.hf-arenas`.
- `useHomeMotion.ts` aktif pada homepage, menggunakan GSAP/ScrollTrigger,
  cleanup `MatchMedia.revert()`, reduced-motion branch, dan guard perangkat low-tier.
- Logo WebP aktif melalui `<picture>` dengan fallback PNG.
- Footer redesign dan `BrutalButton` aktif.
- `collectiva2027.ts` dipakai sebagai blueprint/label fallback; tanggal dan status
  publikasi tetap berasal dari props kompetisi/event.

## Browser evidence

Chromium headless menggunakan fixture PostgreSQL terisolasi dan compiled assets.
Viewport yang diuji: 320, 375, 390, 768, 1024, 1440, 1920 px.

- Homepage, Four Arenas, sponsor area, footer: lulus.
- Dropdown Perlombaan, buka/tutup, Escape, mobile menu: lulus.
- Detail `plai-flaghunt`, `inovasi-baru`, `plai-sonic`, `plai-clash`: lulus.
- Horizontal overflow check: lulus pada seluruh viewport.
- Console error dan request localhost/HMR: tidak ditemukan.
- Screenshot: `/tmp/phase981-home-375.png` dan `/tmp/phase981-home-1440.png`.

Browser verification tidak mencakup dashboard admin/participant karena fixture
yang digunakan hanya public synthetic data dan scope ini tidak membuka halaman
admin.

## Quality gates

- Full Pest: 164 passed, 1,188 assertions.
- `npm run types:check`: passed.
- `npm run check`: passed setelah format Home.vue.
- Pint: passed.
- PHPStan: passed, zero errors.
- Production build: passed, 88 Vite manifest entries.
- Bundle output: `public/build` sekitar 1.5 MB; homepage JS sekitar 139 kB
  (54 kB gzip). GSAP ikut terbundel pada homepage karena motion aktif.
- `public/hot`: tidak ada.

## Limitasi

- Guidebook PDF 2026 tidak tersedia di workspace; konflik edisi/tanggal tetap
  pending approval.
- Fetch remote terbaru masih memerlukan konfigurasi autentikasi GitHub.
- Tidak ada push, deployment, migrasi produksi, atau aktivasi pendaftaran.
