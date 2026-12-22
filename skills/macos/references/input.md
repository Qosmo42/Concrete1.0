# Configure keyboards, mice and trackpads

Identify the desktop account, macOS release (`sw_vers -productVersion`), physical device and intended scope. Distinguish all keyboards from one keyboard, tracking from scrolling and click timing from key repeat. Keep a working input method and a local way to undo changes, especially over a remote session. If a necessary control is unavailable or managed, leave it pending.

## Inspect without changing input

Use [macos-input](../scripts/macos-input) as the desktop user with Python 3.9+ and Swift from Xcode Command Line Tools. Resolve this skill's scripts directory in each shell. Examples assume it is on PATH.

```sh
macos-input devices
macos-input capabilities
macos-input status repeat delay
macos-input timing
macos-input status mouse-speed trackpad-speed natural-scroll
```

- `devices` uses the bundled [HID helper](../scripts/input-devices.swift) to count visible keyboard, pointer and touchpad functions by location and transport. One composite device can expose several functions. Virtual devices can also appear. The counts cannot identify a particular keyboard or prove a device is absent. Confirm the target in System Settings. A missing Mouse or Trackpad pane can indicate disconnection. Never dump a device tree or monitor keystrokes to identify a device.
- `capabilities` lists the CLI's allowlist and input bounds without reading settings. `status` with no arguments checks all five current-user, any-host overrides. JSON null means no explicit override was returned. It gives no effective value. False is an explicit setting. An access error, unsupported type or out-of-range value stops the request. Narrow the query to inspect other controls. Check for management in System Settings even if the CLI's forced-value check is negative.
- `timing` reads AppKit's initial delay and subsequent interval in **seconds** in a fresh process. Compare these before and after a repeat change. They cannot establish that an individual app will repeat characters or that a hardware key works.

## Select the smallest change

All CLI controls use NSGlobalDomain. They cannot target one physical device. These bounds are conservative CLI limits. Apple documents the visible controls without guaranteeing their underlying storage. Confirm the key, type, scope and desired slider value on the target release from prior observations or the requested UI adjustment. When uncertain, use the UI directly. Avoid speculative writes to discover mappings.

| Key | CLI values | Stored key and effect | Check in System Settings |
| --- | --- | --- | --- |
| repeat | integers 2–6 | KeyRepeat, interval between repeats. Smaller is faster. | Keyboard → Key repeat rate |
| delay | integers 15–60 | InitialKeyRepeat, time until repetition starts. Smaller is sooner. | Keyboard → Delay until repeat |
| mouse-speed | 0.125–3 | com.apple.mouse.scaling, mouse tracking scale | Mouse → Point & Click → Tracking speed |
| trackpad-speed | 0.125–3 | com.apple.trackpad.scaling, trackpad tracking scale | Trackpad → Point & Click → Tracking speed |
| natural-scroll | on, off | com.apple.swipescrolldirection, potentially shared scrolling direction | Compare Mouse and Trackpad → Scroll & Zoom or the visible Natural scrolling switches |

Use raw preference numbers for keyboard settings. They are not seconds or characters per second. Use the UI for repeat Off, special values and pointer acceleration. Tracking scale is a slider value, independent of physical DPI. For “a little faster”, move the appropriate slider one step and check the result. Preserve the adjacent control.

```sh
macos-input set repeat=3 --dry-run
macos-input set mouse-speed=1.5 --dry-run
macos-input set natural-scroll=off --dry-run
```

