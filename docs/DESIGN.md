# VagaXcore Design & Identity Guide

This document defines the conceptual, visual, and editorial identity of **VagaXcore** (**Vaga Score + Vagas Core**), keeping contributions coherent across the CLI, Web UI, and documentation.

## 1. Conceptual Foundation

- **Name origin:** **VagaXcore** joins **Vaga Score** (transparent 0 to 100 Fit triage evaluating a job *for* the candidate) and **Vagas Core** (local-first job collection and pipeline core).
- **The central `X`:** unites three concrete ideas in one symbol:
  1. **Professional identity (Chromosome / DNA):** `candidate_profile.yml` captures a candidate's real skills and evidence without fabricating keywords; each posting carries its own requirements signature.
  2. **Transparent X-Ray (`Raio-X do Fit`):** opening a posting to inspect covered skills, gaps, work-model evidence, publication freshness, and the 4-dimension Fit breakdown without black-box scoring.
  3. **Intersection / pairing:** finding where real candidate evidence meets genuine open roles so human attention stays focused on signal over AI-era spam.
- **Metaphor restraint:** keep the Chromosome/DNA and X-Ray references abstract and geometric. Avoid literal medical, hospital, bone, or laboratory illustrations.

## 2. Brand Mark, Wordmark & ASCII Banner

- **Brand mark (MIT original SVG):** two waisted geometric strands converging toward a central teal match core on a rounded Deep Slate tile (`#0e151b`), defined identically in:
  - `src/vagaxcore/web/templates/_brand.html.j2` (`vagaxcore_mark` macro)
  - `src/vagaxcore/web/static/favicon.svg`
- **Minimum legibility:** the mark uses only 4 primitives so it remains sharp at `16px` (browser favicon), `28px` (navigation bar), and `96px+` (previews and docs).
- **Wordmark:** `Vaga` + `<span class="brand-x">X</span>` + `core` (singular, capital `X`, lowercase `core`), highlighting only the central `X` with `--accent`.
- **ASCII banner:** 8-row, 80-column ANSI Shadow `VAGAXCORE` block art with the central `X` extending one row above and below `VAGA` and `CORE`, centered via `<div align="center"><pre>...</pre></div>` in `README.md` / `README.en.md` and printed by `vxcore doctor`.

## 3. Color System

Calm, low-fatigue contrast designed for sustained reading during a job search:

| Role | Dark theme | Light theme | Purpose |
| --- | --- | --- | --- |
| Background | `#0e151b` | `#f6f8f9` | Primary canvas (Deep Slate / soft cool off-white) |
| Surface | `#141e27` | `#ffffff` | Cards, panels, modals, navbar |
| Primary accent | `#14b8a6` | `#0f766e` | Brand `X`, active tab underline, primary controls |
| Core highlight | `#2dd4bf` | `#2dd4bf` | Central match node inside the brand mark tile |
| High Fit / covered | Semantic green | Semantic green | Reserved strictly for high Fit scores and backed skills |
| Gaps / deadlines | Semantic amber | Semantic amber | Upcoming deadlines, `Banco de talentos`, and missing skills |

Rules:
- Respect OS preference on first load and persist explicit selection in `localStorage` under `vagaxcore-theme` (`src/vagaxcore/web/static/theme.js`).
- Keep UI chrome neutral so color carries real triage meaning rather than decoration.

## 4. Navigation Iconography

- Use crisp inline SVG stroke icons (`17px`, `stroke-width="1.75"`, `stroke-linecap="round"`, `stroke-linejoin="round"`) in `src/vagaxcore/web/templates/_nav.html.j2`.
- Avoid emojis in navigation tabs or primary controls so rendering stays consistent across Linux, macOS, and Windows.

## 5. Tone, Language & Ethics

- **UI language:** Brazilian Portuguese (`pt-BR`), direct, calm, and respectful of the energy required to search for a job.
- **Code & contributor docs:** English.
- **Typography hygiene:** avoid em-dashes (U+2014) in documentation, UI copy, and commits; prefer commas, colons, or parentheses.
- **Honest positioning:** always describe Fit (0 to 100) as *transparent local ATS-aware triage evaluating the job for the candidate*, never as a proprietary ATS simulator, pass guarantee, or punitive candidate score.
- **Ethical boundaries:** never introduce mass auto-apply bots, dishonest keyword stuffing, or logged-in cookie scrapers (`li_at`).
