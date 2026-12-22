"""Headless geometry helpers for constructing stylized faceted low-poly 3D assets.

Designed for Blender's Python API (`bpy`, `bmesh`, `mathutils`).

Local coordinate contract:
- 1 scene unit = 1 metre (m), right-handed Z-up.
- Front-facing openings and recessed panels face local -Y by default (width along X,
  depth along Y, height along Z).
- Pass a persistent `MeshBuilder` to mix named materials safely across multiple helper
  calls and emit matching mesh material slots via `builder.to_object()`.
- Raw `bmesh.types.BMesh` instances are also accepted, but only with integer material
  indices (`int >= 0`), because a raw BMesh carries no persistent material-name registry.
- All created faces are flat-shaded (`smooth = False`) and oriented with outward normals
  via `bmesh.ops.recalc_face_normals`.
- All parameters are validated (finite numbers, positive dimensions, matching ring
  counts, strict hex/grid values) before mutating the target BMesh.
"""

from __future__ import annotations

import math
import os
import re
from typing import Callable, Dict, Iterable, List, Optional, Sequence, Tuple, Union

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

_EPS = 1e-6
_MIN_FACE_AREA = 1e-7
_POLE_EPS = 1e-5
_MAX_ATLAS_PX = 4096
_HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
_ATLAS_TAG = "ai3d_craft_atlas"
_VALID_CLIP_MODES = {"all", "none", "", "vertical", "top", "bottom", "horizontal"}

Vec3 = Tuple[float, float, float]
Vec2 = Tuple[float, float]
MatRef = Union[str, int]
EdgeFilter = Union[str, Callable[[bmesh.types.BMEdge], bool]]


def _is_strict_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _require_strict_int(
    value: object,
    label: str,
    min_val: Optional[int] = None,
    max_val: Optional[int] = None,
) -> int:
    if not _is_strict_int(value):
        raise TypeError(f"{label} must be an int (not bool or float), got {type(value).__name__}: {value!r}")
    iv = int(value)  # type: ignore[arg-type]
    if min_val is not None and iv < min_val:
        raise ValueError(f"{label} must be >= {min_val}, got {iv}")
    if max_val is not None and iv > max_val:
        raise ValueError(f"{label} must be <= {max_val}, got {iv}")
    return iv


def _require_finite_float(value: object, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"{label} must be a real number, got {type(value).__name__}: {value!r}")
    fv = float(value)
    if not math.isfinite(fv):
        raise ValueError(f"{label} must be finite, got {value!r}")
    return fv


def _require_positive_float(value: object, label: str) -> float:
    fv = _require_finite_float(value, label)
    if fv <= _EPS:
        raise ValueError(f"{label} must be positive (> {_EPS}), got {fv}")
    return fv


def _require_non_negative_float(value: object, label: str) -> float:
    fv = _require_finite_float(value, label)
    if fv < 0.0:
        raise ValueError(f"{label} must be >= 0.0, got {fv}")
    return fv


def _validate_vec2(value: Sequence[float], label: str) -> Vec2:
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes)) or len(value) != 2:
        raise ValueError(f"{label} must be a 2-element sequence, got {value!r}")
    return (
        _require_finite_float(value[0], f"{label}[0]"),
        _require_finite_float(value[1], f"{label}[1]"),
    )


def _validate_positive_vec2(value: Sequence[float], label: str) -> Vec2:
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes)) or len(value) != 2:
        raise ValueError(f"{label} must be a 2-element sequence, got {value!r}")
    return (
        _require_positive_float(value[0], f"{label}[0]"),
        _require_positive_float(value[1], f"{label}[1]"),
    )


def _validate_vec3(value: Sequence[float], label: str) -> Vec3:
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes)) or len(value) != 3:
        raise ValueError(f"{label} must be a 3-element sequence, got {value!r}")
    return (
        _require_finite_float(value[0], f"{label}[0]"),
        _require_finite_float(value[1], f"{label}[1]"),
        _require_finite_float(value[2], f"{label}[2]"),
    )


def _validate_positive_vec3(value: Sequence[float], label: str) -> Vec3:
    if not isinstance(value, Sequence) or isinstance(value, (str, bytes)) or len(value) != 3:
        raise ValueError(f"{label} must be a 3-element sequence, got {value!r}")
    return (
        _require_positive_float(value[0], f"{label}[0]"),
        _require_positive_float(value[1], f"{label}[1]"),
        _require_positive_float(value[2], f"{label}[2]"),
    )


def _transform_bm_verts(
    verts: Sequence[bmesh.types.BMVert],
    center: Vec3,
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
) -> None:
    if (
        abs(center[0]) <= _EPS
        and abs(center[1]) <= _EPS
        and abs(center[2]) <= _EPS
        and abs(rot_euler[0]) <= _EPS
        and abs(rot_euler[1]) <= _EPS
        and abs(rot_euler[2]) <= _EPS
    ):
        return
    xform = Matrix.Translation(Vector(center)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    for v in verts:
        if v.is_valid:
            v.co = xform @ v.co


class MeshBuilder:
    """Persistent BMesh builder with a named material registry and object export helper."""

    def __init__(self, name: str, bm: Optional[bmesh.types.BMesh] = None) -> None:
        if not isinstance(name, str) or not name.strip():
            raise ValueError("MeshBuilder name must be a non-empty string")
        self.name: str = name
        self.bm: bmesh.types.BMesh = bm if bm is not None else bmesh.new()
        self._mat_names: List[str] = []
        self._mat_index: Dict[str, int] = {}
        self._finished: bool = False

    @property
    def material_names(self) -> List[str]:
        """Return registered material names in slot-index order."""
        return list(self._mat_names)

    def mat(self, name: MatRef) -> int:
        """Register or resolve a material name (or validate an integer slot index)."""
        if isinstance(name, bool):
            raise TypeError(f"Material reference cannot be bool: {name!r}")
        if isinstance(name, int):
            if name < 0:
                raise ValueError(f"Material index must be >= 0, got {name}")
            return name
        if not isinstance(name, str) or not name:
            raise TypeError(f"Material reference must be a non-empty str or int >= 0, got {name!r}")
        idx = self._mat_index.get(name)
        if idx is None:
            idx = len(self._mat_names)
            self._mat_names.append(name)
            self._mat_index[name] = idx
        return idx

    def _transform_verts(
        self,
        verts: Sequence[bmesh.types.BMVert],
        center: Vec3,
        rot_euler: Vec3 = (0.0, 0.0, 0.0),
    ) -> None:
        _transform_bm_verts(verts, center, rot_euler)

    def _assign_mat(self, faces: Iterable[bmesh.types.BMFace], mat_name: MatRef) -> None:
        idx = self.mat(mat_name)
        for f in faces:
            if f.is_valid:
                f.material_index = idx
                f.smooth = False

    def to_object(
        self,
        collection: Optional[bpy.types.Collection] = None,
        materials: Optional[Dict[str, bpy.types.Material]] = None,
        recalc_normals: bool = False,
    ) -> bpy.types.Object:
        """Convert the builder's BMesh into a Blender Mesh Object with aligned material slots."""
        if self._finished:
            raise RuntimeError(f"MeshBuilder {self.name!r} has already been finished")
        if recalc_normals and len(self.bm.faces) > 0:
            bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        for f in self.bm.faces:
            if f.is_valid:
                f.smooth = False

        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)

        for mat_name in self._mat_names:
            if materials is not None and mat_name in materials:
                mat_obj = materials[mat_name]
            else:
                mat_obj = bpy.data.materials.get(mat_name)
            mesh.materials.append(mat_obj)

        obj = bpy.data.objects.new(self.name, mesh)
        target_col = collection if collection is not None else bpy.context.collection
        if target_col is not None:
            target_col.objects.link(obj)
        return obj

    def finish(self) -> None:
        """Free the underlying BMesh. Safe to call multiple times."""
        if not self._finished:
            self._finished = True
            self.bm.free()


class _RawBMeshAdapter:
    """Minimal wrapper allowing helpers to operate on a raw BMesh with integer material indices."""

    def __init__(self, bm: bmesh.types.BMesh) -> None:
        self.bm: bmesh.types.BMesh = bm

    def mat(self, name: MatRef) -> int:
        if isinstance(name, bool) or not isinstance(name, int):
            raise TypeError(
                f"String or non-integer material reference {name!r} cannot be used with a raw "
                "bmesh.types.BMesh because raw BMesh has no persistent material registry. "
                "Use MeshBuilder instead, or pass an integer material index >= 0."
            )
        if name < 0:
            raise ValueError(f"Material index must be >= 0, got {name}")
        return name

    def _transform_verts(
        self,
        verts: Sequence[bmesh.types.BMVert],
        center: Vec3,
        rot_euler: Vec3 = (0.0, 0.0, 0.0),
    ) -> None:
        _transform_bm_verts(verts, center, rot_euler)

    def _assign_mat(self, faces: Iterable[bmesh.types.BMFace], mat_name: MatRef) -> None:
        idx = self.mat(mat_name)
        for f in faces:
            if f.is_valid:
                f.material_index = idx
                f.smooth = False


def _resolve_builder(builder: object) -> object:
    """Return a builder-compatible object, wrapping raw BMesh instances safely."""
    if isinstance(builder, bmesh.types.BMesh):
        return _RawBMeshAdapter(builder)
    if (
        hasattr(builder, "bm")
        and hasattr(builder, "_assign_mat")
        and hasattr(builder, "_transform_verts")
    ):
        return builder
    raise TypeError("builder must be a MeshBuilder-compatible object or a bmesh.types.BMesh")


