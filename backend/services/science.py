"""v9.1 free science services, always called from the server (never from the browser).

- Wikipedia (fr/ar) page summaries: no key.
- USGS earthquake feeds (GeoJSON): no key, public domain.
- RCSB Protein Data Bank structure files: no key, CC0.
- AI image generation: Cloudflare Workers AI (free daily allowance, needs an account id and a
  token) or Pollinations (free, anonymous, slower; optional token).

Why a server proxy: the site's Content-Security-Policy only allows its own origin, students'
IP addresses are not handed to third parties, answers are cached (fewer calls, faster pages,
still usable when a service is briefly down), and every answer is checked and trimmed here.
"""
from __future__ import annotations

import base64
import re
import threading
import time
from collections import OrderedDict
from urllib.parse import quote

import requests
from flask import current_app

UA = "SVT-AI/9.2 (educational site; server-side cache)"
TIMEOUT = 12


class ServiceError(Exception):
    """A friendly French message for the user; `status` is the HTTP status to answer with."""

    def __init__(self, message: str, status: int = 502, fallback: bool = False, detail: str = ""):
        super().__init__(message)
        self.status = status
        self.fallback = fallback      # another provider may still succeed
        self.detail = detail          # technical cause, for the server log (never secrets)


class _TTLCache:
    def __init__(self, size: int):
        self.size, self.data, self.lock = size, OrderedDict(), threading.Lock()

    def get(self, key):
        with self.lock:
            hit = self.data.get(key)
            if hit is None or hit[0] < time.time():
                return None
            self.data.move_to_end(key)
            return hit[1]

    def stale(self, key):
        """The last value even if expired: better an older answer than none when a service is down."""
        with self.lock:
            hit = self.data.get(key)
            return hit[1] if hit else None

    def put(self, key, value, ttl: float):
        with self.lock:
            self.data[key] = (time.time() + ttl, value)
            self.data.move_to_end(key)
            while len(self.data) > self.size:
                self.data.popitem(last=False)


_wiki = _TTLCache(500)
_quakes = _TTLCache(8)
_pdb = _TTLCache(24)


def _get(url: str, *, params=None, timeout=TIMEOUT, max_bytes=2_000_000, headers=None, redirects=True) -> requests.Response:
    h = {"User-Agent": UA, **(headers or {})}
    try:
        r = requests.get(url, params=params, timeout=timeout, headers=h, stream=True, allow_redirects=redirects)
        body = r.raw.read(max_bytes + 1, decode_content=True)
    except requests.RequestException:
        raise ServiceError("Service externe injoignable pour le moment. Réessayez plus tard.")
    if len(body) > max_bytes:
        raise ServiceError("Réponse trop volumineuse.")
    r._content = body
    return r


# --------------------------------------------------------------------------- Wikipedia
WIKI_LANGS = ("fr", "ar")
_THUMB_HOST = "https://upload.wikimedia.org/"


def wiki_summary(query: str, lang: str = "fr") -> dict | None:
    query = re.sub(r"\s+", " ", (query or "")).strip()[:120]
    if lang not in WIKI_LANGS or len(query) < 2:
        raise ServiceError("Recherche invalide.", 400)
    key = (lang, query.lower())
    if (hit := _wiki.get(key)) is not None:
        return hit or None
    base = f"https://{lang}.wikipedia.org"
    try:
        title = _wiki_title(base, query)
        data = None
        if title:
            r = _get(f"{base}/api/rest_v1/page/summary/{quote(title.replace(' ', '_'), safe='')}")
            if r.status_code == 200:
                j = r.json()
                if j.get("type") != "disambiguation" and j.get("extract"):
                    thumb = (j.get("thumbnail") or {}).get("source") or ""
                    data = {"title": j.get("title") or title, "extract": j["extract"][:1500],
                            "url": ((j.get("content_urls") or {}).get("desktop") or {}).get("page")
                            or f"{base}/wiki/{quote(title.replace(' ', '_'))}",
                            "thumb": thumb if thumb.startswith(_THUMB_HOST) else None, "lang": lang}
    except ServiceError:
        if (old := _wiki.stale(key)) is not None:
            return old or None
        raise
    except ValueError:
        raise ServiceError("Réponse inattendue de Wikipédia.")
    _wiki.put(key, data or {}, 86400 if data else 3600)
    return data


