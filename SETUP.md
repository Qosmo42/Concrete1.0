# Internship Bot – setup

**What it does:** every 30 minutes it searches Internshala, Unstop, LinkedIn, Indeed, Naukri and Google Jobs
for data science / ML / GenAI / Python internships that are **remote** or in **MP cities**. Each match comes to
your Telegram with **✅ Apply / ❌ Skip** buttons.

| Site | When you tap ✅ Apply |
|---|---|
| Internshala | Bot fills the cover letter + questions and **submits for you** |
| Unstop, LinkedIn, Indeed, Naukri, company sites | Bot sends a **custom cover letter + direct link**, and you finish in about 1 minute |

LinkedIn, Naukri and Indeed ban accounts that use bots, so the bot never logs in to them.
It doesn't need your Claude plan. Cover letters use Google Gemini's free API (optional).

---

## Step 1: Make your Telegram bot (2 min)
1. In Telegram, open **@BotFather** → send `/newbot` → choose any name → copy the **token**.
2. *(Optional, better letters)* Get a free Gemini key: https://aistudio.google.com/apikey

## Step 2: Edit `config.yaml`
Fill in `name`, `college`, `email`, `github`, `linkedin`, and **1–3 real projects**. Projects make the
cover letters much stronger. Your skills and cities are already filled in.

## Step 3: Test on your PC
```powershell
cd internship-bot
pip install -r requirements.txt
python -m playwright install chromium
copy .env.example .env      # then open .env and paste your token
python bot.py --dry         # just prints matches, no Telegram
python bot.py login         # a browser opens: YOU log in to Internshala, then press Enter
python bot.py               # starts the bot. Open your bot in Telegram and send /start
```
**First Internshala applies:** set `internshala_submit: false` in config.yaml. The bot then fills the form and
sends you a screenshot without submitting. When the screenshots look right, set it back to `true`.

Telegram commands: `/search` (search now) · `/status` · `/applied` · `/pause` · `/resume`

---

## Step 4: Keep it running 24/7 (pick ONE)

### Option A (best): Oracle Cloud Always Free server
Instant button replies and truly always on, for ₹0. Signup asks for a card only to verify you, and it doesn't charge it.
1. Sign up at https://www.oracle.com/cloud/free/ → **Create a VM instance** → image **Ubuntu 22.04/24.04**,
   shape **VM.Standard.A1.Flex (Always Free)** → download the SSH key → Create.
2. From your PC, copy the bot folder and your session:
   ```powershell
   scp -i KEY.key -r internship-bot ubuntu@SERVER_IP:/home/ubuntu/
   ```
3. On the server:
   ```bash
   ssh -i KEY.key ubuntu@SERVER_IP
   cd internship-bot && sudo apt update && sudo apt install -y python3-venv
   python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
   .venv/bin/python -m playwright install --with-deps chromium
   sudo cp deploy/internship-bot.service /etc/systemd/system/
   sudo systemctl enable --now internship-bot
   journalctl -u internship-bot -f      # watch logs
   ```
   It restarts by itself after crashes or reboots.

### Option B (no card): GitHub Actions
Runs every 15 min for free. Button taps are handled on the next run, so expect a 15–30 min delay.
1. Create a **public** GitHub repo and push this folder (`.gitignore` keeps `.env`, your session and state out).
   A public repo has unlimited free minutes. Your personal details go in secrets, not the code.
2. Repo → Settings → Secrets and variables → Actions → add:
   - `TELEGRAM_TOKEN`: your bot token
   - `GEMINI_API_KEY`: optional
   - `CONFIG_YAML`: paste your whole filled-in config.yaml (keeps your name and email private)
   - `INTERNSHALA_SESSION`: output of this PowerShell command:
     ```powershell
     [Convert]::ToBase64String([IO.File]::ReadAllBytes("internshala_session.json")) | Set-Clipboard
     ```
3. Actions tab → enable workflows → run **internship-bot** once → send `/start` to your bot.

GitHub pauses scheduled workflows after 60 days without repo activity. It emails you first, and one click re-enables it.

---

## Good to know
- **Internshala session expires** every few weeks. The bot tells you, so run `python bot.py login` again (and update
  the file on the server or the secret).
- The bot **never guesses** answers it doesn't know (links, numbers, yes/no about you). It stops and sends you the link.
- To tune results, edit `search_terms`, `cities`, `exclude_title` and `min_match_score` in config.yaml.
- Keep `.env` and `internshala_session.json` private. Anyone with them can use your bot or your Internshala account.
