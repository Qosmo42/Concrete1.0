// BINORYX — instruction decoding front-end (Capstone).
// SPDX-License-Identifier: MIT
#pragma once

#include <cstddef>
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

#include "binoryx/core/core.hpp"

struct cs_insn;

namespace binoryx {

// Owns one Capstone disassembly of a contiguous code range. The engine never
// stores cs_insn pointers past the lifetime of this object.
class DecodedRange {
public:
    DecodedRange(Arch arch, const uint8_t* code, size_t len, uint64_t base_addr,
                 DiagnosticSink& diag);
    ~DecodedRange();
    DecodedRange(const DecodedRange&) = delete;
    DecodedRange& operator=(const DecodedRange&) = delete;

    const cs_insn* insns() const { return insns_; }
    size_t count() const { return count_; }
    // Index of the instruction starting at `addr`, or -1.
    int index_of(uint64_t addr) const;
    // True when the instruction belongs to the given Capstone group.
    static bool in_group(const cs_insn& insn, int group);

private:
    cs_insn* insns_ = nullptr;
    size_t count_ = 0;
    std::vector<std::pair<uint64_t, int>> index_;
};

// Capstone group ids we care about.
enum CapstoneGroup {
    kGroupJump = 1,
    kGroupCall = 2,
    kGroupRet = 3,
    kGroupInt = 4,
    kGroupPrivilege = 5,
    kGroupBranchRelative = 6,
};

std::string instruction_text(const cs_insn& insn);

}  // namespace binoryx
