# NongkrongCek — Rencana Restrukturisasi & Deployment

## Latar Belakang

Kondisi sekarang: sistem jalan tapi lemot, arsitektur terlalu granular (distributed monolith), n8n setup acak-acadan, dan belum siap deploy. Tujuan plan ini: bikin sistem yang **simpel, cepat, dan siap scale** dengan budget minimal.

---

## Keputusan Arsitektur Utama

> [!IMPORTANT]
> **3 keputusan besar yang menentukan seluruh rencana ini:**
>
> 1. **LLM: Ollama (lokal) → Groq API (cloud, FREE tier)** — dari ~30 detik per respons jadi ~1-2 detik
> 2. **Deployment: Google Cloud $300 free credit** — cukup buat berbulan-bulan development
> 3. **n8n: Tetap dipakai, tapi disederhanakan** — workflow dibuat se-simpel mungkin

---

## Gambaran Arsitektur Baru

```
WhatsApp/Telegram
      │
      ▼
  n8n Workflow (SIMPEL: Trigger → HTTP → Reply)
      │
      ▼
  FastAPI (SATU SERVICE — Python)   ← gabungan Express + RAG API
      │            │
      ▼            ▼
  ChromaDB      PostgreSQL
  (embeddings)  (chat history)
      │
      ▼
  Groq API (LLM Cloud — gratis)
```

**Perubahan kunci:** Express.js API Gateway **dihapus**. n8n langsung tembak ke FastAPI.
Jadi dari 5 layer HTTP → 3 layer. Jauh lebih simpel.

---

## Tahapan Pengerjaan

---

### 🔴 FASE 1 — Implementasi "LLM Switcher" (PRIORITAS UTAMA)
**Estimasi waktu: 1-2 jam | Dampak: Performa dari 30 detik → 1-2 detik, fleksibilitas tinggi**

Ini yang paling banyak dampaknya. Kita akan pasang OpenAI sebagai default, tapi sistem didesain agar mudah kembali ke Ollama.

#### [MODIFY] `scraper/rag_chain.py`
- Tambahkan logika **LLM Switcher** yang membaca variabel `LLM_PROVIDER` dari `.env`.
- **Jika `openai`**: Pakai `ChatOpenAI` (model `gpt-4o-mini`) + `OpenAIEmbeddings`.
- **Jika `groq`**: Pakai `ChatGroq` (model `llama-3.1-70b-versatile`) + `FastEmbedEmbeddings`.
- **Jika `ollama`**: Pakai `Ollama` lokal (model `llama3`) + `OllamaEmbeddings`.
- **Hilangkan double LLM call**: Kalau chat history kosong, skip `history_aware_retriever`, langsung query Chroma. Save 1 LLM call.

#### [MODIFY] `.env` & `.env.example`
- Tambah `LLM_PROVIDER=openai` (default).
- Tambah `OPENAI_API_KEY=` dan `GROQ_API_KEY=`.
- Pertahankan `OLLAMA_BASE_URL` untuk jaga-jaga kalau mau balik lokal.

#### [MODIFY] `docker-compose.yml`
- **Jangan hapus `ollama`**, tapi tambahkan `profiles: ["local-llm"]` pada service `ollama`.
  - Ini membuat container `ollama` tidak akan jalan otomatis saat kita cuma butuh API cloud, jadi laptop nggak berat.
  - Kalau suatu saat mau pakai lokal, tinggal jalankan `docker compose --profile local-llm up -d`.
- **Hapus service `api` (Express.js)** — digabung ke FastAPI
- Kurangi dari 7 container → 5 container berjalan (Ollama standby).

#### [MODIFY] `requirements.txt`
- Tambah `langchain-openai`, `langchain-groq`, `fastembed`

---

### 🟡 FASE 2 — Sederhanakan n8n Workflow
**Estimasi waktu: 30 menit | Dampak: Lebih mudah di-maintain**

#### [MODIFY] `telegram-n8n-workflow.json`
- Update URL endpoint: dari `http://api:3001/api/query` → `http://rag-api:8001/query`
- Tambah field `session_id` dari Telegram user ID: `{{ $json.message.from.id }}`
- Tambah node **"Typing Action"** (kirim status "sedang mengetik..." ke user biar kelihatan bot aktif)

#### [MODIFY] `whatsapp-n8n-workflow.json`
- Update endpoint sama seperti Telegram
- Pastikan format body JSON konsisten

---

### 🟡 FASE 3 — Konsolidasi API (Hapus Express Layer)
**Estimasi waktu: 2-3 jam | Dampak: Arsitektur lebih bersih**

#### [MODIFY] `scraper/rag_api.py`
- Tambah endpoint `/api/query` (wrapper kompatibel agar n8n nggak perlu ganti URL)
- Tambah rate limiting di FastAPI langsung (pakai `slowapi`)
- Tambah in-memory cache (pakai `cachetools`)
- Tambah endpoint `/api/health` dan `/api/stats`

#### [DELETE] `api/` directory
- Setelah semua dipindah ke FastAPI, folder `api/` + Dockerfile-nya bisa di-archive

#### [MODIFY] `docker-compose.yml`
- Hapus service `api`
- Rename port `rag-api` dari internal ke expose `8001:8001` kalau perlu

---

### 🟢 FASE 4 — Setup Deployment ke Google Cloud
**Estimasi waktu: 2-4 jam | Dampak: Bot jalan 24/7 tanpa laptop menyala**

