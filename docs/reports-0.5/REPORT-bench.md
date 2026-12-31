# BINORYX bench + research — final round (measured, same stripped binaries)

Owner: bench/research agent. Read-only on source trees; edits only in `~/workspace/binoryx-bench/`
(`scripts/bench.py` ghidra mkdir fix, `scripts/DumpFuncs.java` ext/thunk/body dump,
`scripts/rizin_variants.py` new). No Telegram, no packaging.

**Ground-truth caveat (applies to every recall/precision below):** GT = `.eh_frame` FDE start
addresses in exec sections excl. `.plt*` (+ defined dynsym STT_FUNC), or symtab STT_FUNC where
present (`scripts/ground_truth.py`). An FDE is not exactly a semantic function: hot/cold splits
and `.part.`/`.isra.` clones each get their own FDE, and leaf functions may have none. So
"recall 1.0" = "found every FDE start", not "found 100% of functions" in any absolute sense.
Tools that merge cold splits into the parent (Ghidra) are penalised by this GT; tools that seed
from FDEs (BINORYX) are favoured by it. Numbers are still comparable as *FDE-start recovery*.

## 1. Ghidra headless: fixed, measured

Prior failure was trivial, not a Ghidra limitation: `analyzeHeadless` requires the project
parent directory to already exist —
`ERROR Abort due to error: Directory not found: .../ghidra_proj_sqlite3` (every `logs/*.ghidra.out`).
Fix in `scripts/bench.py`: `os.makedirs(proj, exist_ok=True)` before invoking. Two further traps
hit this shift: (a) `java` must be on PATH (`source ~/workspace/tools/env.sh`; without it:
"The 'java' command could not be found"); (b) `/tmp` is a 512 MB tmpfs and filled up mid-run
(`java.io.IOException: No space left on device`, openssl first attempt) — set
`TMPDIR=~/workspace/binoryx-bench/tmp` and `_JAVA_OPTIONS=-Djava.io.tmpdir=.../tmp`.
REA CLI itself runs (`rea --help` → `rea@6.10.1`, exit 0, verified this shift); prior
`logs/rea_doctor.txt` failure was REA's ghidra-provider cleanup classification, not REA missing.

Measured (Ghidra 12.2, default auto-analysis, `-max-cpu 2`, DumpFuncs postScript):

| binary | GT (FDE) | Ghidra total | ext/thunk | real (non-thunk) | TP | recall | precision (real) | wall |
|---|---|---|---|---|---|---|---|---|
| sqlite3 (321 KB) | 372 | 646 | 240 EXTERNAL + 212 PLT-range | 194 in .text | 189 | 0.508 | 0.974 | 108.6 s |
| openssl (982 KB) | 534 | 3427 | 3129 thunk | 298 | 290 | 0.543 | 0.973 | 147 s |

Raw counts are meaningless without filtering: openssl's 3427 is 3129 PLT/import thunks
(libcrypto is external); sqlite3's 646 includes 240 EXTERNAL-block pseudo-functions.
After filtering, Ghidra default analysis is *precise but incomplete* on these stripped
binaries: it creates ~half the FDE starts. The missed FDEs are not just cold fragments —
on openssl, missed FDE functions (per BINORYX sizes) have median size 192 B / 59 insns vs
215 B / 63 insns for hit ones; 0 of 244 missed starts lie inside a Ghidra function body.
Interpretation: recursive descent from entry + Function Start Search patterns miss
uncalled/static and prologue-less optimised functions; Ghidra does not seed function
creation from every `.eh_frame` FDE by default (GCC Exception Handlers analyzer parses
eh_frame for handlers, it does not create a function per FDE).

## 2. Rizin: which command extracts all functions? (user's question, measured)

Rizin 0.9.1, `rizin -q -c '<cmd>; afl' <stripped>`, scored vs same GT (`results/rizin_variants.json`
was not written — run killed by service restart during rizin-binary target; full log in
`logs/rizin_variants.log`):

