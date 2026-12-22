#!/usr/bin/env python3
"""
Fast real UV-textured Z-buffered 3D preview renderer for Modern Airliners .bbmodel files.

Features:
  - Samples actual entity PNG textures (1024x1024 or legacy 256x256) via per-triangle
    barycentric UV interpolation with automatic `uv_width`/`uv_height` scaling.
  - Directional sun + sky/ground hemisphere lighting, fullbright emissive bones
    (`cockpit_glow`, `nav_lights`, `strobe_lights`, `afterburner`), and signature airline
    livery tinting on `livery` / `livery_accent`.
  - Two-pass Z-buffered rendering: opaque pass first, then back-to-front alpha-composited
    translucent pass (`glass`, `afterburner`) so 3D cockpit interiors shine through the
    windshield!

CLI:
  python3 tools/render_previews.py <aircraft_id>
      Saves 1600x1000 4-view inspection sheet to:
      <PREVIEW_OUT_DIR>/preview_<aircraft_id>.png (defaults to docs/images/)

  python3 tools/render_previews.py
      Renders all 5 individual 1600x1000 sheets AND a master 2400x1500 fleet showcase to:
      <PREVIEW_OUT_DIR>/airliners_preview.png (defaults to docs/images/)
"""

from __future__ import annotations

import array
import base64
import io
import json
import math
import os
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw

try:
    import numpy as np  # type: ignore
except ImportError:
    np = None

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "src" / "main" / "resources" / "assets" / "modern_airliners"
OBJECTS = ASSETS / "objects"
TEXTURES = ASSETS / "textures" / "entity"

OUT_DIR = Path(os.environ.get("PREVIEW_OUT_DIR", str(ROOT / "docs" / "images")))
SCRATCH_DIR = OUT_DIR
MASTER_PREVIEW_PATH = OUT_DIR / "airliners_preview.png"

AIRCRAFT_ORDER = [
    "gulfstream_g650",
    "comac_c919",
    "airbus_a350_900",
    "boeing_747_8",
    "concorde",
]

AIRCRAFT_TITLES = {
    "gulfstream_g650": "Gulfstream G650",
    "comac_c919": "COMAC C919",
    "airbus_a350_900": "Airbus A350-900",
    "boeing_747_8": "Boeing 747-8",
    "concorde": "Concorde (Droop Nose + Afterburner)",
}

LIVERY_RGB: Dict[str, Tuple[float, float, float]] = {
    "gulfstream_g650": (27 / 255.0, 54 / 255.0, 93 / 255.0),
    "comac_c919": (0 / 255.0, 114 / 255.0, 206 / 255.0),
    "airbus_a350_900": (0 / 255.0, 32 / 255.0, 91 / 255.0),
    "boeing_747_8": (10 / 255.0, 77 / 255.0, 162 / 255.0),
    "concorde": (200 / 255.0, 16 / 255.0, 46 / 255.0),
}

EMISSIVE_BONES = {"cockpit_glow", "nav_lights", "strobe_lights", "afterburner"}
TRANSLUCENT_BONES = {"glass", "afterburner"}


def _rot_x(p: Tuple[float, float, float], pivot: Tuple[float, float, float], deg: float) -> Tuple[float, float, float]:
    rad = math.radians(deg)
    c, s = math.cos(rad), math.sin(rad)
    dx, dy, dz = p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]
    return (pivot[0] + dx, pivot[1] + dy * c - dz * s, pivot[2] + dy * s + dz * c)


def _load_texture(aid: str, bb: dict) -> Tuple[Image.Image, float, float]:
    """Load the entity RGBA texture (prefer disk PNG, fall back to embedded base64) and UV scale."""
    tex_path = TEXTURES / f"{aid}.png"
    img: Optional[Image.Image] = None
    if tex_path.is_file():
        img = Image.open(tex_path).convert("RGBA")
    else:
        texs = bb.get("textures", [])
        if texs and isinstance(texs[0].get("source"), str) and "," in texs[0]["source"]:
            raw = base64.b64decode(texs[0]["source"].split(",", 1)[1])
            img = Image.open(io.BytesIO(raw)).convert("RGBA")
    if img is None:
        img = Image.new("RGBA", (16, 16), (220, 224, 232, 255))

    res = bb.get("resolution", {})
    texs = bb.get("textures", [])
    uv_w = float((texs[0].get("uv_width") if texs else None) or res.get("width") or img.width)
    uv_h = float((texs[0].get("uv_height") if texs else None) or res.get("height") or img.height)
    return img, img.width / uv_w, img.height / uv_h


