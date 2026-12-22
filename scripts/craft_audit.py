"""Headless geometry and structure audit for stylized faceted low-poly 3D assets.

Designed for Blender's Python API (`bpy`, `bmesh`, `mathutils`).

Usage:
    blender -b --factory-startup --python-exit-code 1 --python craft_audit.py -- --self-test
    blender -b --factory-startup --python-exit-code 1 --python craft_audit.py -- \
        --input <file.glb|.gltf|.blend> --asset-class <class> \
        [--expected-dims X Y Z] [--contact-tol FLOAT] [--ground-tol FLOAT] \
        [--ground-z FLOAT] [--uv-layer NAME] [--evaluated] \
        [--allow-floating] [--no-require-materials] [--json] [--json-out PATH]

Hard failures (exit 1):
- Non-finite vertex coordinates (NaN / Inf)
- Zero-area faces (world loop-triangle area sum < 1e-7 m^2)
- Disconnected floating islands by AABB proximity (unless --allow-floating is set)
- Missing or undefined material assignments (unless --no-require-materials is set)
- Outer dimension mismatch vs --expected-dims (tolerance max(0.05 m, 5%))

Warnings (informational review prompts):
- Triangle count far outside class planning range (< 50% typical min or > 125% hero max)
- Off-axis face area (< 10%) on mechanical/architectural/vehicle classes
- Right-angle (80-100 deg) dihedral edge dominance (> 80% of non-coplanar edges)
- Single dominant connected island (> 80% of tris) on standard/large buildings & vehicles
- Material count > 8

Visual gates (`silhouette_review`, `assembly_review`, `gameplay_review`) always remain
PENDING until a human or visual review pass inspects rendered images.
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import sys
import tempfile
from collections import defaultdict
from contextlib import redirect_stderr
from typing import Dict, List, Optional, Sequence, Tuple

import bmesh
import bpy
from mathutils import Vector

# (typical_min, typical_max, hero_max)
ASSET_CLASS_RANGES: Dict[str, Tuple[int, int, int]] = {
    "small_prop": (150, 550, 1000),
    "simple_furniture": (250, 900, 1600),
    "mechanical_prop": (800, 1800, 3000),
    "simple_shelter": (700, 2000, 3500),
    "standard_building": (2000, 5000, 6500),
    "large_building": (4500, 7500, 9500),
    "vehicle": (5000, 8000, 12000),
    "rock": (100, 450, 1400),
    "tree": (300, 1500, 3500),
}

_OFF_AXIS_WARNING_CLASSES = {
    "mechanical_prop",
    "simple_shelter",
    "standard_building",
    "large_building",
    "vehicle",
}
_RIGHT_ANGLE_WARNING_CLASSES = _OFF_AXIS_WARNING_CLASSES
_DOMINANT_ISLAND_WARNING_CLASSES = {
    "standard_building",
    "large_building",
    "vehicle",
}

_MIN_FACE_AREA = 1e-7
_POS_QUANT = 10000.0  # 0.1 mm position welding key
_OFF_AXIS_DEG = 10.0
_CARDINAL_AXES = (
    Vector((1.0, 0.0, 0.0)),
    Vector((-1.0, 0.0, 0.0)),
    Vector((0.0, 1.0, 0.0)),
    Vector((0.0, -1.0, 0.0)),
    Vector((0.0, 0.0, 1.0)),
    Vector((0.0, 0.0, -1.0)),
)


class _UnionFind:
    """Simple disjoint-set structure for island connectivity checks."""

    def __init__(self, n: int) -> None:
        self.parent = list(range(n))

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[ra] = rb


def _pos_key(pt: Vector) -> Tuple[int, int, int]:
    return (
        int(round(pt.x * _POS_QUANT)),
        int(round(pt.y * _POS_QUANT)),
        int(round(pt.z * _POS_QUANT)),
    )


def _aabb_touches(
    min_a: Sequence[float],
    max_a: Sequence[float],
    min_b: Sequence[float],
    max_b: Sequence[float],
    tol: float,
) -> bool:
    return (
        min_a[0] <= max_b[0] + tol
        and min_b[0] <= max_a[0] + tol
        and min_a[1] <= max_b[1] + tol
        and min_b[1] <= max_a[1] + tol
        and min_a[2] <= max_b[2] + tol
        and min_b[2] <= max_a[2] + tol
    )


def _validate_asset_class(asset_class: str) -> str:
    key = asset_class.lower().strip()
    if key not in ASSET_CLASS_RANGES:
        valid = ", ".join(sorted(ASSET_CLASS_RANGES.keys()))
        raise ValueError(f"Unknown asset_class {asset_class!r}. Valid options: {valid}")
    return key


def _validate_non_negative_finite(value: float, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{label} must be a finite number >= 0, got {value!r}")
    fv = float(value)
    if not math.isfinite(fv) or fv < 0.0:
        raise ValueError(f"{label} must be finite and >= 0, got {value!r}")
    return fv


def _validate_positive_finite(value: float, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{label} must be a finite number > 0, got {value!r}")
    fv = float(value)
    if not math.isfinite(fv) or fv <= 0.0:
        raise ValueError(f"{label} must be finite and > 0, got {value!r}")
    return fv


def _validate_optional_finite(value: Optional[float], label: str) -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{label} must be a finite number, got {value!r}")
    fv = float(value)
    if not math.isfinite(fv):
        raise ValueError(f"{label} must be finite, got {value!r}")
    return fv


def _validate_expected_dims(expected_dims: Optional[Sequence[float]]) -> Optional[Tuple[float, float, float]]:
    if expected_dims is None:
        return None
    if len(expected_dims) != 3:
        raise ValueError(f"expected_dims must have 3 values (X, Y, Z), got {expected_dims!r}")
    return (
        _validate_positive_finite(expected_dims[0], "expected_dims[0]"),
        _validate_positive_finite(expected_dims[1], "expected_dims[1]"),
        _validate_positive_finite(expected_dims[2], "expected_dims[2]"),
    )


def _extract_mesh_data(
    objects: Sequence[bpy.types.Object],
    require_materials: bool,
    uv_layer_name: Optional[str] = None,
    use_evaluated: bool = False,
) -> Dict[str, object]:
    """Gather world-space geometry, islands, dihedral bands, UV stats, and material checks.

    Returns raw unrounded floats so threshold comparisons stay exact.
    """
    hard_failures: List[str] = []
    warnings: List[str] = []

    total_tris = 0
    total_verts = 0
    flat_faces = 0
    total_faces = 0
    zero_area_faces = 0
    non_finite_verts = 0
    has_uv = False
    compact_uv_tris = 0
    audited_uv_layers: set = set()
    total_area = 0.0
    off_axis_area = 0.0
    unique_material_names: set = set()
    missing_material_issues: List[str] = []

    bounds_min = [float("inf"), float("inf"), float("inf")]
    bounds_max = [float("-inf"), float("-inf"), float("-inf")]

    # Welded edge-to-normals map across all objects (handles split hard edges in GLB)
    edge_normals: Dict[Tuple[Tuple[int, int, int], Tuple[int, int, int]], List[Vector]] = defaultdict(list)
    islands: List[Dict[str, object]] = []

    depsgraph = bpy.context.evaluated_depsgraph_get() if use_evaluated else None
    cos_off_axis = math.cos(math.radians(_OFF_AXIS_DEG))

    for obj in objects:
        if obj.type != "MESH" or obj.data is None:
            continue

        eval_obj = obj.evaluated_get(depsgraph) if depsgraph is not None else obj
        mesh = eval_obj.to_mesh() if depsgraph is not None else obj.data
        mat_world = eval_obj.matrix_world
        # Read object-level material slots so object-linked material overrides are respected.
        slots = [slot.material for slot in eval_obj.material_slots]

        if require_materials and len(slots) == 0:
            missing_material_issues.append(f"{obj.name}: no material slots assigned")

        bm = bmesh.new()
        try:
            bm.from_mesh(mesh)
            bm.verts.ensure_lookup_table()
            bm.faces.ensure_lookup_table()

            world_pts: List[Vector] = []
            pos_keys: List[Optional[Tuple[int, int, int]]] = []
            for v in bm.verts:
                wp = mat_world @ v.co
                if not (math.isfinite(wp.x) and math.isfinite(wp.y) and math.isfinite(wp.z)):
                    non_finite_verts += 1
                    world_pts.append(Vector((0.0, 0.0, 0.0)))
                    pos_keys.append(None)
                    continue
                world_pts.append(wp)
                pos_keys.append(_pos_key(wp))
                for k in range(3):
                    val = wp[k]
                    if val < bounds_min[k]:
                        bounds_min[k] = val
                    if val > bounds_max[k]:
                        bounds_max[k] = val

            total_verts += len(bm.verts)

            # Compute loop triangles cleanly via BMesh for exact surface area & triangulation.
            tri_loops = bm.calc_loop_triangles()
            face_tri_count: Dict[int, int] = defaultdict(int)
            face_area_map: Dict[int, float] = defaultdict(float)
            face_normal_sum: Dict[int, Vector] = {}
            for tri in tri_loops:
                f_idx = tri[0].face.index
                face_tri_count[f_idx] += 1
                i0, i1, i2 = tri[0].vert.index, tri[1].vert.index, tri[2].vert.index
                if pos_keys[i0] is None or pos_keys[i1] is None or pos_keys[i2] is None:
                    continue
                p0, p1, p2 = world_pts[i0], world_pts[i1], world_pts[i2]
                cross = (p1 - p0).cross(p2 - p0)
                tri_area = cross.length * 0.5
                face_area_map[f_idx] += tri_area
                prev_n = face_normal_sum.get(f_idx)
                face_normal_sum[f_idx] = cross if prev_n is None else (prev_n + cross)
                if tri_area >= _MIN_FACE_AREA:
                    total_area += tri_area
                    tri_normal = cross.normalized()
                    if max(tri_normal.dot(ax) for ax in _CARDINAL_AXES) < cos_off_axis:
                        off_axis_area += tri_area
            total_tris += len(tri_loops)

            # Informational UV compactness check on requested or active UV layer (never mutates mesh).
            if uv_layer_name is not None:
                uv_layer = bm.loops.layers.uv.get(uv_layer_name)
            else:
                uv_layer = bm.loops.layers.uv.active
            if uv_layer is not None and any(len(f.loops) > 0 for f in bm.faces):
                has_uv = True
                audited_uv_layers.add(uv_layer.name)
                for tri in tri_loops:
                    uv0 = tri[0][uv_layer].uv
                    uv1 = tri[1][uv_layer].uv
                    uv2 = tri[2][uv_layer].uv
                    du = max(uv0[0], uv1[0], uv2[0]) - min(uv0[0], uv1[0], uv2[0])
                    dv = max(uv0[1], uv1[1], uv2[1]) - min(uv0[1], uv1[1], uv2[1])
                    if du <= 0.02 and dv <= 0.02:
                        compact_uv_tris += 1

            obj_uf = _UnionFind(len(bm.faces))
            key_to_face: Dict[Tuple[int, int, int], int] = {}
            invalid_mat_faces = 0

            for f in bm.faces:
                f_idx = f.index
                total_faces += 1
                if not f.smooth:
                    flat_faces += 1

                mi = f.material_index
                if require_materials:
                    if mi < 0 or mi >= len(slots) or slots[mi] is None:
                        invalid_mat_faces += 1
                    else:
                        unique_material_names.add(slots[mi].name)
                else:
                    if 0 <= mi < len(slots) and slots[mi] is not None:
                        unique_material_names.add(slots[mi].name)

                f_verts = list(f.verts)
                f_keys = [pos_keys[v.index] for v in f_verts]
                if any(k is None for k in f_keys):
                    continue

                for pk in f_keys:
                    assert pk is not None
                    prev_f = key_to_face.get(pk)
                    if prev_f is None:
                        key_to_face[pk] = f_idx
                    else:
                        obj_uf.union(prev_f, f_idx)

                area = face_area_map.get(f_idx, 0.0)
                if area < _MIN_FACE_AREA:
                    zero_area_faces += 1
                    continue

                n_sum = face_normal_sum.get(f_idx)
                if n_sum is None or n_sum.length <= 0.0:
                    continue
                normal = n_sum.normalized()

                n_fv = len(f_verts)
                for i in range(n_fv):
                    ka = f_keys[i]
                    kb = f_keys[(i + 1) % n_fv]
                    if ka is None or kb is None or ka == kb:
                        continue
                    ekey = (ka, kb) if ka < kb else (kb, ka)
                    edge_normals[ekey].append(normal)

            if invalid_mat_faces > 0:
                missing_material_issues.append(
                    f"{obj.name}: {invalid_mat_faces} faces reference missing/None material"
                )

            comp_data: Dict[int, Dict[str, object]] = {}
            for f in bm.faces:
                f_idx = f.index
                root = obj_uf.find(f_idx)
                entry = comp_data.get(root)
                if entry is None:
                    entry = {
                        "obj_name": obj.name,
                        "tris": 0,
                        "min": [float("inf"), float("inf"), float("inf")],
                        "max": [float("-inf"), float("-inf"), float("-inf")],
                    }
                    comp_data[root] = entry
                entry["tris"] = int(entry["tris"]) + face_tri_count.get(f_idx, 0)
                imin: List[float] = entry["min"]  # type: ignore[assignment]
                imax: List[float] = entry["max"]  # type: ignore[assignment]
                for v in f.verts:
                    if pos_keys[v.index] is None:
                        continue
                    wp = world_pts[v.index]
                    for k in range(3):
                        if wp[k] < imin[k]:
                            imin[k] = wp[k]
                        if wp[k] > imax[k]:
                            imax[k] = wp[k]

            for entry in comp_data.values():
                if int(entry["tris"]) > 0 and math.isfinite(entry["min"][0]):  # type: ignore[index]
                    islands.append(entry)
        finally:
            bm.free()
            if depsgraph is not None:
                eval_obj.to_mesh_clear()

    if non_finite_verts > 0:
        hard_failures.append(f"Non-finite vertex coordinates detected: {non_finite_verts}")
    if zero_area_faces > 0:
        hard_failures.append(f"Zero-area faces detected (< {_MIN_FACE_AREA}): {zero_area_faces}")
    if missing_material_issues:
        hard_failures.append("Missing materials: " + "; ".join(missing_material_issues))

    band_counts = {"0-5": 0, "5-80": 0, "80-100": 0, "100-180": 0}
    shared_edges = 0
    non_coplanar_edges = 0
    for normals in edge_normals.values():
        if len(normals) != 2:
            continue
        dot = max(-1.0, min(1.0, normals[0].dot(normals[1])))
        angle = math.degrees(math.acos(dot))
        shared_edges += 1
        if angle <= 5.0:
            band_counts["0-5"] += 1
        elif angle < 80.0:
            band_counts["5-80"] += 1
            non_coplanar_edges += 1
        elif angle <= 100.0:
            band_counts["80-100"] += 1
            non_coplanar_edges += 1
        else:
            band_counts["100-180"] += 1
            non_coplanar_edges += 1

    dihedral_bands_pct = {
        k: (v * 100.0 / shared_edges) if shared_edges > 0 else 0.0
        for k, v in band_counts.items()
    }
    right_angle_non_coplanar_pct = (
        (band_counts["80-100"] * 100.0 / non_coplanar_edges) if non_coplanar_edges > 0 else 0.0
    )

    if not math.isfinite(bounds_min[0]):
        bounds_min = [0.0, 0.0, 0.0]
        bounds_max = [0.0, 0.0, 0.0]

    dims = [bounds_max[i] - bounds_min[i] for i in range(3)]
    largest_island_tris = max((int(it["tris"]) for it in islands), default=0)
    largest_share = (largest_island_tris / total_tris) if total_tris > 0 else 0.0
    off_axis_pct = (off_axis_area * 100.0 / total_area) if total_area > 0.0 else 0.0
    flat_pct = (flat_faces * 100.0 / total_faces) if total_faces > 0 else 0.0
    compact_uv_tri_pct = (
        (compact_uv_tris * 100.0 / total_tris)
        if (has_uv and total_tris > 0)
        else 0.0
    )

    return {
        "triangles": total_tris,
        "vertices": total_verts,
        "faces": total_faces,
        "islands_data": islands,
        "islands": len(islands),
        "largest_island_tri_share": largest_share,
        "off_axis_area_pct": off_axis_pct,
        "dihedral_bands_pct": dihedral_bands_pct,
        "right_angle_non_coplanar_pct": right_angle_non_coplanar_pct,
        "shared_edges": shared_edges,
        "flat_face_pct": flat_pct,
        "has_uv": has_uv,
        "uv_layer_requested": uv_layer_name,
        "uv_layers_audited": sorted(audited_uv_layers),
        "compact_uv_tri_pct": compact_uv_tri_pct,
        "area_calc_method": "loop_triangles",
        "geometry_source": "evaluated" if use_evaluated else "base_mesh",
        "material_count": len(unique_material_names),
        "materials": sorted(unique_material_names),
        "bounds_min_m": bounds_min,
        "bounds_max_m": bounds_max,
        "dimensions_m": dims,
        "hard_failures": hard_failures,
        "warnings": warnings,
    }


def _evaluate_audit(
    data: Dict[str, object],
    asset_class: str,
    expected_dims: Optional[Sequence[float]],
    contact_tol: float,
    allow_floating: bool,
    ground_tol: Optional[float] = None,
    ground_z: Optional[float] = None,
) -> Dict[str, object]:
    """Apply connectivity, dimension, and class-calibrated warning gates without mutating `data`."""
    cls = _validate_asset_class(asset_class)
    c_tol = _validate_non_negative_finite(contact_tol, "contact_tol")
    g_tol = c_tol if ground_tol is None else _validate_non_negative_finite(ground_tol, "ground_tol")
    g_z_opt = _validate_optional_finite(ground_z, "ground_z")
    exp_dims = _validate_expected_dims(expected_dims)

    hard_failures: List[str] = list(data["hard_failures"])  # type: ignore[arg-type]
    warnings: List[str] = list(data["warnings"])  # type: ignore[arg-type]
    islands: List[Dict[str, object]] = list(data["islands_data"])  # type: ignore[arg-type]

    total_tris = int(data["triangles"])
    if total_tris == 0:
        hard_failures.append("No mesh triangles found to audit")

    raw_bounds_min: List[float] = list(data["bounds_min_m"])  # type: ignore[arg-type]
    raw_bounds_max: List[float] = list(data["bounds_max_m"])  # type: ignore[arg-type]
    raw_dims: List[float] = list(data["dimensions_m"])  # type: ignore[arg-type]

    # Connected island grounding / floating check (AABB proximity heuristic)
    floating_islands: Optional[int]
    floating_check_method: str
    if allow_floating:
        floating_islands = None
        floating_check_method = "SKIPPED"
    else:
        floating_check_method = "aabb_proximity"
        floating_islands = 0
        if len(islands) > 0:
            uf = _UnionFind(len(islands))
            for i in range(len(islands)):
                min_i: List[float] = islands[i]["min"]  # type: ignore[assignment]
                max_i: List[float] = islands[i]["max"]  # type: ignore[assignment]
                for j in range(i + 1, len(islands)):
                    min_j: List[float] = islands[j]["min"]  # type: ignore[assignment]
                    max_j: List[float] = islands[j]["max"]  # type: ignore[assignment]
                    if _aabb_touches(min_i, max_i, min_j, max_j, c_tol):
                        uf.union(i, j)

            effective_ground_z = raw_bounds_min[2] if g_z_opt is None else g_z_opt
            grounded_roots = {
                uf.find(i)
                for i, isl in enumerate(islands)
                if float(isl["min"][2]) <= effective_ground_z + g_tol  # type: ignore[index]
            }
            floating_list: List[str] = []
            for i, isl in enumerate(islands):
                if uf.find(i) not in grounded_roots:
                    floating_islands += 1
                    if len(floating_list) < 5:
                        floating_list.append(
                            f"{isl['obj_name']}({isl['tris']} tris, "
                            f"z={float(isl['min'][2]):.3f}..{float(isl['max'][2]):.3f})"  # type: ignore[index]
                        )
            if floating_islands > 0:
                sample = ", ".join(floating_list)
                hard_failures.append(
                    f"Disconnected floating islands detected ({floating_islands}, "
                    f"method={floating_check_method}, contact_tol={c_tol} m, "
                    f"ground_tol={g_tol} m): {sample}"
                )

    # Outer dimension verification against raw unrounded dimensions
    if exp_dims is not None:
        mismatches: List[str] = []
        for axis_name, actual, expected in zip(("X", "Y", "Z"), raw_dims, exp_dims):
            tol = max(0.05, abs(expected) * 0.05)
            if abs(actual - expected) > tol:
                mismatches.append(f"{axis_name}={actual:.3f} vs {expected:.3f} (tol {tol:.3f})")
        if mismatches:
            hard_failures.append("Outer dimension mismatch: " + ", ".join(mismatches))

    # Class-calibrated warning checks evaluated on raw unrounded values
    typ_min, _typ_max, hero_max = ASSET_CLASS_RANGES[cls]
    if total_tris > 0:
        if total_tris < typ_min * 0.5:
            warnings.append(
                f"Triangle count ({total_tris}) is below 50% of {cls} typical min ({typ_min})"
            )
        elif total_tris > hero_max * 1.25:
            warnings.append(
                f"Triangle count ({total_tris}) exceeds 125% of {cls} hero max ({hero_max})"
            )

    raw_off_axis_pct = float(data["off_axis_area_pct"])
    if cls in _OFF_AXIS_WARNING_CLASSES and raw_off_axis_pct < 10.0:
        warnings.append(
            f"Low off-axis face area ({raw_off_axis_pct:.1f}% < 10.0%) for {cls}; form may read boxy"
        )

    raw_right_angle_pct = float(data["right_angle_non_coplanar_pct"])
    if (
        cls in _RIGHT_ANGLE_WARNING_CLASSES
        and int(data["shared_edges"]) > 0
        and raw_right_angle_pct > 80.0
    ):
        warnings.append(
            f"Right-angle (80-100 deg) edges dominate non-coplanar transitions "
            f"({raw_right_angle_pct:.1f}% > 80.0%) for {cls}"
        )

    raw_largest_share = float(data["largest_island_tri_share"])
    if cls in _DOMINANT_ISLAND_WARNING_CLASSES and raw_largest_share > 0.80:
        warnings.append(
            f"Single island holds {raw_largest_share * 100.0:.1f}% (> 80.0%) of triangles for {cls}"
        )

    mat_count = int(data["material_count"])
    if mat_count > 8:
        warnings.append(
            f"High material count ({mat_count} > 8); consider consolidating palette entries"
        )

    visual_reviews = {
        "silhouette_review": "PENDING",
        "assembly_review": "PENDING",
        "gameplay_review": "PENDING",
    }
    overall_status = "FAIL" if hard_failures else "PENDING_VISUAL_REVIEW"

    raw_bands: Dict[str, float] = data["dihedral_bands_pct"]  # type: ignore[assignment]
    return {
        "scope": data.get("scope"),
        "asset_class": cls,
        "geometry_source": data["geometry_source"],
        "area_calc_method": data["area_calc_method"],
        "triangles": total_tris,
        "vertices": int(data["vertices"]),
        "faces": int(data["faces"]),
        "islands": int(data["islands"]),
        "largest_island_tri_share": round(raw_largest_share, 4),
        "off_axis_area_pct": round(raw_off_axis_pct, 2),
        "dihedral_bands_pct": {k: round(v, 2) for k, v in raw_bands.items()},
        "right_angle_non_coplanar_pct": round(raw_right_angle_pct, 2),
        "shared_edges": int(data["shared_edges"]),
        "flat_face_pct": round(float(data["flat_face_pct"]), 2),
        "has_uv": bool(data["has_uv"]),
        "uv_layer_requested": data["uv_layer_requested"],
        "uv_layers_audited": list(data["uv_layers_audited"]),  # type: ignore[arg-type]
        "compact_uv_tri_pct": round(float(data["compact_uv_tri_pct"]), 2),
        "material_count": mat_count,
        "materials": list(data["materials"]),  # type: ignore[arg-type]
        "bounds_min_m": [round(x, 4) for x in raw_bounds_min],
        "bounds_max_m": [round(x, 4) for x in raw_bounds_max],
        "dimensions_m": [round(x, 4) for x in raw_dims],
        "floating_check_method": floating_check_method,
        "floating_islands": floating_islands,
        "contact_tol_m": c_tol,
        "ground_tol_m": g_tol,
        "ground_z_m": g_z_opt,
        "hard_failures": hard_failures,
        "warnings": warnings,
        "visual_reviews": visual_reviews,
        "overall_status": overall_status,
    }


def audit_mesh(
    obj: bpy.types.Object,
    asset_class: str = "standard_building",
    expected_dims: Optional[Sequence[float]] = None,
    contact_tol: float = 0.03,
    require_materials: bool = True,
    allow_floating: bool = False,
    ground_tol: Optional[float] = None,
    ground_z: Optional[float] = None,
    uv_layer_name: Optional[str] = None,
    use_evaluated: bool = False,
) -> Dict[str, object]:
    """Audit a single Blender mesh object and return structured geometry metrics & gates."""
    if obj is None or obj.type != "MESH":
        raise ValueError("audit_mesh requires a valid MESH object")
    data = _extract_mesh_data(
        [obj],
        require_materials=require_materials,
        uv_layer_name=uv_layer_name,
        use_evaluated=use_evaluated,
    )
    data["scope"] = obj.name
    return _evaluate_audit(
        data,
        asset_class=asset_class,
        expected_dims=expected_dims,
        contact_tol=contact_tol,
        allow_floating=allow_floating,
        ground_tol=ground_tol,
        ground_z=ground_z,
    )


def audit_scene(
    objects: Optional[Sequence[bpy.types.Object]] = None,
    asset_class: str = "standard_building",
    expected_dims: Optional[Sequence[float]] = None,
    contact_tol: float = 0.03,
    require_materials: bool = True,
    allow_floating: bool = False,
    ground_tol: Optional[float] = None,
    ground_z: Optional[float] = None,
    uv_layer_name: Optional[str] = None,
    use_evaluated: bool = False,
) -> Dict[str, object]:
    """Audit all (or selected) mesh objects in the scene as a combined asset."""
    targets = (
        [o for o in bpy.context.scene.objects if o.type == "MESH"]
        if objects is None
        else [o for o in objects if o is not None and o.type == "MESH"]
    )
    data = _extract_mesh_data(
        targets,
        require_materials=require_materials,
        uv_layer_name=uv_layer_name,
        use_evaluated=use_evaluated,
    )
    data["scope"] = [o.name for o in targets]
    return _evaluate_audit(
        data,
        asset_class=asset_class,
        expected_dims=expected_dims,
        contact_tol=contact_tol,
        allow_floating=allow_floating,
        ground_tol=ground_tol,
        ground_z=ground_z,
    )


def _make_simple_material(
    name: str,
    rgba: Tuple[float, float, float, float],
    roughness: float = 0.85,
    metallic: float = 0.0,
) -> bpy.types.Material:
    existing = bpy.data.materials.get(name)
    if existing is not None:
        return existing
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = mat.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def _build_selftest_asset(shapes: object) -> bpy.types.Object:
    """Construct a grounded ~3.4 x 2.8 x 3.1 m shelter using all core shape helpers."""
    b = shapes.MeshBuilder("SelfTestShelter")

    def _rect_ring(hx: float, hy: float, z: float) -> List[Tuple[float, float, float]]:
        return [(-hx, -hy, z), (hx, -hy, z), (hx, hy, z), (-hx, hy, z)]

    # 1. add_profiled_shell: stepped masonry base plinth grounded at z = 0.0
    shapes.add_profiled_shell(
        b,
        "PlinthMat",
        [
            _rect_ring(1.55, 1.25, 0.00),
            _rect_ring(1.55, 1.25, 0.14),
            _rect_ring(1.48, 1.18, 0.21),
            _rect_ring(1.48, 1.18, 0.28),
        ],
    )

    # 2. add_clipped_box: front entry step and chamfered corner plinth guards
    shapes.add_clipped_box(
        b,
        "PlinthMat",
        center=(0.0, -1.36, 0.09),
        size=(1.24, 0.44, 0.18),
        clip=0.03,
        clip_edges="top",
    )
    for x_sign in (-1.0, 1.0):
        shapes.add_clipped_box(
            b,
            "PlinthMat",
            center=(x_sign * 1.40, -1.16, 0.22),
            size=(0.32, 0.30, 0.44),
            clip=0.035,
            clip_edges="vertical",
        )

    # 3. add_beam_between: corner posts, wall plates, and diagonal knee braces
    for x_sign in (-1.0, 1.0):
        for y_sign in (-1.0, 1.0):
            shapes.add_beam_between(
                b,
                "TimberMat",
                (x_sign * 1.34, y_sign * 1.04, 0.26),
                (x_sign * 1.34, y_sign * 1.04, 2.08),
                width=0.16,
                height=0.16,
                bevel=0.015,
            )
        shapes.add_beam_between(
            b,
            "TimberMat",
            (x_sign * 1.34, -1.14, 2.06),
            (x_sign * 1.34, 1.14, 2.06),
            width=0.16,
            height=0.16,
            up_hint=(0.0, 0.0, 1.0),
        )
        for y_sign in (-1.0, 1.0):
            shapes.add_beam_between(
                b,
                "TimberMat",
                (x_sign * 1.34, y_sign * 1.00, 1.56),
                (x_sign * 1.34, y_sign * 0.56, 2.04),
                width=0.09,
                height=0.09,
                up_hint=(1.0, 0.0, 0.0),
            )
    for y_sign in (-1.0, 1.0):
        shapes.add_beam_between(
            b,
            "TimberMat",
            (-1.42, y_sign * 1.04, 2.06),
            (1.42, y_sign * 1.04, 2.06),
            width=0.16,
            height=0.16,
            up_hint=(0.0, 0.0, 1.0),
        )

    # 4. add_recessed_panel: rear, left, right, and front infill panels
    shapes.add_recessed_panel(
        b,
        "TimberMat",
        "PanelMat",
        center=(0.0, 1.04, 1.13),
        size=(2.54, 0.14, 1.74),
        frame_width=0.09,
        recess_depth=0.05,
        face="back",
        cross_brace=True,
    )
    shapes.add_recessed_panel(
        b,
        "TimberMat",
        "PanelMat",
        center=(-1.34, 0.0, 1.13),
        size=(0.14, 1.94, 1.74),
        frame_width=0.09,
        recess_depth=0.05,
        face="left",
        cross_brace=True,
    )
    shapes.add_recessed_panel(
        b,
        "TimberMat",
        "PanelMat",
        center=(1.34, 0.0, 1.13),
        size=(0.14, 1.94, 1.74),
        frame_width=0.09,
        recess_depth=0.05,
        face="right",
        cross_brace=True,
    )
    shapes.add_recessed_panel(
        b,
        "TimberMat",
        "PanelMat",
        center=(-0.92, -1.04, 1.13),
        size=(0.72, 0.14, 1.74),
        frame_width=0.07,
        recess_depth=0.04,
        face="front",
        cross_brace=True,
    )
    shapes.add_recessed_panel(
        b,
        "TimberMat",
        "PanelMat",
        center=(0.92, -1.04, 1.13),
        size=(0.72, 0.14, 1.74),
        frame_width=0.07,
        recess_depth=0.04,
        face="front",
        cross_brace=True,
    )
    shapes.add_recessed_panel(
        b,
        "TimberMat",
        "PanelMat",
        center=(0.0, -1.04, 0.47),
        size=(1.18, 0.14, 0.42),
        frame_width=0.06,
        recess_depth=0.04,
        face="front",
    )
    shapes.add_recessed_panel(
        b,
        "TimberMat",
        "PanelMat",
        center=(0.0, -1.04, 1.91),
        size=(1.18, 0.14, 0.24),
        frame_width=0.05,
        recess_depth=0.03,
        face="front",
    )

    # 5. add_framed_opening: front service window with sill & (1, 1) mullions
    shapes.add_framed_opening(
        b,
        "TrimMat",
        "RecessMat",
        center=(0.0, -1.04, 1.24),
        width=1.18,
        height=1.12,
        depth=0.18,
        frame_width=0.08,
        sill_overhang=0.07,
        sill_thickness=0.06,
        mullions=(1, 1),
    )

    # 6. add_pitched_roof: gable roof with overhangs, fascia, and gable ends
    shapes.add_pitched_roof(
        b,
        "RoofMat",
        "TrimMat",
        center=(0.0, 0.0, 2.04),
        footprint=(2.84, 2.24),
        ridge_height=0.92,
        overhang=0.28,
        thickness=0.10,
        style="gable",
        ridge_axis="Y",
        gable_mat="PanelMat",
    )

    # 7. add_profile_sweep: eave gutters and corner downspout pipe
    gutter_profile = [
        (-0.045, 0.035),
        (-0.045, -0.035),
        (0.045, -0.035),
        (0.045, 0.035),
    ]
    eave_z = 2.04 - 0.28 * (0.92 / 1.42) + 0.03
    for x_sign in (-1.0, 1.0):
        shapes.add_profile_sweep(
            b,
            "MetalMat",
            gutter_profile,
            [(x_sign * 1.72, -1.40, eave_z), (x_sign * 1.72, 1.40, eave_z)],
            close_profile=True,
            close_path=False,
            cap_ends=True,
            up_hint=(0.0, 0.0, 1.0),
        )
    pipe_r = 0.036
    pipe_profile = [
        (math.cos(2.0 * math.pi * i / 6.0) * pipe_r, math.sin(2.0 * math.pi * i / 6.0) * pipe_r)
        for i in range(6)
    ]
    shapes.add_profile_sweep(
        b,
        "MetalMat",
        pipe_profile,
        [
            (1.72, -1.04, eave_z - 0.01),
            (1.46, -1.04, eave_z - 0.22),
            (1.46, -1.04, 0.20),
            (1.52, -1.04, 0.14),
        ],
        close_profile=True,
        close_path=False,
        cap_ends=True,
        up_hint=(0.0, 1.0, 0.0),
    )

    # 8. chamfer_selected_edges: explicit selective chamfer on a door-side curb
    curb_verts = shapes.add_clipped_box(
        b,
        "PlinthMat",
        center=(0.0, -1.16, 0.30),
        size=(1.10, 0.18, 0.14),
        clip=0.0,
        clip_edges="none",
    )
    curb_set = set(curb_verts)
    crest_edges = [
        e
        for e in b.bm.edges
        if e.is_valid
        and e.verts[0] in curb_set
        and e.verts[1] in curb_set
        and e.verts[0].co.z > 0.35
        and e.verts[1].co.z > 0.35
        and e.verts[0].co.y < -1.20
        and e.verts[1].co.y < -1.20
    ]
    shapes.chamfer_selected_edges(b.bm, crest_edges, offset=0.025, mat_index=b.mat("TrimMat"))

    # 9. add_radial_profile: roof chimney and cylindrical canister
    shapes.add_radial_profile(
        b,
        "MetalMat",
        [
            (0.20, 0.00),
            (0.20, 0.06),
            (0.11, 0.12),
            (0.11, 0.62),
            (0.14, 0.66),
            (0.10, 0.72),
            (0.21, 0.74),
            (0.00, 0.88),
        ],
        segments=8,
        center=(-0.62, 0.35, 2.34),
        cap_bottom=True,
        cap_top=False,
    )
    shapes.add_radial_profile(
        b,
        "MetalMat",
        [
            (0.10, 0.00),
            (0.105, 0.03),
            (0.105, 0.28),
            (0.085, 0.33),
            (0.038, 0.35),
            (0.038, 0.39),
            (0.044, 0.40),
            (0.00, 0.405),
        ],
        segments=8,
        center=(-0.44, -1.32, 0.175),
        cap_bottom=True,
        cap_top=False,
    )

    palette = {
        "PlinthMat": (0.34, 0.32, 0.29, 1.0),
        "TimberMat": (0.28, 0.19, 0.12, 1.0),
        "PanelMat": (0.42, 0.30, 0.19, 1.0),
        "RoofMat": (0.22, 0.24, 0.22, 1.0),
        "TrimMat": (0.18, 0.14, 0.11, 1.0),
        "MetalMat": (0.35, 0.36, 0.38, 1.0),
        "RecessMat": (0.08, 0.10, 0.11, 1.0),
    }
    materials = {
        mat_name: _make_simple_material(
            mat_name,
            rgba,
            roughness=0.45 if mat_name == "MetalMat" else 0.88,
            metallic=0.65 if mat_name == "MetalMat" else 0.0,
        )
        for mat_name, rgba in palette.items()
    }
    try:
        obj = b.to_object(materials=materials, recalc_normals=True)
    finally:
        b.finish()
    return obj


def _hex_to_rgb_bytes(hex_str: str) -> Tuple[int, int, int]:
    return (int(hex_str[1:3], 16), int(hex_str[3:5], 16), int(hex_str[5:7], 16))


def _run_shape_regression_checks(shapes: object) -> List[str]:
    """Run targeted regression checks covering geometry, builder, palette, and audit contracts."""
    failures: List[str] = []

    # Regression 1: add_beam_between(..., bevel > 0) assigns mat_name to 100% of faces.
    beam_b = shapes.MeshBuilder("RegBeam")
    try:
        beam_b.mat("DummyMat")
        target_idx = beam_b.mat("TargetBeamMat")
        shapes.add_beam_between(
            beam_b,
            "TargetBeamMat",
            (0.0, 0.0, 0.0),
            (0.0, 0.0, 1.5),
            width=0.16,
            height=0.16,
            bevel=0.01,
        )
        beam_b.bm.faces.ensure_lookup_table()
        total_faces = len(beam_b.bm.faces)
        target_faces = sum(1 for f in beam_b.bm.faces if f.material_index == target_idx)
        zero_faces = sum(1 for f in beam_b.bm.faces if f.material_index == 0)
        if total_faces <= 6:
            failures.append(f"beveled beam expected > 6 faces, got {total_faces}")
        if target_faces != total_faces or zero_faces != 0:
            failures.append(
                f"beveled beam material mismatch: {target_faces}/{total_faces} at index {target_idx}, "
                f"{zero_faces} left at index 0"
            )
    finally:
        beam_b.finish()

    # Regression 2: add_framed_opening(..., mullions=(2, 1)) emits all 3 horizontal sub-spans.
    open_b = shapes.MeshBuilder("RegOpening")
    try:
        mullion_idx = open_b.mat("MullionMat")
        open_b.mat("RecessMat")
        width = 1.20
        height = 1.00
        frame_width = 0.06
        inner_w = width - 2.0 * frame_width
        shapes.add_framed_opening(
            open_b,
            "MullionMat",
            "RecessMat",
            center=(0.0, 0.0, 0.0),
            width=width,
            height=height,
            depth=0.20,
            frame_width=frame_width,
            sill_overhang=0.0,
            sill_thickness=0.06,
            mullions=(2, 1),
        )
        open_b.bm.faces.ensure_lookup_table()
        visited: set = set()
        h_spans: List[Tuple[float, float]] = []
        for f in open_b.bm.faces:
            if f in visited:
                continue
            stack = [f]
            comp_faces: List[bmesh.types.BMFace] = []
            visited.add(f)
            while stack:
                cur = stack.pop()
                comp_faces.append(cur)
                for e in cur.edges:
                    for nf in e.link_faces:
                        if nf not in visited:
                            visited.add(nf)
                            stack.append(nf)
            if comp_faces[0].material_index != mullion_idx:
                continue
            xs = [v.co.x for cf in comp_faces for v in cf.verts]
            zs = [v.co.z for cf in comp_faces for v in cf.verts]
            x0, x1 = min(xs), max(xs)
            z0, z1 = min(zs), max(zs)
            if (z1 - z0) < 0.05 and (x1 - x0) > (z1 - z0) and abs((z0 + z1) * 0.5) < 0.05:
                h_spans.append((x0, x1))

        h_spans.sort(key=lambda s: s[0])
        if len(h_spans) != 3:
            failures.append(
                f"mullions=(2, 1) expected 3 horizontal sub-spans, got {len(h_spans)}: {h_spans}"
            )
        else:
            left_edge = -inner_w * 0.5
            right_edge = inner_w * 0.5
            if abs(h_spans[0][0] - left_edge) > 1e-4 or (h_spans[0][1] - h_spans[0][0]) <= 0.01:
                failures.append(f"leftmost horizontal mullion span invalid: {h_spans[0]}")
            if any((x1 - x0) <= 0.01 for x0, x1 in h_spans):
                failures.append(f"horizontal mullion span has width <= 0.01: {h_spans}")
            if any(h_spans[i][1] >= h_spans[i + 1][0] for i in range(len(h_spans) - 1)):
                failures.append(f"horizontal mullion spans overlap: {h_spans}")
            if abs(h_spans[-1][1] - right_edge) > 1e-4:
                failures.append(f"rightmost horizontal mullion span invalid: {h_spans[-1]}")
    finally:
        open_b.finish()

    # Regression 3: straight collinear add_profile_sweep must preserve right-handed frames (no twist/flip).
    sweep_b = shapes.MeshBuilder("RegCollinearSweep")
    try:
        # Asymmetric L-shape cross-section makes any frame flip unmistakable.
        asym_profile = [
            (-0.10, -0.05),
            (0.20, -0.05),
            (0.20, 0.02),
            (0.00, 0.02),
            (0.00, 0.15),
            (-0.10, 0.15),
        ]
        verts = shapes.add_profile_sweep(
            sweep_b,
            "SweepMat",
            asym_profile,
            [(0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (2.0, 0.0, 0.0)],
            close_profile=True,
            close_path=False,
            cap_ends=True,
            up_hint=(0.0, 0.0, 1.0),
        )
        # Partition ring vertices by X station and confirm identical (y, z) cross-sections.
        rings_by_x: Dict[int, List[Tuple[float, float]]] = defaultdict(list)
        for v in verts:
            rings_by_x[int(round(v.co.x * 100.0))].append((round(v.co.y, 5), round(v.co.z, 5)))
        if sorted(rings_by_x.keys()) != [0, 100, 200]:
            failures.append(f"collinear sweep unexpected x stations: {sorted(rings_by_x.keys())}")
        else:
            r0 = sorted(rings_by_x[0])
            r1 = sorted(rings_by_x[100])
            r2 = sorted(rings_by_x[200])
            if r0 != r1 or r1 != r2:
                failures.append(f"collinear sweep ring orientation flipped/twisted: {r0} vs {r1} vs {r2}")
        # Verify signed volume is positive (outward normals) and no face twists excessively.
        vol = sweep_b.bm.calc_volume(signed=True)
        if vol <= 0.01:
            failures.append(f"collinear sweep signed volume expected > 0.01, got {vol:.6f}")
    finally:
        sweep_b.finish()

    # Regression 4: add_framed_opening(..., backing=False, threshold=False) yields an open pass-through.
    pass_b = shapes.MeshBuilder("RegPassThrough")
    try:
        frame_idx = pass_b.mat("FrameMat")
        recess_idx = pass_b.mat("RecessMat")
        shapes.add_framed_opening(
            pass_b,
            "FrameMat",
            "RecessMat",
            center=(0.0, 0.0, 0.0),
            width=1.0,
            height=2.0,
            depth=0.20,
            frame_width=0.08,
            sill_overhang=0.05,
            sill_thickness=0.05,
            backing=False,
            threshold=False,
        )
        recess_faces = [f for f in pass_b.bm.faces if f.material_index == recess_idx]
        if recess_faces:
            failures.append(f"pass-through opening created {len(recess_faces)} backing faces")
        # No face should sit across the bottom center (z near -1.0, |x| < 0.4).
        sill_hits = [
            f
            for f in pass_b.bm.faces
            if f.material_index == frame_idx
            and all(abs(v.co.x) < 0.45 for v in f.verts)
            and all(v.co.z < -0.5 for v in f.verts)
        ]
        if sill_hits:
            failures.append(f"pass-through opening unexpectedly created threshold geometry ({len(sill_hits)} faces)")
        if len(pass_b.bm.faces) != 18:
            # 3 boxes (lintel + 2 jambs) * 6 faces each
            failures.append(f"pass-through opening expected 18 faces (3 members), got {len(pass_b.bm.faces)}")
    finally:
        pass_b.finish()

    # Regression 5: add_recessed_panel(..., cross_brace=True) brace stays strictly within panel depth.
    panel_cases = [
        ("front", (1.20, 0.16, 1.00), 1, -0.08, 0.08),
        ("back", (1.20, 0.16, 1.00), 1, -0.08, 0.08),
        ("left", (0.16, 1.20, 1.00), 0, -0.08, 0.08),
        ("right", (0.16, 1.20, 1.00), 0, -0.08, 0.08),
        ("top", (1.20, 1.00, 0.16), 2, -0.08, 0.08),
        ("bottom", (1.20, 1.00, 0.16), 2, -0.08, 0.08),
    ]
    for face_name, p_size, depth_axis, d_min, d_max in panel_cases:
        panel_b = shapes.MeshBuilder(f"RegPanel_{face_name}")
        try:
            shapes.add_recessed_panel(
                panel_b,
                "FrameMat",
                "PanelMat",
                center=(0.0, 0.0, 0.0),
                size=p_size,
                frame_width=0.06,
                recess_depth=0.05,
                face=face_name,
                cross_brace=True,
            )
            coords = [v.co[depth_axis] for v in panel_b.bm.verts]
            actual_min, actual_max = min(coords), max(coords)
            if actual_min < d_min - 1e-4 or actual_max > d_max + 1e-4:
                failures.append(
                    f"recessed panel face={face_name!r} protruded past depth bounds "
                    f"[{d_min}, {d_max}]: got [{actual_min:.4f}, {actual_max:.4f}]"
                )
        finally:
            panel_b.finish()

    # Regression 6: raw BMesh rejects string mat names; negative radius rejected; allow_floating reports None/SKIPPED.
    raw_bm = bmesh.new()
    try:
        try:
            shapes.add_clipped_box(raw_bm, "Wood", (0.0, 0.0, 0.0), (1.0, 1.0, 1.0))
            failures.append("raw BMesh accepted string material name instead of raising TypeError")
        except TypeError:
            pass
        try:
            shapes.add_radial_profile(raw_bm, 0, [(-0.1, 0.0), (0.2, 1.0)])
            failures.append("add_radial_profile accepted negative radius instead of raising ValueError")
        except ValueError:
            pass
    finally:
        raw_bm.free()

    # Regression 7: assign_palette_uv(..., collapse=False) maps an n-gon cleanly inside the inset cell.
    ngon_bm = bmesh.new()
    try:
        ring = [
            ngon_bm.verts.new((math.cos(2.0 * math.pi * i / 6.0), math.sin(2.0 * math.pi * i / 6.0), 0.0))
            for i in range(6)
        ]
        f = ngon_bm.faces.new(ring)
        shapes.assign_palette_uv(ngon_bm, [f], cell_col=1, cell_row=0, grid_cols=4, grid_rows=4, inset=0.2, collapse=False)
        uv_layer = ngon_bm.loops.layers.uv.get("UVMap")
        uvs = [(round(lp[uv_layer].uv[0], 6), round(lp[uv_layer].uv[1], 6)) for lp in f.loops]
        if len(set(uvs)) != 6:
            failures.append(f"non-collapsed n-gon UV expected 6 unique UVs, got {len(set(uvs))}: {uvs}")
        # Cell (1, 0) in 4x4 grid has u in [0.25, 0.50], v in [0.75, 1.00].
        if any(not (0.25 <= u <= 0.50 and 0.75 <= v <= 1.00) for u, v in uvs):
            failures.append(f"non-collapsed n-gon UV escaped cell (1, 0): {uvs}")
    finally:
        ngon_bm.free()

    # Rotate exactly 90 degrees around X after caching the original cap normals.
    profile = bmesh.new()
    try:
        shapes.add_radial_profile(profile, 0, [(1.0, 0.0), (1.0, 1.0)], segments=6)
        profile.normal_update()
        for vert in profile.verts:
            x, y, z = vert.co
            vert.co = (x, -z, y)
        caps = [face for face in profile.faces if len(face.loops) == 6]
        if len(caps) != 2:
            failures.append("Expected two hexagonal profile caps")
        shapes.assign_palette_uv(profile, caps, 0, 0, collapse=False)
        layer = profile.loops.layers.uv["UVMap"]
        for cap in caps:
            coords = [loop[layer].uv.copy() for loop in cap.loops]
            area2 = sum(a.cross(b) for a, b in zip(coords, coords[1:] + coords[:1]))
            if abs(area2) < 1e-8:
                failures.append("Rotated hexagonal cap UVs collapsed to a line or point")
    finally:
        profile.free()

    # Regression 8: palette atlas custom UV layer, overwrite guard, GLB round-trip, and exact PNG pixel colors.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with tempfile.TemporaryDirectory(prefix="craft_atlas_selftest_") as tmpdir:
        atlas_png = os.path.join(tmpdir, "test_atlas.png")
        atlas_glb = os.path.join(tmpdir, "test_atlas.glb")
        hex_00 = "#D94A38"
        hex_10 = "#4A90D9"
        atlas_colors = {
            (0, 0): hex_00,
            (1, 0): hex_10,
            (0, 1): "#48A860",
            (3, 3): "#E0B642",
        }

        # Verify overwrite guard protects unrelated existing materials.
        foreign_mat = bpy.data.materials.new(name="ForeignMat")
        try:
            shapes.create_palette_atlas_material("ForeignMat", atlas_colors, grid_cols=4, grid_rows=4)
            failures.append("create_palette_atlas_material overwrote an unrelated material without overwrite_existing=True")
        except ValueError:
            pass
        finally:
            if foreign_mat.get("ai3d_craft_atlas"):
                failures.append("ForeignMat was tagged as atlas material on failed guard")

        if foreign_mat.node_tree is None:
            foreign_mat.use_nodes = True
        tree = foreign_mat.node_tree
        nodes_before = [node.as_pointer() for node in tree.nodes]
        links_before = [link.as_pointer() for link in tree.links]
        image_count = len(bpy.data.images)
        try:
            shapes.create_palette_atlas_material(
                foreign_mat.name, atlas_colors, overwrite_existing=True,
                interpolation="bad", save_path=atlas_png,
            )
            failures.append("Invalid atlas interpolation was accepted")
        except ValueError as exc:
            if "interpolation" not in str(exc):
                failures.append(f"Unexpected atlas validation error: {exc}")
        if (
            not nodes_before or not links_before
            or nodes_before != [node.as_pointer() for node in tree.nodes]
            or links_before != [link.as_pointer() for link in tree.links]
            or "ai3d_craft_atlas" in foreign_mat
            or len(bpy.data.images) != image_count or os.path.exists(atlas_png)
        ):
            failures.append("Invalid interpolation modified the material or created an image")

        custom_uv = "AtlasUV"
        mat = shapes.create_palette_atlas_material(
            "TestAtlasMat",
            atlas_colors,
            grid_cols=4,
            grid_rows=4,
            cell_px=16,
            roughness=0.85,
            metallic=0.0,
            interpolation="Closest",
            save_path=atlas_png,
            uv_layer_name=custom_uv,
        )
        if not os.path.isfile(atlas_png):
            failures.append(f"palette atlas PNG was not saved at {atlas_png}")

        # Verify ShaderNodeUVMap is wired with custom_uv -> CraftAtlasTex -> CraftAtlasBSDF -> output.
        uv_node = mat.node_tree.nodes.get("CraftAtlasUV")
        tex_node = mat.node_tree.nodes.get("CraftAtlasTex")
        bsdf_node = mat.node_tree.nodes.get("CraftAtlasBSDF")
        out_node = next((n for n in mat.node_tree.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if uv_node is None or uv_node.uv_map != custom_uv:
            failures.append(f"expected CraftAtlasUV wired to {custom_uv!r}, got {uv_node}")
        if tex_node is None or not tex_node.inputs["Vector"].is_linked:
            failures.append("expected CraftAtlasTex Vector input linked to CraftAtlasUV")
        if bsdf_node is None or out_node is None or not out_node.inputs["Surface"].is_linked:
            failures.append("expected CraftAtlasBSDF linked to material output Surface")

        # Reload saved PNG and verify exact sampled sRGB colors at (0, 0) and (1, 0).
        reloaded = bpy.data.images.load(atlas_png, check_existing=False)
        try:
            w, h = reloaded.size[0], reloaded.size[1]
            px = list(reloaded.pixels)

            def _sample_cell(col: int, row: int) -> Tuple[int, int, int]:
                cx = col * 16 + 8
                cy = (4 - 1 - row) * 16 + 8
                off = (cy * w + cx) * 4
                return (
                    int(round(px[off] * 255.0)),
                    int(round(px[off + 1] * 255.0)),
                    int(round(px[off + 2] * 255.0)),
                )

            got_00 = _sample_cell(0, 0)
            exp_00 = _hex_to_rgb_bytes(hex_00)
            if any(abs(a - b) > 1 for a, b in zip(got_00, exp_00)):
                failures.append(f"atlas cell (0, 0) color mismatch: expected {exp_00}, got {got_00}")

            got_10 = _sample_cell(1, 0)
            exp_10 = _hex_to_rgb_bytes(hex_10)
            if any(abs(a - b) > 1 for a, b in zip(got_10, exp_10)):
                failures.append(f"atlas cell (1, 0) color mismatch: expected {exp_10}, got {got_10}")
        finally:
            bpy.data.images.remove(reloaded)

        # Build cube with an unrelated default "UVMap" (full 0..1) AND compact "AtlasUV".
        atlas_bm = bmesh.new()
        try:
            bmesh.ops.create_cube(atlas_bm, size=1.0)
            atlas_bm.faces.ensure_lookup_table()
            dummy_uv = atlas_bm.loops.layers.uv.new("UVMap")
            quad_uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
            cells = [(0, 0), (1, 0), (0, 1), (3, 3)]
            for idx, f in enumerate(atlas_bm.faces):
                f.material_index = 0
                f.smooth = False
                for lp_i, lp in enumerate(f.loops):
                    lp[dummy_uv].uv = quad_uvs[lp_i % 4]
                col, row = cells[idx % len(cells)]
                shapes.assign_palette_uv(
                    atlas_bm,
                    [f],
                    col,
                    row,
                    grid_cols=4,
                    grid_rows=4,
                    collapse=True,
                    uv_layer_name=custom_uv,
                )
            atlas_mesh = bpy.data.meshes.new("TestAtlasCube")
            atlas_bm.to_mesh(atlas_mesh)
        finally:
            atlas_bm.free()

        atlas_mesh.materials.append(mat)
        atlas_obj = bpy.data.objects.new("TestAtlasCube", atlas_mesh)
        bpy.context.collection.objects.link(atlas_obj)

        # Auditing with explicit uv_layer_name must read AtlasUV (100% compact), NOT UVMap (0%).
        in_scene_custom = audit_mesh(atlas_obj, asset_class="small_prop", uv_layer_name=custom_uv)
        if in_scene_custom["compact_uv_tri_pct"] != 100.0:
            failures.append(
                f"custom UV layer audit expected 100.0% compact tris, got {in_scene_custom['compact_uv_tri_pct']}"
            )
        # Auditing with allow_floating=True must report floating_islands=None and method="SKIPPED".
        skipped_report = audit_mesh(atlas_obj, asset_class="small_prop", allow_floating=True)
        if skipped_report["floating_islands"] is not None or skipped_report["floating_check_method"] != "SKIPPED":
            failures.append(
                f"allow_floating expected (None, 'SKIPPED'), got "
                f"({skipped_report['floating_islands']}, {skipped_report['floating_check_method']!r})"
            )

        # Remove dummy UVMap and make AtlasUV active so GLB carries the single palette UV cleanly.
        atlas_mesh.uv_layers.remove(atlas_mesh.uv_layers["UVMap"])
        atlas_mesh.uv_layers[custom_uv].active = True
        atlas_mesh.uv_layers[custom_uv].active_render = True

        bpy.ops.export_scene.gltf(
            filepath=atlas_glb,
            export_format="GLB",
            export_yup=True,
            export_materials="EXPORT",
            export_apply=True,
            export_normals=True,
        )

        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=atlas_glb)
        atlas_report = audit_scene(asset_class="small_prop")
        furniture_report = audit_scene(asset_class="simple_furniture")
        parsed = _parse_cli_args(["--input", atlas_glb, "--asset-class", "simple_furniture"])
        if (parsed.asset_class != "simple_furniture" or "furniture" in ASSET_CLASS_RANGES
                or furniture_report["asset_class"] != parsed.asset_class or furniture_report["hard_failures"]):
            failures.append("Unexpected furniture class in CLI or scene audit")

        errors = io.StringIO()
        with redirect_stderr(errors):
            try:
                _parse_cli_args(["--input", atlas_glb, "--json-out", os.path.join(tmpdir, ".", "test_atlas.glb")])
                failures.append("CLI accepted the input asset as JSON output")
            except SystemExit as exc:
                if exc.code != 2 or "--json-out must differ from --input" not in errors.getvalue():
                    failures.append(f"Unexpected JSON path error: {errors.getvalue()}")

    if atlas_report["material_count"] != 1:
        failures.append(f"palette atlas GLB expected material_count == 1, got {atlas_report['material_count']}")
    if atlas_report["has_uv"] is not True:
        failures.append(f"palette atlas GLB expected has_uv is True, got {atlas_report['has_uv']}")
    if atlas_report["compact_uv_tri_pct"] != 100.0:
        failures.append(
            f"palette atlas GLB expected compact_uv_tri_pct == 100.0, got {atlas_report['compact_uv_tri_pct']}"
        )
    if atlas_report["hard_failures"] != []:
        failures.append(f"palette atlas GLB expected hard_failures == [], got {atlas_report['hard_failures']}")

    return failures


def _run_self_test() -> int:
    script_dir = os.path.dirname(os.path.abspath(__file__))
    if script_dir not in sys.path:
        sys.path.insert(0, script_dir)
    import craft_shapes  # noqa: E402

    bpy.ops.wm.read_factory_settings(use_empty=True)
    _build_selftest_asset(craft_shapes)

    with tempfile.TemporaryDirectory(prefix="craft_audit_selftest_") as tmpdir:
        glb_path = os.path.join(tmpdir, "craft_audit_selftest.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            export_format="GLB",
            export_yup=True,
            export_materials="EXPORT",
            export_apply=True,
            export_normals=True,
        )

        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=glb_path)
        report = audit_scene(asset_class="simple_shelter")

    print(json.dumps(report, indent=2))

    expected_reviews = {
        "silhouette_review": "PENDING",
        "assembly_review": "PENDING",
        "gameplay_review": "PENDING",
    }
    checks = [
        (report["hard_failures"] == [], f"hard_failures must be empty, got {report['hard_failures']}"),
        (int(report["triangles"]) > 100, f"triangles must be > 100, got {report['triangles']}"),
        (float(report["off_axis_area_pct"]) > 10.0, f"off_axis_area_pct must be > 10.0, got {report['off_axis_area_pct']}"),
        (report["floating_check_method"] == "aabb_proximity", f"unexpected floating_check_method: {report['floating_check_method']}"),
        (report["area_calc_method"] == "loop_triangles", f"unexpected area_calc_method: {report['area_calc_method']}"),
        (report["visual_reviews"] == expected_reviews, f"unexpected visual_reviews: {report['visual_reviews']}"),
        (
            report["overall_status"] == "PENDING_VISUAL_REVIEW",
            f"overall_status must be PENDING_VISUAL_REVIEW, got {report['overall_status']}",
        ),
    ]
    failed = [msg for ok, msg in checks if not ok]
    failed.extend(_run_shape_regression_checks(craft_shapes))
    if failed:
        for msg in failed:
            print(f"[SELF-TEST FAIL] {msg}", file=sys.stderr)
        return 1

    print("[SELF-TEST OK] All core shape helpers and regressions round-tripped cleanly.")
    return 0


def _load_input_file(path: str) -> None:
    abs_path = os.path.abspath(path)
    if not os.path.isfile(abs_path):
        raise FileNotFoundError(f"Input file not found: {abs_path}")
    ext = os.path.splitext(abs_path)[1].lower()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=abs_path)
    elif ext == ".blend":
        bpy.ops.wm.open_mainfile(filepath=abs_path)
    else:
        raise ValueError(f"Unsupported input format {ext!r}; expected .glb, .gltf, or .blend")


def _parse_cli_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Headless geometry audit for faceted low-poly assets (.glb, .gltf, .blend)."
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument(
        "--self-test",
        action="store_true",
        help="Build, export, re-import, and audit self-test assets and regressions.",
    )
    mode.add_argument(
        "--input",
        type=str,
        default=None,
        help="Path to a .glb, .gltf, or .blend file.",
    )
    parser.add_argument(
        "--asset-class",
        type=str,
        default="standard_building",
        choices=sorted(ASSET_CLASS_RANGES.keys()),
        help="Asset density & proportion class.",
    )
    parser.add_argument(
        "--expected-dims",
        type=float,
        nargs=3,
        metavar=("X", "Y", "Z"),
        default=None,
        help="Expected scene-space outer dimensions in metres (X Y Z).",
    )
    parser.add_argument(
        "--contact-tol",
        type=float,
        default=0.03,
        help="AABB contact tolerance in metres for island connectivity (default: 0.03).",
    )
    parser.add_argument(
        "--ground-tol",
        type=float,
        default=None,
        help="Ground-plane contact tolerance in metres (defaults to --contact-tol).",
    )
    parser.add_argument(
        "--ground-z",
        type=float,
        default=None,
        help="Explicit ground elevation in metres (defaults to lowest mesh vertex Z).",
    )
    parser.add_argument(
        "--uv-layer",
        type=str,
        default=None,
        help="UV layer name to audit for compactness (defaults to active UV layer).",
    )
    parser.add_argument(
        "--evaluated",
        action="store_true",
        help="Audit evaluated geometry (modifiers applied via depsgraph) instead of base mesh.",
    )
    parser.add_argument(
        "--allow-floating",
        action="store_true",
        help="Skip disconnected floating-island checks (reports floating_islands as null).",
    )
    parser.add_argument(
        "--no-require-materials",
        action="store_true",
        help="Allow meshes with missing or empty material slots.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit JSON report only (without the summary prefix line).",
    )
    parser.add_argument(
        "--json-out",
        type=str,
        default=None,
        help="Write clean valid JSON report directly to PATH (recommended for automation).",
    )
    args = parser.parse_args(list(argv))
    if args.input and args.json_out and os.path.realpath(args.input) == os.path.realpath(args.json_out):
        parser.error("--json-out must differ from --input")
    return args


def main(argv: Optional[Sequence[str]] = None) -> int:
    raw = list(sys.argv if argv is None else argv)
    if "--" in raw:
        cli_args = raw[raw.index("--") + 1 :]
    else:
        cli_args = raw[1:] if argv is None else raw

    args = _parse_cli_args(cli_args)
    if args.self_test:
        return _run_self_test()

    # Validate numeric CLI flags strictly before loading files.
    _validate_non_negative_finite(args.contact_tol, "--contact-tol")
    if args.ground_tol is not None:
        _validate_non_negative_finite(args.ground_tol, "--ground-tol")
    _validate_optional_finite(args.ground_z, "--ground-z")
    _validate_expected_dims(args.expected_dims)

    _load_input_file(args.input)
    report = audit_scene(
        asset_class=args.asset_class,
        expected_dims=args.expected_dims,
        contact_tol=args.contact_tol,
        require_materials=not args.no_require_materials,
        allow_floating=args.allow_floating,
        ground_tol=args.ground_tol,
        ground_z=args.ground_z,
        uv_layer_name=args.uv_layer,
        use_evaluated=args.evaluated,
    )

    payload = json.dumps(report, indent=2)
    if args.json_out:
        out_path = os.path.abspath(args.json_out)
        out_dir = os.path.dirname(out_path)
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as fh:
            fh.write(payload + "\n")

    if args.json:
        print(payload)
    else:
        print(
            f"[AUDIT] {args.asset_class} | tris={report['triangles']} verts={report['vertices']} "
            f"islands={report['islands']} off_axis={report['off_axis_area_pct']}% "
            f"status={report['overall_status']}"
        )
        print(payload)

    return 1 if report["hard_failures"] else 0


if __name__ == "__main__":
    sys.exit(main())
