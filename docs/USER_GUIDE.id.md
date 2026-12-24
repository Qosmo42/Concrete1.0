# Panduan Pengguna & Admin Server

Supaya bot ini jalan lancar di server kamu, siapkan beberapa role, channel, lalu jalankan tiga slash command saja. Ini panduan singkat cara menatanya dan gimana alurnya saat sudah dipakai sehari-hari.

## 1. Siapkan Role & Channel

Sebelum mengisi `config.js`, pastikan role dan channel di bawah ini sudah dibuat di server Discord kamu.

### Role

| Role                            | Key di `config.js` | Catatan                                                                                                              |
| ------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Role Bot                        | —                  | Geser posisinya **di atas** `Client`, `INDONESIAN`, dan `ENGLISH` supaya bot bisa memberi dan mencabut role tersebut |
| Member Terverifikasi (`Client`) | `memberRoleId`     | Otomatis diberikan saat member klik **Verify Me**                                                                    |
| Bahasa Indonesia                | `idRoleId`         | Membuka akses ke kategori chat Indonesia                                                                             |
| Bahasa Inggris                  | `enRoleId`         | Membuka akses ke kategori chat Inggris                                                                               |
| Staff (`@TEAM`)                 | `staffRoleId`      | Bisa melihat dan membalas isi ticket                                                                                 |
| Auditor                         | —                  | Khusus untuk membuka channel alert audit ticket                                                                      |

### Channel

| Channel                      | Key di `config.js`           | Siapa yang Boleh Lihat                                      |
| ---------------------------- | ---------------------------- | ----------------------------------------------------------- |
| `#verify`                    | `verifyChannelId`            | `@everyone` (read-only)                                     |
| `#welcome`                   | `welcomeChannelId`           | Member / `@everyone` (read-only)                            |
| `#leave`                     | `leaveChannelId`             | Staff / Admin                                               |
| `👥 Total Member: X` (Voice) | `counterChannelId`           | Voice channel yang dikunci (`Connect: false`)               |
| Kategori Ticket              | `ticketCategoryId`           | Kategori privat — izin tiap ticket diatur otomatis oleh bot |
| `#ticket-log`                | `ticketLogChannelId`         | Staff / Admin (transkrip saat ticket ditutup)               |
| `#ticket-media-log`          | `ticketMediaLogChannelId`    | Staff / Admin (arsip file saat ticket ditutup)              |
| `#ticket-audit-log`          | `ticketAuditLogChannelId`    | **Auditor saja** (alert kalau ada ticket dihapus paksa)     |
| `#ticket-backup-chat`        | `ticketBackupChatChannelId`  | Staff / Auditor (backup otomatis tiap kelipatan pesan)      |
| `#ticket-backup-media`       | `ticketBackupMediaChannelId` | Staff / Auditor (salinan real-time semua file yang dikirim) |

## 2. Slash Command

Semua command di bawah hanya bisa dipakai oleh member dengan izin **Manage Server** (`ManageGuild`).

| Command                                   | Kegunaan                                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `/setup-verify`                           | Mengirim panel verifikasi bilingual dengan tombol **Verify Me** dan **Choose Language**           |
| `/setup-ticket`                           | Mengirim panel bantuan bilingual dengan tombol **Create Ticket**                                  |
| `/test-member event:<join\|leave> [user]` | Menjalankan simulasi join atau leave buat cek tampilan embed Welcome/Leave tanpa perlu akun kedua |

## 3. Alur Pemakaian Sehari-hari

### Verifikasi & Pilih Bahasa

1. Member baru klik **Verify Me** di `#verify`. Kalau berhasil, mereka langsung dapat role `Client` dan balasan privat berisi tombol hijau nonaktif **Verified**. Kalau diklik lagi, bot akan membalas `You have been verified`.
2. Setelah terverifikasi, mereka bisa klik **Choose Language** buat membuka menu bahasa pribadi. Setiap tombol bisa dinyalakan (**hijau**) atau dimatikan (**abu-abu**) bebas, dan boleh aktif dua-duanya (`INDONESIAN` + `ENGLISH`).
3. Kalau suatu saat staff mencabut role `Client` secara manual, bot otomatis ikut menghapus role bahasa (`idRoleId` / `enRoleId`) milik orang tersebut. Pastikan saja role bot punya izin **Manage Roles** dan posisinya di atas role bahasa.

### Ticket

1. Saat member klik **Create Ticket**, bot mengecek Discord User ID mereka dulu. Kalau masih ada ticket yang terbuka, bot akan menolak dan langsung menampilkan link ticket yang aktif itu.
2. Channel ticket baru otomatis disembunyikan dari `@everyone` dan role `Client`, sekaligus memblokir pemilik ticket dan Staff supaya tidak bisa hapus channel manual (`ManageChannels: false`).
3. Selama obrolan berlangsung:
    - Setiap file/gambar sampai batas `maxFileBytes` (default **8 MB**) langsung disalin ke `#ticket-backup-media` biar link tidak mati setelah channel dihapus.
    - Setiap kelipatan **`backupBatchSize`** pesan (default **10**), bot mengirim backup `.json` plus preview teks (lengkap dengan `Username`, `User ID`, dan link media permanen) ke `#ticket-backup-chat`.
4. Ketika tombol **Close Ticket** diklik:
    - Transkrip lengkap (maks `maxTranscriptMessages`, default **1000**) dan file lampiran disimpan ke `#ticket-log` dan `#ticket-media-log`.
    - Kalau penyimpanan transkrip gagal, penutupan langsung **dibatalkan** supaya tidak ada chat yang hilang.
    - Kalau aman tersimpan, channel akan terhapus otomatis dalam **5 detik**.

### Proteksi Hapus Paksa & Alert Auditor

User biasa maupun Staff non-admin nggak bisa menghapus channel ticket manual karena izin `ManageChannels` sudah dikunci. Cuma ya, di Discord sendiri **Server Owner** dan role **Administrator** selalu bisa melewati semua pengaturan izin channel. Kalau ada ticket yang terhapus manual tanpa lewat **Close Ticket**, bot langsung mengirim alert merah ke `#ticket-audit-log` berisi:

- Nama dan ID channel
- Pemilik ticket (mention + ID)
- Siapa yang menghapus (diambil dari Audit Log Discord)
- Sisa pesan yang belum sempat masuk batch backup terakhir (`.json` + preview)

## 4. Pengaturan Teknis (`config.js`)

| Key                     | Default               | Fungsinya                                          |
| ----------------------- | --------------------- | -------------------------------------------------- |
| `timezone`              | `"Asia/Makassar"`     | Zona waktu IANA buat format timestamp di log       |
| `backupBatchSize`       | `10`                  | Jumlah pesan per batch backup otomatis ticket      |
| `maxTranscriptMessages` | `1000`                | Maksimal pesan yang diambil saat **Close Ticket**  |
| `maxFileBytes`          | `8388608` (8 MB)      | Ukuran file lampiran maksimal yang ikut diarsipkan |
| `counterPrefix`         | `"👥 Total Member: "` | Teks awalan pada nama voice channel counter        |
