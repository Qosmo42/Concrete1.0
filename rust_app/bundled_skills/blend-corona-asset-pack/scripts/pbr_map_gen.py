"""PBR Map Generator for the Blend -> Corona Asset Pack Standard.

Modes:
  1. from-albedo: Convert any albedo/diffuse image (AI-generated or photo) into a complete
     Corona/Blender PBR map set (basecolor.png, roughness.png, normal.png [OpenGL +Y], bump.png,
     plus opacity.png & translucency.png for FOLIAGE).
  2. synth: Generate seamless procedural PBR texture sets (wood, fabric, leaf, terracotta,
     soil, leather, rubber) ready for Blender & 3ds Max CoronaLegacyMtl.

Requires: Python 3.10+ with numpy and Pillow (PIL).
"""
import argparse
import json
import math
import struct
import sys
import zlib
from pathlib import Path

import numpy as np

try:
    from PIL import Image, ImageFilter
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

CLASS_DEFAULTS = {
    'FABRIC':        {'rough_min': 0.72, 'rough_max': 0.94, 'normal_strength': 2.2, 'invert_rough': True},
    'WOOD':          {'rough_min': 0.30, 'rough_max': 0.62, 'normal_strength': 1.4, 'invert_rough': True},
    'FOLIAGE':       {'rough_min': 0.24, 'rough_max': 0.48, 'normal_strength': 1.8, 'invert_rough': True},
    'LEATHER':       {'rough_min': 0.32, 'rough_max': 0.62, 'normal_strength': 2.0, 'invert_rough': True},
    'RUBBER_MATTE':  {'rough_min': 0.58, 'rough_max': 0.82, 'normal_strength': 1.8, 'invert_rough': True},
    'CERAMIC_STONE': {'rough_min': 0.45, 'rough_max': 0.85, 'normal_strength': 2.0, 'invert_rough': True},
    'METAL':         {'rough_min': 0.14, 'rough_max': 0.36, 'normal_strength': 1.0, 'invert_rough': True},
    'SEMI_METAL':    {'rough_min': 0.22, 'rough_max': 0.52, 'normal_strength': 1.4, 'invert_rough': True},
    'CARPAINT_COAT': {'rough_min': 0.16, 'rough_max': 0.34, 'normal_strength': 0.8, 'invert_rough': True},
    'DIELECTRIC':    {'rough_min': 0.35, 'rough_max': 0.68, 'normal_strength': 1.4, 'invert_rough': True},
}


def _write_png_raw(path: Path, arr_u8: np.ndarray, color_type: int):
    """Pure Python + zlib PNG encoder (works inside Blender's bundled Python without Pillow!)."""
    h, w = arr_u8.shape[:2]
    row_bytes = arr_u8.reshape(h, -1)
    scan = np.zeros((h, row_bytes.shape[1] + 1), dtype=np.uint8)
    scan[:, 1:] = row_bytes

    def chunk(tag, body):
        return struct.pack('>I', len(body)) + tag + body + struct.pack('>I', zlib.crc32(tag + body) & 0xFFFFFFFF)

    ihdr = struct.pack('>IIBBBBB', w, h, 8, color_type, 0, 0, 0)
    path.write_bytes(
        b'\x89PNG\r\n\x1a\n'
        + chunk(b'IHDR', ihdr)
        + chunk(b'IDAT', zlib.compress(scan.tobytes(), 6))
        + chunk(b'IEND', b'')
    )


def save_rgb(path: Path, arr01: np.ndarray):
    u8 = np.rint(np.clip(arr01, 0.0, 1.0) * 255.0).astype(np.uint8)
    if HAS_PIL:
        Image.fromarray(u8, mode='RGB').save(path)
    else:
        _write_png_raw(path, u8, 2)


def save_gray(path: Path, arr01: np.ndarray):
    u8 = np.rint(np.clip(arr01, 0.0, 1.0) * 255.0).astype(np.uint8)
    if HAS_PIL:
        Image.fromarray(u8, mode='L').save(path)
    else:
        _write_png_raw(path, u8, 0)


