---
layout: default
title: Audio
parent: Command reference
nav_order: 8
---

# Audio

> Use the USB mic for calls. Keep music on my headphones and leave the alert sounds alone.

Use [command setup](index.md) with Swift. Run `macos-audio status` to check the default microphone, media output and system effects output. The command inspects device properties without starting playback or recording. Keep names private. Use exact, unique device labels from the report.

## Preview a route or level

Each line previews a separate request. A route preview leaves the current device selected, so preview any level change again after switching.

```sh
macos-audio route input 'USB Mic' --dry-run
macos-audio route output 'Headphones' --dry-run
macos-audio route alerts 'Desk Speakers' --dry-run
macos-audio volume 35 --dry-run
macos-audio gain 60 --dry-run
macos-audio mute output on --dry-run
macos-audio mute input on --dry-run
```

Check active calls and the destination's remembered level before removing the preview flag. Volume and microphone gain use whole percentages from 0 to 100. Some devices control their own levels. Check the Sound panel if a control is unavailable. A call app can have its own microphone setting. Verify the input meter with the user and keep private calls off speakers.

## Return to a setup

```sh
macos-audio profile save desk output input alerts
macos-audio profile list
macos-audio profile restore desk --dry-run
macos-audio undo --dry-run
```

Add supported fields such as `volume`, `gain`, `output-mute` or `input-mute` when saving if you also want their values restored. Keep the same devices connected. Undo checks the last verified change. If a device disappears, reconnect it and check status before proceeding. Consult the [Audio guide](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/audio.md) for interrupted changes and hardware limitations.
