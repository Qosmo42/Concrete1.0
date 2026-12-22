# Fog Mode — Copy Deck & UX System (v1, 2026-12-19)

Every state line always carries data age. Meta line (always visible): "Latest update 22 min ago · platforms may change".

## 1. State copy matrix

| State | English headline | हिन्दी | Hinglish | Reason line | Primary / secondary action | Tone |
|---|---|---|---|---|---|---|
| SAFE | You're on track | आप सही समय पर हैं | Sab set hai | "About 14 min of slack at the change." | See the plan / Remind me 20 min before | calm, factual |
| WATCH | Tight, but doable | समय कम है, पर हो सकता है | Thoda tight hai | "If your first train runs 10 min late, the change gets hard." | Watch this trip / Show next options | early, low-noise |
| AT_RISK | Connection at risk | कनेक्शन खतरे में है | Connection risk mein hai | "Likely too tight unless your first train catches up." | Show next trains / Alert me if it improves | urgent, never certain |
| MISSED | You likely missed this one | यह ट्रेन छूटने के आसार हैं | Yeh train miss hone ke chances hain | "It left at 21:50; you'd have needed to be on the platform by 21:48." | Take the next service / I'm already on another train | forward-looking, no blame |
| UNKNOWN | We don't know yet | अभी पता नहीं | Abhi confirm nahi | "No usable data yet for this leg. Platforms can change." | See best guess / Notify me when it refreshes | honest |
| ALL_CLEAR | You made it | आप पहुँच गए | Aap pahunch gaye | "You're on 12002, platform 12." | Track this leg / Share trip | quick celebration, then quiet |
| NO_SERVICE_LEFT | No later service today | आज आगे कोई ट्रेन नहीं | Aaj aage koi train nahi | "12002 was the last departure from NDLS." | See alternatives / Call station help | plain, actionable |
| LAST_SERVICE | This is the last train | यह आख़िरी ट्रेन है | Yeh last train hai | "Miss it and there's nothing after it." | Set 15-min warning / Show change estimate | one clear warning, no nagging |

Rules: never "you will miss it" — use "at risk (58%)" / "likely". Staleness never upgrades a state; while stale, raw AT_RISK is capped to WATCH (`STALE_CAP_WATCH`) and an existing AT_RISK stays AT_RISK (`STALE_HOLD_AT_RISK`); SAFE / WATCH keep state; stale data never clears AT_RISK; UNKNOWN is only for missing/insufficient data. Exception: a timetable-infeasible plan (e.g. last service already gone per timetable) may still raise AT_RISK/MISSED while stale. The fog prior is wired into the decision; the winter delay prior is measured context only — not an input to pMake or σ (fog prior is wired; delay prior is not).

Stale banners (staleness > 10 min; the state itself is unchanged except via the rule above):
- (a) capped — raw AT_RISK capped to WATCH: "Data is stale (14 min old) — we will not raise AT_RISK until fresh evidence arrives."
- (b) sticky — existing AT_RISK held: "Data is stale (14 min old) — AT_RISK stays until fresh evidence arrives. Stale data cannot clear it."

## 2. Notification templates

- **SNS email subject:** "Fog Mode: connection at risk · NDLS · Leg-1 data 6 min old"
- **SNS email body (70 words):**
  "Your first train 12952 is running late. Expected arrival 21:24; next departure 21:38; platform change ~12 min (9 → 14). Slack +2 min (probability you make it 82%, 90% worst case 36%), so the 12002 connection is at risk, not confirmed missed.
  Next services: 12626 22:15 (PF 12), 12904 22:40 (PF 9*).
  Leg-1 data 6 min old; leg 2 is timetable.
  If you're on platform 14 by 21:36, you make it.
  Manage: fogmode.app/t/abc123"
- **Telegram (~150 chars):** "⚠️ At risk: 12952→12002 at NDLS. Slack +2 min · change ~12 min. Next: 12626 22:15 (PF12), 12904 22:40 (PF9*). Leg-1 data 6 min old. On PF14 by 21:36 to make it."
- **Polly EN (83 chars):** "Heads-up. Your connection at New Delhi is at risk. Next train 22:15 from platform 12."
- **Polly HI (≤120):** "ध्यान दें। नई दिल्ली में कनेक्शन खतरे में है। अगली ट्रेन 22:15, प्लेटफ़ॉर्म 12।"

