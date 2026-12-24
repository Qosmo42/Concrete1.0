"""Cloud setup helpers: validate keys, create the environment / vault / agents, update the vault token."""
import hashlib, json, os, pathlib, ssl, subprocess, sys, urllib.request
try:
    import certifi
    _SSL = ssl.create_default_context(cafile=certifi.where())
except Exception:
    _SSL = None
import anthropic
import secrets_store as sec
KEY, PAT, PIN = "sorne-anthropic-key", "sorne-github-pat", "sorne-remote-pin"
GITHUB_MCP = "https://api.githubcopilot.com/mcp/"
def client(key=None): return anthropic.Anthropic(api_key=key or sec.get(KEY))
def check_key(key):
    """Returns None if the key works, else an error string."""
    try: anthropic.Anthropic(api_key=key).models.list(limit=1); return None
    except anthropic.AuthenticationError: return "Anthropic rejected this API key"
    except Exception as e: return f"Could not verify the key: {str(e)[:160]}"
def check_pat(pat):
    """Returns (login, error)."""
    try:
        r = urllib.request.urlopen(urllib.request.Request("https://api.github.com/user", headers={"Authorization": f"Bearer {pat}", "User-Agent": "sorne"}), timeout=15, context=_SSL)
        return json.load(r)["login"], None
    except Exception as e: return None, f"GitHub rejected the token: {str(e)[:120]}"
def gh_token():
    try: return subprocess.run(["gh", "auth", "token"], capture_output=True, text=True, timeout=15).stdout.strip() or None
    except Exception: return None
def ids(here):
    p = pathlib.Path(here) / ".agents.json"
    return json.loads(p.read_text()) if p.exists() else {}
def agent_id(here, model): return ids(here).get("opus" if model == "opus" else "sonnet")
def cloud_ready(here):
    h = pathlib.Path(here)
    return (h / ".environment_id").exists() and (h / ".vault_id").exists() and bool(ids(here).get("sonnet"))
def update_vault_token(c, here, tok):
    vault = (pathlib.Path(here) / ".vault_id").read_text().strip()
    cred = next((x for x in c.beta.vaults.credentials.list(vault_id=vault) if getattr(x, "archived_at", None) is None), None)
    if cred: c.beta.vaults.credentials.update(cred.id, vault_id=vault, auth={"type": "static_bearer", "token": tok})
    else: c.beta.vaults.credentials.create(vault_id=vault, display_name="github", auth={"type": "static_bearer", "mcp_server_url": GITHUB_MCP, "token": tok})
    (pathlib.Path(here) / ".vault_sync").write_text(hashlib.sha256(tok.encode()).hexdigest())
def cloud_init(here, key, pat, progress=print, name_suffix="", res_dir=None):
    """Idempotent: creates what is missing, updates agents in place."""
    here = pathlib.Path(here); res = pathlib.Path(res_dir or here); c = client(key)
    if not (here / ".environment_id").exists():
        progress("Creating cloud environment…")
        e = c.beta.environments.create(name="sorne-env" + name_suffix, config={"type": "cloud", "networking": {"type": "unrestricted"}})
        (here / ".environment_id").write_text(e.id)
    if not (here / ".vault_id").exists():
        progress("Creating vault for the GitHub token…")
        v = c.beta.vaults.create(display_name="sorne-github" + name_suffix); (here / ".vault_id").write_text(v.id)
        update_vault_token(c, here, pat)
    elif pat:
        progress("Updating the GitHub token in the vault…"); update_vault_token(c, here, pat)
    cur = ids(here)
    for model, f in (("sonnet", "sorne-sonnet.json"), ("opus", "sorne-opus.json")):
        cfg = json.loads((res / "agents" / f).read_text()); cfg["name"] += name_suffix
        if cur.get(model):
            progress(f"Updating {model} agent…"); a = c.beta.agents.retrieve(cur[model])
            c.beta.agents.update(cur[model], version=a.version, **cfg)
        else:
            progress(f"Creating {model} agent…"); cur[model] = c.beta.agents.create(**cfg).id
        (here / ".agents.json").write_text(json.dumps(cur))
    progress("Done.")
