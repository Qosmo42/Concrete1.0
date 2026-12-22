"""Portable appearance packages and opt-in config plans. Never run package code."""

import hashlib
import json
import re
import shutil
import stat
import tempfile
import unicodedata
import zipfile
from pathlib import Path

import appearance_terminals as terminals

MAX_BYTES = 512 * 1024 * 1024
MAX_MANIFEST = 128 * 1024
MAX_FILES = 128
COLORS = "graphite red orange yellow green blue purple pink".split()
CHOICES = {
    "appearance": ["auto", "dark", "light"],
    "accent": ["multicolor"] + COLORS,
    "highlight": ["accent"] + COLORS,
    "glass": ["clear", "tinted"],
    "icons": ["default", "dark", "clear", "tinted"],
    "folder": ["default", "gray", "multicolor"] + COLORS,
}
IMAGES = {".png", ".jpg", ".jpeg", ".heic", ".heif", ".tif", ".tiff", ".webp", ".gif"}


def require(condition, msg):
    if not condition:
        raise ValueError(msg)


def _unique(items):
    result = {}
    for key, value in items:
        require(key not in result, "Duplicate JSON property")
        result[key] = value
    return result


def _keys(data, allowed):
    require(
        isinstance(data, dict) and data.keys() <= set(allowed),
        "Expected an object containing only " + ", ".join(sorted(allowed)),
    )


def _relative(value):
    require(
        isinstance(value, str)
        and 0 < len(value) <= 512
        and all(
            part and not part.startswith((".", "~")) and not part.endswith((" ", "."))
            for part in value.split("/")
        )
        and all(c.isprintable() and c not in ":\\" for c in value),
        "Unsafe asset path",
    )
    return Path(value)


