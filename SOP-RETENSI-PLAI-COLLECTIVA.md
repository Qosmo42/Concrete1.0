# STANDARD OPERATING PROCEDURE (SOP)
## RETENSI, ANONIMISASI, DAN PENGHAPUSAN DATA PRIBADI
### PLAI COLLECTIVA

| Informasi | Keterangan |
|---|---|
| Institusi | Politeknik Artificial Intelligence Budi Mulia Dua |
| Sistem | PLAI COLLECTIVA |
| Nomor dokumen | SOP-COLLECTIVA-DP-001 (Usulan) |
| Versi | 1.0 |
| Klasifikasi | Internal |
| Status | Draf untuk persetujuan institusi |
| Tanggal efektif | Ditetapkan setelah persetujuan |

### 1. Tujuan

Prosedur ini bertujuan memastikan bahwa data pribadi yang dikumpulkan melalui sistem PLAI COLLECTIVA hanya disimpan selama diperlukan, dilindungi selama masa pemrosesan, serta dihapus atau dianonimisasi secara aman setelah tujuan pemrosesan berakhir.

### 2. Dasar hukum

Prosedur ini mengacu pada:

- Undang-Undang Republik Indonesia Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi, khususnya ketentuan mengenai penghentian pemrosesan, penghapusan, dan pemusnahan data pribadi.
- Privacy Policy PLAI COLLECTIVA yang berlaku.
- Terms & Conditions PLAI COLLECTIVA yang berlaku.
- Kebijakan internal institusi mengenai keamanan informasi dan pengelolaan data pribadi.

### 3. Ruang lingkup

Prosedur berlaku terhadap seluruh data pribadi yang dikelola melalui:

- Database aplikasi.
- Penyimpanan dokumen privat.
- Penyimpanan sementara dan karantina dokumen.
- Cache dan antrean pekerjaan.
- Log aplikasi dan keamanan.
- Backup database dan penyimpanan.
- Salinan dokumen yang dikelola panitia.
- Lingkungan pengujian apabila terdapat data pribadi di dalamnya.

### 4. Prinsip pengelolaan data

Pengelolaan data wajib menerapkan prinsip:

1. Pembatasan tujuan pemrosesan.
2. Minimalisasi pengumpulan data.
3. Pembatasan masa penyimpanan.
4. Kerahasiaan dan keamanan data.
5. Akuntabilitas pengelolaan.
6. Perlindungan khusus terhadap data pribadi anak.
7. Penghapusan yang dapat diverifikasi.

### 5. Masa retensi

Data pribadi yang berkaitan langsung dengan pendaftaran dan pelaksanaan kompetisi disimpan maksimal 30 hari kalender setelah tanggal penutupan resmi edisi acara.

Tanggal penutupan resmi ditetapkan oleh panitia yang berwenang dan dicatat dalam sistem.

Data yang wajib dihapus meliputi:

- Identitas pribadi peserta dan anggota tim.
- Nomor identitas pendidikan.
- Identitas dan kontak guru pendamping.
- Surat delegasi sekolah.
- Dokumen persyaratan kompetisi.
- Identitas akun permainan.
- Proposal dan tautan dokumen yang tidak lagi diperlukan.
- Salinan dokumen dan data sementara.
- Informasi pribadi lainnya yang tidak memiliki dasar pemrosesan lanjutan.

Data dapat dihapus lebih awal apabila tujuan pemrosesan telah berakhir atau terdapat permintaan penghapusan yang sah.

### 6. Data yang dapat dipertahankan

Institusi dapat mempertahankan:

- Informasi edisi acara.
- Informasi kompetisi dan jadwal.
- Statistik yang telah dianonimisasi secara permanen.
- Informasi administratif yang tidak mengandung data pribadi.
- Bukti persetujuan dan catatan yang diperlukan untuk memenuhi kewajiban hukum.
- Informasi publikasi yang masih memiliki dasar pemrosesan yang sah.

