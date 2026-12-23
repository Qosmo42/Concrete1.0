# DRISHTI – Technical Architecture

## End-to-End System Flow

```mermaid
flowchart TD
    V["Uploaded Road Video (MP4/AVI/MOV/MKV/WEBM)"] --> VAL["Video Validation & Metadata (utils/video_utils.py)"]
    VAL --> NETRA["NETRA: YOLO Pretrained Detection + ByteTrack Tracking"]
    NETRA --> ANN["Annotated Video Export (outputs/)"]
    NETRA --> PKT["FramePacket (frame, detections, track_ids, FPS, timestamp)"]

    PKT --> HARP_Z["HARP Zone Manager (obstruction / hidden / conflict zones)"]
    PKT --> HARP_T["HARP Trajectory Analysis (image-space velocity & ETA proxy)"]
    HARP_Z --> HARP_E["HARP Risk Engine (explainable factors + uncertainty + insufficient evidence)"]
    HARP_T --> HARP_E

    PKT --> NM["Near-Miss AI (path intersections, closing proxy, zone PET)"]

    HARP_E --> EM["Event Manager (frame cooldown deduplication)"]
    NM --> EM
    EM --> RM["ROAD MEMORY (SQLite: risk_events + analysis_runs)"]

    HARP_E --> UI["Streamlit 8-Page Dashboard"]
    NM --> UI
    RM --> UI
    ANN --> UI
```

## Module Interface Contract

1. **NETRA → Downstream (`FramePacket` & `Detection`):**
   - `Detection(class_name, confidence, xyxy, track_id)`
   - `FramePacket(frame_index, timestamp_s, frame_bgr, detections, processing_fps, class_counts)`
2. **HARP (`RiskResult`):**
   - `level`: `INSUFFICIENT EVIDENCE` | `LOW CANDIDATE RISK` | `MODERATE CANDIDATE RISK` | `ELEVATED CANDIDATE RISK`
   - `score`: rule-based screening index in `[0.0, 1.0]`
   - `confidence`, `uncertainty`, `factors`, `reasons`, `evidence`, `obstruction_detected`, `approaching_tracks`, `sufficient_evidence`
3. **Near-Miss AI (`NearMissEvent`):**
   - Includes `frame_index`, `timestamp_s`, `track_ids`, `classes`, `separation_norm`, `closing_speed_norm_per_s`, `ttc_proxy_s`, `pet_s`, `trajectory_intersection`, `measurement_basis`, `explanation`, `review_status`.
4. **ROAD MEMORY (SQLite):**
   - `risk_events`: `id`, `timestamp_utc`, `video_name`, `camera_zone_id`, `frame_number`, `event_category`, `risk_score`, `risk_level`, `confidence`, `explanation`, `review_status`.
   - `analysis_runs`: `id`, `created_at_utc`, `video_name`, `camera_zone_id`, `frames_processed`, `total_detections`, `candidate_events`, `mean_fps`, `model_name`, `tracking_enabled`, `class_counts_json`, `mean_inference_ms`.

## Data-Flow Sequence (Per Frame)

```mermaid
sequenceDiagram
    participant U as User / Dashboard
    participant N as NETRA
    participant H as HARP
    participant M as Near-Miss AI
    participant E as Event Manager
    participant D as ROAD MEMORY (SQLite)

    U->>N: Start processing uploaded clip
    loop Each video frame (up to max_frames)
        N-->>U: FramePacket (annotated frame + detections + track IDs)
        U->>H: Update trajectory & evaluate configured zones
        H-->>U: RiskResult (factors, score, level, uncertainty)
        U->>E: record_harp_risk(RiskResult, frame_index)
        E->>D: Insert if qualifying & cooldown elapsed
        U->>M: update(detections, frame_index, timestamp_s)
        M-->>U: Candidate NearMissEvents (if any)
        U->>E: record_near_miss_events(events)
        E->>D: Insert deduplicated candidate interaction
    end
    U->>D: save_analysis_run(summary metrics)
```
