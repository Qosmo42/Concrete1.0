"""Minimal GitHub REST client (no `gh` CLI needed). Uses the stored token, falling back to `gh auth token`."""
import base64, json, ssl, urllib.error, urllib.request
try:
    import certifi
    _SSL = ssl.create_default_context(cafile=certifi.where())
except Exception:
    _SSL = None
import secrets_store as sec, sorne_cloud as cloud
def token(): return sec.get(cloud.PAT) or cloud.gh_token()
def call(method, path, body=None, accept="application/vnd.github+json", raw=False):
    t = token()
    if not t: raise RuntimeError("No GitHub token available")
    req = urllib.request.Request("https://api.github.com" + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": f"Bearer {t}", "Accept": accept, "User-Agent": "sorne", "X-GitHub-Api-Version": "2022-11-28"})
    try:
        d = urllib.request.urlopen(req, timeout=30, context=_SSL).read().decode()
        return d if raw else json.loads(d)
    except urllib.error.HTTPError as e: raise RuntimeError(f"GitHub {e.code}: {e.read().decode()[:200]}")
def login(): return call("GET", "/user")["login"]
def repos():
    out = []
    for page in (1, 2):
        r = call("GET", f"/user/repos?per_page=100&page={page}&sort=updated&affiliation=owner,collaborator,organization_member")
        out += [x["full_name"] for x in r]
        if len(r) < 100: break
    return out
def sorne_prs(repo):
    out = []
    for p in call("GET", f"/repos/{repo}/pulls?state=all&per_page=30&sort=created&direction=desc"):
        if p["head"]["ref"].startswith("sorne/"):
            out.append({"url": p["html_url"], "title": p["title"], "number": p["number"], "headRefName": p["head"]["ref"], "state": "MERGED" if p.get("merged_at") else p["state"].upper()})
    return out[:10]
def compare_diff(repo, base, branch): return call("GET", f"/repos/{repo}/compare/{base}...{branch}", accept="application/vnd.github.diff", raw=True)
def create_repo(name):
    r = call("POST", "/user/repos", {"name": name, "private": True, "auto_init": True}); return r["full_name"], r.get("default_branch", "main")
def git_auth_args():
    """Extra args for `git clone` so the token is never written into .git/config."""
    t = token(); b = base64.b64encode(f"x-access-token:{t}".encode()).decode()
    return ["-c", f"http.https://github.com/.extraheader=AUTHORIZATION: basic {b}"]
