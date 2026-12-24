"""Deterministic offline test doubles for the three outside executors: `codex`, `claude` and `agy`.

Each double speaks its CLI's documented headless event format, answers the zero-inference status commands, and edits
the staging workspace according to MOCK_EXEC_PLAN (passed through the sandbox like every MOCK_* variable):

    MOCK_EXEC_PLAN  = {"<kind>": {"<scope path>": ["<behaviour for attempt 1>", "<attempt 2>", ...]}}
    MOCK_EXEC_FILES = {"<content name>": "<file text>"}  # behaviour "write:<content name>" writes it to the scope path

Behaviours: write:<name> | quota | quota_after:<name> (edits, then hits the limit) | unavailable | out_of_scope:<name> | result_error | no_change | hang | crash.

Accounts (MOCK_ACCOUNTS=1): each double keeps a fake sign-in marker in its own config folder (agy: $HOME, codex:
$CODEX_HOME, claude: $CLAUDE_CONFIG_DIR). Its sign-in command writes it (email from MOCK_LOGIN_EMAIL), its sign-out
command removes it (MOCK_LOGIN makes a sign-in slow, fail or wait), and its status command reports signed in only when it is there. Each run is noted in .mock_sessions
(session id, account, resumed or not); resuming a session another account started fails the run.
Codex's (`codex login`, fixed port MOCK_CODEX_PORT, default 1455, opens BROWSER; a new one cancels the one already waiting)
and Claude Code's (`claude auth login`, random port, opens xdg-open, always offers a pasted code too) browser sign-ins are
copied as well. They open a page only through Deciplain's stand-in opener (a path inside a deciplain-sign-in- folder); with
anything else they behave as if no browser opened, so a test can never reach the desktop's browser.
agy's browser sign-in (`agy login`) is copied too: it listens on a local callback, asks `xdg-open` (from PATH) to open
Google's page, and waits; MOCK_LOGIN then decides how the exchange goes. FAKE_BROWSER below plays the owner's browser.
"Attempt 2" means the prompt carries Deciplain's correction feedback. They never contact a network and never run a model. Nothing here is used outside tests.
"""

from __future__ import annotations

import os
from pathlib import Path

