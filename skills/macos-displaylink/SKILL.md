---
name: macos-displaylink
description: Diagnose and configure Synaptics DisplayLink Manager, USB graphics docks and adapters on macOS. Use for DisplayLink setup, missing displays, USB detection, login startup, screen recording permission, HiDPI modes, dock brightness and black protected video. For routine window placement use the app Window menu.
---

# DisplayLink on macOS

For a cropped wallpaper on otherwise correctly sized displays, preserve display modes. If the companion macos skill is available, use its wallpaper plan and sizing procedure. Otherwise compare the image aspect ratio to the union of logical screen bounds. For Kitty, Ghostty, cmux, iTerm2, Apple Terminal, Warp or WezTerm theme requests use the companion skill’s terminal workflow when available. Avoid changing terminal files during a dock diagnosis.

For a command-line-only request, use the read-only helper and permitted commands. Leave any required graphical steps pending. For a window move, leave Manager and display settings alone.

## 1. Inspect first

From this SKILL.md's directory run `/bin/sh scripts/status.sh` ([read-only helper](scripts/status.sh)). It needs a local Mac shell. Never send raw USB trees, serial numbers, screen contents or diagnostic archives. For diagnosis alone, stop after reporting evidence and a next step.

| Result | Meaning and next check |
| --- | --- |
| `usb_17e9=observed` | A USB device with DisplayLink's vendor ID is visible. Check Manager and display detection next. This cannot identify an individual panel. |
| `not_observed` or `unknown` | Check System Information → USB for vendor 0x17e9. An empty or restricted inventory is inconclusive. Confirm dock model and video port. A USB-C connector alone does not establish DisplayLink. |
| `manager_version=unknown` | Check for a relocated app before installing. Use the vendor's [macOS downloads](https://www.synaptics.com/products/displaylink-graphics/downloads/macos) to match the OS and hardware. |
| `user_agent=not_observed` | Check the logged-in user's session. For an authorized launch of the installed app use `open -b com.displaylink.DisplayLinkUserAgent`. Rerun status and check the Manager menu. |
| `user_agent=running` | Check Manager's connected screens, warnings and per-screen enable state. A running process does not prove access to screen pixels. |
| `autostart_preference=unknown` | The preference may be absent or unreadable. Check Manager before making a claim about startup. |

If hardware is missing, check dock power, USB data cable, accessory approval, monitor power and input. Reconnecting a dock can interrupt drives, networking and the session. Preserve a usable local screen and safely eject affected storage before any authorized disconnect. Avoid restarting a working Manager for routine tiling or mirroring.

## 2. Choose only the matching procedure

**Setup or login failure.** Check [first-time configuration](https://support.displaylink.com/knowledgebase/articles/2024872-displaylink-manager-first-time-configuration). DisplayLink requires access to screen pixels to drive its outputs. Leave Screen Recording (or Screen & System Audio Recording) approval for the specific Manager app to the user in Privacy & Security. Check Background Activity if the wizard requests it. Warn that restarting Manager after a permission change may blank connected monitors. Keep a working non-dock control path. Do not edit privacy databases, disable system protections or grant permissions to the agent. If UI use is excluded, give the remaining steps as pending.

**Start at login.** Separate launching now from future login behavior. Record the original preference with `defaults read-type com.displaylink.DisplayLinkUserAgent AppAutostart` and `defaults read com.displaylink.DisplayLinkUserAgent AppAutostart`. If managed, unreadable or an unexpected type, use Manager's own control or stop. For a requested change on a supported version, use exactly one [vendor-documented setting](https://support.displaylink.com/knowledgebase/articles/1964953-enabling-disabling-displaylink-manager-autostart-v).

- Enable — `defaults write com.displaylink.DisplayLinkUserAgent AppAutostart 1`
- Disable — `defaults write com.displaylink.DisplayLinkUserAgent AppAutostart 0`

Run as the desktop user. Verify the saved value and Manager control where available. Leave actual login behavior unverified until the next login. To undo, restore the previous typed value (for a boolean use `-bool true` or `-bool false`). Delete only the AppAutostart key if confirmed absent before the edit. Never log the user out to test.

**Missing resolution or blurry text.** Identify the specific output using Manager's display list or identification control if offered. Compare macOS Displays scaling with the desired workspace. For compatible Apple silicon setups check [Additional HiDPI modes](https://support.displaylink.com/knowledgebase/articles/1993915) in Manager settings. The switch can affect more than one monitor and cause a blink. Record the prior setting, use it only if needed and requested, then check available modes again. A logical 2560 × 1440 desktop and a 5120 × 2880 backing buffer do not identify panel pixels or link timing.

**Brightness or contrast.** Look for Manager's per-monitor [DDC/CI sliders](https://support.displaylink.com/knowledgebase/articles/2021015-brightness-and-contrast-control-settings). Record the original value and verify only the target changed. If controls are absent check monitor DDC/CI support and its hardware menu. Do not substitute software dimming or a color profile.

**Black video with a working desktop.** Compare against ordinary unprotected content. [Protected playback](https://support.displaylink.com/knowledgebase/articles/830301) can fail while DisplayLink is connected. Explain the limitation and suggest supported playback on a direct connection with DisplayLink screens disconnected when safe. Do not change permissions or attempt to defeat content protection.

**Mirror, extend, arrange or rotate.** First confirm that each target is present and enabled. For a command-line request, use the macos-display command if available. Start with `macos-display status`. Use the macos Displays guide for profiles, undo and layout operations. An online mirror receiver can be marked inactive. Avoid --all for a subset of panels. For manual operation, in System Settings → Displays match the exact monitor and record Use as, original source, mode, rotation and arrangement. Choose the requested source for mirroring or Extended display to separate one target. Recheck the group after each change. For orientation select an offered rotation for that panel and check the result. Restore recorded settings for undo. This diagnostic script makes no changes.

## 3. Verify and stop

Recheck the affected layer in order — USB device, running Manager, Manager's detected outputs, macOS roles and observed picture. Stop at the first missing dependency. Distinguish inferred routing from an identified port. If a change breaks another display, restore the last setting you changed while recovery is available. Report unresolved hardware checks and any user-only steps. Never assume every monitor on a hybrid dock uses the same transport.
