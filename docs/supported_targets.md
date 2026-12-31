# Supported targets

Support is reported per format, per architecture, with the evidence behind it.
A decoder existing does not mean decompilation works, and this file never
claims otherwise. The measured numbers behind every row are in
[CAPABILITY_REPORT.md](CAPABILITY_REPORT.md) and the per-release reports in
`docs/reports-*/`. This table describes **1.0.0**; the measured numbers behind it were
recorded on 0.8.0 (see the per-release reports) and are labelled as such.

## Container formats

| Format | Parsing | Decompilation | Notes |
|---|---|---|---|
| ELF64 (little-endian) | yes | yes | executables, shared objects, relocatable objects; section headers are *not* required — symbols/relocations are also recovered from `PT_DYNAMIC`, including RELR packed relocations and symbol versioning |
| ELF32 ARM (A32 + Thumb) | yes | yes | AAPCS; qemu-executed harness in `tests/arm32/` |
| ELF32 x86 | yes | yes | PC-thunk (`__x86.get_pc_thunk`) modelled |
| PE32+ (`.exe` / `.dll`) | yes | yes | Windows x64 ABI; exports, imports, `.pdata` function discovery, relocations |
| PE32 (`.exe` / `.dll`) | yes | yes | x86-32 lifting; the SEH `fs:[0]` chain is reported by name, not lifted; SafeSEH handlers are enumerated |
| Mach-O / fat Mach-O | **no** | no | not implemented |
| Raw binary / firmware image | **no** | no | requires an explicit architecture and entry point; not implemented |

ELF features read: section headers, program headers, `.symtab`, `.dynsym`
(including versioned symbols), `.rela.*`/`.rel.*`, RELR, string tables,
section flags, `.eh_frame` unwind data (function discovery), and DWARF debug
info — including compressed DWARF (zlib and `.zdebug_*`; zstd-compressed
DWARF is named unsupported) and `DW_AT_ranges`/loclists. DWARF line program,
callframe, aranges and split DWARF are not consumed yet.

Stripped binaries with no function symbols are handled by a discovery scan
(prelude signatures, call targets, `.eh_frame` FDEs, PLT classification) on
x86-64 and AArch64. Measured recall/precision on large stripped binaries is
in the capability report; it is good, not perfect, and the numbers are
published rather than rounded up.

## Architectures

### x86-64 (System V AMD64 ABI, and Windows x64 ABI for PE32+)

| Stage | State |
|---|---|
| Decoding | full, via Capstone 5.0.7 |
| Lifting | wide integer subset, plus scalar/wide-packed FP and SIMD forms; anything unlifted is reported by name, never guessed |
| Control flow | yes, including jump-table switches and computed goto |
| Stack/frame recovery | yes, frame-pointer and `rsp`-relative |
| Parameters | rdi/rsi/rdx/rcx/r8/r9 (SysV) or rcx/rdx/r8/r9 (Windows), then stack slots; integer varargs via the register save area |
| Return value | rax, width refined through widening casts |
| C generation | yes, C11, recompiles standalone in the measured corpora |
| Differential execution | yes — the core corpus is executed, not just compiled |

Known gaps, by name: FP varargs, `setjmp`/TLS and some vectorised
(`vfmadd`-class) forms, MEMORY-class argument passing, speculative-
devirtualisation guard loss and stripped-dispatch truncation in the C++
fixture set, and SIMD-vectorised phi cycles (`pshufd`/`paddd` forms).
See the 0.8.0 report for the named list as last measured.

### AArch64 (AAPCS64, Android arm64-v8a)

| Stage | State |
|---|---|
| Decoding | full, via Capstone 5.0.7 |
| Lifting | wide integer subset, scalar FP, LSE atomics, CRC32, PAC/AUT register forms |
| Control flow | yes, including jump tables |
| Stack/frame recovery | yes, `sp`- and `x29`-relative |
| Parameters | x0–x7 (v0–v7 for FP), then stack slots |
| Return value | x0 |
| C generation | yes |
| Differential execution | yes under qemu in the harness; compile-verified for Android targets |

Known gaps, by name: NEON-heavy functions, some `va_list`/stack-buffer
materialisation, switch-in-loop structurisation in a named fixture cluster,
and the Cython aarch64-android module does not yet recompile.

### ARM32 / Thumb (AAPCS)

ELF32 only. Integer lifting with VFP and NEON forms, TBB/TBH jump tables,
qemu-executed harness (`tests/arm32/`, 38/40 at last full measure; the
remaining named failure is a VFP loop fixture). A32 jump tables and NEON
widening/narrowing have named gaps.

### x86-32

ELF32 and PE32. Integer lifting including the PC-thunk idiom; SEH is reported,
not lifted.

## What is recovered beyond instructions

- **Control flow**: `if`/`else`, `while`, `do`/`while`, `for` (counted-loop
  recovery; measured 77 `for` loops in the O0 fixture corpus in 0.8.0,
  while rotated O2/O3 loops still print as `do`/`while`), `break`,
  `continue`, `switch` (jump tables and if/else chains), and faithful
  `goto` for irreducible regions.
- **Types**: signedness, widths, struct fields (`->field_<off>`), typed array
  indexing, function-pointer typedefs, C++ vtable/RTTI/class-hierarchy
  recovery with identity-dispatch virtual-call resolution, union-like
  overlap evidence (reported, not claimed as a union type), and DWARF type
  recovery: struct/union/enum/typedef definitions are emitted and
  parameter/local/global/return types are adopted where their C assignment
  semantics match the storage (pointer/float/aggregate types are not
  adopted into declarations — measured, see the 0.8.0 report).
- **Names**: readable variable names derived from usage (`i`, `sum`, `key`,
  `ptr`, `result`, `callback`, …), symbol names when present, and DWARF
  producer names for parameters, locals and globals when debug information
  is present.
- **Strings and secrets**: plain byte arrays recovered as readable strings;
  single-byte and repeating multi-byte XOR and AES-ECB/CBC payloads recovered
  **when the key is in the binary**, with the key printed beside the
  plaintext; Cython `.pyx` strings recovered. AES with no key in the image
  is information-theoretically unrecoverable and is never claimed. See
  `tests/strings_bytes/README.md` for the measured table and false-positive
  counts.
- **Cython-compiled CPython modules** are a first-class input: the module
  checks, obfuscated-module pipeline and algorithm corpora are in
  `tests/cython/`.

## Calling conventions

Implemented: System V AMD64, Windows x64, AAPCS64 and AAPCS (ARM32) integer
conventions, including stack-passed arguments; AArch64 FP arguments;
x86-64 integer varargs. Not implemented: x86-64 FP varargs, vector argument
classes beyond the modelled forms, MEMORY-class (large struct by value)
argument passing.

## Explicitly not supported

Mach-O, raw/firmware images, architectures other than x86-64 / x86-32 /
AArch64 / ARM32 (Capstone can *decode* more; BINORYX has no lifters for
them), zstd-compressed DWARF, and decompilation that requires executing the
target. The engine is entirely local and makes no network calls.