1. Read the preview and compare the affected keys with the visible state. Skip settings already effective. For a confirmed account-wide repeat change from an explicit override, run `macos-input set repeat=3 --verified` only if 3 matches the requested value. The flag attests to the local mapping and scope check. For a missing override, add `--override-absent` only after confirming the effective state differs and the key is supported. It covers every missing key in that invocation.
2. **Mouse-only reverse scrolling** needs independent controls. Check both panes and any existing per-device utility. If linked or uncertain, preserve both. Do not install a driver or change a shared default. For an explicit request covering both, `macos-input set natural-scroll=off --verified --shared-scroll` also requires the absence check when relevant. The same shared-scope guard applies to reset and profile restore.
3. The CLI saves the previous overrides privately and rechecks them before writing. It verifies each stored value in a fresh process and checks the batch again. Reopen the pane and repeat scoped status. Running apps and drivers can cache or replace preferences. Leave the effect pending if a refresh or new sign-in is needed. Never log the user out automatically.
4. Repeat testing uses a held arrow in a scratch document with enough text. Compare initial delay, subsequent speed and the untouched neighboring slider. Long-press accents, [Slow Keys](accessibility.md) and app-specific handling can change the experience. Check pointer travel over the same physical distance, then assess scrolling direction separately in a long document on both devices. Report hardware checks as pending when unavailable.

## Save, restore and undo

```sh
macos-input profile save typing repeat delay
macos-input profile list
macos-input profile show typing
macos-input profile restore typing --dry-run
macos-input reset mouse-speed --dry-run
macos-input undo --dry-run
```

- Profiles capture only selected overrides, including absence. Use fresh lowercase names up to 48 characters with letters, digits, hyphens or underscores, starting with a letter or digit. A restore intentionally replaces the selected values. Reset removes just the named overrides and can expose a different inherited behavior. Check for intervening choices before either action. Replace `--dry-run` with `--verified` after confirming the preview, adding `--shared-scroll` if changing direction for both devices.
- `macos-input undo` reverses only the last verified change in reverse order. A no-op preserves that record. A changed value or type stops undo before overwriting edits. Use the original private values to restore only confirmed keys. A successful undo consumes the record. These profiles exclude per-device mappings, gestures and shortcuts.
- On failure, rollback rechecks each attempted key and restores only matching targets. If a change remains unresolved, inspect `macos-input recovery`. Compare each planned key with current status. A planned write may never have occurred. Preserve later edits and resolve remaining changes in reverse order with the original controls. For confirmed original absence, follow the [scoped deletion safeguards](preferences.md#manual-fallback). Verify again before archiving only pending.json outside the store. Further writes are blocked while that file remains.
- Records live in `~/Library/Application Support/macos-input`. An absolute `MACOS_INPUT_HOME` moves only private records. Keep one directory per Mac and account, separate from Preferences. Changing it does not isolate native settings.

## Per-device and UI-only procedures

Capture the exact selector, original value and neighboring control before each edit. Labels vary by release. Reopen the same pane and reselect the same device afterward. To undo, check for intervening changes and restore only the original selection. Avoid blanket resets and replacement of driver mapping arrays.

**Caps Lock as Escape on one external keyboard.** In Keyboard → Keyboard Shortcuts → Modifier Keys, select the intended keyboard. Resolve identical labels before writing. If necessary and safe, identify the selector by reconnecting only the target while another input method remains usable. Record that keyboard's Caps Lock mapping and check the built-in mapping independently. Choose Escape for Caps Lock only if offered. Save, reselect the external keyboard and test dismissal of a harmless menu. Verify the built-in keyboard retains its previous action. If the picker is absent or ambiguous, leave it unchanged. Avoid global HID remaps, startup agents and unrequested persistence.

**Shortcuts and languages.** In Keyboard → Keyboard Shortcuts, check conflicts and whether the shortcut is system-wide or app-specific. For App Shortcuts match the exact menu title and intended app. Test a harmless action. In Keyboard → Text Input → Edit, add only the intended input source and select it from the input menu. Test a distinctive character in a blank document. Keep the prior layout available. Undo by reselecting it first and removing only the newly added source if still appropriate.

**Pointer buttons and gestures.** For secondary click or tap to click, use Point & Click and test a harmless Finder item. Preserve a usable primary click. For zoom, swipe and Mission Control gestures, inspect Trackpad → Scroll & Zoom or More Gestures. Compare the preview, finger count and competing actions. Three-finger drag can be under Accessibility → Pointer Control → Trackpad Options. Record the original drag switch and style, check conflicts with three-finger swipes and test on a window title bar. Restore the original style and switch together, then verify adjacent gestures. For double-click timing or accessibility options see [Accessibility](accessibility.md).
