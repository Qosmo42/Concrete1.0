# Performance follow-up — 0.5.2

## Evidence from the Ally X20

Two supplied 0.5.1 compatibility reports were identical throughout. The previous
filename was overwritten on save, so they cannot establish a trend over time.

- Steam build 11347972; four themed documents; 117 of 123 roles resolved.
- 308 enabled refreshes; last refresh 20.6 ms, lifetime mean 26.82 ms, maximum 512.2 ms.
- 19,639 outstanding native palette edit records across 60 edited stylesheets;
  20 detached sheets released since startup.
- These counts reflect tracked CSSOM edits, not measured RAM or GPU consumption.
  The detached-sheet counter confirms that the 0.5.1 cleanup is exercising its
  intended path, but a single snapshot cannot establish or rule out a leak.
- At 120 Hz the nominal frame interval is 8.33 ms. Synchronous refresh work
  exceeding that interval is worth investigating; refresh-duration statistics
  are not frame-time measurements, and the worst refresh may include startup.
- Animation timing can affect perceived responsiveness. The suspected link to
  streaming has not been established.

## Comparison with PS5 Dashboard

Reviewed the upstream 1.10.0 implementation:

- [Injector](https://github.com/kromossomom-debug/decky-ps5-dashboard/blob/main/src/injector.ts):
  lightweight window/style keepalive, writes CSS only if changed.
- [Palette](https://github.com/kromossomom-debug/decky-ps5-dashboard/blob/main/src/palette.ts):
  avoids rescanning sheets when the count has not changed. Frosted Fluorite
  instead checks identities and order, and keeps retrying unrecognized or
  inaccessible sheets so same-count replacements and delayed loads still work.
- [Class discovery](https://github.com/kromossomom-debug/decky-ps5-dashboard/blob/main/src/classes.ts)
  and [lifecycle](https://github.com/kromossomom-debug/decky-ps5-dashboard/blob/main/src/index.tsx):
  groups signature matching and separates class discovery from keepalive. The
  upstream discovery timer stops after its initial retry window. We retain our
  existing delayed discovery and live role mapping; reuse candidate groups
  within each resolution pass rather than sacrificing late-load compatibility.
- [Theme CSS](https://github.com/kromossomom-debug/decky-ps5-dashboard/blob/main/src/theme.ts):
  styles the native context menu family and limits some focus transitions.
  We adopt consistent native context-menu treatment without altering our
  existing animation controls or the other visual rules.

## Implemented and deliberately deferred

The release retains 0.5.1's detached stylesheet and document cleanup, avoids
redundant status-driven refreshes, skips palette traversal when the exact
recognized stylesheet sequence has not changed, and limits pure color-token
conversion caches to 1024 entries each. Relevant Power menu mutations still
trigger localization checks. Class resolution still reads live module values.

The game Select/Options menu now has one frosted surface per real native
panel, including submenus. Focus fill and glass material match Power; native
disabled styling, scroll containers and submenu placement are preserved.

No changes to defaults, refresh cadence, native CSSOM ownership rules,
global animation duration, blur strength, compositor behavior, plugin load
ordering, or Steam's native routing. More aggressive route-specific
observer or stylesheet restrictions, blur reductions, and shorter class
discovery lifetimes could change appearance or compatibility; they are
not included. Those require measurements before considering them.

## Collecting the next useful reports

Every manual save creates a new UTC-timestamped JSON file. The action reports
the actual path. Older reports are not overwritten or automatically removed.

1. After a fresh Steam session has settled, save a baseline from
   Advanced and compatibility.
2. Save after streaming, ideally before any obvious degradation.
3. Save again when navigation feels sluggish. Optionally disable the theme
   without restarting Steam and observe whether responsiveness returns;
   re-enable it afterward if desired.

Compare cumulative and recent refresh timing, per-stage timing, attached and
detached documents, outstanding palette edits, and released stylesheets.
The new recent window is bounded at 32 enabled refreshes. It is not a GPU
profiler, and the lifetime maxima can still include initialization. No new
polling or persistent background logging is added.

## Verification

Synthetic class-resolution benchmark: 2,246 modules, 150 passes per run;
median 1,243 ms previously versus 487 ms now, with identical role mapping.
This is a local microbenchmark, not a measured handheld performance gain.
Generated CSS is byte-identical outside the new context-menu rules across
56 combinations of palettes, reduced effects, feed and menu toggles.

Local Chromium fixtures using the extracted Steam CSS passed 126 computed-style
and geometry checks across seven palettes, two effects modes, three menu
variants, and three display sizes (1280×720, 1280×800, 1920×1080). Production
build, type checks, 49 frontend regression tests and four backend tests passed.
No live Ally X20 or Steam session was available to reproduce the
streaming-related slowdown.
