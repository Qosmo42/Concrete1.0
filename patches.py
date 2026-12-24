#!/usr/bin/env python3
"""niri patches for a copy of MacShell + MacLock.

    python3 patches.py <dir containing MacShell/ and MacLock/>

Every patch names the exact text it replaces and fails loudly when that text is gone (a new upstream version changed
it), so a broken port is never installed silently. Only niri fixes live here: personal taste goes in MacShell's own
settings (~/.config/macbar/settings.json, ~/.config/macdock/settings.json) or in Settings (Super+Z).
"""
import pathlib
import re
import sys

T = pathlib.Path(sys.argv[1])
failed = []


def patch(rel, old, new, count=1, required=True):
    p = T / rel
    s = p.read_text()
    if old not in s:
        if required:
            failed.append(f"{rel}: {old.strip()[:80]!r}")
        return
    p.write_text(s.replace(old, new, count))


# ── 0. Quickshell.Hyprland -> the Hyprland.qml singleton next to the files (compat/Hyprland.qml) ──
for d in ("MacShell", "MacLock"):
    for f in (T / d).glob("*.qml"):
        s = f.read_text()
        n = re.sub(r"(?m)^import Quickshell\.Hyprland *\n", "", s)
        if n != s:
            f.write_text(n)

# ── 1. no per-window capture on niri ──
# niri has no hyprland-toplevel-export / ext-image-copy-capture for windows: hand no toplevel to the ScreencopyViews.
# The glass refracts the wallpaper + widgets, Dock previews show app icons. MACSHELL_NIRI_CAPTURE=1 tries anyway.
patch("MacShell/shell.qml", "        function tlFor(addr) {\n",
      "        function tlFor(addr) {\n            if (Quickshell.env(\"MACSHELL_NIRI_CAPTURE\") !== \"1\") return null;\n")
patch("MacShell/MacDock.qml", "    property bool windowCapture: true ", "    property bool windowCapture: false ")
patch("MacShell/MacDock.qml", "showThumbs = true; windowCapture = true;", "showThumbs = true; windowCapture = false;")
patch("MacShell/MacDock.qml", "want: (root.hub && !root.hub.windowCapture) ? null : cell.heldTl",
      "want: (root.hub && !root.hub.windowCapture) || Quickshell.env(\"MACSHELL_NIRI_CAPTURE\") !== \"1\" ? null : cell.heldTl")

# ── 2. Dock: niri tiles every window, so "smart" hide (hide while a tiled window is open) never showed it ──
patch("MacShell/MacDock.qml", '    property string hideMode: "smart"', '    property string hideMode: "always"')

# ── 3. glass that has nothing to refract ──
# The bar strip's Liquid Glass rim showed as a border line (no windows underneath to bend): a plain strip instead,
# and a softer rim on the menus / Dock.
patch("MacShell/MacBar.qml", "    property bool barGlass: true ", "    property bool barGlass: false ")
patch("MacShell/MacBar.qml", "    property real glassRim: 0.45\n", "    property real glassRim: 0.15\n")
patch("MacShell/MacDock.qml", "    property real glassRim: 0.45\n", "    property real glassRim: 0.15\n")

# ── 4. wallpaper the glass refracts ──
# First an optional hook (~/.config/macshell/wallpaper-hook: prints the image path), then swaybg's image, then upstream's
# own lookup (swww / awww / hyprpaper). The hook is how custom setups (Wallpaper Engine, scripts) plug in.
WP_HOOK_SH = ('h=\\"$HOME/.config/macshell/wallpaper-hook\\"; [ -x \\"$h\\" ] && p=$(\\"$h\\" 2>/dev/null | head -n1); '
              '[ -f \\"$p\\" ] || p=\\"\\"')
patch("MacShell/shell.qml",
      '+ "  p=$(swww query 2>/dev/null | sed -n \'s/.*image: //p\' | head -n1)\\n"',
      '+ "  ' + WP_HOOK_SH + '\\n"\n'
      '                + "  [ -z \\"$p\\" ] && p=$(ps -o args= -C swaybg 2>/dev/null | sed -n \'s/.* -i \\\\([^ ]*\\\\).*/\\\\1/p\' | head -n1)\\n"\n'
      '                + "  [ -z \\"$p\\" ] && p=$(swww query 2>/dev/null | sed -n \'s/.*image: //p\' | head -n1)\\n"')

# ── 5. MacLock ──
# PAM: there is no /etc/pam.d/hyprlock on a niri system. MACLOCK_PAM (set by install.sh in ~/.config/macshell/env)
# names the stack, "login" otherwise.
patch("MacLock/shell.qml", 'config: "hyprlock"', 'config: Quickshell.env("MACLOCK_PAM") || "login"')
# niri never shows the desktop through a lock (Hyprland's session_lock_xray): a transparent lock surface showed niri's
# red "nothing drawn" fill during the fade-in. Opaque black: the lock fades in from black.
patch("MacLock/shell.qml", '            color: "transparent"\n            LockScreen {',
      '            color: "black"\n            LockScreen {')
