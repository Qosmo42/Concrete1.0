#!/usr/bin/env python3
"""Sorne: chat threads on top of continuous Claude Managed Agents sessions.
Serves a local web UI on 127.0.0.1 (default port 8765). Remote access only via `tailscale serve` + PIN."""
import hashlib, hmac, json, os, re, secrets, sqlite3, subprocess, sys, threading, time, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import anthropic
import paths, secrets_store as sec, sorne_cloud as cloud, prompts, ghapi, local_tools
HERE = str(paths.DATA); RESDIR = str(paths.RES)
PORT = int(os.environ.get("SORNE_PORT", "8765"))
ENV = dict(os.environ)
if sys.platform != "win32": ENV["PATH"] = ":".join(["/opt/homebrew/bin", "/usr/local/bin", os.path.expanduser("~/.local/bin"), "/usr/bin", "/bin", os.environ.get("PATH", "")])
CONF = {"favorites": [], "default_paths": "", "paths": {}}
_cp = os.path.expanduser("~/.config/sorne/projects.json")
if os.path.exists(_cp): CONF.update(json.load(open(_cp)))
def _secret(name, gen):
    p = os.path.join(HERE, name)
    if not os.path.exists(p): open(p, "w").write(gen()); os.chmod(p, 0o600)
    return open(p).read().strip()
TOKEN = _secret(".panel_token", lambda: secrets.token_urlsafe(16))
CFG_PATH = os.path.join(HERE, "config.json")
def load_cfg():
    try: return json.load(open(CFG_PATH)) if os.path.exists(CFG_PATH) else {}
    except Exception: return {}
def save_cfg(d):
    json.dump(d, open(CFG_PATH, "w"), indent=2)
COOKIE = hmac.new(_secret(".cookie_secret", lambda: secrets.token_hex(32)).encode(), b"nm1", hashlib.sha256).hexdigest()
FAILS, PINC = [], {"v": None, "at": 0}
def run(*a, t=60, cwd=None):
    try: return subprocess.run(a, capture_output=True, text=True, env=ENV, timeout=t, cwd=cwd)
    except Exception: return subprocess.CompletedProcess(a, 1, "", "")
def sh(*a, **k): return run(*a, **k).stdout
def keychain(name): return sec.get(name)
def get_pin():
    if time.time() - PINC["at"] > 30: PINC["v"] = keychain("sorne-remote-pin"); PINC["at"] = time.time()
    return PINC["v"]
# ---------- database ----------
LOCK = threading.RLock(); VER = [0]
CONN = sqlite3.connect(os.path.join(HERE, "threads.db"), check_same_thread=False); CONN.row_factory = sqlite3.Row
CONN.executescript("""CREATE TABLE IF NOT EXISTS projects(repo TEXT PRIMARY KEY, base TEXT DEFAULT 'main', local_path TEXT, paths TEXT, archived INTEGER DEFAULT 0, check_cmd TEXT);
CREATE TABLE IF NOT EXISTS threads(id TEXT PRIMARY KEY, repo TEXT, title TEXT, session_id TEXT, branch TEXT, pr TEXT DEFAULT '', mode TEXT DEFAULT 'turbo', model TEXT DEFAULT 'sonnet',
 cost INTEGER DEFAULT 0, status TEXT DEFAULT 'idle', diff TEXT DEFAULT '', created REAL, updated REAL, archived INTEGER DEFAULT 0, effort TEXT DEFAULT 'medium');
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, thread TEXT, kind TEXT, text TEXT, ts REAL);
CREATE TABLE IF NOT EXISTS seen(thread TEXT, eid TEXT, PRIMARY KEY(thread, eid));""")
for tbl, col in (("projects", "archived INTEGER DEFAULT 0"), ("threads", "archived INTEGER DEFAULT 0"), ("projects", "check_cmd TEXT"), ("threads", "effort TEXT DEFAULT 'medium'")):
    try: CONN.execute(f"ALTER TABLE {tbl} ADD COLUMN {col}"); CONN.commit()
    except sqlite3.OperationalError: pass
def db(sql, args=()):
    with LOCK:
        cur = CONN.execute(sql, args); CONN.commit(); return [dict(r) for r in cur.fetchall()]
