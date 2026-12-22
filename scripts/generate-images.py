import math, os

ROOT = "/data/user/0/ai.antigem/files/home/projects/lakshmi-kurti-collection/public/images"
os.makedirs(f"{ROOT}/products", exist_ok=True)

def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def hexof(c):
    return "#%02X%02X%02X" % tuple(max(0, min(255, round(x))) for x in c)

def shade(h, f):
    # f>1 lighten toward white, f<1 darken
    c = rgb(h)
    if f >= 1:
        return hexof(tuple(x + (255 - x) * (f - 1) for x in c))
    return hexof(tuple(x * f for x in c))

def mix(h1, h2, t):
    a, b = rgb(h1), rgb(h2)
    return hexof(tuple(a[i] + (b[i] - a[i]) * t for i in range(3)))

BODY = ("M150 44 L94 66 L50 196 L98 222 L120 172 "
        "L104 600 Q180 624 256 600 L240 172 L262 222 L310 196 L266 66 L210 44 "
        "Q180 86 150 44 Z")
BODY_V = ("M150 44 L94 66 L50 196 L98 222 L120 172 "
          "L104 600 Q180 624 256 600 L240 172 L262 222 L310 196 L266 66 L210 44 "
          "L180 92 Z")
BODY_M = ("M152 44 L94 66 L50 196 L98 222 L120 172 "
          "L104 600 Q180 624 256 600 L240 172 L262 222 L310 196 L266 66 L208 44 "
          "Q180 58 152 44 Z")

def pattern_def(pid, kind, accent, base):
    if kind == "block":
        petals = "".join(
            f'<ellipse cx="0" cy="-15" rx="7" ry="13" transform="rotate({a})"/>'
            for a in range(0, 360, 60))
        return (f'<pattern id="{pid}" width="88" height="88" patternUnits="userSpaceOnUse">'
                f'<g transform="translate(44 44)" fill="{accent}" opacity="0.8">{petals}'
                f'<circle r="6" fill="{shade(accent, 0.92)}"/></g>'
                f'<path d="M0 0 L8 8 L0 16 L-8 8 Z" transform="translate(6 78)" fill="{accent}" opacity="0.55"/>'
                f'<circle cx="84" cy="10" r="3" fill="{accent}" opacity="0.55"/></pattern>')
    if kind == "bandhani":
        return (f'<pattern id="{pid}" width="44" height="44" patternUnits="userSpaceOnUse">'
                f'<circle cx="11" cy="11" r="3.4" fill="{accent}"/>'
                f'<circle cx="33" cy="33" r="3.4" fill="{accent}"/>'
                f'<circle cx="33" cy="11" r="1.8" fill="#FCF8F1" opacity="0.8"/>'
                f'<circle cx="11" cy="33" r="1.8" fill="#FCF8F1" opacity="0.8"/></pattern>')
    if kind == "chikankari":
        return (f'<pattern id="{pid}" width="120" height="120" patternUnits="userSpaceOnUse">'
                f'<g fill="none" stroke="{accent}" stroke-width="3" opacity="0.85">'
                f'<path d="M18 60 Q60 14 102 60 Q60 106 18 60 Z"/>'
                f'<path d="M38 60 Q60 34 82 60 Q60 86 38 60 Z" stroke-width="2"/></g>'
                f'<circle cx="60" cy="60" r="4" fill="{accent}"/>'
                f'<path d="M0 0 Q14 14 0 28 M120 92 Q106 106 120 120" fill="none" stroke="{accent}" stroke-width="2.5" opacity="0.7"/></pattern>')
    if kind == "zari":
        return (f'<pattern id="{pid}" width="98" height="98" patternUnits="userSpaceOnUse">'
                f'<path d="M49 26 L64 49 L49 72 L34 49 Z" fill="none" stroke="{accent}" stroke-width="3"/>'
                f'<circle cx="49" cy="49" r="4.5" fill="{accent}"/>'
                f'<circle cx="8" cy="8" r="2.6" fill="{accent}" opacity="0.8"/>'
                f'<circle cx="90" cy="90" r="2.6" fill="{accent}" opacity="0.8"/></pattern>')
    if kind == "sprig":
        leaves = "".join(
            f'<ellipse cx="{9 + i*5}" cy="{30 - i*9}" rx="5" ry="10" transform="rotate({-32 + i*30} {9+i*5} {30-i*9})"/>'
            for i in range(4))
        return (f'<pattern id="{pid}" width="76" height="76" patternUnits="userSpaceOnUse">'
                f'<g transform="translate(8 40)"><path d="M0 34 Q20 12 44 -26" fill="none" stroke="{accent}" stroke-width="2.4" opacity="0.75"/>'
                f'<g fill="{accent}" opacity="0.75">{leaves}</g></g></pattern>')
    # weave (default)
    return (f'<pattern id="{pid}" width="9" height="9" patternUnits="userSpaceOnUse">'
            f'<path d="M0 0 H9" stroke="#000000" stroke-width="1.1" opacity="0.06"/>'
            f'<path d="M0 0 V9" stroke="#FFFFFF" stroke-width="1.1" opacity="0.07"/></pattern>')

