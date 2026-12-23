"""Publisher: posts every APPROVED reel whose time has come, through each platform's official API.

  python factory/publisher.py            post what is due (runs every 15 minutes in the cloud)
  python factory/publisher.py check      say which platforms are connected, post nothing

Rules it keeps (from the owner's brief):
  * only reels the owner pressed Approve on are ever posted
  * official APIs only; the AI-generated label is switched on where the API has one,
    and the caption always says the reel was made with AI
  * no follows, likes, comments or DMs: it only uploads the owner's own reels

A platform whose keys are missing is skipped, so the others still post.
Everything it does is written to settings.activity, which the control room shows live.
"""
import sys, time, tempfile, pathlib
from datetime import datetime, timezone
import requests
from common import Supabase, env, log
from jobs import Jobs

AI_NOTE = "Made with AI."
KEEP = 60


# ---------------------------------------------------------------- live activity feed
def activity(db, text, kind="info", link=None, post_id=None):
    """Prepend one line to settings.activity (the control room's Live feed)."""
    try:
        rows = db.select("settings", "select=value&key=eq.activity")
        feed = rows[0]["value"] if rows else []
        feed.insert(0, {"at": datetime.now(timezone.utc).isoformat(), "text": text, "kind": kind,
                        "link": link, "post_id": post_id})
        db.upsert("settings", [{"key": "activity", "value": feed[:KEEP]}], "key")
    except Exception as e:
        log("activity skipped:", e)
    log(text)


def caption(post):
    tags = " ".join(t if t.startswith("#") else "#" + t for t in (post.get("hashtags") or "").replace(",", " ").split())
    body = (post.get("caption") or post.get("hook") or "").strip()
    return f"{body}\n\n{AI_NOTE} {tags}".strip()


def secret(db, key):
    """Rotating tokens live in settings (owner-only); the first one comes from the GitHub secret."""
    rows = db.select("settings", f"select=value&key=eq._{key.lower()}")
    return (rows[0]["value"] if rows else None) or env(key)


def keep_secret(db, key, value):
    db.upsert("settings", [{"key": f"_{key.lower()}", "value": value}], "key")


# ---------------------------------------------------------------- YouTube Shorts
def yt_ready():
    return all(env(k) for k in ("YT_CLIENT_ID", "YT_CLIENT_SECRET", "YT_REFRESH_TOKEN"))


def youtube(db, post, mp4):
    tok = requests.post("https://oauth2.googleapis.com/token", timeout=30, data={
        "client_id": env("YT_CLIENT_ID"), "client_secret": env("YT_CLIENT_SECRET"),
        "refresh_token": env("YT_REFRESH_TOKEN"), "grant_type": "refresh_token"})
    tok.raise_for_status()
    h = {"Authorization": f"Bearer {tok.json()['access_token']}"}
    title = (post.get("hook") or post.get("topic") or "In this town")[:90] + " #Shorts"
    meta = {"snippet": {"title": title, "description": caption(post), "categoryId": "24",
                        "tags": [t.strip("#") for t in (post.get("hashtags") or "").split()][:15]},
            "status": {"privacyStatus": "public", "selfDeclaredMadeForKids": False,
                       "containsSyntheticMedia": True}}               # YouTube's "altered or synthetic content" label
    size = pathlib.Path(mp4).stat().st_size
    r = requests.post("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
                      headers={**h, "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": str(size)},
                      json=meta, timeout=60)
    r.raise_for_status()
    with open(mp4, "rb") as f:
        up = requests.put(r.headers["Location"], headers={**h, "Content-Type": "video/mp4"}, data=f, timeout=600)
    up.raise_for_status()
    v = up.json()
    state = "posted" if v.get("status", {}).get("privacyStatus") == "public" else "private"
    return v["id"], state, f"https://youtube.com/shorts/{v['id']}"


# ---------------------------------------------------------------- Instagram Reels
IG = "https://graph.instagram.com/v21.0"


def ig_ready():
    return bool(env("IG_USER_ID") and env("IG_ACCESS_TOKEN"))


