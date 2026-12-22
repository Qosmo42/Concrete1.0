---
layout: default
title: Windows
parent: Command reference
nav_order: 6
---

# Windows

Use the [windows CLI](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/scripts/macos-windows) in a signed-in desktop session. Replace the sample IDs with the current ones from status. Placement previews need Accessibility access.

```sh
macos-windows status
macos-windows tile columns 101-21 202-42 --display main --dry-run
macos-windows move 101-21 --display main --dry-run
```

Save selected frames with `macos-windows profile save writing 101-21 202-42`. Preview `macos-windows profile restore writing --dry-run` while those windows and screen work areas are still available. Use `macos-windows undo --dry-run` to check the latest edit. See [Windows](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/windows.md) for grid layouts, manual moves and recovery.

See [command setup](index.md) for prerequisites and PATH configuration.