def _image(value, directory):
    path = _relative(value)
    require(path.suffix.lower() in IMAGES, "Unsupported image extension")
    file = directory
    for part in path.parts:
        file = file / part
        require(not file.is_symlink(), "Symlinks are not allowed")
    require(
        file.is_file() and 0 < file.stat().st_size <= MAX_BYTES, "Missing, empty or oversized image"
    )
    with file.open("rb") as stream:
        header = stream.read(16)
    valid = (
        header.startswith(
            (b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff", b"GIF87a", b"GIF89a", b"II*\0", b"MM\0*")
        )
        or header[4:8] == b"ftyp"
        or (header[:4] == b"RIFF" and header[8:12] == b"WEBP")
    )
    require(valid, "Unrecognized image header")


# Only declarative choices are accepted from portable themes.
STYLES = ("reveal", "snow", "rain", "sunrise")
INTROS = ("auto", *STYLES, "none")
SCENES = {
    "snow": {
        "snow",
        "snowy",
        "snowfall",
        "winter",
        "wintertime",
        "wintry",
        "blizzard",
        "christmas",
        "frost",
        "frosty",
    },
    "rain": {
        "rain",
        "rainy",
        "rainfall",
        "drizzle",
        "downpour",
        "monsoon",
        "rainstorm",
        "thunderstorm",
    },
    "sunrise": {"sunrise", "dawn", "daybreak", "morning", "sunup"},
}


def transition(choice, *labels):
    """Prefer a curated style. Infer from whole words in title, then asset names."""
    if choice and choice != "auto":
        require(choice in INTROS, "Unsupported intro style")
        return choice
    for label in labels:
        words = set(re.findall("[a-z]+", re.sub(r"([a-z])([A-Z])", r"\1 \2", label).lower()))
        for style, cues in SCENES.items():
            if words & cues:
                return style
    return "reveal"


def _assets(wall):
    if not wall:
        return []
    layout = wall.get("layout", "repeat")
    require(layout in ("span", "repeat", "per-display"), "Invalid wallpaper layout")
    if "fit" in wall:
        require(
            layout == "span" and wall["fit"] in ("exact", "contain", "cover"),
            "fit requires span and exact, contain or cover",
        )
    if "intro" in wall:
        require(wall["intro"] in INTROS, "Unsupported intro style")
    payload = set(wall) - {"layout", "fit", "intro"}
    if layout == "per-display":
        displays = wall.get("displays")
        require(
            payload == {"displays"}
            and isinstance(displays, dict)
            and displays
            and all(re.fullmatch(r"main|left|right|[1-9][0-9]*", key) for key in displays),
            "Use a per-display map keyed by main, left, right or one-based index",
        )
        return list(displays.values())
    if payload == {"image"}:
        return [wall["image"]]
    if payload == {"light", "dark"}:
        return [wall["light"], wall["dark"]]
    frames = wall.get("frames")
    require(
        payload == {"frames"}
        and isinstance(frames, list)
        and 2 <= len(frames) <= 24
        and all(isinstance(f, dict) for f in frames),
        "Supply image, light and dark, or 2–24 frames",
    )
    if "time" in frames[0]:
        previous = -1
        for f in frames:
            require(
                set(f) == {"image", "time"}
                and type(f["time"]) in (int, float)
                and previous < f["time"] < 1
                and (previous >= 0 or f["time"] == 0),
                "Frame times must increase from 0 to less than 1",
            )
            previous = f["time"]
    else:
        for f in frames:
            require(
                set(f) == {"image", "altitude", "azimuth"}
                and all(type(f[k]) in (float, int) for k in ("altitude", "azimuth"))
                and -90 <= f["altitude"] <= 90
                and 0 <= f["azimuth"] <= 360,
                "Use altitude −90…90 and azimuth 0…360",
            )
    return [f["image"] for f in frames]


def _palette(values, limit=32):
    require(
        isinstance(values, list)
        and 2 <= len(values) <= limit
        and all(isinstance(c, str) and re.fullmatch("#[0-9a-fA-F]{6}", c) for c in values),
        f"Palette must contain 2–{limit} #RRGGBB colors",
    )


def _apps(apps):
    require(
        isinstance(apps, list)
        and all(isinstance(a, str) and (a in terminals.BUNDLES or a == "vscode") for a in apps)
        and len(set(apps)) == len(apps),
        "Use each supported app name at most once",
    )


def validate(manifest: dict, directory: Path) -> dict:
    """Check all manifest fields and referenced files without applying anything."""
    _keys(
        manifest,
        set(CHOICES)
        | {
            "name",
            "version",
            "dock",
            "wallpaper",
            "palette",
            "ansi",
            "terminalColors",
            "appleTerminalOpacity",
            "kittyExtended",
            "apps",
            "screenSaverSeconds",
            "wallpaperTint",
        },
    )
    name = manifest.get("name")
    require(
        isinstance(name, str)
        and re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9 _-]{0,63}", name)
        and name == name.strip(),
        "Invalid theme name",
    )
    require(
        type(manifest.get("version")) is int and manifest["version"] == 1,
        "Expected theme version 1",
    )
    for field, options in CHOICES.items():
        if field in manifest:
            require(
                manifest[field] in options, f"Invalid {field}. Choose from " + ", ".join(options)
            )
    if "wallpaperTint" in manifest:
        require(type(manifest["wallpaperTint"]) is bool, "Use a boolean for wallpaperTint")
    if "screenSaverSeconds" in manifest:
        seconds = manifest["screenSaverSeconds"]
        require(type(seconds) is int and 0 <= seconds <= 2147483647, "Invalid screen saver seconds")
    if "dock" in manifest:
        dock = manifest["dock"]
        _keys(
            dock,
            {"size", "position", "autohide", "magnification", "magnificationSize", "showRecents"},
        )
        for key, value in dock.items():
            if key in ("size", "magnificationSize"):
                require(type(value) is int and 16 <= value <= 128, "Dock size must be 16–128")
            elif key == "position":
                require(value in ("left", "right", "bottom"), "Invalid Dock position")
            else:
                require(type(value) is bool, "Use a boolean for Dock " + key)
    if "palette" in manifest:
        _palette(manifest["palette"])
    if "appleTerminalOpacity" in manifest:
        opacity = manifest["appleTerminalOpacity"]
        require(type(opacity) is int and 0 <= opacity <= 100, "Expected appleTerminalOpacity 0–100")
    if "terminalColors" in manifest:
        validate_overrides(manifest["terminalColors"])
    if "kittyExtended" in manifest:
        _palette(manifest["kittyExtended"], 240)
        require(
            len(manifest["kittyExtended"]) == 240 and "ansi" in manifest,
            "kittyExtended needs 240 colors and ansi",
        )
    if "ansi" in manifest:
        _palette(manifest["ansi"])
        require(len(manifest["ansi"]) == 16, "Expected exactly 16 ANSI colors")
    _apps(manifest.get("apps", []))
    if "wallpaper" in manifest:
        wall = manifest["wallpaper"]
        require(isinstance(wall, dict) and wall, "Wallpaper must be a nonempty object")
        for value in _assets(wall):
            _image(value, Path(directory))
    return manifest


