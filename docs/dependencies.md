# Dependencies

The default build has exactly one runtime dependency: Capstone.

| Dependency | Version | Licence | Role | Mandatory |
|---|---|---|---|---|
| Capstone | 5.0.7 (vendored in `third_party/capstone/`) | BSD-3-Clause (+ UIUC/NCSA for its LLVM-derived tables) | instruction decoding | yes |
| CMake | ≥ 3.20 | BSD-3-Clause | build | build only |
| Ninja | any | Apache-2.0 | build | build only |
| C++20 compiler | Clang ≥ 16 / GCC ≥ 12 | — | build | build only |
| Zig | 0.17.x | MIT | cross-compiled fixtures; fallback compiler | build only |
| Cython | 3.x | Apache-2.0 | optional compiled Python accelerator | optional |

## Evaluated and not adopted

The brief asks for an audit before integration. The audit outcome:

| Candidate | Licence | Decision |
|---|---|---|
| LIEF | Apache-2.0 | deferred. Would replace the hand-written ELF/PE parsers and add Mach-O; not needed for the implemented scope. |
| ELFIO | MIT | evaluated, not adopted. Header-only (372 KB, ~8.4k lines) symbol/relocation/note/dynamic/versym accessors duplicate the hand-written bounded, mmap-based ELF64/ELF32-ARM loaders; it has no DWARF, `.eh_frame`, RELR decoding, or PLT semantics, and its stream load copies section data instead of mapping. The measured gaps it pointed at — PT_DYNAMIC recovery without section headers and RELR packed relocations — are implemented natively in `src/formats/elf_loader.cpp` instead. |
| LLVM (Object, BinaryFormat, DebugInfo, MC) | Apache-2.0 with LLVM exception | deferred. Large; the Capstone wrapper covers the current instruction subset. |
| libdwarf / elfutils | LGPL-2.1 / LGPL-3.0 | not adopted. The DWARF reader is hand-written instead (`src/formats/dwarf.cpp`), so no LGPL component is needed. |
| Remill | Apache-2.0 | rejected for this build. Uneven architecture coverage and an LLVM IR detour that loses decompiler-relevant structure. See docs/architecture.md. |
| Z3 | MIT | not adopted. No current consumer. |
| QEMU | GPL-2.0 | **rejected for linking.** External validation only. |
| Unicorn | GPL-2.0 | **rejected for linking.** Same reason. |
| Ghidra | Apache-2.0 | comparison target only, never linked. |

The licence rule applied throughout: nothing that would impose GPL obligations
on the delivered engine is linked into it. QEMU and Unicorn may be invoked as
separate external tools by a researcher, which keeps the licence boundary intact.

## Reproducibility

- Capstone is pinned by the vendored sources themselves:
  `third_party/capstone/` is the complete, unmodified Capstone 5.0.7 tree
  (`CS_VERSION_EXTRA 7` in its `capstone.h`), compiled by both `setup.py`
  and `CMakeLists.txt`. Nothing is downloaded at build time.
- Fixtures are compiled with a pinned Zig release; the toolchain is identified in
  every benchmark result.
- No dependency is downloaded at runtime, and the engine makes no network calls.

## SBOM

The CMake build records the Capstone it linked in `build/CMakeCache.txt`
(`BINORYX_CAPSTONE_LIBRARY`). A generated SBOM (`build/sbom.json`) is not yet
produced; [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) is the audited
component list in the meantime.