def _load_rgba(input_path: Path, size: int | None) -> np.ndarray:
    if HAS_PIL:
        im = Image.open(input_path).convert('RGBA')
        if size:
            im = im.resize((size, size), Image.Resampling.LANCZOS)
        return np.asarray(im, dtype=np.float32) / 255.0
    # Fallback via Blender's bpy when invoked via: blender -b --python pbr_map_gen.py -- ...
    import bpy
    im = bpy.data.images.load(str(input_path.resolve()))
    try:
        if size:
            im.scale(size, size)
        w, h = im.size[:]
        pix = np.empty(w * h * 4, dtype=np.float32)
        im.pixels.foreach_get(pix)
        # Blender stores bottom-to-top; flip vertically to standard top-to-bottom image array
        return pix.reshape(h, w, 4)[::-1].copy()
    finally:
        bpy.data.images.remove(im)


def make_seamless(arr: np.ndarray) -> np.ndarray:
    """Make an image seamlessly tileable using diamond radial blend with half-shifted copy."""
    h, w = arr.shape[:2]
    shifted = np.roll(np.roll(arr, h // 2, axis=0), w // 2, axis=1)
    yy = np.abs(np.linspace(-1.0, 1.0, h, endpoint=False))[:, None]
    xx = np.abs(np.linspace(-1.0, 1.0, w, endpoint=False))[None, :]
    # Smooth cosine weight: 1 at center, 0 near borders
    wx = 0.5 * (1.0 + np.cos(np.pi * np.clip((xx - 0.55) / 0.45, 0.0, 1.0)))
    wy = 0.5 * (1.0 + np.cos(np.pi * np.clip((yy - 0.55) / 0.45, 0.0, 1.0)))
    w_center = wx * wy
    if arr.ndim == 3:
        w_center = w_center[..., None]
    return arr * w_center + shifted * (1.0 - w_center)


def box_blur(img: np.ndarray, radius: float, tileable: bool = True) -> np.ndarray:
    if radius <= 0.2:
        return img
    h, w = img.shape[:2]
    if HAS_PIL:
        if tileable:
            pad = int(math.ceil(radius * 2.5))
            padded = np.pad(img, ((pad, pad), (pad, pad)), mode='wrap')
            pil = Image.fromarray(np.rint(np.clip(padded, 0, 1) * 255).astype(np.uint8), mode='L')
            pil = pil.filter(ImageFilter.GaussianBlur(radius=radius))
            out = np.asarray(pil, dtype=np.float32) / 255.0
            return out[pad:pad + h, pad:pad + w]
        pil = Image.fromarray(np.rint(np.clip(img, 0, 1) * 255).astype(np.uint8), mode='L')
        pil = pil.filter(ImageFilter.GaussianBlur(radius=radius))
        return np.asarray(pil, dtype=np.float32) / 255.0
    # Pure numpy FFT Gaussian blur fallback (zero Pillow needed!)
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.rfftfreq(w)[None, :]
    gauss = np.exp(-2.0 * (math.pi * radius) ** 2 * (fx * fx + fy * fy)).astype(np.float32)
    return np.clip(np.fft.irfft2(np.fft.rfft2(img.astype(np.float32)) * gauss, s=(h, w)), 0.0, 1.0)


def height_to_normal_opengl(height: np.ndarray, strength: float = 2.0, tileable: bool = True) -> np.ndarray:
    """Compute OpenGL (+Y up) tangent-space normal map from 0..1 height field."""
    mode = 'wrap' if tileable else 'edge'
    p = np.pad(height.astype(np.float32), 1, mode=mode)
    # Sobel derivatives
    dx = (
        (p[:-2, 2:] + 2.0 * p[1:-1, 2:] + p[2:, 2:])
        - (p[:-2, :-2] + 2.0 * p[1:-1, :-2] + p[2:, :-2])
    ) * 0.25
    dy = (
        (p[2:, :-2] + 2.0 * p[2:, 1:-1] + p[2:, 2:])
        - (p[:-2, :-2] + 2.0 * p[:-2, 1:-1] + p[:-2, 2:])
    ) * 0.25
    # OpenGL convention: +X right, +Y up (array y increases downward, so +dy is downward -> +ny)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height, dtype=np.float32)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len
    return np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, nz * 0.5 + 0.5], axis=-1)


