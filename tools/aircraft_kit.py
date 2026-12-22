#!/usr/bin/env python3
"""
High-craft 3D aircraft modeling & 1024x1024 orthographic UV texture toolkit
for Modern Airliners (Fabric 1.21.1 / Immersive Aircraft 1.7.0).

Coordinate system (Immersive Aircraft / Blockbench):
  - +Z = nose (forward), -Z = tail (aft)
  - +Y = up, Y = 0.0 = ground (lowest tire contact point)
  - +X = port (left wing), -X = starboard (right wing)
  - 1.0 meter = 16.0 Blockbench units (BB_SCALE = 16.0)

Blockbench `.bbmodel` & UV conventions (matching Warfare Wings):
  - resolution: {"width": 16, "height": 16}
  - texture: width=1024, height=1024, uv_width=16, uv_height=16
  - All face UVs clamped to [0.002, 15.998]
  - Strictly 4-vertex outward-facing quad faces, zero degenerate faces
"""

from __future__ import annotations

import base64
import io
import json
import math
import uuid
from pathlib import Path
from typing import Callable, Dict, Iterable, List, Optional, Sequence, Tuple, Union

from PIL import Image, ImageDraw, ImageFilter

MOD_ID = "modern_airliners"
ROOT = Path(__file__).resolve().parent.parent
RESOURCES = ROOT / "src" / "main" / "resources"
ASSETS = RESOURCES / "assets" / MOD_ID
DATA = RESOURCES / "data" / MOD_ID

UUID_NS = uuid.UUID("9c8b7f12-4d30-4e21-8b14-2a6e91c50b33")
BB_SCALE = 16.0
TEX_SIZE = 1024
UV_SIZE = 16.0
UV_MIN = 0.002
UV_MAX = 15.998

RGBA = Tuple[int, int, int, int]
RGB = Tuple[int, int, int]
Vec3 = Tuple[float, float, float]
UVPoint = Tuple[float, float]
UVRect = Tuple[float, float, float, float]  # (u0, v0, u1, v1) in [0..16]


def det_uuid(key: str) -> str:
    return str(uuid.uuid5(UUID_NS, key))


def clamp_uv(val: float) -> float:
    return max(UV_MIN, min(UV_MAX, val))


def _v_sub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _v_add(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def _v_scale(a: Vec3, s: float) -> Vec3:
    return (a[0] * s, a[1] * s, a[2] * s)


def _v_cross(a: Vec3, b: Vec3) -> Vec3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _v_dot(a: Vec3, b: Vec3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _v_len(a: Vec3) -> float:
    return math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])


def _v_norm(a: Vec3) -> Vec3:
    l = _v_len(a)
    if l < 1e-9:
        return (0.0, 1.0, 0.0)
    return (a[0] / l, a[1] / l, a[2] / l)


def _shade_rgb(c: RGB, delta: int) -> RGBA:
    return (
        max(0, min(255, int(c[0] + delta))),
        max(0, min(255, int(c[1] + delta))),
        max(0, min(255, int(c[2] + delta))),
        255,
    )


def _lerp_rgb(a: RGB, b: RGB, t: float, alpha: int = 255) -> RGBA:
    t = max(0.0, min(1.0, t))
    return (
        int(a[0] + (b[0] - a[0]) * t),
        int(a[1] + (b[1] - a[1]) * t),
        int(a[2] + (b[2] - a[2]) * t),
        alpha,
    )


def _sign_pow(val: float, exp: float) -> float:
    if val == 0.0:
        return 0.0
    return math.copysign(abs(val) ** exp, val)


# ---------------------------------------------------------------------------
# Standardized 1024x1024 RGBA Texture Atlas
# ---------------------------------------------------------------------------

ATLAS_REGIONS: Dict[str, Tuple[int, int, int, int]] = {
    # Row 0 (y: 0..256): Full-length fuselage orthographic side strip (u=0 nose -> u=1 tail, v=0 top -> v=1 belly)
    "FUSE_SIDE": (0, 0, 1024, 256),
    # Row 1 (y: 256..512): Wing planforms (u=0 root -> u=1 tip, v=0 leading edge -> v=1 trailing edge)
    "WING_TOP": (0, 256, 512, 512),
    "WING_BOT": (512, 256, 1024, 512),
    # Row 2 (y: 512..768): Tail fin, Horizontal stabilizer, Turbofan nacelle wrap
    "TAIL_FIN": (0, 512, 384, 768),
    "HSTAB": (384, 512, 640, 768),
    "NACELLE": (640, 512, 1024, 768),
    # Row 3a (y: 768..896): Cockpit interior, Translucent Glass, Gear metal, Tire, Fan blades, Lights
    "COCKPIT_INT": (0, 768, 256, 896),
    "GLASS": (256, 768, 512, 896),
    "GEAR_METAL": (512, 768, 640, 896),
    "TIRE": (640, 768, 768, 896),
    "FAN_BLADE": (768, 768, 896, 896),
    "LIGHTS": (896, 768, 1024, 896),
    "LIGHT_RED": (896, 768, 960, 832),
    "LIGHT_GREEN": (960, 768, 1024, 832),
    "LIGHT_WHITE": (896, 832, 960, 896),
    "LIGHT_AMBER": (960, 832, 1024, 896),
    # Row 3b (y: 896..1024): Cockpit emissive glow, Dyeable livery swatch, Afterburner, Extra custom detail
    "COCKPIT_GLOW": (0, 896, 256, 1024),
    "LIVERY_DYE": (256, 896, 384, 1024),
    "AFTERBURNER": (384, 896, 512, 1024),
    "EXTRA_DETAIL": (512, 896, 1024, 1024),
}


