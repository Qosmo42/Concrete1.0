# DRISHTI – Dataset and Model Attribution & Licensing

## 1. Pretrained Models & Software Libraries

| Component | Source | License / Terms | Notes |
| :--- | :--- | :--- | :--- |
| **Ultralytics YOLO** (`yolo11n.pt` default) | <https://github.com/ultralytics/ultralytics> | AGPL-3.0 (or Ultralytics Enterprise License) | Pretrained on MS COCO (80 classes). DRISHTI filters to `person`, `bicycle`, `motorcycle`, `car`, `bus`, `truck`. No custom training from scratch. Verify AGPL-3.0 compliance before closed-source/commercial use. |
| **ByteTrack** (via Ultralytics tracker config) | <https://github.com/ifzhang/ByteTrack> | MIT License (Ultralytics integration follows AGPL-3.0) | Used optionally for multi-object tracking IDs across consecutive frames. |
| **MS COCO** (pretraining dataset reference) | <https://cocodataset.org/> | CC BY 4.0 (annotations); Flickr terms for images | Only pretrained model weights are used; COCO images are not redistributed here. |
| **OpenCV (`opencv-python-headless`)** | <https://opencv.org/> | Apache-2.0 | Video I/O, drawing overlays, frame conversion. |
| **Streamlit / Plotly / Pandas / NumPy / Pillow / Pytest** | Standard PyPI packages | Apache-2.0 / MIT / BSD licenses | Dashboard, visualization, analytics, testing. |

## 2. Recommended Public Road-Scene Datasets (Not Bundled)

| Dataset | Official URL | Usage Rules |
| :--- | :--- | :--- |
| **India Driving Dataset (IDD)** | <https://idd.insaan.iiit.ac.in/> | Academic/research registration & license required. Do **not** commit or redistribute downloaded dataset files in this repository. |
| **BDD100K** | <https://bdd-data.berkeley.edu/> | Subject to Berkeley DeepDrive dataset license terms. Do **not** commit or redistribute downloaded dataset files. |

## 3. Privacy & Data Handling

- Keep all private, unblurred, or restricted footage inside `data/private/` or `data/sample_videos/` (both ignored by `.gitignore`).
- Blur faces and vehicle number plates before sharing screenshots, demo clips, or public datasets.
- Never commit API keys, secrets, `.pt` weights, or SQLite databases containing private video metadata.
