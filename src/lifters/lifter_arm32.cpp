// BINORYX — ARM32 (armv7 A32 + Thumb, AAPCS) lifter.
// SPDX-License-Identifier: MIT
//
// Same contract as the x86-64/AArch64 lifters: raw, width-carrying IR that
// preserves machine semantics; anything unmodelled is reported through
// RawFunction::complete, never guessed.
//
// Modelled: integer data processing with shifted operands (including
// ADC/SBC/RSC carry chains and predicated execution via Select), MOVW/MOVT,
// multiply/divide (incl. 64-bit long multiplies), bitfield insert/extract,
// sign/zero extension, byte-reverse, loads/stores (byte/half/word, signed,
// doubleword, exclusive-as-plain), LDM/STM/PUSH/POP, literal loads, direct
// and indirect calls, conditional branches, CBZ/CBNZ, TBB/TBH jump tables
// (decoded into a real switch; the table bytes are excluded from the
// instruction stream by re-decoding in segments around them), and the usual
// return shapes (bx lr, pop {pc}, mov pc, lr, conditional variants via a
// synthetic return block).
//
// VFP scalar float/double (vmov/vadd/vsub/vmul/vdiv/vmla/vmls/vnmla/vnmls/
// vnmul/vfma.f32/vabs/vneg/vsqrt/vcmp+vmrs/vcvt/vldr/vstr/vldmia/vstmia/
// vpush/vpop/vsel/vmaxnm/vminnm) and basic NEON (vmov/vdup/vadd/vsub/vmul/
// vmla/vmls/vand/vorr/veor/vbic/vorn/vmvn/vneg/vabs/vceq/vcge/vcgt/vcle/
// vclt/vmax/vmin/vshl/vshr-immediate/vrev16/32/64/vcnt/vswp/vld1/vst1,
// integer and f32 lanes) are modelled on a 64-lane file of 32-bit cells:
// lane i is s_i for i<32, d_j is lanes 2j/2j+1 and q_j is lanes 4j..4j+3,
// exactly the hardware aliasing. Arithmetic goes through the shared
// binoryx_*ss/binoryx_*sd and binoryx_v*_<esize> intrinsic helpers, so a float lives in
// a cell as its bit pattern and a double as two cells (low first).
//
// AAPCS-VFP passing/return, within what this lifter alone can express: the
// architecture description carries no FP argument registers for ARM32
// (arch.cpp fp_args is empty and the register table ends at cpsr, both
// outside this file), so a live-in s0..s15 is materialised at entry from a
// synthetic stack-argument slot, which the SSA stage then recovers as a
// parameter. The reconstructed signature therefore takes the integer
// arguments first, then one uint32_t bit pattern per s register (a double
// is two, low half first), and returns float bits in a uint32_t / double
// bits in a uint64_t. Call sites built by this lifter pass arguments in
// the same order, so reconstructed-to-reconstructed calls agree; a call to
// an external hard-float callee does not (its float arguments belong in
// s registers the reconstructed C cannot name). The return class is
// inferred from the last write to r0 vs s0/d0 before the return, and the
// FP argument count at a call from argument-setup writes; both are
// heuristics and are documented as such where they live.
//
// NEON widening/narrowing/long operations are modelled element-wise:
// vmovl/vmovn/vqmovn/vqmovun, vaddl/vsubl/vaddw/vsubw, vmull/vmlal/
// vmlsl, vabdl/vabal, vpadal, vshll (immediate), and the narrowing-high
// forms vaddhn/vsubhn/vraddhn/vrsubhn. A32 jump tables
// (add pc, pc, rN, lsl #2 over a branch table, and
// ldr pc, [pc, rN, lsl #2] over an address table) are decoded into a
// real switch like the Thumb TBB/TBH forms.
//
// Not modelled, by name: DSP/SIMD parallel arithmetic, saturating
// arithmetic (vq* other than vqmovn/vqmovun), CLZ/RBIT/SEL,
// vext/vzip/vtrn/vuzp, reciprocal estimates (vrecpe/vrsqrte),
// register-amount vector shifts, vsra/vsri/vsli, vfma.f64
// and the other fused double forms, vrint*, half precision, coprocessor/
// system instructions, SVC, and predicated stores/calls — those are
// emitted unconditionally and the function is marked incomplete, because
// the IR has no predicated side effect. Predicated loads are also executed
// unconditionally in the IR and their result discarded by the Select, so a
// predicated load from an address that is only valid when the condition
// holds can fault in the reconstruction where the original would not.
//
// Values are 32-bit throughout (pointer width 4): the reconstructed C is
// 32-bit-pointer code and must be recompiled for a 32-bit target.

#include <capstone/arm.h>
#include <capstone/capstone.h>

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

bool map_reg(unsigned cs_reg, uint16_t& cell) {
    if (cs_reg >= ARM_REG_R0 && cs_reg <= ARM_REG_R12) {
        cell = uint16_t(cs_reg - ARM_REG_R0);
        return true;
    }
    switch (cs_reg) {
        case ARM_REG_SP: cell = arm32::SP; return true;
        case ARM_REG_LR: cell = arm32::LR; return true;
        case ARM_REG_PC: cell = arm32::PC; return true;
        default: return false;
    }
}

bool is_branch_id(unsigned id) {
    return id == ARM_INS_B || id == ARM_INS_CBZ || id == ARM_INS_CBNZ ||
           id == ARM_INS_TBB || id == ARM_INS_TBH;
}
bool is_call_id(unsigned id) { return id == ARM_INS_BL || id == ARM_INS_BLX; }

// True when the instruction transfers control away (block terminator shape),
// including register returns. BL/BLX are calls and do not terminate.
bool is_terminator_shape(const cs_insn& ins) {
    if (is_branch_id(ins.id) || ins.id == ARM_INS_BX || ins.id == ARM_INS_BXJ)
        return true;
    if (!ins.detail) return false;
    const cs_arm& a = ins.detail->arm;
    // Any write to PC: mov pc, lr / pop {pc} / ldm {...,pc} / add pc, ...
    for (int i = 0; i < a.op_count; ++i) {
        const cs_arm_op& o = a.operands[i];
        if (o.type == ARM_OP_REG && o.reg == ARM_REG_PC &&
            (o.access & CS_AC_WRITE))
            return true;
    }
    // Capstone does not always set access bits; fall back to shapes.
    if (ins.id == ARM_INS_POP || ins.id == ARM_INS_LDM || ins.id == ARM_INS_LDMDB ||
        ins.id == ARM_INS_LDMIB || ins.id == ARM_INS_LDMDA) {
        for (int i = 0; i < a.op_count; ++i)
            if (a.operands[i].type == ARM_OP_REG && a.operands[i].reg == ARM_REG_PC)
                return true;
    }
    if ((ins.id == ARM_INS_MOV || ins.id == ARM_INS_ADD || ins.id == ARM_INS_SUB) &&
        a.op_count >= 1 && a.operands[0].type == ARM_OP_REG &&
        a.operands[0].reg == ARM_REG_PC)
        return true;
    return false;
}

// A32 jump-table shapes: `add pc, pc, rN, lsl #2` over a table of
// branch instructions, and `ldr pc, [pc, rN, lsl #2]` over a table of
// absolute addresses. Only the compiler condition forms are accepted
// (unconditional, or addls after a cmp); anything else keeps the
// existing named-incomplete path.
bool a32_jump_table_shape(const cs_insn& ins, unsigned& index_reg,
                          bool& is_ldr) {
    if (!ins.detail) return false;
    const cs_arm& a = ins.detail->arm;
    if (ins.id == ARM_INS_ADD && a.op_count >= 3 &&
        (a.cc == ARM_CC_AL || a.cc == ARM_CC_LS ||
         a.cc == ARM_CC_INVALID) &&
        a.operands[0].type == ARM_OP_REG &&
        a.operands[0].reg == ARM_REG_PC &&
        a.operands[1].type == ARM_OP_REG &&
        a.operands[1].reg == ARM_REG_PC &&
        a.operands[2].type == ARM_OP_REG &&
        a.operands[2].reg != ARM_REG_PC &&
        a.operands[2].shift.type == ARM_SFT_LSL &&
        a.operands[2].shift.value == 2) {
        index_reg = unsigned(a.operands[2].reg);
        is_ldr = false;
        return true;
    }
    if (ins.id == ARM_INS_LDR && a.op_count >= 2 &&
        (a.cc == ARM_CC_AL || a.cc == ARM_CC_INVALID) &&
        a.operands[0].type == ARM_OP_REG &&
        a.operands[0].reg == ARM_REG_PC &&
        a.operands[1].type == ARM_OP_MEM &&
        a.operands[1].mem.base == ARM_REG_PC &&
        a.operands[1].mem.index != ARM_REG_INVALID &&
        a.operands[1].shift.type == ARM_SFT_LSL &&
        a.operands[1].shift.value == 2) {
        index_reg = unsigned(a.operands[1].mem.index);
        is_ldr = true;
        return true;
    }
    return false;
}

bool branch_target(const cs_insn& ins, uint64_t& target) {
    if (!ins.detail) return false;
    const cs_arm& a = ins.detail->arm;
    for (int i = a.op_count - 1; i >= 0; --i) {
        if (a.operands[i].type == ARM_OP_IMM) {
            target = uint64_t(uint32_t(a.operands[i].imm)) & ~uint64_t(1);
            return true;
        }
    }
    return false;
}

class Arm32Lifter {
public:
    Arm32Lifter(const Binary& bin, RawFunction& fn, DiagnosticSink& diag)
        : bin_(bin), fn_(fn), diag_(diag), ai_(arch_info(Arch::ARM32)) {}

