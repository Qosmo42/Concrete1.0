# Bin-Truth architecture

## Runtime and data

One public origin serves a React/Vite/Tailwind mobile-first interface and an Express REST API. The managed live deployment uses Node 22, while the same root Dockerfile is portable to Deployxa and Hugging Face Docker Spaces. No database, authentication, cookies or photo storage are enabled. The TypeScript rules engine reads `rules/taxonomy.yaml` and `rules/municipalities/*.yaml` at startup and is exercised by the shared `rules/golden_cases.csv` fixtures. API contracts follow the supplied Ruolo C specification. Photos are held in an in-memory upload buffer, reduced to a SHA-256 signature for the illustrative demo classifier and discarded; they are never written or logged. A real ONNX model can replace the adapter without changing the API or UI.

## Classification honesty

The six local example images are original vector illustrations rasterised as JPEGs. Their published hashes map to explicit example predictions in `server/classifier.ts`. Other photos produce low-confidence predictions and abstain; they do not receive a fabricated object guess. The response reports `simulation: true`, `calibration: "illustrative, not fitted"`, `temperature: 1`, `tau: 0.62`, and `model_version: "illustrative-v1"`. T and tau are not presented as model results. The Python/ONNX integration and replacement checklist live in `docs/MODEL_INTEGRATION.md`.

## Routing

- `/`: Scan, loading, Question, Result, Abstain, and Compare within one local state machine.
- `/?demo=1`: same flow with six explicit local examples; can also be enabled in the UI.
- `/about`: About / Limits.
- `/api/health`, `/api/municipalities`, `/api/classify`, `/api/decide`, `/api/compare`.

## Design: Civic field notebook (user-selected)

**Movement:** Swiss civic information design meets a field notebook. The app should feel like a dependable guide found at a city recycling point, not a marketing landing page.

**Core principles:** Show proof beside each instruction; one primary action per screen; never encode meaning only in colour; make uncertainty more useful than false certainty.

**Colour philosophy:** Ivory paper `#F4F1E8`, deep ink `#183D31`, botanical green `#1F6F4A`, muted moss and warm ochre. Bin cards retain their semantic colours but always carry a name, symbol and stream label. Contrast is prioritised over decoration.

**Layout:** Narrow readable column with a strong left margin rail on desktop; mobile uses a full-width paper sheet, numbered sections, ruled dividers, and a bottom aligned camera action. Compare becomes a vertical stack of three evidence cards on phones.

**Signature elements:** A four-leaf wordmark; numbered section labels such as `01 / LOOK`; citation cards styled like source extracts. No decorative stock imagery or fake badges.

**Interaction:** Large 52px-plus targets, native camera capture where available, immediate selected-photo feedback, gently stepped progress messages, explicit correction choices, and clear focus outlines. Astensione is a calm pause, not an error.

**Animation:** Respect reduced motion. One restrained 180ms fade for result changes; no infinite spinner or looping hero animation. Progress text updates during the request.

**Typography:** Atkinson Hyperlegible from Google Fonts; wordmark and section numbers in strong weights, body 17–18px, headlines fluid 36–64px. All app copy in English.

**Brand essence:** Bin-Truth is the local rules companion for anyone standing in front of a bin, with evidence, clarity and restraint.

**Brand voice:** Calm, concrete and courteous. “Your city changes the answer.” “I'm not sure. Let's check that together.”

**Wordmark:** BIN/TRUTH uppercase, paired with a custom four-leaf geometric symbol. The brand green is `#1F6F4A`.

## Deliverability

Managed Preview and public hosting share the same Docker contract. The technical repository includes CI, reproducible local commands, an isolated clone rehearsal, latency script, Dockerfile, tag v1.0, and Hugging Face Space instructions. Real photographs, videos and officially verified municipality data cannot be manufactured: the handoff includes a strict collection protocol and manifest generator so the owning teammates can supply and verify those artefacts.
