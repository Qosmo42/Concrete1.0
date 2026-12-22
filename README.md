# CareGesture — AI-Powered Hand Gesture Communication Prototype (Phase 2)

CareGesture is an assistive communication internship prototype built for the **DevNest.code AI/ML Internship**. It detects 21 3D hand landmarks locally, trains custom classifiers with leakage-free grouped validation, and routes verified non-emergency patient requests to a caregiver dashboard.

> **Important Prototype Notice:** CareGesture is **not a medical device**, emergency alert system, or clinical decision-making system. Do not store real patient names, medical records, or identifiable camera footage.

---

## Architecture Diagrams

### 1. Training Pipeline
```mermaid
flowchart LR
  A[Consented Dataset] --> B[Gesture Labelling<br/>6 Classes + Metadata]
  B --> C[Landmark Extraction<br/>21 × 3 Array]
  C --> D[Feature Normalisation<br/>Wrist Origin · MCP-9 Scale<br/>Left-Hand Mirror · FS-A/B/C]
  D --> E[Grouped Train/Test Split<br/>Participant / Session + GroupKFold]
  E --> F[Model Training<br/>Dummy · KNN · RBF SVM · RF]
  F --> G[Model Comparison<br/>Macro-F1 Primary Metric]
  G --> H[Evaluation<br/>CM · FA · Missed · Latency · Size]
  H --> I[Saved Model Artifact<br/>JSON / Joblib]
```

### 2. Live Inference Pipeline
```mermaid
flowchart LR
  A[Webcam] --> B[Frame Capture<br/>In-Memory Only]
  B --> C[MediaPipe Hands<br/>Max 1 Hand]
  C --> D[21 Landmark Extraction<br/>No-Hand Check]
  D --> E[Shared Feature Processing<br/>FS-A / FS-B / FS-C]
  E --> F[Trained Classifier<br/>Class Probabilities]
  F --> G[Reliability Gate<br/>Threshold · Stability Window<br/>Release · Pending Dedupe · Cooldown]
  G --> H[Request Mapping<br/>Neutral Excluded]
  H --> I[Caregiver Dashboard<br/>Optional Offline Speech]
  I --> J[Acknowledgement<br/>Timestamp Recorded]
  J --> K[Local Persistence<br/>SQLite / Browser Storage]
```

---

## Technical Highlights (Phase 2 Upgrade)

- **Canonical Normalization**: Wrist landmark `0` translated to origin; Euclidean distance from wrist `0` to middle-finger MCP `9` used for scale; degenerate scales (`< 1e-6`) flagged; left-hand x-coordinates mirrored consistently.
- **Three Compared Feature Sets (identical across train & live)**:
  - **FS-A (63-D)**: Normalized `x, y, z`.
  - **FS-B (42-D)**: Normalized `x, y`.
  - **FS-C (77-D)**: FS-A + 5 fingertip-to-wrist distances + 4 inter-fingertip distances + 5 finger-flexion angles.
- **Leakage-Free ML Pipeline**: `DummyClassifier` majority baseline + **KNN**, **RBF Kernel SVM**, and **Random Forest**; `StandardScaler` fit strictly inside each training fold; participant-grouped splitting (with documented session-grouped fallback) + `GroupKFold`.
- **Reliability & Safety Gates**: Confidence rejection, ~1.0s + frame stability window, pending-request duplicate suppression, cooldown, **Neutral/No-Hand release rule**, simultaneous different-type requests allowed, and explicit `No Hand Detected` state.
- **Dataset Quality Audit**: Missing/invalid checks, duplicate vector detection, degenerate-scale flags, low-light flags, class imbalance ratio, participant/session readiness.
- **Offline Speech Isolation**: Speech/audio failures never interrupt request creation.

---

## Project Structure

- `src/` — Live interactive React + TypeScript + MediaPipe web app (all 8 pages, Recharts evaluation, CSV/JSON import & export, Request-Level Trial Logger, Accessibility & Reliability Test Matrix).
- `CareGesture_Python/` — Companion Python / Streamlit / OpenCV / MediaPipe / Scikit-learn / SQLite codebase:
  - `config.py`, `requirements.txt`, `app.py`
  - `modules/landmark_extraction.py` — Canonical normalization & FS-A/B/C extractors
  - `modules/model_training.py` — Dummy baseline, KNN, RBF SVM, Random Forest, GroupKFold, joblib save
  - `modules/evaluation.py` — Standalone CSV/JSON evaluation exporter
  - `modules/prediction.py` — `ReliabilityGate` (release rule, pending dedupe, cooldown, no-hand)
  - `modules/database_manager.py` — SQLite schema (`id, created_at, request_type, source, confidence, status, acknowledged_at, session_label`)
  - `modules/speech_output.py` — Optional offline `pyttsx3`
  - `tests/test_prediction.py`, `tests/test_database.py`
- `docs/` — Consent template, dataset schema & collection guide, evaluation report template, demo video guide.

---

## Running Locally on macOS / Linux (Python Companion)

```bash
cd CareGesture_Python
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Run automated tests
python3 -m unittest discover tests -v

# Train & evaluate (requires exported data/dataset.csv)
python3 -m modules.model_training
python3 -m modules.evaluation

# Launch Streamlit dashboard
streamlit run app.py
```

## Out of Scope / Future Improvements
- Sign-language recognition, dynamic motion gestures, two-handed gestures, cloud accounts, and clinical EHR integrations remain intentionally outside the core prototype scope.
