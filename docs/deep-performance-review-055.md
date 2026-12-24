# Performance investigation — 0.5.5 diagnostic candidate

**Local testing only: do not publish this candidate.** Default appearance and
preferences are unchanged from 0.5.4. The temporary diagnostic dropdown is
session-only; it exists to isolate the reported slowdown, not as a new design
feature.

## Evidence and history

The maintainer reports that the Ally X20 starts responsive, becomes sluggish
after use (occasionally after streaming), and improves when the theme is
disabled/re-enabled. Clean game details off made a substantial difference;
the 0.5.3 geometry/lifecycle rework improved game-detail loading. 0.5.4
targeted Home mutation handling, but disabling Home customization did not
eliminate the remaining slowdown. Sometimes the user sees a broader redraw
when returning from game details.

- Early alpha: native CSSOM recoloring and dynamic class discovery were
  introduced to survive Steam's move to opaque class names. Multi-document
  support and native Home were added as the maintainer refined the design.
  These decisions are the origin of the current global runtime architecture,
  not evidence that recoloring alone causes the degradation.
- 0.5.0–0.5.1: restore/ownership cleanup for obsolete stylesheet edits,
  detached views and native patches addressed known retention hazards.
- 0.5.2: color conversion caching, exact stylesheet topology guard, class
  resolver caching, and initial diagnostic timing. Active palette edit counts
  remain near 19,600–19,800, not steadily climbing across the observed samples.
- 0.5.3: removed the detail geometry feedback loop and polling; made the native
  Cloud action and layout route-local. Route exit now synchronously clears
  custom layout variables and unpatches the action row. This is intentional
  cleanup, but can coincide with native transition rendering.
- 0.5.4: narrowed the Home layout watcher. Disabling Home did not resolve the
  remaining issue, which shifts the investigation toward global runtime and
  compositing rather than the carousel watcher.

### 0.5.4 snapshot, 2026-12-18 21:55:39 UTC (16:55:39 EST)

| Measurement                                   | Value                  |
| --------------------------------------------- | ---------------------- |
| Session age                                   | 383.023 s              |
| Enabled refresh calls                         | 164                    |
| Last / mean / maximum refresh                 | 5.7 / 10.41 / 394.7 ms |
| Recent mean / worst refresh                   | 8.36 / 37.2 ms         |
| Palette synchronization calls                 | 651                    |
| Mean / worst palette sync                     | 0.68 / 132.4 ms        |
| Live themed documents                         | 4                      |
| Document attachments / detachments            | 4 / 0                  |
| Active palette edits                          | 19,628                 |
| Main document active / released edited sheets | 16 / 6                 |
| Detail geometry measurements / worst          | 35 / 73.3 ms           |

The Home-specific watcher was absent from this report. Detail work had
zero active roots and resize targets at capture. The reported palette count
measures current reversible declaration edits, not how often declarations
were written during a route transition.

The data establishes costly historical bursts and stylesheet churn, but
does not establish a monotonically growing leak. The old timing also
excluded asynchronous toast-observer callbacks, synchronous route teardown
outside the keepalive, deferred style calculation, painting and compositor
cost. The initial maximum can include startup work.

## Upstream comparison

Reviewed source and documentation, not copied upstream code:

