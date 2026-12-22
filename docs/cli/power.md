---
layout: default
title: Power
parent: Command reference
nav_order: 2
---

# Power

The [macos-power command](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/scripts/macos-power) uses Python 3.9+ and built-in macOS utilities. From the checkout root run `export PATH="$PWD/skills/macos/scripts:$PATH"` for this shell. For a persistent shortcut, symlink the script into a directory on PATH with `ln -s "$PWD/skills/macos/scripts/macos-power" "$HOME/.local/bin/macos-power"` if that directory exists. A copied skill also works directly from its scripts folder.

| Command | Effect |
| --- | --- |
| `macos-power status` | Compare AC and battery settings and check current sleep overrides. |
| `macos-power battery` | Read charge, cycle count, health and adapter details where available. |
| `macos-power capabilities` | Inspect native capabilities and CLI keys for each source. |
| `macos-power blockers` | Identify processes holding system or display sleep assertions. |
| `macos-power history` | Show the last ten sleep/wake transitions. Add `--limit 25` for more. |
| `macos-power awake --duration 2h` | Temporarily keep the Mac awake while allowing display sleep. |
| `macos-power awake --display --duration 30m` | Keep both awake until the assertion expires. |
| `macos-power sleep now` | Request **immediate system sleep**, which may close a remote session. |
| `macos-power set display-sleep 15m --ac` | Set a persistent idle display timer on external power. |
| `macos-power set low-power on --battery` | Enable Low Power Mode on battery alone. |
| `macos-power schedule list` | Inspect one-time and repeating events. |
| `macos-power schedule wake 08:00 --weekdays` | Set a repeating local wake time. Alternatives include `--weekends` and `--daily`. |
| `macos-power profile save desk` | Capture the currently supported settings for both sources. |
| `macos-power profile list` | List named snapshots. |
| `macos-power profile restore desk` | Restore the saved settings after checking compatibility. |
| `macos-power undo` | Revert one verified settings or schedule change if its values still match. |

**Preview first.** Try `macos-power set display-sleep 15m --ac --dry-run`. The same suffix works for awake, sleep now, schedule wake, profile restore and undo. Persistent edits use macOS administrator authorization. Run the CLI as your own user.

Timer keys are `display-sleep`, `system-sleep` and `disk-sleep`. Use whole minutes or hours, or `never` to disable. Available switches include `low-power`, `network-wake`, `terminal-awake` and battery-only `dim-on-battery`. Use `on` or `off`. Unsupported sources and keys are rejected.

Profiles and recovery data live in `~/Library/Application Support/macos-power/`. A profile saves supported timers and switches. It excludes schedules, charge limits and temporary assertions. Save a fresh profile before a series of edits. An existing recurring wake or power-on event requires `--replace`. Inspect the current schedule first. Unrecognized recurring events block schedule changes.
