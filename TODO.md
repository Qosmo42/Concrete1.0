# 📝 TODO LIST BOTS NONGKRONKCEK

Karena proses *development* dan pembersihan *codebase* udah 100% kelar, ini adalah langkah-langkah final yang harus lo lakuin besok buat *testing* dan naik tayang (deployment).

---

## 1. 🔄 Wajib: Re-Embed Data (Refresh Database Vector)
Kita udah ganti model AI (Ollama dihapus, ganti ke OpenAI/FastEmbed). Jadi data lama di ChromaDB harus di-*refresh* pakai model yang baru.

**Langkah-langkah:**
1. Pastikan Docker udah nyala (khususnya service `chromadb` dan `postgres`):
   ```bash
   docker-compose up -d chromadb postgres
   ```
2. Buka terminal baru, pastikan lo ada di root folder project (`nongkronkcek`).
3. Aktifkan virtual environment (kalau pakai):
   ```bash
   # Windows
   venv\Scripts\activate
   ```
4. Jalankan script pipeline:
   ```bash
   python scraper/pipeline.py
   ```
   *(Tunggu sampai ada tulisan "Pipeline selesai! X vektor berhasil di-upsert...")*

---

## 2. 🧪 Testing Lokal (Uji Coba Jawaban Bot)
Uji coba apakah bot udah pakai bahasa yang asik (`temperature=0.5`) dan RAG-nya berfungsi normal.

**Langkah-langkah untuk WhatsApp:**
1. Pastikan API backend lo nyala:
   ```bash
   docker-compose up -d rag-api
   ```
2. Buka terminal baru, masuk ke folder `bot`:
   ```bash
   cd bot
   ```
3. Install ulang dependency (buat ngebersihin sisa-sisa library `pg` yang kemarin kita hapus):
   ```bash
   npm install
   ```
4. Jalankan bot WhatsApp lokal:
   ```bash
   npm run dev:whatsapp
   ```
5. Akan muncul **QR Code** di terminal. Scan pakai HP lo (disarankan pakai nomor cadangan).
6. Chat nomor tersebut dari HP lain: *"Cariin tempat nongkrong di Jaksel yang asik dong!"*

---

## 3. 🚀 Go Live! (Deployment)
Kalau hasil testing lokal udah mantap, saatnya *deploy* biar bot lo hidup 24/7 di *cloud* secara gratis.

**Langkah-langkah Singkat:**
1. Buka file `DEPLOYMENT_GUIDE.md` di project lo.
2. Buat database **PostgreSQL di Supabase** (Gratis).
3. Copy URL database Supabase-nya, masukin ke file `.env` lokal lo (buat testing), atau simpan buat di Railway.
4. Bikin akun **Railway.app** (Gratis).
5. Push kode lo ke GitHub.
6. Connect-in repository GitHub lo ke Railway.
7. Masukin semua variable (API Keys) lo ke tab *Variables* di Railway.
8. Railway bakal otomatis *build* dan ngejalanin `rag-api` lo.

---
*Good luck bro! Bot lo secara arsitektur udah setara sama produk startup beneran. Sikat!* 🔥