def bump(): VER[0] += 1
for f in CONF["favorites"]: db("INSERT OR IGNORE INTO projects(repo) VALUES(?)", (f,))
db("UPDATE threads SET status='idle' WHERE status='running'")
def msg(tid, kind, text): db("INSERT INTO messages(thread,kind,text,ts) VALUES(?,?,?,?)", (tid, kind, text, time.time())); db("UPDATE threads SET updated=? WHERE id=?", (time.time(), tid)); bump()
# ---------- GitHub / status cache ----------
CACHE = {"repos": [], "prs": [], "status": {}}
DEMO = bool(os.environ.get("SORNE_DEMO"))  # screenshot/demo mode: fake status, no GitHub calls
def status():
    if DEMO: return {"keychain": "OK", "github": "Fine-grained", "tailscale": "Online", "url": "https://my-mac.tailnet.ts.net/"}
    st = {"keychain": "OK" if keychain(cloud.KEY) else "Missing"}
    pat = keychain("sorne-github-pat") or ""
    sp = os.path.join(HERE, ".vault_sync"); sync = open(sp).read().strip() if os.path.exists(sp) else ""
    st["github"] = ("Fine-grained" if sync == hashlib.sha256(pat.encode()).hexdigest() else "Fine-grained (Vault not updated)") if pat.startswith("github_pat_") else "Wide"
    ts = next((p for p in ("/Applications/Tailscale.app/Contents/MacOS/Tailscale", "/opt/homebrew/bin/tailscale", r"C:\Program Files\Tailscale\tailscale.exe", "/usr/bin/tailscale") if os.path.exists(p)), None)
    st["tailscale"], st["url"] = "Offline", ""
    if ts:
        try:
            d = json.loads(sh(ts, "status", "--json") or "{}")
            if d.get("BackendState") == "Running":
                st["tailscale"] = "Online" if str(PORT) in sh(ts, "serve", "status") else "Online (serve off)"; st["url"] = "https://" + d["Self"]["DNSName"].rstrip(".") + "/"
        except Exception: pass
    return st
def refresh():
    n = 0
    while not DEMO:
        try:
            repos = ghapi.repos()
            if repos: CACHE["repos"] = repos
            prs = []
            for p in db("SELECT repo FROM projects WHERE archived=0"):
                if p["repo"].startswith("local:"): continue
                for x in ghapi.sorne_prs(p["repo"]): x["repo"] = p["repo"]; prs.append(x)
            CACHE["prs"] = prs
            if n % 2 == 0: CACHE["status"] = status()
            n += 1; bump()
        except Exception: pass
        time.sleep(30)
# ---------- cloud session ----------
def agent_id(model): return cloud.agent_id(HERE, model)
def first_prompt(t, proj, text):
    paths = proj.get("paths") if proj.get("paths") is not None else CONF["paths"].get(t["repo"], CONF["default_paths"])
    return prompts.first_prompt(t["repo"], proj["base"], t["branch"], paths or "", proj.get("check_cmd") or "", text, local_path=proj.get("local_path"))
AUDIT = "[AUDIT-ONLY MODE: do not write anything, do not commit, do not push, do not open or update a PR. Only read files and answer.]\n"
def fmt_action(d, check=""):
    name = d.get("name") or d.get("type", "").split(".")[-1]; inp = d.get("input") or {}
    if name == "bash":
        c = str(inp.get("command", ""))
        is_check = (prompts.MARK_OK in c and "<<" not in c) or ("python3 /tmp/validate_narrative.py" in c and "<<" not in c)
        return "✅ Running pre-PR check" if is_check else "⌨️ " + c.replace("\n", " ")[:140]
    arg = inp.get("path") or inp.get("file_path") or inp.get("pattern") or inp.get("query") or inp.get("title") or inp.get("branch") or ""
    n = name.lower(); ic = "🔀" if "pull" in n else "✏️" if any(k in n for k in ("edit", "write", "create", "push", "update")) else "📖"
    return f"{ic} {name} {str(arg)[:100]}".strip()
def files_of(diff):
    out, cur = [], None
    for l in diff.splitlines():
        if l.startswith("diff --git"): cur = {"file": l.split(" b/")[-1], "add": 0, "del": 0}; out.append(cur)
        elif cur and l.startswith("+") and not l.startswith("+++"): cur["add"] += 1
        elif cur and l.startswith("-") and not l.startswith("---"): cur["del"] += 1
    return out
def fetch_diff(tid):
    t = db("SELECT * FROM threads WHERE id=?", (tid,))[0]; p = db("SELECT base FROM projects WHERE repo=?", (t["repo"],))
    if not t["branch"] or str(t["repo"]).startswith("local:"): return
    for _ in range(3):
        try: d = ghapi.compare_diff(t["repo"], p[0]["base"] if p else "main", t["branch"])
        except Exception: d = ""
        if d.strip(): db("UPDATE threads SET diff=? WHERE id=?", (d[:300000], tid)); return
        time.sleep(1.5)
