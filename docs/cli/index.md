---
layout: default
title: Command reference
nav_order: 4
has_toc: false
---

# Command reference

You can use the tools without an agent. From the root of a [repository checkout](https://github.com/JohannesBertens/macos-skills), add the scripts to the current shell. Keep each script with its helpers. An installed copy also works when you use its full scripts path.

```sh
export PATH="$PWD/skills/macos/scripts:$PATH"
```

Use a signed-in Mac session. Python commands need Python 3.9 or later. Swift commands need Xcode Command Line Tools. Permissions depend on your account and the host running the command.

| Guide | Start with | Requirements |
| --- | --- | --- |
| [Appearance](appearance.md) | `macos-appearance capabilities` | Python and Swift |
| [Power](power.md) | `macos-power status` | Python |
| [Displays](displays.md) | `macos-display list` | Swift |
| [Preferences](preferences.md) | `macos-preferences capabilities` | Python and Swift |
| [Apps](apps.md) | `macos-apps list` | Python, Homebrew for casks |
| [Windows](windows.md) | `macos-windows status` | Swift, Accessibility for placement |
| [Storage](storage.md) | `macos-storage status "$HOME"` | Python |
| [Audio](audio.md) | `macos-audio status` | Swift |
| [Input](input.md) | `macos-input capabilities` | Python and Swift |

## Preview and undo

Start with inspection. Use `--dry-run` where the guide supports it. Keep device names, app inventories and file paths private. Save a profile before multiple edits if supported. Each tool manages its own history. Check for changes since the last operation before restoring anything.

Storage plans are always read-only. App reinstall and recovery depend on the original installer and backups. For other workflows, follow [permissions and recovery](../help.md).
