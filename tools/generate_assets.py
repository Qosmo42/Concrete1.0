#!/usr/bin/env python3
"""
Deterministic asset generator for Modern Airliners (Fabric 1.21.1 / Immersive Aircraft 1.7.0).
Dispatches each of the 5 museum-grade aircraft builders in `tools/aircraft/*.py` (which emit
high-detail 3,000-6,000 quad `.bbmodel` meshes, 1024x1024 orthographic UV textures, and
aircraft flight/cabin JSONs), and generates:
  - 5 synthesized Ogg Vorbis (.ogg) jet/turbofan/afterburner/reverser sound effects via libsndfile.so.1
  - 8 16x16 item textures (5 dual-layer dyeable aircraft icons + 3 modern component icons)
  - 8 item model JSONs, 8 MC 1.21.1 crafting recipes, sounds.json, and en_us/zh_cn/zh_tw lang files
"""

from __future__ import annotations

import ctypes
import ctypes.util
import importlib
import json
import math
import random
import struct
import sys
import zlib
from pathlib import Path
from typing import Dict, List, Tuple

MOD_ID = "modern_airliners"
ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

RESOURCES = ROOT / "src" / "main" / "resources"
ASSETS = RESOURCES / "assets" / MOD_ID
DATA = RESOURCES / "data" / MOD_ID

RGBA = Tuple[int, int, int, int]


# ---------------------------------------------------------------------------
# Pure-Python PNG Encoder (used for 16x16 item icons)
# ---------------------------------------------------------------------------

def encode_png(width: int, height: int, pixels: List[List[RGBA]]) -> bytes:
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        row = pixels[y]
        for x in range(width):
            r, g, b, a = row[x]
            raw.extend((r & 0xFF, g & 0xFF, b & 0xFF, a & 0xFF))

    def chunk(tag: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=6)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def blank_canvas(w: int, h: int, fill: RGBA = (0, 0, 0, 0)) -> List[List[RGBA]]:
    return [[fill for _ in range(w)] for _ in range(h)]


# ---------------------------------------------------------------------------
# Synthesized Ogg Vorbis (.ogg) Audio Generator via libsndfile.so.1
# ---------------------------------------------------------------------------

class SndfileInfo(ctypes.Structure):
    _fields_ = [
        ("frames", ctypes.c_int64),
        ("samplerate", ctypes.c_int),
        ("channels", ctypes.c_int),
        ("format", ctypes.c_int),
        ("sections", ctypes.c_int),
        ("seekable", ctypes.c_int),
    ]