def _validate_mat_ref(adapter: object, mat_name: MatRef, label: str = "mat_name") -> None:
    """Validate a material reference without mutating BMesh (does not register strings early)."""
    if isinstance(adapter, _RawBMeshAdapter):
        adapter.mat(mat_name)
        return
    if isinstance(mat_name, bool):
        raise TypeError(f"{label} cannot be bool: {mat_name!r}")
    if isinstance(mat_name, int):
        if mat_name < 0:
            raise ValueError(f"{label} index must be >= 0, got {mat_name}")
        return
    if not isinstance(mat_name, str) or not mat_name:
        raise TypeError(f"{label} must be a non-empty str or int >= 0, got {mat_name!r}")


def _safe_new_face(
    bm: bmesh.types.BMesh,
    verts: Sequence[bmesh.types.BMVert],
) -> Optional[bmesh.types.BMFace]:
    """Create a face only if vertices are unique and the resulting area is non-zero."""
    unique: List[bmesh.types.BMVert] = []
    seen = set()
    for v in verts:
        if not v.is_valid or v in seen:
            continue
        seen.add(v)
        unique.append(v)
    if len(unique) < 3:
        return None
    try:
        face = bm.faces.new(unique)
    except ValueError:
        return None
    if not face.is_valid or face.calc_area() < _MIN_FACE_AREA:
        if face.is_valid:
            bm.faces.remove(face)
        return None
    face.smooth = False
    return face


def _collect_unique_verts(
    faces: Iterable[bmesh.types.BMFace],
    extra_verts: Iterable[bmesh.types.BMVert] = (),
) -> List[bmesh.types.BMVert]:
    """Return unique valid vertices belonging to faces or extra_verts."""
    seen = set()
    out: List[bmesh.types.BMVert] = []
    for f in faces:
        if not f.is_valid:
            continue
        for v in f.verts:
            if v.is_valid and v not in seen:
                seen.add(v)
                out.append(v)
    for v in extra_verts:
        if v.is_valid and v not in seen:
            seen.add(v)
            out.append(v)
    return out


def _cleanup_unused_verts(bm: bmesh.types.BMesh, verts: Iterable[bmesh.types.BMVert]) -> None:
    for v in verts:
        if v.is_valid and not v.link_faces:
            bm.verts.remove(v)


def _finalize_part(
    adapter: object,
    faces: Sequence[bmesh.types.BMFace],
    mat_name: MatRef,
    center: Vec3 = (0.0, 0.0, 0.0),
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
    matrix: Optional[Matrix] = None,
    recalc_normals: bool = True,
) -> List[bmesh.types.BMVert]:
    """Assign material, enforce flat shading, orient normals, and transform verts."""
    bm: bmesh.types.BMesh = getattr(adapter, "bm")
    valid_faces = [f for f in faces if f.is_valid]
    if not valid_faces:
        return []

    degen = [f for f in valid_faces if f.calc_area() < _MIN_FACE_AREA]
    if degen:
        for f in degen:
            if f.is_valid:
                bm.faces.remove(f)
        valid_faces = [f for f in valid_faces if f.is_valid]
    if not valid_faces:
        return []

    getattr(adapter, "_assign_mat")(valid_faces, mat_name)
    for f in valid_faces:
        if f.is_valid:
            f.smooth = False

    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=valid_faces)

    verts = _collect_unique_verts(valid_faces)
    if matrix is not None:
        for v in verts:
            v.co = matrix @ v.co
    if (
        abs(center[0]) > _EPS
        or abs(center[1]) > _EPS
        or abs(center[2]) > _EPS
        or abs(rot_euler[0]) > _EPS
        or abs(rot_euler[1]) > _EPS
        or abs(rot_euler[2]) > _EPS
    ):
        getattr(adapter, "_transform_verts")(verts, center, rot_euler)
    return verts


def _create_local_box(
    adapter: object,
    mat_name: MatRef,
    center: Vec3,
    size: Vec3,
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
    taper_top: Vec2 = (1.0, 1.0),
    taper_bottom: Vec2 = (1.0, 1.0),
) -> Tuple[List[bmesh.types.BMFace], List[bmesh.types.BMVert]]:
    """Build a clean flat-shaded tapered box in adapter.bm before final placement."""
    sx, sy, sz = _validate_positive_vec3(size, "size")
    bx, by = _validate_positive_vec2(taper_bottom, "taper_bottom")
    tx, ty = _validate_positive_vec2(taper_top, "taper_top")
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5

    bm: bmesh.types.BMesh = getattr(adapter, "bm")
    coords: List[Vec3] = [
        (-hx * bx, -hy * by, -hz),
        (hx * bx, -hy * by, -hz),
        (hx * bx, hy * by, -hz),
        (-hx * bx, hy * by, -hz),
        (-hx * tx, -hy * ty, hz),
        (hx * tx, -hy * ty, hz),
        (hx * tx, hy * ty, hz),
        (-hx * tx, hy * ty, hz),
    ]
    raw_verts = [bm.verts.new(c) for c in coords]
    face_defs = [
        (0, 3, 2, 1),  # bottom (-Z)
        (4, 5, 6, 7),  # top (+Z)
        (0, 1, 5, 4),  # front (-Y)
        (2, 3, 7, 6),  # back (+Y)
        (1, 2, 6, 5),  # right (+X)
        (3, 0, 4, 7),  # left (-X)
    ]
    faces: List[bmesh.types.BMFace] = []
    for fd in face_defs:
        f = _safe_new_face(bm, [raw_verts[i] for i in fd])
        if f is not None:
            faces.append(f)

    _cleanup_unused_verts(bm, raw_verts)
    verts = _finalize_part(adapter, faces, mat_name, center=center, rot_euler=rot_euler)
    return [f for f in faces if f.is_valid], verts


def _orthonormal_frame(
    direction: Vector,
    up_hint: Vector,
) -> Tuple[Vector, Vector, Vector]:
    """Return a right-handed orthonormal basis (right, up, forward) for direction."""
    if direction.length <= _EPS:
        raise ValueError("direction vector must be non-zero")
    fwd = direction.normalized()
    hint = up_hint.normalized() if up_hint.length > _EPS else Vector((0.0, 0.0, 1.0))
    if abs(fwd.dot(hint)) > 0.99:
        hint = Vector((1.0, 0.0, 0.0))
        if abs(fwd.dot(hint)) > 0.99:
            hint = Vector((0.0, 1.0, 0.0))
    right = fwd.cross(hint).normalized()
    up = right.cross(fwd).normalized()
    if right.cross(up).dot(fwd) < 0.0:
        right = -right
    return right, up, fwd


def _frame_to_matrix4(
    right: Vector,
    up: Vector,
    fwd: Vector,
    origin: Vector = Vector((0.0, 0.0, 0.0)),
) -> Matrix:
    """Construct a 4x4 transform matrix from orthonormal columns and origin."""
    return Matrix((
        (right.x, up.x, fwd.x, origin.x),
        (right.y, up.y, fwd.y, origin.y),
        (right.z, up.z, fwd.z, origin.z),
        (0.0, 0.0, 0.0, 1.0),
    ))


def _extrude_2d_xz(
    adapter: object,
    mat_name: MatRef,
    pts_xz: Sequence[Vec2],
    y_min: float,
    y_max: float,
    local_matrix: Optional[Matrix] = None,
    center: Vec3 = (0.0, 0.0, 0.0),
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
) -> List[bmesh.types.BMVert]:
    """Extrude an ordered 2D (x, z) cross-section along [y_min, y_max]."""
    if len(pts_xz) < 3 or abs(y_max - y_min) <= _EPS:
        return []
    bm: bmesh.types.BMesh = getattr(adapter, "bm")
    front = [bm.verts.new((p[0], y_min, p[1])) for p in pts_xz]
    back = [bm.verts.new((p[0], y_max, p[1])) for p in pts_xz]
    n = len(pts_xz)
    faces: List[bmesh.types.BMFace] = []
    f_front = _safe_new_face(bm, list(reversed(front)))
    if f_front is not None:
        faces.append(f_front)
    f_back = _safe_new_face(bm, back)
    if f_back is not None:
        faces.append(f_back)
    for i in range(n):
        j = (i + 1) % n
        sf = _safe_new_face(bm, (front[i], front[j], back[j], back[i]))
        if sf is not None:
            faces.append(sf)
    _cleanup_unused_verts(bm, front + back)
    return _finalize_part(
        adapter,
        faces,
        mat_name,
        center=center,
        rot_euler=rot_euler,
        matrix=local_matrix,
    )


