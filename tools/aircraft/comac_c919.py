#!/usr/bin/env python3
"""
High-craft 3D model, 1024x1024 COMAC First-Flight Demo livery atlas, and
compact tactical flight-data builder for COMAC C919 (`comac_c919`).

Scale targets (aligned with AirlinerSpec.COMAC_C919):
  - Length:   17.50m (z: +8.75 .. -8.75)
  - Wingspan: 16.10m (x: -8.05 .. +8.05, blended winglets)
  - Height:    5.30m (fin tip)
  - Ground:    Y = 0.0 (dual-wheel nose & main gear tires)
  - Engines:   Twin CFM LEAP-1C at cx=+-2.70, cy=1.15, z_front=+2.54, z_back=+0.50
  - Main gear: x=+-1.85, z=-0.90
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import List, Tuple

from PIL import ImageDraw

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools.aircraft_kit import (
    ModelBuilder,
    RGB,
    TEX_SIZE,
    TextureAtlas,
    UV_SIZE,
    Vec3,
    _lerp_rgb,
    _shade_rgb,
    _v_sub,
    build_ailerons,
    build_belly_fairing,
    build_cockpit_interior,
    build_flap_canoes,
    build_hstab,
    build_landing_gear,
    build_lights,
    build_tail_fin,
    build_turbofan_nacelle,
    build_windshield,
    clamp_uv,
    eval_fuselage_point,
    loft_airfoil_wing,
    write_aircraft_json,
)

AIRCRAFT_ID = "comac_c919"

# ---------------------------------------------------------------------------
# Authentic COMAC C919 First-Flight Demo Livery Palette
# ---------------------------------------------------------------------------
COMAC_WHITE: RGB = (244, 247, 251)
COMAC_BELLY: RGB = (192, 200, 212)
COMAC_BLUE: RGB = (0, 114, 206)        # #0072CE sky blue
COMAC_BLUE_DEEP: RGB = (0, 82, 168)    # subtle depth gradient
COMAC_GREEN: RGB = (0, 168, 89)        # #00A859 emerald green
COMAC_WING_GREY: RGB = (214, 220, 228)

# Fuselage longitudinal bounds
Z_NOSE = 8.75
Z_TAIL = -8.75
Z_SPAN = Z_NOSE - Z_TAIL  # 17.50m

# Windshield opening geometry (shared between fuselage cutout and glass/frame builder)
WS_Z_FRONT = 7.50
WS_Z_BACK = 6.32
WS_THETA_BOT = 0.24  # rad above horizontal (~13.8 deg)

# Dedicated non-mirrored 'C919' wordmark box occupying unused LIVERY_DYE+AFTERBURNER slots (256x128 px)
LOGO_PX = (256, 896, 512, 1024)
LOGO_Z_RANGE = (2.60, 4.95)       # Forward cabin flank right behind L1/R1 door
LOGO_SV_RANGE = (0.24, 0.37)      # Cleanly ABOVE cabin window line (v_center=0.46)


def _logo_uv_point(su: float, sv: float, pad_px: float = 3.0) -> Tuple[float, float]:
    x0, y0, x1, y1 = LOGO_PX
    scale = UV_SIZE / TEX_SIZE
    u0, u1 = (x0 + pad_px) * scale, (x1 - pad_px) * scale
    v0, v1 = (y0 + pad_px) * scale, (y1 - pad_px) * scale
    return (
        clamp_uv(u0 + (u1 - u0) * max(0.0, min(1.0, su))),
        clamp_uv(v0 + (v1 - v0) * max(0.0, min(1.0, sv))),
    )


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / max(1e-6, edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def c919_fuselage_profile(z: float) -> Tuple[float, float, float, float, float, float]:
    """
    Smooth plump modern narrowbody cross-section for COMAC C919.
    Returns (yc, rx, ry_top, ry_bot, top_exp, bot_exp).
    """
    rx_max = 0.90
    ry_top_max = 0.94
    ry_bot_max = 0.88
    yc_barrel = 2.22

    if z >= 5.95:
        # Plump rounded modern airliner nose (authentic C919 / A320neo fullness, zero pointy cone!)
        u = max(0.0, min(1.0, (Z_NOSE - z) / (Z_NOSE - 5.95)))  # 0=tip, 1=barrel
        rx = rx_max * (math.sin(u * math.pi * 0.5) ** 0.56)
        ry_top = ry_top_max * (math.sin(u * math.pi * 0.5) ** 0.62)
        ry_bot = ry_bot_max * (math.sin(u * math.pi * 0.5) ** 0.54)
        droop = 0.28 * ((1.0 - u) ** 1.55)
        yc = yc_barrel - droop
        top_exp = 2.0 + 0.14 * _smoothstep(0.35, 1.0, u)
        bot_exp = 2.0 + 0.12 * _smoothstep(0.30, 1.0, u)
        return (yc, max(0.055, rx), max(0.055, ry_top), max(0.055, ry_bot), top_exp, bot_exp)

    if z <= -3.65:
        # Swept upward empennage tailcone tapering to APU exhaust cone
        u = max(0.0, min(1.0, (z - Z_TAIL) / (-3.65 - Z_TAIL)))  # 0=tail tip, 1=barrel
        rx = rx_max * (u ** 0.68)
        ry_top = ry_top_max * (0.14 + 0.86 * (u ** 0.72))
        ry_bot = ry_bot_max * (0.10 + 0.90 * (u ** 0.58))
        upsweep = 0.44 * ((1.0 - u) ** 1.32)
        yc = yc_barrel + upsweep
        top_exp = 2.0 + 0.14 * _smoothstep(0.0, 0.7, u)
        bot_exp = 2.0 + 0.10 * _smoothstep(0.0, 0.7, u)
        return (yc, max(0.075, rx), max(0.075, ry_top), max(0.075, ry_bot), top_exp, bot_exp)

    return (yc_barrel, rx_max, ry_top_max, ry_bot_max, 2.14, 2.12)


def _windshield_cutout(z_mid: float, theta_mid: float) -> bool:
    """
    Matches `build_windshield`'s curved wraparound polygon so fuselage skin quads
    inside the glass opening are cleanly omitted, revealing the 3D cockpit interior.
    """
    if theta_mid < 0.0:
        return False
    th_center = math.pi * 0.5
    th_half_span = th_center - WS_THETA_BOT
    if abs(theta_mid - th_center) > th_half_span * 1.02:
        return False

    approx_cd = min(1.0, abs(theta_mid - th_center) / max(1e-4, th_half_span))
    z_f = WS_Z_FRONT - (WS_Z_FRONT - WS_Z_BACK) * 0.45 * (approx_cd ** 1.6)
    z_b = WS_Z_BACK - (WS_Z_FRONT - WS_Z_BACK) * 0.25 * (approx_cd ** 1.4)
    if not (z_b - 0.04 <= z_mid <= z_f + 0.04):
        return False
    u_z = max(0.0, min(1.0, (z_f - z_mid) / max(1e-4, z_f - z_b)))
    max_half = th_half_span * (1.0 - 0.42 * u_z)
    return abs(theta_mid - th_center) <= max_half + 0.02


def _loft_c919_fuselage(
    model: ModelBuilder,
    atlas: TextureAtlas,
    z_stations: List[float],
    n_seg: int = 32,
) -> None:
    """
    Loft the C919 fuselage with seamless FUSE_SIDE mapping AND crisp non-mirrored
    'C919' branding on both port (+X) and starboard (-X) forward upper flank panels,
    reading cleanly left-to-right from both sides with zero coplanar overlays.
    """
    mesh = model.get_bone("fuselage")
    zs = sorted(z_stations, reverse=True)
    thetas = [(2.0 * math.pi * i) / n_seg for i in range(n_seg)]
    rings = [
        [eval_fuselage_point(c919_fuselage_profile, z, th) for th in thetas]
        for z in zs
    ]

    lz0, lz1 = LOGO_Z_RANGE
    lsv0, lsv1 = LOGO_SV_RANGE

    for ri in range(len(zs) - 1):
        z0, z1 = zs[ri], zs[ri + 1]
        z_mid = 0.5 * (z0 + z1)
        su0 = (Z_NOSE - z0) / Z_SPAN
        su1 = (Z_NOSE - z1) / Z_SPAN
        r0, r1 = rings[ri], rings[ri + 1]
        c_mid = (0.0, 0.5 * (c919_fuselage_profile(z0)[0] + c919_fuselage_profile(z1)[0]), z_mid)

        for si in range(n_seg):
            sj = (si + 1) % n_seg
            th0 = thetas[si]
            th1 = thetas[sj]
            th_mid = (2.0 * math.pi * (si + 0.5)) / n_seg
            if th_mid > math.pi:
                th_mid -= 2.0 * math.pi

            if _windshield_cutout(z_mid, th_mid):
                continue

            p00, p01 = r0[si], r0[sj]
            p11, p10 = r1[sj], r1[si]
            f_mid = (
                (p00[0] + p01[0] + p11[0] + p10[0]) * 0.25,
                (p00[1] + p01[1] + p11[1] + p10[1]) * 0.25,
                (p00[2] + p01[2] + p11[2] + p10[2]) * 0.25,
            )
            hint = _v_sub(f_mid, c_mid)
            sv0 = 0.5 - 0.5 * math.sin(th0)
            sv1 = 0.5 - 0.5 * math.sin(th1)
            sv_mid = 0.5 * (sv0 + sv1)

            in_z_logo = (lz0 <= z_mid <= lz1) and (lz0 <= z1 + 0.01) and (z0 <= lz1 + 0.01)
            in_sv_logo = lsv0 <= sv_mid <= lsv1
            is_port_logo = in_z_logo and in_sv_logo and (0.0 <= th_mid <= 1.05)
            is_stbd_logo = in_z_logo and in_sv_logo and (th_mid >= math.pi - 1.05)

            if is_port_logo or is_stbd_logo:
                lu0 = (lz1 - z0) / (lz1 - lz0)
                lu1 = (lz1 - z1) / (lz1 - lz0)
                if is_stbd_logo:
                    lu0 = 1.0 - lu0
                    lu1 = 1.0 - lu1
                lv0 = (sv0 - lsv0) / (lsv1 - lsv0)
                lv1 = (sv1 - lsv0) / (lsv1 - lsv0)
                uvs = [
                    _logo_uv_point(lu0, lv0),
                    _logo_uv_point(lu0, lv1),
                    _logo_uv_point(lu1, lv1),
                    _logo_uv_point(lu1, lv0),
                ]
            else:
                uvs = [
                    atlas.uv_point("FUSE_SIDE", su0, sv0),
                    atlas.uv_point("FUSE_SIDE", su0, sv1),
                    atlas.uv_point("FUSE_SIDE", su1, sv1),
                    atlas.uv_point("FUSE_SIDE", su1, sv0),
                ]
            mesh.add_quad(p00, p01, p11, p10, uvs, outward_hint=hint)

    # Rounded nose cap and tail APU cap
    mesh._cap_ring(rings[0], rings[1], atlas.sub_uv("FUSE_SIDE", 0.0, 0.42, 0.025, 0.58))
    mesh._cap_ring(rings[-1], rings[-2], atlas.sub_uv("EXTRA_DETAIL", 0.80, 0.15, 0.96, 0.85))


# ---------------------------------------------------------------------------
# Custom Full-Color 1024x1024 COMAC C919 First-Flight Demo Livery Painting
# ---------------------------------------------------------------------------

def _fuse_white_shade(vt: float) -> RGB:
    """Pearl-white upper fuselage vertical cylindrical shading (used for seamless matching)."""
    hi = math.exp(-((vt - 0.22) / 0.16) ** 2) * 10.0
    ao = -max(0.0, (vt - 0.45) / 0.35) * 12.0
    rgba = _shade_rgb(COMAC_WHITE, int(hi + ao))
    return (rgba[0], rgba[1], rgba[2])


def _draw_block_c919(draw: ImageDraw.ImageDraw, x0: int, y0: int, w: int, h: int, color: Tuple[int, int, int, int]) -> None:
    """Draw crisp geometric 'C919' wordmark using vector strokes (zero external font dependency)."""
    pad_x = int(w * 0.08)
    pad_y = int(h * 0.14)
    gh = h - 2 * pad_y
    gw = w - 2 * pad_x
    slot = gw / 4.05
    stroke = max(4, int(gh * 0.16))

    def bx(i: float) -> int:
        return x0 + pad_x + int(slot * i)

    # 'C'
    draw.arc([bx(0.04), y0 + pad_y, bx(0.90), y0 + pad_y + gh], start=42, end=318, fill=color, width=stroke + 2)

    # '9' helper
    def draw_nine(ox_f: float) -> None:
        nx0, nx1 = bx(ox_f), bx(ox_f + 0.72)
        ny0, ny1 = y0 + pad_y + int(gh * 0.03), y0 + pad_y + gh - int(gh * 0.03)
        mid_y = (ny0 + ny1) // 2 + 2
        draw.ellipse([nx0, ny0, nx1, mid_y], outline=color, width=stroke)
        draw.line([(nx1 - stroke // 2, (ny0 + mid_y) // 2), (nx1 - stroke // 2, ny1)], fill=color, width=stroke)
        draw.line([(nx0 + int((nx1 - nx0) * 0.12), ny1 - stroke // 2), (nx1 - stroke // 2, ny1 - stroke // 2)], fill=color, width=stroke)

    draw_nine(1.10)

    # '1'
    ox1 = bx(2.14)
    draw.line([(ox1 + int(slot * 0.28), y0 + pad_y + int(gh * 0.03)), (ox1 + int(slot * 0.28), y0 + pad_y + gh - int(gh * 0.03))], fill=color, width=stroke)
    draw.line([(ox1 + int(slot * 0.04), y0 + pad_y + int(gh * 0.20)), (ox1 + int(slot * 0.28), y0 + pad_y + int(gh * 0.04))], fill=color, width=max(3, stroke - 2))

    draw_nine(2.74)


def _ribbon_y_fuse(u: float) -> Tuple[float, float, float]:
    """
    Shared sweeping curve for COMAC's signature blue + green double ribbons on FUSE_SIDE.
    Flows boldly from aft belly (u=0.54, v=0.88) upward seamlessly into the tail fin root.
    """
    t = max(0.0, min(1.0, (u - 0.54) / 0.46))
    ease = t * t * (1.82 - 0.82 * t)
    v_mid = 0.89 - 0.74 * ease
    w_blue = 0.036 + 0.145 * (t ** 1.12)
    w_green = 0.028 + 0.095 * (t ** 1.08)
    gap = 0.022 + 0.015 * t
    return (v_mid - gap - w_blue, v_mid, v_mid + gap + w_green)


def paint_c919_atlas(atlas: TextureAtlas) -> None:
    """Paint a silky-smooth, full-color 1024x1024 COMAC C919 First-Flight Demo Livery."""
    atlas.paint_defaults(
        primary_rgb=COMAC_BLUE,
        accent_rgb=COMAC_GREEN,
        fuselage_rgb=COMAC_WHITE,
        belly_rgb=COMAC_BELLY,
        wing_rgb=COMAC_WING_GREY,
        nacelle_rgb=COMAC_WHITE,
    )
    draw = atlas.draw

    # 1. Silky-smooth Fuselage side strip (`FUSE_SIDE`) with subtle blended panel seams (NO harsh dark grid!)
    x0, y0, x1, y1 = atlas.region_px("FUSE_SIDE")
    w, h = x1 - x0, y1 - y0
    belly_frac = 0.68
    belly_y = y0 + int(h * belly_frac)
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        if py < belly_y:
            col = _fuse_white_shade(vt) + (255,)
        else:
            bt = (py - belly_y) / max(1, y1 - belly_y)
            col = _shade_rgb(COMAC_BELLY, int(-20 * bt))
        draw.line([(x0, py), (x1 - 1, py)], fill=col)

    # Crisp subtle belly divider line
    draw.line([(x0, belly_y), (x1 - 1, belly_y)], fill=_shade_rgb(COMAC_BELLY, -22), width=2)

    # Ultra-subtle opaque-blended panel seams & micro rivets (never dark black!)
    step_x = w // 26
    for px in range(x0 + step_x, x1, step_x):
        draw.line([(px, y0), (px, belly_y - 1)], fill=(224, 230, 238, 255), width=1)
        draw.line([(px, belly_y + 1), (px, y1 - 1)], fill=(172, 180, 192, 255), width=1)
        for ry in range(y0 + 18, belly_y - 8, 22):
            draw.point((px - 2, ry), fill=(210, 217, 226, 255))
            draw.point((px + 2, ry), fill=(210, 217, 226, 255))
    for frac in (0.20, 0.36, 0.56):
        py = y0 + int(h * frac)
        draw.line([(x0, py), (x1 - 1, py)], fill=(229, 234, 242, 255), width=1)
    for frac in (0.78, 0.90):
        py = y0 + int(h * frac)
        draw.line([(x0, py), (x1 - 1, py)], fill=(174, 182, 194, 255), width=1)

    # Subtle forward sky-blue/emerald accent swoosh along the nose-gear lower chin
    chin_pts = [
        (x0 + int(w * 0.068), y0 + int(h * 0.70)),
        (x0 + int(w * 0.22), y0 + int(h * 0.70)),
        (x0 + int(w * 0.19), y0 + int(h * 0.742)),
        (x0 + int(w * 0.068), y0 + int(h * 0.735)),
    ]
    draw.polygon(chin_pts, fill=COMAC_BLUE + (255,))
    draw.line(
        [(x0 + int(w * 0.068), y0 + int(h * 0.748)), (x0 + int(w * 0.185), y0 + int(h * 0.752))],
        fill=COMAC_GREEN + (255,),
        width=3,
    )

    # Bold iconic COMAC C919 sweeping sky-blue + emerald-green flowing double ribbons!
    steps = 56
    blue_top_pts, blue_bot_pts = [], []
    green_top_pts, green_bot_pts = [], []
    for i in range(steps + 1):
        u = 0.54 + 0.46 * (i / steps)
        px = x0 + int(w * u)
        v_bt, v_mid, v_gb = _ribbon_y_fuse(u)
        gap_half = 0.015 + 0.010 * (i / steps)
        blue_top_pts.append((px, y0 + int(h * max(-0.02, v_bt))))
        blue_bot_pts.append((px, y0 + int(h * max(0.0, v_mid - gap_half))))
        green_top_pts.append((px, y0 + int(h * min(1.0, v_mid + gap_half))))
        green_bot_pts.append((px, y0 + int(h * min(1.02, v_gb))))

    draw.polygon(blue_top_pts + list(reversed(blue_bot_pts)), fill=COMAC_BLUE + (255,))
    draw.polygon(green_top_pts + list(reversed(green_bot_pts)), fill=COMAC_GREEN + (255,))

    # Subtle clearcoat highlight along the blue ribbon
    sheen_pts = [(px, (y_t + y_b) // 2 - 4) for (px, y_t), (_, y_b) in zip(blue_top_pts, blue_bot_pts)]
    draw.line(sheen_pts, fill=(48, 152, 232, 255), width=3)

    # Subtle radome seam curve near nose tip
    rx = x0 + int(w * 0.068)
    draw.arc([rx - 14, y0 + int(h * 0.14), rx + 14, y0 + int(h * 0.86)], start=112, end=248, fill=(182, 190, 202, 255), width=2)

    # Crisp row of narrowbody cabin windows (cleanly below the 'C919' wordmark!)
    atlas.paint_cabin_windows(
        u_start=0.215,
        u_end=0.77,
        count=27,
        v_center=0.47,
        w_px=8,
        h_px=13,
        style="airliner",
        skip_u_ranges=((0.44, 0.50),),
    )

    # Forward passenger door (L1/R1) & aft passenger door (L2/R2)
    atlas.paint_doors(u_positions=(0.185, 0.805), v_top=0.36, v_bot=0.64, w_px=16)

    # Dual overwing emergency exit hatches
    for u_exit in (0.456, 0.484):
        ex = x0 + int(w * u_exit)
        ey0, ey1 = y0 + int(h * 0.40), y0 + int(h * 0.56)
        draw.rounded_rectangle([ex - 7, ey0, ex + 7, ey1], radius=3, outline=(120, 128, 140, 255), width=2)
        draw.rounded_rectangle([ex - 3, ey0 + 10, ex + 3, ey0 + 21], radius=2, fill=(22, 34, 52, 255))

    # Forward and aft lower cargo hold doors
    for u_cargo in (0.295, 0.650):
        cx = x0 + int(w * u_cargo)
        cy0, cy1 = y0 + int(h * 0.70), y0 + int(h * 0.84)
        draw.rounded_rectangle([cx - 18, cy0, cx + 18, cy1], radius=3, outline=(136, 144, 156, 255), width=2)
        draw.line([(cx - 10, cy0 + 4), (cx + 10, cy0 + 4)], fill=(200, 52, 52, 255), width=2)

    # Registration badge hint on aft fuselage above windows
    reg_x0, reg_y0 = x0 + int(w * 0.715), y0 + int(h * 0.345)
    draw.rectangle([reg_x0, reg_y0, reg_x0 + 26, reg_y0 + 5], fill=COMAC_BLUE + (255,))
    draw.rectangle([reg_x0 + 29, reg_y0, reg_x0 + 36, reg_y0 + 5], fill=COMAC_GREEN + (255,))

    # 2. Clean EXTRA_DETAIL belly fairing / gear door swatch (ZERO logo leak!) + dark APU titanium patch
    ex0, ey0, ex1, ey1 = atlas.region_px("EXTRA_DETAIL")
    draw.rectangle([ex0, ey0, ex1, ey1], fill=COMAC_BELLY + (255,))
    for px in range(ex0 + 32, ex1 - 128, 32):
        draw.line([(px, ey0), (px, ey1)], fill=_shade_rgb(COMAC_BELLY, -12), width=1)
    for py in range(ey0 + 32, ey1, 32):
        draw.line([(ex0, py), (ex1 - 128, py)], fill=_shade_rgb(COMAC_BELLY, -10), width=1)
    draw.rectangle([ex1 - 128, ey0, ex1, ey1], fill=(54, 60, 70, 255))

    # 3. Dedicated non-mirrored 'C919' branding patch in unused LIVERY_DYE + AFTERBURNER region (256x128 px)
    lx0, ly0, lx1, ly1 = LOGO_PX
    lw, lh = lx1 - lx0, ly1 - ly0
    for py in range(ly0, ly1):
        vt = (py - ly0) / max(1, lh - 1)
        f_vt = LOGO_SV_RANGE[0] + (LOGO_SV_RANGE[1] - LOGO_SV_RANGE[0]) * vt
        draw.line([(lx0, py), (lx1 - 1, py)], fill=_fuse_white_shade(f_vt) + (255,))
    _draw_block_c919(draw, lx0 + 4, ly0 + 6, lw - 8, lh - 18, COMAC_BLUE + (255,))
    draw.line([(lx0 + 18, ly1 - 14), (lx1 - 18, ly1 - 14)], fill=COMAC_GREEN + (255,), width=5)

    # 4. Vertical Tail Fin (`TAIL_FIN`) — bold sweeping COMAC sky-blue & emerald-green ribbons
    tx0, ty0, tx1, ty1 = atlas.region_px("TAIL_FIN")
    tw, th = tx1 - tx0, ty1 - ty0
    for py in range(ty0, ty1):
        vt = (py - ty0) / max(1, th - 1)
        draw.line([(tx0, py), (tx1 - 1, py)], fill=_shade_rgb(COMAC_WHITE, int(8 * (1.0 - vt) - 8 * vt)))

    green_fin = [
        (tx0 + int(tw * 0.05), ty1),
        (tx0 + int(tw * 0.48), ty1),
        (tx0 + int(tw * 1.00), ty0 + int(th * 0.34)),
        (tx0 + int(tw * 1.00), ty0 + int(th * 0.14)),
        (tx0 + int(tw * 0.40), ty0 + int(th * 0.56)),
    ]
    draw.polygon(green_fin, fill=COMAC_GREEN + (255,))

    blue_fin = [
        (tx0, ty1),
        (tx0 + int(tw * 0.16), ty1),
        (tx0 + int(tw * 0.58), ty0 + int(th * 0.40)),
        (tx0 + int(tw * 1.00), ty0 + int(th * 0.10)),
        (tx0 + int(tw * 1.00), ty0),
        (tx0 + int(tw * 0.24), ty0),
        (tx0, ty0 + int(th * 0.36)),
    ]
    draw.polygon(blue_fin, fill=COMAC_BLUE + (255,))

    # Crisp white dynamic separator swoop
    sep_pts = [
        (tx0 + int(tw * 0.08), ty1),
        (tx0 + int(tw * 0.32), ty0 + int(th * 0.68)),
        (tx0 + int(tw * 0.66), ty0 + int(th * 0.36)),
        (tx0 + int(tw * 1.00), ty0 + int(th * 0.14)),
    ]
    draw.line(sep_pts, fill=COMAC_WHITE + (255,), width=9)

    # Lower-aft deep blue rudder corner
    draw.polygon(
        [(tx0 + int(tw * 0.66), ty1), (tx1, ty1), (tx1, ty0 + int(th * 0.56))],
        fill=COMAC_BLUE_DEEP + (255,),
    )
    # Brushed chrome leading edge anti-ice strip
    draw.rectangle([tx0, ty0, tx0 + int(tw * 0.075), ty1], fill=(226, 233, 241, 255))
    # Subtle rudder hinge seam at u=0.72
    rx_fin = tx0 + int(tw * 0.72)
    draw.line([(rx_fin, ty0), (rx_fin, ty1)], fill=(38, 48, 62, 255), width=3)

    # 5. Wings (`WING_TOP` & `WING_BOT`) with blue + green blended winglet tip
    atlas.paint_wing_details(base_rgb=COMAC_WING_GREY, leading_rgb=(236, 240, 246), accent_rgb=COMAC_BLUE)
    for region in ("WING_TOP", "WING_BOT"):
        wx0, wy0, wx1, wy1 = atlas.region_px(region)
        ww, wh = wx1 - wx0, wy1 - wy0
        draw.polygon(
            [
                (wx1 - int(ww * 0.095), wy0),
                (wx1 - int(ww * 0.055), wy0),
                (wx1 - int(ww * 0.035), wy1),
                (wx1 - int(ww * 0.075), wy1),
            ],
            fill=COMAC_GREEN + (255,),
        )
        draw.line([(wx1 - int(ww * 0.054), wy0), (wx1 - int(ww * 0.034), wy1)], fill=COMAC_WHITE + (255,), width=3)

    # 6. Horizontal stabilizer (`HSTAB`)
    atlas.paint_hstab(base_rgb=COMAC_WING_GREY)

    # 7. CFM LEAP-1C Nacelle (`NACELLE`) — white cowl with COMAC sky-blue + emerald-green cowl band
    nx0, ny0, nx1, ny1 = atlas.region_px("NACELLE")
    nw, nh = nx1 - nx0, ny1 - ny0
    atlas.paint_nacelle(cowl_rgb=COMAC_WHITE, accent_rgb=None, lip_u=0.15, exhaust_u=0.73)
    lip_x = nx0 + int(nw * 0.15)
    exh_x = nx0 + int(nw * 0.73)
    b0 = lip_x + int((exh_x - lip_x) * 0.34)
    b1 = lip_x + int((exh_x - lip_x) * 0.72)
    draw.rectangle([b0, ny0, b1, ny1], fill=COMAC_BLUE + (255,))
    draw.rectangle([b0 - 12, ny0, b0 - 3, ny1], fill=COMAC_GREEN + (255,))
    draw.line([(b0 - 2, ny0), (b0 - 2, ny1)], fill=COMAC_WHITE + (255,), width=2)
    draw.line([(lip_x, ny0), (lip_x, ny1)], fill=(120, 128, 140, 255), width=2)
    for v_side in (0.25, 0.75):
        ty = ny0 + int(nh * v_side)
        tx = lip_x + 18
        draw.polygon([(tx, ty - 7), (tx + 12, ty), (tx, ty + 7)], fill=(210, 42, 42, 255))

    # 8. Clearer blue-tinted translucent cockpit windshield glass so 3D interior & screens pop
    atlas.paint_glass(tint_rgb=(42, 82, 132), alpha=102)


# ---------------------------------------------------------------------------
# Build Geometry + Export
# ---------------------------------------------------------------------------

def _lerp_wing_station(stations: List[Tuple[float, ...]], x_q: float) -> Tuple[float, float, float, float]:
    """Interpolate (y, z_lead, z_trail, half_thick) from wing stations at x_q."""
    for i in range(len(stations) - 1):
        s0, s1 = stations[i], stations[i + 1]
        if s0[0] <= x_q <= s1[0]:
            t = (x_q - s0[0]) / max(1e-6, s1[0] - s0[0])
            return (
                s0[1] + (s1[1] - s0[1]) * t,
                s0[2] + (s1[2] - s0[2]) * t,
                s0[3] + (s1[3] - s0[3]) * t,
                s0[4] + (s1[4] - s0[4]) * t,
            )
    s = stations[-1]
    return (s[1], s[2], s[3], s[4])


def build() -> None:
    atlas = TextureAtlas()
    paint_c919_atlas(atlas)

    model = ModelBuilder(AIRCRAFT_ID)

    # 1. Fuselage stations (33 stations — dense along plump nose & swept tailcone; exact logo z-boundaries!)
    nose_zs = [8.75, 8.66, 8.52, 8.32, 8.05, 7.76, 7.50, 7.22, 6.92, 6.62, 6.32, 5.95]
    mid_zs = [4.95, 3.78, 2.60, 1.55, 0.50, -0.55, -1.60, -2.65, -3.65]
    tail_zs = [-4.35, -5.05, -5.75, -6.40, -7.00, -7.55, -8.05, -8.45, -8.75]
    z_stations = nose_zs + mid_zs + tail_zs
    _loft_c919_fuselage(model, atlas, z_stations, n_seg=32)

    # 2. 3D Cockpit interior (sidesticks like real C919!) + glowing avionics displays
    build_cockpit_interior(
        model,
        atlas,
        z_front=7.34,
        z_back=5.55,
        y_floor=1.82,
        half_width=0.66,
        headroom=1.08,
        seats=2,
        yoke_style="sidestick",
    )

    # 3. Signature C919 sleek curved 4-pane wide-view cockpit windshield
    build_windshield(
        model,
        atlas,
        z_front=WS_Z_FRONT,
        z_back=WS_Z_BACK,
        profile_fn=c919_fuselage_profile,
        theta_bot=WS_THETA_BOT,
        theta_top=0.80,
        panes=4,
        frame_width=0.050,
        glass_bone="glass",
        frame_bone="fuselage",
        glass_offset=0.010,
        frame_offset=0.020,
        z_steps=4,
        theta_steps_per_pane=3,
    )

    # 4. Swept supercritical low wing + graceful blended winglets (total span = 16.10m)
    wing_stations = [
        (0.76, 1.58, 2.86, -1.62, 0.215, 0.026, 2.0),
        (1.65, 1.71, 2.38, -1.42, 0.190, 0.025, 1.4),
        (2.70, 1.86, 1.78, -1.26, 0.165, 0.024, 0.8),
        (3.85, 1.99, 1.09, -1.52, 0.138, 0.022, 0.2),
        (5.05, 2.12, 0.37, -1.78, 0.112, 0.020, -0.5),
        (6.25, 2.24, -0.35, -2.04, 0.088, 0.018, -1.2),
        (7.25, 2.34, -0.95, -2.26, 0.068, 0.016, -1.8),
        (7.62, 2.38, -1.17, -2.35, 0.056, 0.014, -2.0),
    ]
    winglet_stations = [
        (7.76, 2.45, -1.28, -2.38, 0.048, 0.010, -1.5),
        (7.87, 2.58, -1.42, -2.42, 0.040, 0.008, -1.0),
        (7.96, 2.78, -1.60, -2.47, 0.032, 0.006, -0.5),
        (8.02, 3.01, -1.80, -2.51, 0.026, 0.004, 0.0),
        (8.05, 3.22, -1.96, -2.54, 0.021, 0.002, 0.0),
    ]
    fuselage = model.get_bone("fuselage")
    loft_airfoil_wing(
        fuselage,
        wing_stations,
        atlas,
        mirror_x=True,
        airfoil_pts=16,
        winglet_stations=winglet_stations,
    )

    # 5. Smooth sculpted belly wingbox Karman fairing (clean EXTRA_DETAIL belly grey!)
    build_belly_fairing(
        fuselage,
        atlas,
        z_front=2.95,
        z_back=-3.35,
        y_top=1.84,
        y_bot=1.18,
        half_width=1.06,
    )

    # 6. 3 sleek teardrop flap track canoes per wing
    canoe_specs = []
    for cx, length_c, rad in ((2.08, 1.15, 0.088), (3.85, 1.05, 0.078), (5.55, 0.90, 0.064)):
        wy, _, wzt, wht = _lerp_wing_station(wing_stations, cx)
        canoe_specs.append((cx, wy - wht * 0.92, wzt + length_c * 0.56, wzt - length_c * 0.44, rad))
    build_flap_canoes(fuselage, atlas, canoe_specs, mirror_x=True)

    # 7. Hinged outboard ailerons (`aileron_left`, `aileron_right`)
    ai_in = _lerp_wing_station(wing_stations, 5.20)
    ai_out = _lerp_wing_station(wing_stations, 7.15)
    build_ailerons(
        model,
        atlas,
        inboard=(5.20, ai_in[0], ai_in[2] + 0.34, ai_in[2] - 0.01, ai_in[3] * 0.42),
        outboard=(7.15, ai_out[0], ai_out[2] + 0.28, ai_out[2] - 0.01, ai_out[3] * 0.42),
    )

    # 8. Swept vertical stabilizer with curved dorsal spine fillet + hinged `rudder` (NO coplanar livery overlay!)
    tail_sections = [
        (2.58, -5.58, -8.36, 0.135),
        (3.38, -6.44, -8.48, 0.112),
        (4.24, -7.24, -8.59, 0.086),
        (4.94, -7.80, -8.67, 0.060),
        (5.30, -8.04, -8.70, 0.042),
    ]
    build_tail_fin(
        model,
        atlas,
        sections=tail_sections,
        rudder_hinge_frac=0.72,
        dorsal_fillet=(2.74, -4.15, -5.95, 0.56, 0.115),
        livery_stripe=False,
    )

    # 9. Low-mounted swept horizontal stabilizers + hinged `elevator`
    hstab_sections = [
        (0.36, 2.46, -6.40, -8.06, 0.084),
        (1.62, 2.63, -7.16, -8.31, 0.064),
        (2.94, 2.82, -7.92, -8.56, 0.040),
    ]
    build_hstab(model, atlas, sections=hstab_sections, elevator_hinge_frac=0.72, mirror_x=True)

    # 10. Twin underwing CFM LEAP-1C high-bypass turbofan nacelles (`fan_0`, `fan_1`)
    # Exact AirlinerSpec alignment: cx=+-2.70, cy=1.15, z_back=+0.50 (NO coplanar livery overlay!)
    for idx, side in enumerate((1.0, -1.0)):
        cx = 2.70 * side
        wy, _, _, _ = _lerp_wing_station(wing_stations, 2.70)
        build_turbofan_nacelle(
            model,
            atlas,
            fan_index=idx,
            cx=cx,
            cy=1.15,
            z_front=2.54,
            z_back=0.50,
            radius=0.49,
            pylon_target=(cx, wy - 0.04, 0.92),
            chevrons=12,
            livery_band=False,
            segments=24,
        )

    # 11. Chunky dual-wheel nose & main landing gear strictly touching Y = 0.0
    build_landing_gear(
        model,
        atlas,
        nose_spec={
            "z": 6.20,
            "top_y": 1.48,
            "wheel_r": 0.25,
            "wheel_w": 0.12,
            "track": 0.20,
            "strut_r": 0.075,
        },
        main_specs=[
            {
                "side": 1,
                "x": 1.85,
                "z": -0.90,
                "top_y": 1.60,
                "wheel_r": 0.36,
                "wheel_w": 0.18,
                "track": 0.30,
                "rows": 1,
                "cols": 2,
                "strut_r": 0.105,
            },
            {
                "side": -1,
                "x": 1.85,
                "z": -0.90,
                "top_y": 1.60,
                "wheel_r": 0.36,
                "wheel_w": 0.18,
                "track": 0.30,
                "rows": 1,
                "cols": 2,
                "strut_r": 0.105,
            },
        ],
        bay_doors=True,
    )

    # 12. Subtle airframe antennas & APU exhaust ring for authentic C919 silhouette
    uv_white = atlas.sub_uv("FUSE_SIDE", 0.30, 0.10, 0.38, 0.18)
    uv_metal = atlas.sub_uv("EXTRA_DETAIL", 0.88, 0.15, 0.98, 0.85)
    fuselage.add_tube((0.0, 3.16, 1.35), (0.0, 3.16, 0.25), 0.11, 0.11, uv_white, segments=8, cap0=uv_white, cap1=uv_white)
    fuselage.add_box(-0.015, 3.12, 3.55, 0.015, 3.34, 3.90, uv_white)
    fuselage.add_box(-0.015, 3.10, -2.95, 0.015, 3.30, -2.62, uv_white)
    fuselage.add_box(-0.015, 1.12, -1.85, 0.015, 1.34, -1.55, uv_white)
    fuselage.add_tube((0.0, 2.66, -8.52), (0.0, 2.68, -8.75), 0.10, 0.075, uv_metal, segments=10, cap1=uv_metal)

    # 13. Sleek embedded navigation lights & anti-collision strobes/beacons
    build_lights(
        model,
        atlas,
        port_tip=(7.68, 2.40, -1.24),
        stbd_tip=(-7.68, 2.40, -1.24),
        tail_pos=(0.0, 5.22, -8.70),
        dorsal_beacon=(0.0, 3.18, 2.45),
        ventral_beacon=(0.0, 1.16, 0.20),
        size=0.052,
    )

    bb_path, tex_path, quads = model.save(atlas)

    # 14. Compact tactical passenger seats, bounding boxes & trails
    # Pilot at z = 5.95 <= 6.0 (cameraZoom=24.0 >= (5.95 - (-8.75)) + 8.0 = 22.7)
    seats: List[Vec3] = [
        (0.34, 2.02, 5.95),
        (-0.34, 2.02, 5.95),
        (0.50, 1.98, 3.90),
        (-0.50, 1.98, 3.90),
        (0.50, 1.98, 2.25),
        (-0.50, 1.98, 2.25),
        (0.50, 1.98, 0.60),
        (-0.50, 1.98, 0.60),
        (0.50, 1.98, -1.05),
        (-0.50, 1.98, -1.05),
        (0.50, 1.98, -2.70),
        (-0.50, 1.98, -2.70),
    ]

    bounding_boxes = [
        {"width": 1.75, "height": 1.75, "x": 0.0, "y": 2.15, "z": 7.0},
        {"width": 1.90, "height": 1.90, "x": 0.0, "y": 2.22, "z": 4.5},
        {"width": 1.95, "height": 1.95, "x": 0.0, "y": 2.22, "z": 1.8},
        {"width": 1.95, "height": 1.95, "x": 0.0, "y": 2.22, "z": -1.0},
        {"width": 1.85, "height": 1.85, "x": 0.0, "y": 2.28, "z": -3.8},
        {"width": 1.45, "height": 1.50, "x": 0.0, "y": 2.52, "z": -6.3},
        {"width": 1.00, "height": 2.60, "x": 0.0, "y": 3.85, "z": -7.8},
        {"width": 2.60, "height": 0.65, "x": 2.6, "y": 1.82, "z": 0.3},
        {"width": 2.60, "height": 0.60, "x": 5.0, "y": 2.10, "z": -0.7},
        {"width": 2.00, "height": 0.70, "x": 7.1, "y": 2.40, "z": -1.6},
        {"width": 2.60, "height": 0.65, "x": -2.6, "y": 1.82, "z": 0.3},
        {"width": 2.60, "height": 0.60, "x": -5.0, "y": 2.10, "z": -0.7},
        {"width": 2.00, "height": 0.70, "x": -7.1, "y": 2.40, "z": -1.6},
        {"width": 1.05, "height": 1.00, "x": 2.7, "y": 1.15, "z": 1.5},
        {"width": 1.05, "height": 1.00, "x": -2.7, "y": 1.15, "z": 1.5},
        {"width": 5.80, "height": 0.45, "x": 0.0, "y": 2.62, "z": -7.4},
    ]

    trails = [
        {"x": 2.70, "y": 1.15, "z": 0.42, "size": 0.34, "rotate": 0.0, "gray": 0.95, "length": 44},
        {"x": -2.70, "y": 1.15, "z": 0.42, "size": 0.34, "rotate": 0.0, "gray": 0.95, "length": 44},
        {"x": 8.02, "y": 3.20, "z": -2.50, "size": 0.12, "rotate": 0.0, "gray": 1.0, "length": 34},
        {"x": -8.02, "y": 3.20, "z": -2.50, "size": 0.12, "rotate": 0.0, "gray": 1.0, "length": 34},
    ]

    json_path = write_aircraft_json(
        AIRCRAFT_ID,
        seats=seats,
        bounding_boxes=bounding_boxes,
        trails=trails,
    )

    print(f"[{AIRCRAFT_ID}] built {quads} quads -> {bb_path.name}, {tex_path.name}, {json_path.name}")


if __name__ == "__main__":
    build()
