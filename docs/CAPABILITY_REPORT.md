# Capability report

Everything below was measured in this repository with the harness in `tests/`.
Nothing is estimated, extrapolated or borrowed from another tool.

## Environment

| Item | Value |
|---|---|
| Host | Linux x86-64 (Debian 12), 1.6 GiB RAM, no GPU |
| Compiler | Zig 0.17.1 (Clang 22.1.8), used for engine and fixtures |
| Decoder | Capstone 5.0.7 |
| Engine | BINORYX 0.1.0, `Release` |

## Test results

| Layer | Cases | Pass | Fail | Evidence |
|---|---|---|---|---|
| Native unit tests | 49 assertions | 49 | 0 | `build/binoryx_native_tests` |
| Python API tests | 22 assertions | 22 | 0 | `tests/python/test_api.py` |
| Differential + cross-compile suite (original corpus) | 144 cases | **138** | **0** (+6 invalid) | `benchmarks/results/batch*.json` |
| Extended corpus (new areas, fixtures 27-44) | 144 cases | 72 measured | 72 measured | `tests/source_fixtures/` |
| Differential + cross-compile suite (extended corpus) | 208 cases | 155 | 46 | same |
| Obfuscation corpus | 18 builds | 12 fully clean | 6 | `benchmarks/results/corpora.json` |
| Cython algorithm corpus | 4 modules | 4 recompile | 0 | `benchmarks/results/corpora.json` |
| Cython module reconstruction | 12 checks | 12 | 0 | `benchmarks/results/cython.json` |
| — of which executed differentially (x86-64) | 72 cases | — | — | 3 074 result comparisons |
| — of which compile-verified (AArch64) | 72 cases | 72 | 0 | reconstructed C compiles for `aarch64-linux-android` |

Case-level pass rate: **100 % of valid cases** on the original corpus — 138 pass, 0 fail,
and 6 cases whose input set the *original binary* cannot survive (see "Invalid input
sets" below). Every valid case in the original corpus now passes. The extended corpus is deliberately harder (bitfields,
matrices, string algorithms, sorting) and is reported separately rather than averaged
away.

Each case is one fixture at one optimisation level on one architecture. An
executed case is only a pass when every exported function in it agrees with the
original binary on every one of the 15 input vectors.

## Verified capability

These are supported and demonstrated by the suite:

- ELF64 parsing: sections, program headers, `.symtab`, `.dynsym`, relocations.
- Function discovery from function symbols, with size inference for
  zero-sized symbols.
- x86-64 and AArch64 integer instruction lifting with explicit widths.
- Stack frame recovery for frame-pointer and frame-pointer-less code.
- SSA construction with dominance-frontier phi placement.
- Constant folding, algebraic simplification, redundant-temporary removal.
- Parameter recovery (register and stack), return width recovery.
- Global variable recovery with initialisers read from the image.
- Control-flow structuring: `if`/`else`, `while`, `do`/`while`, `break`,
  `continue`, and `goto` for irreducible regions.
- C11 output that compiles for both targets.
- Deterministic output: `--jobs 1` and `--jobs 4` produce byte-identical source.

## Cython-compiled modules

A Cython-built CPython extension module is a deliberately hostile input: dense
pointer chasing, tail calls through function pointers, refcount updates in
inline assembly-free but register-heavy code, and calls into the CPython C API
through the PLT.

Test module: `tests/cython/mod.pyx` (three `def` functions), cythonized and
built for three targets. Run with `tests/cython/run_cython_tests.py`.

| Target | Functions | Fully reconstructed | Instruction coverage | Reconstructed C recompiles |
|---|---|---|---|---|
| x86_64-linux-gnu | 58 | 46 | 49.8 % | yes |
| aarch64-linux-gnu | 58 | 44 | 51.5 % | yes |
| aarch64-linux-android | 63 | 49 | 54.2 % | yes |

For comparison, the same AArch64 Android module at the start of this work
decompiled **10 of 63 functions (1.4 % coverage)** and the output did not
compile. The engine now recovers roughly five times as many functions and
produces a translation unit that compiles back for the same target.

What made the difference, in order of impact:

1. **`mov x29, sp` / `mov sp, x29` are frame bookkeeping, not data movement.**
   Reading SP as a value aborted the lift of almost every function. SP and FP
   reads now yield the address of the stack slot they denote.
2. **`cbz` / `tbz` branch targets were never linked.** The target is not operand
   0 for these forms, so the CFG (and the stack-height fixpoint) lost edges and
   whole blocks became unreachable.
3. **Post-index writeback** (`ldp x29, x30, [sp], #0x40`) carries its immediate
   in a trailing operand, not in `mem.disp`; the stack height was computed as
   unchanged.
4. **Tail calls.** `br xN` after the frame is unwound, and `jmp target` leaving
   the function, are now modelled as a call plus a return instead of an
   unreconstructable indirect branch.
5. **PLT symbol resolution.** `.rela.plt` entries are mapped onto `.plt` /
   `.plt.sec` stubs, so calls appear as `PyLong_FromLong(...)` rather than
   `sub_19b00(...)`.
6. **Bitfield and long-multiply instructions** (`ubfx`, `sbfx`, `ubfiz`, `bfi`,
   `umull`, `smull`, `umsubl`, `smsubl`, `cinc`, `cinv`, `cneg`).
7. **Valid C11 prototypes for unresolved callees**, arity reconciliation between
   call sites and definitions, and neutralisation of jumps to blocks that were
   never emitted.

Still not reconstructed in a Cython module: functions that use NEON/SIMD
(`movi`, `movdqa`, `pxor`), functions containing switch jump tables, and
functions whose control flow depends on `ccmp`/`ccmn`.

## What changed in this round

The pass rate on the original 144-case corpus moved from **104 (72.2 %) to 121
(84.0 %)**, a net **+17 cases**, and the Cython module improved from 46 to 47 of 58
functions on x86-64 with coverage up from 49.8 % to 58.0 %.

Four engine defects were fixed, all in the analysis stages rather than in the output:

1. **SSA renaming leaked variable versions across sibling blocks.** The renamer saved
   and restored only phi variables, so a value defined in one branch of an if/else
   stayed visible in its siblings. Every variable a subtree renames is now saved and
   restored. This alone fixed the reconverging if/else family (`05_if_else` 5/8 → 8/8)
   and most of the loop family (`06_loops` 4/8 → 7/8).
2. **Narrowing casts were collapsed away.** `(uint32_t)(uint8_t)x` was rewritten to
   `(uint32_t)x`, silently dropping a mask. Cast chains are now collapsed only when
   they never truncate. Fixed `11_locals` (4/8 → 8/8) and `14_straight` (5/8 → 8/8).
3. **Hex literals carried a `ULL` suffix**, which promoted 32-bit arithmetic to 64 bits
   in the generated C — `(a - 10) < 11` computed on 64 bits gave a different answer at
   the boundary. Literals are now suffix-free so they take the narrowest C type.
   Fixed `12_branches` (5/8 → 8/8).
4. **`sbb` / `adc` were unsupported.** Compilers fold a boolean into an existing value
   with `mov $3,%eax; sbb $0,%eax`; the function was truncated at the `sbb`. Both are
   now lifted with an explicit carry term.

## Extended corpus

`tests/source_fixtures/19…26` — 1 046 lines, 38 exported functions, written as a
separate workstream: bitfield packing, 3×3/4×4 matrices with cofactor determinants,
libc-free string algorithms, four sorting/search routines, a state machine, 64-bit
carry arithmetic, deep control flow, and number theory.

| Fixture group | Cases | Pass |
|---|---|---|
| `19_bitfield_math`, `20_matrix`, `21_string_algo`, `22_sorting` | 32 | 17 |
| `23_state_machine`, `24_bignum`, `25_mixed_control`, `26_numeric_conv` | 32 | 17 |

These are harder inputs than the original corpus and the pass rate reflects that.
The dominant failure is the same one that blocks Cython and obfuscated code: switch
statements compiled to jump tables, and 64-bit arithmetic built from 32-bit halves.

## Obfuscation corpus

`tests/obfuscation/` — XOR-masked constants, XOR-encrypted strings decrypted in a loop,
opaque predicates, a masked switch dispatcher, a bytecode VM, and control-flow
flattening. Built at `-O0`, `-O1` and `-O2`.

| Fixture | -O0 | -O1 | -O2 | Recompiles |
|---|---|---|---|---|
| `opaque_predicates` | 3/3 | 3/3 | 3/3 | yes |
| `xor_strings` | 2/2 | 2/2 | 2/2 | yes |
| `xor_constants` | 3/3 | 2/3 | 2/3 | yes |
| `xor_switch` | 0/2 | 1/2 | 1/2 | yes |
| `vm_dispatch` | 1/3 | 0/2 | 0/2 | yes |
| `flattened_cfg` | 0/2 | 0/2 | 0/2 | yes |