def load_model(aid: str, droop_deg: float = 0.0, show_afterburner: bool = False):
    bb_path = OBJECTS / f"{aid}.bbmodel"
    bb = json.loads(bb_path.read_text(encoding="utf-8"))
    tex_img, u_scale, v_scale = _load_texture(aid, bb)

    uuid_to_bone: Dict[str, Tuple[str, Tuple[float, float, float]]] = {}

    def walk_outliner(nodes):
        for node in nodes:
            if not isinstance(node, dict):
                continue
            orig = tuple(c / 16.0 for c in node.get("origin", [0, 0, 0]))
            bname = node.get("name", "fuselage")
            for ch in node.get("children", []):
                if isinstance(ch, str):
                    uuid_to_bone[ch] = (bname, orig)
                elif isinstance(ch, dict):
                    walk_outliner([ch])

    walk_outliner(bb.get("outliner", []))

    # Each triangle: (p0, p1, p2, uv0_px, uv1_px, uv2_px, bone)
    opaque_tris = []
    trans_tris = []
    quad_count = 0

    for el in bb.get("elements", []):
        bone, pivot = uuid_to_bone.get(el["uuid"], ("fuselage", (0.0, 0.0, 0.0)))
        if bone == "afterburner" and not show_afterburner:
            continue
        verts = {k: (v[0] / 16.0, v[1] / 16.0, v[2] / 16.0) for k, v in el["vertices"].items()}
        is_trans = bone in TRANSLUCENT_BONES
        target = trans_tris if is_trans else opaque_tris

        for face in el["faces"].values():
            vids = face["vertices"]
            if len(vids) != 4:
                continue
            quad_count += 1
            pts = [verts[vid] for vid in vids]
            if bone == "droop_nose" and abs(droop_deg) > 1e-3:
                pts = [_rot_x(p, pivot, droop_deg) for p in pts]
            uvs_raw = [face["uv"][vid] for vid in vids]
            uvs = [(uv[0] * u_scale, uv[1] * v_scale) for uv in uvs_raw]
            target.append((pts[0], pts[1], pts[2], uvs[0], uvs[1], uvs[2], bone))
            target.append((pts[0], pts[2], pts[3], uvs[0], uvs[2], uvs[3], bone))

    return tex_img, opaque_tris, trans_tris, quad_count


def _sky_background(w: int, h: int) -> bytearray:
    buf = bytearray(w * h * 3)
    for y in range(h):
        t = y / max(1, h - 1)
        # Clean aviation studio sky-slate gradient
        r = int(26 + 28 * (1.0 - t))
        g = int(40 + 44 * (1.0 - t))
        b = int(62 + 62 * (1.0 - t))
        buf[y * w * 3 : (y + 1) * w * 3] = bytes((r, g, b)) * w
    return buf