def _extrude_2d_yz(
    adapter: object,
    mat_name: MatRef,
    pts_yz: Sequence[Vec2],
    x_min: float,
    x_max: float,
    local_matrix: Optional[Matrix] = None,
    center: Vec3 = (0.0, 0.0, 0.0),
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
) -> List[bmesh.types.BMVert]:
    """Extrude an ordered 2D (y, z) cross-section along [x_min, x_max]."""
    if len(pts_yz) < 3 or abs(x_max - x_min) <= _EPS:
        return []
    bm: bmesh.types.BMesh = getattr(adapter, "bm")
    left = [bm.verts.new((x_min, p[0], p[1])) for p in pts_yz]
    right = [bm.verts.new((x_max, p[0], p[1])) for p in pts_yz]
    n = len(pts_yz)
    faces: List[bmesh.types.BMFace] = []
    f_left = _safe_new_face(bm, list(reversed(left)))
    if f_left is not None:
        faces.append(f_left)
    f_right = _safe_new_face(bm, right)
    if f_right is not None:
        faces.append(f_right)
    for i in range(n):
        j = (i + 1) % n
        sf = _safe_new_face(bm, (left[i], left[j], right[j], right[i]))
        if sf is not None:
            faces.append(sf)
    _cleanup_unused_verts(bm, left + right)
    return _finalize_part(
        adapter,
        faces,
        mat_name,
        center=center,
        rot_euler=rot_euler,
        matrix=local_matrix,
    )


def chamfer_selected_edges(
    bm: bmesh.types.BMesh,
    edges: Sequence[bmesh.types.BMEdge],
    offset: float = 0.015,
    mat_index: Optional[int] = None,
    clamp_overlap: bool = True,
) -> Dict[str, List]:
    """Apply a single-segment chamfer to a specific list of edges.

    Preserves flat shading (`smooth = False`) on created faces and optionally assigns
    `mat_index` to the newly created bevel faces.
    """
    off = _require_non_negative_float(offset, "offset")
    if mat_index is not None:
        mat_index = _require_strict_int(mat_index, "mat_index", min_val=0)
    if off <= _EPS:
        return {"faces": [], "verts": [], "edges": []}

    unique_edges: List[bmesh.types.BMEdge] = []
    seen = set()
    for e in edges:
        if isinstance(e, bmesh.types.BMEdge) and e.is_valid and e not in seen:
            seen.add(e)
            unique_edges.append(e)

    if not unique_edges:
        return {"faces": [], "verts": [], "edges": []}

    res = bmesh.ops.bevel(
        bm,
        geom=unique_edges,
        offset=off,
        offset_type="OFFSET",
        segments=1,
        profile=0.5,
        affect="EDGES",
        clamp_overlap=clamp_overlap,
    )
    new_faces = [f for f in res.get("faces", []) if isinstance(f, bmesh.types.BMFace) and f.is_valid]
    new_verts = [v for v in res.get("verts", []) if isinstance(v, bmesh.types.BMVert) and v.is_valid]
    new_edges = [e for e in res.get("edges", []) if isinstance(e, bmesh.types.BMEdge) and e.is_valid]

    for f in new_faces:
        f.smooth = False
        if mat_index is not None:
            f.material_index = mat_index

    return {"faces": new_faces, "verts": new_verts, "edges": new_edges}


def add_profiled_shell(
    builder: object,
    mat_name: MatRef,
    profiles: Sequence[Sequence[Vec3]],
    center: Vec3 = (0.0, 0.0, 0.0),
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
    cap_bottom: bool = True,
    cap_top: bool = True,
    close_loop: bool = True,
) -> List[bmesh.types.BMVert]:
    """Loft a multi-section faceted shell between ordered 3D vertex rings of equal length."""
    adapter = _resolve_builder(builder)
    _validate_mat_ref(adapter, mat_name)
    ctr = _validate_vec3(center, "center")
    rot = _validate_vec3(rot_euler, "rot_euler")

    if len(profiles) < 2:
        raise ValueError("add_profiled_shell requires at least 2 profile rings")
    n = len(profiles[0])
    if close_loop and n < 3:
        raise ValueError("Closed add_profiled_shell rings require at least 3 vertices")
    if not close_loop and n < 2:
        raise ValueError("Open add_profiled_shell rings require at least 2 vertices")

    # Validate all rings and coordinates before mutating the BMesh.
    validated_rings: List[List[Vec3]] = []
    for r_idx, ring in enumerate(profiles):
        if len(ring) != n:
            raise ValueError(
                f"All rings in add_profiled_shell must have identical vertex counts "
                f"(ring 0 has {n}, ring {r_idx} has {len(ring)})"
            )
        validated_rings.append([
            _validate_vec3(pt, f"profiles[{r_idx}][{p_idx}]")
            for p_idx, pt in enumerate(ring)
        ])

    bm: bmesh.types.BMesh = getattr(adapter, "bm")
    bm_rings = [[bm.verts.new(p) for p in ring] for ring in validated_rings]

    faces: List[bmesh.types.BMFace] = []
    seg_count = n if close_loop else n - 1
    for r_idx in range(len(bm_rings) - 1):
        r0 = bm_rings[r_idx]
        r1 = bm_rings[r_idx + 1]
        for i in range(seg_count):
            j = (i + 1) % n
            f = _safe_new_face(bm, (r0[i], r0[j], r1[j], r1[i]))
            if f is not None:
                faces.append(f)

    if cap_bottom and close_loop and n >= 3:
        f_bot = _safe_new_face(bm, list(reversed(bm_rings[0])))
        if f_bot is not None:
            faces.append(f_bot)
    if cap_top and close_loop and n >= 3:
        f_top = _safe_new_face(bm, bm_rings[-1])
        if f_top is not None:
            faces.append(f_top)

    _cleanup_unused_verts(bm, (v for ring in bm_rings for v in ring))
    return _finalize_part(adapter, faces, mat_name, center=ctr, rot_euler=rot)


def add_clipped_box(
    builder: object,
    mat_name: MatRef,
    center: Vec3,
    size: Vec3,
    clip: float = 0.04,
    clip_edges: EdgeFilter = "all",
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
    taper_top: Vec2 = (1.0, 1.0),
    taper_bottom: Vec2 = (1.0, 1.0),
) -> List[bmesh.types.BMVert]:
    """Add a flat-shaded tapered box with selective single-segment edge clipping.

    `clip_edges` may be `"all"`, `"vertical"`, `"top"`, `"bottom"`, `"horizontal"`,
    `"none"`, or a callable predicate `(edge: bmesh.types.BMEdge) -> bool`.
    """
    adapter = _resolve_builder(builder)
    _validate_mat_ref(adapter, mat_name)
    ctr = _validate_vec3(center, "center")
    sx, sy, sz = _validate_positive_vec3(size, "size")
    clip_f = _require_non_negative_float(clip, "clip")
    rot = _validate_vec3(rot_euler, "rot_euler")
    tx, ty = _validate_positive_vec2(taper_top, "taper_top")
    bx, by = _validate_positive_vec2(taper_bottom, "taper_bottom")

    clip_key: Optional[str] = None
    if callable(clip_edges):
        pass
    elif isinstance(clip_edges, str):
        clip_key = clip_edges.lower().strip()
        if clip_key not in _VALID_CLIP_MODES:
            raise ValueError(f"Unsupported clip_edges mode: {clip_edges!r}")
    else:
        raise ValueError(f"Unsupported clip_edges value: {clip_edges!r}")

    bm: bmesh.types.BMesh = getattr(adapter, "bm")
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    coords: List[Vec3] = [
        (-hx * bx, -hy * by, -hz),
        (hx * bx, -hy * by, -hz),
        (hx * bx, hy * by, -hz),
        (-hx * bx, hy * by, -hz),
        (-hx * tx, -hy * ty, hz),
        (hx * tx, -hy * ty, hz),
        (hx * tx, hy * ty, hz),
        (-hx * tx, hy * ty, hz),
    ]
    raw_verts = [bm.verts.new(c) for c in coords]
    face_defs = [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (2, 3, 7, 6),
        (1, 2, 6, 5),
        (3, 0, 4, 7),
    ]
    faces: List[bmesh.types.BMFace] = []
    for fd in face_defs:
        f = _safe_new_face(bm, [raw_verts[i] for i in fd])
        if f is not None:
            faces.append(f)

    all_edges = list({e for f in faces for e in f.edges if e.is_valid})
    selected: List[bmesh.types.BMEdge] = []
    if clip_f > _EPS:
        if callable(clip_edges):
            selected = [e for e in all_edges if clip_edges(e)]
        elif clip_key == "all":
            selected = all_edges
        elif clip_key in ("none", ""):
            selected = []
        elif clip_key == "vertical":
            selected = [e for e in all_edges if (e.verts[0].co.z * e.verts[1].co.z) < 0.0]
        elif clip_key == "top":
            selected = [e for e in all_edges if e.verts[0].co.z > 0.0 and e.verts[1].co.z > 0.0]
        elif clip_key == "bottom":
            selected = [e for e in all_edges if e.verts[0].co.z < 0.0 and e.verts[1].co.z < 0.0]
        elif clip_key == "horizontal":
            selected = [e for e in all_edges if (e.verts[0].co.z * e.verts[1].co.z) > 0.0]

    all_faces = list(faces)
    if selected:
        res = chamfer_selected_edges(
            bm,
            selected,
            offset=clip_f,
            mat_index=None,
            clamp_overlap=True,
        )
        chamfer_faces: List[bmesh.types.BMFace] = res["faces"]
        face_set = {f for f in all_faces if f.is_valid}
        face_set.update(f for f in chamfer_faces if f.is_valid)
        for v in res["verts"]:
            if v.is_valid:
                face_set.update(f for f in v.link_faces if f.is_valid)
        all_faces = list(face_set)

    _cleanup_unused_verts(bm, raw_verts)
    return _finalize_part(adapter, all_faces, mat_name, center=ctr, rot_euler=rot)


