# GitHub ideas survey

What related open-source projects do, what BINORYX took, what it did not,
and why. Licences below were read from the cloned trees in
`reference/` (retdec, reko, snowman, rizin, rz-ghidra) or, for projects
not cloned here, from their public licence statements. "Applied"
means the idea is in this tree and the code comment says where; no code
was copied from any copyleft project, and reimplementations are noted
as such. Measured effects are quoted only where a harness measured
them (see `docs/CAPABILITY_REPORT.md`); everything else is labelled
unmeasured.

## Cloned references

### RetDec — MIT (`reference/retdec/LICENSE`, Avast)

LLVM-IR-based decompiler (C++). Ideas worth taking:

- **Naming from use, not from a symbol table.** RetDec's backend names
  globals/variables from how they are used. Applied:
  `include/binoryx/analyses/naming.hpp` states the same idea and that
  no RetDec code is copied. Measured effect: readable-output examples
  in the capability report; no pass-rate claim.
- **ARM64 lane-insert modelling.** Applied: `lifter_aarch64.cpp`
  cross-references RetDec's INS modelling (MIT, reimplemented) for
  NEON lane inserts.
- **Signature database / FLIRT-style library identification.** Not
  applied: needs a signature corpus this repository does not have,
  and misidentification would violate the evidence-first rule.
  Unmeasured.
- **LLVM IR as the middle layer.** Not applied: BINORYX's own SSA IR
  is what the differential harness validates; swapping IRs would
  invalidate that evidence. Deliberate non-adoption.

### Reko — GPL-2.0 (`reference/reko/COPYING`)

C# decompiler, many front ends (including retro architectures),
project files carrying user annotations. Ideas only (GPL: no code):

- **Decompiler project files**: persist user renames/annotations
  beside the binary. Not applied: no interactive front end exists yet
  to produce them. Candidate when a GUI/REPL lands.
- **Byte-map / segment classification view** before decompilation.
  Partially present in spirit: discovery diagnostics report rejected
  candidates by reason. Unmeasured.
- **Wide architecture front-end matrix.** Not applied: depth on
  x86-64/AArch64/ARM32/PE is the measured priority; breadth without a
  differential harness per architecture would be unmeasured claims.

### Snowman — clone present but empty

`reference/snowman` contains only a `.git` directory (no checked-out
tree), so nothing was read from it this round and no idea is claimed
from it. Snowman (formerly in x64dbg) is a C++ decompiler using
Capstone; a fresh clone would be needed before citing it. Recorded
as a gap, not papered over.

### Rizin — LGPL-3.0 (`reference/rizin/COPYING.LESSER`)

Reverse-engineering framework. Ideas reimplemented cleanly (LGPL: no
code copied), each with a measured effect in the capability report:

- **Masked AArch64 analysis preludes** (`analysis_preludes`): prologue
  patterns with register fields masked out. Applied in
  `src/decompiler/discovery.cpp`; stripped AArch64 discovery went to
  57 functions from 63 candidates, rejections reported by reason.
- **`aap` prelude scan + `aaa`/`aar` shape**: recursive-descent
  discovery seeded from references, with a hit accepted only after
  validation. Applied in `discovery.cpp`; dynsym-only stripped
  discovery measured 86/86 and 248/248 exact starts, 0 false
  positives (rizin `aaa` itself found 317 on the same binary,
  including its own false positives — we are not claiming parity).
- **Evidence-first reporting**: state what could not be determined
  instead of guessing. Already BINORYX policy; rizin's prelude
  rejection reasons are mirrored in discovery diagnostics.
- **FLIRT signatures** (`librz/sign/`): not applied — no signature
  database in-tree and per-library licensing. Same blocker as RetDec.
- **RzIL**: not applied; BINORYX lifts to its own SSA IR directly.

### rz-ghidra — LGPL-3.0 (`reference/rz-ghidra/COPYING`)

