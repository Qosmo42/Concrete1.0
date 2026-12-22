# Appearance, wallpapers and portable themes

Use the bundled [macos-appearance](../scripts/macos-appearance) from the installed skill directory. Run as the signed-in desktop user. The command needs macOS, Python 3.9+ and Swift from Xcode Command Line Tools. Use the absolute script path if PATH points to another copy. Never run theme-supplied code.

## Decide the scope

1. Inspect `macos-appearance status` and `macos-appearance capabilities`. Distinguish selected mode from effectiveMode. Null means missing or unknown. A writable preference can still be blocked at runtime. Keep wallpaper paths, app contents and restore data private.
2. For design requests, create or import a theme and show a PNG preview. Stop there. For a single screen, use wallpaper set. Mode, accent, glass, Dock and app files affect the user across screens. Use [Displays](displays.md) for arrangement, warmth, brightness and HDR. Preserve mirroring.
3. Before applying, review the dry run for the same target and app selection. Record affected settings and whether they are recoverable. For several changes save a profile first. A changed layout, file or affected setting calls for a new preview. Never broaden a failed target to all screens.
4. Only perform the requested changes. Read status again. PASS verifies stored values or wallpaper URLs and options, with visible refresh still to check. UNCHANGED retains undo. MANUAL items require System Settings. Report each skipped item. Use --allow-partial on theme apply only if the user wants the supported subset.
5. For a failed apply, ROLLED_BACK means the attempted changes were reversed. On RESTORE_UNVERIFIED stop writing, inspect status and the private recovery record, and reconcile affected fields individually. Never overwrite an intervening user edit.

## Full theme template

**One-line request** — “Use macos to create the full [theme name] theme.”

An optional “with [app]” selects a supported app. The user can also specify a variant, style, scene or settings to preserve. Keep narrower requests limited to their stated scope.

### Design and package

