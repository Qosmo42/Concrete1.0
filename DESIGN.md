# HAI+ Design System dan panduan implementasi frontend

Panduan ini merujuk [dokumen FigCraft aktual](design/hai-plus.figcraft), seluruh 18 mockup WEBP dan tiga JPG di [design/reference](design/reference/), serta [PRD HAI+ v1.1](design/reference/PRD_HAIapp.pdf) bagian 5.3-5.5 dan bagian 16.3. Audit sumber diperbarui pada 2 Desember 2026.

## Sumber kebenaran dan aturan implementasi

- Codex wajib mengikuti komposisi desain asli: urutan section, perbandingan bidang, alignment, posisi CTA, tipografi, warna, radius, ikon, dan pola navigasi. Jangan menggantinya dengan interpretasi, template, atau redesign sendiri. Reuse layout, komponen, dan tokens frontend existing; dokumen ini tidak memerintahkan penggantian stack.
- FigCraft menyediakan ukuran dan properti layer; WEBP menyediakan pembanding visual. Jika keduanya berbeda, catat frame, node, dan perbedaannya sebelum mengubah tampilan. Jangan menetapkan salah satunya sebagai revisi terbaru tanpa bukti versi.
- PRD menentukan cakupan fase, konten dan hak akses; [API contract](docs/backend/API_CONTRACT.md) menentukan data, request, validasi dan authorization. Mockup tidak menetapkan business logic. Nama, tanggal, angka poin, SLA, batas unggahan, jumlah peserta dan placeholder foto bukan data produksi.
- Ukuran frame panjang adalah komposisi contoh, bukan tinggi halaman CSS yang dikunci. Nilai x/y di bawah relatif terhadap parent; gunakan flow layout agar teks nyata dan error dapat menambah tinggi.
- Spesifikasi yang tidak tersedia harus ditandai belum tersedia. Desain halaman lain tidak membuktikan adanya desain halaman yang hilang. Frame Phase 2, Reports atau Super Admin bukan izin implementasi fitur tersebut.
- Penyesuaian aksesibilitas dan responsive harus menjaga karakter sumber dan dicatat sebagai penyesuaian implementasi, bukan diklaim sebagai properti FigCraft.

## Status dokumen FigCraft

Inspeksi lokal membaca `document.json` di dalam arsip `design/hai-plus.figcraft` secara read-only. Dokumen bernama **hai-plus**, format v1, memiliki satu halaman **Page 1** (ID **1**), 18 frame tingkat atas, dan 2.499 node. Tabel di bawah memakai ID dari dokumen ini saja; ID harus selalu disertai nama file karena tidak berlaku lintas dokumen.

FigCraft MCP tidak tersedia pada sesi audit ini. Geometri, fills, strokes, corners, text styles per layer dan hierarki dapat diperiksa dari arsip; rendering langsung, interaksi editor dan prototipe tidak diuji. Nama beberapa layer memuat karakter pengganti; label tabel dinormalisasi berdasarkan nama gambar dan konten layer, ID tidak diubah.

Dokumen aktual memiliki `styles: []`, collections/variables kosong, dan tidak memiliki node component, component set atau instance. Frame berulang di bawah adalah **acuan komponen reusable untuk FE**, bukan published library atau instance yang tertaut. Nama token semantik dalam panduan adalah pemetaan implementasi, bukan named variables yang telah tersedia di FigCraft.

Rujukan lama `HAI-plus-Design-System.figcraft`, `HAI-plus-Webapp-Phase-1.figcraft`, dan `HAI-plus-MVP.figcraft` tidak tersedia di working tree saat audit. Klaim 45 aset, 47 variabel, 8 text styles, 108 frame, 870 tautan prototipe, publikasi library dan hasil uji instance tidak dapat diverifikasi pada dokumen aktual dan tidak dipakai sebagai bukti. Jangan mengikuti ID dari dokumen lama sebagai ID `hai-plus.figcraft`.

## Pemetaan seluruh referensi