Template rules:
- **One data age per alert:** subject, body and Telegram all say "Leg-1 data 6 min old". ("Latest update 22 min ago" in the UI meta line is a separate generic example.)
- **Next-service platform chips:** show "(PF 12)" / "(PF 9*)" only when the candidate has `platform`; `*` = `platformTentative` (tentative). Platform is shown only when present in the decision JSON and is never cached.
- **Probability wording:** use pMake ("Probability you make it") and pLow ("90% worst case"); there is no separate confidence figure.

## 3. "Why this alert" card (worked example)

Title: **Why this alert**
- Next departure · **21:38** · timetable (railgrid)
- Expected first-leg arrival · **21:24** · live, 6 min old (RailRadar)
- Platform change · **12 min** · estimated 12 min (NDLS: 16 platforms, 3 footbridges, step-free · inferred); platform 9* → 14
- **Slack = 21:38 − 21:24 − 12 min = +2 min (120 s)** → positive slack; uncertainty is the risk driver
- σ = max(60, hypot(σ_arr 95 s, σ_walk 80 s, σ_dep 40 s)) = 130.5 s; z = 120 / 130.5 = 0.92
- **Probability you make it (pMake) = Φ(0.92) = 82.1% · 90% worst case (pLow) = Φ(0.92 − 1.28) = 35.9%**
- pLow 35.9% < 0.40 → **AT_RISK** entered from SAFE (AT_RISK exits to WATCH at pLow > 0.50 / pMake > 0.900)
- Next service 12626 22:15 (PF 12) · catchable (dep ≥ 21:24 + 12 min + 120 s = 21:38); alternative 12904 22:40 (PF 9*) · catchable
- Counterfactual: **"If you're on platform 14 by 21:36, you make it."** (reach-by = depEst 21:38 − 120 s)

Footer: "Probability you make it 82.1% · 90% worst case 35.9%. Platform 14 observed; platform 9* tentative. Leg-1 data 6 min old."
Invariant footer: "Stale feed data never raises AT_RISK · AT_RISK clears only on fresh evidence · Screen colour is never the only signal · Every number in this text comes from the engine."
"What would change it: if 12002 departs 4 min later (21:42), slack = +6 min → pMake 99.7%, pLow 93.0% → AT_RISK exits to WATCH (pLow > 0.50), then clears to SAFE (pLow > 0.60). If 12952 arrives 1 min later (21:25), slack = +1 min → pMake 67.7%, pLow 20.6% → stays AT_RISK (pLow < 0.50, pMake < 0.900)."

Note: pLow (90% worst case) is a probability line, not a subtraction from slack. Slack = depEst − arrEst − walk only; the only buffer is the 120 s boarding buffer, used only in next-service catchability (dep ≥ arrEst + walk + 120 s) and in the counterfactual reach-by time (depEst − 120 s).

## 4. Onboarding, empty and error states

- **Taglines:** 1 "Two trains. One connection. No fog." 2 "Know before the platform sprint." 3 "Fog hides the track. We show the odds." 4 "Your connection, decoded from patchy data." 5 "Catch your connection, not the next one."
- **3 steps:** "Enter both legs" → "We watch patchy updates" → "Get a heads-up and your next service".
- **Hints:** station "Name or code, e.g. NDLS"; train "Number or name, e.g. 12952".
- **Errors:** invalid station: "That station isn't in our list. Try the code, e.g. NDLS." · same station: "Change and destination can't be the same station." · leg 2 before leg 1: "Leg 2 departs before leg 1 arrives. Swap legs or check times." · not running: "12952 doesn't run on Dec 20. Check the days on your ticket."
- **Badges:** LIVE ● real feed / REPLAY ◐ recorded / SIMULATED ○ synthetic. Tooltip: "Same engine, recorded data."
- **Footer:** "Fog Mode is a decision aid, not a guarantee. Data can be late or missing; platforms change. Always check station displays."
- **Invariant footer (always rendered):** "Stale feed data never raises AT_RISK · AT_RISK clears only on fresh evidence · Screen colour is never the only signal · Every number in this text comes from the engine."
- **Presets (5):** "Fog morning at NDLS", "Tight change at Howrah", "Last train home", "Stale feed", "Both legs late" — matching the five backend scenario fixtures (`fog-morning-ndls`, `tight-change-howrah`, `last-train-home`, `stale-feed`, `both-legs-late`). The web presets and timelines are generated from the same fixtures by `scripts/gen_web_scenarios.py` and use these same ids, titles and blurbs.

