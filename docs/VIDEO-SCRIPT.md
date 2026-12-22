# Fog Mode — 3-minute demo video script

**Hard cap:** 3:00. Aim to land at 2:50–2:55 (the times in the table add up to 3:00 — trim the closing if needed). **Format:** 1920×1080, 30 fps, clean voice audio, no music bed louder than speech.

**One job:** a judge who has never heard of Fog Mode should finish the video knowing the problem, seeing the honest decision, and believing the AWS build is real.

**Deployed demo:** http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/ (S3 static website endpoint, HTTP; `WebMode=s3-website` because this new account is pending CloudFront verification — see the README deployment note).

## Shot list at a glance

| Time | Section | On screen | Spoken job |
|---|---|---|---|
| 0:00–0:20 | Hook | Title card → a cold, foggy railway platform photo or the landing hero | The problem, one person, one decision |
| 0:20–0:50 | What Fog Mode does | Landing page → `/demo/` preset picker | Enter both legs; get state + odds + next services |
| 0:50–1:40 | Live demo | `fog-morning-ndls` replay, then `stale-feed`; honesty modal; provenance badge | Watch it decide honestly, tick by tick |
| 1:40–2:15 | Why it's hard & how | `/how-it-works/` and scenario page side by side | Uncertainty widens; hysteresis; fog prior wired; one fixture everywhere |
| 2:15–2:45 | AWS | Architecture snippet → terminal/SAM → real SNS email screenshot | EventBridge Scheduler → Lambda → DynamoDB → SNS; S3 static website (CloudFront in template) |
| 2:45–3:00 | Limits & learning | Limits section of README / `/honesty/` | What it is not; what we'd do next |

---

## 0:00–0:20 — Hook

**On screen:** Start on a simple title card: **Fog Mode** — *Will you make your connecting train in the fog?* Cut to the landing hero (`http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/`). At 0:12, show the official problem line as a lower-third.

**Spoken:**

> "You're taking two trains home and your first train is running late. Enter both legs of the trip and get a heads-up if your connection is at risk, with the next service you could take. The hard part: deciding when to send an alert when train updates are patchy and the time it takes to change platforms varies."
>
> "Now make it real. It's 5:40 am at New Delhi in fog. Your first train is 25 minutes late. The display flips your connection from platform 9 to platform 14, and you have 18 minutes. What would you do?"

**Note:** the 5:40 am picture is the illustrative winter moment; every number shown in the product demo below comes from the engine fixtures.

---

## 0:20–0:50 — What Fog Mode does

**On screen:** Scroll the landing hero and the "winter moment" block (the measured fog facts). Then click **Try the 30-second replay** and land on `/demo/`. Hover the five preset cards.

**Spoken:**

> "Fog Mode answers the question before you sprint. Enter both legs — train 1, the change station, train 2 — with dates and times. No account, no sign-in."
>
> "It gives you one decision: SAFE, WATCH, AT_RISK, MISSED or UNKNOWN. The probability you make the connection, the 90% worst case, the next trains you can still catch — and a plain counterfactual: if you're on platform P by this time, you make it. If the feed is stale, it says it doesn't know yet instead of guessing."

---

## 0:50–1:40 — Live demo

**On screen:** Open `http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/demo/?preset=fog-morning-ndls` (REPLAY). Let the replay run; zoom on the decision card as it moves **SAFE → WATCH → AT_RISK → MISSED**, then on the next-services card and the counterfactual line. At ~1:12 open `http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/demo/?preset=stale-feed`. Point at the stale banner and the state path:

- `STALE_CAP_WATCH` at 660 s (11 min stale): raw AT_RISK is capped at WATCH.
- `STALE_HOLD_AT_RISK` at 1380 s (23 min): stale updates cannot clear AT_RISK.
- Fresh evidence at 1500 s (25 min) steps it down WATCH → SAFE.

At ~1:28 open the **Honesty table** modal, then the **REPLAY / SIMULATED** provenance badge on the decision.

**Spoken:**

> "Here's the replay for a fog morning at New Delhi. At 06:00 it's SAFE. A five-minute delay moves it to WATCH. Ten minutes late and slack goes negative — AT_RISK. By 06:50 the connecting train has left and it is MISSED. Next services stay on screen the whole time: what you can still catch, and what you can't."
>
> "Now the hard part. In the stale-feed scenario the feed goes quiet for eleven minutes. The raw state would be AT_RISK, but stale feed data never raises AT_RISK — it is capped at WATCH. Later, stale updates try to clear an existing AT_RISK, and it holds. Only fresh evidence steps it down. Every decision carries REPLAY or SIMULATED, and every claim carries measured, inferred or guessed."

