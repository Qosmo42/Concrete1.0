# Grownie Studio Discord Bot

Bot **Discord.js v14** yang ringan, _stateless_ (tanpa database), dan dirancang supaya aman jalan di batas **256 MB RAM**. Fiturnya mencakup verifikasi bilingual (`INDONESIAN` / `ENGLISH`), pemilihan banyak bahasa, sistem ticket privat dengan transkrip & arsip media, backup otomatis, alert hapus paksa khusus auditor, embed welcome/leave, dan counter member otomatis.

**Bahasa:** [English](./README.md) · Bahasa Indonesia  
**Lisensi:** [MIT](./LICENSE) · **Runtime:** Node.js `>= 20` (diuji di `node:24-alpine`)

**Panduan Lengkap:**

- Bahasa Indonesia: [Panduan Pengguna & Admin](./docs/USER_GUIDE.id.md) · [Panduan Developer & Kontributor](./docs/DEVELOPER_GUIDE.id.md)
- English: [User & Server Admin Guide](./docs/USER_GUIDE.md) · [Developer & Contributor Guide](./docs/DEVELOPER_GUIDE.md)

## Fitur Utama

- **Verifikasi & Pilih Bahasa (`/setup-verify`)**
    - Tombol **Verify Me** satu langkah dengan _rollback_ role otomatis kalau respons gagal atau timeout.
    - Menu **Choose Language** pribadi (`INDONESIAN` / `ENGLISH`) — member bisa menyalakan salah satu atau dua-duanya.
    - Kalau staff mencabut role `Client` secara manual, role bahasa otomatis ikut dihapus.
    - Tetap menyediakan fallback verifikasi reaksi emoji lama (`messageReactionAdd`).
- **Sistem Ticket Privat (`/setup-ticket`)**
    - Satu ticket aktif per Discord User ID — kalau masih ada ticket terbuka, bot akan menolak dan menampilkan link channel aktifnya.
    - Otomatis disembunyikan dari `@everyone` dan `Client` (`ViewChannel: false`), serta mengunci pemilik ticket dan Staff non-admin dari hapus channel manual (`ManageChannels: false`).
    - Menyimpan transkrip (`.json` + preview teks) dan mengarsipkan file (maks `maxFileBytes`) dengan link pesan permanen saat **Close Ticket** ditekan.
- **Backup Otomatis & Alert Auditor**
    - Setiap file/gambar langsung disalin _real-time_ ke channel backup media khusus biar link tidak mati saat channel dihapus.
    - Auto-backup chat tiap **`backupBatchSize`** pesan (default **`10`**) lengkap dengan `Username` dan `User ID`.
    - Kalau ada ticket dihapus paksa tanpa lewat **Close Ticket**, bot langsung mengirim alert merah ke channel khusus auditor berisi pelaku (dari Audit Log) plus sisa pesan di buffer yang belum ter-backup.
- **Welcome, Leave & Counter Member**
    - Embed welcome & leave lengkap dengan avatar member dan link klik menuju channel verifikasi.
    - Counter voice channel (`guild.memberCount`, debounce 15 detik biar aman dari rate limit).
    - Command `/test-member` (`ManageGuild`) buat tes embed join/leave tanpa perlu akun lain.
- **Konfigurasi Bersih & Kamus Bahasa Terpisah**
    - `.env` cuma berisi `DISCORD_TOKEN`.
    - Semua ID Discord (`clientId`, `guildId`, role, channel) dan batas teknis (`timezone`, `backupBatchSize`, `maxTranscriptMessages`, `maxFileBytes`) ada di `config.js`.
    - Seluruh teks bilingual dipisah di `src/locales/id.json` dan `src/locales/en.json`.

## Struktur Folder

```text
.
├── config.example.js           # Template aman (salin ke config.js)
├── index.js                    # Entry point, batas cache, sweepers, loader
├── register-commands.js        # Registrasi slash command (REST v10)
├── package.json
├── Dockerfile
├── docker-compose.yml
├── .env.example                # Khusus DISCORD_TOKEN
├── .gitignore
├── LICENSE                     # Lisensi MIT
├── README.md
├── README.id.md
├── docs/
│   ├── USER_GUIDE.md
│   ├── USER_GUIDE.id.md
│   ├── DEVELOPER_GUIDE.md
│   └── DEVELOPER_GUIDE.id.md
└── src/
    ├── commands/               # Slash command (dimuat otomatis)
    │   ├── setup-ticket.js
    │   ├── setup-verify.js
    │   └── test-member.js
    ├── components/             # Builder UI Discord yang dipakai ulang
    │   ├── buttons.js
    │   └── embeds.js
    ├── events/                 # Listener tipis (dimuat otomatis)
    │   ├── ready.js
    │   ├── interactionCreate.js
    │   ├── messageCreate.js
    │   ├── channelDelete.js
    │   ├── guildMemberAdd.js
    │   ├── guildMemberRemove.js
    │   ├── guildMemberUpdate.js
    │   └── messageReactionAdd.js
    ├── handlers/               # Logika fitur
    │   ├── verify/
    │   │   ├── verifyMember.js
    │   │   └── languageMenu.js
    │   └── ticket/
    │       ├── createTicket.js
    │       ├── closeTicket.js
    │       └── backupTicket.js
    ├── locales/                # Kamus bahasa JSON
    │   ├── en.json
    │   └── id.json
    └── utils/                  # Helper bersama & state ringan
        ├── config.js           # Loader config aman dengan peringatan jelas
        ├── discord.js          # Cek ID, timestamp, fetch channel, payload log
        ├── i18n.js             # t(), bilingual(), bilingualKey()
        ├── interaction.js      # requireAck(), safeRespond(), resolveMember()
        ├── ticketState.js      # closingChannels & buffer backup per ticket
        └── updateCounter.js    # Update counter voice channel dengan debounce
```

## Pengaturan Discord Developer Portal

Aktifkan kedua **Privileged Gateway Intents** di menu **Bot**:

- **Server Members Intent**
- **Message Content Intent**

Posisikan role bot **di atas** role `Client` dan role bahasa, lalu berikan izin berikut:

- **Manage Roles**
- **Manage Channels**
- **Send Messages**
- **Embed Links**
- **Attach Files**
- **Read Message History**
- **View Audit Log**

## Mulai Cepat

### 1. Salin File Konfigurasi

```bash
cp .env.example .env
cp config.example.js config.js
```

Lalu isi:

- `.env`: cukup `DISCORD_TOKEN`.
- `config.js`: semua ID Discord (`clientId`, `guildId`, role, channel) dan batas teknis opsional (`timezone`, `backupBatchSize`, `maxTranscriptMessages`, `maxFileBytes`).

### 2. Jalan Tanpa Docker (Node.js Lokal)

```bash
npm install
npm run register
npm start
```

### 3. Jalan Dengan Docker

> Pastikan `config.js` dan `.env` sudah ada sebelum build — `Dockerfile` menyalin `config.js` ke dalam image.

```bash
npm run docker:up
npm run docker:register
npm run docker:logs
```

Script Docker lain yang berguna: `npm run docker:restart`, `npm run docker:down`, dan `npm run docker:stats`.

## Deploy di Wispbyte / Pterodactyl

1. Upload hanya `src/`, `index.js`, `config.js`, dan `package.json`.
2. Isi environment variable `DISCORD_TOKEN` di panel hosting.
3. Jalankan bot dengan `npm start`.