def write_ogg_vorbis(path: Path, samples: List[float], sample_rate: int = 22050) -> None:
    lib_name = ctypes.util.find_library("sndfile")
    if not lib_name:
        raise RuntimeError("libsndfile.so not found on system; cannot encode Ogg Vorbis audio.")
    sf = ctypes.CDLL(lib_name)
    sf.sf_open.argtypes = [ctypes.c_char_p, ctypes.c_int, ctypes.POINTER(SndfileInfo)]
    sf.sf_open.restype = ctypes.c_void_p
    sf.sf_writef_float.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_float), ctypes.c_int64]
    sf.sf_writef_float.restype = ctypes.c_int64
    sf.sf_close.argtypes = [ctypes.c_void_p]
    sf.sf_close.restype = ctypes.c_int

    SFM_WRITE = 0x20
    SF_FORMAT_OGG = 0x200000
    SF_FORMAT_VORBIS = 0x0060

    info = SndfileInfo(
        frames=0,
        samplerate=sample_rate,
        channels=1,
        format=SF_FORMAT_OGG | SF_FORMAT_VORBIS,
        sections=0,
        seekable=0,
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    handle = sf.sf_open(str(path).encode("utf-8"), SFM_WRITE, ctypes.byref(info))
    if not handle:
        raise RuntimeError(f"libsndfile failed to open {path} for Ogg Vorbis write")
    try:
        arr = (ctypes.c_float * len(samples))(*samples)
        written = sf.sf_writef_float(handle, arr, len(samples))
        if written != len(samples):
            raise RuntimeError(f"Short OGG write for {path}: {written}/{len(samples)}")
    finally:
        sf.sf_close(handle)


def synthesize_jet_sounds() -> None:
    """Generate 5 rich, loop-clean modern jet/turbofan/reverser OGG sounds."""
    sr = 22050

    def lowpass_noise(n: int, seed: int, alpha: float) -> List[float]:
        rng = random.Random(seed)
        out = [0.0] * n
        y = 0.0
        for i in range(n):
            x = rng.uniform(-1.0, 1.0)
            y += alpha * (x - y)
            out[i] = y
        return out

    def normalize(buf: List[float], peak: float = 0.82) -> List[float]:
        m = max(1e-6, max(abs(v) for v in buf))
        scale = peak / m
        return [max(-1.0, min(1.0, v * scale)) for v in buf]

    def crossfade_loop(buf: List[float], fade_samples: int = 1200) -> List[float]:
        n = len(buf)
        res = list(buf)
        for i in range(fade_samples):
            w = i / fade_samples
            res[i] = buf[i] * w + buf[n - fade_samples + i] * (1.0 - w)
        return res[: n - fade_samples]

    # 1. jet_start.ogg (2.6s): electric starter hum + rising N1 turbofan whine + ignition whoosh
    n = int(sr * 2.6)
    n_lo = lowpass_noise(n, 101, 0.05)
    n_hi = lowpass_noise(n, 102, 0.22)
    buf = []
    phase1 = 0.0
    phase2 = 0.0
    for i in range(n):
        t = i / sr
        p = t / 2.6
        freq = 140.0 + 760.0 * (p ** 1.65)
        phase1 += 2.0 * math.pi * freq / sr
        phase2 += 2.0 * math.pi * (freq * 1.98) / sr
        env = min(1.0, t * 2.2) * (1.0 - max(0.0, (t - 2.3) / 0.3))
        ignite = math.exp(-((t - 1.15) ** 2) / 0.08) * 0.55
        s = (
            0.30 * math.sin(phase1)
            + 0.14 * math.sin(phase2)
            + (0.42 * p + ignite) * n_lo[i] * 2.6
            + 0.18 * p * n_hi[i]
        ) * env
        buf.append(s)
    write_ogg_vorbis(ASSETS / "sounds" / "jet_start.ogg", normalize(buf, 0.85), sr)

    # 2. turbofan_twin.ogg (2.2s seamless loop): high-bypass turbine hum + smooth jet efflux
    n = int(sr * 2.4)
    n_lo = lowpass_noise(n, 201, 0.045)
    n_mid = lowpass_noise(n, 202, 0.16)
    buf = []
    for i in range(n):
        t = i / sr
        hum = 0.16 * math.sin(2 * math.pi * 195.0 * t) + 0.09 * math.sin(2 * math.pi * 392.0 * t) + 0.05 * math.sin(2 * math.pi * 785.0 * t)
        buf.append(hum + 2.4 * n_lo[i] + 0.55 * n_mid[i])
    write_ogg_vorbis(ASSETS / "sounds" / "turbofan_twin.ogg", normalize(crossfade_loop(buf), 0.78), sr)

    # 3. turbofan_quad.ogg (2.2s seamless loop): deep 4-engine widebody chorus (B747-8)
    n = int(sr * 2.4)
    n_lo = lowpass_noise(n, 301, 0.032)
    n_mid = lowpass_noise(n, 302, 0.12)
    buf = []
    for i in range(n):
        t = i / sr
        chorus = (
            0.14 * math.sin(2 * math.pi * 138.0 * t)
            + 0.12 * math.sin(2 * math.pi * 141.5 * t)
            + 0.08 * math.sin(2 * math.pi * 282.0 * t)
            + 0.04 * math.sin(2 * math.pi * 560.0 * t)
        )
        buf.append(chorus + 2.9 * n_lo[i] + 0.48 * n_mid[i])
    write_ogg_vorbis(ASSETS / "sounds" / "turbofan_quad.ogg", normalize(crossfade_loop(buf), 0.80), sr)

    # 4. supersonic_jet.ogg (2.2s seamless loop): Olympus turbojet crackle & energetic roar (Concorde)
    n = int(sr * 2.4)
    n_lo = lowpass_noise(n, 401, 0.06)
    n_hi = lowpass_noise(n, 402, 0.34)
    buf = []
    for i in range(n):
        t = i / sr
        roar = 2.6 * n_lo[i] + 0.95 * n_hi[i]
        tone = 0.11 * math.sin(2 * math.pi * 240.0 * t) + 0.08 * math.sin(2 * math.pi * 484.0 * t)
        # Subtle afterburner crackle modulation
        mod = 1.0 + 0.16 * math.sin(2 * math.pi * 28.0 * t)
        buf.append((roar + tone) * mod)
    write_ogg_vorbis(ASSETS / "sounds" / "supersonic_jet.ogg", normalize(crossfade_loop(buf), 0.84), sr)

    # 5. thrust_reverser.ogg (1.0s): deep rushing reverse-thrust bucket roar
    n = int(sr * 1.0)
    n_lo = lowpass_noise(n, 501, 0.05)
    n_mid = lowpass_noise(n, 502, 0.26)
    buf = []
    for i in range(n):
        t = i / sr
        env = min(1.0, t / 0.12) * min(1.0, (1.0 - t) / 0.18)
        buf.append((3.2 * n_lo[i] + 1.15 * n_mid[i] + 0.08 * math.sin(2 * math.pi * 115.0 * t)) * env)
    write_ogg_vorbis(ASSETS / "sounds" / "thrust_reverser.ogg", normalize(buf, 0.86), sr)


# ---------------------------------------------------------------------------
# 16x16 Pixel Art Item Icons (Dual-Layer Dyeable Aircraft + 3 Modern Components)
# ---------------------------------------------------------------------------

def render_ascii(rows: List[str], pal: Dict[str, RGBA]) -> bytes:
    assert len(rows) == 16
    canvas = blank_canvas(16, 16)
    for y, row in enumerate(rows):
        assert len(row) == 16, f"Row {y} len {len(row)} != 16"
        for x, ch in enumerate(row):
            if ch != ".":
                canvas[y][x] = pal[ch]
    return encode_png(16, 16, canvas)


def generate_item_icons() -> None:
    tex_dir = ASSETS / "textures" / "item"
    tex_dir.mkdir(parents=True, exist_ok=True)
    model_dir = ASSETS / "models" / "item"
    model_dir.mkdir(parents=True, exist_ok=True)

    metal_pal = {
        "K": (24, 28, 34, 255),
        "D": (66, 74, 86, 255),
        "M": (132, 142, 156, 255),
        "L": (204, 212, 224, 255),
        "W": (244, 247, 252, 255),
        "B": (46, 134, 222, 255),
        "C": (56, 189, 248, 255),
        "G": (34, 197, 94, 255),
        "A": (245, 158, 11, 255),
        "R": (239, 68, 68, 255),
    }

    components = {
        "turbofan_engine": [
            "................",
            "....KKKKKKKK....",
            "..KKLLLLLLLLKK..",
            ".KLMMDDDDDDMMLK.",
            ".KMDDKLLLLKDDMK.",
            "KMDKLMDDDDMLKDMK",
            "KMDKMDDWWDDMKDMK",
            "KMDKMDWWWWDMKDMK",
            "KMDKMDWWWWDMKDMK",
            "KMDKMDDWWDDMKDMK",
            "KMDKLMDDDDMLKDMK",
            ".KMDDKLLLLKDDMK.",
            ".KLMMDDDDDDMMLK.",
            "..KKLLLLLLLLKK..",
            "....KKKKKKKK....",
            "................",
        ],
        "composite_airframe": [
            "................",
            ".............KK.",
            "...........KKLLK",
            ".........KKLLWMK",
            ".......KKLLWWMDK",
            ".....KKLLWWWMDDK",
            "...KKLLWWWMMDK..",
            "..KLWWWWMMDDK...",
            ".KLWWBWWMDKK....",
            ".KLLBBWMKK......",
            "..KLLMMK........",
            "...KMMK.........",
            "..KMDK..........",
            ".KDDK...........",
            "..KK............",
            "................",
        ],
        "avionics_suite": [
            "................",
            ".KKKKKKKKKKKKKK.",
            ".KDDDDDDDDDDDDK.",
            ".KDKKKKKKKKKKDK.",
            ".KDKCCCDDDGGKDK.",
            ".KDKCCCDDDGGKDK.",
            ".KDKDDWWWWDDKDK.",
            ".KDKDCCCCCCDKDK.",
            ".KDKDDDDDDDDKDK.",
            ".KDKKKKKKKKKKDK.",
            ".KDRKAAKGGKCCDK.",
            ".KDDDDDDDDDDDDK.",
            ".KMMDDDDDDDDMMK.",
            ".KKKKKKKKKKKKKK.",
            "................",
            "................",
        ],
    }

    for name, rows in components.items():
        (tex_dir / f"{name}.png").write_bytes(render_ascii(rows, metal_pal))
        (model_dir / f"{name}.json").write_text(
            json.dumps({"parent": "minecraft:item/generated", "textures": {"layer0": f"{MOD_ID}:item/{name}"}}, indent=2) + "\n",
            encoding="utf-8",
        )

    # Dual-layer aircraft item icons: layer0 = fuselage/wings, layer1 = pure white livery overlay tinted by dye!
    aircraft_pal = {
        "K": (26, 30, 38, 255),
        "W": (244, 247, 252, 255),
        "L": (208, 214, 224, 255),
        "M": (148, 156, 170, 255),
        "G": (36, 56, 82, 255),
    }
    overlay_pal = {
        "T": (255, 255, 255, 255),
        "S": (228, 232, 238, 255),
    }

    aircraft_icons = {
        "gulfstream_g650": (
            [
                "............KK..",
                "...........KWWK.",
                "..........KWWGK.",
                ".........KWWWK..",
                "....KK..KWWWK...",
                "...KLLKKWWWK....",
                "..KLLLLWWWK.....",
                "...KKKLWWKK.....",
                ".....KWWKLLK....",
                "....KWWK.KLLK...",
                "...KWWK...KLLK..",
                "..KWWK.....KK...",
                ".KMMK...........",
                "KLLKK...........",
                ".KK.KK..........",
                "................",
            ],
            [
                "................",
                "................",
                "................",
                "..........TT....",
                ".........TT.....",
                "........TT......",
                ".......TT.......",
                "......TT........",
                ".....TT.........",
                "....TT..........",
                "...TT...........",
                "..TT............",
                ".TT.............",
                "TTT.............",
                "................",
                "................",
            ],
        ),
        "comac_c919": (
            [
                ".............KK.",
                "............KWWK",
                "...........KWGWK",
                "..........KWWWK.",
                "....KK...KWWWK..",
                "...KLLK.KWWWK...",
                "..KLLLLKWWWK....",
                "...KKLLWWWK.....",
                ".....KWWWLKK....",
                "....KWWWKLLLK...",
                "...KWWWK.KLLLK..",
                "..KWWWK...KLLK..",
                ".KWWWK.....KK...",
                ".KMMK...........",
                "KKLLKK..........",
                "................",
            ],
            [
                "................",
                "................",
                "................",
                "................",
                "..........T.....",
                ".........TT.....",
                "........TT......",
                ".......TT.......",
                "......TT........",
                ".....TT.........",
                "....TT..........",
                "...TT...........",
                "..TT............",
                ".TTT............",
                ".TT.............",
                "................",
            ],
        ),
        "airbus_a350_900": (
            [
                ".............KK.",
                "............KGGK",
                "...........KWWWK",
                ".........KKWWWK.",
                "...KK...KWWWWK..",
                "..KLLK.KWWWWK...",
                ".KLLLLKWWWWK....",
                "..KKLLWWWWK.....",
                "....KWWWWLKK....",
                "...KWWWWKLLLK...",
                "..KWWWWK.KLLLK..",
                ".KWWWWK...KLLLK.",
                ".KWWWK.....KLLK.",
                "KKMMK.......KK..",
                "KKLLKK..........",
                "................",
            ],
            [
                "................",
                "................",
                "................",
                "................",
                "................",
                "................",
                "................",
                "................",
                ".....TT.........",
                "....TTT.........",
                "...TTT..........",
                "..TTT...........",
                ".TTT........T...",
                ".TTT............",
                ".TT.............",
                "................",
            ],
        ),
        "boeing_747_8": (
            [
                "............KKK.",
                "...........KWWWK",
                "..........KWGWWK",
                ".........KWWWWK.",
                "..KK....KWWWWK..",
                ".KLLKK.KWWWWK...",
                "KLLLLLKWWWWK....",
                ".KKMLLWWWWK.....",
                "...KWWWWWLKK....",
                "..KWWWWWKLLLK...",
                ".KWWWWWK.KMLLK..",
                ".KWWWWK...KLLLK.",
                "KWWWWK.....KLLK.",
                "KKMMK.......KK..",
                "KKLLKK..........",
                "................",
            ],
            [
                "................",
                "................",
                "................",
                "..........TT....",
                ".........TT.....",
                "........TT......",
                ".......TT.......",
                "......TT........",
                ".....TT.........",
                "....TT..........",
                "...TT...........",
                "..TTT...........",
                ".TTT............",
                ".TTT............",
                ".TT.............",
                "................",
            ],
        ),
        "concorde": (
            [
                "..............KK",
                ".............KWK",
                "............KWWK",
                "...........KWGK.",
                "..........KWWK..",
                ".........KWWK...",
                ".......KKWWK....",
                ".....KKLLWWK....",
                "....KLLLWWWK....",
                "...KLLLLWWWK....",
                "..KLLLLWWWWK....",
                ".KLLLLWWLLWK....",
                ".KLLLWWKLLWK....",
                "..KKMMK.KLLK....",
                "..KMMK...KK.....",
                "................",
            ],
            [
                "................",
                "................",
                "................",
                "................",
                "..........T.....",
                ".........TT.....",
                "........TT......",
                ".......TT.......",
                "......TT........",
                ".....TT.........",
                "....TT..........",
                "...TT...........",
                "..TT............",
                "..TT............",
                "..TT............",
                "................",
            ],
        ),
    }

    for aid, (base_rows, over_rows) in aircraft_icons.items():
        (tex_dir / f"{aid}.png").write_bytes(render_ascii(base_rows, aircraft_pal))
        (tex_dir / f"{aid}_overlay.png").write_bytes(render_ascii(over_rows, overlay_pal))
        (model_dir / f"{aid}.json").write_text(
            json.dumps(
                {
                    "parent": "minecraft:item/generated",
                    "textures": {
                        "layer0": f"{MOD_ID}:item/{aid}",
                        "layer1": f"{MOD_ID}:item/{aid}_overlay",
                    },
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )


# ---------------------------------------------------------------------------
# Aircraft Physics, Multi-Seat Cabin, Bounding Boxes & Trails JSON
# ---------------------------------------------------------------------------

def build_passenger_progression(seats: List[Tuple[float, float, float]]) -> List[List[dict]]:
    """Immersive Aircraft expects passengerPositions[k] to list all (k+1) seat positions."""
    progression = []
    for count in range(1, len(seats) + 1):
        progression.append([{"x": round(s[0], 2), "y": round(s[1], 2), "z": round(s[2], 2)} for s in seats[:count]])
    return progression


def generate_aircraft_data() -> None:
    out_dir = DATA / "aircraft"
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Gulfstream G650 (8 seats, 9x3 cargo, agile business jet)
    g650_seats = [(0.48, 2.35, 11.2), (-0.48, 2.35, 11.2)]
    for z in (7.5, 4.2, 0.8):
        g650_seats.extend([(0.72, 2.25, z), (-0.72, 2.25, z)])

    g650_boxes = [{"width": 2.6, "height": 2.6, "x": 0.0, "y": 2.35, "z": z} for z in (12.0, 8.0, 4.0, 0.0, -4.0, -8.0, -12.0)]
    g650_boxes += [{"width": 4.2, "height": 0.9, "x": sx * x, "y": 2.1, "z": z} for sx in (1, -1) for x, z in ((4.8, -0.8), (9.6, -3.2), (13.6, -5.4))]

    g650 = {
        "properties": {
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
            "lift": 0.110,
            "rollFactor": 42.0,
            "groundPitch": 1.0,
            "wind": 0.0012,
            "mass": 5.5,
        },
        "inventorySlots": [
            {"type": "boiler", "x": 12, "y": 37},
            {"type": "upgrade", "x": 84, "y": 32},
            {"type": "upgrade", "x": 106, "y": 32},
            {"type": "upgrade", "x": 128, "y": 32},
            {"type": "upgrade", "x": 150, "y": 32},
            {"type": "inventory", "x": 8, "y": 68, "cols": 9, "rows": 3},
        ],
        "weaponMounts": [],
        "passengerPositions": build_passenger_progression(g650_seats),
        "boundingBoxes": g650_boxes,
        "trails": [
            {"x": 2.2, "y": 3.1, "z": -11.2, "size": 0.45, "rotate": 0.0, "gray": 0.95, "length": 55},
            {"x": -2.2, "y": 3.1, "z": -11.2, "size": 0.45, "rotate": 0.0, "gray": 0.95, "length": 55},
            {"x": 15.2, "y": 4.2, "z": -6.6, "size": 0.16, "rotate": 0.0, "gray": 1.0, "length": 36},
            {"x": -15.2, "y": 4.2, "z": -6.6, "size": 0.16, "rotate": 0.0, "gray": 1.0, "length": 36},
        ],
    }

    # 2. COMAC C919 (14 seats, 9x4 cargo, narrowbody workhorse)
    c919_seats = [(0.62, 3.2, 15.2), (-0.62, 3.2, 15.2)]
    for z in (10.5, 6.5, 2.5, -1.5, -5.5, -9.5):
        c919_seats.extend([(1.15, 3.05, z), (-1.15, 3.05, z)])

    c919_boxes = [{"width": 3.8, "height": 3.8, "x": 0.0, "y": 3.15, "z": z} for z in (16.0, 11.0, 6.0, 1.0, -4.0, -9.0, -14.0, -18.0)]
    c919_boxes += [{"width": 5.0, "height": 1.1, "x": sx * x, "y": 2.7, "z": z} for sx in (1, -1) for x, z in ((5.8, -0.5), (11.4, -3.0), (16.0, -5.2))]

    c919 = {
        "properties": {
            "fuel": 10.5,
            "durability": 8.0,
            "yawSpeed": 1.20,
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
        "inventorySlots": [
            {"type": "boiler", "x": 12, "y": 37},
            {"type": "upgrade", "x": 84, "y": 32},
            {"type": "upgrade", "x": 106, "y": 32},
            {"type": "upgrade", "x": 128, "y": 32},
            {"type": "upgrade", "x": 150, "y": 32},
            {"type": "inventory", "x": 8, "y": 68, "cols": 9, "rows": 4},
        ],
        "weaponMounts": [],
        "passengerPositions": build_passenger_progression(c919_seats),
        "boundingBoxes": c919_boxes,
        "trails": [
            {"x": 5.6, "y": 1.9, "z": 0.4, "size": 0.65, "rotate": 0.0, "gray": 0.95, "length": 60},
            {"x": -5.6, "y": 1.9, "z": 0.4, "size": 0.65, "rotate": 0.0, "gray": 0.95, "length": 60},
            {"x": 17.9, "y": 5.7, "z": -6.8, "size": 0.18, "rotate": 0.0, "gray": 1.0, "length": 42},
            {"x": -17.9, "y": 5.7, "z": -6.8, "size": 0.18, "rotate": 0.0, "gray": 1.0, "length": 42},
        ],
    }

    # 3. Airbus A350-900 (20 seats, 9x4 + 2x8x2 = 68 cargo, long-range widebody)
    a350_seats = [(0.75, 4.75, 27.0), (-0.75, 4.75, 27.0)]
    for z in (19.0, 13.5, 8.0, 2.5, -3.0, -8.5):
        a350_seats.extend([(1.85, 4.45, z), (0.0, 4.45, z), (-1.85, 4.45, z)])

    a350_boxes = [{"width": 5.6, "height": 5.6, "x": 0.0, "y": 4.65, "z": z} for z in (28.0, 20.0, 12.0, 4.0, -4.0, -12.0, -20.0, -28.0)]
    a350_boxes += [{"width": 7.5, "height": 1.4, "x": sx * x, "y": 4.2, "z": z} for sx in (1, -1) for x, z in ((9.5, -0.5), (18.5, -5.5), (27.5, -10.5))]

    a350 = {
        "properties": {
            "fuel": 14.0,
            "durability": 10.5,
            "yawSpeed": 0.92,
            "pitchSpeed": 0.90,
            "engineSpeed": 0.325,
            "friction": 0.0005,
            "horizontalDecay": 0.9977,
            "verticalDecay": 0.995,
            "groundFriction": 0.994,
            "brakeFactor": 0.968,
            "pushSpeed": 0.055,
            "glideFactor": 0.115,
            "lift": 0.100,
            "rollFactor": 30.0,
            "groundPitch": 1.0,
            "wind": 0.0008,
            "mass": 11.0,
        },
        "inventorySlots": [
            {"type": "boiler", "x": 12, "y": 37},
            {"type": "upgrade", "x": 84, "y": 32},
            {"type": "upgrade", "x": 106, "y": 32},
            {"type": "upgrade", "x": 128, "y": 32},
            {"type": "upgrade", "x": 150, "y": 32},
            {"type": "inventory", "x": 8, "y": 68, "cols": 9, "rows": 4},
            {"type": "inventory", "x": -44, "y": 8, "cols": 2, "rows": 8, "boxed": True},
            {"type": "inventory", "x": 186, "y": 8, "cols": 2, "rows": 8, "boxed": True},
        ],
        "weaponMounts": [],
        "passengerPositions": build_passenger_progression(a350_seats),
        "boundingBoxes": a350_boxes,
        "trails": [
            {"x": 10.2, "y": 2.7, "z": 2.5, "size": 0.95, "rotate": 0.0, "gray": 0.95, "length": 75},
            {"x": -10.2, "y": 2.7, "z": 2.5, "size": 0.95, "rotate": 0.0, "gray": 0.95, "length": 75},
            {"x": 32.4, "y": 10.1, "z": -14.2, "size": 0.24, "rotate": 0.0, "gray": 1.0, "length": 50},
            {"x": -32.4, "y": 10.1, "z": -14.2, "size": 0.24, "rotate": 0.0, "gray": 1.0, "length": 50},
        ],
    }

    # 4. Boeing 747-8 (28 seats across upper & main deck, 9x4 + 2x10x2 = 76 cargo, 4-engine jumbo)
    b747_seats = [(0.75, 7.85, 29.2), (-0.75, 7.85, 29.2)]  # Upper-deck cockpit!
    for z in (23.0, 17.5, 12.0):  # Upper-deck business cabin (6 seats)
        b747_seats.extend([(1.1, 7.65, z), (-1.1, 7.65, z)])
    for z in (24.0, 16.0, 8.0, 0.0, -8.0):  # Main-deck 4-abreast rows (20 seats)
        b747_seats.extend([(2.1, 4.95, z), (0.75, 4.95, z), (-0.75, 4.95, z), (-2.1, 4.95, z)])

    b747_boxes = [{"width": 6.2, "height": 6.2, "x": 0.0, "y": 5.15, "z": z} for z in (32.0, 23.0, 14.0, 5.0, -4.0, -13.0, -22.0, -31.0)]
    b747_boxes += [{"width": 8.2, "height": 1.6, "x": sx * x, "y": 4.6, "z": z} for sx in (1, -1) for x, z in ((10.5, -1.0), (20.5, -7.0), (29.5, -12.5))]

    b747 = {
        "properties": {
            "fuel": 16.0,
            "durability": 12.0,
            "yawSpeed": 0.78,
            "pitchSpeed": 0.78,
            "engineSpeed": 0.315,
            "friction": 0.0005,
            "horizontalDecay": 0.9977,
            "verticalDecay": 0.995,
            "groundFriction": 0.994,
            "brakeFactor": 0.970,
            "pushSpeed": 0.055,
            "glideFactor": 0.115,
            "lift": 0.095,
            "rollFactor": 26.0,
            "groundPitch": 1.0,
            "wind": 0.0006,
            "mass": 14.0,
        },
        "inventorySlots": [
            {"type": "boiler", "x": 12, "y": 37},
            {"type": "upgrade", "x": 84, "y": 32},
            {"type": "upgrade", "x": 106, "y": 32},
            {"type": "upgrade", "x": 128, "y": 32},
            {"type": "upgrade", "x": 150, "y": 32},
            {"type": "inventory", "x": 8, "y": 68, "cols": 9, "rows": 4},
            {"type": "inventory", "x": -44, "y": 8, "cols": 2, "rows": 10, "boxed": True},
            {"type": "inventory", "x": 186, "y": 8, "cols": 2, "rows": 10, "boxed": True},
        ],
        "weaponMounts": [],
        "passengerPositions": build_passenger_progression(b747_seats),
        "boundingBoxes": b747_boxes,
        "trails": [
            {"x": 11.5, "y": 2.5, "z": 2.3, "size": 0.85, "rotate": 0.0, "gray": 0.95, "length": 80},
            {"x": -11.5, "y": 2.5, "z": 2.3, "size": 0.85, "rotate": 0.0, "gray": 0.95, "length": 80},
            {"x": 20.5, "y": 3.0, "z": -4.2, "size": 0.78, "rotate": 0.0, "gray": 0.95, "length": 80},
            {"x": -20.5, "y": 3.0, "z": -4.2, "size": 0.78, "rotate": 0.0, "gray": 0.95, "length": 80},
        ],
    }

    # 5. Concorde (12 seats, 9x2 cargo, supersonic speed king)
    concorde_seats = [(0.45, 4.35, 18.2), (-0.45, 4.35, 18.2)]
    for z in (11.0, 5.5, 0.0, -5.5, -11.0):
        concorde_seats.extend([(0.72, 4.2, z), (-0.72, 4.2, z)])

    concorde_boxes = [{"width": 3.0, "height": 3.2, "x": 0.0, "y": 4.25, "z": z} for z in (22.0, 14.0, 6.0, -2.0, -10.0, -18.0, -26.0)]
    concorde_boxes += [{"width": 5.0, "height": 0.9, "x": sx * x, "y": 3.1, "z": z} for sx in (1, -1) for x, z in ((5.5, -12.0), (10.5, -18.0))]

    concorde = {
        "properties": {
            "fuel": 13.0,
            "durability": 9.0,
            "yawSpeed": 1.18,
            "pitchSpeed": 1.12,
            "engineSpeed": 0.540,
            "friction": 0.0004,
            "horizontalDecay": 0.9980,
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
        "inventorySlots": [
            {"type": "boiler", "x": 12, "y": 37},
            {"type": "upgrade", "x": 84, "y": 32},
            {"type": "upgrade", "x": 106, "y": 32},
            {"type": "upgrade", "x": 128, "y": 32},
            {"type": "upgrade", "x": 150, "y": 32},
            {"type": "inventory", "x": 8, "y": 68, "cols": 9, "rows": 2},
        ],
        "weaponMounts": [],
        "passengerPositions": build_passenger_progression(concorde_seats),
        "boundingBoxes": concorde_boxes,
        "trails": [
            {"x": 4.2, "y": 2.55, "z": -19.2, "size": 0.55, "rotate": 0.0, "gray": 0.95, "length": 90},
            {"x": 5.8, "y": 2.55, "z": -19.2, "size": 0.55, "rotate": 0.0, "gray": 0.95, "length": 90},
            {"x": -4.2, "y": 2.55, "z": -19.2, "size": 0.55, "rotate": 0.0, "gray": 0.95, "length": 90},
            {"x": -5.8, "y": 2.55, "z": -19.2, "size": 0.55, "rotate": 0.0, "gray": 0.95, "length": 90},
        ],
    }

    for aid, payload in (
        ("gulfstream_g650", g650),
        ("comac_c919", c919),
        ("airbus_a350_900", a350),
        ("boeing_747_8", b747),
        ("concorde", concorde),
    ):
        (out_dir / f"{aid}.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


# ---------------------------------------------------------------------------
# Crafting Recipes (MC 1.21.1 `data/<modid>/recipe/` schema)
# ---------------------------------------------------------------------------

def generate_recipes() -> None:
    out_dir = DATA / "recipe"
    out_dir.mkdir(parents=True, exist_ok=True)

    recipes = {
        # 3 modern aviation crafting components
        "turbofan_engine": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["IPI", "IEI", "CBC"],
            "key": {
                "I": {"item": "minecraft:iron_block"},
                "P": {"item": "immersive_aircraft:enhanced_propeller"},
                "E": {"item": "immersive_aircraft:engine"},
                "C": {"item": "minecraft:copper_ingot"},
                "B": {"item": "minecraft:blaze_rod"},
            },
            "result": {"id": f"{MOD_ID}:turbofan_engine", "count": 1},
        },
        "composite_airframe": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["QGQ", "RHR", "III"],
            "key": {
                "Q": {"item": "minecraft:quartz_block"},
                "G": {"item": "minecraft:tinted_glass"},
                "R": {"item": "immersive_aircraft:hull_reinforcement"},
                "H": {"item": "immersive_aircraft:hull"},
                "I": {"item": "minecraft:iron_ingot"},
            },
            "result": {"id": f"{MOD_ID}:composite_airframe", "count": 2},
        },
        "avionics_suite": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["RDR", "GHU", "RCR"],
            "key": {
                "R": {"item": "minecraft:redstone"},
                "D": {"item": "minecraft:diamond"},
                "G": {"item": "immersive_aircraft:gyroscope"},
                "H": {"item": "immersive_aircraft:gyroscope_hud"},
                "U": {"item": "minecraft:glowstone_dust"},
                "C": {"item": "minecraft:comparator"},
            },
            "result": {"id": f"{MOD_ID}:avionics_suite", "count": 1},
        },
        # 5 tiered modern civil airliners
        "gulfstream_g650": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": [" A ", "CFC", "TBT"],
            "key": {
                "A": {"item": f"{MOD_ID}:avionics_suite"},
                "C": {"item": f"{MOD_ID}:composite_airframe"},
                "F": {"item": "immersive_aircraft:improved_landing_gear"},
                "T": {"item": f"{MOD_ID}:turbofan_engine"},
                "B": {"item": "immersive_aircraft:steel_boiler"},
            },
            "result": {"id": f"{MOD_ID}:gulfstream_g650", "count": 1},
        },
        "comac_c919": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CAC", "CBC", "TFT"],
            "key": {
                "A": {"item": f"{MOD_ID}:avionics_suite"},
                "C": {"item": f"{MOD_ID}:composite_airframe"},
                "B": {"item": "immersive_aircraft:steel_boiler"},
                "T": {"item": f"{MOD_ID}:turbofan_engine"},
                "F": {"item": "immersive_aircraft:improved_landing_gear"},
            },
            "result": {"id": f"{MOD_ID}:comac_c919", "count": 1},
        },
        "airbus_a350_900": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CAC", "TBT", "CFC"],
            "key": {
                "A": {"item": f"{MOD_ID}:avionics_suite"},
                "C": {"item": f"{MOD_ID}:composite_airframe"},
                "B": {"item": "immersive_aircraft:steel_boiler"},
                "T": {"item": f"{MOD_ID}:turbofan_engine"},
                "F": {"item": "minecraft:diamond_block"},
            },
            "result": {"id": f"{MOD_ID}:airbus_a350_900", "count": 1},
        },
        "boeing_747_8": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": ["CAC", "TBT", "TCT"],
            "key": {
                "A": {"item": f"{MOD_ID}:avionics_suite"},
                "C": {"item": f"{MOD_ID}:composite_airframe"},
                "B": {"item": "immersive_aircraft:steel_boiler"},
                "T": {"item": f"{MOD_ID}:turbofan_engine"},
            },
            "result": {"id": f"{MOD_ID}:boeing_747_8", "count": 1},
        },
        "concorde": {
            "type": "minecraft:crafting_shaped",
            "category": "misc",
            "pattern": [" A ", "TCT", "TNT"],
            "key": {
                "A": {"item": f"{MOD_ID}:avionics_suite"},
                "C": {"item": f"{MOD_ID}:composite_airframe"},
                "T": {"item": f"{MOD_ID}:turbofan_engine"},
                "N": {"item": "immersive_aircraft:nether_engine"},
            },
            "result": {"id": f"{MOD_ID}:concorde", "count": 1},
        },
    }

    for name, data in recipes.items():
        (out_dir / f"{name}.json").write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


