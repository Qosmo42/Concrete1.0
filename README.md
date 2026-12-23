📋 To Do List — Aplikasi Pengatur Jadwal

Aplikasi web untuk membuat, mengubah, menandai, dan menghapus tugas harian. Dilengkapi login, riwayat berdasarkan kalender, serta statistik tugas yang belum selesai.

✨ Fitur

- 🔐 **Autentikasi** — login & register dengan password ter-enkripsi (bcrypt)
- 👥 **Role-based access** — admin mengelola akun, user fokus ke kegiatan pribadinya
- ✅ **CRUD To Do** — tambah, lihat, ubah, tandai selesai, dan hapus tugas
- 📅 **Kalender riwayat** — lihat histori kegiatan per bulan, dengan warna yang menunjukkan tingkat penyelesaian
- 📊 **Statistik tugas** — lihat tugas apa saja yang paling sering belum selesai
- 🛠️ **Panel admin** — kelola akun terdaftar, reset password, hapus akun

🧱 Tech Stack

- **Backend:** Node.js, Express.js
- **Database:** SQLite
- **Frontend:** HTML, JavaScript (vanilla), Tailwind CSS v4
- **Autentikasi:** express-session, bcrypt

🚀 Cara Menjalankan

bash

# Install dependencies

npm install

# Jalankan server

node server.js

Buka `http://localhost:3000` di browser.
