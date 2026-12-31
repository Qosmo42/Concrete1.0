# Corpus expansion report — fixtures 45–66 (2026-12-17)

New differential fixtures added under `tests/source_fixtures/45_*.c` …
`66_*.c`: **22 fixtures, 164 exported `fx_*` functions**. Through
`tests/run_tests.py` semantics (x86_64 executed + aarch64 compile-verified,
O0–O3) that is **176 new cases**; through `tests/run_aarch64_exec.py`
(qemu, O1) another **22 fixture cases**.

## Coverage added

| Fixture | Area |
|---|---|
| 45_union_nested | unions in structs/arrays, type punning, tagged union |
| 46_mdarray3d | 3-D/4-D arrays, pointer-to-array, VLA, ragged rows |
| 47_struct_array_ops | array of structs w/ char[8], search/sort/insert/filter |
| 48_callbacks | map/filter/reduce/sort/visit callbacks + context, factory |
| 49_vtable_dispatch | vtable structs, fn-ptr state machine, 2-D dispatch |
| 50_setjmp | setjmp/longjmp: recursion unwind, retry, nested buffers |
| 51_atomics_c11 | `<stdatomic.h>`, memory orders, atomic_flag, CAS weak/strong |
| 52_threads | pthread_create/join/once, `__thread`/`_Thread_local` |
| 53_fp_advanced | FMA, sqrt, fabs/copysign/fmin/fmax, NaN/Inf, Kahan, rounding |
| 54_fp_conv | FP↔int64/uint64 conversions, exponent/subnormal bit ops |
| 55_libc_string | real libc strlen/strcpy/strcmp/memcpy/memmove/memchr/… |
| 56_libc_memory | malloc/calloc/realloc/free, qsort/bsearch callbacks, atoi/div |
| 57_mutual_recursion | mutual recursion, Ackermann, recursive descent, Hanoi |
| 58_globals_complex | nested-struct global, string tables, .bss, ptr-to-global |
| 59_bitfields | signed/unsigned/40-bit bitfields, packed struct, `_Bool` |
| 60_enum_switch_big | 36-case sparse switch, fallthrough, case ranges, Duff |
| 61_ptr_arith | ptr diff/ptr-to-ptr/strided/ring/byte-walk/restrict/negative idx |
| 62_linked_list | index + pointer linked lists, BST insert/inorder |
| 63_sort_search | insertion/quick/heap/merge/counting sort, binary search |
| 64_vm_interp | stack VM, RPN, register machine, recursive glob match |
| 65_varargs_mixed | double/long-long/mixed varargs, va_copy |
| 66_string_parse | decimal/hex parse, base formatting, tokenise, FNV |

Fixture-design notes (harness constraints, verified against the originals):

- Every `fx_*` masks/bounds its arguments, so the harness vectors
  (incl. INT_MAX/UINT_MAX) always terminate in the original binary.
- `-nostdlib` hides libc headers, so 50/52/55/56 declare the libc ABI
  directly (jmp_buf over-allocated to 512 B; pthread types by ABI).
- The driver does not link libm, so 53 forces hardware FMA/sqrt/round
  (`target("fma")`/`target("sse4.1")` + elementwise builtins on x86-64;
  base ISA on AArch64) instead of `fma()`/`sqrt()`/`floor()` calls.
  An earlier draft that called libm was **skipped by the validity gate**
  (original failed to load: `undefined symbol: fma/sqrt/floor`) — that is
  the only invalid-case evidence in this expansion, and it was fixed in
  the fixture, not reclassified.
- Originals validated standalone first: all 22 fixtures build for
  x86_64 + aarch64 at O0–O3 and pass orig-vs-orig self-runs.

## Measurement

Engine snapshot frozen before measuring (other agents were editing
`src/*` in parallel): built 2026-12-17 10:19 UTC via
`flock /tmp/binoryx-build.lock cmake --build build -j4`, binary +
`libbinoryx.so` copied aside (md5 `d43465a3…`) and used for the whole
run, 10:28–10:58 UTC. Case logic identical to `tests/run_tests.py`
(same flags, vectors, validity gate), executed 4-way parallel because
the VM was saturated; per-case artifacts kept.

### run_tests semantics: 176 cases = 70 pass / 106 fail / 0 skip

- x86_64 (executed): **6 pass / 82 fail** of 88. Only 45 (O1–O3) and
  51 (O1–O3) pass fully; every fixture fails at O0.
