"""Puffy primitive library (runs inside Blender).

Every primitive returns a list of objects. Geometry is built with bmesh/curves only
(no operators) so it is deterministic and fast in background mode.
New shapes are added HERE once, never written inline per icon.
"""
import math
import bmesh
import bpy
from mathutils import Vector, Euler

# ---------------------------------------------------------------- helpers

def _link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _smooth(mesh):
    for p in mesh.polygons:
        p.use_smooth = True


def _subsurf(obj, levels):
    m = obj.modifiers.new("subsurf", "SUBSURF")
    m.levels = levels["preview"]
    m.render_levels = levels["render"]
    return m


def hex_to_linear(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, 1.0)


def make_clay_material(name, hex_color, mp):
    mat = bpy.data.materials.new(name)
    if hasattr(mat, "use_nodes"):
        mat.use_nodes = True
    p = mat.node_tree.nodes["Principled BSDF"]
    i = p.inputs
    i["Base Color"].default_value = hex_to_linear(hex_color)
    i["Roughness"].default_value = mp["roughness"]
    i["Subsurface Weight"].default_value = mp["subsurface_weight"]
    i["Subsurface Radius"].default_value = mp["subsurface_radius"]
    i["Subsurface Scale"].default_value = mp["subsurface_scale"]
    i["Sheen Weight"].default_value = mp["sheen_weight"]
    i["Sheen Roughness"].default_value = mp["sheen_roughness"]
    i["Specular IOR Level"].default_value = mp["specular_ior_level"]
    i["Coat Weight"].default_value = mp.get("coat_weight", 0.0)
    return mat


# ---------------------------------------------------------------- mesh primitives

def rounded_box(name, size, radius, levels, segments=5, radius_v=None, puff=0.0, dimples=None):
    """Box with soft edges. Uniform-density analytic mesh (clean silhouettes);
    'puff' inflates the flat faces. radius_v (vertical edges) -> disc/cylinder path.
    Optional dimples = [[x, y, z, r, depth], ...] carves smooth countersunk bowls (e.g. dice pips)."""
    if radius_v is not None:
        return _bevel_box(name, size, radius, levels, segments, radius_v)
    half = Vector(size) / 2
    r = min(radius, min(half) * 0.98)
    inner = Vector([h - r for h in half])
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=40 if dimples else 32, use_grid_fill=True)
    for v in bm.verts:
        p = Vector([v.co[i] * half[i] for i in range(3)])
        c = Vector([max(-inner[i], min(inner[i], p[i])) for i in range(3)])
        out = c + (p - c).normalized() * r
        if puff > 0:
            # blend radially toward a superellipsoid (|x/a|^e+|y/b|^e+|z/c|^e=1):
            # both shapes are smooth & convex along the same ray -> no waves
            e = 2.6
            s = sum(abs(out[i] / half[i]) ** e for i in range(3)) ** (-1.0 / e)
            out = out.lerp(out * s, min(puff, 1.0))
        if dimples:
            for dx, dy, dz, dr, ddepth in dimples:
                center = Vector((dx, dy, dz))
                dist = (out - center).length
                if dist < dr:
                    # Smooth raised-cosine indentation inward along the face normal
                    w = 0.5 * (1.0 + math.cos(math.pi * dist / dr))
                    ax = max(range(3), key=lambda k: abs(center[k]))
                    sign = 1.0 if center[ax] >= 0 else -1.0
                    out[ax] -= sign * ddepth * w
        v.co = out
    bm.to_mesh(me)
    bm.free()
    _smooth(me)
    obj = _link(bpy.data.objects.new(name, me))
    _subsurf(obj, levels)
    return [obj]


def _bevel_box(name, size, radius, levels, segments, radius_v):
    sx, sy, sz = size
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    bm.to_mesh(me)
    bm.free()
    min_half = min(sx, sy, sz) / 2
    r = min(radius, min_half * 0.98)
    rv = min(radius_v, min(sx, sy) / 2 * 0.98)
    width = max(r, rv)
    attr = me.attributes.new("bevel_weight_edge", "FLOAT", "EDGE")
    for e in me.edges:
        a, b = (me.vertices[k].co for k in e.vertices)
        vertical = abs(a.z - b.z) > 1e-6
        attr.data[e.index].value = (rv if vertical else r) / width
    _smooth(me)
    obj = _link(bpy.data.objects.new(name, me))
    bev = obj.modifiers.new("bevel", "BEVEL")
    bev.width = width
    bev.segments = segments
    bev.limit_method = "WEIGHT"
    bev.use_clamp_overlap = True
    bev.harden_normals = False
    _subsurf(obj, levels)
    return [obj]