def _wiki_title(base: str, query: str) -> str | None:
    """Best matching article title (handles accents, plurals, small typos)."""
    r = _get(f"{base}/w/api.php", params={"action": "opensearch", "search": query, "limit": 1,
                                         "namespace": 0, "format": "json", "redirects": "resolve"})
    if r.status_code != 200:
        raise ServiceError("Wikipédia ne répond pas pour le moment.")
    try:
        found = r.json()[1]
    except (ValueError, IndexError, TypeError):
        return None
    return found[0] if found else None


def wiki_thumb(src: str) -> tuple[bytes, str]:
    if not src.startswith(_THUMB_HOST) or ".." in src:
        raise ServiceError("Image refusée.", 400)
    r = _get(src, max_bytes=1_500_000, redirects=False)
    ctype = r.headers.get("Content-Type", "").split(";")[0]
    if r.status_code != 200 or ctype not in ("image/jpeg", "image/png", "image/webp", "image/gif"):
        raise ServiceError("Image indisponible.", 404)
    return r.content, ctype


# --------------------------------------------------------------------------- USGS earthquakes
QUAKE_FEEDS = {("day", "2.5"), ("week", "2.5"), ("week", "4.5"), ("month", "4.5"), ("month", "significant"),
               ("day", "all"), ("week", "significant")}


def quakes(period: str, level: str) -> dict:
    if (period, level) not in QUAKE_FEEDS:
        raise ServiceError("Flux inconnu.", 400)
    key = (period, level)
    if (hit := _quakes.get(key)) is not None:
        return hit
    url = f"https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/{level}_{period}.geojson"
    try:
        r = _get(url, max_bytes=8_000_000, timeout=20)
        if r.status_code != 200:
            raise ServiceError("Le service sismique (USGS) ne répond pas pour le moment.")
        feats = r.json().get("features") or []
    except (ServiceError, ValueError) as exc:
        if (old := _quakes.stale(key)) is not None:
            return {**old, "stale": True}
        raise exc if isinstance(exc, ServiceError) else ServiceError("Réponse inattendue du service sismique.")
    items = []
    for f in feats[:1500]:
        p, g = f.get("properties") or {}, (f.get("geometry") or {}).get("coordinates") or []
        if len(g) < 3 or p.get("mag") is None:
            continue
        items.append({"id": str(f.get("id", ""))[:40], "mag": round(float(p["mag"]), 1),
                      "place": str(p.get("place") or "")[:140], "time": int(p.get("time") or 0),
                      "lon": round(float(g[0]), 3), "lat": round(float(g[1]), 3), "depth": round(float(g[2] or 0), 1),
                      "tsunami": bool(p.get("tsunami")), "url": str(p.get("url") or "")[:200]})
    items.sort(key=lambda q: -q["time"])
    data = {"items": items, "period": period, "level": level, "fetched_at": int(time.time()), "stale": False}
    _quakes.put(key, data, 300)
    return data


# --------------------------------------------------------------------------- RCSB PDB
PDB_ID = re.compile(r"^[1-9][A-Za-z0-9]{3}$")
PDB_MAX = 6_000_000


def pdb_file(pdb_id: str) -> str:
    if not PDB_ID.match(pdb_id or ""):
        raise ServiceError("Identifiant PDB invalide (4 caractères, ex. 1BNA).", 400)
    pdb_id = pdb_id.upper()
    if (hit := _pdb.get(pdb_id)) is not None:
        return hit
    r = _get(f"https://files.rcsb.org/download/{pdb_id}.pdb", max_bytes=PDB_MAX, timeout=25)
    if r.status_code == 404:
        raise ServiceError("Structure introuvable (ou trop grande pour le format PDB).", 404)
    if r.status_code != 200:
        raise ServiceError("La banque de protéines (RCSB) ne répond pas pour le moment.")
    text = r.content.decode("ascii", "replace")
    # Keep only what the viewer reads: smaller, and no arbitrary text reaches the page.
    keep = [ln[:80] for ln in text.splitlines() if ln.startswith(("ATOM  ", "HETATM", "TITLE ", "HELIX ", "SHEET ", "TER", "ENDMDL"))]
    if not any(ln.startswith(("ATOM", "HETATM")) for ln in keep):
        raise ServiceError("Fichier de structure vide.", 404)
    out = "\n".join(keep)
    _pdb.put(pdb_id, out, 7 * 86400)
    return out


