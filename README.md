# Rakita — Marketplace UMKM

Platform marketplace multi-vendor untuk UMKM. Laravel 10 + Livewire 4 + Tailwind CSS.

## Fitur

- Storefront publik: katalog, pencarian & filter live, keranjang, checkout lintas toko
- Simulasi pembayaran QRIS (tanpa payment gateway asli)
- Pendaftaran penjual publik (`/jadi-penjual`) + approval admin
- Promo & flash sale per produk, kupon diskon
- Ulasan produk terverifikasi (hanya pembeli yang pesanannya selesai & dibayar)
- Lacak pesanan publik tanpa login
- Dashboard admin (approval toko, kelola kategori/produk/user/kupon, laporan PDF)
- Dashboard seller (kelola produk & pesanan masuk toko sendiri)

## Instalasi lokal

### 1. Prasyarat
- PHP 8.1+, Composer
- Node.js + npm
- MySQL/MariaDB (XAMPP/Laragon cukup)

### 2. Clone & install dependency
```bash
composer install
npm install
```

### 3. Konfigurasi environment
```bash
cp .env.example .env
php artisan key:generate
```
Edit `.env`, sesuaikan kredensial database:
```
DB_DATABASE=db_tokowebii
DB_USERNAME=root
DB_PASSWORD=
```

### 4. Siapkan database
Buat database kosong bernama `db_tokowebii`, lalu import dump yang sudah disediakan (`db_tokowebii.sql`) lewat phpMyAdmin, atau:
```bash
mysql -u root db_tokowebii < db_tokowebii.sql
```
Dump ini sudah berisi seluruh skema + data contoh (kategori, produk, akun dummy di bawah).

Alternatif tanpa dump — bangun dari migration+seeder kosong:
```bash
php artisan migrate:fresh --seed
```

### 5. Buat symlink storage (untuk foto produk)
```bash
php artisan storage:link
```

### 6. Build asset
```bash
npm run build
```
Untuk development dengan hot-reload:
```bash
npm run dev
```

### 7. Jalankan server
```bash
php artisan serve
```
Buka `http://127.0.0.1:8000`.

## Akun dummy

| Peran | Email | Password | Keterangan |
|---|---|---|---|
| Admin | `admin@admin.com` | `P@55word` | Akses penuh backend: `/backend/login` |
| Seller (sudah ada toko) | `sopianaji@admin.com` | `P@55word` | Toko "Singkong Kita", sudah disetujui |

Buat akun customer (pembeli) atau seller baru langsung dari storefront:
- Customer: `/customer/register`
- Seller baru: `/jadi-penjual` (daftar akun + toko sekaligus, status toko menunggu persetujuan admin)

## Struktur penting

- `routes/web.php`, `routes/{seller,admin,storefront,checkout}.php` — semua route terpisah per modul
- `app/Services/` — logic inti: `PlaceOrder` (checkout), `ProductPricing` (harga promo/flash sale), `CouponRedemption`, `QrisSimulator`
- `app/Livewire/` — komponen interaktif (katalog, keranjang, pembayaran)
- `resources/views/storefront/`, `resources/views/backend/`, `resources/views/seller/`, `resources/views/admin/` — tampilan per area

## Catatan

- Pembayaran QRIS adalah **simulasi** — QR dan tombol "Saya Sudah Bayar" tidak terhubung ke bank/payment gateway asli, cocok untuk keperluan demo/tugas.
- Beberapa foto produk contoh memakai foto representatif berlisensi terbuka (bukan foto asli), sumber & lisensinya tercatat di `docs/foto-produk-sumber.md`.
- `APP_DEBUG` di `.env` production/submission **harus** `false` agar error tidak menampilkan stack trace mentah ke pengguna.
