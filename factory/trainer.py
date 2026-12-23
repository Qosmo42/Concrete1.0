"""Research agent ("Training" tab). Runs every 3 hours on GitHub Actions; ~2,500 Groq tokens a run, no Claude tokens.

Each run:
  1. reads new items from trend sources (Know Your Meme, Google News trend searches, YouTube Shorts when YT_API_KEY exists),
  2. drops anything it has already seen,
  3. adds how our own reels are doing,
  4. asks the LLM once: what is new and useful, how should the playbook change, which reel ideas fit our cast,
  5. saves it all in settings.training (shown in the Training tab) and settings.playbook (read by the factory).
Official feeds and APIs only: no scraping or scrolling bots.
"""
import hashlib, html, re, time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
import requests
from common import Supabase, env, log
from jobs import Jobs
from writer import _llm, _date

UA = {"User-Agent": "Mozilla/5.0 (compatible; trend-research/1.0)"}
GN = "https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q="
SOURCES = [
    ("Know Your Meme", "https://knowyourmeme.com/memes.rss"),
    ("Know Your Meme news", "https://knowyourmeme.com/newsfeed.rss"),
    ("News: TikTok trends", GN + "tiktok+trend+when:3d"),
    ("News: Reels trends", GN + "instagram+reels+trend+when:3d"),
    ("News: viral memes", GN + "viral+meme+when:3d"),
    ("News: PS2 aesthetic", GN + "ps2+aesthetic+OR+%22ps2+cutscene%22+when:14d"),
]
LIMITS = {"findings": 60, "ideas": 24, "runs": 40, "history": 12, "seen": 600, "videos": 40, "watched": 800}


def _id(s):
    return hashlib.sha1(s.encode()).hexdigest()[:10]


def read_feeds(seen):
    items = []
    cutoff = datetime.now(timezone.utc) - timedelta(days=14)
    for name, url in SOURCES:
        try:
            root = ET.fromstring(requests.get(url, headers=UA, timeout=20).content)
        except Exception as e:
            log("source failed", name, e)
            continue
        for it in root.iter():
            if it.tag.split("}")[-1] not in ("item", "entry"):
                continue
            get = lambda n: next((c for c in it if c.tag.split("}")[-1] == n), None)
            t, l, d = get("title"), get("link"), get("pubDate") or get("published")
            title = html.unescape((t.text or "").strip()) if t is not None else ""
            link = ((l.get("href") or l.text or "") if l is not None else "").strip()
            when = _date(d.text) if d is not None and d.text else datetime.now(timezone.utc)
            if when.tzinfo is None:
                when = when.replace(tzinfo=timezone.utc)
            key = _id(re.sub(r"\W+", "", title.lower())[:60])
            if title and when > cutoff and key not in seen:
                items.append({"k": key, "src": name, "title": title[:150], "url": link})
    return items


def youtube(seen):
    if not env("YT_API_KEY"):
        return []
    try:
        from scout import youtube_trends
        vids = youtube_trends(days=5, per_query=15, top=15)
    except Exception as e:
        log("youtube failed", e)
        return []
    return [{"k": _id("yt" + v["id"]), "src": "YouTube Shorts", "title": f"{v['title']} ({v['per_hour']} views/hour)",
             "url": v["url"]} for v in vids if _id("yt" + v["id"]) not in seen]


