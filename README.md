# NongkrongCek Anywhere ☕

> Asisten AI berbasis RAG untuk nemuin tempat nongkrong & hidden gems terbaik di Jakarta — diakses lewat **Web App**, **WhatsApp Bot**, dan **Telegram Bot** dari satu engine yang sama.

---

## 📖 Tentang Program Ini

**NongkrongCek Anywhere** adalah platform asisten pintar (*Smart Assistant*) berbasis kecerdasan buatan yang dirancang khusus untuk membantu mencari rekomendasi kafe, tempat *nongkrong*, atau *hidden gems* di Jakarta dan sekitarnya.

### 🎯 Tujuan & Fungsi Utama
1. **Rekomendasi Berbasis AI & Konteks Nyata**: Tidak seperti mesin pencari standar, sistem ini memahami pertanyaan bahasa gaul (misal: *"tempat nugas yang cozy dan vibesnya dapet"*) dan mencocokkannya langsung dengan ulasan asli dari pengunjung di Google Maps.
2. **Akses Multi-Platform (Omnichannel)**: Pengguna bisa mencari rekomendasi tempat lewat Web App yang interaktif, atau sekadar *chat* instan melalui WhatsApp dan Telegram menggunakan otak AI yang sama.
3. **Data Selalu Terkini (Auto-Scraping)**: Sistem secara otomatis menjadwalkan robot (scraper) untuk mengambil ulasan-ulasan tempat nongkrong terbaru setiap beberapa hari, sehingga rekomendasi selalu *fresh*.

### 🧩 Komponen Utama Sistem
Sistem ini menggunakan arsitektur Microservices dengan komponen inti:
- **Scraper & Scheduler (Python/Playwright)**: Robot otomatis untuk mengekstrak data dari Google Maps.
- **RAG Engine (FastAPI + LangChain + ChromaDB)**: "Otak" AI yang memproses teks ke *vector embeddings* dan mengambil jawaban akurat menggunakan model **LLaMA 3** (di-host sendiri menggunakan Ollama).
- **API Gateway (Express.js)**: Pengontrol lalu lintas yang menangani *caching* super cepat (node-cache), pembatasan akses (*rate limit*), dan pencatatan histori ke database PostgreSQL.
- **Frontend Web (Next.js)**: Antarmuka *mobile-first* yang responsif dan estetik, lengkap dengan Peta (Maps) terintegrasi.
- **Workflow Automation (n8n)**: Mesin orkestrasi visual (*low-code*) untuk menghubungkan Telegram dan WhatsApp Bot langsung ke sistem API tanpa *coding* manual.

---
## Demo