## 5. Visual / UX system

- **Tokens** (icon + text, never colour alone; ≥4.5:1 on white): SAFE #0E7C66 ✓ · WATCH #B45309 ◐ · AT_RISK #C2410C ▲ · MISSED #991B1B ✕ · UNKNOWN #475569 ? (dashed border).
- **Type:** 28/600 H1 · 20/600 H2 · 16/400 body · 13/500 label · 11/600 caps meta.
- **Timeline:** two leg cards on a rail; each: train no + name, departure, platform chip ("PF 12" / "PF 9*" / "PF ?" — shown only when present; never cached), expected arrival, delay badge; between them a connection band with slack, walking icon, "~12 min change"; right rail: freshness dot + age.
- **Staleness:** a ring that empties; <5 min solid, 5–15 hatched, >15 dashed + stale banner (state follows the stale rule: raw AT_RISK capped to WATCH, existing AT_RISK held; UNKNOWN only when data is missing). Uncertainty shown as a ghost band (±σ).
- **Show in the 3-min recording:** state chip, slack, data age, platform source, next service, why-card.

## 6. Reference wording patterns (paraphrased; pages not verified this session)

- National Rail UK: "change trains", "allow extra time" — changes are normal, not scary.
- Trainline: missed connection → "take the next available train" reassurance.
- ixigo: platform numbers are "indicative, may change" caveats.
- Flight apps: "connection at risk" + auto-rebook offer + boarding countdown.

## 7. Top 7 mistakes to avoid

1. False certainty ("you will miss it") from stale data.
2. Hiding data age or platform source.
3. Colour-only risk.
4. Ten next services (cap 3, feasible first).
5. Alert spam (one per state change; dedupe 10 min).
6. Jargon ("p = 0.31") instead of "chance".
7. Silent changes (platform edits must show old → new + time).

## 8. Three details judges will remember

1. Counterfactual close in every alert: "If you're on platform 14 by 21:36, you make it." (reach-by = depEst − 120 s; platform clause omitted if unknown).
2. Freshness made visible: a ring that empties, plus "22 min ago" beside every claim.
3. Platform provenance chips: "PF 12" observed · "PF 12*" tentative · "PF ?" unknown; shown only when present in the decision JSON, never cached.

## 9. Final hero & README opener (shipped)

Lead with the winter moment and the person, not the maths. Honesty and maths sit below the problem under "Why you can trust it". Every time the name **Fog Mode** appears as a pitch line, it sits next to a one-line plain explanation.

- **Landing hero H1:** You're taking two trains home and your first train is running late.
- **Landing hero subline:** Fog Mode tells you whether you'll make the connection in winter fog — before you sprint — shows the next trains you can still catch, and says honestly when it doesn't know yet.
- **Hero eyebrow:** Fog Mode · connection safety for two-leg winter journeys
- **Hero CTAs:** "Try the 30-second replay" → `/demo/` · "How it decides" → `/how-it-works/`
- **Under-hero block:** The winter moment — who this is for (the student, two trains home, December fog, 15–20 minute connection; measured facts: 06:00–09:00 IST worst fog band in all 12 station-months; Delhi 33.7% / Lucknow 34.7% / Patna 27.5% / Amritsar 53.2% of Dec 2025 hours under 1 km; Patna 07:00 fog risk 0.336 → +8 min buffer; Howrah walk 3 → 7 min on a 1 → 3 platform flip).
- **Site meta title:** Fog Mode — will you make your connecting train in the fog?
- **Site meta description:** Two trains home, the first late in winter fog. Fog Mode shows whether you'll make the connection, the next trains you can catch, and when it doesn't know yet.
- **Demo hero H1:** same as landing hero H1. **Demo eyebrow:** Fog Mode · interactive demo · public, no sign-in.
- **`/how-it-works/` H1:** Will you make your connection in the fog? Its lead names the two trains, the late first train, the fog and the platform change before the first formula.
- **README first lines:**

  ```markdown
  # Fog Mode

  **Will you make your connecting train in the fog?** Fog Mode tells you before you sprint — and says honestly when it doesn't know yet.
  ```

- **Keep intact:** the fog prior is wired; the winter delay prior is measured context only — not an input to pMake or σ (the fog prior is wired; the delay prior is not).
