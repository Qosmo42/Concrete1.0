"""Blocky story reels: narrated multi-shot stories with our own toy-style cast.

story = {"title", "voice", "shots": [{"line": narration, "set", "cam": {...}, "actors": [...]}]}
Each shot lasts as long as its narration line. Voice: edge-tts. Music: a soft generated music-box loop.
Usage: python factory/town.py [story.json] [out.mp4]
"""
import json, math, random, re, pathlib, struct, subprocess, sys, tempfile, time, wave
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from render import speak, duration
import sound
from common import log

HERE = pathlib.Path(__file__).parent
ROOT = HERE.parent

SAMPLE = {
    "title": "laughs last pays",
    "shots": [
        {"line": "In this town, whoever laughs last at a joke pays for everyone's food.", "set": "street",
         "cam": {"type": "wide", "push": 0.25},
         "actors": [{"id": "dex", "at": [-4, 10], "to": [-4, 4], "act": "walk"}, {"id": "mira", "at": [0, 10], "to": [0, 4], "act": "walk"},
                    {"id": "gus", "at": [4, 10], "to": [4, 4], "act": "walk"}]},
        {"line": "So when Gus told the worst joke ever made,", "set": "street",
         "cam": {"type": "medium", "on": "gus", "ang": -25, "push": 0.2},
         "actors": [{"id": "gus", "at": [3, 3], "face": -40, "act": "talk", "expr": "happy"}, {"id": "mira", "at": [-1, 5], "face": "gus"}, {"id": "dex", "at": [-3, 2], "face": "gus"}]},
        {"line": "Mira laughed instantly. She was not taking any chances.", "set": "street",
         "cam": {"type": "close", "on": "mira", "push": 0.15},
         "actors": [{"id": "mira", "at": [-1, 5], "face": 20, "act": "laugh"}, {"id": "gus", "at": [3, 3], "face": "mira"}]},
        {"line": "Gus laughed at his own joke.", "set": "street",
         "cam": {"type": "close", "on": "gus", "ang": -10},
         "actors": [{"id": "gus", "at": [3, 3], "face": -20, "act": "laugh"}]},
        {"line": "Dex was still thinking about it.", "set": "street",
         "cam": {"type": "close", "on": "dex", "push": 0.35},
         "actors": [{"id": "dex", "at": [-3, 2], "face": 15, "act": "stare", "expr": "blank"}, {"id": "mira", "at": [-1, 5], "face": "dex"}]},
        {"line": "Then everyone turned around and looked at him.", "set": "street",
         "cam": {"type": "ots", "from": "dex", "on": "mira"},
         "actors": [{"id": "dex", "at": [-3, 2], "face": "mira"}, {"id": "mira", "at": [0, 6], "face": "dex", "act": "stare", "expr": "smug"},
                    {"id": "gus", "at": [3, 4.5], "face": "dex", "act": "stare", "expr": "smug"}]},
        {"line": "Dex finally laughed.", "set": "street",
         "cam": {"type": "medium", "on": "dex"},
         "actors": [{"id": "dex", "at": [-3, 2], "face": 0, "act": "laugh"}]},
        {"line": "That was a forty dollar laugh.", "set": "room", "zoomFlash": True,
         "cam": {"type": "low", "on": "dex", "shake": 1},
         "actors": [{"id": "dex", "at": [1, -1], "face": 0, "act": "cry"}]},
    ],
}


def music(path, dur, bpm=96):
    """A soft, original music-box arpeggio over a low bass, mono 22.05 kHz."""
    sr = 22050
    notes = [60, 64, 67, 72, 69, 67, 64, 62, 57, 60, 64, 69, 67, 64, 62, 59]
    bass = [48, 48, 45, 45, 41, 41, 43, 43]
    step = 60 / bpm / 2
    n = int(dur * sr)
    buf = bytearray()
    f = lambda m: 440 * 2 ** ((m - 69) / 12)
    for i in range(n):
        t = i / sr
        k = int(t / step)
        lt = t - k * step
        v = 0.22 * math.sin(2 * math.pi * f(notes[k % 16]) * t) * math.exp(-lt * 5)
        v += 0.06 * math.sin(4 * math.pi * f(notes[k % 16]) * t) * math.exp(-lt * 9)
        bk = int(t / (step * 4))
        blt = t - bk * step * 4
        v += 0.16 * math.sin(2 * math.pi * f(bass[bk % 8]) * t) * math.exp(-blt * 1.6)
        v *= min(1, t / 1.0, (dur - t) / 1.2)
        buf += struct.pack("<h", int(max(-1, min(1, v)) * 32767))
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(bytes(buf))


