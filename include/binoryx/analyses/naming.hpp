// BINORYX — readable naming.
// SPDX-License-Identifier: MIT
//
// Names are evidence. A variable is called `i` because it is incremented by one
// in a loop and tested against a bound, `sum` because it is only ever
// accumulated with `+`, `ptr` because it is dereferenced, and so on. When the
// evidence is absent the variable keeps a neutral `v1`/`v2` name rather than an
// invented one.
//
// Names are assigned deterministically: the same binary always produces the
// same output.

#pragma once

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

#include "binoryx/analysis/ssa.hpp"

namespace binoryx {

struct NamingReport {
    int induction = 0;
    int accumulators = 0;
    int pointers = 0;
    int results = 0;
    int neutral = 0;
};

NamingReport assign_readable_names(SsaFunction& fn, const Binary& bin);

// ---------------------------------------------------------------------------
// Pointer-slot relocation evidence
// ---------------------------------------------------------------------------
// A pointer table in `.data.rel.ro` (a vtable, a string table, ragged row
// pointers) holds zeroes in the file: the address each slot must contain
// lives only in the relocation table. Emitting the table as a raw byte array
// therefore produces pointers to address zero, and dereferencing one crashes
// the reconstruction. The evidence below is what the loader proved about
// each such slot, resolved to a target address (and, where the target is a
// data object, its bytes), so code generation can initialise the slot to
// point at the reconstructed object or function it named.
//
// This is the same idea RetDec (MIT) uses in its backend: a global variable
// is emitted with an initialiser that references the target object by name
// rather than by the numeric address it had in the input image. The
// implementation here is a clean reimplementation against BINORYX's own
// recovered-object model; no RetDec code is copied.
//
// The registry holds the evidence for the binary currently being processed.
// `assign_readable_names` refreshes it for every function (a fingerprint
// check makes repeat calls for the same binary cheap), and code generation
// reads a snapshot. Only slots the dynamic linker would fill with an
// address are recorded: RELATIVE / ABS64 / ABS32 / GLOB_DAT style entries
// and PE base relocations. JUMP_SLOT (PLT/GOT), IRELATIVE (the slot holds
// a resolver's return value, not an address), COPY and TLS relocations are
// deliberately excluded and remain uninitialised rather than wrong.
struct RelocSlotEvidence {
    uint64_t slot = 0;             // address of the pointer slot
    uint64_t target = 0;           // resolved target address (0 if external)
    uint8_t width = 8;             // slot width in bytes (4 or 8)
    std::string symbol;            // symbol the relocation named, if any
    bool symbol_defined = false;   // symbol is defined in this image
    bool ambiguous = false;        // several defined symbols share the name
    // Defined function symbols starting exactly at `target` (aliases), so
    // code generation can pick the name it actually emitted.
    std::vector<std::string> target_function_names;
    bool target_executable = false;
    bool target_writable = false;
    std::string target_section;    // section containing the target, if any
    // For a data target: its extent and initial bytes (zero-filled for
    // .bss), bounded so a huge section cannot exhaust memory. Empty when
    // the target is code, external, or not file-backed data.
    uint64_t target_extent = 0;
    std::vector<uint8_t> target_bytes;
};

// Record (or refresh) the relocation evidence for `bin`. Thread-safe and
// idempotent for repeated calls with the same binary.
void register_relocation_evidence(const Binary& bin);

// Snapshot of the evidence for the binary most recently registered.
std::shared_ptr<const std::vector<RelocSlotEvidence>> relocation_evidence();

}  // namespace binoryx
