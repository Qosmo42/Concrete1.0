---
layout: default
title: Displays
parent: Command reference
nav_order: 3
---

# Displays

Use a signed-in Mac terminal with Swift installed. From the repository root, add the bundled command to this shell's PATH. The CLI works independently of any agent.

```sh
export PATH="$PWD/skills/macos/scripts:$PATH"
macos-display list
macos-display status
```

For a durable command on your PATH, you can instead symlink the launcher into an existing user bin directory with `ln -s "$PWD/skills/macos/scripts/macos-display" "$HOME/.local/bin/macos-display"`. Keep the checkout in place. If a client drops executable permissions, run `/bin/zsh skills/macos/scripts/macos-display status` from the repository root.

| Command | Effect |
| --- | --- |
| `macos-display list` | Show online screens, roles and coordinates. |
| `macos-display status` | Include current modes, sizes, refresh and rotation. |
| `macos-display modes ID` | List modes for a current numeric display ID. |
| `macos-display profile save work` | Save the current display layout under a fresh name. |
| `macos-display profile list` | List saved names. |
| `macos-display mirror --all` | Show the main desktop on every other online screen. |
| `macos-display extend --all` | Separate all receivers. Prefer the previous extended layout if available. |
| `macos-display arrange --layout horizontal` | Top-align extended screens left to right with the current main staying main. |
| `macos-display profile restore work` | Reapply a saved layout to matching hardware. |
| `macos-display undo` | Reverse the most recent verified session change if the current layout still matches it. |
| `macos-display test` | Temporarily mirror all screens, wait five seconds and check automatic restoration. |

**Before mirroring**, check who can see every screen. Windows may move. Preview with `macos-display mirror --all --dry-run`. The same suffix works for extend, arrange, profile restore and undo. For a brief experiment use test. For a meeting use mirror and then extend. Neither operation changes your permanent login defaults.

Profiles persist in `~/Library/Application Support/macos-display/` alongside a recovery snapshot and single-step undo history. Names accept letters, digits, underscores and hyphens, starting with a letter or digit. Existing names are protected. Profiles match displays by local hardware fingerprints. Missing or indistinguishable panels, a changed rotation or unavailable modes may prevent a restore. Verify the layout after reconnecting a dock.

Profiles cover the main screen, desktop positions, supported modes and mirror groups. They do not restore app windows, change display rotation, or save color calibration, HDR and brightness. An inactive mirror receiver can be normal. Only a final PASS confirms a requested change. UNCHANGED leaves undo intact. If restoration cannot be verified, inspect status before any more changes.
