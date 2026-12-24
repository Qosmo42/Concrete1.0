"""Fit repeated decorations only. All edits happen on a private copy."""

from collections import defaultdict
from copy import deepcopy
import hashlib
from compiler import PROFILES, compile_spec


def fit(source, profile, idx=None, casts=3, initial=None):
    s = deepcopy(source)
    spec, report = initial or compile_spec(s, profile, idx, casts)
    before = deepcopy(report)
    removed = []
    *_, objects, triangles = PROFILES[profile]
    for _ in range(10):
        peak = report["peak"]
        pressure = max(
            report["layers"] / objects,
            2 * peak.get("transparentMeshes", 0) / objects,
            peak.get("triangles", 0) * max(1, casts / 2) / triangles,
        )
        if pressure <= 1:
            break
        groups = defaultdict(list)
        for layer in spec["layers"]:
            if layer["kind"] != "mesh" or any(
                layer.get(key)
                for key in (
                    "essential",
                    "world",
                    "vault",
                    "target",
                    "surface",
                    "finish",
                )
            ):
                continue
            ground_detail = (
                layer.get("anchor") == "Ground"
                and layer["id"].startswith(("shard_", "stone_", "bolt_", "root_"))
                and not any(key in s for key in ("contacts", "weapon", "lane", "world"))
            )
            if layer.get("anchor", "Origin") != "Origin" and not ground_detail:
                continue
            if not layer["id"].startswith(
                (
                    "FX_",
                    "Mythic_",
                    "stone_",
                    "shard_",
                    "orb_",
                    "flame_",
                    "root_",
                    "helix_",
                    "petal_",
                    "ring_",
                    "bolt_",
                    "chip_",
                    "spark_",
                    "ice_",
                    "ray_",
                    "star_",
                    "cloud_",
                )
            ):
                continue
            groups[(layer["mesh"], layer.get("anchor"))].append(layer)
        choices = []
        for (mesh, anchor), group in groups.items():
            if len(group) < 3:
                continue
            # Protect both ends of the sequence and a sample of the middle.
            group.sort(key=lambda l: l["keys"][0][0])
            for j, l in enumerate(group):
                if j in (0, len(group) - 1) or j % 5 == 0:
                    continue
                choices.append(
                    (
                        l["rank"] if anchor != "Ground" else -1,
                        len(spec["geometry"][mesh]["triangles"]),
                        hashlib.sha256(l["id"].encode()).hexdigest(),
                        l["id"],
                    )
                )
        if not choices:
            break
        count = max(1, round((1 - 1 / pressure) * report["layers"] * 0.94))
        omit = {item[-1] for item in sorted(choices, reverse=True)[:count]}
        removed.extend(sorted(omit))
        s["layers"] = [l for l in s["layers"] if l["id"] not in omit]
        spec, report = compile_spec(s, profile, idx, casts)
    return (
        s,
        spec,
        report,
        dict(
            profile=profile,
            casts=casts,
            removed=removed,
            original=before["peak"],
            originalWarnings=before["warnings"],
            peak=report["peak"],
            warnings=report["warnings"],
        ),
    )
