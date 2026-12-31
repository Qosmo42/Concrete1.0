<p align="center">
  <img src="docs/assets/banner.png" alt="BINORYX 1.0.0 — Binary Intelligence · Native Reconstruction" width="1280">
</p>

<h1 align="center"><img src="docs/assets/logo.svg" alt="BINORYX slashed-B logo" width="48" align="absmiddle"> BINORYX</h1>

<p align="center">
  <strong>Binary Intelligence · Native Reconstruction</strong><br>
  A binary-to-C decompiler that emits C11 you can recompile —<br>
  and recovers stored secrets when the evidence to do so is in the binary.
</p>

<p align="center">
  <a href="https://pypi.org/project/binoryx/"><img alt="PyPI" src="https://img.shields.io/pypi/v/binoryx?label=PyPI"></a>
  <img alt="Version 1.0.0" src="https://img.shields.io/badge/version-1.0.0-blue">
  <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-green">
  <img alt="C++20 engine" src="https://img.shields.io/badge/engine-C%2B%2B20-00599C">
  <img alt="Python 3.10+" src="https://img.shields.io/badge/python-3.10%2B-3776AB">
  <img alt="Platforms" src="https://img.shields.io/badge/platform-Linux%20%7C%20Android%2FTermux%20%7C%20macOS%20%7C%20Windows-lightgrey">
</p>

<p align="center">
  by <strong>أحمد الحراني (Ahmed Al-Harrani)</strong> ·
  <a href="https://github.com/Gisnsl/binoryx">github.com/Gisnsl/binoryx</a> ·
  <a href="https://pypi.org/project/binoryx/">PyPI: binoryx</a> ·
  <a href="https://t.me/maho_s9">Telegram t.me/maho_s9</a>
</p>

<!-- MEASURED-NUMBERS: every number in this README is a measured result,
     labelled with the version and harness that produced it. At merge/release
     time, re-run the harnesses and update the tables marked with this
     comment; do not carry numbers forward unmeasured. -->

## What BINORYX does

BINORYX loads a native executable or shared object, discovers its functions
(with or without symbols), lifts machine instructions into a typed SSA
intermediate representation, recovers control flow, stack frames, parameters
and types, and emits **compilable C11** — a translation unit you can feed back
to `gcc`/`clang`, diff, fuzz, or port, not pseudocode that only reads well.

```bash
binoryx -i input.so -o output.c
gcc -fsyntax-only output.c   # the output is meant to survive this
```