# ...so the lock must draw the wallpaper itself: the hook (line 1 image, line 2 optional video), then swaybg / mpvpaper.
patch("MacLock/shell.qml",
      '            + "[ -f \\"$p\\" ] || p=$(awww query 2>/dev/null | sed -n \'s/.*image: //p\' | head -n1); "\n',
      '            + "[ -f \\"$p\\" ] || p=$(awww query 2>/dev/null | sed -n \'s/.*image: //p\' | head -n1); "\n'
      '            + "h=\\"$HOME/.config/macshell/wallpaper-hook\\"; hk=\\"\\"; [ -x \\"$h\\" ] && hk=$(\\"$h\\" 2>/dev/null); "\n'
      '            + "hp=$(printf \'%s\\\\n\' \\"$hk\\" | sed -n 1p); hv=$(printf \'%s\\\\n\' \\"$hk\\" | sed -n 2p); "\n'
      '            + "[ -f \\"$hp\\" ] && p=\\"$hp\\"; "\n'
      '            + "[ -f \\"$p\\" ] || p=$(ps -o args= -C swaybg 2>/dev/null | sed -n \'s/.* -i \\\\([^ ]*\\\\).*/\\\\1/p\' | head -n1); "\n')
patch("MacLock/shell.qml",
      '            + "[ -f \\"$HOME/.config/macshell/wallpaper-video\\" ] && [ -f \\"$v\\" ] && printf \'%s\' \\"$v\\"; echo"]',
      '            + "if [ -f \\"$HOME/.config/macshell/wallpaper-video\\" ] && [ -f \\"$v\\" ]; then printf \'%s\' \\"$v\\"; "\n'
      '            + "elif [ -f \\"$hv\\" ]; then printf \'%s\' \\"$hv\\"; fi; echo"]')
# the launcher: the hyprctl shim (Caps Lock state) and the user's environment (MACLOCK_PAM)
patch("MacLock/lock-via-ipc.sh", "set -u\n",
      "set -u\nPATH=\"$HOME/.config/quickshell/MacLock/compat:$PATH\"; export PATH\n"
      "[ -f \"$HOME/.config/macshell/env\" ] && { set -a; . \"$HOME/.config/macshell/env\"; set +a; }\n")

# ── 6. fonts ──
# Upstream names the bundled Open Runde directly in places (all bold text, menu titles, the lock screen) and turns Inter
# back into it: let everything follow the font setting. The default look is the same.
for f in ("MacBar", "MacDock", "MacWidgets", "AboutApp"):
    font = "fam" if f == "AboutApp" else "fontFamily"
    patch(f"MacShell/{f}.qml",
          'boldFontFamily: hub && hub.boldFontFamily ? hub.boldFontFamily : "Open Runde Semibold"',
          f'boldFontFamily: {font} !== "Open Runde" ? {font} : (hub && hub.boldFontFamily ? hub.boldFontFamily : "Open Runde Semibold")')
for f in ("MacBar", "MacDock"):
    patch(f"MacShell/{f}.qml", '    onFontFamilyChanged: if (fontFamily.indexOf("Inter") === 0) fontFamily = "Open Runde"\n', "")
patch("MacShell/MacBar.qml", 'Font.Normal), "Open Runde")', "Font.Normal), root.fontFamily)")
patch("MacShell/MacBar.qml", 'Fonts.forWeight(Font.Normal, "Open Runde")', "Fonts.forWeight(Font.Normal, root.fontFamily)", count=-1)
# the menu bar clock: semibold only in Open Runde; other fonts get the regular weight macOS uses, 2 px larger
patch("MacShell/MacBar.qml",
      """                                text: root.clockText
                                color: bpal.fg
                                font.family: Fonts.forWeight(Font.DemiBold, root.boldFontFamily)
                                font.pixelSize: 14
                                font.weight: Font.DemiBold
""",
      """                                text: root.clockText
                                color: bpal.fg
                                font.family: root.boldFontFamily
                                font.pixelSize: root.fontFamily === "Open Runde" ? 14 : 16
                                font.weight: root.fontFamily === "Open Runde" ? Font.DemiBold : Font.Normal
""")
# the lock screen has no font setting of its own: MACLOCK_FONT in ~/.config/macshell/env
patch("MacLock/LockScreen.qml", 'readonly property string fam: "Open Runde"',
      'readonly property string fam: Quickshell.env("MACLOCK_FONT") || "Open Runde"')

# ── 7. wording ──
patch("MacShell/MacBar.qml", 'mi("Reload Hyprland Config"', 'mi("Reload niri Config"', required=False)

if failed:
    print("patches.py: these patches no longer apply (upstream changed); nothing was installed:", file=sys.stderr)
    for f in failed:
        print("  - " + f, file=sys.stderr)
    sys.exit(1)