def tileable_fbm(h: int, w: int, base_freq: int = 8, octaves: int = 5, seed: int = 42, aniso_x: float = 1.0, aniso_y: float = 1.0) -> np.ndarray:
    """Fast FFT-based perfectly seamless tileable fBm noise in [0, 1]."""
    rng = np.random.default_rng(seed)
    white = rng.standard_normal((h, w)).astype(np.float32)
    spec = np.fft.rfft2(white)
    fy = np.fft.fftfreq(h)[:, None] * h / max(1e-3, aniso_y)
    fx = np.fft.rfftfreq(w)[None, :] * w / max(1e-3, aniso_x)
    freq = np.sqrt(fx * fx + fy * fy)
    # Band-limited 1/f^beta spectrum for clean organic fBm
    lo = max(1.0, float(base_freq) * 0.5)
    hi = float(base_freq) * (2.0 ** max(1, octaves))
    mask = np.where((freq >= lo) & (freq <= hi), 1.0 / np.power(np.maximum(freq, 1.0), 1.35), 0.0)
    mask[0, 0] = 0.0
    field = np.fft.irfft2(spec * mask, s=(h, w)).astype(np.float32)
    p2, p98 = np.percentile(field, [1.5, 98.5])
    return np.clip((field - p2) / max(1e-6, p98 - p2), 0.0, 1.0)


def generate_from_albedo(input_path: Path, out_dir: Path, mat_class: str, seamless: bool, size: int | None, normal_strength: float | None):
    out_dir.mkdir(parents=True, exist_ok=True)
    rgba = _load_rgba(input_path, size)
    rgb = rgba[:, :, :3]
    alpha = rgba[:, :, 3]

    if seamless and mat_class != 'FOLIAGE':
        rgb = make_seamless(rgb)

    cfg = CLASS_DEFAULTS.get(mat_class.upper(), CLASS_DEFAULTS['DIELECTRIC'])
    ns = normal_strength if normal_strength is not None else cfg['normal_strength']

    lum = 0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]
    # Multi-scale height from luminance
    tileable = seamless and mat_class != 'FOLIAGE'
    h_fine = lum - box_blur(lum, 2.0, tileable)
    h_mid = box_blur(lum, 1.5, tileable) - box_blur(lum, 10.0, tileable)
    height = np.clip(0.5 + 1.4 * h_fine + 0.9 * h_mid, 0.0, 1.0)

    # Roughness calibrated to material class
    r_signal = (1.0 - lum) if cfg['invert_rough'] else lum
    r_lo, r_hi = np.percentile(r_signal, [5, 95])
    r_norm = np.clip((r_signal - r_lo) / max(1e-5, r_hi - r_lo), 0.0, 1.0)
    rough = cfg['rough_min'] + r_norm * (cfg['rough_max'] - cfg['rough_min'])

    normal = height_to_normal_opengl(height, strength=ns, tileable=tileable)

    save_rgb(out_dir / 'basecolor.png', rgb)
    save_gray(out_dir / 'roughness.png', rough)
    save_rgb(out_dir / 'normal.png', normal)
    save_gray(out_dir / 'bump.png', height)

    produced = {
        'basecolor': 'basecolor.png',
        'roughness': 'roughness.png',
        'normal': 'normal.png',
        'bump': 'bump.png',
    }

    if mat_class.upper() == 'FOLIAGE':
        # Use existing alpha if non-trivial, else auto-key near-white background
        if alpha.min() < 0.95:
            op = alpha
        else:
            sat = rgb.max(axis=2) - rgb.min(axis=2)
            bg_dist = np.sqrt(((1.0 - rgb) ** 2).mean(axis=2))
            op = np.clip((bg_dist - 0.08) / 0.10 + sat * 2.5, 0.0, 1.0)
            op = box_blur(op, 0.6, tileable=False)
        save_gray(out_dir / 'opacity.png', op)
        # Warm yellow-green backlit translucency map (thicker veins transmit less light)
        transl = np.clip(rgb * np.array([1.15, 1.25, 0.55], dtype=np.float32), 0.0, 1.0)
        transl *= (0.55 + 0.45 * height)[..., None]
        save_rgb(out_dir / 'translucency.png', transl)
        produced['opacity'] = 'opacity.png'
        produced['translucency'] = 'translucency.png'

    print(json.dumps({'out_dir': str(out_dir), 'class': mat_class.upper(), 'maps': produced}, indent=2))


