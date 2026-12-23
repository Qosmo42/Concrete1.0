# DRISHTI – Pitch Deck Content (10 Slides)

> **Instructions:** Copy each slide into PowerPoint/Google Slides/Canva. Replace bracketed placeholders with real team details and measured evaluation results from held-out clips. Do **not** fabricate numbers.

---

## Slide 1: Title

- **DRISHTI** – *Dynamic Road Intelligence for Safety, Hazard Tracking and Intervention*
- Tagline: **"Seeing Hidden Road Risks Before They Become Crashes."**
- Road Safety Innovation Challenge and Hackathon 2027 | Theme 2: Protecting Two-Wheeler Riders and Pedestrians
- Team: *[Insert Team Name & Member Names]*

## Slide 2: The Problem

- Indian mixed traffic exposes pedestrians and two-wheeler riders to sudden conflicts around **stopped buses, parked vehicles, and roadside obstructions**.
- When visibility is blocked, both riders and pedestrians have severely reduced reaction time.
- *[Insert official cited Indian road safety statistic with verified source URL/year]*

## Slide 3: Why Current AI Is Not Enough

- Standard object detectors only detect **visible** road users.
- An occluded pedestrian behind a bus is invisible until emergence begins.
- Frame-by-frame alerts without historical memory miss recurring high-risk zones.

## Slide 4: DRISHTI Solution Overview

- Modular, explainable road safety research prototype combining:
  - **NETRA:** Visible detection + ByteTrack tracking
  - **HARP:** Occlusion-aware candidate emergence risk
  - **Near-Miss AI:** Trajectory intersection & PET/TTC proxies
  - **ROAD MEMORY:** SQLite historical risk intelligence & human review

## Slide 5: Core Innovation – HARP

- Combines three camera-specific zones: **Obstruction**, **Hidden Candidate**, and **Conflict**.
- Checks visible obstruction overlap (bus/truck/car) + approaching two-wheeler trajectories.
- Produces **transparent factor-based scores**, confidence, uncertainty, and explicit `INSUFFICIENT EVIDENCE` states.
- **Honest scope:** Cannot see through opaque vehicles; never claims a hidden person is confirmed.

## Slide 6: Technical Architecture

- Embed diagram from `docs/ARCHITECTURE.md`.
- Stack: Python, OpenCV, Ultralytics YOLO (`yolo11n.pt`), ByteTrack, NumPy, Pandas, Plotly, Streamlit, SQLite, Pytest.

## Slide 7: Live Prototype Walkthrough

- 8-page Streamlit dashboard: Overview, Video Analysis, Image Testing — NETRA, Sample Dataset Gallery, HARP Risk Analysis, Near-Miss Analysis, ROAD MEMORY, About & Methodology.
- *[Insert real screenshots captured from your own run]*

## Slide 8: Evaluation Plan & Experimental Evidence

- Split test footage by **video/camera/location**, not adjacent frames.
- Metrics to report from held-out annotated clips:
  - Event precision / recall: *[Measured value or "Pending real-clip annotation"]*
  - False alerts per video-hour: *[Measured value]*
  - Warning lead time before annotated emergence: *[Measured value]*
  - Mean processing FPS: *[Measured value on stated hardware]*
- Note: Unit & synthetic integration tests verify software logic only.

## Slide 9: Limitations & Responsible AI

- Cannot see through opaque obstacles.
- Pixel distances are not real-world metres without calibration.
- Manual zone tuning required per camera viewpoint.
- Human-in-the-loop screening tool; privacy-aware (blur faces/plates); respects dataset & model licenses.

## Slide 10: Deployment Feasibility & Next Steps

- Runs on recorded roadside/dashcam clips using consumer hardware.
- Roadmap: ground-plane homography calibration, IDD-based validation, automated zone suggestions, and municipal hotspot review dashboards.
- Thank you! *[Contact / GitHub Repository URL]*
