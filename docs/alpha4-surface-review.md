# Alpha 4 — surface review

## Target and diagnosis

The device report was that Alpha 3 substantially improved compatibility, but
the Steam menu remained unthemed, the buttons looked alike, and game details
and launch were not clean or convincingly frosted. No live screenshots were
available for this revision.

The source inspected was the same [SteamTracking client snapshot](https://github.com/SteamTracking/SteamTracking/tree/2c67e52d882b5795aa2bd54b05a9cd7a99a1680f/ClientExtracted/steamui)
for changelist 11347972 (December 16, 2026). The following fixes are based on its
actual render paths, rather than a new guessed list of legacy CSS prefixes.

| Surface                     | Source observation                                                                                                                                                    | Alpha 4                                                                                                                                                                                                                                                           |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Steam menu                  | The actual navigation panel uses `cTzdmBsj0u8-`; the embedded and browser-view paths share it. The browser view is not necessarily registered with the popup manager. | Style the panel, selected item, active indicator and focus separately. Observe the uniquely identified browser-view wrapper's `GetRenderElement` return document, without replacing its result.                                                                   |
| QAM and Steam menu backdrop | The native side-menu scrim uses an 8px backdrop blur and a 70% black dim layer.                                                                                       | Increase the host backdrop blur, decrease the dim layer to 28%, and use a translucent panel. A separate renderer cannot sample the host renderer's pixels; the host scrim supplies the blur.                                                                      |
| Buttons                     | Native dialog classes distinguish Primary, Secondary, Destructive and Disabled. Play has separate native state classes.                                               | Remove the blanket button background override. Violet primary, neutral secondary, red destructive, green Play, pale or outlined focus, muted disabled. Preserve native non-Play action states.                                                                    |
| Game details                | Header and overview are siblings; the native play section and information tab group sit within the overview.                                                          | Use a tall hero, overlap a single frosted dock, preserve play/action buttons, cloud and stats, and place the information tab group below the initial viewport. Layout activates only when the resolved sibling structure is present.                              |
| Launch                      | Native launch overlay is mounted conditionally as a sibling of the header and overview; its normal launch transition fades the artwork.                               | Maintain artwork, show native logo/status in the overlay, temporarily hide the underlying overview, and remove only the optional controller illustration/dividers with cinematic mode enabled. Keep native launch, shader-skip, notice and cancellation behavior. |

The default material is charcoal with a small accent contribution, 55% panel
opacity, 28px frost and a subtle specular top edge. Previous untouched
74%/22px values migrate; other preferences and collection data are preserved.
A user who intentionally selected the exact old defaults will also receive the
new defaults and can change them back in Appearance.

## Validation and remaining work

- Verify the exact-build token table with
  `python3 scripts/verify-client-map.py /path/to/extracted/steamui`.
- Run `npm run check` and `python3 -m unittest discover -s tests -p '*_test.py'`.
- The compiled fixture exercises a browser-view window absent from the popup
  manager, Home routing, native palette restoration, disabling and unload.
- Surface tests verify semantic states, scoped layout, and launch-only hiding.
- `node --import tsx scripts/surface-fixtures.ts /path/to/steamui /tmp/ff-fixtures`
  generates representative HTML fixtures using Steam CSS locally; open at
  1280×720 and 1280×800 to inspect. The fixtures are not captured Steam screens.
  The current build environment lacks a runnable Chromium executable, so
  rendered visual confirmation and device frame pacing are unverified.

Priority device checks: Steam menu and QAM in Home and while in game; normal
and focused buttons; installed/non-installed game pages, scrolling to the tabs,
launch and cancellation, shader-skip and notices, notification positioning.
The plugin is reversible and does not edit installed Steam UI files.