def client(): return anthropic.Anthropic(api_key=keychain(cloud.KEY))
def turn(tid, text):
    t = db("SELECT * FROM threads WHERE id=?", (tid,))[0]; proj = db("SELECT * FROM projects WHERE repo=?", (t["repo"],))[0]; cost0 = t["cost"]
    db("UPDATE threads SET status='running' WHERE id=?", (tid,)); bump()
    try:
        c = client(); sid = t["session_id"]; prefix = AUDIT if t["mode"] == "audit" else ""
        def _allowed_roots():
            roots = []
            if proj.get("local_path"): roots.append(proj["local_path"])
            for um in db("SELECT text FROM messages WHERE thread=? AND kind='user'", (tid,)):
                roots.extend(local_tools.extract_paths(um["text"]))
            return roots
        def _run_custom(eid, name, inp):
            t_now = db("SELECT mode, diff FROM threads WHERE id=?", (tid,))[0]
            msg(tid, "action", local_tools.format_label(name, inp))
            out_txt, is_err, udiff = local_tools.execute(
                name, inp, mode=t_now["mode"], roots=_allowed_roots(),
                full_disk=bool(load_cfg().get("full_disk", False)), data_dir=HERE
            )
            if udiff:
                merged = ((t_now.get("diff") or "").rstrip() + "\n" + udiff).lstrip()[:300000]
                db("UPDATE threads SET diff=? WHERE id=?", (merged, tid)); bump()
            c.beta.sessions.events.send(sid, events=[{
                "type": "user.custom_tool_result",
                "custom_tool_use_id": eid,
                "content": [{"type": "text", "text": out_txt}],
                "is_error": is_err,
            }])
            return out_txt, is_err

        is_local_only = str(t["repo"]).startswith("local:")
        if not sid:
            pat = None if is_local_only else (keychain(cloud.PAT) or cloud.gh_token())
            aid = agent_id(t["model"])
            eff = t.get("effort") if t.get("effort") in ("low", "medium", "high", "xhigh") else "medium"
            cfg_file = "sorne-opus.json" if t["model"] == "opus" else "sorne-sonnet.json"
            mid = "claude-opus-5-5" if t["model"] == "opus" else "claude-sonnet-5-5"
            try:
                cur_a = c.beta.agents.retrieve(aid)
                desired = json.loads(open(os.path.join(RESDIR, "agents", cfg_file), encoding="utf-8").read())
                existing_names = {getattr(tx, "name", None) for tx in (cur_a.tools or [])}
                upd = {"model": {"id": mid, "effort": eff}}
                if not local_tools.LOCAL_TOOL_NAMES.issubset(existing_names):
                    upd["tools"] = desired["tools"]
                    upd["system"] = desired["system"]
                c.beta.agents.update(aid, version=cur_a.version, **upd)
            except Exception as e:
                msg(tid, "system", f"Note: could not sync agent config ({str(e)[:160]})")
            sess_kw = dict(
                agent=aid,
                environment_id=open(os.path.join(HERE, ".environment_id")).read().strip(),
                title=t["title"][:100],
                budget={"type": "limit", "max_list_cost": {"amount": "1000", "currency": "USD"}},
                initial_events=[{"type": "user.message", "content": [{"type": "text", "text": prefix + first_prompt(t, proj, text)}]}],
            )
            vp = os.path.join(HERE, ".vault_id")
            if os.path.exists(vp):
                sess_kw["vault_ids"] = [open(vp).read().strip()]
            if not is_local_only and pat:
                sess_kw["resources"] = [{"type": "github_repository", "url": f"https://github.com/{t['repo']}", "authorization_token": pat, "checkout": {"type": "branch", "name": proj["base"]}}]
            s = c.beta.sessions.create(**sess_kw)
            sid = s.id; db("UPDATE threads SET session_id=? WHERE id=?", (sid, tid))
        else:
            c.beta.sessions.events.send(sid, events=[{"type": "user.message", "content": [{"type": "text", "text": prefix + text}]}])

        seen = {r["eid"] for r in db("SELECT eid FROM seen WHERE thread=?", (tid,))}; deadline = time.time() + 1800
        pending_custom = {}   # eid -> (name, inp) when evaluated_permission is absent
        answered_custom = set()
        for ev in c.beta.sessions.events.stream(sid):
            d = ev.model_dump(mode="json"); eid = d.get("id"); ty = d.get("type", "")
            if eid in seen: continue
            if eid: db("INSERT OR IGNORE INTO seen VALUES(?,?)", (tid, eid))
            if ty == "agent.message":
                txt = "".join(b.get("text", "") for b in d.get("content", []) if isinstance(b, dict))
                if txt.strip():
                    msg(tid, "agent", txt)
                    m = re.findall(r"https://github\.com/\S+?/pull/\d+", txt)
                    if m: db("UPDATE threads SET pr=? WHERE id=?", (m[-1], tid))
            elif ty == "agent.custom_tool_use":
                name = d.get("name", ""); inp = d.get("input") or {}
                ep = d.get("evaluated_permission")
                ep_type = ep.get("type") if isinstance(ep, dict) else ep
                if ep_type == "allow":
                    _run_custom(eid, name, inp)
                    answered_custom.add(eid)
                elif ep_type == "deny":
                    msg(tid, "action", f"⛔ Local tool denied by policy: {name}")
                elif ep_type is None:
                    pending_custom[eid] = (name, inp)
            elif ty in ("agent.tool_use", "agent.mcp_tool_use"): msg(tid, "action", fmt_action(d))
            elif ty in ("agent.tool_result", "agent.mcp_tool_result"):
                s_ = json.dumps(d, ensure_ascii=False)
                if (prompts.MARK_OK in s_ and prompts.MARK_FAIL not in s_.split("echo")[-1]) or "VALIDATION OK" in s_: msg(tid, "action", "✅ Pre-PR check passed")
                elif prompts.MARK_FAIL in s_.replace("|| echo " + prompts.MARK_FAIL, "") or "links to missing" in s_ or "duplicate id" in s_ or "invalid JSON" in s_ or "invalid CSV" in s_: msg(tid, "action", "⚠️ Pre-PR check failed — the agent is fixing it")
            elif ty == "session.usage":
                try: db("UPDATE threads SET cost=MAX(cost,?) WHERE id=?", (int(d["usage"]["list_cost"]["amount"]), tid)); bump()
                except Exception: pass
            elif ty == "session.error":
                err_obj = d.get("error") or {}
                if is_local_only and err_obj.get("type") == "mcp_authentication_failed_error": continue
                msg(tid, "system", "Session error: " + json.dumps(err_obj or d, ensure_ascii=False)[:300])
            elif ty == "session.status_terminated": msg(tid, "system", "Session terminated"); break
            elif ty == "session.status_idle":
                sr = d.get("stop_reason") or {}
                if sr.get("type") == "requires_action":
                    ev_ids = list(sr.get("event_ids") or [])
                    unresolved = []
                    for rid in ev_ids:
                        if rid in answered_custom:
                            continue
                        if rid in pending_custom:
                            nm, ip = pending_custom.pop(rid)
                            _run_custom(rid, nm, ip)
                            answered_custom.add(rid)
                        else:
                            unresolved.append(rid)
                    if not unresolved:
                        continue  # all custom tool calls answered — keep streaming!
                    msg(tid, "system", "The agent is waiting for confirmation of an action blocked by policy (e.g. merge). It is not executed automatically.")
                break
            if time.time() > deadline: msg(tid, "system", "Turn timed out (30 min)"); break
    except Exception as e: msg(tid, "system", f"Error: {str(e)[:300]}")
    finally:
        try: c1 = db("SELECT cost FROM threads WHERE id=?", (tid,))[0]["cost"]; msg(tid, "cost", f"{max(c1 - cost0, 0)}|{c1}")
        except Exception: pass
        db("UPDATE threads SET status='idle' WHERE id=?", (tid,))
        try: fetch_diff(tid)
        except Exception: pass
        bump()