A bridge that runs Ghidra's Java decompiler inside rizin
(`src/RizinArchitecture.cpp`, `PcodeFixupPreprocessor.cpp`). Not an
implementation that can be reused here; its value to this project is
as a comparison route. BINORYX compares against Ghidra through REA
instead (`tests/compare_ghidra.py`), which drives the same Ghidra
decompiler. Measured (Round #1, same four Cython binaries): Ghidra
discovers/decompiles far more functions (obfuscated x86-64: 592
found / 477 decompiled vs BINORYX 248 / 125 at the time); BINORYX's
measured edges were standalone-recompiling output (3/4 vs 0/4
pseudocode) and XOR/AES key+plaintext recovery (Ghidra: none). No
superiority claim beyond those measured rows.

## Not cloned, surveyed

### Ghidra — Apache-2.0 (NSA)

SLEIGH processor specs drive both disassembly and decompilation;
p-code IR; aggressive function discovery. Ideas:

- **Discovery breadth** is the measured gap (above). The rizin-style
  prelude scan closed part of it on stripped binaries; Ghidra still
  finds more on obfuscated Cython modules.
- **SLEIGH-style declarative semantics**: not applied; hand-written
  lifters per architecture are what the harness measures. A spec
  language is a research project, not a round-sized change.
- **Type propagation / signature recovery**: partially present
  (parameter/return recovery, DWARF names); Ghidra's is deeper.
  Unmeasured head-to-head beyond function counts.

### angr — BSD-2-Clause

Python binary-analysis framework; AIL IR, SAILR structuring,
symbolic execution, CLE loader. Ideas:

- **CLE's `.eh_frame` FDE walking** (`cle/backends/elf/eh_frame.py`,
  BSD-2): applied and reimplemented in `src/formats/eh_frame.cpp`
  (header cites cle and revng). Measured: stripped AArch64 discovery
  57 -> 62 functions with exact bounds.
- **SAILR structuring** (region-based, from the SAILR paper): not
  applied; BINORYX's structurizer handles the measured corpus, and
  switch-in-loop remains a named failure. Candidate if structurizer
  failures dominate a future round.
- **Symbolic execution for opaque predicates**: not applied; opaque
  predicates in the obfuscation corpus already fold through constant
  propagation (measured 3/3 at all optimisation levels), so the
  machinery is not yet justified.

### revng — MIT

LLVM-based binary translation/decompilation. Idea applied:
`ELFImporter.cpp::parseEHFrame` approach to FDE ranges, alongside
cle's, in `eh_frame.cpp` (cited in the header). Its full
lift-to-LLVM pipeline was not adopted, for the same IR-evidence
reason as RetDec.

### Boomerang — BSD (historical)

First open-source retargetable decompiler (2002). Its
front-end/IR/back-end split is the shape every project above
inherited, BINORYX included. Nothing specific taken; cited for
lineage only.

### radare2 / r2dec — LGPL-3.0

Rizin's parent framework; r2dec is a JavaScript decompiler plugin.
No idea taken beyond what rizin already supplied, and the same
LGPL no-code rule applies.

## Round #3 applications from this survey

Measured in this round, in the areas this survey covers:

- **SafeSEH handler enumeration** (PE32): the load-config handler
  table is now seeded as functions, the same "enumerate every
  reachable-only-through-a-table body" idea as TLS callbacks and
  rizin/Ghidra discovery seeding. The `fs:[0]` chain itself remains
  reported, not reconstructed.
- **ARM32 NEON widening/narrowing + A32 jump tables**: element-wise
  widening/narrowing/long ops and `add pc`/`ldr pc` switch decoding,
  closing the two named ARM32 gaps from Round #2.
- **AES verified-plaintext extension**: after the two-block proof,
  further structured blocks are appended so payloads longer than
  32 bytes report in full; the proof threshold is unchanged.

## Standing rules this survey produced

1. MIT/BSD/Apache ideas may be reimplemented with attribution in the
   code comment; GPL/LGPL projects are idea sources only, never code
   sources.
2. An idea is "taken" only when a harness measures its effect;
   otherwise it is listed here as unmeasured or not applied, with the
   reason.
