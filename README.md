# DRISHTI — Predictive Road Safety Intelligence

**Dynamic Road Intelligence for Safety, Hazard Tracking and Intervention**  
*Hackathon:* Road Safety Innovation Challenge and Hackathon 2027  
*Theme:* Theme 2 — Protecting Two-Wheeler Riders and Pedestrians  
*Tagline:* **"Seeing Hidden Road Risks Before They Become Crashes."**

---

## 1. Project Overview

Indian mixed-traffic roads expose pedestrians and two-wheeler riders to high-risk interactions around stopped buses, parked vehicles, roadside structures, and blind corners. Standard object detectors only identify **currently visible** road users; they cannot independently see a pedestrian occluded behind an opaque vehicle.

**DRISHTI** is a modular, explainable road-safety research prototype built to flag *candidate* hidden-area and near-miss risk situations earlier for human review.

> **Important Scientific Disclaimer:** DRISHTI is a research prototype — **not** a certified safety system. HARP cannot see through opaque objects, never confirms a hidden pedestrian without visual evidence, and does not produce calibrated collision probabilities. Do not deploy DRISHTI for operational traffic control or real-time driver warnings.

---

## 2. Four Core Modules

| Module | Source File(s) | Responsibility |
| :--- | :--- | :--- |
| **NETRA** — Computer Vision & Tracking | `modules/netra/detection.py` | Pretrained Ultralytics YOLO detection (`person`, `bicycle`, `motorcycle`, `car`, `bus`, `truck`), single-image inference (`detect_image`), ByteTrack tracking IDs, processing FPS, and annotated video/image export. |
| **HARP** — Hidden-Area Risk Prediction | `modules/harp/zone_manager.py`, `modules/harp/trajectory_analysis.py`, `modules/harp/risk_engine.py` | Camera-specific obstruction/hidden/conflict zones (with JSON save/load and real video-frame overlay), visible obstruction overlap, approaching-trajectory/ETA proxies, transparent factor-based scoring, explicit uncertainty, and `INSUFFICIENT EVIDENCE` state. |
| **Near-Miss AI** — Trajectory & Interaction Analysis | `modules/analytics/near_miss.py` | Multi-frame track histories, 2D path intersections, image-space proximity/closing-speed proxies, conflict-zone PET timestamp analysis, and a calibrated metric TTC/PET calculator. |
| **ROAD MEMORY** — Historical Risk Intelligence | `modules/analytics/road_memory.py`, `modules/analytics/event_manager.py` | SQLite storage (`risk_events` + `analysis_runs`) with automatic schema migration, frame-cooldown deduplication, per-class detection analytics, multi-filter search, human review workflow, trend/performance charts, CSV export, and confirmed reset. |

---

## 3. System Architecture

