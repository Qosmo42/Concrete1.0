# -*- coding: utf-8 -*-
"""長片（16:9）與 Shorts（9:16）合成工具 v0.11.2（2026-12-20）。

每個鏡頭可用：圖片、截圖（不裁切＋橘框）、影片片段、字卡。旁白用自己的錄音或 edge-tts，輸出 mp4 與 srt。

用法：
  python -X utf8 make_video.py --config project.json --stills
"""
import argparse
import asyncio
import difflib
import hashlib
import json
import math
import os
import re
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

try:
    import edge_tts
except ImportError:
    edge_tts = None

W, H = 1080, 1920
SS = 1.25  # 1350 x 2400 超取樣繪製，縮放回 1080x1920 定格合成
CW, CH = int(W * SS), int(H * SS)
FPS = 30
MX = 120          # Shorts 安全區：左右各留 120，內容放在 y 200～1480，避開手機狀態列、右側按鈕、底部標題
SAFE_TOP, SAFE_BOTTOM = 200, 1480
BAR_H = 0        # 底部字幕條高度（長片 150）
PH = H           # 畫面區高度＝H - BAR_H


def set_format(fmt, caption):
    """short＝1080x1920；long＝1920x1080。caption＝bar 時，底部留 150px 深藍字幕條。"""
    global W, H, CW, CH, BAR_H, PH
    if fmt not in ("short", "long"):
        raise ValueError(f"format 只能填 long 或 short，現在是：{fmt}")
    if caption not in ("bar", "burn", "srt"):
        raise ValueError(f"caption 只能填 bar、burn 或 srt，現在是：{caption}")
    if fmt == "short" and caption == "bar":
        raise ValueError("caption 的 bar 只用在長片；Shorts 請填 burn 或 srt")
    W, H = (1920, 1080) if fmt == "long" else (1080, 1920)
    CW, CH = int(W * SS), int(H * SS)
    BAR_H = 150 if caption == "bar" else 0
    PH = H - BAR_H

# 3b1b on White 經典配色（高對比、乾淨向量線條）
NAVY = (15, 42, 71)
NAVY_DEEP = (15, 23, 42)
NAVY_MID = (24, 58, 98)
BLUE_3B = (29, 112, 184)      # 3b1b 經典藍
BLUE_BG = (239, 246, 255)
CYAN_3B = (14, 138, 168)
CYAN_BG = (236, 254, 255)
ORANGE_3B = (217, 107, 22)    # 3b1b 暖橘
ORANGE_BG = (255, 247, 237)
GOLD_3B = (202, 138, 4)       # 3b1b 金黃
GOLD_BG = (254, 252, 232)
GREEN_3B = (21, 128, 61)
GREEN_BG = (240, 253, 244)
RED_3B = (220, 38, 38)
RED_BG = (254, 242, 242)
PURPLE_3B = (124, 58, 237)
PURPLE_BG = (245, 243, 255)
WHITE = (255, 255, 255)
GRID_LINE = (238, 242, 247)
GRID_MAJOR = (226, 232, 240)
INK = (15, 23, 42)
MUTED = (71, 85, 105)
BORDER = (203, 213, 225)

PALETTE = {
    "orange": (ORANGE_3B, ORANGE_BG),
    "blue": (BLUE_3B, BLUE_BG),
    "cyan": (CYAN_3B, CYAN_BG),
    "green": (GREEN_3B, GREEN_BG),
    "red": (RED_3B, RED_BG),
    "amber": (GOLD_3B, GOLD_BG),
    "gold": (GOLD_3B, GOLD_BG),
    "purple": (PURPLE_3B, PURPLE_BG),
    "navy": (NAVY, BLUE_BG),
}

NO_START = set("、，。；：！？）」』】％%)],.")
PUNCT_RE = re.compile(r"[\s，。、；：！？「」（）()…,.;:!?]")
_WHISPER = None


def sx(v):
    return int(round(v * SS))


def ds(v):
    return int(round(v / SS))