def _render_view_pure(
    buf: bytearray,
    W: int,
    H: int,
    x0: int,
    y0: int,
    vw: int,
    vh: int,
    tex_img: Image.Image,
    opaque_tris: list,
    trans_tris: list,
    aid: str,
    yaw_deg: float,
    pitch_deg: float,
    crop_region: Optional[Tuple[float, float, float, float]] = None,
) -> None:
    """
    Fast pure-Python Z-buffered barycentric UV-textured rasterizer with two-pass translucency.
    `crop_region`: optional `(z_min_frac, z_max_frac, zoom_mult, y_bias)` for close-up inspection.
    """
    tw, th = tex_img.size
    tex_bytes = tex_img.tobytes()
    tw_m1 = tw - 1
    th_m1 = th - 1

    ry, rx = math.radians(yaw_deg), math.radians(pitch_deg)
    cy, sy = math.cos(ry), math.sin(ry)
    cx, sx = math.cos(rx), math.sin(rx)

    # Light direction in camera/view space (key light upper-front-right)
    lx, ly, lz = 0.44, 0.72, 0.54
    ll = math.sqrt(lx * lx + ly * ly + lz * lz)
    lx, ly, lz = lx / ll, ly / ll, lz / ll

    liv_r, liv_g, liv_b = LIVERY_RGB.get(aid, (0.12, 0.36, 0.72))

    # Compute projected bounds from opaque triangles
    min_x, max_x = 1e9, -1e9
    min_y, max_y = 1e9, -1e9
    min_z_world, max_z_world = 1e9, -1e9
    for p0, p1, p2, *_ in opaque_tris:
        for px, py, pz in (p0, p1, p2):
            if pz < min_z_world:
                min_z_world = pz
            if pz > max_z_world:
                max_z_world = pz
            x1 = px * cy + pz * sy
            z1 = -px * sy + pz * cy
            y2 = py * cx - z1 * sx
            if x1 < min_x:
                min_x = x1
            if x1 > max_x:
                max_x = x1
            if y2 < min_y:
                min_y = y2
            if y2 > max_y:
                max_y = y2

    if crop_region is not None:
        # Focus on the nose / cockpit / forward engine section!
        z_f0, z_f1, zoom_mult, y_bias = crop_region
        z_lo = min_z_world + (max_z_world - min_z_world) * z_f0
        z_hi = min_z_world + (max_z_world - min_z_world) * z_f1
        c_min_x, c_max_x = 1e9, -1e9
        c_min_y, c_max_y = 1e9, -1e9
        found = False
        for p0, p1, p2, *_ in opaque_tris:
            if z_lo <= (p0[2] + p1[2] + p2[2]) / 3.0 <= z_hi:
                found = True
                for px, py, pz in (p0, p1, p2):
                    x1 = px * cy + pz * sy
                    z1 = -px * sy + pz * cy
                    y2 = py * cx - z1 * sx
                    if x1 < c_min_x:
                        c_min_x = x1
                    if x1 > c_max_x:
                        c_max_x = x1
                    if y2 < c_min_y:
                        c_min_y = y2
                    if y2 > c_max_y:
                        c_max_y = y2
        if found:
            min_x, max_x, min_y, max_y = c_min_x, c_max_x, c_min_y, c_max_y
            span_x = max(1e-3, max_x - min_x)
            span_y = max(1e-3, max_y - min_y)
            scale = min((vw * 0.86) / span_x, (vh * 0.84) / span_y) * zoom_mult
            mid_x = 0.5 * (min_x + max_x)
            mid_y = 0.5 * (min_y + max_y) + span_y * y_bias
        else:
            span_x = max(1e-3, max_x - min_x)
            span_y = max(1e-3, max_y - min_y)
            scale = min((vw * 0.88) / span_x, (vh * 0.82) / span_y)
            mid_x = 0.5 * (min_x + max_x)
            mid_y = 0.5 * (min_y + max_y)
    else:
        span_x = max(1e-3, max_x - min_x)
        span_y = max(1e-3, max_y - min_y)
        scale = min((vw * 0.88) / span_x, (vh * 0.82) / span_y)
        mid_x = 0.5 * (min_x + max_x)
        mid_y = 0.5 * (min_y + max_y)

    cx_scr = x0 + vw * 0.5
    cy_scr = y0 + vh * 0.5
    x_clip_max = x0 + vw - 1
    y_clip_max = y0 + vh - 1

    # Local Z-buffer for this viewport
    zbuf = array.array("f", [-1e30]) * (vw * vh)

    def project_tris(tris, is_trans: bool):
        out = []
        for p0, p1, p2, uv0, uv1, uv2, bone in tris:
            # Transform vertices into camera space
            ax = p0[0] * cy + p0[2] * sy
            az1 = -p0[0] * sy + p0[2] * cy
            ay = p0[1] * cx - az1 * sx
            az = p0[1] * sx + az1 * cx

            bx = p1[0] * cy + p1[2] * sy
            bz1 = -p1[0] * sy + p1[2] * cy
            by = p1[1] * cx - bz1 * sx
            bz = p1[1] * sx + bz1 * cx

            cxp = p2[0] * cy + p2[2] * sy
            cz1 = -p2[0] * sy + p2[2] * cy
            cyp = p2[1] * cx - cz1 * sx
            czp = p2[1] * sx + cz1 * cx

            # Screen coordinates
            sx0 = cx_scr + (ax - mid_x) * scale
            sy0 = cy_scr - (ay - mid_y) * scale
            sx1 = cx_scr + (bx - mid_x) * scale
            sy1 = cy_scr - (by - mid_y) * scale
            sx2 = cx_scr + (cxp - mid_x) * scale
            sy2 = cy_scr - (cyp - mid_y) * scale

            # Bounding box clip
            if max(sx0, sx1, sx2) < x0 or min(sx0, sx1, sx2) > x_clip_max:
                continue
            if max(sy0, sy1, sy2) < y0 or min(sy0, sy1, sy2) > y_clip_max:
                continue

            # Camera-space normal & lighting
            e1x, e1y, e1z = bx - ax, by - ay, bz - az
            e2x, e2y, e2z = cxp - ax, cyp - ay, czp - az
            nx = e1y * e2z - e1z * e2y
            ny = e1z * e2x - e1x * e2z
            nz = e1x * e2y - e1y * e2x
            nlen = math.sqrt(nx * nx + ny * ny + nz * nz)
            if nlen < 1e-7:
                continue
            inv_n = 1.0 / nlen
            nx *= inv_n
            ny *= inv_n
            nz *= inv_n

            if bone in EMISSIVE_BONES:
                sr = sg = sb = 1.08
            else:
                # Flip normal toward viewer for double-sided shading robustness
                if nz < 0.0:
                    nx, ny, nz = -nx, -ny, -nz
                ndotl = max(0.0, nx * lx + ny * ly + nz * lz)
                hemi = 0.5 + 0.5 * ny
                shade = 0.34 + 0.54 * ndotl + 0.16 * hemi
                if bone == "livery":
                    sr, sg, sb = shade * liv_r, shade * liv_g, shade * liv_b
                elif bone == "livery_accent":
                    sr = shade * min(1.0, liv_r + 0.20)
                    sg = shade * min(1.0, liv_g + 0.24)
                    sb = shade * min(1.0, liv_b + 0.28)
                else:
                    sr = sg = sb = shade

            z_avg = (az + bz + czp) * 0.3333333
            out.append((
                z_avg,
                sx0, sy0, az, uv0[0], uv0[1],
                sx1, sy1, bz, uv1[0], uv1[1],
                sx2, sy2, czp, uv2[0], uv2[1],
                sr, sg, sb,
            ))
        return out

    def rasterize_list(tris_proj, blend: bool):
        for (
            _zavg,
            sx0, sy0, z0, u0, v0,
            sx1, sy1, z1, u1, v1,
            sx2, sy2, z2, u2, v2,
            sr, sg, sb,
        ) in tris_proj:
            denom = (sy1 - sy2) * (sx0 - sx2) + (sx2 - sx1) * (sy0 - sy2)
            if abs(denom) < 1e-4:
                continue
            inv_d = 1.0 / denom

            min_ix = max(x0, int(min(sx0, sx1, sx2)))
            max_ix = min(x_clip_max, int(max(sx0, sx1, sx2)))
            min_iy = max(y0, int(min(sy0, sy1, sy2)))
            max_iy = min(y_clip_max, int(max(sy0, sy1, sy2)))

            a0 = (sy1 - sy2) * inv_d
            b0 = (sx2 - sx1) * inv_d
            a1 = (sy2 - sy0) * inv_d
            b1 = (sx0 - sx2) * inv_d

            for py in range(min_iy, max_iy + 1):
                fy = py + 0.5 - sy2
                w0_row = a0 * (min_ix + 0.5 - sx2) + b0 * fy
                w1_row = a1 * (min_ix + 0.5 - sx2) + b1 * fy
                z_row = (py - y0) * vw
                fb_row = py * W * 3

                for px in range(min_ix, max_ix + 1):
                    w0 = w0_row
                    w1 = w1_row
                    w0_row += a0
                    w1_row += a1
                    if w0 < -0.001 or w1 < -0.001:
                        continue
                    w2 = 1.0 - w0 - w1
                    if w2 < -0.001:
                        continue

                    z = w0 * z0 + w1 * z1 + w2 * z2
                    zi = z_row + (px - x0)
                    if z <= zbuf[zi]:
                        continue

                    tu = int(w0 * u0 + w1 * u1 + w2 * u2)
                    tv = int(w0 * v0 + w1 * v1 + w2 * v2)
                    if tu < 0:
                        tu = 0
                    elif tu > tw_m1:
                        tu = tw_m1
                    if tv < 0:
                        tv = 0
                    elif tv > th_m1:
                        tv = th_m1

                    toff = (tv * tw + tu) << 2
                    ta = tex_bytes[toff + 3]
                    if ta < 8:
                        continue

                    tr = tex_bytes[toff] * sr
                    tg = tex_bytes[toff + 1] * sg
                    tb = tex_bytes[toff + 2] * sb
                    ir = 255 if tr >= 255.0 else int(tr)
                    ig = 255 if tg >= 255.0 else int(tg)
                    ib = 255 if tb >= 255.0 else int(tb)

                    foff = fb_row + px * 3
                    if not blend and ta >= 250:
                        zbuf[zi] = z
                        buf[foff] = ir
                        buf[foff + 1] = ig
                        buf[foff + 2] = ib
                    else:
                        # Alpha composite over opaque background
                        inv_a = 255 - ta
                        buf[foff] = (ir * ta + buf[foff] * inv_a) >> 8
                        buf[foff + 1] = (ig * ta + buf[foff + 1] * inv_a) >> 8
                        buf[foff + 2] = (ib * ta + buf[foff + 2] * inv_a) >> 8

    # Pass 1: Opaque geometry (Z-buffered)
    proj_opaque = project_tris(opaque_tris, is_trans=False)
    rasterize_list(proj_opaque, blend=False)

    # Pass 2: Translucent geometry sorted back-to-front, Z-tested & alpha-composited
    if trans_tris:
        proj_trans = project_tris(trans_tris, is_trans=True)
        proj_trans.sort(key=lambda t: t[0])
        rasterize_list(proj_trans, blend=True)


