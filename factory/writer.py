"""Topics in, scripts out. One small LLM call writes every reel in a batch (about 2,000 tokens a day)."""
import json, re, time, html
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone, timedelta
import requests
from common import env, log

FEEDS = [
    "https://hnrss.org/newest?q=AI+tool&points=40",
    "https://www.producthunt.com/feed",
    "https://techcrunch.com/category/artificial-intelligence/feed/",
    "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml",
]
STYLES = ["Tool comparison", "Before and after", "Number list", "Question", "Secret feature", "Myth vs fact"]
UA = {"User-Agent": "Mozilla/5.0 (compatible; reel-factory/1.0)"}


def _date(s):
    try:
        return parsedate_to_datetime(s)
    except Exception:
        try:
            return datetime.fromisoformat(s.replace("Z", "+00:00"))
        except Exception:
            return datetime.now(timezone.utc)


def fetch_topics(skip_urls=(), skip_words=(), days=4, limit=14):
    """Newest AI-tool headlines from RSS/Atom feeds. Each feed may fail on its own."""
    items, cutoff = [], datetime.now(timezone.utc) - timedelta(days=days)
    for url in FEEDS:
        try:
            root = ET.fromstring(requests.get(url, headers=UA, timeout=20).content)
        except Exception as e:
            log("feed failed", url, e)
            continue
        for it in root.iter():
            tag = it.tag.split("}")[-1]
            if tag not in ("item", "entry"):
                continue
            get = lambda n: next((c for c in it if c.tag.split("}")[-1] == n), None)
            t, l, d = get("title"), get("link"), get("pubDate") or get("published") or get("updated")
            title = html.unescape((t.text or "").strip()) if t is not None else ""
            link = (l.get("href") or l.text or "").strip() if l is not None else ""
            when = _date(d.text) if d is not None and d.text else datetime.now(timezone.utc)
            if when.tzinfo is None:
                when = when.replace(tzinfo=timezone.utc)
            if not title or when < cutoff or link in skip_urls:
                continue
            if any(w.lower() in title.lower() for w in skip_words):
                continue
            items.append({"title": title[:140], "url": link, "when": when})
    items.sort(key=lambda x: x["when"], reverse=True)
    seen, out = set(), []
    for i in items:
        k = re.sub(r"\W+", " ", i["title"].lower())[:50]
        if k not in seen:
            seen.add(k)
            out.append(i)
    return out[:limit]