3. No signature database, no spec language, no symbolic execution
   until a measured failure cluster justifies the machinery.

## Round 0.5.4 — pyelftools / SMDA / angr (cloned, measured, merged)

Three isolated work copies were merged into this tree on top of the
parallel round already present (DWARF ranges/loclists, gap filling,
temp/fresh dead-owner elimination, grouped declarations). Where the
copies duplicated tree work, the tree version was kept and only the
new layer planted; every number below was re-measured on the merged
tree. No code was copied from any of the three projects and no Python
runtime dependency was added, so plain `pip install .` (Termux) is
unaffected.

- **pyelftools** (public domain, 0.33): DWARF `DW_AT_ranges` /
  location-list recovery (hot/cold-split fixture 2 -> 3 functions)
  plus symbol versioning, PT_NOTE facts, compressed DWARF, IFUNC and
  dynamic facts — details below.
- **SMDA** (BSD-2-Clause, 6.0.0 measured head-to-head): gap filling
  plus noreturn termination, confidence scoring, jump-table recovery
  and thunk classification — details and the honest comparison below.
- **angr** (BSD-2-Clause): full backward liveness over the structured
  AST including register/stack/phi cells, dead-copy, coalescing,
  copy propagation and bare-call emission, on top of the tree's
  grouped declarations — ls 82,893 -> 44,840 lines merged.
- The old project name was deleted completely (namespace, C API,
  helper prefix, environment fallbacks, alias packages and headers);
  the only remaining occurrences of the word are Python's standard
  library module of that name in two RSS-measurement scripts, which
  cannot be renamed.

### pyelftools — public domain (eliben/pyelftools)
Surveyed at version 0.33, commit
`e80ce37499e6e19b5559c5444f5734278dcc6a53` (2026-12-15), cloned from
github.com/eliben/pyelftools. Its `LICENSE` dedicates the code to the
public domain (the bundled `construct` library has its own licence and
was not used). Nothing was copied and there is no Python runtime
dependency — Termux `pip install .` is unaffected; the coverage model
was reimplemented natively in C++ where BINORYX had a measured gap.

Gap survey (pyelftools vs this tree before the round): ELF/PT_DYNAMIC
parsing, RELR, GNU-hash symbol counting, `.eh_frame` FDE walking and
DWARF 2-5 DIE/parameter recovery already existed here, in places deeper
than pyelftools (sectionless recovery). The real gaps were GNU symbol
versioning, notes, compressed DWARF sections, `STT_GNU_IFUNC`,
visibility, and the remaining `DT_*` facts. DWARF line programs,
call-frame (`.debug_frame`) evaluation, aranges/namelut, type units and
split DWARF exist in pyelftools and still do not here: no measured
decompilation failure in the current corpus is attributable to them
(line tables would annotate output, not recover functions), so they
were not taken this round.

Applied, with measured effect (same binaries before/after):

- **Symbol versioning** (`elftools/elf/gnuversions.py` model):
  `DT_VERSYM`/`DT_VERNEED`/`DT_VERDEF` parsed from PT_DYNAMIC, so it
  works section-header-less. `Symbol` gains `version`,
  `version_library`, `version_default`; the plain name stays
  version-free. Measured: `/bin/ls` 0 -> 117 versioned symbols (13
  distinct, e.g. `printf`-family `@GLIBC_2.2.5` from `libc.so.6`),
  `/bin/bash` 236, `libc.so.6` 3155 (3136 defined versions, 530
  non-default), sectionless `ls` identical to `ls`.
- **Notes** (`elftools/elf/notes.py` model): PT_NOTE parsing of
  build-id, `NT_GNU_ABI_TAG`, and `NT_GNU_PROPERTY_TYPE_0` (x86
  IBT/SHSTK + ISA level, AArch64 BTI/PAC, stack size). Measured: all
  test binaries report build-id/ABI/properties, including the
  section-header-less copy.
