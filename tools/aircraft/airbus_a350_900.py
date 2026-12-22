#!/usr/bin/env python3
"""
High-craft 3D model, 1024x1024 Carbon-Blue flagship livery texture, and flight config
builder for the Airbus A350-900 XWB (`airbus_a350_900`).

Compact tactical scale (Immersive Aircraft / Blockbench coordinates):
  - Length:   ~26.0m (z: +12.80 nose -> -13.20 APU tailcone)
  - Wingspan: ~25.2m (x: -12.57 to +12.57 incl. blended curved sharklets)
  - Height:   ~6.7m  (lowest tire strictly at Y = 0.0)
  - Twin Rolls-Royce Trent XWB nacelles at cx = +-4.20, cy = 1.45, z_back = 1.20
  - Main 4-wheel bogies at x = +-2.50, z = -1.30 touching Y = 0.0
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import List, Sequence, Tuple

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools.aircraft_kit import (  # noqa: E402
    MeshBuilder,
    ModelBuilder,
    RGB,
    TextureAtlas,
    Vec3,
    _lerp_rgb,
    _shade_rgb,
    build_ailerons,
    build_belly_fairing,
    build_cockpit_interior,
    build_flap_canoes,
    build_hstab,
    build_landing_gear,
    build_lights,
    build_tail_fin,
    build_turbofan_nacelle,
    eval_fuselage_point,
    loft_airfoil_wing,
    loft_fuselage,
    write_aircraft_json,
)

AIRCRAFT_ID = "airbus_a350_900"

# Flagship Airbus Carbon-Blue Palette
PEARL_WHITE: RGB = (245, 248, 252)
SILVER_BELLY: RGB = (186, 195, 208)
WING_TOP_SILVER: RGB = (214, 220, 228)
WING_BOT_SILVER: RGB = (188, 196, 208)
AIRBUS_COBALT: RGB = (0, 32, 91)      # #00205B
AIRBUS_ROYAL: RGB = (0, 74, 168)      # Mid-blue geometric facet
AIRBUS_CYAN: RGB = (0, 169, 224)      # #00A9E0
AIRBUS_ICE: RGB = (108, 210, 244)     # Bright sheen accent
ZORRO_BLACK: RGB = (18, 21, 28)       # Iconic A350 windshield mask

Z_NOSE = 12.80
Z_TAIL = -13.20

# Windshield angular & longitudinal bounds (matched identically between cutout, glass, frames & mask!)
WS_TH_BOT = 0.28       # ~16 deg above equator (wraparound side window lower sill)
WS_Z_FRONT = 11.12     # Center bottom sill ahead of brow
WS_Z_BACK = 9.88       # Center upper brow
WS_SWEEP_FRONT = 1.05  # Side sill sweeps aft relative to center sill
WS_SWEEP_BACK = 0.62   # Side brow sweeps aft relative to center brow
WS_TOP_TAPER = 0.28    # How strongly side brow angles inward toward crown

# Fuselage cross-section stations: (z, yc, rx, ry_top, ry_bot, top_exp, bot_exp)
_FUSE_ANCHORS: List[Tuple[float, float, float, float, float, float, float]] = [
    # Graceful gently-drooping pointed XWB radome & forehead windshield ramp
    (12.80, 2.12, 0.045, 0.045, 0.045, 2.00, 2.00),
    (12.66, 2.13, 0.24,  0.23,  0.21,  2.00, 2.00),
    (12.40, 2.16, 0.45,  0.42,  0.39,  2.00, 2.00),
    (12.00, 2.21, 0.69,  0.62,  0.58,  2.02, 2.02),
    (11.55, 2.28, 0.88,  0.75,  0.74,  2.04, 2.04),
    (11.12, 2.36, 1.00,  0.80,  0.86,  2.06, 2.06),  # Windshield center lower sill (crown ~3.16)
    (10.50, 2.47, 1.11,  1.06,  1.03,  2.09, 2.09),  # Mid windshield slope (crown ~3.53)
    (9.88,  2.54, 1.19,  1.23,  1.15,  2.13, 2.12),  # Windshield center upper brow (crown ~3.77)
    (9.10,  2.57, 1.23,  1.27,  1.20,  2.16, 2.14),
    (8.00,  2.58, 1.24,  1.28,  1.22,  2.18, 2.15),  # Full XWB double-bubble cabin
    (-5.50, 2.58, 1.24,  1.28,  1.22,  2.18, 2.15),
    # Graceful rising aft tailcone toward slightly flattened APU exhaust cone
    (-7.10, 2.66, 1.17,  1.19,  1.13,  2.15, 2.10),
    (-8.80, 2.81, 1.01,  0.99,  0.95,  2.10, 2.04),
    (-10.50, 3.00, 0.74, 0.74,  0.70,  2.04, 2.00),
    (-11.90, 3.17, 0.43, 0.48,  0.44,  2.00, 1.96),
    (-12.78, 3.25, 0.22, 0.28,  0.25,  1.98, 1.95),
    (-13.20, 3.28, 0.09, 0.14,  0.13,  1.95, 1.95),
]


def _smoothstep(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def fuselage_profile(z: float) -> Tuple[float, float, float, float, float, float]:
    """Piecewise smooth-blended A350-900 XWB superellipse cross-section."""
    if z >= _FUSE_ANCHORS[0][0]:
        return _FUSE_ANCHORS[0][1:]
    if z <= _FUSE_ANCHORS[-1][0]:
        return _FUSE_ANCHORS[-1][1:]
    for i in range(len(_FUSE_ANCHORS) - 1):
        a = _FUSE_ANCHORS[i]
        b = _FUSE_ANCHORS[i + 1]
        if a[0] >= z >= b[0]:
            t = (a[0] - z) / max(1e-6, a[0] - b[0])
            # Gentle blend keeps cabin flat while smoothing nose/tail transitions
            s = 0.65 * t + 0.35 * _smoothstep(t)
            return tuple(a[k] + (b[k] - a[k]) * s for k in range(1, 7))  # type: ignore[return-value]
    return _FUSE_ANCHORS[-1][1:]


def _ws_bounds_at_uth(u_th: float) -> Tuple[float, float, float, float]:
    """
    Return `(z_front_local, z_back_local, th_bot_local, th_top_local)` for normalized
    horizontal parameter `u_th in [0..1]` (`0` = port rear corner, `0.5` = nose center, `1` = stbd rear corner).
    """
    center_dist = abs(u_th - 0.5) * 2.0  # 0 at center, 1 at outer side
    z_f = WS_Z_FRONT - WS_SWEEP_FRONT * (center_dist ** 1.45)
    z_b = WS_Z_BACK - WS_SWEEP_BACK * (center_dist ** 1.30)
    # Center stays right up near the crown (pi/2); side wraps lower with graceful downward cheek line
    th_start = WS_TH_BOT
    th_end = math.pi - WS_TH_BOT
    th_base = th_start + (th_end - th_start) * u_th
    th_mid = math.pi * 0.5
    th_top = th_mid + (th_base - th_mid) * (1.0 - WS_TOP_TAPER)
    return z_f, z_b, th_base, th_top


def _ws_point(u_z: float, u_th: float, offset: float = 0.0) -> Vec3:
    """
    Evaluate 3D point on the curved 6-pane A350 windshield surface.
      - `u_z = 0`: lower sill (more forward), `u_z = 1`: upper brow (more aft)
      - `u_th = 0`: port aft corner, `0.5`: nose center, `1`: starboard aft corner
    """
    z_f, z_b, th_base, th_top = _ws_bounds_at_uth(u_th)
    z = z_f + (z_b - z_f) * u_z
    th = th_base + (th_top - th_base) * u_z
    return eval_fuselage_point(fuselage_profile, z, th, offset=offset)


def _windshield_cutout(z_mid: float, th_mid: float) -> bool:
    """Exact fuselage cutout matching the 6-pane curved wraparound A350 windshield opening."""
    # Only upper front hemisphere (theta in [WS_TH_BOT, pi - WS_TH_BOT])
    if th_mid < WS_TH_BOT - 0.01 or th_mid > math.pi - WS_TH_BOT + 0.01:
        return False
    if z_mid > WS_Z_FRONT + 0.02 or z_mid < WS_Z_BACK - WS_SWEEP_BACK - 0.02:
        return False

    th_center = math.pi * 0.5
    abs_dth = abs(th_mid - th_center)
    half_span = th_center - WS_TH_BOT
    # Check both lower-sill and upper-brow mapping across u_z in [0, 1]
    u_z_est = max(0.0, min(1.0, (WS_Z_FRONT - z_mid) / max(0.1, WS_Z_FRONT - (WS_Z_BACK - WS_SWEEP_BACK))))
    # Invert center_dist approximately
    scale_th = 1.0 - WS_TOP_TAPER * u_z_est
    center_dist = min(1.0, abs_dth / max(0.05, half_span * scale_th))
    if center_dist > 0.99:
        return False

    # Check z bounds at that angular position
    z_f = WS_Z_FRONT - WS_SWEEP_FRONT * (center_dist ** 1.45)
    z_b = WS_Z_BACK - WS_SWEEP_BACK * (center_dist ** 1.30)
    # Inset slightly by 0.05m so cutout cleanly hides behind the 3D black frame & painted mask
    return (z_b + 0.02) <= z_mid <= (z_f - 0.02)


def _fuselage_uv_from_z_th(z: float, th: float) -> Tuple[float, float]:
    su = (Z_NOSE - z) / (Z_NOSE - Z_TAIL)
    sv = 0.5 - 0.5 * math.sin(th)
    return su, sv


# ---------------------------------------------------------------------------
# High-Craft 1024x1024 Airbus Carbon-Blue Flagship Livery Painting
# ---------------------------------------------------------------------------

def _composite_draw(base: Image.Image) -> Tuple[Image.Image, ImageDraw.ImageDraw]:
    """Create a transparent RGBA overlay so translucent lines/shapes blend cleanly without punching alpha holes."""
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    return overlay, ImageDraw.Draw(overlay, "RGBA")


def _flatten_opaque_regions(atlas: TextureAtlas) -> None:
    """Force alpha=255 on every opaque atlas region while keeping GLASS and AFTERBURNER translucent."""
    opaque_regions = (
        "FUSE_SIDE",
        "WING_TOP",
        "WING_BOT",
        "TAIL_FIN",
        "HSTAB",
        "NACELLE",
        "COCKPIT_INT",
        "GEAR_METAL",
        "TIRE",
        "FAN_BLADE",
        "LIGHTS",
        "LIGHT_RED",
        "LIGHT_GREEN",
        "LIGHT_WHITE",
        "LIGHT_AMBER",
        "COCKPIT_GLOW",
        "LIVERY_DYE",
        "EXTRA_DETAIL",
    )
    for reg in opaque_regions:
        x0, y0, x1, y1 = atlas.region_px(reg)
        crop = atlas.img.crop((x0, y0, x1, y1)).convert("RGB").convert("RGBA")
        atlas.img.paste(crop, (x0, y0))


def _paint_airbus_fuselage_livery(atlas: TextureAtlas) -> None:
    """
    Paint the gleaming pearl-white widebody fuselage, metallic-silver belly,
    dynamic diagonal carbon-weave cobalt/royal/cyan tail sweep, crisp 4-door
    layout, anti-aliased widebody cabin windows, cargo doors, panel seams,
    and the unmistakable curved black A350 "Zorro / Raccoon" cockpit mask!
    """
    x0, y0, x1, y1 = atlas.region_px("FUSE_SIDE")
    w, h = x1 - x0, y1 - y0

    # Render supersampled 2x canvas for razor-sharp diagonal sweeps and Zorro mask curves
    S = 2
    sw, sh = w * S, h * S
    hi = Image.new("RGBA", (sw, sh), PEARL_WHITE + (255,))
    dr = ImageDraw.Draw(hi, "RGBA")

    # 1. Smooth cylindrical lighting gradient + sweeping metallic silver belly
    belly_base_v = 0.72
    for py in range(sh):
        vt = py / max(1, sh - 1)
        if vt < belly_base_v:
            spec = math.exp(-((vt - 0.18) / 0.15) ** 2) * 10.0
            ao = -max(0.0, (vt - 0.48) / 0.28) * 14.0
            col = _shade_rgb(PEARL_WHITE, int(spec + ao))
        else:
            bt = (vt - belly_base_v) / max(1e-3, 1.0 - belly_base_v)
            col = _shade_rgb(SILVER_BELLY, int(-26 * bt))
        dr.line([(0, py), (sw - 1, py)], fill=col)

    # Soft subtle belly divider seam
    belly_y = int(sh * belly_base_v)
    dr.line([(0, belly_y), (sw - 1, belly_y)], fill=_shade_rgb(SILVER_BELLY, -18), width=2)

    # 2. Subtle panel seams, stringers & micro rivets via proper alpha_composite
    seam_ov, seam_dr = _composite_draw(hi)
    seam_col = (112, 124, 142, 34)
    rivet_col = (84, 96, 114, 42)
    for col_idx in range(1, 34):
        px = int(sw * col_idx / 34)
        seam_dr.line([(px, 0), (px, sh - 1)], fill=seam_col, width=1)
        for ry in range(16 * S, sh - 12 * S, 20 * S):
            seam_dr.ellipse([px - 2, ry - 1, px - 1, ry + 1], fill=rivet_col)
            seam_dr.ellipse([px + 1, ry - 1, px + 2, ry + 1], fill=rivet_col)
    for vf in (0.16, 0.30, 0.48, 0.62, 0.84):
        py = int(sh * vf)
        seam_dr.line([(0, py), (sw - 1, py)], fill=(112, 124, 142, 24), width=1)

    # Nose radome dielectric ring seam
    rx = int(sw * 0.056)
    seam_dr.line([(rx, int(sh * 0.10)), (rx, int(sh * 0.90))], fill=(88, 98, 114, 125), width=2)
    hi = Image.alpha_composite(hi, seam_ov)
    dr = ImageDraw.Draw(hi, "RGBA")

    # 3. Dynamic Sweeping Airbus Carbon-Blue Aft Fuselage Livery (no coplanar overlay!)
    def pt(u: float, v: float) -> Tuple[float, float]:
        return (u * sw, v * sh)

    # Outer cyan/ice wave ribbon
    dr.polygon(
        [pt(0.57, 1.00), pt(0.66, 1.00), pt(0.93, 0.00), pt(0.83, 0.00)],
        fill=AIRBUS_CYAN + (255,),
    )
    # Clean pearl-white swooshing gap slash for dynamic motion
    dr.polygon(
        [pt(0.595, 1.00), pt(0.622, 1.00), pt(0.862, 0.00), pt(0.832, 0.00)],
        fill=PEARL_WHITE + (255,),
    )
    # Royal blue mid-wave facet
    dr.polygon(
        [pt(0.655, 1.00), pt(0.755, 1.00), pt(0.985, 0.00), pt(0.895, 0.00)],
        fill=AIRBUS_ROYAL + (255,),
    )
    # Deep Airbus Cobalt Blue dominant aft tail sweep (extends seamlessly under tail fin root!)
    dr.polygon(
        [pt(0.715, 1.00), pt(1.00, 1.00), pt(1.00, 0.00), pt(0.915, 0.00)],
        fill=AIRBUS_COBALT + (255,),
    )
    # Smooth aft dorsal spine cobalt cap bridging cleanly into vertical fin root (parallel to diagonal sweep)
    dr.polygon(
        [pt(0.88, 0.24), pt(0.915, 0.00), pt(1.00, 0.00), pt(1.00, 0.24)],
        fill=AIRBUS_COBALT + (255,),
    )
    # Sleek upper-aft sweeping cyan streak wrapping into the vertical tail leading edge
    dr.polygon(
        [pt(0.725, 0.56), pt(0.835, 0.28), pt(0.955, 0.00), pt(0.982, 0.00), pt(0.855, 0.34), pt(0.742, 0.60)],
        fill=AIRBUS_CYAN + (255,),
    )

    # Subtle woven carbon-fiber diagonal grid composited ONLY onto the aft tail sweep
    weave_ov, weave_dr = _composite_draw(hi)
    for k in range(34):
        u_a = 0.72 + k * 0.011
        weave_dr.line([pt(u_a, 1.00), pt(u_a + 0.14, 0.00)], fill=(120, 198, 255, 22), width=1)
    for k in range(22):
        v_a = 0.04 + k * 0.05
        weave_dr.line([pt(0.72, v_a + 0.08), pt(1.00, v_a - 0.18)], fill=(0, 14, 46, 38), width=1)
    # Clip weave mask cleanly to the blue region (u >= 0.72 along diagonal)
    weave_mask = Image.new("L", (sw, sh), 0)
    md = ImageDraw.Draw(weave_mask)
    md.polygon([pt(0.70, 1.00), pt(1.00, 1.00), pt(1.00, 0.00), pt(0.91, 0.00)], fill=255)
    masked_alpha = Image.composite(weave_ov.split()[3], Image.new("L", (sw, sh), 0), weave_mask)
    weave_ov.putalpha(masked_alpha)
    hi = Image.alpha_composite(hi, weave_ov)
    dr = ImageDraw.Draw(hi, "RGBA")

    # Refined aerodynamic cobalt & cyan forward cheatline sweeping cleanly beneath windows
    dr.polygon(
        [pt(0.18, 0.566), pt(0.58, 0.556), pt(0.725, 0.528), pt(0.708, 0.562), pt(0.565, 0.578), pt(0.18, 0.578)],
        fill=AIRBUS_COBALT + (255,),
    )
    dr.polygon(
        [pt(0.22, 0.582), pt(0.56, 0.582), pt(0.695, 0.566), pt(0.682, 0.581), pt(0.55, 0.592), pt(0.22, 0.590)],
        fill=AIRBUS_CYAN + (255,),
    )

    # Sleek tapered upper-shoulder accent blade (symmetric for port & starboard!)
    dr.polygon(
        [pt(0.195, 0.258), pt(0.320, 0.238), pt(0.335, 0.250), pt(0.202, 0.266)],
        fill=AIRBUS_COBALT + (255,),
    )
    dr.polygon(
        [pt(0.230, 0.268), pt(0.348, 0.246), pt(0.354, 0.255), pt(0.235, 0.273)],
        fill=AIRBUS_CYAN + (255,),
    )

    # 4. Crisp 4-door A350-900 layout + cargo hold doors
    door_u = (0.175, 0.365, 0.625, 0.815)
    for u in door_u:
        cx = int(sw * u)
        dy0, dy1 = int(sh * 0.33), int(sh * 0.60)
        hw = 9 * S
        is_dark = u > 0.72
        frame_col = (212, 224, 240, 255) if is_dark else (80, 90, 108, 255)
        inner_col = (138, 170, 206, 255) if is_dark else (218, 226, 238, 255)
        box = [cx - hw, dy0, cx + hw, dy1]
        dr.rounded_rectangle(box, radius=4 * S, outline=frame_col, width=2 * S)
        dr.rounded_rectangle([box[0] + 3, box[1] + 3, box[2] - 3, box[3] - 3], radius=3 * S, outline=inner_col, width=S)
        wy = dy0 + int((dy1 - dy0) * 0.30)
        dr.rounded_rectangle([cx - 3 * S, wy - 4 * S, cx + 3 * S, wy + 4 * S], radius=2 * S, fill=(16, 28, 48, 255))
        dr.rectangle([cx - 2 * S, wy - 3 * S, cx + 2 * S, wy], fill=(82, 134, 184, 255))
        hy = dy0 + int((dy1 - dy0) * 0.57)
        dr.rectangle([cx - 4 * S, hy, cx + 4 * S, hy + 3 * S], fill=(118, 128, 142, 255))
        dr.rectangle([cx - 2 * S, dy0 + 4 * S, cx + 2 * S, dy0 + 6 * S], fill=(214, 46, 46, 255))

    # Forward & aft lower-deck cargo doors
    for cu, cw_px in ((0.275, 16 * S), (0.710, 14 * S)):
        cx = int(sw * cu)
        cy0, cy1 = int(sh * 0.67), int(sh * 0.80)
        dr.rounded_rectangle([cx - cw_px, cy0, cx + cw_px, cy1], radius=3 * S, outline=(96, 108, 124, 255), width=2)
        dr.rectangle([cx - 3 * S, cy1 - 7 * S, cx + 3 * S, cy1 - 3 * S], fill=(104, 114, 128, 255))

    # 5. Crisp Widebody Cabin Windows (48 total positions, skipping the 4 door frames)
    win_count = 48
    u_start, u_end = 0.198, 0.792
    skip_ranges = [(u - 0.015, u + 0.015) for u in door_u]
    w_cy = int(sh * 0.425)
    whw, whh = 4 * S, 6 * S
    for i in range(win_count):
        u = u_start + (u_end - u_start) * (i / max(1, win_count - 1))
        if any(a <= u <= b for a, b in skip_ranges):
            continue
        cx = int(sw * u)
        bezel = (188, 206, 228, 255) if u > 0.75 else (168, 178, 192, 255)
        dr.rounded_rectangle([cx - whw - 2, w_cy - whh - 2, cx + whw + 2, w_cy + whh + 2], radius=3 * S, fill=bezel)
        dr.rounded_rectangle([cx - whw, w_cy - whh, cx + whw, w_cy + whh], radius=2 * S, fill=(14, 26, 46, 255))
        dr.rounded_rectangle([cx - whw + 2, w_cy - whh + 2, cx + whw - 2, w_cy], radius=S, fill=(78, 130, 184, 255))

    # 6. THE SIGNATURE A350 BLACK "ZORRO / RACCOON" CURVED COCKPIT MASK!
    # Sleeker teardrop contour hugging all 6 wraparound panes seamlessly with zero z-fighting
    mask_pts: List[Tuple[float, float]] = []
    for i in range(18):
        u_th = 0.50 * (1.0 - i / 17.0)  # 0.5 (center) -> 0.0 (port aft corner)
        _, z_b, _, th_top = _ws_bounds_at_uth(u_th)
        su, sv = _fuselage_uv_from_z_th(z_b - 0.11, min(math.pi * 0.5, th_top + 0.075))
        if i <= 2:
            sv = 0.0
        mask_pts.append((su * sw, sv * sh))

    # Refined streamlined aft "bandit wingtip" sweeping just past rear side window
    z_rear_b = WS_Z_BACK - WS_SWEEP_BACK
    su_tip_hi, sv_tip_hi = _fuselage_uv_from_z_th(z_rear_b - 0.24, WS_TH_BOT + 0.34)
    su_tip_mid, sv_tip_mid = _fuselage_uv_from_z_th(z_rear_b - 0.34, WS_TH_BOT + 0.18)
    su_tip_lo, sv_tip_lo = _fuselage_uv_from_z_th(z_rear_b - 0.14, WS_TH_BOT - 0.03)
    mask_pts.extend([
        (su_tip_hi * sw, sv_tip_hi * sh),
        (su_tip_mid * sw, sv_tip_mid * sh),
        (su_tip_lo * sw, sv_tip_lo * sh),
    ])

    # Graceful curved lower cheek hugging under the wraparound glass to center nose bridge
    for i in range(18):
        u_th = i / 17.0 * 0.50  # 0.0 (port aft) -> 0.5 (nose center)
        z_f, _, th_bot, _ = _ws_bounds_at_uth(u_th)
        z_pad = 0.12 + 0.08 * math.sin(u_th * math.pi)
        th_pad = 0.065 + 0.04 * (1.0 - abs(u_th - 0.28) * 2.0)
        su, sv = _fuselage_uv_from_z_th(z_f + z_pad, max(0.03, th_bot - th_pad))
        if i >= 15:
            sv = 0.03
        mask_pts.append((su * sw, sv * sh))

    dr.polygon(mask_pts, fill=ZORRO_BLACK + (255,), outline=(44, 52, 66, 255), width=2 * S)

    # Smooth center nose-bridge mask apron covering front crown ahead of windshield sill
    su_f0, _ = _fuselage_uv_from_z_th(WS_Z_FRONT + 0.22, math.pi * 0.5)
    su_b0, _ = _fuselage_uv_from_z_th(WS_Z_BACK - 0.16, math.pi * 0.5)
    dr.rectangle([int(su_f0 * sw), 0, int(su_b0 * sw), int(sh * 0.11)], fill=ZORRO_BLACK + (255,))

    # Subtle glossy dark eyebrow highlight along upper curve
    brow_ov, brow_dr = _composite_draw(hi)
    brow_dr.line(mask_pts[:16], fill=(92, 106, 128, 120), width=2)
    hi = Image.alpha_composite(hi, brow_ov)
    dr = ImageDraw.Draw(hi, "RGBA")

    # Pitot / static-port micro markings below cockpit mask
    for pu, pv in ((0.112, 0.43), (0.126, 0.46), (0.138, 0.42)):
        px, py = int(sw * pu), int(sh * pv)
        dr.ellipse([px - 3, py - 2, px + 3, py + 2], fill=(92, 102, 118, 255))

    # Downsample 2x supersampled strip onto the atlas FUSE_SIDE region
    smooth = hi.resize((w, h), resample=Image.Resampling.LANCZOS)
    atlas.img.paste(smooth, (x0, y0))


def _paint_airbus_wings(atlas: TextureAtlas) -> None:
    """Composite silver-gray wings with slats, spoilers, NO STEP boxes, and Cobalt/Cyan sharklets."""
    atlas.paint_wing_details(
        base_rgb=WING_TOP_SILVER,
        leading_rgb=(236, 240, 246),
        accent_rgb=None,
    )
    # Paint sweeping Airbus cobalt-blue & cyan sharklet graphics directly on u in [0.74..1.00]
    for region, is_top in (("WING_TOP", True), ("WING_BOT", False)):
        x0, y0, x1, y1 = atlas.region_px(region)
        w, h = x1 - x0, y1 - y0
        if not is_top:
            # Slightly cooler shade on wing underside
            shade = Image.new("RGBA", (w, h), (0, 8, 20, 26))
            atlas.img.alpha_composite(shade, (x0, y0))
        d = ImageDraw.Draw(atlas.img, "RGBA")
        # Diagonal sharklet cobalt sweep covering entire curved upturned wingtip!
        d.polygon(
            [
                (x0 + int(w * 0.72), y1),
                (x0 + int(w * 0.78), y0),
                (x1, y0),
                (x1, y1),
            ],
            fill=AIRBUS_COBALT + (255,),
        )
        # Dynamic cyan racing slash across the sharklet face
        d.polygon(
            [
                (x0 + int(w * 0.75), y1),
                (x0 + int(w * 0.80), y0),
                (x0 + int(w * 0.85), y0),
                (x0 + int(w * 0.79), y1),
            ],
            fill=AIRBUS_CYAN + (255,),
        )
        # Thin white divider pinstripe
        d.polygon(
            [
                (x0 + int(w * 0.732), y1),
                (x0 + int(w * 0.785), y0),
                (x0 + int(w * 0.798), y0),
                (x0 + int(w * 0.745), y1),
            ],
            fill=PEARL_WHITE + (240,),
        )
        # Subtle royal-blue tip cap triangle
        d.polygon(
            [
                (x0 + int(w * 0.88), y0),
                (x1, y0),
                (x1, y0 + int(h * 0.55)),
            ],
            fill=AIRBUS_ROYAL + (255,),
        )
        # Preserve sleek brushed silver leading edge strip on wing root -> sharklet bend
        d.rectangle([x0, y0, x0 + int(w * 0.77), y0 + int(h * 0.13)], fill=(238, 242, 248, 255))


def _paint_airbus_tail_fin(atlas: TextureAtlas) -> None:
    """Rich carbon-weave Airbus cobalt-blue tail fin with sweeping cyan/royal geometric ribbons."""
    x0, y0, x1, y1 = atlas.region_px("TAIL_FIN")
    w, h = x1 - x0, y1 - y0
    S = 2
    sw, sh = w * S, h * S
    hi = Image.new("RGBA", (sw, sh), AIRBUS_COBALT + (255,))
    dr = ImageDraw.Draw(hi, "RGBA")

    # Deep vertical lighting gradient (brighter toward tip, slightly deeper at dorsal root)
    for py in range(sh):
        vt = py / max(1, sh - 1)
        col = _lerp_rgb((6, 52, 128), (0, 24, 72), vt)
        dr.line([(0, py), (sw - 1, py)], fill=col)

    def pt(u: float, v: float) -> Tuple[float, float]:
        return (u * sw, v * sh)

    # Bold royal-blue diagonal geometric sweep across center of tail
    dr.polygon([pt(0.05, 1.00), pt(0.55, 1.00), pt(1.00, 0.28), pt(1.00, 0.00), pt(0.62, 0.00)], fill=AIRBUS_ROYAL + (255,))
    # Signature electric-cyan dynamic ribbons
    dr.polygon([pt(0.02, 0.88), pt(0.18, 1.00), pt(0.92, 0.10), pt(0.76, 0.00)], fill=AIRBUS_CYAN + (255,))
    dr.polygon([pt(0.30, 1.00), pt(0.42, 1.00), pt(1.00, 0.24), pt(1.00, 0.10)], fill=AIRBUS_ICE + (245,))
    # Crisp pearl-white swooshing separator blade
    dr.polygon([pt(0.19, 1.00), pt(0.25, 1.00), pt(0.98, 0.04), pt(0.92, 0.00)], fill=PEARL_WHITE + (245,))
    # Deep cobalt tip cap accent
    dr.polygon([pt(0.00, 0.00), pt(0.58, 0.00), pt(0.00, 0.48)], fill=AIRBUS_COBALT + (255,))

    # Signature subtle diagonal carbon-fiber geometric grid composited cleanly (opaque alpha!)
    weave_ov, weave_dr = _composite_draw(hi)
    for k in range(32):
        u = -0.3 + k * 0.055
        weave_dr.line([pt(u, 1.00), pt(u + 0.55, 0.00)], fill=(140, 212, 255, 24), width=1)
    for k in range(24):
        v = k * 0.055
        weave_dr.line([pt(0.0, v), pt(1.0, v + 0.32)], fill=(0, 14, 42, 40), width=1)
    hi = Image.alpha_composite(hi, weave_ov)
    dr = ImageDraw.Draw(hi, "RGBA")

    # Brushed titanium/chrome leading edge erosion strip
    dr.rectangle([0, 0, int(sw * 0.085), sh], fill=(228, 234, 242, 255))
    dr.line([pt(0.085, 0.0), pt(0.085, 1.0)], fill=(52, 64, 82, 255), width=3)

    # Crisp rudder hinge seam
    rx = int(sw * 0.72)
    dr.line([(rx, 0), (rx, sh)], fill=(12, 22, 42, 255), width=5)
    dr.line([(rx + 5, 0), (rx + 5, sh)], fill=(148, 192, 232, 255), width=2)

    smooth = hi.resize((w, h), resample=Image.Resampling.LANCZOS)
    atlas.img.paste(smooth, (x0, y0))


def _paint_trent_xwb_nacelle(atlas: TextureAtlas) -> None:
    """
    Paint the massive Rolls-Royce Trent XWB cowl directly on NACELLE (no coplanar overlay):
    brushed metallic lip, pearl-white barrel with Airbus cobalt + cyan sweeping band,
    cowling latch seams, red warning chevrons, and dark heat-tinted titanium exhaust nozzle.
    """
    x0, y0, x1, y1 = atlas.region_px("NACELLE")
    w, h = x1 - x0, y1 - y0
    lip_x = x0 + int(w * 0.14)
    exh_x = x0 + int(w * 0.75)

    # 1. Brushed chrome/titanium rounded intake lip
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        sheen = int(28 * math.sin(vt * math.pi * 2.0))
        atlas.draw.line([(x0, py), (lip_x, py)], fill=_shade_rgb((222, 228, 238), sheen))

    # 2. Gleaming pearl-white barrel cowl with cylindrical shading
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        shade = int(15 * math.cos((vt - 0.25) * math.pi * 2.0))
        atlas.draw.line([(lip_x, py), (exh_x, py)], fill=_shade_rgb(PEARL_WHITE, shade))

    # Dynamic Airbus cobalt-blue band + cyan leading/trailing pinstripes painted cleanly around cowl
    b0 = lip_x + int((exh_x - lip_x) * 0.20)
    b1 = lip_x + int((exh_x - lip_x) * 0.66)
    atlas.draw.rectangle([b0, y0, b1, y1], fill=AIRBUS_COBALT + (255,))
    # Cylindrical shading pass over the cobalt band so it stays round and glossy
    for py in range(y0, y1):
        vt = (py - y0) / max(1, h - 1)
        shade = int(14 * math.cos((vt - 0.25) * math.pi * 2.0))
        atlas.draw.line([(b0, py), (b1, py)], fill=_shade_rgb(AIRBUS_COBALT, shade))
    atlas.draw.rectangle([b0 - 8, y0, b0 - 2, y1], fill=AIRBUS_CYAN + (255,))
    atlas.draw.rectangle([b1 + 2, y0, b1 + 6, y1], fill=AIRBUS_ROYAL + (255,))

    # Cowling panel latch seams & red "DANGER INTAKE" hazard triangles on both sides
    atlas.draw.line([(lip_x, y0), (lip_x, y1)], fill=(78, 86, 102, 210), width=2)
    rev_x = lip_x + int((exh_x - lip_x) * 0.78)
    atlas.draw.line([(rev_x, y0), (rev_x, y1)], fill=(64, 72, 86, 185), width=2)
    for vf in (0.04, 0.48, 0.96):
        py = y0 + int(h * vf)
        atlas.draw.line([(lip_x, py), (exh_x, py)], fill=(90, 98, 114, 80), width=1)
    for vf in (0.25, 0.75):
        ty = y0 + int(h * vf)
        tx = lip_x + 14
        atlas.draw.polygon([(tx, ty - 7), (tx + 12, ty), (tx, ty + 7)], fill=(214, 42, 42, 240))

    # 3. Dark acoustic titanium exhaust nozzle & subtle turbine ribs
    for px in range(exh_x, x1):
        et = (px - exh_x) / max(1, x1 - exh_x)
        col = _lerp_rgb((72, 78, 90), (38, 36, 44), et)
        atlas.draw.line([(px, y0), (px, y1 - 1)], fill=col)
    for py in range(y0, y1, 14):
        atlas.draw.line([(exh_x, py), (x1, py)], fill=(104, 110, 124, 92), width=1)


def _paint_a350_avionics(atlas: TextureAtlas) -> None:
    """Paint A350-900 signature 6-display panoramic wide-screen glass cockpit."""
    x0, y0, x1, y1 = atlas.region_px("COCKPIT_GLOW")
    atlas.draw.rectangle([x0, y0, x1, y1], fill=(10, 14, 22, 255))
    w, h = x1 - x0, y1 - y0
    # 6 equal crisp wide-screen displays across the flight deck
    pad = 6
    gap = 4
    sw = (w - pad * 2 - gap * 5) // 6
    for idx in range(6):
        sx0 = x0 + pad + idx * (sw + gap)
        sx1 = sx0 + sw
        sy0, sy1 = y0 + 18, y1 - 18
        mx, my = (sx0 + sx1) // 2, (sy0 + sy1) // 2
        atlas.draw.rounded_rectangle([sx0 - 1, sy0 - 1, sx1 + 1, sy1 + 1], radius=2, fill=(38, 46, 56, 255))
        atlas.draw.rectangle([sx0, sy0, sx1, sy1], fill=(6, 12, 20, 255))
        if idx in (0, 5):  # Outer PFD
            atlas.draw.rectangle([sx0 + 3, sy0 + 6, sx1 - 3, my], fill=(24, 146, 232, 255))
            atlas.draw.rectangle([sx0 + 3, my, sx1 - 3, sy1 - 10], fill=(138, 82, 34, 255))
            atlas.draw.line([(sx0 + 3, my), (sx1 - 3, my)], fill=(255, 255, 255, 255), width=2)
            atlas.draw.rectangle([sx0 + 1, sy0 + 6, sx0 + 3, sy1 - 10], fill=(38, 228, 122, 255))
        elif idx in (1, 4):  # Inner ND
            r = max(6, sw // 2 - 6)
            atlas.draw.ellipse([mx - r, my - r, mx + r, my + r], outline=(52, 218, 252, 255), width=2)
            atlas.draw.line([(mx, sy1 - 10), (mx + 5, my), (mx - 3, sy0 + 12)], fill=(240, 74, 218, 255), width=2)
        else:  # Center ECAM / Engine N1 gauges
            for gy in (sy0 + 22, sy0 + 54):
                atlas.draw.arc([mx - 9, gy - 9, mx + 9, gy + 9], 135, 390, fill=(44, 242, 136, 255), width=2)
                atlas.draw.line([(mx, gy), (mx + 6, gy - 5)], fill=(255, 222, 82, 255), width=2)


def paint_atlas() -> TextureAtlas:
    atlas = TextureAtlas(1024, 1024)
    atlas.paint_defaults(
        primary_rgb=AIRBUS_COBALT,
        accent_rgb=AIRBUS_CYAN,
        fuselage_rgb=PEARL_WHITE,
        belly_rgb=SILVER_BELLY,
        wing_rgb=WING_TOP_SILVER,
        nacelle_rgb=PEARL_WHITE,
    )
    _paint_airbus_fuselage_livery(atlas)
    _paint_airbus_wings(atlas)
    _paint_airbus_tail_fin(atlas)
    atlas.paint_hstab(base_rgb=WING_TOP_SILVER)
    _paint_trent_xwb_nacelle(atlas)
    _paint_a350_avionics(atlas)
    atlas.paint_glass(tint_rgb=(28, 62, 104), alpha=108)
    atlas.paint_extra_detail(belly_rgb=SILVER_BELLY, primary_rgb=AIRBUS_COBALT)
    _flatten_opaque_regions(atlas)
    return atlas


# ---------------------------------------------------------------------------
# Custom 6-Pane Curved Wraparound Windshield & Zorro Frame
# ---------------------------------------------------------------------------

def _build_a350_windshield(model: ModelBuilder, atlas: TextureAtlas) -> None:
    glass = model.get_bone("glass")
    frame = model.get_bone("fuselage")
    # Solid matte Zorro-black mullion UV from right quarter of EXTRA_DETAIL
    uv_mask = atlas.sub_uv("EXTRA_DETAIL", 0.80, 0.10, 0.96, 0.90)

    panes = 6
    z_steps = 3
    th_steps = panes * 2  # 12 smooth segments across the wraparound curve

    # 1. Translucent curved aviation glass panes matching fuselage cutout exactly
    for iz in range(z_steps):
        uz0, uz1 = iz / z_steps, (iz + 1) / z_steps
        for it in range(th_steps):
            ut0, ut1 = it / th_steps, (it + 1) / th_steps
            p00 = _ws_point(uz0, ut0, offset=0.008)
            p10 = _ws_point(uz0, ut1, offset=0.008)
            p11 = _ws_point(uz1, ut1, offset=0.008)
            p01 = _ws_point(uz1, ut0, offset=0.008)
            th_m = WS_TH_BOT + (math.pi - 2.0 * WS_TH_BOT) * (0.5 * (ut0 + ut1))
            hint = (math.cos(th_m), 0.55, 0.78)
            uvs = [
                atlas.uv_point("GLASS", ut0, 1.0 - uz0),
                atlas.uv_point("GLASS", ut1, 1.0 - uz0),
                atlas.uv_point("GLASS", ut1, 1.0 - uz1),
                atlas.uv_point("GLASS", ut0, 1.0 - uz1),
            ]
            glass.add_quad(p00, p10, p11, p01, uvs, outward_hint=hint, double_sided=True)

    # 2. Matte Zorro-black 3D perimeter brow/sill & 7 curved mullions
    r_outer = 0.032
    for uz_bar in (0.0, 1.0):
        for it in range(th_steps):
            a = _ws_point(uz_bar, it / th_steps, offset=0.018)
            b = _ws_point(uz_bar, (it + 1) / th_steps, offset=0.018)
            frame.add_tube(a, b, r_outer, r_outer, uv_mask, segments=6)

    for pi in range(panes + 1):
        ut_post = pi / panes
        # Slightly bolder outer posts & crisp center divider post
        r_post = 0.030 if pi in (0, 3, panes) else 0.024
        for iz in range(z_steps):
            a = _ws_point(iz / z_steps, ut_post, offset=0.018)
            b = _ws_point((iz + 1) / z_steps, ut_post, offset=0.018)
            frame.add_tube(a, b, r_post, r_post, uv_mask, segments=6)


# ---------------------------------------------------------------------------
# Exterior Micro Details (Satcom, VHF Antennas, Pitot Probes, APU Ring)
# ---------------------------------------------------------------------------

def _add_micro_details(fuse: MeshBuilder, atlas: TextureAtlas) -> None:
    uv_white = atlas.sub_uv("FUSE_SIDE", 0.42, 0.06, 0.50, 0.14)
    uv_metal = atlas.uv_box("GEAR_METAL")
    uv_dark = atlas.sub_uv("EXTRA_DETAIL", 0.80, 0.10, 0.96, 0.90)

    # 1. Sculpted Satcom radome hump on upper forward-mid spine
    sat_rings: List[List[Vec3]] = []
    for iz in range(7):
        t = iz / 6.0
        z = 4.2 - 1.9 * t
        s = math.sin(t * math.pi)
        rx = 0.24 * max(0.08, s)
        ry = 0.15 * max(0.08, s)
        sat_rings.append([
            (math.cos(2.0 * math.pi * i / 8) * rx, 3.84 + max(0.0, math.sin(2.0 * math.pi * i / 8)) * ry, z)
            for i in range(8)
        ])
    fuse.add_loft(sat_rings, lambda *_: uv_white, closed_ring=True, cap_start=uv_white, cap_end=uv_white)

    # 2. Dorsal & ventral swept VHF blade antennas
    for az, ay_base, ay_tip, h_dir in (
        (6.4, 3.83, 4.18, 1.0),
        (-2.2, 3.83, 4.16, 1.0),
        (-5.6, 1.38, 1.12, -1.0),
    ):
        fuse.add_box(-0.02, min(ay_base, ay_tip), az - 0.18, 0.02, max(ay_base, ay_tip), az + 0.06, uv_white)
        fuse.add_box(-0.015, ay_tip - 0.04 * h_dir, az - 0.26, 0.015, ay_tip + 0.02 * h_dir, az - 0.04, uv_white)

    # 3. Tiny pitot probes & AoA sensors on both nose cheeks below Zorro mask
    for side in (1.0, -1.0):
        for pz, p_th in ((10.65, 0.06), (10.15, -0.02)):
            p0 = eval_fuselage_point(fuselage_profile, pz, p_th if side > 0 else math.pi - p_th, offset=0.0)
            p1 = (p0[0] + side * 0.09, p0[1], p0[2] - 0.12)
            fuse.add_tube(p0, p1, 0.018, 0.012, uv_metal, segments=6)

    # 4. Crisp dark metallic APU exhaust duct ring right at tailcone tip (z = -13.20)
    apu_rings = [
        [(math.cos(2.0 * math.pi * i / 12) * 0.085, 3.28 + math.sin(2.0 * math.pi * i / 12) * 0.115, -13.12) for i in range(12)],
        [(math.cos(2.0 * math.pi * i / 12) * 0.065, 3.28 + math.sin(2.0 * math.pi * i / 12) * 0.090, -13.22) for i in range(12)],
    ]
    fuse.add_loft(apu_rings, lambda *_: uv_dark, closed_ring=True, cap_end=uv_dark)


# ---------------------------------------------------------------------------
# Build Entrypoint
# ---------------------------------------------------------------------------

def build() -> dict:
    atlas = paint_atlas()
    model = ModelBuilder(AIRCRAFT_ID)

    # 1. Fuselage Loft (dense stations around nose ramp, windshield & tailcone)
    fuse = model.add_bone("fuselage", (0.0, 0.0, 0.0))
    z_stations = [
        12.80, 12.66, 12.48, 12.22, 11.92, 11.60, 11.30,
        11.12, 10.90, 10.68, 10.46, 10.24, 10.04, 9.88,
        9.62, 9.32, 8.95, 8.45, 7.80,
        6.80, 5.60, 4.40, 3.20, 2.00, 0.80, -0.40, -1.60, -2.80, -4.00, -5.20,
        -6.30, -7.25, -8.15, -9.05, -9.90, -10.70, -11.40, -12.05, -12.60, -12.95, -13.20,
    ]
    loft_fuselage(
        fuse,
        z_stations,
        fuselage_profile,
        atlas,
        n_seg=40,
        cutout_fn=_windshield_cutout,
        region="FUSE_SIDE",
        cap_nose=True,
        cap_tail=True,
        z_uv_range=(Z_NOSE, Z_TAIL),
    )

    # 2. 3D Flight Deck Interior (visible through translucent glass!) + Glowing Wide-Screen Avionics
    build_cockpit_interior(
        model,
        atlas,
        z_front=10.55,
        z_back=8.55,
        y_floor=2.36,
        half_width=0.92,
        headroom=1.28,
        seats=2,
        yoke_style="sidestick",  # Authentic Airbus sidesticks!
        body_bone="fuselage",
        glow_bone="cockpit_glow",
    )

    # 3. Custom 6-Pane Curved Wraparound Windshield + Matte Zorro-Black Frame
    _build_a350_windshield(model, atlas)

    # 4. Supercritical Swept Wings + Iconic Tall Sweeping Curved Blended Sharklets
    wing_stations = [
        # (x, y, z_lead, z_trail, half_thick, camber, twist_deg)
        (1.00,  1.80,  4.45, -1.65, 0.30,  0.025,  1.5),
        (2.10,  1.98,  3.85, -1.55, 0.25,  0.024,  1.0),
        (3.40,  2.20,  3.15, -1.45, 0.21,  0.023,  0.5),
        (4.20,  2.36,  2.65, -1.40, 0.185, 0.022,  0.2),  # Trent XWB pylon station
        (5.05,  2.52,  2.12, -1.48, 0.165, 0.022,  0.0),  # Yehudi trailing-edge kink
        (6.85,  2.84,  0.86, -1.86, 0.132, 0.020, -0.5),
        (8.85,  3.20, -0.56, -2.44, 0.102, 0.018, -1.0),
        (10.50, 3.52, -1.80, -3.02, 0.080, 0.016, -1.5),
    ]
    sharklet_stations = [
        # Continuous scimitar-curved upward & aft blended A350 sharklet
        (11.08, 3.74, -2.24, -3.22, 0.070, 0.012, -1.6),
        (11.58, 4.10, -2.66, -3.45, 0.060, 0.008, -1.5),
        (12.00, 4.62, -3.10, -3.72, 0.050, 0.005, -1.2),
        (12.30, 5.22, -3.52, -4.02, 0.042, 0.002, -0.8),
        (12.48, 5.80, -3.92, -4.30, 0.034, 0.000, -0.4),
        (12.56, 6.18, -4.20, -4.50, 0.026, 0.000,  0.0),
    ]
    loft_airfoil_wing(
        fuse,
        wing_stations,
        atlas,
        mirror_x=True,
        airfoil_pts=18,
        top_region="WING_TOP",
        bot_region="WING_BOT",
        cap_tip=True,
        winglet_stations=sharklet_stations,
    )

    # 5. Sculpted Karman Wingbox-to-Fuselage Belly Fairing + 4 Sleek Flap Track Canoes per wing
    build_belly_fairing(
        fuse,
        atlas,
        z_front=5.45,
        z_back=-3.85,
        y_top=2.16,
        y_bot=1.10,
        half_width=1.56,
        region="EXTRA_DETAIL",
    )
    canoe_specs = [
        (2.85, 2.04, -0.45, -2.06, 0.13),
        (4.65, 2.38, -0.50, -1.98, 0.115),
        (6.45, 2.70, -0.88, -2.26, 0.098),
        (8.25, 3.04, -1.46, -2.66, 0.080),
    ]
    build_flap_canoes(fuse, atlas, canoe_specs, mirror_x=True, region="WING_BOT")

    # 6. Hinged Ailerons (`aileron_left`, `aileron_right`) cleanly tucked along outer trailing edge
    build_ailerons(
        model,
        atlas,
        inboard=(7.40, 2.94, -1.98, -2.14, 0.045),
        outboard=(10.15, 3.45, -2.86, -3.00, 0.030),
        region="WING_TOP",
    )

    # 7. Twin Massive Rolls-Royce Trent XWB Turbofan Nacelles (`livery_band=False` -> no coplanar overlay!)
    for idx, side in enumerate((1.0, -1.0)):
        build_turbofan_nacelle(
            model,
            atlas,
            fan_index=idx,
            cx=4.20 * side,
            cy=1.45,
            z_front=4.60,
            z_back=1.20,
            radius=0.67,
            pylon_target=(4.20 * side, 2.34, 1.92),
            chevrons=0,
            cowl_bone="fuselage",
            livery_band=False,
            region="NACELLE",
            segments=28,
        )

    # 8. Vertical Tail Fin + Dorsal Spine Fillet + Hinged Rudder (`livery_stripe=False` -> no coplanar overlay!)
    tail_sections = [
        (3.36, -7.85, -12.35, 0.23),
        (3.88, -8.48, -12.42, 0.20),
        (4.62, -9.42, -12.55, 0.165),
        (5.40, -10.42, -12.68, 0.130),
        (6.14, -11.35, -12.82, 0.098),
        (6.68, -12.02, -12.94, 0.072),
    ]
    build_tail_fin(
        model,
        atlas,
        sections=tail_sections,
        rudder_hinge_frac=0.72,
        dorsal_fillet=(3.42, -5.85, -8.90, 0.72, 0.19),
        fin_bone="fuselage",
        rudder_bone="rudder",
        region="TAIL_FIN",
        livery_stripe=False,
    )

    # 9. Swept Horizontal Stabilizers + Hinged Elevator
    hstab_sections = [
        (0.30, 3.22, -9.90, -12.35, 0.12),
        (1.85, 3.38, -10.95, -12.68, 0.090),
        (3.45, 3.55, -11.98, -12.98, 0.068),
        (4.75, 3.70, -12.78, -13.20, 0.045),
    ]
    build_hstab(
        model,
        atlas,
        sections=hstab_sections,
        elevator_hinge_frac=0.72,
        stab_bone="fuselage",
        elevator_bone="elevator",
        region="HSTAB",
        mirror_x=True,
    )

    # 10. Heavy Retractable Landing Gear (4-wheel main bogies + dual nose wheels strictly at Y = 0.0)
    build_landing_gear(
        model,
        atlas,
        nose_spec={
            "z": 9.35,
            "top_y": 1.48,
            "wheel_r": 0.28,
            "wheel_w": 0.13,
            "track": 0.22,
            "strut_r": 0.075,
        },
        main_specs=[
            {
                "side": 1,
                "x": 2.50,
                "z": -1.30,
                "top_y": 1.96,
                "wheel_r": 0.36,
                "wheel_w": 0.17,
                "rows": 2,
                "cols": 2,
                "track": 0.34,
                "bogie_len": 0.90,
                "strut_r": 0.11,
                "bone": "gear_left",
            },
            {
                "side": -1,
                "x": 2.50,
                "z": -1.30,
                "top_y": 1.96,
                "wheel_r": 0.36,
                "wheel_w": 0.17,
                "rows": 2,
                "cols": 2,
                "track": 0.34,
                "bogie_len": 0.90,
                "strut_r": 0.11,
                "bone": "gear_right",
            },
        ],
        bay_doors=True,
    )

    # 11. Exterior Micro Details (satcom, VHF antennas, pitot probes, APU exhaust ring)
    _add_micro_details(fuse, atlas)

    # 12. Emissive Navigation, Strobe & Anti-Collision Beacon Lights
    build_lights(
        model,
        atlas,
        port_tip=(11.18, 3.80, -2.26),
        stbd_tip=(-11.18, 3.80, -2.26),
        tail_pos=(0.0, 3.28, -13.10),
        dorsal_beacon=(0.0, 3.91, 4.55),
        ventral_beacon=(0.0, 1.05, 1.10),
        size=0.064,
    )

    # Save `.bbmodel` & `1024x1024` RGBA PNG
    bb_path, tex_path, quads = model.save(atlas)

    # Write calibrated flight JSON (pilot z = 9.35 <= 9.6 -> min_zoom = 30.55 <= 33.0)
    seats: List[Vec3] = [
        (0.48, 2.48, 9.35),   # Pilot (Captain)
        (-0.48, 2.48, 9.35),  # Co-pilot (FO)
        # Widebody cabin seating (14 total seats >= 10 required)
        (0.62, 2.38, 6.80), (-0.62, 2.38, 6.80),
        (0.62, 2.38, 4.60), (0.00, 2.38, 4.60), (-0.62, 2.38, 4.60),
        (0.62, 2.38, 2.40), (0.00, 2.38, 2.40), (-0.62, 2.38, 2.40),
        (0.62, 2.38, 0.20), (-0.62, 2.38, 0.20),
        (0.62, 2.38, -2.00), (-0.62, 2.38, -2.00),
    ]
    bounding_boxes = [
        # 8 widebody fuselage boxes (nose -> tail)
        {"width": 1.6, "height": 1.6, "x": 0.0, "y": 2.30, "z": 11.4},
        {"width": 2.4, "height": 2.4, "x": 0.0, "y": 2.52, "z": 9.1},
        {"width": 2.5, "height": 2.5, "x": 0.0, "y": 2.58, "z": 6.4},
        {"width": 2.5, "height": 2.5, "x": 0.0, "y": 2.58, "z": 3.4},
        {"width": 2.5, "height": 2.5, "x": 0.0, "y": 2.58, "z": 0.2},
        {"width": 2.5, "height": 2.5, "x": 0.0, "y": 2.58, "z": -3.0},
        {"width": 2.2, "height": 2.2, "x": 0.0, "y": 2.70, "z": -6.8},
        {"width": 1.6, "height": 1.6, "x": 0.0, "y": 3.00, "z": -10.5},
        # 6 swept wing boxes (3 port, 3 starboard)
        {"width": 3.0, "height": 0.9, "x": 3.2, "y": 2.15, "z": 1.0},
        {"width": 3.2, "height": 0.8, "x": 6.8, "y": 2.80, "z": -0.6},
        {"width": 2.8, "height": 1.8, "x": 10.6, "y": 4.20, "z": -2.7},
        {"width": 3.0, "height": 0.9, "x": -3.2, "y": 2.15, "z": 1.0},
        {"width": 3.2, "height": 0.8, "x": -6.8, "y": 2.80, "z": -0.6},
        {"width": 2.8, "height": 1.8, "x": -10.6, "y": 4.20, "z": -2.7},
        # 2 tail boxes (vertical fin + horizontal stabilizer)
        {"width": 0.9, "height": 3.2, "x": 0.0, "y": 5.00, "z": -10.8},
        {"width": 4.2, "height": 0.7, "x": 0.0, "y": 3.45, "z": -11.8},
    ]
    trails = [
        # Twin Rolls-Royce Trent XWB engine contrails
        {"x": 4.20, "y": 1.45, "z": 1.00, "size": 0.45, "rotate": 0.0, "gray": 0.95, "length": 70},
        {"x": -4.20, "y": 1.45, "z": 1.00, "size": 0.45, "rotate": 0.0, "gray": 0.95, "length": 70},
        # Twin curved blended sharklet wingtip vortex trails
        {"x": 12.50, "y": 6.10, "z": -4.40, "size": 0.14, "rotate": 0.0, "gray": 1.0, "length": 55},
        {"x": -12.50, "y": 6.10, "z": -4.40, "size": 0.14, "rotate": 0.0, "gray": 1.0, "length": 55},
    ]
    json_path = write_aircraft_json(AIRCRAFT_ID, seats, bounding_boxes, trails)

    return {
        "aircraft_id": AIRCRAFT_ID,
        "bbmodel": str(bb_path),
        "texture": str(tex_path),
        "json": str(json_path),
        "quads": quads,
    }


if __name__ == "__main__":
    info = build()
    print(f"Built {info['aircraft_id']}: {info['quads']} quads -> {info['bbmodel']}")
