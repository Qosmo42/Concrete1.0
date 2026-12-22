# macos-skills

Tell your agent what’s getting in the way. You don’t need to know the name of the setting or where Apple put it.

[Read the docs](https://johannesbertens.github.io/macos-skills/) · [Installation](https://johannesbertens.github.io/macos-skills/install.html) · [Command reference](https://johannesbertens.github.io/macos-skills/cli/) · [Troubleshooting](https://johannesbertens.github.io/macos-skills/help.html)

## What can I ask?

- “What’s keeping my Mac awake? Just tell me, don’t quit anything.”
- “My PDFs keep opening in the browser. Make Preview the default for PDF files.”
- “Open new Finder windows in Downloads instead of Recents.”
- “I plugged in a monitor and lost sound. Switch back to my MacBook speakers.”
- “My second screen is on the left, but I have to move the pointer right to reach it. Fix that.”
- “Let me tap the trackpad to click. Keep my scrolling direction the same.”
- “Hide message previews when my Mac is locked. I still want to see that a message arrived.”
- “I need an hour to write. Silence notifications on this Mac and leave my phone alone.”

Start with “Show me what you’d change first” for a preview. After a change, try “What did you verify?” or “Put it back the way it was.”

## Preview a desktop theme

**[Watch how to create a theme and switch between themes on YouTube](https://youtu.be/PNRJdFX4FZU)**

[![Play the macOS theme walkthrough](https://i.ytimg.com/vi/PNRJdFX4FZU/mqdefault.jpg)](https://youtu.be/PNRJdFX4FZU)

Describe the scene you want across your monitors. Select a theme name to see its three-screen layout and color palette.

**[Binary Dusk](docs/themes/binary-dusk-preview.png)**

![A pair of suns setting over a pixel-art desert with starships overhead](docs/themes/binary-dusk.png)

**[Spring Blossom Lake](docs/themes/spring-blossom-lake-preview.png)**

![Pink cherry trees framing a lake, a red train and a snowcapped mountain](docs/themes/spring-blossom-lake.png)

**[Afterlight 09](docs/themes/afterlight-09-preview.png)**

![A rainy city skyline in cyan and magenta reflected in the water](docs/themes/afterlight-09.png)

These custom themes are examples. See the [Appearance walkthrough](https://johannesbertens.github.io/macos-skills/cli/appearance.html) to preview the bundled theme or explore [ten color studies](https://johannesbertens.github.io/macos-skills/theme-studies.html).

## Install

Install [macos](skills/macos/SKILL.md) once for all twelve guides. With Node.js and the [Skills CLI](https://github.com/vercel-labs/skills), run the following command and choose your agents.

```sh
npx skills add JohannesBertens/macos-skills --skill macos -g
```

Installation leaves your settings unchanged. Start a fresh session with an agent that can access your Mac. Try “Use macos to compare my battery and charger sleep settings. Don’t make changes.”

The [installation guide](https://johannesbertens.github.io/macos-skills/install.html) covers Codex, Claude Code, GitHub Copilot, project-only installs, updates and removal.

## Try it in your own words

Say what you want to change and what should stay the same. The agent picks the guides, checks the current state and explains how to undo the changes it makes.

| Guide | Try saying |
| --- | --- |
| [Appearance](skills/macos/references/appearance.md) | “Design a muted purple desktop and matching Kitty colors. Keep my Dock where it is.” |
| [Power](skills/macos/references/power.md) | “Keep my Mac awake for two hours while this export runs. Let the display sleep.” |
| [Preferences](skills/macos/references/preferences.md) | “Show file extensions in Finder and hide recent apps in the Dock. Save my old choices.” |
| [Apps](skills/macos/references/apps.md) | “Find out how Firefox was installed and update just that copy.” |
| [Windows](skills/macos/references/windows.md) | “Put Safari on the left and Notes on the right. Remember where they were.” |
| [Displays](skills/macos/references/displays.md) | “Extend my desktop onto the monitor on the left. Keep my laptop as the main display.” |
| [Input](skills/macos/references/input.md) | “Make held arrow keys repeat faster, but keep the delay before they start.” |
| [Notifications](skills/macos/references/notifications.md) | “Keep Calendar banners and badges but silence their sounds.” |
| [Accessibility](skills/macos/references/accessibility.md) | “Reduce motion without changing contrast or transparency.” |
| [Network](skills/macos/references/network.md) | “Check whether my Wi-Fi DNS comes from DHCP or a manual override. Leave it alone.” |
| [Audio](skills/macos/references/audio.md) | “Use my USB mic for input and keep my headphones for output. Leave alerts alone.” |
| [Storage](skills/macos/references/storage.md) | “Find 10 GB of old installers in Downloads. Skip my Work folder and don’t move or delete anything.” |

### Combine requests and follow up

**Set up a presentation**

> Mirror just the projector, use its speakers if available and silence alerts for an hour on this Mac only.

The agent checks the display first, then looks for an audio route and checks whether Focus is shared. If the projector has no speakers, it leaves your current audio output in place.

**Move a window and put it back**

> Move Chrome to another display.
>
> Now move it back.

The agent checks the same window and its original screen. If you move it again yourself, the agent should check before overwriting that newer position.

**Save a desk setup**

> Save my monitor layout and audio routes as “desk”. Show me how to restore them after I reconnect my dock.

Display and audio profiles are separate. Ask “Preview restoring both desk profiles” to check the connected devices before applying either.

See [more examples](https://johannesbertens.github.io/macos-skills/examples.html) and the [nine command-line tools](https://johannesbertens.github.io/macos-skills/cli/) for flags, profiles and recovery steps.

## Optional DisplayLink support

For Synaptics USB graphics docks, install [macos-displaylink](skills/macos-displaylink/SKILL.md) separately. Try “Check why one screen on my dock is blank. Don’t restart or reinstall anything.” See [DisplayLink diagnostics](https://johannesbertens.github.io/macos-skills/displaylink.html).

## Permissions and recovery

Some controls require a desktop session, physical hardware or your approval in macOS. Enter passwords directly into system prompts. Ask for a preview before disruptive changes and keep a local recovery path. An app reinstall may give you a different version. Removing the skill leaves earlier changes in place.

[Evidence and limitations](RESEARCH.md) · [Contributing](CONTRIBUTING.md) · [Report an issue](https://github.com/JohannesBertens/macos-skills/issues/new) · [MIT license](LICENSE)