def video_candidates():
    """Trending Shorts (YouTube API) and top hashtag reels (Instagram API), most viral first."""
    out = []
    if env("YT_API_KEY"):
        try:
            from scout import youtube_trends
            from scout import QUERIES
            slot = int(time.time() // 900)                  # one search every 15 min, rotating: ~9.7k of the 10k free daily units
            qs = [QUERIES[slot % len(QUERIES)]]
            out += [{"platform": "youtube", "id": v["id"], "url": v["url"], "title": v["title"], "views": v["views"],
                     "per_hour": v["per_hour"], "channel": v.get("channel"), "query": v.get("query")}
                    for v in youtube_trends(days=7, per_query=25, top=25, queries=qs)]
        except Exception as e:
            log("youtube search failed", e)
    try:
        import watcher
        if watcher.ig_enabled():
            out += watcher.ig_top_reels()
    except Exception as e:
        log("instagram failed", e)
    return out


def our_numbers(db):
    try:
        from scout import our_results
        top, bottom = our_results(db)
    except Exception:
        return "none yet"
    if not top:
        return "none yet"
    return "best: " + "; ".join(f"{v} views {p['style']} '{p['hook']}'" for v, p in top[:3]) + \
           " | worst: " + "; ".join(f"{v} views '{p['hook']}'" for v, p in bottom[:3])


class Live:
    """What the agent is doing right now, for the Training tab visualizer (settings.training_live)."""
    def __init__(self, db):
        self.db, self.state = db, {"running": True, "step": 1, "events": [], "intake": [], "now": None}

    def __call__(self, kind, text, step=None, **extra):
        ev = {"at": datetime.now(timezone.utc).isoformat(), "kind": kind, "text": str(text)[:300], **extra}
        self.state["events"] = ([ev] + self.state["events"])[:40]
        if step:
            self.state["step"] = step
        if kind == "watching":
            self.state["now"] = ev
        self.save()

    def intake(self, items):
        self.state["intake"] = [{k: c.get(k) for k in ("platform", "id", "url", "title", "thumb", "views", "per_hour",
                                                       "likes", "status", "src")} for c in items][:60]
        self.save()

    def finish(self):
        self.state["running"], self.state["now"] = False, None
        self.save()

    def save(self):
        try:
            self.db.upsert("settings", [{"key": "training_live", "value": self.state}], "key")
        except Exception as e:
            log("live update failed", e)


def run():
    db, t0 = Supabase(), time.time()
    jobs = Jobs(db)
    live = Live(db)
    live("start", "Starting a research run", step=1)
    jid = jobs.start("agent", "Research agent", "Reading trend sources", 5)
    try:
        st = db.settings()
        tr = st.get("training") or {}
        seen = set(tr.get("seen") or [])
        items = read_feeds(seen)
        live("read", f"Read {len(items)} new news and meme-database items", step=1)
        videos, gtok, cands = [], 0, []
        if env("GEMINI_API_KEY") or env("YT_API_KEY"):
            cands = video_candidates()
            for c in cands:
                c.setdefault("thumb", f"https://i.ytimg.com/vi/{c['id']}/hqdefault.jpg" if c["platform"] == "youtube" else None)
                c["src"] = "YouTube search" if c["platform"] == "youtube" else f"Instagram #{c.get('tag')}"
            live("found", f"Found {len(cands)} trending videos: "
                 f"{sum(c['platform'] == 'youtube' for c in cands)} YouTube Shorts, {sum(c['platform'] == 'instagram' for c in cands)} Instagram reels", step=1)
            live.intake(cands)
            jobs.update(jid, stage=f"Watching trending videos ({len(cands)} candidates)", progress=25)
            if env("GEMINI_API_KEY"):
                import watcher
                videos, gtok = watcher.study(cands, set(tr.get("watched") or []), limit=int(env("WATCH_PER_RUN", "6")), live=live)
            else:                    # no video-watching model: learn from the official YouTube numbers (title, views, speed)
                done = set(tr.get("watched") or [])
                for c in sorted(cands, key=lambda c: -(c.get("per_hour") or 0)):
                    key = c["platform"] + ":" + c["id"]
                    if key in done:
                        c["status"] = "already seen"
                        continue
                    if len(videos) >= 12:
                        c["status"] = "not picked"
                        continue
                    c["status"] = "read stats"
                    videos.append({**{k: c.get(k) for k in ("platform", "id", "url", "title", "views", "per_hour", "thumb")},
                                   "key": key, "hook": c.get("title"), "how": "Title + view numbers (YouTube API)"})
                live("watch", f"Read the numbers of {len(videos)} new trending Shorts", step=2)
            live.intake(cands)
        else:
            live("skip", "Video research is off until YT_API_KEY is set", step=1)
        live.intake(cands + [{"platform": "news", "id": x["k"], "url": x["url"], "title": x["title"], "src": x["src"],
                              "status": "read"} for x in items[:30]])
        for v in videos:
            v["at"] = datetime.now(timezone.utc).isoformat()
        tr["watched"] = ([v["key"] for v in videos] + (tr.get("watched") or []))[:LIMITS["watched"]]
        tr["videos"] = (videos + (tr.get("videos") or []))[:LIMITS["videos"]]
        jobs.update(jid, stage=f"Watched {len(videos)} videos, read {len(items)} news items; thinking", progress=60)
        live("thinking", "Comparing what the winners have in common and updating the playbook", step=3)
        playbook = st.get("playbook") or ""
        run_log = {"at": datetime.now(timezone.utc).isoformat(), "new_items": len(items), "videos": len(videos),
                   "tokens": 0, "gemini_tokens": gtok}
        best_known = max([v.get("per_hour") or 0 for v in (tr.get("videos") or [])[:40]] + [0])
        think = (int(time.time() // 900) % 4 == 0 or not playbook
                 or any((v.get("per_hour") or 0) > best_known for v in videos))   # think hourly, or at once if a new top video appears
        if not think:
            live("done", f"Scrolled: {len(videos)} new trending Shorts saved. Next full think within the hour.", step=4)
        if (items or videos) and think:
            picked = items[:20]
            lines = "\n".join(f"{i+1}. [{x['src']}] {x['title']}" for i, x in enumerate(picked)) or "(none)"
            seen_v = "\n".join(
                f"V{k+1}. {v['platform']} {v.get('per_hour') or ''}{' views/h' if v.get('per_hour') else ''}{' total ' + str(v['views']) if v.get('views') else ''}"
                f"{' likes ' + str(v['likes']) if v.get('likes') else ''} | hook: {v.get('hook')} | text: {'; '.join(v.get('on_screen_text') or [])[:120]}"
                f" | style: {(v.get('visual_style') or '')[:100]} | template: {v.get('template')} | why: {v.get('why_it_spreads')}"
                for k, v in enumerate(videos)) or "(none this run)"
            out = _llm(
                "You are the research lead for a faceless account of 'In this town' story reels: 45-75 s one-rule stories, "
                "told first-person by a kid, acted by our own blocky toy cast, with a mid twist and a final line that flips everything. "
                "Study which titles/premises are getting the most views per hour right now and turn that into usable rules. JSON only.",
                f"""PRIMARY EVIDENCE: trending videos we just watched (first-hand breakdowns):
{seen_v}

Secondary: news/meme-database items since last run:
{lines}

Current playbook: {playbook[:700] or "(empty)"}
Our own numbers: {our_numbers(db)}

Return:
{{"findings":[{{"item":"V1 or 3","title":"short name of the trend","why":"why it spreads, max 25 words","use":"how we could use it, max 25 words","score":1-10}}],
  "playbook":"the updated playbook, max 700 characters, concrete rules + fill-in-the-blank line templates; keep what still works",
  "changed":"what you changed in the playbook and why, max 30 words, or empty",
  "ideas":[{{"rule":"In this town, ...","price":"what happens if you break it","twist":"the mid twist","ending":"the final line that flips everything"}}]}}
Base the playbook mainly on the watched videos. Max 5 findings (skip junk, news about crimes/tragedies, and anything not usable for our "In this town" one-rule story reels), max 3 ideas.""", 1800)
            run_log["tokens"] = out.pop("_tokens", 0) if isinstance(out, dict) else 0
            now = datetime.now(timezone.utc).isoformat()
            finds = []
            for f in (out.get("findings") or [])[:5]:
                i, src = str(f.get("item", "")).strip(), {}
                if i.upper().startswith("V") and i[1:].isdigit() and 0 < int(i[1:]) <= len(videos):
                    v = videos[int(i[1:]) - 1]
                    src = {"src": f"Watched {v['platform']} video", "url": v["url"]}
                elif i.isdigit() and 0 < int(i) <= len(picked):
                    src = picked[int(i) - 1]
                if not src:              # no real source behind it: drop it rather than trust a guess
                    continue
                finds.append({"at": now, "title": str(f.get("title", ""))[:80], "why": str(f.get("why", ""))[:200],
                              "use": str(f.get("use", ""))[:200], "score": f.get("score"), "src": src.get("src"), "url": src.get("url")})
            ideas = [{**{k: str(v)[:160] for k, v in d.items()}, "at": now} for d in (out.get("ideas") or [])[:3]]
            new_pb = (out.get("playbook") or "").strip()[:700]
            hist = tr.get("history") or []
            if new_pb and new_pb != playbook:
                hist.insert(0, {"at": now, "playbook": new_pb, "why": str(out.get("changed") or "")[:200]})
                db.upsert("settings", [{"key": "playbook", "value": new_pb}], "key")
            tr["findings"] = (finds + (tr.get("findings") or []))[:LIMITS["findings"]]
            tr["ideas"] = (ideas + (tr.get("ideas") or []))[:LIMITS["ideas"]]
            tr["history"] = hist[:LIMITS["history"]]
            run_log["findings"] = len(finds)
        tr["seen"] = ([x["k"] for x in items] + list(seen))[:LIMITS["seen"]]
        run_log["seconds"] = round(time.time() - t0)
        tr["runs"] = ([run_log] + (tr.get("runs") or []))[:LIMITS["runs"]]
        db.upsert("settings", [{"key": "training", "value": tr}], "key")
        live("done", f"Done: watched {len(videos)} videos, kept {run_log.get('findings', 0)} findings, "
             f"{'changed' if (tr.get('history') or [{}])[0].get('at', '') >= run_log['at'] else 'kept'} the playbook", step=4)
        live.finish()
        jobs.done(jid, stage=f"Done: {run_log.get('findings', 0)} findings, {run_log['tokens']} tokens")
        log("run:", run_log)
    except Exception as e:
        live("error", f"Run failed: {e}")
        live.finish()
        jobs.fail(jid, e)
        raise


if __name__ == "__main__":
    run()