- aarch64 (compile-verified only): **64 pass / 24 fail** of 88.
- Per fixture (x86 O0–O3 / aarch64 O0–O3, P=pass F=fail):
  45 FPPP/PPPP, 46 FFFF/FPPP, 47 FFFF/PPPP, 48 FFFF/PFFF,
  49 FFFF/FPPP, 50 FFFF/PPPP, 51 FPPP/PPPP, 52 FFFF/PPPP,
  53 FFFF/PPPP, 54 FFFF/PPPP, 55 FFFF/PPPP, 56 FFFF/PPPF,
  57 FFFF/FPPP, 58 FFFF/FFFF, 59 FFFF/PPPP, 60 FFFF/FPPP,
  61 FFFF/PPPP, 62 FFFF/FFFF, 63 FFFF/PFFF, 64 FFFF/FPPP,
  65 FFFF/PPPP, 66 FFFF/FFFF.

### AArch64 qemu execution (O1): 0 pass / 22 fail / 0 skip

619 assertions pass / 497 fail in the fixtures that built and ran.
Compile-verified aarch64 "passes" above do **not** survive execution:
every new fixture fails under qemu. This is the single most important
number in this report.

## Failure triage by root cause

Counts are cases (of 176) unless stated. Responsible file = where the
fix belongs, by inspection of the reconstructed C / diagnostics.

### 1. Decompiler hangs >120 s (12 cases) — `src/analyses/ssa.cpp` / structurize / codegen (needs profiling)
46 x86 O1–O3, 61 x86 O1–O3, 48 aarch64 O1–O3, 63 aarch64 O1–O3.
O0 of the same fixtures decompiles in seconds; optimised code with
multi-dimensional indexing (46/61) or callback/sort loops (48/63)
never finishes. "Never ship a hang" — these need a timeout guard plus
profiling of the superlinear pass.

### 2. Reconstruction segfaults under execution (66 x86 cases; also qemu rc=-11 in 47/49/57/60/64/65)
Dominant class. Per-function isolation (fresh process per `fx_*`, O0/O2)
shows it is usually a few functions per fixture, e.g. all of 47
(struct-array stack object), 49 vtable calls, 52 all thread/TLS
functions, 55 most libc string calls, 58 string-table/cfg-pointer
derefs, 62 pointer-list, 66 parsers. Consistent with the known
x86-64 stack-object extent/materialisation gap
(`src/codegen/c_codegen.cpp`, `src/analyses/ssa.cpp`) plus
`.data.rel.ro` pointer-table materialisation: fn-ptr vtables (49),
ragged row pointers (46, returns 0), `const char *` tables (58/66)
are emitted as raw `data_XXXX` byte arrays whose stored pointers are
never relocated, so dereferencing them crashes.
Responsible: `src/formats/elf_loader.cpp` (relocation evidence) +
`src/codegen/c_codegen.cpp` (data-object emission).

### 3. Reconstructed C does not compile (26 cases)
- **Operator-precedence bug (18 cases, mostly aarch64):**
  `*(uint32_t *)(data_31440 + (int64_t)i << 3)` — parses as
  `(data + i) << 3`, invalid on a pointer. The shifted index added to
  a data symbol is emitted without parentheses. Fixtures 46/49/58/60/
  62/64/66 aarch64, i.e. exactly the known immediate-to-data-symbol
  codegen gap. Responsible: `src/codegen/c_codegen.cpp`.
- **Variable redefinition (7 cases):** `uint32_t v;` declared twice
  (48/63 x86 O1–O3, 57 aarch64 O0, 66 x86 O0). Naming collision.
  Responsible: `src/codegen/c_codegen.cpp` / `src/analyses/naming.cpp`.
- **TLS argument type (1 case):** 52 x86 O0 passes `unsigned char[16]`
  to a `uintptr_t` parameter (`__tls_get_addr` argument).
- **Expression blow-up (56 aarch64 O1–O3):** one `return` expression
  inlined to a single 20 MB line (19,922,922 chars); zig needs >120 s
  to compile it (O3 counted fail on harness timeout, O1/O2 passed
  compile at ~130 s). SSA expression substitution without sharing.
  Responsible: `src/analyses/ssa.cpp` / `src/codegen/c_codegen.cpp`.

