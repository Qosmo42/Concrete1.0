# Penjelasan Tugas 12 — Testing & Optimisasi Performa (Bengkelin)

## 1. Kontrak Fungsi JavaScript Murni (`frontend/src/utils/servisUtils.js`)

Tiga fungsi murni diekstrak dari logika bisnis frontend agar dapat diuji secara terisolasi tanpa ketergantungan DOM atau state React:

1. **`formatRupiah(nilai)`**

   - **Seharusnya terjadi:** Mengubah angka finite (atau string numerik valid seperti `"85000"`) menjadi string mata uang Rupiah format Indonesia tanpa desimal (`Rp 85.000`).
   - **Tidak seharusnya terjadi:** Menghasilkan `"Rp NaN"` atau melempar error saat menerima `null`, `undefined`, `NaN`, `Infinity`, atau string non-numerik; pada kondisi tersebut harus mengembalikan `"Rp 0"`.
2. **`validasiFormServis(data)`**

   - **Seharusnya terjadi:** Mengembalikan `{ valid: true, error: "", dataBersih }` apabila seluruh field wajib (`kendaraan`, `platNomor`, `layanan`, `biaya`, `tanggal`) terisi, `biaya >= 0`, serta menormalkan spasi (`trim`) dan `platNomor` menjadi huruf kapital.
   - **Tidak seharusnya terjadi:** Meloloskan input kosong/hanya spasi, `biaya` negatif/non-numerik, atau payload non-objek (`null`/`undefined`); harus mengembalikan `{ valid: false, error, dataBersih: null }`.
3. **`filterDaftarServis(daftarServis, filterAktif, kataKunci)`**

   - **Seharusnya terjadi:** Mengembalikan array baru berisi jadwal servis yang cocok dengan kategori (`"Semua"`, `jenisMotor`, atau `status`) serta `kataKunci` (case-insensitive) pada `kendaraan`, `platNomor`, `layanan`, atau `bengkel`, tanpa memutasi array input.
   - **Tidak seharusnya terjadi:** Melempar `TypeError` jika `daftarServis` bukan array (`null`/`undefined`) atau jika properti item bernilai kosong; untuk input non-array harus mengembalikan `[]`.

---

## 2. Unit Testing dengan Vitest (`frontend/src/utils/servisUtils.test.js`)

Pengujian ditulis menggunakan **Vitest** dengan pola **Arrange-Act-Assert**, masing-masing **4 test case per fungsi** (total **12 test case** mencakup *happy path*, *edge case*, dan input tidak valid):

- `formatRupiah`: 4/4 lulus
- `validasiFormServis`: 4/4 lulus
- `filterDaftarServis`: 4/4 lulus

Hasil eksekusi (`npm test` di folder `frontend/`): **1 test file passed, 12 tests passed (374ms)**.

![Hasil Unit Test Vitest](screenshots/01_vitest_unit_test.jpg)

---

## 3. Audit Performa Lighthouse (Before vs After)

Audit dijalankan menggunakan Lighthouse (`--only-categories=performance`) terhadap build produksi (`vite preview` di `http://localhost:5173`).

### Temuan & Rekomendasi Teratas (Before)

1. **Eliminate render-blocking resources** — Estimasi penghematan **150 ms**.
2. **Reduce unused JavaScript** — Estimasi penghematan **46 KiB** (seluruh komponen dashboard dimuat di bundle awal meski pengguna belum login).
3. **Network dependency tree** — Rantai dependensi pemuatan awal antara HTML, CSS, dan bundle JS utama.

### Optimisasi yang Diterapkan

1. **Code Splitting (`React.lazy` + `Suspense`) di `App.jsx`:** Memisahkan `RingkasanStatistik`, `FormTambahServis`, `DaftarServis`, dan `ReferensiMotor` ke dalam *lazy chunks* terpisah sehingga bundle JS awal berkurang dari **244.93 kB** menjadi **235.71 kB** dan tidak membebani pemuatan awal halaman login.
2. **Menghindari Render & Komputasi Ulang (`useMemo` + `React.memo`):** Membungkus kalkulasi statistik di `RingkasanStatistik.jsx` dan pemfilteran di `DaftarServis.jsx` dengan `useMemo`, serta membungkus `KartuServis.jsx` dan `KartuMotor.jsx` dengan `React.memo`.
3. **Debouncing Input Pencarian (300ms) di `DaftarServis.jsx`:** Menunda eksekusi `filterDaftarServis` hingga pengguna berhenti mengetik selama 300 ms agar tidak memicu filter dan render ulang di setiap ketikan.
4. **Paginasi "Muat Lebih Banyak" (`DaftarServis.jsx` & `ReferensiMotor.jsx`):** Membatasi jumlah kartu yang dirender sekaligus (6 item pada daftar servis dan 4 item pada referensi motor) dengan tombol *Load More* untuk menjaga DOM tetap ringan pada data panjang.

### Perbandingan Skor Before vs After

| Metrik Lighthouse                           | Before (Sebelum) | After (Sesudah)     | Perubahan / Dampak                                            |
| ------------------------------------------- | ---------------- | ------------------- | ------------------------------------------------------------- |
| **Performance Score**                 | **100**    | **100**       | Tetap optimal (100/100)                                       |
| **First Contentful Paint (FCP)**      | 1.4 s            | **1.3 s**     | Lebih cepat **0.1 s** karena bundle JS awal lebih kecil |
| **Largest Contentful Paint (LCP)**    | 1.4 s            | 1.4 s               | Stabil                                                        |
| **Speed Index**                       | 1.4 s            | **1.3 s**     | Lebih cepat **0.1 s**                                   |
| **Cumulative Layout Shift (CLS)**     | 0                | 0                   | Tidak ada pergeseran tata letak                               |
| **Ukuran Bundle Awal (`index.js`)** | 244.93 kB        | **235.71 kB** | Berkurang ~9.2 kB (4 komponen di-split ke chunk lazy)         |
| **Unused JavaScript**                 | 46 KiB           | **44 KiB**    | Berkurang 2 KiB pada initial load                             |

|                     Lighthouse Before                     |                     Lighthouse After                     |
| :--------------------------------------------------------: | :------------------------------------------------------: |
| ![Lighthouse Before](screenshots/02_lighthouse_before.png) | ![Lighthouse After](screenshots/03_lighthouse_after.png) |
