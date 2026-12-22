# Wayland / X11 Switcher

A small Omarchy tool to choose, per application, whether it runs natively on
**Wayland** or through **XWayland (X11)** — without editing configs by hand.

It ships as a single self-contained **AppImage** with a Qt Quick (QML) GUI, a
terminal UI, and a CLI.

## Features

- Detects installed GUI apps from their `.desktop` entries and sorts them by
  toolkit family:
  - **Chromium** (Chrome, Chromium, Brave, Vivaldi, Opera, Edge…) via
    `~/.config/<app>-flags.conf`
  - **Electron** (Obsidian, VS Code, Discord native, Spotify native…)
  - **Firefox** family
  - **Qt** and **GTK** apps
- Qt Quick GUI: pick Wayland or X11 per app, apply all changes, and restore any
  app to its original config with one click.
- TUI (curses) and CLI for terminals.
- Every change is backed up under `~/.config/wayland-switcher/backups/`, so
  `--revert` restores the original file (or removes one it created).

## Installation

### AppImage (ready to run)

Download `wayland-switcher.AppImage` from the
[latest release](https://github.com/niakoakatsuki2-netizen/wayland-switcher/releases/latest),
then:

```bash
chmod +x wayland-switcher.AppImage
./wayland-switcher.AppImage
```

### Arch package (PKGBUILD)

The AUR submission is pending (AUR registration is temporarily closed).
Until then, build the package from the included `PKGBUILD`:

```bash
git clone https://github.com/niakoakatsuki2-netizen/wayland-switcher.git
cd wayland-switcher/aur/wayland-switcher
makepkg -si
```

This installs `wayland-switcher` (GUI launcher, Python backend, desktop entry
and icon), so you can start it from the app launcher or by running
`wayland-switcher`.

### Personal pacman repository (GitHub Pages)

While AUR registration is closed, the package is also published in a personal
pacman repository:

```ini
[wayland-switcher]
SigLevel = Optional TrustAll
Server = https://niakoakatsuki2-netizen.github.io/wayland-switcher
```

Add this block to `/etc/pacman.conf`, then install with:

```bash
sudo pacman -Sy wayland-switcher
```

The repository is unsigned (`Optional TrustAll`); remove the block from
`/etc/pacman.conf` if you switch to the AUR package later.

## Requirements

- Linux x86_64 with **python3** and **Qt 6** runtime libraries (Qt Quick,
  QtQuick Controls, QML — present on Omarchy).
- For the AppImage runtime: FUSE 2 (`fuse2`) or run with
  `APPIMAGE_EXTRACT_AND_RUN=1`.

## Usage

```bash
# Graphical UI (default when launched without arguments)
./wayland-switcher.AppImage

# Terminal UI
./wayland-switcher.AppImage --tui

# CLI
./wayland-switcher.AppImage --list
./wayland-switcher.AppImage --set obsidian x11
./wayland-switcher.AppImage --set obsidian wayland
./wayland-switcher.AppImage --revert obsidian
./wayland-switcher.AppImage --list --json
```

After applying a change, **restart the app** (quit it completely; Chromium
keeps a background process alive) so it picks up the new configuration.

### What each family changes

| Family | How it is switched |
| --- | --- |
| Chromium | `--ozone-platform=x11|wayland` in `~/.config/<app>-flags.conf` |
| Electron | `--ozone-platform=x11|wayland` in a user `.desktop` override |
| Firefox | `MOZ_ENABLE_WAYLAND=0|1` via `env` in a user `.desktop` override |
| Qt | `QT_QPA_PLATFORM=xcb|wayland` in a user `.desktop` override |
| GTK | `GDK_BACKEND=x11|wayland` in a user `.desktop` override |

## Known limitations

- Omarchy web apps (`omarchy-launch-webapp`) follow the default browser and are
  not listed; change the browser's own setting instead.
- Apps launched outside their `.desktop` entry may not pick up the override.
- The AppImage relies on the system `python3` and Qt 6 runtime; they are not
  bundled.
- Prototype status: back up your configs before wide use (the tool already
  backs up everything it edits).

## Build from source

```bash
./build.sh
```

This builds the Qt Quick binary with CMake and repackages
`wayland-switcher.AppImage` using `appimagetool` (downloaded to `/tmp` if
missing). Source layout:

```
src/
├── wayland-switcher.py   # detection + apply/revert logic, CLI, TUI
├── main.cpp              # Qt Quick backend bridge (QProcess → python3)
├── Main.qml              # graphical interface
├── resources.qrc
├── CMakeLists.txt
├── AppRun                # AppImage entry point
├── wayland-switcher.desktop
└── wayland-switcher.png
```

## License

MIT — see [LICENSE](LICENSE).