| cmd | sqlite3 count / recall / prec / wall | openssl count / recall / prec / wall |
|---|---|---|
| `aa` (sym.+entry flags) | 238 / 0.005 / 0.008 / 1.6 s | 1576 / 0.043 / 0.015 / 1.0 s |
| `aaa` (calls, refs, emulation, signatures) | 408 / 0.454 / 0.414 / 14.3 s | 1880 / 0.562 / 0.160 / 14.8 s |
| `aap` (analyze all preludes) | 968 / 0.903 / 0.347 / 1.9 s | 3888 / 0.935 / 0.128 / 3.6 s |
| `aaa; aap` | 708 / **0.997** / 0.524 / 9.9 s | 2261 / **0.983** / 0.232 / 13.4 s |
| `aaaa` (experimental) | 708 / **0.997** / 0.524 / 14.1 s | 2261 / **0.983** / 0.232 / 12.9 s |
| `aaf` | 262 / 0.054 / 0.076 / 0.6 s | 1674 / 0.204 / 0.065 / 14.8 s |
| `aaef` (ESIL) | 0 / 0 / — / 0.3 s | 0 / 0 / — / 2.0 s |

Answer: **`aaa` alone does NOT extract all functions from a large stripped binary** — it is
recursive-descent from entry/symbols/call targets, so uncalled and indirectly-reached
functions are missed (recall 0.45–0.56 here). The missing ingredient is **`aap`** (prelude/
prologue pattern scan over executable sections): alone it is fast and high-recall
(0.90–0.94) but low-precision (0.13–0.35, many false starts inside functions/data).
**`aaaa` (= `aaa` + experimental passes incl. prelude analysis; identical result to
`aaa; aap` here) is the command that recovers essentially all FDE starts: recall
0.997 sqlite3 / 0.983 openssl**, at precision 0.52 / 0.23 — i.e. it over-creates
(~2–4 candidate functions per real one; the extras are mostly interior/basic-block starts
that a boundary-validation pass must reject). There is no Rizin command that seeds from
`.eh_frame` FDEs directly (`aaef` is ESIL emulation, found 0) — Rizin reaches high recall
by pattern scan + recursive descent, not by exception-table seeding. On the 55 MB rizin
binary itself only `aa` completed this shift (1 function, recall 0 vs 24244 symtab GT —
expected: stripped, no sym. flags); `aaa`/`aaaa` on it were killed by a service restart
and are **not measured** — do not quote a number for it.

BINORYX on same binaries (prior shift, `results/*.json`, re-verified from files):
sqlite3 377 found, recall 1.000, precision 0.987; openssl 541, recall 1.000, precision 0.987.
That is FDE-seeding doing exactly what the GT measures; the honest claim is "BINORYX
recovers every FDE start with ~1.3% extras, Rizin `aaaa` recovers 98–99.7% with 48–77%
extras, Ghidra default recovers ~51–54% with ~2.7% extras" — on these two binaries, vs
this GT. No general "better than Ghidra/Rizin" claim follows (different function models).

## 3. Large-binary table

`*` = prior shift / discovery agent's measurement (read from their files, not re-run);
`†` = this shift. BINORYX discovery-only numbers for large binaries are from
`~/workspace/binoryx-work-discovery/scratch/before_large_default.json` (default caps).

| binary | stripped size | GT | BINORYX found / recall / prec / wall | notes |
|---|---|---|---|---|
| sqlite3 | 321 KB | 372 FDE | 377 / 1.000 / 0.987 / 55.7 s full decompile* (discovery 0.08 s) | Rizin aaaa 0.997†, Ghidra 0.508† |
| openssl | 982 KB | 534 FDE | 541 / 1.000 / 0.987 / 96.1 s* (discovery 0.16 s) | Rizin aaaa 0.983†, Ghidra 0.543† |
| python3.12 | 7.7 MB | 11417 FDE† (dynsym 1544) | **not measured** in bench | GT computed this shift only |
| kuna | 47 MB | 32336 symtab/FDE* | 2000 (cap!) / 0.062 / 0.999 / 7.0 s discovery* | hit `--max-functions` 2000 cap |
| rizin | 55 MB | 24255 symtab/FDE* | 364 / 0.015 / 0.995 / 3.0 s discovery* | 32154 candidates rejected "mid-instruction" — discovery bug/limit on this binary, other agent's area |
| node | 104 MB | 105294 symtab* | 2000 (cap!) / 0.019 / 1.000 / 15.8 s discovery* | hit 2000 cap; 102879 FDEs |

Takeaway: on ≤1 MB stripped binaries BINORYX discovery is effectively complete vs FDE GT;
on 47–104 MB binaries the current default cap (2000) and the rizin-binary rejection
behaviour are the binding constraints, not candidate generation (candidates 32k–171k found).

