# Laporan Verifikasi Phase 9.3.6 — Resource Optimization & Final Upload Verification

Tanggal: 10 Desember 2026 (Asia/Jakarta)  
Lingkup: inspeksi source dan host lokal PLAI, pengujian otomatis pada database tes terisolasi, serta pemeriksaan konfigurasi scanner privat. Tidak mengakses atau mengubah layanan produksi, tidak mengubah stack lain, tidak menjalankan Git, dan tidak mengaktifkan pendaftaran.

## 1. Ringkasan eksekutif

Hasil Phase 9.3.6 **PARTIALLY VERIFIED**. Baseline regresi dipertahankan: 154 tes lulus dengan 917 assertion dalam 19,896 detik. Pemeriksaan kode mengonfirmasi aliran chunk, perakitan, checksum, dan pemindaian dikirim secara streaming. ClamAV privat sehat dan pemeriksaan freshness tanda tangan dari adapter aplikasi lulus. Status database lokal dan 64 route juga diperiksa.

Pengujian benchmark baru untuk 100/250/500 MiB maupun konkurensi tidak dijalankan karena host saat ini memiliki sekitar 14,75 GB swap terpakai; pengukuran 100 MiB Phase 9.3.5 sebelumnya menembus batas aman minimal 2 GiB memori tersedia. Tidak ada browser tersambung dan tidak tersedia runtime FPM/proxy PLAI terisolasi. Tidak ada bukti baru untuk menyatakan kapasitas besar atau multi-user aman. Pendaftaran publik dan aktivasi produksi tetap **nonaktif**.

## 2. Analisis tekanan memori

Penyebab tunggal tekanan memori pada uji lama **tidak dapat dipastikan dari bukti yang tersedia**. Bukti Phase 9.3.5 hanya menunjukkan `MemAvailable` minimum 2.069.938.176 byte selama uji 100 MiB, sedikit di bawah ambang 2 GiB, dan ClamAV menggunakan sekitar 678–700 MB pada sampel. Sampel itu tidak merekam puncak memori PHP/FPM, proses scanner per permintaan, cgroup, swap I/O, dan proses host secara serentak. Karena itu tidak tepat menyimpulkan ClamAV satu-satunya penyebab.

Snapshot Phase 9.3.6: RAM total 16.644.902.912 byte; tersedia awal 3.167.891.456 byte dan 3.115.061.248 byte pada sampel berikutnya; swap total 18.307.805.184 byte, terpakai 14.745.456.640 byte, bebas 3.562.348.544 byte; load average 1,72/1,75/1,68. Cache OS sekitar 3,2 GB (sebagian reclaimable). Proses scanner sekitar 733 MB RSS pada sampel; kontainer scanner 786,8 MiB dan CPU 0,09% pada sampel berbeda. Browser desktop, proses worker/web lain, cache OS, aplikasi dan scanner berkontribusi pada host bersama, tetapi bukti ini tidak cukup untuk atribusi kausal.

Ambang minimal memori tersedia 2 GiB tidak diturunkan. Saya menghentikan/menahan pengujian beban sebelum dimulai karena swap terpakai tinggi membuat hasil tidak aman dan tidak representatif.

## 3. Pemeriksaan implementasi dan optimasi

- Endpoint chunk menghitung SHA-256 file temporary dengan `hash_file()` dan menyimpan stream ke private storage.
- Finalisasi merakit chunk berurutan dengan `stream_copy_to_stream()`, memeriksa ukuran/checksum menggunakan `filesize()`/`hash_file()`, lalu menghapus staging setelah commit.
- Adapter ClamAV mengirim file menggunakan protokol `INSTREAM` dengan frame 64 KiB; ia tidak membaca seluruh dokumen ke string PHP.
- PDF diperiksa melalui argumen proses aman, output terbatas, dan timeout lima detik menggunakan `pdfinfo`/`pdfdetach`. Hasil parser yang gagal, PDF terenkripsi, atau lampiran tertanam ditolak.
- Finalisasi dan scanning sinkron serta berlangsung dalam transaksi database dengan lock sesi/registrasi. Ini berpotensi memperpanjang transaksi, tetapi belum ada reproduksi contention terukur. Tidak dilakukan perubahan spekulatif.
- Tidak ada tuning kode, chunk, timeout, rate limit, atau kapasitas yang dilakukan karena tidak ada hasil baru yang membenarkan perubahan. Tidak ada batas ukuran kompetisi yang diubah.

