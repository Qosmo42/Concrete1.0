# API latency

Measured on **2026-12-20T10:17:43.101186+00:00** against `http://localhost:3000` (illustrative local Node API (not ONNX)).

These are server API timings from this measurement machine, **not mobile end-to-end timings** (camera capture, image preparation, network, UI rendering and cold start are excluded). A `< 1.5 s` phone target has not been established by this script alone.

| Measure | Median | Maximum |
| --- | ---: | ---: |
| Classify | 3.25 ms | 9.43 ms |
| Classify + decide | 5.36 ms | 27.47 ms |

**10 requests**; photo fingerprint `66c71c0b0544…`; sample city `sample-a`. The public build is illustrative, so this does **not** measure ONNX inference. Run the same script after the frozen ONNX adapter is connected.
