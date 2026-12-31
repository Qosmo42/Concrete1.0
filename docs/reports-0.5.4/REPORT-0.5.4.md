# BINORYX 0.5.4 — merge and verification report

Merge of three isolated work copies (pyelftools / SMDA / angr layers)
into the live tree, which already carried the parallel round: DWARF
split hot/cold `DW_AT_ranges` + location lists (fixture 2 -> 3
functions), SMDA gap filling (fixture recall 0.065 -> 1.000 at
precision 1.000), and angr dead-assignment/liveness with grouped
declarations (/bin/ls 82,893 -> 57,776 lines). Duplicated work was
not re-applied; only each copy's new layer was planted, and every
number below was re-measured on the merged tree. No code was copied
from pyelftools (public domain, 0.33, commit e80ce374), SMDA
(BSD-2-Clause, 6.0.0, commit 0136d79c) or angr (BSD-2-Clause, commit
c8f7534); no Python runtime dependency was added, so plain
`pip install .` (Termux) is unaffected. Measured, not asserted; no
fixture-specific special-casing, no output-text post-processing, no
hang shipped, remaining failures named, and no 100% or
better-than-Ghidra/IDA claim.

## What was taken

- **pyelftools layer**: symbol versioning from PT_DYNAMIC
  (VERSYM/VERNEED/VERDEF, works section-header-less), PT_NOTE
  build-id/ABI/GNU properties, compressed DWARF (zlib
  SHF_COMPRESSED + legacy .zdebug_*, own bounded inflate, Adler-32
  verified), STT_GNU_IFUNC -> Function + visibility,
  DT_RUNPATH/RPATH/FLAGS/BIND_NOW. Its older discovery/codegen files
  were not taken. Left: zstd DWARF (named unsupported, pyelftools
  parity), DWARF line program/callframe/aranges/split DWARF,
  SHT_SYMTAB_SHNDX, ELF32 versioning — no measured corpus failure
  attributable to them.
- **SMDA layer**: noreturn-call block termination (exit/abort/
  __assert_fail/... via PLT GOT, x86-64 + AArch64 veneer), candidate
  confidence scoring, x86-64 jump-table recovery inside the walk
  (49,840 targets kuna, 95,032 rizin), tail-jump thunk
  classification (codegen does not consume it yet), and the
  cold-block gap refusal (inside an accepted extent or an
  intra-function jump target) plus confidence/substantial-body gate
  planted on the tree's stricter gap validation. Measured choice:
  tree gap alone on no-unwind python3.12 was recall 0.939 /
  precision 0.452; merged with the SMDA refusals and gate it is
  0.734 / 0.624, and F1 improved on all four no-unwind binaries
  (sqlite3 0.854 -> 0.945, openssl 0.877 -> 0.959, gcc13 0.753 ->
  0.833, python3.12 0.610 -> 0.675). Left: TF-IDF/BinWeight (no
  training corpus), ApiScout, Delphi/Go/Rust providers, .NET/DEX,
  AArch64 jump tables, LSDA landing-pad seeding.
- **angr layer**: full backward liveness on the flattened structured
  CFG including register/stack/phi cells, dead-copy, single-site
  coalescing, reaching-definition copy propagation, bare-call
  emission, planted over the tree's grouped declarations,
  redundant-assignment elimination and temp/fresh dead-owner
  closure. Known-bits peephole implemented only in the narrow proven
  form (full mask over an unsigned cast of exactly mask width);
  the general `& 0xffffffff` over 64-bit-typed variables is
  load-bearing truncation and stays (2,379 occurrences in ls).
  Left: VSA, typehoon, FLIRT, SAILR, canary removal, calling-
  convention recovery — reasons in docs/GITHUB_IDEAS.md.
