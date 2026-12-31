# BINORYX AArch64 final round — report

## Numbers (measured)
- Baseline reproduced exactly: **27 pass / 16 fail / 1 skip** (fixtures 01–44,
  `tests/run_aarch64_exec.py` semantics; fast cached harness `scratch/fast.py`
  mirrors it: same zig `-O1 -fwrapv` fixture build, same vectors, orig output
  cached, rec rebuilt `-O0`, qemu-aarch64-static; rec timeout 8s vs official 25s).
  Baseline log: `scratch/baseline-fast.txt`.
- After fixes: **30 pass / 13 fail / 1 skip projected** — 26_numeric_conv,
  27_magic_div, 41_mdarray now pass fully (108/270/90 assertions). A full 44
  re-run after the last codegen change was NOT done (time); spot checks
  01_arithmetic, 06_loops, 09_switch, 28_fp_arith still pass, native tests
  64 passed / 0 failed / 1 skipped (`build/binoryx_native_tests`, rebuilt).
  Core differential / ARM32 / extended suites were NOT re-run.
- 08_recursion skip is honest: the ORIGINAL hangs — bounded driver prints
  fx_fact all vectors then fx_fib up to 10, then hangs in fx_fib(100)
  (exponential recursion); wide vectors also include fx_fact(-1). Verified
  by running orig under qemu with unbuffered stdout (18 lines, rc=124).
  Honest peak is 43/43 runnable + 08 documented, not 44/44.

## Baseline failures (16) and current state
Fixed: 26_numeric_conv (was segfault), 27_magic_div (sdiv7/smod7 wrong for
negative), 41_mdarray (was segfault, fx_md3 loop exit never fired).
Still failing (13):
- 07_loop_control, 16_accumulate — performance, not correctness: orig itself
  takes 9.5s / 16.0s under qemu (INT_MAX vectorised/scalar loops); rec at -O0
  is ~3.7x orig (measured fx_two_vars+fx_product 200M: orig 1.72s, rec 6.30s)
  and exceeds the 25s harness timeout. NZCV-pack removal (below) helped but
  not enough; clang/zig ignores `#pragma GCC optimize` and
  `__attribute__((optimize))` (both tested), `register` locals no effect.
  Needs codegen copy/materialisation reduction in loop bodies or harness
  rec optimisation level change (parent decision).
- 21_string_algo — hang in fx_caesar_hash: register-copy stale read in codegen
  (`mov x13,x11; and x11,x8,#28; sub x12,x13,x11` renders
  `r_x11 = len&28; mat = r_x11 - (len&28)` = 0, loop bound wrong).
  Same stale-cell family likely: 36_strloops (hang fx_manual_memmove),
  20_matrix (only fx_mat4_multiply_trace wrong, 18/72),
  22_sorting (all 5 functions wrong), 25_mixed_control (only
  fx_continue_loop, 13/72), 31_struct_nested (fx_struct_array +
  fx_struct_ptr_walk, 36/108), 42_ptr_arith (1/108: fx_ptr_negative
  huge-input vector, NEON fill over-read), 43_stackframe (segfault fixed;
  fx_frame_chain + one more wrong, 36/90).
- 32_funcptr — segfault in fx_indirect_select: csel between two function
  addresses renders raw `0x10754 : 0x1074c` instead of function symbols.
  Needs address→function-name map in CodegenOptions (decompiler fills,
  codegen renders in Pointer ctx) — shared, not done.
- 33_varargs — fx_varargs_weighted only (18/108): specialised weighted_sum
  never reads x0 (n=4 folded), parameter recovery drops x0 and shifts
  params, caller passes positionally; rec reads varargs starting at x0
  slot instead of x1. Shared type-recovery/arity reconciliation.
- 38_recursion_acc — segfault fx_rec_tree: tree_count acc param (x1→w19)
  lost (r_x19 uninitialised) and structurizer duplicates the recursive
  call into the break branch with depth-1, recursing forever. Shared
  structurize/SSA phi issue.