def ig_token(db):
    tok = secret(db, "IG_ACCESS_TOKEN")
    try:                                                   # long-lived tokens last 60 days; refresh keeps it alive
        r = requests.get("https://graph.instagram.com/refresh_access_token",
                         params={"grant_type": "ig_refresh_token", "access_token": tok}, timeout=30)
        if r.ok and r.json().get("access_token"):
            tok = r.json()["access_token"]
            keep_secret(db, "IG_ACCESS_TOKEN", tok)
    except requests.RequestException:
        pass
    return tok


def instagram(db, post, video_url, trial):
    tok, uid = ig_token(db), env("IG_USER_ID")
    data = {"media_type": "REELS", "video_url": video_url, "caption": caption(post)[:2200],
            "share_to_feed": "true", "access_token": tok}
    if trial:                                              # trial reel: shown to non-followers first
        data["trial_params"] = '{"graduation_strategy":"SS_PERFORMANCE"}'
    r = requests.post(f"{IG}/{uid}/media", data=data, timeout=60)
    if not r.ok:
        raise RuntimeError(f"Instagram: {r.text[:300]}")
    cid = r.json()["id"]
    for _ in range(60):                                    # Instagram downloads and processes the video
        s = requests.get(f"{IG}/{cid}", params={"fields": "status_code,status", "access_token": tok}, timeout=30).json()
        if s.get("status_code") == "FINISHED":
            break
        if s.get("status_code") == "ERROR":
            raise RuntimeError(f"Instagram could not process the video: {s.get('status')}")
        time.sleep(10)
    else:
        raise RuntimeError("Instagram took too long to process the video")
    p = requests.post(f"{IG}/{uid}/media_publish", data={"creation_id": cid, "access_token": tok}, timeout=60)
    if not p.ok:
        raise RuntimeError(f"Instagram publish: {p.text[:300]}")
    mid = p.json()["id"]
    link = requests.get(f"{IG}/{mid}", params={"fields": "permalink", "access_token": tok}, timeout=30).json().get("permalink")
    return mid, "posted", link


# ---------------------------------------------------------------- TikTok
TT = "https://open.tiktokapis.com/v2"


def tt_ready():
    return all(env(k) for k in ("TT_CLIENT_KEY", "TT_CLIENT_SECRET", "TT_REFRESH_TOKEN"))


def tiktok(db, post, mp4):
    r = requests.post(f"{TT}/oauth/token/", timeout=30, headers={"Content-Type": "application/x-www-form-urlencoded"}, data={
        "client_key": env("TT_CLIENT_KEY"), "client_secret": env("TT_CLIENT_SECRET"),
        "grant_type": "refresh_token", "refresh_token": secret(db, "TT_REFRESH_TOKEN")})
    r.raise_for_status()
    t = r.json()
    if t.get("refresh_token"):
        keep_secret(db, "TT_REFRESH_TOKEN", t["refresh_token"])   # TikTok hands out a new one each time
    h = {"Authorization": f"Bearer {t['access_token']}", "Content-Type": "application/json; charset=UTF-8"}
    info = requests.post(f"{TT}/post/publish/creator_info/query/", headers=h, timeout=30).json().get("data", {})
    opts = info.get("privacy_level_options") or ["SELF_ONLY"]
    # Until TikTok approves the app (its audit), it only allows private posts. The owner then flips them public.
    privacy = "PUBLIC_TO_EVERYONE" if "PUBLIC_TO_EVERYONE" in opts and env("TT_AUDITED") else "SELF_ONLY"
    size = pathlib.Path(mp4).stat().st_size
    init = requests.post(f"{TT}/post/publish/video/init/", headers=h, timeout=60, json={
        "post_info": {"title": caption(post)[:2200], "privacy_level": privacy, "disable_comment": False,
                      "disable_duet": False, "disable_stitch": False, "is_aigc": True},   # TikTok's AI-generated label
        "source_info": {"source": "FILE_UPLOAD", "video_size": size, "chunk_size": size, "total_chunk_count": 1}})
    d = init.json()
    if init.status_code >= 300 or d.get("error", {}).get("code") not in (None, "ok"):
        raise RuntimeError(f"TikTok: {d.get('error')}")
    with open(mp4, "rb") as f:
        up = requests.put(d["data"]["upload_url"], data=f, timeout=600, headers={
            "Content-Type": "video/mp4", "Content-Range": f"bytes 0-{size - 1}/{size}"})
    up.raise_for_status()
    pid = d["data"]["publish_id"]
    for _ in range(60):
        s = requests.post(f"{TT}/post/publish/status/fetch/", headers=h, json={"publish_id": pid}, timeout=30).json().get("data", {})
        if s.get("status") == "PUBLISH_COMPLETE":
            ids = s.get("publicaly_available_post_id") or s.get("publicly_available_post_id") or []
            vid = str(ids[0]) if ids else pid
            return vid, "posted" if privacy != "SELF_ONLY" else "private", \
                (f"https://www.tiktok.com/video/{ids[0]}" if ids else None)
        if s.get("status") == "FAILED":
            raise RuntimeError(f"TikTok failed: {s.get('fail_reason')}")
        time.sleep(10)
    return pid, "private", None