- **Old-name deletion**: the deterministic rename script ran last on
  the merged tree (83 files modified, 1 deleted, `_native.cpp`
  regenerated with Cython 3.3.2). One bug it could not see was
  caught by the core differential and fixed: a hardcoded 4-character
  helper-prefix length in `is_intrinsic_helper`, which left SIMD
  helpers declared but undefined (20 core failures -> 0 after fix).

## Measured before/after (merged tree)

| Layer | Before | 0.5.4 merged |
|---|---|---|
| Versioned symbols ls / bash / libc | 0 / 0 / 0 | 117 / 236 / 3155 |
| libc function-kind symbols | 2882 | 2945 (+63 IFUNC) |
| Compressed DWARF fixture | 0 funcs / 0 vars | 2 / 6 (zlib and .zdebug_*) |
| Discovery no-unwind sqlite3 | 0.772 / 0.973 | 0.962 / 0.928 |
| Discovery no-unwind openssl | 0.835 / 0.978 | 0.983 / 0.936 |
| Discovery no-unwind gcc13_driver | 0.767 / 0.931 | 0.845 / 0.822 |
| Discovery no-unwind python3.12 | 0.662 / 0.733 | 0.734 / 0.624 |
| Discovery with .eh_frame (4 small + kuna/rizin) | recall 1.000 | recall 1.000, precision 0.977-0.9998 |
| /bin/ls output | 82,893 lines / 3,265,200 B | 44,840 lines / 2,246,884 B, copies 16,296 -> 7,461 |
| /bin/grep output | 133,413 lines | 73,837 lines |
| /bin/cat output | 15,150 lines (0.5.3) | 8,759 lines |

Discovery ground truth is .eh_frame FDE starts (excluding .plt) plus
defined dynsym functions, with the Thumb-bit correction on x86-64;
FDE starts are not semantic functions (cold splits count), which
favours tools seeding from FDEs. Honest comparison with SMDA 6.0.0
itself, same stripped binaries: with unwind data BINORYX leads on
recall (1.000 vs 0.881-1.000), precision (0.977-0.993 vs raw
0.144-0.842) and time (0.03-2.3 s vs 14-59 s) on every binary
measured; without unwind data SMDA still leads on recall on
sqlite3 (1.000 vs 0.962), openssl (0.989 vs 0.983) and gcc13
(0.881 vs 0.845) at far lower raw precision, and did not finish
python3.12 no-unwind in 600 s where this pass takes ~1 s. Neither
direction supports a general superiority claim.

## Verification (final tree, after rename)

- `cmake -S . -B <fresh dir>` with no variables, full build: OK.
- `binoryx --version` -> `binoryx 0.5.4` (pyproject, CMake, core
  header and Python package all 0.5.4).
- Native tests: 317 passed, 0 failed, 1 skipped.
- Core differential (fixtures 01-18, x86-64 execution + AArch64
  compile): 144 pass / 0 fail / 0 skip, 72 executed cases, 3,898
  assertions.
- /bin/ls and /bin/grep decompile + `gcc -fsyntax-only`: clean.
- Compressed-DWARF fixture decompiles with DWARF names, syntax
  clean; section-header-less ls reports the same 117 versioned
  symbols and build-id as ls.
- Old-name audit over the shipped tree (excluding third_party):
  only Python's standard-library module of that name in
  scripts/benchmark/benchmark.py and scripts/test/measure_rss.py
  (4 lines, cannot be renamed). No other occurrence.
- pip wheel with build isolation and clean-extract rebuild of the
  shipped package: see the release notes accompanying the package;
  both were run on the final tree before packaging.

## Named remaining gaps

zstd-compressed DWARF; DWARF line program/callframe/aranges/split
DWARF; SHT_SYMTAB_SHNDX; ELF32 symbol versioning; AArch64 jump
tables and LSDA seeding in discovery; thunk flag unconsumed by
codegen; python3.12 no-unwind precision 0.624 (pre-existing
call-target false positives); general `& 0xffffffff` truncation
masks; real-Termux `pip install .` still untested on device
(Python 3.14), as before.