## 4. Arsitektur scanner dan keamanan dokumen

ClamAV berjalan sebagai kontainer khusus proyek melalui jaringan privat; host port hanya loopback. Volume tanda tangan persisten. Compose menetapkan 2 CPU, limit RAM 4 GiB, reservasi 2 GiB, memori+swap 6 GiB, batas 128 PID, health check, dan empat pengecekan update harian. `clamd.conf`: `MaxThreads=4`, `MaxQueue=16`, batas berkas/stream 600 MiB, batas scan 750 MiB, waktu scan 600 detik, rekursi 20, hingga 10.000 file, pemindaian PDF/archive dan peringatan encrypted/limit. Nilai tersebut konfigurasi development, bukan validasi produksi.

Versi daemon/signature: ClamAV 1.5.5/28207, timestamp 10 Desember 2026 06:26 UTC; kontainer `healthy`; adapter `ClamAvDocumentScanner` tersedia dengan signature fresh. Error, timeout, batas scanner, dan ketidaktersediaan tetap menghasilkan status non-clean dan file non-clean disimpan di karantina privat.

Keterbatasan PDF masih berlaku: bukti sebelumnya menunjukkan PDF berisi teks EICAR dan PDF dengan lampiran EICAR tidak terdeteksi saat file kontainer dipindai, walaupun lampiran yang diekstrak terdeteksi. Validator saat ini menolak lampiran tertanam sebelum scan. Pemeriksaan `pdfinfo`/`pdfdetach` tidak membuktikan deteksi menyeluruh JavaScript, OpenAction, XFA, struktur PDF nonstandar, atau perbedaan parser. Clean ClamAV bukan jaminan dokumen bebas malware.

Kebijakan penerimaan di [DOCUMENT_ACCEPTANCE_POLICY.md](DOCUMENT_ACCEPTANCE_POLICY.md) berstatus **DRAFT_PENDING_OPERATOR_APPROVAL**. Usulan menolak PDF encrypted, rusak, dengan lampiran/active content yang dilarang, tipe tidak valid, checksum salah, malware positif, ukuran berlebih, dan file yang gagal diperiksa. Ketidaktersediaan/timeout/incomplete scan tidak boleh diterima. Operator harus menyetujui sebelum kebijakan disebut resmi. Tidak ada aturan ini yang diperlonggar.

## 5. Hasil benchmark dan konkurensi

Tidak ada benchmark Phase 9.3.6 yang dijalankan. Ini bukan hasil gagal aplikasi, melainkan pengujian tidak dilakukan demi keselamatan host.

| Tahap | Bukti sebelumnya | Phase 9.3.6 |
|---|---|---|
| Dua user × 512 KiB | Kedua unggahan selesai, scan clean, checksum cocok, sesi terpisah (Phase 9.3.5) | Tidak diulang |
| 100 MiB satu user | 63 chunk; transfer 4,761 dtk; finalisasi 25,499 dtk; total 30,259 dtk; checksum cocok (Phase 9.3.5) | Tidak diulang karena guard memori dan swap host |
| 250 MiB | Belum ada timing berulang | Tidak dijalankan |
| 500 MiB | Riwayat fungsional upload/download dari fase sebelumnya, bukan pengukuran Phase 9.3.6 | Tidak dijalankan |
| 5/10 user | Tidak dijalankan di Phase 9.3.5 | Tidak dijalankan |

Durasi finalisasi sebelumnya mencampur perakitan, inspeksi, scan dan penyimpanan; waktu scanner dan assembly terpisah tidak diukur. Tidak ada pengukuran throughput baru, puncak memory per proses, error rate atau kapasitas produksi.