| Platform | Link |
|---|---|
| 🌐 Web App | [YOUR_VERCEL_URL](https://YOUR_VERCEL_URL) |
| 💬 Telegram | [@NongkrongCekBot](https://t.me/NongkrongCekBot) |
| 📱 WhatsApp | +1 415 523 8886 (Twilio Sandbox) |

![Demo](demo.gif)

---

## Tech Stack

| Layer | Teknologi |
|---|---|
| ![LLM](https://img.shields.io/badge/LLM-LLaMA%203-blueviolet) | Ollama self-hosted di VPS 32GB |
| ![Embedding](https://img.shields.io/badge/Embedding-nomic--embed--text-blue) | Ollama nomic-embed-text |
| ![VectorDB](https://img.shields.io/badge/VectorDB-ChromaDB-orange) | Persistent storage di `/embeddings` |
| ![DB](https://img.shields.io/badge/DB-PostgreSQL%2016-336791?logo=postgresql) | Chat history + query logs |
| ![API](https://img.shields.io/badge/API-Express.js-339933?logo=nodedotjs) | Gateway + caching + rate limiting |
| ![RAG](https://img.shields.io/badge/RAG-LangChain%20%2B%20FastAPI-green) | Python microservice internal |
| ![Web](https://img.shields.io/badge/Web-Next.js%2016-black?logo=nextdotjs) | App Router + Framer Motion + TailwindCSS |
| ![n8n](https://img.shields.io/badge/Automation-n8n-FF6E57?logo=n8n) | Telegram & WhatsApp bot workflows |
| ![Scraper](https://img.shields.io/badge/Scraper-Playwright-2EAD33?logo=playwright) | Headless Google Maps scraping |
| ![Hosting](https://img.shields.io/badge/Web-Vercel-black?logo=vercel) | Web frontend |
| ![Hosting](https://img.shields.io/badge/API%20%2B%20Bot-Railway-7B00D4) | API & bot hosting |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     CLIENT LAYER                                │
│   Next.js Web App         WhatsApp & Telegram (via n8n)         │
└──────────────────────────┬──────────────────────────────────────┘
                           │ HTTP POST
                           ▼
┌─────────────────────────────────────────────────────────────────┐
│              EXPRESS.JS API GATEWAY  :3001                      │
│  Rate Limit (20/min) │ Cache (1hr) │ Compression │ Logging      │
└──────────────────────────┬──────────────────────────────────────┘
                           │ HTTP (internal)
                           ▼
┌─────────────────────────────────────────────────────────────────┐
│               FASTAPI RAG ENGINE  :8001                         │
│  Slang Normalizer → LangChain → Retriever → LLM                 │
└───────────┬──────────────────────────────────────┬─────────────┘
            │                                      │
            ▼                                      ▼
┌─────────────────────┐                ┌─────────────────────────┐
│   ChromaDB  :8000   │                │   Ollama LLaMA3 :11434  │
│  (vector store)     │                │  + nomic-embed-text     │
└─────────────────────┘                └─────────────────────────┘
            │
            ▼
┌─────────────────────────────────────────────────────────────────┐
│                   POSTGRESQL  :5432                             │
│   chat_history │ wa_chat_history │ tg_chat_history │ query_logs  │
└─────────────────────────────────────────────────────────────────┘
            ▲
┌───────────┴──────────────────────────────────────────────────── ┐
│              SCRAPER + SCHEDULER (Python)                        │
│  Playwright → Google Maps → /data/*.txt → pipeline.py → ChromaDB │
│  Otomatis setiap 3 hari                                         │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🤖 Integrasi & Alur n8n Bot (Telegram & WhatsApp)

Proyek ini menggunakan **n8n** sebagai orkestrator visual (*low-code*) untuk mengelola alur komunikasi dari platform chat (Telegram & WhatsApp) ke backend RAG Engine. Ini menggantikan kode bot kustom lama agar lebih mudah dirawat, dimonitor, dan dikembangkan.

### 📐 Desain Flow & Fungsi Per Node

Berikut adalah penjelasan fungsi setiap node pada masing-masing workflow yang disediakan:

#### 1. Workflow Telegram (`telegram-n8n-workflow.json`)
```
┌────────────────────┐      ┌───────────────────┐      ┌───────────────────┐
│  Telegram Trigger  │ ───> │  API NongkrongCek │ ───> │ Balas ke Telegram │
└────────────────────┘      └───────────────────┘      └───────────────────┘
```
*   **Node 1: `Telegram Trigger` (Trigger)**
    *   **Fungsi:** Bertindak sebagai *listener* aktif yang memantau bot Telegram secara *real-time*. Node ini menerima *update* berupa pesan teks baru (`message.text`) serta data metadata pengirim (`chat.id`).
*   **Node 2: `API NongkrongCek` (HTTP Request)**
    *   **Fungsi:** Meneruskan pesan teks pengguna ke Express.js API Gateway (`POST http://api:3001/api/query`).
    *   **Payload:** `{"query": "{{ $json.message.text }}"}`.
*   **Node 3: `Balas ke Telegram` (Telegram Node)**
    *   **Fungsi:** Mengirimkan kembali respons teks hasil pemrosesan RAG Engine (AI) ke pengguna Telegram yang bersangkutan (`chatId` dinamis diambil dari Trigger). Di-set menggunakan format `Markdown` agar hasil respons terlihat rapi (misal: teks tebal pada nama tempat).

#### 2. Workflow WhatsApp / Twilio (`whatsapp-n8n-workflow.json`)
```
┌────────────────────┐      ┌───────────────────┐      ┌───────────────────┐
│   Twilio Webhook   │ ───> │  API NongkrongCek │ ───> │ Balas WA (Twilio) │
└────────────────────┘      └───────────────────┘      └───────────────────┘
```
*   **Node 1: `Twilio Webhook` (Webhook)**
    *   **Fungsi:** Berfungsi sebagai URL Webhook publik (`/webhook/whatsapp-webhook`) yang didaftarkan di dashboard Twilio. Ketika ada pesan WA masuk, Twilio akan mengirim payload ke endpoint ini.
*   **Node 2: `API NongkrongCek` (HTTP Request)**
    *   **Fungsi:** Mengambil isi pesan WA (`body.Body`) dan mengirimkannya ke API Gateway (`POST http://api:3001/api/query`).
*   **Node 3: `Balas WA (Twilio)` (Twilio Node)**
    *   **Fungsi:** Mengirim pesan balasan WhatsApp via API Twilio Sandbox ke nomor pengirim (`From`).

---

### ⏳ Sistem Queuing & Konkurensi (Execution Queue)

Ketika bot diakses oleh banyak pengguna secara bersamaan, n8n mengelola antrean pesan (queuing) dan konkurensi dengan mekanisme berikut:

1.  **Concurrency & Asynchronous Processing:**
    *   Secara default, n8n menjalankan setiap eksekusi workflow secara terpisah (*asynchronous isolation*). Pesan masuk dari satu pengguna tidak akan memblokir pesan masuk dari pengguna lainnya.
2.  **Mekanisme Antrean pada RAG API & LLM (Bottleneck Protection):**
    *   Karena pemrosesan LLM (Ollama) memakan resource CPU/GPU yang cukup intensif, n8n membatasi beban dengan meneruskannya ke **Express.js API Gateway** yang memiliki **Rate Limiter** bawaan (maksimal 20 request per menit per IP).
    *   Jika request melebihi limit, Express.js akan mengembalikan status `429 Too Many Requests`. Di n8n, kamu bisa mengaktifkan opsi **Retry on Failure** di node HTTP Request jika ingin secara otomatis mencoba kembali ketika backend sedang sibuk.
3.  **Database Chat History State:**
    *   Setiap pesan yang sukses diproses oleh n8n akan dicatat oleh Express.js API Gateway ke PostgreSQL (`tg_chat_history` & `wa_chat_history`). Hal ini memastikan integritas riwayat percakapan tetap terjaga secara kronologis tanpa adanya bentrokan antar-sesi pengguna (*race conditions*).
4.  **Error Handling Queue (Fallback):**
    *   Jika API Gateway atau model Ollama sedang mengalami *downtime* atau *timeout*, n8n diprogram untuk menangkap error tersebut (`|| "Maaf, sistem sedang sibuk."`) dan tetap mengirimkan pesan *fallback* ramah kepada user, sehingga bot tidak terlihat "mati" tanpa respons.

---

## Quick Start (Docker) — Direkomendasikan

Langkah-langkah berikut akan menjalankan seluruh Backend (API, Bot, DB, Vector Store, LLM) menggunakan Docker, sementara Frontend (Web) dijalankan terpisah secara lokal.

### Prerequisites
- Docker & Docker Compose v2
- Node.js 20+ (untuk menjalankan Frontend Web)
- NVIDIA GPU (opsional, untuk Ollama GPU acceleration)
- 16GB+ RAM (direkomendasikan untuk LLaMA 3)

### Step-by-Step Guide

**1. Clone Repo & Masuk ke Direktori**
```bash
git clone https://github.com/YOUR_USERNAME/nongkronkcek.git
cd nongkronkcek
```

**2. Setup Environment Variables**
Duplikat file template `.env` dan pastikan kredensial database terisi.
```bash
cp .env.example .env
```
Buka file `.env` di text editor (misalnya `nano .env` atau VSCode), lalu **wajib** isi variabel ini:
```env
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
```
*(Variabel ini mutlak dibutuhkan agar kontainer PostgreSQL bisa berjalan).*

**3. Jalankan Seluruh Backend via Docker Compose**
Perintah ini akan men-download image, mem-build API/Bot, dan menjalankan semua service di *background*.
```bash
docker compose up -d --build
```
*Tunggu hingga status semua container "Running" (bisa dicek dengan `docker compose ps`).*

**4. Download Model AI di Ollama (Hanya 1x di awal)**
Karena Ollama di-hosting mandiri di dalam Docker, kamu perlu mengunduh model LLM dan Embeddings secara manual ke dalam containernya.
```bash
docker compose exec ollama ollama pull llama3
docker compose exec ollama ollama pull nomic-embed-text
```

**5. (Opsional) Generate Data Awal & Build Embeddings**
Agar sistem RAG bisa menjawab, database ChromaDB butuh data tempat nongkrong.
```bash
docker compose exec scraper python scraper/sample_data.py
docker compose exec scraper python scraper/pipeline.py
```

**6. Jalankan Web Frontend Secara Terpisah**
Service `web` sengaja dipisah dari Docker backend agar lebih mudah dideploy ke Vercel nantinya. Buka terminal baru:
```bash
cd web
npm install
npm run dev
```

**🎉 Selesai! Layanan kamu sekarang bisa diakses di:**
- **Web App UI**: `http://localhost:3000` *(Pengembangan web app saat ini ditunda untuk fokus ke bot)*
- **API Gateway**: `http://localhost:3001`
- **n8n Automation**: `http://localhost:5678` *(Buat workflow bot Telegram/WA kamu di sini!)*

---

## Manual Setup (tanpa Docker)

### Prerequisites
```
Python 3.11+
Node.js 20+
PostgreSQL 16+
Ollama (https://ollama.ai)
```

### Step 1 — Clone & Environment
```bash
git clone https://github.com/YOUR_USERNAME/nongkronkcek.git
cd nongkronkcek
cp .env.example .env
# Edit .env sesuai konfigurasi lokal lo
```

### Step 2 — Install Ollama Models
```bash
ollama pull llama3
ollama pull nomic-embed-text
```

### Step 3 — Setup Python (RAG Engine + Scraper)
```bash
python -m venv venv
# Windows:
.\venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

pip install -r requirements.txt
playwright install chromium

# Generate data awal
python scraper/sample_data.py

# Build embeddings ke ChromaDB
python scraper/pipeline.py
```

### Step 4 — Setup PostgreSQL
```bash
# Buat database
createdb nongkronkcek

# Tabel dibuat otomatis saat server/bot pertama kali dijalankan
```

### Step 5 — Jalankan RAG API (FastAPI)
```bash
# Terminal 1
uvicorn scraper.rag_api:app --port 8001 --reload
```

### Step 6 — Jalankan Express.js API
```bash
# Terminal 2
cd api
npm install
node server.js
# → Berjalan di http://localhost:3001
```

### Step 7 — Jalankan Web App
```bash
# Terminal 3
cd web
npm install
npm run dev
# → Berjalan di http://localhost:3000
```

### Step 8 — Jalankan n8n (untuk Bot)
Karena saat ini kita menggunakan n8n untuk mengelola bot Telegram & WhatsApp:
```bash
# Jalankan n8n via Docker
docker run -it --rm --name n8n --network nongkronkcek_default -p 5678:5678 -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```
*Akses `http://localhost:5678` untuk mulai mendesain workflow bot-nya.*

### Step 9 — Jalankan Scheduler Scraper (opsional)
```bash
# Terminal 5 — auto-scrape setiap 3 hari
python scraper/scheduler.py
```

---

## Deployment Guide

### 🌐 Web → Vercel

```bash
cd web
npx vercel --prod

# Set environment variable di Vercel dashboard:
# NEXT_PUBLIC_API_URL = https://your-api.railway.app
```

### 🚂 API + Bot → Railway

```bash
# Install Railway CLI
npm install -g @railway/cli
railway login

# Deploy API
cd api
railway init
railway up

# Deploy Bot
cd ../bot
railway init
railway up

# Set semua environment variable di Railway dashboard
# DATABASE_URL, TELEGRAM_BOT_TOKEN, TWILIO_*, PYTHON_API_URL, dll
```

### 🖥️ Semua Service → VPS dengan Docker Compose

```bash
# SSH ke VPS
ssh user@your-vps-ip

# Clone repo
git clone https://github.com/YOUR_USERNAME/nongkronkcek.git
cd nongkronkcek

# Setup .env
cp .env.example .env
nano .env  # Isi semua value

# Jalankan
docker compose up -d

# Setup Telegram webhook (production)
curl "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook?url=https://your-domain.com/webhook/telegram"

# Setup Twilio webhook di dashboard:
# POST https://your-domain.com/webhook/whatsapp
```

---

## Test Validasi

```bash
# Health check
curl http://localhost:3001/api/health

# Query RAG
curl -X POST http://localhost:3001/api/query \
  -H "Content-Type: application/json" \
  -d '{"query": "cafe wifi kencang di Jakarta Selatan budget 50rb"}'

# Stats monitoring (localhost only)
curl http://localhost:3001/api/stats

# Test terminal RAG langsung
python scraper/test_query.py

# Pre-deploy checklist
bash scripts/deploy_check.sh
```

---

## Environment Variables

| Variabel | Keterangan | Contoh |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:pass@localhost:5432/nongkronkcek` |
| `POSTGRES_USER` | PostgreSQL username | `postgres` |
| `POSTGRES_PASSWORD` | PostgreSQL password | `strongpassword` |
| `PORT` | Port Express.js API | `3001` |
| `PYTHON_API_URL` | URL FastAPI RAG engine | `http://localhost:8001` |
| `RATE_LIMIT_MAX` | Max request/menit per IP | `20` |
| `CACHE_TTL_SECONDS` | TTL in-memory cache | `3600` |
| `OLLAMA_URL` | URL Ollama server | `http://localhost:11434` |
| `OLLAMA_MODEL` | Model LLM yang dipakai | `llama3` |
| `CHROMADB_URL` | URL ChromaDB server | `http://localhost:8000` |
| `TELEGRAM_BOT_TOKEN` | Token dari @BotFather | `123456:ABC-DEF...` |
| `TWILIO_ACCOUNT_SID` | Twilio Account SID | `ACxxxxxxxx` |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token | `xxxxxxxx` |
| `TWILIO_WHATSAPP_NUMBER` | Nomor WA Twilio sandbox | `whatsapp:+14155238886` |
| `NEXT_PUBLIC_API_URL` | URL API untuk Next.js | `http://localhost:3001` |
| `SCRAPE_INTERVAL_DAYS` | Interval auto-scraping | `3` |
| `ALLOWED_STATS_IP` | IP yang boleh akses /api/stats | `127.0.0.1` |
| `LOG_LEVEL` | Level logging | `info` |

---

## Struktur Folder

```
nongkronkcek/
├── /api              # Express.js API Gateway
│   ├── server.js     # Main server + endpoints
│   ├── cache.js      # In-memory query cache
│   └── Dockerfile
├── /bot              # (Deprecated) Digantikan sepenuhnya oleh n8n
│   └── ...           # WhatsApp + Telegram custom code lama
├── /scraper          # Python RAG engine + pipeline
│   ├── rag_chain.py  # LangChain RAG setup
│   ├── rag_api.py    # FastAPI wrapper
│   ├── pipeline.py   # Embedding pipeline
│   ├── scraper.py    # Playwright scraper
│   ├── scheduler.py  # Auto-scraping scheduler
│   ├── slang_dict.py # Slang normalizer
│   ├── sample_data.py# Data generator
│   ├── test_query.py # CLI test tool
│   └── Dockerfile
├── /web              # Next.js web application
│   └── app/
│       ├── page.tsx
│       ├── layout.tsx
│       └── components/
│           ├── ResultCard.tsx
│           ├── Map.tsx
│           ├── FilterSheet.tsx
│           └── LoadingSkeleton.tsx
├── /data             # Raw data ulasan .txt
├── /embeddings       # ChromaDB persistent storage
├── /monitoring       # Logging & stats
│   └── logger.js
├── /scripts
│   └── deploy_check.sh
├── docker-compose.yml
├── requirements.txt
├── .env.example
└── README.md
```

---

## Contributing

1. Fork repo
2. Buat branch: `git checkout -b feature/nama-fitur`
3. Commit: `git commit -m 'feat: tambah fitur X'`
4. Push & buat Pull Request

---

## License

MIT License — bebas dipakai untuk portfolio atau project komersial.