- **Compressed DWARF sections** (`Section.data()` decompression model):
  `SHF_COMPRESSED` (ELFCOMPRESS_ZLIB) and legacy `.zdebug_*` are
  decompressed by a small bounded in-tree inflate (no zlib dependency,
  Adler-32 verified, output size must match the declaration exactly).
  Measured on a `-g` fixture: plain 2 functions/6 vars, zlib-compressed
  0 -> 2/6, `.zdebug_*` 0 -> 2/6. `ELFCOMPRESS_ZSTD` is rejected by
  name, exactly as pyelftools rejects it; a zstd fixture yields 0
  functions and a named trace line, never a garbage parse.
- **`STT_GNU_IFUNC` + visibility**: IFUNC symbols were `Unknown`, losing
  libc's resolvers as discovery seeds. Measured: `libc.so.6`
  function-kind symbols 2882 -> 2945 (+63, exactly readelf's IFUNC
  count).
- **Remaining dynamic facts**: `DT_RUNPATH`/`DT_RPATH`/`DT_FLAGS`/
  `DT_FLAGS_1`/`DT_BIND_NOW` recorded on `Binary`.

Not applied: a literal C++ transliteration of pyelftools (its value is
the coverage checklist, not the code), zstd decompression (a large
decoder for a case pyelftools itself rejects; revisit only if a
measured corpus binary needs it), DWARF line/callframe/aranges/split
DWARF (above), and hash-table symbol lookup by name
(`elftools/elf/hash.py`) — BINORYX already materialises the symbol
table, so lookup-by-hash would add code with no measured gain.

### SMDA — BSD-2-Clause (Plohmann & Enders, cloned + PyPI 6.0.0 measured)

Recursive-disassembly CFG recovery optimised for memory dumps;
completeness over precision by design (aggressive candidates + linear
gap scan, PLT thunks counted as functions). Licence verified in the
cloned tree (`LICENSE`, `pyproject.toml: license = "BSD-2-Clause"`,
commit `0136d79c`) and the PyPI 6.0.0 metadata. No code copied; the
layers below are clean-room C++ reimplementations in
`src/decompiler/discovery.cpp`. Measured head-to-head on the same
stripped binaries against FDE-start ground truth (details and the
ground-truth correction in the round report): with `.eh_frame` present
BINORYX recall is 1.000 at precision 0.977–0.993 in 0.03–11.5 s of
discovery, SMDA recall 0.881–1.000 at raw precision 0.144–0.842 in
14–59 s (its raw count includes PLT thunks; excluding PLT ranges its
precision is comparable, its recall still lower on gcc13/openssl).
Without unwind data (`.eh_frame` removed) SMDA's gap scan keeps recall
0.881–1.000 where BINORYX previously fell to 0.662–0.931 — that gap is
what was taken:

- **Gap filling**: unowned executable gaps rescanned after referenced
  candidates resolve; a start is accepted only on a clean, bounded,
  terminating trial CFG walk, refused when it lies inside an accepted
  extent or is a jump target from inside one (cold block), and gated
  by the confidence/substantial-body threshold below. Measured merged
  no-unwind recall/precision: sqlite3 0.772→0.962/0.928, openssl
  0.835→0.983/0.936, gcc13_driver 0.767→0.845/0.822, python3.12
  0.662→0.734/0.624. Honest comparison: SMDA itself still leads on
  no-unwind recall on sqlite3 (1.000), openssl (0.989) and gcc13
  (0.881) at far lower raw precision (0.144–0.805) and 10–100x the
  time, and did not finish python3.12 no-unwind in 600 s where this
  pass takes ~1 s; with `.eh_frame` present BINORYX leads on recall,
  precision and time on every binary measured. No general superiority
  claim follows from either direction.
- **Candidate confidence scoring**: evidence-class base plus
  prologue/boundary/clean-termination corroboration, reported per
  function and used as the gap-acceptance threshold. A ranking score,
  not a probability.
- **Noreturn-call termination**: a call to a known noreturn import
  (exit/abort/__assert_fail/…, resolved through the PLT GOT slot) ends
  its block instead of falling through into the next function. This
  alone recovered most of the no-unwind recall above before gap
  filling was counted.
