"""Trend scout: learns what is going viral in AI-tool short videos, through official APIs only.

Every day it:
  1. searches YouTube Shorts (Data API v3) for AI-tool videos from the last 7 days, most viewed first,
  2. ranks them by views per hour since upload (speed of spread beats raw views),
  3. adds our own best and worst reels from post_stats,
  4. asks the LLM once to boil it all down to a short playbook of hook patterns and angles,
  5. saves settings.trends (top videos, for the control room) and settings.playbook (read by the factory).

Cost: about 600 of the 10,000 free YouTube quota units a day, and one LLM call of about 2,500 tokens.
No scrolling bots, no scraping, no logging in to anyone's account.
"""
import sys
from datetime import datetime, timedelta, timezone
import requests
from common import Supabase, env, log
from writer import _llm

QUERIES = ["in this town", "in this town roblox story", "in this town story shorts", "creepy town rule story", "animated story twist shorts",
           "roblox story shorts", "in this town monster", "in this world roblox", "plot twist animation shorts", "scary rule story roblox"]
YT = "https://www.googleapis.com/youtube/v3"


def youtube_trends(days=7, per_query=25, top=25, queries=None):
    key = env("YT_API_KEY")
    if not key:
        raise SystemExit("YT_API_KEY is missing (made during the YouTube setup)")
    after = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")
    ids = {}
    for q in (queries or QUERIES):                          # 100 units each
        r = requests.get(f"{YT}/search", timeout=30, params={
            "key": key, "part": "snippet", "q": q, "type": "video", "videoDuration": "short", "order": "viewCount",
            "publishedAfter": after, "relevanceLanguage": "en", "maxResults": per_query})
        if r.status_code >= 300:
            raise RuntimeError(f"YouTube search {r.status_code}: {r.text[:200]}")
        for it in r.json().get("items", []):
            ids.setdefault(it["id"]["videoId"], q)
    vids, idl = [], list(ids)
    for i in range(0, len(idl), 50):                        # 1 unit per 50 videos
        r = requests.get(f"{YT}/videos", timeout=30, params={
            "key": key, "part": "snippet,statistics,contentDetails", "id": ",".join(idl[i:i + 50])})
        r.raise_for_status()
        for v in r.json().get("items", []):
            st, sn = v.get("statistics", {}), v["snippet"]
            pub = datetime.fromisoformat(sn["publishedAt"].replace("Z", "+00:00"))
            hours = max(1.0, (datetime.now(timezone.utc) - pub).total_seconds() / 3600)
            views = int(st.get("viewCount", 0))
            vids.append({"id": v["id"], "title": sn["title"][:120], "channel": sn["channelTitle"][:60],
                         "views": views, "likes": int(st.get("likeCount", 0)), "comments": int(st.get("commentCount", 0)),
                         "hours": round(hours), "per_hour": round(views / hours), "query": ids[v["id"]],
                         "url": f"https://www.youtube.com/shorts/{v['id']}"})
    vids.sort(key=lambda x: x["per_hour"], reverse=True)
    return vids[:top]


def our_results(db, days=21):
    since = (datetime.now(timezone.utc) - timedelta(days=days)).date().isoformat()
    stats = db.select("post_stats", f"select=post_id,views,date&date=gte.{since}")
    if not stats:
        return [], []
    best = {}
    for s in stats:
        best[s["post_id"]] = best.get(s["post_id"], 0) + (s["views"] or 0)
    posts = {p["id"]: p for p in db.select("posts", "select=id,hook,style&id=in.(" + ",".join(map(str, best)) + ")")}
    ranked = sorted(((v, posts[k]) for k, v in best.items() if k in posts), key=lambda x: x[0], reverse=True)
    return ranked[:5], ranked[-5:] if len(ranked) > 5 else []


def run():
    db = Supabase()
    trends = youtube_trends()
    log(f"{len(trends)} trending shorts; fastest: {trends[0]['title']!r} at {trends[0]['per_hour']}/h" if trends else "no trends found")
    top, bottom = our_results(db)
    lines = "\n".join(f"- {t['per_hour']}/h | {t['title']}" for t in trends[:20])
    ours = "\n".join(f"+ {v} views | {p['style']} | {p['hook']}" for v, p in top) or "none yet"
    worst = "\n".join(f"- {v} views | {p['style']} | {p['hook']}" for v, p in bottom) or "none yet"
    out = _llm("You study short-form video performance for a faceless AI-tools account. Reply with JSON only.",
               f"""Fastest-spreading AI-tool Shorts this week (views per hour | title):
{lines}

Our best reels:
{ours}
Our weakest reels:
{worst}

Find what the winners share. Return:
{{"playbook": "max 600 characters: 4-6 concrete rules for hooks, topics and pacing, each with a fill-in-the-blank hook template",
  "hot_topics": ["up to 6 specific tools or themes that are spreading now"],
  "top_styles": ["2-3 of: Tool comparison, Before and after, Number list, Question, Secret feature, Myth vs fact"]}}
Copy patterns, never titles or wording.""", 700)
    playbook = (out.get("playbook") or "")[:700]
    hot = [str(x)[:60] for x in (out.get("hot_topics") or [])][:6]
    if hot:
        playbook += " Hot now: " + ", ".join(hot) + "."
    rows = [{"key": "trends", "value": {"at": datetime.now(timezone.utc).isoformat(), "videos": trends}},
            {"key": "playbook", "value": playbook}]
    if out.get("top_styles"):
        rows.append({"key": "top_styles", "value": out["top_styles"][:3]})
    db.upsert("settings", rows, "key")
    log("playbook:", playbook)


if __name__ == "__main__":
    run()
