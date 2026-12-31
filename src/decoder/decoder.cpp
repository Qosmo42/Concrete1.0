// BINORYX — instruction decoding front-end (Capstone).
// SPDX-License-Identifier: MIT

#include "binoryx/decoder/decoder.hpp"

#include <capstone/capstone.h>

#include <algorithm>

namespace binoryx {

DecodedRange::DecodedRange(Arch arch, const uint8_t* code, size_t len, uint64_t base_addr,
                           DiagnosticSink& diag) {
    csh handle = 0;
    cs_arch csarch;
    cs_mode mode;
    switch (arch) {
        case Arch::X86_64:
            csarch = CS_ARCH_X86;
            mode = CS_MODE_64;
            break;
        case Arch::AArch64:
            csarch = CS_ARCH_ARM64;
            mode = CS_MODE_ARM;
            break;
        case Arch::X86_32:
            csarch = CS_ARCH_X86;
            mode = CS_MODE_32;
            break;
        case Arch::ARM32:
            // ARM32 encodes the instruction set in bit 0 of a code address:
            // odd means Thumb. The bytes live at the even address, and
            // Capstone reports branch targets as even addresses, so decode
            // from the cleared base and let the lifter normalise entries.
            csarch = CS_ARCH_ARM;
            mode = (base_addr & 1) ? CS_MODE_THUMB : CS_MODE_ARM;
            base_addr &= ~uint64_t(1);
            break;
        default:
            diag.error("decode.arch", "no decoder for the requested architecture");
            return;
    }
    if (cs_open(csarch, mode, &handle) != CS_ERR_OK) {
        diag.error("decode.init", "capstone failed to initialise");
        return;
    }
    cs_option(handle, CS_OPT_DETAIL, CS_OPT_ON);
    cs_option(handle, CS_OPT_SYNTAX, CS_OPT_SYNTAX_INTEL);

    cs_insn* out = nullptr;
    size_t n = cs_disasm(handle, code, len, base_addr, 0, &out);
    insns_ = out;
    count_ = n;
    index_.reserve(n);
    for (size_t i = 0; i < n; ++i) index_.emplace_back(out[i].address, static_cast<int>(i));
    if (n == 0) diag.warn("decode.empty", "no instructions decoded in the requested range", base_addr);
    cs_close(&handle);
}

DecodedRange::~DecodedRange() {
    if (insns_) cs_free(insns_, count_);
}

int DecodedRange::index_of(uint64_t addr) const {
    auto it = std::lower_bound(index_.begin(), index_.end(),
                               std::make_pair(addr, -1));
    if (it != index_.end() && it->first == addr) return it->second;
    return -1;
}

bool DecodedRange::in_group(const cs_insn& insn, int group) {
    if (!insn.detail) return false;
    for (uint8_t i = 0; i < insn.detail->groups_count; ++i)
        if (insn.detail->groups[i] == group) return true;
    return false;
}

std::string instruction_text(const cs_insn& insn) {
    std::string s = insn.mnemonic ? insn.mnemonic : "";
    if (insn.op_str && insn.op_str[0]) {
        s += ' ';
        s += insn.op_str;
    }
    return s;
}

}  // namespace binoryx