Akun pengguna yang digunakan untuk edisi berikutnya dapat dipertahankan sepanjang masih memiliki tujuan dan dasar pemrosesan yang sah.

Akun yang tidak lagi diperlukan wajib dievaluasi untuk penghapusan.

### 7. Penanggung jawab

**Institusi**

Menetapkan kebijakan, memberikan persetujuan, serta memastikan kepatuhan terhadap peraturan pelindungan data pribadi.

**Ketua panitia**

Menetapkan penutupan resmi acara dan mengonfirmasi bahwa kegiatan administrasi telah selesai.

**Administrator COLLECTIVA**

Melakukan inventarisasi data, pemeriksaan daftar penghapusan, dan verifikasi hasil.

**Tim teknis atau DevOps**

Menjalankan penghapusan secara aman, mengelola backup, memastikan keamanan penyimpanan, dan menyediakan bukti pelaksanaan.

### 8. Prosedur penutupan acara

Setelah acara dinyatakan selesai:

1. Ketua panitia menetapkan tanggal dan waktu penutupan resmi.
2. Administrator mencatat penutupan dalam sistem.
3. Sistem menghitung batas retensi 30 hari.
4. Pendaftaran dan perubahan data peserta dinonaktifkan.
5. Akses terhadap data pribadi dibatasi hanya untuk penyelesaian administrasi yang sah.
6. Sistem menjadwalkan proses persiapan penghapusan.

### 9. Persiapan penghapusan

Paling lambat tujuh hari sebelum batas retensi:

1. Sistem menghasilkan laporan data yang akan dihapus tanpa menampilkan informasi pribadi yang tidak diperlukan.
2. Administrator memeriksa cakupan data.
3. Panitia memastikan tidak terdapat kebutuhan pemrosesan lanjutan yang sah.
4. Data yang tunduk pada kewajiban hukum atau sengketa dipisahkan melalui mekanisme legal hold.
5. Petugas berwenang menyetujui pelaksanaan penghapusan.
6. Tim teknis memastikan mekanisme penghapusan dan pencatatan berfungsi.

Persetujuan operasional harus diselesaikan sebelum batas retensi. Keterlambatan persetujuan internal tidak boleh dijadikan alasan perpanjangan penyimpanan tanpa dasar yang sah.

### 10. Prosedur penghapusan

Penghapusan dilaksanakan paling lambat pada batas retensi yang ditentukan.

Tahapan pelaksanaan:

1. Memastikan identitas edisi acara yang menjadi sasaran.
2. Memastikan data tidak termasuk pengecualian yang sah.
3. Menghapus dokumen dari penyimpanan privat.
4. Menghapus dokumen sementara dan karantina yang terkait.
5. Menghapus atau menganonimisasi data pribadi pada database.
6. Membersihkan cache, session, dan antrean yang masih menyimpan data terkait apabila diperlukan.
7. Memastikan data tidak lagi dapat diakses melalui aplikasi.
8. Mencatat hasil penghapusan dan kegagalan yang terjadi.
9. Melakukan verifikasi ulang terhadap seluruh cakupan penghapusan.

Soft delete tidak dianggap sebagai penghapusan permanen apabila data pribadi masih tersimpan dan dapat dipulihkan melalui aplikasi.

### 11. Anonimisasi

Data statistik dapat dipertahankan setelah proses anonimisasi yang tidak memungkinkan identifikasi kembali peserta secara wajar.

Contoh informasi yang dapat dipertahankan:

- Jumlah pendaftar per edisi.
- Jumlah tim per kompetisi.
- Jumlah pendaftaran yang disetujui atau ditolak.
- Statistik partisipasi tahunan.

Nama, nomor identitas, kontak, identitas akun permainan, dan atribut yang memungkinkan identifikasi kembali wajib dihapus.

Penggantian identitas dengan kode atau hash yang masih dapat dikaitkan dengan individu tidak dianggap sebagai anonimisasi permanen.

### 12. Pengelolaan backup

