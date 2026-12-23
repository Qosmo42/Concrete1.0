"""Internship bot: finds internships on many sites, sends them to Telegram with Apply / Skip
buttons, and applies (Internshala) or hands you a ready cover letter + link (other sites).

  python bot.py            run forever (server / PC)
  python bot.py --once     one cycle: read button taps, search, exit (GitHub Actions)
  python bot.py --dry      search once and print matches, no Telegram (testing)
  python bot.py login      log in to Internshala once and save the session
"""
import html
import json
import os
import sys
import time
from pathlib import Path

import requests
import yaml

import llm
import sources

HERE = Path(__file__).parent
STATE = HERE / "state.json"
SESSION = HERE / "internshala_session.json"


def load_env():
    f = HERE / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf8").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


load_env()
# config.local.yaml (private, git-ignored) wins over the public template config.yaml
CFG_FILE = HERE / "config.local.yaml" if (HERE / "config.local.yaml").exists() else HERE / "config.yaml"
CFG = yaml.safe_load(CFG_FILE.read_text(encoding="utf8"))
TOKEN = os.getenv("TELEGRAM_TOKEN", "")
API = f"https://api.telegram.org/bot{TOKEN}"


# ---------------- state ----------------
def load_state():
    if STATE.exists():
        return json.loads(STATE.read_text(encoding="utf8"))
    if os.getenv("STATE_SEED"):  # first cloud run: carry over memory from the PC bot
        try:
            return json.loads(os.environ["STATE_SEED"])
        except Exception as e:
            print("bad STATE_SEED:", e)
    return {"chat_id": None, "offset": 0, "seen": [], "pending": {}, "applied": [], "paused": False,
            "last_search": 0}


def save_state(s):
    s["seen"] = s["seen"][-5000:]
    keep = dict(list(s["pending"].items())[-300:])
    s["pending"] = keep
    STATE.write_text(json.dumps(s, indent=1, ensure_ascii=False), encoding="utf8")


# ---------------- telegram ----------------
def tg(method, **data):
    files = data.pop("files", None)
    try:
        r = requests.post(f"{API}/{method}", data=data if files else None, json=None if files else data,
                          files=files, timeout=70)
        return r.json()
    except Exception as e:
        print("telegram error:", e)
        return {}


def send(state, text, buttons=None):
    if not state.get("chat_id"):
        print("No chat yet. Open your bot in Telegram and send /start.")
        return
    payload = {"chat_id": state["chat_id"], "text": text[:4000], "parse_mode": "HTML",
               "disable_web_page_preview": True}
    if buttons:
        payload["reply_markup"] = {"inline_keyboard": buttons}
    tg("sendMessage", **payload)


def esc(s):
    return html.escape(s or "")


def alert(state, j, matched):
    stip = f"\n💰 {esc(j['stipend'])}" if j["stipend"] else ""
    how = "auto-apply ✅" if j["source"] == "Internshala" and CFG.get("internshala_auto_apply") else "link + cover letter"
    text = (f"🎯 <b>{esc(j['title'])}</b>\n🏢 {esc(j['company'])}\n📍 {esc(j['location'])}{stip}\n"
            f"🌐 {esc(j['source'])} · match: {esc(', '.join(matched[:6]))}\n"
            f"<a href=\"{esc(j['url'])}\">Open listing</a>\nIf you tap Apply: {how}")
    send(state, text, [[{"text": "✅ Apply", "callback_data": f"a:{j['id']}"},
                        {"text": "❌ Skip", "callback_data": f"s:{j['id']}"}]])


