"""Static terminal config and profile adapters. No terminal command or user Lua is run."""

import base64
import hashlib
import json
import os
import plistlib
import re
import subprocess
from pathlib import Path

BUNDLES = {
    "kitty": ("kitty", "kitty"),
    "ghostty": ("Ghostty", "ghostty"),
    "iterm2": ("iTerm", "iTerm2"),
    "terminal": ("Terminal", "Terminal"),
    "warp": ("Warp", "stable"),
    "cmux": ("cmux", "cmux"),
    "wezterm": ("WezTerm", "wezterm-gui"),
}
SHARED = {"ghostty", "cmux"}
NAME = "macos-appearance"
APPLE_OPACITY = 82  # Terminal uses opacity percent, inverse of transparency.
GUID = "7a74f030-916f-4d58-ae4c-c45b7e5dfac3"
ANSI = "black red green yellow blue magenta cyan white".split()
ALIAS = {"apple-terminal": "terminal", "iterm": "iterm2"}
HINTS = {
    "kitty": "Reload Kitty if the saved colors are not visible.",
    "ghostty": "Reload Ghostty with Command-Shift-comma. cmux can share this file.",
    "cmux": "Reload cmux with Command-Shift-comma. Ghostty can share this file.",
    "iterm2": "Select macos-appearance from iTerm2 Profiles. Existing defaults stay intact.",
    "terminal": (
        "Import the latest macos-appearance.terminal in Terminal > Settings > Profiles. "
        "Test in a new window. macOS controls title bar and tab bar colors. "
        "Default and General > On startup are separate. Undo covers the file only."
    ),
    "warp": "Choose macos-appearance under Warp Settings > Appearance > Themes.",
    "wezterm": "WezTerm normally reloads its config automatically.",
}
TOML_HELP = 'Select color_scheme = "macos-appearance" in the active WezTerm config. Existing Lua was left intact.'


def inventory(home):
    home = Path(home)
    try:
        table = subprocess.check_output(
            ["/bin/ps", "-axww", "-o", "uid=,comm="], text=True, timeout=4
        )
        running = {
            parts[1]
            for line in table.splitlines()
            if len(parts := line.split(None, 1)) == 2 and parts[0] == str(os.getuid())
        }
    except (OSError, ValueError, subprocess.SubprocessError):
        running = None
    result = {}
    for app, (bundle, exe) in BUNDLES.items():
        paths = [
            root / (bundle + ".app")
            for root in (
                Path("/Applications"),
                home / "Applications",
                Path("/System/Applications/Utilities"),
            )
        ]
        if app == "iterm2":
            paths.extend([path.with_name("iTerm2.app") for path in paths])
        active = (
            None
            if running is None
            else any(
                path.endswith(f"/{p.name}/Contents/MacOS/{name}")
                for path in running
                for p in paths
                for name in {exe, bundle, bundle.lower()}
            )
        )
        installed = bool(active) or any((path / "Contents/Info.plist").is_file() for path in paths)
        result[app] = {"installed": installed, "running": active}
    return result


def expand(selection, home):
    selection = [ALIAS.get(k, k) for k in selection]
    if not selection:
        return []
    found = (
        inventory(home) if SHARED.intersection(selection) or "all-terminals" in selection else {}
    )
    detected = {k for k, v in found.items() if v["installed"]}
    if "all-terminals" in selection:
        if not detected:
            raise ValueError("No supported terminal bundles detected")
        selection = [k for k in selection if k != "all-terminals"] + [
            k for k in BUNDLES if k in detected
        ]
    if SHARED.intersection(selection) and SHARED.intersection(detected).difference(selection):
        raise ValueError("Ghostty and cmux share colors. Select both explicitly or leave both out.")
    return list(dict.fromkeys(selection))


def paths(home):
    base = Path(home)
    support = base / "Library/Application Support"
    ghost = [
        root / key
        for root in (base / ".config/ghostty", support / "com.mitchellh.ghostty")
        for key in ("config.ghostty", "config")
    ]
    wez = [base / ".config/wezterm/wezterm.lua", base / ".wezterm.lua"]
    return {
        "kitty": [base / ".config/kitty/kitty.conf"],
        "vscode": [support / "Code/User/settings.json"],
        "ghostty": ghost,
        "cmux": ghost[1::2],
        "iterm2": [support / f"iTerm2/DynamicProfiles/{NAME}.json"],
        "terminal": [support / f"macos-appearance/exports/{NAME}.terminal"],
        "warp": [base / f".warp/themes/{NAME}.yaml"],
        "wezterm": wez + [base / f".config/wezterm/colors/{NAME}.toml"],
    }


