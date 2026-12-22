# Bin-Truth product requirements

Complete the missing Ruolo C deliverables from the supplied 20 December 2026 guide.

- Mobile-first English UI: Scan, visible loading, adaptive Question, Result with bin instruction and source evidence, Abstain, Compare and About / Limits.
- Six local demo images activated with `?demo=1`, including an explicitly ambiguous photo that demonstrates abstention.
- Camera capture and image upload; city remembered locally; no accounts, cookies, analytics or stored photos.
- Twelve frozen classes; city rules and the taxonomy are YAML; adaptive questions depend only on known attributes; conflicting unknown attributes are resolved before asking; equal-bin alternatives require no question.
- REST contracts for health, municipalities, classification and decision / comparison. JPEG, PNG or WebP only, maximum 6 MB. Errors are readable and contain no stack traces.
- Example data must never be called officially verified. Until the team's ONNX artefacts and source-checked city files are supplied, classifier results must be explicitly labelled illustrative. T and tau must not be reported as measured model results.
- Root Dockerfile, public deployment, README, ARCHITECTURE, CI, tests, validator, golden cases, latency measurement, tag v1.0, Run locally, clone rehearsal and Hugging Face Plan B instructions.
- Personal photo / video collection cannot be completed without real-world artefacts. Provide a protocol, exact C allocation, manifest and verification tooling; do not invent photo or video counts.