# ---------------------------------------------------------------- main loop
PLATFORMS = [("yt", "YouTube", yt_ready), ("ig", "Instagram", ig_ready), ("tt", "TikTok", tt_ready)]


def connected():
    return [(k, name) for k, name, ready in PLATFORMS if ready()]


def publish(db, post, st):
    jobs = Jobs(db)
    on = connected()
    label = (post.get("hook") or post.get("topic") or f"reel {post['id']}")[:60]
    jid = jobs.start("publish", f"Posting: {label}", "Downloading the reel", 5)
    url = f"{db.url}/storage/v1/object/public/reels/{post['video_path']}"
    with tempfile.TemporaryDirectory() as td:
        mp4 = pathlib.Path(td) / "reel.mp4"
        with requests.get(url, stream=True, timeout=120) as r:
            r.raise_for_status()
            with open(mp4, "wb") as f:
                for chunk in r.iter_content(1 << 20):
                    f.write(chunk)
        patch, errors = {}, []
        for n, (k, name) in enumerate(on):
            if post.get(f"{k}_state") in ("posted", "private"):
                continue                                   # already up there (a retry after a partial failure)
            jobs.update(jid, stage=f"Uploading to {name}", progress=10 + 85 * n // max(1, len(on)))
            try:
                if k == "yt":
                    pid, state, link = youtube(db, post, mp4)
                elif k == "ig":
                    pid, state, link = instagram(db, post, url, trial=st.get("ig_trial_reels", True))
                else:
                    pid, state, link = tiktok(db, post, mp4)
                patch[f"{k}_id"], patch[f"{k}_state"] = pid, state
                activity(db, f"{'Posted' if state == 'posted' else 'Uploaded (private for now)'} on {name}: {label}",
                         "posted", link, post["id"])
            except Exception as e:
                patch[f"{k}_state"] = "failed"
                errors.append(f"{name}: {e}"[:200])
                activity(db, f"{name} failed for {label}: {str(e)[:140]}", "error", None, post["id"])
    ok = [k for k, _ in on if patch.get(f"{k}_state", post.get(f"{k}_state")) in ("posted", "private")]
    if ok:
        patch.update(status="posted", posted_at=datetime.now(timezone.utc).isoformat())
    else:
        patch.update(status="failed" if post.get("retry_count", 0) >= 2 else "approved",
                     retry_count=post.get("retry_count", 0) + 1)
    patch["error"] = "; ".join(errors) or None
    db.update("posts", f"id=eq.{post['id']}", patch)
    (jobs.done(jid, "Posted") if ok else jobs.fail(jid, patch["error"] or "nothing posted"))


def run():
    db = Supabase()
    st = db.settings()
    on = connected()
    try:
        db.upsert("settings", [{"key": "platforms", "value": {k: ready() for k, _, ready in PLATFORMS}}], "key")
    except Exception as e:
        log("platform status skipped:", e)
    if not on:
        log("no platform is connected yet; nothing to post")
        return
    now = datetime.now(timezone.utc).isoformat()
    due = db.select("posts", f"select=*&status=eq.approved&scheduled_at=lte.{now.replace('+', '%2B')}&order=scheduled_at.asc&limit=3")
    if not due:
        log("nothing due")
        return
    for post in due:
        try:
            publish(db, post, st)
        except Exception as e:
            activity(db, f"Posting stopped for reel {post['id']}: {str(e)[:160]}", "error", None, post["id"])


if __name__ == "__main__":
    if sys.argv[1:] == ["check"]:
        for k, name, ready in PLATFORMS:
            print(f"{name}: {'connected' if ready() else 'not connected yet'}")
    else:
        run()