_COMMON = r'''
import ast, json, os, pathlib, re, sys, time, uuid
KIND = "%KIND%"
args = sys.argv[1:]
plan = json.loads(os.environ.get("MOCK_EXEC_PLAN", "{}"))
files = json.loads(os.environ.get("MOCK_EXEC_FILES", "{}"))

def behaviour(prompt):
    m = re.search(r"Allowed writable paths ONLY: (\[.*?\])", prompt)
    scope = ast.literal_eval(m.group(1)) if m else []
    attempt = 2 if "Previous Deterministic Verification / Sol Review Feedback" in prompt else 1
    seq = (plan.get(KIND) or {}).get(scope[0] if scope else "", ["no_change"])
    return scope, seq[min(attempt, len(seq)) - 1]

def _acct_dir():
    if KIND == "codex":
        return pathlib.Path(os.environ.get("CODEX_HOME") or (os.environ.get("HOME", "/") + "/.codex"))
    if KIND == "claude_code":
        return pathlib.Path(os.environ.get("CLAUDE_CONFIG_DIR") or (os.environ.get("HOME", "/") + "/.claude"))
    return pathlib.Path(os.environ.get("HOME", "/"))

ACCOUNTS = os.environ.get("MOCK_ACCOUNTS") == "1"

def acct_email():
    m = _acct_dir() / ".mock_account"
    return m.read_text(encoding="utf-8").strip() if m.exists() else None

def acct_login():
    """MOCK_LOGIN = how this sign-in goes (default: it works at once). Failure texts are the real CLIs' own, recorded
    17 Dec 2026 from agy 1.5.32, codex 0.166.0 and claude 2.1.337 with throwaway profiles."""
    how = os.environ.get("MOCK_LOGIN", "ok")
    d = _acct_dir(); d.mkdir(parents=True, exist_ok=True)
    def fail(text, rc=1):
        print(text, file=sys.stderr); sys.exit(rc)
    if KIND == "antigravity" and how != "ok":
        print("W1217 18:29:31.1 1 composite_token_storage.go:699] Failed to load stored token from keyring, falling back to file: dial unix /nonexistent: connect: no such file or directory", file=sys.stderr)
    if how.startswith("flaky:"):  # the provider is out of reach for the first N tries, then it works
        seen = d / ".mock_login_tries"; n = int(seen.read_text()) if seen.exists() else 0
        seen.write_text(str(n + 1))
        how = "dns" if n < int(how[6:]) else "slow:1.5"
    if how == "dns":
        fail({"antigravity": 'Error: token exchange failed: Post "https://oauth2.googleapis.com/token": dial tcp: lookup oauth2.googleapis.com: Temporary failure in name resolution',
              "codex": "Error logging in: failed to lookup address information: Temporary failure in name resolution",
              "claude_code": "Couldn't log in: getaddrinfo EAI_AGAIN platform.claude.com"}[KIND])
    if how == "network":
        fail("Error logging in: error sending request for url (https://auth.example/device)" if KIND == "codex" else "Error: connect ECONNREFUSED 192.0.2.1:443")
    if how == "bad_code" and BROWSER_FLOW and KIND == "codex":
        fail("Error logging in: Token exchange failed: token endpoint returned status 401 Unauthorized: Could not validate your token. Please try signing in again.")
    if how == "bad_code" and BROWSER_FLOW and KIND == "claude_code":
        fail("Couldn't log in: Request failed with status code 400")
    if how == "bad_code":
        fail({"antigravity": 'Error: token exchange failed: oauth2: "invalid_grant" "Bad Request"', "codex": "Error logging in: the device code has expired",
              "claude_code": "Couldn't log in: That code wasn't accepted. It may be incomplete, expired, already used, or from an earlier sign-in attempt. Sign in again to get a new code."}[KIND])
    if how == "unknown":
        fail("Error: something nobody has seen before")
    if how == "lies":  # ends normally without saving a sign-in
        print("Signed in (mock)."); sys.exit(0)
    if how == "code":  # waits for a pasted code, as agy and claude do
        print("Paste the authorization code and press Enter:", flush=True)
        if not sys.stdin.readline().strip():
            fail("Error: login cancelled")
    if how == "wait":
        print("Open https://provider.example/device?user_code=SECRET-CODE", flush=True); time.sleep(600)
    if how.startswith("slow:"):
        time.sleep(float(how[5:]))
    (d / ".mock_account").write_text(os.environ.get("MOCK_LOGIN_EMAIL", "owner@example.com"), encoding="utf-8")
    if KIND == "codex":
        (d / "auth.json").write_text(json.dumps({"mock": uuid.uuid4().hex}), encoding="utf-8")  # the file a real sign-in rewrites
    if KIND == "claude_code":
        (d / ".credentials.json").write_text(json.dumps({"mock": uuid.uuid4().hex}), encoding="utf-8")
    if KIND == "antigravity":
        t = d / ".gemini" / "antigravity-cli"; t.mkdir(parents=True, exist_ok=True)
        (t / "antigravity-oauth-token-unified").write_text(uuid.uuid4().hex, encoding="utf-8")
    print("Signed in (mock).", flush=True)
    if how == "stays_open":
        time.sleep(600)
    sys.exit(0)

BROWSER_FLOW = False

def browser_login(port=0, cancel_existing=False):
    """Codex's and Claude Code's browser sign-in with a local callback. Texts recorded from codex 0.166.0 and claude 2.1.337."""
    global BROWSER_FLOW
    import http.server, secrets, shutil, socket, socketserver, subprocess, threading, urllib.parse, urllib.request
    BROWSER_FLOW = True
    state, got = secrets.token_urlsafe(12), {}
    class H(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            u = urllib.parse.urlsplit(self.path); q = urllib.parse.parse_qs(u.query)
            if u.path == "/cancel":
                self.send_response(200); self.end_headers(); got["cancelled"] = "1"; return
            if q.get("state", [""])[0] != state:
                self.send_response(400); self.end_headers(); self.wfile.write(b"State mismatch"); return
            self.send_response(200); self.end_headers(); self.wfile.write(b"Signed in. You may close this window.")
            got.update({k: v[0] for k, v in q.items()})
    class S(socketserver.TCPServer):
        allow_reuse_address = True
    try:
        srv = S(("127.0.0.1", port), H)
    except OSError:
        if not cancel_existing:
            raise
        # Codex: the port is taken by another sign-in, so it asks that one to stop, then takes the port.
        log = os.environ.get("MOCK_CANCEL_LOG")
        if log:
            open(log, "a").write("cancelled another sign-in\n")
        try:
            urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f"http://127.0.0.1:{port}/cancel", timeout=5).read()
        except Exception:
            pass
        for _ in range(100):
            try:
                srv = S(("127.0.0.1", port), H); break
            except OSError:
                time.sleep(0.05)
        else:
            print("Error logging in: port in use", file=sys.stderr); sys.exit(1)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    host, path = ("auth.openai.com", "/oauth/authorize") if KIND == "codex" else ("claude.com", "/cai/oauth/authorize")
    url = f"https://{host}{path}?" + urllib.parse.urlencode({"response_type": "code", "code_challenge": "mock", "state": state,
                                                            "redirect_uri": f"http://localhost:{srv.server_address[1]}/" + ("auth/callback" if KIND == "codex" else "callback")})
    if KIND == "codex":
        print(f"Starting local login server on http://localhost:{srv.server_address[1]}.\nIf your browser did not open, navigate to this URL to authenticate:\n\n{url}\n\n"
              "On a remote or headless machine? Use `codex login --device-auth` instead.", flush=True)
        opener = os.environ.get("BROWSER") or ""
    else:
        print(f"Opening browser to sign in…\nIf the browser didn't open, visit:\n{url}\nPaste code here if prompted > ", end="", flush=True)
        opener = shutil.which("xdg-open") or ""
    if "deciplain-sign-in-" in opener:  # only ever Deciplain's stand-in
        try:
            subprocess.run([opener, url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
        except Exception:
            pass
    while not got:
        time.sleep(0.05)
    srv.shutdown(); srv.server_close()
    if got.get("cancelled"):
        print("Error logging in: Login cancelled", file=sys.stderr); sys.exit(1)
    if got.get("error"):
        if KIND == "codex":
            print("OAuth callback error: Sign-in failed: denied\nError logging in: Sign-in failed: denied", file=sys.stderr)
        else:
            print("\nCouldn't log in: No authorization code received", file=sys.stderr)
        sys.exit(1)
    acct_login()

def status_unreachable():
    if os.environ.get("MOCK_STATUS_BROKEN") == "1":  # a check that fails without saying anything about the account
        print("Error: something went wrong", file=sys.stderr); sys.exit(1)

def acct_logout():
    (_acct_dir() / ".mock_account").unlink(missing_ok=True)
    print("Signed out (mock)."); sys.exit(0)

def note_session(sid, resumed):
    if not ACCOUNTS:
        return
    f = _acct_dir() / ".mock_sessions"
    known = [json.loads(x) for x in f.read_text(encoding="utf-8").splitlines()] if f.exists() else []
    if resumed and not any(k["sid"] == sid and k["account"] == acct_email() for k in known):
        print("No conversation found with that session id for this account", file=sys.stderr); sys.exit(3)
    with f.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps({"sid": sid, "account": acct_email(), "resumed": resumed}) + "\n")

def act(scope, b):
    """Returns (kind of ending, final text)."""
    cwd = pathlib.Path.cwd()
    if b.startswith("write:"):
        (cwd / scope[0]).parent.mkdir(parents=True, exist_ok=True)
        (cwd / scope[0]).write_text(files[b[6:]], encoding="utf-8")
        return "ok", f"Implemented {scope[0]}."
    if b.startswith("out_of_scope:"):
        (cwd / scope[0]).write_text(files[b[13:]], encoding="utf-8")
        (cwd / pathlib.Path(scope[0]).parent / "__init__.py").write_text("HACK = 1\n", encoding="utf-8")
        return "ok", "Implemented, and also tidied the package init."
    if b.startswith("quota_after:"):
        (cwd / scope[0]).write_text(files[b[12:]], encoding="utf-8")
        return "quota", "quota"
    if b == "hang":
        time.sleep(600)
    if b == "crash":
        os._exit(137)
    return b, {"no_change": "All tests pass. Task completed and verified.", "quota": "quota", "unavailable": "unavailable",
               "result_error": "error"}.get(b, b)
'''

