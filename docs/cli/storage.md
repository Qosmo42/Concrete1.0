---
layout: default
title: Storage
parent: Command reference
nav_order: 7
---

# Storage

The [storage CLI](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/scripts/macos-storage) only measures and plans. Choose a confirmed local folder within the requested scope. For a local Downloads folder, try the following.

```sh
macos-storage status "$HOME/Downloads"
macos-storage scan "$HOME/Downloads" --limit 10
macos-storage plan "$HOME/Downloads" --category installers --older-than 30 --target 10GB
```

The plan ranks allocated bytes and reports any shortfall. Filenames stay hidden unless you use `--paths`. Repeat the plan with `--check` and its review ID to detect a changed selection. See [Storage](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/storage.md) for exclusions, Finder recovery and measuring actual space gained.

See [command setup](index.md) for prerequisites and PATH configuration.
