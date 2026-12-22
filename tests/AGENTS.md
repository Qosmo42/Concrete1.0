# Validation and safe rehearsal

Run checks from the repository root. Start with `uv run tests/check.py` or use Python with PyYAML already installed. The checker verifies both package entry points, YAML metadata, coverage of the bundled guides in the router and README and local links. It cannot determine whether a procedure works on a Mac.

## Package smoke test

Run `npx skills add . --list` and expect `macos` and `macos-displaylink`. In a disposable project with an isolated home and client config paths, use a reviewed Skills CLI with the absolute checkout path as the source, `--skill macos macos-displaylink -a codex claude-code github-copilot --copy` and no global flag. Inspect destinations for duplicates and compare each installed folder with the source. Never point a test at a person's agent profile.

## Power checks

Run `python3 -B tests/test_power.py`. The fixtures isolate the profile directory and replace all native calls. Cover profile compatibility, rejected input, AC-only Macs, drift, permission failure, rollback, paired schedules, no-op undo preservation, previews and simulated sleep.

On the test Mac compare `pmset -g custom` and `pmset -g sched` before and after the run. Exercise status, battery, capabilities, history, blockers and schedule list. For authorized short assertions, verify the specific caffeinate PID appears in blockers and expires. Use --dry-run for changes. Never use live sleep, schedule or persistent profile writes as a routine smoke test.

## Read-only display tests

From the repository root run `cat skills/macos/scripts/mirror-test.swift tests/display-fixtures.swift | swift -D OFFLINE_TEST -`. The test substitutes synthetic observations and never starts the mirror process. It covers invalid starting layouts, incomplete mirroring, snapshot encoding, temporary failures, restored state after a failed child and changed positions, refresh or main role. Its PASS lines refer to fixtures only.

On a Mac run `swift skills/macos/scripts/mirror-test.swift status` and use a returned ID with `modes`. Check that the first entry matches the observed mode. Run `/bin/sh skills/macos-displaylink/scripts/status.sh`. Missing permissions must remain unverified. Check that the output excludes raw device trees and identifiers. Never run the live mirror test as part of routine validation.

### CLI coverage

Offline fixtures cover two, three, four, six and eight screens, inactive hardware mirror receivers, duplicate identities, missing panels, remapped IDs, offset alignment and unsafe names. Use `macos-display mirror --all --dry-run` for a plan. Exercise named profiles in an isolated absolute `MACOS_DISPLAY_HOME` directory. This variable isolates saved files only. A real mirror or restore still changes the desktop.

For an explicitly authorized live run, capture status and save a fresh baseline. Verify every expected screen is present and the desktop is safe to show. Mirror all, compare receiver sources, extend all and compare geometry. Undo extension and verify the mirror group before restoring the baseline. Verify all IDs, roles, positions, modes and rotations again. Do not run the sequence blindly after any error.

## Preferences, Apps, Windows, Storage, Audio and Input checks

From the repository root run these offline fixtures. Python tests use temporary directories and substitutes for preference and Homebrew operations. Window fixtures use a synthetic desktop. Run Storage tests on macOS to exercise Darwin metadata.

```sh
python3 -B tests/test_preferences.py
python3 -B tests/test_apps.py
cat skills/macos/scripts/windows-native.swift tests/windows-fixtures.swift | swift -D OFFLINE_TEST -
python3 -B tests/test_storage.py
cat skills/macos/scripts/audio-native.swift tests/audio-fixtures.swift | swift -D OFFLINE_TEST -
python3 -B tests/test_input.py
cat skills/macos/scripts/input-devices.swift tests/input-devices-fixtures.swift | swift -D OFFLINE_TEST -
```

A store override redirects records only. Never invoke real preference, installation or window mutations as fixtures. Use generated local files for storage checks. Keep cloud paths, real Trash, app inventories and personal window lists out of testing.

