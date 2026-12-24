"""KyronixStudiosVFX production tools. Run python -I kit/forge.py --help"""

from pathlib import Path
import sys, os, json, shutil, subprocess, argparse

KIT = Path(__file__).resolve().parent
sys.path.insert(0, str(KIT / "production"))
import design, analysis, vault, textures
from compiler import compile_spec, validate, write, package, PROFILES, require


def read(p):
    return json.loads(Path(p).read_text(encoding="utf-8-sig"))


def executable(path=None):
    exe = path or os.getenv("BLENDER_EXE") or shutil.which("blender")
    if not exe:
        found = sorted(Path("C:/Program Files/Blender Foundation").glob("Blender */blender.exe"))
        if found:
            exe = str(found[-1])
    if not exe:
        raise FileNotFoundError("set BLENDER_EXE or pass --blender path")
    return exe


def catalog(a):
    if a.index:
        data = read(a.index)
        if a.vault or os.getenv("VFX_VAULT") or not Path(data["root"]).is_dir():
            data["root"] = str(vault.location(a.vault))
        return data
    try:
        root = vault.location(a.vault)
    except FileNotFoundError:
        if a.vault or os.getenv("VFX_VAULT") or a.action in ("find", "inspect", "fetch"):
            raise
        print("Desktop VFX Vault not found. Building without local suggestions.", file=sys.stderr)
        return None
    import hashlib

    cache = Path(os.getenv("LOCALAPPDATA") or Path.home() / ".cache") / "KyronixStudiosVFX"
    fingerprint = hashlib.sha256(("catalog-v6:" + str(root)).encode())
    # Avoid opening every file during lookup. Directory entries include size and timestamps on Windows.
    def walk(directory):
        with os.scandir(directory) as entries:
            for item in sorted(entries,key=lambda item:item.name):
                if item.is_dir(follow_symlinks=False):
                    if directory==root and item.name in (".obsidian","Source Files","Assets","Catalog"):continue
                    walk(Path(item.path))
                elif item.name.lower().endswith((".png",".jpeg",".jpg",".md",".rbxm",".rbxmx",".json",".mp4")):
                    st=item.stat()
                    fingerprint.update(f"{item.path}|{st.st_mtime_ns}|{st.st_size}".encode())
    walk(root)
    dest = cache / (fingerprint.hexdigest()[:20] + ".json")
    if not dest.exists():
        import contextlib

        import tempfile

        cache.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=cache) as work, contextlib.redirect_stdout(sys.stderr):
            pending = Path(work) / "catalog.json"
            result = vault.index(root, pending)
            os.replace(pending, dest)
            return result
    return read(dest)


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="action", required=True)

    def sub(k, output=True, cat=False):
        p = subs.add_parser(k)
        if output:
            p.add_argument("--out", type=Path, required=True)
        if cat:
            p.add_argument("--index")
            p.add_argument("--vault")
        return p

    sys.path.insert(0, str(KIT / "cinema"))
    import director
    director.install(sub)
    import focused
    focused.install(sub)
    p = sub("refine")
    p.add_argument("build", type=Path)
    p.add_argument("--video", required=True)
    p.add_argument("--direction", required=True)
    p.add_argument("--lock", action="append", default=[])
    p.add_argument("--draft", action="store_true")
    p.add_argument("--blender")
    p.add_argument("--vault")
    sub("index").add_argument("--vault")
    p = sub("parts", False)
    p.add_argument("query")
    p.add_argument("--vault")
    p.add_argument("--limit", type=int, default=8)
    sub("status",False).add_argument("--vault")
    sub("refresh",False).add_argument("--vault")
    p = sub("doctor", False)
    scope = p.add_mutually_exclusive_group()
    scope.add_argument("--vault")
    scope.add_argument("--standalone", action="store_true", help="Check the skill without a vault")
    p = sub("fetch", True, True)
    p.add_argument("id")
    p = sub("save", False)
    p.add_argument("build", type=Path)
    p.add_argument("--title", required=True)
    p.add_argument("--vault")
    p = sub("find", False, True)
    p.add_argument("text", nargs="?", default="")
    p.add_argument("--kind", default="")
    p.add_argument("--image")
    p.add_argument("--limit", type=int, default=6)
    p = sub("inspect", False, True)
    p.add_argument("id")
    p = sub("analyze")
    p.add_argument("video")
    p.add_argument("--config")
    p = sub("phases")
    p.add_argument("reference")
    p.add_argument("render")
    p.add_argument("--config")
    p = sub("compare")
    p.add_argument("reference")
    p.add_argument("render")
    p = sub("pack")
    p.add_argument("frames", type=Path)
    p = sub("design")
    p.add_argument("family", choices=design.FAMILIES)
    p.add_argument("--style", choices=["auto", *design.STYLES], default="auto")
    p.add_argument("--brief", default="")
    p.add_argument("--seed", type=int, default=17)
    p.add_argument("--palette", nargs=3)
    p.add_argument("--analysis")
    p.add_argument("--hit", type=float)
    p.add_argument("--duration", type=float)
    p.add_argument("--use-colors", action="store_true")
    p.add_argument("--arena", action="store_true")
    p.add_argument("--scale", type=float)
    p.add_argument("--density", type=float, default=1)
    p = sub("audit", False, True)
    p.add_argument("source")
    p.add_argument("--casts", type=int, default=3)
    p = sub("build", True, True)
    p.add_argument("source")
    p.add_argument("--profile", default="desktop", choices=PROFILES)
    p.add_argument("--blender")
    p.add_argument("--width", type=int, default=960)
    p.add_argument("--samples", type=int, default=8)
    p.add_argument("--fps", type=int, default=30)
    p.add_argument("--casts", type=int, default=3)
    p.add_argument("--aim", type=float, default=2.1)
    p.add_argument("--distance", type=float, default=1.0)
    p.add_argument("--fit",action="store_true",help="Thin repeated decorative meshes and record the changes")
    for flag in ["review", "movie", "no-blender", "fbx", "strict", "no-preview", "offline"]:
        p.add_argument("--" + flag, action="store_true")
    p = sub("ultimate", True, True)
    p.add_argument("family", choices=design.FAMILIES)
    p.add_argument("--brief", default="")
    p.add_argument("--style", choices=["auto", *design.STYLES], default="auto")
    p.add_argument("--profile", choices=PROFILES, default="high")
    p.add_argument("--seed", type=int, default=17)
    p.add_argument("--scale", type=float, default=6)
    p.add_argument("--density", type=float, default=1)
    p.add_argument("--movie", action="store_true")
    p.add_argument("--blender")
    p.add_argument("--card")
    p.add_argument("--analysis")
    p.add_argument("--hit", type=float)
    p = sub("create", True, True)
    from direction import WORDS

    p.add_argument("--text")
    p.add_argument("--image", action="append", default=[])
    p.add_argument("--video")
    p.add_argument("--direction")
    p.add_argument("--family", choices=list(WORDS))
    p.add_argument("--range-studs", type=float, help="Lance lane length in studs")
    p.add_argument("--lane-width", type=float, help="Lance lane width in studs")
    p.add_argument("--tier", choices=["standard", "arena", "mythic"])
    p.add_argument("--profile", choices=PROFILES, default="high")
    p.add_argument("--style", choices=["auto", *design.STYLES], default="auto")
    p.add_argument("--scale", type=float)
    p.add_argument("--density", type=float, default=1)
    p.add_argument("--hit", type=float)
    p.add_argument("--duration", type=float)
    p.add_argument("--seed", type=int, default=17)
    p.add_argument("--card")
    p.add_argument("--blender")
    p.add_argument("--movie", action="store_true")
    from arsenal import KINDS

    p.add_argument("--weapon", choices=KINDS)
    p.add_argument("--motion", choices="rain hover orbit throw return hold display".split())
    p.add_argument("--count", type=int)
    p.add_argument("--draft", action="store_true")
    import replication_cli
    replication_cli.install(sub)
    a = parser.parse_args()
    cmd = a.action
    if cmd in ("cinema", "animation"):
        return director.run(a)
    if getattr(a,"replication",False):
        if cmd=="optimise" and any("vault" in l for l in read(a.source)["layers"]):
            a.catalog=catalog(a)
        return replication_cli.run(a)
    if cmd=="status":
        from components import check
        try:
            root=vault.location(a.vault)
        except FileNotFoundError:
            if a.vault or os.getenv("VFX_VAULT"):
                raise
            from components import RELEASE
            print(json.dumps(dict(status="standalone",version=RELEASE,
                message="VFX Vault is separate. Run doctor --standalone or set VFX_VAULT."), indent=2))
            return
        data=check(root)
        print(json.dumps(dict(root=str(root),**data),indent=2))
        if data["status"]!="paired": raise SystemExit(1)
        return
    if cmd=="refresh":
        from library_index import refresh
        print(json.dumps(refresh(a.vault)))
        return
    if cmd=="shot": return focused.draft(a)
    if cmd == "parts":
        import components

        print(json.dumps(components.find(a.vault, a.query, a.limit), indent=2))
        return
    if cmd == "refine":
        import motion_study

        return motion_study.refine(a)
    if cmd in ("save", "doctor", "fetch"):
        import vault_ops

        if cmd == "save":
            data = vault_ops.save(a.vault, a.build, a.title)
        elif cmd == "fetch":
            data = vault_ops.fetch(catalog(a), a.id, a.out)
        else:
            if a.standalone:
                from standalone import verify
                data = verify()
            else:
                data = vault_ops.doctor(a.vault)
        print(json.dumps(data, indent=2))
        if data.get("errors"):
            raise SystemExit(1)
        return
    if cmd == "create":
        import tempfile
        from direction import compose

        with tempfile.TemporaryDirectory() as td:
            temp = Path(td)
            import components

            query = a.text or a.weapon or ""
            try:
                paired = vault.location(a.vault)
            except FileNotFoundError:
                if a.vault or os.getenv("VFX_VAULT"):
                    raise
                paired = None
            matches = []
            if paired:
                status = components.check(paired)
                if status["status"] != "paired":
                    print("Vault release", status, file=sys.stderr)
                elif query:
                    matches = components.find(paired, query, 5)
            spec = compose(a, temp, read)
            if matches:
                spec["research"] = [
                    {key: r[key] for key in ["title", "layer", "phase", "shape"]} for r in matches
                ]
            family = spec["direction"]["family"]
            print(family, spec["direction"]["tier"], spec["markers"])
            path = temp / "source.json"
            write(path, spec)
            if a.draft:
                try:
                    root = vault.location(a.vault)
                except FileNotFoundError:
                    root = None
                require(not root or not a.out.resolve().is_relative_to(root), "write outside vault")
                a.out.mkdir(parents=True)
                shutil.copy2(path, a.out)
            else:
                aim = dict(lotus=1.84, ice=2.64, storm=3.4, fire=2.26, celestial=3.04).get(family, 2.46)
                args = [
                    sys.executable,
                    "-I",
                    str(KIT / "forge.py"),
                    "build",
                    str(path),
                    "--out",
                    str(a.out),
                    "--review",
                    "--aim",
                    str(aim),
                    "--profile",
                    a.profile,
                    "--width",
                    "1120",
                    "--samples",
                    "10",
                    "--distance",
                    "1.14" if spec["direction"]["tier"] == "mythic" else "1",
                ]
                for key in ["index", "vault", "blender"]:
                    if getattr(a, key):
                        args += ["--" + key, getattr(a, key)]
                if a.movie:
                    args.append("--movie")
                subprocess.run(args, check=True)
            if a.video:
                shutil.copytree(temp / "study", a.out / "study")
                if a.movie and not a.draft:
                    from phases import match, compare as check

                    _, cfg = match(a.video)
                    if a.direction:
                        cfg.update(read(a.direction))
                    if not cfg.get("phases"):
                        from phases import sample_plan

                        start, end = read(temp / "study" / "analysis.json")["window"]
                        cfg["window"] = [start, end]
                        cfg["phases"] = sample_plan(
                            end - start, spec["hit"] * (end - start) / spec["duration"]
                        )
                        cfg["estimatedPhases"] = True
                    if cfg.get("phases"):
                        if "renderPhases" not in cfg:
                            cfg["renderPhases"] = {
                                k: min(
                                    t * spec["duration"] / (cfg["window"][1] - cfg["window"][0]),
                                    spec["duration"] - 0.04,
                                )
                                if "window" in cfg
                                else min(t, spec["duration"] - 0.04)
                                for k, t in cfg["phases"].items()
                            }
                        result = check(a.video, a.out / "preview.mp4", a.out / "comparison", cfg)
                        print(
                            "Inspect comparison/comparison.jpg and phases.json",
                            [n for n, v in result["phases"].items() if v["review"]],
                        )
        return
    if cmd == "ultimate":
        import spectacle, tempfile

        s = spectacle.apply(design.make(a.family, a.seed, a.style, a.brief), a.family, a.scale, a.density)
        if a.card:
            next(l for l in s["layers"] if l["kind"] == "particles" and l["rank"] == 1)["vault"] = a.card
        end = s["duration"]
        if a.analysis:
            ref = read(a.analysis)
            end = ref["window"][1] - ref["window"][0]
            s["study"] = {
                k: ref[k] for k in ("window", "palette", "styleHint", "peakTimes", "cutOrFlashCandidates")
            }
        if a.analysis or a.hit is not None:
            design.remap(s, a.hit if a.hit is not None else s["hit"] / s["duration"] * end, end)
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "source.json"
            write(path, s)
            aim = dict(lotus=1.65, ice=2.6, storm=3.45, fire=1.98, celestial=3.1)[a.family]
            args = [
                sys.executable,
                "-I",
                str(KIT / "forge.py"),
                "build",
                str(path),
                "--out",
                str(a.out),
                "--review",
                "--aim",
                str(aim),
                "--profile",
                a.profile,
                "--width",
                "1120",
                "--samples",
                "10",
            ]
            for key in ["index", "vault", "blender"]:
                if getattr(a, key):
                    args += ["--" + key, getattr(a, key)]
            if a.movie:
                args.append("--movie")
            subprocess.run(args, check=True)
        return
    if hasattr(a, "out"):
        try:
            root = vault.location(getattr(a, "vault", None))
        except FileNotFoundError:
            root = None
        if root:
            require(not a.out.resolve().is_relative_to(root), "write outside vault")
        a.out.parent.mkdir(parents=True, exist_ok=True)
    if cmd == "index":
        return vault.index(a.vault, a.out)
    if cmd == "find":
        print(
            json.dumps(
                vault.search(catalog(a), a.text, a.image, a.kind, a.limit), ensure_ascii=True, indent=2
            )
        )
        return
    if cmd == "inspect":
        print(json.dumps(vault.inspect(catalog(a), a.id), ensure_ascii=True, indent=2))
        return
    if cmd == "analyze":
        result = analysis.scan(a.video, a.out, read(a.config) if a.config else None)
        print(result["peakTimes"], result["styleHint"])
        return
    if cmd == "phases":
        from phases import compare as check, match

        _, defaults = match(a.reference)
        result = check(a.reference, a.render, a.out, {**defaults, **(read(a.config) if a.config else {})})
        print(
            "Inspect comparison.jpg and phases.json",
            [name for name, row in result["phases"].items() if row["review"]],
        )
        return
    if cmd == "compare":
        from review import compare

        def extract(path):
            return read(path) if path.lower().endswith(".json") else analysis.scan(path)

        report = compare(extract(a.reference), extract(a.render))
        write(a.out, report)
        print(report)
        return
    if cmd == "pack":
        return textures.pack(a.frames, a.out)
    if cmd == "design":
        ref = read(a.analysis) if a.analysis else None
        palette = a.palette or (ref["palette"][:3] if ref and a.use_colors else None)
        s = design.make(a.family, a.seed, a.style, a.brief, palette)
        if (
            a.arena
            or a.scale
            or any(
                k in a.brief.lower().split()
                for k in (
                    "huge",
                    "massive",
                    "extravagant",
                    "ultimate",
                    "arena",
                    "spectacular",
                    "cinematic",
                    "domain",
                )
            )
        ):
            import spectacle

            spectacle.apply(s, a.family, a.scale or 6, a.density)
        end = a.duration or (ref["window"][1] - ref["window"][0] if ref else s["duration"])
        hit = a.hit if a.hit is not None else s["hit"] * end / s["duration"]
        if ref:
            start = ref["window"][0]
            choices = [t - start for t in ref["peakTimes"] if 0.1 < t - start < end - 0.2]
            if a.hit is None and choices:
                hit = min(choices, key=lambda t: abs(t - hit))
            s["study"] = {
                k: ref[k] for k in ("window", "palette", "styleHint", "peakTimes", "cutOrFlashCandidates")
            }
        design.remap(s, hit, end)
        validate(s)
        write(a.out, s)
        print(s["markers"])
        return
    src = read(a.source)
    idx = None if getattr(a, "offline", False) else catalog(a)
    require(a.casts >= 1, "positive cast count required")
    if cmd == "audit":
        print(json.dumps([compile_spec(src, p, idx, a.casts)[1] for p in PROFILES], indent=2))
        return
    changes=None
    if a.fit:
        from budget import fit
        original=src
        src,spec,stats,changes=fit(src,a.profile,idx,a.casts)
    else:
        spec, stats = compile_spec(src, a.profile, idx, a.casts)
    if a.strict:
        require(not stats["warnings"], str(stats["warnings"]))
    require(
        1 <= a.fps <= 120
        and 128 <= a.width <= 4096
        and a.width % 2 == 0
        and 1 <= a.samples <= 4096
        and a.distance > 0,
        "check render settings",
    )
    require(not (a.no_blender and (a.review or a.fbx or a.movie)), "review, movie and FBX require Blender")
    if not a.no_blender:
        exe = executable(a.blender)
    out = a.out.resolve()
    out.mkdir()
    write(out / "source.json", src)
    if changes is not None:
        write(out/"budget.json",changes)
        write(out/"original.json",original)
    write(out / "audit.json", stats)
    if idx:
        write(
            out / "vault.json",
            dict(matches=vault.search(idx, src.get("brief") or src["name"]), used=stats["bindings"]),
        )
    spec["render"] = {
        k: getattr(a, k) for k in ("width", "fps", "samples", "movie", "review", "fbx", "aim", "distance")
    }
    spec["render"]["preview"] = not a.no_preview
    import soft

    soft.bake(out, spec)
    write(out / "compiled.json", spec)
    write(
        out / "manifest.json",
        dict(
            studsPerUnit=1,
            templates={n: dict(center=m["center"], size=m["size"]) for n, m in spec["geometry"].items()},
            masks={
                l["id"]: l["material"] + ".png" for l in spec["layers"] if l.get("material", "flat") != "flat"
            },
            textures={l["id"]: l["texture"] for l in spec["layers"] if "texture" in l},
        ),
    )
    if "weapon" in spec:
        write(out / "weapon.json", spec["weapon"])
    if "weapon" in spec or any(l.get("finish") for l in spec["layers"]):
        from finishes import bake

        bake(out, spec)
    package(spec, out)
    textures.bake(out, spec.get("seed", 17))
    print(stats)
    if not a.no_blender:
        with (out / "blender.log").open("w", encoding="utf8") as log:
            subprocess.run(
                [
                    exe,
                    "-b",
                    "--factory-startup",
                    "-t",
                    str(min(24, max(2, (os.cpu_count() or 4) * 3 // 4))) if "lane" in spec else "8",
                    "--python-exit-code",
                    "1",
                    "--python",
                    str(KIT / "production/blender.py"),
                    "--",
                    str(out),
                ],
                stdout=log,
                stderr=subprocess.STDOUT,
                check=True,
            )
        if a.movie:
            subprocess.run(
                [
                    analysis.ffmpeg_binary(),
                    "-v",
                    "error",
                    "-framerate",
                    str(a.fps),
                    "-start_number",
                    "1",
                    "-i",
                    str(out / "frames/%04d.png"),
                    "-pix_fmt",
                    "yuv420p",
                    "-crf",
                    "16",
                    "-movflags",
                    "+faststart",
                    str(out / "preview.mp4"),
                ],
                check=True,
            )
    print(out)


if __name__ == "__main__":
    try:
        run()
    except FileNotFoundError as error:
        raise SystemExit(str(error)) from None