Backup disimpan menggunakan sistem rotasi dengan masa simpan maksimal 30 hari sejak backup dibuat, kecuali terdapat dasar penyimpanan lain yang sah dan terdokumentasi.

Backup yang masih mengandung data pribadi setelah penghapusan pada sistem aktif:

- Wajib dilindungi dengan enkripsi dan pembatasan akses.
- Tidak boleh digunakan untuk pemrosesan rutin.
- Wajib kedaluwarsa sesuai jadwal retensi backup.
- Tidak boleh diperpanjang tanpa dasar yang sah.

Apabila backup dipulihkan, penghapusan data yang sebelumnya telah dilakukan wajib diterapkan kembali sebelum sistem dibuka untuk pengguna.

Institusi wajib menyetujui secara khusus kemungkinan keberadaan data dalam backup setelah batas retensi sistem aktif.

### 13. Pengecualian dan legal hold

Penghapusan dapat ditunda terhadap data tertentu apabila diperlukan untuk:

- Memenuhi kewajiban hukum.
- Menyelesaikan sengketa.
- Menangani insiden keamanan.
- Memenuhi permintaan pihak berwenang yang sah.

Setiap pengecualian wajib memiliki alasan, dasar pemrosesan, cakupan data, penanggung jawab, dan tanggal evaluasi.

Pengecualian tidak boleh diterapkan secara menyeluruh apabila hanya sebagian data yang diperlukan.

### 14. Permintaan penghapusan oleh subjek data

Peserta atau pihak yang berwenang mewakilinya dapat mengajukan permintaan penghapusan melalui kanal resmi COLLECTIVA.

Institusi wajib:

1. Menerima dan mencatat permintaan.
2. Memverifikasi identitas dan kewenangan pemohon secara proporsional.
3. Menilai dasar dan cakupan permintaan.
4. Melaksanakan penghapusan apabila persyaratan terpenuhi.
5. Memberikan informasi mengenai hasil penanganan kepada pemohon.
6. Mendokumentasikan alasan apabila terdapat pembatasan atau penundaan yang sah.

Penanganan dilakukan sesuai ketentuan hukum yang berlaku.

### 15. Audit dan bukti penghapusan

Setiap pelaksanaan penghapusan wajib menghasilkan catatan yang memuat:

- Identitas edisi acara.
- Waktu pelaksanaan.
- Identitas petugas berwenang.
- Jumlah data dan dokumen yang dihapus.
- Jumlah data yang dianonimisasi.
- Jumlah pengecualian.
- Status keberhasilan atau kegagalan.
- Hasil verifikasi.
- Jadwal kedaluwarsa backup terkait.

Catatan audit tidak boleh memuat salinan data pribadi yang telah dihapus.

### 16. Penanganan kegagalan

Apabila proses penghapusan gagal:
x`
1. Sistem mencatat kegagalan.
2. Administrator dan tim teknis menerima pemberitahuan.
3. Akses terhadap data terkait tetap dibatasi.
4. Tim teknis melakukan perbaikan dan pengulangan proses.
5. Hasil penghapusan diverifikasi kembali.
6. Institusi menerima laporan apabila batas retensi terlampaui.

Proses tidak boleh dinyatakan selesai apabila masih terdapat data yang seharusnya dihapus.

### 17. Evaluasi prosedur

Prosedur dievaluasi sekurang-kurangnya satu kali setiap tahun atau apabila terjadi perubahan hukum, kebijakan institusi, arsitektur sistem, maupun jenis data yang diproses.

### 18. Pengesahan

Prosedur ini berlaku setelah mendapatkan persetujuan resmi institusi.

| Kewenangan | Nama dan tanda tangan | Tanggal |
|---|---|---|
| Penyusun | | |
| Penanggung jawab teknis | | |
| Ketua panitia | | |
| Pihak institusi yang berwenang | | |

**PLAI COLLECTIVA**

PLAY TOGETHER. PLAI FOREVER.
