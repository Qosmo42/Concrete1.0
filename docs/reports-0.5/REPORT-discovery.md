# BINORYX discovery — large-binary round report

Commands: `python3 scratch/measure.py 0` (discover_dump, max_functions=0 =
new default/auto, deadline=0 = scaled default) on stripped copies in
`scratch/bins/`; truth = symtab of original when present, else FDE
(.eh_frame_hdr) set. Before numbers from `scratch/before_small.json` /
`before_large_default.json` (default cap 2000).

## Root causes

1. **Cap (kuna/node):** default `max_functions=2000` (and a 2M instruction
   budget, 60 s deadline) truncated discovery: kuna 2000/32330 FDE (6.2%),
   node 2000/102879 (1.9%).
2. **Span ownership (rizin):** `traverse()` set `fn.end = max visited
   address` and `containing()` rejected any candidate inside
   `[start,end)`. `_start` (0x4090c2, seed, no FDE) tail-jumps to
   `__libc_start_main` (0x10e980d, no FDE, no recognisable prologue), which
   was absorbed into the walk, inflating `_start`'s span to 0xce077d —
   nearly all of .text. Every .eh_frame seed inside was rejected
   "mid-instruction" (rej_mid=32154, accepted 364/23698 FDE).

## Fixes (all in discovery + defaults plumbing)

- Ownership = merged intervals of instructions actually decoded, not span.
  Seed evidence (FDE/symbol/entry/init-array) is never rejected for lying
  inside an earlier walk. Evidence tiers Seed > Call > Pointer > Prelude
  with interior-label rules; mere 16-byte alignment no longer splits an
  accepted function (strong boundary = ret/int3/nop padding; that alone
  removed ~1500 false functions on python3.12).
- CFG walk bounded to FDE range, else next barrier start (cap 4 MiB);
  tail jump out of region = sibling-call candidate, conditional jump out =
  cold-part candidate only with prologue/strong boundary. Recursive-descent
  call targets collected during validation (evidence upgrade for
  pointer/prelude candidates).
- Defaults: `max_functions=0` = no cap; deadline 0 = scaled
  (30 + 2 s/MiB exec, clamp 60–900 s); instruction budget 0 = scaled
  (max(2M, exec_bytes)). Explicit caps honoured and reported (`capped`).
  CLI gained `--max-functions`, `--discovery-timeout`, `--discover`,
  `--no-discovery` (the diag message already told users to use the first
  two; they did not exist). `discovery_enabled` option replaces the old
  "max_functions=0 disables" semantics.
- Seeds added: defined FUNC symbols (dynsym exports / forced symtab) with
  size end-hints; `.eh_frame_hdr` search table via PT_GNU_EH_FRAME segment
  (survives stripped names / no section headers); relocation addends
  (absolute vtable pointers, not only RELATIVE).
- No section headers: exec/data ranges from PT_LOAD segments; overlapping
  sections merged; PLT thunks by shape (jmp *GOT, endbr+push+jmp .plt.sec,
  AArch64 veneer) when names are gone. Measured: sqlite3 with section
  headers zeroed → 381 found vs 375 FDE truth (was: discovery impossible,
  0 exec sections).
- Speed: linear call sweep skipped when FDE coverage ≥75% of exec bytes
  (recursive descent instead); raw-byte prelude scan with boundary-first
  filter; decoder range cache; reusable hash set for CFG walks; O(1)
  candidate/barrier/prologue caches.

## Before / after (stripped, default settings)

| binary | size | before found/recall/prec | after found | truth | recall | precision | wall after |
|---|---|---|---|---|---|---|---|
| sqlite3 | 0.33 MB | 377 / .992 / .9867 | 378 | 375 FDE | .992 | .9841 | ~0.1 s |
| openssl | 1.0 MB | 541 / .9944 / .9871 | 540 | 537 FDE | .9944 | .9889 | ~0.1 s |
| python3.12 | 8.0 MB | n/a (not in before json) | 11687 | 11421 FDE | .9999 | .9772 | ~0.6–0.9 s |
| kuna | 57 MB | 2000 / .0617 / .9975 | 32336 | 32336 symtab | 1.000 | 1.000 | ~2.3–3.7 s |
| rizin | 59 MB | 364 / .0149 / .9945 | 24060 | 24255 symtab | .9907 | .9987 | ~2.0–3.3 s |
| node | 127 MB | 2000 / .0194 / .9995 | 104149 | 105294 symtab | .9852 (FDE recall 1.000) | .9961 | ~9–13 s |

