# App-wide listening improvements

- Listen now combines prepared drives, remembered Chapter Walk books, the manual queue and fresh station audio. Extra drive preparation is collapsed below it.
- Automatic lengths are saved privately (one to four choices), defaulting to 20 minutes. Both morning and hourly preparation use the same orchestrator and preload priority.
- New station scripts use actual earlier editions and private owner feedback. Spanish recycles phrases into a new situation; Curiosity uses three-part explorations; Brain Gym rotates thinking skills and retains real pauses.
- More/Less and difficulty feedback are independent. Remake content creates an immutable new edition using a stable retry identity; Remake audio still only re-records the existing script.
- Editorial checks reject unsupported formatting, assistant chatter, empty/oversized scripts, exact repeated editions and missing Brain Gym pause cues. They do not guarantee factual correctness.
- Drive writing uses current-day source scripts, not assembled audio. It excludes publisher podcasts, Chapter Walk and prior drives. Target durations are estimates; measured time is shown after narration. Thin sources produce shorter shows rather than filler.
- Cloud claims prevent concurrent duplicate inference, safe script failures are capped at three attempts, uncertain outcomes do not auto-replay, and access/credit/refusal/rate-limit failures pause automatic generation. Failed terminal audio jobs require an explicit remake.

## Verification

Desktop and 390px browser fixtures exercised preparation choices, ready drive/book/queue visibility, feedback persistence, immutable remake feedback and no queue writes. Cloud tests exercised concurrent claims, stale claims, three-attempt limits, interrupted-state preservation and owner isolation. Final regression suite: 344 passed, 18 optional integration checks skipped. Post-refinement desktop/mobile fixtures passed again, and anonymous Cloud reads/RPCs were denied.

Real owner-session playback, the first scheduled run of this published code, and the quality of newly narrated full lessons/drives require publication and listening. The Android application's interface is separate; no Android source was changed. The existing Android drive contract remains compatible.