# ---------------- core ----------------
def run_search(state, dry=False):
    reload_cfg()
    print(time.strftime("%H:%M"), "searching...")
    jobs = sources.search_all(CFG)
    seen = set(state["seen"])
    fresh, uniq = [], set()
    for j in jobs:
        key = (j["title"].lower(), j["company"].lower())
        if j["id"] in seen or key in uniq:
            continue
        uniq.add(key)
        sc, why = sources.score(CFG, j)
        state["seen"].append(j["id"])
        if sc >= CFG.get("min_match_score", 2):
            fresh.append((sc, j, why))
    # best first, but alternate between sites so one site can't fill every alert
    fresh.sort(key=lambda x: -x[0])
    by_src = {}
    for item in fresh:
        by_src.setdefault(item[1]["source"], []).append(item)
    mixed = []
    while any(by_src.values()):
        for lst in by_src.values():
            if lst:
                mixed.append(lst.pop(0))
    fresh = mixed
    limit = CFG.get("max_alerts_per_search", 15)
    print(f"{len(jobs)} found, {len(fresh)} new matches")
    if dry:
        lines = ["| # | Site | Internship | Company | Location | Stipend |", "|---|---|---|---|---|---|"]
        for n, (sc, j, why) in enumerate(fresh, 1):
            cell = lambda s: (s or "-").replace("|", "/")[:60]
            lines.append(f"| {n} | {j['source']} | [{cell(j['title'])}]({j['url']}) | {cell(j['company'])} | "
                         f"{cell(j['location'])} | {cell(j['stipend'])} |")
        (HERE / "matches.md").write_text(f"# Internship matches ({time.strftime('%Y-%m-%d %H:%M')})\n\n"
                                         + "\n".join(lines) + "\n", encoding="utf8")
        print("Wrote matches.md")
    for sc, j, why in fresh[:limit]:
        if dry:
            print(f"[{sc}] {j['source']:11} | {j['title'][:60]} | {j['company'][:30]} | {j['location'][:40]} | {j['stipend']}")
        else:
            state["pending"][j["id"]] = j
            alert(state, j, why)
            time.sleep(0.4)
    if not dry and len(fresh) > limit:
        send(state, f"…and {len(fresh) - limit} more lower-scoring matches were skipped. "
                    f"Raise max_alerts_per_search in config.yaml to see more.")
    state["last_search"] = time.time()
    return fresh


def reload_cfg():
    global CFG
    try:
        CFG = yaml.safe_load(CFG_FILE.read_text(encoding="utf8"))
    except Exception as e:
        print("config.yaml error, keeping old config:", e)


def do_apply(state, j):
    reload_cfg()
    p = CFG["profile"]
    if p["name"] in ("", "Your Name") or p["college"].startswith("Your College"):
        state["pending"][j["id"]] = j  # keep it so you can tap Apply again later
        send(state, "✋ Your profile isn't filled in yet (name/college/projects in config.yaml), so I won't "
                    "send a cover letter. Fill it in, restart me, then tap Apply again.")
        return
    cover = llm.cover_letter(CFG["profile"], j)
    if j["source"] == "Internshala" and CFG.get("internshala_auto_apply"):
        if not SESSION.exists():
            send(state, "⚠️ Internshala login not saved yet (run <code>python bot.py login</code>). "
                        "Here is your letter instead:")
        else:
            send(state, f"⏳ Applying to <b>{esc(j['title'])}</b> at {esc(j['company'])}…")
            import apply_internshala
            ok, msg, shot = apply_internshala.apply(j, cover, CFG, SESSION)
            if shot and Path(shot).exists():
                with open(shot, "rb") as f:
                    tg("sendPhoto", chat_id=state["chat_id"], caption=msg[:1000], files={"photo": f})
            else:
                send(state, msg)
            if ok:
                state["applied"].append({"id": j["id"], "title": j["title"], "company": j["company"],
                                         "url": j["url"], "at": time.strftime("%Y-%m-%d %H:%M")})
                return
            send(state, "Here is the letter so you can finish it yourself:")
    send(state, f"📝 <b>Cover letter</b> for {esc(j['title'])} – {esc(j['company'])}\n\n<code>{esc(cover)}</code>\n\n"
                f"👉 <a href=\"{esc(j['url'])}\">Open and apply</a> (tap the letter to copy it)")
    state["applied"].append({"id": j["id"], "title": j["title"], "company": j["company"], "url": j["url"],
                             "at": time.strftime("%Y-%m-%d %H:%M"), "manual": True})