## 4. Decompile completeness diagnosis (existing build, prior outputs parsed this shift)

`coverage` = instructions in *complete* functions / total instructions. Complete-function
rate looks decent (sqlite3 304/377 = 81%, openssl 448/541 = 83%) but coverage is 0.50 / 0.37
because **incomplete functions are the huge ones** and a single unsupported instruction
poisons the whole function:

| reason (note) | sqlite3 funcs / insns | openssl funcs / insns | example |
|---|---|---|---|
| unsupported `notrack jmp` | 14 / 5687 | 62 / 43509 | openssl sub_49990, sub_78430 (2773 insns) |
| unsupported `rep stosq` (+`rep movsq`) | 15 / 6029 | 9 / 8535 | sqlite3 sub_9d70, sub_29c20 (2270); openssl sub_7e9f0 (4147) |
| jump target outside the function | 42 / 2863 | 18 / 1649 | sqlite3 sub_bd70; cython_aarch64 17/18 incomplete are this |
| work budget exceeded (values>20000) | 1 / 8299 | 1 / 5189 | sqlite3 sub_2da50; openssl sub_90990 |
| branch condition on unmodelled flags | 1 / 315 | 3 / 651 | sqlite3 sub_11ea0 |
| (cython_aarch64) stack ptr as data in `stp` | 1 func | — | sub_19694 |

Output C **is compilable**: `gcc -fsyntax-only -std=c11 -w` exit 0, no errors, sqlite3
5.8 MB C in 0.82 s, openssl 15 MB C in 2.02 s (prior shift logs, re-read this shift).
Incomplete functions are emitted in degraded form (30 / 80 marker lines matching
TODO/unsupported/not-reconstructed/asm patterns), not omitted — so "complete" is a
semantic-fidelity flag, not presence in output.

Wall-time profile: discovery is 0.08 s of 55.7 s (sqlite3) and 0.16 s of 96.1 s (openssl)
— **>99.8% of wall is per-function lift/structure/emit** at `-j2`, ≈1.0–1.2 ms per
instruction (46.6k insns/55.7 s; 94.2k/96.1 s), producing 124 / 156 bytes of C per
instruction. No per-phase timing exists in the JSON stats, so lift vs structuring vs
emission split is **not measured** — adding phase timers is itself a recommendation.

### Ranked fixes by functions/insns unlocked (estimates from clusters above)
1. **Model `notrack jmp *reg/mem`** as ordinary indirect jump (CET prefix is a no-op for
   semantics; target is a jump table / tail call). Unlocks 62 openssl + 14 sqlite3 funcs,
   43.5k + 5.7k insns → openssl coverage 0.37→~0.83, sqlite3 0.50→~0.62. Biggest single win.
2. **Model `rep stosq/movsq`** (and siblings) as memset/memcpy loop idiom or explicit loop.
   Unlocks 9 + 15 funcs, 8.5k + 6.0k insns → cumulative coverage ~0.92 / ~0.75.
3. **Graceful degradation**: one unsupported insn should mark that block, not the whole
   4000-insn function incomplete. Changes the metric honestly and stops poisoning;
   combined with 1–2 most remaining incompleteness is this artefact.
4. **Jump-target-outside**: treat as tail call when target is a known function start,
   else pull the target block in (cold split / shared epilogue). 42 + 18 + 17 (cython
   aarch64) funcs, mostly small — high function count, low insn count.
5. **Work budget**: raise/stream the 20000-value cap for the 1+1 giant functions
   (8.3k + 5.2k insns); or chunk structuring. 2 funcs but 14% of sqlite3 insns.
6. Unmodelled-flags branches (4 funcs total) and aarch64 `stp` stack-as-data (1) — tail.
7. Perf: phase timers; default `-j` to core count (output is job-count invariant per
   `--help`); profile the giant-function path (budget-exceeded functions likely burn
   disproportionate time before giving up — unmeasured, verify with timers).

## 5. Research: how others extract all functions (clean-room, algorithm-level only)

- **Rizin / radare2** (LGPL-3.0): layered passes — `aa` seeds from symbols/entry flags,
  `aaa` adds recursive descent over call/reference targets + ESIL emulation + signatures,
  `aap` linear-scans executable sections for architecture prelude byte patterns,
  `aaaa` = aaa + experimental passes (incl. preludes, noreturn/vtable heuristics).
  No eh_frame FDE seeding. Measured above: aaaa recall 0.98–1.00, precision 0.23–0.52.
