# 💕 FLAMES Love Calculator: Telegram bot

A premium, anime-themed **FLAMES** relationship game for Telegram. Two names in, an animated anime-couple
result card out, with a looping **10-colour heart animation** running through every screen.

English 🇬🇧 and Tamil 🇮🇳 · Python 3.11 · python-telegram-bot 21 · Pillow · SQLite · async · Render-ready

---

## What the user experiences

| Screen | Artwork (all different, all animated) |
|---|---|
| `/start` welcome | couple under the moon, pulsing multi-colour heart |
| 💖 Play → first name | `play` / `first` scenes (blushing girl with a "?") |
| second name | `second` scene (shy boy with a "?") |
| loading (8 animated frames) | `calc` (magnifier over a heart) then `loading` (ring of orbiting colour-changing hearts) |
| result | **generated animated card**: category artwork + names + % + `@bot` |
| Friends / Lovers / Affection / Marriage / Enemies / Siblings | cute friends, romantic couple, blushing couple, bride & groom, glaring rivals, brother & sister |
| How to play / About / Daily / Stats | their own scenes |

The whole bot is **one message that is edited in place** (media + caption + inline keyboard), so it feels like an
app, not a command bot. Typed names are deleted to keep the chat clean.

Start menu (six buttons, small-caps labels): 💖 ᴘʟᴀʏ ꜰʟᴀᴍᴇꜱ · 🎲 ʀᴀɴᴅᴏᴍ ᴄᴏᴜᴘʟᴇ · 🌅 ᴅᴀɪʟʏ ᴄʜᴀʟʟᴇɴɢᴇ · 📊 ᴍʏ ꜱᴛᴀᴛꜱ ·
📖 ʜᴏᴡ ᴛᴏ ᴘʟᴀʏ · 🌐 ʟᴀɴɢᴜᴀɢᴇ. 🕘 Recent results are inside My Stats. Results: 🔄 ᴛʀʏ ᴀɢᴀɪɴ · 📤 ꜱʜᴀʀᴇ ʀᴇꜱᴜʟᴛ · 🏠 ʜᴏᴍᴇ.
Every screen has Back/Home/Cancel. Button labels are small caps via Unicode (`smallcaps()` in `strings.py`).

### Extra features
Daily FLAMES challenge (guess a classic pair once per day, streaks) · random couple · recent results · personal
stats & global games counter · random romantic quotes · English/Tamil (auto-picks Tamil for Tamil Telegram users) ·
**Delete my data** button.

## The FLAMES algorithm

1. Letters present in **both** names cancel one-for-one (`aaa` vs `a` cancels only one `a`); case, spaces and symbols are ignored.
2. `n` = letters left. 3. Count `n` round F-L-A-M-E-S, strike the landing letter, continue from the next, until one remains.

Unicode-aware: Tamil names are split into real letters (base + vowel sign), so `பிரியா` is compared as `பி ரி யா`.
If two names are identical (nothing would be left) all letters are counted instead.
The **compatibility %** is a deterministic fun score inside a range per outcome (e.g. Lovers 80-99, Enemies 4-35); the same
two names always give the same score, in either order.

> Example check: SURYA + PRIYA → r, y, a cancel → 4 letters left → **ENEMIES**. (The "LOVERS 92%" in the brief was just a sample layout.)

## 🎨 About the artwork and the heart animation (please read)

* **Art is original and procedural.** I can't download copyrighted anime or generate AI images, so every scene is a
  chibi-anime illustration **drawn by code** (`flames_bot/art.py`) in one consistent pink/purple pastel style. It's cute and
  consistent, not studio-quality. To use your own images/videos, drop files named like the scene into `assets/custom/`
  (`lovers.png`, `welcome.mp4`, ...); they override the built-in ones automatically. No code change needed.