## Files changed
1. `src/lifters/lifter_aarch64.cpp` (owned; ~120 diff lines)
   - NZCV cell materialisation is now conditional: `scan_nzcv_need()`
     pre-scan (condition consumer with no live FlagState, ccmp/ccmn/
     fccmp/mrs/msr) decides per function; otherwise `emit_nzcv` suppressed.
     Removes ~15 ops per flag-setting insn in hot loops.
   - `set_flags` optionally records the subtraction result (subs/negs);
     EQ/NE/MI/PL conditions use the result directly instead of a snapshot
     of the overwritten operand (`subs x13,x13,#1; …; b.eq` rendered
     `r_x13 -= 1; if (r_x13 == 1)` — loop exit never fired; fixed 41, 26).
   - Shifted-operand lsr/asr pin operand signedness with explicit cast.
2. `src/codegen/c_codegen.cpp` (**SHARED — flag for merge**, ~46 diff lines)
   - Const rendering: never render a constant as a recovered string/data
     object when data-flow use is Integer (`mov x9,#1024` loop counter
     became `(uintptr_t)str_400`; fixed 43 segfault).
   - Materialised snapshot read casts back when snapshot var signedness
     differs from value (asr vs lsr #31 sharing one int32 var made the
     logical shift arithmetic; fixed 27 together with lifter cast).
   - `mark_stale_reads`: also pin values whose defining cell is rewritten
     before their last read. NOTE: this did not fix 21 (value is likely a
     Phi node, excluded) and is unproven beyond spot checks + native tests;
     parent may revert this hunk if core differential regresses.

Originals kept at `scratch/lifter_aarch64.cpp.orig`, `scratch/c_codegen.cpp.orig`.
Scratch tooling: `scratch/fast.py` (cached harness), `scratch/disasm.py`,
`scratch/one.py` (native ASan single-call), `scratch/cache/<fixture>/`
(orig/rec exes, rec.c, outputs).

## Commands
- Baseline/final: `~/workspace/binoryx/venv/bin/python scratch/fast.py prep|run [prefixes]`
  (venv python needed for ziglang; qemu at
  `~/workspace/binoryx/scratch-goal2/qemu-aarch64-static` — system
  qemu disappeared after a VM restart mid-run).
- Build: `cd build && make -j4 binoryx_cli binoryx_native_tests`

## Continuation round (stale-cell/phi push) — no net change, measured
- Before: 30 pass / 13 fail / 1 skip projected (above). After: **same
  30 / 13 / 1 projected**; no fixture flipped. Family re-measured with
  `scratch/fast.py`: 21_string_algo hang (fx_caesar_hash), 36_strloops hang
  (fx_manual_memmove), 20_matrix 18/72 bad (fx_mat4_multiply_trace),
  22_sorting 90/90 bad, 25_mixed_control 13/72 (fx_continue_loop),
  31_struct_nested 36/108, 43_stackframe 36/90 — identical counts to before.
  Spot checks still pass: 01, 06, 09, 26, 27, 28, 41. Native tests
  64 passed / 0 failed / 1 skipped. Full 44 re-run not done (time).
- Root cause narrowed for 21: at L6, `r_x13 = r_x11; v6 = len & 28;
  r_x11 = mat400; mat401 = r_x11 - mat400` — the sub's first operand is the
  pre-overwrite x11 merge value but renders as the cell. It is NOT served
  by pinning that phi: an experimental phi-snapshot pin in
  `src/codegen/c_codegen.cpp` (pin phis whose cell is written again before
  last read; edge copies also write the snapshot; reads name it; mat_owner
  redirected) did write the snapshot on every edge (`mat424 = r_x11`) yet
  the sub still rendered `r_x11`, so the operand is a distinct value
  identity (not that phi node) that resolves to the cell name. The same
  experiment regressed 41_mdarray (pass -> 10/90 bad, fx_md3), so it was
  **fully reverted**; `c_codegen.cpp` is back to the pre-experiment state
  (50 diff lines vs `scratch/c_codegen.cpp.orig`, i.e. only the earlier
  round's hunks) and 41 passes again after revert. Pre-experiment copy kept
  at `scratch/c_codegen.cpp.pre-phi` for reference only.
- Next step for whoever continues: identify the sub operand's value
  identity/op in fx_caesar_hash (debug dump of value ids at the L6 block)
  before designing the fix; phi pinning alone is proven insufficient and
  unsafe as implemented (41). 32_funcptr csel rendering not attempted
  (time); remaining named failures unchanged from the list above
  (07, 16 perf; 20, 21, 22, 25, 31, 36, 42, 43 stale-cell family;
  32 csel function addresses; 33 varargs arity; 38 recursion_acc).
