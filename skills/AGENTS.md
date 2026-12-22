# Authoring the macos skill

Keep the main package self-contained under `skills/macos/`. Keep vendor-specific checks under `skills/macos-displaylink/` independently installable. Each skill can mention the other by name but must work when installed alone. Keep shared safeguards, routing and coordination in [SKILL.md](macos/SKILL.md). Add capability procedures as Markdown files in `macos/references/`. Link each from the routing table and README. Never depend on contributor files, a particular tool name or a shared shell session.

## Routing

Keep the name `macos`. Cover user vocabulary in the description. Use the following distinctions when updating the runtime routing table.

| Ambiguous request | Choose based on desired effect |
| --- | --- |
| Arrange two apps | Windows for tiling app frames, Displays for physical monitor layout |
| Bigger text | Displays for desktop scaling, Accessibility for temporary Zoom, the app for document font size |
| Dark desktop or higher contrast | Appearance for palette, Accessibility for readability controls |
| Silence | Notifications for individual apps or Focus, Audio for output or alert volume |
| Screen goes dark | Power for timers, Displays for signal or mode issues, Appearance for Dark mode |
| Change a key | Input for mappings, Accessibility for assisted interaction |
| Free space by removing an app | Storage to measure and select, Apps to identify ownership and uninstall safely |
| Dock in a theme | Appearance owns the recipe, Preferences owns individual Dock edits. Apply a shared setting once. |

## Write an executable procedure

1. Identify the user, target hardware, version and scope. Inspect before writing. Mark values that cannot be observed. An absent preference, an explicit false and a denied read have different meanings.
2. Prefer supported controls and local utilities. Use semantic UI labels and version qualifiers. Never depend on fixed coordinates, unverified private keys or bypassing management. Include a manual path for unavailable UI access.
3. Document units, selection of devices or profiles, collateral effects and conditions for stopping. Preserve unrelated settings. Quote shell arguments and avoid evaluating untrusted text. Separate user choices from command syntax.
4. Verify saved values and visible effects separately. Distinguish unchanged, applied, pending and failed outcomes. Report enough private state to undo without exposing secrets in logs.
5. Roll back only touched values in dependency order. Recheck state before undoing, especially after a delay. Describe irreversible effects honestly. Never make a global reset the default fix.

Use references for long version tables and scripts for repeated deterministic tasks. Link them relative to the skill folder. Keep the entry point readable without external files. Run any new scripts against isolated fixtures before proposing live use.
