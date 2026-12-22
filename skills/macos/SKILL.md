---
name: macos
description: Help someone configure, inspect, troubleshoot or undo changes on their Mac. Use for macOS System Settings, macos-appearance CLI, full desktop themes, terminal themes, Kitty, Ghostty, cmux, Apple Terminal, iTerm2, Warp, WezTerm, wallpaper sizing, animated desktop introductions, portable themes, panoramic wallpaper, adaptive HEIC, palette extraction, Liquid Glass, Finder, Dock, defaults, macos-preferences, app inventory, installing, updating or removing apps, Homebrew, macos-apps, macos-power CLI, battery, sleep, wake schedules and power profiles, moving windows between monitors, undoing window moves, tiling apps side by side, window layouts, macos-windows, display profiles, macos-display CLI, monitor mirroring and extension, resolution, scaling, refresh rate, brightness, rotation, HDR, keyboard, mouse, trackpad, macos-input, notifications, Focus, accessibility, Wi-Fi, DNS, audio, microphone, macos-audio, disk usage, cleanup plans, macos-storage and setups spanning multiple settings.
---

# Manage a Mac

Handle the user's goal as one request. Select the relevant guides yourself. Read them relative to this file before acting. Each guide is part of this package. No additional skills or agents are needed.

## Find the relevant controls

| Desired effect | Guide |
| --- | --- |
| Design, preview, share or undo themes, change wallpaper, colors, Dark mode or screen saver | [Appearance](references/appearance.md) |
| Inspect energy use, sleep blockers and history, set timers, schedule wake, restore power profiles or stay awake | [Power](references/power.md) |
| Inspect, save or restore Finder and Dock settings, change default apps | [Preferences](references/preferences.md) |
| Inventory apps, check ownership, install, upgrade or remove software | [Apps](references/apps.md) |
| Tile, stack, resize or move app windows between screens, restore window layouts | [Windows](references/windows.md) |
| Identify a monitor, mirror, extend, arrange, rotate, scale or change picture settings | [Displays](references/displays.md) |
| Inspect input devices, adjust repeat, shortcuts, scrolling, tracking or gestures | [Input](references/input.md) |
| Silence a specific app, hide previews or schedule Focus | [Notifications](references/notifications.md) |
| Magnify temporarily, improve contrast, enable captions or assist interaction | [Accessibility](references/accessibility.md) |
| Join Wi-Fi or change DNS, addressing or proxies | [Network](references/network.md) |
| Route media or alerts, select a mic, adjust gain, volume or mute | [Audio](references/audio.md) |
| Measure disk usage, rank cleanup candidates or manage local cloud copies | [Storage](references/storage.md) |

For appearance requests, use the bundled macos-appearance CLI. Preview design requests without applying them. Keep individual wallpaper edits scoped to the requested screen and require explicit app choices.

Before generating any panoramic artwork, read [Panorama sizing](references/appearance.md#panorama-sizing-before-generation) and run `macos-appearance wallpaper plan` using this skill's scripts directory. Measure the actual output again with that command and the image path. Regenerate mismatches instead of silently cropping, stretching or padding. For terminal matching use [Terminal selection](references/appearance.md#terminal-selection-and-colors). Include one [desktop introduction](references/appearance.md#desktop-introductions) with every wallpaper theme. Choose motion that suits the scene, save it in `wallpaper.intro` and preview the same transition that will play on apply. Respect Reduce Motion.

For complete theme requests, follow the [full theme template](references/appearance.md#full-theme-template). Derive the design from the requested theme and user preferences. Preview the package and wait for approval before applying.

For power requests, use the Power guide and bundled macos-power CLI. Keep temporary wake assertions separate from saved timers. Reserve immediate sleep for explicit requests. Power profiles and display profiles use separate stores and undo histories.

For individual Finder and Dock settings, use macos-preferences. Check absent overrides in the UI. Let Appearance own any shared Dock setting in a theme. Recheck usable screen areas after Dock changes before arranging windows with macos-windows. Its profiles refer to specific open windows.

Use macos-apps for local inventory and one confirmed Homebrew cask at a time. Follow the owning channel for other apps. For storage audits use macos-storage on an agreed local directory. Its plans only rank files for review. Keep named files and app inventories private.

Use macos-input for account-wide typing and pointer settings. Confirm device scope before changing shared controls. Use the selected keyboard’s Modifier Keys panel for a device-specific remap. For sound, use macos-audio to distinguish input, media output and alerts. Preserve mute and recheck devices after connecting a display or switching Bluetooth routes.

## Screen requests

- Move an **app** → Windows. Preserve focus and remember its source for “move it back”. Move a **monitor** in the layout → Displays.
- Display layout, profiles and mirroring → Displays. Prefer the bundled macos-display CLI. Distinguish a brief test from leaving mirroring on for the login session. Never use an all-screen action for a subset.
- Missing DisplayLink screen or dock issue → use `macos-displaylink` if installed, otherwise the detection steps in Displays. Recheck the layout before restoring windows. Never assume every output uses USB graphics.
- For a presentation, establish the requested display roles first. Check audio routing and notification exposure, changing them only if requested. For a temporary wake period use Power.
- Respect command-line-only requests throughout. When a control requires the desktop, mark it pending instead of opening the UI.

## Coordinate the work

1. **Identify intent.** For advice, design or inspection, leave state unchanged. For edits, identify the intended Mac, user, device, duration and exclusions. Resolve ambiguities that would change the outcome. A broad goal can justify proposing a preset without authorizing every possible change.
2. **Inspect once.** Check macOS version, relevant hardware, available tools and managed controls. Capture the original value and scope of each affected control privately. Distinguish unreadable values from absent overrides. Leave credential entry to the user in native authentication dialogs. Keep secrets, private file paths and device identifiers out of shared reports and exported themes. If a necessary control is unavailable, give the remaining steps.
3. **Combine the guides.** Make one ordered plan. Deduplicate shared settings, preserve unrelated values and skip already-correct ones. Apply prerequisites first. Keep access and recovery available before changes to connectivity, input or displays. Separate permanent deletion and other irreversible actions from reversible settings.
4. **Apply and verify.** Check each result before dependent steps. If one fails, pause dependent work and continue independent requested steps where safe. For a temporary setup, track the end condition and use supported expiration controls. Do not promise unattended restoration without a working mechanism.
5. **Report once.** Summarize verified, unchanged and pending items. Distinguish saved settings from observed behavior. Give one undo sequence in reverse dependency order using the captured values. Before restoring, check for intervening edits and avoid overwriting them.

## Examples

- “Mirror my screen to the projector, use its speakers and silence alerts for an hour.” Configure the display first, then check whether its audio output appeared. Check Focus sharing and use the one-hour option if available. If audio is missing, preserve the current route and report it separately.
- “Remove this app and tell me how much space I got back.” Measure the target volume, use the app's original installation channel for removal, then measure again. Leave unrelated Trash alone.
- “Design a dark theme with a hidden Dock.” Combine appearance and preference guidance in one recipe. Only apply it if asked, changing Dock visibility once.
