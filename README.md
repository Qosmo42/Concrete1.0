# macshell-niri

[MacShell](https://github.com/0-ss/MacShell) (a macOS Tahoe–style menu bar, Dock, Spotlight, Control Center,
notifications, widgets and the MacLock lock screen, built on [Quickshell](https://quickshell.org)) on the
[niri](https://github.com/YaLTeR/niri) compositor.

MacShell is written for Hyprland. This repository doesn't fork it: `install.sh` downloads upstream MacShell, applies a
small set of niri patches and adds a compatibility layer, so new upstream versions can be ported again with one command.

## How it works

MacShell talks to Hyprland in two ways, and both are replaced:

| Hyprland | niri replacement |
|---|---|
| The `Quickshell.Hyprland` QML module (windows, workspaces, monitors, events, `dispatch`) | [`compat/Hyprland.qml`](compat/Hyprland.qml): a singleton with the same name and API, fed by `niri msg -j event-stream`. niri's events are re-emitted under Hyprland's event names (`openwindow`, `workspacev2`, `activewindowv2`, ...). |
| `hyprctl` (queries and Lua dispatches such as `hl.dsp.window.close({ window = "address:0x1f" })`) | [`compat/hyprctl`](compat/hyprctl): a small Python stand-in, on the shell's `PATH` only, that answers `hyprctl -j clients / monitors / workspaces / devices / activewindow` from niri's IPC and turns dispatchers into `niri msg action ...`. |

Window "addresses" are niri window ids in hex, workspace ids are niri workspace indexes. The patches themselves
([`patches.py`](patches.py)) are a short, commented list; each one fails loudly if upstream has changed the code it
targets, so a broken port is never installed.

`HYPRCTL_NIRI_DRYRUN=1 ~/.config/quickshell/MacShell/compat/hyprctl dispatch '<lua>'` prints the niri actions a
dispatch would run, without running them.

## Requirements

- niri (tested with 26.04) and Quickshell 0.3.x
- `python3`, `git`, `jq`
- Optional, for the matching features: `grim` + `slurp` (screenshots), `wl-clipboard` + `cliphist` (clipboard history),
  `wf-recorder` (screen recording), `brightnessctl` (laptop backlight) or `ddcutil` with the `i2c-dev` module (external
  monitors), `inotify-tools` (Trash), `wtype` (menu shortcuts), `python-numpy` (UI sounds), NetworkManager, BlueZ,
  PipeWire / WirePlumber. See [upstream's requirements](https://github.com/0-ss/MacShell#requirements) for the full list.

## Tested on

| | |
|---|---|
| Distribution | CachyOS (Arch-based), kernel 7.3 |
| niri | 26.04 |
| Quickshell | 0.3.2 |
| Qt | 6.12 |
| GPU | NVIDIA GeForce RTX 4060 Ti, driver 620 |

Other distributions should work as long as niri and Quickshell are recent enough; the package names in this README
are Arch's. If something breaks on yours, please open an issue with your distribution and these versions.

## Install

```sh
git clone https://github.com/FranciscoPorto-dev/macshell-niri
cd macshell-niri
./install.sh --niri
```

`--niri` copies [`niri/macshell.kdl`](niri/macshell.kdl) to `~/.config/niri/` and includes it from `config.kdl`: it
autostarts the shell and adds the keybinds and window rules below. Leave it out and add what you want yourself.

MacShell replaces your bar and notification daemon: stop waybar / other Quickshell bars and `mako` / `dunst` /
`swaync` first, or MacShell can't show notifications.

| Option | |
|---|---|
| `--latest` | Port upstream's newest commit instead of the tested one |
| `--ref <commit>` | Port a specific upstream tag or commit |
| `--uninstall` | Remove MacShell, MacLock, the font and the start script (settings are kept) |

Run `./install.sh` again to update. The previous install is kept in `~/.local/share/macshell-niri/previous`.

## Keybinds (`niri/macshell.kdl`)

| Key | Action |
|---|---|
| Super+Space | Spotlight |
| Super+Alt+V | Clipboard history |
| Super+; | Emoji |
| Super+Alt+C | Control Center |
| Super+Z | MacShell Settings |
| Alt+Tab / Alt+Shift+Tab | App switcher (switches when Alt is released) |
| Ctrl+Alt+W | Wallpaper picker |
| Super+Shift+3 / Super+Shift+4 | Screenshot: screen / region |
| Super+Alt+L | Lock (MacLock) |
| Volume, mute, brightness keys | MacShell's on-screen display (plain `wpctl` / `brightnessctl` if the shell isn't running) |

The include is loaded last, so these replace your own binds on the same keys.

## What's different from Hyprland

- **No live window thumbnails.** niri (as of 26.04) can capture whole outputs but not single windows, so Dock and
  switcher previews show app icons, and the Liquid Glass refracts your wallpaper and the desktop widgets rather than the
  windows behind it. `MACSHELL_NIRI_CAPTURE=1` (in `~/.config/macshell/env`) tries window capture anyway, for when niri
  gains it.
- **Font.** Every text follows the font setting (upstream keeps its rounded Open Runde for bold text). For a flat, more
  macOS-like face set `"fontFamily": "Inter"` in `~/.config/macbar/settings.json` with the shell stopped, and
  `export MACLOCK_FONT=Inter` in `~/.config/macshell/env` for the lock screen.
- **The Dock auto-hides** and slides up at the bottom edge. Upstream's default, "hide while a tiled window is open",
  would hide it all the time on a tiling compositor. Settings → Desktop & Dock can make it always visible.
- **Minimize** moves the window to the empty workspace at the end (niri has no hidden workspaces).
- **The menu bar strip isn't Liquid Glass**, and the glass rim on menus is softer: with nothing to refract, the rim
  showed as a hard border.
- **MacLock** fades in from black: niri never shows the desktop through a lock screen (Hyprland's
  `session_lock_xray`), so it draws the wallpaper itself. Passwords are checked with the first PAM stack found among
  `hyprlock`, `swaylock` and `login`; set `MACLOCK_PAM=<name>` in `~/.config/macshell/env` to choose another.
- Game Mode's Hyprland settings (blur, animations) are no-ops; the power profile and video wallpaper pause still work.

## Wallpaper

MacShell's glass refracts your wallpaper and MacLock draws it, so both need the image path. They find `swaybg`, `swww`,
`awww` and `hyprpaper` by themselves. For anything else (linux-wallpaperengine, a video wallpaper, your own script),
create `~/.config/macshell/wallpaper-hook`: an executable that prints the image path, and optionally a video path for
the lock screen on the second line. See [`examples/wallpaper-hook`](examples/wallpaper-hook).

The glass is see-through: over a very dark wallpaper it looks dark too.

## Files

```
~/.config/quickshell/MacShell     the shell (+ Hyprland.qml, compat/hyprctl)
~/.config/quickshell/MacLock      the lock screen
~/.config/hypr-macshell/scripts   upstream's helper scripts
~/.local/bin/macshell-start       starts the shell, restarts it after a crash; log in ~/.local/state/macshell/
~/.config/macshell/env            environment for the shell and the lock (QS_ICON_THEME, MACLOCK_PAM, ...)
~/.config/macbar, macdock, ...    MacShell's own settings (Settings window, Super+Z)
```

Recommended icon theme: [MacOS-Like](https://github.com/Scrimas/MacOS-Like); set `QS_ICON_THEME=MacOS-Like-Dark` in
`~/.config/macshell/env` to use it in the Dock and Spotlight only.

## Credits

MacShell and MacLock are by [0-ss](https://github.com/0-ss/MacShell) (MIT). This repository contains only the niri
compatibility layer, the patches and the installer; MacShell itself is downloaded from upstream at install time.