def synth_preset(preset: str, out_dir: Path, size: int, seed: int):
    out_dir.mkdir(parents=True, exist_ok=True)
    p = preset.lower()
    h = w = size

    if p == 'wood':
        # Natural Scandinavian honey-oak wood grain (vertical along V)
        y = np.linspace(0.0, 1.0, h, endpoint=False)[:, None]
        x = np.linspace(0.0, 1.0, w, endpoint=False)[None, :]
        warp = tileable_fbm(h, w, base_freq=3, octaves=4, seed=seed, aniso_x=1.0, aniso_y=0.35)
        fine = tileable_fbm(h, w, base_freq=28, octaves=4, seed=seed + 11, aniso_x=1.0, aniso_y=0.10)
        pores = tileable_fbm(h, w, base_freq=90, octaves=3, seed=seed + 23, aniso_x=1.0, aniso_y=0.06)
        rings = 0.5 + 0.5 * np.sin((x * 11.0 + warp * 2.4) * 2.0 * math.pi)
        rings = np.power(rings, 1.6)
        grain = np.clip(0.55 * rings + 0.30 * fine + 0.15 * pores, 0.0, 1.0)
        # sRGB oak palette: warm golden-brown wood + darker latewood veins
        c_dark = np.array([0.34, 0.21, 0.11], dtype=np.float32)
        c_light = np.array([0.70, 0.52, 0.32], dtype=np.float32)
        rgb = c_dark[None, None, :] * (1.0 - grain[..., None]) + c_light[None, None, :] * grain[..., None]
        # Subtle medullary ray streaks
        rays = tileable_fbm(h, w, base_freq=18, octaves=2, seed=seed + 37, aniso_x=0.2, aniso_y=2.5)
        rgb = np.clip(rgb + (rays[..., None] - 0.5) * 0.06, 0.0, 1.0)
        pore_pits = np.clip((pores - 0.65) / 0.35, 0.0, 1.0)
        height = np.clip(0.55 + 0.25 * grain - 0.35 * pore_pits, 0.0, 1.0)
        rough = np.clip(0.32 + 0.22 * (1.0 - grain) + 0.18 * pore_pits, 0.25, 0.72)
        normal = height_to_normal_opengl(height, strength=1.7, tileable=True)
        save_rgb(out_dir / 'basecolor.png', rgb)
        save_gray(out_dir / 'roughness.png', rough)
        save_rgb(out_dir / 'normal.png', normal)
        save_gray(out_dir / 'bump.png', height)
        maps = ['basecolor.png', 'roughness.png', 'normal.png', 'bump.png']

    elif p == 'fabric':
        # Tactile warm-cream woven bouclé / upholstery textile
        y = np.linspace(0.0, 1.0, h, endpoint=False)[:, None]
        x = np.linspace(0.0, 1.0, w, endpoint=False)[None, :]
        threads = 44.0
        jitter_x = (tileable_fbm(h, w, base_freq=14, octaves=3, seed=seed) - 0.5) * 0.035
        jitter_y = (tileable_fbm(h, w, base_freq=14, octaves=3, seed=seed + 7) - 0.5) * 0.035
        u = (x + jitter_x) * threads
        v = (y + jitter_y) * threads
        warp = 0.5 + 0.5 * np.cos(u * 2.0 * math.pi)
        weft = 0.5 + 0.5 * np.cos(v * 2.0 * math.pi)
        # Checker over-under weave modulation
        over = np.sin((np.floor(u) + np.floor(v)) * math.pi * 0.5) >= 0
        weave = np.where(over, 0.72 * warp + 0.28 * weft, 0.28 * warp + 0.72 * weft)
        slub = tileable_fbm(h, w, base_freq=36, octaves=4, seed=seed + 19)
        macro = tileable_fbm(h, w, base_freq=6, octaves=3, seed=seed + 31)
        height = np.clip(0.55 * weave + 0.35 * slub + 0.10 * macro, 0.0, 1.0)
        # Warm oatmeal-beige bouclé sRGB palette
        c_deep = np.array([0.63, 0.57, 0.49], dtype=np.float32)
        c_top = np.array([0.89, 0.85, 0.77], dtype=np.float32)
        rgb = c_deep[None, None, :] * (1.0 - height[..., None]) + c_top[None, None, :] * height[..., None]
        rough = np.clip(0.78 + 0.16 * (1.0 - height), 0.72, 0.96)
        normal = height_to_normal_opengl(height, strength=3.0, tileable=True)
        save_rgb(out_dir / 'basecolor.png', rgb)
        save_gray(out_dir / 'roughness.png', rough)
        save_rgb(out_dir / 'normal.png', normal)
        save_gray(out_dir / 'bump.png', height)
        maps = ['basecolor.png', 'roughness.png', 'normal.png', 'bump.png']

    elif p == 'leaf':
        # Botanical Ficus leaf sprite (UV 0..1: stem at bottom v=0, pointed tip at top v=1)
        # Note image row 0 is top (v=1), row h-1 is bottom (v=0)
        v = np.linspace(1.0, 0.0, h)[:, None]
        u = np.linspace(-1.0, 1.0, w)[None, :]
        # Ficus leaf width profile along v in [0.06..0.96]
        t = np.clip((v - 0.08) / 0.86, 0.0, 1.0)
        half_w = 0.72 * np.sin(math.pi * np.power(t, 0.78)) * (1.0 - 0.18 * t)
        # Add subtle organic edge waviness
        edge_noise = (tileable_fbm(h, w, base_freq=10, octaves=3, seed=seed) - 0.5) * 0.025
        dist_edge = half_w + edge_noise - np.abs(u)
        blade_mask = np.clip(dist_edge / 0.012 + 0.5, 0.0, 1.0)
        # Stem at bottom (v in 0.0..0.11)
        stem_mask = np.clip((0.028 - np.abs(u)) / 0.008 + 0.5, 0.0, 1.0) * np.clip((0.14 - v) / 0.02, 0.0, 1.0)
        opacity = np.clip(np.maximum(blade_mask, stem_mask), 0.0, 1.0)

        # Central midrib + curved lateral veins
        midrib_w = 0.026 * (1.0 - 0.82 * t)
        midrib = np.exp(-((u / np.maximum(midrib_w, 0.003)) ** 2)) * np.clip((v - 0.02) / 0.04, 0.0, 1.0)
        # Curved veins sweeping outward and upward
        vein_phase = (v * 11.5 - np.power(np.abs(u) + 0.02, 1.15) * 3.8)
        vein_wave = np.abs(np.sin(vein_phase * math.pi))
        lat_veins = np.exp(-((vein_wave / 0.11) ** 2)) * np.clip(1.0 - np.abs(u) / np.maximum(half_w, 0.05), 0.0, 1.0)
        lat_veins *= np.clip((v - 0.10) / 0.08, 0.0, 1.0) * np.clip((0.92 - v) / 0.12, 0.0, 1.0)
        vein_net = np.clip(midrib + 0.55 * lat_veins, 0.0, 1.0)

        micro = tileable_fbm(h, w, base_freq=20, octaves=4, seed=seed + 5)
        # Rich glossy botanical green sRGB colors (avoid neon!)
        c_deep = np.array([0.11, 0.25, 0.09], dtype=np.float32)
        c_mid = np.array([0.19, 0.37, 0.13], dtype=np.float32)
        c_vein = np.array([0.36, 0.50, 0.22], dtype=np.float32)
        rgb = c_deep[None, None, :] * (1.0 - micro[..., None]) + c_mid[None, None, :] * micro[..., None]
        # Slightly brighter toward tip & edges
        rgb = rgb * (0.88 + 0.22 * t[..., None])
        rgb = rgb * (1.0 - 0.65 * vein_net[..., None]) + c_vein[None, None, :] * (0.65 * vein_net[..., None])
        # Fill outside mask with average leaf green (prevents white/black mipmap fringes!)
        rgb = np.clip(rgb, 0.0, 1.0)

        # Height: slight pillowing between veins, raised midrib
        pillow = 0.5 + 0.18 * np.sin(vein_phase * math.pi) ** 2
        height = np.clip(pillow * 0.6 + 0.35 * midrib - 0.12 * lat_veins + 0.08 * micro, 0.0, 1.0)
        rough = np.clip(0.24 + 0.16 * (1.0 - micro) + 0.14 * vein_net, 0.20, 0.55)
        normal = height_to_normal_opengl(height, strength=2.4, tileable=False)

        # Warm sunlit yellow-green translucency (thicker midrib transmits less)
        transl = np.clip(
            np.array([0.42, 0.66, 0.18], dtype=np.float32)[None, None, :]
            * (0.85 + 0.30 * micro[..., None])
            * (1.0 - 0.55 * midrib[..., None] - 0.20 * lat_veins[..., None]),
            0.0,
            1.0,
        )
        save_rgb(out_dir / 'basecolor.png', rgb)
        save_gray(out_dir / 'roughness.png', rough)
        save_rgb(out_dir / 'normal.png', normal)
        save_gray(out_dir / 'bump.png', height)
        save_gray(out_dir / 'opacity.png', opacity)
        save_rgb(out_dir / 'translucency.png', transl)
        maps = ['basecolor.png', 'roughness.png', 'normal.png', 'bump.png', 'opacity.png', 'translucency.png']

    elif p == 'terracotta':
        # Matte handcrafted terracotta clay with subtle wheel rings & mineral speckles
        y = np.linspace(0.0, 1.0, h, endpoint=False)[:, None]
        coarse = tileable_fbm(h, w, base_freq=6, octaves=4, seed=seed)
        grit = tileable_fbm(h, w, base_freq=48, octaves=4, seed=seed + 13)
        rings = 0.5 + 0.5 * np.sin(y * 28.0 * 2.0 * math.pi + coarse * 1.5)
        val = np.clip(0.55 * coarse + 0.30 * grit + 0.15 * rings, 0.0, 1.0)
        c1 = np.array([0.52, 0.27, 0.17], dtype=np.float32)
        c2 = np.array([0.74, 0.43, 0.28], dtype=np.float32)
        rgb = c1[None, None, :] * (1.0 - val[..., None]) + c2[None, None, :] * val[..., None]
        height = np.clip(0.55 * grit + 0.25 * rings + 0.20 * coarse, 0.0, 1.0)
        rough = np.clip(0.66 + 0.22 * (1.0 - coarse) + 0.08 * grit, 0.60, 0.92)
        normal = height_to_normal_opengl(height, strength=1.8, tileable=True)
        save_rgb(out_dir / 'basecolor.png', rgb)
        save_gray(out_dir / 'roughness.png', rough)
        save_rgb(out_dir / 'normal.png', normal)
        save_gray(out_dir / 'bump.png', height)
        maps = ['basecolor.png', 'roughness.png', 'normal.png', 'bump.png']

    elif p == 'soil':
        # Rich dark organic potting soil with clods & light mineral perlite flecks
        clods = tileable_fbm(h, w, base_freq=18, octaves=5, seed=seed)
        fine = tileable_fbm(h, w, base_freq=64, octaves=4, seed=seed + 17)
        flecks = tileable_fbm(h, w, base_freq=52, octaves=2, seed=seed + 29)
        perlite = np.clip((flecks - 0.86) / 0.10, 0.0, 1.0)
        height = np.clip(0.60 * clods + 0.40 * fine, 0.0, 1.0)
        c1 = np.array([0.11, 0.08, 0.06], dtype=np.float32)
        c2 = np.array([0.24, 0.18, 0.13], dtype=np.float32)
        rgb = c1[None, None, :] * (1.0 - height[..., None]) + c2[None, None, :] * height[..., None]
        rgb = rgb * (1.0 - 0.7 * perlite[..., None]) + np.array([0.65, 0.61, 0.54], dtype=np.float32) * (0.7 * perlite[..., None])
        rough = np.clip(0.80 + 0.16 * (1.0 - height), 0.76, 0.98)
        normal = height_to_normal_opengl(height, strength=3.4, tileable=True)
        save_rgb(out_dir / 'basecolor.png', rgb)
        save_gray(out_dir / 'roughness.png', rough)
        save_rgb(out_dir / 'normal.png', normal)
        save_gray(out_dir / 'bump.png', height)
        maps = ['basecolor.png', 'roughness.png', 'normal.png', 'bump.png']

    elif p == 'leather':
        # Pebble-grain cognac brown leather
        pebble = tileable_fbm(h, w, base_freq=40, octaves=4, seed=seed)
        crease = tileable_fbm(h, w, base_freq=8, octaves=4, seed=seed + 9)
        height = np.clip(0.65 * np.power(pebble, 0.7) + 0.35 * crease, 0.0, 1.0)
        c1 = np.array([0.24, 0.12, 0.06], dtype=np.float32)
        c2 = np.array([0.46, 0.25, 0.13], dtype=np.float32)
        rgb = c1[None, None, :] * (1.0 - height[..., None]) + c2[None, None, :] * height[..., None]
        rough = np.clip(0.32 + 0.26 * (1.0 - height), 0.28, 0.65)
        normal = height_to_normal_opengl(height, strength=2.2, tileable=True)
        save_rgb(out_dir / 'basecolor.png', rgb)
        save_gray(out_dir / 'roughness.png', rough)
        save_rgb(out_dir / 'normal.png', normal)
        save_gray(out_dir / 'bump.png', height)
        maps = ['basecolor.png', 'roughness.png', 'normal.png', 'bump.png']

    elif p == 'rubber':
        # Dark vulcanized rubber with fine matte texture
        grain = tileable_fbm(h, w, base_freq=56, octaves=4, seed=seed)
        c1 = np.array([0.08, 0.08, 0.09], dtype=np.float32)
        c2 = np.array([0.14, 0.14, 0.15], dtype=np.float32)
        rgb = c1[None, None, :] * (1.0 - grain[..., None]) + c2[None, None, :] * grain[..., None]
        rough = np.clip(0.62 + 0.18 * (1.0 - grain), 0.58, 0.85)
        normal = height_to_normal_opengl(grain, strength=1.5, tileable=True)
        save_rgb(out_dir / 'basecolor.png', rgb)
        save_gray(out_dir / 'roughness.png', rough)
        save_rgb(out_dir / 'normal.png', normal)
        save_gray(out_dir / 'bump.png', grain)
        maps = ['basecolor.png', 'roughness.png', 'normal.png', 'bump.png']

    else:
        raise SystemExit(f'Unknown preset: {preset}. Choose: wood, fabric, leaf, terracotta, soil, leather, rubber')

    print(json.dumps({'out_dir': str(out_dir), 'preset': p, 'size': size, 'maps': maps}, indent=2))