TR = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюя", "a b v g d e e zh z i y k l m n o p r s t u f kh ts ch sh sch _ y _ e yu ya".split()))  # transliteration for branch slugs
def slugify(t):
    w = re.findall(r"\w+", t.lower())[:4]
    return (re.sub(r"[^a-z0-9-]", "", "-".join("".join(TR.get(c, c) for c in x) for x in w))[:30].strip("-")) or "chat"
# ---------- platform helpers ----------
def open_path(path):
    if sys.platform == "darwin": run("open", path)
    elif sys.platform == "win32": os.startfile(path)  # noqa
    else: run("xdg-open", path)
def pick_folder():
    """Native folder dialog on the machine running the panel (browser mode, Windows, Linux)."""
    if sys.platform == "darwin":
        r = run("osascript", "-e", 'POSIX path of (choose folder with prompt "Choose the project folder")', t=300)
    elif sys.platform == "win32":
        ps = "Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description='Choose the project folder'; if($f.ShowDialog() -eq 'OK'){$f.SelectedPath}"
        r = run("powershell", "-NoProfile", "-Command", ps, t=300)
    else:
        r = run(sys.executable, "-c", "import tkinter,tkinter.filedialog as d;tkinter.Tk().withdraw();print(d.askdirectory() or '')", t=300)
    return r.stdout.strip().rstrip("/") if r.returncode == 0 else ""
