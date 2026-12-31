# BINORYX vs Ghidra — measured comparison

<!-- MEASURED-NUMBERS: BINORYX 0.8.0 vs Ghidra 12.2, measured 2026-12-19.
     Regenerate with scripts/benchmark/compare_ghidra.py at each release and
     replace every table; do not carry numbers forward unmeasured. -->

This is a head-to-head measurement, not a marketing claim. Both tools were
run, for real, on the same binaries, and only what the harness measured is
reported. **No general superiority over Ghidra (or IDA) is claimed** — the
tables below show where BINORYX measured stronger, where Ghidra measured
stronger, and where the two are simply built for different jobs.

<p align="center">
  <img src="assets/comparison.svg" alt="Function discovery vs .eh_frame FDE count and wall-clock time on stripped cat, ls and sqlite3" width="100%">
</p>

## Method

- **Tools:** BINORYX 0.8.0 (Release build from this tree) and Ghidra 12.2
  (`analyzeHeadless`, default auto-analysis, no tuning on either side;
  BINORYX ran with `-j 4`, otherwise default options).
- **Harness:** [`scripts/benchmark/compare_ghidra.py`](../scripts/benchmark/compare_ghidra.py).
  It runs BINORYX with `--json`, runs Ghidra headless with a post-script
  that decompiles every non-thunk, non-external function (10 s per-function
  cap) and dumps defined strings, then measures both outputs the same way.
  Reproduce with:

  ```bash
  python3 scripts/benchmark/compare_ghidra.py \
      --binoryx build/binoryx \
      --ghidra "$GHIDRA_INSTALL_DIR/support/analyzeHeadless" \
      examples/cython_x86_64.so /bin/cat /bin/ls /usr/bin/sqlite3
  ```

- **Binaries:** two small example modules (x86-64 and AArch64/Android), two
  Cython-compiled CPython modules (x86-64 and AArch64/Android), a stripped
  secret-recovery fixture, and three stripped system binaries of growing
  size (`/bin/cat`, `/bin/ls`, `/usr/bin/sqlite3`).
- **Counting rules, stated so the numbers can be audited:**
  - Ghidra's function total includes PLT thunks (both `.plt` and `.plt.sec`
    stubs); the table reports **non-thunk functions** for comparability and
    gives the thunk count separately in the raw data. BINORYX candidates
    exclude PLT stubs.
  - For the stripped system binaries, the `.eh_frame` FDE count
    (`readelf --debug-dump=frames`) is shown as an independent ground-truth
    reference for how many functions the binary actually contains.
  - "Complete" (BINORYX) means fully reconstructed with no unlifted
    instruction; "coverage" is BINORYX's lifted-instruction fraction.
    "Decompiled" (Ghidra) means the decompiler returned C for the function.
    These are not the same metric and are never averaged together.
  - Wall-clock is whole-process time on a shared 1.5-CPU cell, so absolute
    seconds are environment-specific; the ratios are the signal. Ghidra's
    time includes JVM startup and project creation, which dominates on the
    tiny examples — that is reported, not hidden.
  - `gcc -fsyntax-only` is applied to each tool's full output as one
    translation unit. BINORYX is designed to pass this; Ghidra pseudocode
    is **not** designed to compile standalone, so a failure there is a
    statement about purpose, not a defect in Ghidra.

## Results

### Function discovery and decompilation