def handle_updates(state, timeout):
    res = tg("getUpdates", offset=state["offset"], timeout=timeout,
             allowed_updates=["message", "callback_query"])
    for u in res.get("result", []):
        state["offset"] = u["update_id"] + 1
        if "callback_query" in u:
            q = u["callback_query"]
            if str(q["message"]["chat"]["id"]) != str(state["chat_id"]):
                continue
            act, jid = q["data"].split(":", 1)
            j = state["pending"].pop(jid, None)
            tg("answerCallbackQuery", callback_query_id=q["id"],
               text="Applying…" if act == "a" else "Skipped")
            tg("editMessageReplyMarkup", chat_id=state["chat_id"], message_id=q["message"]["message_id"],
               reply_markup={"inline_keyboard": [[{"text": "✅ Apply chosen" if act == "a" else "❌ Skipped",
                                                   "callback_data": "x:x"}]]})
            if act == "a" and j:
                do_apply(state, j)
            elif act == "a":
                send(state, "That listing expired from memory – open the link above and apply directly.")
            save_state(state)
        elif "message" in u:
            m = u["message"]
            chat, text = m["chat"]["id"], (m.get("text") or "").strip()
            if state["chat_id"] is None and text.startswith("/start"):
                state["chat_id"] = chat
                send(state, "👋 Bot linked to this chat. I'll search every "
                            f"{CFG['search_every_minutes']} min and send matches here.\n"
                            "Commands: /search /status /applied /pause /resume")
                state["last_search"] = 0
            elif str(chat) != str(state["chat_id"]):
                tg("sendMessage", chat_id=chat, text="This bot is private.")
            elif text == "/search":
                send(state, "🔎 Searching now…")
                n = run_search(state)
                if not n:
                    send(state, "No new matches this time.")
            elif text == "/status":
                ago = int((time.time() - state["last_search"]) / 60) if state["last_search"] else "-"
                send(state, f"{'⏸ Paused' if state['paused'] else '▶️ Running'} · last search {ago} min ago\n"
                            f"Waiting for your answer: {len(state['pending'])} · Applied: {len(state['applied'])}")
            elif text == "/applied":
                rows = state["applied"][-25:]
                send(state, "\n".join(f"{'✋' if a.get('manual') else '✅'} {esc(a['title'])} – {esc(a['company'])} ({a['at']})"
                                      for a in rows) or "Nothing yet.")
            elif text == "/pause":
                state["paused"] = True; send(state, "⏸ Paused. /resume to restart.")
            elif text == "/resume":
                state["paused"] = False; send(state, "▶️ Resumed.")
            save_state(state)


def main():
    args = sys.argv[1:]
    if args[:1] == ["login"]:
        import apply_internshala
        apply_internshala.login(SESSION)
        return
    state = load_state()
    if "--dry" in args:
        state = {"seen": [], "pending": {}}
        run_search(state, dry=True)
        return
    if not TOKEN:
        sys.exit("Set TELEGRAM_TOKEN in .env (see SETUP.md)")
    every = CFG["search_every_minutes"] * 60
    if "--once" in args:
        handle_updates(state, timeout=0)
        if state["chat_id"] and not state["paused"] and time.time() - state["last_search"] > every - 120:
            run_search(state)
        save_state(state)
        return
    print("Bot running. Ctrl+C to stop.")
    while True:
        try:
            handle_updates(state, timeout=50)
            if state["chat_id"] and not state["paused"] and time.time() - state["last_search"] > every:
                run_search(state)
            save_state(state)
        except KeyboardInterrupt:
            save_state(state); break
        except Exception as e:
            print("loop error:", e); time.sleep(15)


if __name__ == "__main__":
    main()