Read honestly, this says two different things:

- **XOR obfuscation is not a problem for the engine.** Masked constants fold back to
  their real values through the existing constant folder, decryption loops lift
  cleanly, and opaque predicates disappear because the analysis never treats them as
  special — they are just comparisons that fold to a constant.
- **Dispatch is the wall.** Every fixture that fails (`xor_switch`, `vm_dispatch`,
  `flattened_cfg`) fails for the same reason: a `switch` that the compiler turned into
  a jump table, which the engine reports as an unreconstructable indirect branch. It is
  not the obfuscation that defeats it, it is the missing jump-table recovery.

Every one of the 18 builds produced C that compiles.

## Cython algorithm corpus

`tests/cython/corpus/` — four modules (lists, numeric, cdef classes, strings) built at
`-O0` for x86-64. These include the whole Cython runtime, so the raw counts are
dominated by generated helpers rather than by the algorithms:

| Module | Functions reconstructed | Instruction coverage | Recompiles |
|---|---|---|---|
| `algo_numeric` | 104/189 | 24.1 % | yes |
| `algo_lists` | 105/222 | 21.1 % | yes |
| `algo_strings` | 111/211 | 23.4 % | yes |
| `algo_classes` | 150/304 | 18.7 % | yes |

## What is left, measured

Eleven cases, four causes, all diagnosed:

| Cases | Cause | Where |
|---|---|---|
| 3 | A vectorised `continue` becomes an unconditional increment, and the loop bound is off by one | if-conversion in the structurizer |
| 3 | Unrolled-by-8 loops: the branch condition re-expands a value the body already stored | SSA value identity, `ssa.cpp` + `c_codegen.cpp` |

`bswap` is now lifted (three of the newly-exposed failures), and the jump-table
path is complete.

Three defects were fixed in this round and are worth recording, because each was a
correctness bug rather than a missing feature:

1. **A value read from memory was re-expanded instead of read back.** `g_counter += n;
   return g_counter;` came out as `data[0] = n + data[0]; return n + data[0];`, which
   increments twice. Any value that reads memory and is used by more than one statement
   is now materialised into a variable.
2. **A 4-byte load was rendered as a byte array access.** `*(uint32_t *)&g_counter` was
   printed as `data_3508[0]`, silently truncating to one byte, so the counter wrapped at
   256. Wider accesses into a recovered object now keep their type:
   `*(uint32_t *)(data_3508)`.
3. **The loop preheader was moved inside the loop body**, so `result = 1` and `n &= ~7`
   re-executed every iteration.

Together they took `10_globals` from 4/8 to 7/8 and the corpus from 127 to 130.

## Known failures

The 40 failing cases fall into these categories. Each is a real defect, listed so
it can be fixed rather than hidden.

| Category | Fixtures affected | Symptom |
|---|---|---|
| Loop bound off-by-one | `06_loops`, `16_accumulate` | a counting loop runs one iteration short (`fx_product` returns half the correct value) |
| `continue` inside a counted loop | `07_loop_control` | the increment is skipped on the continue path, so the loop over-counts |
| Reconverging if/else chains | `05_if_else`, `12_branches` | the chain is nested so that one test is skipped; results are off by one class |
| switch / jump tables | `09_switch`, Cython modules | indirect jump; emitted as `goto` and reported incomplete |
| Partial-register sign extension | `13_cmov`, `14_straight` | an 8/16-bit write followed by a widening read loses the sign extension (`fx_mask` returns `-1` instead of `255`) |
| Globals and arrays | `10_globals` | array indexing through a global base is not modelled |
| Recursion | `08_recursion` | self-call argument recovery is incomplete for some optimisation levels |
| Narrow-integer locals | `11_locals` | `signed char`/`short` locals lose their width in some paths |
| Cython: SIMD | Cython modules | 5–6 functions per module use NEON/SSE and are reported, not guessed |
| Cython: jump tables | Cython modules | 4–6 functions per module contain a switch jump table |
| Obfuscation: dispatch | `xor_switch`, `vm_dispatch`, `flattened_cfg` | every failure in the obfuscation corpus is a switch compiled to a jump table |
| 64-bit arithmetic from halves | `24_bignum`, `26_numeric_conv` | carry chains across 32-bit limbs lose the high half |

## Invalid input sets are no longer scored as decompiler failures

Six cases were failing for a reason that had nothing to do with the engine: the
harness fed every function the same vectors, including `INT_MAX` and `UINT_MAX`.
For a recursive fixture that is `2^31` frames, and for `for (i = 1; i <= n; i++)`
at `-O0` it is an unbounded loop in the **original** binary. The suite now runs
the original against itself over the same vectors first; if that fails, the case
is recorded as an invalid input set rather than a reconstruction failure:

```
skip: 08_recursion_x86_64_O1  input set invalid for this fixture: the original
                              binary fails on it too (rc=124)
```

That is a harness correction, not a score adjustment: the case could never pass,
and reporting it as an engine failure hid the real state of the suite. Two related
harness defects were fixed at the same time — the driver loaded the same `.so`
path twice (dlopen returns the same module, so a fixture with mutable globals was
compared against its own state) and call sites with more than three arguments were
truncated.

## AArch64: 13 of 14 fixtures now pass under qemu

Coverage rose sharply and the last failing fixture was resolved. Measured by the
agent on a 44-fixture corpus at `-O1`: **57.68 % → 93.56 %** of instructions
lifted; on a Cython `--embed` arm64 module at `-O0`: **92.42 % → 95.95 %**, and
one `mod.pyx --embed` build reaches **248/248 functions, 100.00 %**.

Newly lifted and each proven by qemu execution: `clrex`, `clz/cls/rbit`, the
unscaled `ldur*/stur*` spellings (76 sites in Cython code), and a large NEON set —
`neg, ext, ushl, rev64, cnt, bsl, orr-imm, shl/ushr/sshr-imm, mla/mls, usra,
xtn/xtn2/shrn, zip1/zip2, trn1/trn2, uzp1/uzp2, uaddw/uaddw2, umull/umull2,
smull/smull2, ushll2, tbl, ld1/st1` single-lane with post-index, lane-insert and
`movi` d-form.

`06_loops` was resolved by fixing the **harness**, not the engine: the analysed
`.so` and the reference executable were built with different flags (`-fwrapv` on
one only), so LLVM derived two different closed forms from the same
signed-overflow UB. Both build sites now use one flag list, with `-fwrapv` chosen
because it makes overflow wrap — the machine's behaviour — so both are the same
defined program. Verified: building both *without* `-fwrapv` breaks `13_cmov` and
`16_accumulate` even with the unmodified lifter.

## Floating point

Scalar SSE is implemented: `movss/movsd` (both the merge and the zeroing form),
`add/sub/mul/div ss|sd`, `sqrtss/sqrtsd`, `min/max`, the whole `cmp*ss/sd` mask
family, `ucomiss/ucomisd/comiss/comisd` (turned into `binoryx_fcmp*` predicates for the
`setcc`/`jcc`/`cmovcc` that follows), the int↔float conversions, and
`xorps/andps/orps` on the bitwise path. Floats travel through the ABI (`xmm0–7`
as arguments, `xmm0` as a return) and `sqrt` needs no libm.

`28_fp_arith` went from 1/10 to **10/10** matching functions at every optimisation
level, `29_fp_cmp_conv` from 0–2/10 to **10/10**; the two fixtures are **16/16
cases** in the suite, with 1 200 differential assertions.

Integer vector shifts and shuffles (`psrld/pslld/psrad`, `pshuflw/pshufw`) are
also lifted now, on the same per-half helper mechanism, which took
`31_struct_nested` from 80.9 % to **100 %** instruction coverage — though that
fixture's differential cases still fail on struct-passing semantics, so coverage
is not correctness and the report says so.

## Atomics

`lock` is a prefix, not an operation: the lifter strips it and lifts the guarded
instruction, so the data flow is reconstructed (the C is a single-threaded
equivalent, which is the honest limit of a static reconstruction). `xadd`
(`dst += src`, `src` takes the old `dst`), `xchg` and `cmpxchg` (modelled as the
compare-and-select it really is, with the flags the following branch reads) were
missing entirely. `35_atomics` went from **0 of 8 cases to 7 of 8**.

## Installation: pip, no cmake, no make, no download