> [!IMPORTANT]
> Lo punya **$300 free credit Google Cloud**. Ini cukup buat deploy gratis selama **6-12 bulan** kalau dipakai efisien.

#### Opsi yang Direkomendasikan: **Google Cloud Run**

**Kenapa Cloud Run?**
- **Pay per request** — kalau bot lagi sepi, bayarnya $0
- Gratis 2 juta request/bulan (lebih dari cukup)
- Deploy semudah push image ke Container Registry
- Auto-scale — kalau viral tiba-tiba, dia naik otomatis
- Nggak perlu manage server/VM sama sekali

**Arsitektur deployment:**
```
Internet
   │
   ▼
Cloud Run (FastAPI) ← satu-satunya service yang expose ke publik
   │              │
   ▼              ▼
Cloud SQL       Cloud Storage
(PostgreSQL)    (embeddings Chroma)
```

**Untuk n8n:**
- Tetap jalan di laptop lokal selama testing
- Kalau mau 24/7: deploy n8n ke **Railway free tier** ($5 credit) atau **Render free tier**
- n8n.cloud gratis tier juga bisa untuk workflow simple

#### File-file baru yang perlu dibuat:
- **[NEW]** `.github/workflows/deploy.yml` — CI/CD otomatis ke Cloud Run pas push ke `main`
- **[NEW]** `Dockerfile.production` — image yang lebih ramping untuk produksi (tanpa Playwright, dll)
- **[NEW]** `cloud-run.yml` atau `terraform/` (opsional) — definisi infrastruktur as code

---

### 🔵 FASE 5 — Polish & WhatsApp Production
**Estimasi waktu: 1-2 jam | Dampak: Bot WA siap production**

> [!NOTE]
> WhatsApp via `whatsapp-web.js` (unofficial) punya risiko kena ban nomor. Untuk production serius, pertimbangkan **WhatsApp Business API** (WABA) — tapi ini butuh approval Meta dan berbayar.

#### Untuk sekarang (testing):
- Pastikan n8n workflow WA terkoneksi ke endpoint baru
- Tambah error handling di workflow (node "IF" untuk tangkap error)
- Tambah pesan "Bot sedang diproses..." agar user tidak kebingungan menunggu

---

## Ringkasan Perubahan Container

| Service | Sekarang | Setelah Refactor |
|---|---|---|
| `ollama` | ✅ Jalan | ❌ Dihapus (pindah ke Groq) |
| `api` (Express) | ✅ Jalan | ❌ Dihapus (digabung ke FastAPI) |
| `rag-api` (FastAPI) | ✅ Jalan | ✅ Tetap + diperkaya |
| `chromadb` | ✅ Jalan | ✅ Tetap |
| `postgres` | ✅ Jalan | ✅ Tetap |
| `n8n` | ✅ Jalan | ✅ Tetap (workflow disimplifikasi) |
| `cloudflared` | ✅ Jalan | ✅ Tetap (untuk webhook lokal) |
| `scraper` | ✅ Jalan | ✅ Tetap |

**Total container: 7 → 5**

---

## Estimasi Biaya Bulanan (Post-Deploy)

| Komponen | Biaya |
|---|---|
| OpenAI API (LLM) | **~$0.5-2** (Model `gpt-4o-mini` sangat murah, tergantung jumlah pemakaian) |
| Google Cloud Run | **~$0-2** (free 2jt req/bulan, bayar compute saja) |
| Cloud SQL (PostgreSQL) | **~$7-10** ← ini yang paling mahal |
| Alternatif: Supabase free tier | **$0** (PostgreSQL cloud gratis) |
| **TOTAL ESTIMASI** | **$0-2/bulan** (pakai Supabase + Cloud Run) |

> [!TIP]
> Ganti Cloud SQL dengan **Supabase free tier** untuk PostgreSQL bisa bikin biaya hampir $0/bulan. Supabase gratis untuk project kecil-menengah.

---

## Urutan Prioritas Pengerjaan

```
[x] FASE 1: Ganti ke OpenAI  ✅ selesai — LLM switcher + smart_retriever (bypass double LLM call)
[x] FASE 2: Simplifikasi n8n workflow  ✅ selesai — endpoint diupdate, typing action ditambah
[x] FASE 3: Hapus Express layer  ✅ selesai — rag_api.py upgraded, api/ diarchive
[x] FASE 4: Deployment  ✅ selesai — Railway (hosting) + Supabase (DB) + CI/CD via GitHub
[x] FASE 5: Polish & WhatsApp Production ✅ selesai — n8n flow di-update (loading msg & error handling)
```

---

## Open Questions

> [!IMPORTANT]
> Beberapa hal yang perlu lo konfirmasi sebelum mulai eksekusi:
>
> 1. **Groq API Key** — Lo udah punya akun Groq? Kalau belum, daftar dulu di [console.groq.com](https://console.groq.com) (gratis)
> 2. **Database PostgreSQL cloud** — Lo mau tetap pakai Cloud SQL (bayar ~$7/bulan) atau pindah ke Supabase (gratis)?
> 3. **Embedding data** — ChromaDB lo sekarang ngejalanin `nomic-embed-text` via Ollama. Setelah Ollama dihapus, kita perlu re-embed semua data pakai model baru (`fastembed`). Lo oke dengan itu?
> 4. **n8n deployment** — Untuk production, lo mau n8n tetap lokal (jalan di laptop) atau di-deploy juga ke cloud?
