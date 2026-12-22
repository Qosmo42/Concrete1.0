---
layout: default
title: Preferences
parent: Command reference
nav_order: 4
---

# Preferences

The [preferences CLI](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/scripts/macos-preferences) covers filename extensions and six Dock settings. Compare the stored override with Finder or System Settings. An absent override can already give the desired behavior.

```sh
macos-preferences capabilities
macos-preferences status extensions dock-size
macos-preferences set extensions=on dock-size=48 --dry-run
```

Save selected settings with `macos-preferences profile save desk extensions dock-size`. Preview a restore with `macos-preferences profile restore desk --dry-run` or the last change with `macos-preferences undo --dry-run`. Check [absent overrides and recovery](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/preferences.md) before applying. Visible changes can require a refresh.

See [command setup](index.md) for prerequisites and PATH configuration.
