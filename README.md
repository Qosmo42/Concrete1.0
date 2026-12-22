# SceneSense — Klasifikasi Gambar Ikan Akuarium

Aplikasi Streamlit untuk klasifikasi gambar spesies ikan akuarium berbasis dataset Kaggle [`jannatulferdaues/aquarium-fish-classification`](https://www.kaggle.com/datasets/jannatulferdaues/aquarium-fish-classification).

## Dataset

- **Sumber:** Kaggle — `jannatulferdaues/aquarium-fish-classification` (Apache 2.0)
- **Tugas:** Klasifikasi gambar multi-kelas (*image classification*, struktur folder per kelas)
- **Total:** 1.016 gambar RGB dalam 6 kelas:
  - `Bete` (Ikan Cupang / Betta): 194 gambar
  - `Cray` (Crayfish / Udang Hias): 80 gambar
  - `Discuss` (Ikan Discus): 201 gambar
  - `Gold` (Ikan Mas Koki / Goldfish): 207 gambar
  - `Guppy` (Ikan Guppy): 189 gambar
  - `Oscar` (Ikan Oscar): 145 gambar

## Fitur Utama

- **Klasifikasi (`🐠 Klasifikasi`)**: Unggah satu atau beberapa gambar (JPG/PNG/WEBP, maks. 20 MB/file, maks. 20 file) atau ambil foto dari kamera, atur batas keyakinan minimum, filter kelas, serta unduh gambar hasil (PNG) dan rekap tabel (CSV).
- **Kelas (`📋 Kelas`)**: Daftar 6 kategori dataset beserta label tampilan dan jumlah gambar per kelas.
- **Audit Data & Leakage (`🧪 Audit Data & Leakage`)**: Ringkasan jumlah gambar, grafik distribusi kelas, dan utilitas uji duplikasi dua gambar (*exact duplicate* via MD5 serta kandidat *near-duplicate* via dHash 64-bit `Hamming ≤ 2` dan thumbnail 32×32 grayscale `MAD ≤ 3,0`).
- **Evaluasi Model (`📈 Evaluasi Model`)**: Konfigurasi training terkontrol (`training_config.json`), seleksi model pada validation set, serta evaluasi test set dan metrik per kelas.
- **Tentang Model (`📊 Tentang Model`)**: Ringkasan metrik evaluasi utama, batasan ruang lingkup dataset, dan inspeksi metadata (`model_info.json`).

## Struktur Proyek

```text
.
├── .github/workflows/streamlit-setup-check.yml  # Workflow CI/CD & opsional smoke-test training
├── app.py                                       # Aplikasi utama Streamlit (SceneSense)
├── model_info.json                              # Metadata model, metrik, & dataset
├── training_config.json                         # Konfigurasi training klasifikasi
├── requirements.txt                             # Dependensi Python
├── packages.txt                                 # Dependensi sistem Linux (libgl1, libglib2.0-0)
├── best_model.pt                                # [Opsional] Bobot model klasifikasi terlatih (6 kelas)
├── core/                                        # Modul konstanta, keamanan, audit, evaluasi, & inferensi
├── data/                                        # Artefak CSV ringkasan dataset, distribusi kelas, & evaluasi
└── tests/test_core.py                           # Pengujian unit inti SceneSense
```

## Prasyarat

- **Python 3.11 – 3.13** (disarankan **Python 3.12** agar konsisten dengan CI dan Streamlit Cloud).
- **pip** versi terbaru dan **Git**.
- *(Opsional)* Kredensial Kaggle bila ingin mengunduh dataset dengan autentikasi via `kagglehub`.

## 1. Instalasi & Menjalankan Secara Lokal

### Windows (PowerShell)

```powershell
# 1. Buat virtual environment
python -m venv .venv

# 2. Perbarui pip & pasang seluruh dependensi
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 3. Jalankan pengujian unit untuk memastikan seluruh modul berfungsi
.\.venv\Scripts\python.exe -m unittest discover -s tests -v

# 4. Jalankan aplikasi Streamlit
.\.venv\Scripts\python.exe -m streamlit run app.py
```

### Linux / macOS (Bash)

```bash
# 1. Buat & aktifkan virtual environment
python3 -m venv .venv
source .venv/bin/activate

# 2. Perbarui pip & pasang seluruh dependensi
python -m pip install --upgrade pip
python -m pip install -r requirements.txt

# 3. Jalankan pengujian unit
python -m unittest discover -s tests -v

# 4. Jalankan aplikasi Streamlit
python -m streamlit run app.py
```

Setelah berjalan, buka **`http://localhost:8501`** pada browser.

## 2. Mengaktifkan Inferensi Model (`best_model.pt`) & Memperbarui Evaluasi

1. Latih model klasifikasi Ultralytics (`YOLOv8n-cls` / `YOLOv8s-cls`, default `imgsz=224`) pada dataset `jannatulferdaues/aquarium-fish-classification` dengan urutan 6 kelas:
   `["Bete", "Cray", "Discuss", "Gold", "Guppy", "Oscar"]`.
2. Salin berkas bobot terbaik (`best.pt`) ke direktori root proyek dan ubah namanya menjadi **`best_model.pt`** (sejajar dengan `app.py`).
3. Muat ulang halaman Streamlit — SceneSense akan otomatis memverifikasi kesesuaian 6 kelas dan mengaktifkan fitur inferensi pada tab **🐠 Klasifikasi**.
   - *Catatan:* Tanpa `best_model.pt`, aplikasi tetap berjalan dalam mode dokumentasi & audit (tab **Kelas**, **Audit Data & Leakage**, **Evaluasi Model**, dan **Tentang Model** tetap aktif).
4. *(Opsional)* Untuk menampilkan metrik dan grafik evaluasi pada tab **📈 Evaluasi Model** dan **📊 Tentang Model**, perbarui nilai metrik pada `model_info.json` serta isi tabel CSV berikut di folder `data/`:
   - `data/validation_model_comparison.csv`
   - `data/val_per_class_metrics.csv`
   - `data/test_model_comparison.csv`
   - `data/test_per_class_metrics.csv`

## 3. Cara Menggunakan Aplikasi

1. **Atur filter di sidebar**: sesuaikan slider **Batas keyakinan minimum** dan pilih kelas ikan akuarium yang ingin ditampilkan.
2. **Tab `🐠 Klasifikasi`**: pilih sumber **Upload file** atau **Kamera**, unggah foto ikan akuarium, tinjau prediksi spesies utama beserta skor keyakinannya, lalu unduh gambar hasil (PNG) atau rekap CSV.
3. **Tab `📋 Kelas`**: periksa daftar 6 kelas resmi dataset dan jumlah gambar masing-masing kategori.
4. **Tab `🧪 Audit Data & Leakage`**: tinjau distribusi gambar per kelas, atau unggah dua gambar pada bagian **Uji Leakage Dua Gambar** untuk mengecek duplikasi identik (MD5) maupun kemiripan tinggi (dHash & thumbnail MAD).
5. **Tab `📈 Evaluasi Model` & `📊 Tentang Model`**: periksa konfigurasi training (`training_config.json`), perbandingan metrik validation/test, batasan model, serta metadata lengkap (`model_info.json`).

## 4. Menjalankan Workflow GitHub Actions

Workflow [`.github/workflows/streamlit-setup-check.yml`](.github/workflows/streamlit-setup-check.yml) otomatis berjalan pada setiap `push` / `pull_request` ke branch `main` untuk memverifikasi dependensi, sintaks Python, unit test, serta unduhan dataset Kaggle.

Untuk menjalankannya secara manual:
1. Buka tab **Actions** pada repositori GitHub → pilih **SceneSense — Streamlit Setup & Check** → klik **Run workflow**.
2. Atur opsi sesuai kebutuhan:
   - `download_dataset` (default `true`): mengunduh dan memverifikasi 6 kelas dataset `jannatulferdaues/aquarium-fish-classification` via `kagglehub`.
   - `run_training` (default `false`): menjalankan *smoke-test* training `YOLOv8s-cls` di runner CPU dengan pembagian split otomatis 80/20 (`seed=42`).
   - `epochs` (default `1`) dan `imgsz` (default `224`): parameter training bila `run_training=true`.
3. *(Opsional)* Jika dataset membutuhkan autentikasi, tambahkan GitHub Secrets `KAGGLE_API_TOKEN` (atau `KAGGLE_USERNAME` dan `KAGGLE_KEY`) pada **Settings → Secrets and variables → Actions**.
4. Ringkasan dataset (`dataset_summary.json`) dan hasil training (`yolov8s_cls/`) dapat diunduh dari artifact **`scenesense-aquarium-fish-output`**.

## 5. Deploy ke Streamlit Community Cloud

1. Push seluruh berkas proyek (termasuk `app.py`, `requirements.txt`, `packages.txt`, `model_info.json`, `training_config.json`, `core/`, dan `data/`) ke repositori GitHub pada branch `main`.
2. Buka [share.streamlit.io](https://share.streamlit.io/) → klik **Create app** → pilih repositori, branch `main`, dan **Main file path**: `app.py`.
3. Buka **Advanced settings**, pilih **Python version: 3.12**, lalu klik **Deploy**.
4. Jika `best_model.pt` ditambahkan kemudian ke repositori, klik **Manage app → ⋮ → Reboot app** agar checkpoint terbaru dimuat.
