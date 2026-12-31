// BINORYX — architecture descriptions.
// SPDX-License-Identifier: MIT

#include "binoryx/architecture/arch.hpp"

#include <atomic>
#include <cstdio>

namespace binoryx {

const char* ArchInfo::ctype(uint8_t width, bool is_signed) {
    switch (width) {
        case 1: return is_signed ? "int8_t" : "uint8_t";
        case 2: return is_signed ? "int16_t" : "uint16_t";
        case 4: return is_signed ? "int32_t" : "uint32_t";
        case 8: return is_signed ? "int64_t" : "uint64_t";
        default: return is_signed ? "int64_t" : "uint64_t";
    }
}

namespace {
const std::vector<RegInfo> kX86Regs = [] {
    std::vector<RegInfo> v = {
        {"rax", 8}, {"rcx", 8}, {"rdx", 8}, {"rbx", 8}, {"rsp", 8}, {"rbp", 8},
        {"rsi", 8}, {"rdi", 8}, {"r8", 8},  {"r9", 8},  {"r10", 8}, {"r11", 8},
        {"r12", 8}, {"r13", 8}, {"r14", 8}, {"r15", 8}, {"rip", 8}, {"rflags", 8},
    };
    // Vector registers: two cells each, so `reg_name` resolves every cell the
    // lifter can produce to something readable.
    static char names[x86::VEC_REGS][2][10];
    for (int i = 0; i < x86::VEC_REGS; ++i) {
        snprintf(names[i][0], sizeof(names[i][0]), "xmm%d_lo", i);
        snprintf(names[i][1], sizeof(names[i][1]), "xmm%d_hi", i);
        v.push_back({names[i][0], 8});
        v.push_back({names[i][1], 8});
    }
    return v;
}();

const std::vector<RegInfo> kA64Regs = [] {
    std::vector<RegInfo> v;
    static char names[64][8];
    for (int i = 0; i < 31; ++i) {
        snprintf(names[i], 8, "x%d", i);
        v.push_back({names[i], 8});
    }
    v.push_back({"sp", 8});     // 31
    v.push_back({"nzcv", 8});   // 32
    v.push_back({"xzr", 8});    // 33
    // Vector registers: two cells each, so `reg_name` resolves every cell the
    // NEON paths can produce to something readable.
    static char vnames[a64::VEC_REGS][2][10];
    for (int i = 0; i < a64::VEC_REGS; ++i) {
        snprintf(vnames[i][0], sizeof(vnames[i][0]), "v%d_lo", i);
        snprintf(vnames[i][1], sizeof(vnames[i][1]), "v%d_hi", i);
        v.push_back({vnames[i][0], 8});
        v.push_back({vnames[i][1], 8});
    }
    return v;
}();

const std::vector<RegInfo> kArm32Regs = [] {
    std::vector<RegInfo> v;
    static char names[13][8];
    for (int i = 0; i < 13; ++i) {
        snprintf(names[i], 8, "r%d", i);
        v.push_back({names[i], 4});
    }
    v.push_back({"sp", 4});    // 13
    v.push_back({"lr", 4});    // 14
    v.push_back({"pc", 4});    // 15
    v.push_back({"cpsr", 4});  // 16
    return v;
}();

// Same cell ids as x86-64 (eax is the low half of the rax cell), 32-bit names.
// The xmm cells follow, two per register, as in the x86-64 file.
const std::vector<RegInfo> kX86_32Regs = [] {
    std::vector<RegInfo> v = {
        {"eax", 4}, {"ecx", 4}, {"edx", 4}, {"ebx", 4}, {"esp", 4}, {"ebp", 4},
        {"esi", 4}, {"edi", 4}, {"r8d", 4}, {"r9d", 4}, {"r10d", 4}, {"r11d", 4},
        {"r12d", 4}, {"r13d", 4}, {"r14d", 4}, {"r15d", 4}, {"eip", 4}, {"eflags", 4},
    };
    static char names[8][2][10];
    for (int i = 0; i < 8; ++i) {
        snprintf(names[i][0], sizeof(names[i][0]), "xmm%d_lo", i);
        snprintf(names[i][1], sizeof(names[i][1]), "xmm%d_hi", i);
        v.push_back({names[i][0], 8});
        v.push_back({names[i][1], 8});
    }
    return v;
}();

std::atomic<bool> g_x86_64_windows_abi{false};
}  // namespace

void set_x86_64_windows_abi(bool windows) { g_x86_64_windows_abi.store(windows); }
bool x86_64_windows_abi() { return g_x86_64_windows_abi.load(); }

const ArchInfo& arch_info(Arch a) {
    static ArchInfo x86info = [] {
        ArchInfo i;
        i.arch = Arch::X86_64;
        i.regs = kX86Regs;
        i.int_args = {x86::RDI, x86::RSI, x86::RDX, x86::RCX, x86::R8, x86::R9};
        for (int v = 0; v < 8; ++v) i.fp_args.push_back(x86::vec_lo(v));
        i.ret = x86::RAX;
        i.sp = x86::RSP;
        i.fp = x86::RBP;
        i.flags = x86::RFLAGS;
        i.stack_arg_base = 8;
        return i;
    }();
    static ArchInfo a64info = [] {
        ArchInfo i;
        i.arch = Arch::AArch64;
        i.regs = kA64Regs;
        i.int_args = {a64::X0, a64::X1, a64::X2, a64::X3, a64::X4, a64::X5, a64::X6, a64::X7};
        for (int v = 0; v < 8; ++v) i.fp_args.push_back(a64::vec_lo(v));
        i.ret = a64::X0;
        i.sp = a64::SP;
        i.fp = a64::X29;
        i.flags = a64::NZCV;
        i.stack_arg_base = 0;
        return i;
    }();
    static ArchInfo x86wininfo = [] {
        ArchInfo i = x86info;
        // Windows x64: rcx, rdx, r8, r9 (xmm0-xmm3 share the same slots).
        i.int_args = {x86::RCX, x86::RDX, x86::R8, x86::R9};
        i.fp_args.clear();
        for (int v = 0; v < 4; ++v) i.fp_args.push_back(x86::vec_lo(v));
        return i;
    }();
    static ArchInfo arm32info = [] {
        ArchInfo i;
        i.arch = Arch::ARM32;
        i.regs = kArm32Regs;
        i.int_args = {arm32::R0, arm32::R1, arm32::R2, arm32::R3};  // AAPCS
        i.ret = arm32::R0;
        i.sp = arm32::SP;
        i.fp = arm32::R11;
        i.flags = arm32::CPSR;
        i.pointer_width = 4;
        i.stack_arg_base = 0;  // return address is in lr, not on the stack
        return i;
    }();
    static ArchInfo x86_32info = [] {
        ArchInfo i;
        i.arch = Arch::X86_32;
        i.regs = kX86_32Regs;
        // cdecl/stdcall arguments travel on the stack; fastcall/thiscall
        // pass the first one or two in ecx/edx. Listing ecx/edx here makes
        // a live-in ecx/edx a parameter (the SSA stage only counts a
        // register that is read before it is written), while stack slots
        // at/above stack_arg_base become the remaining parameters in
        // order — which is exactly the fastcall argument order.
        i.int_args = {x86::RCX, x86::RDX};
        i.ret = x86::RAX;
        i.sp = x86::RSP;
        i.fp = x86::RBP;
        i.flags = x86::RFLAGS;
        i.pointer_width = 4;
        i.stack_arg_base = 4;  // return address at offset 0
        return i;
    }();
    static ArchInfo unknown;
    switch (a) {
        case Arch::X86_64: return x86_64_windows_abi() ? x86wininfo : x86info;
        case Arch::AArch64: return a64info;
        case Arch::ARM32: return arm32info;
        case Arch::X86_32: return x86_32info;
        default: return unknown;
    }
}

}  // namespace binoryx