def blob(name, radius, levels, scale=(1, 1, 1), cuts=6):
    """Quad-sphere (subsurf friendly). scale squashes it into eggs/clouds/drops."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        v.co = v.co.normalized() * radius
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    bm.to_mesh(me)
    bm.free()
    _smooth(me)
    obj = _link(bpy.data.objects.new(name, me))
    _subsurf(obj, levels)
    return [obj]


def torus(name, major, minor, levels, seg_major=48, seg_minor=16):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for i in range(seg_major):
        a = 2 * math.pi * i / seg_major
        ring = []
        for j in range(seg_minor):
            b = 2 * math.pi * j / seg_minor
            r = major + minor * math.cos(b)
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), minor * math.sin(b))))
        rings.append(ring)
    for i in range(seg_major):
        for j in range(seg_minor):
            r0, r1 = rings[i], rings[(i + 1) % seg_major]
            bm.faces.new((r0[j], r1[j], r1[(j + 1) % seg_minor], r0[(j + 1) % seg_minor]))
    bm.to_mesh(me)
    bm.free()
    _smooth(me)
    obj = _link(bpy.data.objects.new(name, me))
    _subsurf(obj, levels)
    return [obj]


def _catmull(pts, sub):
    """Smooth 2D polyline through pts (Catmull-Rom), sub samples per segment."""
    P = [pts[0]] + pts + [pts[-1]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for s in range(sub):
            t = s / sub
            out.append([0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
                               + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t ** 3) for k in (0, 1)])
    out.append(pts[-1])
    return out


def lathe(name, profile_pts, levels, segments=48, sub=6, inner_until=0):
    """Surface of revolution around Z. profile_pts = [[radius, z], ...] in order along the
    outline; start/end with radius 0 to close the poles. Bells, cups, rockets, bottles, domes.
    inner_until = profile point index where the inside surface ends: faces before it get
    material slot 1 (darker cavity via the part's inner_color)."""
    prof = _catmull([list(p) for p in profile_pts], sub)
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for r, z in prof:
        if r < 1e-4:
            rings.append([bm.verts.new((0.0, 0.0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * j / segments),
                                        r * math.sin(2 * math.pi * j / segments), z)) for j in range(segments)])
    inner_faces = []
    for idx, (a, b) in enumerate(zip(rings, rings[1:])):
        n_before = len(bm.faces)
        if len(a) == 1 and len(b) == 1:
            continue
        if len(a) == 1:
            for j in range(segments):
                bm.faces.new((a[0], b[j], b[(j + 1) % segments]))
        elif len(b) == 1:
            for j in range(segments):
                bm.faces.new((a[j], b[0], a[(j + 1) % segments]))
        else:
            for j in range(segments):
                bm.faces.new((a[j], b[j], b[(j + 1) % segments], a[(j + 1) % segments]))
        if idx < inner_until * sub:
            inner_faces += list(bm.faces)[n_before:]
    for f in inner_faces:
        f.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    _smooth(me)
    obj = _link(bpy.data.objects.new(name, me))
    _subsurf(obj, levels)
    return [obj]


