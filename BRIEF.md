# 🧠 Brief Learning: Arsitektur Proyek NongkrongCek

Jangan pusing! Proyek Anda ini sebenarnya dirancang dengan sangat modular (terpisah-pisah fungsinya). Artinya, **kalau satu bagian dimatikan (seperti n8n), bagian lainnya akan tetap berjalan normal 100%.**

Berikut adalah penjelasan sederhana tentang bagaimana proyek Anda bekerja:

## 1. Inti Utama Sistem (The Brain & Data)
Komponen-komponen ini adalah otak utama yang membuat AI Anda pintar dan bisa menjawab rekomendasi tempat nongkrong.
*   **Ollama (`nongkrong_ollama`)**: Ini adalah mesin AI utama Anda. Menjalankan model bahasa besar (LLaMA 3) secara lokal di komputer/GPU Anda tanpa butuh internet.
*   **ChromaDB (`nongkrong_chromadb`)**: Ini adalah "Buku Memori" AI Anda (Vector Database). Di sinilah semua data informasi tempat nongkrong (hasil *scraping*) disimpan agar AI bisa mencari tempat yang paling relevan.
*   **PostgreSQL (`nongkrong_postgres`)**: Database biasa untuk menyimpan sejarah obrolan (chat history) pengguna dan mencatat metrik penggunaan.

## 2. Penghubung Logika (The Engine)
*   **RAG API / Python (`nongkrong_rag_api`)**: Berjalan di port `8001`. Ini adalah program Python (FastAPI + LangChain) yang menggabungkan kepintaran **Ollama** dengan data dari **ChromaDB**. Saat ada pertanyaan masuk, dia yang mencari datanya dan menyuruh Ollama merangkai jawaban.
*   **Scraper (`nongkrong_scraper`)**: Skrip Python yang berjalan berkala untuk mencari data tempat nongkrong terbaru dari Google Maps dan memasukkannya ke ChromaDB.

## 3. Pintu Masuk / Pelayan (The Gateway)
*   **API Gateway / Express.js (`nongkrong_api`)**: Berjalan di port `3001`. Ini adalah "Satpam & Resepsionis". Semua pertanyaan dari luar (baik dari Web maupun Telegram) masuk ke sini dulu. Dia bertugas membatasi spam (*rate limiting*), mencatat log ke PostgreSQL, menyimpan *cache*, lalu meneruskan pertanyaan ke RAG API.

## 4. Tampilan Antarmuka (The Frontend / UI) - BEBAS PILIH
Ini adalah cara Anda berinteraksi dengan AI. Anda bebas mau pakai yang mana saja (atau pakai keduanya):
*   **Web App / Next.js (`nongkrong_web`)**: Berjalan di port `3000`. Ini adalah website berbentuk *chat interface* (seperti ChatGPT). **Ini berjalan murni secara lokal dan tidak butuh ngrok sama sekali.**
*   *(Opsional)* **n8n (`nongkrong_n8n`)**: Alat bantu agar AI bisa nyambung ke Telegram atau WhatsApp. Karena Telegram itu server luar negeri, dia butuh "jalan tol" ke laptop Anda (lewat ngrok/pinggy). **Kalau Anda pusing, matikan saja ini.**

---

### Kesimpulan untuk Anda:
Jika Anda tidak mau pusing dengan `ngrok` atau konfigurasi jaringan publik, **Tinggalkan saja n8n untuk sementara waktu.** 

Proyek AI Anda **tetap bisa dipakai dan dipamerkan** melalui website lokal! Anda cukup buka browser dan ketik:
👉 **http://localhost:3000** 

Di website tersebut, Anda sudah bisa mengobrol dengan bot NongkrongCek secara langsung tanpa perlu *setup* yang ribet. Fokus saja kembangkan sistem AI dan data scraper-nya dulu!
