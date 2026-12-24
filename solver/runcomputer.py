import imaplib, email, json, os, random, re, string, time
from camoufox.sync_api import Camoufox


def load_env():
    p = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
    if not os.path.exists(p):
        return
    for line in open(p, encoding="utf-8-sig"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip("\"'"))


load_env()
IMAP_USER = os.environ["IMAP_USER"]
IMAP_PASS = os.environ["IMAP_PASS"]
FREE = os.environ["RC_MODEL"]
BASE = os.environ["RC_BASE"]
addr = IMAP_USER.split("@")[0] + "+rc" + "".join(random.choices(string.ascii_lowercase + string.digits, k=8)) + "@gmail.com"
out = {"email": addr, "key": None, "call": None}


def code_for(target, timeout=180):
    m = imaplib.IMAP4_SSL("imap.gmail.com")
    m.login(IMAP_USER, IMAP_PASS)
    m.select("INBOX")
    end = time.time() + timeout
    while time.time() < end:
        m.noop()
        ids = m.uid("search", None, f'(TO "{target}")')[1][0].split()
        for uid in reversed(ids):
            raw = m.uid("fetch", uid, "(RFC822)")[1][0][1]
            msg = email.message_from_bytes(raw)
            body = ""
            for p in msg.walk():
                if p.get_content_type() in ("text/plain", "text/html"):
                    body += p.get_payload(decode=True).decode("utf-8", "ignore")
            hit = re.search(r"\b(\d{6})\b", body)
            if hit:
                return hit.group(1)
        time.sleep(3)
    return None


with Camoufox(headless=True) as b:
    pg = b.new_page()
    pg.goto("https://runcomputer.id/", wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(6000)
    pg.evaluate("document.querySelectorAll('#rcPromo,.rp-bg').forEach(e=>e.remove())")
    pg.locator("[data-auth-open]").first.click()
    pg.wait_for_timeout(4000)

    def auth(action, body):
        return json.loads(pg.evaluate(
            """([a,b]) => fetch('auth.php?action='+a,{method:'POST',credentials:'same-origin',
                 headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.text())""",
            [action, body]))

    tok = ""
    for _ in range(15):
        tok = pg.evaluate("(()=>{const e=document.querySelector('[name=cf-turnstile-response]');return e?e.value:''})()")
        if tok:
            break
        pg.wait_for_timeout(2000)
    out["ts"] = len(tok)
    ok = False
    for attempt in range(3):
        pg.wait_for_timeout(1500)
        tok2 = pg.evaluate("(()=>{const e=document.querySelector('[name=cf-turnstile-response]');return e?e.value:''})()")
        if tok2:
            tok = tok2
        out["send"] = auth("send_code", {"email": addr, "cf_token": tok})
        if out["send"].get("ok"):
            ok = True
            break
        pg.reload(wait_until="domcontentloaded")
        pg.wait_for_timeout(5000)
        pg.evaluate("document.querySelectorAll('#rcPromo,.rp-bg').forEach(e=>e.remove())")
        pg.locator("[data-auth-open]").first.click()
        pg.wait_for_timeout(4000)
        for _ in range(15):
            tok = pg.evaluate("(()=>{const e=document.querySelector('[name=cf-turnstile-response]');return e?e.value:''})()")
            if tok:
                break
            pg.wait_for_timeout(2000)
    if not ok:
        print(json.dumps(out)); raise SystemExit
    code = code_for(addr)
    out["code"] = bool(code)
    if not code:
        print(json.dumps(out)); raise SystemExit
    out["verify"] = auth("verify_code", {"email": addr, "code": code, "name": "Farm"})["ok"]

    pg.goto("https://runcomputer.id/dashboard.php", wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(4000)
    pg.evaluate("document.querySelectorAll('#rcPromo,.rp-bg').forEach(e=>e.remove())")
    def vis(sel):
        return pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');if(!e)return 'missing';const c=getComputedStyle(e);const r=e.getBoundingClientRect();return [c.display,c.visibility,r.width,r.height]}})()")

    pg.evaluate("document.querySelector('#view-apikey').click()")
    pg.wait_for_timeout(2000)
    pg.evaluate("document.querySelector('#btnKeyOpen').click()")
    pg.wait_for_timeout(1200)
    resp = pg.evaluate("""(async()=>{const f=document.querySelector('#formKeyMulti');
        const fd=new FormData(f); fd.set('nama_key','farm');
        const r=await fetch(location.href,{method:'POST',body:fd,credentials:'same-origin'});
        return (await r.text());})()""")
    out["resp_len"] = len(resp or "")
    m = re.search(r"rc_live[A-Za-z0-9_\-]{10,}", resp or "")
    out["key"] = m.group(0) if m else None
    if not out["key"]:
        m = re.search(r"(?:key|apiKey|kunci)[^<]{0,40}", resp or "", re.I)
        out["hint"] = (m.group(0)[:200] if m else (resp or "")[:300])
    out["okText"] = (resp or "")[:0]
    if out["key"]:
        import urllib.request
        req = urllib.request.Request(BASE + "/chat/completions",
            data=json.dumps({"model": FREE, "messages": [{"role": "user", "content": "hi"}], "max_tokens": 8}).encode(),
            headers={"Authorization": "Bearer " + out["key"], "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                out["call"] = (r.status, r.read().decode()[:300])
        except Exception as e:
            out["call"] = (getattr(e, "code", 0), (e.read().decode()[:300] if hasattr(e, "read") else str(e)[:300]))
        os.makedirs("bahan", exist_ok=True)
        path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "bahan", "runcomputer-acc.json")
        try:
            accs = json.load(open(path))
        except Exception:
            accs = []
        accs.append({"email": addr, "key": out["key"]})
        json.dump(accs, open(path, "w"), indent=1)

print(json.dumps(out)[:2000])
