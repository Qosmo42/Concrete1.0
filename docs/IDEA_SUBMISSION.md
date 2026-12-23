# DRISHTI – Idea Submission Document

**Event:** Road Safety Innovation Challenge and Hackathon 2027  
**Theme:** Theme 2 – Protecting Two-Wheeler Riders and Pedestrians  
**Project Name:** DRISHTI (*Dynamic Road Intelligence for Safety, Hazard Tracking and Intervention*)  
**Tagline:** *"Seeing Hidden Road Risks Before They Become Crashes."*  
**Team Members:** *[Insert actual team member names and roles — do not fabricate]*

---

## 1. Exact Road Safety Problem

In Indian mixed-traffic environments, a major hazard for pedestrians and two-wheeler riders occurs around **visual obstructions**—stopped buses, parked vehicles, roadside stalls, and median gaps. When a pedestrian steps out from behind an obstruction into the path of an approaching motorcycle or scooter, reaction time collapses.

## 2. Why Visible-Object Detection Alone Is Insufficient

Standard computer vision pipelines detect **only currently visible objects**. Until a pedestrian clears the edge of a bus or parked car, a frame-by-frame object detector sees zero pedestrians and produces zero warning.

## 3. DRISHTI's Proposed Solution & Novelty

DRISHTI reframes road-scene screening from *"Is a pedestrian visible right now?"* to *"Is there an explainable, occlusion-aware emergence conflict candidate developing right now?"*

It combines four integrated, transparent modules:

1. **NETRA** – Pretrained YOLO detection + ByteTrack multi-object tracking for `person`, `bicycle`, `motorcycle`, `car`, `bus`, and `truck`.
2. **HARP (Core Innovation)** – Hidden-Area Risk Prediction combining camera-specific obstruction/hidden/conflict zones, visible obstruction overlap detection, short-horizon approaching-vehicle motion proxies, explicit factor-based risk scoring, uncertainty notes, and an `INSUFFICIENT EVIDENCE` state when evidence is absent.
3. **Near-Miss AI** – Consumes tracked trajectories to flag intersecting paths, image-space closing proxies, and conflict-zone entry/exit Post-Encroachment Time (PET) proxies, plus a calibrated metric TTC helper.
4. **ROAD MEMORY** – SQLite historical intelligence storing deduplicated candidate events, human review statuses, zone-wise recurring patterns, time trends, and CSV exports.

## 4. Actual Working Prototype Status

The repository contains a complete 8-page Streamlit research prototype integrating NETRA, HARP, Near-Miss AI, and ROAD MEMORY with automated unit/synthetic test coverage. Real-world experimental metrics are **pending** human-annotated evaluation on held-out road video clips (see `docs/EVALUATION_TEMPLATE.md`).

## 5. Limitations & Responsible AI

- Cannot see through opaque vehicles or walls; never claims confirmed detection of a hidden pedestrian.
- Uncalibrated pixel distances are reported as image-space proxies, not real-world metres.
- Scores are transparent screening indices (0–1), not calibrated collision probabilities.
- Manual zone configuration is required per camera angle.
- Human-in-the-loop screening prototype only — not for real-time driver warnings or traffic control.

## 6. Deployment Feasibility & Future Roadmap

- **Current:** Offline/research screening on recorded CCTV, dashcam, or roadside smartphone clips on consumer CPU/GPU laptops.
- **Next Steps:** Camera homography calibration for metric TTC/speed, semi-automated obstruction-zone estimation from stationary vehicle tracks, held-out evaluation on permitted Indian mixed-traffic footage (e.g., IDD), and human-reviewed hotspot dashboards for urban safety planners.
