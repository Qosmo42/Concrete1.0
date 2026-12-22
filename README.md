# Snaptgen (Kali + VirtualBox)

Agen AI untuk **home lab keamanan** dan latihan riset kerentanan yang **berpagar**.
AI (via chat web + ekstensi browser) menyetir tool di Kali Linux lewat bridge,
dengan dua rem utama: persetujuan manusia per-command dan **scope enforcer gaya
bug bounty** (HackerOne/Bugcrowd).

Proyek ini dibuat untuk belajar AI engineering (orkestrasi tool, agen) dan disiplin
riset keamanan yang benar â€” **bukan** alat serang serba bisa.

## Batasan (baca dulu)

- Alat ini hanya untuk aset yang **kamu miliki** (home lab) atau yang kamu punya
  **izin tertulis** untuk diuji (program bug bounty resmi, dengan scope-nya).
- Tanpa engagement aktif, target dibatasi ke subnet lab (`LAB_SUBNETS`).
- Dengan engagement aktif, hanya aset **in-scope** yang boleh; out-of-scope,
  tak terdaftar, atau tool yang dilarang Rules of Engagement akan **ditolak keras**.
- Repo ini **tidak** berisi modul exploit otomatis (injection/brute-force/payload).
  Pembuktian kerentanan dilakukan manual oleh operator, dengan PoC minimal lalu STOP.
- Menguji sistem tanpa izin adalah ilegal (mis. UU ITE / CFAA). Tanggung jawab ada
  pada pengguna.

## Arsitektur

```
Chat AI (web) -> Ekstensi browser -> bridge.py (WebSocket) -> SSH -> Kali (VirtualBox)
                                        |
                                        +- policy.py  (manual/otonom + scope -> run/approve/deny)
                                        +- scope.py   (scope enforcer gaya HackerOne)
                                        +- tools.py   (daftar tool + validasi)
                                        +- report.py  (laporan OWASP .md)
                                        +- liveview.py (pantau + Run/Tolak, :17614)
```

## Alur kerja agen

Recon -> Scan -> Verify -> **STOP** (begitu lubang terbukti dgn PoC minimal) -> Report (OWASP).
Exploit hanya untuk membuktikan, bukan merusak/menyentuh data.

## Setup

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env   # lalu isi KALI_USER, KALI_PASSWORD/KALI_KEY, BRIDGE_TOKEN
python bridge.py
```

Live view: http://127.0.0.1:17614

## Engagement (scope bug bounty)

1. Salin `engagements/contoh.yaml`, isi scope dari policy program resmi.
2. Tandatangani: `python ack.py engagements/<file>.yaml` (mengisi hash tamper-proof).
3. Aktifkan lewat bridge: command `set_engagement` dengan `path` file itu.

Mengubah file engagement setelah di-ack akan membatalkan hash -> wajib ack ulang.

## Mode

- **manual** â€” setiap command wajib di-approve operator (tombol Run/Tolak).
- **otonom** â€” command in-scope jalan sendiri; di luar scope tetap ditolak.
