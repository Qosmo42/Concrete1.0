#!/usr/bin/env python3
"""產生 PWA 圖示（icons/*.png）、6 色活動預設封面圖（img/cover-*.jpg）與 OG 縮圖（img/og-image.png）。
風格：淡雅樸素行事曆意象（米白 #FAF6EE、紙白 #FFFDF9、海軍藍 #2F3343、金 #C49356、主色 #2B5C8A），無任何宗教符號。
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THEMES = {
    'sky':        ('#2B5C8A', '#E6EFF7'),
    'sage':       ('#3A6B5C', '#E7F1ED'),
    'navy':       ('#2F3343', '#ECEDF1'),
    'ochre':      ('#9A6B22', '#F6EEDD'),
    'terracotta': ('#B5563C', '#F6EDE3'),
    'slate':      ('#5E4B7A', '#EFEBF6'),
}

def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def load_font(size, bold=False):
    candidates = [
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc' if bold else '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
        '/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc' if bold else '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    ]
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()

def draw_calendar_icon(size, maskable=False):
    S = 4  # 4x supersampling for crisp anti-aliasing
    W = size * S
    img = Image.new('RGBA', (W, W), hex_rgb('#2B5C8A') + (255,) if maskable else (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    u = W / 512.0

    if not maskable:
        d.rounded_rectangle([0, 0, W - 1, W - 1], radius=112 * u, fill=hex_rgb('#2B5C8A'))
        pad = 0
        scale = 1.0
    else:
        pad = 52 * u
        scale = (512 - 104) / 512.0

    def pt(x, y):
        return (pad + x * scale * u, pad + y * scale * u)

    def box(x1, y1, x2, y2):
        return [pad + x1 * scale * u, pad + y1 * scale * u, pad + x2 * scale * u, pad + y2 * scale * u]

    r = lambda v: v * scale * u

    # Calendar paper body
    d.rounded_rectangle(box(92, 128, 420, 424), radius=r(34), fill=hex_rgb('#FFFDF9'))
    # Top navy header
    d.rounded_rectangle(box(92, 128, 420, 224), radius=r(34), fill=hex_rgb('#2F3343'))
    d.rectangle(box(92, 190, 420, 224), fill=hex_rgb('#2F3343'))

    # Binding rings
    for rx in (160, 324):
        d.rounded_rectangle(box(rx - 4, 88, rx + 32, 164), radius=r(16), fill=hex_rgb('#2B5C8A'))
        d.rounded_rectangle(box(rx, 92, rx + 28, 160), radius=r(14), fill=hex_rgb('#C49356'))

    # Date cells
    cells = [(132, 252), (206, 252), (280, 252), (132, 316), (206, 316)]
    for cx, cy in cells:
        d.rounded_rectangle(box(cx, cy, cx + 54, cy + 44), radius=r(10), fill=hex_rgb('#E8DFD0'))
    # Highlighted event day (gold)
    d.rounded_rectangle(box(280, 316, 334, 360), radius=r(10), fill=hex_rgb('#C49356'))

    # Bottom-right check circle
    cx, cy, rad = 376, 366, 68
    d.ellipse(box(cx - rad - 10, cy - rad - 10, cx + rad + 10, cy + rad + 10), fill=hex_rgb('#2B5C8A'))
    d.ellipse(box(cx - rad, cy - rad, cx + rad, cy + rad), fill=hex_rgb('#2F7D4F'))
    # Checkmark
    p1, p2, p3 = pt(346, 366), pt(368, 388), pt(408, 344)
    w_line = max(2, int(r(18)))
    d.line([p1, p2, p3], fill=hex_rgb('#FFFDF9'), width=w_line, joint='curve')
    for p in (p1, p2, p3):
        rr = w_line / 2
        d.ellipse([p[0] - rr, p[1] - rr, p[0] + rr, p[1] + rr], fill=hex_rgb('#FFFDF9'))

    return img.resize((size, size), Image.LANCZOS)

def draw_cover(theme_key, primary_hex, soft_hex):
    W, H = 1040, 676
    img = Image.new('RGB', (W, H), hex_rgb(soft_hex))
    d = ImageDraw.Draw(img)
    p_rgb = hex_rgb(primary_hex)
    s_rgb = hex_rgb(soft_hex)
    bg_rgb = hex_rgb('#FAF6EE')

    # Soft vertical gradient background
    for y in range(H):
        t = y / H
        col = tuple(int(s_rgb[i] * (1 - t * 0.45) + bg_rgb[i] * (t * 0.45)) for i in range(3))
        d.line([(0, y), (W, y)], fill=col)

    # Bottom decorative band
    d.rectangle([0, H - 150, W, H], fill=tuple(int(p_rgb[i] * 0.18 + bg_rgb[i] * 0.82) for i in range(3)))
    d.rectangle([0, H - 18, W, H], fill=p_rgb)

    # Subtle decorative circles
    accent_soft = tuple(int(p_rgb[i] * 0.12 + 255 * 0.88) for i in range(3))
    d.ellipse([760, -80, 1140, 300], fill=accent_soft)
    d.ellipse([-90, 420, 210, 720], fill=accent_soft)

    # Minimal calendar card illustration on the left
    cx, cy, cw, ch = 96, 118, 390, 396
    # Shadow
    d.rounded_rectangle([cx + 10, cy + 16, cx + cw + 10, cy + ch + 16], radius=34, fill=tuple(int(p_rgb[i] * 0.22 + bg_rgb[i] * 0.78) for i in range(3)))
    # Paper card
    d.rounded_rectangle([cx, cy, cx + cw, cy + ch], radius=34, fill=hex_rgb('#FFFDF9'), outline=hex_rgb('#E8DFD0'), width=3)
    # Header bar
    d.rounded_rectangle([cx, cy, cx + cw, cy + 106], radius=34, fill=p_rgb)
    d.rectangle([cx, cy + 66, cx + cw, cy + 106], fill=p_rgb)
    # Gold rings
    for rx in (cx + 88, cx + cw - 118):
        d.rounded_rectangle([rx, cy - 26, rx + 30, cy + 48], radius=14, fill=hex_rgb('#C49356'))
    # Grid cells
    for row in range(3):
        for col_i in range(4):
            gx = cx + 44 + col_i * 78
            gy = cy + 144 + row * 72
            is_hi = (row == 1 and col_i == 2)
            fill_c = hex_rgb('#C49356') if is_hi else (p_rgb if (row == 0 and col_i == 1) else hex_rgb('#EFE7D9'))
            d.rounded_rectangle([gx, gy, gx + 58, gy + 50], radius=12, fill=fill_c)

    # Right side typography (clean geometric lines + English subtitle so font fallback always looks crisp)
    f_sub = load_font(26, bold=True)
    f_big = load_font(62, bold=True)
    f_tag = load_font(28, bold=False)
    d.text((545, 224), 'EVENT CALENDAR', fill=hex_rgb('#C49356'), font=f_sub)
    d.line([(545, 266), (725, 266)], fill=hex_rgb('#C49356'), width=5)
    # Try Chinese title if CJK font exists; otherwise clean English
    has_cjk = any(os.path.exists(p) for p in ('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', '/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc'))
    if has_cjk:
        d.text((545, 290), '活動行事曆', fill=hex_rgb('#2F3343'), font=f_big)
        d.text((545, 382), '邀約回覆 · 一鍵加入日曆', fill=p_rgb, font=f_tag)
    else:
        d.text((545, 290), 'LINE Calendar', fill=hex_rgb('#2F3343'), font=f_big)
        d.text((545, 382), 'Invite · RSVP · Google Calendar', fill=p_rgb, font=f_tag)

    out_path = os.path.join(ROOT, 'img', f'cover-{theme_key}.jpg')
    img.save(out_path, 'JPEG', quality=86)

def draw_og():
    W, H = 1200, 630
    img = Image.new('RGB', (W, H), hex_rgb('#FAF6EE'))
    d = ImageDraw.Draw(img)
    # Left brand panel
    d.rectangle([0, 0, 620, H], fill=hex_rgb('#2B5C8A'))
    # Icon badge
    icon = draw_calendar_icon(136, maskable=False)
    img.paste(icon, (64, 68), icon)

    has_cjk = any(os.path.exists(p) for p in ('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', '/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc'))
    f_h1 = load_font(56, bold=True)
    f_p = load_font(26, bold=False)
    f_sm = load_font(22, bold=True)
    if has_cjk:
        d.text((64, 240), 'LINE 活動行事曆', fill=hex_rgb('#FFFDF9'), font=f_h1)
        d.text((64, 330), '白話文與海報快速建立活動', fill=hex_rgb('#E6EFF7'), font=f_p)
        d.text((64, 374), 'LINE 圖卡邀約 · 一鍵加入 Google 日曆', fill=hex_rgb('#E6EFF7'), font=f_p)
    else:
        d.text((64, 244), 'LINE Event', fill=hex_rgb('#FFFDF9'), font=f_h1)
        d.text((64, 314), 'Calendar', fill=hex_rgb('#FFFDF9'), font=f_h1)
        d.text((64, 400), 'Text & Poster AI · LINE Cards · Google Sync', fill=hex_rgb('#E6EFF7'), font=f_sm)

    # Gold bar
    d.rectangle([64, 468, 220, 476], fill=hex_rgb('#C49356'))

    # Right preview card
    cx, cy, cw, ch = 674, 64, 468, 502
    d.rounded_rectangle([cx, cy, cx + cw, cy + ch], radius=28, fill=hex_rgb('#FFFDF9'), outline=hex_rgb('#E8DFD0'), width=3)
    d.rounded_rectangle([cx, cy, cx + cw, cy + 122], radius=28, fill=hex_rgb('#2F3343'))
    d.rectangle([cx, cy + 84, cx + cw, cy + 122], fill=hex_rgb('#2F3343'))
    d.text((cx + 32, cy + 32), 'SAT 12/26 · 19:30', fill=hex_rgb('#C49356'), font=f_sm)
    d.text((cx + 32, cy + 66), 'Potluck & Gathering' if not has_cjk else '會所三樓愛筵', fill=hex_rgb('#FFFDF9'), font=load_font(34, bold=True))

    # Info lines
    for i, w in enumerate((340, 290, 240)):
        ry = cy + 162 + i * 54
        d.ellipse([cx + 34, ry, cx + 54, ry + 20], fill=hex_rgb('#2B5C8A') if i == 0 else hex_rgb('#C49356'))
        d.rounded_rectangle([cx + 72, ry + 2, cx + 72 + w, ry + 18], radius=8, fill=hex_rgb('#E8DFD0'))

    # Button
    d.rounded_rectangle([cx + 32, cy + 344, cx + cw - 32, cy + 402], radius=14, fill=hex_rgb('#2B5C8A'))
    d.text((cx + 128, cy + 358), 'RSVP & Add to Calendar' if not has_cjk else '回覆參加・加入日曆', fill=hex_rgb('#FFFDF9'), font=f_sm)
    d.rounded_rectangle([cx + 32, cy + 420, cx + cw - 32, cy + 468], radius=14, fill=hex_rgb('#E6EFF7'))
    d.text((cx + 148, cy + 432), 'Google Calendar / .ics', fill=hex_rgb('#2B5C8A'), font=load_font(20, bold=True))

    img.save(os.path.join(ROOT, 'img', 'og-image.png'), 'PNG')

def main():
    os.makedirs(os.path.join(ROOT, 'icons'), exist_ok=True)
    os.makedirs(os.path.join(ROOT, 'img'), exist_ok=True)
    draw_calendar_icon(192, maskable=False).save(os.path.join(ROOT, 'icons', 'icon-192.png'))
    draw_calendar_icon(512, maskable=False).save(os.path.join(ROOT, 'icons', 'icon-512.png'))
    draw_calendar_icon(512, maskable=True).save(os.path.join(ROOT, 'icons', 'maskable-512.png'))
    draw_calendar_icon(180, maskable=False).save(os.path.join(ROOT, 'icons', 'apple-touch-icon.png'))
    for k, (c, s) in THEMES.items():
        draw_cover(k, c, s)
    draw_og()
    print('Generated icons, 6 cover images, and og-image.png')

if __name__ == '__main__':
    main()