Semua nama gambar berikut berada di `design/reference/`. Setiap baris WEBP berpasangan dengan frame di `hai-plus.figcraft` / Page 1. Dimensi adalah ukuran frame desain dalam px, bukan ukuran hasil thumbnail.

| Halaman / sumber gambar | Frame ID | Ukuran | Komposisi yang harus diikuti |
|---|---:|---:|---|
| `00 · Design tokens.webp` | 6 | 900 × 1000 | Warna, lima contoh tipografi, ikon outline, chip, tombol dan field. |
| `00b · Member di desktop 1440.webp` | 5751 | 1440 × 900 | Member tetap berupa shell terpusat di atas cream, tanpa sidebar. Shell contoh node 5754 berukuran 390 × 900 pada x525; catatan node 5753 menyebut max-width 480px. |
| `01 · Login.webp` | 2742 | 390 × 844 | Bidang cream melengkung di atas, identitas HAI+, welcome copy, form putih, catatan privasi dan footer. Tanpa bottom nav. |
| `02 · Home.webp` | 4884 | 390 × 1302 | Sapaan/avatar dan notifikasi; panel Day/progress/streak; check-in; kalender mingguan; saldo/ranking; pintasan; misi terdekat; reminder; bottom nav. |
| `03 · Tracker · Aktivitas.webp` | 5025 | 390 × 1290 | Judul/Privat, tiga segmen, empat jenis aktivitas, riwayat aktivitas, kalender check-in dan catatan periode. |
| `04 · Tracker · Berat.webp` | 5202 | 390 × 1130 | Header/segmen sama; berat terakhir dan Tambah; grafik pribadi; catatan privasi; riwayat bertanggal. |
| `05 · Tracker · Foto.webp` | 5300 | 390 × 1190 | Header/segmen; catatan privasi; dua slot unggah depan/samping; galeri sesi dengan pasangan foto. |
| `06 · Missions.webp` | 5399 | 390 × 1250 | Judul/count; ringkasan approved/poin; filter status mendatar; satu kolom kartu; bottom nav. |
| `07 · Mission detail · Submit.webp` | 1848 | 390 × 1220 | Kembali dan judul; ringkasan; Brief; Deliverables; form link/screenshot; error unggahan; CTA bawah. |
| `08 · Mission · Revision.webp` | 1925 | 390 × 1160 | Ringkasan; catatan revisi dengan reviewer/waktu; timeline; form versi berikutnya; CTA bawah disabled sesuai state. |
| `09 · Rewards · Leaderboard.webp` | 5530 | 390 × 1340 | Wallet terracotta; ranking terpisah; segmen mingguan/bulanan; podium; daftar; placeholder hadiah Phase 2; bottom nav. |
| `09b · Riwayat poin.webp` | 2772 | 390 × 1010 | Header kembali; ringkasan saldo/ranking/pending; segmen semua/masuk/keluar; transaksi dikelompokkan per tanggal. |
| `10 · Profile.webp` | 5645 | 390 × 1230 | Header cream melengkung; avatar/nama/status; grup akun sosial, kerja sama dan pengaturan; keluar; footer; bottom nav. |
| `11 · Admin · Dashboard.webp` | 3052 | 1440 × 900 | Sidebar putih; heading/periode; empat KPI; tren check-in dan jatuh tempo dua kolom; tabel review. |
| `11b · Admin · KOL Management.webp` | 4090 | 1440 × 900 | Heading/Undang KOL; pencarian/filter status; tabel operasional/pagination; catatan privasi. |
| `12 · Admin · Submission Review.webp` | 4364 | 1440 × 900 | Heading/filter; antrean kiri; detail kanan dengan bukti, catatan dan dua keputusan di bawah. |
| `12b · Admin · Mission editor.webp` | 4542 | 1440 × 900 | Breadcrumb/heading; simpan/publikasi kanan atas; form misi kiri; assignment KOL kanan. |
| `13 · Admin · Points ledger.webp` | 3902 | 1440 × 900 | Heading; ekspor/koreksi kanan atas; tab/search; tabel ledger dan pagination. |
| `HAI-reference.jpg` | Tidak ada | Moodboard | Pola aplikasi HAI+ mobile, progres, daftar berikon dan lima menu. WEBP/FigCraft menjadi acuan spesifik untuk slicing. |
| `HAI-reference 2.jpg` | Tidak ada | Moodboard | Ritme wellness mobile, panel fokus dan ruang kosong; bukan sumber warna hijau, font serif atau foto untuk HAI+. |
| `HAI-reference3.jpg` | Tidak ada | Moodboard | Pengelompokan konten dan hierarki mobile; produk/shop/ilustrasi di gambar tidak menetapkan fitur HAI+. |

