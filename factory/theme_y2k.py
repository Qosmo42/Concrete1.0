"""'Y2K console' look: an early-2000s game cutscene, built from scratch.

Original art only: no console maker's logos, startup sounds or game assets.
UI is drawn at 360x640 and scaled up 3x with nearest-neighbour, so pixels stay chunky.
"""
import pathlib, re, textwrap
from PIL import Image, ImageDraw, ImageFont

LW, LH, S = 360, 640, 3
F = pathlib.Path(__file__).parent / "fonts"
PIX = lambda n: ImageFont.truetype(str(F / "PressStart2P-Regular.ttf"), n)
UI = lambda n: ImageFont.truetype(str(F / "ChakraPetch-Bold.ttf"), n)
INTRO, OUTRO = 2.4, 2.6

# Real footage, made to look like a 2002 cutscene: low resolution, fewer colours, fog tint, film grain.
VIDEO_FILTER = ("scale=270:480:flags=area,eq=saturation=1.25:contrast=1.08:brightness=-0.03,"
                "colorbalance=bs=0.10:bm=0.06:rh=-0.04,format=rgb24,"
                "lutrgb=r='bitand(val,240)+8':g='bitand(val,240)+8':b='bitand(val,240)+8',"
                "scale=1080:1920:flags=neighbor,noise=alls=7:allf=t,vignette=PI/4.5")


def _wrap(d, text, font, width):
    lines, cur = [], ""
    for w in text.split():
        t = f"{cur} {w}".strip()
        if d.textlength(t, font=font) <= width or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    return lines + ([cur] if cur else [])


def _panel(d, box, fill=(10, 24, 74, 215)):
    x0, y0, x1, y1 = box
    d.rectangle(box, fill=fill)
    d.rectangle(box, outline=(196, 214, 255, 255), width=2)
    d.rectangle((x0 + 4, y0 + 4, x1 - 4, y1 - 4), outline=(70, 100, 190, 255), width=1)


def _scan(img):
    d = ImageDraw.Draw(img)
    for y in range(0, LH, 2):
        d.line((0, y, LW, y), fill=(0, 0, 0, 22))


def intro(hook, chapter, t):
    """Loading screen with the hook as the level title. t = seconds into the intro."""
    img = Image.new("RGBA", (LW, LH), (4, 8, 30, 235))
    d = ImageDraw.Draw(img)
    for i in range(14):                                   # fog bands
        d.ellipse((-80 + i * 9, 120 + i * 14, 440 - i * 9, 520 - i * 6), outline=(40, 80, 200, 18 + i * 3), width=6)
    d.text((24, 146), textwrap.shorten(chapter.upper(), 22, placeholder=""), font=PIX(11), fill=(150, 180, 255, 255))
    y = 178
    for ln in _wrap(d, hook.upper(), UI(30), LW - 48)[:4]:
        d.text((24 + 2, y + 2), ln, font=UI(30), fill=(0, 0, 0, 200))
        d.text((24, y), ln, font=UI(30), fill=(255, 255, 255, 255))
        y += 36
    p = min(1.0, t / (INTRO - 0.3))
    d.text((24, 516), "NOW LOADING" + "." * (int(t * 4) % 4), font=PIX(11), fill=(220, 230, 255, 255))
    d.rectangle((24, 540, 336, 552), outline=(196, 214, 255, 255), width=1)
    d.rectangle((27, 543, 27 + int(306 * p), 549), fill=(90, 160, 255, 255))
    _scan(img)
    return img


