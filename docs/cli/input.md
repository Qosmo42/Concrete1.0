---
layout: default
title: Input
parent: Command reference
nav_order: 9
---

# Input

> Make held arrow keys repeat faster. Keep the delay before they start repeating.

Use [command setup](index.md) with Python and Swift. Keep an alternative way to control the Mac. The CLI works across the current account. For just one keyboard, choose that keyboard in System Settings → Keyboard → Keyboard Shortcuts → Modifier Keys. Check the original mapping and test on both keyboards.

## Inspect devices and timing

```sh
macos-input devices
macos-input capabilities
macos-input status repeat delay
macos-input timing
macos-input status mouse-speed trackpad-speed natural-scroll
```

Device counts describe visible keyboard, pointer and touchpad functions. One physical device can expose several. The timing command reports seconds. The stored repeat and delay values use different units. An absent override does not tell you the effective value.

## Preview one adjustment

```sh
macos-input set repeat=3 --dry-run
macos-input set mouse-speed=1.5 --dry-run
macos-input set trackpad-speed=1.0 --dry-run
macos-input set natural-scroll=off --dry-run
```

Check the key mapping and slider position for your macOS release before applying. Use the visible controls if uncertain. For verified account-wide changes, replace `--dry-run` with `--verified`. An absent override on a set also requires `--override-absent` after checking the effective state. Scrolling can affect both mouse and trackpad. Add `--shared-scroll` only if you intend both to change. For mouse-only reversal leave linked settings alone.

## Save and recover

```sh
macos-input profile save typing repeat delay
macos-input profile show typing
macos-input profile restore typing --dry-run
macos-input undo --dry-run
```

Restore and reset use the same local verification and shared scrolling checks. Test with an arrow key in a scratch document and compare both timing values again. Check the [Input guide](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/input.md) for custom shortcuts, gestures, special values and interrupted changes.