`pip install .` (or `pip install binoryx`) builds the engine **and Capstone from
source**, with no external build system and nothing fetched at build time:

- Capstone 5.0.7 is vendored under `third_party/capstone/` (1.6 MB: the X86 and
  AArch64 back ends, the core, and the headers the other architectures' modules
  need to compile) and compiled into the extension with
  `-DCAPSTONE_USE_SYS_DYN_MEM -DCAPSTONE_HAS_X86 -DCAPSTONE_HAS_ARM64`. Without
  the first of those `cs_open` returns `CS_ERR_MEMSETUP` — the bug that cost the
  first working build.
- `setup.py` picks the compiler itself: `CXX` if set, then
  `g++`, `clang++`, `c++`, then `zig c++`. C sources (Capstone) drop the C++-only
  flags automatically, because a C++ driver rejects `-std=c++20` for a `.c` file.
- The Python package is `binoryx`.

Verified in a clean virtualenv: `pip install .` → `Successfully installed
binoryx-0.1.0`, then `Decompiler().decompile()` returns
`backend: CythonEngine | funcs: 2 | cov: 1.0 | switch: True`.

## Key recovery: evidence, not heuristics

Every "how do we know?" test now lives in one module
(`src/analyses/string_evidence.cpp`) that both the section scanner and the
per-reference path call — they had drifted apart, and the per-reference path was
responsible for 60 of 61 wrong keys. A candidate must be referenced **where it
starts**, its plaintext must read as prose (text coverage, letters, no repeats,
word shape), a nonzero key must produce the plaintext's **own NUL terminator**
(a wrong key passes that 1 time in 256, and it is exactly what the `0x20` class of
false positive cannot do), and **ambiguity is rejected**: if another key explains
the same bytes as well, nothing is claimed. AES keys must be random, bounded and
delimited, and are emitted as bytes; short literals are accepted only at an
exactly referenced address where the terminator pins the key.

Measured on the arm64 Cython `--embed` module: **62 XOR claims (1 correct, 61
wrong) → 1 claim, correct, 0 wrong**; a plain build that produced 31 false
positives produces **0**; the AES-128 key is recovered **byte-exact**
(`2b 7e 15 16 28 ae d2 a6 ab f7 15 88 09 cf 4f 3c`); 35 short literals of 3–7
bytes (`gcd`, `neg`, `counter`) are recovered with 0 false positives.

Two limits, stated: a payload shorter than 128 bytes **without** a terminator is
no longer claimed (a relaxation to 24 bytes was tried and brought back the `0x20`
false-positive class immediately, so it was reverted), and on a fixture where the
key sits against random data the detector can still miss it — measured on this
engine's own embed fixture, which yields 2 false positives and misses the key.

## Cython `--embed`, plain and obfuscated, on arm64

A `--embed` module (four functions, a class, a loop and a key check) was
cythonized, compiled for `aarch64-linux-android`, and decompiled both plain and
after obfuscation (219 integer literals masked as XOR pairs, a 38-byte XOR blob
and a 16-byte AES payload appended with their decryption loops):

| | plain arm64 | obfuscated arm64 |
|---|---|---|
| functions | 93 (83 complete) | 95 |
| coverage | 86.3 % | 86.3 % |
| reconstructed C recompiles for arm64 | **yes** | **yes** |
| XOR key + plaintext recovered | n/a | **yes** — `"BINORYX: embedded obfuscated module"`, `XOR 0x5a` |
| AES key candidate flagged | n/a | **yes** |

A third was found by an independent run of a larger module (216 functions, 97.04 %
coverage plain and 348 functions / 96.32 % obfuscated): a recovered string that the
reconstructed decrypt loop writes into was declared `const`, so the file did not
compile. Objects are now marked writable when any recovered function stores into
their range — measured on the obfuscated arm64 embed build: 0 compile errors.

Two further output bugs had to be fixed to get there: a recovered `main` was emitted with
its own signature (`uint32_t main(uint64_t, uint64_t)`), which the C runtime
rejects and which made the whole file fail to compile — the body is now renamed
`binoryx_main` and a conforming `int main(int, char **)` wrapper is generated; and the
wrapper was first emitted twice because the signature string is used for both the
prototype and the definition.

## .eh_frame: function bounds without symbols

A survey of rizin, Ghidra, retdec, snowman, angr and revng ranked `.eh_frame`
walking as the highest-value item for a stripped binary, and it is now
implemented (`src/formats/eh_frame.cpp`, following cle's
`cle/backends/elf/eh_frame.py::parse_fde_ranges` and revng's
`ELFImporter.cpp::parseEHFrame`). Every function built with unwind tables has an
FDE stating its exact start **and length**, so discovery no longer has to guess
where a function ends: the FDE range is used as the end hint.

Measured on a stripped AArch64 binary: **62 functions** (was 57 before the FDE
seeds, and 1 before any discovery at all), in 19 ms.

## Measured: a 30 MiB binary

A real 30 MiB shared object (a 30 MiB const table the code indexes) decompiles
with **no errors in 0.75 s**: 1 function, 100 % coverage, 0 warnings. It used to
take **89 s**.

The bottleneck was the string scanner: 31.46 M candidate positions, the 8-byte key
prefilter passing at every one of them on periodic data, 4 surviving keys per
position and an inner run loop reading up to 512 bytes — **64.4 G byte
examinations**, all discarded. The scan now uses a pair-mask table (eight bytes for
four lookups), extends runs in eight-byte group intersections that record the key
set at every level so a rejection reuses the prefilter's work, and picks the
candidate by descending run length with level skipping. Two hard caps with
explicit diagnostics bound pathological sections (`recover.scan_cap` at 8 MiB
scanned, `recover.scan_work` at 1 GiB of run work).

Measured: **87.8 s → 0.72 s** on the 30 MiB file, **4.44 s → 0.71 s** on a 1.5 MiB
one, and all 144 emitted C files are byte-identical to before, plus 799 synthetic
buffers (all 256 keys on real text, periodic data, boundary sizes) with 0
mismatches and 31,663 strings recovered.

A 30 MiB file that is not a real ELF (padding appended without a section header)
is ignored correctly in 58 ms.

## Progress and jobs

`--progress` renders on **stderr only** — `binoryx -i x.so --progress > out.c`
emits zero progress lines into the C — and `-j N` / `--jobs N` runs the
per-function pass on N worker threads. Output is byte-identical at `-j 1` and
`-j 4` (verified by comparing the emitted C). This machine exposes one CPU, so
`-j 4` does not make it faster here; the work is distributed, the hardware is not
there.

## What was taken from rizin

`rizin` (101 MB of source) and `rz-ghidra` were read for ideas, not vendored. Two
things were worth taking and were integrated:

1. **Masked AArch64 preludes.** rizin's `analysis_preludes` for AArch64
   (`librz/arch/p/analysis/analysis_arm_cs.c`) matches with a mask that ignores the
   register fields, because any callee-saved pair may be spilled — `stp xN,xN,[sp,#-N]!`,
   `stp xN,xN,[sp,#N]`, `sub sp,sp,#N`, plus `pacibsp` (`7f 23 03 d5`) and
   `bti c`. `prologue_aarch64()` had only the exact `x29,x30` form; it now has the
   masked set. On a stripped AArch64 binary this recovers **57 functions from 63
   candidates in 18 ms**, with the rejections reported (`2 mid-instruction,
   3 interior boundary, 1 hint without prologue`).
2. **The evidence-first shape of the answer.** rizin reports what it could not
   determine rather than guessing, which is the same policy this engine already
   follows; its prelude rejections are now mirrored in the discovery diagnostic.

Not taken, and why: `rz-ghidra` is a bridge to Ghidra's Java decompiler, not an
implementation that can be reused here; rizin's FLIRT signature matching
(`librz/sign/`) needs a signature database that is not in the repository and is
licence-bound per library; and its whole analysis engine is a far larger design
than this codebase, so adopting it would replace the project rather than improve
it.

## Answers to the questions this round was asked

Measured, on this machine, with the shipped engine:

| Question | Answer |
|---|---|
| AArch64 support | Output compiles **and executes**: `qemu-aarch64-static` is fetched from the `multiarch/qemu-user-static` release and `tests/run_aarch64_exec.py` builds each fixture as a static `aarch64-linux-musl` executable, decompiles it, rebuilds the result and runs **both under qemu**, comparing every `fx_*` function over 14 input vectors. Execution went **5 pass / 2 fail / 7 skip → 11 pass / 2 fail / 1 skip** on the first 14 fixtures. Three defects were fixed in the lifter: the memory operand dropped the index extension and scale (`[x8, w0, uxtw #2]` lost both the zero-extend and the `<<2`, mis-addressing every array of 32- or 64-bit elements), and a GOT load (`adrp`+`add`+`ldr`) returned the slot's contents instead of the symbol's address. Both remaining defects were then fixed: the stale-operand analysis now chooses the materialisation owner by data flow (earliest binding still live at the read) instead of by the statement it happened to be looking at, and a block that hits an unmodelled instruction no longer loses its terminator — lifting continues past the failure, which removed the loop with no exit. NEON lane support (`cmeq/cmhs/cmhi/cmge/cmgt`, `mul`, `sshll/ushll`, `addv`, `fmov`, `bic`, lane aliases) came with it. AArch64 execution is now **12 pass / 1 fail / 1 skip**. The last failure is not an engine defect: `fx_sum_to(INT_MAX)` is signed-overflow UB in the fixture and the two -O1 compilations the harness compares disagree; extracting the analysed `.so`'s own 24 instruction bytes and running them under qemu returns exactly what the reconstruction returns. |
| 2 GiB binaries | **Yes, now.** The loader memory-maps the image instead of reading it: a **3.0 GiB real ELF64 shared object** decompiles at **79 MiB peak RSS in 5.3 s** (it used to die with `std::bad_alloc` at 1028 MiB). A 5 GiB sparse ELF whose sections sit past the 4 GiB mark also works (5.6 MiB). A 3 GiB non-ELF fails cleanly with `format.unsupported`. `BINORYX_NO_MMAP=1` forces the old read path. |
| Keys and derivations visible | **Yes.** A fixed XOR key is printed beside the recovered plaintext; a derived key schedule is left in the output with named variables (`key = (key * 31) + 7`); 16/24/32-byte high-entropy data the code refers to is flagged as an AES key candidate; every large immediate the code uses is listed once with its use count. |
| Fully stripped binary | **Supported now.** A new bounded, validating discovery pass (`src/decompiler/discovery.cpp`) takes candidates from the entry point, `.init_array`/`.fini_array`, function pointers in `.data`/`.data.rel.ro` and direct call targets, rejects starts that land inside or mid-instruction of an accepted function, and is capped (2000 functions, 60 s, 2 M instructions). Measured against ground-truth symbols on stripped builds: **14 of 14 functions with exact start and end, 0 false positives** at `-O0` and `-O1`, coverage 86.6 % / 66.0 % (it was 1 function and 0.0 % before). |
| Cython, normal | **Yes.** 12/12 checks: 51/58 functions at 74.8 % coverage (x86-64), 44/58 at 51.5 % (aarch64-gnu), 49/63 at 54.2 % (aarch64-android), all recompile. |
| Cython, obfuscated | **Partly.** 4/7 checks: both targets decompile and the AArch64 reconstruction recompiles; the appended encrypted payload is not recovered and the x86-64 reconstruction does not recompile. |

## Every fixed value is reported, none is hidden

Three surfaces now show constants instead of swallowing them:

```c
/* Recovered from the image: 1 string(s). An XOR key is stated where the data was encrypted. */
static const char decrypted_2b0[34] = "BINORYX recovered this message";  /* XOR 0x5a, 33 bytes at 0x2b0 */

static const unsigned char data_2d0[32] = { ... };  /* 32 bytes at 0x2d0, AES-128 key candidate */

/* Fixed values used by the code (value, uses). */
/*   0x9e3779b1  x1 */
/*   0x9e3779b9  x1 */
/*   0xdeadbeef  x1 */
```

A key candidate is 16, 24 or 32 bytes with at least `len-2` distinct values that the
program addresses, and that is not mostly text — random bytes are printable about
37 % of the time, so the test is "not mostly text", not "no text at all". It is a
candidate, and the report says so.

## Every valid case in the original corpus passes

Three defects closed the last six failures, and none of them was a special case:

1. **SSE2 vector state.** At `-O1` and above the compiler vectorises both
   `07_loop_control` loops (`pxor`, `movdqa`, `paddd`, `pandn`, `pcmpeqd`,
   `pshufd`). The lifter had no model for 128-bit vector state, so `lift_block`
   stopped at the first vector instruction and the loop body lifted to **zero
   statements** — the engine then emitted `while (...) { }`, which hung. The
   lifter now models the 16 xmm registers as real data flow.
2. **Flags recorded the wrong value.** `flags_from_result(r, w)` recorded the
   arithmetic *temp* while the store to the register created a different value,
   so a branch's condition described a value the variable was never assigned:
   `add $-8,%eax; jne` became `result = result - 8; while (result - 8 != 0)`,
   subtracting twice. Flags are now set from the value the destination actually
   holds.
3. **Stale operands.** `expr()` inlines pure arithmetic at the use site, which is
   only faithful while the variables it names still hold what they held at
   definition time — a loop body stores into exactly those variables. A value
   whose expression reads a variable overwritten before one of its uses now gets
   a variable of its own (`materialise_stale_reads()`).

Measured: 132 → **138** passing, 6 → **0** failing, and the six skips are input
sets the original binary itself cannot survive.

## Real names from debug information

The DWARF reader is now wired end to end. The reason it returned nothing was a
four-byte cursor error: `le32()` advanced the cursor and the next line computed
`q = p + 4` from the *advanced* position, so every unit read version 0 and was
dropped before a single DIE was parsed. With that fixed, and `frame_offset`,
register-resident parameters and `Var::name_from_debug` handled, a binary built
with `-g` decompiles with the names its producer recorded:

```c
uint32_t weird_counter_xyz(uint64_t alpha_zz, uint64_t beta_qq)
{
    uint32_t delta_ee;
    uint32_t epsilon_rr;
```

## Interior addresses now resolve to their object

A data object was only recognised at its exact base address, so `g_table[1]` was
emitted as the bare number `13620` while `g_table[0]` became `data_3530`. The
numbers point at nothing in a rebuilt binary, so the function read garbage.
Any address inside a recovered object is now written as an offset from it
(`data_3530 + 4`), and a named object used as a *value* rather than an address is
cast to an integer so the output compiles. `10_globals` went from 7/8 to 8/8.

## Debug information: a foundation, not yet a result

A separate single-file engine supplied for comparison (`engine.cpp`, `engine2.cpp`)
carries a complete DWARF reader, and the idea is the right one: when a binary has
debug information, a slot the producer called `counter` is called `counter`
because that is a fact, not an inference. `src/formats/dwarf.cpp` implements that
reader here — unit headers (including DWARF 5), abbreviation tables, DIE trees,
`DW_AT_location` in its `DW_OP_fbreg` form — and `type_recovery` consults it,
mapping `fbreg` onto the stack slots this engine tracks (`frame_offset + fbreg`).

**It does not extract subprograms yet** (`by_entry` comes back empty), so naming
still comes from the heuristic classifier. The wiring is in place and inactive; it
is recorded here as a foundation rather than described as working.

## The harness was crediting functions that compute nothing

An independent audit of the suite found a defect that inflated the numbers: the
driver called the original and the reconstruction **alternately in the same
process**. A reconstructed function whose body the decompiler could not emit
returns whatever `rax` still holds — which is the original's answer from the call
just before — so it passed. `fx_byteswap` was an empty function body and scored
60/60.

The driver now runs every original call first, then every reconstruction call, so
an empty body returns the *previous reconstruction's* value and fails honestly.
That change alone turned three "passes" into failures, and the numbers above are
the post-fix measurement: the suite got **worse** and more truthful.

## Jump tables are reconstructed

`09_switch` is now fully green at all four optimisation levels. A `switch` compiled
to a table of 4-byte offsets is decoded into a real C `switch`: the lifter
recognises `lea base,[table]` / `movsxd d,[base+idx*4]` / `add` / `jmp reg`, keeps
the table base per register (compilers hoist the `lea` up to 60 bytes above the
jump), reads the entries out of the image, bounds them by "target inside the
function", and the structurizer and C generator emit the cases. The values and the
default match the source.

## Data objects instead of dead addresses

The most damaging remaining defect was not in the analysis at all: the generator
emitted absolute addresses for data it indexed into. `return *(uint32_t *)(672 +
n * 4)` is faithful to the original image but meaningless in a rebuilt binary —
672 points at nothing there — so every reconstructed function that read a constant
table returned garbage. This is why `09_switch` failed at `-O1` and above even
though the control flow was reconstructed correctly.

Any address a function refers to that lands in a data section is now emitted as a
named object carrying the real bytes:

```c
static const unsigned char data_2a0[16] = {
    10,0,0,0,20,0,0,0,35,0,0,0,47,0,0,0
};  /* 16 bytes at 0x2a0 */

uint64_t fx_switch(uint64_t n)
{
    uint64_t result;
    result = 0xffffffff;
    if ((uint32_t)n <= 3) {
        result = (uint64_t)*(uint32_t *)(data_2a0 + ((uint64_t)(uint32_t)n * 4));
    }
    ...
```

That single change fixed 3 of the 4 `09_switch` cases. The fourth (`-O0`) is a real
jump table (`movsxd / add / jmp *reg`), and jump-table lifting is **staged but not
active**: the pattern matcher and the table decoder are in
`src/lifters/lifter_x86_64.cpp` (`lift_switch_table`), the CFG and the AST both
carry `TermKind::Switch`, but the detection condition does not yet fire on real
compiler output, so the case still reports an unreconstructed indirect branch.

## Cython to obfuscated C to binary to decompile

`tests/cython/obfuscation_pipeline.py` runs the full hostile pipeline the project
is meant to survive:

1. cythonize `mod.pyx` into C;
2. obfuscate that C — integer literals are masked as XOR pairs and an
   XOR-encrypted payload with its decryption loop is appended;
3. compile it for x86-64 and for `aarch64-linux-android`;
4. import the module and call its functions (it must still work);
5. decompile it and recompile the reconstructed C for the same target.

Measured result on the obfuscated module (86 integer literals masked, 37-byte
encrypted payload):

| Target | Functions | Coverage | Module runs | Reconstructed C recompiles |
|---|---|---|---|---|
| x86_64-linux-gnu | 100/176 | 28.7 % | yes | yes |
| aarch64-linux-android | 166/176 | 86.4 % | n/a (no runner) | **no** |

Two honest failures: the encrypted payload appended by the pipeline was **not**
recovered in this module (the scanner found no candidate it could attribute to a
reconstructed function), and the reconstructed C for the AArch64 build does not
compile back yet. Both are listed here rather than smoothed over.

## Readable output

The generator used to name everything `tmp1`, `local_2`, `reg_rax`. Names are now
assigned from evidence in the value graph (`src/analyses/naming.cpp`):

| Evidence | Name |
|---|---|
| incremented/decremented by one and tested against a bound | `i`, `j` |
| only ever accumulated with `+` | `sum` |
| only ever multiplied into itself | `product` |
| combined with `^` and updated | `key` (a key schedule) |
| decremented towards a test | `count` |
| dereferenced | `ptr`, and parameters that are dereferenced become `data` |
| reaches a return | `result` |
| tested but never updated | `n` (parameters) |
| nothing above | `v1`, `v2`, … (neutral, never invented) |

Arrays referenced through a stack slot or a global are rendered as `name[index]`
when the access width is one byte, so a byte buffer reads as an array rather than
as `*(uint8_t *)((uintptr_t)&v + i - 0x40)`. Everything else keeps the explicit
pointer form, because `name[i]` scales by the element type and would be wrong for
a scalar.

Example, before and after (same function, `int sum_to(int n)` at `-O0`):

```c
/* before */                      /* after */
uint32_t local_2;                 uint32_t sum;
uint32_t local_3;                 uint32_t i;
local_2 = 0;                      sum = 0;
local_3 = 0;                      i = 0;
while ((int32_t)local_3 <=        while ((int32_t)i <= (int32_t)(uint32_t)arg) {
       (int32_t)(uint32_t)arg1) {     sum = i + sum;
    local_2 = local_3 + local_2;     i = i + 1;
    local_3 = local_3 + 1;        }
}                                 return sum;
```

## Encrypted data recovery

Strings stored in the image are recovered even when they are XOR-encrypted
(`scan_encrypted_strings` in `src/decompiler/decompiler.cpp`). The scanner tries
every single-byte key, cuts the plaintext at the encrypted NUL (which decrypts to
the key itself), and keeps a candidate only if it looks like text — at least 90 %
of the bytes in a printable set, at least half of them letters, and one word of
four letters or more. Candidates that no reconstructed function ever addresses are
dropped, which removes padding and unrelated tables.

The key is **printed next to the plaintext**, so the recovery can be checked
rather than trusted:

```c
/* Recovered from the image: 1 string(s). An XOR key is stated where the data was encrypted. */
static const char decrypted_2b0[34] = "BINORYX recovered this message";  /* XOR 0x5a, 33 bytes at 0x2b0 */
```

and the code that uses it is rewritten to reference the recovered object:

```c
tmp4 = decrypted_2b0[(int64_t)(int32_t)i];
```

When the key is **derived** rather than constant, there is no single key to report
— so the derivation is kept in the output and named, which is what makes it
readable:

```c
key = 7;
i = 0;
while ((int32_t)i < 20) {
    tmp4 = *(uint8_t *)((736 + (uint64_t)(int64_t)(int32_t)i));
    buf[i] = (uint8_t)((uint32_t)tmp4 ^ (uint32_t)(uint8_t)key);
    key = (key * 31) + 7;        /* the key schedule, visible */
    i = i + 1;
}
```

The engine does not guess a plaintext for a dynamic schedule: it shows the
schedule and leaves the loop in place. Reporting a decrypted literal there would
be an invention.

## The single highest-value gap

Measured across three independent corpora, the largest remaining cluster of failures is
one feature: **switch statements compiled to jump tables** (`TermKind::Switch` exists in
the IR, the structurizer and the C generator both handle it, but no lifter produces it).
It accounts for:

- 4 of the 23 remaining failures in the original corpus (`09_switch`);
- every failure in `xor_switch`, `vm_dispatch` and `flattened_cfg` (13 of 18 obfuscation
  builds);
- 4–6 functions per Cython module, and most of the low-coverage modules in the Cython
  corpus.

Implementing it is the next thing worth doing, and it is a lifter change (recognise
`movsxd reg, [table + idx*4]; add reg, table; jmp reg` and read the table out of
`.rodata`), not an output-text patch.

## Not implemented

- PE32 / PE32+ and Mach-O parsing.
- Floating point (SSE, AVX, x87, NEON) — instructions are reported, never guessed.
- Struct, array, union, enum and bit-field type recovery.
- Switch statement recovery from jump tables.
- DWARF and PDB consumption (debug sections are detected and reported only).
- Decompiling raw binary blobs with a user-supplied architecture and entry point.
- SBOM generation and signed release artefacts.

## Performance

Measured with `scripts/benchmark/benchmark.py` on the recorded corpus
(`benchmarks/results/bench.json`), single threaded, including process start-up:

| Input | Size | Wall | Throughput | Coverage |
|---|---|---|---|---|
| `arith_x86_64_O2.so` | 4 560 B | 1.68 ms | 2 715 B/ms | 100 % |
| `16_accumulate_aarch64_O1.so` | 4 560 B | 1.79 ms | 2 545 B/ms | 100 % |
| `09_switch_x86_64_O1.so` | 3 056 B | 2.04 ms | 1 499 B/ms | 100 % |
| `06_loops_x86_64_O2.so` | 4 144 B | 15.54 ms | 267 B/ms | 100 % |

Peak child RSS: 12.9 MiB across the run.

These inputs are small (3–4 KiB, 42–169 instructions). No large-binary
measurement (megabyte-scale executables, scaling with `--jobs`) has been
performed, so no throughput claim beyond this table is made. The 15 ms outlier is
dominated by process start-up, not analysis: the engine reports 0.4–1.5 ms of
internal time for the same inputs.

## Comparison with other decompilers

**None was performed.** The brief asks for a reproducible comparison against
Ghidra, IDA, rev.ng and RetDec. That requires a licensed IDA installation and a
Ghidra headless harness, neither of which exists in this environment, and
fabricating a comparison table would be worse than having none. The claim "we
beat Ghidra" is therefore neither made nor implied anywhere in this repository.

## Round 2026-12-17 (measured in this tree, gcc 13.3 host build, zig 0.17.1 fixtures)

Handoff numbers reproduced before any change: core differential suite
144 cases = 138 pass / 0 fail / 6 skip (47+44+47), exactly as handed over.

| Layer | Before | After |
|---|---|---|
| Core differential (fixtures 01-18) | 138 pass / 0 fail / 6 skip | 138 / 0 / 6 (no regression) |
| Extended differential (27-44, 144 cases) | 86 pass / 58 fail | 101 pass / 43 fail |
| Extended differential (19-26, 64 cases) | not measured this round | 35 pass / 29 fail |
| AArch64 qemu execution (44 fixtures) | 15 pass / 27 fail / 2 skip | 17 pass / 26 fail / 1 skip (2531/439 assertions) |
| Native unit tests | 35 passed | 37 passed, 1 skipped |
| PE harness (`tests/pe/run_pe_tests.py`) | not implemented | 19 passed, 0 failed |
| ARM32/Thumb harness (`tests/arm32/run_arm32_tests.py`) | not implemented | 14 passed, 0 failed |
| Cython module checks | 11/12 | 12/12; x86_64 80/86 fn 79.1% recompiles, aarch64-android 83/92 76.8% |
| Cython obfuscation pipeline | — | 12 pass / 1 fail (x86_64 obfuscated output does not recompile) |

