"""
Open apps, websites and scripts. Windows-first.

Apps are found in this order: browsers (known install paths + registry) ->
built-in Windows apps -> PATH -> Start Menu shortcuts -> every app Windows lists
in the Start menu (incl. Microsoft Store apps) -> ShellExecute. A launch is only
reported as success if Windows accepted it.
"""
import difflib
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import time
import webbrowser
from functools import lru_cache
from urllib.parse import quote_plus

IS_WIN = os.name == "nt"
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)

SYSTEM_APPS = {
    "notepad": "notepad.exe", "calculator": "calc.exe", "calc": "calc.exe", "paint": "mspaint.exe",
    "cmd": "cmd.exe", "command prompt": "cmd.exe", "terminal": "wt.exe", "powershell": "powershell.exe",
    "task manager": "taskmgr.exe", "file explorer": "explorer.exe", "explorer": "explorer.exe",
    "files": "explorer.exe", "settings": "ms-settings:", "control panel": "control.exe",
    "snipping tool": "snippingtool.exe", "word": "winword.exe", "excel": "excel.exe",
    "powerpoint": "powerpnt.exe", "outlook": "outlook.exe", "spotify": "spotify:",
    "vscode": "code", "vs code": "code", "visual studio code": "code", "code": "code",
}
SITE_ALIASES = {
    "youtube": "https://www.youtube.com", "whatsapp": "https://web.whatsapp.com",
    "whatsapp web": "https://web.whatsapp.com", "gmail": "https://mail.google.com",
    "google": "https://www.google.com", "github": "https://github.com", "chatgpt": "https://chatgpt.com",
    "claude": "https://claude.ai", "gemini": "https://gemini.google.com", "drive": "https://drive.google.com",
    "google drive": "https://drive.google.com", "maps": "https://maps.google.com",
    "linkedin": "https://www.linkedin.com", "instagram": "https://www.instagram.com",
    "twitter": "https://x.com", "x": "https://x.com", "netflix": "https://www.netflix.com",
    "amazon": "https://www.amazon.in", "flipkart": "https://www.flipkart.com",
    "wikipedia": "https://www.wikipedia.org", "stackoverflow": "https://stackoverflow.com",
}
BROWSERS = {
    "chrome": (r"%ProgramFiles%\Google\Chrome\Application\chrome.exe",
               r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe",
               r"%LocalAppData%\Google\Chrome\Application\chrome.exe"),
    "edge": (r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe",
             r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
    "firefox": (r"%ProgramFiles%\Mozilla Firefox\firefox.exe",
                r"%ProgramFiles(x86)%\Mozilla Firefox\firefox.exe"),
    "brave": (r"%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe",
              r"%LocalAppData%\BraveSoftware\Brave-Browser\Application\brave.exe"),
}
BROWSER_EXE = {"chrome": "chrome.exe", "edge": "msedge.exe", "firefox": "firefox.exe", "brave": "brave.exe"}


def _ok(msg, **extra):
    return {"success": True, "output": msg, **extra}


_IGNORE = {"conhost.exe", "cmd.exe", "powershell.exe", "wmiprvse.exe", "backgroundtaskhost.exe", "searchhost.exe",
           "runtimebroker.exe", "svchost.exe", "dllhost.exe", "smartscreen.exe", "python.exe", "pythonw.exe"}


def _procs():
    try:
        import psutil
        return {p.pid: (p.info["name"] or "").lower() for p in psutil.process_iter(["name"])}
    except Exception:
        return None


def _opened(name, before, wait=4.0):
    """Did launching really start something? New process, or a matching one already running."""
    if before is None:
        return True                                         # can't check; assume the launch call was enough
    tokens = [t for t in re.split(r"\W+", (name or "").lower()) if len(t) > 2]
    end = time.time() + wait
    while time.time() < end:
        now = _procs() or {}
        if any(pid not in before and n not in _IGNORE for pid, n in now.items()):
            return True
        if any(t in n for n in now.values() for t in tokens):
            return True
        time.sleep(0.4)
    return False


def _launched(name, label=None):
    return _ok(f"Opened {label or name}") if _opened(name, _launched.before) else _ok(
        f"Sent the request to open {label or name}, but I couldn't confirm it actually opened", unconfirmed=True)


def _fail(msg):
    return {"success": False, "error": msg}


# ------------------------------------------------------------------ helpers
def best_match(query, names):
    """Fuzzy-pick the name that best matches what the user said."""
    q = re.sub(r"[^a-z0-9 ]", "", (query or "").lower()).strip()
    if not q:
        return None
    low = {n: re.sub(r"[^a-z0-9 ]", "", n.lower()).strip() for n in names}
    for n, l in low.items():
        if l == q:
            return n
    starts = [n for n, l in low.items() if l.startswith(q)]
    if starts:
        return min(starts, key=len)
    tokens = q.split()
    contains = [n for n, l in low.items() if all(t in l for t in tokens)]
    if contains:
        return min(contains, key=len)
    close = difflib.get_close_matches(q, list(low.values()), n=1, cutoff=0.75)
    if close:
        return next(n for n, l in low.items() if l == close[0])
    return None


def _registry_app_path(exe):
    if not IS_WIN:
        return None
    try:
        import winreg
        for hive in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
            try:
                with winreg.OpenKey(hive, rf"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{exe}") as k:
                    return winreg.QueryValue(k, None)
            except OSError:
                continue
    except Exception:
        pass
    return None


def find_browser(name):
    key = (name or "chrome").lower().replace("google ", "").replace("microsoft ", "").strip()
    if key not in BROWSERS:
        return None
    for p in BROWSERS[key]:
        p = os.path.expandvars(p)
        if os.path.exists(p):
            return p
    return _registry_app_path(BROWSER_EXE[key]) or shutil.which(BROWSER_EXE[key])


EMAIL_RE = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


def _chrome_root():
    return os.path.join(os.environ.get("LOCALAPPDATA", ""), "Google", "Chrome", "User Data")


def chrome_profiles():
    """{folder: {'name': str, 'emails': set}} for every Chrome profile on this PC."""
    root, out = _chrome_root(), {}
    try:
        with open(os.path.join(root, "Local State"), encoding="utf-8") as f:
            cache = json.load(f)["profile"]["info_cache"]
    except Exception:
        cache = {}
    for folder, meta in cache.items():
        email = str(meta.get("user_name", "")).lower()
        out[folder] = {"name": meta.get("gaia_name") or meta.get("name") or folder, "emails": {email} if email else set()}
    try:
        for folder in os.listdir(root):
            if folder == "Default" or folder.startswith("Profile "):
                out.setdefault(folder, {"name": folder, "emails": set()})
    except OSError:
        pass
    for folder, info in out.items():                       # also read the profile's own settings (non-synced ones)
        try:
            with open(os.path.join(root, folder, "Preferences"), encoding="utf-8") as f:
                prefs = json.load(f)
            for acc in prefs.get("account_info", []) or []:
                if acc.get("email"):
                    info["emails"].add(acc["email"].lower())
            svc = (prefs.get("google", {}) or {}).get("services", {}) or {}
            for key in ("last_username", "last_signed_in_username"):
                if svc.get(key):
                    info["emails"].add(str(svc[key]).lower())
        except Exception:
            continue
    return out


def chrome_profile_for(account):
    """Folder name (e.g. 'Profile 2') of the Chrome profile signed in as this email/name, or None."""
    acc = (account or "").lower().strip()
    if not acc:
        return None
    profiles = chrome_profiles()
    for folder, info in profiles.items():
        if acc in info["emails"]:
            return folder
    for folder, info in profiles.items():
        if acc in str(info["name"]).lower() or any(acc in e for e in info["emails"]):
            return folder
    return None


@lru_cache(maxsize=1)
def _start_menu_shortcuts():
    roots = [os.path.expandvars(r"%ProgramData%\Microsoft\Windows\Start Menu\Programs"),
             os.path.expandvars(r"%AppData%\Microsoft\Windows\Start Menu\Programs")]
    found = {}
    for root in roots:
        for path in glob.glob(os.path.join(root, "**", "*.lnk"), recursive=True):
            found[os.path.splitext(os.path.basename(path))[0]] = path
    return found


@lru_cache(maxsize=1)
def _start_apps():
    try:
        out = subprocess.run(["powershell", "-NoProfile", "-Command", "Get-StartApps | ConvertTo-Json -Compress"],
                             capture_output=True, text=True, timeout=25, creationflags=NO_WINDOW).stdout
        data = json.loads(out)
        if isinstance(data, dict):
            data = [data]
        return {d["Name"]: d["AppID"] for d in data if d.get("Name") and d.get("AppID")}
    except Exception:
        return {}


def normalize_url(text):
    t = (text or "").strip()
    low = re.sub(r"^(open|go to|visit)\s+", "", t.lower()).strip()
    if low in SITE_ALIASES:
        return SITE_ALIASES[low]
    if re.match(r"^[a-z][a-z0-9+.-]*://", t):
        return t
    if re.match(r"^[\w-]+(\.[\w-]+)+(/.*)?$", t):
        return "https://" + t
    return "https://www.google.com/search?q=" + quote_plus(t)


# -------------------------------------------------------------------- tools
def open_app(name, account=None):
    if not IS_WIN:
        return _fail("Opening apps is only set up for Windows.")
    mail = EMAIL_RE.search(name or "")
    if mail:                                                   # "chrome in me@gmail.com" typed as the app name
        account, name = account or mail.group(0), re.sub(r"\b(in|with|for|using)\b", "", (name or "").replace(mail.group(0), "")).strip()
    base = re.sub(r"\b(the|app|application|program|google|microsoft)\b", "", (name or "").lower()).strip()
    if account and base in BROWSERS:
        return open_website(None, browser=base, account=account)
    key = re.sub(r"\b(the|app|application|program)\b", "", (name or "").lower()).strip()
    if not key:
        return _fail("Which app should I open?")
    _launched.before = _procs()
    try:
        if key in BROWSERS or key == "google chrome" or key == "microsoft edge":
            exe = find_browser(key)
            if exe:
                subprocess.Popen([exe])
                return _launched(key, name)
        target = SYSTEM_APPS.get(key)
        if target:
            if target == "code":
                subprocess.Popen(["cmd", "/c", "code"], creationflags=NO_WINDOW)
            else:
                os.startfile(target)
            return _launched(key, name)
        exe = shutil.which(key) or shutil.which(key + ".exe")
        if exe:
            subprocess.Popen([exe])
            return _launched(key, name)
        shortcuts = _start_menu_shortcuts()
        m = best_match(key, shortcuts)
        if m:
            os.startfile(shortcuts[m])
            return _launched(key, m)
        apps = _start_apps()
        m = best_match(key, apps)
        if m:
            subprocess.Popen(["explorer.exe", f"shell:AppsFolder\\{apps[m]}"])
            return _launched(key, m)
        os.startfile(key)                                  # last resort: Windows "Run" behaviour
        return _launched(key, name)
    except OSError:
        return _fail(f"I couldn't find an app called '{name}' on this PC.")
    except Exception as e:
        return _fail(f"Couldn't open {name}: {e}")


def open_website(url=None, browser=None, account=None):
    if url and EMAIL_RE.fullmatch(str(url).strip()):          # an email is an ACCOUNT, not something to search
        account, url = account or str(url).strip(), None
    target = normalize_url(url) if url else None
    note = ""
    try:
        b = (browser or "").lower().replace("google ", "").replace("microsoft ", "").strip()
        use = b or ("chrome" if account else "")
        if use in BROWSERS:
            exe = find_browser(use)
            if exe:
                cmd = [exe]
                if account and use == "chrome":
                    profile = chrome_profile_for(account)
                    if profile:
                        cmd.append(f"--profile-directory={profile}")
                    else:
                        seen = ", ".join(f"{i['name']} ({', '.join(sorted(i['emails'])) or 'no email'})"
                                         for i in chrome_profiles().values()) or "none"
                        note = (f" (I couldn't match a Chrome profile to {account}, so Chrome may ask which profile to "
                                f"use. Profiles I can see: {seen})")
                if target:
                    cmd.append(target)
                subprocess.Popen(cmd)
                return _ok((f"Opened {target}" if target else f"Opened Chrome for {account or 'you'}") + note)
        webbrowser.open(target or "https://www.google.com")
        return _ok(f"Opened {target or 'the browser'}")
    except Exception as e:
        return _fail(f"Couldn't open the website: {e}")


def open_in_vscode(path):
    from skills.files import resolve_path
    p = resolve_path(path)
    try:
        subprocess.Popen(["cmd", "/c", "code", p] if IS_WIN else ["code", p], creationflags=NO_WINDOW)
        return _ok(f"Opened {p} in VS Code", file_path=p if os.path.isfile(p) else None)
    except Exception as e:
        return _fail(f"Couldn't open VS Code: {e}")


def run_script(path):
    from skills.files import resolve_path
    p = resolve_path(path)
    if not os.path.isfile(p):
        return _fail(f"I can't find the script {path}")
    try:
        r = subprocess.run([sys.executable, p], capture_output=True, text=True, timeout=60,
                           cwd=os.path.dirname(p), creationflags=NO_WINDOW)
        if r.returncode == 0:
            return _ok((r.stdout or "(no output)")[-1500:])
        return _fail("The script failed: " + (r.stderr or "unknown error")[-400:])
    except subprocess.TimeoutExpired:
        return _fail("The script ran longer than 60 seconds, so I stopped it.")
    except Exception as e:
        return _fail(str(e))
