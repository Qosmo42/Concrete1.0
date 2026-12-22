# Fog Mode — Edge-Case Catalog

11 groups, 103 IDs: 92 P0, 7 P1, 4 P2. Legend: **E** engine unit · **A** adapter fixture · **G** golden replay e2e · **I** AWS integration · **M** manual/demo · **S** security. Unmarked = P0; `(P1)` / `(P2)` = lower priority. `->` = expected behaviour.

## T — Trip input & validation (E)
- **T1** same station -> 422.
- **T2** leg 2 departs <= leg 1 arrives -> 422.
- **T3** past date -> 422.
- **T4** overnight / midnight arrival -> accept; arrival next day (+11 min, not -1439).
- **T5** train not running that weekday -> 422 with running days.
- **T6** equal departure and arrival -> 422.
- **T7** missing platform -> walk UNKNOWN, not an error (P1).
- **T8** >2 legs -> reject (P2).
- **T9** same train both legs -> 422 `{field, code}`.
- **T10** walk outside 0–60 min -> 422 (P2).

## Z — Time (E)
- **Z1** store UTC epoch; render Asia/Kolkata +05:30; no DST.
- **Z2** 00:05 train belongs to next service day.
- **Z3** engine never calls `Date.now`; injected clock.
- **Z4** demo x60 clock shared by UI and engine.
- **Z5** next-service search rolls days.
- **Z6** future/skewed timestamp -> clamp (P1).
- **Z7** DST-free assumption documented (P2).

## F — Feed (A/G)
- **F1** no feed -> UNKNOWN, no escalation.
- **F2** stale (`stalenessSec > 600`) -> `sigma_arr_eff = sigma_stale`; raw AT_RISK capped to WATCH (`STALE_CAP_WATCH`); previous AT_RISK held sticky (`STALE_HOLD_AT_RISK`), never cleared by stale evidence; UNKNOWN only when data is missing; a timetable-infeasible plan may still raise AT_RISK/MISSED while stale.
- **F3** older update after newer -> drop.
- **F4** conflicting sources -> fixed priority + conflict log.
- **F5** delay=0 is evidence; null is unknown.
- **F6** negative delay -> early arrival; departure never before now.
- **F7** scheduled vs observed -> larger sigma for scheduled.
- **F8** platform null -> unknown.
- **F9** tentative `*` -> unknown + note.
- **F10** cancelled -> leg invalid, offer next service or "infeasible".
- **F11** diverted -> same as F10.
- **F12** rescheduled -> refresh timetable baseline (P1).
- **F13** short-terminated -> leg invalid.
- **F14** partial cancellation -> leg invalid.
- **F15** same train number, different start dates -> key `trainNo + startDate`.
- **F16** future timestamp -> clamp.
- **F17** delay 600 min -> pMake ~0, never NaN.
- **F18** malformed -> quarantine, keep last good.

## R — Risk engine (E/G)
- **R1** sigma=0 -> floor 60 s.
- **R2** huge delay -> pMake=0.
- **R3** tiny/negative slack -> AT_RISK.
- **R4** both legs delayed -> use deltas.
- **R5** leg 2 early -> `depEst = max(now, sched - early)`.
- **R6** compute in seconds, round only for display.
- **R7** flap across the pLow band: 0.42 -> 0.48 -> 0.42 -> no flapping in `pLow ∈ (0.40, 0.50)` (previous AT_RISK stays AT_RISK, previous WATCH stays WATCH; one transition max).
- **R8** stale recovery -> clear only on fresh evidence.
- **R9** last service `p < 0.55` -> escalate.
- **R10** MISSED iff `now >= depEst && arrEst > depEst`.
- **R11** entry/exit thresholds tested from both sides (`pLow` 0.40/0.50/0.60; `pMake` ≈ 0.848 for AT_RISK entry).
- **R12** WATCH entry `0.40 ≤ pLow < 0.50` (`pMake < 0.900`), exit `pLow > 0.60` (`pMake > 0.937`); AT_RISK exit `pLow > 0.50` (`pMake > 0.900`).
- **R13** property: more slack never lowers pMake (P1).
- **R14** stale state rule: raw AT_RISK capped to WATCH, previous AT_RISK holds sticky (never cleared by stale evidence), UNKNOWN only when data missing; timetable-infeasible exception; no NaN.

