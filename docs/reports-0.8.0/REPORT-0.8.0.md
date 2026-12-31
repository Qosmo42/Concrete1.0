# BINORYX 0.8.0 — gap-closure round + publication readiness

Five isolated area rounds (phi/parallel-copy, C++ virtual dispatch/RTTI,
For recovery + type inference, DWARF type recovery + acceptance harness,
publication readiness) merged into one tree, plus the integrator wiring
that connected DWARF types to the emitted C, activated `Stmt::Kind::For`
in codegen, and fixed a debug-name uniquification bug found while
measuring. Every number below was measured on the merged tree; area
numbers are labelled with the harness that produced them. No claim of
complete closure is made where the measurement does not show it.

Version is 0.8.0 in `pyproject.toml`, `CMakeLists.txt`,
`python/binoryx/__init__.py` and `include/binoryx/core/core.hpp`
(justification: major named gaps closed + publication readiness; last
round before GitHub publication).

## Before/after per priority

### 1. Phi cycles / nested loops / irreducible CFG (structurize.cpp)

Parallel-copy with precedence graph + one `phi_swap` park per true cycle,
lost-copy parking with reverse indexes, explicit goto notes. Area harness
(27 functions × O0/O2/O3/O2-stripped, gcc and clang):

| | AST construction | AST structuring | C compilation | Behavioural | goto |
|---|---|---|---|---|---|
| gcc before | 108/108 | 104/108 | 20/20 | 105/108 | 52 |
| gcc after | 108/108 | 104/108 | 20/20 | 105/108 | 52 |
| clang before | 108/108 | 108/108 | 20/20 | 94/108 | 172 |
| clang after | 108/108 | 108/108 | 20/20 | **97/108** | 172 |

Wider regression set (gcc O2/O2-stripped, 132 functions): identical
before/after, no function changed outcome in either direction.
`/bin/ls` decompiles in ~22 s at `-j 4`, no hang/OOM.

Remaining, by name: SIMD-vectorised phi cycles (`fx_phi_rot8/16`,
`fx_phi_two_cycles`, `fx_dowhile_nested` under clang/gcc vectorisation —
no phi exists in the binary; lifter/SIMD gap), `fx_loop_multi_exit`
constant rendered as an address expression under clang, goto retained
with an explicit note where structuring is unsafe.

### 2. C++ virtual dispatch / RTTI / union evidence (type_recovery)

Itanium-ABI vtable/type_info/class-hierarchy recovery with evidence
rules (no evidence, no claim), identity-dispatch rewrites
(`vptr == proven_AP ? proven_result : original`) for virtual calls,
vtable header loads and `__dynamic_cast`, TLS-global identity fix,
union-like overlap reporting (not claimed as union types).
System `libstdc++.so.6`: 195 classes, 207 vtable address points.

Area harness (5 C++ fixtures × O0/O2/O3/O2-stripped = 60 entries,
assisted link documented in the harness):

| metric | before | after |
|---|---|---|
| AST construction | 60/60 | 60/60 |
| AST structuring | 55/60 | 55/60 |
| C compilation | 60/60 | 60/60 |
| Behavioural | **23/60** | **32/60** |

Remaining, by name: speculative-devirtualisation guard loss (14
entries, lifter/SSA), O0 phi/result clobber (8), stripped dispatch
truncation (3), O0 shift-semantics mangling (2), type_info vptr addend
loss in naming/codegen relocation evidence, identity-dispatch branch
cap of 16 address points (large C++ binaries rely on slot patching;
AST-path identity branches are inert and fall back safely).

### 3. For recovery + type inference (AST passes/printer/bridge)

ForRecoveryPass now recognises the shapes the structurizer actually
emits (head-break `while(1)`, guarded rotated loops, non-adjacent pure
init, step through temporaries/nested blocks/if-else arms, pointer and
memory-cell induction variables); TypeInferencePass added to the default
pipeline (7 passes); bridge lowers `Stmt::Kind::For`; comma operator in
the AST/printer. Integrator: the codegen `has_for` fallback is removed
and the legacy emitter folds `Stmt::Kind::For` init/step into a `for`
header (proven on a synthetic structured function through both the AST
path and the legacy fallback path: `count_up(10)=42` with `continue`
running the step, both paths).

Area measure (20 fixtures × O0/O2/O3/O2-stripped = 80 cases), identical
on the merged tree before and after the integrator wiring:

