# runcomputer.id farm

Farm akun [runcomputer.id](https://runcomputer.id) lewat browser headless (Camoufox), verifikasi OTP lewat IMAP Gmail, buat API key `rc_live_...`, uji 1 call ke model gratis, lalu simpan hasilnya.

## Struktur

```
.
├── .env.example
├── .gitignore
├── README.md
├── bahan/
│   ├── runcomputer-acc.json      # format json: [{"email": ..., "key": ...}]
│   └── bulk_runcomputer.txt      # format txt: email<TAB>key
└── solver/
    ├── rc-explore.py             # eksplorasi dashboard
    ├── requirements.txt          # camoufox[geoip]
    ├── runcomputer-farm.py       # runner serial
    └── runcomputer.py            # 1 akun
```

## Endpoint dan model

- Base URL: `https://api.runcomputer.id/v1` (OpenAI-compatible)
- Auth: `Authorization: Bearer rc_live_...`
- Model dipilih lewat `RC_MODEL` di `.env` (tidak ada default di kode). Isi sesuai model yang tersedia di akunmu, contoh `qwen-3.8-27b-free`.
- Model reasoning dengan `max_tokens` kecil bisa mengembalikan `content: null`, isinya di `reasoning_content`. Naikkan `max_tokens` kalau butuh `content`.

Uji cepat:

```bash
curl -s https://api.runcomputer.id/v1/chat/completions \
  -H "Authorization: Bearer rc_live_..." \
  -H "Content-Type: application/json" \
  -d '{"model":"qwen-3.8-27b-free","messages":[{"role":"user","content":"hi"}],"max_tokens":16}'
```

## Kebutuhan

- Python 3
- Gmail dengan fitur plus addressing (`nama+apa pun@gmail.com` tetap masuk ke inbox `nama@gmail.com`)
- Gmail App Password untuk akses IMAP (`imap.gmail.com`), bukan password akun biasa
- Koneksi internet; Turnstile diselesaikan oleh browser Camoufox

## Setup

Jalankan dari root folder:

```powershell
cd solver
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe -m camoufox fetch
cd ..
Copy-Item .env.example .env
```

Isi `.env`:

| Variabel | Wajib | Guna |
| --- | --- | --- |
| `IMAP_USER` | ya | Alamat Gmail penampung OTP, misal `nama@gmail.com` |
| `IMAP_PASS` | ya | Gmail App Password untuk `IMAP_USER` |
| `RC_MODEL` | ya | Model yang dipakai untuk uji call, misal `qwen-3.8-27b-free` |
| `RC_BASE` | ya | Base URL API, misal `https://api.runcomputer.id/v1` |

`.env` dibaca otomatis oleh `runcomputer.py` dan `rc-explore.py` (dicari di root folder, satu level di atas `solver/`). Variabel environment yang sudah di-set menang atas `.env`. Tidak ada nilai default di kode: keempat variabel wajib ada, kalau kurang script gagal dengan `KeyError`. `.env` sudah masuk `.gitignore`.

## Cara pakai

```powershell
cd solver

# 1 akun saja
.\venv\Scripts\python.exe runcomputer.py

# batch serial, misal 5 akun
.\venv\Scripts\python.exe runcomputer-farm.py 5
```

Jalankan pelan (serial, 1 worker) supaya tidak memicu rate limit atau Turnstile.

### `runcomputer.py` (1 akun)

1. Membuat email alias baru: `<user>+rc<8 karakter acak>@gmail.com`, dengan `<user>` diambil dari `IMAP_USER`.
2. Membuka `https://runcomputer.id/` di Camoufox headless, menghapus modal promo `#rcPromo` dan `.rp-bg`.
3. Klik `[data-auth-open]`, menunggu token Turnstile di `[name=cf-turnstile-response]`.
4. `POST auth.php?action=send_code` dengan `{email, cf_token}`. Bisa sampai 3 percobaan; tiap gagal halaman di-reload dan token diambil ulang.
5. Polling IMAP tiap 3 detik (maks 180 detik), mencari email dengan header `TO` sesuai alias dan regex 6 digit untuk OTP.
6. `POST auth.php?action=verify_code` dengan `{email, code, name: "Farm"}`.
7. Buka `dashboard.php`, klik `#view-apikey`, klik `#btnKeyOpen`.
8. `POST` form `#formKeyMulti` (memuat `aksi=buat_key_multi` dan csrf) ditambah `nama_key=farm`. Key diambil dari respons dengan regex `rc_live[A-Za-z0-9_\-]{10,}`.
9. Kalau key dapat: uji `POST <RC_BASE>/chat/completions` dengan `RC_MODEL`, `max_tokens: 8`, timeout 90 detik. Lalu append `{email, key}` ke `bahan/runcomputer-acc.json`.

Output: satu baris JSON ke stdout, dipotong maksimal 2000 karakter.

| Field | Arti |
| --- | --- |
| `email` | Alias yang dipakai |
| `key` | API key `rc_live_...`, atau `null` |
| `call` | `[status, potongan body]` hasil uji call, atau error |
| `ts` | Panjang token Turnstile yang terbaca |
| `send` | Respons `send_code` |
| `code` | `true` kalau OTP ditemukan |
| `verify` | `true` kalau `verify_code` sukses |
| `resp_len` | Panjang respons pembuatan key |
| `hint` | Cuplikan respons kalau key tidak ketemu |

Kalau gagal sebelum dapat key, script mencetak JSON parsial (berhenti di `send_code` atau OTP) dan tidak menyimpan apa pun. Akun hanya ditulis ke JSON kalau `key` ada.

### `runcomputer-farm.py <count>`

- Menjalankan `solver/runcomputer.py` sebagai subprocess serial, default 1 akun (`<count>` opsional).
- Tiap akun dicoba maksimal 2 kali; timeout per percobaan 600 detik.
- Hasil ditulis ke `bahan/bulk_runcomputer.txt` sebagai baris `email<TAB>key` untuk tiap akun yang sukses.
- Jeda 3 detik setelah percobaan gagal, 2 detik setelah tiap akun selesai.
- Progres dicetak: `n/total email ok call=<status>` atau `FAIL <potongan output>`.
- Memakai `solver/venv/Scripts/python.exe`, jadi venv harus ada di `solver/venv` (path Windows).

### `rc-explore.py`

Skrip bantu untuk melihat struktur dashboard setelah signup + verifikasi. Mencetak JSON berisi `token_len`, `ts_html`, `send`, `code`, `verify`, `dash`, `text` (3000 karakter pertama halaman), `links`, dan `ids` (80 id pertama). Tidak menyimpan akun. Butuh `IMAP_USER` dan `IMAP_PASS` saja.

## Format data di `bahan/`

- `runcomputer-acc.json`: array JSON, satu objek per akun, `{"email": "...", "key": "rc_live_..."}`. 
- `bulk_runcomputer.txt`: text, satu baris per akun, `email<TAB>key`.

Contoh membaca semua key:

```powershell
python -c "import json; [print(a['key']) for a in json.load(open('bahan/runcomputer-acc.json'))]"
```

## Batasan

- Otomasi UI, bukan API resmi. Kalau runcomputer.id mengganti selektor (`#rcPromo`, `[data-auth-open]`, `#view-apikey`, `#btnKeyOpen`, `#formKeyMulti`, `[name=cf-turnstile-response]`), langkah terkait gagal.
- Alias email hanya mendukung Gmail plus addressing. Domain lain belum diuji di script ini.
- Tidak ada dedupe: menjalankan ulang script akan menambah akun baru di JSON dan baris baru di TXT.
- Tidak ada rotasi proxy dan tidak ada retry di level browser selain 3 percobaan `send_code`; kegagalan diproteksi oleh retry 1x di `runcomputer-farm.py`.
- `runcomputer.py` membuat folder `bahan` di direktori kerja saat ini, tapi menulis file ke `bahan/` di root folder.
- Tombol UI kadang berukuran 0x0; semua klik memakai JS `evaluate` atau `.click()`, bukan klik mouse biasa.

## Catatan

- Kredensial IMAP dan konfigurasi model/endpoint dibaca dari `.env` (atau env var); tidak ada nilai default di kode.
- `bahan/` berisi API key asli. Kalau repo mau publik, pikirkan dulu apakah key-nya boleh terlihat.
- Saat dicoba, domain sendiri (`localranz.my.id`) ditolak runcomputer, sedangkan alias Gmail plus (`nama+rc...@gmail.com`) diterima.
- App password Gmail ikut tersimpan di `.env` (gitignored). Jangan pernah commit `.env`.
