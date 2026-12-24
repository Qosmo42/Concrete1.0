"""Explicit local handoff of effect files. Never execute models or scripts."""

from pathlib import Path
from urllib.parse import quote
import tempfile, shutil, json, re, collections, xml.etree.ElementTree as ET
import vault

ORIGINALS = "KyronixStudiosVFX Originals"


def checked(path, root):
    if not path.resolve().is_relative_to(root) or path.is_symlink():
        raise ValueError(f"path outside the selected folder: {path}")
    return path


def doctor(folder=None):
    root = vault.location(folder)
    with tempfile.TemporaryDirectory() as td:
        import contextlib, sys

        with contextlib.redirect_stdout(sys.stderr):
            data = vault.index(root, Path(td) / "index.json")
    import components

    pairing = components.check(root)
    errors = list(data["missing"])
    if pairing["status"] == "mismatch":
        errors.append("version mismatch or missing files in paired collection")
    if pairing["status"] == "paired":
        from library_index import issues

        errors.extend(issues(root))
    if (root / "KyronixStudiosVFX Studio/release.json").exists():
        import offline_sources
        errors.extend(offline_sources.verify(root))
    indexed = {p for row in data["items"] for p in row["models"]}
    actual = {
        p.relative_to(root).as_posix()
        for p in (root / "Roblox Files").rglob("*")
        if p.suffix.lower() in (".rbxm", ".rbxmx")
    }
    for path in actual - indexed:
        errors.append("no effect note for " + path)
    for row in data["items"]:
        p = root / row["model"]
        if not p.is_file() or not p.stat().st_size:
            errors.append("empty " + row["model"])
        if row["kind"] == "Library effect" and not row.get("settings"):
            errors.append("missing particle settings " + row["id"])
        if row["kind"] == "Generated VFX":
            for item in (
                "source.json",
                "manifest.json",
                "audit.json",
                "Meshes.glb",
                "hero.png",
                "Modules/Ability.luau",
                "particles.json",
                "compiled.json",
            ):
                if not (p.parent / item).is_file():
                    errors.append(row["title"] + " missing " + item)
            if not list(p.parent.glob("*.blend")):
                errors.append(row["title"] + " missing Blender scene")
    return dict(
        root=str(root),
        pairing=pairing,
        models=len(actual),
        notes=len(data["items"]),
        thumbnails=len(data["features"]),
        kinds=dict(collections.Counter(r["kind"] for r in data["items"])),
        errors=errors,
    )


def fetch(data, code, out):
    root = vault.location(data["root"])
    row = next((r for r in data["items"] if r["id"] == code), None)
    if not row:
        raise ValueError("unknown model ID")
    model = vault.local(root, row["model"], root)
    if not model or not model.is_relative_to(root / "Roblox Files"):
        raise ValueError("missing local import model")
    if out.resolve().is_relative_to(root):
        raise ValueError("use a fresh output directory outside the vault")
    import offline_sources
    offline_sources.check_export(root, code, model)
    paths = [model]
    if row["kind"] == "Generated VFX":
        paths = [p for p in model.parent.rglob("*") if p.is_file()]
    elif row.get("settings"):
        paths.append(root / row["settings"])
    out.mkdir(parents=True, exist_ok=False)
    for p in paths:
        checked(p, model.parent)
        dest = out / p.relative_to(model.parent)
        dest.parent.mkdir(exist_ok=True, parents=True)
        shutil.copy2(p, dest)
    return dict(
        id=code, source=row["note"], model=str(out / model.name), files=len(paths)
    )


