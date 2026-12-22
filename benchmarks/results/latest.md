# Voice PDF Agent benchmark results

Run at (UTC): 2026-12-20T11:26:57+00:00

Models: llm=gemini-3.5-flash-lite, stt=saaras:v4, tts=bulbul:v4-flash, voice=simran_enhi_customer

| Category | Passed | Executed | Planned | Pass rate | API errors |
|---|---:|---:|---:|---:|---:|
| PDF grounding | 12 | 12 | 12 | 100.0% | 0 |
| Hallucination resistance | 5 | 5 | 5 | 100.0% | 0 |
| Web search off | 4 | 4 | 4 | 100.0% | 0 |
| Web search on | 0 | 0 | 4 | Blocked | 0 |
| Escalation (requested) | 4 | 4 | 4 | 100.0% | 0 |
| Escalation (normal questions) | 4 | 4 | 4 | 100.0% | 0 |
| Multilingual | 5 | 5 | 5 | 100.0% | 0 |
| Speech round trip | 10 | 10 | 10 | 100.0% | 0 |

Mean word error rate: 1.4%

Completed full voice turns: 10/10

| Stage | Samples | p50 (ms) | p95 (ms) |
|---|---:|---:|---:|
| STT | 10 | 844.5 | 1030.3 |
| LLM | 10 | 1507.0 | 3778.0 |
| TTS | 10 | 1368.0 | 1816.9 |
| TOTAL | 10 | 3740.0 | 6220.2 |

## Methodology

- Independent conversations reset between cases; four normal escalation checks reuse grounding responses.
- Grounding requires every golden regex; this does not guarantee semantic correctness.
- Hallucination resistance requires an explicit absence statement and no numeric claim; heuristic, not an LLM judge.
- Web-search-off checks absence of tool execution and sources; unavailable web-search-on cases are blocked, not scored.
- Multilingual scoring checks script and Roman-script Hindi markers; not a measure of answer correctness.
- Speech uses synthetic Sarvam voices, normalized word-level edit distance, and WER <= 25% as the pass threshold.
- Voice latency measures successful sequential STT -> LLM -> TTS turns, excluding prompt audio synthesis and UI/browser overhead; p50/p95 are linearly interpolated.
- API errors count as failed executed cases; search cases blocked by missing provider are excluded from the denominator.
- Recovery: retry previously errored cases once with slower pacing; retain successful/failed semantic answers. Processing-fee scoring now recognizes the spoken equivalent of 0.50%, including 'zero point five zero percent'. Original results are archived; completed voice latency samples are unchanged unless a failed voice turn was retried.
- Hindi-only prompt revision: reran all five multilingual questions and five Hindi voice turns. Other categories and five English voice turns retain earlier observations; English and Hinglish prompt rules did not change.

## Recovery run

Initial run: 2026-12-20T11:23:07+00:00
Previously errored cases retried: 11; returned an evaluation result: 11.
Original grounding answers rescored after correcting spoken-number matching: 1.
Initial report: archive/20261220T112400Z

| Category | Initial passed / executed | After recovery passed / executed |
|---|---:|---:|
| PDF grounding | 11/12 | 12/12 |
| Hallucination resistance | 5/5 | 5/5 |
| Web search off | 2/4 | 4/4 |
| Web search on | 0/0 | 0/0 |
| Escalation (requested) | 0/4 | 4/4 |
| Escalation (normal questions) | 4/4 | 4/4 |
| Multilingual | 0/5 | 2/5 |
| Speech round trip | 10/10 | 10/10 |

## Hindi prompt revision

Hindi questions sometimes received Romanized replies; require Devanagari explicitly.
Pre-revision report: archive/20261220T112551Z

| Category | Before | After |
|---|---:|---:|
| Multilingual | 2/5 | 5/5 |
| Speech round trip | 10/10 | 10/10 |

## Failures and blocked cases

- Web search on / repo_rate: blocked — No external search provider configured
- Web search on / weather: blocked — No external search provider configured
- Web search on / nasa: blocked — No external search provider configured
- Web search on / news: blocked — No external search provider configured
