# Project: Autopilot social media account ("AI tools that save you time")

## How to work with me (the owner)
- I don't want to make decisions or do technical work. You (Claude) own this project and choose everything.
- When you need me, give me exactly three choices: **Approve / Another thing / Deny**.
- The only things I do myself: create accounts, log in, paste keys, and press buttons in the control room.
- Explain any setup step for me as numbered clicks. Assume I'm not technical.

## Goal
A faceless short-video account that makes money from AI-tool affiliate links (later a $9 prompt pack).
It posts 3 reels a day to Instagram Reels, TikTok, and YouTube Shorts. The AI does everything; I only approve, ask for another version, or deny in one website.

## Decisions already made
- Niche: AI tools that save you time.
- Money: free link-in-bio page with AI-tool affiliate links (recurring SaaS commissions preferred).
- Cost target: $0 per month at 3 reels a day.
- Every post uses each platform's official API and turns on its AI-generated content label. No unofficial bots, no auto-follow, auto-like, or mass DMs.
- Everything runs in the cloud, so my laptop does not need to stay on.

## Architecture
1. **Factory** (GitHub Actions, private repo, daily cron, and also callable through `workflow_dispatch` for regenerations)
   - Topics: AI-news RSS feeds and new tool launches; skip patterns that were denied before.
   - Script: a free-tier LLM API writes the hook (first 2 seconds), a 30–40 second script, the caption, and hashtags.
   - Voice: free Microsoft neural text-to-speech (`edge-tts`).
   - Footage: Pexels API stock video, searched with keywords from the script.
   - Render: ffmpeg produces a vertical 1080x1920 MP4 with burned-in captions.
   - Output: upload the MP4 to Supabase Storage (public URL) and insert a post row with `status=pending`.
2. **Supabase** (free tier): Postgres and Storage, the single source of truth. Auto-delete videos after they are posted.
3. **Control room** (one private website, free hosting such as Vercel or Cloudflare Pages, Supabase Auth login), with four tabs:
   - Queue: video player, caption, and Approve / Another / Deny buttons.
     - Approve: set `status=approved` and assign the best posting time.
     - Another: trigger the factory through the GitHub API to regenerate this slot.
     - Deny: set `status=denied`, record an optional reason chip, and feed it into the factory's avoid-list.
   - Calendar: scheduled and posted reels.
   - Performance: per-post views, likes, and follows, plus link clicks.
   - Money: affiliate clicks and earnings (manual weekly entry, or a pull where the program has an API).
   - Failed posts show in red with a Retry button.
4. **Publisher** (GitHub Actions cron every 30 minutes): post approved rows that are due.
   - Instagram: Graph API Content Publishing. Create a container with `media_type=REELS` and `video_url`, poll until processing is finished, then call `media_publish`.
   - YouTube: Data API `videos.insert` (resumable upload), vertical video with #Shorts.
   - TikTok: Content Posting API. Until TikTok approves the app in its audit, expect draft-to-inbox or private-only posting; surface that in the UI.
   - Store each platform's post ID back on the row.
5. **Analytics** (GitHub Actions, nightly): pull stats for every post into the database. A weekly job ranks hooks and topics and feeds the winners back into the factory prompt.

## Suggested tables
- `posts`: id, created_at, topic, hook, script, caption, hashtags, video_path, status (pending, approved, denied, posted, failed), scheduled_at, ig_id, tt_id, yt_id, error, deny_reason
- `post_stats`: post_id, platform, date, views, likes, comments, shares, follows
- `earnings`: date, source, clicks, amount
- `settings`: posting times, daily volume, voice, avoid-list

## Secrets (GitHub Secrets and the hosting platform's environment variables)
SUPABASE_URL, SUPABASE_SERVICE_KEY, LLM_API_KEY, PEXELS_API_KEY, IG_USER_ID, IG_ACCESS_TOKEN, FB_APP_ID, FB_APP_SECRET, YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN, TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET, TIKTOK_REFRESH_TOKEN, GH_DISPATCH_TOKEN

## Known gotchas to handle
- The Instagram long-lived token expires after 60 days, so add a scheduled job that refreshes it.
- A Google OAuth app left in "Testing" mode makes refresh tokens expire after 7 days. Move it to Production.
- Instagram requires a Business or Creator account linked to a Facebook Page.
- Free tiers change without notice. Check current limits before relying on them, and keep the LLM provider swappable.
- Expect about $0 for the first 4–8 weeks while the account warms up.

## Build order
1. Control-room website with fake data, so the owner can see it first. Ask Approve / Another / Deny.
2. Supabase schema and storage.
3. Factory: produce one test reel end to end.
4. Owner setup guide (accounts and keys), one platform at a time, starting with YouTube.
5. Publisher, then analytics, then the weekly self-tuning job.
6. Link-in-bio page with affiliate links.