# Narrator: deep, serious, deadpan (the joke is how calmly he says insane things). Cast: pitched, cartoon voices.
VOICES = {"narrator": ("en-US-GuyNeural", "+20%", "+0Hz"),       # energetic voice, then pitched way up (see PITCH_UP)
          "dex": ("en-US-GuyNeural", "+14%", "+22Hz"), "mira": ("en-US-AriaNeural", "+10%", "+16Hz"),
          "gus": ("en-US-RogerNeural", "-8%", "-20Hz"), "nana": ("en-AU-NatashaNeural", "-6%", "+10Hz"),
          "kai": ("en-US-SteffanNeural", "-12%", "-6Hz"), "boss": ("en-GB-OliverNeural", "-4%", "-12Hz")}
SR = 22050
PITCH_UP = 1.22          # how much higher than the natural voice
ORPHEUS_VOICE = "austin"
ORPHEUS_SPEED = 1.15


def orpheus(text, out, voice):
    """Groq Orpheus expressive speech (no timings; see transcribe)."""
    import requests
    from common import env
    h = {"Authorization": f"Bearer {env('LLM_API_KEY')}"}
    for attempt in range(5):
        r = requests.post("https://api.groq.com/openai/v1/audio/speech", headers=h, timeout=90,
                          json={"model": "canopylabs/orpheus-v1-english", "voice": voice, "input": text[:600], "response_format": "wav"})
        if r.status_code == 429:
            time.sleep(12 * (attempt + 1)); continue
        r.raise_for_status()
        break
    else:
        raise RuntimeError("speech rate limited")
    pathlib.Path(out).write_bytes(r.content)


def transcribe(path):
    """One Groq Whisper call for a whole narration track -> [(start, end, word)]."""
    import requests
    from common import env
    h = {"Authorization": f"Bearer {env('LLM_API_KEY')}"}
    for attempt in range(4):
        with open(path, "rb") as f:
            t = requests.post("https://api.groq.com/openai/v1/audio/transcriptions", headers=h, timeout=120,
                              data={"model": "whisper-large-v3-turbo", "response_format": "verbose_json", "language": "en",
                                    "timestamp_granularities[]": "word"},
                              files={"file": ("a.mp3", f, "audio/mpeg")})
        if t.status_code == 429:
            time.sleep(15 * (attempt + 1)); continue
        break
    t.raise_for_status()
    words = [(w["start"], w["end"], w["word"].strip()) for w in t.json().get("words", [])]
    if not words:
        raise RuntimeError("no word timings")
    return words


def _wav(path, samples):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, v)) * 32767)) for v in samples))


def sfx(kind, path):
    """Original, generated comedy sound effects."""
    rnd = random.Random(7)
    if kind == "boom":
        n, ph, out = int(1.4 * SR), 0.0, []
        for i in range(n):
            t = i / SR
            ph += 2 * math.pi * (40 + 60 * math.exp(-t * 6)) / SR
            out.append(math.tanh(3.2 * math.sin(ph) * math.exp(-t * 2.6)) * 0.9)
    elif kind == "ding":
        out = [(0.5 * math.sin(2 * math.pi * 1319 * i / SR) + 0.25 * math.sin(2 * math.pi * 2637 * i / SR)) * math.exp(-i / SR * 3.5)
               for i in range(int(1.3 * SR))]
    elif kind == "scratch":
        n, ph, out = int(0.55 * SR), 0.0, []
        for i in range(n):
            t = i / SR
            f = 900 * (1 - t / 0.55) ** 2 + 120 + 200 * math.sin(t * 40)
            ph += f / SR
            out.append(((ph % 1) * 2 - 1) * 0.35 + rnd.uniform(-0.25, 0.25) * (1 - t / 0.55))
    elif kind == "whoosh":
        n, y, out = int(0.6 * SR), 0.0, []
        for i in range(n):
            t = i / 0.6 / SR
            y += (0.05 + 0.35 * math.sin(math.pi * t)) * (rnd.uniform(-1, 1) - y)
            out.append(y * math.sin(math.pi * t) * 1.6)
    elif kind == "crickets":
        out = []
        for i in range(int(2.0 * SR)):
            t = i / SR
            on = (t % 0.9) < 0.22 and (t % 0.055) < 0.03
            out.append(0.18 * math.sin(2 * math.pi * 4600 * t) * on)
    else:
        return None
    _wav(path, out)
    return path


