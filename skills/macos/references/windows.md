# Move and tile app windows

Treat a terminal window as an app window. Do not change colors or the shell for a move request. For Kitty, Ghostty, cmux, iTerm2, Apple Terminal, Warp or WezTerm, use [terminal selection](appearance.md#terminal-selection-and-colors) for detection and optional theme matching.

For “stack these apps next to each other”, use equal left and right halves. Use top and bottom for “one above the other”. Stay on the current desktop unless the user asks for full-screen Split View.

If the user rules out desktop automation, skip menu actions and provide manual steps unless the host has an authorized window-management API. Never launch another terminal to bypass an access restriction.

## Plan precise frames with macos-windows

Use the bundled [macos-windows](../scripts/macos-windows) for explicit frames, several named windows or a layout to restore later. Run as the desktop user with Swift from Xcode Command Line Tools. The [native helper](../scripts/windows-native.swift) uses Core Graphics and Accessibility. Even a frame preview needs permission to inspect window controls. Respect app restrictions and use the menu procedures below when exact placement is unavailable or the user wants macOS tiling behavior.

Run these examples from the installed skill folder. Start with `scripts/macos-windows capabilities` and `scripts/macos-windows status`. Keep output private. Status lists display bounds, usable areas and candidate windows in front-to-back order, with temporary IDs, app bundle IDs and frames. It omits titles. A panel can appear among candidates and an app can be absent. Match the user's intended windows before planning, including whether two distinct apps are needed. Do not select by list position alone.

Replace the sample IDs with fresh ones. Each line is a separate preview.

```sh
scripts/macos-windows move 101-21 --display 2 --dry-run
scripts/macos-windows resize 101-21 900 600 --dry-run
scripts/macos-windows tile columns 101-21 202-42 --display main --dry-run
scripts/macos-windows tile rows 101-21 202-42 --dry-run
scripts/macos-windows tile grid 101-21 202-42 303-63 --display main --dry-run
scripts/macos-windows tile top-right 101-21 --dry-run
```

- Coordinates use logical points from the main screen's top left. Right and down are positive. Negative positions are normal. The largest intersection determines the current display. Resolve ties and physical monitor labels before acting. Use `main` or the current numeric display ID. Never infer direction from an ID.
- A move centers the window at its existing size on another display. Moving to its current display does nothing. Resize keeps the top left where possible and shifts just enough to fit. An oversized target stops the plan.
- One window supports `left`, `right`, `top`, `bottom`, four hyphenated corners, `center` and `fill`. Columns run left to right, rows top to bottom and grids fill by row, leaving unused cells empty. Use 2–16 distinct IDs for groups. Specify one display when the windows start on different screens. Tiles share the usable area without extra margins. They do not change global tiling settings or enter Split View.

Review the before and after frames. For an authorized edit, remove `--dry-run` from the chosen command. The command replans against current state. Stop if the targets changed. An exact Accessibility match within the selected app is required. Identical frames, unreadable full-screen state, minimized windows, unsupported controls or denied access can prevent placement. For access issues, let the user review System Settings → Privacy & Security → Accessibility. Skip the blocked operation unless access is available.

Check `PASS` and refresh status after animations settle. Compare every selected frame and monitor. Frame read-back cannot establish focus, occlusion, Space membership or whether app content is usable. Check those separately if requested. On `UNCHANGED`, leave the previous undo record alone.

### Save and restore selected windows

Use `scripts/macos-windows profile save writing 101-21 202-42` to capture just those frames before a multi-step change. Choose a fresh local name using letters, digits, hyphens and underscores. List with `scripts/macos-windows profile list`. Preview with `scripts/macos-windows profile restore writing --dry-run`. A profile deliberately replaces current positions, so confirm that any intervening moves should be discarded. Apply by removing the preview flag. Profiles require the same open windows, app launches, screens and work areas. They cannot reopen documents or follow a relaunch.

For the last verified CLI change, preview `scripts/macos-windows undo --dry-run`, check it matches the request, then use `scripts/macos-windows undo`. Undo checks all affected identities and final frames before moving any window. A subsequent change replaces the single undo record. If the screen layout has changed, reconcile it with [Displays](displays.md) before window recovery. Never change monitor settings just to satisfy an old snapshot.

Keep `~/Library/Application Support/macos-windows/` private. An absolute `MACOS_WINDOWS_HOME` relocates records only. The command saves `pending.json` before editing, stops at a failed check and attempts to reverse verified steps in reverse order. A minimum size, app snapping or lost access can leave a partly changed frame. If pending data remains, stop other edits. Check no command is running, compare its before and planned frames against fresh status, and recover only confirmed targets using the menu or authorized controls. After checking recovery, move the pending file aside privately. Review any older undo record before use.

## Move one window between displays

For “move Chrome to another window”, clarify display versus detaching a tab if context leaves both plausible. A display move keeps the whole window together. For “move it back”, start with the last verified move below. Skip tiling for both requests.

### Read only the window controls

1. Identify the existing target window, using the app's front window by default. Keep a stable window identifier when available. Scope accessibility queries to the app's menu bar, Window menu and window frame. Avoid document trees, page text, tab contents and screenshots of unrelated apps.
2. Open **Window** in the native menu bar. Read the fresh accessibility tree for enabled **Move to [display]** menu items. Match their localized labels and menu roles. Keep complete monitor names, including numeric suffixes. Exclude commands for tabs, Spaces or other windows. Refresh element handles after every UI action. Never reuse indices from a prior menu.
3. Prefer a known frame-to-display mapping for the source. Otherwise, when this menu lists every other extended display, subtract its destinations from the known current display inventory. Infer the source only if exactly one distinct display remains and every other label matches. A single missing item without a known inventory is insufficient. If UI use is permitted and needed, use System Settings → Displays to identify roles and return to the same window. Numbered labels do not imply physical order.
4. For “another display” with no preference, choose the first enabled display destination and name it in the result. For a named or directional destination, resolve the exact label or physical position first. If already there, skip the move. If labels are ambiguous, displays are mirrored or the target is missing, clarify the destination or report the limitation. Leave display configuration alone.

### Execute and verify

Record the source if known, window identity, original frame if available and the **before** destination set. Choose the exact enabled command once. After the move settles, reopen Window for the same window and collect the **after** set. Dismiss the menu using its cancel action or Escape and check that it closed.

Prefer direct confirmation from the window frame on the target display. Where the app omits the current display from its menu, use this alternative check with stable, unique display labels and an unchanged display configuration.

- The only removed destination must be the requested target.
- The only added destination must be the original source. If initially unknown, the single newly available destination identifies the likely source.
- Every other destination must be unchanged. Compare sets, ignoring order. If window identity changed, the list is incomplete, the topology changed or evidence conflicts, report the move as unverified. Recheck state before retrying.

Example with three displays A, B and C. Before moving to B the menu offers B and C. Afterwards it offers A and C. This supports a move from A to B. The inverse move must restore the original choices. A successful click alone proves nothing about placement.

### Remember and restore

Keep a short record in the current conversation for each verified move, for example `Chrome · window W · A → B · verified by menu change`. Keep any available bounds private. Avoid saving titles, URLs or machine-specific state in the skill. For a follow-up like “back”, resolve the same window, check that it is still on B and that A remains available, then move it to A using the same verification procedure. Mark that move undone. If the record is unavailable or the user has since moved the window elsewhere, ask for the intended destination instead of guessing. Returning to a display does not guarantee exact prior size or position.

### Other agent environments

Use the host's available native window or accessibility controls. If only visual UI controls are available, use the visible Window menu labels and verify placement on the intended desktop. If desktop access is unavailable or restricted, give the user the exact menu path and the expected change in destinations. Browser tab controls alone cannot establish physical display placement. Leave the action pending.

## Resize one window

For one app use Window → Move & Resize → Left, Right, Top, Bottom or an offered corner. Use Window → Fill or Center for those requests. Do not use a paired Arrange command for one window. For precise dimensions require a tool that can read and set frames. Confirm points versus pixels and account for the visible work area. For full-screen Split View use Full Screen Tile only when requested. A new Space can change which windows are visible.

## Two front windows

1. Preserve focus. Before opening any utilities, identify the active window and the next eligible window from visible window order if available. Use window roles, app names, display and bounds. Avoid reading document or browser contents. Launch counts, running-app order and tied usage dates cannot identify the pair.
2. Check scope. For “two front windows”, let macOS choose the pair if the active window is on the requested display. For “two apps”, check that the windows belong to distinct apps. If the second window is uncertain and multiple pairs are plausible, ask which apps. Never close, launch or unminimize unrelated windows to force the selection.
3. If both already occupy the intended halves, stop. Otherwise record their prior positions when available. With the intended left window active, use **Window → Move & Resize → Arrange → Left & Right** (Arrange is a section heading). The equivalent shortcut is **Fn-Control-Shift-Left Arrow** if the client can send Fn reliably. Use one method once. The single-window Left item moves only one window.
4. Verify both windows as described below. Do not retry a pair shortcut blindly after focus changes.

## Named apps or multiple monitors

For a tiling request use the current display unless specified. For left/right destinations verify the monitor layout via [Displays](displays.md). Numeric display IDs and menu suffixes can differ. If mirroring is active, explain why an independent destination may be missing. Do not unmirror to move an app. For a requested main display, use known display roles from the current session if still valid. If necessary, inspect System Settings → Displays → Use as. Distinguish identically named monitors by their labels and roles. Close only a settings window you opened and restore the target focus. Never change which monitor is primary to move a window.

When automatic pairing might select a different window, use each named window’s **Window → Move to [display]** if needed, then **Window → Move & Resize → Left** or **Right** individually. Use the same approach for Top and Bottom. If the client restricts an app, respect that boundary. Give the user the missing step for that window. Avoid changing global tiling margins, Stage Manager or Spaces settings.

## Check and undo tiling

Inspect the two window frames or a permitted desktop overview after animation settles. Check identities, requested monitor, opposite halves and no material overlap. Allow for the Dock, menu bar, tiling margins and minimum window sizes. An enabled Return to Previous Size command indicates resize history for that window alone. If visibility is limited, report exactly which placement remains unverified.

To undo, use **Window → Move & Resize → Return to Previous Size** or **Fn-Control-R** for each affected window while it still has the relevant resize history. Restore any prior monitor and position separately using the recorded layout.
