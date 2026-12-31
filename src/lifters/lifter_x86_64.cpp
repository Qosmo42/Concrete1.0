// BINORYX — x86-64 lifter.
// SPDX-License-Identifier: MIT
//
// Translates x86-64 machine instructions into the raw IR: an explicit,
// width-carrying statement list over storage Locations. Nothing here knows
// about C; the goal is only to preserve machine semantics exactly.
//
// Deliberately unsupported in this build (reported, never silently guessed):
// SSE/AVX state beyond the modelled subset, the x87 status word, BCD
// helpers, and any control flow
// that cannot be resolved statically. Indirect calls and computed goto are
// resolved against evidence in the image: a call through a pointer is
// dispatched on the known function entries (with the original indirect call
// as the fallback, so an external target keeps its exact semantics), and a
// jump through a table of intra-function label addresses becomes a switch on
// the loaded target value.

#include <capstone/capstone.h>
#include "binoryx/core/core.hpp"
#include <capstone/x86.h>

#include <algorithm>
#include <cstdio>
#include <map>
#include <set>
#include <string>
#include <vector>

#include "binoryx/architecture/arch.hpp"
#include "binoryx/decoder/decoder.hpp"
#include "binoryx/lifter/lifter.hpp"

namespace binoryx {
namespace {

using Cell = uint16_t;

// x86 condition codes, in the architectural encoding order.
enum X86CC : int {
    CC_O = 0, CC_NO, CC_B, CC_AE, CC_E, CC_NE, CC_BE, CC_A,
    CC_S, CC_NS, CC_P, CC_NP, CC_L, CC_GE, CC_LE, CC_G
};

struct RegMap {
    Cell cell = 0;
    uint8_t off = 0;
    uint8_t width = 8;
};

bool map_reg(unsigned cs_reg, RegMap& out) {
    struct Entry { unsigned id; Cell cell; uint8_t off; uint8_t width; };
    static const Entry table[] = {
        {X86_REG_RAX, x86::RAX, 0, 8}, {X86_REG_EAX, x86::RAX, 0, 4},
        {X86_REG_AX, x86::RAX, 0, 2},  {X86_REG_AL, x86::RAX, 0, 1},
        {X86_REG_AH, x86::RAX, 1, 1},
        {X86_REG_RBX, x86::RBX, 0, 8}, {X86_REG_EBX, x86::RBX, 0, 4},
        {X86_REG_BX, x86::RBX, 0, 2},  {X86_REG_BL, x86::RBX, 0, 1},
        {X86_REG_BH, x86::RBX, 1, 1},
        {X86_REG_RCX, x86::RCX, 0, 8}, {X86_REG_ECX, x86::RCX, 0, 4},
        {X86_REG_CX, x86::RCX, 0, 2},  {X86_REG_CL, x86::RCX, 0, 1},
        {X86_REG_CH, x86::RCX, 1, 1},
        {X86_REG_RDX, x86::RDX, 0, 8}, {X86_REG_EDX, x86::RDX, 0, 4},
        {X86_REG_DX, x86::RDX, 0, 2},  {X86_REG_DL, x86::RDX, 0, 1},
        {X86_REG_DH, x86::RDX, 1, 1},
        {X86_REG_RSI, x86::RSI, 0, 8}, {X86_REG_ESI, x86::RSI, 0, 4},
        {X86_REG_SI, x86::RSI, 0, 2},  {X86_REG_SIL, x86::RSI, 0, 1},
        {X86_REG_RDI, x86::RDI, 0, 8}, {X86_REG_EDI, x86::RDI, 0, 4},
        {X86_REG_DI, x86::RDI, 0, 2},  {X86_REG_DIL, x86::RDI, 0, 1},
        {X86_REG_RSP, x86::RSP, 0, 8}, {X86_REG_ESP, x86::RSP, 0, 4},
        {X86_REG_SP, x86::RSP, 0, 2},  {X86_REG_SPL, x86::RSP, 0, 1},
        {X86_REG_RBP, x86::RBP, 0, 8}, {X86_REG_EBP, x86::RBP, 0, 4},
        {X86_REG_BP, x86::RBP, 0, 2},  {X86_REG_BPL, x86::RBP, 0, 1},
        {X86_REG_R8, x86::R8, 0, 8},   {X86_REG_R8D, x86::R8, 0, 4},
        {X86_REG_R8W, x86::R8, 0, 2},  {X86_REG_R8B, x86::R8, 0, 1},
        {X86_REG_R9, x86::R9, 0, 8},   {X86_REG_R9D, x86::R9, 0, 4},
        {X86_REG_R9W, x86::R9, 0, 2},  {X86_REG_R9B, x86::R9, 0, 1},
        {X86_REG_R10, x86::R10, 0, 8}, {X86_REG_R10D, x86::R10, 0, 4},
        {X86_REG_R10W, x86::R10, 0, 2}, {X86_REG_R10B, x86::R10, 0, 1},
        {X86_REG_R11, x86::R11, 0, 8}, {X86_REG_R11D, x86::R11, 0, 4},
        {X86_REG_R11W, x86::R11, 0, 2}, {X86_REG_R11B, x86::R11, 0, 1},
        {X86_REG_R12, x86::R12, 0, 8}, {X86_REG_R12D, x86::R12, 0, 4},
        {X86_REG_R12W, x86::R12, 0, 2}, {X86_REG_R12B, x86::R12, 0, 1},
        {X86_REG_R13, x86::R13, 0, 8}, {X86_REG_R13D, x86::R13, 0, 4},
        {X86_REG_R13W, x86::R13, 0, 2}, {X86_REG_R13B, x86::R13, 0, 1},
        {X86_REG_R14, x86::R14, 0, 8}, {X86_REG_R14D, x86::R14, 0, 4},
        {X86_REG_R14W, x86::R14, 0, 2}, {X86_REG_R14B, x86::R14, 0, 1},
        {X86_REG_R15, x86::R15, 0, 8}, {X86_REG_R15D, x86::R15, 0, 4},
        {X86_REG_R15W, x86::R15, 0, 2}, {X86_REG_R15B, x86::R15, 0, 1},
        {X86_REG_RIP, x86::RIP, 0, 8},
        {X86_REG_EFLAGS, x86::RFLAGS, 0, 8},
    };
    for (const auto& e : table) {
        if (e.id == cs_reg) {
            out = RegMap{e.cell, e.off, e.width};
            return true;
        }
    }
    return false;
}


// Prefixes Capstone folds into the mnemonic that do not change the data
// semantics of the instruction they guard: `lock` (atomicity only, the
// reconstruction is a single-threaded equivalent), `notrack` (CET indirect-
// branch tracking hint on jmp/call) and `bnd` (MPX bounds hint on jmp/call/
// ret). Stripping them lets the plain instruction lift through the ordinary
// paths, jump tables and tail calls included.
std::string strip_hint_prefixes(std::string mn) {
    for (;;) {
        if (mn.rfind("lock ", 0) == 0) mn = mn.substr(5);
        else if (mn.rfind("notrack ", 0) == 0) mn = mn.substr(8);
        else if (mn.rfind("bnd ", 0) == 0) mn = mn.substr(4);
        else break;
    }
    if (mn == "rep ret") mn = "ret";  // F3 C3: branch-predictor padding
    return mn;
}

// Condition code named by a mnemonic suffix ("e", "ne", "ae", ...), or -1.
// Used by fcmovcc; mirrors the x86-32 lifter's table.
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

// A string instruction (stos/movs/lods/scas/cmps), plain or REP-prefixed.
// Capstone spells the repeat in the mnemonic (`rep stosq`, `repne scasb`,
// `repe cmpsb`) and gives the implicit operands explicitly: [rdi] / [rsi]
// memory operands and the accumulator register. The operand shapes are
// checked, which is also what separates string `movsd`/`cmpsd` (mem,mem)
// from the SSE instructions of the same name (xmm operands).
struct StringInsn {
    bool valid = false;
    bool rep = false;    // F3 (rep/repe) or F2 (repne) prefix present
    bool repne = false;  // F2: repeat while ZF=0 (cmps/scas only)
    std::string base;    // stos | movs | lods | scas | cmps
    uint8_t width = 0;   // element width in bytes
};

StringInsn parse_string_insn(const std::string& mn, const cs_x86& x) {
    StringInsn si;
    std::string m = mn;
    if (m.rfind("repne ", 0) == 0) { si.rep = true; si.repne = true; m = m.substr(6); }
    else if (m.rfind("repe ", 0) == 0) { si.rep = true; m = m.substr(5); }
    else if (m.rfind("rep ", 0) == 0) { si.rep = true; m = m.substr(4); }
    if (m.size() != 5) return si;
    si.base = m.substr(0, 4);
    if (si.base != "stos" && si.base != "movs" && si.base != "lods" &&
        si.base != "scas" && si.base != "cmps")
        return si;
    switch (m[4]) {
        case 'b': si.width = 1; break;
        case 'w': si.width = 2; break;
        case 'd': si.width = 4; break;
        case 'q': si.width = 8; break;
        default: return si;
    }
    if (x.op_count != 2) return si;
    auto mem_at = [&](int i, unsigned base) {
        const cs_x86_op& o = x.operands[i];
        return o.type == X86_OP_MEM && o.mem.base == base &&
               o.mem.index == X86_REG_INVALID && o.mem.disp == 0 &&
               o.size == si.width;
    };
    auto acc_at = [&](int i) {
        const cs_x86_op& o = x.operands[i];
        if (o.type != X86_OP_REG || o.size != si.width) return false;
        RegMap rm{};
        return map_reg(o.reg, rm) && rm.cell == x86::RAX && rm.off == 0;
    };
    bool shape = false;
    if (si.base == "stos") shape = mem_at(0, X86_REG_RDI) && acc_at(1);
    else if (si.base == "movs") shape = mem_at(0, X86_REG_RDI) && mem_at(1, X86_REG_RSI);
    else if (si.base == "lods") shape = acc_at(0) && mem_at(1, X86_REG_RSI);
    else if (si.base == "scas") shape = acc_at(0) && mem_at(1, X86_REG_RDI);
    else /* cmps */ shape = mem_at(0, X86_REG_RSI) && mem_at(1, X86_REG_RDI);
    // An address-size prefix (67h) would make Capstone report edi/esi and
    // the count register ecx; those shapes fail the checks above and stay
    // reported as unsupported rather than lifted with the wrong width.
    si.valid = shape;
    return si;
}

struct MemRef {
    bool ok = false;
    bool direct = false;
    Location loc;
    uint8_t width = 8;
};

class X86Lifter {
public:
    X86Lifter(const Binary& bin, RawFunction& fn, DiagnosticSink& diag)
        : bin_(bin), fn_(fn), diag_(diag), ai_(arch_info(Arch::X86_64)) {}

    bool run(uint64_t entry, uint64_t limit);
    // Wrappers for the file-local IR builder used by the FMA/round emitters
    // (defined after the class, where the private builders are visible).
    Location compute_pub(Op op, std::vector<Operand> srcs, uint8_t width);
    Operand and_with_imm_pub(const Operand& a, uint64_t imm);
    Location intrinsic_value_pub(const char* name, std::vector<Operand> args);
    bool lift_switch_table(uint64_t table_addr, uint8_t entry_size, const Location& index);
    bool reg_read_cell(uint16_t cell, uint8_t width, Operand& out);
    const Symbol* symbol_at_slot(uint64_t slot) const;
    // Target stored in a table slot: a relocation addend when the slot is
    // relocated (the file bytes are then zero), else the raw qword.
    bool slot_target(uint64_t slot, uint64_t& target) const;
    // Consecutive table entries that land inside this function.
    std::vector<uint64_t> intra_table_entries(uint64_t table_addr) const;
    bool lift_switch_on_target(const std::vector<uint64_t>& targets, const Location& value);
    // One call whose callee is a value: terminate the current block with a
    // switch on the target over the known function entries, each arm a
    // direct call, the default arm the original indirect call. Arms jump to
    // `continuation` (0 for a tail call, where each arm returns instead).
    // A switch, not a select chain: a call value inside a ternary can be
    // materialised into an unconditional assignment by later stages, which
    // would run every arm. Arguments must already be snapshotted into temps
    // by the caller, because every arm reads them. Returns false when there
    // is no dispatch to build and the caller should emit a plain call.
    bool emit_indirect_call(const Operand& target, const std::vector<Operand>& args,
                            uint64_t continuation);
    std::vector<Operand> snapshot_args(int int_argc, int fp_argc, int int_pad_from = -1);
    // Snapshot an indirect target into a temp holding a value distinct from
    // the register/stack value it came from, so the dispatch switch tests
    // this snapshot and not whatever that register holds later. A target
    // loaded from a stack slot reuses the first snapshot of that slot while
    // the slot is unwritten: the second call through the same local pointer
    // (`f(x); f(y)`) must not re-read a register the first call overwrote.
    Location snapshot_target(const cs_x86_op& op, const Operand& t, int64_t cur_sp);
    // Base address of an 8-byte-entry table addressed as [base+index*8] with a
    // statically known base, or 0 when the operand is not that shape.
    uint64_t mem_table_base(const cs_x86_op& op, const cs_insn& insn) const;

private:
    RawStmt& emit(RawStmt::Kind kind) {
        cur_->stmts.emplace_back();
        RawStmt& s = cur_->stmts.back();
        s.kind = kind;
        return s;
    }
    uint32_t new_temp() { return next_temp_++; }
    Location compute(Op op, std::vector<Operand> srcs, uint8_t width, bool is_signed = false) {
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
    // `a & imm` where the immediate is a mask, i.e. a value, never an address.
    // A bare constant in the IR carries no such provenance, and the stages
    // that recover data objects from the image treat a constant landing
    // inside a data section as a reference to that data: `and $0x3ff,%eax`
    // in a binary whose .dynstr covers 0x3ff came back as
    // `a & (uintptr_t)str_3f8 + 7`, masking with a relocated address instead
    // of 1023. When the mask would be mistaken for a data address that way,
    // extract its bit runs with shifts instead, so no address-shaped
    // constant enters the IR for a value the instruction encoding supplied.
    // Masks that name no data keep the plain And (and its readability).
    Operand and_with_imm(const Operand& a, uint64_t imm, uint8_t width) {
        const uint64_t bits = uint64_t(width) * 8;
        const uint64_t mask = (bits >= 64) ? imm : (imm & ((1ull << bits) - 1ull));
        const Section* sec = (mask > 0x100) ? bin_.section_containing(mask) : nullptr;
        if (!sec || sec->executable || width > 8)
            return Operand::make_loc(
                compute(Op::And, {a, Operand::make_imm(imm, width)}, width));
        Operand result = Operand::make_imm(0, width);
        bool first = true;
        for (uint64_t lo = 0; lo < bits;) {
            if (!(mask & (1ull << lo))) { ++lo; continue; }
            uint64_t hi = lo;
            while (hi + 1 < bits && (mask & (1ull << (hi + 1)))) ++hi;
            // Keep bits [lo, hi] of `a`, in place: shift the run to the top
            // of the operand and back down to its own position.
            Operand field = a;
            const uint64_t up = bits - 1 - hi;
            if (up) {
                field = Operand::make_loc(
                    compute(Op::Shl, {field, Operand::make_imm(up, width)}, width));
                // Mask the shifted run back to unsigned before the Shr: a
                // left shift renders through a signed cast, and a right
                // shift of that signed value would sign-extend the run
                // instead of zero-filling it (`x & 0x3ff` with bit 9 set).
                const uint64_t keep = (~0ull << up) &
                                      ((bits >= 64) ? ~0ull : ((1ull << bits) - 1ull));
                field = Operand::make_loc(
                    compute(Op::And, {field, Operand::make_imm(keep, width)}, width));
            }
            if (up + lo)
                field = Operand::make_loc(
                    compute(Op::Shr, {field, Operand::make_imm(up + lo, width)}, width));
            result = first ? field
                           : Operand::make_loc(compute(Op::Or, {result, field}, width));
            first = false;
            lo = hi + 1;
        }
        return result;
    }
    void assign(Location dst, Operand src) {
        // Every write goes through here, including the vector ones, so this is
        // the one place that has to notice a value landing in an argument
        // register of the floating point file.
        if (dst.kind == Location::Kind::Reg) {
            note_fp_arg(dst.reg.id);
            if (dst.reg.id < cell_written_.size()) cell_written_[dst.reg.id] = true;
        }
        if (dst.kind == Location::Kind::Stack) {
            stack_const_.erase(dst.stack_off);
            target_snap_cache_.erase(dst.stack_off);
            stack_source_alias_.erase(dst.stack_off);
            stack_ptr_.erase(dst.stack_off);
        }
        RawStmt& s = emit(RawStmt::Kind::Compute);
        s.op = Op::Copy;
        s.dst = dst;
        s.srcs.push_back(src);
        s.width = dst.width;
    }
    void mark_incomplete(const std::string& why, uint64_t addr);

    bool reg_read(unsigned cs_reg, uint8_t width, Operand& out);
    bool reg_write(unsigned cs_reg, const Operand& src, uint8_t width);
    bool is_fixed_cell(Cell c) const {
        return c == x86::RSP || (has_frame_pointer_ && c == x86::RBP);
    }

    MemRef resolve_mem(const cs_x86_op& op, uint8_t width, int64_t cur_sp);
    bool read_operand(const cs_x86_op& op, uint8_t width, Operand& out, int64_t cur_sp);
    bool write_operand(const cs_x86_op& op, const Operand& src, uint8_t width, int64_t cur_sp);

    // --- 128-bit vector state -------------------------------------------------
    // An xmm register is two 64-bit cells. `vec_read`/`vec_store` move a whole
    // 128-bit value in or out of one (memory is touched as two 8-byte accesses),
    // and `intrinsic` records one instruction-level helper call.
    Location vec_cell(int idx, bool high) const {
        return Location::reg_loc(high ? x86::vec_hi(idx) : x86::vec_lo(idx), 8);
    }
    bool vec_read(const cs_x86_op& op, Operand& lo, Operand& hi, int64_t cur_sp);
    bool vec_store(const cs_x86_op& op, const Operand& lo, const Operand& hi, int64_t cur_sp);
    bool vec_write(int idx, const Operand& lo, const Operand& hi);
    // One scalar (lane 0) operand of an SSE float/double instruction: an xmm
    // register contributes its low cell, memory contributes the value loaded
    // from it, and a general-purpose register (CVTSI2SS) is read as an integer.
    bool scalar_read(const cs_x86_op& op, uint8_t width, Operand& out, int64_t cur_sp);
    void intrinsic(const char* name, std::vector<Operand> args, const Location& dst);
    // Emit a helper straight into lane 0 of a vector register. A call resolves
    // its operands before it defines its result, so an instruction whose
    // destination is also a source (`addss %xmm0,%xmm0`) is exact without a
    // scratch value; writing the cell directly also keeps the result in one
    // place, so a later store of that register reads the call instead of
    // re-evaluating it.
    void scalar_intrinsic(const char* name, std::vector<Operand> args, int idx) {
        const Location t = intrinsic_value(name, std::move(args));
        assign(vec_cell(idx, false), Operand::make_loc(t));
    }
    // Emit a helper call into a scratch value, so a destination register is only
    // written once every operand of the instruction has been read.
    Location intrinsic_value(const char* name, std::vector<Operand> args);
    // Write a computed pair of halves back to a vector register.
    void vec_commit(int idx, const Location& lo, const Location& hi);
    bool lift_sse(const cs_insn& insn, int64_t cur_sp);
    // Exact fused multiply-add on bit patterns. There is no FMA helper in
    // the codegen helper table (that file is another workstream's), and a
    // call to a libm `fma` would pass the bit patterns in integer registers
    // and need a library the reconstruction does not link, so the single
    // rounding is computed in the IR data flow itself: integer window
    // arithmetic for double, exact widening to double for float.
    Operand fma_double(const Operand& a, const Operand& b, const Operand& c);
    Operand fma_float(const Operand& merge, const Operand& a, const Operand& b,
                      const Operand& c);
    // ROUNDSS/ROUNDSD: mode 0 nearest-even, 1 floor, 2 ceil, 3 trunc.
    Operand round_scalar(const Operand& merge, const Operand& x, bool is_d, int mode);
    // Name of the imported symbol a direct call target resolves to (a PLT
    // stub decoded to its GOT slot relocation), or "" when the target is
    // not an import. Used only for known-prototype arity/noreturn facts.
    std::string import_name(uint64_t target) const;

    struct FlagState {
        bool valid = false;
        bool is_test = false;
        Operand a, b;      // the compared operands
        Operand result;    // a - b (or the arithmetic result), when known
        bool has_result = false;
        uint8_t width = 4;
        // Which operation produced the flags. Ordered tests after a cmp/sub
        // read the operands directly (exact even when the subtraction
        // overflows); after an add/logic/shift they are SF xor OF and CF,
        // which need the operation to derive. `result_snap` is the computed
        // result value itself (a temp), safe to read after the destination
        // register has been overwritten, where `result` names the
        // destination as it stood right after the instruction.
        enum class Kind : uint8_t { Unknown, Cmp, Sub, Add, Logic, Test, Shift, Other };
        Kind kind = Kind::Unknown;
        Operand result_snap;
        bool has_result_snap = false;
        // Precomputed OF/CF for operations whose formula is not derivable
        // from (a, b, result) alone (imul/mul truncation, inc/dec/neg,
        // shifts, bt). Absent means not modelled, never guessed.
        Operand ovf, carry;
        bool has_ovf = false;
        bool has_carry = false;
        // UCOMISS/UCOMISD and COMISS/COMISD do not produce a value: they set
        // ZF/PF/CF from an ordered comparison of two floats. The predicate the
        // branch or SETcc asks for is computed from these operands directly,
        // because the flag bits themselves have no C spelling.
        bool is_fcmp = false;
        bool fcmp_double = false;
        Operand fa, fb;
    };
    FlagState flags_;
    // Exit flag state per lifted block, so a comparison can be tested by
    // branches in successor blocks (`cmp; jge L; ... L: jle M`).
    std::map<uint32_t, FlagState> block_exit_flags_;
    bool condition(int cc, Operand& out);
    void flags_from_result(const Operand& r, uint8_t width);
    // OF/CF of the current flag state as a 0/1 operand, or false when the
    // operation that set the flags does not determine them.
    bool ovf_operand(Operand& out);
    bool carry_operand(Operand& out);
    // The value a result-carrying instruction left in its destination, read from
    // the destination itself once the write has happened.
    Operand flag_value(const cs_x86_op& dst, const Operand& computed, uint8_t width,
                       int64_t cur_sp);

    void partition();
    void analyse_stack();
    void detect_frame_pointer();
    void lift_block(RawBlock& b);
    bool lift_insn(const cs_insn& insn, int64_t& cur_sp, bool& terminates);
    bool lift_string(const cs_insn& insn, const StringInsn& si, int64_t cur_sp,
                     bool& terminates);
    // x87 stack machine (see lift_x87). Values are double bit patterns in
    // 8-byte operands, exactly as the x86-32 lifter models them; MSVC x64
    // CRT code still uses fld/fstp for long double and _CI* helpers, so an
    // unmodelled fld used to truncate whole functions.
    bool lift_x87(const cs_insn& insn, int64_t cur_sp);
    std::vector<Operand> x87_;
    std::map<uint32_t, std::vector<Operand>> block_exit_x87_;
    Operand imm_op(uint64_t v, uint8_t w = 8) { return Operand::make_imm(v, w); }
    Operand loc_op(Location l) { return Operand::make_loc(l); }
    Operand bin_op(Op op, Operand a, Operand b, uint8_t w = 8) {
        return loc_op(compute(op, {a, b}, w));
    }
    Operand snapshot_op(const Operand& o) {
        if (o.is_imm || o.loc.kind == Location::Kind::Temp) return o;
        Location t = Location::temp_loc(new_temp(), o.width ? o.width : 8);
        assign(t, o);
        return loc_op(t);
    }
    Operand x87_intrinsic(const char* name, std::vector<Operand> args) {
        return loc_op(intrinsic_value(name, std::move(args)));
    }
    void note_arg_written(Cell c);
    void note_fp_arg(uint16_t cell);
    // The destination cell of a merge-style scalar instruction: the value the
    // instruction carries over from its destination. Until something has
    // written the register in this function that value is the caller's, which
    // the reconstruction cannot observe, so it reads as zero rather than
    // turning every arithmetic destination into a parameter of the function.
    Operand vec_dst_operand(int idx);
    // The destination register of an instruction that *uses* it as an operand
    // (`addss %xmm1,%xmm0` computes xmm0 + xmm1). Its value is read as it
    // stands, which for a register the function has not written yet is the
    // caller's — that is, an incoming floating point argument.
    Operand vec_src_operand(int idx) { return Operand::make_loc(vec_cell(idx, false)); }

    const Binary& bin_;
    RawFunction& fn_;
    DiagnosticSink& diag_;
    const ArchInfo& ai_;

    std::unique_ptr<DecodedRange> range_;
    std::vector<uint32_t> insn_block_;
    std::vector<int64_t> sp_in_;
    std::vector<int64_t> sp_out_;
    std::vector<std::vector<uint64_t>> succ_addrs_;
    uint32_t next_temp_ = 1;
    RawBlock* cur_ = nullptr;
    int64_t rbp_off_ = kUnknownSp;
    bool has_frame_pointer_ = false;
    uint64_t rip_target_ = 0;
    std::vector<bool> arg_written_;
    // The same, for the floating point argument registers: a call carries the
    // vector cells it was given, after the integer ones.
    std::vector<bool> fp_arg_written_;
    // SysV variadic call evidence: AL holds the number of vector registers
    // used, set (`mov $n,%al`, or xor eax,eax for none) immediately before
    // the call.  -1 = not set / clobbered since.  A variadic callee's
    // snapshot makes every integer and xmm argument register a parameter
    // (in that order), so the call must carry all six integer registers
    // before the xmm ones, not just the written prefix.
    int al_xmm_count_ = -1;
    int al_age_ = 1000;
    // Register cells this function has written so far. A cell that has never
    // been written holds a value from outside the function.
    std::vector<bool> cell_written_;
    bool warned_unsupported_reg_ = false;
    std::map<uint64_t, int> branch_target_hits_;
    std::string cur_mnemonic_;
    // Direction flag as last set by cld/std in lift order. The SysV ABI
    // requires DF clear at function entry and across calls, so the entry
    // state is 0 and a call resets it; std/cld in the body update it.
    int df_ = 0;
    int64_t cur_sp_ = kUnknownSp;

    // A jump table in progress: `lea base,[table]` + `movsxd d,[base+idx*4]` +
    // `add d,base` + `jmp d`. Recorded as the instructions are lifted and
    // consumed by the indirect jump.
    struct PendingTable {
        bool valid = false;
        uint64_t table_addr = 0;
        uint8_t entry_size = 4;
        uint32_t dst_cell = 0;
        uint32_t base_cell = 0;
        uint32_t index_cell = 0;
        bool base_added = false;
        uint32_t jump_cell = 0;   // register the final jmp goes through
        bool jump_cell_set = false;   // cell 0 is RAX, so 0 is a real register
        uint64_t index_operand_width = 4;
        Location index_loc;       // the index value as it was before the load
    };
    PendingTable table_;
    // Constant addresses known to be held by a register cell: `lea r,[table]`,
    // `mov r,imm`, a GOT slot load. Compilers hoist the table-base `lea` far
    // above the indirect jump (and often out of the dispatch block entirely), so
    // the fact has to outlive the instruction that established it. It lives
    // until the register is written by anything else, or a call clobbers it.
    std::map<uint16_t, uint64_t> reg_const_;
    // Computed-goto provenance, tracked in the same address order as
    // reg_const_: a register (or stack slot) known to hold an entry loaded
    // from one of these tables, or the address of a slot inside one table
    // (`lea r,[table+idx*8]`). Stack slots accumulate the union over every
    // store, because the shared dispatch block at the end of a computed-goto
    // function is reached from stores in several predecessor blocks.
    std::map<uint16_t, std::set<uint64_t>> reg_table_value_;
    std::map<uint16_t, uint64_t> reg_table_slot_;
    std::map<int64_t, std::set<uint64_t>> stack_table_value_;
    // A register (or stack slot) holding an address derived from a known
    // constant base plus a dynamic offset (`lea rax,[entries]; add rax,rcx`
    // then `mov rax,[rax]`): the base, so a load through it can be matched
    // against the relocated slots it may address.
    struct AddrProv {
        uint64_t base = 0;
        Location offset;      // temp holding (value - base), when known
        bool has_offset = false;
    };
    std::map<uint16_t, AddrProv> reg_addr_base_;
    std::map<int64_t, AddrProv> stack_addr_base_;
    // Register holding index*4 (`lea rdx,[rax*4]`), with a snapshot of the
    // index taken before anything overwrites it. The O0 jump-table shape
    // loads the entry as `mov eax,[rdx+rax]` with rax = table base, so the
    // scale-4 evidence sits in this register, not in the load operand.
    std::map<uint16_t, Location> reg_scaled_index_;
    // Constant values held by stack slots (`lea rax,[op]; mov [rbp-0x18],rax`
    // then `mov rax,[rbp-0x18]; call rax`), the stack slot a register was
    // loaded from, and the target snapshot taken for that slot.
    std::map<int64_t, uint64_t> stack_const_;
    std::map<uint16_t, int64_t> reg_stack_source_;
    std::map<int64_t, Location> target_snap_cache_;
    // A stack slot holding a copy of another slot's value (`mov rax,[rbp-8];
    // mov [rbp-0x18],rax` before the first call, `mov rax,[rbp-0x18]; call
    // rax` for the second): the canonical source slot, so both calls share
    // one target snapshot.
    std::map<int64_t, int64_t> stack_source_alias_;
    // Variadic register save area. The save area and the overflow area are
    // arrays of argument slots in the original frame, but the reconstruction
    // has one local per stack slot, so a load through `reg_save_area +
    // gp_offset` would read whichever local happens to sit at that offset.
    // Track pointers into the two areas and select the argument slot by
    // the pointer's offset from the area base instead.
    bool is_varargs_ = false;
    // The prologue also saves xmm0-7 into the save area (the `test al,al`
    // arm): FP varargs.  Their slots sit at save_base+48+16k and hold the
    // low 64 bits of xmmk; a va_arg(double) load selects by that offset.
    bool fp_varargs_ = false;
    int64_t save_base_off_ = 0;  // stack offset of the rdi save slot
    // (offset from the area base, snapshot) pairs: integer slots are
    // 8 bytes apart from 0, FP slots 16 bytes apart from 48.
    std::vector<std::pair<int64_t, Location>> arg_snap_;
    std::vector<std::pair<int64_t, Location>> stack_arg_snap_;
    Location save_base_addr_;      // snapshot of &save_area
    Location overflow_base_addr_;  // snapshot of &overflow_area
    bool have_save_base_addr_ = false;
    bool have_overflow_base_addr_ = false;
    struct PtrProv {
        int kind = 0;  // 1 save area, 2 overflow, 3 stack address, 4 either va area
        int64_t stack_off = 0;
    };
    std::map<uint16_t, PtrProv> reg_ptr_;
    std::map<int64_t, PtrProv> stack_ptr_;
    // Va-area kinds ever carried by a register/stack slot. The two arms of
    // a va_arg store different kinds into the same slot, and the load after
    // the merge must select from both areas; the per-write provenance is
    // cleared by each arm's store, so the union has to be remembered.
    std::map<uint16_t, int> reg_ptr_ever_;
    std::map<int64_t, int> stack_ptr_ever_;
    void set_reg_ptr(uint16_t cell, PtrProv prov) {
        if (prov.kind == 1 || prov.kind == 2 || prov.kind == 4) {
            int ever = reg_ptr_ever_[cell];
            if ((ever == 1 && prov.kind == 2) || (ever == 2 && prov.kind == 1) ||
                ever == 4 || prov.kind == 4)
                prov = PtrProv{4, 0};
            reg_ptr_ever_[cell] = prov.kind;
        }
        auto it = reg_ptr_.find(cell);
        if (it != reg_ptr_.end() && it->second.kind != prov.kind &&
            ((it->second.kind == 1 && prov.kind == 2) ||
             (it->second.kind == 2 && prov.kind == 1) ||
             it->second.kind == 4 || prov.kind == 4) &&
            prov.kind != 3 && it->second.kind != 3) {
            // The same register carries a save-area pointer on one path and
            // an overflow pointer on another (the two arms of a va_arg).
            reg_ptr_[cell] = PtrProv{4, 0};
            return;
        }
        reg_ptr_[cell] = prov;
    }
    void set_stack_ptr(int64_t off, PtrProv prov) {
        if (prov.kind == 1 || prov.kind == 2 || prov.kind == 4) {
            int ever = stack_ptr_ever_[off];
            if ((ever == 1 && prov.kind == 2) || (ever == 2 && prov.kind == 1) ||
                ever == 4 || prov.kind == 4)
                prov = PtrProv{4, 0};
            stack_ptr_ever_[off] = prov.kind;
        }
        auto it = stack_ptr_.find(off);
        if (it != stack_ptr_.end() && it->second.kind != prov.kind &&
            ((it->second.kind == 1 && prov.kind == 2) ||
             (it->second.kind == 2 && prov.kind == 1) ||
             it->second.kind == 4 || prov.kind == 4) &&
            prov.kind != 3 && it->second.kind != 3) {
            stack_ptr_[off] = PtrProv{4, 0};
            return;
        }
        stack_ptr_[off] = prov;
    }
    std::set<uint64_t> block_starts_;
    uint64_t synthetic_next_ = 0;
    // Intra-function addresses a relocated table slot points at: the label
    // set of every computed-goto table in this function.
    std::vector<uint64_t> intra_targets_;
    // Case targets of relative (4-byte offset) jump tables found by the
    // partition pre-scan. They are block leaders and successors of the
    // indirect-jump block; without that, case bodies that no direct branch
    // names are merged into neighbouring blocks (the switch then loses
    // those cases) and their stack height stays unknown.
    std::set<uint64_t> table_targets_;
    uint64_t limit_ = 0;
    // Shared computed-goto dispatch blocks (`mov rax,[rbp-0x18]; jmp rax` at
    // the end of the function, reached from every arm): block start -> the
    // stack slot it loads the target from. A predecessor that just stored a
    // table entry into that slot and jumps here is lifted as a switch in the
    // predecessor itself; a single shared dispatch block heading the loop
    // is a shape the structurizer cannot delimit.
    std::map<uint64_t, int64_t> dispatch_blocks_;
    struct LastTableStore {
        bool valid = false;
        int64_t slot = 0;
        std::set<uint64_t> bases;
        Location snap;
    };
    LastTableStore last_table_store_;
};

void X86Lifter::mark_incomplete(const std::string& why, uint64_t addr) {
    if (fn_.complete) fn_.note = why;
    fn_.complete = false;
    diag_.warn("lift.incomplete", why, addr);
}

Operand X86Lifter::vec_dst_operand(int idx) {
    const uint16_t cell = x86::vec_lo(idx);
    if (cell < cell_written_.size() && cell_written_[cell])
        return Operand::make_loc(vec_cell(idx, false));
    return Operand::make_imm(0, 8);
}

void X86Lifter::note_fp_arg(uint16_t cell) {
    for (size_t i = 0; i < ai_.fp_args.size(); ++i)
        if (ai_.fp_args[i] == cell) fp_arg_written_[i] = true;
}

void X86Lifter::note_arg_written(Cell c) {
    const auto& args = ai_.int_args;
    for (size_t i = 0; i < args.size(); ++i)
        if (args[i] == c) arg_written_[i] = true;
}

// ---------------------------------------------------------------------------
// Registers
// ---------------------------------------------------------------------------
bool X86Lifter::reg_read(unsigned cs_reg, uint8_t width, Operand& out) {
    RegMap m;
    if (!map_reg(cs_reg, m)) {
        if (!warned_unsupported_reg_) {
            warned_unsupported_reg_ = true;
            mark_incomplete("unsupported register class (vector/segment/x87)",
                            cur_ ? cur_->end : fn_.entry);
        }
        out = Operand::make_imm(0, width);
        return false;
    }
    if (is_fixed_cell(m.cell)) {
        // The value of rsp/rbp is the address of a stack slot; expose it as such
        // instead of failing (`mov rax, rsp`, `add rsp, 8`, ...).
        const int64_t off = (m.cell == x86::RSP) ? cur_sp_ : rbp_off_;
        if (off != kUnknownSp) {
            Location t = compute(Op::AddrOf, {}, 8);
            cur_->stmts.back().imm = uint64_t(off);
            out = Operand::make_loc(t);
            return true;
        }
        mark_incomplete("frame/stack pointer used as a data value in '" + cur_mnemonic_ + "'",
                        cur_ ? cur_->end : fn_.entry);
        out = Operand::make_imm(0, width);
        return false;
    }
    Location cell = Location::reg_loc(m.cell, 8);
    if (m.off == 0 && width >= 8) {
        out = Operand::make_loc(cell);
        return true;
    }
    Operand v = Operand::make_loc(cell);
    if (m.off != 0) v = Operand::make_loc(compute(Op::Shr, {v, Operand::make_imm(m.off * 8u, 8)}, 8));
    if (width < 8) v = Operand::make_loc(compute(Op::Cast, {v}, width));
    out = v;
    return true;
}

bool X86Lifter::reg_write(unsigned cs_reg, const Operand& src, uint8_t width) {
    RegMap m;
    if (!map_reg(cs_reg, m)) {
        if (!warned_unsupported_reg_) {
            warned_unsupported_reg_ = true;
            mark_incomplete("write to unsupported register class (vector/segment/x87)",
                            cur_ ? cur_->end : fn_.entry);
        }
        return false;
    }
    if (is_fixed_cell(m.cell)) return true;
    // Any other write to this register makes the constant address it held stale.
    reg_const_.erase(m.cell);
    reg_table_value_.erase(m.cell);
    reg_table_slot_.erase(m.cell);
    reg_addr_base_.erase(m.cell);
    reg_scaled_index_.erase(m.cell);
    reg_stack_source_.erase(m.cell);
    reg_ptr_.erase(m.cell);
    Location cell = Location::reg_loc(m.cell, 8);
    note_arg_written(m.cell);
    if (width >= 8) {
        assign(cell, src);
        return true;
    }
    if (width == 4) {
        // Zero-extend with a mask, not a cast: a cast of a signed 32-bit
        // expression to uint64_t sign-extends in C, but a 32-bit register
        // write clears the high half (`sar eax,3; mov rsi,rax`).
        Operand masked = Operand::make_loc(compute(
            Op::And, {src, Operand::make_imm(0xffffffffull, 8)}, 8));
        assign(cell, Operand::make_loc(compute(
                         Op::Select,
                         {Operand::make_imm(1, 8), masked,
                          Operand::make_imm(0, 8)},
                         8)));
        return true;
    }
    const uint64_t mask = (1ull << (width * 8)) - 1ull;
    Operand keep = Operand::make_loc(
        compute(Op::And, {Operand::make_loc(cell), Operand::make_imm(~mask, 8)}, 8));
    Operand placed = src;
    if (m.off != 0)
        placed = Operand::make_loc(compute(Op::Shl, {placed, Operand::make_imm(m.off * 8u, 8)}, 8));
    placed = Operand::make_loc(compute(
        Op::And, {placed, Operand::make_imm(mask << (m.off * 8u), 8)}, 8));
    assign(cell, Operand::make_loc(compute(Op::Or, {keep, placed}, 8)));
    return true;
}

// ---------------------------------------------------------------------------
// Memory operands
// ---------------------------------------------------------------------------
MemRef X86Lifter::resolve_mem(const cs_x86_op& op, uint8_t width, int64_t cur_sp) {
    MemRef r;
    r.width = width;
    const auto& mem = op.mem;
    const bool has_index = mem.index != X86_REG_INVALID;

    if (!has_index) {
        if (mem.base == X86_REG_RSP && cur_sp != kUnknownSp) {
            r.ok = true;
            r.direct = true;
            r.loc = Location::stack_loc(cur_sp + mem.disp, width);
            return r;
        }
        if (mem.base == X86_REG_RBP && rbp_off_ != kUnknownSp) {
            r.ok = true;
            r.direct = true;
            r.loc = Location::stack_loc(rbp_off_ + mem.disp, width);
            return r;
        }
        if (mem.base == X86_REG_INVALID && mem.index == X86_REG_INVALID) {
            r.ok = true;
            r.direct = true;
            r.loc = Location::global_loc(uint64_t(int64_t(mem.disp)), width);
            return r;
        }
    }

    Operand addr;
    bool disp_consumed = false;
    if (mem.base == X86_REG_RIP) {
        // In position-independent code a global lives behind a GOT slot:
        // `mov rax,[rip+slot]` loads the *address* of the symbol. Baking the slot
        // address into the output would point at nothing after re-linking. The
        // slot is rip+disp, and when it names a symbol the displacement has
        // already been spent reaching it, so it must not be added again below.
        if (const Symbol* sym = symbol_at_slot(rip_target_ + uint64_t(int64_t(mem.disp)))) {
            addr = Operand::make_imm(sym->value, 8);
            disp_consumed = true;
        } else {
            addr = Operand::make_imm(rip_target_, 8);
        }
    } else if ((mem.base == X86_REG_RSP && cur_sp != kUnknownSp) ||
               (mem.base == X86_REG_RBP && rbp_off_ != kUnknownSp)) {
        // Indexed stack access (`movzx eax,byte [rsp+rax-0x38]`, the
        // red-zone buffer shape): fold the displacement into the AddrOf
        // so the frame-object plan sees the true lowest escaped offset.
        // Emitting AddrOf(cur_sp) + index + disp instead sized the frame
        // from offset 0 and every access landed before the buffer.
        const int64_t off =
            (mem.base == X86_REG_RSP ? cur_sp : rbp_off_) + mem.disp;
        addr = Operand::make_loc(compute_imm(Op::AddrOf, uint64_t(off), 8));
        disp_consumed = true;
    } else if (mem.base != X86_REG_INVALID) {
        if (!reg_read(mem.base, 8, addr)) return r;
    } else {
        addr = Operand::make_imm(0, 8);
    }
    if (has_index) {
        Operand idx;
        if (!reg_read(mem.index, 8, idx)) return r;
        if (mem.scale != 1)
            idx = Operand::make_loc(compute(Op::Mul, {idx, Operand::make_imm(mem.scale, 8)}, 8));
        addr = Operand::make_loc(compute(Op::Add, {addr, idx}, 8));
    }
    if (mem.disp != 0 && !disp_consumed)
        addr = Operand::make_loc(
            compute(Op::Add, {addr, Operand::make_imm(uint64_t(int64_t(mem.disp)), 8)}, 8));
    r.ok = true;
    r.direct = false;
    r.loc = addr.loc;
    return r;
}

uint64_t X86Lifter::mem_table_base(const cs_x86_op& op, const cs_insn& insn) const {
    if (op.type != X86_OP_MEM) return 0;
    const auto& mem = op.mem;
    if (mem.index == X86_REG_INVALID || mem.scale != 8) return 0;
    if (mem.base == X86_REG_RIP)
        return insn.address + insn.size + uint64_t(int64_t(mem.disp));
    if (mem.base == X86_REG_INVALID) return uint64_t(int64_t(mem.disp));
    RegMap br{};
    if (!map_reg(mem.base, br)) return 0;
    auto it = reg_const_.find(br.cell);
    if (it != reg_const_.end()) return it->second + uint64_t(int64_t(mem.disp));
    auto ai = reg_addr_base_.find(br.cell);
    if (ai != reg_addr_base_.end()) return ai->second.base + uint64_t(int64_t(mem.disp));
    return 0;
}

bool X86Lifter::read_operand(const cs_x86_op& op, uint8_t width, Operand& out, int64_t cur_sp) {
    switch (op.type) {
        case X86_OP_REG: return reg_read(op.reg, width, out);
        case X86_OP_IMM: out = Operand::make_imm(uint64_t(op.imm), width); return true;
        case X86_OP_MEM: {
            // In PIC code a global is reached through a GOT slot: `mov rax,
            // [rip+slot]` loads the *address* of the symbol. The slot itself has
            // no meaning once the binary is rebuilt, so the operand becomes the
            // symbol's address.
            if (op.mem.base == X86_REG_RIP && op.mem.index == X86_REG_INVALID) {
                // rip_target_ is the instruction end; the displacement is applied
                // here because a GOT slot is addressed as [rip + disp].
                const uint64_t slot = rip_target_ + uint64_t(int64_t(op.mem.disp));
                if (const Symbol* sym = symbol_at_slot(slot)) {
                    out = Operand::make_imm(sym->value, 8);
                    return true;
                }
                // A relocated slot holding a code address (a function pointer
                // or a computed-goto label): the file bytes are zero and the
                // addend is the value, so the load is that constant.
                uint64_t target = 0;
                const Section* sec = bin_.section_containing(slot);
                if (width >= 8 && sec && (!sec->writable || sec->name == ".data.rel.ro") &&
                    slot_target(slot, target)) {
                    const Section* tsec = bin_.section_containing(target);
                    bool relocated = false;
                    for (const auto& r : bin_.relocations)
                        if (r.offset == slot) relocated = true;
                    if (relocated && tsec && tsec->executable) {
                        out = Operand::make_imm(target, 8);
                        return true;
                    }
                }
            }
            if (is_varargs_ && op.mem.index == X86_REG_INVALID &&
                op.mem.base != X86_REG_RIP && op.mem.base != X86_REG_INVALID &&
                op.mem.base != X86_REG_RSP && op.mem.base != X86_REG_RBP) {
                // A va_list field load through &ap: read the field's own
                // stack slot, not *( &ap + disp ), which would walk off
                // the one local the reconstruction gives the struct.
                RegMap br{};
                if (map_reg(op.mem.base, br)) {
                    auto pi = reg_ptr_.find(br.cell);
                    if (pi != reg_ptr_.end() && pi->second.kind == 3) {
                        out = Operand::make_loc(Location::stack_loc(
                            pi->second.stack_off + int64_t(op.mem.disp), width));
                        return true;
                    }
                }
            }
            if (is_varargs_ &&
                op.mem.base != X86_REG_RIP && op.mem.base != X86_REG_INVALID &&
                op.mem.base != X86_REG_RSP && op.mem.base != X86_REG_RBP &&
                !arg_snap_.empty()) {
                RegMap br{};
                if (map_reg(op.mem.base, br)) {
                    auto pi = reg_ptr_.find(br.cell);
                    // Provenance is tracked in lift order, so an unrelated
                    // block lifted between the va_arg arms and their merge
                    // (the n==0 return, say) can clear the register's entry
                    // even though the merge load still dereferences the
                    // va pointer. Fall back to the kinds the register has
                    // ever carried in this function.
                    PtrProv prov;
                    if (pi != reg_ptr_.end()) prov = pi->second;
                    else {
                        auto ei = reg_ptr_ever_.find(br.cell);
                        if (ei != reg_ptr_ever_.end()) prov.kind = ei->second;
                    }
                    if ((prov.kind == 1 || prov.kind == 2 || prov.kind == 4) &&
                        ((prov.kind != 1 && have_overflow_base_addr_) ||
                         (prov.kind != 2 && have_save_base_addr_))) {
                        MemRef m = resolve_mem(op, width, cur_sp);
                        if (!m.ok) return false;
                        if (!m.direct) {
                            Operand result = Operand::make_loc(compute(
                                Op::Load, {Operand::make_loc(m.loc)}, width));
                            Location snap = Location::temp_loc(new_temp(), 8);
                            assign(snap, Operand::make_loc(
                                             Location::reg_loc(br.cell, 8)));
                            Location use = Location::temp_loc(new_temp(), 8);
                            assign(use, Operand::make_loc(snap));
                            if (op.mem.index != X86_REG_INVALID) {
                                // `mov (%rsi,%r8,1),%ecx`: the save-area base
                                // plus a gp_offset index. The addressed slot
                                // is base+index, so fold the index (scaled)
                                // into the pointer snapshot the diffs use.
                                RegMap ir{};
                                if (map_reg(op.mem.index, ir)) {
                                    Location isnap =
                                        Location::temp_loc(new_temp(), 8);
                                    assign(isnap, Operand::make_loc(
                                                      Location::reg_loc(ir.cell, 8)));
                                    Operand term = Operand::make_loc(isnap);
                                    if (op.mem.scale > 1)
                                        term = Operand::make_loc(compute(
                                            Op::Mul,
                                            {term, Operand::make_imm(
                                                       uint64_t(op.mem.scale), 8)},
                                            8));
                                    Location psnap =
                                        Location::temp_loc(new_temp(), 8);
                                    assign(psnap, Operand::make_loc(compute(
                                                      Op::Add,
                                                      {Operand::make_loc(snap),
                                                       term},
                                                      8)));
                                    Location puse =
                                        Location::temp_loc(new_temp(), 8);
                                    assign(puse, Operand::make_loc(psnap));
                                    snap = psnap;
                                }
                            }
                            auto add_selects = [&](
                                Location base_addr,
                                const std::vector<std::pair<int64_t, Location>>& snaps) {
                                Operand diff = Operand::make_loc(compute(
                                    Op::Sub,
                                    {Operand::make_loc(snap),
                                     Operand::make_loc(base_addr)},
                                    8));
                                if (op.mem.disp != 0)
                                    diff = Operand::make_loc(compute(
                                        Op::Add,
                                        {diff, Operand::make_imm(
                                                   uint64_t(int64_t(op.mem.disp)), 8)},
                                        8));
                                for (size_t k = snaps.size(); k-- > 0;) {
                                    Operand val = Operand::make_loc(snaps[k].second);
                                    if (width < 8)
                                        val = Operand::make_loc(compute(
                                            Op::Cast, {val}, width));
                                    Operand eq = Operand::make_loc(compute(
                                        Op::Eq,
                                        {diff, Operand::make_imm(
                                                   uint64_t(snaps[k].first), 8)},
                                        8));
                                    result = Operand::make_loc(compute(
                                        Op::Select, {eq, val, result}, width));
                                }
                            };
                            if (prov.kind == 2 || prov.kind == 4)
                                add_selects(overflow_base_addr_, stack_arg_snap_);
                            if (prov.kind == 1 || prov.kind == 4)
                                add_selects(save_base_addr_, arg_snap_);
                            // Park the selected value in a synthetic slot
                            // and load it back: a bare select chain assigned
                            // to a register can be materialised as just its
                            // fallback load by later stages.
                            Location park = Location::temp_loc(new_temp(), 8);
                            const int64_t synth_off =
                                -300000 - int64_t(park.temp) * 8;
                            assign(Location::stack_loc(synth_off, 8), result);
                            Location addr = compute_imm(
                                Op::AddrOf, uint64_t(synth_off), 8);
                            RawStmt& store = emit(RawStmt::Kind::Store);
                            store.store_addr = addr;
                            store.srcs.push_back(result);
                            store.width = width;
                            out = Operand::make_loc(compute(
                                Op::Load, {Operand::make_loc(addr)}, width));
                            return true;
                        }
                    }
                }
            }
            {
                // A load through a register known to hold `base + offset`
                // for a fixed data base: rebuild the address from the base
                // and the offset snapshot instead of the register value, so
                // the address expression is exact at this point.
                if (op.mem.base != X86_REG_RIP && op.mem.base != X86_REG_INVALID &&
                    op.mem.base != X86_REG_RSP && op.mem.base != X86_REG_RBP &&
                    op.mem.index == X86_REG_INVALID) {
                    RegMap br{};
                    if (map_reg(op.mem.base, br)) {
                        auto ai = reg_addr_base_.find(br.cell);
                        if (ai != reg_addr_base_.end() && ai->second.has_offset) {
                            uint64_t addr_base =
                                ai->second.base + uint64_t(int64_t(op.mem.disp));
                            const Section* sec = bin_.section_containing(addr_base);
                            if (sec && !sec->executable && width < 8) {
                                Location addr = compute(
                                    Op::Add,
                                    {Operand::make_imm(addr_base, 8),
                                     Operand::make_loc(ai->second.offset)}, 8);
                                out = Operand::make_loc(compute(
                                    Op::Load, {Operand::make_loc(addr)}, width));
                                return true;
                            }
                        }
                    }
                }
            }
            if (width >= 8) {
                // A qword load from a table of relocated code pointers
                // (`mov rax,[table+rcx*8]`, `call *[rbx+r14]`, `jmp [r11]`):
                // the recovered data table holds zeroes where the relocations
                // were, so the loaded value would be 0 in the reconstruction.
                // Select the known entry by the slot address instead, with
                // the original load as the fallback for an address outside
                // the known slots. Only immutable tables are rewritten: a
                // writable function-pointer table can be mutated at runtime,
                // and its current contents are the semantics.
                uint64_t slot_base = 0;
                bool have_base = false;
                AddrProv base_prov;
                bool have_prov = false;
                // `call *(%rbx,%r14,1)` with r14 = entries: the constant
                // table base sits in the index register and the dynamic
                // offset in the base register.
                bool swapped = false;
                AddrProv index_prov;
                bool have_index_prov = false;
                if (op.mem.base == X86_REG_RIP) {
                    slot_base = rip_target_ + uint64_t(int64_t(op.mem.disp));
                    have_base = true;
                } else if (op.mem.base == X86_REG_INVALID) {
                    slot_base = uint64_t(int64_t(op.mem.disp));
                    have_base = op.mem.index != X86_REG_INVALID;
                } else if (op.mem.base != X86_REG_RSP && op.mem.base != X86_REG_RBP) {
                    RegMap br{};
                    if (map_reg(op.mem.base, br)) {
                        auto ci = reg_const_.find(br.cell);
                        auto si = reg_table_slot_.find(br.cell);
                        auto ai = reg_addr_base_.find(br.cell);
                        if (ci != reg_const_.end()) {
                            slot_base = ci->second + uint64_t(int64_t(op.mem.disp));
                            have_base = true;
                        } else if (si != reg_table_slot_.end()) {
                            slot_base = si->second + uint64_t(int64_t(op.mem.disp));
                            have_base = true;
                        } else if (ai != reg_addr_base_.end()) {
                            slot_base = ai->second.base + uint64_t(int64_t(op.mem.disp));
                            have_base = true;
                            base_prov = ai->second;
                            have_prov = true;
                        }
                    }
                }
                if (!have_base && op.mem.index != X86_REG_INVALID && op.mem.scale == 1 &&
                    op.mem.base != X86_REG_INVALID && op.mem.base != X86_REG_RIP &&
                    op.mem.base != X86_REG_RSP && op.mem.base != X86_REG_RBP) {
                    RegMap ir{};
                    if (map_reg(op.mem.index, ir)) {
                        auto ci = reg_const_.find(ir.cell);
                        auto ai = reg_addr_base_.find(ir.cell);
                        if (ci != reg_const_.end()) {
                            slot_base = ci->second + uint64_t(int64_t(op.mem.disp));
                            have_base = true;
                            swapped = true;
                        } else if (ai != reg_addr_base_.end()) {
                            slot_base = ai->second.base + uint64_t(int64_t(op.mem.disp));
                            have_base = true;
                            swapped = true;
                            index_prov = ai->second;
                            have_index_prov = true;
                        }
                    }
                }
                const Section* sec = have_base ? bin_.section_containing(slot_base) : nullptr;
                if (sec && !sec->executable &&
                    (!sec->writable || sec->name == ".data.rel.ro" ||
                     sec->name.rfind(".rodata", 0) == 0)) {
                    std::vector<std::pair<uint64_t, uint64_t>> slots;
                    for (const auto& r : bin_.relocations) {
                        if (r.offset < slot_base || r.offset >= slot_base + 1024) continue;
                        uint64_t target = 0;
                        if (!slot_target(r.offset, target)) continue;
                        const Section* tsec = bin_.section_containing(target);
                        if (tsec && tsec->executable) slots.emplace_back(r.offset, target);
                    }
                    std::sort(slots.begin(), slots.end());
                    slots.erase(std::unique(slots.begin(), slots.end()), slots.end());
                    if (!slots.empty() && slots.size() <= 64) {
                        // Offset of the addressed slot from slot_base, when
                        // it can be named directly (index*scale, and/or the
                        // offset snapshot of a derived address register).
                        // Comparing the offset is exact and avoids depending
                        // on the materialised address register value.
                        Operand offset_op;
                        bool have_offset = false;
                        if (have_prov && base_prov.has_offset) {
                            offset_op = Operand::make_loc(base_prov.offset);
                            have_offset = true;
                        }
                        if (swapped) {
                            RegMap br{};
                            if (map_reg(op.mem.base, br)) {
                                Location snap = Location::temp_loc(new_temp(), 8);
                                assign(snap, Operand::make_loc(Location::reg_loc(br.cell, 8)));
                                Operand term = Operand::make_loc(snap);
                                if (have_index_prov && index_prov.has_offset)
                                    term = Operand::make_loc(compute(
                                        Op::Add,
                                        {Operand::make_loc(index_prov.offset), term}, 8));
                                offset_op = term;
                                have_offset = true;
                            }
                        } else if (op.mem.index != X86_REG_INVALID) {
                            RegMap ir{};
                            if (map_reg(op.mem.index, ir)) {
                                Location snap = Location::temp_loc(new_temp(), 8);
                                assign(snap, Operand::make_loc(Location::reg_loc(ir.cell, 8)));
                                Operand term = Operand::make_loc(snap);
                                if (op.mem.scale > 1)
                                    term = Operand::make_loc(compute(
                                        Op::Mul,
                                        {term, Operand::make_imm(
                                                   uint64_t(op.mem.scale), 8)},
                                        8));
                                if (have_offset)
                                    term = Operand::make_loc(compute(
                                        Op::Add, {offset_op, term}, 8));
                                offset_op = term;
                                have_offset = true;
                            }
                        }
                        Location addr_loc;
                        bool have_addr = false;
                        if (have_offset) {
                            addr_loc = compute(
                                Op::Add,
                                {Operand::make_imm(slot_base, 8), offset_op}, 8);
                            have_addr = true;
                        } else {
                            MemRef m = resolve_mem(op, width, cur_sp);
                            if (!m.ok) return false;
                            if (!m.direct) {
                                addr_loc = m.loc;
                                have_addr = true;
                            }
                        }
                        if (have_addr) {
                            Operand result = Operand::make_loc(compute(
                                Op::Load, {Operand::make_loc(addr_loc)}, width));
                            for (auto it = slots.rbegin(); it != slots.rend(); ++it) {
                                Operand eq = have_offset
                                    ? Operand::make_loc(compute(
                                          Op::Eq,
                                          {offset_op,
                                           Operand::make_imm(it->first - slot_base, 8)},
                                          8))
                                    : Operand::make_loc(compute(
                                          Op::Eq,
                                          {Operand::make_loc(addr_loc),
                                           Operand::make_imm(it->first, 8)},
                                          8));
                                result = Operand::make_loc(compute(
                                    Op::Select,
                                    {eq, Operand::make_imm(it->second, 8), result}, 8));
                            }
                            out = result;
                            return true;
                        }
                    }
                }
            }
            MemRef m = resolve_mem(op, width, cur_sp);
            if (!m.ok) return false;
            if (m.direct) {
                out = Operand::make_loc(m.loc);
                return true;
            }
            out = Operand::make_loc(compute(Op::Load, {Operand::make_loc(m.loc)}, width));
            return true;
        }
        default:
            mark_incomplete("unsupported operand kind", cur_ ? cur_->end : fn_.entry);
            return false;
    }
}

bool X86Lifter::write_operand(const cs_x86_op& op, const Operand& src, uint8_t width,
                              int64_t cur_sp) {
    if (op.type == X86_OP_REG) return reg_write(op.reg, src, width);
    if (op.type == X86_OP_MEM) {
        if (is_varargs_ && op.mem.index == X86_REG_INVALID &&
            op.mem.base != X86_REG_RIP && op.mem.base != X86_REG_INVALID &&
            op.mem.base != X86_REG_RSP && op.mem.base != X86_REG_RBP) {
            RegMap br{};
            if (map_reg(op.mem.base, br)) {
                auto pi = reg_ptr_.find(br.cell);
                if (pi != reg_ptr_.end() && pi->second.kind == 3) {
                    assign(Location::stack_loc(
                               pi->second.stack_off + int64_t(op.mem.disp), width),
                           src);
                    return true;
                }
            }
        }
        MemRef m = resolve_mem(op, width, cur_sp);
        if (!m.ok) return false;
        if (m.direct) {
            assign(m.loc, src);
            return true;
        }
        RawStmt& s = emit(RawStmt::Kind::Store);
        s.store_addr = m.loc;
        s.srcs.push_back(src);
        s.width = width;
        return true;
    }
    mark_incomplete("unsupported store destination", cur_ ? cur_->end : fn_.entry);
    return false;
}

// ---------------------------------------------------------------------------
// Flags
// ---------------------------------------------------------------------------
void X86Lifter::flags_from_result(const Operand& r, uint8_t width) {
    flags_.valid = true;
    flags_.is_test = false;
    flags_.is_fcmp = false;
    flags_.a = r;
    flags_.b = Operand::make_imm(0, width);
    // Equality and sign test the produced value. Without recording it here a
    // stale `result` from an earlier `sub` survives into this instruction's
    // branch (`sub x,1; add y,2; je` would test the subtraction).
    flags_.result = r;
    flags_.has_result = true;
    flags_.width = width;
    flags_.kind = FlagState::Kind::Unknown;
    flags_.result_snap = r;
    flags_.has_result_snap = true;
    flags_.has_ovf = false;
    flags_.has_carry = false;
}

bool X86Lifter::ovf_operand(Operand& out) {
    const uint8_t w = flags_.width;
    if (flags_.has_ovf) {
        out = flags_.ovf;
        return true;
    }
    switch (flags_.kind) {
        case FlagState::Kind::Logic:
        case FlagState::Kind::Test:
            out = Operand::make_imm(0, w);  // logic ops clear OF
            return true;
        case FlagState::Kind::Cmp:
        case FlagState::Kind::Sub:
        case FlagState::Kind::Add: {
            // a+b: sign(~(a^b) & (a^result)); a-b: sign((a^b) & (a^result)).
            Operand r = flags_.has_result_snap
                            ? flags_.result_snap
                            : Operand::make_loc(
                                  compute(Op::Sub, {flags_.a, flags_.b}, w));
            Operand x1 = Operand::make_loc(compute(Op::Xor, {flags_.a, flags_.b}, w));
            if (flags_.kind == FlagState::Kind::Add)
                x1 = Operand::make_loc(compute(Op::Not, {x1}, w));
            Operand x = Operand::make_loc(compute(
                Op::And,
                {x1, Operand::make_loc(compute(Op::Xor, {flags_.a, r}, w))}, w));
            out = Operand::make_loc(
                compute(Op::Lt, {x, Operand::make_imm(0, w)}, w, true));
            flags_.ovf = out;
            flags_.has_ovf = true;
            return true;
        }
        default:
            return false;
    }
}

bool X86Lifter::carry_operand(Operand& out) {
    const uint8_t w = flags_.width;
    if (flags_.has_carry) {
        out = flags_.carry;
        return true;
    }
    switch (flags_.kind) {
        case FlagState::Kind::Logic:
        case FlagState::Kind::Test:
            out = Operand::make_imm(0, w);  // logic ops clear CF
            return true;
        case FlagState::Kind::Cmp:
        case FlagState::Kind::Sub:
            out = Operand::make_loc(compute(Op::ULt, {flags_.a, flags_.b}, w));
            break;
        case FlagState::Kind::Add: {
            // The sum wrapped below an operand. result_snap is the computed
            // sum; `result` may name the destination register, which a
            // later write could have changed before the carry is tested.
            if (!flags_.has_result_snap) return false;
            out = Operand::make_loc(
                compute(Op::ULt, {flags_.result_snap, flags_.a}, w));
            break;
        }
        default:
            return false;
    }
    flags_.carry = out;
    flags_.has_carry = true;
    return true;
}

// A later `jne`/`jle` tests the value the instruction produced, so the flag
// operand must name the destination *as it now stands*. Handing the condition
// the arithmetic expression instead makes it re-read a variable that this very
// instruction has already overwritten: `add $-8,%eax; jne` would be rendered as
// `result = result - 8; while (result - 8 != 0)`, which subtracts twice and never
// terminates. Reading the destination back keeps the condition on the value the
// variable holds, which is also what the machine tests.
Operand X86Lifter::flag_value(const cs_x86_op& dst, const Operand& computed, uint8_t width,
                              int64_t cur_sp) {
    if (dst.type == X86_OP_REG) {
        Operand f;
        if (reg_read(dst.reg, width, f)) return f;
    }
    return computed;
}

bool X86Lifter::condition(int cc, Operand& out) {
    if (!flags_.valid) {
        mark_incomplete("branch condition depends on unmodelled flags",
                        cur_ ? cur_->end : fn_.entry);
        return false;
    }
    // A float comparison set the flags from an ordered compare of two lanes.
    // The condition is the source-level predicate those flags stand for, so it
    // is computed from the operands: `ucomiss x,y; setb` is `x < y`, and the
    // parity flag is the unordered test that SETP/SETNP ask for.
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
                mark_incomplete("float comparison condition not modelled",
                                cur_ ? cur_->end : fn_.entry);
                return false;
        }
        const std::string helper = std::string("binoryx_fcmp") + cond +
                                   (flags_.fcmp_double ? "_sd" : "_ss");
        out = Operand::make_loc(intrinsic_value(helper.c_str(), {flags_.fa, flags_.fb}));
        return true;
    }
    Operand a = flags_.a, b = flags_.b;
    const uint8_t w = flags_.width;
    if (flags_.is_test) {
        a = b.is_imm ? and_with_imm(a, b.imm, w)
                     : Operand::make_loc(compute(Op::And, {a, b}, w));
        b = Operand::make_imm(0, w);
    }
    auto cmp = [&](Op op, bool sign) {
        return Operand::make_loc(compute(op, {a, b}, w, sign));
    };
    // Equality is a property of the result (`sub x,1; jne` tests the new value),
    // while ordered tests are exact on the operands even when the subtraction
    // overflows. Using the result for equality is also what keeps a do/while
    // condition reading the variable's current value.
    auto eq = [&](Op op) {
        if (flags_.has_result)
            return Operand::make_loc(
                compute(op, {flags_.result, Operand::make_imm(0, w)}, w));
        return cmp(op, false);
    };
    // Ordered tests after a cmp/sub/test read the operands directly; after
    // any other operation they are the flag bits themselves: CF for the
    // unsigned family, SF xor OF for the signed family (`add` then `jl` is
    // not `result < 0` when the addition overflowed, and `jae` after an
    // add is the carry, not `result >= 0`).
    const bool ordered_operands =
        flags_.kind == FlagState::Kind::Cmp || flags_.kind == FlagState::Kind::Sub ||
        flags_.kind == FlagState::Kind::Test || flags_.is_test;
    auto sign_bit = [&]() {
        if (flags_.has_result)
            return Operand::make_loc(compute(
                Op::Lt, {flags_.result, Operand::make_imm(0, w)}, w, true));
        if (flags_.has_result_snap)
            return Operand::make_loc(compute(
                Op::Lt, {flags_.result_snap, Operand::make_imm(0, w)}, w, true));
        // SF after a cmp is the sign of a-b, which is not `a < b` when the
        // subtraction overflows.
        Operand diff = Operand::make_loc(compute(Op::Sub, {a, b}, w));
        return Operand::make_loc(
            compute(Op::Lt, {diff, Operand::make_imm(0, w)}, w, true));
    };
    auto not_ = [&](const Operand& v) {
        return Operand::make_loc(compute(Op::Eq, {v, Operand::make_imm(0, w)}, w));
    };
    switch (cc) {
        case CC_E: out = eq(Op::Eq); break;
        case CC_NE: out = eq(Op::Ne); break;
        case CC_B: case CC_AE: case CC_BE: case CC_A: {
            if (ordered_operands) {
                out = cmp(cc == CC_B    ? Op::ULt
                          : cc == CC_AE ? Op::UGe
                          : cc == CC_BE ? Op::ULe
                                        : Op::UGt,
                          false);
                break;
            }
            Operand cf;
            if (!carry_operand(cf)) {
                mark_incomplete("carry flag not modelled for this operation",
                                cur_ ? cur_->end : fn_.entry);
                return false;
            }
            if (cc == CC_B) out = cf;
            else if (cc == CC_AE) out = not_(cf);
            else if (cc == CC_BE)
                out = Operand::make_loc(compute(Op::Or, {cf, eq(Op::Eq)}, w));
            else
                out = Operand::make_loc(compute(Op::And, {not_(cf), eq(Op::Ne)}, w));
            break;
        }
        case CC_L: case CC_GE: case CC_LE: case CC_G: {
            if (ordered_operands) {
                out = cmp(cc == CC_L    ? Op::Lt
                          : cc == CC_GE ? Op::Ge
                          : cc == CC_LE ? Op::Le
                                        : Op::Gt,
                          true);
                break;
            }
            Operand of;
            if (!ovf_operand(of)) {
                mark_incomplete("overflow flag not modelled for this operation",
                                cur_ ? cur_->end : fn_.entry);
                return false;
            }
            Operand lt = Operand::make_loc(compute(Op::Xor, {sign_bit(), of}, w));
            if (cc == CC_L) out = lt;
            else if (cc == CC_GE) out = not_(lt);
            else if (cc == CC_LE)
                out = Operand::make_loc(compute(Op::Or, {eq(Op::Eq), lt}, w));
            else
                out = Operand::make_loc(compute(Op::And, {eq(Op::Ne), not_(lt)}, w));
            break;
        }
        case CC_S: out = sign_bit(); break;
        case CC_NS: out = not_(sign_bit()); break;
        case CC_O: case CC_NO: {
            Operand of;
            if (!ovf_operand(of)) {
                mark_incomplete("overflow flag not modelled for this operation",
                                cur_ ? cur_->end : fn_.entry);
                return false;
            }
            out = (cc == CC_O) ? of : not_(of);
            break;
        }
        case CC_P: case CC_NP: {
            // PF is the even parity of the low result byte (for a float
            // compare it is the unordered test, handled above).
            Operand r;
            if (flags_.has_result_snap) r = flags_.result_snap;
            else if (flags_.has_result) r = flags_.result;
            else if (flags_.is_test) r = a;  // a & b, computed above
            else r = Operand::make_loc(compute(Op::Sub, {flags_.a, flags_.b}, w));
            Operand x = Operand::make_loc(
                compute(Op::And, {r, Operand::make_imm(0xff, w)}, w));
            x = Operand::make_loc(compute(
                Op::Xor,
                {x, Operand::make_loc(compute(Op::Shr, {x, Operand::make_imm(4, w)}, w))},
                w));
            x = Operand::make_loc(compute(
                Op::Xor,
                {x, Operand::make_loc(compute(Op::Shr, {x, Operand::make_imm(2, w)}, w))},
                w));
            x = Operand::make_loc(compute(
                Op::Xor,
                {x, Operand::make_loc(compute(Op::Shr, {x, Operand::make_imm(1, w)}, w))},
                w));
            Operand odd = Operand::make_loc(
                compute(Op::And, {x, Operand::make_imm(1, w)}, w));
            out = (cc == CC_P) ? not_(odd) : odd;
            break;
        }
        default:
            mark_incomplete("condition code not modelled",
                            cur_ ? cur_->end : fn_.entry);
            return false;
    }
    return true;
}

// ---------------------------------------------------------------------------
// Partitioning
// ---------------------------------------------------------------------------
void X86Lifter::partition() {
    const size_t n = range_->count();
    std::set<uint64_t> leaders;
    leaders.insert(fn_.entry);
    // A computed-goto label may be reached only through its table, with no
    // direct branch naming it; the relocated table entries are the evidence
    // that it starts a block.
    for (uint64_t t : intra_targets_) leaders.insert(t);
    // Relative jump-table pre-scan: `lea base,[rip+table]` (hoisted, often
    // into the entry block) + `movsxd d,[base+idx*4]` + `add d,base` +
    // `jmp d`. The case targets are named by no direct branch, so without
    // this scan they are not leaders: a case body that does not happen to
    // follow a jump/ret is merged into the previous block and the switch
    // built at lift time silently loses that case (measured: vm_dispatch
    // at O2 kept only case 0/default and case 8 of 9, degenerating the
    // interpreter loop). Entries are signed offsets from the table base,
    // exactly as lift_switch_table reads them; require >= 3 consecutive
    // in-function instruction-boundary targets before trusting a table.
    {
        std::set<uint64_t> boundary;
        for (size_t i = 0; i < n; ++i) boundary.insert(range_->insns()[i].address);
        const uint64_t hi = limit_ > fn_.entry ? limit_ : fn_.entry;
        std::map<uint16_t, uint64_t> consts;
        std::set<uint16_t> scaled;  // cells holding index*4 (O0 shape)
        for (size_t i = 0; i < n; ++i) {
            const cs_insn& ins = range_->insns()[i];
            if (!ins.detail || !ins.mnemonic) continue;
            const cs_x86& x = ins.detail->x86;
            const std::string mn = strip_hint_prefixes(ins.mnemonic);
            auto cell_of = [](unsigned r, uint16_t& c) {
                RegMap m{};
                if (!map_reg(r, m)) return false;
                c = m.cell;
                return true;
            };
            if (mn == "lea" && x.op_count == 2 &&
                x.operands[0].type == X86_OP_REG &&
                x.operands[1].type == X86_OP_MEM &&
                x.operands[1].mem.index == X86_REG_INVALID &&
                x.operands[1].mem.base == X86_REG_RIP) {
                uint16_t c = 0;
                if (cell_of(x.operands[0].reg, c)) {
                    consts[c] = ins.address + ins.size +
                                uint64_t(int64_t(x.operands[1].mem.disp));
                    scaled.erase(c);
                }
                continue;
            }
            if (mn == "lea" && x.op_count == 2 &&
                x.operands[0].type == X86_OP_REG &&
                x.operands[1].type == X86_OP_MEM &&
                x.operands[1].mem.base == X86_REG_INVALID &&
                x.operands[1].mem.index != X86_REG_INVALID &&
                x.operands[1].mem.scale == 4 &&
                x.operands[1].mem.disp == 0) {
                uint16_t c = 0;
                if (cell_of(x.operands[0].reg, c)) {
                    scaled.insert(c);
                    consts.erase(c);
                }
                continue;
            }
            if ((mn == "movsxd" || mn == "movslq" || mn == "mov") &&
                x.op_count == 2 && x.operands[0].type == X86_OP_REG &&
                x.operands[1].type == X86_OP_MEM &&
                x.operands[1].mem.index != X86_REG_INVALID &&
                (x.operands[1].mem.scale == 4 ||
                 x.operands[1].mem.scale == 1)) {
                const auto& mem = x.operands[1].mem;
                uint64_t table = 0;
                bool known = false;
                if (mem.scale == 1 && mem.disp == 0 &&
                    mem.base != X86_REG_INVALID &&
                    mem.base != X86_REG_RIP) {
                    // O0 shape: one register is the table, other index*4.
                    uint16_t a = 0, b = 0;
                    if (cell_of(mem.base, a) && cell_of(mem.index, b)) {
                        auto ca = consts.find(a), cb = consts.find(b);
                        if (ca != consts.end() && scaled.count(b)) {
                            table = ca->second; known = true;
                        } else if (cb != consts.end() && scaled.count(a)) {
                            table = cb->second; known = true;
                        }
                    }
                } else if (mem.base == X86_REG_RIP) {
                    table = ins.address + ins.size + uint64_t(int64_t(mem.disp));
                    known = true;
                } else if (mem.base != X86_REG_INVALID) {
                    uint16_t bc = 0;
                    auto it = cell_of(mem.base, bc) ? consts.find(bc)
                                                    : consts.end();
                    if (it != consts.end()) {
                        table = it->second + uint64_t(int64_t(mem.disp));
                        known = true;
                    }
                }
                if (known) {
                    std::vector<uint64_t> targets;
                    for (uint64_t k = 0; k < 256; ++k) {
                        const uint8_t* e = bin_.vaddr_to_ptr(table + k * 4, 4);
                        if (!e) break;
                        const int64_t off = int64_t(int32_t(
                            uint32_t(e[0]) | (uint32_t(e[1]) << 8) |
                            (uint32_t(e[2]) << 16) | (uint32_t(e[3]) << 24)));
                        const uint64_t t = uint64_t(int64_t(table) + off);
                        if (t < fn_.entry || t >= hi || !boundary.count(t))
                            break;
                        targets.push_back(t);
                    }
                    if (targets.size() >= 3)
                        for (uint64_t t : targets) {
                            leaders.insert(t);
                            table_targets_.insert(t);
                        }
                }
            }
            // Any other write to a register kills its table-base constant.
            if (x.op_count >= 1 && x.operands[0].type == X86_OP_REG &&
                mn != "cmp" && mn != "test" && mn.rfind("j", 0) != 0) {
                uint16_t c = 0;
                if (cell_of(x.operands[0].reg, c)) {
                    consts.erase(c);
                    scaled.erase(c);
                }
            }
            if (mn == "call") { consts.clear(); scaled.clear(); }
        }
    }
    for (size_t i = 0; i < n; ++i) {
        const cs_insn& ins = range_->insns()[i];
        if (DecodedRange::in_group(ins, kGroupJump)) {
            if (ins.detail && ins.detail->x86.op_count > 0 &&
                ins.detail->x86.operands[0].type == X86_OP_IMM) {
                const uint64_t t = uint64_t(ins.detail->x86.operands[0].imm);
                leaders.insert(t);
                ++branch_target_hits_[t];
            }
            leaders.insert(ins.address + ins.size);
        } else if (DecodedRange::in_group(ins, kGroupRet)) {
            leaders.insert(ins.address + ins.size);
        }
        // An indirect call is lifted as a switch dispatch whose arms rejoin
        // at the following instruction, so that instruction starts a block.
        // A REP string instruction likewise becomes a synthetic loop whose
        // exit rejoins at the following instruction.
        if (ins.mnemonic && ins.detail && ins.detail->x86.op_count > 0) {
            const std::string mn = strip_hint_prefixes(ins.mnemonic);
            if ((mn == "call" && ins.detail->x86.operands[0].type != X86_OP_IMM) ||
                parse_string_insn(mn, ins.detail->x86).rep)
                leaders.insert(ins.address + ins.size);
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
            const bool ends = DecodedRange::in_group(ins, kGroupJump) ||
                              DecodedRange::in_group(ins, kGroupRet) ||
                              (ins.mnemonic && ins.detail &&
                               parse_string_insn(strip_hint_prefixes(ins.mnemonic),
                                                 ins.detail->x86)
                                   .rep);
            ++j;
            if (ends) break;
        }
        fn_.blocks.push_back(b);
        ++block_id;
        i = j;
    }
    fn_.end = fn_.blocks.empty() ? fn_.entry : fn_.blocks.back().end;
}

void X86Lifter::analyse_stack() {
    const size_t nb = fn_.blocks.size();
    sp_in_.assign(nb, kUnknownSp);
    sp_out_.assign(nb, kUnknownSp);
    succ_addrs_.assign(nb, {});
    if (nb == 0) return;
    sp_in_[0] = 0;

    std::map<uint64_t, uint32_t> start_to_block;
    for (size_t i = 0; i < nb; ++i) start_to_block[fn_.blocks[i].start] = uint32_t(i);

    for (size_t bi = 0; bi < nb; ++bi) {
        int last = -1;
        for (size_t k = 0; k < insn_block_.size(); ++k)
            if (insn_block_[k] == bi) last = int(k);
        if (last < 0) continue;
        const cs_insn& ins = range_->insns()[last];
        const bool is_jump = DecodedRange::in_group(ins, kGroupJump);
        const bool is_ret = DecodedRange::in_group(ins, kGroupRet);
        if (is_jump && ins.detail && ins.detail->x86.op_count > 0) {
            if (ins.detail->x86.operands[0].type == X86_OP_IMM)
                succ_addrs_[bi].push_back(uint64_t(ins.detail->x86.operands[0].imm));
            else
                // Indirect jump: the relative-table case targets are its
                // successors, so case blocks inherit the dispatch block's
                // stack height (and flag/x87 predecessor agreement sees
                // the real edge) instead of staying unknown.
                for (uint64_t t : table_targets_) succ_addrs_[bi].push_back(t);
        }
        if (!is_ret) {
            // An unconditional jump has no fallthrough successor. Recording
            // one makes the block after the jump inherit this block's exit
            // flags (and stack height) as a phantom predecessor: in
            // bst_insert the `jmp` over the jle block conflicted with the
            // cmp block that really reaches it, and the second test of the
            // same comparison lost its flags.
            const bool unconditional =
                is_jump && ins.mnemonic &&
                strip_hint_prefixes(ins.mnemonic) == "jmp";
            if (!unconditional &&
                !(is_jump && ins.detail && ins.detail->x86.op_count > 0 &&
                  ins.detail->x86.operands[0].type != X86_OP_IMM))
                succ_addrs_[bi].push_back(ins.address + ins.size);
        }
    }

    bool changed = true;
    int guard = 0;
    while (changed && guard++ < 128) {
        changed = false;
        for (size_t bi = 0; bi < nb; ++bi) {
            if (sp_in_[bi] == kUnknownSp) continue;
            int64_t sp = sp_in_[bi];
            bool unknown = false;
            for (size_t k = 0; k < insn_block_.size(); ++k) {
                if (insn_block_[k] != bi) continue;
                const cs_insn& ins = range_->insns()[k];
                const std::string mn = ins.mnemonic ? ins.mnemonic : "";
                const cs_x86& x = ins.detail->x86;
                if (mn == "push") {
                    sp -= 8;
                } else if (mn == "pop") {
                    sp += 8;
                } else if ((mn == "sub" || mn == "add") && x.op_count == 2 &&
                           x.operands[0].type == X86_OP_REG && x.operands[0].reg == X86_REG_RSP &&
                           x.operands[1].type == X86_OP_IMM) {
                    sp += (mn == "sub") ? -int64_t(x.operands[1].imm) : int64_t(x.operands[1].imm);
                } else if ((mn == "mov" || mn == "lea") && x.op_count == 2 &&
                           x.operands[0].type == X86_OP_REG &&
                           x.operands[0].reg == X86_REG_RSP) {
                    unknown = true;
                } else if (mn == "leave" || mn == "ret") {
                    unknown = true;
                }
            }
            if (unknown) {
                if (sp_out_[bi] != kUnknownSp) {
                    sp_out_[bi] = kUnknownSp;
                    changed = true;
                }
                continue;
            }
            if (sp_out_[bi] != sp) {
                sp_out_[bi] = sp;
                changed = true;
            }
            for (uint64_t sa : succ_addrs_[bi]) {
                auto it = start_to_block.find(sa);
                if (it == start_to_block.end()) continue;
                if (sp_in_[it->second] == kUnknownSp) {
                    sp_in_[it->second] = sp;
                    changed = true;
                }
            }
        }
    }
}

void X86Lifter::detect_frame_pointer() {
    has_frame_pointer_ = false;
    rbp_off_ = kUnknownSp;
    const size_t n = std::min<size_t>(range_->count(), 8);
    for (size_t i = 0; i < n; ++i) {
        const cs_insn& ins = range_->insns()[i];
        const std::string mn = ins.mnemonic ? ins.mnemonic : "";
        const cs_x86& x = ins.detail->x86;
        if (mn == "mov" && x.op_count == 2 && x.operands[0].type == X86_OP_REG &&
            x.operands[0].reg == X86_REG_RBP && x.operands[1].type == X86_OP_REG &&
            x.operands[1].reg == X86_REG_RSP) {
            has_frame_pointer_ = true;
            fn_.uses_frame_pointer = true;
            int64_t sp = 0;
            for (size_t k = 0; k <= i; ++k) {
                const cs_insn& e = range_->insns()[k];
                const std::string emn = e.mnemonic ? e.mnemonic : "";
                if (emn == "push") sp -= 8;
            }
            rbp_off_ = sp;
            fn_.frame_base_off = sp;
            return;
        }
    }
}

// ---------------------------------------------------------------------------
// Indirect calls
// ---------------------------------------------------------------------------
// Snapshot the argument registers into temps. Every arm of an indirect-call
// dispatch reads the arguments, and a register read re-rendered at each arm
// would name whatever the register holds by then, not what it held at the
// call.
std::vector<Operand> X86Lifter::snapshot_args(int int_argc, int fp_argc,
                                              int int_pad_from) {
    std::vector<Operand> args;
    for (int i = 0; i < int_argc && i < int(ai_.int_args.size()); ++i) {
        if (int_pad_from >= 0 && i >= int_pad_from) {
            // Variadic padding slot the caller never wrote: pass zero, do
            // not read the register.  Reading it would make it a live-in
            // parameter of the caller and shift every FP parameter after
            // it out of its ABI slot (measured: fx_sum3(double,double,
            // double) gained five integer parameters and read a from r9).
            args.push_back(Operand::make_imm(0, 8));
            continue;
        }
        Location t = Location::temp_loc(new_temp(), 8);
        assign(t, Operand::make_loc(Location::reg_loc(ai_.int_args[size_t(i)], 8)));
        args.push_back(Operand::make_loc(t));
    }
    for (int i = 0; i < fp_argc && i < int(ai_.fp_args.size()); ++i) {
        Location t = Location::temp_loc(new_temp(), 8);
        assign(t, Operand::make_loc(Location::reg_loc(ai_.fp_args[size_t(i)], 8)));
        args.push_back(Operand::make_loc(t));
    }
    return args;
}

Location X86Lifter::snapshot_target(const cs_x86_op& op, const Operand& t,
                                    int64_t cur_sp) {
    bool have_const = t.is_imm;
    uint64_t const_val = t.is_imm ? t.imm : 0;
    bool have_source = false;
    int64_t source_off = 0;
    if (op.type == X86_OP_REG) {
        RegMap rm{};
        if (map_reg(op.reg, rm)) {
            auto ci = reg_const_.find(rm.cell);
            if (ci != reg_const_.end()) {
                have_const = true;
                const_val = ci->second;
            }
            auto si = reg_stack_source_.find(rm.cell);
            if (si != reg_stack_source_.end()) {
                have_source = true;
                source_off = si->second;
            }
        }
    } else if (op.type == X86_OP_MEM && op.mem.index == X86_REG_INVALID) {
        MemRef m = resolve_mem(op, 8, cur_sp);
        if (m.ok && m.direct && m.loc.kind == Location::Kind::Stack) {
            have_source = true;
            source_off = m.loc.stack_off;
            auto ci = stack_const_.find(source_off);
            if (ci != stack_const_.end()) {
                have_const = true;
                const_val = ci->second;
            }
        }
    }
    if (have_source && !have_const) {
        auto it = target_snap_cache_.find(source_off);
        if (it != target_snap_cache_.end()) return it->second;
    }
    Location snap = Location::temp_loc(new_temp(), 8);
    Operand val = have_const ? Operand::make_imm(const_val, 8) : t;
    if (have_const) {
        assign(snap, Operand::make_loc(compute(
                         Op::Select,
                         {Operand::make_imm(1, 8), val, Operand::make_imm(0, 8)}, 8)));
    } else {
        // Park the target in a synthetic stack slot and load it back. The
        // store is emitted at this point, where the operand still names the
        // target, and the load is a distinct value that later stages
        // materialise into the snapshot temp instead of re-expanding the
        // operand expression at the switch, where its register may hold
        // something else by then (the first call's return value, for the
        // second call through the same pointer).
        const int64_t synth_off = -100000 - int64_t(snap.temp) * 8;
        assign(Location::stack_loc(synth_off, 8), val);
        Location addr = compute_imm(Op::AddrOf, uint64_t(synth_off), 8);
        RawStmt& store = emit(RawStmt::Kind::Store);
        store.store_addr = addr;
        store.srcs.push_back(val);
        store.width = 8;
        assign(snap, Operand::make_loc(compute(
                         Op::Load, {Operand::make_loc(addr)}, 8)));
    }
    // A second use of the snapshot value, so later stages materialise it
    // into this temp at the snapshot point.
    Location use = Location::temp_loc(new_temp(), 8);
    assign(use, Operand::make_loc(snap));
    if (have_source) target_snap_cache_[source_off] = snap;
    return snap;
}

bool X86Lifter::emit_indirect_call(const Operand& target, const std::vector<Operand>& args,
                                   uint64_t continuation) {
    // The target value in the reconstruction is the address the original
    // binary held: a table entry or a `lea` of a function is a bare number
    // once the file is rebuilt, and calling it would jump to that number.
    // Dispatch on the known function entries instead; each arm is a direct
    // call the later stages can name, and the default arm is the original
    // indirect call, so a target outside the image (a callback handed in by
    // the caller) keeps its exact semantics.
    std::set<uint64_t> entries;
    for (const auto& s : bin_.symbols) {
        if (!s.defined || s.kind != SymbolKind::Function || s.size == 0) continue;
        const Section* sec = bin_.section_containing(s.value);
        if (sec && sec->executable) entries.insert(s.value);
    }
    // A dispatch over hundreds of entries would bury the function; past this
    // bound the plain indirect call is kept.
    if (entries.empty() || entries.size() > 48) return false;
    if (continuation != 0 && !block_starts_.count(continuation)) return false;

    auto make_arm = [&](bool indirect, uint64_t callee_addr) {
        RawBlock arm;
        arm.id = uint32_t(fn_.blocks.size());
        arm.start = synthetic_next_;
        synthetic_next_ += 16;
        arm.end = arm.start + 1;
        arm.last_insn_addr = cur_->last_insn_addr;
        RawStmt call;
        call.kind = RawStmt::Kind::Call;
        call.width = 8;
        call.is_indirect_call = indirect;
        call.has_callee = !indirect;
        call.callee_addr = callee_addr;
        if (indirect) call.store_addr = target.loc;
        call.imm = uint64_t(args.size());
        call.srcs = args;
        call.dst = Location::reg_loc(ai_.ret, 8);
        arm.stmts.push_back(call);
        if (continuation != 0) {
            arm.term = TermKind::Jump;
            arm.target = continuation;
        } else {
            RawStmt ret;
            ret.kind = RawStmt::Kind::Ret;
            ret.width = 8;
            ret.srcs.push_back(Operand::make_loc(Location::reg_loc(ai_.ret, 8)));
            arm.stmts.push_back(ret);
            arm.term = TermKind::Return;
        }
        const uint64_t start = arm.start;
        fn_.blocks.push_back(std::move(arm));
        return start;
    };

    // Arm blocks are appended to fn_.blocks; run() reserved capacity for them
    // so the RawBlock references held by the lifting loop stay valid.
    std::vector<std::pair<uint64_t, uint64_t>> cases;
    for (uint64_t entry : entries) cases.emplace_back(entry, make_arm(false, entry));
    const uint64_t fallback = make_arm(true, 0);
    cur_->term = TermKind::Switch;
    cur_->switch_value = target.loc;
    cur_->switch_cases = cases;
    cur_->switch_default = fallback;
    cur_->fallthrough = cur_->end;
    return true;
}


// String instructions. A plain stos/movs/lods/scas/cmps is one element
// transfer plus the pointer step DF selects. The REP form is an explicit
// bounded loop over RCX: a synthetic head block tests RCX, a synthetic body
// block performs one element, decrements RCX and (for cmps/scas) repeats
// while the ZF condition holds, and both exit edges rejoin at the
// instruction after the string instruction, which partition() made a block
// leader. RCX is a uint64_t count decremented to zero, so the loop
// terminates exactly when the hardware loop does; overlapping movs copies
// element by element in DF order, as the hardware does. stos/movs/lods do
// not affect flags. cmps/scas set flags from the last comparison, or leave
// them untouched when RCX starts at zero: the flag state is carried in
// temps initialised from the incoming flags and rewritten by each
// iteration, so both cases are exact.
bool X86Lifter::lift_string(const cs_insn& insn, const StringInsn& si, int64_t cur_sp,
                            bool& terminates) {
    (void)cur_sp;
    const uint8_t w = si.width;
    const int64_t step = df_ ? -int64_t(w) : int64_t(w);
    const bool is_cmp = si.base == "scas" || si.base == "cmps";
    auto reg = [](Cell c) { return Operand::make_loc(Location::reg_loc(c, 8)); };
    auto touch = [&](Cell c) {
        reg_const_.erase(c);
        reg_table_value_.erase(c);
        reg_table_slot_.erase(c);
        reg_addr_base_.erase(c);
        reg_stack_source_.erase(c);
        reg_ptr_.erase(c);
        note_arg_written(c);
    };
    auto bump = [&](Cell c) {
        touch(c);
        assign(Location::reg_loc(c, 8),
               Operand::make_loc(compute(Op::Add,
                                         {reg(c), Operand::make_imm(uint64_t(step), 8)},
                                         8)));
    };
    auto load = [&](Cell c) {
        return Operand::make_loc(compute(Op::Load, {reg(c)}, w));
    };
    auto store = [&](Cell c, const Operand& v) {
        RawStmt& st = emit(RawStmt::Kind::Store);
        st.store_addr = Location::reg_loc(c, 8);
        st.srcs.push_back(v);
        st.width = w;
    };
    auto acc_read = [&]() {
        Operand v;
        const unsigned r = w == 1 ? X86_REG_AL : w == 2 ? X86_REG_AX
                           : w == 4 ? X86_REG_EAX : X86_REG_RAX;
        reg_read(r, w, v);
        return v;
    };

    // One element transfer, emitted into cur_. For cmps/scas the compared
    // operands are snapshotted into fa/fb before the pointer bumps: a load
    // temp re-materialised at its use point would otherwise re-read memory
    // through the already-advanced pointer.
    Location fa, fb, fr, fo, fc;
    Operand va, vb;
    auto emit_body = [&]() {
        if (si.base == "stos") {
            store(x86::RDI, acc_read());
            bump(x86::RDI);
        } else if (si.base == "movs") {
            Operand v = load(x86::RSI);
            store(x86::RDI, v);
            bump(x86::RSI);
            bump(x86::RDI);
        } else if (si.base == "lods") {
            Operand v = load(x86::RSI);
            const unsigned r = w == 1 ? X86_REG_AL : w == 2 ? X86_REG_AX
                               : w == 4 ? X86_REG_EAX : X86_REG_RAX;
            reg_write(r, v, w);
            al_xmm_count_ = -1;
            bump(x86::RSI);
        } else if (si.base == "scas") {
            va = acc_read();
            vb = load(x86::RDI);
            if (fa.valid()) { assign(fa, va); assign(fb, vb); }
            bump(x86::RDI);
        } else {  // cmps
            va = load(x86::RSI);
            vb = load(x86::RDI);
            if (fa.valid()) { assign(fa, va); assign(fb, vb); }
            bump(x86::RSI);
            bump(x86::RDI);
        }
        if (si.base == "stos" || si.base == "movs") last_table_store_.valid = false;
        table_.valid = false;  // rcx/rdi/rsi/rax no longer hold table state
    };

    if (!si.rep) {
        if (is_cmp) {
            fa = Location::temp_loc(new_temp(), w);
            fb = Location::temp_loc(new_temp(), w);
        }
        emit_body();
        if (is_cmp) {
            Location ta = fa;
            Location tb = fb;
            flags_.valid = true;
            flags_.is_test = false;
            flags_.is_fcmp = false;
            flags_.a = Operand::make_loc(ta);
            flags_.b = Operand::make_loc(tb);
            flags_.has_result = false;
            flags_.width = w;
            flags_.kind = FlagState::Kind::Cmp;
            flags_.has_result_snap = false;
            flags_.has_ovf = false;
            flags_.has_carry = false;
        }
        return true;
    }

    const uint64_t continuation = insn.address + insn.size;
    if (!block_starts_.count(continuation)) {
        mark_incomplete("rep string instruction at the end of the function",
                        insn.address);
        return false;
    }

    // Flag temps for cmps/scas, initialised from the incoming flags so a
    // zero count preserves them exactly (ZF/SF/PF are re-encoded into the
    // result temp at this instruction's width; CF/OF ride in their own).
    if (is_cmp) {
        fa = Location::temp_loc(new_temp(), w);
        fb = Location::temp_loc(new_temp(), w);
        fr = Location::temp_loc(new_temp(), w);
        fo = Location::temp_loc(new_temp(), w);
        fc = Location::temp_loc(new_temp(), w);
        auto bin = [&](Op o, const Operand& a, const Operand& b, uint8_t width) {
            return Operand::make_loc(compute(o, {a, b}, width));
        };
        auto imm = [](uint64_t v, uint8_t width) { return Operand::make_imm(v, width); };
        auto parity = [&](const Operand& v, uint8_t width) {
            Operand x = bin(Op::And, v, imm(0xff, width), width);
            x = bin(Op::Xor, x, bin(Op::Shr, x, imm(4, width), width), width);
            x = bin(Op::Xor, x, bin(Op::Shr, x, imm(2, width), width), width);
            x = bin(Op::Xor, x, bin(Op::Shr, x, imm(1, width), width), width);
            return bin(Op::Eq, bin(Op::And, x, imm(1, width), width), imm(0, width),
                       width);
        };
        if (flags_.valid && !flags_.is_fcmp) {
            const uint8_t pw = flags_.width;
            Operand pr;
            if (flags_.has_result_snap) pr = flags_.result_snap;
            else if (flags_.has_result) pr = flags_.result;
            else if (flags_.is_test) pr = bin(Op::And, flags_.a, flags_.b, pw);
            else pr = bin(Op::Sub, flags_.a, flags_.b, pw);
            Operand of0, cf0;
            if (!ovf_operand(of0) || !carry_operand(cf0)) {
                mark_incomplete(
                    "rep cmps/scas may preserve unmodelled CF/OF when rcx=0",
                    insn.address);
                of0 = imm(0, pw);
                cf0 = imm(0, pw);
            }
            auto cast_w = [&](const Operand& v) {
                return v.width == w ? v
                                    : Operand::make_loc(compute(Op::Cast, {v}, w));
            };
            const Operand zf0 = cast_w(bin(Op::Eq, pr, imm(0, pw), pw));
            const Operand sf0s = cast_w(Operand::make_loc(
                compute(Op::Lt, {pr, imm(0, pw)}, pw, true)));
            const Operand pf0 = cast_w(parity(pr, pw));
            Operand base = cast_w(pr);
            auto sel = [&](const Operand& c, const Operand& a, const Operand& b) {
                return Operand::make_loc(compute(Op::Select, {c, a, b}, w));
            };
            Operand fr0 = sel(zf0, imm(0, w), sel(bin(Op::Eq, base, imm(0, w), w),
                                                  imm(1, w), base));
            const uint64_t signbit = 1ull << (uint64_t(w) * 8 - 1);
            Operand cleared = bin(Op::And, fr0, imm(~signbit, w), w);
            fr0 = sel(zf0, imm(0, w),
                      sel(sf0s, bin(Op::Or, fr0, imm(signbit, w), w),
                          sel(bin(Op::Eq, cleared, imm(0, w), w), imm(1, w),
                              cleared)));
            Operand flipped = bin(Op::Xor, fr0, imm(2, w), w);
            fr0 = sel(bin(Op::Ne, parity(fr0, w), pf0, w),
                      sel(bin(Op::Eq, flipped, imm(0, w), w), imm(3, w), flipped),
                      fr0);
            assign(fr, fr0);
            assign(fo, cast_w(of0));
            assign(fc, cast_w(cf0));
        } else {
            mark_incomplete(
                "rep cmps/scas may preserve unmodelled flags when rcx=0",
                insn.address);
            assign(fr, imm(0, w));
            assign(fo, imm(0, w));
            assign(fc, imm(0, w));
        }
        assign(fa, Operand::make_loc(fr));
        assign(fb, imm(0, w));
    }

    // Materialise the implicit registers' entry values in the origin
    // block. They are otherwise consumed only through the loop head's phi,
    // whose entry edge then carries no value and the register loses its
    // parameter (`rep movsb` with src still in rsi at entry).
    {
        std::vector<Cell> implicit = {x86::RCX};
        if (si.base != "lods") implicit.push_back(x86::RDI);
        if (si.base == "movs" || si.base == "lods" || si.base == "cmps")
            implicit.push_back(x86::RSI);
        if (si.base == "stos" || si.base == "scas") implicit.push_back(x86::RAX);
        for (Cell c : implicit) {
            Location snap = Location::temp_loc(new_temp(), 8);
            assign(snap, reg(c));
            assign(Location::reg_loc(c, 8), Operand::make_loc(snap));
        }
    }

    RawBlock* origin = cur_;
    auto make_block = [&]() {
        RawBlock b;
        b.id = uint32_t(fn_.blocks.size());
        b.start = synthetic_next_;
        synthetic_next_ += 16;
        b.end = b.start + 1;
        b.last_insn_addr = insn.address;
        fn_.blocks.push_back(std::move(b));
        return fn_.blocks.size() - 1;
    };
    const size_t head_i = make_block();
    const size_t body_i = make_block();
    const uint64_t head_addr = fn_.blocks[head_i].start;
    const uint64_t body_addr = fn_.blocks[body_i].start;

    origin->term = TermKind::Jump;
    origin->target = head_addr;

    cur_ = &fn_.blocks[head_i];
    {
        Operand nonzero = Operand::make_loc(
            compute(Op::Ne, {reg(x86::RCX), Operand::make_imm(0, 8)}, 8));
        cur_->term = TermKind::CondJump;
        cur_->target = body_addr;
        cur_->fallthrough = continuation;
        cur_->cond = nonzero.loc;
    }

    cur_ = &fn_.blocks[body_i];
    emit_body();
    if (is_cmp) {
        const Operand fa_op = Operand::make_loc(fa);
        const Operand fb_op = Operand::make_loc(fb);
        assign(fr, Operand::make_loc(compute(Op::Sub, {fa_op, fb_op}, w)));
        Operand x = Operand::make_loc(compute(
            Op::And,
            {Operand::make_loc(compute(Op::Xor, {fa_op, fb_op}, w)),
             Operand::make_loc(compute(Op::Xor, {fa_op, Operand::make_loc(fr)}, w))},
            w));
        assign(fo, Operand::make_loc(compute(
                       Op::Lt, {x, Operand::make_imm(0, w)}, w, true)));
        assign(fc, Operand::make_loc(compute(Op::ULt, {fa_op, fb_op}, w)));
    }
    touch(x86::RCX);
    assign(Location::reg_loc(x86::RCX, 8),
           Operand::make_loc(compute(
               Op::Sub, {reg(x86::RCX), Operand::make_imm(1, 8)}, 8)));
    if (is_cmp) {
        Operand again = Operand::make_loc(compute(
            si.repne ? Op::Ne : Op::Eq,
            {Operand::make_loc(fr), Operand::make_imm(0, w)}, w));
        cur_->term = TermKind::CondJump;
        cur_->target = head_addr;
        cur_->fallthrough = continuation;
        cur_->cond = again.loc;
    } else {
        cur_->term = TermKind::Jump;
        cur_->target = head_addr;
    }
    cur_ = origin;
    terminates = true;

    if (is_cmp) {
        flags_.valid = true;
        flags_.is_test = false;
        flags_.is_fcmp = false;
        flags_.a = Operand::make_loc(fa);
        flags_.b = Operand::make_loc(fb);
        flags_.result = Operand::make_loc(fr);
        flags_.has_result = true;
        flags_.result_snap = Operand::make_loc(fr);
        flags_.has_result_snap = true;
        flags_.width = w;
        flags_.kind = FlagState::Kind::Other;
        flags_.ovf = Operand::make_loc(fo);
        flags_.has_ovf = true;
        flags_.carry = Operand::make_loc(fc);
        flags_.has_carry = true;
    }
    return true;
}

// ---------------------------------------------------------------------------
// Instruction lifting
// ---------------------------------------------------------------------------
bool X86Lifter::lift_insn(const cs_insn& insn, int64_t& cur_sp, bool& terminates) {
    terminates = false;
    const cs_x86& x = insn.detail->x86;
    // Hint prefixes (`lock`, `notrack`, `bnd`) are not operations: strip
    // them and lift the instruction they guard (see strip_hint_prefixes).
    std::string mn = strip_hint_prefixes(insn.mnemonic ? insn.mnemonic : "");
    cur_mnemonic_ = mn;
    cur_sp_ = cur_sp;
    const uint8_t w = x.operands[0].size ? x.operands[0].size : 4;
    rip_target_ = insn.address + insn.size;
    auto op = [&](int i) -> const cs_x86_op& { return x.operands[i]; };

    // Argument-register evidence: a register written since the last call
    // is counted as an argument setup, but scratch use writes the same
    // registers (`movabs $mask,%rcx; or %rcx,%rax` before a call whose
    // only argument is in xmm0 inflated the call to seven arguments and
    // arity trimming then kept rdi instead of xmm0, measured). A register
    // read as an explicit source by an instruction that writes somewhere
    // else was consumed as scratch, not set up as an argument, so its
    // evidence is withdrawn. Compare/test read without writing and keep
    // the evidence; addressing reads ([rdi]) do not consume the pointer.
    if (mn != "call" && mn != "push" && mn != "pop") {
        // Only same-file consumption withdraws the evidence: cvttsd2si
        // reading xmm0 into ebx leaves xmm0 holding the next call's FP
        // argument, and a spill store reads it without consuming it.
        bool writes_gp = false, writes_xmm = false;
        for (int i = 0; i < x.op_count; ++i) {
            if (!(x.operands[i].access & CS_AC_WRITE)) continue;
            if (x.operands[i].type != X86_OP_REG) continue;
            if (x.operands[i].reg >= X86_REG_XMM0 &&
                x.operands[i].reg <= X86_REG_XMM15)
                writes_xmm = true;
            else
                writes_gp = true;
        }
        if (writes_gp || writes_xmm) {
            for (int i = 0; i < x.op_count; ++i) {
                const cs_x86_op& o = x.operands[i];
                if (o.type != X86_OP_REG) continue;
                if (!(o.access & CS_AC_READ) || (o.access & CS_AC_WRITE))
                    continue;
                RegMap rm{};
                if (writes_gp && map_reg(o.reg, rm)) {
                    for (size_t a = 0; a < ai_.int_args.size(); ++a)
                        if (ai_.int_args[a] == rm.cell) arg_written_[a] = false;
                }
                int xi = 0;
                if (writes_xmm && o.reg >= X86_REG_XMM0 &&
                    o.reg <= X86_REG_XMM15) {
                    xi = int(o.reg - X86_REG_XMM0);
                    if (xi < int(fp_arg_written_.size()))
                        fp_arg_written_[size_t(xi)] = false;
                }
            }
        }
    }

    // Track AL as the variadic vector-count (see al_xmm_count_).
    ++al_age_;
    if (x.op_count >= 1 && op(0).type == X86_OP_REG &&
        (op(0).reg == X86_REG_AL || op(0).reg == X86_REG_AX ||
         op(0).reg == X86_REG_EAX || op(0).reg == X86_REG_RAX) &&
        mn != "cmp" && mn != "test" && mn != "push" && mn != "call") {
        bool set = false;
        if ((mn == "mov" || mn == "movabs") && x.op_count == 2 &&
            op(1).type == X86_OP_IMM && op(1).imm >= 0 && op(1).imm <= 8) {
            al_xmm_count_ = int(op(1).imm);
            set = true;
        } else if (mn == "xor" && x.op_count == 2 && op(1).type == X86_OP_REG &&
                   op(1).reg == op(0).reg) {
            al_xmm_count_ = 0;
            set = true;
        }
        if (set) al_age_ = 0;
        else al_xmm_count_ = -1;
    }

    if (mn == "cld") { df_ = 0; return true; }
    if (mn == "std") { df_ = 1; return true; }
    if (mn == "call") df_ = 0;  // the ABI requires DF clear on return
    {
        const StringInsn si = parse_string_insn(mn, x);
        if (si.valid) return lift_string(insn, si, cur_sp, terminates);
    }

    // A load of a 4-byte jump-table entry: `movsxd d, [base + index*4]` with a
    // base that resolves to a constant address. Remember it for the coming `jmp`.
    if ((mn == "movsxd" || mn == "movslq" || mn == "mov") && op(1).type == X86_OP_MEM &&
        x.operands[1].mem.index != X86_REG_INVALID && x.operands[1].mem.scale == 4 &&
        op(0).type == X86_OP_REG) {
        const auto& mem = x.operands[1].mem;
        uint64_t base_addr = 0;
        bool base_known = false;
        if (mem.base == X86_REG_RIP) {
            base_addr = insn.address + insn.size + uint64_t(mem.disp);
            base_known = true;
        } else if (mem.base == X86_REG_INVALID) {
            base_addr = uint64_t(mem.disp);
            base_known = true;
        } else {
            // The base is a register: consult the per-register constant map. The
            // `lea` that produced it may sit anywhere above this load, in this
            // block or in an earlier one.
            RegMap br{};
            auto it = map_reg(mem.base, br) ? reg_const_.find(br.cell) : reg_const_.end();
            if (it != reg_const_.end()) {
                base_addr = it->second + uint64_t(mem.disp);
                base_known = true;
            }
        }
        RegMap dst_r{}, idx_r{};
        if (base_known && map_reg(op(0).reg, dst_r) && map_reg(mem.index, idx_r)) {
            table_.valid = true;
            table_.table_addr = base_addr;
            table_.entry_size = 4;
            table_.dst_cell = dst_r.cell;
            table_.index_cell = idx_r.cell;
            table_.base_cell = 0;
            if (mem.base != X86_REG_INVALID && mem.base != X86_REG_RIP) {
                RegMap br{};
                if (map_reg(mem.base, br)) table_.base_cell = br.cell;
            }
            table_.base_added = false;
            table_.jump_cell = 0;
            table_.jump_cell_set = false;
            // The load overwrites the index register, so snapshot the index value
            // here: the switch we may build below has to test the value that was
            // indexed with, not the table entry the register holds by the time
            // the `jmp` is reached.
            table_.index_loc = Location::temp_loc(new_temp(), 8);
            Operand idx_op;
            if (reg_read_cell(table_.index_cell, 8, idx_op)) assign(table_.index_loc, idx_op);
            if (binoryx_env::get("BINORYX_DEBUG_SW"))
                fprintf(stderr, "SW table @%llx dst=%u idx=%u base=%u\n",
                        (unsigned long long)table_.table_addr, table_.dst_cell,
                        table_.index_cell, table_.base_cell);
        }
    }
    // The O0 spelling of the same load: `lea rdx,[rax*4]; lea rax,[rip+table];
    // mov eax,[rdx+rax]; cdqe; lea rdx,[rip+table]; add rax,rdx; jmp rax`.
    // One address register holds the table constant, the other index*4.
    if ((mn == "mov" || mn == "movsxd" || mn == "movslq") &&
        op(0).type == X86_OP_REG && op(1).type == X86_OP_MEM &&
        x.operands[1].mem.base != X86_REG_INVALID &&
        x.operands[1].mem.base != X86_REG_RIP &&
        x.operands[1].mem.index != X86_REG_INVALID &&
        x.operands[1].mem.scale == 1 && x.operands[1].mem.disp == 0 &&
        op(1).size == 4) {
        RegMap dst_r{}, a_r{}, b_r{};
        if (map_reg(op(0).reg, dst_r) &&
            map_reg(x.operands[1].mem.base, a_r) &&
            map_reg(x.operands[1].mem.index, b_r)) {
            const uint16_t cells[2] = {a_r.cell, b_r.cell};
            for (int k = 0; k < 2; ++k) {
                auto ci = reg_const_.find(cells[k]);
                auto si = reg_scaled_index_.find(cells[1 - k]);
                if (ci == reg_const_.end() || si == reg_scaled_index_.end())
                    continue;
                table_.valid = true;
                table_.table_addr = ci->second;
                table_.entry_size = 4;
                table_.dst_cell = dst_r.cell;
                table_.index_cell = cells[1 - k];
                table_.base_cell = cells[k];
                table_.base_added = false;
                table_.jump_cell = 0;
                table_.jump_cell_set = false;
                table_.index_loc = si->second;
                if (binoryx_env::get("BINORYX_DEBUG_SW"))
                    fprintf(stderr, "SW table(o0) @%llx dst=%u\n",
                            (unsigned long long)table_.table_addr,
                            table_.dst_cell);
                break;
            }
        }
    }
    if (mn == "mov" || mn == "movabs") {
        // Frame setup and teardown (`mov rbp, rsp`, `mov rsp, rbp`) are stack
        // bookkeeping: the stack analysis already models them.
        const bool dst_reg = op(0).type == X86_OP_REG;
        const bool src_reg = op(1).type == X86_OP_REG;
        if (has_frame_pointer_ && dst_reg && src_reg) {
            const unsigned d = op(0).reg, sr = op(1).reg;
            if ((d == X86_REG_RBP && sr == X86_REG_RSP) || (d == X86_REG_RSP && sr == X86_REG_RBP))
                return true;
        }
        // `mov Xd, rsp` yields the address of the current stack top.
        if (dst_reg && src_reg && op(1).reg == X86_REG_RSP && cur_sp != kUnknownSp &&
            op(0).reg != X86_REG_RSP) {
            Operand addr = Operand::make_loc(compute_imm(Op::AddrOf, uint64_t(cur_sp), 8));
            return write_operand(op(0), addr, 8, cur_sp);
        }
        // Computed-goto provenance of the source value, captured before the
        // write clears the destination's (the destination is often also the
        // table base register: `mov rax,[rax+rcx*8]`).
        std::set<uint64_t> src_tables;
        AddrProv src_addr_base;
        bool src_have_const = false;
        uint64_t src_const = 0;
        bool src_have_source = false;
        int64_t src_source = 0;
        PtrProv src_ptr;
        if (w >= 8 && src_reg) {
            RegMap sr{};
            if (map_reg(op(1).reg, sr)) {
                auto ai = reg_addr_base_.find(sr.cell);
                if (ai != reg_addr_base_.end()) src_addr_base = ai->second;
                auto ci = reg_const_.find(sr.cell);
                if (ci != reg_const_.end()) {
                    src_addr_base = AddrProv{};
                    src_addr_base.base = ci->second;
                    src_have_const = true;
                    src_const = ci->second;
                }
                auto si = reg_stack_source_.find(sr.cell);
                if (si != reg_stack_source_.end()) {
                    src_have_source = true;
                    src_source = si->second;
                }
                auto pi = reg_ptr_.find(sr.cell);
                if (pi != reg_ptr_.end()) src_ptr = pi->second;
            }
        }
        if (w >= 8) {
            if (const uint64_t base = mem_table_base(op(1), insn)) src_tables.insert(base);
            if (src_reg) {
                RegMap sr{};
                if (map_reg(op(1).reg, sr)) {
                    auto it = reg_table_value_.find(sr.cell);
                    if (it != reg_table_value_.end()) src_tables = it->second;
                    // `mov reg,[slot_reg]` where slot_reg addresses a table.
                    auto sl = reg_table_slot_.find(sr.cell);
                    if (sl != reg_table_slot_.end()) src_tables.insert(sl->second);
                }
            }
            if (op(1).type == X86_OP_MEM && op(1).mem.index == X86_REG_INVALID) {
                MemRef sm = resolve_mem(op(1), 8, cur_sp);
                if (sm.ok && sm.direct && sm.loc.kind == Location::Kind::Stack) {
                    auto it = stack_table_value_.find(sm.loc.stack_off);
                    if (it != stack_table_value_.end())
                        src_tables.insert(it->second.begin(), it->second.end());
                    auto ai = stack_addr_base_.find(sm.loc.stack_off);
                    if (ai != stack_addr_base_.end()) src_addr_base = ai->second;
                    src_have_source = true;
                    src_source = sm.loc.stack_off;
                    auto ali = stack_source_alias_.find(sm.loc.stack_off);
                    if (ali != stack_source_alias_.end()) src_source = ali->second;
                    auto ci = stack_const_.find(sm.loc.stack_off);
                    if (ci != stack_const_.end()) {
                        src_have_const = true;
                        src_const = ci->second;
                    }
                    auto pi = stack_ptr_.find(sm.loc.stack_off);
                    if (pi != stack_ptr_.end()) src_ptr = pi->second;
                } else if (sm.ok && !sm.direct && op(1).mem.index == X86_REG_INVALID &&
                           op(1).mem.base != X86_REG_INVALID &&
                           op(1).mem.base != X86_REG_RIP) {
                    // `mov reg,[slot_reg+disp]`: an entry of the table the
                    // slot register addresses, at a fixed displacement.
                    RegMap br{};
                    if (map_reg(op(1).mem.base, br)) {
                        auto sl = reg_table_slot_.find(br.cell);
                        if (sl != reg_table_slot_.end())
                            src_tables.insert(sl->second +
                                              uint64_t(int64_t(op(1).mem.disp)));
                        auto pi = reg_ptr_.find(br.cell);
                        if (pi != reg_ptr_.end() && pi->second.kind == 3) {
                            auto fi = stack_ptr_.find(pi->second.stack_off +
                                                      int64_t(op(1).mem.disp));
                            if (fi != stack_ptr_.end()) src_ptr = fi->second;
                        }
                    }
                }
            }
        }
        Operand v;
        if (!read_operand(op(1), w, v, cur_sp)) return false;
        if (w >= 8 && v.is_imm) {
            src_have_const = true;
            src_const = v.imm;
        }
        const bool written = write_operand(op(0), v, w, cur_sp);
        // `mov reg,imm` (and a GOT slot load, which reads as an address) puts a
        // known constant address in the register.
        if (written && dst_reg && v.is_imm) {
            RegMap dr{};
            const uint64_t mask = (w >= 8) ? ~0ull : ((1ull << (8u * w)) - 1ull);
            if (map_reg(op(0).reg, dr)) reg_const_[dr.cell] = v.imm & mask;
        }
        if (written && (!src_tables.empty() || src_addr_base.base != 0 || src_have_const ||
                        src_have_source || src_ptr.kind != 0)) {
            if (dst_reg) {
                RegMap dr{};
                if (map_reg(op(0).reg, dr)) {
                    if (!src_tables.empty()) reg_table_value_[dr.cell] = src_tables;
                    if (src_addr_base.base != 0) reg_addr_base_[dr.cell] = src_addr_base;
                    if (src_have_const) reg_const_[dr.cell] = src_const;
                    if (src_have_source) reg_stack_source_[dr.cell] = src_source;
                    if (src_ptr.kind != 0) set_reg_ptr(dr.cell, src_ptr);
                }
            } else if (op(0).type == X86_OP_MEM && op(0).mem.index == X86_REG_INVALID &&
                       (op(0).mem.base == X86_REG_RSP || op(0).mem.base == X86_REG_RBP)) {
                MemRef dm = resolve_mem(op(0), 8, cur_sp);
                if (dm.ok && dm.direct && dm.loc.kind == Location::Kind::Stack) {
                    stack_table_value_[dm.loc.stack_off].insert(src_tables.begin(),
                                                                src_tables.end());
                    if (src_addr_base.base != 0)
                        stack_addr_base_[dm.loc.stack_off] = src_addr_base;
                    if (src_have_const) stack_const_[dm.loc.stack_off] = src_const;
                    if (src_have_source)
                        stack_source_alias_[dm.loc.stack_off] = src_source;
                    if (!src_tables.empty() && src_reg) {
                        last_table_store_.valid = true;
                        last_table_store_.slot = dm.loc.stack_off;
                        last_table_store_.bases = src_tables;
                        last_table_store_.snap = snapshot_target(op(1), v, cur_sp);
                    }
                    if (src_ptr.kind != 0) set_stack_ptr(dm.loc.stack_off, src_ptr);
                }
            } else if (written && src_ptr.kind != 0 &&
                       op(0).type == X86_OP_MEM &&
                       op(0).mem.index == X86_REG_INVALID &&
                       op(0).mem.base != X86_REG_INVALID &&
                       op(0).mem.base != X86_REG_RIP) {
                // `mov [ap+16],rcx`: a va_list field store through the
                // address of the va_list struct.
                RegMap br{};
                if (map_reg(op(0).mem.base, br)) {
                    auto pi = reg_ptr_.find(br.cell);
                    if (pi != reg_ptr_.end() && pi->second.kind == 3)
                        set_stack_ptr(pi->second.stack_off +
                                          int64_t(op(0).mem.disp),
                                      src_ptr);
                }
            }
        }
        return written;
    }
    if (mn == "movzx" || mn == "movsx" || mn == "movsxd") {
        const uint8_t sw = op(1).size ? op(1).size : 4;
        Operand v;
        if (!read_operand(op(1), sw, v, cur_sp)) return false;
        if (sw < w && mn == "movzx") {
            const uint64_t mask = (sw >= 8) ? ~0ull : ((1ull << (sw * 8u)) - 1ull);
            Operand masked = Operand::make_loc(compute(
                Op::And, {v, Operand::make_imm(mask, 8)}, w));
            v = Operand::make_loc(compute(
                Op::Select,
                {Operand::make_imm(1, 8), masked, Operand::make_imm(0, 8)}, w));
        } else if (sw < w) {
            v = Operand::make_loc(compute(Op::Cast, {v}, w, true));
        }
        return write_operand(op(0), v, w, cur_sp);
    }
    if (mn == "lea") {
        if (op(1).type != X86_OP_MEM) return false;
        const auto& mem = op(1).mem;
        // `lea reg,[rip+disp]` (PIC) and `lea reg,[abs]` name a constant address.
        // Fold it to an immediate instead of leaving an address computation in
        // the IR: the table load below needs the address itself, and a `lea`
        // through a GOT slot resolves to the symbol's address, not the slot's.
        if (op(0).type == X86_OP_REG && mem.index == X86_REG_INVALID &&
            (mem.base == X86_REG_RIP || mem.base == X86_REG_INVALID)) {
            uint64_t addr = (mem.base == X86_REG_RIP)
                                ? insn.address + insn.size + uint64_t(int64_t(mem.disp))
                                : uint64_t(int64_t(mem.disp));
            if (const Symbol* sym = symbol_at_slot(addr)) addr = sym->value;
            const bool ok = write_operand(op(0), Operand::make_imm(addr, 8), 8, cur_sp);
            RegMap dr{};
            if (ok && map_reg(op(0).reg, dr)) reg_const_[dr.cell] = addr;
            return ok;
        }
        // `lea r,[table+idx*8]` addresses a slot of a known table; the coming
        // `jmp [r]` / `mov r2,[r]` is a table dispatch. Captured before the
        // write, which clears the destination's provenance (and the base
        // register is often the destination: `lea rsi,[rsi+rax*8]`).
        const uint64_t slot_table = mem_table_base(op(1), insn);
        uint64_t const_addr = 0;
        bool const_known = false;
        AddrProv addr_prov;
        if (slot_table) addr_prov.base = slot_table;
        if (mem.base != X86_REG_INVALID && mem.base != X86_REG_RIP &&
            mem.base != X86_REG_RSP && mem.base != X86_REG_RBP) {
            RegMap br{};
            if (map_reg(mem.base, br)) {
                auto ci = reg_const_.find(br.cell);
                auto ai = reg_addr_base_.find(br.cell);
                if (ci != reg_const_.end()) {
                    if (mem.index == X86_REG_INVALID) {
                        const_addr = ci->second + uint64_t(int64_t(mem.disp));
                        const_known = true;
                    }
                    if (!addr_prov.base) {
                        addr_prov.base = ci->second + uint64_t(int64_t(mem.disp));
                    }
                } else if (ai != reg_addr_base_.end() && !addr_prov.base) {
                    addr_prov = ai->second;
                    addr_prov.base += uint64_t(int64_t(mem.disp));
                }
            }
        } else if (mem.base == X86_REG_RIP || mem.base == X86_REG_INVALID) {
            if (!addr_prov.base) {
                addr_prov.base = (mem.base == X86_REG_RIP)
                                     ? insn.address + insn.size +
                                           uint64_t(int64_t(mem.disp))
                                     : uint64_t(int64_t(mem.disp));
            }
        }
        if (addr_prov.base && mem.index != X86_REG_INVALID) {
            // Snapshot the offset (index*scale, plus any offset the base
            // register already carried) before the write overwrites it.
            RegMap ir{};
            if (map_reg(mem.index, ir)) {
                Location snap = Location::temp_loc(new_temp(), 8);
                assign(snap, Operand::make_loc(Location::reg_loc(ir.cell, 8)));
                Operand term = Operand::make_loc(snap);
                if (mem.scale > 1)
                    term = Operand::make_loc(compute(
                        Op::Mul, {term, Operand::make_imm(uint64_t(mem.scale), 8)}, 8));
                if (addr_prov.has_offset)
                    term = Operand::make_loc(compute(
                        Op::Add, {Operand::make_loc(addr_prov.offset), term}, 8));
                Location off = Location::temp_loc(new_temp(), 8);
                assign(off, term);
                addr_prov.offset = off;
                addr_prov.has_offset = true;
            }
        }
        PtrProv lea_ptr;
        if (is_varargs_ && mem.index == X86_REG_INVALID &&
            mem.base != X86_REG_INVALID && mem.base != X86_REG_RIP &&
            mem.base != X86_REG_RSP && mem.base != X86_REG_RBP) {
            RegMap br{};
            if (map_reg(mem.base, br)) {
                auto pi = reg_ptr_.find(br.cell);
                if (pi != reg_ptr_.end()) {
                    lea_ptr = pi->second;
                    if (lea_ptr.kind == 3) lea_ptr.stack_off += int64_t(mem.disp);
                }
            }
        }
        MemRef m = resolve_mem(op(1), 8, cur_sp);
        if (!m.ok) return false;
        Operand v;
        if (m.direct && m.loc.kind == Location::Kind::Stack) {
            v = Operand::make_loc(compute_imm(Op::AddrOf, uint64_t(m.loc.stack_off), 8));
            if (is_varargs_) {
                if (m.loc.stack_off == save_base_off_)
                    lea_ptr = PtrProv{1, m.loc.stack_off};
                else if (m.loc.stack_off == 8)
                    // First stack argument: entry rsp holds the return
                    // address, so the overflow area starts at offset 8.
                    lea_ptr = PtrProv{2, m.loc.stack_off};
                else
                    lea_ptr = PtrProv{3, m.loc.stack_off};
            }
        } else if (m.direct && m.loc.kind == Location::Kind::Global) {
            v = Operand::make_imm(m.loc.addr, 8);
        } else {
            v = Operand::make_loc(m.loc);
        }
        // `lea dst,[idx*4]`: remember the index snapshot for a following
        // table load through dst (see reg_scaled_index_).
        Location scaled_snap;
        bool have_scaled_snap = false;
        if (mem.base == X86_REG_INVALID && mem.index != X86_REG_INVALID &&
            mem.scale == 4 && mem.disp == 0 && op(0).type == X86_OP_REG) {
            RegMap ir{};
            if (map_reg(mem.index, ir)) {
                scaled_snap = Location::temp_loc(new_temp(), 8);
                assign(scaled_snap,
                       Operand::make_loc(Location::reg_loc(ir.cell, 8)));
                have_scaled_snap = true;
            }
        }
        const bool written = write_operand(op(0), v, w, cur_sp);
        if (written && op(0).type == X86_OP_REG) {
            RegMap dr{};
            if (map_reg(op(0).reg, dr)) {
                if (have_scaled_snap) reg_scaled_index_[dr.cell] = scaled_snap;
                if (slot_table) reg_table_slot_[dr.cell] = slot_table;
                if (const_known) reg_const_[dr.cell] = const_addr;
                if (addr_prov.base) reg_addr_base_[dr.cell] = addr_prov;
                if (lea_ptr.kind != 0) {
                    set_reg_ptr(dr.cell, lea_ptr);
                    if ((lea_ptr.kind == 1 && !have_save_base_addr_) ||
                        (lea_ptr.kind == 2 && !have_overflow_base_addr_)) {
                        Location snap = Location::temp_loc(new_temp(), 8);
                        assign(snap, Operand::make_loc(Location::reg_loc(dr.cell, 8)));
                        Location use = Location::temp_loc(new_temp(), 8);
                        assign(use, Operand::make_loc(snap));
                        if (lea_ptr.kind == 1) {
                            save_base_addr_ = snap;
                            have_save_base_addr_ = true;
                        } else {
                            overflow_base_addr_ = snap;
                            have_overflow_base_addr_ = true;
                        }
                    }
                }
            }
        }
        return written;
    }
    if (mn == "push") {
        // Saving the frame pointer is bookkeeping: stack analysis already models it.
        if (op(0).type == X86_OP_REG && op(0).reg == X86_REG_RBP && has_frame_pointer_) return true;
        Operand v;
        if (!read_operand(op(0), 8, v, cur_sp)) return false;
        assign(Location::stack_loc(cur_sp - 8, 8), v);
        return true;
    }
    if (mn == "pop") {
        Operand v = Operand::make_loc(Location::stack_loc(cur_sp, 8));
        return write_operand(op(0), v, w, cur_sp);
    }
    if (mn == "leave") return true;
    if (mn == "nop" || mn == "endbr64" || mn == "int3" || mn == "hlt" || mn == "ud2" ||
        mn == "pause" || mn == "fnop" ||
        mn == "sfence" || mn == "mfence" || mn == "lfence" || mn == "emms" ||
        mn == "femms")
        return true;
    if (mn == "stmxcsr") {
        // The reconstruction runs with the default MXCSR (round-to-nearest,
        // all exceptions masked); ldmxcsr, which could change that, is
        // reported instead of guessed.
        return write_operand(op(0), Operand::make_imm(0x1f80, 4), 4, cur_sp);
    }

    // `add entry,base` / `add base,entry` folds the table offset into the table
    // base; that register is the one the following indirect jump goes through.
    // This has to run before the generic binary-operator path below, which
    // returns as soon as it has lifted the `add`.
    if (mn == "add" && table_.valid && x.op_count == 2 && op(0).type == X86_OP_REG &&
        op(1).type == X86_OP_REG) {
        RegMap a_r{}, b_r{};
        if (map_reg(op(0).reg, a_r) && map_reg(op(1).reg, b_r)) {
            const uint16_t a_cell = a_r.cell, b_cell = b_r.cell;
            if (a_cell == table_.dst_cell) {
                table_.base_added = true;
                table_.base_cell = b_cell;
                table_.jump_cell = a_cell;
                table_.jump_cell_set = true;
            } else if (b_cell == table_.dst_cell) {
                table_.base_added = true;
                table_.base_cell = a_cell;
                table_.jump_cell = a_cell;
                table_.jump_cell_set = true;
            }
        }
    }

    if (mn == "rol" || mn == "ror") {
        if (x.op_count < 2) return false;
        Operand a, cnt;
        if (!read_operand(op(0), w, a, cur_sp)) return false;
        if (!read_operand(op(1), 1, cnt, cur_sp)) return false;
        const uint64_t bits = uint64_t(w) * 8;
        // The count is masked to 5 bits (6 for a 64-bit operand) and the
        // rotate is modulo the operand width. The complementary shift is
        // masked the same way so a zero count shifts by zero, not by the
        // full width.
        Operand c = Operand::make_loc(compute(
            Op::And,
            {Operand::make_loc(compute(Op::Cast, {cnt}, 8)),
             Operand::make_imm(bits - 1, 8)},
            8));
        Operand back = Operand::make_loc(compute(
            Op::And,
            {Operand::make_loc(compute(Op::Sub,
                                        {Operand::make_imm(bits, 8), c}, 8)),
             Operand::make_imm(bits - 1, 8)},
            8));
        Operand hi = Operand::make_loc(
            compute(mn == "rol" ? Op::Shl : Op::Shr, {a, c}, w));
        Operand lo = Operand::make_loc(
            compute(mn == "rol" ? Op::Shr : Op::Shl, {a, back}, w));
        Operand r = Operand::make_loc(compute(Op::Or, {hi, lo}, w));
        return write_operand(op(0), r, w, cur_sp);
    }

    if (mn == "shld" || mn == "shrd") {
        // Double-precision shift: dst shifts and the vacated bits fill from
        // src. Compilers emit it for wide shifts and bitfield extraction
        // (fx_search_probe's binary search). The count is masked to 5 bits
        // (6 for a 64-bit operand); a zero count leaves dst and the flags
        // untouched.
        if (x.op_count < 3) return false;
        Operand a, b, cnt;
        if (!read_operand(op(0), w, a, cur_sp)) return false;
        if (!read_operand(op(1), w, b, cur_sp)) return false;
        if (!read_operand(op(2), 1, cnt, cur_sp)) return false;
        auto snap = [&](const Operand& v) {
            if (v.is_imm) return v;
            Location t = Location::temp_loc(new_temp(), w);
            assign(t, v);
            return Operand::make_loc(t);
        };
        a = snap(a);
        b = snap(b);
        const uint64_t bits = uint64_t(w) * 8;
        const uint64_t count_mask = w == 8 ? 63 : 31;
        Operand c = Operand::make_loc(compute(
            Op::And,
            {Operand::make_loc(compute(Op::Cast, {cnt}, 8)),
             Operand::make_imm(count_mask, 8)},
            8));
        // Shift amounts clamped so no generated shift reaches the width;
        // counts past the width are architecturally undefined for shld/shrd
        // and saturate here to the all-filled result.
        Operand amt = Operand::make_loc(compute(
            Op::Select,
            {Operand::make_loc(compute(
                 Op::UGe, {c, Operand::make_imm(bits, 8)}, 8)),
             Operand::make_imm(bits - 1, 8), c},
            8));
        Operand back = Operand::make_loc(compute(
            Op::Select,
            {Operand::make_loc(compute(Op::Eq, {c, Operand::make_imm(0, 8)}, 8)),
             Operand::make_imm(0, 8),
             Operand::make_loc(compute(
                 Op::Sub, {Operand::make_imm(bits, 8), amt}, 8))},
            8));
        Operand r = mn == "shld"
                        ? Operand::make_loc(compute(
                              Op::Or,
                              {Operand::make_loc(compute(Op::Shl, {a, amt}, w)),
                               Operand::make_loc(compute(Op::Shr, {b, back}, w))},
                              w))
                        : Operand::make_loc(compute(
                              Op::Or,
                              {Operand::make_loc(compute(Op::Shr, {a, amt}, w)),
                               Operand::make_loc(compute(Op::Shl, {b, back}, w))},
                              w));
        r = Operand::make_loc(compute(
            Op::Select,
            {Operand::make_loc(compute(Op::Eq, {c, Operand::make_imm(0, 8)}, 8)),
             a, r},
            w));
        Operand prev_carry;
        const bool have_prev = flags_.valid && carry_operand(prev_carry);
        if (!have_prev) prev_carry = Operand::make_imm(0, w);
        // CF is the last bit shifted out of dst.
        Operand cf_amt = mn == "shld"
                             ? Operand::make_loc(compute(
                                   Op::Sub, {Operand::make_imm(bits, 8), amt}, 8))
                             : Operand::make_loc(compute(
                                   Op::Sub, {amt, Operand::make_imm(1, 8)}, 8));
        cf_amt = Operand::make_loc(compute(
            Op::Select,
            {Operand::make_loc(compute(
                 Op::UGe, {cf_amt, Operand::make_imm(64, 8)}, 8)),
             Operand::make_imm(63, 8), cf_amt},
            8));
        Operand cf = Operand::make_loc(compute(
            Op::And,
            {Operand::make_loc(compute(
                 Op::Shr,
                 {Operand::make_loc(compute(Op::Cast, {a}, 8)), cf_amt}, 8)),
             Operand::make_imm(1, 8)},
            8));
        cf = Operand::make_loc(compute(
            Op::Select,
            {Operand::make_loc(compute(Op::Eq, {c, Operand::make_imm(0, 8)}, 8)),
             Operand::make_loc(compute(Op::Cast, {prev_carry}, 8)), cf},
            8));
        const bool written = write_operand(op(0), r, w, cur_sp);
        if (cnt.is_imm && (cnt.imm & count_mask) == 0) return written;
        flags_from_result(flag_value(op(0), r, w, cur_sp), w);
        flags_.kind = FlagState::Kind::Shift;
        flags_.a = a;
        flags_.b = b;
        flags_.result_snap = r;
        flags_.carry = Operand::make_loc(compute(Op::Cast, {cf}, w));
        flags_.has_carry =
            have_prev || (cnt.is_imm && (cnt.imm & count_mask) != 0);
        // OF is defined for a count of one: shld CF xor SF, shrd the
        // original MSB. Larger counts leave it undefined; take 0.
        Operand of1 =
            mn == "shld"
                ? Operand::make_loc(compute(
                      Op::Xor,
                      {flags_.carry,
                       Operand::make_loc(compute(
                           Op::Lt, {r, Operand::make_imm(0, w)}, w, true))},
                      w))
                : Operand::make_loc(compute(
                      Op::Cast,
                      {Operand::make_loc(compute(
                          Op::And,
                          {Operand::make_loc(compute(
                               Op::Shr,
                               {Operand::make_loc(compute(Op::Cast, {a}, 8)),
                                Operand::make_imm(bits - 1, 8)},
                               8)),
                           Operand::make_imm(1, 8)},
                          8))},
                      w));
        flags_.ovf = Operand::make_loc(compute(
            Op::Select,
            {Operand::make_loc(compute(Op::Eq, {c, Operand::make_imm(1, 8)},
                                       8)),
             of1, Operand::make_imm(0, w)},
            w));
        flags_.has_ovf = true;
        return written;
    }

    if (mn == "bt" || mn == "bts" || mn == "btr" || mn == "btc") {
        // Bit test: CF takes the addressed bit; bts/btr/btc also set, clear
        // or complement it. With a memory base and a register index the bit
        // offset is signed and can address outside the operand; that form
        // is reported rather than guessed.
        if (x.op_count < 2) return false;
        if (op(0).type == X86_OP_MEM && op(1).type == X86_OP_REG) {
            mark_incomplete("bit test with memory bit base not modelled",
                            insn.address);
            return false;
        }
        Operand a, idx;
        if (!read_operand(op(0), w, a, cur_sp)) return false;
        if (!read_operand(op(1), w, idx, cur_sp)) return false;
        const uint64_t bits = uint64_t(w) * 8;
        Operand bit = idx.is_imm
                          ? Operand::make_imm(idx.imm & (bits - 1), 8)
                          : Operand::make_loc(compute(
                                Op::And,
                                {Operand::make_loc(compute(Op::Cast, {idx}, 8)),
                                 Operand::make_imm(bits - 1, 8)},
                                8));
        Operand cf = Operand::make_loc(compute(
            Op::And,
            {Operand::make_loc(compute(
                 Op::Shr,
                 {Operand::make_loc(compute(Op::Cast, {a}, 8)), bit}, 8)),
             Operand::make_imm(1, 8)},
            8));
        if (mn != "bt") {
            Operand mask = Operand::make_loc(compute(
                Op::Cast,
                {Operand::make_loc(compute(
                    Op::Shl, {Operand::make_imm(1, 8), bit}, 8))},
                w));
            Operand r;
            if (mn == "bts")
                r = Operand::make_loc(compute(Op::Or, {a, mask}, w));
            else if (mn == "btr")
                r = Operand::make_loc(compute(
                    Op::And,
                    {a, Operand::make_loc(compute(Op::Not, {mask}, w))}, w));
            else
                r = Operand::make_loc(compute(Op::Xor, {a, mask}, w));
            if (!write_operand(op(0), r, w, cur_sp)) return false;
        }
        flags_.valid = true;
        flags_.is_test = false;
        flags_.is_fcmp = false;
        flags_.a = cf;
        flags_.b = Operand::make_imm(0, w);
        flags_.result = cf;
        flags_.has_result = true;
        flags_.width = w;
        flags_.kind = FlagState::Kind::Other;
        flags_.result_snap = cf;
        flags_.has_result_snap = true;
        flags_.carry = Operand::make_loc(compute(Op::Cast, {cf}, w));
        flags_.has_carry = true;
        flags_.has_ovf = false;
        return true;
    }

    if (mn == "bsf" || mn == "bsr" || mn == "tzcnt" || mn == "lzcnt" ||
        mn == "popcnt") {
        if (x.op_count < 2) return false;
        Operand a;
        if (!read_operand(op(1), w, a, cur_sp)) return false;
        const uint64_t bits = uint64_t(w) * 8;
        Operand a8 = Operand::make_loc(compute(Op::Cast, {a}, 8));
        Operand r;
        Operand cf = Operand::make_imm(0, w);
        if (mn == "popcnt") {
            // SWAR population count over the operand width.
            Operand x_ = a8;
            x_ = Operand::make_loc(compute(
                Op::Sub,
                {x_, Operand::make_loc(compute(
                         Op::And,
                         {Operand::make_loc(compute(
                              Op::Shr, {x_, Operand::make_imm(1, 8)}, 8)),
                          Operand::make_imm(0x5555555555555555ull, 8)},
                         8))},
                8));
            x_ = Operand::make_loc(compute(
                Op::Add,
                {Operand::make_loc(compute(
                     Op::And, {x_, Operand::make_imm(0x3333333333333333ull, 8)},
                     8)),
                 Operand::make_loc(compute(
                     Op::And,
                     {Operand::make_loc(compute(
                          Op::Shr, {x_, Operand::make_imm(2, 8)}, 8)),
                      Operand::make_imm(0x3333333333333333ull, 8)},
                     8))},
                8));
            x_ = Operand::make_loc(compute(
                Op::And,
                {Operand::make_loc(compute(
                     Op::Add, {x_, Operand::make_loc(compute(
                                       Op::Shr, {x_, Operand::make_imm(4, 8)},
                                       8))},
                     8)),
                 Operand::make_imm(0x0f0f0f0f0f0f0f0full, 8)},
                8));
            x_ = Operand::make_loc(compute(
                Op::Mul, {x_, Operand::make_imm(0x0101010101010101ull, 8)}, 8));
            r = Operand::make_loc(compute(Op::Shr, {x_, Operand::make_imm(56, 8)}, 8));
        } else if (mn == "lzcnt" || mn == "bsr") {
            Operand clz = Operand::make_loc(
                intrinsic_value("binoryx_clz", {a8, Operand::make_imm(w, 8)}));
            r = mn == "lzcnt"
                    ? clz
                    : Operand::make_loc(compute(
                          Op::Sub, {Operand::make_imm(bits - 1, 8), clz}, 8));
            cf = Operand::make_loc(compute(
                Op::Eq, {a, Operand::make_imm(0, w)}, w));
        } else {
            // tzcnt/bsf: trailing zeros via the isolated low bit. bsf on
            // zero is undefined (ZF is set); tzcnt returns the width.
            Operand low = Operand::make_loc(compute(
                Op::And,
                {a8, Operand::make_loc(compute(Op::Neg, {a8}, 8))}, 8));
            Operand clz = Operand::make_loc(
                intrinsic_value("binoryx_clz", {low, Operand::make_imm(8, 8)}));
            Operand tz = Operand::make_loc(compute(
                Op::Sub, {Operand::make_imm(63, 8), clz}, 8));
            if (mn == "tzcnt")
                tz = Operand::make_loc(compute(
                    Op::Select,
                    {Operand::make_loc(compute(
                         Op::Eq, {a, Operand::make_imm(0, w)}, w)),
                     Operand::make_imm(bits, 8), tz},
                    8));
            r = tz;
            cf = Operand::make_loc(compute(
                Op::Eq, {a, Operand::make_imm(0, w)}, w));
        }
        Operand rw = Operand::make_loc(compute(Op::Cast, {r}, w));
        const bool written = write_operand(op(0), rw, w, cur_sp);
        flags_from_result(flag_value(op(0), rw, w, cur_sp), w);
        flags_.kind = FlagState::Kind::Other;
        flags_.result_snap = rw;
        if (mn == "bsf" || mn == "bsr") {
            // ZF reports a zero source, not a zero result.
            Operand zr = Operand::make_loc(compute(
                Op::Select, {cf, Operand::make_imm(0, w),
                             Operand::make_imm(1, w)},
                w));
            flags_.result = zr;
            flags_.result_snap = zr;
        }
        flags_.ovf = Operand::make_imm(0, w);
        flags_.has_ovf = true;
        flags_.carry = cf;
        flags_.has_carry = true;
        return written;
    }

    struct BinOp { const char* name; Op op; };
    static const BinOp kBinOps[] = {
        {"add", Op::Add}, {"sub", Op::Sub}, {"and", Op::And}, {"or", Op::Or},
        {"xor", Op::Xor}, {"shl", Op::Shl}, {"sal", Op::Shl}, {"shr", Op::Shr},
        {"sar", Op::Sar},
    };
    for (const auto& bo : kBinOps) {
        if (mn != bo.name) continue;
        if (x.op_count < 2) return false;
        // `add reg,offset` where reg holds a known constant/derived address:
        // the result still addresses the same object (`add rax,rcx` after
        // `lea rax,[entries]`). Captured before the write clears it.
        AddrProv addr_prov;
        PtrProv dst_ptr, src_ptr;
        if (bo.op == Op::Add && w >= 8 && is_varargs_) {
            if (op(0).type == X86_OP_REG) {
                RegMap dr{};
                if (map_reg(op(0).reg, dr)) {
                    auto pi = reg_ptr_.find(dr.cell);
                    if (pi != reg_ptr_.end()) dst_ptr = pi->second;
                }
            }
            if (op(1).type == X86_OP_REG) {
                RegMap sr{};
                if (map_reg(op(1).reg, sr)) {
                    auto pi = reg_ptr_.find(sr.cell);
                    if (pi != reg_ptr_.end()) src_ptr = pi->second;
                }
            } else if (op(1).type == X86_OP_MEM &&
                       op(1).mem.index == X86_REG_INVALID &&
                       op(1).mem.base != X86_REG_INVALID &&
                       op(1).mem.base != X86_REG_RIP &&
                       op(1).mem.base != X86_REG_RSP &&
                       op(1).mem.base != X86_REG_RBP) {
                // `add rax,0x10(%rcx)` where rcx is &ap: the operand is the
                // reg_save_area field of the va_list.
                RegMap br{};
                if (map_reg(op(1).mem.base, br)) {
                    auto pi = reg_ptr_.find(br.cell);
                    if (pi != reg_ptr_.end() && pi->second.kind == 3) {
                        auto fi = stack_ptr_.find(pi->second.stack_off +
                                                  int64_t(op(1).mem.disp));
                        if (fi != stack_ptr_.end()) src_ptr = fi->second;
                    }
                }
            }
        }
        if (bo.op == Op::Add && w >= 8 && op(0).type == X86_OP_REG) {
            RegMap dr{};
            if (map_reg(op(0).reg, dr)) {
                auto ci = reg_const_.find(dr.cell);
                auto ai = reg_addr_base_.find(dr.cell);
                if (ci != reg_const_.end()) addr_prov.base = ci->second;
                else if (ai != reg_addr_base_.end()) addr_prov = ai->second;
                if (addr_prov.base && op(1).type == X86_OP_IMM)
                    addr_prov.base += uint64_t(op(1).imm);
            }
        }
        Operand a, b;
        if (!read_operand(op(0), w, a, cur_sp)) return false;
        if (!read_operand(op(1), w, b, cur_sp)) return false;
        if (addr_prov.base && op(1).type != X86_OP_IMM) {
            Location snap = Location::temp_loc(new_temp(), 8);
            assign(snap, b);
            Operand term = Operand::make_loc(snap);
            if (addr_prov.has_offset)
                term = Operand::make_loc(compute(
                    Op::Add, {Operand::make_loc(addr_prov.offset), term}, 8));
            Location off = Location::temp_loc(new_temp(), 8);
            assign(off, term);
            addr_prov.offset = off;
            addr_prov.has_offset = true;
        }
        const bool is_shift =
            bo.op == Op::Shl || bo.op == Op::Shr || bo.op == Op::Sar;
        // The hardware masks the shift count to 5 bits, widening to 6 only
        // for a 64-bit operand: `shl eax,cl` with cl=100 shifts by 4, not
        // by 36. (Compilers rely on this and drop an explicit `and 31` at
        // -O1 and above.)
        const uint64_t shift_count_mask = w == 8 ? 63 : 31;
        Operand r;
        if (is_shift && !(b.is_imm && b.imm < uint64_t(w) * 8)) {
            // A masked count at or past the operand width (possible for
            // 8/16-bit operands) shifts everything out (sign fill for
            // sar). A bare IR shift by that count is undefined in the
            // generated C, so the count is masked and the saturated result
            // selected explicitly. An in-range immediate keeps the plain
            // shift below.
            const uint64_t bits = uint64_t(w) * 8;
            Operand cnt = b.is_imm
                              ? Operand::make_imm(b.imm & shift_count_mask, 8)
                              : Operand::make_loc(compute(
                                    Op::And,
                                    {Operand::make_loc(compute(Op::Cast, {b}, 8)),
                                     Operand::make_imm(shift_count_mask, 8)},
                                    8));
            Operand amt = Operand::make_loc(compute(
                Op::Select,
                {Operand::make_loc(compute(
                     Op::UGe, {cnt, Operand::make_imm(bits, 8)}, 8)),
                 Operand::make_imm(0, 8), cnt},
                8));
            Operand shifted = Operand::make_loc(compute(bo.op, {a, amt}, w));
            Operand saturated =
                bo.op == Op::Sar
                    ? Operand::make_loc(compute(
                          Op::Sar, {a, Operand::make_imm(bits - 1, 8)}, w, true))
                    : Operand::make_imm(0, w);
            r = Operand::make_loc(compute(
                Op::Select,
                {Operand::make_loc(compute(
                     Op::UGe, {cnt, Operand::make_imm(bits, 8)}, 8)),
                 saturated, shifted},
                w));
        } else {
            r = (bo.op == Op::And && b.is_imm)
                    ? and_with_imm(a, b.imm, w)
                    : Operand::make_loc(compute(bo.op, {a, b}, w));
        }
        if (bo.op == Op::Add && w >= 8 && is_varargs_ &&
            ((dst_ptr.kind >= 1 && dst_ptr.kind <= 4 && dst_ptr.kind != 3) ||
             (src_ptr.kind >= 1 && src_ptr.kind <= 4 && src_ptr.kind != 3))) {
            // Park a va pointer formed by addition (`add rdx,rsi` where rdx
            // is the save-area base) in a synthetic slot and load it back.
            // Otherwise the same Add value is materialised into the base
            // register's variable and re-rendered after that variable has
            // been updated, double-counting the offset at the merge load.
            Location park = Location::temp_loc(new_temp(), 8);
            const int64_t synth_off = -400000 - int64_t(park.temp) * 8;
            assign(Location::stack_loc(synth_off, 8), r);
            Location addr = compute_imm(Op::AddrOf, uint64_t(synth_off), 8);
            RawStmt& store = emit(RawStmt::Kind::Store);
            store.store_addr = addr;
            store.srcs.push_back(r);
            store.width = 8;
            r = Operand::make_loc(compute(
                Op::Load, {Operand::make_loc(addr)}, 8));
        }
        // `sub $3,%rax; ja default` compares the value rax held *before* the
        // subtraction. flags_.a naming the rax location would be resolved
        // after the write, turning the guard into `(a - 3) > 3`. Snapshot
        // both operands into temps before the destination is written.
        Operand flag_a = a, flag_b = b;
        if ((bo.op == Op::Sub || bo.op == Op::Add || is_shift) &&
            op(0).type == X86_OP_REG) {
            if (!a.is_imm) {
                Location snap = Location::temp_loc(new_temp(), w);
                assign(snap, a);
                flag_a = Operand::make_loc(snap);
            }
            if (!b.is_imm) {
                Location snap = Location::temp_loc(new_temp(), w);
                assign(snap, b);
                flag_b = Operand::make_loc(snap);
            }
        }
        const bool written = write_operand(op(0), r, w, cur_sp);
        if (written && w >= 4 && op(0).type == X86_OP_REG &&
            ((bo.op == Op::And && b.is_imm && (b.imm & 0xffffffffull) == 0) ||
             ((bo.op == Op::Xor || bo.op == Op::Sub) &&
              op(1).type == X86_OP_REG))) {
            // `xor %edx,%edx; div %rcx` / `sub %eax,%eax`: a 32-bit (or
            // wider) self-xor/sub, and `and $0`, produce a known zero
            // (the 32-bit write zero-extends). Record it after the write
            // cleared provenance, so a following div takes the plain
            // 64-bit path instead of reading a phantom live-in rdx.
            RegMap dr{}, sr{};
            if (map_reg(op(0).reg, dr) &&
                (bo.op == Op::And ||
                 (map_reg(op(1).reg, sr) && sr.cell == dr.cell &&
                  sr.off == dr.off)))
                reg_const_[dr.cell] = 0;
        }
        if (written && addr_prov.base && op(0).type == X86_OP_REG) {
            RegMap dr{};
            if (map_reg(op(0).reg, dr)) reg_addr_base_[dr.cell] = addr_prov;
        }
        if (written && bo.op == Op::Add && op(0).type == X86_OP_REG &&
            (dst_ptr.kind != 0 || src_ptr.kind != 0)) {
            RegMap dr{};
            if (map_reg(op(0).reg, dr)) {
                if (dst_ptr.kind == 1 || dst_ptr.kind == 2 || dst_ptr.kind == 4)
                    set_reg_ptr(dr.cell, dst_ptr);
                else if (src_ptr.kind == 1 || src_ptr.kind == 2 ||
                         src_ptr.kind == 4)
                    set_reg_ptr(dr.cell, src_ptr);
                else if (dst_ptr.kind == 3 && op(1).type == X86_OP_IMM) {
                    dst_ptr.stack_off += int64_t(op(1).imm);
                    set_reg_ptr(dr.cell, dst_ptr);
                }
            }
        }
        const Operand f = flag_value(op(0), r, w, cur_sp);
        if (is_shift && b.is_imm && (b.imm & shift_count_mask) == 0) {
            // A zero masked count leaves every flag untouched.
            return written;
        }
        if (bo.op == Op::Sub || bo.op == Op::Add) {
            // `sub`/`add` set flags that describe both the result
            // (equality, sign) and the operation on its operands (ordered
            // tests, carry and overflow). The operands are the snapshots
            // taken before the destination was written.
            flags_.valid = true;
            flags_.is_test = false;
            flags_.is_fcmp = false;
            flags_.a = flag_a;
            flags_.b = flag_b;
            flags_.result = f;
            flags_.has_result = true;
            flags_.width = w;
            flags_.kind = bo.op == Op::Sub ? FlagState::Kind::Sub
                                           : FlagState::Kind::Add;
            flags_.result_snap = r;
            flags_.has_result_snap = true;
            flags_.has_ovf = false;
            flags_.has_carry = false;
        } else if (bo.op == Op::And || bo.op == Op::Or || bo.op == Op::Xor) {
            flags_from_result(f, w);
            flags_.kind = FlagState::Kind::Logic;
            flags_.result_snap = r;
        } else if (is_shift) {
            // CF is the last bit shifted out; OF is defined for a count of
            // one (shl: CF xor SF, shr: the original MSB, sar: 0) and is
            // taken as 0 for larger counts, where the architecture leaves
            // it undefined and no compiler test can rely on it. A register
            // count of zero leaves the flags untouched, so CF/OF select
            // the previous carry in that case.
            Operand prev_carry = Operand::make_imm(0, w);
            bool have_prev = flags_.valid && carry_operand(prev_carry);
            if (!have_prev) prev_carry = Operand::make_imm(0, w);
            flags_from_result(f, w);
            flags_.kind = FlagState::Kind::Shift;
            flags_.a = flag_a;
            flags_.b = flag_b;
            flags_.result_snap = r;
            const uint64_t bits = uint64_t(w) * 8;
            Operand cnt = b.is_imm
                              ? Operand::make_imm(b.imm & shift_count_mask, 8)
                              : Operand::make_loc(compute(
                                    Op::And,
                                    {Operand::make_loc(
                                         compute(Op::Cast, {flag_b}, 8)),
                                     Operand::make_imm(shift_count_mask, 8)},
                                    8));
            auto bit_at = [&](const Operand& amt) {
                Operand clamped = Operand::make_loc(compute(
                    Op::Select,
                    {Operand::make_loc(compute(
                         Op::UGe, {amt, Operand::make_imm(64, 8)}, 8)),
                     Operand::make_imm(63, 8), amt},
                    8));
                Operand shifted = Operand::make_loc(compute(
                    Op::Shr,
                    {Operand::make_loc(compute(Op::Cast, {flag_a}, 8)), clamped},
                    8));
                return Operand::make_loc(compute(
                    Op::And, {shifted, Operand::make_imm(1, 8)}, 8));
            };
            Operand cf;
            if (bo.op == Op::Shl) {
                // bit (bits-cnt) of the original, 0 when cnt > bits.
                Operand amt = Operand::make_loc(compute(
                    Op::Sub, {Operand::make_imm(bits, 8), cnt}, 8));
                cf = Operand::make_loc(compute(
                    Op::Select,
                    {Operand::make_loc(compute(
                         Op::UGt, {cnt, Operand::make_imm(bits, 8)}, 8)),
                     Operand::make_imm(0, 8), bit_at(amt)},
                    8));
            } else if (bo.op == Op::Shr) {
                Operand amt = Operand::make_loc(compute(
                    Op::Sub, {cnt, Operand::make_imm(1, 8)}, 8));
                cf = Operand::make_loc(compute(
                    Op::Select,
                    {Operand::make_loc(compute(
                         Op::UGt, {cnt, Operand::make_imm(bits, 8)}, 8)),
                     Operand::make_imm(0, 8), bit_at(amt)},
                    8));
            } else {
                Operand amt = Operand::make_loc(compute(
                    Op::Sub, {cnt, Operand::make_imm(1, 8)}, 8));
                cf = Operand::make_loc(compute(
                    Op::Select,
                    {Operand::make_loc(compute(
                         Op::UGe, {cnt, Operand::make_imm(bits, 8)}, 8)),
                     bit_at(Operand::make_imm(bits - 1, 8)), bit_at(amt)},
                    8));
            }
            if (!b.is_imm) {
                cf = Operand::make_loc(compute(
                    Op::Select,
                    {Operand::make_loc(compute(
                         Op::Eq, {cnt, Operand::make_imm(0, 8)}, 8)),
                     Operand::make_loc(compute(Op::Cast, {prev_carry}, 8)), cf},
                    8));
            }
            flags_.carry = Operand::make_loc(compute(Op::Cast, {cf}, w));
            flags_.has_carry = have_prev || b.is_imm;
            Operand of = Operand::make_imm(0, w);
            if (bo.op == Op::Shl) {
                Operand sf = Operand::make_loc(compute(
                    Op::Lt, {r, Operand::make_imm(0, w)}, w, true));
                of = Operand::make_loc(compute(
                    Op::Select,
                    {Operand::make_loc(compute(
                         Op::Eq, {cnt, Operand::make_imm(1, 8)}, 8)),
                     Operand::make_loc(compute(Op::Xor, {flags_.carry, sf}, w)),
                     Operand::make_imm(0, w)},
                    w));
            } else if (bo.op == Op::Shr) {
                of = Operand::make_loc(compute(
                    Op::Select,
                    {Operand::make_loc(compute(
                         Op::Eq, {cnt, Operand::make_imm(1, 8)}, 8)),
                     Operand::make_loc(compute(
                         Op::Cast, {bit_at(Operand::make_imm(bits - 1, 8))}, w)),
                     Operand::make_imm(0, w)},
                    w));
            }
            flags_.ovf = of;
            flags_.has_ovf = true;
        } else {
            flags_from_result(f, w);
            flags_.result_snap = r;
        }
        return written;
    }
    if (mn == "imul" || mn == "mul") {
        const bool sgn = mn == "imul";
        auto snap = [&](const Operand& v, uint8_t width) {
            if (v.is_imm) return v;
            Location t = Location::temp_loc(new_temp(), width);
            assign(t, v);
            return Operand::make_loc(t);
        };
        // CF=OF= the product does not fit the destination width. SF/ZF/PF
        // are undefined after a multiply; the result is recorded for them
        // anyway, which is the value compilers assume when they test it.
        auto mul_flags = [&](const Operand& a, const Operand& b,
                             const Operand& r) {
            Operand trunc;
            if (w < 8) {
                Operand wide = Operand::make_loc(compute(
                    Op::Mul,
                    {Operand::make_loc(compute(Op::Cast, {a}, 8, sgn)),
                     Operand::make_loc(compute(Op::Cast, {b}, 8, sgn))},
                    8));
                Operand back = Operand::make_loc(compute(
                    Op::Cast,
                    {Operand::make_loc(compute(Op::Cast, {r}, w))}, 8, sgn));
                trunc = Operand::make_loc(compute(Op::Ne, {wide, back}, 8));
            } else {
                Operand hi = Operand::make_loc(intrinsic_value(
                    sgn ? "binoryx_mulhi_s" : "binoryx_mulhi_u", {a, b}));
                Operand want = sgn
                                   ? Operand::make_loc(compute(
                                         Op::Sar, {r, Operand::make_imm(63, 8)},
                                         8, true))
                                   : Operand::make_imm(0, 8);
                trunc = Operand::make_loc(compute(Op::Ne, {hi, want}, 8));
            }
            flags_from_result(r, w);
            flags_.kind = FlagState::Kind::Other;
            flags_.ovf = trunc;
            flags_.has_ovf = true;
            flags_.carry = trunc;
            flags_.has_carry = true;
        };
        if (sgn && x.op_count == 2) {
            Operand a, b;
            if (!read_operand(op(0), w, a, cur_sp)) return false;
            if (!read_operand(op(1), w, b, cur_sp)) return false;
            a = snap(a, w);
            b = snap(b, w);
            Operand r = Operand::make_loc(compute(Op::Mul, {a, b}, w));
            const bool written = write_operand(op(0), r, w, cur_sp);
            mul_flags(a, b, r);
            flags_.result = flag_value(op(0), r, w, cur_sp);
            return written;
        }
        if (sgn && x.op_count == 3) {
            Operand a, b;
            if (!read_operand(op(1), w, a, cur_sp)) return false;
            if (!read_operand(op(2), w, b, cur_sp)) return false;
            a = snap(a, w);
            b = snap(b, w);
            Operand r = Operand::make_loc(compute(Op::Mul, {a, b}, w));
            const bool written = write_operand(op(0), r, w, cur_sp);
            mul_flags(a, b, r);
            flags_.result = flag_value(op(0), r, w, cur_sp);
            return written;
        }
        if (x.op_count == 1) {
            // One-operand mul/imul: the accumulator is the other factor and
            // the full product lands in rdx:rax (dx:ax, ax for the narrow
            // forms). This is the first half of every __int128 multiply and
            // of the (a*b)%m pattern, where the following div consumes the
            // high half from rdx; leaving it unmodelled truncated the whole
            // function at the mul.
            Operand a, acc;
            if (!read_operand(op(0), w, a, cur_sp)) return false;
            if (!reg_read(X86_REG_RAX, w, acc)) return false;
            a = snap(a, w);
            acc = snap(acc, w);
            Operand lo, hi;
            if (w < 8) {
                Operand wide = Operand::make_loc(compute(
                    Op::Mul,
                    {Operand::make_loc(compute(Op::Cast, {acc}, 8, sgn)),
                     Operand::make_loc(compute(Op::Cast, {a}, 8, sgn))},
                    8));
                lo = Operand::make_loc(compute(Op::Cast, {wide}, w));
                hi = Operand::make_loc(compute(
                    Op::Cast,
                    {Operand::make_loc(compute(
                        sgn ? Op::Sar : Op::Shr,
                        {wide, Operand::make_imm(uint64_t(w) * 8, 8)}, 8, sgn))},
                    w));
            } else {
                lo = Operand::make_loc(compute(Op::Mul, {acc, a}, 8));
                hi = Operand::make_loc(intrinsic_value(
                    sgn ? "binoryx_mulhi_s" : "binoryx_mulhi_u", {acc, a}));
            }
            if (w == 1) {
                Operand ax = Operand::make_loc(compute(
                    Op::Or,
                    {Operand::make_loc(compute(Op::Cast, {lo}, 2)),
                     Operand::make_loc(compute(
                         Op::Shl,
                         {Operand::make_loc(compute(Op::Cast, {hi}, 2)),
                          Operand::make_imm(8, 2)},
                         2))},
                    2));
                if (!reg_write(X86_REG_AX, ax, 2)) return false;
            } else {
                const unsigned rax = w == 8 ? X86_REG_RAX
                                     : w == 4 ? X86_REG_EAX
                                              : X86_REG_AX;
                const unsigned rdx = w == 8 ? X86_REG_RDX
                                     : w == 4 ? X86_REG_EDX
                                              : X86_REG_DX;
                if (!reg_write(rax, lo, w)) return false;
                if (!reg_write(rdx, hi, w)) return false;
            }
            mul_flags(acc, a, lo);
            return true;
        }
        mark_incomplete("unsupported mul/imul form", insn.address);
        return false;
    }
    // Carry/borrow chained arithmetic. Compilers use these for comparisons that
    // fold a boolean into an existing value (`mov $3,%eax; sbb $0,%eax`).
    if (mn == "sbb" || mn == "adc") {
        if (x.op_count < 2) return false;
        Operand a, b;
        if (!read_operand(op(0), w, a, cur_sp)) return false;
        if (!read_operand(op(1), w, b, cur_sp)) return false;
        // The carry in is CF of the previous operation, whatever produced
        // it: after an add it is the unsigned overflow, not a borrow
        // comparison of that add's operands (the multi-precision adc chain
        // depends on the distinction).
        Operand carry;
        if (!flags_.valid || !carry_operand(carry)) {
            carry = Operand::make_imm(0, w);
        } else {
            carry = Operand::make_loc(compute(Op::Cast, {carry}, w));
        }
        Operand flag_a = a, flag_b = b;
        if (op(0).type == X86_OP_REG) {
            if (!a.is_imm) {
                Location snap = Location::temp_loc(new_temp(), w);
                assign(snap, a);
                flag_a = Operand::make_loc(snap);
            }
            if (!b.is_imm) {
                Location snap = Location::temp_loc(new_temp(), w);
                assign(snap, b);
                flag_b = Operand::make_loc(snap);
            }
        }
        Operand sum = Operand::make_loc(
            compute(mn == "sbb" ? Op::Sub : Op::Add, {a, b}, w));
        Operand r = Operand::make_loc(
            compute(mn == "sbb" ? Op::Sub : Op::Add, {sum, carry}, w));
        const bool written = write_operand(op(0), r, w, cur_sp);
        flags_from_result(flag_value(op(0), r, w, cur_sp), w);
        flags_.kind = mn == "sbb" ? FlagState::Kind::Sub : FlagState::Kind::Add;
        flags_.a = flag_a;
        flags_.b = flag_b;
        flags_.result_snap = r;
        // CF out: adc overflows if either addition wrapped; sbb borrows if
        // a < b, or a == b and the borrow in is set.
        if (mn == "adc") {
            Operand c1 = Operand::make_loc(compute(Op::ULt, {sum, flag_a}, w));
            Operand c2 = Operand::make_loc(compute(Op::ULt, {r, sum}, w));
            flags_.carry = Operand::make_loc(compute(Op::Or, {c1, c2}, w));
        } else {
            Operand lt = Operand::make_loc(compute(Op::ULt, {flag_a, flag_b}, w));
            Operand eqc = Operand::make_loc(compute(
                Op::And,
                {Operand::make_loc(compute(Op::Eq, {flag_a, flag_b}, w)), carry},
                w));
            flags_.carry = Operand::make_loc(compute(Op::Or, {lt, eqc}, w));
        }
        flags_.has_carry = true;
        return written;
    }
    // Byte swap, built from shifts and masks: the IR has no dedicated op, and
    // expressing it this way keeps it visible in the output.
    if (mn == "bswap") {
        if (x.op_count < 1 || w != 4 && w != 8) return false;
        Operand v;
        if (!read_operand(op(0), w, v, cur_sp)) return false;
        Operand acc;
        for (int i = 0; i < int(w); ++i) {
            Operand byte = Operand::make_loc(compute(
                Op::Shr, {v, Operand::make_imm(8 * (w - 1 - i), w)}, w));
            byte = Operand::make_loc(
                compute(Op::And, {byte, Operand::make_imm(0xff, w)}, w));
            Operand shifted = Operand::make_loc(
                compute(Op::Shl, {byte, Operand::make_imm(8 * i, w)}, w));
            acc = (i == 0) ? shifted
                           : Operand::make_loc(compute(Op::Or, {acc, shifted}, w));
        }
        return write_operand(op(0), acc, w, cur_sp);
    }
    // `xchg a,b`: swap. With a memory operand this is the atomic exchange.
    if (mn == "xchg") {
        if (x.op_count < 2) return false;
        Operand a, b;
        if (!read_operand(op(0), w, a, cur_sp)) return false;
        if (!read_operand(op(1), w, b, cur_sp)) return false;
        if (!write_operand(op(0), b, w, cur_sp)) return false;
        return write_operand(op(1), a, w, cur_sp);
    }
    // `xadd dst,src`: dst gets dst+src, src gets the old dst.
    if (mn == "xadd") {
        if (x.op_count < 2) return false;
        Operand dst, src;
        if (!read_operand(op(0), w, dst, cur_sp)) return false;
        if (!read_operand(op(1), w, src, cur_sp)) return false;
        // Snapshot both before either write: the flag operands and the
        // old-dst value written to src must not name a location the sum
        // has already overwritten.
        auto snap = [&](const Operand& v) {
            if (v.is_imm) return v;
            Location t = Location::temp_loc(new_temp(), w);
            assign(t, v);
            return Operand::make_loc(t);
        };
        dst = snap(dst);
        src = snap(src);
        const Operand sum = Operand::make_loc(compute(Op::Add, {dst, src}, w));
        if (!write_operand(op(0), sum, w, cur_sp)) return false;
        const bool written = write_operand(op(1), dst, w, cur_sp);
        // xadd sets flags as the addition it performs.
        flags_from_result(flag_value(op(0), sum, w, cur_sp), w);
        flags_.kind = FlagState::Kind::Add;
        flags_.a = dst;
        flags_.b = src;
        flags_.result_snap = sum;
        return written;
    }
    // `cmpxchg dst,src`: if accumulator == dst then dst = src and ZF=1, else the
    // accumulator takes dst and ZF=0. Modelled as the branch it really is.
    if (mn == "cmpxchg") {
        if (x.op_count < 2) return false;
        Operand dst, src, acc;
        if (!read_operand(op(0), w, dst, cur_sp)) return false;
        if (!read_operand(op(1), w, src, cur_sp)) return false;
        if (!reg_read(w == 8 ? X86_REG_RAX : X86_REG_EAX, w, acc)) return false;
        const Operand eq = Operand::make_loc(compute(Op::Eq, {acc, dst}, w));
        // The value the destination and the accumulator take, chosen by `eq`.
        const Operand chosen_dst = Operand::make_loc(
            compute(Op::Select, {eq, src, dst}, w));
        const Operand chosen_acc = Operand::make_loc(
            compute(Op::Select, {eq, acc, dst}, w));
        if (!write_operand(op(0), chosen_dst, w, cur_sp)) return false;
        if (!reg_write(w == 8 ? X86_REG_RAX : X86_REG_EAX, chosen_acc, w)) return false;
        flags_.valid = true;
        flags_.is_test = false;
        flags_.is_fcmp = false;
        flags_.a = acc;
        flags_.b = dst;
        flags_.has_result = false;
        flags_.width = w;
        flags_.kind = FlagState::Kind::Cmp;  // flags as cmp acc, dst
        flags_.has_result_snap = false;
        flags_.has_ovf = false;
        flags_.has_carry = false;
        return true;
    }
    if (mn == "inc" || mn == "dec") {
        Operand a;
        if (!read_operand(op(0), w, a, cur_sp)) return false;
        // inc/dec preserve CF; OF is set exactly at the signed boundary.
        Operand prev_carry;
        const bool have_carry = flags_.valid && carry_operand(prev_carry);
        Operand r = Operand::make_loc(
            compute(mn == "inc" ? Op::Add : Op::Sub, {a, Operand::make_imm(1, w)}, w));
        const uint64_t boundary =
            mn == "inc" ? ((1ull << (uint64_t(w) * 8 - 1)) - 1)
                        : (1ull << (uint64_t(w) * 8 - 1));
        Operand of = Operand::make_loc(compute(
            Op::Eq, {a, Operand::make_imm(boundary, w)}, w));
        const bool written = write_operand(op(0), r, w, cur_sp);
        flags_from_result(flag_value(op(0), r, w, cur_sp), w);
        flags_.kind = FlagState::Kind::Other;
        flags_.result_snap = r;
        flags_.ovf = of;
        flags_.has_ovf = true;
        if (have_carry) {
            flags_.carry = prev_carry;
            flags_.has_carry = true;
        }
        return written;
    }
    if (mn == "neg" || mn == "not") {
        Operand a;
        if (!read_operand(op(0), w, a, cur_sp)) return false;
        Operand r = Operand::make_loc(compute(mn == "neg" ? Op::Neg : Op::Not, {a}, w));
        Operand of = Operand::make_loc(compute(
            Op::Eq,
            {a, Operand::make_imm(1ull << (uint64_t(w) * 8 - 1), w)}, w));
        Operand cf = Operand::make_loc(
            compute(Op::Ne, {a, Operand::make_imm(0, w)}, w));
        const bool written = write_operand(op(0), r, w, cur_sp);
        if (mn == "not") return written;  // not affects no flags
        flags_from_result(flag_value(op(0), r, w, cur_sp), w);
        flags_.kind = FlagState::Kind::Other;
        flags_.result_snap = r;
        flags_.ovf = of;
        flags_.has_ovf = true;
        flags_.carry = cf;
        flags_.has_carry = true;
        return written;
    }
    if (mn == "cbw" || mn == "cbtw" || mn == "cwde" || mn == "cwtl" ||
        mn == "cdqe" || mn == "cltq") {
        // Sign-extend the accumulator in place: cbw AX<-sext8(AL) (upper bits
        // preserved), cwde EAX<-sext16(AX) (upper 32 cleared by the 32-bit
        // write), cdqe RAX<-sext32(EAX).  cdqe is what a C compiler emits for
        // widening an int return value to long -- in the Cython module it
        // occurs in 123 of 248 functions, and leaving it unsupported marked
        // every one of them incomplete (21.3% coverage) and left RAX without
        // a definition, which downstream naming then declared twice.
        const uint8_t sw = (mn == "cbw" || mn == "cbtw") ? 1
                           : (mn == "cwde" || mn == "cwtl") ? 2 : 4;
        const uint8_t dw = (mn == "cbw" || mn == "cbtw") ? 2
                           : (mn == "cwde" || mn == "cwtl") ? 4 : 8;
        const unsigned dst = (mn == "cbw" || mn == "cbtw") ? X86_REG_AX
                             : (mn == "cwde" || mn == "cwtl") ? X86_REG_EAX
                                                             : X86_REG_RAX;
        // Encoded as shift-left / arithmetic-shift-right over the full
        // 64-bit accumulator (the same shape cqo below uses), not as a
        // signed Cast of a narrow read: the narrow read is itself a Cast of
        // the 64-bit cell, and composing the two casts loses the sign
        // extension when the cell holds a call result modelled at 64 bits
        // (measured: fx_widen returned zero-extended values).  The shift
        // pair is exact for every input and cannot fold away.
        Operand a;
        if (!reg_read(X86_REG_RAX, 8, a)) return false;
        const uint8_t shift = uint8_t(64 - sw * 8);
        Operand hi = Operand::make_loc(
            compute(Op::Shl, {a, Operand::make_imm(shift, 8)}, 8));
        Operand r = Operand::make_loc(
            compute(Op::Sar, {hi, Operand::make_imm(shift, 8)}, 8));
        return reg_write(dst, r, dw);
    }
    if (mn == "cqo" || mn == "cqto" || mn == "cdq" || mn == "cltd" ||
        mn == "cwd") {
        Operand a;
        if (!reg_read(X86_REG_RAX, 8, a)) return false;
        // The sign comes from the operand width, not bit 63 of the cell:
        // `mov %eax` zero-extends, so a bare Sar by 31 of the 64-bit cell
        // yields 1, not -1, for a negative EAX (cltd before idivl).
        const uint8_t sw = (mn == "cqo" || mn == "cqto") ? 8
                           : (mn == "cdq" || mn == "cltd") ? 4 : 2;
        Operand hi = a;
        if (sw < 8)
            hi = Operand::make_loc(compute(
                Op::Shl, {a, Operand::make_imm(64 - sw * 8, 8)}, 8));
        Operand r = Operand::make_loc(
            compute(Op::Sar, {hi, Operand::make_imm(63, 8)}, 8, true));
        return reg_write(X86_REG_RDX, r, sw);
    }
    if (mn == "div" || mn == "idiv") {
        // The dividend is the register pair rdx:rax (dx:ax, ax for the
        // narrow forms), not rax alone: `mul %rcx; div %rcx` is how a
        // 128-bit product is reduced, and ignoring rdx silently divided
        // only the low half. Flags are undefined after div/idiv.
        Operand divisor;
        if (!read_operand(op(0), w, divisor, cur_sp)) return false;
        const bool sgn = (mn == "idiv");
        auto snap = [&](const Operand& v, uint8_t width) {
            if (v.is_imm) return v;
            Location t = Location::temp_loc(new_temp(), width);
            assign(t, v);
            return Operand::make_loc(t);
        };
        divisor = snap(divisor, w);
        Operand q, rem;
        if (w < 8) {
            // The double-width dividend fits in 64 bits. Compute there with
            // the operands extended according to the instruction's
            // signedness, then truncate: at the operand width a same-width
            // cast folds away and an unsigned `div` of a negative-looking
            // value would render as a signed `%`.
            Operand lo, hi;
            if (w == 1) {
                if (!reg_read(X86_REG_AX, 2, lo)) return false;
                hi = Operand::make_imm(0, 8);
                lo = Operand::make_loc(compute(Op::Cast, {lo}, 8, sgn));
            } else {
                if (!reg_read(X86_REG_RAX, w, lo)) return false;
                if (!reg_read(X86_REG_RDX, w, hi)) return false;
                lo = Operand::make_loc(compute(Op::Cast, {lo}, 8));
                hi = Operand::make_loc(compute(Op::Cast, {hi}, 8, sgn));
            }
            Operand dividend = w == 1
                                   ? lo
                                   : Operand::make_loc(compute(
                                         Op::Or,
                                         {Operand::make_loc(compute(
                                              Op::Shl,
                                              {hi, Operand::make_imm(
                                                       uint64_t(w) * 8, 8)},
                                              8)),
                                          lo},
                                         8));
            // For idiv the pair is one signed double-width value; the
            // shift above already placed the sign-extended high half, but
            // the low half must not sign-extend into it, which the Or
            // handles because lo was zero-extended.
            Operand dv = Operand::make_loc(compute(Op::Cast, {divisor}, 8, sgn));
            q = Operand::make_loc(
                compute(sgn ? Op::SDiv : Op::UDiv, {dividend, dv}, 8, sgn));
            rem = Operand::make_loc(
                compute(sgn ? Op::SMod : Op::UMod, {dividend, dv}, 8, sgn));
            q = Operand::make_loc(compute(Op::Cast, {q}, w));
            rem = Operand::make_loc(compute(Op::Cast, {rem}, w));
        } else {
            Operand lo, hi;
            if (!reg_read(X86_REG_RAX, 8, lo)) return false;
            if (!reg_read(X86_REG_RDX, 8, hi)) return false;
            lo = snap(lo, 8);
            hi = snap(hi, 8);
            // `xor %edx,%edx; div %rcx` is the common shape and needs no
            // 128-bit machinery: a known-zero high half is a plain divide.
            auto rdx_const = reg_const_.find(x86::RDX);
            const bool hi_zero = rdx_const != reg_const_.end() &&
                                 rdx_const->second == 0 && !sgn;
            if (hi_zero) {
                q = Operand::make_loc(compute(Op::UDiv, {lo, divisor}, 8));
                rem = Operand::make_loc(compute(Op::UMod, {lo, divisor}, 8));
            } else {
                // 128/64 division in 64-bit IR, by the normalised
                // two-limb algorithm (Hacker's Delight divlu): the
                // quotient fits 64 bits exactly when hi < divisor, which
                // is the non-trapping case. The correction loop runs at
                // most twice and is unrolled with selects. Signed form
                // divides magnitudes and fixes the signs after.
                Operand u1 = hi, u0 = lo, v = divisor;
                Operand q_neg = Operand::make_imm(0, 8);
                Operand r_neg = Operand::make_imm(0, 8);
                if (sgn) {
                    Operand d_neg = Operand::make_loc(compute(
                        Op::Lt, {hi, Operand::make_imm(0, 8)}, 8, true));
                    Operand v_neg = Operand::make_loc(compute(
                        Op::Lt, {v, Operand::make_imm(0, 8)}, 8, true));
                    q_neg = Operand::make_loc(compute(Op::Xor, {d_neg, v_neg}, 8));
                    r_neg = d_neg;
                    Operand nlo = Operand::make_loc(compute(Op::Neg, {lo}, 8));
                    Operand nhi = Operand::make_loc(compute(
                        Op::Add,
                        {Operand::make_loc(compute(Op::Not, {hi}, 8)),
                         Operand::make_loc(compute(
                             Op::Eq, {lo, Operand::make_imm(0, 8)}, 8))},
                        8));
                    u0 = Operand::make_loc(compute(Op::Select, {d_neg, nlo, lo}, 8));
                    u1 = Operand::make_loc(compute(Op::Select, {d_neg, nhi, hi}, 8));
                    Operand nv = Operand::make_loc(compute(Op::Neg, {v}, 8));
                    v = Operand::make_loc(compute(Op::Select, {v_neg, nv, v}, 8));
                }
                auto bin = [&](Op o, const Operand& a, const Operand& b) {
                    return Operand::make_loc(compute(o, {a, b}, 8));
                };
                auto imm = [](uint64_t v_) { return Operand::make_imm(v_, 8); };
                Operand s = Operand::make_loc(
                    intrinsic_value("binoryx_clz", {v, imm(8)}));
                Operand vn = bin(Op::Shl, v, s);
                auto sel = [&](const Operand& c, const Operand& a,
                               const Operand& b) {
                    return Operand::make_loc(compute(Op::Select, {c, a, b}, 8));
                };
                // u0 >> (64-s), with the shift count clamped so the
                // s == 0 case never shifts by the full width.
                Operand back = sel(bin(Op::Eq, s, imm(0)), imm(1),
                                   bin(Op::Sub, imm(64), s));
                Operand un1 = bin(
                    Op::Or, bin(Op::Shl, u1, s),
                    sel(bin(Op::Eq, s, imm(0)), imm(0), bin(Op::Shr, u0, back)));
                Operand un0 = bin(Op::Shl, u0, s);
                Operand vn1 = bin(Op::Shr, vn, imm(32));
                Operand vn0 = bin(Op::And, vn, imm(0xffffffffull));
                auto correct = [&](Operand qq, Operand rhat,
                                   const Operand& digit) {
                    Operand active = imm(1);
                    for (int i = 0; i < 3; ++i) {
                        Operand too_big = bin(
                            Op::Or, bin(Op::UGe, qq, imm(1ull << 32)),
                            bin(Op::UGt, bin(Op::Mul, qq, vn0),
                                bin(Op::Add, bin(Op::Shl, rhat, imm(32)),
                                    digit)));
                        Operand cond = bin(Op::And, active, too_big);
                        qq = bin(Op::Sub, qq, cond);
                        rhat = bin(Op::Add, rhat,
                                   bin(Op::Mul, cond, vn1));
                        active = bin(Op::And, cond,
                                     bin(Op::ULt, rhat, imm(1ull << 32)));
                    }
                    return qq;
                };
                Operand q1 = bin(Op::UDiv, un1, vn1);
                Operand rhat1 = bin(Op::Sub, un1, bin(Op::Mul, q1, vn1));
                q1 = correct(q1, rhat1, bin(Op::Shr, un0, imm(32)));
                Operand un21 = bin(
                    Op::Sub,
                    bin(Op::Add, bin(Op::Shl, un1, imm(32)),
                        bin(Op::Shr, un0, imm(32))),
                    bin(Op::Mul, q1, vn));
                Operand q0 = bin(Op::UDiv, un21, vn1);
                Operand rhat0 = bin(Op::Sub, un21, bin(Op::Mul, q0, vn1));
                q0 = correct(q0, rhat0, bin(Op::And, un0, imm(0xffffffffull)));
                Operand rem128 = bin(
                    Op::Shr,
                    bin(Op::Sub,
                        bin(Op::Add, bin(Op::Shl, un21, imm(32)),
                            bin(Op::And, un0, imm(0xffffffffull))),
                        bin(Op::Mul, q0, vn)),
                    s);
                q = bin(Op::Add, bin(Op::Shl, q1, imm(32)), q0);
                rem = rem128;
                if (sgn) {
                    q = sel(q_neg,
                            Operand::make_loc(compute(Op::Neg, {q}, 8)), q);
                    rem = sel(r_neg,
                              Operand::make_loc(compute(Op::Neg, {rem}, 8)),
                              rem);
                }
            }
        }
        if (w == 1) {
            Operand ax = Operand::make_loc(compute(
                Op::Or,
                {Operand::make_loc(compute(Op::Cast, {q}, 2)),
                 Operand::make_loc(compute(
                     Op::Shl,
                     {Operand::make_loc(compute(Op::Cast, {rem}, 2)),
                      Operand::make_imm(8, 2)},
                     2))},
                2));
            reg_write(X86_REG_AX, ax, 2);
        } else {
            const unsigned rax = w == 8 ? X86_REG_RAX
                                 : w == 4 ? X86_REG_EAX
                                          : X86_REG_AX;
            const unsigned rdx = w == 8 ? X86_REG_RDX
                                 : w == 4 ? X86_REG_EDX
                                          : X86_REG_DX;
            reg_write(rax, q, w);
            reg_write(rdx, rem, w);
        }
        flags_.valid = false;  // div/idiv leave flags undefined
        return true;
    }
    if (mn == "cmp") {
        Operand a, b;
        if (!read_operand(op(0), w, a, cur_sp) || !read_operand(op(1), w, b, cur_sp)) return false;
        flags_.valid = true;
        flags_.is_test = false;
        flags_.is_fcmp = false;
        flags_.a = a;
        flags_.b = b;
        flags_.has_result = false;   // the condition comes from these operands
        flags_.width = w;
        flags_.kind = FlagState::Kind::Cmp;
        flags_.has_result_snap = false;
        flags_.has_ovf = false;
        flags_.has_carry = false;
        return true;
    }
    if (mn == "test") {
        Operand a, b;
        if (!read_operand(op(0), w, a, cur_sp) || !read_operand(op(1), w, b, cur_sp)) return false;
        flags_.valid = true;
        flags_.is_test = true;
        flags_.is_fcmp = false;
        flags_.a = a;
        flags_.b = b;
        flags_.has_result = false;  // the condition is a & b, not a stale result
        flags_.width = w;
        flags_.kind = FlagState::Kind::Test;
        flags_.has_result_snap = false;
        flags_.has_ovf = false;
        flags_.has_carry = false;
        return true;
    }
    if (mn.rfind("set", 0) == 0 && mn.size() > 3) {
        int cc = -1;
        const std::string t = mn.substr(3);
        if (t == "e" || t == "z") cc = CC_E;
        else if (t == "ne" || t == "nz") cc = CC_NE;
        else if (t == "l" || t == "nge") cc = CC_L;
        else if (t == "le" || t == "ng") cc = CC_LE;
        else if (t == "g" || t == "nle") cc = CC_G;
        else if (t == "ge" || t == "nl") cc = CC_GE;
        else if (t == "b" || t == "nae" || t == "c") cc = CC_B;
        else if (t == "be" || t == "na") cc = CC_BE;
        else if (t == "a" || t == "nbe") cc = CC_A;
        else if (t == "ae" || t == "nb" || t == "nc") cc = CC_AE;
        else if (t == "s") cc = CC_S;
        else if (t == "ns") cc = CC_NS;
        else if (t == "o") cc = CC_O;
        else if (t == "no") cc = CC_NO;
        // Parity is only meaningful for the float compares, where it is the
        // unordered test that `x != x` gives; for an integer compare it is not
        // modelled and the instruction is reported instead.
        else if (t == "p" || t == "pe") cc = CC_P;
        else if (t == "np" || t == "po") cc = CC_NP;
        if (cc < 0) return false;
        Operand c;
        if (!condition(cc, c)) return false;
        Operand byte = Operand::make_loc(compute(Op::Cast, {c}, 1));
        return write_operand(op(0), byte, 1, cur_sp);
    }
    if (mn.rfind("cmov", 0) == 0 && mn.size() > 4) {
        int cc = -1;
        const std::string t = mn.substr(4);
        if (t == "e" || t == "z") cc = CC_E;
        else if (t == "ne" || t == "nz") cc = CC_NE;
        else if (t == "l" || t == "nge") cc = CC_L;
        else if (t == "le" || t == "ng") cc = CC_LE;
        else if (t == "g" || t == "nle") cc = CC_G;
        else if (t == "ge" || t == "nl") cc = CC_GE;
        else if (t == "b" || t == "nae" || t == "c") cc = CC_B;
        else if (t == "be" || t == "na") cc = CC_BE;
        else if (t == "a" || t == "nbe") cc = CC_A;
        else if (t == "ae" || t == "nb" || t == "nc") cc = CC_AE;
        else if (t == "s") cc = CC_S;
        else if (t == "ns") cc = CC_NS;
        else if (t == "o") cc = CC_O;
        else if (t == "no") cc = CC_NO;
        else if (t == "p" || t == "pe") cc = CC_P;
        else if (t == "np" || t == "po") cc = CC_NP;
        if (cc < 0) return false;
        Operand c, a, b;
        if (!condition(cc, c)) return false;
        if (!read_operand(op(0), w, a, cur_sp) || !read_operand(op(1), w, b, cur_sp)) return false;
        // A select between two table entries is still a table entry.
        std::set<uint64_t> tables;
        for (int i = 0; i < 2; ++i) {
            if (op(i).type != X86_OP_REG) continue;
            RegMap rm{};
            if (!map_reg(op(i).reg, rm)) continue;
            auto it = reg_table_value_.find(rm.cell);
            if (it != reg_table_value_.end())
                tables.insert(it->second.begin(), it->second.end());
        }
        Operand r = Operand::make_loc(compute(Op::Select, {c, b, a}, w));
        const bool written = write_operand(op(0), r, w, cur_sp);
        if (written && !tables.empty() && op(0).type == X86_OP_REG) {
            RegMap dr{};
            if (map_reg(op(0).reg, dr)) reg_table_value_[dr.cell] = tables;
        }
        return written;
    }

    // ---- control flow ----------------------------------------------------
    if (mn == "jmp") {
        terminates = true;
        auto emit_tail_call = [&](uint64_t target_addr, bool indirect, Location target_loc) {
            RawStmt& call = emit(RawStmt::Kind::Call);
            call.width = 8;
            call.is_indirect_call = indirect;
            call.has_callee = !indirect;
            call.callee_addr = target_addr;
            if (indirect) call.store_addr = target_loc;
            int argc = 0;
            for (size_t i = 0; i < arg_written_.size(); ++i)
                if (arg_written_[i]) argc = int(i) + 1;
            int fargc = 0;
            for (size_t i = 0; i < fp_arg_written_.size(); ++i)
                if (fp_arg_written_[i]) fargc = int(i) + 1;
            int int_pad_from = -1;
            if (al_xmm_count_ >= 0 && al_age_ <= 4) {
                int_pad_from = argc;
                argc = int(ai_.int_args.size());
                fargc = al_xmm_count_;
            }
            call.imm = uint64_t(argc + fargc);
            for (int i = 0; i < argc; ++i)
                call.srcs.push_back(int_pad_from >= 0 && i >= int_pad_from
                                        ? Operand::make_imm(0, 8)
                                        : Operand::make_loc(Location::reg_loc(
                                              ai_.int_args[size_t(i)], 8)));
            for (int i = 0; i < fargc && i < int(ai_.fp_args.size()); ++i)
                call.srcs.push_back(
                    Operand::make_loc(Location::reg_loc(ai_.fp_args[size_t(i)], 8)));
            call.dst = Location::reg_loc(ai_.ret, 8);
            cur_->term = TermKind::Return;
            RawStmt& ret = emit(RawStmt::Kind::Ret);
            ret.width = 8;
            ret.srcs.push_back(Operand::make_loc(Location::reg_loc(ai_.ret, 8)));
        };
        if (op(0).type == X86_OP_IMM) {
            const uint64_t target = uint64_t(op(0).imm);
            // A jump leaving the function after the frame is gone is a tail call.
            if (target < fn_.entry || target >= fn_.end) {
                emit_tail_call(target, false, Location{});
                return true;
            }
            if (last_table_store_.valid) {
                auto dit = dispatch_blocks_.find(target);
                if (dit != dispatch_blocks_.end() &&
                    dit->second == last_table_store_.slot) {
                    std::set<uint64_t> targets;
                    for (uint64_t base : last_table_store_.bases)
                        for (uint64_t e : intra_table_entries(base))
                            targets.insert(e);
                    if (targets.size() >= 2 &&
                        lift_switch_on_target(
                            std::vector<uint64_t>(targets.begin(), targets.end()),
                            last_table_store_.snap))
                        return true;
                }
            }
            cur_->term = TermKind::Jump;
            cur_->target = target;
        } else {
            // Provenance of the target value, captured before reading it (the
            // read itself emits the load for a memory operand).
            std::set<uint64_t> bases;
            if (const uint64_t base = mem_table_base(op(0), insn)) bases.insert(base);
            if (op(0).type == X86_OP_REG) {
                RegMap j_r{};
                if (map_reg(op(0).reg, j_r)) {
                    auto it = reg_table_value_.find(j_r.cell);
                    if (it != reg_table_value_.end())
                        bases.insert(it->second.begin(), it->second.end());
                }
            }
            if (op(0).type == X86_OP_MEM && op(0).mem.index == X86_REG_INVALID) {
                if (op(0).mem.base == X86_REG_RSP || op(0).mem.base == X86_REG_RBP) {
                    MemRef m = resolve_mem(op(0), 8, cur_sp);
                    if (m.ok && m.direct && m.loc.kind == Location::Kind::Stack) {
                        auto it = stack_table_value_.find(m.loc.stack_off);
                        if (it != stack_table_value_.end())
                            bases.insert(it->second.begin(), it->second.end());
                    }
                } else if (op(0).mem.base != X86_REG_INVALID &&
                           op(0).mem.base != X86_REG_RIP) {
                    RegMap br{};
                    if (map_reg(op(0).mem.base, br)) {
                        auto sl = reg_table_slot_.find(br.cell);
                        if (sl != reg_table_slot_.end())
                            bases.insert(sl->second +
                                         uint64_t(int64_t(op(0).mem.disp)));
                    }
                }
            }
            Operand t;
            if (!read_operand(op(0), 8, t, cur_sp)) return false;
            if (binoryx_env::get("BINORYX_DEBUG_SW"))
                fprintf(stderr, "SW jmp %s valid=%d added=%d jump_cell=%u dst=%u\n",
                        insn.mnemonic, int(table_.valid), int(table_.base_added),
                        table_.jump_cell, table_.dst_cell);
            if (table_.valid && table_.base_added && op(0).type == X86_OP_REG) {
                RegMap j_r{};
                if (map_reg(op(0).reg, j_r) &&
                    j_r.cell == (table_.jump_cell_set ? table_.jump_cell : table_.dst_cell) &&
                    lift_switch_table(table_.table_addr, table_.entry_size,
                                      table_.index_loc)) {
                    table_.valid = false;
                    return true;
                }
            }
            // Computed goto: the target was loaded from a table whose entries
            // land inside this function. Switch on the loaded target value
            // itself, which is exact whatever index produced it and however
            // many dispatch sites share the table.
            std::set<uint64_t> targets;
            for (uint64_t base : bases)
                for (uint64_t e : intra_table_entries(base)) targets.insert(e);
            if (targets.size() < 2 && cur_sp != 0 && intra_targets_.size() >= 2) {
                // No provenance survived to this jump, but the frame is live
                // (so this is not a tail call) and relocated tables in the
                // image point at labels in this function: dispatch on those.
                targets.insert(intra_targets_.begin(), intra_targets_.end());
            }
            if (targets.size() >= 2) {
                Location snap = snapshot_target(op(0), t, cur_sp);
                if (lift_switch_on_target(
                        std::vector<uint64_t>(targets.begin(), targets.end()), snap))
                    return true;
            }
            if (cur_sp == 0) {  // frame unwound: a tail call through a pointer
                Location snap = snapshot_target(op(0), t, cur_sp);
                int argc = 0;
                for (size_t i = 0; i < arg_written_.size(); ++i)
                    if (arg_written_[i]) argc = int(i) + 1;
                int fargc = 0;
                for (size_t i = 0; i < fp_arg_written_.size(); ++i)
                    if (fp_arg_written_[i]) fargc = int(i) + 1;
                // The callee is unknown, and argument registers the caller
                // never wrote may be its incoming arguments passed straight
                // through (`jmp *table[i]` with edi/esi untouched). Carry
                // every integer argument register; a direct arm trims the
                // list to the callee's recovered arity, and extra registers
                // are harmless to a callee that reads fewer. With floating
                // point arguments present the list is left as written,
                // because padding the integers would displace them.
                if (fargc == 0) argc = int(ai_.int_args.size());
                if (emit_indirect_call(Operand::make_loc(snap),
                                       snapshot_args(argc, fargc), 0))
                    return true;
                emit_tail_call(0, true, snap);
                return true;
            }
            cur_->term = TermKind::IndirectJump;
            cur_->cond = t.loc;
            mark_incomplete("indirect jump (jump table or computed goto) not reconstructed",
                            insn.address);
        }
        return true;
    }
    if (mn.size() > 1 && mn[0] == 'j') {
        int cc = -1;
        const std::string t = mn.substr(1);
        if (t == "e" || t == "z") cc = CC_E;
        else if (t == "ne" || t == "nz") cc = CC_NE;
        else if (t == "l" || t == "nge") cc = CC_L;
        else if (t == "le" || t == "ng") cc = CC_LE;
        else if (t == "g" || t == "nle") cc = CC_G;
        else if (t == "ge" || t == "nl") cc = CC_GE;
        else if (t == "b" || t == "nae" || t == "c") cc = CC_B;
        else if (t == "be" || t == "na") cc = CC_BE;
        else if (t == "a" || t == "nbe") cc = CC_A;
        else if (t == "ae" || t == "nb" || t == "nc") cc = CC_AE;
        else if (t == "s") cc = CC_S;
        else if (t == "ns") cc = CC_NS;
        else if (t == "o") cc = CC_O;
        else if (t == "no") cc = CC_NO;
        else if (t == "p" || t == "pe") cc = CC_P;
        else if (t == "np" || t == "po") cc = CC_NP;
        if (cc < 0) {
            mark_incomplete("unsupported conditional branch '" + mn + "'", insn.address);
            return false;
        }
        Operand c;
        if (!condition(cc, c)) return false;
        terminates = true;
        cur_->term = TermKind::CondJump;
        cur_->target = (op(0).type == X86_OP_IMM) ? uint64_t(op(0).imm) : 0;
        cur_->fallthrough = insn.address + insn.size;
        cur_->cond = c.loc;
        return true;
    }
    if (mn == "call") {
        const bool indirect = (op(0).type != X86_OP_IMM);
        int argc = 0;
        for (size_t i = 0; i < arg_written_.size(); ++i)
            if (arg_written_[i]) argc = int(i) + 1;
        // A float or double argument travels in the vector file, so the cells
        // written since the previous call are passed after the integers. The
        // callee's parameter list is built in the same order.
        int fargc = 0;
        for (size_t i = 0; i < fp_arg_written_.size(); ++i)
            if (fp_arg_written_[i]) fargc = int(i) + 1;
        int int_pad_from = -1;
        bool noreturn_call = false;
        if (!indirect && !(al_xmm_count_ >= 0 && al_age_ <= 4)) {
            // A known libc prototype fixes the arity exactly. The
            // written-register heuristic over-counts whenever argument
            // registers were used as scratch since the last call (strlen
            // after a vectorised loop carried twelve arguments, measured;
            // __tls_get_addr carried four and invented two parameters for
            // its caller). Only imports qualify: a locally defined
            // function that happens to share the name keeps the heuristic.
            // This is the same evidence retdec's function-prototype
            // database encodes, reduced to arity and noreturn.
            struct Proto { const char* name; int iargc; int fargc; bool noreturn; };
            static const Proto kProtos[] = {
                {"setjmp", 1, 0, false}, {"_setjmp", 1, 0, false},
                {"__sigsetjmp", 2, 0, false}, {"sigsetjmp", 2, 0, false},
                {"longjmp", 2, 0, true}, {"siglongjmp", 2, 0, true},
                {"__tls_get_addr", 1, 0, false},
                {"pthread_create", 4, 0, false}, {"pthread_join", 2, 0, false},
                {"pthread_once", 2, 0, false}, {"pthread_exit", 1, 0, true},
                {"pthread_mutex_lock", 1, 0, false},
                {"pthread_mutex_unlock", 1, 0, false}, {"pthread_self", 0, 0, false},
                {"pthread_detach", 1, 0, false},
                {"pthread_mutex_init", 2, 0, false},
                {"pthread_mutex_destroy", 1, 0, false},
                {"pthread_cond_wait", 2, 0, false},
                {"pthread_cond_signal", 1, 0, false},
                {"pthread_cond_broadcast", 1, 0, false},
                {"pthread_key_create", 2, 0, false},
                {"pthread_setspecific", 2, 0, false},
                {"pthread_getspecific", 1, 0, false},
                {"sem_init", 3, 0, false}, {"sem_wait", 1, 0, false},
                {"sem_post", 1, 0, false}, {"sem_destroy", 1, 0, false},
                {"strlen", 1, 0, false}, {"strcpy", 2, 0, false},
                {"strncpy", 3, 0, false}, {"strcat", 2, 0, false},
                {"strncat", 3, 0, false}, {"strcmp", 2, 0, false},
                {"strncmp", 3, 0, false}, {"strchr", 2, 0, false},
                {"strrchr", 2, 0, false}, {"strstr", 2, 0, false},
                {"strdup", 1, 0, false}, {"memcpy", 3, 0, false},
                {"memmove", 3, 0, false}, {"memset", 3, 0, false},
                {"memcmp", 3, 0, false}, {"memchr", 3, 0, false},
                {"malloc", 1, 0, false}, {"calloc", 2, 0, false},
                {"realloc", 2, 0, false}, {"free", 1, 0, false},
                {"abort", 0, 0, true}, {"exit", 1, 0, true},
                {"_exit", 1, 0, true}, {"_Exit", 1, 0, true},
                {"atexit", 1, 0, false}, {"atoi", 1, 0, false},
                {"atol", 1, 0, false}, {"atoll", 1, 0, false},
                {"abs", 1, 0, false}, {"labs", 1, 0, false},
                {"rand", 0, 0, false}, {"srand", 1, 0, false},
                {"qsort", 4, 0, false}, {"bsearch", 5, 0, false},
                {"puts", 1, 0, false}, {"putchar", 1, 0, false},
                {"getchar", 0, 0, false}, {"fputs", 2, 0, false},
                {"fputc", 2, 0, false}, {"fgets", 3, 0, false},
                {"fwrite", 4, 0, false}, {"fread", 4, 0, false},
                {"fflush", 1, 0, false}, {"fopen", 2, 0, false},
                {"fclose", 1, 0, false},
                {"sqrt", 0, 1, false}, {"fabs", 0, 1, false},
                {"floor", 0, 1, false}, {"ceil", 0, 1, false},
                {"round", 0, 1, false}, {"trunc", 0, 1, false},
                {"pow", 0, 2, false}, {"fma", 0, 3, false},
                {"exp", 0, 1, false}, {"log", 0, 1, false},
                {"sin", 0, 1, false}, {"cos", 0, 1, false},
                {"__stack_chk_fail", 0, 0, true},
                {"__assert_fail", 4, 0, true},
                {"__errno_location", 0, 0, false},
                {"__ctype_b_loc", 0, 0, false},
                {"__memcpy_chk", 4, 0, false}, {"__strcpy_chk", 3, 0, false},
                {"__strlen_chk", 2, 0, false},
                {"__memset_chk", 4, 0, false}, {"__memmove_chk", 4, 0, false},
                {"__strcat_chk", 3, 0, false}, {"__strncpy_chk", 4, 0, false},
                {"div", 2, 0, false}, {"ldiv", 2, 0, false},
                {"lldiv", 2, 0, false}, {"strndup", 2, 0, false},
                {"memmem", 4, 0, false}, {"clock_gettime", 2, 0, false},
                {"gettimeofday", 2, 0, false}, {"nanosleep", 2, 0, false},
                {"raise", 1, 0, false}, {"signal", 2, 0, false},
                {"sigemptyset", 1, 0, false}, {"sigaction", 3, 0, false},
                {"__cxa_atexit", 3, 0, false},
                {"__cxa_finalize", 1, 0, false},
                {"_Unwind_Resume", 1, 0, true},
                {"__gxx_personality_v0", 5, 0, false},
            };
            const std::string callee = import_name(uint64_t(op(0).imm));
            if (!callee.empty()) {
                for (const auto& p : kProtos) {
                    if (callee != p.name) continue;
                    argc = p.iargc;
                    fargc = p.fargc;
                    noreturn_call = p.noreturn;
                    break;
                }
            }
        }
        if (al_xmm_count_ >= 0 && al_age_ <= 4) {
            // Variadic call: AL says how many xmm registers carry arguments
            // (they need not have been written in this function -- a
            // forwarder passes them through), and the callee snapshots all
            // six integer registers before them.  Integer slots the caller
            // never wrote are padded with zero, not read (snapshot_args).
            int_pad_from = argc;
            argc = int(ai_.int_args.size());
            fargc = al_xmm_count_;
        }
        if (indirect) {
            // Read the target before emitting anything for the call itself:
            // reading a memory target (`call *(%rbx,%r14)`) emits its load,
            // and emitting that after the call statement both puts the load
            // after its use in the IR and invalidates the reference to the
            // call statement when the statement list reallocates.
            Operand t;
            if (!read_operand(op(0), 8, t, cur_sp)) return false;
            Location snap = snapshot_target(op(0), t, cur_sp);
            // Unknown callee: carry every integer argument register, for the
            // same pass-through reason as the indirect tail jump, unless
            // floating point arguments would be displaced by the padding.
            if (fargc == 0 && int_pad_from < 0) argc = int(ai_.int_args.size());
            std::vector<Operand> args = snapshot_args(argc, fargc, int_pad_from);
            if (emit_indirect_call(Operand::make_loc(snap), args,
                                   insn.address + insn.size)) {
                terminates = true;  // the switch arms rejoin at the next block
            } else {
                RawStmt& s = emit(RawStmt::Kind::Call);
                s.width = 8;
                s.is_indirect_call = true;
                s.has_callee = false;
                s.store_addr = snap;
                s.imm = uint64_t(args.size());
                s.srcs = args;
                s.dst = Location::reg_loc(ai_.ret, 8);
            }
        } else {
            RawStmt& s = emit(RawStmt::Kind::Call);
            s.width = 8;
            s.callee_addr = uint64_t(op(0).imm);
            s.is_indirect_call = false;
            s.has_callee = true;
            for (int i = 0; i < argc; ++i)
                s.srcs.push_back(int_pad_from >= 0 && i >= int_pad_from
                                     ? Operand::make_imm(0, 8)
                                     : Operand::make_loc(Location::reg_loc(
                                           ai_.int_args[size_t(i)], 8)));
            for (int i = 0; i < fargc; ++i)
                s.srcs.push_back(
                    Operand::make_loc(Location::reg_loc(ai_.fp_args[size_t(i)], 8)));
            s.imm = uint64_t(argc + fargc);
            s.dst = Location::reg_loc(ai_.ret, 8);
            // The result also lands in xmm0: a float/double callee returns
            // there, and the caller's next FP instruction reads it
            // (`call sum_d; mulsd xmm0,[4.0]`).  Without this the lifter
            // kept the pre-call xmm0 value and multiplied the first
            // argument instead of the sum (measured).  xmm0 is
            // caller-saved, so no correct caller reads a pre-call value
            // after the call; the integer result stays in rax as before.
            assign(vec_cell(0, false),
                   Operand::make_loc(Location::reg_loc(ai_.ret, 8)));
            assign(vec_cell(0, true), Operand::make_imm(0, 8));
        }
        // A call clobbers the caller-saved registers, so no constant or table
        // provenance they held is known to survive it.
        for (Cell c : {x86::RAX, x86::RCX, x86::RDX, x86::RSI, x86::RDI, x86::R8, x86::R9,
                       x86::R10, x86::R11}) {
            reg_const_.erase(c);
            reg_table_value_.erase(c);
            reg_table_slot_.erase(c);
            reg_addr_base_.erase(c);
            reg_stack_source_.erase(c);
        }
        arg_written_.assign(ai_.int_args.size(), false);
        fp_arg_written_.assign(ai_.fp_args.size(), false);
        // The FP result sits in xmm0, already the first FP argument
        // register for a following call (`call do_fma; call dbits_lo`
        // passes it straight through; without this the second call
        // carried no argument and arity padding supplied zero, measured).
        if (!fp_arg_written_.empty()) fp_arg_written_[0] = true;
        al_xmm_count_ = -1;
        flags_.valid = false;  // a call clobbers the flags
        // x64 ABI: the x87 stack is empty across a call, except that a
        // long-double callee (MSVC _CI* helpers, strtold) returns in st(0)
        // and the caller immediately fstpt's it. Mirror the xmm0 result
        // assignment above: st(0) becomes the call result, so that fstp
        // consumes it instead of underflowing. A following fld pushes on
        // top, exactly as on hardware.
        x87_.clear();
        if (!terminates)
            x87_.push_back(snapshot_op(
                Operand::make_loc(Location::reg_loc(ai_.ret, 8))));
        if (noreturn_call) {
            // longjmp/abort/exit never return: no fallthrough edge. The
            // non-local edge itself is the real longjmp in the output,
            // landing back at the matching setjmp call (returns_twice);
            // what the lifter must not do is invent a return path here.
            terminates = true;
            cur_->term = TermKind::Return;
            RawStmt& ret = emit(RawStmt::Kind::Ret);
            ret.width = 8;
            ret.srcs.push_back(
                Operand::make_loc(Location::reg_loc(ai_.ret, 8)));
        }
        return true;
    }
    if (mn == "ret") {
        terminates = true;
        cur_->term = TermKind::Return;
        RawStmt& s = emit(RawStmt::Kind::Ret);
        s.width = 8;
        Operand a;
        // A function that returns a float or a double leaves it in xmm0.
        // Which register carries the result is decided by the last write
        // in this block: a variadic FP function writes rax all through its
        // body (va_list fields, stack canary) and reloads xmm0 in the
        // epilogue, so "rax was ever written" returns the canary instead
        // of the sum (measured).  A call's modelled destination is rax,
        // so a tail `call; ret` still returns the call result.  With no
        // write to either in this block, fall back to the ever-written
        // test.
        int last_ret_reg = 0;  // 1 = rax, 2 = xmm0
        auto block_last_ret_reg = [&](const RawBlock& blk) {
            for (size_t i = blk.stmts.size(); i-- > 0;) {
                const RawStmt& st = blk.stmts[i];
                if (st.dst.kind != Location::Kind::Reg) continue;
                if (st.dst.reg.id == x86::RAX) return 1;
                if (st.dst.reg.id == x86::vec_lo(0)) return 2;
            }
            return 0;
        };
        if (cur_) last_ret_reg = block_last_ret_reg(*cur_);
        if (last_ret_reg == 0 && cur_) {
            // The ret sits in a bare epilogue block (`add rsp,N; pop rbp;
            // ret`) that several arms jump to: the result register is
            // whichever one every predecessor wrote last. An unrolled
            // variadic FP sum reaches its epilogue from five `je` arms
            // that each end in addsd, while rax still holds the save-area
            // address; the ever-written fallback returned that address
            // (measured, fx_varargs_double at -O2).
            std::set<int> votes;
            std::set<uint32_t> seen;
            std::vector<uint32_t> work;
            auto preds_of = [&](uint64_t start) {
                std::vector<uint32_t> preds;
                for (size_t p = 0; p < succ_addrs_.size() &&
                                    p < fn_.blocks.size(); ++p)
                    for (uint64_t sa : succ_addrs_[p])
                        if (sa == start) preds.push_back(uint32_t(p));
                return preds;
            };
            for (uint32_t p : preds_of(cur_->start)) work.push_back(p);
            while (!work.empty() && votes.size() <= 1) {
                const uint32_t p = work.back();
                work.pop_back();
                if (!seen.insert(p).second || seen.size() > 64) continue;
                const int v = block_last_ret_reg(fn_.blocks[p]);
                if (v != 0) {
                    votes.insert(v);
                } else {
                    for (uint32_t q : preds_of(fn_.blocks[p].start))
                        work.push_back(q);
                }
            }
            if (votes.size() == 1) last_ret_reg = *votes.begin();
        }
        const bool rax_written = x86::RAX < cell_written_.size() && cell_written_[x86::RAX];
        const bool xmm0_written =
            x86::vec_lo(0) < cell_written_.size() && cell_written_[x86::vec_lo(0)];
        if (last_ret_reg == 0 && !x87_.empty() && !rax_written &&
            !xmm0_written)
            // Long double result in st(0): the ABI leaves the x87 stack
            // empty at ret except for this, and neither integer nor xmm
            // result register was ever written.
            s.srcs.push_back(x87_.back());
        else if (last_ret_reg == 2 || (last_ret_reg == 0 && !rax_written && xmm0_written))
            s.srcs.push_back(Operand::make_loc(vec_cell(0, false)));
        else if (reg_read(X86_REG_RAX, 8, a))
            s.srcs.push_back(a);
        return true;
    }

    if (lift_x87(insn, cur_sp)) return true;
    if (lift_sse(insn, cur_sp)) return true;

    mark_incomplete("unsupported instruction '" + mn + "'", insn.address);
    return false;
}

// ---------------------------------------------------------------------------
// 128-bit vector state (SSE2 integer subset)
// ---------------------------------------------------------------------------
// Compilers vectorise even small reduction loops at -O1 and above, so an engine
// that cannot read the vector form loses the *entire* loop body: the block stops
// at the first unmodelled instruction, the loop keeps its condition and nothing
// else, and the reconstructed function spins forever. Lifting the vector form is
// therefore not an optional extra, it is what makes an optimised loop readable at
// all.
//
// A 128-bit register is carried as its two 64-bit halves. Instructions whose
// lanes stay inside a half become one helper call per half; the ones that move
// data across the boundary (pshufd, packuswb) pass both halves to each result
// half. The helper itself is emitted into the C output, so the IR keeps the exact
// operand flow and the lane arithmetic stays in one place.
namespace {

bool xmm_index(unsigned cs_reg, int& idx) {
    if (cs_reg >= X86_REG_XMM0 && cs_reg <= X86_REG_XMM15) {
        idx = int(cs_reg - X86_REG_XMM0);
        return true;
    }
    return false;
}

}  // namespace

void X86Lifter::intrinsic(const char* name, std::vector<Operand> args, const Location& dst) {
    if (dst.kind == Location::Kind::Reg) {
        note_fp_arg(dst.reg.id);
        if (dst.reg.id < cell_written_.size()) cell_written_[dst.reg.id] = true;
    }
    RawStmt& s = emit(RawStmt::Kind::Call);
    s.width = 8;
    s.has_callee = true;
    s.callee = name;
    s.callee_addr = 0;
    s.is_indirect_call = false;
    s.imm = uint64_t(args.size());
    s.srcs = std::move(args);
    s.dst = dst;
}

Location X86Lifter::intrinsic_value(const char* name, std::vector<Operand> args) {
    const Location t = Location::temp_loc(new_temp(), 8);
    intrinsic(name, std::move(args), t);
    return t;
}

void X86Lifter::vec_commit(int idx, const Location& lo, const Location& hi) {
    assign(vec_cell(idx, false), Operand::make_loc(lo));
    assign(vec_cell(idx, true), Operand::make_loc(hi));
}

bool X86Lifter::vec_write(int idx, const Operand& lo, const Operand& hi) {
    // Snapshot both halves first: `punpckhqdq %xmm0,%xmm0` writes the
    // high half into the low cell, and the high result must still read
    // the old high half, not the value just stored.
    auto snap = [&](const Operand& v) {
        if (v.is_imm) return v;
        Location t = Location::temp_loc(new_temp(), 8);
        assign(t, v);
        return Operand::make_loc(t);
    };
    const Operand slo = snap(lo);
    const Operand shi = snap(hi);
    assign(vec_cell(idx, false), slo);
    assign(vec_cell(idx, true), shi);
    return true;
}

bool X86Lifter::vec_read(const cs_x86_op& op, Operand& lo, Operand& hi, int64_t cur_sp) {
    if (op.type == X86_OP_REG) {
        int idx = 0;
        if (!xmm_index(op.reg, idx)) {
            mark_incomplete("128-bit operand is not an xmm register",
                            cur_ ? cur_->end : fn_.entry);
            return false;
        }
        lo = Operand::make_loc(vec_cell(idx, false));
        hi = Operand::make_loc(vec_cell(idx, true));
        return true;
    }
    if (op.type == X86_OP_MEM) {
        // 16 bytes of memory are two 8-byte accesses; the second is the first
        // one displaced by 8, which keeps stack and global bases resolved by the
        // same code path.
        cs_x86_op first = op, second = op;
        first.size = 8;
        second.size = 8;
        second.mem.disp = op.mem.disp + 8;
        return read_operand(first, 8, lo, cur_sp) && read_operand(second, 8, hi, cur_sp);
    }
    mark_incomplete("unsupported 128-bit operand", cur_ ? cur_->end : fn_.entry);
    return false;
}

// One operand of a scalar (lane 0) SSE instruction. An xmm register is read as
// its low 64-bit cell — that is where lane 0 lives — while memory is read at the
// instruction's own element width, so a `movss` from the stack is a 4-byte load
// and not an 8-byte one that would run into the next slot.
bool X86Lifter::scalar_read(const cs_x86_op& op, uint8_t width, Operand& out,
                            int64_t cur_sp) {
    if (op.type == X86_OP_REG) {
        int idx = 0;
        if (xmm_index(op.reg, idx)) {
            out = Operand::make_loc(vec_cell(idx, false));
            return true;
        }
    }
    return read_operand(op, width, out, cur_sp);
}

bool X86Lifter::vec_store(const cs_x86_op& op, const Operand& lo, const Operand& hi,
                          int64_t cur_sp) {
    if (op.type != X86_OP_MEM) {
        mark_incomplete("128-bit store destination is not memory",
                        cur_ ? cur_->end : fn_.entry);
        return false;
    }
    cs_x86_op first = op, second = op;
    first.size = 8;
    second.size = 8;
    second.mem.disp = op.mem.disp + 8;
    return write_operand(first, lo, 8, cur_sp) && write_operand(second, hi, 8, cur_sp);
}

// ---------------------------------------------------------------------------
// x87 (MSVC x64 CRT long-double / _CI* helper code still uses it: the PE64
// matrix binary had 38 functions truncated at an unmodelled `fld`).
// Modelled exactly as in the x86-32 lifter: the stack holds double bit
// patterns in 8-byte operands, arithmetic goes through the same binoryx_*sd
// helpers, and fcomi/fucomi set the float-compare flag state condition()
// already consumes. 80-bit (tbyte) loads/stores convert to/from the double
// bit pattern in the IR itself (see ld_to_double/double_to_ld).
// ---------------------------------------------------------------------------
bool X86Lifter::lift_x87(const cs_insn& ins, int64_t cur_sp) {
    const cs_x86& x = ins.detail->x86;
    std::string mn = strip_hint_prefixes(ins.mnemonic ? ins.mnemonic : "");
    if (mn.empty() || mn[0] != 'f') return false;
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
            mark_incomplete("x87 stack underflow in '" + mn + "'", ins.address);
            return false;
        }
        out = x87_[x87_.size() - 1 - size_t(i)];
        return true;
    };
    auto push = [&](Operand v) { x87_.push_back(snapshot_op(v)); };
    // 80-bit long double <-> double bit pattern, computed in the IR (there
    // is no 80-bit helper in the codegen table). Normal/inf/nan/zero are
    // exact; ld->double rounds to nearest-even, double denormals flush
    // through the denormal path, ld denormals flush to signed zero (they
    // are far below the smallest double denormal), and a denormal double
    // stored with fstpt gets an unnormal ld encoding (named limit).
    auto cmp_op = [&](Op o, Operand a, Operand b, bool sgn = false) {
        return loc_op(compute(o, {a, b}, 8, sgn));
    };
    auto sel_op = [&](Operand c, Operand a, Operand b) {
        return loc_op(compute(Op::Select, {c, a, b}, 8));
    };
    auto ld_to_double = [&](Operand mant, Operand se) {
        const Operand sign = bin_op(Op::Shl, bin_op(Op::Shr, se, imm_op(15)),
                                    imm_op(63));
        const Operand exp = bin_op(Op::And, se, imm_op(0x7fff));
        const Operand frac =
            bin_op(Op::And, bin_op(Op::Shr, mant, imm_op(11)),
                   imm_op(0x000fffffffffffffull));
        const Operand dropped = bin_op(Op::And, mant, imm_op(0x7ff));
        const Operand round = bin_op(
            Op::Or, cmp_op(Op::UGt, dropped, imm_op(0x400)),
            bin_op(Op::And, cmp_op(Op::Eq, dropped, imm_op(0x400)),
                   bin_op(Op::And, frac, imm_op(1))));
        const Operand frac_r = bin_op(Op::Add, frac, round);
        const Operand carry = bin_op(Op::Shr, frac_r, imm_op(52));
        // Biased double exponent as a signed value in an 8-byte operand.
        const Operand e = bin_op(Op::Sub, exp, imm_op(15360));
        const Operand normal = bin_op(
            Op::Or, sign,
            bin_op(Op::Or,
                   bin_op(Op::Shl, bin_op(Op::Add, e, carry), imm_op(52)),
                   bin_op(Op::And, frac_r, imm_op(0x000fffffffffffffull))));
        // Double-denormal result (e <= 0): shift the explicit-integer-bit
        // mantissa down; cap the shift so generated C never shifts >= 64.
        const Operand shift = sel_op(cmp_op(Op::Lt, e, imm_op(uint64_t(-60)), true),
                                     imm_op(63), bin_op(Op::Sub, imm_op(12), e));
        const Operand denorm =
            bin_op(Op::Or, sign, bin_op(Op::Shr, mant, shift));
        const Operand inf = bin_op(Op::Or, sign, imm_op(0x7ff0000000000000ull));
        const Operand nan_inf = bin_op(Op::Or, inf, frac);
        Operand r = sel_op(cmp_op(Op::Le, e, imm_op(0), true), denorm, normal);
        r = sel_op(cmp_op(Op::Ge, e, imm_op(0x7ff), true), inf, r);
        r = sel_op(cmp_op(Op::Eq, exp, imm_op(0)), sign, r);
        r = sel_op(cmp_op(Op::Eq, exp, imm_op(0x7fff)), nan_inf, r);
        return r;
    };
    auto double_to_ld = [&](Operand v, Operand& mant, Operand& se) {
        const Operand sign = bin_op(Op::Shr, v, imm_op(63));
        const Operand dexp =
            bin_op(Op::And, bin_op(Op::Shr, v, imm_op(52)), imm_op(0x7ff));
        const Operand dfrac = bin_op(Op::And, v, imm_op(0x000fffffffffffffull));
        const Operand is_special = cmp_op(Op::Eq, dexp, imm_op(0x7ff));
        const Operand is_zero =
            bin_op(Op::And, cmp_op(Op::Eq, dexp, imm_op(0)),
                   cmp_op(Op::Eq, dfrac, imm_op(0)));
        const Operand is_denorm =
            bin_op(Op::And, cmp_op(Op::Eq, dexp, imm_op(0)),
                   cmp_op(Op::Ne, dfrac, imm_op(0)));
        mant = bin_op(Op::Or, imm_op(0x8000000000000000ull),
                      bin_op(Op::Shl, dfrac, imm_op(11)));
        mant = sel_op(is_denorm, bin_op(Op::Shl, dfrac, imm_op(12)), mant);
        mant = sel_op(is_zero, imm_op(0), mant);
        se = bin_op(Op::Or, bin_op(Op::Shl, sign, imm_op(15)),
                    bin_op(Op::Add, dexp, imm_op(15360)));
        se = sel_op(is_denorm, bin_op(Op::Or, bin_op(Op::Shl, sign, imm_op(15)),
                                      imm_op(15360)),
                    se);
        se = sel_op(is_special,
                    bin_op(Op::Or, bin_op(Op::Shl, sign, imm_op(15)),
                           imm_op(0x7fff)),
                    se);
        se = sel_op(is_zero, bin_op(Op::Shl, sign, imm_op(15)), se);
    };

    if (mn == "fld" || mn == "fild") {
        if (x.op_count >= 1 && st_index(op(0)) >= 0) {
            Operand v;
            if (!st(st_index(op(0)), v)) return false;
            push(v);
            return true;
        }
        if (x.op_count < 1) return false;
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
            se = loc_op(compute(Op::Cast, {snapshot_op(se)}, 8));
            push(ld_to_double(snapshot_op(mant), se));
            return true;
        }
        Operand v;
        if (!read_operand(op(0), mw, v, cur_sp)) return false;
        if (mn == "fld" && mw == 4) {
            push(x87_intrinsic("binoryx_cvtss2sd", {snapshot_op(v)}));
        } else if (mn == "fld" && mw == 8) {
            push(v);
        } else if (mn == "fild" && mw <= 4) {
            Operand wide = loc_op(compute(Op::Cast, {snapshot_op(v)}, 8, true));
            push(x87_intrinsic("binoryx_cvtsi2sd", {wide}));
        } else if (mn == "fild" && mw == 8) {
            push(x87_intrinsic("binoryx_cvtsi2sd", {snapshot_op(v)}));
        } else {
            mark_incomplete("x87 80-bit load not modelled", ins.address);
            return false;
        }
        return true;
    }
    if (mn == "fld1") { push(imm_op(0x3ff0000000000000ull)); return true; }
    if (mn == "fldz") { push(imm_op(0)); return true; }
    if (mn == "fldpi") { push(imm_op(0x400921fb54442d18ull)); return true; }
    if (mn == "fldl2e") { push(imm_op(0x3ff71547652b82feull)); return true; }
    if (mn == "fldl2t") { push(imm_op(0x400a934f0979a371ull)); return true; }
    if (mn == "fldlg2") { push(imm_op(0x3fd34413509f79ffull)); return true; }
    if (mn == "fldln2") { push(imm_op(0x3fe62e42fefa39efull)); return true; }
    if (mn == "fst" || mn == "fstp" || mn == "fist" || mn == "fistp" ||
        mn == "fisttp") {
        Operand v;
        if (!st(0, v)) return false;
        const bool pop = mn.back() == 'p';
        if (x.op_count >= 1 && st_index(op(0)) >= 0) {
            const int i = st_index(op(0));
            if (size_t(i) < x87_.size())
                x87_[x87_.size() - 1 - size_t(i)] = snapshot_op(v);
        } else if (x.op_count >= 1) {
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
            if (mn == "fst" || mn == "fstp") {
                if (mw == 4) {
                    out = loc_op(compute(
                        Op::Cast,
                        {x87_intrinsic("binoryx_cvtsd2ss", {imm_op(0), v})}, 4));
                } else if (mw == 8) {
                    out = v;
                } else {
                    mark_incomplete("x87 80-bit store not modelled", ins.address);
                    return false;
                }
            } else {
                const char* helper =
                    mn == "fisttp" ? "binoryx_cvttsd2si" : "binoryx_cvtsd2si";
                out = loc_op(compute(Op::Cast, {x87_intrinsic(helper, {v})}, mw));
            }
            if (!write_operand(op(0), out, mw, cur_sp)) return false;
        }
        if (pop && !x87_.empty()) x87_.pop_back();
        return true;
    }
    // Arithmetic: fadd/fsub/fsubr/fmul/fdiv/fdivr, with p (pop) forms and
    // st(i),st(0) / st(0),st(i) / memory operand shapes. fiadd/fisub/... read
    // an integer memory operand.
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
                        mw <= 4 ? loc_op(compute(Op::Cast, {snapshot_op(v)}, 8, true))
                                : snapshot_op(v);
                    src = x87_intrinsic("binoryx_cvtsi2sd", {wide});
                } else {
                    src = mw == 4 ? x87_intrinsic("binoryx_cvtss2sd", {snapshot_op(v)})
                                  : v;
                }
            }
            Operand dst;
            if (!st(dst_i, dst)) return false;
            Operand r = rev ? x87_intrinsic(ar.second, {src, dst})
                            : x87_intrinsic(ar.second, {dst, src});
            if (size_t(dst_i) < x87_.size())
                x87_[x87_.size() - 1 - size_t(dst_i)] = snapshot_op(r);
            if (pop && !x87_.empty()) x87_.pop_back();
            return true;
        }
    }
    if (mn == "fchs" || mn == "fabs" || mn == "fsqrt") {
        Operand v;
        if (!st(0, v)) return false;
        Operand r = mn == "fchs"
                        ? bin_op(Op::Xor, v, imm_op(0x8000000000000000ull))
                    : mn == "fabs"
                        ? bin_op(Op::And, v, imm_op(0x7fffffffffffffffull))
                        : x87_intrinsic("binoryx_sqrtsd", {v});
        if (!x87_.empty()) x87_.back() = snapshot_op(r);
        return true;
    }
    if (mn == "fxch") {
        const int i = x.op_count >= 1 ? st_index(op(0)) : 1;
        Operand a, b;
        if (!st(0, a) || !st(i, b)) return false;
        if (!x87_.empty()) {
            x87_.back() = snapshot_op(b);
            x87_[x87_.size() - 1 - size_t(i)] = snapshot_op(a);
        }
        return true;
    }
    if (mn == "ffree" || mn == "ffreep") {
        if (mn == "ffreep" && !x87_.empty()) x87_.pop_back();
        return true;
    }
    if (mn.rfind("fcmov", 0) == 0 && x.op_count >= 1) {
        const int cc = cc_from_suffix(mn.substr(5));
        Operand cond, src, dst;
        if (cc < 0 || !condition(cc, cond)) return false;
        if (!st(st_index(op(0)), src) || !st(0, dst)) return false;
        if (!x87_.empty())
            x87_.back() = snapshot_op(loc_op(compute(Op::Select, {cond, src, dst}, 8)));
        return true;
    }
    if (mn == "fcom" || mn == "fcomp" || mn == "fcompp" || mn == "fucom" ||
        mn == "fucomp" || mn == "fucompp" || mn == "fcomi" || mn == "fcomip" ||
        mn == "fucomi" || mn == "fucomip" || mn == "ftst" || mn == "ficom" ||
        mn == "ficomp") {
        Operand a, b;
        if (!st(0, a)) return false;
        if (mn == "ftst") {
            b = imm_op(0);
        } else if (x.op_count >= 1 && st_index(op(0)) >= 0) {
            if (!st(st_index(op(0)), b)) return false;
        } else if (x.op_count >= 1) {
            const uint8_t mw = op(0).size ? uint8_t(op(0).size) : 4;
            Operand v;
            if (!read_operand(op(0), mw, v, cur_sp)) return false;
            if (mn.rfind("fi", 0) == 0) {
                Operand wide =
                    mw <= 4 ? loc_op(compute(Op::Cast, {snapshot_op(v)}, 8, true))
                            : snapshot_op(v);
                b = x87_intrinsic("binoryx_cvtsi2sd", {wide});
            } else {
                b = mw == 4 ? x87_intrinsic("binoryx_cvtss2sd", {snapshot_op(v)}) : v;
            }
        } else {
            if (!st(1, b)) return false;
        }
        flags_ = FlagState{};
        flags_.valid = true;
        flags_.is_fcmp = true;
        flags_.fcmp_double = true;
        flags_.fa = snapshot_op(a);
        flags_.fb = snapshot_op(b);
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
        mark_incomplete("x87 status word (fnstsw) not modelled", ins.address);
        if (x.op_count >= 1) return write_operand(op(0), imm_op(0, 2), 2, cur_sp);
        return true;
    }
    if (mn == "fnstcw" || mn == "fstcw") {
        if (x.op_count >= 1) return write_operand(op(0), imm_op(0x027f, 2), 2, cur_sp);
        return true;
    }
    if (mn == "fldcw" || mn == "fninit" || mn == "finit" || mn == "fnclex" ||
        mn == "fclex" || mn == "fwait" || mn == "fnop") {
        if (mn == "fninit" || mn == "finit") x87_.clear();
        return true;  // control word / exception state not reconstructed
    }
    return false;
}

bool X86Lifter::lift_sse(const cs_insn& insn, int64_t cur_sp) {
    const cs_x86& x = insn.detail->x86;
    // `lock` is a prefix, not an operation: strip it and lift the instruction it
    // guards. The data flow is the same; only the atomicity differs, which the
    // reconstructed C expresses by being a single-threaded equivalent.
    std::string mn = insn.mnemonic ? insn.mnemonic : "";
    if (mn.rfind("lock ", 0) == 0) mn = mn.substr(5);
    if (x.op_count < 1) return false;
    auto opnd = [&](int i) -> const cs_x86_op& { return x.operands[i]; };
    int di = 0;
    const bool dst_is_vec = opnd(0).type == X86_OP_REG && xmm_index(opnd(0).reg, di);
    // VEX forms spell the same operation with an explicit first source:
    // `vaddsd dst,src1,src2` where legacy `addsd dst,src` reads dst as
    // src1 and keeps dst's upper bits; the VEX form takes the upper bits
    // from src1 instead. `base` is the legacy mnemonic (FMA keeps its
    // fmadd213sd shape), `vex3` marks the three-operand form. Shuffle and
    // round forms have their own operand layouts and are handled below.
    if (mn == "vzeroupper" || mn == "vzeroall") {
        for (int i = 0; i < 16; ++i) {
            if (mn == "vzeroall") assign(vec_cell(i, false), Operand::make_imm(0, 8));
            assign(vec_cell(i, true), Operand::make_imm(0, 8));
        }
        return true;
    }
    const bool vex = mn.size() > 1 && mn[0] == 'v';
    const std::string base = vex ? mn.substr(1) : mn;
    const bool vex3 = vex && x.op_count >= 3 && dst_is_vec &&
                      opnd(1).type == X86_OP_REG;
    int s1i = -1;
    const bool src1_is_vec = vex3 && xmm_index(opnd(1).reg, s1i);
    const int src_idx = vex3 ? 2 : 1;
    // First-source halves: src1 in the VEX form, the destination itself in
    // the legacy form (read as it stands; an unwritten low cell is the
    // caller's argument, see vec_src_operand).
    auto src1_lo = [&]() {
        return src1_is_vec ? Operand::make_loc(vec_cell(s1i, false))
                           : vec_src_operand(di);
    };
    auto src1_hi = [&]() {
        return Operand::make_loc(vec_cell(src1_is_vec ? s1i : di, true));
    };
    // Merge operand for single-precision helpers (bits 127:32 preserved):
    // src1's low cell in VEX form, the destination's (zero if unwritten)
    // in legacy form.
    auto merge_lo = [&]() {
        return src1_is_vec ? Operand::make_loc(vec_cell(s1i, false))
                           : vec_dst_operand(di);
    };
    // Commit a scalar lane-0 result: the high cell comes from src1 in the
    // VEX form and is left alone in the legacy form.
    auto commit_scalar = [&](const Operand& lo) {
        assign(vec_cell(di, false), lo);
        if (src1_is_vec) assign(vec_cell(di, true), src1_hi());
        return true;
    };

    // Whole-register moves.
    if (base == "movdqa" || base == "movdqu" || base == "movaps" || base == "movups" ||
        base == "movapd" || base == "movupd" || base == "lddqu" ||
        base == "movntdqa" || base == "movntdq" || base == "movntps" ||
        base == "movntpd") {
        if (x.op_count < 2) return false;
        if (dst_is_vec) {
            Operand lo, hi;
            if (!vec_read(opnd(1), lo, hi, cur_sp)) return false;
            return vec_write(di, lo, hi);
        }
        int si = 0;
        if (opnd(1).type == X86_OP_REG && xmm_index(opnd(1).reg, si))
            return vec_store(opnd(0), Operand::make_loc(vec_cell(si, false)),
                             Operand::make_loc(vec_cell(si, true)), cur_sp);
        return false;
    }

    // Lane zero to/from a general-purpose operand: the upper 96 bits are zeroed.
    // The three-operand VEX form merges instead: vmovq dst,src1,src2 takes
    // lane 0 from src2 and bits 127:64 from src1.
    if (base == "movd" || base == "movq") {
        if (x.op_count < 2) return false;
        const uint8_t w = (base == "movq") ? 8 : 4;
        if (dst_is_vec) {
            Operand v;
            if (!scalar_read(opnd(src_idx), w, v, cur_sp)) return false;
            Operand lo = (w < 8) ? Operand::make_loc(compute(Op::Cast, {v}, 8)) : v;
            if (src1_is_vec) {
                if (w < 8)
                    lo = Operand::make_loc(intrinsic_value(
                        "binoryx_movss", {merge_lo(), lo}));
                return vec_write(di, lo, src1_hi());
            }
            return vec_write(di, lo, Operand::make_imm(0, 8));
        }
        int si = 0;
        if (opnd(1).type == X86_OP_REG && xmm_index(opnd(1).reg, si)) {
            Operand lo = Operand::make_loc(vec_cell(si, false));
            if (w < 8) lo = Operand::make_loc(compute(Op::Cast, {lo}, w));
            return write_operand(opnd(0), lo, w, cur_sp);
        }
        return false;
    }

    // Element-wise logic: a single 64-bit operator per half, no helper needed.
    // The float forms of the same bitwise instructions: XORPS/XORPD is how every
    // compiler zeroes a register, and ANDPS/ANDPD is how it takes an absolute
    // value or clears the sign bit. They operate on all 128 bits, exactly like
    // their integer counterparts.
    if (base == "pxor" || base == "pand" || base == "pandn" || base == "por" ||
        base == "xorps" || base == "xorpd" || base == "andps" || base == "andpd" ||
        base == "andnps" || base == "andnpd" || base == "orps" || base == "orpd") {
        if (!dst_is_vec || x.op_count < 2) return false;
        // `xorps %xmm0,%xmm0` (or vxorps dst,src,src) is how every compiler
        // zeroes a register. Reading the register to exclusive-or it with
        // itself would make it look like an incoming parameter, so the
        // result is stated directly.
        int zi = 0;
        const bool self_xor =
            (base == "pxor" || base == "xorps" || base == "xorpd") &&
            opnd(src_idx).type == X86_OP_REG && xmm_index(opnd(src_idx).reg, zi) &&
            zi == (src1_is_vec ? s1i : di);
        if (self_xor) {
            assign(vec_cell(di, false), Operand::make_imm(0, 8));
            assign(vec_cell(di, true), Operand::make_imm(0, 8));
            return true;
        }
        Operand alo, ahi, blo, bhi;
        if (src1_is_vec) {
            alo = Operand::make_loc(vec_cell(s1i, false));
            ahi = Operand::make_loc(vec_cell(s1i, true));
        } else {
            alo = vec_src_operand(di);
            ahi = Operand::make_loc(vec_cell(di, true));
        }
        if (!vec_read(opnd(src_idx), blo, bhi, cur_sp)) return false;
        const bool andn = (base == "pandn" || base == "andnps" || base == "andnpd");
        for (int h = 0; h < 2; ++h) {
            const Location dst = vec_cell(di, h != 0);
            const Operand a = h ? ahi : alo;
            const Operand b = h ? bhi : blo;
            Op o = Op::Xor;
            if (base == "pand" || base == "andps" || base == "andpd") o = Op::And;
            else if (base == "por" || base == "orps" || base == "orpd") o = Op::Or;
            if (andn) {
                // (~src1) & src2; fabs/copysign and fmin/fmax lower to this.
                Operand n = Operand::make_loc(compute(Op::Not, {a}, 8));
                assign(dst, Operand::make_loc(compute(Op::And, {n, b}, 8)));
            } else {
                assign(dst, Operand::make_loc(compute(o, {a, b}, 8)));
            }
        }
        return true;
    }

    // Element-wise arithmetic and compares: one helper call per half. The two
    // halves are independent, and a call resolves its operands before defining
    // its result, so `paddd %xmm1,%xmm1` (destination also a source) is exact.
    struct LaneOp { const char* mn; const char* helper; };
    static const LaneOp kLaneOps[] = {
        {"paddd", "binoryx_paddd"},     {"psubd", "binoryx_psubd"},     {"paddb", "binoryx_paddb"},
        {"psubb", "binoryx_psubb"},     {"pcmpeqd", "binoryx_pcmpeqd"}, {"pcmpeqb", "binoryx_pcmpeqb"},
        {"pminub", "binoryx_pminub"},   {"pmaxub", "binoryx_pmaxub"},   {"pmullw", "binoryx_pmullw"},
    };
    for (const auto& lane : kLaneOps) {
        if (base != lane.mn) continue;
        if (!dst_is_vec || x.op_count < 2) return false;
        Operand slo, shi;
        if (!vec_read(opnd(src_idx), slo, shi, cur_sp)) return false;
        const Location lo = intrinsic_value(lane.helper, {src1_lo(), slo});
        const Location hi = intrinsic_value(lane.helper, {src1_hi(), shi});
        vec_commit(di, lo, hi);
        return true;
    }

    // punpcklqdq/punpckhqdq: interleave the low (or high) quadwords.
    // punpckldq/punpckhdq: interleave 32-bit lanes of the low (or high)
    // quadword. Pure data movement, expressed with shifts and masks.
    if (base == "punpcklqdq" || base == "punpckhqdq" || base == "punpckldq" ||
        base == "punpckhdq") {
        if (!dst_is_vec || x.op_count < 2) return false;
        Operand alo, ahi, blo, bhi;
        alo = src1_lo(); ahi = src1_hi();
        if (!vec_read(opnd(src_idx), blo, bhi, cur_sp)) return false;
        if (base == "punpcklqdq") return vec_write(di, alo, blo);
        if (base == "punpckhqdq") return vec_write(di, ahi, bhi);
        const Operand a = (base == "punpckldq") ? alo : ahi;
        const Operand b = (base == "punpckldq") ? blo : bhi;
        auto interleave = [&](const Operand& x_, const Operand& y_, uint64_t sh) {
            Operand xl = Operand::make_loc(compute(
                Op::And, {Operand::make_loc(compute(
                              Op::Shr, {x_, Operand::make_imm(sh, 8)}, 8)),
                          Operand::make_imm(0xffffffffull, 8)}, 8));
            Operand yl = Operand::make_loc(compute(
                Op::And, {Operand::make_loc(compute(
                              Op::Shr, {y_, Operand::make_imm(sh, 8)}, 8)),
                          Operand::make_imm(0xffffffffull, 8)}, 8));
            return Operand::make_loc(compute(
                Op::Or, {xl, Operand::make_loc(compute(
                                 Op::Shl, {yl, Operand::make_imm(32, 8)}, 8))}, 8));
        };
        return vec_write(di, interleave(a, b, 0), interleave(a, b, 32));
    }

    // Packed double arithmetic: each 64-bit cell is one lane, so the scalar
    // helpers apply per half (addpd/subpd/mulpd/divpd/minpd/maxpd).
    {
        static const char* kPackedPd[] = {"addpd", "subpd", "mulpd",
                                          "divpd", "minpd", "maxpd"};
        for (const char* name : kPackedPd) {
            if (base != name) continue;
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand blo, bhi;
            if (!vec_read(opnd(src_idx), blo, bhi, cur_sp)) return false;
            const std::string helper = std::string("binoryx_") +
                                       std::string(name).substr(0, 3) + "sd";
            const Location lo = intrinsic_value(helper.c_str(), {src1_lo(), blo});
            const Location hi = intrinsic_value(helper.c_str(), {src1_hi(), bhi});
            vec_commit(di, lo, hi);
            return true;
        }
    }

    // shufps/shufpd dst, src1, src2, imm: the low half of the result is
    // selected from src1, the high half from src2 (32-bit lanes for ps,
    // 64-bit for pd). Vectorised buffer initialisation at O2 uses shufps
    // to broadcast a pattern (27 unsupported in the 55/47/62 cluster).
    if (base == "shufps" || base == "shufpd") {
        if (!dst_is_vec || x.op_count < 3) return false;
        const cs_x86_op& im = opnd(x.op_count - 1);
        if (im.type != X86_OP_IMM) return false;
        Operand alo, ahi, blo, bhi;
        alo = src1_lo(); ahi = src1_hi();
        if (!vec_read(opnd(src_idx), blo, bhi, cur_sp)) return false;
        const uint64_t imm = uint64_t(im.imm);
        auto lane32 = [&](const Operand& lo, const Operand& hi, int sel) {
            const Operand& cell = (sel & 2) ? hi : lo;
            Operand v = cell;
            if (sel & 1)
                v = Operand::make_loc(compute(Op::Shr, {v, Operand::make_imm(32, 8)}, 8));
            return Operand::make_loc(compute(
                Op::And, {v, Operand::make_imm(0xffffffffull, 8)}, 8));
        };
        if (base == "shufpd") {
            Operand lo = (imm & 1) ? ahi : alo;
            Operand hi = (imm & 2) ? bhi : blo;
            return vec_write(di, lo, hi);
        }
        auto pair = [&](const Operand& l0, const Operand& l1) {
            return Operand::make_loc(compute(
                Op::Or, {l0, Operand::make_loc(compute(
                                 Op::Shl, {l1, Operand::make_imm(32, 8)}, 8))}, 8));
        };
        return vec_write(di,
                         pair(lane32(alo, ahi, int(imm & 3)),
                              lane32(alo, ahi, int((imm >> 2) & 3))),
                         pair(lane32(blo, bhi, int((imm >> 4) & 3)),
                              lane32(blo, bhi, int((imm >> 6) & 3))));
    }

    // pmuludq: unsigned 32x32->64 on lanes 0 and 2 (the low dword of each
    // quadword), the multiply half of vectorised hashing/pattern code.
    if (base == "pmuludq") {
        if (!dst_is_vec || x.op_count < 2) return false;
        Operand blo, bhi;
        if (!vec_read(opnd(src_idx), blo, bhi, cur_sp)) return false;
        auto mul32 = [&](const Operand& a, const Operand& b) {
            Operand am = Operand::make_loc(compute(
                Op::And, {a, Operand::make_imm(0xffffffffull, 8)}, 8));
            Operand bm = Operand::make_loc(compute(
                Op::And, {b, Operand::make_imm(0xffffffffull, 8)}, 8));
            return Operand::make_loc(compute(Op::Mul, {am, bm}, 8));
        };
        return vec_write(di, mul32(src1_lo(), blo), mul32(src1_hi(), bhi));
    }

    // Packed single arithmetic (addps/subps/mulps/divps/minps/maxps): two
    // float lanes per cell. The ss helper computes lane 0 and merges the
    // upper lane from its first operand, so lane 1 is computed on the
    // shifted cells and shifted back.
    {
        static const char* kPackedPs[] = {"addps", "subps", "mulps",
                                          "divps", "minps", "maxps"};
        for (const char* name : kPackedPs) {
            if (base != name) continue;
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand blo, bhi;
            if (!vec_read(opnd(src_idx), blo, bhi, cur_sp)) return false;
            const std::string helper = std::string("binoryx_") +
                                       std::string(name).substr(0, 3) + "ss";
            auto cell = [&](const Operand& a, const Operand& b) {
                Operand lane0 = Operand::make_loc(
                    intrinsic_value(helper.c_str(), {a, b}));
                Operand a1 = Operand::make_loc(compute(
                    Op::Shr, {a, Operand::make_imm(32, 8)}, 8));
                Operand b1 = Operand::make_loc(compute(
                    Op::Shr, {b, Operand::make_imm(32, 8)}, 8));
                Operand lane1 = Operand::make_loc(
                    intrinsic_value(helper.c_str(), {a1, b1}));
                Operand hi = Operand::make_loc(compute(
                    Op::Shl, {Operand::make_loc(compute(
                                  Op::And, {lane1, Operand::make_imm(0xffffffffull, 8)}, 8)),
                              Operand::make_imm(32, 8)}, 8));
                Operand lo = Operand::make_loc(compute(
                    Op::And, {lane0, Operand::make_imm(0xffffffffull, 8)}, 8));
                return Operand::make_loc(compute(Op::Or, {lo, hi}, 8));
            };
            return vec_write(di, cell(src1_lo(), blo), cell(src1_hi(), bhi));
        }
    }

    // punpck*l*/punpck*h*: each takes one quadword of both operands and produces
    // all 16 result bytes from it, so the low result half interleaves the first
    // lane group of that quadword and the high result half the second. The pair
    // is snapshotted because the first call writes the destination's low half.
    if (base == "punpcklbw" || base == "punpckhbw" || base == "punpcklwd" ||
        base == "punpckhwd") {
        if (!dst_is_vec || x.op_count < 2) return false;
        const bool high = (base == "punpckhbw" || base == "punpckhwd");
        const bool bytes = (base == "punpcklbw" || base == "punpckhbw");
        const char* helper = bytes ? "binoryx_punpckbw" : "binoryx_punpckwd";
        const uint64_t group = bytes ? 4 : 2;   // lanes in one result half
        Operand alo, ahi, blo, bhi;
        alo = src1_lo(); ahi = src1_hi();
        if (!vec_read(opnd(src_idx), blo, bhi, cur_sp)) return false;
        const Operand a = high ? ahi : alo;
        const Operand b = high ? bhi : blo;
        const Location lo = intrinsic_value(
            helper, {a, b, Operand::make_imm(0, 8)});
        const Location hi = intrinsic_value(
            helper, {a, b, Operand::make_imm(group, 8)});
        vec_commit(di, lo, hi);
        return true;
    }

    // packuswb: the result's low half is the saturated low half of the first
    // operand, its high half the saturated low half of the second.
    if (base == "packuswb") {
        if (!dst_is_vec || x.op_count < 2) return false;
        Operand slo, shi;
        if (!vec_read(opnd(src_idx), slo, shi, cur_sp)) return false;
        // The low result half packs the first operand, the high half the
        // second; both are read before either half is written.
        const Location lo = intrinsic_value("binoryx_packuswb", {src1_lo(), src1_hi()});
        const Location hi = intrinsic_value("binoryx_packuswb", {slo, shi});
        vec_commit(di, lo, hi);
        return true;
    }

    // Integer shifts on 32-bit lanes (psrld / pslld / psrad). The count is an
    // immediate, a register, or the implicit one. Each 64-bit half holds two
    // lanes, so one helper per half is exact.
    if (base == "psrld" || base == "pslld" || base == "psrad") {
        if (!dst_is_vec || x.op_count < 2) return false;
        const char* helper = (base == "psrld") ? "binoryx_psrld"
                             : (base == "pslld") ? "binoryx_pslld"
                                                 : "binoryx_psrad";
        int si = 0;
        Operand slo, shi, count;
        if (vex && x.op_count >= 3) {
            // vpsrld dst,src,count: count is an immediate or a register.
            if (!vec_read(opnd(1), slo, shi, cur_sp)) return false;
            if (opnd(2).type == X86_OP_IMM)
                count = Operand::make_imm(uint64_t(opnd(2).imm), 8);
            else if (!scalar_read(opnd(2), 8, count, cur_sp))
                return false;
        } else if (x.op_count >= 3) {
            count = Operand::make_imm(uint64_t(opnd(2).imm), 8);
            if (!vec_read(opnd(1), slo, shi, cur_sp)) return false;
        } else if (opnd(1).type == X86_OP_REG && xmm_index(opnd(1).reg, si)) {
            // Register form: the destination holds the value and the
            // count is the low 64 bits of the source register. Shifting
            // the count register instead (the old code) corrupts every
            // vectorised pattern built with psrld-by-register.
            Operand clo, chi;
            if (!vec_read(opnd(1), clo, chi, cur_sp)) return false;
            count = clo;
            slo = src1_lo();
            shi = src1_hi();
        } else {
            if (!vec_read(opnd(0), slo, shi, cur_sp)) return false;
            count = Operand::make_imm(1, 8);
        }
        const Location lo = intrinsic_value(helper, {slo, count});
        const Location hi = intrinsic_value(helper, {shi, count});
        vec_commit(di, lo, hi);
        return true;
    }

    // pshuflw / pshufhw: 16-bit lanes inside one half, the other half copied.
    if (base == "pshuflw" || base == "pshufhw") {
        if (!dst_is_vec || x.op_count < 2) return false;
        const uint64_t imm = (x.op_count >= 3) ? uint64_t(opnd(2).imm) : 0;
        Operand slo, shi;
        if (!vec_read(opnd(1), slo, shi, cur_sp)) return false;
        const Location lo_keep = slo.loc;
        const Location hi_keep = shi.loc;
        // pshuflw shuffles words 0..3 and leaves words 4..7 alone; pshufhw is
        // the mirror. Passing the untouched half through the helper would
        // shuffle lanes that must not move.
        if (base == "pshuflw") {
            const Location lo =
                intrinsic_value("binoryx_pshuflw", {slo, Operand::make_imm(imm, 8)});
            vec_commit(di, lo, hi_keep);
        } else {
            const Location hi =
                intrinsic_value("binoryx_pshufhw", {shi, Operand::make_imm(imm, 8)});
            vec_commit(di, lo_keep, hi);
        }
        return true;
    }

    // pshufd $imm, src, dst: 32-bit lanes move across the whole register, so each
    // result half needs both source halves. They are snapshotted first, because
    // writing the low half would otherwise be visible to the high-half call when
    // source and destination are the same register.
    if (base == "pshufd") {
        if (!dst_is_vec || x.op_count < 2) return false;
        const uint64_t imm = (x.op_count >= 3) ? uint64_t(opnd(2).imm) : 0;
        Operand slo, shi;
        if (!vec_read(opnd(1), slo, shi, cur_sp)) return false;
        const Location lo = intrinsic_value(
            "binoryx_pshufd_lo", {slo, shi, Operand::make_imm(imm, 8)});
        const Location hi = intrinsic_value(
            "binoryx_pshufd_hi", {slo, shi, Operand::make_imm(imm, 8)});
        vec_commit(di, lo, hi);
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
        auto imm8 = [](uint64_t v) { return Operand::make_imm(v, 8); };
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
            return vec_read(opnd(src_idx), blo, bhi, cur_sp);
        };

        // Half-register moves: movlps/movhps (and the pd spellings) load or
        // store one 64-bit half and merge the other; movlhps/movhlps move
        // a half between registers.
        if (base == "movlps" || base == "movhps" || base == "movlpd" ||
            base == "movhpd" || base == "movlhps" || base == "movhlps") {
            const bool high = base == "movhps" || base == "movhpd" ||
                              base == "movhlps";
            if (dst_is_vec) {
                if (base == "movlhps" || base == "movhlps") {
                    Operand slo, shi;
                    if (!vec_read(opnd(src_idx), slo, shi, cur_sp)) return false;
                    if (base == "movlhps")
                        return vec_write(di, src1_lo(), slo);
                    return vec_write(di, shi, src1_hi());
                }
                Operand v;
                if (!read_operand(opnd(src_idx), 8, v, cur_sp)) return false;
                return high ? vec_write(di, src1_lo(), v)
                            : vec_write(di, v, src1_hi());
            }
            int si = 0;
            if (x.op_count >= 2 && opnd(1).type == X86_OP_REG &&
                xmm_index(opnd(1).reg, si)) {
                Operand v = Operand::make_loc(vec_cell(si, high));
                return write_operand(opnd(0), v, 8, cur_sp);
            }
            return false;
        }
        if (base == "movntss" || base == "movntsd") {
            int si = 0;
            if (x.op_count >= 2 && opnd(1).type == X86_OP_REG &&
                xmm_index(opnd(1).reg, si))
                return write_operand(
                    opnd(0), Operand::make_loc(vec_cell(si, false)),
                    base == "movntsd" ? 8 : 4, cur_sp);
            return false;
        }
        // Duplicate-lane loads.
        if (base == "movddup" || base == "movsldup" || base == "movshdup") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand slo, shi;
            if (opnd(src_idx).type == X86_OP_MEM && base == "movddup") {
                Operand v;
                if (!read_operand(opnd(src_idx), 8, v, cur_sp)) return false;
                return vec_write(di, v, v);
            }
            if (!vec_read(opnd(src_idx), slo, shi, cur_sp)) return false;
            if (base == "movddup") return vec_write(di, slo, slo);
            auto dup = [&](const Operand& cell) {
                Operand l0 = lane(cell, base == "movsldup" ? 0 : 1, 32, false);
                return pack({l0, l0}, 32);
            };
            return vec_write(di, dup(slo), dup(shi));
        }

        // Interleave the low/high float or double lanes.
        if (base == "unpcklpd" || base == "unpckhpd" || base == "unpcklps" ||
            base == "unpckhps") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            if (base == "unpcklpd") return vec_write(di, alo, blo);
            if (base == "unpckhpd") return vec_write(di, ahi, bhi);
            const bool high = base == "unpckhps";
            Operand a = high ? ahi : alo;
            Operand b = high ? bhi : blo;
            return vec_write(
                di,
                pack({lane(a, 0, 32, false), lane(b, 0, 32, false)}, 32),
                pack({lane(a, 1, 32, false), lane(b, 1, 32, false)}, 32));
        }

        // Saturating packs: packsswb/packssdw (signed to signed),
        // packusdw (signed to unsigned). packuswb is handled above.
        if (base == "packsswb" || base == "packssdw" || base == "packusdw") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            const int in_bits = base == "packsswb" ? 16 : 32;
            const int out_bits = base == "packsswb" ? 8 : 16;
            const int64_t lo = base == "packusdw" ? 0 : -(1ll << (out_bits - 1));
            const int64_t hi = base == "packusdw"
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
                if (base != sp.mn) continue;
                if (!dst_is_vec || x.op_count < 2) return false;
                const bool unary = sp.kind == 15;
                Operand alo, ahi, blo, bhi;
                if (unary) {
                    if (!vec_read(opnd(src_idx), alo, ahi, cur_sp))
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
        if (base == "pmuldq") {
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
        if (base == "pmaddwd" || base == "pmaddubsw") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            const int lb = base == "pmaddwd" ? 16 : 8;
            auto cell_op = [&](const Operand& a, const Operand& b) {
                std::vector<Operand> lanes;
                for (int i = 0; i < 64 / (lb * 2); ++i) {
                    Operand p0 = C(Op::Mul,
                                   {lane(a, 2 * i, lb, base == "pmaddwd"),
                                    lane(b, 2 * i, lb, true)});
                    Operand p1 = C(Op::Mul,
                                   {lane(a, 2 * i + 1, lb, base == "pmaddwd"),
                                    lane(b, 2 * i + 1, lb, true)});
                    Operand sum = C(Op::Add, {p0, p1});
                    if (base == "pmaddubsw")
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
        if (base == "phaddw" || base == "phaddd" || base == "phsubw" ||
            base == "phsubd" || base == "psadbw") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            if (base == "psadbw") {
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
            const int lb = (base == "phaddw" || base == "phsubw") ? 16 : 32;
            const bool sub = base == "phsubw" || base == "phsubd";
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
        if (base == "psrlw" || base == "psllw" || base == "psraw" ||
            base == "psrlq" || base == "psllq" || base == "psrldq" ||
            base == "pslldq") {
            if (!dst_is_vec || x.op_count < 2) return false;
            if (base == "psrldq" || base == "pslldq") {
                Operand slo, shi;
                if (!vec_read(opnd(src_idx), slo, shi, cur_sp)) return false;
                const uint64_t n =
                    x.op_count >= 3 ? uint64_t(opnd(x.op_count - 1).imm) : 0;
                if (n >= 16) return vec_write(di, imm8(0), imm8(0));
                if (n == 0) return vec_write(di, slo, shi);
                const uint64_t sh = n * 8;
                if (base == "psrldq") {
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
            if (src1_is_vec) {
                if (!vec_read(opnd(1), slo, shi, cur_sp)) return false;
                if (opnd(2).type == X86_OP_IMM)
                    count = imm8(uint64_t(opnd(2).imm));
                else if (!scalar_read(opnd(2), 8, count, cur_sp))
                    return false;
            } else if (x.op_count >= 3) {
                if (!vec_read(opnd(1), slo, shi, cur_sp)) return false;
                count = imm8(uint64_t(opnd(2).imm));
            } else if (opnd(1).type == X86_OP_IMM) {
                slo = src1_lo();
                shi = src1_hi();
                count = imm8(uint64_t(opnd(1).imm));
            } else {
                slo = src1_lo();
                shi = src1_hi();
                if (!scalar_read(opnd(1), 8, count, cur_sp)) return false;
            }
            const int lb = (base == "psrlq" || base == "psllq") ? 64 : 16;
            const bool left = base == "psllw" || base == "psllq";
            const bool arith = base == "psraw";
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
        if (base == "pmovmskb" || base == "movmskps" || base == "movmskpd") {
            int si = 0;
            if (x.op_count < 2 || opnd(1).type != X86_OP_REG ||
                !xmm_index(opnd(1).reg, si))
                return false;
            Operand lo = Operand::make_loc(vec_cell(si, false));
            Operand hi = Operand::make_loc(vec_cell(si, true));
            const int lb = base == "pmovmskb" ? 8 : base == "movmskps" ? 32 : 64;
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
            return write_operand(opnd(0), acc, 4, cur_sp);
        }

        // Lane insert/extract.
        if (base == "pinsrw" || base == "pinsrb" || base == "pinsrd" ||
            base == "pinsrq" || base == "pextrw" || base == "pextrb" ||
            base == "pextrd" || base == "pextrq" || base == "extractps" ||
            base == "insertps") {
            const int lb = base == "pinsrw" || base == "pextrw"   ? 16
                           : base == "pinsrb" || base == "pextrb" ? 8
                           : base == "pinsrq" || base == "pextrq" ? 64
                                                                  : 32;
            const uint64_t imm =
                x.op_count >= 3 ? uint64_t(opnd(x.op_count - 1).imm) : 0;
            if (base == "insertps") {
                if (!dst_is_vec || x.op_count < 3) return false;
                Operand slo, shi;
                const int src_lane = int((imm >> 6) & 3);
                const int dst_lane = int((imm >> 4) & 3);
                Operand val;
                if (opnd(src_idx).type == X86_OP_MEM) {
                    // The memory form supplies one dword, not a register.
                    if (!read_operand(opnd(src_idx), 4, val, cur_sp))
                        return false;
                    val = Operand::make_loc(compute(Op::Cast, {val}, 8));
                } else {
                    if (!vec_read(opnd(src_idx), slo, shi, cur_sp))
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
                if (!read_operand(opnd(src_idx), uint8_t(lb / 8), v, cur_sp))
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
            if (x.op_count < 2 || opnd(1).type != X86_OP_REG ||
                !xmm_index(opnd(1).reg, si))
                return false;
            const int idx = int(imm & uint64_t(128 / lb - 1));
            Operand cell = Operand::make_loc(vec_cell(si, idx * lb >= 64));
            Operand v = lane(cell, idx & (64 / lb - 1), lb, false);
            // pextrb/pextrw to a register zero-extend to 32 bits; only
            // the memory form stores the narrow lane.
            const uint8_t dw = opnd(0).type == X86_OP_REG && lb < 32
                                   ? uint8_t(4)
                                   : uint8_t(lb / 8);
            return write_operand(opnd(0), v, dw, cur_sp);
        }

        // Packed float/int conversions, composed from the scalar helpers.
        if (base == "cvttpd2dq" || base == "cvtpd2dq" || base == "cvtdq2pd" ||
            base == "cvtps2dq" || base == "cvttps2dq" || base == "cvtdq2ps" ||
            base == "cvtpd2ps" || base == "cvtps2pd") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand slo, shi;
            if (!vec_read(opnd(src_idx), slo, shi, cur_sp)) return false;
            auto helper = [&](const char* name, const Operand& a) {
                return Operand::make_loc(intrinsic_value(name, {a}));
            };
            if (base == "cvttpd2dq" || base == "cvtpd2dq") {
                const char* h = base == "cvttpd2dq" ? "binoryx_cvttsd2si"
                                                     : "binoryx_cvtsd2si";
                return vec_write(di,
                                 pack({helper(h, slo), helper(h, shi)}, 32),
                                 imm8(0));
            }
            if (base == "cvtdq2pd") {
                return vec_write(
                    di, helper("binoryx_cvtsi2sd", lane(slo, 0, 32, true)),
                    helper("binoryx_cvtsi2sd", lane(slo, 1, 32, true)));
            }
            if (base == "cvtps2dq" || base == "cvttps2dq") {
                const char* h = base == "cvttps2dq" ? "binoryx_cvttss2si"
                                                    : "binoryx_cvtss2si";
                std::vector<Operand> lanes;
                for (int i = 0; i < 4; ++i)
                    lanes.push_back(helper(
                        h, lane(i < 2 ? slo : shi, i & 1, 32, false)));
                return vec_write(di, pack({lanes[0], lanes[1]}, 32),
                                 pack({lanes[2], lanes[3]}, 32));
            }
            if (base == "cvtdq2ps") {
                std::vector<Operand> lanes;
                for (int i = 0; i < 4; ++i) {
                    Operand v = lane(i < 2 ? slo : shi, i & 1, 32, true);
                    lanes.push_back(Operand::make_loc(
                        intrinsic_value("binoryx_cvtsi2ss", {imm8(0), v})));
                }
                return vec_write(di, pack({lanes[0], lanes[1]}, 32),
                                 pack({lanes[2], lanes[3]}, 32));
            }
            if (base == "cvtpd2ps") {
                Operand f0 = Operand::make_loc(
                    intrinsic_value("binoryx_cvtsd2ss", {imm8(0), slo}));
                Operand f1 = Operand::make_loc(
                    intrinsic_value("binoryx_cvtsd2ss", {imm8(0), shi}));
                return vec_write(di, pack({f0, f1}, 32), imm8(0));
            }
            // cvtps2pd
            return vec_write(
                di, helper("binoryx_cvtss2sd", lane(slo, 0, 32, false)),
                helper("binoryx_cvtss2sd", lane(slo, 1, 32, false)));
        }

        // Blends: immediate lane select, and the sign-mask forms.
        if (base == "pblendw" || base == "blendps" || base == "blendpd" ||
            base == "pblendvb" || base == "blendvps" || base == "blendvpd") {
            if (!dst_is_vec || x.op_count < 2) return false;
            Operand alo, ahi, blo, bhi;
            if (!read_ab(alo, ahi, blo, bhi)) return false;
            const int lb = base == "pblendw" || base == "pblendvb"   ? 8
                           : base == "blendpd" || base == "blendvpd" ? 64
                                                                     : 32;
            const int sel_bits = base == "pblendw" ? 16 : lb;
            Operand mlo, mhi;
            uint64_t imm = 0;
            const bool mask_form = base == "pblendvb" || base == "blendvps" ||
                                   base == "blendvpd";
            if (mask_form) {
                if (x.op_count >= 4) {
                    if (!vec_read(opnd(3), mlo, mhi, cur_sp)) return false;
                } else {
                    mlo = Operand::make_loc(vec_cell(0, false));
                    mhi = Operand::make_loc(vec_cell(0, true));
                }
            } else {
                imm = x.op_count >= 3 ? uint64_t(opnd(x.op_count - 1).imm) : 0;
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
        if (base == "ptest") {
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
            flags_.is_test = false;
            flags_.is_fcmp = false;
            flags_.a = zr;
            flags_.b = imm8(0);
            flags_.result = zr;
            flags_.has_result = true;
            flags_.width = 4;
            flags_.kind = FlagState::Kind::Other;
            flags_.result_snap = zr;
            flags_.has_result_snap = true;
            flags_.carry = Operand::make_loc(compute(Op::Cast, {cf}, 4));
            flags_.has_carry = true;
            flags_.has_ovf = false;
            return true;
        }

        // pshufb: byte shuffle under a mask; a set high bit zeroes the byte.
        if (base == "pshufb") {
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
        if (base.rfind("pmovsx", 0) == 0 || base.rfind("pmovzx", 0) == 0) {
            if (!dst_is_vec || x.op_count < 2) return false;
            const bool sign = base[4] == 's';
            const std::string shape = base.substr(6);
            int in_bits = 0, out_bits = 0;
            if (shape == "bw") { in_bits = 8; out_bits = 16; }
            else if (shape == "bd") { in_bits = 8; out_bits = 32; }
            else if (shape == "bq") { in_bits = 8; out_bits = 64; }
            else if (shape == "wd") { in_bits = 16; out_bits = 32; }
            else if (shape == "wq") { in_bits = 16; out_bits = 64; }
            else if (shape == "dq") { in_bits = 32; out_bits = 64; }
            else return false;
            Operand slo, shi;
            if (opnd(src_idx).type == X86_OP_MEM) {
                // The memory form reads only the low lanes it widens.
                const uint8_t bytes =
                    uint8_t((128 / out_bits) * in_bits / 8);
                Operand v;
                if (!read_operand(opnd(src_idx), bytes, v, cur_sp))
                    return false;
                slo = Operand::make_loc(compute(Op::Cast, {v}, 8));
                shi = imm8(0);
            } else if (!vec_read(opnd(src_idx), slo, shi, cur_sp)) {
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

    // -----------------------------------------------------------------------
    // Scalar (lane 0) floating point
    // -----------------------------------------------------------------------
    // The instructions a function that does arithmetic on `float` and `double`
    // is built from. Every one of them writes lane 0 of its destination and
    // leaves the rest of the register alone, which is exactly what the helpers
    // model: the low cell holds the value (a float in its low 32 bits, a double
    // in all 64) and the high cell is never touched here. Naming the helper
    // after the mnemonic keeps the mapping from instruction to C one step long.

    // MOVSS / MOVSD. Legacy register form merges lane 0 into the
    // destination; the memory load form zeroes everything above lane 0.
    // VEX three-operand form merges lane 0 of src2 into src1 (bits 127:64
    // from src1); VEX load form (vmovsd dst,mem) zeroes the top like legacy.
    if (base == "movss" || base == "movsd") {
        if (x.op_count < 2) return false;
        const bool is_d = (base == "movsd");
        const uint8_t sw = is_d ? 8 : 4;
        int si = 0;
        const bool src_is_vec =
            opnd(src_idx).type == X86_OP_REG && xmm_index(opnd(src_idx).reg, si);
        if (dst_is_vec) {
            if (src1_is_vec) {
                Operand v;
                if (!scalar_read(opnd(2), sw, v, cur_sp)) return false;
                if (is_d) return vec_write(di, v, src1_hi());
                Operand lo = Operand::make_loc(
                    intrinsic_value("binoryx_movss", {merge_lo(), v}));
                return vec_write(di, lo, src1_hi());
            }
            if (src_is_vec) {
                if (is_d) {
                    assign(vec_cell(di, false), Operand::make_loc(vec_cell(si, false)));
                    return true;
                }
                scalar_intrinsic("binoryx_movss",
                                 {vec_dst_operand(di), Operand::make_loc(vec_cell(si, false))},
                                 di);
                return true;
            }
            Operand v;
            if (!scalar_read(opnd(1), sw, v, cur_sp)) return false;
            assign(vec_cell(di, false), Operand::make_loc(compute(Op::Cast, {v}, 8)));
            assign(vec_cell(di, true), Operand::make_imm(0, 8));
            return true;
        }
        if (opnd(0).type == X86_OP_MEM && src_is_vec) {
            // A store writes the element, not the register: four bytes for a
            // float, eight for a double.
            return write_operand(opnd(0), Operand::make_loc(vec_cell(si, false)), sw, cur_sp);
        }
        return false;
    }

    // FMA family: vfmadd132/213/231, vfmsub, vfnmadd, vfnmsub, ss and sd.
    // The digits name the operand roles: 132 is dst = dst*src3 +/- src2,
    // 213 is dst = src2*dst +/- src3, 231 is dst = src2*src3 +/- dst.
    // Bits above lane 0 keep the destination's old value. Negation is a
    // sign-bit flip on the multiplicand/addend before the exact core, which
    // is exact for every value including zeros (NaN payload sign is the
    // only unspecified bit, as on the hardware).
    {
        struct FmaForm { const char* stem; bool neg_prod; bool sub; };
        static const FmaForm kFma[] = {{"fmadd", false, false},
                                       {"fmsub", false, true},
                                       {"fnmadd", true, false},
                                       {"fnmsub", true, true}};
        for (const auto& f : kFma) {
            const std::string stem = f.stem;
            if (base.compare(0, stem.size(), stem) != 0) continue;
            const std::string rest = base.substr(stem.size());
            if (rest.size() != 5) continue;
            const std::string form = rest.substr(0, 3);
            const std::string prec = rest.substr(3, 2);
            if (prec != "ss" && prec != "sd") continue;
            if (!dst_is_vec || x.op_count < 3 || !src1_is_vec) return false;
            const bool is_d = (prec == "sd");
            Operand dst_v = vec_src_operand(di);
            Operand src2_v = Operand::make_loc(vec_cell(s1i, false));
            Operand src3_v;
            if (!scalar_read(opnd(2), is_d ? 8 : 4, src3_v, cur_sp)) return false;
            Operand a, b, c;
            if (form == "132") { a = dst_v; b = src3_v; c = src2_v; }
            else if (form == "213") { a = src2_v; b = dst_v; c = src3_v; }
            else if (form == "231") { a = src2_v; b = src3_v; c = dst_v; }
            else return false;
            const uint64_t sign_bit = is_d ? (1ull << 63) : (1ull << 31);
            if (f.neg_prod)
                a = Operand::make_loc(compute(
                    Op::Xor, {a, Operand::make_imm(sign_bit, 8)}, 8));
            if (f.sub)
                c = Operand::make_loc(compute(
                    Op::Xor, {c, Operand::make_imm(sign_bit, 8)}, 8));
            Operand r = is_d ? fma_double(a, b, c)
                             : fma_float(vec_dst_operand(di), a, b, c);
            assign(vec_cell(di, false), r);
            return true;
        }
    }

    // ADDSS/SUBSS/MULSS/DIVSS/MINSS/MAXSS and their double precision forms.
    // A call resolves its arguments before defining its result, so
    // `addss %xmm0,%xmm0` is exact without a temporary.
    {
        static const char* kFpArith[] = {"addss", "subss", "mulss", "divss", "minss",
                                        "maxss", "addsd", "subsd", "mulsd", "divsd",
                                        "minsd", "maxsd"};
        for (const char* name : kFpArith) {
            if (base != name) continue;
            if (!dst_is_vec || x.op_count < 2) return false;
            const bool is_d = (base.back() == 'd');
            Operand src;
            if (!scalar_read(opnd(src_idx), is_d ? 8 : 4, src, cur_sp)) return false;
            const std::string helper = std::string("binoryx_") + base;
            Operand r = Operand::make_loc(
                intrinsic_value(helper.c_str(), {src1_lo(), src}));
            return commit_scalar(r);
        }
    }

    if (base == "sqrtss" || base == "sqrtsd") {
        if (!dst_is_vec || x.op_count < 2) return false;
        const bool is_d = (base == "sqrtsd");
        Operand src;
        if (!scalar_read(opnd(src_idx), is_d ? 8 : 4, src, cur_sp)) return false;
        Operand r;
        if (is_d) {
            r = Operand::make_loc(intrinsic_value("binoryx_sqrtsd", {src}));
        } else {
            r = Operand::make_loc(
                intrinsic_value("binoryx_sqrtss", {merge_lo(), src}));
        }
        return commit_scalar(r);
    }

    // ROUNDSS/ROUNDSD: legacy dst,src,imm; VEX dst,src1,src2,imm. The low
    // two imm bits select the mode (bit 2 means "use MXCSR", whose default
    // is nearest-even; the reconstruction has no MXCSR state to read).
    if (base == "roundss" || base == "roundsd") {
        if (!dst_is_vec || x.op_count < 3) return false;
        const bool is_d = (base == "roundsd");
        const int imm_idx = src1_is_vec ? 3 : 2;
        if (x.op_count <= imm_idx || opnd(imm_idx).type != X86_OP_IMM) return false;
        const unsigned imm = unsigned(opnd(imm_idx).imm);
        const int mode = (imm & 4) ? 0 : int(imm & 3);
        Operand src;
        if (!scalar_read(opnd(src_idx), is_d ? 8 : 4, src, cur_sp)) return false;
        Operand r = round_scalar(merge_lo(), src, is_d, mode);
        return commit_scalar(r);
    }

    // CMPSS/CMPSD with a mnemonic alias: the compare writes an all-ones mask
    // in lane 0, which the compiler then reads back as an integer
    // (`cmpeqss; movd; and $1`).
    if (dst_is_vec && x.op_count >= 2 && base.size() > 5 &&
        base.compare(0, 3, "cmp") == 0 &&
        (base.compare(base.size() - 2, 2, "ss") == 0 ||
         base.compare(base.size() - 2, 2, "sd") == 0)) {
        const bool is_d = base.compare(base.size() - 2, 2, "sd") == 0;
        const std::string pred = base.substr(3, base.size() - 5);
        static const char* kPreds[] = {"eq",  "lt",  "le", "unord", "neq", "nlt",
                                       "nle", "ord", "nge", "ngt",  "ge",  "gt"};
        bool known = false;
        for (const char* k : kPreds)
            if (pred == k) known = true;
        if (known) {
            Operand src;
            if (!scalar_read(opnd(src_idx), is_d ? 8 : 4, src, cur_sp)) return false;
            const std::string helper = std::string("binoryx_cmp") + pred + (is_d ? "sd" : "ss");
            Operand r = Operand::make_loc(
                intrinsic_value(helper.c_str(), {src1_lo(), src}));
            return commit_scalar(r);
        }
    }

    // CMPSS/CMPSD with an explicit predicate byte: legacy dst,src,imm and
    // VEX dst,src1,src2,imm. Only the predicates that have a C spelling
    // are modelled; the rest fall through and are reported.
    if ((base == "cmpss" || base == "cmpsd") && dst_is_vec && x.op_count >= 3) {
        const int imm_idx = src1_is_vec ? 3 : 2;
        if (x.op_count > imm_idx && opnd(imm_idx).type == X86_OP_IMM) {
            static const char* kImmPred[] = {"eq",  "lt",  "le",  "unord", "neq", "nlt",
                                             "nle", "ord", "nge", "nge",   "ngt", nullptr,
                                             nullptr, "ge", "gt", nullptr};
            const unsigned imm = unsigned(opnd(imm_idx).imm) & 0x0fu;
            const char* pred = kImmPred[imm];
            if (pred) {
                const bool is_d = (base == "cmpsd");
                Operand src;
                if (!scalar_read(opnd(src_idx), is_d ? 8 : 4, src, cur_sp)) return false;
                const std::string helper =
                    std::string("binoryx_cmp") + pred + (is_d ? "sd" : "ss");
                Operand r = Operand::make_loc(
                    intrinsic_value(helper.c_str(), {src1_lo(), src}));
                return commit_scalar(r);
            }
        }
    }

    // UCOMISS/UCOMISD (and the signalling COMISS/COMISD): flags from an ordered
    // compare of lane 0. `condition()` turns the flag test that follows into the
    // predicate it stands for.
    if (base == "ucomiss" || base == "comiss" || base == "ucomisd" ||
        base == "comisd") {
        if (x.op_count < 2) return false;
        const bool is_d = (base.back() == 'd');
        Operand a, b;
        if (!scalar_read(opnd(0), is_d ? 8 : 4, a, cur_sp)) return false;
        if (!scalar_read(opnd(1), is_d ? 8 : 4, b, cur_sp)) return false;
        flags_.valid = true;
        flags_.is_test = false;
        flags_.has_result = false;
        flags_.is_fcmp = true;
        flags_.fcmp_double = is_d;
        flags_.fa = a;
        flags_.fb = b;
        flags_.width = is_d ? 8 : 4;
        flags_.kind = FlagState::Kind::Unknown;
        flags_.has_result_snap = false;
        flags_.has_ovf = false;
        flags_.has_carry = false;
        return true;
    }

    // Integer to float/double. The source is sign extended to 64 bits here, so
    // one helper covers both the 32-bit and the 64-bit form of the instruction.
    if (base == "cvtsi2ss" || base == "cvtsi2sd") {
        if (!dst_is_vec || x.op_count < 2) return false;
        const bool is_d = (base == "cvtsi2sd");
        const uint8_t sw = opnd(src_idx).size ? opnd(src_idx).size : 4;
        Operand v;
        if (!read_operand(opnd(src_idx), sw, v, cur_sp)) return false;
        if (sw < 8) v = Operand::make_loc(compute(Op::Cast, {v}, 8, true));
        Operand r;
        if (is_d) {
            r = Operand::make_loc(intrinsic_value("binoryx_cvtsi2sd", {v}));
        } else {
            r = Operand::make_loc(intrinsic_value("binoryx_cvtsi2ss", {merge_lo(), v}));
        }
        return commit_scalar(r);
    }

    // Float/double to integer. CVTT* truncates (what a C cast does); CVT*
    // rounds according to MXCSR, whose default is round-to-nearest-even.
    if (base == "cvttss2si" || base == "cvttsd2si" || base == "cvtss2si" ||
        base == "cvtsd2si") {
        if (dst_is_vec || x.op_count < 2) return false;
        const bool is_d = base.find("sd2si") != std::string::npos;
        const bool trunc = base.compare(0, 4, "cvtt") == 0;
        Operand src;
        if (!scalar_read(opnd(1), is_d ? 8 : 4, src, cur_sp)) return false;
        const char* helper = is_d ? (trunc ? "binoryx_cvttsd2si" : "binoryx_cvtsd2si")
                                  : (trunc ? "binoryx_cvttss2si" : "binoryx_cvtss2si");
        const uint8_t dw = opnd(0).size ? opnd(0).size : 4;
        const Location r = intrinsic_value(helper, {src});
        return write_operand(opnd(0), Operand::make_loc(r), dw, cur_sp);
    }

    // Precision change between float and double.
    if (base == "cvtss2sd" || base == "cvtsd2ss") {
        if (!dst_is_vec || x.op_count < 2) return false;
        const bool to_d = (base == "cvtss2sd");
        Operand src;
        if (!scalar_read(opnd(src_idx), to_d ? 4 : 8, src, cur_sp)) return false;
        Operand r;
        if (to_d) {
            r = Operand::make_loc(intrinsic_value("binoryx_cvtss2sd", {src}));
        } else {
            r = Operand::make_loc(intrinsic_value("binoryx_cvtsd2ss", {merge_lo(), src}));
        }
        return commit_scalar(r);
    }

    return false;
}

// ---------------------------------------------------------------------------
// Fused multiply-add, exactly rounded, in IR data flow
// ---------------------------------------------------------------------------
// VFMADD213SD and family compute fl(a*b + c) with one rounding. Writing
// a*b+c with the existing binoryx_mulsd/binoryx_addsd helpers rounds twice and is
// wrong in the last bit on inputs a differential harness will find, and
// there is no binoryx_fma helper to call (the helper table lives in codegen).
// So the double form is computed with integer arithmetic on the bit
// patterns, the way a soft-float library does it:
//
//   * the 53x53 product is exact in 106 bits (binoryx_mulhi_u for the top),
//   * product and addend are aligned into a 128-bit magnitude window
//     anchored 120 bits below the larger operand's top bit, with a sticky
//     bit for anything shifted out of the window,
//   * magnitudes are added or subtracted, normalised, and rounded once
//     (round-to-nearest-even, subnormal results included).
//
// The window is wide enough that the sticky bit is exact where it matters:
// if cancellation brings the result top more than 66 bits below the window
// top, both operands were represented exactly in the window (the product
// always is when it dominates; the addend is when the exponents are close,
// which deep cancellation requires), so no sticky information was lost.
// The algorithm was validated against exact rational arithmetic on 60k
// random triples plus 16.7k cancellation-targeted triples before being
// transcribed here (0 mismatches).
//
// The float form widens to double instead: a float product is exact in
// double (24x24 significand bits), and with 53 >= 2*24+2 intermediate bits
// the double rounding of the sum followed by narrowing to float is the
// single rounding the instruction specifies (Figueroa's theorem; the same
// argument the AArch64 lifter uses for FMADD single precision).
namespace {

// Small IR builders shared by the FMA/round emitters below. Everything is
// 64-bit; shift counts are clamped by the callers so no generated shift
// ever reaches the operand width.
struct Ir {
    X86Lifter& l;
    Operand imm(uint64_t v) const { return Operand::make_imm(v, 8); }
    Operand bin(Op op, const Operand& a, const Operand& b) {
        return Operand::make_loc(l.compute_pub(op, {a, b}, 8));
    }
    Operand add(const Operand& a, const Operand& b) { return bin(Op::Add, a, b); }
    Operand sub(const Operand& a, const Operand& b) { return bin(Op::Sub, a, b); }
    Operand mul(const Operand& a, const Operand& b) { return bin(Op::Mul, a, b); }
    Operand and_(const Operand& a, const Operand& b) { return bin(Op::And, a, b); }
    Operand or_(const Operand& a, const Operand& b) { return bin(Op::Or, a, b); }
    Operand xor_(const Operand& a, const Operand& b) { return bin(Op::Xor, a, b); }
    Operand shl(const Operand& a, const Operand& b) { return bin(Op::Shl, a, b); }
    Operand shr(const Operand& a, const Operand& b) { return bin(Op::Shr, a, b); }
    Operand eq(const Operand& a, const Operand& b) { return bin(Op::Eq, a, b); }
    Operand ne(const Operand& a, const Operand& b) { return bin(Op::Ne, a, b); }
    Operand ult(const Operand& a, const Operand& b) { return bin(Op::ULt, a, b); }
    Operand ugt(const Operand& a, const Operand& b) { return bin(Op::UGt, a, b); }
    Operand uge(const Operand& a, const Operand& b) { return bin(Op::UGe, a, b); }
    Operand sel(const Operand& c, const Operand& a, const Operand& b) {
        return Operand::make_loc(l.compute_pub(Op::Select, {c, a, b}, 8));
    }
    Operand mask(const Operand& a, uint64_t m) { return l.and_with_imm_pub(a, m); }
    Operand clz(const Operand& a) {
        return Operand::make_loc(l.intrinsic_value_pub("binoryx_clz", {a, imm(8)}));
    }
    Operand helper(const char* name, std::vector<Operand> args) {
        return Operand::make_loc(l.intrinsic_value_pub(name, std::move(args)));
    }
    // min(a, cap) for shift counts.
    Operand clamp(const Operand& a, uint64_t cap) {
        return sel(ult(a, imm(cap + 1)), a, imm(cap));
    }
};

}  // namespace

Location X86Lifter::compute_pub(Op op, std::vector<Operand> srcs, uint8_t width) {
    return compute(op, std::move(srcs), width);
}
Operand X86Lifter::and_with_imm_pub(const Operand& a, uint64_t imm) {
    return and_with_imm(a, imm, 8);
}
Location X86Lifter::intrinsic_value_pub(const char* name, std::vector<Operand> args) {
    return intrinsic_value(name, std::move(args));
}

Operand X86Lifter::fma_double(const Operand& A, const Operand& B, const Operand& C) {
    Ir ir{*this};
    auto imm = [&](uint64_t v) { return ir.imm(v); };
    const uint64_t kMask52 = (1ull << 52) - 1;
    // Fields.
    Operand sa = ir.shr(A, imm(63)), sb = ir.shr(B, imm(63)), sc = ir.shr(C, imm(63));
    Operand ea = ir.mask(ir.shr(A, imm(52)), 0x7ff);
    Operand eb = ir.mask(ir.shr(B, imm(52)), 0x7ff);
    Operand ec = ir.mask(ir.shr(C, imm(52)), 0x7ff);
    Operand fa = ir.mask(A, kMask52), fb = ir.mask(B, kMask52), fc = ir.mask(C, kMask52);
    Operand ma = ir.or_(fa, ir.sel(ir.ne(ea, imm(0)), imm(1ull << 52), imm(0)));
    Operand mb = ir.or_(fb, ir.sel(ir.ne(eb, imm(0)), imm(1ull << 52), imm(0)));
    Operand mc = ir.or_(fc, ir.sel(ir.ne(ec, imm(0)), imm(1ull << 52), imm(0)));
    Operand ea_e = ir.sel(ir.ne(ea, imm(0)), ea, imm(1));
    Operand eb_e = ir.sel(ir.ne(eb, imm(0)), eb, imm(1));
    Operand ec_e = ir.sel(ir.ne(ec, imm(0)), ec, imm(1));
    Operand sp = ir.xor_(sa, sb);
    // Exact product, normalised so its top bit is bit 127. Exponents are
    // carried biased by +4096 so every intermediate stays unsigned.
    Operand plo = ir.mul(ma, mb);
    Operand phi = ir.helper("binoryx_mulhi_u", {ma, mb});
    Operand blP = ir.sel(ir.ne(phi, imm(0)), ir.sub(imm(128), ir.clz(phi)),
                         ir.sub(imm(64), ir.clz(plo)));
    Operand lzP = ir.clamp(ir.sub(imm(128), blP), 127);
    // shl128(phi, plo, lzP)
    Operand p_word = ir.shr(lzP, imm(6)), p_bit = ir.mask(lzP, 63);
    Operand p_cross = ir.sel(ir.ne(p_bit, imm(0)),
                             ir.shr(plo, ir.sub(imm(64), p_bit)), imm(0));
    Operand phi_n = ir.sel(ir.eq(p_word, imm(0)),
                           ir.or_(ir.shl(phi, p_bit), p_cross), ir.shl(plo, p_bit));
    Operand plo_n = ir.sel(ir.eq(p_word, imm(0)), ir.shl(plo, p_bit), imm(0));
    // Ep (product LSB exponent) biased: ea_e + eb_e - 2150 + 4096 - lzP.
    Operand ep_o = ir.sub(ir.add(ir.add(ea_e, eb_e), imm(1946)), lzP);
    Operand tp_o = ir.add(ep_o, imm(127));
    // Addend normalised so its top bit is bit 63.
    Operand blC = ir.sub(imm(64), ir.clz(mc));
    Operand lzC = ir.clamp(ir.sub(imm(64), blC), 63);
    Operand mc_n = ir.shl(mc, lzC);
    // Ec biased: ec_e - 1075 + 4096 - (64 - blC).
    Operand ec_o = ir.sub(ir.add(ec_e, imm(3021)), ir.sub(imm(64), blC));
    Operand tc_o = ir.add(ec_o, imm(63));
    Operand d_pt = ir.sel(ir.ugt(tp_o, tc_o), ir.sub(tp_o, tc_o), imm(0));
    Operand d_ct = ir.sel(ir.ugt(tc_o, tp_o), ir.sub(tc_o, tp_o), imm(0));
    Operand ew_o = ir.sub(ir.sel(ir.ugt(tp_o, tc_o), tp_o, tc_o), imm(120));
    // Product into the window: right shift by 7 + d_ct.
    Operand r_p = ir.add(imm(7), d_ct);
    Operand rp_c = ir.clamp(r_p, 192);
    Operand rp_word = ir.shr(rp_c, imm(6)), rp_bit = ir.mask(rp_c, 63);
    Operand wp1 = ir.sel(ir.eq(rp_word, imm(0)), ir.shr(phi_n, rp_bit), imm(0));
    Operand wp0_cross = ir.sel(ir.ne(rp_bit, imm(0)),
                               ir.shl(phi_n, ir.sub(imm(64), rp_bit)), imm(0));
    Operand wp0 = ir.sel(ir.eq(rp_word, imm(0)),
                         ir.or_(ir.shr(plo_n, rp_bit), wp0_cross),
                         ir.sel(ir.eq(rp_word, imm(1)), ir.shr(phi_n, rp_bit), imm(0)));
    // Sticky: bits shifted out of the product.
    Operand st_p_lo = ir.ne(ir.and_(plo_n, ir.sub(ir.shl(imm(1), ir.clamp(rp_c, 63)),
                                                  imm(1))),
                            imm(0));
    Operand st_p_mid = ir.or_(ir.ne(plo_n, imm(0)),
                              ir.ne(ir.and_(phi_n,
                                            ir.sub(ir.shl(imm(1),
                                                          ir.clamp(ir.sub(rp_c, imm(64)), 63)),
                                                   imm(1))),
                                    imm(0)));
    Operand sticky_p = ir.sel(ir.ult(rp_c, imm(64)), st_p_lo,
                              ir.sel(ir.ult(rp_c, imm(128)), st_p_mid,
                                     ir.ne(ir.or_(phi_n, plo_n), imm(0))));
    // Addend into the window: left by 57 - d_pt, or right when d_pt > 57.
    Operand c_left = ir.uge(imm(57), d_pt);
    Operand s_c = ir.clamp(ir.sub(imm(57), d_pt), 57);
    Operand wc1_l = ir.sel(ir.ne(s_c, imm(0)), ir.shr(mc_n, ir.sub(imm(64), s_c)), imm(0));
    Operand wc0_l = ir.shl(mc_n, s_c);
    Operand r_c = ir.sub(d_pt, imm(57));
    Operand wc0_r = ir.sel(ir.ult(r_c, imm(64)), ir.shr(mc_n, ir.clamp(r_c, 63)), imm(0));
    Operand wc1 = ir.sel(c_left, wc1_l, imm(0));
    Operand wc0 = ir.sel(c_left, wc0_l, wc0_r);
    Operand sticky_c = ir.sel(
        c_left, imm(0),
        ir.sel(ir.ult(r_c, imm(64)),
               ir.ne(ir.and_(mc_n, ir.sub(ir.shl(imm(1), ir.clamp(r_c, 63)), imm(1))),
                     imm(0)),
               ir.ne(mc_n, imm(0))));
    // Magnitude add/subtract.
    Operand same_sign = ir.eq(sp, sc);
    Operand p_gt = ir.or_(ir.ugt(wp1, wc1),
                          ir.and_(ir.eq(wp1, wc1), ir.ugt(wp0, wc0)));
    Operand p_eq = ir.and_(ir.eq(wp1, wc1), ir.eq(wp0, wc0));
    Operand p_ge = ir.or_(p_gt, ir.and_(p_eq, ir.uge(sticky_p, sticky_c)));
    // Sum (same sign).
    Operand sum0 = ir.add(wp0, wc0);
    Operand carry = ir.ult(sum0, wp0);
    Operand sum1 = ir.add(ir.add(wp1, wc1), carry);
    // Difference (opposite signs): larger - smaller.
    Operand wl1 = ir.sel(p_ge, wp1, wc1), wl0 = ir.sel(p_ge, wp0, wc0);
    Operand ws1 = ir.sel(p_ge, wc1, wp1), ws0 = ir.sel(p_ge, wc0, wp0);
    Operand sl = ir.sel(p_ge, sticky_p, sticky_c);
    Operand ss = ir.sel(p_ge, sticky_c, sticky_p);
    Operand dif0 = ir.sub(wl0, ws0);
    Operand borrow = ir.ult(wl0, ws0);
    Operand dif1 = ir.sub(ir.sub(wl1, ws1), borrow);
    // A sticky smaller operand means the exact magnitude is a fraction of
    // a window ulp below the difference: borrow one ulp and keep sticky.
    Operand dec = ir.and_(ss, ir.eq(sl, imm(0)));
    Operand dif0b = ir.sub(dif0, dec);
    Operand dif1b = ir.sub(dif1, ir.and_(dec, ir.eq(dif0, imm(0))));
    Operand w1 = ir.sel(same_sign, sum1, dif1b);
    Operand w0 = ir.sel(same_sign, sum0, dif0b);
    Operand sticky = ir.sel(same_sign, ir.or_(sticky_p, sticky_c), ir.or_(sl, ss));
    Operand sign = ir.sel(same_sign, sp, ir.sel(p_ge, sp, sc));
    // Normalise and round once.
    Operand blW = ir.sel(ir.ne(w1, imm(0)), ir.sub(imm(128), ir.clz(w1)),
                         ir.sub(imm(64), ir.clz(w0)));
    Operand lzW = ir.clamp(ir.sub(imm(128), blW), 127);
    Operand w_word = ir.shr(lzW, imm(6)), w_bit = ir.mask(lzW, 63);
    Operand w_cross = ir.sel(ir.ne(w_bit, imm(0)),
                             ir.shr(w0, ir.sub(imm(64), w_bit)), imm(0));
    Operand wn1 = ir.sel(ir.eq(w_word, imm(0)), ir.or_(ir.shl(w1, w_bit), w_cross),
                         ir.shl(w0, w_bit));
    Operand tr_o = ir.sub(ir.add(ew_o, blW), imm(1));
    Operand k = ir.sel(ir.ult(tr_o, imm(3074)), ir.sub(imm(3074), tr_o), imm(0));
    Operand k_c = ir.clamp(k, 53);
    Operand sig = ir.sel(ir.ult(k, imm(53)), ir.shr(wn1, ir.add(imm(11), k_c)), imm(0));
    Operand guard = ir.mask(ir.shr(wn1, ir.add(imm(10), k_c)), 1);
    Operand sticky_low = ir.or_(
        ir.ne(ir.sel(ir.eq(w_word, imm(0)), ir.shl(w0, w_bit), imm(0)), imm(0)),
        ir.ne(ir.and_(wn1, ir.sub(ir.shl(imm(1), ir.add(imm(10), k_c)), imm(1))), imm(0)));
    sticky = ir.or_(sticky, sticky_low);
    Operand l_o = ir.sel(ir.ugt(ir.sub(tr_o, imm(52)), imm(3022)),
                         ir.sub(tr_o, imm(52)), imm(3022));
    Operand inc = ir.and_(guard, ir.or_(sticky, ir.mask(sig, 1)));
    sig = ir.add(sig, inc);
    Operand carry53 = ir.shr(sig, imm(53));
    sig = ir.sel(ir.ne(carry53, imm(0)), ir.shr(sig, imm(1)), sig);
    l_o = ir.add(l_o, carry53);
    Operand ef = ir.sel(ir.uge(sig, imm(1ull << 52)), ir.sub(l_o, imm(3021)), imm(0));
    Operand result = ir.or_(ir.shl(sign, imm(63)),
                            ir.or_(ir.shl(ef, imm(52)), ir.mask(sig, kMask52)));
    result = ir.sel(ir.uge(ef, imm(2047)),
                    ir.or_(ir.shl(sign, imm(63)), imm(0x7ffull << 52)), result);
    // Exact zero and underflow-to-zero.
    Operand w_zero = ir.and_(ir.eq(w1, imm(0)), ir.eq(w0, imm(0)));
    Operand zero_sign = ir.sel(same_sign, sp, imm(0));
    result = ir.sel(ir.and_(w_zero, ir.eq(sticky, imm(0))),
                    ir.shl(zero_sign, imm(63)), result);
    result = ir.sel(ir.or_(ir.and_(w_zero, ir.ne(sticky, imm(0))), ir.uge(k, imm(54))),
                    ir.shl(sign, imm(63)), result);
    // Zero product: the addend, or a signed zero.
    Operand prod_zero = ir.or_(ir.eq(ma, imm(0)), ir.eq(mb, imm(0)));
    result = ir.sel(prod_zero,
                    ir.sel(ir.ne(mc, imm(0)), C, ir.shl(ir.and_(sp, sc), imm(63))),
                    result);
    // Inf/NaN inputs: the naive product+sum propagates them correctly,
    // except a finite product overflowing against an infinite addend of
    // the opposite sign, where the exact answer is the addend itself.
    Operand special = ir.or_(ir.eq(ea, imm(0x7ff)),
                             ir.or_(ir.eq(eb, imm(0x7ff)), ir.eq(ec, imm(0x7ff))));
    Operand naive = ir.helper("binoryx_addsd",
                              {ir.helper("binoryx_mulsd", {A, B}), C});
    Operand c_inf = ir.and_(ir.eq(ec, imm(0x7ff)), ir.eq(fc, imm(0)));
    Operand ab_finite = ir.and_(ir.ult(ea, imm(0x7ff)), ir.ult(eb, imm(0x7ff)));
    naive = ir.sel(ir.and_(c_inf, ab_finite), C, naive);
    result = ir.sel(special, naive, result);
    return result;
}

Operand X86Lifter::fma_float(const Operand& merge, const Operand& a, const Operand& b,
                             const Operand& c) {
    Ir ir{*this};
    Operand aw = ir.helper("binoryx_cvtss2sd", {a});
    Operand bw = ir.helper("binoryx_cvtss2sd", {b});
    Operand cw = ir.helper("binoryx_cvtss2sd", {c});
    Operand prod = ir.helper("binoryx_mulsd", {aw, bw});
    Operand sum = ir.helper("binoryx_addsd", {prod, cw});
    return ir.helper("binoryx_cvtsd2ss", {merge, sum});
}

Operand X86Lifter::round_scalar(const Operand& merge, const Operand& x, bool is_d,
                                int mode) {
    Ir ir{*this};
    auto imm = [&](uint64_t v) { return ir.imm(v); };
    const char* suf = is_d ? "sd" : "ss";
    const uint64_t sign_bit = is_d ? (1ull << 63) : (1ull << 31);
    const uint64_t magic = is_d ? 0x4330000000000000ull : 0x4b000000ull;
    const uint64_t one = is_d ? 0x3ff0000000000000ull : 0x3f800000ull;
    Operand sign = ir.and_(x, imm(sign_bit));
    Operand exp = is_d ? ir.mask(ir.shr(x, imm(52)), 0x7ff)
                       : ir.mask(ir.shr(x, imm(23)), 0xff);
    const uint64_t exp_max = is_d ? 0x7ff : 0xff;
    const uint64_t exp_integral = is_d ? 1075 : 150;  // |x| >= 2^52 / 2^23
    Operand smagic = ir.or_(imm(magic), sign);
    std::string add_h = std::string("binoryx_add") + suf;
    std::string sub_h = std::string("binoryx_sub") + suf;
    Operand t = ir.helper(add_h.c_str(), {x, smagic});
    Operand r = ir.helper(sub_h.c_str(), {t, smagic});  // round-to-nearest-even
    if (mode != 0) {
        std::string gt_h = std::string("binoryx_fcmpgt_") + suf;
        std::string lt_h = std::string("binoryx_fcmplt_") + suf;
        Operand r_gt_x = ir.helper(gt_h.c_str(), {r, x});
        Operand r_lt_x = ir.helper(lt_h.c_str(), {r, x});
        Operand adjust = imm(0);
        Operand delta = imm(0);
        if (mode == 1) {        // floor
            adjust = r_gt_x;
            delta = ir.or_(imm(one), imm(sign_bit));
        } else if (mode == 2) { // ceil
            adjust = r_lt_x;
            delta = imm(one);
        } else {                // trunc: move toward zero when |r| > |x|
            adjust = ir.sel(ir.eq(sign, imm(0)), r_gt_x, r_lt_x);
            delta = ir.sel(ir.eq(sign, imm(0)), ir.or_(imm(one), imm(sign_bit)),
                           imm(one));
        }
        Operand r_adj = ir.helper(add_h.c_str(), {r, delta});
        r = ir.sel(ir.ne(adjust, imm(0)), r_adj, r);
    }
    // Signed zero: ceil/trunc/nearest keep the operand's sign on a zero
    // result; floor of a positive fraction is +0 (floor(-0) is -0).
    Operand mag_mask = is_d ? imm(~sign_bit) : imm(0x7fffffffull);
    Operand r_zero = ir.eq(ir.and_(r, mag_mask), imm(0));
    Operand x_zero = ir.eq(ir.and_(x, mag_mask), imm(0));
    Operand zero_sign = (mode == 1) ? ir.sel(x_zero, sign, imm(0)) : sign;
    r = ir.sel(r_zero, ir.or_(ir.and_(r, mag_mask), zero_sign), r);
    // Already integral, infinite or NaN: the operand itself (quieted).
    Operand quiet = is_d ? imm(1ull << 51) : imm(1ull << 22);
    Operand frac = is_d ? ir.mask(x, (1ull << 52) - 1) : ir.mask(x, (1ull << 23) - 1);
    Operand x_quiet = ir.sel(ir.and_(ir.eq(exp, imm(exp_max)), ir.ne(frac, imm(0))),
                             ir.or_(x, quiet), x);
    r = ir.sel(ir.uge(exp, imm(exp_integral)), x_quiet, r);
    if (!is_d) r = ir.helper("binoryx_movss", {merge, r});
    return r;
}

void X86Lifter::lift_block(RawBlock& b) {
    cur_ = &b;
    // Flags stay live across block edges: `cmp; je L; jne M` tests one
    // comparison twice, and so does `cmp; jge L; ... L: jle M`, where the
    // second test sits in a branch target lifted after intervening blocks.
    // Restore the predecessors' exit state when every lifted predecessor
    // agrees on it (lift order is address order, so a back-edge
    // predecessor may not be lifted yet and simply abstains).
    flags_.valid = false;
    if (b.id > 0) {
        auto operand_eq = [](const Operand& p, const Operand& q) {
            if (p.is_imm != q.is_imm || p.width != q.width) return false;
            if (p.is_imm) return p.imm == q.imm;
            return p.loc.same_storage(q.loc) && p.loc.width == q.loc.width;
        };
        auto flags_eq = [&](const FlagState& p, const FlagState& q) {
            return p.is_test == q.is_test && p.has_result == q.has_result &&
                   p.width == q.width && p.is_fcmp == q.is_fcmp &&
                   p.fcmp_double == q.fcmp_double && p.kind == q.kind &&
                   p.has_result_snap == q.has_result_snap &&
                   p.has_ovf == q.has_ovf && p.has_carry == q.has_carry &&
                   operand_eq(p.a, q.a) && operand_eq(p.b, q.b) &&
                   operand_eq(p.result, q.result) &&
                   operand_eq(p.result_snap, q.result_snap) &&
                   operand_eq(p.ovf, q.ovf) && operand_eq(p.carry, q.carry) &&
                   operand_eq(p.fa, q.fa) && operand_eq(p.fb, q.fb);
        };
        const FlagState* agreed = nullptr;
        bool conflict = false;
        for (size_t p = 0; p < succ_addrs_.size() && p < fn_.blocks.size(); ++p) {
            bool is_pred = false;
            for (uint64_t sa : succ_addrs_[p])
                if (sa == b.start) is_pred = true;
            if (!is_pred) continue;
            auto it = block_exit_flags_.find(uint32_t(p));
            if (it == block_exit_flags_.end() || !it->second.valid) continue;
            if (!agreed) agreed = &it->second;
            else if (!flags_eq(*agreed, it->second)) conflict = true;
        }
        if (agreed && !conflict) flags_ = *agreed;
    }
    // The x87 stack likewise stays live across block edges (`fld` in one
    // block, `fstp` in its successor): restore it when every lifted
    // predecessor agrees on the stack contents, else start empty and let
    // an underflow name itself rather than guessing a value.
    x87_.clear();
    if (b.id > 0) {
        auto operand_eq = [](const Operand& p, const Operand& q) {
            if (p.is_imm != q.is_imm || p.width != q.width) return false;
            if (p.is_imm) return p.imm == q.imm;
            return p.loc.same_storage(q.loc) && p.loc.width == q.loc.width;
        };
        const std::vector<Operand>* agreed = nullptr;
        bool conflict = false;
        for (size_t p = 0; p < succ_addrs_.size() && p < fn_.blocks.size(); ++p) {
            bool is_pred = false;
            for (uint64_t sa : succ_addrs_[p])
                if (sa == b.start) is_pred = true;
            if (!is_pred) continue;
            auto it = block_exit_x87_.find(uint32_t(p));
            if (it == block_exit_x87_.end()) continue;
            if (!agreed) {
                agreed = &it->second;
            } else if (agreed->size() != it->second.size()) {
                conflict = true;
            } else {
                for (size_t k = 0; k < agreed->size(); ++k)
                    if (!operand_eq((*agreed)[k], it->second[k])) conflict = true;
            }
        }
        if (agreed && !conflict) x87_ = *agreed;
    }
    last_table_store_ = LastTableStore{};
    if (is_varargs_ && b.id == 0 && arg_snap_.empty()) {
        // Park each incoming argument in a synthetic slot and load it back,
        // so the snapshot materialises into its own temp instead of naming
        // the parameter variable, which the va_arg machinery overwrites.
        auto snapshot = [&](Operand v) {
            Location t = Location::temp_loc(new_temp(), 8);
            const int64_t synth_off = -200000 - int64_t(t.temp) * 8;
            assign(Location::stack_loc(synth_off, 8), v);
            Location addr = compute_imm(Op::AddrOf, uint64_t(synth_off), 8);
            RawStmt& store = emit(RawStmt::Kind::Store);
            store.store_addr = addr;
            store.srcs.push_back(v);
            store.width = 8;
            assign(t, Operand::make_loc(compute(
                          Op::Load, {Operand::make_loc(addr)}, 8)));
            Location use = Location::temp_loc(new_temp(), 8);
            assign(use, Operand::make_loc(t));
            return t;
        };
        for (size_t i = 0; i < ai_.int_args.size(); ++i)
            arg_snap_.push_back({int64_t(i * 8), snapshot(Operand::make_loc(
                Location::reg_loc(ai_.int_args[i], 8)))});
        if (fp_varargs_) {
            // xmm0-7 low halves at save_base+48+16k (SysV register save
            // area layout); fp_offset starts at 48 and steps by 16.
            for (size_t k = 0; k < ai_.fp_args.size() && k < 8; ++k)
                arg_snap_.push_back({int64_t(48 + k * 16), snapshot(
                    Operand::make_loc(Location::reg_loc(ai_.fp_args[k], 8)))});
        }
        for (int i = 0; i < 8; ++i)
            stack_arg_snap_.push_back({int64_t(i * 8), snapshot(
                Operand::make_loc(Location::stack_loc(8 + i * 8, 8)))});
    }
    const int64_t sp0 = (b.id < sp_in_.size()) ? sp_in_[b.id] : kUnknownSp;
    int64_t cur_sp = sp0;
    bool terminates = false;
    for (size_t k = 0; k < insn_block_.size(); ++k) {
        if (insn_block_[k] != b.id) continue;
        const cs_insn& ins = range_->insns()[k];
        if (!lift_insn(ins, cur_sp, terminates)) {
            mark_incomplete(std::string("unmodelled instruction '") +
                                (ins.mnemonic ? ins.mnemonic : "?") + "'",
                            ins.address);
            break;  // stop before emitting a block whose semantics are unknown
        }
        // Track the stack pointer within the block, mirroring analyse_stack:
        // a tail `jmp *rax` after the epilogue pops is a tail call only if
        // the frame really is unwound by then, and rsp-relative operands
        // after a `sub rsp,N` address slots below the block-entry top.
        if (cur_sp != kUnknownSp && ins.detail) {
            const std::string mn = ins.mnemonic ? ins.mnemonic : "";
            const cs_x86& x = ins.detail->x86;
            if (mn == "push") {
                cur_sp -= 8;
            } else if (mn == "pop") {
                cur_sp += 8;
            } else if ((mn == "sub" || mn == "add") && x.op_count == 2 &&
                       x.operands[0].type == X86_OP_REG &&
                       x.operands[0].reg == X86_REG_RSP &&
                       x.operands[1].type == X86_OP_IMM) {
                cur_sp += (mn == "sub") ? -int64_t(x.operands[1].imm)
                                        : int64_t(x.operands[1].imm);
            } else if (mn == "leave" && rbp_off_ != kUnknownSp) {
                cur_sp = rbp_off_ + 8;
            } else if (mn == "mov" && x.op_count == 2 &&
                       x.operands[0].type == X86_OP_REG &&
                       x.operands[0].reg == X86_REG_RSP &&
                       x.operands[1].type == X86_OP_REG &&
                       x.operands[1].reg == X86_REG_RBP &&
                       rbp_off_ != kUnknownSp) {
                cur_sp = rbp_off_;
            }
        }
        if (terminates) break;
    }
    if (!terminates) {
        b.term = TermKind::Fallthrough;
        b.fallthrough = b.end;
    }
    block_exit_flags_[b.id] = flags_;
    block_exit_x87_[b.id] = x87_;
}


// Turn an indirect jump through a table into a multi-way branch. The table holds
// 4-byte signed offsets from the table base; an entry that does not land inside
// this function ends the table (that is the bound the compiler relied on).
// Resolve a direct call target to an imported symbol name by decoding the
// PLT stub: `jmp *slot(%rip)` (optionally behind endbr64 / a bnd prefix),
// where the slot carries a JUMP_SLOT relocation naming the import. A
// locally defined function at the target is not an import.
std::string X86Lifter::import_name(uint64_t target) const {
    for (const auto& sym : bin_.symbols)
        if (sym.defined && sym.value == target && sym.size > 16) return "";
    const uint8_t* code = bin_.vaddr_to_ptr(target, 16);
    if (!code) return "";
    for (int off = 0; off + 6 <= 16; ++off) {
        if (code[off] != 0xff || code[off + 1] != 0x25) continue;
        const int32_t disp = int32_t(uint32_t(code[off + 2]) |
                                     (uint32_t(code[off + 3]) << 8) |
                                     (uint32_t(code[off + 4]) << 16) |
                                     (uint32_t(code[off + 5]) << 24));
        const uint64_t slot = target + uint64_t(off) + 6 + uint64_t(int64_t(disp));
        for (const auto& r : bin_.relocations)
            if (r.offset == slot && r.has_symbol && !r.symbol.empty())
                return r.symbol;
        return "";
    }
    return "";
}

// If `slot` is a GOT entry with a relocation, return the symbol it resolves to.
const Symbol* X86Lifter::symbol_at_slot(uint64_t slot) const {
    for (const auto& r : bin_.relocations) {
        if (r.offset != slot || !r.has_symbol) continue;
        for (const auto& s : bin_.symbols)
            if (s.defined && s.name == r.symbol) return &s;
        return nullptr;
    }
    return nullptr;
}

// Read a register cell that is already resolved to an id (the switch index).
bool X86Lifter::reg_read_cell(uint16_t cell, uint8_t width, Operand& out) {
    Location loc = Location::reg_loc(cell, 8);
    if (width >= 8) {
        out = Operand::make_loc(loc);
        return true;
    }
    out = Operand::make_loc(compute(Op::Cast, {Operand::make_loc(loc)}, width));
    return true;
}

bool X86Lifter::slot_target(uint64_t slot, uint64_t& target) const {
    for (const auto& r : bin_.relocations) {
        if (r.offset != slot) continue;
        target = r.addend;
        if (r.has_symbol) {
            for (const auto& s : bin_.symbols)
                if (s.defined && s.name == r.symbol) {
                    target += s.value;
                    break;
                }
        }
        return true;
    }
    const uint8_t* e = bin_.vaddr_to_ptr(slot, 8);
    if (!e) return false;
    uint64_t raw = 0;
    for (int k = 0; k < 8; ++k) raw |= uint64_t(e[k]) << (8 * k);
    target = raw;
    return true;
}

std::vector<uint64_t> X86Lifter::intra_table_entries(uint64_t table_addr) const {
    std::vector<uint64_t> out;
    const uint64_t hi = limit_ > fn_.entry ? limit_ : fn_.end;
    for (uint64_t i = 0; i < 256; ++i) {
        uint64_t target = 0;
        if (!slot_target(table_addr + i * 8, target)) break;
        if (target >= fn_.entry && target < hi) {
            out.push_back(target);
            continue;
        }
        // A function entry after intra-function entries means this is not a
        // pure label table (a mixed dispatch table, or the label table runs
        // into a function-pointer table): switching on the intra prefix
        // would drop the external arms, so refuse the whole table.
        if (!out.empty()) {
            for (const auto& s : bin_.symbols)
                if (s.defined && s.kind == SymbolKind::Function && s.value == target)
                    return {};
        }
        break;
    }
    return out;
}

bool X86Lifter::lift_switch_on_target(const std::vector<uint64_t>& targets,
                                      const Location& value) {
    std::set<uint64_t> uniq(targets.begin(), targets.end());
    if (uniq.size() < 2) return false;
    cur_->term = TermKind::Switch;
    cur_->switch_value = value;
    cur_->switch_cases.clear();
    for (uint64_t t : uniq) cur_->switch_cases.emplace_back(t, t);
    cur_->fallthrough = cur_->end;
    // No default arm: the loaded target is one of the cases by construction.
    // Borrowing the previous conditional branch's target as the default
    // makes that target the switch join, which can erase the guard itself
    // (`if (i < 6) goto *t1[...]; goto *t2[...]` lost its exit test).
    cur_->switch_default = 0;
    return true;
}

bool X86Lifter::lift_switch_table(uint64_t table_addr, uint8_t entry_size, const Location& index) {
    if (!bin_.vaddr_to_ptr(table_addr, entry_size)) return false;

    std::vector<std::pair<uint64_t, uint64_t>> cases;  // (value, target)
    for (uint64_t i = 0; i < 256; ++i) {
        uint64_t target = 0;
        if (entry_size == 4) {
            // 4-byte entries are signed offsets from the table base.
            const uint8_t* e = bin_.vaddr_to_ptr(table_addr + i * entry_size, entry_size);
            if (!e) break;
            const int64_t off = int64_t(int32_t(uint32_t(e[0]) | (uint32_t(e[1]) << 8) |
                                                (uint32_t(e[2]) << 16) |
                                                (uint32_t(e[3]) << 24)));
            target = uint64_t(int64_t(table_addr) + off);
        } else {
            // 8-byte entries are absolute label addresses (relocated in a
            // shared object, so the file bytes alone do not hold them).
            if (!slot_target(table_addr + i * entry_size, target)) break;
        }
        if (target < fn_.entry || target >= fn_.end) break;
        cases.emplace_back(i, target);
    }
    if (cases.size() < 3) return false;   // a chain of compares is clearer

    cur_->term = TermKind::Switch;
    cur_->switch_value = index;
    cur_->switch_cases = cases;
    cur_->fallthrough = cur_->end;
    // The default edge is the range check that guards the table
    // (`sub $n,%eax; ja default`): its taken branch leaves the switch. Without
    // it the CFG loses that edge and the default arm is emitted as dead code.
    cur_->switch_default = 0;
    if (cur_->id > 0 && cur_->id <= fn_.blocks.size()) {
        const RawBlock& prev = fn_.blocks[cur_->id - 1];
        if (prev.end == cur_->start && prev.term == TermKind::CondJump &&
            prev.target != cur_->start)
            cur_->switch_default = prev.target;
    }
    return true;
}

bool X86Lifter::run(uint64_t entry, uint64_t limit) {
    fn_.arch = Arch::X86_64;
    fn_.entry = entry;
    const size_t len = size_t(limit > entry ? limit - entry : 0);
    const uint8_t* code = bin_.vaddr_to_ptr(entry, len);
    if (!code) {
        diag_.error("lift.range", "function body is not mapped in the binary", entry);
        return false;
    }
    range_ = std::make_unique<DecodedRange>(Arch::X86_64, code, len, entry, diag_);
    if (range_->count() == 0) return false;
    arg_written_.assign(ai_.int_args.size(), false);
    fp_arg_written_.assign(ai_.fp_args.size(), false);
    cell_written_.assign(ai_.regs.size(), false);
    fn_.insn_count = uint32_t(range_->count());
    limit_ = limit;
    // Labels a relocated table slot points at inside this function. The slot
    // must sit in non-executable data: a relocation in code is a reference,
    // not a dispatch table entry.
    {
        std::set<uint64_t> targets;
        for (const auto& r : bin_.relocations) {
            const Section* sec = bin_.section_containing(r.offset);
            if (!sec || sec->executable) continue;
            uint64_t target = 0;
            if (!slot_target(r.offset, target)) continue;
            if (target > entry && target < limit) targets.insert(target);
        }
        intra_targets_.assign(targets.begin(), targets.end());
    }

    partition();
    detect_frame_pointer();
    analyse_stack();
    // Variadic prologue: `test al,al` guarding the xmm save area, with the
    // argument registers stored into the SysV register save area: integer
    // registers at base+8*i, xmm registers at base+48+16*k. Which integer
    // registers are stored depends on how many named parameters precede
    // the ellipsis (mixed_sum(unsigned,int,...) stores only rdx..r9, since
    // rdi/rsi are named), so the base is recovered from whichever stores
    // are present and scored for consistency, instead of requiring one
    // fixed register triple. Stores may be rbp- or rsp-relative (a
    // frameless prologue), and the xmm stores may be movaps/movapd or
    // their VEX spellings.
    {
        bool test_al = false;
        std::map<int, int64_t> arg_slot;   // int arg index -> stack offset
        std::map<int, int64_t> xmm_slot;   // xmm index -> stack offset
        const unsigned arg_regs[] = {X86_REG_RDI, X86_REG_RSI, X86_REG_RDX,
                                     X86_REG_RCX, X86_REG_R8, X86_REG_R9};
        int64_t sp = 0;
        bool sp_known = true;
        const size_t scan = std::min<size_t>(range_->count(), 48);
        for (size_t i = 0; i < scan; ++i) {
            const cs_insn& ins = range_->insns()[i];
            if (!ins.detail) continue;
            const std::string mn = ins.mnemonic ? ins.mnemonic : "";
            const cs_x86& x = ins.detail->x86;
            if (mn == "test" && x.op_count == 2 &&
                x.operands[0].type == X86_OP_REG &&
                x.operands[0].reg == X86_REG_AL &&
                x.operands[1].type == X86_OP_REG &&
                x.operands[1].reg == X86_REG_AL)
                test_al = true;
            // Track rsp through the straight-line prologue so rsp-relative
            // save slots resolve to entry-relative stack offsets.
            if (mn == "push") sp -= 8;
            else if (mn == "pop") sp += 8;
            else if ((mn == "sub" || mn == "add") && x.op_count == 2 &&
                     x.operands[0].type == X86_OP_REG &&
                     x.operands[0].reg == X86_REG_RSP &&
                     x.operands[1].type == X86_OP_IMM)
                sp += (mn == "sub") ? -int64_t(x.operands[1].imm)
                                    : int64_t(x.operands[1].imm);
            else if ((mn == "mov" || mn == "lea") && x.op_count == 2 &&
                     x.operands[0].type == X86_OP_REG &&
                     x.operands[0].reg == X86_REG_RSP &&
                     !(x.operands[1].type == X86_OP_REG &&
                       x.operands[1].reg == X86_REG_RBP))
                sp_known = false;
            if (x.op_count != 2 || x.operands[0].type != X86_OP_MEM ||
                x.operands[0].mem.index != X86_REG_INVALID ||
                x.operands[1].type != X86_OP_REG)
                continue;
            int64_t off = 0;
            bool have_off = false;
            if (x.operands[0].mem.base == X86_REG_RBP && rbp_off_ != kUnknownSp) {
                off = rbp_off_ + int64_t(x.operands[0].mem.disp);
                have_off = true;
            } else if (x.operands[0].mem.base == X86_REG_RSP && sp_known) {
                off = sp + int64_t(x.operands[0].mem.disp);
                have_off = true;
            }
            if (!have_off) continue;
            if (mn == "mov") {
                for (int r = 0; r < 6; ++r)
                    if (x.operands[1].reg == arg_regs[r] && !arg_slot.count(r))
                        arg_slot[r] = off;
            }
            if (mn == "movaps" || mn == "movapd" || mn == "movups" ||
                mn == "movupd" || mn == "vmovaps" || mn == "vmovapd" ||
                mn == "vmovups" || mn == "vmovupd") {
                int xi = 0;
                if (x.operands[1].reg >= X86_REG_XMM0 &&
                    x.operands[1].reg <= X86_REG_XMM7) {
                    xi = int(x.operands[1].reg - X86_REG_XMM0);
                    if (!xmm_slot.count(xi)) xmm_slot[xi] = off;
                }
            }
        }
        if (test_al && !arg_slot.empty()) {
            int64_t best_base = 0;
            int best_arg = 0, best_xmm = 0;
            for (const auto& [idx, off] : arg_slot) {
                const int64_t base = off - 8 * idx;
                int na = 0, nx = 0;
                for (const auto& [j, o] : arg_slot)
                    if (o == base + 8 * j) ++na;
                for (const auto& [k, o] : xmm_slot)
                    if (o == base + 48 + 16 * k) ++nx;
                if (na + nx > best_arg + best_xmm) {
                    best_base = base;
                    best_arg = na;
                    best_xmm = nx;
                }
            }
            // `test al,al` plus a consistent save area is the evidence; a
            // lone spill next to an unrelated AL test does not qualify.
            if (best_arg >= 2 && best_arg + best_xmm >= 4) {
                is_varargs_ = true;
                save_base_off_ = best_base;
                // Only snapshot the xmm registers when the prologue really
                // saves them; an integer-only variadic function must not
                // gain eight FP parameters.
                fp_varargs_ = best_xmm >= 2;
            }
        }
    }
    for (const auto& b : fn_.blocks) block_starts_.insert(b.start);
    // Find shared dispatch blocks: `mov reg,[rbp/rsp+disp]; jmp reg` as the
    // whole block.
    for (const auto& b : fn_.blocks) {
        std::vector<const cs_insn*> insns;
        for (size_t k = 0; k < insn_block_.size(); ++k)
            if (insn_block_[k] == b.id) insns.push_back(&range_->insns()[k]);
        if (insns.size() != 2) continue;
        const cs_insn& m = *insns[0];
        const cs_insn& j = *insns[1];
        if (!m.detail || !j.detail) continue;
        if (std::string(m.mnemonic ? m.mnemonic : "") != "mov" ||
            strip_hint_prefixes(j.mnemonic ? j.mnemonic : "") != "jmp")
            continue;
        const cs_x86& mx = m.detail->x86;
        const cs_x86& jx = j.detail->x86;
        if (mx.op_count != 2 || jx.op_count != 1) continue;
        if (mx.operands[0].type != X86_OP_REG ||
            mx.operands[1].type != X86_OP_MEM ||
            mx.operands[1].mem.index != X86_REG_INVALID ||
            jx.operands[0].type != X86_OP_REG ||
            jx.operands[0].reg != mx.operands[0].reg)
            continue;
        int64_t slot = 0;
        bool have_slot = false;
        if (mx.operands[1].mem.base == X86_REG_RBP && rbp_off_ != kUnknownSp) {
            slot = rbp_off_ + int64_t(mx.operands[1].mem.disp);
            have_slot = true;
        } else if (mx.operands[1].mem.base == X86_REG_RSP &&
                   b.id < sp_in_.size() && sp_in_[b.id] != kUnknownSp) {
            slot = sp_in_[b.id] + int64_t(mx.operands[1].mem.disp);
            have_slot = true;
        }
        if (have_slot) dispatch_blocks_[b.start] = slot;
    }
    synthetic_next_ = limit + 0x10000;
    // Indirect-call dispatch arms are appended while lifting; reserve room
    // for them so RawBlock references held across the append stay valid.
    size_t indirect_calls = 0;
    size_t rep_strings = 0;
    for (size_t i = 0; i < range_->count(); ++i) {
        const cs_insn& ins = range_->insns()[i];
        if (!ins.mnemonic || !ins.detail) continue;
        const std::string mn = strip_hint_prefixes(ins.mnemonic);
        if ((mn == "call" || mn == "jmp") && ins.detail->x86.op_count > 0 &&
            ins.detail->x86.operands[0].type != X86_OP_IMM)
            ++indirect_calls;
        if (parse_string_insn(mn, ins.detail->x86).rep) ++rep_strings;
    }
    const size_t original_blocks = fn_.blocks.size();
    fn_.blocks.reserve(original_blocks + indirect_calls * 50 + rep_strings * 4 + 16);
    for (size_t i = 0; i < original_blocks; ++i) lift_block(fn_.blocks[i]);
    // A dispatch switch entered both from the entry block and from a back
    // edge (`jmp dispatch` at entry, arms jumping to a common increment
    // block that falls through to the dispatch) is a two-entry loop the
    // structurizer cannot delimit. Clone the dispatch block for the entry
    // edge so the loop itself has a single entry through the increment
    // block. The clone's statements are the dispatch block's own, renamed
    // by SSA along the entry edge alone.
    if (!fn_.blocks.empty() && fn_.blocks[0].term == TermKind::Jump) {
        const uint64_t entry_target = fn_.blocks[0].target;
        for (size_t i = 0; i < original_blocks; ++i) {
            RawBlock& b = fn_.blocks[i];
            if (b.start != entry_target || b.term != TermKind::Switch) continue;
            bool back_edge = false;
            for (size_t k = 1; k < original_blocks; ++k) {
                const RawBlock& pred = fn_.blocks[k];
                if (pred.term == TermKind::Jump && pred.target == b.start)
                    back_edge = true;
                if ((pred.term == TermKind::Fallthrough ||
                     pred.term == TermKind::CondJump) &&
                    pred.fallthrough == b.start)
                    back_edge = true;
            }
            if (!back_edge) break;
            RawBlock clone = b;
            clone.id = uint32_t(fn_.blocks.size());
            clone.start = synthetic_next_;
            synthetic_next_ += 16;
            clone.end = clone.start + 1;
            fn_.blocks[0].target = clone.start;
            fn_.blocks.push_back(std::move(clone));
            break;
        }
    }
    link_blocks(fn_);
    return true;
}

}  // namespace

bool lift_x86_64(const Binary& bin, uint64_t entry, uint64_t limit, const std::string& name,
                 RawFunction& fn, DiagnosticSink& diag) {
    fn.name = name;
    X86Lifter lifter(bin, fn, diag);
    return lifter.run(entry, limit);
}

}  // namespace binoryx