* **Telegram cannot animate emoji colours.** A message's hearts can't change colour on their own, so the loop is done with
  real animation: every scene is a seamless **6-second looping MP4** where hearts float *behind* the couple and each cycles
  ❤️🧡💛💚💙💜🩷🤍🤎🩵 with eased (smoothstep) blending (no flashing). Result cards use the same engine.
  In text, hearts rotate through the same ten colours: the loading screen steps through them frame by frame and every screen
  ends with the rainbow row. These are exact in the tests.
* **Result card language:** the card image is always English/Latin (bundled fonts are Latin only, which also avoids broken
  Tamil shaping on servers without Raqm). Non-Latin names are shown in the caption instead of the image.

## Project layout

```
bot.py                  entry point (handlers wiring, bot profile, polling)
flames_bot/
  flames.py             algorithm, name cleaning, compatibility
  handlers.py           the whole UX: screens, input validation, game, daily, stats
  screens.py            one-message UI, media cache (Telegram file_ids)
  cards.py              animated result card (Pillow + ffmpeg/GIF)
  art.py  fx.py         procedural anime art + looping heart animation engine
  hearts.py             the 10-colour palette (emoji + RGB, seamless interpolation)
  strings.py            English + Tamil texts, quotes
  db.py ratelimit.py config.py data.py
  webserver.py          /healthz endpoint + keep-alive ping for Render
tools/make_assets.py    regenerates assets/scenes/*.mp4 and assets/cards/*.png
assets/                 scenes (16 mp4), card layers, OFL fonts (Pacifico, Poppins)
tests/                  49 tests (algorithm, rendering, full conversation flow)
```

## Run locally

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # put your BOT_TOKEN in it
python bot.py
python -m unittest discover -s tests          # run the tests
# optional: rebuild the artwork (needs numpy + ffmpeg)
pip install -r requirements-dev.txt && python tools/make_assets.py
```

## Deploy on Render

**Fast way (Blueprint):** push this folder to GitHub → Render dashboard **New + → Blueprint** → pick the repo → paste `BOT_TOKEN` → **Apply**.
`render.yaml` creates a free Docker web service (Docker image includes **ffmpeg**, so result cards are MP4).

**Manual way:** New + → **Web Service** → connect repo → Runtime **Docker** → Instance type **Free** → Health check path `/healthz`
→ Environment: `BOT_TOKEN` → Create.

How it works on Render:
* The bot uses long-polling. Render *web services* must open `$PORT`, so `bot.py` starts a tiny health endpoint (`/healthz`) automatically.
* Free web services sleep after ~15 min without HTTP traffic. The bot pings its own `RENDER_EXTERNAL_URL` every 10 min to stay awake
  (turn off with `KEEPALIVE=0`). For extra safety add a free monitor (UptimeRobot / cron-job.org) hitting your `.onrender.com/healthz` every 5 min.
  A **Background Worker** (paid) needs none of this: set `PORT` empty / use the same Docker image with start command `python bot.py`.
* Free plan has no persistent disk: stats, recent results and cached media reset on each deploy/restart (the game works fine).
  On a paid plan add a Disk mounted at `/var/data` and set `DB_PATH=/var/data/flames.db` (see commented lines in `render.yaml`).
* Run only **one** instance, and don't run the bot locally with the same token at the same time (Telegram allows one poller).
* Logs should show `Started as @yourbot`.

## UX safeguards

Per-user sliding-window rate limit with a 30 s temporary mute, 0.3 s double-tap guard, 6 s cooldown between games,
one running game per user, 15-min input timeout, name validation (empty, no letters, emoji-only, too long, special
characters stripped with a notice), stale-button handling, cached `file_id`s (artwork uploads once), blocked-user and
Telegram error handling with logging. Sessions are per user; the bot only plays in private chats (groups get a button to open the bot).

## Privacy

Games you play (names, result) are stored in SQLite for *Recent* and *Stats*. 📊 My Stats → **🗑 Delete my data** removes them.

Fonts: Pacifico and Poppins, SIL Open Font License (see `assets/fonts/OFL.txt`).
