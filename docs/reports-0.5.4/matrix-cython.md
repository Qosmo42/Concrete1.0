# BINORYX 0.5.4 — Cython `--embed` matrix

Date: 2026-12-18. Engine: `binoryx 0.5.4`
(`~/workspace/binoryx-matrix-tests/build/binoryx`). No code was changed;
this file is the only artefact written in the tree. Measured, not asserted;
no failing cell is reclassified as invalid. Every decompile ran under an
explicit `timeout` (300 s unless stated).

## What was inherited and verified

The previous round's scratch is `~/workspace/binoryx-matrix-tests/cython/`:
five `--embed` cases (`src/{normal,xorcase,aescase,reqcase,vmcase}.pyx`,
Cython 3.3.2, `gcc -O2`, dynamically linked `libpython3.12`, not stripped,
x86-64), their generated C, the built executables, and decompilations of
normal/xorcase/reqcase/vmcase. I re-ran all five originals (all exit 0,
outputs below), re-ran the decompiler on normal/reqcase/vmcase and got
**byte-identical** output to the inherited files, and completed the missing
cells: aescase (both architectures — it times out, see below), the whole
AArch64 column, recompile-and-run of every reconstruction, string/key
accounting, and the documented obfuscation-pipeline baseline as the
regression reference.

Original outputs (x86-64, `timeout 30`, requests case with the venv on
`PYTHONPATH`): normal prints its plain secret flag, `add 42 fib 610
counter 7`; xorcase/aescase print their decoded flags with
`len 39/41 prefix_ok True`; reqcase prints method/url/auth/sha256/body of a
prepared (never sent) `requests.Request`; vmcase prints its VM-decoded flag
and `vm_arith 39`. **5/5 originals run.**

