---
layout: default
title: Appearance
parent: Command reference
nav_order: 1
---

# Appearance

{% include theme-video.html %}

**One-line theme prompt** — “Use macos to create the full [theme name] theme.”

The [full theme template](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/appearance.md#full-theme-template) follows your chosen design, previews it across your displays and waits for approval. Add “with [app]” for matching app colors. From a checkout without an installed skill, replace “macos” with the path to `skills/macos/SKILL.md`.

The bundled [macos-appearance command](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/scripts/macos-appearance) builds a mockup using your current layout. [Compare three custom themes](#three-display-previews) or try the included Nordic Night theme below.

## Preview the bundled theme

Ask “Preview Nordic Night across my three displays in both light and dark. Leave my settings alone.” Compare the [light](../nordic-light.png) and [dark](../nordic-dark.png) versions.

Run as your desktop user with Python 3.9+ and Swift from Xcode Command Line Tools. From the checkout root, try these commands without changing the desktop.

```sh
export PATH="$PWD/skills/macos/scripts:$PATH"
macos-appearance status
macos-appearance capabilities
macos-appearance theme preview nordic-night --fit contain --variant dark --output night.png --movie night.mp4
macos-appearance theme apply nordic-night --fit contain --dry-run
```

Open night.png to inspect the panorama and night.mp4 for the transition. This example uses soft edge fill so the bundled panorama works on other display shapes. Nordic Night uses Auto, a blue accent, paired day and night images and an auto-hiding bottom Dock. The preview variant only affects the mockup. To apply, save a profile with `macos-appearance profile save original` and run `macos-appearance theme apply nordic-night --fit contain`. Inspect the result. Use `macos-appearance undo` for the latest verified change or `macos-appearance profile restore original` for saved desktop settings.

| Try this | Result |
| --- | --- |
| `macos-appearance theme create dusk --image lake.jpg --mode dark` | Create an editable local theme with a palette and suggested accent. |
| `macos-appearance theme render nordic-night ./crops --fit contain` | Produce per-display files in a new directory without setting them. |
| `macos-appearance wallpaper set lake.jpg --display main --dry-run` | Target just the main desktop. Use --all for the same image everywhere. |
| `macos-appearance wallpaper span lake.jpg --dry-run` | Plan a continuous panorama across the current layout. |
| `macos-appearance theme preview dusk --apps kitty vscode` | Preview optional app color changes. Repeat the flag on apply only if desired. |
| `macos-appearance theme export dusk dusk.zip` | Package the manifest and artwork. On another Mac use `macos-appearance theme import dusk.zip`. |

The [Appearance guide](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/appearance.md) covers individual settings, scheduled and solar images, import rules and recovery. Check manual items such as icon and folder styling in System Settings. A saved preference may require an app restart or another sign-in to become visible. Verify adaptive switching and Space behavior separately.

Keep `~/Library/Application Support/macos-appearance/` private. It contains local themes, images in use, preview metadata, profiles and recovery data including affected app files. Profiles reference original wallpaper files and exclude app files. Undo stops if affected values or files have changed. Keep original images available.

**Automatic recovery and refresh.** Before a wallpaper or app edit the CLI saves verified copies in a private, timestamped directory under `backups/`. It verifies each selected wallpaper against its full-resolution reference byte for byte. It restarts the Dock for Dock changes and requests a Kitty reload for Kitty edits after verification. Use `--no-refresh` to skip explicit signals. If auto-hide is on, move the pointer to the configured screen edge or toggle it with Option–Command–D. Keep backups private and retain files used by the desktop or undo.

**Compare ten themes.** Open the [color study gallery](../theme-studies.html) and expand a test for its commands. The [example manifests](https://github.com/JohannesBertens/macos-skills/tree/main/examples/themes) cover appearance, accent and optional Kitty colors. They leave the wallpaper, icons and Dock alone. Import a study from the checkout with `macos-appearance theme import examples/themes/study-nord` and preview it with `macos-appearance theme preview study-nord --apps kitty`.

## Panoramas and desktop introductions

Ask “Create a continuous landscape across my displays. Check the framing and show me a preview first.” The agent should run `macos-appearance wallpaper plan` before generating artwork, then `macos-appearance wallpaper plan master.png` to check the actual file. Read the [sizing guide](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/appearance.md#panorama-sizing-before-generation) for mixed resolutions and offset monitors.

Spanning wallpapers default to an exact aspect ratio. If the check fails, extend or regenerate the artwork at the measured ratio. To preserve an existing picture with soft edge fill choose `--fit contain`. To crop deliberately choose `--fit cover`. Use the same choice for preview and apply. The bundled Nordic Night example above needs a matching layout or an explicit fit.

Every desktop theme change includes one six-second transition. Ask for the scene in plain language, such as “Design a winter forest across my monitors and show me the preview.” The agent chooses movement that fits the artwork and saves it with the theme. Snow drifts across winter scenes, rain falls over wet streets, and sunrise brings a warm glow to a dawn landscape. Abstract artwork gets a subtle reveal. No extra prompt is needed.

For older themes the CLI checks the theme and asset names for cues and falls back to a reveal. Preview a wallpaper transition with `--movie night.mp4` on the preview command. After verification the effect runs once on the desktop and fades to the saved wallpaper. Reduce Motion and explicit requests for a still take precedence. Dry runs, unchanged settings, terminal-only edits and undo skip playback. Lock screen settings stay unchanged.

## Matching terminal colors

Run `macos-appearance terminals list` to discover apps, then `macos-appearance terminals preview nordic-night --apps kitty` to inspect changes independently of the desktop. Use `--apps all-terminals` to include detected terminals. Review `terminals apply nordic-night --apps kitty --dry-run` before removing the dry-run flag. Use `terminals verify nordic-night --apps kitty` to check files.

For **Apple Terminal**, add `--apps terminal` to preview and apply. The exported profile includes all 16 ANSI colors and defaults to **82% background opacity** (18% transparency). For a fully opaque background use `"appleTerminalOpacity": 100` in theme.json. [Import the updated profile](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/appearance.md#apple-terminal-activation) in Terminal and test a new window. The CLI leaves your default and startup profiles unchanged. macOS controls the title bar and tab bar colors. See [terminal headers](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/appearance.md#terminal-headers) for the options in Terminal and Kitty.

Kitty can use all 256 indexed colors. Ghostty and cmux share configuration. For iTerm2, Warp and complex WezTerm configurations, follow the reported profile import or selection steps. Verification covers files, so confirm the active profile in the app. See [terminal selection and colors](https://github.com/JohannesBertens/macos-skills/blob/main/skills/macos/references/appearance.md#terminal-selection-and-colors).


## Three-display previews

These custom designs use three sample displays with the main screen in the center. Each preview shows where the panorama splits and how the palette fits the scene. The names describe past projects. To make your own, adapt a prompt below.

### Binary Dusk

> Give my three monitors one continuous desert sunset with two suns. Use Dark Mode and an orange accent.

![A pair of suns setting over a pixel-art desert with starships overhead across three displays with matching color swatches](../themes/binary-dusk-preview.png)

[View the full panorama](../themes/binary-dusk.png)

### Spring Blossom Lake

> Make a light theme with cherry blossoms around a lake. Keep the mountain in the middle and use pink accents.

![Pink cherry trees framing a lake, a red train and a snowcapped mountain across three displays with matching color swatches](../themes/spring-blossom-lake-preview.png)

[View the full panorama](../themes/spring-blossom-lake.png)

### Afterlight 09

> Build a neon city at night with rain over the water. Match my terminal colors and show me a preview first.

![A rainy city skyline in cyan and magenta reflected in the water across three displays with matching color swatches](../themes/afterlight-09-preview.png)

[View the full panorama](../themes/afterlight-09.png)
