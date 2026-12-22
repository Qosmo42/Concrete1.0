---
layout: default
title: DisplayLink docks
nav_order: 6
---

# DisplayLink docks

[macos-displaylink](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos-displaylink/SKILL.md) is a standalone skill for Synaptics USB graphics docks. The main skill still works independently. Try “Check my DisplayLink dock and explain why a screen might be missing. Change nothing.” See the [research notes](https://github.com/JohannesBertens/macos-skills/blob/main/RESEARCH.md#displaylink-on-macos) for hardware and software limits.

From the checkout, run `/bin/sh skills/macos-displaylink/scripts/status.sh` for a read-only check of USB detection, software version, running agent and startup preference. It cannot verify Screen Recording access or map each monitor to a port. A missing monitor and black video in one streaming app have different troubleshooting paths.

## Separate the symptoms

- **No external picture.** Check power, input selection and USB detection before reinstalling anything. Inspect Manager, enabled outputs and Screen Recording access on the Mac.
- **Only one output is missing.** A hybrid dock can use both native video and USB graphics. Check the dock model and port assignment. A screen name alone cannot identify its transport.
- **Only protected video is black.** Test an ordinary desktop window first. A working desktop with a single affected app needs a different diagnosis from a missing display.

Use [Displays](cli/displays.md) for monitor arrangement and [Audio](cli/audio.md) to check a dock's sound route independently.
