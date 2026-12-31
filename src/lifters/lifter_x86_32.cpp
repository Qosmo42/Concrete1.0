// BINORYX — x86-32 (PE32, Windows i386) lifter.
// SPDX-License-Identifier: MIT
//
// Same contract as the x86-64/AArch64/ARM32 lifters: raw, width-carrying IR
// that preserves machine semantics; anything unmodelled is reported through
// RawFunction::complete, never guessed.
//
// ABI model (the part that is specific to 32-bit Windows):
//   * cdecl / stdcall: every argument travels on the stack, pushed right to
//     left or stored into the outgoing area at [esp+off]. The lifter records
//     outgoing stack writes (snapshotted, so a register reused after the
//     push cannot change the argument) and hands the contiguous slots to
//     the call. stdcall callees pop their arguments (`ret imm16`); the
//     stack analysis credits those bytes back after the call.
//   * fastcall / thiscall: ecx (and edx for fastcall) carry the first
//     arguments, the rest travel on the stack. arch_info(X86_32) lists
//     ecx/edx as the register argument cells, so a live-in ecx/edx becomes a
//     parameter in the SSA stage exactly like a stack slot does. Which
//     convention a callee uses is evidence, not a guess: the decorated name
//     (@f@N fastcall, f@N stdcall), the callee body (ecx/edx read before
//     written, `ret imm16`), or — for an import reached through the IAT —
//     whether the caller cleans the stack after the call.
//   * Return: eax, or edx:eax for a 64-bit result (combined when edx was
//     written in the function; a 32-bit caller simply ignores the high
//     half, and a 64-bit caller needs it). Float/double results return in
//     x87 st(0) in this ABI and are modelled as the double bit pattern.
//   * SEH: the fs:[0] registration chain is *reported*, not lifted. A
//     segment access marks the function incomplete with an SEH/TLS note and
//     the body around it still lifts, so the reader sees both the code and
//     the fact that its exception handler is not reconstructed.
//
// Values are 32-bit throughout (pointer width 4); the reconstructed C is
// 32-bit-pointer code. 64-bit integers travel as two 32-bit stack slots and
// are recombined by the callee's own arithmetic, exactly as in the image.

#include <capstone/capstone.h>
#include <capstone/x86.h>

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <string>
#include <utility>
#include <vector>

#include "binoryx/architecture/arch.hpp"
#include "binoryx/decoder/decoder.hpp"
#include "binoryx/lifter/lifter.hpp"

namespace binoryx {
namespace {

using Cell = uint16_t;

enum X86CC : int {
    CC_O = 0, CC_NO, CC_B, CC_AE, CC_E, CC_NE, CC_BE, CC_A,
    CC_S, CC_NS, CC_P, CC_NP, CC_L, CC_GE, CC_LE, CC_G
};

struct RegMap {
    Cell cell = 0;
    uint8_t off = 0;    // byte offset inside the 32-bit cell (ah/bh/ch/dh)
    uint8_t width = 4;
};

bool map_reg(unsigned cs_reg, RegMap& out) {
    struct Entry { unsigned id; Cell cell; uint8_t off; uint8_t width; };
    static const Entry table[] = {
        {X86_REG_EAX, x86::RAX, 0, 4}, {X86_REG_AX, x86::RAX, 0, 2},
        {X86_REG_AL, x86::RAX, 0, 1},  {X86_REG_AH, x86::RAX, 1, 1},
        {X86_REG_ECX, x86::RCX, 0, 4}, {X86_REG_CX, x86::RCX, 0, 2},
        {X86_REG_CL, x86::RCX, 0, 1},  {X86_REG_CH, x86::RCX, 1, 1},
        {X86_REG_EDX, x86::RDX, 0, 4}, {X86_REG_DX, x86::RDX, 0, 2},
        {X86_REG_DL, x86::RDX, 0, 1},  {X86_REG_DH, x86::RDX, 1, 1},
        {X86_REG_EBX, x86::RBX, 0, 4}, {X86_REG_BX, x86::RBX, 0, 2},
        {X86_REG_BL, x86::RBX, 0, 1},  {X86_REG_BH, x86::RBX, 1, 1},
        {X86_REG_ESP, x86::RSP, 0, 4}, {X86_REG_SP, x86::RSP, 0, 2},
        {X86_REG_EBP, x86::RBP, 0, 4}, {X86_REG_BP, x86::RBP, 0, 2},
        {X86_REG_ESI, x86::RSI, 0, 4}, {X86_REG_SI, x86::RSI, 0, 2},
        {X86_REG_EDI, x86::RDI, 0, 4}, {X86_REG_DI, x86::RDI, 0, 2},
        {X86_REG_EIP, x86::RIP, 0, 4},
        {X86_REG_EFLAGS, x86::RFLAGS, 0, 4},
    };
    for (const auto& e : table) {
        if (e.id == cs_reg) {
            out = RegMap{e.cell, e.off, e.width};
            return true;
        }
    }
    return false;
}

int xmm_index(unsigned cs_reg) {
    if (cs_reg >= X86_REG_XMM0 && cs_reg <= X86_REG_XMM7)
        return int(cs_reg - X86_REG_XMM0);
    return -1;
}

// Condition code named by a mnemonic suffix ("e", "ne", "ae", ...), or -1.
int cc_from_suffix(const std::string& s) {
    static const std::pair<const char*, int> k[] = {
        {"o", CC_O}, {"no", CC_NO}, {"b", CC_B}, {"c", CC_B}, {"nae", CC_B},
        {"ae", CC_AE}, {"nb", CC_AE}, {"nc", CC_AE}, {"e", CC_E}, {"z", CC_E},
        {"ne", CC_NE}, {"nz", CC_NE}, {"be", CC_BE}, {"na", CC_BE},
        {"a", CC_A}, {"nbe", CC_A}, {"s", CC_S}, {"ns", CC_NS},
        {"p", CC_P}, {"pe", CC_P}, {"np", CC_NP}, {"po", CC_NP},
        {"l", CC_L}, {"nge", CC_L}, {"ge", CC_GE}, {"nl", CC_GE},
        {"le", CC_LE}, {"ng", CC_LE}, {"g", CC_G}, {"nle", CC_G},
    };
    for (const auto& e : k)
        if (s == e.first) return e.second;
    return -1;
}

bool is_cond_jump(const std::string& mn, int& cc) {
    if (mn.size() < 2 || mn[0] != 'j') return false;
    if (mn == "jmp" || mn == "jecxz" || mn == "jcxz") return false;
    cc = cc_from_suffix(mn.substr(1));
    return cc >= 0;
}
bool is_jump_mn(const std::string& mn) {
    int cc = 0;
    return mn == "jmp" || is_cond_jump(mn, cc) || mn == "jecxz" ||
           mn == "jcxz" || mn == "loop" || mn == "loope" || mn == "loopne" ||
           mn == "loopz" || mn == "loopnz";
}
bool is_ret_mn(const std::string& mn) {
    return mn == "ret" || mn == "retf" || mn == "lret";
}

struct MemRef {
    bool ok = false;
    bool direct = false;  // loc is the storage itself (stack slot / global)
    bool segment = false; // fs:/gs: access (SEH/TLS), reported not lifted
    Location loc;
};

enum class Conv { Cdecl, Stdcall, Fastcall, Unknown };

struct CallInfo {
    Conv conv = Conv::Unknown;
    int reg_args = 0;       // ecx/edx arguments (fastcall/thiscall)
    int stack_bytes = 0;    // bytes the callee pops (stdcall/fastcall)
    bool known = false;
};

// __x86.get_pc_thunk.<reg>: `mov reg,[esp]; ret` (8b /r, SIB 0x24, c3).
// ELF32 PIC code calls it to materialise the GOT base in a register; it is
// not a call in any semantic sense (no clobbers, no arguments), so callers
// must not price it as one or emit a sub_XXXX call for it. Returns the
// destination cell (ModRM reg field order matches the x86:: cell order),
// or -1 when the target is not exactly this thunk.
int pc_thunk_cell(const Binary& bin, uint64_t target) {
    const uint8_t* p = bin.vaddr_to_ptr(target, 4);
    if (!p || p[0] != 0x8b || (p[1] & 0xc7) != 0x04 || p[2] != 0x24 ||
        p[3] != 0xc3)
        return -1;
    const int cell = (p[1] >> 3) & 7;
    return cell == x86::RSP ? -1 : cell;
}

class X86_32Lifter {
public:
    X86_32Lifter(const Binary& bin, RawFunction& fn, DiagnosticSink& diag)
        : bin_(bin), fn_(fn), diag_(diag), ai_(arch_info(Arch::X86_32)) {}

    bool run(uint64_t entry, uint64_t limit);

private:
    RawStmt& emit(RawStmt::Kind kind) {
        cur_->stmts.emplace_back();
        RawStmt& s = cur_->stmts.back();
        s.kind = kind;
        return s;
    }
    uint32_t new_temp() { return next_temp_++; }
    Location compute(Op op, std::vector<Operand> srcs, uint8_t width,
                     bool is_signed = false) {
        Location t = Location::temp_loc(new_temp(), width);
        RawStmt& s = emit(RawStmt::Kind::Compute);
        s.op = op;
        s.dst = t;
        s.srcs = std::move(srcs);
        s.width = width;
        s.is_signed = is_signed;
        return t;
    }
    Location compute_imm(Op op, uint64_t imm, uint8_t width) {
        Location t = compute(op, {}, width);
        cur_->stmts.back().imm = imm;
        return t;
    }
    Operand imm_op(uint64_t v, uint8_t w = 4) { return Operand::make_imm(v, w); }
    Operand loc_op(Location l) { return Operand::make_loc(l); }
    Operand bin_op(Op op, Operand a, Operand b, uint8_t w = 4, bool sgn = false) {
        return loc_op(compute(op, {a, b}, w, sgn));
    }
    void mark_incomplete(const std::string& why, uint64_t addr) {
        if (fn_.complete) fn_.note = why;
        fn_.complete = false;
        diag_.warn("lift.incomplete", why, addr);
    }
    uint64_t here() const { return cur_insn_addr_; }

    // Stack slots at or above the return address are incoming arguments.
    // The SSA stage only calls a slot a parameter when nothing defines it,
    // so a function that reuses its argument slot for a local would lose
    // the parameter. Writes to an incoming slot therefore go to a shadow
    // slot seeded from the parameter, and later reads follow the shadow.
    static constexpr int64_t kShadowBase = -500000;
    Location stack_loc(int64_t off, uint8_t w) const {
        if (off >= 4 && shadowed_.count(off))
            return Location::stack_loc(kShadowBase - off, w);
        return Location::stack_loc(off, w);
    }
    void assign(Location dst, Operand src);
    Operand snapshot(const Operand& o) {
        if (o.is_imm || o.loc.kind == Location::Kind::Temp) return o;
        Location t = Location::temp_loc(new_temp(), o.width ? o.width : 4);
        assign(t, o);
        return loc_op(t);
    }

    bool reg_read_cell(Cell cell, uint8_t width, uint8_t off, Operand& out);
    bool reg_write_cell(Cell cell, const Operand& src, uint8_t width, uint8_t off);
    MemRef resolve_mem(const cs_x86_op& op, uint8_t width, int64_t cur_sp);
    bool read_operand(const cs_x86_op& op, uint8_t width, Operand& out, int64_t cur_sp);
    bool write_operand(const cs_x86_op& op, const Operand& src, uint8_t width,
                       int64_t cur_sp);
    // Address expression of a memory operand, as an operand (for lea).
    bool mem_address(const cs_x86_op& op, Operand& out, int64_t cur_sp);
    const Symbol* import_at_slot(uint64_t slot) const;
    bool is_import_slot(uint64_t slot) const { return import_at_slot(slot) != nullptr; }

    // ---- flags -------------------------------------------------------------
    // EFLAGS is kept as the operands that produced it, snapshotted into
    // temps so a later register write cannot change what a condition means.
    struct FlagState {
        bool valid = false;
        enum class Kind { Cmp, Add, Sub, Logic, Explicit } kind = Kind::Explicit;
        Operand a, b, result;
        bool has_result = false;
        bool has_ordered = false;  // a/b are a comparison pair (cmp/sub)
        uint8_t width = 4;
        Operand carry;
        bool has_carry = false;
        Operand ovf;
        bool has_ovf = false;
        bool is_fcmp = false;      // ucomiss/comiss/fcomip ordered compare
        bool fcmp_double = false;
        Operand fa, fb;
    };
    FlagState flags_;
    void set_flags_cmp(Operand a, Operand b, uint8_t w);
    void set_flags_result(Operand result, uint8_t w);          // logic/test
    void set_flags_add(Operand a, Operand b, Operand result, uint8_t w);
    void set_flags_sub(Operand a, Operand b, Operand result, uint8_t w);
    Operand carry_operand();
    Operand ovf_operand();
    bool condition(int cc, Operand& out);

    // ---- calling convention evidence ---------------------------------------
    CallInfo callee_info(uint64_t target) const;
    CallInfo scan_callee(uint64_t target) const;
    void analyse_calls();

    void partition();
    void detect_frame_pointer();
    void analyse_stack();
    int64_t sp_delta(const cs_insn& ins, bool& unknown) const;
    void lift_block(RawBlock& b);
    bool lift_insn(const cs_insn& ins, int64_t& cur_sp, bool& terminates);
    bool lift_sse(const cs_insn& ins, int64_t cur_sp);
    bool lift_x87(const cs_insn& ins, int64_t cur_sp);
    void emit_return();
    bool emit_call(const cs_insn& ins, int64_t cur_sp, bool tail);
    Operand intrinsic_value(const char* name, std::vector<Operand> args) {
        Location t = Location::temp_loc(new_temp(), 8);
        RawStmt& s = emit(RawStmt::Kind::Call);
        s.width = 8;
        s.has_callee = true;
        s.callee = name;
        s.imm = uint64_t(args.size());
        s.srcs = std::move(args);
        s.dst = t;
        return loc_op(t);
    }

    const Binary& bin_;
    RawFunction& fn_;
    DiagnosticSink& diag_;
    const ArchInfo& ai_;