- **Recompilable output.** The reconstructed C is a standalone translation
  unit: prototypes, globals with initialisers, weak stubs for unrecovered
  callees, relocation fix-ups. Behaviour is checked by differential
  execution on the measured corpora — compile a known program, decompile it,
  recompile the result, run both, compare — not by eyeballing. The layered
  results (AST construction, structuring, C compilation, behavioural
  equivalence, reported separately) are in
  [Measured results](#measured-results-measured-on-080) below.
- **Secret and string recovery.** Plain byte arrays come back as readable
  strings. XOR (single-byte, repeating multi-byte, affine keystream) and
  AES-ECB/CBC payloads are recovered **when the key is in the binary**, with
  the key printed beside the plaintext as evidence. Cython `.pyx` strings
  packed into compiled modules are recovered too. When the key is *not* in
  the image, BINORYX says so instead of guessing — AES without its key is
  information-theoretically unrecoverable, and no claim is made. The exact
  boundaries, including the cases that are **not** recovered, are stated in
  [Encrypted and obfuscated recovery](#encrypted-and-obfuscated-recovery--with-its-limits).
- **Cython modules are a first-class input.** Dense pointer chasing, refcount
  traffic, CPython C-API calls through the PLT, obfuscated Cython: measured
  corpora for all of them live in `tests/cython/`.
- **Stripped binaries.** Function discovery from `.eh_frame`, call targets,
  prelude signatures and PLT classification; symbols and relocations are
  also recovered from `PT_DYNAMIC` when section headers are gone, including
  RELR packed relocations and symbol versioning.
- **Fast and local.** A native C++20 engine with `-j` parallelism
  (byte-identical output for any job count), progress on stderr, per-function
  and overall timeout guards so a hostile binary is stubbed rather than left
  hanging, and no network access. It runs on a phone under Termux.
- **Honest limits.** Unsupported instructions are reported by name, never
  guessed. Every capability number below names the harness that measured it,
  and the known failures are listed by construct, not hidden in a percentage.

## What's new in 1.0.0

- **Arabic / UTF-8 string recovery fixed** — non-ASCII text embedded in a
  binary (Arabic and other UTF-8 strings) is recovered and emitted correctly
  in the reconstructed C instead of being mangled or dropped (measured Arabic 4/4, including XOR-encoded).
- **Wide-string recovery** — UTF-16LE/BE strings, plus UTF-32 and XOR-encoded
  wide strings, are recognised and emitted as readable text.
  Measured 2026-12-19 (`tests/strings_bytes/run_utf16_strings.py`): **16/16** known wide strings recovered on x86-64 at O0 and O2 and on PE32+ (UTF-16LE Arabic/Chinese/Russian/emoji/mixed/short/odd-offset, UTF-16BE, UTF-32LE/BE, XOR-encoded UTF-16LE, `char16_t`/`char32_t` literals), up from 0/2 on the pristine 1.0.0 build; negative controls (random `uint16` / small-int / ASCII tables) produced no false wide claims on those legs. Windows-1256/Latin-1 legacy encodings are not recovered (0/2, by design). Known limit: a statically linked aarch64 binary's libc code produced extra false wide-string claims (measured 16/16 true strings there, plus false positives in libc code) — wide claims on static binaries need the same reader check as `decrypted_*` claims.
- **Call graph output** — `--call-graph text`, `--call-graph dot` and
  `--call-graph json` emit who calls whom, for reading, for Graphviz, or for
  tooling. Measured (1.0.0 fix round, `tests/call_graph/run_call_graph.py`, all pass): on a known-graph fixture, all 12 required edges plus `printf` and the indirect `main→c` edge found at O0 and O2 (stripped O2 identical), recursion marked, parameter-indirect call listed unresolved with a named reason — no invented edge. On stripped `/bin/ls`: 191 functions, 303 nodes, 643 edges from 1,184 call sites (28 indirect: 4 resolved, 24 unresolved and named), 112 external, ~0.1 s.
- **Cython XOR payload recovery fixed** — a stored XOR-encrypted `bytes`
  literal in a compiled Cython module is recovered again.
  Measured 2026-12-19 (`tests/strings_bytes/run_strings_bytes.py`, Cython 3.3.2): Cython XOR + AES `bytes` literals **2/2** (was 1/2 on the pristine 1.0.0 build); the XOR plaintext is recovered with a 3-byte tail (`"cython xor payload hidden in bytesP>]"`, 37 of 34 bytes exact).
- **No prebuilt binaries** — the bundled prebuilt Capstone library is gone;
  pip and CMake builds on every platform compile Capstone 5.0.7 from the
  vendored `third_party/capstone/` sources.
- **MIT licence** — BINORYX is MIT-licensed, © 2026 أحمد الحراني
  (Ahmed Al-Harrani); vendored components keep their own licences.
- Full history in [CHANGELOG.md](CHANGELOG.md). The measured tables below
  still carry the numbers recorded on **0.8.0** and are labelled as such;
  they are not re-labelled as 1.0.0 results.

## Quick start

```bash
pip install binoryx                 # from PyPI — builds engine + vendored Capstone
# or from source:  git clone https://github.com/Gisnsl/binoryx && cd binoryx && pip install .
binoryx -i examples/arith_aarch64_android_O1.so -o arith.c
binoryx -i /bin/ls --info           # report only, no output file
binoryx -i libfoo.so -j 4 --progress -o foo.c
binoryx -i libfoo.so --call-graph dot -o foo.c   # + call graph (text|dot|json)
```

## Structure recovery

### Control flow and the structurizer

Machine code is lifted to a width-explicit IR, then each function's control
flow graph (CFG) is built with successors, dominators, post-dominators and
natural loops, converted to SSA (phi placement, renaming, constant/copy
folding, GVN), and structured back into `if`/`else`, `while`, `do`/`while`,
counted `for`, `break`/`continue` and `switch` (jump tables and comparison
chains).

**Goto-retained policy:** `goto` is never force-deleted. Where a CFG cannot
be rebuilt in structured form safely — irreducible flow, multiple-entry
loops, awkward switch fallthrough — the `goto` form is kept and the output
says so explicitly (`goto form retained for N …`), rather than emitting
structured-looking C with changed semantics. Phi elimination is checked for
semantic preservation on the measured corpora (see the phi-cycle numbers in
the measured table).

Measured on 0.8.0: acceptance harness AST construction **68/68**, AST
structuring **59/68**, C compilation **28/32**, behavioural equivalence
**34/68**; counted-`for` recovery **77 `for` loops at O0** (was 8), and
**0 at O2/O3/O2-stripped**, where rotated/peeled loops still print as
`do`/`while` — a named gap, listed under
[Limitations](#limitations--stated-plainly). Control-flow flattening is
lifted faithfully, **not** unflattened: the flattened fixture completes, but
its state machine and `goto`s remain (see
[Encrypted and obfuscated recovery](#encrypted-and-obfuscated-recovery--with-its-limits)).

### Call graph

`--call-graph` emits the recovered caller → callee relationships in three
formats:

```bash
binoryx -i libfoo.so --call-graph text   # human-readable caller/callee list
binoryx -i libfoo.so --call-graph dot    # Graphviz DOT, pipe to `dot -Tsvg`
binoryx -i libfoo.so --call-graph json   # machine-readable, for tooling
```

Edges come from actual call sites with constant-tracking proof; indirect calls are resolved only on proof, otherwise listed unresolved with a named reason. Measured in the 1.0.0 fix round (`tests/call_graph/run_call_graph.py`, all pass): a known-graph fixture recovers all 12 required edges plus `printf` and the indirect `main→c` edge at O0 and O2, identical when stripped, with recursion marked and the parameter-indirect call unresolved by name. Stripped `/bin/ls`: 191 functions, 303 nodes, 643 edges, 1,184 sites (28 indirect: 4 resolved, 24 unresolved), 112 external nodes, ~0.1 s, no hang; `python3.12`: 11,687 functions, 32,421 edges, 1.8 s. Limits: ARM32 call graph is not supported (named error); stack-local and vtable indirect calls stay unresolved by design; AArch64 and x86-32 are smoke-tested only.

### Type recovery

- **DWARF** (including compressed DWARF): names and types are read and
  emitted — struct/union/enum/typedef definitions, with scalar
  parameter/local/global/return types adopted into declarations. Measured
  on 0.8.0: typed vars 484/484, params 211/211, returns 87/87, 99 type
  definitions emitted, globals 21/21; expected DWARF type/name tokens in
  the emitted C **85/123** (the 38 missing are named in the 0.8.0 report:
  optimised-out locals, frame array locals, `g_label`).
- **Inferred types** where no DWARF exists: signedness, struct fields
  (`->field_<off>`), typed array indexing, function-pointer typedefs,
  readable variable names from usage, globals with initialisers.
- **C++ vtable/RTTI, evidence only.** Classes, vtable address points and
  RTTI are recovered from offsets, access patterns and cross-references —
  no struct or vtable is inferred without that evidence, and union types
  are reported as overlap evidence, not claimed as a type. Measured on
  0.8.0: libstdc++ 195 classes / 207 vtable address points; C++ virtual
  dispatch / RTTI behavioural cases **23/60 → 32/60** (identity dispatch
  with original-operation fallback).
- Pointer/float/`_Bool`/aggregate types are deliberately **not** adopted
  into declarations: adopting pointer types was measured to make behaviour
  worse (34/68 → 31/68 on the acceptance harness), because it rescales byte
  arithmetic and converts bit patterns.

## String encodings

- **UTF-8, including Arabic.** Fixed in 1.0.0: printable checks are now
  general UTF-8 rather than ASCII-only, so Arabic and other non-ASCII text
  embedded in a binary is recovered and emitted correctly instead of being
  mangled or dropped.
- **UTF-16LE and UTF-16BE**, plus **UTF-32** and **XOR-encoded wide
  strings**: wide strings stored in the image are recognised and emitted as
  readable text alongside the byte strings. Measured 2026-12-19: **16/16** on x86-64 O0/O2 and PE32+ (`tests/strings_bytes/run_utf16_strings.py`), from 0/2 before; Windows-1256/Latin-1 are not recovered (0/2, by design), and statically linked aarch64 libc code still yields extra false wide claims.
- Plain C/C++ byte arrays and stored Cython `b"…"` / `.pyx` string literals
  come back as readable strings (measured table below). Data that only
  exists at runtime — for example a Cython `bytes([102, 9, …])` integer
  list — is integers in code, not a stored string, and is not recovered as
  one.

## Encrypted and obfuscated recovery — with its limits

Recovery here is **layered pattern decoding of stored blobs** (base64,
affine/repeating XOR, `xor+zlib`, VM push/out immediates, composing to
depth 3 with strict base64 and checksum-verified inflate). It is not
emulation of the program's own decoder, and the key/address evidence is
printed beside every recovered plaintext so a reader can check the claim.

Measured 2026-12-19 on the pristine 1.0.0 build, except the Cython XOR/AES row, re-measured on the 1.0.0 fix-round build
(`tests/strings_bytes/` harness and the VM/encoding matrix):

| Technique | Measured result |
|---|---|
| Plain C++ byte arrays | **7/7** |
| XOR single-byte, key in binary | **4/4** |
| XOR repeating 8-byte key in binary | **2/2** |
| AES-ECB/CBC, key in binary (C++) | **3/3** |
| Cython `.pyx` strings + stored `bytes` forms | **13/14** (the miss: a runtime `bytes([...])` list) |
| VM/encoding matrix (vm / xor / base64 / zlib / layered, C/C++ × x86-64/aarch64) | secret present in output **23/24** (sole miss named: `xor_cpp_aarch64`) |
| Stripped secret fixture (`examples/secret_fixture.so`) | **2/2** planted XOR payloads, keys printed |
| Cython XOR + AES `bytes` literals | **2/2** with AES (fix round, 2026-12-19; was 1/2 pristine — XOR plaintext recovered with a 3-byte tail) |

### What is not recovered — stated plainly

- **The key must be in the binary** for AES-ECB/CBC and for repeating
  multi-byte XOR. AES without its key in the image is not claimed (0/1 on
  the key-absent fixture, correctly). AES search limits: key 16/24/32
  bytes, ciphertext within ±16 KiB of the key, ECB or CBC chained from the
  preceding image block, plaintext must be text-shaped/PKCS#7-proven. There
  is no CTR/CFB/GCM, ChaCha, RC4 or Salsa recovery.
- **No runtime-derived or runtime-supplied keys.** A repeating key taken
  from `argv` (or otherwise computed at runtime) is not evaluated and not
  recovered (0/1 at O0 and O2 on the probe fixture). Single-byte XOR over
  long prose can be brute-forced over 256 keys — a property of the cipher,
  not key recovery.
- **No general rolling keystream.** The affine form (`key + i*step`) is
  searched; a general stateful keystream such as `k = k*31 + 7` is not
  (0/1 at O0 and O2).
- **VM bytecode: push/out pattern only, not devirtualisation.** A stride-3
  (opcode, printable immediate, opcode) record stream, optionally under
  single-byte XOR, is recognised — that is what recovers the matrix VM
  secrets. Opcode semantics are not evaluated: computed/transformed output,
  arithmetic results and bytecode control flow are not reconstructed, and
  the interpreter itself lifts but stays `goto`-heavy.
- **Short or spaceless XOR tokens are missed.** Below the length/prose
  gates a payload is not identifiable: a 7-byte token with its key in code
  and a 17-byte stack-buffer payload were both missed at O0 and O2.
- **Cython `--embed` obfuscated payloads built from immediates** (XOR/AES/VM
  cases) are not recovered as plaintext (0/3 measured); plain secrets in
  those modules are found inside large string-table blobs, not as clean
  literals.
- **Control-flow flattening is lifted, not unflattened** (state machine and
  12–13 `goto` remain on the flattened fixture).
- **False `decrypted_*` claims exist.** On secret-free binaries the
  recovery still emits a small number of false claims (measured: 3 on
  `/bin/ls`, 11 reported on sqlite3 in 0.8.0). The key/address evidence is
  printed with each claim so it can be rejected by reading, but the claims
  are false and are counted as such.

## Before / after — real output

Everything below was generated by BINORYX 0.8.0 from the binaries named;
nothing is hand-written or cleaned up.

### AArch64 (Android arm64-v8a)

Original source (`examples/arith_source.c`):

```c
int add(int a, int b) { return a + b; }
int calc(int a, int b) { if (a > b) return a * b; else return a - b; }
int sum_to(int n) { int s = 0; for (int i = 0; i <= n; i++) s += i; return s; }
```

`binoryx -i examples/arith_aarch64_android_O1.so` (3/3 functions in that
fixture) reconstructs, among the rest:

```c
int add(uint64_t a, uint64_t b)
{
    return (uint64_t)((uint32_t)b + (uint32_t)a);
}

uint64_t calc(uint64_t a, uint64_t b)
{
    uint64_t tmp, ast_mat_21;

    tmp = a;
    tmp = (uint64_t)(((uint32_t)a ^ 2147483648U) > ((uint32_t)b ^ 2147483648U) ? (uint32_t)(uint64_t)((uint32_t)b * (uint32_t)a) : (uint32_t)(uint64_t)((uint32_t)a - (uint32_t)b));
    ast_mat_21 = tmp;
    return ast_mat_21;
}
```

Widths are explicit — a 32-bit `int` in the original stays a 32-bit operation
in the reconstruction — because the output is meant to *behave* like the
binary when recompiled, not merely resemble the source. The compiler had
already collapsed `sum_to`'s loop into a closed-form formula at `-O1`, and
the reconstruction faithfully shows that formula.

### Secret recovery (stripped x86-64)

`examples/secret_fixture.so` is a stripped shared object holding two
known plaintexts XOR-encrypted with keys inside the binary (single-byte and
repeating 8-byte) plus one plain banner string. Neither plaintext appears in
`strings` output. `binoryx -i examples/secret_fixture.so` recovers both,
with the evidence printed beside each one:

```c
static const char decrypted_2020[49] = "the vault combination changes every friday night";  /* XOR key {19,127,66,165,9,195,94,33}, 48 bytes at 0x2020 */
static const char decrypted_2060[44] = "attack at dawn from the northern ridge line";  /* XOR 0x5a, 43 bytes at 0x2060 */
```

The fixture source is `examples/secret_fixture.c`; rebuild it and check.
The measured limits (key absent, runtime-built byte lists, false positives)
are in `tests/strings_bytes/README.md`.

<p align="center">
  <img src="docs/assets/before-after.svg" alt="Before/after: stripped secret fixture in, recovered plaintexts and recompilable C out" width="100%">
</p>

## Supported targets

Full table with evidence per row: [docs/supported_targets.md](docs/supported_targets.md).

| Format | Architectures | State |
|---|---|---|
| ELF64 | x86-64 (SysV), AArch64 (AAPCS64 / Android arm64-v8a) | full pipeline, differential-tested |
| ELF32 | ARM32/Thumb (AAPCS), x86-32 | full pipeline, qemu-executed harness for ARM32 |
| PE32+ `.exe`/`.dll` | x86-64 (Windows ABI) | exports/imports/`.pdata` discovery |
| PE32 `.exe`/`.dll` | x86-32 | SEH chain reported by name, not lifted |
| Mach-O, raw/firmware | — | **not implemented** |

Recovered beyond instructions: `if`/`else`, `while`, `do`/`while`, `for`
(counted loops), `break`/`continue`, `switch` (jump tables and comparison
chains), faithful `goto` for irreducible flow; struct fields
(`->field_<off>`), typed array indexing, function-pointer typedefs, C++
vtable/RTTI/class-hierarchy recovery with identity-dispatch virtual calls;
readable variable names from usage; globals with initialisers; DWARF
(including compressed) names and types — struct/union/enum/typedef
definitions emitted, scalar types adopted — and `.eh_frame` evidence;
Cython module reconstruction.

## How it works

```
binary bytes
  -> load        ELF/PE parsing, symbols, relocations, DWARF, .eh_frame
  -> discover    function boundaries, with or without symbols
  -> decode      Capstone 5.0.7, structured operands
  -> lift        machine code -> width-explicit IR (per-architecture lifters)
  -> cfg         successors, dominators, post-dominators, natural loops
  -> ssa         phi placement, renaming, constant/copy folding, GVN
  -> types       signedness, names, globals, struct fields, fn-ptr types
  -> structure   if/else, loops, switch, break/continue, goto fallback
  -> ast         typed high-level AST + independent cleanup passes
  -> codegen     C11 with precedence-correct, width-faithful expressions
```

Every stage has one job and a narrow interface; the engine never
pattern-matches on instruction text. Details in
[docs/architecture.md](docs/architecture.md); dependency audit in
[docs/dependencies.md](docs/dependencies.md).

## Measured results (measured on 0.8.0)

<p align="center">
  <img src="docs/assets/stats.svg" alt="BINORYX measured results on 0.8.0: core differential corpus 144/144, native tests 331/331, AST tests 102/102, stripped /bin/ls 191 functions found, secret recovery 2/2" width="100%">
</p>

<!-- MEASURED-NUMBERS: re-measured on the merged 0.8.0 tree, 2026-12-19.
     Rows measured in earlier rounds keep their version label. -->

| Measurement | Result | Harness |
|---|---|---|
| Acceptance harness, four separate layers (8 fixtures × O0/O2/O3/O2-stripped, 68 functions) | AST construction **68/68**, AST structuring **59/68**, C compilation **28/32**, behavioural **34/68** | `tests/harness/run_harness.py` |
| DWARF type recovery in emitted C (debug variants) | expected type/name tokens **85/123** (10/123 before the wiring); typed vars 484/484, params 211/211, returns 87/87, 99 type definitions, globals 21/21 | acceptance harness |
| `for`-loop recovery (20 fixtures × O0/O2/O3/O2-stripped) | O0: **77 `for`** / 32 `while` (was 8/101); O2/O3/O2-stripped: 0 `for` (rotated loops, named gap); output `gcc -c` **80/80** | loop fixture measure, 0.8.0 report |
| C++ virtual dispatch / RTTI (5 fixtures × O0/O2/O3/O2-stripped, 60 entries) | behavioural **23/60 → 32/60** (identity dispatch with original-operation fallback) | C++ fixture harness, 0.8.0 report |
| Phi-cycle / nested-loop corpus (27 functions × 4 variants) | gcc behavioural **105/108**, clang **94/108 → 97/108**, no regression in the wider set | phi fixture harness, 0.8.0 report |
| Native unit tests | **331 passed / 0 failed / 0 skipped** with `tests/binaries/*.so` (317/0/1 without), AST tests **102/102** | `build/binoryx_native_tests`, `build/binoryx_ast_tests` |
| `/bin/ls` (stripped) | **191** functions found, **174** complete, 82.6% coverage, output `gcc -fsyntax-only` clean | CLI `--json`, 0.8.0 |
| Differential execution, control-structure fixtures (8 fixtures × O0/O2/O2-stripped) | **84/105** assertions, output `gcc -c` clean **24/24** | fixture harness, 0.7.0 report |
| Core differential corpus (fixtures 01–18, 144 cases) | **144 pass / 0 fail** (measured at 0.3.0–0.4.0, no regression since) | `tests/` differential suite |
| String/bytes recovery | plain byte arrays **7/7**, XOR single-byte **4/4**, XOR repeating **2/2**, AES-ECB/CBC **3/3** (key in binary), Cython strings **13/14** | `tests/strings_bytes/` |
| Obfuscated Cython modules | **248/248** functions both architectures, output recompiles and runs, AES verified | `tests/cython/` |
| Stripped discovery (dynsym-only) | exact function starts, **0 false positives** on the measured modules | discovery harness |

The full measured history — including every regression and the failures
still open, by name — is in [docs/CAPABILITY_REPORT.md](docs/CAPABILITY_REPORT.md)
and the per-release reports under `docs/reports-*/`. Nothing there is
estimated or borrowed from another tool.

## BINORYX vs Ghidra — measured, same binaries (BINORYX 0.8.0 vs Ghidra 12.2)

<!-- MEASURED-NUMBERS: comparison table, BINORYX 0.8.0 vs Ghidra 12.2,
     measured 2026-12-19; regenerate with
     scripts/benchmark/compare_ghidra.py and update docs/COMPARISON.md. -->

Ghidra is a mature, general reverse-engineering framework; BINORYX is a
focused binary-to-C decompiler. On the same binaries, measured head-to-head
(method and full table in [docs/COMPARISON.md](docs/COMPARISON.md)):

| Binary (stripped) | Functions found (FDE ref) | Complete / decompiled | Time | Output recompiles |
|---|---|---|---|---|
| `/bin/ls` | BINORYX **191** (188) · Ghidra 98 | 174/191 · 98/98 | **21 s** · 36 s | BINORYX ✅ · Ghidra ❌ |
| `/usr/bin/sqlite3` | BINORYX **378** (375) · Ghidra 177 | 350/378 · 176/177 | **40 s** · 73 s | BINORYX ✅ · Ghidra ❌ |
| Cython x86-64 module | BINORYX 58 · Ghidra 59 | **58/58** · 59/59 | **2.1 s** · 41 s | BINORYX ✅ · Ghidra ❌ |
| Secret fixture | BINORYX 9 · Ghidra 8 | 9/9 · 8/8, secrets **2/2 vs 0/2** | **0.1 s** · 40 s | BINORYX ✅ · Ghidra ❌ |

- **Where BINORYX measured stronger:** function discovery on stripped ELF
  binaries (ls 191 vs 98, sqlite3 378 vs 177, against `.eh_frame` FDE
  references of 188 and 375); output that recompiles as a standalone C11
  translation unit (8/8 binaries vs 1/8 for Ghidra pseudocode, which is not
  designed to compile — a purpose difference, stated in the comparison);
  planted XOR secret recovery (2/2 vs 0/2) and Cython string recovery with
  the key as evidence; speed on the system binaries measured (ls 20.9 s vs
  35.7 s, sqlite3 40.0 s vs 73.1 s; Cython x86-64 2.1 s vs 40.6 s, JVM
  startup included for Ghidra); a one-command CLI and Python API that run in
  Termux.
- **Where Ghidra measured stronger:** decompilation completeness per created
  function (98/98 on ls, 176/177 on sqlite3, 64/64 on the AArch64 Cython
  module, where BINORYX coverage is 46.3%; BINORYX coverage on ls is 82.6%
  and on sqlite3 70.5%); compact typed pseudocode (3–6× fewer lines: ls
  10,755 vs 50,739); defined-string breadth (ls 493, sqlite3 1,543); and, by
  documented scope rather than this measurement, architecture/format
  breadth (Mach-O, raw firmware, dozens of processors) and interactive
  analysis.

**IDA was not measured** (no licence available), and no general superiority
over Ghidra or IDA is claimed. The comparison exists so you can pick the
right tool per job — and run both.

## Install

### pip (recommended)

Requirements: Python ≥ 3.10 and a C++20 compiler. Nothing is downloaded at
build time beyond the declared build requirements (`setuptools`, `Cython`);
the Capstone 5.0.7 sources are vendored in `third_party/capstone/` and
compiled into the extension. There is no CMake and no Make in this path.

From [PyPI](https://pypi.org/project/binoryx/):

```bash
pip install binoryx
binoryx --version
```

Or from source — [github.com/Gisnsl/binoryx](https://github.com/Gisnsl/binoryx):

```bash
git clone https://github.com/Gisnsl/binoryx.git
cd binoryx
pip install .
binoryx --version
```

The compiler is detected per platform: `CXX` from the environment wins, then
the platform's preferred drivers — `clang++` first on Android/Termux and
macOS, `g++` first on desktop Linux and Windows (MinGW-w64), with the other
driver, plain `c++`, versioned names, and finally Zig as fallbacks. MSVC
(`cl.exe`) is not supported; on Windows use MinGW-w64 `g++` or LLVM `clang++`.

### Termux (Android)

```bash
pkg install python clang        # or: pkg install python gcc
pip install binoryx             # or, from a clone: pip install .
binoryx -i /data/data/com.termux/files/home/libfoo.so -o foo.c
```

Plain `pip install .` is the supported command — no extra flags, no manual
Capstone build. Termux's Python reports `linux`, and its `clang++` links
libc++ while `g++` links libstdc++; the build detects Android/Termux first
and follows the driver, so an install with only one of the two compilers
still builds. A pre-generated `python/binoryx/_native.cpp` also ships, so
`pip install --no-build-isolation .` works offline without Cython.

### CMake (native CLI + library, no Python)

Requirements: CMake ≥ 3.20 and a C++20 compiler. Capstone is taken from, in
order: explicit `-DBINORYX_CAPSTONE_INCLUDE_DIR`/`-DBINORYX_CAPSTONE_LIBRARY`,
`CAPSTONE_ROOT`, the vendored `third_party/capstone/` sources compiled from
source (any platform — no prebuilt binaries ship with BINORYX), then a
system Capstone. A plain configure therefore works with no variables at all:

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j
./build/binoryx --version
./build/binoryx_native_tests
```

This produces `build/binoryx` (CLI), `build/libbinoryx.so` (stable C ABI,
`include/binoryx/api/binoryx_c.h`) and the native test binaries.

## CLI usage

```bash
binoryx -i input.so -o output.c            # decompile to a file
binoryx -i input.so                        # decompile to stdout
binoryx -i input.so --info                 # functions / coverage / time report
binoryx -i input.so --json                 # machine-readable report
binoryx -i input.so --call-graph text      # caller/callee list
binoryx -i input.so --call-graph dot       # Graphviz DOT call graph
binoryx -i input.so --call-graph json      # JSON call graph
binoryx -i input.exe -j 4 -o output.c      # PE32+ works too
binoryx -i input.so --annotate -o out.c    # provenance/analysis comments
binoryx -i input.so --verify -o out.c      # compile-check the result
binoryx --capabilities                     # support matrix as JSON
binoryx --version
```

| Option | Meaning |
|---|---|
| `-i, --input <file>` | input binary (ELF64, ELF32 x86/ARM, PE32+/PE32) |
| `-o, --output <file>` | write the reconstructed C here (default: stdout) |
| `--arch <name>` | `auto` (default) \| `x86_64` \| `aarch64` \| `arm32` \| `x86_32` |
| `--optimization <level>` | `balanced` (default) \| `aggressive` |
| `--symbols <mode>` | `auto` (default) \| `ignore` |
| `-j, --jobs <n>` | worker threads for the per-function passes; output is byte-identical for any count |
| `--progress` / `--no-progress` | progress bar on stderr (default: shown only on a terminal; stdout and the output file stay clean) |
| `--max-functions <n>` | cap discovered functions (default: no cap) |
| `--discovery-timeout <s>` | function-discovery wall-clock budget |
| `--function-timeout <s>` | per-function hang guard; a function still running after `<s>` seconds is stubbed and the rest finishes (default 20, `0` disables) |
| `--timeout <s>` | overall soft deadline; past it, unstarted functions are stubbed and everything completed is kept. Completed functions stream to the output file as they finish, and Ctrl-C / SIGTERM ends the run the same way instead of losing it |
| `--discover` / `--no-discovery` | force or disable symbol-free function discovery |
| `--call-graph <format>` | emit the caller → callee call graph: `text` (readable list), `dot` (Graphviz), or `json` (machine-readable) |
| `--annotate` | add provenance/analysis comments (default: plain C only) |
| `--verify` | compile-check the result when a compiler is found |
| `--info` / `--json` | print the analysis report (text / JSON) |

### Python API

```python
from binoryx import Decompiler

with Decompiler(jobs=4) as engine:
    result = engine.decompile(input_file="libfoo.so", output_file="foo.c")

print(result.arch, result.format)
print(result.stats.functions_complete, "/", result.stats.functions_total)
print("coverage %.1f%%" % (result.stats.coverage * 100))
for fn in result.functions:
    print(fn.signature, "complete" if fn.complete else fn.note)
print(result.source)
```

The Python layer is a thin wrapper over the native engine's stable C ABI
(ctypes, with an optional Cython accelerator when built — `Decompiler.backend`
reports which; both produce byte-identical output). No analysis is
reimplemented in Python.

## Limitations — stated plainly

- **Optimised loops still print as `do`/`while`.** Counted-loop recovery
  fires on the O0 fixture corpus (77 `for` loops measured in 0.8.0), but
  rotated/peeled O2/O3 loops are not converted: proving the entry condition
  needs a bound argument the AST layer does not yet make (measured 0 `for`
  at O2/O3/O2-stripped).
- **Named failing constructs** in the current corpus include SIMD-vectorised
  phi cycles (`pshufd`/`paddd` forms), speculative-devirtualisation guard
  loss in C++ dispatch, and a read-only recovered-string assignment that
  fails C compilation on one harness fixture at every optimisation level;
  the 0.8.0 report lists them by fixture.
- **No Mach-O, no raw/firmware images**, and no lifters beyond
  x86-64/x86-32/AArch64/ARM32 (Capstone can decode more; BINORYX does not
  decompile it).
- **Secrets need their key in the binary** (except single-byte XOR over long
  prose, which is brute-forceable over 256 keys — a property of the cipher,
  not key recovery). Runtime-derived keys, general rolling keystreams,
  short/spaceless XOR tokens, VM semantics beyond push/out immediates, and
  control-flow unflattening are not recovered; a runtime-built
  `bytes([...])` list in Cython is integers in code, not a stored byte
  string, and is not recovered as one. False `decrypted_*` claims occur on
  secret-free binaries, with evidence printed. Details and numbers:
  [Encrypted and obfuscated recovery](#encrypted-and-obfuscated-recovery--with-its-limits).
- **Types are partial:** DWARF struct/union/enum/typedef definitions are
  emitted and scalar parameter/local/global/return types adopted, but
  pointer/float/aggregate types are deliberately not adopted into
  declarations (measured to rescale byte arithmetic / convert bit
  patterns); union types are reported as overlap evidence, not claimed;
  nested and array-of-struct field naming is incomplete. Standalone
  *linking* of decompiled C can still need the assisted stubs;
  syntax-clean compilation is the measured bar.
- **x86-64 FP varargs, `setjmp`/TLS forms, MEMORY-class argument passing**
  and NEON-heavy AArch64 functions have named gaps.
- Output is machine-faithful C, not the original source: names, types and
  structure are recovered evidence, and explicit width casts remain where
  the machine semantics require them.

## Repository layout

```
include/binoryx/    public headers, one directory per pipeline stage
src/                the engine: formats, decoder, lifters, CFG, SSA,
                    structurizer, AST, type recovery, codegen, C ABI, CLI
python/binoryx/     Python package (ctypes + optional Cython accelerator)
examples/           example binaries + sources used in this README
tests/              unit, differential, Cython, obfuscation, PE, ARM32,
                    strings/bytes and Python test corpora
benchmarks/         corpus, harness, recorded results
scripts/            benchmark (incl. the Ghidra comparison), cross-compile,
                    test and toolchain drivers
docs/               architecture, supported targets, dependencies, testing,
                    capability report, Ghidra comparison, per-release reports
docs/assets/        banner.png (1280×640, shown above), banner.svg (its
                    editable source), logo.svg (slashed-B icon),
                    stats.svg, before-after.svg, comparison.svg
third_party/        vendored Capstone 5.0.7 (BSD-3-Clause; see notices)
```

## Testing

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build -j
./build/binoryx_native_tests
./build/binoryx_ast_tests
python -m pytest tests/python
scripts/run_tests/run_all.sh
```

Three layers: native unit tests, the differential suite (compile →
decompile → recompile → execute both → compare on the same input vectors;
a case passes only when every exported function agrees on every vector),
and the Python API tests. See [docs/testing.md](docs/testing.md) for what
each layer proves and what it does not.

## Contributing

Measure, don't assert — that is the whole culture. Before/after numbers on
the same inputs, failures reported by named instruction or construct, no
fixture-specific special-casing, no shipped hangs, and no unmeasured
superiority claims. The full ground rules are in
[CONTRIBUTING.md](CONTRIBUTING.md).

## Author

**أحمد الحراني (Ahmed Al-Harrani)** — creator and maintainer of BINORYX.

- Repository: [github.com/Gisnsl/binoryx](https://github.com/Gisnsl/binoryx)
- PyPI: [pypi.org/project/binoryx](https://pypi.org/project/binoryx/) — `pip install binoryx`
- GitHub: [@Gisnsl](https://github.com/Gisnsl)
- Telegram: [t.me/maho_s9](https://t.me/maho_s9)

## Licence

MIT — see [LICENSE](LICENSE). Copyright © 2026 أحمد الحراني
(Ahmed Al-Harrani). Third-party components (vendored Capstone 5.0.7,
BSD-3-Clause, plus its LLVM-derived tables under UIUC/NCSA) keep their own
licences; the full audit is in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). No GPL component is linked
into the engine.

## Responsible use

BINORYX is a tool for understanding binaries you own or are authorised to
analyse: your own builds, CTF and research targets, interoperability,
security auditing, and recovering lost source. Use it within the law and
the licences of the software you examine.

---

<p align="center">
  <strong>BINORYX 1.0.0</strong> · Binary Intelligence · Native Reconstruction<br>
  © 2026 أحمد الحراني (Ahmed Al-Harrani) ·
  <a href="https://github.com/Gisnsl/binoryx">github.com/Gisnsl/binoryx</a> ·
  <a href="https://pypi.org/project/binoryx/">pypi.org/project/binoryx</a> ·
  <a href="https://t.me/maho_s9">t.me/maho_s9</a> · MIT License
</p>