RSS (cumulative child max, approximate): node ≤131 MB, rizin ≤82 MB,
kuna ≤66 MB. Walls varied up to ~4x under parallel-agent load; counts
identical across runs. AArch64: cython_aarch64_android.so stripped
(symtab/dynsym blanked) → 63/63 truth, 0 FP, 80 ms.

Remaining misses, named: sqlite/openssl/python "missed" FDEs are the
.plt/.plt.got/.plt.sec section starts present in the eh_frame_hdr truth
set — correctly rejected as thunks. Node misses 1554 symtab-only
(no-FDE, many size-0/.cold) functions, 409 FP mostly interior blocks.
Rizin misses 226 symtab functions (glibc asm aliases, 5-byte IFUNC
variants like isalnum_l), 31 FP. Python 267 FP are interior
cold/shared-epilogue blocks accepted on call evidence.

## Decompile side (discovery is not the bottleneck)

- sqlite3 stripped, `-j4`: functions_total 378, complete 324,
  coverage 0.507, 85 s wall (discovery_ms 189), output 6.1 MB,
  `gcc -fsyntax-only` exit 0 (26 warnings).
- openssl stripped, `-j4`: total 540, complete 450, coverage 0.370,
  89 s wall (discovery_ms 65), output 15 MB.
- python3.12 stripped (11687 functions): did not finish the first
  progress tick in a 60 s timeout under load. At the measured
  ~0.2 s/function (-j4, sqlite/openssl) full decompile of python is
  ~40 min and node (104k) is hours. No silent cap was added; the
  bottleneck is the per-function lifter/structurizer passes, named here
  for the parent to address or to expose as a user-visible budget.

## Regression

- Clean build (cmake, Release): no errors; one pre-existing warning pair
  in decompiler.cpp unchanged.
- Native tests: 64 passed, 0 failed, 1 skipped.
- `tests/run_tests.py --only 01,02,03,04`: 32 cases all skipped
  (zig/toolchain unavailable in this environment) — core differential
  suite NOT verified here; parent should run it where zig exists.

## Research note (clean-room, no code copied)

Adopted ideas: rizin `aaa` (recursive descent + call-target analysis),
`aap` (masked prologue preludes), `aae` (eh_frame/PLT-aware entry
analysis), `aF` (function extent from analysis, not span); Ghidra
FunctionStartAnalyzer / EhFrameAnalyzer concepts (FDE starts as ground
truth, PLT thunks named not counted, cold-part entries). Also cle/revng
eh_frame parsing approach already credited in eh_frame.hpp. Rejected:
rizin's prelude acceptance without boundary evidence (measured FP cost),
and linear sweep as the primary call-target source on FDE-covered
binaries (measured dominant cost at 50–100 MB).

## Files changed (vs main tree)

- `src/decompiler/discovery.cpp` (rewritten, ~1330 lines)
- `include/binoryx/decompiler/discovery.hpp` (option defaults/semantics)
- `include/binoryx/decompiler/decompiler.hpp` (defaults + discovery_enabled)
- `src/decompiler/decompiler.cpp` (one-line gate change)
- `src/cli/main.cpp` (--max-functions/--discovery-timeout/--discover/--no-discovery)
- `src/c_api/binoryx_c.cpp` (discovery_timeout 0=scaled, discovery_enabled key)
- scratch only: `scratch/measure.py` (deadline arg 280→0), this report,
  `scratch/after_large_default.json`, rebuilt `scratch/discover_dump`.

Ready to merge: yes for discovery; parent must note the semantics change
(max_functions=0 now means "no cap", use discovery_enabled/--no-discovery
to disable) and the decompile-throughput limit above.
