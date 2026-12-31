# Contributing to BINORYX

BINORYX is a binary-to-C decompiler. Contributions are welcome — lifters for
new instruction families, format parsers, analyses, structuring passes, test
fixtures, and documentation. This file is short on ceremony and long on the
one rule that defines the project:

> **Measure, don't assert.** Every capability claim in this repository is
> backed by a harness in `tests/` that anyone can re-run. A change that
> cannot show its before/after numbers is not done.

## Ground rules

These are non-negotiable, and reviewers will hold every pull request to them:

1. **Measure rather than assert.** Report before/after numbers from the
   existing harnesses (or a new one you add) on the same inputs.
2. **Never reclassify a failing case as invalid** without reproducible
   evidence that the *original binary itself* fails on that input. If you
   claim a case is invalid, include the command that shows the original
   failing.
3. **No fixture-specific special-casing and no output-text post-processing.**
   Fix the analysis, not the printout. A change that recognises a test
   fixture by name, address, or byte pattern will be rejected.
4. **Never ship a hang.** Every new pass needs a bound (budget, deadline, or
   complexity limit) and must terminate with a named diagnostic on hostile
   input. Multi-megabyte stripped binaries are part of the test set.
5. **Report remaining failures by name** — the instruction, construct, or
   fixture that still fails, not a percentage alone.
6. **No unmeasured superiority claims.** "Better than Ghidra/IDA" requires a
   measured comparison on the same binaries, with the method published
   alongside the numbers (see [docs/COMPARISON.md](docs/COMPARISON.md) for
   the format).

## Building and testing

```bash
pip install .                       # Python package + binoryx CLI
# or, native only:
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j
./build/binoryx --version
```

Run the test layers before and after your change and paste both results into
the pull request:

```bash
./build/binoryx_native_tests        # native unit tests
python -m pytest tests/python       # Python API tests
scripts/run_tests/run_all.sh        # full suite (differential + cross-compile)
```

The differential suite is the core evidence: it compiles a known program,
decompiles it, recompiles the reconstructed C, executes both, and compares
results on the same input vectors. A case only passes when every exported
function agrees on every vector.

## Code conventions

- C++20, no exceptions across the C ABI (`include/binoryx/api/binoryx_c.h` is
  the stable boundary; the Python layer talks only to it).
- The pipeline is staged (load → discover → decode → lift → CFG → SSA →
  types → structure → AST → codegen); each stage has one job and a narrow
  interface. See [docs/architecture.md](docs/architecture.md). New work
  belongs in the stage that owns the problem.
- Widths are explicit everywhere in the IR. A 32-bit write zero-extends, an
  8-bit write is a read-modify-write — model it, don't assume it.
- Unsupported instructions are **reported by name, never guessed**. A wrong
  reconstruction is worse than an honest gap.
- Every source file carries `SPDX-License-Identifier: MIT`.
- No new third-party dependency without a licence audit recorded in
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and
  [docs/dependencies.md](docs/dependencies.md). Nothing that would impose GPL
  obligations on the engine may be linked into it. Ideas from GPL/LGPL
  projects may be reimplemented cleanly; code may not be copied.
- `pip install .` must keep working with no extra steps, including in
  Termux (Android, Python 3.14, clang++ *or* g++). If you touch packaging,
  verify a clean-extract install and say how you verified it.

## Adding a test fixture

Fixtures live in `tests/source_fixtures/` (numbered C sources compiled at
several optimisation levels for x86-64 and AArch64), with specialised corpora
in `tests/cython/`, `tests/obfuscation/`, `tests/pe/`, `tests/arm32/` and
`tests/strings_bytes/`. A good fixture:

- exercises one named construct (an instruction family, a control-flow shape,
  a calling-convention corner);
- exports functions with deterministic, side-effect-free behaviour over the
  harness input vectors (no unbounded loops at extreme inputs — the harness
  checks the original against itself first and will call the case invalid);
- comes with the measured result on the current tree, pass or fail.

## Reporting bugs

Include: the binary (or a minimal reproducer that builds one), the exact
command, BINORYX version (`binoryx --version`), host OS/architecture, and
what the output should have been versus what it was. If the decompiled C
miscompiles or crashes when recompiled, the smallest function that shows it
is gold.

## Licence

By contributing you agree that your contribution is licensed under the
MIT License, the licence of this repository (see [LICENSE](LICENSE)).
BINORYX is created and maintained by أحمد الحراني (Ahmed Al-Harrani) —
GitHub [@Gisnsl](https://github.com/Gisnsl), Telegram
[t.me/maho_s9](https://t.me/maho_s9).