    bool run(uint64_t entry, uint64_t limit);

private:
    RawStmt& emit(RawStmt::Kind kind) {
        cur_->stmts.emplace_back();
        RawStmt& s = cur_->stmts.back();
        s.kind = kind;
        return s;
    }
    uint32_t new_temp() { return next_temp_++; }
    Location compute(Op op, std::vector<Operand> srcs, uint8_t width = 4,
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
    Location compute_imm(Op op, uint64_t imm, uint8_t width = 4) {
        Location t = compute(op, {}, width);
        cur_->stmts.back().imm = imm;
        return t;
    }
    void assign(Location dst, Operand src) {
        RawStmt& s = emit(RawStmt::Kind::Compute);
        s.op = Op::Copy;
        s.dst = dst;
        s.srcs.push_back(src);
        s.width = dst.width;
    }
    Operand imm_op(uint64_t v, uint8_t w = 4) { return Operand::make_imm(v, w); }
    // A constant address in a temp. (Compute Op::Const would lose the value:
    // SSA stores a raw statement's imm in Value::extra, not Value::imm.)
    Location const_loc(uint64_t addr) {
        Location t = Location::temp_loc(new_temp(), 4);
        assign(t, imm_op(addr));
        return t;
    }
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
    uint64_t pc_value() const {
        // Reading PC yields the address of the current instruction + 8 in
        // A32 state, + 4 in Thumb state.
        return cur_insn_addr_ + (thumb_ ? 4 : 8);
    }

    bool reg_read_cell(uint16_t cell, Operand& out);
    bool reg_write_cell(uint16_t cell, const Operand& src);
    bool read_operand(const cs_arm_op& op, Operand& out, int64_t cur_sp);
    Operand apply_shift(Operand v, const cs_arm_op& op, Operand* carry_out);
    struct MemRef {
        bool ok = false;
        bool direct = false;   // stack slot location
        Location loc;          // direct: slot; otherwise: address temp
        uint64_t addr_const = 0;
        bool addr_is_const = false;
    };
    MemRef resolve_mem(const cs_arm_op& op, int64_t cur_sp);
    bool load_from(const MemRef& m, uint8_t width, bool sign_extend, Operand& out);
    bool store_to(const MemRef& m, const Operand& src, uint8_t width);
    // An argument register counts towards a call's arity when it was written
    // (argument setup) or read (a live-in parameter being forwarded, as in
    // gcd calling __aeabi_idivmod(a, b) without touching r0/r1 first).
    void note_arg_written(uint16_t cell) {
        for (size_t i = 0; i < ai_.int_args.size(); ++i)
            if (ai_.int_args[i] == cell) arg_written_[i] = true;
    }

    // ---- VFP/NEON lane file -------------------------------------------------
    // 64 lanes of 32 bits carried in fixed temp locations (the register
    // table in arch.cpp has no VFP cells and naming would render an unknown
    // cell as the invalid identifier "r_?"). Temp ids start far above the
    // scratch counter so the two never collide.
    static constexpr uint32_t kLaneTempBase = 0x10000;
    static Location lane_loc(int lane) {
        return Location::temp_loc(kLaneTempBase + uint32_t(lane), 4);
    }
    // Classify an s/d/q register operand into its first lane and lane count.
    static bool vfp_reg_lanes(unsigned cs_reg, int& first, int& count);
    Operand lane_read(int lane);          // snapshot of one 32-bit lane
    void lane_write(int lane, const Operand& src);
    Operand lanes_read64(int first);      // two lanes combined, low first
    void lanes_write64(int first, const Operand& v);
    // Intrinsic helper call (binoryx_*ss/binoryx_*sd/binoryx_v*_<esize>) as a value.
    Location intrinsic_value(const std::string& name, std::vector<Operand> args);
    Operand fp_pred(const char* name, const Operand& a, const Operand& b,
                    bool single);
    bool lift_vfp_neon(const cs_insn& ins, int64_t& cur_sp);
    void note_fp_read(int lane);
    void note_fp_write(int lane);
    // Return-class tracking: which of r0 / s0 / d0 was written last.
    enum RetClass { kRetNone = 0, kRetInt, kRetFloat, kRetDouble, kRetCall };
    int ret_class_ = kRetNone;
    std::vector<int> block_ret_class_;
    bool uses_vfp_ = false;
    bool uses_double_ = false;
    int livein_s_max_ = -1;   // highest live-in s lane (<16), -1 if none
    int int_livein_max_ = -1; // highest live-in r0..r3, for tail calls
    // Per s0..s15 argument-setup state for call arity inference:
    // 0 untouched, 1 written-not-read, 2 written-then-read, 3 read-forwarded.
    int fp_arg_state_[16] = {};
    // Pending FPSCR comparison from vcmp, consumed by vmrs/vsel.
    struct FpCompare {
        bool valid = false;
        Operand a, b;
        bool single = true;
    } pending_fp_;

    // ---- flags -------------------------------------------------------------
    // NZCV is kept as the operands that produced it, snapshotted into temps
    // so later register writes cannot change what a condition means.
    struct FlagState {
        bool valid = false;
        enum class Kind { Compare, Add, Logical, Float } kind = Kind::Compare;
        Operand a, b, result;   // Compare: a-b; Add: a+b(+carry); Logical: result
        bool fp_single = true;  // Float: a/b are float (true) or double bits
        Operand carry_in;       // Add only
        // Carry/V are derived lazily in condition()/carry_operand() from
        // a/b/result, so a flag-setting instruction whose flags are only
        // tested for equality does not materialise dead carry/overflow
        // computations into the loop body. Logical ops keep the previous
        // C/V, captured here as explicit operands.
        Operand carry;          // Logical: kept/shifter carry
        bool has_carry = false;
        Operand vflag;          // Logical: kept V
        bool has_v = false;
        Operand carry_override; // SBC: carry out is not UGe(a,b)
        bool has_carry_override = false;
    };
    FlagState flags_;
    Operand snapshot(const Operand& o) {
        // Immediates and temps are already stable values; only a register
        // (or memory) location can change under a later write.
        if (o.is_imm || o.loc.kind == Location::Kind::Temp) return o;
        Location t = Location::temp_loc(new_temp(), 4);
        assign(t, o);
        return loc_op(t);
    }
    void set_flags_compare(Operand a, Operand b, Operand result);
    void set_flags_add(Operand a, Operand b, Operand carry_in, Operand result);
    void set_flags_logical(Operand result, const Operand* shifter_carry);
    bool condition(arm_cc cc, Operand& out);
    Operand carry_operand();
    Operand v_operand(bool& has);

    void partition();
    void analyse_stack();
    void detect_frame_pointer();
    void lift_block(RawBlock& b);
    bool lift_insn(const cs_insn& ins, int64_t& cur_sp, bool& terminates);
    bool lift_data_processing(const cs_insn& ins, int64_t cur_sp);
    bool lift_load_store(const cs_insn& ins, int64_t& cur_sp);
    bool lift_multi(const cs_insn& ins, int64_t& cur_sp, bool& terminates);
    bool emit_call(const cs_insn& ins, int64_t cur_sp, bool tail);
    uint64_t resolve_thunk(uint64_t addr) const;
    void emit_return();
    void note_conditional_return(const Operand& cond);
    int64_t sp_delta(const cs_insn& ins, bool& unknown) const;

    const Binary& bin_;
    RawFunction& fn_;
    DiagnosticSink& diag_;
    const ArchInfo& ai_;

    // Decoded instruction stream. Normally one segment; a TBB/TBH table is
    // data inside the code range, so the range is re-decoded in segments
    // that exclude each table (see decode_segments()).
    std::vector<std::unique_ptr<DecodedRange>> segments_;
    std::vector<const cs_insn*> insns_;
    uint64_t fn_limit_ = 0;
    struct JumpTable {
        bool ok = false;
        std::vector<std::pair<uint64_t, uint64_t>> cases;  // (index, target)
        uint64_t default_target = 0;
        unsigned index_reg = 0;
        std::string why;  // when !ok, the named reason
    };
    std::map<uint64_t, JumpTable> jump_tables_;  // tbb/tbh address -> table
    void decode_segments(uint64_t entry, uint64_t limit);
    void prescan_abi();
    std::vector<uint32_t> insn_block_;
    std::vector<int64_t> sp_in_, sp_out_;
    uint32_t next_temp_ = 1;
    uint64_t cur_insn_addr_ = 0;
    RawBlock* cur_ = nullptr;
    bool thumb_ = false;
    int64_t fp_off_ = kUnknownSp;
    bool has_frame_pointer_ = false;
    std::vector<bool> arg_written_;
    // Predicated register writes are captured, then committed through a
    // Select against the pre-instruction value. Locations, not cells, so
    // VFP lane writes capture the same way as GPR writes.
    std::vector<std::pair<Location, Operand>>* capture_ = nullptr;
    bool need_synth_ret_ = false;
    uint64_t synth_ret_addr_ = 0;
    std::vector<char> reachable_;
};

// ---------------------------------------------------------------------------
// Registers and operands
// ---------------------------------------------------------------------------

bool Arm32Lifter::reg_read_cell(uint16_t cell, Operand& out) {
    if (cell == arm32::PC) {
        out = imm_op(pc_value());
        return true;
    }
    if (cell == arm32::SP) {
        mark_incomplete("stack pointer used as a data value", here());
        out = imm_op(0);
        return false;
    }
    note_arg_written(cell);
    // Snapshot into a temp, as the AArch64 lifter's width cast does: an
    // expression built from a bare register location can be re-expanded by
    // code generation after that register has been overwritten (the loop
    // body `t = a + b; a = b; b = t` came back as `a = b; b = a + b`).
    Location t = Location::temp_loc(new_temp(), 4);
    assign(t, loc_op(Location::reg_loc(cell, 4)));
    out = loc_op(t);
    return true;
}

bool Arm32Lifter::reg_write_cell(uint16_t cell, const Operand& src) {
    if (cell == arm32::PC || cell == arm32::SP) return true;  // handled by caller shapes
    // r11 is the frame pointer in functions that set one up; its writes are
    // frame bookkeeping. (In a function with no frame pointer it stays a
    // general register and writes go through.)
    if (cell == arm32::R11 && has_frame_pointer_) return true;
    note_arg_written(cell);
    if (cell == arm32::R0) ret_class_ = kRetInt;
    if (capture_) {
        capture_->emplace_back(Location::reg_loc(cell, 4), src);
        return true;
    }
    assign(Location::reg_loc(cell, 8),
           loc_op(compute(Op::Cast, {src}, 8)));
    return true;
}

// Apply a Capstone shift descriptor to a value. When carry_out is non-null
// and the shift produces a carry, *carry_out receives the boolean carry.
Operand Arm32Lifter::apply_shift(Operand v, const cs_arm_op& op, Operand* carry_out) {
    const unsigned type = op.shift.type;
    const unsigned amount = op.shift.value;
    if (type == ARM_SFT_INVALID || (amount == 0 && type != ARM_SFT_RRX &&
                                    type < ARM_SFT_ASR_REG))
        return v;
    auto bit = [&](Operand x, unsigned n) {
        Operand s = bin_op(Op::Shr, x, imm_op(n));
        return bin_op(Op::And, s, imm_op(1));
    };
    switch (type) {
        case ARM_SFT_LSL:
            if (carry_out && amount >= 1 && amount <= 32)
                *carry_out = bit(v, 32 - amount);
            if (amount >= 32) return imm_op(0);
            return bin_op(Op::Shl, v, imm_op(amount));
        case ARM_SFT_LSR:
            if (carry_out && amount >= 1 && amount <= 32)
                *carry_out = bit(v, amount - 1);
            if (amount >= 32) return imm_op(0);
            return bin_op(Op::Shr, v, imm_op(amount));
        case ARM_SFT_ASR: {
            if (carry_out && amount >= 1)
                *carry_out = bit(v, std::min(amount, 32u) - 1);
            Operand sx = loc_op(compute(Op::Cast, {v}, 8, true));
            Operand sh = bin_op(Op::Sar, sx, imm_op(std::min(amount, 31u)), 8, true);
            return loc_op(compute(Op::Cast, {sh}, 4));
        }
        case ARM_SFT_ROR: {
            const unsigned n = amount & 31;
            if (n == 0) return v;
            Operand lo = bin_op(Op::Shr, v, imm_op(n));
            Operand hi = bin_op(Op::Shl, v, imm_op(32 - n));
            Operand r = bin_op(Op::Or, lo, hi);
            if (carry_out) *carry_out = bit(r, 31);
            return r;
        }
        case ARM_SFT_RRX: {
            Operand c = carry_operand();
            Operand lo = bin_op(Op::Shr, v, imm_op(1));
            Operand hi = bin_op(Op::Shl, c, imm_op(31));
            if (carry_out) *carry_out = bit(v, 0);
            return bin_op(Op::Or, lo, hi);
        }
        case ARM_SFT_LSL_REG:
        case ARM_SFT_LSR_REG:
        case ARM_SFT_ASR_REG:
        case ARM_SFT_ROR_REG: {
            uint16_t cell = 0;
            if (!map_reg(amount, cell)) return v;
            Operand amt;
            if (!reg_read_cell(cell, amt)) return v;
            amt = bin_op(Op::And, amt, imm_op(0xff));
            // Register shifts of 32+ have defined ARM results that a C shift
            // does not; the common compiler output keeps amounts in range.
            // Masking to 5 bits is the documented approximation here.
            Operand amt5 = bin_op(Op::And, amt, imm_op(31));
            if (type == ARM_SFT_LSL_REG) return bin_op(Op::Shl, v, amt5);
            if (type == ARM_SFT_LSR_REG) return bin_op(Op::Shr, v, amt5);
            if (type == ARM_SFT_ASR_REG) {
                Operand sx = loc_op(compute(Op::Cast, {v}, 8, true));
                Operand sh = bin_op(Op::Sar, sx, amt5, 8, true);
                return loc_op(compute(Op::Cast, {sh}, 4));
            }
            Operand lo = bin_op(Op::Shr, v, amt5);
            Operand hi_amt = bin_op(Op::Sub, imm_op(32), amt5);
            Operand hi = bin_op(Op::Shl, v, bin_op(Op::And, hi_amt, imm_op(31)));
            return bin_op(Op::Or, lo, hi);
        }
        default:
            return v;
    }
}

bool Arm32Lifter::read_operand(const cs_arm_op& op, Operand& out, int64_t cur_sp) {
    switch (op.type) {
        case ARM_OP_REG: {
            uint16_t cell = 0;
            if (!map_reg(op.reg, cell)) {
                mark_incomplete("unsupported register class (VFP/NEON/system)", here());
                out = imm_op(0);
                return false;
            }
            if (cell == arm32::SP && cur_sp != kUnknownSp) {
                // Address of the current stack top, as a stack-slot address.
                out = loc_op(compute_imm(Op::AddrOf, uint64_t(cur_sp)));
                return true;
            }
            if (!reg_read_cell(cell, out)) return false;
            out = apply_shift(out, op, nullptr);
            return true;
        }
        case ARM_OP_IMM:
            out = imm_op(uint64_t(uint32_t(op.imm)));
            return true;
        case ARM_OP_MEM: {
            MemRef m = resolve_mem(op, cur_sp);
            return load_from(m, 4, false, out);
        }
        default:
            mark_incomplete("unsupported operand kind", here());
            out = imm_op(0);
            return false;
    }
}

Arm32Lifter::MemRef Arm32Lifter::resolve_mem(const cs_arm_op& op, int64_t cur_sp) {
    MemRef m;
    const auto& mem = op.mem;
    const int64_t disp = mem.disp;
    const bool has_index = mem.index != ARM_REG_INVALID;

    uint16_t base_cell = 0;
    const bool base_ok = mem.base != ARM_REG_INVALID && map_reg(mem.base, base_cell);

    if (!has_index && base_ok && base_cell == arm32::PC) {
        // Literal pool: PC is aligned down to 4 in Thumb state.
        const uint64_t pc = thumb_ ? (pc_value() & ~uint64_t(3)) : pc_value();
        m.ok = true;
        m.addr_is_const = true;
        m.addr_const = uint64_t(int64_t(pc) + disp);
        m.loc = const_loc(m.addr_const);
        return m;
    }
    if (!has_index && base_ok && base_cell == arm32::SP && cur_sp != kUnknownSp) {
        m.ok = true;
        m.direct = true;
        m.loc = Location::stack_loc(cur_sp + disp, 4);
        return m;
    }
    if (!has_index && base_ok && base_cell == arm32::R11 && has_frame_pointer_ &&
        fp_off_ != kUnknownSp) {
        m.ok = true;
        m.direct = true;
        m.loc = Location::stack_loc(fp_off_ + disp, 4);
        return m;
    }

    Operand addr;
    if (base_ok && base_cell == arm32::SP && cur_sp != kUnknownSp) {
        addr = loc_op(compute_imm(Op::AddrOf, uint64_t(cur_sp + disp)));
    } else if (base_ok && base_cell == arm32::R11 && has_frame_pointer_ &&
               fp_off_ != kUnknownSp) {
        addr = loc_op(compute_imm(Op::AddrOf, uint64_t(fp_off_ + disp)));
    } else if (base_ok) {
        if (!reg_read_cell(base_cell, addr)) return m;
        if (disp != 0) addr = bin_op(Op::Add, addr, imm_op(uint64_t(uint32_t(disp))));
    } else if (mem.base == ARM_REG_INVALID) {
        addr = imm_op(uint64_t(uint32_t(disp)));
    } else {
        mark_incomplete("unsupported base register in memory operand", here());
        return m;
    }
    if (has_index) {
        uint16_t idx_cell = 0;
        if (!map_reg(mem.index, idx_cell)) return m;
        Operand idx;
        if (!reg_read_cell(idx_cell, idx)) return m;
        idx = apply_shift(idx, op, nullptr);
        if (op.subtracted || mem.scale < 0)
            addr = bin_op(Op::Sub, addr, idx);
        else
            addr = bin_op(Op::Add, addr, idx);
    }
    m.ok = true;
    m.loc = addr.loc;
    return m;
}

bool Arm32Lifter::load_from(const MemRef& m, uint8_t width, bool sign_extend,
                            Operand& out) {
    if (!m.ok) {
        out = imm_op(0);
        return false;
    }
    if (m.direct) {
        Location slot = m.loc;
        slot.width = width;
        out = loc_op(slot);
        if (sign_extend && width < 4)
            out = loc_op(compute(Op::Cast, {out}, 4, true));
        return true;
    }
    // Literal-pool load: the pool sits in .text, its word is a link-time
    // constant, and no data object will be emitted for an executable
    // section, so a load from the absolute pool address would dangle.
    // Fold the word itself when no relocation rewrites it.
    if (m.addr_is_const && width == 4 && bin_.readable(m.addr_const, 4)) {
        const Section* sec = bin_.section_containing(m.addr_const);
        bool relocated = false;
        for (const auto& r : bin_.relocations)
            if (r.offset == m.addr_const) relocated = true;
        if (sec && sec->executable && !relocated) {
            out = imm_op(bin_.read_u32(m.addr_const));
            return true;
        }
    }
    out = loc_op(compute(Op::Load, {loc_op(m.loc)}, width));
    if (sign_extend && width < 4)
        out = loc_op(compute(Op::Cast, {out}, 4, true));
    return true;
}

bool Arm32Lifter::store_to(const MemRef& m, const Operand& src, uint8_t width) {
    if (!m.ok) return false;
    if (m.direct) {
        Location slot = m.loc;
        slot.width = width;
        assign(slot, src);
        return true;
    }
    RawStmt& s = emit(RawStmt::Kind::Store);
    s.store_addr = m.loc;
    s.srcs.push_back(src);
    s.width = width;
    if (m.addr_is_const) {
        s.store_addr_is_global = true;
        s.store_addr_global = m.addr_const;
    }
    return true;
}

// ---------------------------------------------------------------------------
// Flags
// ---------------------------------------------------------------------------

void Arm32Lifter::set_flags_compare(Operand a, Operand b, Operand result) {
    flags_.valid = true;
    flags_.kind = FlagState::Kind::Compare;
    flags_.a = snapshot(a);
    flags_.b = snapshot(b);
    flags_.result = snapshot(result);
    flags_.has_carry = false;
    flags_.has_v = false;
    flags_.has_carry_override = false;
}

void Arm32Lifter::set_flags_add(Operand a, Operand b, Operand carry_in, Operand result) {
    flags_.valid = true;
    flags_.kind = FlagState::Kind::Add;
    flags_.a = snapshot(a);
    flags_.b = snapshot(b);
    flags_.result = snapshot(result);
    flags_.carry_in = snapshot(carry_in);
    flags_.has_carry = false;
    flags_.has_v = false;
    flags_.has_carry_override = false;
}

void Arm32Lifter::set_flags_logical(Operand result, const Operand* shifter_carry) {
    // Logical ops keep C (unless the shifter produced one) and always keep
    // V. Capture the previous values now, before overwriting the state;
    // carry_operand()/v_operand() derive them from the old producer.
    const bool prev_valid = flags_.valid;
    Operand prev_carry = prev_valid ? snapshot(carry_operand()) : imm_op(0);
    bool prev_has_v = false;
    Operand prev_v = prev_valid ? v_operand(prev_has_v) : imm_op(0);
    if (prev_valid && prev_has_v) prev_v = snapshot(prev_v);
    flags_.valid = true;
    flags_.kind = FlagState::Kind::Logical;
    flags_.result = snapshot(result);
    flags_.has_carry_override = false;
    if (shifter_carry) {
        flags_.carry = snapshot(*shifter_carry);
        flags_.has_carry = true;
    } else {
        flags_.carry = prev_carry;
        flags_.has_carry = prev_valid;
    }
    flags_.vflag = prev_v;
    flags_.has_v = prev_valid && prev_has_v;
}

Operand Arm32Lifter::carry_operand() {
    if (!flags_.valid) return imm_op(0);
    if (flags_.has_carry_override) return flags_.carry_override;
    switch (flags_.kind) {
        case FlagState::Kind::Compare:
            return bin_op(Op::UGe, flags_.a, flags_.b);
        case FlagState::Kind::Add: {
            Operand a8 = loc_op(compute(Op::Cast, {flags_.a}, 8));
            Operand b8 = loc_op(compute(Op::Cast, {flags_.b}, 8));
            Operand c8 = loc_op(compute(Op::Cast, {flags_.carry_in}, 8));
            Operand sum8 = bin_op(Op::Add, bin_op(Op::Add, a8, b8, 8), c8, 8);
            return bin_op(Op::And, bin_op(Op::Shr, sum8, imm_op(32), 8),
                          imm_op(1, 8), 8);
        }
        case FlagState::Kind::Logical:
            return flags_.has_carry ? flags_.carry : imm_op(0);
        case FlagState::Kind::Float:
            // FPSCR C: set when a >= b or unordered.
            return bin_op(Op::Or, fp_pred("ge", flags_.a, flags_.b, flags_.fp_single),
                          fp_pred("unord", flags_.a, flags_.b, flags_.fp_single));
    }
    return imm_op(0);
}

Operand Arm32Lifter::v_operand(bool& has) {
    has = false;
    if (!flags_.valid) return imm_op(0);
    switch (flags_.kind) {
        case FlagState::Kind::Compare: {
            // Overflow of a-b: sign((a^b) & (a^result)).
            has = true;
            Operand t1 = bin_op(Op::Xor, flags_.a, flags_.b);
            Operand t2 = bin_op(Op::Xor, flags_.a, flags_.result);
            Operand t3 = bin_op(Op::And, t1, t2);
            return bin_op(Op::And, bin_op(Op::Shr, t3, imm_op(31)), imm_op(1));
        }
        case FlagState::Kind::Add: {
            // Overflow of a+b: sign(~(a^b) & (a^result)).
            has = true;
            Operand t1 = bin_op(Op::Xor, flags_.a, flags_.b);
            Operand t2 = loc_op(compute(Op::Not, {t1}, 4));
            Operand t3 = bin_op(Op::Xor, flags_.a, flags_.result);
            Operand t4 = bin_op(Op::And, t2, t3);
            return bin_op(Op::And, bin_op(Op::Shr, t4, imm_op(31)), imm_op(1));
        }
        case FlagState::Kind::Logical:
            has = flags_.has_v;
            return flags_.vflag;
        case FlagState::Kind::Float:
            // FPSCR V: set exactly when unordered (a NaN operand).
            has = true;
            return fp_pred("unord", flags_.a, flags_.b, flags_.fp_single);
    }
    return imm_op(0);
}

bool Arm32Lifter::condition(arm_cc cc, Operand& out) {
    if (cc == ARM_CC_AL || cc == ARM_CC_INVALID) {
        out = imm_op(1);
        return true;
    }
    if (!flags_.valid) {
        mark_incomplete("condition used with no modelled flag producer", here());
        out = imm_op(0);
        return false;
    }
    if (flags_.kind == FlagState::Kind::Float) {
        // VCMP NZCV: less N=1,Z=0,C=0,V=0; equal 0,1,1,0; greater
        // 0,0,1,0; unordered 0,0,1,1. Each condition is an ordered
        // predicate, in half the cases OR-ed with unordered.
        auto pred = [&](const char* name) {
            return fp_pred(name, flags_.a, flags_.b, flags_.fp_single);
        };
        auto with_unord = [&](const char* name) {
            return bin_op(Op::Or, pred(name), pred("unord"));
        };
        auto not_op = [&](Operand x) { return bin_op(Op::Eq, x, imm_op(0)); };
        switch (cc) {
            case ARM_CC_EQ: out = pred("eq"); return true;
            case ARM_CC_NE: out = pred("ne"); return true;
            case ARM_CC_HS: out = with_unord("ge"); return true;
            case ARM_CC_LO: out = pred("lt"); return true;
            case ARM_CC_MI: out = pred("lt"); return true;
            case ARM_CC_PL: out = with_unord("ge"); return true;
            case ARM_CC_VS: out = pred("unord"); return true;
            case ARM_CC_VC: out = pred("ord"); return true;
            case ARM_CC_HI: out = with_unord("gt"); return true;
            case ARM_CC_LS: out = pred("le"); return true;
            case ARM_CC_GE: out = pred("ge"); return true;
            case ARM_CC_LT: out = with_unord("lt"); return true;
            case ARM_CC_GT: out = pred("gt"); return true;
            case ARM_CC_LE: out = with_unord("le"); return true;
            default: break;
        }
        mark_incomplete("unsupported condition code", here());
        out = imm_op(0);
        return false;
    }
    Operand r = flags_.result;
    // Only derive the flag bits this condition actually tests.
    auto z = [&]() { return bin_op(Op::Eq, r, imm_op(0)); };
    auto n = [&]() {
        return bin_op(Op::And, bin_op(Op::Shr, r, imm_op(31)), imm_op(1));
    };
    auto c = [&]() { return carry_operand(); };
    auto need_v = [&]() {
        bool has = false;
        Operand v = v_operand(has);
        if (!has)
            mark_incomplete("overflow flag not modelled for this condition", here());
        return v;
    };
    auto not_op = [&](Operand x) { return bin_op(Op::Eq, x, imm_op(0)); };
    switch (cc) {
        case ARM_CC_EQ: out = z(); return true;
        case ARM_CC_NE: out = not_op(z()); return true;
        case ARM_CC_HS: out = c(); return true;
        case ARM_CC_LO: out = not_op(c()); return true;
        case ARM_CC_MI: out = n(); return true;
        case ARM_CC_PL: out = not_op(n()); return true;
        case ARM_CC_VS: out = need_v(); return true;
        case ARM_CC_VC: out = not_op(need_v()); return true;
        case ARM_CC_HI: out = bin_op(Op::And, c(), not_op(z())); return true;
        case ARM_CC_LS: out = bin_op(Op::Or, not_op(c()), z()); return true;
        case ARM_CC_GE: out = bin_op(Op::Eq, n(), need_v()); return true;
        case ARM_CC_LT: out = bin_op(Op::Ne, n(), need_v()); return true;
        case ARM_CC_GT:
            out = bin_op(Op::And, not_op(z()), bin_op(Op::Eq, n(), need_v()));
            return true;
        case ARM_CC_LE:
            out = bin_op(Op::Or, z(), bin_op(Op::Ne, n(), need_v()));
            return true;
        default:
            mark_incomplete("unsupported condition code", here());
            out = imm_op(0);
            return false;
    }
}

// ---------------------------------------------------------------------------
// VFP/NEON lane helpers
// ---------------------------------------------------------------------------

bool Arm32Lifter::vfp_reg_lanes(unsigned cs_reg, int& first, int& count) {
    if (cs_reg >= ARM_REG_S0 && cs_reg <= ARM_REG_S31) {
        first = int(cs_reg - ARM_REG_S0);
        count = 1;
        return true;
    }
    if (cs_reg >= ARM_REG_D0 && cs_reg <= ARM_REG_D31) {
        first = 2 * int(cs_reg - ARM_REG_D0);
        count = 2;
        return true;
    }
    if (cs_reg >= ARM_REG_Q0 && cs_reg <= ARM_REG_Q15) {
        first = 4 * int(cs_reg - ARM_REG_Q0);
        count = 4;
        return true;
    }
    return false;
}

void Arm32Lifter::note_fp_read(int lane) {
    if (lane < 0 || lane >= 16) return;
    int& st = fp_arg_state_[lane];
    if (st == 0) st = 3;
    else if (st == 1) st = 2;
}

void Arm32Lifter::note_fp_write(int lane) {
    if (lane < 0 || lane >= 16) return;
    fp_arg_state_[lane] = 1;
}

Operand Arm32Lifter::lane_read(int lane) {
    note_fp_read(lane);
    Location t = Location::temp_loc(new_temp(), 4);
    assign(t, loc_op(lane_loc(lane)));
    return loc_op(t);
}

void Arm32Lifter::lane_write(int lane, const Operand& src) {
    note_fp_write(lane);
    Operand v = loc_op(compute(Op::Cast, {src}, 4));
    if (capture_) {
        capture_->emplace_back(lane_loc(lane), v);
        return;
    }
    assign(lane_loc(lane), v);
}

Operand Arm32Lifter::lanes_read64(int first) {
    Operand lo = lane_read(first);
    Operand hi = lane_read(first + 1);
    Operand lo8 = loc_op(compute(Op::Cast, {lo}, 8));
    Operand hi8 = loc_op(compute(Op::Cast, {hi}, 8));
    // Multiply, not shift: codegen renders a width-8 shift as a signed
    // (int64_t)x << 32, which is UB when the high half has its top bit set.
    return bin_op(Op::Or, lo8, bin_op(Op::Mul, hi8, imm_op(0x100000000ull, 8), 8), 8);
}

void Arm32Lifter::lanes_write64(int first, const Operand& v) {
    lane_write(first, loc_op(compute(Op::Cast, {v}, 4)));
    lane_write(first + 1,
               loc_op(compute(Op::Cast,
                              {bin_op(Op::Shr, v, imm_op(32, 8), 8)}, 4)));
}

Location Arm32Lifter::intrinsic_value(const std::string& name,
                                      std::vector<Operand> args) {
    Location t = Location::temp_loc(new_temp(), 8);
    RawStmt& s = emit(RawStmt::Kind::Call);
    s.width = 8;
    s.has_callee = true;
    s.callee = name;
    s.callee_addr = 0;
    s.is_indirect_call = false;
    s.imm = uint64_t(args.size());
    s.srcs = std::move(args);
    s.dst = t;
    return t;
}

Operand Arm32Lifter::fp_pred(const char* name, const Operand& a,
                             const Operand& b, bool single) {
    Operand p = loc_op(intrinsic_value(
        std::string("binoryx_fcmp") + name + (single ? "_ss" : "_sd"), {a, b}));
    return loc_op(compute(Op::Cast, {p}, 4));
}

// ---------------------------------------------------------------------------
// Decoding, with TBB/TBH tables excluded from the instruction stream
// ---------------------------------------------------------------------------

void Arm32Lifter::decode_segments(uint64_t entry, uint64_t limit) {
    std::vector<std::pair<uint64_t, uint64_t>> ranges{{fn_.entry, limit}};
    std::set<uint64_t> processed;
    for (int iter = 0; iter < 128; ++iter) {
        segments_.clear();
        insns_.clear();
        for (const auto& [start, end] : ranges) {
            if (end <= start) continue;
            const uint8_t* code =
                bin_.vaddr_to_ptr(start, size_t(end - start));
            if (!code) continue;
            segments_.push_back(std::make_unique<DecodedRange>(
                Arch::ARM32, code, size_t(end - start),
                start | (thumb_ ? 1 : 0), diag_));
            const DecodedRange& seg = *segments_.back();
            for (size_t i = 0; i < seg.count(); ++i)
                insns_.push_back(&seg.insns()[i]);
        }
        // Find the first jump table not yet parsed. Decoding is correct up
        // to the first table (it is the first data in the stream), and
        // each split makes the next table reachable the same way.
        size_t tbb_i = insns_.size();
        for (size_t i = 0; i < insns_.size(); ++i) {
            const cs_insn& ins = *insns_[i];
            unsigned idx_reg = 0;
            bool is_ldr = false;
            if (((ins.id == ARM_INS_TBB || ins.id == ARM_INS_TBH) ||
                 (!thumb_ &&
                  a32_jump_table_shape(ins, idx_reg, is_ldr))) &&
                !processed.count(ins.address)) {
                tbb_i = i;
                break;
            }
        }
        if (tbb_i == insns_.size()) return;
        const cs_insn& ins = *insns_[tbb_i];
        processed.insert(ins.address);
        // ---- A32 jump tables -------------------------------------------
        {
            unsigned idx_reg = 0;
            bool is_ldr = false;
            if (!thumb_ && ins.id != ARM_INS_TBB && ins.id != ARM_INS_TBH &&
                a32_jump_table_shape(ins, idx_reg, is_ldr)) {
                JumpTable jt;
                jt.index_reg = idx_reg;
                const cs_arm& a = ins.detail->arm;
                const bool predicated =
                    a.cc != ARM_CC_AL && a.cc != ARM_CC_INVALID;
                // Count + default from the preceding cmp / bhi, following
                // a mov copy of the index register (same shape as TBB).
                int64_t count = -1;
                uint64_t default_target = 0;
                bool have_default = false;
                unsigned index_alias = idx_reg;
                for (size_t k = tbb_i; k-- > 0 && tbb_i - k <= 10;) {
                    const cs_insn& p = *insns_[k];
                    if (!p.detail) continue;
                    const cs_arm& pa = p.detail->arm;
                    if (p.id == ARM_INS_B &&
                        (pa.cc == ARM_CC_HI || pa.cc == ARM_CC_HS ||
                         pa.cc == ARM_CC_LO || pa.cc == ARM_CC_LS)) {
                        uint64_t t = 0;
                        if (branch_target(p, t)) {
                            default_target = t;
                            have_default = true;
                        }
                        continue;
                    }
                    if ((p.id == ARM_INS_MOV || p.id == ARM_INS_MOVS) &&
                        pa.op_count >= 2 &&
                        pa.operands[0].type == ARM_OP_REG &&
                        unsigned(pa.operands[0].reg) == index_alias &&
                        pa.operands[1].type == ARM_OP_REG) {
                        index_alias = unsigned(pa.operands[1].reg);
                        continue;
                    }
                    if (p.id == ARM_INS_CMP && pa.op_count >= 2 &&
                        pa.operands[0].type == ARM_OP_REG &&
                        unsigned(pa.operands[0].reg) == index_alias &&
                        pa.operands[1].type == ARM_OP_IMM) {
                        count = int64_t(pa.operands[1].imm) + 1;
                        break;
                    }
                    if (is_branch_id(p.id) || is_call_id(p.id) ||
                        is_terminator_shape(p))
                        break;
                }
                // PC reads as insn+8 in A32. The ADD form's table is the
                // branch instructions at pc+index*4 (index 0 lands two
                // instructions ahead, past the fallthrough default); the
                // LDR form's table is address words at pc+disp+index*4.
                const uint64_t table_addr =
                    ins.address + 8 +
                    (is_ldr ? uint64_t(int64_t(a.operands[1].mem.disp))
                            : 0);
                auto entry_at = [&](int64_t i, uint64_t& target) -> bool {
                    const uint64_t at = table_addr + uint64_t(i) * 4;
                    if (at < fn_.entry || at + 4 > limit) return false;
                    if (is_ldr) {
                        if (!bin_.readable(at, 4)) return false;
                        target = bin_.read_u32(at) & ~uint64_t(1);
                    } else {
                        target = at;
                        for (const cs_insn* ip : insns_) {
                            if (ip->address != at) continue;
                            if (ip->id == ARM_INS_B && ip->detail &&
                                (ip->detail->arm.cc == ARM_CC_AL ||
                                 ip->detail->arm.cc == ARM_CC_INVALID)) {
                                uint64_t t = 0;
                                if (branch_target(*ip, t)) target = t;
                            }
                            break;
                        }
                    }
                    return target >= fn_.entry && target < limit &&
                           (target & 3) == 0 && target != ins.address;
                };
                if (count < 0) {
                    count = 0;
                    while (count < 512) {
                        uint64_t t = 0;
                        if (!entry_at(count, t)) break;
                        // Without a bounds check, an ADD-form entry that
                        // is not a branch is indistinguishable from case
                        // code; stop there rather than invent cases.
                        if (!is_ldr && t == table_addr + uint64_t(count) * 4)
                            break;
                        ++count;
                    }
                }
                bool all_valid = count > 0 && count <= 4096;
                for (int64_t i = 0; all_valid && i < count; ++i) {
                    uint64_t t = 0;
                    if (!entry_at(i, t)) {
                        all_valid = false;
                        break;
                    }
                    jt.cases.emplace_back(uint64_t(i), t);
                }
                if (!all_valid) {
                    jt.cases.clear();
                    jt.why = "A32 jump table entry lands outside the "
                             "function or count undetermined";
                    jump_tables_[ins.address] = jt;
                    continue;
                }
                if (!have_default && predicated) {
                    // addls fallthrough: the next instruction is the
                    // default (usually `b default`).
                    default_target = ins.address + 4;
                    for (const cs_insn* ip : insns_) {
                        if (ip->address != default_target) continue;
                        uint64_t t = 0;
                        if (ip->id == ARM_INS_B && branch_target(*ip, t))
                            default_target = t;
                        break;
                    }
                    have_default = true;
                }
                jt.ok = true;
                jt.default_target =
                    have_default ? default_target : jt.cases[0].second;
                jump_tables_[ins.address] = jt;
                if (is_ldr) {
                    // Address-table words are data: split them out of
                    // the instruction stream like a TBB table.
                    const uint64_t table_end =
                        table_addr + uint64_t(count) * 4;
                    std::vector<std::pair<uint64_t, uint64_t>> next;
                    for (const auto& r : ranges) {
                        if (ins.address >= r.first &&
                            ins.address < r.second &&
                            table_addr >= r.first && table_end <= r.second) {
                            next.emplace_back(r.first, table_addr);
                            if (table_end < r.second)
                                next.emplace_back(table_end, r.second);
                        } else {
                            next.push_back(r);
                        }
                    }
                    ranges = std::move(next);
                }
                continue;
            }
        }
        JumpTable jt;
        const cs_arm& a = ins.detail->arm;
        const bool half = ins.id == ARM_INS_TBH;
        const cs_arm_op* mem = nullptr;
        for (int i = 0; i < a.op_count; ++i)
            if (a.operands[i].type == ARM_OP_MEM) mem = &a.operands[i];
        if (!mem || mem->mem.index == ARM_REG_INVALID) {
            jt.why = "no index register in table operand";
            jump_tables_[ins.address] = jt;
            continue;
        }
        jt.index_reg = unsigned(mem->mem.index);
        // Table base: PC (the compiler form), or a register set up by an
        // immediately preceding adr / add pc / literal load.
        uint64_t table_addr = 0;
        bool base_known = false;
        if (mem->mem.base == ARM_REG_PC) {
            table_addr = ins.address + 4 + uint64_t(mem->mem.disp);
            base_known = true;
        } else {
            for (size_t k = tbb_i; k-- > 0 && tbb_i - k <= 8;) {
                const cs_insn& p = *insns_[k];
                if (!p.detail) continue;
                const cs_arm& pa = p.detail->arm;
                if (pa.op_count < 2 || pa.operands[0].type != ARM_OP_REG ||
                    unsigned(pa.operands[0].reg) != unsigned(mem->mem.base))
                    continue;
                if (p.id == ARM_INS_ADR && pa.operands[1].type == ARM_OP_IMM) {
                    table_addr = uint64_t(uint32_t(pa.operands[1].imm));
                    base_known = true;
                } else if (p.id == ARM_INS_ADD && pa.op_count >= 3 &&
                           pa.operands[1].type == ARM_OP_REG &&
                           pa.operands[1].reg == ARM_REG_PC &&
                           pa.operands[2].type == ARM_OP_IMM) {
                    table_addr = p.address + 4 + uint64_t(pa.operands[2].imm);
                    base_known = true;
                } else if (p.id == ARM_INS_LDR &&
                           pa.operands[1].type == ARM_OP_MEM &&
                           pa.operands[1].mem.base == ARM_REG_PC) {
                    const uint64_t lit =
                        ((p.address + 4) & ~uint64_t(3)) +
                        uint64_t(int64_t(pa.operands[1].mem.disp));
                    if (bin_.readable(lit, 4)) {
                        table_addr = bin_.read_u32(lit) & ~uint64_t(1);
                        base_known = true;
                    }
                }
                break;
            }
        }
        if (!base_known) {
            jt.why = "table base register value not resolved";
            jump_tables_[ins.address] = jt;
            continue;
        }
        // Case count and default from the bounds check the compiler emits
        // immediately before the table: cmp rN, #K; bhi default; tbb.
        // A conditional return in place of the default branch (bxhi lr /
        // pophi {pc}) makes the synthetic return block the default.
        int64_t count = -1;
        uint64_t default_target = 0;
        bool have_default = false;
        bool default_is_synth = false;
        unsigned index_alias = jt.index_reg;
        for (size_t k = tbb_i; k-- > 0 && tbb_i - k <= 10;) {
            const cs_insn& p = *insns_[k];
            if (!p.detail) continue;
            const cs_arm& pa = p.detail->arm;
            if (p.id == ARM_INS_B &&
                (pa.cc == ARM_CC_HI || pa.cc == ARM_CC_HS ||
                 pa.cc == ARM_CC_LO || pa.cc == ARM_CC_LS)) {
                uint64_t t = 0;
                if (branch_target(p, t)) {
                    default_target = t;
                    have_default = true;
                }
                continue;
            }
            if (is_terminator_shape(p) && pa.cc != ARM_CC_AL &&
                pa.cc != ARM_CC_INVALID) {
                // The conditional return already handles out-of-range
                // before the table; the switch default is unreachable and
                // must not alias the synthetic return block, or the
                // structurizer loses the conditional return.
                have_default = true;
                default_is_synth = true;
                need_synth_ret_ = true;
                continue;
            }
            // The index is often copied first: cmp r0, #K; mov r4, r0;
            // tbb [pc, r4]. Follow the copy back to the compared register.
            if ((p.id == ARM_INS_MOV || p.id == ARM_INS_MOVS) &&
                pa.op_count >= 2 && pa.operands[0].type == ARM_OP_REG &&
                unsigned(pa.operands[0].reg) == index_alias &&
                pa.operands[1].type == ARM_OP_REG) {
                index_alias = unsigned(pa.operands[1].reg);
                continue;
            }
            if (p.id == ARM_INS_CMP && pa.op_count >= 2 &&
                pa.operands[0].type == ARM_OP_REG &&
                unsigned(pa.operands[0].reg) == index_alias &&
                pa.operands[1].type == ARM_OP_IMM) {
                count = int64_t(pa.operands[1].imm) + 1;
                break;
            }
            if (is_branch_id(p.id) || is_call_id(p.id) ||
                is_terminator_shape(p))
                break;
        }
        const size_t esize = half ? 2 : 1;
        auto entry_at = [&](int64_t i, uint64_t& target) -> bool {
            const uint64_t at = table_addr + uint64_t(i) * esize;
            const uint8_t* p = bin_.vaddr_to_ptr(at, esize);
            if (!p) return false;
            const uint32_t v = half ? uint32_t(p[0] | (p[1] << 8)) : p[0];
            target = table_addr + 2 * uint64_t(v);
            return target >= fn_.entry && target < limit &&
                   (target & 1) == 0 && target != ins.address;
        };
        if (count < 0) {
            // No bounds check found: scan while entries land inside the
            // function and past the table itself. This can over- or
            // under-count a hand-written table; the compiler form above
            // is the measured one.
            count = 0;
            while (count < 512) {
                uint64_t t = 0;
                if (!entry_at(count, t) || t < table_addr + uint64_t(count + 1) * esize)
                    break;
                ++count;
            }
        }
        if (count <= 0 || count > 4096) {
            jt.why = "case count not determined";
            jump_tables_[ins.address] = jt;
            continue;
        }
        bool all_valid = true;
        for (int64_t i = 0; i < count; ++i) {
            uint64_t t = 0;
            if (!entry_at(i, t)) {
                all_valid = false;
                break;
            }
            jt.cases.emplace_back(uint64_t(i), t);
        }
        if (!all_valid) {
            jt.cases.clear();
            jt.why = "a table entry lands outside the function";
            jump_tables_[ins.address] = jt;
            continue;
        }
        jt.ok = true;
        jt.default_target = (have_default && !default_is_synth)
                                ? default_target
                                : jt.cases[0].second;
        jump_tables_[ins.address] = jt;
        // Split the containing range around the table bytes so they are
        // not decoded as instructions. The table sits right after the
        // tbb/tbh in the compiler form; a table elsewhere needs no split.
        const uint64_t table_end =
            (table_addr + uint64_t(count) * esize + 1) & ~uint64_t(1);
        const uint64_t insn_end = ins.address + ins.size;
        if (table_addr >= insn_end && table_end > insn_end) {
            std::vector<std::pair<uint64_t, uint64_t>> next;
            for (const auto& r : ranges) {
                if (ins.address >= r.first && ins.address < r.second &&
                    table_end <= r.second) {
                    next.emplace_back(r.first, insn_end);
                    if (table_end < r.second)
                        next.emplace_back(table_end, r.second);
                } else {
                    next.push_back(r);
                }
            }
            ranges = std::move(next);
        }
    }
}

// One pass over the decoded stream for ABI facts the lifter needs before
// lifting: whether VFP/double is used at all, and which argument registers
// (s0..s15, r0..r3) are live-in. Address order with calls clobbering the
// caller-saved set; a register read before any write is a parameter.
void Arm32Lifter::prescan_abi() {
    bool lane_written[64] = {};
    bool reg_written[4] = {};
    for (const cs_insn* ip : insns_) {
        const cs_insn& ins = *ip;
        if (!ins.detail) continue;
        const cs_arm& a = ins.detail->arm;
        const char* mn = ins.mnemonic ? ins.mnemonic : "";
        if (mn[0] == 'v' || ins.id == ARM_INS_FCONSTS ||
            ins.id == ARM_INS_FMDHR)
            uses_vfp_ = true;
        if (a.vector_data == ARM_VECTORDATA_F64 ||
            a.vector_data == ARM_VECTORDATA_F64F32 ||
            a.vector_data == ARM_VECTORDATA_F32F64 ||
            a.vector_data == ARM_VECTORDATA_F64S32 ||
            a.vector_data == ARM_VECTORDATA_S32F64 ||
            a.vector_data == ARM_VECTORDATA_F64U32 ||
            a.vector_data == ARM_VECTORDATA_U32F64)
            uses_double_ = true;
        if (is_call_id(ins.id)) {
            for (int i = 0; i < 16; ++i) lane_written[i] = true;
            for (bool& w : reg_written) w = true;
            continue;
        }
        // Access bits are unreliable for list transfers; classify by id.
        const bool list_read =
            ins.id == ARM_INS_VPUSH || ins.id == ARM_INS_VSTMIA ||
            ins.id == ARM_INS_VSTMDB || ins.id == ARM_INS_VST1 ||
            ins.id == ARM_INS_VSTR || ins.id == ARM_INS_PUSH ||
            ins.id == ARM_INS_STM || ins.id == ARM_INS_STMDB ||
            ins.id == ARM_INS_STMIB || ins.id == ARM_INS_STMDA;
        const bool list_write =
            ins.id == ARM_INS_VPOP || ins.id == ARM_INS_VLDMIA ||
            ins.id == ARM_INS_VLDMDB || ins.id == ARM_INS_VLD1 ||
            ins.id == ARM_INS_VLDR || ins.id == ARM_INS_POP ||
            ins.id == ARM_INS_LDM || ins.id == ARM_INS_LDMDB ||
            ins.id == ARM_INS_LDMIB || ins.id == ARM_INS_LDMDA;
        // Capstone marks most VFP/NEON destinations read+write; only the
        // accumulate, compare, store and lane-insert forms really read
        // operand 0. Treating every destination as a read invents live-in
        // parameters (vsqrt s2, s0 made s2 a parameter).
        const bool dst_read =
            ins.id == ARM_INS_VMLA || ins.id == ARM_INS_VMLS ||
            ins.id == ARM_INS_VNMLA || ins.id == ARM_INS_VNMLS ||
            ins.id == ARM_INS_VFMA || ins.id == ARM_INS_VFMS ||
            ins.id == ARM_INS_VFNMA || ins.id == ARM_INS_VFNMS ||
            ins.id == ARM_INS_VCMP || ins.id == ARM_INS_VCMPE ||
            ins.id == ARM_INS_VSWP ||
            (ins.id == ARM_INS_VMOV && a.op_count > 0 &&
             a.operands[0].vector_index >= 0);
        // Reads before writes within one instruction: vadd.f32 s0, s0, s0
        // reads the incoming s0 even though operand 0 writes it.
        for (int phase = 0; phase < 2; ++phase)
        for (int i = 0; i < a.op_count; ++i) {
            const cs_arm_op& o = a.operands[i];
            if (o.type != ARM_OP_REG) continue;
            int first = 0, count = 0;
            if (vfp_reg_lanes(o.reg, first, count)) {
                if (count == 2 && (ins.id == ARM_INS_VLDR ||
                                   ins.id == ARM_INS_VSTR ||
                                   ins.id == ARM_INS_VMOV))
                    uses_double_ = true;
                const bool rd = list_read ||
                                (!list_write && (o.access & CS_AC_READ) &&
                                 (i > 0 || dst_read));
                const bool wr = list_write || (!list_read && (o.access & CS_AC_WRITE));
                for (int lane = first; lane < first + count; ++lane) {
                    if (phase == 0 && rd && !lane_written[lane] && lane < 16)
                        livein_s_max_ = std::max(livein_s_max_, lane);
                    if (phase == 1 && wr) lane_written[lane] = true;
                }
                continue;
            }
            uint16_t cell = 0;
            if (map_reg(o.reg, cell) && cell <= arm32::R3) {
                const bool rd = list_read || (!list_write && (o.access & CS_AC_READ));
                const bool wr = list_write || (!list_read && (o.access & CS_AC_WRITE));
                if (phase == 0 && rd && !reg_written[cell])
                    int_livein_max_ = std::max(int_livein_max_, int(cell));
                if (phase == 1 && wr) reg_written[cell] = true;
            }
        }
        // A memory base/index register is read even when Capstone gives the
        // memory operand no access bits for it.
        for (int i = 0; i < a.op_count; ++i) {
            const cs_arm_op& o = a.operands[i];
            if (o.type != ARM_OP_MEM) continue;
            for (unsigned r : {unsigned(o.mem.base), unsigned(o.mem.index)}) {
                uint16_t cell = 0;
                if (r != ARM_REG_INVALID && map_reg(r, cell) &&
                    cell <= arm32::R3 && !reg_written[cell])
                    int_livein_max_ = std::max(int_livein_max_, int(cell));
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Partitioning and stack analysis
// ---------------------------------------------------------------------------

void Arm32Lifter::partition() {
    const size_t n = insns_.size();
    std::set<uint64_t> leaders;
    leaders.insert(fn_.entry);
    for (size_t i = 0; i < n; ++i) {
        const cs_insn& ins = *insns_[i];
        if (is_branch_id(ins.id)) {
            uint64_t t = 0;
            if (branch_target(ins, t)) leaders.insert(t);
            leaders.insert(ins.address + ins.size);
            auto jt = jump_tables_.find(ins.address);
            if (jt != jump_tables_.end() && jt->second.ok) {
                for (const auto& c : jt->second.cases) leaders.insert(c.second);
                leaders.insert(jt->second.default_target);
            }
        } else if (is_terminator_shape(ins)) {
            leaders.insert(ins.address + ins.size);
            const arm_cc cc = ins.detail ? ins.detail->arm.cc : ARM_CC_AL;
            if (cc != ARM_CC_AL && cc != ARM_CC_INVALID) need_synth_ret_ = true;
            // A32 jump table (add/ldr pc): case and default targets are
            // leaders, exactly as for TBB/TBH above.
            auto jt = jump_tables_.find(ins.address);
            if (jt != jump_tables_.end() && jt->second.ok) {
                for (const auto& c : jt->second.cases) leaders.insert(c.second);
                leaders.insert(jt->second.default_target);
            }
        }
    }
    insn_block_.assign(n, UINT32_MAX);
    uint32_t block_id = 0;
    size_t i = 0;
    while (i < n) {
        RawBlock b;
        b.id = block_id;
        b.start = insns_[i]->address;
        size_t j = i;
        while (j < n) {
            const cs_insn& ins = *insns_[j];
            if (j > i && leaders.count(ins.address)) break;
            insn_block_[j] = block_id;
            b.last_insn_addr = ins.address;
            b.end = ins.address + ins.size;
            ++j;
            if (is_branch_id(ins.id) || is_terminator_shape(ins)) break;
        }
        fn_.blocks.push_back(b);
        ++block_id;
        i = j;
    }
    fn_.end = fn_.blocks.empty() ? fn_.entry : fn_.blocks.back().end;
    if (need_synth_ret_) {
        // A conditional return (moveq pc, lr / popeq {pc}) needs somewhere
        // for the taken edge to land: a synthetic block past the function
        // body that only returns. Its address is the function limit, which
        // no real instruction starts at.
        synth_ret_addr_ = std::max(fn_.end, fn_limit_);
        RawBlock b;
        b.id = block_id;
        b.start = synth_ret_addr_;
        b.end = synth_ret_addr_;
        b.last_insn_addr = synth_ret_addr_;
        fn_.blocks.push_back(b);
    }
    // Reachability from the entry block. Literal pools and alignment
    // padding sit inside the symbol size, past an unconditional return;
    // decoding them as instructions would mark a correct function
    // incomplete, so unreachable blocks are not lifted at all.
    reachable_.assign(fn_.blocks.size(), 0);
    if (fn_.blocks.empty()) return;
    std::map<uint64_t, uint32_t> start_to_block;
    for (size_t i = 0; i < fn_.blocks.size(); ++i)
        start_to_block[fn_.blocks[i].start] = uint32_t(i);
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
            const cs_insn& ins = *insns_[last];
            const arm_cc cc = ins.detail ? ins.detail->arm.cc : ARM_CC_AL;
            // CBZ/CBNZ are conditional branches whose Capstone cc is AL.
            const bool conditional =
                (cc != ARM_CC_AL && cc != ARM_CC_INVALID) ||
                ins.id == ARM_INS_CBZ || ins.id == ARM_INS_CBNZ;
            uint64_t t = 0;
            if (is_branch_id(ins.id) && branch_target(ins, t)) succ.push_back(t);
            auto jt = jump_tables_.find(ins.address);
            if (jt != jump_tables_.end() && jt->second.ok) {
                for (const auto& c : jt->second.cases) succ.push_back(c.second);
                succ.push_back(jt->second.default_target);
            }
            if (conditional && is_terminator_shape(ins) && need_synth_ret_)
                succ.push_back(synth_ret_addr_);
            const bool unconditional_exit =
                !conditional && (is_terminator_shape(ins) || ins.id == ARM_INS_B);
            if (!unconditional_exit) succ.push_back(ins.address + ins.size);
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

// Stack-pointer delta of one instruction; unknown=true when SP is written in
// a way this analysis cannot price (the block's SP becomes unknown).
int64_t Arm32Lifter::sp_delta(const cs_insn& ins, bool& unknown) const {
    unknown = false;
    if (!ins.detail) return 0;
    const cs_arm& a = ins.detail->arm;
    auto reg_is = [&](int i, unsigned r) {
        return i < a.op_count && a.operands[i].type == ARM_OP_REG &&
               a.operands[i].reg == r;
    };
    if (ins.id == ARM_INS_PUSH) return -4 * int64_t(a.op_count);
    if (ins.id == ARM_INS_POP) return 4 * int64_t(a.op_count);
    if (ins.id == ARM_INS_VPUSH || ins.id == ARM_INS_VPOP ||
        ((ins.id == ARM_INS_VSTMDB || ins.id == ARM_INS_VLDMIA ||
          ins.id == ARM_INS_VSTMIA || ins.id == ARM_INS_VLDMDB) &&
         reg_is(0, ARM_REG_SP) && a.writeback)) {
        int64_t bytes = 0;
        for (int i = 0; i < a.op_count; ++i) {
            int first = 0, count = 0;
            if (a.operands[i].type == ARM_OP_REG &&
                vfp_reg_lanes(a.operands[i].reg, first, count))
                bytes += 4 * int64_t(count);
        }
        const bool down = ins.id == ARM_INS_VPUSH || ins.id == ARM_INS_VSTMDB ||
                          ins.id == ARM_INS_VLDMDB;
        return down ? -bytes : bytes;
    }
    if ((ins.id == ARM_INS_STM || ins.id == ARM_INS_STMDB || ins.id == ARM_INS_STMIB ||
         ins.id == ARM_INS_STMDA || ins.id == ARM_INS_LDM || ins.id == ARM_INS_LDMDB ||
         ins.id == ARM_INS_LDMIB || ins.id == ARM_INS_LDMDA) &&
        reg_is(0, ARM_REG_SP) && a.writeback) {
        const int64_t bytes = 4 * int64_t(a.op_count - 1);
        const bool down = ins.id == ARM_INS_STMDB || ins.id == ARM_INS_STMDA ||
                          ins.id == ARM_INS_LDMDB || ins.id == ARM_INS_LDMDA;
        return down ? -bytes : bytes;
    }
    if ((ins.id == ARM_INS_ADD || ins.id == ARM_INS_SUB || ins.id == ARM_INS_ADDW ||
         ins.id == ARM_INS_SUBW) &&
        reg_is(0, ARM_REG_SP)) {
        // add/sub sp, sp, #imm  |  sub sp, #imm (Thumb)  |  sub sp, fp, #imm
        if (a.op_count == 2 && a.operands[1].type == ARM_OP_IMM)
            return ins.id == ARM_INS_ADD ? a.operands[1].imm : -a.operands[1].imm;
        if (a.op_count == 3 && reg_is(1, ARM_REG_SP) &&
            a.operands[2].type == ARM_OP_IMM)
            return (ins.id == ARM_INS_ADD || ins.id == ARM_INS_ADDW)
                       ? a.operands[2].imm
                       : -a.operands[2].imm;
        unknown = true;  // priced by lift_insn against fp_off_ when possible
        return 0;
    }
    if (ins.id == ARM_INS_MOV && reg_is(0, ARM_REG_SP)) {
        unknown = true;  // mov sp, fp is priced in lift_insn
        return 0;
    }
    // Load/store with SP writeback: ldr r0, [sp], #4 / str r0, [sp, #-4]!
    if (a.writeback) {
        for (int i = 0; i < a.op_count; ++i) {
            const cs_arm_op& o = a.operands[i];
            if (o.type == ARM_OP_MEM && o.mem.base == ARM_REG_SP) {
                if (a.post_index) {
                    if (i + 1 < a.op_count && a.operands[i + 1].type == ARM_OP_IMM)
                        return a.operands[i + 1].imm;
                    if (i + 1 < a.op_count && a.operands[i + 1].type == ARM_OP_REG) {
                        unknown = true;
                        return 0;
                    }
                    return o.mem.disp;
                }
                return o.mem.disp;
            }
        }
    }
    return 0;
}

void Arm32Lifter::detect_frame_pointer() {
    has_frame_pointer_ = false;
    fp_off_ = kUnknownSp;
    int64_t sp = 0;
    const size_t n = std::min<size_t>(insns_.size(), 10);
    for (size_t i = 0; i < n; ++i) {
        const cs_insn& ins = *insns_[i];
        if (!ins.detail) break;
        const cs_arm& a = ins.detail->arm;
        auto reg_is = [&](int k, unsigned r) {
            return k < a.op_count && a.operands[k].type == ARM_OP_REG &&
                   a.operands[k].reg == r;
        };
        // add fp, sp, #imm / mov fp, sp
        if ((ins.id == ARM_INS_ADD && reg_is(0, ARM_REG_R11) && reg_is(1, ARM_REG_SP) &&
             a.op_count == 3 && a.operands[2].type == ARM_OP_IMM) ||
            (ins.id == ARM_INS_MOV && reg_is(0, ARM_REG_R11) && reg_is(1, ARM_REG_SP))) {
            const int64_t imm = a.op_count == 3 ? a.operands[2].imm : 0;
            has_frame_pointer_ = true;
            fp_off_ = sp + imm;
            fn_.uses_frame_pointer = true;
            fn_.frame_base_off = fp_off_;
            return;
        }
        bool unknown = false;
        const int64_t d = sp_delta(ins, unknown);
        if (unknown) break;
        sp += d;
        if (is_branch_id(ins.id) || is_call_id(ins.id)) break;
    }
}

void Arm32Lifter::analyse_stack() {
    const size_t nb = fn_.blocks.size();
    sp_in_.assign(nb, kUnknownSp);
    sp_out_.assign(nb, kUnknownSp);
    if (nb == 0) return;
    sp_in_[0] = 0;
    std::map<uint64_t, uint32_t> start_to_block;
    for (size_t i = 0; i < nb; ++i) start_to_block[fn_.blocks[i].start] = uint32_t(i);

    std::vector<std::vector<uint64_t>> succ(nb);
    for (size_t bi = 0; bi < nb; ++bi) {
        int last = -1;
        for (size_t k = 0; k < insn_block_.size(); ++k)
            if (insn_block_[k] == bi) last = int(k);
        if (last < 0) continue;
        const cs_insn& ins = *insns_[last];
        const arm_cc cc = ins.detail ? ins.detail->arm.cc : ARM_CC_AL;
        const bool conditional =
            (cc != ARM_CC_AL && cc != ARM_CC_INVALID) ||
            ins.id == ARM_INS_CBZ || ins.id == ARM_INS_CBNZ;
        uint64_t t = 0;
        if (is_branch_id(ins.id) && branch_target(ins, t)) succ[bi].push_back(t);
        auto jt = jump_tables_.find(ins.address);
        if (jt != jump_tables_.end() && jt->second.ok) {
            for (const auto& c : jt->second.cases) succ[bi].push_back(c.second);
            succ[bi].push_back(jt->second.default_target);
        }
        if (conditional && is_terminator_shape(ins) && need_synth_ret_)
            succ[bi].push_back(synth_ret_addr_);
        const bool unconditional_exit =
            !conditional && (is_terminator_shape(ins) ||
                             (ins.id == ARM_INS_B && !conditional));
        if (!unconditional_exit) succ[bi].push_back(ins.address + ins.size);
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
                const cs_insn& ins = *insns_[k];
                bool u = false;
                const int64_t d = sp_delta(ins, u);
                const arm_cc cc = ins.detail ? ins.detail->arm.cc : ARM_CC_AL;
                if (cc != ARM_CC_AL && cc != ARM_CC_INVALID && d != 0) {
                    // A predicated pop {pc} leaves SP unchanged on the
                    // fallthrough edge; applying its delta there made the
                    // next block read its frame from offset 0 and invent
                    // stack parameters. A predicated SP change that falls
                    // through in-block makes the height genuinely unknown.
                    if (is_terminator_shape(ins)) continue;
                    u = true;
                }
                if (u) {
                    // mov sp, fp / sub sp, fp, #imm restore a known height.
                    const cs_arm& a = ins.detail->arm;
                    if (has_frame_pointer_ && fp_off_ != kUnknownSp &&
                        a.op_count >= 2 && a.operands[1].type == ARM_OP_REG &&
                        a.operands[1].reg == ARM_REG_R11) {
                        sp = fp_off_ + (a.op_count == 3 &&
                                                a.operands[2].type == ARM_OP_IMM
                                            ? (ins.id == ARM_INS_ADD
                                                   ? a.operands[2].imm
                                                   : -a.operands[2].imm)
                                            : 0);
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
            for (uint64_t sa : succ[bi]) {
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

// A conditional float return lands on the synthetic return block, which
// returns r0; materialise the s0/d0 bits into r0/r1 under the predicate
// so the join with any other return path has a defined r0 instead of an
// invented integer parameter.
void Arm32Lifter::note_conditional_return(const Operand& cond) {
    if (!uses_vfp_) return;
    auto sel_assign = [&](uint16_t cell, int lane) {
        Location loc = Location::reg_loc(cell, 4);
        Operand sel = loc_op(
            compute(Op::Select, {cond, loc_op(lane_loc(lane)), loc_op(loc)}, 4));
        assign(loc, sel);
    };
    if (ret_class_ == kRetFloat) {
        sel_assign(arm32::R0, 0);
    } else if (ret_class_ == kRetDouble) {
        sel_assign(arm32::R0, 0);
        sel_assign(arm32::R1, 1);
    }
}

void Arm32Lifter::emit_return() {
    cur_->term = TermKind::Return;
    // AAPCS-VFP return class, inferred from the last write to r0 vs s0/d0
    // (ret_class_): a float result returns its s0 bit pattern, a double
    // result its d0 bits combined, anything else r0. A tail call forwards
    // the call value at full width, which is the float/int bits zero
    // extended or the whole double, as the callee produced it.
    if (uses_vfp_ && ret_class_ == kRetFloat) {
        assign(Location::reg_loc(arm32::R0, 4), loc_op(lane_loc(0)));
        RawStmt& s = emit(RawStmt::Kind::Ret);
        s.width = 4;
        s.srcs.push_back(loc_op(lane_loc(0)));
        return;
    }
    if (uses_vfp_ && ret_class_ == kRetDouble) {
        assign(Location::reg_loc(arm32::R0, 4), loc_op(lane_loc(0)));
        assign(Location::reg_loc(arm32::R1, 4), loc_op(lane_loc(1)));
        Operand v = lanes_read64(0);
        RawStmt& s = emit(RawStmt::Kind::Ret);
        s.width = 8;
        s.srcs.push_back(v);
        return;
    }
    if (uses_vfp_ && ret_class_ == kRetCall) {
        RawStmt& s = emit(RawStmt::Kind::Ret);
        s.width = 8;
        s.srcs.push_back(loc_op(Location::reg_loc(arm32::R0, 8)));
        return;
    }
    RawStmt& s = emit(RawStmt::Kind::Ret);
    s.width = 4;
    // Direct register location, not a snapshot temp: the return value is
    // the register cell itself, which is what type recovery keys on.
    s.srcs.push_back(loc_op(Location::reg_loc(arm32::R0, 4)));
}

// A long-branch thunk (movw r12, #lo; movt r12, #hi; add r12, pc; bx r12,
// or the A32 ldr pc, [pc, #-4]; .word target) forwards every argument
// register unchanged. Calling the thunk by name loses the arguments,
// because the thunk's own recovered signature has none; resolve through
// it to the real target (usually the PLT stub, named by link_blocks).
uint64_t Arm32Lifter::resolve_thunk(uint64_t addr) const {
    for (int hop = 0; hop < 4; ++hop) {
        const uint64_t at = addr & ~uint64_t(1);
        bool resolved = false;
        if (bin_.readable(at, 8) && bin_.read_u32(at) == 0xe51ff004u) {
            addr = bin_.read_u32(at + 4) & ~uint64_t(1);
            resolved = true;
        } else if (const uint8_t* code = bin_.vaddr_to_ptr(at, 12)) {
            DecodedRange seg(Arch::ARM32, code, 12, at | 1, diag_);
            if (seg.count() >= 4) {
                const cs_insn& i0 = seg.insns()[0];
                const cs_insn& i1 = seg.insns()[1];
                const cs_insn& i2 = seg.insns()[2];
                const cs_insn& i3 = seg.insns()[3];
                auto reg_imm = [](const cs_insn& i, unsigned& reg,
                                  int64_t& imm) {
                    if (!i.detail || i.detail->arm.op_count < 2) return false;
                    const cs_arm& a = i.detail->arm;
                    if (a.operands[0].type != ARM_OP_REG ||
                        a.operands[1].type != ARM_OP_IMM)
                        return false;
                    reg = unsigned(a.operands[0].reg);
                    imm = a.operands[1].imm;
                    return true;
                };
                unsigned r0 = 0, r1 = 0;
                int64_t lo = 0, hi = 0;
                if ((i0.id == ARM_INS_MOVW ||
                     (i0.id == ARM_INS_MOV &&
                      std::string(i0.mnemonic).rfind("movw", 0) == 0)) &&
                    i1.id == ARM_INS_MOVT &&
                    reg_imm(i0, r0, lo) && reg_imm(i1, r1, hi) && r0 == r1 &&
                    i2.id == ARM_INS_ADD && i2.detail &&
                    i2.detail->arm.op_count >= 2 &&
                    i2.detail->arm.operands[0].type == ARM_OP_REG &&
                    unsigned(i2.detail->arm.operands[0].reg) == r0 &&
                    i2.detail->arm.operands[1].type == ARM_OP_REG &&
                    i2.detail->arm.operands[1].reg == ARM_REG_PC &&
                    i3.id == ARM_INS_BX && i3.detail &&
                    i3.detail->arm.op_count >= 1 &&
                    i3.detail->arm.operands[0].type == ARM_OP_REG &&
                    unsigned(i3.detail->arm.operands[0].reg) == r0) {
                    const int64_t off =
                        int64_t(int32_t(uint32_t(lo) | (uint32_t(hi) << 16)));
                    addr = uint64_t(int64_t(i2.address + 4) + off) &
                           ~uint64_t(1);
                    resolved = true;
                }
            }
        }
        if (!resolved) break;
    }
    return addr & ~uint64_t(1);
}

bool Arm32Lifter::emit_call(const cs_insn& ins, int64_t cur_sp, bool tail) {
    const cs_arm& a = ins.detail->arm;
    const bool indirect = a.op_count >= 1 && a.operands[0].type == ARM_OP_REG;
    int argc = 0;
    for (size_t i = 0; i < arg_written_.size(); ++i)
        if (arg_written_[i]) argc = int(i) + 1;
    // A tail call forwards this function's own integer parameters even
    // when nothing wrote them since entry.
    if (tail && int_livein_max_ + 1 > argc) argc = int_livein_max_ + 1;
    // AAPCS-VFP float arguments follow the integer ones in the
    // reconstructed signature, one uint32_t bit pattern per s register.
    // Arity inference: an s register written since the last call and not
    // read back is argument setup; s0/s1 may also be forwarded unchanged
    // from this function's own parameters. Scratch use of s2..s15 that is
    // read before the call does not count, which is what keeps a helper
    // call inside a float function from inheriting its temporaries.
    int fp_argc = 0;
    if (uses_vfp_) {
        for (int i = 0; i < 16; ++i) {
            const int st = fp_arg_state_[i];
            const bool candidate =
                st == 1 || (i < 2 && (st == 3 || (st == 2 && i <= livein_s_max_) ||
                                      (st == 0 && i <= livein_s_max_)));
            if (candidate) fp_argc = i + 1;
        }
    }
    // Snapshot the float arguments into fresh temps before the call
    // statement: lane locations are reused temps, and a later call's
    // argument setup must not be resolved against an earlier call's
    // lane versions.
    std::vector<Operand> fp_args;
    for (int i = 0; i < fp_argc; ++i)
        fp_args.push_back(snapshot(loc_op(lane_loc(i))));
    RawStmt& s = emit(RawStmt::Kind::Call);
    s.width = 4;
    s.is_indirect_call = indirect;
    s.has_callee = !indirect;
    if (!indirect && a.op_count >= 1 && a.operands[0].type == ARM_OP_IMM)
        s.callee_addr =
            resolve_thunk(uint64_t(uint32_t(a.operands[0].imm)));
    s.imm = uint64_t(argc + fp_argc);
    for (int i = 0; i < argc; ++i)
        s.srcs.push_back(loc_op(Location::reg_loc(ai_.int_args[size_t(i)], 4)));
    for (const Operand& v : fp_args) s.srcs.push_back(v);
    if (indirect) {
        Operand t;
        if (!read_operand(a.operands[0], t, cur_sp)) return false;
        // A Thumb function pointer carries bit 0; the call target value in
        // the reconstruction is a plain code address.
        s.store_addr = bin_op(Op::And, t, imm_op(~uint64_t(1))).loc;
    }
    s.dst = Location::reg_loc(arm32::R0, 4);
    // AEABI division helpers return two results: quotient in r0, remainder
    // in r1 (__aeabi_idivmod/__aeabi_uidivmod). The generic call model only
    // defines r0, which would leave the remainder register undefined and
    // any loop testing it (gcd) unrecoverable. Model r1 explicitly.
    std::string callee_name;
    if (!indirect) {
        for (const auto& sym : bin_.symbols)
            if ((sym.value & ~uint64_t(1)) == s.callee_addr && !sym.name.empty())
                callee_name = sym.name;
        if (callee_name.empty()) {
            // PLT stub: map stub index to its JUMP_SLOT relocation, using
            // the same two layouts the decompiler recognises.
            const Section* plt = nullptr;
            for (const auto& sec : bin_.sections)
                if (sec.name == ".plt") plt = &sec;
            if (plt) {
                std::vector<const Relocation*> slots;
                for (const auto& r : bin_.relocations)
                    if (r.type == 22 && !r.symbol.empty()) slots.push_back(&r);
                std::sort(slots.begin(), slots.end(),
                          [](const Relocation* x, const Relocation* y) {
                              return x->offset < y->offset;
                          });
                for (auto [hdr, stub] : {std::pair<uint64_t, uint64_t>{32, 16},
                                         std::pair<uint64_t, uint64_t>{20, 12}}) {
                    if (plt->size != hdr + stub * slots.size()) continue;
                    if (s.callee_addr < plt->addr + hdr) continue;
                    uint64_t idx = (s.callee_addr - plt->addr - hdr) / stub;
                    if ((s.callee_addr - plt->addr - hdr) % stub == 0 &&
                        idx < slots.size())
                        callee_name = slots[size_t(idx)]->symbol;
                }
            }
        }
    }
    const bool signed_mod = callee_name == "__aeabi_idivmod";
    const bool unsigned_mod = callee_name == "__aeabi_uidivmod";
    Operand mod_a, mod_b;
    if (signed_mod || unsigned_mod) {
        // Snapshot before the call overwrites r0.
        Location ta = Location::temp_loc(new_temp(), 4);
        Location tb = Location::temp_loc(new_temp(), 4);
        // Insert snapshots ahead of the call statement just emitted.
        RawStmt call_stmt = cur_->stmts.back();
        cur_->stmts.pop_back();
        assign(ta, loc_op(Location::reg_loc(arm32::R0, 4)));
        assign(tb, loc_op(Location::reg_loc(arm32::R1, 4)));
        cur_->stmts.push_back(call_stmt);
        mod_a = loc_op(ta);
        mod_b = loc_op(tb);
    }
    arg_written_.assign(ai_.int_args.size(), false);
    for (int& st : fp_arg_state_) st = 0;
    if (uses_vfp_) {
        // The result arrives in s0 (float) or d0 (double) as well as in
        // the call value: materialise both lanes from it. s1 counts as
        // argument setup for a following call only in a function that
        // uses double, where a forwarded double needs both halves.
        Operand res = loc_op(Location::reg_loc(arm32::R0, 8));
        lane_write(0, loc_op(compute(Op::Cast, {res}, 4)));
        lane_write(1, loc_op(compute(
                          Op::Cast,
                          {bin_op(Op::Shr, res, imm_op(32, 8), 8)}, 4)));
        fp_arg_state_[0] = 1;
        fp_arg_state_[1] = uses_double_ ? 1 : 0;
        ret_class_ = kRetCall;
    }
    if (signed_mod || unsigned_mod) {
        Operand rem = bin_op(signed_mod ? Op::SMod : Op::UMod, mod_a, mod_b);
        Operand guard = bin_op(Op::Eq, mod_b, imm_op(0));
        Operand safe = loc_op(compute(Op::Select, {guard, imm_op(0), rem}, 4));
        reg_write_cell(arm32::R1, safe);
        if (arg_written_.size() > 1) arg_written_[1] = true;
    }
    // Result in r0 counts as argument setup for a following integer call
    // (f(g(x))), but in a VFP function the result is forwarded as s0;
    // counting r0 there shifts the float arguments by one slot.
    if (!arg_written_.empty() && !uses_vfp_) arg_written_[0] = true;
    flags_.valid = false;
    if (!tail) {
        // lr now holds the return address; model it so a later bx lr in a
        // leaf-shaped tail is not mistaken for a return to the caller.
        assign(Location::reg_loc(arm32::LR, 4),
               imm_op(ins.address + ins.size + (thumb_ ? 1 : 0)));
    }
    return true;
}

// ---------------------------------------------------------------------------
// Data processing
// ---------------------------------------------------------------------------

bool Arm32Lifter::lift_data_processing(const cs_insn& ins, int64_t cur_sp) {
    const cs_arm& a = ins.detail->arm;
    const unsigned id = ins.id;
    const std::string mn = ins.mnemonic ? ins.mnemonic : "";
    auto op = [&](int i) -> const cs_arm_op& { return a.operands[i]; };

    // Two-operand Thumb forms (sub sp, #imm handled by stack logic) and
    // three-operand forms share ids; normalise to (dst, lhs, rhs).
    const bool is_test = id == ARM_INS_CMP || id == ARM_INS_CMN || id == ARM_INS_TST ||
                         id == ARM_INS_TEQ;
    const bool is_move = id == ARM_INS_MOV || id == ARM_INS_MOVS || id == ARM_INS_MVN ||
                         id == ARM_INS_MOVW ||
                         id == ARM_INS_MOVT || id == ARM_INS_NEG;
    int dst_i = -1, lhs_i = -1, rhs_i = -1;
    if (is_test) {
        if (a.op_count < 2) return false;
        lhs_i = 0;
        rhs_i = 1;
    } else if (is_move) {
        if (a.op_count < 2) return false;
        dst_i = 0;
        rhs_i = 1;
    } else {
        if (a.op_count < 2) return false;
        dst_i = 0;
        if (a.op_count >= 3) {
            lhs_i = 1;
            rhs_i = 2;
        } else {
            lhs_i = 0;  // Thumb two-operand: dst is also lhs
            rhs_i = 1;
        }
    }

    uint16_t dst_cell = 0;
    if (dst_i >= 0 && (op(dst_i).type != ARM_OP_REG || !map_reg(op(dst_i).reg, dst_cell)))
        return false;

    // Stack-pointer arithmetic is frame bookkeeping, not data, except when
    // the destination is a general register (address of a stack slot).
    if (dst_cell == arm32::SP && dst_i >= 0) return true;  // priced by sp_delta
    if (dst_cell == arm32::PC) return false;               // terminator shape

    Operand lhs, rhs;
    Operand shifter_carry;
    bool has_shifter_carry = false;
    if (lhs_i >= 0) {
        // add/sub Rd, sp, #imm is the address of a stack slot.
        if ((id == ARM_INS_ADD || id == ARM_INS_SUB || id == ARM_INS_ADDW ||
             id == ARM_INS_SUBW) &&
            op(lhs_i).type == ARM_OP_REG && op(lhs_i).reg == ARM_REG_SP &&
            op(rhs_i).type == ARM_OP_IMM && cur_sp != kUnknownSp) {
            const int64_t off = cur_sp + ((id == ARM_INS_ADD || id == ARM_INS_ADDW)
                                              ? op(rhs_i).imm
                                              : -op(rhs_i).imm);
            Operand addr = loc_op(compute_imm(Op::AddrOf, uint64_t(off)));
            return reg_write_cell(dst_cell, addr);
        }
        if (!read_operand(op(lhs_i), lhs, cur_sp)) return false;
    }
    if (id == ARM_INS_MOVW || id == ARM_INS_MOVT) {
        if (op(rhs_i).type != ARM_OP_IMM) return false;
        Operand result;
        if (id == ARM_INS_MOVW) {
            result = imm_op(uint64_t(uint32_t(op(rhs_i).imm)) & 0xffff);
        } else {
            Operand old;
            if (!reg_read_cell(dst_cell, old)) return false;
            Operand lo = bin_op(Op::And, old, imm_op(0xffff));
            result = bin_op(Op::Or, lo,
                            imm_op((uint64_t(uint32_t(op(rhs_i).imm)) & 0xffff) << 16));
        }
        return reg_write_cell(dst_cell, result);
    }
    if (!read_operand(op(rhs_i), rhs, cur_sp)) return false;
    // read_operand already applied the shift; recompute its carry when the
    // instruction updates flags and the operand was shifted. The unshifted
    // value is re-read for the carry bit only.
    if (a.update_flags && op(rhs_i).type == ARM_OP_REG && op(rhs_i).shift.type != ARM_SFT_INVALID) {
        uint16_t c = 0;
        if (map_reg(op(rhs_i).reg, c) && c != arm32::SP && c != arm32::PC) {
            Operand raw = loc_op(Location::reg_loc(c, 4));
            Operand ignored = apply_shift(raw, op(rhs_i), &shifter_carry);
            (void)ignored;
            has_shifter_carry = true;
        }
    }

    Operand result;
    bool flags_done = false;
    auto set_flags_for = [&](FlagState::Kind kind) {
        if (!a.update_flags && !is_test) return;
        flags_done = true;
        switch (kind) {
            case FlagState::Kind::Compare: set_flags_compare(lhs, rhs, result); break;
            case FlagState::Kind::Add: set_flags_add(lhs, rhs, imm_op(0), result); break;
            case FlagState::Kind::Logical:
                set_flags_logical(result, has_shifter_carry ? &shifter_carry : nullptr);
                break;
        }
    };

    switch (id) {
        case ARM_INS_AND: case ARM_INS_TST:
            result = bin_op(Op::And, lhs, rhs); set_flags_for(FlagState::Kind::Logical); break;
        case ARM_INS_EOR: case ARM_INS_TEQ:
            result = bin_op(Op::Xor, lhs, rhs); set_flags_for(FlagState::Kind::Logical); break;
        case ARM_INS_ORR:
            result = bin_op(Op::Or, lhs, rhs); set_flags_for(FlagState::Kind::Logical); break;
        case ARM_INS_ORN:
            result = bin_op(Op::Or, lhs, loc_op(compute(Op::Not, {rhs}, 4)));
            set_flags_for(FlagState::Kind::Logical); break;
        case ARM_INS_BIC:
            result = bin_op(Op::And, lhs, loc_op(compute(Op::Not, {rhs}, 4)));
            set_flags_for(FlagState::Kind::Logical); break;
        case ARM_INS_MOV: case ARM_INS_MOVS:
            result = rhs; set_flags_for(FlagState::Kind::Logical); break;
        case ARM_INS_MVN:
            result = loc_op(compute(Op::Not, {rhs}, 4)); set_flags_for(FlagState::Kind::Logical); break;
        case ARM_INS_NEG:
            result = bin_op(Op::Sub, imm_op(0), rhs);
            if (a.update_flags) {
                Operand zero = imm_op(0);
                Operand save_lhs = lhs;
                lhs = zero;
                set_flags_compare(lhs, rhs, result);
                lhs = save_lhs;
                flags_done = true;
            }
            break;
        case ARM_INS_ADD: case ARM_INS_ADDW: case ARM_INS_CMN:
            result = bin_op(Op::Add, lhs, rhs); set_flags_for(FlagState::Kind::Add); break;
        case ARM_INS_SUB: case ARM_INS_SUBS: case ARM_INS_SUBW: case ARM_INS_CMP:
            result = bin_op(Op::Sub, lhs, rhs); set_flags_for(FlagState::Kind::Compare); break;
        case ARM_INS_RSB:
            result = bin_op(Op::Sub, rhs, lhs);
            if (a.update_flags) {
                std::swap(lhs, rhs);
                set_flags_compare(lhs, rhs, result);
                flags_done = true;
            }
            break;
        case ARM_INS_ADC: {
            Operand carry = carry_operand();
            result = bin_op(Op::Add, bin_op(Op::Add, lhs, rhs), carry);
            if (a.update_flags) {
                set_flags_add(lhs, rhs, carry, result);
                flags_done = true;
            }
            break;
        }
        case ARM_INS_SBC: {
            Operand borrow = bin_op(Op::Sub, imm_op(1), carry_operand());
            result = bin_op(Op::Sub, bin_op(Op::Sub, lhs, rhs), borrow);
            if (a.update_flags) {
                // Carry out of lhs - rhs - borrow, computed in 64 bits.
                Operand l8 = loc_op(compute(Op::Cast, {snapshot(lhs)}, 8));
                Operand r8 = loc_op(compute(Op::Cast, {snapshot(rhs)}, 8));
                Operand b8 = loc_op(compute(Op::Cast, {snapshot(borrow)}, 8));
                Operand diff8 = bin_op(Op::Sub, bin_op(Op::Sub, l8, r8, 8), b8, 8);
                set_flags_compare(lhs, rhs, result);
                flags_.carry_override = bin_op(
                    Op::Eq,
                    bin_op(Op::And, bin_op(Op::Shr, diff8, imm_op(63), 8),
                           imm_op(1, 8), 8),
                    imm_op(0, 8), 8);
                flags_.has_carry_override = true;
                flags_done = true;
            }
            break;
        }
        case ARM_INS_RSC: {
            Operand borrow = bin_op(Op::Sub, imm_op(1), carry_operand());
            result = bin_op(Op::Sub, bin_op(Op::Sub, rhs, lhs), borrow);
            if (a.update_flags) {
                std::swap(lhs, rhs);
                set_flags_compare(lhs, rhs, result);
                flags_done = true;
            }
            break;
        }
        default:
            return false;
    }
    (void)flags_done;
    (void)mn;
    if (is_test) return true;
    return reg_write_cell(dst_cell, result);
}

// ---------------------------------------------------------------------------
// Loads and stores
// ---------------------------------------------------------------------------

bool Arm32Lifter::lift_load_store(const cs_insn& ins, int64_t& cur_sp) {
    const cs_arm& a = ins.detail->arm;
    const unsigned id = ins.id;
    auto op = [&](int i) -> const cs_arm_op& { return a.operands[i]; };

    uint8_t width = 4;
    bool sign_extend = false;
    bool is_load = false;
    switch (id) {
        case ARM_INS_LDR: case ARM_INS_LDREX: case ARM_INS_LDA: is_load = true; break;
        case ARM_INS_LDRB: case ARM_INS_LDREXB: case ARM_INS_LDAB:
            is_load = true; width = 1; break;
        case ARM_INS_LDRH: case ARM_INS_LDREXH: case ARM_INS_LDAH:
            is_load = true; width = 2; break;
        case ARM_INS_LDRSB: is_load = true; width = 1; sign_extend = true; break;
        case ARM_INS_LDRSH: is_load = true; width = 2; sign_extend = true; break;
        case ARM_INS_STR: case ARM_INS_STL: break;
        case ARM_INS_STRB: case ARM_INS_STLB: width = 1; break;
        case ARM_INS_STRH: case ARM_INS_STLH: width = 2; break;
        case ARM_INS_LDRD: case ARM_INS_STRD: width = 4; break;  // pair, handled below
        case ARM_INS_STREX: case ARM_INS_STLEX: break;
        case ARM_INS_STREXB: case ARM_INS_STLEXB: width = 1; break;
        case ARM_INS_STREXH: case ARM_INS_STLEXH: width = 2; break;
        default: return false;
    }
    const bool is_pair = id == ARM_INS_LDRD || id == ARM_INS_STRD;
    const bool is_exclusive_store =
        id == ARM_INS_STREX || id == ARM_INS_STREXB || id == ARM_INS_STREXH ||
        id == ARM_INS_STLEX || id == ARM_INS_STLEXB || id == ARM_INS_STLEXH;

    // Operand layout: [Rd, mem] / [Rd, Rt2, mem] (pair) / [status, Rt, mem]
    // (exclusive store). A post-index offset follows the memory operand.
    int mem_i = -1;
    for (int i = 0; i < a.op_count; ++i)
        if (op(i).type == ARM_OP_MEM) mem_i = i;
    if (mem_i < 0) return false;
    MemRef m = resolve_mem(op(mem_i), cur_sp);
    if (!m.ok) return false;

    // Writeback amount, applied after the access for post-index forms.
    auto apply_writeback = [&]() -> bool {
        if (!a.writeback) return true;
        const auto& mem = op(mem_i).mem;
        uint16_t base_cell = 0;
        if (mem.base == ARM_REG_INVALID || !map_reg(mem.base, base_cell)) return true;
        if (base_cell == arm32::SP) {
            bool unknown = false;
            cur_sp += sp_delta(ins, unknown);
            if (unknown) cur_sp = kUnknownSp;
            return true;
        }
        Operand base;
        if (!reg_read_cell(base_cell, base)) return false;
        Operand delta;
        if (a.post_index && mem_i + 1 < a.op_count) {
            if (!read_operand(op(mem_i + 1), delta, cur_sp)) return false;
            if (op(mem_i + 1).subtracted) delta = bin_op(Op::Sub, imm_op(0), delta);
        } else if (mem.index != ARM_REG_INVALID) {
            uint16_t idx_cell = 0;
            if (!map_reg(mem.index, idx_cell)) return false;
            if (!reg_read_cell(idx_cell, delta)) return false;
            delta = apply_shift(delta, op(mem_i), nullptr);
            if (op(mem_i).subtracted) delta = bin_op(Op::Sub, imm_op(0), delta);
        } else {
            delta = imm_op(uint64_t(uint32_t(mem.disp)));
        }
        return reg_write_cell(base_cell, bin_op(Op::Add, base, delta));
    };

    if (is_pair) {
        if (a.op_count < 3) return false;
        uint16_t c0 = 0, c1 = 0;
        if (!map_reg(op(0).reg, c0) || !map_reg(op(1).reg, c1)) return false;
        MemRef m2 = m;
        if (m.direct) {
            m2.loc = Location::stack_loc(m.loc.stack_off + 4, 4);
        } else if (m.addr_is_const) {
            m2.addr_const += 4;
            m2.loc = const_loc(m2.addr_const);
        } else {
            m2.loc = bin_op(Op::Add, loc_op(m.loc), imm_op(4)).loc;
        }
        if (id == ARM_INS_LDRD) {
            Operand v0, v1;
            if (!load_from(m, 4, false, v0) || !load_from(m2, 4, false, v1)) return false;
            if (!reg_write_cell(c0, v0) || !reg_write_cell(c1, v1)) return false;
        } else {
            Operand v0, v1;
            if (!reg_read_cell(c0, v0) || !reg_read_cell(c1, v1)) return false;
            if (!store_to(m, v0, 4) || !store_to(m2, v1, 4)) return false;
        }
        return apply_writeback();
    }

    if (is_exclusive_store) {
        // Modelled as a plain store that always succeeds (status 0). The
        // exclusive monitor is not modelled; atomicity is not preserved.
        if (a.op_count < 3) return false;
        uint16_t status_cell = 0, src_cell = 0;
        if (!map_reg(op(0).reg, status_cell) || !map_reg(op(1).reg, src_cell))
            return false;
        Operand v;
        if (!reg_read_cell(src_cell, v)) return false;
        if (!store_to(m, v, width)) return false;
        mark_incomplete("exclusive store modelled as plain store (status always 0)",
                        here());
        return reg_write_cell(status_cell, imm_op(0));
    }

    uint16_t cell = 0;
    if (op(0).type != ARM_OP_REG || !map_reg(op(0).reg, cell)) return false;
    if (is_load) {
        if (cell == arm32::PC) return false;  // terminator shape
        Operand v;
        if (!load_from(m, width, sign_extend, v)) return false;
        if (!reg_write_cell(cell, v)) return false;
    } else {
        Operand v;
        if (cell == arm32::PC) {
            v = imm_op(pc_value());
        } else if (!reg_read_cell(cell, v)) {
            return false;
        }
        if (!store_to(m, v, width)) return false;
    }
    return apply_writeback();
}

bool Arm32Lifter::lift_multi(const cs_insn& ins, int64_t& cur_sp, bool& terminates) {
    const cs_arm& a = ins.detail->arm;
    const unsigned id = ins.id;
    const bool is_push = id == ARM_INS_PUSH;
    const bool is_pop = id == ARM_INS_POP;
    const bool is_load = is_pop || id == ARM_INS_LDM || id == ARM_INS_LDMDB ||
                         id == ARM_INS_LDMIB || id == ARM_INS_LDMDA;
    // Addressing mode: IA (up, from base), IB (up, base+4), DA (down, ends
    // at base), DB (down, ends below base). PUSH is STMDB sp!, POP LDMIA sp!.
    enum Mode { IA, IB, DA, DB } mode = IA;
    if (is_push || id == ARM_INS_STMDB || id == ARM_INS_LDMDB) mode = DB;
    if (id == ARM_INS_STMIB || id == ARM_INS_LDMIB) mode = IB;
    if (id == ARM_INS_STMDA || id == ARM_INS_LDMDA) mode = DA;

    int first_reg = 0;
    uint16_t base_cell = arm32::SP;
    bool base_is_sp = is_push || is_pop;
    if (!is_push && !is_pop) {
        if (a.op_count < 2 || a.operands[0].type != ARM_OP_REG ||
            !map_reg(a.operands[0].reg, base_cell))
            return false;
        base_is_sp = base_cell == arm32::SP;
        first_reg = 1;
    }
    std::vector<uint16_t> regs;
    for (int i = first_reg; i < a.op_count; ++i) {
        if (a.operands[i].type != ARM_OP_REG) continue;
        uint16_t c = 0;
        if (!map_reg(a.operands[i].reg, c)) return false;
        regs.push_back(c);
    }
    if (regs.empty()) return false;
    const int64_t bytes = 4 * int64_t(regs.size());
    // Offset of the lowest-addressed slot relative to the base value.
    const int64_t start_off = (mode == IA) ? 0 : (mode == IB) ? 4
                              : (mode == DA) ? -(bytes - 4)
                                             : -bytes;

    const bool stack_direct = base_is_sp && cur_sp != kUnknownSp;
    Operand base_addr;
    if (!stack_direct) {
        if (base_is_sp) {
            mark_incomplete("stack transfer with unknown stack height", here());
            return false;
        }
        if (!reg_read_cell(base_cell, base_addr)) return false;
    }
    auto slot = [&](size_t i) -> MemRef {
        MemRef m;
        m.ok = true;
        if (stack_direct) {
            m.direct = true;
            m.loc = Location::stack_loc(cur_sp + start_off + 4 * int64_t(i), 4);
        } else {
            m.loc = bin_op(Op::Add, base_addr,
                           imm_op(uint64_t(uint32_t(start_off + 4 * int64_t(i)))))
                        .loc;
        }
        return m;
    };

    bool returns = false;
    if (is_load) {
        for (size_t i = 0; i < regs.size(); ++i) {
            if (regs[i] == arm32::PC) {
                returns = true;
                continue;
            }
            Operand v;
            if (!load_from(slot(i), 4, false, v)) return false;
            if (!reg_write_cell(regs[i], v)) return false;
        }
    } else {
        for (size_t i = 0; i < regs.size(); ++i) {
            Operand v;
            if (regs[i] == arm32::PC) {
                v = imm_op(pc_value());
            } else if (!reg_read_cell(regs[i], v)) {
                return false;
            }
            if (!store_to(slot(i), v, 4)) return false;
        }
    }
    // Writeback: PUSH/POP always; LDM/STM when Capstone says so.
    if ((is_push || is_pop || a.writeback) && base_is_sp && cur_sp != kUnknownSp) {
        cur_sp += (mode == IA || mode == IB) ? bytes : -bytes;
    } else if (a.writeback && !base_is_sp) {
        const int64_t delta = (mode == IA || mode == IB) ? bytes : -bytes;
        if (!reg_write_cell(base_cell,
                            bin_op(Op::Add, base_addr, imm_op(uint64_t(uint32_t(delta))))))
            return false;
    }
    if (returns) {
        terminates = true;
        emit_return();
    }
    return true;
}

// ---------------------------------------------------------------------------
// VFP scalar and basic NEON
// ---------------------------------------------------------------------------

bool Arm32Lifter::lift_vfp_neon(const cs_insn& ins, int64_t& cur_sp) {
    const cs_arm& a = ins.detail->arm;
    const unsigned id = ins.id;
    const std::string mn = ins.mnemonic ? ins.mnemonic : "";
    auto op = [&](int i) -> const cs_arm_op& { return a.operands[i]; };
    auto lanes_of = [&](int i, int& first, int& count) -> bool {
        return i < a.op_count && op(i).type == ARM_OP_REG &&
               vfp_reg_lanes(op(i).reg, first, count);
    };
    auto gpr_of = [&](int i, uint16_t& cell) -> bool {
        return i < a.op_count && op(i).type == ARM_OP_REG &&
               map_reg(op(i).reg, cell);
    };
    auto read_scalar = [&](int first, int count) -> Operand {
        return count == 1 ? lane_read(first) : lanes_read64(first);
    };
    auto write_scalar = [&](int first, int count, const Operand& v) {
        if (count == 1) lane_write(first, v);
        else lanes_write64(first, v);
        if (first == 0) ret_class_ = count == 1 ? kRetFloat : kRetDouble;
    };
    auto const_bits = [&](bool single, double v) -> Operand {
        if (single) {
            float f = float(v);
            uint32_t u = 0;
            std::memcpy(&u, &f, 4);
            return imm_op(u, 8);
        }
        uint64_t u = 0;
        std::memcpy(&u, &v, 8);
        return imm_op(u, 8);
    };
    auto fp_arith = [&](const char* name, const Operand& x, const Operand& y,
                        bool single) -> Operand {
        return loc_op(intrinsic_value(
            std::string("binoryx_") + name + (single ? "ss" : "sd"), {x, y}));
    };
    auto select_op = [&](const Operand& c, const Operand& x,
                         const Operand& y) -> Operand {
        return loc_op(compute(Op::Select, {c, x, y}, 8));
    };
    // Element size / signedness from Capstone's vector_data.
    int esize = 0;
    bool esigned = false;
    switch (a.vector_data) {
        case ARM_VECTORDATA_I8: case ARM_VECTORDATA_P8: esize = 1; break;
        case ARM_VECTORDATA_S8: esize = 1; esigned = true; break;
        case ARM_VECTORDATA_U8: esize = 1; break;
        case ARM_VECTORDATA_I16: esize = 2; break;
        case ARM_VECTORDATA_S16: esize = 2; esigned = true; break;
        case ARM_VECTORDATA_U16: esize = 2; break;
        case ARM_VECTORDATA_I32: esize = 4; break;
        case ARM_VECTORDATA_S32: esize = 4; esigned = true; break;
        case ARM_VECTORDATA_U32: esize = 4; break;
        case ARM_VECTORDATA_I64: esize = 8; break;
        case ARM_VECTORDATA_S64: esize = 8; esigned = true; break;
        case ARM_VECTORDATA_U64: esize = 8; break;
        case ARM_VECTORDATA_F32: esize = 4; break;
        case ARM_VECTORDATA_F64: esize = 8; break;
        default: break;
    }
    const bool is_f32 = a.vector_data == ARM_VECTORDATA_F32;
    const bool is_f64 = a.vector_data == ARM_VECTORDATA_F64;

    // Lane-wise integer binary op through the shared binoryx_v*_<esize>
    // helpers, two cells (one 64-bit chunk) at a time. Results are all
    // computed before any destination lane is written (dst may alias src).
    auto lane_binary = [&](int dst_first, int count, int a_first, int b_first,
                           const std::string& kind) {
        std::vector<Operand> results;
        for (int start = 0; start < count; start += 2) {
            Operand x = start + 1 < count ? lanes_read64(a_first + start)
                                          : lane_read(a_first + start);
            Operand y = start + 1 < count ? lanes_read64(b_first + start)
                                          : lane_read(b_first + start);
            Operand r = loc_op(intrinsic_value(
                "binoryx_" + kind + "_" + std::to_string(esize), {x, y}));
            results.push_back(loc_op(compute(Op::Cast, {r}, 4)));
            if (start + 1 < count)
                results.push_back(loc_op(compute(
                    Op::Cast, {bin_op(Op::Shr, r, imm_op(32, 8), 8)}, 4)));
        }
        for (int i = 0; i < count; ++i)
            lane_write(dst_first + i, results[size_t(i)]);
    };
    auto lane_unary = [&](int dst_first, int count, int a_first,
                          const std::string& kind) {
        std::vector<Operand> results;
        for (int start = 0; start < count; start += 2) {
            Operand x = start + 1 < count ? lanes_read64(a_first + start)
                                          : lane_read(a_first + start);
            Operand r = loc_op(intrinsic_value(
                "binoryx_" + kind + "_" + std::to_string(esize), {x}));
            results.push_back(loc_op(compute(Op::Cast, {r}, 4)));
            if (start + 1 < count)
                results.push_back(loc_op(compute(
                    Op::Cast, {bin_op(Op::Shr, r, imm_op(32, 8), 8)}, 4)));
        }
        for (int i = 0; i < count; ++i)
            lane_write(dst_first + i, results[size_t(i)]);
    };
    // Per-lane map for operations with no helper (integer vabs/vmax/vmin):
    // extract each lane, transform, insert. esize <= 4.
    auto lane_extract = [&](const Operand& cell, int idx) -> Operand {
        Operand v = bin_op(Op::Shr, cell, imm_op(unsigned(idx * esize * 8)));
        const uint64_t mask = esize >= 4 ? 0xffffffffull
                                         : ((1ull << (esize * 8)) - 1);
        v = bin_op(Op::And, v, imm_op(mask));
        if (esigned && esize < 4) {
            v = loc_op(compute(Op::Cast, {v}, uint8_t(esize)));
            v = loc_op(compute(Op::Cast, {v}, 4, true));
        }
        return v;
    };
    auto lane_map_binary = [&](int dst_first, int count, int a_first,
                               int b_first, int mode) {
        // mode: 0 = max, 1 = min (signedness from esigned)
        std::vector<Operand> results;
        const uint64_t mask = esize >= 4 ? 0xffffffffull
                                         : ((1ull << (esize * 8)) - 1);
        for (int i = 0; i < count; ++i) {
            Operand ca = lane_read(a_first + i);
            Operand cb = lane_read(b_first + i);
            Operand r = imm_op(0);
            for (int lane = 0; lane < 4 / esize; ++lane) {
                Operand x = lane_extract(ca, lane);
                Operand y = lane_extract(cb, lane);
                Operand cond = bin_op(esigned ? Op::Lt : Op::ULt,
                                      mode == 0 ? y : x, mode == 0 ? x : y,
                                      4, esigned);
                Operand sel = loc_op(compute(Op::Select, {cond, x, y}, 4));
                // Pack as an unsigned bit pattern multiplied into place:
                // codegen renders a width-4 Shl as a signed shift, which
                // is UB when the top bit lands in the sign position
                // (vmovn/vmax trapped under UBSan); Mul wraps definedly,
                // as in lanes_read64.
                Operand bits = loc_op(compute(
                    Op::Cast, {bin_op(Op::And, sel, imm_op(mask))}, 4));
                Operand part = bin_op(
                    Op::Mul, bits,
                    imm_op(1ull << unsigned(lane * esize * 8)));
                r = bin_op(Op::Or, r, part);
            }
            results.push_back(r);
        }
        for (int i = 0; i < count; ++i)
            lane_write(dst_first + i, results[size_t(i)]);
    };
    // Memory transfer of `count` lanes at a memory operand.
    auto mem_offset = [&](const MemRef& m, int64_t off) -> MemRef {
        MemRef r = m;
        if (off == 0) return r;
        if (m.direct) {
            r.loc = Location::stack_loc(m.loc.stack_off + off, 4);
        } else if (m.addr_is_const) {
            r.addr_const += uint64_t(off);
            r.loc = const_loc(r.addr_const);
        } else {
            r.loc = bin_op(Op::Add, loc_op(m.loc),
                           imm_op(uint64_t(uint32_t(off))))
                        .loc;
        }
        return r;
    };
    auto load_lanes_mem = [&](int mem_i, int first, int count) -> bool {
        MemRef m = resolve_mem(op(mem_i), cur_sp);
        if (!m.ok) return false;
        std::vector<Operand> vals;
        for (int i = 0; i < count; ++i) {
            Operand v;
            if (!load_from(mem_offset(m, 4 * int64_t(i)), 4, false, v))
                return false;
            vals.push_back(v);
        }
        for (int i = 0; i < count; ++i) lane_write(first + i, vals[size_t(i)]);
        return true;
    };
    auto store_lanes_mem = [&](int mem_i, int first, int count) -> bool {
        MemRef m = resolve_mem(op(mem_i), cur_sp);
        if (!m.ok) return false;
        std::vector<Operand> vals;
        for (int i = 0; i < count; ++i) vals.push_back(lane_read(first + i));
        for (int i = 0; i < count; ++i)
            if (!store_to(mem_offset(m, 4 * int64_t(i)), vals[size_t(i)], 4))
                return false;
        return true;
    };

    int df = 0, dc = 0, af = 0, ac = 0, bf = 0, bc = 0;

    // ---- NEON widening / narrowing / long operations ------------------------
    // Element-wise on the 32-bit lane cells: read every source element
    // (sign/zero-extended to a 32-bit value) before writing any
    // destination cell, so dst may alias a source. A32 long/widening
    // forms cap the wide element at 32 bits, so 32-bit wrap arithmetic
    // is exact. Saturating narrowing (vqmovn/vqmovun) clamps with
    // Select; the rounding narrowing forms add the rounding bit before
    // the shift, as the architecture specifies.
    {
        auto elem_read = [&](int first, int count, int sz,
                             bool sign) -> std::vector<Operand> {
            std::vector<Operand> vals;
            const uint64_t mask =
                sz >= 4 ? 0xffffffffull : ((1ull << (sz * 8)) - 1);
            for (int i = 0; i < count; ++i) {
                Operand cell = lane_read(first + i);
                for (int e = 0; e < 4 / sz; ++e) {
                    Operand v = bin_op(Op::Shr, cell,
                                       imm_op(unsigned(e * sz * 8)));
                    v = bin_op(Op::And, v, imm_op(mask));
                    if (sign && sz < 4) {
                        v = loc_op(compute(Op::Cast, {v}, uint8_t(sz)));
                        v = loc_op(compute(Op::Cast, {v}, 4, true));
                    }
                    vals.push_back(v);
                }
            }
            return vals;
        };
        auto pack_write = [&](int first, int count, int sz,
                              const std::vector<Operand>& vals) {
            const uint64_t mask =
                sz >= 4 ? 0xffffffffull : ((1ull << (sz * 8)) - 1);
            std::vector<Operand> cells;
            for (int i = 0; i < count; ++i) {
                Operand r = imm_op(0);
                for (int e = 0; e < 4 / sz; ++e) {
                    // Unsigned bit pattern multiplied into place, as in
                    // lane_map_binary (signed-shift UB otherwise).
                    Operand bits = loc_op(compute(
                        Op::Cast,
                        {bin_op(Op::And, vals[size_t(i * (4 / sz) + e)],
                                imm_op(mask))},
                        4));
                    Operand part = bin_op(
                        Op::Mul, bits, imm_op(1ull << unsigned(e * sz * 8)));
                    r = bin_op(Op::Or, r, part);
                }
                cells.push_back(r);
            }
            for (int i = 0; i < count; ++i)
                lane_write(first + i, cells[size_t(i)]);
        };
        auto clamp_to = [&](Operand v, int64_t lo, int64_t hi) -> Operand {
            // Signed clamp via sign-bit flip + unsigned compares: a
            // negative immediate bound renders as a hex literal and
            // turns the C comparison unsigned (measured: vqmovn.s16
            // clamped every positive lane to -128), while the flipped
            // form has only positive bounds.
            Operand flip = bin_op(Op::Xor, v, imm_op(0x80000000ull));
            Operand c_lo = bin_op(
                Op::ULt, flip,
                imm_op(uint64_t(uint32_t(lo)) ^ 0x80000000ull));
            v = select_op(c_lo, imm_op(uint64_t(uint32_t(lo))), v);
            v = loc_op(compute(Op::Cast, {v}, 4));
            flip = bin_op(Op::Xor, v, imm_op(0x80000000ull));
            Operand c_hi = bin_op(
                Op::ULt, imm_op(uint64_t(uint32_t(hi)) ^ 0x80000000ull),
                flip);
            v = select_op(c_hi, imm_op(uint64_t(uint32_t(hi))), v);
            return loc_op(compute(Op::Cast, {v}, 4));
        };
        const bool widen1 = id == ARM_INS_VMOVL || id == ARM_INS_VSHLL ||
                            id == ARM_INS_VPADAL;
        const bool narrow1 = id == ARM_INS_VMOVN || id == ARM_INS_VQMOVN ||
                             id == ARM_INS_VQMOVUN;
        const bool long2 = id == ARM_INS_VADDL || id == ARM_INS_VSUBL ||
                           id == ARM_INS_VMULL || id == ARM_INS_VABDL;
        const bool longacc = id == ARM_INS_VMLAL || id == ARM_INS_VMLSL ||
                             id == ARM_INS_VABAL;
        const bool wide2 = id == ARM_INS_VADDW || id == ARM_INS_VSUBW;
        const bool narrowhn = id == ARM_INS_VADDHN || id == ARM_INS_VSUBHN ||
                              id == ARM_INS_VRADDHN ||
                              id == ARM_INS_VRSUBHN;
        if (widen1 || narrow1 || long2 || longacc || wide2 || narrowhn) {
            // esize is the narrow element for widening/long forms and
            // the wide (source) element for narrowing forms, which is
            // how Capstone reports the mnemonic suffix in both cases.
            if (esize == 0 || esize > 4 || is_f32 || is_f64 ||
                a.vector_data == ARM_VECTORDATA_P8)
                return false;  // vmull.p8 is polynomial, not integer
            if (!lanes_of(0, df, dc) || !lanes_of(1, af, ac)) return false;
            if (widen1) {
                if (esize > 2) return false;
                if (id == ARM_INS_VPADAL) {
                    // vpadal: D dst (accumulator), D src; dst elements
                    // are pairwise sums of sign/zero-extended src elems.
                    if (dc != 2 || ac != 2) return false;
                    std::vector<Operand> va =
                        elem_read(af, ac, esize, esigned);
                    std::vector<Operand> acc =
                        elem_read(df, dc, esize * 2, false);
                    std::vector<Operand> r;
                    for (size_t i = 0; i < acc.size(); ++i)
                        r.push_back(bin_op(
                            Op::Add, acc[i],
                            bin_op(Op::Add, va[2 * i], va[2 * i + 1])));
                    pack_write(df, dc, esize * 2, r);
                    return true;
                }
                // vmovl/vshll: Q dst (dc=4 cells), D src. (In A32 the
                // vshll shift is fixed at the element size; any imm the
                // decoder reports is honoured as written.)
                if (dc != 4 || ac != 2) return false;
                std::vector<Operand> va = elem_read(af, ac, esize, esigned);
                std::vector<Operand> r;
                if (id == ARM_INS_VMOVL) {
                    r = va;
                } else {  // vshll
                    if (a.op_count < 3 || op(2).type != ARM_OP_IMM)
                        return false;
                    const int64_t sh = op(2).imm;
                    if (sh < 0 || sh > esize * 8) return false;
                    for (Operand v : va)
                        r.push_back(bin_op(Op::Shl, v, imm_op(unsigned(sh))));
                }
                pack_write(df, dc, esize * 2, r);
                return true;
            }
            if (narrow1) {
                // vmovn/vqmovn/vqmovun: D dst, Q src, esize = src elem.
                if (dc != 2 || ac != 4 || esize < 2) return false;
                const int dsz = esize / 2;
                const bool src_signed = esigned || id == ARM_INS_VQMOVUN;
                std::vector<Operand> va =
                    elem_read(af, ac, esize, src_signed);
                std::vector<Operand> r;
                for (Operand v : va) {
                    if (id == ARM_INS_VQMOVN) {
                        const int64_t hi = (1ll << (dsz * 8 - 1)) - 1;
                        const int64_t lo = esigned ? -hi - 1 : 0;
                        const int64_t top = esigned ? hi
                                                    : (1ll << (dsz * 8)) - 1;
                        (void)hi;
                        r.push_back(clamp_to(v, lo, top));
                    } else if (id == ARM_INS_VQMOVUN) {
                        r.push_back(clamp_to(v, 0, (1ll << (dsz * 8)) - 1));
                    } else {
                        r.push_back(v);  // vmovn truncates in pack_write
                    }
                }
                pack_write(df, dc, dsz, r);
                return true;
            }
            if (narrowhn) {
                // vaddhn etc: D dst, Q+Q src, esize = src elem,
                // dst elem = esize/2, taken from the high half.
                if (dc != 2 || ac != 4 || esize < 2 ||
                    !lanes_of(2, bf, bc) || bc != 4)
                    return false;
                const bool rounding = id == ARM_INS_VRADDHN ||
                                      id == ARM_INS_VRSUBHN;
                std::vector<Operand> va = elem_read(af, ac, esize, false);
                std::vector<Operand> vb = elem_read(bf, bc, esize, false);
                std::vector<Operand> r;
                for (size_t i = 0; i < va.size(); ++i) {
                    Operand v = bin_op(
                        (id == ARM_INS_VADDHN || id == ARM_INS_VRADDHN)
                            ? Op::Add
                            : Op::Sub,
                        va[i], vb[i]);
                    if (rounding)
                        v = bin_op(Op::Add, v,
                                   imm_op(1ull << (esize * 4 - 1)));
                    r.push_back(bin_op(Op::Shr, v, imm_op(unsigned(esize * 4))));
                }
                pack_write(df, dc, esize / 2, r);
                return true;
            }
            // long2 / longacc / wide2: Q dst; narrow src(s) are D.
            if (dc != 4 || esize > 2 || !lanes_of(2, bf, bc))
                return false;
            if (wide2) {
                if (ac != 4 || bc != 2) return false;
                std::vector<Operand> va =
                    elem_read(af, ac, esize * 2, false);
                std::vector<Operand> vb = elem_read(bf, bc, esize, esigned);
                std::vector<Operand> r;
                for (size_t i = 0; i < va.size(); ++i)
                    r.push_back(bin_op(id == ARM_INS_VADDW ? Op::Add
                                                           : Op::Sub,
                                       va[i], vb[i]));
                pack_write(df, dc, esize * 2, r);
                return true;
            }
            if (ac != 2 || bc != 2) return false;
            std::vector<Operand> va = elem_read(af, ac, esize, esigned);
            std::vector<Operand> vb = elem_read(bf, bc, esize, esigned);
            std::vector<Operand> r;
            for (size_t i = 0; i < va.size(); ++i) {
                Operand v;
                switch (id) {
                    case ARM_INS_VADDL:
                        v = bin_op(Op::Add, va[i], vb[i]);
                        break;
                    case ARM_INS_VSUBL:
                        v = bin_op(Op::Sub, va[i], vb[i]);
                        break;
                    case ARM_INS_VMULL:
                    case ARM_INS_VMLAL:
                    case ARM_INS_VMLSL:
                        v = bin_op(Op::Mul, va[i], vb[i]);
                        break;
                    default: {  // vabdl / vabal: |a-b|, signed domain
                        Operand d = bin_op(Op::Sub, va[i], vb[i]);
                        Operand neg = bin_op(Op::Sub, imm_op(0), d);
                        Operand c = bin_op(Op::Lt, d, imm_op(0), 4, true);
                        v = loc_op(compute(
                            Op::Cast, {select_op(c, neg, d)}, 4));
                        break;
                    }
                }
                r.push_back(v);
            }
            if (longacc) {
                std::vector<Operand> acc =
                    elem_read(df, dc, esize * 2, false);
                for (size_t i = 0; i < r.size(); ++i)
                    r[i] = bin_op(id == ARM_INS_VMLSL ? Op::Sub : Op::Add,
                                  acc[i], r[i]);
            }
            pack_write(df, dc, esize * 2, r);
            return true;
        }
    }

    // ---- scalar arithmetic and NEON lane arithmetic -------------------------
    if (id == ARM_INS_VADD || id == ARM_INS_VSUB || id == ARM_INS_VMUL ||
        id == ARM_INS_VDIV) {
        if (a.op_count < 3 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac) ||
            !lanes_of(2, bf, bc) || ac != dc || bc != dc)
            return false;
        const char* name = id == ARM_INS_VADD ? "add"
                           : id == ARM_INS_VSUB ? "sub"
                           : id == ARM_INS_VMUL ? "mul"
                                                : "div";
        if ((is_f32 && dc == 1) || (is_f64 && dc == 2)) {
            Operand x = read_scalar(af, dc), y = read_scalar(bf, dc);
            write_scalar(df, dc, fp_arith(name, x, y, is_f32));
            return true;
        }
        if (is_f32) {  // NEON f32 vector
            std::vector<Operand> results;
            for (int i = 0; i < dc; ++i)
                results.push_back(fp_arith(name, lane_read(af + i),
                                           lane_read(bf + i), true));
            for (int i = 0; i < dc; ++i) lane_write(df + i, results[size_t(i)]);
            return true;
        }
        if (esize == 0 || id == ARM_INS_VDIV) return false;
        lane_binary(df, dc, af, bf, std::string("v") + name);
        return true;
    }
    if (id == ARM_INS_VMLA || id == ARM_INS_VMLS || id == ARM_INS_VNMLA ||
        id == ARM_INS_VNMLS || id == ARM_INS_VNMUL) {
        if (a.op_count < 3 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac) ||
            !lanes_of(2, bf, bc) || ac != dc || bc != dc)
            return false;
        if ((is_f32 && dc == 1) || (is_f64 && dc == 2)) {
            const bool single = is_f32;
            Operand acc = read_scalar(df, dc);
            Operand x = read_scalar(af, dc), y = read_scalar(bf, dc);
            Operand prod = fp_arith("mul", x, y, single);
            Operand r;
            switch (id) {
                case ARM_INS_VMLA: r = fp_arith("add", acc, prod, single); break;
                case ARM_INS_VMLS: r = fp_arith("sub", acc, prod, single); break;
                // VNMLA: -(acc + x*y); VNMLS: -acc + x*y; VNMUL: -(x*y).
                case ARM_INS_VNMLS:
                    // -acc + prod, with the negation as a sign flip: a
                    // NaN accumulator's sign flips too, which the
                    // algebraically equal prod-acc does not reproduce.
                    r = fp_arith("add",
                                 bin_op(Op::Xor, acc,
                                        imm_op(single ? 0x80000000ull
                                                      : 0x8000000000000000ull,
                                               8),
                                        8),
                                 prod, single);
                    break;
                case ARM_INS_VNMUL:
                    r = bin_op(Op::Xor, prod,
                               imm_op(single ? 0x80000000ull
                                             : 0x8000000000000000ull, 8),
                               8);
                    break;
                default:  // VNMLA
                    r = bin_op(Op::Xor, fp_arith("add", acc, prod, single),
                               imm_op(single ? 0x80000000ull
                                             : 0x8000000000000000ull, 8),
                               8);
                    break;
            }
            write_scalar(df, dc, r);
            return true;
        }
        if (id == ARM_INS_VNMLA || id == ARM_INS_VNMLS ||
            id == ARM_INS_VNMUL)
            return false;  // no NEON form
        if (is_f32) {
            std::vector<Operand> results;
            for (int i = 0; i < dc; ++i) {
                Operand acc = lane_read(df + i);
                Operand prod = fp_arith("mul", lane_read(af + i),
                                        lane_read(bf + i), true);
                results.push_back(fp_arith(
                    id == ARM_INS_VMLA ? "add" : "sub", acc, prod, true));
            }
            for (int i = 0; i < dc; ++i) lane_write(df + i, results[size_t(i)]);
            return true;
        }
        if (esize == 0 || esize == 8) return false;
        // Integer multiply-accumulate through binoryx_vmla/vmls_<esize>(a,b,c).
        std::vector<Operand> results;
        for (int start = 0; start < dc; start += 2) {
            Operand x = start + 1 < dc ? lanes_read64(af + start)
                                       : lane_read(af + start);
            Operand y = start + 1 < dc ? lanes_read64(bf + start)
                                       : lane_read(bf + start);
            Operand c = start + 1 < dc ? lanes_read64(df + start)
                                       : lane_read(df + start);
            // Not binoryx_vmla_<esize>: that helper adds the whole 64-bit
            // accumulator into every lane instead of masking it per lane
            // (also affects the AArch64 lifter; outside this file's
            // ownership, documented in the round report).
            Operand prod = loc_op(intrinsic_value(
                "binoryx_vmul_" + std::to_string(esize), {x, y}));
            Operand r = loc_op(intrinsic_value(
                std::string(id == ARM_INS_VMLA ? "binoryx_vadd_" : "binoryx_vsub_") +
                    std::to_string(esize),
                {c, prod}));
            results.push_back(loc_op(compute(Op::Cast, {r}, 4)));
            if (start + 1 < dc)
                results.push_back(loc_op(compute(
                    Op::Cast, {bin_op(Op::Shr, r, imm_op(32, 8), 8)}, 4)));
        }
        for (int i = 0; i < dc; ++i) lane_write(df + i, results[size_t(i)]);
        return true;
    }
    if (id == ARM_INS_VFMA || id == ARM_INS_VFMS || id == ARM_INS_VFNMA ||
        id == ARM_INS_VFNMS) {
        // Fused multiply-add. Single precision widens to double exactly
        // (24x24 significand bits fit in 53), so the double sum rounds
        // once and the narrowing is the single rounding VFMA specifies.
        // Double precision has no wider helper and is reported by name.
        if (!is_f32 || a.op_count < 3 || !lanes_of(0, df, dc) || dc != 1 ||
            !lanes_of(1, af, ac) || !lanes_of(2, bf, bc))
            return false;
        auto widen = [&](const Operand& v) {
            return loc_op(intrinsic_value("binoryx_cvtss2sd", {v}));
        };
        Operand acc = widen(lane_read(df));
        Operand prod = fp_arith("mul", widen(lane_read(af)),
                                widen(lane_read(bf)), false);
        Operand sum;
        if (id == ARM_INS_VFMA) sum = fp_arith("add", acc, prod, false);
        else if (id == ARM_INS_VFMS) sum = fp_arith("sub", acc, prod, false);
        else if (id == ARM_INS_VFNMA)
            sum = fp_arith("sub", const_bits(false, -0.0),
                           fp_arith("add", acc, prod, false), false);
        else
            sum = fp_arith("sub", prod, acc, false);  // VFNMS: -(acc - prod)
        Operand r = loc_op(
            intrinsic_value("binoryx_cvtsd2ss", {imm_op(0, 8), sum}));
        write_scalar(df, 1, r);
        return true;
    }
    if (id == ARM_INS_VABS || id == ARM_INS_VNEG || id == ARM_INS_VSQRT) {
        if (a.op_count < 2 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac) ||
            ac != dc)
            return false;
        if ((is_f32 && dc == 1) || (is_f64 && dc == 2)) {
            const bool single = is_f32;
            Operand x = read_scalar(af, dc);
            const uint64_t sign =
                single ? 0x80000000ull : 0x8000000000000000ull;
            Operand r;
            if (id == ARM_INS_VABS)
                r = bin_op(Op::And, x, imm_op(~sign, 8), 8);
            else if (id == ARM_INS_VNEG)
                r = bin_op(Op::Xor, x, imm_op(sign, 8), 8);
            else if (single)
                r = loc_op(intrinsic_value("binoryx_sqrtss", {imm_op(0, 8), x}));
            else
                r = loc_op(intrinsic_value("binoryx_sqrtsd", {x}));
            write_scalar(df, dc, r);
            return true;
        }
        if (id == ARM_INS_VSQRT) return false;
        if (is_f32) {
            std::vector<Operand> results;
            for (int i = 0; i < dc; ++i) {
                Operand x = lane_read(af + i);
                results.push_back(
                    id == ARM_INS_VABS
                        ? bin_op(Op::And, x, imm_op(0x7fffffff))
                        : bin_op(Op::Xor, x, imm_op(0x80000000ull)));
            }
            for (int i = 0; i < dc; ++i) lane_write(df + i, results[size_t(i)]);
            return true;
        }
        if (esize == 0) return false;
        if (id == ARM_INS_VNEG) {
            lane_unary(df, dc, af, "vneg");
            return true;
        }
        // Integer vabs: per-lane select.
        if (esize == 8) return false;
        std::vector<Operand> results;
        const uint64_t mask = esize >= 4 ? 0xffffffffull
                                         : ((1ull << (esize * 8)) - 1);
        for (int i = 0; i < dc; ++i) {
            Operand ca = lane_read(af + i);
            Operand r = imm_op(0);
            for (int lane = 0; lane < 4 / esize; ++lane) {
                Operand x = lane_extract(ca, lane);
                Operand cond = bin_op(Op::Lt, x, imm_op(0), 4, true);
                Operand neg = bin_op(Op::Sub, imm_op(0), x);
                Operand sel = loc_op(compute(Op::Select, {cond, neg, x}, 4));
                Operand bits = loc_op(compute(
                    Op::Cast, {bin_op(Op::And, sel, imm_op(mask))}, 4));
                r = bin_op(Op::Or, r,
                           bin_op(Op::Mul, bits,
                                  imm_op(1ull << unsigned(lane * esize * 8))));
            }
            results.push_back(r);
        }
        for (int i = 0; i < dc; ++i) lane_write(df + i, results[size_t(i)]);
        return true;
    }
    if (id == ARM_INS_VMAXNM || id == ARM_INS_VMINNM || id == ARM_INS_VMAX ||
        id == ARM_INS_VMIN) {
        if (a.op_count < 3 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac) ||
            !lanes_of(2, bf, bc) || ac != dc || bc != dc)
            return false;
        const bool is_max = id == ARM_INS_VMAXNM || id == ARM_INS_VMAX;
        if ((is_f32 && dc == 1) || (is_f64 && dc == 2) || is_f32) {
            // Maximum-number semantics: a NaN operand yields the other.
            const bool single = is_f32;
            const int n = (is_f32 && dc > 1) ? dc : 1;
            std::vector<Operand> results;
            for (int i = 0; i < n; ++i) {
                Operand x = n > 1 ? lane_read(af + i) : read_scalar(af, dc);
                Operand y = n > 1 ? lane_read(bf + i) : read_scalar(bf, dc);
                Operand r = fp_arith(is_max ? "max" : "min", x, y, single);
                r = select_op(fp_pred("unord", x, x, single), y, r);
                r = select_op(fp_pred("unord", y, y, single), x, r);
                results.push_back(r);
            }
            if (n > 1) {
                for (int i = 0; i < dc; ++i)
                    lane_write(df + i, results[size_t(i)]);
            } else {
                write_scalar(df, dc, results[0]);
            }
            return true;
        }
        if (esize == 0 || esize == 8) return false;
        lane_map_binary(df, dc, af, bf, is_max ? 0 : 1);
        return true;
    }

    // ---- compare and flag transfer ------------------------------------------
    if (id == ARM_INS_VCMP || id == ARM_INS_VCMPE) {
        if (a.op_count < 2 || !lanes_of(0, af, ac) ||
            !((is_f32 && ac == 1) || (is_f64 && ac == 2)))
            return false;
        Operand x = read_scalar(af, ac);
        Operand y;
        if (op(1).type == ARM_OP_FP) {
            y = const_bits(is_f32, op(1).fp);
        } else if (lanes_of(1, bf, bc) && bc == ac) {
            y = read_scalar(bf, bc);
        } else {
            return false;
        }
        pending_fp_.valid = true;
        pending_fp_.a = snapshot(x);
        pending_fp_.b = snapshot(y);
        pending_fp_.single = is_f32;
        flags_.valid = true;
        flags_.kind = FlagState::Kind::Float;
        flags_.a = pending_fp_.a;
        flags_.b = pending_fp_.b;
        flags_.fp_single = is_f32;
        flags_.has_carry = false;
        flags_.has_v = false;
        flags_.has_carry_override = false;
        return true;
    }
    if (id == ARM_INS_VMRS || id == ARM_INS_FMSTAT) {
        if (a.op_count < 2) return false;
        const unsigned dst = op(0).type == ARM_OP_REG ? op(0).reg : 0;
        if (dst == ARM_REG_APSR_NZCV || dst == ARM_REG_APSR) {
            if (!pending_fp_.valid) {
                mark_incomplete("vmrs apsr_nzcv with no modelled vcmp",
                                here());
                return true;
            }
            flags_.valid = true;
            flags_.kind = FlagState::Kind::Float;
            flags_.a = pending_fp_.a;
            flags_.b = pending_fp_.b;
            flags_.fp_single = pending_fp_.single;
            flags_.has_carry = false;
            flags_.has_v = false;
            flags_.has_carry_override = false;
            return true;
        }
        uint16_t cell = 0;
        if (gpr_of(0, cell) && pending_fp_.valid) {
            // NZCV in bits 31:28; the rest of FPSCR is not modelled.
            Operand n = fp_pred("lt", pending_fp_.a, pending_fp_.b,
                                pending_fp_.single);
            Operand z = fp_pred("eq", pending_fp_.a, pending_fp_.b,
                                pending_fp_.single);
            Operand c = bin_op(
                Op::Or,
                fp_pred("ge", pending_fp_.a, pending_fp_.b, pending_fp_.single),
                fp_pred("unord", pending_fp_.a, pending_fp_.b,
                        pending_fp_.single));
            Operand v = fp_pred("unord", pending_fp_.a, pending_fp_.b,
                                pending_fp_.single);
            Operand r = bin_op(
                Op::Or,
                bin_op(Op::Or, bin_op(Op::Shl, n, imm_op(31)),
                       bin_op(Op::Shl, z, imm_op(30))),
                bin_op(Op::Or, bin_op(Op::Shl, c, imm_op(29)),
                       bin_op(Op::Shl, v, imm_op(28))));
            mark_incomplete("vmrs fpscr modelled as NZCV bits only", here());
            return reg_write_cell(cell, r);
        }
        return false;
    }
    if (id == ARM_INS_VSELGE || id == ARM_INS_VSELGT || id == ARM_INS_VSELEQ ||
        id == ARM_INS_VSELVS) {
        if (a.op_count < 3 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac) ||
            !lanes_of(2, bf, bc) || ac != dc || bc != dc ||
            !((is_f32 && dc == 1) || (is_f64 && dc == 2)))
            return false;
        Operand cond;
        if (pending_fp_.valid) {
            const char* name = id == ARM_INS_VSELGE ? "ge"
                               : id == ARM_INS_VSELGT ? "gt"
                               : id == ARM_INS_VSELEQ ? "eq"
                                                      : "unord";
            cond = fp_pred(name, pending_fp_.a, pending_fp_.b,
                           pending_fp_.single);
        } else {
            const arm_cc cc = id == ARM_INS_VSELGE ? ARM_CC_GE
                              : id == ARM_INS_VSELGT ? ARM_CC_GT
                              : id == ARM_INS_VSELEQ ? ARM_CC_EQ
                                                     : ARM_CC_VS;
            if (!condition(cc, cond)) return false;
        }
        Operand x = read_scalar(af, dc), y = read_scalar(bf, dc);
        write_scalar(df, dc, select_op(cond, x, y));
        return true;
    }

    // ---- conversions ---------------------------------------------------------
    if (id == ARM_INS_VCVT || id == ARM_INS_VCVTR) {
        if (a.op_count < 2 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac))
            return false;
        const bool round_nearest = id == ARM_INS_VCVTR;
        const int fbits = (a.op_count >= 3 && op(2).type == ARM_OP_IMM)
                              ? int(op(2).imm)
                              : 0;
        auto scale = [&](const Operand& v, bool single, int pow2) {
            if (!pow2) return v;
            double f = 1.0;
            for (int i = 0; i < (pow2 < 0 ? -pow2 : pow2); ++i)
                f = pow2 < 0 ? f * 0.5 : f * 2.0;
            return fp_arith("mul", v, const_bits(single, f), single);
        };
        // Saturating float -> int32, the ARM conversion semantics (NaN
        // becomes 0, out of range clamps), selected around the x86 helper.
        auto fp_to_int32 = [&](const Operand& x, bool single, bool sgn) {
            const double hi_bound = sgn ? 2147483648.0 : 4294967296.0;
            const uint64_t sat_hi = sgn ? 0x7fffffffull : 0xffffffffull;
            const uint64_t sat_lo = sgn ? 0x80000000ull : 0ull;
            Operand v = scale(x, single, fbits);
            Operand base = loc_op(intrinsic_value(
                std::string(round_nearest ? "binoryx_cvt" : "binoryx_cvtt") +
                    (single ? "ss" : "sd") + "2si",
                {v}));
            Operand ge_hi = fp_pred(
                "ge", v,
                const_bits(single, round_nearest ? hi_bound - 0.5 : hi_bound),
                single);
            Operand lt_lo = sgn ? fp_pred("lt", v, const_bits(single, -hi_bound),
                                          single)
                                : fp_pred("lt", v, const_bits(single, 0.0),
                                          single);
            Operand r = select_op(fp_pred("unord", v, v, single), imm_op(0, 8),
                                  select_op(ge_hi, imm_op(sat_hi, 8),
                                            select_op(lt_lo, imm_op(sat_lo, 8),
                                                      base)));
            return loc_op(compute(Op::Cast, {r}, 4));
        };
        auto int32_to_fp = [&](const Operand& lane, bool single, bool sgn) {
            Operand iv = loc_op(compute(Op::Cast, {lane}, 8, sgn));
            Operand r = single
                            ? loc_op(intrinsic_value("binoryx_cvtsi2ss",
                                                     {imm_op(0, 8), iv}))
                            : loc_op(intrinsic_value("binoryx_cvtsi2sd", {iv}));
            return scale(r, single, -fbits);
        };
        using VD = arm_vectordata_type;
        const VD vd = a.vector_data;
        if (vd == ARM_VECTORDATA_F64F32 && dc == 2 && ac == 1) {
            Operand r = loc_op(
                intrinsic_value("binoryx_cvtss2sd", {lane_read(af)}));
            write_scalar(df, 2, r);
            return true;
        }
        if (vd == ARM_VECTORDATA_F32F64 && dc == 1 && ac == 2) {
            Operand r = loc_op(intrinsic_value(
                "binoryx_cvtsd2ss", {imm_op(0, 8), lanes_read64(af)}));
            write_scalar(df, 1, r);
            return true;
        }
        // Integer <-> float, scalar (s/d) and NEON f32 vector forms.
        struct Conv { VD vd; bool single; bool sgn; bool to_int; };
        static const Conv kConvs[] = {
            {ARM_VECTORDATA_F32S32, true, true, false},
            {ARM_VECTORDATA_F32U32, true, false, false},
            {ARM_VECTORDATA_S32F32, true, true, true},
            {ARM_VECTORDATA_U32F32, true, false, true},
            {ARM_VECTORDATA_F64S32, false, true, false},
            {ARM_VECTORDATA_F64U32, false, false, false},
            {ARM_VECTORDATA_S32F64, false, true, true},
            {ARM_VECTORDATA_U32F64, false, false, true},
        };
        for (const Conv& c : kConvs) {
            if (vd != c.vd) continue;
            if (c.single) {
                if (dc != ac) return false;
                std::vector<Operand> results;
                for (int i = 0; i < dc; ++i) {
                    Operand src = lane_read(af + i);
                    results.push_back(c.to_int
                                          ? fp_to_int32(src, true, c.sgn)
                                          : int32_to_fp(src, true, c.sgn));
                }
                for (int i = 0; i < dc; ++i) {
                    lane_write(df + i, results[size_t(i)]);
                    if (df + i == 0 && dc == 1)
                        ret_class_ = c.to_int ? kRetInt : kRetFloat;
                }
                return true;
            }
            if (c.to_int) {  // double -> int32 in an s register
                if (dc != 1 || ac != 2) return false;
                Operand r = fp_to_int32(lanes_read64(af), false, c.sgn);
                lane_write(df, r);
                if (df == 0) ret_class_ = kRetInt;
                return true;
            }
            if (dc != 2 || ac != 1) return false;
            write_scalar(df, 2, int32_to_fp(lane_read(af), false, c.sgn));
            return true;
        }
        return false;  // half precision / 16-bit fixed point forms, by name
    }

    // ---- moves ---------------------------------------------------------------
    if (id == ARM_INS_VMOV || id == ARM_INS_FCONSTS || id == ARM_INS_FMDHR) {
        uint16_t cell = 0;
        // Lane insert/extract forms carry a vector index.
        if (a.op_count >= 2 && lanes_of(0, df, dc) && op(0).vector_index >= 0 &&
            gpr_of(1, cell)) {
            const int ebytes = a.vector_size / 8;
            if (ebytes < 1 || ebytes > 4) return false;
            const int byte_off = op(0).vector_index * ebytes;
            if (byte_off + ebytes > dc * 4) return false;
            Operand src;
            if (!reg_read_cell(cell, src)) return false;
            const int lane = df + byte_off / 4;
            const unsigned shift = unsigned((byte_off % 4) * 8);
            const uint64_t mask =
                ebytes >= 4 ? 0xffffffffull : ((1ull << (ebytes * 8)) - 1);
            Operand old = lane_read(lane);
            Operand cleared =
                bin_op(Op::And, old, imm_op(~(mask << shift)));
            Operand bits = loc_op(compute(
                Op::Cast, {bin_op(Op::And, src, imm_op(mask))}, 4));
            Operand inserted = bin_op(Op::Mul, bits, imm_op(1ull << shift));
            lane_write(lane, bin_op(Op::Or, cleared, inserted));
            return true;
        }
        if (a.op_count >= 2 && gpr_of(0, cell) && lanes_of(1, af, ac) &&
            op(1).vector_index >= 0) {
            const int ebytes = a.vector_size / 8;
            if (ebytes < 1 || ebytes > 4) return false;
            const int byte_off = op(1).vector_index * ebytes;
            if (byte_off + ebytes > ac * 4) return false;
            Operand v = lane_read(af + byte_off / 4);
            v = bin_op(Op::Shr, v, imm_op(unsigned((byte_off % 4) * 8)));
            const uint64_t mask =
                ebytes >= 4 ? 0xffffffffull : ((1ull << (ebytes * 8)) - 1);
            v = bin_op(Op::And, v, imm_op(mask));
            if (mn.find(".s") != std::string::npos && ebytes < 4) {
                v = loc_op(compute(Op::Cast, {v}, uint8_t(ebytes)));
                v = loc_op(compute(Op::Cast, {v}, 4, true));
            }
            return reg_write_cell(cell, v);
        }
        if (a.op_count == 2 && lanes_of(0, df, dc) && lanes_of(1, af, ac)) {
            if (dc != ac) return false;
            std::vector<Operand> vals;
            for (int i = 0; i < dc; ++i) vals.push_back(lane_read(af + i));
            for (int i = 0; i < dc; ++i) lane_write(df + i, vals[size_t(i)]);
            if (df == 0 && dc == 1) ret_class_ = kRetFloat;
            if (df == 0 && dc == 2 && is_f64) ret_class_ = kRetDouble;
            return true;
        }
        if (a.op_count == 2 && lanes_of(0, df, dc) && dc == 1 &&
            gpr_of(1, cell)) {
            Operand v;
            if (!reg_read_cell(cell, v)) return false;
            lane_write(df, v);
            return true;
        }
        if (a.op_count == 2 && gpr_of(0, cell) && lanes_of(1, af, ac) &&
            ac == 1) {
            return reg_write_cell(cell, lane_read(af));
        }
        if (a.op_count == 3 && lanes_of(0, df, dc) && dc == 2) {
            uint16_t lo = 0, hi = 0;
            if (!gpr_of(1, lo) || !gpr_of(2, hi)) return false;
            Operand vlo, vhi;
            if (!reg_read_cell(lo, vlo) || !reg_read_cell(hi, vhi))
                return false;
            lane_write(df, vlo);
            lane_write(df + 1, vhi);
            if (df == 0) ret_class_ = kRetDouble;
            return true;
        }
        if (a.op_count == 3 && lanes_of(2, af, ac) && ac == 2) {
            uint16_t lo = 0, hi = 0;
            if (!gpr_of(0, lo) || !gpr_of(1, hi)) return false;
            Operand vlo = lane_read(af), vhi = lane_read(af + 1);
            if (!reg_write_cell(lo, vlo)) return false;
            return reg_write_cell(hi, vhi);
        }
        if (a.op_count == 2 && lanes_of(0, df, dc) &&
            op(1).type == ARM_OP_FP) {
            if (dc == 1) {
                write_scalar(df, 1, const_bits(true, op(1).fp));
            } else if (dc == 2 && is_f64) {
                write_scalar(df, 2, const_bits(false, op(1).fp));
            } else if (is_f32) {  // vmov.f32 d/q, #imm: replicate
                Operand bits = const_bits(true, op(1).fp);
                for (int i = 0; i < dc; ++i) lane_write(df + i, bits);
            } else {
                return false;
            }
            return true;
        }
        if (a.op_count == 2 && lanes_of(0, df, dc) &&
            op(1).type == ARM_OP_IMM) {
            // NEON immediate: one element value replicated over the lanes.
            if (esize == 0 || esize == 8) return false;
            const uint64_t mask =
                esize >= 4 ? 0xffffffffull : ((1ull << (esize * 8)) - 1);
            uint64_t pattern = uint64_t(uint32_t(op(1).imm)) & mask;
            if (esize == 1) pattern *= 0x01010101ull;
            if (esize == 2) pattern *= 0x00010001ull;
            for (int i = 0; i < dc; ++i) lane_write(df + i, imm_op(pattern));
            return true;
        }
        return false;
    }
    if (id == ARM_INS_VDUP) {
        if (a.op_count < 2 || !lanes_of(0, df, dc)) return false;
        const int ebytes = a.vector_size / 8;
        if (ebytes < 1 || ebytes > 4) return false;
        Operand elem;
        uint16_t cell = 0;
        if (gpr_of(1, cell)) {
            if (!reg_read_cell(cell, elem)) return false;
        } else if (lanes_of(1, af, ac)) {
            const int idx = op(1).vector_index >= 0 ? op(1).vector_index : 0;
            const int byte_off = idx * ebytes;
            if (byte_off + ebytes > ac * 4) return false;
            elem = bin_op(Op::Shr, lane_read(af + byte_off / 4),
                          imm_op(unsigned((byte_off % 4) * 8)));
        } else {
            return false;
        }
        const uint64_t mask =
            ebytes >= 4 ? 0xffffffffull : ((1ull << (ebytes * 8)) - 1);
        Operand pattern = bin_op(Op::And, elem, imm_op(mask));
        if (ebytes == 1) pattern = bin_op(Op::Mul, pattern, imm_op(0x01010101));
        if (ebytes == 2) pattern = bin_op(Op::Mul, pattern, imm_op(0x00010001));
        for (int i = 0; i < dc; ++i) lane_write(df + i, pattern);
        return true;
    }
    if (id == ARM_INS_VSWP) {
        if (a.op_count < 2 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac) ||
            dc != ac)
            return false;
        std::vector<Operand> x, y;
        for (int i = 0; i < dc; ++i) x.push_back(lane_read(df + i));
        for (int i = 0; i < dc; ++i) y.push_back(lane_read(af + i));
        for (int i = 0; i < dc; ++i) lane_write(df + i, y[size_t(i)]);
        for (int i = 0; i < dc; ++i) lane_write(af + i, x[size_t(i)]);
        return true;
    }

    // ---- bitwise and compare-to-mask -----------------------------------------
    if (id == ARM_INS_VAND || id == ARM_INS_VORR || id == ARM_INS_VEOR ||
        id == ARM_INS_VBIC || id == ARM_INS_VORN) {
        if (a.op_count < 3 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac) ||
            !lanes_of(2, bf, bc) || ac != dc || bc != dc)
            return false;
        std::vector<Operand> results;
        for (int i = 0; i < dc; ++i) {
            Operand x = lane_read(af + i), y = lane_read(bf + i);
            Operand r;
            switch (id) {
                case ARM_INS_VAND: r = bin_op(Op::And, x, y); break;
                case ARM_INS_VORR: r = bin_op(Op::Or, x, y); break;
                case ARM_INS_VEOR: r = bin_op(Op::Xor, x, y); break;
                case ARM_INS_VBIC:
                    r = bin_op(Op::And, x, loc_op(compute(Op::Not, {y}, 4)));
                    break;
                default:
                    r = bin_op(Op::Or, x, loc_op(compute(Op::Not, {y}, 4)));
                    break;
            }
            results.push_back(r);
        }
        for (int i = 0; i < dc; ++i) lane_write(df + i, results[size_t(i)]);
        return true;
    }
    if (id == ARM_INS_VMVN) {
        if (a.op_count < 2 || !lanes_of(0, df, dc)) return false;
        if (op(1).type == ARM_OP_IMM) {
            if (esize == 0 || esize == 8) return false;
            const uint64_t mask =
                esize >= 4 ? 0xffffffffull : ((1ull << (esize * 8)) - 1);
            uint64_t pattern = uint64_t(uint32_t(op(1).imm)) & mask;
            if (esize == 1) pattern *= 0x01010101ull;
            if (esize == 2) pattern *= 0x00010001ull;
            for (int i = 0; i < dc; ++i)
                lane_write(df + i, imm_op(~pattern & 0xffffffffull));
            return true;
        }
        if (!lanes_of(1, af, ac) || ac != dc) return false;
        std::vector<Operand> results;
        for (int i = 0; i < dc; ++i)
            results.push_back(loc_op(compute(Op::Not, {lane_read(af + i)}, 4)));
        for (int i = 0; i < dc; ++i) lane_write(df + i, results[size_t(i)]);
        return true;
    }
    if (id == ARM_INS_VCEQ || id == ARM_INS_VCGE || id == ARM_INS_VCGT ||
        id == ARM_INS_VCLE || id == ARM_INS_VCLT) {
        if (a.op_count < 3 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac) ||
            ac != dc)
            return false;
        if (is_f32) {
            if (!lanes_of(2, bf, bc) || bc != dc) return false;
            const char* name = id == ARM_INS_VCEQ ? "eq"
                               : id == ARM_INS_VCGE ? "ge"
                               : id == ARM_INS_VCGT ? "gt"
                               : id == ARM_INS_VCLE ? "le"
                                                    : "lt";
            std::vector<Operand> results;
            for (int i = 0; i < dc; ++i) {
                Operand p = fp_pred(name, lane_read(af + i),
                                    lane_read(bf + i), true);
                results.push_back(loc_op(compute(
                    Op::Select, {p, imm_op(0xffffffffull), imm_op(0)}, 4)));
            }
            for (int i = 0; i < dc; ++i) lane_write(df + i, results[size_t(i)]);
            return true;
        }
        if (esize == 0) return false;
        if (op(2).type == ARM_OP_IMM) {
            if (id != ARM_INS_VCEQ || op(2).imm != 0) return false;
            lane_unary(df, dc, af, "vceqz");
            return true;
        }
        if (!lanes_of(2, bf, bc) || bc != dc) return false;
        // Signed helpers are vcmge/vcmgt, unsigned vcmhs/vcmhi; the
        // le/lt forms swap operands.
        std::string kind;
        int x_first = af, y_first = bf;
        switch (id) {
            case ARM_INS_VCEQ: kind = "vcmpeq"; break;
            case ARM_INS_VCGE: kind = esigned ? "vcmge" : "vcmhs"; break;
            case ARM_INS_VCGT: kind = esigned ? "vcmgt" : "vcmhi"; break;
            case ARM_INS_VCLE:
                kind = esigned ? "vcmge" : "vcmhs";
                x_first = bf; y_first = af;
                break;
            default:
                kind = esigned ? "vcmgt" : "vcmhi";
                x_first = bf; y_first = af;
                break;
        }
        lane_binary(df, dc, x_first, y_first, kind);
        return true;
    }
    if (id == ARM_INS_VSHL || id == ARM_INS_VSHR) {
        if (a.op_count < 3 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac) ||
            ac != dc || op(2).type != ARM_OP_IMM || esize == 0)
            return false;  // register-amount shifts reported by name
        const std::string kind = id == ARM_INS_VSHL ? "vshl_i"
                                 : esigned       ? "vsshr_i"
                                                 : "vshr_i";
        std::vector<Operand> results;
        for (int start = 0; start < dc; start += 2) {
            Operand x = start + 1 < dc ? lanes_read64(af + start)
                                       : lane_read(af + start);
            Operand r = loc_op(intrinsic_value(
                "binoryx_" + kind + "_" + std::to_string(esize),
                {x, imm_op(uint64_t(uint32_t(op(2).imm)), 8)}));
            results.push_back(loc_op(compute(Op::Cast, {r}, 4)));
            if (start + 1 < dc)
                results.push_back(loc_op(compute(
                    Op::Cast, {bin_op(Op::Shr, r, imm_op(32, 8), 8)}, 4)));
        }
        for (int i = 0; i < dc; ++i) lane_write(df + i, results[size_t(i)]);
        return true;
    }
    if (id == ARM_INS_VREV64 || id == ARM_INS_VREV32 || id == ARM_INS_VREV16 ||
        id == ARM_INS_VCNT) {
        if (a.op_count < 2 || !lanes_of(0, df, dc) || !lanes_of(1, af, ac) ||
            ac != dc || esize == 0)
            return false;
        if (id == ARM_INS_VREV64) {
            lane_unary(df, dc, af, "vrev64");
            return true;
        }
        if (id == ARM_INS_VCNT) {
            if (esize != 1) return false;
            lane_unary(df, dc, af, "vcnt");
            return true;
        }
        // Byte reversals inside each 32-bit cell.
        std::vector<Operand> results;
        for (int i = 0; i < dc; ++i) {
            Operand v = lane_read(af + i);
            auto byte = [&](unsigned n) {
                return bin_op(Op::And, bin_op(Op::Shr, v, imm_op(n * 8)),
                              imm_op(0xff));
            };
            Operand r;
            if (id == ARM_INS_VREV32) {
                r = bin_op(Op::Or,
                           bin_op(Op::Or, bin_op(Op::Shl, byte(0), imm_op(24)),
                                  bin_op(Op::Shl, byte(1), imm_op(16))),
                           bin_op(Op::Or, bin_op(Op::Shl, byte(2), imm_op(8)),
                                  byte(3)));
            } else {
                r = bin_op(Op::Or,
                           bin_op(Op::Or, bin_op(Op::Shl, byte(0), imm_op(8)),
                                  byte(1)),
                           bin_op(Op::Or, bin_op(Op::Shl, byte(2), imm_op(24)),
                                  bin_op(Op::Shl, byte(3), imm_op(16))));
            }
            results.push_back(r);
        }
        for (int i = 0; i < dc; ++i) lane_write(df + i, results[size_t(i)]);
        return true;
    }

    // ---- loads and stores -----------------------------------------------------
    if (id == ARM_INS_VLDR || id == ARM_INS_VSTR) {
        if (a.op_count < 2 || !lanes_of(0, df, dc) ||
            op(1).type != ARM_OP_MEM)
            return false;
        if (id == ARM_INS_VLDR) {
            if (!load_lanes_mem(1, df, dc)) return false;
            if (df == 0) ret_class_ = dc == 1 ? kRetFloat : kRetDouble;
            return true;
        }
        return store_lanes_mem(1, df, dc);
    }
    if (id == ARM_INS_VPUSH || id == ARM_INS_VPOP ||
        id == ARM_INS_VLDMIA || id == ARM_INS_VLDMDB ||
        id == ARM_INS_VSTMIA || id == ARM_INS_VSTMDB) {
        const bool is_load = id == ARM_INS_VPOP || id == ARM_INS_VLDMIA ||
                             id == ARM_INS_VLDMDB;
        const bool down = id == ARM_INS_VPUSH || id == ARM_INS_VSTMDB ||
                          id == ARM_INS_VLDMDB;
        const bool push_pop = id == ARM_INS_VPUSH || id == ARM_INS_VPOP;
        int first_reg = 0;
        uint16_t base_cell = arm32::SP;
        if (!push_pop) {
            if (!gpr_of(0, base_cell)) return false;
            first_reg = 1;
        }
        std::vector<int> lanes;
        int first_count = 0;
        for (int i = first_reg; i < a.op_count; ++i) {
            int f = 0, c = 0;
            if (!lanes_of(i, f, c)) return false;
            if (lanes.empty()) first_count = c;
            for (int k = 0; k < c; ++k) lanes.push_back(f + k);
        }
        if (lanes.empty()) return false;
        const int64_t bytes = 4 * int64_t(lanes.size());
        const int64_t start_off = down ? -bytes : 0;
        const bool base_is_sp = base_cell == arm32::SP;
        if (base_is_sp && cur_sp == kUnknownSp) {
            mark_incomplete("VFP stack transfer with unknown stack height",
                            here());
            return false;
        }
        Operand base_addr;
        if (!base_is_sp && !reg_read_cell(base_cell, base_addr)) return false;
        auto slot = [&](size_t i) -> MemRef {
            MemRef m;
            m.ok = true;
            if (base_is_sp) {
                m.direct = true;
                m.loc = Location::stack_loc(
                    cur_sp + start_off + 4 * int64_t(i), 4);
            } else {
                m.loc = bin_op(Op::Add, base_addr,
                               imm_op(uint64_t(uint32_t(
                                   start_off + 4 * int64_t(i)))))
                            .loc;
            }
            return m;
        };
        if (is_load) {
            std::vector<Operand> vals;
            for (size_t i = 0; i < lanes.size(); ++i) {
                Operand v;
                if (!load_from(slot(i), 4, false, v)) return false;
                vals.push_back(v);
            }
            for (size_t i = 0; i < lanes.size(); ++i)
                lane_write(lanes[i], vals[i]);
            if (lanes[0] == 0)
                ret_class_ = first_count == 1 ? kRetFloat : kRetDouble;
        } else {
            std::vector<Operand> vals;
            for (int lane : lanes) vals.push_back(lane_read(lane));
            for (size_t i = 0; i < lanes.size(); ++i)
                if (!store_to(slot(i), vals[i], 4)) return false;
        }
        if (push_pop || a.writeback) {
            if (base_is_sp) {
                cur_sp += down ? -bytes : bytes;
            } else if (!reg_write_cell(
                           base_cell,
                           bin_op(Op::Add, base_addr,
                                  imm_op(uint64_t(uint32_t(
                                      down ? -bytes : bytes)))))) {
                return false;
            }
        }
        return true;
    }
    if (id == ARM_INS_VLD1 || id == ARM_INS_VST1) {
        int mem_i = -1;
        for (int i = 0; i < a.op_count; ++i)
            if (op(i).type == ARM_OP_MEM) mem_i = i;
        if (mem_i < 1) return false;
        std::vector<int> lanes;
        for (int i = 0; i < mem_i; ++i) {
            int f = 0, c = 0;
            if (!lanes_of(i, f, c) || op(i).vector_index >= 0)
                return false;  // single-lane vld1/vst1 reported by name
            for (int k = 0; k < c; ++k) lanes.push_back(f + k);
        }
        if (lanes.empty()) return false;
        MemRef m = resolve_mem(op(mem_i), cur_sp);
        if (!m.ok) return false;
        if (id == ARM_INS_VLD1) {
            std::vector<Operand> vals;
            for (size_t i = 0; i < lanes.size(); ++i) {
                Operand v;
                if (!load_from(mem_offset(m, 4 * int64_t(i)), 4, false, v))
                    return false;
                vals.push_back(v);
            }
            for (size_t i = 0; i < lanes.size(); ++i)
                lane_write(lanes[i], vals[i]);
        } else {
            std::vector<Operand> vals;
            for (int lane : lanes) vals.push_back(lane_read(lane));
            for (size_t i = 0; i < lanes.size(); ++i)
                if (!store_to(mem_offset(m, 4 * int64_t(i)), vals[i], 4))
                    return false;
        }
        // Writeback: [rn]! advances by the transfer size, [rn], rm/#imm
        // by the trailing operand.
        if (a.writeback || mem_i + 1 < a.op_count) {
            uint16_t base_cell = 0;
            if (op(mem_i).mem.base != ARM_REG_INVALID &&
                map_reg(op(mem_i).mem.base, base_cell)) {
                Operand delta = imm_op(uint64_t(lanes.size()) * 4);
                if (mem_i + 1 < a.op_count) {
                    if (!read_operand(op(mem_i + 1), delta, cur_sp))
                        return false;
                }
                if (base_cell == arm32::SP) {
                    if (mem_i + 1 < a.op_count &&
                        op(mem_i + 1).type == ARM_OP_IMM)
                        cur_sp += op(mem_i + 1).imm;
                    else if (mem_i + 1 >= a.op_count)
                        cur_sp += int64_t(lanes.size()) * 4;
                    else
                        cur_sp = kUnknownSp;
                } else {
                    Operand base;
                    if (!reg_read_cell(base_cell, base)) return false;
                    if (!reg_write_cell(base_cell,
                                        bin_op(Op::Add, base, delta)))
                        return false;
                }
            }
        }
        return true;
    }
    return false;  // reported by mnemonic in lift_block
}

// ---------------------------------------------------------------------------
// Instruction dispatch
// ---------------------------------------------------------------------------

bool Arm32Lifter::lift_insn(const cs_insn& ins, int64_t& cur_sp, bool& terminates) {
    terminates = false;
    cur_insn_addr_ = ins.address;
    if (!ins.detail) return false;
    const cs_arm& a = ins.detail->arm;
    const unsigned id = ins.id;
    const arm_cc cc = a.cc;
    const bool predicated = cc != ARM_CC_AL && cc != ARM_CC_INVALID;
    auto op = [&](int i) -> const cs_arm_op& { return a.operands[i]; };

    // Branches and calls first: their condition is the branch condition.
    if (id == ARM_INS_B) {
        uint64_t target = 0;
        if (!branch_target(ins, target)) return false;
        terminates = true;
        const bool outside = target < fn_.entry || target >= fn_limit_;
        if (!predicated && outside) {
            // A direct branch leaving the function is a tail call (the
            // PLT/thunk shape, and how a float helper like sqrtf is
            // reached on its slow path).
            if (!emit_call(ins, cur_sp, true)) return false;
            emit_return();
            return true;
        }
        if (predicated && outside)
            mark_incomplete("predicated tail call not reconstructed", here());
        if (!predicated) {
            cur_->term = TermKind::Jump;
            cur_->target = target;
        } else {
            Operand c;
            if (!condition(cc, c)) return false;
            cur_->term = TermKind::CondJump;
            cur_->target = target;
            cur_->fallthrough = ins.address + ins.size;
            cur_->cond = c.loc;
        }
        return true;
    }
    if (id == ARM_INS_CBZ || id == ARM_INS_CBNZ) {
        uint64_t target = 0;
        if (a.op_count < 2 || !branch_target(ins, target)) return false;
        Operand v;
        if (!read_operand(op(0), v, cur_sp)) return false;
        Operand c = bin_op(id == ARM_INS_CBZ ? Op::Eq : Op::Ne, v, imm_op(0));
        terminates = true;
        cur_->term = TermKind::CondJump;
        cur_->target = target;
        cur_->fallthrough = ins.address + ins.size;
        cur_->cond = c.loc;
        return true;
    }
    if (id == ARM_INS_TBB || id == ARM_INS_TBH) {
        terminates = true;
        auto jt = jump_tables_.find(ins.address);
        if (jt == jump_tables_.end() || !jt->second.ok) {
            cur_->term = TermKind::IndirectJump;
            mark_incomplete(
                std::string(id == ARM_INS_TBB ? "TBB" : "TBH") +
                    " jump table not reconstructed" +
                    (jt != jump_tables_.end() && !jt->second.why.empty()
                         ? ": " + jt->second.why
                         : ""),
                here());
            return true;
        }
        uint16_t idx_cell = 0;
        if (!map_reg(jt->second.index_reg, idx_cell)) return false;
        Operand idx;
        if (!reg_read_cell(idx_cell, idx)) return false;
        cur_->term = TermKind::Switch;
        cur_->switch_cases = jt->second.cases;
        cur_->switch_default = jt->second.default_target;
        cur_->switch_value = idx.loc;
        return true;
    }
    if (auto jt = jump_tables_.find(ins.address);
        jt != jump_tables_.end()) {
        // A32 jump table (add pc, pc, rN, lsl #2 / ldr pc, [pc, rN,
        // lsl #2]): decoded in decode_segments() into the same switch
        // shape as TBB/TBH. The bounds/default come from the preceding
        // cmp, so the addls predicate is already accounted for.
        terminates = true;
        if (!jt->second.ok) {
            cur_->term = TermKind::IndirectJump;
            mark_incomplete("A32 jump table not reconstructed" +
                                (jt->second.why.empty()
                                     ? std::string()
                                     : ": " + jt->second.why),
                            here());
            return true;
        }
        uint16_t idx_cell = 0;
        if (!map_reg(jt->second.index_reg, idx_cell)) return false;
        Operand idx;
        if (!reg_read_cell(idx_cell, idx)) return false;
        cur_->term = TermKind::Switch;
        cur_->switch_cases = jt->second.cases;
        cur_->switch_default = jt->second.default_target;
        cur_->switch_value = idx.loc;
        return true;
    }
    if (is_call_id(id)) {
        if (predicated)
            mark_incomplete("predicated call modelled unconditionally", here());
        return emit_call(ins, cur_sp, false);
    }
    if (id == ARM_INS_BX || id == ARM_INS_BXJ) {
        if (a.op_count < 1 || op(0).type != ARM_OP_REG) return false;
        uint16_t cell = 0;
        if (!map_reg(op(0).reg, cell)) return false;
        terminates = true;
        if (cell == arm32::LR) {
            if (!predicated) {
                emit_return();
            } else {
                Operand c;
                if (!condition(cc, c)) return false;
                note_conditional_return(c);
                cur_->term = TermKind::CondJump;
                cur_->target = synth_ret_addr_;
                cur_->fallthrough = ins.address + ins.size;
                cur_->cond = c.loc;
            }
            return true;
        }
        // bx rN with the frame unwound is a tail call.
        if (cur_sp == 0 && !predicated) {
            if (!emit_call(ins, cur_sp, true)) return false;
            emit_return();
            return true;
        }
        cur_->term = TermKind::IndirectJump;
        mark_incomplete("indirect branch (bx register) not reconstructed", here());
        return true;
    }

    // Predicated execution: capture register writes and commit via Select.
    // Terminator shapes (conditional return) and side-effecting instructions
    // (stores, multi-transfers) take their own paths below.
    const bool terminator = is_terminator_shape(ins);
    const bool side_effecting =
        id == ARM_INS_STR || id == ARM_INS_STRB || id == ARM_INS_STRH ||
        id == ARM_INS_STRD || id == ARM_INS_STREX || id == ARM_INS_STREXB ||
        id == ARM_INS_STREXH || id == ARM_INS_PUSH || id == ARM_INS_STM ||
        id == ARM_INS_STMDB || id == ARM_INS_STMIB || id == ARM_INS_STMDA ||
        id == ARM_INS_VSTR || id == ARM_INS_VST1 || id == ARM_INS_VPUSH ||
        id == ARM_INS_VSTMIA || id == ARM_INS_VSTMDB;
    std::vector<std::pair<Location, Operand>> captured;
    Operand pred_cond;
    bool use_capture = false;
    if (predicated && !terminator) {
        if (!condition(cc, pred_cond)) return false;
        if (side_effecting) {
            mark_incomplete("predicated store modelled unconditionally", here());
        } else {
            use_capture = true;
            capture_ = &captured;
        }
        // Flags produced by a predicated instruction are themselves
        // conditional; the flag state cannot represent that, so invalidate
        // it after the instruction (handled below).
    }

    bool ok = false;
    switch (id) {
        case ARM_INS_NOP: case ARM_INS_IT: case ARM_INS_HINT:
        case ARM_INS_YIELD: case ARM_INS_WFE: case ARM_INS_WFI:
        case ARM_INS_SEV: case ARM_INS_SEVL: case ARM_INS_PLD:
        case ARM_INS_PLDW: case ARM_INS_PLI: case ARM_INS_DMB:
        case ARM_INS_DSB: case ARM_INS_ISB: case ARM_INS_CLREX:
            ok = true;
            break;
        case ARM_INS_AND: case ARM_INS_EOR: case ARM_INS_SUB: case ARM_INS_SUBS:
        case ARM_INS_SUBW:
        case ARM_INS_RSB: case ARM_INS_ADD: case ARM_INS_ADDW: case ARM_INS_ADC:
        case ARM_INS_SBC: case ARM_INS_RSC: case ARM_INS_TST: case ARM_INS_TEQ:
        case ARM_INS_CMP: case ARM_INS_CMN: case ARM_INS_ORR: case ARM_INS_ORN:
        case ARM_INS_MOV: case ARM_INS_MOVS: case ARM_INS_BIC: case ARM_INS_MVN:
        case ARM_INS_MOVW:
        case ARM_INS_MOVT: case ARM_INS_NEG:
            if (terminator) {
                // mov pc, lr / add pc, ... : return or indirect jump.
                terminates = true;
                const bool from_lr =
                    id == ARM_INS_MOV && a.op_count >= 2 &&
                    op(1).type == ARM_OP_REG && op(1).reg == ARM_REG_LR;
                if (from_lr && !predicated) {
                    emit_return();
                    ok = true;
                } else if (from_lr && predicated) {
                    Operand c;
                    if (!condition(cc, c)) return false;
                    note_conditional_return(c);
                    cur_->term = TermKind::CondJump;
                    cur_->target = synth_ret_addr_;
                    cur_->fallthrough = ins.address + ins.size;
                    cur_->cond = c.loc;
                    ok = true;
                } else {
                    cur_->term = TermKind::IndirectJump;
                    mark_incomplete("computed branch through pc not reconstructed",
                                    here());
                    ok = true;
                }
            } else {
                ok = lift_data_processing(ins, cur_sp);
                // mov sp, fp restores the frame height.
                if (ok && id == ARM_INS_MOV && a.op_count >= 2 &&
                    op(0).type == ARM_OP_REG && op(0).reg == ARM_REG_SP &&
                    op(1).type == ARM_OP_REG && op(1).reg == ARM_REG_R11 &&
                    fp_off_ != kUnknownSp)
                    cur_sp = fp_off_;
                if (ok && (id == ARM_INS_ADD || id == ARM_INS_SUB) &&
                    a.op_count >= 2 && op(0).type == ARM_OP_REG &&
                    op(0).reg == ARM_REG_SP) {
                    bool unknown = false;
                    const int64_t d = sp_delta(ins, unknown);
                    if (!unknown) {
                        cur_sp = (cur_sp == kUnknownSp) ? kUnknownSp : cur_sp + d;
                    } else if (a.op_count == 3 && op(1).type == ARM_OP_REG &&
                               op(1).reg == ARM_REG_R11 && fp_off_ != kUnknownSp &&
                               op(2).type == ARM_OP_IMM) {
                        cur_sp = fp_off_ + (id == ARM_INS_ADD ? op(2).imm : -op(2).imm);
                    } else {
                        cur_sp = kUnknownSp;
                    }
                }
            }
            break;
        case ARM_INS_LSL: case ARM_INS_LSR: case ARM_INS_ASR:
        case ARM_INS_ROR: case ARM_INS_RRX: {
            // Shift instructions: Rd, Rm {, #n | Rs}. Capstone puts the
            // immediate amount in the source operand's shift descriptor.
            if (a.op_count < 2) break;
            uint16_t dst = 0;
            if (!map_reg(op(0).reg, dst)) break;
            Operand v;
            if (!read_operand(op(1), v, cur_sp)) break;
            if (a.op_count >= 3) {
                Operand amt;
                if (!read_operand(op(2), amt, cur_sp)) break;
                const Op sop = id == ARM_INS_LSL ? Op::Shl
                               : id == ARM_INS_LSR ? Op::Shr
                                                   : Op::Sar;
                if (id == ARM_INS_ASR) {
                    Operand sx = loc_op(compute(Op::Cast, {v}, 8, true));
                    Operand sh = bin_op(Op::Sar, sx, amt, 8, true);
                    v = loc_op(compute(Op::Cast, {sh}, 4));
                } else if (id == ARM_INS_ROR) {
                    Operand amt5 = bin_op(Op::And, amt, imm_op(31));
                    Operand lo = bin_op(Op::Shr, v, amt5);
                    Operand hi = bin_op(
                        Op::Shl, v,
                        bin_op(Op::And, bin_op(Op::Sub, imm_op(32), amt5), imm_op(31)));
                    v = bin_op(Op::Or, lo, hi);
                } else {
                    v = bin_op(sop, v, amt);
                }
            }
            // With 2 operands, read_operand already applied the shift.
            if (a.update_flags) set_flags_logical(v, nullptr);
            ok = reg_write_cell(dst, v);
            break;
        }
        case ARM_INS_MUL: case ARM_INS_MLA: case ARM_INS_MLS: {
            if (a.op_count < 3) break;
            uint16_t dst = 0;
            if (!map_reg(op(0).reg, dst)) break;
            Operand x, y;
            if (!read_operand(op(1), x, cur_sp) || !read_operand(op(2), y, cur_sp))
                break;
            Operand r = bin_op(Op::Mul, x, y);
            if (id != ARM_INS_MUL) {
                if (a.op_count < 4) break;
                Operand acc;
                if (!read_operand(op(3), acc, cur_sp)) break;
                r = bin_op(id == ARM_INS_MLA ? Op::Add : Op::Sub, acc, r);
            }
            if (a.update_flags) set_flags_logical(r, nullptr);
            ok = reg_write_cell(dst, r);
            break;
        }
        case ARM_INS_UMULL: case ARM_INS_SMULL: case ARM_INS_UMLAL:
        case ARM_INS_SMLAL: {
            if (a.op_count < 4) break;
            uint16_t lo = 0, hi = 0;
            if (!map_reg(op(0).reg, lo) || !map_reg(op(1).reg, hi)) break;
            Operand x, y;
            if (!read_operand(op(2), x, cur_sp) || !read_operand(op(3), y, cur_sp))
                break;
            const bool sgn = id == ARM_INS_SMULL || id == ARM_INS_SMLAL;
            Operand x8 = loc_op(compute(Op::Cast, {x}, 8, sgn));
            Operand y8 = loc_op(compute(Op::Cast, {y}, 8, sgn));
            Operand p = bin_op(Op::Mul, x8, y8, 8, sgn);
            if (id == ARM_INS_UMLAL || id == ARM_INS_SMLAL) {
                Operand old_lo, old_hi;
                if (!reg_read_cell(lo, old_lo) || !reg_read_cell(hi, old_hi)) break;
                Operand acc = bin_op(
                    Op::Or, loc_op(compute(Op::Cast, {old_lo}, 8)),
                    bin_op(Op::Mul, loc_op(compute(Op::Cast, {old_hi}, 8)),
                           imm_op(0x100000000ull, 8), 8),
                    8);
                p = bin_op(Op::Add, p, acc, 8);
            }
            Operand rlo = loc_op(compute(Op::Cast, {p}, 4));
            Operand rhi = loc_op(
                compute(Op::Cast, {bin_op(Op::Shr, p, imm_op(32, 8), 8)}, 4));
            if (a.update_flags) {
                Operand nz = bin_op(Op::Ne, p, imm_op(0, 8), 8);
                (void)nz;
                set_flags_logical(rlo, nullptr);
                // Z must reflect the full 64-bit result.
                flags_.result = snapshot(
                    bin_op(Op::Or, rlo, rhi));
            }
            ok = reg_write_cell(lo, rlo) && reg_write_cell(hi, rhi);
            break;
        }
        case ARM_INS_SDIV: case ARM_INS_UDIV: {
            if (a.op_count < 3) break;
            uint16_t dst = 0;
            if (!map_reg(op(0).reg, dst)) break;
            Operand x, y;
            if (!read_operand(op(1), x, cur_sp) || !read_operand(op(2), y, cur_sp))
                break;
            // ARM division by zero yields 0; C division traps. Guard it.
            Operand zero = bin_op(Op::Eq, y, imm_op(0));
            Operand safe_y = loc_op(
                compute(Op::Select, {zero, imm_op(1), y}, 4));
            Operand q = bin_op(id == ARM_INS_SDIV ? Op::SDiv : Op::UDiv, x, safe_y, 4,
                               id == ARM_INS_SDIV);
            Operand r = loc_op(compute(Op::Select, {zero, imm_op(0), q}, 4));
            ok = reg_write_cell(dst, r);
            break;
        }
        case ARM_INS_SXTB: case ARM_INS_SXTH: case ARM_INS_UXTB:
        case ARM_INS_UXTH: case ARM_INS_SXTAB: case ARM_INS_SXTAH:
        case ARM_INS_UXTAB: case ARM_INS_UXTAH: {
            const bool with_add = id == ARM_INS_SXTAB || id == ARM_INS_SXTAH ||
                                  id == ARM_INS_UXTAB || id == ARM_INS_UXTAH;
            const bool sgn = id == ARM_INS_SXTB || id == ARM_INS_SXTH ||
                             id == ARM_INS_SXTAB || id == ARM_INS_SXTAH;
            const uint8_t w = (id == ARM_INS_SXTB || id == ARM_INS_UXTB ||
                               id == ARM_INS_SXTAB || id == ARM_INS_UXTAB)
                                  ? 1
                                  : 2;
            if (a.op_count < (with_add ? 3 : 2)) break;
            uint16_t dst = 0;
            if (!map_reg(op(0).reg, dst)) break;
            Operand v;
            if (!read_operand(op(with_add ? 2 : 1), v, cur_sp)) break;
            Operand ext = loc_op(compute(Op::Cast, {v}, w));
            ext = loc_op(compute(Op::Cast, {ext}, 4, sgn));
            if (with_add) {
                Operand base;
                if (!read_operand(op(1), base, cur_sp)) break;
                ext = bin_op(Op::Add, base, ext);
            }
            ok = reg_write_cell(dst, ext);
            break;
        }
        case ARM_INS_REV: case ARM_INS_REV16: case ARM_INS_REVSH: {
            if (a.op_count < 2) break;
            uint16_t dst = 0;
            if (!map_reg(op(0).reg, dst)) break;
            Operand v;
            if (!read_operand(op(1), v, cur_sp)) break;
            auto byte = [&](unsigned n) {
                return bin_op(Op::And, bin_op(Op::Shr, v, imm_op(n * 8)), imm_op(0xff));
            };
            Operand r;
            if (id == ARM_INS_REV) {
                r = bin_op(Op::Or,
                           bin_op(Op::Or, bin_op(Op::Shl, byte(0), imm_op(24)),
                                  bin_op(Op::Shl, byte(1), imm_op(16))),
                           bin_op(Op::Or, bin_op(Op::Shl, byte(2), imm_op(8)), byte(3)));
            } else if (id == ARM_INS_REV16) {
                r = bin_op(Op::Or,
                           bin_op(Op::Shl, bin_op(Op::And, v, imm_op(0x00ff00ff)),
                                  imm_op(8)),
                           bin_op(Op::Shr, bin_op(Op::And, v, imm_op(0xff00ff00)),
                                  imm_op(8)));
            } else {
                Operand lo = bin_op(Op::Or, bin_op(Op::Shl, byte(0), imm_op(8)),
                                    byte(1));
                r = loc_op(compute(Op::Cast,
                                   {loc_op(compute(Op::Cast, {lo}, 2))}, 4, true));
            }
            ok = reg_write_cell(dst, r);
            break;
        }
        case ARM_INS_BFI: case ARM_INS_BFC: case ARM_INS_UBFX:
        case ARM_INS_SBFX: {
            if (a.op_count < 4) break;
            uint16_t dst = 0;
            if (!map_reg(op(0).reg, dst)) break;
            const int src_i = id == ARM_INS_BFC ? -1 : 1;
            const int lsb_i = id == ARM_INS_BFC ? 1 : 2;
            const int wid_i = id == ARM_INS_BFC ? 2 : 3;
            if (a.op_count <= wid_i || op(lsb_i).type != ARM_OP_IMM ||
                op(wid_i).type != ARM_OP_IMM)
                break;
            const unsigned lsb = unsigned(op(lsb_i).imm) & 31;
            const unsigned wid = std::min(unsigned(op(wid_i).imm), 32 - lsb);
            const uint32_t mask = wid >= 32 ? 0xffffffffu : ((1u << wid) - 1);
            Operand r;
            if (id == ARM_INS_UBFX || id == ARM_INS_SBFX) {
                Operand v;
                if (!read_operand(op(src_i), v, cur_sp)) break;
                r = bin_op(Op::And, bin_op(Op::Shr, v, imm_op(lsb)), imm_op(mask));
                if (id == ARM_INS_SBFX && wid < 32) {
                    // Sign-extend from bit wid-1.
                    Operand sh = bin_op(Op::Shl, r, imm_op(32 - wid));
                    Operand sx = loc_op(compute(Op::Cast, {sh}, 8, true));
                    Operand back = bin_op(Op::Sar, sx, imm_op(32 - wid), 8, true);
                    r = loc_op(compute(Op::Cast, {back}, 4));
                }
            } else {
                Operand old;
                if (!reg_read_cell(dst, old)) break;
                Operand cleared = bin_op(Op::And, old, imm_op(~uint64_t(mask << lsb)));
                if (id == ARM_INS_BFC) {
                    r = cleared;
                } else {
                    Operand v;
                    if (!read_operand(op(src_i), v, cur_sp)) break;
                    Operand field = bin_op(Op::Shl, bin_op(Op::And, v, imm_op(mask)),
                                           imm_op(lsb));
                    r = bin_op(Op::Or, cleared, field);
                }
            }
            ok = reg_write_cell(dst, r);
            break;
        }
        case ARM_INS_LDR: case ARM_INS_LDRB: case ARM_INS_LDRH:
        case ARM_INS_LDRSB: case ARM_INS_LDRSH: case ARM_INS_LDRD:
        case ARM_INS_LDREX: case ARM_INS_LDREXB: case ARM_INS_LDREXH:
        case ARM_INS_LDA: case ARM_INS_LDAB: case ARM_INS_LDAH:
        case ARM_INS_STR: case ARM_INS_STRB: case ARM_INS_STRH:
        case ARM_INS_STRD: case ARM_INS_STREX: case ARM_INS_STREXB:
        case ARM_INS_STREXH: case ARM_INS_STL: case ARM_INS_STLB:
        case ARM_INS_STLH: case ARM_INS_STLEX: case ARM_INS_STLEXB:
        case ARM_INS_STLEXH:
            if (terminator) {
                // ldr pc, [..] : indirect jump / return through memory.
                terminates = true;
                cur_->term = TermKind::IndirectJump;
                mark_incomplete("load into pc not reconstructed", here());
                ok = true;
            } else {
                ok = lift_load_store(ins, cur_sp);
            }
            break;
        case ARM_INS_PUSH: case ARM_INS_POP: case ARM_INS_LDM:
        case ARM_INS_LDMDB: case ARM_INS_LDMIB: case ARM_INS_LDMDA:
        case ARM_INS_STM: case ARM_INS_STMDB: case ARM_INS_STMIB:
        case ARM_INS_STMDA: {
            if (predicated && terminator) {
                // Conditional pop {pc}: restore the other registers under
                // the predicate, then take the synthetic return edge.
                Operand c;
                if (!condition(cc, c)) return false;
                std::vector<std::pair<Location, Operand>> cap;
                capture_ = &cap;
                bool t2 = false;
                ok = lift_multi(ins, cur_sp, t2);
                capture_ = nullptr;
                if (ok) {
                    for (auto& [loc, val] : cap) {
                        Operand old = loc_op(loc);
                        Operand sel = loc_op(
                            compute(Op::Select, {c, val, old}, 4));
                        assign(loc, sel);
                    }
                    note_conditional_return(c);
                    terminates = true;
                    cur_->term = TermKind::CondJump;
                    cur_->target = synth_ret_addr_;
                    cur_->fallthrough = ins.address + ins.size;
                    cur_->cond = c.loc;
                }
            } else {
                ok = lift_multi(ins, cur_sp, terminates);
            }
            break;
        }
        case ARM_INS_ADR: {
            if (a.op_count < 2) break;
            uint16_t dst = 0;
            if (!map_reg(op(0).reg, dst)) break;
            if (op(1).type == ARM_OP_IMM) {
                ok = reg_write_cell(dst, imm_op(uint64_t(uint32_t(op(1).imm))));
            } else {
                Operand v;
                if (read_operand(op(1), v, cur_sp)) ok = reg_write_cell(dst, v);
            }
            break;
        }
        default: {
            const char* mn = ins.mnemonic ? ins.mnemonic : "";
            if (mn[0] == 'v' || id == ARM_INS_FCONSTS ||
                id == ARM_INS_FMDHR || id == ARM_INS_FMSTAT)
                ok = lift_vfp_neon(ins, cur_sp);
            else
                ok = false;
            break;
        }
    }

    if (use_capture) {
        capture_ = nullptr;
        if (ok) {
            for (auto& [loc, val] : captured) {
                Operand old = loc_op(loc);
                Operand sel = loc_op(compute(Op::Select, {pred_cond, val, old}, 4));
                assign(loc, sel);
            }
            if (a.update_flags) flags_.valid = false;
        }
    }
    return ok;
}

void Arm32Lifter::lift_block(RawBlock& b) {
    cur_ = &b;
    if (b.id < reachable_.size() && !reachable_[b.id]) {
        b.term = TermKind::Fallthrough;
        b.fallthrough = b.end;
        return;
    }
    if (need_synth_ret_ && b.start == synth_ret_addr_ &&
        b.end == synth_ret_addr_) {
        cur_insn_addr_ = b.start;
        emit_return();
        return;
    }
    // Flags from the immediately preceding block stay live on a plain
    // fallthrough edge with a unique entry (cmp; b.eq split by a leader).
    bool carry_flags = false;
    if (b.id > 0 && b.id <= fn_.blocks.size()) {
        const RawBlock& prev = fn_.blocks[b.id - 1];
        if (prev.end == b.start &&
            (prev.term == TermKind::Fallthrough ||
             prev.term == TermKind::CondJump))
            carry_flags = true;
    }
    if (!carry_flags) flags_.valid = false;
    if (b.id == 0 && int_livein_max_ >= 0) {
        // Identity copies keep distinct live-in argument registers
        // distinct through SSA phi construction (a loop counter in r1
        // and a pointer in r0 otherwise collapse to one parameter).
        for (int i = 0; i <= int_livein_max_; ++i) {
            Location loc = Location::reg_loc(ai_.int_args[size_t(i)], 4);
            assign(loc, loc_op(loc));
        }
    }
    if (b.id == 0 && uses_vfp_ && livein_s_max_ >= 0) {
        // Materialise AAPCS-VFP argument registers from synthetic
        // stack-argument slots (see the ABI note at the top of the file):
        // the SSA stage recovers each undefined slot at a non-negative
        // offset as a parameter, in offset order after the integer
        // register parameters. Offsets sit far above any real stack
        // argument so the two never alias.
        for (int i = 0; i <= livein_s_max_; ++i)
            assign(lane_loc(i),
                   loc_op(Location::stack_loc(0x10000 + 4 * int64_t(i), 4)));
    }
    int64_t cur_sp = (b.id < sp_in_.size()) ? sp_in_[b.id] : kUnknownSp;
    bool terminates = false;
    bool skipping = false;
    for (size_t k = 0; k < insn_block_.size(); ++k) {
        if (insn_block_[k] != b.id) continue;
        const cs_insn& ins = *insns_[k];
        if (skipping && !is_branch_id(ins.id) && !is_terminator_shape(ins))
            continue;
        const size_t emitted_before = b.stmts.size();
        if (!lift_insn(ins, cur_sp, terminates)) {
            mark_incomplete(std::string("unmodelled instruction '") +
                                (ins.mnemonic ? ins.mnemonic : "?") + "'",
                            ins.address);
            b.stmts.resize(emitted_before);
            capture_ = nullptr;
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

bool Arm32Lifter::run(uint64_t entry, uint64_t limit) {
    fn_.arch = Arch::ARM32;
    thumb_ = (entry & 1) != 0;
    fn_.entry = entry & ~uint64_t(1);
    fn_.ret_width = 4;
    const uint64_t len64 = limit > fn_.entry ? limit - fn_.entry : 0;
    if (len64 == 0 || len64 > (64ull << 20)) {
        diag_.error("lift.range", "function range is empty or implausibly large",
                    entry);
        return false;
    }
    // The caller passes symbol_value + size; a Thumb symbol value carries
    // the state bit, so the limit sits one past the real end and the last
    // function in a section would look unmapped.
    fn_limit_ = thumb_ && limit > fn_.entry ? limit - 1 : limit;
    if (!bin_.vaddr_to_ptr(fn_.entry, size_t(fn_limit_ - fn_.entry))) {
        diag_.error("lift.range", "function body is not mapped in the binary", entry);
        return false;
    }
    decode_segments(entry, fn_limit_);
    if (insns_.empty()) return false;
    prescan_abi();
    arg_written_.assign(ai_.int_args.size(), false);
    fn_.insn_count = uint32_t(insns_.size());
    partition();
    detect_frame_pointer();
    analyse_stack();
    for (auto& b : fn_.blocks) lift_block(b);
    link_blocks(fn_);
    return true;
}

}  // namespace

bool lift_arm32(const Binary& bin, uint64_t entry, uint64_t limit,
                const std::string& name, RawFunction& fn, DiagnosticSink& diag) {
    fn.name = name;
    Arm32Lifter lifter(bin, fn, diag);
    return lifter.run(entry, limit);
}

}  // namespace binoryx