- **Jump-table target recovery** in the discovery walk (x86-64
  `lea`+entry-load+indirect-jmp idiom, cmp-bounded): switch blocks are
  owned by their function instead of surfacing as gap candidates
  (target counts are reported in the discovery stats line).
- **Tail-jump thunk classification**: accepted starts whose whole body
  is one tail jump are marked `thunk` with their target, so codegen can
  alias them instead of emitting a body. Classification only:
  codegen does not consume the flag yet, so no output-size win is
  claimed for it.

Not taken, with reasons: mnemonic TF-IDF / BinWeight confidence
(needs a training corpus this repository does not have; the evidence
score above is the measured substitute), ApiScout Windows-API profiles
(no Windows corpus, PE imports already name calls), Delphi/Go/Rust
metadata label providers and .NET/DEX/CIL backends (outside the
measured ELF/PE/native scope), IDA/Binja report import (no consumer),
binary synthesis from reports (no measured need). SMDA as a runtime
dependency was rejected: it is Python + LIEF/Capstone wheels, which
would break the plain `pip install .` Termux path; it was used only
as a measurement oracle in an isolated venv.


### angr decompiler clinic — BSD-2-Clause (merged)
angr at commit `c8f753437bffea3f3cfb9b751ea21062c74971af`, BSD-2-Clause
(`LICENSE` in the cloned tree, read as text only; nothing was run or
copied). Ideas reimplemented cleanly in C++ in
`src/codegen/c_codegen.cpp`, planted on top of the tree's grouped
declarations, redundant-assignment elimination and temp/fresh
dead-owner closure, and measured merged on `/bin/ls` and `/bin/grep`:
ls 82,893 lines (0.5.3) -> 57,776 (tree layer alone) -> 44,840
merged, 3,265,200 -> 2,246,884 bytes, plain copies 16,296 -> 7,461
(same regex both sides), `gcc -fsyntax-only` clean; grep
133,413 -> 73,837 lines. The clinic layer alone in its isolated copy
measured ls 61,380 lines / 2,466,625 bytes — the merge beats either
layer alone on lines, bytes and copies, which is the measured claim,
not a general claim against angr's decompiler.

- **`s_liveness` live-in/live-out + clinic dead-assignment removal**:
  backward liveness over the structured statement tree (if/loop/switch/
  goto/label/break/continue edges), iterated to a fixpoint. Unlike a
  temp-only dead-owner pass, register/stack/phi cells participate, so
  dead copies into cells (`result = matN`, `r_rdi = matN`) and dead
  phi edge copies die too. Address-taken, frame-object, global and
  incoming-stack-object variables are always live.
- **Dephication/variable-recovery coalescing**: a materialised value
  whose only live destination is the cell it is copied into is written
  straight to that cell (single definition site only); a copy into a
  dead cell is dropped while the snapshot write stays.
- **Reaching-definition copy propagation**: a single-definition,
  single-use Temp in the same statement list, with no intervening write
  to its operands, no control hazard, and no intervening store/call
  when it loads, is substituted at its use; the definition then dies
  by liveness. A single-definition temp materialised into its own
  variable is read by that variable's name.
- **Call-statement rewriting**: a definition with a dead target whose
  rendered right-hand side contains a call is emitted as a bare call
  statement, so the call runs exactly once with no result variable.
- Not taken, with reasons in the report: VSA/indirect-jump resolution,
  calling-convention recovery, typehoon, FLIRT, SAILR structuring,
  symbolic execution, stack-canary/register-save-area removal,
  inlined memcpy/memset/strcpy recognition. Known-bits peephole was
  implemented only in its narrow proven form: a full-width mask over
  an unsigned cast of exactly the mask width
  (`(uint64_t)(uint32_t)x & 0xffffffff`) is dropped, since the cast
  already zero-extends; the general `& 0xffffffff` over a 64-bit-typed
  variable is the truncation itself and stays (2,379 occurrences
  remain in ls output, most of them load-bearing).
