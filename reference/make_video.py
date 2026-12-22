#!/usr/bin/env python3
"""Piano 'follow the lit key' videos for a young beginner (Spanish labels)."""
import sys, os, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS, SS = 1280, 720, 30, 2          # SS = supersample factor for drawing
SR = 44100
FB = "/usr/share/fonts/opentype/inter/InterDisplay-ExtraBold.otf"
FS = "/usr/share/fonts/opentype/inter/InterDisplay-SemiBold.otf"
BG = (22, 20, 26)
RH = (255, 138, 31)     # right hand: orange
LH = (46, 134, 255)     # left hand: blue
RH_SOFT, LH_SOFT = (255, 196, 140), (150, 196, 255)
SOLFA = {0: "Do", 2: "Re", 4: "Mi", 5: "Fa", 7: "Sol", 9: "La", 11: "Si"}
N = {"G3": 55, "A3": 57, "B3": 59, "C": 60, "D": 62, "E": 64, "F": 65, "G": 67,
     "A": 69, "B": 71, "C5": 72, "D5": 74, "E5": 76, "F5": 77}

def line(spec):
    """'E:1 E:1 E:2' -> [(midi, beats)]"""
    out = []
    for tok in spec.split():
        n, b = tok.split(":")
        out.append((N[n], float(b)))
    return out

SONGS = {
    "navidad": dict(
        title="Navidad, Navidad", sub="Jingle Bells", bpm=60, reps=1,
        lines=[
            "E:1 E:1 E:2 E:1 E:1 E:2", "E:1 G:1 C:1 D:1 E:4",
            "F:1 F:1 F:1 F:1 F:1 E:1 E:1 E:.5 E:.5", "E:1 D:1 D:1 E:1 D:2 G:2",
            "E:1 E:1 E:2 E:1 E:1 E:2", "E:1 G:1 C:1 D:1 E:4",
            "F:1 F:1 F:1 F:1 F:1 E:1 E:1 E:.5 E:.5", "G:1 G:1 F:1 D:1 C:4"]),
    "maria": dict(
        title="María tenía un corderito", sub="Mary Had a Little Lamb", bpm=60, reps=2,
        lines=[
            "E:1 D:1 C:1 D:1 E:1 E:1 E:2", "D:1 D:1 D:2 E:1 G:1 G:2",
            "E:1 D:1 C:1 D:1 E:1 E:1 E:1 E:1", "D:1 D:1 E:1 D:1 C:4"]),
    "granja": dict(
        title="En la granja de mi tío", sub="Old MacDonald", bpm=60, reps=2,
        lines=[
            "C:1 C:1 C:1 G3:1 A3:1 A3:1 G3:2", "E:1 E:1 D:1 D:1 C:3",
            "G3:1 C:1 C:1 C:1 G3:1 A3:1 A3:1 G3:2", "E:1 E:1 D:1 D:1 C:4"]),
    "estrellita": dict(
        title="Estrellita, ¿dónde estás?", sub="Twinkle, Twinkle, Little Star", bpm=60, reps=1,
        lines=[
            "G3:1 G3:1 D:1 D:1 E:1 E:1 D:2", "C:1 C:1 B3:1 B3:1 A3:1 A3:1 G3:2",
            "D:1 D:1 C:1 C:1 B3:1 B3:1 A3:2", "D:1 D:1 C:1 C:1 B3:1 B3:1 A3:2",
            "G3:1 G3:1 D:1 D:1 E:1 E:1 D:2", "C:1 C:1 B3:1 B3:1 A3:1 A3:1 G3:2"]),
}

