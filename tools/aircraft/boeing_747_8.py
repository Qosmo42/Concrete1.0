#!/usr/bin/env python3
"""
Museum-grade Boeing 747-8 Intercontinental ("Queen of the Skies") generator
for Modern Airliners (Fabric 1.21.1 / Immersive Aircraft 1.7.0).

Compact tactical scale:
  - Length:   30.0 m  (z = +14.80 nose to -15.20 tail tip)
  - Wingspan: 26.9 m  (x = -13.45 to +13.45 raked wingtips)
  - Height:   ~7.75 m (lowest tire strictly at Y ~ 0.0)
  - Engines:  4x GEnx-2B67 with 3D 16-tooth serrated chevron bypass exhausts
  - Livery:   Full-color 1024x1024 Boeing 747-8I "Sunrise" flagship livery
              (pearl-white crown, sunrise crimson-orange, warm gold & royal Boeing blue
              wave bands sweeping up the tail fin, metallic aluminum belly, dual-level
              cabin window rows, 5 main-deck + upper-deck doors, zero coplanar overlays)
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Callable, List, Optional, Sequence, Tuple

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools.aircraft_kit import (
    MeshBuilder,
    ModelBuilder,
    RGBA,
    RGB,
    TextureAtlas,
    Vec3,
    _lerp_rgb,
    _shade_rgb,
    _sign_pow,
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
    write_aircraft_json,
)

AIRCRAFT_ID = "boeing_747_8"

# ---------------------------------------------------------------------------
# Key Dimensions (meters; +Z nose, -Z tail, +Y up, +X port/left)
# ---------------------------------------------------------------------------

Z_NOSE = 14.80
Z_TAIL = -15.20
LENGTH = Z_NOSE - Z_TAIL  # 30.00 m

# Fuselage envelope used for orthographic side UV projection
Y_FUSE_BOT = 1.04
Y_FUSE_TOP = 4.72

# Upper-deck cockpit opening bounds
Z_WS_FRONT = 11.75
Z_WS_BACK = 10.45

# Sunrise flagship palette
PEARL_WHITE: RGB = (246, 248, 251)
BELLY_GREY: RGB = (178, 186, 198)
WING_GREY: RGB = (206, 212, 222)
COROGUARD_GREY: RGB = (128, 136, 148)
SUNRISE_CRIMSON: RGB = (227, 62, 43)     # #E33E2B
SUNRISE_ORANGE: RGB = (238, 108, 34)     # vibrant bridge tone
SUNRISE_GOLD: RGB = (244, 169, 38)       # #F4A926
BOEING_BLUE: RGB = (10, 77, 162)         # #0A4DA2
DARK_NAVY: RGB = (8, 52, 114)
CHROME_LIGHT: RGB = (228, 234, 242)


# ---------------------------------------------------------------------------
# Sculpted Double-Deck Boeing 747-8 Parametric Cross-Section
# ---------------------------------------------------------------------------

def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / max(1e-6, edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def _hump_envelope(z: float) -> float:
    """
    Smooth upper-deck hump height envelope in [0..1].
    Rises smoothly across the upper-deck forehead (z=12.15 -> 9.95),
    holds the long stretched 747-8 upper deck plateau (z=9.95 -> 3.80),
    and fairs like liquid silk back into the main-deck spine by z=-2.80.
    """
    if z >= 12.15:
        return 0.0
    if z > 9.95:
        t = (12.15 - z) / (12.15 - 9.95)
        t_shaped = t ** 0.85
        return t_shaped * t_shaped * (3.0 - 2.0 * t_shaped)
    if z >= 3.80:
        t = (9.95 - z) / (9.95 - 3.80)
        return 1.0 - 0.045 * t
    if z > -2.80:
        t = (3.80 - z) / (3.80 - (-2.80))
        return 0.955 * 0.5 * (1.0 + math.cos(math.pi * t))
    return 0.0


def b747_main_profile(z: float) -> Tuple[float, float, float, float]:
    """Return `(y_center, rx_main, ry_main_top, ry_main_bot)` of the main widebody tube."""
    rx_max = 1.38
    ry_top_max = 1.34
    ry_bot_max = 1.32
    yc_barrel = 2.42

    if z >= 10.90:
        # Iconic voluptuous bulbous 747 rounded nose cone
        t = max(0.0, min(1.0, (Z_NOSE - z) / (Z_NOSE - 10.90)))
        s_w = math.sin(t * math.pi * 0.5) ** 0.68
        s_h = math.sin(t * math.pi * 0.5) ** 0.72
        yc = 2.28 + (yc_barrel - 2.28) * (t ** 0.60)
        return (
            yc,
            max(0.06, rx_max * s_w),
            max(0.06, ry_top_max * s_h),
            max(0.06, ry_bot_max * s_h),
        )
    if z >= -4.80:
        return (yc_barrel, rx_max, ry_top_max, ry_bot_max)

    # Upswept graceful aft fuselage & APU tailcone
    t = max(0.0, min(1.0, (-4.80 - z) / (-4.80 - Z_TAIL)))
    s = math.cos(t * math.pi * 0.5) ** 0.85
    yc = yc_barrel + 0.62 * (t ** 1.35)
    rx = max(0.11, rx_max * (s * 0.92 + 0.08 * (1.0 - t)))
    ry_t = max(0.16, ry_top_max * (s * 0.88 + 0.12 * (1.0 - t)))
    ry_b = max(0.12, ry_bot_max * (math.cos(t * math.pi * 0.5) ** 1.05))
    return (yc, rx, ry_t, ry_b)


def eval_b747_point(z: float, theta: float, offset: float = 0.0) -> Vec3:
    """
    Evaluate a point on the sculpted double-deck Boeing 747-8 fuselage surface.
    theta = 0 (+X port), pi/2 (+Y top crown), pi/-pi (-X starboard), -pi/2 (-Y belly).
    Blends a slightly narrower vertical-sided upper-deck lobe seamlessly onto the wide main deck.
    """
    yc, rx_m, ry_t, ry_b = b747_main_profile(z)
    h_env = _hump_envelope(z)
    c, s = math.cos(theta), math.sin(theta)

    if s >= 0.0:
        # Smooth pear/double-bubble upper deck lobe + subtle cheek waist pinch
        hump_rise = 0.86 * h_env * (s ** 1.18)
        cheek = math.sin(max(0.0, min(1.0, (s - 0.16) / 0.84)) * math.pi)
        pinch = 1.0 - 0.11 * h_env * (cheek ** 1.15)
        x = _sign_pow(c, 0.96) * max(0.0, rx_m * pinch + offset)
        y = yc + _sign_pow(s, 0.96) * max(0.0, ry_t + offset) + hump_rise
    else:
        x = _sign_pow(c, 0.95) * max(0.0, rx_m + offset)
        y = yc + _sign_pow(s, 0.92) * max(0.0, ry_b + offset)
    return (x, y, z)


def _norm_angle(theta: float) -> float:
    while theta > math.pi:
        theta -= 2.0 * math.pi
    while theta < -math.pi:
        theta += 2.0 * math.pi
    return theta


def _ws_cutout(z_mid: float, th_mid: float) -> bool:
    """Omit fuselage quads inside the curved upper-deck cockpit windshield opening."""
    if not (Z_WS_BACK <= z_mid <= Z_WS_FRONT):
        return False
    center_dist = abs(th_mid - math.pi * 0.5)
    return center_dist < 0.92


def loft_b747_fuselage(
    mesh: MeshBuilder,
    z_stations: Sequence[float],
    atlas: TextureAtlas,
    n_seg: int = 32,
    cutout_fn: Optional[Callable[[float, float], bool]] = None,
    region: str = "FUSE_SIDE",
) -> None:
    """
    Loft the sculpted Boeing 747-8 fuselage with TRUE orthographic world-Y side UV projection
    so main-deck and upper-deck window rows stay dead-level across the hump transition!
    """
    zs = sorted(z_stations, reverse=True)
    z_span = max(1e-4, Z_NOSE - Z_TAIL)
    y_span = max(1e-4, Y_FUSE_TOP - Y_FUSE_BOT)

    thetas = [(2.0 * math.pi * i) / n_seg for i in range(n_seg)]
    rings: List[List[Vec3]] = [
        [eval_b747_point(z, th) for th in thetas]
        for z in zs
    ]

    for ri in range(len(zs) - 1):
        z0, z1 = zs[ri], zs[ri + 1]
        z_mid = 0.5 * (z0 + z1)
        su0 = (Z_NOSE - z0) / z_span
        su1 = (Z_NOSE - z1) / z_span
        r0, r1 = rings[ri], rings[ri + 1]
        yc0, *_ = b747_main_profile(z0)
        yc1, *_ = b747_main_profile(z1)
        c_mid = (0.0, 0.5 * (yc0 + yc1) + 0.35 * _hump_envelope(z_mid), z_mid)

        for si in range(n_seg):
            sj = (si + 1) % n_seg
            th_mid = _norm_angle((2.0 * math.pi * (si + 0.5)) / n_seg)
            if cutout_fn is not None and cutout_fn(z_mid, th_mid):
                continue

            p00, p01 = r0[si], r0[sj]
            p11, p10 = r1[sj], r1[si]
            f_mid = (
                (p00[0] + p01[0] + p11[0] + p10[0]) * 0.25,
                (p00[1] + p01[1] + p11[1] + p10[1]) * 0.25,
                (p00[2] + p01[2] + p11[2] + p10[2]) * 0.25,
            )
            hint = _v_sub(f_mid, c_mid)
            sv00 = max(0.0, min(1.0, (Y_FUSE_TOP - p00[1]) / y_span))
            sv01 = max(0.0, min(1.0, (Y_FUSE_TOP - p01[1]) / y_span))
            sv11 = max(0.0, min(1.0, (Y_FUSE_TOP - p11[1]) / y_span))
            sv10 = max(0.0, min(1.0, (Y_FUSE_TOP - p10[1]) / y_span))
            uvs = [
                atlas.uv_point(region, su0, sv00),
                atlas.uv_point(region, su0, sv01),
                atlas.uv_point(region, su1, sv11),
                atlas.uv_point(region, su1, sv10),
            ]
            mesh.add_quad(p00, p01, p11, p10, uvs, outward_hint=hint)

    # Cap rounded nose radome tip and dark APU exhaust tailcone opening
    mesh._cap_ring(rings[0], rings[1], atlas.sub_uv(region, 0.0, 0.56, 0.03, 0.72))
    mesh._cap_ring(rings[-1], rings[-2], atlas.sub_uv("EXTRA_DETAIL", 0.90, 0.20, 0.98, 0.80))


# ---------------------------------------------------------------------------
# Custom Upper-Deck 6-Pane Curved Wraparound Windshield
# ---------------------------------------------------------------------------

def build_b747_windshield(model: ModelBuilder, atlas: TextureAtlas) -> None:
    """
    Fit a sleek 6-pane curved translucent windshield and dark structural mullions
    flush onto the Boeing 747-8 upper-deck forehead brow opening, slightly overlapping
    the fuselage cutout perimeter so zero light leaks through.
    """
    glass = model.get_bone("glass")
    frame = model.get_bone("fuselage")
    f_uv = atlas.sub_uv("EXTRA_DETAIL", 0.89, 0.15, 0.98, 0.85)  # crisp dark charcoal frame

    th_half_span = 0.96  # slightly wider than cutout (0.92) to seal cleanly
    th_center = math.pi * 0.5
    th_start = th_center - th_half_span
    th_end = th_center + th_half_span
    panes = 6
    z_steps = 3
    th_steps_per_pane = 2
    total_th_steps = panes * th_steps_per_pane

    def ws_pt(u_z: float, u_th: float, off: float) -> Vec3:
        th = th_start + (th_end - th_start) * u_th
        z_f = Z_WS_FRONT + 0.04
        z_b = Z_WS_BACK - 0.04
        center_d = abs(u_th - 0.5) * 2.0
        z_front_loc = z_f - 0.14 * (center_d ** 1.8)
        z_back_loc = z_b - 0.10 * (center_d ** 1.5)
        z = z_front_loc + (z_back_loc - z_front_loc) * u_z
        return eval_b747_point(z, th, offset=off)

    # 1. Translucent curved glass panes (`glass` bone)
    for iz in range(z_steps):
        uz0, uz1 = iz / z_steps, (iz + 1) / z_steps
        for it in range(total_th_steps):
            ut0, ut1 = it / total_th_steps, (it + 1) / total_th_steps
            p00 = ws_pt(uz0, ut0, 0.010)
            p10 = ws_pt(uz0, ut1, 0.010)
            p11 = ws_pt(uz1, ut1, 0.010)
            p01 = ws_pt(uz1, ut0, 0.010)
            th_m = th_start + (th_end - th_start) * (0.5 * (ut0 + ut1))
            hint = (math.cos(th_m), 0.52, 0.78)
            uvs = [
                atlas.uv_point("GLASS", ut0, 1.0 - uz0),
                atlas.uv_point("GLASS", ut1, 1.0 - uz0),
                atlas.uv_point("GLASS", ut1, 1.0 - uz1),
                atlas.uv_point("GLASS", ut0, 1.0 - uz1),
            ]
            glass.add_quad(p00, p10, p11, p01, uvs, outward_hint=hint, double_sided=True)

    # 2. Refined dark structural brow, sill & 7 thin window mullions (`fuselage` bone)
    for uz_bar, r_bar in ((0.0, 0.032), (1.0, 0.034)):
        for it in range(total_th_steps):
            a = ws_pt(uz_bar, it / total_th_steps, 0.020)
            b = ws_pt(uz_bar, (it + 1) / total_th_steps, 0.020)
            frame.add_tube(a, b, r_bar, r_bar, f_uv, segments=6)

    for pi in range(panes + 1):
        ut_post = pi / panes
        r_post = 0.026 if pi in (0, panes, panes // 2) else 0.018
        for iz in range(z_steps):
            a = ws_pt(iz / z_steps, ut_post, 0.020)
            b = ws_pt((iz + 1) / z_steps, ut_post, 0.020)
            frame.add_tube(a, b, r_post, r_post, f_uv, segments=6)


# ---------------------------------------------------------------------------
# Full-Color 1024x1024 Boeing 747-8I "Sunrise" Flagship Texture Painting
# ---------------------------------------------------------------------------

def _z_to_u(z: float) -> float:
    return (Z_NOSE - z) / max(1e-4, Z_NOSE - Z_TAIL)


def _y_to_v(y: float) -> float:
    return max(0.0, min(1.0, (Y_FUSE_TOP - y) / max(1e-4, Y_FUSE_TOP - Y_FUSE_BOT)))


def _apply_overlay(atlas: TextureAtlas, draw_fn: Callable[[ImageDraw.ImageDraw], None]) -> None:
    """
    Composite translucent detail strokes (panel seams, rivets, coroguard, rib lines)
    onto `atlas.img` via true alpha compositing. Pillow's direct `ImageDraw.Draw(img, 'RGBA')`
    overwrites pixel alpha instead of blending, creating harsh semi-transparent lines.
    """
    overlay = Image.new("RGBA", atlas.img.size, (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay, "RGBA")
    draw_fn(odraw)
    atlas.img = Image.alpha_composite(atlas.img, overlay)
    atlas.draw = ImageDraw.Draw(atlas.img, "RGBA")


def _paint_b747_fuselage_sunrise(atlas: TextureAtlas) -> None:
    """
    Paint the unmistakable Boeing 747-8 Intercontinental "Sunrise" flagship livery
    directly onto `FUSE_SIDE` (0..1024, 0..256) in TRUE orthographic (z, y) coordinates!
    """
    x0, y0, x1, y1 = atlas.region_px("FUSE_SIDE")
    w, h = x1 - x0, y1 - y0

    # Dynamic wave centerlines (v in [0..1], where 0 = y=4.72 crown, 1 = y=1.04 belly)
    def wave_curve(u: float) -> Tuple[float, float, float]:
        """Return `(v_crimson_top, v_gold_mid, v_blue_bot)` across fuselage u in [0..1]."""
        # Sweeps gracefully from the nose tip low-mid, stays cleanly under main-deck windows,
        # then surges boldly UP to align seamlessly into the vertical tail fin Sunrise sweep!
        climb = max(0.0, (u - 0.52) / 0.48) ** 1.48
        dip = math.sin(min(1.0, u / 0.72) * math.pi)
        v_blue_center = 0.655 + 0.030 * dip - 0.295 * climb
        band_w = 0.075 + 0.042 * (1.0 - _smoothstep(0.0, 0.28, u)) + 0.155 * climb
        v_crimson_top = v_blue_center - band_w * 1.15 - 0.022 * (1.0 - _smoothstep(0.0, 0.30, u))
        v_gold_mid = v_crimson_top + band_w * 0.48
        return (v_crimson_top, v_gold_mid, v_blue_center)

    # 1. Per-pixel base shading: pearl-white crown, sunrise wave ribbons, metallic grey belly
    px_img = atlas.img.load()
    for px in range(x0, x1):
        u = (px - x0) / max(1, w - 1)
        v_ct, v_gm, v_bc = wave_curve(u)
        gold_h = 0.030 + 0.026 * (max(0.0, (u - 0.54) / 0.46) ** 1.4)
        blue_bot = v_bc + 0.076 + 0.028 * (max(0.0, (u - 0.60) / 0.40) ** 1.2)
        belly_v = min(0.84, max(0.68, blue_bot))

        for py in range(y0, y1):
            v = (py - y0) / max(1, h - 1)
            spec = math.exp(-((v - 0.18) / 0.13) ** 2) * 10.0
            ao = -max(0.0, (v - 0.50) / 0.45) * 16.0

            if u < 0.038:
                base = _shade_rgb(PEARL_WHITE, int(spec - 5.0 * (1.0 - u / 0.038)))
            elif v < v_ct:
                base = _shade_rgb(PEARL_WHITE, int(spec + ao * 0.40))
            elif v < v_ct + 0.009:
                base = (252, 252, 254, 255)
            elif v < v_gm:
                gt = (v - v_ct) / max(1e-4, v_gm - v_ct)
                base = _lerp_rgb(SUNRISE_CRIMSON, SUNRISE_ORANGE, gt * 0.85)
                base = _shade_rgb(base[:3], int(spec * 0.30 + ao * 0.22))
            elif v < v_gm + 0.009:
                base = (252, 252, 254, 255)
            elif v < v_gm + 0.009 + gold_h:
                gt = (v - (v_gm + 0.009)) / max(1e-4, gold_h)
                base = _lerp_rgb((252, 198, 56), SUNRISE_GOLD, gt)
            elif v < v_gm + 0.018 + gold_h:
                base = (252, 252, 254, 255)
            elif v < blue_bot:
                bt = (v - (v_gm + 0.018 + gold_h)) / max(1e-4, blue_bot - (v_gm + 0.018 + gold_h))
                base = _lerp_rgb(BOEING_BLUE, DARK_NAVY, bt * 0.65)
                base = _shade_rgb(base[:3], int(spec * 0.22))
            else:
                bt = (v - belly_v) / max(1e-4, 1.0 - belly_v)
                base = _shade_rgb(BELLY_GREY, int(-24.0 * bt))

            if u > 0.962:
                at = (u - 0.962) / 0.038
                base = _lerp_rgb(base[:3], (74, 80, 90), min(1.0, at * 1.4))

            px_img[px, py] = base

    # 2. Silky alpha-composited aerospace panel seams, longitudinal stringers & micro rivets
    def _draw_seams(od: ImageDraw.ImageDraw) -> None:
        seam_col: RGBA = (78, 88, 102, 28)
        rivet_col: RGBA = (62, 72, 86, 38)
        for col in range(1, 32):
            px = x0 + int(w * (col / 32.0))
            od.line([(px, y0), (px, y1 - 1)], fill=seam_col, width=1)
            for py in range(y0 + 12, y1 - 8, 18):
                od.point((px - 2, py), fill=rivet_col)
                od.point((px + 2, py), fill=rivet_col)
        for v_line in (0.16, 0.30, 0.44, 0.60, 0.78, 0.90):
            py = y0 + int(h * v_line)
            od.line([(x0, py), (x1 - 1, py)], fill=(78, 88, 102, 20), width=1)
        # Radome perimeter seam & lightning diverter tone
        rx = x0 + int(w * 0.040)
        od.line([(rx, y0 + 86), (rx, y1 - 36)], fill=(68, 78, 92, 130), width=2)
        # Forward & aft lower-deck cargo hatches
        for cz in (8.90, -5.80):
            cx = x0 + int(w * _z_to_u(cz))
            cy0 = y0 + int(h * _y_to_v(2.05))
            cy1 = y0 + int(h * _y_to_v(1.48))
            od.rounded_rectangle([cx - 12, cy0, cx + 12, cy1], radius=3, outline=(62, 72, 86, 175), width=2)
            od.rectangle([cx - 2, cy0 + 8, cx + 2, cy0 + 12], fill=(82, 92, 106, 180))

    _apply_overlay(atlas, _draw_seams)

    # 3. DUAL-LEVEL CABIN WINDOW ROWS (true world-Y alignment, clean white skin!)
    # Upper-deck cabin windows (y ~ 3.92 m, starting cleanly behind cockpit bulkhead)
    v_upper_win = _y_to_v(3.92)
    upper_door_u = _z_to_u(7.10)
    atlas.paint_cabin_windows(
        u_start=_z_to_u(8.95),
        u_end=_z_to_u(3.15),
        count=14,
        v_center=v_upper_win,
        w_px=6,
        h_px=10,
        style="oval",
        skip_u_ranges=[(upper_door_u - 0.020, upper_door_u + 0.020)],
    )
    atlas.paint_doors([upper_door_u], v_top=_y_to_v(4.24), v_bot=_y_to_v(3.52), w_px=13)

    # All 5 iconic 747-8I main-deck passenger doors (L1..L5 / R1..R5) with clean window margins
    main_door_zs = [10.65, 6.80, 1.95, -3.55, -8.35]
    main_door_us = [_z_to_u(z) for z in main_door_zs]
    skip_main = [(u - 0.022, u + 0.022) for u in main_door_us]

    v_main_win = _y_to_v(2.94)
    atlas.paint_cabin_windows(
        u_start=_z_to_u(12.55),
        u_end=_z_to_u(-9.40),
        count=48,
        v_center=v_main_win,
        w_px=6,
        h_px=10,
        style="oval",
        skip_u_ranges=skip_main,
    )
    atlas.paint_doors(main_door_us, v_top=_y_to_v(3.38), v_bot=_y_to_v(2.40), w_px=14)

    # Re-composite doors & window highlights to ensure opaque alpha=255 everywhere in FUSE_SIDE
    px_img = atlas.img.load()
    for py in range(y0, y1):
        for px in range(x0, x1):
            r, g, b, a = px_img[px, py]
            if a < 255:
                px_img[px, py] = (r, g, b, 255)


def _paint_b747_tail_fin(atlas: TextureAtlas) -> None:
    """
    Paint the dramatic Boeing 747-8I Sunrise vertical tail fin:
    Royal Boeing Blue field with sweeping Crimson-Orange & Warm Gold sunrise arcs
    soaring boldly from the fuselage root to the rudder tip!
    """
    x0, y0, x1, y1 = atlas.region_px("TAIL_FIN")
    w, h = x1 - x0, y1 - y0
    px_img = atlas.img.load()

    for px in range(x0, x1):
        u = (px - x0) / max(1, w - 1)
        for py in range(y0, y1):
            v = (py - y0) / max(1, h - 1)
            curve = v + 0.56 * (u ** 1.18) - 0.14
            if curve > 1.06:
                col = _shade_rgb(PEARL_WHITE, int(-10 * (1.0 - v)))
            elif curve > 0.72:
                gt = max(0.0, min(1.0, (curve - 0.72) / 0.34))
                col = _lerp_rgb(SUNRISE_ORANGE, SUNRISE_CRIMSON, gt)
            elif curve > 0.695:
                col = (252, 252, 254, 255)
            elif curve > 0.54:
                gt = max(0.0, min(1.0, (curve - 0.54) / 0.155))
                col = _lerp_rgb((254, 204, 66), SUNRISE_GOLD, gt)
            elif curve > 0.515:
                col = (252, 252, 254, 255)
            else:
                bt = max(0.0, min(1.0, 1.0 - curve / 0.515))
                col = _lerp_rgb(BOEING_BLUE, DARK_NAVY, bt * 0.45)

            shade = int(10 * (1.0 - v) - 8 * v)
            px_img[px, py] = _shade_rgb(col[:3], shade)

    def _draw_tail_detail(od: ImageDraw.ImageDraw) -> None:
        od.rectangle([x0, y0, x0 + int(w * 0.085), y1], fill=CHROME_LIGHT + (255,))
        rx = x0 + int(w * 0.72)
        od.line([(rx, y0), (rx, y1)], fill=(18, 24, 34, 200), width=3)
        for vf in (0.18, 0.36, 0.54, 0.72, 0.88):
            py = y0 + int(h * vf)
            od.line([(x0 + 32, py), (x1, py)], fill=(255, 255, 255, 24), width=1)
        for uf in (0.28, 0.50):
            px = x0 + int(w * uf)
            od.line([(px, y0), (px, y1)], fill=(12, 20, 32, 28), width=1)

    _apply_overlay(atlas, _draw_tail_detail)


def _paint_b747_wings(atlas: TextureAtlas) -> None:
    """
    Paint realistic Boeing 747-8 composite wings with alpha-blended coroguard center spar box,
    chrome leading-edge slats, flap/spoiler panel detail, NO STEP stencils, and
    Sunrise raked wingtip accent (zero opaque alpha bugs!).
    """
    for region, is_top in (("WING_TOP", True), ("WING_BOT", False)):
        x0, y0, x1, y1 = atlas.region_px(region)
        w, h = x1 - x0, y1 - y0
        surf = WING_GREY if is_top else _shade_rgb(WING_GREY, -18)[:3]
        px_img = atlas.img.load()
        for px in range(x0, x1):
            ut = (px - x0) / max(1, w - 1)
            root_ao = -16.0 * math.exp(-ut / 0.14)
            col = _shade_rgb(surf, int(root_ao))
            for py in range(y0, y1):
                px_img[px, py] = col

        def _draw_wing(od: ImageDraw.ImageDraw, x0=x0, y0=y0, x1=x1, y1=y1, w=w, h=h, is_top=is_top, surf=surf) -> None:
            slat_y = y0 + int(h * 0.14)
            od.rectangle([x0, y0, x1, slat_y], fill=CHROME_LIGHT + (255,))
            od.line([(x0, slat_y), (x1, slat_y)], fill=(78, 86, 98, 175), width=2)

            flap_y = y0 + int(h * 0.74)
            od.rectangle([x0, flap_y, x1, y1], fill=_shade_rgb(surf, -12))
            od.line([(x0, flap_y), (x1, flap_y)], fill=(72, 80, 92, 190), width=2)

            # Iconic Boeing darker grey coroguard center spar panel
            cg_x0, cg_x1 = x0 + int(w * 0.06), x0 + int(w * 0.80)
            cg_y0, cg_y1 = y0 + int(h * 0.24), y0 + int(h * 0.62)
            cg_col = COROGUARD_GREY if is_top else _shade_rgb(COROGUARD_GREY, -12)[:3]
            od.rectangle([cg_x0, cg_y0, cg_x1, cg_y1], fill=cg_col + (185 if is_top else 130,))

            for frac in (0.12, 0.25, 0.38, 0.52, 0.66, 0.78, 0.86):
                px = x0 + int(w * frac)
                od.line([(px, y0), (px, y1)], fill=(78, 86, 98, 65), width=1)
                if is_top and 0.15 < frac < 0.75:
                    od.rectangle(
                        [px - 22, y0 + int(h * 0.59), px - 4, flap_y - 4],
                        fill=_shade_rgb(surf, -10)[:3] + (190,),
                        outline=(78, 86, 98, 110),
                        width=1,
                    )

            for vfrac in (0.34, 0.52):
                py = y0 + int(h * vfrac)
                od.line([(x0, py), (x1, py)], fill=(86, 94, 108, 52), width=1)

            if is_top:
                od.rectangle(
                    [x0 + int(w * 0.14), y0 + int(h * 0.34), x0 + int(w * 0.44), y0 + int(h * 0.52)],
                    outline=(198, 46, 42, 165),
                    width=2,
                )
                od.rectangle(
                    [x0 + int(w * 0.50), y0 + int(h * 0.34), x0 + int(w * 0.72), y0 + int(h * 0.52)],
                    outline=(198, 46, 42, 165),
                    width=2,
                )

            # Signature Sunrise crimson, gold & royal Boeing blue raked wingtip!
            od.rectangle([x0 + int(w * 0.88), y0, x0 + int(w * 0.91), y1], fill=SUNRISE_CRIMSON + (255,))
            od.rectangle([x0 + int(w * 0.91), y0, x0 + int(w * 0.925), y1], fill=SUNRISE_GOLD + (255,))
            od.rectangle([x0 + int(w * 0.925), y0, x1, y1], fill=BOEING_BLUE + (255,))

        _apply_overlay(atlas, _draw_wing)


def _paint_b747_hstab(atlas: TextureAtlas) -> None:
    """Clean alpha-composited metallic horizontal stabilizer texture."""
    x0, y0, x1, y1 = atlas.region_px("HSTAB")
    w, h = x1 - x0, y1 - y0
    atlas.draw.rectangle([x0, y0, x1, y1], fill=WING_GREY + (255,))

    def _draw_hs(od: ImageDraw.ImageDraw) -> None:
        od.rectangle([x0, y0, x1, y0 + int(h * 0.14)], fill=CHROME_LIGHT + (255,))
        ey = y0 + int(h * 0.70)
        od.rectangle([x0, ey, x1, y1], fill=_shade_rgb(WING_GREY, -14))
        od.line([(x0, ey), (x1, ey)], fill=(72, 80, 92, 185), width=2)
        for frac in (0.25, 0.5, 0.75):
            px = x0 + int(w * frac)
            od.line([(px, y0), (px, y1)], fill=(86, 94, 108, 52), width=1)

    _apply_overlay(atlas, _draw_hs)


def _paint_b747_nacelle(atlas: TextureAtlas) -> None:
    """
    Paint GEnx-2B67 turbofan nacelles with brushed chrome inlet lips, pearl-white fan cowls,
    Royal Boeing Blue band framed by Sunrise Gold & Crimson pinstripes, hazard chevrons,
    and heat-tinted dark titanium exhaust nozzles (100% opaque alpha=255, zero coplanar overlay!).
    """
    x0, y0, x1, y1 = atlas.region_px("NACELLE")
    w, h = x1 - x0, y1 - y0
    lip_x = x0 + int(w * 0.15)
    exh_x = x0 + int(w * 0.72)
    band_x0 = lip_x + int((exh_x - lip_x) * 0.14)
    band_x1 = lip_x + int((exh_x - lip_x) * 0.56)
    px_img = atlas.img.load()

    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        sheen = int(24 * math.sin(vt * math.pi * 2.0))
        cowl_shade = int(12 * math.cos((vt - 0.25) * math.pi * 2.0))
        c_lip = _shade_rgb((218, 224, 232), sheen)
        c_cowl = _shade_rgb(PEARL_WHITE, cowl_shade)
        for px in range(x0, lip_x):
            px_img[px, py] = c_lip
        for px in range(lip_x, exh_x):
            px_img[px, py] = c_cowl
        for px in range(exh_x, x1):
            et = (px - exh_x) / max(1, x1 - exh_x)
            px_img[px, py] = _lerp_rgb((68, 74, 84), (44, 40, 46), et)

    def _draw_nac(od: ImageDraw.ImageDraw) -> None:
        od.rectangle([band_x0, y0, band_x1, y1], fill=BOEING_BLUE + (255,))
        od.rectangle([band_x0 - 8, y0, band_x0 - 3, y1], fill=SUNRISE_CRIMSON + (255,))
        od.rectangle([band_x0 - 3, y0, band_x0, y1], fill=(252, 252, 255, 255))
        od.rectangle([band_x1, y0, band_x1 + 3, y1], fill=(252, 252, 255, 255))
        od.rectangle([band_x1 + 3, y0, band_x1 + 8, y1], fill=SUNRISE_GOLD + (255,))
        od.line([(lip_x, y0), (lip_x, y1)], fill=(72, 80, 94, 185), width=2)
        rev_x = lip_x + int((exh_x - lip_x) * 0.72)
        od.line([(rev_x, y0), (rev_x, y1)], fill=(68, 76, 88, 145), width=2)
        for v_side in (0.25, 0.75):
            ty = y0 + int(h * v_side)
            tx = lip_x + 18
            od.polygon([(tx, ty - 7), (tx + 12, ty), (tx, ty + 7)], fill=(210, 42, 42, 240))
        od.line([(exh_x - 2, y0), (exh_x - 2, y1)], fill=(156, 166, 180, 175), width=2)
        for py in range(y0, y1, 12):
            od.line([(exh_x, py), (exh_x + 32, py)], fill=(116, 122, 134, 72), width=1)

    _apply_overlay(atlas, _draw_nac)


def _paint_b747_extra_detail(atlas: TextureAtlas) -> None:
    """Clean alpha-composited belly fairing aluminum-grey + dark charcoal frame swatch."""
    x0, y0, x1, y1 = atlas.region_px("EXTRA_DETAIL")
    atlas.draw.rectangle([x0, y0, x1, y1], fill=BELLY_GREY + (255,))

    def _draw_ext(od: ImageDraw.ImageDraw) -> None:
        for px in range(x0, x1 - 128, 32):
            od.line([(px, y0), (px, y1)], fill=(86, 94, 108, 38), width=1)
        od.rectangle([x1 - 128, y0, x1, y1], fill=(24, 28, 36, 255))

    _apply_overlay(atlas, _draw_ext)


def _paint_b747_glass(atlas: TextureAtlas) -> None:
    """Clear reflective sky-blue aviation windshield glass with true alpha-composited sheen."""
    x0, y0, x1, y1 = atlas.region_px("GLASS")
    w, h = x1 - x0, y1 - y0
    px_img = atlas.img.load()
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        col = _lerp_rgb((52, 98, 152), (24, 48, 78), vt, alpha=98)
        for px in range(x0, x1):
            px_img[px, py] = col

    def _draw_gl(od: ImageDraw.ImageDraw) -> None:
        od.polygon(
            [(x0 + int(w * 0.14), y0), (x0 + int(w * 0.34), y0), (x0 + int(w * 0.12), y1), (x0, y1)],
            fill=(210, 234, 255, 118),
        )
        od.polygon(
            [(x0 + int(w * 0.52), y0), (x0 + int(w * 0.62), y0), (x0 + int(w * 0.42), y1), (x0 + int(w * 0.34), y1)],
            fill=(190, 222, 255, 92),
        )
        od.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(18, 26, 38, 215), width=4)

    _apply_overlay(atlas, _draw_gl)


def _paint_b747_cockpit_int(atlas: TextureAtlas) -> None:
    """Fully opaque interior cockpit fabric/panel texture."""
    x0, y0, x1, y1 = atlas.region_px("COCKPIT_INT")
    atlas.draw.rectangle([x0, y0, x1, y1], fill=(34, 40, 48, 255))
    atlas.draw.rectangle([x0 + 8, y0 + 8, x0 + 120, y1 - 8], fill=(54, 62, 74, 255))
    atlas.draw.rectangle([x0 + 132, y0 + 8, x1 - 8, y1 - 8], fill=(24, 28, 36, 255))


def paint_atlas() -> TextureAtlas:
    atlas = TextureAtlas()
    atlas.paint_defaults(
        primary_rgb=BOEING_BLUE,
        accent_rgb=SUNRISE_CRIMSON,
        fuselage_rgb=PEARL_WHITE,
        belly_rgb=BELLY_GREY,
        wing_rgb=WING_GREY,
        nacelle_rgb=PEARL_WHITE,
    )
    _paint_b747_fuselage_sunrise(atlas)
    _paint_b747_tail_fin(atlas)
    _paint_b747_wings(atlas)
    _paint_b747_hstab(atlas)
    _paint_b747_nacelle(atlas)
    _paint_b747_extra_detail(atlas)
    _paint_b747_glass(atlas)
    _paint_b747_cockpit_int(atlas)
    atlas.paint_cockpit_glow()
    return atlas


# ---------------------------------------------------------------------------
# Full 3D Model Assembly
# ---------------------------------------------------------------------------

def _add_wing_pylon_fairing(
    mesh: MeshBuilder,
    atlas: TextureAtlas,
    cx: float,
    y_bot: float,
    y_top: float,
    z_front: float,
    z_back: float,
    half_w: float,
) -> None:
    """Add a sleek contoured underwing pylon strut bridge directly between engine & wing LE."""
    uv = atlas.sub_uv("WING_BOT", 0.08, 0.12, 0.45, 0.58)
    rings = [
        [
            (cx, y_bot, z_front),
            (cx + half_w, y_bot, z_front - 0.55),
            (cx, y_bot, z_back),
            (cx - half_w, y_bot, z_front - 0.55),
        ],
        [
            (cx, y_top, z_front - 0.35),
            (cx + half_w * 1.15, y_top, z_front - 0.85),
            (cx, y_top, z_back - 0.25),
            (cx - half_w * 1.15, y_top, z_front - 0.85),
        ],
    ]
    mesh.add_loft(rings, lambda *_: uv, closed_ring=True)


def _add_fuselage_details(mesh: MeshBuilder, atlas: TextureAtlas) -> None:
    """Add SATCOM radome hump, VHF blade antennas, and lower fuselage anti-collision fairing."""
    uv_white = atlas.sub_uv("FUSE_SIDE", 0.40, 0.03, 0.48, 0.09)
    uv_metal = atlas.uv_box("GEAR_METAL")

    # Sculpted SATCOM antenna blister on upper-deck aft spine (iconic 747-8 detail!)
    sat_rings = []
    for t, rx, h in ((0.0, 0.08, 0.03), (0.25, 0.28, 0.15), (0.60, 0.30, 0.16), (0.85, 0.20, 0.10), (1.0, 0.06, 0.02)):
        z = 4.90 - t * 2.10
        yc_s, *_ = b747_main_profile(z)
        base_y = eval_b747_point(z, math.pi * 0.5)[1] - 0.05
        ring = [
            (math.cos(2.0 * math.pi * i / 10) * rx, base_y + max(0.0, math.sin(2.0 * math.pi * i / 10)) * h, z)
            for i in range(10)
        ]
        sat_rings.append(ring)
    mesh.add_loft(sat_rings, lambda *_: uv_white, closed_ring=True, cap_start=uv_white, cap_end=uv_white)

    # Dorsal VHF blade antennas along spine
    for az, ah in ((7.80, 0.24), (-4.20, 0.22)):
        by = eval_b747_point(az, math.pi * 0.5)[1] - 0.03
        mesh.add_box(-0.025, by, az - 0.18, 0.025, by + ah, az + 0.14, uv_metal)

    # Subtle twin pitot/AOA sensor strakes below forward nose
    for side in (1.0, -1.0):
        px = side * 0.62
        mesh.add_box(px - 0.02, 1.56, 12.60, px + 0.02, 1.66, 12.90, uv_metal)


def build_model(atlas: TextureAtlas) -> ModelBuilder:
    model = ModelBuilder(AIRCRAFT_ID)
    fuse = model.add_bone("fuselage", (0.0, 0.0, 0.0))

    # 1. Sculpted double-deck Boeing 747-8 fuselage (extra-smooth stations at nose, brow & hump)
    z_stations = [
        14.80, 14.69, 14.46, 14.12, 13.66, 13.10, 12.52, 12.15,
        11.75, 11.42, 11.10, 10.78, 10.45, 10.12, 9.75, 8.95,
        7.80, 6.40, 5.00, 3.80, 2.30, 0.80, -0.70, -2.00,
        -3.20, -4.80, -6.40, -8.00, -9.60, -11.20, -12.60, -13.80,
        -14.65, -15.20,
    ]
    loft_b747_fuselage(fuse, z_stations, atlas, n_seg=32, cutout_fn=_ws_cutout)

    # 2. Upper-deck 3D flight deck interior (strictly enclosed inside curved forehead shell!)
    build_cockpit_interior(
        model,
        atlas,
        z_front=11.15,
        z_back=9.60,
        y_floor=3.50,
        half_width=0.54,
        headroom=0.82,
        seats=2,
        yoke_style="yoke",
    )

    # 3. Upper-deck curved 6-pane translucent windshield + 3D dark structural mullions
    build_b747_windshield(model, atlas)

    # 4. Sculpted Karman wingbox belly fairing
    build_belly_fairing(
        fuse,
        atlas,
        z_front=6.10,
        z_back=-2.90,
        y_top=2.24,
        y_bot=0.96,
        half_width=1.62,
    )

    # 5. Swept supercritical main wings + signature 747-8 raked wingtips (wingspan = 26.90 m!)
    wing_stations = [
        # (x, y, z_lead, z_trail, half_thick, camber, twist_deg)
        (1.00, 1.92, 5.60, -1.60, 0.34, 0.025, 1.6),
        (1.55, 1.98, 5.00, -1.52, 0.32, 0.025, 1.4),
        (3.20, 2.15, 3.65, -1.32, 0.28, 0.024, 0.8),
        (4.60, 2.32, 2.50, -1.75, 0.25, 0.022, 0.4),
        (6.50, 2.55, 0.92, -2.55, 0.20, 0.020, 0.0),
        (8.20, 2.75, -0.45, -3.30, 0.16, 0.018, -0.4),
        (10.55, 3.04, -2.35, -4.40, 0.115, 0.015, -0.8),
        (11.75, 3.18, -3.30, -4.92, 0.09, 0.012, -1.0),
        # Signature sharply swept raked wingtips (NOT vertical winglets!)
        (12.60, 3.31, -4.55, -5.65, 0.062, 0.008, -1.2),
        (13.45, 3.43, -5.95, -6.48, 0.036, 0.004, -1.5),
    ]
    from tools.aircraft_kit import loft_airfoil_wing
    loft_airfoil_wing(fuse, wing_stations, atlas, mirror_x=True, airfoil_pts=16, cap_tip=True)

    # 6. Four streamlined flap track canoes per wing (8 total)
    canoe_specs = [
        (3.35, 1.96, -0.25, -2.10, 0.14),
        (5.75, 2.27, -1.15, -2.95, 0.13),
        (8.00, 2.56, -2.10, -3.72, 0.11),
        (10.25, 2.86, -3.22, -4.60, 0.095),
    ]
    build_flap_canoes(fuse, atlas, canoe_specs, mirror_x=True)

    # 7. Hinged outboard ailerons (`aileron_left`, `aileron_right`)
    build_ailerons(
        model,
        atlas,
        inboard=(9.15, 2.86, -3.55, -3.86, 0.055),
        outboard=(11.55, 3.15, -4.62, -4.90, 0.042),
    )

    # 8. Four underwing GEnx-2B67 turbofan nacelles with 16-tooth 3D serrated chevron nozzles!
    #    Pass livery_band=False (full Sunrise livery painted directly onto 1024x1024 atlas!).
    nacelle_specs = [
        (0, +4.60, 1.40, 3.70, 1.20, 0.68, (+4.60, 2.34, 1.95)),  # Port inboard
        (1, -4.60, 1.40, 3.70, 1.20, 0.68, (-4.60, 2.34, 1.95)),  # Starboard inboard
        (2, +8.20, 1.65, 0.80, -1.50, 0.62, (+8.20, 2.75, -0.95)),  # Port outboard
        (3, -8.20, 1.65, 0.80, -1.50, 0.62, (-8.20, 2.75, -0.95)),  # Starboard outboard
    ]
    for fan_idx, cx, cy, zf, zb, rad, p_tgt in nacelle_specs:
        build_turbofan_nacelle(
            model,
            atlas,
            fan_index=fan_idx,
            cx=cx,
            cy=cy,
            z_front=zf,
            z_back=zb,
            radius=rad,
            pylon_target=p_tgt,
            chevrons=16,
            livery_band=False,
            segments=32,
        )
        # Forward leading-edge pylon bridge blends the forward-slung nacelle cleanly into the wing
        _add_wing_pylon_fairing(
            fuse,
            atlas,
            cx=cx,
            y_bot=cy + rad * 0.72,
            y_top=p_tgt[1] + 0.01,
            z_front=zf - 0.42,
            z_back=zb + 0.35,
            half_w=rad * 0.15,
        )

    # 9. Majestic tall swept vertical tail fin + dorsal spine fillet + hinged `rudder`
    #    Pass livery_stripe=False (Sunrise tail graphics painted directly on TAIL_FIN!).
    tail_sections = [
        (3.10, -8.10, -13.60, 0.25),
        (3.95, -9.15, -13.95, 0.21),
        (5.25, -10.85, -14.42, 0.16),
        (6.55, -12.60, -14.86, 0.12),
        (7.58, -13.85, -15.16, 0.08),
        (7.75, -14.12, -15.16, 0.048),
    ]
    build_tail_fin(
        model,
        atlas,
        sections=tail_sections,
        rudder_hinge_frac=0.72,
        dorsal_fillet=(3.46, -5.60, -9.10, 0.92, 0.21),
        livery_stripe=False,
    )

    # 10. Swept horizontal stabilizers + hinged `elevator`
    hstab_sections = [
        (0.50, 2.82, -11.00, -14.05, 0.16),
        (1.80, 2.98, -11.95, -14.40, 0.13),
        (3.35, 3.17, -13.15, -14.80, 0.09),
        (4.55, 3.32, -14.10, -15.12, 0.055),
    ]
    build_hstab(model, atlas, sections=hstab_sections, elevator_hinge_frac=0.72, mirror_x=True)

    # 11. Heavy 18-wheel multi-bogie retractable landing gear (dual nose + FOUR 4-wheel main bogies!)
    #     Lowest tire contact strictly ~Y = 0.0.
    nose_spec = {
        "z": 11.40,
        "top_y": 1.32,
        "wheel_r": 0.23,
        "wheel_w": 0.12,
        "track": 0.20,
        "strut_r": 0.068,
    }
    main_specs = [
        # Wing main gear (4-wheel bogies, port & starboard)
        {
            "side": +1, "bone": "gear_left",
            "x": 2.60, "z": -0.95, "top_y": 1.98,
            "wheel_r": 0.28, "wheel_w": 0.14, "rows": 2, "cols": 2,
            "bogie_len": 0.68, "track": 0.22, "strut_r": 0.095,
        },
        {
            "side": -1, "bone": "gear_right",
            "x": 2.60, "z": -0.95, "top_y": 1.98,
            "wheel_r": 0.28, "wheel_w": 0.14, "rows": 2, "cols": 2,
            "bogie_len": 0.68, "track": 0.22, "strut_r": 0.095,
        },
        # Inboard body main gear (iconic 747 dual aft 4-wheel bogies!)
        {
            "side": +1, "bone": "gear_left",
            "x": 1.02, "z": -2.25, "top_y": 1.18,
            "wheel_r": 0.28, "wheel_w": 0.14, "rows": 2, "cols": 2,
            "bogie_len": 0.68, "track": 0.22, "strut_r": 0.090,
        },
        {
            "side": -1, "bone": "gear_right",
            "x": 1.02, "z": -2.25, "top_y": 1.18,
            "wheel_r": 0.28, "wheel_w": 0.14, "rows": 2, "cols": 2,
            "bogie_len": 0.68, "track": 0.22, "strut_r": 0.090,
        },
    ]
    build_landing_gear(model, atlas, nose_spec=nose_spec, main_specs=main_specs, bay_doors=True)

    # 12. SATCOM radome, VHF antennas & sensor strakes
    _add_fuselage_details(fuse, atlas)

    # 13. Jewel-like navigation & strobe lights + flush red anti-collision beacons
    #     Tucked neatly inside tip bounds so overall span = 26.90m, length = 30.00m exact!
    build_lights(
        model,
        atlas,
        port_tip=(+13.36, 3.43, -6.02),
        stbd_tip=(-13.36, 3.43, -6.02),
        tail_pos=(0.0, 3.12, -15.10),
        dorsal_beacon=(0.0, 4.61, 6.20),
        ventral_beacon=(0.0, 0.96, 1.50),
        size=0.085,
    )

    return model


def write_data_json() -> Path:
    """Write compact tactical-scale `data/modern_airliners/aircraft/boeing_747_8.json`."""
    # Pilot on upper-deck flight deck at z=10.10 (<= 10.2 so cameraZoom 36.0 >= (10.10+15.20)+8.0=33.3)
    # 18 seats total: upper deck cockpit (2) + upper deck lounge (6) + main deck widebody cabin (10)
    seats: List[Vec3] = [
        # Upper-deck cockpit (Pilot + First Officer)
        (+0.42, 3.55, 10.10),
        (-0.42, 3.55, 10.10),
        # Upper-deck business cabin
        (+0.50, 3.52, 7.60),
        (-0.50, 3.52, 7.60),
        (+0.50, 3.50, 5.60),
        (-0.50, 3.50, 5.60),
        (+0.50, 3.48, 3.60),
        (-0.50, 3.48, 3.60),
        # Main-deck forward, mid & aft cabin
        (+0.92, 2.38, 10.20),
        (-0.92, 2.38, 10.20),
        (+0.92, 2.38, 6.60),
        (-0.92, 2.38, 6.60),
        (+0.92, 2.38, 3.00),
        (-0.92, 2.38, 3.00),
        (+0.92, 2.38, -0.80),
        (-0.92, 2.38, -0.80),
        (+0.92, 2.42, -4.60),
        (-0.92, 2.42, -4.60),
    ]

    # 18 bounding boxes covering fuselage, hump, wings, tail fin & horizontal stabilizers
    bounding_boxes = [
        # Fuselage (nose to APU tailcone)
        {"width": 2.6, "height": 2.4, "x": 0.0, "y": 2.35, "z": 12.6},
        {"width": 2.9, "height": 3.5, "x": 0.0, "y": 2.85, "z": 8.6},
        {"width": 2.9, "height": 3.5, "x": 0.0, "y": 2.85, "z": 4.8},
        {"width": 3.1, "height": 3.2, "x": 0.0, "y": 2.65, "z": 1.0},
        {"width": 2.9, "height": 2.8, "x": 0.0, "y": 2.45, "z": -3.0},
        {"width": 2.5, "height": 2.4, "x": 0.0, "y": 2.55, "z": -7.0},
        {"width": 2.0, "height": 2.0, "x": 0.0, "y": 2.75, "z": -10.8},
        {"width": 1.4, "height": 1.5, "x": 0.0, "y": 2.95, "z": -13.9},
        # Vertical tail fin
        {"width": 0.9, "height": 4.4, "x": 0.0, "y": 5.45, "z": -12.6},
        # Port & starboard swept wings + raked wingtips
        {"width": 4.2, "height": 1.1, "x": 3.8, "y": 2.25, "z": 0.8},
        {"width": 4.0, "height": 1.0, "x": 7.4, "y": 2.65, "z": -1.4},
        {"width": 3.4, "height": 0.8, "x": 10.6, "y": 3.05, "z": -3.6},
        {"width": 2.2, "height": 0.6, "x": 12.6, "y": 3.35, "z": -5.6},
        {"width": 4.2, "height": 1.1, "x": -3.8, "y": 2.25, "z": 0.8},
        {"width": 4.0, "height": 1.0, "x": -7.4, "y": 2.65, "z": -1.4},
        {"width": 3.4, "height": 0.8, "x": -10.6, "y": 3.05, "z": -3.6},
        {"width": 2.2, "height": 0.6, "x": -12.6, "y": 3.35, "z": -5.6},
        # Horizontal stabilizer
        {"width": 9.0, "height": 0.9, "x": 0.0, "y": 3.05, "z": -13.4},
    ]

    # Wingtip vortices + quad GEnx-2B67 exhaust trails
    trails = [
        {"x": +13.45, "y": 3.43, "z": -6.30, "size": 0.28, "rotate": 0.0, "gray": 0.96, "length": 64},
        {"x": -13.45, "y": 3.43, "z": -6.30, "size": 0.28, "rotate": 0.0, "gray": 0.96, "length": 64},
        {"x": +4.60, "y": 1.40, "z": 1.05, "size": 0.56, "rotate": 0.0, "gray": 0.94, "length": 72},
        {"x": -4.60, "y": 1.40, "z": 1.05, "size": 0.56, "rotate": 0.0, "gray": 0.94, "length": 72},
        {"x": +8.20, "y": 1.65, "z": -1.65, "size": 0.50, "rotate": 0.0, "gray": 0.94, "length": 72},
        {"x": -8.20, "y": 1.65, "z": -1.65, "size": 0.50, "rotate": 0.0, "gray": 0.94, "length": 72},
    ]

    return write_aircraft_json(
        AIRCRAFT_ID,
        seats=seats,
        bounding_boxes=bounding_boxes,
        trails=trails,
    )


def build() -> None:
    atlas = paint_atlas()
    model = build_model(atlas)
    bb_path, tex_path, quads = model.save(atlas)
    json_path = write_data_json()
    print(f"[{AIRCRAFT_ID}] Built {quads:,} quads -> {bb_path.name}, {tex_path.name}, {json_path.name}")


if __name__ == "__main__":
    build()
