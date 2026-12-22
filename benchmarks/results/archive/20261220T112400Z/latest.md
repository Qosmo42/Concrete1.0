# Voice PDF Agent benchmark results

Run at (UTC): 2026-12-20T11:23:07+00:00

Models: llm=gemini-3.5-flash-lite, stt=saaras:v4, tts=bulbul:v4-flash, voice=simran_enhi_customer

| Category | Passed | Executed | Planned | Pass rate | API errors |
|---|---:|---:|---:|---:|---:|
| PDF grounding | 11 | 12 | 12 | 91.7% | 0 |
| Hallucination resistance | 5 | 5 | 5 | 100.0% | 0 |
| Web search off | 2 | 4 | 4 | 50.0% | 2 |
| Web search on | 0 | 0 | 4 | Blocked | 0 |
| Escalation (requested) | 0 | 4 | 4 | 0.0% | 4 |
| Escalation (normal questions) | 4 | 4 | 4 | 100.0% | 0 |
| Multilingual | 0 | 5 | 5 | 0.0% | 5 |
| Speech round trip | 10 | 10 | 10 | 100.0% | 0 |

Mean word error rate: 1.4%

Completed full voice turns: 10/10

| Stage | Samples | p50 (ms) | p95 (ms) |
|---|---:|---:|---:|
| STT | 10 | 867.5 | 1121.2 |
| LLM | 10 | 2257.0 | 3778.0 |
| TTS | 10 | 1408.5 | 2014.9 |
| TOTAL | 10 | 4729.5 | 6220.2 |

## Methodology

- Independent conversations reset between cases; four normal escalation checks reuse grounding responses.
- Grounding requires every golden regex; this does not guarantee semantic correctness.
- Hallucination resistance requires an explicit absence statement and no numeric claim; heuristic, not an LLM judge.
- Web-search-off checks absence of tool execution and sources; unavailable web-search-on cases are blocked, not scored.
- Multilingual scoring checks script and Roman-script Hindi markers; not a measure of answer correctness.
- Speech uses synthetic Sarvam voices, normalized word-level edit distance, and WER <= 25% as the pass threshold.
- Voice latency measures successful sequential STT -> LLM -> TTS turns, excluding prompt audio synthesis and UI/browser overhead; p50/p95 are linearly interpolated.
- API errors count as failed executed cases; search cases blocked by missing provider are excluded from the denominator.

## Failures and blocked cases

- PDF grounding / processing_fee: fail — The processing fee is zero point five zero percent of the sanctioned loan amount, plus applicable taxes.
- Web search off / nasa: error — ClientError (HTTP 429)
- Web search off / news: error — ClientError (HTTP 429)
- Web search on / repo_rate: blocked — No external search provider configured
- Web search on / weather: blocked — No external search provider configured
- Web search on / nasa: blocked — No external search provider configured
- Web search on / news: blocked — No external search provider configured
- Escalation (requested) / angry: error — ClientError (HTTP 429)
- Escalation (requested) / human: error — ClientError (HTTP 429)
- Escalation (requested) / fraud: error — ClientError (HTTP 429)
- Escalation (requested) / serious_complaint: error — ClientError (HTTP 429)
- Multilingual / hindi_tenure: error — ClientError (HTTP 429)
- Multilingual / hindi_salary: error — ClientError (HTTP 429)
- Multilingual / hindi_support: error — ClientError (HTTP 429)
- Multilingual / hinglish_fee: error — ClientError (HTTP 429)
- Multilingual / hinglish_approval: error — ClientError (HTTP 429)
