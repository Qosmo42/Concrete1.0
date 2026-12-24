"""Blender-only ballistic proxies for the one-shot emitters. Never export preview geometry."""

from math import acos, hypot, radians, sin, cos, exp, log, pi
from random import Random
from mathutils import Vector, Euler


def build(layer, seed, axis, obj, bpy, parent, material, fps):
    t, p, rotation, _, _ = layer["keys"][0]
    duration = layer.get("lifetime", 1)
    rng = Random(str(seed) + layer["id"])
    spread = layer.get("spread", [180, 180])
    R = Euler(tuple(map(radians, rotation)), "ZYX").to_matrix()
    accel = axis @ Vector(layer.get("acceleration", [0, -4, 0]))
    speed = layer.get("speed", 5)
    drag = layer.get("drag", 2) * log(2)
    # One mesh per emitter, independent velocities. Key only the dispersion,
    # acceleration and particle radii, so large bursts stay editable.
    rays = []
    shell = []
    faces = []
    soft = layer.get("material") in ("powder", "glint", "falloff", "ignition")
    for i in range(layer["count"]):
        az = rng.random() * 2 * pi
        polar = radians(hypot(spread[0] * cos(az), spread[1] * sin(az)))
        elevation = acos(rng.uniform(cos(polar * 0.5), 1))
        velocity = axis @ R @ Vector((sin(elevation) * cos(az), cos(elevation), sin(elevation) * sin(az)))
        velocity *= rng.uniform(layer.get("speedMin", speed * 0.5), speed)
        size = rng.uniform(0.36, 0.67)
        start = len(shell)
        if soft:
            # Crossed sprites occupy the same volume from a side or end camera.
            angle = rng.uniform(-0.43, 0.43)
            for phi in (angle, angle + pi * 0.5):
                start = len(shell)
                for u, v in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
                    shell.append(Vector((u * sin(phi), u * cos(phi), v)) * size)
                    rays.append(velocity)
                faces.append(tuple(range(start, start + 4)))
            continue
        for j in range(3):
            for sign in [-1, 1]:
                v = Vector((0, 0, 0))
                v[j] = sign * size
                shell.append(v)
                rays.append(velocity)
        for a, b in [(0, 2), (2, 1), (1, 3), (3, 0)]:
            faces.extend([(start + a, start + b, start + 5), (start + b, start + a, start + 4)])
    mesh = bpy.data.meshes.new(layer["id"] + "Preview")
    mesh.from_pydata([(0, 0, 0)] * len(shell), [], faces)
    if soft:
        tex = mesh.uv_layers.new()
        for i in range(len(tex.data)):
            tex.data[i].uv = ((0, 0), (1, 0), (1, 1), (0, 1))[i % 4]
    o = obj(layer["id"], mesh)
    o["EmitterProxy"] = True
    o["ParticleCount"] = layer["count"]
    o.parent = parent
    base = axis @ Vector(p)
    o.location = base
    o.shape_key_add(name="Birth")
    drift = o.shape_key_add(name="Spread")
    radius = o.shape_key_add(name="Size")
    seq = layer.get("sequences", {})
    sizes = seq.get("Size", [[0, layer.get("width", 0.35)], [1, 0]])
    opacity = seq.get("Transparency", [[0, 0], [1, 1]])
    maxw = max(0.001, max(key[1] for key in sizes))
    for i, (v, r) in enumerate(zip(rays, shell)):
        drift.data[i].co = v * duration
        radius.data[i].co = r * maxw
    mat, alpha = material(layer)
    mesh.materials.append(mat)

    def val(keys, u):
        for a, b in zip(keys, keys[1:]):
            if a[0] <= u <= b[0]:
                return a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0])
        return keys[-1][1]

    life = layer.get("lifetime", 1)
    for i in range(17):
        dt = duration * i / 16
        u = dt / life
        f = 1 + (t + dt) * fps
        distance = dt if abs(drag) < 0.0001 else (1 - exp(-drag * dt)) / drag
        gravity = 0.5 * dt**2 if abs(drag) < 0.0001 else (dt - distance) / drag
        o.location = base + accel * gravity
        o.keyframe_insert(data_path="location", frame=f)
        drift.value = distance / duration
        radius.value = val(sizes, u) / maxw
        alpha.default_value = 1 - val(opacity, u)
        for k in (drift, radius):
            k.keyframe_insert(data_path="value", frame=f)
        alpha.keyframe_insert(data_path="default_value", frame=f)
    for time, hide in [(t - 1 / fps, True), (t, False), (t + duration, True)]:
        o.hide_render = o.hide_viewport = hide
        for prop in ("hide_render", "hide_viewport"):
            o.keyframe_insert(data_path=prop, frame=1 + time * fps)
