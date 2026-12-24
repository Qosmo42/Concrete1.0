---
name: boss-job-agent
description: Job hunting on BOSS直聘 (zhipin.com) for any trade, city or seniority. Scans job lists, reads every JD, writes one tailored greeting per job, puts the whole batch in front of the user, and sends only what the user approved, one at a time at a human pace; then keeps a ledger, lists recruiter replies and drafts answers. Use when the user says 帮我投简历 / 投 BOSS / 跑今天的投递 / 看看 HR 回复了没 / 换个城市投 / 按这个 JD 改简历.
license: MIT
compatibility: macOS with ego lite (ego-browser CLI, bundles Node) — or any OS with Chrome started with --remote-debugging-port plus Node >= 22. A BOSS直聘 account signed in in that browser.
metadata:
  version: "0.1.0"
---

# boss-job-agent

Every command below is `<skill dir>/bin/boss <command>`; it prints JSON. Write `B` for that path.
Data lives in `~/.boss-job-agent/` (profile, ledger, one folder per day under `runs/`), never in the skill folder, because skill installers replace it on update.

## Rules that do not bend

1. **Nothing is sent that the user has not read.** `B approve` is run only after the user, in this conversation, answered the batch with an explicit go (发 / send / 可以发). Put their words in `--note`. Silence, "looks fine overall" about something else, or a scheduled prompt is not a go.
2. After approval, change no greeting. To change one: edit, `B batch`, show it again, approve again. The tool refuses a changed batch anyway.
3. Pacing comes from the profile and has hard limits (15 s floor between sends, 150 a day ceiling). Never work around them: no parallel spaces, no second account, no scripts outside this tool.
4. A verification page, slider, `risk` or `login` stop: stop for the day, tell the user, hand the browser to them. Do not retry, do not solve captchas.
5. Replies to recruiters follow rule 1 too: show the full text, send only after the user's go. Leave anything the user has not decided (salary, dates, start date) as a marked blank and ask.

## First run

Check in order; fix the first thing missing and continue.

1. Browser. macOS: `command -v ego-browser || ls ~/.local/bin/ego-browser`; missing → the user installs ego lite from https://lite.ego.app and the ego-browser skill (`npx skills add citrolabs/ego-lite --skill ego-browser -g -y`). Elsewhere, or if the user prefers Chrome: set `"browser": {"driver": "chrome"}` and have them start Chrome as shown in `src/drivers/chrome.js`, then sign in to zhipin.com in that window.
2. Profile at `~/.boss-job-agent/profile.json`. If missing or `B check` reports problems, interview the user (see below), write the file yourself, run `B check`, read the summary back, and wait for "OK".
3. `B preflight`. `{"ok": true}` → ready. `login` → ask the user to sign in (QR code) in the browser window, then run it again.
4. Ask the user to switch off BOSS's own auto greeting (设置 → 打招呼语 → 自动打招呼), otherwise each recruiter gets two messages.

### Profile interview

Round one, required: a one- or two-sentence intro with one concrete result (`candidate.intro`); cities (`search.cities`, names like 上海 or 全国); 2–6 search keywords (`search.queries`; the same keyword returns mostly the same jobs every day, so more keywords means more new jobs).

Round two, say "all optional, say skip to keep defaults", then ask in one message: experience bands (`search.experience`: 不限 应届生 在校生 1年以内 1-3年 3-5年 5-10年 10年以上); minimum monthly pay in K (`filters.minSalaryK`; any value above 0 also skips 面议 and day/hour rates, so interns keep 0); links (`candidate.links`); companies to skip; job types to skip (`filters.rejectTitles`, regex + reason); hard degree requirements to skip; main languages to skip (developers only); words a JD must contain; headhunter and outsourcing postings (`skip` / `review`); pace and daily cap. Full field list: `references/profile.md`. Use `assets/profile.example.json` for structure only.

## A day's run

`--date` defaults to today (YYYYMMDD); all files for the day sit in `runs/<date>/`. Each browser command has a time budget (`--budget` seconds, default 480) and returns a `stop` reason. `time-budget` means run the same command again; the stage resumes where it stopped.

1. **Scan** `B scan` → list pages for every city × keyword; cheap filters drop known companies, headhunters and blocked titles.
2. **Read** `B read` → opens each job; the profile's rules decide pass / skip / review. Repeat until `stop` is `done`. A `fontMismatch` above 0 means BOSS changed its salary digit font: list-page salary skips may be wrong, so tell the user and fix `decodeDigits` in `src/boss/site.js`.
3. **Write greetings** `B jds` → `runs/<date>/jds.json`. For each job write one greeting into `runs/<date>/greetings.json` as `{ "<jobId>": "<text>" }`, following `references/greetings.md`. Jobs marked `review` need a sentence in your reply on why you kept or dropped them. Many jobs: split across subagents, each given only the guide, the user's resume or intro, and its slice of `jds.json`.
4. **Batch** `B batch` → `runs/<date>/batch.md` lists every greeting in full, the greetings that failed checks, and every rule rejection with its reason. Show it to the user (send the file, or paste it if short) and stop.
5. **Approve** only after the user's go: `B approve --note "<their words>"`.
6. **Send** `B send --budget 3300` — run it in the background; a full day takes hours. One job at a time, a random 60–120 s pause by default.
7. **Ledger** `B ledger --since <date>` prints a Markdown table of what was sent, for the user's records. Close the browser space with `B close` when the day's browser work is over.

To stop a send now: `B stop` (finishes the current job, then exits; killing the process does not stop ego). `B resume` removes the stop file. `B status` shows where a day stands.

### Stop reasons

| stop | meaning | do |
|---|---|---|
| `done` | stage finished | next step |
| `time-budget` | budget used up | run the same command again |
| `round-cap` | profile's per-round cap reached | run `B send` again later |
| `daily-cap` / `daily-limit` | your cap / BOSS's quota for today | stop sending today |
| `stop-file` | someone ran `B stop` | ask before `B resume` |
| `consecutive-failures` | three jobs failed in a row | read `sends.jsonl`/`reads.jsonl` details; usually network or a page change. Do not loop. |
| `risk` | verification or abuse page | stop for the day; tell the user; next day halve `roundCap` |
| `login` | signed out | user signs in; run again |
| `risk-today` | a verification page was hit earlier today (`runs/<date>/RISK`) | nothing touches BOSS until tomorrow; `resume` does not lift it |
| `user-control` | the user is using the ego window | wait for them |

## Recruiter replies

Between send rounds only, never while one runs. `B inbox` lists conversations where the recruiter spoke last. `B thread --company <name>` reads one (this marks it read for them). Draft a reply, show the full text, and after the user's go write it to a file and `B reply --company <name> --file <path>`. Sending a resume file in chat is left to the user (BOSS's 发简历 button).

## Tailored resume (optional)

For a company the user cares about: copy their resume Markdown, tailor it to the JD with only true facts, put `keywords: [a, b|c]` in the JD file's frontmatter, then `B resume-check --resume r.md --jd jd.md` (passes at ≥ 80 % keyword coverage, ≥ 5 bullets with numbers, no banned words) and `B resume-pdf --resume r.md`.

## When something breaks

`references/pitfalls.md` lists what BOSS pages do that surprises automation. If BOSS changed its pages, fix the selectors in `src/boss/site.js` (the only file that knows them) and run `npm test`; do not patch around it elsewhere.