class TextureAtlas:
    """1024x1024 RGBA Pillow texture atlas with orthographic aviation painting helpers."""

    def __init__(self, width: int = TEX_SIZE, height: int = TEX_SIZE):
        self.width = width
        self.height = height
        self.img = Image.new("RGBA", (width, height), (235, 240, 246, 255))
        self.draw = ImageDraw.Draw(self.img, "RGBA")

    def region_px(self, region: str) -> Tuple[int, int, int, int]:
        return ATLAS_REGIONS[region]

    def uv_box(self, region: str, pad_px: float = 3.0) -> UVRect:
        x0, y0, x1, y1 = ATLAS_REGIONS[region]
        scale_u = UV_SIZE / self.width
        scale_v = UV_SIZE / self.height
        return (
            clamp_uv((x0 + pad_px) * scale_u),
            clamp_uv((y0 + pad_px) * scale_v),
            clamp_uv((x1 - pad_px) * scale_u),
            clamp_uv((y1 - pad_px) * scale_v),
        )

    def sub_uv(
        self,
        region: str,
        su0: float,
        sv0: float,
        su1: float,
        sv1: float,
        pad_px: float = 3.0,
    ) -> UVRect:
        u0, v0, u1, v1 = self.uv_box(region, pad_px=pad_px)
        du, dv = u1 - u0, v1 - v0
        return (
            clamp_uv(u0 + du * su0),
            clamp_uv(v0 + dv * sv0),
            clamp_uv(u0 + du * su1),
            clamp_uv(v0 + dv * sv1),
        )

    def uv_point(self, region: str, su: float, sv: float, pad_px: float = 3.0) -> UVPoint:
        u0, v0, u1, v1 = self.uv_box(region, pad_px=pad_px)
        return (
            clamp_uv(u0 + (u1 - u0) * max(0.0, min(1.0, su))),
            clamp_uv(v0 + (v1 - v0) * max(0.0, min(1.0, sv))),
        )

    def _alpha_overlay(
        self,
        region: str,
        draw_fn: Callable[[ImageDraw.ImageDraw, int, int], None],
    ) -> None:
        """Draw translucent details on a scratch RGBA layer and alpha-composite over `region` (preserving alpha=255)."""
        x0, y0, x1, y1 = self.region_px(region)
        w, h = x1 - x0, y1 - y0
        ov = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        od = ImageDraw.Draw(ov, "RGBA")
        draw_fn(od, w, h)
        self.img.alpha_composite(ov, dest=(x0, y0))

    def flatten_opaque_regions(
        self,
        translucent_regions: Sequence[str] = ("GLASS", "AFTERBURNER"),
    ) -> None:
        """Guarantee every pixel outside `translucent_regions` has alpha=255 so entityCutoutNoCull never drops seams."""
        src_alpha = self.img.getchannel("A")
        flat_alpha = Image.new("L", (self.width, self.height), 255)
        for reg in translucent_regions:
            if reg in ATLAS_REGIONS:
                box = self.region_px(reg)
                flat_alpha.paste(src_alpha.crop(box), (box[0], box[1]))
        self.img.putalpha(flat_alpha)

    # ------------------------------------------------------------------
    # High-craft Aviation Painting Helpers
    # ------------------------------------------------------------------

    def paint_defaults(
        self,
        primary_rgb: RGB = (14, 58, 128),
        accent_rgb: RGB = (204, 34, 48),
        fuselage_rgb: RGB = (244, 247, 251),
        belly_rgb: RGB = (176, 184, 196),
        wing_rgb: RGB = (206, 212, 222),
        nacelle_rgb: Optional[RGB] = None,
    ) -> None:
        """Populate every region of the 1024x1024 atlas with crisp realistic aviation textures."""
        self.paint_fuselage_base(
            top_rgb=fuselage_rgb,
            belly_rgb=belly_rgb,
            cheatline_rgb=primary_rgb,
            accent_rgb=accent_rgb,
        )
        self.paint_wing_details(base_rgb=wing_rgb, accent_rgb=primary_rgb)
        self.paint_tail_fin(base_rgb=primary_rgb, accent_rgb=accent_rgb)
        self.paint_hstab(base_rgb=wing_rgb)
        self.paint_nacelle(cowl_rgb=nacelle_rgb or fuselage_rgb, accent_rgb=primary_rgb)
        self.paint_cockpit_interior()
        self.paint_cockpit_glow()
        self.paint_glass()
        self.paint_gear_metal()
        self.paint_tire()
        self.paint_fan_blade()
        self.paint_lights()
        self.paint_livery_dye()
        self.paint_afterburner()
        self.paint_extra_detail(belly_rgb=belly_rgb, primary_rgb=primary_rgb)

    def paint_fuselage_base(
        self,
        top_rgb: RGB = (245, 247, 251),
        belly_rgb: RGB = (176, 184, 196),
        belly_frac: float = 0.66,
        cheatline_rgb: Optional[RGB] = (14, 58, 128),
        cheatline_v: float = 0.57,
        cheatline_h: float = 0.045,
        accent_rgb: Optional[RGB] = None,
        panel_cols: int = 28,
        radome_u: float = 0.055,
    ) -> None:
        x0, y0, x1, y1 = self.region_px("FUSE_SIDE")
        w, h = x1 - x0, y1 - y0
        belly_y = y0 + int(h * belly_frac)

        # Cylindrical vertical shading (subtle specular highlight near upper shoulder, soft shadow under belly)
        for py in range(y0, y1):
            vt = (py - y0) / max(1, h - 1)
            if py < belly_y:
                # Subtle cylindrical highlight around v = 0.22
                hi = math.exp(-((vt - 0.22) / 0.16) ** 2) * 10.0
                ao = -max(0.0, (vt - 0.45) / 0.35) * 14.0
                col = _shade_rgb(top_rgb, int(hi + ao))
            else:
                bt = (py - belly_y) / max(1, y1 - belly_y)
                col = _shade_rgb(belly_rgb, int(-22 * bt))
            self.draw.line([(x0, py), (x1 - 1, py)], fill=col)

        # Crisp belly divider line
        self.draw.line([(x0, belly_y), (x1 - 1, belly_y)], fill=_shade_rgb(belly_rgb, -24), width=2)

        # Optional cheatline & accent pinstripe
        if cheatline_rgb is not None:
            cy0 = y0 + int(h * cheatline_v)
            cy1 = y0 + int(h * (cheatline_v + cheatline_h))
            self.draw.rectangle([x0 + int(w * radome_u), cy0, x1, cy1], fill=cheatline_rgb + (255,))
            if accent_rgb is not None:
                self.draw.rectangle(
                    [x0 + int(w * radome_u), cy1 + 2, x1, cy1 + 5],
                    fill=accent_rgb + (255,),
                )

        # Subtle longitudinal stringer & circumferential panel seam lines + micro rivets (alpha-composited!)
        def _fuse_seams(od: ImageDraw.ImageDraw, rw: int, rh: int) -> None:
            seam_col = (120, 130, 145, 42)
            rivet_col = (90, 100, 115, 50)
            step_x = max(16, rw // panel_cols)
            for px in range(step_x, rw, step_x):
                od.line([(px, 0), (px, rh - 1)], fill=seam_col, width=1)
                for ry in range(12, rh - 8, 18):
                    od.point((px - 2, ry), fill=rivet_col)
                    od.point((px + 2, ry), fill=rivet_col)
            for frac in (0.18, 0.34, 0.52, 0.74, 0.88):
                py = int(rh * frac)
                od.line([(0, py), (rw - 1, py)], fill=(120, 130, 145, 30), width=1)
            # Radome nose cone seam + static ports
            rx = int(rw * radome_u)
            od.line([(rx, 16), (rx, rh - 16)], fill=(96, 106, 118, 120), width=2)

        self._alpha_overlay("FUSE_SIDE", _fuse_seams)

    def paint_cabin_windows(
        self,
        u_start: float,
        u_end: float,
        count: int,
        v_center: float = 0.43,
        w_px: int = 8,
        h_px: int = 13,
        style: str = "airliner",
        skip_u_ranges: Sequence[Tuple[float, float]] = (),
        region: str = "FUSE_SIDE",
    ) -> None:
        """Paint anti-aliased cabin windows along the fuselage side strip."""
        x0, y0, x1, y1 = self.region_px(region)
        w, h = x1 - x0, y1 - y0
        cy = y0 + int(h * v_center)
        if count <= 0:
            return
        for i in range(count):
            t = i / max(1, count - 1) if count > 1 else 0.5
            u = u_start + (u_end - u_start) * t
            if any(a <= u <= b for a, b in skip_u_ranges):
                continue
            cx = x0 + int(w * u)
            hw, hh = w_px // 2, h_px // 2
            box = [cx - hw, cy - hh, cx + hw, cy + hh]
            inner = [cx - hw + 1, cy - hh + 1, cx + hw - 1, cy + hh - 1]
            hi = [cx - hw + 2, cy - hh + 2, cx + hw - 2, cy - 1]
            if style == "oval":
                self.draw.ellipse([box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1], fill=(168, 178, 192, 255))
                self.draw.ellipse(box, fill=(18, 30, 48, 255))
                self.draw.ellipse(hi, fill=(64, 100, 138, 255))
            elif style == "concorde":
                self.draw.rounded_rectangle(box, radius=2, fill=(176, 184, 196, 255))
                self.draw.rounded_rectangle(inner, radius=1, fill=(16, 26, 42, 255))
                self.draw.rectangle([inner[0] + 1, inner[1] + 1, inner[2] - 1, cy], fill=(68, 102, 138, 255))
            else:
                rad = max(2, min(hw, hh))
                self.draw.rounded_rectangle(
                    [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1],
                    radius=rad,
                    fill=(178, 186, 198, 255),
                )
                self.draw.rounded_rectangle(box, radius=max(1, rad - 1), fill=(20, 32, 52, 255))
                self.draw.rounded_rectangle(hi, radius=1, fill=(64, 98, 136, 255))

    def paint_doors(
        self,
        u_positions: Sequence[float],
        v_top: float = 0.34,
        v_bot: float = 0.62,
        w_px: int = 16,
        region: str = "FUSE_SIDE",
    ) -> None:
        """Paint passenger/service doors with metallic frame, porthole window & emergency trim."""
        def _door_draw(od: ImageDraw.ImageDraw, rw: int, rh: int) -> None:
            dy0, dy1 = int(rh * v_top), int(rh * v_bot)
            hw = w_px // 2
            for u in u_positions:
                cx = int(rw * u)
                box = [cx - hw, dy0, cx + hw, dy1]
                od.rounded_rectangle(box, radius=4, outline=(88, 98, 112, 220), width=2)
                od.rounded_rectangle(
                    [box[0] + 2, box[1] + 2, box[2] - 2, box[3] - 2],
                    radius=3,
                    outline=(210, 218, 228, 180),
                    width=1,
                )
                wy = dy0 + int((dy1 - dy0) * 0.28)
                od.rounded_rectangle([cx - 3, wy - 4, cx + 3, wy + 4], radius=2, fill=(22, 36, 56, 255))
                hy = dy0 + int((dy1 - dy0) * 0.56)
                od.rectangle([cx - 4, hy, cx + 4, hy + 3], fill=(104, 114, 126, 255))
                od.rectangle([cx - 2, dy0 + 3, cx + 2, dy0 + 5], fill=(205, 42, 42, 220))

        self._alpha_overlay(region, _door_draw)

    def paint_wing_details(
        self,
        base_rgb: RGB = (206, 212, 222),
        leading_rgb: RGB = (234, 238, 244),
        accent_rgb: Optional[RGB] = None,
    ) -> None:
        """Paint realistic wing top & bottom planform textures with slats, flaps, spoilers, AO & NO STEP."""
        for region, is_top in (("WING_TOP", True), ("WING_BOT", False)):
            x0, y0, x1, y1 = self.region_px(region)
            w, h = x1 - x0, y1 - y0
            surf = base_rgb if is_top else (base_rgb[0] - 18, base_rgb[1] - 18, base_rgb[2] - 16)
            # Base gradient with wing-root AO
            for px in range(x0, x1):
                ut = (px - x0) / max(1, w - 1)
                root_ao = -18.0 * math.exp(-ut / 0.14)
                col = _shade_rgb(surf, int(root_ao))
                self.draw.line([(px, y0), (px, y1 - 1)], fill=col)

            # Metallic leading edge slat band (top 14% of chord)
            slat_y = y0 + int(h * 0.14)
            self.draw.rectangle([x0, y0, x1, slat_y], fill=leading_rgb + (255,))
            # Trailing edge flaps & ailerons (bottom 26% of chord)
            flap_y = y0 + int(h * 0.74)
            self.draw.rectangle([x0, flap_y, x1, y1], fill=_shade_rgb(surf, -14))

            # Optional wingtip accent stripe
            if accent_rgb is not None:
                self.draw.rectangle([x1 - int(w * 0.08), y0, x1, y1], fill=accent_rgb + (255,))

            def _wing_seams(od: ImageDraw.ImageDraw, rw: int, rh: int, _is_top: bool = is_top, _surf: RGB = surf) -> None:
                sy = int(rh * 0.14)
                fy = int(rh * 0.74)
                od.line([(0, sy), (rw, sy)], fill=(96, 104, 116, 180), width=2)
                od.line([(0, fy), (rw, fy)], fill=(86, 94, 106, 200), width=2)
                for frac in (0.12, 0.25, 0.38, 0.52, 0.66, 0.78, 0.90):
                    px = int(rw * frac)
                    od.line([(px, 0), (px, rh)], fill=(104, 112, 124, 95), width=1)
                    if _is_top and 0.15 < frac < 0.75:
                        od.rectangle(
                            [px - 22, int(rh * 0.58), px - 4, fy - 4],
                            fill=_shade_rgb(_surf, -8),
                            outline=(96, 104, 118, 125),
                            width=1,
                        )
                for vfrac in (0.32, 0.54):
                    py = int(rh * vfrac)
                    od.line([(0, py), (rw, py)], fill=(110, 118, 130, 80), width=1)
                if _is_top:
                    box_y0 = int(rh * 0.36)
                    box_y1 = int(rh * 0.50)
                    for u0f, u1f in ((0.18, 0.48), (0.54, 0.74)):
                        bx0, bx1 = int(rw * u0f), int(rw * u1f)
                        od.rectangle([bx0, box_y0, bx1, box_y1], outline=(196, 56, 52, 140), width=2)

            self._alpha_overlay(region, _wing_seams)

    def paint_tail_fin(
        self,
        base_rgb: RGB = (14, 58, 128),
        accent_rgb: Optional[RGB] = (204, 34, 48),
        stripe_style: str = "swept",
        rudder_u: float = 0.72,
    ) -> None:
        x0, y0, x1, y1 = self.region_px("TAIL_FIN")
        w, h = x1 - x0, y1 - y0
        for py in range(y0, y1):
            vt = (py - y0) / max(1, h - 1)
            self.draw.line([(x0, py), (x1 - 1, py)], fill=_shade_rgb(base_rgb, int(12 * (1.0 - vt) - 10 * vt)))

        if accent_rgb is not None:
            if stripe_style == "swept":
                poly = [
                    (x0 + int(w * 0.10), y1),
                    (x0 + int(w * 0.36), y1),
                    (x0 + int(w * 0.92), y0 + int(h * 0.14)),
                    (x0 + int(w * 0.66), y0 + int(h * 0.14)),
                ]
                self.draw.polygon(poly, fill=accent_rgb + (255,))
                # Crisp white pinstripe beside accent
                self.draw.line([poly[0], poly[3]], fill=(245, 248, 252, 255), width=4)
            elif stripe_style == "chevron":
                poly = [
                    (x0, y0 + int(h * 0.55)),
                    (x0 + int(w * 0.55), y0 + int(h * 0.25)),
                    (x1, y0 + int(h * 0.55)),
                    (x1, y0 + int(h * 0.75)),
                    (x0 + int(w * 0.55), y0 + int(h * 0.45)),
                    (x0, y0 + int(h * 0.75)),
                ]
                self.draw.polygon(poly, fill=accent_rgb + (255,))

        # Brushed chrome leading edge strip
        self.draw.rectangle([x0, y0, x0 + int(w * 0.08), y1], fill=(224, 230, 238, 255))

        def _tail_seams(od: ImageDraw.ImageDraw, rw: int, rh: int) -> None:
            rx = int(rw * rudder_u)
            od.line([(rx, 0), (rx, rh)], fill=(28, 34, 44, 190), width=3)
            for frac in (0.2, 0.4, 0.6, 0.8):
                py = int(rh * frac)
                od.line([(0, py), (rw, py)], fill=(255, 255, 255, 28), width=1)

        self._alpha_overlay("TAIL_FIN", _tail_seams)

    def paint_hstab(self, base_rgb: RGB = (206, 212, 222)) -> None:
        x0, y0, x1, y1 = self.region_px("HSTAB")
        w, h = x1 - x0, y1 - y0
        self.draw.rectangle([x0, y0, x1, y1], fill=base_rgb + (255,))
        # Metallic leading edge
        self.draw.rectangle([x0, y0, x1, y0 + int(h * 0.14)], fill=(232, 238, 244, 255))
        # Elevator hinge line
        ey = y0 + int(h * 0.70)
        self.draw.rectangle([x0, ey, x1, y1], fill=_shade_rgb(base_rgb, -14))

        def _hstab_seams(od: ImageDraw.ImageDraw, rw: int, rh: int) -> None:
            ey_loc = int(rh * 0.70)
            od.line([(0, ey_loc), (rw, ey_loc)], fill=(86, 94, 108, 190), width=2)
            for frac in (0.25, 0.5, 0.75):
                px = int(rw * frac)
                od.line([(px, 0), (px, rh)], fill=(104, 112, 126, 75), width=1)

        self._alpha_overlay("HSTAB", _hstab_seams)

    def paint_nacelle(
        self,
        cowl_rgb: RGB = (242, 245, 250),
        accent_rgb: Optional[RGB] = (14, 58, 128),
        lip_u: float = 0.15,
        exhaust_u: float = 0.74,
    ) -> None:
        """u=0 front intake lip -> u=1 rear exhaust cone, v=0..1 circumference."""
        x0, y0, x1, y1 = self.region_px("NACELLE")
        w, h = x1 - x0, y1 - y0
        lip_x = x0 + int(w * lip_u)
        exh_x = x0 + int(w * exhaust_u)

        # 1. Brushed chrome intake lip
        for py in range(y0, y1):
            vt = (py - y0) / max(1, h - 1)
            sheen = int(24 * math.sin(vt * math.pi * 2.0))
            self.draw.line([(x0, py), (lip_x, py)], fill=_shade_rgb((218, 224, 232), sheen))

        # 2. Main painted fan cowl with cylindrical shading
        for py in range(y0, y1):
            vt = (py - y0) / max(1, h - 1)
            shade = int(14 * math.cos((vt - 0.25) * math.pi * 2.0))
            self.draw.line([(lip_x, py), (exh_x, py)], fill=_shade_rgb(cowl_rgb, shade))

        if accent_rgb is not None:
            band_x0 = lip_x + int((exh_x - lip_x) * 0.14)
            band_x1 = lip_x + int((exh_x - lip_x) * 0.56)
            self.draw.rectangle([band_x0, y0, band_x1, y1], fill=accent_rgb + (255,))

        # 3. Dark titanium & heat-tinted burnt exhaust nozzle
        for px in range(exh_x, x1):
            et = (px - exh_x) / max(1, x1 - exh_x)
            col = _lerp_rgb((66, 72, 82), (46, 42, 46), et)
            self.draw.line([(px, y0), (px, y1 - 1)], fill=col)

        # Cowling latch seams, hazard triangles & exhaust rib lines (alpha-composited!)
        def _nacelle_seams(od: ImageDraw.ImageDraw, rw: int, rh: int) -> None:
            lx = int(rw * lip_u)
            ex = int(rw * exhaust_u)
            od.line([(lx, 0), (lx, rh)], fill=(86, 94, 108, 190), width=2)
            rev_x = lx + int((ex - lx) * 0.72)
            od.line([(rev_x, 0), (rev_x, rh)], fill=(72, 80, 92, 165), width=2)
            for v_side in (0.25, 0.75):
                ty = int(rh * v_side)
                tx = lx + 18
                od.polygon([(tx, ty - 7), (tx + 12, ty), (tx, ty + 7)], fill=(210, 42, 42, 235))
            for py in range(0, rh, 14):
                od.line([(ex, py), (rw, py)], fill=(96, 102, 114, 90), width=1)

        self._alpha_overlay("NACELLE", _nacelle_seams)

    def paint_cockpit_interior(self) -> None:
        x0, y0, x1, y1 = self.region_px("COCKPIT_INT")
        self.draw.rectangle([x0, y0, x1, y1], fill=(34, 40, 48, 255))
        # Subtle dark fabric/panel texture + metallic trim strips
        for py in range(y0, y1, 8):
            self.draw.line([(x0, py), (x1, py)], fill=(41, 48, 58, 255), width=1)
        # Lighter gray panel accents for seats & overhead
        self.draw.rectangle([x0 + 8, y0 + 8, x0 + 120, y1 - 8], fill=(52, 60, 72, 255))
        self.draw.rectangle([x0 + 132, y0 + 8, x1 - 8, y1 - 8], fill=(24, 28, 34, 255))

    def paint_cockpit_glow(self) -> None:
        """Paint glowing modern glass-cockpit PFD/ND/EICAS avionics displays."""
        x0, y0, x1, y1 = self.region_px("COCKPIT_GLOW")
        self.draw.rectangle([x0, y0, x1, y1], fill=(12, 18, 26, 255))
        # 4 crisp avionics bezels (Captain PFD, Captain ND, Center EICAS, FO PFD)
        screens = [
            (x0 + 10, y0 + 16, x0 + 66, y1 - 16, "pfd"),
            (x0 + 74, y0 + 16, x0 + 128, y1 - 16, "nd"),
            (x0 + 136, y0 + 16, x0 + 188, y1 - 16, "eicas"),
            (x0 + 196, y0 + 16, x1 - 10, y1 - 16, "pfd"),
        ]
        for sx0, sy0, sx1, sy1, kind in screens:
            self.draw.rounded_rectangle([sx0 - 2, sy0 - 2, sx1 + 2, sy1 + 2], radius=3, fill=(38, 44, 52, 255))
            self.draw.rectangle([sx0, sy0, sx1, sy1], fill=(8, 14, 22, 255))
            mid_y = (sy0 + sy1) // 2
            mid_x = (sx0 + sx1) // 2
            if kind == "pfd":
                # Artificial horizon (cyan sky, amber-brown ground, white pitch ladder)
                self.draw.rectangle([sx0 + 6, sy0 + 8, sx1 - 6, mid_y], fill=(28, 148, 228, 255))
                self.draw.rectangle([sx0 + 6, mid_y, sx1 - 6, sy1 - 14], fill=(142, 86, 36, 255))
                self.draw.line([(sx0 + 6, mid_y), (sx1 - 6, mid_y)], fill=(255, 255, 255, 255), width=2)
                self.draw.line([(mid_x - 10, mid_y - 10), (mid_x + 10, mid_y - 10)], fill=(224, 244, 240, 255), width=1)
                # Speed & altitude green tapes
                self.draw.rectangle([sx0 + 1, sy0 + 8, sx0 + 5, sy1 - 14], fill=(32, 220, 118, 255))
                self.draw.rectangle([sx1 - 5, sy0 + 8, sx1 - 1, sy1 - 14], fill=(32, 220, 118, 255))
            elif kind == "nd":
                # Navigation compass rose + magenta flight path
                r = min(sx1 - sx0, sy1 - sy0) // 2 - 6
                self.draw.ellipse([mid_x - r, mid_y - r, mid_x + r, mid_y + r], outline=(56, 214, 248, 255), width=2)
                self.draw.line([(mid_x, sy1 - 10), (mid_x + 6, mid_y - 4), (mid_x - 4, sy0 + 10)], fill=(238, 72, 214, 255), width=2)
            else:
                # EICAS circular N1 engine gauges
                for gy in (sy0 + 22, sy0 + 56):
                    for gx in (sx0 + 14, sx1 - 14):
                        self.draw.arc([gx - 10, gy - 10, gx + 10, gy + 10], 140, 380, fill=(48, 240, 132, 255), width=2)
                        self.draw.line([(gx, gy), (gx + 7, gy - 5)], fill=(255, 220, 86, 255), width=2)

    def paint_glass(self, tint_rgb: RGB = (36, 68, 108), alpha: int = 116) -> None:
        """Paint translucent blue-tinted aviation windshield glass with specular reflection."""
        x0, y0, x1, y1 = self.region_px("GLASS")
        w, h = x1 - x0, y1 - y0
        for py in range(y0, y1):
            vt = (py - y0) / max(1, h - 1)
            # Subtle sky-to-horizon tint gradient
            col = _lerp_rgb(tint_rgb, (22, 42, 68), vt, alpha=alpha)
            self.draw.line([(x0, py), (x1 - 1, py)], fill=col)
        # Diagonal sky specular reflection streaks
        self.draw.polygon(
            [
                (x0 + int(w * 0.14), y0),
                (x0 + int(w * 0.34), y0),
                (x0 + int(w * 0.12), y1),
                (x0, y1),
            ],
            fill=(196, 226, 255, min(175, alpha + 45)),
        )
        self.draw.polygon(
            [
                (x0 + int(w * 0.52), y0),
                (x0 + int(w * 0.62), y0),
                (x0 + int(w * 0.42), y1),
                (x0 + int(w * 0.34), y1),
            ],
            fill=(176, 212, 248, min(150, alpha + 28)),
        )
        # Subtle dark ceramic frit perimeter border
        self.draw.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(16, 24, 34, 210), width=4)

    def paint_gear_metal(self) -> None:
        x0, y0, x1, y1 = self.region_px("GEAR_METAL")
        w = x1 - x0
        for px in range(x0, x1):
            ut = (px - x0) / max(1, w - 1)
            sheen = int(38 * math.sin(ut * math.pi * 2.0))
            self.draw.line([(px, y0), (px, y1 - 1)], fill=_shade_rgb((196, 202, 212), sheen))
        # Dark hydraulic collar bands
        self.draw.rectangle([x0, y0 + 28, x1, y0 + 36], fill=(64, 70, 80, 255))
        self.draw.rectangle([x0, y1 - 36, x1, y1 - 28], fill=(64, 70, 80, 255))

    def paint_tire(self) -> None:
        x0, y0, x1, y1 = self.region_px("TIRE")
        cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
        self.draw.rectangle([x0, y0, x1, y1], fill=(28, 31, 36, 255))
        # Tread grooves along outer perimeter
        for py in range(y0, y1, 8):
            self.draw.line([(x0, py), (x1, py)], fill=(42, 46, 52, 255), width=2)
        # Concentric rubber sidewall + metallic wheel rim + lug bolts at center
        self.draw.ellipse([cx - 48, cy - 48, cx + 48, cy + 48], fill=(32, 35, 42, 255), outline=(48, 52, 60, 255), width=3)
        self.draw.ellipse([cx - 26, cy - 26, cx + 26, cy + 26], fill=(176, 182, 192, 255), outline=(120, 128, 138, 255), width=3)
        self.draw.ellipse([cx - 12, cy - 12, cx + 12, cy + 12], fill=(82, 88, 98, 255))
        for i in range(6):
            ang = i * math.pi / 3.0
            bx = int(cx + math.cos(ang) * 18)
            by = int(cy + math.sin(ang) * 18)
            self.draw.ellipse([bx - 2, by - 2, bx + 2, by + 2], fill=(54, 60, 68, 255))

    def paint_fan_blade(self) -> None:
        x0, y0, x1, y1 = self.region_px("FAN_BLADE")
        cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
        self.draw.rectangle([x0, y0, x1, y1], fill=(26, 30, 36, 255))
        # Titanium swept fan blade sheen stripes
        for px in range(x0, x1):
            ut = (px - x0) / max(1, x1 - x0)
            col = _lerp_rgb((54, 60, 70), (138, 148, 162), 0.5 + 0.5 * math.sin(ut * math.pi * 3.0))
            self.draw.line([(px, y0), (px, y1 - 1)], fill=col)
        # White spinner spiral emblem in center
        self.draw.ellipse([cx - 20, cy - 20, cx + 20, cy + 20], fill=(22, 24, 28, 255))
        pts = []
        for i in range(28):
            t = i / 27.0
            ang = t * math.pi * 2.4
            r = 2.0 + 15.0 * t
            pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
        self.draw.line(pts, fill=(244, 247, 252, 255), width=3)

    def paint_lights(self) -> None:
        specs = [
            ("LIGHT_RED", (235, 32, 32), (255, 168, 168)),
            ("LIGHT_GREEN", (28, 232, 92), (176, 255, 204)),
            ("LIGHT_WHITE", (238, 244, 255), (255, 255, 255)),
            ("LIGHT_AMBER", (255, 198, 72), (255, 246, 208)),
        ]
        for reg, outer, core in specs:
            x0, y0, x1, y1 = self.region_px(reg)
            self.draw.rectangle([x0, y0, x1, y1], fill=outer + (255,))
            self.draw.ellipse([x0 + 10, y0 + 10, x1 - 10, y1 - 10], fill=core + (255,))

    def paint_livery_dye(self) -> None:
        """Pure bright white swatch with ultra-subtle metallic sheen for Immersive Aircraft renderDyed()."""
        x0, y0, x1, y1 = self.region_px("LIVERY_DYE")
        for py in range(y0, y1):
            vt = (py - y0) / max(1, y1 - y0)
            v = int(244 + 11 * math.sin(vt * math.pi))
            self.draw.line([(x0, py), (x1 - 1, py)], fill=(v, v, min(255, v + 2), 255))

    def paint_afterburner(self) -> None:
        """Concorde Mach-2 shock-diamond plasma gradient (v=0 nozzle -> v=1 flame tip)."""
        x0, y0, x1, y1 = self.region_px("AFTERBURNER")
        h = y1 - y0
        for py in range(y0, y1):
            t = (py - y0) / max(1, h - 1)
            diamond = 0.5 + 0.5 * math.sin(t * math.pi * 6.0)
            r = int(min(255, 255 * (1.0 - 0.12 * t)))
            g = int(min(255, 205 * (1.0 - 0.52 * t) + 50 * diamond))
            b = int(min(255, 118 + 137 * (1.0 - t) * diamond))
            a = int(max(95, 235 * (1.0 - 0.55 * t)))
            self.draw.line([(x0, py), (x1 - 1, py)], fill=(r, g, b, a))

    def paint_extra_detail(self, belly_rgb: RGB = (176, 184, 196), primary_rgb: RGB = (14, 58, 128)) -> None:
        x0, y0, x1, y1 = self.region_px("EXTRA_DETAIL")
        self.draw.rectangle([x0, y0, x1, y1], fill=belly_rgb + (255,))
        # Subtle panel seams for belly fairing / flap canoes / custom trim
        for px in range(x0, x1, 32):
            self.draw.line([(px, y0), (px, y1)], fill=_shade_rgb(belly_rgb, -14), width=1)
        # Right quarter: dark charcoal mask / intake trim swatch
        self.draw.rectangle([x1 - 128, y0, x1, y1], fill=(22, 26, 32, 255))

    def to_png_bytes(self) -> bytes:
        self.flatten_opaque_regions()
        buf = io.BytesIO()
        self.img.save(buf, format="PNG", optimize=False)
        return buf.getvalue()

    def save(self, path: Path) -> bytes:
        path.parent.mkdir(parents=True, exist_ok=True)
        raw = self.to_png_bytes()
        path.write_bytes(raw)
        return raw