### Cakupan halaman yang belum memiliki frame

| Role / halaman dari PRD | Acuan yang tersedia | Batas penggunaan |
|---|---|---|
| Member: invitation/activation dan reset password (UI-01) | Shell PRD bagian 5.4.1 dan Login 2742 | Tidak ada frame khusus. Reuse field/form/shell; urutan konten dan state khusus belum terverifikasi. |
| Member: check-in berhasil, form aktivitas/berat, edit/hapus, detail agreement/consent/account settings | Home 4884, Tracker 5025/5202, Profile 5645 | Frame induk tersedia; layar/modal khusus tidak tersedia. Jangan mengarang komposisi detail atau isi legal. |
| Admin: KOL detail/program, invitation detail | KOL Management 4090 | Daftar dan tombol tersedia; detail/modal belum tersedia. |
| Admin: daftar Missions dan assignment terpisah | Editor 4542; panel Assignment 4655 | Assignment dalam editor tersedia; halaman terpisah belum tersedia. |
| Admin: point rules, leaderboard audit, koreksi/konfirmasi | Ledger 3902; tab/tombol pada frame | Konten tab dan dialog khusus belum tersedia. |
| Admin: Reports dan profil | Sidebar Reports pada 3052 dkk. | Navigasi tidak membuktikan desain halaman Reports/profil. Frame khusus belum tersedia; scope pelaporan mengikuti PRD/API, termasuk pemisahan reporting lanjutan Phase 3. |
| Super Admin: Users & Roles | PRD bagian 5.2 dan bagian 6.4 | Tidak ada gambar atau frame khusus; detail layout, ukuran tabel dan kontrol belum terverifikasi. |
| Super Admin: Settings | PRD bagian 5.2 dan bagian 6.4 | Tidak ada frame; jangan memakai ID 4196 dari panduan lama. |
| Super Admin: Audit Logs | PRD bagian 5.2 dan bagian 6.4 | Tidak ada frame; jangan memakai ID 6080 dari panduan lama. |
| Super Admin: Security & Access | PRD bagian 5.2 dan bagian 6.4 | Tidak ada frame; jangan memakai ID 4370 dari panduan lama. |

Super Admin mengikuti ketentuan back office desktop full-width responsif pada PRD, bukan shell Member. Frame Admin hanya dapat menjadi referensi keluarga visual, bukan bukti layout Super Admin. Slicing halaman tanpa desain terverifikasi harus menyebut gap tersebut; jangan menyatakan halaman sudah mengikuti desain asli.

## Warna dan pemetaan token

Palet brand PRD dipertahankan. Nilai tambahan di bawah dibaca dari fill/stroke aktual. Centralize dalam tokens existing; jangan menyalin literal berulang. Nama semantik dapat mengikuti konvensi FE existing.

