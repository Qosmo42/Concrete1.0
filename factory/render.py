"""Voice, stock footage and the final 1080x1920 MP4 with burned-in captions."""
import asyncio, json, pathlib, random, re, subprocess, time
import requests
from PIL import Image, ImageDraw, ImageFont
from common import env, log

W, H, FPS = 1080, 1920, 30
FONT = str(pathlib.Path(__file__).parent / "fonts" / "Anton-Regular.ttf")
YELLOW, WHITE = (247, 228, 99, 255), (255, 255, 255, 255)


def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode:
        raise RuntimeError(f"{cmd[0]} failed: {p.stderr[-1500:]}")
    return p.stdout


def duration(f):
    return float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)]).strip())


# ---------- voice ----------
def speak(text, out, voice="en-US-AndrewNeural", rate="+0%", pitch="+0Hz"):
    """edge-tts with word timings. Retries because the free service sometimes drops a connection."""
    import edge_tts

    async def go():
        words = []
        c = edge_tts.Communicate(text, voice, boundary="WordBoundary", rate=rate, pitch=pitch)
        with open(out, "wb") as f:
            async for ch in c.stream():
                if ch["type"] == "audio":
                    f.write(ch["data"])
                elif ch["type"] == "WordBoundary":
                    words.append((ch["offset"] / 1e7, (ch["offset"] + ch["duration"]) / 1e7, ch["text"]))
        return words

    for attempt in range(5):
        try:
            words = asyncio.run(go())
            if words:
                return words
        except Exception as e:
            log("voice retry", attempt + 1, type(e).__name__)
        time.sleep(4 * (attempt + 1))
    raise RuntimeError("voice service unavailable")


# ---------- footage ----------
def footage(queries, need, workdir):
    """One Pexels portrait clip per scene. Without a key, makes plain gradient clips (offline test)."""
    key, out, used = env("PEXELS_API_KEY"), [], set()
    for i, q in enumerate(queries):
        f = workdir / f"clip{i}.mp4"
        if not key:
            hue = (i * 70) % 360
            run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"gradients=s=540x960:d={need:.1f}:speed=0.02:c0=0x1b2a6b:c1=0x4fc1c6:seed={i}",
                 "-vf", f"hue=h={hue}", "-pix_fmt", "yuv420p", str(f)])
            out.append(f)
            continue
        pick = None
        for query in (q, "technology", "computer work"):
            r = requests.get("https://api.pexels.com/videos/search", headers={"Authorization": key}, timeout=30,
                             params={"query": query, "orientation": "portrait", "size": "medium", "per_page": 15})
            if r.status_code >= 300:
                raise RuntimeError(f"Pexels {r.status_code}: {r.text[:200]}")
            vids = [v for v in r.json().get("videos", []) if v["id"] not in used and v["duration"] >= 4]
            random.shuffle(vids)
            for v in vids:
                files = [x for x in v["video_files"] if x.get("file_type") == "video/mp4" and (x.get("height") or 0) >= 1280
                         and (x.get("height") or 0) > (x.get("width") or 0)]
                if files:
                    pick = (v["id"], min(files, key=lambda x: abs(x["height"] - 1920)))
                    break
            if pick:
                break
        if not pick:
            raise RuntimeError(f"no footage for {q!r}")
        used.add(pick[0])
        with requests.get(pick[1]["link"], stream=True, timeout=120) as r, open(f, "wb") as fh:
            for chunk in r.iter_content(1 << 16):
                fh.write(chunk)
        log(f"footage {q!r} -> pexels {pick[0]}")
        out.append(f)
    return out


# ---------- captions as transparent PNG frames ----------
def _wrap(draw, text, font, width):
    lines, cur = [], ""
    for w in text.split():
        t = f"{cur} {w}".strip()
        if draw.textlength(t, font=font) <= width or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    return lines + [cur] if cur else lines


def _frame(chunk, hi, hook, path):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if hook:
        f = ImageFont.truetype(FONT, 76)
        lines = _wrap(d, hook.upper(), f, W - 200)
        y = 300
        for ln in lines:
            tw = d.textlength(ln, font=f)
            d.rounded_rectangle([(W - tw) / 2 - 26, y - 8, (W + tw) / 2 + 26, y + 96], 16, fill=WHITE)
            d.text(((W - tw) / 2, y), ln, font=f, fill=(11, 20, 51, 255))
            y += 112
    if chunk:
        f = ImageFont.truetype(FONT, 100)
        words = [w.upper() for w in chunk]
        lines, line = [], []
        for i, w in enumerate(words):           # wrap while remembering which word is highlighted
            if line and d.textlength(" ".join(x for x, _ in line + [(w, i)]), font=f) > W - 140:
                lines.append(line)
                line = []
            line.append((w, i))
        lines.append(line)
        y = 1120
        for ln in lines:
            total = d.textlength(" ".join(w for w, _ in ln), font=f)
            x = (W - total) / 2
            for w, i in ln:
                d.text((x, y), w, font=f, fill=YELLOW if i == hi else WHITE, stroke_width=9, stroke_fill=(0, 0, 0, 255))
                x += d.textlength(w + " ", font=f)
            y += 124
    img.save(path, optimize=False, compress_level=1)