# --------------------------------------------------------------------------- AI images
STYLES = {
    "schema": "clean educational scientific illustration, textbook diagram style, flat colors, white background, no text, of: ",
    "realiste": "realistic high quality scientific photograph, natural light, sharp focus, of: ",
    "dessin": "hand-drawn biology textbook pencil sketch, clean lines, white paper, no text, of: ",
    "3d": "3D render, soft studio lighting, scientific visualization, clean background, of: ",
}
# A short list on purpose (students' site): obvious sexual or gory requests are refused up front;
# Pollinations also gets `safe=true`.
_BLOCK = re.compile(r"\b(nud(e|ity|ité)|naked|nue?s?\b|sex|porn|xxx|hentai|seins?|boobs?|gore|decapit|décapit|suicide|"
                    r"عاري|جنس|إباح)", re.I)


def image_provider() -> str | None:
    c = current_app.config
    choice = (c.get("IMAGE_GEN_PROVIDER") or "auto").lower()
    has_cf = bool(_clean(c.get("CLOUDFLARE_ACCOUNT_ID")) and _clean(c.get("CLOUDFLARE_API_TOKEN")))
    has_gemini = bool(_clean(c.get("GEMINI_API_KEY")) and _clean(c.get("GEMINI_IMAGE_MODEL")))
    if choice == "off":
        return None
    if choice == "cloudflare":
        return "cloudflare" if has_cf else None
    if choice == "gemini":
        return "gemini" if has_gemini else None
    if choice == "pollinations":
        return "pollinations"
    return "cloudflare" if has_cf else ("gemini" if has_gemini else "pollinations")


def check_prompt(prompt: str) -> str:
    prompt = re.sub(r"\s+", " ", prompt or "").strip()
    if len(prompt) < 3:
        raise ServiceError("Décrivez l’image en quelques mots.", 400)
    if len(prompt) > 400:
        raise ServiceError("Description trop longue (400 caractères maximum).", 400)
    if _BLOCK.search(prompt):
        raise ServiceError("Cette demande n’est pas adaptée à un site scolaire.", 400)
    return prompt


_poll_lock = threading.Lock()
_poll_last = [0.0]


def generate_image(prompt: str, style: str, provider: str, seed: int) -> bytes:
    full = STYLES.get(style, STYLES["schema"]) + prompt
    c = current_app.config
    if provider == "cloudflare":
        return _cloudflare_image(full, seed)
    if provider == "gemini":
        return _gemini_image(full)
    return _pollinations_image(full, seed)


def _gemini_image(full: str) -> bytes:
    """Gemini image model through its OpenAI-compatible images endpoint (v9.2)."""
    c = current_app.config
    try:
        r = requests.post(f"{c.get('GEMINI_BASE_URL')}/images/generations", timeout=90,
                          headers={"Authorization": f"Bearer {_clean(c.get('GEMINI_API_KEY'))}", "User-Agent": UA},
                          json={"model": _clean(c.get("GEMINI_IMAGE_MODEL")), "prompt": full[:2000], "n": 1,
                                "response_format": "b64_json"})
    except requests.RequestException:
        raise ServiceError("Gemini ne répond pas.", 502, fallback=True, detail="network error")
    try:
        j = r.json()
    except ValueError:
        j = {}
    if r.status_code != 200:
        err = j[0] if isinstance(j, list) and j else j
        msg = ((err or {}).get("error") or {}).get("message", "") if isinstance(err, dict) else ""
        detail = f"HTTP {r.status_code} {msg}"[:300]
        if r.status_code == 429:
            raise ServiceError("Quota Gemini atteint pour le moment.", 429, fallback=True, detail=detail)
        raise ServiceError("Gemini n’a pas créé l’image (clé, modèle ou quota).", 502, fallback=True, detail=detail)
    try:
        return base64.b64decode(j["data"][0]["b64_json"])
    except (KeyError, IndexError, TypeError, ValueError):
        raise ServiceError("Image Gemini illisible.", 502, fallback=True, detail="bad payload")