def kurti(pfx, base, kind="weave", accent="#D9B878", neck="round", hem="#B88A3B", sash=False):
    body = BODY_V if neck == "v" else (BODY_M if neck == "mandarin" else BODY)
    light, dark = shade(base, 1.22), shade(base, 0.72)
    neckline = ("M150 44 L180 92 L210 44" if neck == "v" else
                "M152 44 Q180 58 208 44" if neck == "mandarin" else "M150 44 Q180 86 210 44")
    folds_d = " ".join(
        f'M{150 + dx} 210 Q{138 + dx} 400 {146 + dx} 592' for dx in (-46, -18, 16, 44))
    folds_l = " ".join(
        f'M{150 + dx} 210 Q{162 + dx} 400 {154 + dx} 592' for dx in (-30, 2, 30))
    buttons = "".join(f'<circle cx="180" cy="{y}" r="4.6" fill="#8A6A35" stroke="#FCF8F1" stroke-width="1.4"/>'
                      for y in range(104, 250, 36))
    sash_svg = ""
    if sash:
        sash_svg = (f'<path d="M118 300 L242 356" stroke="{hem}" stroke-width="7" opacity="0.85"/>'
                    f'<circle cx="238" cy="356" r="8" fill="{hem}"/>')
    return f"""
<defs>
  <linearGradient id="{pfx}g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="{light}"/><stop offset="0.45" stop-color="{base}"/><stop offset="1" stop-color="{dark}"/>
  </linearGradient>
  {pattern_def(pfx + "p", kind, accent, base)}
  <clipPath id="{pfx}c"><path d="{body}"/></clipPath>
</defs>
<path d="{body}" fill="url(#{pfx}g)"/>
<path d="{body}" fill="url(#{pfx}p)"/>
<g clip-path="url(#{pfx}c)">
  <path d="{folds_d}" fill="none" stroke="#000000" stroke-width="7" opacity="0.07"/>
  <path d="{folds_l}" fill="none" stroke="#FFFFFF" stroke-width="6" opacity="0.10"/>
  <path d="M100 566 Q180 590 260 566 L256 600 Q180 624 104 600 Z" fill="{hem}" opacity="0.9"/>
  <path d="M100 554 Q180 578 260 554 L260 562 Q180 586 100 562 Z" fill="#FCF8F1" opacity="0.55"/>
  {sash_svg}
</g>
<path d="{body}" fill="none" stroke="{dark}" stroke-width="3.2" stroke-linejoin="round"/>
<path d="M180 86 L180 252" stroke="{dark}" stroke-width="2.2" opacity="0.55"/>
{buttons if neck != "mandarin" else "".join(f'<circle cx="180" cy="{y}" r="4.4" fill="#8A6A35" stroke="#FCF8F1" stroke-width="1.3"/>' for y in range(78, 190, 34))}
<path d="{neckline}" fill="none" stroke="{hem}" stroke-width="5" stroke-linecap="round"/>
<path d="M64 196 L104 216 M296 196 L256 216" stroke="{dark}" stroke-width="2.4" opacity="0.5"/>
"""