AArch64 column: the same generated C, host-preprocessed
(`gcc -E`, `__float128` → `long double`, the tree's documented trick) and
cross-built `aarch64-linux-gnu-gcc -O2 -fPIC -shared -nostdlib`. There is
no AArch64 `libpython3.12` in this environment, so AArch64 originals
**cannot be run** (named blocker, not an engine result); those cells are
decompile + recompile + string accounting only.

Timing caveat: the whole parallel matrix was running on a 1.5-CPU cell
(load average peaked at 11.6), so wall times are contention-inflated and
the engine's `elapsed_ms` is wall time. Where two runs exist both are
given; treat absolute times as upper bounds, except aescase, which also
burned ~88 s of CPU in one AArch64 attempt and is genuinely slow.

## Matrix: Cython `--embed`, 5 cases × 2 architectures

"Known strings" = a fixed per-case set checked byte-exact in the binary and
in the reconstruction (normal 6: greeting/secret/name/add/fib/counter;
xorcase 4: plaintext/key/`len`/`prefix_ok`; aescase 3: plaintext/`len`/
`prefix_ok`; reqcase 8: URL/`Authorization`/`Bearer `/`POST`/`matrix_test`/
`json_roundtrip`/`sha256`/token; vmcase 2: plaintext/`vm_arith`).
"False `decrypted_`" = emitted XOR-decryption claims that are not any real
payload of the case.

| Cell | Bin B | Orig runs | Decompile (timeout 300 s) | Funcs complete/total, coverage | Output B / lines | Recompiles | Rec. runs = orig | Known strings in rec. | False `decrypted_` / AES cand. |
|---|---|---|---|---|---|---|---|---|---|
| normal x86-64 | 97,488 | yes | yes, 2.7 s / 18.0 s rerun | 80/97, 61.4 % | 1,455,155 / 21,921 | syntax yes; link **no** | **no, segfault 139** | 6/6 | 9 / 0 |
| xorcase x86-64 | 64,672 | yes | yes, 1.4 s / 23.9 s rerun | 57/66, 72.7 % | 673,661 / 12,035 | syntax yes; link **no** | **no, segfault 139** | 3/4 (plaintext missing; key present) | 7 / 0 |
| aescase x86-64 | 158,648 | yes | **no, timeout 300 s** (also 180 s at `-j4` stuck 40 % pass 1; my `-j4` 300 s reached 274/304 function-passes, 90 % pass 2, no output file) | 152 funcs, unknown | — | — | — | 0/3 (no output) | — |
| reqcase x86-64 | 77,128 | yes | yes, 52.0 s / 14.9 s rerun | 58/67, 68.5 % | 1,148,621 / 15,629 | syntax yes; link **no** | **no, segfault 139** | 8/8 (incl. token) | 7 / 0 |
| vmcase x86-64 | 78,536 | yes | yes, 43.7 s / 10.5 s rerun | 71/80, 71.6 % (68 warnings) | 923,400 / 14,967 | syntax yes; link **no** | **no, segfault 139** | 1/2 (plaintext missing) | 6 / 1 false |
| normal AArch64 | 84,872 | n/a, no libpython | yes, 23.3 s | 53/90, 36.7 % | 1,677,134 / 25,749 | yes (`-shared -nostdlib`) | n/a | 6/6 | 1 / 0 |
| xorcase AArch64 | 80,544 | n/a | yes, 4.8 s | 43/59, 54.1 % | 720,733 / 13,101 | yes | n/a | 3/4 (plaintext missing; key present) | 1 / 0 |
| aescase AArch64 | 158,432 | n/a | **no, timeout 300 s**, no output file | unknown | — | — | n/a | 0/3 (no output) | — |
| reqcase AArch64 | 80,784 | n/a | yes, 10.8 s | 42/60, 39.0 % | 1,107,663 / 15,872 | yes | n/a | 8/8 (incl. token) | 1 / 0 |
| vmcase AArch64 | 82,152 | n/a | yes, 14.9 s | 46/73, 44.8 % | 1,064,532 / 18,039 | yes | n/a | 1/2 (plaintext missing) | 0 / 0 |

## Regression reference: documented obfuscation pipeline

`tests/cython/mod.pyx` (non-embed module) + `obfuscate()` from
`tests/cython/obfuscation_pipeline.py` (220 integer literals XOR-masked,
33-byte XOR blob key `0x5a`, planted AES-128 key + ECB ciphertext between
random data), built `-O0`. The documented numbers were produced with
`zig cc`; ziglang is not installed here, so this run substitutes
`gcc`/`aarch64-linux-gnu-gcc` — counts differ for that reason alone.

| Cell | Bin B | Orig | Decompile | Funcs, coverage | Output B | XOR plaintext + `0x5a` | AES key exact / verified | Recompiles / runs |
|---|---|---|---|---|---|---|---|---|
| obfuscated x86-64 | 144,384 | imports, `5 hello x 45` | 15.8 s | **266/266, 100 %** | 1,249,912 | yes / yes | 1 candidate, exact / **yes** | gcc shared link **no** (`_init`/`_fini` multiple definition); `-nostartfiles` links but import fails: undefined `sub_18272` |
| obfuscated AArch64 | 159,840 | n/a, nostdlib | 8.8 s | **260/260, 100 %** | 1,396,194 | yes / yes | 1 candidate, exact / **yes** | yes (`-shared -nostdlib`) / n/a |

Against the documented **248/248 both architectures, coverage 100 %,
checks 13/13, `aes_verified` true both** (`docs/CAPABILITY_REPORT.md`):
**no regression** in completeness, coverage, XOR recovery or AES
verification — 266/266 and 260/260 here vs 248/248 documented is the
gcc-vs-zig CRT helper count, not lost functions. Two qualifications, by
name: (1) the x86-64 reconstruction does not link/import on the gcc route
(see gaps), where the documented zig route recompiled and ran — this is
toolchain-dependent and not proof of an engine regression, but the
underlying `.plt.got` naming gap is real on gcc-built input;
(2) extra false `decrypted_` claims ride along: 4 on x86-64, 2 on AArch64,
besides the one true XOR recovery each. Note also that
`benchmarks/results/obfuscated_cython.json` in the tree is stale (it still
records `aes_verified_plaintext: false`, checks 11/2); it was not updated
by this round.

## Named gaps (no code changed; for the fixing rounds)

1. **`aescase` decompile does not finish in 300 s on either architecture**
   (x86-64: three attempts — 300 s default, 180 s `-j4` stuck at 40 % of
   pass 1, 300 s `-j4` stuck at 274/304 function-passes; AArch64: 300 s,
   ~88 s CPU burned). 152 functions on x86-64; the last ~10 % of
   function-passes never completes and no output file is written. The case
   is a pure-Python AES with 256-entry `SBOX`/`INV_SBOX` list literals, so
   module-init is enormous; which function(s) blow up is not yet isolated.
   This is a shipped-hang-class failure by the project's own rule and the
   single worst cell in the matrix.
2. **No `--embed` executable reconstruction runs.** All four completed
   x86-64 cells: `gcc -fsyntax-only` passes, but a plain link fails with
   multiple definitions of `_init`/`_start`/`_fini` against the CRT, and
   the `-nostartfiles` + `-lpython3.12` link that does succeed segfaults
   (exit 139, no output) in all 4/4. Root cause visible in the output:
   the reconstructed `_start` calls `__libc_start_main(20704, …)` where
   20704 = 0x50e0 is the **original binary's `main` address** hardcoded as
   an integer, and there is no conforming `int main` wrapper — the
   original `main` is emitted only as `binoryx_main`. (AArch64 cells link
   as nostdlib shared objects, which hides this; they cannot be run here.)
3. **Incomplete functions are dominated by "jump target outside the
   function"** (x86-64: 15/7/7/6 of 17/9/9/9 incomplete; AArch64: 34/16/18/26
   of 37/16/18/27), plus `__Pyx_main` "frame/stack pointer used as a data
   value in `sub`" and `__pyx_bisect_code_objects` "branch condition
   depends on unmodelled flags" on every x86-64 cell. User-level wrappers
   are among the incomplete: normal `__pyx_pw_…_fib`, `…_greet`,
   `Counter.bump` (+ `tp_new`/`tp_init`/pickle wrappers), xorcase
   `decode_payload` wrapper, reqcase `build_request` wrapper, vmcase
   `run_vm` wrapper ("frame/stack pointer used as a data value in `mov`").
   AArch64 coverage (36.7–54.1 %) is far below x86-64 (61.4–72.7 %) on the
   same sources.