def _clean(value) -> str:
    """Values pasted into .env often keep spaces or quotes: "abc " -> abc."""
    return str(value or "").strip().strip('"').strip("'").strip()


def _cloudflare_image(full: str, seed: int) -> bytes:
    c = current_app.config
    account, token = _clean(c.get("CLOUDFLARE_ACCOUNT_ID")), _clean(c.get("CLOUDFLARE_API_TOKEN"))
    url = f"https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/@cf/black-forest-labs/flux-1-schnell"
    try:
        r = requests.post(url, json={"prompt": full[:2048], "steps": 6, "seed": seed}, timeout=60,
                          headers={"Authorization": f"Bearer {token}", "User-Agent": UA})
    except requests.RequestException:
        raise ServiceError("Cloudflare ne répond pas.", 502, fallback=True, detail="network error")
    ctype = (r.headers.get("Content-Type") or "").split(";")[0]
    if r.status_code == 200 and ctype.startswith("image/"):
        return r.content                      # some Workers AI image models answer with raw bytes
    try:
        j = r.json()
    except ValueError:
        j = {}
    errors = j.get("errors") if isinstance(j, dict) else None
    detail = "; ".join(f"{e.get('code')}: {e.get('message')}" for e in errors if isinstance(e, dict))[:300] if errors else ""
    detail = f"HTTP {r.status_code} {detail}".strip()
    if r.status_code in (401, 403) or "auth" in detail.lower() or "route" in detail.lower():
        raise ServiceError("Clé Cloudflare refusée : vérifiez CLOUDFLARE_ACCOUNT_ID et le jeton (permission « Workers AI »).",
                           502, fallback=True, detail=detail)
    if r.status_code == 429:
        raise ServiceError("Quota gratuit Cloudflare du jour atteint.", 429, fallback=True, detail=detail)
    result = j.get("result") if isinstance(j, dict) else None
    img = result.get("image") if isinstance(result, dict) else (j.get("image") if isinstance(j, dict) else None)
    if r.status_code != 200 or not img:
        raise ServiceError("Cloudflare n’a pas créé l’image.", 502, fallback=True,
                           detail=detail)
    try:
        return base64.b64decode(img, validate=False)
    except (ValueError, TypeError):
        raise ServiceError("Image reçue illisible.", 502, fallback=True, detail="bad base64")


def _pollinations_image(full: str, seed: int) -> bytes:
    c = current_app.config
    # Pollinations: anonymous requests are throttled per server IP, so requests are spaced here.
    token = _clean(c.get("POLLINATIONS_TOKEN"))
    with _poll_lock:
        wait = (_poll_last[0] + (0 if token else 15)) - time.time()
        if wait > 20:
            raise ServiceError("Le service d’images est occupé. Réessayez dans quelques secondes.", 429)
        if wait > 0:
            time.sleep(wait)
        _poll_last[0] = time.time()
    params = {"width": 1024, "height": 768, "nologo": "true", "safe": "true", "seed": seed, "model": "flux"}
    headers = {"Authorization": f"Bearer {token}"} if token else None
    r = _get(f"https://image.pollinations.ai/prompt/{quote(full, safe='')}", params=params, timeout=90,
             max_bytes=8_000_000, headers=headers)
    if r.status_code == 429:
        raise ServiceError("Le service d’images est occupé. Réessayez dans quelques secondes.", 429)
    if r.status_code != 200 or not r.headers.get("Content-Type", "").startswith("image/"):
        raise ServiceError("Le service d’images n’a pas pu créer cette image. Reformulez ou réessayez.")
    return r.content