def add_beam_between(
    builder: object,
    mat_name: MatRef,
    p0: Vec3,
    p1: Vec3,
    width: float,
    height: float,
    up_hint: Vec3 = (0.0, 0.0, 1.0),
    bevel: float = 0.0,
) -> List[bmesh.types.BMVert]:
    """Add a constant-section rectangular beam, post, or brace spanning p0 -> p1.

    `width` lies along the derived local `right` axis and `height` lies along the
    derived local `up` axis (aligned toward `up_hint`).
    """
    adapter = _resolve_builder(builder)
    _validate_mat_ref(adapter, mat_name)
    v0 = Vector(_validate_vec3(p0, "p0"))
    v1 = Vector(_validate_vec3(p1, "p1"))
    hint = Vector(_validate_vec3(up_hint, "up_hint"))
    w = _require_positive_float(width, "width")
    h = _require_positive_float(height, "height")
    bevel_f = _require_non_negative_float(bevel, "bevel")

    delta = v1 - v0
    length = delta.length
    if length <= _EPS:
        return []

    bm: bmesh.types.BMesh = getattr(adapter, "bm")
    right, up, fwd = _orthonormal_frame(delta, hint)
    mid = (v0 + v1) * 0.5
    xform = _frame_to_matrix4(right, up, fwd, mid)

    hx, hy, hz = w * 0.5, h * 0.5, length * 0.5
    coords: List[Vec3] = [
        (-hx, -hy, -hz),
        (hx, -hy, -hz),
        (hx, hy, -hz),
        (-hx, hy, -hz),
        (-hx, -hy, hz),
        (hx, -hy, hz),
        (hx, hy, hz),
        (-hx, hy, hz),
    ]
    raw_verts = [bm.verts.new(c) for c in coords]
    face_defs = [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (2, 3, 7, 6),
        (1, 2, 6, 5),
        (3, 0, 4, 7),
    ]
    faces: List[bmesh.types.BMFace] = []
    for fd in face_defs:
        f = _safe_new_face(bm, [raw_verts[i] for i in fd])
        if f is not None:
            faces.append(f)

    all_faces = list(faces)
    if bevel_f > _EPS:
        edges = list({e for f in faces for e in f.edges if e.is_valid})
        res = chamfer_selected_edges(bm, edges, offset=bevel_f, clamp_overlap=True)
        chamfer_faces: List[bmesh.types.BMFace] = res["faces"]
        face_set = {f for f in all_faces if f.is_valid}
        face_set.update(f for f in chamfer_faces if f.is_valid)
        for v in res["verts"]:
            if v.is_valid:
                face_set.update(f for f in v.link_faces if f.is_valid)
        all_faces = list(face_set)

    _cleanup_unused_verts(bm, raw_verts)
    return _finalize_part(adapter, all_faces, mat_name, matrix=xform)


def add_recessed_panel(
    builder: object,
    frame_mat: MatRef,
    panel_mat: MatRef,
    center: Vec3,
    size: Vec3,
    frame_width: float = 0.06,
    recess_depth: float = 0.04,
    face: str = "front",
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
    cross_brace: bool = False,
) -> List[bmesh.types.BMVert]:
    """Build a framed 3D panel with raised perimeter members and a recessed interior face.

    `face` selects which outward local normal displays the recess:
    `"front"` (-Y), `"back"` (+Y), `"left"` (-X), `"right"` (+X),
    `"top"` (+Z), or `"bottom"` (-Z).
    When `cross_brace=True`, a single diagonal brace sits cleanly inside the recess.
    """
    adapter = _resolve_builder(builder)
    _validate_mat_ref(adapter, frame_mat, "frame_mat")
    _validate_mat_ref(adapter, panel_mat, "panel_mat")
    ctr = _validate_vec3(center, "center")
    sx, sy, sz = _validate_positive_vec3(size, "size")
    fw_raw = _require_positive_float(frame_width, "frame_width")
    rd_raw = _require_non_negative_float(recess_depth, "recess_depth")
    rot = _validate_vec3(rot_euler, "rot_euler")

    if not isinstance(face, str):
        raise TypeError(f"face must be a str, got {type(face).__name__}")
    face_key = face.lower().strip()
    if face_key == "front":
        pw, pd, ph = sx, sy, sz
        face_rot = Matrix.Identity(4)
    elif face_key == "back":
        pw, pd, ph = sx, sy, sz
        face_rot = Matrix.Rotation(math.pi, 4, "Z")
    elif face_key == "right":
        pw, pd, ph = sy, sx, sz
        face_rot = Matrix.Rotation(math.pi * 0.5, 4, "Z")
    elif face_key == "left":
        pw, pd, ph = sy, sx, sz
        face_rot = Matrix.Rotation(-math.pi * 0.5, 4, "Z")
    elif face_key == "top":
        pw, pd, ph = sx, sz, sy
        face_rot = Matrix.Rotation(-math.pi * 0.5, 4, "X")
    elif face_key == "bottom":
        pw, pd, ph = sx, sz, sy
        face_rot = Matrix.Rotation(math.pi * 0.5, 4, "X")
    else:
        raise ValueError(f"Unsupported panel face: {face!r}")

    fw = min(fw_raw, min(pw, ph) * 0.45)
    rd = min(rd_raw, pd * 0.80)
    inner_w = pw - 2.0 * fw
    inner_h = ph - 2.0 * fw
    panel_thick = max(pd * 0.20, pd - rd)
    panel_y = pd * 0.5 - panel_thick * 0.5

    part_verts: List[bmesh.types.BMVert] = []

    # Left and right stiles (full height)
    _, v = _create_local_box(adapter, frame_mat, (-pw * 0.5 + fw * 0.5, 0.0, 0.0), (fw, pd, ph))
    part_verts.extend(v)
    _, v = _create_local_box(adapter, frame_mat, (pw * 0.5 - fw * 0.5, 0.0, 0.0), (fw, pd, ph))
    part_verts.extend(v)

    # Bottom and top rails (spanning inner width without overlapping stiles)
    if inner_w > _EPS:
        _, v = _create_local_box(
            adapter, frame_mat, (0.0, 0.0, -ph * 0.5 + fw * 0.5), (inner_w, pd, fw)
        )
        part_verts.extend(v)
        _, v = _create_local_box(
            adapter, frame_mat, (0.0, 0.0, ph * 0.5 - fw * 0.5), (inner_w, pd, fw)
        )
        part_verts.extend(v)

    # Recessed interior panel flush against the back (+Y)
    if inner_w > _EPS and inner_h > _EPS:
        _, v = _create_local_box(
            adapter, panel_mat, (0.0, panel_y, 0.0), (inner_w, panel_thick, inner_h)
        )
        part_verts.extend(v)

    # Optional diagonal brace sitting strictly inside the recessed bay.
    # With up_hint=(0, 1, 0), beam height runs along panel depth (Y) and beam width lies in X-Z.
    if cross_brace and rd > _EPS and inner_w > fw * 0.5 and inner_h > fw * 0.5:
        brace_depth = min(rd * 0.85, max(rd * 0.25, min(rd, fw * 0.7)))
        brace_thick = max(min(fw * 0.75, min(inner_w, inner_h) * 0.22), min(inner_w, inner_h) * 0.04)
        brace_y = (pd * 0.5 - panel_thick) - brace_depth * 0.5
        p_bl = (-inner_w * 0.5 + brace_thick * 0.22, brace_y, -inner_h * 0.5 + brace_thick * 0.22)
        p_tr = (inner_w * 0.5 - brace_thick * 0.22, brace_y, inner_h * 0.5 - brace_thick * 0.22)
        v_brace = add_beam_between(
            adapter,
            frame_mat,
            p_bl,
            p_tr,
            width=brace_thick,
            height=brace_depth,
            up_hint=(0.0, 1.0, 0.0),
        )
        part_verts.extend(v_brace)

    seen = set()
    unique_verts: List[bmesh.types.BMVert] = []
    for v in part_verts:
        if v.is_valid and v not in seen:
            seen.add(v)
            unique_verts.append(v)

    world_xform = (
        Matrix.Translation(Vector(ctr))
        @ Euler(rot, "XYZ").to_matrix().to_4x4()
        @ face_rot
    )
    for v in unique_verts:
        v.co = world_xform @ v.co
    return unique_verts