    std::unique_ptr<DecodedRange> range_;
    std::vector<uint32_t> insn_block_;
    std::vector<int64_t> sp_in_, sp_out_;
    std::vector<char> reachable_;
    std::map<uint64_t, CallInfo> call_info_;       // call insn addr -> evidence
    std::map<uint64_t, std::vector<uint64_t>> switch_targets_;  // jmp addr -> targets
    std::map<uint64_t, uint64_t> synth_tail_;      // synthetic block addr -> callee
    struct SynthArgs {
        std::map<int64_t, Operand> pending;
        int64_t sp = 0;
    };
    std::map<uint64_t, SynthArgs> synth_args_;     // captured at the branch
    std::set<uint64_t> jump_targets_;
    mutable std::map<uint64_t, CallInfo> callee_cache_;
    uint32_t next_temp_ = 1;
    uint64_t cur_insn_addr_ = 0;
    uint64_t limit_ = 0;
    RawBlock* cur_ = nullptr;
    int64_t cur_sp_ = kUnknownSp;
    int64_t ebp_off_ = kUnknownSp;
    bool has_frame_pointer_ = false;
    bool direction_down_ = false;  // std seen: string ops run backwards
    std::set<int64_t> shadowed_;
    // Outgoing argument slots: absolute stack offset -> snapshotted value.
    std::map<int64_t, Operand> pending_args_;
    bool arg_reg_written_[2] = {false, false};  // ecx, edx since last call
    bool reg_arg_live_[2] = {false, false};     // ecx/edx are parameters here
    std::map<int64_t, Cell> saved_slots_;       // callee-saved push slots
    bool cell_written_[18] = {};
    bool eax_edx_written_since_call_ = true;
    // edx:eax is only combined at a return when edx was written in the
    // return block itself (mov/adc of the high half) or still holds the
    // high half of the last call result; a scratch edx from earlier in
    // the function would invent a 64-bit signature for an int function.
    bool block_edx_written_ = false;
    bool edx_high_from_call_ = false;
    Operand last_call_result_;
    bool have_last_call_result_ = false;
    // Constant addresses known to be held by a register (lea/mov imm), for
    // jump-table bases hoisted above the dispatch.
    std::map<Cell, uint64_t> reg_const_;
    struct PendingTable {
        bool valid = false;
        uint64_t table = 0;
        Cell dst = 0;
        Location index;
    };
    PendingTable table_;
    // x87 register stack, as double bit-pattern operands (st(0) is back()).
    std::vector<Operand> x87_;
    bool warned_segment_ = false;
};

void X86_32Lifter::assign(Location dst, Operand src) {
    if (dst.kind == Location::Kind::Reg && dst.reg.id < 18)
        cell_written_[dst.reg.id] = true;
    if (dst.kind == Location::Kind::Reg && dst.reg.id == x86::RDX) {
        block_edx_written_ = true;
        edx_high_from_call_ = false;
    }
    if (dst.kind == Location::Kind::Stack && dst.stack_off >= 4 &&
        !shadowed_.count(dst.stack_off)) {
        // First write to an incoming argument slot: seed the shadow from
        // the parameter value, then write the shadow (see stack_loc).
        shadowed_.insert(dst.stack_off);
        RawStmt& seed = emit(RawStmt::Kind::Compute);
        seed.op = Op::Copy;
        seed.dst = Location::stack_loc(kShadowBase - dst.stack_off, 4);
        seed.srcs.push_back(loc_op(Location::stack_loc(dst.stack_off, 4)));
        seed.width = 4;
    }
    if (dst.kind == Location::Kind::Stack)
        dst = stack_loc(dst.stack_off, dst.width);
    // A partial write to a stack/global slot merges with the bytes already
    // there; writing only the narrow value would zero the rest of the slot
    // in the reconstruction where the machine keeps it.
    if ((dst.kind == Location::Kind::Stack || dst.kind == Location::Kind::Global) &&
        dst.width < 4) {
        Location wide = dst;
        wide.width = 4;
        const uint64_t mask = (1ull << (dst.width * 8)) - 1ull;
        Operand keep = bin_op(Op::And, loc_op(wide), imm_op(~mask & 0xffffffffull));
        Operand placed = bin_op(Op::And, src, imm_op(mask));
        src = bin_op(Op::Or, keep, placed);
        dst = wide;
    }
    RawStmt& s = emit(RawStmt::Kind::Compute);
    s.op = Op::Copy;
    s.dst = dst;
    s.srcs.push_back(src);
    s.width = dst.width;
}

// ---------------------------------------------------------------------------
// Registers and memory operands
// ---------------------------------------------------------------------------
bool X86_32Lifter::reg_read_cell(Cell cell, uint8_t width, uint8_t off, Operand& out) {
    if (cell == x86::RSP || (has_frame_pointer_ && cell == x86::RBP)) {
        // The value of esp/ebp is the address of a stack slot.
        const int64_t o = (cell == x86::RSP) ? cur_sp_ : ebp_off_;
        if (o == kUnknownSp) {
            mark_incomplete("stack/frame pointer used as a data value with unknown height",
                            here());
            out = imm_op(0, width);
            return false;
        }
        out = loc_op(compute_imm(Op::AddrOf, uint64_t(o), 4));
        return true;
    }
    Operand v = loc_op(Location::reg_loc(cell, 4));
    if (off) v = bin_op(Op::Shr, v, imm_op(off * 8u));
    if (width < 4) v = loc_op(compute(Op::Cast, {v}, width));
    out = v;
    return true;
}

bool X86_32Lifter::reg_write_cell(Cell cell, const Operand& src, uint8_t width,
                                  uint8_t off) {
    if (cell == x86::RSP || (has_frame_pointer_ && cell == x86::RBP))
        return true;  // frame bookkeeping; stack analysis models it
    reg_const_.erase(cell);
    if (cell == x86::RCX) arg_reg_written_[0] = true;
    if (cell == x86::RDX) arg_reg_written_[1] = true;
    if (cell == x86::RAX || cell == x86::RDX) eax_edx_written_since_call_ = true;
    if (cell == x86::RDX) {
        block_edx_written_ = true;
        edx_high_from_call_ = false;
    }
    Location loc = Location::reg_loc(cell, 4);
    if (width >= 4 && off == 0) {
        assign(loc, src);
        return true;
    }
    // Partial write (al/ah/ax/...): merge into the 32-bit cell. Unlike
    // x86-64, a 32-bit write is the full cell; only narrower writes keep
    // the remaining bytes.
    const uint64_t mask = ((1ull << (width * 8)) - 1ull) << (off * 8u);
    Operand keep = bin_op(Op::And, loc_op(loc), imm_op(~mask & 0xffffffffull));
    Operand placed = src;
    if (off) placed = bin_op(Op::Shl, placed, imm_op(off * 8u));
    placed = bin_op(Op::And, placed, imm_op(mask));
    assign(loc, bin_op(Op::Or, keep, placed));
    return true;
}

const Symbol* X86_32Lifter::import_at_slot(uint64_t slot) const {
    for (const auto& r : bin_.relocations) {
        if (r.offset != slot || !r.has_symbol || r.symbol.empty()) continue;
        for (const auto& s : bin_.symbols)
            if (!s.defined && s.name == r.symbol) return &s;
    }
    return nullptr;
}

MemRef X86_32Lifter::resolve_mem(const cs_x86_op& op, uint8_t width, int64_t cur_sp) {
    MemRef r;
    const auto& mem = op.mem;
    if (mem.segment == X86_REG_FS || mem.segment == X86_REG_GS) {
        r.ok = true;
        r.segment = true;
        return r;
    }
    const bool has_index = mem.index != X86_REG_INVALID;
    if (!has_index) {
        if (mem.base == X86_REG_ESP) {
            r.ok = true;
            r.direct = true;
            if (cur_sp == kUnknownSp) {
                mark_incomplete("esp-relative access with unknown stack height "
                                "(alloca/dynamic frame)",
                                here());
                r.loc = Location::stack_loc(-1000000 + int64_t(mem.disp), width);
            } else {
                r.loc = stack_loc(cur_sp + int64_t(mem.disp), width);
            }
            return r;
        }
        if (mem.base == X86_REG_EBP && has_frame_pointer_) {
            r.ok = true;
            r.direct = true;
            r.loc = stack_loc(ebp_off_ + int64_t(mem.disp), width);
            return r;
        }
        if (mem.base == X86_REG_INVALID) {
            r.ok = true;
            r.direct = true;
            r.loc = Location::global_loc(uint64_t(uint32_t(mem.disp)), width);
            return r;
        }
    }
    Operand addr;
    if (!mem_address(op, addr, cur_sp)) return r;
    r.ok = true;
    r.direct = false;
    r.loc = addr.loc;
    return r;
}

bool X86_32Lifter::mem_address(const cs_x86_op& op, Operand& out, int64_t cur_sp) {
    const auto& mem = op.mem;
    Operand addr = imm_op(uint64_t(uint32_t(mem.disp)));
    bool have = mem.disp != 0;
    auto add_term = [&](Operand t) {
        addr = have ? bin_op(Op::Add, addr, t) : t;
        have = true;
    };
    // Indexed stack access (`movzx eax,byte [esp+eax-0x38]`): fold the
    // displacement into the AddrOf so the frame-object plan sees the true
    // lowest escaped offset, as in the x86-64 lifter.
    if ((mem.base == X86_REG_ESP && cur_sp != kUnknownSp) ||
        (mem.base == X86_REG_EBP && has_frame_pointer_ &&
         ebp_off_ != kUnknownSp)) {
        const int64_t off =
            (mem.base == X86_REG_ESP ? cur_sp : ebp_off_) + int64_t(mem.disp);
        addr = loc_op(compute_imm(Op::AddrOf, uint64_t(off), 4));
        have = true;
    } else if (mem.base != X86_REG_INVALID) {
        RegMap bm{};
        if (!map_reg(mem.base, bm)) return false;
        Operand b;
        const int64_t saved_sp = cur_sp_;
        cur_sp_ = cur_sp;
        const bool ok = reg_read_cell(bm.cell, 4, 0, b);
        cur_sp_ = saved_sp;
        if (!ok) return false;
        add_term(b);
    }
    if (mem.index != X86_REG_INVALID) {
        RegMap im{};
        if (!map_reg(mem.index, im)) return false;
        Operand idx;
        if (!reg_read_cell(im.cell, 4, 0, idx)) return false;
        if (mem.scale > 1) idx = bin_op(Op::Mul, idx, imm_op(mem.scale));
        add_term(idx);
    }
    if (!have) addr = imm_op(0);
    // Materialise into a temp so the address is one value for Load/Store.
    if (addr.is_imm) {
        Location t = Location::temp_loc(new_temp(), 4);
        assign(t, addr);
        out = loc_op(t);
    } else {
        out = addr;
    }
    return true;
}

bool X86_32Lifter::read_operand(const cs_x86_op& op, uint8_t width, Operand& out,
                                int64_t cur_sp) {
    switch (op.type) {
        case X86_OP_REG: {
            RegMap m{};
            if (!map_reg(op.reg, m)) {
                mark_incomplete("unsupported register class (segment/x87/mmx)", here());
                out = imm_op(0, width);
                return false;
            }
            return reg_read_cell(m.cell, width, m.off, out);
        }
        case X86_OP_IMM:
            out = imm_op(uint64_t(op.imm), width);
            return true;
        case X86_OP_MEM: {
            MemRef m = resolve_mem(op, width, cur_sp);
            if (!m.ok) return false;
            if (m.segment) {
                // fs:[0] is the SEH registration chain head, fs:[0x2c] the
                // TLS array. Neither is reconstructed: report it by name
                // and read as zero so the surrounding body still lifts.
                if (!warned_segment_) {
                    warned_segment_ = true;
                    mark_incomplete("SEH/TLS segment access (fs:/gs:) is reported, "
                                    "not lifted; the exception-handler chain is not "
                                    "reconstructed",
                                    here());
                }
                out = imm_op(0, width);
                return true;
            }
            if (m.direct) {
                // An absolute global is a load from its address, not an
                // SSA variable: the later stages recover the data object
                // at that address (initial contents included) and render
                // the access through it, which is also what makes an
                // import (IAT) slot load resolve to the imported function
                // instead of the slot's initial hint/name contents. A
                // global SSA variable would lose the store back (the
                // bump/counter shape) and the initial value.
                if (m.loc.kind == Location::Kind::Global) {
                    Location addr = Location::temp_loc(new_temp(), 4);
                    assign(addr, imm_op(m.loc.addr));
                    Location t = Location::temp_loc(new_temp(), width);
                    RawStmt& s = emit(RawStmt::Kind::Load);
                    s.dst = t;
                    s.srcs.push_back(loc_op(addr));
                    s.width = width;
                    out = loc_op(t);
                    return true;
                }
                out = loc_op(m.loc);
                return true;
            }
            Location t = Location::temp_loc(new_temp(), width);
            RawStmt& s = emit(RawStmt::Kind::Load);
            s.dst = t;
            s.srcs.push_back(loc_op(m.loc));
            s.width = width;
            out = loc_op(t);
            return true;
        }
        default:
            return false;
    }
}

bool X86_32Lifter::write_operand(const cs_x86_op& op, const Operand& src,
                                 uint8_t width, int64_t cur_sp) {
    if (op.type == X86_OP_REG) {
        RegMap m{};
        if (!map_reg(op.reg, m)) {
            mark_incomplete("write to unsupported register class (segment/x87/mmx)",
                            here());
            return false;
        }
        return reg_write_cell(m.cell, src, width, m.off);
    }
    if (op.type == X86_OP_MEM) {
        MemRef m = resolve_mem(op, width, cur_sp);
        if (!m.ok) return false;
        if (m.segment) {
            if (!warned_segment_) {
                warned_segment_ = true;
                mark_incomplete("SEH/TLS segment access (fs:/gs:) is reported, "
                                "not lifted; the exception-handler chain is not "
                                "reconstructed",
                                here());
            }
            return true;  // registration store: reported above, not modelled
        }
        if (m.direct) {
            // An esp-relative store at or above the stack top is outgoing
            // argument setup (or a local in an esp frame; the call-site
            // arity logic and callee-arity truncation sort that out).
            if (op.mem.base == X86_REG_ESP && op.mem.index == X86_REG_INVALID &&
                op.mem.disp >= 0 && width == 4 && cur_sp != kUnknownSp)
                pending_args_[cur_sp + int64_t(op.mem.disp)] = snapshot(src);
            if (m.loc.kind == Location::Kind::Global) {
                // Store through the address (see the load side): an SSA
                // global variable assignment is dropped by the later
                // stages, losing the write back to the data object.
                Location addr = Location::temp_loc(new_temp(), 4);
                assign(addr, imm_op(m.loc.addr));
                RawStmt& s = emit(RawStmt::Kind::Store);
                s.store_addr = addr;
                s.srcs.push_back(src);
                s.width = width;
                return true;
            }
            assign(m.loc, src);
            return true;
        }
        RawStmt& s = emit(RawStmt::Kind::Store);
        s.store_addr = m.loc;
        s.srcs.push_back(src);
        s.width = width;
        return true;
    }
    return false;
}

// ---------------------------------------------------------------------------
// Flags
// ---------------------------------------------------------------------------
void X86_32Lifter::set_flags_cmp(Operand a, Operand b, uint8_t w) {
    flags_ = FlagState{};
    flags_.valid = true;
    flags_.kind = FlagState::Kind::Cmp;
    flags_.a = snapshot(a);
    flags_.b = snapshot(b);
    flags_.has_ordered = true;
    flags_.width = w;
}
void X86_32Lifter::set_flags_sub(Operand a, Operand b, Operand result, uint8_t w) {
    flags_ = FlagState{};
    flags_.valid = true;
    flags_.kind = FlagState::Kind::Sub;
    flags_.a = snapshot(a);
    flags_.b = snapshot(b);
    flags_.result = snapshot(result);
    flags_.has_result = true;
    flags_.has_ordered = true;
    flags_.width = w;
}
void X86_32Lifter::set_flags_add(Operand a, Operand b, Operand result, uint8_t w) {
    flags_ = FlagState{};
    flags_.valid = true;
    flags_.kind = FlagState::Kind::Add;
    flags_.a = snapshot(a);
    flags_.b = snapshot(b);
    flags_.result = snapshot(result);
    flags_.has_result = true;
    flags_.width = w;
    // Carry/overflow are derived on demand in carry_operand/ovf_operand,
    // so an add whose flags are only tested for zero emits no dead temps.
}
void X86_32Lifter::set_flags_result(Operand result, uint8_t w) {
    flags_ = FlagState{};
    flags_.valid = true;
    flags_.kind = FlagState::Kind::Logic;
    flags_.result = snapshot(result);
    flags_.a = flags_.result;
    flags_.b = imm_op(0, w);
    flags_.has_result = true;
    flags_.has_ordered = true;
    flags_.width = w;
    flags_.carry = imm_op(0, w);   // logic ops clear CF and OF
    flags_.has_carry = true;
    flags_.ovf = imm_op(0, w);
    flags_.has_ovf = true;
}

Operand X86_32Lifter::carry_operand() {
    if (flags_.has_carry) return flags_.carry;
    const uint8_t w = flags_.width;
    Operand c;
    if (flags_.kind == FlagState::Kind::Add)
        c = bin_op(Op::ULt, flags_.result, flags_.a, w);  // wrapped below a
    else if (flags_.kind == FlagState::Kind::Logic)
        c = imm_op(0, w);
    else
        c = bin_op(Op::ULt, flags_.a, flags_.b, w);  // cmp/sub borrow
    flags_.carry = c;
    flags_.has_carry = true;
    return c;
}
Operand X86_32Lifter::ovf_operand() {
    if (flags_.has_ovf) return flags_.ovf;
    const uint8_t w = flags_.width;
    Operand o;
    if (flags_.kind == FlagState::Kind::Logic) {
        o = imm_op(0, w);
    } else {
        if (!flags_.has_result) {
            flags_.result = bin_op(Op::Sub, flags_.a, flags_.b, w);
            flags_.has_result = true;
        }
        // a+b: sign(~(a^b) & (a^result)); a-b: sign((a^b) & (a^result)).
        Operand x1 = bin_op(Op::Xor, flags_.a, flags_.b, w);
        if (flags_.kind == FlagState::Kind::Add)
            x1 = loc_op(compute(Op::Not, {x1}, w));
        Operand x = bin_op(Op::And, x1,
                           bin_op(Op::Xor, flags_.a, flags_.result, w), w);
        o = bin_op(Op::Lt, x, imm_op(0, w), w, true);
    }
    flags_.ovf = o;
    flags_.has_ovf = true;
    return o;
}

bool X86_32Lifter::condition(int cc, Operand& out) {
    if (!flags_.valid) {
        mark_incomplete("branch condition depends on unmodelled flags", here());
        return false;
    }
    const uint8_t w = flags_.width;
    if (flags_.is_fcmp) {
        const char* cond = nullptr;
        switch (cc) {
            case CC_E: cond = "eq"; break;
            case CC_NE: cond = "ne"; break;
            case CC_B: case CC_L: cond = "lt"; break;
            case CC_AE: case CC_GE: cond = "ge"; break;
            case CC_BE: case CC_LE: cond = "le"; break;
            case CC_A: case CC_G: cond = "gt"; break;
            case CC_P: cond = "unord"; break;
            case CC_NP: cond = "ord"; break;
            default:
                mark_incomplete("float comparison condition not modelled", here());
                return false;
        }
        const std::string helper = std::string("binoryx_fcmp") + cond +
                                   (flags_.fcmp_double ? "_sd" : "_ss");
        out = intrinsic_value(helper.c_str(), {flags_.fa, flags_.fb});
        return true;
    }
    auto cmp = [&](Op op, bool sign) {
        return bin_op(op, flags_.a, flags_.b, w, sign);
    };
    if (!flags_.has_result &&
        (cc == CC_S || cc == CC_NS || cc == CC_P || cc == CC_NP)) {
        flags_.result = bin_op(Op::Sub, flags_.a, flags_.b, w);
        flags_.has_result = true;
    }
    Operand eq = flags_.has_result
                     ? bin_op(Op::Eq, flags_.result, imm_op(0, w), w)
                     : cmp(Op::Eq, false);
    Operand ne = flags_.has_result
                     ? bin_op(Op::Ne, flags_.result, imm_op(0, w), w)
                     : cmp(Op::Ne, false);
    Operand sign = flags_.has_result
                       ? bin_op(Op::Lt, flags_.result, imm_op(0, w), w, true)
                       : imm_op(0, w);
    // Unsigned ordered tests on a comparison pair read directly, instead
    // of through the carry bit: jae after cmp is a >= b, not !(a < b).
    if (flags_.has_ordered && !flags_.has_carry &&
        (cc == CC_B || cc == CC_AE || cc == CC_BE || cc == CC_A)) {
        const Op op = cc == CC_B    ? Op::ULt
                      : cc == CC_AE ? Op::UGe
                      : cc == CC_BE ? Op::ULe
                                    : Op::UGt;
        out = cmp(op, false);
        return true;
    }
    switch (cc) {
        case CC_E: out = eq; return true;
        case CC_NE: out = ne; return true;
        case CC_B: out = carry_operand(); return true;
        case CC_AE: out = bin_op(Op::Eq, carry_operand(), imm_op(0, w), w); return true;
        case CC_BE: out = bin_op(Op::Or, carry_operand(), eq, w); return true;
        case CC_A:
            out = bin_op(Op::And, bin_op(Op::Eq, carry_operand(), imm_op(0, w), w),
                         ne, w);
            return true;
        case CC_S: out = sign; return true;
        case CC_NS: out = bin_op(Op::Ge, flags_.result, imm_op(0, w), w, true); return true;
        case CC_O: out = ovf_operand(); return true;
        case CC_NO: out = bin_op(Op::Eq, ovf_operand(), imm_op(0, w), w); return true;
        case CC_P: case CC_NP: {
            // Parity of the low result byte, by the usual xor-fold.
            Operand x = bin_op(Op::And, flags_.result, imm_op(0xff, w), w);
            x = bin_op(Op::Xor, x, bin_op(Op::Shr, x, imm_op(4, w), w), w);
            x = bin_op(Op::Xor, x, bin_op(Op::Shr, x, imm_op(2, w), w), w);
            x = bin_op(Op::Xor, x, bin_op(Op::Shr, x, imm_op(1, w), w), w);
            Operand odd = bin_op(Op::And, x, imm_op(1, w), w);
            out = (cc == CC_P) ? bin_op(Op::Eq, odd, imm_op(0, w), w) : odd;
            return true;
        }
        case CC_L: case CC_GE: case CC_LE: case CC_G: {
            if (flags_.has_ordered) {
                const Op op = cc == CC_L    ? Op::Lt
                              : cc == CC_GE ? Op::Ge
                              : cc == CC_LE ? Op::Le
                                            : Op::Gt;
                out = cmp(op, true);
                return true;
            }
            // SF xor OF is the true sign of the arithmetic result.
            Operand lt = bin_op(Op::Xor, sign, ovf_operand(), w);
            if (cc == CC_L) out = lt;
            else if (cc == CC_GE) out = bin_op(Op::Eq, lt, imm_op(0, w), w);
            else if (cc == CC_LE) out = bin_op(Op::Or, eq, lt, w);
            else out = bin_op(Op::And, ne, bin_op(Op::Eq, lt, imm_op(0, w), w), w);
            return true;
        }
        default:
            mark_incomplete("condition code not modelled", here());
            return false;
    }
}

// ---------------------------------------------------------------------------
// Calling-convention evidence
// ---------------------------------------------------------------------------
// Decorated names carry the convention: @f@N is fastcall (N = total
// argument bytes), f@N / _f@N is stdcall, _f and f are cdecl. The callee
// body carries it too: ecx/edx read before written are register arguments,
// and `ret imm16` is the stack cleanup. Both are read here; neither is
// assumed.
static bool parse_decoration(const std::string& name, CallInfo& info) {
    if (name.empty()) return false;
    const size_t at = name.rfind('@');
    if (at == std::string::npos || at + 1 >= name.size()) return false;
    char* end = nullptr;
    const long n = std::strtol(name.c_str() + at + 1, &end, 10);
    if (!end || *end != '\0' || n < 0 || n > 4096) return false;
    if (name[0] == '@') {
        info.conv = Conv::Fastcall;
        info.reg_args = 2;
        info.stack_bytes = int(n) > 8 ? int(n) - 8 : 0;
    } else {
        info.conv = Conv::Stdcall;
        info.reg_args = 0;
        info.stack_bytes = int(n);
    }
    info.known = true;
    return true;
}

CallInfo X86_32Lifter::scan_callee(uint64_t target) const {
    CallInfo info;
    const Section* sec = bin_.section_containing(target);
    if (!sec || !sec->executable) return info;
    // Bound the scan by the next known function start, or 4 KiB.
    uint64_t limit = std::min<uint64_t>(sec->addr + sec->size, target + 4096);
    for (const auto& s : bin_.symbols)
        if (s.defined && s.kind == SymbolKind::Function && s.value > target &&
            s.value < limit)
            limit = s.value;
    const uint8_t* code = bin_.vaddr_to_ptr(target, size_t(limit - target));
    if (!code) return info;
    DiagnosticSink quiet;
    DecodedRange range(Arch::X86_32, code, size_t(limit - target), target, quiet);
    bool ecx_written = false, edx_written = false;
    bool ecx_live = false, edx_live = false;
    bool seen_ret = false;
    int ret_imm = -1;
    for (size_t i = 0; i < range.count(); ++i) {
        const cs_insn& ins = range.insns()[i];
        if (!ins.detail) break;
        const cs_x86& x = ins.detail->x86;
        const std::string mn = ins.mnemonic;
        // Register reads/writes in operand order: a read of ecx/edx before
        // any write (in this linear scan of the entry path) is a live-in
        // register argument. Capstone access bits say which is which; the
        // destination of a two-operand instruction is operand 0.
        for (int k = 0; k < x.op_count; ++k) {
            const cs_x86_op& o = x.operands[k];
            unsigned base = X86_REG_INVALID;
            if (o.type == X86_OP_REG) base = o.reg;
            else if (o.type == X86_OP_MEM) {
                if (o.mem.base == X86_REG_ECX || o.mem.index == X86_REG_ECX)
                    base = X86_REG_ECX;
                else if (o.mem.base == X86_REG_EDX || o.mem.index == X86_REG_EDX)
                    base = X86_REG_EDX;
            }
            if (base != X86_REG_ECX && base != X86_REG_EDX) continue;
            // Operand 0 is write-only for moves; for read-modify-write
            // instructions it is read first, so it can be a live-in.
            const bool write_only = mn == "mov" || mn == "movzx" ||
                                    mn == "movsx" || mn == "lea" ||
                                    mn == "pop" || mn.rfind("set", 0) == 0;
            const bool is_write = o.type == X86_OP_REG && k == 0 && write_only;
            if (base == X86_REG_ECX) {
                if (is_write) ecx_written = true;
                else if (!ecx_written) ecx_live = true;
            } else {
                if (is_write) edx_written = true;
                else if (!edx_written) edx_live = true;
            }
        }
        if (is_ret_mn(mn)) {
            seen_ret = true;
            if (x.op_count >= 1 && x.operands[0].type == X86_OP_IMM)
                ret_imm = int(x.operands[0].imm);
            else if (ret_imm < 0)
                ret_imm = 0;
            break;  // first return on the entry path prices the cleanup
        }
        if (mn == "jmp") break;
        if (mn == "call") ecx_written = edx_written = true;  // caller-saved
    }
    if (ecx_live) info.reg_args = edx_live ? 2 : 1;
    if (seen_ret && ret_imm > 0) {
        info.stack_bytes = ret_imm;
        info.conv = info.reg_args ? Conv::Fastcall : Conv::Stdcall;
        info.known = true;
    } else if (info.reg_args) {
        // Register arguments with a plain ret: thiscall/fastcall whose
        // stack part (if any) the caller cleans in this image's shape.
        info.conv = Conv::Fastcall;
        info.known = true;
    }
    return info;
}

CallInfo X86_32Lifter::callee_info(uint64_t target) const {
    auto cached = callee_cache_.find(target);
    if (cached != callee_cache_.end()) return cached->second;
    CallInfo info;
    for (const auto& s : bin_.symbols) {
        if (s.defined && s.kind == SymbolKind::Function && s.value == target) {
            if (parse_decoration(s.name, info)) {
                // Decoration gives the total; the body gives the exact
                // register/stack split for fastcall.
                CallInfo body = scan_callee(target);
                if (body.reg_args) info.reg_args = body.reg_args;
                if (info.conv == Conv::Fastcall && info.reg_args == 1)
                    info.stack_bytes += 4;  // total bytes minus one register arg
                callee_cache_[target] = info;
                return info;
            }
            break;
        }
    }
    info = scan_callee(target);
    callee_cache_[target] = info;
    return info;
}

// Price every call in this function once, before stack analysis: the
// cleanup bytes decide where esp sits after the call. For a call whose
// convention is not otherwise known (an import through the IAT, an
// indirect call), the caller's own behaviour is the evidence: an
// `add esp,N` immediately after the call is cdecl cleanup; argument
// pushes immediately before it with no cleanup mean the callee popped
// them (stdcall).
void X86_32Lifter::analyse_calls() {
    const size_t n = range_->count();
    for (size_t i = 0; i < n; ++i) {
        const cs_insn& ins = range_->insns()[i];
        const std::string mn = ins.mnemonic;
        if (mn != "call" || !ins.detail) continue;
        const cs_x86& x = ins.detail->x86;
        CallInfo info;
        if (x.op_count >= 1 && x.operands[0].type == X86_OP_IMM) {
            const uint64_t t = uint64_t(uint32_t(x.operands[0].imm));
            // PC materialisation (call-next/pop, get_pc_thunk) is not a
            // call: never price stack cleanup for it, or esp after the
            // matching pop is wrong by the pushed-argument guess.
            if (t == ins.address + ins.size || pc_thunk_cell(bin_, t) >= 0) {
                call_info_[ins.address] = info;
                continue;
            }
            info = callee_info(t);
        } else if (x.op_count >= 1 && x.operands[0].type == X86_OP_MEM &&
                   x.operands[0].mem.base == X86_REG_INVALID &&
                   x.operands[0].mem.index == X86_REG_INVALID) {
            if (const Symbol* imp =
                    import_at_slot(uint64_t(uint32_t(x.operands[0].mem.disp))))
                parse_decoration(imp->name, info);
        }
        if (!info.known) {
            bool caller_cleans = false;
            if (i + 1 < n) {
                const cs_insn& nx = range_->insns()[i + 1];
                const std::string nmn = nx.mnemonic;
                if (nmn == "add" && nx.detail && nx.detail->x86.op_count == 2 &&
                    nx.detail->x86.operands[0].type == X86_OP_REG &&
                    nx.detail->x86.operands[0].reg == X86_REG_ESP &&
                    nx.detail->x86.operands[1].type == X86_OP_IMM)
                    caller_cleans = true;
            }
            if (!caller_cleans) {
                int push_bytes = 0;
                for (size_t k = i; k-- > 0;) {
                    const cs_insn& p = range_->insns()[k];
                    const std::string pmn = p.mnemonic;
                    if (pmn != "push") break;
                    push_bytes += 4;
                }
                if (push_bytes > 0) {
                    info.conv = Conv::Stdcall;
                    info.stack_bytes = push_bytes;
                    info.known = true;
                }
            }
        }
        call_info_[ins.address] = info;
    }
}

// ---------------------------------------------------------------------------
// Partitioning and stack analysis
// ---------------------------------------------------------------------------
void X86_32Lifter::partition() {
    const size_t n = range_->count();
    std::set<uint64_t> leaders;
    leaders.insert(fn_.entry);
    // Pre-scan for jump tables: `mov reg,[table+idx*4]` ... `jmp reg`.
    // The table entries are block leaders and the jmp's successors, which
    // is what keeps the case bodies (and only they) reachable.
    {
        std::map<Cell, uint64_t> consts;
        PendingTable pending;
        for (size_t i = 0; i < n; ++i) {
            const cs_insn& ins = range_->insns()[i];
            if (!ins.detail) continue;
            const cs_x86& x = ins.detail->x86;
            const std::string mn = ins.mnemonic;
            auto reg_cell = [&](unsigned r, Cell& c) {
                RegMap m{};
                if (!map_reg(r, m)) return false;
                c = m.cell;
                return true;
            };
            if (mn == "mov" && x.op_count == 2 &&
                x.operands[0].type == X86_OP_REG &&
                x.operands[1].type == X86_OP_IMM) {
                Cell c = 0;
                if (reg_cell(x.operands[0].reg, c))
                    consts[c] = uint64_t(uint32_t(x.operands[1].imm));
            } else if (mn == "lea" && x.op_count == 2 &&
                       x.operands[0].type == X86_OP_REG &&
                       x.operands[1].type == X86_OP_MEM &&
                       x.operands[1].mem.index == X86_REG_INVALID &&
                       x.operands[1].mem.base == X86_REG_INVALID) {
                Cell c = 0;
                if (reg_cell(x.operands[0].reg, c))
                    consts[c] = uint64_t(uint32_t(x.operands[1].mem.disp));
            } else if (mn == "mov" && x.op_count == 2 &&
                       x.operands[0].type == X86_OP_REG &&
                       x.operands[1].type == X86_OP_MEM &&
                       x.operands[1].mem.index != X86_REG_INVALID &&
                       x.operands[1].mem.scale == 4) {
                const auto& mem = x.operands[1].mem;
                uint64_t table = 0;
                bool known = false;
                if (mem.base == X86_REG_INVALID) {
                    table = uint64_t(uint32_t(mem.disp));
                    known = true;
                } else {
                    Cell bc = 0;
                    auto it = reg_cell(mem.base, bc) ? consts.find(bc) : consts.end();
                    if (it != consts.end()) {
                        table = it->second + uint64_t(int64_t(mem.disp));
                        known = true;
                    }
                }
                Cell dc = 0;
                if (known && reg_cell(x.operands[0].reg, dc)) {
                    pending.valid = true;
                    pending.table = table;
                    pending.dst = dc;
                }
            } else if (mn == "jmp" && x.op_count >= 1 &&
                       x.operands[0].type == X86_OP_REG && pending.valid) {
                Cell jc = 0;
                if (reg_cell(x.operands[0].reg, jc) && jc == pending.dst) {
                    std::vector<uint64_t> targets;
                    for (int k = 0; k < 512; ++k) {
                        const uint64_t slot = pending.table + uint64_t(k) * 4;
                        if (!bin_.readable(slot, 4)) break;
                        const uint64_t t = bin_.read_u32(slot);
                        if (t < fn_.entry || t >= limit_) break;
                        const Section* s = bin_.section_containing(t);
                        if (!s || !s->executable) break;
                        targets.push_back(t);
                        leaders.insert(t);
                        jump_targets_.insert(t);
                    }
                    if (targets.size() >= 2)
                        switch_targets_[ins.address] = targets;
                    pending.valid = false;
                }
            }
            if (mn == "jmp" && x.op_count >= 1 &&
                x.operands[0].type == X86_OP_MEM &&
                x.operands[0].mem.base == X86_REG_INVALID &&
                x.operands[0].mem.index != X86_REG_INVALID &&
                x.operands[0].mem.scale == 4) {
                // jmp dword ptr [idx*4 + table]: entries are leaders.
                const uint64_t table =
                    uint64_t(uint32_t(x.operands[0].mem.disp));
                std::vector<uint64_t> targets;
                for (int k = 0; k < 512; ++k) {
                    const uint64_t slot = table + uint64_t(k) * 4;
                    if (!bin_.readable(slot, 4)) break;
                    const uint64_t t = bin_.read_u32(slot);
                    if (t < fn_.entry || t >= limit_) break;
                    const Section* sec = bin_.section_containing(t);
                    if (!sec || !sec->executable) break;
                    targets.push_back(t);
                    leaders.insert(t);
                    jump_targets_.insert(t);
                }
                if (targets.size() >= 2)
                    switch_targets_[ins.address] = targets;
            }
            if (is_jump_mn(mn) || is_ret_mn(mn)) {
                if (x.op_count >= 1 && x.operands[0].type == X86_OP_IMM) {
                    const uint64_t t = uint64_t(uint32_t(x.operands[0].imm));
                    leaders.insert(t);
                    jump_targets_.insert(t);
                    int cc = 0;
                    if (is_cond_jump(mn, cc) && (t < fn_.entry || t >= limit_)) {
                        // Conditional branch out of the function to another
                        // function entry: a conditional tail call. Give it a
                        // synthetic block that calls and returns.
                        const Section* s = bin_.section_containing(t);
                        if (s && s->executable) synth_tail_[t] = t;
                    }
                }
                leaders.insert(ins.address + ins.size);
            }
        }
    }

    insn_block_.assign(n, UINT32_MAX);
    uint32_t block_id = 0;
    size_t i = 0;
    while (i < n) {
        RawBlock b;
        b.id = block_id;
        b.start = range_->insns()[i].address;
        size_t j = i;
        while (j < n) {
            const cs_insn& ins = range_->insns()[j];
            if (j > i && leaders.count(ins.address)) break;
            insn_block_[j] = block_id;
            b.last_insn_addr = ins.address;
            b.end = ins.address + ins.size;
            const std::string mn = ins.mnemonic;
            const bool ends = is_jump_mn(mn) || is_ret_mn(mn) || mn == "ud2" ||
                              mn == "hlt";
            ++j;
            if (ends) break;
        }
        fn_.blocks.push_back(b);
        ++block_id;
        i = j;
    }
    fn_.end = fn_.blocks.empty() ? fn_.entry : fn_.blocks.back().end;
    for (const auto& [addr, callee] : synth_tail_) {
        RawBlock b;
        b.id = block_id++;
        b.start = addr;
        b.end = addr;
        b.last_insn_addr = addr;
        fn_.blocks.push_back(b);
        (void)callee;
    }

    // Reachability from the entry block, so alignment padding and literal
    // data inside the symbol size are not lifted as code.
    reachable_.assign(fn_.blocks.size(), 0);
    if (fn_.blocks.empty()) return;
    std::map<uint64_t, uint32_t> start_to_block;
    for (size_t k = 0; k < fn_.blocks.size(); ++k)
        start_to_block[fn_.blocks[k].start] = uint32_t(k);
    std::vector<uint32_t> work{0};
    reachable_[0] = 1;
    while (!work.empty()) {
        const uint32_t bi = work.back();
        work.pop_back();
        int last = -1;
        for (size_t k = 0; k < insn_block_.size(); ++k)
            if (insn_block_[k] == bi) last = int(k);
        std::vector<uint64_t> succ;
        if (last >= 0) {
            const cs_insn& ins = range_->insns()[size_t(last)];
            const std::string mn = ins.mnemonic;
            int cc = 0;
            const bool cond = is_cond_jump(mn, cc) || mn == "jecxz" ||
                              mn == "jcxz" || mn.rfind("loop", 0) == 0;
            if (ins.detail && ins.detail->x86.op_count >= 1 &&
                ins.detail->x86.operands[0].type == X86_OP_IMM &&
                is_jump_mn(mn))
                succ.push_back(uint64_t(uint32_t(ins.detail->x86.operands[0].imm)));
            auto sw = switch_targets_.find(ins.address);
            if (sw != switch_targets_.end())
                succ.insert(succ.end(), sw->second.begin(), sw->second.end());
            const bool unconditional_exit =
                is_ret_mn(mn) || mn == "ud2" || mn == "hlt" ||
                (mn == "jmp" && !cond);
            if (!unconditional_exit) succ.push_back(ins.address + ins.size);
            // An indirect jump with no table we could read may land
            // anywhere in the function; stay conservative.
            if (mn == "jmp" && ins.detail && ins.detail->x86.op_count >= 1 &&
                ins.detail->x86.operands[0].type != X86_OP_IMM &&
                sw == switch_targets_.end()) {
                for (const auto& b : fn_.blocks) succ.push_back(b.start);
            }
        }
        for (uint64_t sa : succ) {
            auto it = start_to_block.find(sa);
            if (it != start_to_block.end() && !reachable_[it->second]) {
                reachable_[it->second] = 1;
                work.push_back(it->second);
            }
        }
    }
}

void X86_32Lifter::detect_frame_pointer() {
    has_frame_pointer_ = false;
    ebp_off_ = kUnknownSp;
    int64_t sp = 0;
    const size_t n = std::min<size_t>(range_->count(), 16);
    for (size_t i = 0; i < n; ++i) {
        const cs_insn& ins = range_->insns()[i];
        if (!ins.detail) break;
        const cs_x86& x = ins.detail->x86;
        const std::string mn = ins.mnemonic;
        if (mn == "mov" && x.op_count == 2 &&
            x.operands[0].type == X86_OP_REG && x.operands[0].reg == X86_REG_EBP &&
            x.operands[1].type == X86_OP_REG && x.operands[1].reg == X86_REG_ESP) {
            has_frame_pointer_ = true;
            ebp_off_ = sp;
            fn_.uses_frame_pointer = true;
            fn_.frame_base_off = sp;
            return;
        }
        if (mn == "enter") {
            has_frame_pointer_ = true;
            ebp_off_ = sp - 4;
            fn_.uses_frame_pointer = true;
            fn_.frame_base_off = ebp_off_;
            return;
        }
        bool unknown = false;
        const int64_t d = sp_delta(ins, unknown);
        if (unknown) break;
        sp += d;
        if (is_jump_mn(mn) || mn == "call") break;
    }
}

int64_t X86_32Lifter::sp_delta(const cs_insn& ins, bool& unknown) const {
    unknown = false;
    if (!ins.detail) return 0;
    const cs_x86& x = ins.detail->x86;
    std::string mn = ins.mnemonic;
    if (mn.rfind("lock ", 0) == 0) mn = mn.substr(5);
    auto reg_is = [&](int i, unsigned r) {
        return i < x.op_count && x.operands[i].type == X86_OP_REG &&
               x.operands[i].reg == r;
    };
    if (mn == "push") return -int64_t(x.operands[0].size ? x.operands[0].size : 4);
    if (mn == "pop") return int64_t(x.operands[0].size ? x.operands[0].size : 4);
    if (mn == "pushal" || mn == "pushfd") return mn == "pushal" ? -32 : -4;
    if (mn == "popal" || mn == "popfd") return mn == "popal" ? 32 : 4;
    if ((mn == "sub" || mn == "add") && reg_is(0, X86_REG_ESP)) {
        if (x.op_count == 2 && x.operands[1].type == X86_OP_IMM)
            return mn == "sub" ? -int64_t(x.operands[1].imm)
                               : int64_t(x.operands[1].imm);
        unknown = true;  // alloca / dynamic frame
        return 0;
    }
    if (mn == "and" && reg_is(0, X86_REG_ESP)) {
        unknown = true;  // alignment: priced in analyse_stack/lift_insn
        return 0;
    }
    if (mn == "mov" && reg_is(0, X86_REG_ESP)) {
        unknown = true;  // mov esp,ebp priced from the frame pointer
        return 0;
    }
    if (mn == "lea" && reg_is(0, X86_REG_ESP)) {
        unknown = true;  // lea esp,[ebp-N] epilogue, priced in analyse_stack
        return 0;
    }
    if (mn == "leave" || mn == "enter") {
        unknown = true;
        return 0;
    }
    if (mn == "call") {
        auto it = call_info_.find(ins.address);
        if (it != call_info_.end()) return it->second.stack_bytes;
        return 0;
    }
    return 0;
}

void X86_32Lifter::analyse_stack() {
    const size_t nb = fn_.blocks.size();
    sp_in_.assign(nb, kUnknownSp);
    sp_out_.assign(nb, kUnknownSp);
    if (nb == 0) return;
    sp_in_[0] = 0;
    std::map<uint64_t, uint32_t> start_to_block;
    for (size_t i = 0; i < nb; ++i) start_to_block[fn_.blocks[i].start] = uint32_t(i);

    bool changed = true;
    int guard = 0;
    while (changed && guard++ < 128) {
        changed = false;
        for (size_t bi = 0; bi < nb; ++bi) {
            if (sp_in_[bi] == kUnknownSp) continue;
            int64_t sp = sp_in_[bi];
            bool unknown = false;
            int last = -1;
            for (size_t k = 0; k < insn_block_.size(); ++k) {
                if (insn_block_[k] != bi) continue;
                last = int(k);
                const cs_insn& ins = range_->insns()[k];
                const std::string mn = ins.mnemonic;
                bool u = false;
                const int64_t d = sp_delta(ins, u);
                if (u) {
                    const cs_x86& x = ins.detail->x86;
                    if (mn == "leave" && has_frame_pointer_) {
                        sp = ebp_off_ + 4;
                    } else if (mn == "enter" && x.op_count >= 1 &&
                               x.operands[0].type == X86_OP_IMM) {
                        sp = sp - 4 - int64_t(x.operands[0].imm);
                    } else if (mn == "mov" && has_frame_pointer_ &&
                               x.op_count == 2 &&
                               x.operands[1].type == X86_OP_REG &&
                               x.operands[1].reg == X86_REG_EBP) {
                        sp = ebp_off_;
                    } else if (mn == "lea" && x.op_count == 2 &&
                               x.operands[1].type == X86_OP_MEM &&
                               x.operands[1].mem.index == X86_REG_INVALID &&
                               x.operands[1].mem.base == X86_REG_EBP &&
                               has_frame_pointer_) {
                        sp = ebp_off_ + int64_t(x.operands[1].mem.disp);
                    } else if (mn == "lea" && x.op_count == 2 &&
                               x.operands[1].type == X86_OP_MEM &&
                               x.operands[1].mem.index == X86_REG_INVALID &&
                               x.operands[1].mem.base == X86_REG_ESP) {
                        sp += int64_t(x.operands[1].mem.disp);
                    } else if (mn == "and" && x.op_count == 2 &&
                               x.operands[1].type == X86_OP_IMM) {
                        // `and esp,-16` aligns the stack. Windows keeps esp
                        // 16-byte aligned before a call, so at entry esp is
                        // 12 mod 16 and the aligned height is exact.
                        const int64_t align =
                            -int64_t(int32_t(uint32_t(x.operands[1].imm)));
                        if (align > 0 && (align & (align - 1)) == 0) {
                            const int64_t r = ((sp + 12) % align + align) % align;
                            sp -= r;
                        } else {
                            unknown = true;
                        }
                    } else {
                        unknown = true;
                    }
                } else {
                    sp += d;
                }
                if (sp < fn_.frame_size) fn_.frame_size = sp;
            }
            if (unknown) continue;
            if (sp_out_[bi] != sp) {
                sp_out_[bi] = sp;
                changed = true;
            }
            if (last < 0) continue;
            const cs_insn& ins = range_->insns()[size_t(last)];
            const std::string mn = ins.mnemonic;
            int cc = 0;
            const bool cond = is_cond_jump(mn, cc) || mn == "jecxz" ||
                              mn == "jcxz" || mn.rfind("loop", 0) == 0;
            std::vector<uint64_t> succ;
            if (is_jump_mn(mn) && ins.detail && ins.detail->x86.op_count >= 1 &&
                ins.detail->x86.operands[0].type == X86_OP_IMM)
                succ.push_back(uint64_t(uint32_t(ins.detail->x86.operands[0].imm)));
            auto sw = switch_targets_.find(ins.address);
            if (sw != switch_targets_.end())
                succ.insert(succ.end(), sw->second.begin(), sw->second.end());
            const bool unconditional_exit =
                is_ret_mn(mn) || mn == "ud2" || mn == "hlt" || mn == "jmp";
            if (!unconditional_exit || cond)
                succ.push_back(ins.address + ins.size);
            for (uint64_t sa : succ) {
                auto it = start_to_block.find(sa);
                if (it != start_to_block.end() && sp_in_[it->second] == kUnknownSp) {
                    sp_in_[it->second] = sp;
                    changed = true;
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Calls and returns
// ---------------------------------------------------------------------------
void X86_32Lifter::emit_return() {
    cur_->term = TermKind::Return;
    // Build the returned value first: the Ret statement must come after
    // the temporaries it reads in the block, or the later stages emit
    // the return before them.
    Operand value;
    uint8_t width = 4;
    if (!x87_.empty() &&
        (have_last_call_result_ ? !eax_edx_written_since_call_ || x87_.size() > 1
                                : true)) {
        // st(0) holds a float/double result in this ABI; return its bit
        // pattern as a 64-bit value.
        value = x87_.back();
        width = 8;
    } else if (block_edx_written_ || edx_high_from_call_) {
        // edx:eax — a 64-bit result when the caller wants one, and the low
        // half is eax either way.
        Operand hi = bin_op(Op::Shl,
                            loc_op(compute(Op::Cast,
                                           {loc_op(Location::reg_loc(x86::RDX, 4))},
                                           8)),
                            imm_op(32, 8), 8);
        Operand lo = loc_op(compute(
            Op::Cast, {loc_op(Location::reg_loc(x86::RAX, 4))}, 8));
        value = bin_op(Op::Or, hi, lo, 8);
        width = 8;
    } else {
        value = loc_op(Location::reg_loc(x86::RAX, 4));
    }
    RawStmt& s = emit(RawStmt::Kind::Ret);
    s.width = width;
    s.srcs.push_back(value);
}

bool X86_32Lifter::emit_call(const cs_insn& ins, int64_t cur_sp, bool tail) {
    const cs_x86& x = ins.detail->x86;
    const cs_x86_op& target_op = x.operands[0];
    CallInfo info;
    auto known = call_info_.find(ins.address);
    if (known != call_info_.end()) info = known->second;

    bool indirect = target_op.type != X86_OP_IMM;
    uint64_t target_addr = 0;
    Operand target;
    if (!indirect) {
        target_addr = uint64_t(uint32_t(target_op.imm));
        if (!info.known) info = callee_info(target_addr);
    } else {
        if (!read_operand(target_op, 4, target, cur_sp)) return false;
        if (!info.known && target_op.type == X86_OP_MEM &&
            target_op.mem.base == X86_REG_INVALID &&
            target_op.mem.index == X86_REG_INVALID) {
            if (const Symbol* imp =
                    import_at_slot(uint64_t(uint32_t(target_op.mem.disp))))
                parse_decoration(imp->name, info);
        }
    }

    // Stack arguments: the contiguous outgoing slots at [esp+0..]. A slot
    // written for an earlier call and not overwritten still holds its
    // value (the mov-[esp] reuse pattern), so pending entries persist
    // until the stack pointer moves past them.
    std::vector<Operand> stack_args;
    if (cur_sp != kUnknownSp) {
        for (int i = 0; i < 64; ++i) {
            auto it = pending_args_.find(cur_sp + i * 4);
            if (it == pending_args_.end()) break;
            stack_args.push_back(it->second);
        }
    }
    // Register arguments only on evidence: a known fastcall/thiscall
    // callee, or an unknown indirect callee with ecx set up and no stack
    // arguments (a fastcall function pointer). A cdecl callee must never
    // receive ecx/edx prepended — that would shift every stack argument.
    int reg_args = 0;
    if (info.conv == Conv::Fastcall) {
        reg_args = info.reg_args ? info.reg_args : 2;
    } else if (!info.known && indirect && stack_args.empty() &&
               arg_reg_written_[0]) {
        reg_args = arg_reg_written_[1] ? 2 : 1;
    }
    if (info.known && info.stack_bytes > 0 &&
        int(stack_args.size()) * 4 > info.stack_bytes)
        stack_args.resize(size_t(info.stack_bytes) / 4);

    std::vector<Operand> args;
    if (reg_args >= 1) args.push_back(loc_op(Location::reg_loc(x86::RCX, 4)));
    if (reg_args >= 2) args.push_back(loc_op(Location::reg_loc(x86::RDX, 4)));
    args.insert(args.end(), stack_args.begin(), stack_args.end());

    Location dst = Location::temp_loc(new_temp(), 8);
    RawStmt& s = emit(RawStmt::Kind::Call);
    s.width = 8;
    s.is_indirect_call = indirect;
    s.has_callee = !indirect;
    s.callee_addr = target_addr;
    if (indirect) {
        // The call target must be a location for the SSA stage; park an
        // immediate/computed target in a temp first.
        if (target.is_imm) {
            Location t = Location::temp_loc(new_temp(), 4);
            // Insert the park before the call statement just emitted.
            RawStmt call_stmt = cur_->stmts.back();
            cur_->stmts.pop_back();
            assign(t, target);
            cur_->stmts.push_back(call_stmt);
            target = loc_op(t);
        }
        cur_->stmts.back().store_addr = target.loc;
    }
    cur_->stmts.back().imm = uint64_t(args.size());
    cur_->stmts.back().srcs = args;
    cur_->stmts.back().dst = dst;

    // eax = low half, edx = high half of the 64-bit call result.
    assign(Location::reg_loc(x86::RAX, 4),
           loc_op(compute(Op::Cast, {loc_op(dst)}, 4)));
    assign(Location::reg_loc(x86::RDX, 4),
           loc_op(compute(Op::Cast,
                          {bin_op(Op::Shr, loc_op(dst), imm_op(32, 8), 8)}, 4)));
    last_call_result_ = loc_op(dst);
    have_last_call_result_ = true;
    eax_edx_written_since_call_ = false;
    edx_high_from_call_ = true;
    block_edx_written_ = false;
    arg_reg_written_[0] = arg_reg_written_[1] = false;
    flags_.valid = false;  // flags are caller-saved
    reg_const_.clear();
    table_.valid = false;
    // The callee may return a double in st(0); anything that was on the
    // x87 stack before the call is gone either way.
    x87_.clear();
    x87_.push_back(loc_op(dst));
    (void)tail;
    return true;
}

// ---------------------------------------------------------------------------
// Instruction lifting
// ---------------------------------------------------------------------------
bool X86_32Lifter::lift_insn(const cs_insn& ins, int64_t& cur_sp, bool& terminates) {
    terminates = false;
    cur_insn_addr_ = ins.address;
    cur_sp_ = cur_sp;
    if (!ins.detail) return false;
    const cs_x86& x = ins.detail->x86;
    std::string mn = ins.mnemonic;
    if (mn.rfind("lock ", 0) == 0) mn = mn.substr(5);  // atomicity, not data flow
    uint8_t rep_prefix = 0;
    if (mn.rfind("repne ", 0) == 0) { rep_prefix = 0xf2; mn = mn.substr(6); }
    else if (mn.rfind("repe ", 0) == 0) { rep_prefix = 0xf3; mn = mn.substr(5); }
    else if (mn.rfind("rep ", 0) == 0) { rep_prefix = 0xf3; mn = mn.substr(4); }
    const uint8_t w = x.op_count > 0 && x.operands[0].size
                          ? uint8_t(x.operands[0].size)
                          : 4;
    auto op = [&](int i) -> const cs_x86_op& { return x.operands[i]; };
    auto read = [&](int i, uint8_t width, Operand& out) {
        return read_operand(op(i), width, out, cur_sp);
    };
    auto write = [&](int i, const Operand& v, uint8_t width) {
        return write_operand(op(i), v, width, cur_sp);
    };

    // --- frame / stack bookkeeping -----------------------------------------
    if (mn == "push") {
        const uint8_t pw = op(0).size ? uint8_t(op(0).size) : 4;
        if (has_frame_pointer_ && op(0).type == X86_OP_REG &&
            op(0).reg == X86_REG_EBP) {
            cur_sp -= pw;  // saving the frame pointer is bookkeeping
            cur_sp_ = cur_sp;
            return true;
        }
        if (pw == 4 && op(0).type == X86_OP_REG &&
            (op(0).reg == X86_REG_EBX || op(0).reg == X86_REG_ESI ||
             op(0).reg == X86_REG_EDI)) {
            // Saving a callee-saved register is bookkeeping: the matching
            // pop restores a value the reconstruction never observes.
            cur_sp -= 4;
            cur_sp_ = cur_sp;
            RegMap m{};
            if (map_reg(op(0).reg, m)) saved_slots_[cur_sp] = m.cell;
            return true;
        }
        Operand v;
        if (!read(0, pw, v)) return false;
        cur_sp -= pw;
        cur_sp_ = cur_sp;
        if (pw == 4) {
            assign(Location::stack_loc(cur_sp, 4), v);
            // A push of a callee-saved register is a save, not an argument;
            // recording it would invent an argument at the next call.
            const bool saved_reg =
                op(0).type == X86_OP_REG &&
                (op(0).reg == X86_REG_EBX || op(0).reg == X86_REG_ESI ||
                 op(0).reg == X86_REG_EDI || op(0).reg == X86_REG_EBP);
            if (!saved_reg) pending_args_[cur_sp] = snapshot(v);
        } else {
            assign(Location::stack_loc(cur_sp, pw), v);
        }
        return true;
    }
    if (mn == "pop") {
        const uint8_t pw = op(0).size ? uint8_t(op(0).size) : 4;
        if (has_frame_pointer_ && op(0).type == X86_OP_REG &&
            op(0).reg == X86_REG_EBP) {
            cur_sp += pw;
            cur_sp_ = cur_sp;
            return true;
        }
        if (pw == 4 && op(0).type == X86_OP_REG) {
            RegMap m{};
            auto sv = saved_slots_.find(cur_sp);
            if (map_reg(op(0).reg, m) && sv != saved_slots_.end() &&
                sv->second == m.cell) {
                saved_slots_.erase(sv);
                cur_sp += 4;
                cur_sp_ = cur_sp;
                return true;
            }
        }
        Operand v = loc_op(stack_loc(cur_sp, pw));
        pending_args_.erase(cur_sp);
        cur_sp += pw;
        cur_sp_ = cur_sp;
        if (op(0).type == X86_OP_MEM && op(0).mem.segment != X86_REG_INVALID)
            return write(0, v, pw);  // pop fs:[0]: SEH teardown, reported
        return write(0, v, pw);
    }
    if (mn == "pushal") {
        const Cell regs[8] = {x86::RAX, x86::RCX, x86::RDX, x86::RBX,
                              x86::RSP, x86::RBP, x86::RSI, x86::RDI};
        Operand esp_val;
        reg_read_cell(x86::RSP, 4, 0, esp_val);
        for (int i = 0; i < 8; ++i) {
            Operand v = i == 4 ? esp_val
                               : loc_op(Location::reg_loc(regs[i], 4));
            assign(Location::stack_loc(cur_sp - 4 * (i + 1), 4), v);
        }
        cur_sp -= 32;
        cur_sp_ = cur_sp;
        return true;
    }
    if (mn == "popal") {
        const Cell regs[8] = {x86::RDI, x86::RSI, x86::RBP, x86::RSP,
                              x86::RBX, x86::RDX, x86::RCX, x86::RAX};
        for (int i = 0; i < 8; ++i) {
            if (regs[i] == x86::RSP) continue;  // esp slot is skipped
            Operand v = loc_op(stack_loc(cur_sp + 4 * i, 4));
            reg_write_cell(regs[i], v, 4, 0);
        }
        cur_sp += 32;
        cur_sp_ = cur_sp;
        return true;
    }
    if (mn == "pushfd" || mn == "pushf") {
        cur_sp -= 4;
        cur_sp_ = cur_sp;
        assign(Location::stack_loc(cur_sp, 4), imm_op(0));
        mark_incomplete("pushfd: flag image not reconstructed", here());
        return true;
    }
    if (mn == "popfd" || mn == "popf") {
        cur_sp += 4;
        cur_sp_ = cur_sp;
        flags_.valid = false;
        return true;
    }
    if (mn == "leave") {
        if (has_frame_pointer_) {
            cur_sp = ebp_off_ + 4;
            cur_sp_ = cur_sp;
        }
        return true;
    }
    if (mn == "enter") {
        const int64_t imm = x.op_count >= 1 && op(0).type == X86_OP_IMM
                                ? int64_t(op(0).imm)
                                : 0;
        cur_sp = cur_sp - 4 - imm;
        cur_sp_ = cur_sp;
        return true;
    }
    if ((mn == "sub" || mn == "add") && x.op_count == 2 &&
        op(0).type == X86_OP_REG && op(0).reg == X86_REG_ESP) {
        if (op(1).type == X86_OP_IMM) {
            const int64_t d = mn == "sub" ? -int64_t(op(1).imm)
                                          : int64_t(op(1).imm);
            cur_sp += d;
            cur_sp_ = cur_sp;
            if (d > 0) {
                // Slots below the new top are dead outgoing arguments.
                for (auto it = pending_args_.begin(); it != pending_args_.end();) {
                    if (it->first < cur_sp) it = pending_args_.erase(it);
                    else ++it;
                }
            }
            return true;
        }
        mark_incomplete("dynamic stack allocation (alloca/VLA) not modelled",
                        here());
        cur_sp = kUnknownSp;
        cur_sp_ = cur_sp;
        return true;
    }
    if (mn == "and" && x.op_count == 2 && op(0).type == X86_OP_REG &&
        op(0).reg == X86_REG_ESP && op(1).type == X86_OP_IMM) {
        const int64_t align = -int64_t(int32_t(uint32_t(op(1).imm)));
        if (cur_sp != kUnknownSp && align > 0 && (align & (align - 1)) == 0) {
            const int64_t r = ((cur_sp + 12) % align + align) % align;
            cur_sp -= r;
            cur_sp_ = cur_sp;
        } else {
            cur_sp = kUnknownSp;
            cur_sp_ = cur_sp;
        }
        return true;
    }

    // --- moves ---------------------------------------------------------------
    if (mn == "mov") {
        const bool dst_reg = op(0).type == X86_OP_REG;
        const bool src_reg = op(1).type == X86_OP_REG;
        if (dst_reg && src_reg && has_frame_pointer_ &&
            ((op(0).reg == X86_REG_EBP && op(1).reg == X86_REG_ESP) ||
             (op(0).reg == X86_REG_ESP && op(1).reg == X86_REG_EBP))) {
            if (op(0).reg == X86_REG_ESP) {
                cur_sp = ebp_off_;
                cur_sp_ = cur_sp;
            }
            return true;
        }
        if (dst_reg && op(0).reg == X86_REG_ESP) {
            mark_incomplete("esp loaded from a computed value (stack switch)",
                            here());
            cur_sp = kUnknownSp;
            cur_sp_ = cur_sp;
            return true;
        }
        // Jump-table load: mov reg,[table+idx*4] (absolute table, the
        // PE32 shape) or through a register holding the table base.
        if (dst_reg && op(1).type == X86_OP_MEM &&
            op(1).mem.index != X86_REG_INVALID && op(1).mem.scale == 4) {
            const auto& mem = op(1).mem;
            uint64_t table = 0;
            bool known = false;
            if (mem.base == X86_REG_INVALID) {
                table = uint64_t(uint32_t(mem.disp));
                known = true;
            } else {
                RegMap bm{};
                auto it = map_reg(mem.base, bm) ? reg_const_.find(bm.cell)
                                                : reg_const_.end();
                if (it != reg_const_.end()) {
                    table = it->second + uint64_t(int64_t(mem.disp));
                    known = true;
                }
            }
            RegMap dm{}, im{};
            if (known && map_reg(op(0).reg, dm) && map_reg(mem.index, im)) {
                Operand idx;
                if (reg_read_cell(im.cell, 4, 0, idx)) {
                    table_.valid = true;
                    table_.table = table;
                    table_.dst = dm.cell;
                    Location snap = Location::temp_loc(new_temp(), 4);
                    assign(snap, idx);
                    table_.index = snap;
                }
            }
        }
        Operand v;
        if (!read(1, w, v)) return false;
        const bool ok = write(0, v, w);
        if (ok && dst_reg && v.is_imm) {
            RegMap dm{};
            if (map_reg(op(0).reg, dm))
                reg_const_[dm.cell] = v.imm & 0xffffffffull;
        }
        return ok;
    }
    if (mn == "movzx" || mn == "movsx") {
        const uint8_t sw = op(1).size ? uint8_t(op(1).size) : 1;
        Operand v;
        if (!read(1, sw, v)) return false;
        if (sw < w) {
            v = mn == "movzx"
                    ? bin_op(Op::And, v, imm_op((1ull << (sw * 8)) - 1, w), w)
                    : loc_op(compute(Op::Cast, {v}, w, true));
        }
        return write(0, v, w);
    }
    if (mn == "lea") {
        if (op(1).type != X86_OP_MEM) return false;
        if (op(0).type == X86_OP_REG && op(0).reg == X86_REG_ESP) {
            // lea esp,[ebp-N] / [esp+N]: frame teardown, priced exactly.
            if (op(1).mem.index == X86_REG_INVALID &&
                op(1).mem.base == X86_REG_EBP && has_frame_pointer_)
                cur_sp = ebp_off_ + int64_t(op(1).mem.disp);
            else if (op(1).mem.index == X86_REG_INVALID &&
                     op(1).mem.base == X86_REG_ESP &&
                     cur_sp != kUnknownSp)
                cur_sp += int64_t(op(1).mem.disp);
            else
                cur_sp = kUnknownSp;
            cur_sp_ = cur_sp;
            return true;
        }
        Operand addr;
        MemRef m = resolve_mem(op(1), 4, cur_sp);
        if (m.ok && m.direct && m.loc.kind == Location::Kind::Stack) {
            addr = loc_op(compute_imm(Op::AddrOf, uint64_t(m.loc.stack_off), 4));
        } else if (m.ok && m.direct && m.loc.kind == Location::Kind::Global) {
            addr = imm_op(m.loc.addr);
        } else if (!mem_address(op(1), addr, cur_sp)) {
            return false;
        }
        const bool ok = write(0, addr, 4);
        if (ok && op(0).type == X86_OP_REG && addr.is_imm) {
            RegMap dm{};
            if (map_reg(op(0).reg, dm)) reg_const_[dm.cell] = addr.imm;
        }
        return ok;
    }
    if (mn == "xchg") {
        Operand a, b;
        if (!read(0, w, a) || !read(1, w, b)) return false;
        a = snapshot(a);
        b = snapshot(b);
        return write(0, b, w) && write(1, a, w);
    }
    if (mn == "xadd") {
        Operand a, b;
        if (!read(0, w, a) || !read(1, w, b)) return false;
        a = snapshot(a);
        b = snapshot(b);
        Operand r = bin_op(Op::Add, a, b, w);
        set_flags_add(a, b, r, w);
        return write(0, r, w) && write(1, a, w);
    }
    if (mn == "cmpxchg") {
        Operand dst, src, acc;
        if (!read(0, w, dst) || !read(1, w, src)) return false;
        if (!reg_read_cell(x86::RAX, w, 0, acc)) return false;
        dst = snapshot(dst);
        src = snapshot(src);
        acc = snapshot(acc);
        set_flags_cmp(acc, dst, w);
        Operand eq = bin_op(Op::Eq, acc, dst, w);
        Operand new_dst = loc_op(compute(Op::Select, {eq, src, dst}, w));
        Operand new_acc = loc_op(compute(Op::Select, {eq, acc, dst}, w));
        if (!write(0, new_dst, w)) return false;
        return reg_write_cell(x86::RAX, new_acc, w, 0);
    }

    // --- binary arithmetic ---------------------------------------------------
    struct BinOp { const char* name; Op op; };
    static const BinOp kBinOps[] = {
        {"add", Op::Add}, {"sub", Op::Sub}, {"and", Op::And}, {"or", Op::Or},
        {"xor", Op::Xor},
    };
    for (const auto& bo : kBinOps) {
        if (mn != bo.name) continue;
        Operand a, b;
        if (!read(0, w, a) || !read(1, w, b)) return false;
        // xor/sub of a register with itself is the zeroing idiom; reading
        // the uninitialised cell would invent a live-in value.
        const bool self_reg =
            op(0).type == X86_OP_REG && op(1).type == X86_OP_REG &&
            op(0).reg == op(1).reg;
        if (self_reg && (bo.op == Op::Xor || bo.op == Op::Sub)) {
            Operand r = imm_op(0, w);
            if (!write(0, r, w)) return false;
            set_flags_result(r, w);
            return true;
        }
        a = snapshot(a);
        b = snapshot(b);
        Operand r = bin_op(bo.op, a, b, w);
        if (!write(0, r, w)) return false;
        if (bo.op == Op::Add) set_flags_add(a, b, r, w);
        else if (bo.op == Op::Sub) set_flags_sub(a, b, r, w);
        else set_flags_result(r, w);
        return true;
    }
    if (mn == "adc" || mn == "sbb") {
        Operand a, b;
        if (!read(0, w, a) || !read(1, w, b)) return false;
        a = snapshot(a);
        b = snapshot(b);
        Operand carry = flags_.valid ? carry_operand() : imm_op(0, w);
        carry = snapshot(carry);
        Operand r;
        if (mn == "adc") {
            r = bin_op(Op::Add, bin_op(Op::Add, a, b, w), carry, w);
            if (!write(0, r, w)) return false;
            // Carry out via the wide sum, exact for any width.
            Operand wide = bin_op(
                Op::Add,
                bin_op(Op::Add, loc_op(compute(Op::Cast, {a}, 8)),
                       loc_op(compute(Op::Cast, {b}, 8)), 8),
                loc_op(compute(Op::Cast, {carry}, 8)), 8);
            set_flags_add(a, b, r, w);
            flags_.carry = bin_op(Op::UGt, wide, imm_op((1ull << (w * 8)) - 1, 8), 8);
            flags_.has_carry = true;
        } else {
            r = bin_op(Op::Sub, bin_op(Op::Sub, a, b, w), carry, w);
            if (!write(0, r, w)) return false;
            Operand borrow = bin_op(
                Op::Or, bin_op(Op::ULt, a, b, w),
                bin_op(Op::And, carry, bin_op(Op::Eq, a, b, w), w), w);
            set_flags_sub(a, b, r, w);
            flags_.has_ordered = false;  // ordered tests use SF/OF now
            flags_.carry = borrow;
            flags_.has_carry = true;
        }
        return true;
    }
    if (mn == "cmp" || mn == "test") {
        Operand a, b;
        if (!read(0, w, a) || !read(1, w, b)) return false;
        const bool self_reg =
            op(0).type == X86_OP_REG && op(1).type == X86_OP_REG &&
            op(0).reg == op(1).reg;
        if (mn == "cmp" && self_reg) set_flags_result(imm_op(0, w), w);
        else if (mn == "cmp") set_flags_cmp(a, b, w);
        else if (self_reg) set_flags_result(snapshot(a), w);
        else set_flags_result(bin_op(Op::And, snapshot(a), snapshot(b), w), w);
        return true;
    }
    if (mn == "inc" || mn == "dec") {
        Operand a;
        if (!read(0, w, a)) return false;
        a = snapshot(a);
        Operand prev_carry = flags_.valid ? carry_operand() : imm_op(0, w);
        const bool had_flags = flags_.valid;
        Operand r = bin_op(mn == "inc" ? Op::Add : Op::Sub, a, imm_op(1, w), w);
        if (!write(0, r, w)) return false;
        if (mn == "inc") set_flags_add(a, imm_op(1, w), r, w);
        else set_flags_sub(a, imm_op(1, w), r, w);
        flags_.has_ordered = false;
        flags_.carry = prev_carry;  // inc/dec preserve CF
        flags_.has_carry = had_flags;
        return true;
    }
    if (mn == "neg" || mn == "not") {
        Operand a;
        if (!read(0, w, a)) return false;
        a = snapshot(a);
        Operand r = loc_op(compute(mn == "neg" ? Op::Neg : Op::Not, {a}, w));
        if (!write(0, r, w)) return false;
        if (mn == "neg") {
            set_flags_result(r, w);
            flags_.carry = bin_op(Op::Ne, a, imm_op(0, w), w);
            flags_.has_carry = true;
            flags_.ovf = bin_op(Op::Eq, a, imm_op(1ull << (w * 8 - 1), w), w);
            flags_.has_ovf = true;
            flags_.has_ordered = false;
        }
        return true;
    }
    if (mn == "shl" || mn == "sal" || mn == "shr" || mn == "sar" ||
        mn == "rol" || mn == "ror" || mn == "rcl" || mn == "rcr") {
        Operand a, cnt;
        if (!read(0, w, a)) return false;
        if (x.op_count >= 2) {
            if (!read(1, 1, cnt)) return false;
        } else {
            cnt = imm_op(1, 1);
        }
        a = snapshot(a);
        Operand c = bin_op(Op::And, loc_op(compute(Op::Cast, {cnt}, 4)),
                           imm_op(31));
        const uint64_t bits = uint64_t(w) * 8;
        Operand r;
        Operand carry_out;
        bool have_carry = true;
        if (mn == "shl" || mn == "sal") {
            r = bin_op(Op::Shl, a, c, w);
            Operand sh = bin_op(Op::Sub, imm_op(bits, w), c, w);
            carry_out = bin_op(Op::And, bin_op(Op::Shr, a, sh, w), imm_op(1, w), w);
        } else if (mn == "shr") {
            r = bin_op(Op::Shr, a, c, w);
            Operand sh = bin_op(Op::Sub, c, imm_op(1, w), w);
            carry_out = bin_op(Op::And, bin_op(Op::Shr, a, sh, w), imm_op(1, w), w);
        } else if (mn == "sar") {
            r = bin_op(Op::Sar, a, c, w, true);
            Operand sh = bin_op(Op::Sub, c, imm_op(1, w), w);
            carry_out = bin_op(Op::And, bin_op(Op::Shr, a, sh, w), imm_op(1, w), w);
        } else if (mn == "rol" || mn == "ror") {
            Operand cm = bin_op(Op::And, c, imm_op(bits - 1, w), w);
            Operand back = bin_op(
                Op::And, bin_op(Op::Sub, imm_op(bits, w), cm, w),
                imm_op(bits - 1, w), w);
            Operand hi = bin_op(mn == "rol" ? Op::Shl : Op::Shr, a, cm, w);
            Operand lo = bin_op(mn == "rol" ? Op::Shr : Op::Shl, a, back, w);
            r = bin_op(Op::Or, hi, lo, w);
            carry_out = mn == "rol"
                            ? bin_op(Op::And, r, imm_op(1, w), w)
                            : bin_op(Op::Shr, r, imm_op(bits - 1, w), w);
        } else {
            // rcl/rcr through carry: unroll an immediate count, report a
            // variable count rather than guessing its rotation period.
            if (!cnt.is_imm) {
                mark_incomplete("rcl/rcr with variable count not modelled",
                                here());
                return false;
            }
            Operand cur = a;
            Operand carry = flags_.valid ? carry_operand() : imm_op(0, w);
            const int steps = int(cnt.imm & 31) % int(bits + 1);
            for (int i = 0; i < steps; ++i) {
                if (mn == "rcl") {
                    Operand new_carry =
                        bin_op(Op::Shr, cur, imm_op(bits - 1, w), w);
                    cur = bin_op(Op::Or, bin_op(Op::Shl, cur, imm_op(1, w), w),
                                 bin_op(Op::And, carry, imm_op(1, w), w), w);
                    carry = new_carry;
                } else {
                    Operand new_carry = bin_op(Op::And, cur, imm_op(1, w), w);
                    cur = bin_op(
                        Op::Or, bin_op(Op::Shr, cur, imm_op(1, w), w),
                        bin_op(Op::Shl, bin_op(Op::And, carry, imm_op(1, w), w),
                               imm_op(bits - 1, w), w),
                        w);
                    carry = new_carry;
                }
            }
            r = cur;
            carry_out = carry;
        }
        if (!write(0, r, w)) return false;
        if (mn == "rol" || mn == "ror" || mn == "rcl" || mn == "rcr") {
            // Rotates touch only CF/OF; keep the rest of the flag state.
            if (!flags_.valid) set_flags_result(r, w);
            flags_.carry = carry_out;
            flags_.has_carry = have_carry;
        } else {
            Operand prev_carry = flags_.valid ? carry_operand() : imm_op(0, w);
            set_flags_result(r, w);
            flags_.carry = loc_op(compute(
                Op::Select, {bin_op(Op::Eq, c, imm_op(0), 4), prev_carry,
                             carry_out},
                w));
            flags_.has_carry = true;
            flags_.has_ordered = false;
        }
        return true;
    }
    if (mn == "shld" || mn == "shrd") {
        // Double-precision shift: dst is shifted and the vacated bits are
        // filled from src. Count is masked to 5 bits; zero leaves dst.
        Operand a, b, cnt;
        if (!read(0, w, a) || !read(1, w, b)) return false;
        if (x.op_count >= 3) {
            if (!read(2, 1, cnt)) return false;
        } else {
            cnt = imm_op(1, 1);
        }
        a = snapshot(a);
        b = snapshot(b);
        Operand c = bin_op(Op::And, loc_op(compute(Op::Cast, {cnt}, 4)),
                           imm_op(31));
        const uint64_t bits = uint64_t(w) * 8;
        Operand back = bin_op(Op::Sub, imm_op(bits, w), c, w);
        Operand r = mn == "shld"
                        ? bin_op(Op::Or, bin_op(Op::Shl, a, c, w),
                                 bin_op(Op::Shr, b, back, w), w)
                        : bin_op(Op::Or, bin_op(Op::Shr, a, c, w),
                                 bin_op(Op::Shl, b, back, w), w);
        r = loc_op(compute(Op::Select,
                           {bin_op(Op::Eq, c, imm_op(0), 4), a, r}, w));
        if (!write(0, r, w)) return false;
        Operand prev_carry = flags_.valid ? carry_operand() : imm_op(0, w);
        set_flags_result(r, w);
        Operand carry_out =
            mn == "shld"
                ? bin_op(Op::And,
                         bin_op(Op::Shr, a,
                                bin_op(Op::Sub, imm_op(bits, w), c, w), w),
                         imm_op(1, w), w)
                : bin_op(Op::And,
                         bin_op(Op::Shr, a,
                                bin_op(Op::Sub, c, imm_op(1, w), w), w),
                         imm_op(1, w), w);
        flags_.carry = loc_op(compute(
            Op::Select,
            {bin_op(Op::Eq, c, imm_op(0), 4), prev_carry, carry_out}, w));
        flags_.has_carry = true;
        flags_.has_ordered = false;
        return true;
    }
    if (mn == "imul") {
        if (x.op_count == 1) {
            Operand a, acc;
            if (!read(0, w, a)) return false;
            if (!reg_read_cell(x86::RAX, w, 0, acc)) return false;
            Operand wide = bin_op(
                Op::Mul, loc_op(compute(Op::Cast, {snapshot(acc)}, 8, true)),
                loc_op(compute(Op::Cast, {snapshot(a)}, 8, true)), 8);
            Operand lo = loc_op(compute(Op::Cast, {wide}, w));
            Operand hi = loc_op(compute(
                Op::Cast, {bin_op(Op::Sar, wide, imm_op(32, 8), 8, true)}, w));
            if (!reg_write_cell(x86::RAX, lo, w, 0)) return false;
            if (w == 4 && !reg_write_cell(x86::RDX, hi, 4, 0)) return false;
            set_flags_result(lo, w);
            flags_.carry = bin_op(Op::Ne, wide,
                                  loc_op(compute(Op::Cast, {lo}, 8, true)), 8);
            flags_.has_carry = true;
            flags_.ovf = flags_.carry;
            flags_.has_ovf = true;
            flags_.has_ordered = false;
            return true;
        }
        Operand a, b;
        if (!read(0, w, a)) return false;
        if (x.op_count >= 3) {
            if (!read(1, w, b)) return false;
            b = bin_op(Op::Mul, snapshot(b), imm_op(uint64_t(op(2).imm), w), w);
        } else {
            if (!read(1, w, b)) return false;
            b = bin_op(Op::Mul, snapshot(a), snapshot(b), w);
        }
        if (!write(0, b, w)) return false;
        set_flags_result(b, w);
        flags_.has_ordered = false;
        return true;
    }
    if (mn == "mul") {
        Operand a, acc;
        if (!read(0, w, a)) return false;
        if (!reg_read_cell(x86::RAX, w, 0, acc)) return false;
        Operand wide = bin_op(Op::Mul, loc_op(compute(Op::Cast, {snapshot(acc)}, 8)),
                              loc_op(compute(Op::Cast, {snapshot(a)}, 8)), 8);
        Operand lo = loc_op(compute(Op::Cast, {wide}, w));
        Operand hi = loc_op(compute(
            Op::Cast, {bin_op(Op::Shr, wide, imm_op(32, 8), 8)}, w));
        if (!reg_write_cell(x86::RAX, lo, w, 0)) return false;
        if (w == 4 && !reg_write_cell(x86::RDX, hi, 4, 0)) return false;
        set_flags_result(lo, w);
        flags_.carry = bin_op(Op::Ne, hi, imm_op(0, w), w);
        flags_.has_carry = true;
        flags_.ovf = flags_.carry;
        flags_.has_ovf = true;
        flags_.has_ordered = false;
        return true;
    }
    if (mn == "div" || mn == "idiv") {
        Operand a;
        if (!read(0, w, a)) return false;
        a = snapshot(a);
        if (w != 4) {
            mark_incomplete("8/16-bit div/idiv not modelled", here());
            return false;
        }
        Operand lo, hi;
        reg_read_cell(x86::RAX, 4, 0, lo);
        reg_read_cell(x86::RDX, 4, 0, hi);
        Operand dividend = bin_op(
            Op::Or,
            bin_op(Op::Shl, loc_op(compute(Op::Cast, {snapshot(hi)}, 8)),
                   imm_op(32, 8), 8),
            loc_op(compute(Op::Cast, {snapshot(lo)}, 8)), 8);
        const bool sgn = mn == "idiv";
        Operand divisor = loc_op(compute(Op::Cast, {a}, 8, sgn));
        Operand q = bin_op(sgn ? Op::SDiv : Op::UDiv, dividend, divisor, 8, sgn);
        Operand rem = bin_op(sgn ? Op::SMod : Op::UMod, dividend, divisor, 8, sgn);
        if (!reg_write_cell(x86::RAX, loc_op(compute(Op::Cast, {q}, 4)), 4, 0))
            return false;
        if (!reg_write_cell(x86::RDX, loc_op(compute(Op::Cast, {rem}, 4)), 4, 0))
            return false;
        flags_.valid = false;  // div leaves flags undefined
        return true;
    }

    // --- conditional move / set ---------------------------------------------
    if (mn.rfind("cmov", 0) == 0) {
        const int cc = cc_from_suffix(mn.substr(4));
        if (cc < 0) return false;
        Operand dst, src, cond;
        if (!read(0, w, dst) || !read(1, w, src)) return false;
        if (!condition(cc, cond)) return false;
        Operand r = loc_op(compute(Op::Select, {cond, snapshot(src),
                                                snapshot(dst)}, w));
        return write(0, r, w);
    }
    if (mn.rfind("set", 0) == 0) {
        const int cc = cc_from_suffix(mn.substr(3));
        if (cc < 0) return false;
        Operand cond;
        if (!condition(cc, cond)) return false;
        Operand r = loc_op(compute(
            Op::Select, {cond, imm_op(1, 1), imm_op(0, 1)}, 1));
        return write(0, r, 1);
    }
    if (mn == "bt" || mn == "bts" || mn == "btr" || mn == "btc") {
        Operand a, idx;
        if (!read(0, w, a) || !read(1, w, idx)) return false;
        a = snapshot(a);
        Operand bit = bin_op(Op::And, snapshot(idx), imm_op(w * 8 - 1, w), w);
        Operand carry = bin_op(
            Op::And, bin_op(Op::Shr, a, bit, w), imm_op(1, w), w);
        if (mn != "bt") {
            Operand mask = bin_op(Op::Shl, imm_op(1, w), bit, w);
            Operand r = mn == "bts"   ? bin_op(Op::Or, a, mask, w)
                        : mn == "btr" ? bin_op(Op::And, a,
                                               loc_op(compute(Op::Not, {mask}, w)),
                                               w)
                                      : bin_op(Op::Xor, a, mask, w);
            if (!write(0, r, w)) return false;
        }
        if (!flags_.valid) set_flags_result(a, w);
        flags_.carry = carry;
        flags_.has_carry = true;
        return true;
    }
    if (mn == "bswap") {
        Operand a;
        if (!read(0, 4, a)) return false;
        Operand r = intrinsic_value("binoryx_bswap32", {snapshot(a)});
        return write(0, loc_op(compute(Op::Cast, {r}, 4)), 4);
    }
    if (mn == "bsf" || mn == "bsr" || mn == "tzcnt" || mn == "lzcnt" ||
        mn == "popcnt") {
        Operand a;
        if (!read(0, w, a)) return false;
        a = snapshot(a);
        Operand r;
        if (mn == "popcnt") {
            Operand x = a;
            x = bin_op(Op::Sub, x,
                       bin_op(Op::And, bin_op(Op::Shr, x, imm_op(1, w), w),
                              imm_op(0x55555555, w), w), w);
            x = bin_op(Op::Add,
                       bin_op(Op::And, x, imm_op(0x33333333, w), w),
                       bin_op(Op::And, bin_op(Op::Shr, x, imm_op(2, w), w),
                              imm_op(0x33333333, w), w), w);
            x = bin_op(Op::And,
                       bin_op(Op::Add, x, bin_op(Op::Shr, x, imm_op(4, w), w), w),
                       imm_op(0x0f0f0f0f, w), w);
            r = bin_op(Op::Shr,
                       bin_op(Op::Mul, x, imm_op(0x01010101, w), w),
                       imm_op(24, w), w);
        } else if (mn == "lzcnt") {
            r = loc_op(compute(Op::Cast,
                               {intrinsic_value("binoryx_clz",
                                                {a, imm_op(w, 8)})},
                               w));
        } else if (mn == "bsr") {
            Operand clz = intrinsic_value("binoryx_clz", {a, imm_op(w, 8)});
            r = loc_op(compute(Op::Cast,
                               {bin_op(Op::Sub, imm_op(w * 8 - 1, 8), clz, 8)},
                               w));
        } else {
            // bsf/tzcnt: position of the lowest set bit, via clz of the
            // isolated low bit. tzcnt defines the zero case as the width.
            Operand low = bin_op(Op::And, a,
                                 loc_op(compute(Op::Neg, {a}, w)), w);
            Operand clz = intrinsic_value("binoryx_clz", {low, imm_op(w, 8)});
            r = loc_op(compute(Op::Cast,
                               {bin_op(Op::Sub, imm_op(w * 8 - 1, 8), clz, 8)},
                               w));
            if (mn == "tzcnt")
                r = loc_op(compute(
                    Op::Select,
                    {bin_op(Op::Eq, a, imm_op(0, w), w), imm_op(w * 8, w), r},
                    w));
        }
        if (!write(0, r, w)) return false;
        set_flags_result(r, w);
        if (mn == "bsf" || mn == "bsr")
            flags_.result = a;  // ZF reports a zero source
        flags_.has_ordered = false;
        return true;
    }
    if (mn == "cbw" || mn == "cwde" || mn == "cwd" || mn == "cdq") {
        Operand a;
        if (mn == "cbw") {
            if (!reg_read_cell(x86::RAX, 1, 0, a)) return false;
            return reg_write_cell(
                x86::RAX, loc_op(compute(Op::Cast, {a}, 2, true)), 2, 0);
        }
        if (mn == "cwde") {
            if (!reg_read_cell(x86::RAX, 2, 0, a)) return false;
            return reg_write_cell(
                x86::RAX, loc_op(compute(Op::Cast, {a}, 4, true)), 4, 0);
        }
        if (mn == "cwd") {
            if (!reg_read_cell(x86::RAX, 2, 0, a)) return false;
            return reg_write_cell(
                x86::RDX,
                bin_op(Op::Sar, loc_op(compute(Op::Cast, {a}, 2, true)),
                       imm_op(15, 2), 2, true),
                2, 0);
        }
        if (!reg_read_cell(x86::RAX, 4, 0, a)) return false;
        return reg_write_cell(x86::RDX,
                              bin_op(Op::Sar, a, imm_op(31), 4, true), 4, 0);
    }
    if (mn == "lahf") {
        Operand cond_s, cond_z, cond_p, cond_c;
        if (!condition(CC_S, cond_s) || !condition(CC_E, cond_z) ||
            !condition(CC_P, cond_p))
            return false;
        cond_c = carry_operand();
        Operand ah = bin_op(
            Op::Or,
            bin_op(Op::Or, bin_op(Op::Shl, cond_s, imm_op(7, 1), 1),
                   bin_op(Op::Shl, cond_z, imm_op(6, 1), 1), 1),
            bin_op(Op::Or, bin_op(Op::Shl, cond_p, imm_op(2, 1), 1),
                   bin_op(Op::Or, imm_op(2, 1), cond_c, 1), 1),
            1);
        return reg_write_cell(x86::RAX, ah, 1, 1);
    }

    // --- string operations -----------------------------------------------------
    if (mn == "cld") { direction_down_ = false; return true; }
    if (mn == "std") {
        direction_down_ = true;
        mark_incomplete("std: backward string operations not modelled", here());
        return true;
    }
    {
        // Capstone spells these movsb/movsw/movsd, stosb/..., with the rep
        // prefix in prefix[0] (0xf3 rep, 0xf2 repne).
        const uint8_t rep = rep_prefix;
        auto str_width = [&](const std::string& base) -> uint8_t {
            if (mn == base + "b") return 1;
            if (mn == base + "w") return 2;
            if (mn == base + "d") return 4;
            return 0;
        };
        uint8_t sw = 0;
        if (((sw = str_width("movs")) || (sw = str_width("stos")) ||
             (sw = str_width("lods")) || (sw = str_width("scas")) ||
             (sw = str_width("cmps"))) &&
            !(mn == "movsd" && x.op_count >= 2 &&
              ((op(0).type == X86_OP_REG && xmm_index(op(0).reg) >= 0) ||
               (op(1).type == X86_OP_REG &&
                xmm_index(op(1).reg) >= 0)))) {  // SSE movsd, not string op
            if (direction_down_) return false;
            Operand esi, edi, ecx, eax;
            reg_read_cell(x86::RSI, 4, 0, esi);
            reg_read_cell(x86::RDI, 4, 0, edi);
            reg_read_cell(x86::RCX, 4, 0, ecx);
            reg_read_cell(x86::RAX, sw, 0, eax);
            esi = snapshot(esi);
            edi = snapshot(edi);
            ecx = snapshot(ecx);
            auto load_at = [&](Operand addr, uint8_t width) {
                Location t = Location::temp_loc(new_temp(), width);
                RawStmt& s = emit(RawStmt::Kind::Load);
                s.dst = t;
                s.srcs.push_back(addr);
                s.width = width;
                return loc_op(t);
            };
            auto store_at = [&](Operand addr, Operand v, uint8_t width) {
                RawStmt& s = emit(RawStmt::Kind::Store);
                s.store_addr = addr.loc;
                s.srcs.push_back(v);
                s.width = width;
            };
            const std::string base = mn.substr(0, 4);
            if (rep == 0xf3 && (base == "movs" || base == "stos")) {
                // rep movs/stos is memcpy/memset with the count in ecx;
                // model it as that call plus the architectural register
                // updates, so the data flow is exact.
                Location dst = Location::temp_loc(new_temp(), 8);
                RawStmt& s = emit(RawStmt::Kind::Call);
                s.width = 8;
                s.has_callee = true;
                s.callee = base == "movs" ? "memcpy" : "memset";
                Operand bytes = bin_op(Op::Mul, ecx, imm_op(sw));
                if (base == "movs") s.srcs = {edi, esi, bytes};
                else s.srcs = {edi, eax, bytes};
                s.imm = 3;
                s.dst = dst;
                Operand adv = bytes;
                reg_write_cell(x86::RDI, bin_op(Op::Add, edi, adv), 4, 0);
                if (base == "movs")
                    reg_write_cell(x86::RSI, bin_op(Op::Add, esi, adv), 4, 0);
                reg_write_cell(x86::RCX, imm_op(0), 4, 0);
                return true;
            }
            if (rep != 0) {
                mark_incomplete("rep string scan/compare (" + mn +
                                    ") not modelled",
                                here());
                return false;
            }
            if (base == "movs") {
                store_at(edi, load_at(esi, sw), sw);
                reg_write_cell(x86::RSI, bin_op(Op::Add, esi, imm_op(sw)), 4, 0);
                reg_write_cell(x86::RDI, bin_op(Op::Add, edi, imm_op(sw)), 4, 0);
            } else if (base == "stos") {
                store_at(edi, eax, sw);
                reg_write_cell(x86::RDI, bin_op(Op::Add, edi, imm_op(sw)), 4, 0);
            } else if (base == "lods") {
                reg_write_cell(x86::RAX, load_at(esi, sw), sw, 0);
                reg_write_cell(x86::RSI, bin_op(Op::Add, esi, imm_op(sw)), 4, 0);
            } else if (base == "scas") {
                set_flags_cmp(eax, load_at(edi, sw), sw);
                reg_write_cell(x86::RDI, bin_op(Op::Add, edi, imm_op(sw)), 4, 0);
            } else {  // cmps
                set_flags_cmp(load_at(esi, sw), load_at(edi, sw), sw);
                reg_write_cell(x86::RSI, bin_op(Op::Add, esi, imm_op(sw)), 4, 0);
                reg_write_cell(x86::RDI, bin_op(Op::Add, edi, imm_op(sw)), 4, 0);
            }
            return true;
        }
    }

    // --- control flow ----------------------------------------------------------
    if (mn == "call") {
        // ELF32 PIC PC materialisation, two shapes, neither is a call:
        //   call $+5; pop reg; add reg,GOT   (return address pushed)
        //   call __x86.get_pc_thunk.reg      (reg := return address)
        // Modelling either as a call clobbers eax/edx/ecx, leaves the GOT
        // register an undefined sub_XXXX result, and every [ebx-...]
        // string/global reference becomes base+raw-offset arithmetic.
        if (x.op_count >= 1 && op(0).type == X86_OP_IMM) {
            const uint64_t t = uint64_t(uint32_t(op(0).imm));
            const uint64_t ret_addr = ins.address + ins.size;
            if (t == ret_addr) {
                cur_sp -= 4;
                cur_sp_ = cur_sp;
                assign(Location::stack_loc(cur_sp, 4),
                       imm_op(uint32_t(ret_addr)));
                return true;
            }
            const int thunk = pc_thunk_cell(bin_, t);
            if (thunk >= 0) {
                reg_write_cell(Cell(thunk), imm_op(uint32_t(ret_addr)), 4, 0);
                reg_const_[Cell(thunk)] = uint32_t(ret_addr);
                return true;
            }
        }
        if (!emit_call(ins, cur_sp, false)) return false;
        auto it = call_info_.find(ins.address);
        if (it != call_info_.end() && it->second.stack_bytes > 0) {
            cur_sp += it->second.stack_bytes;
            cur_sp_ = cur_sp;
            for (auto p = pending_args_.begin(); p != pending_args_.end();) {
                if (p->first < cur_sp) p = pending_args_.erase(p);
                else ++p;
            }
        }
        return true;
    }
    if (is_ret_mn(mn)) {
        if (mn != "ret")
            mark_incomplete("far return not modelled", here());
        emit_return();
        terminates = true;
        return true;
    }
    int cc = 0;
    if (is_cond_jump(mn, cc) || mn == "jecxz" || mn == "jcxz" ||
        mn.rfind("loop", 0) == 0) {
        Operand cond;
        if (mn == "jecxz" || mn == "jcxz") {
            Operand ecx;
            reg_read_cell(x86::RCX, mn == "jecxz" ? 4 : 2, 0, ecx);
            cond = bin_op(Op::Eq, snapshot(ecx), imm_op(0));
        } else if (mn.rfind("loop", 0) == 0) {
            Operand ecx;
            reg_read_cell(x86::RCX, 4, 0, ecx);
            Operand dec = bin_op(Op::Sub, snapshot(ecx), imm_op(1));
            reg_write_cell(x86::RCX, dec, 4, 0);
            cond = bin_op(Op::Ne, dec, imm_op(0));
            if (mn == "loope" || mn == "loopz" || mn == "loopne" ||
                mn == "loopnz") {
                Operand zf;
                if (!condition(mn == "loope" || mn == "loopz" ? CC_E : CC_NE, zf))
                    return false;
                cond = bin_op(Op::And, cond, zf);
            }
        } else {
            if (!condition(cc, cond)) return false;
        }
        if (op(0).type != X86_OP_IMM) return false;
        if (synth_tail_.count(uint64_t(uint32_t(op(0).imm)))) {
            SynthArgs cap;
            cap.pending = pending_args_;
            cap.sp = cur_sp;
            synth_args_[uint64_t(uint32_t(op(0).imm))] = cap;
        }
        cur_->term = TermKind::CondJump;
        cur_->target = uint64_t(uint32_t(op(0).imm));
        cur_->fallthrough = ins.address + ins.size;
        // The condition must be a location for the SSA stage.
        cond = snapshot(cond);
        cur_->cond = cond.loc;
        terminates = true;
        return true;
    }
    if (mn == "jmp") {
        terminates = true;
        if (op(0).type == X86_OP_IMM) {
            const uint64_t t = uint64_t(uint32_t(op(0).imm));
            const bool inside = t >= fn_.entry && t < limit_;
            bool known_fn = false;
            for (const auto& s : bin_.symbols)
                if (s.defined && s.kind == SymbolKind::Function &&
                    s.value == t && t != fn_.entry)
                    known_fn = true;
            if (inside && !known_fn) {
                cur_->term = TermKind::Jump;
                cur_->target = t;
                return true;
            }
            // Tail call: the frame is unwound and control leaves for good.
            if (!emit_call(ins, cur_sp, true)) return false;
            emit_return();
            return true;
        }
        // Indirect jump: a jump table, an import thunk, or a tail call.
        if (op(0).type == X86_OP_REG && table_.valid) {
            RegMap jm{};
            if (map_reg(op(0).reg, jm) && jm.cell == table_.dst) {
                auto it = switch_targets_.find(ins.address);
                if (it != switch_targets_.end() && it->second.size() >= 2) {
                    cur_->term = TermKind::Switch;
                    cur_->switch_value = table_.index;
                    for (size_t i = 0; i < it->second.size(); ++i)
                        cur_->switch_cases.emplace_back(i, it->second[i]);
                    // The bounds check before the dispatch owns the
                    // default; an out-of-range index never reaches here.
                    cur_->switch_default = it->second[0];
                    table_.valid = false;
                    return true;
                }
            }
        }
        if (op(0).type == X86_OP_MEM &&
            op(0).mem.base == X86_REG_INVALID &&
            op(0).mem.index != X86_REG_INVALID && op(0).mem.scale == 4) {
            auto it = switch_targets_.find(ins.address);
            RegMap im{};
            if (it != switch_targets_.end() && it->second.size() >= 2 &&
                map_reg(op(0).mem.index, im)) {
                Operand idx;
                if (reg_read_cell(im.cell, 4, 0, idx)) {
                    Location snap = Location::temp_loc(new_temp(), 4);
                    assign(snap, idx);
                    cur_->term = TermKind::Switch;
                    cur_->switch_value = snap;
                    for (size_t i = 0; i < it->second.size(); ++i)
                        cur_->switch_cases.emplace_back(i, it->second[i]);
                    cur_->switch_default = it->second[0];
                    return true;
                }
            }
        }
        const bool frame_unwound = cur_sp >= 0 && cur_sp != kUnknownSp;
        const bool import_thunk =
            op(0).type == X86_OP_MEM && op(0).mem.base == X86_REG_INVALID &&
            op(0).mem.index == X86_REG_INVALID &&
            is_import_slot(uint64_t(uint32_t(op(0).mem.disp)));
        if (frame_unwound || import_thunk) {
            if (!emit_call(ins, cur_sp, true)) return false;
            emit_return();
            return true;
        }
        mark_incomplete("indirect jump not resolved to a jump table or tail call",
                        here());
        cur_->term = TermKind::IndirectJump;
        return true;
    }
    if (mn == "nop" || mn == "endbr32" || mn == "nopl" || mn == "nopw" || mn == "pause" ||
        mn == "sfence" || mn == "mfence" || mn == "lfence" ||
        mn == "fnop" || mn == "wait" || mn == "fwait")
        return true;
    if (mn == "int3" || mn == "ud2" || mn == "hlt") {
        mark_incomplete("trap instruction '" + mn + "' reached", here());
        emit_return();
        terminates = true;
        return true;
    }
    if (mn == "cpuid" || mn == "rdtsc" || mn == "rdtscp") {
        mark_incomplete("'" + mn + "' result not modelled (zeroed)", here());
        reg_write_cell(x86::RAX, imm_op(0), 4, 0);
        reg_write_cell(x86::RDX, imm_op(0), 4, 0);
        if (mn == "cpuid") {
            reg_write_cell(x86::RBX, imm_op(0), 4, 0);
            reg_write_cell(x86::RCX, imm_op(0), 4, 0);
        }
        return true;
    }
    if (mn.rfind("movs", 0) == 0 || mn.rfind("movd", 0) == 0 ||
        mn.rfind("movq", 0) == 0 || mn.rfind("movap", 0) == 0 ||
        mn.rfind("movup", 0) == 0 || mn.rfind("addp", 0) == 0 ||
        (mn.rfind("add", 0) == 0 && (mn == "addss" || mn == "addsd")) ||
        mn == "subss" || mn == "subsd" || mn == "mulss" || mn == "mulsd" ||
        mn == "divss" || mn == "divsd" || mn == "sqrtss" || mn == "sqrtsd" ||
        mn == "minss" || mn == "minsd" || mn == "maxss" || mn == "maxsd" ||
        mn == "ucomiss" || mn == "ucomisd" || mn == "comiss" ||
        mn == "comisd" || mn == "xorps" || mn == "xorpd" || mn == "andps" ||
        mn == "andpd" || mn == "orps" || mn == "orpd" || mn == "pxor" ||
        mn == "pand" || mn == "pandn" || mn == "por" ||
        mn.rfind("cvtt", 0) == 0 || mn.rfind("cvt", 0) == 0 ||
        mn.rfind("padd", 0) == 0 || mn.rfind("psub", 0) == 0 ||
        mn.rfind("pcmpeq", 0) == 0 || mn.rfind("pshuf", 0) == 0 ||
        mn.rfind("psrl", 0) == 0 || mn.rfind("psll", 0) == 0 ||
        mn.rfind("psra", 0) == 0 || mn == "packuswb" ||
        mn.rfind("punpck", 0) == 0 || mn == "pminub" || mn == "pmaxub" ||
        mn == "pmullw" || mn == "pinsrw" || mn == "pextrw" ||
        mn.rfind("unpck", 0) == 0 || mn == "movlps" || mn == "movhps" ||
        mn == "movlhps" || mn == "movhlps" || mn == "shufps" ||
        mn.rfind("packss", 0) == 0 || mn == "packusdw" ||
        mn.rfind("pcmpgt", 0) == 0 || mn.rfind("pmov", 0) == 0 ||
        mn.rfind("pblend", 0) == 0 || mn.rfind("blend", 0) == 0 ||
        mn == "ptest" || mn.rfind("pmadd", 0) == 0 ||
        mn.rfind("phadd", 0) == 0 || mn.rfind("phsub", 0) == 0 ||
        mn == "psadbw" || mn.rfind("pabs", 0) == 0 ||
        mn.rfind("psign", 0) == 0 || mn.rfind("pmulh", 0) == 0 ||
        mn == "pmulld" || mn == "pmuldq" || mn.rfind("movmsk", 0) == 0 ||
        mn == "movlpd" || mn == "movhpd" || mn == "movshdup" ||
        mn == "lddqu" || mn == "movntdqa" || mn.rfind("pinsr", 0) == 0 ||
        mn.rfind("pextr", 0) == 0 || mn == "extractps" ||
        mn == "insertps" || mn == "movntss" || mn == "movntsd" ||
        mn == "shufpd" ||
        (mn.rfind("cmp", 0) == 0 && mn.size() > 5 &&
         (mn.substr(mn.size() - 2) == "ss" ||
          mn.substr(mn.size() - 2) == "sd"))) {
        return lift_sse(ins, cur_sp);
    }
    if (mn.size() > 1 && mn[0] == 'f') return lift_x87(ins, cur_sp);
    return false;
}

// ---------------------------------------------------------------------------
// SSE (scalar + the packed forms compilers emit for copies/zeroing)
// ---------------------------------------------------------------------------
bool X86_32Lifter::lift_sse(const cs_insn& ins, int64_t cur_sp) {
    const cs_x86& x = ins.detail->x86;
    std::string mn = ins.mnemonic;
    auto op = [&](int i) -> const cs_x86_op& { return x.operands[i]; };
    auto vec_loc = [&](int idx, bool hi) {
        return Location::reg_loc(hi ? x86::vec_hi(idx) : x86::vec_lo(idx), 8);
    };
    // Read a 128-bit operand as two 64-bit halves.
    auto read128 = [&](const cs_x86_op& o, Operand& lo, Operand& hi) {
        const int idx = o.type == X86_OP_REG ? xmm_index(o.reg) : -1;
        if (idx >= 0) {
            lo = loc_op(vec_loc(idx, false));
            hi = loc_op(vec_loc(idx, true));
            return true;
        }
        if (o.type != X86_OP_MEM) return false;
        MemRef m = resolve_mem(o, 8, cur_sp);
        if (!m.ok || m.segment) return false;
        auto load64 = [&](int64_t delta) {
            Location t = Location::temp_loc(new_temp(), 8);
            if (m.direct && m.loc.kind == Location::Kind::Stack) {
                assign(t, loc_op(stack_loc(m.loc.stack_off + delta, 8)));
            } else if (m.direct && m.loc.kind == Location::Kind::Global) {
                assign(t, loc_op(Location::global_loc(m.loc.addr + uint64_t(delta), 8)));
            } else {
                Operand addr = delta ? bin_op(Op::Add, loc_op(m.loc),
                                              imm_op(uint64_t(delta)))
                                     : loc_op(m.loc);
                RawStmt& s = emit(RawStmt::Kind::Load);
                s.dst = t;
                s.srcs.push_back(addr);
                s.width = 8;
            }
            return loc_op(t);
        };
        lo = load64(0);
        hi = load64(8);
        return true;
    };
    auto write128 = [&](const cs_x86_op& o, Operand lo, Operand hi) {
        const int idx = o.type == X86_OP_REG ? xmm_index(o.reg) : -1;
        if (idx >= 0) {
            assign(vec_loc(idx, false), lo);
            assign(vec_loc(idx, true), hi);
            return true;
        }
        if (o.type != X86_OP_MEM) return false;
        MemRef m = resolve_mem(o, 8, cur_sp);
        if (!m.ok || m.segment) return false;
        auto store64 = [&](int64_t delta, Operand v) {
            if (m.direct && m.loc.kind == Location::Kind::Stack) {
                assign(stack_loc(m.loc.stack_off + delta, 8), v);
            } else if (m.direct && m.loc.kind == Location::Kind::Global) {
                assign(Location::global_loc(m.loc.addr + uint64_t(delta), 8), v);
            } else {
                Operand addr = delta ? bin_op(Op::Add, loc_op(m.loc),
                                              imm_op(uint64_t(delta)))
                                     : loc_op(m.loc);
                RawStmt& s = emit(RawStmt::Kind::Store);
                s.store_addr = addr.loc;
                s.srcs.push_back(v);
                s.width = 8;
            }
        };
        store64(0, lo);
        store64(8, hi);
        return true;
    };
    // Scalar source: xmm low cell, or a memory load of the scalar width.
    auto scalar_src = [&](const cs_x86_op& o, uint8_t width, Operand& out) {
        const int idx = o.type == X86_OP_REG ? xmm_index(o.reg) : -1;
        if (idx >= 0) {
            out = loc_op(vec_loc(idx, false));
            return true;
        }
        return read_operand(o, width, out, cur_sp);
    };

    if (mn == "movaps" || mn == "movups" || mn == "movdqa" || mn == "movdqu" ||
        mn == "movapd" || mn == "movupd" || mn == "movntdq" || mn == "movntps" ||
        mn == "movntpd") {
        Operand lo, hi;
        if (!read128(op(1), lo, hi)) return false;
        return write128(op(0), snapshot(lo), snapshot(hi));
    }
    if (mn == "movd" || mn == "movq") {
        const int dst_xmm = op(0).type == X86_OP_REG ? xmm_index(op(0).reg) : -1;
        const int src_xmm = op(1).type == X86_OP_REG ? xmm_index(op(1).reg) : -1;
        if (dst_xmm >= 0) {
            Operand v;
            if (src_xmm >= 0) v = loc_op(vec_loc(src_xmm, false));
            else if (!read_operand(op(1), mn == "movq" ? 8 : 4, v, cur_sp))
                return false;
            assign(vec_loc(dst_xmm, false),
                   mn == "movq" ? v
                                : loc_op(compute(Op::Cast, {v}, 8)));
            assign(vec_loc(dst_xmm, true), imm_op(0, 8));
            return true;
        }
        Operand v = loc_op(vec_loc(src_xmm, false));
        if (mn == "movd") v = loc_op(compute(Op::Cast, {v}, 4));
        return write_operand(op(0), v, mn == "movq" ? 8 : 4, cur_sp);
    }
    if (mn == "movss" || mn == "movsd") {
        const bool dbl = mn == "movsd";
        const int dst_xmm = op(0).type == X86_OP_REG ? xmm_index(op(0).reg) : -1;
        const int src_xmm = op(1).type == X86_OP_REG ? xmm_index(op(1).reg) : -1;
        if (dst_xmm >= 0) {
            if (src_xmm >= 0) {
                Operand src = loc_op(vec_loc(src_xmm, false));
                if (dbl) {
                    assign(vec_loc(dst_xmm, false), src);  // hi preserved
                } else {
                    assign(vec_loc(dst_xmm, false),
                           intrinsic_value("binoryx_movss",
                                           {loc_op(vec_loc(dst_xmm, false)), src}));
                }
            } else {
                Operand v;
                if (!read_operand(op(1), dbl ? 8 : 4, v, cur_sp)) return false;
                assign(vec_loc(dst_xmm, false),
                       dbl ? v : loc_op(compute(Op::Cast, {v}, 8)));
                assign(vec_loc(dst_xmm, true), imm_op(0, 8));
            }
            return true;
        }
        Operand v = loc_op(vec_loc(src_xmm, false));
        if (!dbl) v = loc_op(compute(Op::Cast, {v}, 4));
        return write_operand(op(0), v, dbl ? 8 : 4, cur_sp);
    }
    static const char* kScalar[] = {"addss", "addsd", "subss", "subsd",
                                    "mulss", "mulsd", "divss", "divsd",
                                    "minss", "minsd", "maxss", "maxsd"};
    for (const char* name : kScalar) {
        if (mn != name) continue;
        const bool dbl = mn[5] == 'd';
        const int dst = xmm_index(op(0).reg);
        if (dst < 0) return false;
        Operand src;
        if (!scalar_src(op(1), dbl ? 8 : 4, src)) return false;
        const std::string helper = "binoryx_" + mn;
        assign(vec_loc(dst, false),
               intrinsic_value(helper.c_str(),
                               {loc_op(vec_loc(dst, false)), snapshot(src)}));
        return true;
    }
    if (mn == "sqrtss" || mn == "sqrtsd") {
        const bool dbl = mn == "sqrtsd";
        const int dst = xmm_index(op(0).reg);
        if (dst < 0) return false;
        Operand src;
        if (!scalar_src(op(1), dbl ? 8 : 4, src)) return false;
        if (dbl) {
            assign(vec_loc(dst, false),
                   intrinsic_value("binoryx_sqrtsd", {snapshot(src)}));
        } else {
            assign(vec_loc(dst, false),
                   intrinsic_value("binoryx_sqrtss",
                                   {loc_op(vec_loc(dst, false)), snapshot(src)}));
        }
        return true;
    }
    if (mn == "ucomiss" || mn == "ucomisd" || mn == "comiss" || mn == "comisd") {
        const bool dbl = mn.back() == 'd';
        const int dst = xmm_index(op(0).reg);
        if (dst < 0) return false;
        Operand src;
        if (!scalar_src(op(1), dbl ? 8 : 4, src)) return false;
        flags_ = FlagState{};
        flags_.valid = true;
        flags_.is_fcmp = true;
        flags_.fcmp_double = dbl;
        flags_.fa = snapshot(loc_op(vec_loc(dst, false)));
        flags_.fb = snapshot(src);
        flags_.width = 4;
        return true;
    }
    if (mn == "cvtsi2ss" || mn == "cvtsi2sd") {
        const int dst = xmm_index(op(0).reg);
        if (dst < 0) return false;
        Operand src;
        if (!read_operand(op(1), 4, src, cur_sp)) return false;
        Operand wide = loc_op(compute(Op::Cast, {snapshot(src)}, 8, true));
        if (mn == "cvtsi2ss") {
            assign(vec_loc(dst, false),
                   intrinsic_value("binoryx_cvtsi2ss",
                                   {loc_op(vec_loc(dst, false)), wide}));
        } else {
            assign(vec_loc(dst, false),
                   intrinsic_value("binoryx_cvtsi2sd", {wide}));
        }
        return true;
    }
    if (mn == "cvttss2si" || mn == "cvttsd2si" || mn == "cvtss2si" ||
        mn == "cvtsd2si") {
        Operand src;
        if (!scalar_src(op(1), mn.find("sd") != std::string::npos ? 8 : 4, src))
            return false;
        const std::string helper = "binoryx_" + mn;
        Operand r = intrinsic_value(helper.c_str(), {snapshot(src)});
        return write_operand(op(0), loc_op(compute(Op::Cast, {r}, 4)), 4, cur_sp);
    }
    if (mn == "cvtss2sd" || mn == "cvtsd2ss") {
        const int dst = xmm_index(op(0).reg);
        if (dst < 0) return false;
        Operand src;
        if (!scalar_src(op(1), mn == "cvtss2sd" ? 4 : 8, src)) return false;
        if (mn == "cvtss2sd") {
            assign(vec_loc(dst, false),
                   intrinsic_value("binoryx_cvtss2sd", {snapshot(src)}));
        } else {
            assign(vec_loc(dst, false),
                   intrinsic_value("binoryx_cvtsd2ss",
                                   {loc_op(vec_loc(dst, false)), snapshot(src)}));
        }
        return true;
    }
    if (mn == "xorps" || mn == "xorpd" || mn == "andps" || mn == "andpd" ||
        mn == "orps" || mn == "orpd" || mn == "pxor" || mn == "pand" ||
        mn == "pandn" || mn == "por") {
        const int dst = xmm_index(op(0).reg);
        if (dst < 0) return false;
        Operand lo, hi;
        if (!read128(op(1), lo, hi)) return false;
        lo = snapshot(lo);
        hi = snapshot(hi);
        const Op oper = (mn[0] == 'x' || mn == "pxor") ? Op::Xor
                        : (mn[0] == 'o' || mn == "por") ? Op::Or
                                                         : Op::And;
        for (int half = 0; half < 2; ++half) {
            Operand d = loc_op(vec_loc(dst, half != 0));
            Operand s = half ? hi : lo;
            Operand r;
            if (mn == "pandn")
                r = bin_op(Op::And, loc_op(compute(Op::Not, {d}, 8)), s, 8);
            else
                r = bin_op(oper, d, s, 8);
            assign(vec_loc(dst, half != 0), r);
        }
        return true;
    }
    static const std::pair<const char*, const char*> kPacked[] = {
        {"paddd", "binoryx_paddd"}, {"psubd", "binoryx_psubd"},
        {"paddb", "binoryx_paddb"}, {"psubb", "binoryx_psubb"},
        {"pcmpeqd", "binoryx_pcmpeqd"}, {"pcmpeqb", "binoryx_pcmpeqb"},
        {"pmullw", "binoryx_pmullw"}, {"pminub", "binoryx_pminub"},
        {"pmaxub", "binoryx_pmaxub"},
    };
    for (const auto& pk : kPacked) {
        if (mn != pk.first) continue;
        const int dst = xmm_index(op(0).reg);
        if (dst < 0) return false;
        Operand lo, hi;
        if (!read128(op(1), lo, hi)) return false;
        lo = snapshot(lo);
        hi = snapshot(hi);
        assign(vec_loc(dst, false),
               intrinsic_value(pk.second, {loc_op(vec_loc(dst, false)), lo}));
        assign(vec_loc(dst, true),
               intrinsic_value(pk.second, {loc_op(vec_loc(dst, true)), hi}));
        return true;
    }
    if (mn == "pshufd" || mn == "pshuflw" || mn == "pshufhw") {
        const int dst = xmm_index(op(0).reg);
        if (dst < 0 || x.op_count < 3) return false;
        Operand lo, hi;
        if (!read128(op(1), lo, hi)) return false;
        lo = snapshot(lo);
        hi = snapshot(hi);
        const Operand imm = imm_op(uint64_t(op(2).imm), 8);
        if (mn == "pshufd") {
            assign(vec_loc(dst, false),
                   intrinsic_value("binoryx_pshufd_lo", {lo, hi, imm}));
            assign(vec_loc(dst, true),
                   intrinsic_value("binoryx_pshufd_hi", {lo, hi, imm}));
        } else if (mn == "pshuflw") {
            assign(vec_loc(dst, false),
                   intrinsic_value("binoryx_pshuflw", {lo, imm}));
            assign(vec_loc(dst, true), hi);
        } else {
            assign(vec_loc(dst, false), lo);
            assign(vec_loc(dst, true),
                   intrinsic_value("binoryx_pshufhw", {hi, imm}));
        }
        return true;
    }
    if (mn == "psrld" || mn == "pslld" || mn == "psrad") {
        const int dst = xmm_index(op(0).reg);
        if (dst < 0) return false;
        Operand cnt;
        if (op(1).type == X86_OP_IMM) cnt = imm_op(uint64_t(op(1).imm), 8);
        else if (!scalar_src(op(1), 8, cnt)) return false;
        cnt = snapshot(cnt);
        const std::string helper = "binoryx_" + mn;
        assign(vec_loc(dst, false),
               intrinsic_value(helper.c_str(), {loc_op(vec_loc(dst, false)), cnt}));
        assign(vec_loc(dst, true),
               intrinsic_value(helper.c_str(), {loc_op(vec_loc(dst, true)), cnt}));
        return true;
    }
    if (mn == "packuswb" || mn.rfind("punpck", 0) == 0 ||
        mn.rfind("unpck", 0) == 0) {
        const int dst = xmm_index(op(0).reg);
        if (dst < 0) return false;
        Operand slo, shi;
        if (!read128(op(1), slo, shi)) return false;
        Operand dlo = snapshot(loc_op(vec_loc(dst, false)));
        Operand dhi = snapshot(loc_op(vec_loc(dst, true)));
        slo = snapshot(slo);
        shi = snapshot(shi);
        Operand rlo, rhi;
        if (mn == "packuswb") {
            rlo = intrinsic_value("binoryx_packuswb", {dlo, dhi});
            rhi = intrinsic_value("binoryx_packuswb", {slo, shi});
        } else if (mn == "punpcklbw" || mn == "punpckhbw" ||
                   mn == "punpcklwd" || mn == "punpckhwd") {
            const bool hi_half = mn[6] == 'h';
            const Operand a = hi_half ? dhi : dlo;
            const Operand b = hi_half ? shi : slo;
            const char* helper =
                mn.back() == 'w' && mn[7] == 'w' ? "binoryx_punpckwd"
                                                 : "binoryx_punpckbw";
            const uint64_t step = mn[7] == 'w' ? 2 : 4;
            rlo = intrinsic_value(helper, {a, b, imm_op(0, 8)});
            rhi = intrinsic_value(helper, {a, b, imm_op(step, 8)});
        } else if (mn == "punpckldq") {
            auto lane = [&](Operand v, int k) {
                return bin_op(Op::And,
                              bin_op(Op::Shr, v, imm_op(k * 32, 8), 8),
                              imm_op(0xffffffffull, 8), 8);
            };
            rlo = bin_op(Op::Or, lane(dlo, 0),
                         bin_op(Op::Shl, lane(slo, 0), imm_op(32, 8), 8), 8);
            rhi = bin_op(Op::Or, lane(dlo, 1),
                         bin_op(Op::Shl, lane(slo, 1), imm_op(32, 8), 8), 8);
        } else if (mn == "punpckhdq") {
            auto lane = [&](Operand v, int k) {
                return bin_op(Op::And,
                              bin_op(Op::Shr, v, imm_op(k * 32, 8), 8),
                              imm_op(0xffffffffull, 8), 8);
            };
            rlo = bin_op(Op::Or, lane(dhi, 0),
                         bin_op(Op::Shl, lane(shi, 0), imm_op(32, 8), 8), 8);
            rhi = bin_op(Op::Or, lane(dhi, 1),
                         bin_op(Op::Shl, lane(shi, 1), imm_op(32, 8), 8), 8);
        } else if (mn == "punpcklqdq" || mn == "unpcklpd") {
            rlo = dlo;
            rhi = slo;
        } else if (mn == "punpckhqdq" || mn == "unpckhpd") {
            rlo = dhi;
            rhi = shi;
        } else {
            return false;
        }
        assign(vec_loc(dst, false), rlo);
        assign(vec_loc(dst, true), rhi);
        return true;
    }
    if (mn == "pinsrw" || mn == "pextrw") {
        if (x.op_count < 3) return false;
        const uint64_t imm = uint64_t(op(2).imm) & 7;
        if (mn == "pinsrw") {
            const int dst = xmm_index(op(0).reg);
            if (dst < 0) return false;
            Operand v;
            if (!read_operand(op(1), 2, v, cur_sp)) return false;
            v = snapshot(v);
            const bool hi = imm >= 4;
            Operand cur = snapshot(loc_op(vec_loc(dst, hi)));
            const uint64_t sh = (imm & 3) * 16;
            Operand cleared = bin_op(
                Op::And, cur, imm_op(~(0xffffull << sh), 8), 8);
            Operand placed = bin_op(
                Op::Shl,
                bin_op(Op::And, loc_op(compute(Op::Cast, {v}, 8)),
                       imm_op(0xffff, 8), 8),
                imm_op(sh, 8), 8);
            assign(vec_loc(dst, hi), bin_op(Op::Or, cleared, placed, 8));
            return true;
        }
        const int src = xmm_index(op(1).reg);
        if (src < 0) return false;
        Operand cur = loc_op(vec_loc(src, imm >= 4));
        Operand word = bin_op(Op::And,
                              bin_op(Op::Shr, cur,
                                     imm_op((imm & 3) * 16, 8), 8),
                              imm_op(0xffff, 8), 8);
        return write_operand(op(0), loc_op(compute(Op::Cast, {word}, 4)), 4,
                             cur_sp);
    }
    if (mn == "movlps" || mn == "movhps" || mn == "movlhps" ||
        mn == "movhlps") {
        const int dst = op(0).type == X86_OP_REG ? xmm_index(op(0).reg) : -1;
        const int src = op(1).type == X86_OP_REG ? xmm_index(op(1).reg) : -1;
        if (mn == "movlhps") {
            if (dst < 0 || src < 0) return false;
            assign(vec_loc(dst, true), loc_op(vec_loc(src, false)));
            return true;
        }
        if (mn == "movhlps") {
            if (dst < 0 || src < 0) return false;
            assign(vec_loc(dst, false), loc_op(vec_loc(src, true)));
            return true;
        }
        const bool hi = mn == "movhps";
        if (dst >= 0) {
            Operand v;
            if (!read_operand(op(1), 8, v, cur_sp)) return false;
            assign(vec_loc(dst, hi), snapshot(v));
            return true;
        }
        if (src < 0) return false;
        return write_operand(op(0), loc_op(vec_loc(src, hi)), 8, cur_sp);
    }
    if (mn == "shufps" || mn == "shufpd") {
        const int dst = xmm_index(op(0).reg);
        if (dst < 0 || x.op_count < 3) return false;
        Operand slo, shi;
        if (!read128(op(1), slo, shi)) return false;
        Operand dlo = snapshot(loc_op(vec_loc(dst, false)));
        Operand dhi = snapshot(loc_op(vec_loc(dst, true)));
        slo = snapshot(slo);
        shi = snapshot(shi);
        const uint64_t imm = uint64_t(op(2).imm);
        if (mn == "shufpd") {
            assign(vec_loc(dst, false), (imm & 1) ? dhi : dlo);
            assign(vec_loc(dst, true), (imm & 2) ? shi : slo);
            return true;
        }
        auto lane32 = [&](Operand lo, Operand hi, int k) {
            Operand v = k < 2 ? lo : hi;
            return bin_op(Op::And,
                          bin_op(Op::Shr, v, imm_op((k & 1) * 32, 8), 8),
                          imm_op(0xffffffffull, 8), 8);
        };
        Operand rlo = bin_op(
            Op::Or, lane32(dlo, dhi, int(imm & 3)),
            bin_op(Op::Shl, lane32(dlo, dhi, int((imm >> 2) & 3)),
                   imm_op(32, 8), 8),
            8);
        Operand rhi = bin_op(
            Op::Or, lane32(slo, shi, int((imm >> 4) & 3)),
            bin_op(Op::Shl, lane32(slo, shi, int((imm >> 6) & 3)),
                   imm_op(32, 8), 8),
            8);
        assign(vec_loc(dst, false), rlo);
        assign(vec_loc(dst, true), rhi);
        return true;
    }
    if (mn == "stmxcsr" || mn == "ldmxcsr" || mn == "emms" || mn == "sfence" ||
        mn == "mfence" || mn == "lfence") {
        // Control/state instructions with no data flow in this model; the
        // rounding/denormal mode they set is not reconstructed.
        if (mn == "stmxcsr")
            return write_operand(op(0), imm_op(0x1f80), 4, cur_sp);
        return true;
    }
    // -----------------------------------------------------------------------
    // Remaining packed integer / shuffle / convert forms
    // -----------------------------------------------------------------------
    // Everything below is composed in the IR from lane extracts and the
    // scalar helpers that already exist, per 64-bit half. Compilers emit
    // these for vectorised loops, saturating arithmetic, shuffles and
    // packed conversions; one unmodelled instruction truncates the whole
    // block, so coverage here is what keeps an optimised loop readable.
    {
        const int di = op(0).type == X86_OP_REG ? xmm_index(op(0).reg) : -1;
        const bool dst_is_vec = di >= 0;
        auto imm8 = [](uint64_t v) { return Operand::make_imm(v, 8); };
        auto src1_lo = [&]() {
            return dst_is_vec ? loc_op(vec_loc(di, false)) : imm8(0);
        };
        auto src1_hi = [&]() {
            return dst_is_vec ? loc_op(vec_loc(di, true)) : imm8(0);
        };
        auto vec_write = [&](int, const Operand& lo, const Operand& hi) {
            return write128(op(0), snapshot(lo), snapshot(hi));
        };
        auto C = [&](Op o, std::vector<Operand> srcs) {
            return Operand::make_loc(compute(o, std::move(srcs), 8));
        };
        auto sel = [&](const Operand& c, const Operand& a, const Operand& b) {
            return C(Op::Select, {c, a, b});
        };
        // Lane `idx` of a 64-bit cell, zero- or sign-extended to 64 bits.
        auto lane = [&](const Operand& cell, int idx, int lane_bits,
                        bool sign) {
            Operand v = cell;
            if (idx * lane_bits)
                v = C(Op::Shr, {v, imm8(uint64_t(idx * lane_bits))});
            if (lane_bits >= 64) return v;
            if (sign) {
                v = C(Op::Shl, {v, imm8(uint64_t(64 - lane_bits))});
                v = Operand::make_loc(compute(Op::Sar,
                                              {v, imm8(uint64_t(64 - lane_bits))},
                                              8, true));
                return v;
            }
            return C(Op::And, {v, imm8((1ull << lane_bits) - 1ull)});
        };
        // Pack lane values (already masked to lane_bits) into one cell.
        auto pack = [&](const std::vector<Operand>& lanes, int lane_bits) {
            Operand acc = imm8(0);
            for (size_t i = 0; i < lanes.size(); ++i) {
                Operand v = C(Op::And,
                              {lanes[i], imm8(lane_bits >= 64
                                                  ? ~0ull
                                                  : ((1ull << lane_bits) - 1ull))});
                if (i * size_t(lane_bits))
                    v = C(Op::Shl, {v, imm8(uint64_t(i) * uint64_t(lane_bits))});
                acc = (i == 0) ? v : C(Op::Or, {acc, v});
            }
            return acc;
        };
        auto clamp_s = [&](const Operand& v, int64_t lo, int64_t hi) {
            Operand r = sel(Operand::make_loc(compute(
                                Op::Lt, {v, imm8(uint64_t(lo))}, 8, true)),
                            imm8(uint64_t(lo)), v);
            r = sel(Operand::make_loc(compute(
                        Op::Gt, {r, imm8(uint64_t(hi))}, 8, true)),
                    imm8(uint64_t(hi)), r);
            return r;
        };
        // Read the two source halves for a binary packed op.
        auto read_ab = [&](Operand& alo, Operand& ahi, Operand& blo,
                           Operand& bhi) {
            alo = src1_lo();
            ahi = src1_hi();
            return read128(op(1), blo, bhi);
        };

        // Half-register moves: movlps/movhps (and the pd spellings) load or
        // store one 64-bit half and merge the other; movlhps/movhlps move
        // a half between registers.
        if (mn == "movlps" || mn == "movhps" || mn == "movlpd" ||
            mn == "movhpd" || mn == "movlhps" || mn == "movhlps") {
            const bool high = mn == "movhps" || mn == "movhpd" ||
                              mn == "movhlps";
            if (dst_is_vec) {
                if (mn == "movlhps" || mn == "movhlps") {
                    Operand slo, shi;
                    if (!read128(op(1), slo, shi)) return false;
                    if (mn == "movlhps")
                        return vec_write(di, src1_lo(), slo);
                    return vec_write(di, shi, src1_hi());
                }
                Operand v;
                if (!read_operand(op(1), 8, v, cur_sp)) return false;
                return high ? vec_write(di, src1_lo(), v)
                            : vec_write(di, v, src1_hi());
            }
            int si = 0;
            if (x.op_count >= 2 && op(1).type == X86_OP_REG &&
                (si = xmm_index(op(1).reg)) >= 0) {
                Operand v = loc_op(vec_loc(si, high));
                return write_operand(op(0), v, 8, cur_sp);
            }
            return false;
        }
        if (mn == "movntss" || mn == "movntsd") {
            int si = 0;
            if (x.op_count >= 2 && op(1).type == X86_OP_REG &&
                (si = xmm_index(op(1).reg)) >= 0)
                return write_operand(
                    op(0), loc_op(vec_loc(si, false)),
                    mn == "movntsd" ? 8 : 4, cur_sp);
            return false;
        }
        // Duplicate-lane loads.
        if (mn == "movddup" || mn == "movsldup" || mn == "movshdup") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand slo, shi;
            if (op(1).type == X86_OP_MEM && mn == "movddup") {
                Operand v;
                if (!read_operand(op(1), 8, v, cur_sp)) return false;
                return vec_write(di, v, v);
            }
            if (!read128(op(1), slo, shi)) return false;
            if (mn == "movddup") return vec_write(di, slo, slo);
            auto dup = [&](const Operand& cell) {
                Operand l0 = lane(cell, mn == "movsldup" ? 0 : 1, 32, false);
                return pack({l0, l0}, 32);
            };
            return vec_write(di, dup(slo), dup(shi));
        }

        // Interleave the low/high float or double lanes.
        if (mn == "unpcklpd" || mn == "unpckhpd" || mn == "unpcklps" ||
            mn == "unpckhps") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            if (mn == "unpcklpd") return vec_write(di, alo, blo);
            if (mn == "unpckhpd") return vec_write(di, ahi, bhi);
            const bool high = mn == "unpckhps";
            Operand a = high ? ahi : alo;
            Operand b = high ? bhi : blo;
            return vec_write(
                di,
                pack({lane(a, 0, 32, false), lane(b, 0, 32, false)}, 32),
                pack({lane(a, 1, 32, false), lane(b, 1, 32, false)}, 32));
        }

        // Saturating packs: packsswb/packssdw (signed to signed),
        // packusdw (signed to unsigned). packuswb is handled above.
        if (mn == "packsswb" || mn == "packssdw" || mn == "packusdw") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            const int in_bits = mn == "packsswb" ? 16 : 32;
            const int out_bits = mn == "packsswb" ? 8 : 16;
            const int64_t lo = mn == "packusdw" ? 0 : -(1ll << (out_bits - 1));
            const int64_t hi = mn == "packusdw"
                                   ? ((1ll << out_bits) - 1)
                                   : ((1ll << (out_bits - 1)) - 1);
            auto pack_half = [&](const Operand& c0, const Operand& c1) {
                std::vector<Operand> lanes;
                const int per_cell = 64 / in_bits;
                for (int i = 0; i < per_cell; ++i)
                    lanes.push_back(clamp_s(lane(c0, i, in_bits, true), lo, hi));
                for (int i = 0; i < per_cell; ++i)
                    lanes.push_back(clamp_s(lane(c1, i, in_bits, true), lo, hi));
                return pack(lanes, out_bits);
            };
            Operand rlo = pack_half(alo, ahi);
            Operand rhi = pack_half(blo, bhi);
            return vec_write(di, rlo, rhi);
        }

        // Lane-wise integer arithmetic and compares beyond the helper set.
        {
            struct LaneSpec {
                const char* mn;
                int lane_bits;
                int kind;  // 0 add 1 sub 2 sat-add-s 3 sat-sub-s 4 sat-add-u
                           // 5 sat-sub-u 6 min-s 7 max-s 8 min-u 9 max-u
                           // 10 cmpeq 11 cmpgt-s 12 mulhi-s 13 mulhi-u
                           // 14 mullo 15 abs 16 sign
            };
            static const LaneSpec kSpecs[] = {
                {"paddw", 16, 0}, {"psubw", 16, 1}, {"paddq", 64, 0},
                {"psubq", 64, 1}, {"paddsb", 8, 2}, {"psubsb", 8, 3},
                {"paddsw", 16, 2}, {"psubsw", 16, 3}, {"paddusb", 8, 4},
                {"psubusb", 8, 5}, {"paddusw", 16, 4}, {"psubusw", 16, 5},
                {"pminsb", 8, 6}, {"pmaxsb", 8, 7}, {"pminsw", 16, 6},
                {"pmaxsw", 16, 7}, {"pminsd", 32, 6}, {"pmaxsd", 32, 7},
                {"pminuw", 16, 8}, {"pmaxuw", 16, 9}, {"pminud", 32, 8},
                {"pmaxud", 32, 9}, {"pcmpeqw", 16, 10}, {"pcmpeqq", 64, 10},
                {"pcmpgtb", 8, 11}, {"pcmpgtw", 16, 11}, {"pcmpgtd", 32, 11},
                {"pcmpgtq", 64, 11}, {"pmulhw", 16, 12}, {"pmulhuw", 16, 13},
                {"pmulld", 32, 14}, {"pabsb", 8, 15}, {"pabsw", 16, 15},
                {"pabsd", 32, 15}, {"psignb", 8, 16}, {"psignw", 16, 16},
                {"psignd", 32, 16},
            };
            for (const auto& sp : kSpecs) {
                if (mn != sp.mn) continue;
                if (!dst_is_vec || x.op_count < 2) return false;
                const bool unary = sp.kind == 15;
                Operand alo, ahi, blo, bhi;
                if (unary) {
                    if (!read128(op(1), alo, ahi))
                        return false;
                    blo = alo;
                    bhi = ahi;
                } else if (!read_ab(alo, ahi, blo, bhi)) {
                    return false;
                }
                const int lb = sp.lane_bits;
                const bool sgn_lane = sp.kind != 4 && sp.kind != 5 &&
                                      sp.kind != 8 && sp.kind != 9 &&
                                      sp.kind != 13;
                auto cell_op = [&](const Operand& a, const Operand& b) {
                    if (lb >= 64) {
                        switch (sp.kind) {
                            case 0: return C(Op::Add, {a, b});
                            case 1: return C(Op::Sub, {a, b});
                            case 10:
                                return sel(C(Op::Eq, {a, b}), imm8(~0ull),
                                           imm8(0));
                            case 11:
                                return sel(Operand::make_loc(compute(
                                               Op::Gt, {a, b}, 8, true)),
                                           imm8(~0ull), imm8(0));
                            default: return a;
                        }
                    }
                    std::vector<Operand> lanes;
                    for (int i = 0; i < 64 / lb; ++i) {
                        Operand av = lane(a, i, lb, sgn_lane);
                        Operand bv = lane(b, i, lb, sgn_lane);
                        Operand r;
                        const int64_t slo = -(1ll << (lb - 1));
                        const int64_t shi = (1ll << (lb - 1)) - 1;
                        const int64_t uhi = (1ll << lb) - 1;
                        switch (sp.kind) {
                            case 0: r = C(Op::Add, {av, bv}); break;
                            case 1: r = C(Op::Sub, {av, bv}); break;
                            case 2:
                                r = clamp_s(C(Op::Add, {av, bv}), slo, shi);
                                break;
                            case 3:
                                r = clamp_s(C(Op::Sub, {av, bv}), slo, shi);
                                break;
                            case 4:
                                r = clamp_s(C(Op::Add, {av, bv}), 0, uhi);
                                break;
                            case 5:
                                r = clamp_s(C(Op::Sub, {av, bv}), 0, uhi);
                                break;
                            case 6:
                                r = sel(Operand::make_loc(compute(
                                            Op::Lt, {av, bv}, 8, true)),
                                        av, bv);
                                break;
                            case 7:
                                r = sel(Operand::make_loc(compute(
                                            Op::Gt, {av, bv}, 8, true)),
                                        av, bv);
                                break;
                            case 8:
                                r = sel(C(Op::ULt, {av, bv}), av, bv);
                                break;
                            case 9:
                                r = sel(C(Op::UGt, {av, bv}), av, bv);
                                break;
                            case 10:
                                r = sel(C(Op::Eq, {av, bv}),
                                        imm8((1ull << lb) - 1ull), imm8(0));
                                break;
                            case 11:
                                r = sel(Operand::make_loc(compute(
                                            Op::Gt, {av, bv}, 8, true)),
                                        imm8((1ull << lb) - 1ull), imm8(0));
                                break;
                            case 12:
                            case 13:
                                r = C(Op::Shr,
                                      {C(Op::Mul, {av, bv}),
                                       imm8(uint64_t(lb))});
                                if (sp.kind == 12)
                                    r = Operand::make_loc(compute(
                                        Op::Sar,
                                        {C(Op::Mul, {av, bv}),
                                         imm8(uint64_t(lb))},
                                        8, true));
                                break;
                            case 14: r = C(Op::Mul, {av, bv}); break;
                            case 15:
                                r = sel(Operand::make_loc(compute(
                                            Op::Lt, {av, imm8(0)}, 8, true)),
                                        C(Op::Neg, {av}), av);
                                break;
                            case 16:
                                r = sel(Operand::make_loc(compute(
                                            Op::Lt, {bv, imm8(0)}, 8, true)),
                                        C(Op::Neg, {av}),
                                        sel(C(Op::Eq, {bv, imm8(0)}), imm8(0),
                                            av));
                                break;
                            default: r = av; break;
                        }
                        lanes.push_back(r);
                    }
                    return pack(lanes, lb);
                };
                Operand rlo = cell_op(alo, blo);
                Operand rhi = cell_op(ahi, bhi);
                return vec_write(di, rlo, rhi);
            }
        }

        // pmuldq: signed 32x32->64 on the low dword of each half.
        if (mn == "pmuldq") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            auto mul = [&](const Operand& a, const Operand& b) {
                return C(Op::Mul, {lane(a, 0, 32, true), lane(b, 0, 32, true)});
            };
            return vec_write(di, mul(alo, blo), mul(ahi, bhi));
        }
        // pmaddwd: pairwise signed 16x16 products summed into 32-bit lanes.
        // pmaddubsw: unsigned x signed bytes, pairwise, saturating to int16.
        if (mn == "pmaddwd" || mn == "pmaddubsw") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            const int lb = mn == "pmaddwd" ? 16 : 8;
            auto cell_op = [&](const Operand& a, const Operand& b) {
                std::vector<Operand> lanes;
                for (int i = 0; i < 64 / (lb * 2); ++i) {
                    Operand p0 = C(Op::Mul,
                                   {lane(a, 2 * i, lb, mn == "pmaddwd"),
                                    lane(b, 2 * i, lb, true)});
                    Operand p1 = C(Op::Mul,
                                   {lane(a, 2 * i + 1, lb, mn == "pmaddwd"),
                                    lane(b, 2 * i + 1, lb, true)});
                    Operand sum = C(Op::Add, {p0, p1});
                    if (mn == "pmaddubsw")
                        sum = clamp_s(sum, -32768, 32767);
                    lanes.push_back(sum);
                }
                return pack(lanes, lb * 2);
            };
            Operand rlo = cell_op(alo, blo);
            Operand rhi = cell_op(ahi, bhi);
            return vec_write(di, rlo, rhi);
        }
        // Horizontal adds/subtracts and the byte-difference sum.
        if (mn == "phaddw" || mn == "phaddd" || mn == "phsubw" ||
            mn == "phsubd" || mn == "psadbw") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            if (mn == "psadbw") {
                auto sad = [&](const Operand& a, const Operand& b) {
                    Operand acc = imm8(0);
                    for (int i = 0; i < 8; ++i) {
                        Operand av = lane(a, i, 8, false);
                        Operand bv = lane(b, i, 8, false);
                        Operand d = sel(C(Op::UGt, {av, bv}),
                                        C(Op::Sub, {av, bv}),
                                        C(Op::Sub, {bv, av}));
                        acc = C(Op::Add, {acc, d});
                    }
                    return acc;
                };
                return vec_write(di, sad(alo, blo), sad(ahi, bhi));
            }
            const int lb = (mn == "phaddw" || mn == "phsubw") ? 16 : 32;
            const bool sub = mn == "phsubw" || mn == "phsubd";
            auto horiz = [&](const Operand& a, const Operand& b) {
                std::vector<Operand> lanes;
                const int per = 64 / lb;
                for (int i = 0; i < per / 2; ++i) {
                    Operand x0 = lane(a, 2 * i, lb, true);
                    Operand x1 = lane(a, 2 * i + 1, lb, true);
                    lanes.push_back(sub ? C(Op::Sub, {x0, x1})
                                        : C(Op::Add, {x0, x1}));
                }
                for (int i = 0; i < per / 2; ++i) {
                    Operand x0 = lane(b, 2 * i, lb, true);
                    Operand x1 = lane(b, 2 * i + 1, lb, true);
                    lanes.push_back(sub ? C(Op::Sub, {x0, x1})
                                        : C(Op::Add, {x0, x1}));
                }
                return pack(lanes, lb);
            };
            Operand rlo = horiz(alo, blo);
            Operand rhi = horiz(ahi, bhi);
            return vec_write(di, rlo, rhi);
        }

        // Lane shifts by immediate or by the low 64 bits of a register, and
        // the whole-register byte shifts.
        if (mn == "psrlw" || mn == "psllw" || mn == "psraw" ||
            mn == "psrlq" || mn == "psllq" || mn == "psrldq" ||
            mn == "pslldq") {
            if (!dst_is_vec || x.op_count < 2) return false;
            if (mn == "psrldq" || mn == "pslldq") {
                Operand slo, shi;
                if (!read128(op(1), slo, shi)) return false;
                const uint64_t n =
                    x.op_count >= 3 ? uint64_t(op(x.op_count - 1).imm) : 0;
                if (n >= 16) return vec_write(di, imm8(0), imm8(0));
                if (n == 0) return vec_write(di, slo, shi);
                const uint64_t sh = n * 8;
                if (mn == "psrldq") {
                    Operand lo = n >= 8
                                     ? C(Op::Shr, {shi, imm8(sh - 64)})
                                     : C(Op::Or,
                                         {C(Op::Shr, {slo, imm8(sh)}),
                                          C(Op::Shl, {shi, imm8(64 - sh)})});
                    Operand hi = n >= 8 ? imm8(0) : C(Op::Shr, {shi, imm8(sh)});
                    return vec_write(di, lo, hi);
                }
                Operand hi = n >= 8
                                 ? C(Op::Shl, {slo, imm8(sh - 64)})
                                 : C(Op::Or,
                                     {C(Op::Shl, {shi, imm8(sh)}),
                                      C(Op::Shr, {slo, imm8(64 - sh)})});
                Operand lo = n >= 8 ? imm8(0) : C(Op::Shl, {slo, imm8(sh)});
                return vec_write(di, lo, hi);
            }
            Operand slo, shi, count;
            if (false) {
                if (!read128(op(1), slo, shi)) return false;
                if (op(2).type == X86_OP_IMM)
                    count = imm8(uint64_t(op(2).imm));
                else if (!scalar_src(op(2), 8, count))
                    return false;
            } else if (x.op_count >= 3) {
                if (!read128(op(1), slo, shi)) return false;
                count = imm8(uint64_t(op(2).imm));
            } else if (op(1).type == X86_OP_IMM) {
                slo = src1_lo();
                shi = src1_hi();
                count = imm8(uint64_t(op(1).imm));
            } else {
                slo = src1_lo();
                shi = src1_hi();
                if (!scalar_src(op(1), 8, count)) return false;
            }
            const int lb = (mn == "psrlq" || mn == "psllq") ? 64 : 16;
            const bool left = mn == "psllw" || mn == "psllq";
            const bool arith = mn == "psraw";
            Operand amt = sel(C(Op::UGe, {count, imm8(uint64_t(lb))}),
                              imm8(uint64_t(lb - 1)), count);
            auto cell_op = [&](const Operand& cell) {
                if (lb >= 64) {
                    Operand shifted = C(left ? Op::Shl : Op::Shr, {cell, amt});
                    return sel(C(Op::UGe, {count, imm8(64)}), imm8(0),
                               shifted);
                }
                std::vector<Operand> lanes;
                for (int i = 0; i < 64 / lb; ++i) {
                    Operand v = lane(cell, i, lb, arith);
                    Operand shifted;
                    if (left)
                        shifted = C(Op::Shl, {v, amt});
                    else if (arith)
                        shifted = Operand::make_loc(
                            compute(Op::Sar, {v, amt}, 8, true));
                    else
                        shifted = C(Op::Shr, {v, amt});
                    Operand fill = arith
                                       ? Operand::make_loc(compute(
                                             Op::Sar,
                                             {v, imm8(uint64_t(lb - 1))}, 8,
                                             true))
                                       : imm8(0);
                    lanes.push_back(sel(
                        C(Op::UGe, {count, imm8(uint64_t(lb))}), fill,
                        shifted));
                }
                return pack(lanes, lb);
            };
            Operand rlo = cell_op(slo);
            Operand rhi = cell_op(shi);
            return vec_write(di, rlo, rhi);
        }

        // Sign-bit masks to a general register.
        if (mn == "pmovmskb" || mn == "movmskps" || mn == "movmskpd") {
            int si = 0;
            if (x.op_count < 2 || op(1).type != X86_OP_REG ||
                (si = xmm_index(op(1).reg)) < 0)
                return false;
            Operand lo = loc_op(vec_loc(si, false));
            Operand hi = loc_op(vec_loc(si, true));
            const int lb = mn == "pmovmskb" ? 8 : mn == "movmskps" ? 32 : 64;
            Operand acc = imm8(0);
            int bit = 0;
            for (int half = 0; half < 2; ++half) {
                Operand cell = half ? hi : lo;
                for (int i = 0; i < 64 / lb; ++i, ++bit) {
                    Operand sign = C(Op::And,
                                     {C(Op::Shr,
                                        {cell, imm8(uint64_t(i * lb + lb - 1))}),
                                      imm8(1)});
                    if (bit) sign = C(Op::Shl, {sign, imm8(uint64_t(bit))});
                    acc = bit == 0 ? sign : C(Op::Or, {acc, sign});
                }
            }
            return write_operand(op(0), acc, 4, cur_sp);
        }

        // Lane insert/extract.
        if (mn == "pinsrw" || mn == "pinsrb" || mn == "pinsrd" ||
            mn == "pinsrq" || mn == "pextrw" || mn == "pextrb" ||
            mn == "pextrd" || mn == "pextrq" || mn == "extractps" ||
            mn == "insertps") {
            const int lb = mn == "pinsrw" || mn == "pextrw"   ? 16
                           : mn == "pinsrb" || mn == "pextrb" ? 8
                           : mn == "pinsrq" || mn == "pextrq" ? 64
                                                                  : 32;
            const uint64_t imm =
                x.op_count >= 3 ? uint64_t(op(x.op_count - 1).imm) : 0;
            if (mn == "insertps") {
                if (!dst_is_vec || x.op_count < 3) return false;
                Operand slo, shi;
                const int src_lane = int((imm >> 6) & 3);
                const int dst_lane = int((imm >> 4) & 3);
                Operand val;
                if (op(1).type == X86_OP_MEM) {
                    // The memory form supplies one dword, not a register.
                    if (!read_operand(op(1), 4, val, cur_sp))
                        return false;
                    val = Operand::make_loc(compute(Op::Cast, {val}, 8));
                } else {
                    if (!read128(op(1), slo, shi))
                        return false;
                    val = lane(src_lane < 2 ? slo : shi, src_lane & 1, 32,
                               false);
                }
                std::vector<Operand> lanes;
                for (int i = 0; i < 4; ++i) {
                    Operand cur = lane(i < 2 ? src1_lo() : src1_hi(), i & 1,
                                       32, false);
                    if (i == dst_lane) cur = val;
                    if (imm & (1ull << i)) cur = imm8(0);
                    lanes.push_back(cur);
                }
                return vec_write(di, pack({lanes[0], lanes[1]}, 32),
                                 pack({lanes[2], lanes[3]}, 32));
            }
            if (dst_is_vec) {
                // pinsr*: source is a GPR or memory lane.
                Operand v;
                if (!read_operand(op(1), uint8_t(lb / 8), v, cur_sp))
                    return false;
                const int idx = int(imm & uint64_t(128 / lb - 1));
                std::vector<Operand> lanes;
                for (int i = 0; i < 128 / lb; ++i) {
                    Operand cur = lane(i * lb < 64 ? src1_lo() : src1_hi(),
                                       (i * lb / lb) & (64 / lb - 1), lb, false);
                    if (i == idx)
                        cur = C(Op::And,
                                {Operand::make_loc(compute(Op::Cast, {v}, 8)),
                                 imm8(lb >= 64 ? ~0ull
                                               : ((1ull << lb) - 1ull))});
                    lanes.push_back(cur);
                }
                const int per = 64 / lb;
                return vec_write(
                    di,
                    pack(std::vector<Operand>(lanes.begin(),
                                              lanes.begin() + per),
                         lb),
                    pack(std::vector<Operand>(lanes.begin() + per, lanes.end()),
                         lb));
            }
            int si = 0;
            if (x.op_count < 2 || op(1).type != X86_OP_REG ||
                (si = xmm_index(op(1).reg)) < 0)
                return false;
            const int idx = int(imm & uint64_t(128 / lb - 1));
            Operand cell = loc_op(vec_loc(si, idx * lb >= 64));
            Operand v = lane(cell, idx & (64 / lb - 1), lb, false);
            const uint8_t dw = op(0).type == X86_OP_REG && lb < 32
                                   ? uint8_t(4)
                                   : uint8_t(lb / 8);
            return write_operand(op(0), v, dw, cur_sp);
        }

        // Packed float/int conversions, composed from the scalar helpers.
        if (mn == "cvttpd2dq" || mn == "cvtpd2dq" || mn == "cvtdq2pd" ||
            mn == "cvtps2dq" || mn == "cvttps2dq" || mn == "cvtdq2ps" ||
            mn == "cvtpd2ps" || mn == "cvtps2pd") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand slo, shi;
            if (!read128(op(1), slo, shi)) return false;
            auto helper = [&](const char* name, const Operand& a) {
                return intrinsic_value(name, {a});
            };
            if (mn == "cvttpd2dq" || mn == "cvtpd2dq") {
                const char* h = mn == "cvttpd2dq" ? "binoryx_cvttsd2si"
                                                     : "binoryx_cvtsd2si";
                return vec_write(di,
                                 pack({helper(h, slo), helper(h, shi)}, 32),
                                 imm8(0));
            }
            if (mn == "cvtdq2pd") {
                return vec_write(
                    di, helper("binoryx_cvtsi2sd", lane(slo, 0, 32, true)),
                    helper("binoryx_cvtsi2sd", lane(slo, 1, 32, true)));
            }
            if (mn == "cvtps2dq" || mn == "cvttps2dq") {
                const char* h = mn == "cvttps2dq" ? "binoryx_cvttss2si"
                                                    : "binoryx_cvtss2si";
                std::vector<Operand> lanes;
                for (int i = 0; i < 4; ++i)
                    lanes.push_back(helper(
                        h, lane(i < 2 ? slo : shi, i & 1, 32, false)));
                return vec_write(di, pack({lanes[0], lanes[1]}, 32),
                                 pack({lanes[2], lanes[3]}, 32));
            }
            if (mn == "cvtdq2ps") {
                std::vector<Operand> lanes;
                for (int i = 0; i < 4; ++i) {
                    Operand v = lane(i < 2 ? slo : shi, i & 1, 32, true);
                    lanes.push_back(intrinsic_value("binoryx_cvtsi2ss", {imm8(0), v}));
                }
                return vec_write(di, pack({lanes[0], lanes[1]}, 32),
                                 pack({lanes[2], lanes[3]}, 32));
            }
            if (mn == "cvtpd2ps") {
                Operand f0 = intrinsic_value("binoryx_cvtsd2ss", {imm8(0), slo});
                Operand f1 = intrinsic_value("binoryx_cvtsd2ss", {imm8(0), shi});
                return vec_write(di, pack({f0, f1}, 32), imm8(0));
            }
            // cvtps2pd
            return vec_write(
                di, helper("binoryx_cvtss2sd", lane(slo, 0, 32, false)),
                helper("binoryx_cvtss2sd", lane(slo, 1, 32, false)));
        }

