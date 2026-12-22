# Bin-Truth

**Snap a photo. Get the right bin for YOUR city's rules.**

[Live app](URL_TO_BE_SET_BY_HOST) · [Demo video](URL_TO_BE_SET_BY_TEAM) · [Technical architecture](docs/ARCHITECTURE.md) · [Latency](docs/LATENCY.md)

![Bin-Truth mobile scan screen](docs/img/scan.png)

**Hackathon release status: illustrative demo, not yet an officially verified municipal assistant.** The three Example Cities are fictional; their citations are illustrative wording. The six local demo images use explicit example classification scores, not a trained ONNX model. Every relevant screen and API response discloses this. Real model artefacts, verified city rules and genuine benchmark results are required before a final launch claim.

## Why

Sorting rules differ between municipalities. A generic “recyclable” label ignores those local differences. Bin-Truth returns a city-specific instruction, the relevant detail and a source extract you can check. When the evidence is insufficient, it pauses rather than guessing.

## How it works

```text
Photo → classify (or abstain) → local rule book → adaptive question → named bin + evidence
                                                     ↓
                                          Compare the same item across cities
```

The twelve frozen classes cover paper, cardboard, beverage cartons, glass, metal cans, plastic bottles, plastic containers, plastic films, food waste, batteries, textiles and non-recyclable waste. A rule is `item + optional when attributes → bin + instruction + citation`. Unknown attributes are omitted; known conflicting attributes eliminate impossible rules. The app asks only a detail that can change the answer in that city. A rule that is not covered returns `unknown_rule` instead of inventing an answer.

### Screens and demo mode

The English mobile-first interface includes **Scan, Loading, Question, Result, Abstain, Compare and About / Limits**. Camera capture uses the phone's native image picker (`capture="environment"`). A selected city is remembered in local storage only. No account is required.

Open `/?demo=1` or use the demo shelf toggle. The six images are original illustrations of a pizza box, beverage carton, plastic bottle, food-stained tub, battery and a deliberately blurred object. Each click uses that local image through the normal API flow. The blurred sample triggers abstention; manual correction lists all twelve classes.

The comparison view shows the same item in three fictional cities with different bin labels and source extracts. Change the relevant details to see questions versus complete answers. It is a rules demonstration, not evidence of real-city accuracy.

![Scan screen](docs/img/scan.png)

![Adaptive question](docs/img/question.png)

![Abstention with manual selection](docs/img/abstain.png)

## Run locally

Requirements: Node.js 22, pnpm 10.18.0, Git. No Python, database or Docker is required to run the Node app. Python 3.11+ is used only for the optional collection/latency scripts and original demo-image generator. **Six commands from a clean checkout:**

```bash
git clone [YOUR_PUBLIC_REPOSITORY_URL] bin-truth
cd bin-truth
COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack enable && pnpm install --frozen-lockfile
pnpm validate:rules && pnpm test
pnpm build
PORT=3000 pnpm start
```

Open <http://localhost:3000/>. To develop with hot reload instead, use `pnpm dev` and open <http://localhost:3000/>. For a phone on the same Wi-Fi, the dev server already binds all interfaces: use the machine's LAN IP and port 3000. API calls are same-origin, so there is no CORS toggle.

Optional quality checks:

```bash
pnpm check
pnpm exec vitest run server/api.test.ts server/rules-engine.test.ts
pnpm validate:rules
BIN_TRUTH_REQUIRE_VERIFIED=1 pnpm validate:rules # refuses fictional/unverified files
```

No `.env` is required for the core. See `.env.example` for the public feedback/repository links and optional exact CORS allow-list.

### Docker

```bash
docker build -t bin-truth:v1.0 .
docker run --rm -p 3000:3000 --read-only --tmpfs /tmp --security-opt no-new-privileges bin-truth:v1.0
```

`GET /api/health` is the public readiness route. The container uses Node 22, runs as `node`, honours `PORT` and serves both frontend and API. See [deployment and Plan B](docs/DEPLOYMENT.md).

The production container was built and smoke-tested locally; see [release evidence](docs/RELEASE.md) for the exact commands and the remaining blockers. It is not an officially verified municipal assistant yet.

## Add a city

