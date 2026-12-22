# Portofolio Alfian Firdaus

Web portofolio satu halaman untuk Hydrologist & GIS Specialist, dengan peta interaktif dan dashboard admin. Semua isi utamanya bisa diubah dari browser, tanpa menyentuh kode.

**Dibuat dengan:** Next.js 16, React 19, TypeScript, dan Leaflet. Tidak memakai database, karena isi web disimpan sebagai file.

## Daftar isi

1. [Mulai cepat](#1-mulai-cepat)
2. [Fitur](#2-fitur)
3. [Pemasangan lengkap](#3-pemasangan-lengkap)
4. [Memakai dashboard admin](#4-memakai-dashboard-admin)
5. [Memakai peta](#5-memakai-peta)
6. [Alur kerja program](#6-alur-kerja-program)
7. [API](#7-api)
8. [Memasang di server publik](#8-memasang-di-server-publik)
9. [Cadangan dan pemulihan](#9-cadangan-dan-pemulihan)
10. [Mengembangkan kode](#10-mengembangkan-kode)
11. [Jika ada masalah](#11-jika-ada-masalah)

## 1. Mulai cepat

Perlu [Node.js](https://nodejs.org) versi 24 dan [Git](https://git-scm.com).

```bash
git clone https://github.com/riefkiariyanto/mapsgis.git
cd mapsgis
npm install
```

Buat file `.env.local` di folder itu:

```
ADMIN_TOKEN=isi-dengan-teks-acak-yang-panjang
ADMIN_PASSWORD=password-minimal-12-huruf
```

Jalankan:

```bash
npm run dev
```

| Buka | Untuk |
|---|---|
| <http://localhost:3000> | Melihat web |
| <http://localhost:3000/admin> | Mengubah isi web |

Hentikan dengan `Ctrl + C`.

## 2. Fitur

**Untuk pengunjung**

- Profil, keahlian, proyek, riwayat kerja, sertifikat, dan kontak dalam satu halaman.
- Tumpukan foto yang bisa digeser, dan teks berjalan yang mengikuti arah gulir.
- Peta lokasi proyek dengan filter kategori.
- Peta layar penuh (tombol **Open Maps**) dengan pilihan tampilan jalan atau satelit, lapisan dan analisis hutan, analisis iklim, serta alat ukur, rute, buffer, dan isochrone.

**Untuk admin**

- Dashboard dengan login untuk mengubah teks, foto, titik peta, dan link media sosial.
- Perubahan langsung tampil, tanpa build ulang.
- API untuk mengubah isi dari skrip atau aplikasi lain.

## 3. Pemasangan lengkap

### Langkah 1: siapkan Node.js

Periksa versinya:

```bash
node -v
```

Jika belum ada atau versinya di bawah 24, pasang dari [nodejs.org](https://nodejs.org).

### Langkah 2: ambil kode dan pasang paket

```bash
git clone https://github.com/riefkiariyanto/mapsgis.git
cd mapsgis
npm install
```

### Langkah 3: buat `.env.local`

File ini menyimpan rahasia, jadi tidak ikut di GitHub dan harus dibuat sendiri di setiap komputer.

| Nama | Kegunaan | Syarat |
|---|---|---|
| `ADMIN_TOKEN` | Kunci API, dan bahan pengaman sesi login | Teks acak yang panjang |
| `ADMIN_PASSWORD` | Password masuk ke `/admin` | Minimal 12 huruf |

Buat teks acak untuk token dengan perintah ini:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Setiap kali `.env.local` diubah, jalankan ulang web.

### Langkah 4: jalankan

```bash
npm run dev
```

Folder `data/` dibuat otomatis saat isi pertama kali disimpan. Sebelum itu, web menampilkan teks bawaan.

## 4. Memakai dashboard admin

### Langkah umum

1. Buka `/admin` dan masuk dengan `ADMIN_PASSWORD`. Sesi berlaku 7 hari.
2. Pilih menu di samping.
3. Ubah isinya, lalu klik **Simpan**.
4. Muat ulang halaman utama untuk melihat hasilnya.

Panel **Pratinjau di web** menampilkan hasilnya sambil Anda mengetik. Pada daftar, yang tampil adalah item yang sedang dibuka, atau item pertama jika belum ada yang dibuka. Di **02 / Expertise**, **03 / Projects**, dan **05 / Experience**, semua kartu tampil sekaligus dan urutannya bisa diubah dengan menggesernya; di HP, geser lewat titik-titik di sudut kartu. Di ketiga menu itu, **Bagian atas & foto** (layar komputer), dan **04 / Locations**, pratinjaunya selebar halaman di atas formulir. Di peta lokasi, titik, filter, dan daftar proyek bisa diklik, dan lokasi baru muncul setelah titiknya diisi. Isi web baru berubah setelah **Simpan** diklik.

Titik oranye di menu menandai bagian yang belum disimpan. Perubahan yang belum disimpan tidak hilang saat berpindah menu, tetapi hilang jika tab ditutup. Browser akan bertanya lebih dulu.

### Isi tiap menu

| Menu | Yang diubah | Jumlah |
|---|---|---|
| Bagian atas & foto | Judul, judul miring, paragraf, keterangan kecil, dan tumpukan foto | 1–3 keterangan, 0–8 foto |
| Strip keahlian | Teks berjalan di pita gelap | 2–6 teks |
| 02 / Expertise | Kartu keahlian: ikon, judul, deskripsi, label | 1–8 kartu |
| 03 / Projects | Proyek: jenis, judul, deskripsi, label | 1–12 proyek |
| 04 / Locations | Titik di peta: nama, wilayah, koordinat, kategori, peran, deskripsi | 1–20 titik |
| 05 / Experience | Riwayat kerja dan pendidikan | 1–12 riwayat |
| Credentials | Sertifikat: nama dan keterangan | 1–10 sertifikat |
| Contact | Email dan link media sosial | 0–8 link |

Bagian 01 / ABOUT dan judul besar tiap bagian belum ada di dashboard. Ubah langsung di `app/page.tsx`.

### Mengelola daftar

Menu 02 sampai Contact memakai cara yang sama:

- **Membuka:** klik nama item.
- **Menambah:** klik tombol **+ Tambah** di bawah daftar.
- **Mengurutkan:** klik **↑**. Urutan di dashboard sama dengan urutan di web.
- **Menghapus:** klik **✕**.

Semuanya baru berlaku setelah **Simpan** diklik.

### Mengunggah foto

1. Buka **Bagian atas & foto**, lalu gulir ke **Tambah foto**.
2. Pilih foto JPG, PNG, atau WebP.
3. Isi keterangannya, lalu klik **Unggah foto**.

Urutan, keterangan, dan penghapusan foto baru berlaku setelah **Simpan** diklik. Geser foto di pratinjau untuk melihat foto berikutnya. Ini hanya untuk melihat, dan tidak mengubah urutan.

Foto diperkecil otomatis, dan lokasi GPS di dalamnya dihapus. Foto pertama tampil paling depan. Selama foto kurang dari tiga, sisanya diisi gambar lanskap.

### Menentukan titik di peta

Di menu **04 / Locations**, pilih salah satu cara:

- Klik langsung di peta kecil.
- Tempel koordinat dari Google Maps, misalnya `-6.47, 106.27`.

Kategori menentukan warna titik dan filternya.

### Menambah media sosial

Di menu **Contact**, isi nama dan alamat profil. `instagram.com/nama` otomatis menjadi `https://instagram.com/nama`. Untuk WhatsApp, pakai `https://wa.me/` diikuti nomor dengan kode negara, misalnya `https://wa.me/628123456789`.

## 5. Memakai peta

### Peta proyek (bagian 04)

- Centang atau hapus centang kategori untuk menyaring titik.
- Klik nama proyek di daftar untuk menuju lokasinya dan membuka keterangannya.

### Open Maps (tombol di menu atas)

Semua teks di Open Maps berbahasa Inggris. Tombol di kiri peta (di HP, di bawahnya) memilih menu yang ditampilkan: **Forest**, **Climate**, **Measure**, **Directions**, **Buffer**, atau **Isochrone**. Klik tombol yang sedang aktif untuk menyembunyikan menunya. Lapisan hutan dan hasil alat tetap tampil di peta saat berpindah menu, jadi bisa dilihat bersamaan.

Gambar kecil di pojok kanan bawah mengganti peta jalan ke satelit atau sebaliknya. Untuk menutup peta, klik **✕** di kanan atas atau tekan `Esc`.

#### Forest (hutan)

Menu ini punya tiga lapisan. Semuanya mati saat peta dibuka; nyalakan yang diperlukan.

| Lapisan | Isi | Pengaturan |
|---|---|---|
| Tree cover gain | Pohon yang tumbuh, 2000–2020 | Tahun awal, per lima tahun |
| Tree cover loss | Pohon yang hilang, 2001–2025 | Rentang tahun, tombol putar, kerapatan tajuk |
| Tree cover | Area yang tertutup pohon | Tahun data 2000 atau 2010, kerapatan tajuk |

Untuk menampilkan satu daerah saja, pakai pilihan **Area of Interest** di atas daftar lapisan. **Region** dan **Polygon** membuka kartu pengaturannya di samping menu:

- **Region**: ketik nama provinsi, kabupaten, kota, pulau, atau taman nasional, lalu klik **Search**. Kalau hasilnya lebih dari satu, pilih dari daftar.
- **Polygon**: klik titik-titik mengelilingi area yang diinginkan, 3 sampai 50 titik. Geser titiknya di peta untuk membetulkan bentuknya. Luas areanya ikut ditampilkan.
- **All**: menghapus filter.

Tombol ✕ hanya menutup kartunya, filternya tetap berlaku. Klik pilihannya lagi untuk membukanya. Di HP, kartu itu menggantikan menu sampai ditutup.

Di luar daerahnya peta digelapkan. Batas wilayahnya berasal dari OpenStreetMap, jadi bisa sedikit berbeda dari batas resmi.

Pengaturan lapisannya:

- Pada **Tree cover loss**, warna kuning berarti hilang di tahun-tahun awal, ungu di tahun-tahun terakhir. Tombol ▶ memutarnya tahun demi tahun.
- Ikon setengah lingkaran mengatur transparansi, ikon **i** menampilkan keterangan datanya.
- Geser titik-titik di kiri nama lapisan untuk mengubah urutan tumpukannya di peta.
- **Zoom to Indonesia** memperkecil peta ke seluruh Indonesia.

Datanya diambil langsung dari Global Forest Watch tanpa API key. Kehilangan pohon memakai Hansen Global Forest Change v1.13, dan tidak selalu berarti deforestasi. Jangan dipakai untuk menghitung luas pasti. Kalau versi baru terbit, ganti nomor versi dan `LOSS_YEARS` di `lib/forest.ts`.

##### Analyze Forest (analisis hutan)

Setelah memilih **Region** atau menggambar **Polygon**, klik **Analyze Forest** di menu. Kartunya terbuka di samping peta (di HP, di bawahnya) dan dihitung ulang setiap kali daerahnya berubah.

| Bagian | Isi | Data |
|---|---|---|
| Tree cover composition | Luas pohon dan bukan pohon, dibandingkan dengan provinsinya | Hansen GFC v1.13: pohon tahun 2000 yang belum hilang |
| Annual tree cover loss | Grafik 2001–2025 dengan garis tren | Hansen GFC v1.13 |
| Annual tree cover gain | Grafik 2018–2025 dengan garis tren | Sentinel-2 Land Cover: bukan pohon menjadi pohon |
| Change summary | Perubahan bersih, rasio, dan tabel per tahun | Hanya 2018–2025, tahun yang dimiliki kedua data |

- **ha / km²** mengganti satuan di semua bagian.
- Klik batang grafik untuk memilih tahunnya di kedua grafik.
- Perubahan bersih ditandai **Indicative** karena kedua datanya berbeda cara. Nyalakan **Like-for-like comparison** agar kehilangannya juga dihitung dari Sentinel-2.
- Persentase dihitung dari daratan, karena batas provinsi di OpenStreetMap ikut memuat laut.

Semua luas dihitung di browser dari piksel data aslinya (`lib/forest-worker.ts`, di Web Worker agar petanya tetap lancar), jadi tidak perlu server, akun, atau API key. Daerah seluas provinsi dibaca pada resolusi lebih rendah, lalu luas pohonnya dikoreksi dengan contoh beresolusi penuh (selisihnya sekitar 1% dari raster asli Hansen); keterangannya tertulis di bawah kartu. Hasilnya bukan statistik resmi.

#### Climate (iklim)

Tandai satu titik di peta atau ketik koordinatnya, lalu klik **Analyze Climate**. Titiknya bisa digeser, dan hasilnya ikut dihitung ulang.

| Bagian | Isi |
|---|---|
| Ringkasan | Suhu rata-rata, hujan per tahun, kecepatan angin, dan kelembapan pada periode yang dipilih |
| Temperature | Suhu rata-rata, tertinggi, dan terendah tiap bulan |
| Precipitation | Jumlah hujan tiap bulan |
| Wind | Kecepatan rata-rata dan resultan, arah resultan, dan wind rose |
| Humidity | Kelembapan relatif rata-rata tiap bulan |

- **Time series** menampilkan setiap bulan sejak 1981. **Monthly climatology** merata-ratakan Januari sampai Desember di semua tahun yang dipilih.
- Geser penunjuk atau jari di grafik untuk membaca nilainya. Dengan keyboard, pakai tombol panah.
- Arah angin adalah dari mana angin datang. Wind rose dihitung dari data per jam, paling banyak lima tahun terakhir dari periode yang dipilih.
- **Download CSV** tersedia untuk data bulanan, rata-rata per bulan, dan wind rose.

Datanya tidak butuh API key dan digabung dari tiga sumber, supaya nilainya mewakili titik yang ditandai, bukan rata-rata wilayah yang luas:

| Sumber | Dipakai untuk | Ukuran petak |
|---|---|---|
| [NASA POWER](https://power.larc.nasa.gov/) (MERRA-2) | Perubahan dari bulan ke bulan sejak 1981, arah angin, dan data per jam | 55 × 69 km |
| [CHELSA 2.1](https://chelsa-climate.org/) | Menyesuaikan suhu, kelembapan, dan kecepatan angin | 1 km, digambar bergaris putus-putus di peta |
| [CHPclim 2](https://data.chc.ucsb.edu/products/CHPclim/) | Menyesuaikan curah hujan (**datanya belum terpasang**) | 5,5 km, hanya daratan Indonesia dan sekitarnya |

Di tempat yang tidak punya data rinci, misalnya angin dan hujan di laut, nilainya tetap rata-rata kotak NASA POWER, dan kartunya memberi tahu. Arah angin selalu dari kotak besar itu. Bila CHELSA tidak bisa dihubungi, semua nilainya memakai kotak NASA POWER, dengan pemberitahuan dan tombol **Try again**. Semua angka adalah perkiraan, bukan pengukuran stasiun cuaca.

Dibandingkan dengan normal resmi 1991–2020 dari stasiun BMKG (kumpulan data WMO), selisih rata-ratanya:

| | Jumlah stasiun | Kotak NASA POWER saja | Setelah disesuaikan |
|---|---|---|---|
| Suhu rata-rata | 75 | 1,13 °C | 0,80 °C |
| Kelembapan relatif | 23 | 4,6 poin | 3,1 poin |
| Kecepatan angin | 22 | 1,26 m/s | 0,44 m/s |
| Hujan per tahun | 54 | 24% | 19% setelah data CHPclim terpasang |

Koreksi memakai stasiun-stasiun itu sendiri juga sudah diuji dengan menyembunyikan stasiunnya bergantian. Hasilnya tidak terbukti lebih baik, jadi tidak dipasang. Hanya hujan yang membaik, dan hanya bila digabung dengan CHPclim: selisih hujan per tahun dari 19% menjadi 15%.

Perhitungannya ada di `lib/climate.ts`. Rata-rata di titiknya dibaca lewat `GET /api/climate?lat=..&lng=..` (`lib/climate-normals.ts`), yang membatasi 30 petak baru per menit untuk semua pengunjung agar CHELSA tidak kebanjiran permintaan. Petak yang sudah tersimpan tidak dihitung. Data hujannya ada di `lib/rain-normals.bin.gz`. Berkas hujan itu masih kosong, jadi hujan untuk sementara memakai rata-rata kotak NASA POWER.

#### Measure, Directions, Buffer, dan Isochrone

| Alat | Fungsi | Cara pakai |
|---|---|---|
| Measure | Mengukur jarak garis lurus atau luas area | Pilih **Distance** atau **Area**, lalu tambahkan sampai 20 titik. Hasilnya langsung muncul |
| Directions | Mencari rute lewat jalan beserta jarak dan waktunya | Tambahkan 2–5 titik sesuai urutan, pilih moda transportasi, lalu **Get Directions** |
| Buffer | Menggambar area dalam radius tertentu | Tambahkan 1–5 titik dan atur radius 200 m–10 km. Lingkarannya langsung muncul; **Zoom to Buffers** memaskan petanya |
| Isochrone | Menampilkan area yang terjangkau lewat jalan | Tambahkan 1–5 titik, pilih moda transportasi dan durasi 5–60 menit, lalu **Generate Isochrones** |

Ada dua cara menambah titik:

- Klik **Add Points on Map**, lalu klik beberapa tempat di peta. Klik tombolnya lagi atau tekan `Esc` untuk selesai.
- Ketik koordinatnya, misalnya `-7.27, 112.74`, lalu klik **Add**. Formatnya sama dengan yang disalin dari Google Maps.

Nomor di daftar sama dengan nomor di peta. Titik di peta bisa digeser. Pada Directions dan Isochrone, mengubah titik, moda, atau durasi menghapus hasil sebelumnya, jadi hitung lagi setelahnya.

Hasil isochrone bisa ditampilkan sebagai **Area + Roads**, **Area** saja, atau **Roads** saja, dan bisa diganti tanpa menghitung ulang. Jalan hanya tersedia untuk durasi sampai 15 menit.

Setelah hasilnya muncul, klik **Download KMZ** untuk menyimpannya. Berkas itu berisi yang sedang tampil di peta, dan bisa dibuka di Google Earth, ArcGIS, atau QGIS.

Peta perlu internet, karena memakai layanan publik OpenStreetMap, Esri, Valhalla, Nominatim, Global Forest Watch, dan NASA POWER.

## 6. Alur kerja program

### Pengunjung membuka web

```
Pengunjung → app/page.tsx → cache → data/content.json
```

1. Halaman utama mengambil isi dari cache, jadi file tidak dibaca setiap kali.
2. Bagian yang belum pernah disimpan diisi dari `lib/default-content.ts`.
3. Peta baru dimuat saat pengunjung menggulir mendekatinya.

### Admin login

```
Password → dicocokkan dengan ADMIN_PASSWORD → sesi 7 hari disimpan di browser
```

Terlalu banyak password salah dalam satu menit membuat login ditolak sementara. Mengganti `ADMIN_PASSWORD` lalu menjalankan ulang web mengeluarkan semua sesi lama.

### Admin menyimpan perubahan

```
Dashboard → PATCH /api/content → cek login → cek isi → antrean → data/content.json → cache diperbarui
```

1. Dashboard mengirim hanya bagian yang diubah.
2. API menolak permintaan tanpa login.
3. API memeriksa isi, misalnya teks kosong atau terlalu panjang.
4. Perubahan masuk antrean, supaya dua penyimpanan bersamaan tidak saling menimpa.
5. Isi baru ditulis ke file, dan cache ditandai kedaluwarsa.
6. Pengunjung berikutnya melihat isi baru.

### Admin mengunggah foto

```
Pilih foto → diperkecil di browser → POST /api/photo → cek jenis file → data/
```

Jenis foto diperiksa dari isi filenya, bukan dari namanya.

## 7. API

Bagian ini hanya diperlukan untuk mengubah isi dari skrip atau aplikasi lain. API jalan bersama web, jadi tidak perlu dijalankan terpisah.

| Method | Alamat | Fungsi | Token |
|---|---|---|---|
| `GET` | `/api/content` | Membaca semua isi | Tidak |
| `PATCH` | `/api/content` | Mengubah sebagian isi | Ya |
| `GET` | `/api/photo/{id}` | Menampilkan satu foto | Tidak |
| `POST` | `/api/photo` | Menambah foto | Ya |
| `GET` | `/api/climate?lat=..&lng=..` | Rata-rata iklim 1 km di satu titik, dipakai menu Climate | Tidak |

Token dikirim sebagai header `Authorization: Bearer <ADMIN_TOKEN>`.

### Contoh dengan PowerShell 7

Siapkan token, cukup sekali per terminal:

```powershell
$token = (Get-Content .env.local | Select-String '^ADMIN_TOKEN=(.+)').Matches.Groups[1].Value
$auth = @{ Authorization = "Bearer $token" }
$api = "http://localhost:3000/api"
```

Membaca isi:

```powershell
Invoke-RestMethod "$api/content" | ConvertTo-Json -Depth 6
```

Mengubah judul:

```powershell
$isi = @{ hero = @{ title = "Reading water through"; titleEmphasis = "spatial data." } } | ConvertTo-Json -Depth 6
Invoke-RestMethod "$api/content" -Method Patch -Headers $auth -ContentType "application/json; charset=utf-8" -Body $isi
```

Menambah satu proyek tanpa menghapus yang lama:

```powershell
$lama = (Invoke-RestMethod "$api/content").projects
$baru = @{ type = "HYDROLOGY · INDONESIA"; title = "Flood Study"; description = "Hydrological modelling and flood mapping."; tags = @("HEC-RAS", "GIS") }
$isi = @{ projects = @($baru) + $lama } | ConvertTo-Json -Depth 6
Invoke-RestMethod "$api/content" -Method Patch -Headers $auth -ContentType "application/json; charset=utf-8" -Body $isi
```

Mengunggah foto:

```powershell
Invoke-RestMethod "$api/photo" -Method Post -Headers $auth -Form @{ file = Get-Item .\foto.jpg; alt = "Survei lapangan" }
```

Foto yang diunggah langsung lewat API disimpan apa adanya, termasuk lokasi GPS di dalamnya.

> **Daftar selalu diganti seluruhnya.** Saat mengubah `projects`, `photos`, atau daftar lain, kirim semua itemnya. Item yang tidak dikirim akan hilang.

### Bentuk data dan batasnya

| Nama | Isi | Batas huruf |
|---|---|---|
| `hero` | `title`, `titleEmphasis`, `lead`, `meta[]` | 80, 40, 300, 40 |
| `strip` | daftar teks | 40 |
| `photos` | `id`, `alt` (urutan dan keterangan saja) | `alt` 120 |
| `expertise` | `icon`, `title`, `description`, `tags[]` | 4, 60, 240, 40 |
| `projects` | `type`, `title`, `description`, `tags[]` | 80, 100, 320, 40 |
| `locations` | `title`, `location`, `category`, `role`, `description`, `coordinates` | 80, 80, –, 100, 200, – |
| `experience` | `date`, `title`, `role`, `description` | 40, 100, 100, 320 |
| `credentials` | `title`, `detail` | 100, 60 |
| `email` | alamat email | 80 |
| `socials` | `title`, `url` | 30, 200 |

- `tags` berisi 0–6 label. Jumlah item daftar lainnya sama dengan tabel di [bagian 4](#isi-tiap-menu).
- `coordinates` ditulis `[lintang, bujur]`, misalnya `[-6.47, 106.27]`.
- `category` diisi `energy`, `industry`, `water`, atau `esg`.
- Ukuran foto maksimal 4 MB.

### Kode error

Bentuknya selalu `{ "error": "penjelasan" }`.

| Kode | Arti |
|---|---|
| `400` | Isi salah, kosong, terlalu panjang, atau namanya tidak dikenal |
| `401` | Token salah, atau belum login |
| `404` | Foto tidak ditemukan |
| `413` | Foto lebih dari 4 MB |
| `415` | File bukan JPG, PNG, atau WebP |
| `503` | `ADMIN_TOKEN` belum diatur, atau sumber data iklim sedang tidak tersedia |

## 8. Memasang di server publik

1. Ikuti [pemasangan](#3-pemasangan-lengkap) sampai langkah 3, dengan token dan password baru yang berbeda dari laptop.
2. Salin folder `data/` dari laptop jika isinya ingin ikut dibawa.
3. Siapkan dan jalankan:

   ```bash
   npm run build
   npm start -- -H 127.0.0.1
   ```

   `-H 127.0.0.1` membuat web hanya bisa dibuka lewat server HTTPS di langkah berikutnya.

4. Pasang HTTPS di depannya. Tanpa HTTPS, login admin tidak berfungsi. Cara termudah adalah [Caddy](https://caddyserver.com), yang mengurus sertifikatnya sendiri. Isi `Caddyfile`:

   ```
   domain-anda.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```

5. Buat web menyala sendiri setelah server restart atau program berhenti. Di Linux, simpan ini sebagai `/etc/systemd/system/portofolio.service`, lalu sesuaikan pengguna dan foldernya:

   ```ini
   [Unit]
   After=network.target

   [Service]
   User=web
   WorkingDirectory=/srv/mapsgis
   ExecStart=/usr/bin/npm start -- -H 127.0.0.1
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```

   Aktifkan dengan `sudo systemctl enable --now portofolio`.

Pakai VPS atau server yang menyimpan file secara permanen. Vercel belum didukung, karena file yang ditulis di sana tidak bertahan.

### Memperbarui versi di server

```bash
git pull
npm install
npm run build
```

Lalu jalankan ulang web, misalnya `sudo systemctl restart portofolio`. Folder `data/` dan `.env.local` tidak terpengaruh.

### Sebelum dipublikasikan

- [ ] Email contoh `your.email@example.com` sudah diganti di menu **Contact**.
- [ ] Link LinkedIn sudah menuju profil yang benar.
- [ ] `ADMIN_PASSWORD` di server berbeda dari yang dipakai di laptop.
- [ ] Alamat web sudah memakai `https://`.
- [ ] Folder `data/` dan `.env.local` sudah dicadangkan.

### Batas layanan peta

Open Maps memakai server publik gratis. Nominatim (pencarian daerah), Valhalla (rute dan isochrone), dan petak peta OpenStreetMap hanya untuk pemakaian wajar, tanpa jaminan selalu tersedia. Citra satelit Esri juga punya syarat pemakaian sendiri. Untuk portofolio biasa ini cukup. Jika pengunjungnya ramai, ganti ke layanan berbayar atau server sendiri di `lib/basemaps.ts`, `lib/regions.ts`, dan `lib/valhalla.ts`.

## 9. Cadangan dan pemulihan

Git hanya menyimpan kode. Dua hal ini harus dicadangkan sendiri:

| Yang dicadangkan | Isi |
|---|---|
| Folder `data/` | Semua teks dan foto yang disimpan dari dashboard |
| File `.env.local` | Token dan password |

**Memulihkan:** hentikan web, kembalikan keduanya ke folder proyek, lalu jalankan lagi. Di server publik, jalankan `npm run build` sebelum `npm start`, supaya halaman tidak menampilkan isi lama.

**Kembali ke teks bawaan:** hapus `data/content.json`. Foto yang diunggah juga tidak tampil lagi, jadi salin dulu foldernya.

## 10. Mengembangkan kode

### Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Menjalankan web sambil mengedit kode |
| `npm run build` | Menyiapkan versi untuk server publik |
| `npm start` | Menjalankan hasil build |
| `npm test` | Menjalankan tes |
| `npm run lint` | Memeriksa kode |

### Susunan folder

| Letak | Isi |
|---|---|
| `app/page.tsx` | Halaman utama |
| `app/error.tsx`, `app/not-found.tsx` | Halaman saat terjadi kesalahan, dan saat alamat tidak ditemukan |
| `app/globals.css` | Gaya halaman utama |
| `styles/` | Gaya Open Maps: umum, Forest, Climate, dan layar kecil |
| `app/admin/` | Halaman dashboard dan login |
| `app/api/` | API isi web, foto, dan iklim |
| `components/portfolio-items.tsx` | Tampilan kartu, proyek, dan riwayat; dipakai halaman utama dan pratinjau |
| `components/admin/` | Formulir tiap menu dashboard |
| `components/ProjectMap.tsx` | Peta bagian 04 |
| `components/OpenMapModal.tsx`, `components/map-sidebar/` | Open Maps, menunya, dan alat Measure, Directions, Buffer, Isochrone |
| `components/forest/` | Menu Forest, filter daerah, dan analisis hutan |
| `components/climate/` | Menu Climate dan grafiknya |
| `components/ui/` | Tumpukan foto dan teks berjalan |
| `lib/content.ts` | Bentuk isi web dan pemeriksaan batasnya |
| `lib/default-content.ts` | Teks bawaan |
| `lib/content-store.ts` | Menyimpan, membaca, dan cache |
| `lib/storage.ts` | Tempat penyimpanan file |
| `lib/auth.ts`, `lib/api.ts` | Login dan penjaga API |
| `lib/basemaps.ts`, `lib/regions.ts`, `lib/valhalla.ts` | Peta dasar, pencarian daerah, serta rute dan isochrone |
| `lib/forest*.ts` | Lapisan hutan dan perhitungan luasnya |
| `lib/climate.ts`, `lib/climate-normals.ts` | Perhitungan iklim, dan pembacaan data 1 km di server |
| `lib/geo.ts`, `lib/kmz.ts` | Jarak, luas, dan pembuatan berkas KMZ |
| `lib/*.test.ts` | Tes, dijalankan dengan `npm test` |

### Menambah bagian baru ke dashboard

Contoh terpendek untuk ditiru adalah `components/admin/CredentialsSection.tsx`.

1. `lib/content.ts`: tambahkan tipe, batas di `LIMITS`, pemeriksa isi, dan namanya di `applyPatch`.
2. `lib/default-content.ts`: tambahkan isi bawaannya.
3. `components/portfolio-items.tsx`: buat tampilannya, agar halaman utama dan pratinjau selalu sama.
4. `components/admin/`: buat formulirnya, lalu daftarkan di `Dashboard.tsx` dan di `field` pada `CardListForm.tsx`.
5. `app/page.tsx`: tampilkan isinya.
6. `lib/content.test.ts`: tambahkan tes, lalu jalankan `npm test`.

### Menambah layanan luar

Browser hanya boleh menghubungi alamat yang terdaftar di `contentSecurityPolicy` dalam `next.config.ts`. Peta dasar atau layanan baru harus ditambahkan di sana.

## 11. Jika ada masalah

| Gejala | Solusi |
|---|---|
| Halaman tidak bisa dibuka | Jalankan `npm run dev` |
| Terminal menulis port 3000 sudah dipakai | Web sudah jalan di terminal lain. Pakai yang itu, atau hentikan dulu |
| Login menulis "belum diatur di server" | Buat `.env.local`, pastikan password minimal 12 huruf, lalu jalankan ulang web |
| "Terlalu banyak percobaan" | Tunggu satu menit |
| "Sesi berakhir" saat menyimpan | Salin teks yang belum disimpan, muat ulang halaman, lalu masuk lagi |
| Login di server selalu kembali ke halaman masuk | Pasang HTTPS |
| "This page could not be loaded" atau galat 500 | Biasanya `data/content.json` rusak karena diedit manual. Kembalikan dari cadangan |
| Peta kosong | Periksa internet. Untuk layanan baru, periksa `next.config.ts` |
| Isochrone gagal | Server publiknya sedang sibuk. Coba lagi sebentar lagi |
