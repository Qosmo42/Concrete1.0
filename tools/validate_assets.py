#!/usr/bin/env python3
"""Strict asset validator for Modern Airliners."""

from __future__ import annotations

import json
import math
import re
import struct
from pathlib import Path

MOD_ID = "modern_airliners"
ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "src" / "main" / "resources"
ASSETS = RES / "assets" / MOD_ID
DATA = RES / "data" / MOD_ID
SPEC_JAVA = ROOT / "src" / "main" / "java" / "com" / "modernairliners" / "AirlinerSpec.java"

EXPECTED_AIRCRAFT = {
    "gulfstream_g650": (12.8, 15.2, 12.8, 15.2),
    "comac_c919": (16.0, 19.0, 14.8, 17.5),
    "airbus_a350_900": (24.5, 27.5, 23.8, 26.8),
    "boeing_747_8": (28.5, 31.5, 25.5, 28.5),
    "concorde": (23.5, 26.5, 9.4, 11.4),
}

MIN_FACES = 2500
EXPECTED_TEXTURE_SIZE = (1024, 1024)


def load_camera_zooms() -> dict[str, float]:
    text = SPEC_JAVA.read_text(encoding="utf-8")
    pattern = re.compile(
        r'"([a-z0-9_]+)",\s*0x[0-9A-Fa-f]+,[^\n]*\n\s*[0-9.]+,\s*[0-9.]+,\s*[0-9.]+,\s*\n\s*([0-9.]+),'
    )
    return {aid: float(zoom) for aid, zoom in pattern.findall(text)}


def read_png_size(path: Path) -> tuple[int, int] | None:
    raw = path.read_bytes()
    if len(raw) < 24 or raw[:8] != b"\x89PNG\r\n\x1a\n" or raw[12:16] != b"IHDR":
        return None
    return struct.unpack(">II", raw[16:24])


def collect_bone_names(nodes: list, bones: set[str]) -> None:
    for node in nodes:
        if isinstance(node, dict):
            name = node.get("name")
            if name:
                bones.add(name)
            collect_bone_names(node.get("children", []), bones)


def validate() -> None:
    errors = []
    camera_zooms = load_camera_zooms()

    for aid, (min_l, max_l, min_w, max_w) in EXPECTED_AIRCRAFT.items():
        bb_path = ASSETS / "objects" / f"{aid}.bbmodel"
        if not bb_path.is_file():
            errors.append(f"Missing {bb_path}")
            continue
        bb = json.loads(bb_path.read_text(encoding="utf-8"))
        xs, ys, zs = [], [], []
        bones: set[str] = set()
        collect_bone_names(bb.get("outliner", []), bones)
        for req in ("fuselage", "glass", "cockpit_glow", "gear_nose", "gear_left", "gear_right", "rudder", "elevator_left", "elevator_right", "aileron_left", "aileron_right", "nav_lights", "strobe_lights"):
            if req not in bones:
                errors.append(f"{aid}: missing bone '{req}'")
        if aid == "concorde":
            for req in ("droop_nose", "afterburner"):
                if req not in bones:
                    errors.append(f"concorde: missing bone '{req}'")

        total_faces = 0
        for el in bb.get("elements", []):
            verts = el.get("vertices", {})
            for v in verts.values():
                xs.append(v[0] / 16.0)
                ys.append(v[1] / 16.0)
                zs.append(v[2] / 16.0)
            faces = el.get("faces", {})
            total_faces += len(faces)
            for fid, face in faces.items():
                fverts = face.get("vertices", [])
                if len(fverts) != 4:
                    errors.append(f"{aid}.{el['name']}.{fid}: face has {len(fverts)} vertices (must be 4)")
                for vid in fverts:
                    if vid not in verts:
                        errors.append(f"{aid}.{el['name']}.{fid}: missing vertex {vid}")
                    uv = face.get("uv", {}).get(vid)
                    if not uv or len(uv) != 2 or not all(math.isfinite(x) for x in uv):
                        errors.append(f"{aid}.{el['name']}.{fid}: invalid UV for {vid}")

        length = max(zs) - min(zs)
        wingspan = max(xs) - min(xs)
        min_y = min(ys)
        min_z = min(zs)
        print(f"  {aid:16s}: L={length:5.1f}m  W={wingspan:5.1f}m  H={max(ys):4.1f}m  minY={min_y:+.2f}m  faces={total_faces:4d}  bones={len(bones)}")
        if total_faces < MIN_FACES:
            errors.append(f"{aid}: total quad faces {total_faces} < {MIN_FACES}")
        if not (min_l <= length <= max_l):
            errors.append(f"{aid}: length {length:.2f}m outside [{min_l}, {max_l}]")
        if not (min_w <= wingspan <= max_w):
            errors.append(f"{aid}: wingspan {wingspan:.2f}m outside [{min_w}, {max_w}]")
        if abs(min_y) > 0.35:
            errors.append(f"{aid}: lowest tire minY={min_y:.2f}m not touching ground (0.0)")

        tex_path = ASSETS / "textures" / "entity" / f"{aid}.png"
        if not tex_path.is_file():
            errors.append(f"{aid}: missing texture {tex_path}")
        else:
            size = read_png_size(tex_path)
            if size != EXPECTED_TEXTURE_SIZE:
                errors.append(f"{aid}: texture size {size} != {EXPECTED_TEXTURE_SIZE}")

        # Check flight JSON
        data_path = DATA / "aircraft" / f"{aid}.json"
        cfg = json.loads(data_path.read_text(encoding="utf-8"))
        for slot in cfg.get("inventorySlots", []):
            if slot.get("type") == "weapon":
                errors.append(f"{aid}: unexpected weapon slot in civilian airliner")

        pilot_z = cfg["passengerPositions"][0][0]["z"]
        min_zoom = (pilot_z - min_z) + 8.0
        zoom = camera_zooms.get(aid)
        if zoom is None:
            errors.append(f"{aid}: could not parse cameraZoom from {SPEC_JAVA}")
        elif zoom < min_zoom:
            errors.append(f"{aid}: cameraZoom {zoom:.2f} < required {min_zoom:.2f} ((pilotZ={pilot_z:.2f} - tailMinZ={min_z:.2f}) + 8.0)")

    for sound in ("jet_start", "turbofan_twin", "turbofan_quad", "supersonic_jet", "thrust_reverser"):
        sp = ASSETS / "sounds" / f"{sound}.ogg"
        if not sp.is_file():
            errors.append(f"Missing sound {sp}")
        else:
            raw = sp.read_bytes()
            if not raw.startswith(b"OggS") or len(raw) < 1000:
                errors.append(f"Invalid Ogg Vorbis file {sp} ({len(raw)} bytes)")

    langs = [json.loads((ASSETS / "lang" / f"{lc}.json").read_text(encoding="utf-8")) for lc in ("en_us", "zh_cn", "zh_tw")]
    if not (langs[0].keys() == langs[1].keys() == langs[2].keys()):
        errors.append("Lang file key mismatch across en_us/zh_cn/zh_tw")

    if errors:
        print("VALIDATION FAILED:")
        for err in errors:
            print("  -", err)
        raise SystemExit(1)
    print("ALL ASSET VALIDATION CHECKS PASSED!")


if __name__ == "__main__":
    validate()