| Binary | Size | FDE ref | BINORYX found | BINORYX complete (coverage) | Ghidra non-thunk found | Ghidra decompiled |
|---|---|---|---|---|---|---|
| `examples/arith_x86_64_O0.so` | 3,256 B | — | 3 | 3/3 (100%) | 3 | 3/3 |
| `examples/arith_aarch64_android_O1.so` | 3,528 B | — | 3 | 3/3 (100%) | 3 | 3/3 |
| `examples/secret_fixture.so` (stripped) | 14,088 B | — | 9 | 9/9 (100%) | 8 | 8/8 |
| `examples/cython_x86_64.so` | 203,192 B | — | 58 | **58/58 (100%)** | 59 | 59/59 |
| `examples/cython_aarch64_android.so` | 54,312 B | — | 63 | 44/63 (46.3%) | 64 | **64/64** |
| `/bin/cat` (stripped) | 39,384 B | 23 | **26** | 24/26 (99.0%) | 22 | 22/22 |
| `/bin/ls` (stripped) | 142,312 B | 188 | **191** | 174/191 (82.6%) | 98 | 98/98 |
| `/usr/bin/sqlite3` (stripped) | 327,872 B | 375 | **378** | 350/378 (70.5%) | 177 | 176/177 |

Reading this honestly:

- **Discovery on stripped binaries is BINORYX's measured strength.**
  BINORYX found FDE+3 functions on all three system binaries (the +3 are
  startup functions without FDEs), while Ghidra's default headless
  auto-analysis created roughly half the internal functions of `ls` and
  `sqlite3` as non-thunk functions (98/188 and 177/375 against the FDE
  reference). An analyst driving Ghidra interactively, or with tuned
  analyzer options, would create more; this measures out-of-the-box
  headless behaviour on both sides.
- **Per-function decompilation completeness is Ghidra's measured strength.**
  Of the functions Ghidra created, it decompiled essentially all of them
  (98/98, 176/177, 64/64), including the AArch64 Cython module where
  BINORYX completes only 44/63 at 46.3% instruction coverage. BINORYX's
  completeness drops as binaries grow (82.6% coverage on `ls`, 70.5% on
  `sqlite3`): it finds the functions, but does not yet lift every
  instruction in them.

### Time and output

| Binary | BINORYX time | Ghidra time | BINORYX output | Ghidra pseudocode | `gcc -fsyntax-only` BINORYX | `gcc -fsyntax-only` Ghidra |
|---|---|---|---|---|---|---|
| `arith_x86_64_O0.so` | 0.08 s | 94.3 s | 74 lines | 42 lines | ✅ | ✅ |
| `arith_aarch64_android_O1.so` | 0.20 s | 51.5 s | 38 lines | 35 lines | ✅ | ❌ `ulong` undeclared |
| `secret_fixture.so` | 0.12 s | 40.2 s | 209 lines | 89 lines | ✅ | ❌ |
| `cython_x86_64.so` | 2.09 s | 40.6 s | 13,542 lines, 402 `goto` | 4,563 lines | ✅ | ❌ `PyObject` unknown |
| `cython_aarch64_android.so` | 2.69 s | 35.8 s | 14,740 lines, 479 `goto` | 3,734 lines | ✅ | ❌ |
| `/bin/cat` | 7.52 s | 23.7 s | 9,958 lines, 366 `goto` | 1,941 lines | ✅ | ❌ |
| `/bin/ls` | 20.86 s | 35.7 s | 50,739 lines, 1,505 `goto` | 10,755 lines | ✅ | ❌ |
| `/usr/bin/sqlite3` | 40.0 s | 73.1 s | 94,308 lines, 2,507 `goto` | 14,927 lines | ✅ | ❌ |

- **Speed:** BINORYX finished ~2–3× faster on the system binaries and
  13–19× faster on the Cython modules in this run (absolute seconds vary
  with cell load; the 0.7.0 run measured larger ratios); on the tiny
  examples the ratio is dominated by Ghidra's JVM/project startup and is
  not meaningful beyond "no startup cost".
- **Recompilable output:** BINORYX output passed `gcc -fsyntax-only` as a
  standalone translation unit on **8/8** binaries; Ghidra pseudocode on
  1/8 — again, pseudocode is not intended to compile, and BINORYX output
  is. If your workflow needs C you can rebuild, diff or fuzz, that is the
  measured difference.
