# Changelog

All notable changes to BINORYX are documented here. Capability numbers are
measured, never estimated; each release report under `docs/reports-*/`
records the harness, the inputs and the failures still open by name.

## 1.0.0 — 2026-12-19

First public release, prepared for GitHub publication.

### 1.0.0 fix round — 2026-12-19

Fixes within 1.0.0 (version unchanged):

- **Wide-string recovery added.** UTF-16LE/BE strings, plus UTF-32 and
  XOR-encoded wide strings, are now recognised and emitted as readable
  text. Measured 2026-12-19 (`tests/strings_bytes/run_utf16_strings.py`): **16/16** on x86-64 O0/O2 and PE32+ (UTF-16LE/BE, UTF-32LE/BE, XOR UTF-16LE, `char16_t`/`char32_t`), from 0/2 before; negative controls clean on those legs; Windows-1256/Latin-1 not recovered (0/2, by design); statically linked aarch64 libc code still yields extra false wide claims.
- **Call graph output added.** `--call-graph text|dot|json` emits the
  recovered caller → callee relationships as a readable list, Graphviz DOT,
  or JSON. Measured (1.0.0 fix round, `tests/call_graph/run_call_graph.py`, all pass): on a known-graph fixture, all 12 required edges plus `printf` and the indirect `main→c` edge found at O0 and O2 (stripped O2 identical), recursion marked, parameter-indirect call listed unresolved with a named reason — no invented edge. On stripped `/bin/ls`: 191 functions, 303 nodes, 643 edges from 1,184 call sites (28 indirect: 4 resolved, 24 unresolved and named), 112 external, ~0.1 s.
- **Cython XOR payload recovery fixed.** A stored XOR-encrypted `bytes`
  literal in a compiled Cython module (measured 1/2, XOR payload missed, on
  the pristine 1.0.0 build) is recovered again. Measured 2026-12-19: **2/2** (XOR plaintext recovered with a 3-byte tail, 37 bytes emitted for the 34-byte payload).
- **README restructured.** The 1280×640 `docs/assets/banner.png` now heads
  the README (editable source: `docs/assets/banner.svg`), the slashed-B
  `docs/assets/logo.svg` sits beside the title as the project icon, and the
  sections run in order: what it does, structure recovery, string
  encodings, encrypted/obfuscated recovery with its stated limits, measured
  results, the measured Ghidra comparison, install, CLI, Python API,
  limitations, author and MIT licence. Measured tables keep their 0.8.0
  labels; no unmeasured superiority claim is made.

- **Arabic / UTF-8 string recovery fixed.** Non-ASCII text embedded in
  binaries (Arabic and other UTF-8 strings) is now recovered and emitted
  correctly in the reconstructed C instead of being mangled or dropped.
  (Measured before/after numbers for this fix are recorded in the 1.0.0
  release report.)
- **No prebuilt binaries.** The bundled prebuilt Capstone library was
  removed; every build path (pip and CMake, every platform including
  Termux/Android) now compiles Capstone 5.0.7 from the vendored
  `third_party/capstone/` sources.
- **MIT licence.** BINORYX is now released under the MIT License,
  © 2026 أحمد الحراني (Ahmed Al-Harrani). Vendored third-party components
  keep their own licences (Capstone: BSD-3-Clause + UIUC/NCSA; see
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
- **Author information** added across the README, package metadata,
  `AUTHORS` and `CITATION.cff`: أحمد الحراني (Ahmed Al-Harrani),
  GitHub [@Gisnsl](https://github.com/Gisnsl),
  Telegram [t.me/maho_s9](https://t.me/maho_s9).
- Version raised to 1.0.0 across `pyproject.toml`, `CMakeLists.txt`, the
  Python package and the CLI.

The capability tables in the README still carry the numbers **measured on
0.8.0** (the last full measurement round, 2026-12-19) and are labelled as
such; they are not re-labelled as 1.0.0 results.

## 0.8.0 — 2026-12-19

Gap-closure round (phi cycles, C++ virtual dispatch/RTTI, counted `for`
recovery, DWARF type wiring) plus publication readiness. Full measured
report: `docs/reports-0.8.0/REPORT-0.8.0.md`; head-to-head measurement
against Ghidra 12.2 in `docs/COMPARISON.md`.

Earlier rounds (0.5.x–0.7.0) are recorded in `docs/CAPABILITY_REPORT.md`
and the per-release reports under `docs/reports-*/`.
