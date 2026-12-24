# 0.5.0 code review and performance notes

The first public release promotes the approved design and exact maintainer
preset. The only appearance changes relative to the earlier default
configuration are tint (34%), corner radius (16 px), and notifications
(top-center). Existing current-schema saved preferences remain intact.
Reset to defaults applies the exact preset, while retaining any existing
user-created collections as before.

## Review scope

Reviewed the plugin entry point, settings and preferences, native role
discovery, window and route lifecycle, CSS generation, native palette
recoloring, Home/detail and Power observers, Cloud status integration,
notification positioning, legacy library helper, Python persistence, build
and packaging. All native UI selectors and styling rules are retained.
The existing refresh cadence, compatibility fallback, blur and animations,
Steam action handlers, and controller navigation are unchanged.

### Changes

| Area               | Optimization                                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CSS generation     | Reuse the previously generated stylesheet when the complete settings, resolved roles and logo are unchanged. Continue live selector discovery on the existing refresh schedule. |
| Class discovery    | Reuse tokenization of identical class strings within a single resolution pass; never cache dynamic module property values across passes.                                        |
| Palette conversion | Reuse color conversions during a stylesheet scan, separately for backgrounds and other properties. Keep the original CSSOM edit/restore logic and priorities.                   |
| Detail layout      | Avoid footer layout reads when no detail root exists. Unobserve replaced or removed layout nodes; preserve the measurement formula and fallback timer.                          |
| Native markers     | Skip redundant root and toast attribute writes, and avoid looking up the localized Power title when no context menu exists.                                                     |

The unused legacy library helper remains in source for its existing tests;
the production bundle does not import it. No new runtime dependencies or
privileges were added. Reversible styling, the native Cloud action patch,
the existing polling intervals and compatibility detection were intentionally
left intact rather than aggressively rewritten for speculative savings.

## Local measurements

Compared the prior build to 0.5.0 using identical normalized settings and
selector inputs. All 56 CSS combinations (seven accents × normal/reduced
effects × visible/hidden feed × menus enabled/disabled) produced byte-identical
CSS. The resolved role map was identical on 270 synthetic class modules.
A CSSOM fixture of 1,200 rules produced the same 7,200 native color edits
and identical edited CSS.

Approximate median wall-clock times in the local Node/JSDOM environment:

| Fixture                                     | Previous | Optimized |
| ------------------------------------------- | -------: | --------: |
| 1,500 repeated CSS generation/cache calls   |   117 ms |     78 ms |
| 150 role resolutions, 270 synthetic modules |   448 ms |    320 ms |
| Initial native palette scan, 1,200 rules    |   111 ms |     85 ms |

These measurements isolate repeated work and are not live Steam Deck or
handheld FPS measurements. Real-world gains depend on the native Steam
client, current page, device and settings. Blur and animation costs are
unchanged intentionally.

## Release validation

- Typecheck, production build and formatting passed.
- 43 frontend and 3 backend tests passed.
- Exact approved JSON and current-schema preference retention tested.
- Compiled plugin fixture exercises the actual Reset to defaults interaction
  and its saved settings payload.
- 122 fallback selector tokens verified against Steam changelist 11347972.
- Chromium checked 84 Home/menu/Power combinations across seven palettes
  and four sizes and 336 modal combinations across palettes, normal/reduced
  effects and three sizes. These use the matching client CSS and simplified
  markup, not a live session.

The maintainer has live-tested the earlier visual design. The final 0.5.0
package still needs a device smoke test before public release. Steam's
private UI structure can change with client updates; no claim of
universal compatibility or absence of all future regressions is made.
