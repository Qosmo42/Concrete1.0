# Configure displays

If just the wallpaper looks zoomed, check [panorama sizing](appearance.md#panorama-sizing-before-generation) before changing any mode or resolution. For matching terminal colors use [Appearance](appearance.md#terminal-selection-and-colors).

## Pick the operation first

Use the bundled [macos-display command](../scripts/macos-display) and [Swift implementation](../scripts/mirror-test.swift) for supported operations. Run from the directory containing this skill's SKILL.md. The commands below use the executable on PATH. If absent or from a different package, replace `macos-display` with `/bin/zsh scripts/macos-display`. A local signed-in Mac session and working Swift toolchain are required. No sudo or UI automation is needed for these commands.

| Intent | Command or guide |
| --- | --- |
| Identify roles, positions or screen count | `macos-display list` for compact output, `macos-display status` for full details |
| What sizes are available? | `macos-display modes ID` with a numeric display ID from status |
| Briefly mirror every display and return | `macos-display test` only from independent displays |
| Leave everything showing the main desktop | `macos-display mirror --all` |
| Separate all mirrored screens | `macos-display extend --all` |
| Align separate displays in a row | `macos-display arrange --layout horizontal` |
| Save, find or restore a layout | `macos-display profile save NAME`, `macos-display profile list`, `macos-display profile restore NAME` |
| Reverse the last verified CLI layout change | `macos-display undo` |
| Mirror one receiver among several, change main, reorder or rotate | Use the individual controls below. Never substitute --all for a subset. |
| Move an app or undo its move | [Windows](windows.md). Layout undo does not move an individual app. |
| Screen goes dark after five minutes | Check [Power](power.md) for a timer. For lost signal, use detection below. |

### Inspect first

1. Read status once. Resolve the physical target using current roles and bounds. Negative X is left, positive Y is down. Check all rectangle edges for offset layouts. A mirrored receiver may report active false. Check its source before concluding it is disconnected. READY concerns only the brief test.
2. Use display IDs only for this inventory. A mode ID and a monitor name suffix are different identifiers. For modes, the current mode is first. Logical size, backing pixels and actual cable signal can differ. The same size can appear at several refresh rates.
3. For identical panels resolve ambiguous labels with identification controls where permitted. Never assign a port from the USB vendor or GPU label alone. Save the original role, mode, relative position and relevant picture settings before editing.
4. If Swift is missing or NO_DISPLAYS appears, check the desktop session. A read-only fallback is `system_profiler SPDisplaysDataType` with identifying fields omitted. Honor CLI-only requests. Report missing controls rather than opening a graphical fallback.

### Apply only the chosen action

- For advice or a preview use status or append `--dry-run` to mirror, extend, arrange, profile restore or undo. PREVIEW describes the plan. It cannot guarantee that the hardware accepts it.
- Warn before mirroring. Each receiver will show the main desktop. Windows can move. Check for unexpected online screens, including virtual ones. Pause for disconnected or ambiguous targets. Keep local recovery available. Do not change cables mid-operation.
- Layout changes last for this login. Profile files survive logout. Use a fresh name of 1–64 ASCII letters, digits, underscores or hyphens starting with an alphanumeric character. Saving never overwrites a profile. Restore requires matching hardware and rotation. Duplicate fingerprints or missing modes can prevent restoration.
- Extend uses the prior independent geometry when the last verified change was a matching mirror operation. Otherwise macOS places receivers. Horizontal alignment preserves the main display and sorts by current X, then Y and ID. It top-aligns screens without gaps. Skip this step if the user requested only extension.
- Wait for completion. A successful change ends with PASS. UNCHANGED means no action was needed and undo history was preserved. SAVED confirms a profile write only. Inspect status after edits. Compare the requested roles and check any unrelated displays. Do not infer window positions, HDR, calibration or physical image quality from this result.
- Undo is one step. If the current layout drifted, inspect it and resolve the intended target instead of overriding newer edits. On ROLLED_BACK the requested change failed and the prior layout was verified. On RESTORE_UNVERIFIED or interruption, inspect status and preserve recovery data before further writes. Do not automatically retry.

### Temporary test only

Require at least two active independent displays and a line beginning with `READY `. Run `macos-display test` once. The helper uses an application-only configuration, verifies mirroring, waits five seconds and exits the child process. The parent checks that macOS returned to the original layout twice. MIRROR_VERIFIED is intermediate. Require exit 0 and final PASS. MIRROR_FAILED means the original layout was verified but the mirror phase failed. Do not run another test to undo it.

## Roles and arrangement

For a change outside the CLI, use System Settings → Displays when desktop access is permitted. If restricted, describe these as manual steps. Keep a working local screen available. Check who can see the shared desktop. Preserve all unrelated screens.

1. Select the **target** panel. Check its current Use as value and record the source of any mirror. Skip a matching state.
2. **Mirror** — on the receiving panel choose Use as → Mirror for the intended source. For a subset change only those receivers. Re-read the group after each operation because the UI can regroup panels. Never assume a still-visible number refers to the same monitor.
3. **Extend** — select the receiver in the group and choose Extended display or stop mirroring where offered. Check which screens the action affects before breaking a group. Verify separate desktop bounds. Do not promote the receiver to main unless requested.
4. **Change main** — select the intended independent panel and choose Main display. Check both the new main and the previous main. Expect global coordinates to shift. Preserve relative positions.
5. **Arrange** — open Arrange and drag only the intended rectangles to match the desk. Align the requested edges with a nonzero shared boundary for pointer travel. Confirm with Done. Check positions and, where possible, pointer crossing.
6. Verify all affected roles, modes and positions after settling. For undo, separate newly grouped panels first, restore the original main and modes, then original groups and relative positions. If a target disappeared, stop and identify it again.

## Picture and mode controls

Select the intended display in Displays. Record existing values. Change one requested control at a time, then reopen the pane and verify that control and any linked settings. Restore recorded values if an unrelated setting changed unexpectedly. Use only supported options visible on this Mac.

| Goal | Control and verification |
| --- | --- |
| Larger desktop text or more space | Move one step toward Larger Text or More Space. Compare logical dimensions. For a single app use its zoom. For temporary magnification see [Accessibility](accessibility.md). |
| Exact resolution | Use the resolution list or Show all resolutions where offered. Clarify desktop size versus physical signal if it matters. Backing pixels are rendering pixels. Use monitor information to verify received timing. |
| Refresh rate | Choose the requested rate or adaptive option. Recheck resolution and HDR. An unavailable or zero API rate is unknown. Do not force a nearby value. |
| Rotation | Confirm direction and target. Choose an offered angle, check orientation and accept only if usable. Recheck arrangement. Undo with the recorded angle. |
| Brightness | Use the panel slider if exposed. Preserve automatic brightness. If absent, check the monitor's controls or DisplayLink Manager for compatible DDC/CI hardware. |
| HDR, color or warmth | Use High Dynamic Range, Color profile or Preset, True Tone, or Night Shift according to the request. Record schedules and check whether controls affect multiple displays. Preserve calibration and distinguish warmth from Dark mode. |

If a resolution change blanks the screen, wait 15 seconds for automatic recovery. If still blank, press Escape once to revert the pending resolution. Do not blindly confirm or restart. See [Apple recovery guidance](https://support.apple.com/guide/mac-help/mchl86d72b76/mac).

## Missing screen or mode

Compare the expected and visible count. Check power, input, cable, adapter capability, dock and mirror membership. Where offered, hold Option in Displays to reveal Detect Displays. Avoid unplugging a shared dock during active storage, network or remote work.

For a DisplayLink device or suspected USB graphics issue, use the optional `macos-displaylink` skill when available. Otherwise check System Information → USB for vendor 0x17e9, DisplayLink Manager's running state, warnings, detected screens and enabled outputs. Check the required screen-recording permission with the user. For missing scaled modes inspect Additional HiDPI modes if offered. A connected dock alone cannot map each monitor to a port. Never restart Manager or disconnect the dock merely to identify a panel.
