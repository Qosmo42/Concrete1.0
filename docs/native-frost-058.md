# Native frost — 0.5.8 local validation candidate

This revision changes the rendering path, not the approved preference schema,
carousel, game-detail layout, colors, opacity, logo rules, focus animations,
notification position, menu sizes or button styling. No new timers, JS observers,
DOM nodes, image captures, shaders or layer-promotion hints were introduced.

## Comparison with working themes

- [Better Blur stylesheet](https://github.com/the-bukkit/Steam-Deck-Theme-Better-Blur/blob/main/theme/shared.css):
  adjusts the existing Steam background-glass and modal-overlay blur and dim.
  Its [manifest](https://github.com/the-bukkit/Steam-Deck-Theme-Better-Blur/blob/main/theme/theme.json)
  defaults to 4px.
- [MoreBlur stylesheet](https://github.com/xiazeyu/FooterBlur/blob/main/MoreBlur/shared.css):
  uses narrowly scoped header, footer and tab-header blur, and translucent
  color alone for the Steam and Quick Access menu panels. Its
  [manifest](https://github.com/xiazeyu/FooterBlur/blob/main/MoreBlur/theme.json)
  defaults to 5px.

These are implementation references, not evidence of performance on this
handheld or the December 2026 Steam client. Their historical class names are
not imported. The local Steam extraction for changelist 11347972 provides the
current native selectors; its copyrighted CSS and JS are not included here.

## Normal renderer

Keep the approved adjustable blur radius (16px default), violet tint, opacity
(90% default), gradients, border, radius and shadows. Remove extra
backdrop sampling from individual menu panels, the nested game-detail Play
surfaces, launch status, toasts, controller and keyboard. Use plain blur on
the native visible side-menu scrim and the recognized active modal's existing
background. Preserve narrow header and footer frost, and modify only the
library tab header's existing pseudo-element, not the tab row or wrapper.

Steam's context-menu manager can mount the native BasicUIContextMenu as a
sibling of a hidden FullModalOverlay, without an active ModalOverlayBackground.
In that verified standalone structure, the actual populated context root
is the single foreground fallback. Embedded context menus use the existing
modal background instead. A frontmost standalone context or active modal
supersedes the side-menu scrim's filter; the existing underlying tint is
retained. No new distinct overlay or filter on #Main is created. Inactive
context entries cannot suppress the next confirmation. Paged Steam Settings,
unrecognized modals and protected native transition surfaces retain their
original appearance. Zero blur/reduced effects uses the keyword none rather
than a zero-radius compositor effect.

Removing redundant saturation and local panel filters can slightly change the
color or fine detail visible through the unchanged translucent material. No
claim of pixel identity for the frost itself is made. A separate browser view
cannot sample the host document's art; the native host scrim supplies that
effect.

"Previous frost (0.5.7)" can be selected temporarily under Advanced and
compatibility → Diagnostic mode. Normal now means native frost. The prior
isolations are still available; the experiment that filters #Main is never
enabled in Normal. Diagnostic selection is not persisted.

## Reproduce desktop validation

With the exact external SteamTracking extraction documented in
[client-compatibility.md](client-compatibility.md), Chromium and Python
Playwright/Pillow installed, from the project root:

```sh
npm run check
python3 -m unittest discover -s tests -p backend_test.py
python3 scripts/verify-client-map.py /path/to/steamui
mkdir -p /tmp/ff-preview/{home,surfaces,modals}
node --import tsx scripts/alpha11-preview.ts /path/to/steamui /tmp/ff-preview/home
node --import tsx scripts/surface-fixtures.ts /path/to/steamui /tmp/ff-preview/surfaces
node --import tsx scripts/beta2-modal-preview.ts /path/to/steamui /tmp/ff-preview/modals
node --import tsx scripts/native-frost-variants.ts /tmp/ff-preview/variants.json
python3 scripts/check-native-frost.py /tmp/ff-preview --chromium /path/to/chromium
```

The browser comparison uses original synthetic artwork, not the user's
captures. It checks per-panel geometry, text color, fills/gradients, borders,
shadows, display/visibility and focus styling as well as the active and closed
backdrop values. The screenshots compare the actual same preset and settings
under both renderers, at 16:9 and 16:10. Desktop fixtures do not emulate
Steam CEF GPU resource lifetimes, Gamescope, streaming/suspend, hardware
decoding or controller input on an Ally X20. Only a device soak can establish
whether the progressive slowdown is resolved.

## Recorded validation

- TypeScript, production Rollup build, 61 Node tests, Prettier check and all 4
  Python backend tests passed.
- Exact changelist 11347972 selector verification: 123 tokens present.
- Chromium: 714 before/after fixture and transition checks across all seven
  presets, normal/reduced/zero blur, 1280×720 and 1280×800, plus 200 side-scrim
  open/close cycles with unchanged CSS and no filter left behind (914 checks).
- The synthetic Home, game detail, launch and library fixtures were within
  0.06 mean absolute RGB channel values (0–255 scale). Menu and modal artwork
  differences reflect the plain blur and moving embedded context frost to the
  native scrim, rather than changes to panel geometry, colors or controls.
  All compared panel material and geometry assertions passed.