| Peran semantik | Nilai sumber aktual | Acuan |
|---|---|---|
| `surface/outer` | #FCEACA | Board 6, swatch 11 dan label 13; luar shell desktop. |
| `surface/canvas` | #FFF7EC | Swatch 15/label 17; shell 5754. |
| `surface/card` | #FFFFFF | Form 2750, kartu/tabel dan sidebar. |
| `accent/peach` | #FFD597 | Swatch 19/label 21; saldo Home. |
| `accent/honey` | #F6C46E | Swatch 23/label 25; tanda + logo/highlight. |
| `action/primary` | #823B22 | Swatch 27/label 29, tombol 164/2764. |
| `text/primary` | #422B23 | Swatch 31/label 33. |
| `text/secondary` | #6B5248 | Chip To Do 154, label segmen 5035. |
| Teks tersier sumber | #9A8175 | Banyak caption termasuk 2766. Perlu pemeriksaan kontras sebelum dipakai untuk informasi penting. |
| `border/subtle` | #E7D8C2 | Swatch 35/label 37, stroke field 175. |
| `surface/ops` sumber | #FBF6EF | Fill frame Admin 3052. Berbeda dari #FAF6EF pada panduan lama. |
| `surface/selected` sumber | #F6E5DA | Nav Admin aktif 3058. |
| `surface/subtle` sumber | #FBF3E7 | Chip To Do 153. |
| Segmented background | #F3E7D6 | Segmen 5032. |
| Hero progress | Linear #8E4428 ke #5E2915 | Gradient node 4893; pertahankan hanya pada panel yang memang memakai efek ini. |

| Status | Teks sumber | Latar sumber | Node chip / teks |
|---|---|---|---|
| To Do | #6B5248 | #FBF3E7 | 153 / 154 |
| Submitted / pending | #4B5D8A | #E7EBF5 | 155 / 156 untuk Submitted |
| Revision | #B5651D | #FCEBD7 | 157 / 158 |
| Approved | #2F7D52 | #E2F1E7 | 159 / 160 |
| Overdue | #B3372B | #F9E0DC | 161 / 162 |

Approve Admin node 4538 memakai #2F7D52. Status harus menyertakan teks/ikon, tidak hanya warna. Overdue merupakan kondisi tenggat yang dapat menyertai status misi.

### Penyesuaian aksesibilitas existing, bukan nilai FigCraft

Panduan sebelumnya menetapkan teks sekunder #6B5248, batas kontrol #9B7B6B dan fokus #823B22. Pertahankan kontrol yang bisa dikenali, kontras teks biasa minimal 4,5:1, dan fokus/batas kontrol yang diperlukan minimal 3:1. Border dekoratif #E7D8C2 bukan pengganti batas kontrol yang jelas.

Warna status aksesibel existing adalah Submitted #405080/#E5E9F6, Revision #8C4708/#FAE9D4, Approved #226345/#DDEFE5, Error #A12828/#F8E0DD; To Do #6B5248/#F8F1E6. Hover #6E2E19, pressed #5E2915 dan disabled #EEE6D9 adalah aturan implementasi terdahulu; file aktual tidak menyediakan set varian tersebut. Jangan melabelinya sebagai variabel FigCraft. Perbedaan terhadap sumber perlu dicatat dalam review visual; jangan menurunkan aksesibilitas untuk meniru warna tersier yang redup.

## Tipografi, ukuran dan spacing

Font sumber adalah **Plus Jakarta Sans**, fallback frontend **system-ui, sans-serif**. Inter pada PRD adalah usulan, bukan alasan mengganti font desain aktual. Semua nilai line-height `auto` di FigCraft harus dibedakan dari line-height CSS yang dipilih saat implementasi.

| Penggunaan sumber | Ukuran / weight | Acuan |
|---|---|---|
| Heading token | 28px / ExtraBold 800 | 40; bounding box tinggi 35px, line-height auto. |
| Heading token | 24px / Bold 700 | 41; bounding box tinggi 30px, line-height auto. |
| Title token | 16px / Bold 700 | 42; bounding box tinggi 20px. |
| Body token | 14px / Medium 500 | 43; bounding box tinggi 18px. |
| Label token | 12px / SemiBold 600 | 44; bounding box tinggi 15px. |
| Heading halaman contoh | 26px / ExtraBold 800 | Login 2748; judul Tracker 5203. Jangan memaksa semua heading menjadi 28px. |
| Label form Login | 13px / SemiBold 600 | 2751/2756. |
| Tombol Masuk | 15px / Bold 700 | 2765. |
| Status chip | 11px / Bold 700 | 154/156/158/160/162. |
| Segmen Tracker | 13px / Bold atau SemiBold | 5034-5036, aktif lebih tegas. |