SONGS.update({
    "alegria": dict(
        title="Himno de la alegría", sub="Beethoven", bpm=60, reps=2,
        lines=[
            "E:1 E:1 F:1 G:1 G:1 F:1 E:1 D:1", "C:1 C:1 D:1 E:1 E:1.5 D:.5 D:2",
            "E:1 E:1 F:1 G:1 G:1 F:1 E:1 D:1", "C:1 C:1 D:1 E:1 D:1.5 C:.5 C:2"]),
    "mundo": dict(
        title="Al mundo paz", sub="Joy to the World", bpm=80, reps=2, split=67, low=53, high=77,
        lines=[
            "C5:2 B:1.5 A:.5 G:3 F:1", "E:2 D:2 C:3",
            "G:1 A:3 A:1 B:3 B:1 C5:4"]),
    "pollitos": dict(
        title="Los pollitos dicen", sub="Canción infantil", bpm=72, reps=2, split=65,
        lines=[
            "C:1 D:1 E:1 F:1 G:2 G:2", "A:1 A:1 A:1 A:1 G:4",
            "F:1 F:1 F:1 F:1 E:2 E:2", "D:1 D:1 D:1 D:1 C:4"]),
    "paz": dict(
        title="Noche de paz", sub="Stille Nacht", bpm=72, reps=1, split=71, low=53, high=77, count=3,
        lines=[
            "G:1.5 A:.5 G:1 E:3", "G:1.5 A:.5 G:1 E:3",
            "D5:2 D5:1 B:3", "C5:2 C5:1 G:3",
            "A:2 A:1 C5:1.5 B:.5 A:1", "G:1.5 A:.5 G:1 E:3",
            "A:2 A:1 C5:1.5 B:.5 A:1", "G:1.5 A:.5 G:1 E:3",
            "D5:2 D5:1 F5:1.5 D5:.5 B:1", "C5:3 E5:3",
            "C5:1 G:1 E:1 G:1.5 F:.5 D:1", "C:6"]),
})

# ---------- keyboard geometry (C3..C5, seen from above like her videos) ----------
LOW, HIGH = 48, 72
WHITES = [m for m in range(LOW, HIGH + 1) if m % 12 in SOLFA]
KW = 80; KX0 = (W - KW * len(WHITES)) // 2
KY0, KY1, BKH, BKW = 262, 622, 225, 46
def white_x(m): return KX0 + WHITES.index(m) * KW
SPLIT = 60
def hand(m): return LH if m < SPLIT else RH
def soft(m): return LH_SOFT if m < SPLIT else RH_SOFT

_fonts = {}
def font(path, size):
    k = (path, size)
    if k not in _fonts: _fonts[k] = ImageFont.truetype(path, size * SS)
    return _fonts[k]

class Canvas:
    def __init__(self):
        self.im = Image.new("RGB", (W * SS, H * SS), BG); self.d = ImageDraw.Draw(self.im)
    def rect(self, x0, y0, x1, y1, fill, r=0, outline=None, width=0):
        self.d.rounded_rectangle([x0 * SS, y0 * SS, x1 * SS, y1 * SS], radius=r * SS, fill=fill,
                                 outline=outline, width=width * SS)
    def circle(self, x, y, r, fill):
        self.d.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], fill=fill)
    def text(self, x, y, s, f, fill, anchor="mm"):
        self.d.text((x * SS, y * SS), s, font=f, fill=fill, anchor=anchor)
    def figure(self, x, y, long, col, bg):
        """Note symbol centred on x with its head at y: blanca (hollow) if long, negra (filled) if short."""
        hw, hh = 13, 9.5
        self.d.ellipse([(x - hw) * SS, (y - hh) * SS, (x + hw) * SS, (y + hh) * SS], fill=col)
        if long:
            self.d.ellipse([(x - hw + 5) * SS, (y - hh + 4) * SS, (x + hw - 5) * SS, (y + hh - 4) * SS], fill=bg)
        self.d.rectangle([(x + hw - 4) * SS, (y - 44) * SS, (x + hw) * SS, y * SS], fill=col)
    def tw(self, s, f): return self.d.textlength(s, font=f) / SS
    def done(self): return self.im.resize((W, H), Image.LANCZOS)

