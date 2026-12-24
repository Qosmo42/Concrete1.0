> Historical notes from earlier alphas. Alpha 6 uses native Home and no route hooks. See README.md and TESTING.md for current behavior.

# Client compatibility investigation

## Verified target

| Item                      | Version                                |
| ------------------------- | -------------------------------------- |
| Steam stable client       | Changelist 11347972, December 16, 2026 |
| Decky Loader              | 4.0.0 stable (confirmed by tester)     |
| Decky UI build dependency | 5.0.4                                  |
| Frosted Fluorite          | 0.1.0-alpha.3                          |

The tester reported both PS5 Dashboard and Xbox Dashboard working on that
same client. The original Frosted Fluorite diagnostic contained one styled
document, 32 roles with mapping values, zero matches for Home/header/launch
roles and a registered Home route hook. It did not establish that the hook
had ever run. The backend log only established backend startup.

## What the source review established

The two working dashboard plugins share an architecture. This is not just a
CSS Loader theme under a different name.

| Project and inspected revision                                                                                                        | Relevant mechanisms                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [PS5 Dashboard 1.10.0](https://github.com/kromossomom-debug/decky-ps5-dashboard/tree/44e3979c65f0f50f8e7b347e277496f7ba46c8ce)        | `src/injector.ts` discovers SP and menu popup documents via the navigation manager; CSS is reapplied as windows appear. `src/palette.ts` edits native stylesheet colors independently of selector names. `src/index.tsx` conditionally replaces Home through Decky's router. |
| [Xbox Dashboard 0.0.9-alpha](https://github.com/kromossomom-debug/decky-xbox-dashboard/tree/8ca9696ac691c56e0b3b5581513cd035b1b82d62) | Same developer and independent dashboard presentation, with the same native palette and multi-window strategy.                                                                                                                                                               |
| [ThemeHub 1.10.10](https://github.com/Kaal31/benderthemes/tree/64273d8a1577eeee329f01eecc6a5456f5ad70e1)                              | Native Home patch plus a separate Decky route for recovery. Uses the mounted component's owner document and native navigation.                                                                                                                                               |
| [Game Glance 4.0.0-rc.6](https://github.com/michpalm/game-glance/tree/0150c20da0eaa90d8949ed884812fb7918ffb652)                       | Vite scope/variable lookup in `src/steam/lookup.ts`; wrapper-aware Home patching in `src/patches/homePage.tsx`; separate native page/menu/overlay adapters.                                                                                                                  |
| [Decky Loader 4.0.0](https://github.com/SteamDeckHomebrew/decky-loader/releases/tag/v4.0.0)                                           | [PR 1019](https://github.com/SteamDeckHomebrew/decky-loader/pull/1019) changes Steam module discovery. Router source processes native route children and custom routes.                                                                                                      |

Shattered Home was also reviewed at
[revision 5cd6851](https://github.com/BigHalalChickenProductions/shattered-home/tree/5cd685171a4d541852e98dad1764c04e072235c0).
It derives from Game Glance, so its behavior is not independent evidence of
another implementation strategy. CSS Loader's class translation infrastructure
cannot make an outdated individual theme's structural assumptions correct.

## December 22, 2026 compatibility update

Steam changelist 11362878 initially bypassed the exact-build selector map and
browser-view observer, despite retaining the same native selectors. The
[SteamTracking comparison](https://github.com/SteamTracking/SteamTracking/compare/2c67e52d882b5795aa2bd54b05a9cd7a99a1680f...45524c2117a09ec8073bfacfe829ff1e0bf41a63)
confirms both extractions have the identical `ClientExtracted/steamui/css` tree
SHA `01af3c17b6d66f2181c73a3d25a2cf0a76e54736`. The UI JavaScript diff changes
dependency content hashes and build timestamp constants; no selector or
component changes appear in the diff. Both changelists therefore share the
same exact-build fallback. Other builds remain unverified.

The automated compatibility regression exercises both changelists, rejects a
different changelist, and runs the compiled plugin fixture on 11362878. Live
Steam validation is still required.

## Artwork route transition

For the Home/game-details handoff, the December 22 extraction identifies the
main route container and native enter/exit phases in `ui.js` at lines 336463–336500.
The route CSS specifies 95% scale and zero opacity on exit, exposing the
palette-tinted background. The shared transition listener (also visible in
`dialogs.js`) releases exiting nodes after their property transitions finish or
cancel. Keep a small, real exit opacity delta rather than disabling that
transition. Limit the override to recognized Home/details navigation, using
the existing main-route observer and verified classes. The Home carousel's
own image animation and the per-screen artwork geometry are separate.

The pre-RC.2 recording shows the correct Home art briefly darkening at about
2.55 seconds. The verified native image class animates opacity 0 to 1
and scale 1.03 to 1; its exiting states fade and scale/translate the old
image. Override only those paint properties (not animation names or
completion events). Give the native primary details still image the same
viewport-sized canvas, clipping to its existing independent art height.
Carry the already-loaded Home source only on a matching app route; retain
the native source otherwise. At 1.40 seconds the dock was visible before
the native image and header were ready. The reserved header paints the
carried still as a temporary CSS-only fallback until the native image mounts. No new runtime watcher is required. Reflection
images, launch, logos, TrailerHero's media and native dock layout are
intentionally excluded. The exact image tokens are present in the verified
client CSS. The maintainer approved the RC.2 behavior on Steam. Other device and client configurations still require visual validation.

## Exact client source

The public [SteamTracking extraction](https://github.com/SteamTracking/SteamTracking/tree/2c67e52d882b5795aa2bd54b05a9cd7a99a1680f/ClientExtracted/steamui)
was inspected at commit `2c67e52d882b5795aa2bd54b05a9cd7a99a1680f`
(December 16, 2026, 23:19:28 UTC). Both `changelist.txt` and
`index.html` identify **11347972**, matching the tester's diagnostics.
The extracted JavaScript and CSS are not included in the plugin or release.

The client uses ES modules with some CSS class names in separate minified
variables rather than a semantic class object. The named exports in Decky UI
5.0.4's generated class data were from changelist 11255874. Some remain valid,
but an export being populated does not mean its classes match a rendered
element. In particular, assuming a surviving multi-property module is
insufficient for Home, header, launch and notifications.

The following native components were traced in the extracted `ui.js`.
Line numbers refer to the formatted public extraction at the pinned commit,
not to a live minified source file.

| Native surface       | Source evidence                                                                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Basic UI and header  | Basic UI root/content and header render; header ID and GamepadMode class are stable semantic anchors.                                                                                            |
| Home                 | Memo `M8r` (around line 335346); persistent Home state keys identify it; `kXr` recent carousel and `DXr` hero; the Home tab wrapper loads one active tab.                                        |
| Router               | Memo `Tyi` (around line 363090) declares Home's route with `M8r` as its native child.                                                                                                            |
| Game page and launch | Game page and the launch overlay `qH` (around line 248586); launch status has its own container. Keep native status, artwork and controls.                                                       |
| Library and search   | Library root in the library route (around line 336122); Search `b7r` (around line 336780).                                                                                                       |
| Settings             | `aua` route (around line 423541) leads to shared paged settings and gamepad dialog-background surfaces.                                                                                          |
| Native toasts        | `lzi`, `uzi`, `Izi`, `Lzi` (around lines 383835–384500). Toast host positions are expressed in native CSS; the Lzi browser view uses the same position classes. Do not move Steam's main window. |
| QAM and Steam menu   | Separate browser views named QuickAccess and MainMenu.                                                                                                                                           |
| Windows              | Window store distinguishes main Gaming Mode, game overlay, keyboard and controller configurator windows; actual mode property is MainInstanceUIMode.                                             |

The exact-build fallback contains only selector tokens, not Valve component
source or assets. All 37 were validated against the CSS in the extracted
client. To reproduce this check after obtaining the cited extraction:

```sh
python3 scripts/verify-client-map.py /path/to/ClientExtracted/steamui
```

This confirms the selectors are present in the matching client's stylesheet.
It is not a guarantee that every surface will be mounted in a particular
window or theme successfully in a real session.

## Architecture adopted

1. Discover the actual Gaming Mode documents from the window store,
   Decky's findSP, popup manager and navigation trees. Also register
   ownerDocument when a custom route or plugin panel mounts.
2. Apply a reversible, independently designed violet color mapping to native
   CSS declarations. Preserve status colors, transparency and native CSS
   priority. This can work even if every layout mapping becomes stale.
3. Add glass and surface-specific CSS using semantic anchors and fresh
   Decky class discovery, with the verified changelist's selector table.
   Exact-build fallbacks are never enabled for unknown builds.
4. Register the native Home route patch while enabled; preserve Decky's
   callable wrapper/memo contract. If the verified client never invokes
   the route patch, uniquely identify its Home memo by the two persistent
   state keys and attach a reversible native component hook instead.
   Do not inject another React root over the Steam Home DOM.
5. Provide an explicit standalone Decky route to distinguish router and
   library/render problems. Native Home retains palette/glass styling
   independently. The full custom carousel requires the custom Home route
   or memo to render.
6. Keep the game page, launch, system menus, library, downloads, keyboard,
   notifications and controller configuration native. Recolor all discovered
   Gaming Mode chrome, adding specific glass styles where roles are known.
   Avoid interfering with the native Store website, accessibility, controls,
   notification timers or game data.

This is original Frosted Fluorite implementation and visual design, not a
copy of either console dashboard.

## Verification and remaining limitations

Automated tests run the compiled entrypoint with separate simulated
SharedJSContext, SP and QAM documents, a stale class map, a non-firing
router hook, simulated current-client native Home memo, a working route
hook and standalone route. They verify color edits, Home card rendering,
native navigation, rollback, cleanup and settings/collection behavior.

**Not verified:** controller focus and input in real Gaming Mode, live
CSSOM/Steam API availability on the tester's machine, overlay refresh and
graphics performance, 16:10 presentation, or all live native surfaces.
The user can test 16:9 only. A full session review is required before
marking the release stable. The earlier report cannot prove why the route
callback did not fire; the new diagnostics distinguish discovered documents,
palette edits, role matches and Home lifecycle events.

The optional native social feed is currently a tab group rather than
independently filterable content. The native fallback does not support
every custom carousel/collection choice. Standalone Home also cannot embed
the native tab group. These are explicit limitations, not silently
fabricated Steam information.
