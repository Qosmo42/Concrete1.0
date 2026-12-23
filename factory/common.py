"""Settings, logging and the Supabase REST client shared by every job."""
import json, os, pathlib, sys, time
import requests

ROOT = pathlib.Path(__file__).resolve().parent.parent


def load_env():
    """Read KEY=value lines from .env at the repo root (local runs). GitHub Actions sets real env vars."""
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env()
def env(key, default=None):
    """An empty value counts as missing (GitHub Actions passes unset secrets and variables as "")."""
    return os.environ.get(key) or default


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, file=sys.stderr, flush=True)


class Supabase:
    def __init__(self):
        self.url = env("SUPABASE_URL", "").rstrip("/")
        key = env("SUPABASE_SERVICE_KEY", "")
        if not (self.url and key):
            raise SystemExit("SUPABASE_URL and SUPABASE_SERVICE_KEY are missing")
        self.h = {"apikey": key}
        if not key.startswith("sb_"):          # legacy service_role JWT also needs a bearer header
            self.h["Authorization"] = f"Bearer {key}"

    def _ok(self, r):
        if r.status_code >= 300:
            raise RuntimeError(f"Supabase {r.request.method} {r.url} -> {r.status_code}: {r.text[:300]}")
        return r

    def select(self, table, query):
        return self._ok(requests.get(f"{self.url}/rest/v1/{table}?{query}", headers=self.h, timeout=30)).json()

    def insert(self, table, row):
        h = {**self.h, "Prefer": "return=representation"}
        return self._ok(requests.post(f"{self.url}/rest/v1/{table}", headers=h, json=row, timeout=30)).json()[0]

    def update(self, table, match, patch):
        h = {**self.h, "Prefer": "return=representation"}
        return self._ok(requests.patch(f"{self.url}/rest/v1/{table}?{match}", headers=h, json=patch, timeout=30)).json()

    def upsert(self, table, rows, on_conflict):
        h = {**self.h, "Prefer": "resolution=merge-duplicates"}
        self._ok(requests.post(f"{self.url}/rest/v1/{table}?on_conflict={on_conflict}", headers=h, json=rows, timeout=30))

    def settings(self):
        return {r["key"]: r["value"] for r in self.select("settings", "select=key,value")}

    def upload(self, path, file, mime="video/mp4"):
        h = {**self.h, "Content-Type": mime, "x-upsert": "true"}
        with open(file, "rb") as fh:
            self._ok(requests.post(f"{self.url}/storage/v1/object/reels/{path}", headers=h, data=fh, timeout=300))
        return f"{self.url}/storage/v1/object/public/reels/{path}"

    def remove(self, paths):
        if paths:
            self._ok(requests.delete(f"{self.url}/storage/v1/object/reels", headers=self.h, json={"prefixes": paths}, timeout=60))
