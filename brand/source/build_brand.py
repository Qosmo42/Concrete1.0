#!/usr/bin/env python3
"""Deciplain brand generator: ONE geometry -> every logo file + the TypeScript constants the app imports.

Mark  : a straight stem (discipline) + Luna's crescent that closes it into a "D" + Sol in the counter.
Word  : "Deciplain" in Noto Sans Display SemiBold outlines; the dots of the two i's are Luna (first) and Sol (second).
Run   : python3 brand/source/build_brand.py     (needs only Python 3 + google-chrome for PNG export)
"""
import math, os, subprocess, sys, shutil, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from ttf_outline import Font, contour_path

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'brand')
FONT_PATH = '/usr/share/fonts/truetype/noto/NotoSansDisplay-SemiBold.ttf'

# ---------------------------------------------------------------- palette
NIGHT, INK = '#0D0F15', '#EEF0F6'
PAL = {
  'dark':  dict(ink=INK,       cres=('#F6F7FC', '#C3C9E8'), sun=('#F2DDB4', '#CB9658'), luna=('#E7EAF8', '#9AA3D2')),
  'light': dict(ink='#161A24', cres=None,                   sun=('#E4B66F', '#B07638'), luna=('#8D98D2', '#5F6AA8')),
  'white': dict(ink='#FFFFFF', cres=None, sun=None, luna=None),
  'black': dict(ink='#0D0F15', cres=None, sun=None, luna=None),
}

# ---------------------------------------------------------------- mark geometry (120-unit grid)
STEM_X, STEM_W, TOP, BOT, GAP, TIP_DY, SHIFT, SUN_R = 23, 14, 22, 98, 4, 5, 12, 13.5
CY = (TOP + BOT) / 2; R = (BOT - TOP) / 2
TIP_X = STEM_X + STEM_W + GAP
T = R - TIP_DY
CX = TIP_X + math.sqrt(R * R - T * T)
ICX = CX - SHIFT
IR = math.sqrt((TIP_X - ICX) ** 2 + T * T)
SUN_X = (STEM_X + STEM_W + ICX + IR) / 2
MARK_RIGHT = CX + R
CRESCENT = f'M{TIP_X:.2f} {CY-T:.2f}A{R} {R} 0 1 1 {TIP_X:.2f} {CY+T:.2f}A{IR:.2f} {IR:.2f} 0 1 0 {TIP_X:.2f} {CY-T:.2f}Z'
MARK_BOX = (STEM_X, TOP, MARK_RIGHT - STEM_X, BOT - TOP)          # x, y, w, h  (tight)

def f(n): return f'{n:.2f}'.rstrip('0').rstrip('.')

def defs(u, theme):
    p = PAL[theme]; s = ''
    def g(i, c): return f'<linearGradient id="{i}{u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{c[0]}"/><stop offset="1" stop-color="{c[1]}"/></linearGradient>'
    if p['cres']: s += g('c', p['cres'])
    if p['sun']: s += g('s', p['sun'])
    if p['luna']: s += g('l', p['luna'])
    return s

def fills(u, theme):
    p = PAL[theme]
    return dict(stem=p['ink'], cres=f'url(#c{u})' if p['cres'] else p['ink'],
                sun=f'url(#s{u})' if p['sun'] else p['ink'], luna=f'url(#l{u})' if p['luna'] else p['ink'])

def mark_shapes(u, theme):
    k = fills(u, theme)
    return (f'<rect x="{STEM_X}" y="{TOP}" width="{STEM_W}" height="{BOT-TOP}" rx="{STEM_W/2}" fill="{k["stem"]}"/>'
            f'<path d="{CRESCENT}" fill="{k["cres"]}"/>'
            f'<circle cx="{f(SUN_X)}" cy="{f(CY)}" r="{SUN_R}" fill="{k["sun"]}"/>')

def svg(vb, body, d='', extra=''):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"{extra}><defs>{d}</defs>{body}</svg>\n'

def mark_svg(theme, pad=0):
    x, y, w, h = MARK_BOX
    return svg(f'{f(x-pad)} {f(y-pad)} {f(w+2*pad)} {f(h+2*pad)}', mark_shapes('m', theme), defs('m', theme), ' role="img" aria-label="Deciplain"')