        // Blends: immediate lane select, and the sign-mask forms.
        if (mn == "pblendw" || mn == "blendps" || mn == "blendpd" ||
            mn == "pblendvb" || mn == "blendvps" || mn == "blendvpd") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            const int lb = mn == "pblendw" || mn == "pblendvb"   ? 8
                           : mn == "blendpd" || mn == "blendvpd" ? 64
                                                                     : 32;
            const int sel_bits = mn == "pblendw" ? 16 : lb;
            Operand mlo, mhi;
            uint64_t imm = 0;
            const bool mask_form = mn == "pblendvb" || mn == "blendvps" ||
                                   mn == "blendvpd";
            if (mask_form) {
                if (x.op_count >= 4) {
                    if (!read128(op(3), mlo, mhi)) return false;
                } else {
                    mlo = loc_op(vec_loc(0, false));
                    mhi = loc_op(vec_loc(0, true));
                }
            } else {
                imm = x.op_count >= 3 ? uint64_t(op(x.op_count - 1).imm) : 0;
            }
            auto cell_op = [&](const Operand& a, const Operand& b,
                               const Operand& m, int half) {
                std::vector<Operand> lanes;
                for (int i = 0; i < 64 / sel_bits; ++i) {
                    Operand av = lane(a, i, sel_bits, false);
                    Operand bv = lane(b, i, sel_bits, false);
                    Operand take;
                    if (mask_form) {
                        // The sign bit of the corresponding mask lane.
                        Operand mv = lane(m, i, sel_bits, false);
                        take = C(Op::Shr, {mv, imm8(uint64_t(sel_bits - 1))});
                    } else {
                        const int idx = half * (64 / sel_bits) + i;
                        take = imm8((imm >> idx) & 1ull);
                    }
                    lanes.push_back(sel(take, bv, av));
                }
                return pack(lanes, sel_bits);
            };
            Operand rlo = cell_op(alo, blo, mlo, 0);
            Operand rhi = cell_op(ahi, bhi, mhi, 1);
            return vec_write(di, rlo, rhi);
        }