def add_framed_opening(
    builder: object,
    frame_mat: MatRef,
    recess_mat: MatRef,
    center: Vec3,
    width: float,
    height: float,
    depth: float,
    frame_width: float = 0.08,
    sill_overhang: float = 0.05,
    sill_thickness: float = 0.05,
    mullions: Tuple[int, int] = (0, 0),
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
    backing: bool = True,
    threshold: bool = True,
) -> List[bmesh.types.BMVert]:
    """Add a framed window or door insert with 3D jambs, lintel, optional sill, backing, and mullions.

    Note: this helper does not cut boolean holes in existing walls; callers construct
    surrounding wall geometry separately. Set `backing=False` for an open pass-through
    frame and `threshold=False` (or `sill_thickness=0.0`) to omit the bottom sill/threshold.

    Local axis contract:
    - Width spans local X (`[-width/2, +width/2]`).
    - Depth spans local Y (`[-depth/2, +depth/2]`); reveal faces `-Y` (outward).
    - Height spans local Z (`[-height/2, +height/2]`).
    """
    adapter = _resolve_builder(builder)
    _validate_mat_ref(adapter, frame_mat, "frame_mat")
    if backing:
        _validate_mat_ref(adapter, recess_mat, "recess_mat")
    ctr = _validate_vec3(center, "center")
    w = _require_positive_float(width, "width")
    h = _require_positive_float(height, "height")
    d = _require_positive_float(depth, "depth")
    fw_raw = _require_positive_float(frame_width, "frame_width")
    ov_raw = _require_non_negative_float(sill_overhang, "sill_overhang")
    st_raw = _require_non_negative_float(sill_thickness, "sill_thickness")
    rot = _validate_vec3(rot_euler, "rot_euler")

    if not isinstance(mullions, Sequence) or isinstance(mullions, (str, bytes)) or len(mullions) != 2:
        raise ValueError(f"mullions must be a 2-tuple of non-negative ints, got {mullions!r}")
    v_bars = _require_strict_int(mullions[0], "mullions[0]", min_val=0)
    h_bars = _require_strict_int(mullions[1], "mullions[1]", min_val=0)

    fw = min(fw_raw, min(w, h) * 0.35)
    hw, hh, hd = w * 0.5, h * 0.5, d * 0.5
    use_sill = bool(threshold) and st_raw > _EPS
    bot_h = min(st_raw, h * 0.25) if use_sill else 0.0
    inner_w = w - 2.0 * fw
    inner_h = h - bot_h - fw
    if inner_w <= _EPS or inner_h <= _EPS:
        raise ValueError("Opening frame_width/sill_thickness leave no interior opening")

    back_thick = min(max(d * 0.20, min(d * 0.28, d * 0.5)), d * 0.5) if backing else 0.0
    reveal_space = d - back_thick
    bar_w = 0.0
    bar_depth = 0.0
    if v_bars > 0 or h_bars > 0:
        if reveal_space <= _EPS:
            raise ValueError("Opening depth leaves no reveal space for mullions")
        bar_depth = min(reveal_space * 0.55, max(reveal_space * 0.20, min(reveal_space * 0.85, 0.04)))
        bar_w = min(fw * 0.42, 0.036)
        if v_bars > 0 and v_bars * bar_w >= inner_w - _EPS:
            raise ValueError(f"Vertical mullion count ({v_bars}) exceeds opening inner width ({inner_w:.4f})")
        if h_bars > 0 and h_bars * bar_w >= inner_h - _EPS:
            raise ValueError(f"Horizontal mullion count ({h_bars}) exceeds opening inner height ({inner_h:.4f})")

    part_verts: List[bmesh.types.BMVert] = []

    # Optional bottom sill (with projecting weather nose on -Y)
    if use_sill:
        sill_w = w + 2.0 * ov_raw
        _, v = _create_local_box(
            adapter,
            frame_mat,
            (0.0, 0.0, -hh + bot_h * 0.5),
            (sill_w, d, bot_h),
        )
        part_verts.extend(v)
        if ov_raw > _EPS:
            nose_pts: List[Vec2] = [
                (-hd - ov_raw, -hh),
                (-hd, -hh),
                (-hd, -hh + bot_h),
                (-hd - ov_raw, -hh + bot_h * 0.72),
            ]
            v_nose = _extrude_2d_yz(adapter, frame_mat, nose_pts, -sill_w * 0.5, sill_w * 0.5)
            part_verts.extend(v_nose)

    # Top lintel
    _, v = _create_local_box(
        adapter, frame_mat, (0.0, 0.0, hh - fw * 0.5), (w, d, fw)
    )
    part_verts.extend(v)

    # Left and right jambs seated between bottom sill (or opening base) and lintel
    jamb_z = -hh + bot_h + inner_h * 0.5
    _, v = _create_local_box(
        adapter, frame_mat, (-hw + fw * 0.5, 0.0, jamb_z), (fw, d, inner_h)
    )
    part_verts.extend(v)
    _, v = _create_local_box(
        adapter, frame_mat, (hw - fw * 0.5, 0.0, jamb_z), (fw, d, inner_h)
    )
    part_verts.extend(v)

    # Optional recessed interior backing positioned flush at +Y to create a -Y reveal
    if backing:
        back_y = hd - back_thick * 0.5
        _, v = _create_local_box(
            adapter, recess_mat, (0.0, back_y, jamb_z), (inner_w, back_thick, inner_h)
        )
        part_verts.extend(v)

    # Optional non-overlapping grid mullions inside the reveal
    if v_bars > 0 or h_bars > 0:
        bar_y = (hd - back_thick) - bar_depth * 0.5 if backing else 0.0

        v_centers: List[float] = []
        for i in range(v_bars):
            x = -inner_w * 0.5 + inner_w * (i + 1) / float(v_bars + 1)
            v_centers.append(x)
            _, v = _create_local_box(
                adapter, frame_mat, (x, bar_y, jamb_z), (bar_w, bar_depth, inner_h)
            )
            part_verts.extend(v)

        # Split horizontal mullions between vertical bars to avoid coplanar overlap.
        bay_starts = [-inner_w * 0.5] + [xc + bar_w * 0.5 for xc in v_centers]
        bay_ends = [xc - bar_w * 0.5 for xc in v_centers] + [inner_w * 0.5]
        spans: List[Tuple[float, float]] = [
            (x0, x1) for x0, x1 in zip(bay_starts, bay_ends) if x1 - x0 > _EPS
        ]

        for j in range(h_bars):
            z = (-hh + bot_h) + inner_h * (j + 1) / float(h_bars + 1)
            for x0, x1 in spans:
                _, v = _create_local_box(
                    adapter,
                    frame_mat,
                    ((x0 + x1) * 0.5, bar_y, z),
                    (x1 - x0, bar_depth, bar_w),
                )
                part_verts.extend(v)

    seen = set()
    unique_verts: List[bmesh.types.BMVert] = []
    for v in part_verts:
        if v.is_valid and v not in seen:
            seen.add(v)
            unique_verts.append(v)

    getattr(adapter, "_transform_verts")(unique_verts, ctr, rot)
    return unique_verts