# ---------------------------------------------------------------------------
# Strict 4-Vertex Quad MeshBuilder & ModelBuilder
# ---------------------------------------------------------------------------

class MeshBuilder:
    """Builds a single Blockbench 'mesh' element with guaranteed 4-vertex non-degenerate quads."""

    def __init__(self, model_key: str, name: str):
        self.model_key = model_key
        self.name = name
        self.vertices: Dict[str, List[float]] = {}
        self.faces: Dict[str, dict] = {}
        self._v_idx = 0
        self._f_idx = 0
        self._v_cache: Dict[Tuple[int, int, int], str] = {}

    def _add_vertex(self, p: Vec3) -> str:
        bx, by, bz = p[0] * BB_SCALE, p[1] * BB_SCALE, p[2] * BB_SCALE
        key = (round(bx * 100), round(by * 100), round(bz * 100))
        vid = self._v_cache.get(key)
        if vid is None:
            vid = f"v{self._v_idx}"
            self._v_idx += 1
            self.vertices[vid] = [round(bx, 3), round(by, 3), round(bz, 3)]
            self._v_cache[key] = vid
        return vid

    def add_quad(
        self,
        p0: Vec3,
        p1: Vec3,
        p2: Vec3,
        p3: Vec3,
        uv: Union[UVRect, Sequence[UVPoint]],
        outward_hint: Optional[Vec3] = None,
        double_sided: bool = False,
    ) -> None:
        # Reject degenerate zero-area quads
        n1 = _v_cross(_v_sub(p1, p0), _v_sub(p2, p0))
        n2 = _v_cross(_v_sub(p2, p0), _v_sub(p3, p0))
        n = _v_add(n1, n2)
        if _v_len(n) < 1e-7:
            return

        if len(uv) == 4 and isinstance(uv[0], (int, float)):
            u0, v0, u1, v1 = uv  # type: ignore[misc]
            uvs: List[UVPoint] = [
                (clamp_uv(u0), clamp_uv(v0)),
                (clamp_uv(u1), clamp_uv(v0)),
                (clamp_uv(u1), clamp_uv(v1)),
                (clamp_uv(u0), clamp_uv(v1)),
            ]
        else:
            uvs = [(clamp_uv(pt[0]), clamp_uv(pt[1])) for pt in uv]  # type: ignore[index]

        pts = [p0, p1, p2, p3]
        if outward_hint is not None and _v_dot(n, outward_hint) < 0.0:
            pts = [pts[0], pts[3], pts[2], pts[1]]
            uvs = [uvs[0], uvs[3], uvs[2], uvs[1]]

        self._emit_quad(pts, uvs)
        if double_sided:
            self._emit_quad(
                [pts[0], pts[3], pts[2], pts[1]],
                [uvs[0], uvs[3], uvs[2], uvs[1]],
            )

    def _emit_quad(self, pts: Sequence[Vec3], uvs: Sequence[UVPoint]) -> None:
        vids = [self._add_vertex(p) for p in pts]
        if len(set(vids)) < 4:
            # Ensure 4 distinct vertex keys so Blockbench face UV map never drops a corner
            vids = []
            for p in pts:
                vid = f"v{self._v_idx}"
                self._v_idx += 1
                self.vertices[vid] = [
                    round(p[0] * BB_SCALE, 3),
                    round(p[1] * BB_SCALE, 3),
                    round(p[2] * BB_SCALE, 3),
                ]
                vids.append(vid)
        fid = f"f{self._f_idx}"
        self._f_idx += 1
        self.faces[fid] = {
            "uv": {vids[i]: [round(uvs[i][0], 4), round(uvs[i][1], 4)] for i in range(4)},
            "vertices": vids,
            "texture": 0,
        }

    def add_box(
        self,
        x0: float,
        y0: float,
        z0: float,
        x1: float,
        y1: float,
        z1: float,
        uv: UVRect,
    ) -> None:
        xa, xb = min(x0, x1), max(x0, x1)
        ya, yb = min(y0, y1), max(y0, y1)
        za, zb = min(z0, z1), max(z0, z1)
        self.add_quad((xa, yb, za), (xa, yb, zb), (xb, yb, zb), (xb, yb, za), uv, (0, 1, 0))
        self.add_quad((xa, ya, zb), (xa, ya, za), (xb, ya, za), (xb, ya, zb), uv, (0, -1, 0))
        self.add_quad((xa, ya, zb), (xb, ya, zb), (xb, yb, zb), (xa, yb, zb), uv, (0, 0, 1))
        self.add_quad((xb, ya, za), (xa, ya, za), (xa, yb, za), (xb, yb, za), uv, (0, 0, -1))
        self.add_quad((xb, ya, zb), (xb, ya, za), (xb, yb, za), (xb, yb, zb), uv, (1, 0, 0))
        self.add_quad((xa, ya, za), (xa, ya, zb), (xa, yb, zb), (xa, yb, za), uv, (-1, 0, 0))

    def add_loft(
        self,
        rings: List[List[Vec3]],
        uv_func: Callable[[int, int, int, int], Optional[Union[UVRect, Sequence[UVPoint]]]],
        closed_ring: bool = True,
        cap_start: Optional[UVRect] = None,
        cap_end: Optional[UVRect] = None,
        invert_normals: bool = False,
    ) -> None:
        n_rings = len(rings)
        if n_rings < 2:
            return
        n_seg = len(rings[0])
        for ri in range(n_rings - 1):
            r0 = rings[ri]
            r1 = rings[ri + 1]
            c0 = (
                sum(p[0] for p in r0) / n_seg,
                sum(p[1] for p in r0) / n_seg,
                sum(p[2] for p in r0) / n_seg,
            )
            c1 = (
                sum(p[0] for p in r1) / n_seg,
                sum(p[1] for p in r1) / n_seg,
                sum(p[2] for p in r1) / n_seg,
            )
            c_mid = ((c0[0] + c1[0]) * 0.5, (c0[1] + c1[1]) * 0.5, (c0[2] + c1[2]) * 0.5)
            limit = n_seg if closed_ring else n_seg - 1
            for si in range(limit):
                sj = (si + 1) % n_seg
                p00, p01 = r0[si], r0[sj]
                p11, p10 = r1[sj], r1[si]
                f_mid = (
                    (p00[0] + p01[0] + p11[0] + p10[0]) * 0.25,
                    (p00[1] + p01[1] + p11[1] + p10[1]) * 0.25,
                    (p00[2] + p01[2] + p11[2] + p10[2]) * 0.25,
                )
                hint = _v_sub(f_mid, c_mid)
                if invert_normals:
                    hint = (-hint[0], -hint[1], -hint[2])
                uv = uv_func(ri, si, n_rings - 1, n_seg)
                if uv is not None:
                    self.add_quad(p00, p01, p11, p10, uv, outward_hint=hint)

        if cap_start is not None:
            self._cap_ring(rings[0], rings[1], cap_start)
        if cap_end is not None:
            self._cap_ring(rings[-1], rings[-2], cap_end)

    def _cap_ring(self, ring: List[Vec3], neighbor: List[Vec3], uv: UVRect) -> None:
        n = len(ring)
        cx = sum(p[0] for p in ring) / n
        cy = sum(p[1] for p in ring) / n
        cz = sum(p[2] for p in ring) / n
        nx = sum(p[0] for p in neighbor) / n
        ny = sum(p[1] for p in neighbor) / n
        nz = sum(p[2] for p in neighbor) / n
        center = (cx, cy, cz)
        hint = (cx - nx, cy - ny, cz - nz)
        if _v_len(hint) < 1e-7:
            hint = (0.0, 0.0, 1.0)
        for i in range(0, n, 2):
            p0 = ring[i]
            p1 = ring[(i + 1) % n]
            p2 = ring[(i + 2) % n]
            self.add_quad(center, p0, p1, p2, uv, outward_hint=hint)

    def add_tube(
        self,
        p0: Vec3,
        p1: Vec3,
        r0: float,
        r1: float,
        uv: UVRect,
        segments: int = 10,
        cap0: Optional[UVRect] = None,
        cap1: Optional[UVRect] = None,
    ) -> None:
        """Build a smooth cylindrical/tapered strut between any two 3D points."""
        axis = _v_sub(p1, p0)
        if _v_len(axis) < 1e-6:
            return
        z_dir = _v_norm(axis)
        up = (0.0, 1.0, 0.0) if abs(z_dir[1]) < 0.92 else (1.0, 0.0, 0.0)
        x_dir = _v_norm(_v_cross(up, z_dir))
        y_dir = _v_cross(z_dir, x_dir)
        rings = []
        for center, rad in ((p0, r0), (p1, r1)):
            ring = []
            for i in range(segments):
                ang = (2.0 * math.pi * i) / segments
                ca, sa = math.cos(ang) * rad, math.sin(ang) * rad
                ring.append((
                    center[0] + x_dir[0] * ca + y_dir[0] * sa,
                    center[1] + x_dir[1] * ca + y_dir[1] * sa,
                    center[2] + x_dir[2] * ca + y_dir[2] * sa,
                ))
            rings.append(ring)
        self.add_loft(rings, lambda *_: uv, closed_ring=True, cap_start=cap0, cap_end=cap1)

    def to_element(self) -> dict:
        return {
            "name": self.name,
            "color": 0,
            "origin": [0, 0, 0],
            "rotation": [0, 0, 0],
            "export": True,
            "visibility": True,
            "locked": False,
            "render_order": "default",
            "allow_mirror_modeling": True,
            "vertices": self.vertices,
            "faces": self.faces,
            "type": "mesh",
            "uuid": det_uuid(f"{self.model_key}:mesh:{self.name}"),
        }


