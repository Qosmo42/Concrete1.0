# DRISHTI – Evaluation Report Template

> **Integrity Rule:** Never fill this template with invented or estimated metrics. Leave cells as `TBD` until measured on real, manually reviewed, held-out road videos split by **video/camera/location** (not adjacent frames).

## 1. Test Environment

- Hardware (CPU / GPU / RAM): `TBD`
- Python Version: `TBD`
- Ultralytics Model Weights: `yolo11n.pt` (or specify)
- Confidence Threshold: `TBD`
- Tracking Enabled: `Yes / No (ByteTrack)`

## 2. Dataset Summary

| Clip Name | Source / Permission | Camera Zone ID | Duration (s) | Resolution | FPS | Scenario Type |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| `TBD` | User / IDD / BDD100K | `TBD` | `TBD` | `TBD` | `TBD` | Bus / Parked-car / Interaction |

## 3. Manual Ground-Truth Annotation Format

Use `data/annotations/ground_truth_template.csv`. Key fields:

- `video_name`, `camera_zone_id`, `event_id`
- `start_frame`: clip frame where approach begins
- `emergence_frame`: first frame where the pedestrian/road user becomes visible
- `alert_frame`: first frame where DRISHTI raised a qualifying candidate alert
- `event_category`: `HARP_OCCLUSION_CANDIDATE` | `NEAR_MISS_INTERACTION`
- `first_user_exit_s`, `second_user_arrival_s`: verified conflict-zone timestamps for PET
- `manual_distance_m`, `manual_closing_speed_mps`: fill **only** if calibrated/measured
- `ground_truth_label`: `TRUE_EMERGENCE_CONFLICT` | `NEAR_MISS_CONFIRMED` | `NO_EVENT` | `AMBIGUOUS`
- `reviewer_notes`: qualitative observations and lighting/weather context

## 4. Quantitative Metrics (Fill After Held-Out Evaluation)

| Metric | Formula / Definition | Result | Notes |
| :--- | :--- | :---: | :--- |
| Detection Precision / Recall (mAP) | Evaluated against GT boxes if labeled | `TBD` | Specify class subset |
| Tracking Continuity (ID switches) | Manual review or MOT tool if GT tracks exist | `TBD` | |
| HARP Event Precision | TP / (TP + FP) at clip/event level | `TBD` | |
| HARP Event Recall | TP / (TP + FN) at clip/event level | `TBD` | |
| False Alerts per Video-Hour | FP / total video hours analyzed | `TBD` | |
| Mean Warning Lead Time (s) | `(emergence_frame - alert_frame) / video_fps` | `TBD` | Positive = earlier than visibility |
| Processing FPS (Mean / Min) | Measured by NETRA during inference | `TBD` | Note hardware |

## 5. Failure Cases & Qualitative Analysis

- Heavy nighttime glare / low light: `TBD`
- Dense Indian mixed traffic occlusion / ID switches: `TBD`
- Camera shake or unadjusted manual zone rectangles: `TBD`
- Stationary motorcycle parked inside conflict zone triggering false alert: `TBD`
- Uncalibrated pixel-space proxy mismatch vs real-world distance: `TBD`