### 4. Reconstruction hangs under execution (2 cases)
48 x86 O0 (`fx_callback_sort`), 63 x86 O0 (`fx_insertion_sort`):
driver timeout; isolation confirms the sort loop never terminates.

### 5. Wrong results without crashing (the rest of the x86 failures;
per-function isolation at O0/O2, named constructs)
- **setjmp/longjmp not modelled (50):** no `setjmp`/`returns_twice`
  handling anywhere in `src/`; emitted as ordinary
  `extern uintptr_t setjmp(uintptr_t, ...)`. `fx_setjmp_basic`,
  `fx_setjmp_nested`, `fx_setjmp_parser` return garbage; the two
  simplest shapes pass by luck. Responsible: `src/lifters/*` +
  `src/control_flow/cfg_builder.cpp` (non-local edge) — **reported as
  not lifted**, per tasking.
- **FMA unsupported (53):** `/* Reconstruction incomplete: unsupported
  instruction 'vfmadd213sd' */` and `'vfmadd213ss'`; empty function
  bodies. Also O0 sqrt/floor/round/fabs-copysign/Kahan wrong.
  Responsible: `src/lifters/lifter_x86_64.cpp`.
- **FP varargs (65):** double varargs return 0/partial (known gap);
  long-long varargs pass at O2; `va_copy` wrong; mixed int/double
  crashes at O0. Responsible: x86-64 lifter varargs / register save area.
- **Threads/TLS (52):** `pthread_create` argument is the raw address
  `5936` instead of the start-routine, the call is duplicated inside
  its own condition, `pthread_join` gets 4 args; all functions crash
  at O2. No `__tls_get_addr` modelling. Responsible:
  `src/lifters/lifter_x86_64.cpp` call-argument recovery.
- **Switch structurisation (60/64):** sparse 36-case switch, grouped
  fallthrough, case ranges, switch-in-loop and the VM dispatch all
  return wrong values at O0 and O2 (single-case pick passes).
  Responsible: `src/control_flow/structurize.cpp`.
- **Globals with pointers (58/62/66):** see (2); also 62 index-list
  hash wrong at O0 (global pool indexing), 58 matrix sum returns 0
  at O2.
- **Bitfields (59):** pack/wide/array/bool/packed pass; signed-field
  loop and bitfield increment return 0 at O0, wrong at O2.
- **Atomics (51):** the best area — all pass O1–O3 both arches;
  only O0 CAS-weak loop wrong. AArch64 qemu still fails
  `fx_c11_cas_strong` (returns 0 instead of 5000).
- **Unions (45):** pass O1–O3 x86; O0 byte/halfword views wrong.
  AArch64 qemu: `fx_union_array` wrong.
- **Recursion (57):** mutual/Ackermann/tree/Hanoi/gcd/bsearch/Collatz
  mostly pass at O0; recursive-descent parser crashes (string-table
  pointers, see (2)); mutual even/odd wrong at O2 (tail-call/sibling
  optimisation shape).

## Re-measurement of prominent failures (fresh engine, end of task)

Rebuilt 2026-12-17 11:08 UTC (libbinoryx md5 `9599d190…`, other
agents' in-flight changes included) and re-ran the seven most
prominent fixtures (46/48/58/61/62/63/66, 56 cases) 11:08–11:21 UTC:
**3 pass / 53 fail**. No prominent failure was fixed; the hang class
grew: 46 and 61 aarch64 O1–O3 went pass→decompile-hang, and 48/63
x86 O1–O3 went compile-fail→decompile-hang. All other cases kept the
same status and failure class. (VM was saturated throughout, but the
same cases decompiled in seconds in the frozen-snapshot run, so this
is measured engine behaviour, not just contention.)

## What this directs next

1. Fix the data-symbol precedence bug (one parenthesation in codegen)
   — clears ~18 compile failures immediately.
2. Relocate pointer-valued data (`.data.rel.ro` tables) — unblocks
   vtables, string tables, ragged arrays, parsers (49/58/66/57).
3. Bound/profile the decompiler hang (46/48/61/63 at O1+).
4. x86-64 stack-object materialisation (already the known downstream
   item) — 47/55/62/66 segfaults.
5. Named instruction/construct support: `vfmadd213sd/ss`, setjmp
   returns-twice, `__tls_get_addr`, FP varargs, expression sharing
   to stop the 20 MB blow-up.
6. Treat aarch64 compile-only passes as unverified: qemu says 0/22.
