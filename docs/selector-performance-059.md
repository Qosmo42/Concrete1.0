# Selector cost — 0.5.9 performance fix

**Outcome:** The maintainer reported that 0.5.9 resolved the progressive slowdown and passed extended testing on real hardware. The measurements below describe the original local validation; the selector implementation is unchanged in 0.5.10.

The maintainer supplied a two-part patch following an independent investigation
of progressively sluggish navigation on the Ally X20 and RX 7900 XTX systems.
This change is independent of the previous native frost renderer work.

## Change and risk

The existing class registry emitted attribute token selectors, such as
`[class~="hash"]`, and retained lengthy legacy substring selectors, such as
`[class*="header_Header_"]`, even on the exact hashed-class client. The
supplied patch uses ordinary CSS class selectors for validated class tokens,
with CSS escaping for digit-prefixed tokens. The release additionally handles the
lone-hyphen identifier. These classes have the same selector specificity as the
token selectors being replaced. On verified changelist 11347972, resolved roles
no longer emit the legacy selectors. Unresolved roles, semantic selectors, and
fallbacks on unverified clients are retained.

The 0.5.8 style declarations, defaults, frost renderer, layout, native palette,
buttons, branding, animations, settings and lifecycle code are unchanged.
This is a narrow selector optimization, not another visual experiment.

With only the exact-build fallback registry and default preferences, and no
inline logo:

| Generated CSS                   | 0.5.8  | 0.5.9  |
| ------------------------------- | ------ | ------ |
| Bytes                           | 93,291 | 42,461 |
| Class-token attribute selectors | 1,013  | 19     |
| Class-substring selectors       | 569    | 19     |

The removed legacy prefixes were absent from the local extracted client
stylesheets. This is not a guarantee about third-party plugin-created DOM.

## Independent synthetic benchmark

Chromium, original generated CSS, deterministic synthetic tree (5,000 or
20,000 item elements plus one grouping element per 10 items), no native Steam
stylesheet or game artwork. Restyle toggles an inherited color rule and forces
style/layout; insert appends 6,000 items plus groups and forces style/layout.
Initial iterations are excluded and results are medians of the remaining
samples. This purposely measures selector/style work, not GPU rendering or
actual Steam controller latency.

| Test            | No theme |    0.5.8 | Indexed only, keep legacy fallbacks |    0.5.9 |
| --------------- | -------: | -------: | ----------------------------------: | -------: |
| 5k restyle      |  36.4 ms | 172.3 ms |                            125.8 ms |  39.2 ms |
| 5k + 6k insert  |  75.1 ms | 205.8 ms |                            159.8 ms |  55.8 ms |
| 20k restyle     | 113.6 ms | 817.8 ms |                            569.4 ms | 227.9 ms |
| 20k + 6k insert |  24.5 ms | 243.0 ms |                            262.6 ms |  69.6 ms |

Timings vary with machine load, rendering process and tree structure; in
particular, the cross-size insertion timings should not be interpreted as a
scaling law. In this fixture forced restyles are about 4.4× and 3.6× faster
than the previous stylesheet, respectively. The larger patched tree still
has noticeable overhead. This supports the selector-cost finding; it does
not establish that Steam's DOM grows during use or that the reported eventual
slowdown is fixed.

To reproduce, run from the source root with Python Playwright and local
Chromium installed:

```sh
node --import tsx scripts/selector-cost-variants.ts /tmp/ff-selectors.json
python3 scripts/selector-cost-benchmark.py /tmp/ff-selectors.json --chromium /path/to/chromium
```

The variants script reconstructs the exact 0.5.8 CSS for the verified registry;
we independently compared the generated strings byte-for-byte with the
archived 0.5.8 source.

## On-device validation

Run Normal mode with the same preferences. Save a fresh compatibility snapshot
after startup, then another immediately when navigation degrades, before
toggling the plugin. The report now contains per-window `domElements` and
`themeCssChars`, collected only on manual report generation — there are no
new polling timers, live collections retained, or observers. Compare main
window element counts, style length and existing frame timings across the
snapshots. This can help determine whether retained native DOM is contributing
to the progressive cost. If the issue still occurs, also obtain another
snapshot immediately after disable/re-enable to compare the same state.

Do not publish this as a confirmed fix until a device soak succeeds.

## Recorded regression results

- TypeScript, production Rollup build, Prettier, 63 Node tests and 4 Python
  backend tests passed.
- All 123 selector tokens were verified against the exact client extraction.
- Ran the same 914 Chromium surface, state-transition and repeated-open/close
  checks used in 0.5.8, this time comparing 0.5.8 Normal to 0.5.9 Normal. All
  passed. All 26 rendered default-violet before/after screenshot pairs were
  pixel-identical at 1280×720 and 1280×800. The remaining presets and
  blur modes passed the computed-style and geometry assertions.
- Approved settings, theme style generation, surface declarations, layout,
  and palette source files are byte-identical to 0.5.8. No actual device
  performance or visual verification is claimed.