def render_single_aircraft(aid: str, out_path: Optional[Path] = None) -> Path:
    """Render a 1600x1000 4-view UV-textured inspection sheet for a single aircraft."""
    t0 = time.perf_counter()
    droop = 12.5 if aid == "concorde" else 0.0
    show_ab = aid == "concorde"
    tex_img, opaque_tris, trans_tris, quad_count = load_model(aid, droop_deg=droop, show_afterburner=show_ab)

    W, H = 1600, 1000
    buf = _sky_background(W, H)
    vw, vh = W // 2, H // 2

    views = [
        ("3/4 Hero Front", 0, 0, 42.0, 20.0, None),
        ("Side Profile", vw, 0, 90.0, 0.0, None),
        ("Top Planform", 0, vh, 180.0, 88.0, None),
        ("Nose / Cockpit / Engine Close-Up", vw, vh, 34.0, 16.0, (0.52, 1.00, 1.20, 0.02)),
    ]

    for _label, vx, vy, yaw, pitch, crop in views:
        _render_view_pure(buf, W, H, vx, vy, vw, vh, tex_img, opaque_tris, trans_tris, aid, yaw, pitch, crop)

    img = Image.frombuffer("RGB", (W, H), bytes(buf), "raw", "RGB", 0, 1).copy()
    draw = ImageDraw.Draw(img, "RGBA")

    # Crisp divider grid & corner view badges
    draw.line([(vw, 0), (vw, H)], fill=(255, 255, 255, 55), width=2)
    draw.line([(0, vh), (W, vh)], fill=(255, 255, 255, 55), width=2)
    title = f"{AIRCRAFT_TITLES.get(aid, aid)}  |  {quad_count:,} quads  |  {tex_img.width}x{tex_img.height} UV"
    draw.rectangle([12, 10, 560, 38], fill=(12, 18, 28, 185))
    draw.text((22, 18), title, fill=(242, 246, 252, 255))
    for label, vx, vy, *_ in views:
        draw.rectangle([vx + 12, vy + vh - 32, vx + 260, vy + vh - 10], fill=(12, 18, 28, 170))
        draw.text((vx + 20, vy + vh - 26), label, fill=(214, 226, 242, 255))

    if out_path is None:
        SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
        out_path = SCRATCH_DIR / f"preview_{aid}.png"
    else:
        out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")
    dt = time.perf_counter() - t0
    print(f"Rendered {aid} ({quad_count} quads) -> {out_path} in {dt:.2f}s")
    return out_path


