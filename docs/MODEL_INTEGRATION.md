# Model integration — release blocker

The present app is an **illustrative demo**. The classifier adapter in `server/classifier.ts` does not run ONNX. It maps SHA-256 fingerprints of the six public demo JPEGs to explicit example classes and scores, and abstains on unknown images. Do not turn `simulation: false` or present temperature and tau as measured results until the following artefacts and checks are complete.

## Required handoff from B

`ml/artifacts/model.onnx` is the frozen exported model, `ml/artifacts/labels.json` contains the ordered class IDs, and `ml/artifacts/calibration.json` contains at least:

```json
{"temperature": "FROM_B", "tau": "FROM_B", "model_version": "v1-2026-12-13"}
```

Actual numbers above are intentionally strings, not fabricated values. B must also provide `docs/EVAL.md`, accuracy with confidence intervals, ECE before/after and the risk–coverage curve. No photo, source or model weight is supplied in this handoff, so none can be evaluated here.

## Connect a real adapter

The UI and REST response shapes are already wired. Keep `/api/classify` returning `predictions` in descending order, `abstain`, `tau`, `temperature`, `model_version`, `simulation: false` and a real calibration description. Remove `suggested_attributes` unless it comes from an independently validated method. Do **not** treat the demo's hash metadata as trained visual inference.

One of these paths must replace the illustrative adapter:

1. **Preserve the supplied Python FastAPI/ONNX backend.** Use `preprocess.py`, temperature scaling, softmax and top-3 output as in the original guide. Its Node container must build the Vite frontend and proxy `/api/classify` to the Python service, or the deployment can serve the existing Python backend and compiled frontend. The `Rules` engine API contracts must remain identical. This repo does not include a claim that a Python backend was migrated; it is a clean TypeScript reference implementation.
2. **Use ONNX Runtime for Node.** Load the same model and preprocessing shape as B, apply logits / T, numerically stable softmax, top-k, and compare logits on the same 20 benchmark photos with B. Check NMS and image orientation settings. Use the same ordered labels.

For a CPU-bound ONNX service, consider setting the container RAM limit accordingly. The current managed free hosting is not a guarantee that the frozen model fits or meets the phone latency target. Do not connect it without measuring memory and p95/p99 latency.

## Acceptance checklist

- `/api/health` exposes the frozen model version and `simulation: false`, with real calibration metadata.
- `/api/classify` on three independently labelled photos returns plausible calibrated probabilities; the six original demo photographs still demonstrate the expected outcomes.
- Compare raw model scores with B's reference on 20 photos. Document discrepancies before changing τ.
- Test abstention on genuinely uncertain real photos, not only the generated blurred image. A blurred synthetic photo is an illustration, not an abstention evaluation.
- Measure warm and cold API latency with `scripts/measure_latency.py`; report median/max and phone end-to-end timings separately. Record hardware, photo, sample count and measurement date.
- Record photo memory limits and request concurrency. Do not enable an unbounded worker queue.
- Confirm no photo is written to disk or log, including model preprocessing exceptions.
- Keep frozen model artefacts out of the frontend download. They run on the server in this architecture.

## Test entry point

The existing classifier seam is `Classifier.classify(data: Buffer): Classification`. Its output is consumed by `server/api.ts`. No UI change is needed to swap it. Server tests assert simulation disclosure and demo outcomes; add real-model tests only when the artefacts are present. Those tests must skip with an explicit message if the artefact is missing, rather than silently substituting the demo.
