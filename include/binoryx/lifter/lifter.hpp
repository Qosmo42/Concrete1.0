// BINORYX — instruction lifting interfaces.
// SPDX-License-Identifier: MIT
#pragma once

#include <cstdint>
#include <string>

#include "binoryx/core/core.hpp"
#include "binoryx/ir/ir.hpp"

namespace binoryx {

// Lift the function occupying [entry, limit) into raw machine-shaped IR.
// `limit` is the first address after the function's code. Returns false when
// the range could not be lifted at all; partial success is reported through
// RawFunction::complete and RawFunction::note.
bool lift_x86_64(const Binary& bin, uint64_t entry, uint64_t limit, const std::string& name,
                 RawFunction& fn, DiagnosticSink& diag);
bool lift_aarch64(const Binary& bin, uint64_t entry, uint64_t limit, const std::string& name,
                  RawFunction& fn, DiagnosticSink& diag);
// ARM32 (armv7 A32 + Thumb, AAPCS). `entry` bit 0 selects Thumb, matching
// the ELF/PE convention for ARM code addresses.
bool lift_arm32(const Binary& bin, uint64_t entry, uint64_t limit, const std::string& name,
                RawFunction& fn, DiagnosticSink& diag);
// x86-32 (PE32, Windows i386): cdecl/stdcall stack arguments, fastcall/
// thiscall ecx/edx, eax / edx:eax / x87 st(0) returns, SEH reported.
bool lift_x86_32(const Binary& bin, uint64_t entry, uint64_t limit, const std::string& name,
                 RawFunction& fn, DiagnosticSink& diag);

// Fill in succs/preds from the terminators the lifter recorded.
void link_blocks(RawFunction& fn);

// Dominator / post-dominator / loop helpers shared by the analysis stages.
struct CfgInfo {
    std::vector<std::vector<uint32_t>> dom;      // dom[b] = dominator set (bit per block)
    std::vector<int32_t> idom;
    std::vector<std::vector<uint32_t>> pdom;
    std::vector<int32_t> ipdom;
    std::vector<std::vector<uint32_t>> loops;    // loop bodies (block ids)
    std::vector<uint32_t> loop_headers;          // parallel to `loops`
    std::vector<uint32_t> loop_header_of;        // block -> header, or UINT32_MAX
};
CfgInfo compute_cfg_info(const RawFunction& fn);

}  // namespace binoryx
