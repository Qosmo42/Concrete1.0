# BINORYX 0.5.4 — VM/encoding matrix: link-failure verdict

Date: 2026-12-18. Engine: `binoryx 0.5.4` built from this tree
(cmake Release, `/tmp/vmenc-build/binoryx`). No code was changed; this file
is the only artefact written in the tree. Scratch (binaries, rec.c, JSON)
lives in `/tmp/vmenc/`.

## Verdict first

**Both, and the split is sharp.** The headline "every output fails to link"
was a **test-method error**; underneath it there are **real, named
decompiler failures** that the wrong method was masking.

| Link-failure cause (as reported before) | Verdict | Evidence below |
|---|---|---|
| missing `main` | **test method** for library fixtures; **real bug** for whole executables | §1, §3 |
| CRT conflicts (`_init`/`_start`/`_fini` multiple definition) | **test method** (re-linking CRT the output already contains), but no correct exe link exists either | §3 |
| absolute addresses | **real decompiler bug**, whole-executable / no-PIE route only; absent on the `.so` route | §3 |
| no secret recovery | **mixed**: expectation wrong at O1+ (compiler folded the payload out of the binary), real gap at O0 (payload present, not annotated; false AES key) | §4 |
| (not previously visible) semantic mismatch / segfault | **real decompiler failures**, 15/28 x86-64 cells and 9/28 AArch64 cells | §2 |

## 0. Matrix definition and the missing four

No prior VM/encoding matrix artefact exists in this tree (searched
`docs/`, `tests/` for it), so the 28 cells were reconstructed from the
repo's own VM/encoding fixtures: the six `tests/obfuscation/*.c` files
plus `tests/source_fixtures/64_vm_interp.c` = 7 fixtures × O0–O3 = 28.
**All 28 were built and measured on x86-64, and the same 28 again on
AArch64** (56 cells), so whichever four were missing before are now
covered; none was unbuildable. If the earlier 24/28 used a different
split, the per-cause verdicts in §1/§3 still apply because both routes
(library and whole-executable) were measured.