- **Ghidra** (Apache-2.0): analyzer chain over a program database — Disassemble Entry
  Points (recursive descent), Function Start Search / After Code / After Data
  (prologue byte-patterns with wildcards, per-language), Subroutine References (call
  targets become functions), Shared Return Calls (tail-call/shared-epilogue handling),
  Decompiler Switch Analysis (jump tables), Non-Returning Functions (known + discovered),
  GCC Exception Handlers (parses .eh_frame/.gcc_except_table for handler ranges — does
  not create one function per FDE), Function ID (library signatures). Precise, but
  uncalled prologue-less functions are missed (measured recall ~0.51–0.54 vs FDE GT).
- **Binary Ninja** (proprietary): four phases over shrinking "unknown" regions —
  recursive descent from entries, call-target analysis (linear disassembly of unknown
  regions collecting call destinations, ranked by xref count), CFG analysis (linear
  sweep building blocks in unknown regions), tail-call analysis (blocks jumping outside
  current function boundary). Value-set analysis resolves indirect targets.
- **angr** (BSD-2-Clause): `CFGFast` recursive descent lifting blocks to VEX, seeds =
  symbols + entry + user starts, optional `elf_eh_frame` seeding from .eh_frame FDEs,
  indirect-jump resolvers (jump tables), tail-call detection, `force_complete_scan`
  linear sweep fallback. CFGEmulated trades speed for emulation accuracy.
- **BAP** (license: verify before any reuse): knowledge-base-driven recursive-descent
  disassembler; ByteWeight function-start identification (weighted byte-sequence model
  trained on compiler output); speculative/superset disassembly modes with backtracking
  retraction of invalid instruction chains.
- **RetDec** (MIT): LLVM-based; fileinfo preprocessing (symbols, DWARF/PDB, PE exception
  directory), Capstone decoding, statically-linked-code signature removal (YARA/FLIRT-like),
  then function/CFG reconstruction in LLVM passes. Limited maintenance since v5.0.
- **Snowman** (GPL-3.0 — do not copy): recursive-descent disassembly from entry/symbols,
  builds CFG + dataflow, structures to C++; function discovery is the weak point on
  stripped binaries (no prelude scan / FDE seeding comparable to above).
- **rz-ghidra / r2ghidra** (LGPL-3.0): not discovery tools — they embed Ghidra's C++
  decompiler (SLEIGH p-code) inside Rizin/radare2; function boundaries come entirely
  from the host's analysis (`aaa`/`aaaa`), decompilation is per-function (`pdg`),
  with tail-call fixups when a block jumps to a known function/import.
- Cross-cutting lessons for BINORYX: (i) FDE/.pdata seeding is the highest-precision
  recall source on ELF/PE and BINORYX already has it — the gap is caps/rejection on huge
  binaries, not seeding; (ii) every tool pairs recursive descent with a linear/prelude
  scan of *unclaimed* regions and a validation pass to reject interior false starts
  (Rizin aaaa's 0.23–0.52 precision shows the cost of weak validation; BINORYX's
  candidate-rejection stats are the right shape); (iii) noreturn + tail-call + jump-table
  handling decide boundary correctness more than prologue patterns do; (iv) pointer-table
  / vtable / .init_array scanning seeds indirectly-reached functions recursive descent
  cannot see.

Sources: rizin `aa?` help + measured runs; Ghidra 12.2 headless logs (analyzer list/timings);
Binary Ninja function-detection writeup (binary.ninja, 2017); angr CFGFast docs/source
summary; BAP Disasm.Driver docs (ocaml.org); RetDec README/blog (MIT); rz-ghidra/r2ghidra
READMEs (LGPL-3.0). No code copied from any of them.

## Artefacts
- This report: `~/workspace/binoryx-bench/REPORT-bench.md`
- `logs/rizin_variants.log`, `scripts/rizin_variants.py`
- `results/sqlite3.ghidra.funcs.txt`, `results/openssl.ghidra.funcs.txt` (new ext/thunk format),
  `logs/openssl.ghidra2.out`, `logs/ghidra_fix.log`
- Prior: `results/{sqlite3,openssl}.json`, `*.binoryx.json`, `logs/batch1.log`