def draw_frame(song, used, lit=None, line_idx=None, tok_idx=None, big=None, small=None, intro=False):
    c = Canvas()
    # header
    c.text(40, 44, song["title"], font(FB, 40), (255, 255, 255), "lm")
    c.text(W - 40, 46, song["sub"], font(FS, 24), (140, 136, 150), "rm")
    # middle band: note names of the current line, or a big message
    if big:
        c.text(W / 2, 150, big, font(FB, 84), (255, 255, 255))
        if small: c.text(W / 2, 214, small, font(FS, 26), (170, 166, 180))
    elif line_idx is not None:
        notes = song["notes"][line_idx]
        f = font(FB, 50); gap = 26
        names = [SOLFA[m % 12] for m, _ in notes]
        widths = [c.tw(s, f) for s in names]
        # extra space after long notes so the rhythm is visible
        gaps = [gap + (26 if b >= 2 else 0) for _, b in notes]
        total = sum(widths) + sum(gaps[:-1])
        x = (W - total) / 2
        for i, (s, wd) in enumerate(zip(names, widths)):
            m = notes[i][0]
            if tok_idx is not None and i == tok_idx:
                c.rect(x - 12, 74, x + wd + 12, 212, hand(m), r=16)
                col = (255, 255, 255)
            elif tok_idx is not None and i < tok_idx:
                col = (110, 106, 120)
            else:
                col = soft(m)
            c.text(x + wd / 2, 176, s, f, col)
            c.figure(x + wd / 2, 128, notes[i][1] >= 1.5, col,
                     hand(m) if (tok_idx is not None and i == tok_idx) else BG)
            x += wd + gaps[i]
    # piano body + red felt strip, like the teacher's piano
    c.rect(KX0 - 14, KY0 - 26, KX0 + KW * len(WHITES) + 14, KY1 + 14, (8, 8, 10), r=10)
    c.rect(KX0, KY0 - 12, KX0 + KW * len(WHITES), KY0 - 4, (200, 30, 40))
    for m in WHITES:
        x = white_x(m)
        fill = (250, 248, 242)
        if m == lit: fill = hand(m)
        elif intro and m in used: fill = soft(m)
        c.rect(x + 2, KY0, x + KW - 2, KY1, fill, r=7)
        if m in used:                         # dot marks every key the song needs
            dot = (255, 255, 255) if m == lit else hand(m)
            c.circle(x + KW / 2, KY1 - 78, 15, dot)
            c.text(x + KW / 2, KY1 - 30, SOLFA[m % 12], font(FB, 24),
                   (255, 255, 255) if m == lit else (60, 58, 66))
    for m in range(LOW, HIGH + 1):
        if m % 12 not in SOLFA and LOW < m < HIGH:
            x = white_x(m - 1) + KW - BKW / 2
            c.rect(x, KY0, x + BKW, KY0 + BKH, (16, 16, 18), r=5)
            c.rect(x + 6, KY0, x + BKW - 6, KY0 + BKH - 14, (44, 44, 50), r=4)
    # legend under the keyboard
    xc = white_x(60) + KW / 2
    c.d.polygon([(xc * SS, (KY1 + 20) * SS), ((xc - 9) * SS, (KY1 + 34) * SS), ((xc + 9) * SS, (KY1 + 34) * SS)],
                fill=(230, 230, 235))
    c.text(xc, KY1 + 54, "Do central", font(FS, 22), (230, 230, 235))
    if any(m < SPLIT for m in used):
        c.circle(70, KY1 + 52, 12, LH); c.text(92, KY1 + 52, "Mano izquierda", font(FS, 24), LH_SOFT, "lm")
    c.text(W - 92, KY1 + 52, "Mano derecha", font(FS, 24), RH_SOFT, "rm"); c.circle(W - 70, KY1 + 52, 12, RH)
    return c.done()