def _llm(system, user, max_tokens, temperature=0.8, effort="low"):
    base = env("LLM_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")
    model = env("LLM_MODEL") or "openai/gpt-oss-120b"
    body = {"model": model, "temperature": temperature, "max_tokens": max_tokens,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    if "gpt-oss" in model:
        body["reasoning_effort"] = effort          # keeps hidden thinking (and tokens) small
    for attempt in range(4):
        r = requests.post(f"{base}/chat/completions", json=body, timeout=90,
                          headers={"Authorization": f"Bearer {env('LLM_API_KEY')}"})
        if r.status_code == 429 or r.status_code >= 500:
            time.sleep(10 * (attempt + 1))
            continue
        if r.status_code >= 300:
            raise RuntimeError(f"LLM {r.status_code}: {r.text[:300]}")
        data = r.json()
        u = data.get("usage", {})
        log(f"LLM {model}: {u.get('prompt_tokens')} in + {u.get('completion_tokens')} out tokens")
        txt = data["choices"][0]["message"]["content"]
        obj = json.loads(txt[txt.find("{"): txt.rfind("}") + 1])
        obj["_tokens"] = u.get("total_tokens", 0)
        return obj
    raise RuntimeError("LLM kept refusing (rate limit or outage)")


SYSTEM = ("You write scripts for 30-40 second vertical videos on a faceless account about AI tools that save people time. "
          "Voice: friendly, fast, concrete. Reply with JSON only.")


def write_reels(topics, n, settings, avoid_titles=()):
    """Return n reel dicts. Keeps the prompt short on purpose."""
    playbook = settings.get("playbook") or ""
    top = ", ".join(settings.get("top_styles") or []) or "none yet"
    avoid = "; ".join(list(settings.get("avoid_list") or []) + list(avoid_titles))[:500]
    news = "\n".join(f"{i+1}. {t['title']}" for i, t in enumerate(topics)) or "(no news today: use evergreen time-saving AI tips)"
    user = f"""Make {n} reels, each from a different numbered item (or an evergreen tip if none fit).
Items:
{news}

Best hook styles so far: {top}
Viral patterns to use: {playbook[:700] or "strong first-2-second hook, one concrete payoff, fast pace"}
Never do: {avoid or "nothing listed"}

Rules:
- hook: max 8 words, spoken first, makes people stop scrolling. No clickbait lies.
- script: 105-125 words (about 35 seconds spoken), starts with the hook, plain spoken English, one concrete how-to or payoff, ends with "Follow for more AI shortcuts."
- Only state facts in the item or widely known. No invented prices, numbers or features.
- style: one of {", ".join(STYLES)}
- caption: max 150 characters. hashtags: 4-6, space separated.
- scenes: 4 stock-footage searches, 1-3 plain visual words each, cinematic and moody (e.g. "city night rain", "neon street", "typing laptop dark").
- objective: 2-5 words, the viewer's goal like a game quest ("Win back 1 hour"). speaker: the tool name or "GUIDE", max 14 characters.
JSON: {{"reels":[{{"item":1,"topic":"","style":"","hook":"","script":"","caption":"","hashtags":"","objective":"","speaker":"","scenes":["","","",""]}}]}}"""
    reels = _llm(SYSTEM, user, 450 * n + 200).get("reels", [])[:n]
    for r in reels:
        i = r.get("item")
        src = topics[i - 1] if isinstance(i, int) and 0 < i <= len(topics) else None
        r["source_url"] = src["url"] if src else None
        r["style"] = r.get("style") if r.get("style") in STYLES else "Tool comparison"
        r["scenes"] = [s for s in (r.get("scenes") or []) if s][:5] or ["laptop work", "office", "phone", "technology"]
    if len(reels) < n:
        raise RuntimeError(f"LLM returned {len(reels)} of {n} reels")
    return reels


SAMPLE = {"topic": "Meeting notes", "style": "Tool comparison", "source_url": None,
          "hook": "Stop taking meeting notes by hand",
          "script": "Stop taking meeting notes by hand. A free AI note taker can join your call, write the notes, and list who owes what. "
                    "Connect your calendar once, turn on auto join, and forget about it. When the call ends you get a clean summary, "
                    "the decisions, and every action item, ready to paste into email. "
                    "You can even ask it questions later, like what did we decide about the budget, and it answers from the transcript. "
                    "Most of these tools have a free plan that covers a few meetings a week. That is an hour back every week. Follow for more AI shortcuts.",
          "caption": "Your next meeting can write its own notes.", "hashtags": "#aitools #productivity #meetings #worksmarter",
          "objective": "Win back 1 hour", "speaker": "GUIDE",
          "scenes": ["video call", "typing laptop", "office meeting", "phone notification"]}


MEME_SYSTEM = ("You write deadpan meme captions for an AI-tools account. The video is an original low-poly early-2000s game cutscene: "
               "a small robot on a balcony turns to the camera and one subtitle appears. Reply with JSON only.")


def write_memes(topics, n, settings, avoid_titles=()):
    """Short meme cutscenes (about 9 s, no voiceover). The caption carries the actual AI tip."""
    news = "\n".join(f"{i+1}. {t['title']}" for i, t in enumerate(topics[:8])) or "(none)"
    avoid = "; ".join(list(settings.get("avoid_list") or []) + list(avoid_titles))[:400]
    user = f"""Make {n} meme cutscenes. Use the news only if it gives a funny angle.
News: {news}
Trend notes: {(settings.get("playbook") or "")[:400] or "deadpan lore lines like 'you met me at a very ___ time in my life' are spreading"}
Never: {avoid or "nothing listed"}
Each:
- top: relatable setup for the black bar above the video, max 9 words ("me after...", "POV: ..."), or "" for none
- line: the deadpan subtitle, max 14 words, lowercase, no emoji. Vary the format; use the "very ___ time in my life" pattern at most once.
- caption: max 150 characters, names one real AI tool or tip that pays off the joke, ends with "tools in bio"
- hashtags: 5, include #ps2 and #aitools
- topic: 2-4 words. scene: "clouds" or "night". end: "Yes", "ThumbsUp", "Wave" or ""
JSON: {{"memes":[{{"topic":"","top":"","line":"","caption":"","hashtags":"","scene":"","end":""}}]}}"""
    memes = _llm(MEME_SYSTEM, user, 160 * n + 150).get("memes", [])[:n]
    for m in memes:
        m["format"] = "meme"
        m["style"] = "Meme cutscene"
        m["hook"] = (m.get("top") or m.get("line") or "")[:120]
        m["script"] = m.get("line") or ""
        m["scene"] = m.get("scene") if m.get("scene") in ("clouds", "night") else "clouds"
        m["end"] = m.get("end") if m.get("end") in ("Yes", "ThumbsUp", "Wave") else ""
        m["source_url"] = None
    if len(memes) < n:
        raise RuntimeError(f"LLM returned {len(memes)} of {n} memes")
    return memes
