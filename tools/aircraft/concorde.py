#!/usr/bin/env python3
"""
High-craft 3D model & 1024x1024 orthographic livery builder for Concorde (`concorde`).

Compact tactical scale (matches AirlinerSpec.java & validate_assets.py):
  - Length:   25.00 m (z = +12.20 pitot tip to -12.80 tailcone stinger)
  - Wingspan: 10.40 m (x = -5.20 to +5.20 ogival delta wingtips)
  - Height:    5.00 m (y = 0.00 tire ground contact to 5.00 vertical fin tip)
  - Engines:  4x Rolls-Royce/Snecma Olympus 593 in twin underwing rectangular boxes
              at x = ±1.85, ±2.45, y = 1.25, z = -3.20..-7.40
  - Special:  Animated droop_nose (hinge (0.0, 2.14, 8.55), +12.5 deg pitch down),
              4 dual-layer Mach-diamond afterburner plumes (pivot (0.0, 1.25, -7.40)),
              dual-layer supersonic cockpit windshield + glowing instrument deck,
              no coplanar `livery` overlay — full classic supersonic tricolor livery
              baked directly onto the 1024x1024 TextureAtlas.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Callable, List, Sequence, Tuple

# Ensure `tools/` is importable when invoked directly as `python3 tools/aircraft/concorde.py`
_TOOLS_DIR = Path(__file__).resolve().parent.parent
if str(_TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(_TOOLS_DIR))

from aircraft_kit import (  # noqa: E402
    MeshBuilder,
    ModelBuilder,
    RGB,
    TextureAtlas,
    Vec3,
    _lerp_rgb,
    _shade_rgb,
    build_belly_fairing,
    build_cockpit_interior,
    build_flap_canoes,
    build_landing_gear,
    build_lights,
    build_tail_fin,
    build_windshield,
    eval_fuselage_point,
    loft_airfoil_wing,
    loft_fuselage,
    write_aircraft_json,
)

AIRCRAFT_ID = "concorde"

# Primary classic flagship supersonic palette
PEARL_WHITE: RGB = (247, 249, 252)
SILVER_BELLY: RGB = (188, 195, 206)
WING_WHITE: RGB = (243, 246, 251)
WING_UNDER: RGB = (202, 209, 220)
SUPERSONIC_NAVY: RGB = (11, 35, 81)      # #0B2351
SUPERSONIC_CRIMSON: RGB = (200, 16, 46)  # #C8102E
TITANIUM_DARK: RGB = (62, 68, 78)
RADOME_SLATE: RGB = (28, 33, 40)

# Key aircraft coordinates (meters)
Z_NOSE_PITOT = 12.20
Z_RADOME_TIP = 11.62
Z_HINGE = 8.55
Y_HINGE = 2.14
Z_TAIL_TIP = -12.80

# Engine geometry (aligned exactly to AirlinerSpec.java exhaust offsets)
ENG_Y = 1.25
ENG_Z_INTAKE = -3.20
ENG_Z_BOX_END = -6.68
ENG_Z_NOZZLE = -7.40
ENG_CENTERS_X = (1.85, 2.45)  # mirrored to starboard (-1.85, -2.45)
ENG_BOX_TOP = 1.53
ENG_BOX_BOT = 0.99


# ---------------------------------------------------------------------------
# Parametric Supersonic Slender Fuselage Contour
# ---------------------------------------------------------------------------

def _smoothstep(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def fuselage_profile(z: float) -> Tuple[float, float, float, float, float, float]:
    """
    Return (yc, rx, ry_top, ry_bot, top_exp, bot_exp) along Z for Concorde.
    Produces a razor-slender needle nose, sculpted sloped cockpit forehead
    (dropping cleanly from y=2.86 at z=7.25 down to y=2.52 at hinge z=8.55),
    constant pencil-thin supersonic cabin, and gracefully tapered tailcone stinger.
    """
    if z >= Z_RADOME_TIP:
        # Pitot base collar stub (actual needle pitot built separately)
        return (2.06, 0.032, 0.032, 0.032, 2.0, 2.0)

    if z >= Z_HINGE:
        # Droop nose ogive cone: z=11.62 (radome tip) -> z=8.55 (hinge joint)
        t = (Z_RADOME_TIP - z) / (Z_RADOME_TIP - Z_HINGE)  # 0 tip -> 1 hinge
        r_curve = t ** 0.72
        yc = 2.06 + 0.02 * _smoothstep(t)
        rx = max(0.035, 0.505 * r_curve)
        # Slightly flatter top nose crown & fuller keel on real Concorde droop nose
        ry_top = max(0.032, 0.440 * (t ** 0.76))
        ry_bot = max(0.035, 0.495 * (t ** 0.70))
        return (yc, rx, ry_top, ry_bot, 2.05, 2.0)

    if z >= 7.15:
        # Sculpted supersonic cockpit forehead rising cleanly behind the droop hinge
        t = (Z_HINGE - z) / (Z_HINGE - 7.15)  # 0 hinge -> 1 cabin brow
        s = _smoothstep(t)
        yc = 2.08 + 0.06 * s
        rx = 0.505 + 0.135 * s
        ry_top = 0.440 + 0.280 * (t ** 0.85)  # crown rises 2.52 -> 2.86!
        ry_bot = 0.495 + 0.165 * s            # belly lowers 1.585 -> 1.48!
        top_exp = 2.05 + 0.15 * s
        return (yc, rx, ry_top, ry_bot, top_exp, 2.05)

    if z >= -5.60:
        # Pencil-thin main supersonic cabin tube (constant cross-section)
        return (2.14, 0.640, 0.720, 0.660, 2.20, 2.08)

    if z >= Z_TAIL_TIP:
        # Long sleek supersonic tailcone stinger (-5.60 -> -12.80)
        t = (-5.60 - z) / (-5.60 - Z_TAIL_TIP)  # 0 cabin -> 1 stinger tip
        # Crown slopes down very gently; belly sweeps up gracefully for takeoff rotation clearance!
        yc = 2.14 + 0.04 * math.sin(t * math.pi * 0.7) - 0.12 * (t ** 1.6)
        rx = max(0.032, 0.640 * ((1.0 - t) ** 0.92))
        ry_top = max(0.030, 0.720 * ((1.0 - t) ** 1.05))
        ry_bot = max(0.028, 0.660 * ((1.0 - t) ** 0.78))
        exp = 2.20 - 0.20 * t
        return (yc, rx, ry_top, ry_bot, exp, exp)

    return (2.02, 0.030, 0.028, 0.028, 2.0, 2.0)


def _windshield_cutout(z_mid: float, th_mid: float) -> bool:
    """Open the main fuselage loft behind the droop hinge for the curved dual-layer windshield."""
    if 7.36 <= z_mid <= Z_HINGE + 0.02:
        # theta = pi/2 is top crown; cutout spans front-upper wraparound panes cleanly
        if 0.44 <= th_mid <= math.pi - 0.44:
            return True
    return False


# ---------------------------------------------------------------------------
# Custom Classic Concorde 1024x1024 Orthographic Texture Painting
# ---------------------------------------------------------------------------

def paint_concorde_atlas(atlas: TextureAtlas) -> None:
    """Paint the full classic supersonic flagship livery directly onto the 1024x1024 atlas."""
    atlas.paint_defaults(
        primary_rgb=SUPERSONIC_NAVY,
        accent_rgb=SUPERSONIC_CRIMSON,
        fuselage_rgb=PEARL_WHITE,
        belly_rgb=SILVER_BELLY,
        wing_rgb=WING_WHITE,
        nacelle_rgb=PEARL_WHITE,
    )
    _paint_fuselage_livery(atlas)
    _paint_wing_livery(atlas)
    _paint_tricolor_tail_fin(atlas)
    _paint_olympus_nacelle_tex(atlas)
    _paint_concorde_cockpit_glow(atlas)
    _paint_concorde_glass(atlas)
    _paint_concorde_afterburner(atlas)
    _paint_concorde_extra_detail(atlas)


def _paint_fuselage_livery(atlas: TextureAtlas) -> None:
    x0, y0, x1, y1 = atlas.region_px("FUSE_SIDE")
    w, h = x1 - x0, y1 - y0
    d = atlas.draw

    z_span = Z_NOSE_PITOT - Z_TAIL_TIP

    def u_of_z(z: float) -> float:
        return (Z_NOSE_PITOT - z) / z_span

    # Base cylindrical pearl-white to silver-grey belly shading
    belly_v = 0.68
    belly_y = y0 + int(h * belly_v)
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        if py < belly_y:
            hi = math.exp(-((vt - 0.21) / 0.16) ** 2) * 8.0
            ao = -max(0.0, (vt - 0.48) / 0.28) * 12.0
            col = _shade_rgb(PEARL_WHITE, int(hi + ao))
        else:
            bt = (py - belly_y) / max(1, y1 - belly_y)
            col = _shade_rgb(SILVER_BELLY, int(-26 * bt))
        d.line([(x0, py), (x1 - 1, py)], fill=col)

    # Crisp opaque belly separation trim
    d.line([(x0, belly_y), (x1 - 1, belly_y)], fill=(138, 148, 162, 255), width=2)

    # Anti-thermal dielectric charcoal radome nose tip + brushed titanium collar
    u_rad_end = u_of_z(11.18)
    rx_end = x0 + int(w * u_rad_end)
    for px in range(x0, rx_end):
        rt = (px - x0) / max(1, rx_end - x0)
        d.line([(px, y0), (px, y1 - 1)], fill=_lerp_rgb((20, 24, 30), (46, 52, 62), rt))
    d.rectangle([rx_end - 2, y0, rx_end + 2, y1], fill=(176, 184, 196, 255))

    u_hinge = u_of_z(Z_HINGE)

    # Very subtle opaque anti-glare strip along top nose ridge just ahead of visor (keeps droop nose gleaming white!)
    d.polygon(
        [
            (x0 + int(w * u_of_z(9.65)), y0),
            (x0 + int(w * u_hinge), y0),
            (x0 + int(w * u_hinge), y0 + int(h * 0.13)),
            (x0 + int(w * u_of_z(9.65)), y0 + int(h * 0.04)),
        ],
        fill=(32, 38, 48, 255),
    )

    # Subtle opaque circumferential & stringer panel seams (BEFORE cheatlines & windows so stripes stay crisp!)
    step_x = 34
    hx = x0 + int(w * u_hinge)
    for px in range(x0 + step_x, x1, step_x):
        if px <= rx_end + 4 or abs(px - hx) < 8:
            continue
        d.line([(px, y0), (px, belly_y - 2)], fill=(228, 232, 239, 255), width=1)
        d.line([(px, belly_y + 2), (px, y1 - 1)], fill=(166, 174, 186, 255), width=1)
    for vf in (0.18, 0.31, 0.49):
        py = y0 + int(h * vf)
        d.line([(rx_end + 4, py), (x1 - 1, py)], fill=(232, 236, 242, 255), width=1)
    for vf in (0.78, 0.90):
        py = y0 + int(h * vf)
        d.line([(rx_end + 4, py), (x1 - 1, py)], fill=(168, 176, 188, 255), width=1)

    # Iconic sweeping navy-blue & crimson-red supersonic speed cheatlines
    u_cl_tip = u_of_z(9.65)
    u_cl_full = u_of_z(8.15)
    u_cl_tail_start = u_of_z(-6.80)
    u_cl_tail_end = u_of_z(-11.45)

    def px_u(u: float) -> int:
        return x0 + int(w * u)

    def py_v(v: float) -> int:
        return y0 + int(h * v)

    navy_poly = [
        (px_u(u_cl_tip), py_v(0.568)),
        (px_u(u_cl_full), py_v(0.505)),
        (px_u(u_cl_tail_start), py_v(0.505)),
        (px_u(u_cl_tail_end), py_v(0.478)),
        (px_u(u_cl_tail_end), py_v(0.520)),
        (px_u(u_cl_tail_start), py_v(0.595)),
        (px_u(u_cl_full), py_v(0.595)),
        (px_u(u_cl_tip), py_v(0.580)),
    ]
    d.polygon(navy_poly, fill=SUPERSONIC_NAVY + (255,))

    # Crisp opaque white separator pinstripe between navy & crimson
    d.line(
        [(px_u(u_cl_full), py_v(0.602)), (px_u(u_cl_tail_start), py_v(0.602))],
        fill=(248, 250, 254, 255),
        width=3,
    )

    crimson_poly = [
        (px_u(u_cl_tip + 0.015), py_v(0.586)),
        (px_u(u_cl_full), py_v(0.608)),
        (px_u(u_cl_tail_start), py_v(0.608)),
        (px_u(u_cl_tail_end - 0.008), py_v(0.532)),
        (px_u(u_cl_tail_end - 0.008), py_v(0.556)),
        (px_u(u_cl_tail_start), py_v(0.656)),
        (px_u(u_cl_full), py_v(0.656)),
    ]
    d.polygon(crimson_poly, fill=SUPERSONIC_CRIMSON + (255,))

    # Heat-resistant brushed titanium aft tailcone stinger cap (u = 0.90..1.00)
    u_stinger = u_of_z(-10.25)
    sx0 = px_u(u_stinger)
    for px in range(sx0, x1):
        st = (px - sx0) / max(1, x1 - sx0)
        d.line([(px, y0), (px, y1 - 1)], fill=_lerp_rgb((210, 216, 224), (78, 84, 94), st ** 0.9))

    # Crisp opaque dark hinge parting seam at the droop-nose pivot station
    d.line([(hx, y0), (hx, y1 - 1)], fill=(64, 72, 86, 255), width=2)
    d.line([(hx + 2, y0), (hx + 2, y1 - 1)], fill=(238, 242, 248, 255), width=1)

    # Signature small, closely-spaced supersonic Concorde cabin windows (strictly opaque alpha=255!)
    def draw_opaque_windows(u_start: float, u_end: float, count: int, v_center: float = 0.415) -> None:
        cy = py_v(v_center)
        hw, hh = 3, 6
        for i in range(count):
            t = i / max(1, count - 1) if count > 1 else 0.5
            cx = px_u(u_start + (u_end - u_start) * t)
            d.rounded_rectangle([cx - hw - 1, cy - hh - 1, cx + hw + 1, cy + hh + 1], radius=2, fill=(170, 180, 194, 255))
            d.rounded_rectangle([cx - hw, cy - hh, cx + hw, cy + hh], radius=1, fill=(16, 28, 46, 255))
            d.rectangle([cx - hw + 1, cy - hh + 1, cx + hw - 1, cy - 1], fill=(78, 118, 160, 255))

    u_door1 = u_of_z(5.85)
    u_door2 = u_of_z(0.15)
    draw_opaque_windows(u_of_z(5.10), u_of_z(0.85), 13)
    draw_opaque_windows(u_of_z(-0.55), u_of_z(-5.85), 16)

    # Compact opaque forward & mid supersonic cabin doors
    dy0, dy1 = py_v(0.30), py_v(0.60)
    hw_d = 7
    for ud in (u_door1, u_door2):
        cx = px_u(ud)
        box = [cx - hw_d, dy0, cx + hw_d, dy1]
        d.rounded_rectangle(box, radius=3, outline=(88, 98, 112, 255), width=2)
        d.rounded_rectangle([box[0] + 2, box[1] + 2, box[2] - 2, box[3] - 2], radius=2, outline=(218, 224, 234, 255), width=1)
        wy = dy0 + int((dy1 - dy0) * 0.28)
        d.rounded_rectangle([cx - 3, wy - 4, cx + 3, wy + 4], radius=1, fill=(18, 30, 48, 255))
        hy = dy0 + int((dy1 - dy0) * 0.56)
        d.rectangle([cx - 4, hy, cx + 4, hy + 3], fill=(96, 106, 120, 255))
        d.rectangle([cx - 2, dy0 + 3, cx + 2, dy0 + 5], fill=SUPERSONIC_CRIMSON + (255,))

    # Subtle iconic swept supersonic crimson/navy speedmark chevron on forward shoulder
    em_x = px_u(u_of_z(6.65))
    em_y = py_v(0.415)
    d.polygon(
        [(em_x - 20, em_y + 5), (em_x + 24, em_y - 5), (em_x + 12, em_y + 2), (em_x - 10, em_y + 8)],
        fill=SUPERSONIC_CRIMSON + (255,),
    )
    d.polygon(
        [(em_x - 16, em_y - 2), (em_x + 20, em_y - 10), (em_x + 10, em_y - 4), (em_x - 8, em_y + 1)],
        fill=SUPERSONIC_NAVY + (255,),
    )

    # Small recessed triangular visor side peek-pane painted cleanly ahead of hinge seam
    vx0, vx1 = px_u(u_of_z(9.05)), px_u(u_of_z(8.62))
    d.polygon(
        [(vx0, py_v(0.28)), (vx1, py_v(0.18)), (vx1, py_v(0.32))],
        fill=(24, 44, 72, 255),
        outline=(92, 104, 122, 255),
    )


def _paint_wing_livery(atlas: TextureAtlas) -> None:
    d = atlas.draw
    for region, is_top in (("WING_TOP", True), ("WING_BOT", False)):
        x0, y0, x1, y1 = atlas.region_px(region)
        w, h = x1 - x0, y1 - y0
        base = WING_WHITE if is_top else WING_UNDER
        for px in range(x0, x1):
            ut = (px - x0) / max(1, w - 1)
            root_ao = -16.0 * math.exp(-ut / 0.14)
            col = _shade_rgb(base, int(root_ao))
            d.line([(px, y0), (px, y1 - 1)], fill=col)

        # Metallic thermal-protection leading edge strip (strictly opaque alpha=255!)
        le_y = y0 + int(h * 0.10)
        d.rectangle([x0, y0, x1, le_y], fill=(224, 230, 239, 255))
        d.line([(x0, le_y), (x1, le_y)], fill=_shade_rgb(base, -28), width=2)

        # Elevon trailing-edge band (bottom 18% of chord)
        ev_y = y0 + int(h * 0.82)
        d.rectangle([x0, ev_y, x1, y1], fill=_shade_rgb(base, -14))
        d.line([(x0, ev_y), (x1, ev_y)], fill=_shade_rgb(base, -44), width=2)

        # Subtle opaque panel grid lines & chordwise delta wing fuel-tank ribs
        seam_rgb = _shade_rgb(base, -16)
        for uf in (0.10, 0.22, 0.34, 0.46, 0.58, 0.70, 0.82, 0.92):
            px = x0 + int(w * uf)
            d.line([(px, y0), (px, y1)], fill=seam_rgb, width=1)
        for vf in (0.28, 0.48, 0.66):
            py = y0 + int(h * vf)
            d.line([(x0, py), (x1, py)], fill=_shade_rgb(base, -12), width=1)

        if is_top:
            # Subtle opaque NO-STEP supersonic crimson walkway outline along mid-chord
            walk_col = _lerp_rgb(base, SUPERSONIC_CRIMSON, 0.42, alpha=255)
            for u0f, u1f in ((0.16, 0.44), (0.50, 0.76)):
                bx0, bx1 = x0 + int(w * u0f), x0 + int(w * u1f)
                d.rectangle(
                    [bx0, y0 + int(h * 0.44), bx1, y0 + int(h * 0.58)],
                    outline=walk_col,
                    width=2,
                )
            # Crisp navy & crimson wingtip trim accent
            d.rectangle([x1 - int(w * 0.062), y0, x1, y1], fill=SUPERSONIC_NAVY + (255,))
            d.rectangle([x1 - int(w * 0.088), y0, x1 - int(w * 0.062), y1], fill=SUPERSONIC_CRIMSON + (255,))
        else:
            # Subtle engine-box shadow bay AO & dark inspection panels on underside
            ex0, ex1 = x0 + int(w * 0.22), x0 + int(w * 0.50)
            ey0, ey1 = y0 + int(h * 0.34), y0 + int(h * 0.82)
            d.rectangle([ex0, ey0, ex1, ey1], fill=_shade_rgb(base, -26))
            for uf in (0.26, 0.36, 0.46, 0.62):
                px = x0 + int(w * uf)
                d.ellipse([px - 6, y0 + int(h * 0.54) - 4, px + 6, y0 + int(h * 0.54) + 4], fill=(108, 116, 130, 255))


def _paint_tricolor_tail_fin(atlas: TextureAtlas) -> None:
    """
    Paint Concorde's iconic smooth sweeping tricolor vertical stabilizer (deep navy / pearl white / crimson).
    UV mapping from _loft_vertical_airfoil: u=0 leading edge -> u=1 trailing edge, v=0 tip -> v=1 root.
    Uses strictly opaque alpha=255 pixels so zero transparent seams pierce the fin.
    """
    x0, y0, x1, y1 = atlas.region_px("TAIL_FIN")
    w, h = x1 - x0, y1 - y0
    d = atlas.draw

    # Smooth quadratic Bezier swoosh helper for upper & lower crimson ribbon boundaries
    def quad_curve(p0, p1, p2, steps: int = 28):
        pts = []
        for i in range(steps + 1):
            t = i / steps
            mt = 1.0 - t
            px = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0]
            py = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1]
            pts.append((px, py))
        return pts

    # Clean pearl-white background
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        d.line([(x0, py), (x1 - 1, py)], fill=_shade_rgb(PEARL_WHITE, int(4 - 12 * vt)))

    # Smooth sweeping upper navy crescent field (upper-mid -> tip)
    upper_arc = quad_curve(
        (x0 + w * 0.06, y0 + h * 0.66),
        (x0 + w * 0.44, y0 + h * 0.36),
        (x1, y0 + h * 0.34),
    )
    navy_upper = [(x0 + w * 0.06, y0), (x1, y0)] + list(reversed(upper_arc))
    d.polygon(navy_upper, fill=SUPERSONIC_NAVY + (255,))

    # Smooth sweeping lower-aft navy anchor field (root -> aft)
    lower_arc = quad_curve(
        (x0 + w * 0.16, y1),
        (x0 + w * 0.56, y0 + h * 0.72),
        (x1, y0 + h * 0.68),
    )
    navy_lower = list(lower_arc) + [(x1, y1)]
    d.polygon(navy_lower, fill=SUPERSONIC_NAVY + (255,))

    # Soaring crimson-red ribbon tucked cleanly inside the pearl-white swoosh band!
    c_top = quad_curve(
        (x0 + w * 0.06, y0 + h * 0.74),
        (x0 + w * 0.46, y0 + h * 0.44),
        (x1, y0 + h * 0.41),
    )
    c_bot = quad_curve(
        (x0 + w * 0.09, y0 + h * 0.94),
        (x0 + w * 0.50, y0 + h * 0.64),
        (x1, y0 + h * 0.60),
    )
    d.polygon(c_top + list(reversed(c_bot)), fill=SUPERSONIC_CRIMSON + (255,))

    # Subtle bright pearl separator wave along upper edge of crimson ribbon
    d.line(c_top, fill=PEARL_WHITE + (255,), width=4)

    # Brushed titanium leading edge anti-erosion strip
    d.rectangle([x0, y0, x0 + int(w * 0.075), y1], fill=(222, 228, 236, 255))
    d.line([(x0 + int(w * 0.075), y0), (x0 + int(w * 0.075), y1)], fill=(104, 112, 126, 255), width=2)

    # Crisp opaque dark rudder hinge line at u = 0.72
    rx = x0 + int(w * 0.72)
    d.line([(rx, y0), (rx, y1)], fill=(20, 26, 36, 255), width=3)


def _paint_olympus_nacelle_tex(atlas: TextureAtlas) -> None:
    """
    Olympus 593 rectangular twin-engine box atlas layout:
      u = 0.00..0.12 : brushed titanium intake lip
      u = 0.12..0.66 : pearl-white / cool metallic cowling with navy/crimson side pinstripe & panel seams
      u = 0.66..0.82 : dark scorched titanium / clamshell reverser buckets
      u = 0.82..1.00 : soot-dark inner duct & burnt exhaust nozzle petals
    """
    x0, y0, x1, y1 = atlas.region_px("NACELLE")
    w, h = x1 - x0, y1 - y0
    d = atlas.draw

    lip_x = x0 + int(w * 0.12)
    rev_x = x0 + int(w * 0.66)
    exh_x = x0 + int(w * 0.82)

    # Titanium leading lip
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        sheen = int(22 * math.sin(vt * math.pi * 2.0))
        d.line([(x0, py), (lip_x, py)], fill=_shade_rgb((206, 212, 222), sheen))

    # Pearl-white & soft shaded rectangular nacelle body
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        shade = int(8 * math.cos((vt - 0.3) * math.pi * 2.0) - 10 * vt)
        d.line([(lip_x, py), (rev_x, py)], fill=_shade_rgb((232, 237, 244), shade))

    # Subtle classic navy & crimson intake bay trim lines on both exposed outer/inner sides
    for v_top in (0.04, 0.54):
        d.rectangle([lip_x + 10, y0 + int(h * v_top), rev_x - 14, y0 + int(h * (v_top + 0.045))], fill=SUPERSONIC_NAVY + (255,))
        d.rectangle([lip_x + 10, y0 + int(h * (v_top + 0.050)), rev_x - 14, y0 + int(h * (v_top + 0.072))], fill=SUPERSONIC_CRIMSON + (255,))

    # Strictly opaque panel seams & latch doors
    for uf in (0.24, 0.38, 0.52):
        px = x0 + int(w * uf)
        d.line([(px, y0), (px, y1)], fill=(196, 204, 214, 255), width=1)
    for vf in (0.35, 0.65):
        py = y0 + int(h * vf)
        d.line([(lip_x, py), (rev_x, py)], fill=(196, 204, 214, 255), width=1)

    # Hazard triangle near intake edge
    d.polygon([(lip_x + 14, y0 + 18), (lip_x + 28, y0 + 25), (lip_x + 14, y0 + 32)], fill=SUPERSONIC_CRIMSON + (255,))

    # Scorched inconel / titanium thrust-reverser clamshell section
    for px in range(rev_x, exh_x):
        et = (px - rev_x) / max(1, exh_x - rev_x)
        col = _lerp_rgb((82, 86, 96), (52, 50, 56), et)
        d.line([(px, y0), (px, y1 - 1)], fill=col)
    d.line([(rev_x, y0), (rev_x, y1)], fill=(28, 32, 38, 255), width=3)

    # Dark heat-burnt soot exhaust petals & deep inner intake duct
    for px in range(exh_x, x1):
        et = (px - exh_x) / max(1, x1 - exh_x)
        col = _lerp_rgb((46, 42, 46), (18, 18, 22), et)
        d.line([(px, y0), (px, y1 - 1)], fill=col)
    for py in range(y0, y1, 10):
        d.line([(exh_x, py), (x1, py)], fill=(66, 64, 72, 255), width=1)


def _paint_concorde_cockpit_glow(atlas: TextureAtlas) -> None:
    """Classic Concorde supersonic flight deck glow: warm amber engine cluster + cyan horizon + mach dial."""
    x0, y0, x1, y1 = atlas.region_px("COCKPIT_GLOW")
    d = atlas.draw
    d.rectangle([x0, y0, x1, y1], fill=(14, 18, 24, 255))

    # Left & right ADI/HSI supersonic flight director dials
    for cx in (x0 + 46, x1 - 46):
        cy = (y0 + y1) // 2 - 4
        d.ellipse([cx - 26, cy - 26, cx + 26, cy + 26], fill=(10, 14, 20, 255), outline=(66, 76, 88, 255), width=2)
        d.chord([cx - 22, cy - 22, cx + 22, cy + 22], 180, 360, fill=(32, 162, 232, 255))
        d.chord([cx - 22, cy - 22, cx + 22, cy + 22], 0, 180, fill=(146, 88, 34, 255))
        d.line([(cx - 20, cy), (cx + 20, cy)], fill=(255, 240, 180, 255), width=2)
        # Amber speed/Mach indicator strip
        d.rectangle([cx - 22, cy + 32, cx + 22, cy + 40], fill=(255, 184, 52, 255))

    # Center 4x3 Olympus 593 warm amber/emerald round engine dial matrix
    for row in range(3):
        for col in range(4):
            gx = x0 + 92 + col * 24
            gy = y0 + 28 + row * 30
            d.ellipse([gx - 9, gy - 9, gx + 9, gy + 9], fill=(18, 22, 26, 255), outline=(255, 196, 88, 230), width=1)
            if (row + col) % 2 == 0:
                d.line([(gx, gy), (gx + 6, gy - 5)], fill=(86, 246, 138, 255), width=2)
            else:
                d.line([(gx, gy), (gx + 5, gy - 6)], fill=(255, 198, 66, 255), width=2)


def _paint_concorde_glass(atlas: TextureAtlas) -> None:
    x0, y0, x1, y1 = atlas.region_px("GLASS")
    w, h = x1 - x0, y1 - y0
    d = atlas.draw
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        col = _lerp_rgb((46, 86, 132), (22, 42, 72), vt, alpha=116)
        d.line([(x0, py), (x1 - 1, py)], fill=col)
    d.polygon(
        [(x0 + int(w * 0.14), y0), (x0 + int(w * 0.34), y0), (x0 + int(w * 0.12), y1), (x0, y1)],
        fill=(210, 234, 255, 165),
    )
    d.polygon(
        [(x0 + int(w * 0.54), y0), (x0 + int(w * 0.64), y0), (x0 + int(w * 0.44), y1), (x0 + int(w * 0.36), y1)],
        fill=(188, 220, 252, 142),
    )
    d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(18, 24, 34, 215), width=4)


def _paint_concorde_afterburner(atlas: TextureAtlas) -> None:
    """Vivid Mach-2 shock-diamond afterburner plume (v=0 nozzle -> v=1 wispy amber tip)."""
    x0, y0, x1, y1 = atlas.region_px("AFTERBURNER")
    h = y1 - y0
    d = atlas.draw
    for py in range(y0, y1):
        t = (py - y0) / max(1, h - 1)
        # 4 bright pulsing Mach shock diamonds along the supersonic exhaust plume
        diamond = max(0.0, math.sin(t * math.pi * 8.0)) ** 1.8
        if t < 0.24:
            r = int(255)
            g = int(min(255, 224 + 31 * diamond - 35 * t))
            b = int(min(255, 172 + 83 * diamond - 120 * t))
        else:
            r = int(min(255, max(210, 255 * (1.0 - 0.08 * t))))
            g = int(min(255, max(78, 195 * (1.0 - 0.65 * t) + 72 * diamond)))
            b = int(min(255, max(16, 85 * (1.0 - 0.90 * t) + 120 * diamond * (1.0 - t))))
        a = int(max(72, 240 * ((1.0 - t) ** 0.68)))
        d.line([(x0, py), (x1 - 1, py)], fill=(r, g, b, a))


def _paint_concorde_extra_detail(atlas: TextureAtlas) -> None:
    x0, y0, x1, y1 = atlas.region_px("EXTRA_DETAIL")
    w = x1 - x0
    d = atlas.draw
    # Left half: clean smooth silver-grey belly/gear door panels & droop collar (opaque, ultra-subtle seams!)
    d.rectangle([x0, y0, x0 + w // 2, y1], fill=(212, 218, 226, 255))
    for px in range(x0, x0 + w // 2, 32):
        d.line([(px, y0), (px, y1)], fill=(202, 208, 217, 255), width=1)
    # 3rd quarter: brushed dark titanium (actuator canoes, pitot collar, splitter vanes, mullions)
    d.rectangle([x0 + w // 2, y0, x0 + (3 * w) // 4, y1], fill=(74, 80, 92, 255))
    for px in range(x0 + w // 2, x0 + (3 * w) // 4, 24):
        d.line([(px, y0), (px, y1)], fill=(58, 64, 74, 255), width=1)
    # Right quarter: deep matte shadow black (intake ducts & inner nozzle bores)
    d.rectangle([x0 + (3 * w) // 4, y0, x1, y1], fill=(16, 18, 22, 255))


# ---------------------------------------------------------------------------
# Custom High-Craft Geometry Builders
# ---------------------------------------------------------------------------

def _build_droop_nose(model: ModelBuilder, atlas: TextureAtlas) -> None:
    """
    Build the animated `droop_nose` bone pivoted cleanly at `(0.0, 2.14, 8.55)`.
    Includes:
      - Sleek tapered needle ogive cone (z = +8.55..+11.62) mapped continuously into FUSE_SIDE
      - Telescoping inner hinge fairing collar extending aft to z = +8.30 so pitching
        down 12.5 deg never opens a gap in front of the windshield sill!
      - Sleek brushed-titanium Mach pitot boom needle (z = +11.62..+12.20)
      - Sculpted visor hinge lip trim across the nose crown
    """
    dn = model.add_bone("droop_nose", (0.0, Y_HINGE, Z_HINGE))
    z_uv_range = (Z_NOSE_PITOT, Z_TAIL_TIP)

    # 1. Outer droop-nose ogive shell (exact seam match to main fuselage at z=8.55)
    nose_zs = [11.62, 11.42, 11.12, 10.75, 10.35, 9.95, 9.55, 9.18, 8.85, 8.55]
    loft_fuselage(
        dn,
        nose_zs,
        fuselage_profile,
        atlas,
        n_seg=28,
        cap_nose=True,
        cap_tail=False,
        z_uv_range=z_uv_range,
    )

    # 2. Inner telescoping collar skirt (light metallic white/silver fairing, inset 1.4cm)
    # Eliminates any gap at +12.5 deg droop without showing a stark black block!
    def collar_profile(z: float):
        yc, rx, ry_t, ry_b, te, be = fuselage_profile(Z_HINGE)
        shrink = 0.014 + 0.010 * ((Z_HINGE - z) / 0.31)
        return (yc - 0.008 * ((Z_HINGE - z) / 0.31), max(0.1, rx - shrink), max(0.1, ry_t - shrink), max(0.1, ry_b - shrink), te, be)

    uv_collar = atlas.sub_uv("EXTRA_DETAIL", 0.04, 0.1, 0.44, 0.9)
    n_seg = 24
    thetas = [(2.0 * math.pi * i) / n_seg for i in range(n_seg)]
    collar_rings = [
        [eval_fuselage_point(collar_profile, z, th) for th in thetas]
        for z in (Z_HINGE + 0.01, 8.40, 8.24)
    ]
    dn.add_loft(collar_rings, lambda *_: uv_collar, closed_ring=True, cap_end=uv_collar)

    # 3. Sculpted supersonic needle pitot boom (z = 11.60 -> 12.20)
    uv_metal = atlas.uv_box("GEAR_METAL")
    dn.add_tube((0.0, 2.06, 11.58), (0.0, 2.06, 11.88), 0.032, 0.018, uv_metal, segments=8)
    dn.add_tube((0.0, 2.06, 11.88), (0.0, 2.06, Z_NOSE_PITOT), 0.018, 0.005, uv_metal, segments=8, cap1=uv_metal)

    # 4. Sleek brushed-silver retractable visor side guide rails atop the rear edge of the droop nose
    uv_rail = atlas.sub_uv("EXTRA_DETAIL", 0.56, 0.2, 0.70, 0.8)
    for side in (1.0, -1.0):
        dn.add_tube(
            (side * 0.21, 2.47, 8.58),
            (side * 0.13, 2.40, 9.04),
            0.012,
            0.009,
            uv_rail,
            segments=6,
        )


def _build_main_fuselage(model: ModelBuilder, atlas: TextureAtlas) -> None:
    """Build the slender pencil-thin supersonic fuselage, hinge bulkhead, dorsal antennas & tail bumper."""
    fuse = model.add_bone("fuselage", (0.0, 0.0, 0.0))
    z_uv_range = (Z_NOSE_PITOT, Z_TAIL_TIP)

    body_zs = [
        Z_HINGE, 8.25, 7.95, 7.65, 7.36, 7.05, 6.65, 6.10, 5.40, 4.55,
        3.60, 2.50, 1.35, 0.20, -0.95, -2.10, -3.25, -4.40, -5.60,
        -6.60, -7.65, -8.70, -9.75, -10.80, -11.75, -12.40, Z_TAIL_TIP,
    ]
    loft_fuselage(
        fuse,
        body_zs,
        fuselage_profile,
        atlas,
        n_seg=32,
        cutout_fn=_windshield_cutout,
        cap_nose=False,
        cap_tail=True,
        z_uv_range=z_uv_range,
    )

    # Dark internal bulkhead closing the nose hinge face so no hollow tube is visible from any angle
    uv_dark = atlas.sub_uv("EXTRA_DETAIL", 0.78, 0.1, 0.96, 0.9)
    n_seg = 24
    thetas = [(2.0 * math.pi * i) / n_seg for i in range(n_seg)]
    hinge_ring = [eval_fuselage_point(fuselage_profile, Z_HINGE - 0.02, th, offset=-0.01) for th in thetas]
    back_ring = [eval_fuselage_point(fuselage_profile, 8.32, th, offset=-0.01) for th in thetas]
    fuse._cap_ring(hinge_ring, back_ring, uv_dark)

    # Subtle lower-fuselage supersonic wingbox fairing blend
    build_belly_fairing(
        fuse,
        atlas,
        z_front=3.85,
        z_back=-7.25,
        y_top=1.76,
        y_bot=1.45,
        half_width=0.68,
        region="EXTRA_DETAIL",
    )

    # Swept-back supersonic dorsal VHF blade antennas + compact ventral blade
    uv_white = atlas.sub_uv("FUSE_SIDE", 0.45, 0.08, 0.50, 0.18)
    for az, h_ant in ((4.20, 0.18), (-1.40, 0.16), (-4.50, 0.14)):
        y_b = 2.83
        for side in (1.0, -1.0):
            x_s = side * 0.012
            fuse.add_quad(
                (x_s, y_b, az + 0.16),
                (x_s, y_b, az - 0.10),
                (x_s, y_b + h_ant, az - 0.20),
                (x_s, y_b + h_ant, az - 0.04),
                uv_white,
                outward_hint=(side, 0.0, 0.0),
                double_sided=True,
            )
    # Compact ventral blade antenna
    fuse.add_box(-0.012, 1.36, 3.62, 0.012, 1.49, 3.84, uv_white)

    # Sleek retractable twin-wheel tail bumper skid anchored solidly into aft tailcone belly (y~1.77m at z=-9.5)
    uv_tit = atlas.sub_uv("EXTRA_DETAIL", 0.55, 0.15, 0.70, 0.85)
    fuse.add_box(-0.06, 1.66, -9.62, 0.06, 1.88, -8.92, uv_tit)
    fuse.add_tube((0.0, 1.70, -9.44), (0.0, 1.54, -9.58), 0.024, 0.020, uv_tit, segments=6)
    fuse.add_box(-0.065, 1.49, -9.65, 0.065, 1.58, -9.51, atlas.sub_uv("TIRE", 0.2, 0.2, 0.8, 0.8))


def _build_cockpit(model: ModelBuilder, atlas: TextureAtlas) -> None:
    """
    Dual-layer compact supersonic cockpit sized strictly inside Concorde's slender
    crown (y_crown = 2.86m at z=7.15 tapering to 2.52m at hinge z=8.55 — ZERO roof clipping!).
    """
    body = model.get_bone("fuselage")
    glow = model.get_bone("cockpit_glow")
    uv_int = atlas.uv_box("COCKPIT_INT")
    uv_dark = atlas.sub_uv("COCKPIT_INT", 0.55, 0.1, 0.95, 0.9)
    uv_seat = atlas.sub_uv("COCKPIT_INT", 0.06, 0.1, 0.45, 0.9)
    uv_glow = atlas.uv_box("COCKPIT_GLOW")

    y_floor = 1.92
    # Floor, compact aft bulkhead, and Flight Engineer side consoles
    body.add_box(-0.42, y_floor - 0.06, 6.62, 0.42, y_floor, 8.28, uv_dark)
    body.add_box(-0.42, y_floor, 6.56, 0.42, 2.56, 6.64, uv_int)
    body.add_box(-0.42, y_floor, 6.64, -0.32, 2.20, 7.98, uv_dark)
    body.add_box(0.32, y_floor, 6.64, 0.42, 2.20, 7.98, uv_dark)

    # Low glare shield & recessed Olympus instrument console
    body.add_box(-0.38, y_floor, 7.92, 0.38, 2.30, 8.30, uv_dark)
    body.add_box(-0.40, 2.30, 7.78, 0.40, 2.36, 8.30, uv_dark)

    # Emissive Concorde instrument display panel (facing aft & angled slightly upward)
    glow.add_quad(
        (-0.34, 2.08, 7.90),
        (0.34, 2.08, 7.90),
        (0.34, 2.30, 7.80),
        (-0.34, 2.30, 7.80),
        uv_glow,
        outward_hint=(0.0, 0.45, -1.0),
        double_sided=True,
    )

    # Center pedestal + 4 Olympus 593 thrust levers
    body.add_box(-0.08, y_floor, 7.20, 0.08, 2.16, 7.92, uv_dark)
    for lx in (-0.055, -0.018, 0.018, 0.055):
        body.add_tube((lx, 2.16, 7.72), (lx, 2.25, 7.78), 0.010, 0.010, atlas.uv_box("GEAR_METAL"), segments=6)

    # Compact Captain & FO seats + Concorde ram-horn yokes (headrest top y=2.54 <= crown 2.86!)
    for sx in (0.21, -0.21):
        body.add_box(sx - 0.12, y_floor + 0.08, 6.96, sx + 0.12, y_floor + 0.16, 7.28, uv_seat)
        body.add_box(sx - 0.12, y_floor + 0.16, 6.90, sx + 0.12, y_floor + 0.48, 7.00, uv_seat)
        body.add_box(sx - 0.09, y_floor + 0.48, 6.90, sx + 0.09, y_floor + 0.62, 7.00, uv_seat)
        body.add_tube((sx, y_floor, 7.52), (sx, 2.28, 7.54), 0.018, 0.015, uv_dark, segments=6)
        body.add_box(sx - 0.09, 2.27, 7.52, sx + 0.09, 2.31, 7.56, uv_dark)
        body.add_box(sx - 0.09, 2.28, 7.52, sx - 0.06, 2.37, 7.56, uv_dark)
        body.add_box(sx + 0.06, 2.28, 7.52, sx + 0.09, 2.37, 7.56, uv_dark)

    build_windshield(
        model,
        atlas,
        z_front=8.50,
        z_back=7.36,
        profile_fn=fuselage_profile,
        theta_bot=0.45,
        theta_top=0.88,
        panes=6,
        frame_width=0.036,
        glass_offset=0.008,
        frame_offset=0.016,
        z_steps=4,
        theta_steps_per_pane=2,
        frame_uv=atlas.sub_uv("EXTRA_DETAIL", 0.56, 0.15, 0.72, 0.85),
    )


def _ogival_wing_stations() -> List[Tuple[float, float, float, float, float, float, float]]:
    """
    Textbook mathematical S-curve ogival double-delta wing stations:
      (x, y, z_lead, z_trail_fixed, half_thick, camber, twist_deg)
    Guarantees:
      - Forward strake starts far ahead at z = +4.40
      - Clean inflection S-curve past x = 2.6..3.3
      - Outer engine intake (x=2.73, z=-3.20) tucks cleanly ~0.29m aft of leading edge
      - Wing underside sits flush atop engine boxes (y_bot ~ 1.49..1.52 across x=1.57..2.73)
      - Graceful Concorde anhedral tip droop down to y=1.38 at x=5.20
    """
    return [
        (0.48, 1.63,  4.40, -7.35, 0.210, 0.012,  0.0),
        (0.72, 1.63,  2.80, -7.34, 0.198, 0.014,  0.0),
        (1.00, 1.62,  1.30, -7.33, 0.184, 0.016, -0.2),
        (1.38, 1.62, -0.10, -7.32, 0.172, 0.018, -0.4),
        (1.82, 1.62, -1.25, -7.32, 0.158, 0.020, -0.6),
        (2.30, 1.61, -2.20, -7.32, 0.140, 0.022, -0.8),
        (2.80, 1.60, -3.02, -7.34, 0.120, 0.022, -1.1),
        (3.32, 1.59, -3.82, -7.40, 0.100, 0.020, -1.4),
        (3.85, 1.57, -4.64, -7.48, 0.082, 0.018, -1.7),
        (4.35, 1.54, -5.52, -7.58, 0.064, 0.014, -2.0),
        (4.78, 1.49, -6.48, -7.75, 0.046, 0.010, -2.3),
        (5.05, 1.43, -7.28, -7.98, 0.034, 0.006, -2.5),
        (5.20, 1.38, -7.92, -8.32, 0.024, 0.002, -2.7),
    ]


def _build_delta_wing_and_elevons(model: ModelBuilder, atlas: TextureAtlas) -> None:
    """Build the S-curve ogival delta wing, elevon actuator canoes, `elevator`, and `aileron_*`."""
    fuse = model.get_bone("fuselage")
    stations = _ogival_wing_stations()

    loft_airfoil_wing(
        fuse,
        stations,
        atlas,
        mirror_x=True,
        airfoil_pts=20,
        top_region="WING_TOP",
        bot_region="WING_BOT",
        cap_tip=True,
    )

    # Smooth wingtip rounded edge bumper trim
    uv_tip = atlas.sub_uv("WING_TOP", 0.94, 0.15, 0.99, 0.85)
    for side in (1.0, -1.0):
        fuse.add_tube(
            (side * 5.20, 1.38, -7.92),
            (side * 5.20, 1.38, -8.32),
            0.020,
            0.016,
            uv_tip,
            segments=6,
            cap0=uv_tip,
            cap1=uv_tip,
        )

    # 3 iconic underwing elevon actuator fairing canoes per wing (inboard + mid/outer)
    build_flap_canoes(
        fuse,
        atlas,
        canoe_specs=[
            (1.12, 1.54, -6.62, -7.52, 0.062),
            (3.22, 1.52, -6.68, -7.60, 0.058),
            (4.28, 1.49, -6.88, -7.72, 0.048),
        ],
        mirror_x=True,
        region="WING_BOT",
    )

    # Inner & Middle Elevons -> `elevator_left` (+X) & `elevator_right` (-X) (Concorde has NO horizontal tailplane!)
    elev_in_secs = [
        (0.56, 1.62, -7.38, -7.92, 0.056, 0.0, 0.0),
        (1.48, 1.61, -7.36, -7.86, 0.052, 0.0, 0.0),
    ]
    elev_mid_secs = [
        (2.82, 1.60, -7.37, -7.92, 0.048, 0.0, 0.0),
        (3.82, 1.57, -7.50, -8.04, 0.040, 0.0, 0.0),
    ]
    elev_piv = (
        0.5 * (elev_in_secs[0][0] + elev_mid_secs[-1][0]),
        0.5 * (elev_in_secs[0][1] + elev_mid_secs[-1][1]),
        0.5 * (elev_in_secs[0][2] + elev_mid_secs[-1][2]),
    )
    elev_left = model.add_bone("elevator_left", elev_piv)
    for secs in (elev_in_secs, elev_mid_secs):
        loft_airfoil_wing(
            elev_left,
            secs,
            atlas,
            mirror_x=False,
            airfoil_pts=10,
            top_region="WING_TOP",
            bot_region="WING_BOT",
            cap_tip=True,
        )
    elev_right = model.add_bone("elevator_right", (-elev_piv[0], elev_piv[1], elev_piv[2]))
    for secs in (elev_in_secs, elev_mid_secs):
        loft_airfoil_wing(
            elev_right,
            [(-s[0], s[1], s[2], s[3], s[4], s[5], s[6]) for s in secs],
            atlas,
            mirror_x=False,
            airfoil_pts=10,
            top_region="WING_TOP",
            bot_region="WING_BOT",
            cap_tip=True,
        )

    # Outer Elevons -> `aileron_left` (+X) & `aileron_right` (-X)
    left_piv = (4.38, 1.52, -7.62)
    a_left = model.add_bone("aileron_left", left_piv)
    loft_airfoil_wing(
        a_left,
        [
            (3.88, 1.57, -7.52, -8.04, 0.036, 0.0, 0.0),
            (4.78, 1.49, -7.78, -8.18, 0.024, 0.0, 0.0),
            (5.02, 1.43, -8.01, -8.28, 0.018, 0.0, 0.0),
        ],
        atlas,
        mirror_x=False,
        airfoil_pts=8,
        top_region="WING_TOP",
        bot_region="WING_BOT",
        cap_tip=True,
    )

    a_right = model.add_bone("aileron_right", (-left_piv[0], left_piv[1], left_piv[2]))
    loft_airfoil_wing(
        a_right,
        [
            (-3.88, 1.57, -7.52, -8.04, 0.036, 0.0, 0.0),
            (-4.78, 1.49, -7.78, -8.18, 0.024, 0.0, 0.0),
            (-5.02, 1.43, -8.01, -8.28, 0.018, 0.0, 0.0),
        ],
        atlas,
        mirror_x=False,
        airfoil_pts=8,
        top_region="WING_TOP",
        bot_region="WING_BOT",
        cap_tip=True,
    )


def _rounded_rect_ring(
    x0: float,
    x1: float,
    y0: float,
    y1: float,
    z_top: float,
    z_bot: float,
    chamfer: float,
) -> List[Vec3]:
    """8-point chamfered rectangular ring (angled top-to-bottom intake rake supported via z_top/z_bot)."""
    cx = 0.5 * (x0 + x1)
    c = min(chamfer, 0.35 * (x1 - x0), 0.35 * (y1 - y0))

    def z_at(y: float) -> float:
        ty = (y - y0) / max(1e-5, y1 - y0)
        return z_bot + (z_top - z_bot) * ty

    pts_xy = [
        (x1, y0 + c),
        (x1, y1 - c),
        (x1 - c * 0.4, y1),
        (cx, y1),
        (x0 + c * 0.4, y1),
        (x0, y1 - c),
        (x0, y0 + c),
        (x0 + c, y0),
        (cx, y0),
        (x1 - c, y0),
    ]
    return [(x, y, z_at(y)) for x, y in pts_xy]


def _build_olympus_engines(model: ModelBuilder, atlas: TextureAtlas) -> None:
    """
    Build the iconic twin underwing rectangular supersonic Olympus 593 engine boxes,
    recessed angled variable-ramp intake ducts, central splitter plates, 4 titanium
    exhaust nozzles, 4 spinning internal `fan_0..fan_3` compressor stages, and 4
    dual-layer translucent Mach-diamond `afterburner` plasma cones!
    """
    fuse = model.get_bone("fuselage")
    ab_bone = model.add_bone("afterburner", (0.0, ENG_Y, ENG_Z_NOZZLE))

    uv_dark = atlas.sub_uv("NACELLE", 0.85, 0.1, 0.99, 0.9)
    uv_ramp = atlas.sub_uv("EXTRA_DETAIL", 0.54, 0.15, 0.72, 0.85)
    uv_tit = atlas.sub_uv("NACELLE", 0.68, 0.1, 0.82, 0.9)
    uv_blade = atlas.sub_uv("FAN_BLADE", 0.08, 0.08, 0.92, 0.42)
    uv_spin = atlas.sub_uv("FAN_BLADE", 0.34, 0.34, 0.66, 0.66)

    # Order fan indices cleanly matching AirlinerSpec.java: (+1.85, +2.45, -1.85, -2.45)
    fan_idx = 0
    for side in (1.0, -1.0):
        x_in = min(side * 1.56, side * 2.74)
        x_out = max(side * 1.56, side * 2.74)
        x_mid = side * 2.15

        # 1. Outer twin-engine rectangular supersonic nacelle box with angled intake rake!
        stations = [
            # (z_top, z_bot, y_top, y_bot, x_pad, chamfer, u_tex)
            (ENG_Z_INTAKE + 0.16, ENG_Z_INTAKE - 0.16, ENG_BOX_TOP, ENG_BOX_BOT + 0.02, 0.00, 0.055, 0.04),
            (ENG_Z_INTAKE - 0.22, ENG_Z_INTAKE - 0.34, ENG_BOX_TOP + 0.01, ENG_BOX_BOT, -0.01, 0.065, 0.13),
            (-4.20, -4.20, ENG_BOX_TOP + 0.01, ENG_BOX_BOT, -0.01, 0.070, 0.32),
            (-5.80, -5.80, ENG_BOX_TOP + 0.01, ENG_BOX_BOT + 0.01, 0.00, 0.070, 0.56),
            (ENG_Z_BOX_END, ENG_Z_BOX_END, ENG_BOX_TOP - 0.01, ENG_BOX_BOT + 0.04, 0.03, 0.085, 0.72),
        ]
        rings = [
            _rounded_rect_ring(x_in + pad, x_out - pad, yb, yt, zt, zb, ch)
            for zt, zb, yt, yb, pad, ch, _ in stations
        ]
        n_seg = len(rings[0])
        for ri in range(len(rings) - 1):
            r0, r1 = rings[ri], rings[ri + 1]
            su0, su1 = stations[ri][6], stations[ri + 1][6]
            c_mid = (x_mid, ENG_Y, 0.5 * (stations[ri][0] + stations[ri + 1][0]))
            for si in range(n_seg):
                sj = (si + 1) % n_seg
                sv0 = si / n_seg
                sv1 = (si + 1) / n_seg
                p00, p01, p11, p10 = r0[si], r0[sj], r1[sj], r1[si]
                f_mid = tuple((p00[k] + p01[k] + p11[k] + p10[k]) * 0.25 for k in range(3))
                hint = (f_mid[0] - c_mid[0], f_mid[1] - c_mid[1], f_mid[2] - c_mid[2])
                uvs = [
                    atlas.uv_point("NACELLE", su0, sv0),
                    atlas.uv_point("NACELLE", su0, sv1),
                    atlas.uv_point("NACELLE", su1, sv1),
                    atlas.uv_point("NACELLE", su1, sv0),
                ]
                fuse.add_quad(p00, p01, p11, p10, uvs, outward_hint=hint)

        # Dark recessed rear bulkhead plate behind the twin-box exit around nozzles
        fuse._cap_ring(rings[-1], rings[-2], uv_dark)

        # Central vertical supersonic splitter vane dividing inboard & outboard intakes
        fuse.add_box(
            x_mid - 0.025,
            ENG_BOX_BOT + 0.02,
            -4.30,
            x_mid + 0.025,
            ENG_BOX_TOP - 0.01,
            ENG_Z_INTAKE + 0.06,
            uv_ramp,
        )

        # Twin engine-bay outer lateral fairing seams / reverser actuator ribs
        for bx in (x_in - 0.018, x_out + 0.018):
            fuse.add_box(bx - 0.014, ENG_Y - 0.05, ENG_Z_BOX_END - 0.12, bx + 0.014, ENG_Y + 0.05, -5.65, uv_tit)

        # Recessed intake rim lip molding + boundary-layer diverter plate against wing bottom
        fuse.add_box(x_in + 0.04, ENG_BOX_TOP - 0.01, -5.20, x_out - 0.04, ENG_BOX_TOP + 0.08, ENG_Z_INTAKE - 0.10, uv_ramp)

        # 2. Individual engine ducts, variable intake shock ramps, fans, exhaust nozzles & afterburners!
        for ex_mag in ENG_CENTERS_X:
            cx = side * ex_mag
            dx_half = 0.245
            dy_top = ENG_BOX_TOP - 0.035
            dy_bot = ENG_BOX_BOT + 0.045

            # Recessed dark rectangular intake tunnel (inward-facing!)
            duct_front = [
                (cx + dx_half, dy_bot, ENG_Z_INTAKE - 0.10),
                (cx + dx_half, dy_top, ENG_Z_INTAKE + 0.12),
                (cx - dx_half, dy_top, ENG_Z_INTAKE + 0.12),
                (cx - dx_half, dy_bot, ENG_Z_INTAKE - 0.10),
            ]
            duct_back = [
                (cx + dx_half * 0.88, dy_bot + 0.03, -4.18),
                (cx + dx_half * 0.88, dy_top - 0.03, -4.18),
                (cx - dx_half * 0.88, dy_top - 0.03, -4.18),
                (cx - dx_half * 0.88, dy_bot + 0.03, -4.18),
            ]
            fuse.add_loft([duct_front, duct_back], lambda *_: uv_dark, closed_ring=True, invert_normals=True)
            fuse._cap_ring(duct_back, duct_front, uv_dark)

            # Iconic angled supersonic variable-geometry intake shock ramp hanging inside top duct lip
            fuse.add_quad(
                (cx - dx_half * 0.88, dy_top - 0.01, ENG_Z_INTAKE + 0.10),
                (cx + dx_half * 0.88, dy_top - 0.01, ENG_Z_INTAKE + 0.10),
                (cx + dx_half * 0.84, ENG_Y + 0.08, ENG_Z_INTAKE - 0.42),
                (cx - dx_half * 0.84, ENG_Y + 0.08, ENG_Z_INTAKE - 0.42),
                uv_ramp,
                outward_hint=(0.0, -0.4, 1.0),
                double_sided=True,
            )

            # Crisp recessed front intake border bevel frame so ducts read razor-sharp from 3/4 view!
            lip_uv = atlas.sub_uv("NACELLE", 0.01, 0.2, 0.10, 0.8)
            fuse.add_box(cx - dx_half - 0.02, dy_bot - 0.025, ENG_Z_INTAKE - 0.17, cx + dx_half + 0.02, dy_bot + 0.01, ENG_Z_INTAKE - 0.08, lip_uv)
            fuse.add_box(cx - dx_half - 0.02, dy_top - 0.01, ENG_Z_INTAKE + 0.09, cx + dx_half + 0.02, dy_top + 0.025, ENG_Z_INTAKE + 0.16, lip_uv)

            # Spinning compressor stage (`fan_0..fan_3`) recessed inside the duct
            z_fan = -4.08
            fan = model.add_bone(f"fan_{fan_idx}", (cx, ENG_Y, z_fan))
            fan_idx += 1
            spin_r = 0.055
            spin_rings = [
                [(cx + math.cos(2 * math.pi * i / 8) * spin_r, ENG_Y + math.sin(2 * math.pi * i / 8) * spin_r, z_fan) for i in range(8)],
                [(cx + math.cos(2 * math.pi * i / 8) * 0.012, ENG_Y + math.sin(2 * math.pi * i / 8) * 0.012, z_fan + 0.10) for i in range(8)],
            ]
            fan.add_loft(spin_rings, lambda *_: uv_spin, closed_ring=True, cap_end=uv_spin)
            n_blades = 10
            for bi in range(n_blades):
                ang = (2.0 * math.pi * bi) / n_blades
                ca, sa = math.cos(ang), math.sin(ang)
                tx, ty = -sa, ca
                p0 = (cx + ca * 0.05 - tx * 0.018, ENG_Y + sa * 0.05 - ty * 0.018, z_fan + 0.02)
                p1 = (cx + ca * 0.185 - tx * 0.032, ENG_Y + sa * 0.185 - ty * 0.032, z_fan + 0.01)
                p2 = (cx + ca * 0.185 + tx * 0.032, ENG_Y + sa * 0.185 + ty * 0.032, z_fan - 0.02)
                p3 = (cx + ca * 0.05 + tx * 0.018, ENG_Y + sa * 0.05 + ty * 0.018, z_fan - 0.01)
                fan.add_quad(p0, p1, p2, p3, uv_blade, outward_hint=(0.0, 0.0, 1.0), double_sided=True)

            # Scorched dark titanium convergent-divergent circular exhaust nozzle (z = -6.62..-7.40)
            noz_seg = 14
            noz_spec = [
                (-6.60, 0.245, 0.72),
                (-6.98, 0.228, 0.80),
                (-7.26, 0.205, 0.88),
                (ENG_Z_NOZZLE, 0.192, 0.96),
            ]
            noz_rings = [
                [(cx + math.cos(2 * math.pi * i / noz_seg) * r, ENG_Y + math.sin(2 * math.pi * i / noz_seg) * r, z) for i in range(noz_seg)]
                for z, r, _ in noz_spec
            ]
            for ri in range(len(noz_rings) - 1):
                r0, r1 = noz_rings[ri], noz_rings[ri + 1]
                su0, su1 = noz_spec[ri][2], noz_spec[ri + 1][2]
                c_mid = (cx, ENG_Y, 0.5 * (noz_spec[ri][0] + noz_spec[ri + 1][0]))
                for si in range(noz_seg):
                    sj = (si + 1) % noz_seg
                    p00, p01, p11, p10 = r0[si], r0[sj], r1[sj], r1[si]
                    f_mid = tuple((p00[k] + p01[k] + p11[k] + p10[k]) * 0.25 for k in range(3))
                    hint = (f_mid[0] - c_mid[0], f_mid[1] - c_mid[1], f_mid[2] - c_mid[2])
                    uvs = [
                        atlas.uv_point("NACELLE", su0, si / noz_seg),
                        atlas.uv_point("NACELLE", su0, (si + 1) / noz_seg),
                        atlas.uv_point("NACELLE", su1, (si + 1) / noz_seg),
                        atlas.uv_point("NACELLE", su1, si / noz_seg),
                    ]
                    fuse.add_quad(p00, p01, p11, p10, uvs, outward_hint=hint)

            # Dark recessed inner exhaust bore (so nozzles aren't hollow or solid caps)
            inner_rings = [
                [(cx + math.cos(2 * math.pi * i / noz_seg) * 0.168, ENG_Y + math.sin(2 * math.pi * i / noz_seg) * 0.168, ENG_Z_NOZZLE) for i in range(noz_seg)],
                [(cx + math.cos(2 * math.pi * i / noz_seg) * 0.145, ENG_Y + math.sin(2 * math.pi * i / noz_seg) * 0.145, -6.92) for i in range(noz_seg)],
            ]
            fuse.add_loft(inner_rings, lambda *_: uv_dark, closed_ring=True, invert_normals=True)
            fuse._cap_ring(inner_rings[1], inner_rings[0], uv_dark)

            # 3. Dual-layer glowing Mach-diamond supersonic `afterburner` plume
            # Outer plasma envelope (z = -7.40 -> -10.15)
            ab_outer = [
                (-7.40, 0.168, 0.02),
                (-7.82, 0.195, 0.18),
                (-8.38, 0.172, 0.38),
                (-8.98, 0.132, 0.60),
                (-9.60, 0.078, 0.82),
                (-10.15, 0.018, 0.98),
            ]
            _add_afterburner_plume(ab_bone, atlas, cx, ENG_Y, ab_outer, segments=12)

            # Inner hot cyan-gold shock-diamond core (z = -7.40 -> -9.20)
            ab_inner = [
                (-7.40, 0.105, 0.01),
                (-7.85, 0.112, 0.14),
                (-8.38, 0.086, 0.34),
                (-8.90, 0.048, 0.56),
                (-9.25, 0.012, 0.72),
            ]
            _add_afterburner_plume(ab_bone, atlas, cx, ENG_Y, ab_inner, segments=10)


def _add_afterburner_plume(
    mesh: MeshBuilder,
    atlas: TextureAtlas,
    cx: float,
    cy: float,
    spec: Sequence[Tuple[float, float, float]],
    segments: int = 12,
) -> None:
    rings = [
        [
            (
                cx + math.cos(2.0 * math.pi * i / segments) * r,
                cy + math.sin(2.0 * math.pi * i / segments) * r,
                z,
            )
            for i in range(segments)
        ]
        for z, r, _ in spec
    ]
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        sv0, sv1 = spec[ri][2], spec[ri + 1][2]
        c_mid = (cx, cy, 0.5 * (spec[ri][0] + spec[ri + 1][0]))
        for si in range(segments):
            sj = (si + 1) % segments
            su0, su1 = si / segments, (si + 1) / segments
            p00, p01, p11, p10 = r0[si], r0[sj], r1[sj], r1[si]
            f_mid = tuple((p00[k] + p01[k] + p11[k] + p10[k]) * 0.25 for k in range(3))
            hint = (f_mid[0] - c_mid[0], f_mid[1] - c_mid[1], f_mid[2] - c_mid[2])
            uvs = [
                atlas.uv_point("AFTERBURNER", su0, sv0),
                atlas.uv_point("AFTERBURNER", su1, sv0),
                atlas.uv_point("AFTERBURNER", su1, sv1),
                atlas.uv_point("AFTERBURNER", su0, sv1),
            ]
            mesh.add_quad(p00, p01, p11, p10, uvs, outward_hint=hint)


def _build_tail_and_gear(model: ModelBuilder, atlas: TextureAtlas) -> None:
    """Tall swept Concorde vertical fin (livery_stripe=False!) + tall slender tricycle landing gear."""
    # Height tip strictly at y = 5.00m
    tail_sections = [
        (2.42, -6.95, -10.85, 0.145),
        (2.90, -7.75, -11.02, 0.125),
        (3.55, -8.68, -11.24, 0.100),
        (4.25, -9.58, -11.46, 0.072),
        (4.78, -10.22, -11.62, 0.048),
        (5.00, -10.52, -11.68, 0.030),
    ]
    build_tail_fin(
        model,
        atlas,
        sections=tail_sections,
        rudder_hinge_frac=0.72,
        dorsal_fillet=(2.52, -5.25, -7.55, 0.42, 0.125),
        fin_bone="fuselage",
        rudder_bone="rudder",
        region="TAIL_FIN",
        livery_stripe=False,  # Zero coplanar `livery` overlay!
    )

    # Tall slender Concorde tricycle landing gear (lowest tire contact strictly at Y = 0.00m!)
    build_landing_gear(
        model,
        atlas,
        nose_spec={
            "z": 5.45,
            "top_y": 1.62,
            "wheel_r": 0.24,
            "wheel_w": 0.11,
            "track": 0.17,
            "strut_r": 0.056,
        },
        main_specs=[
            {
                "side": +1,
                "x": 1.65,
                "z": -2.10,
                "top_y": 1.66,
                "wheel_r": 0.26,
                "wheel_w": 0.13,
                "rows": 2,
                "cols": 2,
                "bogie_len": 0.62,
                "track": 0.21,
                "strut_r": 0.072,
            },
            {
                "side": -1,
                "x": 1.65,
                "z": -2.10,
                "top_y": 1.66,
                "wheel_r": 0.26,
                "wheel_w": 0.13,
                "rows": 2,
                "cols": 2,
                "bogie_len": 0.62,
                "track": 0.21,
                "strut_r": 0.072,
            },
        ],
        bay_doors=True,
    )


def _build_nav_and_strobes(model: ModelBuilder, atlas: TextureAtlas) -> None:
    build_lights(
        model,
        atlas,
        port_tip=(5.18, 1.38, -8.02),
        stbd_tip=(-5.18, 1.38, -8.02),
        tail_pos=(0.0, 2.02, -12.74),
        dorsal_beacon=(0.0, 2.89, -0.60),
        ventral_beacon=(0.0, 1.44, 0.45),
        size=0.068,
    )


def _write_concorde_data() -> Path:
    # Pilot at z = 7.25 -> (pilotZ - tailMinZ) + 8.0 = (7.25 - (-12.80)) + 8.0 = 28.05 <= cameraZoom (30.0)
    seats: List[Vec3] = [
        (0.26, 1.95, 7.25),   # Captain
        (-0.26, 1.95, 7.25),  # First Officer
        (0.32, 1.92, 4.70),
        (-0.32, 1.92, 4.70),
        (0.32, 1.92, 2.20),
        (-0.32, 1.92, 2.20),
        (0.32, 1.92, -0.35),
        (-0.32, 1.92, -0.35),
        (0.32, 1.92, -2.90),
        (-0.32, 1.92, -2.90),
    ]

    bounding_boxes = [
        # Slender pencil-thin fuselage segments (7 boxes)
        {"width": 0.85, "height": 0.90, "x": 0.0, "y": 2.08, "z": 10.10},
        {"width": 1.25, "height": 1.35, "x": 0.0, "y": 2.15, "z": 7.40},
        {"width": 1.32, "height": 1.42, "x": 0.0, "y": 2.16, "z": 4.20},
        {"width": 1.32, "height": 1.42, "x": 0.0, "y": 2.16, "z": 0.80},
        {"width": 1.32, "height": 1.42, "x": 0.0, "y": 2.16, "z": -2.60},
        {"width": 1.22, "height": 1.32, "x": 0.0, "y": 2.16, "z": -6.00},
        {"width": 0.82, "height": 0.95, "x": 0.0, "y": 2.10, "z": -9.50},
        # Vertical stabilizer tail fin (1 box)
        {"width": 0.45, "height": 2.45, "x": 0.0, "y": 3.72, "z": -10.00},
        # Ogival delta wing + twin engine box pods (6 boxes)
        {"width": 1.50, "height": 0.72, "x": 1.95, "y": 1.38, "z": -4.60},
        {"width": 1.50, "height": 0.72, "x": -1.95, "y": 1.38, "z": -4.60},
        {"width": 1.45, "height": 0.45, "x": 3.15, "y": 1.56, "z": -5.80},
        {"width": 1.45, "height": 0.45, "x": -3.15, "y": 1.56, "z": -5.80},
        {"width": 1.25, "height": 0.38, "x": 4.45, "y": 1.50, "z": -7.15},
        {"width": 1.25, "height": 0.38, "x": -4.45, "y": 1.50, "z": -7.15},
    ]

    trails = [
        # 4 Olympus 593 supersonic jet exhaust contrails
        {"x": 1.85, "y": 1.25, "z": -7.45, "size": 0.30, "rotate": 0.0, "gray": 0.94, "length": 75},
        {"x": 2.45, "y": 1.25, "z": -7.45, "size": 0.30, "rotate": 0.0, "gray": 0.94, "length": 75},
        {"x": -1.85, "y": 1.25, "z": -7.45, "size": 0.30, "rotate": 0.0, "gray": 0.94, "length": 75},
        {"x": -2.45, "y": 1.25, "z": -7.45, "size": 0.30, "rotate": 0.0, "gray": 0.94, "length": 75},
        # 2 wingtip ogival vortex trails
        {"x": 5.20, "y": 1.38, "z": -8.32, "size": 0.14, "rotate": 0.0, "gray": 1.0, "length": 42},
        {"x": -5.20, "y": 1.38, "z": -8.32, "size": 0.14, "rotate": 0.0, "gray": 1.0, "length": 42},
    ]

    return write_aircraft_json(
        AIRCRAFT_ID,
        seats=seats,
        bounding_boxes=bounding_boxes,
        trails=trails,
    )


def build() -> dict:
    """Build Concorde .bbmodel, 1024x1024 livery PNG, and aircraft JSON."""
    atlas = TextureAtlas()
    paint_concorde_atlas(atlas)

    model = ModelBuilder(AIRCRAFT_ID)
    _build_main_fuselage(model, atlas)
    _build_droop_nose(model, atlas)
    _build_cockpit(model, atlas)
    _build_delta_wing_and_elevons(model, atlas)
    _build_olympus_engines(model, atlas)
    _build_tail_and_gear(model, atlas)
    _build_nav_and_strobes(model, atlas)

    bb_path, tex_path, quads = model.save(atlas)
    json_path = _write_concorde_data()
    return {
        "id": AIRCRAFT_ID,
        "quads": quads,
        "bbmodel": str(bb_path),
        "texture": str(tex_path),
        "json": str(json_path),
    }


if __name__ == "__main__":
    info = build()
    print(f"Built {info['id']}: {info['quads']} quads -> {info['bbmodel']}")