# ---------------------------------------------------------------------------
# sounds.json & Localization (en_us, zh_cn, zh_tw)
# ---------------------------------------------------------------------------

def generate_sounds_and_lang() -> None:
    sounds_json = {
        "jet_start": {"sounds": [f"{MOD_ID}:jet_start"]},
        "turbofan_twin": {"sounds": [f"{MOD_ID}:turbofan_twin"]},
        "turbofan_quad": {"sounds": [f"{MOD_ID}:turbofan_quad"]},
        "supersonic_jet": {"sounds": [f"{MOD_ID}:supersonic_jet"]},
        "thrust_reverser": {"sounds": [f"{MOD_ID}:thrust_reverser"]},
    }
    (ASSETS / "sounds.json").write_text(json.dumps(sounds_json, indent=2) + "\n", encoding="utf-8")

    lang_dir = ASSETS / "lang"
    lang_dir.mkdir(parents=True, exist_ok=True)

    en_us = {
        "itemGroup.modern_airliners.main": "Modern Airliners",
        "item.modern_airliners.turbofan_engine": "High-Bypass Turbofan Engine",
        "item.modern_airliners.composite_airframe": "Composite Airframe Section",
        "item.modern_airliners.avionics_suite": "Modern Glass Avionics Suite",
        "item.modern_airliners.gulfstream_g650": "Gulfstream G650",
        "item.modern_airliners.gulfstream_g650.description": "Long-range T-tail executive jet (1:1 scale, 8 seats). Agile climb and short-runway performance. Dyeable airline livery.",
        "item.modern_airliners.comac_c919": "COMAC C919",
        "item.modern_airliners.comac_c919.description": "Modern narrowbody twinjet airliner (1:1 scale, 14 seats). Balanced cruise efficiency with blended winglets and dyeable livery.",
        "item.modern_airliners.airbus_a350_900": "Airbus A350-900",
        "item.modern_airliners.airbus_a350_900.description": "Long-range widebody flagship (1:1 scale, 20 seats). Signature cockpit mask, curved sharklets, and massive twin turbofans.",
        "item.modern_airliners.boeing_747_8": "Boeing 747-8",
        "item.modern_airliners.boeing_747_8.description": "Iconic double-deck quadjet airliner (1:1 scale, 28 seats). Upper-deck hump, 4 turbofans, and maximum cargo capacity.",
        "item.modern_airliners.concorde": "Concorde",
        "item.modern_airliners.concorde.description": "Supersonic ogival delta-wing airliner (1:1 scale, 12 seats). Animated speed-linked droop nose and high-throttle afterburners.",
        "entity.modern_airliners.gulfstream_g650": "Gulfstream G650",
        "entity.modern_airliners.comac_c919": "COMAC C919",
        "entity.modern_airliners.airbus_a350_900": "Airbus A350-900",
        "entity.modern_airliners.boeing_747_8": "Boeing 747-8",
        "entity.modern_airliners.concorde": "Concorde",
    }

    zh_cn = {
        "itemGroup.modern_airliners.main": "现代民航",
        "item.modern_airliners.turbofan_engine": "大涵道比涡扇引擎",
        "item.modern_airliners.composite_airframe": "复合材料机身段",
        "item.modern_airliners.avionics_suite": "现代航电系统",
        "item.modern_airliners.gulfstream_g650": "湾流 G650",
        "item.modern_airliners.gulfstream_g650.description": "远程 T 尾公务机（1:1 比例，8 座）。爬升迅猛、起降灵活，支持原版染料自定义航司涂装。",
        "item.modern_airliners.comac_c919": "中国商飞 C919",
        "item.modern_airliners.comac_c919.description": "现代窄体双发干线客机（1:1 比例，14 座）。翼梢小翼与均衡巡航手感，支持原版染料自定义涂装。",
        "item.modern_airliners.airbus_a350_900": "空客 A350-900",
        "item.modern_airliners.airbus_a350_900.description": "远程宽体双发旗舰客机（1:1 比例，20 座）。标志性墨镜驾驶舱、曲面鲨鳍小翼与超大货舱。",
        "item.modern_airliners.boeing_747_8": "波音 747-8",
        "item.modern_airliners.boeing_747_8.description": "传奇双层四发巨无霸客机（1:1 比例，28 座）。经典上层鹅头客舱、四发涡扇与最大载货空间。",
        "item.modern_airliners.concorde": "协和号超音速客机",
        "item.modern_airliners.concorde.description": "超音速 S 形三角翼客机（1:1 比例，12 座）。配备速度联动下垂机头动画与高推力加力尾焰。",
        "entity.modern_airliners.gulfstream_g650": "湾流 G650",
        "entity.modern_airliners.comac_c919": "中国商飞 C919",
        "entity.modern_airliners.airbus_a350_900": "空客 A350-900",
        "entity.modern_airliners.boeing_747_8": "波音 747-8",
        "entity.modern_airliners.concorde": "协和号超音速客机",
    }

    zh_tw = {
        "itemGroup.modern_airliners.main": "現代民航",
        "item.modern_airliners.turbofan_engine": "大涵道比渦扇引擎",
        "item.modern_airliners.composite_airframe": "複合材料機身段",
        "item.modern_airliners.avionics_suite": "現代航電系統",
        "item.modern_airliners.gulfstream_g650": "灣流 G650",
        "item.modern_airliners.gulfstream_g650.description": "遠程 T 尾商務噴射機（1:1 比例，8 座）。爬升迅猛、起降靈活，支援原版染料自訂航司塗裝。",
        "item.modern_airliners.comac_c919": "中國商飛 C919",
        "item.modern_airliners.comac_c919.description": "現代窄體雙發幹線客機（1:1 比例，14 座）。融合翼梢小翼與均衡巡航手感，支援染料自訂塗裝。",
        "item.modern_airliners.airbus_a350_900": "空中巴士 A350-900",
        "item.modern_airliners.airbus_a350_900.description": "遠程寬體雙發旗艦客機（1:1 比例，20 座）。標誌性墨鏡駕駛艙、曲面翼梢小翼與超大貨艙。",
        "item.modern_airliners.boeing_747_8": "波音 747-8",
        "item.modern_airliners.boeing_747_8.description": "傳奇雙層四發巨無霸客機（1:1 比例，28 座）。經典上層客艙駝峰、四發渦扇與最大載貨空間。",
        "item.modern_airliners.concorde": "協和號超音速客機",
        "item.modern_airliners.concorde.description": "超音速三角翼客機（1:1 比例，12 座）。配備速度聯動下垂機鼻動畫與高推力後燃器尾焰。",
        "entity.modern_airliners.gulfstream_g650": "灣流 G650",
        "entity.modern_airliners.comac_c919": "中國商飛 C919",
        "entity.modern_airliners.airbus_a350_900": "空中巴士 A350-900",
        "entity.modern_airliners.boeing_747_8": "波音 747-8",
        "entity.modern_airliners.concorde": "協和號超音速客機",
    }

    for fname, mapping in (("en_us.json", en_us), ("zh_cn.json", zh_cn), ("zh_tw.json", zh_tw)):
        (lang_dir / fname).write_text(json.dumps(mapping, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


# ---------------------------------------------------------------------------
# Main Entrypoint
# ---------------------------------------------------------------------------

AIRCRAFT_MODULES = [
    "gulfstream_g650",
    "comac_c919",
    "airbus_a350_900",
    "boeing_747_8",
    "concorde",
]


def main() -> None:
    (ASSETS / "objects").mkdir(parents=True, exist_ok=True)
    (ASSETS / "textures" / "entity").mkdir(parents=True, exist_ok=True)

    built_aircraft = 0
    for aid in AIRCRAFT_MODULES:
        mod_name = f"tools.aircraft.{aid}"
        try:
            mod = importlib.import_module(mod_name)
        except ModuleNotFoundError as exc:
            if exc.name == mod_name or (exc.name and exc.name.startswith("tools.aircraft")):
                print(f"Skipping {aid}: module '{mod_name}' not implemented yet.")
                continue
            raise
        res = mod.build()
        built_aircraft += 1
        print(f"Built {aid} via {mod_name}.build() -> {res}")

    synthesize_jet_sounds()
    print("Generated 5 synthesized Ogg Vorbis jet audio files.")
    generate_item_icons()
    print("Generated 8 item icons (5 dual-layer dyeable + 3 components) and item models.")
    if built_aircraft == 0:
        print("No modular aircraft builders found yet; keeping existing aircraft data JSONs intact.")
    generate_recipes()
    print("Generated 8 MC 1.21.1 crafting recipes.")
    generate_sounds_and_lang()
    print("Generated sounds.json and en_us/zh_cn/zh_tw localization.")


if __name__ == "__main__":
    main()