def hanger(color="#8A6A35"):
    return (f'<path d="M180 6 Q180 -14 194 -12 Q206 -10 203 2" fill="none" stroke="{color}" stroke-width="4" stroke-linecap="round"/>'
            f'<path d="M180 8 L96 62 M180 8 L264 62" stroke="{color}" stroke-width="4" stroke-linecap="round"/>')

def product_svg(slug, base, kind, accent, neck="round", hem="#B88A3B", sash=False):
    tint = mix(base, "#F6F0E6", 0.78)
    dark = shade(base, 0.7)
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1150" role="img" aria-label="{slug.replace('-', ' ')}">
<defs>
  <radialGradient id="bg" cx="0.5" cy="0.35" r="0.95">
    <stop offset="0" stop-color="#FCF8F1"/><stop offset="1" stop-color="#EFE3D0"/>
  </radialGradient>
  <filter id="soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="14"/></filter>
</defs>
<rect width="900" height="1150" fill="url(#bg)"/>
<path d="M170 1150 L170 430 Q170 170 450 150 Q730 170 730 430 L730 1150 Z" fill="{tint}"/>
<path d="M196 1150 L196 438 Q196 196 450 176 Q704 196 704 438 L704 1150" fill="none" stroke="#B88A3B" stroke-width="3" opacity="0.65"/>
<ellipse cx="450" cy="1018" rx="210" ry="30" fill="#3A141C" opacity="0.18" filter="url(#soft)"/>
<g transform="translate(270 252) scale(1.0)">
  {hanger()}
  {kurti("k", base, kind, accent, neck, hem, sash)}
</g>
<circle cx="112" cy="150" r="26" fill="none" stroke="#B88A3B" stroke-width="2" opacity="0.5"/>
<circle cx="800" cy="240" r="14" fill="none" stroke="{dark}" stroke-width="2" opacity="0.35"/>
</svg>"""
    open(f"{ROOT}/products/{slug}.svg", "w").write(svg)

PRODUCTS = [
    # slug, base, pattern, accent, neck, extra
    ("meera-straight-cotton-kurti",   "#7B1E2B", "sprig",     "#C97A88", "round", {}),
    ("nandini-printed-kurti",          "#2B3A5C", "block",     "#EFE6D6", "mandarin", {}),
    ("anokhi-chikankari-kurti",        "#EFE6D6", "chikankari","#C3A878", "round", {}),
    ("saanvi-a-line-kurti",            "#6B6B45", "weave",     "#B88A3B", "round", {}),
    ("radha-bandhani-kurti",           "#8A2432", "bandhani",  "#E3B341", "round", {}),
    ("ira-mul-cotton-kurti",           "#C08A2E", "weave",     "#7B1E2B", "round", {}),
    ("jui-hand-block-kurti",           "#2F6F6A", "sprig",     "#9CCBC2", "v", {}),
    ("tara-straight-kurti",            "#2A2320", "weave",     "#B88A3B", "mandarin", {}),
    ("kajal-embroidered-kurti",        "#5E1620", "sprig",     "#D9B878", "round", {}),
    ("sita-angrakha-kurti",            "#C4702B", "weave",     "#7B1E2B", "v", {"sash": True}),
    ("gauri-printed-kurti",            "#C0504A", "block",     "#F6E3CE", "v", {}),
    ("devika-chanderi-kurti",          "#1E2A4A", "zari",      "#D9B878", "round", {}),
]
for slug, base, kind, accent, neck, extra in PRODUCTS:
    product_svg(slug, base, kind, accent, neck, **extra)

# Transparent kurti cutouts (for rail / look cards)
os.makedirs(f"{ROOT}/cutouts", exist_ok=True)
for slug, base, kind, accent, neck, extra in PRODUCTS:
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="28 -32 304 680">{hanger()}{kurti("c", base, kind, accent, neck, **extra)}</svg>"""
    open(f"{ROOT}/cutouts/{slug}.svg", "w").write(svg)