def add_pitched_roof(
    builder: object,
    roof_mat: MatRef,
    fascia_mat: MatRef,
    center: Vec3,
    footprint: Vec2,
    ridge_height: float,
    overhang: float = 0.25,
    thickness: float = 0.10,
    style: str = "gable",
    ridge_axis: str = "Y",
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
    gable_mat: Optional[MatRef] = None,
) -> List[bmesh.types.BMVert]:
    """Add a gable or shed roof with solid slab thickness, overhangs, fascia, and gable ends.

    The wall-plate baseline sits at local `z = 0` and rises to `z = ridge_height`.
    """
    adapter = _resolve_builder(builder)
    _validate_mat_ref(adapter, roof_mat, "roof_mat")
    _validate_mat_ref(adapter, fascia_mat, "fascia_mat")
    end_mat: MatRef = fascia_mat if gable_mat is None else gable_mat
    _validate_mat_ref(adapter, end_mat, "gable_mat")
    ctr = _validate_vec3(center, "center")
    fx, fy = _validate_positive_vec2(footprint, "footprint")
    rh = _require_positive_float(ridge_height, "ridge_height")
    ov = _require_non_negative_float(overhang, "overhang")
    thick = _require_positive_float(thickness, "thickness")
    rot = _validate_vec3(rot_euler, "rot_euler")

    if not isinstance(ridge_axis, str):
        raise TypeError(f"ridge_axis must be a str, got {type(ridge_axis).__name__}")
    axis_key = ridge_axis.upper().strip()
    if axis_key == "Y":
        span, length = fx, fy
        axis_rot = Matrix.Identity(4)
    elif axis_key == "X":
        span, length = fy, fx
        axis_rot = Matrix.Rotation(math.pi * 0.5, 4, "Z")
    else:
        raise ValueError(f"Unsupported ridge_axis: {ridge_axis!r}")

    if not isinstance(style, str):
        raise TypeError(f"style must be a str, got {type(style).__name__}")
    style_key = style.lower().strip()
    if style_key not in ("gable", "shed"):
        raise ValueError(f"Unsupported roof style: {style!r}")

    half_w = span * 0.5
    half_l = length * 0.5
    eave_x = half_w + ov
    rake_y = half_l + ov
    gable_t = min(0.12, max(0.04, length * 0.08))
    fascia_t = 0.035

    part_verts: List[bmesh.types.BMVert] = []

    if style_key == "gable":
        slope = rh / max(half_w, _EPS)
        cos_t = 1.0 / math.sqrt(1.0 + slope * slope)
        t_z = thick / cos_t
        eave_drop = ov * slope
        eave_z = -eave_drop

        left_pts: List[Vec2] = [
            (-eave_x, eave_z),
            (0.0, rh),
            (0.0, rh + t_z),
            (-eave_x, eave_z + t_z),
        ]
        part_verts.extend(_extrude_2d_xz(adapter, roof_mat, left_pts, -rake_y, rake_y))

        right_pts: List[Vec2] = [
            (0.0, rh),
            (eave_x, eave_z),
            (eave_x, eave_z + t_z),
            (0.0, rh + t_z),
        ]
        part_verts.extend(_extrude_2d_xz(adapter, roof_mat, right_pts, -rake_y, rake_y))

        fascia_h = t_z + 0.02
        fascia_zc = eave_z + t_z * 0.5
        for sign in (-1.0, 1.0):
            _, v = _create_local_box(
                adapter,
                fascia_mat,
                (sign * (eave_x + fascia_t * 0.5), 0.0, fascia_zc),
                (fascia_t, 2.0 * rake_y, fascia_h),
            )
            part_verts.extend(v)

        rake_h = t_z + 0.015
        for y_sign in (-1.0, 1.0):
            y0 = y_sign * rake_y
            y1 = y_sign * (rake_y + fascia_t * 0.8)
            ya, yb = (y0, y1) if y0 < y1 else (y1, y0)
            rake_left: List[Vec2] = [
                (-eave_x - fascia_t, eave_z - 0.01),
                (0.0, rh - 0.01),
                (0.0, rh + rake_h - 0.01),
                (-eave_x - fascia_t, eave_z + rake_h - 0.01),
            ]
            rake_right: List[Vec2] = [
                (0.0, rh - 0.01),
                (eave_x + fascia_t, eave_z - 0.01),
                (eave_x + fascia_t, eave_z + rake_h - 0.01),
                (0.0, rh + rake_h - 0.01),
            ]
            part_verts.extend(_extrude_2d_xz(adapter, fascia_mat, rake_left, ya, yb))
            part_verts.extend(_extrude_2d_xz(adapter, fascia_mat, rake_right, ya, yb))

        cap_w = min(0.22, max(0.10, thick * 1.4))
        cap_h = 0.045
        cap_pts: List[Vec2] = [
            (-cap_w * 0.5, rh + t_z - cap_w * 0.5 * slope),
            (0.0, rh + t_z),
            (cap_w * 0.5, rh + t_z - cap_w * 0.5 * slope),
            (cap_w * 0.5, rh + t_z + cap_h - cap_w * 0.5 * slope),
            (0.0, rh + t_z + cap_h),
            (-cap_w * 0.5, rh + t_z + cap_h - cap_w * 0.5 * slope),
        ]
        part_verts.extend(
            _extrude_2d_xz(adapter, fascia_mat, cap_pts, -rake_y - fascia_t * 0.8, rake_y + fascia_t * 0.8)
        )

        gable_tri: List[Vec2] = [
            (-half_w, 0.0),
            (half_w, 0.0),
            (0.0, rh),
        ]
        part_verts.extend(_extrude_2d_xz(adapter, end_mat, gable_tri, -half_l, -half_l + gable_t))
        part_verts.extend(_extrude_2d_xz(adapter, end_mat, gable_tri, half_l - gable_t, half_l))
    else:
        slope = rh / max(span, _EPS)
        cos_t = 1.0 / math.sqrt(1.0 + slope * slope)
        t_z = thick / cos_t
        high_z = rh + ov * slope
        low_z = -ov * slope

        slab_pts: List[Vec2] = [
            (-eave_x, high_z),
            (eave_x, low_z),
            (eave_x, low_z + t_z),
            (-eave_x, high_z + t_z),
        ]
        part_verts.extend(_extrude_2d_xz(adapter, roof_mat, slab_pts, -rake_y, rake_y))

        fascia_h = t_z + 0.02
        _, v = _create_local_box(
            adapter,
            fascia_mat,
            (-eave_x - fascia_t * 0.5, 0.0, high_z + t_z * 0.5),
            (fascia_t, 2.0 * rake_y, fascia_h),
        )
        part_verts.extend(v)
        _, v = _create_local_box(
            adapter,
            fascia_mat,
            (eave_x + fascia_t * 0.5, 0.0, low_z + t_z * 0.5),
            (fascia_t, 2.0 * rake_y, fascia_h),
        )
        part_verts.extend(v)

        for y_sign in (-1.0, 1.0):
            y0 = y_sign * rake_y
            y1 = y_sign * (rake_y + fascia_t * 0.8)
            ya, yb = (y0, y1) if y0 < y1 else (y1, y0)
            rake_pts: List[Vec2] = [
                (-eave_x - fascia_t, high_z - 0.01),
                (eave_x + fascia_t, low_z - 0.01),
                (eave_x + fascia_t, low_z + t_z + 0.01),
                (-eave_x - fascia_t, high_z + t_z + 0.01),
            ]
            part_verts.extend(_extrude_2d_xz(adapter, fascia_mat, rake_pts, ya, yb))

        cheek_tri: List[Vec2] = [
            (-half_w, 0.0),
            (half_w, 0.0),
            (-half_w, rh),
        ]
        part_verts.extend(_extrude_2d_xz(adapter, end_mat, cheek_tri, -half_l, -half_l + gable_t))
        part_verts.extend(_extrude_2d_xz(adapter, end_mat, cheek_tri, half_l - gable_t, half_l))

    seen = set()
    unique_verts: List[bmesh.types.BMVert] = []
    for v in part_verts:
        if v.is_valid and v not in seen:
            seen.add(v)
            unique_verts.append(v)

    world_xform = (
        Matrix.Translation(Vector(ctr))
        @ Euler(rot, "XYZ").to_matrix().to_4x4()
        @ axis_rot
    )
    for v in unique_verts:
        v.co = world_xform @ v.co
    return unique_verts


def add_profile_sweep(
    builder: object,
    mat_name: MatRef,
    profile_2d: Sequence[Vec2],
    path_3d: Sequence[Vec3],
    close_profile: bool = True,
    close_path: bool = False,
    cap_ends: bool = True,
    up_hint: Vec3 = (0.0, 0.0, 1.0),
) -> List[bmesh.types.BMVert]:
    """Sweep a 2D (u, v) cross-section along a 3D polyline using parallel-transport frames.

    Frames are kept consistently right-handed (`right x up == forward`) across straight
    and curved segments. Near-180-degree path reversals raise `ValueError`. Sharp bends
    apply bounded plane-intersection mitering to maintain cross-section width.
    """
    adapter = _resolve_builder(builder)
    _validate_mat_ref(adapter, mat_name)
    hint = Vector(_validate_vec3(up_hint, "up_hint"))

    if close_profile and len(profile_2d) < 3:
        raise ValueError("Closed profile_2d requires at least 3 points")
    if not close_profile and len(profile_2d) < 2:
        raise ValueError("Open profile_2d requires at least 2 points")

    valid_profile: List[Vec2] = [
        _validate_vec2(pt, f"profile_2d[{i}]") for i, pt in enumerate(profile_2d)
    ]

    pts: List[Vector] = []
    for i, raw in enumerate(path_3d):
        vec = Vector(_validate_vec3(raw, f"path_3d[{i}]"))
        if not pts or (vec - pts[-1]).length > _EPS:
            pts.append(vec)
    if close_path and len(pts) >= 2 and (pts[-1] - pts[0]).length <= _EPS:
        pts.pop()
    if (close_path and len(pts) < 3) or (not close_path and len(pts) < 2):
        raise ValueError("path_3d does not contain enough distinct points to sweep")

    count = len(pts)
    seg_count = count if close_path else count - 1
    seg_tangents: List[Vector] = []
    for i in range(seg_count):
        j = (i + 1) % count
        delta = pts[j] - pts[i]
        if delta.length <= _EPS:
            raise ValueError(f"add_profile_sweep encountered a zero-length segment at index {i}")
        seg_tangents.append(delta.normalized())

    # Validate turns and construct right-handed parallel-transport frames before mutating BMesh.
    first_t = seg_tangents[0]
    r_cur, u_cur, _ = _orthonormal_frame(first_t, hint)
    seg_frames: List[Tuple[Vector, Vector, Vector]] = [(r_cur, u_cur, first_t)]
    for i in range(1, seg_count):
        t_prev = seg_tangents[i - 1]
        t_cur = seg_tangents[i]
        dot = max(-1.0, min(1.0, t_prev.dot(t_cur)))
        if dot < -0.999:
            raise ValueError(
                f"add_profile_sweep encountered a near-180-degree reversal at segment {i} "
                f"(dot={dot:.6f}); split the path or add intermediate bend points"
            )
        quat = t_prev.rotation_difference(t_cur)
        r_next = quat @ r_cur
        # Re-orthogonalize against t_cur to prevent numerical drift
        r_next = r_next - t_cur * r_next.dot(t_cur)
        if r_next.length <= _EPS:
            r_next, u_next, _ = _orthonormal_frame(t_cur, u_cur)
        else:
            r_next = r_next.normalized()
            u_next = t_cur.cross(r_next).normalized()
        if r_next.cross(u_next).dot(t_cur) < 0.0:
            u_next = -u_next
        r_cur, u_cur = r_next, u_next
        seg_frames.append((r_cur, u_cur, t_cur))

    if close_path:
        dot_seam = max(-1.0, min(1.0, seg_tangents[-1].dot(seg_tangents[0])))
        if dot_seam < -0.999:
            raise ValueError(
                f"add_profile_sweep encountered a near-180-degree closing reversal (dot={dot_seam:.6f})"
            )

    bm: bmesh.types.BMesh = getattr(adapter, "bm")
    bm_rings: List[List[bmesh.types.BMVert]] = []
    for i in range(count):
        if close_path:
            prev_idx = (i - 1) % seg_count
            next_idx = i % seg_count
            r_ref, u_ref, t_in = seg_frames[prev_idx]
            t_out = seg_frames[next_idx][2]
            bisect = t_in + t_out
            miter_n = bisect.normalized() if bisect.length > _EPS else t_out
            denom = t_in.dot(miter_n)
            apply_miter = True
        elif i == 0:
            r_ref, u_ref, t_in = seg_frames[0]
            miter_n = t_in
            denom = 1.0
            apply_miter = False
        elif i == count - 1:
            r_ref, u_ref, t_in = seg_frames[-1]
            miter_n = t_in
            denom = 1.0
            apply_miter = False
        else:
            r_ref, u_ref, t_in = seg_frames[i - 1]
            t_out = seg_frames[i][2]
            bisect = t_in + t_out
            miter_n = bisect.normalized() if bisect.length > _EPS else t_out
            denom = t_in.dot(miter_n)
            apply_miter = True

        denom_safe = denom if abs(denom) > 0.35 else (0.35 if denom >= 0.0 else -0.35)
        ring: List[bmesh.types.BMVert] = []
        for u_val, v_val in valid_profile:
            offset = r_ref * u_val + u_ref * v_val
            offset_len = offset.length
            if apply_miter and offset_len > _EPS:
                shift = -offset.dot(miter_n) / denom_safe
                max_shift = offset_len * 2.5
                if shift > max_shift:
                    shift = max_shift
                elif shift < -max_shift:
                    shift = -max_shift
                world_pt = pts[i] + offset + t_in * shift
            else:
                world_pt = pts[i] + offset
            ring.append(bm.verts.new(world_pt))
        bm_rings.append(ring)

    faces: List[bmesh.types.BMFace] = []
    n_prof = len(valid_profile)
    prof_segs = n_prof if close_profile else n_prof - 1
    ring_pairs = count if close_path else count - 1
    for i in range(ring_pairs):
        r0 = bm_rings[i]
        r1 = bm_rings[(i + 1) % count]
        for k in range(prof_segs):
            m = (k + 1) % n_prof
            f = _safe_new_face(bm, (r0[k], r0[m], r1[m], r1[k]))
            if f is not None:
                faces.append(f)

    if cap_ends and not close_path and close_profile and n_prof >= 3:
        f_start = _safe_new_face(bm, list(reversed(bm_rings[0])))
        if f_start is not None:
            faces.append(f_start)
        f_end = _safe_new_face(bm, bm_rings[-1])
        if f_end is not None:
            faces.append(f_end)

    _cleanup_unused_verts(bm, (v for ring in bm_rings for v in ring))
    return _finalize_part(adapter, faces, mat_name)