def _files(directory):
    require(directory.is_dir() and not directory.is_symlink(), "Use a local theme directory")
    path = directory / "theme.json"
    require(
        not path.is_symlink() and path.is_file() and path.stat().st_size <= MAX_MANIFEST,
        "Missing or invalid theme.json",
    )
    data = validate(
        json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=_unique), directory
    )
    allowed = {"theme.json"} | set(_assets(data.get("wallpaper")))
    if (directory / "preview.png").exists():
        _image("preview.png", directory)
        allowed.add("preview.png")
    return data, sorted(allowed)


def _extract(source, dest):
    """No extractall, no stored permissions and no implicit case-insensitive collisions."""
    with zipfile.ZipFile(source) as bundle:
        entries = bundle.infolist()
        require(
            len(entries) <= MAX_FILES and sum(e.file_size for e in entries) <= MAX_BYTES,
            "Archive too large",
        )
        seen = set()
        for item in entries:
            require(
                item.orig_filename == item.filename and not item.flag_bits & 1, "Unsafe ZIP member"
            )
            relative = _relative(item.filename.removesuffix("/"))
            key = unicodedata.normalize("NFC", str(relative)).casefold()
            require(key not in seen, "Duplicate archive entry")
            seen.add(key)
            kind = stat.S_IFMT(item.external_attr >> 16)
            require(
                kind in (0, stat.S_IFDIR if item.is_dir() else stat.S_IFREG),
                "Archive contains symlink or special file",
            )
            if item.is_dir():
                continue
            require(
                str(relative) == "theme.json" or relative.suffix.lower() in IMAGES,
                "Unexpected file in ZIP",
            )
            path = dest / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            with bundle.open(item) as src, path.open("xb") as dst:
                shutil.copyfileobj(src, dst)


def _stage(source, staging):
    data, names = _files(source)
    require(
        len(names) <= MAX_FILES and sum((source / n).stat().st_size for n in names) <= MAX_BYTES,
        "Theme too large",
    )
    for name in names:
        dest = staging / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        with (source / name).open("rb") as src, dest.open("xb") as dst:
            shutil.copyfileobj(src, dst)
    require(_files(staging) == (data, names), "Source changed while copying")
    return data, names


def import_theme(source: Path, themes_root: Path) -> Path:
    source, root = Path(source), Path(themes_root)
    require(not source.is_symlink(), "Use a theme ZIP or directory, not a symlink")
    root.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root) as temp:
        staging = Path(temp) / "staging"
        staging.mkdir()
        if source.is_file():
            extracted = Path(temp) / "extracted"
            extracted.mkdir()
            _extract(source, extracted)
            source = extracted
        data, _ = _stage(source, staging)
        dest = root / data["name"]
        require(not dest.exists() and not dest.is_symlink(), "Theme already exists")
        staging.rename(dest)
        return dest


def export_theme(directory: Path, output: Path) -> Path:
    output = Path(output)
    with tempfile.TemporaryDirectory() as temp:
        _, names = _stage(Path(directory), Path(temp))
        output.parent.mkdir(parents=True, exist_ok=True)
        with output.open("xb") as stream:
            try:
                with zipfile.ZipFile(stream, "w") as archive:
                    for name in names:
                        archive.write(Path(temp) / name, name)
            except BaseException:
                output.unlink()
                raise
    return output