---

## 1:40–2:15 — Why it's hard & how

**On screen:** Split screen or quick cuts:
1. `/how-it-works/` showing `slack = depEst − arrEst − walk`, `pMake = Φ(slack / σ)`, `pLow = Φ(slack / σ − 1.28)`, `σ_stale = min(360 s, hypot(60 s, 0.5·stalenessSec))`, and the hysteresis bands 0.40 / 0.50 / 0.60.
2. A scenario page (`http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/scenarios/fog-morning-ndls/`) showing the tick table.
3. Quick terminal flash: `uv run pytest -q` → **334 passed**; and the scenario generator line (`gen_web_scenarios.py`).

**Spoken:**

> "The maths is deliberately small. Slack is departure minus expected arrival minus the platform-change walk. pMake is the chance you make it; pLow is the 90% worst case. When the feed goes stale, sigma widens up to a 360-second cap — the risk moves with how old the data is."
>
> "States use hysteresis: AT_RISK enters at pLow 0.40 and exits only above 0.50; WATCH exits to SAFE only above 0.60. So it cannot flap. A 15-station platform-change fixture makes the walk station-specific, and the winter-fog prior is wired into the walk and sigma. The winter delay prior is measured context only — not an input to pMake or sigma. The fog prior is wired; the delay prior is not."
>
> "The same fixture drives the tests, the replay API, the offline demo and the static scenario pages."

---

## 2:15–2:45 — AWS

**On screen:** Architecture snippet from the README (browser → S3 static website; CloudFront in template; API Gateway HTTP API → API Lambda → DynamoDB; EventBridge Scheduler 1/min → Evaluate Lambda → DynamoDB → Alert Lambda → SNS). Cut to a terminal or slide listing the stack, then a **real received SNS alert email** screenshot (subject and the at-risk line visible), then `http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/` in a browser address bar.

**Spoken:**

> "On AWS, an EventBridge Scheduler heartbeat runs every minute into the evaluate Lambda. It pulls the adapters, runs the same risk engine, writes the decision to one DynamoDB table with a due-trip index, and on a state transition the alert Lambda publishes to SNS email. The public API is FastAPI on Lambda behind API Gateway HTTP API. The site is a Next.js static export served from S3 — S3 static website hosting in this deployment, with CloudFront as the template default. It all deploys from one SAM template in Mumbai — ap-south-1."
>
> "Here's the alert email I actually received, and here's the public demo."

---

## 2:45–3:00 — Limits & learning

**On screen:** Scroll the README "Limits & what we didn't do" list, then end on a clean card: **Fog Mode — know honestly before you sprint.** plus the demo URL.

**Spoken:**

> "What this is not: fog constants are stated estimates, there is no real-data backtest yet, the timetable fixtures are synthetic, and the winter delay prior is context only. It is a decision aid, not a guarantee — always check the station display."
>
> "What I learned: the hardest part of a connection alert is not the maths — it is knowing what the data can and cannot support. Fog Mode is built to say that out loud."

---

## Prep checklist (before recording)

- [ ] Deployed site is live at `http://fog-mode-webbucket-pbixaaup7afb.s3-website.ap-south-1.amazonaws.com/`.
- [ ] Landing hero, `/demo/`, `/how-it-works/`, `/honesty/` and one scenario page open signed-out in a clean browser window (no extensions, no bookmarks bar). Zoom 110–125% for readable text.
- [ ] Replays behave: `fog-morning-ndls` runs SAFE → WATCH → AT_RISK → MISSED; `stale-feed` shows `STALE_CAP_WATCH` at 660 s, `STALE_HOLD_AT_RISK` at 1380 s, then fresh clear at 1500 s.
- [ ] A real alert email is in the inbox with subject and body readable; crop out personal details.
- [ ] Terminal shots captured in advance: `uv run pytest -q` ending in **334 passed**; `npm run check:seo` ending in **PASS - 976 checks, 0 failures** (use the current counts if you re-run and they changed).
- [ ] Record at 1080p (1920×1080), 30 fps, clean microphone audio; do a 10-second test clip for level and echo.
- [ ] Record with a timer; cut dead air to land at **2:45–2:55**. Keep the official problem line verbatim in the first 20 seconds.
- [ ] Upload to YouTube as **Unlisted** (or Public), wait for processing, then open the link in a signed-out/incognito window and confirm it plays without sign-in.
- [ ] Paste the final YouTube link into the submission form and `docs/SUBMISSION.md`.