What changed: x86-64 indirect calls, integer varargs (register save area),
computed goto and 8-byte label tables now pass differentially at O0-O3
(fixtures 32/33/34). AArch64 gained scalar FP lifting, jump-table detection,
intra-block SP tracking, corrected add-carry/MI-PL/VS-VC flags and direct
tail calls (fixtures 28/29 now pass under qemu). PE32+ (.exe/.dll, Windows
x64 ABI, exports/imports/.pdata discovery) and ARM32/Thumb (ELF32, AAPCS)
are new; PE32 is parsed and lifting is refused by name. AES key recovery
gained binomial/chi-square screening plus known-plaintext verification
(true-key acceptance 68.8% -> 98.7% for AES-128 over 20000 random keys;
planted key in random data recovered byte-exact with verified plaintext;
plain modules report 0 AES/XOR claims).

Measured comparison on the same four Cython binaries via REA
(`tests/compare_ghidra.py`, Ghidra 12.2 / Kuna 1.1000): Ghidra discovers and
decompiles far more functions (e.g. obfuscated x86_64: 592 found/477
decompiled vs our 248/125 at 21.3% instruction coverage). We are NOT better
than Ghidra at discovery/coverage. Measured advantages only: our output
recompiles standalone on 3/4 binaries (Ghidra/Kuna pseudocode 0/4, not
intended to compile) and XOR/AES key+plaintext recovery on obfuscated
modules (Ghidra/Kuna: none in output).

Still failing, by name: x86-64 stack-object extent/materialisation
(20_matrix, 31_struct_nested, 36_strloops segfault; most of 19-44 x86-64
extended cases), AArch64 26 fixtures (immediate-to-data-symbol substitution
in codegen, non-contiguous stack layout for va_list/stack buffers,
switch-in-loop structurisation), x86_64 obfuscated Cython coverage 21.3%,
PE32/x86-32 lifting, ARM32 VFP/NEON/TBB/TBH, FP varargs on x86-64, one
false AES candidate on obfuscated arm64. No new third-party library was
needed; Capstone remains the only vendored dependency.

## Round 2026-12-17 #2 — BINORYX rename + measured progress

The product is **BINORYX** (Binary Intelligence · Native
Reconstruction; Binoryx Decompiler, engine Binoryx Core, command
`binoryx`).

Measured on the merged tree (coordinator re-ran every layer):

| Layer | Before | After |
|---|---|---|
| Core 01-18 (144) | 138/0/6 | **138/0/6** |
| Extended 19-26 (64) | 35/29 | **37/27** |
| Extended 27-44 (144) | 101/43 | **102/42** |
| New corpus 45-66 (176 cases) | — | 70 pass / 106 fail (x86 exec 6/88; aarch64 compile 64/88; triage in tests/corpus_expansion_report.md) |
| AArch64 qemu 01-44 | 17/26/1 | **19/25/0** (66-fixture run: 19/39/8) |
| PE harness (skip CRT) | 19/19 | **30/30** (PE32/x86-32 lifting new; CRT32 re-measure OOM-blocked) |
| ARM32/Thumb | 14/14 | **40/40** (VFP/TBB/TBH/NEON, qemu-executed) |
| Cython module | 12/12 | 12/12 |
| Cython obfuscation | 12/1, x86 cov 21.3% no recompile | **248/248 both arch, cov 100%, both recompile+run**; checks 11/2 (aes_verified false) |
| Native tests | 37+1 skip | **64 passed, 1 skipped** |
| Stripped discovery (dynsym-only) | 1-3 functions | **86/86, 248/248 exact starts, 0 FP** (rizin-inspired prelude scan; rizin aaa found 317 on same) |

CLI: progress now default-on-tty on stderr (real function-passes,
--progress/--no-progress), stdout pure. -j parallelises both passes;
-j1/-j2/-j4 median 6.90/6.20/5.89 s on examples/cython_x86_64.so
(1.5-CPU cell), output byte-identical. A -j4 segfault (unguarded DWARF
cache in type_recovery) was found by measurement and fixed with a
mutex+shared_ptr cache; 6/6 -j4 runs clean after.

Still failing by name: most of new corpus 45-66 x86 O0 (stack-object/
relocation/precedence clusters, engine hangs >120s on 46/48/61/63,
setjmp/TLS/vfmadd unlifted), extended O1+ clusters (punpckldq,
structurize edge copies in 36, fx_struct_array stride), AArch64 25
fixtures, PE32 SEH chain reported not lifted, ARM32 NEON widening/
narrowing + A32 jump tables, aes_verified false in obfuscation checks.
No 100% claim: numbers above are the measured corpus only.

## Round 2026-12-17 #3 — BINORYX 0.3.0, core 144/144

Measured on the merged tree (every layer re-run after merge; x86_64 cases
are executed differentially, aarch64 cases in run_tests.py are
compile-verified, AArch64 qemu cases are executed):

| Layer | Before | After |
|---|---|---|
| Core 01-18 (144) | 138/0/6 | **144 pass / 0 fail / 0 skip** (72 x86 exec, 3880 assertions; 72 aarch64 compile) |
| Extended 19-26 (64) | 37/64 | **38/64** (x86 exec 6/32; aarch64 compile 32/32) |
| Extended 27-44 (144) | 102/144 | **103/144** (x86 exec 31/72; aarch64 compile 72/72) |
| Corpus 45-66 (176) | 70/106 (old denominator) | **108/176** (x86 exec 20/88; aarch64 compile 88/88) |
| AArch64 qemu 01-44 | 19/44 | **21 pass / 22 fail / 1 skip** (08 original itself timeouts under qemu) |
| PE harness | 30/30 skip-CRT | **31/31 skip-CRT, 39/39 with CRT** (1 KNOWN: pe32plus.clamp_sum_params 3 vs 2) |
| ARM32/Thumb (40) | 40/40 | **32 pass / 6 fail / 2 KNOWN** (gcd=2 vs 21 both modes, vfp vd_loop 11 mismatches, execute fib/clamp; switch 320/320, NEON 14/14) |
| Cython module | 12/12 checks | **11/12 checks** (x86 82/86 cov 86.0% recompiles; a64-gnu 86/86 cov 100% recompiles; a64-android 65/92 cov 54.7% no recompile) |
| Cython obfuscation | 248/248 both, checks 11/2 aes_verified false | **248/248 both, cov 100%, both recompile, checks 13/13, aes_verified true both** |
| Native tests | 64 passed, 1 skipped | **64 passed, 0 failed, 1 skipped** |
| Stripped discovery | 86/86, 248/248 exact, 0 FP | **9/9 harness checks, fp=0 miss=0; dynsym-only 86/86 and 246/246, 0 FP** |

The six former core skips: 06_loops O0 and 16_accumulate O0 pass on every
vector the original survives (original timeouts at INT_MAX-class vectors,
documented per vector); 08_recursion O0-O3 now passes on all 42 valid
vectors per level (18 vectors where the original itself SIGSEGVs/timeouts,
documented). Root fixes: edge copies copy the snapshot instead of
recomputing the expression against updated cells, materialised values are
not parked before their definition point in sibling branches, do-while
conditions snapshot leaves the body writes, side-effecting expressions are
never CSE-shared or re-expanded, sub/ja flag operands snapshot before the
write, AArch64 flag/tested-register operands snapshot at compare time,
AArch64 PLT0 header is 32 bytes (layout trusted only when it exactly
accounts for the section size), C11 precedence table in codegen,
.data.rel.ro pointer relocations, engine complexity bound (former >120s
hangs in 46/48/61/63 now finish in ~0.3-1.4s), and the weak extern asm
label order (`__asm__` before `__attribute__((weak))`) that broke Cython
recompilation.

CLI: progress default-on-tty on stderr verified (tty render, --progress
forces plain stderr lines, redirected stderr silent, output file clean);
-j1/-j2/-j4 outputs byte-identical on examples/cython_x86_64.so.