def add_radial_profile(
    builder: object,
    mat_name: MatRef,
    profile_rz: Sequence[Vec2],
    segments: int = 8,
    center: Vec3 = (0.0, 0.0, 0.0),
    rot_euler: Vec3 = (0.0, 0.0, 0.0),
    cap_bottom: bool = True,
    cap_top: bool = True,
    phase: float = 0.0,
) -> List[bmesh.types.BMVert]:
    """Revolve a sequence of `(radius, z)` points around local Z.

    Negative radii raise `ValueError`. Points with `0 <= radius <= 1e-5` collapse to
    a single shared pole vertex, producing clean triangle fans without degenerate faces.
    """
    adapter = _resolve_builder(builder)
    _validate_mat_ref(adapter, mat_name)
    seg_count = _require_strict_int(segments, "segments", min_val=3)
    ctr = _validate_vec3(center, "center")
    rot = _validate_vec3(rot_euler, "rot_euler")
    phase_f = _require_finite_float(phase, "phase")

    if len(profile_rz) < 2:
        raise ValueError("add_radial_profile requires at least 2 (radius, z) points")

    cleaned: List[Vec2] = []
    for idx, station in enumerate(profile_rz):
        r, z = _validate_vec2(station, f"profile_rz[{idx}]")
        if r < 0.0:
            raise ValueError(f"add_radial_profile radius must be >= 0.0, got {r} at index {idx}")
        if not cleaned or abs(r - cleaned[-1][0]) > _POLE_EPS or abs(z - cleaned[-1][1]) > _POLE_EPS:
            cleaned.append((r, z))
    if len(cleaned) < 2:
        raise ValueError("add_radial_profile points collapse to fewer than 2 distinct stations")
    if all(r <= _POLE_EPS for r, _ in cleaned):
        raise ValueError("add_radial_profile requires at least one station with radius > 1e-5")

    bm: bmesh.types.BMesh = getattr(adapter, "bm")
    angles = [phase_f + (2.0 * math.pi * i) / float(seg_count) for i in range(seg_count)]
    cos_sin = [(math.cos(a), math.sin(a)) for a in angles]

    rings: List[Tuple[bool, List[bmesh.types.BMVert]]] = []
    all_created_verts: List[bmesh.types.BMVert] = []
    for r, z in cleaned:
        if r <= _POLE_EPS:
            pv = bm.verts.new((0.0, 0.0, z))
            rings.append((True, [pv]))
            all_created_verts.append(pv)
        else:
            rv = [bm.verts.new((ca * r, sa * r, z)) for ca, sa in cos_sin]
            rings.append((False, rv))
            all_created_verts.extend(rv)

    faces: List[bmesh.types.BMFace] = []
    for idx in range(len(rings) - 1):
        is_p0, r0 = rings[idx]
        is_p1, r1 = rings[idx + 1]
        if is_p0 and is_p1:
            continue
        if is_p0:
            pole = r0[0]
            for i in range(seg_count):
                j = (i + 1) % seg_count
                f = _safe_new_face(bm, (pole, r1[j], r1[i]))
                if f is not None:
                    faces.append(f)
        elif is_p1:
            pole = r1[0]
            for i in range(seg_count):
                j = (i + 1) % seg_count
                f = _safe_new_face(bm, (r0[i], r0[j], pole))
                if f is not None:
                    faces.append(f)
        else:
            for i in range(seg_count):
                j = (i + 1) % seg_count
                f = _safe_new_face(bm, (r0[i], r0[j], r1[j], r1[i]))
                if f is not None:
                    faces.append(f)

    if cap_bottom and not rings[0][0]:
        f_bot = _safe_new_face(bm, list(reversed(rings[0][1])))
        if f_bot is not None:
            faces.append(f_bot)
    if cap_top and not rings[-1][0]:
        f_top = _safe_new_face(bm, rings[-1][1])
        if f_top is not None:
            faces.append(f_top)

    _cleanup_unused_verts(bm, all_created_verts)
    return _finalize_part(adapter, faces, mat_name, center=ctr, rot_euler=rot)


def _parse_hex_rgb(hex_color: str) -> Tuple[float, float, float]:
    """Parse a strict `#RRGGBB` hex string into sRGB floats in [0.0, 1.0]."""
    if not isinstance(hex_color, str) or _HEX_COLOR_RE.fullmatch(hex_color) is None:
        raise ValueError(f"Expected strict 6-digit #RRGGBB hex color, got {hex_color!r}")
    r = int(hex_color[1:3], 16) / 255.0
    g = int(hex_color[3:5], 16) / 255.0
    b = int(hex_color[5:7], 16) / 255.0
    return (r, g, b)


def assign_palette_uv(
    bm: bmesh.types.BMesh,
    faces: Iterable[bmesh.types.BMFace],
    cell_col: int,
    cell_row: int,
    grid_cols: int = 8,
    grid_rows: int = 8,
    inset: float = 0.25,
    collapse: bool = True,
    uv_layer_name: str = "UVMap",
) -> None:
    """Assign face loop UVs into a cell of a palette atlas using top-left grid origin.

    Row `0` is the top edge of the PNG image and column `0` is the left edge.
    When `collapse=True`, every loop UV of each valid face is placed at the exact
    cell center `(u_center, v_center)` for zero color bleed on constant-color swatches.
    When `collapse=False`, each face's loop positions are projected onto its local 2D
    tangent plane and normalized into the inset swatch rectangle (safe for n-gons).
    """
    cols = _require_strict_int(grid_cols, "grid_cols", min_val=1)
    rows = _require_strict_int(grid_rows, "grid_rows", min_val=1)
    col = _require_strict_int(cell_col, "cell_col", min_val=0, max_val=cols - 1)
    row = _require_strict_int(cell_row, "cell_row", min_val=0, max_val=rows - 1)
    inset_f = _require_finite_float(inset, "inset")
    if not (0.0 <= inset_f < 0.5):
        raise ValueError(f"inset must satisfy 0.0 <= inset < 0.5, got {inset_f}")
    if not isinstance(uv_layer_name, str) or not uv_layer_name.strip():
        raise ValueError("uv_layer_name must be a non-empty string")

    uv_layer = bm.loops.layers.uv.get(uv_layer_name)
    if uv_layer is None:
        uv_layer = bm.loops.layers.uv.new(uv_layer_name)

    u_center = (col + 0.5) / float(cols)
    v_center = 1.0 - (row + 0.5) / float(rows)

    if collapse:
        center_uv = (u_center, v_center)
        for f in faces:
            if not f.is_valid:
                continue
            for loop in f.loops:
                loop[uv_layer].uv = center_uv
    else:
        half_u = (0.5 - inset_f) / float(cols)
        half_v = (0.5 - inset_f) / float(rows)
        u_min_cell = u_center - half_u
        v_min_cell = v_center - half_v
        span_u_cell = 2.0 * half_u
        span_v_cell = 2.0 * half_v

        for f in faces:
            if not f.is_valid:
                continue
            loops = list(f.loops)
            if not loops:
                continue
            # Vertex transforms can leave a nonzero cached normal in the old orientation.
            f.normal_update()
            normal = f.normal
            if normal.length <= _EPS:
                center_uv = (u_center, v_center)
                for loop in loops:
                    loop[uv_layer].uv = center_uv
                continue
            hint = Vector((0.0, 0.0, 1.0)) if abs(normal.z) < 0.9 else Vector((1.0, 0.0, 0.0))
            tangent, bitangent, _ = _orthonormal_frame(normal, hint)
            centroid = f.calc_center_median()
            proj: List[Tuple[float, float]] = []
            for loop in loops:
                rel = loop.vert.co - centroid
                proj.append((rel.dot(tangent), rel.dot(bitangent)))
            pu_vals = [p[0] for p in proj]
            pv_vals = [p[1] for p in proj]
            pu_min, pu_max = min(pu_vals), max(pu_vals)
            pv_min, pv_max = min(pv_vals), max(pv_vals)
            pu_span = pu_max - pu_min
            pv_span = pv_max - pv_min
            for loop, (pu, pv) in zip(loops, proj):
                u = u_center if pu_span <= _EPS else u_min_cell + ((pu - pu_min) / pu_span) * span_u_cell
                v = v_center if pv_span <= _EPS else v_min_cell + ((pv - pv_min) / pv_span) * span_v_cell
                loop[uv_layer].uv = (u, v)