def stadium(name, width, height, depth, levels, bevel=0.14, recess=0.0, rim=0.12, seg_arc=24, seg_flat=8):
    """True horizontal stadium/pill slab facing -Y (straight parallel top/bottom, true semicircular ends).
    With recess > 0, the front (-Y) face is genuinely hollowed into a smooth recessed track with
    inner faces assigned material slot 1 (part 'inner_color')."""
    r_out = height / 2.0
    half_l = max(width / 2.0 - r_out, 0.0)
    hy = depth / 2.0
    bev = min(bevel, hy * 0.85, r_out * 0.45)

    # Perimeter template: N = 2*M symmetric points around X axis (z=0), starting at right-most (+x, 0)
    # going CCW: right-top arc -> top straight -> left-top arc -> left-bottom arc -> bottom straight -> right-bottom
    top_pts = []  # each entry: (cx, cos_a, sin_a) so scaled point at s is (cx + s*r_out*cos_a, s*r_out*sin_a)
    for k in range(seg_arc // 2 + 1):  # 0 .. pi/2
        a = (math.pi / 2) * k / (seg_arc // 2)
        top_pts.append((half_l, math.cos(a), math.sin(a)))
    for k in range(1, seg_flat):  # straight top: +half_l -> -half_l
        x = half_l * (1.0 - 2.0 * k / seg_flat)
        top_pts.append((x, 0.0, 1.0))
    for k in range(seg_arc // 2 + 1):  # pi/2 .. pi
        a = math.pi / 2 + (math.pi / 2) * k / (seg_arc // 2)
        top_pts.append((-half_l, math.cos(a), math.sin(a)))
    M = len(top_pts) - 1  # index M is left-most (-x, 0); 0 is right-most (+x, 0)
    perim = list(top_pts) + [(cx, ca, -sa) for (cx, ca, sa) in reversed(top_pts[1:-1])]
    N = len(perim)

    # Cross-section profile: list of (scale_s, y_coord, is_inner) from front-center -> rim -> outside -> back-center
    if recess > 0.0:
        rec = min(recess, depth * 0.65)
        s_in = max((r_out - rim) / r_out, 0.25)
        s_rim_mid = (s_in + 1.0) / 2.0
        s_bev = max(1.0 - (bev / r_out) * 0.75, s_rim_mid + 0.02)
        fy = -hy + rec
        prof_pts = [
            (0.03, fy, True),
            (s_in * 0.45, fy, True),
            (s_in * 0.85, fy, True),
            (s_in - 0.03, fy, True),
            (s_in, fy - rec * 0.28, True),
            (s_in, -hy + rec * 0.22, True),
            (s_in + (1.0 - s_in) * 0.22, -hy + rec * 0.03, False),
            (s_rim_mid, -hy, False),
            (s_bev, -hy, False),
            (1.0, -hy + bev * 0.65, False),
            (1.0, -hy + bev * 1.3, False),
            (1.0, hy - bev * 1.3, False),
            (1.0, hy - bev * 0.65, False),
            (s_bev, hy, False),
            (0.55, hy, False),
            (0.03, hy, False),
        ]
    else:
        s_bev = max(1.0 - (bev / r_out) * 0.8, 0.3)
        prof_pts = [
            (0.03, -hy, False),
            (0.55, -hy, False),
            (s_bev, -hy, False),
            (1.0, -hy + bev * 0.65, False),
            (1.0, hy - bev * 0.65, False),
            (s_bev, hy, False),
            (0.55, hy, False),
            (0.03, hy, False),
        ]

    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for s, y, _ in prof_pts:
        ring = [bm.verts.new((cx + s * r_out * ca, y, s * r_out * sa)) for (cx, ca, sa) in perim]
        rings.append(ring)

    inner_faces = []
    for idx in range(len(rings) - 1):
        r0, r1 = rings[idx], rings[idx + 1]
        is_in = prof_pts[idx][2] and prof_pts[idx + 1][2]
        n0 = len(bm.faces)
        for j in range(N):
            jn = (j + 1) % N
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
        if is_in:
            inner_faces += list(bm.faces)[n0:]

    # Close front center (rings[0]) and back center (rings[-1]) cleanly across the spine
    for ring, is_in in ((rings[0], prof_pts[0][2]), (rings[-1], False)):
        n0 = len(bm.faces)
        bm.faces.new((ring[0], ring[1], ring[N - 1]))
        for i in range(1, M - 1):
            bm.faces.new((ring[i], ring[i + 1], ring[N - i - 1], ring[N - i]))
        bm.faces.new((ring[M - 1], ring[M], ring[M + 1]))
        if is_in:
            inner_faces += list(bm.faces)[n0:]

    for f in inner_faces:
        f.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    _smooth(me)
    obj = _link(bpy.data.objects.new(name, me))
    _subsurf(obj, levels)
    return [obj]


def leaf(name, length, width, thickness, levels, arch=0.14, droop=0.06, cup=0.14, nu=20, nv=16):
    """Organic 3D puffy leaf starting at (0,0,0) and growing along +X with natural arch, gentle droop
    and slight transverse cup (like a real sprout leaf, never a flat cutout)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    v_start = bm.verts.new((0.0, 0.0, 0.0))
    rings = []
    for i in range(1, nu):
        u = i / nu
        w_half = (width / 2.0) * (math.sin(math.pi * (u ** 0.72)) ** 0.85)
        t_half = (thickness / 2.0) * (0.22 + 0.78 * math.sin(math.pi * (u ** 0.78)))
        x = u * length
        z_mid = arch * math.sin(math.pi * u) - droop * (u * u)
        ring = []
        for j in range(nv):
            phi = 2.0 * math.pi * j / nv
            v = math.cos(phi)  # -1..1 across leaf width
            y = v * w_half
            z_cross = math.sin(phi) * t_half + cup * (v * v) * w_half
            ring.append(bm.verts.new((x, y, z_mid + z_cross)))
        rings.append(ring)
    v_end = bm.verts.new((length, 0.0, -droop))

    # Cap base
    for j in range(nv):
        bm.faces.new((v_start, rings[0][(j + 1) % nv], rings[0][j]))
    # Body quads
    for a, b in zip(rings, rings[1:]):
        for j in range(nv):
            jn = (j + 1) % nv
            bm.faces.new((a[j], a[jn], b[jn], b[j]))
    # Cap tip
    for j in range(nv):
        bm.faces.new((rings[-1][j], rings[-1][(j + 1) % nv], v_end))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    _smooth(me)
    obj = _link(bpy.data.objects.new(name, me))
    _subsurf(obj, levels)
    return [obj]


# ---------------------------------------------------------------- curve primitives

def _curve_obj(name, cu):
    obj = _link(bpy.data.objects.new(name, cu))
    return obj


def stroke(name, points, thickness, levels, round_caps=True, depth_scale=1.0):
    """Tube along a 2D path drawn in the front (XZ) plane. points=[[x,z],...].
    depth_scale > 1 widens along Y (flat ergonomic headband/strap instead of round hose)."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_mode = "ROUND"
    cu.bevel_depth = thickness / 2
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    cu.resolution_u = 12
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = (p[0], 0.0, p[1])
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    sp.use_smooth = True
    obj = _curve_obj(name, cu)
    if depth_scale != 1.0:
        obj.scale = (1.0, depth_scale, 1.0)
    objs = [obj]
    if round_caps:
        for k, p in ((0, points[0]), (1, points[-1])):
            cap = blob(f"{name}_cap{k}", thickness / 2, levels, cuts=4)[0]
            cap.location = (p[0], 0.0, p[1])
            cap.parent = obj
            objs.append(cap)
    return objs


def arch(name, span, thickness, height, levels, legs=(0.0, 0.0), n=10):
    """Padlock shackle / handle: two legs + semicircle top, in XZ plane.
    legs = [extra_left, extra_right]: extend a leg downward (padlock hinge leg stays
    inside the body while the short leg pulls free)."""
    r = span / 2
    top = height - r
    pts = [[-r, -legs[0]], [-r, top * 0.5]]
    for i in range(n + 1):
        a = math.pi - math.pi * i / n
        pts.append([r * math.cos(a), top + r * math.sin(a)])
    pts += [[r, top * 0.5], [r, -legs[1]]]
    return stroke(name, pts, thickness, levels, round_caps=True)  # open leg end must look finished


PROFILES = {
    # normalized outlines in [-0.5, 0.5]; "v" = sharp (vector) corner, else smooth
    "keyhole": [[-0.13, -0.45, "v"], [0.13, -0.45, "v"], [0.07, -0.04], [0.17, 0.05],
                [0.22, 0.2], [0.0, 0.43], [-0.22, 0.2], [-0.17, 0.05], [-0.07, -0.04]],
    "heart": [[0.0, -0.45, "v"], [0.3, -0.12], [0.45, 0.15], [0.33, 0.38], [0.14, 0.38],
              [0.0, 0.24, "v"], [-0.14, 0.38], [-0.33, 0.38], [-0.45, 0.15], [-0.3, -0.12]],
    "plus": [[-0.15, 0.45], [0.15, 0.45], [0.15, 0.15, "v"], [0.45, 0.15], [0.45, -0.15],
             [0.15, -0.15, "v"], [0.15, -0.45], [-0.15, -0.45], [-0.15, -0.15, "v"],
             [-0.45, -0.15], [-0.45, 0.15], [-0.15, 0.15, "v"]],
    # outer tips smooth (puffy), inner corners sharp (keeps the star readable)
    "star": [[0.5 * 0.95 * math.sin(2 * math.pi * k / 10) * (1 if k % 2 == 0 else 0.5),
              0.5 * 0.95 * math.cos(2 * math.pi * k / 10) * (1 if k % 2 == 0 else 0.5)] + ([] if k % 2 == 0 else ["v"])
             for k in range(10)],
}


def profile(name, shape, scale, depth, bevel, levels, holes=None):
    """Extruded rounded 2D outline facing the camera front (-Y).
    Optional holes = [ [[x,y(,"v")],...], ... ] carves real beveled holes in the 2D shape."""
    pts = PROFILES[shape] if isinstance(shape, str) else shape
    sx, sy = (scale, scale) if not isinstance(scale, (list, tuple)) else scale
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = max(depth / 2 - bevel, 0.001)
    cu.bevel_depth = bevel
    cu.bevel_resolution = 4
    cu.resolution_u = 12

    def _add_loop(loop_pts):
        sp = cu.splines.new("BEZIER")
        sp.bezier_points.add(len(loop_pts) - 1)
        for bp, p in zip(sp.bezier_points, loop_pts):
            bp.co = (p[0] * sx, p[1] * sy, 0.0)
            t = "VECTOR" if (len(p) > 2 and p[2] == "v") else "AUTO"
            bp.handle_left_type = bp.handle_right_type = t
        sp.use_cyclic_u = True
        sp.use_smooth = True

    _add_loop(pts)
    for h in (holes or []):
        _add_loop(h)
    obj = _curve_obj(name, cu)
    obj.rotation_euler = (math.radians(90), 0, 0)  # XY outline -> faces -Y
    return [obj]


# ---------------------------------------------------------------- dispatcher

def build_part(spec, levels, segments):
    """spec: one entry of spec.json 'parts'. Returns list of objects (first = main)."""
    n, prim = spec["name"], spec["prim"]
    if prim == "rounded_box":
        objs = rounded_box(n, spec["size"], spec.get("radius", 0.3), levels, segments,
                           spec.get("radius_v"), spec.get("puff", 0.0), spec.get("dimples"))
    elif prim == "pill":  # capsule along Z
        r, L = spec["radius"], spec["length"]
        objs = rounded_box(n, [2 * r, 2 * r, max(L, 2 * r)], r * 0.98, levels, segments)
    elif prim == "disc":  # truly round rounded cylinder along Z (coins, buttons, snouts, collars)
        r, h = spec["radius"], spec["depth"] / 2
        e = min(spec.get("edge", h * 0.8), h * 0.95, r * 0.5)
        objs = lathe(n, [[0, -h], [r * 0.5, -h], [r - e, -h], [r, -h + e], [r, h - e], [r - e, h],
                         [r * 0.5, h], [0, h]], levels, segments=64, sub=4)
    elif prim == "blob":
        objs = blob(n, spec["radius"], levels, spec.get("scale", (1, 1, 1)))
    elif prim == "torus":
        objs = torus(n, spec["major"], spec["minor"], levels)
    elif prim == "lathe":
        objs = lathe(n, spec["profile"], levels, inner_until=spec.get("inner_until", 0))
    elif prim == "stadium":
        objs = stadium(n, spec["width"], spec["height"], spec["depth"], levels,
                       bevel=spec.get("bevel", 0.14), recess=spec.get("recess", 0.0), rim=spec.get("rim", 0.12))
    elif prim == "leaf":
        objs = leaf(n, spec["length"], spec["width"], spec.get("thickness", 0.11), levels,
                    arch=spec.get("arch", 0.14), droop=spec.get("droop", 0.06), cup=spec.get("cup", 0.14))
    elif prim == "arch":
        objs = arch(n, spec["span"], spec["thickness"], spec["height"], levels, spec.get("legs", (0.0, 0.0)))
    elif prim == "stroke":
        objs = stroke(n, spec["points"], spec["thickness"], levels, spec.get("round_caps", True),
                      spec.get("depth_scale", 1.0))
    elif prim == "profile":
        objs = profile(n, spec["shape"], spec.get("scale", 1.0), spec.get("depth", 0.15),
                       spec.get("bevel", 0.04), levels, spec.get("holes"))
    else:
        raise ValueError(f"unknown prim '{prim}' (part {n})")
    main = objs[0]
    if "rot" in spec:
        base = Euler(main.rotation_euler)
        add = [math.radians(a) for a in spec["rot"]]
        main.rotation_euler = (base.x + add[0], base.y + add[1], base.z + add[2])
    return objs


PRIMS = ["rounded_box", "pill", "disc", "blob", "torus", "lathe", "stadium", "leaf", "arch", "stroke", "profile"]
