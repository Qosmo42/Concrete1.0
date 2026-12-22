#!/usr/bin/env python3
"""
High-craft 3D model, custom 1024x1024 executive flagship livery, and flight config
generator for the Gulfstream G650 (`gulfstream_g650`).

Compact tactical scale:
  - Length:    14.0m (z: +6.80 nose tip -> -7.20 rudder trailing tip)
  - Wingspan:  14.0m (x: -7.00 -> +7.00 across blended winglets)
  - Height:    ~3.9m (T-tail bullet fairing)
  - Ground:    Y = 0.00m (nose & main dual-wheel tires touch ground strictly)
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import List, Optional, Tuple

from PIL import Image, ImageDraw, ImageFont

# Allow running directly as `python3 tools/aircraft/gulfstream_g650.py`
if __package__ is None or __package__ == "":
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from tools.aircraft_kit import (
    MeshBuilder,
    ModelBuilder,
    RGB,
    RGBA,
    TextureAtlas,
    UVRect,
    Vec3,
    _lerp_rgb,
    _shade_rgb,
    _v_sub,
    build_ailerons,
    build_belly_fairing,
    build_flap_canoes,
    build_hstab,
    build_landing_gear,
    build_lights,
    build_tail_fin,
    build_turbofan_nacelle,
    eval_fuselage_point,
    loft_airfoil_wing,
    write_aircraft_json,
)

AIRCRAFT_ID = "gulfstream_g650"

# Flagship executive palette
PEARL_WHITE: RGB = (248, 249, 252)
OBSIDIAN_NAVY: RGB = (14, 28, 56)
DEEP_NAVY: RGB = (9, 19, 40)
CHAMPAGNE_GOLD: RGB = (214, 176, 102)
GOLD_LIGHT: RGB = (238, 212, 152)
METALLIC_SILVER: RGB = (182, 190, 202)
WING_SILVER: RGB = (226, 231, 238)
CHROME_LIGHT: RGB = (238, 242, 248)
DARK_FRAME: RGB = (20, 26, 36)


# ---------------------------------------------------------------------------
# Fuselage Lofting Profile (Needle-smooth Gulfstream G650)
# ---------------------------------------------------------------------------

Z_NOSE = 6.80
Z_TAIL_CONE = -6.70
Z_WS_FRONT = 5.38
Z_WS_BACK = 4.46
WS_THETA_BOT = 0.24  # Side sill angle above equator (port=0.24, stbd=pi-0.24)


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / max(1e-6, edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def fuselage_profile(z: float) -> Tuple[float, float, float, float, float, float]:
    """
    Return `(yc, rx, ry_top, ry_bot, top_exp, bot_exp)` in meters.
    Total nose at z = +6.80, aft APU tailcone tip at z = -6.70.
    Constant cabin cross-section roughly z in [+4.15, -1.60].
    """
    yc_cab = 1.52
    rx_cab = 0.72
    ry_top_cab = 0.74
    ry_bot_cab = 0.64

    if z >= 4.15:
        t = max(0.0, min(1.0, (Z_NOSE - z) / (Z_NOSE - 4.15)))  # 0 at tip, 1 at cabin
        # Smooth parabolic nose radome width
        rx = rx_cab * (t ** 0.52)
        # Sleek Gulfstream nose droop & crisp windshield ramp rising smoothly from z=5.48 to z=4.40
        ws_ramp = 1.0 - _smoothstep(4.40, 5.48, z)
        rad_t = max(0.0, min(1.0, (Z_NOSE - z) / (Z_NOSE - 5.38)))
        ry_top_rad = 0.34 * (rad_t ** 0.54)
        ry_top = max(0.018, ry_top_rad + (ry_top_cab - 0.34) * ws_ramp)
        ry_bot = max(0.018, ry_bot_cab * (t ** 0.52))
        yc = 1.24 + (yc_cab - 1.24) * (t ** 0.48)
        top_exp = 2.06 + 0.10 * ws_ramp
        bot_exp = 2.14
        return (yc, max(0.018, rx), ry_top, ry_bot, top_exp, bot_exp)

    if z >= -1.60:
        return (yc_cab, rx_cab, ry_top_cab, ry_bot_cab, 2.14, 2.18)

    # Graceful aft tailcone taper with upward belly sweep for takeoff rotation clearance
    t = max(0.0, min(1.0, (z - Z_TAIL_CONE) / (-1.60 - Z_TAIL_CONE)))  # 1 at cabin, 0 at APU tip
    s_width = (t ** 0.70) * (0.89 + 0.11 * math.sin(t * math.pi * 0.5))
    rx = rx_cab * min(1.0, s_width)
    ry_top = ry_top_cab * (0.14 + 0.86 * (t ** 0.76))
    ry_bot = ry_bot_cab * (0.12 + 0.88 * (t ** 0.60))
    yc = 1.94 + (yc_cab - 1.94) * (t ** 0.68)
    return (yc, max(0.052, rx), max(0.050, ry_top), max(0.046, ry_bot), 2.05, 2.08)


def _ws_z_bounds_at_theta(th: float) -> Tuple[float, float]:
    """
    For an upper-hemisphere angle `th` in [WS_THETA_BOT, pi - WS_THETA_BOT],
    return `(z_sill_front, z_brow_back)` defining the sleek swept wraparound windshield opening.
    """
    half_span = math.pi * 0.5 - WS_THETA_BOT
    dist = min(1.0, abs(th - math.pi * 0.5) / max(1e-5, half_span))
    # Center front edge sweeps slightly aft along the wraparound side panes
    z_front = Z_WS_FRONT - 0.30 * (dist ** 1.7)
    z_back = Z_WS_BACK - 0.16 * (dist ** 1.5)
    return z_front, z_back


def fuselage_cutout(z_mid: float, th_mid: float) -> bool:
    """Cut out the exact curved 4-pane Gulfstream windshield opening (clean side sill + top brow)."""
    if not (WS_THETA_BOT <= th_mid <= math.pi - WS_THETA_BOT):
        return False
    zf, zb = _ws_z_bounds_at_theta(th_mid)
    return zb + 0.015 <= z_mid <= zf - 0.015


# ---------------------------------------------------------------------------
# Custom 1024x1024 Executive Flagship Texture Atlas (STRICTLY OPAQUE outside GLASS/AB!)
# ---------------------------------------------------------------------------

def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ]
    for path in candidates:
        if Path(path).is_file():
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                pass
    return ImageFont.load_default()


def _u_from_z(z: float) -> float:
    return (Z_NOSE - z) / (Z_NOSE - Z_TAIL_CONE)


def _cheatline_v_center(u: float) -> float:
    """Graceful horizontal executive stripe that sweeps smoothly up into the tail fin aft of u=0.65."""
    if u <= 0.65:
        return 0.568 - 0.010 * math.exp(-((u - 0.08) / 0.07) ** 2)
    t = min(1.0, (u - 0.65) / 0.35)
    return 0.568 - 0.315 * (t ** 1.60)


def _alpha_composite_region(atlas: TextureAtlas, region: str, overlay: Image.Image) -> None:
    """Composite an RGBA overlay onto `region` while preserving opaque alpha=255."""
    x0, y0, x1, y1 = atlas.region_px(region)
    base = atlas.img.crop((x0, y0, x1, y1)).convert("RGBA")
    comp = Image.alpha_composite(base, overlay)
    r, g, b, _ = comp.split()
    opaque = Image.merge("RGBA", (r, g, b, Image.new("L", comp.size, 255)))
    atlas.img.paste(opaque, (x0, y0))


def _force_opaque_regions(atlas: TextureAtlas) -> None:
    """Guarantee every pixel outside translucent regions (`GLASS`, `AFTERBURNER`) has alpha=255."""
    x0_g, y0_g, x1_g, y1_g = atlas.region_px("GLASS")
    x0_a, y0_a, x1_a, y1_a = atlas.region_px("AFTERBURNER")
    px = atlas.img.load()
    w, h = atlas.img.size
    for y in range(h):
        for x in range(w):
            if (x0_g <= x < x1_g and y0_g <= y < y1_g) or (x0_a <= x < x1_a and y0_a <= y < y1_a):
                continue
            r, g, b, a = px[x, y]
            if a != 255:
                # Blend subtly against clean pearl-white background if anything had residual alpha
                t = a / 255.0
                px[x, y] = (
                    int(r * t + 236 * (1.0 - t)),
                    int(g * t + 240 * (1.0 - t)),
                    int(b * t + 246 * (1.0 - t)),
                    255,
                )


def paint_g650_atlas(atlas: TextureAtlas) -> None:
    """Paint the entire flagship Gulfstream G650 livery directly on the 1024x1024 atlas."""
    atlas.paint_cockpit_interior()
    atlas.paint_cockpit_glow()
    atlas.paint_glass(tint_rgb=(28, 60, 102), alpha=124)
    atlas.paint_gear_metal()
    atlas.paint_tire()
    atlas.paint_fan_blade()
    atlas.paint_lights()
    atlas.paint_livery_dye()
    atlas.paint_afterburner()

    _paint_fuselage_livery(atlas)
    _paint_wings_livery(atlas)
    _paint_tail_fin_livery(atlas)
    _paint_hstab_livery(atlas)
    _paint_nacelle_livery(atlas)
    _paint_extra_detail_livery(atlas)

    # Guarantee ZERO semi-transparent seam holes anywhere outside GLASS / AFTERBURNER!
    _force_opaque_regions(atlas)


def _paint_fuselage_livery(atlas: TextureAtlas) -> None:
    x0, y0, x1, y1 = atlas.region_px("FUSE_SIDE")
    w, h = x1 - x0, y1 - y0
    draw = atlas.draw

    # 1. Smooth pearl-white upper crown & cool metallic-silver belly with cylindrical shading
    for px in range(x0, x1):
        u = (px - x0) / max(1, w - 1)
        if u <= 0.63:
            belly_frac = 0.648
        else:
            t = (u - 0.63) / 0.37
            belly_frac = 0.648 - 0.195 * (t ** 1.45)

        belly_y = y0 + int(h * belly_frac)
        cl_v = _cheatline_v_center(u)
        if u < 0.052:
            navy_half = 0.0
        elif u < 0.13:
            navy_half = 0.009 + 0.021 * ((u - 0.052) / 0.078)
        elif u < 0.65:
            navy_half = 0.030
        else:
            t = (u - 0.65) / 0.35
            navy_half = 0.030 + 0.082 * (t ** 1.32)

        for py in range(y0, y1):
            v = (py - y0) / max(1, h - 1)
            if py < belly_y:
                hi = math.exp(-((v - 0.21) / 0.16) ** 2) * 7.0
                ao = -max(0.0, (v - 0.46) / 0.30) * 12.0
                col = _shade_rgb(PEARL_WHITE, int(hi + ao))
            else:
                bt = (py - belly_y) / max(1, y1 - belly_y)
                col = _shade_rgb(
                    METALLIC_SILVER,
                    int(-8 * bt - 18 * (bt ** 2) + 9 * math.exp(-((bt - 0.18) / 0.14) ** 2)),
                )

            if u < 0.052 and abs(v - 0.5) < 0.45:
                rt = 1.0 - u / 0.052
                col = _lerp_rgb(col[:3], (226, 231, 240), 0.30 + 0.22 * rt)

            # Deep obsidian-navy sweeping cheatline + twin champagne-gold luxury pinstripes
            if navy_half > 0.0:
                dv = v - cl_v
                lower_gold_extra = 0.018 * max(0.0, (u - 0.65) / 0.35)
                if abs(dv) <= navy_half:
                    band_shade = int(9.0 * (1.0 - abs(dv) / max(1e-4, navy_half)))
                    col = _shade_rgb(OBSIDIAN_NAVY, band_shade)
                elif -(navy_half + 0.015) <= dv < -(navy_half + 0.004):
                    col = (GOLD_LIGHT if dv < -(navy_half + 0.010) else CHAMPAGNE_GOLD) + (255,)
                elif (navy_half + 0.006) < dv <= (navy_half + 0.021 + lower_gold_extra):
                    col = (CHAMPAGNE_GOLD if dv < navy_half + 0.016 else (182, 146, 78)) + (255,)
                elif (navy_half + 0.021 + lower_gold_extra) < dv <= (navy_half + 0.027 + lower_gold_extra):
                    col = DEEP_NAVY + (255,)

            draw.point((px, py), fill=col)

    # 2. Properly alpha-composited subtle panel seams + micro rivets (strictly opaque!)
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay, "RGBA")
    seam_col: RGBA = (92, 104, 122, 42)
    rivet_col: RGBA = (78, 90, 108, 48)
    for col_i in range(1, 28):
        px = int(w * (col_i / 28.0))
        od.line([(px, 0), (px, h - 1)], fill=seam_col, width=1)
        for ry in range(16, h - 10, 22):
            od.point((px - 2, ry), fill=rivet_col)
            od.point((px + 2, ry), fill=rivet_col)
    for frac in (0.16, 0.30, 0.70, 0.85):
        py = int(h * frac)
        od.line([(0, py), (w - 1, py)], fill=(104, 114, 130, 26), width=1)

    # Radome nose cone seam + matte dark anti-glare strip directly ahead of windshield
    rx = int(w * 0.052)
    od.line([(rx, 14), (rx, h - 14)], fill=(78, 90, 108, 120), width=2)
    ag_x0 = int(w * 0.068)
    ag_x1 = int(w * 0.132)
    od.polygon([(ag_x0, 0), (ag_x1, 0), (ag_x1, int(h * 0.22)), (ag_x0, int(h * 0.10))], fill=(26, 32, 42, 105))

    # Forward passenger airstair door (silver surround, oval porthole, handle, gold trim)
    u_door = _u_from_z(3.60)
    dcx = int(w * u_door)
    dw, dy0, dy1 = 16, int(h * 0.29), int(h * 0.59)
    od.rounded_rectangle([dcx - dw // 2, dy0, dcx + dw // 2, dy1], radius=5, outline=(72, 84, 100, 225), width=2)
    od.rounded_rectangle([dcx - dw // 2 + 2, dy0 + 2, dcx + dw // 2 - 2, dy1 - 2], radius=4, outline=(230, 236, 245, 200), width=1)
    wy = dy0 + int((dy1 - dy0) * 0.25)
    od.ellipse([dcx - 5, wy - 6, dcx + 5, wy + 6], fill=(176, 186, 200, 255))
    od.ellipse([dcx - 4, wy - 5, dcx + 4, wy + 5], fill=(18, 32, 52, 255))
    od.ellipse([dcx - 3, wy - 4, dcx + 2, wy], fill=(96, 144, 194, 215))
    hy = dy0 + int((dy1 - dy0) * 0.56)
    od.rectangle([dcx - 4, hy, dcx + 4, hy + 3], fill=(90, 100, 114, 255))
    od.line([(dcx - 5, dy0 + 4), (dcx + 5, dy0 + 4)], fill=CHAMPAGNE_GOLD + (255,), width=2)

    # Subtle aft baggage hatch outline (placed neatly clear of registration!)
    u_bag = _u_from_z(-2.22)
    bcx = int(w * u_bag)
    od.rounded_rectangle([bcx - 10, int(h * 0.36), bcx + 10, int(h * 0.52)], radius=3, outline=(96, 108, 124, 140), width=1)

    # Signature 8 large panoramic Gulfstream oval cabin windows per side!
    u_win_start = _u_from_z(2.85)
    u_win_end = _u_from_z(-1.35)
    cy = int(h * 0.415)
    hw, hh = 11, 16
    for i in range(8):
        u = u_win_start + (u_win_end - u_win_start) * (i / 7.0)
        cx = int(w * u)
        od.ellipse([cx - hw - 3, cy - hh - 3, cx + hw + 3, cy + hh + 3], fill=(112, 124, 140, 255))
        od.ellipse([cx - hw - 2, cy - hh - 2, cx + hw + 2, cy + hh + 2], fill=(214, 222, 232, 255))
        od.ellipse([cx - hw, cy - hh, cx + hw, cy + hh], fill=(12, 20, 34, 255))
        od.ellipse([cx - hw + 2, cy - hh + 2, cx + hw - 2, cy + hh - 2], fill=(20, 38, 66, 255))
        od.pieslice([cx - hw + 3, cy - hh + 4, cx + hw - 3, cy + hh - 2], 15, 165, fill=(76, 68, 62, 155))
        od.ellipse([cx - hw + 3, cy - hh + 3, cx + hw - 5, cy - 1], fill=(122, 174, 226, 220))
        od.ellipse([cx - hw + 5, cy - hh + 4, cx - 1, cy - hh + 10], fill=(228, 242, 255, 225))

    _alpha_composite_region(atlas, "FUSE_SIDE", overlay)


def _paint_wings_livery(atlas: TextureAtlas) -> None:
    atlas.paint_wing_details(base_rgb=WING_SILVER, leading_rgb=CHROME_LIGHT, accent_rgb=None)
    for region, is_top in (("WING_TOP", True), ("WING_BOT", False)):
        x0, y0, x1, y1 = atlas.region_px(region)
        w, h = x1 - x0, y1 - y0
        draw = atlas.draw

        # Blended winglet region painted obsidian-navy + crisp champagne-gold diagonal flash
        wl_x = x0 + int(w * 0.855)
        draw.rectangle([wl_x, y0, x1 - 1, y1 - 1], fill=OBSIDIAN_NAVY + (255,))
        gold_poly = [
            (wl_x, y0 + int(h * 0.14)),
            (wl_x + int((x1 - wl_x) * 0.25), y0 + int(h * 0.14)),
            (x1 - 1, y0 + int(h * 0.72)),
            (x1 - 1, y0 + int(h * 0.90)),
        ]
        draw.polygon(gold_poly, fill=CHAMPAGNE_GOLD + (255,))
        draw.line([gold_poly[0], gold_poly[3]], fill=GOLD_LIGHT + (255,), width=2)
        draw.rectangle([wl_x, y0, x1 - 1, y0 + int(h * 0.13)], fill=CHROME_LIGHT + (255,))
        if is_top:
            draw.line([(wl_x, y0), (wl_x, y1 - 1)], fill=CHAMPAGNE_GOLD + (255,), width=2)


def _paint_tail_fin_livery(atlas: TextureAtlas) -> None:
    x0, y0, x1, y1 = atlas.region_px("TAIL_FIN")
    w, h = x1 - x0, y1 - y0
    draw = atlas.draw

    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        shade = int(10 * (1.0 - vt) - 8 * vt)
        draw.line([(x0, py), (x1 - 1, py)], fill=_shade_rgb(OBSIDIAN_NAVY, shade))

    # Sweeping lower-forward pearl-white triangular sweep matching rising fuselage cheatline
    draw.polygon([(x0, y1 - 1), (x0 + int(w * 0.34), y1 - 1), (x0, y0 + int(h * 0.54))], fill=PEARL_WHITE + (255,))

    # Twin sweeping champagne-gold executive ribbons
    gold_1 = [
        (x0 + int(w * 0.12), y1 - 1),
        (x0 + int(w * 0.25), y1 - 1),
        (x0 + int(w * 0.88), y0 + int(h * 0.18)),
        (x0 + int(w * 0.72), y0 + int(h * 0.18)),
    ]
    draw.polygon(gold_1, fill=CHAMPAGNE_GOLD + (255,))
    draw.line([gold_1[0], gold_1[3]], fill=GOLD_LIGHT + (255,), width=3)

    gold_2 = [
        (x0 + int(w * 0.31), y1 - 1),
        (x0 + int(w * 0.36), y1 - 1),
        (x0 + int(w * 0.96), y0 + int(h * 0.24)),
        (x0 + int(w * 0.91), y0 + int(h * 0.24)),
    ]
    draw.polygon(gold_2, fill=GOLD_LIGHT + (255,))

    # Stylized gold wing crest emblem
    cx = x0 + int(w * 0.50)
    cy = y0 + int(h * 0.34)
    draw.polygon([(cx - 42, cy + 8), (cx + 12, cy - 18), (cx + 50, cy - 8), (cx + 4, cy - 2)], fill=GOLD_LIGHT + (255,))
    draw.polygon([(cx - 34, cy + 16), (cx + 14, cy - 2), (cx + 44, cy + 5), (cx + 2, cy + 10)], fill=CHAMPAGNE_GOLD + (255,))

    # Brushed chrome anti-ice leading edge strip
    draw.rectangle([x0, y0, x0 + int(w * 0.085), y1 - 1], fill=CHROME_LIGHT + (255,))
    draw.line([(x0 + int(w * 0.085), y0), (x0 + int(w * 0.085), y1 - 1)], fill=(62, 74, 92, 255), width=2)

    # Rudder hinge seam
    rx = x0 + int(w * 0.72)
    draw.line([(rx, y0), (rx, y1 - 1)], fill=(18, 24, 34, 255), width=3)


def _paint_hstab_livery(atlas: TextureAtlas) -> None:
    atlas.paint_hstab(base_rgb=WING_SILVER)
    x0, y0, x1, y1 = atlas.region_px("HSTAB")
    w, h = x1 - x0, y1 - y0
    draw = atlas.draw
    tip_x = x1 - int(w * 0.12)
    draw.rectangle([tip_x, y0 + int(h * 0.14), x1 - 1, y1 - 1], fill=OBSIDIAN_NAVY + (255,))
    draw.line([(tip_x, y0 + int(h * 0.14)), (tip_x, y1 - 1)], fill=CHAMPAGNE_GOLD + (255,), width=3)


def _paint_nacelle_livery(atlas: TextureAtlas) -> None:
    """Custom Rolls-Royce BR725 nacelle wrap strictly clamped to NACELLE bounds."""
    atlas.paint_nacelle(cowl_rgb=PEARL_WHITE, accent_rgb=None, lip_u=0.17, exhaust_u=0.73)
    x0, y0, x1, y1 = atlas.region_px("NACELLE")
    w, h = x1 - x0, y1 - y0
    draw = atlas.draw

    lip_x = x0 + int(w * 0.17)
    exh_x = x0 + int(w * 0.73)

    # Gleaming wide polished-chrome lip highlight
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        sheen = int(28 * math.sin(vt * math.pi * 2.0 + 0.6))
        draw.line([(x0, py), (lip_x, py)], fill=_shade_rgb((224, 230, 238), sheen))

    # Sweeping obsidian-navy + champagne-gold longitudinal bands clamped strictly inside [y0, y1-1]
    for vc in (0.0, 0.50, 1.0):
        cy = y0 + int(h * vc)
        for dy0, dy1, col in (
            (-22, 22, OBSIDIAN_NAVY),
            (-28, -23, CHAMPAGNE_GOLD),
            (23, 28, CHAMPAGNE_GOLD),
        ):
            ry0 = max(y0, cy + dy0)
            ry1 = min(y1 - 1, cy + dy1)
            if ry0 <= ry1:
                draw.rectangle([lip_x + 4, ry0, exh_x - 6, ry1], fill=col + (255,))

    # Crisp dark thrust-reverser parting line + intake warning triangles
    draw.line([(lip_x, y0), (lip_x, y1 - 1)], fill=(68, 80, 96, 255), width=2)
    rev_x = lip_x + int((exh_x - lip_x) * 0.66)
    draw.line([(rev_x, y0), (rev_x, y1 - 1)], fill=(60, 70, 84, 255), width=2)
    for v_side in (0.25, 0.75):
        ty = y0 + int(h * v_side)
        tx = lip_x + 18
        draw.polygon([(tx, ty - 7), (tx + 12, ty), (tx, ty + 7)], fill=(208, 38, 42, 255))


def _paint_extra_detail_livery(atlas: TextureAtlas) -> None:
    atlas.paint_extra_detail(belly_rgb=METALLIC_SILVER, primary_rgb=OBSIDIAN_NAVY)
    x0, y0, x1, y1 = atlas.region_px("EXTRA_DETAIL")
    w, h = x1 - x0, y1 - y0
    draw = atlas.draw

    # Keep [0.00..0.71] 100% spotless metallic silver for belly fairing & gear bay doors!
    draw.rectangle([x0, y0, x0 + int(w * 0.71), y1 - 1], fill=METALLIC_SILVER + (255,))
    for px in range(x0, x0 + int(w * 0.71), 32):
        draw.line([(px, y0), (px, y1 - 1)], fill=_shade_rgb(METALLIC_SILVER, -14), width=1)

    # [0.72..0.99, 0.04..0.48]: Dedicated crisp right-reading `N650GA` decal patch on pearl white!
    rx0, ry0 = x0 + int(w * 0.72), y0 + int(h * 0.04)
    rx1, ry1 = x0 + int(w * 0.99), y0 + int(h * 0.48)
    draw.rectangle([rx0, ry0, rx1, ry1], fill=_shade_rgb(PEARL_WHITE, 2))
    font_reg = _load_font(26)
    draw.text((rx0 + 10, ry0 + 10), "N650GA", fill=OBSIDIAN_NAVY + (255,), font=font_reg)
    draw.line([(rx0 + 8, ry1 - 6), (rx1 - 8, ry1 - 6)], fill=CHAMPAGNE_GOLD + (255,), width=3)

    # [0.72..0.88, 0.54..0.98]: Obsidian-navy swatch for T-tail bullet fairing & antennas
    draw.rectangle([x0 + int(w * 0.72), y0 + int(h * 0.54), x0 + int(w * 0.88), y1 - 1], fill=OBSIDIAN_NAVY + (255,))

    # [0.89..0.99, 0.54..0.98]: Champagne-gold trim swatch
    draw.rectangle([x0 + int(w * 0.89), y0 + int(h * 0.54), x1 - 1, y1 - 1], fill=CHAMPAGNE_GOLD + (255,))


# ---------------------------------------------------------------------------
# Custom Fuselage Lofting (with non-mirrored right-reading `N650GA` decals!)
# ---------------------------------------------------------------------------

def _loft_g650_fuselage(
    mesh: MeshBuilder,
    z_stations: List[float],
    atlas: TextureAtlas,
    n_seg: int = 36,
) -> None:
    zs = sorted(z_stations, reverse=True)
    z_span = max(1e-4, Z_NOSE - Z_TAIL_CONE)
    thetas = [(2.0 * math.pi * i) / n_seg for i in range(n_seg)]
    rings: List[List[Vec3]] = [
        [eval_fuselage_point(fuselage_profile, z, th) for th in thetas]
        for z in zs
    ]

    # Exact aft cabin flank registration band (right behind last oval window, ahead of nacelles!)
    z_reg_hi = -1.45
    z_reg_lo = -2.45

    for ri in range(len(zs) - 1):
        z0, z1 = zs[ri], zs[ri + 1]
        z_mid = 0.5 * (z0 + z1)
        su0 = (Z_NOSE - z0) / z_span
        su1 = (Z_NOSE - z1) / z_span
        r0, r1 = rings[ri], rings[ri + 1]
        c_mid = (0.0, 0.5 * (fuselage_profile(z0)[0] + fuselage_profile(z1)[0]), z_mid)
        for si in range(n_seg):
            sj = (si + 1) % n_seg
            th0 = thetas[si]
            th1 = thetas[sj]
            th_mid = (2.0 * math.pi * (si + 0.5)) / n_seg
            if th_mid > math.pi:
                th_mid -= 2.0 * math.pi

            if fuselage_cutout(z_mid, th_mid):
                continue

            p00, p01 = r0[si], r0[sj]
            p11, p10 = r1[sj], r1[si]
            f_mid = (
                (p00[0] + p01[0] + p11[0] + p10[0]) * 0.25,
                (p00[1] + p01[1] + p11[1] + p10[1]) * 0.25,
                (p00[2] + p01[2] + p11[2] + p10[2]) * 0.25,
            )
            hint = _v_sub(f_mid, c_mid)

            # Check if this quad lies inside the crisp right-reading `N650GA` decal strip on EITHER flank
            in_reg_z = (z_reg_lo <= z_mid <= z_reg_hi)
            in_port_reg = in_reg_z and (0.02 <= th_mid <= 0.34)
            in_stbd_reg = in_reg_z and ((math.pi - 0.34) <= th_mid <= (math.pi - 0.02))
            if in_port_reg or in_stbd_reg:
                # Local u in [0..1] ALWAYS oriented left-to-right viewed from outside each flank!
                if in_port_reg:
                    lu0 = (z_reg_hi - z0) / (z_reg_hi - z_reg_lo)
                    lu1 = (z_reg_hi - z1) / (z_reg_hi - z_reg_lo)
                    lv0 = (0.34 - th0) / 0.32
                    lv1 = (0.34 - th1) / 0.32
                else:
                    lu0 = (z0 - z_reg_lo) / (z_reg_hi - z_reg_lo)
                    lu1 = (z1 - z_reg_lo) / (z_reg_hi - z_reg_lo)
                    lv0 = (th0 - (math.pi - 0.34)) / 0.32
                    lv1 = (th1 - (math.pi - 0.34)) / 0.32
                # Map into EXTRA_DETAIL [0.72..0.99, 0.04..0.48]
                u0_d = 0.72 + 0.27 * max(0.0, min(1.0, lu0))
                u1_d = 0.72 + 0.27 * max(0.0, min(1.0, lu1))
                v0_d = 0.04 + 0.44 * max(0.0, min(1.0, lv0))
                v1_d = 0.04 + 0.44 * max(0.0, min(1.0, lv1))
                uvs = [
                    atlas.uv_point("EXTRA_DETAIL", u0_d, v0_d),
                    atlas.uv_point("EXTRA_DETAIL", u0_d, v1_d),
                    atlas.uv_point("EXTRA_DETAIL", u1_d, v1_d),
                    atlas.uv_point("EXTRA_DETAIL", u1_d, v0_d),
                ]
            else:
                sv0 = 0.5 - 0.5 * math.sin(th0)
                sv1 = 0.5 - 0.5 * math.sin(th1)
                uvs = [
                    atlas.uv_point("FUSE_SIDE", su0, sv0),
                    atlas.uv_point("FUSE_SIDE", su0, sv1),
                    atlas.uv_point("FUSE_SIDE", su1, sv1),
                    atlas.uv_point("FUSE_SIDE", su1, sv0),
                ]
            mesh.add_quad(p00, p01, p11, p10, uvs, outward_hint=hint)

    mesh._cap_ring(rings[0], rings[1], atlas.sub_uv("FUSE_SIDE", 0.0, 0.44, 0.03, 0.56))
    mesh._cap_ring(rings[-1], rings[-2], atlas.sub_uv("FUSE_SIDE", 0.96, 0.44, 1.0, 0.56))


# ---------------------------------------------------------------------------
# Scale-Matched 3D Cockpit Interior + Curved 4-Pane Wraparound Windshield
# ---------------------------------------------------------------------------

def _build_g650_cockpit_and_windshield(model: ModelBuilder, atlas: TextureAtlas) -> None:
    """
    Build a sleek executive-jet cockpit interior that fits 100% inside the G650 nose
    and seal the exact cutout opening with a curved 4-pane panoramic windshield!
    """
    body = model.get_bone("fuselage")
    glow = model.get_bone("cockpit_glow")
    glass = model.get_bone("glass")

    uv_dark = atlas.sub_uv("COCKPIT_INT", 0.56, 0.12, 0.94, 0.88)
    uv_seat = atlas.sub_uv("COCKPIT_INT", 0.08, 0.12, 0.44, 0.88)
    uv_glow = atlas.uv_box("COCKPIT_GLOW")
    uv_frame = atlas.sub_uv("COCKPIT_INT", 0.58, 0.16, 0.92, 0.84)
    uv_metal = atlas.uv_box("GEAR_METAL")

    # 1. Compact flight-deck floor, aft bulkhead & low glare shield (100% inside outer skin!)
    y_floor = 1.38
    z_front = 5.10
    z_back = 4.18
    hw = 0.44
    body.add_box(-hw, y_floor - 0.06, z_back, hw, y_floor, z_front, uv_dark)
    body.add_box(-0.50, y_floor, z_back - 0.08, 0.50, 2.00, z_back, uv_dark)
    # Main instrument panel & sleek low glare shield tucked right behind nose sill
    y_dash = 1.66
    z_panel = 4.86
    body.add_box(-0.36, y_floor, z_panel, 0.36, y_dash, z_front, uv_dark)
    body.add_box(-0.40, y_dash, z_panel - 0.08, 0.40, y_dash + 0.04, z_front - 0.02, uv_dark)

    # Crisp glowing glass-cockpit PFD / ND / EICAS avionics display bar (visible through windshield!)
    glow.add_quad(
        (-0.34, 1.50, z_panel - 0.01),
        (0.34, 1.50, z_panel - 0.01),
        (0.34, 1.65, z_panel - 0.05),
        (-0.34, 1.65, z_panel - 0.05),
        uv_glow,
        outward_hint=(0.0, 0.25, -1.0),
        double_sided=True,
    )

    # Center throttle pedestal
    body.add_box(-0.08, y_floor, 4.38, 0.08, 1.54, z_panel, uv_dark)
    for lx in (-0.035, 0.035):
        body.add_tube((lx, 1.54, 4.68), (lx, 1.62, 4.74), 0.014, 0.014, uv_metal, segments=6)

    # Captain & First Officer executive leather seats (100% enclosed inside curved brow!)
    seat_z = 4.46
    for sx in (0.22, -0.22):
        body.add_box(sx - 0.13, 1.46, seat_z - 0.12, sx + 0.13, 1.54, seat_z + 0.12, uv_seat)
        body.add_box(sx - 0.12, 1.52, seat_z - 0.15, sx + 0.12, 1.82, seat_z - 0.08, uv_seat)
        body.add_box(sx - 0.085, 1.82, seat_z - 0.14, sx + 0.085, 1.94, seat_z - 0.08, uv_seat)
        # Compact control yoke
        body.add_tube((sx, y_floor, 4.72), (sx, 1.64, 4.72), 0.016, 0.014, uv_dark, segments=6)
        body.add_box(sx - 0.08, 1.62, 4.70, sx + 0.08, 1.66, 4.74, uv_dark)

    # 2. Curved 4-Pane Panoramic Wraparound Windshield matching exact fuselage cutout!
    panes = 4
    th_start = WS_THETA_BOT
    th_end = math.pi - WS_THETA_BOT
    z_steps = 4
    th_steps_per_pane = 3
    total_th_steps = panes * th_steps_per_pane

    def ws_pt(u_z: float, u_th: float, off: float) -> Vec3:
        th = th_start + (th_end - th_start) * u_th
        zf, zb = _ws_z_bounds_at_theta(th)
        z = zf + (zb - zf) * u_z
        return eval_fuselage_point(fuselage_profile, z, th, offset=off)

    # Translucent curved blue-tinted sapphire glass surface (slightly proud of cutout seam)
    for iz in range(z_steps):
        uz0, uz1 = iz / z_steps, (iz + 1) / z_steps
        for it in range(total_th_steps):
            ut0, ut1 = it / total_th_steps, (it + 1) / total_th_steps
            p00 = ws_pt(uz0, ut0, 0.008)
            p10 = ws_pt(uz0, ut1, 0.008)
            p11 = ws_pt(uz1, ut1, 0.008)
            p01 = ws_pt(uz1, ut0, 0.008)
            th_m = th_start + (th_end - th_start) * (0.5 * (ut0 + ut1))
            hint = (math.cos(th_m), 0.65, 0.65)
            uvs = [
                atlas.uv_point("GLASS", ut0, 1.0 - uz0),
                atlas.uv_point("GLASS", ut1, 1.0 - uz0),
                atlas.uv_point("GLASS", ut1, 1.0 - uz1),
                atlas.uv_point("GLASS", ut0, 1.0 - uz1),
            ]
            glass.add_quad(p00, p10, p11, p01, uvs, outward_hint=hint, double_sided=True)

    # Sleek anodized 3D structural frame mullions (top brow, bottom sill, and 5 pane posts)
    r_bar = 0.022
    for uz_bar in (0.0, 1.0):
        for it in range(total_th_steps):
            body.add_tube(ws_pt(uz_bar, it / total_th_steps, 0.015), ws_pt(uz_bar, (it + 1) / total_th_steps, 0.015), r_bar, r_bar, uv_frame, segments=6)

    for pi in range(panes + 1):
        ut_post = pi / panes
        for iz in range(z_steps):
            body.add_tube(ws_pt(iz / z_steps, ut_post, 0.015), ws_pt((iz + 1) / z_steps, ut_post, 0.015), r_bar * 0.85, r_bar * 0.85, uv_frame, segments=6)


# ---------------------------------------------------------------------------
# Additional Iconic Gulfstream G650 3D Micro-Details
# ---------------------------------------------------------------------------

def _build_t_tail_bullet_fairing(mesh: MeshBuilder, atlas: TextureAtlas) -> None:
    """Streamlined aerodynamic teardrop bullet fairing at the T-tail junction."""
    uv_navy = atlas.sub_uv("EXTRA_DETAIL", 0.73, 0.56, 0.87, 0.94)
    uv_gold = atlas.sub_uv("EXTRA_DETAIL", 0.90, 0.56, 0.98, 0.94)
    uv_cone = atlas.sub_uv("NACELLE", 0.82, 0.10, 0.96, 0.90)

    cy = 3.76
    profile = [
        (-5.16, 0.036, 0.036),
        (-5.30, 0.100, 0.095),
        (-5.58, 0.152, 0.136),
        (-6.12, 0.162, 0.145),
        (-6.64, 0.134, 0.122),
        (-6.98, 0.084, 0.080),
        (-7.16, 0.032, 0.032),
    ]
    n_seg = 16
    rings: List[List[Vec3]] = [
        [(math.cos(2.0 * math.pi * i / n_seg) * rx, cy + math.sin(2.0 * math.pi * i / n_seg) * ry, z) for i in range(n_seg)]
        for z, rx, ry in profile
    ]

    def uv_fn(ri: int, si: int, n_r: int, n_s: int):
        if ri == n_r - 1:
            return uv_cone
        if ri == 2 and si in (0, n_s // 2 - 1, n_s // 2, n_s - 1):
            return uv_gold
        return uv_navy

    mesh.add_loft(rings, uv_fn, closed_ring=True, cap_start=uv_navy, cap_end=uv_cone)


def _build_antennas_and_strakes(mesh: MeshBuilder, atlas: TextureAtlas) -> None:
    """Subtle VHF blade antennas, SATCOM dorsal hump fairing, ventral strake & pitot probes."""
    uv_white = atlas.sub_uv("FUSE_SIDE", 0.35, 0.08, 0.45, 0.16)
    uv_navy = atlas.sub_uv("EXTRA_DETAIL", 0.73, 0.56, 0.87, 0.94)
    uv_metal = atlas.uv_box("GEAR_METAL")

    # Sleek dorsal SATCOM radome bump on upper cabin crown
    sat_rings = []
    for z, rx, ry in (
        (1.05, 0.05, 0.02),
        (0.70, 0.18, 0.085),
        (0.05, 0.21, 0.105),
        (-0.55, 0.16, 0.075),
        (-0.88, 0.04, 0.02),
    ):
        sat_rings.append([
            (math.cos(math.pi * i / 8) * rx, 2.22 + math.sin(math.pi * i / 8) * ry, z)
            for i in range(9)
        ])
    mesh.add_loft(sat_rings, lambda *_: uv_white, closed_ring=False)

    # Dorsal & ventral swept VHF blade antennas
    for y_base, z_f, z_b, h, uv in (
        (2.24, 2.75, 2.40, 0.20, uv_white),
        (2.20, -1.65, -1.96, 0.18, uv_navy),
        (0.88, 2.95, 2.66, -0.14, uv_white),
    ):
        mesh.add_quad(
            (0.0, y_base, z_f),
            (0.0, y_base + h, z_f - 0.14),
            (0.0, y_base + h, z_b - 0.08),
            (0.0, y_base, z_b),
            uv,
            outward_hint=(1.0, 0.0, 0.0),
            double_sided=True,
        )

    # Twin nose pitot probes
    for side in (1.0, -1.0):
        px = side * 0.44
        mesh.add_tube((px, 1.38, 5.75), (px + side * 0.08, 1.38, 5.75), 0.014, 0.012, uv_metal, segments=6)
        mesh.add_tube((px + side * 0.08, 1.38, 5.75), (px + side * 0.08, 1.38, 5.90), 0.012, 0.008, uv_metal, segments=6)

    # Compact ventral tail skid bumper / aerodynamic strake
    mesh.add_box(-0.025, 1.08, -4.45, 0.025, 1.26, -3.55, uv_navy)


# ---------------------------------------------------------------------------
# Main Builder Entry Point
# ---------------------------------------------------------------------------

def build() -> None:
    atlas = TextureAtlas()
    paint_g650_atlas(atlas)

    model = ModelBuilder(AIRCRAFT_ID)
    body = model.add_bone("fuselage", (0.0, 0.0, 0.0))

    # 1. High-resolution sculpted fuselage (46 dense Z-stations x 36 radial segments)
    z_stations: List[float] = [
        6.80, 6.76, 6.68, 6.56, 6.40, 6.22, 6.02, 5.80, 5.58,
        5.38, 5.22, 5.06, 4.90, 4.74, 4.58, 4.46, 4.30, 4.10,
        3.82, 3.45, 3.05, 2.60, 2.10, 1.60, 1.10, 0.60, 0.10,
        -0.40, -0.90, -1.45, -1.95, -2.45, -2.90, -3.35, -3.80,
        -4.25, -4.70, -5.15, -5.60, -6.00, -6.36, -6.70,
    ]
    _loft_g650_fuselage(body, z_stations, atlas, n_seg=36)

    # 2. Scale-matched 3D Cockpit Interior + Curved 4-Pane Panoramic Windshield
    _build_g650_cockpit_and_windshield(model, atlas)

    # 3. Low-Mounted Swept Supercritical Wings + Blended Winglets (true airfoil thickness!)
    # Note: `_supercritical_airfoil_coords` peaks at yt ~ 0.20, so ht=0.52 -> ~0.10m half-thickness.
    wing_stations = [
        (0.54, 0.96, 1.56, -1.42, 0.54, 0.024, 1.5),
        (1.48, 1.03, 0.94, -1.58, 0.45, 0.023, 1.1),
        (2.45, 1.11, 0.30, -1.78, 0.37, 0.022, 0.6),
        (3.60, 1.21, -0.46, -2.14, 0.29, 0.020, 0.0),
        (4.80, 1.32, -1.26, -2.52, 0.22, 0.018, -0.6),
        (5.90, 1.43, -2.00, -2.90, 0.17, 0.016, -1.2),
        (6.28, 1.48, -2.26, -3.04, 0.15, 0.014, -1.4),
    ]
    winglet_stations = [
        (6.54, 1.58, -2.44, -3.14, 0.13, 0.011, -1.5),
        (6.74, 1.78, -2.62, -3.25, 0.11, 0.008, -1.6),
        (6.88, 2.08, -2.82, -3.36, 0.09, 0.004, -1.6),
        (6.96, 2.48, -3.04, -3.48, 0.07, 0.000, -1.6),
    ]
    loft_airfoil_wing(
        body,
        wing_stations,
        atlas,
        mirror_x=True,
        airfoil_pts=20,
        top_region="WING_TOP",
        bot_region="WING_BOT",
        cap_tip=True,
        winglet_stations=winglet_stations,
    )

    # Smooth Karman wingbox-to-fuselage belly fairing
    build_belly_fairing(
        body,
        atlas,
        z_front=1.90,
        z_back=-1.82,
        y_top=1.22,
        y_bot=0.72,
        half_width=0.92,
    )

    # 3 teardrop flap-track canoes per wing
    build_flap_canoes(
        body,
        atlas,
        canoe_specs=[
            (1.92, 0.96, -1.20, -2.14, 0.078),
            (3.18, 1.09, -1.62, -2.46, 0.066),
            (4.36, 1.21, -2.02, -2.74, 0.056),
        ],
        mirror_x=True,
    )

    # Hinged outboard ailerons (`aileron_left`, `aileron_right`)
    build_ailerons(
        model,
        atlas,
        inboard=(4.78, 1.32, -2.46, -2.82, 0.095),
        outboard=(6.08, 1.45, -2.86, -3.14, 0.070),
    )

    # 4. High-Mounted Swept T-Tail + Dorsal Spine Fillet + Bullet Fairing + Rudder + Elevator
    build_tail_fin(
        model,
        atlas,
        sections=[
            (1.94, -4.08, -6.36, 0.46),
            (2.58, -4.64, -6.64, 0.39),
            (3.24, -5.22, -6.92, 0.32),
            (3.84, -5.74, -7.20, 0.25),
        ],
        rudder_hinge_frac=0.72,
        dorsal_fillet=(2.04, -2.70, -4.35, 0.44, 0.38),
        livery_stripe=False,
    )
    build_hstab(
        model,
        atlas,
        sections=[
            (0.00, 3.74, -5.54, -6.82, 0.24),
            (0.95, 3.71, -5.94, -6.96, 0.19),
            (1.90, 3.68, -6.32, -7.08, 0.15),
            (2.74, 3.64, -6.66, -7.20, 0.11),
        ],
        elevator_hinge_frac=0.70,
    )
    _build_t_tail_bullet_fairing(body, atlas)

    # 5. Twin Rear-Fuselage Rolls-Royce BR725 Turbofans (no coplanar livery band!)
    for fan_idx, side in ((0, 1.0), (1, -1.0)):
        build_turbofan_nacelle(
            model,
            atlas,
            fan_index=fan_idx,
            cx=side * 1.14,
            cy=1.82,
            z_front=-2.45,
            z_back=-4.28,
            radius=0.41,
            pylon_target=(side * 0.42, 1.72, -3.35),
            chevrons=0,
            livery_band=False,
            segments=28,
        )

    # 6. Additional authentic micro-details (SATCOM dome, blade antennas, pitot tubes, tail strake)
    _build_antennas_and_strakes(body, atlas)

    # 7. Retractable dual-wheel nose & main landing gear strictly touching Y = 0.0
    build_landing_gear(
        model,
        atlas,
        nose_spec={
            "z": 4.72,
            "top_y": 1.00,
            "wheel_r": 0.21,
            "wheel_w": 0.11,
            "track": 0.15,
            "strut_r": 0.056,
        },
        main_specs=[
            {
                "side": 1,
                "x": 1.24,
                "z": -0.32,
                "top_y": 0.96,
                "wheel_r": 0.265,
                "wheel_w": 0.135,
                "track": 0.20,
                "strut_r": 0.068,
                "rows": 1,
                "cols": 2,
            },
            {
                "side": -1,
                "x": 1.24,
                "z": -0.32,
                "top_y": 0.96,
                "wheel_r": 0.265,
                "wheel_w": 0.135,
                "track": 0.20,
                "strut_r": 0.068,
                "rows": 1,
                "cols": 2,
            },
        ],
        bay_doors=True,
    )

    # 8. Crisp Emissive Navigation Lights & Anti-Collision Strobe Beacons
    build_lights(
        model,
        atlas,
        port_tip=(6.97, 2.48, -3.22),
        stbd_tip=(-6.97, 2.48, -3.22),
        tail_pos=(0.0, 3.76, -7.17),
        dorsal_beacon=(0.0, 2.27, 1.35),
        ventral_beacon=(0.0, 0.70, 0.20),
        size=0.044,
    )

    bb_path, tex_path, quads = model.save(atlas)

    xs, ys, zs = [], [], []
    for _, meshes in model._bones.values():
        for m in meshes:
            for vx, vy, vz in m.vertices.values():
                xs.append(vx / 16.0)
                ys.append(vy / 16.0)
                zs.append(vz / 16.0)
    print(
        f"[{AIRCRAFT_ID}] Saved {bb_path.name} & {tex_path.name} | "
        f"quads={quads} | L={max(zs)-min(zs):.2f}m (z:{min(zs):.2f}..{max(zs):.2f}) | "
        f"W={max(xs)-min(xs):.2f}m (x:{min(xs):.2f}..{max(xs):.2f}) | "
        f"H={max(ys):.2f}m | minY={min(ys):+.3f}m"
    )

    # 9. Flight Config JSON: 2 cockpit + 8 executive club seats (10 total)
    seats: List[Vec3] = [
        (0.32, 1.48, 4.18),   # Pilot (cameraZoom=20.5 >= (4.18 - (-7.20)) + 8.0 = 19.38)
        (-0.32, 1.48, 4.18),  # Co-pilot
        (0.42, 1.38, 2.75),   # Club row 1 port
        (-0.42, 1.38, 2.75),  # Club row 1 starboard
        (0.42, 1.38, 1.55),   # Club row 2 port
        (-0.42, 1.38, 1.55),  # Club row 2 starboard
        (0.42, 1.38, 0.35),   # Club row 3 port
        (-0.42, 1.38, 0.35),  # Club row 3 starboard
        (0.42, 1.38, -0.85),  # Club row 4 port
        (-0.42, 1.38, -0.85), # Club row 4 starboard
    ]

    bounding_boxes = [
        {"width": 1.35, "height": 1.35, "x": 0.0, "y": 1.42, "z": 5.60},
        {"width": 1.55, "height": 1.50, "x": 0.0, "y": 1.52, "z": 3.40},
        {"width": 1.55, "height": 1.50, "x": 0.0, "y": 1.52, "z": 0.90},
        {"width": 1.55, "height": 1.50, "x": 0.0, "y": 1.52, "z": -1.50},
        {"width": 1.35, "height": 1.35, "x": 0.0, "y": 1.72, "z": -3.80},
        {"width": 1.00, "height": 2.20, "x": 0.0, "y": 2.95, "z": -6.00},
        {"width": 5.20, "height": 0.50, "x": 0.0, "y": 3.72, "z": -6.50},
        {"width": 0.95, "height": 0.95, "x": 1.14, "y": 1.82, "z": -3.35},
        {"width": 0.95, "height": 0.95, "x": -1.14, "y": 1.82, "z": -3.35},
        {"width": 2.40, "height": 0.55, "x": 2.10, "y": 1.10, "z": -0.60},
        {"width": 2.40, "height": 0.55, "x": 4.40, "y": 1.30, "z": -1.80},
        {"width": 2.00, "height": 0.70, "x": 6.20, "y": 1.65, "z": -2.75},
        {"width": 2.40, "height": 0.55, "x": -2.10, "y": 1.10, "z": -0.60},
        {"width": 2.40, "height": 0.55, "x": -4.40, "y": 1.30, "z": -1.80},
        {"width": 2.00, "height": 0.70, "x": -6.20, "y": 1.65, "z": -2.75},
    ]

    trails = [
        {"x": 1.14, "y": 1.82, "z": -4.42, "size": 0.30, "rotate": 0.0, "gray": 0.95, "length": 48},
        {"x": -1.14, "y": 1.82, "z": -4.42, "size": 0.30, "rotate": 0.0, "gray": 0.95, "length": 48},
        {"x": 6.96, "y": 2.50, "z": -3.48, "size": 0.12, "rotate": 0.0, "gray": 1.0, "length": 34},
        {"x": -6.96, "y": 2.50, "z": -3.48, "size": 0.12, "rotate": 0.0, "gray": 1.0, "length": 34},
    ]

    json_path = write_aircraft_json(
        AIRCRAFT_ID,
        seats=seats,
        bounding_boxes=bounding_boxes,
        trails=trails,
    )
    print(f"[{AIRCRAFT_ID}] Saved {json_path.name} ({len(seats)} seats, {len(bounding_boxes)} boxes, {len(trails)} trails)")


if __name__ == "__main__":
    build()