def save(folder, build, title):
    root = vault.location(folder)
    build = build.resolve()
    if (
        not re.fullmatch(r"[\w][\w -]{0,78}", title)
        or title != title.strip()
        or Path(title).is_reserved()
    ):
        raise ValueError(
            "use a short title with letters, numbers, underscores, spaces or hyphens"
        )
    assets = checked(root / "Roblox Files" / ORIGINALS / title, root)
    note = checked(root / ORIGINALS / (title + ".md"), root)
    if note.exists() or assets.exists():
        raise FileExistsError("effect already exists, use a unique title")
    if build.is_relative_to(root) or root.is_relative_to(build):
        raise ValueError("choose a separate build directory")
    for name in (
        "source.json",
        "compiled.json",
        "manifest.json",
        "audit.json",
        "hero.png",
        "Meshes.glb",
        "Modules/Ability.luau",
    ):
        if not checked(build / name, build).is_file():
            raise FileNotFoundError(name)
    spec = json.loads((build / "compiled.json").read_bytes())
    report = json.loads((build / "audit.json").read_bytes())
    model = checked(build / (spec["name"] + ".rbxmx"), build)
    scene = next(build.glob("*.blend"), None)
    if not scene or not ET.parse(model).findall(".//Item[@class='ModuleScript']"):
        raise ValueError("require a Blender scene and a Roblox kit")
    if report.get("warnings"):
        raise ValueError("resolve audit warnings before filing")
    for name in (
        json.loads((build / "manifest.json").read_bytes()).get("masks", {}).values()
    ):
        if not checked(build / name, build).is_file():
            raise FileNotFoundError(name)
    for parent in (assets.parent, note.parent):
        parent.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=assets.parent, prefix=".import-") as td:
        staged = Path(td) / title
        staged.mkdir()
        for p in build.rglob("*"):
            if (
                p.is_file()
                and p.relative_to(build).parts[0] != "frames"
                and p.suffix.lower()
                in (
                    ".png",
                    ".jpg",
                    ".jpeg",
                    ".webp",
                    ".json",
                    ".rbxm",
                    ".rbxmx",
                    ".rbxlx",
                    ".blend",
                    ".glb",
                    ".fbx",
                    ".obj",
                    ".mtl",
                    ".mp4",
                    ".mov",
                    ".luau",
                    ".wav",
                    ".ogg",
                    ".mp3",
                    ".tga",
                    ".exr",
                )
                and p.name != "vault.json"
            ):
                target = staged / p.relative_to(build)
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(checked(p, build), target)
        particles = [
            l for l in spec["layers"] if l["kind"] in ("particles", "beam", "trail")
        ]
        (staged / "particles.json").write_text(
            json.dumps(particles, indent=2), encoding="utf8"
        )
        rel = assets.relative_to(root).as_posix()
        links = [
            ("Roblox model", model.name),
            ("Blender", scene.name),
            ("Design", "source.json"),
            ("Meshes", "Meshes.glb"),
            ("Particle settings", "particles.json"),
            ("Asset map", "manifest.json"),
            ("Audit", "audit.json"),
        ]
        for label, name in (
            ("Studio place", title + ".rbxlx"),
            ("Studio recording", title + ".mp4"),
            ("Caster", "Modules/Cast.luau"),
            ("Profile checks", "profiles.json"),
        ):
            if (staged / name).is_file():
                links.append((label, name))
        if (staged / "budget.json").exists():
            links.extend(
                [
                    ("Budget changes", "budget.json"),
                    ("Original design", "original.json"),
                ]
            )
        if (staged / "weapon.json").exists():
            links.append(("Weapon sockets", "weapon.json"))
        if (staged / "preview.mp4").exists():
            links.append(("Animation", "preview.mp4"))
        body = (
            "---\nkind: Generated VFX\ncollection: "
            + ORIGINALS
            + "\ntags: [vfx/original]\n---\n\n[[VFX Library]]\n\n# "
            + title
            + "\n\n![["
            + rel
            + "/hero.png|780]]\n\n"
        )
        if spec.get("weapon"):
            wep = spec["weapon"]
            body = body.replace(
                "tags: [vfx/original]",
                f"tags: [vfx/original, vfx/weapon, {wep['kind']}, {wep['motion']}, {wep['style']}]",
            )
        for extra in staged.rglob("*"):
            if (
                extra.suffix.lower() in (".rbxmx", ".rbxm")
                and extra != staged / model.name
            ):
                relfile = extra.relative_to(staged).as_posix()
                links.append(("Additional model", relfile))
        body += " · ".join(
            f"[{label}](../{quote(rel + '/' + p)})" for label, p in links
        )
        body += f"\n\n{report['layers']} layers · {spec['duration']} seconds · {report['profile']} profile\n\nImport under ReplicatedStorage and use the Ability module. Test assets and performance in Studio.\n"
        if (staged / "Modules/Cast.luau").exists():
            body += "\nWarm Ability with editable meshes and call Cast.play(character, options) on the client. See [[Focused shots]].\n"
        staged.rename(assets)
        try:
            with note.open("x", encoding="utf8") as fp:
                fp.write(body)
        except Exception:
            assets.rename(staged)
            raise
    result = dict(model=str(assets / model.name), note=str(note))
    from components import check

    if check(root)["status"] == "paired":
        from library_index import refresh

        try:
            result["library"] = refresh(root)
        except (ValueError, KeyError, OSError) as exc:
            result["warning"] = "Saved. Retry refresh. " + str(exc)
    return result
