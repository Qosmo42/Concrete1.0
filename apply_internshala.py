"""Internshala auto-apply with Playwright, using a login session you save once.
Best effort: if the form has a question the bot can't answer truthfully, it stops and
hands the job back to you instead of guessing."""
import time
from pathlib import Path

from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

import llm

SHOTS = Path(__file__).parent / "screenshots"


def login(session_path):
    """Opens a real browser window. YOU type your email/password; the bot only saves the cookies."""
    with sync_playwright() as p:
        try:
            b = p.chromium.launch(headless=False, channel="chrome")  # your installed Google Chrome
        except Exception:
            b = p.chromium.launch(headless=False)
        ctx = b.new_context()
        page = ctx.new_page()
        page.goto("https://internshala.com/login/student")
        print("Log in to Internshala IN THE WINDOW THAT JUST OPENED (not your normal Chrome).\n"
              "When your dashboard shows, just close that window. Waiting up to 15 min...")
        tmp = Path(str(session_path) + ".tmp")
        deadline = time.time() + 900
        while time.time() < deadline:
            time.sleep(3)
            try:
                ctx.storage_state(path=str(tmp))  # keep saving the latest cookies
                url = page.url
            except Exception:
                break  # window closed
            if "internshala.com" in url and "/login" not in url and "/registration" not in url and is_logged_in(tmp):
                break
        try:
            b.close()
        except Exception:
            pass
    if tmp.exists() and is_logged_in(tmp):
        tmp.replace(session_path)
        print(f"LOGIN SAVED and verified: {session_path}")
    else:
        print("Not logged in yet - nothing saved. Run `python bot.py login` again.")


def is_logged_in(state_file):
    """Check the saved cookies really open your Internshala dashboard."""
    import json
    import requests
    try:
        cookies = {c["name"]: c["value"] for c in json.loads(Path(state_file).read_text())["cookies"]
                   if "internshala" in c["domain"]}
        r = requests.get("https://internshala.com/student/dashboard", cookies=cookies, timeout=20,
                         headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0"})
        return r.ok and "/login" not in r.url and "logout" in r.text.lower()
    except Exception:
        return False


def _click_first(page, selectors, timeout=4000):
    for sel in selectors:
        loc = page.locator(sel).first
        try:
            loc.wait_for(state="visible", timeout=timeout)
            loc.click()
            return True
        except PWTimeout:
            continue
    return False


def apply(j, cover, cfg, session_path):
    """Returns (ok, message, screenshot_path)."""
    SHOTS.mkdir(exist_ok=True)
    shot = str(SHOTS / f"{j['id']}.png")
    submit = cfg.get("internshala_submit", True)
    with sync_playwright() as p:
        try:
            b = p.chromium.launch(headless=True)
        except Exception:
            b = p.chromium.launch(headless=True, channel="chrome")
        ctx = b.new_context(storage_state=str(session_path), viewport={"width": 1280, "height": 1600})
        page = ctx.new_page()
        try:
            page.goto(j["url"], wait_until="domcontentloaded", timeout=45000)
            time.sleep(2)
            if page.locator("text=/already applied/i").count():
                return True, "ℹ️ You had already applied to this one.", None
            if page.locator("a[href*='login'], button:has-text('Login')").first.is_visible() and \
                    not page.locator("#apply_now_button, .top_apply_now_cta").count():
                return False, "❌ Internshala session expired. Run `python bot.py login` again.", None

            if not _click_first(page, ["#apply_now_button", ".top_apply_now_cta", "button:has-text('Apply now')"]):
                page.screenshot(path=shot)
                return False, "❌ Couldn't find the Apply button (listing may be closed).", shot
            time.sleep(2)
            _click_first(page, ["button:has-text('Proceed to application')", "#continue_button",
                                "button:has-text('Proceed')"], timeout=3000)
            time.sleep(2)

            # Cover letter: Internshala uses a rich-text editor or a plain textarea
            filled = False
            for sel in ["#cover_letter_holder .ql-editor", ".ql-editor", "textarea#cover_letter",
                        "textarea[name='cover_letter']"]:
                loc = page.locator(sel).first
                if loc.count() and loc.is_visible():
                    loc.click(); loc.fill(cover); filled = True
                    break

            # Availability: pick "Yes, I am available..."
            for sel in ["label:has-text('Yes, I am available')", "#radio1"]:
                loc = page.locator(sel).first
                if loc.count() and loc.is_visible():
                    loc.click(); break

            # Extra questions (assessment textareas)
            unanswered = []
            for ta in page.locator("textarea:visible").all():
                if ta.input_value().strip():
                    continue
                name = (ta.get_attribute("name") or "") + (ta.get_attribute("id") or "")
                if "cover" in name:
                    continue
                q = ta.evaluate("el => { const c = el.closest('.form-group, .assessment_question, .question_container') || el.parentElement;"
                                " return (c ? c.innerText : '').slice(0, 500); }").strip()
                ans = llm.answer_question(cfg["profile"], j, q) if q else None
                if ans:
                    ta.fill(ans)
                else:
                    unanswered.append(q[:120] or name)
            for inp in page.locator("input[type='text']:visible, input[type='url']:visible, input[type='number']:visible").all():
                if not inp.input_value().strip():
                    unanswered.append((inp.get_attribute("placeholder") or inp.get_attribute("name") or "a field")[:120])

            page.screenshot(path=shot, full_page=True)
            if unanswered:
                return False, ("✋ Needs your input – I didn't guess these:\n• " + "\n• ".join(unanswered[:5]) +
                               f"\nOpen: {j['url']}"), shot
            if not filled:
                return False, f"✋ Couldn't find the cover-letter box. Open: {j['url']}", shot
            if not submit:
                return False, "🧪 Test mode: form filled but NOT submitted (internshala_submit: false).", shot

            if not _click_first(page, ["#submit", "input[type='submit']", "button:has-text('Submit')"]):
                return False, "❌ Couldn't find the Submit button.", shot
            time.sleep(4)
            page.screenshot(path=shot, full_page=False)
            body = page.inner_text("body").lower()
            if any(w in body for w in ("application submitted", "applied successfully", "successfully applied",
                                       "your application has been")):
                return True, f"✅ Applied: {j['title']} – {j['company']}", shot
            return True, f"🟡 Submitted, but I couldn't see a confirmation. Check 'My applications' on Internshala.", shot
        except Exception as e:
            try:
                page.screenshot(path=shot)
            except Exception:
                shot = None
            return False, f"❌ Error while applying: {e}", shot
        finally:
            b.close()