Line-height CSS existing 28/36, 24/32, 20/28, 16/24, 14/20 dan 12/16 tetap berguna untuk keterbacaan. Itu adalah pemetaan implementasi terdahulu, bukan delapan named text styles FigCraft. Layer-specific values mengacu node sumber, jangan menyamakan seluruh caption/heading secara otomatis. Gunakan satu h1 per halaman, hierarki heading semantik, dan angka tabular pada tabel/poin.

Spacing PRD: **4, 8, 12, 16, 24, 32px**. Desain juga memakai 18/20px padding sesuai komponen; jangan membulatkan semua nilai menjadi satu gap. Pada frame Member 390px, kartu utama x16 dengan lebar358; heading section sering x20. Contoh gap kartu misi12px; gap panel Home16px; judul section ke kartu sekitar10px. Skala existing 40/48px dapat dipakai bila konteks membutuhkannya, tetapi bukan skala variabel yang ditemukan di arsip.

## Layout Member dan pengukuran kunci

Member mobile-first, satu kolom. Shell width100%, max-width480px, terpusat pada desktop/tablet menurut PRD bagian 5.4.1. Latar luar cream; tidak ada sidebar, grid dashboard desktop, atau bingkai telepon palsu. Frame desktop5751 mencontohkan shell390px; ini bukan bukti bahwa semua desktop harus dikunci390px.

Pada lebar390px gunakan gutter16px untuk kartu. Ketentuan existing gutter16px pada360-390 dan20px mulai430 tetap merupakan aturan responsive implementasi; file ini hanya memiliki frame Member390px, bukan pembuktian viewport430px. Pastikan semua halaman auth, detail, dialog, toast, header dan CTA tetap di dalam shell.

| Halaman | Posisi dan ukuran node penting pada baseline390px |
|---|---|
| Login2742 | Logo HAI node2745 x24 y64, font44px; tanda+2746 pada x99,68. Tagline2747 x24 y124, box246 × 14. Welcome2748 x24 y196, box300 × 62. Form2750 x16 y336,358 × 360, radius22; padding horizontal20. Field2752 x20 y46 dalam form,318 × 48; password2757 y140. Tombol2764 y240,318 × 52. Catatan2767 x16 y716,358 × 62. Footer2771 y806. |
| Home4884 | Avatar4885 x20 y20,44 × 44; notifikasi4889 x326 y22,44 × 44. Hero4893 x16 y84,358 × 196,r24; check-in4907 y296,358 × 128,r20; CTA4912 dalam kartu x18 y64,322 × 48. Week4918 y476,358 × 92. Saldo4942/ranking4947 y584,173 × 104,gap12. Tiga pintasan4954/4960/4966 y742,112,67 × 124,gap10; slot referral tetap mengikuti fase. Misi4974/4986 358 × 100,gap12. |
| Tracker5025/5202/5300 | Heading x20 y20; privat x278 y22,92 × 30. Segmen5032/5209/5307 x16 y86,358 × 44. Aktivitas empat pilihan83,5 × 96,gap8. Riwayat5061 358 × 288 dengan baris72. Kalender5094 358 × 394. Berat5214 358 × 112; grafik5223 358 × 268; history5258 berisi baris60. Upload5316 358 × 200; sesi5331/5347/5361 358 × 184,gap12. |
| Missions5399 | Summary5402 x16 y86,358 × 76. Filter5407 dst. y178,height36,gap8; filter melanjutkan melewati lebar frame. Kartu5422 x16 y230,358 × 142,r18; kartu berikutnya gap12. |
| Submit1848 | Header kembali1849 x16 y14,40 × 40 visual. Ringkasan1853 y70,358 × 176; Brief1871 y296,358 × 104; deliverables1874 y450,358 × 168; bukti1892 y668,358 × 372. CTA1919 x0 y1116,390 × 104. |
| Revision1925 | Ringkasan1930 y70,358 × 136; catatan1942 y222,358 × 168; timeline1952 y440,358 × 228; form1973 y718,358 × 328; CTA2004 y1068,390 × 92. |
| Rewards5530 | Wallet5533 y86,358 × 132; ranking5545 y230,358 × 92; segmen5553 y372,358 × 44; podium5557 y430,358 × 176; list5577 y618,358 × 300. Hadiah5613 adalah placeholder Phase2. |
| Ledger2772 | Ringkasan2777 y70,358 × 92; segmen2786 y178,358 × 44. Grup transaksi2792 dkk. memiliki baris72; delta/status kanan, event/tanggal kiri. |
| Profile5645 | Avatar5647 x151 y32,88 × 88; nama5652 y132; chip5654 y186. Grup sosial5657 x16 y299,358 × 124; kerja sama5674 y471,358 × 186; pengaturan5701 y705,358 × 186. Baris grup62px. Keluar5724 y913,358 × 52. |

