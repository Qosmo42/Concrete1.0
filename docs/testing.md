# Testing

Three layers, each proving something different. None of them is a substitute for
the others, and a green run here is not a claim of general correctness.

## 1. Native unit tests — `build/binoryx_native_tests`

Checks over the loader, format detection, diagnostics, capability matrix
and the pipeline entry point (0.8.0: 317 passed, 0 failed, 1 skipped with
no arguments; 331 passed, 0 failed, 0 skipped with `tests/binaries/*.so`
passed), plus the AST test binary (`build/binoryx_ast_tests`, 102 checks,
0 failures in 0.8.0) and the copy-propagation, strings-decoder,
scalability and ELF32/PE unit binaries. Fixtures may be passed on the
command line to exercise full decompilation. The unified acceptance
harness (`tests/harness/run_harness.py`, 8 fixtures × O0/O2/O3/O2-stripped)
reports AST construction, AST structuring, C compilation and behavioural
equivalence as four separate layers.

```bash
build/binoryx_native_tests path/to/fixture.so
```

## 2. Differential suite — `tests/run_tests.py`

This is the layer that actually checks semantics. For every fixture, optimisation
level and architecture:

1. compile the known C source into a real shared object (`orig.so`);
2. decompile it with the engine (`rec.c`);
3. compile the reconstructed C for the same target (`rec.so`);
4. on x86-64, load both objects, call every exported function with 15
   deterministic input vectors, and compare the observable results;
5. on AArch64, verify the reconstructed C compiles for `aarch64-linux-android`
   (no foreign-architecture runner is available here, so execution is not
   claimed).

```bash
python3 tests/run_tests.py                 # whole corpus
python3 tests/run_tests.py --only 01_,02_  # a subset
python3 tests/run_tests.py --json out.json
```

The suite writes `benchmarks/results/latest.json` and exits non-zero on any
failure. Inputs include negatives, `INT_MIN`, `UINT_MAX`, values around powers of
two, and zero-divisor cases (the fixtures guard against division by zero so that
a crash is never mistaken for a semantic difference).

## 3. Python API tests — `tests/python/test_api.py`

Assertions covering context lifecycle, option validation, error paths, the
result object shape, JSON report validity, parallel determinism, and the
requirement that the Cython backend and the ctypes backend produce
byte-identical output.

```bash
PYTHONPATH=python python3 tests/python/test_api.py path/to/fixture.so
```

## 4. Cython module reconstruction — `tests/cython/run_cython_tests.py`

Builds `tests/cython/mod.pyx` with Cython, compiles it for x86-64 and for two
AArch64 targets (one glibc, one `aarch64-linux-android`), decompiles each, and
checks that:

1. the module decompiles and reports per-function lift completeness;
2. the reconstructed C **compiles back for the same target**;
3. imported CPython C-API calls appear under their real names;
4. the module entry point (`PyInit_*`) is recognised.

The Android target needs the preprocessed translation unit because CPython's
`pyconfig.h` is generated for the host; the ISA and ABI are the same AAPCS64, so
the code generation path being tested is identical.

## 5. Stripped-binary discovery — `tests/strip/check_discovery.py`

The suite above always compiles with symbols, so it never exercises the
symbol-free discovery pass. This layer does: it builds `tests/strip/big.c` as an
executable and as a shared object (x86-64 and aarch64), reads the ground-truth
function list out of the unstripped object with `readelf`, removes every symbol
from a copy, decompiles that copy, and compares recovered starts and end
boundaries against the symbols. `tests/strip/filters.S` is the negative test: a
call to an instruction boundary inside a function and a call one byte into one of
its instructions must both be rejected.

```bash
python3 tests/strip/check_discovery.py --filters --variants exe,so,a64
python3 tests/strip/check_discovery.py --variants "" --scale 600   # dense -O0 object
```

It is a measurement, not a gate: it needs a compiler and `readelf`, and it is not
part of `run_all.sh`.

## Running everything

```bash
scripts/run_tests/run_all.sh
```

## What the suite does not prove

- **AArch64 semantic equivalence on Android targets.** AArch64 fixtures are
  executed under qemu in the harness (`tests/run_aarch64_exec.py`); the
  Android-target modules are compile-verified, because no Android runner is
  available here.
- **Large real-world binaries beyond the measured set.** Stripped system
  binaries (`/bin/cat`, `/bin/ls`, `/usr/bin/sqlite3`) and Cython modules are
  measured in [COMPARISON.md](COMPARISON.md) and the capability report, but
  that is a handful of binaries, not a proof about arbitrary large inputs.
- **Absence of undefined behaviour in the generated C.** The generator casts
  operands so that shifts, unsigned division and unsigned comparisons have the
  intended semantics, but a full UB audit of generated output is not automated.
- **Comparison with IDA.** Not performed (no licensed IDA in this
  environment). The Ghidra comparison that *was* measured, with method and
  raw counting rules, is in [COMPARISON.md](COMPARISON.md); regenerate it
  with `scripts/benchmark/compare_ghidra.py` (general binaries) or
  `tests/compare_ghidra.py` (obfuscated Cython fixtures via REA).

## Adding a fixture

Drop a `.c` file into `tests/source_fixtures/`. Exported functions must be named
`fx_*` and take only integer arguments; the harness discovers them from the
signatures. Guard any loop that would not terminate for negative inputs — the
harness runs a 20 s timeout per binary and reports a timeout as a failure.
