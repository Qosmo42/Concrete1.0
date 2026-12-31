// BINORYX — .eh_frame unwinder table reader.
// SPDX-License-Identifier: MIT
//
// Every function compiled with a C++ runtime (or with -fasynchronous-unwind-tables,
// which is the default on x86-64 and AArch64) has an FDE in .eh_frame that states
// its exact start address and its exact length. That is ground truth for function
// discovery on a stripped binary: no prologue heuristics, no guessing where a
// function ends.
//
// The approach follows cle's `cle/backends/elf/eh_frame.py::parse_fde_ranges`
// (BSD-2) and revng's `ELFImporter.cpp::parseEHFrame` (MIT), reimplemented here:
// only the CIE/FDE record headers and the two address fields are decoded, not the
// call-frame instruction stream.

#pragma once

#include <cstdint>
#include <vector>

#include "binoryx/core/core.hpp"

namespace binoryx {

struct UnwindRange {
    uint64_t start = 0;
    uint64_t size = 0;
    uint64_t end() const { return start + size; }
};

// Parse .eh_frame. Returns an empty vector when the section is absent or
// unreadable — never an error, because many binaries have no unwind tables.
std::vector<UnwindRange> read_eh_frame(const Binary& bin);

}  // namespace binoryx