Foto/siluet, inisial avatar dan data grafik di mockup hanya contoh. Gunakan aset asli yang tersedia; jangan membuat logo, foto peserta, banner atau favicon pengganti. Ukuran246px di Login adalah lebar box tagline, bukan ukuran banner global atau logo. Ukuran favicon tidak ditentukan dalam referensi ini.

### Navigasi dan CTA bawah

Bottom nav Home node5003 berukuran390 × 76px, putih dengan garis batas. Lima tujuan tetap: **Home, Tracker, Missions, Rewards, Profile**. Target Home5004 dan Tracker5009 memiliki box75,6 × 52px pada y8; ikon+label, aktif dengan garis atas/warna/weight. Jangan memakai klaim lama lima target64px sebagai hasil pengukuran FigCraft ini.

Tinggi76px adalah tinggi frame total sumber; arsip tidak mendefinisikan pemisahan safe-area. Implementasi harus menyediakan inset perangkat dan ruang gulir yang cukup, tanpa menghitung safe-area dua kali. Nav harus mengikuti lebar shell, bukan viewport desktop. Login/reset tanpa nav. Detail submit/revision menggunakan CTA bawahnya sendiri; jangan menumpuk dua bar sehingga form tertutup. Posisi y pada mockup panjang bukan posisi fixed CSS. Konten terakhir, field fokus dan pesan error harus dapat digulir ke atas bar.

## Layout Admin Operational

Back office desktop responsif dengan kanvas penuh, berbeda dari Member. Baseline frame1440 × 900: sidebar putih264px pada x0; content mulai x296 (=264+32); batas kanan1408 (=1440-32), sehingga lebar1112px. Heading utama y28, subtitle y64. Sidebar3053: logo node3054 font26px pada x28 y24; item aktif3058 x16 y104,232 × 42,r12; item berikutnya y152. Desain mengandung baris42px visual; perlu hit area minimum44px saat implementasi.

| Halaman | Grid dan node acuan |
|---|---|
| Dashboard3052 | Empat KPI3111/3118/3125/3132 y100,266 × 112,gap16. Tren3139 x296 y232,640 × 300; jatuh tempo3167 x952,456 × 300. Review3190 x296 y548,1112 × 320. |
| KOL4090 | Undang4143 x1228 y30,180 × 44. Search4147 x296 y100,340 × 44; filter4151-4166 height36. Tabel4169 x296 y160,1112 × 640; catatan4360 y816,1112 × 50. |
| Review4364 | Filter4417 dst. y100; antrean4435 x296 y156,400 × 712; detail4484 x712 y156,696 × 712,gap16,r20. Keputusan dalam panel: revisi4534 x24 y630,200 × 52; approve4538 x432 y630,240 × 52. |
| Editor4542 | Breadcrumb4593 y22; judul4594 y44. Tombol4595/4597 tinggi44. Form4601 x296 y100,660 × 768; assignment4655 x972 y100,436 × 768,gap16. |
| Ledger3902 | Ekspor3955 x1028 y30,180 × 44; koreksi3959 x1220,188 × 44. Tab3963 x296 y96,420 × 44; search3968 x1078,330 × 44. Tabel3972 x296 y156,1112 × 712,r20; header3973 tinggi42. |