- [Theme Loader](https://github.com/kromossomom-debug/decky-theme-loader):
  chiefly a store and installation manager. Its own page/route is not
  equivalent to applying persistent transformations across Steam's native UI.
  [Entry point](https://github.com/kromossomom-debug/decky-theme-loader/blob/main/src/index.tsx).
- [Switch 2 Dashboard](https://github.com/kromossomom-debug/decky-switch2-dashboard):
  route patch supplies a custom Home component; patching is tied to relevant
  settings and removal, keeping layout within its own React tree.
  [Entry point](https://github.com/kromossomom-debug/decky-switch2-dashboard/blob/main/src/index.tsx).
- [Xbox Dashboard](https://github.com/kromossomom-debug/decky-xbox-dashboard):
  custom Home and a relatively small native injection engine. It uses a
  roughly two-second keepalive, finds Steam windows and reuses injected style
  elements, checks stylesheet identity/known palettes and prunes stale work.
  It also recolors native CSSOM styles: native recoloring is not inherently
  unique to Frosted Fluorite.
  [Injector](https://github.com/kromossomom-debug/decky-xbox-dashboard/blob/main/src/injector.ts).
- [PS5 Dashboard](https://github.com/kromossomom-debug/decky-ps5-dashboard):
  the earlier 0.5.2 review documented bounded class discovery, simple
  injection and a per-sheet palette guard. It uses a custom dashboard.

Our requirement to retain Steam's native Home, navigation, game pages and
menus is important. Replacing them with another custom Home route would be
a regression, not the proposed performance fix.

## Architectural assessment and evidence gaps

1. **Global palette synchronization and style invalidation.** Native sheets
   have thousands of reversible color declarations across four documents.
   The per-sheet guard avoids rewriting stable, fully recognized sheets.
   When Steam attaches/replaces a sheet, however, our next compatibility
   refresh can apply a burst of CSSOM writes. This may produce a visible
   change or deferred browser rendering cost. Six sheets were released in
   the main document; the snapshot cannot locate that churn within navigation.
   The generated theme stylesheet is only written when its text differs or
   appended again when disconnected, so a visual redraw is not evidence
   that we are reinjecting the entire stylesheet on every route.
2. **Game-page exit.** Native history synchronously calls the clean-detail
   watcher. It removes custom geometry and releases the Cloud patch while
   Steam may retain the outgoing DOM. Clearing styles and unpatching are
   necessary; delaying teardown without understanding the native transition
   is not a safe release change.
3. **Compositing.** The normal theme styles header/footer, scrims, dialogs,
   panels and game-page surfaces. Even the existing Reduced effects mode
   can emit non-none backdrop-filter values with zero blur and unit
   saturation. Those values are not necessarily equivalent to removing the
   filter/compositing boundary. The X20's particular CEF/GPU behavior remains
   unmeasured. No compositor leak is established.
4. **Global observers and compatibility work.** Home-off leaves palette,
   role scanning, native view discovery, Power, toast and other native
   structural styles operating. The Power watcher previously rescanned on
   unrelated child-list changes. Toast observer callback timing was not
   included in historical phase counts. This candidate narrows Power
   detection to context-menu mutations and adds asynchronous toast timing.
5. **Potential future refinements, not implemented:** reduce ongoing class
   discovery to bootstrap/verified native lifecycle events; evaluate
   CSS-native detail layout with no React patch; narrow or consolidate
   overlapping glass layers; experiment with direct class selectors rather
   than broad attribute-token selectors. Each could alter compatibility or
   visual cascade and needs independent proof before release. Avoid a full
   palette redesign unless the isolated test implicates it.

## Diagnostic candidate

The new Advanced and compatibility diagnostic dropdown defaults to Normal.
It does not modify persisted settings. Switch to Normal before returning to
regular usage. For a clean comparison, select a mode with the theme disabled,
then enable the theme and reproduce the same navigation/streaming sequence.

| Mode                       | Isolated variable                                        | Temporary differences                                                                                |
| -------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Normal                     | None                                                     | Approved 0.5.4 theme appearance                                                                      |
| Skip native palette        | Native CSSOM recoloring                                  | Some native controls retain Steam's colors; structural theme remains                                 |
| Pause periodic refresh     | 2.5-second keepalive                                     | Late surfaces/class discovery may be delayed; direct settings and captured-view refreshes still work |
| Pause power/toast watchers | Power classification and toast positioning observers     | Power-specific marker and fallback toast repositioning may be absent                                 |
| Disable backdrop filters   | Theme-owned backdrop filters, including identity filters | Frosted blur is absent on themed surfaces; other structural styles and colors remain                 |

Only one mode is active at a time. Normal mode CSS source, settings,
game-detail layout, Home layout and approved theme assets remain unchanged.
New logging captures route categories (not app IDs), native CSS text writes
and reattachments, palette recoloring/restoration counts, document lifecycle,
and game-detail/Cloud entry/exit timing. The main document uses
PerformanceObserver long-animation-frame entries where supported, or longtask
on older CEF. Rendering elapsed and aggregate forced-layout timing are not
GPU profiling. No continuous requestAnimationFrame or new polling timer is
introduced. Separate bounded rings hold lifecycle events and slow frames,
up to 160 each, to avoid losing route evidence when many frames are slow.
All event timestamps are relative to the report's lifecycle.startedAt.
Palette-write and teardown timestamps are logged at completion; duration
describes their work. Slow-frame times reflect entry start.

## Recommended next test

1. Normal: reproduce after a fresh theme start; save compatibility when slow.
2. Skip native palette: start fresh and repeat the same sequence. Save again
   at the same approximate session age or once sluggish. This is the most
   discriminating test of the suspected broader restyling. If the issue
   persists unchanged, do not redesign the palette merely because it has
   many edits.
3. Only if needed: Disable backdrop filters, then Pause periodic refresh
   or Pause power/toast watchers to isolate rendering vs background work.
   If all are negative, collect an actual Steam CEF performance trace and
   consider controlled native UI comparison without other plugins/streaming.

## Verification and limits

- TypeScript, production Rollup build, 53 JavaScript tests and four backend
  tests pass. The bundle test exercises each temporary mode, restores
  Normal's exact CSS, verifies settings remain unchanged, and checks
  cleanup. The Power tests cover unrelated changes, localization,
  insertion, removal and heading replacement.
- The appearance-related stylesheet sources and approved settings are
  byte-identical to 0.5.4. The diagnostic no-backdrops mode intentionally
  differs, only when explicitly selected. The normal settings panel gains
  the temporary diagnostic controls.
- A local Chromium rendering benchmark could not execute: the Chromium
  launcher in the current workspace has no browser executable. Therefore
  no new browser-rendered or X20 performance validation is claimed. The
  extracted native client source and historical fixture evidence informed
  the code review, but cannot reproduce the handheld's real renderer.
- This is a controlled investigation candidate, not a proven resolution.
