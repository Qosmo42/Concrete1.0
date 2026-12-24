# Backdrop performance investigation — 0.5.6 (local test only)

The maintainer confirmed that the 0.5.5 Disable backdrop filters mode completely
eliminated the experienced sluggishness on the Ally X20. The compatibility
report saved at 23:29:57 UTC corroborates this observation: all 19,630 active
native palette edits remained; leaving game details still produced long frames,
but the three recorded exit-associated stalls were 426, 305 and 296 ms rather
than the previous normal-mode 989, 1171, 699 and 1398 ms. With the palette
disabled but backdrop filters retained, a return still produced a 970 ms
stall. These are different navigation sequences and session lengths, so the
numbers measure observed stalls, not a controlled benchmark or precise FPS.
The trace cannot establish the GPU-level cause of the slowdown or prove that
all remaining delays are the plugin's responsibility.

## Code finding

On the verified Steam build, `_85W1mzCisHc-` is the full-screen side-menu
scrim. Steam hides it with opacity zero and no pointer events when
`qvzarh029jY-` (visible) is absent. Its blur role is `halRySDxfH4-`.
The report sees two scrim/blur elements, including one currently visible
while capturing the report in QAM. Frosted Fluorite unconditionally applied
its configured blur plus saturation to both. This makes retained invisible
full-screen filter layers a credible suspect. It is not yet proven that
they are the sole source of cost; other persistent filter layers include
header, footer, tabs and detail action areas. Additional panels in separate
Steam BrowserViews cannot sample the parent document's artwork. The
parent's scrim is the correct place for that effect.

## Test modes

Under Advanced and compatibility, use only one temporary diagnostic mode.

1. **Skip blur on closed menus:** adds only a verified native visibility
   guard. Open scrims retain exactly the same configured blur, saturation,
   dim layer and all other styling. A closed scrim gets literal
   `backdrop-filter:none` (including the prefixed property). No new
   observers, timers or React patches. The existing native opacity
   animation remains; the blur can cease at the beginning of the close
   transition, so compare the close animation visually.
2. **Frost active overlays only:** retains the above guard and real
   background frost on open side menus and recognized context/dialog
   backdrops. Panel/card-level backdrop filters are now none. Keep all
   existing color, material gradients, opacity, radii, shadows and geometry;
   individual panels may look less blurred if they previously sampled
   their own art. The backdrop behind Steam/QAM/Power/confirmation menus
   remains genuinely frosted. This policy does not claim that only one
   native host scrim can ever be active simultaneously.
3. **Disable backdrop filters:** retains the earlier confirmed diagnostic
   fallback. It intentionally removes the theme's blur.
4. **Normal:** exact 0.5.5 full theme and baseline; no changed defaults.

Start with mode 1, from a freshly disabled then enabled theme, and reproduce
the same navigation. If smooth, check actual Steam/QAM/Power/menu opening and
closing. If it remains sluggish, test mode 2 instead. Do not publish before
the selected policy passes both the device responsiveness and visual tests.

## Verification

56 JS tests and 4 backend tests passed, including actual native scrim
selector matching for open/closed states, no change to any non-filter
declaration in the overlay-only policy, active modal/context host frost,
cache invalidation, temporary-mode selection and exact normal CSS restore.
TypeScript and production Rollup build pass. Compared 56 combinations of
old/new normal CSS and tokens: byte-identical. Approved default settings and
fixture are byte-identical. No new on-device rendering validation yet.