4. **False XOR-decryption claims on plain code.** normal (no encryption at
   all) emits 9 `decrypted_` claims on x86-64 and 1 on AArch64; xorcase
   7/1, reqcase 7/1, vmcase 6/0 plus one false AES-128 key candidate on
   x86-64 (`aes_key_d2db`). The x86-64 claims include `XOR 0x20`
   upper-case transforms of plain CRT strings
   (`"FAIL STRDUP STRRCHR MEMMOVE MALLOC"`) and gibberish from code bytes
   (`XOR 0x61/0x62/0x64`); one false claim is even substituted as an
   `__assert_fail` argument in normal. This sits against the documented
   "plain modules report 0 AES/XOR claims" and the arm64 embed plain build
   going "31 false positives → 0" — those were module/zig builds; on
   gcc-built `--embed` executables the false positives are present in
   7 of 8 completed cells.
5. **Encrypted-payload plaintexts are not recovered in the embed cases**
   (xorcase 0/1, vmcase 0/1, aescase 0/1 with no output at all), while the
   xorcase key string itself is recovered (1/1, it is a plain `bytes`
   literal) and all plain strings are (normal 6/6, reqcase 8/8 including
   the token, both architectures). Cause is the documented limit, verified
   byte-exact here: cipher/bytecode/key/S-box are `bytes([…])`/list
   literals, i.e. runtime `PyLong` construction — the AES key, ciphertext
   and S-box byte sequences are **absent from the binary image**, so there
   is no stored array for the string-evidence pass to recover. Not a
   regression, but the cells fail plaintext recovery and are reported as
   such.
6. **`.plt.got` imports are unnamed on gcc-built input**: baseline x86-64
   reconstruction references undefined `sub_18272`, which is
   `__cxa_finalize@plt` in `.plt.got`; the module therefore does not
   import even after `-nostartfiles` linking.
7. **Environment blockers, stated not hidden**: no AArch64 `libpython3.12`
   (AArch64 originals and reconstructions unrun), no ziglang (baseline
   built with gcc instead of the documented zig route), wall times
   contention-inflated by the parallel matrix.

## Bottom line

8 of 10 embed cells decompile; aescase times out at 300 s on both
architectures. Plain-string recovery is complete where output exists
(normal/reqcase), encrypted plaintexts stored as `bytes([…])` lists are
not recovered, false `decrypted_` claims appear in 7/8 completed cells,
AArch64 coverage trails x86-64 by ~25 points, and no x86-64 embed
reconstruction links-and-runs (hardcoded original `main` address in
`_start`). The documented obfuscation baseline holds with no regression:
266/266 and 260/260 at 100 % coverage (248/248 documented, zig), XOR
`0x5a` plaintext and AES key + verified plaintext recovered on both
architectures.
