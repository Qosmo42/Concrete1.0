"""Bake a camera-independent crossed strip approximation of native beams and trail history."""

from mathutils import Euler, Vector
from math import radians
from design import sample


def build(l, data, axis, obj, bpy, material, fps):
    def frame(name, t):
        keys = data.get("anchorKeys", {}).get(name)
        if keys:
            return sample(keys, max(keys[0][0], min(t, keys[-1][0])))
        return [0, [0] * 3, [0] * 3, [1] * 3, 1]

    def rot(k):
        return Euler(tuple(map(radians, k[2])), "ZYX").to_matrix()

    def line(t):
        k = sample(l["keys"], max(start, min(end, t)), l.get("ease"))
        a = frame(l.get("anchor"), t)
        p = Vector(a[1]) + rot(a) @ Vector(k[1])
        q = (
            Vector(frame(l["target"], t)[1])
            if l.get("target")
            else p + rot(a) @ rot(k) @ Vector([v * w for v, w in zip(l["endpoint"], k[3])])
        )
        return p, q, rot(a) @ rot(k) @ Vector((1, 0, 0))

    start, end = l["keys"][0][0], l["keys"][-1][0]
    trail = l["kind"] == "trail"
    n = 14

    def vertices(t):
        p, q, axisX = line(t)
        for j in range(n + 1):
            u = j / n
            b = 1 - u
            if trail:
                x, y, _ = line(t - u * l.get("lifetime", 0.2))
                yield axis @ x
                yield axis @ (x + (y - x) * b)
            else:
                w = (l.get("width", 0.35) * b + l.get("tip", 0.06) * u) * 0.5
                center = (
                    p * (b * b * (1 + 2 * u))
                    + q * (u * u * (1 + 2 * b))
                    + axisX * (l.get("curve", 0) * 3 * u * b * (b - u))
                )
                normal = (q - p).cross(Vector((0, 0, 1)))
                if normal.length < 0.001:
                    normal = Vector((1, 0, 0))
                for side in [-1, 1]:
                    yield axis @ (center + side * w * normal.normalized())

    m = bpy.data.meshes.new(l["id"] + "Proxy")
    m.from_pydata(list(vertices(start)), [], [(i, i + 1, i + 3, i + 2) for i in range(0, n * 2, 2)])
    ob = obj(l["id"], m)
    mat, alpha = material(l)
    m.materials.append(mat)
    ob.shape_key_add(name="Basis")
    for f in range(1, int(data["duration"] * fps) + 2):
        t = (f - 1) / fps
        k = sample(l["keys"], t, l.get("ease"))
        alpha.default_value = k[-1] if k else 0
        alpha.keyframe_insert(data_path="default_value", frame=f)
        if not k:
            continue
        key = ob.shape_key_add(name=str(f), from_mix=False)
        for pt, v in zip(key.data, vertices(t)):
            pt.co = v
        for off, value in ((-1, 0), (0, 1), (1, 0)):
            key.value = value
            key.keyframe_insert(data_path="value", frame=f + off)