SETUP = {"busy": False, "progress": [], "error": None}
def setup_status():
    pat = keychain(cloud.PAT) or ""
    return {"key": bool(keychain(cloud.KEY)), "pat": "fine" if pat.startswith("github_pat_") else ("broad" if pat else "none"), "pin": bool(keychain(cloud.PIN)),
            "ready": True if DEMO else cloud.cloud_ready(HERE), "busy": SETUP["busy"], "progress": SETUP["progress"][-6:], "error": SETUP["error"], "platform": sys.platform, "full_disk": bool(load_cfg().get("full_disk", False))}
def run_setup(key, pat, pin):
    SETUP.update(busy=True, progress=[], error=None); bump()
    try:
        prog = lambda m: (SETUP["progress"].append(m), bump())
        if key: sec.set(cloud.KEY, key)
        key = key or keychain(cloud.KEY)
        if pat: sec.set(cloud.PAT, pat)
        if pin: sec.set(cloud.PIN, pin); PINC["at"] = 0
        vault_pat = pat or (keychain(cloud.PAT) if not os.path.exists(os.path.join(HERE, ".vault_id")) else None) or (cloud.gh_token() if not os.path.exists(os.path.join(HERE, ".vault_id")) else None)
        cloud.cloud_init(HERE, key, vault_pat, prog, res_dir=RESDIR)
        if pat: open(os.path.join(HERE, ".vault_sync"), "w").write(hashlib.sha256(pat.encode()).hexdigest())

    except Exception as e: SETUP["error"] = str(e)[:300]
    finally: SETUP["busy"] = False; CACHE["status"] = status(); bump()
# ---------- local folder ----------
def local_info(path, branch):
    if not path or not os.path.isdir(path): return {"exists": False}
    g = lambda *a: run("git", "-C", path, *a).stdout.strip()
    info = {"exists": True, "current": g("rev-parse", "--abbrev-ref", "HEAD"), "dirty": bool(g("status", "--porcelain")), "git": bool(g("rev-parse", "--git-dir"))}
    if branch and info["git"]:
        cnt = g("rev-list", "--left-right", "--count", f"HEAD...origin/{branch}").split()
        if len(cnt) == 2: info["ahead"], info["behind"] = cnt
    return info
def sync_local(path, branch):
    if not os.path.isdir(os.path.join(path, ".git")): return "Not a git folder"
    f = run("git", "-C", path, "fetch", "origin", branch, t=120)
    if f.returncode: return "fetch failed: " + f.stderr[-200:]
    if run("git", "-C", path, "status", "--porcelain").stdout.strip(): return "Fetched. Local changes are uncommitted — branch switch skipped."
    has = run("git", "-C", path, "rev-parse", "--verify", branch).returncode == 0
    r = run("git", "-C", path, "checkout", branch) if has else run("git", "-C", path, "checkout", "-b", branch, "--track", f"origin/{branch}")
    if r.returncode: return "checkout failed: " + r.stderr[-200:]
    m = run("git", "-C", path, "merge", "--ff-only", f"origin/{branch}")
    return "Synced with the agent branch" if m.returncode == 0 else "merge --ff-only failed: " + m.stderr[-200:]
