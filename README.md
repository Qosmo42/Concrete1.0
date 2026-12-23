# Ancient Script Analysis: Classification & Similarity

![Python](https://img.shields.io/badge/Python-3.12-blue)
![TensorFlow](https://img.shields.io/badge/TensorFlow-2.22-orange)
![scikit-learn](https://img.shields.io/badge/scikit--learn-1.10-green)
![Streamlit](https://img.shields.io/badge/Streamlit-Live_Demo-red)
![Gradio](https://img.shields.io/badge/Gradio-6.34-yellow)

**Live Public Demo:** [ancient-script-analysis-mut8aefxhbed5u3pyqnjmg.streamlit.app](https://ancient-script-analysis-mut8aefxhbed5u3pyqnjmg.streamlit.app/) *(runs free on Streamlit Community Cloud — works on phone & laptop!)*

A reproducible B.Tech IT Major Project (2026–2027, Dept. of Information Technology, College of Technology, GBPUAT Pantnagar) that classifies isolated character images across **Brahmi, Devanagari, and Tamil**, benchmarks a compact **CNN** against a classical **HOG + RBF SVM** on the **exact same train/val/test split**, analyzes **128-d visual similarity** (`t-SNE` & classical `MDS`), and includes **two interactive web demos** (`streamlit_app.py` for free Streamlit Community Cloud hosting + `app.py` for offline Gradio local demos).

---

## Live Features
- **Cloud Demo (`streamlit_app.py`):** 100% free deploy on [Streamlit Community Cloud](https://share.streamlit.io) — Upload Image, 3 one-click sample characters (`examples/`), `64×64` preprocessed preview, live **SVM / CNN / Ensemble** progress bars, and expandable benchmark plots!
- **Offline Local Demo (`app.py`):** Gradio `6.34` UI with **Upload Image** + **Draw Character** sketchpad — runs 100% offline with zero internet needed!

---

## Benchmark Results (Held-Out Test Set: 1,350 images)

Balanced dataset: **9,000** images (`3,000` per script, random seed `42`) from `80,151` raw valid images (`BrahmiGAN`, `Dataset_hindi_character`, and `HP Labs Tamil IWFHR-06`). Stratified split: `6,300` train / `1,350` val / `1,350` test (`450` per script).

| Model | Accuracy | Macro-F1 | Train Time | Predict Latency | Model Size |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **SVM (HOG + RBF)** | `99.78%` | `0.9978` | **`46.0 s`** | `3.07 ms/img` | `21.73 MB` |
| **CNN (Keras, 3-block)** | **`99.85%`** | **`0.9985`** | `431.8 s` | **`0.54 ms/img`** | **`13.75 MB`** |
| **Ensemble (`0.5` CNN + `0.5` SVM)** | **`99.85%`** | **`0.9985`** | — | `3.61 ms/img` | `35.49 MB` |

> **Key Takeaway:** Accuracy is effectively tied (only **1 image** separates CNN and SVM out of `1,350`). **SVM** wins on CPU training speed (~9× faster); **CNN** wins on inference speed (~5× faster), compact size (`13.75 MB`), and reusable `128-d` embeddings.

---

## Visual Results

| Preprocessed Samples (`64×64`) | CNN Confusion Matrix |
| :---: | :---: |
| ![Preprocessed Samples](results/samples.png) | ![CNN Confusion Matrix](results/confusion_cnn.png) |

| SVM Confusion Matrix | Visual Similarity Map (Classical MDS) |
| :---: | :---: |
| ![SVM Confusion Matrix](results/confusion_svm.png) | ![Similarity Map](results/similarity_map.png) |

**Cosine Distance Matrix (128-d CNN Centroids):**
- `Devanagari – Tamil`: **`0.351`** (visually closest, similarity `0.649`)
- `Brahmi – Tamil`: **`0.619`** (similarity `0.381`)
- `Brahmi – Devanagari`: **`0.839`** (visually farthest, similarity `0.161`)

> **Important Finding (`Pixels ≠ History`):** Historically, Brahmi is the ancestor of both Devanagari and Tamil, yet visual embeddings place Brahmi farthest. Discriminative CNNs separate classes rather than preserve evolutionary trees, and the `BrahmiGAN` dataset is synthetic.

---

## Preprocessing Pipeline (`src/common.py`)
To eliminate dataset shortcuts (background shading, polarity, and pen thickness), every image goes through 6 deterministic steps:
1. Grayscale conversion (RGBA composited onto white) + `[0, 1]` scaling.
2. Border-median polarity fix (auto-invert white-on-black glyphs).
3. Otsu thresholding + small-speck removal (`< 5 px`).
4. Tight bounding-box crop + `12%` square padding.
5. Lanczos resize to `64×64` + binary threshold (`> 0.2`).
6. Morphological skeletonization + `disk(1)` dilation for uniform stroke width.

---

## Project Structure
```text
├── streamlit_app.py           # Free Streamlit Community Cloud web app
├── .streamlit/config.toml     # Dark cyber-archaeology Streamlit theme
├── app.py                     # Gradio interactive local web demo (Upload + Draw)
├── src/
│   ├── common.py              # Preprocessing, constants & HOG (1,764 features)
│   ├── prepare_data.py        # Raw dataset balancing + stratified split -> data.npz
│   ├── train_svm.py           # HOG + RBF SVM (C=10, probability=True)
│   ├── train_cnn.py           # 3-block Keras CNN + 128-d embedding layer
│   ├── benchmark.py           # Fair test evaluation + confusion matrices
│   └── similarity.py          # 128-d centroid cosine distance + NumPy MDS
├── models/                    # Trained cnn_model.keras (13 MB) & svm_model.pkl (21 MB)
├── examples/                  # 3 sample test glyphs for Gradio demo
├── results/                   # Verified CSV, JSON timings & plots
├── Ancient_Script_Analysis_Presentation_2026-2027.pdf  # 29-slide project deck
├── requirements.txt           # Tested Python dependencies (Streamlit Cloud ready)
└── DEPLOY.md                  # Quick GitHub & Streamlit Cloud free deploy guide
```

---

## Run Locally
```bash
# 1. Create virtual environment & install dependencies
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# 2. Run the Streamlit cloud-style demo locally:
streamlit run streamlit_app.py

# Or run the offline Gradio web demo (with drawing canvas!):
python app.py
# Open http://127.0.0.1:7860
```

### Optional: Re-train From Scratch
Raw datasets are **not** stored in this repository. Place extracted images inside:
```text
data/
  Brahmi/       # BrahmiGAN (.jpg)
  Devanagari/   # Dataset_hindi_character (.jpg)
  Tamil/        # HP Labs Tamil IWFHR-06 (.tiff)
```
Then run:
```bash
python src/prepare_data.py     # creates balanced data.npz (seed 42)
python src/train_svm.py        # ~46 s on CPU
python src/train_cnn.py        # ~7 min on CPU (EarlyStopping, patience=4)
python src/benchmark.py        # writes results/results.csv & confusion matrices
python src/similarity.py       # writes results/similarity_map.png
```

---

## Honest Limitations & Future Scope
- **Current limitations:** Synthetic `BrahmiGAN` data, random image-level split (potential writer/burst overlap in Tamil/Devanagari), stroke width discarded during skeletonization, isolated single characters only.
- **Future scope:** Phonetic-based analysis (`src/phonetic.py`), undeciphered **Indus Valley Script** & real Ashokan Brahmi, writer/burst-wise splits, line/word segmentation, Grad-CAM explainability, and TFLite mobile deployment (`13.75 MB` CNN).

---

## Team & Guidance
- **Bhumika Papnai** (`60612`) • **Harshit Khatri** (`60619`) • **Bhaskar Dangwal** (`60611`) • **Sudhanshu Bisht** (`60641`)
- **Guide:** Dr. Shri Prakash Dwivedi, Dept. of Information Technology, College of Technology, **GBPUAT Pantnagar**

## References
- **Libraries:** TensorFlow `2.22.0`, scikit-learn `1.10.0`, scikit-image `0.26.0`, NumPy `2.5.5`, Pillow `13.0.0`, Matplotlib `3.11.2`, Gradio `6.34.0`, joblib `1.6.0`
- **Datasets:** BrahmiGAN, Devanagari Handwritten Character Dataset (`Dataset_hindi_character`), HP Labs Tamil (`IWFHR-06`)
- **Paper:** van der Maaten, L., & Hinton, G. (2008). *Visualizing Data using t-SNE*. JMLR, 9, 2579–2605.