def create_palette_atlas_material(
    name: str,
    image_path_or_colors: Union[str, os.PathLike, Sequence[str], Dict[Tuple[int, int], str]],
    grid_cols: int = 8,
    grid_rows: int = 8,
    cell_px: int = 16,
    roughness: float = 0.85,
    metallic: float = 0.0,
    interpolation: str = "Closest",
    save_path: Optional[Union[str, os.PathLike]] = None,
    uv_layer_name: str = "UVMap",
    overwrite_existing: bool = False,
) -> bpy.types.Material:
    """Create or update a Principled BSDF material driven by a grid palette atlas image.

    `image_path_or_colors` accepts:
    - A path (`str` / `os.PathLike`) to an existing PNG image (remains external unless packed
      by caller; `save_path` is disallowed in existing-image mode).
    - A sequence of strict `#RRGGBB` strings laid out row-major from top-left `(col=0, row=0)`.
    - A mapping `{(col, row): "#RRGGBB"}` using strict integer grid coordinates.

    Synthesized images default unset cells to neutral gray `#808080`, are optionally saved
    to `save_path` as PNG, and are packed into the `.blend` datablock. Existing materials
    not created by this helper are never overwritten unless `overwrite_existing=True`.
    """
    if not isinstance(name, str) or not name.strip():
        raise ValueError("Material name must be a non-empty string")
    cols = _require_strict_int(grid_cols, "grid_cols", min_val=1)
    rows = _require_strict_int(grid_rows, "grid_rows", min_val=1)
    cpx = _require_strict_int(cell_px, "cell_px", min_val=1)
    rough = _require_finite_float(roughness, "roughness")
    metal = _require_finite_float(metallic, "metallic")
    if not (0.0 <= rough <= 1.0):
        raise ValueError(f"roughness must be in [0.0, 1.0], got {rough}")
    if not (0.0 <= metal <= 1.0):
        raise ValueError(f"metallic must be in [0.0, 1.0], got {metal}")
    if not isinstance(interpolation, str) or interpolation not in {"Linear", "Closest", "Cubic", "Smart"}:
        raise ValueError("interpolation must be one of Linear, Closest, Cubic, Smart")
    if not isinstance(uv_layer_name, str) or not uv_layer_name.strip():
        raise ValueError("uv_layer_name must be a non-empty string")

    existing_mat = bpy.data.materials.get(name)
    if existing_mat is not None and not existing_mat.get(_ATLAS_TAG) and not overwrite_existing:
        raise ValueError(
            f"Material {name!r} already exists and was not created by create_palette_atlas_material. "
            "Pass overwrite_existing=True or choose a different material name."
        )

    if isinstance(image_path_or_colors, (str, os.PathLike)):
        if save_path is not None:
            raise ValueError("save_path applies only when synthesizing an atlas from colors, not loading an existing image")
        img_path = os.path.abspath(os.fspath(image_path_or_colors))
        if not os.path.isfile(img_path):
            raise FileNotFoundError(f"Palette atlas image not found: {img_path}")
        # Avoid mutating colorspace on a shared image datablock used by other materials.
        already_loaded = any(
            im.filepath and os.path.abspath(bpy.path.abspath(im.filepath)) == img_path
            and im.colorspace_settings.name != "sRGB"
            for im in bpy.data.images
        )
        img = bpy.data.images.load(img_path, check_existing=not already_loaded)
        img.colorspace_settings.name = "sRGB"
        if img.size[0] < cols or img.size[1] < rows:
            raise ValueError(
                f"Atlas image size ({img.size[0]}x{img.size[1]}) is smaller than grid ({cols}x{rows})"
            )
    else:
        width = cols * cpx
        height = rows * cpx
        if width > _MAX_ATLAS_PX or height > _MAX_ATLAS_PX:
            raise ValueError(
                f"Requested atlas dimensions ({width}x{height} px) exceed maximum {_MAX_ATLAS_PX} px per side"
            )

        cell_colors: Dict[Tuple[int, int], Tuple[float, float, float]] = {}
        if isinstance(image_path_or_colors, dict):
            for coord, hex_val in image_path_or_colors.items():
                if not isinstance(coord, Sequence) or isinstance(coord, (str, bytes)) or len(coord) != 2:
                    raise ValueError(f"Palette coordinate must be a 2-tuple (col, row), got {coord!r}")
                col = _require_strict_int(coord[0], "coord[0]", min_val=0, max_val=cols - 1)
                row = _require_strict_int(coord[1], "coord[1]", min_val=0, max_val=rows - 1)
                cell_colors[(col, row)] = _parse_hex_rgb(hex_val)
        elif isinstance(image_path_or_colors, Sequence) and not isinstance(
            image_path_or_colors, (str, bytes, bytearray)
        ):
            max_cells = cols * rows
            if len(image_path_or_colors) > max_cells:
                raise ValueError(
                    f"Got {len(image_path_or_colors)} colors for a {cols}x{rows} ({max_cells}-cell) atlas"
                )
            for idx, hex_val in enumerate(image_path_or_colors):
                cell_colors[(idx % cols, idx // cols)] = _parse_hex_rgb(hex_val)
        else:
            raise TypeError(
                "image_path_or_colors must be a file path, sequence of #RRGGBB strings, or (col, row)->#RRGGBB dict"
            )

        img = bpy.data.images.new(
            name=f"{name}_Atlas",
            width=width,
            height=height,
            alpha=True,
        )
        img.colorspace_settings.name = "sRGB"

        fb_r, fb_g, fb_b = _parse_hex_rgb("#808080")
        pixels = [fb_r, fb_g, fb_b, 1.0] * (width * height)
        for (col, row), (r, g, b) in cell_colors.items():
            y_base = (rows - 1 - row) * cpx
            x_base = col * cpx
            for dy in range(cpx):
                row_offset = (y_base + dy) * width
                for dx in range(cpx):
                    off = (row_offset + x_base + dx) * 4
                    pixels[off] = r
                    pixels[off + 1] = g
                    pixels[off + 2] = b
                    pixels[off + 3] = 1.0

        img.pixels.foreach_set(pixels)
        img.update()

        if save_path is not None:
            out_path = os.path.abspath(os.fspath(save_path))
            out_dir = os.path.dirname(out_path)
            if out_dir:
                os.makedirs(out_dir, exist_ok=True)
            img.filepath_raw = out_path
            img.file_format = "PNG"
            img.save()
        img.pack()

    if existing_mat is None:
        mat = bpy.data.materials.new(name=name)
    else:
        mat = existing_mat

    if mat.node_tree is None:
        mat.use_nodes = True

    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    if overwrite_existing and not mat.get(_ATLAS_TAG):
        nodes.clear()

    mat[_ATLAS_TAG] = True

    out_node = nodes.get("CraftAtlasOutput") or next((n for n in nodes if n.type == "OUTPUT_MATERIAL"), None)
    if out_node is None:
        out_node = nodes.new("ShaderNodeOutputMaterial")
        out_node.name = "CraftAtlasOutput"

    bsdf = nodes.get("CraftAtlasBSDF")
    if bsdf is None:
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.name = "CraftAtlasBSDF"

    tex_node = nodes.get("CraftAtlasTex")
    if tex_node is None:
        tex_node = nodes.new("ShaderNodeTexImage")
        tex_node.name = "CraftAtlasTex"

    uv_node = nodes.get("CraftAtlasUV")
    if uv_node is None:
        uv_node = nodes.new("ShaderNodeUVMap")
        uv_node.name = "CraftAtlasUV"

    uv_node.uv_map = uv_layer_name
    tex_node.image = img
    tex_node.interpolation = interpolation

    for existing_link in list(tex_node.inputs["Vector"].links):
        links.remove(existing_link)
    links.new(uv_node.outputs["UV"], tex_node.inputs["Vector"])

    base_color_input = bsdf.inputs["Base Color"]
    for existing_link in list(base_color_input.links):
        links.remove(existing_link)
    links.new(tex_node.outputs["Color"], base_color_input)

    surface_input = out_node.inputs["Surface"]
    for existing_link in list(surface_input.links):
        links.remove(existing_link)
    links.new(bsdf.outputs["BSDF"], surface_input)

    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.45 if metal > 0.25 else 0.25
    return mat