1. Inspect status, capabilities, display layout and any explicitly selected app. Preserve display arrangement, mirroring and unrelated settings. Use the bundled CLI without UI automation.
2. Follow the user's brief and the requested theme’s own design language. Check the original project for its palette and variants when available. If several variants fit, use the current appearance as a guide and identify the choice in the preview. Never infer a particular scene, medium or time of day from a palette alone.
3. Follow [Panorama sizing](#panorama-sizing-before-generation) before generating any spanning background. Use supplied artwork or create an original background suited to the brief. If only colors are specified, let the palette guide the composition without imposing a subject. Respect requests to keep the current wallpaper. For a panorama, use measured display geometry and backing resolutions. Check cropping, sharpness and seams. If artwork generation is unavailable, state what remains pending.
4. Choose one [desktop introduction](#desktop-introductions) for the scene and include it in the wallpaper manifest. Build a version 1 theme.json in a fresh working folder with a unique name and relative assets. Include only settings justified by the brief. Preserve existing Dock behavior, icon style and other controls unless requested. Disclose approximate system color matches and unavailable controls. Keep the skill itself unchanged.
5. For explicitly requested apps, preserve fonts, shortcuts and unrelated settings. Preview the exact supported overrides. Distinguish basic color matching from a complete upstream app theme.

### Preview and stop

Import the folder and export a portable ZIP. Set the quoted shell variables below to the actual working folder, manifest name and a fresh ZIP destination. For a requested app, append the same --apps selection to both preview and dry run. Otherwise omit app flags.

```sh
macos-appearance theme import "$folder"
macos-appearance theme export "$name" "$destination"
macos-appearance theme preview "$name"
macos-appearance theme apply "$name" --dry-run
```

Show the display preview, palette, ZIP and any requested app mockups using the proposed colors and sample content. Explain changes, live reloads and manual items. If MANUAL appears, include the supported subset in the approval request. **Wait for approval before any live changes.** A design request alone ends at preview.

### After approval

Recheck the plan. If inputs changed, show a fresh preview and wait again. Save a uniquely named profile before writing. Run the same theme apply command without --dry-run. Add --allow-partial only for an approved supported subset. The CLI backs up affected wallpaper and app files, verifies exact wallpaper bytes and requests live refresh automatically. Never duplicate those steps manually.

Read status again, compare each requested setting and display, and distinguish saved values from observed onscreen effects. Report what the skill did, what the agent created independently and what remains unsupported. For a successful change give one undo command, `macos-appearance undo`. If unchanged, preserve prior undo history.

## Panorama sizing before generation

Follow this for every spanning wallpaper, theme, adaptive frame and animation. **Start with `macos-appearance wallpaper plan` before choosing an art tool or generating a single pixel.** Use the bundled executable referenced above. A window screenshot, display count, image prompt or UI scale label cannot substitute for measured geometry.

1. Read `aspect`, `targetWidth`, `targetHeight`, `fitsDecoder` and `panels`. The canvas is the bounding rectangle of independent screens in logical points, including negative origins, gaps, vertical offsets and rotation. The plan translates it to positive coordinates and uses a common density high enough for the sharpest screen. Each panel's x and y are top-left source offsets. Its outputWidth and outputHeight are the final render dimensions. Keep focal points and text clear of seams and gaps. Preserve the actual main display. Mirrored receivers share the source.
2. **Generate at the measured ratio.** Example only — three equal 16:9 screens in a row form 48:9, simplified to 16:3. Three 5120 × 2880 outputs need a 15360 × 2880 master. A 3:1 source, even one labeled ultrawide, would lose 43.75% of its height to fill that width. Three screens do not imply a 3:1 canvas. Recalculate for every layout.
3. Pick a generation method capable of the ratio. For procedural artwork set the canvas dimensions explicitly. For pixel art pick an integer divisor of the master dimensions and scale with nearest-neighbor sampling. For image generators limited to narrower rectangles, design a center panel and extend the same scene outward using overlapping continuation panels with a common horizon and lighting. Align them on the planned canvas, checking both joins. Alternatively generate a complete matching set of panels and use per-display mode. Avoid splitting an already cropped image, stretching the scene, or adding arbitrary padding to make a size check pass. A smaller source with the correct ratio can preserve framing but has less detail. If fitsDecoder is false, use a smaller same-ratio master or per-display assets.
4. **Measure the actual output** with `macos-appearance wallpaper plan "/absolute/path/to/master.png"`. Check sources[].matches, dimensions and detail warning for every frame. A generation prompt specifying size proves nothing about the returned file. For newly generated art that fails this check, regenerate, extend or recompose it before packaging. Do not silently use --fit cover or --fit contain to bypass the check. If a supplied original must remain unchanged, explain the trade-off and use the user's choice. Exact is the default for span. Contain preserves proportions with soft edge fill. Cover deliberately crops the excess. Keep any selected fit consistent from preview through apply.
5. Inspect a complete preview and individual renders at the seams. Confirm framing at the top and bottom and the requested subject scale. Check output dimensions against the plan. A file can be 5K and byte-identical to an incorrectly composed preview. Stop and regenerate when the artwork itself is cropped. After a display change measure again and re-preview. Never use a private wallpaper store or an ad hoc setter to bypass a failed preflight.

## Terminal selection and colors

For any request about matching terminal appearance, run `macos-appearance terminals list`. It reports standard installed bundles, current-user running processes, expected targets and activation steps. Running can be unknown. Never read shell history, terminal contents or unrelated config lines to pick a target. If the user names a terminal, scope to it. “All my terminals” maps to `--apps all-terminals` and includes detected terminals only. It excludes VS Code. For “running terminals” select only entries with running true. Do not infer consent from a manifest or install missing applications.

Use `theme preview` and `theme apply` with the same explicit app names for a combined desktop change. For **terminal colors only** use the following workflow. No desktop settings or wallpaper are involved.

```sh
macos-appearance terminals list
macos-appearance terminals preview "$name" --apps all-terminals
macos-appearance terminals apply "$name" --apps all-terminals --dry-run
macos-appearance terminals verify "$name" --apps all-terminals
```

Apply without --dry-run only after the user requests or approves the change. Verify after apply. Inspect each selection or reload step separately. The shared `macos-appearance undo` restores touched files or removes newly generated files if they still match. Manual imports, app selections and unsaved session overrides are outside that undo. Note the active profile before any manual switch.

| App token | File or action | Activation |
| --- | --- | --- |
| kitty | Managed block in ~/.config/kitty/kitty.conf | Requests reload of an unambiguous running instance. |
| ghostty | Managed block in the last standard active Ghostty config, respecting macOS and XDG locations | Command–Shift–comma. Check included files for conflicting later overrides. |
| cmux | Shares Ghostty terminal colors. The CLI writes one shared config when both apps are selected | Command–Shift–comma in cmux. When both are installed, disclose shared scope and obtain both selections. Never silently widen a one-app request. |
| iterm2 | A dynamic profile in ~/Library/Application Support/iTerm2/DynamicProfiles | Select macos-appearance from Profiles. The profile inherits unspecified options from the default. |
| terminal | Importable Apple Terminal profile in ~/Library/Application Support/macos-appearance/exports | Follow [Apple Terminal activation](#apple-terminal-activation). The CLI only writes the export. |
| warp | A YAML file in ~/.warp/themes | Choose macos-appearance in the theme picker. |
| wezterm | Scoped color overrides before a conventional final return config in wezterm.lua | Reload normally. For complex Lua, select the generated macos-appearance TOML scheme manually. Never execute user Lua to inspect it. |

For a named full theme retrieve the upstream variant's actual palette when available. Put exactly 16 ordered #RRGGBB entries in `ansi`, normal black, red, green, yellow, blue, magenta, cyan and white, then the same bright order. These are separate from the general palette. `terminalColors` accepts exact background, foreground, cursor, selection_background and selection_foreground values. Use the supported subset per app. Kitty also accepts `kittyExtended` with exactly 240 colors for slots 16–255 alongside ansi. Without explicit values the CLI derives the basic UI colors from palette or artwork. It omits indexed overrides unless supplied, except for Apple Terminal and Warp, which use light or dark fallback rows. Show these distinctions in the preview. Never invent upstream values.

### Terminal headers

For a “header” request, distinguish the bar color from the title text. For a color-only request in Apple Terminal, explain the limitation without applying a profile or changing system appearance.

- **Apple Terminal** on macOS 26 offers no supported profile setting for title bar or tab bar colors. Background opacity applies to the terminal area. To change the displayed information when requested, record the selected profile’s title options in Terminal → Settings → Profiles → Window or Tab. Change only the requested options, check a new window or tab and restore the recorded options to undo.
- **Kitty** can match the active background with `macos_titlebar_color background`. For an explicit title bar request, check the active configuration and includes first. Leave an existing match alone. Back up the affected file and record the prior directive or its absence. Update the effective directive outside the CLI managed block, reload and verify the visible title bar. If ownership is unclear, stop and report it. To undo, check for intervening edits, restore the original directive or remove only the added line, then reload. CLI undo excludes this manual edit.

### Apple Terminal activation

Use `--apps terminal` for Apple Terminal. The profile includes normal and bold text, cursor, selection background and all 16 ANSI colors. Terminal has no separate selection foreground in this export. The background defaults to **82% opacity** (18% transparency). For a different value set `"appleTerminalOpacity": 80` in theme.json for 80% opacity, or use 100 for opaque. Use whole percentages from 0 to 100. Only the background uses this value.

1. After an approved apply, verify the exported file. In Terminal → Settings → Profiles use the action menu → Import to load the latest `macos-appearance.terminal`. Reapplying changes the file only. Preserve previous imports and distinguish the new copy by name. If access is denied, give these manual steps and report activation pending.
2. Open a new window with the imported profile. In Profiles → Text check Display ANSI colors and Background → Color & Effects → Opacity. Check inactive windows separately if configured. Check text, cursor and selection against the actual wallpaper. Increase opacity if needed for readability with the user's agreement. Leave system accessibility settings alone.
3. For a requested persistent switch, record the old settings first. Choose Default in Profiles for new windows using the default profile. General → On startup controls the initial window separately. Preserve window groups and check whether new tabs and windows inherit the current profile. Leave existing sessions alone.
4. To undo, check for intervening changes, restore only the profile choices you changed and verify in a new window. Remove only an unchanged import you created if no longer used. CLI undo covers the export alone.

## Desktop introductions

Treat motion as part of the design. Choose one six-second transition from the actual artwork and user brief. Save the choice in `wallpaper.intro` so it travels with the theme. For example, use `snow` for drifting flakes in winter, `rain` for a wet street, `sunrise` for warming dawn light or `reveal` for subtle movement where weather would distract. A scene can suggest several effects. Pick the best fit once and preserve that choice through preview and apply. Avoid adding a weather event just because a palette is dark or cool.

For wallpaper themes append `--movie "$movie"` to the theme preview command with a fresh private MP4 path. Show the movie with the still before applying. It uses the proposed wallpaper files and one representative frame for dynamic imagery. For a palette-only theme describe the transition without exporting the current desktop. Check the printed choice during the dry run.

When the style is omitted or set to `auto`, the CLI looks for whole-word cues in the theme title and asset filenames and defaults to a reveal. It cannot infer the content of unnamed art. Use an explicit style when authoring. For direct wallpaper set or span use `--intro` to supply the scene choice. Preserve an explicit still request with `--intro none`. Use matching flags for preview and apply.

The CLI plays once after verifying a desktop change. Respect Reduce Motion. Never start a second player. A no-op, preview, dry run, terminal-only edit or undo skips playback. The overlay shares a clock across screens, ignores clicks and exits without changing the lock screen. If playback fails, report it separately from saved changes. For an explicit replay use `macos-appearance wallpaper intro --style STYLE` with the selected style. Adding `--output` exports current wallpaper imagery instead of playing it. Keep it private.

## Built-in safeguards and activation

Use the CLI for every mutation. It handles the following steps automatically. Avoid separate backup commands, process signals and extra Dock restarts.

- Before changing wallpapers or app files, the CLI creates a unique private backups directory under its state root, verifies original files and records absent configs. Backup errors stop the write. Keep the printed directory private. App files may contain secrets. Backups and preview renders persist locally.
- Theme preview caches full-resolution crops separately from the contact sheet. Apply compares each observed wallpaper file byte for byte with its matching reference. Direct changes use the original source or a fresh render. A mismatch starts rollback. Report the verified display count. This check covers file contents, not visible Space behavior.
- After verified changes including undo and profile restore, the CLI restarts the current user's Dock only for modified Dock preferences. It requests Kitty reload only for an edited Kitty file. A missing or ambiguous process is skipped. REFRESH PENDING means saved changes remain in place. Check visible effects before retrying. Use --no-refresh on theme apply, dock, undo or profile restore to defer explicit process signals.
- If the user asks where the Dock went, check dockAutohide, dockPosition and dockSize first. Explain how to reveal it at the configured edge. Option–Command–D toggles auto-hide. A request for minimal styling alone need not hide the Dock. For an explicit request to keep it visible use `macos-appearance dock --autohide off --dry-run` before applying.
- Undo uses a verified wallpaper backup if the original disappeared or changed. It refuses to overwrite an intervening app edit or a wallpaper whose applied bytes changed. Keep backup folders in place while referenced by undo or the desktop.

## Commands

Each example assumes the real scripts directory is on PATH. Remove --dry-run only for authorized changes. No command requires simulated mouse clicks.

```sh
macos-appearance mode auto --dry-run
macos-appearance accent purple --dry-run
macos-appearance highlight accent --dry-run
macos-appearance glass tinted --dry-run
macos-appearance wallpaper-tint on --dry-run
macos-appearance icons clear --dry-run
macos-appearance folder blue --dry-run
macos-appearance dock --position bottom --size 42 --autohide on --show-recents off --magnification on --magnification-size 72 --dry-run
macos-appearance screen-saver
macos-appearance screen-saver --after 5m --dry-run
```

Mode accepts light, dark or auto. Choose accent or highlight from graphite, red, orange, yellow, green, blue, purple or pink. Use multicolor for system accent and accent for a matching highlight. Liquid Glass clear or tinted depends on OS support. An icon token only hints at visible style. Choose icons, widget style and folder color in System Settings → Appearance where available. Dock sizes are 16–128. For a standalone Dock change also see [Preferences](preferences.md) and apply it once. Screen saver idle time accepts whole minutes or never. Select the actual saver in System Settings → Wallpaper or Screen Saver. Keep Lock Screen password, display sleep and energy settings separate.

## Wallpaper

```sh
macos-appearance wallpaper list
macos-appearance wallpaper set "/path/photo.jpg" --display main --dry-run
macos-appearance wallpaper set "/path/photo.jpg" --all --dry-run
macos-appearance wallpaper span "/path/panorama.png" --dry-run
macos-appearance wallpaper adaptive --light day.png --dark night.png --output pair.heic
macos-appearance wallpaper adaptive --frames frames.json --output cycle.heic
```

Use main, left, right or a current numeric display ID. Resolve ambiguous roles first. Mirrored receivers share the source. Span requires a matching canvas by default, uses logical offsets and renders each panel at backing resolution. Use the original frame images to span an adaptive wallpaper. Spanning an already encoded file renders a still. Direct set preserves the file. Adaptive creates a file only. Verify actual switching on the target OS before promising it.

Inspect Show on all Spaces in System Settings → Wallpaper if scope matters. Identical images do not establish linkage. AppKit observes the current desktop. If scope or restoration of shuffle, aerials, dynamic behavior or unseen Spaces is essential and unknown, stop before replacing them. Recheck neighboring screens after a targeted write.

## Create, preview and share

```sh
macos-appearance palette extract night.png
macos-appearance theme list
macos-appearance theme create dusk --mode dark --accent purple --image night.png
macos-appearance theme show dusk
macos-appearance theme preview nordic-night --variant light --output light.png
macos-appearance theme preview nordic-night --variant dark --output dark.png
macos-appearance theme render nordic-night ./fresh-output
macos-appearance theme preview dusk --apps kitty vscode
macos-appearance theme apply dusk --apps kitty vscode --dry-run
macos-appearance theme export dusk dusk.zip
macos-appearance theme import another-theme.zip
```

Create without images for an editable starter Dock recipe, or use --light day.png --dark night.png --layout span. Preview variants simulate the requested lighting without changing the saved mode. The contrast estimate compares palette colors to the first swatch. Check both lighting variants visually. Render writes crops to a new directory. Time and solar previews show a representative frame.

See the [bundled manifest](../assets/themes/nordic-night/theme.json). A package is a folder or ZIP with theme.json at its root. Version 1 requires name and version. Use relative image paths, no scripts, links, host IDs, backups or absolute paths. Optional keys include appearance, accent, highlight, glass, icons, folder, wallpaperTint, screenSaverSeconds, dock, wallpaper, palette, terminalColors, appleTerminalOpacity, ansi, kittyExtended and apps. Use JSON booleans. Dock keys are size, position, autohide, magnification, magnificationSize and showRecents. Export includes referenced images and an optional preview.png. Check image metadata and sharing rights before sending a package.

- For repeat or span use image, a light and dark pair, or frames. A frames.json array can contain `[{"image":"night.png","time":0},{"image":"day.png","time":0.25},{"image":"night.png","time":0.75}]`. Times are increasing fractions of a day starting at midnight. Solar entries instead require image, altitude in −90…90 and azimuth in 0…360 degrees. Use 2–24 frames.
- For independent targets use `{"layout":"per-display","displays":{"main":"center.jpg","left":"sky.png"}}`. Numeric role strings in a package are one-based positions sorted by x then y. A repeated target is rejected.
- Use palette hex colors such as `["#112233","#FFFFFF","#55CCFF"]`. App suggestions in apps confer no consent. Only explicit --apps choices authorize file edits. Use the [terminal table](#terminal-selection-and-colors) or vscode for VS Code. Review the proposed color changes. Symlinked files and ambiguous edits stop the operation. Full affected files are backed up privately. Reopen or reload apps to verify.

## Recovery

```sh
macos-appearance profile save desk
macos-appearance profile list
macos-appearance profile restore desk --dry-run
macos-appearance undo --dry-run
```

State lives in ~/Library/Application Support/macos-appearance/. Keep cached images while in use. Profiles store writable desktop preferences and current wallpaper paths and fit, excluding app files. Preserve original images and reconnect the same displays before restoring. Profile restore intentionally reapplies saved values. Undo checks affected settings and entire edited app files against the last successful operation. It covers one change. Manual actions and older operations require their own recovery plan.

If tools are unavailable, use [Apple’s Appearance guide](https://support.apple.com/guide/mac-help/mchl52e1c2d2/mac) and System Settings → Wallpaper or Desktop & Dock. Record the original selected controls first and verify them again after changes.
