"""Video routes are lazy so old build commands don't require a video decoder."""

from pathlib import Path
import json


def install(sub):
    for op in (
        "study",
        "replicate",
        "exact",
        "inspired",
        "particles",
        "match-video",
        "fix",
        "optimise",
    ):
        p = sub(op)
        p.set_defaults(replication=True)
        if op in ("fix", "optimise"):
            p.add_argument("source", type=Path)
            if op == "optimise":
                p.add_argument("--index")
                p.add_argument("--vault")
            if op == "fix":
                p.add_argument("report", type=Path)
                p.add_argument("--lock", action="append", default=[])
            continue
        p.add_argument("video", type=Path)
        p.add_argument("--direction", type=Path)
        p.add_argument("--cache", type=Path)
        p.add_argument("--text", default="")
        p.add_argument("--vault")
        if op == "match-video":
            p.add_argument("render", type=Path)
            p.add_argument("--fps", type=int, default=30)
            p.add_argument("--previous", type=Path)
            p.add_argument("--lock", action="append", default=[])


def scope_review(rows, cfg):
    """Do not discard peripheral world evidence during a camera turn."""
    intervals = cfg.get("ignore", [])
    outside = [
        z["t"]
        for z in rows
        if any(a <= z["t"] < b for a, b in intervals)
        and z["area"] > 0.08
        and z["core"] < 0.001
    ]
    world = cfg.get("world") or {}
    return dict(
        worldCandidate=bool(outside or world),
        peripheralSampleTimes=outside,
        transition=world.get("transition","fade") if world else "none",
        scope="surround" if world else "inspect" if outside else "unconfirmed",
        ground="hide visual only"
        if world.get("hideFloor")
        else "surface response"
        if cfg.get("groundField")
        else "inspect",
        checks=[
            "Identify what persists when the source leaves view",
            "Confirm floor replacement versus local spill",
            "Check source, outward travel, floor crossing and sky takeover separately",
            "Reject a complete inner ring before hand clearance",
            "Inspect behind and below the actor",
            "Walk and cancel overlapping casts",
            "Keep the camera under player control",
        ],
    )


