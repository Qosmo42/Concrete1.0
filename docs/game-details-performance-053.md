# Clean game details performance review — 0.5.3

## Findings

The maintainer's Ally X20 felt substantially more responsive when Clean game
details was disabled. On the two controlled 0.5.2 reports at 20:54 UTC, the
ordinary keepalive completed in 6.6 ms while sluggish and 6.8 ms after
re-enabling the theme. Active documents remained at four and tracked palette
edits changed from 19,802 to 19,630. The native action-row patch changed from
one to zero. This points toward detail-specific work, not proof of a
particular memory leak or GPU fault.

The older demonstration video around 1:53.25–1:53.75 shows the action dock
changing position as the game page and other plugins' artwork/metadata load.
The old height calculation read the moving dock's viewport rectangle and
used the existing hero height as an input, writing a new hero height that
could itself cause another ResizeObserver notification. A 500 ms timer also
continued to request measurements away from the detail page. The native
action-row patch and broad observer remained active until the theme was
disabled. The injected Cloud status used a separate 600 ms timer and a
global preferences subscription.

## Reference implementations

- [Clean Gameview — shared.css](https://github.com/suchmememanyskill/Steam-Deck-Themes/blob/main/Clean%20Gameview/shared.css):
  CSS viewport sizing with footer and play-bar reservations, independent of
  measuring an animated screen position.
- [Clean Gameview — steamcloud.css](https://github.com/suchmememanyskill/Steam-Deck-Themes/blob/main/Clean%20Gameview/steamcloud.css):
  CSS positioning of the original native Cloud status, with a compact icon.
  We retain Frosted Fluorite's full status text and genuine native action
  rather than hiding the label or positioning a potentially overlapping icon.
- [Kitsune Midnight Glass — clean.css](https://github.com/K1tsune12/decky-kitsune-midnight-glass-theme/blob/main/gameview/clean.css):
  CSS viewport geometry accounting for fixed footer and optional in-flow
  third-party information bars. We measure actual independent control sizes
  instead of hard-coding another plugin's dimensions.

These are design references; no upstream theme assets or CSS source are copied.
The project keeps its own existing visual design and verified class mapping.

## Rework

The clean page uses CSS to establish the normal dock position on first layout,
with an estimated native control height. A route-local ResizeObserver updates
only the actual control sizes and preceding in-flow bars if necessary.
The viewport and footer variable determine the available height; untransformed
layout offsets determine the independent control block. The code never reads
the hero's current height, dock viewport rect or scroll position. Natural
scrolling, native focus and the information tabs remain. Native interpolation
of the clean hero height is suppressed to avoid a second movement; the launch
surface and other animations are not changed.

The main native router establishes whether a game page is active. If route
information is unavailable, verified detail structure is the fallback. Leaving
the route disconnects detail observers, clears their CSS properties, removes
the game-row React patch, and releases the injected control. Cloud status
still delegates to native actions; no periodic fiber traversal or global
settings subscription is needed by the injected button. The status effect
listens to native Cloud label/class changes and direct replacement of its
source. The actual action is resolved again when activated. On a native
status we cannot handle, the full original row stays visible and scrollable.

Report fields include active pages, resize targets, structure scans,
measurement calls, actual layout writes, worst measurement duration,
active Cloud roots, patched rows, Cloud scans/status callbacks and maximum
status callback duration. All counters are local and bounded. No new polling.

## Verification and limits

- 56 generated CSS combinations across seven accents, effect modes, clean
  detail settings and launch styling differ only in two clean-detail
  geometry declarations. Approved defaults match 0.5.2 byte for byte.
- Local Chromium with extracted native Steam CSS validated four display
  sizes (960×540, 1280×720, 1280×800 and 1920×1080), with integrated and
  fallback Cloud rows. The normal initial CSS and measured dock positions
  agreed within two CSS pixels; the settled controls are above the footer.
  Tests also simulated native transforms, scrolling, dock resizing,
  third-party in-flow rows and route teardown.
- React bundle tests use a real forwardRef and native warning handler.
  They cover patch removal with retained game-page DOM and remount on return,
  in addition to all existing native UI regressions.
- The actual Ally X20 is still needed to verify perceived responsiveness,
  Steam controller navigation, unusual scaling/third-party plugin combinations
  and stream/exit behavior. The rework addresses concrete unnecessary work
  but is not a proven fix for every source of accumulated sluggishness.
