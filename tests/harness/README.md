# BINORYX unified acceptance harness

One re-runnable harness over real binary fixtures, classifying every
case on **four separate layers** — never collapsed into one number —
with a named failure reason per failing function/case.

## What it runs

Fixtures (`fixtures/*.c`, exported `fx_*` functions, deterministic and
UB-free over the driver's input vectors) cover typedefs/enums/structs/
unions/bitfields, arrays/strings/globals, loops/switch, pointers/
linked lists, float/double + signed/unsigned conversions, recursion/
callbacks/variadic helpers. Each fixture is compiled four ways:

| variant | build | DWARF |
|---|---|---|
| `O0` | `gcc -O0 -g -shared -fPIC` | present |
| `O2` | `gcc -O2 -g -shared -fPIC` | present |
| `O3` | `gcc -O3 -g -shared -fPIC` | present |
| `O2s` | `gcc -O2 -g`, then `strip --strip-all` | **absent (fallback check)** |

## The four layers

1. **AST construction** — per `fx_*` function (`probe.cpp`, linked
   against `libbinoryx_core.a`, same lift→SSA→structure→`generate_c`
   pipeline as the engine): lifting succeeded and bridge lowering
   produced an HL-AST body without truncation. Failure reasons:
   `lift-failed`, `bridge-truncation`, `no-body`.
2. **AST structuring** — per function: the structurizer completed
   (`StructuredFunction::complete`) **and** the HL-AST body was
   accepted (`FunctionText::ast_emitted`, no `hl-ast-fallback:*`).
   Failure reason is the structurizer note or the fallback reason
   (`validate`, `duplicated-side-effect`, `body-bloat`, …).
3. **C compilation** — per case: the CLI's emitted C compiles
   (`gcc -c`) **and links** (`gcc -shared -nostdlib`; the
   reconstruction defines `_init`/`_fini` itself, so CRT objects
   would collide, and the driver `dlopen`s with `RTLD_LAZY`). Reason names the stage
   (`compile:` / `link:`) and the first compiler diagnostic.
4. **Behavioural equivalence** — per function: original and
   reconstruction are `dlopen`ed by `driver.c` in isolated processes
   (one per object+function, 10 s timeout) and compared over 14
   deterministic input vectors. The reconstruction is run twice:
   a result that only sometimes matches (ASLR-dependent garbage)
   is classified `nondeterministic reconstruction`, not a pass. A pair the **original** cannot run
   (crash/timeout) is recorded as invalid with its evidence and
   excluded — never reclassified silently, never counted against the
   reconstruction.

Alongside, the probe reports DWARF recovery per case (present,
functions, typed vars/params/returns, type declarations, typed
globals) and the runner counts expected DWARF name/type tokens in the
emitted C for the debug variants. The stripped variant must show
`present=false` and still pass/fail the same four layers on inference
alone — that is the clean-fallback check.

## Running it (including on the merged tree)

```sh
cmake -S . -B build
cmake --build build -j4
python3 tests/harness/run_harness.py --build-dir build \
    --json harness.json --md harness.md
```

Options: `--cli PATH` (default `<build-dir>/binoryx`), `--fixtures
01_types_basic,05_loops_control`, `--variants O0,O2s`, `--workdir DIR`
(case artefacts: `orig.so`, `recon.c`, `recon.so` per case),
`--timeout SECONDS` (per-case decompile/probe), `--cc/--cxx`,
`--no-fail` (measurement run: exit 0 even when a layer fails; default
exit is 1 when any case fails any layer).

The probe is compiled by the runner against
`<build-dir>/libbinoryx_core.a` and the `libcapstone_bundled.a` archive
CMake builds from the vendored `third_party/capstone/` sources,
so on the merged tree it automatically measures the merged engine —
no harness change is needed after other regions land, as long as the
internal headers it uses (`loader`, `lifter`, `ssa`, `structurize`,
`c_codegen`, `type_recovery`, `binary/dwarf`) keep their interfaces.

## DWARF type recovery contract (for the integrator)

`read_dwarf()` (`src/formats/dwarf.cpp`, `include/binoryx/binary/dwarf.hpp`)
now fills, when debug info exists:

- `DwarfVarInfo::type` — abstract C spelling (`int`, `const char *`,
  `struct point *`, `enum color`, `score_t`, `int[12]`,
  `long (*)(long, long)`), plus `byte_size`, `is_signed`,
  `is_pointer`, `is_float`, `is_aggregate`, `is_array`, `is_const`,
  and for globals/statics `address`/`has_address`. `declaration`
  holds the ready-made declaration with the variable's own name
  (correct array/function-pointer declarator placement).
- `DwarfFuncInfo::return_type` (+ size/signedness/pointer/float) and
  `is_variadic`; parameters are in declaration order in `vars`
  (unnamed parameters included, `name` empty).
- `DwarfInfo::types` — every struct/union/enum/typedef definition
  reachable from the recovered vars/returns/globals, deduplicated,
  conflict-renamed, with fields (offsets, bitfields) and enumerators.
- `DwarfInfo::globals` — CU-level variables with address + type.
- `DwarfInfo::c_declarations()` — the type definitions as one C text
  block, forward declarations first, definitions in dependency
  order, safe to emit after `#include <stdint.h>` / `<stddef.h>`.

With no DWARF, `present=false` and every container is empty: callers
keep their inferred names/types unchanged (clean fallback).

Suggested wiring in type recovery / codegen (owned outside this
region, intentionally not done here): where a DWARF var is matched to
an IR var by parameter position or frame offset (the existing name
matching), also adopt the type when it fits the IR storage —
`byte_size == var.width`, or `is_pointer` for a pointer-width var —
by setting `var.ctype = dv.type` and `var.is_signed = dv.is_signed`;
adopt `return_type` when its size matches `ret_width`; rename
globals by `address`; and emit `c_declarations()` once in the file
prelude. Aggregate/array locals whose `byte_size` exceeds the scalar
slot width should keep the inferred scalar type (the declaration is
still available in `dv.declaration` for frame-object emission).