1. Copy an existing `rules/municipalities/*.yaml`. Give it a stable slug, local/English names and a source document with a public URL.
2. Add every bin with a normalised `stream` (`paper`, `plastic`, `metal`, `glass`, `organic`, `residual`, `mixed`, `hazardous`, `textile`).
3. Add every one of the twelve classes, with explicit conditions. Cite document, page, original quote (at most 25 words) and `quote_en` when the original language is not English. Quote your translation, do not improvise.
4. Set `verified: true` only after a second person checks the municipal source page by page. Remove illustrative sources.
5. Run `pnpm validate:rules` and `BIN_TRUTH_REQUIRE_VERIFIED=1 pnpm validate:rules`.
6. Add human-reviewed golden cases to `rules/golden_cases.csv`, run `pnpm test`, review the rendered result and ship through a PR.

The one-hour addition target in the guide is a product goal, not a measured result here. The current fictional files must be replaced, not repurposed as official advice. More details: [rules guide](rules/README.md).

## Evaluation and measurements

Only facts measured for this build are reported. The latency table records API timings against the running local **illustrative** adapter; it excludes ONNX and is not a mobile end-to-end target. See [LATENCY.md](docs/LATENCY.md) and `docs/LATENCY.json`.

There is **no accuracy, ECE, risk–coverage, volunteer-study or bin-error reduction result** in this handoff. B and D must supply those artefacts and methods. Do not turn the demo scores into performance claims. Final public measurements must be run again after the real model is connected.

## Privacy, quality and security

Photos go to the server for the check and are held in memory; they are not written, logged or stored. The client may resize larger photos locally before upload. No analytics SDK is included and the saved platform analytics setting is disabled. Host/CDN access logs are outside application control. The server accepts only JPEG/PNG/WebP with a valid image signature, max 6 MB; rejects malformed requests with readable messages; defaults to same-origin CORS; rate-limits requests; and sets no-store on API responses. There is no account system or database.

Run the vulnerability scan in the repository and inspect deployed headers. The app does not expose a report-feedback endpoint: configure the team's public `FEEDBACK_URL` for a real report link. Until then, About lets you copy a feedback note and says it is not sent automatically.

## Tests, CI and clone-from-zero

CI runs the YAML validator, TypeScript check, 80 golden/edge/HTTP tests, Python script compilation, production build and Docker smoke test on every push to main and every PR. The current test count is 49 golden decisions plus 15 rule-engine edge/validation tests and 16 real HTTP tests. CI does not prove the fictional city rules are official.

The repeatable clean-clone rehearsal is documented and logged in [RELEASE.md](docs/RELEASE.md). A Git tag and CI green in the managed development repository are recorded there; the final owner's GitHub/Deployxa CI and release tags must be checked separately.

## Model integration — required before release

See [MODEL_INTEGRATION.md](docs/MODEL_INTEGRATION.md). The seam is `Classifier.classify(Buffer) -> Classification` in `server/classifier.ts`. It currently uses SHA-256 demo fingerprints; arbitrary photos abstain. B must supply the frozen ONNX model, ordered labels and a fitted `{temperature, tau, model_version}`. The guide's Python/ONNX implementation can be retained as the API service; this TypeScript reference must not silently substitute it for a real model.

## Collection — C's personal contribution

C's exact allocation is 30 objects, 90 photos and 28 training-extra videos. The private inventory/verification protocol is in [COLLECTION.md](docs/COLLECTION.md). The handoff contains the tracker generator, but **the real photos and videos were not supplied**, so they are not counted as collected. Nothing personal is added to the public repository.

## Limitations and next steps

Fictional city sources; illustrative classifier; no trained-model benchmark; no evidence from volunteers; one item per photo; no collection routes; native phone picker rather than continuous video; no offline classification. A real launch needs source-checked rules, frozen-model integration, honest evaluation, warm public hosting and phone-based latency tests. Future work: independently validated vision inference, real volunteer pilot, adding more municipalities and keeping the source-audit workflow.

## How we used AI

AI assisted implementation of the React/Tailwind screens, API scaffolding, tests and technical documentation drafts. The human team must review the code, verify municipality sources against official documents, supply genuine photographs/videos and interpret model results. Model calibration decisions and benchmark labels must not be delegated to the AI. Details: [AI_USAGE.md](docs/AI_USAGE.md).

## Credits and license

MIT-licensed code. Team dataset content, when supplied, is intended under CC BY 4.0. Original vector demo illustrations made for this project, not stock or generated photorealistic objects. Atkinson Hyperlegible from Google Fonts (SIL Open Font License), Lucide icons (ISC). The app's sources are fictional; no official municipal document is claimed. Asset record: [ASSETS.md](docs/ASSETS.md).