```mermaid
flowchart LR
    IN["Road Video / Image Input\n(Upload or Sample Dataset)"] --> NETRA["NETRA\nYOLO + ByteTrack"]
    NETRA --> HARP["HARP\nHidden-Area Risk Screening"]
    NETRA --> NM["Near-Miss AI\nTrajectory & PET / TTC"]
    HARP --> EM["Event Manager\nCooldown Deduplication"]
    NM --> EM
    EM --> RM["ROAD MEMORY\nSQLite Candidate Events"]
    RM --> UI["DRISHTI Dashboard\nReview, Analytics & Export"]
    NETRA -. "Annotated stream" .-> UI
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for sequence diagrams and module contracts.

---

## 4. Technology Stack

- **Language:** Python 3.11 or 3.12
- **Computer Vision:** Ultralytics YOLO (`yolo11n.pt` default pretrained weights), OpenCV, ByteTrack, Pillow
- **Data & Analytics:** NumPy, Pandas, SQLite
- **Visualization & UI:** Streamlit (dark-theme custom design system), Plotly
- **Testing:** Pytest

---

## 5. Project Folder Structure

```text
DRISHTI-Road-Safety-AI/
├── .streamlit/
│   └── config.toml                # Native Streamlit dark theme configuration
├── config/
│   ├── __init__.py
│   └── settings.py                # Centralized defaults, classes, thresholds & paths
├── dashboard/
│   ├── __init__.py
│   ├── theme.py                   # Reusable dark UI design system & Plotly theme
│   └── app.py                     # 8-page Streamlit intelligence dashboard
├── modules/
│   ├── netra/detection.py         # Video + single-image YOLO & ByteTrack inference
│   ├── harp/
│   │   ├── zone_manager.py        # Zones, JSON persistence, frame-overlay Plotly schematic
│   │   ├── trajectory_analysis.py # Short-horizon image-space motion & ETA proxies
│   │   └── risk_engine.py         # Explainable rule-based HARP risk engine
│   └── analytics/
│       ├── near_miss.py           # Trajectory intersections, PET/TTC, NearMissAnalyzer
│       ├── road_memory.py         # SQLite persistence, migration, filters & CSV export
│       └── event_manager.py       # Cooldown-based deduplication bridge
├── scripts/
│   ├── extract_sample_frames.py   # Video verification, frame extraction & NETRA tagging
│   └── prepare_sample_dataset.py  # Earlier sample dataset helper script
├── utils/
│   ├── logger.py                  # Console + file logger
│   ├── video_utils.py             # Video validation, metadata & codec fallback writer
│   └── dataset_utils.py           # Cwd-independent discovery, validation & upload helpers
├── tests/
│   ├── test_geometry.py
│   ├── test_risk_engine.py
│   ├── test_near_miss.py
│   ├── test_database.py
│   ├── test_pipeline_helpers.py
│   ├── test_dataset_utils.py
│   └── test_image_detection.py
├── data/
│   ├── annotations/
│   │   ├── ground_truth_template.csv
│   │   ├── zones/README.md
│   │   └── sample_events/sample_videos_metadata.json
│   ├── dataset_sources/SOURCES.md
│   ├── sample_videos/             # Local media only (gitignored except .gitkeep)
│   └── sample_images/             # Local/extracted images (gitignored except .gitkeep)
├── docs/                          # Submission, architecture, pitch deck, storyboard, evaluation
├── outputs/                       # Generated annotated media (gitignored except .gitkeep)
├── requirements.txt
├── .gitignore
└── README.md
```

---

## 6. Installation (Windows PowerShell)

Use **Python 3.11 or 3.12** for best compatibility with computer-vision packages:

```powershell
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

If `py -3.11` is unavailable, install Python 3.11/3.12 first and create `.venv` inside the project root. Do not install packages globally.

> **First Run Note:** Ultralytics may download `yolo11n.pt` on first inference if internet access is available. Model weights (`*.pt`) are intentionally ignored by `.gitignore`.

---

## 7. How to Run the Application

```powershell
streamlit run dashboard/app.py
```

### Eight Dashboard Pages

1. **Overview** — Hero workspace, direct CTAs, 8 real SQLite-backed KPI cards (`Videos`, `Objects`, `Candidates`, `Reviewed`, `Pedestrians`, `Motorcycles`, `Bus & Car`, `Avg FPS`), module health cards, real charts, and recent activity.
2. **Video Analysis** — 5-stage workflow stepper (`SELECT VIDEO → CONFIGURE → RUN NETRA → VIEW RESULTS → DOWNLOAD`), sample-video dropdown or upload, live annotated stream, FPS & `ms/frame` latency, Track IDs, side-by-side comparison, class chart, and downloadable annotated output video.
3. **Image Testing — NETRA** — Select a dataset image or upload JPG/JPEG/PNG/WEBP, view original vs. annotated output side by side, bounding-box table, class counts, inference time (ms), and annotated JPG download.
4. **Sample Dataset Gallery** — *Road Scene Intelligence Gallery*: dynamic summary cards, one-click **Extract Frames from Videos**, **Refresh Dataset**, **Upload Image**, **Search**, category tabs, full-size Inspector, manual category tagging, and **`Open in NETRA`** handoff.
5. **HARP Risk Analysis** — Interactive range sliders over an actual camera frame backdrop (last analyzed frame or sample video frame), tracked trajectory overlay, purple/amber/red zone legend, camera-specific JSON save/load, **Evidence Available vs. Missing** cards, uncertainty notes, and frame-by-frame risk timeline.
6. **Near-Miss Analysis** — Clear legend separating *Observed Detection*, *Candidate Interaction*, *Human-Reviewed Event*, and *Calibrated Metric*; trajectory map, interaction timeline, summary tables, and calibrated metric TTC/PET calculator.
7. **ROAD MEMORY** — Persistent platform analytics, processing FPS trend chart, filters (`Date`, `Video`, `Camera/Zone ID`, `Event Category`, `Review Status`), risk/category/trend charts, human review updater, CSV export, and confirmed DB reset.
8. **About & Methodology** — Problem/solution cards, four core modules, inline color-coded SVG technical architecture diagram, end-to-end workflow, tech stack, dataset attribution, and Responsible AI limitations.

