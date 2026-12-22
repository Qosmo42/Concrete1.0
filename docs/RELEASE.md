# v1.0 release evidence and blockers

**Status: illustrative reference release, not an officially verified municipal service.** The original team's repository, ONNX model/calibration and real collected artefacts were not supplied to this implementation project. This record distinguishes reproducible checks from claims that cannot yet be made.

## Implemented and verified on 20 December 2026

- Scan with camera capture/upload, remembered city, visible loading, adaptive questions, result with source extracts, abstention with manual selection of all 12 classes, cross-city comparison, About / Limits and `?demo=1` with six original illustrations. Browser-tested: greasy pizza result; food-stained tub → question → clean paper answer; blurred photo → abstention → manual paper → question → clean paper; comparison and About were exercised. A camera on a physical phone has **not** been tested in this sandbox.
- Vite + React + TypeScript frontend and Express REST backend. Golden cases, edge cases and HTTP tests: **80 passing** (49 golden + 15 edge/validator + 16 HTTP). `tsc --noEmit` and the rules validator pass. `BIN_TRUTH_REQUIRE_VERIFIED=1` deliberately rejects the fictional rule files.
- Root multi-stage Dockerfile, Node 22, pnpm 10.18.0, lockfile install, non-root `node`, read-only compatible filesystem, healthcheck and `$PORT`. Production bundle does not import Vite/development plugins.
- Docker image **`bin-truth:v1.0` built successfully** from the working tree; size **92,015,536 bytes (approximately 88 MiB)**. Container started with `--read-only --tmpfs /tmp --security-opt no-new-privileges --network host`, on port 3100 in the sandbox. `docker exec ... whoami` returned `node`. Frontend `200`, `/api/health` and `/api/municipalities` successful, an unknown API route `404`, a valid demo JPEG classified, and a fake JPEG signature rejected with a readable error. The build log is `/tmp/bin-truth-docker-build.log` in this execution environment; it is not a GitHub Actions result.
- The sandbox host lacks Docker's `raw` iptables table, so image builds use `--network host` and `--bridge=none` daemon configuration here. This is a sandbox workaround, **not** an instruction required for Deployxa or Hugging Face. The normal `docker run -p 3000:3000 ...` contract remains in the README.

## Latency

The final measured API sample is **10 requests** (2026-12-20 10:17:43 UTC) of the illustrative SHA-256 demo classifier, not ONNX: classify median **3.25 ms**, maximum **9.43 ms**; classify + decide median **5.36 ms**, maximum **27.47 ms**. Earlier warm-up measurements before the final copy changes were higher; the final files are [LATENCY.md](LATENCY.md) and [LATENCY.json](LATENCY.json). These are local server timings, not phone end-to-end latency. The under-1.5-second guide target, cold start, image preparation, mobile network and the real model have not been demonstrated. No Lighthouse score, accuracy, ECE, voluntary-study completion or calibration result is claimed.

## Model / T / tau integration

The contract is `Classifier.classify(Buffer): Classification`, documented in [MODEL_INTEGRATION.md](MODEL_INTEGRATION.md). `/api/health`, `/api/classify` and `/api/decide` expose `temperature`, `tau`, `model_version`, simulation and calibration disclosure. The illustrative adapter returns **T = 1.0, tau = 0.62**, explicitly **not fitted**. Temperature scaling and confidence/coverage selection belong to B on held-out data; no real model artefact exists in this project to integrate.

The classifier abstains on arbitrary photographs and is identified by SHA-256 against six original demo images. The frontend labels example scores as illustrative. Fictional cities now mark **all** citations as illustrative, even if a quote happens to be rendered in English. This avoids presenting fictional wording as an official regulation.

## Clone-from-zero rehearsal

```bash
git clone /home/ubuntu/bintruth /tmp/bin-truth-clone-v1.0
cd /tmp/bin-truth-clone-v1.0
COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack enable
pnpm install --frozen-lockfile
pnpm validate:rules
pnpm check
pnpm test
pnpm build
PORT=3200 pnpm start
```

A local `file://` clone of the committed history was used because the team's public GitHub repository URL and credentials were not supplied. A **fresh** dependency install, build, HTTP checks and Docker rebuild are logged below. This is not evidence of a clone from the eventual public GitHub URL. The managed development remote is not the team's public repository.

**Rehearsal result: PASSED on 2026-12-20 at 10:22:46 UTC.** The full clone completed without a working-copy copy; fresh install, validator, typecheck, **80 tests**, production build and Node server on port 3200 passed. The server returned frontend `200`, valid health and municipalities, a real demo classification, a decision, and the expected readable rejection for a fake image. A Docker image was rebuilt from the clean Git checkout (`bin-truth:clean-clone`, **92,015,536 bytes**). Docker layer caching is best-effort; the fresh JavaScript dependency install is independent of the development `node_modules`. Full captured log: [clone-rehearsal.log](evidence/clone-rehearsal.txt). The tag `v1.0` is applied to the release commit after this rehearsal.

## Release blockers that cannot be silently completed here

| Required missing input / action | Owner | Consequence / what to do |
| --- | --- | --- |
| Frozen ONNX `model.onnx`, ordered `labels.json`, fitted `calibration.json` with T/tau | B | Replace illustrative adapter, rerun latency/accuracy/abstention/calibration; never hard-code study results |
| Official source-checked municipality YAML, quotes, URLs and translations | A / D | Replace `sample-a/b/c`, verify each page by two humans, set `verified:true` only then, rerun validator/tests |
| Real collection: 30 objects, 90 photos, 28 videos | C | Use [COLLECTION.md](COLLECTION.md) and manifest tool; no actual capture or count is claimed. Keep originals in the private team dataset |
| Deployxa account, CLI login, quota/billing approval, project creation | C / owner | Follow [DEPLOYMENT.md](DEPLOYMENT.md); deployment is **not executed** here. Provide a real deployed URL only after success |
| Public Hugging Face Space creation and credentials | C / owner | Plan B instructions and `HF_SPACE_README.md` supplied; **no Space was created or deployed** |
| Team GitHub repository URL, branch protection, Actions activation | C / owner | Commit the workflow; observe the actual first run. No green GitHub CI run is claimed |
| Public destination for images/videos, consent and license review | D | Use [ASSETS.md](ASSETS.md); demo illustrations must not be described as captured benchmark photographs |
| Live report-feedback destination | D | `FEEDBACK_URL` is empty; About copies a local note instead of pretending to submit it |
| GitHub release notes / upload of the zip if required | C / owner | Tag is local until a genuine repository is supplied. Devpost can use this evidence document and attached screenshots |

The Manus-managed public deployment is a separate serving route from Deployxa and Hugging Face. Its URL must come from a successful publish receipt; it must not be inferred from Preview or a tunnel. The permanent deployed URL is filled in the delivery note once available, not guessed in this source tree.