Sidebar, search/filter, heading/action row, table header/rows/pagination dan split review adalah keluarga komponen bersama. Review menampilkan bukti sesuai izin, versi pengajuan, alasan revisi dan dampak keputusan. Berat/foto privat tidak boleh muncul dalam tabel Admin. Kolom contoh internal/idempotency dan tombol tidak mengesampingkan whitelist response API atau izin role.

## Komponen reusable dan tokens ukuran

Frame berikut dapat dicari berdasarkan ID di Page1. Implementasi FE menggunakan shared components existing, bukan menyalin semua layer secara absolut.

| Komponen FE | Node sumber | Spesifikasi terverifikasi |
|---|---|---|
| Button | 164,168,170,2764,4912,4534,4538 | Primary terracotta, secondary outlined, disabled, approve hijau. CTA utama52px/r14; check-in48px/r14; toolbar Admin44px. Lebar mengikuti konteks, bukan selalu220px contoh token. |
| Text field | 175,180,2752,2757 | Height48,r12, label persisten di atas, ikon20px pada inset14. Login text offset44px dalam field; focused password stroke1,5px. |
| Status chip | 153,155,157,159,161 | Contoh88 × 24,r12,text11Bold; label/status menentukan lebar aktual. Chip bukan otomatis tombol. |
| Segmented control | 5032,5209,5307,5553,2786 | Height44,r14,padding4; selected tab putih height36,r11. Tracker tiga segmen; rewards dua; ledger tiga. |
| Member nav | 5003 dan salinan pada halaman lain | Height76,lima tujuan, ikon/label dan indikator aktif. |
| Admin nav item | 3058/3062 dan sidebar halaman lain | Width232,height42 visual,active r12,#F6E5DA. |
| Card / panel | 4893,4907,5422,5331,2750,4484 | Radius kontekstual: hero24; form Login22; panel20; kartu misi/foto18. Jangan meratakan menjadi radius16 pada semua kartu. |
| List row | 5062,5070,5258,5657 | Aktivitas72px; riwayat berat60px; profile62px. Label kiri, metadata/aksi kanan, separator dalam grup. |
| Progress / calendar | 4893,4918,5094 | Hari/persen/streak; kalender mingguan tujuh kolom, tanggal visual36px. Kalender interaktif perlu target lebih besar tanpa mengubah bentuk visual tanggal. |
| Private chart / photo pair | 5223,5316,5331 | Grafik dengan tanggal/kg; dua foto per sesi. Placeholder bukan aset peserta; akses owner tetap berlaku. |
| Review / table | 4435,4484,4169,3972 | Queue/detail, table header42px, kolom sejajar dan pagination. |
| Feedback / sticky action | 1892,1942,1919,2004 | Error unggah dekat field; catatan revisi terpisah; CTA mengikuti state form. |

Outline ikon1,75px sesuai board6; ikon inventaris46-150 memakai frame24 × 24, ikon field2753 memakai20 × 20, ikon saldo4943 memakai22 × 22. Tidak semua ikon berukuran20px. Pertahankan glyph sumber dan gunakan nama aksesibel; jangan mengganti dengan emoji/library lain tanpa alasan.

Shadow tidak diterapkan ke semua kartu. Login2750 dan check-in4907 memakai offset0/6, blur18, spread0, #823B22 alpha20/255; shell desktop5754 memakai0/10,blur40,#5E2915 alpha38/255. Hero4893 memakai gradient dan bidang lingkaran sumber; jangan menghapus efek asli dengan alasan minimalis atau menambah efek serupa ke seluruh halaman.

