# Archived: local models at temperature 0 (December 21–22, 2026)

These results were taken off the leaderboard. Every one was run with `temperature 0` and `seed 42` sent with each request, which was the grader's default at the time. A value in the request overrides the server, so each model ran greedily, whatever its server or model maker recommends.

All of them use question set v2 (`a962809a06fb41e4`), 92 questions in three tiers, with a token limit of 65,536 per answer. They are kept because they are a fair like-for-like comparison of greedy decoding, but they are not how these models are normally run.

The grader no longer sends a temperature or seed by default (commit `6190795`), so newer results use each server's own sampling settings. The leaderboard keeps the two kinds apart.

## Why temperature 0 understates some models

- Every model's maker recommends sampling: temperature 0.6 to 1.0, usually with top_p 0.95. None recommends greedy decoding.
- At temperature 0, a model that starts repeating itself always picks the same next token, so it can't get out of the loop. Loop-prone models ran out of tokens far more often (column "Hit token limit"), and each of those answers scored 0.
- So these scores partly measure "does this model loop when run greedily". That's a real weakness, but not the same as capability, and it doesn't affect every model equally, so the ranking may change at recommended settings.

## The results

| Result | Model | Score (avg of 3) | Hit token limit (of 276) | Recommended by its maker | Notes |
|---|---|---|---|---|---|
| `20261221-193225_nemochonk-ultra_default` | Mistral 5 nemochonk ultra, on strata | 94.6 | 3 | temp 1.0, top_p 1.0, min_p 0.005 (NemoChonk Nano; no Ultra listed) | Identical output in all 3 runs. C13 looped into "9999…" at 26,935 tokens in every run; not a server limit. |
| `20261221-104654_qwen4-35b-a3b_default` | qwen4-35b-a3b, davetha IQ4R, Radiance on Brilliance 0.4.1, default reasoning | 89.7 | 10 | thinking: temp 1.0, top_p 0.95, top_k 20 | B05 and B07 re-asked on Dec 22 on radiance 2.11.0 (originals on 2.6.0), possibly a different profile. The original IQ4R-vs-IQ5R question: every Brilliance profile matching its 200,000 context loads IQ4R. |
| `20261221-130700_muse-glimmer-1.5_default` | Muse Glimmer 1.5, keptn ktq v1 m500 tp1, on Brilliance | 89.5 | 25 | temp 1.0, top_p 0.95, top_k 64 | **Capped at 16,384 tokens** by its Brilliance profile (`max-tokens-cap: 16384`), not 65,536: all 25 limit hits stop at exactly 16,384. Understated even for temperature 0. Ran 8 requests at a time. |
| `20261221-174140_ornith-1.5-35b-a3b_default` | Ornith 1.5 35B A3B, keptn w4a8, on Brilliance | 76.7 | 45 | temp 0.6, top_p 0.95, top_k 20 (temp 1.0 for its benchmarks) | The server went down twice (HTTP 502) and the run was resumed; the time spent on failed requests was removed by hand (see `timing_note` in `meta.json`), so run 2's time reads a little low. Ran 8 at a time. |
| `20261221-144048_inkling2-mini_default` | Inkling 2 Mini, StillDeadcode iq4r-v4, on Brilliance | 76.0 | 62 | none published | Its model card warns that it "sometimes became stuck in long reasoning loops". Most limit hits were still reasoning, with no answer written. |
| `20261221-102043_qwen4-35b-a3b_none` | qwen4-35b-a3b, davetha IQ4R, reasoning off | 67.7 | 1 | thinking off: temp 0.7, top_p 0.8, top_k 20, presence_penalty 1.5 | B05 and B07 re-asked on Dec 22, as above. |
| `20261222-105122_0xref-Nemotron-…-IQ4_NL_default` | Nemotron Labs Cascade 3 30B A3B, 0xref IQ4_NL, llama.cpp (llama.app) | not graded | — | temp 1.0, top_p 0.95, top_k off ("prevents thinking loops") | **Incomplete**: stopped after 43 of 276 answers. Several easy questions looped to the full 65,536 tokens. An earlier attempt failed because 4 slots shared a 131,072-token context; this one used 262,144. |

Recommended settings come from each model's own page (Hugging Face model cards, Unsloth's guides, and for Nemotron 0xref's page), checked on December 22, 2026.

## Using them

Every command works on these folders as before, for example `python3 run.py grade archive/temp0/<folder>`. To include them in a comparison or leaderboard, use `--root archive/temp0`.