## 6. Browser recovery

CUA mengembalikan `apps=[]`, `browsers=[]`; browser E2E baru tidak dapat dilakukan. Bukti historis Phase 9.3.5 mencakup gangguan jaringan lalu refresh/resume pada 5 MiB, retry HTTP 429 menggunakan `Retry-After`, dan redirect login yang tidak melakukan finalisasi. Tes fitur mencakup chunk duplikat/konflik, urutan, chunk hilang, idempotensi finalisasi, kepemilikan sesi, scanner failure dan cleanup. Skenario baru untuk expired auth/session nyata, storage penuh, interruption scanner dan server tidak dijalankan di browser fase ini. Bukti historis tidak dianggap sebagai pengujian ulang.

## 7. Runtime efektif dan batas ukuran

Database lokal dibuktikan secara sanitasi sebagai environment `local`, PostgreSQL, database `plai_collectiva`, host loopback. `php artisan migrate:status` read-only menunjukkan seluruh migrasi termasuk `2026_12_11_000001_add_document_management_lifecycle` berstatus `Ran`. Tidak ada migrasi fase ini.

Laravel membatasi total berkas secara default sampai 512.000 KiB, tunduk pada ukuran setiap requirement. Target chunk 5.120 KiB dinegosiasikan maksimum 80% dari PHP `upload_max_filesize` dan `post_max_size`, dengan batas bawah 256 KiB; maksimum 400 chunk; sesi 24 jam; maksimal 3 sesi aktif dan 500 MiB reservasi per akun. Chunk endpoint 120 permintaan/menit; operasi sesi/finalisasi 10/menit. Ini nilai source/config, bukan hasil FPM/proxy produksi.

FPM dan reverse proxy yang tersedia di host berasal dari konteks lain dan tidak diinspeksi/digunakan. Tidak ada runtime PLAI FPM/proxy terisolasi, jadi effective FPM `upload_max_filesize`, `post_max_size`, `memory_limit`, timeout/worker, proxy body/timeouts/buffering/temp, worker queue dan storage produksi **belum diverifikasi**. Nilai CLI Phase 9.3.5 tidak dianggap bukti FPM.

## 8. Ukuran dokumen dan kriteria performa

Dokumen persyaratan saat ini menyebut 500 MiB sebagai technical default untuk video band PLAISONIC; ini bukan bukti bahwa 250/500 MiB dibutuhkan atau aman pada kapasitas produksi. Tidak ditemukan persetujuan organizer untuk usulan 5/10/25/50/100 MiB per kategori. Semua usulan tersebut tetap proposal; tidak diterapkan dan dukungan chunked upload tidak dihapus.

Target 100 MiB ≤60 detik, 250 MiB ≤180 detik, 500 MiB ≤360 detik, target minimum 5 user, target pilihan 10 user, integritas 100%, paparan lintas user 0, penerimaan tanpa scan 0, dan OOM 0 tetap **menunggu persetujuan operator**. Tidak ada PASS performa yang dinyatakan.

## 9. Regresi otomatis

- `php artisan test`: 154 lulus, 917 assertion, 19.896 detik; konfigurasi PHPUnit menarget `plai_collectiva_test`.
- `npm run check`: lulus, 162 file format, 97 file lint tanpa peringatan.
- `npm run types:check`: lulus.
- `npm run build`: lulus, 3.833 modul; catatan nonfatal paket opsional `fontaine`.
- `composer validate --no-check-publish`: valid.
- `composer check-platform-reqs`: lulus.
- `composer run lint:check` (Pint): lulus.
- PHPStan dengan `--memory-limit=512M`: 0 error.
- `php artisan route:list --except-vendor`: 64 route.
- `php artisan migrate:status`: seluruh migrasi `Ran` pada DB development lokal terverifikasi; perintah read-only.
- `composer audit`: tidak ditemukan advisories; `npm audit`: 0 kerentanan (0 info/low/moderate/high/critical).

