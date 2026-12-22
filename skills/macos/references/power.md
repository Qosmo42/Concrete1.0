# Manage power settings

Use [macos-power](../scripts/macos-power) from the directory containing this skill's SKILL.md. Replace `macos-power` below with `./scripts/macos-power` if it is not on PATH. If a client strips executable permissions, use `/usr/bin/python3 -I scripts/macos-power`. Requires macOS and Python 3.9+ with only the standard library. Run as the signed-in user.

## First select the correct action

| User intent | Command |
| --- | --- |
| Current source, timers and profiles | `macos-power status` |
| Charge, battery condition, cycles and adapter | `macos-power battery` |
| Which settings can I edit? | `macos-power capabilities` |
| Why is the Mac or display staying awake? | `macos-power blockers` |
| Recent sleep and wake transitions | `macos-power history --limit 10` |
| Keep the Mac awake for two hours, allow screen sleep | `macos-power awake --duration 2h` |
| Keep both system and displays awake for 30 minutes | `macos-power awake --display --duration 30m` |
| Put the entire Mac to sleep immediately | `macos-power sleep now` |
| Turn off the displays after 15 idle minutes while plugged in | `macos-power set display-sleep 15m --ac` |
| Lower energy use on battery | `macos-power set low-power on --battery` |
| Check scheduled events | `macos-power schedule list` |
| Wake at 08:00 Monday through Friday | `macos-power schedule wake 08:00 --weekdays` |
| Save current AC and battery settings | `macos-power profile save desk` |
| Find and restore a saved profile | `macos-power profile list` then `macos-power profile restore desk` |
| Reverse the last verified settings or schedule change | `macos-power undo` |

Treat examples as independent. Substitute only requested targets and durations. For inspection, stop after reading. For a plan, append `--dry-run` to awake, sleep now, set, schedule wake, profile restore or undo. Preview does not verify authorization or hardware behavior.

## Guardrails for edits

1. Read status and capabilities. The first capability block describes the current power source. The CLI rows reflect recognized saved keys per source. Only use a listed key and exactly one of `--ac` or `--battery`. Never substitute AC for a missing battery. For two explicitly requested sources, save a named baseline first. Undo covers one action.
2. Use `display-sleep`, `system-sleep` or `disk-sleep` with whole minutes such as `10m`, hours such as `1h`, or explicit `never`. Never round to zero. Use `on` or `off` for `low-power`, `network-wake`, `terminal-awake` and battery-only `dim-on-battery`. Check for conflicts between sleep and display timeouts. Do not silently adjust the other timer.
3. For an edit, preview the exact command. Check the source, changed values and scope. Persistent writes use sudo for the validated pmset call only. Let the user handle authentication in their terminal. If unavailable, report the exact pending command. Never ask for a password in chat, elevate the whole script or disable protections.
4. Require exit zero. PASS indicates settings read-back. UNCHANGED preserves the last undo. ROLLED_BACK means the change failed with the original settings verified. On RESTORE_UNVERIFIED, stop and compare the latest status or schedule with the private recovery record before any further edits. A timer alone does not prove that the Mac actually slept.
5. Profiles capture supported AC and battery keys only. They exclude schedules, charge limits and running assertions. Names use 1–64 ASCII letters, digits, hyphens or underscores with an alphanumeric first character. Existing profiles are protected. Do not edit saved JSON to force a restore. Check for configuration drift before undo.

## Temporary wake, immediate sleep and schedules

- Awake accepts positive whole seconds, minutes or hours with a suffix. ACTIVE confirms the specific caffeinate PID. Verify with blockers, and check expiry if requested. A terminated host session can end an assertion early. Never kill unrelated blockers. If asked to stop early, verify that the same PID is still the exact caffeinate command started for this request before terminating it.
- Sleep now is immediate and can disconnect the agent. Use only for an explicit immediate sleep request. REQUESTED means the command was issued. Check history after wake. Nothing can undo elapsed sleep.
- Schedule wake uses local 24-hour HH:MM and exactly one of `--weekdays`, `--weekends` or `--daily`. Inspect schedule list first. An existing wake or power-on event requires explicit replacement intent and `--replace`. Preserve the other recurring event. If the schedule cannot be decoded, stop. A wake event is distinct from booting a shut-down machine.
- Do not infer the cause of a wake from every Wake Requests line. History selects actual sleep, wake and dark-wake records. Blockers are a current snapshot. Audio through a DisplayLink dock or browser video can hold separate system and display assertions.

## Outside the CLI

- Charging pauses do not establish a charge limit. Inspect System Settings → Battery → Charging or Battery Health for supported charging options. Record the prior selection and verify changes in the pane. Do not invent a pmset charge-limit flag.
- Display sleep covers the selected power source across displays. For brightness use [Displays](displays.md). For screen saver and password timing inspect Lock Screen separately. Never weaken a lock requirement to keep a presentation visible.
- An assertion cannot guarantee operation with the lid closed. Check external power, display availability and any DisplayLink Manager lid policy. Preserve standby, hibernation, privacy and system security settings.
- If the helper is unavailable, inspect `pmset -g custom`, `pmset -g cap`, `pmset -g assertions` or `pmset -g sched` as appropriate. For unavailable changes, give the supported manual path and mark it pending.