def score(path, dur, hits=()):
    """Original dark score: low drone with a slow swell, heartbeat pulse, sparse high bell notes; intensity rises to the end."""
    rnd = random.Random(3)
    n = int(dur * SR)
    out = []
    bells = sorted(rnd.uniform(2, max(3, dur - 2)) for _ in range(int(dur / 6)))
    bn = [rnd.choice([880, 932.3, 1046.5, 1174.7]) for _ in bells]
    for i in range(n):
        t = i / SR
        grow = 0.55 + 0.45 * t / dur
        v = 0.16 * math.sin(2 * math.pi * 55 * t) + 0.10 * math.sin(2 * math.pi * 82.4 * t + math.sin(t * 0.7))
        v += 0.05 * math.sin(2 * math.pi * 110.5 * t) * (0.5 + 0.5 * math.sin(t * 0.4))
        v *= 0.7 + 0.3 * math.sin(t * 0.25)
        bt = t % 1.0                                   # heartbeat: two soft thumps a second
        for o in (0.0, 0.22):
            if 0 <= bt - o < 0.18:
                lt = bt - o
                v += 0.35 * grow * math.sin(2 * math.pi * (60 - 120 * lt) * lt) * math.exp(-lt * 28)
        for b, f in zip(bells, bn):
            if 0 <= t - b < 2.5:
                v += 0.05 * math.sin(2 * math.pi * f * t) * math.exp(-(t - b) * 2.2)
        v *= grow * min(1, t / 1.5, (dur - t) / 1.5)
        out.append(v)
    _wav(path, out)


def riser(path):
    rnd, n, y, out = random.Random(5), int(1.8 * SR), 0.0, []
    for i in range(n):
        p = i / n
        y += (0.02 + 0.5 * p * p) * (rnd.uniform(-1, 1) - y)
        out.append((y * 1.4 + 0.15 * math.sin(2 * math.pi * (200 + 900 * p * p) * i / SR)) * p * p)
    _wav(path, out)


TAGS = re.compile(r"\[[a-z ]+\]|<[a-z]+>")
CACHE = ROOT / "out" / "voice_cache"


def voice_chunks(shots, td, story):
    """Expressive voice for many lines per request (free tier: 100 requests a day).
    Each chunk is spoken in one call, timed with Whisper, and cut back into one clip per shot.
    Returns {shot index: (wav path, [(start, end, word)])}. Cached, so re-renders cost nothing."""
    import difflib, hashlib
    CACHE.mkdir(parents=True, exist_ok=True)
    voice = story.get("orpheus_voice", ORPHEUS_VOICE)
    speed, up = float(story.get("speed", ORPHEUS_SPEED)), float(story.get("pitch_up", PITCH_UP))
    idx = [i for i, s in enumerate(shots) if (s.get("line") or "").strip()]
    chunks, cur = [], []
    for i in idx:
        if cur and (sum(len(shots[j]["line"]) for j in cur) + len(shots[i]["line"]) > 420 or len(cur) >= 7):
            chunks.append(cur); cur = []
        cur.append(i)
    if cur:
        chunks.append(cur)
    norm = lambda x: re.sub(r"[^a-z0-9]", "", x.lower())
    out = {}
    for c, ids in enumerate(chunks):
        text = " ".join(shots[i]["line"].replace("*", "").strip() for i in ids)
        h = hashlib.sha1(f"{voice}|{speed}|{up}|{text}".encode()).hexdigest()[:16]
        wav, js = CACHE / f"{h}.wav", CACHE / f"{h}.json"
        if not (wav.exists() and js.exists()):
            raw = td / f"c{c}_raw.wav"
            orpheus(text, raw, voice)
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-af",
                            f"asetrate=24000*{up},aresample={SR},atempo={speed / up:.4f},highpass=f=120,acompressor=threshold=0.1:ratio=3",
                            "-ar", str(SR), "-ac", "1", str(wav)], check=True)
            mp3 = td / f"c{c}.mp3"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(wav), "-b:a", "64k", str(mp3)], check=True)
            js.write_text(json.dumps(transcribe(mp3)))
        ws = [tuple(w) for w in json.loads(js.read_text())]
        # which shot does each spoken word belong to? align spoken words to the script words
        exp = [(i, norm(w)) for i in ids for w in TAGS.sub("", shots[i]["line"].replace("*", "")).split() if norm(w)]
        got = [norm(w) for _, _, w in ws]
        owner, sm = [None] * len(ws), difflib.SequenceMatcher(None, [e for _, e in exp], got, autojunk=False)
        for a, b, n in sm.get_matching_blocks():
            for k in range(n):
                owner[b + k] = exp[a + k][0]
        last = ids[0]
        for k in range(len(owner)):
            owner[k] = last = owner[k] if owner[k] is not None else last
        starts = {}
        for k, o in enumerate(owner):
            starts.setdefault(o, ws[k][0])
        total = duration(wav)
        order = [i for i in ids if i in starts]
        for n_, i in enumerate(order):
            a0 = max(0.0, starts[i] - 0.06)
            a1 = (starts[order[n_ + 1]] - 0.06) if n_ + 1 < len(order) else total
            clip = td / f"s{i}.wav"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(wav), "-af", f"atrim={a0:.3f}:{a1:.3f},asetpts=PTS-STARTPTS",
                            "-ar", str(SR), "-ac", "1", str(clip)], check=True)
            out[i] = (clip, [(b - a0, e - a0, w) for (b, e, w), o in zip(ws, owner) if o == i])
    return out