def select(home, app):
    options = paths(home)[app]
    if app in SHARED:
        # A legacy config works across Ghostty versions and cmux.
        if app == "cmux" and paths(home)["ghostty"][2].exists():
            return options[-1]
        return next(
            (p for p in reversed(options) if p.exists() or p.is_symlink()), paths(home)["cmux"][0]
        )
    if app == "wezterm":
        return next((p for p in options[:2] if p.exists() or p.is_symlink()), options[1])
    return options[0]


def check_locations(home, apps):
    if Path(home) != Path.home():
        return
    overrides = {"kitty": "KITTY_CONFIG_DIRECTORY", "wezterm": "WEZTERM_CONFIG_FILE"}
    for app in apps:
        if app in overrides and os.getenv(overrides[app]):
            raise ValueError(f"{app} uses a custom path. Review {overrides[app]} before editing.")
        if (
            app in ("kitty", "ghostty", "cmux", "wezterm")
            and os.getenv("XDG_CONFIG_HOME")
            and Path(os.environ["XDG_CONFIG_HOME"]) != Path(home) / ".config"
        ):
            raise ValueError("Custom XDG_CONFIG_HOME detected. Default config writes stopped.")


def rgb(color):
    return [v / 255 for v in bytes.fromhex(color[1:])]


def ansi_palette(colors, ansi):
    if ansi:
        return ansi
    # Supply both ANSI rows for palette-only Apple Terminal and Warp profiles.
    bg, fg = colors["background"], colors["foreground"]
    dark = sum(rgb(bg)) < sum(rgb(fg))
    return (
        [
            "#242633",
            "#C84C58",
            "#42935F",
            "#B78A32",
            "#467DCA",
            "#9A66BE",
            "#29909A",
            "#D9DDE5",
            "#656B7D",
            "#FF828B",
            "#87D29B",
            "#F4CE77",
            "#82B4FF",
            "#CC9AF4",
            "#6FD9DE",
            "#F4F6FA",
        ]
        if dark
        else [
            "#252837",
            "#9A263B",
            "#1C6837",
            "#805617",
            "#1D529A",
            "#70368F",
            "#116467",
            "#BBC0CC",
            "#525868",
            "#C4334D",
            "#298646",
            "#976C1D",
            "#266AC3",
            "#9253B8",
            "#157F83",
            "#EEF0F4",
        ]
    )


def profile(app, colors, ansi, apple_opacity=APPLE_OPACITY):
    bg, fg, cursor = colors["background"], colors["foreground"], colors["cursor"]
    if app == "iterm2":

        def color(v):
            return dict(
                zip(["Red Component", "Green Component", "Blue Component"], rgb(v)),
                **{"Color Space": "sRGB", "Alpha Component": 1.0},
            )

        fields = {
            "Background Color": bg,
            "Foreground Color": fg,
            "Cursor Color": cursor,
            "Cursor Text Color": bg,
            "Selection Color": colors["selection_background"],
            "Selected Text Color": colors["selection_foreground"],
            "Bold Color": fg,
        }
        fields.update({f"Ansi {i} Color": v for i, v in enumerate(ansi or [])})
        obj = {"Guid": GUID, "Name": NAME, **{k: color(v) for k, v in fields.items()}}
        return json.dumps({"Profiles": [obj]}, indent=2, sort_keys=True) + "\n"
    if app == "terminal":
        fields = {
            "BackgroundColor": bg,
            "TextColor": fg,
            "TextBoldColor": fg,
            "CursorColor": cursor,
            "SelectionColor": colors["selection_background"],
        }
        for i, v in enumerate(ansi_palette(colors, ansi)):
            fields["ANSI" + ("Bright" if i >= 8 else "") + ANSI[i % 8].title() + "Color"] = v
        helper = Path(__file__).with_name("appearance-colors.swift")
        proc = subprocess.run(
            ["/usr/bin/swift", str(helper)],
            input=json.dumps({"fields": fields, "opacity": apple_opacity}),
            capture_output=True,
            text=True,
            timeout=60,
        )
        if proc.returncode:
            raise ValueError("Apple Terminal color archive failed. Check Xcode Command Line Tools.")
        # Canonical key order keeps independent previews byte-identical.
        archives = {
            k: plistlib.dumps(plistlib.loads(base64.b64decode(v)), fmt=plistlib.FMT_BINARY)
            for k, v in json.loads(proc.stdout).items()
        }
        return plistlib.dumps(
            {"name": NAME, "type": "Window Settings", **archives}
        ).decode()
    if app == "warp":
        details = "darker" if sum(rgb(bg)) < sum(rgb(fg)) else "lighter"
        lines = [
            f"name: {NAME}",
            f"accent: '{cursor}'",
            f"cursor: '{cursor}'",
            f"background: '{bg}'",
            f"foreground: '{fg}'",
            f"details: {details}",
            "terminal_colors:",
        ]
        rows = ansi_palette(colors, ansi)
        for offset, label in [(0, "normal"), (8, "bright")]:
            lines.append(f"  {label}:")
            lines.extend(f"    {k}: '{rows[offset + i]}'" for i, k in enumerate(ANSI))
        return "\n".join(lines) + "\n"
    raise ValueError("Unknown terminal profile")


