---
layout: default
title: Apps
parent: Command reference
nav_order: 5
---

# Apps

Use the [apps CLI](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/scripts/macos-apps) to compare installed bundles and Homebrew records. Homebrew commands can contact its servers and update caches. Replace the example token with the confirmed cask.

```sh
macos-apps list
macos-apps outdated
macos-apps info firefox
macos-apps upgrade firefox --dry-run
```

Use `install` or `remove` with the same preview flag for a different operation. Check ownership and any bundled scripts before proceeding. Reinstalling can give a different version. The [Apps guide](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/apps.md) covers vendor installers, the App Store and recovery.

See [command setup](index.md) for prerequisites and PATH configuration.
