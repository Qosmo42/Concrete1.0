# CNN Klasifikasi Jenis Sampah (UAS Komputasi Lunak)

Dataset: Garbage Classification, 12 kelas, 15.515 gambar (folder `garbage_classification/`
dari file `archive (1).zip`).

## 1. Persiapan
```bash
python -m venv venv
venv\Scripts\activate          # Windows   (Linux/Mac: source venv/bin/activate)
pip install -r requirements.txt
unzip archive.zip              # hasilnya folder garbage_classification/
```

## 2. Melatih model
```bash
# model utama: CNN kustom (dari nol)
python train_cnn.py --data_dir garbage_classification

# model pembanding: transfer learning MobileNetV2
python train_cnn.py --data_dir garbage_classification --model mobilenet

# uji cepat (100 gambar/kelas, 3 epoch)
python train_cnn.py --data_dir garbage_classification --max_per_class 100 --epochs 3
```
Keluaran di `output/<model>/`: `best_model.keras`, `class_names.json`, `metrics.json`,
`classification_report.txt`, `confusion_matrix*.png/.csv`, `kurva_training.png`,
`contoh_salah_prediksi.png`, `training_log.csv`.

## 3. Prediksi & demo
```bash
python predict.py --model output/custom/best_model.keras --classes output/custom/class_names.json --image foto.jpg
python app_demo.py --model output/custom/best_model.keras --classes output/custom/class_names.json
```
Web app buatan sendiri (Flask, unggah/drag-drop/kamera):
```bash
python web_app.py --model output/custom/best_model.keras --classes output/custom/class_names.json
```
Buka http://127.0.0.1:5000. API: `POST /predict` (field `image`) mengembalikan JSON.

Demo web cepat (Gradio) menampilkan jenis sampah, probabilitas, kategori pemilahan, dan tempat pembuangan.

## Parameter penting
| Argumen | Default | Keterangan |
|---|---|---|
| `--img_size` | 128 | Ukuran input (piksel) |
| `--batch_size` | 32 | |
| `--epochs` | 30 | Dihentikan lebih awal oleh EarlyStopping |
| `--lr` | 0.001 | Learning rate Adam |
| `--no_class_weight` | - | Matikan pembobotan kelas (untuk eksperimen pembanding) |

Split data: 70% latih, 15% validasi, 15% uji (stratified, seed 42).
