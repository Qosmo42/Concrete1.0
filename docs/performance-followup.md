# 0.5.1 performance follow-up

## Findings

The available backend logs cover multiple plugin startups and unloads across development builds and subsequent startups. They do not include Steam renderer frame timings, GPU or CPU usage, memory measurements, or frontend exceptions. The loader's message about a missing `_unload` is not evidence of a leak: the Python backend has no running task, worker, subprocess, or resource requiring an asynchronous unload hook. Frontend cleanup is handled by the plugin's `onDismount`.

The reported symptom is initially responsive Gaming Mode followed by degraded responsiveness on the Ally X20. The logs cannot establish the cause or show whether the theme is responsible.

## Conservative fixes

- Native palette undo records previously retained CSS declarations from stylesheets that Steam had replaced. Track edits by attached sheet. Restore still-owned values and release records when a sheet leaves the document; if the same sheet reappears, apply the same palette again. Color conversion and the original concurrent-change protections are unchanged.
- Remove obsolete documents from the native browser-view and explicit render-target registries. A navigated-away document is no longer the window's current document. Valid live, including hidden, native windows retain the same styling.
- Disconnect class observers for retired Home roots. Preserve native Big Art state and keep the same synchronous validation and class reapplication.
- Reuse resolved selectors per layout watcher and one detached class-matching element per synchronous Cloud traversal. Skip redundant status marker writes.
- Prevent duplicate engine intervals and subscriptions, make document teardown independent of failures in individual native resources, and release references on dismount.

This is a lifecycle and repeated-work pass rather than a redesign or a claim that the X20's symptom has been solved. The palette rules, generated CSS, fallback selectors, settings defaults, layout calculations, native actions, and refresh intervals remain unchanged. There are no new dependencies or permissions.

## Best-practice review and deferred changes

The plugin already uses the native Steam interface, scoped selectors, one managed stylesheet per window, reversible native palette edits, requestAnimationFrame-coalesced detail measurements, and cleanup paths for timers, observers, event listeners and patches. Persisted preferences are debounced and written atomically. Private Steam/Decky interfaces are inherently version-sensitive, so exact-build compatibility gates and conservative fallback behavior remain important.

Some practices deserve further investigation, but are deliberately not changed in this release:

- Broad subtree mutation observers can repeatedly query the UI during native rendering. More aggressive mutation filtering or route-gated observers could save work, but might miss delayed native mounts, transitions or a retained page reused by Steam.
- Game detail geometry reads and writes can create forced layouts. Batching or changing the measurement formula or fallback timing may alter the art height, scrolling, or dock placement.
- Large translucent backdrop blurs, reflections, and animated focus outlines can cost GPU compositor time. Altering these effects or applying blanket layer promotion would risk appearance and memory usage.
- Native CSSOM palette scanning and ActionRow patching use private client structure. Replacing these paths or eagerly removing ActionRow patches on route changes could disrupt native color coverage, Steam Cloud controls and controller focus.

References: [MutationObserver.disconnect (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver/disconnect), [Avoid large, complex layouts and layout thrashing (web.dev)](https://web.dev/articles/avoid-large-complex-layouts-and-layout-thrashing).

## Reproduce and diagnose on hardware

1. Install 0.5.1 over the previous package. Retain the same preferences, resolution, refresh rate and Steam/Decky versions. Disable overlapping appearance plugins during the comparison.
2. Soon after a fresh Gaming Mode session, use Frosted Fluorite → Advanced and compatibility → Save compatibility report. Copy or rename the generated `compatibility.json` so the next report cannot overwrite it.
3. Navigate Home, game pages, Steam menu/QAM and back as usual. When the slowdown manifests, save a second report **before** changing settings.
4. Toggle Enable theme off without restarting Steam. Test the same navigation. If responsiveness recovers, toggle it on and test again. If it does not, compare with a fresh session where the theme stays off. This isolates the theme more directly than comparing different devices or settings.
5. Share both reports, the device, resolution/refresh rate, affected screen and elapsed time. If available, share relevant Steam CEF/console logs and a comparison on another device.

The report now includes the count of enabled coarse refreshes and the last, maximum and mean synchronous refresh durations in milliseconds, alongside per-window live edited-sheet counts, current native color edit counts, released-sheet counts and the existing Cloud patch and window counts. This uses the existing refresh schedule and adds no logging loop. Report values are session-local; palette stats reset when the palette signature changes or is restored. It is not FPS monitoring: the timings exclude asynchronous mutation/animation callbacks and GPU paint/compositing, and the first refresh can be unusually expensive. The report contains no game names or account identifiers.

## Verification

Regression tests cover repeated stylesheet replacement, reattachment of the same sheet, restoration of native values, preservation of concurrent edits, repeated Home root mounts and class changes on detached roots, and the built plugin's response to replaced browser-view documents. The existing settings, native actions, disable/unload, layout and compatibility tests remain in place. A direct comparison against 0.5.0 yielded 56 byte-identical generated CSS combinations across all seven accents, reduced effects, feed and menus. In a synthetic 250-replacement stylesheet test, both versions produced identical active CSS; version 0.5.0 retained 502 undo records, whereas 0.5.1 retained two (one active native stylesheet). This is a bounded-resource test, not a measured memory or FPS improvement on the X20. Live X20 testing is still required.