---

## 8. Testing Videos & Images

### Populating Sample Frames from Local Videos

Place permitted MP4/AVI/MOV clips inside `data/sample_videos/` (gitignored), then either click **Extract Frames from Videos** inside the **Sample Dataset Gallery** page or run:

```powershell
python scripts/extract_sample_frames.py --frames-per-video 12 --verify-netra
```

This verifies each video with OpenCV (`data/dataset_sources/video_inventory.csv`), extracts real non-duplicate JPG frames (`data/sample_images/extracted_frames/`), tags visible detections without inventing obstruction/intersection labels, and updates `data/sample_images/image_metadata.json`.

### Running Automated Tests

Inside your activated `.venv`:

```powershell
pytest -v
```

Unit tests cover geometry, zone persistence, frame-overlay plotting, HARP risk edge cases & `INSUFFICIENT EVIDENCE`, Near-Miss TTC/PET/trajectory intersections, SQLite CRUD + legacy migration + per-class analytics, EventManager deduplication, dataset discovery/validation/upload/tagging, and NETRA single-image mocks. Do **not** cite synthetic unit tests as real-world detection accuracy.

---

## 9. Datasets & Model Attribution

No restricted datasets or private road footage are bundled or redistributed in this repository. See [data/dataset_sources/SOURCES.md](data/dataset_sources/SOURCES.md) and [docs/ATTRIBUTION_AND_LICENSING.md](docs/ATTRIBUTION_AND_LICENSING.md) for license terms and download links:

- **India Driving Dataset (IDD):** <https://idd.insaan.iiit.ac.in/>
- **BDD100K:** <https://bdd-data.berkeley.edu/>
- **Pretrained Object Detection:** Ultralytics YOLO (`yolo11n.pt` default) pretrained on MS COCO (Ultralytics license: AGPL-3.0 / Enterprise).

---

## 10. Limitations & Responsible AI

- **Opacity:** HARP cannot see through buses, trucks, or walls and never claims a hidden pedestrian is confirmed without visual evidence.
- **No Camera Calibration:** Pixel distances are not real-world metres; speeds, ETAs, and pseudo-TTC outputs are uncalibrated image-space proxies.
- **Manual Zone Tuning:** Default zone rectangles are illustrative templates and must be adjusted per camera viewpoint.
- **No Unvalidated Accuracy Claims:** Precision, recall, false alerts per video-hour, and warning lead time require held-out, human-annotated clips split by video/camera (see [docs/EVALUATION_TEMPLATE.md](docs/EVALUATION_TEMPLATE.md) and `data/annotations/ground_truth_template.csv`).
- **Privacy:** Blur visible faces and number plates before sharing clips or screenshots.

---

## 11. Team Responsibilities

| Role | Name | Focus |
| :--- | :--- | :--- |
| Member 1 — NETRA | *[Add Member Name]* | Detection model selection, ByteTrack tuning, annotated output quality, FPS profiling |
| Member 2 — HARP | *[Add Member Name]* | Camera zone configuration, rule weights, uncertainty & insufficient-evidence checks |
| Member 3 — Near-Miss AI & ROAD MEMORY | *[Add Member Name]* | Ground-truth annotation, event review, false-alert analysis, CSV evaluation |
| Member 4 — Dashboard, Integration & Docs | *[Add Member Name]* | Streamlit UI/UX, GitHub release hygiene, pitch deck, demo video, final submission |

---

## 12. Screenshots

*[Add genuine screenshots captured from your own local run of `streamlit run dashboard/app.py` before final submission — e.g., Overview, Video Analysis, HARP Risk Analysis, and Sample Dataset Gallery.]*

---

## 13. Submission Documentation

- [Idea Submission Document](docs/IDEA_SUBMISSION.md)
- [Technical Architecture Diagram](docs/ARCHITECTURE.md)
- [Pitch Deck Outline (10 Slides)](docs/PITCH_DECK.md)
- [Two-Minute Demo Storyboard](docs/DEMO_STORYBOARD.md)
- [Evaluation Report Template](docs/EVALUATION_TEMPLATE.md)
- [Dataset & Model Attribution](docs/ATTRIBUTION_AND_LICENSING.md)