# ---------------------------------------------------------------- wordmark
FONT = Font(FONT_PATH); TEXT = 'Deciplain'; TRACK = 14; DOT_SCALE = 1.14
def wordmark_parts():
    x = 0; body = []; dots = []; minx = 1e9; maxx = -1e9
    for idx, ch in enumerate(TEXT):
        gid = FONT.gid(ch)
        for c in FONT.contours(gid):
            xs = [p[0] for p in c]; ys = [p[1] for p in c]
            if ch == 'i' and min(ys) > 600:
                cx = x + (min(xs) + max(xs)) / 2; cy = (min(ys) + max(ys)) / 2; r = max(max(xs) - min(xs), max(ys) - min(ys)) / 2 * DOT_SCALE
                dots.append((cx, -cy, r)); minx = min(minx, cx - r); maxx = max(maxx, cx + r)
            else:
                body.append(contour_path(c, tx=lambda v, x=x: v + x, ty=lambda v: -v)); minx = min(minx, min(xs) + x); maxx = max(maxx, max(xs) + x)
        x += FONT.advance(gid) + (TRACK if idx < len(TEXT) - 1 else 0)
    return ''.join(body), dots, minx, maxx
WM_PATH, WM_DOTS, WM_MIN, WM_MAX = wordmark_parts()
WM_TOP, WM_BOT = -762, 242

def wordmark_shapes(u, theme):
    k = fills(u, theme)
    dots = ''.join(f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}" fill="{k["luna"] if i == 0 else k["sun"]}"/>' for i, (cx, cy, r) in enumerate(WM_DOTS))
    return f'<path d="{WM_PATH}" fill="{k["stem"]}"/>{dots}'

def wordmark_svg(theme):
    return svg(f'{f(WM_MIN)} {WM_TOP} {f(WM_MAX-WM_MIN)} {WM_BOT-WM_TOP}', wordmark_shapes('w', theme), defs('w', theme), ' role="img" aria-label="Deciplain"')

# ---------------------------------------------------------------- horizontal lockup
MARK_H = 1000                       # mark spans the ascender line to the descender line
MS = MARK_H / (BOT - TOP)           # grid -> lockup units
LOCK_GAP = 270
MARK_W = (MARK_RIGHT - STEM_X) * MS
WM_X = MARK_W + LOCK_GAP - WM_MIN
LOCK_W = WM_X + WM_MAX
MARK_TX = -STEM_X * MS; MARK_TY = -(CY * MS) - 260      # mark centre sits on y = -260 (centre of ascender..descender)
LOCK_MARK_T = f'translate({f(MARK_TX)} {f(MARK_TY)}) scale({f(MS)})'
LOCK_WM_T = f'translate({f(WM_X)} 0)'

def lockup_body(u, theme):
    return f'<g transform="{LOCK_MARK_T}">{mark_shapes(u+"m", theme)}</g><g transform="{LOCK_WM_T}">{wordmark_shapes(u+"w", theme)}</g>'
def lockup_defs(u, theme): return defs(u+'m', theme) + defs(u+'w', theme)
def lockup_svg(theme):
    return svg(f'0 {WM_TOP} {f(LOCK_W)} {WM_BOT-WM_TOP}', lockup_body('k', theme), lockup_defs('k', theme), ' role="img" aria-label="Deciplain"')

# ---------------------------------------------------------------- app icon / favicon
def tile_svg(scale, size=120, radius=27, label=True):
    cx0 = (STEM_X + MARK_RIGHT) / 2
    tx = size / 2 - cx0 * scale; ty = size / 2 - CY * scale
    d = ('<linearGradient id="tb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#262C3E"/><stop offset="1" stop-color="#0D0F15"/></linearGradient>'
         '<linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".10"/><stop offset=".5" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>' + defs('t', 'dark'))
    body = (f'<rect width="{size}" height="{size}" rx="{radius}" fill="url(#tb)"/><rect width="{size}" height="{size}" rx="{radius}" fill="url(#tg)"/>'
            f'<rect x=".5" y=".5" width="{size-1}" height="{size-1}" rx="{radius-.5}" fill="none" stroke="#FFFFFF" stroke-opacity=".08"/>'
            f'<g transform="translate({f(tx)} {f(ty)}) scale({scale})">{mark_shapes("t", "dark")}</g>')
    return svg(f'0 0 {size} {size}', body, d, ' role="img" aria-label="Deciplain"' if label else '')

