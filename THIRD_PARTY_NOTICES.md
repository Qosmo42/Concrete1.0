# Third-party notices

BINORYX itself is MIT-licensed (see [LICENSE](LICENSE)); copyright
© 2026 أحمد الحراني (Ahmed Al-Harrani). This file lists every
third-party component that is **vendored in this repository** or required to
build/run it, with the licence that applies. It was audited against the tree:
`third_party/` contains exactly one component (Capstone), and no other
third-party source is copied into `src/`, `include/`, `python/`, `tests/` or
`scripts/`.

## Vendored in this repository

| Component | Version | Licence | Where | Role |
|---|---|---|---|---|
| Capstone | 5.0.7 | BSD-3-Clause (see below) | `third_party/capstone/` (complete upstream source tree, 323 files) | instruction decoding for x86, x86-64, AArch64 and ARM32/Thumb |
| Capstone's LLVM-derived tables | (part of Capstone 5.0.7) | University of Illinois/NCSA Open Source License | inside `third_party/capstone/`, text in `third_party/capstone/LICENSE_LLVM.TXT` | disassembler tables Capstone derives from LLVM |

Only the X86, AArch64 and ARM backends of the vendored Capstone are compiled
into BINORYX (see `setup.py` and `CMakeLists.txt`); the rest of the upstream
tree is shipped unmodified so the vendoring is auditable and the version is
pinned by the sources themselves (`CS_VERSION_EXTRA 7` in
`third_party/capstone/include/capstone/capstone.h`).

### Capstone notice

Capstone is Copyright (c) 2013, COSEINC and contributors, distributed under
the BSD 3-Clause licence. The full text ships in this repository at
[`third_party/capstone/LICENSE.TXT`](third_party/capstone/LICENSE.TXT), and
the LLVM-derived parts are covered by
[`third_party/capstone/LICENSE_LLVM.TXT`](third_party/capstone/LICENSE_LLVM.TXT).
Redistributions of BINORYX in source or binary form must retain those
notices, as their licences require.

## Required to build or run (not vendored)

| Component | Version | Licence | Role | Mandatory |
|---|---|---|---|---|
| C++20 compiler (GCC / Clang / MinGW-w64) | GCC ≥ 12 / Clang ≥ 16 | GPL-3.0+ (GCC) / Apache-2.0 with LLVM exception (Clang) — compiler only, its runtime exception applies to compiled output | builds the engine | yes, build only |
| CMake | ≥ 3.20 | BSD-3-Clause | native build (alternative to pip) | build only, CMake path |
| Ninja / Make | any | Apache-2.0 / GPL-3.0+ | CMake generator | build only, CMake path |
| Python | ≥ 3.10 | PSF-2.0 | runtime for the Python package and CLI entry point | yes, pip path |
| setuptools | ≥ 70.1 | MIT | pip build backend | build only, pip path |
| Cython | ≥ 3.0 | Apache-2.0 | compiles the optional Python accelerator; a pre-generated `python/binoryx/_native.cpp` ships as the offline/`--no-build-isolation` fallback | build only, pip path |
| Zig | 0.17.x | MIT | optional: cross-compiles test fixtures; fallback compiler in the toolchain wrappers | optional, tests only |

## Ideas studied, code not copied

The design of several subsystems was informed by reading other open-source
decompilers and binary-analysis tools. No code was copied from any of them,
none is linked, and none is a runtime or build dependency. The audit trail —
what was read, under which licence, and what was reimplemented independently —
is in [docs/GITHUB_IDEAS.md](docs/GITHUB_IDEAS.md). In short: pyelftools
(public domain), SMDA (BSD-2-Clause), angr (BSD-2-Clause), RetDec (MIT),
revng (MIT), Rizin / rz-ghidra / radare2 (LGPL-3.0, ideas only), Reko
(GPL-2.0, ideas only), Ghidra (Apache-2.0, comparison target only), decomp
(Unlicense), fcd (UIUC/NCSA), aletheia (no licence — ideas only).

## Deliberately not linked

- **QEMU / Unicorn** — GPL-2.0. Linking either into the engine would impose
  GPL obligations on the whole product. They remain external validation
  tools only; nothing in `src/` references them.
- **Remill / McSema, LLVM, LIEF, Z3, libdwarf** — evaluated and not adopted;
  see [docs/dependencies.md](docs/dependencies.md) for the reasoning. The
  ELF/PE/DWARF parsers and all lifters in this repository are hand-written.

The licence rule applied throughout: nothing that would impose GPL
obligations on the delivered engine is linked into it.
