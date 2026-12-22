# AI usage

AI was used for an accelerated technical reference implementation and documentation drafts, not as a source of official municipal facts or model evidence. This handoff was generated without access to the team's original Python backend, ONNX artefacts or real collection material. Those must be supplied and reviewed by the team before release.

| Area | Tool | Purpose | Human verification required / completed |
| --- | --- | --- | --- |
| React/Tailwind interface and API scaffolding | Manus | Implement the guide's screen flow, mobile controls and API contracts | Human owner must run on their phone and review all copy, focus, contrast and failure states |
| Rules engine, validator, fixtures | Manus | TypeScript reference engine, golden tests and failure cases | Automated checks passed; **human source verification of real municipality YAML is not complete** because no verified sources were supplied |
| Six original demo images | Manus, deterministic Pillow script | Camera-independent illustrative demo | They are not real photographs or benchmark samples; human team must inspect and record the illustrative provenance |
| Documentation, Docker and CI | Manus | Reproducible release draft | Owner must rerun from a clean GitHub clone, inspect Docker logs and enable their own CI |
| Model/calibration | B, human decisions | Not delegated here | T, tau, labels, accuracy, ECE and model card remain B's responsibility; no fitted model was supplied |
| Photo/video collection | C, human capture | Not generated | 90 genuine photos and 28 genuine videos have not been supplied and are not claimed as complete |
| Municipality quotes and translations | D/A, human review | Placeholder illustrative wording only | Must be replaced from opened official documents; quote_en and original require human fidelity checks |

No real personal photo or user secret was supplied to this implementation. The public demo uses original illustrations and fictional municipalities. No benchmark labels, clinical/legal claims or real-person data were inferred. All source-specific assertions in the app must be removed or replaced before presenting it as an official municipal tool.