def caption_track(words, hook, total, workdir):
    """ffconcat list of caption frames: 3-word groups, the spoken word in yellow, hook on top for the first 2.2 s."""
    groups, g = [], []
    for k, (s, e, t) in enumerate(words):
        g.append(k)
        if len(g) == 3 or re.search(r"[.,!?;:]$", t) or k == len(words) - 1:
            groups.append(g)
            g = []
    cuts = sorted({0.0, 2.2, total} | {round(words[k][0], 3) for k in range(len(words))})
    cuts = [c for c in cuts if c <= total]
    cache, lines = {}, ["ffconcat version 1.0"]
    for a, b in zip(cuts, cuts[1:]):
        if b - a < 0.01:
            continue
        cur = max((k for k in range(len(words)) if words[k][0] <= a + 1e-3), default=None)
        if cur is not None and a > words[cur][1] + 0.6:   # long pause: clear the caption
            cur = None
        grp = next((g for g in groups if cur in g), None)
        state = (tuple(grp) if grp else None, cur, a < 2.2)
        if state not in cache:
            p = workdir / f"cap{len(cache):03d}.png"
            _frame([words[k][2] for k in grp] if grp else None, grp.index(cur) if grp else -1, hook if a < 2.2 else None, p)
            cache[state] = p.name
        lines += [f"file {cache[state]}", f"duration {b - a:.3f}"]
    lines.append(f"file {lines[-2].split(' ', 1)[1]}")
    lst = workdir / "captions.txt"
    lst.write_text("\n".join(lines) + "\n")
    return lst


# ---------- final render ----------
def render(reel, settings, workdir, out, theme="y2k"):
    """theme: 'y2k' (early-2000s game cutscene) or 'classic' (clean footage, big bold captions)."""
    import theme_y2k
    workdir.mkdir(parents=True, exist_ok=True)
    voice = workdir / "voice.mp3"
    words = speak(reel["script"], voice, voice=settings.get("voice") or "en-US-AndrewNeural")
    total = duration(voice) + (1.6 if theme == "y2k" else 0.5)
    clips = footage(reel["scenes"], total / len(reel["scenes"]) + 1, workdir)
    seg = total / len(clips)
    caps = theme_y2k.track(words, reel, total, workdir) if theme == "y2k" else caption_track(words, reel["hook"], total, workdir)
    look = theme_y2k.VIDEO_FILTER if theme == "y2k" else "eq=brightness=-0.06:saturation=1.08"
    cmd = ["ffmpeg", "-y", "-v", "error"]
    for c in clips:
        cmd += ["-stream_loop", "-1", "-t", f"{seg:.3f}", "-i", str(c)]
    cmd += ["-f", "concat", "-safe", "0", "-i", str(caps), "-i", str(voice)]
    n = len(clips)
    parts = [f"[{i}:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS},setsar=1,"
             f"trim=0:{seg:.3f},setpts=PTS-STARTPTS[v{i}]" for i in range(n)]
    parts.append("".join(f"[v{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=0,{look},format=yuv420p[base]")
    parts.append(f"[{n}:v]fps={FPS},format=rgba[cap]")
    parts.append("[base][cap]overlay=0:0:format=auto:eof_action=repeat,format=yuv420p[v]")
    cmd += ["-filter_complex", ";".join(parts), "-map", "[v]", "-map", f"{n + 1}:a",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-maxrate", "2200k", "-bufsize", "4400k",
            "-c:a", "aac", "-b:a", "96k", "-ar", "44100", "-t", f"{total:.3f}", "-movflags", "+faststart", str(out)]
    run(cmd)
    size = out.stat().st_size / 1e6
    log(f"rendered {out.name} ({theme}): {total:.1f}s, {size:.1f} MB")
    return round(total, 1)


def render_meme(meme, out, seed=None):
    """Original low-poly cutscene rendered in headless Chromium (factory/cutscene)."""
    spec = {"scene": meme["scene"], "line": meme["line"], "top": meme.get("top") or "", "end": meme.get("end") or "",
            "duration": 9, "seed": seed or random.randint(1, 10**6)}
    p = subprocess.run(["node", "render.mjs", json.dumps(spec), str(pathlib.Path(out).resolve())],
                       cwd=pathlib.Path(__file__).parent / "cutscene", capture_output=True, text=True)
    if p.returncode:
        raise RuntimeError("cutscene failed: " + p.stderr[-1500:])
    log(f"rendered {pathlib.Path(out).name} (meme): {pathlib.Path(out).stat().st_size / 1e6:.1f} MB")
    return 9.0