def dialogue(speaker, words, shown, objective):
    """Game dialogue box; words appear as they are spoken."""
    img = Image.new("RGBA", (LW, LH), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if objective:
        _panel(d, (12, 40, 12 + min(LW - 24, 30 + int(d.textlength("OBJECTIVE: " + objective.upper()[:24], font=PIX(10)))), 70), (0, 0, 0, 160))
        d.text((24, 50), "OBJECTIVE: " + objective.upper()[:24], font=PIX(10), fill=(255, 236, 120, 255))
    if words:
        _panel(d, (12, 470, LW - 12, 600))
        _panel(d, (24, 456, 24 + 18 + int(d.textlength(speaker.upper(), font=PIX(8))), 478), (30, 60, 160, 255))
        d.text((33, 463), speaker.upper(), font=PIX(8), fill=(255, 255, 255, 255))
        txt = " ".join(words[:shown])
        y = 492
        for ln in _wrap(d, txt, UI(19), LW - 60)[:4]:
            d.text((31, y + 1), ln, font=UI(19), fill=(0, 0, 0, 220))
            d.text((30, y), ln, font=UI(19), fill=(255, 255, 255, 255))
            y += 23
        if shown >= len(words):
            d.polygon([(LW - 40, 582), (LW - 30, 582), (LW - 35, 589)], fill=(255, 255, 255, 255))
    _scan(img)
    return img


def outro(t):
    """Memory-card save screen that asks for a follow."""
    img = Image.new("RGBA", (LW, LH), (4, 8, 30, 225))
    d = ImageDraw.Draw(img)
    _panel(d, (28, 210, LW - 28, 420))
    d.text((44, 230), "SAVE PROGRESS?", font=PIX(13), fill=(255, 255, 255, 255))
    _panel(d, (48, 262, LW - 48, 322), (20, 40, 110, 255))
    d.rectangle((60, 274, 96, 310), fill=(90, 160, 255, 255))
    d.rectangle((66, 280, 90, 304), fill=(10, 24, 74, 255))
    d.text((106, 274), "AI SHORTCUTS", font=PIX(11), fill=(255, 255, 255, 255))
    d.text((106, 294), "TAP FOLLOW", font=PIX(10), fill=(170, 190, 240, 255))
    blink = int(t * 3) % 2 == 0
    d.text((80, 356), ("> " if blink else "  ") + "YES", font=PIX(14), fill=(255, 236, 120, 255))
    d.text((222, 356), "NO", font=PIX(14), fill=(120, 130, 170, 255))
    _scan(img)
    return img


def up(img, path):
    img.resize((LW * S, LH * S), Image.NEAREST).save(path, compress_level=1)


def track(words, reel, total, workdir):
    """ffconcat list of overlay frames for the whole reel."""
    speaker = (reel.get("speaker") or "GUIDE")[:16]
    objective = (reel.get("objective") or "")[:30]
    chapter = "CHAPTER " + str(reel.get("chapter") or 1) + ": " + (reel.get("topic") or "AI TOOLS")
    groups, g = [], []                                    # dialogue pages of up to 9 words, split at sentences
    for k, (_, _, t) in enumerate(words):
        g.append(k)
        if len(g) >= 9 or (len(g) >= 4 and re.search(r"[.!?]$", t)) or k == len(words) - 1:
            groups.append(g)
            g = []
    cuts = {0.0, total, total - OUTRO} | {round(i * 0.25, 2) for i in range(int(INTRO * 4) + 1)}
    cuts |= {round(i * 0.33 + total - OUTRO, 2) for i in range(int(OUTRO * 3) + 1)}
    cuts |= {round(w[0], 3) for w in words if INTRO <= w[0] < total - OUTRO}
    cuts = sorted(c for c in cuts if 0 <= c <= total)
    lines, cache = ["ffconcat version 1.0"], {}
    for a, b in zip(cuts, cuts[1:]):
        if b - a < 0.01:
            continue
        if a < INTRO:
            key = ("i", round(a, 2))
            make = lambda: intro(reel["hook"], chapter, a)
        elif a >= total - OUTRO:
            key = ("o", int((a - total + OUTRO) * 3) % 2)
            make = lambda: outro(a - total + OUTRO)
        else:
            cur = max((k for k in range(len(words)) if words[k][0] <= a + 1e-3), default=None)
            grp = next((x for x in groups if cur in x), None)
            shown = grp.index(cur) + 1 if grp else 0
            key = ("d", tuple(grp) if grp else None, shown)
            make = lambda: dialogue(speaker, [words[k][2] for k in grp] if grp else [], shown, objective)
        if key not in cache:
            p = workdir / f"ov{len(cache):03d}.png"
            up(make(), p)
            cache[key] = p.name
        lines += [f"file {cache[key]}", f"duration {b - a:.3f}"]
    lines.append(lines[-2])
    lst = workdir / "overlay.txt"
    lst.write_text("\n".join(lines) + "\n")
    return lst