def run(a):
    import reconstruction as r
    from compiler import write, validate, compile_spec, PROFILES

    op = a.action
    if op in ("fix", "optimise"):
        src = r.read(a.source)
        validate(src)
        if op == "fix":
            from motion_study import revise

            report = r.read(a.report)
            if set(a.lock) - report["phases"].keys():
                raise ValueError("Unknown phase lock")
            src, changes = revise(src, report, a.lock)
            validate(src)
            a.out.mkdir(parents=True)
            write(a.out / "changes.json", dict(locks=a.lock, changed=changes))
            write(a.out / "source.json", src)
            print(
                len(changes),
                "candidate edits. Rebuild and compare against the previous report.",
            )
        else:
            profiles = {n: compile_spec(src, n, getattr(a,"catalog",None))[1] for n in PROFILES}
            a.out.mkdir(parents=True)
            write(a.out / "profiles.json", profiles)
        return
    cfg = r.read(a.direction) if a.direction else {}
    if op == "match-video":
        from replication_review import compare

        return compare(a, cfg)
    saved = None
    if op in ("study", "replicate", "exact", "particles") and not cfg.get("window"):
        content = r.digest(a.video)
        for recipe in sorted(
            (Path(__file__).resolve().parents[2] / "knowledge/replication").glob(
                "*.json"
            )
        ):
            preset = r.read(recipe)
            if content == preset.get("sha256"):
                saved = recipe.stem
                cfg = {**preset, **cfg}
                break
    scan = {
        k: v
        for k, v in cfg.items()
        if k
        in (
            "width",
            "roi",
            "masks",
            "occlusions",
            "keyRGB",
            "white",
            "hot",
            "floor",
            "window",
            "tracks",
            "resetAtCuts",
            "delta",
        )
    }
    info = r.study(a.video, a.out, scan, op == "exact", a.cache)
    write(a.out / "direction.json", cfg)
    rows = r.read(a.out / "timeline.json")
    from collections import Counter
    import numpy as np
    from phases import match
    import components

    known, defaults = match(a.video)
    known = known or saved
    roles = Counter(info["roles"])
    cues = []
    for i, j in info["phases"]["active"]:
        hit = max(range(i, j), key=lambda n: rows[n]["white"] + rows[n]["core"])
        cues.append(
            dict(
                start=rows[i]["t"],
                peak=rows[hit]["t"],
                last=rows[j - 1]["t"],
                roles=Counter(k for q in rows[i:j] for k in q["roles"]),
            )
        )
    notes = {}
    for name, q in zip(
        [
            "ring",
            "shadow",
            "streak_or_edge",
            "flecks",
            "flash_or_cut",
            "haze_or_solid",
            "body",
        ],
        [
            "sweep / rim",
            "angular ink silhouette",
            "test persistent tether versus trailing history",
            "emitter / instanced puncta",
            "verify cut versus held impact plate",
            "noise mask / depth layers",
            "tracked solid",
        ],
    ):
        if roles[name]:
            samples = [z for z in rows if name in z["roles"]]
            notes[name] = dict(
                hypothesis=q,
                first=samples[0]["t"],
                last=samples[-1]["t"],
                count=len(samples),
            )
    try:
        matches = components.find(
            a.vault,
            cfg.get("lookup") or a.text or ("ring" if roles["ring"] else "impact"),
            5,
        )
    except FileNotFoundError:
        matches = []
    write(
        a.out / "layers.json",
        dict(
            known=known,
            cues=cues,
            review=notes,
            vault=matches,
            space="image projections only",
            camera="analysis only",
            manual=cfg.get("observations", []),
        ),
    )
    write(a.out / "scope.json", scope_review(rows, cfg))
    print(
        info["frames"],
        "frames",
        info["detailFrames"],
        "native inspections",
        info["tracks"],
        "candidate tracks",
    )
    if op in ("study", "particles"):
        return
    if cfg.get("recipe") == "rift_gate":
        from rift_gate import build

        src = build(cfg, info, rows)
    else:
        import direction, tempfile
        from argparse import Namespace

        with tempfile.TemporaryDirectory() as tmp:
            opts = Namespace(
                fixed_view=True,
                video=str(a.video),
                text=a.text,
                image=[],
                direction=a.direction,
                vault=a.vault,
                weapon=None,
                motion=None,
                count=None,
                style="auto",
                tier=None,
                scale=None,
                density=1,
                hit=None,
                duration=None,
                range_studs=None,
                lane_width=None,
                card=None,
                family=None,
                seed=17,
                profile="high",
            )
            src = direction.compose(opts, Path(tmp), r.read)
        if (
            not known
            and op != "inspired"
            and not cfg.get("duration")
            and 0.4 < info["duration"] <= 180
        ):
            speed = info["duration"] / src["duration"]
            for ks in [l["keys"] for l in src["layers"]] + list(
                src.get("anchorKeys", {}).values()
            ):
                for k in ks:
                    k[0] *= speed
            for k in src["markers"]:
                src["markers"][k] *= speed
            for l in src["layers"]:
                if l["kind"] == "particles":
                    for k in ("lifetime", "lifetimeMin"):
                        if k in l:
                            l[k] *= speed
            src["duration"] = info["duration"]
            src["hit"] *= speed
    from reconstruction import apply_evidence

    if op != "inspired":
        apply_evidence(src, info, rows, cfg, a.out)
    from domain_sky import install as add_domain

    add_domain(src, cfg)
    from domain_sky import ground_field

    ground_field(src, cfg)
    src["fixedView"] = True
    src["referenceStudy"] = dict(
        sha256=info["sha256"],
        mode=op,
        window=info["window"],
        status="draft",
        camera="excluded",
    )
    validate(src)
    write(a.out / "source.json", src)
    print("Draft ready. Review anatomy, ink, occlusions and depth before building.")