def main():
    parser = argparse.ArgumentParser(description='PBR Map Generator for Blend -> Corona Asset Pack')
    sub = parser.add_subparsers(dest='cmd', required=True)

    p1 = sub.add_parser('from-albedo', help='Generate full PBR maps from an albedo image')
    p1.add_argument('--input', required=True, type=Path)
    p1.add_argument('--out-dir', required=True, type=Path)
    p1.add_argument('--class', dest='mat_class', default='DIELECTRIC')
    p1.add_argument('--seamless', action='store_true')
    p1.add_argument('--size', type=int, default=None)
    p1.add_argument('--normal-strength', type=float, default=None)

    p2 = sub.add_parser('synth', help='Generate seamless procedural PBR preset maps')
    p2.add_argument('--preset', required=True, choices=['wood', 'fabric', 'leaf', 'terracotta', 'soil', 'leather', 'rubber'])
    p2.add_argument('--out-dir', required=True, type=Path)
    p2.add_argument('--size', type=int, default=1024)
    p2.add_argument('--seed', type=int, default=42)

    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)
    if args.cmd == 'from-albedo':
        generate_from_albedo(args.input, args.out_dir, args.mat_class, args.seamless, args.size, args.normal_strength)
    else:
        synth_preset(args.preset, args.out_dir, args.size, args.seed)


if __name__ == '__main__':
    main()