class ModelBuilder:
    """Assembles named animated bones and quad meshes into an Immersive Aircraft .bbmodel."""

    def __init__(self, aircraft_id: str):
        self.aircraft_id = aircraft_id
        self._bone_order: List[str] = []
        self._bones: Dict[str, Tuple[Vec3, List[MeshBuilder]]] = {}

    def add_bone(self, name: str, origin_m: Vec3 = (0.0, 0.0, 0.0)) -> MeshBuilder:
        """Create (or retrieve) a named bone at `origin_m` (meters) and return its primary MeshBuilder."""
        if name in self._bones:
            return self._bones[name][1][0]
        mesh = MeshBuilder(self.aircraft_id, f"{name}_mesh")
        self._bone_order.append(name)
        self._bones[name] = (origin_m, [mesh])
        return mesh

    def get_bone(self, name: str) -> MeshBuilder:
        return self.add_bone(name, (0.0, 0.0, 0.0))

    def add_child_mesh(self, bone_name: str, mesh_name: str, origin_m: Vec3 = (0.0, 0.0, 0.0)) -> MeshBuilder:
        if bone_name not in self._bones:
            self.add_bone(bone_name, origin_m)
        mesh = MeshBuilder(self.aircraft_id, mesh_name)
        self._bones[bone_name][1].append(mesh)
        return mesh

    def total_quads(self) -> int:
        return sum(len(m.faces) for _, meshes in self._bones.values() for m in meshes)

    def build_bbmodel(self, tex_png: bytes) -> dict:
        elements: List[dict] = []
        outliner: List[dict] = []
        for bone_name in self._bone_order:
            pivot, meshes = self._bones[bone_name]
            child_uuids = []
            for m in meshes:
                if not m.faces:
                    continue
                el = m.to_element()
                elements.append(el)
                child_uuids.append(el["uuid"])
            if not child_uuids:
                continue
            outliner.append({
                "name": bone_name,
                "origin": [
                    round(pivot[0] * BB_SCALE, 3),
                    round(pivot[1] * BB_SCALE, 3),
                    round(pivot[2] * BB_SCALE, 3),
                ],
                "rotation": [0, 0, 0],
                "color": 0,
                "uuid": det_uuid(f"{self.aircraft_id}:bone:{bone_name}"),
                "export": True,
                "mirror_uv": False,
                "isOpen": True,
                "locked": False,
                "visibility": True,
                "autouv": 0,
                "children": child_uuids,
            })

        tex_b64 = base64.b64encode(tex_png).decode("ascii")
        return {
            "meta": {
                "format_version": "4.10",
                "model_format": "free",
                "box_uv": False,
            },
            "name": self.aircraft_id,
            "model_identifier": "",
            "visible_box": [4, 4, 0],
            "variable_placeholders": "",
            "variable_placeholder_buttons": [],
            "timeline_setups": [],
            "unhandled_root_fields": {},
            "resolution": {"width": 16, "height": 16},
            "elements": elements,
            "outliner": outliner,
            "textures": [
                {
                    "path": f"{self.aircraft_id}.png",
                    "name": f"{self.aircraft_id}.png",
                    "folder": "entity",
                    "namespace": MOD_ID,
                    "id": "0",
                    "width": TEX_SIZE,
                    "height": TEX_SIZE,
                    "uv_width": 16,
                    "uv_height": 16,
                    "particle": False,
                    "use_as_default": True,
                    "layers_enabled": False,
                    "sync_to_project": "",
                    "render_mode": "default",
                    "render_sides": "auto",
                    "frame_time": 1,
                    "frame_order_type": "loop",
                    "frame_order": "",
                    "frame_interpolate": False,
                    "visible": True,
                    "internal": True,
                    "saved": True,
                    "uuid": det_uuid(f"{self.aircraft_id}:texture0"),
                    "relative_path": f"../textures/entity/{self.aircraft_id}.png",
                    "source": f"data:image/png;base64,{tex_b64}",
                }
            ],
        }

    def save(self, atlas: TextureAtlas) -> Tuple[Path, Path, int]:
        obj_dir = ASSETS / "objects"
        tex_dir = ASSETS / "textures" / "entity"
        obj_dir.mkdir(parents=True, exist_ok=True)
        tex_dir.mkdir(parents=True, exist_ok=True)

        tex_path = tex_dir / f"{self.aircraft_id}.png"
        tex_png = atlas.save(tex_path)
        bb_dict = self.build_bbmodel(tex_png)
        bb_path = obj_dir / f"{self.aircraft_id}.bbmodel"
        bb_path.write_text(json.dumps(bb_dict, separators=(",", ":")), encoding="utf-8")
        quads = sum(len(el["faces"]) for el in bb_dict["elements"])
        return bb_path, tex_path, quads


# ---------------------------------------------------------------------------
# High-Craft Sculpted 3D Geometry Primitives
# ---------------------------------------------------------------------------

ProfileFn = Callable[[float], Tuple[float, float, float, float, float, float]]
CutoutFn = Callable[[float, float], bool]


def eval_fuselage_point(profile_fn: ProfileFn, z: float, theta: float, offset: float = 0.0) -> Vec3:
    """Evaluate a point on the superellipse fuselage surface at (z, theta) with optional radial offset."""
    yc, rx, ry_top, ry_bot, top_exp, bot_exp = profile_fn(z)
    c, s = math.cos(theta), math.sin(theta)
    ry = ry_top if s >= 0.0 else ry_bot
    exp = max(1.0, top_exp if s >= 0.0 else bot_exp)
    p = 2.0 / exp
    x = _sign_pow(c, p) * max(0.0, rx + offset)
    y = yc + _sign_pow(s, p) * max(0.0, ry + offset)
    return (x, y, z)


def loft_fuselage(
    mesh: MeshBuilder,
    z_stations: Sequence[float],
    profile_fn: ProfileFn,
    atlas: TextureAtlas,
    n_seg: int = 32,
    cutout_fn: Optional[CutoutFn] = None,
    region: str = "FUSE_SIDE",
    cap_nose: bool = True,
    cap_tail: bool = True,
    z_uv_range: Optional[Tuple[float, float]] = None,
) -> None:
    """
    Loft a high-resolution superellipse fuselage with orthographic side UV mapping
    and optional cockpit windshield cutout (`cutout_fn(z_mid, theta_mid) -> bool`).
    theta = 0 (+X port), pi/2 (+Y top), pi/-pi (-X starboard), -pi/2 (-Y belly).
    """
    zs = sorted(z_stations, reverse=True)
    z_max = z_uv_range[0] if z_uv_range else zs[0]
    z_min = z_uv_range[1] if z_uv_range else zs[-1]
    z_span = max(1e-4, z_max - z_min)

    thetas = [(2.0 * math.pi * i) / n_seg for i in range(n_seg)]
    rings: List[List[Vec3]] = [
        [eval_fuselage_point(profile_fn, z, th) for th in thetas]
        for z in zs
    ]

    for ri in range(len(zs) - 1):
        z0, z1 = zs[ri], zs[ri + 1]
        z_mid = 0.5 * (z0 + z1)
        su0 = (z_max - z0) / z_span
        su1 = (z_max - z1) / z_span
        r0, r1 = rings[ri], rings[ri + 1]
        c_mid = (
            0.0,
            0.5 * (profile_fn(z0)[0] + profile_fn(z1)[0]),
            z_mid,
        )
        for si in range(n_seg):
            sj = (si + 1) % n_seg
            th0 = thetas[si]
            th1 = thetas[sj]
            th_mid = (2.0 * math.pi * (si + 0.5)) / n_seg
            # Normalize th_mid to [-pi, pi]
            if th_mid > math.pi:
                th_mid -= 2.0 * math.pi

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
            sv0 = 0.5 - 0.5 * math.sin(th0)
            sv1 = 0.5 - 0.5 * math.sin(th1)
            uvs = [
                atlas.uv_point(region, su0, sv0),
                atlas.uv_point(region, su0, sv1),
                atlas.uv_point(region, su1, sv1),
                atlas.uv_point(region, su1, sv0),
            ]
            mesh.add_quad(p00, p01, p11, p10, uvs, outward_hint=hint)

    if cap_nose:
        mesh._cap_ring(rings[0], rings[1], atlas.sub_uv(region, 0.0, 0.42, 0.03, 0.58))
    if cap_tail:
        mesh._cap_ring(rings[-1], rings[-2], atlas.sub_uv(region, 0.96, 0.42, 1.0, 0.58))


def add_livery_cheatline(
    livery_mesh: MeshBuilder,
    z_stations: Sequence[float],
    profile_fn: ProfileFn,
    atlas: TextureAtlas,
    theta_top: float = -0.10,
    theta_bot: float = -0.26,
    offset: float = 0.018,
    region: str = "LIVERY_DYE",
) -> None:
    """Emit a sleek flush dyeable cheatline ribbon along both sides of the fuselage on the `livery` bone."""
    zs = sorted(z_stations, reverse=True)
    uv = atlas.uv_box(region)
    for side in (1.0, -1.0):
        prev_pair = None
        for z in zs:
            _, rx, _, _, _, _ = profile_fn(z)
            if rx < 0.35:
                prev_pair = None
                continue
            th_t = theta_top if side > 0 else math.pi - theta_top
            th_b = theta_bot if side > 0 else math.pi - theta_bot
            pt = eval_fuselage_point(profile_fn, z, th_t, offset=offset)
            pb = eval_fuselage_point(profile_fn, z, th_b, offset=offset)
            if prev_pair is not None:
                livery_mesh.add_quad(
                    prev_pair[0], pt, pb, prev_pair[1], uv, outward_hint=(side, -0.15, 0.0)
                )
            prev_pair = (pt, pb)