def find_fonts():
    bd_candidates = [
        r"C:\Windows\Fonts\msjhbd.ttc",
        r"C:\Windows\Fonts\msjh.ttc",
        "/System/Library/Fonts/PingFang.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    ]
    rg_candidates = [
        r"C:\Windows\Fonts\msjh.ttc",
        r"C:\Windows\Fonts\msjhbd.ttc",
        "/System/Library/Fonts/PingFang.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    ]
    emo_candidates = [
        r"C:\Windows\Fonts\seguiemj.ttf",
        "/System/Library/Fonts/Apple Color Emoji.ttc",
    ]
    bd = next((p for p in bd_candidates if Path(p).exists()), None)
    rg = next((p for p in rg_candidates if Path(p).exists()), bd)
    em = next((p for p in emo_candidates if Path(p).exists()), None)
    if not bd:
        raise FileNotFoundError("找不到可用的繁體中文字型。")
    return bd, rg, em


FONT_BD, FONT_RG, FONT_EMO = find_fonts()
_FONT_CACHE = {}


def fbd(sz):
    return _FONT_CACHE.setdefault(("bd", sz, SS), ImageFont.truetype(FONT_BD, sx(sz)))


def frg(sz):
    return _FONT_CACHE.setdefault(("rg", sz, SS), ImageFont.truetype(FONT_RG, sx(sz)))


def femo(sz):
    if not FONT_EMO:
        return fbd(sz)
    return _FONT_CACHE.setdefault(("em", sz, SS), ImageFont.truetype(FONT_EMO, sx(sz)))


def is_emoji_char(ch):
    cp = ord(ch)
    return (
        cp == 0x200D
        or 0x1F300 <= cp <= 0x1FAFF
        or 0x2600 <= cp <= 0x27BF
        or 0x2300 <= cp <= 0x23FF
        or cp in (0x2B50, 0x2B55, 0x2705, 0x274C, 0x26A1)
    )


def split_runs(text):
    clean = text.replace("\ufe0f", "")
    runs, cur, cur_emo = [], "", None
    for ch in clean:
        e = is_emoji_char(ch)
        if cur_emo is None or e == cur_emo:
            cur += ch
            cur_emo = e
        else:
            runs.append((cur, cur_emo))
            cur, cur_emo = ch, e
    if cur:
        runs.append((cur, cur_emo))
    return runs


def rich_length(draw, text, cjk_font, emo_size):
    ef = femo(emo_size)
    return sum(draw.textlength(seg, font=(ef if (is_em and FONT_EMO) else cjk_font)) for seg, is_em in split_runs(text))


def draw_rich(draw, xy, text, cjk_font, emo_size, fill):
    x, y = xy
    ef = femo(emo_size)
    for seg, is_em in split_runs(text):
        if is_em and FONT_EMO:
            draw.text((x, y + int(round(emo_size * SS * 0.08))), seg, font=ef, embedded_color=True)
            x += draw.textlength(seg, font=ef)
        else:
            draw.text((x, y), seg, fill=fill, font=cjk_font)
            x += draw.textlength(seg, font=cjk_font)
    return x


def wrap_rich(draw, text, cjk_font, emo_size, maxw):
    lines = []
    for para in text.split("\n"):
        cur = ""
        for ch in para:
            if ch == "\ufe0f":
                continue
            if cur and ch not in NO_START and rich_length(draw, cur + ch, cjk_font, emo_size) > maxw:
                lines.append(cur)
                cur = ch
            else:
                cur += ch
        if cur:
            lines.append(cur)
    return lines


def draw_pill(d, x, y, text, fill, text_fill=WHITE, sz=26, px=22, py=9, outline=None, width=2):
    f = fbd(sz)
    tw = rich_length(d, text, f, sz)
    bh = sx(sz + py * 2)
    box = (x, y, x + tw + sx(px * 2), y + bh)
    r = bh // 2
    d.rounded_rectangle(box, r, fill=fill, outline=outline, width=sx(width) if outline else 0)
    draw_rich(d, (x + sx(px), y + sx(py - 2)), text, f, sz, text_fill)
    return box[2], box[3]


def draw_arrow(d, p0, p1, color, width=5, head=18):
    x0, y0 = p0
    x1, y1 = p1
    d.line([(x0, y0), (x1, y1)], fill=color, width=sx(width))
    ang = math.atan2(y1 - y0, x1 - x0)
    h = sx(head)
    a1 = ang + math.pi * 0.82
    a2 = ang - math.pi * 0.82
    pts = [(x1, y1), (x1 + h * math.cos(a1), y1 + h * math.sin(a1)), (x1 + h * math.cos(a2), y1 + h * math.sin(a2))]
    d.polygon(pts, fill=color)


def draw_orthogonal_arrow(d, pts, color, width=5, head=16):
    for a, b in zip(pts[:-1], pts[1:]):
        d.line([a, b], fill=color, width=sx(width))
    x0, y0 = pts[-2]
    x1, y1 = pts[-1]
    ang = math.atan2(y1 - y0, x1 - x0)
    h = sx(head)
    a1 = ang + math.pi * 0.82
    a2 = ang - math.pi * 0.82
    poly = [(x1, y1), (x1 + h * math.cos(a1), y1 + h * math.sin(a1)), (x1 + h * math.cos(a2), y1 + h * math.sin(a2))]
    d.polygon(poly, fill=color)


def make_3b1b_white_bg():
    base = Image.new("RGB", (CW, CH), WHITE)
    d = ImageDraw.Draw(base)
    step = sx(45)
    for idx, x in enumerate(range(0, CW, step)):
        col = GRID_MAJOR if idx % 4 == 0 else GRID_LINE
        d.line([(x, 0), (x, CH)], fill=col, width=1)
    for idx, y in enumerate(range(0, CH, step)):
        col = GRID_MAJOR if idx % 4 == 0 else GRID_LINE
        d.line([(0, y), (CW, y)], fill=col, width=1)
    return base


def make_vector_box(w, h, radius=20, fill=WHITE, outline=BLUE_3B, width=4):
    pad = sx(10)
    layer = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.rounded_rectangle((pad, pad, pad + w, pad + h), sx(radius), fill=fill, outline=outline, width=sx(width))
    return layer, pad


def downscale_layer(im_ss):
    nw = max(1, int(round(im_ss.width / SS)))
    nh = max(1, int(round(im_ss.height / SS)))
    return im_ss.resize((nw, nh), Image.LANCZOS)


class AnimatedScene:
    """1080x1920 白底 3b1b 向量圖解定格畫布 ＋ 語音對時圖層動畫。"""

    def __init__(self, bg_1080, layers):
        self.bg_1080 = bg_1080
        self.layers = layers
        self._steady_cache = {}

    def render_at(self, elapsed_sec):
        active = []
        all_settled = True
        for i, it in enumerate(self.layers):
            t0 = it["t0"]
            if elapsed_sec < t0:
                continue
            dt = elapsed_sec - t0
            dur = it["dur"]
            if dt < dur:
                all_settled = False
            active.append((i, it, min(max(dt / max(dur, 1e-4), 0.0), 1.0)))

        if all_settled:
            key = tuple(i for i, _, _ in active)
            if key in self._steady_cache:
                return self._steady_cache[key]

        canvas = self.bg_1080.convert("RGBA")
        for _, it, p in active:
            ep = 1.0 - (1.0 - p) ** 3
            anim = it.get("anim", "slide_up")
            im = it["img"]
            x, y = it["x"], it["y"]

            if anim == "wipe_x":
                w, h = im.size
                cw = max(1, int(round(w * ep)))
                canvas.alpha_composite(im.crop((0, 0, cw, h)), (x, y))
                continue
            if anim == "wipe_y":
                w, h = im.size
                ch = max(1, int(round(h * ep)))
                canvas.alpha_composite(im.crop((0, 0, w, ch)), (x, y))
                continue

            alpha = ep
            dx, dy, sc = 0, 0, 1.0
            if anim == "slide_up":
                dy = int(round((1.0 - ep) * 36))
            elif anim == "slide_left":
                dx = int(round((1.0 - ep) * 84))
            elif anim == "slide_right":
                dx = -int(round((1.0 - ep) * 84))
            elif anim == "pop":
                sc = 0.86 + 0.14 * ep if p < 0.72 else 1.0 + 0.025 * math.sin((p - 0.72) / 0.28 * math.pi)

            layer = im
            if alpha < 0.999:
                layer = layer.copy()
                a = layer.getchannel("A").point(lambda v: int(v * alpha))
                layer.putalpha(a)
            if abs(sc - 1.0) > 0.002:
                nw, nh = max(1, int(round(layer.width * sc))), max(1, int(round(layer.height * sc)))
                layer = layer.resize((nw, nh), Image.BICUBIC)
                dx += (im.width - nw) // 2
                dy += (im.height - nh) // 2
            canvas.alpha_composite(layer, (x + dx, y + dy))

        out = canvas.convert("RGB")
        if all_settled:
            key = tuple(i for i, _, _ in active)
            self._steady_cache[key] = out
        return out


def whisper_char_times(wav_path):
    global _WHISPER
    try:
        if _WHISPER is None:
            from faster_whisper import WhisperModel
            _WHISPER = WhisperModel("small", device="cpu", compute_type="int8")
        segs, _ = _WHISPER.transcribe(str(wav_path), language="zh", word_timestamps=True)
        out = []
        for s in segs:
            for w in s.words:
                txt = PUNCT_RE.sub("", w.word)
                if not txt:
                    continue
                for k, c in enumerate(txt):
                    out.append((c, w.start + (w.end - w.start) * k / len(txt)))
        return out
    except Exception:
        return []


def resolve_cue_time(trigger, narration, say_map, char_times, beat_dur):
    if not trigger:
        return 0.0
    if isinstance(trigger, (int, float)):
        return max(0.0, float(trigger))
    spoken_full = PUNCT_RE.sub("", apply_say(narration, say_map))
    trig_clean = PUNCT_RE.sub("", apply_say(str(trigger), say_map))
    pos = spoken_full.find(trig_clean[:2]) if trig_clean else 0
    if pos <= 0:
        return 0.0
    if char_times:
        rtext = "".join(c for c, _ in char_times)
        t2r = {}
        for i, j, n in difflib.SequenceMatcher(None, spoken_full, rtext, autojunk=False).get_matching_blocks():
            for k in range(n):
                t2r[i + k] = j + k
        r = next((t2r[i] for i in range(pos, len(spoken_full)) if i in t2r), None)
        if r is not None:
            return max(0.0, float(char_times[r][1]) - 0.08)
    return max(0.0, (pos / max(len(spoken_full), 1)) * (beat_dur * 0.85))


def build_item_box(item, width_px=None):
    width_px = width_px or CW - sx(MX * 2)
    c_fg, c_bg = PALETTE.get(item.get("color", "blue"), (BLUE_3B, BLUE_BG))
    label = item.get("label", "")
    body = item.get("text", "")
    emo = item.get("emoji", "")
    bf = fbd(34) if len(body) <= 22 else frg(30)
    dummy = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    b_lines = wrap_rich(dummy, body, bf, 29, width_px - sx(175 if emo else 100))
    box_h = sx(40) + (sx(52) if label else 0) + len(b_lines) * sx(46) + sx(24)
    layer, pad = make_vector_box(width_px, box_h, radius=20, fill=WHITE, outline=c_fg, width=4)
    d = ImageDraw.Draw(layer)
    tx = pad + sx(34)
    if emo:
        d.rounded_rectangle((pad + sx(28), pad + (box_h - sx(76)) // 2, pad + sx(104), pad + (box_h + sx(76)) // 2), sx(18), fill=c_bg, outline=c_fg, width=sx(2))
        draw_rich(d, (pad + sx(40), pad + (box_h - sx(52)) // 2), emo, fbd(42), 46, c_fg)
        tx = pad + sx(128)
    iy = pad + sx(22)
    if label:
        draw_pill(d, tx, iy, label, fill=c_bg, text_fill=c_fg, sz=25, px=16, py=6, outline=c_fg, width=2)
        iy += sx(52)
    for ln in b_lines:
        draw_rich(d, (tx, iy), ln, bf, 29, INK)
        iy += sx(46)
    return layer, pad, box_h


def build_highlight_box(hl, width_px=None):
    width_px = width_px or CW - sx(MX * 2)
    hl_text = hl.get("text", "") if isinstance(hl, dict) else str(hl)
    hl_color = hl.get("color", "blue") if isinstance(hl, dict) else "blue"
    hl_solid = hl.get("solid", True) if isinstance(hl, dict) else True
    c_fg, c_bg = PALETTE.get(hl_color, (BLUE_3B, BLUE_BG))
    bg_fill = c_fg if hl_solid else c_bg
    txt_fill = WHITE if hl_solid else c_fg
    hf = fbd(33)
    dummy = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    h_lines = wrap_rich(dummy, hl_text, hf, 32, width_px - sx(64))
    box_h = sx(44) + len(h_lines) * sx(48)
    layer, pad = make_vector_box(width_px, box_h, radius=20, fill=bg_fill, outline=c_fg, width=4)
    d = ImageDraw.Draw(layer)
    ty = pad + sx(22)
    for ln in h_lines:
        tw = rich_length(d, ln, hf, 32)
        draw_rich(d, (pad + (width_px - tw) / 2, ty), ln, hf, 32, txt_fill)
        ty += sx(48)
    return layer, pad, box_h


def person_layer(person, color):
    """火柴人＋對話框。person＝{"pose": "ask|point|happy", "say": "一句話"}。"""
    if isinstance(person, str):
        person = {"pose": person}
    pose = person.get("pose", "ask")
    if pose not in ("ask", "point", "happy"):
        raise ValueError(f"person 的 pose 只能填 ask、point、happy，現在是：{pose}")
    im = Image.new("RGBA", (CW - sx(MX * 2), sx(300)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)

    def ln(pts, w=13, fill=NAVY):
        pts = [(sx(x), sx(y)) for x, y in pts]
        d.line(pts, fill=fill, width=sx(w), joint="curve")
        for x, y in pts:
            rr = sx(w) / 2
            d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=fill)

    d.ellipse((sx(88), sx(12), sx(152), sx(76)), fill=WHITE, outline=NAVY, width=sx(11))
    ln([(104, 190), (84, 284)])
    ln([(136, 190), (156, 284)])
    d.polygon([(sx(x), sx(y)) for x, y in ((90, 90), (150, 90), (160, 198), (80, 198))], fill=color)
    arms = {"ask": [[(92, 100), (50, 140), (30, 108)], [(148, 100), (190, 140), (210, 108)]],
            "point": [[(92, 100), (62, 150), (76, 192)], [(148, 102), (226, 92)]],
            "happy": [[(92, 100), (48, 64), (36, 18)], [(148, 100), (192, 64), (204, 18)]]}[pose]
    for arm in arms:
        ln(arm)
    say = person.get("say", "")
    if say:
        x0, x1 = 270, W - MX * 2 - 8
        lines = wrap_rich(d, say, fbd(48), 48, sx(x1 - x0 - 60))[:2]
        h = 44 + 64 * len(lines)
        y0 = 110 - h // 2
        d.rounded_rectangle((sx(x0), sx(y0), sx(x1), sx(y0 + h)), sx(26), fill=WHITE, outline=color, width=sx(5))
        d.polygon([(sx(x0 + 4), sx(94)), (sx(x0 - 32), sx(112)), (sx(x0 + 4), sx(130))], fill=color)
        for i, t in enumerate(lines):
            draw_rich(d, (sx(x0 + 30), sx(y0 + 18 + i * 64)), t, fbd(48), 48, INK)
    return im


def build_3b1b_scene(card, idx, total, default_footer, narration, say_map, char_times, beat_dur, top_image=None):
    bg_rgb = make_3b1b_white_bg()
    accent_name = card.get("accent", "blue")
    accent, accent_bg = PALETTE.get(accent_name, (BLUE_3B, BLUE_BG))

    bd = ImageDraw.Draw(bg_rgb)
    # 頂部流程進度條（3b1b 向量風格）
    step_w = (CW - sx(MX * 2) - sx(12) * (total - 1)) // max(total, 1)
    for pi in range(total):
        px0 = sx(MX) + pi * (step_w + sx(12))
        col = accent if pi < idx else GRID_MAJOR
        bd.rounded_rectangle((px0, sx(140), px0 + step_w, sx(150)), sx(5), fill=col)

    footer_y = sx(SAFE_BOTTOM + 20)
    footer = card.get("footer", default_footer)
    if footer:
        draw_rich(bd, (sx(MX), footer_y), footer, frg(23), 22, MUTED)
    page_str = f"{idx} / {total}"
    pw = bd.textlength(page_str, font=fbd(24))
    if not card.get("_host"):  # 有角落主持人時不放頁碼，避免壓到頭
        bd.text((CW - sx(MX) - pw, footer_y), page_str, fill=MUTED, font=fbd(24))

    # 上方人物區：場景圖（top_image）或火柴人（person）
    top = SAFE_TOP
    if top_image is not None:
        band = ImageOps.fit(top_image, (CW, sx(470)), Image.LANCZOS, centering=tuple(card.get("focus", [0.5, 0.4])))
        bg_rgb.paste(band, (0, sx(170)))
        bd.rectangle((0, sx(640), CW, sx(646)), fill=accent)
        top = 676

    raw_layers = []

    def add_layer(im_ss, x_ss, y_ss, t0, dur=0.28, anim="slide_up"):
        raw_layers.append({
            "img": downscale_layer(im_ss),
            "x": ds(x_ss),
            "y": ds(y_ss),
            "t0": max(0.0, t0),
            "dur": dur,
            "anim": anim,
        })

    def cue(key, default_t):
        return resolve_cue_time(key, narration, say_map, char_times, beat_dur) if key else default_t

    if card.get("person") and top_image is None:
        fig = person_layer(card["person"], accent)
        raw_layers.append({"img": downscale_layer(fig), "x": MX, "y": SAFE_TOP, "t0": 0.0, "dur": 0.28, "anim": "slide_up"})
        top = SAFE_TOP + 320

    # 1. 白板標題區 + 3b1b 手繪底線動畫 (wipe_x)
    hdr = Image.new("RGBA", (CW, sx(360)), (0, 0, 0, 0))
    hd = ImageDraw.Draw(hdr)
    hy = sx(8)
    tag = card.get("tag", f"PART {idx}")
    draw_pill(hd, sx(MX), hy, tag, fill=accent_bg, text_fill=accent, sz=26, px=22, py=9, outline=accent, width=3)
    badge = card.get("badge", "")
    if badge:
        bf = fbd(25)
        bw = rich_length(hd, badge, bf, 25) + sx(40)
        hd.rounded_rectangle((CW - sx(MX) - bw, hy, CW - sx(MX), hy + sx(46)), sx(23), fill=WHITE, outline=BORDER, width=sx(3))
        draw_rich(hd, (CW - sx(MX) - bw + sx(20), hy + sx(9)), badge, bf, 25, MUTED)
    hy += sx(76)
    tf = fbd(56)
    t_lines = wrap_rich(hd, card.get("title", ""), tf, 52, CW - sx(MX * 2))
    if len(t_lines) > 2:
        tf = fbd(48)
        t_lines = wrap_rich(hd, card.get("title", ""), tf, 46, CW - sx(MX * 2))
    for ln in t_lines[:2]:
        draw_rich(hd, (sx(MX), hy), ln, tf, 52, INK)
        hy += sx(76)

    # 底線動畫（3b1b 強調線）
    ul_img = Image.new("RGBA", (CW - sx(MX * 2), sx(12)), (0, 0, 0, 0))
    ImageDraw.Draw(ul_img).rounded_rectangle((0, 0, CW - sx(MX * 2), sx(8)), sx(4), fill=accent)
    add_layer(hdr, 0, sx(top), 0.0, dur=0.22, anim="slide_up")
    hy += sx(top)
    add_layer(ul_img, sx(MX), hy + sx(6), 0.12, dur=0.35, anim="wipe_x")
    hy += sx(28)

    subtitle = card.get("subtitle", "")
    if subtitle:
        sub_im = Image.new("RGBA", (CW, sx(64)), (0, 0, 0, 0))
        draw_rich(ImageDraw.Draw(sub_im), (sx(MX), 0), subtitle, frg(30), 28, MUTED)
        add_layer(sub_im, 0, hy, 0.16, dur=0.24, anim="slide_up")
        hy += sx(56)

    y = hy + sx(26)

    # 2. 3b1b 樹狀分支圖 (tree_branches)：一個主節點用向量箭頭分出 3 個子節點
    tree = card.get("tree_branches")
    if tree:
        hub_w, hub_h = sx(740), sx(96)
        hub_x = (CW - hub_w) // 2
        hl, hpad = make_vector_box(hub_w, hub_h, radius=22, fill=accent_bg, outline=accent, width=4)
        hd2 = ImageDraw.Draw(hl)
        htxt = tree.get("hub", "")
        hw = rich_length(hd2, htxt, fbd(34), 32)
        draw_rich(hd2, (hpad + (hub_w - hw) / 2, hpad + sx(26)), htxt, fbd(34), 32, accent)
        t_tr = cue(tree.get("cue"), 0.30)
        add_layer(hl, hub_x - hpad, y - hpad, t_tr, dur=0.26, anim="pop")

        # 畫三條向量分支箭頭（由上往下展開 wipe_y）
        branches = tree.get("branches", [])
        bn = len(branches)
        bgap = sx(22)
        bw = (CW - sx(MX * 2) - bgap * (bn - 1)) // bn
        arr_h = sx(92)
        arr_img = Image.new("RGBA", (CW, arr_h), (0, 0, 0, 0))
        ad = ImageDraw.Draw(arr_img)
        hub_cx = CW // 2
        for bi, br in enumerate(branches):
            bcx = sx(MX) + bi * (bw + bgap) + bw // 2
            c_fg, _ = PALETTE.get(br.get("color", "blue"), (BLUE_3B, BLUE_BG))
            draw_orthogonal_arrow(ad, [(hub_cx, 0), (hub_cx, sx(34)), (bcx, sx(34)), (bcx, arr_h - sx(6))], c_fg, width=5, head=15)
        add_layer(arr_img, 0, y + hub_h + sx(4), t_tr + 0.14, dur=0.34, anim="wipe_y")

        node_y = y + hub_h + arr_h + sx(10)
        node_h = sx(240)
        for bi, br in enumerate(branches):
            bx = sx(MX) + bi * (bw + bgap)
            c_fg, c_bg = PALETTE.get(br.get("color", "blue"), (BLUE_3B, BLUE_BG))
            bl, bpad = make_vector_box(bw, node_h, radius=22, fill=WHITE, outline=c_fg, width=4)
            bd2 = ImageDraw.Draw(bl)
            bd2.rounded_rectangle((bpad, bpad, bpad + bw, bpad + sx(18)), sx(10), fill=c_fg)
            emo = br.get("emoji", "")
            if emo:
                draw_rich(bd2, (bpad + bw // 2 - sx(26), bpad + sx(34)), emo, fbd(48), 52, c_fg)
            num = br.get("num", "")
            nw = rich_length(bd2, num, fbd(40), 36)
            draw_rich(bd2, (bpad + (bw - nw) / 2, bpad + sx(102)), num, fbd(40), 36, c_fg)
            lbl = br.get("label", "")
            lw = rich_length(bd2, lbl, fbd(26), 24)
            draw_rich(bd2, (bpad + (bw - lw) / 2, bpad + sx(166)), lbl, fbd(26), 24, MUTED)
            add_layer(bl, bx - bpad, node_y - bpad, t_tr + 0.30 + bi * 0.22, dur=0.26, anim="pop")
        y = node_y + node_h + sx(34)

    # 3. 3b1b 資安紅線閘門圖解 (security_diagram)
    sec = card.get("security_diagram")
    if sec:
        t_sc = cue(sec.get("cue"), 0.25)
        box_w = CW - sx(MX * 2)
        box_h = sx(320)
        sl, spad = make_vector_box(box_w, box_h, radius=24, fill=WHITE, outline=RED_3B, width=4)
        sd = ImageDraw.Draw(sl)
        draw_rich(sd, (spad + sx(28), spad + sx(22)), sec.get("title", "🚫 公務 AI 資安紅線（關訓練也不可貼）"), fbd(30), 28, RED_3B)

        # 左側兩條路徑 → 右側雲端 AI 閘門
        left_w, row_h = sx(470), sx(92)
        cloud_x, cloud_w = spad + box_w - sx(235), sx(205)
        # 紅線禁行路徑
        sd.rounded_rectangle((spad + sx(28), spad + sx(84), spad + sx(28) + left_w, spad + sx(84) + row_h), sx(16), fill=RED_BG, outline=RED_3B, width=sx(3))
        draw_rich(sd, (spad + sx(46), spad + sx(112)), "🔒 機密・採購保密・個資", fbd(28), 26, RED_3B)
        # 綠線放行路徑
        sd.rounded_rectangle((spad + sx(28), spad + sx(198), spad + sx(28) + left_w, spad + sx(198) + row_h), sx(16), fill=GREEN_BG, outline=GREEN_3B, width=sx(3))
        draw_rich(sd, (spad + sx(46), spad + sx(226)), "✅ 公開資料 / 虛構範例", fbd(28), 26, GREEN_3B)
        # 右側雲端 AI 節點
        sd.rounded_rectangle((cloud_x, spad + sx(102), cloud_x + cloud_w, spad + sx(272)), sx(22), fill=BLUE_BG, outline=BLUE_3B, width=sx(3))
        draw_rich(sd, (cloud_x + sx(72), spad + sx(130)), "☁️", fbd(48), 52, BLUE_3B)
        draw_rich(sd, (cloud_x + sx(46), spad + sx(204)), "雲端 AI", fbd(28), 26, BLUE_3B)

        # 中間阻擋與箭頭圖層（用 wipe_x 畫出！）
        ax0 = sx(MX) + sx(28) + left_w + sx(12)
        ax1 = sx(MX) + (cloud_x - spad) - sx(14)
        arr_l = Image.new("RGBA", (CW, box_h), (0, 0, 0, 0))
        ad2 = ImageDraw.Draw(arr_l)
        # 上方紅線與 X 擋板
        ad2.line([(ax0, sx(130)), (ax1 - sx(48), sx(130))], fill=RED_3B, width=sx(6))
        draw_rich(ad2, (ax1 - sx(54), sx(104)), "🚫", fbd(42), 44, RED_3B)
        # 下方綠箭頭直通
        draw_arrow(ad2, (ax0, sx(244)), (ax1, sx(244)), GREEN_3B, width=6, head=18)

        add_layer(sl, sx(MX) - spad, y - spad, t_sc, dur=0.25, anim="slide_up")
        add_layer(arr_l, 0, y, t_sc + 0.22, dur=0.45, anim="wipe_x")
        y += box_h + sx(30)

    # 4. 專屬手機三鏡 / 五頁簡報轉影片圖解
    visual_widget = card.get("visual_widget")
    if visual_widget == "phone_3shots":
        pw_box = CW - sx(MX * 2)
        ph_box = sx(360)
        vl, pad = make_vector_box(pw_box, ph_box, radius=24, fill=WHITE, outline=ORANGE_3B, width=4)
        vd = ImageDraw.Draw(vl)
        draw_rich(vd, (pad + sx(30), pad + sx(22)), "📱 30 秒直式短影音・三鏡結構圖解", fbd(30), 28, ORANGE_3B)
        t_w = cue(card.get("widget_cue"), 0.25)
        add_layer(vl, sx(MX) - pad, y - pad, t_w, dur=0.24, anim="slide_up")
        shot_w = (pw_box - sx(148)) // 3
        shot_h = sx(235)
        shots_info = [
            ("第 1 鏡", "🎬", "角色登場", ORANGE_3B, ORANGE_BG),
            ("第 2 鏡", "⚠️", "安全重點", BLUE_3B, BLUE_BG),
            ("第 3 鏡", "✅", "行動口號", GREEN_3B, GREEN_BG),
        ]
        for ki, (st_t, st_e, st_b, s_fg, s_bg) in enumerate(shots_info):
            sx0 = sx(MX) + sx(32) + ki * (shot_w + sx(42))
            sy0 = y + sx(84)
            sl_c, spad = make_vector_box(shot_w, shot_h, radius=20, fill=s_bg, outline=s_fg, width=3)
            scd = ImageDraw.Draw(sl_c)
            scd.rounded_rectangle((spad, spad, spad + shot_w, spad + sx(46)), sx(18), fill=s_fg)
            scd.rectangle((spad, spad + sx(26), spad + shot_w, spad + sx(46)), fill=s_fg)
            tw1 = rich_length(scd, st_t, fbd(24), 22)
            draw_rich(scd, (spad + (shot_w - tw1) / 2, spad + sx(10)), st_t, fbd(24), 22, WHITE)
            draw_rich(scd, (spad + shot_w // 2 - sx(26), spad + sx(72)), st_e, fbd(48), 52, s_fg)
            tw2 = rich_length(scd, st_b, fbd(27), 25)
            draw_rich(scd, (spad + (shot_w - tw2) / 2, spad + sx(156)), st_b, fbd(27), 25, INK)
            add_layer(sl_c, sx0 - spad, sy0 - spad, t_w + 0.14 + ki * 0.22, dur=0.24, anim="pop")
            if ki < 2:
                ar = Image.new("RGBA", (sx(44), sx(44)), (0, 0, 0, 0))
                draw_arrow(ImageDraw.Draw(ar), (sx(4), sx(22)), (sx(38), sx(22)), ORANGE_3B, width=4, head=12)
                add_layer(ar, sx0 + shot_w - sx(2), sy0 + shot_h // 2 - sx(22), t_w + 0.22 + ki * 0.22, dur=0.18, anim="wipe_x")
        y += ph_box + sx(30)

    elif visual_widget == "deck_5pages":
        pw_box = CW - sx(MX * 2)
        ph_box = sx(360)
        vl, pad = make_vector_box(pw_box, ph_box, radius=24, fill=WHITE, outline=BLUE_3B, width=4)
        vd = ImageDraw.Draw(vl)
        draw_rich(vd, (pad + sx(30), pad + sx(22)), "📽️ 5 頁簡報＋備忘稿旁白 ➔ 轉成有聲影片", fbd(30), 28, BLUE_3B)
        t_w = cue(card.get("widget_cue"), 0.25)
        add_layer(vl, sx(MX) - pad, y - pad, t_w, dur=0.24, anim="slide_up")
        card_w, card_h = sx(200), sx(228)
        pages = [("P1", "封面", BLUE_3B), ("P2", "背景", CYAN_3B), ("P3", "圖表", ORANGE_3B), ("P4", "方案", PURPLE_3B), ("P5", "結語", GREEN_3B)]
        start_x = sx(MX) + sx(46)
        step_x = sx(158)
        for pi, (pnum, plbl, pcol) in enumerate(pages):
            px0 = start_x + pi * step_x
            py0 = y + sx(92) + (pi % 2) * sx(10)
            pl, ppad = make_vector_box(card_w, card_h, radius=18, fill=WHITE, outline=pcol, width=4)
            pd = ImageDraw.Draw(pl)
            pd.rounded_rectangle((ppad, ppad, ppad + card_w, ppad + sx(60)), sx(16), fill=pcol)
            pd.rectangle((ppad, ppad + sx(36), ppad + card_w, ppad + sx(60)), fill=pcol)
            draw_rich(pd, (ppad + sx(22), ppad + sx(13)), pnum, fbd(28), 26, WHITE)
            draw_rich(pd, (ppad + sx(24), ppad + sx(88)), plbl, fbd(32), 30, INK)
            pd.rounded_rectangle((ppad + sx(22), ppad + sx(148), ppad + card_w - sx(22), ppad + sx(194)), sx(10), fill=BLUE_BG)
            draw_rich(pd, (ppad + sx(32), ppad + sx(156)), "🎙️ 備忘稿", fbd(21), 20, BLUE_3B)
            add_layer(pl, px0 - ppad, py0 - ppad, t_w + 0.10 + pi * 0.16, dur=0.24, anim="slide_left")
        y += ph_box + sx(30)

    # 5. 橫向 4 步向量流程圖（節點＋箭頭連接）
    steps_flow = card.get("steps_flow", [])
    if steps_flow:
        st_gap = sx(32)
        st_w = (CW - sx(MX * 2) - st_gap * (len(steps_flow) - 1)) // len(steps_flow)
        st_h = sx(170)
        t_st = cue(card.get("steps_cue"), 1.2)
        for fi, sf in enumerate(steps_flow):
            fx = sx(MX) + fi * (st_w + st_gap)
            c_fg, c_bg = PALETTE.get(sf.get("color", accent_name), (accent, accent_bg))
            fl, fpad = make_vector_box(st_w, st_h, radius=18, fill=WHITE, outline=c_fg, width=3)
            fd = ImageDraw.Draw(fl)
            fd.rounded_rectangle((fpad, fpad, fpad + st_w, fpad + sx(48)), sx(16), fill=c_bg)
            fd.rectangle((fpad, fpad + sx(28), fpad + st_w, fpad + sx(48)), fill=c_bg)
            n_txt = sf.get("step", f"Step {fi+1}")
            nw = rich_length(fd, n_txt, fbd(23), 22)
            draw_rich(fd, (fpad + (st_w - nw) / 2, fpad + sx(10)), n_txt, fbd(23), 22, c_fg)
            draw_rich(fd, (fpad + st_w // 2 - sx(22), fpad + sx(64)), sf.get("emoji", ""), fbd(36), 38, c_fg)
            bt = sf.get("label", "")
            bw = rich_length(fd, bt, fbd(25), 24)
            draw_rich(fd, (fpad + (st_w - bw) / 2, fpad + sx(118)), bt, fbd(25), 24, INK)
            add_layer(fl, fx - fpad, y - fpad, t_st + fi * 0.22, dur=0.24, anim="pop")
            if fi < len(steps_flow) - 1:
                ar = Image.new("RGBA", (sx(34), sx(34)), (0, 0, 0, 0))
                draw_arrow(ImageDraw.Draw(ar), (sx(2), sx(17)), (sx(30), sx(17)), c_fg, width=4, head=11)
                add_layer(ar, fx + st_w - sx(1), y + st_h // 2 - sx(17), t_st + 0.12 + fi * 0.22, dur=0.16, anim="wipe_x")
        y += st_h + sx(30)

    # 6. Items（向量外框方塊）
    for ii, item in enumerate(card.get("items", [])):
        il, pad, box_h = build_item_box(item)
        anim = item.get("anim", "slide_left" if ii % 2 == 0 else "slide_right")
        t_it = cue(item.get("cue"), 0.5 + ii * 0.8)
        add_layer(il, sx(MX) - pad, y - pad, t_it, dur=0.28, anim=anim)
        y += box_h + sx(24)

    # 7. Timeline 向量進度條
    timeline = card.get("timeline")
    if timeline:
        segs = timeline.get("segments", [])
        th = sx(205)
        tl_box, pad = make_vector_box(CW - sx(MX * 2), th, radius=22, fill=WHITE, outline=BLUE_3B, width=4)
        td = ImageDraw.Draw(tl_box)
        draw_rich(td, (pad + sx(30), pad + sx(22)), timeline.get("title", ""), fbd(30), 28, INK)
        t_tl = cue(timeline.get("cue"), beat_dur * 0.50)
        add_layer(tl_box, sx(MX) - pad, y - pad, t_tl, dur=0.26, anim="slide_up")

        bar_w = CW - sx(MX * 2 + 68)
        bar_h = sx(56)
        bar_img = Image.new("RGBA", (bar_w, sx(115)), (0, 0, 0, 0))
        bd2 = ImageDraw.Draw(bar_img)
        cur_x = 0
        for si, seg in enumerate(segs):
            seg_w = int(round(bar_w * seg.get("pct", 50) / 100.0))
            if si == len(segs) - 1:
                seg_w = bar_w - cur_x
            c_fg, _ = PALETTE.get(seg.get("color", "blue"), (BLUE_3B, BLUE_BG))
            bd2.rounded_rectangle((cur_x + sx(3), 0, cur_x + seg_w - sx(3), bar_h), sx(12), fill=c_fg)
            stxt = seg.get("label", "")
            stw = rich_length(bd2, stxt, fbd(25), 24)
            draw_rich(bd2, (cur_x + (seg_w - stw) / 2, sx(13)), stxt, fbd(25), 24, WHITE)
            sub = seg.get("sub", "")
            if sub:
                subw = rich_length(bd2, sub, frg(23), 22)
                draw_rich(bd2, (cur_x + (seg_w - subw) / 2, bar_h + sx(14)), sub, frg(23), 22, MUTED)
            cur_x += seg_w
        add_layer(bar_img, sx(98), y + sx(82), t_tl + 0.14, dur=0.55, anim="wipe_x")
        y += th + sx(28)

    # 8. Milestones 向量倒數圖（含箭頭連接）
    milestones = card.get("milestones", [])
    if milestones:
        mn = len(milestones)
        mgap = sx(36)
        mw = (CW - sx(MX * 2) - mgap * (mn - 1)) // mn
        mh = sx(250)
        t_ms = cue(card.get("milestones_cue"), beat_dur * 0.55)
        for mi, ms in enumerate(milestones):
            mx = sx(MX) + mi * (mw + mgap)
            c_fg, c_bg = PALETTE.get(ms.get("color", "blue"), (BLUE_3B, BLUE_BG))
            ml, pad = make_vector_box(mw, mh, radius=20, fill=WHITE, outline=c_fg, width=4)
            md = ImageDraw.Draw(ml)
            md.rounded_rectangle((pad, pad, pad + mw, pad + sx(54)), sx(18), fill=c_bg)
            md.rectangle((pad, pad + sx(34), pad + mw, pad + sx(54)), fill=c_bg)
            when = ms.get("when", "")
            ww = rich_length(md, when, fbd(25), 24)
            draw_rich(md, (pad + (mw - ww) / 2, pad + sx(12)), when, fbd(25), 24, c_fg)
            emo = ms.get("emoji", "")
            if emo:
                draw_rich(md, (pad + mw // 2 - sx(24), pad + sx(72)), emo, fbd(42), 46, INK)
            whf = fbd(27)
            for li, ln in enumerate(wrap_rich(md, ms.get("what", ""), whf, 25, mw - sx(28))[:2]):
                lw = rich_length(md, ln, whf, 25)
                draw_rich(md, (pad + (mw - lw) / 2, pad + sx(140 + li * 40)), ln, whf, 25, INK)
            add_layer(ml, mx - pad, y - pad, t_ms + mi * 0.22, dur=0.25, anim="pop")
            if mi < mn - 1:
                ar = Image.new("RGBA", (sx(38), sx(38)), (0, 0, 0, 0))
                draw_arrow(ImageDraw.Draw(ar), (sx(2), sx(19)), (sx(34), sx(19)), BLUE_3B, width=4, head=12)
                add_layer(ar, mx + mw - sx(1), y + mh // 2 - sx(19), t_ms + 0.14 + mi * 0.22, dur=0.16, anim="wipe_x")
        y += mh + sx(28)

    # 9. Dual choice 決策分叉圖 (choice_pair)
    choice_pair = card.get("choice_pair", [])
    if choice_pair:
        # 頂端分叉向量線
        fk_h = sx(84)
        fk_img = Image.new("RGBA", (CW, fk_h), (0, 0, 0, 0))
        fkd = ImageDraw.Draw(fk_img)
        cgap = sx(36)
        cw = (CW - sx(MX * 2) - cgap) // 2
        lcx, rcx = sx(MX) + cw // 2, sx(MX) + cw + cgap + cw // 2
        draw_orthogonal_arrow(fkd, [(CW // 2, 0), (CW // 2, sx(30)), (lcx, sx(30)), (lcx, fk_h - sx(6))], ORANGE_3B, width=5, head=15)
        draw_orthogonal_arrow(fkd, [(CW // 2, 0), (CW // 2, sx(30)), (rcx, sx(30)), (rcx, fk_h - sx(6))], BLUE_3B, width=5, head=15)
        add_layer(fk_img, 0, y, 0.10, dur=0.32, anim="wipe_y")
        y += fk_h + sx(8)

        ch = sx(510)
        for ci, cp in enumerate(choice_pair[:2]):
            cx = sx(MX) + ci * (cw + cgap)
            c_fg, c_bg = PALETTE.get(cp.get("color", "orange"), (ORANGE_3B, ORANGE_BG))
            cl, pad = make_vector_box(cw, ch, radius=24, fill=WHITE, outline=c_fg, width=4)
            cd = ImageDraw.Draw(cl)
            cd.rounded_rectangle((pad, pad, pad + cw, pad + sx(146)), sx(22), fill=c_bg)
            cd.rectangle((pad, pad + sx(108), pad + cw, pad + sx(146)), fill=c_bg)
            draw_rich(cd, (pad + cw // 2 - sx(32), pad + sx(18)), cp.get("emoji", ""), fbd(50), 54, c_fg)
            tt = cp.get("title", "")
            tw = rich_length(cd, tt, fbd(35), 33)
            draw_rich(cd, (pad + (cw - tw) / 2, pad + sx(88)), tt, fbd(35), 33, c_fg)
            cy = pad + sx(178)
            for line in cp.get("lines", []):
                lw = rich_length(cd, line, fbd(29), 28)
                draw_rich(cd, (pad + (cw - lw) / 2, cy), line, fbd(29), 28, INK)
                cy += sx(52)
            sub_b = cp.get("badge", "")
            if sub_b:
                bw = rich_length(cd, sub_b, fbd(25), 24) + sx(36)
                draw_pill(cd, pad + (cw - bw) / 2, pad + ch - sx(86), sub_b, fill=c_bg, text_fill=c_fg, sz=25, px=18, py=8, outline=c_fg, width=2)
            t_cp = cue(cp.get("cue"), 0.25 + ci * 0.45)
            add_layer(cl, cx - pad, y - pad, t_cp, dur=0.32, anim="slide_right" if ci == 0 else "slide_left")

        vs_r = sx(44)
        vs_img = Image.new("RGBA", (vs_r * 2 + sx(8), vs_r * 2 + sx(8)), (0, 0, 0, 0))
        vsd = ImageDraw.Draw(vs_img)
        vsd.ellipse((sx(4), sx(4), vs_r * 2 + sx(4), vs_r * 2 + sx(4)), fill=WHITE, outline=GOLD_3B, width=sx(5))
        vtw = vsd.textlength("或", font=fbd(34))
        vsd.text((vs_r + sx(4) - vtw / 2, vs_r - sx(19)), "或", fill=GOLD_3B, font=fbd(34))
        add_layer(vs_img, CW // 2 - vs_r - sx(4), y + sx(210), cue(card.get("vs_cue"), 0.75), dur=0.25, anim="pop")
        y += ch + sx(32)

    # 10. Highlight / CTA
    hl = card.get("highlight")
    if hl:
        hll, pad, box_h = build_highlight_box(hl)
        hy = min(y, footer_y - box_h - sx(24))
        hl_cue = hl.get("cue") if isinstance(hl, dict) else None
        hl_anim = hl.get("anim", "pop") if isinstance(hl, dict) else "pop"
        add_layer(hll, sx(MX) - pad, hy - pad, cue(hl_cue, beat_dur * 0.70), dur=0.28, anim=hl_anim)

    # 內容少時整組往下移到畫面中間，不要全擠在上面
    used = max(it["y"] + it["img"].height for it in raw_layers)
    shift = 0 if top_image is not None else max(0, (SAFE_BOTTOM - used) // 2)
    if used > SAFE_BOTTOM:
        print(f"WARN: 第 {idx} 鏡內容超出手機安全區（{used} > {SAFE_BOTTOM}），請減少內容或拆成兩鏡。")
    for it in raw_layers:
        it["y"] += shift

    bg_1080 = bg_rgb.resize((W, H), Image.LANCZOS)
    return AnimatedScene(bg_1080, raw_layers)


def scaled(fn, k, *args):
    """用 k 倍字級畫方框（長片畫面大，字要跟著放大）。"""
    global SS
    old, SS = SS, SS * k
    try:
        return fn(*args)
    finally:
        SS = old


def build_long_card(card, idx, total, footer, narration, say_map, char_times, beat_dur):
    """長片橫式字卡：標題在上，中間放 stats（橫排數字）或 items（條列，超過 3 項分兩欄），重點句在下。"""
    ph = sx(PH)
    bg = make_3b1b_white_bg().crop((0, 0, CW, ph))
    accent, accent_bg = PALETTE.get(card.get("accent", "blue"), PALETTE["blue"])
    layers = []

    def add(im, x, y, t0, anim="slide_up"):
        layers.append({"img": downscale_layer(im), "x": ds(x), "y": ds(y), "t0": max(0.0, t0), "dur": 0.28, "anim": anim})

    def cue(key, default_t):
        return resolve_cue_time(key, narration, say_map, char_times, beat_dur) if key else default_t

    m = sx(110)
    inner = CW - m * 2
    bd = ImageDraw.Draw(bg)
    page = f"{idx} / {total}"
    bd.text((CW - m - bd.textlength(page, font=fbd(24)), sx(58)), page, fill=MUTED, font=fbd(24))
    if footer:
        draw_rich(bd, (m, ph - sx(48)), footer, frg(22), 21, MUTED)

    hdr = Image.new("RGBA", (CW, sx(420)), (0, 0, 0, 0))
    d = ImageDraw.Draw(hdr)
    body = card.get("stats") or card.get("items")
    y = sx(52) if body else sx(230)  # 只有標題時往中間放
    if not body:
        hdr = Image.new("RGBA", (CW, sx(620)), (0, 0, 0, 0))
        d = ImageDraw.Draw(hdr)
    if card.get("tag"):
        draw_pill(d, m, y, card["tag"], fill=accent_bg, text_fill=accent, sz=28, outline=accent, width=3)
        y += sx(72)
    size = 66 if body else 96
    for ln in wrap_rich(d, card.get("title", ""), fbd(size), size, inner)[:2]:
        draw_rich(d, (m, y), ln, fbd(size), size, INK)
        y += sx(size * 1.4)
    add(hdr, 0, 0, 0.0)
    ul = Image.new("RGBA", (inner, sx(8)), accent + (255,))
    add(ul, m, y + sx(4), 0.12, "wipe_x")
    y += sx(34)
    if card.get("subtitle"):
        sub = Image.new("RGBA", (CW, sx(70)), (0, 0, 0, 0))
        draw_rich(ImageDraw.Draw(sub), (m, 0), card["subtitle"], frg(36), 34, MUTED)
        add(sub, 0, y, 0.2)
        y += sx(66)

    hl = card.get("highlight")
    bottom = ph - sx(64)
    if hl:
        box, pad, bh = scaled(build_highlight_box, 1.35, hl, inner)
        bottom = bottom - bh if body else y + sx(30)
        add(box, m - pad, bottom - pad, cue(hl.get("cue") if isinstance(hl, dict) else None, beat_dur * 0.7), "pop")
        bottom -= sx(24)

    if card.get("stats"):
        st = card["stats"]
        gap = sx(32)
        bw, bh = (inner - gap * (len(st) - 1)) // len(st), sx(270)
        by = y + max(0, (bottom - y - bh) // 2)
        for i, it in enumerate(st):
            fg, _ = PALETTE.get(it.get("color", "blue"), PALETTE["blue"])
            im, pad = make_vector_box(bw, bh, outline=fg)
            bdw = ImageDraw.Draw(im)
            for text, f, fs, ty, col in ((it.get("num", ""), fbd(80), 76, 44, fg), (it.get("label", ""), fbd(34), 32, 180, MUTED)):
                tw = rich_length(bdw, text, f, fs)
                draw_rich(bdw, (pad + (bw - tw) / 2, pad + sx(ty)), text, f, fs, col)
            add(im, m + i * (bw + gap) - pad, by - pad, cue(it.get("cue"), 0.3 + i * beat_dur * 0.6 / len(st)), "pop")
    elif card.get("items"):
        its = card["items"]
        cols = 2 if len(its) > 3 else 1
        gap = sx(20)
        bw = (inner - gap * (cols - 1)) // cols
        boxes = [scaled(build_item_box, 1.15, it, bw) for it in its]
        rows = [boxes[i:i + cols] for i in range(0, len(boxes), cols)]
        need = sum(max(b[2] for b in r) for r in rows) + gap * (len(rows) - 1)
        if need > bottom - y:
            print(f"WARN: 第 {idx} 鏡字卡內容放不下，請減少條列或拆成兩個鏡頭。")
        iy = y + max(0, (bottom - y - need) // 2)
        n = 0
        for row in rows:
            for c, (im, pad, _) in enumerate(row):
                add(im, m + c * (bw + gap) - pad, iy - pad, cue(its[n].get("cue"), 0.3 + n * beat_dur * 0.7 / len(its)))
                n += 1
            iy += max(b[2] for b in row) + gap
    return AnimatedScene(with_bar(bg.resize((W, PH), Image.LANCZOS)), layers)


def with_bar(im):
    """把 W x PH 的畫面放進完整影格；有字幕條時底部補深藍。"""
    if not BAR_H:
        return im
    out = Image.new("RGB", (W, H), NAVY)
    out.paste(im, (0, 0))
    return out


def picture_frame(src, sc):
    """圖片鏡頭。fit=cover 裁切填滿；fit=contain 不裁切（截圖用）。box=[x,y,寬,高]（0～1，相對原圖）畫橘框。"""
    box = sc.get("box")
    if sc.get("fit", "cover") == "contain":
        out = Image.new("RGB", (W, PH), (226, 232, 240))
        k = min((W - 120) / src.width, (PH - 120) / src.height)
        nw, nh = round(src.width * k), round(src.height * k)
        x0, y0 = (W - nw) // 2, (PH - nh) // 2
        sh = Image.new("L", (W, PH), 0)
        ImageDraw.Draw(sh).rectangle((x0 + 8, y0 + 10, x0 + nw + 8, y0 + nh + 10), fill=90)
        out.paste(NAVY_DEEP, (0, 0), sh.filter(ImageFilter.GaussianBlur(12)))
        out.paste(src.resize((nw, nh), Image.LANCZOS), (x0, y0))
        if box:
            bx, by, bw, bh = box
            ImageDraw.Draw(out).rounded_rectangle(
                (x0 + bx * nw - 6, y0 + by * nh - 6, x0 + (bx + bw) * nw + 6, y0 + (by + bh) * nh + 6), 12, outline=(226, 97, 29), width=7)
        return with_bar(out)
    if sc.get("fit") == "safe":
        # 圖上的字或人太靠邊時用：整張縮到 78%，四周用同一張圖模糊補滿
        out = ImageOps.fit(src, (W, PH), Image.BILINEAR).filter(ImageFilter.GaussianBlur(40))
        small = ImageOps.contain(src, (round(W * 0.78), round(PH * 0.78)), Image.LANCZOS)
        y0 = SAFE_TOP if W < H else (PH - small.height) // 2
        out.paste(small, ((W - small.width) // 2, y0))
        return with_bar(out)
    if box:
        raise ValueError(f"鏡頭 {sc['id']}：box 橘框要搭配 \"fit\": \"contain\"")
    # focus：裁切時要保留的位置，[0,0] 左上、[0.5,0.5] 置中、[1,1] 右下
    return with_bar(ImageOps.fit(src, (W, PH), Image.LANCZOS, centering=tuple(sc.get("focus", [0.5, 0.5]))))


def title_layer(text):
    """圖片鏡頭上方的大標：深藍字白邊、黃色底線，放在安全區內。"""
    im = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    maxw = sx(W - MX * 2 - 30)
    size = next((z for z in (92, 84, 76, 68) if all(rich_length(d, t, fbd(z), z) <= maxw for t in text.split("\n"))), 60)
    lines = wrap_rich(d, text, fbd(size), size, maxw)
    if len(lines) > 2:
        print(f"WARN: 標題「{text}」太長，只顯示前兩行。")
    y = sx(SAFE_TOP + 70 if W < H else 60)
    for t in lines[:2]:
        tw = d.textlength(t, font=fbd(size))
        x = (CW - tw) / 2
        d.rounded_rectangle((x - sx(14), y + sx(size * 0.8), x + tw + sx(14), y + sx(size * 1.22)), sx(8), fill=(255, 224, 60, 255))
        d.text((x, y), t, font=fbd(size), fill=NAVY, stroke_width=sx(7), stroke_fill=WHITE)
        y += sx(size * 1.38)
    return im.resize((W, H), Image.LANCZOS)


def host_layer(src, side):
    """角落主持人（去背 PNG），固定在畫面底部。"""
    if side not in ("left", "right"):
        raise ValueError(f"host 的 side 只能填 left 或 right，現在是：{side}")
    if src.getchannel("A").getextrema()[0] > 0:
        print("WARN: 主持人圖片沒有去背，會看到方形底色。請改用透明背景的 PNG。")
    h = 360 if W < H else 300
    small = ImageOps.contain(src, (round(W * 0.4), h), Image.LANCZOS)
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    x = (MX if W < H else 60) if side == "left" else W - small.width - (MX if W < H else 60)
    im.paste(small, (x, PH - small.height - (110 if W < H else 0)))
    return im


CAMERAS = ("still", "push_in", "pull_out", "pan_left", "pan_right", "pan_up", "pan_down")


class CameraScene:
    """圖片運鏡：整鏡只往一個方向慢慢走，到位停住。用小數座標取樣，畫面不會一格一格跳。"""

    def __init__(self, src, sc, dur):
        self.mode, self.dur = sc["camera"], max(dur * 0.9, 0.1)
        fx, fy = sc.get("focus", [0.5, 0.5])
        z = 1.12
        k = max(W / src.width, PH / src.height) * z
        self.im = src.resize((math.ceil(src.width * k), math.ceil(src.height * k)), Image.LANCZOS)
        ex, ey = self.im.width - W, self.im.height - PH
        self.full = ((self.im.width - W * z) * fx, (self.im.height - PH * z) * fy, z)
        self.near = (self.full[0] + W * (z - 1) * fx, self.full[1] + PH * (z - 1) * fy, 1.0)
        tx, ty = min(ex, W * 0.35), min(ey, PH * 0.2)  # 平移距離上限，避免太快
        x0, y0 = (ex - tx) * fx, (ey - ty) * fy
        left, right = (x0, ey * fy, 1.0), (x0 + tx, ey * fy, 1.0)
        up, down = (ex * fx, y0, 1.0), (ex * fx, y0 + ty, 1.0)
        self.path = {"push_in": (self.full, self.near), "pull_out": (self.near, self.full),
                     "pan_right": (left, right), "pan_left": (right, left),
                     "pan_down": (up, down), "pan_up": (down, up)}[self.mode]
        self.end = None

    def render_at(self, t):
        u = min(max(t / self.dur, 0.0), 1.0)
        if u >= 1.0 and self.end is not None:
            return self.end
        u = u * u * (3 - 2 * u)
        x, y, z = (a + (b - a) * u for a, b in zip(*self.path))
        out = with_bar(self.im.transform((W, PH), Image.AFFINE, (z, 0, x, 0, z, y), Image.BICUBIC))
        if u >= 1.0:
            self.end = out
        return out


class VideoScene:
    """影片片段鏡頭：裁切填滿、只取畫面不取原聲；片段比旁白短就停在最後一格。"""

    def __init__(self, path):
        self.size = W * PH * 3
        self.n = -1
        self.frame = None
        self.proc = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-i", str(path), "-an",
             "-vf", f"fps={FPS},scale={W}:{PH}:force_original_aspect_ratio=increase,crop={W}:{PH}",
             "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)

    def render_at(self, t):
        while self.n < int(t * FPS + 0.5):
            self.n += 1
            buf = self.proc.stdout.read(self.size) if self.proc else b""
            if len(buf) < self.size:
                self.close()
                break
            self.frame = with_bar(Image.frombytes("RGB", (W, PH), buf))
        if self.frame is None:
            raise RuntimeError("影片片段讀不到畫面，請確認檔案可以播放。")
        return self.frame

    def close(self):
        if self.proc:
            self.proc.stdout.close()
            self.proc.wait()
            self.proc = None


TRANSITIONS = ("cut", "fade", "slide_left", "slide_right", "slide_up", "slide_down", "zoom")


def transition_frame(prev_im, next_im, mode, u):
    s = u * u * (3.0 - 2.0 * u)
    if mode.startswith("slide_"):
        # 像鏡頭在一張大畫布上移動：舊畫面滑出去，新畫面從旁邊接上
        ux, uy = {"left": (1, 0), "right": (-1, 0), "up": (0, 1), "down": (0, -1)}[mode[6:]]
        dx, dy = int(round(s * W)) * ux, int(round(s * H)) * uy
        out = Image.new("RGB", (W, H))
        out.paste(prev_im, (-dx, -dy))
        out.paste(next_im, (W * ux - dx, H * uy - dy))
        return out
    if mode == "zoom":
        # 往前推進、穿到下一個畫面
        z = 1.0 / (1.0 + 0.35 * s)
        big = prev_im.transform((W, H), Image.AFFINE, (z, 0, W * (1 - z) / 2, 0, z, H * (1 - z) / 2), Image.BILINEAR)
        return Image.blend(big, next_im, s)
    return Image.blend(prev_im, next_im, s)


def split_sentences(text):
    parts = [p.strip() for p in re.split(r"(?<=[。；？！!?])", text) if p.strip()]
    out = []
    for p in parts:
        if out and out[-1].endswith("："):
            out[-1] += p
        else:
            out.append(p)
    return out


def apply_say(text, say_map):
    for k, v in say_map.items():
        text = text.replace(k, v)
    return text


def ffprobe_dur(path):
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(json.loads(r.stdout)["format"]["duration"])


def fmt_ts(t):
    h, m = int(t // 3600), int(t % 3600 // 60)
    s = t % 60
    ms = int(round((s - int(s)) * 1000))
    if ms == 1000:
        s += 1
        ms = 0
    return f"{h:02d}:{m:02d}:{int(s):02d},{ms:03d}"


async def synth_retry(text, out_mp3, voice, rate):
    if edge_tts is None:
        raise RuntimeError("尚未安裝 edge-tts，請先執行：pip install edge-tts")
    delays = [5, 15, 30]
    for i in range(len(delays) + 1):
        try:
            await edge_tts.Communicate(text, voice, rate=rate).save(str(out_mp3))
            if out_mp3.exists() and out_mp3.stat().st_size > 100:
                return
        except Exception as exc:
            if i == len(delays):
                raise RuntimeError(f"edge-tts 語音合成失敗：{exc}") from exc
        await asyncio.sleep(delays[i])


def trim_silence(src_mp3, dst_wav):
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error", "-i", str(src_mp3),
            "-af", "silenceremove=start_periods=1:start_threshold=-45dB:detection=peak,"
                   "areverse,silenceremove=start_periods=1:start_threshold=-45dB:detection=peak,areverse,"
                   "adelay=40|40,apad=pad_dur=0.05",
            "-ar", "48000", "-ac", "2", str(dst_wav),
        ],
        check=True,
    )


def chunk_caption(text, limit=16):
    """長句依逗號、頓號切成幾段字幕；單段仍過長時由換行處理。"""
    parts = [p for p in re.split(r"(?<=[，、：])", text) if p]
    out = []
    for p in parts:
        if out and len(out[-1]) + len(p) <= limit:
            out[-1] += p
        else:
            out.append(p)
    return [p.rstrip("，、：") for p in out]


def draw_caption(frame, text, note="", overlay=None, cache={}):
    """長片字幕條：底部置中。Shorts：字幕放在手機介面不會蓋到的範圍（x 143～872、y 1440 以上）。"""
    key = (text, note, W, BAR_H, id(overlay))
    if key not in cache:
        im = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        if text:
            if BAR_H:
                left, right, sizes = 80, W - 80, (46,)
            elif W > H:
                left, right, sizes = 160, W - 160, (50,)
            else:
                left, right, sizes = 143, 872, (54, 50, 46, 42)
            maxw = sx(right - left - 48)
            # 先縮字擠成一行，還是太長才換行，避免把詞切斷
            fs = next((z for z in sizes if rich_length(d, text, fbd(z), z) <= maxw), sizes[0])
            lines = wrap_rich(d, text, fbd(fs), fs, maxw)
            lh = sx(60 if BAR_H else fs + 20)
            bh = lh * len(lines)
            cx = sx(left + right) / 2
            if BAR_H:
                y0 = sx(PH) + (sx(BAR_H) - bh) / 2
            else:
                y0 = sx(1400 if W < H else H - 70) - bh
                bw = max(rich_length(d, ln, fbd(fs), fs) for ln in lines)
                d.rounded_rectangle([cx - bw / 2 - sx(24), y0 - sx(14), cx + bw / 2 + sx(24), y0 + bh + sx(14)], sx(20), fill=(15, 23, 42, 205))
            for i, ln in enumerate(lines):
                lw = rich_length(d, ln, fbd(fs), fs)
                draw_rich(d, (cx - lw / 2, y0 + i * lh), ln, fbd(fs), fs, WHITE)
        if note:
            nx, ny = (48, 192) if W < H else (40, 36)
            nw = d.textlength(note, font=frg(30))
            d.rounded_rectangle([sx(nx), sx(ny), sx(nx + 32) + nw, sx(ny + 54)], sx(12), fill=(15, 23, 42, 165))
            d.text((sx(nx + 16), sx(ny + 7)), note, font=frg(30), fill=WHITE)
        im = im.resize((W, H), Image.LANCZOS)
        cache[key] = Image.alpha_composite(overlay, im) if overlay else im
    ov = cache[key]
    out = frame.copy()
    out.paste(ov, (0, 0), ov)
    return out


def make_contact_sheet(images, out_path):
    cols = min(3, len(images))
    rows = math.ceil(len(images) / cols)
    thumb_w, thumb_h = (360, 640) if W < H else (640, 360)
    pad = 20
    sheet = Image.new("RGB", (cols * thumb_w + (cols + 1) * pad, rows * thumb_h + (rows + 1) * pad), (226, 232, 240))
    for i, img in enumerate(images):
        r, c = divmod(i, cols)
        th = img.resize((thumb_w, thumb_h), Image.LANCZOS)
        sheet.paste(th, (pad + c * (thumb_w + pad), pad + r * (thumb_h + pad)))
    sheet.save(out_path, quality=92)


def mark_unsafe(frame):
    """檢查圖專用：紅色區域會被手機介面蓋住或裁掉，不能放重要的字和人臉。成品不會有。"""
    ov = Image.new("RGBA", (W, H), (220, 30, 30, 70))
    d = ImageDraw.Draw(ov)
    d.rectangle((MX, SAFE_TOP, W - MX, SAFE_BOTTOM), fill=(0, 0, 0, 0), outline=(220, 30, 30, 255), width=5)
    return Image.alpha_composite(frame.convert("RGBA"), ov).convert("RGB")


async def build(cfg_path, silent=False, stills=False):
    cfg_path = cfg_path.resolve()
    root = cfg_path.parent
    cfg = json.loads(cfg_path.read_text(encoding="utf-8-sig"))
    fmt = cfg.get("format", "short")
    caption = cfg.get("caption", "bar" if fmt == "long" else "burn")
    set_format(fmt, caption)
    align = cfg.get("align", False)  # True：用 faster-whisper 對準字卡出現時間，較慢

    def asset(rel, si, kind):
        p = root / rel  # 絕對路徑會直接取代 root
        if not p.exists():
            raise FileNotFoundError(f"找不到第 {si} 鏡的{kind}：{p}")
        return p

    out_dir = root / cfg.get("output_dir", "成品")
    cards_dir = root / cfg.get("cards_dir", "素材/圖")
    work_dir = Path(os.environ.get("TEMP", ".")) / f"vsm5_{hashlib.md5(str(root).encode()).hexdigest()[:8]}"
    out_dir.mkdir(parents=True, exist_ok=True)
    cards_dir.mkdir(parents=True, exist_ok=True)
    work_dir.mkdir(parents=True, exist_ok=True)

    voice = cfg.get("voice", "zh-TW-HsiaoChenNeural")
    rate = cfg.get("rate", "+5%")
    say_map = cfg.get("say_map", {})
    max_sec = float(cfg.get("max_seconds", 0))
    gap_sec = float(cfg.get("sentence_gap", 0.35))
    tail_sec = float(cfg.get("tail_gap", 0.70))
    trans_sec = float(cfg.get("transition_seconds", 0.45))
    out_name = cfg.get("output_name", "output")
    default_footer = cfg.get("footer", "")
    scenes = cfg["scenes"]

    scene_assets = []
    sent_wavs = []
    srt = []
    t = 0.0
    total_sents = sum(len(split_sentences(sc["narration"])) for sc in scenes)
    sent_idx = 0

    for si, sc in enumerate(scenes, start=1):
        sc_start = t
        sc_char_times = []
        sents = split_sentences(sc["narration"])
        if sc.get("video_sound") and (not sc.get("video") or sc.get("audio")):
            raise ValueError(f"第 {si} 鏡：video_sound 要搭配 video，而且不能同時填 audio")
        if sc.get("audio") or sc.get("video_sound"):
            # 整鏡一個錄音檔：各句時間依字數分配
            extra = tail_sec if si == len(scenes) else gap_sec
            wav = work_dir / f"rec_{si:03d}.wav"
            if sc.get("video_sound"):  # 用片段原本的聲音，不修頭尾，嘴型才對得上
                clip = asset(sc["video"], si, "影片片段")
                r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(clip), "-map", "0:a:0",
                                    "-ar", "48000", "-ac", "2", str(wav)], capture_output=True)
                if r.returncode:
                    raise ValueError(f"第 {si} 鏡的影片片段沒有聲音，請拿掉 video_sound，另外配旁白")
            else:
                trim_silence(asset(sc["audio"], si, "錄音"), wav)
            voice_d = ffprobe_dur(wav)
            wav_path = work_dir / f"rseg_{si:03d}.wav"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(wav), "-af", f"apad=pad_dur={extra:.3f}",
                            "-c:a", "pcm_s16le", str(wav_path)], check=True)
            if align and sc.get("card"):
                sc_char_times = whisper_char_times(wav)
            chars = sum(len(x) for x in sents)
            for k, sent in enumerate(sents):
                sent_idx += 1
                cap = sent.rstrip("。；")
                d = voice_d * len(sent) / chars + (extra if k == len(sents) - 1 else 0)
                sent_wavs.append((wav_path if k == 0 else None, cap, t, t + d))
                srt.append(f"{len(srt) + 1}\n{fmt_ts(t)} --> {fmt_ts(max(t + 0.3, t + d - 0.10))}\n{cap}\n")
                t += d
            sents = []
        for sent in sents:
            sent_idx += 1
            cap = sent.rstrip("。；")
            extra = tail_sec if sent_idx == total_sents else gap_sec
            if silent:
                d = max(1.6, len(cap) / 4.6) + extra
                wav_path = work_dir / f"sil_{sent_idx:03d}.wav"
                subprocess.run(
                    ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
                     "-t", f"{d:.3f}", "-c:a", "pcm_s16le", str(wav_path)],
                    check=True,
                )
            else:
                spoken = apply_say(sent, say_map)
                hkey = hashlib.md5((voice + rate + spoken).encode()).hexdigest()[:12]
                mp3 = work_dir / f"a_{hkey}.mp3"
                wav = work_dir / f"w_{hkey}.wav"
                if not mp3.exists() or mp3.stat().st_size <= 100:
                    await synth_retry(spoken, mp3, voice, rate)
                    await asyncio.sleep(0.25)
                if not wav.exists():
                    trim_silence(mp3, wav)
                offset_in_beat = t - sc_start
                for ch, ct in (whisper_char_times(wav) if align and sc.get("card") else []):
                    sc_char_times.append((ch, offset_in_beat + ct))
                d = ffprobe_dur(wav) + extra
                wav_path = work_dir / f"seg_{sent_idx:03d}.wav"
                subprocess.run(
                    ["ffmpeg", "-y", "-v", "error", "-i", str(wav), "-af", f"apad=pad_dur={extra:.3f}",
                     "-t", f"{d:.3f}", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(wav_path)],
                    check=True,
                )
            sent_wavs.append((wav_path, cap, t, t + d))
            srt.append(f"{len(srt) + 1}\n{fmt_ts(t)} --> {fmt_ts(max(t + 0.3, t + d - 0.10))}\n{cap}\n")
            t += d

        beat_dur = t - sc_start
        if sc.get("video"):
            anim_scene = VideoScene(asset(sc["video"], si, "影片片段"))
        elif sc.get("image"):
            src = ImageOps.exif_transpose(Image.open(asset(sc["image"], si, "圖片"))).convert("RGB")
            # 一般圖片預設慢慢推近；截圖（contain）要讓人看字，固定不動
            cam = sc.get("camera", "still" if sc.get("fit") in ("contain", "safe") else "push_in")
            if cam not in CAMERAS:
                raise ValueError(f"第 {si} 鏡的 camera 只能填：{'、'.join(CAMERAS)}")
            if cam != "still" and sc.get("fit") in ("contain", "safe"):
                print(f"WARN: 第 {si} 鏡的 fit 是 contain 或 safe，不做運鏡。")
                cam = "still"
            if cam == "still":
                anim_scene = AnimatedScene(picture_frame(src, sc), [])
            else:
                anim_scene = CameraScene(src, {**sc, "camera": cam}, beat_dur)
        else:
            make_card = build_long_card if fmt == "long" else build_3b1b_scene
            card = {**sc.get("card", {}), "_host": sc.get("host", cfg.get("host"))}
            extra_args = {}
            if card.get("top_image") and fmt == "short":
                extra_args["top_image"] = ImageOps.exif_transpose(Image.open(asset(card["top_image"], si, "人物場景圖"))).convert("RGB")
            elif card.get("top_image") or (card.get("person") and fmt == "long"):
                print(f"WARN: 第 {si} 鏡的 top_image／person 只用在 Shorts，長片請改用 image 鏡頭。")
            anim_scene = make_card(card, si, len(scenes), default_footer, sc["narration"], say_map, sc_char_times, beat_dur, **extra_args)
            anim_scene.render_at(beat_dur).save(cards_dir / f"{sc['id']}.png")

        trans = sc.get("transition", "fade" if fmt == "long" else "slide_left")
        if trans not in TRANSITIONS:
            raise ValueError(f"第 {si} 鏡的 transition 只能填：{'、'.join(TRANSITIONS)}")
        host = sc.get("host", cfg.get("host"))
        if fmt == "long" and sc.get("card") and "host" not in sc:
            host = None  # 長片字卡是滿版，主持人會擋到內容
        overlay = None
        if host:
            host = {"image": host} if isinstance(host, str) else host
            overlay = host_layer(ImageOps.exif_transpose(Image.open(asset(host["image"], si, "主持人圖片"))).convert("RGBA"), host.get("side", "right"))
        if sc.get("title"):
            if sc.get("card"):
                raise ValueError(f"第 {si} 鏡：字卡的標題請寫在 card 裡面")
            tl = title_layer(sc["title"])
            overlay = Image.alpha_composite(overlay, tl) if overlay else tl
        scene_assets.append({
            "overlay": overlay,
            "id": sc["id"],
            "anim": anim_scene,
            "start": sc_start,
            "end": t,
            "trans": trans,
            "is_card": not (sc.get("video") or sc.get("image")),
            "has_picture": bool(sc.get("video") or sc.get("image") or (fmt == "short" and sc.get("card", {}).get("top_image"))),
            "note": sc.get("note", cfg.get("image_note", "")),
        })

    total_dur = t

    aud_lst = work_dir / "aud.txt"
    aud_lst.write_text("".join(f"file '{p.as_posix()}'\n" for p, _, _, _ in sent_wavs if p), encoding="utf-8")
    full_wav = work_dir / "full_audio.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(aud_lst),
         "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", "-ac", "2", str(full_wav)],
        check=True,
    )

    out_mp4 = out_dir / f"{out_name}.mp4"
    ff = subprocess.Popen(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
            "-i", str(full_wav),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19",
            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
            "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
            "-shortest", "-movflags", "+faststart", str(out_mp4),
        ],
        stdin=subprocess.PIPE,
    )

    def render_scene_frame(sc_item, now_t):
        return sc_item["anim"].render_at(max(0.0, now_t - sc_item["start"]))

    # 畫面字幕時間表：一句話太長就切段，依字數分配時間
    limit = 34 if fmt == "long" else 16
    cues = []
    for _, cap, t0, t1 in sent_wavs:
        chunks = chunk_caption(cap, limit)
        n_chars = sum(len(c) for c in chunks)
        voice_end = t1 if silent else t1 - gap_sec
        cur_t = t0
        for k, c in enumerate(chunks):
            nxt = t1 if k == len(chunks) - 1 else cur_t + (voice_end - t0) * len(c) / n_chars
            cues.append((cur_t, nxt, c))
            cur_t = nxt

    n_frames = int(round(total_dur * FPS))
    preview_frames = []
    sample_times = [round(sc["end"] - 0.15, 2) for sc in scene_assets]
    captured = set()
    sent = (None, b"")
    last = (None, None, None)  # 畫面沒變就沿用上一格，長片可省很多時間

    for fno in range(n_frames):
        now_t = fno / FPS
        idx = max(i for i, sc in enumerate(scene_assets) if sc["start"] <= now_t)
        cur = scene_assets[idx]
        frame = render_scene_frame(cur, now_t)
        if idx > 0 and cur["trans"] != "cut" and (now_t - cur["start"]) < trans_sec:
            prev_im = render_scene_frame(scene_assets[idx - 1], now_t)
            prog = (now_t - cur["start"]) / trans_sec
            frame = transition_frame(prev_im, frame, cur["trans"], prog)
        # Shorts 字卡本身就是重點字，不再疊字幕；其餘鏡頭都畫
        show = caption != "srt" and (fmt == "long" or not cur["is_card"])
        cap_now = next((c for a, b, c in cues if a <= now_t < b), "") if show else ""
        note_now = cur["note"] if cur["has_picture"] else ""
        if not (frame is last[0] and (cap_now, note_now, cur["overlay"]) == last[1]):
            out = draw_caption(frame, cap_now, note_now, cur["overlay"]) if (cap_now or note_now or cur["overlay"]) else frame
            last = (frame, (cap_now, note_now, cur["overlay"]), out)
        frame = last[2]

        for si, st in enumerate(sample_times):
            if si not in captured and now_t >= st:
                preview_frames.append(frame.copy())
                captured.add(si)

        if frame is not sent[0]:
            sent = (frame, frame.tobytes())
        ff.stdin.write(sent[1])

    for sc in scene_assets:
        if isinstance(sc["anim"], VideoScene):
            sc["anim"].close()
    ff.stdin.close()
    ret = ff.wait()
    if ret != 0:
        raise RuntimeError(f"ffmpeg 編碼失敗（exit {ret}）")

    out_srt = out_dir / f"{out_name}.srt"
    out_srt.write_text("\n".join(srt), encoding="utf-8-sig")

    if stills and preview_frames:
        if fmt == "short":
            preview_frames = [mark_unsafe(f) for f in preview_frames]
        make_contact_sheet(preview_frames, out_dir / f"{out_name}_抽格檢查.jpg")

    print(f"DONE: {out_mp4} ({total_dur:.2f}s / {len(scenes)} beats / {total_sents} lines)")
    print(f"SRT : {out_srt}")
    if max_sec and total_dur > max_sec:
        print(f"WARN: 總秒數 {total_dur:.2f}s 超過目標上限 {max_sec:.1f}s，建議精簡旁白字數。")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="project.json")
    ap.add_argument("--silent", action="store_true")
    ap.add_argument("--stills", action="store_true")
    args = ap.parse_args()
    asyncio.run(build(Path(args.config), silent=args.silent, stills=args.stills))


if __name__ == "__main__":
    main()