- **Readability/compactness is Ghidra's measured strength.** Its
  pseudocode is 3–6× shorter than BINORYX output on the larger binaries.
  BINORYX output carries explicit width casts, materialised temporaries,
  globals and stubs, and still contains substantial `goto` counts on
  `ls`/`sqlite3` — machine-faithful and compilable, but more verbose to
  read than Ghidra's typed pseudocode.

### Strings and secrets

Known-plaintext fixture: `examples/secret_fixture.so` (stripped) holds two
XOR-encrypted payloads with keys inside the binary plus one plain banner
string; neither plaintext appears in `strings` output.

| Planted string | BINORYX output | Ghidra pseudocode + defined strings |
|---|---|---|
| `attack at dawn from the northern ridge line` (single-byte XOR 0x5a) | ✅ recovered as `decrypted_2060`, key printed | ❌ not present |
| `the vault combination changes every friday night` (repeating 8-byte XOR) | ✅ recovered as `decrypted_2020`, key printed | ❌ not present |
| `secret-fixture v1 plain banner` (plain) | ✅ | ✅ |

The wider measured secret-recovery table (AES-ECB/CBC with key in binary
3/3, Cython strings 13/14, and the key-absent limits) is in
`tests/strings_bytes/README.md`, including an earlier Ghidra defined-strings
run on those fixtures (encrypted payloads 0/9, Cython pyx strings 0/12).

The cost side, also measured: on binaries with **no** planted secrets,
BINORYX emitted false `decrypted_*` claims — 3 unique claims on `/bin/ls`
and 11 on `/usr/bin/sqlite3`, all gibberish on inspection (e.g.
`decrypted_1adc0 = "da( Dajn7a7a7"`). The key-and-address evidence printed
beside each claim is there so a reader can reject these quickly, but they
are false positives and are counted here rather than hidden. Ghidra, by
contrast, defines far more strings overall (493 on `ls`, 1,543 on
`sqlite3`, including symbol and table strings) — breadth of string
definition is Ghidra's strength; encrypted-payload recovery is BINORYX's.

## Where each tool is stronger — summary

**BINORYX, measured:**

1. Function discovery on stripped ELF binaries (FDE+3 on cat/ls/sqlite3
   vs roughly half under Ghidra's default headless analysis).
2. Standalone recompilable C11 output (8/8 `gcc -fsyntax-only`).
3. XOR/AES secret recovery and Cython string recovery, with key evidence
   (2/2 planted payloads here; wider table in `tests/strings_bytes/`).
4. Speed and footprint: native engine, one command, Python API, runs in
   Termux on Android; no JVM, no project database.

**Ghidra, measured:**

1. Decompilation completeness per created function (essentially 100% here,
   including AArch64 Cython where BINORYX coverage is 46.3%).
2. Compact, typed, readable pseudocode (3–6× fewer lines on large inputs).
3. Breadth: dozens of processor languages, Mach-O and raw/firmware
   loading, interactive analysis, type archives and analyzers accumulated
   over decades. (Breadth is a documented fact about Ghidra, not something
   this harness measured; it is listed so the comparison is not mistaken
   for a claim that the tools cover the same ground.)
4. Defined-string breadth (493–1,543 strings on the system binaries).

**Not measured here, so not claimed either way:** interactive usability,
type-recovery quality beyond line counts, malware-family workflows, IDA
comparison (no licensed IDA in this environment), and any binary outside
the eight above. Earlier rounds measured the same pattern on obfuscated
Cython modules — Ghidra discovering/decompiling more functions, BINORYX
output recompiling and recovering XOR/AES payloads — recorded in
[CAPABILITY_REPORT.md](CAPABILITY_REPORT.md).

## Verdict

Use Ghidra when you need a general interactive reverse-engineering
environment, maximum architecture/format breadth, or the most readable
pseudocode. Use BINORYX when you need C that recompiles, secrets recovered
with evidence, Cython modules reconstructed, or a fast scriptable
decompiler that runs anywhere Python does — including a phone. They
compose well: BINORYX for the rebuildable reconstruction and the secrets,
Ghidra for the deep interactive session.