def build_cockpit_interior(
    model: ModelBuilder,
    atlas: TextureAtlas,
    z_front: float,
    z_back: float,
    y_floor: float,
    half_width: float,
    headroom: float = 1.55,
    seats: int = 2,
    yoke_style: str = "yoke",
    body_bone: str = "fuselage",
    glow_bone: str = "cockpit_glow",
) -> None:
    """
    Build a detailed 3D flight deck visible through the translucent cockpit windshield:
    floor, dark side walls, aft bulkhead, glare shield, angled glowing PFD/ND instrument panel,
    center throttle pedestal, captain & FO seats, and yokes/sidesticks.
    """
    body = model.get_bone(body_bone)
    glow = model.get_bone(glow_bone)
    uv_int = atlas.uv_box("COCKPIT_INT")
    uv_dark = atlas.sub_uv("COCKPIT_INT", 0.55, 0.1, 0.95, 0.9)
    uv_seat = atlas.sub_uv("COCKPIT_INT", 0.06, 0.1, 0.45, 0.9)
    uv_glow = atlas.uv_box("COCKPIT_GLOW")

    hw = max(0.55, half_width)
    # 1. Floor, aft bulkhead, ceiling cap, and inner sidewalls
    body.add_box(-hw, y_floor - 0.08, z_back, hw, y_floor, z_front, uv_dark)
    body.add_box(-hw, y_floor, z_back - 0.12, hw, y_floor + headroom, z_back, uv_int)
    body.add_box(-hw, y_floor, z_back, -hw + 0.08, y_floor + headroom * 0.65, z_front - 0.25, uv_dark)
    body.add_box(hw - 0.08, y_floor, z_back, hw, y_floor + headroom * 0.65, z_front - 0.25, uv_dark)

    # 2. Glare shield & angled main instrument panel
    z_panel = z_front - 0.35
    y_dash = y_floor + headroom * 0.56
    body.add_box(-hw * 0.88, y_floor, z_panel, hw * 0.88, y_dash, z_front, uv_dark)
    body.add_box(-hw * 0.92, y_dash, z_panel - 0.18, hw * 0.92, y_dash + 0.09, z_front, uv_dark)

    # Emissive glass-cockpit PFD / ND / EICAS display panel facing aft (-Z) and slightly up (+Y)
    glow.add_quad(
        (-hw * 0.78, y_dash - 0.34, z_panel - 0.02),
        (hw * 0.78, y_dash - 0.34, z_panel - 0.02),
        (hw * 0.78, y_dash - 0.03, z_panel - 0.12),
        (-hw * 0.78, y_dash - 0.03, z_panel - 0.12),
        uv_glow,
        outward_hint=(0.0, 0.25, -1.0),
    )

    # 3. Center throttle pedestal & twin/quad thrust levers
    ped_w = min(0.24, hw * 0.22)
    z_ped0 = z_back + (z_front - z_back) * 0.28
    body.add_box(-ped_w, y_floor, z_ped0, ped_w, y_floor + headroom * 0.40, z_panel, uv_dark)
    for lx in (-ped_w * 0.45, ped_w * 0.45):
        body.add_tube(
            (lx, y_floor + headroom * 0.40, z_panel - 0.22),
            (lx, y_floor + headroom * 0.54, z_panel - 0.14),
            0.022,
            0.022,
            atlas.uv_box("GEAR_METAL"),
            segments=6,
        )

    # 4. Pilot seats (Captain + FO) + yokes/sidesticks
    seat_z = z_back + (z_front - z_back) * 0.38
    seat_xs = [hw * 0.48, -hw * 0.48] if seats >= 2 else [0.0]
    sw = min(0.32, hw * 0.30)
    for sx in seat_xs:
        # Cushion, backrest, headrest
        body.add_box(sx - sw, y_floor + 0.28, seat_z - 0.28, sx + sw, y_floor + 0.42, seat_z + 0.28, uv_seat)
        body.add_box(sx - sw, y_floor + 0.38, seat_z - 0.32, sx + sw, y_floor + 1.05, seat_z - 0.16, uv_seat)
        body.add_box(sx - sw * 0.65, y_floor + 1.05, seat_z - 0.30, sx + sw * 0.65, y_floor + 1.24, seat_z - 0.16, uv_seat)
        # Control column or sidestick
        if yoke_style == "sidestick":
            stick_x = sx + (sw + 0.10 if sx >= 0 else -(sw + 0.10))
            body.add_tube(
                (stick_x, y_floor + 0.42, seat_z + 0.24),
                (stick_x, y_floor + 0.68, seat_z + 0.30),
                0.024,
                0.020,
                uv_dark,
                segments=6,
            )
        else:
            col_z = seat_z + 0.42
            body.add_tube((sx, y_floor, col_z), (sx, y_floor + 0.68, col_z), 0.032, 0.028, uv_dark, segments=6)
            body.add_box(sx - 0.20, y_floor + 0.66, col_z - 0.04, sx + 0.20, y_floor + 0.72, col_z + 0.04, uv_dark)
            body.add_box(sx - 0.20, y_floor + 0.68, col_z - 0.04, sx - 0.14, y_floor + 0.84, col_z + 0.04, uv_dark)
            body.add_box(sx + 0.14, y_floor + 0.68, col_z - 0.04, sx + 0.20, y_floor + 0.84, col_z + 0.04, uv_dark)


def build_windshield(
    model: ModelBuilder,
    atlas: TextureAtlas,
    z_front: float,
    z_back: float,
    profile_fn: ProfileFn,
    theta_bot: float = 0.18,
    theta_top: float = 0.82,
    panes: int = 6,
    frame_width: float = 0.055,
    glass_bone: str = "glass",
    frame_bone: str = "fuselage",
    glass_offset: float = 0.008,
    frame_offset: float = 0.018,
    z_steps: int = 4,
    theta_steps_per_pane: int = 2,
    frame_uv: Optional[UVRect] = None,
) -> None:
    """
    Build a flush curved multi-pane cockpit windshield matching the fuselage contour:
      - Translucent curved glass panes in `glass_bone` (mapped to `GLASS` region)
      - Opaque 3D structural frame mullions (brow, sill, center & pane posts) in `frame_bone`
    Windshield spans from port wraparound (`theta = theta_bot`) over the front crown (`theta = pi/2`)
    to starboard wraparound (`theta = pi - theta_bot`), tilted smoothly along `[z_front, z_back]`.
    """
    glass = model.get_bone(glass_bone)
    frame = model.get_bone(frame_bone)
    f_uv = frame_uv if frame_uv is not None else atlas.sub_uv("COCKPIT_INT", 0.58, 0.15, 0.92, 0.85)

    # Angular span across the upper front hemisphere: [theta_bot .. pi - theta_bot]
    th_start = theta_bot
    th_end = math.pi - theta_bot
    total_th_steps = max(2, panes * theta_steps_per_pane)

    def ws_point(u_z: float, u_th: float, off: float) -> Vec3:
        # u_z: 0 = bottom sill (more forward), 1 = top brow (more aft)
        # u_th: 0 = port side, 0.5 = nose center, 1 = starboard side
        th = th_start + (th_end - th_start) * u_th
        # Wraparound side panes sweep slightly aft compared to center windshield
        center_dist = abs(u_th - 0.5) * 2.0  # 0 at center, 1 at side
        z_local_front = z_front - (z_front - z_back) * 0.45 * (center_dist ** 1.6)
        z_local_back = z_back - (z_front - z_back) * 0.25 * (center_dist ** 1.4)
        z = z_local_front + (z_local_back - z_local_front) * u_z
        # Map elevation smoothly across the windshield height
        th_center = math.pi * 0.5
        # Scale polar elevation: at u_z=0 use lower contour, at u_z=1 approach top crown
        th_adj = th_center + (th - th_center) * (1.0 - 0.42 * u_z)
        p = eval_fuselage_point(profile_fn, z, th_adj, offset=off)
        return p

    # 1. Translucent curved glass surface
    for iz in range(z_steps):
        uz0, uz1 = iz / z_steps, (iz + 1) / z_steps
        for it in range(total_th_steps):
            ut0, ut1 = it / total_th_steps, (it + 1) / total_th_steps
            p00 = ws_point(uz0, ut0, glass_offset)
            p10 = ws_point(uz0, ut1, glass_offset)
            p11 = ws_point(uz1, ut1, glass_offset)
            p01 = ws_point(uz1, ut0, glass_offset)
            # Outward normal points generally forward (+Z) and upward (+Y) and outward (+X/-X)
            mid_u = 0.5 * (ut0 + ut1)
            th_m = th_start + (th_end - th_start) * mid_u
            hint = (math.cos(th_m), 0.55, 0.75)
            uvs = [
                atlas.uv_point("GLASS", ut0, 1.0 - uz0),
                atlas.uv_point("GLASS", ut1, 1.0 - uz0),
                atlas.uv_point("GLASS", ut1, 1.0 - uz1),
                atlas.uv_point("GLASS", ut0, 1.0 - uz1),
            ]
            glass.add_quad(p00, p10, p11, p01, uvs, outward_hint=hint, double_sided=True)

    # 2. 3D structural frame mullions (top brow, bottom sill, and vertical pane posts)
    r_bar = frame_width * 0.5
    for uz_bar in (0.0, 1.0):
        for it in range(total_th_steps):
            a = ws_point(uz_bar, it / total_th_steps, frame_offset)
            b = ws_point(uz_bar, (it + 1) / total_th_steps, frame_offset)
            frame.add_tube(a, b, r_bar, r_bar, f_uv, segments=6)

    for pi in range(panes + 1):
        ut_post = pi / panes
        for iz in range(z_steps):
            a = ws_point(iz / z_steps, ut_post, frame_offset)
            b = ws_point((iz + 1) / z_steps, ut_post, frame_offset)
            frame.add_tube(a, b, r_bar * 0.85, r_bar * 0.85, f_uv, segments=6)


def _supercritical_airfoil_coords(n_pts: int = 16, camber: float = 0.022) -> List[Tuple[float, float]]:
    """
    Return `n_pts` normalized (chord_frac in [0..1], y_half_thick_frac) around a closed
    cambered supercritical airfoil loop starting at leading edge (0,0) -> upper -> trailing edge (1,0) -> lower.
    """
    half = n_pts // 2
    upper = []
    lower = []
    for i in range(half + 1):
        # Cosine spacing concentrates points at blunt leading edge & crisp trailing edge
        beta = (math.pi * i) / half
        xc = 0.5 * (1.0 - math.cos(beta))
        # NACA-inspired supercritical thickness distribution (max ~1.0 at xc ~ 0.34)
        yt = 1.98 * (
            0.2969 * math.sqrt(max(0.0, xc))
            - 0.1260 * xc
            - 0.3516 * xc * xc
            + 0.2843 * xc * xc * xc
            - 0.1015 * xc * xc * xc * xc
        )
        # Subtle supercritical camber with slight aft reflex cusp
        yc = camber * (4.0 * xc * (1.0 - xc)) + 0.012 * math.sin(math.pi * xc * 2.0) * xc
        upper.append((xc, yc + yt))
        lower.append((xc, yc - yt * 0.88))

    # Build loop: LE -> upper -> TE -> lower (excluding duplicate LE & TE)
    loop = list(upper) + list(reversed(lower[1:-1]))
    return loop


def loft_airfoil_wing(
    mesh: MeshBuilder,
    stations: Sequence[Sequence[float]],
    atlas: TextureAtlas,
    mirror_x: bool = True,
    airfoil_pts: int = 16,
    top_region: str = "WING_TOP",
    bot_region: str = "WING_BOT",
    cap_tip: bool = True,
    winglet_stations: Optional[Sequence[Sequence[float]]] = None,
) -> None:
    """
    Loft a cambered supercritical airfoil wing (and optional blended curved winglet/sharklet).
    Each station is `(x, y, z_lead, z_trail, half_thick)` or `(x, y, z_lead, z_trail, half_thick, camber, twist_deg)`.
    `x` is positive (port side). When `mirror_x=True`, builds both port (+X) and starboard (-X).
    """
    n_pts = max(8, airfoil_pts if airfoil_pts % 2 == 0 else airfoil_pts + 1)
    half = n_pts // 2

    all_stations = list(stations) + (list(winglet_stations) if winglet_stations else [])
    x_root = all_stations[0][0]
    span_total = max(1e-4, sum(
        math.hypot(all_stations[i + 1][0] - all_stations[i][0], all_stations[i + 1][1] - all_stations[i][1])
        for i in range(len(all_stations) - 1)
    ))
    cum_s = [0.0]
    for i in range(len(all_stations) - 1):
        cum_s.append(cum_s[-1] + math.hypot(
            all_stations[i + 1][0] - all_stations[i][0],
            all_stations[i + 1][1] - all_stations[i][1],
        ))
    su_vals = [s / span_total for s in cum_s]

    sides = (1.0, -1.0) if mirror_x else (1.0,)
    for side in sides:
        rings: List[List[Vec3]] = []
        sv_table: List[List[float]] = []
        for idx, st in enumerate(all_stations):
            x = st[0] * side
            y = st[1]
            zl, zt, ht = st[2], st[3], st[4]
            camber = st[5] if len(st) > 5 else 0.022
            twist_rad = math.radians(st[6] if len(st) > 6 else 0.0)
            chord = max(0.05, zl - zt)

            # Determine local spanwise normal direction so winglets tilt their thickness horizontally!
            if idx == 0:
                dx = (all_stations[1][0] - all_stations[0][0]) * side
                dy = all_stations[1][1] - all_stations[0][1]
            elif idx == len(all_stations) - 1:
                dx = (all_stations[-1][0] - all_stations[-2][0]) * side
                dy = all_stations[-1][1] - all_stations[-2][1]
            else:
                dx = (all_stations[idx + 1][0] - all_stations[idx - 1][0]) * side
                dy = all_stations[idx + 1][1] - all_stations[idx - 1][1]
            dlen = math.hypot(dx, dy)
            if dlen < 1e-6:
                nx, ny = 0.0, 1.0
            else:
                # Normal to span vector pointing "up/inboard"
                nx, ny = -dy / dlen * side, abs(dx) / dlen

            af = _supercritical_airfoil_coords(n_pts, camber=camber)
            ring = []
            svs = []
            ct, stw = math.cos(twist_rad), math.sin(twist_rad)
            for xc, yf in af:
                # Local chord offset from quarter-chord for twist
                dz_loc = (0.25 - xc) * chord
                dy_loc = yf * ht
                dz_rot = dz_loc * ct - dy_loc * stw
                dy_rot = dz_loc * stw + dy_loc * ct
                z_pt = (zl - 0.25 * chord) + dz_rot
                px = x + nx * dy_rot
                py = y + ny * dy_rot
                ring.append((px, py, z_pt))
                svs.append(xc)
            rings.append(ring)
            sv_table.append(svs)

        for ri in range(len(rings) - 1):
            r0, r1 = rings[ri], rings[ri + 1]
            su0, su1 = su_vals[ri], su_vals[ri + 1]
            c0 = (
                sum(p[0] for p in r0) / n_pts,
                sum(p[1] for p in r0) / n_pts,
                sum(p[2] for p in r0) / n_pts,
            )
            c1 = (
                sum(p[0] for p in r1) / n_pts,
                sum(p[1] for p in r1) / n_pts,
                sum(p[2] for p in r1) / n_pts,
            )
            c_mid = _v_scale(_v_add(c0, c1), 0.5)
            for si in range(n_pts):
                sj = (si + 1) % n_pts
                p00, p01 = r0[si], r0[sj]
                p11, p10 = r1[sj], r1[si]
                f_mid = _v_scale(_v_add(_v_add(p00, p01), _v_add(p11, p10)), 0.25)
                hint = _v_sub(f_mid, c_mid)
                reg = top_region if si < half else bot_region
                sv00, sv01 = sv_table[ri][si], sv_table[ri][sj]
                sv11, sv10 = sv_table[ri + 1][sj], sv_table[ri + 1][si]
                uvs = [
                    atlas.uv_point(reg, su0, sv00),
                    atlas.uv_point(reg, su0, sv01),
                    atlas.uv_point(reg, su1, sv11),
                    atlas.uv_point(reg, su1, sv10),
                ]
                mesh.add_quad(p00, p01, p11, p10, uvs, outward_hint=hint)

        if cap_tip:
            mesh._cap_ring(rings[-1], rings[-2], atlas.sub_uv(top_region, 0.92, 0.1, 1.0, 0.9))