| config | for before → after | while before → after | goto |
|---|---|---|---|
| O0 | 8 → **77** | 101 → 32 | 18 |
| O2 | 0 → 0 | 162 → 162 | 42 |
| O3 | 0 → 0 | 108 → 108 | 126 |
| O2-stripped | 0 → 0 | 160 → 160 | 40 |

C compilation 80/80 before and after; behavioural (572 function-configs)
pass 329 → 339 in the area tree, 355 pass / 117 fail / 100 skip on the
merged tree (phi + C++ areas included), no case regressed.

Remaining, by name: O2/O3/O2-stripped `for` = 0 — rotated do-while loops
are unguarded structurally; converting them needs an entry-condition
proof this layer does not make. Remaining O0 `while` (32): mid-body
break, linked-list pointer chasing, loops in switch, continue skipping
the step. Type inference is AST-level only so far (zero output-text
difference on the corpus; proven by unit tests, not claimed as output
improvement).

### 4. DWARF type recovery + wiring into emitted C (formats + integrator)

The reader now resolves the full type DIE graph (base/pointer/reference/
qualified/typedef/struct/union/enum/array/function-pointer), return
types, globals/statics, and emits `DwarfInfo::c_declarations()`.
Integrator wiring: matched parameter/local/global types are adopted into
`Var::ctype` and the return type into the signature **only where the C
assignment semantics match the storage**; declarations are emitted once
per translation unit after the includes (assembled source and streamed
partial output). A debug-name uniquification bug (every DWARF name was
suffixed `_1` because the claim loop re-claimed its own variables) was
found by the token measurement and fixed.

Acceptance harness (8 fixtures × O0/O2/O3/O2-stripped = 32 cases,
68 functions), merged tree, before wiring → after wiring:

| layer | before wiring | after wiring |
|---|---|---|
| AST construction | 68/68 | 68/68 |
| AST structuring | 59/68 | 59/68 |
| C compilation | 28/32 | 28/32 |
| Behavioural | 34/68 | 34/68 |
| DWARF vars typed (reader) | 484/484 | 484/484 |
| DWARF params / returns typed | 211/211, 87/87 | 211/211, 87/87 |
| DWARF type definitions | 99 | 99 (now emitted) |
| Expected DWARF tokens in emitted C | **10/123** | **85/123** |

Measured adoption limits, kept deliberately: pointer/reference types
are **not** adopted into declarations — with pointer adoption the same
harness measured behavioural 34/68 → 31/68 (byte arithmetic on the
variable, `cur + tmp5` / `end = end + 8`, is silently rescaled by
`sizeof(pointee)`) at unchanged tokens. Float/double (bit pattern would
be converted), `_Bool` (normalisation), aggregates/arrays (not
assignable from the computed scalar), function-pointer spellings and
top-level `const` are likewise not adopted; pointee/aggregate
definitions are still emitted. One apparent regression during the
pointer experiment (`fx_outer` O0) was shown to be a pre-existing
uninitialised-stack read in the reconstruction (output changes with
`ulimit -s`; the before/after C diff is semantically neutral), not a
type-adoption effect.

Remaining tokens (38/123), by name: optimised-out locals at O2/O3 with
no frame slot (`steps`, `acc`, `chosen`, `scaled`, `value`, `pt`,
`head`/`count_out`/`cur` at O2/O3), array locals living in the frame
object (`buffer`, `values`), and the array global `g_label` (recovered
as a data object, not renamed). DWARF gaps: `__int32_t`-style system
typedefs emitted (legal C11, noisy), C++ ctor/dtor names raw, enum
underlying type recorded but not emitted, register/implicit/piecewise
locations yield no slot.

### 5. Publication readiness

README rewritten with measured numbers and limitations, SVG assets from
real output, `docs/COMPARISON.md` with a rerunnable Ghidra harness,
full Apache-2.0 LICENSE, audited THIRD_PARTY_NOTICES, CONTRIBUTING with
the measurement ground rules, `.gitignore` that cannot drop the vendored
Capstone tree (verified by simulated `git add -A`: Capstone 323/323
staged), expanded MANIFEST.in, dead `scripts/build/*` references removed
(including regenerating `python/binoryx/_native.cpp` with Cython 3.3.2),
`--capabilities` matrix corrected to the measured state, and the old
project name absent everywhere except Python's stdlib `import resource`
in two RSS scripts (verified by grep over the tree excluding
`third_party/`).

## Four layers, separated (merged 0.8.0 tree)

Acceptance harness, 8 fixtures × 4 variants, 68 exported functions:

- **AST construction: 68/68**
- **AST structuring: 59/68** — failures: `fx_outer` O3 (unsupported
  128-bit operand), `fx_buffer` O0/O3, `fx_nested` O3, `fx_list` O0
  (body-bloat), `fx_fp` O0 and `fx_recursion` O0/O2/O2s
  (duplicated-side-effect).
- **C compilation: 28/32** — `04_arrays_strings` at every variant:
  assignment of read-only recovered string `str_4040[1]`/`str_4060[1]`.
- **Behavioural: 34/68** — named per function in the harness output
  (segfaults in `fx_dispatch`/`fx_callbacks`/`fx_recursion`/`fx_outer`
  O3/`fx_pointer_math` O2/O2s; timeouts in `fx_state_machine` O2/O3/O2s;
  wrong values in `fx_mixed_widths` O0, `fx_union_bytes` O0,
  `fx_collatz` O2/O2s, `fx_nested` O3, `fx_list` O2/O3/O2s,
  `fx_conversions`, `fx_dispatch` O2/O3).

These are pre-existing control-flow/codegen gaps the harness now names
precisely; none was introduced by this round, and no layer is averaged
into another.

## Ghidra comparison (summary)

Re-run on the merged 0.8.0 tree (`scripts/benchmark/compare_ghidra.py`,
8 binaries, Ghidra 12.2 headless default analysis, BINORYX `-j 4`):
discovery unchanged (FDE+3 on cat/ls/sqlite3 vs roughly half for Ghidra
headless), completeness improved (`ls` 171→174/191, coverage
77.0%→82.6%; `sqlite3` 348→350/378, 67.8%→70.5%; Cython aarch64 still
44/63 at 46.3% vs Ghidra 64/64), recompilable output 8/8 vs 1/8,
planted secrets 2/2 vs 0/2, false `decrypted_*` claims unchanged
(3 on `ls`, 11 on `sqlite3`), Ghidra defined-string breadth unchanged
(493 / 1,543), pseudocode still 3–6× shorter. Times this run: `ls`
20.9 s vs 35.7 s, `sqlite3` 40.0 s vs 73.1 s, Cython x86-64 2.1 s vs
40.6 s (absolute seconds vary with cell load). The comparison run also
caught a real defect the acceptance harness had not: DWARF type
definitions for the Cython module were emitted in an order that did
not compile (typedef cycle through mutually referencing CPython
structs); the ordering is now two-phase (light typedefs/enums, then
aggregate definitions) and the module output is syntax-clean again,
re-measured.

Full method and tables: [../COMPARISON.md](../COMPARISON.md). No general
superiority over Ghidra or IDA is claimed.

## Verification (merged tree)

- Clean CMake build with no variables: rc=0 (pre-existing warnings only,
  none in this round's files).
- `binoryx --version` → `binoryx 0.8.0`.
- Native tests 331 passed / 0 failed / 0 skipped with
  `tests/binaries/*.so` (317/0/1 without arguments); AST tests 102/102
  (three stale expectations updated to the documented intended
  behaviour: 7-pass pipeline, non-adjacent pure init converts);
  copyprop OK; strings-decoder ALL OK; scalability 11/0 on `/bin/ls`;
  format ELF32/PE 4 passed / 15 failed / 4 skipped under the
  `tests/binaries/*.so` invocation (pre-existing, unchanged).
- Acceptance harness: four layers above.
- `/bin/ls`: 191 functions, 50,739 lines, `gcc -fsyntax-only` clean
  (warnings only). `/bin/grep`: 175 functions, 82,570 lines, syntax
  clean.
- Old-name grep clean except stdlib `import resource`.
- `.gitignore` does not drop `third_party/capstone` (simulated
  `git add -A` in a clean copy).
- `python/binoryx/_native.cpp` regenerated with Cython 3.3.2 from the
  updated `_native.pyx`; the stale `scripts/build/*` reference is gone.

- Packaging: single `BINORYX.zip` with top-level `BINORYX/` folder, no
  build/scratch/`__pycache__`/egg-info content; clean-extract build from
  the package itself (cmake, no variables), `--version` 0.8.0 and native
  tests verified from the extracted tree. Size, file count and SHA-256
  are recorded in the delivery report (they cannot be recorded inside
  the package they describe).
- Not verified in this round: `pip install .` / wheel build with build
  isolation and a clean-venv install, and a real-Termux install. The
  Cython regeneration above is done; the pip verification remains open
  and is named as such rather than claimed.