# ---------------------------------------------------------------- TypeScript constants for the app
def ts_module():
    return f'''// GENERATED by brand/source/build_brand.py — do not edit by hand.
// One geometry for the Deciplain mark and wordmark, shared by the app, the favicon and the brand files.
export const BRAND = {{
  mark: {{
    box: [{f(MARK_BOX[0])}, {f(MARK_BOX[1])}, {f(MARK_BOX[2])}, {f(MARK_BOX[3])}] as [number, number, number, number],
    stem: {{ x: {STEM_X}, y: {TOP}, w: {STEM_W}, h: {BOT-TOP}, r: {STEM_W/2} }},
    crescent: '{CRESCENT}',
    sun: {{ cx: {f(SUN_X)}, cy: {f(CY)}, r: {SUN_R} }},
  }},
  wordmark: {{
    path: '{WM_PATH}',
    dots: [{', '.join(f"{{ cx: {f(cx)}, cy: {f(cy)}, r: {f(r)} }}" for cx, cy, r in WM_DOTS)}],
  }},
  lockup: {{
    box: [0, {WM_TOP}, {f(LOCK_W)}, {WM_BOT-WM_TOP}] as [number, number, number, number],
    markTransform: '{LOCK_MARK_T}',
    wordmarkTransform: '{LOCK_WM_T}',
  }},
}} as const;
'''

# ---------------------------------------------------------------- PNG export through headless Chrome
def png(svg_path, out_path, w, h, transparent=True):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='brandpng')
    html = os.path.join(tmp, 'p.html')
    open(html, 'w').write(f'<html><body style="margin:0;background:transparent"><img src="file://{svg_path}" width="{w}" height="{h}" style="display:block"></body></html>')
    cmd = ['google-chrome', '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', f'--screenshot={out_path}', f'--window-size={w},{h}',
           '--default-background-color=00000000' if transparent else '--default-background-color=ffffffff', f'--user-data-dir={tmp}/prof', 'file://' + html]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60); shutil.rmtree(tmp, ignore_errors=True)

def w(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True); open(path, 'w').write(text)

def main(export_png=True):
    v = os.path.join(OUT, 'svg'); p = os.path.join(OUT, 'png')
    files = {}
    for theme, name in (('dark', 'on-dark'), ('light', 'on-light'), ('white', 'mono-white'), ('black', 'mono-black')):
        w(os.path.join(v, f'deciplain-mark-{name}.svg'), mark_svg(theme))
        w(os.path.join(v, f'deciplain-wordmark-{name}.svg'), wordmark_svg(theme))
        w(os.path.join(v, f'deciplain-logo-{name}.svg'), lockup_svg(theme))
    w(os.path.join(v, 'deciplain-app-icon.svg'), tile_svg(0.86))
    w(os.path.join(v, 'deciplain-favicon.svg'), tile_svg(1.0, radius=24))
    w(os.path.join(ROOT, 'frontend', 'src', 'components', 'brandPaths.ts'), ts_module())
    w(os.path.join(ROOT, 'frontend', 'public', 'favicon.svg'), tile_svg(1.0, radius=24, label=False))
    if export_png:
        for s in (16, 24, 32, 48, 64, 128, 256, 512, 1024):
            png(os.path.join(v, 'deciplain-app-icon.svg'), os.path.join(p, 'app-icon', f'deciplain-{s}.png'), s, s)
        for s in (16, 32, 48):
            png(os.path.join(v, 'deciplain-favicon.svg'), os.path.join(p, 'favicon', f'favicon-{s}.png'), s, s)
        lw = 1600; lh = round(lw * (WM_BOT - WM_TOP) / LOCK_W)
        for name in ('on-dark', 'on-light', 'mono-white', 'mono-black'):
            png(os.path.join(v, f'deciplain-logo-{name}.svg'), os.path.join(p, f'deciplain-logo-{name}.png'), lw, lh)
        mh = 1024; mw = round(mh * MARK_BOX[2] / MARK_BOX[3])
        for name in ('on-dark', 'on-light'):
            png(os.path.join(v, f'deciplain-mark-{name}.svg'), os.path.join(p, f'deciplain-mark-{name}.png'), mw, mh)
    print('lockup', f(LOCK_W), 'x', WM_BOT - WM_TOP, '| mark box', [f(n) for n in MARK_BOX], '| sun', f(SUN_X), '| crescent thickness right', f((CX+R)-(ICX+IR)))

if __name__ == '__main__':
    main(export_png='--no-png' not in sys.argv)
