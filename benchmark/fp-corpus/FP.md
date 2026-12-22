# False-positive corpus

The corpus in `benchmark/fp-corpus/` measures how often humanizer-lint flags prose that humans wrote. Every document is the README of a public GitHub repository, pinned to one commit in `benchmark/fp-corpus/manifest.json` together with its URL, license and retrieval date. Re-measuring is one command:

```sh
node scripts/fp-eval.mjs        # tables
node scripts/fp-eval.mjs --json # machine-readable rows
```

The script re-reads every file from the manifest, verifies the recorded word count, and analyzes it with the default configuration for its language. No network access is used at measurement time.

## Selection

- Repositories pushed before 2021-01-01 are searched first. Large language models did not write READMEs at scale before that date, so pre-2021 READMEs are the cleanest human evidence available without manual authorship review.
- Only permissive licenses are accepted (MIT, Apache-2.0, BSD-2/3-Clause, ISC, CC0-1.0, Unlicense, 0BSD, BSL-1.0), so the README can be redistributed with attribution in the manifest. Forks and repositories without a license are skipped.
- The README must have at least 150 words. Documents are truncated to the first 600 words so every repository contributes a comparable amount of text.
- The dominant language of the README is scored from the analyzer's own language stopwords; a document joins the `en` or `id` pool only when English or Indonesian is its dominant language with at least two matched stopwords.

This is a convenience sample from GitHub search, not a random sample of all human writing. The published rate is a property of this pinned corpus; it is not a population estimate.

## Results

Measured 2026-12-18 on 763 READMEs from 763 repositories (586 English, 177 Indonesian):

| Language | Documents | Flagged FAIL | FP rate | Score min | median | max |
|---|---:|---:|---:|---:|---:|---:|
| en | 586 | 191 | 32.6% | 32 | 100 | 100 |
| id | 177 | 28 | 15.8% | 45 | 100 | 100 |

Most frequent rules among the flagged documents:

| Rule | Documents | Findings |
|---|---:|---:|
| LOW_ENTROPY_REPETITION | 215 | 215 |
| MONOTONOUS_RHYTHM | 168 | 652 |
| MISSING_SENTENCE_RANGE | 140 | 140 |
| REPETITIVE_STARTERS | 126 | 188 |
| REPETITIVE_NGRAM | 116 | 344 |
| EN044 | 91 | 1864 |
| LOW_LEXICAL_DIVERSITY | 80 | 80 |
| REPEATED_SENTENCE_OPENING | 57 | 70 |
| DECORATIVE_HEADING | 41 | 41 |
| EN058 | 25 | 32 |

The same numbers live in `benchmark/calibration.json`, and `tests/calibration-test.mjs` re-measures them on every test run: a change in the corpus, the thresholds or the detection rate fails the suite instead of silently drifting.

## Threshold sweep

`benchmark/calibration.json` also stores the sweep (`sweep` rows), run with the default profile and one threshold varied at a time:

| compressionRatio | shortSentenceRatio | FP en | FP id | AI detected |
|---:|---:|---:|---:|---:|
| 0.52-0.68 | 0.15 (current) | 32.6% | 15.8% | 14/14 |
| 0.64 (current) | 0.10 | 30.6% | 13.6% | 14/14 |
| 0.64 (current) | 0.05 | 28.3% | 13.6% | 14/14 |

`compressionRatio` between 0.52 and 0.68 moved no PASS/FAIL verdict at all - it shifts scores but never across a gate. `shortSentenceRatio` is the live knob: lowering it from 0.15 to 0.05 removes about four points of false positives in English and two in Indonesian while the AI corpus stays fully detected. That is a recommendation only. Threshold changes are an owner decision: they are registered in the documentation and approved before the calibration PR is opened, and the regression gate must still tick.

## Adding a document

Put the README text in `en/` or `id/` (600 words max, as written by the author), then add one manifest entry with `repo`, `url`, `commit` (full 40-char SHA), `license`, `file`, `lang`, `wordCount`, `stars`, `pushedAt` and `retrievedDate`. `node scripts/fp-eval.mjs` picks it up and verifies the word count; `tests/calibration-test.mjs` fails until `benchmark/calibration.json` is re-measured, which is the intended reminder to update the published numbers with owner approval.

## Reading the per-rule table

The per-rule table drives calibration. A rule that appears in a large share of human documents is a candidate for a looser threshold; a rule that only fires on the AI corpus is doing its job. `EN044` (em-dash overuse) is the clearest example: it fires 1864 times across 91 human READMEs, far more than any other phrase rule, because technical writers use em dashes heavily. `LOW_ENTROPY_REPETITION`, `MONOTONOUS_RHYTHM` and `MISSING_SENTENCE_RANGE` flag more than a fifth of all human documents on their own.