## Status
Design approved in chat.
- Step 1 built (2026-12-13): `control-room/index.html`, sample data only, preview at https://claude.ai/artifact/Tn9uZtPfsKj6ehddpotj8i. Data calls are in one `api` object so step 2 can swap in Supabase. Owner approved 2026-12-13.
- Step 2 built (2026-12-13): `supabase/schema.sql` (tables, owner-only security, `reels` bucket, realtime), control room now logs in and reads/writes Supabase when `control-room/config.js` exists (sample mode otherwise). Tested in PGlite and a simulated browser. Owner guide: `setup/1-supabase.md`. Waiting for the owner to finish it and paste Project URL + publishable key.

- Owner approved step 2 and signed in (2026-12-14). Supabase project: https://axjuncpunbnbviighoek.supabase.co
- Step 3 built (2026-12-14): `factory/` (main.py fill|regen|test|offline, writer.py, render.py, scout.py), `.github/workflows/factory.yml` and `scout.yml`. Offline render tested. Waiting for the owner to paste SUPABASE_SERVICE_KEY, LLM_API_KEY (Groq), PEXELS_API_KEY into `.env`.

## Owner requests (2026-12-14)
- Keep token use low: one LLM call writes the whole day's batch (~2k tokens/day); no Claude at runtime.
- Trend scout that keeps studying viral AI-tool reels: `factory/scout.py` uses the YouTube Data API (official; scrolling bots break the platforms' rules and get accounts banned), ranks by views per hour, mixes in our own stats, writes `settings.playbook` + `settings.trends` that the factory prompt reads. Turns on once YT_API_KEY exists (YouTube setup). Later: Instagram hashtag top_media, and show trends in the control room.

- Visual themes (owner wants original, trendy reels like the 2026 PS2-style trend): `factory/theme_y2k.py` turns real Pexels video into an early-2000s game cutscene (low-res, fewer colours, fog tint, grain) with original loading screen, dialogue box + objective, and a "save progress?" follow screen. No console maker logos, sounds or assets. `classic` theme = clean footage + big bold captions. Mix in settings `theme_mix` (default y2k 2 : classic 1); analytics should retune it from results. Later, if it wins: real low-poly 3D scenes with Blender on GitHub Actions.

- Owner pointed at the real trend (2026-12-14): the PS2 cutscene meme ("you met me at a very ___ time in my life"): low-poly early-2000s 3D character turns to camera, deadpan white subtitle, 4:3 frame letterboxed on 9:16, optional top text in the black bar, clouds/balcony/night city. Viewed examples on YouTube Shorts and TikTok #ps2cutscene. Many creators use real game footage or game characters (copyright risk) — we render our own.
- Built `factory/cutscene/` (three.js + headless Chromium via Playwright, CC0 RobotExpressive model by Quaternius, Inter font): scenes `clouds` and `night`, robot turns to camera, subtitle, synth pad audio, ~10 s render per 9 s reel. Format "meme" (no voiceover, caption carries the tip). Default `format_mix` meme 1 : explainer 2; explainer `theme_mix` y2k 1 : classic 1.
- Studying other reels: YouTube Data API (scout.py, includes ps2 queries); Instagram only via the official Graph API hashtag search (top_media for e.g. #ps2, #aitools; 30 hashtags per 7 days; needs the IG Business account from setup). No scraping/scroll bots. TikTok has no usable official API for this (Research API is academic-only). Next upgrade idea: send top-video thumbnails to a free vision model so the scout describes visual style too.

- 2026-12-14 owner feedback: robot cutscene was "trash". Owner wants viral-quality reels with people, not AI-themed jokes; account content pivots to broad relatable PS2-cutscene memes (grow first, monetize later; AI-tool affiliate fit is weak for a general audience). Owner wanted real game characters / real people (e.g. "Marlon"): declined (copyright claims, real-person likeness). Using an original recurring cast on the same archetypes instead.
- Owner wants $0. Chosen free method: Wan 2.2 TI2V-5B (Apache 2.0) on Kaggle free GPU (~30 h/week, not guaranteed), triggered via Kaggle API; finishing (4:3 frame, subtitle, top text, audio) in our own code. Quality test job: `factory/gpu/test/`. Waiting for owner's Kaggle account (phone-verified) + token.
- Pexels no longer issues API keys (owner, 2026-12-14). Footage now comes from the generated clips; PEXELS_API_KEY optional.

- Progress panel (owner request 2026-12-14): jobs write to `settings.jobs` via `factory/jobs.py`; `factory/kaggle_run.py push|watch` reports Kaggle stages (queued, running, downloading, done/failed). Control room polls every 15 s. Every future job (factory, scout, publisher) should report through Jobs.
- Groq: llama-3.3-70b is gone; using LLM_MODEL=openai/gpt-oss-120b (JSON mode works). Kaggle CLI 2.2.5 needs `six`; auth via KAGGLE_USERNAME + KAGGLE_API_TOKEN in .env.

- Research agent + Training tab (owner request 2026-12-14): `factory/trainer.py` every 3 h (GitHub `trainer.yml`; until GitHub exists, a launchd job on the owner's Mac: ~/Library/LaunchAgents/com.autopilot.trainer.plist, log out/trainer.log — remove it once GitHub runs it). Sources: Know Your Meme RSS, Google News trend searches, YouTube Shorts (when YT_API_KEY). One Groq call, ~1,500 tokens, reasoning_effort low. Stores settings.training (findings, ideas, playbook history, runs with tokens) and settings.playbook. Owner can restore an old playbook from the tab. scout.py is now a helper module (scout.yml removed).

- First-hand video research (owner request 2026-12-14; owner wanted an Instagram scrolling/scraping bot: declined, account-ban risk + project rule). `factory/watcher.py`: YouTube Shorts found via Data API and watched by Gemini from the public URL (auto-picks newest Flash model); Instagram top reels for #ps2 #ps2cutscene #ps2edit #ps2aesthetic via the official Graph API hashtag search, file fetched from media_url, analysed inline, deleted. Breakdowns are the agent's primary evidence; findings must cite a real item.
- Live visualizer in the Training tab: trainer writes settings.training_live (step, now-watching, event log, full intake list with status); control room polls every 3 s while running.
- Kaggle status parsing fixed (a CLI hiccup was misread as ERROR). Quality test still queued as of 12:25.

- Kaggle quality test PASSED (2026-12-14, v3): Wan 2.2 TI2V-5B on 2x T4, float16 (T4 has no real bf16 -> OOM with bf16), text encoder on cuda:1 then freed, transformer+VAE on cuda:0 (cpu offload got the process killed for RAM). 704x480, 81 frames (3.4 s) in 669 s; whole job ~16 min incl. downloads. First run queued ~1 h 40 min, later runs started within minutes. Output: moody human character, convincing early-2000s cutscene mood, slightly too realistic; turn-to-camera weak.
- `factory/finish.py`: finishing pass (9:16 black canvas, 4:3 picture, top text, deadpan subtitle at ~1.6 s, slow 1.25x + 3 s hold, PS2-ish grade: 480x360 detail, 5-bit colour, glow, grain; ambient pad). Sample: out/finished-test.mp4 (7.2 s).
- Next: production GPU job (batch of 3 prompts per Kaggle run to load models once; 121 frames), cast bible for consistent original characters, stronger "turns toward the camera" prompting.

- 2026-12-18: owner rejected the Kaggle clip ("no scenes", too slow). Owner approved switching to blocky multi-shot story reels ("In this town..." format, trend started on TikTok 2026-11-13). Kaggle/Wan route parked.
- `factory/town.py` + `factory/cutscene/town.html`/`town.mjs`: original toy-style cast (dex, mira, gus, nana, kai, boss), sets (street, room, class, party), actions (walk, run, talk, yell, laugh, shock, cry, wave, point, facepalm, shrug, dance, sit, fall, stare, slam), cameras (wide, medium, close, low, high, full, over-the-shoulder; push/orbit/shake), word-by-word captions, edge-tts narration per shot, generated music-box bed. No Roblox logos/avatars/assets. ~45-60 s to render a 23 s reel on the Mac, no GPU. Sample: out/town-test.mp4.
- Next: LLM writes story JSON (shot list) from trends; more sets; swap into main.py fill.

- 2026-12-18: owner: voice must be funnier, stories must be funny/clever/unhinged with plot twists. Built `factory/writers_room.py` (pitch 12 -> harsh judge -> script -> punch-up with 5 alternative endings; comedy brief: relatable feeling pushed to an extreme, never random; 2 twists; deadpan narrator) and `factory/gold_stories.py` (6 hand-written episodes: you too, last one to laugh, left on read, same, snooze, copy the dancer) = quality bar + first backlog. Groq gpt-oss-120b writes OK-not-great comedy; switch writer to Gemini when GEMINI_API_KEY exists. Voices: deep deadpan narrator + pitched cartoon cast voices; generated sfx (boom, ding, scratch, whoosh, crickets; music cuts on scratch/crickets). Groq Orpheus expressive TTS (laughs/sighs) needs owner to accept terms in the Groq console.

- 2026-12-18 RESEARCH (real data, YouTube public pages): owner called the comedy episodes "shit" (not funny, boring voice, weak music) and asked for training on real viral reels. Top "In this town" shorts: "You Are Not Allowed To Speak" 6.9M (43 s, Gneef), "Every Door Has a Line of Salt" 6.4M (65 s, Phito), "Never Open Your Mouth In This Town" 3.3M (136 s), "Nobody Wants To Be Eaten" 1.1M, siren 1.0M, "Say Someone's Name And They Appear" 0.96M. Findings: the hits are NOT comedy; they are eerie/emotional one-rule mystery stories (creepy rule, missing people, monster, emotional or horror twist), first-person narration ("my first morning", "my dad didn't follow the rule"), 43-136 s, a cut every ~1.5 s, 1-3 word captions with one key word coloured, cinematic lighting (dusk, night lamps, warm interiors, red monster effects), props (signs, missing posters, doors). Captions/ASR transcripts blocked without a token; storyboard frames used instead. Instagram trial reels are available via API (trial_params.graduation_strategy MANUAL / SS_PERFORMANCE) = test on non-followers first.

- 2026-12-18 (later): owner approved rebuilding around the studied formula. Done: writers_room.py retrained (STORY brief = the formula; example = factory/gold_eerie.py "say goodnight to the woods"); town.html got night/dusk lighting, woods + town square sets, mom/dad/creature ("thing", glowing eyes), red/flash/dark effects, 1-3 word captions with coloured *key* words; town.py: one young storyteller voice (Brian +12%), generated dark score (drone, heartbeat, bells, rising), riser + hit on reveals. Sample: out/ep-goodnight.mp4 (57 s, 20 shots, ~2 min to render).
- Control room: claude.ai artifacts block connections to other servers, so the artifact can never be live. All sample data removed. The live site runs from `Open control room.command` (local server on 127.0.0.1:8787). Host it for free on GitHub Pages at the GitHub step.
- Research agent: YouTube's robots.txt disallows /results and /youtubei/ for bots, so automatic scrolling must use the official YouTube Data API (YT_API_KEY). scout.py queries now target "in this town" story reels; trainer ideas now = rule/price/twist/ending. Today's real research (7 videos, 6 findings, new playbook) saved to settings.training/playbook. Deep script study = Claude in Chrome on request.

- 2026-12-18 (evening): owner: no music heard, voice not funny/high-pitched, visuals not Roblox-like enough, video mundane. Fixed: music was 55-110 Hz drone (inaudible on phones) -> factory/sound.py eerie track (A-minor music-box arpeggio, pad, ticking clock, kick with click, builds after 55%), loudnorm -24 LUFS under voice -15. Voice: GuyNeural +20%, pitched up 1.38x with timing kept (PITCH_UP in town.py). Characters rebuilt: rounded bodies/heads (RoundedBoxGeometry), hairstyles (spiky, swoop, neat, ponytail, long, curly, bun, cap), big expressive decal faces (incl. scared), new acts scared/look/creep, livelier walk/talk. Editing: zoom punch on every caption, whip transitions, constant camera drift, hit zoom. SFX: knock, sting, gasp, auto footsteps, whoosh on place changes. YT_API_KEY works; trainer learns from YouTube numbers when no Gemini key (12 Shorts per run; LLM_MODEL default now gpt-oss-120b because the line vanished from .env).

## Notes for later steps (decided while building step 2)
- Captions are drawn as PNG frames with Pillow (Homebrew ffmpeg has no libass/drawtext), so rendering is the same locally and on GitHub.
- Free tier checked 2026-12-13: 0.5 GB database, 1 GB storage, 50 MB per upload, 5 GB egress a month, pauses after 7 idle days (the daily factory keeps it awake).
- Egress budget: keep reels around 8 to 10 MB. The publisher downloads each file once and uploads to YouTube and TikTok from the runner; only Instagram fetches the public URL.
- "Another" sets `status=regenerating`. Step 3 adds a Postgres trigger using `pg_net` (token kept in Supabase Vault) that calls GitHub `workflow_dispatch`, so no extra server is needed. The factory rewrites the same row and bumps `version`.
- Retry sets a failed row back to `approved`; the publisher must skip platforms whose `*_state` is already `posted`.
- Delete videos through the Storage API in the publisher (Supabase blocks deleting `storage.objects` with SQL), then set `video_deleted_at`.

## Status 2026-12-20: posting + phone tracking built
- factory/publisher.py: posts APPROVED reels at their time via official APIs (YouTube containsSyntheticMedia, TikTok is_aigc, Instagram trial reels; caption says "Made with AI"). Skips platforms without keys. Writes settings.activity + settings.platforms.
- main.py fill/regen now make "In this town" story reels (writers_room + town), shrunk under 50 MB.
- Workflows: agent.yml (every 15 min: post, then scroll trends), factory.yml (daily, 150 min), site.yml (control room on GitHub Pages). Repo should be public so Actions minutes are free (no secrets in the repo).
- Control room: new Live tab (default), home-screen app (manifest + icons).
- Waiting on owner: GitHub account, then YouTube / Instagram / TikTok setup (setup/2-phone-and-posting.md).
