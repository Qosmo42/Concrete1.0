# Bin-Truth architecture

## Scope

Bin-Truth answers a local sorting question, not just a material label. One public origin serves the React/Vite/Tailwind interface and an Express REST API. There is no account system, database, photo archive or analytics SDK. A phone photo, a city slug and a small set of relevant attributes are the entire data input.

**Release status:** illustrative. The three fictional cities have source-shaped citations, not verified municipal regulations. The classifier matches six public demo-image hashes and abstains on unknown images. The response metadata says so. Neither the demo probability bar nor `tau = 0.62` is a fitted model result. Do not remove those disclosures until real artefacts and evidence exist.

## Components

| Component | Responsibility | Source |
| --- | --- | --- |
| Mobile UI | Scan, loading, question, result, abstention, manual correction, compare, Info | `client/src/pages/Home.tsx`, `client/src/components/CompareView.tsx`, `AboutView.tsx` |
| API and input policy | HTTP contracts, CORS, upload MIME, file signature, byte limit, rate limit | `server/api.ts` |
| Rules engine | Deterministic local decisions, adaptive questions, unknown rule handling | `server/rules-engine.ts` |
| Rule data | Frozen 12-class vocabulary, municipality YAML, source metadata | `rules/` |
| Illustrative adapter | Hash -> explicit demo prediction; unknown images abstain | `server/classifier.ts`, `server/demo-manifest.json` |
| UI metadata | Class names, icons, six local demo images | `client/src/lib/catalog.ts`, `client/public/demo/` |
| Production | Compiled Node server and static Vite output | `Dockerfile`, `dist/` |
| Quality | Golden and edge tests, real HTTP tests, YAML validator, CI | `server/*.test.ts`, `scripts/validate_rules.ts`, `.github/workflows/ci.yml` |

## Request flow

```text
Phone camera / upload
  -> client validation (JPEG, PNG, WebP; <=6 MB)
  -> in-memory reduction above 1.5 MB to max 1024 px
  -> POST /api/classify (multipart file)
  -> validate MIME and actual image signature
  -> illustrative SHA-256 adapter (no saved file)
  -> top-3 scores and abstention at tau
  -> if abstain: retake or manual class choice
  -> POST /api/decide {city, item, attributes}
  -> relevant local rules -> ok | need_info | unknown_rule
  -> question -> repeat decide until resolved
  -> named bin + English instruction + source extract
  -> GET /api/compare for the same item and attributes
```

Images are held in a request-scoped buffer and discarded. No upload writes to disk, no image is logged and no model-training ingestion is connected. Client city preference uses `localStorage` only when the visitor selects it. No cookies are set by the app. Development Vite instrumentation must not be confused with a production analytics service: `NODE_ENV=production` excludes that script from the built HTML. Platform/CDN infrastructure may retain their own access metadata; the app does not claim to eliminate host-level logs.

## Decision semantics

Rules for an item are evaluated in file order. A known attribute that contradicts a rule's `when` makes the rule impossible. A missing attribute is not a contradiction. If the first possible rule is missing attributes but every possible rule leads to the same bin, no question is necessary. Otherwise ask the first missing attribute of the first possible rule. If no rule is possible, return `unknown_rule` rather than inventing an answer.

The client understands the three attribute types: boolean `soiled` / `has_cap_or_lid`, and `glass_color` in `clear | green | brown | unknown`. Empty and unknown values are omitted from local evaluation; unknown names are ignored. API bodies reject unknown attribute names with 422, string booleans and malformed requests. Attribute values from the classifier are **example metadata** only, not visual certainty.

## REST contracts

All responses are JSON and use `Cache-Control: no-store`. CORS defaults to same-origin. `CORS_ORIGINS` is an exact comma-separated allow-list; it never defaults to `*`. Rate limiting is 120 requests per IP per minute. By default only loopback/private ingress addresses are trusted for proxy headers, so a public container gateway can forward the client IP without trusting arbitrary public peers. Override `TRUST_PROXY` only for a trusted ingress; `TRUST_PROXY=false` disables proxy trust. The limit is in-memory and per instance, not a distributed security boundary.

### `GET /api/health`

Returns `ok`, frozen/adapter model version, slugs, `simulation`, calibration disclosure, temperature, tau and `rules_verified`. Public repository and feedback URLs are configured with `REPOSITORY_URL` and `FEEDBACK_URL`, not secrets.

### `GET /api/municipalities`

Returns `{slug, name, language, country, verified, notice}` for every YAML file. Do not describe an illustrative municipality as official.

### `POST /api/classify`

Multipart field `file`: JPEG, PNG or WebP, at most 6 MB. Returns `predictions` (top 3), `abstain`, `tau`, `temperature`, `model_version`, `simulation`, `calibration` and additive `suggested_attributes`. `415` is an invalid format/signature; `413` is oversized. Arbitrary photographs are not classified in this build. The six demo examples use explicit illustrative scores.

### `POST /api/decide`

```json
{
  "municipality": "sample-a",
  "item": "cardboard",
  "attributes": {"soiled": true}
}
```

Returns `status: ok | need_info | unknown_rule`, `bin` (`id`, `stream`, local and English label, colour), `instruction_en`, `citation` and `ask`. Citation fields are `doc`, positive integer `page`, original `quote`, optional `quote_en`, source URL and illustrative flag. The UI presents English first and the original below when they differ; "translation by the team" and "official wording" must only be used with real verified sources. Unknown city returns 404; unknown item or malformed attributes return 422.

### `GET /api/compare?item=cardboard&soiled=true`

Returns one decision per municipality, including slug/name/verification metadata. Omit an unknown filter; invalid booleans and unknown attribute names return 422. The mobile UI shows three vertically stacked evidence cards.

## Deployment

The container listens on `$PORT` (default 3000), binds `0.0.0.0` and serves the API and compiled frontend. It runs as the unprivileged `node` user. The build copies explicit source directories, not `.env` or benchmark material. Dependencies are pinned and installed with the lockfile. `GET /api/health` is public and unauthenticated. Container filesystem data is ephemeral by design.

Managed hosting builds the current saved Git checkpoint, not arbitrary working-tree changes. The repository's portable Dockerfile follows the same contract for Deployxa or a Hugging Face Docker Space. No personal Deployxa account, Space or release URL is assumed by these files.

## Reproducibility and verification

`pnpm validate:rules`, `pnpm check`, `pnpm test` and `pnpm build` run on CI. Tests include 49 human-written golden fixtures, adaptive semantics, validation failures, actual HTTP responses and actual JPEG uploads. The collection generator is deliberately outside the photo-serving path and refuses to write personal data inside the public repository. Latency is measured by a separate script, not hard-coded.

See [README](../README.md), [MODEL_INTEGRATION](MODEL_INTEGRATION.md), [LATENCY](LATENCY.md), [COLLECTION](COLLECTION.md), [DEPLOYMENT](DEPLOYMENT.md), [RELEASE](RELEASE.md), [AI_USAGE](AI_USAGE.md) and [ASSETS](ASSETS.md).
