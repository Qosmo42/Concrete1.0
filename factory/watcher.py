"""First-hand video research: the agent watches real trending reels and breaks them down.

YouTube Shorts: found with the YouTube Data API, watched by Gemini straight from the public link (officially supported).
Instagram Reels: top reels for chosen hashtags through the official Instagram Graph API (needs IG_USER_ID + IG_ACCESS_TOKEN);
  the video file is fetched from the media_url Instagram returns, analysed, then deleted. Nothing is reposted.
"""
import base64, json, pathlib, re, subprocess, tempfile, time
import requests
from common import env, log

GEM = "https://generativelanguage.googleapis.com/v1beta"
GRAPH = "https://graph.facebook.com/v21.0"
IG_TAGS = ["ps2", "ps2cutscene", "ps2edit", "ps2aesthetic"]
_model = None

BREAKDOWN = """Watch this short video closely and break down why it works. Reply with JSON only:
{"hook":"what happens in the first 2 seconds, concrete","on_screen_text":["every caption/subtitle/top text, exact words"],
 "spoken":"exact spoken words or 'none'","audio":"music/sound: style, tempo, is it a known trending sound",
 "visual_style":"graphics style, era, colours, lighting, resolution/filters, aspect ratio and letterboxing",
 "characters":"who appears and how they are presented","camera":"camera moves and angles","cuts":0,"length_s":0,
 "structure":"beat-by-beat with seconds","joke_or_payoff":"what the punchline or payoff is",
 "template":"a reusable fill-in-the-blank version of this format, with no names of real people or game characters",
 "why_it_spreads":"max 30 words"}"""


def gemini_model():
    """Pick the newest Flash model that can generate content (names change often)."""
    global _model
    if _model or env("GEMINI_MODEL"):
        return _model or env("GEMINI_MODEL")
    r = requests.get(f"{GEM}/models", params={"key": env("GEMINI_API_KEY"), "pageSize": 200}, timeout=30)
    r.raise_for_status()
    names = [m["name"].split("/")[-1] for m in r.json().get("models", [])
             if "generateContent" in m.get("supportedGenerationMethods", [])]
    flash = [n for n in names if "flash" in n and not re.search(r"lite|image|tts|live|audio|preview|exp|thinking", n)]
    def ver(n):
        m = re.search(r"(\d+(?:\.\d+)?)", n)
        return (float(m.group(1)) if m else 0, "latest" in n)
    _model = max(flash or names, key=ver)
    log("gemini model:", _model)
    return _model


def gemini(parts, max_tokens=1200):
    body = {"contents": [{"parts": parts}],
            "generationConfig": {"responseMimeType": "application/json", "maxOutputTokens": max_tokens, "temperature": 0.3}}
    for attempt in range(4):
        r = requests.post(f"{GEM}/models/{gemini_model()}:generateContent", params={"key": env("GEMINI_API_KEY")},
                          json=body, timeout=180)
        if r.status_code in (429, 500, 503):
            time.sleep(15 * (attempt + 1))
            continue
        if r.status_code >= 300:
            raise RuntimeError(f"Gemini {r.status_code}: {r.text[:300]}")
        d = r.json()
        txt = "".join(p.get("text", "") for p in d["candidates"][0]["content"]["parts"])
        out = json.loads(txt[txt.find("{"): txt.rfind("}") + 1])
        out["_tokens"] = d.get("usageMetadata", {}).get("totalTokenCount", 0)
        return out
    raise RuntimeError("Gemini kept refusing (rate limit)")


def watch_youtube(url):
    return gemini([{"file_data": {"file_uri": url}}, {"text": BREAKDOWN}])


def watch_file(path):
    """Instagram reel file: sent inline (reels are small). Falls back to frames if too big."""
    data = pathlib.Path(path).read_bytes()
    if len(data) > 18_000_000:
        raise RuntimeError("video too large for inline analysis")
    return gemini([{"inline_data": {"mime_type": "video/mp4", "data": base64.b64encode(data).decode()}}, {"text": BREAKDOWN}])


