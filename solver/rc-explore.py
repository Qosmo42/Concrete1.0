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
addr = IMAP_USER.split("@")[0] + "+rc" + "".join(random.choices(string.ascii_lowercase + string.digits, k=8)) + "@gmail.com"
out = {"email": addr}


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
    pg.wait_for_timeout(6000)

    def post(action, body):
        return pg.evaluate(
            """([a,b]) => fetch('auth.php?action='+a,{method:'POST',credentials:'same-origin',
                 headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.text())""",
            [action, body])

    tok = ""
    for _ in range(15):
        tok = pg.evaluate("(()=>{const e=document.querySelector('[name=cf-turnstile-response]');return e?e.value:''})()")
        if tok:
            break
        pg.wait_for_timeout(2000)
    out["token_len"] = len(tok or "")
    out["ts_html"] = pg.evaluate("document.querySelector('#authTs').innerHTML.slice(0,500)")
    out["send"] = (post("send_code", {"email": addr, "cf_token": tok or ""}))[:400]
    code = code_for(addr)
    out["code"] = bool(code)
    if not code:
        print(json.dumps(out)[:2500])
        raise SystemExit
    out["verify"] = post("verify_code", {"email": addr, "code": code, "name": "Farm"})[:400]
    pg.goto("https://runcomputer.id/dashboard.php", wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(5000)
    out["dash"] = pg.url
    out["text"] = pg.inner_text("body")[:3000]
    out["links"] = pg.evaluate("[...document.querySelectorAll('a')].map(a=>a.getAttribute('href')).filter(Boolean)")
    out["ids"] = pg.evaluate("[...document.querySelectorAll('[id]')].map(e=>e.id).slice(0,80)")

print(json.dumps(out)[:5000])
