"""Sparse replacement frames for portable mesh motion and erosion."""

from copy import deepcopy
from math import pi, sin
from geometry import geom
from design import sample


def expand(spec, tracks):
    for track in tracks:
        layer = next(l for l in spec["layers"] if l["id"] == track["layer"])
        frames = track.get("frames", 6)
        if not 2 <= frames <= 24 or layer["kind"] != "mesh":
            raise ValueError("2..24 mesh frames")
        base = geom(spec["meshes"][layer["mesh"]])
        begin, end = (layer["keys"][i][0] for i in [0, -1])
        if (end - begin) / frames < 0.005:
            raise ValueError("retime the animated mesh")
        axis = track.get("axis", 1)
        extent = base["size"][axis]
        if not extent:
            raise ValueError("choose a non-flat deformation axis")
        spec["layers"].remove(layer)
        for i in range(frames):
            u = i / (frames - 1)
            a = round(begin + (end - begin) * i / frames, 6)
            b = round(begin + (end - begin) * (i + 1) / frames, 6)
            m = deepcopy(base)
            for v in m["vertices"]:
                w = 0.5 + (v[axis] - base["center"][axis]) / extent
                v[(axis + 1) % 3] += w * track.get("bend", 0) * sin(2 * pi * (u - w * track.get("waves", 1)))
            threshold = u * track.get("erosion", 0)
            valid = [
                j
                for j, uv in enumerate(base["uv"])
                if sum(q[1] for q in uv) / 3 + 0.079 * sin(j * 9.71) >= threshold or not threshold
            ]
            if not valid:
                continue
            name = layer["id"] + "Frame" + str(i)
            spec["meshes"][name] = dict(
                shape="mesh",
                vertices=m["vertices"],
                triangles=[m["triangles"][j] for j in valid],
                uv=[m["uv"][j] for j in valid],
            )
            start = sample(layer["keys"], a, layer.get("ease"))
            stop = sample(layer["keys"], b, layer.get("ease"))
            start[0] = a
            stop[0] = b
            if i + 1 < frames:
                stop[0] -= 0.000001
            spec["layers"].append(
                dict(
                    layer,
                    id=name,
                    mesh=name,
                    keys=[start] + [deepcopy(k) for k in layer["keys"] if a < k[0] < stop[0]] + [stop],
                )
            )