# ---------- Scene illustrations ----------
def scene_hero():
    silk = "".join(
        f'<path d="M-40 {300 + i*90} Q 400 {250 + i*90} 820 {310 + i*90} T 1680 {290 + i*90}" fill="none" stroke="{"#7B1E2B" if i%2==0 else "#B88A3B"}" stroke-width="{26 - i*3}" opacity="{0.16 - i*0.018}"/>'
        for i in range(6))
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<defs>
  <linearGradient id="heroSceneBg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#FBF5EA"/><stop offset="0.55" stop-color="#F1E4CF"/><stop offset="1" stop-color="#E7D3B8"/>
  </linearGradient>
  <filter id="hs" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="16"/></filter>
</defs>
<rect width="1600" height="1000" fill="url(#heroSceneBg)"/>
{silk}
<path d="M980 1000 L980 380 Q980 140 1190 120 Q1400 140 1400 380 L1400 1000" fill="none" stroke="#B88A3B" stroke-width="3" opacity="0.45"/>
<ellipse cx="1190" cy="920" rx="300" ry="36" fill="#3A141C" opacity="0.16" filter="url(#hs)"/>
<g transform="translate(1015 300) scale(0.98)">{hanger("#7B1E2B")}{kurti("ha", "#EFE6D6", "chikankari", "#C3A878")}</g>
<g transform="translate(1180 250) scale(1.12)">{hanger("#7B1E2B")}{kurti("hb", "#7B1E2B", "sprig", "#C97A88")}</g>
<g transform="translate(1365 320) scale(0.94)">{hanger("#7B1E2B")}{kurti("hc", "#1E2A4A", "zari", "#D9B878")}</g>
</svg>"""
    open(f"{ROOT}/hero-fallback.svg", "w").write(svg)

def scene_lookbook():
    dots = "".join(f'<circle cx="{(i*173) % 1600}" cy="{(i*97) % 900}" r="3" fill="#D9B878" opacity="0.5"/>' for i in range(40))
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
<defs>
  <linearGradient id="lookSceneBg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#7B1E2B"/><stop offset="0.6" stop-color="#5E1620"/><stop offset="1" stop-color="#380B13"/>
  </linearGradient>
  <filter id="ls" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="15"/></filter>
</defs>
<rect width="1600" height="900" fill="url(#lookSceneBg)"/>
{dots}
<path d="M1050 900 L1050 330 Q1050 110 1240 92 Q1430 110 1430 330 L1430 900" fill="none" stroke="#D9B878" stroke-width="3" opacity="0.55"/>
<ellipse cx="1240" cy="822" rx="270" ry="32" fill="#000000" opacity="0.3" filter="url(#ls)"/>
<g transform="translate(1075 270) scale(0.9)">{kurti("la", "#EFE6D6", "chikankari", "#C3A878")}</g>
<g transform="translate(1225 225) scale(1.04)">{kurti("lb", "#8A2432", "bandhani", "#E3B341")}</g>
<g transform="translate(1375 285) scale(0.88)">{kurti("lc", "#1E2A4A", "zari", "#D9B878")}</g>
</svg>"""
    open(f"{ROOT}/lookbook.svg", "w").write(svg)

def rail_kurtis(pfx, items, y=150, scale=0.62, gap=225, x0=90):
    out = []
    for i, (base, kind, accent) in enumerate(items):
        out.append(f'<g transform="translate({x0 + i*gap} {y}) scale({scale})">{kurti(f"{pfx}{i}", base, kind, accent)}</g>')
    return "".join(out)