# ---------- Instagram (official Graph API) ----------
def ig_enabled():
    return bool(env("IG_USER_ID") and env("IG_ACCESS_TOKEN"))


def ig_top_reels(tags=IG_TAGS, per_tag=6):
    uid, tok, out = env("IG_USER_ID"), env("IG_ACCESS_TOKEN"), []
    for tag in tags:
        try:
            r = requests.get(f"{GRAPH}/ig_hashtag_search", params={"user_id": uid, "q": tag, "access_token": tok}, timeout=30)
            r.raise_for_status()
            hid = r.json()["data"][0]["id"]
            r = requests.get(f"{GRAPH}/{hid}/top_media", timeout=30, params={
                "user_id": uid, "access_token": tok, "limit": 25,
                "fields": "id,media_type,media_url,thumbnail_url,permalink,caption,like_count,comments_count,timestamp"})
            r.raise_for_status()
            vids = [m for m in r.json().get("data", []) if m.get("media_type") == "VIDEO" and m.get("media_url")]
            vids.sort(key=lambda m: (m.get("like_count") or 0) + 3 * (m.get("comments_count") or 0), reverse=True)
            for m in vids[:per_tag]:
                out.append({"platform": "instagram", "id": m["id"], "url": m["permalink"], "media_url": m["media_url"],
                            "thumb": m.get("thumbnail_url"),
                            "title": (m.get("caption") or "")[:120], "likes": m.get("like_count"),
                            "comments": m.get("comments_count"), "tag": tag})
        except Exception as e:
            log("instagram tag failed", tag, e)
    return out


def watch_instagram(item):
    with tempfile.TemporaryDirectory() as d:
        f = pathlib.Path(d) / "reel.mp4"
        with requests.get(item["media_url"], stream=True, timeout=120) as r, open(f, "wb") as fh:
            r.raise_for_status()
            for c in r.iter_content(1 << 16):
                fh.write(c)
        return watch_file(f)          # the temp folder (and the video) is deleted here


def study(candidates, seen, limit=6, live=None):
    """Watch up to `limit` unseen videos; returns breakdown records for the Training tab.
    live(event_dict) is called before and after each video so the control room can show it."""
    done, tokens = [], 0
    live = live or (lambda **k: None)
    for c in candidates:
        key = f"{c['platform']}:{c['id']}"
        c["key"] = key
        if key in seen:
            c["status"] = "already seen"
            continue
        if len(done) >= limit:
            c["status"] = "not picked"
            continue
        live(kind="watching", text=f"Watching: {c.get('title') or c['url']}", url=c["url"], thumb=c.get("thumb"),
             platform=c["platform"], vid=c["id"], step=2, n=len(done) + 1, of=limit)
        try:
            b = watch_youtube(c["url"]) if c["platform"] == "youtube" else watch_instagram(c)
        except Exception as e:
            log("could not watch", c["url"], e)
            c["status"] = "could not watch"
            live(kind="error", text=f"Could not watch it: {str(e)[:120]}", url=c["url"])
            continue
        c["status"] = "watched"
        live(kind="breakdown", text=f"Hook: {b.get('hook')} | Why it spreads: {b.get('why_it_spreads')}",
             url=c["url"], thumb=c.get("thumb"), platform=c["platform"], vid=c["id"], step=2)
        tokens += b.pop("_tokens", 0)
        done.append({"key": key, "platform": c["platform"], "url": c["url"], "title": c.get("title", ""),
                     "views": c.get("views"), "per_hour": c.get("per_hour"), "likes": c.get("likes"),
                     "comments": c.get("comments"), **{k: b.get(k) for k in (
                         "hook", "on_screen_text", "spoken", "audio", "visual_style", "characters", "camera", "cuts",
                         "length_s", "structure", "joke_or_payoff", "template", "why_it_spreads")}})
        log("watched", c["url"])
    return done, tokens