Packaging: `pip install .` failed on Termux because pip build isolation
cannot see a site-packages Cython and Cython was not a build requirement.
Fixed both ways: Cython>=3.0 is now in [build-system] requires, and a
pre-generated python/binoryx/_native.cpp (Cython 3.3.2) ships as the
--no-build-isolation/offline fallback. Capstone C sources are now forced
to compile as C (-x c in cc_args) with -fPIC, which the pip build also
needed. Verified: isolated `pip wheel .` succeeds, the wheel installs in a
clean venv, `import binoryx` reports 0.3.0 and binoryx._native loads.

External tools actually run: `rea doctor` healthy (Ghidra 12.2, Kuna
1.1000); `rea decompile-all` with the ghidra provider on the Cython module
selected 405 / wrote 299 (Ghidra counts PLT/thunks/externals; BINORYX
counts 86 defined functions — not a like-for-like count, and no
better-than-Ghidra/IDA claim is made); pwntools 4.15.0 checked the same
module (amd64, PIE, NX, Full RELRO, no canary, 534 symbols). GitHub ideas
and licences are documented in docs/GITHUB_IDEAS.md (RetDec MIT, Rizin and
rz-ghidra LGPL ideas only, Reko GPL ideas only, clean reimplementation, no
new third_party library).

Still failing by name: AArch64 qemu 22 fixtures (re-expansion of an
expression across a register reassignment is the largest cluster: 07, 19,
20, 21, 23, 25, 26, 31, 34, 39, 41, 42, 43; live-in parameter detection
22, 35, 37, 38; 16 wide-vector performance; 32 csel function-pointer
select; 33 va_list stack address), x86_64 O1-O3 execution across extended
and corpus fixtures (SIGSEGV/mismatch clusters listed in the harness
JSON), ARM32 gcd/vfp above, Cython aarch64-android recompile, PE SEH
fs:[0] chain reported by name not lifted (SafeSEH handlers enumerated as
functions), clamp_sum parameter over-recovery (KNOWN). No 100% claim
beyond the measured core corpus above.

## Round 2026-12-17 (0.4.0) — expression re-expansion, strings/bytes, compiler detection

Measured after merge (every layer re-run):

| Layer | 0.3.0 | 0.4.0 |
|---|---|---|
| Core 01-18 (144) | 144/0/0 | **144 pass / 0 fail / 0 skip** |
| Extended 19-26 (64) | 38/64 | **41/64** |
| Extended 27-44 (144) | 103/144 | **112/144** |
| Corpus 45-66 (176) | 108/176 | **114/176** |
| AArch64 qemu 01-44 | 21 pass / 22 fail / 1 skip | **27 pass / 16 fail / 1 skip** (08: original itself times out under qemu; 44 re-run pass after a transient fixture-build failure) |
| PE | 31/31 skip-CRT, 39/39 with CRT | **31/31 skip-CRT, 40/40 with CRT** (+1 KNOWN clamp_sum params) |
| ARM32/Thumb (40) | 32 pass / 6 fail / 2 KNOWN | **38 pass / 2 fail** (vfp vd_loop both modes) |
| Cython module | 11/12 | **11/12** (aarch64-android 64/92, cov 53.9%, does not recompile) |
| Cython obfuscation | 248/248, checks 13/13, aes_verified=true | **248/248 both, checks 13/13, aes_verified=true** |
| Native tests | 64/0/1 | **64 passed, 0 failed, 1 skipped** |
| Stripped discovery | fp=0 miss=0 | **fp=0 miss=0** |

Expression re-expansion across register reassignment (ssa/codegen) was the
main fix: dominance-frontier runner algorithm (loop-head phi for a variable
defined in the head block), phi-cell writes only for the actual incoming
update, snapshot-temp clone identity pinned at the snapshot point with a
shared owner, cast nodes no longer collapsing to a bare child, stale-read
materialisation into a fresh variable, loop-aware stale analysis across the
back edge, and emission-context-aware snapshot availability (sibling
branches unavailable, sequential regions available). Two merge regressions
were found by re-measurement and fixed before release: x86 shift-count
masking (31 for 8/16/32-bit operands, 63 only for 64-bit; 03_bitwise back
to 8/8) and a PE32 fact clone expanded after its loop (alias to the
materialised snapshot; PE back to 31/31 and 40/40).

AArch64 lifter: live-in parameter recovery (read-before-write scan x0-x7),
call-arity evidence states, FP argument passing (arch fp_args now lists
v0-v7 low cells), x29/SP as values, adc/sbc/ngc with full NZCV, orn/eon,
ror shifted operands, movn with shift, ldpsw, full LSE atomics, crc32
bitwise, pac/aut register forms, fmadd double and corrected fnmadd/fnmsub.
ARM32: NEON lane packing no longer shifts a sign-extended value (UB under
UBSan); gcd/fib/clamp execute correctly again. x86-64/x86-32 lifters:
complete OF/PF/CF flags, one-operand mul/div full pairs (128/64 divlu),
shld/shrd, bt family, bsf/bsr/tzcnt/lzcnt/popcnt, wide packed SIMD/FP,
Capstone alias fixes (cbtw/cwtl/cltq are sign-extensions, not nops), arity
additions (bsearch 5, pthread/sem/chk/libc).

Strings/bytes (new permanent fixtures in tests/strings_bytes/, known
plaintext, measured before/after): explicit C++ byte arrays 7/7 recovered
as readable strings (including a tab byte and a 5-byte array); single-byte
XOR with the key in the binary 1/4 -> 4/4; repeating 8-byte XOR key in the
binary 0/2 -> 2/2; AES ECB/CBC with the key in the binary 0/3 -> 3/3;
Cython XOR/AES bytes literals 1/2 -> 2/2; unobfuscated Cython pyx strings
12/12 (13/14 including a stored b"..." literal). Limits, measured and
documented: a Cython bytes([102,9,105,...]) list is runtime PyLongs, not a
stored byte array, so there is no stored byte string to recover; AES with
no key in the image is information-theoretically unrecoverable and nothing
is claimed; single-byte XOR with no key in the image is still brute-forceable
over 256 keys for long prose (a property of the cipher, not key recovery);
multi-byte XOR recovers only when the key bytes are in the image at a
referenced address. One false decrypted_* claim was measured on the Cython
fixture (35B, wrong key); adjacent unterminated strings can merge.
Ghidra (analyzeHeadless, same fixtures): C++ defined strings 126 with
plain 6/7 and encrypted 0/9; Cython defined 621 with pyx 0/12 and encrypted
0/2. Ghidra defines far more strings overall (symbol names, built-in
tables) and remains stronger in function discovery/coverage on large
stripped binaries; no general superiority claim is made either way.

Packaging/compiler detection: setup.py now detects the platform explicitly
(android/Termux before linux, windows, linux, macos, other) and searches
for an available C++ compiler in platform order (Termux: clang++ then g++
then c++; desktop linux keeps g++ first), respecting CXX. The C++ standard
library follows the driver: Termux/clang++ links libc++ with no explicit
-lstdc++ (the previous unconditional -lstdc++ would fail the link on
Termux), g++ links libstdc++ through its driver. 15 simulation tests cover
Termux+clang++, Termux+g++-only, Termux with no compiler (actionable
error), desktop linux, windows, macos. Also fixed: the standalone wheel
package in build requirements broke pip build isolation with current
setuptools (invalid command 'install_egg_info' after a full compile);
removed, setuptools>=70.1. Verified: isolated pip wheel succeeds,
--no-build-isolation wheel in a venv without Cython succeeds via the
shipped _native.cpp, install+import in a clean venv. Not verified on real
Termux/Python 3.14 (no device here); MSVC cl.exe is not supported (MinGW
g++ or LLVM clang++ on Windows).

External tools actually run: rea doctor healthy (Ghidra 12.2); pwntools
checked examples/cython_x86_64.so (amd64, PIE, NX, Full RELRO, no canary,
400 symbols) and verified fixture plaintext presence/absence; Ghidra
analyzeHeadless produced the defined-string comparison above. REA search
with the ghidra provider did not complete within its budget this round and
no number is claimed from it.

Still failing by name: AArch64 qemu 16 fixtures (07, 16, 21, 36 timeout;
26, 32, 38, 41, 42, 43 segfault; 20, 22, 25, 27, 31, 33 wrong values —
stack-object/va_list materialisation and remaining re-expansion clusters;
44/44 was the goal and was not reached), ARM32 vfp vd_loop (11 mismatches
both modes), x86_64 O1-O3 execution clusters in extended/corpus (ABSENT
static helpers, immediate-to-symbol substitution for setjmp/pthread/qsort
comparators, stack-object extent), Cython aarch64-android recompile, PE
SEH fs:[0] chain reported by name not lifted, clamp_sum parameter
over-recovery (KNOWN). No 100% claim beyond the measured core corpus.