def scene_story():
    rail_items = [("#7B1E2B", "sprig", "#C97A88"), ("#2B3A5C", "block", "#EFE6D6"),
                  ("#EFE6D6", "chikankari", "#C3A878"), ("#C4702B", "weave", "#7B1E2B"),
                  ("#2F6F6A", "sprig", "#9CCBC2")]
    spools = "".join(
        f'<g transform="translate({180 + i*190} 990)"><rect x="-26" y="0" width="52" height="84" rx="8" fill="{c}"/>'
        f'<rect x="-32" y="-12" width="64" height="14" rx="6" fill="#8A6A35"/><rect x="-32" y="82" width="64" height="14" rx="6" fill="#8A6A35"/>'
        f'<path d="M-26 18 Q0 30 26 18 M-26 40 Q0 52 26 40 M-26 62 Q0 74 26 62" stroke="#FCF8F1" stroke-width="3" fill="none" opacity="0.7"/></g>'
        for i, c in enumerate(["#7B1E2B", "#B88A3B", "#1E2A4A", "#5E7A4E"]))
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1150" preserveAspectRatio="xMidYMid slice">
<defs>
  <linearGradient id="sbg" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FCF8F1"/><stop offset="1" stop-color="#EFE0C9"/>
  </linearGradient>
</defs>
<rect width="1200" height="1150" fill="url(#sbg)"/>
<path d="M120 1150 L120 360 Q120 140 600 120 Q1080 140 1080 360 L1080 1150" fill="#F3E8D3"/>
<path d="M146 1150 L146 368 Q146 166 600 146 Q1054 166 1054 368 L1054 1150" fill="none" stroke="#B88A3B" stroke-width="3" opacity="0.6"/>
<rect x="70" y="118" width="1060" height="10" rx="5" fill="#6E4F2A"/>
<circle cx="70" cy="123" r="12" fill="#8A6A35"/><circle cx="1130" cy="123" r="12" fill="#8A6A35"/>
{rail_kurtis("s", rail_items, y=210, scale=0.58, gap=215, x0=120)}
<rect x="90" y="950" width="1020" height="22" rx="8" fill="#8A6A35"/>
{spools}
<path d="M600 640 Q640 700 600 760 Q560 700 600 640" fill="none" stroke="#B88A3B" stroke-width="3" opacity="0.7"/>
</svg>"""
    open(f"{ROOT}/story.svg", "w").write(svg)

def scene_showroom():
    rail_items = [("#7B1E2B", "sprig", "#C97A88"), ("#C0504A", "block", "#F6E3CE"),
                  ("#EFE6D6", "chikankari", "#C3A878"), ("#1E2A4A", "zari", "#D9B878"),
                  ("#6B6B45", "weave", "#D9B878")]
    pendants = "".join(
        f'<g transform="translate({300 + i*300} 0)"><line x1="0" y1="0" x2="0" y2="86" stroke="#6E4F2A" stroke-width="4"/>'
        f'<path d="M-44 120 L44 120 L24 84 L-24 84 Z" fill="#B88A3B"/><circle cx="0" cy="128" r="10" fill="#F6D98A"/></g>'
        for i in range(4))
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" preserveAspectRatio="xMidYMid slice">
<defs>
  <linearGradient id="wbg" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FCF8F1"/><stop offset="1" stop-color="#EADCC2"/>
  </linearGradient>
</defs>
<rect width="1200" height="900" fill="url(#wbg)"/>
<rect x="0" y="700" width="1200" height="200" fill="#D9C4A3"/>
<path d="M0 700 L1200 700" stroke="#8A6A35" stroke-width="3"/>
<path d="M90 700 L90 300 Q90 120 600 105 Q1110 120 1110 300 L1110 700" fill="none" stroke="#B88A3B" stroke-width="3" opacity="0.55"/>
{pendants}
<rect x="80" y="196" width="1040" height="9" rx="4" fill="#6E4F2A"/>
{rail_kurtis("w", rail_items, y=268, scale=0.56, gap=212, x0=105)}
<rect x="330" y="726" width="540" height="96" rx="14" fill="#7B1E2B"/>
<rect x="330" y="726" width="540" height="18" rx="9" fill="#B88A3B"/>
<text x="600" y="790" text-anchor="middle" font-family="Georgia, serif" font-size="34" fill="#FCF8F1" letter-spacing="3">LAKSHMI</text>
</svg>"""
    open(f"{ROOT}/showroom.svg", "w").write(svg)

scene_hero(); scene_lookbook(); scene_story(); scene_showroom()
print("done:", sorted(os.listdir(f"{ROOT}/products")), [f for f in os.listdir(ROOT) if f.endswith(".svg")])
