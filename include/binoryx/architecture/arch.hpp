// BINORYX — architecture descriptions: register files and ABI rules.
// SPDX-License-Identifier: MIT
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "binoryx/core/core.hpp"

namespace binoryx {

struct RegInfo {
    const char* name;
    uint8_t width;  // width of the physical cell in bytes
};

struct ArchInfo {
    Arch arch = Arch::Unknown;
    std::vector<RegInfo> regs;        // indexed by cell id
    std::vector<uint16_t> int_args;   // integer argument registers, in order
    // Floating point argument registers, in order. The x86-64 ABI passes a
    // `float`/`double` in its own register file (xmm0-xmm7), independently of
    // the integer registers, so a call carries both lists: the integers first,
    // then the vector cells. Empty where the architecture has no such class.
    std::vector<uint16_t> fp_args;
    uint16_t ret = 0;
    uint16_t sp = 0;
    uint16_t fp = 0;
    uint16_t flags = 0;
    uint8_t pointer_width = 8;
    // Byte offset (relative to the function's entry stack pointer) of the first
    // incoming stack argument. x86-64 has the return address at offset 0.
    int64_t stack_arg_base = 8;

    const char* reg_name(uint16_t id) const {
        return id < regs.size() ? regs[id].name : "?";
    }
    // The C spelling of an integer type of `width` bytes.
    static const char* ctype(uint8_t width, bool is_signed);
};

const ArchInfo& arch_info(Arch a);

// x86-64 has two integer ABIs in the wild: System V (ELF) passes
// rdi,rsi,rdx,rcx,r8,r9 while Windows x64 (PE) passes rcx,rdx,r8,r9 with a
// 32-byte shadow space. The lifter and SSA stages ask arch_info(X86_64) for
// the argument registers, so the loader records which ABI the image it just
// loaded uses. This is process-global state: decompiling an ELF and a PE
// concurrently in one process is not supported (sequential loads are fine,
// each load re-selects). The stack-argument base stays 8 in both ABIs
// because the return address sits at offset 0; the Windows shadow space is
// caller-allocated scratch below that and is modelled as ordinary stack.
void set_x86_64_windows_abi(bool windows);
bool x86_64_windows_abi();

// x86-64 cell ids (stable, used by the lifter and the ABI model).
namespace x86 {
enum Cell : uint16_t {
    RAX = 0, RCX, RDX, RBX, RSP, RBP, RSI, RDI,
    R8, R9, R10, R11, R12, R13, R14, R15,
    RIP, RFLAGS, CELL_COUNT
};
// The 16 xmm registers hold 128 bits each. The IR carries 64-bit cells, so a
// vector register occupies two consecutive cells: the low half and the high
// half, in register order. Nothing else may alias them.
inline constexpr uint16_t VEC_CELL_BASE = CELL_COUNT;
inline constexpr int VEC_REGS = 16;
constexpr uint16_t vec_lo(int i) { return uint16_t(VEC_CELL_BASE + 2 * i); }
constexpr uint16_t vec_hi(int i) { return uint16_t(VEC_CELL_BASE + 2 * i + 1); }
}
namespace a64 {
enum Cell : uint16_t {
    X0 = 0, X1, X2, X3, X4, X5, X6, X7,
    X8, X9, X10, X11, X12, X13, X14, X15,
    X16, X17, X18, X19, X20, X21, X22, X23,
    X24, X25, X26, X27, X28, X29, X30,
    SP, NZCV, XZR, CELL_COUNT
};
// The 32 NEON registers (v0-v31 / q0-q31) hold 128 bits each. The IR carries
// 64-bit cells, so a vector register occupies two consecutive cells — the low
// half and the high half, in register order. Nothing else may alias them, so a
// vector write is always expressed as two 64-bit assignments.
inline constexpr uint16_t VEC_CELL_BASE = CELL_COUNT;
inline constexpr int VEC_REGS = 32;
constexpr uint16_t vec_lo(int i) { return uint16_t(VEC_CELL_BASE + 2 * i); }
constexpr uint16_t vec_hi(int i) { return uint16_t(VEC_CELL_BASE + 2 * i + 1); }
}
namespace arm32 {
// A32/Thumb register file. r13=sp, r14=lr, r15=pc. Cells are 32-bit values
// carried in the IR's 64-bit cells; every access the lifter emits is width 4
// (or narrower for byte/halfword loads), so the upper half never leaks.
enum Cell : uint16_t {
    R0 = 0, R1, R2, R3, R4, R5, R6, R7,
    R8, R9, R10, R11, R12, SP, LR, PC,
    CPSR, CELL_COUNT
};
}

}  // namespace binoryx
