# Probe accuracy tracker

`probe_tracker.py` turns host beacon logs into a persistent attempt history and
a self-contained HTML report plus SVG progression graph. It counts only
attempts that reached **probe data** (P<num> metadata/result, `P756`/`P1410`
metadata, or `P756F`/`P1410F`). Plain `BOOT`/exploit attempts that never reached
a probe payload stay in raw history but are excluded from probe statistics.

## Outcomes

| Outcome | Meaning |
|---|---|
| **hit** | tail/FD probe completed with `verifyOk=1` and `rootFinal=1` / `CODEEXEC=1` |
| **tail_miss** | fd-table tail page was not reclaimed (`P756F ready=0`, `tail page missed`) |
| **fd_miss** | tail page found, but live fd-table target was missed (`hit=-1`, `tail hit but fd-table target missed`) |
| **other** | tail/FD-era failure outside hit/tail/fd (GC `EAGAIN`, stage stop, stopped after fd hit, etc.) |
| **legacy_ok** | early diagnostic micro-probe (P184–P672) completed with numeric `VERDICT` (getpid) or legacy result |
| **legacy_fail** | early diagnostic micro-probe returned a non-numeric failure `VERDICT` |
| **aborted** | probe data was seen, then the probe stopped before a result |

Tail/FD accuracy rates use **resolved tail/FD attempts**
(`hit + tail_miss + fd_miss + other`, P673+) as the denominator; aborted probes
remain in attempt totals and are shown separately. P184–P672 diagnostic
micro-probes use the older `VERDICT` model, are not scored as hit/tail/FD, and
are shown as their own legacy row/era.

### Aborted / interrupted probes

A probe can stop before producing a result because of an OOM, “Something went
wrong with the system software”, a browser crash, a console crash, User's Guide
close/reload or a host restart. Those attempts are **kept as aborted probe
attempts**, not dropped just because there is no final result. Host logs rarely
name the exact cause, so the tracker records evidence-based details:

- **guide_closed** — explicit `GUIDE_CLOSED`/`GUIDE_AWAY`/`GUIDE_HIDDEN` beacon
- **host_restart** — a `serving[...]` restart line occurred before the next attempt
- **page_reload** — probe data was seen, then `/document/en/ps5/` reloaded before
  a result (could be OOM, system-software error, browser/console crash or manual reopen)
- **interrupted** — probe stopped with no logged close/reload

Each aborted attempt also records `last_probe_event` (for example mid-POC round
or `P756E`) and the full report shows abort transition counts and top last
stages. The current historical snapshot has 59 aborted probe attempts (11 early
diagnostic + 48 tail/FD): 58 page reloads and 1 host restart.

## Files

- `probe_tracker.py` — parser, live sink, SVG/HTML renderer and CLI.
- `probe_history.jsonl` — append-only attempt history (seeded from both
  `galberik-userland/host.log` and Kraken `host.log`, then extended live by
  `host.py`; includes no-probe BOOT records for provenance, excluded at report time).
- `probe_tracker.html` — full standalone report (aborted breakdown, timeline,
  cumulative tail/FD hit-rate graph, per-revision table).
- `assets/probe-current-mobile.svg` — narrow, mobile-readable current-probe
  README summary and timeline.
- `assets/probe-progression.svg` — full historical progression record.
- `probe_stats.json` — compact machine-readable summary (generated on demand).

## While host.py is running

`host.py` calls the tracker for every `/beacon/*` POST and appends completed
attempts to `probe_history.jsonl`. Open:

- `https://<host-ip>/probe/tracker` — full self-contained HTML report with
  abort breakdown, timeline, cumulative hit-rate graph and per-revision table.
- `https://<host-ip>/probe/current.svg` — current probe revision summary and
  attempt timeline.
- `https://<host-ip>/probe/progression.svg` — full historical SVG record.
- `https://<host-ip>/probe/stats.json` — compact JSON summary.

No external packages or CDN are required. If `host.py` is launched without
`--ps5`, it auto-detects the PS5 IP from the first non-loopback request so HEN
load/status/ShellUI reset still have a target.

## Offline / after the fact

To include both the older development log and the current Kraken log (oldest
first):

```sh
python3 probe_tracker.py --import-log --replace \
    --log ../galberik-userland/host.log \
    --log host.log \
    --history probe_history.jsonl --report probe_tracker.html \
    --svg assets/probe-progression.svg --current-svg assets/probe-current-mobile.svg \
    --json probe_stats.json --compact-json
```

`--log` can be repeated in chronological order; each log gets stable attempt
IDs so re-importing does not duplicate records. P184–P672 diagnostic
micro-probes are collapsed into one "early diagnostic" revision row (all attempts
remain in timeline/total counts); P673+ probe versions and probe757 modifications
appear as individual revisions.

Omit `--replace` to append only new attempts from `host.log`. The importer
identifies attempts by their outcome/`P756`/`P1410` metadata, smart-close
style, and probe-file SHA-256, and never rewrites existing history records.

## Probe revisions and modifications

Every attempt records the probe family (`payload.probe757.js` /
`payload.probe1410.js`), the P756/P1410 metadata (`pages`, `splitFree`,
`lateSplit`, `drain*`, `maxTail`, `retryB`, etc.), whether smart appcache fd
detection was present, and the SHA-256 of the active probe file when served by
`host.py`.

The report segments attempts chronologically into `r1`, `r2`, … and appends a
new revision (and a dashed change marker + note) whenever:

- `P756`/`P1410` metadata changes,
- smart appcache fd detection appears/disappears, or
- the probe JS file SHA-256 changes even if its metadata stayed identical.

Old revision statistics are preserved; new attempts are appended to the new
revision. For historical attempts imported from `host.log`, the latest
revision of each family is matched to the current repo probe-file SHA-256 so
the next live attempt continues that row unless the probe file is edited
again.

## Current snapshot (2026-12-23)

2,899 logged BOOT attempts total, 1,394 without probe data excluded →
**1,505 probe attempts** (488 P184–P672 legacy diagnostic + 1,017 tail/FD):

- P184–P672 diagnostic: 475 legacy OK, 2 failed, 11 aborted
- Tail/FD resolved: 969 — 176 hits (18.2%), 610 tail misses (63.0%),
  166 FD misses (17.1%), 17 other failures (1.8%)
- Tail/FD aborted: 48 (59 aborted probe attempts total including early diagnostic)
- Current smart-close revision `r116`: 120 attempts, 115 resolved, 55 hits
  (47.8%), 45 tail misses (39.1%), 13 FD misses (11.3%), 2 other (1.7%), 5 aborted