## Responsive, aksesibilitas dan state

Ketentuan PRD yang terverifikasi: uji Member pada360,390,430,768,1280,1440px; shell maksimal480px dan tetap mobile. Tambahkan375 × 812 dan390 × 844 untuk regresi mobile existing. Semua detail/auth memakai shell yang sama. Tidak ada frame Admin tablet/mobile atau enam variasi Member tersebut di arsip aktual; jangan mengklaim inspeksi frame yang tidak ada.

Aturan adaptasi existing yang tetap relevan: Admin mengecilkan rail/menu ketika ruang tidak cukup, split view menjadi daftar lalu detail, dan overflow tabel dibatasi pada container tabel. Nilai breakpoint/rail ringkas belum ditentukan desain sumber; jangan mencatat angka768px sebagai breakpoint Admin terukur. Pada Member, filter status boleh scroll horizontal di dalam strip seperti frame5399; body tidak boleh overflow. Teks, nilai panjang, error dan judul kartu harus wrap, bukan terpotong karena tinggi fixed.

Target sentuh minimal44 × 44px adalah persyaratan aksesibilitas implementasi; beberapa elemen sumber lebih kecil (kembali40px, filter36px, edit avatar30px). Pertahankan bentuk visual dengan hit area/padding yang sesuai. Jangan mengklaim semua target desain telah lulus44px. Fokus visual2px/offset2px, HTML semantik, urutan Tab mengikuti baca, dialog mendukung Escape dan fokus kembali, serta status async diumumkan melalui live region. Hormati reduced motion; file ini tidak menetapkan animasi/durasi tertentu.

Wajib tangani loading, empty, error/retry, upload gagal, revision, overdue, duplicate submission, pending points, ranking kosong, akses ditolak, akun nonaktif dan sesi berakhir sesuai PRD/API. Beberapa contoh terlihat pada submit/revision/ledger; tidak ada board state lengkap. Error mempertahankan input valid; loading mencegah submit ganda. Jangan membuat data kosong tampak seperti API berhasil atau memakai angka mockup sebagai fallback produksi.

Privasi: berat dan foto hanya untuk pemilik, tidak menghasilkan poin atau muncul di leaderboard/Admin. Wallet, ranking dan pending adalah kategori berbeda sesuai API. Consent/agreement tidak boleh dianggap diterima hanya karena mockup menampilkan badge. Placeholder Invite Friends/katalog/voucher/notifikasi tidak mengaktifkan Phase2.

## Verifikasi dan gap handoff

Audit dokumentasi ini memeriksa inventaris18 frame, node/properti di arsip, serta seluruh21 gambar referensi melalui contact sheet visual lokal. Gambar adalah bukti visual; ukuran presisi di tabel berasal dari node, bukan estimasi screenshot. PRD dibaca melalui ekstraksi teks lokal PDF. Tidak ada source code atau konfigurasi yang diubah untuk pembaruan panduan ini.

Untuk slicing berikutnya, bandingkan screenshot browser dengan WEBP pada ukuran yang sesuai, periksa shell/alignment/spacing/typography/komponen/state, lalu uji scrolling, keyboard, form, bottom nav dan overflow. Catat selisih aksesibilitas atau responsive beserta sumbernya. Desain yang cocok pada screenshot belum membuktikan API, authorization atau transaksi berjalan.

Belum dapat diakses/diverifikasi: FigCraft MCP/editor rendering/prototype; published library/variables/text styles/instances yang diklaim dokumen lama; frame khusus Super Admin dan halaman detail/state yang disebut pada tabel gap; ukuran favicon/aset banner global; spesifikasi breakpoint Admin; perilaku keyboard/safe-area perangkat dari desain statis. Diperlukan sumber desain tersebut sebelum mengklaim kesesuaian penuh pada halaman yang belum memiliki acuan.