        // ptest: ZF = (dst & src) == 0, CF = (~dst & src) == 0.
        if (mn == "ptest") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            Operand both = C(Op::Or, {C(Op::And, {alo, blo}),
                                      C(Op::And, {ahi, bhi})});
            Operand inv = C(Op::Or,
                            {C(Op::And, {C(Op::Not, {alo}), blo}),
                             C(Op::And, {C(Op::Not, {ahi}), bhi})});
            Operand zr = sel(C(Op::Eq, {both, imm8(0)}), imm8(0), imm8(1));
            Operand cf = C(Op::Eq, {inv, imm8(0)});
            flags_.valid = true;
            flags_.is_fcmp = false;
            flags_.kind = FlagState::Kind::Explicit;
            flags_.a = zr;
            flags_.b = imm8(0);
            flags_.result = zr;
            flags_.has_result = true;
            flags_.has_ordered = false;
            flags_.width = 4;
            flags_.carry = loc_op(compute(Op::Cast, {cf}, 4));
            flags_.has_carry = true;
            flags_.has_ovf = false;
            return true;
        }

        // pshufb: byte shuffle under a mask; a set high bit zeroes the byte.
        if (mn == "pshufb") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            std::vector<Operand> src_bytes;
            for (int i = 0; i < 16; ++i)
                src_bytes.push_back(
                    lane(i < 8 ? alo : ahi, i & 7, 8, false));
            auto cell_op = [&](const Operand& m) {
                std::vector<Operand> lanes;
                for (int i = 0; i < 8; ++i) {
                    Operand mv = lane(m, i, 8, false);
                    Operand idx = C(Op::And, {mv, imm8(15)});
                    Operand r = src_bytes[15];
                    for (int k = 14; k >= 0; --k)
                        r = sel(C(Op::Eq, {idx, imm8(uint64_t(k))}),
                                src_bytes[size_t(k)], r);
                    r = sel(C(Op::And, {mv, imm8(0x80)}), imm8(0), r);
                    lanes.push_back(r);
                }
                return pack(lanes, 8);
            };
            Operand rlo = cell_op(blo);
            Operand rhi = cell_op(bhi);
            return vec_write(di, rlo, rhi);
        }

        // Sign/zero-extending lane widening (pmovsx*/pmovzx*).
        if (mn.rfind("pmovsx", 0) == 0 || mn.rfind("pmovzx", 0) == 0) {
            if (!dst_is_vec || x.op_count < 2) return false;
            const bool sign = mn[4] == 's';
            const std::string shape = mn.substr(6);
            int in_bits = 0, out_bits = 0;
            if (shape == "bw") { in_bits = 8; out_bits = 16; }
            else if (shape == "bd") { in_bits = 8; out_bits = 32; }
            else if (shape == "bq") { in_bits = 8; out_bits = 64; }
            else if (shape == "wd") { in_bits = 16; out_bits = 32; }
            else if (shape == "wq") { in_bits = 16; out_bits = 64; }
            else if (shape == "dq") { in_bits = 32; out_bits = 64; }
            else return false;
            Operand slo, shi;
            if (op(1).type == X86_OP_MEM) {
                // The memory form reads only the low lanes it widens.
                const uint8_t bytes =
                    uint8_t((128 / out_bits) * in_bits / 8);
                Operand v;
                if (!read_operand(op(1), bytes, v, cur_sp))
                    return false;
                slo = Operand::make_loc(compute(Op::Cast, {v}, 8));
                shi = imm8(0);
            } else if (!read128(op(1), slo, shi)) {
                return false;
            }
            std::vector<Operand> lanes;
            const int count = 128 / out_bits;
            for (int i = 0; i < count; ++i)
                lanes.push_back(lane(slo, i, in_bits, sign));
            const int per = 64 / out_bits;
            return vec_write(
                di,
                pack(std::vector<Operand>(lanes.begin(), lanes.begin() + per),
                     out_bits),
                pack(std::vector<Operand>(lanes.begin() + per, lanes.end()),
                     out_bits));
        }
    }

    return false;
}

