# Home performance follow-up — 0.5.4

## Observations

The recording starts at 16:30:39 local time (EST); the clock rolls over to
16:31 and 16:32 at the expected points. The three 0.5.3 reports align as
follows:

| Local snapshot time |   Recording time | Engine age | Animation |
| ------------------- | ---------------: | ---------: | --------: |
| 16:28:29            | Before recording |     70.4 s |     60 ms |
| 16:31:04            |           0:25.8 |    225.2 s |    180 ms |
| 16:31:55            |           1:16.5 |    276.0 s |    180 ms |

The carousel returns before native selection is restored, for example around
0:10–0:11.25 and 1:25.5–1:27. The temporary Current Game label, first item's
artwork and missing selection ring/title/options are consistent with the
native recent-games component's initial state before its item-focus callback.
These timings are based on visible frames, not controller input telemetry.
The recording shows the delay but cannot establish a progressive increase
within this session or identify what caused Steam's focus callback to wait.

All three snapshots have four active themed documents, no detached documents,
19,800 active native palette declarations, and zero active clean-detail pages,
resize targets or Cloud patches. Main-window stylesheet counts are stable
at 16; released stylesheet counts increase from 3 to 11 to 12, as expected
for a cumulative counter. Recent mean refresh durations are 11.97, 7.02
and 8.71 ms. The corresponding recent maxima are 186.3, 32.9 and 36.8 ms;
the cumulative maximum remains 498 ms. The report does not measure native
input handling, asynchronous focus restoration, CSS invalidation, layout,
compositing or GPU load. These snapshots do not prove memory accumulation.

## Targeted change

The Home watcher was performing full-document structure scans on any child's
insertion or removal and on any owned Home root class mutation. Restrict
child-list scans to actual native Home structure changes, including roots
inserted or removed as descendants of an ancestor. For class changes, only
revalidate when the Home role, required Big Art class or theme marker needs
repair. Keep discovery, validation, ownership and teardown behavior intact.
No timer, route delay or forced focus is introduced; the original native Big
Art class and theme marker still apply synchronously during relevant observer
callbacks. The stylesheet, geometry, animations, details and defaults are
unchanged.

Compatibility reports now include local Home watcher counters: active roots,
mutation batches, skipped batches, structure scans, class callbacks, class
repairs, maximum structure-scan time and maximum child-list callback time.
These are bounded scalar values, not event histories. They help distinguish
repetitive discovery from native rendering and focus costs; they reset when
the Home watcher is recreated, for example when the theme is toggled.
They do not measure controller latency.

## Verification and next device test

A new fixture drives 50 batches of unrelated DOM updates plus carousel art
and focus changes without triggering a structure scan. It also tests late
mounting, required Big Art repair, feed replacement and ancestor removal.
The previous replacement/teardown regression remains in place. Full built
plugin tests verify the new counters are included in saved diagnostics.

Test the same sequence on the Ally X20 without changing the animation
setting: a fresh session, repeated game-detail returns, and the same sequence
after streaming. Save reports before disabling anything. If sluggishness
persists, disable only Home styling temporarily and repeat; this isolates
the Home-specific logic and CSS from the theme's base palette and other
surfaces. Save a report before and after each change. If necessary, perform
a separate controlled Reduced effects comparison, not as a new default.
Actual device performance and unchanged native transitions still require
verification on the handheld.
