"""
Send a WhatsApp message and/or file through WhatsApp Web in the automation browser.
First time: scan the QR code once in that window; the session is kept afterwards.
WhatsApp changes its page often -- if a selector stops matching, inspect it (F12) and update.
"""
import os
import re
import subprocess
import time
from urllib.parse import quote

import config

SEARCH = ["div[contenteditable='true'][data-tab='3']", "#side div[contenteditable='true']",
          "div[role='textbox'][contenteditable='true']"]
COMPOSE = ["footer div[contenteditable='true']", "div[contenteditable='true'][data-tab='10']"]
TICKS = "span[data-icon='msg-check'], span[data-icon='msg-dblcheck'], span[data-icon='msg-time']"


def _first(driver, selectors, timeout=30, clickable=False):
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support import expected_conditions as EC
    from selenium.webdriver.support.ui import WebDriverWait
    end = time.time() + timeout
    last = None
    while time.time() < end:
        for s in selectors:
            try:
                cond = EC.element_to_be_clickable if clickable else EC.presence_of_element_located
                return WebDriverWait(driver, 1.5).until(cond((By.CSS_SELECTOR, s)))
            except Exception as e:
                last = e
    raise last or TimeoutError("element not found")


def _digits(phone):
    d = re.sub(r"\D", "", phone or "")
    d = d.lstrip("0")
    if len(d) == 10:
        d = config.DEFAULT_COUNTRY_CODE + d
    return d if 11 <= len(d) <= 15 else None


def _send_via_chrome(contact, number, message, account):
    """Uses the user's REAL Chrome profile (already logged in to WhatsApp Web): open the chat with the text
    pre-filled, wait for it to load, press Enter."""
    from skills.app_control import open_website
    url = f"https://web.whatsapp.com/send?phone={number}&text={quote(message)}"
    res = open_website(url, browser="chrome", account=account)
    if not res["success"]:
        return res
    time.sleep(config.WHATSAPP_LOAD_SECONDS)
    try:
        import pyautogui
        pyautogui.press("enter")
    except Exception as e:
        return {"success": False, "error": f"Opened the chat but couldn't press Enter: {e}"}
    who = contact or number
    return {"success": True, "contact": who, "unverified": True,
            "output": f"Opened the chat with {who} in Chrome and pressed Enter to send. I can't see delivery, "
                      "so the user should glance at WhatsApp to confirm"}


def _clipboard(text):
    """Put text on the Windows clipboard (handles any language)."""
    if os.name != "nt":
        raise RuntimeError("clipboard helper is Windows-only")
    subprocess.run(["powershell", "-NoProfile", "-Command", "Set-Clipboard -Value $env:ASSISTANT_CLIP"],
                   env=dict(os.environ, ASSISTANT_CLIP=text), check=True, timeout=15,
                   creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def _focus_whatsapp_window(timeout=30):
    """True once a window titled WhatsApp exists (and is brought forward), False if none appears, None if unknown."""
    try:
        import pygetwindow as gw
    except Exception:
        time.sleep(min(timeout, 10))
        return None
    end = time.time() + timeout
    while time.time() < end:
        wins = [w for w in gw.getWindowsWithTitle("WhatsApp") if w.title]
        if wins:
            try:
                wins[0].activate()
            except Exception:
                pass                       # pygetwindow raises even when activation worked
            return True
        time.sleep(1)
    return False


def _send_via_search(contact, message, account):
    """The user's own procedure: open Chrome (right profile) -> WhatsApp Web -> search the person -> message."""
    from skills.app_control import open_website
    res = open_website("https://web.whatsapp.com", browser="chrome", account=account)
    if not res["success"]:
        return res
    t0 = time.time()
    found = _focus_whatsapp_window(30)
    if found is False:
        return {"success": False, "error": "WhatsApp Web didn't open in Chrome."}
    time.sleep(max(5, config.WHATSAPP_LOAD_SECONDS - (time.time() - t0)))      # let the chat list load
    try:
        import pyautogui
        pyautogui.hotkey("ctrl", "alt", "/")              # WhatsApp Web: focus "search chat list"
        time.sleep(0.8)
        _clipboard(contact)
        pyautogui.hotkey("ctrl", "v")
        time.sleep(2.0)                                   # results appear
        pyautogui.press("enter")                          # open the top result; the message box gets focus
        time.sleep(1.5)
        _clipboard(message)
        pyautogui.hotkey("ctrl", "v")
        time.sleep(0.5)
        pyautogui.press("enter")
    except Exception as e:
        return {"success": False, "error": f"Couldn't drive WhatsApp Web: {str(e)[:120]}"}
    return {"success": True, "contact": contact, "unverified": True,
            "output": f"Opened WhatsApp Web in Chrome, searched for {contact}, opened the top result and pressed Enter "
                      "to send. I can't see which chat it picked or whether it went through, so the user should "
                      "glance at WhatsApp"}


def send_whatsapp(contact=None, message=None, file_path=None, phone=None, account=None):
    if not (contact or phone):
        return {"success": False, "error": "Who should I send it to?"}
    if not file_path:
        number = _digits(phone)
        if phone and not number:
            return {"success": False, "error": f"'{phone}' doesn't look like a valid WhatsApp number."}
        if not message:
            return {"success": False, "error": "What should the message say?"}
        if number:
            return _send_via_chrome(contact, number, message, account)
        return _send_via_search(contact, message, account)
    contact = contact or phone
    if file_path and not os.path.isfile(file_path):
        return {"success": False, "error": f"I can't find the file {file_path}."}
    try:
        from selenium.webdriver.common.by import By
        from selenium.webdriver.common.keys import Keys
        from skills.browser_session import get_driver
        driver = get_driver()
        if "web.whatsapp.com" not in (driver.current_url or ""):
            driver.get("https://web.whatsapp.com")
        try:
            search = _first(driver, SEARCH, timeout=45)
        except Exception:
            return {"success": False, "error": "WhatsApp Web isn't ready - scan the QR code in the automation "
                                               "browser window, then try again."}
        search.click()
        search.send_keys(Keys.CONTROL, "a")
        search.send_keys(contact)
        time.sleep(2)
        search.send_keys(Keys.ENTER)
        time.sleep(2)
        before = len(driver.find_elements(By.CSS_SELECTOR, TICKS))

        if file_path:
            _first(driver, ["span[data-icon='plus']", "span[data-icon='attach-menu-plus']",
                            "div[title='Attach']"], timeout=10, clickable=True).click()
            time.sleep(1)
            inputs = driver.find_elements(By.CSS_SELECTOR, "input[type='file']")
            target = next((i for i in inputs if (i.get_attribute("accept") or "") in ("*", "")), inputs[0] if inputs else None)
            if target is None:
                return {"success": False, "error": "I couldn't find WhatsApp's attach button."}
            target.send_keys(os.path.abspath(file_path))
            _first(driver, ["span[data-icon='send']", "div[aria-label='Send']"], timeout=20, clickable=True).click()
            time.sleep(2)
        if message:
            box = _first(driver, COMPOSE, timeout=10)
            box.click()
            box.send_keys(message)
            box.send_keys(Keys.ENTER)

        time.sleep(4)
        after = len(driver.find_elements(By.CSS_SELECTOR, TICKS))
        if after > before:
            return {"success": True, "output": f"Sent to {contact}", "contact": contact}
        return {"success": False, "contact": contact,
                "error": "I tried to send it but couldn't confirm it went through - please check WhatsApp."}
    except Exception as e:
        return {"success": False, "contact": contact, "error": f"WhatsApp failed: {str(e).splitlines()[0][:150]}"}