MOCK_AGY = "#!/usr/bin/env python3\n" + _COMMON.replace("%KIND%", "antigravity") + r'''
if args == ["--version"]:
    print("1.9.0-mock"); sys.exit(0)
if args == ["--help"]:
    print("Usage of agy:\n  --model  Model\n\nAvailable subcommands:\n" + ("  login           Sign in\n" if os.environ.get("MOCK_AGY_NO_LOGIN_STATUS") != "1" else "") + "  models          List available models\n")
    sys.exit(0)
if ACCOUNTS and args[:2] == ["login", "--no-browser"]:
    acct_login()
if ACCOUNTS and args == ["login"]:  # browser sign-in with a local callback; texts recorded from agy 1.5.32 on 17 Dec 2026
    import http.server, secrets, socketserver, subprocess, threading, urllib.parse
    state, got = secrets.token_urlsafe(12), {}
    _acct_dir().mkdir(parents=True, exist_ok=True)
    (_acct_dir() / ".mock_login_bus").write_text(os.environ.get("DBUS_SESSION_BUS_ADDRESS", ""))  # what the CLI itself was given
    class H(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            q = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            if q.get("state", [""])[0] != state:
                self.send_response(400); self.end_headers(); self.wfile.write(b"Invalid or missing state parameter."); return
            self.send_response(200); self.end_headers(); self.wfile.write(b"Sign-in complete. You can close this tab and return to your terminal.")
            got.update({k: v[0] for k, v in q.items()})
    srv = socketserver.TCPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = ("https://accounts.google.com/o/oauth2/auth?" + urllib.parse.urlencode({"access_type": "offline", "code_challenge": "mock",
           "redirect_uri": f"http://localhost:{srv.server_address[1]}/auth/callback", "state": state, "prompt": "consent"}))
    print("Opening your browser to sign in with Google...")
    print("If the browser doesn't open automatically, visit:\n  " + url + "\nWaiting for sign-in to complete...", flush=True)
    if os.environ.get("SSH_CONNECTION"):
        print("Browser sign-in isn't available here (remote SSH session detected); switching to manual code entry.")
        print("Paste the authorization code (or full callback URL) and press Enter:", flush=True)
        sys.stdin.readline(); print("Error: login cancelled: no authorization code was entered", file=sys.stderr); sys.exit(1)
    try:
        subprocess.run(["xdg-open", url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)
    except Exception:
        pass
    while not got:
        time.sleep(0.05)
    srv.shutdown()
    if got.get("error"):
        print(f"Error: sign-in was denied in the browser ({got['error']})", file=sys.stderr); sys.exit(1)
    acct_login()
if ACCOUNTS and args[:1] == ["logout"]:
    acct_logout()
if args[:2] == ["login", "--status"]:
    status_unreachable()
    if os.environ.get("MOCK_WANT_RES_OPTIONS") == "1" and not os.environ.get("RES_OPTIONS"):
        print("Error: could not verify saved credentials: context deadline exceeded", file=sys.stderr); sys.exit(1)
    if os.environ.get("MOCK_AGY_STATUS_OFFLINE") == "1" and acct_email():  # the real agy 1.5.32's words without a network
        print('Error: could not verify saved credentials: Post "https://oauth2.googleapis.com/token": dial tcp: lookup oauth2.googleapis.com: Temporary failure in name resolution', file=sys.stderr); sys.exit(1)
    if ACCOUNTS:
        e = acct_email()
        print(f"Signed in as {e} (Google OAuth)." if e else "Not signed in."); sys.exit(0 if e else 1)
    sys.exit(1 if os.environ.get("MOCK_AGY_SIGNED_OUT") == "1" else 0)
if args == ["models"]:
    print("Fetching available models...", file=sys.stderr)
    _first = pathlib.Path(os.environ.get("HOME", "/")) / ".mock_models_asked"
    if os.environ.get("MOCK_AGY_FIRST_MODELS_EMPTY") == "1" and not _first.exists():
        _first.write_text("1"); sys.exit(0)
    for slug, name in (("gemini-4-carbon-high", "Gemini 4 Carbon (High)"), ("gemini-4-hydrogen-medium", "Gemini 4 Hydrogen (Medium)"), ("claude-sonnet-5-5-medium", "Claude Sonnet 5.5 (Medium)")):
        print(f"{slug}\t{name}")
    sys.exit(0)
if args == ["usage", "--json"]:
    if os.environ.get("MOCK_AGY_USAGE_FAILS") == "1":
        print("Error: retrieving quota summary: failed to retrieve user quota summary: context deadline exceeded", file=sys.stderr); sys.exit(1)
    # MOCK_AGY_QUOTA = {"gemini": <remaining fraction>, "claude": <remaining fraction>} (default: both 1.0)
    qq = json.loads(os.environ.get("MOCK_AGY_QUOTA", "{}") or "{}")
    def grp(name, members, frac):
        return {"name": name, "description": "Models within this group: " + members,
                "buckets": [{"id": "w", "name": "Weekly Limit Remaining", "window": "weekly", "remaining_fraction": frac, "reset_time": "2026-12-21T11:24:49Z"},
                            {"id": "5h", "name": "Five Hour Limit Remaining", "window": "5h", "remaining_fraction": 1.0, "reset_time": "2026-12-16T20:47:32Z"}]}
    data = {"groups": [grp("Gemini Models", "Gemini 4 Carbon, Gemini 4 Hydrogen", float(qq.get("gemini", 1.0))),
                       grp("Claude and GPT models", "Claude Sonnet 5.5", float(qq.get("claude", 1.0)))]}
    print(json.dumps({"conversation_id": "", "status": "SUCCESS", "response": "", "command": {"name": "usage", "data": data}}))
    sys.exit(0)
for bad in ("--dangerously-skip-permissions", "-p", "--print"):
    assert bad not in args, bad
if "--settings" in args:
    _st = json.loads(args[args.index("--settings") + 1])
    assert _st.get("useG1Credits") is False and "command(*)" in _st["permissions"]["deny"], _st
assert args[:4] == ["--input-format", "stream-json", "--output-format", "stream-json"], args
line = sys.stdin.readline()
prompt = json.loads(line)["message"]["content"]
cid = args[args.index("--conversation") + 1] if "--conversation" in args else "agy-conv-" + uuid.uuid4().hex[:12]
note_session(cid, "--conversation" in args)
model = args[args.index("--model") + 1] if "--model" in args else None
seen = {"home": os.environ.get("HOME"), "settings": pathlib.Path(os.environ.get("HOME", "/") + "/.gemini/antigravity-cli/settings.json").exists(),
        "gemini_key_visible": "GEMINI_API_KEY" in os.environ, "host_oauth_visible": pathlib.Path(os.environ.get("HOME", "/") + "/.gemini/oauth_creds.json").exists()}
init = {"cwd": os.getcwd(), "tools": ["write_to_file", "run_command"], "permission_mode": "request-review", "mock_seen": seen}
if model:
    init["model"] = model
print(json.dumps({"event": "init", "init": init}), flush=True)
scope, b = behaviour(prompt)
end, text = act(scope, b)
print(json.dumps({"event": "step_update", "step_update": {"conversation_id": cid, "step_index": 1, "state": "DONE", "step_type": "agent_response", "text_delta": text}}), flush=True)
usage = {"input_tokens": 1200, "output_tokens": 300, "thinking_tokens": 50, "cache_read_tokens": 0, "total_tokens": 1550}
if end == "quota":
    print(json.dumps({"event": "result", "result": {"conversation_id": cid, "status": "ERROR", "error": "RESOURCE_EXHAUSTED: weekly limit reached for Gemini models", "usage": usage}}), flush=True); sys.exit(1)
if end == "unavailable":
    print(json.dumps({"event": "result", "result": {"conversation_id": cid, "status": "ERROR", "error": "authentication required"}}), flush=True); sys.exit(1)
if end == "result_error":
    print(json.dumps({"event": "result", "result": {"conversation_id": cid, "status": "CANCELED", "response": "", "usage": usage}}), flush=True); sys.exit(0)
print(json.dumps({"event": "result", "result": {"conversation_id": cid, "status": "SUCCESS", "response": text, "duration_seconds": 0.1, "num_turns": 1, "usage": usage}}), flush=True)
'''