Rincian output tersanitasi: [evidence Phase 9.3.6](evidence/phase_9_3_6/).

## 10. Risiko tersisa dan rekomendasi kapasitas

Blocker teknis: isolated production-equivalent FPM/proxy/runtime, pengukuran besar/konkurensi dengan resource monitor, browser E2E lengkap, peak memory per proses, scan/assembly durations terpisah, serta storage/backup/restore/alerting produksi.

Keputusan operator/stakeholder: persetujuan kebijakan dokumen; ambang performa; keputusan organizer atas template/ukuran dokumen; privacy notice, consent/guardian, retensi/penghapusan dan window pendaftaran.

Untuk **lingkungan uji terisolasi awal**, bukan jaminan kapasitas produksi, rekomendasi sementara adalah 4 vCPU, RAM 8 GiB, disk privat cepat 100 GiB dengan ruang sementara terpisah/terpantau dan minimal 2 GiB MemAvailable selama tes. Jangan menggunakan swap sebagai pengganti RAM. Untuk kapasitas produksi lima pengguna atau berkas besar, gunakan sizing awal yang lebih konservatif (misalnya 8 vCPU/16 GiB RAM dan storage sesuai proyeksi retensi), lalu validasi melalui benchmark. Ini estimasi engineering, tidak diuji dan belum dicocokkan dengan anggaran IDR 100.000–250.000/bulan atau layanan tertentu; jangan membeli sebelum ukur kebutuhan dan biaya.

## 11. Perubahan dokumentasi dan keputusan

Dokumen baru: `UPLOAD_RESOURCE_OPTIMIZATION.md`, `UPLOAD_PERFORMANCE_REPORT.md`, `DOCUMENT_ACCEPTANCE_POLICY.md`, `PRODUCTION_UPLOAD_CONFIGURATION.md`, dan folder `evidence/phase_9_3_6/`. Dokumen yang diperbarui: laporan ini, `PROJECT_STATUS.md`, `TESTING_REPORT.md`, `README.md`, `AGENTS.md`, `DOCUMENT_STORAGE.md`, `DOCUMENT_STORAGE_POLICY.md`, `SECURITY_AUDIT.md`, `PRODUCTION_READINESS.md`, `PRE_PRODUCTION_ACTIVATION_RUNBOOK.md`, `REGISTRATION_BUSINESS_RULES.md`, dan `COMPETITION_REQUIREMENTS.md`.

Tanpa instruksi operator tambahan, saya tidak mengubah source/config runtime, tidak menerapkan batas dokumen baru, tidak menyetujui kebijakan atau ambang performa, tidak mengubah stack/infrastruktur, tidak menjalankan benchmark berisiko, dan tidak mengaktifkan pendaftaran.

## 12. Keputusan go/no-go terpisah

| Area | Status | Dasar |
|---|---|---|
| Ketepatan implementasi upload | **Partially verified** | Tes dan streaming source lulus; bukti E2E/ukuran besar adalah historis dan belum diulang. |
| Verifikasi keamanan dokumen | **Partially verified** | Fail-closed, quarantine, adapter segar; keterbatasan PDF dan persetujuan kebijakan tersisa. |
| Efisiensi resource | **Partially verified** | Jalur streaming ada; peak memory baru tidak diukur dan tekanan host belum terisolasi. |
| Kesiapan upload concurrent | **Blocked** | Tidak ada benchmark baru; 5/10 user tidak diuji. |
| Runtime production-equivalent | **Blocked** | Tidak tersedia FPM/proxy PLAI terisolasi. |
| Kesiapan situs informasi publik | **Partially verified** | Build/regresi lolos; tidak ada browser visual baru atau audit runtime publik fase ini. |
| Kesiapan pendaftaran penuh | **Not ready** | Keputusan privacy/consent/retensi/requirements dan gate teknis/operator masih terbuka. |

**Go/no-go:** **NO-GO** untuk aktivasi produksi maupun pendaftaran publik. Laporan ini bukan persetujuan operator atas dokumen atau threshold dan tidak mengubah feature flag/availability.
