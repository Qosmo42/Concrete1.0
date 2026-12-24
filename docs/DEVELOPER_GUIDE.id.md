# Panduan Developer & Kontributor

Bot ini sengaja dibuat **stateless** (tanpa database) biar tetap enteng dan aman di batas **256 MB RAM**. Di bawah ini gambaran singkat cara kerja kodenya dan cara menambah fitur baru tanpa merusak prinsip itu.

## 1. Susunan Kode

- `index.js` memasang `Options.cacheWithLimits` yang ketat (`PresenceManager`, `ThreadManager`, `ReactionManager`, dan `ReactionUserManager` dimatikan; `MessageManager: 25`, `GuildMemberManager: 100`, dan `UserManager: 100`) lengkap dengan `sweepers` berkala.
- Semua file `.js` di `src/commands/` dan `src/events/` dimuat otomatis oleh `index.js`.
- File di `src/events/` dijaga tipis—tugasnya cuma menerima event lalu meneruskannya ke `src/handlers/`.
- Builder komponen UI Discord yang dipakai berulang ditaruh di `src/components/`.
- Semua teks bilingual dipisah di `src/locales/id.json` dan `src/locales/en.json`.
- `src/utils/config.js` membungkus `require('../../config')` dengan `try/catch`. Jadi kalau kontributor baru lupa menyalin `config.example.js` ke `config.js`, bot bakal ngasih peringatan yang jelas alih-alih langsung crash `MODULE_NOT_FOUND`.

## 2. Aturan Desain yang Perlu Dijaga

### Kecepatan Interaksi & Rollback

- **Respons satu langkah (`verify` & `languageMenu`)**: langsung pakai `interaction.reply()` atau `interaction.update()` tanpa `defer`. Tujuannya biar spinner tombol berhenti persis di saat tampilan berubah—nggak ada jeda kosong yang bikin user ngira error lalu klik dua kali. Kalau balasannya gagal (misal timeout `10062`), blok `catch` otomatis melakukan **rollback** role supaya data di Discord dan UI tetap sama.
- **Aksi yang butuh waktu (`createTicket` & `closeTicket`)**: bikin channel dan arsip transkrip bisa lewat dari batas 3 detik Discord, jadi dua alur ini wajib memanggil `requireAck()` dulu. Kalau `requireAck()` mengembalikan `false`, berhenti di situ—jangan ubah role atau bikin channel apa pun.
- **Penjaga klik ganda**: `activeActions` mengunci klik berulang per `(customId, userId)`. Sementara `closingChannels` mencegah dua orang menutup ticket yang sama bersamaan dan meredam alert palsu `channelDelete` (ID channel ditahan 5 detik setelah penghapusan selesai).

### Memori & Buffer Backup

- `ticketBuffers` di `src/utils/ticketState.js` cuma menyimpan pesan yang belum sempat ter-flush sejak batch terakhir (`backupBatchSize`, default `10`).
- Begitu satu batch sukses terkirim ke `ticketBackupChatChannelId`, `splice(0, batch.length)` langsung membersihkan memori.
- Buffer juga otomatis dihapus saat ticket ditutup normal (`closeTicket.js`) atau dihapus paksa (`channelDelete.js`).

### Keterbatasan Saat Restart

Karena nggak pakai database, pesan di ticket yang masih terbuka _sebelum_ restart (dan belum sampai angka `backupBatchSize`) cuma ada di RAM, jadi akan hilang kalau bot di-restart. Batch yang sudah ter-backup dan transkrip ticket yang sudah ditutup tetap aman di channel log Discord.

## 3. Tugas Pengembangan yang Paling Sering

### Edit atau Tambah Teks Bilingual

1. Tambahkan key bertitik yang sama persis di `src/locales/id.json` dan `src/locales/en.json`.
2. Panggil lewat `t('id', 'section.key', { varName: value })` untuk satu bahasa, atau `bilingualKey('section.key', { varName: value })` kalau mau langsung tampil blok `INDONESIAN` / `ENGLISH`.

### Tambah Slash Command Baru

1. Bikin file `src/commands/<nama>.js` yang mengekspor `{ data: new SlashCommandBuilder()..., async execute(interaction) {} }`.
2. Daftarkan pakai `npm run register` (atau `npm run docker:register`).
3. Restart bot—`index.js` akan otomatis membacanya.

### Tambah Tombol Baru

1. Tambah helper builder-nya di `src/components/buttons.js`.
2. Tulis handler-nya di `src/handlers/<fitur>/<aksi>.js`.
3. Daftarkan `customId`-nya di `BUTTON_HANDLERS` pada `src/events/interactionCreate.js`.

## 4. Catatan Kompatibilitas & Config

- **Node.js**: minimal `>= 20.0.0`. Docker jalan di `node:24-alpine` dengan user non-root `USER node`.
- **`.env` vs `config.js`**: `.env` cukup buat `DISCORD_TOKEN`. Semua ID Discord (`clientId`, `guildId`, role, channel) dan batas teknis ditaruh di `config.js` biar deployment di Wispbyte cukup isi 1 env var saja.
- **`ephemeral: true`**: masih aman di `discord.js ^14.16.3`. Kalau nanti naik ke `>= 14.18` atau `v15`, pindahkan ke `flags: MessageFlags.Ephemeral` biar bebas deprecation warning.
- **Cek sintaks cepat**: jalankan `node --check <file>` sebelum commit.

## 5. Sebelum Kirim Pull Request

- Pakai ulang helper di `src/utils/` dan builder di `src/components/` ketimbang bikin kode kembar.
- Jangan sampai `.env` atau `config.js` asli ikut ter-commit (keduanya sudah di `.gitignore`).
- Kalau menambah key config atau teks baru, sekalian perbarui `config.example.js`, `src/locales/*.json`, dan `docs/`.