MOCK_CODEX = "#!/usr/bin/env python3\n" + _COMMON.replace("%KIND%", "codex") + r'''
if args == ["--version"]:
    print("codex-cli 0.166.0-mock"); sys.exit(0)
if ACCOUNTS and args[:2] == ["login", "--device-auth"]:
    acct_login()
if ACCOUNTS and args[:1] == ["login"] and args[1:2] != ["status"]:
    browser_login(int(os.environ.get("MOCK_CODEX_PORT", "1455")), cancel_existing=True)
if ACCOUNTS and args[:1] == ["logout"]:
    acct_logout()
if args[:2] == ["login", "status"]:
    status_unreachable()
    if ACCOUNTS and not acct_email():
        print("Not logged in", file=sys.stderr); sys.exit(1)
    print("Logged in using ChatGPT (mock)", file=sys.stderr); sys.exit(0)
assert "--dangerously-bypass-approvals-and-sandbox" not in args
prompt = sys.stdin.read()
last = pathlib.Path(args[args.index("-o") + 1]) if "-o" in args else None
codex_resumes = args[:2] == ["exec", "resume"] and ACCOUNTS
sid = args[-2] if codex_resumes else "codex-thread-" + uuid.uuid4().hex[:10]
note_session(sid, codex_resumes)
print(json.dumps({"type": "thread.started", "thread_id": sid}), flush=True)
scope, b = behaviour(prompt)
end, text = act(scope, b)
if end == "quota":
    print(json.dumps({"type": "turn.failed", "error": {"code": "usage_limit_reached", "message": "5-hour usage limit reached; try again in 35 minutes."}}), flush=True); sys.exit(1)
if end == "unavailable":
    print(json.dumps({"type": "error", "message": "service_unavailable: HTTP 503"}), flush=True); sys.exit(1)
print(json.dumps({"type": "item.completed", "item": {"type": "agent_message", "text": text}}), flush=True)
print(json.dumps({"type": "turn.completed", "usage": {"input_tokens": 900, "cached_input_tokens": 100, "output_tokens": 250}}), flush=True)
if last:
    last.write_text(text, encoding="utf-8")
'''