// ---------------------------------------------------------------------------
// x87 (the float/double ABI of 32-bit Windows)
// ---------------------------------------------------------------------------
bool X86_32Lifter::lift_x87(const cs_insn& ins, int64_t cur_sp) {
    const cs_x86& x = ins.detail->x86;
    std::string mn = ins.mnemonic;
    // Capstone spells the popping compares fcompi/fucompi.
    if (mn == "fcompi") mn = "fcomip";
    else if (mn == "fucompi") mn = "fucomip";
    auto op = [&](int i) -> const cs_x86_op& { return x.operands[i]; };
    auto st_index = [&](const cs_x86_op& o) {
        if (o.type == X86_OP_REG && o.reg >= X86_REG_ST0 && o.reg <= X86_REG_ST7)
            return int(o.reg - X86_REG_ST0);
        return -1;
    };
    auto st = [&](int i, Operand& out) {
        if (i < 0 || size_t(i) >= x87_.size()) {
            if (i == 0 && have_last_call_result_) {
                out = last_call_result_;
                return true;
            }
            mark_incomplete("x87 stack underflow in '" + mn + "'", here());
            return false;
        }
        out = x87_[x87_.size() - 1 - size_t(i)];
        return true;
    };
    auto push = [&](Operand v) { x87_.push_back(snapshot(v)); };
    // 80-bit long double <-> double bit pattern, computed in the IR (there
    // is no 80-bit helper in the codegen table). On i386 this is the native
    // long double, so fldt/fstpt are ordinary code, not an edge case.
    // Normal/inf/nan/zero are exact; ld->double rounds to nearest-even,
    // double denormals flush through the denormal path, ld denormals flush
    // to signed zero, and a denormal double stored with fstpt gets an
    // unnormal ld encoding (named limits, same as the x86-64 lifter).
    auto bin8 = [&](Op o, Operand a, Operand b, bool sgn = false) {
        return bin_op(o, a, b, 8, sgn);
    };
    auto imm8 = [&](uint64_t v) { return imm_op(v, 8); };
    auto sel8 = [&](Operand c, Operand a, Operand b) {
        return loc_op(compute(Op::Select, {c, a, b}, 8));
    };
    auto ld_to_double = [&](Operand mant, Operand se) {
        const Operand sign = bin8(Op::Shl, bin8(Op::Shr, se, imm8(15)), imm8(63));
        const Operand exp = bin8(Op::And, se, imm8(0x7fff));
        const Operand frac =
            bin8(Op::And, bin8(Op::Shr, mant, imm8(11)),
                 imm8(0x000fffffffffffffull));
        const Operand dropped = bin8(Op::And, mant, imm8(0x7ff));
        const Operand round = bin8(
            Op::Or, bin8(Op::UGt, dropped, imm8(0x400)),
            bin8(Op::And, bin8(Op::Eq, dropped, imm8(0x400)),
                 bin8(Op::And, frac, imm8(1))));
        const Operand frac_r = bin8(Op::Add, frac, round);
        const Operand carry = bin8(Op::Shr, frac_r, imm8(52));
        const Operand e = bin8(Op::Sub, exp, imm8(15360));
        const Operand normal = bin8(
            Op::Or, sign,
            bin8(Op::Or, bin8(Op::Shl, bin8(Op::Add, e, carry), imm8(52)),
                 bin8(Op::And, frac_r, imm8(0x000fffffffffffffull))));
        const Operand shift =
            sel8(bin8(Op::Lt, e, imm8(uint64_t(-60)), true), imm8(63),
                 bin8(Op::Sub, imm8(12), e));
        const Operand denorm = bin8(Op::Or, sign, bin8(Op::Shr, mant, shift));
        const Operand inf = bin8(Op::Or, sign, imm8(0x7ff0000000000000ull));
        const Operand nan_inf = bin8(Op::Or, inf, frac);
        Operand r = sel8(bin8(Op::Le, e, imm8(0), true), denorm, normal);
        r = sel8(bin8(Op::Ge, e, imm8(0x7ff), true), inf, r);
        r = sel8(bin8(Op::Eq, exp, imm8(0)), sign, r);
        r = sel8(bin8(Op::Eq, exp, imm8(0x7fff)), nan_inf, r);
        return r;
    };
    auto double_to_ld = [&](Operand v, Operand& mant, Operand& se) {
        const Operand sign = bin8(Op::Shr, v, imm8(63));
        const Operand dexp =
            bin8(Op::And, bin8(Op::Shr, v, imm8(52)), imm8(0x7ff));
        const Operand dfrac = bin8(Op::And, v, imm8(0x000fffffffffffffull));
        const Operand is_special = bin8(Op::Eq, dexp, imm8(0x7ff));
        const Operand is_zero = bin8(Op::And, bin8(Op::Eq, dexp, imm8(0)),
                                     bin8(Op::Eq, dfrac, imm8(0)));
        const Operand is_denorm = bin8(Op::And, bin8(Op::Eq, dexp, imm8(0)),
                                       bin8(Op::Ne, dfrac, imm8(0)));
        mant = bin8(Op::Or, imm8(0x8000000000000000ull),
                    bin8(Op::Shl, dfrac, imm8(11)));
        mant = sel8(is_denorm, bin8(Op::Shl, dfrac, imm8(12)), mant);
        mant = sel8(is_zero, imm8(0), mant);
        se = bin8(Op::Or, bin8(Op::Shl, sign, imm8(15)),
                  bin8(Op::Add, dexp, imm8(15360)));
        se = sel8(is_denorm,
                  bin8(Op::Or, bin8(Op::Shl, sign, imm8(15)), imm8(15360)), se);
        se = sel8(is_special,
                  bin8(Op::Or, bin8(Op::Shl, sign, imm8(15)), imm8(0x7fff)), se);
        se = sel8(is_zero, bin8(Op::Shl, sign, imm8(15)), se);
    };

    if (mn == "fld" || mn == "fild") {
        if (x.op_count >= 1 && st_index(op(0)) >= 0) {
            Operand v;
            if (!st(st_index(op(0)), v)) return false;
            push(v);
            return true;
        }
        const uint8_t mw = op(0).size ? uint8_t(op(0).size) : 4;
        if (mn == "fld" && mw == 10) {
            // fldt: 64-bit mantissa at [addr], sign/exponent at [addr+8].
            cs_x86_op lo = op(0), hi = op(0);
            lo.size = 8;
            hi.size = 2;
            hi.mem.disp = op(0).mem.disp + 8;
            Operand mant, se;
            if (!read_operand(lo, 8, mant, cur_sp) ||
                !read_operand(hi, 2, se, cur_sp))
                return false;
            se = loc_op(compute(Op::Cast, {snapshot(se)}, 8));
            push(ld_to_double(snapshot(mant), se));
            return true;
        }
        Operand v;
        if (!read_operand(op(0), mw, v, cur_sp)) return false;
        if (mn == "fld" && mw == 4) {
            push(intrinsic_value("binoryx_cvtss2sd", {snapshot(v)}));
        } else if (mn == "fld" && mw == 8) {
            push(v);
        } else if (mn == "fild" && mw <= 4) {
            Operand wide = loc_op(compute(Op::Cast, {snapshot(v)}, 8, true));
            push(intrinsic_value("binoryx_cvtsi2sd", {wide}));
        } else if (mn == "fild" && mw == 8) {
            push(intrinsic_value("binoryx_cvtsi2sd", {snapshot(v)}));
        } else {
            mark_incomplete("x87 80-bit load not modelled", here());
            return false;
        }
        return true;
    }
    if (mn == "fld1") { push(imm_op(0x3ff0000000000000ull, 8)); return true; }
    if (mn == "fldz") { push(imm_op(0, 8)); return true; }
    if (mn == "fldpi") { push(imm_op(0x400921fb54442d18ull, 8)); return true; }
    if (mn == "fldl2e") { push(imm_op(0x3ff71547652b82feull, 8)); return true; }
    if (mn == "fldl2t") { push(imm_op(0x400a934f0979a371ull, 8)); return true; }
    if (mn == "fldlg2") { push(imm_op(0x3fd34413509f79ffull, 8)); return true; }
    if (mn == "fldln2") { push(imm_op(0x3fe62e42fefa39efull, 8)); return true; }
    if (mn == "fst" || mn == "fstp" || mn == "fist" || mn == "fistp" ||
        mn == "fisttp") {
        Operand v;
        if (!st(0, v)) return false;
        const bool pop = mn.back() == 'p';
        if (x.op_count >= 1 && st_index(op(0)) >= 0) {
            const int i = st_index(op(0));
            if (size_t(i) < x87_.size())
                x87_[x87_.size() - 1 - size_t(i)] = snapshot(v);
        } else {
            const uint8_t mw = op(0).size ? uint8_t(op(0).size) : 4;
            if ((mn == "fst" || mn == "fstp") && mw == 10) {
                // fstpt: mantissa at [addr], sign/exponent at [addr+8].
                Operand mant, se;
                double_to_ld(v, mant, se);
                cs_x86_op lo = op(0), hi = op(0);
                lo.size = 8;
                hi.size = 2;
                hi.mem.disp = op(0).mem.disp + 8;
                if (!write_operand(lo, mant, 8, cur_sp) ||
                    !write_operand(hi, loc_op(compute(Op::Cast, {se}, 2)), 2,
                                   cur_sp))
                    return false;
                if (pop && !x87_.empty()) x87_.pop_back();
                return true;
            }
            Operand out;
            uint8_t ow = mw;
            if (mn == "fst" || mn == "fstp") {
                if (mw == 4) {
                    out = loc_op(compute(
                        Op::Cast,
                        {intrinsic_value("binoryx_cvtsd2ss", {imm_op(0, 8), v})},
                        4));
                } else if (mw == 8) {
                    out = v;
                } else {
                    mark_incomplete("x87 80-bit store not modelled", here());
                    return false;
                }
            } else {
                const char* helper =
                    mn == "fisttp" ? "binoryx_cvttsd2si" : "binoryx_cvtsd2si";
                out = loc_op(compute(Op::Cast, {intrinsic_value(helper, {v})},
                                     mw));
                ow = mw;
            }
            if (!write_operand(op(0), out, ow, cur_sp)) return false;
        }
        if (pop && !x87_.empty()) x87_.pop_back();
        return true;
    }
    // Arithmetic: fadd/fsub/fsubr/fmul/fdiv/fdivr, with p (pop) forms and
    // st(i),st(0) / st(0),st(i) / memory operand shapes.
    {
        std::string base = mn;
        bool pop = false;
        if (base.size() > 1 && base.back() == 'p' &&
            (base.rfind("fadd", 0) == 0 || base.rfind("fsub", 0) == 0 ||
             base.rfind("fmul", 0) == 0 || base.rfind("fdiv", 0) == 0 ||
             base.rfind("fiadd", 0) == 0 || base.rfind("fisub", 0) == 0 ||
             base.rfind("fimul", 0) == 0 || base.rfind("fidiv", 0) == 0)) {
            pop = true;
            base.pop_back();
        }
        static const std::pair<const char*, const char*> kArith[] = {
            {"fadd", "binoryx_addsd"}, {"fsub", "binoryx_subsd"},
            {"fmul", "binoryx_mulsd"}, {"fdiv", "binoryx_divsd"},
        };
        for (const auto& ar : kArith) {
            const std::string fi = std::string("fi") + (ar.first + 1);
            const bool is_fi = base == fi || base == fi + "r";
            const bool rev = base == std::string(ar.first) + "r" || base == fi + "r";
            if (base != ar.first && base != std::string(ar.first) + "r" && !is_fi)
                continue;
            int dst_i = 0;
            Operand src;
            if (x.op_count == 0) {
                dst_i = 1;
                if (!st(0, src)) return false;
                pop = true;
            } else if (x.op_count == 2 && st_index(op(0)) >= 0) {
                dst_i = st_index(op(0));
                if (!st(st_index(op(1)), src)) return false;
            } else if (x.op_count == 1 && st_index(op(0)) >= 0) {
                if (pop) {
                    // faddp st(i): st(i) += st(0), then pop. The single
                    // explicit operand is the destination, not the source;
                    // treating it as source and popping discards the result.
                    dst_i = st_index(op(0));
                    if (!st(0, src)) return false;
                } else if (!st(st_index(op(0)), src)) return false;
            } else {
                const uint8_t mw = op(0).size ? uint8_t(op(0).size) : 4;
                Operand v;
                if (!read_operand(op(0), mw, v, cur_sp)) return false;
                if (is_fi) {
                    Operand wide =
                        mw <= 4
                            ? loc_op(compute(Op::Cast, {snapshot(v)}, 8, true))
                            : snapshot(v);
                    src = intrinsic_value("binoryx_cvtsi2sd", {wide});
                } else {
                    src = mw == 4
                              ? intrinsic_value("binoryx_cvtss2sd", {snapshot(v)})
                              : v;
                }
            }
            Operand dst;
            if (!st(dst_i, dst)) return false;
            Operand r = rev ? intrinsic_value(ar.second, {src, dst})
                            : intrinsic_value(ar.second, {dst, src});
            if (size_t(dst_i) < x87_.size())
                x87_[x87_.size() - 1 - size_t(dst_i)] = snapshot(r);
            if (pop && !x87_.empty()) x87_.pop_back();
            return true;
        }
    }
    if (mn == "fchs" || mn == "fabs" || mn == "fsqrt") {
        Operand v;
        if (!st(0, v)) return false;
        Operand r = mn == "fchs"
                        ? bin_op(Op::Xor, v, imm_op(0x8000000000000000ull, 8), 8)
                    : mn == "fabs"
                        ? bin_op(Op::And, v, imm_op(0x7fffffffffffffffull, 8), 8)
                        : intrinsic_value("binoryx_sqrtsd", {v});
        if (!x87_.empty()) x87_.back() = snapshot(r);
        return true;
    }
    if (mn == "fxch") {
        const int i = x.op_count >= 1 ? st_index(op(0)) : 1;
        Operand a, b;
        if (!st(0, a) || !st(i, b)) return false;
        if (!x87_.empty()) {
            x87_.back() = snapshot(b);
            x87_[x87_.size() - 1 - size_t(i)] = snapshot(a);
        }
        return true;
    }
    if (mn == "ffree" || mn == "ffreep") {
        if (mn == "ffreep" && !x87_.empty()) x87_.pop_back();
        return true;
    }
    if (mn.rfind("fcmov", 0) == 0) {
        const int cc = cc_from_suffix(mn.substr(5));
        Operand cond, src, dst;
        if (cc < 0 || !condition(cc, cond)) return false;
        if (!st(st_index(op(0)), src) || !st(0, dst)) return false;
        if (!x87_.empty())
            x87_.back() = snapshot(loc_op(
                compute(Op::Select, {cond, src, dst}, 8)));
        return true;
    }
    if (mn == "fcom" || mn == "fcomp" || mn == "fcompp" || mn == "fucom" ||
        mn == "fucomp" || mn == "fucompp" || mn == "fcomi" || mn == "fcomip" ||
        mn == "fucomi" || mn == "fucomip" || mn == "ftst" || mn == "ficom" ||
        mn == "ficomp") {
        Operand a, b;
        if (!st(0, a)) return false;
        if (mn == "ftst") {
            b = imm_op(0, 8);
        } else if (x.op_count >= 1 && st_index(op(0)) >= 0) {
            if (!st(st_index(op(0)), b)) return false;
        } else if (x.op_count >= 1) {
            const uint8_t mw = op(0).size ? uint8_t(op(0).size) : 4;
            Operand v;
            if (!read_operand(op(0), mw, v, cur_sp)) return false;
            if (mn.rfind("fi", 0) == 0) {
                Operand wide =
                    mw <= 4 ? loc_op(compute(Op::Cast, {snapshot(v)}, 8, true))
                            : snapshot(v);
                b = intrinsic_value("binoryx_cvtsi2sd", {wide});
            } else {
                b = mw == 4 ? intrinsic_value("binoryx_cvtss2sd", {snapshot(v)})
                            : v;
            }
        } else {
            if (!st(1, b)) return false;
        }
        flags_ = FlagState{};
        flags_.valid = true;
        flags_.is_fcmp = true;
        flags_.fcmp_double = true;
        flags_.fa = snapshot(a);
        flags_.fb = snapshot(b);
        flags_.width = 4;
        const int pops = (mn == "fcompp" || mn == "fucompp") ? 2
                         : (mn.back() == 'p' && mn != "ftst") ? 1
                                                              : 0;
        for (int i = 0; i < pops && !x87_.empty(); ++i) x87_.pop_back();
        return true;
    }
    if (mn == "fnstsw" || mn == "fstsw") {
        // Status word: the condition-code bits are not reconstructed;
        // compilers that test them use fcomip/fucomip in modern code.
        mark_incomplete("x87 status word (fnstsw) not modelled", here());
        if (x.op_count >= 1 && op(0).type == X86_OP_REG)
            return reg_write_cell(x86::RAX, imm_op(0, 2), 2, 0);
        return write_operand(op(0), imm_op(0, 2), 2, cur_sp);
    }
    if (mn == "fnstcw" || mn == "fstcw") {
        return write_operand(op(0), imm_op(0x027f, 2), 2, cur_sp);
    }
    if (mn == "fldcw" || mn == "fninit" || mn == "finit" || mn == "fnclex" ||
        mn == "fclex" || mn == "fwait") {
        if (mn == "fninit" || mn == "finit") x87_.clear();
        return true;  // control word / exception state not reconstructed
    }
    return false;
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------
void X86_32Lifter::lift_block(RawBlock& b) {
    cur_ = &b;
    block_edx_written_ = false;
    auto synth = synth_tail_.find(b.start);
    if (synth != synth_tail_.end() && b.end == b.start) {
        // Conditional tail call: call the target with the arguments that
        // were set up at the branch, then return its result.
        cur_insn_addr_ = b.start;
        CallInfo info = callee_info(synth->second);
        std::vector<Operand> args;
        if (info.conv == Conv::Fastcall) {
            args.push_back(loc_op(Location::reg_loc(x86::RCX, 4)));
            if (info.reg_args >= 2)
                args.push_back(loc_op(Location::reg_loc(x86::RDX, 4)));
        }
        auto cap = synth_args_.find(b.start);
        if (cap != synth_args_.end()) {
            for (int i = 0; i < 64; ++i) {
                auto it = cap->second.pending.find(cap->second.sp + i * 4);
                if (it == cap->second.pending.end()) break;
                args.push_back(it->second);
            }
        }
        Location dst = Location::temp_loc(new_temp(), 8);
        RawStmt& s = emit(RawStmt::Kind::Call);
        s.width = 8;
        s.has_callee = true;
        s.callee_addr = synth->second;
        s.imm = uint64_t(args.size());
        s.srcs = args;
        s.dst = dst;
        assign(Location::reg_loc(x86::RAX, 4),
               loc_op(compute(Op::Cast, {loc_op(dst)}, 4)));
        assign(Location::reg_loc(x86::RDX, 4),
               loc_op(compute(Op::Cast,
                              {bin_op(Op::Shr, loc_op(dst), imm_op(32, 8), 8)},
                              4)));
        emit_return();
        return;
    }
    if (b.id < reachable_.size() && !reachable_[b.id]) {
        b.term = TermKind::Fallthrough;
        b.fallthrough = b.end;
        return;
    }
    // A block of pure alignment padding is not code, reachable or not.
    bool padding = true;
    for (size_t k = 0; k < insn_block_.size(); ++k) {
        if (insn_block_[k] != b.id) continue;
        const std::string mn = range_->insns()[k].mnemonic;
        if (mn != "int3" && mn != "nop" && mn != "endbr32") padding = false;
    }
    if (padding) {
        b.term = TermKind::Fallthrough;
        b.fallthrough = b.end;
        return;
    }
    // Flags and the x87 stack stay live across a plain fallthrough edge
    // with a unique entry (cmp; jcc split by a leader, fld; ...; fstp).
    bool carry = false;
    if (b.id > 0) {
        const RawBlock& prev = fn_.blocks[b.id - 1];
        if (prev.end == b.start &&
            (prev.term == TermKind::Fallthrough ||
             prev.term == TermKind::CondJump) &&
            !jump_targets_.count(b.start))
            carry = true;
    }
    if (!carry) {
        flags_.valid = false;
        x87_.clear();
    }
    int64_t cur_sp = b.id < sp_in_.size() ? sp_in_[b.id] : kUnknownSp;
    if (b.id == 0) {
        // Zero the caller-saved registers that are not parameters (see
        // run()); emitted raw so the bookkeeping does not mark edx as
        // written for the edx:eax return decision.
        const Cell cells[3] = {x86::RAX, x86::RCX, x86::RDX};
        const bool live[3] = {false, reg_arg_live_[0], reg_arg_live_[1]};
        for (int i = 0; i < 3; ++i) {
            if (live[i]) continue;
            RawStmt& st = emit(RawStmt::Kind::Compute);
            st.op = Op::Copy;
            st.dst = Location::reg_loc(cells[i], 4);
            st.srcs.push_back(imm_op(0));
            st.width = 4;
        }
    }
    bool terminates = false;
    bool skipping = false;
    for (size_t k = 0; k < insn_block_.size(); ++k) {
        if (insn_block_[k] != b.id) continue;
        const cs_insn& ins = range_->insns()[k];
        const std::string mn = ins.mnemonic;
        if (skipping && !is_jump_mn(mn) && !is_ret_mn(mn)) {
            // Keep the stack height honest for the terminator that follows.
            bool u = false;
            const int64_t d = sp_delta(ins, u);
            if (!u && cur_sp != kUnknownSp) cur_sp += d;
            continue;
        }
        const size_t emitted_before = b.stmts.size();
        if (!lift_insn(ins, cur_sp, terminates)) {
            mark_incomplete(std::string("unmodelled instruction '") +
                                ins.mnemonic + "'",
                            ins.address);
            b.stmts.resize(emitted_before);
            skipping = true;
            continue;
        }
        if (terminates) break;
    }
    if (!terminates) {
        b.term = TermKind::Fallthrough;
        b.fallthrough = b.end;
    }
}

bool X86_32Lifter::run(uint64_t entry, uint64_t limit) {
    fn_.arch = Arch::X86_32;
    fn_.entry = entry;
    fn_.ret_width = 4;
    limit_ = limit;
    const uint64_t len64 = limit > entry ? limit - entry : 0;
    if (len64 == 0 || len64 > (64ull << 20)) {
        diag_.error("lift.range", "function range is empty or implausibly large",
                    entry);
        return false;
    }
    const size_t len = size_t(len64);
    const uint8_t* code = bin_.vaddr_to_ptr(entry, len);
    if (!code) {
        diag_.error("lift.range", "function body is not mapped in the binary",
                    entry);
        return false;
    }
    range_ = std::make_unique<DecodedRange>(Arch::X86_32, code, len, entry, diag_);
    if (range_->count() == 0) return false;
    fn_.insn_count = uint32_t(range_->count());
    analyse_calls();
    partition();
    detect_frame_pointer();
    analyse_stack();
    // Which of ecx/edx are parameters of *this* function? The decorated
    // name says so for fastcall/stdcall; otherwise a read before any write
    // in the entry path is the evidence. A caller-saved register that is
    // not a parameter is initialised to zero at entry, so the SSA stage
    // does not invent a parameter for a scratch read on some path (the
    // clamp_sum ecx shape) and the output has no uninitialised register.
    {
        CallInfo self;
        const bool decorated = parse_decoration(fn_.name, self);
        if (decorated && self.conv == Conv::Fastcall) {
            reg_arg_live_[0] = reg_arg_live_[1] = true;
        } else if (decorated && self.conv == Conv::Stdcall) {
            reg_arg_live_[0] = reg_arg_live_[1] = false;
        } else {
            bool written[2] = {false, false};
            for (size_t i = 0; i < range_->count(); ++i) {
                const cs_insn& ins = range_->insns()[i];
                if (!ins.detail) continue;
                const cs_x86& x = ins.detail->x86;
                const std::string mn = ins.mnemonic;
                for (int k = 0; k < x.op_count; ++k) {
                    const cs_x86_op& o = x.operands[k];
                    unsigned base = X86_REG_INVALID;
                    if (o.type == X86_OP_REG) base = o.reg;
                    else if (o.type == X86_OP_MEM) {
                        if (o.mem.base == X86_REG_ECX ||
                            o.mem.index == X86_REG_ECX)
                            base = X86_REG_ECX;
                        else if (o.mem.base == X86_REG_EDX ||
                                 o.mem.index == X86_REG_EDX)
                            base = X86_REG_EDX;
                    }
                    if (base != X86_REG_ECX && base != X86_REG_EDX) continue;
                    const int idx = base == X86_REG_ECX ? 0 : 1;
                    const bool write_only =
                        o.type == X86_OP_REG && k == 0 &&
                        (mn == "mov" || mn == "movzx" || mn == "movsx" ||
                         mn == "lea" || mn == "pop" ||
                         mn.rfind("set", 0) == 0);
                    if (write_only) written[idx] = true;
                    else if (!written[idx]) reg_arg_live_[idx] = true;
                }
                if (mn == "call") written[0] = written[1] = true;
                if (is_ret_mn(mn)) break;
            }
        }
    }
    fn_.blocks.reserve(fn_.blocks.size() + 4);
    for (auto& b : fn_.blocks) lift_block(b);
    link_blocks(fn_);
    return true;
}

}  // namespace

bool lift_x86_32(const Binary& bin, uint64_t entry, uint64_t limit,
                 const std::string& name, RawFunction& fn, DiagnosticSink& diag) {
    fn.name = name;
    X86_32Lifter lifter(bin, fn, diag);
    return lifter.run(entry, limit);
}

}  // namespace binoryx