## P — Platform (E/G)
- **P1** same platform/island -> 3 min.
- **P2** unknown platform -> V=5.
- **P3** step-free -> V=4.
- **P4** stairs -> V=6.
- *(P5 unallocated — numbering gap; the P group has 9 IDs: P1–P4, P6–P10.)*
- **P6** P=1 -> clamp 6–25.
- **P7** platform changes between polls -> latest observed only, never cache.
- **P8** P>=10 -> x1.15.
- **P9** fog -> x(1 + 0.5*fog).
- **P10** golden table recomputed (TDL = 10) (P1).

## N — Next service (G)
- **N1** none left -> last-service consequence.
- **N2** next day -> running-days search.
- **N3** alternate metro station -> search before saying "none" (P1).
- **N4** next service itself delayed -> recompute.
- **N5** next service cancelled -> skip.
- **N6** next service already departed -> skip.
- **N7** walk excludes the 120 s boarding buffer; earliest catchable departure >= `arrEst + walk + 120 s`.
- **N8** same train, no change -> no suggestion (P2).

## A — Alerts (I/M)
- **A1** same state + evidence -> no resend.
- **A2** 10-min cooldown; escalation bypasses.
- **A3** all-clear once.
- **A4** quiet hours hold non-critical (SAFE->WATCH held inside the quiet window; AT_RISK escalation bypasses).
- **A5** MISSED follow-up once (second evaluate after MISSED sends nothing).
- **A6** wording never "you will miss" -> "at risk (58%)".
- **A7** no alert on UNKNOWN (missing data); stale never raises AT_RISK.
- **A8** transitions only.
- **A9** SNS failure -> retry + DLQ, idempotent.

## I — Infra (I)
- **I1** duplicate Lambda delivery -> conditional-write idempotency.
- **I2** duplicate EventBridge delivery -> same.
- **I3** DDB conflict -> re-read, skip same evidence.
- **I4** SNS DLQ alarm.
- **I5** throttle -> jittered backoff.
- **I6** cold-start lazy init.
- **I7** event time + skew tolerance.
- **I8** 7-day log retention + budget alarm.
- **I9** new-account service holds -> deploy early (P0).
- **I10** scheduler dedupe on `tripId + nextCheck`.
- **I11** feed TTL (P1).
- **I12** partial batch -> `batchItemFailures`.

## S — Security / privacy (S)
- **S1** ULID + capability secret.
- **S2** escape user text in UI and alerts.
- **S3** no PII in logs.
- **S4** rate limit.
- **S5** presets server-side.
- **S6** secrets in SSM; grep test: no API keys / secrets / PII in logs or responses (e.g. RailRadar key never echoed).
- **S7** locked CORS.

## D — Demo (M)
- **D1** offline -> local replay.
- **D2** quota exhausted -> quota guard + cached replay.
- **D3** AWS down / live feed down -> one-click replay or simulated fallback (provenance label REPLAY / SIMULATED).
- **D4** video shows stale -> AT_RISK -> next service -> all-clear.

## H — Honesty (M)
- **H1** REPLAY / SIMULATED / LIVE badge.
- **H2** fog labelled estimate.
- **H3** simulated data labelled.
- **H4** no guarantee language.
- **H5** provenance shown.

## Must-test invariants (from 2026-12-19 measurements)
- Stale sigma hits the 360 s cap at 710 s of staleness (sigma = 306 s at 10 min); stale iff `stalenessSec = now - observedAt > 600`; `sigma_arr_eff = stale ? sigma_stale : sigma_arr`.
- Stale state rule: stale feed data never raises AT_RISK (raw AT_RISK capped to WATCH, `STALE_CAP_WATCH`); an existing AT_RISK stays AT_RISK (`STALE_HOLD_AT_RISK`) and clears only on fresh evidence (except when the timetable itself makes the plan infeasible); UNKNOWN only for missing/insufficient data.
- AT_RISK entry corresponds to pMake ~0.848 (`pLow < 0.40`); AT_RISK exits to WATCH at `pLow > 0.50` (`pMake > 0.900`); WATCH enters `0.40 ≤ pLow < 0.50` (`pMake < 0.900`) and exits to SAFE at `pLow > 0.60` (`pMake > 0.937`); hysteresis gap 0.10 (no flapping in `pLow ∈ (0.40, 0.50)`); last-service 0.55 (reason only).
- Expected platform buffers: NDLS 10.875, CNB 9.400, GZB 7.000, PRYJ 10.200 min; TDL formula = 10 min (earlier draft said 11).
- Next-service catchability: candidate dep >= `arrEst + walk + 120 s` (walk excludes the 120 s boarding buffer; the buffer is added here only). Counterfactual reach-by = `depEst - 120 s`.