def build_belly_fairing(
    mesh: MeshBuilder,
    atlas: TextureAtlas,
    z_front: float,
    z_back: float,
    y_top: float,
    y_bot: float,
    half_width: float,
    region: str = "EXTRA_DETAIL",
) -> None:
    """Build a smooth sculpted Karman wingbox-to-fuselage belly fairing."""
    n_z = 10
    n_seg = 16
    yc = 0.5 * (y_top + y_bot)
    ry = 0.5 * (y_top - y_bot)
    rings: List[List[Vec3]] = []
    for iz in range(n_z + 1):
        t = iz / n_z
        z = z_front + (z_back - z_front) * t
        # Smooth nose & tail taper
        if t < 0.18:
            s = math.sin((t / 0.18) * math.pi * 0.5)
        elif t > 0.78:
            s = math.sin(((1.0 - t) / 0.22) * math.pi * 0.5)
        else:
            s = 1.0
        rx_l = max(0.06, half_width * s)
        ry_l = max(0.05, ry * s)
        ring = []
        for i in range(n_seg):
            ang = (2.0 * math.pi * i) / n_seg
            ca, sa = math.cos(ang), math.sin(ang)
            x = _sign_pow(ca, 0.75) * rx_l
            y = yc + _sign_pow(sa, 0.85) * ry_l
            ring.append((x, y, z))
        rings.append(ring)

    uv = atlas.sub_uv(region, 0.02, 0.05, 0.70, 0.95)
    mesh.add_loft(rings, lambda *_: uv, closed_ring=True, cap_start=uv, cap_end=uv)


def build_flap_canoes(
    mesh: MeshBuilder,
    atlas: TextureAtlas,
    canoe_specs: Sequence[Tuple[float, float, float, float, float]],
    mirror_x: bool = True,
    region: str = "WING_BOT",
) -> None:
    """
    Build sleek teardrop flap-track fairings under each wing.
    Each spec is `(x, y, z_front, z_back, radius)` with positive `x`.
    """
    uv = atlas.sub_uv(region, 0.2, 0.6, 0.5, 0.9)
    sides = (1.0, -1.0) if mirror_x else (1.0,)
    t_steps = (0.0, 0.16, 0.45, 0.78, 1.0)
    r_mults = (0.18, 0.92, 1.0, 0.62, 0.12)
    n_seg = 8
    for side in sides:
        for cx, cy, zf, zb, rad in canoe_specs:
            rings = []
            for t, rm in zip(t_steps, r_mults):
                z = zf + (zb - zf) * t
                rx = rad * rm * 0.82
                ry = rad * rm * 1.05
                ring = [
                    (
                        cx * side + math.cos(2.0 * math.pi * i / n_seg) * rx,
                        cy + math.sin(2.0 * math.pi * i / n_seg) * ry,
                        z,
                    )
                    for i in range(n_seg)
                ]
                rings.append(ring)
            mesh.add_loft(rings, lambda *_: uv, closed_ring=True, cap_start=uv, cap_end=uv)


def _loft_vertical_airfoil(
    mesh: MeshBuilder,
    sections: Sequence[Tuple[float, float, float, float]],
    atlas: TextureAtlas,
    region: str,
    u_range: Tuple[float, float] = (0.0, 1.0),
    x_offset: float = 0.0,
    cap_tip: bool = True,
) -> None:
    """Loft a symmetric vertical airfoil surface from `(y, z_lead, z_trail, half_thick)`."""
    n_pts = 12
    half = n_pts // 2
    af = _supercritical_airfoil_coords(n_pts, camber=0.0)
    y_min = sections[0][0]
    y_max = sections[-1][0]
    y_span = max(1e-4, y_max - y_min)
    rings = []
    for y, zl, zt, ht in sections:
        chord = max(0.05, zl - zt)
        ring = [(x_offset + yf * ht, y, zl - xc * chord) for xc, yf in af]
        rings.append(ring)

    u0_r, u1_r = u_range
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        sv0 = 1.0 - (sections[ri][0] - y_min) / y_span
        sv1 = 1.0 - (sections[ri + 1][0] - y_min) / y_span
        c0 = (x_offset, sections[ri][0], 0.5 * (sections[ri][1] + sections[ri][2]))
        c1 = (x_offset, sections[ri + 1][0], 0.5 * (sections[ri + 1][1] + sections[ri + 1][2]))
        c_mid = _v_scale(_v_add(c0, c1), 0.5)
        for si in range(n_pts):
            sj = (si + 1) % n_pts
            p00, p01 = r0[si], r0[sj]
            p11, p10 = r1[sj], r1[si]
            f_mid = _v_scale(_v_add(_v_add(p00, p01), _v_add(p11, p10)), 0.25)
            hint = _v_sub(f_mid, c_mid)
            xc0, xc1 = af[si][0], af[sj][0]
            su0 = u0_r + (u1_r - u0_r) * xc0
            su1 = u0_r + (u1_r - u0_r) * xc1
            uvs = [
                atlas.uv_point(region, su0, sv0),
                atlas.uv_point(region, su1, sv0),
                atlas.uv_point(region, su1, sv1),
                atlas.uv_point(region, su0, sv1),
            ]
            mesh.add_quad(p00, p01, p11, p10, uvs, outward_hint=hint)

    if cap_tip:
        mesh._cap_ring(rings[-1], rings[-2], atlas.sub_uv(region, u0_r, 0.0, u1_r, 0.08))


def build_tail_fin(
    model: ModelBuilder,
    atlas: TextureAtlas,
    sections: Sequence[Tuple[float, float, float, float]],
    rudder_hinge_frac: float = 0.72,
    dorsal_fillet: Optional[Tuple[float, float, float, float, float]] = None,
    fin_bone: str = "fuselage",
    rudder_bone: str = "rudder",
    region: str = "TAIL_FIN",
    livery_stripe: bool = True,
) -> None:
    """
    Build a sculpted vertical stabilizer + optional dorsal spine fillet + hinged `rudder` bone.
    `sections`: list of `(y, z_lead, z_trail, half_thick)` from root to tip.
    `dorsal_fillet`: optional `(y_base, z_front, z_back, height, half_width)`.
    """
    fin_mesh = model.get_bone(fin_bone)

    # Optional curved dorsal spine fillet ahead of the vertical fin
    if dorsal_fillet is not None:
        yb, zf, zb, fh, hw = dorsal_fillet
        fillet_secs = [
            (yb, zf, zb, hw),
            (yb + fh * 0.45, zf - (zf - zb) * 0.42, zb, hw * 0.65),
            (yb + fh, zb + (zf - zb) * 0.14, zb, hw * 0.22),
        ]
        _loft_vertical_airfoil(fin_mesh, fillet_secs, atlas, region, u_range=(0.0, 0.32), cap_tip=False)

    # Split sections into fixed fin (0..rudder_hinge_frac) and hinged rudder (rudder_hinge_frac..1)
    fin_secs = []
    rud_secs = []
    for y, zl, zt, ht in sections:
        chord = zl - zt
        z_hinge = zl - chord * rudder_hinge_frac
        fin_secs.append((y, zl, z_hinge, ht))
        rud_secs.append((y, z_hinge - 0.03, zt, ht * 0.56))

    _loft_vertical_airfoil(fin_mesh, fin_secs, atlas, region, u_range=(0.0, rudder_hinge_frac), cap_tip=True)

    # Rudder bone pivoted at the exact midpoint of the root-to-tip swept hinge line
    y_lo, zl_lo, zt_lo, _ = sections[0]
    y_hi, zl_hi, zt_hi, _ = sections[-1]
    zh_lo = zl_lo - (zl_lo - zt_lo) * rudder_hinge_frac
    zh_hi = zl_hi - (zl_hi - zt_hi) * rudder_hinge_frac
    ry_piv = 0.5 * (y_lo + y_hi)
    rz_piv = 0.5 * (zh_lo + zh_hi)
    rud_mesh = model.add_bone(rudder_bone, (0.0, ry_piv, rz_piv))
    _loft_vertical_airfoil(rud_mesh, rud_secs, atlas, region, u_range=(rudder_hinge_frac, 1.0), cap_tip=True)

    # Optional sleek dyeable tail-tip accent band on `livery` bone so airline dye tints the tail too!
    if livery_stripe and len(sections) >= 2:
        liv_mesh = model.get_bone("livery")
        uv_liv = atlas.uv_box("LIVERY_DYE")
        y0, zl0, zt0, ht0 = sections[-2]
        y1, zl1, zt1, ht1 = sections[-1]
        for side in (1.0, -1.0):
            zh0 = zl0 - (zl0 - zt0) * (rudder_hinge_frac - 0.04)
            zh1 = zl1 - (zl1 - zt1) * (rudder_hinge_frac - 0.04)
            x0 = side * (ht0 * 0.86 + 0.025)
            x1 = side * (ht1 * 0.86 + 0.025)
            liv_mesh.add_quad(
                (x0, y0, zl0 - (zl0 - zt0) * 0.16),
                (x0, y0, zh0),
                (x1, y1, zh1),
                (x1, y1, zl1 - (zl1 - zt1) * 0.16),
                uv_liv,
                outward_hint=(side, 0.0, 0.0),
            )


def build_hstab(
    model: ModelBuilder,
    atlas: TextureAtlas,
    sections: Sequence[Sequence[float]],
    elevator_hinge_frac: float = 0.72,
    stab_bone: str = "fuselage",
    elevator_bone: str = "elevator",
    region: str = "HSTAB",
    mirror_x: bool = True,
) -> None:
    """Build airfoil horizontal stabilizer + hinged `elevator` bone."""
    stab_mesh = model.get_bone(stab_bone)
    stab_secs = []
    elev_secs = []
    for st in sections:
        x, y, zl, zt, ht = st[0], st[1], st[2], st[3], st[4]
        z_hinge = zl - (zl - zt) * elevator_hinge_frac
        stab_secs.append((x, y, zl, z_hinge, ht, 0.0, 0.0))
        elev_secs.append((x, y, z_hinge - 0.03, zt, ht * 0.54, 0.0, 0.0))

    loft_airfoil_wing(
        stab_mesh, stab_secs, atlas, mirror_x=mirror_x, airfoil_pts=12, top_region=region, bot_region=region, cap_tip=True
    )

    # Split left (+X) and right (-X) elevators onto separate bones pivoted at each side's swept hinge midpoint
    s0, s1 = sections[0], sections[-1]
    zh0 = s0[2] - (s0[2] - s0[3]) * elevator_hinge_frac
    zh1 = s1[2] - (s1[2] - s1[3]) * elevator_hinge_frac
    ex_piv = 0.5 * (s0[0] + s1[0])
    ey_piv = 0.5 * (s0[1] + s1[1])
    ez_piv = 0.5 * (zh0 + zh1)

    if mirror_x:
        left_name = f"{elevator_bone}_left" if elevator_bone == "elevator" else elevator_bone
        right_name = f"{elevator_bone}_right" if elevator_bone == "elevator" else f"{elevator_bone}_right"
        elev_left = model.add_bone(left_name, (ex_piv, ey_piv, ez_piv))
        loft_airfoil_wing(
            elev_left, elev_secs, atlas, mirror_x=False, airfoil_pts=10, top_region=region, bot_region=region, cap_tip=True
        )
        elev_right = model.add_bone(right_name, (-ex_piv, ey_piv, ez_piv))
        elev_secs_r = [(-st[0], st[1], st[2], st[3], st[4], st[5], st[6]) for st in elev_secs]
        loft_airfoil_wing(
            elev_right, elev_secs_r, atlas, mirror_x=False, airfoil_pts=10, top_region=region, bot_region=region, cap_tip=True
        )
    else:
        elev_mesh = model.add_bone(elevator_bone, (ex_piv, ey_piv, ez_piv))
        loft_airfoil_wing(
            elev_mesh, elev_secs, atlas, mirror_x=False, airfoil_pts=10, top_region=region, bot_region=region, cap_tip=True
        )