def block(text, body, prefix, newline, insert=None):
    """Only replace a block whose checksum still matches its original bytes."""
    begin = prefix + " BEGIN " + NAME
    end = prefix + " END " + NAME
    if begin in text or end in text:
        match = re.search(
            r"(?m)^"
            + re.escape(begin)
            + r" ([a-f0-9]{64})\r?\n(.*?)^"
            + re.escape(end)
            + r"(?:\r?\n|\Z)",
            text,
            re.S,
        )
        if (
            not match
            or text.count(begin) != 1
            or text.count(end) != 1
            or hashlib.sha256(match[2].encode()).hexdigest() != match[1]
        ):
            raise ValueError("Managed terminal colors edited. Review manually.")
        text = text[: match.start()] + text[match.end() :]
    pos = len(text) if insert is None else insert(text)
    before, after = text[:pos], text[pos:]
    if before and not before.endswith("\n"):
        before += newline
    chunk = newline.join(body) + newline
    return (
        before
        + begin
        + " "
        + hashlib.sha256(chunk.encode()).hexdigest()
        + newline
        + chunk
        + end
        + newline
        + after
    )


def ghost(text, colors, ansi, newline):
    fields = {
        "background": colors["background"],
        "foreground": colors["foreground"],
        "cursor-color": colors["cursor"],
        "selection-background": colors["selection_background"],
        "selection-foreground": colors["selection_foreground"],
    }
    body = [f"{k} = {v}" for k, v in fields.items()]
    body.extend(f"palette = {i}={v}" for i, v in enumerate(ansi or []))
    return block(text, body, "#", newline)


def wez_fields(colors, ansi):
    fields = {
        "background": colors["background"],
        "foreground": colors["foreground"],
        "cursor_bg": colors["cursor"],
        "cursor_border": colors["cursor"],
        "cursor_fg": colors["background"],
        "selection_bg": colors["selection_background"],
        "selection_fg": colors["selection_foreground"],
    }
    if ansi:
        fields.update(ansi=ansi[:8], brights=ansi[8:])
    return fields


RETURN_CONFIG = r"(?m)^return[ \t]+config[ \t]*;?[ \t]*(?:--[^\r\n]*)?\s*\Z"


def simple_lua(text):
    return not (
        not re.search(RETURN_CONFIG, text)
        or not re.search(r"(?m)^local\s+config\s*=\s*(?:\{|wezterm\.config_builder\s*\()", text)
        or re.search(r"\[=*\[", text)
    )


def wezterm(text, colors, ansi, newline):
    # Only touch a conventional, final return of a local config table. Never evaluate Lua.
    if not text.strip():
        text += "local config = {}" + newline + "return config" + newline
    if not simple_lua(text):
        if "BEGIN macos-appearance" in text:
            raise ValueError("WezTerm managed block moved. Review manually.")
        return None
    body = ["local macos_appearance_colors = config.colors or {}"]
    for k, v in wez_fields(colors, ansi).items():
        value = json.dumps(v).replace("[", "{").replace("]", "}")
        body.append(f"macos_appearance_colors.{k} = {value}")
    body.append("config.colors = macos_appearance_colors")
    return block(text, body, "--", newline, lambda s: re.search(RETURN_CONFIG, s).start())