Correct method (the repo's own, `tests/run_tests.py` / `docs/testing.md`):
fixture → `zig cc -target <t> -shared -fPIC -nostdlib -O<n>` → decompile
(explicit `timeout=30s` per cell; no cell approached it) → rec.c compiled
back the same way (`-shared -fPIC -nostdlib`) → both `.so`s `dlopen`ed by
an external harness `main` and every exported `fx_*` compared on the
suite's 15 deterministic inputs. The original was also run against itself
first (validity gate): 56/56 self-runs pass, so every mismatch below is
the reconstruction's, not the fixture's or the harness's. AArch64 was
executed for real under `qemu-aarch64 -L /usr/aarch64-linux-gnu`
(the repo suite only compile-checks AArch64).

## 1. Missing `main` — test method (library route)

These fixtures are libraries by design: exported `fx_*` functions, no
`main`, no libc. Linking rec.c as a full program
(`gcc rec.c -o exe`) fails with `undefined reference to 'main'` in
**56/56 cells** — exactly as linking the *original fixture source* as a
program would. That is not a decompiler defect. With the correct link
(shared object + external harness `main`), **56/56 rec.c files compile
(`-fsyntax-only` clean) and link**, and every exported function is
present by name. Decompile time 0.013–1.106 s (x86-64), 0.085–1.175 s
(AArch64); no hang anywhere (30 s explicit timeout).

## 2. What the correct method reveals — real semantic failures

Differential pass (all functions × 15 inputs match): **x86-64 13/28
cells, 711/900 counted assertions** (3 segfault cells contribute none);
**AArch64 19/28 cells, 790/900**. Named failures, by construct:

- **`vm_dispatch` x86-64, all 4 opts** — the bytecode interpreter is not
  reconstructed semantically. At O1–O3 both `fx_vm_run`/`fx_vm_run2`
  degenerate to the identity function (`fx_vm_run(7)=7`, original `1828`;
  `fx_vm_run2(7)=7`, original `40539`), 0/30 assertions. At O0, 15/30.
  AArch64 O1–O3 passes 30/30; AArch64 O0 fails 15/30 with the *same*
  wrong values as x86-64 O0 (shared structuring bug, not a lifter bug).
  The decrypted bytecode itself *is* present in the O1 output as a data
  object (`data_2b0` begins `1,3,5,1,9,2,3,165,…` = the plaintext
  program), so data recovery works where control-flow recovery does not.
- **`64_vm_interp`, all 8 cells (both archs)** — O1–O3 reconstruction
  **segfaults** (isolated: `fx_glob_match`, the `static const char
  *const pats[]/strs[]` pointer-table function; the other three
  functions return values). O0: x86-64 45/60 (`fx_stack_vm` returns -1
  for large inputs), AArch64 35/60 (`fx_glob_match` off by 100).
- **`flattened_cfg`** — x86-64 O1–O3 24/30 (`fx_flat_dispatch` only),
  O0 passes; AArch64 all opts fail (O0 23/30, O1–O3 9/30, both
  functions). Flattened dispatch is reconstructed on neither arch at O1+.
- **`xor_switch` x86-64 O1–O3** — 23/30, `fx_switch_dispatch` only, and
  the output carries `-Wreturn-type` ("non-void function does not return
  a value in all control paths"). AArch64 passes all opts; x86-64 O0 passes.
- **`xor_strings` x86-64 O0** — 0/30 (both functions). AArch64 O0 passes;
  O1+ passes everywhere because the compiler folded the whole decrypt
  loop to one constant (see §4).
- Clean everywhere (both archs, all opts): `xor_constants`,
  `opaque_predicates`. (At O1+ the compiler has already deleted the
  opaque predicates / folded the XOR masks, per
  `tests/obfuscation/REPORT.md`; O0 is the meaningful cell and it passes.)

### Per-cell results, x86-64 (28/28 built)

| fixture | opt | orig .so (B) | decompile (s) | rec.c (B / lines) | syntax | shared link | differential (15 inputs/fn) | secrets in rec.c |
|---|---|---|---|---|---|---|---|---|
| xor_constants | O0 | 3880 | 0.116 | 4433 / 92 | OK | OK | PASS 45/45 | — |
| xor_constants | O1 | 3920 | 0.128 | 3402 / 59 | OK | OK | PASS 45/45 | — |
| xor_constants | O2 | 3920 | 0.106 | 3402 / 59 | OK | OK | PASS 45/45 | — |
| xor_constants | O3 | 3920 | 0.100 | 3402 / 59 | OK | OK | PASS 45/45 | — |
| xor_strings | O0 | 3992 | 0.112 | 6707 / 176 | OK | OK | FAIL 0/30 | — |
| xor_strings | O1 | 3720 | 0.013 | 702 / 26 | OK | OK | PASS 30/30 | — |
| xor_strings | O2 | 3720 | 0.025 | 702 / 26 | OK | OK | PASS 30/30 | — |
| xor_strings | O3 | 3720 | 0.017 | 702 / 26 | OK | OK | PASS 30/30 | — |
| opaque_predicates | O0 | 4288 | 0.102 | 9766 / 209 | OK | OK | PASS 45/45 | — |
| opaque_predicates | O1 | 4096 | 0.017 | 1603 / 39 | OK | OK | PASS 45/45 | — |
| opaque_predicates | O2 | 4096 | 0.066 | 1603 / 39 | OK | OK | PASS 45/45 | — |
| opaque_predicates | O3 | 4096 | 0.018 | 1603 / 39 | OK | OK | PASS 45/45 | — |
| xor_switch | O0 | 4024 | 0.057 | 8108 / 193 | OK | OK | PASS 30/30 | — |
| xor_switch | O1 | 6832 | 0.318 | 15659 / 316 | OK | OK | FAIL 23/30 | — |
| xor_switch | O2 | 6832 | 0.479 | 15659 / 316 | OK | OK | FAIL 23/30 | — |
| xor_switch | O3 | 6832 | 0.337 | 15659 / 316 | OK | OK | FAIL 23/30 | — |
| vm_dispatch | O0 | 5728 | 0.471 | 37626 / 660 | OK | OK | FAIL 15/30 | — |
| vm_dispatch | O1 | 6480 | 0.477 | 19725 / 460 | OK | OK | FAIL 0/30 | — |
| vm_dispatch | O2 | 6480 | 0.397 | 19725 / 460 | OK | OK | FAIL 0/30 | — |
| vm_dispatch | O3 | 6480 | 0.711 | 19725 / 460 | OK | OK | FAIL 0/30 | — |
| flattened_cfg | O0 | 4888 | 1.106 | 20753 / 424 | OK | OK | PASS 30/30 | — |
| flattened_cfg | O1 | 5024 | 0.608 | 8148 / 219 | OK | OK | FAIL 24/30 | — |
| flattened_cfg | O2 | 5024 | 0.328 | 8148 / 219 | OK | OK | FAIL 24/30 | — |
| flattened_cfg | O3 | 5024 | 0.470 | 8148 / 219 | OK | OK | FAIL 24/30 | — |
| 64_vm_interp | O0 | 9240 | 0.905 | 49381 / 1031 | OK | OK | FAIL 45/60 | — |
| 64_vm_interp | O1 | 10816 | 1.022 | 24856 / 538 | OK | OK | **SEGFAULT** | — |
| 64_vm_interp | O2 | 10816 | 0.699 | 24856 / 538 | OK | OK | **SEGFAULT** | — |
| 64_vm_interp | O3 | 10816 | 0.490 | 24856 / 538 | OK | OK | **SEGFAULT** | — |

### Per-cell results, AArch64 (28/28 built, qemu-executed)

| fixture | opt | orig .so (B) | decompile (s) | rec.c (B / lines) | syntax | shared link | differential (15 inputs/fn) | secrets in rec.c |
|---|---|---|---|---|---|---|---|---|
| xor_constants | O0 | 4232 | 0.117 | 3022 / 91 | OK | OK | PASS 45/45 | — |
| xor_constants | O1 | 4168 | 0.093 | 2470 / 62 | OK | OK | PASS 45/45 | — |
| xor_constants | O2 | 4168 | 0.100 | 2470 / 62 | OK | OK | PASS 45/45 | — |
| xor_constants | O3 | 4168 | 0.099 | 2470 / 62 | OK | OK | PASS 45/45 | — |
| xor_strings | O0 | 4320 | 0.205 | 4873 / 156 | OK | OK | PASS 30/30 | — |
| xor_strings | O1 | 4000 | 0.085 | 604 / 26 | OK | OK | PASS 30/30 | — |
| xor_strings | O2 | 4000 | 0.179 | 604 / 26 | OK | OK | PASS 30/30 | — |
| xor_strings | O3 | 4000 | 0.086 | 604 / 26 | OK | OK | PASS 30/30 | — |
| opaque_predicates | O0 | 4864 | 0.208 | 6365 / 171 | OK | OK | PASS 45/45 | — |
| opaque_predicates | O1 | 4224 | 0.171 | 1476 / 39 | OK | OK | PASS 45/45 | — |
| opaque_predicates | O2 | 4224 | 0.106 | 1476 / 39 | OK | OK | PASS 45/45 | — |
| opaque_predicates | O3 | 4224 | 0.095 | 1476 / 39 | OK | OK | PASS 45/45 | — |
| xor_switch | O0 | 4440 | 0.403 | 5372 / 157 | OK | OK | PASS 30/30 | — |
| xor_switch | O1 | 6464 | 0.212 | 12172 / 274 | OK | OK | PASS 30/30 | — |
| xor_switch | O2 | 6464 | 0.092 | 12172 / 274 | OK | OK | PASS 30/30 | — |
| xor_switch | O3 | 6464 | 0.176 | 12172 / 274 | OK | OK | PASS 30/30 | — |
| vm_dispatch | O0 | 6968 | 1.175 | 27591 / 606 | OK | OK | FAIL 15/30 | — |
| vm_dispatch | O1 | 6672 | 0.337 | 18836 / 477 | OK | OK | PASS 30/30 | — |
| vm_dispatch | O2 | 6672 | 0.403 | 18836 / 477 | OK | OK | PASS 30/30 | — |
| vm_dispatch | O3 | 6672 | 0.330 | 18836 / 477 | OK | OK | PASS 30/30 | — |
| flattened_cfg | O0 | 5352 | 0.512 | 11999 / 274 | OK | OK | FAIL 23/30 | — |
| flattened_cfg | O1 | 5240 | 0.108 | 7619 / 212 | OK | OK | FAIL 9/30 | — |
| flattened_cfg | O2 | 5240 | 0.109 | 7619 / 212 | OK | OK | FAIL 9/30 | — |
| flattened_cfg | O3 | 5240 | 0.092 | 7619 / 212 | OK | OK | FAIL 9/30 | — |
| 64_vm_interp | O0 | 9784 | 0.262 | 38950 / 907 | OK | OK | FAIL 35/60 | — |
| 64_vm_interp | O1 | 10488 | 0.281 | 17747 / 456 | OK | OK | **SEGFAULT** | — |
| 64_vm_interp | O2 | 10488 | 0.183 | 17747 / 456 | OK | OK | **SEGFAULT** | — |
| 64_vm_interp | O3 | 10488 | 0.116 | 17747 / 456 | OK | OK | **SEGFAULT** | — |

## 3. Whole-executable route — CRT conflicts and absolute addresses

Reproduced deliberately: each fixture + an external `main` harness,
gcc `-O2`, PIE and no-PIE (14 executables, all run correctly), decompiled,
then linked three ways. rec.c syntax is clean 14/14 and contains
definitions of `_start`, `_init`, `_fini`, `register_tm_clones` — i.e. the
output already includes the CRT — plus the fixture functions and
`binoryx_main`.

- `gcc rec.c -o exe` and `gcc -shared rec.c`: **0/14 link** —
  `multiple definition of '_init' … crti.o`, `'_start' … Scrt1.o`,
  `'_fini'`. This part **is** test method: you cannot link a second CRT
  over output that already contains one.
- `gcc -nostartfiles rec.c` (the link that *should* work if the output
  were a faithful whole program): **0/14 link** —
  `undefined reference to 'main'`, `__gmon_start__`, and in PIE builds
  `sub_4160`/`sub_4176`/`sub_5190` (unresolved PLT/weak stubs). Root
  cause, visible in the output: the definition is renamed
  `uint64_t binoryx_main(void)` but call sites still emit `main();`
  (in `_start` and the deregistration helpers). **That is a real
  decompiler bug**, independent of link method.
- `gcc -nostdlib -shared rec.c`: 14/14 "link" (shared links tolerate
  undefined symbols) but the result does not load:
  `dlopen` fails with `undefined symbol: main` / `sub_5190`. Not a
  runnable reconstruction by any route.
- **Absolute addresses are real on this route**: no-PIE outputs contain
  14–24 raw virtual-address literals each (117 across the 7 no-PIE
  cells), e.g. `__printf_chk(2, 0x402004, …)` (format string as a raw VA,
  not a data object) and `__libc_start_main(0x401050, …)` /
  `fx_const_mix(0x401050)` (the address of `main` passed as an integer
  argument). PIE outputs emit the same thing as image offsets
  (`__libc_start_main(4192, …)`). On the `.so` route there are **zero**
  such literals in 56/56 cells — data is emitted as named objects — so
  this is specific to executable images whose data/code addresses are
  absolute (or offset) VAs, and it makes the exe reconstruction
  non-relocatable even where it links.
- `_start` itself is garbled beyond the rename: it is emitted as an
  ordinary 4-argument function that calls `main()`, `_start(...)`,
  `fx_*` and `__libc_start_main(...)` in sequence — the merged
  `_start`/`__libc_csu_init` bodies are not separated.

| cell | orig stdout | decompile (s) | rec.c (B / lines) | syntax | `gcc rec.c` | `-nostartfiles` | abs-addr literals |
|---|---|---|---|---|---|---|---|
| exe_xor_constants_O2_pie | 835546817 | 0.096 | 11471 / 318 | OK | FAIL (CRT dup) | FAIL | 0 |
| exe_xor_constants_O2_nopie | 835546817 | 0.088 | 10718 / 302 | OK | FAIL (CRT dup) | FAIL | 17 |
| exe_xor_strings_O2_pie | -1810804007 | 0.101 | 12639 / 384 | OK | FAIL (CRT dup) | FAIL | 0 |
| exe_xor_strings_O2_nopie | -1810804007 | 0.135 | 11870 / 369 | OK | FAIL (CRT dup) | FAIL | 16 |
| exe_opaque_predicates_O2_pie | 16848385 | 0.294 | 11508 / 333 | OK | FAIL (CRT dup) | FAIL | 0 |
| exe_opaque_predicates_O2_nopie | 16848385 | 0.284 | 10755 / 317 | OK | FAIL (CRT dup) | FAIL | 17 |
| exe_xor_switch_O2_pie | 1226496056 | 0.370 | 13930 / 405 | OK | FAIL (CRT dup) | FAIL | 0 |
| exe_xor_switch_O2_nopie | 1226496056 | 0.400 | 13155 / 389 | OK | FAIL (CRT dup) | FAIL | 14 |
| exe_vm_dispatch_O2_pie | 42367 | 0.304 | 13710 / 412 | OK | FAIL (CRT dup) | FAIL | 0 |
| exe_vm_dispatch_O2_nopie | 42367 | 0.291 | 12935 / 397 | OK | FAIL (CRT dup) | FAIL | 14 |
| exe_flattened_cfg_O2_pie | 449217825 | 0.229 | 13854 / 414 | OK | FAIL (CRT dup) | FAIL | 0 |
| exe_flattened_cfg_O2_nopie | 449217825 | 0.290 | 13085 / 398 | OK | FAIL (CRT dup) | FAIL | 15 |
| exe_64_vm_interp_O2_pie | 1139234856 | 0.520 | 31903 / 875 | OK | FAIL (CRT dup) | FAIL | 0 |
| exe_64_vm_interp_O2_nopie | 1139234856 | 0.492 | 30643 / 850 | OK | FAIL (CRT dup) | FAIL | 24 |

## 4. Secret recovery — mixed verdict

Known plaintexts: `BINORYX-fixture` (17 B, XOR 0x5A) and
`rolling-key-blob-001` (20 B, rolling key) in `xor_strings`; VM bytecode
in `vm_dispatch`.

- **O1–O3: expectation wrong, not a decompiler failure.** The compiler
  constant-folds both decrypt loops; the binary contains only the final
  hashes (`fx_str_checksum` → `x ^ 0x64e1ac3`). The plaintext is not in
  the image in any form and cannot be recovered from it. The
  reconstruction is semantically exact here.
- **O0: real gap.** The encrypted payload bytes are in the image and are
  emitted (`data_2b0`), and the decrypt loop with key `90` (0x5A) is
  reconstructed, but neither plaintext is annotated anywhere in rec.c
  (0/2, both archs), and the x86-64 O0 output instead claims a false
  `aes_key_2cf` ("AES-128 key candidate") carved out of the rolling-key
  payload. The stack-buffer XOR pattern (payload copied to stack,
  decrypted in place) is not recognised by the string-evidence pass,
  which handles referenced `.rodata` blobs (see
  `tests/strings_bytes/README.md`, where those cases pass).
- **False positive elsewhere**: `xor_switch` x86-64 O1–O3 emits
  `decrypted_345 = "c\"lgc:mfi mgqc1mfi…"` (XOR 0x61) — jump-table bytes
  misread as an encrypted string. No true secret was recovered in any of
  the 56 cells; the one `decrypted_*` claim is false, and the one
  `aes_key_*` claim is false.

## 5. Named remaining gaps (VM/encoding area)

1. `vm_dispatch` x86-64 interpreter semantics (identity-function
   degeneration at O1–O3; shared O0 structuring bug on both archs).
2. `64_vm_interp` `fx_glob_match` pointer-table reconstruction —
   segfault at O1–O3 both archs; `fx_stack_vm` O0 large-input -1.
3. `flattened_cfg` dispatch semantics at O1+ (x86-64 `fx_flat_dispatch`;
   AArch64 both functions, all opts).
4. `xor_switch` x86-64 O1+ `fx_switch_dispatch` (23/30, missing return path).
5. `xor_strings` x86-64 O0 semantics (0/30) + stack-buffer XOR secret
   annotation (0/2 at O0) + false `aes_key_*` / `decrypted_*` claims.
6. Whole-executable reconstruction: `main`→`binoryx_main` rename not
   applied at call sites; unresolved `__gmon_start__` / `sub_*` PLT
   stubs; raw VA / image-offset literals for format strings and function
   pointers in no-PIE/PIE exe output; merged `_start` body. No link
   route (plain, `-nostartfiles`, `-nostdlib -shared` + dlopen) yields a
   runnable program from exe input, while the `.so` route links 56/56.

## 6. Reproduction

```bash
cmake -S . -B /tmp/vmenc-build -DCMAKE_BUILD_TYPE=Release
cmake --build /tmp/vmenc-build -j4 --target binoryx_cli   # -> binoryx 0.5.4
# per cell (zig from the project venv):
python3 -m ziglang cc -target x86_64-linux-gnu -shared -fPIC -nostdlib \
    -fno-sanitize=all -O2 tests/obfuscation/vm_dispatch.c -o orig.so
timeout 30 /tmp/vmenc-build/binoryx -i orig.so -o rec.c
python3 -m ziglang cc -target x86_64-linux-gnu -shared -fPIC -nostdlib \
    -O1 rec.c -o rec.so        # then dlopen both, compare fx_* (15 inputs)
gcc rec.c -o exe               # <- the old method: undefined reference to main
# exe route:
gcc -no-pie -O2 tests/obfuscation/vm_dispatch.c main.c -o orig_exe
/tmp/vmenc-build/binoryx -i orig_exe -o rec.c
gcc rec.c -o x                 # multiple definition of _init/_start/_fini
gcc -nostartfiles rec.c -o x   # undefined reference to main/__gmon_start__
```

Full per-cell JSON and all rec.c artefacts: `/tmp/vmenc/results-x86.json`,
`/tmp/vmenc/results-a64.json`, `/tmp/vmenc/results-exe.json`,
`/tmp/vmenc/work/<cell>/` (scratch, not shipped).