def build_ailerons(
    model: ModelBuilder,
    atlas: TextureAtlas,
    inboard: Tuple[float, float, float, float, float],
    outboard: Tuple[float, float, float, float, float],
    region: str = "WING_TOP",
) -> None:
    """
    Build hinged `aileron_left` (+X) and `aileron_right` (-X) control surfaces.
    `inboard` / `outboard`: `(x, y, z_hinge, z_trail, half_thick)` with positive `x`.
    """
    piv_y = 0.5 * (inboard[1] + outboard[1])
    piv_z = 0.5 * (inboard[2] + outboard[2])
    piv_x = 0.5 * (inboard[0] + outboard[0])

    left_mesh = model.add_bone("aileron_left", (piv_x, piv_y, piv_z))
    loft_airfoil_wing(
        left_mesh,
        [inboard, outboard],
        atlas,
        mirror_x=False,
        airfoil_pts=8,
        top_region=region,
        bot_region="WING_BOT",
        cap_tip=True,
    )

    right_mesh = model.add_bone("aileron_right", (-piv_x, piv_y, piv_z))
    # Mirror X manually for starboard aileron
    in_r = (-inboard[0], inboard[1], inboard[2], inboard[3], inboard[4])
    out_r = (-outboard[0], outboard[1], outboard[2], outboard[3], outboard[4])
    loft_airfoil_wing(
        right_mesh,
        [in_r, out_r],
        atlas,
        mirror_x=False,
        airfoil_pts=8,
        top_region=region,
        bot_region="WING_BOT",
        cap_tip=True,
    )


def build_turbofan_nacelle(
    model: ModelBuilder,
    atlas: TextureAtlas,
    fan_index: int,
    cx: float,
    cy: float,
    z_front: float,
    z_back: float,
    radius: float,
    pylon_target: Vec3,
    chevrons: int = 0,
    cowl_bone: str = "fuselage",
    livery_band: bool = True,
    region: str = "NACELLE",
    segments: int = 24,
) -> None:
    """
    Build a museum-grade high-bypass turbofan nacelle:
      - Thick rounded brushed-chrome inlet lip
      - Smooth barrel outer fan cowl + optional dyeable livery band
      - Recessed dark inner intake duct wall
      - Tapered bypass exhaust nozzle with optional 3D chevron/sawtooth serrations (`chevrons=N`)
      - Inner dark titanium core exhaust nozzle + pointed exhaust plug cone
      - Contoured airfoil pylon fairing connecting to wing or aft fuselage
      - Separate `fan_{fan_index}` bone with 14 angled 3D fan blades + spiral spinner cone
    """
    body = model.get_bone(cowl_bone)
    length = max(0.5, z_front - z_back)
    n_seg = max(16, segments if chevrons == 0 else max(segments, chevrons * 2))

    # 1. Outer cowl + thick rounded intake lip (front -> bypass exit)
    z_bypass_exit = z_front - length * 0.76
    outer_profile = [
        # (z, r, u_tex)
        (z_front - length * 0.035, radius * 0.80, 0.02),  # inner lip curve
        (z_front, radius * 0.88, 0.07),                   # frontmost lip apex
        (z_front - length * 0.055, radius * 0.97, 0.13),  # lip shoulder
        (z_front - length * 0.15, radius * 1.00, 0.22),   # max cowl diameter
        (z_front - length * 0.48, radius * 0.98, 0.50),   # mid fan cowl
        (z_front - length * 0.66, radius * 0.90, 0.66),   # aft cowl taper
        (z_bypass_exit, radius * 0.78, 0.75),             # bypass nozzle exit
    ]

    rings: List[List[Vec3]] = []
    u_ring: List[float] = []
    for idx, (z, r, utex) in enumerate(outer_profile):
        ring = []
        is_exit = idx == len(outer_profile) - 1
        for i in range(n_seg):
            ang = (2.0 * math.pi * i) / n_seg
            z_mod = z
            if is_exit and chevrons > 0:
                # 3D chevron sawtooth serrations along bypass nozzle trailing edge
                tooth = 0.5 + 0.5 * math.cos(ang * chevrons)
                z_mod = z - length * 0.065 * tooth
            ring.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r, z_mod))
        rings.append(ring)
        u_ring.append(utex)

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        su0, su1 = u_ring[ri], u_ring[ri + 1]
        c_mid = (cx, cy, 0.5 * (outer_profile[ri][0] + outer_profile[ri + 1][0]))
        for si in range(n_seg):
            sj = (si + 1) % n_seg
            sv0 = si / n_seg
            sv1 = (si + 1) / n_seg
            p00, p01 = r0[si], r0[sj]
            p11, p10 = r1[sj], r1[si]
            f_mid = _v_scale(_v_add(_v_add(p00, p01), _v_add(p11, p10)), 0.25)
            hint = _v_sub(f_mid, c_mid)
            uvs = [
                atlas.uv_point(region, su0, sv0),
                atlas.uv_point(region, su0, sv1),
                atlas.uv_point(region, su1, sv1),
                atlas.uv_point(region, su1, sv0),
            ]
            body.add_quad(p00, p01, p11, p10, uvs, outward_hint=hint)

    # 2. Recessed dark inner intake duct (inward-facing!)
    z_fan = z_front - length * 0.24
    duct_rings = [
        [(cx + math.cos(2.0 * math.pi * i / n_seg) * (radius * 0.80), cy + math.sin(2.0 * math.pi * i / n_seg) * (radius * 0.80), z_front - length * 0.035) for i in range(n_seg)],
        [(cx + math.cos(2.0 * math.pi * i / n_seg) * (radius * 0.77), cy + math.sin(2.0 * math.pi * i / n_seg) * (radius * 0.77), z_fan - 0.06) for i in range(n_seg)],
    ]
    uv_dark = atlas.sub_uv(region, 0.82, 0.1, 0.98, 0.9)
    body.add_loft(duct_rings, lambda *_: uv_dark, closed_ring=True, invert_normals=True)
    # Dark backplate behind fan blades so intake is never see-through
    body._cap_ring(duct_rings[1], duct_rings[0], uv_dark)

    # 3. Inner dark titanium core exhaust nozzle + pointed center plug cone
    core_profile = [
        (z_bypass_exit + length * 0.04, radius * 0.56, 0.78),
        (z_back + length * 0.10, radius * 0.44, 0.88),
        (z_back, radius * 0.22, 0.96),
        (z_back - length * 0.10, radius * 0.04, 1.00),
    ]
    core_rings = [
        [(cx + math.cos(2.0 * math.pi * i / n_seg) * r, cy + math.sin(2.0 * math.pi * i / n_seg) * r, z) for i in range(n_seg)]
        for z, r, _ in core_profile
    ]
    body.add_loft(core_rings, lambda *_: uv_dark, closed_ring=True, cap_end=uv_dark)

    # 4. Optional dyeable airline cowling stripe on `livery` bone
    if livery_band:
        liv = model.get_bone("livery")
        uv_liv = atlas.uv_box("LIVERY_DYE")
        band_rings = [
            [(cx + math.cos(2.0 * math.pi * i / n_seg) * (radius * 1.012), cy + math.sin(2.0 * math.pi * i / n_seg) * (radius * 1.012), z_front - length * 0.18) for i in range(n_seg)],
            [(cx + math.cos(2.0 * math.pi * i / n_seg) * (radius * 0.995), cy + math.sin(2.0 * math.pi * i / n_seg) * (radius * 0.995), z_front - length * 0.48) for i in range(n_seg)],
        ]
        liv.add_loft(band_rings, lambda *_: uv_liv, closed_ring=True)

    # 5. Contoured mounting pylon fairing connecting nacelle to wing or aft fuselage
    px, py, pz = pylon_target
    p_w = max(0.16, radius * 0.17)
    dx_s = px - cx
    dy_u = py - cy
    uv_pylon = atlas.sub_uv("WING_BOT", 0.1, 0.2, 0.5, 0.7)
    if abs(dy_u) >= abs(dx_s):
        # Underwing vertical contoured pylon
        z_p0 = z_front - length * 0.16
        z_p1 = z_back + length * 0.08
        p_rings = [
            [
                (cx, cy + radius * 0.76, z_p0),
                (cx + p_w, cy + radius * 0.76, z_p0 - length * 0.20),
                (cx, cy + radius * 0.72, z_p1),
                (cx - p_w, cy + radius * 0.76, z_p0 - length * 0.20),
            ],
            [
                (px, py, pz + length * 0.30),
                (px + p_w * 1.1, py, pz + length * 0.05),
                (px, py, pz - length * 0.42),
                (px - p_w * 1.1, py, pz + length * 0.05),
            ],
        ]
    else:
        # Rear-fuselage horizontal stub pylon (e.g. G650)
        z_p0 = z_front - length * 0.18
        z_p1 = z_back + length * 0.12
        p_rings = [
            [
                (cx, cy, z_p0),
                (cx, cy + p_w, z_p0 - length * 0.22),
                (cx, cy, z_p1),
                (cx, cy - p_w, z_p0 - length * 0.22),
            ],
            [
                (px, py, z_p0),
                (px, py + p_w * 1.15, z_p0 - length * 0.22),
                (px, py, z_p1),
                (px, py - p_w * 1.15, z_p0 - length * 0.22),
            ],
        ]
    body.add_loft(p_rings, lambda *_: uv_pylon, closed_ring=True)

    # 6. Spinning 3D turbofan bone (`fan_{fan_index}`) with 14 angled blades + spiral spinner cone!
    fan = model.add_bone(f"fan_{fan_index}", (cx, cy, z_fan))
    uv_blade = atlas.sub_uv("FAN_BLADE", 0.05, 0.05, 0.95, 0.40)
    uv_spin = atlas.sub_uv("FAN_BLADE", 0.32, 0.32, 0.68, 0.68)

    # Spinner cone protruding forward
    spin_r = radius * 0.24
    spin_rings = [
        [(cx + math.cos(2.0 * math.pi * i / 12) * spin_r, cy + math.sin(2.0 * math.pi * i / 12) * spin_r, z_fan) for i in range(12)],
        [(cx + math.cos(2.0 * math.pi * i / 12) * (spin_r * 0.58), cy + math.sin(2.0 * math.pi * i / 12) * (spin_r * 0.58), z_fan + radius * 0.20) for i in range(12)],
        [(cx + math.cos(2.0 * math.pi * i / 12) * (spin_r * 0.10), cy + math.sin(2.0 * math.pi * i / 12) * (spin_r * 0.10), z_fan + radius * 0.34) for i in range(12)],
    ]
    fan.add_loft(spin_rings, lambda *_: uv_spin, closed_ring=True, cap_end=uv_spin)

    # 14 angled 3D swept fan blades
    n_blades = 14
    r_hub = spin_r * 0.92
    r_tip = radius * 0.76
    blade_chord_z = radius * 0.14
    for bi in range(n_blades):
        ang = (2.0 * math.pi * bi) / n_blades
        ca, sa = math.cos(ang), math.sin(ang)
        # Tangent direction for blade pitch twist
        tx, ty = -sa, ca
        w_root = radius * 0.06
        w_tip = radius * 0.11
        p0 = (cx + ca * r_hub - tx * w_root, cy + sa * r_hub - ty * w_root, z_fan + blade_chord_z * 0.5)
        p1 = (cx + ca * r_tip - tx * w_tip, cy + sa * r_tip - ty * w_tip, z_fan + blade_chord_z * 0.3)
        p2 = (cx + ca * r_tip + tx * w_tip, cy + sa * r_tip + ty * w_tip, z_fan - blade_chord_z * 0.5)
        p3 = (cx + ca * r_hub + tx * w_root, cy + sa * r_hub + ty * w_root, z_fan - blade_chord_z * 0.3)
        fan.add_quad(p0, p1, p2, p3, uv_blade, outward_hint=(0.0, 0.0, 1.0), double_sided=True)


def _add_beveled_wheel(
    mesh: MeshBuilder,
    atlas: TextureAtlas,
    cx: float,
    cy: float,
    cz: float,
    radius: float,
    width: float,
    segments: int = 14,
) -> None:
    """Build a thick beveled rubber aircraft tire with recessed metallic rim/hub along the X axle."""
    uv_tread = atlas.sub_uv("TIRE", 0.02, 0.02, 0.98, 0.18)
    uv_hub = atlas.uv_box("TIRE")
    hw = width * 0.5
    profile = [
        (cx - hw, radius * 0.84),
        (cx - hw * 0.72, radius * 1.00),
        (cx + hw * 0.72, radius * 1.00),
        (cx + hw, radius * 0.84),
    ]
    rings = [
        [(x, cy + math.sin(2.0 * math.pi * i / segments) * r, cz + math.cos(2.0 * math.pi * i / segments) * r) for i in range(segments)]
        for x, r in profile
    ]
    mesh.add_loft(rings, lambda *_: uv_tread, closed_ring=True, cap_start=uv_hub, cap_end=uv_hub)