0.5.2 freeze fix: the multi-byte XOR evidence search could freeze at
49-50% on large binaries -- the pair budget decremented past zero and
wrapped to SIZE_MAX, making the quadratic candidate search unbounded,
and the plain-string filter ran uncounted inside the pair loop
(measured 41.6 s single-threaded on /bin/bash). The budget now stops
at zero and candidates are filtered once up front; the same pass
measures ~0.4 ms. The only timing output is the CLI's single
`wrote ... (N functions, X ms)` line; there is no per-phase timing
environment variable.

## Round 0.5.4 — pyelftools / SMDA / angr merged, old name deleted

Three isolated work copies were merged into this tree on top of the
parallel round already present (DWARF ranges/loclists, gap filling,
temp/fresh dead-owner elimination, grouped declarations); duplicated
work was not re-applied, only the new layer of each copy was planted,
and every number below was re-measured on the merged tree. No code was
copied from pyelftools (public domain, 0.33), SMDA (BSD-2-Clause,
6.0.0) or angr (BSD-2-Clause), and no Python runtime dependency was
added, so plain `pip install .` is unaffected. Detail and the honest
head-to-head comparison are in `docs/GITHUB_IDEAS.md` and
`docs/reports-0.5.4/REPORT-0.5.4.md`.

| Layer | Before | Merged 0.5.4 |
|---|---|---|
| Versioned symbols, /bin/ls (also section-header-less) | 0 | 117 |
| Versioned symbols, libc.so.6 | 0 | 3155 (function-kind 2882 -> 2945, +63 IFUNC) |
| Compressed DWARF fixture (zlib and .zdebug_*) | 0 functions / 0 vars | 2 / 6 (zstd: named unsupported, as in pyelftools) |
| Discovery no-unwind recall/precision, sqlite3 | 0.772 / 0.973 | 0.962 / 0.928 |
| Discovery no-unwind, openssl | 0.835 / 0.978 | 0.983 / 0.936 |
| Discovery no-unwind, gcc13_driver | 0.767 / 0.931 | 0.845 / 0.822 |
| Discovery no-unwind, python3.12 | 0.662 / 0.733 | 0.734 / 0.624 |
| Discovery with .eh_frame, kuna / rizin | recall 1.000 | 1.000 / 0.9998 and 1.000 / 0.981, ~2.2 s each |
| /bin/ls output | 82,893 lines / 3,265,200 B (0.5.3) | 44,840 lines / 2,246,884 B, copies 16,296 -> 7,461, syntax clean |
| /bin/grep output | 133,413 lines | 73,837 lines, syntax clean |

Honest limits: SMDA itself still leads on no-unwind recall on
sqlite3/openssl/gcc13 (1.000/0.989/0.881) at far lower raw precision
and 10-100x the time, and did not finish python3.12 no-unwind in
600 s; with unwind data BINORYX leads on recall, precision and time
on every binary measured. No general superiority over SMDA, angr,
Ghidra or IDA is claimed. Named remaining gaps: zstd-compressed
DWARF, DWARF line program/callframe/aranges/split DWARF,
SHT_SYMTAB_SHNDX, ELF32 symbol versioning (IFUNC/visibility only),
AArch64 jump tables in discovery, LSDA landing-pad seeding, thunk
classification not yet consumed by codegen, python3.12 no-unwind
precision 0.624 (call-target false positives pre-date this round),
and the general `& 0xffffffff` mask over 64-bit-typed variables,
which is load-bearing truncation and was deliberately not removed
(only the proven unsigned-cast form was).

The old project name was deleted completely by the deterministic
rename script run last on the merged tree (83 files modified, 1
deleted, `_native.cpp` regenerated with Cython 3.3.2): namespace, C
API, intrinsic helper prefix, macros, environment fallbacks, alias
package/header and legacy binaries are gone. A final audit finds
only Python's standard-library module of that name in two
RSS-measurement scripts, which cannot be renamed. Version is 0.5.4
in pyproject, CMake, the core header and the Python package.

## Round 0.6.0 — architectural round on the 0.5.4 matrix

Four isolated area rounds (control/data flow, format/architecture,
strings/data, scale) merged over the bridge shift (ELF32/PE, copy
propagation, layered string decoding, per-function budget). Full
before/after tables and named remaining gaps:
`docs/reports-0.6.0/REPORT-0.6.0.md`. Headline measured results on the
merged tree (clean cmake build, no Capstone environment variables):

| Layer | Before (0.5.4 matrix) | Merged 0.6.0 |
|---|---|---|
| Native unit tests | 317 passed / 0 / 1 skipped | 317 / 0 / 1, plus copyprop, strings-decoder, scalability (11/0) and format ELF32 (19/0, 4 skipped: no DLL fixture) unit binaries |
| PE32 / PE64 exe | 120 s timeout, no output | completes (~37 s / ~35 s bridge measure), gcc -c clean |
| ELF32 x86 | rejected (EM_ARM only) | decompiles, PC-thunk modelled, gcc -c clean |
| vm_dispatch x86-64 O2/O3 | identity output, 0/30 | 32/32 differential assertions |
| Cython normal false `decrypted_` | 9 claims | 0 (xor/req also 0; vm/aes keep 1/2 named structured-data claims) |
| VM/encoding secrets | 0/24 | 23/24 (re-measured on merged tree) |
| Cython aescase | >300 s hang, no output | completes ~28-42 s, gcc -c clean |
| /bin/ls output | 57,776 lines (pre-copy-prop) | 46,343 lines, gcc -c clean |
| Control-flow sample set (7 binaries) | 26,443 lines / 784 goto | 25,939 lines / 752 goto (area measure) |
| Core differential subset (01/05/06/07/09, O0-O3) | — | x86-64 executed 20/20; aarch64 compile-check blocked by missing cross headers in this environment |

No general superiority over Ghidra, IDA, Rizin or angr is claimed; no
same-binary comparison against them was run this round. Named
remaining gaps are listed in the round report (shared Cython cleanup
tails still goto, no for-loop reconstruction, unverified `aes_key_`
candidates still emitted, per-function CPU cost on multi-MB binaries,
fx_vm_run2 at O1, cmp_ld predicate reuse, MEMORY-class argument
passing).

## Round 0.8.0 — gap closure (phi / C++ dispatch / For / DWARF) + publication readiness

Five isolated area rounds merged, plus integrator wiring (DWARF types
into emitted C, `Stmt::Kind::For` activation in codegen, debug-name
uniquification fix). Full before/after tables and named remaining gaps:
`docs/reports-0.8.0/REPORT-0.8.0.md`. Headline measured results on the
merged tree (clean cmake build, no Capstone environment variables):

| Layer | Before | Merged 0.8.0 |
|---|---|---|
| Acceptance harness (8 fixtures × O0/O2/O3/O2s, 68 functions) | AST 68/68, structuring 59/68, C compile 28/32, behavioural 34/68 (pre-wiring) | same four layers; DWARF tokens in emitted C 10/123 → **85/123** |
| DWARF type recovery | names only; types never filled | vars typed 484/484, params 211/211, returns 87/87, 99 type definitions emitted, globals 21/21; pointer/float/aggregate adoption measured harmful and deliberately not adopted |
| `for` recovery (20 fixtures × 4 configs) | O0 for=8, while=101 | O0 **for=77**, while=32; O2/O3/O2s for=0 (rotated loops, named gap); gcc -c 80/80 |
| C++ virtual dispatch/RTTI (60 entries) | behavioural 23/60 | **32/60**, identity dispatch with original-operation fallback; libstdc++ 195 classes / 207 vtable APs |
| Phi-cycle corpus (27 functions × 4) | clang behavioural 94/108 | **97/108**; gcc 105/108; wider regression set identical |
| Native / AST unit tests | 317/0/1, AST 99/102 | **331/0/0** with fixture binaries (317/0/1 without), AST **102/102** |
| `/bin/ls` (stripped) | 191 found, 171 complete, 77.0% coverage (0.7.0) | 191 found, **174 complete, 82.6% coverage**, 50,739 lines, gcc syntax clean |
| `/bin/grep` (stripped) | 73,837 lines (0.5.4) | 175 functions, 82,570 lines, gcc syntax clean |

No general superiority over Ghidra or IDA is claimed; the measured
head-to-head is in `docs/COMPARISON.md`. Named remaining gaps are listed
in the round report (O2/O3 rotated-loop `for` recovery, SIMD-vectorised
phi cycles, speculative-devirtualisation guard loss, read-only
recovered-string assignment failing C compilation on one harness
fixture, uninitialised-stack reads in some reconstructions, FP varargs,
MEMORY-class argument passing, NEON-heavy AArch64).
