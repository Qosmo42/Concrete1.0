// BINORYX — function discovery for binaries that carry no function symbols.
// SPDX-License-Identifier: MIT
//
// A stripped ELF still contains all the evidence needed to find its functions:
// direct call targets, the ELF entry point, the .init_array/.fini_array
// constructor tables, and function-pointer constants in .data/.data.rel.ro.
// This pass collects those, validates each one by decoding, and stops inside a
// fixed budget so that a pathological input costs bounded time instead of an
// unbounded one.
#pragma once

#include <cstddef>
#include <cstdint>
#include <vector>

#include "binoryx/core/core.hpp"

namespace binoryx {

// Bounds for one discovery pass. A zero field means "scale with the binary":
// the default run must recover every function in a large stripped binary, so
// there is no fixed function cap by default — the wall-clock deadline and the
// instruction budget (both scaled to the executable size when zero) are the
// guards against a pathological input, and hitting any bound is reported in
// the stats instead of silently truncating the result. A non-zero field is an
// explicit ceiling and is honoured exactly.
struct DiscoveryOptions {
    size_t max_functions = 0;                 // accepted starts; 0 = no cap
    double deadline_seconds = 0.0;            // wall clock; 0 = scaled to size
    size_t max_instructions = 0;              // total decode budget; 0 = scaled
    size_t max_instructions_per_function = 100'000;
};

// Where a start address came from. The distinction is load-bearing: a decoded
// direct call proves the address is code that is executed, while a pointer
// constant is only a hint and must be corroborated by a recognisable prologue.
// Prelude is the rizin `aap` idea reimplemented: a masked prologue pattern
// found by scanning executable bytes, accepted only when a function boundary
// (padding, a preceding ret, alignment, section start) precedes it, so a
// prologue-shaped byte sequence inside another function is not a start.
// Gap is the SMDA idea reimplemented (SMDA by Plohmann & Enders,
// BSD-2-Clause; clean-room from its published design, no code copied):
// after every referenced candidate is resolved, executable bytes no accepted
// function owns are rescanned for starts, so an unreferenced function with
// no recognisable prologue (leaf code in a no-unwind binary) is still found.
// It is the weakest evidence: a gap candidate is accepted only when a
// bounded CFG walk from it decodes cleanly, terminates like a function, and
// reaches the confidence threshold (see DiscoveredFunction::confidence).
enum class StartEvidence { None = 0, Gap, Pointer, Prelude, Call, Seed };

const char* evidence_name(StartEvidence e);

struct DiscoveredFunction {
    uint64_t address = 0;
    uint64_t end = 0;                      // first byte after the last instruction
    uint32_t instructions = 0;
    StartEvidence evidence = StartEvidence::None;
    bool prologue = false;                 // begins with a recognised prologue
    // Heuristic confidence in [0,1] that this start is a real function,
    // scored from the evidence class plus corroboration (prologue, boundary
    // before the start, clean CFG termination) — the candidate-scoring idea
    // SMDA publishes, with weights chosen for this evidence model. It is a
    // ranking score, not a measured probability.
    float confidence = 0.0f;
    // A tail-jump stub: the whole body is one unconditional jump to another
    // function (or through a GOT slot). Such starts are real entry points
    // but carry no code of their own; codegen can alias them instead of
    // emitting a body (SMDA's thunk/tail-call classification, reimplemented).
    bool thunk = false;
    uint64_t thunk_target = 0;             // direct jump target, 0 if indirect
};

struct DiscoveryStats {
    size_t candidates = 0;                 // distinct candidate addresses collected
    size_t considered = 0;                 // of those, actually validated (cap/deadline cut the rest)
    size_t seeds = 0;
    size_t from_calls = 0;
    size_t from_pointers = 0;
    size_t from_preludes = 0;
    size_t from_gaps = 0;                  // accepted by the gap-filling pass
    size_t gap_candidates = 0;             // gap starts actually validated
    size_t gap_rejected = 0;               // gap starts refused (dirty walk /
                                           // no terminator / low confidence)
    size_t thunks = 0;                     // accepted starts classified thunk
    size_t noreturn_calls = 0;             // blocks ended at a noreturn call
    size_t jump_table_targets = 0;         // switch targets pulled into a walk
    size_t accepted = 0;
    size_t rejected_interior = 0;          // inside an accepted function, on a boundary
    size_t rejected_mid_insn = 0;          // inside an accepted function, mid-instruction
    size_t rejected_no_prologue = 0;       // pointer hint with nothing to corroborate it
    size_t rejected_empty = 0;             // decoded to padding only
    size_t rejected_thunk = 0;             // PLT/Iplt stub, named from relocations instead
    size_t instructions_decoded = 0;
    size_t functions_truncated = 0;        // walked only part of the way, by a bound
    bool deadline_hit = false;
    bool instruction_budget_hit = false;
    bool capped = false;
    double elapsed_ms = 0.0;
};

struct DiscoveryResult {
    std::vector<DiscoveredFunction> functions;   // ascending by address
    DiscoveryStats stats;
};

// True when `addr` begins with one of the prologue shapes a compiler emits:
// x86-64 `endbr64`, `push rbp; mov rbp,rsp`, `sub rsp,imm`; AArch64
// `stp x29,x30,[sp,#-N]!`, `sub sp,sp,#N`.
bool has_recognisable_prologue(const Binary& bin, uint64_t addr);

// Symbol-free function discovery. Never throws, always terminates, and reports
// through `stats` whether a bound (rather than the code) ended the pass.
DiscoveryResult discover_functions_without_symbols(const Binary& bin, const DiscoveryOptions& opt,
                                                   DiagnosticSink& diag);

}  // namespace binoryx
