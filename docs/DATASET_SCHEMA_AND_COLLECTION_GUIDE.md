# Dataset Schema & Collection Guide

## Canonical CSV Schema

Every row represents one consented hand-detected frame (no-hand frames are **never** recorded as `neutral`).

| Column | Type | Example | Notes |
| :--- | :--- | :--- | :--- |
| `id` | string | `cam_179768...` | Unique row identifier |
| `label` | enum | `water` | One of: `assistance`, `water`, `food`, `comfort`, `discomfort`, `neutral` |
| `participant_id` | string | `P01` | Pseudonymous participant code (no real names) |
| `session_id` | string | `S01` | Session code for session-grouped splits |
| `camera_angle` | enum | `front` | `front`, `left`, `right`, `elevated` |
| `lighting_condition` | enum | `normal` | `bright`, `normal`, `dim` |
| `distance` | enum | `medium` | `near`, `medium`, `far` |
| `hand_used` | enum | `right` | `right`, `left` (x-axis mirrored consistently on left) |
| `background_condition` | enum | `plain` | `plain`, `cluttered`, `varied` |
| `frame_index` | int | `12` | Frame counter inside capture sequence |
| `quality_flags` | string | `ok` | Semicolon-separated: `ok`, `low_light`, `degenerate_scale` |
| `timestamp` | ISO-8601 | `2026-12-19T...` | UTC timestamp |
| `origin` | enum | `webcam` | `webcam`, `csv`, or `demo_synthetic` |
| `lm_0_x` .. `lm_20_z` | float | `-0.142310` | 63 canonical FS-A normalized coordinates |

## Normalization Specification
1. Translate all 21 landmarks so wrist landmark `0` sits at `(0, 0, 0)`.
2. If `hand_used == 'left'`, multiply `x` coordinates by `-1` so left and right hands share canonical orientation.
3. Scale all coordinates by the Euclidean distance between wrist (`0`) and middle-finger MCP (`9`).
4. Flag degenerate scale (`< 1e-6`) and never divide by zero.

## Recommended Collection Protocol
- Minimum **2+ participants** (ideally 4–6) and **2 sessions per participant** for leakage-free `GroupKFold`.
- Record **20–40 frames per class per participant** across varied angles, distances, lighting, and both hands.
- `neutral` means a **visible resting hand** making no request — never record an empty frame as `neutral`.