# ---------- HTTP ----------
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, body, code=200, ct="text/html"):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code); self.send_header("Content-Type", ct + ("" if "svg" in ct else "; charset=utf-8")); self.end_headers(); self.wfile.write(b)
    def js(self, o, code=200): self.out(json.dumps(o, ensure_ascii=False), code, "application/json")
    def host_ok(self): h = self.headers.get("Host", "").split(":")[0]; return h in ("127.0.0.1", "localhost") or h.endswith(".ts.net")
    def remote(self): return self.headers.get("Host", "").split(":")[0].endswith(".ts.net")
    def authed(self):
        if not self.remote(): return True
        for part in self.headers.get("Cookie", "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == "nm_auth" and hmac.compare_digest(v, COOKIE): return True
        return False
    def pin_page(self, msg="", code=401):
        self.out(f"<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><body style='background:#0d0e11;color:#e6e6e6;font:16px -apple-system,sans-serif;display:grid;place-items:center;height:100vh;margin:0'><form method=post action=/pin style='display:grid;gap:10px;width:260px'><b>SORNE</b><input name=pin type=password placeholder=PIN autofocus style='padding:10px;border-radius:8px;border:1px solid #333;background:#16181d;color:#fff'><button style='padding:10px;border:0;border-radius:8px;background:#3b82f6;color:#fff'>Sign in</button><span style='color:#f87171;font-size:13px'>{msg}</span></form>", code)
    def do_GET(self):
        if not self.host_ok(): return self.out("bad host", 403)
        if not self.authed(): return self.pin_page("Remote access: enter your PIN" if get_pin() else "No PIN set on the Mac (run sorne-setup-tailscale) — remote access is closed")
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        if u.path == "/api/bootstrap":
            return self.js({"projects": db("SELECT * FROM projects"), "threads": db("SELECT id,repo,title,branch,pr,status,cost,mode,model,effort,updated,archived FROM threads ORDER BY updated DESC"),
                            "prs": CACHE["prs"], "status": CACHE["status"], "repos": CACHE["repos"], "qr": os.path.exists(os.path.join(HERE, "qr.svg"))})
        if u.path == "/api/thread":
            r = db("SELECT * FROM threads WHERE id=?", (q.get("id", [""])[0],))
            if not r: return self.js({"error": "no thread"}, 404)
            t = r[0]; p = (db("SELECT * FROM projects WHERE repo=?", (t["repo"],)) or [{}])[0]
            return self.js({"thread": {k: v for k, v in t.items() if k != "diff"}, "messages": db("SELECT kind,text,ts FROM messages WHERE thread=? ORDER BY id", (t["id"],)), "files": files_of(t["diff"]), "diff": t["diff"], "project": p, "local": local_info(p.get("local_path"), t["branch"])})
        if u.path == "/api/setup-status": return self.js(setup_status())
        if u.path == "/qr.svg":
            p = os.path.join(HERE, "qr.svg"); return self.out(open(p, "rb").read(), ct="image/svg+xml") if os.path.exists(p) else self.out("", 404)
        if u.path == "/manifest.json": return self.js({"name": "Sorne", "short_name": "Sorne", "start_url": "/", "display": "standalone", "background_color": "#0d0e11", "theme_color": "#0d0e11"})
        if u.path == "/events":
            self.send_response(200); self.send_header("Content-Type", "text/event-stream"); self.send_header("Cache-Control", "no-cache"); self.end_headers(); last = -1
            try:
                while True:
                    if VER[0] != last: self.wfile.write(b"data: u\n\n"); self.wfile.flush(); last = VER[0]
                    time.sleep(0.7)
            except Exception: return
        self.out(open(os.path.join(RESDIR, "ui.html"), encoding="utf-8").read().replace("%%TOKEN%%", json.dumps(TOKEN)))
    def do_POST(self):
        if not self.host_ok(): return self.out("bad host", 403)
        f = urllib.parse.parse_qs(self.rfile.read(int(self.headers.get("Content-Length", 0))).decode()); g = lambda k: f.get(k, [""])[0]
        if self.path == "/pin":
            now = time.time(); FAILS[:] = [x for x in FAILS if now - x < 300]
            if len(FAILS) >= 5: return self.pin_page("Too many attempts, wait 5 minutes", 429)
            pin = get_pin()
            if not self.remote() or not pin or not hmac.compare_digest(g("pin").encode(), pin.encode()): FAILS.append(now); return self.pin_page("Wrong PIN" if pin else "No PIN set on the Mac")
            self.send_response(303); self.send_header("Location", "/"); self.send_header("Set-Cookie", f"nm_auth={COOKIE}; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000; Path=/"); self.end_headers(); return
        if not self.authed(): return self.out("auth required", 401)
        if g("t") != TOKEN: return self.out("forbidden", 403)
        P = self.path; tid = g("id")
        th = (db("SELECT * FROM threads WHERE id=?", (tid,)) or [None])[0] if tid else None
        if P in ("/api/setup", "/api/pick-folder", "/api/quit") and self.remote(): return self.js({"error": "Only available on this computer, not over the remote link"}, 403)
        if P == "/api/quit" and not self.remote(): self.js({"ok": 1}); threading.Timer(0.3, lambda: os._exit(0)).start(); return
        if P == "/api/pick-folder": return self.js({"path": pick_folder()})
        if P == "/api/config":
            cfg = load_cfg()
            if g("full_disk") in ("0", "1"):
                cfg["full_disk"] = g("full_disk") == "1"
                save_cfg(cfg); bump()
            return self.js({"ok": 1, "full_disk": bool(cfg.get("full_disk", False))})
        if P == "/api/setup":
            if SETUP["busy"]: return self.js({"error": "Setup is already running"}, 409)
            key, pat, pin = g("key").strip(), g("pat").strip(), g("pin").strip()
            if key:
                e = cloud.check_key(key)
                if e: return self.js({"error": e}, 400)
            elif not keychain(cloud.KEY): return self.js({"error": "Please paste your Anthropic API key"}, 400)
            if pat:
                login, e = cloud.check_pat(pat)
                if e: return self.js({"error": e}, 400)
            elif not keychain(cloud.PAT) and not os.path.exists(os.path.join(HERE, ".vault_id")) and not cloud.gh_token(): return self.js({"error": "A GitHub token is required (paste a fine-grained PAT, or run `gh auth login`)"}, 400)
            if pin and len(pin) < 6: return self.js({"error": "PIN must be at least 6 characters"}, 400)
            threading.Thread(target=run_setup, args=(key, pat, pin), daemon=True).start(); return self.js({"ok": 1})
        if P == "/api/project/add":
            r = g("repo")
            if not re.fullmatch(r"[\w.-]+/[\w.-]+", r): return self.js({"error": "Expected owner/repo"}, 400)
            db("INSERT OR IGNORE INTO projects(repo) VALUES(?)", (r,)); bump(); return self.js({"ok": 1})
        if P in ("/api/project/archive", "/api/project/delete"):
            if db("SELECT 1 FROM threads WHERE repo=? AND status='running'", (g("repo"),)): return self.js({"error": "A chat in this project is still running"}, 409)
            if P.endswith("archive"): db("UPDATE projects SET archived=? WHERE repo=?", (1 if g("v") == "1" else 0, g("repo")))
            else:
                for x in db("SELECT id FROM threads WHERE repo=?", (g("repo"),)): db("DELETE FROM messages WHERE thread=?", (x["id"],)); db("DELETE FROM seen WHERE thread=?", (x["id"],))
                db("DELETE FROM threads WHERE repo=?", (g("repo"),)); db("DELETE FROM projects WHERE repo=?", (g("repo"),))
            bump(); return self.js({"ok": 1})
        if P == "/api/project/create":
            name = g("name").strip(); path = os.path.expanduser(g("path")).rstrip("/")
            if not re.fullmatch(r"[A-Za-z0-9._-]{1,80}", name): return self.js({"error": "Name: Latin letters, digits, - _ ."}, 400)
            try: login = ghapi.login()
            except Exception as e: return self.js({"error": "GitHub: " + str(e)[:160]}, 400)
            repo = f"{login}/{name}"
            if db("SELECT 1 FROM projects WHERE repo=?", (repo,)): return self.js({"error": "This project already exists"}, 400)
            try: repo, base = ghapi.create_repo(name)
            except Exception as e: return self.js({"error": "GitHub: " + str(e)[:200] + " (creating repositories needs a token with the classic `repo` scope or a fine-grained token with Administration: write)"}, 400)
            note = "Created private repository " + repo
            if path:
                url = f"https://github.com/{repo}.git"
                if not os.path.exists(path) or (os.path.isdir(path) and not os.listdir(path)):
                    c = run("git", *ghapi.git_auth_args(), "clone", url, path, t=180); note += " and cloned it into the folder" if c.returncode == 0 else "; clone failed: " + c.stderr[-120:]
                elif os.path.isdir(os.path.join(path, ".git")):
                    if not run("git", "-C", path, "remote", "get-url", "origin").stdout.strip(): run("git", "-C", path, "remote", "add", "origin", url); note += "; added remote origin (folder contents were NOT pushed)"
                    else: note += "; the folder already has an origin — left unchanged"
                elif os.path.isdir(path): note += "; folder is not empty and not a git repo — linked without cloning or pushing files"
            db("INSERT INTO projects(repo,base,local_path) VALUES(?,?,?)", (repo, base, path or None)); bump()
            return self.js({"ok": 1, "repo": repo, "note": note})
        if P == "/api/project/connect":
            path = os.path.expanduser(g("path")).rstrip("/")
            if not os.path.isdir(path): return self.js({"error": "Folder not found"}, 400)
            url = run("git", "-C", path, "remote", "get-url", "origin").stdout.strip()
            m = re.search(r"github\.com[:/]([\w.-]+/[\w.-]+?)(?:\.git)?/?$", url)
            repo = m.group(1) if m else g("repo")
            if g("local_only") == "1":
                repo = "local:" + (re.sub(r"[^A-Za-z0-9._-]+", "-", os.path.basename(path)).strip("-") or "folder")
            elif not repo or not re.fullmatch(r"[\w.-]+/[\w.-]+", repo): return self.js({"need_repo": True, "path": path, "error": "This folder has no GitHub origin remote — connect it as local-only or pick a repository"}, 200)
            existed = bool(db("SELECT 1 FROM projects WHERE repo=?", (repo,)))
            db("INSERT OR IGNORE INTO projects(repo) VALUES(?)", (repo,)); db("UPDATE projects SET local_path=?, archived=0 WHERE repo=?", (path, repo)); bump()
            return self.js({"ok": 1, "repo": repo, "existed": existed})
        if P == "/api/project/settings":
            if not db("SELECT 1 FROM projects WHERE repo=?", (g("repo"),)): return self.js({"error": "no project"}, 404)
            if not re.fullmatch(r"[\w./-]{1,100}", g("base") or "main"): return self.js({"error": "Invalid base branch"}, 400)
            db("UPDATE projects SET check_cmd=?, paths=?, base=? WHERE repo=?", (g("check_cmd").strip()[:500] or None, g("paths").strip()[:300] or None, g("base").strip() or "main", g("repo"))); bump(); return self.js({"ok": 1})
        if P == "/api/project/path":
            if g("path") and not os.path.isdir(os.path.expanduser(g("path"))): return self.js({"error": "Folder not found"}, 400)
            db("UPDATE projects SET local_path=? WHERE repo=?", (os.path.expanduser(g("path")) or None, g("repo"))); bump(); return self.js({"ok": 1})
        if P == "/api/new":
            if not db("SELECT 1 FROM projects WHERE repo=?", (g("repo"),)): return self.js({"error": "no project"}, 400)
            eff = g("effort") if g("effort") in ("low", "medium", "high", "xhigh") else "medium"; i = secrets.token_hex(4); db("INSERT INTO threads(id,repo,title,created,updated,model,effort) VALUES(?,?,?,?,?,?,?)", (i, g("repo"), "New chat", time.time(), time.time(), g("model") or "sonnet", eff)); bump(); return self.js({"id": i})
        if not th: return self.js({"error": "no thread"}, 404)
        if P == "/api/send":
            text = g("text").strip()
            if not text: return self.js({"error": "empty"}, 400)
            if th["status"] == "running": return self.js({"error": "busy"}, 409)
            if g("mode") in ("turbo", "audit"): db("UPDATE threads SET mode=? WHERE id=?", (g("mode"), tid))
            if not th["session_id"]:
                if g("model") in ("sonnet", "opus"): db("UPDATE threads SET model=? WHERE id=?", (g("model"), tid))
                if g("effort") in ("low", "medium", "high", "xhigh"): db("UPDATE threads SET effort=? WHERE id=?", (g("effort"), tid))
                db("UPDATE threads SET title=?, branch=? WHERE id=?", (text[:60], f"sorne/{slugify(text)}-{secrets.token_hex(3)}", tid))
            db("UPDATE threads SET status='running', archived=0 WHERE id=?", (tid,)); msg(tid, "user", text)
            threading.Thread(target=turn, args=(tid, text), daemon=True).start(); return self.js({"ok": 1})
        if P == "/api/stop":
            if th["session_id"]:
                try: client().beta.sessions.events.send(th["session_id"], events=[{"type": "user.interrupt"}]); msg(tid, "system", "Stop requested")
                except Exception as e: msg(tid, "system", f"Could not stop: {e}")
            return self.js({"ok": 1})
        if P == "/api/mode":
            db("UPDATE threads SET mode=? WHERE id=?", (g("mode") if g("mode") in ("turbo", "audit") else "turbo", tid)); bump(); return self.js({"ok": 1})
        if P == "/api/thread/archive":
            if th["status"] == "running": return self.js({"error": "Chat is running"}, 409)
            db("UPDATE threads SET archived=? WHERE id=?", (1 if g("v") == "1" else 0, tid)); bump(); return self.js({"ok": 1})
        if P == "/api/delete":
            if th["status"] == "running": return self.js({"error": "Chat is running"}, 409)
            db("DELETE FROM threads WHERE id=?", (tid,)); db("DELETE FROM messages WHERE thread=?", (tid,)); db("DELETE FROM seen WHERE thread=?", (tid,)); bump(); return self.js({"ok": 1})
        p = (db("SELECT * FROM projects WHERE repo=?", (th["repo"],)) or [{}])[0]
        if P == "/api/open":
            if p.get("local_path") and os.path.isdir(p["local_path"]): open_path(p["local_path"])
            return self.js({"ok": 1})
        if P == "/api/sync":
            if not p.get("local_path") or not th["branch"]: return self.js({"result": "No local folder or branch"})
            return self.js({"result": sync_local(p["local_path"], th["branch"])})
        self.out("unknown", 404)
def main():
    threading.Thread(target=refresh, daemon=True).start(); ThreadingHTTPServer.daemon_threads = True
    if DEMO: CACHE["status"] = status()
    ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
if __name__ == "__main__": main()
