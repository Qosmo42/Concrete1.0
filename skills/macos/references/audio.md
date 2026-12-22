# Route and adjust sound

Identify whether the user means media, system alerts, a microphone or a specific app. Check Output and Input separately. A missing device can be disconnected or unavailable to the session. Never silently substitute built-in speakers for private headphones.

For a projector, monitor or dock, establish the video connection first. Record the original sound route before the display change and check it again afterwards. Match audio by its own device label. A mirrored picture does not establish an audio route. If a display output disappears, verify the connection before changing sound defaults.

## Inspect and plan

Use the bundled [macos-audio](../scripts/macos-audio) as the desktop user. The [Swift helper](../scripts/audio-native.swift) needs Xcode Command Line Tools. It inspects Core Audio device properties without starting playback, opening an input stream or recording. Use System Settings → Sound if the tool is unavailable. For read-only diagnosis, `system_profiler SPAudioDataType` may also identify default devices. Keep local device names and raw reports private. An empty or denied inventory cannot establish a hardware fault.

From the installed skill folder, run `scripts/macos-audio status`. Use `scripts/macos-audio capabilities` for command syntax alongside the inventory. Check each device's eligible roles and controls. A read-only level, an unavailable control and zero are different states. Match the exact current label, quoted as one argument. Stop on duplicate names or an absent device. Reconnect or identify the intended device in Sound before continuing. Never pick another item by list position.

Each example previews one independent request. Replace example labels with observed names.

```sh
scripts/macos-audio route output 'Desk Speakers' --dry-run
scripts/macos-audio route input 'USB Mic' --dry-run
scripts/macos-audio route alerts 'Desk Speakers' --dry-run
scripts/macos-audio volume 30 --dry-run
scripts/macos-audio gain 55 --dry-run
scripts/macos-audio mute output on --dry-run
scripts/macos-audio mute input off --dry-run
```

Check the before and proposed values. For an authorized change remove `--dry-run` from that command. Preview again after a route change because levels and mute affect the **current default** device in the requested direction. A preview never selects the device. Check for active calls or playback before switching, increasing a level or unmuting. A new endpoint can already be audible at a different remembered level. Do not unmute as part of setting a percentage or expose a private call through a speaker.

## Output

Record the current device, mute state, volume and balance. Select the named output and check its own remembered level before playback. For a percentage, use the slider's accessible value where available. Preserve mute unless the user asks for audible output. Report approximate values if the control lacks a numeric readout. A disabled slider can mean the display, receiver or audio interface controls volume. Leave balance unchanged unless requested.

Volume and input gain use integer percentages from 0 to 100 of the device's scalar range. They do not measure loudness or decibels. The helper uses virtual main volume when present to preserve relative channel balance, otherwise the main scalar. It does not write individual channels. Check balance in Sound for a balance request and retain the prior slider value. Never compensate for an unavailable hardware control by changing another device.

## Input

Record the input device and gain. Choose the requested microphone and adjust Input volume if available. Check the input level meter with the user's participation without recording. A system default does not override every app's device selector. Check the affected app separately for a call-specific request. For access problems inspect Privacy & Security → Microphone for that app, leaving permission decisions to the user.

## Alerts and verification

For alert sounds inspect Sound Effects, alert volume and the effects output, where available. The `alerts` route selects the system sound device and can affect other system effects. Adjust the alert slider separately in Sound. For one app's notification sounds use [Notifications](notifications.md) instead of changing all audio.

Reopen Sound and confirm selected devices, levels and mute. Check both routes after Bluetooth changes. Do not play unexpected test audio, especially in a call. Report physical listening tests separately. To undo, restore changed levels on each affected device, then select the former routes and recheck them. If a device disconnected, identify which restoration step remains.

## Profiles, verification and recovery

Save only requested fields before a multi-step edit. For example, `scripts/macos-audio profile save desk input gain` captures the default microphone and its current gain. Available fields are `output`, `input`, `alerts`, `volume`, `gain`, `output-mute` and `input-mute`. Use a fresh name of up to 48 letters, digits, underscores or hyphens starting with a letter or digit. List with `scripts/macos-audio profile list`. Profiles stay on this Mac. They bind controls to the original device. Restoring gain alone requires that microphone to be current.

Preview `scripts/macos-audio profile restore desk --dry-run` and check for intervening edits before applying. A restore deliberately replaces selected fields. It sets requested mutes and levels before changing routes, then performs any requested unmute. Profiles omit other devices' remembered levels. If adjusting a newly selected device, capture its prior controls before that edit too.

Check `PASS` and refresh status. Level writes allow half a percentage point of rounding. Report the observed value. `UNCHANGED` preserves prior undo. For the last verified change use `scripts/macos-audio undo --dry-run`, check the affected endpoints, then `scripts/macos-audio undo`. Undo compares exact saved read-backs, including rounded values, and stops on drift or a missing target. Each successful edit replaces this single undo record. For longer sequences retain the individual snapshots privately and recover in reverse order.

Keep `~/Library/Application Support/macos-audio/` private. It contains persistent device identifiers. An absolute `MACOS_AUDIO_HOME` relocates records only. On failure the helper tries to reverse verified edits and checks their original values. A driver may couple routes, round a level unexpectedly or disappear. If `pending.json` remains, stop further changes. Confirm no command is running, compare its original and planned values with fresh status, and use Sound to restore only confirmed changes. Check for collateral route and mute changes separately. After verifying recovery move the pending file aside privately. Review any older undo record before use.