MOCK_CLAUDE = "#!/usr/bin/env python3\n" + _COMMON.replace("%KIND%", "claude_code") + r'''
if args == ["--version"]:
    print("2.1.316 (Claude Code mock)"); sys.exit(0)
if ACCOUNTS and args[:2] == ["auth", "login"]:
    import shutil
    if "deciplain-sign-in-" in (shutil.which("xdg-open") or ""):  # the browser sign-in Deciplain starts without a window
        browser_login()
    acct_login()  # in a terminal window: as if the browser did not open and the code was pasted
if ACCOUNTS and args[:2] == ["auth", "logout"]:
    acct_logout()
if args[:2] == ["auth", "status"]:
    status_unreachable()
    if ACCOUNTS:
        e = acct_email()
        print(json.dumps({"loggedIn": bool(e), "authMethod": "claude.ai" if e else "none", "apiProvider": "firstParty",
                          **({"email": e, "subscriptionType": "max"} if e else {})})); sys.exit(0 if e else 1)
    print(json.dumps({"loggedIn": True, "authMethod": "claude.ai", "apiProvider": "firstParty", "subscriptionType": "max"})); sys.exit(0)
assert "--dangerously-skip-permissions" not in args and "--restricted" in args
prompt = sys.stdin.read()
sid = args[args.index("--resume") + 1] if "--resume" in args else "claude-sess-" + uuid.uuid4().hex[:10]
note_session(sid, "--resume" in args)
init = {"type": "system", "subtype": "init", "session_id": sid}
if "--model" in args:
    init["model"] = args[args.index("--model") + 1]
print(json.dumps(init), flush=True)
scope, b = behaviour(prompt)
end, text = act(scope, b)
if end == "quota":
    print(json.dumps({"type": "rate_limit_event", "session_id": sid, "rate_limit_info": {"status": "rejected", "rateLimitType": "five_hour", "resetsAt": 1799999999}}), flush=True)
    print(json.dumps({"type": "result", "subtype": "error", "session_id": sid, "is_error": True, "result": "5-hour usage limit reached."}), flush=True); sys.exit(1)
print(json.dumps({"type": "result", "subtype": "success", "session_id": sid, "is_error": False, "result": text, "total_cost_usd": 0.0123, "usage": {"input_tokens": 1000, "output_tokens": 200}}), flush=True)
'''


