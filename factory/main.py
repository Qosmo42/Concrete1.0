"""Reel factory.

  python factory/main.py fill            make reels for every empty slot today (still ahead) and tomorrow
  python factory/main.py regen POST_ID   remake one reel in place ("Another" in the control room)
  python factory/main.py test            one reel into tomorrow's first empty slot
  python factory/main.py offline [y2k|classic]   one reel saved to out/, no keys needed (sample script, plain footage)
"""
import random, shutil, sys, tempfile, pathlib
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from common import ROOT, Supabase, env, log
import writer, render
import subprocess
from publisher import activity


def story_reel(story):
    """Fields for the posts table from a writers' room story."""
    tags = story.get("hashtags") or ["inthistown", "story", "animation"]
    return {"format": "story", "topic": (story.get("premise") or {}).get("rule") or story.get("title"),
            "style": "In this town", "source_url": None, "hook": story.get("title"),
            "script": "\n".join((x.get("line") or "") for x in story["shots"] if x.get("line")),
            "caption": story.get("caption") or story.get("title"),
            "hashtags": " ".join("#" + t.lstrip("#") for t in tags), "story": story}


def shrink(src, dst):
    """Keep each reel under the 50 MB storage limit (about 2 Mbit/s at 1080x1920 looks fine on a phone)."""
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-c:v", "libx264", "-preset", "medium", "-crf", "24",
                    "-maxrate", "2200k", "-bufsize", "4400k", "-pix_fmt", "yuv420p", "-c:a", "copy",
                    "-movflags", "+faststart", str(dst)], check=True)


def slots(settings, days=(0, 1)):
    tz = ZoneInfo(settings.get("timezone") or "America/New_York")
    now = datetime.now(tz)
    out = []
    for d in days:
        day = (now + timedelta(days=d)).date()
        for i, t in enumerate(settings.get("posting_times") or ["09:00", "12:30", "19:00"]):
            h, m = map(int, t.split(":"))
            when = datetime(day.year, day.month, day.day, h, m, tzinfo=tz)
            if when > now + timedelta(minutes=45):   # leave time to review
                out.append((day.isoformat(), i, when))
    return out


def make(db, reel, settings, slot=None, post=None):
    """Render one reel, upload it, and insert a new row or rewrite an existing one."""
    work = pathlib.Path(tempfile.mkdtemp(prefix="reel-"))
    try:
        mp4 = work / "reel.mp4"
        if reel.get("format") == "story":
            import town
            from jobs import Jobs
            jobs = Jobs(db)
            jid = jobs.start("factory", f"Making reel: {reel['hook']}", "Voice, animation and sound", 10, eta_s=600)
            raw = work / "raw.mp4"
            try:
                dur = town.make(reel["story"], raw)
                jobs.update(jid, stage="Uploading", progress=90)
                shrink(raw, mp4)
            except Exception as e:
                jobs.fail(jid, str(e)[:200])
                raise
            jobs.done(jid, "Ready for your OK")
        elif reel.get("format") == "meme":
            dur = render.render_meme(reel, mp4)
        else:
            mix = settings.get("theme_mix") or {"y2k": 1, "classic": 1}   # analytics can retune this
            theme = random.choices(list(mix), weights=list(mix.values()))[0]
            if theme == "y2k" and "#ps2" not in (reel.get("hashtags") or ""):
                reel["hashtags"] = (reel.get("hashtags") or "") + " #ps2aesthetic #y2k"
            dur = render.render(reel, settings, work / "parts", mp4, theme)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
        path = f"{stamp}-{(post or {}).get('id', 'new')}.mp4"
        db.upload(path, mp4)
        fields = {k: reel.get(k) for k in ("topic", "style", "source_url", "hook", "script", "caption", "hashtags")}
        fields.update(video_path=path, duration_s=dur, status="pending", error=None, deny_reason=None)
        if post:
            row = db.update("posts", f"id=eq.{post['id']}", {**fields, "version": (post.get("version") or 1) + 1})[0]
            if post.get("video_path"):
                db.remove([post["video_path"]])
        else:
            day, idx, when = slot
            row = db.insert("posts", {**fields, "slot_date": day, "slot_index": idx, "scheduled_at": when.isoformat()})
        activity(db, f"New reel ready for your OK: {reel['hook']}", "ready", None, row["id"])
        return row
    finally:
        shutil.rmtree(work, ignore_errors=True)


def recent(db):
    since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    rows = db.select("posts", f"select=id,topic,hook,source_url,status,deny_reason,style&created_at=gte.{since.replace('+', '%2B')}")
    urls = {r["source_url"] for r in rows if r.get("source_url")}
    denied = [f"{r['style']} about {r['topic']}" for r in rows if r["status"] == "denied" and r.get("deny_reason")]
    done = [r["topic"] for r in rows if r.get("topic")][-15:]
    return urls, denied, done


def fill(db, limit=None):
    st = db.settings()
    taken = db.select("posts", "select=slot_date,slot_index&status=neq.denied&slot_date=not.is.null")
    taken = {(r["slot_date"], r["slot_index"]) for r in taken}
    todo = [s for s in slots(st) if (s[0], s[1]) not in taken][:limit]
    if not todo:
        log("every slot is filled")
        return
    urls, denied, done = recent(db)
    import writers_room
    play = st.get("playbook") or ""
    activity(db, f"Writing {len(todo)} new stories (using the trend agent's playbook)", "info")
    stories, _ = writers_room.write_stories(len(todo), inspiration=str(play)[:1500], avoid=denied + done[-10:])
    reels = [story_reel(x) for x in stories]
    failed = 0
    for slot, reel in zip(todo, reels):
        try:
            make(db, reel, st, slot=slot)
        except Exception as e:
            failed += 1
            activity(db, f"A reel failed to render: {str(e)[:160]}", "error")
    if failed == len(todo):
        raise SystemExit("every reel failed")


def regen(db, pid):
    st = db.settings()
    post = db.select("posts", f"select=*&id=eq.{int(pid)}")[0]
    try:
        urls, denied, done = recent(db)
        import writers_room
        stories, _ = writers_room.write_stories(1, inspiration=str(st.get("playbook") or "")[:1500],
                                                avoid=denied + [post.get("topic") or post.get("hook") or ""])
        reel = story_reel(stories[0])
        activity(db, f"Making another reel instead of: {post.get('hook')}", "info", None, post["id"])
        make(db, reel, st, post=post)
    except Exception as e:     # put it back so the owner is not left with a spinner
        db.update("posts", f"id=eq.{post['id']}", {"status": "pending", "error": f"Another failed: {e}"[:300]})
        raise


def offline():
    out = ROOT / "out"
    out.mkdir(exist_ok=True)
    work = pathlib.Path(tempfile.mkdtemp(prefix="reel-"))
    theme = sys.argv[2] if len(sys.argv) > 2 else "y2k"
    dur = render.render(dict(writer.SAMPLE), {}, work, out / f"offline-{theme}.mp4", theme)
    shutil.rmtree(work, ignore_errors=True)
    print(out / f"offline-{theme}.mp4", dur)


if __name__ == "__main__":
    cmd = (sys.argv[1:] or ["fill"])[0]
    if cmd == "offline":
        offline()
    elif cmd == "regen":
        regen(Supabase(), sys.argv[2])
    elif cmd == "test":
        fill(Supabase(), limit=1)
    else:
        fill(Supabase())
