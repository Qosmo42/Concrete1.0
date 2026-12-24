# Frosted Fluorite

**A cohesive, Bazzite-inspired theme for Steam Gaming Mode.**

Frosted Fluorite brings artwork-first layouts, translucent menus and a unified
accent palette to Steam's native controller interface. It's an opinionated
design with a curated default look and enough flexibility to make it your own.

Install one Decky plugin instead of assembling a collection of separate themes.
Your Steam library, native navigation and familiar controls remain in place.

![Frosted Fluorite Home showing Sea of Stars artwork, Steam's native Big Art carousel and violet accents](docs/media/home.webp)

**Version 0.5.20** · **[Available on DeckyHub](https://deckyhub.com/)**

## Gaming Mode showcase

https://github.com/user-attachments/assets/5146dcab-d5b7-4c8f-bde4-057fbf5dae2b

[Watch on YouTube](https://www.youtube.com/watch?v=sAtDDhMdcDM) · [Download the full walkthrough (1:46, MP4)](docs/media/demo.mp4)

## Features

- **Native Home, reimagined:** Steam's Big Art carousel, immersive game artwork,
  subtle cover reflections, focus animation and optional shine. Keep the feed
  accessible with Down, or hide it entirely.
- **Artwork-first game pages:** A clean first screen with a frosted action dock,
  accent-colored Play button, native controller and settings controls, and
  Steam Cloud status where supported. Press Down to explore Steam's existing
  information and community tabs. The hero's game logo has adjustable size
  and visibility.
- **A cohesive interface:** Glass styling across the Steam and Quick Access
  menus, Power menu, supported context menus and confirmation dialogs, with
  frosted artwork behind active overlays. The Library, Settings, downloads
  and on-screen keyboard also receive theme styling where supported.
- **Make it yours:** Six curated accents or a custom hex color, adjustable
  tint, opacity, frost, corner radius, cover zoom and transitions. Optional
  Bazzite branding, customizable notifications and reduced effects.
- **Cinematic launch:** A frosted launch screen with an independently
  adjustable centered game logo, or choose Steam's normal launch experience.

## Screenshots

### Game details

![Sea of Stars game details with a frosted action dock, HLTB stats and TrailerHero audio control](docs/media/game-details.webp)

### Tested with TrailerHero and HLTB for Deck

Frosted Fluorite 0.5.19 has been tested with both of these optional Decky
plugins on the maintainer's Gaming Mode setup, with **Clean game details**
enabled.

- [**TrailerHero**](https://github.com/LoZazaMastro/TrailerHero) — trailer playback
  works alongside the artwork-first game details layout. A special thank you
  to LoZazaMastro for bringing game trailers to Steam's game pages.
- [**HLTB for Deck**](https://github.com/morwy/hltb-for-deck) — the standard
  horizontal playtime estimates and Details action are accommodated above
  the frosted dock. Thank you to original author
  [hulkrelax](https://github.com/hulkrelax/hltb-for-deck), morwy, and the
  project's maintainers and contributors.

Both are excellent companions to the theme. Neither is required or bundled,
and Frosted Fluorite does not modify their settings. HLTB's alternate floating
Clean Gameview layouts are left to HLTB itself. Testing does not guarantee
compatibility across all plugin versions or Steam client builds.

### Menus

| Steam menu                                                                       | Quick Access / Decky                                                          |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| ![Frosted Steam menu with optional Bazzite branding](docs/media/steam-menu.webp) | ![Frosted Quick Access menu with Decky plugins](docs/media/quick-access.webp) |
| **Power menu**                                                                   | **Theme settings**                                                            |
| ![Frosted native Power menu](docs/media/power-menu.webp)                         | ![Frosted Fluorite settings in Decky](docs/media/plugin-settings.webp)        |

### Library

![Steam's native Library grid with Frosted Fluorite styling](docs/media/library.webp)

### Accent colors

Bazzite violet is the default. Four alternate presets are shown below;
Teal and a custom six-digit hex color are also available.

| Ice blue                                            | Emerald                                           |
| --------------------------------------------------- | ------------------------------------------------- |
| ![Ice blue accent](docs/media/accent-ice-blue.webp) | ![Emerald accent](docs/media/accent-emerald.webp) |
| **Rose**                                            | **Amber**                                         |
| ![Rose accent](docs/media/accent-rose.webp)         | ![Amber accent](docs/media/accent-amber.webp)     |

All screenshots and the showcase video are real Gaming Mode captures supplied
by the maintainer for 0.5.19. Game artwork, badges, playtime estimates and
other content may come from Steam or other installed plugins. The original
walkthrough is also available as a downloadable MP4 above.

## Installation

**Requirements:** Steam Gaming Mode and [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader).

Frosted Fluorite is designed with Bazzite in mind. It is a standalone Decky
plugin and does not require CSS Loader, another theme plugin or root
permissions. Compatibility with other Gaming Mode systems is welcome but
not guaranteed.

### Install with DeckyHub (recommended)

Frosted Fluorite is now available in [DeckyHub](https://deckyhub.com/) under
**Customization**.

1. Open DeckyHub in Gaming Mode.
2. In the **Discover** tab, search for **Frosted Fluorite**.
3. Select **Install** and confirm the Decky installation prompt.
4. Open **Frosted Fluorite** in Decky. The curated theme is enabled by default.

DeckyHub can also notify you of new releases and install updates directly.

### Manual installation

1. Download the packaged `frosted-fluorite-0.5.20.zip` from the project's
   [Releases](https://github.com/andy10115/frosted-fluorite/releases/latest) page.
   Do not use GitHub's automatically generated source-code ZIP.
2. Open Decky settings in Gaming Mode and enable Developer Mode.
3. In Decky's developer settings, use the ZIP installation option and select
   the downloaded plugin archive.
4. Open **Frosted Fluorite** in Decky.

### Updating and uninstalling

Releases from 0.5.20 onward include the repository identity required for
DeckyHub's verified updates. If an existing copy from 0.5.19 or earlier
cannot be identified by DeckyHub, install the newer release ZIP manually once.

You can update through DeckyHub or install a newer release ZIP; the plugin is
designed to retain saved preferences. To restore Steam's own styling, turn off
**Enable theme** or uninstall Frosted Fluorite using Decky.

Disable overlapping appearance plugins or CSS Loader themes that style the
same surfaces if you encounter visual conflicts.

DeckyHub is an independent community registry, distinct from the official
Decky Store. Frosted Fluorite is currently distributed through DeckyHub and
GitHub releases.

> The screenshots, video and development documentation live in this source
> repository. They are intentionally excluded from the installation ZIP.

## Customization

All user-facing controls are available in the Frosted Fluorite Decky panel.
Changes are saved locally.

| Settings page                  | Available controls                                                                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Home and carousel**          | Native Big Art styling, Home feed (Down to open / Hidden), cover spacing, reflection, focus shine and Bazzite wordmark                                                         |
| **Glass and colors**           | Accent preset or custom hex, color tint, panel opacity, frost strength, corner radius, cover zoom, transition duration and reduced effects                                     |
| **Game pages and launch**      | Frosted game details, clean artwork-first layout, independent hero and cinematic launch logo visibility and size, frosted launch, controller illustration and cinematic layout |
| **Notifications**              | Frosted notifications, position, size, opacity and notification preview                                                                                                        |
| **Advanced and compatibility** | Section-specific styling switches, temporary performance diagnostic modes, compatibility refresh and report export                                                             |

Theme styling uses Steam's native recent-games carousel rather than a custom
launcher or replacement Home. The optional Bazzite wordmark is intended for
Home, individual game pages and the expanded Steam menu; it can be disabled
entirely.

### Curated defaults

| Appearance                    | Default                    |
| ----------------------------- | -------------------------- |
| Accent                        | Bazzite violet (`#a18bff`) |
| Color tint                    | 65%                        |
| Panel opacity                 | 90%                        |
| Frost strength                | 16 px                      |
| Corner radius                 | 22 px                      |
| Cover spacing                 | 4 px                       |
| Cover zoom                    | 104%                       |
| Transition duration           | 180 ms                     |
| Notification position         | Top center                 |
| Notification size and opacity | 100% size, 85% opacity     |

The Home feed defaults to **Down to open**. Reflection, focus shine, branding,
clean game details and frosted notifications are enabled. Frosted and
cinematic launch are enabled by default, with the controller illustration
hidden. Both game logos default to visible at 100% of the responsive size;
adjust each from 60% to 150% or hide it independently. Logo sizing preserves
the original artwork aspect ratio. Cinematic launch requires **Frosted launch
screen** to be enabled. Existing saved launch choices are retained.

Choose **Reset to defaults** and confirm to restore the curated appearance.
**Reduced effects** disables the theme's blur and visual animations; it does
not disable Steam's own animations. The section toggles in Advanced and
compatibility control specific styling, while the shared base palette remains
active until the master theme switch is turned off.

Notification positioning and scaling apply to compatible toast hosts rather
than moving Steam windows or changing notification timing. Choose **Steam
default** to retain Steam's own positioning and size.

## Compatibility and feedback

This is an independent community plugin, not an official Bazzite or Valve
product. Layouts are designed for 16:9 and 16:10 displays, and broader
device and Steam client testing is welcome.

Steam UI updates can change the underlying class names and window structure.
Frosted Fluorite uses runtime class discovery, semantic and legacy fallbacks,
and an exact-build fallback map for Steam changelist `11347972`. That map is
only used on the matching build; coverage can vary on other clients.

The normal renderer uses native overlay backdrops for frost and indexed class
selectors for recognized Steam roles. The selector optimization introduced in
0.5.9 addressed progressive navigation slowdown in the maintainer's extended
hardware testing. See the [performance investigation](docs/selector-performance-059.md)
for details, limitations and reproducible synthetic measurements.

If you encounter a problem, please include:

- Device, OS, resolution/aspect ratio, Steam client branch/build and Decky version.
- The affected screen, relevant settings, steps to reproduce and a screenshot
  or recording if possible.
- Whether it persists with overlapping appearance plugins disabled.
- If useful, a compatibility report: **Advanced and compatibility → Save
  compatibility report**. Reports are saved locally as separate timestamped
  snapshots; the on-screen result shows the file path. Review it before sharing.

Temporary diagnostic modes are for troubleshooting and do not persist to
saved preferences. **Normal (native frost)** is the intended everyday mode.

See the [release testing checklist](docs/TESTING.md),
[client compatibility notes](docs/client-compatibility.md) and
[changelog](CHANGELOG.md).

## Development

The build workflow uses Node.js 24 and Python 3.12. From the repository root:

```bash
npm ci
npm run check
python3 -m unittest discover -s tests -p 'backend_test.py'
python3 scripts/package.py
```

The installer ZIP and SHA-256 checksum are written to `release/`. They exclude
the showcase media and development dependencies. GitHub Actions builds and tests
pushes to `main`, pull requests, and version tags; pushing a `v*` tag or
explicitly marking a version-bump commit on `main` with `[release]` publishes
the installer and checksum as a release after successful checks.

See [release instructions](docs/RELEASING.md) for publication and
[the changelog](CHANGELOG.md) for the history of layout, visual and performance
changes.

## License and credits

Frosted Fluorite's source code is [MIT licensed](LICENSE).

Inspired by [Bazzite](https://bazzite.gg/) and built for
[Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader).

Thanks also to the TrailerHero and HLTB for Deck authors and contributors
for their work on complementary Gaming Mode experiences.

Optional Bazzite branding is credited in [assets/NOTICE.md](assets/NOTICE.md).
Steam UI, game artwork and third-party content in the showcase belong to their
respective owners and are not covered by the project's MIT license.
See [showcase media credits](docs/media/NOTICE.md).