FAKE_BROWSER = r'''#!/usr/bin/env python3
# Plays the owner's browser for a browser sign-in. MOCK_BROWSER: ok (default: the owner allows access), deny (the owner
# declines), ignore (the page is left open), fail (no browser could be opened). Each page opened is noted in
# MOCK_BROWSER_LOG as its host and the home folder and desktop bus it was opened with; never the address itself.
import os, subprocess, sys, time, urllib.parse, urllib.request
if sys.argv[1:2] == ["--answer"]:
    time.sleep(float(os.environ.get("MOCK_BROWSER_DELAY", "0.3")))
    q = urllib.parse.parse_qs(urllib.parse.urlsplit(sys.argv[3]).query)
    answer = {"state": q["state"][0], **({"error": "access_denied"} if sys.argv[2] == "deny" else {"code": "4/0MockCode"})}
    try:
        urllib.request.build_opener(urllib.request.ProxyHandler({})).open(q["redirect_uri"][0] + "?" + urllib.parse.urlencode(answer), timeout=10)
    except Exception:
        pass
    sys.exit(0)
how, url = os.environ.get("MOCK_BROWSER", "ok"), sys.argv[-1]
mode_file = os.environ.get("MOCK_BROWSER_FILE")  # previews: the owner's next action, changed while a sign-in is open
if mode_file and os.path.exists(mode_file):
    how = open(mode_file).read().strip() or how
log = os.environ.get("MOCK_BROWSER_LOG")
if log:
    with open(log, "a") as fh:
        fh.write(f"host={urllib.parse.urlsplit(url).hostname} home={os.environ.get('HOME')} bus={os.environ.get('DBUS_SESSION_BUS_ADDRESS')}\n")
if how == "fail":
    sys.exit(3)
if how in ("ok", "deny"):
    subprocess.Popen([sys.executable, __file__, "--answer", how, url], start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
sys.exit(0)
'''


def install_executor_doubles(bin_dir: Path) -> dict:
    """Writes the three doubles as `codex`, `claude` and `agy` into `bin_dir`, and FAKE_BROWSER as `fake-browser`; returns
    their paths (the browser under "browser")."""
    bin_dir = Path(bin_dir)
    bin_dir.mkdir(parents=True, exist_ok=True)
    out = {}
    for kind, name, src in (("codex", "codex", MOCK_CODEX), ("claude_code", "claude", MOCK_CLAUDE), ("antigravity", "agy", MOCK_AGY)):
        p = bin_dir / name
        p.write_text(src, encoding="utf-8")
        os.chmod(p, 0o755)
        out[kind] = p
    browser = bin_dir / "fake-browser"
    browser.write_text(FAKE_BROWSER, encoding="utf-8")
    os.chmod(browser, 0o755)
    out["browser"] = browser
    return out