# ---------- sound ----------
def piano(midi, dur):
    f0 = 440 * 2 ** ((midi - 69) / 12)
    n = int((dur + 1.2) * SR); t = np.arange(n) / SR
    y = np.zeros(n)
    for h in range(1, 9):
        fh = f0 * h * np.sqrt(1 + 0.0004 * h * h)
        if fh > SR / 2: break
        y += (1 / h ** 1.25) * np.exp(-t * (1.1 + 0.55 * h)) * np.sin(2 * np.pi * fh * t)
    env = np.minimum(1, t / 0.006)
    rel = np.clip((dur + 0.15 - t) / 0.35, 0, 1)        # damper after key release
    return y * env * rel * 0.32

def click(hi):
    t = np.arange(int(0.08 * SR)) / SR
    return np.sin(2 * np.pi * (1400 if hi else 1000) * t) * np.exp(-t * 60) * 0.35

def build(key, out):
    global SPLIT, LOW, HIGH, WHITES, KX0
    song = SONGS[key]
    SPLIT = song.get("split", 60); LOW = song.get("low", 48); HIGH = song.get("high", 72)
    WHITES = [m for m in range(LOW, HIGH + 1) if m % 12 in SOLFA]; KX0 = (W - KW * len(WHITES)) // 2
    song["notes"] = [line(s) for s in song["lines"]]
    used = {m for ln in song["notes"] for m, _ in ln}
    beat = 60 / song["bpm"] * float(os.environ.get("SLOW", "1"))
    two_hands = any(m < SPLIT for m in used)
    # timeline of (start, end, kwargs) segments and audio events
    segs, audio = [], []
    t = 0.0
    intro = 5.0
    segs.append((t, t + intro, dict(intro=True, big="¡Manos listas!",
                 small="Dos manos: azul = izquierda, naranja = derecha" if two_hands
                 else "Mano derecha. Toca la tecla que se enciende")))
    t += intro
    for rep in range(song["reps"]):
        for i in range(song.get("count", 4)):             # count-in
            segs.append((t, t + beat, dict(big=str(i + 1), small="¡Otra vez!" if rep else "Preparados…")))
            audio.append((t, click(i == 0))); t += beat
        for li, ln in enumerate(song["notes"]):
            for ti, (m, b) in enumerate(ln):
                d = b * beat; on = d - min(0.16, d * 0.3)   # short dark gap so repeated notes blink
                segs.append((t, t + on, dict(lit=m, line_idx=li, tok_idx=ti)))
                segs.append((t + on, t + d, dict(line_idx=li, tok_idx=ti)))
                audio.append((t, piano(m, on))); t += d
    segs.append((t, t + 3.0, dict(big="¡Muy bien!", small="Fin")))
    t += 3.0
    total = t
    # audio
    a = np.zeros(int((total + 1) * SR))
    for st, y in audio:
        i = int(st * SR); a[i:i + len(y)] += y[:len(a) - i]
    a = a[:int(total * SR)]; a = np.clip(a, -1, 1)
    wav = out + ".wav"
    with wave.open(wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    if len(sys.argv) > 3 and sys.argv[3] == "stills":
        picks = [0, 6, len(segs) // 3, len(segs) - 1]
        for j, p in enumerate(picks):
            draw_frame(song, used, **segs[p][2]).save(f"{out}_still{j}.png")
        return
    tmp = out + ".part.mp4"
    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                           "-r", str(FPS), "-i", "-", "-i", wav, "-c:v", "libx264", "-crf", "20", "-preset", "veryfast",
                           "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
                           "-shortest", tmp], stdin=subprocess.PIPE)
    cache, si = {}, 0
    for f in range(int(total * FPS)):
        tt = (f + 0.5) / FPS
        while si < len(segs) - 1 and tt >= segs[si][1]: si += 1
        k = repr(sorted(segs[si][2].items()))
        if k not in cache: cache[k] = draw_frame(song, used, **segs[si][2]).tobytes()
        ff.stdin.write(cache[k])
    ff.stdin.close()
    if ff.wait() == 0: os.replace(tmp, out)
    os.remove(wav)
    print(out, f"{total:.1f}s")

if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