def app_paths(home: Path) -> dict:
    return {app: terminals.select(home, app) for app in terminals.paths(home)}


def _luminance(color):
    channels = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in channels]
    return sum(a * b for a, b in zip(linear, (0.2126, 0.7152, 0.0722)))


def validate_overrides(values):
    _keys(
        values,
        {"background", "foreground", "cursor", "selection_background", "selection_foreground"},
    )
    for value in values.values():
        require(
            isinstance(value, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", value),
            "Expected terminal color #RRGGBB",
        )


def app_colors(app: str, palette: list, overrides=None) -> dict:
    _apps([app])
    _palette(palette)
    overrides = overrides if app in terminals.BUNDLES and overrides is not None else {}
    validate_overrides(overrides)
    background = overrides.get("background", palette[0])

    def contrast(color):
        low, high = sorted((_luminance(background), _luminance(color)))
        return (high + 0.05) / (low + 0.05)

    foreground = max(palette[1:], key=contrast)
    if contrast(foreground) < 4.5:
        foreground = max(["#FFFFFF", "#000000"], key=contrast)
    foreground = overrides.get("foreground", foreground)
    accent = next((v for v in palette[1:] if v != foreground and contrast(v) >= 3), foreground)
    if app in terminals.BUNDLES:
        return {
            "background": background,
            "foreground": foreground,
            "cursor": accent,
            "selection_background": foreground,
            "selection_foreground": background,
            **overrides,
        }
    return {
        "editor.background": background,
        "editor.foreground": foreground,
        "editorCursor.foreground": accent,
        "editor.selectionBackground": accent + "45",
    }


def _kitty(text, colors, newline):
    start, end = "# BEGIN macos-appearance", "# END macos-appearance"
    block = newline.join([start, *(k + " " + v for k, v in colors.items()), end])
    if start not in text and end not in text:
        return text + (newline if text and not text.endswith("\n") else "") + block + newline
    require(text.count(start) == text.count(end) == 1, "Ambiguous Kitty managed block")
    before, _, rest = text.partition(start)
    old, _, after = rest.partition(end)
    lines = old.strip().splitlines()
    keys = ["background", "foreground", "cursor", "selection_background", "selection_foreground"]
    if len(lines) in (21, 261):
        keys.extend(f"color{i}" for i in range(len(lines) - 5))

    require(
        (not before or before.endswith("\n"))
        and (not after or after.startswith(("\r\n", "\n")))
        and len(lines) == len(keys)
        and all(re.fullmatch(key + " #[a-fA-F0-9]{6}", line) for key, line in zip(keys, lines)),
        "Kitty managed block was edited. Review it manually.",
    )
    return before + block + after


# Mask comments and trailing commas while preserving character offsets in VS Code JSONC.
def _jsonc(text):
    def mask(match):
        token = match[0]
        if token.startswith('"'):
            return token
        return re.sub(r"[^\r\n]", " ", token)

    clean = re.sub(r'"(?:[^"\\]|\\.)*"|//[^\n]*|/\*.*?\*/', mask, text, flags=re.S)
    clean = re.sub(r'"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])', mask, clean)
    data = json.loads(clean, object_pairs_hook=_unique)
    require(isinstance(data, dict), "VS Code settings must be a JSON object")
    return clean, data


def _properties(clean, opening):
    """Locate only direct members. The JSON decoder skips nested objects and arrays."""
    decoder = json.JSONDecoder()
    pos = opening + 1
    while True:
        pos = re.compile(r"\s*").match(clean, pos).end()
        if clean[pos] == "}":
            return
        key, pos = decoder.raw_decode(clean, pos)
        pos = re.compile(r"\s*:\s*").match(clean, pos).end()
        _, end = decoder.raw_decode(clean, pos)
        yield key, (pos, end)
        pos = re.compile(r"\s*").match(clean, end).end()
        if clean[pos] != ",":
            return
        pos += 1


def _vscode(text, colors, newline):
    text = text if text.strip() else "{}" + newline
    clean, data = _jsonc(text)
    target = "workbench.colorCustomizations"
    opening = clean.index("{")
    if target in data:
        require(isinstance(data[target], dict), "Expected workbench.colorCustomizations object")
        opening = dict(_properties(clean, opening))[target][0]
        indent = "    "
        updates = colors
    else:
        indent = "  "
        updates = {target: colors}
    members = dict(_properties(clean, opening))
    missing = []
    patches = []
    for key, value in updates.items():
        encoded = json.dumps(value, indent=2).replace("\n", newline + indent)
        if key in members:
            require(
                isinstance(data[target][key], str), "Unexpected non-string editor color setting"
            )
            patches.append((*members[key], encoded))
        else:
            missing.append(indent + json.dumps(key) + ": " + encoded)
    if missing:
        addition = (
            newline + ("," + newline).join(missing) + ("," if members else newline + indent[:-2])
        )
        patches.append((opening + 1, opening + 1, addition))
    for start, end, value in sorted(patches, reverse=True):
        text = text[:start] + value + text[end:]
    data.setdefault(target, {}).update(colors)
    require(_jsonc(text)[1] == data, "Unexpected VS Code configuration difference")
    return text


def allowed_path(home, path):
    return any(path in candidates for candidates in terminals.paths(home).values())


def app_text(path, home):
    current = home
    for part in path.relative_to(home).parts:
        current = current / part
        require(not current.is_symlink(), "Refusing symlinked app config")
    if not path.exists():
        return None
    require(path.is_file() and path.stat().st_size <= 4 * 1024 * 1024, "Invalid app config")
    return path.read_bytes().decode("utf-8")


def receipt(root, path, content):
    token = hashlib.sha256((str(path) + "\0" + content).encode()).hexdigest()
    return Path(root) / "generated" / token


def app_plan(
    apps: list, palette: list, home: Path, ansi=None, root=None, overrides=None, extended=None,
    apple_opacity=terminals.APPLE_OPACITY,
) -> list:
    """Prepare reversible edits from typed color data without running config code."""
    _apps(apps)
    if ansi is not None:
        _palette(ansi)
        require(len(ansi) == 16, "Expected exactly 16 ANSI colors")
    if extended is not None:
        _palette(extended, 240)
        require(len(extended) == 240 and ansi is not None, "Expected 240 additional Kitty colors")
    plans = []
    home = Path(home)
    terminals.check_locations(home, apps)
    shared = terminals.SHARED.intersection(apps)
    for app in apps:
        if len(shared) == 2 and app == "cmux":
            continue
        path = terminals.select(home, app)
        if app in shared and "cmux" in shared:
            path = terminals.select(home, "cmux")
        before = app_text(path, home)
        text = before or ""
        newline = "\r\n" if "\r\n" in text else "\n"
        colors = app_colors(app, palette, overrides)
        generated = False
        if app == "kitty":
            if ansi:
                colors.update({f"color{i}": v for i, v in enumerate(ansi + (extended or []))})
            after = _kitty(text, colors, newline)
        elif app == "vscode":
            after = _vscode(text, colors, newline)
        elif app in shared:
            after = terminals.ghost(text, colors, ansi, newline)
        elif app == "wezterm":
            after = terminals.wezterm(text, colors, ansi, newline)
            if after is None:
                generated = True
                path = terminals.paths(home)[app][-1]
                before = app_text(path, home)
                fields = terminals.wez_fields(colors, ansi)
                after = "[colors]\n" + "".join(
                    f"{key} = {json.dumps(value)}\n" for key, value in fields.items()
                )
        else:
            generated = True
            after = terminals.profile(app, colors, ansi, apple_opacity)
        if before == after:
            continue
        if generated and before is not None:
            require(
                root is not None and receipt(root, path, before).is_file(),
                f"Existing {app} output is unrecognized or was edited. Preserve it and review manually.",
            )
        plans.append(
            {
                "app": app,
                "path": str(path),
                "before": before,
                "after": after,
                "generated": generated,
            }
        )
    return plans