def _words(i, raw, line, ws, t):
    norm = lambda x: re.sub(r"[^a-z0-9]", "", x.lower())
    starred = {norm(x) for x in re.findall(r"\*([^*]+)\*", raw) for x in x.split()}
    keys = [norm(w) in starred for _, _, w in ws]
    toks = re.sub(r"\[[a-z ]+\]|<[a-z]+>", "", line).split()
    if any(re.search(r"[.,!?;:]$", w) for _, _, w in ws):
        punct = [bool(re.search(r"[.,!?;:]$", w)) for _, _, w in ws]
    else:
        punct = [bool(re.search(r"[.,!?;:]$", x)) for x in toks] if len(toks) == len(ws) else [False] * len(ws)
    return [{"s": round(t + b, 3), "e": round(t + e, 3), "w": w, "k": i, "p": punct[j], "key": keys[j]} for j, (b, e, w) in enumerate(ws)]


def make(story, out):
    t0 = time.time()
    with tempfile.TemporaryDirectory() as td:
        td = pathlib.Path(td)
        words, parts, effects, mute, pending, t = [], [], [], [], [], 0.0
        shots = story["shots"]
        pre = {}
        if story.get("engine", "orpheus") == "orpheus":
            try:
                pre = voice_chunks(shots, td, story)
            except Exception as e:                # all-or-nothing: never mix two voices in one reel
                log("expressive voice unavailable, using backup voice for the whole reel:", e)
                pre = {}
        for i, s in enumerate(shots):
            a = td / f"v{i}.wav"
            raw, who = (s.get("line") or "").strip(), s.get("who", "narrator")
            line = raw.replace("*", "")
            if story.get("one_voice", True):
                who = "narrator"
            ws = []
            if line:
                src, ws, speed = None, None, 1.0
                if i in pre:
                    a, ws = pre[i]
                else:
                    v, rate, pit = VOICES.get(who, VOICES["narrator"])
                    src = td / f"v{i}.mp3"
                    ws = speak(re.sub(r"\[[a-z ]+\]|<[a-z]+>", "", line).strip(), src, voice=v, rate=rate, pitch=pit)
                    up = float(story.get("pitch_up", PITCH_UP))      # high-pitched funny storyteller
                    fx = f"asetrate=24000*{up},aresample={SR},atempo={speed / up:.4f},"
                    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-af", fx + "highpass=f=120,acompressor=threshold=0.1:ratio=3",
                                    "-ar", str(SR), "-ac", "1", str(a)], check=True)
                d = duration(a) + 0.2
            else:
                _wav(a, [0.0] * int(0.1 * SR))
                d = 0.1
            d = round(d + float(s.get("hold") or 0) + (1.4 if i == len(shots) - 1 else 0), 2)
            s["d"] = d
            if ws is None:
                pending.append((i, raw, line, t, d))
            elif ws:
                words += _words(i, raw, line, ws, t)
            if s.get("sfx") == "riser":
                riser(td / f"fx{i}.wav")
                effects.append((td / f"fx{i}.wav", max(0.0, t - 1.6)))
            elif s.get("sfx") in ("knock", "sting", "gasp") and sound.effect(s["sfx"], td / f"fx{i}.wav"):
                effects.append((td / f"fx{i}.wav", t))
            elif s.get("sfx") and sfx("boom" if s["sfx"] == "hit" else s["sfx"], td / f"fx{i}.wav"):
                effects.append((td / f"fx{i}.wav", t))
                if s["sfx"] in ("scratch", "crickets"):
                    mute.append((t, t + d))
            if any(x.get("act") in ("walk", "run") or x.get("to") for x in s.get("actors", [])):
                sound.effect("steps", td / f"st{i}.wav", dur=min(d, 3.0), seed=i)
                effects.append((td / f"st{i}.wav", t))
            if i and s.get("set") != shots[i - 1].get("set") and not s.get("sfx"):
                sfx("whoosh", td / f"wh{i}.wav")
                effects.append((td / f"wh{i}.wav", max(0.0, t - 0.25)))
            parts.append((a, d))
            t += d
        total = t
        if pending:                                   # one transcription for the whole narration
            ins = sum((["-i", str(a)] for a, _ in parts), [])
            fc = ";".join(f"[{i}:a]apad,atrim=0:{d}[a{i}]" for i, (_, d) in enumerate(parts))
            fc += ";" + "".join(f"[a{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=0:a=1[o]"
            subprocess.run(["ffmpeg", "-y", "-v", "error", *ins, "-filter_complex", fc, "-map", "[o]", "-ac", "1", "-b:a", "64k",
                            str(td / "narr.mp3")], check=True)
            allw = transcribe(td / "narr.mp3")
            for i, raw, line, t0s, d in pending:
                ws = [(b - t0s, e - t0s, w) for b, e, w in allw if t0s - 0.05 <= b < t0s + d - 0.05]
                words += _words(i, raw, line, ws, t0s)
            words.sort(key=lambda w: w["s"])
        spec = td / "story.json"
        spec.write_text(json.dumps({"shots": shots, "words": words}))
        silent = td / "silent.mp4"
        subprocess.run(["node", str(HERE / "cutscene" / "town.mjs"), str(spec), str(silent)], check=True)
        sound.eerie(td / "music.wav", total, seed=len(story.get("title", ""))) if story.get("mood", "eerie") == "eerie" else music(td / "music.wav", total)
        ins, fc = [], []
        for i, (a, d) in enumerate(parts):
            ins += ["-i", str(a)]
            fc.append(f"[{i + 1}:a]aresample=44100,apad,atrim=0:{d}[a{i}]")
        n = len(parts)
        fc.append("".join(f"[a{i}]" for i in range(n)) + f"concat=n={n}:v=0:a=1,loudnorm=I=-15:TP=-1.5[vo]")
        base = "1.0" if story.get("mood", "eerie") == "eerie" else "0.3"
        mv = base if not mute else "if(" + "+".join(f"between(t,{a:.2f},{b:.2f})" for a, b in mute) + ",0," + base + ")"
        fc.append(f"[{n + 1}:a]aresample=44100,aecho=0.8:0.6:90|170:0.25|0.15,loudnorm=I=-24:TP=-3,volume='{mv}':eval=frame[mu]")
        mix = ["[vo]", "[mu]"]
        for j, (fx, at) in enumerate(effects):
            ins_idx = n + 2 + j
            ms = int(at * 1000)
            vol = 0.3 if fx.name.startswith("st") else 0.5 if fx.name.startswith("wh") else 0.85
            fc.append(f"[{ins_idx}:a]aresample=44100,adelay={ms}|{ms},volume={vol}[fx{j}]")
            mix.append(f"[fx{j}]")
        ins.append("-i"); ins.append(str(td / "music.wav"))
        for fx, _ in effects:
            ins += ["-i", str(fx)]
        fc.append("".join(mix) + f"amix=inputs={len(mix)}:normalize=0:duration=first[a]")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(silent), *ins,
                        "-filter_complex", ";".join(fc), "-map", "0:v", "-map", "[a]", "-c:v", "copy",
                        "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", str(out)], check=True)
    log(f"story reel {out}: {total:.1f}s, {len(story['shots'])} shots, made in {time.time() - t0:.0f}s")
    return total


if __name__ == "__main__":
    story = json.loads(pathlib.Path(sys.argv[1]).read_text()) if len(sys.argv) > 1 and sys.argv[1].endswith(".json") else SAMPLE
    make(story, sys.argv[2] if len(sys.argv) > 2 else str(ROOT / "out" / "town-test.mp4"))
