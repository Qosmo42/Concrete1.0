# Finder, Dock and default apps

Start with the exact effect, target desktop account and exclusions. Check `sw_vers -productVersion`. Prefer the visible control on unfamiliar releases. A documented control can change its backing key. Use [Appearance](appearance.md) for Dock changes in a theme and [terminal selection](appearance.md#terminal-selection-and-colors) for terminal colors. Apply shared settings once. A Dock move can change the area available for [Windows](windows.md), so recheck usable frames afterward.

## Inspect and plan

Run the bundled [macos-preferences](../scripts/macos-preferences) as the desktop user without sudo. It uses Python 3.9+ and Swift from Xcode Command Line Tools. Resolve the executable relative to this skill in each shell. Examples assume the skill's scripts directory is on PATH.

```sh
macos-preferences capabilities
macos-preferences status extensions
macos-preferences status dock-size dock-position dock-autohide
macos-preferences set extensions=on --dry-run
macos-preferences set dock-size=48 dock-position=left --dry-run
```

`capabilities` lists the allowlist without accessing preferences. `status` without keys reads only those entries. Output is JSON. The CLI reads explicit current-user, any-host overrides. A boolean false is explicit. A null means a synchronized lookup returned no override. It tells you nothing about the effective default. Check the visible state before deciding to write. A failed read, unsupported type, management restriction, unexpected warning or conflict between the UI and an explicit value needs investigation. Never treat it as a missing key. The forced-value check uses the consuming app, Finder or Dock. It cannot rule out every organizational policy or host-specific override.

| CLI key | Supported values | Backing key | Verify separately |
| --- | --- | --- | --- |
| extensions | on, off | NSGlobalDomain AppleShowAllExtensions | Finder → Settings → Advanced → Show all filename extensions. Check a familiar file in a new window. |
| dock-autohide | on, off | com.apple.dock autohide | Move the pointer away from and back to the Dock edge. |
| dock-position | left, bottom, right | com.apple.dock orientation | Check the edge on the relevant display. |
| dock-size | 16–128 | com.apple.dock tilesize | Check resting icon size and available space. |
| dock-magnification | on, off | com.apple.dock magnification | Hover over an icon. |
| dock-magnification-size | 16–128 | com.apple.dock largesize | Check the slider. Hover only tests the effect when magnification is enabled. |
| dock-recents | on, off | com.apple.dock show-recents | Check suggested and recent apps separately from pinned and running apps. |

Use whole Dock size units in `set`. These are nominal preference values, not guaranteed physical pixels. Dock contents and display space constrain the result. Inspect System Settings → Desktop & Dock for the actual controls. Changing the magnification size leaves its switch alone. If a smaller or equal hover size would frustrate the request, review both sliders before applying. Avoid silently enabling magnification.

## Apply one scoped change

1. Compare the preview's before, after and unchanged keys with the request. Omit settings already effective. For an absent key, confirm its mapping for this release and the visible state. If either is unknown, prefer the UI route or leave a command-line-only request pending.
2. Run the exact approved plan without `--dry-run`. For “show extensions” with an explicit false, use `macos-preferences set extensions=on`. With a confirmed absent override and the checkbox off, use `macos-preferences set extensions=on --override-absent`. That flag covers **all** absent keys in the invocation. Skip the command if already on. Turning the global control off lets per-file Hide extension choices take effect again.
3. For an explicit request to remove an override, preview `macos-preferences reset dock-autohide --dry-run`. Omit the preview flag to delete just that key. Removing an override has no guaranteed on/off result.
4. The CLI checks the old value immediately before writing, verifies each change from another process and checks the batch again. This cannot exclude concurrent app writes. Keep the settings pane closed while applying, reopen it to verify and repeat scoped status afterward. Report saved, visible, unchanged and pending effects separately. For example, “Saved extensions on. Finder still shows the old state. Undo will remove the new override.”
5. Running apps can cache or overwrite defaults. No process is signalled. If necessary, defer refresh or arrange a safe relaunch with the user. Wait for Finder copies, moves and other file operations to finish. Restarting Dock interrupts desktop interactions. Avoid blanket process kills and repeated writes to force an effect.

## Profiles, undo and interrupted work

```sh
macos-preferences profile save desk dock-size dock-position extensions
macos-preferences profile list
macos-preferences profile show desk
macos-preferences profile restore desk --dry-run
macos-preferences undo --dry-run
```

- Save only named keys under a fresh lowercase name of up to 48 characters, starting with a letter or digit and allowing hyphens and underscores. Profiles preserve absence and numeric types. Restoring intentionally replaces the selected overrides, including deletions. Compare the preview to current choices and check for intervening edits. Remove `--dry-run` only for the intended restore.
- `macos-preferences undo` reverses the latest verified change, including a profile restore, in reverse order. No-op edits preserve undo. Successful undo consumes it. Undo stops the whole batch if any touched value drifted. Compare current and recorded values privately and restore only individually confirmed keys. Never replay a broad profile to work around drift.
- On failure the tool tries to reverse attempted writes still matching its targets. If recovery is unresolved, `macos-preferences recovery` shows the pending plan. A planned key may never have been written. Compare each value with scoped status and the UI. Leave third-party edits untouched. Resolve only confirmed changes in reverse order using visible controls or, for a verified originally absent override, a scoped key deletion. Verify again. Archive only the pending.json file outside the store after resolution to unblock further edits. Check any older undo record before use.
- The private directory is `~/Library/Application Support/macos-preferences`. An absolute `MACOS_PREFERENCES_HOME` moves the records only. **It does not isolate native settings.** Keep one store per account and Mac. Protect local records and avoid copying them into chat. Manual UI changes have separate undo steps.

## Finder and Dock beyond the catalog

In Finder → Settings (Preferences on older systems), record the exact original selection and change one control at a time. Use General for new window destinations and desktop drive visibility. Test a new window, keeping the old one intact. Use Sidebar for shortcuts and check Open and Save dialogs too. Hiding an entry leaves the folder in place. In Advanced, distinguish keeping folders first in name-sorted windows from doing so on the desktop. Test a folder containing both files and folders. Distinguish default search scope from indexing. Leave warnings, iCloud sync and automatic Trash removal untouched unless separately requested. See [Storage](storage.md) for deletion consequences.

For Dock minimization, indicators, launch animation or window behavior, record the original Desktop & Dock switch or menu choice. Test with one disposable window and restore that control if needed. Hiding recent apps leaves pinned items intact. Removing a shortcut from Dock does not uninstall software. Use [Apps](apps.md) for removal.

## Default apps and file associations

- **Once** — Finder → Open With for a trusted file opens it immediately. Never launch unknown content to inspect an association.
- **One file** — Get Info → Open with. Record the previous app and version, choose the intended installed copy and close Info. Reopen Info and check a second file of the same kind remained unchanged. Avoid Change All.
- **All files of a type** — Confirm the type using Kind and extension on representative files. Check for per-file overrides, multiple app copies and different formats sharing an extension. Record the old type default separately. Use Change All and confirm the system prompt only for explicit type-wide intent. Inspect another ordinary file of the same type and an unrelated type. To undo, recheck for drift, restore the original type default first and then any affected per-file choices. Restoring the app choice may leave an explicit association where the original was inherited.
- **Web links** — Use System Settings → Desktop & Dock → Default web browser where available. Record the previous browser and verify the selection after reopening settings. A local HTML document can have a different handler. Restore the earlier selector value only if still at the applied choice.

If a target app is missing or incompatible, stop before changing the association. Respect native confirmation dialogs. Keep unsupported command-line operations pending. Avoid Launch Services database resets or rewriting handler arrays.

## Manual fallback

For a known key, check local `man defaults` and use scoped reads such as `defaults read-type NSGlobalDomain AppleShowAllExtensions` and `defaults read NSGlobalDomain AppleShowAllExtensions`. Capture type, domain, user and host scope privately. A nonzero exit alone cannot establish absence. Prefer supported controls when the CLI is unavailable. For a confirmed current-user boolean override use the exact key and type, for example `defaults write NSGlobalDomain AppleShowAllExtensions -bool true`. Restore an original false with `-bool false`. Use `defaults delete NSGlobalDomain AppleShowAllExtensions` only to restore confirmed absence after rechecking the applied state. Verify saved and visible effects again. Never write or delete an entire domain, edit live plist files or infer an unfamiliar private key from its spelling.
