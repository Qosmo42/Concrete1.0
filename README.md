<div align="center">

<img src="assets/humanizer-lint-hero.jpg" alt="humanizer-lint by yanstd888" width="920">

# humanizer-lint

[![HOL Guard](https://img.shields.io/endpoint?url=https%3A%2F%2Fhol.org%2Fapi%2Fregistry%2Fbadges%2Fplugin%3Fslug%3Dyanstd888%252Fhumanizer-lint%26metric%3Drelease)](https://hol.org/registry/plugins/yanstd888%2Fhumanizer-lint?utm_source=hol_marketplace&utm_medium=plugins_badge&utm_campaign=plugins&utm_content=yanstd888%2Fhumanizer-lint&ref=plugin-author-311c519a)

<!-- yarkr:badges:start -->
[![Indexed on Yarkr](https://api.yarkr.com/functions/v1/api/api/v1/badges/repos/yanstd888/humanizer-lint/version.svg)](https://yarkr.com/arks/yanstd888/humanizer-lint)
<!-- yarkr:badges:end -->

### Edit stiff AI-shaped prose with a deterministic local prose and rhythm linter

A local, zero-dependency prose linter that flags stiff, AI-sounding writing (stock phrases, flat sentence rhythm, repeated wording) and tells you what to revise. A style checker, not an AI detector.

<img src="docs/demo/humanizer-lint.gif" alt="Terminal and browser demo: humanizer-lint flags stock phrases in a draft, then the revised version passes the check." width="600">

[![skills.sh](https://skills.sh/b/yanstd888/humanizer-lint)](https://www.skills.sh/yanstd888/humanizer-lint/humanizer-lint)
[![GitHub Release](https://img.shields.io/github/v/release/yanstd888/humanizer-lint?style=flat-square&logo=github)](https://github.com/yanstd888/humanizer-lint/releases)
[![npm](https://img.shields.io/npm/v/humanizer-lint)](https://www.npmjs.com/package/humanizer-lint)
[![CI](https://img.shields.io/github/actions/workflow/status/yanstd888/humanizer-lint/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/yanstd888/humanizer-lint/actions/workflows/ci.yml)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-126a4a?style=flat-square)](package.json)
[![Snyk: Warn](https://img.shields.io/badge/Snyk-Warn-yellow?style=flat-square)](https://www.skills.sh/yanstd888/humanizer-lint/humanizer-lint/security/snyk)
[![Socket: Pass](https://img.shields.io/badge/Socket-Pass-126a4a?style=flat-square)](https://www.skills.sh/yanstd888/humanizer-lint/humanizer-lint/security/socket)
[![Agent Trust Hub: Pass](https://img.shields.io/badge/Agent%20Trust%20Hub-Pass-126a4a?style=flat-square)](https://www.skills.sh/yanstd888/humanizer-lint/humanizer-lint/security/agent-trust-hub)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-humanizer-lint.yanstd.dev-126a4a?style=flat-square)](https://humanizer-lint.yanstd.dev/)
[![License](https://img.shields.io/github/license/yanstd888/humanizer-lint?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18.3-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![GitHub Stars](https://img.shields.io/github/stars/yanstd888/humanizer-lint?style=flat-square)](https://github.com/yanstd888/humanizer-lint/stargazers)
[![Powered by 100milionseek](https://100milionseek.top/badge.svg)](https://100milionseek.top/?ref=eoz5q4zs)

[What it does](#what-it-does) | [Try in your browser](#try-in-your-browser) | [Install](#install) | [Quick start](#quick-start) | [CLI reference](#cli-reference) | [Detectors](#detectors-and-violation-types) | [Agent skill](#use-as-an-agent-skill) | [FAQ](#frequently-asked-questions)

</div>

**Summary**

- Flags repetitive AI stock phrases, flat sentence rhythm, and rigid translation patterns in blog posts, SEO articles, copy, and technical documentation.
- Reports diagnostic CV, paragraph CV, adjacent rhythm delta, MATTR, n-gram repetition, and one-pass fix hints; these values are indicators, not mechanical style targets.
- Ships **8 language-specific lexical packs** (`en`, `id`, `es`, `ms`, `fr`, `de`, `pt`, `zh`) and Indonesian morphology checks. Experimental rhythm diagnostics (uncalibrated thresholds) use `Intl.Segmenter` for other languages.
- Supports local author voice profiling via `node <skill_dir>/scripts/fingerprint.mjs`. Analysis runs locally with zero network requests and no text uploads; see [Security properties](#security-properties) for the dated skills.sh audit status.

```sh
npx humanizer-lint --file draft.md --lang en
```

```sh
npx skills add yanstd888/humanizer-lint
```

**Bahasa Indonesia:** Linter prosa lokal tanpa dependency yang menandai tulisan kaku ala AI (frasa klise, ritme kalimat datar, kata berulang) dan menunjukkan bagian yang perlu direvisi. Pemeriksa gaya, bukan detektor AI.

**8-language summary:** EN · AI humanizer and prose linter for stiff writing and sentence rhythm. ID · humanizer bahasa Indonesia: perbaiki tulisan AI yang kaku dan audit ritme kalimat. ES · humanizador de texto IA y corrector de estilo y ritmo. MS · humanizer teks bahasa Melayu untuk semak dan baiki gaya ayat AI. FR · humaniseur de texte IA et analyseur stylométrique de prose. DE · KI-Schreibstil verbessern und KI-Floskeln entfernen. PT · humanizador de texto IA e corretor de ritmo e estilo. ZH · AI文章润色与人性化，消除AI写作腔并提升句式节奏。

## Verified benchmark

Run `npm run benchmark` to reproduce the 20 synthetic fixtures (16 multilingual and 4 domain checks) and exploratory source corpus on the local machine.

From a repository checkout, `npm run eval -- --json` runs a **public preliminary development seed**, not a complete benchmark: 54 historical human-source excerpts and fourteen assistant-authored AI examples. The English subset has 21/28 human FAIL and 7/7 AI FAIL; Indonesian has 22/26 human FAIL and 7/7 AI FAIL. The Wilson 95% intervals are 56.6%–87.3% and 64.6%–100% for English FPR and TPR, and 66.5%–93.8% and 64.6%–100% for Indonesian FPR and TPR. These non-random samples are not population estimates; there is no held-out test split. Separate private evaluations are not publicly reproducible, and their results are not included here.

`node scripts/fp-eval.mjs` measures the false-positive rate on a pinned corpus of 763 human-written GitHub READMEs (586 English, 177 Indonesian; permissive licenses, commits pinned in `benchmark/fp-corpus/manifest.json`). Current default thresholds flag 32.6% of English and 15.8% of Indonesian documents. The method, per-rule table and threshold sweep are in [`benchmark/fp-corpus/FP.md`](benchmark/fp-corpus/FP.md), the machine-readable summary in `benchmark/calibration.json`.

## Known limitations

Findings are editorial heuristics, not evidence of authorship. Some valid formal or technical prose may be flagged; review each finding in context. Statistical rhythm checks require eight sentences, and rhythm diagnostics outside the eight lexical packs are experimental. Compression uses a fixed deterministic JavaScript DEFLATE implementation; its ratios can differ substantially from earlier native-compression releases. The 0.64 repetition threshold is exploratory and sample-derived, not independently calibrated: the reference repetition case is 0.5605, and the two human demo samples meeting the 150-word gate score 0.7233 and 0.7485. The other six human demo samples are too short to exercise this gate. The midpoint rounded to 0.64 is not an estimate of population accuracy. The exploratory corpus is small, non-random, and not independently adjudicated, so its results do not estimate real-world accuracy. Agent discovery and end-to-end tool execution have not been fully verified: a Codex sandbox blocked file access and a Claude model request returned HTTP 404; see `evals/RESULTS.md` in the repository. The false-positive corpus is a convenience sample of GitHub READMEs, not a random sample of human writing; its method and limits are documented in `benchmark/fp-corpus/FP.md`.

## Try in your browser

Use the [official demo](https://humanizer-lint.yanstd.dev). Open a deterministic sample view directly:

| Language | AI Sample (FAIL) | Human Sample (PASS) |
|---|---|---|
| EN | [open](https://humanizer-lint.yanstd.dev/?lang=en&sample=ai-en) | [open](https://humanizer-lint.yanstd.dev/?lang=en&sample=human-en) |
| ID | [open](https://humanizer-lint.yanstd.dev/?lang=id&sample=ai-id) | [open](https://humanizer-lint.yanstd.dev/?lang=id&sample=human-id) |
| ES | [open](https://humanizer-lint.yanstd.dev/?lang=es&sample=ai-es) | [open](https://humanizer-lint.yanstd.dev/?lang=es&sample=human-es) |
| MS | [open](https://humanizer-lint.yanstd.dev/?lang=ms&sample=ai-ms) | [open](https://humanizer-lint.yanstd.dev/?lang=ms&sample=human-ms) |
| FR | [open](https://humanizer-lint.yanstd.dev/?lang=fr&sample=ai-fr) | [open](https://humanizer-lint.yanstd.dev/?lang=fr&sample=human-fr) |
| DE | [open](https://humanizer-lint.yanstd.dev/?lang=de&sample=ai-de) | [open](https://humanizer-lint.yanstd.dev/?lang=de&sample=human-de) |
| PT | [open](https://humanizer-lint.yanstd.dev/?lang=pt&sample=ai-pt) | [open](https://humanizer-lint.yanstd.dev/?lang=pt&sample=human-pt) |
| ZH | [open](https://humanizer-lint.yanstd.dev/?lang=zh&sample=ai-zh) | [open](https://humanizer-lint.yanstd.dev/?lang=zh&sample=human-zh) |

Use `?lang=en`, `?lang=id`, `?lang=es`, `?lang=ms`, `?lang=fr`, `?lang=de`, `?lang=pt`, or `?lang=zh` to set the playground chrome only for that visit; it does not overwrite a saved browser preference.

It works locally with zero runtime dependencies. Instead of rewriting text through another language model, it reports paragraph- and sentence-level violations with correction instructions. Use it to lint LLM-generated documentation, review robotic Markdown, check burstiness and lexical diversity, or add a prose gate to an agent or CI/CD workflow. The bundled rules flag phrases such as `delve` and `tapestry` without rewriting the source.

## Editorial search intents

Use this skills.sh humanizer as an AI writing style editor and anti-slop linter to identify passages to revise. It can help you remove LLM clichés and stock phrases or fix robotic AI writing tone. The CLI reports sentence length variation, coefficient of variation (CV), adjacent sentence rhythm delta, and moving-average type-token ratio (MATTR); author voice fingerprinting records local writing samples. Its selected domain checks include a copywriting and CTA linter and an AI code comment linter, not a complete accessibility or code audit.

The CLI can serve as a stylometric analyzer, sentence burstiness checker, and Markdown prose linter; its diagnostics still require editorial judgment.

The repository provides a Claude Code writing skill; users may also use it as a Cursor prose skill, Codex writing skill, Windsurf skill, or Gemini CLI skill, subject to their agent's local execution capabilities.

- **ID:** Untuk ubah tulisan AI jadi natural dan hilangkan kata klise AI, gunakan editor gaya bahasa dan ritme kalimat untuk audit artikel SEO dan dokumentasi teknis tanpa mengubah fakta.
- **MS:** Semak ritma ayat dan frasa klise untuk perbaiki gaya penulisan AI yang kaku.
- **ES:** Un editor de estilo y corrector de ritmo puede ayudar a quitar clichés de escritura IA.
- **FR:** Cet éditeur de prose et analyseur stylométrique aide à corriger le style robotique.
- **DE:** KI-Text humanisieren und dabei Satzrhythmus und Stil prüfen.
- **PT:** Um editor de estilo e corretor de ritmo textual ajuda a remover clichês de IA.
- **ZH:** 使用句式节奏与词汇多样性分析，检查文本风格，提升文章可读性。

## Language support

| Tier | Languages | Checks |
|---|---|---|
| Tier 1 — rule packs | `en`, `id`, `es`, `ms`, `fr`, `de`, `pt`, `zh` | Universal stylometric metrics plus lexical, definitional-opening, and structural-cliché packs; Indonesian keeps its morphology rules. |
| Tier 2 — universal | `universal` or another ISO 639-1 code such as `tr`, `ja`, or `ar` | Experimental rhythm diagnostics through native `Intl.Segmenter`; lexical and MATTR thresholds are uncalibrated. |

## Use cases & agent integration

Use this local AI text humanizer and prose linter for copywriting, blog posts, SEO articles, technical documentation, Markdown proofreading, academic prose, and natural translation polishing. Tier 1 packs flag configured anti-slop phrases in English, Indonesian, Spanish, Malay, French, German, Portuguese, and Mandarin; Tier 2 offers experimental, uncalibrated rhythm diagnostics for other languages.

For a closed-loop agent workflow, install the skill first, draft without changing facts, and run the local `node <skill_dir>/scripts/analyze.mjs --stdin --json` command before revising flagged prose. The installed analyzer needs no runtime dependency or network text upload. Editor-specific discovery and plugin behavior should be verified in the target agent; they are not guaranteed by the CLI.

## What it does

`humanizer-lint` analyzes prose after removing or neutralizing common non-prose Markdown structures. It then combines lexical rules, sentence-length statistics, structural checks, Indonesian morphology checks, and an optional voice profile into a score from 0 to 100.

The project includes:

- Eight reviewable lexical and structural rule packs for EN, ID, ES, MS, FR, DE, PT, and ZH.
- Sentence-length burstiness, adjacent rhythm delta, short/long sentence ratios, and adaptive MATTR. The long-sentence verdict gate is waived when every sentence has fewer than 18 words. This dev-selected cutoff was validated on a private corpus and cannot be reproduced publicly; it can still miss short-sentence AI text and is not calibrated on an independent holdout.
- Repetition checks based on paragraph symmetry, repeated sentence starters, and compression ratio.
- Indonesian nominalization, passive-voice, loanword, and translation-style opening checks.
- Optional voice profiles generated from one to five writing samples.
- Project configuration via `.humanizerrc.json` discovered upward from the current working directory.
- Human-readable terminal output, pure JSON, SARIF 2.1.0, and GitHub Actions workflow annotations.
- Standard exit codes for agents, scripts, and CI jobs.

It does not estimate perplexity, classify who wrote the text, or rewrite prose automatically. A positional directory is scanned recursively for `.md`, `.mdx`, and `.txt` files; hidden directories and `node_modules` are skipped.

## Terminal demo

Given this input in `draft.md`:

```text
In today's fast-paced world, teams delve into a robust landscape. Moreover, this pivotal approach fosters seamless collaboration across every project. In conclusion, the solution unlocks valuable insights for everyone.
```

`humanizer-lint --file draft.md --lang en` reports `FAIL`, **Score: 70**, and exits 1. Its three sentences skip the statistical rhythm gate; lexical checks still run. A passing analysis exits 0. Results vary by rules and profile.

## Static `SKILL.md` Humanizers vs. `humanizer-lint` (Closed-Loop CLI)

A static writing prompt can ask a model to vary prose, but it cannot verify the finished draft. `humanizer-lint` takes the smaller, deterministic approach: inspect the exact text after drafting, make only flagged revisions, then check again locally.

| Capability | Static `SKILL.md` humanizer prompt | `humanizer-lint` closed-loop CLI |
|---|---|---|
| Checks the completed draft | No | Yes, exact input is measured |
| Measures sentence rhythm | Prompt guidance only | CV, adjacent delta, short/long distribution |
| Measures vocabulary repetition | Prompt guidance only | Adaptive MATTR and repetition checks |
| Flags configured AI clichés | Model-dependent | Rule IDs and locations |
| Preserves source text | Depends on rewrite | Yes, analysis only |
| Runs offline after installation | Depends on agent/model | Yes |
| Supports eight lexical packs | Prompt-dependent | EN, ID, ES, MS, FR, DE, PT, ZH; other-language rhythm is experimental |
| Reviews selected 26-pattern tells | Model-dependent | Bounded heuristics; coverage is not exhaustive |
| Clusters weak signals | Prompt-dependent | Three visible weak findings in one paragraph affect score |
| Checks domain hygiene | Model-dependent | Selected copywriting, code-comment and UI checks |
| Produces JSON and exit codes | Usually no | Yes |
| Proves human authorship | No | No |

If you are looking for an AI writing detector linter, a ChatGPT tone remover CLI, or an open-source alternative to AI humanizers, note the boundary: this tool detects configured style signals and rhythm problems. It does not claim to determine whether a human or model wrote the text.

## Install

Three paths, pick one:

1. **Once, no install**: run it with `npx` on a single file or pipe.
2. **As an agent skill**: install it into a coding agent (Claude Code, Codex, Cursor, ...).
3. **In a repository**: wire it into CI with the GitHub action or into local commits with the pre-commit hook.

### 1. Once, no install

```sh
npx humanizer-lint --file tulisan.md --lang id
```

Or install the CLI globally:

```sh
npm install -g humanizer-lint
```

### 2. As an agent skill

The recommended installation for coding agents is through the skills CLI:

```sh
npx skills add yanstd888/humanizer-lint
```

The public listing, installation command, and install count are available on [skills.sh](https://skills.sh/yanstd888/humanizer-lint).

### 3. In a repository

GitHub Actions, using the composite action (see [CI and repository automation](#ci-and-repository-automation)):

```yaml
- uses: yanstd888/humanizer-lint@main
```

Pre-commit hook, once per clone:

```sh
git config core.hooksPath hooks
```

### Development (from source)

Clone the repository and use `npm link` only when developing the local source:

```sh
git clone https://github.com/yanstd888/humanizer-lint.git
cd humanizer-lint
npm test
npm link
humanizer-lint --help
humanizer-fingerprint --help
```

No dependency installation is required. `npm test` builds the demo pages before running the demo and consistency suites; to run those suites directly on a fresh clone, run `npm run build:pages` first, otherwise the build-dependent tests are skipped with a message naming that command instead of failing with ENOENT.

After changing `benchmark/corpus`, regenerate the evaluation baseline with `node scripts/eval.mjs --json > benchmark/eval-baseline.json`, then confirm it with `npm run eval -- --check`. The check compares the exact development inputs and metrics against that file, so it fails closed when the corpus or the baseline is stale.

<!-- yarkr:install:start -->
## Install with Yarkr

This repo is indexed on [Yarkr](https://yarkr.com/arks/yanstd888/humanizer-lint) as the ark [yanstd888/humanizer-lint](https://yarkr.com/arks/yanstd888/humanizer-lint), so its skills install into Claude Code, Codex, Cursor and other agent harnesses with one command.

### CLI

Install the whole ark, which Yarkr keeps equal to this repo:

```bash
npx yarkr-cli sync yanstd888/humanizer-lint
```

Or add individual skills:

```bash
npx yarkr-cli add skill:yanstd888/humanizer-lint/humanizer-lint
```

No Node.js? `curl -fsSL https://yarkr.com/install.sh | sh` (macOS, Linux) or `irm https://yarkr.com/install.ps1 | iex` (Windows PowerShell) installs `yarkr` as a standalone binary; then type `yarkr` in place of `npx yarkr-cli`.

### MCP

Connect your agent to the ark over MCP:

```bash
npx yarkr-cli mcp add yanstd888/humanizer-lint
```

Or point any MCP client at `https://api.yarkr.com/functions/v1/api/mcp/o/yanstd888/humanizer-lint`.
<!-- yarkr:install:end -->

## Quick start

```sh
humanizer-lint --file draft.md --lang auto       # Detect language
humanizer-lint --file draft.md --lang universal  # Experimental universal rhythm
humanizer-lint --file draft.md --lang es         # Explicit language
humanizer-lint --file draft.md --lang id --json  # Machine-readable report
cat draft.md | humanizer-lint --stdin --lang auto --json
humanizer-lint --file draft.md --lang en --profile profiles/custom-voice.json --json
```

Without `npm link`, replace `humanizer-lint` with `node scripts/analyze.mjs` and replace `humanizer-fingerprint` with `node scripts/fingerprint.mjs`.

## Contoh / Example

Both versions describe existing project features; the edit removes an unnecessary opening without adding facts. Run the English analyzer on each complete paragraph.

### Before — FAIL (95)

```text
It is important to note that it runs locally. Humanizer-lint checks prose for repetitive phrases, formulaic openings, and recurring wording, while returning a report that identifies each supported finding. Eight lexical packs ship. The browser playground keeps analysis on the client, and the Node.js command line reads text from either files or standard input. A separate command creates voice profiles. Its analyzer reports a score and status alongside diagnostic findings, while the statistical rhythm gate requires eight prose sentences before evaluating sentence variance. Source code lives on GitHub. Users can install the package from npm and obtain the agent skill from the GitHub repository, while relying on the local command-line analyzer to evaluate their text without sending it to a server.
```

### After — PASS (100)

```text
It runs locally. Humanizer-lint checks prose for repetitive phrases, formulaic openings, and recurring wording, while returning a report that identifies each supported finding. Eight lexical packs ship. The browser playground keeps analysis on the client, and the Node.js command line reads text from either files or standard input. A separate command creates voice profiles. Its analyzer reports a score and status alongside diagnostic findings, while the statistical rhythm gate requires eight prose sentences before evaluating sentence variance. Source code lives on GitHub. Users can install the package from npm and obtain the agent skill from the GitHub repository, while relying on the local command-line analyzer to evaluate their text without sending it to a server.
```

## Indonesian revision example

The facts below come from this project's [language support](#language-support) and local-analysis description above; the revision removes an unnecessary phrase without adding facts. Both samples are too short for the statistical rhythm gate.

<!-- BEGIN:generated:id-before -->
**Before — FAIL, score 95:**

> Tidak dapat dipungkiri bahwa humanizer-lint menyediakan delapan paket leksikal dan menjalankan analisis secara lokal.
<!-- END:generated:id-before -->

<!-- BEGIN:generated:id-after -->
**After — SKIP, score 100:**

> Humanizer-lint menyediakan delapan paket leksikal dan menjalankan analisis secara lokal.
<!-- END:generated:id-after -->

The first result is `FAIL` because of a lexical finding; the second is `SKIP`, not a full rhythm pass.

## Pattern mining

Run `npm run mine-patterns -- --ai-dir <dir> --human-dir <dir> --lang en` to compare document-frequency patterns (2–5 words) and exploratory rhythm distributions. Input directories must contain `.txt` or `.md` documents. Rhythm statistics require eight sentences per document; the reported human-corpus percentiles are exploratory, not validated thresholds. Candidates are not evidence of authorship and require review. By default the command only prints JSON; `--write` explicitly appends candidates to the corresponding local rule pack. New rules include observed Unicode variants, allow punctuation between tokens and allow Chinese tokens without spaces. This can broaden matches, and unobserved Unicode forms may still be missed. Newly mined Chinese rules use `Intl.Segmenter` word boundaries; results can vary with the runtime's ICU data, and this does not validate the meaning of a match. When a Chinese mined rule matches but `Intl.Segmenter` is unavailable, analysis returns an error rather than accepting an unverified boundary. Existing mined or legacy patterns are not rewritten when new variants appear. Review the resulting diff before using or publishing it.

## Programmatic API

```js
import { analyzeText, createFingerprinter, MIN_SENTENCES_FOR_RHYTHM } from 'humanizer-lint';

const report = analyzeText('Review this draft.', { language: 'en' });
const fingerprint = createFingerprinter({ language: 'en' });
// await fingerprint(['sample.txt']);
```

The analyzer runs synchronously with local rule packs. The fingerprinter reads one to five local files and optionally writes a profile when an output path is provided. `MIN_SENTENCES_FOR_RHYTHM` is the eight-sentence statistical rhythm threshold.

## CLI reference

### Analyzer

```text
humanizer-lint (--file <path> | --stdin | <files...>) [--lang auto|universal|<ISO-639-1>] [--profile <path>] [--domain auto|prose|copywriting|code|ui] [--no-domain-lint] [--allow <phrases>] [--min-score <0-100>] [--config <path>] [--no-config] [--format human|json|sarif|github] [--json] [--fix [--fix-write] | --loop [--fix-write]]
```

| Option | Required | Description |
|---|---:|---|
| `--file <path>` | One input required | Read one UTF-8 text or Markdown file. |
| `--stdin` | One input required | Read the complete document from standard input. |
| `--stdin-filename <name>` | No | Give stdin a filename for automatic domain routing; requires `--stdin`. |
| `--lang auto|universal|<ISO-639-1>` | No | Select auto-detection, a bundled Tier 1 pack, or universal stylometry. Default: `auto`. |
| `--profile <path>` | No | Load a JSON voice profile. |
| `--domain <mode>` | No | Choose `auto`, `prose`, `copywriting`, `code`, or `ui`. Without a filename, `auto` runs prose checks only; select a domain explicitly for stdin. With a filename, auto routes code comments by code extension, copy by non-code extension, and UI checks by markup extension. |
| `--no-domain-lint` | No | Disable domain checks; lexical and prose analysis still run. |
| `--no-ignore` | No | Run a strict audit without applying ignore directives or allowlists. |
| `--config <path>` | No | Read configuration from a specific JSON file instead of discovering `.humanizerrc.json`. |
| `--no-config` | No | Disable configuration discovery and run with defaults only. |
| `--allow <phrases>` | No | Comma-separated, case-insensitive exact matched phrases to exempt; profiles may also contain an `allowlist` array. |
| `--min-score <0-100>` | No | Exit 1 if any analyzed file scores below this value or has status `FAIL`. |
| `--format human|json|sarif|github` | No | Select output format (`human`, `json`, `sarif`, or `github`). Default: `human`. `--json` is an alias for `--format json`. |
| `--json` | No | Print JSON only. Without it, print the terminal report. |
| `--brief` | No | With `--json`, emit compact findings with complete matches, targets, and rhythm/final gate status. The size goal is ≤40% of full JSON in typical cases, not a hard cap; long matches can exceed it. Suppressed entries retain type, rule ID, location, offsets, directive, match and source scope; full JSON adds their severity, line/column and remediation fields, plus all four gate blocks. |
| `--delivery-gate` | No | Print the four-block delivery report. |
| `--fix` | No | Dry-run mechanical fixes: apply literal `suggestedReplacement` values only to `match` findings, print a JSON report of applied, skipped and remaining findings, and leave files untouched. |
| `--fix-write` | No | With `--fix` or `--loop`, write the result back to file inputs atomically, keeping the original line endings. Requires file input; `--stdin` is dry-run only. |
| `--loop` | No | Run analyze-fix-reanalyze in one process, at most three iterations, stopping at the best score. Writes only with `--fix-write`. |
| `--help` | No | Print command usage. |

Choose exactly one input mode: `--file`, `--stdin`, or one or more positional paths. Positional paths support `*`, `?`, and `**` glob patterns; quote patterns when the shell should not expand them. Multi-file JSON output is an array of `{file, result}` objects; single-file output remains a single result object. An unmatched pattern is an error.

Statistical rhythm gates are skipped below eight sentences regardless of word count; lexical and domain findings still run. Treat metrics as diagnostics rather than writing quotas. Preserve functional code, identifiers, commands, structured data, legal clauses, quotations, facts and numbers. If further edits would distort meaning or a required register, stop and explain the unresolved diagnostic.

An ignore directive on a line by itself suppresses the next nonblank line: `<!-- humanizer-ignore -->`, `// humanizer-ignore`, or `/* humanizer-ignore */`. A standalone `<!-- humanizer-ignore-file -->` suppresses the file only within its first 10 physical lines (including optional frontmatter). Directives inside fenced examples are not active. Simple prose can end in `<!-- humanizer-ignore -->`; a comment-only `//` line can end in `// humanizer-ignore` or `/* humanizer-ignore */`. These same-line forms are conservative heuristics, not a language parser; use standalone directives for complex syntax.

Offsets use JavaScript UTF-16 indices into the original input. `sourceScope: match` identifies a direct match; `sentence-range` and `document-excerpt` identify diagnostic context, not text to replace mechanically.

### Fix mode

`humanizer-lint --file draft.md --fix` prints a JSON plan of mechanical fixes and changes nothing; add `--fix-write` to apply them. Only findings with `sourceScope: match` and a literal `suggestedReplacement` are eligible: stale offsets, overlapping ranges, suppressed or allowlisted findings, quoted spans, inline code and fenced code are skipped with a reason. A match-scope finding without a literal replacement may instead use its `splitSuggestion`: the sentence is split at the suggested connective (never at a comma) under the same gates. Before writing, `preserve-check` must still find every number, date, URL, quote and code block; a mismatch aborts that file and names the suspect findings. `--loop` repeats the cycle in one process for at most three iterations and stops at the best score, and `--fix-write` requires a file input.

For JavaScript/TypeScript or MDX input containing backticks, ignore directives are disabled conservatively; `ignoreWarning` (JSON) or a CLI warning reports this. This avoids mistaking template contents for directives without adding a parser dependency.

### Voice fingerprint

```text
humanizer-fingerprint (--input <file-or-dir> | --dir <samples-dir>) (--output <profile.json> | --out <profile.json>) [--name <name>] [--lang id|en|auto]
```

| Option | Required | Description |
|---|---:|---|
| `--input <path>` / `--dir <path>` | Yes | Read one file or up to five `.md` and `.txt` files from one directory. |
| `--output <path>` / `--out <path>` | Yes | Write the generated profile atomically. |
| `--name <name>` | No | Set the profile name. Default: `custom-voice`. |
| `--lang id|en|auto` | No | Record the intended language. Default: `auto`. |
| `--help` | No | Print command usage. |

### Exit codes

| Code | Meaning |
|---:|---|
| `0` | `PASS`, or `SKIP` for text too short for statistical scoring. |
| `1` | Analysis completed and returned `FAIL`. |
| `2` | Invalid arguments, unreadable input, or malformed profile. |

## Detectors and violation types

The JSON rule catalogs contain stable IDs. Runtime statistical checks use named violation types.

| Violation type or rule range | Language | What it detects |
|---|---|---|
| `ID001`-`ID040`, `EN001`-`EN040` / `SLOP_PHRASE` | Indonesian and English | Configured clichés, generic transitions, inflated wording, and repeated LLM vocabulary such as `delve`, `tapestry`, `testament`, and their Indonesian equivalents. |
| `ID041`-`ID042` / `DEFINITIONAL_OPENING` | Indonesian | Formulaic paragraph openings and rigid definition templates. |
| `EN041` / `SHALLOW_PARTICIPLE_TAIL` | English | Participial tails; an experimental weak signal. |
| `EN042`-`EN043` / `STRUCTURAL_CLICHE` | English | Binary formulas. |
| `EN044` / `EM_DASH_OVERUSE` | English | Repeated dashes; a custom voice profile can exempt a rate at or below the author's baseline. |
| `MONOTONOUS_RHYTHM` | Both | Three adjacent sentences whose lengths differ by at most three words. |
| `LOW_BURSTINESS` | Both | Sentence-length coefficient of variation below the configured threshold. |
| `MISSING_SENTENCE_RANGE` | Both | Text with at least eight sentences that lacks enough short or long sentences. |
| `LOW_ADJACENT_DELTA` | Both | Consecutive sentence lengths that change too little. |
| `LOW_LEXICAL_DIVERSITY` | Both | Adaptive MATTR below the language threshold. |
| `LOW_ENTROPY_REPETITION` | Both | Low DEFLATE compression ratio in text of at least 150 words. |
| `SYMMETRIC_PARAGRAPHS` | Both | Three consecutive paragraphs with the same sentence count. |
| `REPETITIVE_STARTERS` | Both | A paragraph with at least three sentences beginning with the same token. |
| `EXCESSIVE_NOMINALIZATION` | Indonesian | Nominalization density above the configured threshold after whitelist filtering. |
| `PASSIVE_BLOATING` | Indonesian | Passive morphology density or consecutive translation-style subordinate openings. |
| `VOICE_PROFILE_DEVIATION` | Both | Custom-profile mean sentence length that differs from the target by more than 30 percent. |

Additional rhythm and repetition findings include `FLAT_PARAGRAPH_RHYTHM`, `UNIFORM_CLAUSE_STRUCTURE`, `REPETITIVE_NGRAM`, and `RHETORICAL_SLOP`. Rule packs cover EN, ID, ES, MS, FR, DE, PT, and ZH.

Selected English, Indonesian and Chinese rules also flag staged openings, stock closers, chatbot residue and unnamed authority. Selected weak signals, including `FORCED_TRIAD`, `EM_DASH_OVERUSE`, `PASSIVE_MISSING_SUBJECT`, decorative ATX headings, exact heading/opening repetition and consecutive single-line unordered bold-label items, are experimental: one or two in a paragraph are warnings with no penalty; three or more visible findings in the same paragraph affect the score. A list with no analyzable paragraph remains a warning. Mixed paired straight and curly double quotes within a paragraph are also flagged, without changing quoted wording; nested or multiline quotation styles are not covered. Delayed-decision detection is limited to selected explicit EN/ID openers after at least three sentences and 45 words in the opening paragraph; those thresholds are heuristics, not validated writing standards. Suppressed findings do not count toward a cluster. Dash frequency is assessed per paragraph and can respect a matching custom voice profile. These heuristics are not a complete 26-pattern implementation and require editorial judgment. Borrowed-authority checks recognize only selected same-sentence English and Indonesian attribution forms; they do not verify the source or recognize every citation style.

Domain checks can report `WEAK_CTA`, `HYPERBOLIC_CLAIM`, `TAUTOLOGICAL_CODE_COMMENT`, `DECORATIVE_COMMENT_BANNER`, `LAZY_AI_PLACEHOLDER`, `MISSING_ACCESSIBLE_NAME`, `MISSING_IMG_ALT`, `HEADING_ORDER_SKIP`, `AI_GRADIENT_CLICHE`, and `NON_RESPONSIVE_FIXED_WIDTH`. The four-block delivery gate groups rhythm, lexical/morphology, domain hygiene, and final verdict.

## Metrics and scoring

| Metric | Definition |
|---|---|
| `burstinessCV` | Population standard deviation divided by mean sentence length. |
| `adjacentDelta` | Mean absolute difference between neighboring sentence lengths. |
| `mattr` | Moving-average type-token ratio over an adaptive 10- to 50-token window. |
| `compressionRatio` | Raw DEFLATE byte length divided by original UTF-8 byte length. |
| `shortSentenceRatio` | Share of sentences containing six words or fewer. |
| `longSentenceRatio` | Share of sentences containing 26 words or more. |
| `voiceProfileDeviation` | Mean relative deviation from available profile targets. It is not an authorship probability. |

The score starts at 100 and applies these caps:

| Category | Maximum deduction |
|---|---:|
| Burstiness and sentence-range checks | 25 |
| Monotonous rhythm windows | 20 |
| Lexical and structural clichés | 30 |
| Indonesian morphology | 15 |
| Vocabulary, entropy, and custom-profile deviation combined | 10 |

A normal-length document passes only when the score is at least 80, no `SLOP_PHRASE` or `DEFINITIONAL_OPENING` remains, burstiness and adjacent-delta gates pass, and the sentence-range requirement passes when applicable.

Statistical rhythm gates require at least eight prose sentences, regardless of word count. Shorter inputs skip rhythm statistics while lexical and domain checks still run; errors can still yield `FAIL`.

## Markdown sanitization

Before tokenization, the analyzer removes frontmatter, fenced code, headings, tables and unfinished list fragments. It retains complete list prose, link text, blockquotes and paragraph boundaries; inline code and bare URLs become `TOKEN_ENTITY`. This is deterministic sanitization, not a full Markdown or MDX parser; arbitrary HTML blocks and MDX components do not receive special parsing.

Sentence statistics, including `shortSentenceRatio` (sentences of at most six words over all sentences), are computed only on that sanitized text: headings, table rows, fenced code and list items without five words and closing punctuation never reach the denominator, blockquote markers are stripped, each inline code span or bare URL counts as one `TOKEN_ENTITY` word, and abbreviation, decimal and ellipsis protection decides where sentences split. A hand count on the raw Markdown therefore differs from the linter on header-heavy or list-heavy documents; the analyzer's number is the one the delivery gates use.

## Voice profiles

Generate a profile from one to five samples:

```sh
humanizer-fingerprint --input writing-samples --output profiles/custom-voice.json --name editorial-voice --lang en
```

The profile records mean sentence length, standard deviation, burstiness, adjacent delta, MATTR, average paragraph sentence count, and punctuation rates. Supplying it with `--profile` adds `voiceProfileDeviation`; a mean sentence-length drift above 30 percent creates a five-point profile penalty inside the 10-point vocabulary and entropy cap.

## JSON output

`--json` writes a single JSON object to stdout. The stable top-level fields are:

<!-- BEGIN:generated:json-example -->
```json
{
  "status": "SKIP",
  "score": 100,
  "language": "universal",
  "rulePack": "universal",
  "violations": []
}
```
<!-- END:generated:json-example -->

This abbreviated output is generated from `A short sentence.`; the full result includes `schemaVersion`, `rhythmEvaluated`, `failedGates`, `metrics`, `targets`, `deliveryGate`, `suppressed`, `allowlistApplied`, and `ignoreWarnings`. `rhythmEvaluated` is false below eight sentences; `warning` explains when rhythm statistics are skipped. For FAIL, `failedGates` lists the gates responsible; it is empty otherwise. `rhythmEvaluated`, `failedGates`, and any `warning` are also retained in `--json --brief`. When applicable, `ignoreWarning` summarizes ignore-related warnings. Findings may include `sourceScope`, UTF-16 `charOffset: { start, end }`, and 1-based `line`, `column`, `endLine`, and `endColumn`; consult `schemas/report.schema.json` and check `schemaVersion` before consuming the report.

## Use as an agent skill

After installation, an agent can use the skill as a closed verification loop:

1. Draft or edit prose in a supported Tier 1 language or any Universal Stylometry language without changing supported facts.
2. Run the analyzer against the exact complete draft.
3. Read every violation and edit only the affected prose or named whole-document gate.
4. Re-run the analyzer, stopping after three iterations.
5. Return only a `PASS`, or an honestly labeled short-text `SKIP` with no unresolved lexical violations.

The skill is indexed on skills.sh; its security audit results are dated and bounded under [Security properties](#security-properties).

## Used by

The skills.sh badge links to anonymous skill installation activity; npm downloads and downstream package manifests reflect CLI distribution. GitHub's `Used by` count comes from its dependency graph.

## CI and repository automation

The included [CI workflow](.github/workflows/ci.yml) tests supported Node.js versions and package contents.

The repository ships an official composite action ([action.yml](action.yml)) that runs the analyzer on the checked-out pull request and annotates findings on the diff. It sets up Node.js, lints `path` (file, directory or glob; default the repository root), and forwards the analyzer exit code, so `min-score` and any `FAIL` status fail the check:

```yaml
- uses: actions/checkout@v4
- uses: yanstd888/humanizer-lint@main
  with:
    path: .
```

Optional inputs: `lang` (default `auto`) and `min-score` (0-100; empty keeps the default `FAIL` gate). The composite action always runs with `--no-config`, so a repository's `.humanizerrc.json` cannot weaken the CI gate; use `--profile` from a manual workflow when a profile is needed. For a manual workflow that also exports SARIF, see [CLI reference: GitHub Actions](references/cli.md#github-actions).

To lint prose before it is committed, opt in to the bundled pre-commit hook once per clone:

```sh
git config core.hooksPath hooks
```

The hook checks staged `.md`, `.mdx` and `.txt` files and blocks the commit on `FAIL`, on error-severity findings, or below `HUMANIZER_MIN_SCORE` (default off):

```sh
HUMANIZER_MIN_SCORE=90 git commit -m "docs: tighten wording"
```

## Security properties

Production scripts use only Node.js built-ins and have no runtime dependencies. The test suite rejects production use of `child_process`, `eval`, dynamic `Function` construction, and `fetch`. The fingerprint writer writes to a temporary file and renames it into place.

Text remains local unless the surrounding agent or workflow sends it elsewhere.

The skills.sh security audits (pages read 2026-11-04) report:

- Snyk: WARN, risk level medium, analyzed 2026-11-04. One finding, W011 third-party content exposure: the skill reviews user-authored drafts, which can carry indirect prompt injection. The page does not show which commit was analyzed.
- Socket: PASS, analyzed 2026-11-02, package `pkg:socket/skills-sh/yanstd888%2Fhumanizer-lint%2Fhumanizer-lint%2F@9517b10bd49b89ee795181cfa38c365a990da664`.
- Gen Agent Trust Hub: PASS, risk level safe, analyzed 2026-11-04, noting that the prompt-injection strings under `evals/` are test fixtures, not instructions.

The Snyk badge above and the demo's status label still read `Pass`. The project owner kept those labels unchanged, so they do not match this dated WARN result; treat the dated result as the current audit outcome.

Changes made after those analysis dates are not covered until the listings are re-audited. No audit result here is a safety guarantee.

## Frequently asked questions

**Is this tool an AI content detector?** No. A pass or failure does not prove authorship.

**Does it rewrite the prose it reviews?** No. It reports findings and suggested corrections without modifying the source.

**Can it help with robotic Markdown output?** It identifies configured phrases and style signals; a person or agent revises the affected prose and reruns the analyzer.

**Can I install the CLI from npm?** Yes: `npx humanizer-lint --file draft.md --lang auto`, or `npm install -g humanizer-lint`. Install the agent skill separately with `npx skills add yanstd888/humanizer-lint`.

**Which languages do the lexical packs support?** Lexical packs cover English, Indonesian, Spanish, Malay, French, German, Portuguese, and Mandarin. Other ISO 639-1 languages use experimental `Intl.Segmenter` rhythm diagnostics with uncalibrated thresholds, not an invented lexical pack.

**Does it send text to an API?** No. Production code makes no network calls; installers and Git require a network to download the repository.

**Why did a short document return SKIP?** Fewer than eight prose sentences skip statistical rhythm gates regardless of word count. Lexical and domain checks still run and may cause `FAIL`.

## Contributing

Contributions should remain deterministic and zero-dependency. Fork the repository, create a focused branch, add a regression test for non-trivial behavior, run `npm test` and `npm pack --dry-run`, and open a pull request explaining the user-visible effect. Releases and matching version tags are created after verification.

### Contributing a rule pack

A pack lives in `rules/<lang>-slop.json` and has three parts: `language`, `editorial` (language-specific hints such as rhetorical hooks, decision openers, replacements and split connectives) and `patterns`. Each pattern entry is one rule:

| Field | Meaning |
|---|---|
| `id` | Stable identifier in the `EN001`/`ID001` style; never reused. |
| `type` | Violation family, e.g. `SLOP_PHRASE`, `DEFINITIONAL_OPENING`, `BORROWED_AUTHORITY`. |
| `pattern` | JavaScript regular expression source, matched case-insensitively with Unicode; it runs per sentence, so `^` means sentence start. |
| `fixInstruction` | One sentence telling the writer what to do instead. |
| `weakAlone` | Optional. Marks a signal that should not fail a document by itself. |
| `scope`, `maxOccurrences`, `perWords` | Optional. Selection controls for structural rules (`paragraph-start`, `paragraph-frequency`). |
| `minedPhrase`, `source` | Optional provenance for rules written by `npm run mine-patterns -- --write`. |

`suggestedReplacement` is not stored on the rule: the analyzer looks the matched text up in `editorial.replacements` and otherwise falls back to the default hint for the violation type.

Add the fixture first: a short document at `evals/cases/pack-<lang>-<ID>.md` containing the phrase. `node tests/pack-fixtures-test.mjs` fails while the rule is missing and passes once it is added, which is the red-first proof for every rule. Keep additions to ten or twenty rules per PR: a small curated set that attacks real drafts is worth more than a hundred broad patterns, and no new rule may change a score on the existing corpus.

Rule counts per language (regenerated from the packs, never typed by hand):

<!-- BEGIN:generated:rules-table -->
| Pack | Rules |
|---|---:|
| de | 27 |
| en | 75 |
| es | 27 |
| fr | 27 |
| id | 74 |
| ms | 27 |
| pt | 27 |
| zh | 28 |
| **Total** | **312** |
<!-- END:generated:rules-table -->

Regenerate the table with `node scripts/docs-snapshot.mjs --write`; `npm test` fails when it is stale.

## Project layout

```text
.github/workflows/ci.yml       # CI
CHANGELOG.md, README.md, SKILL.md
benchmark/, demo/, evals/      # fixtures, playground, agent evaluations
index.mjs, index.d.ts          # API and types
meta/canonical.json, profiles/ # product position and voice profile
references/, schemas/          # guidance and report schema
rules/                         # eight lexical packs
scripts/{analyze,fingerprint,benchmark,docs-snapshot,mine-patterns}.mjs
scripts/core/, scripts/utils/  # analyzer, tokenization, metrics and domain checks
tests/corpus/, tests/fixtures/ # exploratory corpus and fixtures
```

## License

Licensed under the [MIT License](LICENSE).
