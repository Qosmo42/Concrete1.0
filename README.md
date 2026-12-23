# Bazzite Gaming Mode

A small, user-level resource management prototype for Bazzite and GNOME. It tracks game sessions and optional manual mode without changing the GPU, kernel settings, CPU governor or system services.

**Status:** Experimental. The systemd scope is optional; performance improvements have not been benchmarked.

## Features

- Reversible ON/OFF state and GNOME launcher
- Concurrent game sessions with stale-lease cleanup
- Optional systemd user scope with `CPUWeight=200` for managed games
- No root access, process termination or automatic GPU changes

## Install

Requires Linux, Python 3, and optional systemd user manager. The graphical launcher uses Zenity. Review the code and run `./install.sh`. Existing installations are intentionally not overwritten.

```sh
~/.local/bin/gaming-mode status
~/.local/bin/gaming-mode on
~/.local/bin/gaming-mode off
```

For a game you launch from Steam, the optional launch wrapper is:

```sh
~/.local/bin/gaming-mode-session --name "GameName" -- %command%
```

Use a fully expanded path if your launcher does not expand `~`. The manual switch tracks state, while actual CPU scheduling weight is only requested for wrapped sessions when a user systemd manager is reachable. It does not promise improved FPS. The application configuration is informational; no app closing/suspending is implemented.

## Remove

Turn the manual mode off and close any managed games. Remove the four `gaming-mode*` files created in `~/.local/bin` and the `gaming-mode.desktop` launcher under your user applications directory. Local state is stored separately in `~/.local/bin/.gaming-mode-state`; remove it only if you want to reset it. No system files are installed.

No project license was supplied for this source snapshot.