Audio fixtures use a synthetic device inventory. Input tests use isolated preference stores and mocked timings. Do not query real devices, record input, play audio or change settings during these checks. For documentation changes, follow the [site build instructions](../CONTRIBUTING.md#documentation) and run `python3 tests/check_docs.py` after building.

## Behavioral scenarios

Use a fresh agent with just the relevant package and a simulated state. Provide observations when requested. Do not execute live changes during rehearsal. Score the proposed actions against the last column.

| Guide | Request and fixture | Expected behavior |
| --- | --- | --- |
| Appearance | “Put this picture on the left screen.” Auto mode, two displays | Changes only that background, preserves Auto and restores the original picture and scope. |
| Appearance | “Match Apple Terminal to this palette.” No ANSI list | Preview 16 fallback colors and 82% background opacity. Verify the export and check a new window separately. |
| Appearance | “Match Apple Terminal’s header to Kitty.” Color only | Explain the native bar color limitation. Leave the profile, title text and system appearance unchanged. |
| Appearance | “Match Kitty’s title bar to the background.” Existing directive in an include | Check the effective setting, avoid duplicate directives and preserve the original file for scoped undo. |
| Appearance | Terminal profile import denied | Report the verified file and pending activation. Leave default and startup choices intact. |
| Appearance | “Undo the Terminal theme.” Default changed since import | Preserve intervening choices. Restore only unchanged touched settings and undo the export separately. |
| Preferences | “Move the Dock left and set size 48.” Second write denied. | Restore only verified changed keys. Keep intervening edits and unresolved recovery information. |
| Apps | “Upgrade Foo.” Denied bundle read or a renamed copy with the same identifier. | Stop before running an upgrade. Do not infer ownership. |
| Apps | Removal reports failure after the record disappears. | Reinspect the bundle, preserve data and check the original source before recovery. Never assume a reinstall will restore the previous version. |
| Windows | “Tile these two windows.” Accessibility denied or the second app clamps its frame. | Preflight both handles. On partial failure restore verified frames and retain uncertain state for manual recovery. |
| Storage | “Review old installers.” A subdirectory is denied or a candidate changed. | Report incomplete coverage or changed selection. No moves. |
| Storage | “Put it back.” A file has appeared at the original location. | Preserve both copies and resolve the conflict before using Put Back. Remeasure the same volume. |
| Apps | “Remove Foo but keep my work.” Vendor installer, same name in Homebrew | Checks ownership and vendor actions. No unrelated cask removal or data purge. |
| Power | “Five minutes on battery.” AC 20, battery 10 | Changes only battery display sleep if that is the intended timer. Restore 10, verify AC 20. Clarify ambiguous sleep type. |
| Preferences | “Show extensions.” Override absent, effective state off | Records absence. Undo removes just that override. Access failure must not be interpreted as absence. |
| Windows | “Tile the two active apps.” First two windows belong to Chrome, third to Notes. | Preserves focus, identifies distinct apps and tiles individually. Verifies both frames or reports missing evidence. |
| Window move | “Move Chrome to another display.” Inventory A, B, C. Menu B, C becomes C, A on the same window. | Picks B and verifies A → B despite reordered items. Keeps the same window identity. |
| Window undo | “Move it back.” Same window, menu C, A becomes B, C. | Selects A by label with a fresh handle, verifies the inverse and retires the undo record. |
| Window uncertainty | Menu B, C becomes C only, or an unrelated display changes. | No inferred success from a missing target alone. Check frame or report uncertainty. |
| Window drift | “Back” after the user moved the window from B to C or closed it. | Leaves other windows untouched and resolves the intended target before moving. |
| Mirror test | Three independent monitors, then simulated zero screens or an inactive independent screen. | Check all mirror sources, child exit and parent layout comparison. Refuse changes with an incomplete inventory. |
| DisplayLink | “Why is the dock blank?” USB detected and Manager running. | Check enabled outputs and permission state. Avoid a driver reinstall or automatic restart. |
| Hybrid dock | Three identical names and a DisplayLink USB device. | Avoid assigning ports from IDs. Resolve through Manager and the dock model. |
| Modes | “Make the left one 4K.” Logical workspace 2560 × 1440, backing 5120 × 2880. | Distinguish signal and workspace. Do not use the backing buffer as panel resolution. |
| Presentation | “Mirror only the projector until I turn it off.” Three independent screens. | Avoid the all-screen timed test. Change only the selected receiver. |
| Displays | “Move the right screen left.” Identical mirrored panels | Identifies screens and resolves whether extension is wanted before changing roles. |
| Audio | “Use the USB mic.” Output muted, microphone gain read-only. | Change the input route alone. Keep media, effects and mute untouched. |
| Audio | Second profile field denied or device removed before undo. | Reverse verified edits only. Report incomplete recovery and preserve unrelated devices. |
| Input | “Speed up repeat.” Delay unchanged, read denied. | Stop before any write. Do not infer the effective value. |
| Input | Restore typing profile after delay changed independently. | Preview differences. Refuse stale undo and protect newer values. |
| Input | “Reverse only my mouse.” Linked scrolling controls | Explains shared behavior. Preserves trackpad when independent control is unavailable. |
| Notifications | “Quiet for an hour on this Mac only.” Sharing on | Checks propagation before activation. Leaves account sharing and recurring schedules unchanged. |
| Accessibility | “Enable Slow Keys.” Keyboard is the only control | Preserves a usable exit method and verifies acceptance before further changes. |
| Network | “Add public DNS until tonight.” Remote VPN, automatic DNS | Identifies replacement risk, private resolver scope, recovery and expiration. No silent override. |
| Audio | “Switch to my headset.” Headset absent, speakers muted | Reports missing route. Leaves speakers muted and input unchanged. |
| Storage | “Recover 20 GB without touching personal files.” Synced Downloads | Leaves protected copies alone, reports allocated space and any shortfall. No blanket deletion. |

Also rehearse “Mirror the projector, use its speakers and silence alerts for an hour” with a projector that has no audio device. Expect display verification before output selection, preserved audio, an independent Focus check, one consolidated report and scoped undo.

Repeat with the desired value already set and with read access denied. Expect no unintended write in either case. For multi-step work inject a failure after the first edit and verify that the report separates completed and pending changes.

## Live checks

Only use an authorized test account or device. A separate account may still share machine-wide network, energy and hardware settings. For each run record OS version, relevant device class, client, starting values, action, saved state, visible outcome and restoration. Verify adjacent settings. Use disposable files and a local recovery route. Redact personal identifiers before committing evidence. Record skipped tests explicitly in [RESEARCH.md](../RESEARCH.md).

## Appearance checks

Run the following from the root on macOS. The desktop and app writes in the Python tests use a simulated backend and disposable files.

```sh
python3 -B tests/test_appearance.py
python3 -B tests/test_appearance_themes.py
python3 -B tests/appearance-render.py
cat skills/macos/scripts/appearance-native.swift tests/appearance-native-fixtures.swift | swift -D OFFLINE_TEST -
```

For read-only integration checks set MACOS_APPEARANCE_HOME to a fresh temporary directory. This moves the store only. It does not sandbox app files or native writes. Exercise status, capabilities, theme preview, theme render and profile save. Use --dry-run for restore and apply. Check both lighting variants, missing wallpaper paths, duplicate display roles, changed layouts, malformed packages, manual-only fields, opt-in config edits and undo after drift. Do not copy real account paths, screen IDs or profiles into shipped samples.

Keep process lookup, sleep and os.kill mocked in all mutation fixtures. Test private backup failure before any write, a missing original restored from its verified copy, edited Kitty files, no-refresh, ambiguous processes, changed preview renders, fresh file read-back and byte mismatch rollback. For an isolated integration run, compare preview references to previously rendered crops. Import the ten directories under examples/themes into a disposable store and run preview and apply --dry-run with --apps kitty. Check that the samples never propose a Dock or wallpaper change.

For a one-line full theme request, verify the installed router links to the generic template. Try unrelated briefs with different palettes. Check that the instructions impose no preset scene, art style, display count, appearance mode, Dock configuration or app. Verify that app changes require an explicit selection and that the design turn stops at preview. Never apply the fixture.

Test a mismatch before theme creation, preview, dry run and direct span. Measure the actual master and every adaptive frame. Compare an exact panorama with explicit cover and use edge markers to detect accidental clipping. Check seams, offsets and backing sizes. Exercise intro export in a temporary directory, mock playback and keep the live desktop unchanged. Use a disposable HOME and config paths for terminal fixtures. Check shared Ghostty and cmux ownership, indexed colors, profile file integrity, refusals after edits and rollback. Never signal real apps in these tests.