def build_landing_gear(
    model: ModelBuilder,
    atlas: TextureAtlas,
    nose_spec: dict,
    main_specs: Sequence[dict],
    bay_doors: bool = True,
) -> None:
    """
    Build detailed multi-part retractable landing gear strictly touching Y = 0.0!

    `nose_spec`: {
        "z": float, "top_y": float, "wheel_r": float,
        "wheel_w": float (opt), "track": float (opt), "strut_r": float (opt),
    }
    `main_specs`: list of dicts, each: {
        "side": +1 (left/port) or -1 (right/starboard),
        "x": float (positive magnitude or signed), "z": float, "top_y": float,
        "wheel_r": float, "rows": int (1=2-wheel, 2=4-wheel bogie, 3=6-wheel bogie),
        "cols": int (default 2), "wheel_w": float (opt), "bogie_len": float (opt),
        "strut_r": float (opt), "bone": str (opt, defaults to gear_left/gear_right),
    }
    """
    uv_metal = atlas.uv_box("GEAR_METAL")
    uv_door = atlas.sub_uv("EXTRA_DETAIL", 0.04, 0.1, 0.45, 0.9)

    # 1. Nose Landing Gear (`gear_nose`)
    nz = nose_spec["z"]
    ntop = nose_spec["top_y"]
    nwr = nose_spec["wheel_r"]
    nww = nose_spec.get("wheel_w", nwr * 0.46)
    ntrack = nose_spec.get("track", nwr * 0.78)
    nsr = nose_spec.get("strut_r", max(0.08, nwr * 0.24))

    gn = model.add_bone("gear_nose", (0.0, ntop, nz))
    # Upper oleo cylinder & chrome lower piston
    y_mid = nwr + (ntop - nwr) * 0.42
    gn.add_tube((0.0, ntop, nz), (0.0, y_mid, nz), nsr * 1.18, nsr * 1.12, uv_metal, segments=10)
    gn.add_tube((0.0, y_mid, nz), (0.0, nwr, nz), nsr * 0.78, nsr * 0.78, uv_metal, segments=10)
    # Scissor torque links (aft of strut)
    gn.add_tube((0.0, y_mid + 0.18, nz - nsr), (0.0, y_mid - 0.08, nz - nsr * 3.0), nsr * 0.30, nsr * 0.30, uv_metal, segments=6)
    gn.add_tube((0.0, y_mid - 0.08, nz - nsr * 3.0), (0.0, nwr + 0.12, nz - nsr), nsr * 0.30, nsr * 0.30, uv_metal, segments=6)
    # Forward diagonal drag brace
    gn.add_tube((0.0, ntop - 0.08, nz + (ntop - nwr) * 0.42), (0.0, y_mid, nz + nsr * 0.5), nsr * 0.45, nsr * 0.40, uv_metal, segments=6)
    # Axle & twin nose tires strictly touching Y = 0.0
    gn.add_tube((-ntrack, nwr, nz), (ntrack, nwr, nz), nsr * 0.52, nsr * 0.52, uv_metal, segments=8)
    _add_beveled_wheel(gn, atlas, -ntrack, nwr, nz, nwr, nww)
    _add_beveled_wheel(gn, atlas, ntrack, nwr, nz, nwr, nww)
    if bay_doors:
        dh = max(0.35, min(0.75, (ntop - nwr) * 0.32))
        dl = max(0.9, nwr * 2.6)
        dx = max(0.35, ntrack + nww * 0.5)
        gn.add_box(dx, ntop - dh, nz - dl * 0.4, dx + 0.06, ntop, nz + dl * 0.6, uv_door)
        gn.add_box(-dx - 0.06, ntop - dh, nz - dl * 0.4, -dx, ntop, nz + dl * 0.6, uv_door)

    # 2. Main Landing Gear (`gear_left`, `gear_right`)
    for spec in main_specs:
        side = 1 if spec.get("side", 1) >= 0 else -1
        mx = abs(spec["x"]) * side
        mz = spec["z"]
        mtop = spec["top_y"]
        mwr = spec["wheel_r"]
        mww = spec.get("wheel_w", mwr * 0.48)
        msr = spec.get("strut_r", max(0.11, mwr * 0.26))
        rows = int(spec.get("rows", 1))
        cols = int(spec.get("cols", 2))
        bone_name = spec.get("bone") or ("gear_left" if side > 0 else "gear_right")

        gm = model.add_bone(bone_name, (mx, mtop, mz))
        my_mid = mwr + (mtop - mwr) * 0.44

        # Main oleo strut (upper barrel + lower chrome piston)
        gm.add_tube((mx, mtop, mz), (mx, my_mid, mz), msr * 1.25, msr * 1.15, uv_metal, segments=10)
        gm.add_tube((mx, my_mid, mz), (mx, mwr, mz), msr * 0.85, msr * 0.82, uv_metal, segments=10)
        # Side brace strut angling inboard toward fuselage/wingbox
        brace_x = mx - side * min(abs(mx) * 0.45, (mtop - mwr) * 0.65)
        gm.add_tube((brace_x, mtop - 0.06, mz), (mx, my_mid, mz), msr * 0.50, msr * 0.45, uv_metal, segments=6)
        # Scissor torque link
        gm.add_tube((mx, my_mid + 0.22, mz - msr), (mx, my_mid - 0.12, mz - msr * 3.2), msr * 0.30, msr * 0.30, uv_metal, segments=6)
        gm.add_tube((mx, my_mid - 0.12, mz - msr * 3.2), (mx, mwr + 0.14, mz - msr), msr * 0.30, msr * 0.30, uv_metal, segments=6)

        # Bogie beam & wheel layout (2-wheel, 4-wheel, or 6-wheel bogie)
        row_spacing = spec.get("bogie_len", mwr * 2.25 * max(1, rows - 1)) / max(1, rows - 1) if rows > 1 else 0.0
        col_track = spec.get("track", mwr * 0.92)
        if rows > 1:
            z_span_half = 0.5 * row_spacing * (rows - 1)
            gm.add_tube((mx, mwr, mz - z_span_half), (mx, mwr, mz + z_span_half), msr * 0.62, msr * 0.62, uv_metal, segments=8)

        for r in range(rows):
            rz = mz + (r - (rows - 1) * 0.5) * row_spacing
            gm.add_tube((mx - col_track, mwr, rz), (mx + col_track, mwr, rz), msr * 0.55, msr * 0.55, uv_metal, segments=8)
            for c in range(cols):
                cx_w = mx + (c - (cols - 1) * 0.5) * (col_track * 2.0 / max(1, cols - 1)) if cols > 1 else mx
                _add_beveled_wheel(gm, atlas, cx_w, mwr, rz, mwr, mww)

        if bay_doors:
            dh = max(0.45, min(1.15, (mtop - mwr) * 0.34))
            dl = max(1.1, mwr * 2.5)
            dx_out = mx + side * (msr * 1.45)
            gm.add_box(dx_out, mtop - dh, mz - dl * 0.5, dx_out + side * 0.07, mtop, mz + dl * 0.5, uv_door)


def build_lights(
    model: ModelBuilder,
    atlas: TextureAtlas,
    port_tip: Vec3,
    stbd_tip: Vec3,
    tail_pos: Vec3,
    dorsal_beacon: Optional[Vec3] = None,
    ventral_beacon: Optional[Vec3] = None,
    size: float = 0.14,
) -> None:
    """Build crisp emissive `nav_lights` (red port, green stbd, white tail) & `strobe_lights` (wingtips + beacons)."""
    nav = model.get_bone("nav_lights")
    strobe = model.get_bone("strobe_lights")
    s = size

    def lamp(m: MeshBuilder, p: Vec3, reg: str, r: float) -> None:
        m.add_box(p[0] - r, p[1] - r, p[2] - r, p[0] + r, p[1] + r, p[2] + r, atlas.uv_box(reg))

    lamp(nav, port_tip, "LIGHT_RED", s)
    lamp(nav, stbd_tip, "LIGHT_GREEN", s)
    lamp(nav, tail_pos, "LIGHT_WHITE", s * 0.9)

    # Strobe lenses slightly aft of wingtip nav lights + dorsal/ventral red anti-collision beacons
    lamp(strobe, (port_tip[0], port_tip[1], port_tip[2] - s * 2.4), "LIGHT_WHITE", s * 0.95)
    lamp(strobe, (stbd_tip[0], stbd_tip[1], stbd_tip[2] - s * 2.4), "LIGHT_WHITE", s * 0.95)
    if dorsal_beacon is not None:
        lamp(strobe, dorsal_beacon, "LIGHT_RED", s * 1.15)
    if ventral_beacon is not None:
        lamp(strobe, ventral_beacon, "LIGHT_RED", s * 1.15)


# ---------------------------------------------------------------------------
# Preserved Flight Physics & Aircraft JSON Writer
# ---------------------------------------------------------------------------

PRESERVED_FLIGHT_PROPERTIES: Dict[str, dict] = {
    "gulfstream_g650": {
        "fuel": 9.0,
        "durability": 7.0,
        "yawSpeed": 1.55,
        "pitchSpeed": 1.45,
        "engineSpeed": 0.345,
        "friction": 0.0005,
        "horizontalDecay": 0.9975,
        "verticalDecay": 0.995,
        "groundFriction": 0.993,
        "brakeFactor": 0.965,
        "pushSpeed": 0.055,
        "glideFactor": 0.115,
        "lift": 0.11,
        "rollFactor": 42.0,
        "groundPitch": 1.0,
        "wind": 0.0012,
        "mass": 5.5,
    },
    "comac_c919": {
        "fuel": 10.5,
        "durability": 8.0,
        "yawSpeed": 1.2,
        "pitchSpeed": 1.15,
        "engineSpeed": 0.285,
        "friction": 0.0005,
        "horizontalDecay": 0.9974,
        "verticalDecay": 0.995,
        "groundFriction": 0.993,
        "brakeFactor": 0.965,
        "pushSpeed": 0.055,
        "glideFactor": 0.11,
        "lift": 0.105,
        "rollFactor": 36.0,
        "groundPitch": 1.0,
        "wind": 0.001,
        "mass": 7.5,
    },
    "airbus_a350_900": {
        "fuel": 14.0,
        "durability": 10.5,
        "yawSpeed": 0.92,
        "pitchSpeed": 0.9,
        "engineSpeed": 0.325,
        "friction": 0.0005,
        "horizontalDecay": 0.9977,
        "verticalDecay": 0.995,
        "groundFriction": 0.994,
        "brakeFactor": 0.968,
        "pushSpeed": 0.055,
        "glideFactor": 0.115,
        "lift": 0.1,
        "rollFactor": 30.0,
        "groundPitch": 1.0,
        "wind": 0.0008,
        "mass": 11.0,
    },
    "boeing_747_8": {
        "fuel": 16.0,
        "durability": 12.0,
        "yawSpeed": 0.78,
        "pitchSpeed": 0.78,
        "engineSpeed": 0.315,
        "friction": 0.0005,
        "horizontalDecay": 0.9977,
        "verticalDecay": 0.995,
        "groundFriction": 0.994,
        "brakeFactor": 0.97,
        "pushSpeed": 0.055,
        "glideFactor": 0.115,
        "lift": 0.095,
        "rollFactor": 26.0,
        "groundPitch": 1.0,
        "wind": 0.0006,
        "mass": 14.0,
    },
    "concorde": {
        "fuel": 13.0,
        "durability": 9.0,
        "yawSpeed": 1.18,
        "pitchSpeed": 1.12,
        "engineSpeed": 0.54,
        "friction": 0.0004,
        "horizontalDecay": 0.998,
        "verticalDecay": 0.995,
        "groundFriction": 0.994,
        "brakeFactor": 0.965,
        "pushSpeed": 0.06,
        "glideFactor": 0.125,
        "lift": 0.105,
        "rollFactor": 38.0,
        "groundPitch": 1.2,
        "wind": 0.0007,
        "mass": 8.5,
    },
}

PRESERVED_INVENTORY_SLOTS: Dict[str, List[dict]] = {
    "gulfstream_g650": [
        {"type": "boiler", "x": 12, "y": 37},
        {"type": "upgrade", "x": 84, "y": 32},
        {"type": "upgrade", "x": 106, "y": 32},
        {"type": "upgrade", "x": 128, "y": 32},
        {"type": "upgrade", "x": 150, "y": 32},
        {"type": "inventory", "x": 8, "y": 68, "cols": 9, "rows": 3},
    ],
    "comac_c919": [
        {"type": "boiler", "x": 12, "y": 37},
        {"type": "upgrade", "x": 84, "y": 32},
        {"type": "upgrade", "x": 106, "y": 32},
        {"type": "upgrade", "x": 128, "y": 32},
        {"type": "upgrade", "x": 150, "y": 32},
        {"type": "inventory", "x": 8, "y": 68, "cols": 9, "rows": 4},
    ],
    "airbus_a350_900": [
        {"type": "boiler", "x": 12, "y": 37},
        {"type": "upgrade", "x": 84, "y": 32},
        {"type": "upgrade", "x": 106, "y": 32},
        {"type": "upgrade", "x": 128, "y": 32},
        {"type": "upgrade", "x": 150, "y": 32},
        {"type": "inventory", "x": 8, "y": 68, "cols": 9, "rows": 4},
        {"type": "inventory", "x": -44, "y": 8, "cols": 2, "rows": 8, "boxed": True},
        {"type": "inventory", "x": 186, "y": 8, "cols": 2, "rows": 8, "boxed": True},
    ],
    "boeing_747_8": [
        {"type": "boiler", "x": 12, "y": 37},
        {"type": "upgrade", "x": 84, "y": 32},
        {"type": "upgrade", "x": 106, "y": 32},
        {"type": "upgrade", "x": 128, "y": 32},
        {"type": "upgrade", "x": 150, "y": 32},
        {"type": "inventory", "x": 8, "y": 68, "cols": 9, "rows": 4},
        {"type": "inventory", "x": -44, "y": 8, "cols": 2, "rows": 10, "boxed": True},
        {"type": "inventory", "x": 186, "y": 8, "cols": 2, "rows": 10, "boxed": True},
    ],
    "concorde": [
        {"type": "boiler", "x": 12, "y": 37},
        {"type": "upgrade", "x": 84, "y": 32},
        {"type": "upgrade", "x": 106, "y": 32},
        {"type": "upgrade", "x": 128, "y": 32},
        {"type": "upgrade", "x": 150, "y": 32},
        {"type": "inventory", "x": 8, "y": 68, "cols": 9, "rows": 2},
    ],
}


def build_passenger_progression(seats: Sequence[Vec3]) -> List[List[dict]]:
    """Immersive Aircraft expects passengerPositions[k] to list all (k+1) seat positions."""
    progression = []
    for count in range(1, len(seats) + 1):
        progression.append([{"x": round(s[0], 2), "y": round(s[1], 2), "z": round(s[2], 2)} for s in seats[:count]])
    return progression


def write_aircraft_json(
    aircraft_id: str,
    seats: Sequence[Vec3],
    bounding_boxes: Sequence[dict],
    trails: Sequence[dict],
    inventory_slots: Optional[Sequence[dict]] = None,
    properties: Optional[dict] = None,
) -> Path:
    """Write `data/modern_airliners/aircraft/<aircraft_id>.json` preserving calibrated flight physics."""
    out_dir = DATA / "aircraft"
    out_dir.mkdir(parents=True, exist_ok=True)
    payload = {
        "properties": dict(properties if properties is not None else PRESERVED_FLIGHT_PROPERTIES[aircraft_id]),
        "inventorySlots": list(
            inventory_slots if inventory_slots is not None else PRESERVED_INVENTORY_SLOTS[aircraft_id]
        ),
        "weaponMounts": [],
        "passengerPositions": build_passenger_progression(seats),
        "boundingBoxes": list(bounding_boxes),
        "trails": list(trails),
    }
    path = out_dir / f"{aircraft_id}.json"
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return path