def render_fleet_showcase() -> Path:
    """Render all 5 individual inspection sheets + master 2400x1500 fleet showcase."""
    t0 = time.perf_counter()
    for aid in AIRCRAFT_ORDER:
        if (OBJECTS / f"{aid}.bbmodel").is_file():
            render_single_aircraft(aid)

    W, H = 2400, 1500
    buf = _sky_background(W, H)
    row_h = H // len(AIRCRAFT_ORDER)
    col_w = W // 3
    views = [
        ("3/4 Hero", 42.0, 20.0),
        ("Side Profile", 90.0, 0.0),
        ("Top Planform", 180.0, 88.0),
    ]

    row_meta: List[Tuple[str, int, str]] = []
    for r_idx, aid in enumerate(AIRCRAFT_ORDER):
        if not (OBJECTS / f"{aid}.bbmodel").is_file():
            row_meta.append((aid, 0, "missing"))
            continue
        droop = 12.5 if aid == "concorde" else 0.0
        show_ab = aid == "concorde"
        tex_img, opaque_tris, trans_tris, quad_count = load_model(aid, droop_deg=droop, show_afterburner=show_ab)
        for c_idx, (_vname, yaw, pitch) in enumerate(views):
            _render_view_pure(
                buf, W, H, c_idx * col_w, r_idx * row_h, col_w, row_h,
                tex_img, opaque_tris, trans_tris, aid, yaw, pitch, None,
            )
        row_meta.append((aid, quad_count, f"{tex_img.width}x{tex_img.height}"))

    img = Image.frombuffer("RGB", (W, H), bytes(buf), "raw", "RGB", 0, 1).copy()
    draw = ImageDraw.Draw(img, "RGBA")
    for r_idx, (aid, qcount, tex_dim) in enumerate(row_meta):
        y = r_idx * row_h
        if r_idx > 0:
            draw.line([(0, y), (W, y)], fill=(255, 255, 255, 48), width=2)
        draw.rectangle([14, y + 10, 420, y + 36], fill=(12, 18, 28, 180))
        draw.text((22, y + 17), f"{AIRCRAFT_TITLES.get(aid, aid)}  ({qcount:,} quads, {tex_dim})", fill=(242, 246, 252, 255))
    for c_idx in range(1, 3):
        draw.line([(c_idx * col_w, 0), (c_idx * col_w, H)], fill=(255, 255, 255, 42), width=2)

    MASTER_PREVIEW_PATH.parent.mkdir(parents=True, exist_ok=True)
    img.save(MASTER_PREVIEW_PATH, format="PNG")
    dt = time.perf_counter() - t0
    print(f"Saved master fleet showcase -> {MASTER_PREVIEW_PATH} in {dt:.2f}s")
    return MASTER_PREVIEW_PATH


def main() -> None:
    if len(sys.argv) > 1 and sys.argv[1] in AIRCRAFT_ORDER:
        render_single_aircraft(sys.argv[1])
    elif len(sys.argv) > 1:
        aid = sys.argv[1]
        if (OBJECTS / f"{aid}.bbmodel").is_file():
            render_single_aircraft(aid)
        else:
            print(f"Unknown aircraft '{aid}'. Expected one of: {', '.join(AIRCRAFT_ORDER)}")
            raise SystemExit(1)
    else:
        render_fleet_showcase()


if __name__ == "__main__":
    main()
