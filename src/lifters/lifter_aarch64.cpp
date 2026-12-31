// BINORYX — AArch64 (AAPCS64 / Android arm64-v8a) lifter.
// SPDX-License-Identifier: MIT
//
// Same contract as the x86-64 lifter: produce raw, width-carrying IR that
// preserves machine semantics. Unsupported constructs are reported through
// RawFunction::complete, never guessed.

#include <capstone/arm64.h>
#include "binoryx/core/core.hpp"
#include <capstone/capstone.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <string>
#include <vector>

#include "binoryx/architecture/arch.hpp"
#include "binoryx/decoder/decoder.hpp"
#include "binoryx/lifter/lifter.hpp"

namespace binoryx {
namespace {

struct A64Reg {
    uint16_t cell = 0;
    uint8_t width = 8;
    bool is_zero = false;
};

bool map_reg(unsigned cs_reg, A64Reg& out) {
    if (cs_reg >= ARM64_REG_X0 && cs_reg <= ARM64_REG_X0 + 28) {
        out = A64Reg{uint16_t(cs_reg - ARM64_REG_X0), 8, false};
        return true;
    }
    if (cs_reg >= ARM64_REG_W0 && cs_reg <= ARM64_REG_W0 + 30) {
        out = A64Reg{uint16_t(cs_reg - ARM64_REG_W0), 4, false};
        return true;
    }
    switch (cs_reg) {
        case ARM64_REG_X29: out = {a64::X29, 8, false}; return true;
        case ARM64_REG_X30: out = {a64::X30, 8, false}; return true;
        case ARM64_REG_SP: out = {a64::SP, 8, false}; return true;
        case ARM64_REG_WSP: out = {a64::SP, 4, false}; return true;
        case ARM64_REG_XZR: out = {a64::XZR, 8, true}; return true;
        case ARM64_REG_WZR: out = {a64::XZR, 4, true}; return true;
        case ARM64_REG_NZCV: out = {a64::NZCV, 8, false}; return true;
        default: return false;
    }
}

struct MemRef {
    bool ok = false;
    bool direct = false;
    Location loc;
    uint8_t width = 8;
};

// Capstone does not report an operand size for AArch64; derive it from the
// register class (Wn is 4 bytes, Xn is 8) and default to the pointer width.
uint8_t op_width(const cs_arm64_op* op) {
    if (!op) return 8;
    if (op->type == ARM64_OP_REG) {
        A64Reg r;
        if (map_reg(op->reg, r)) return r.width;
        return 8;
    }
    return 8;
}

namespace {
// Instructions that decide where execution goes next. A block's control-flow
// tail is lifted even when the instructions before it are unmodelled.
bool is_control_flow_insn(const cs_insn& ins) {
    const char* m = ins.mnemonic;
    if (!m) return false;
    const std::string mn(m);
    return mn == "b" || mn.rfind("b.", 0) == 0 || mn == "cbz" || mn == "cbnz" ||
           mn == "tbz" || mn == "tbnz" || mn == "br" || mn == "ret";
}

// AArch64 puts the branch target in different operand slots depending on the
// instruction form (b, b.cond, cbz, tbz). The target is always the last
// immediate operand of a jump, so resolve it that way instead of assuming
// operand 0.
bool a64_branch_target(const cs_insn& ins, uint64_t& target) {
    if (!ins.detail) return false;
    const cs_arm64& a = ins.detail->arm64;
    for (int i = a.op_count - 1; i >= 0; --i) {
        if (a.operands[i].type == ARM64_OP_IMM) {
            target = uint64_t(a.operands[i].imm);
            return true;
        }
    }
    return false;
}
}  // namespace

class A64Lifter {
public:
    A64Lifter(const Binary& bin, RawFunction& fn, DiagnosticSink& diag)
        : bin_(bin), fn_(fn), diag_(diag), ai_(arch_info(Arch::AArch64)) {}

    bool run(uint64_t entry, uint64_t limit);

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
    void assign(Location dst, Operand src) {
        RawStmt& s = emit(RawStmt::Kind::Compute);
        s.op = Op::Copy;
        s.dst = dst;
        s.srcs.push_back(src);
        s.width = dst.width;
    }
    void mark_incomplete(const std::string& why, uint64_t addr);
    // Address of the instruction being lifted. Diagnostics raised while a
    // *value* is modelled (an unsupported register class, an unsupported store
    // destination) belong to that instruction, not to the end of the block it
    // happens to sit in: attributing them to the block end made a coverage
    // histogram read `b.eq`/`ret` for a NEON lane bug.
    uint64_t here() const {
        return cur_insn_addr_ ? cur_insn_addr_ : (cur_ ? cur_->end : fn_.entry);
    }

    bool reg_read(unsigned cs_reg, uint8_t width, Operand& out);
    bool reg_write(unsigned cs_reg, const Operand& src, uint8_t width);
    MemRef resolve_mem(const cs_arm64_op& op, uint8_t width, int64_t cur_sp);
    bool read_operand(const cs_arm64_op& op, uint8_t width, Operand& out, int64_t cur_sp);
    bool write_operand(const cs_arm64_op& op, const Operand& src, uint8_t width, int64_t cur_sp);

    // ---- vector (NEON) state --------------------------------------------
    // A 128-bit register is carried as two 64-bit cells (a64::vec_lo/vec_hi),
    // exactly like the x86-64 lifter carries an xmm register. Lane arithmetic
    // that no C operator expresses goes through a named helper call, so the IR
    // keeps the data flow and the arithmetic lives in one reviewed place.
    struct VecVal {
        Operand lo, hi;
    };
    static int vec_reg_index(unsigned cs_reg);
    // The same 128-bit register reached through a lane name (d0/s0/h0/b0),
    // which is how a reduction or an fmov names it.
    static int vec_lane_index(unsigned cs_reg);
    static uint8_t vec_reg_bytes(unsigned cs_reg);
    static uint8_t vas_esize(unsigned vas);
    Location vec_cell(int idx, bool high) const {
        return Location::reg_loc(high ? a64::vec_hi(idx) : a64::vec_lo(idx), 8);
    }
    void vec_assign(int idx, const Operand& lo, const Operand& hi);
    bool vec_read(const cs_arm64_op& op, VecVal& out, int64_t cur_sp);
    bool vec_write(const cs_arm64_op& op, const VecVal& v, int64_t cur_sp);
    bool vec_load(const cs_arm64_op& mem, uint8_t bytes, VecVal& out, int64_t cur_sp);
    bool vec_store(const cs_arm64_op& mem, const VecVal& v, uint8_t bytes, int64_t cur_sp);
    bool lift_vector_insn(const cs_insn& insn, const cs_arm64& a, const std::string& mn,
                          int64_t& cur_sp);
    void intrinsic(const char* name, std::vector<Operand> args, const Location& dst);
    Location intrinsic_value(const char* name, std::vector<Operand> args);
    // A lane helper is specialised on the lane width, which is part of the
    // instruction: `binoryx_vadd_4` adds four 32-bit lanes and needs no width
    // argument, so its masks are literals and it has no lane loop to run.
    Location lane_intrinsic(const char* op, uint8_t esize, std::vector<Operand> args);

    struct FlagState {
        // How the flags were produced, which decides what a condition code means.
        enum class Kind : uint8_t {
            Compare,  // a - b (cmp, subs, ccmp, negs)
            Add,      // a + b (cmn, adds, ccmn)
            Logical,  // a & b (tst, ands): C and V are cleared
            Float,    // fcmp a, b: NZCV from the ordered FP comparison
            CarryAdd, // a + b + carry_in (adcs): result carries the sum
            CarrySub, // a - b - (1 - carry_in) (sbcs): result carries it
        };
        bool valid = false;
        Kind kind = Kind::Compare;
        Operand a, b;
        Operand result;
        uint8_t width = 8;
        bool fp_double = false;  // Float kind: a/b are double bit patterns
        // ccmp/ccmn make the flags conditional: (a,b) describe them only when
        // `guard` holds, otherwise the literal NZCV bits in `else_nzcv` are in
        // effect. `guard` is built from the flags that were live *before* the
        // conditional compare, so chained ccmp/ccmn compose.
        bool conditional = false;
        Operand guard;
        uint8_t else_nzcv = 0;
    };
    FlagState flags_;
    bool condition(int cc, Operand& out);
    bool flag_compare(int cc, const Operand& a, const Operand& b, uint8_t width, Operand& out);
    bool flag_expr(int cc, Operand& out);
    Operand snapshot_operand(const Operand& v);
    void set_flags(const Operand& a, const Operand& b, uint8_t width,
                   const Operand* result = nullptr);
    void set_flags_add(const Operand& a, const Operand& b, const Operand& result, uint8_t width);
    void set_flags_logical(const Operand& result, uint8_t width);
    // adcs/sbcs: flags of a + b + carry_in / a - b - (1 - carry_in).
    void set_flags_carry(bool add, const Operand& a, const Operand& b,
                         const Operand& result, uint8_t width);
    // Materialise NZCV into its cell as well as keeping the FlagState
    // expression: at a join where different predecessors set the flags
    // (strcmp's two cmp arms feeding one cset), the expression form has
    // no single predecessor to take, but the cell gets an SSA phi.
    void emit_nzcv(int kind, const Operand& a, const Operand& b, const Operand& result,
                   uint8_t width);
    // The NZCV cell pack costs ~15 operations at every flag-setting
    // instruction, including inside hot loops (`subs; b.ne` became a
    // 20-operation loop body, and the reconstruction timed out where the
    // original finished: 07_loop_control, 16_accumulate). The cell is only
    // read where a condition is consumed in a block the FlagState does not
    // reach (a join), by ccmp's conditional select, or by an explicit NZCV
    // access. A pre-scan decides per function; when nothing reads the cell,
    // emit_nzcv is suppressed and conditions use the FlagState expression.
    bool materialise_nzcv_ = true;
    void scan_nzcv_need();
    bool nzcv_condition(int cc, Operand& out);
    static int cc_from_arm64(arm64_cc cc);

    void partition();
    void analyse_stack();
    void detect_frame_pointer();
    void lift_block(RawBlock& b);
    bool lift_insn(const cs_insn& insn, int64_t& cur_sp, bool& terminates);
    // Scalar floating point (s/d registers): the value lives in the low cell
    // of the vector register pair (a float in its low 32 bits), exactly the
    // representation the NEON path uses, and the arithmetic itself goes
    // through the shared binoryx_*ss/binoryx_*sd helpers.
    bool lift_fp_insn(const cs_insn& insn, const cs_arm64& a, const std::string& mn,
                      int64_t cur_sp);
    // SP movement and base-register writeback are part of the instruction
    // that carries them; applied after that instruction is lifted so the
    // address it used still sees the old base.
    void apply_sp_writeback(const cs_insn& insn, int64_t& cur_sp);

    // A resolved jump table: `br` through a register whose every definition
    // is a load from one constant table (absolute entries, or signed offsets
    // from the table base formed by an `add`). Detected before partitioning
    // so the case targets become block leaders.
    struct JumpTable {
        std::vector<std::pair<uint64_t, uint64_t>> cases;  // (index, target)
        uint16_t index_cell = 0;
        uint8_t index_width = 4;
        uint64_t load_addr = 0;  // the table load feeding this br
    };
    void detect_jump_tables();
    std::map<uint64_t, JumpTable> jump_tables_;  // br address -> table
    std::set<uint64_t> table_insn_addrs_;        // loads/adds feeding a table br
    // Table load address -> (index cell, width): the index is snapshotted
    // into a temp at the load, because the load may overwrite the index
    // register itself (`ldr x13, [x11, w13, uxtw #3]; br x13`).
    std::map<uint64_t, std::pair<uint16_t, uint8_t>> table_load_index_;
    std::map<uint64_t, Location> table_index_temps_;
    uint64_t fn_limit_ = 0;
    void note_arg_written(uint16_t cell);
    void note_arg_read(uint16_t cell);
    // Argument-register evidence for call arity, per x0..x7:
    //   0 untouched since entry (a live-in value may still be forwarded)
    //   1 written since entry / the last call (argument setup, or the
    //     previous call's result in x0)
    //   2 read while untouched (a live-in parameter being forwarded, as in
    //     gcd calling a helper with (a, b) without touching x0/x1 first)
    //   3 clobbered by a call and not rewritten (reading it is reading
    //     garbage, not forwarding a parameter)
    // States 1 and 2 count towards the next call's arity. This mirrors the
    // ARM32 lifter's read/write evidence; the x86-64 lifter additionally
    // withdraws evidence on scratch consumption, which AArch64 does not
    // need as badly because its argument registers are also its first
    // scratch registers only in leaf code that rarely calls afterwards.
    std::vector<int> arg_state_;
    // v0..v7 written since entry / the last call: FP argument setup. The
    // reconstructed signature appends FP parameters after the integer
    // ones, so call sites append these after the integer arguments.
    std::vector<bool> fp_arg_written_;
    bool uses_fp_ = false;
    void reset_arg_state_after_call(bool fp_result);
    int call_argc() const;
    int call_fargc() const;
    void append_call_args(RawStmt& call, bool tail);
    // Live-in argument materialisation: an argument register read before
    // any write (in address order) is snapshotted into a temp at function
    // entry, and every later write to the register updates the snapshot,
    // so reads always name the snapshot. Without this, a parameter first
    // read inside a loop or after a join (fx_switch_in_loop's `a`,
    // fx_atomic_lock's `a`) reaches SSA as a phi with an undefined
    // predecessor and the parameter is lost entirely (recovered as an
    // uninitialised local, signature `void`). The snapshot makes the
    // live-in read explicit in the entry block, where parameter recovery
    // can see it. A false-positive candidate (written on every path
    // before the read, but in a later-address block) costs one extra
    // parameter; semantics are preserved because the snapshot mirrors
    // the register on every write.
    std::map<uint16_t, Location> livein_snap_;
    void scan_livein_args();
    bool is_fixed_cell(uint16_t cell) const {
        return cell == a64::SP || (has_frame_pointer_ && cell == a64::X29);
    }

    const Binary& bin_;
    RawFunction& fn_;
    DiagnosticSink& diag_;
    const ArchInfo& ai_;

    std::unique_ptr<DecodedRange> range_;
    std::vector<uint32_t> insn_block_;
    std::vector<int64_t> sp_in_;
    std::vector<int64_t> sp_out_;
    uint32_t next_temp_ = 1;
    uint64_t cur_insn_addr_ = 0;
    RawBlock* cur_ = nullptr;
    int64_t fp_off_ = kUnknownSp;
    bool has_frame_pointer_ = false;
    std::string cur_mnemonic_;
    std::map<uint64_t, int> branch_target_hits_;
    int64_t cur_sp_ = kUnknownSp;
};

void A64Lifter::mark_incomplete(const std::string& why, uint64_t addr) {
    if (fn_.complete) fn_.note = why;
    fn_.complete = false;
    diag_.warn("lift.incomplete", why, addr);
}

void A64Lifter::note_arg_written(uint16_t cell) {
    const auto& args = ai_.int_args;
    for (size_t i = 0; i < args.size() && i < arg_state_.size(); ++i)
        if (args[i] == cell) arg_state_[i] = 1;
}

void A64Lifter::note_arg_read(uint16_t cell) {
    const auto& args = ai_.int_args;
    for (size_t i = 0; i < args.size() && i < arg_state_.size(); ++i)
        if (args[i] == cell && arg_state_[i] == 0) arg_state_[i] = 2;
}

int A64Lifter::call_argc() const {
    int argc = 0;
    for (size_t i = 0; i < arg_state_.size(); ++i)
        if (arg_state_[i] == 1 || arg_state_[i] == 2) argc = int(i) + 1;
    return argc;
}

int A64Lifter::call_fargc() const {
    int fargc = 0;
    for (size_t i = 0; i < fp_arg_written_.size(); ++i)
        if (fp_arg_written_[i]) fargc = int(i) + 1;
    return fargc;
}

// Fill a call statement's argument list from the evidence state. A tail
// call forwards all eight integer argument registers (some may be
// pass-through values never written here); codegen trims the call to the
// callee's recovered arity. FP arguments follow the integer ones, the
// order parameter recovery appends them in.
void A64Lifter::append_call_args(RawStmt& call, bool tail) {
    const int argc = tail ? int(ai_.int_args.size()) : call_argc();
    const int fargc = call_fargc();
    call.imm = uint64_t(argc + fargc);
    for (int i = 0; i < argc; ++i) {
        const uint16_t cell = ai_.int_args[size_t(i)];
        auto snap = livein_snap_.find(cell);
        call.srcs.push_back(Operand::make_loc(
            snap != livein_snap_.end() ? snap->second
                                      : Location::reg_loc(cell, 8)));
    }
    for (int i = 0; i < fargc; ++i)
        call.srcs.push_back(
            Operand::make_loc(Location::reg_loc(a64::vec_lo(i), 8)));
}

// After a call the argument registers hold garbage, except the result:
// x0 (integer) or d0 (FP). Which one is the result is not knowable from
// the call alone; FP argument setup before the call is the evidence that
// the callee was an FP function, so its result is forwarded in d0 and x0
// is not counted as argument setup for the next call (counting both
// would shift an FP argument by one slot after arity trimming).
void A64Lifter::reset_arg_state_after_call(bool fp_result) {
    for (size_t i = 0; i < arg_state_.size(); ++i) arg_state_[i] = 3;
    if (!arg_state_.empty() && !fp_result) arg_state_[0] = 1;
    fp_arg_written_.assign(8, false);
    if (fp_result) fp_arg_written_[0] = true;
}

// Which argument registers are read before any write, in address order?
// A call clobbers x0..x7, so reads after one are not live-in reads; the
// return value read by `ret` is a live-in read of x0 when nothing wrote
// it (a forwarder returning its parameter unchanged).
void A64Lifter::scan_livein_args() {
    livein_snap_.clear();
    bool written[8] = {};
    bool candidate[8] = {};
    auto note_read = [&](unsigned cs_reg) {
        A64Reg r;
        if (map_reg(cs_reg, r) && r.cell < 8 && !written[r.cell])
            candidate[r.cell] = true;
    };
    auto note_write = [&](unsigned cs_reg) {
        A64Reg r;
        if (map_reg(cs_reg, r) && r.cell < 8) written[r.cell] = true;
    };
    for (size_t k = 0; k < range_->count(); ++k) {
        const cs_insn& ins = range_->insns()[k];
        const std::string mn = ins.mnemonic ? ins.mnemonic : "";
        const cs_arm64& a = ins.detail->arm64;
        if (mn == "ret" || mn == "retaa" || mn == "retab") note_read(ARM64_REG_X0);
        for (int i = 0; i < a.op_count; ++i) {
            const cs_arm64_op& o = a.operands[i];
            if (o.type == ARM64_OP_REG) {
                if (o.access & CS_AC_READ) note_read(o.reg);
                if (o.access & CS_AC_WRITE) note_write(o.reg);
            } else if (o.type == ARM64_OP_MEM) {
                if (o.mem.base != ARM64_REG_INVALID) note_read(o.mem.base);
                if (o.mem.index != ARM64_REG_INVALID) note_read(o.mem.index);
                if (a.writeback && o.mem.base != ARM64_REG_INVALID)
                    note_write(o.mem.base);
            }
        }
        if (mn == "bl" || mn == "blr" || mn == "blraa" || mn == "blrab" ||
            mn == "blraaz" || mn == "blrabz")
            for (bool& w : written) w = true;
    }
    for (int i = 0; i < 8; ++i)
        if (candidate[i])
            livein_snap_[uint16_t(i)] = Location::temp_loc(new_temp(), 8);
}

bool A64Lifter::reg_read(unsigned cs_reg, uint8_t width, Operand& out) {
    A64Reg r;
    if (!map_reg(cs_reg, r)) {
        mark_incomplete("unsupported register class (vector/floating point)",
                        here());
        out = Operand::make_imm(0, width);
        return false;
    }
    if (r.is_zero) {
        out = Operand::make_imm(0, width);
        return true;
    }
    if (r.cell == a64::SP) {
        // SP as a data value is the address of the current stack slot:
        // `mov x8, sp`, `add x0, x9, sp`, a va_list __stack field. The
        // dedicated shapes are handled by their callers; anything else
        // that reaches here still means AddrOf(cur_sp).
        if (cur_sp_ == kUnknownSp) {
            mark_incomplete("stack pointer used as a data value in '" + cur_mnemonic_ + "'",
                            here());
            out = Operand::make_imm(0, width);
            return false;
        }
        Operand addr = Operand::make_loc(compute_imm(Op::AddrOf, uint64_t(cur_sp_), 8));
        out = width >= 8 ? addr
                         : Operand::make_loc(compute(Op::Cast, {addr}, width));
        return true;
    }
    if (r.cell == a64::X29 && has_frame_pointer_ && fp_off_ != kUnknownSp) {
        // The frame pointer as a data value is the address of the frame
        // slot it points at (`add x8, x29, #-32` taking a local's address,
        // a va_list built off the frame). The cell itself is never
        // assigned (frame bookkeeping writes are dropped), so reading it
        // as a register yielded an uninitialised local and the address
        // arithmetic built on it segfaulted.
        Operand addr = Operand::make_loc(compute_imm(Op::AddrOf, uint64_t(fp_off_), 8));
        out = width >= 8 ? addr
                         : Operand::make_loc(compute(Op::Cast, {addr}, width));
        return true;
    }
    note_arg_read(r.cell);
    Location cell = Location::reg_loc(r.cell, 8);
    auto snap = livein_snap_.find(r.cell);
    if (snap != livein_snap_.end()) cell = snap->second;
    // NOTE: snapshotting every register read into a fresh temp (as the
    // ARM32 lifter does) was measured here and rejected: 0/20 on a
    // mixed pass/fail subset, with return values lost. The AArch64 SSA
    // path does not pin temp assignments the way the ARM32 path does;
    // re-expansion across a register reassignment is fixed in SSA/codegen,
    // not by flooding the IR with read snapshots.
    if (width >= 8) {
        out = Operand::make_loc(cell);
        return true;
    }
    out = Operand::make_loc(compute(Op::Cast, {Operand::make_loc(cell)}, width));
    return true;
}

bool A64Lifter::reg_write(unsigned cs_reg, const Operand& src, uint8_t width) {
    A64Reg r;
    if (!map_reg(cs_reg, r)) {
        mark_incomplete("write to unsupported register class", here());
        return false;
    }
    if (r.is_zero) return true;
    if (is_fixed_cell(r.cell)) return true;
    Location cell = Location::reg_loc(r.cell, 8);
    note_arg_written(r.cell);
    Operand full = src;
    if (width < 8)
        // A 32-bit write clears the top half of the 64-bit cell.
        full = Operand::make_loc(compute(Op::Cast, {src}, 8));
    assign(cell, full);
    // Keep the live-in snapshot mirroring the register (see livein_snap_).
    auto snap = livein_snap_.find(r.cell);
    if (snap != livein_snap_.end()) assign(snap->second, full);
    return true;
}

MemRef A64Lifter::resolve_mem(const cs_arm64_op& op, uint8_t width, int64_t cur_sp) {
    MemRef r;
    r.width = width;
    const auto& mem = op.mem;
    const bool has_index = mem.index != ARM64_REG_INVALID;

    if (!has_index) {
        if (mem.base == ARM64_REG_SP && cur_sp != kUnknownSp) {
            r.ok = true;
            r.direct = true;
            r.loc = Location::stack_loc(cur_sp + mem.disp, width);
            return r;
        }
        if (mem.base == ARM64_REG_X29 && fp_off_ != kUnknownSp) {
            r.ok = true;
            r.direct = true;
            r.loc = Location::stack_loc(fp_off_ + mem.disp, width);
            return r;
        }
    }
    Operand addr;
    if (mem.base == ARM64_REG_SP && cur_sp != kUnknownSp) {
        // `[sp, x8]`: a stack buffer indexed by a register. The base is the
        // address of a stack slot, not a data value, so it becomes AddrOf
        // exactly like `add x9, sp, #imm` does; the displacement is folded
        // in below through the common path (disp is added after the index).
        addr = Operand::make_loc(compute_imm(Op::AddrOf, uint64_t(cur_sp), 8));
    } else if (mem.base == ARM64_REG_X29 && fp_off_ != kUnknownSp) {
        addr = Operand::make_loc(compute_imm(Op::AddrOf, uint64_t(fp_off_), 8));
    } else if (mem.base != ARM64_REG_INVALID) {
        if (!reg_read(mem.base, 8, addr)) return r;
    } else {
        addr = Operand::make_imm(0, 8);
    }
    if (has_index) {
        // The index carries an extension and a scale: `[x8, w0, uxtw #2]` reads
        // a 32-bit index, zero-extends it and multiplies by four. Dropping either
        // silently mis-addresses every array of 32- or 64-bit elements.
        Operand idx;
        // The index extension narrows the index register before extending
        // it to address width: `[x8, w0, sxtb #2]` sign-extends a byte,
        // not the whole register.
        uint8_t ext_w = 8;
        bool ext_sgn = false;
        switch (op.ext) {
            case ARM64_EXT_SXTB: ext_w = 1; ext_sgn = true; break;
            case ARM64_EXT_SXTH: ext_w = 2; ext_sgn = true; break;
            case ARM64_EXT_SXTW: ext_w = 4; ext_sgn = true; break;
            case ARM64_EXT_UXTB: ext_w = 1; break;
            case ARM64_EXT_UXTH: ext_w = 2; break;
            case ARM64_EXT_UXTW: ext_w = 4; break;
            default: break;  // UXTX/SXTX: identity at address width
        }
        if (!reg_read(mem.index, ext_w, idx)) return r;
        if (ext_w < 8)
            idx = Operand::make_loc(compute(Op::Cast, {idx}, 8, ext_sgn));
        if (op.shift.type == ARM64_SFT_LSL && op.shift.value)
            idx = Operand::make_loc(
                compute(Op::Shl, {idx, Operand::make_imm(uint64_t(op.shift.value), 8)}, 8));
        addr = Operand::make_loc(compute(Op::Add, {addr, idx}, 8));
    }
    if (mem.disp != 0)
        addr = Operand::make_loc(
            compute(Op::Add, {addr, Operand::make_imm(uint64_t(int64_t(mem.disp)), 8)}, 8));
    r.ok = true;
    r.direct = false;
    r.loc = addr.loc;
    return r;
}

bool A64Lifter::read_operand(const cs_arm64_op& op, uint8_t width, Operand& out, int64_t cur_sp) {
    switch (op.type) {
        case ARM64_OP_REG: return reg_read(op.reg, width, out);
        case ARM64_OP_IMM: out = Operand::make_imm(uint64_t(op.imm), width); return true;
        case ARM64_OP_MEM: {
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
            mark_incomplete("unsupported operand kind", here());
            return false;
    }
}

bool A64Lifter::write_operand(const cs_arm64_op& op, const Operand& src, uint8_t width,
                              int64_t cur_sp) {
    if (op.type == ARM64_OP_REG) return reg_write(op.reg, src, width);
    if (op.type == ARM64_OP_MEM) {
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
    mark_incomplete("unsupported store destination", here());
    return false;
}

int A64Lifter::cc_from_arm64(arm64_cc cc) {
    switch (cc) {
        case ARM64_CC_EQ: return 0;
        case ARM64_CC_NE: return 1;
        case ARM64_CC_HS: return 2;
        case ARM64_CC_LO: return 3;
        case ARM64_CC_HI: return 4;
        case ARM64_CC_LS: return 5;
        case ARM64_CC_GE: return 6;
        case ARM64_CC_LT: return 7;
        case ARM64_CC_GT: return 8;
        case ARM64_CC_LE: return 9;
        case ARM64_CC_MI: return 10;
        case ARM64_CC_PL: return 11;
        case ARM64_CC_VS: return 12;
        case ARM64_CC_VC: return 13;
        default: return -1;
    }
}

namespace {
// Truth of a condition code given the four NZCV bits (N=8, Z=4, C=2, V=1).
bool nzcv_holds(int cc, unsigned nzcv) {
    const bool n = (nzcv & 8u) != 0, z = (nzcv & 4u) != 0;
    const bool c = (nzcv & 2u) != 0, v = (nzcv & 1u) != 0;
    switch (cc) {
        case 0: return z;             // EQ
        case 1: return !z;            // NE
        case 2: return c;             // HS / CS
        case 3: return !c;            // LO / CC
        case 4: return c && !z;       // HI
        case 5: return !c || z;       // LS
        case 6: return n == v;        // GE
        case 7: return n != v;        // LT
        case 8: return !z && n == v;  // GT
        case 9: return z || n != v;   // LE
        case 10: return n;            // MI
        case 11: return !n;           // PL
        case 12: return v;            // VS
        case 13: return !v;           // VC
        default: return false;
    }
}
}  // namespace

void A64Lifter::scan_nzcv_need() {
    materialise_nzcv_ = false;
    static const char* kSetters[] = {"subs", "adds", "ands", "bics", "cmp",
                                     "cmn",  "tst",  "negs", "adcs", "sbcs",
                                     "ngcs", "fcmp", "fcmpe"};
    static const char* kConsumers[] = {
        "csel", "cset", "csetm", "cinc", "cinv", "cneg", "csinc", "csinv",
        "csneg", "adc", "adcs", "sbc", "sbcs", "ngc", "ngcs", "fcsel"};
    auto in = [](const std::string& mn, const char* const* list, size_t n) {
        for (size_t i = 0; i < n; ++i)
            if (mn == list[i]) return true;
        return false;
    };
    bool prev_valid = false;  // flags valid at end of previous block
    for (size_t bi = 0; bi < fn_.blocks.size(); ++bi) {
        const RawBlock& b = fn_.blocks[bi];
        bool valid = false;
        if (bi > 0) {
            const RawBlock& prev = fn_.blocks[bi - 1];
            const bool contiguous = prev.end == b.start;
            const bool unique_entry =
                branch_target_hits_.find(b.start) == branch_target_hits_.end();
            // Mirror lift_block's carry rule: the previous block must end
            // in fallthrough or a conditional jump (its term is only set
            // while lifting, so judge by its last instruction).
            std::string last_mn;
            for (size_t k = 0; k < insn_block_.size(); ++k)
                if (insn_block_[k] == bi - 1)
                    last_mn = range_->insns()[k].mnemonic
                                  ? range_->insns()[k].mnemonic
                                  : "";
            const bool prev_falls = last_mn.rfind("b.", 0) == 0 ||
                                    last_mn == "cbz" || last_mn == "cbnz" ||
                                    last_mn == "tbz" || last_mn == "tbnz" ||
                                    (last_mn != "b" && last_mn != "br" &&
                                     last_mn != "ret" && last_mn != "blr" &&
                                     last_mn != "bl");
            valid = prev_valid && contiguous && unique_entry && prev_falls;
        }
        for (size_t k = 0; k < insn_block_.size(); ++k) {
            if (insn_block_[k] != bi) continue;
            const cs_insn& ins = range_->insns()[k];
            const std::string mn = ins.mnemonic ? ins.mnemonic : "";
            if (mn == "ccmp" || mn == "ccmn" || mn == "fccmp" ||
                mn == "fccmpe" || mn == "mrs" || mn == "msr") {
                materialise_nzcv_ = true;
                return;
            }
            const bool consumer =
                mn.rfind("b.", 0) == 0 ||
                in(mn, kConsumers, sizeof(kConsumers) / sizeof(*kConsumers));
            if (consumer && !valid) {
                materialise_nzcv_ = true;
                return;
            }
            if (in(mn, kSetters, sizeof(kSetters) / sizeof(*kSetters)))
                valid = true;
        }
        prev_valid = valid;
    }
}

void A64Lifter::emit_nzcv(int kind, const Operand& a, const Operand& b,
                          const Operand& result, uint8_t width) {
    if (!cur_ || !materialise_nzcv_) return;
    const unsigned bits = 8u * unsigned(width);
    auto imm8 = [](uint64_t v) { return Operand::make_imm(v, 8); };
    auto bin8 = [&](Op op, const Operand& p, const Operand& q) {
        return Operand::make_loc(compute(op, {p, q}, 8));
    };
    auto widen = [&](const Operand& v) {
        return width >= 8 ? v
                          : Operand::make_loc(compute(Op::Cast, {v}, 8));
    };
    Operand r = result;
    if (kind == 0)  // Compare: r = a - b at the compare width
        r = Operand::make_loc(compute(Op::Sub, {a, b}, width));
    const Operand rw = widen(r);
    const Operand sign = bin8(Op::And, bin8(Op::Shr, rw, imm8(bits - 1u)), imm8(1));
    const Operand zero = Operand::make_loc(compute(
        Op::Cast, {Operand::make_loc(compute(Op::Eq, {r, Operand::make_imm(0, width)},
                                             width))},
        8));
    Operand carry = imm8(0), overflow = imm8(0);
    if (kind == 0 || kind == 1) {
        const Operand aw = widen(a), bw = widen(b);
        if (kind == 0) {
            carry = Operand::make_loc(compute(
                Op::Cast,
                {Operand::make_loc(compute(Op::UGe, {a, b}, width))}, 8));
            const Operand x = bin8(Op::And, bin8(Op::Xor, aw, bw),
                                   bin8(Op::Xor, aw, rw));
            overflow = bin8(Op::And, bin8(Op::Shr, x, imm8(bits - 1u)), imm8(1));
        } else {
            carry = Operand::make_loc(compute(
                Op::Cast,
                {Operand::make_loc(compute(Op::ULt, {r, a}, width))}, 8));
            const Operand x = bin8(
                Op::And,
                bin8(Op::Xor, bin8(Op::Xor, aw, bw), imm8(1ull << (bits - 1u))),
                bin8(Op::Xor, aw, rw));
            overflow = bin8(Op::And, bin8(Op::Shr, x, imm8(bits - 1u)), imm8(1));
        }
    } else if (kind == 3 || kind == 4) {
        // adcs (3): r = a + b + carry_in. The carry out is r wrapping
        // below a, plus the corner b == ~0 with carry_in set, where r
        // lands exactly on a. sbcs (4): r = a - b - (1 - carry_in); C is
        // "no borrow", i.e. a > b, or a == b with carry_in set (r == 0).
        const Operand aw = widen(a), bw = widen(b);
        auto cast8 = [&](Op op, const Operand& p, const Operand& q) {
            return Operand::make_loc(
                compute(Op::Cast, {Operand::make_loc(compute(op, {p, q}, width))}, 8));
        };
        if (kind == 3) {
            const uint64_t maxv = width >= 8 ? ~0ull : ((1ull << bits) - 1ull);
            carry = bin8(Op::Or, cast8(Op::ULt, r, a),
                         bin8(Op::And, cast8(Op::Eq, r, a),
                              cast8(Op::Eq, b, Operand::make_imm(maxv, width))));
            const Operand x = bin8(
                Op::And,
                Operand::make_loc(compute(Op::Not, {bin8(Op::Xor, aw, bw)}, 8)),
                bin8(Op::Xor, aw, rw));
            overflow = bin8(Op::And, bin8(Op::Shr, x, imm8(bits - 1u)), imm8(1));
        } else {
            carry = bin8(Op::Or, cast8(Op::UGt, a, b),
                         bin8(Op::And, cast8(Op::Eq, a, b),
                              cast8(Op::Eq, r, Operand::make_imm(0, width))));
            const Operand x = bin8(Op::And, bin8(Op::Xor, aw, bw),
                                   bin8(Op::Xor, aw, rw));
            overflow = bin8(Op::And, bin8(Op::Shr, x, imm8(bits - 1u)), imm8(1));
        }
    }
    Operand nzcv = bin8(Op::Shl, sign, imm8(3));
    nzcv = bin8(Op::Or, nzcv, bin8(Op::Shl, zero, imm8(2)));
    nzcv = bin8(Op::Or, nzcv, bin8(Op::Shl, carry, imm8(1)));
    nzcv = bin8(Op::Or, nzcv, overflow);
    assign(Location::reg_loc(a64::NZCV, 8), nzcv);
}

// Condition from the materialised NZCV cell (join blocks whose
// predecessors set the flags differently).
bool A64Lifter::nzcv_condition(int cc, Operand& out) {
    const Operand nz = Operand::make_loc(Location::reg_loc(a64::NZCV, 8));
    auto bit = [&](unsigned sh) {
        Operand v = nz;
        if (sh)
            v = Operand::make_loc(
                compute(Op::Shr, {v, Operand::make_imm(sh, 8)}, 8));
        return Operand::make_loc(
            compute(Op::And, {v, Operand::make_imm(1, 8)}, 8));
    };
    const Operand n = bit(3), z = bit(2), c = bit(1), v = bit(0);
    auto eq = [&](const Operand& p, const Operand& q) {
        return Operand::make_loc(compute(Op::Eq, {p, q}, 8));
    };
    auto ne = [&](const Operand& p, const Operand& q) {
        return Operand::make_loc(compute(Op::Ne, {p, q}, 8));
    };
    auto and2 = [&](const Operand& p, const Operand& q) {
        return Operand::make_loc(compute(Op::And, {p, q}, 1));
    };
    auto or2 = [&](const Operand& p, const Operand& q) {
        return Operand::make_loc(compute(Op::Or, {p, q}, 1));
    };
    const Operand zero = Operand::make_imm(0, 8), one = Operand::make_imm(1, 8);
    switch (cc) {
        case 0: out = eq(z, one); return true;
        case 1: out = eq(z, zero); return true;
        case 2: out = eq(c, one); return true;
        case 3: out = eq(c, zero); return true;
        case 4: out = and2(eq(c, one), eq(z, zero)); return true;
        case 5: out = or2(eq(c, zero), eq(z, one)); return true;
        case 6: out = eq(n, v); return true;
        case 7: out = ne(n, v); return true;
        case 8: out = and2(eq(z, zero), eq(n, v)); return true;
        case 9: out = or2(eq(z, one), ne(n, v)); return true;
        case 10: out = eq(n, one); return true;
        case 11: out = eq(n, zero); return true;
        case 12: out = eq(v, one); return true;
        case 13: out = eq(v, zero); return true;
        default: return false;
    }
}

// The flags describe the operand values at the compare, but the condition
// expression is only built when a later csel/b.cond consumes them -- by then
// the destination register of a `subs`/`adds` (or a loop counter a `cmp`
// tested) has been overwritten, and an operand that merely names that
// register (or a width-cast of it, which downstream copy propagation
// re-expands to the register variable) is resolved against the *new* value:
// `subs w8, w8, #1; b.ne loop` became `do { ...; r_x8 -= 1; } while
// (r_x8 != 1)`, an off-by-one loop that runs 2^32 times. Park each flag
// operand in a fresh temp at the compare, exactly as the x86-64 lifter
// snapshots its flag operands, so the value the flags describe is the value
// the condition tests. The cbz/tbz tested register goes through the same
// helper: its condition is likewise rendered at the loop exit, after the
// register has moved on.
Operand A64Lifter::snapshot_operand(const Operand& v) {
    if (v.is_imm || !cur_) return v;
    Location snap = Location::temp_loc(new_temp(), v.width);
    assign(snap, v);
    return Operand::make_loc(snap);
}

void A64Lifter::set_flags(const Operand& a, const Operand& b, uint8_t width,
                          const Operand* result) {
    flags_.valid = true;
    flags_.kind = FlagState::Kind::Compare;
    flags_.a = snapshot_operand(a);
    flags_.b = snapshot_operand(b);
    // The subtraction result itself, when the instruction computes one
    // (subs/negs): EQ/NE/MI/PL are properties of it alone, and naming it
    // avoids re-reading a snapshot of `a` after the destination register
    // has overwritten it (`subs x13,x13,#1; add x9,x9,#64; b.eq` rendered
    // as `r_x13 -= 1; ...; if (r_x13 == 1) break` -- the snapshot copy was
    // coalesced back onto r_x13, so the loop exit tested the decremented
    // counter against the pre-decrement value and never fired:
    // 41_mdarray). An empty Operand (width 0) means no result is known.
    flags_.result = result ? *result : Operand();
    if (!result) flags_.result.width = 0;
    flags_.width = width;
    flags_.conditional = false;
    emit_nzcv(0, flags_.a, flags_.b, flags_.a, width);
}

void A64Lifter::set_flags_add(const Operand& a, const Operand& b, const Operand& result,
                              uint8_t width) {
    flags_.valid = true;
    flags_.kind = FlagState::Kind::Add;
    flags_.a = snapshot_operand(a);
    flags_.b = snapshot_operand(b);
    flags_.result = snapshot_operand(result);
    flags_.width = width;
    flags_.conditional = false;
    emit_nzcv(1, flags_.a, flags_.b, flags_.result, width);
}

void A64Lifter::set_flags_logical(const Operand& result, uint8_t width) {
    flags_.valid = true;
    flags_.kind = FlagState::Kind::Logical;
    flags_.result = snapshot_operand(result);
    flags_.width = width;
    flags_.conditional = false;
    emit_nzcv(2, flags_.result, flags_.result, flags_.result, width);
}

void A64Lifter::set_flags_carry(bool add, const Operand& a, const Operand& b,
                                const Operand& result, uint8_t width) {
    flags_.valid = true;
    flags_.kind = add ? FlagState::Kind::CarryAdd : FlagState::Kind::CarrySub;
    flags_.a = snapshot_operand(a);
    flags_.b = snapshot_operand(b);
    flags_.result = snapshot_operand(result);
    flags_.width = width;
    flags_.conditional = false;
    emit_nzcv(add ? 3 : 4, flags_.a, flags_.b, flags_.result, width);
}

// The boolean expression "the comparison of a against b satisfies cc".
bool A64Lifter::flag_compare(int cc, const Operand& a, const Operand& b, uint8_t w,
                             Operand& out) {
    // A signed comparison against a constant whose sign bit is set loses
    // its meaning downstream: the bare literal 0xf0000000 is an unsigned C
    // constant, so `(int32_t)x > 0xf0000000` silently becomes an unsigned
    // compare (27_magic_div's clamp: mov w8,#0xf0000000 / cmp w0,w8 /
    // csel gt), and a signed cast of the constant is constant-folded back
    // to the literal. The constant usually arrives through a register, so
    // the lifter cannot tell which signed compares will meet one. The order
    // isomorphism x -> x ^ signbit turns every signed compare into the
    // unsigned compare of the biased operands, which no literal typing can
    // reinterpret; emit that form for all of them.
    auto cmp = [&](Op op, bool sign) {
        const uint64_t signbit = (w >= 8) ? (1ull << 63) : (1ull << (8u * w - 1u));
        if (sign) {
            auto bias = [&](const Operand& v) {
                if (v.is_imm) return Operand::make_imm(v.imm ^ signbit, w);
                return Operand::make_loc(
                    compute(Op::Xor, {v, Operand::make_imm(signbit, w)}, w));
            };
            const Op uop = (op == Op::Lt)   ? Op::ULt
                           : (op == Op::Le) ? Op::ULe
                           : (op == Op::Gt) ? Op::UGt
                                            : Op::UGe;
            return Operand::make_loc(compute(uop, {bias(a), bias(b)}, w, false));
        }
        return Operand::make_loc(compute(op, {a, b}, w, sign));
    };
    switch (cc) {
        case 0: out = cmp(Op::Eq, false); return true;
        case 1: out = cmp(Op::Ne, false); return true;
        case 2: out = cmp(Op::UGe, false); return true;
        case 3: out = cmp(Op::ULt, false); return true;
        case 4: out = cmp(Op::UGt, false); return true;
        case 5: out = cmp(Op::ULe, false); return true;
        case 6: out = cmp(Op::Ge, true); return true;
        case 7: out = cmp(Op::Lt, true); return true;
        case 8: out = cmp(Op::Gt, true); return true;
        case 9: out = cmp(Op::Le, true); return true;
        case 10:  // MI: N is the sign of a-b, which overflow can flip vs a<b
        case 11: {  // PL
            Operand r = Operand::make_loc(compute(Op::Sub, {a, b}, w));
            out = Operand::make_loc(
                compute(cc == 10 ? Op::Lt : Op::Ge, {r, Operand::make_imm(0, w)}, w, true));
            return true;
        }
        case 12:  // VS: subtraction overflow, sign(a)!=sign(b) && sign(r)!=sign(a)
        case 13: {
            Operand r = Operand::make_loc(compute(Op::Sub, {a, b}, w));
            Operand x = Operand::make_loc(compute(Op::Xor, {a, b}, w));
            Operand y = Operand::make_loc(compute(Op::Xor, {r, a}, w));
            Operand both = Operand::make_loc(compute(Op::And, {x, y}, w));
            out = Operand::make_loc(compute(cc == 12 ? Op::Lt : Op::Ge,
                                            {both, Operand::make_imm(0, w)}, w, true));
            return true;
        }
        default: return false;
    }
}

// The boolean expression "the current flags satisfy cc", dispatched on how the
// flags were produced. A subtraction compares a against b directly; an addition
// derives carry and overflow from the addends and the sum; a logical operation
// clears C and V, so half of the condition codes collapse to constants.
bool A64Lifter::flag_expr(int cc, Operand& out) {
    const uint8_t w = flags_.width;
    const Operand zero = Operand::make_imm(0, w);
    auto cmpw = [&](Op op, const Operand& x, const Operand& y, bool sign = false) {
        return Operand::make_loc(compute(op, {x, y}, w, sign));
    };
    auto bool2 = [&](Op op, const Operand& x, const Operand& y) {
        return Operand::make_loc(compute(op, {x, y}, 1));
    };
    switch (flags_.kind) {
        case FlagState::Kind::Compare:
            if (flags_.result.width != 0 && (cc == 0 || cc == 1 || cc == 10 || cc == 11)) {
                const Op op = cc == 0 ? Op::Eq : cc == 1 ? Op::Ne : cc == 10 ? Op::Lt : Op::Ge;
                out = Operand::make_loc(compute(op, {flags_.result, zero}, w, cc >= 10));
                return true;
            }
            return flag_compare(cc, flags_.a, flags_.b, w, out);
        case FlagState::Kind::Logical: {
            const Operand r = flags_.result;
            const Operand n = cmpw(Op::Lt, r, zero, true);  // N
            switch (cc) {
                case 0: out = cmpw(Op::Eq, r, zero); return true;
                case 1: out = cmpw(Op::Ne, r, zero); return true;
                case 2: out = Operand::make_imm(0, 1); return true;  // HS: C == 0
                case 3: out = Operand::make_imm(1, 1); return true;  // LO
                case 4: out = Operand::make_imm(0, 1); return true;  // HI: C && !Z
                case 5: out = Operand::make_imm(1, 1); return true;  // LS: !C || Z
                case 6: out = cmpw(Op::Ge, r, zero, true); return true;  // N == V == 0
                case 7: out = n; return true;                             // N
                case 8: out = bool2(Op::And, cmpw(Op::Ne, r, zero), cmpw(Op::Ge, r, zero, true));
                        return true;                                      // !Z && !N
                case 9: out = bool2(Op::Or, cmpw(Op::Eq, r, zero), n); return true;  // Z || N
                case 10: out = n; return true;                            // MI
                case 11: out = cmpw(Op::Ge, r, zero, true); return true;  // PL
                case 12: out = Operand::make_imm(0, 1); return true;      // VS: V == 0
                case 13: out = Operand::make_imm(1, 1); return true;      // VC
                default: return false;
            }
        }
        case FlagState::Kind::Float: {
            // FCMP NZCV: less N=1,Z=0,C=0,V=0; equal 0,1,1,0; greater
            // 0,0,1,0; unordered 0,0,1,1. Each cc is therefore an ordered
            // predicate, in half the cases OR-ed with unordered.
            const std::string suf = flags_.fp_double ? "_sd" : "_ss";
            auto pred = [&](const char* name) {
                Operand p = Operand::make_loc(intrinsic_value(
                    (std::string("binoryx_fcmp") + name + suf).c_str(), {flags_.a, flags_.b}));
                return Operand::make_loc(compute(Op::Cast, {p}, 1));
            };
            auto with_unord = [&](const char* name) {
                return bool2(Op::Or, pred(name), pred("unord"));
            };
            switch (cc) {
                case 0: out = pred("eq"); return true;         // EQ: Z
                case 1: out = pred("ne"); return true;         // NE: !Z (incl. NaN)
                case 2: out = with_unord("ge"); return true;   // HS: C
                case 3: out = pred("lt"); return true;         // LO: !C
                case 4: out = with_unord("gt"); return true;   // HI: C && !Z
                case 5: out = pred("le"); return true;         // LS: !C || Z
                case 6: out = pred("ge"); return true;         // GE: N == V
                case 7: out = with_unord("lt"); return true;   // LT: N != V
                case 8: out = pred("gt"); return true;         // GT
                case 9: out = with_unord("le"); return true;   // LE
                case 10: out = pred("lt"); return true;        // MI: N
                case 11: out = with_unord("ge"); return true;  // PL: !N
                case 12: out = pred("unord"); return true;     // VS: V
                case 13: out = pred("ord"); return true;       // VC: !V
                default: return false;
            }
        }
        case FlagState::Kind::CarryAdd:
        case FlagState::Kind::CarrySub: {
            // adcs: r = a + b + carry_in; sbcs: r = a - b - (1 - carry_in).
            // C/V derivations match emit_nzcv kinds 3/4, including the
            // b == ~0 corner where the sum lands exactly on a.
            const bool add = flags_.kind == FlagState::Kind::CarryAdd;
            const Operand r = flags_.result, a = flags_.a, b = flags_.b;
            const Operand n = cmpw(Op::Lt, r, zero, true);
            const Operand z = cmpw(Op::Eq, r, zero);
            Operand c, v;
            if (add) {
                const uint64_t maxv = w >= 8 ? ~0ull : ((1ull << (8u * w)) - 1ull);
                c = bool2(Op::Or, cmpw(Op::ULt, r, a),
                          bool2(Op::And, cmpw(Op::Eq, r, a),
                                cmpw(Op::Eq, b, Operand::make_imm(maxv, w))));
                const Operand x = cmpw(
                    Op::And,
                    Operand::make_loc(compute(Op::Not, {cmpw(Op::Xor, a, b)}, w)),
                    cmpw(Op::Xor, a, r));
                v = cmpw(Op::Lt, x, zero, true);
            } else {
                c = bool2(Op::Or, cmpw(Op::UGt, a, b),
                          bool2(Op::And, cmpw(Op::Eq, a, b), z));
                const Operand x =
                    cmpw(Op::And, cmpw(Op::Xor, a, b), cmpw(Op::Xor, a, r));
                v = cmpw(Op::Lt, x, zero, true);
            }
            const Operand nv_eq = bool2(Op::Eq, n, v);
            switch (cc) {
                case 0: out = z; return true;
                case 1: out = cmpw(Op::Ne, r, zero); return true;
                case 2: out = c; return true;
                case 3: out = bool2(Op::Eq, c, Operand::make_imm(0, w)); return true;
                case 4: out = bool2(Op::And, c, cmpw(Op::Ne, r, zero)); return true;
                case 5: out = bool2(Op::Or, bool2(Op::Eq, c, Operand::make_imm(0, w)), z);
                        return true;
                case 6: out = nv_eq; return true;
                case 7: out = bool2(Op::Ne, n, v); return true;
                case 8: out = bool2(Op::And, cmpw(Op::Ne, r, zero), nv_eq); return true;
                case 9: out = bool2(Op::Or, z, bool2(Op::Ne, n, v)); return true;
                case 10: out = n; return true;
                case 11: out = cmpw(Op::Ge, r, zero, true); return true;
                case 12: out = v; return true;
                case 13: out = bool2(Op::Eq, v, Operand::make_imm(0, w)); return true;
                default: return false;
            }
        }
        case FlagState::Kind::Add: {
            const Operand r = flags_.result, a = flags_.a, b = flags_.b;
            const Operand n = cmpw(Op::Lt, r, zero, true);
            // C: the unsigned sum carried out, i.e. it wrapped below an
            // addend. (For subtraction the polarity is the other way; that
            // is flag_compare's business, not this one's.)
            const Operand c = cmpw(Op::ULt, r, a);
            // V: the addends share a sign that the sum does not.
            const Operand x = cmpw(Op::Xor, a, r);
            const Operand y = cmpw(Op::Xor, b, r);
            const Operand v = cmpw(Op::Lt, cmpw(Op::And, x, y), zero, true);
            const Operand z = cmpw(Op::Eq, r, zero);
            const Operand nv_eq = bool2(Op::Eq, n, v);
            switch (cc) {
                case 0: out = z; return true;
                case 1: out = cmpw(Op::Ne, r, zero); return true;
                case 2: out = c; return true;
                case 3: out = cmpw(Op::UGe, r, a); return true;
                case 4: out = bool2(Op::And, c, cmpw(Op::Ne, r, zero)); return true;
                case 5: out = bool2(Op::Or, cmpw(Op::UGe, r, a), z); return true;
                case 6: out = nv_eq; return true;
                case 7: out = bool2(Op::Ne, n, v); return true;
                case 8: out = bool2(Op::And, cmpw(Op::Ne, r, zero), nv_eq); return true;
                case 9: out = bool2(Op::Or, z, bool2(Op::Ne, n, v)); return true;
                case 10: out = n; return true;
                case 11: out = cmpw(Op::Ge, r, zero, true); return true;
                case 12: out = v; return true;                     // VS
                case 13: out = bool2(Op::Eq, v, Operand::make_imm(0, w)); return true;
                default: return false;
            }
        }
    }
    return false;
}

bool A64Lifter::condition(int cc, Operand& out) {
    if (!flags_.valid) {
        // No single predecessor expression: the flags arrive through the
        // NZCV cell (SSA phi at the join). Compiler-generated code never
        // reads NZCV before setting it on every path, so the cell is
        // defined wherever this is reached.
        if (nzcv_condition(cc, out)) return true;
        mark_incomplete("branch condition depends on unmodelled flags",
                        here());
        return false;
    }
    Operand taken;
    if (!flag_expr(cc, taken)) {
        mark_incomplete("condition code not modelled (overflow)", here());
        return false;
    }
    if (!flags_.conditional) {
        out = taken;
        return true;
    }
    // Conditional compare: when the guard is false the NZCV bits are the literal
    // immediate, so the truth of cc is a compile-time constant there.
    const bool other = nzcv_holds(cc, flags_.else_nzcv);
    out = Operand::make_loc(compute(
        Op::Select, {flags_.guard, taken, Operand::make_imm(other ? 1 : 0, 1)}, 1));
    return true;
}

// Jump-table recovery. The compiler forms a dispatch as
//   adr  x8, table
//   ldrsw x9, [x8, w0, uxtw #2]     ; signed offset entry
//   add  x8, x8, x9
//   br   x8
// or, for a computed goto, loads an absolute code pointer (`ldr x15,
// [x13, w12, uxtw #3]; br x15`). Neither shape names its targets in an
// immediate, so they are recovered from the table contents in the binary:
// every definition of the branch register must be a load from the same
// constant table (formed the same way), the table must live in immutable
// data, and entries are read until one lands outside this function's
// instruction stream. The load/add that feed the branch are then suppressed
// in the IR (the switch term carries the dispatch), because the loaded
// address itself is meaningless in the reconstruction.
void A64Lifter::detect_jump_tables() {
    jump_tables_.clear();
    table_insn_addrs_.clear();
    table_load_index_.clear();
    table_index_temps_.clear();
    const size_t n = range_->count();
    std::set<uint64_t> insn_addrs;
    for (size_t i = 0; i < n; ++i) insn_addrs.insert(range_->insns()[i].address);

    auto is_store = [](const std::string& mn) {
        return mn == "str" || mn == "stur" || mn == "strb" || mn == "sturb" ||
               mn == "strh" || mn == "sturh" || mn == "stp" || mn == "stlr" ||
               mn == "stlrb" || mn == "stlrh" || mn.rfind("st1", 0) == 0 ||
               mn.rfind("st2", 0) == 0 || mn.rfind("st3", 0) == 0 ||
               mn.rfind("st4", 0) == 0;
    };
    // Does this instruction write GPR `reg` (as a destination, a pair
    // destination, a writeback base, or a call-clobbered register)?
    auto writes_reg = [&](const cs_insn& ins, unsigned reg) {
        const cs_arm64& a = ins.detail->arm64;
        const std::string mn = ins.mnemonic ? ins.mnemonic : "";
        if (mn == "bl" || mn == "blr") {
            A64Reg r;
            return map_reg(reg, r) && (r.cell <= 18 || r.cell == a64::X30);
        }
        if (a.writeback) {
            for (int i = 0; i < a.op_count; ++i)
                if (a.operands[i].type == ARM64_OP_MEM && a.operands[i].mem.base == reg)
                    return true;
        }
        if (is_store(mn) || mn == "cmp" || mn == "cmn" || mn == "tst" ||
            mn == "fcmp" || mn == "fcmpe" || mn == "b" || mn.rfind("b.", 0) == 0 ||
            mn == "cbz" || mn == "cbnz" || mn == "tbz" || mn == "tbnz" ||
            mn == "br" || mn == "ret")
            return false;
        if ((mn == "ldp" || mn == "ldpsw") && a.op_count >= 2 &&
            a.operands[1].type == ARM64_OP_REG && a.operands[1].reg == reg)
            return true;
        return a.op_count > 0 && a.operands[0].type == ARM64_OP_REG &&
               a.operands[0].reg == reg;
    };

    struct LoadInfo {
        uint64_t base = 0;
        uint8_t entry_size = 0;
        bool sign_extend = false;
        uint16_t index_cell = 0;
        uint8_t index_width = 4;
        unsigned index_reg = 0;
        unsigned base_reg = 0;
        bool consistent = true;
        std::vector<uint64_t> load_addrs;
    };
    struct TargetInfo {
        LoadInfo load;
        // The constant the offset entry is added to: the table base for
        // ldrsw offsets, a separate case-body base for ldrb offsets
        // (`adr x11, cases; ldrb w12, [x10, x9]; add x11, x11, x12, lsl #2`).
        uint64_t add_base = 0;
        unsigned shift = 0;
        bool absolute = false;
        bool consistent = true;
        std::vector<uint64_t> add_addrs;
    };
    // Register identity is the IR cell, not the Capstone register: a table
    // offset loaded into w12 is consumed as x12, and keying by the raw
    // register would lose that definition.
    auto cell_of = [](unsigned reg) -> int {
        A64Reg r;
        return map_reg(reg, r) ? int(r.cell) : -1;
    };
    std::map<int, uint64_t> const_reg;   // cell -> known constant value
    std::map<int, LoadInfo> load_info;   // cell -> table load that defined it
    std::map<int, TargetInfo> target_info;

    auto clear_reg = [&](int cell) {
        const_reg.erase(cell);
        load_info.erase(cell);
        target_info.erase(cell);
    };

    for (size_t i = 0; i < n; ++i) {
        const cs_insn& ins = range_->insns()[i];
        const cs_arm64& a = ins.detail->arm64;
        const std::string mn = ins.mnemonic ? ins.mnemonic : "";
        auto op = [&](int k) -> const cs_arm64_op& { return a.operands[k]; };

        if (mn == "br" && a.op_count >= 1 && op(0).type == ARM64_OP_REG) {
            const int reg = cell_of(op(0).reg);
            TargetInfo ti;
            bool have = false;
            auto tit = target_info.find(reg);
            auto lit = load_info.find(reg);
            if (tit != target_info.end() && tit->second.consistent &&
                tit->second.load.consistent) {
                ti = tit->second;
                have = true;
            } else if (lit != load_info.end() && lit->second.consistent &&
                       lit->second.entry_size == 8) {
                ti.load = lit->second;
                ti.absolute = true;
                have = true;
            }
            if (binoryx_env::get("BINORYX_DEBUG_JT"))
                fprintf(stderr, "JT? %s br@%llx reg=%d have=%d\n", fn_.name.c_str(),
                        (unsigned long long)ins.address, reg, int(have));
            if (have) {
                const Section* sec = bin_.section_containing(ti.load.base);
                const bool immutable =
                    sec && !sec->executable &&
                    (!sec->writable || sec->name == ".data.rel.ro" ||
                     sec->name.rfind(".rodata", 0) == 0);
                if (immutable) {
                    JumpTable jt;
                    jt.index_cell = ti.load.index_cell;
                    jt.index_width = ti.load.index_width;
                    // Bound the table: an adjacent table's entries also land
                    // inside this function, so reading until an out-of-range
                    // target would absorb them as extra cases. The table's
                    // own symbol size, the next symbol in the section, and
                    // the section end each bound it when present.
                    uint64_t bound = sec->addr + sec->size;
                    for (const auto& sym : bin_.symbols) {
                        if (!sym.defined) continue;
                        if (sym.value == ti.load.base && sym.size > 0)
                            bound = std::min(bound, ti.load.base + sym.size);
                        else if (sym.value > ti.load.base && sym.value < bound &&
                                 bin_.section_containing(sym.value) == sec)
                            bound = sym.value;
                    }
                    const uint64_t max_entries =
                        bound > ti.load.base
                            ? std::min<uint64_t>(1024, (bound - ti.load.base) /
                                                           ti.load.entry_size)
                            : 0;
                    for (uint64_t k = 0; k < max_entries; ++k) {
                        const uint8_t* e = bin_.vaddr_to_ptr(
                            ti.load.base + k * ti.load.entry_size, ti.load.entry_size);
                        if (!e) break;
                        uint64_t raw = 0;
                        for (int b = 0; b < ti.load.entry_size; ++b)
                            raw |= uint64_t(e[bin_.is_little ? b : ti.load.entry_size - 1 - b])
                                   << (8 * b);
                        if (ti.absolute && ti.load.entry_size == 8) {
                            // A relocated code-pointer table holds zeroes in
                            // the file; the target is the relocation addend.
                            const uint64_t slot = ti.load.base + k * 8;
                            for (const auto& rel : bin_.relocations) {
                                if (rel.offset != slot) continue;
                                raw = rel.addend;
                                if (rel.has_symbol)
                                    for (const auto& s : bin_.symbols)
                                        if (s.defined && s.name == rel.symbol) {
                                            raw += s.value;
                                            break;
                                        }
                                break;
                            }
                        }
                        int64_t entry = int64_t(raw);
                        if (ti.load.sign_extend && ti.load.entry_size < 8) {
                            const unsigned bits = unsigned(ti.load.entry_size) * 8;
                            if (raw & (1ull << (bits - 1))) entry -= int64_t(1ull << bits);
                        }
                        const uint64_t target =
                            ti.absolute ? raw
                                        : uint64_t(int64_t(ti.add_base) +
                                                   (entry << ti.shift));
                        if (!insn_addrs.count(target)) break;
                        jt.cases.emplace_back(k, target);
                    }
                    if (binoryx_env::get("BINORYX_DEBUG_JT"))
                        fprintf(stderr, "JT %s br@%llx base=%llx add_base=%llx cases=%zu\n",
                                fn_.name.c_str(), (unsigned long long)ins.address,
                                (unsigned long long)ti.load.base,
                                (unsigned long long)ti.add_base, jt.cases.size());
                    if (jt.cases.size() >= 2) {
                        jt.load_addr = ti.load.load_addrs.empty()
                                           ? 0
                                           : ti.load.load_addrs.back();
                        jump_tables_[ins.address] = jt;
                        for (uint64_t la : ti.load.load_addrs) {
                            table_insn_addrs_.insert(la);
                            table_load_index_[la] = {ti.load.index_cell,
                                                     ti.load.index_width};
                        }
                        for (uint64_t aa : ti.add_addrs) table_insn_addrs_.insert(aa);
                    }
                }
            }
            continue;
        }

        // Constant definitions: adr/adrp, mov imm, add reg, const-reg, imm.
        bool handled = false;
        if ((mn == "adr" || mn == "adrp") && a.op_count == 2 &&
            op(0).type == ARM64_OP_REG && op(1).type == ARM64_OP_IMM) {
            clear_reg(cell_of(op(0).reg));
            const_reg[cell_of(op(0).reg)] = uint64_t(op(1).imm);
            handled = true;
        } else if (mn == "mov" && a.op_count == 2 && op(0).type == ARM64_OP_REG &&
                   op(1).type == ARM64_OP_IMM) {
            clear_reg(cell_of(op(0).reg));
            const_reg[cell_of(op(0).reg)] = uint64_t(op(1).imm);
            handled = true;
        } else if (mn == "add" && a.op_count == 3 && op(0).type == ARM64_OP_REG &&
                   op(1).type == ARM64_OP_REG && op(2).type == ARM64_OP_IMM &&
                   const_reg.count(cell_of(op(1).reg))) {
            const uint64_t v = const_reg[cell_of(op(1).reg)] + uint64_t(op(2).imm);
            clear_reg(cell_of(op(0).reg));
            const_reg[cell_of(op(0).reg)] = v;
            handled = true;
        }
        if (handled) continue;

        // Table load: ldr/ldrsw/ldrb/ldrh from [const-base, index, ext #shift].
        const bool is_table_load =
            (mn == "ldr" || mn == "ldrsw" || mn == "ldrb" || mn == "ldrh" ||
             mn == "ldrsb" || mn == "ldrsh") &&
            a.op_count == 2 && op(0).type == ARM64_OP_REG &&
            op(1).type == ARM64_OP_MEM && op(1).mem.index != ARM64_REG_INVALID &&
            const_reg.count(cell_of(op(1).mem.base));
        if (is_table_load) {
            LoadInfo li;
            li.base = const_reg[cell_of(op(1).mem.base)] + uint64_t(int64_t(op(1).mem.disp));
            li.base_reg = op(1).mem.base;
            li.index_reg = op(1).mem.index;
            A64Reg ir;
            if (map_reg(li.index_reg, ir)) {
                li.index_cell = ir.cell;
                li.index_width = ir.width;
            }
            li.entry_size = (mn == "ldrb" || mn == "ldrsb")   ? 1
                            : (mn == "ldrh" || mn == "ldrsh") ? 2
                            : (mn == "ldrsw")                 ? 4
                                                              : op_width(&op(0));
            li.sign_extend = (mn == "ldrsw" || mn == "ldrsb" || mn == "ldrsh");
            const int dest = cell_of(op(0).reg);
            auto prev = load_info.find(dest);
            if (prev != load_info.end() &&
                (prev->second.base != li.base ||
                 prev->second.entry_size != li.entry_size ||
                 prev->second.index_cell != li.index_cell)) {
                prev->second.consistent = false;
                prev->second.load_addrs.push_back(ins.address);
            } else {
                if (prev != load_info.end()) li.load_addrs = prev->second.load_addrs;
                li.load_addrs.push_back(ins.address);
                load_info[dest] = li;
            }
            const_reg.erase(dest);
            target_info.erase(dest);
            continue;
        }

        // Target formation: add xd, xbase, xoffset [, lsl #shift] (either order).
        if (mn == "add" && a.op_count == 3 && op(0).type == ARM64_OP_REG &&
            op(1).type == ARM64_OP_REG && op(2).type == ARM64_OP_REG) {
            for (int swap = 0; swap < 2; ++swap) {
                const int base_r = cell_of(op(1 + swap).reg);
                const int off_r = cell_of(op(2 - swap).reg);
                auto lit = load_info.find(off_r);
                if (lit == load_info.end() || !const_reg.count(base_r)) continue;
                TargetInfo ti;
                ti.load = lit->second;
                ti.add_base = const_reg[base_r];
                ti.shift = (op(2 - swap).shift.type == ARM64_SFT_LSL)
                               ? unsigned(op(2 - swap).shift.value)
                               : 0;
                const int dest = cell_of(op(0).reg);
                auto prev = target_info.find(dest);
                if (prev != target_info.end() &&
                    (prev->second.load.base != ti.load.base ||
                     prev->second.add_base != ti.add_base ||
                     prev->second.shift != ti.shift)) {
                    prev->second.consistent = false;
                    prev->second.add_addrs.push_back(ins.address);
                } else {
                    if (prev != target_info.end()) ti.add_addrs = prev->second.add_addrs;
                    ti.add_addrs.push_back(ins.address);
                    target_info[dest] = ti;
                }
                const_reg.erase(dest);
                load_info.erase(dest);
                handled = true;
                break;
            }
            if (handled) continue;
        }

        // Anything else invalidates the registers it writes.
        if (mn == "bl" || mn == "blr") {
            std::vector<int> dead;
            auto clobbered = [](int cell) { return cell <= 18 || cell == a64::X30; };
            for (const auto& kv : const_reg)
                if (clobbered(kv.first)) dead.push_back(kv.first);
            for (const auto& kv : load_info)
                if (clobbered(kv.first)) dead.push_back(kv.first);
            for (const auto& kv : target_info)
                if (clobbered(kv.first)) dead.push_back(kv.first);
            for (int r : dead) clear_reg(r);
            continue;
        }
        if (a.op_count > 0 && op(0).type == ARM64_OP_REG && writes_reg(ins, op(0).reg))
            clear_reg(cell_of(op(0).reg));
        if ((mn == "ldp" || mn == "ldpsw") && a.op_count >= 2 &&
            op(1).type == ARM64_OP_REG)
            clear_reg(cell_of(op(1).reg));
        if (a.writeback) {
            for (int k = 0; k < a.op_count; ++k)
                if (op(k).type == ARM64_OP_MEM && op(k).mem.base != ARM64_REG_INVALID)
                    clear_reg(cell_of(op(k).mem.base));
        }
    }
}

void A64Lifter::partition() {
    detect_jump_tables();
    const size_t n = range_->count();
    std::set<uint64_t> leaders;
    leaders.insert(fn_.entry);
    for (const auto& kv : jump_tables_)
        for (const auto& c : kv.second.cases) {
            leaders.insert(c.second);
            ++branch_target_hits_[c.second];
        }
    for (size_t i = 0; i < n; ++i) {
        const cs_insn& ins = range_->insns()[i];
        const bool is_jump = DecodedRange::in_group(ins, kGroupJump);
        const bool is_ret = DecodedRange::in_group(ins, kGroupRet);
        if (is_jump) {
            uint64_t t = 0;
            if (a64_branch_target(ins, t)) {
                leaders.insert(t);
                ++branch_target_hits_[t];
            }
            leaders.insert(ins.address + ins.size);
        } else if (is_ret) {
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
                              DecodedRange::in_group(ins, kGroupRet);
            ++j;
            if (ends) break;
        }
        fn_.blocks.push_back(b);
        ++block_id;
        i = j;
    }
    fn_.end = fn_.blocks.empty() ? fn_.entry : fn_.blocks.back().end;
}

namespace {
// Stack effect of one AArch64 instruction (0 when it does not touch SP).
bool a64_sp_effect(const cs_insn& ins, int64_t& delta) {
    delta = 0;
    const cs_arm64& a = ins.detail->arm64;
    const std::string mn = ins.mnemonic ? ins.mnemonic : "";
    auto base_is_sp = [&](const cs_arm64_op& o) {
        return o.type == ARM64_OP_MEM && o.mem.base == ARM64_REG_SP;
    };
    if ((mn == "stp" || mn == "ldp" || mn == "str" || mn == "ldr" || mn == "stur" ||
         mn == "ldur" || mn == "strb" || mn == "ldrb" || mn == "strh" || mn == "ldrh") &&
        a.op_count >= 2 && a.writeback) {
        int mem_idx = -1;
        for (int i = a.op_count - 1; i >= 0; --i)
            if (a.operands[i].type == ARM64_OP_MEM) {
                mem_idx = i;
                break;
            }
        if (mem_idx < 0 || a.operands[mem_idx].mem.base != ARM64_REG_SP) return false;
        if (a.post_index) {
            // The writeback amount is the trailing immediate operand.
            if (a.op_count > mem_idx + 1 && a.operands[mem_idx + 1].type == ARM64_OP_IMM)
                delta = a.operands[mem_idx + 1].imm;
            else
                delta = 0;
        } else {
            delta = a.operands[mem_idx].mem.disp;
        }
        return true;
    }
    if ((mn == "add" || mn == "sub") && a.op_count == 3 && a.operands[0].type == ARM64_OP_REG &&
        a.operands[0].reg == ARM64_REG_SP && a.operands[1].type == ARM64_OP_REG &&
        a.operands[1].reg == ARM64_REG_SP && a.operands[2].type == ARM64_OP_IMM) {
        delta = (mn == "add") ? a.operands[2].imm : -a.operands[2].imm;
        return true;
    }
    return false;
}
}  // namespace

void A64Lifter::analyse_stack() {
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
        const cs_insn& ins = range_->insns()[last];
        const std::string mn = ins.mnemonic ? ins.mnemonic : "";
        const bool is_ret = DecodedRange::in_group(ins, kGroupRet);
        const bool unconditional = mn == "b" || mn == "br" || mn == "braa" ||
                                   mn == "brab" || mn == "braaz" || mn == "brabz";
        uint64_t t = 0;
        if (DecodedRange::in_group(ins, kGroupJump) && a64_branch_target(ins, t))
            succ[bi].push_back(t);
        auto jt = jump_tables_.find(ins.address);
        if (jt != jump_tables_.end()) {
            for (const auto& c : jt->second.cases) succ[bi].push_back(c.second);
        } else if (!is_ret && !unconditional) {
            // An unconditional branch has no fallthrough edge; adding one
            // poisoned the next block's stack height with this block's
            // (the block after a `b` is usually a join reached with a
            // different frame height).
            succ[bi].push_back(ins.address + ins.size);
        }
    }

    if (binoryx_env::get("BINORYX_DEBUG_SP")) {
        fprintf(stderr, "SP %s: fp_off=%lld\n", fn_.name.c_str(), (long long)fp_off_);
        for (size_t i = 0; i < nb; ++i) {
            fprintf(stderr, "  b%zu @%llx..%llx succ=", i,
                    (unsigned long long)fn_.blocks[i].start,
                    (unsigned long long)fn_.blocks[i].end);
            for (uint64_t s2 : succ[i]) fprintf(stderr, "%llx ", (unsigned long long)s2);
            fprintf(stderr, "\n");
        }
    }
    // A block reached with two different stack heights has no single
    // height: mark it conflicted (unknown) instead of keeping whichever
    // predecessor was visited first, which silently mis-addressed every
    // stack slot in the block on the other path.
    std::vector<char> sp_conflict(nb, 0);
    bool changed = true;
    int guard = 0;
    while (changed && guard++ < 128) {
        changed = false;
        for (size_t bi = 0; bi < nb; ++bi) {
            if (sp_in_[bi] == kUnknownSp || sp_conflict[bi]) continue;
            int64_t sp = sp_in_[bi];
            bool unknown = false;
            for (size_t k = 0; k < insn_block_.size(); ++k) {
                if (insn_block_[k] != bi) continue;
                const cs_insn& ins = range_->insns()[k];
                const std::string mn = ins.mnemonic ? ins.mnemonic : "";
                int64_t d = 0;
                if (a64_sp_effect(ins, d)) {
                    sp += d;
                } else if (mn == "ret") {
                    unknown = true;
                } else if (mn == "mov" && ins.detail->arm64.op_count == 2 &&
                           ins.detail->arm64.operands[0].type == ARM64_OP_REG &&
                           ins.detail->arm64.operands[0].reg == ARM64_REG_SP) {
                    // `mov sp, x29` restores the frame height; anything else that
                    // writes SP from a register leaves it unknown.
                    if (ins.detail->arm64.operands[1].type == ARM64_OP_REG &&
                        ins.detail->arm64.operands[1].reg == ARM64_REG_X29 &&
                        fp_off_ != kUnknownSp) {
                        sp = fp_off_;
                    } else {
                        unknown = true;
                    }
                } else if ((mn == "add" || mn == "sub") &&
                           ins.detail->arm64.op_count == 3 &&
                           ins.detail->arm64.operands[0].type == ARM64_OP_REG &&
                           ins.detail->arm64.operands[0].reg == ARM64_REG_SP &&
                           ins.detail->arm64.operands[1].type == ARM64_OP_REG &&
                           ins.detail->arm64.operands[1].reg == ARM64_REG_X29 &&
                           ins.detail->arm64.operands[2].type == ARM64_OP_IMM &&
                           fp_off_ != kUnknownSp) {
                    // `add sp, x29, #imm`: epilogue frame teardown.
                    sp = fp_off_ + (mn == "add" ? ins.detail->arm64.operands[2].imm
                                                : -ins.detail->arm64.operands[2].imm);
                } else if ((mn == "add" || mn == "sub") &&
                           ins.detail->arm64.op_count >= 2 &&
                           ins.detail->arm64.operands[0].type == ARM64_OP_REG &&
                           ins.detail->arm64.operands[0].reg == ARM64_REG_SP) {
                    // Dynamic allocation (`sub sp, sp, x0`) or SP derived from
                    // another register: the height is no longer a constant.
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
            for (uint64_t sa : succ[bi]) {
                auto it = start_to_block.find(sa);
                if (it == start_to_block.end()) continue;
                const size_t si = it->second;
                if (sp_conflict[si]) continue;
                if (sp_in_[si] == kUnknownSp) {
                    sp_in_[si] = sp;
                    changed = true;
                } else if (sp_in_[si] != sp) {
                    sp_conflict[si] = 1;
                    sp_in_[si] = kUnknownSp;
                    sp_out_[si] = kUnknownSp;
                    changed = true;
                }
            }
        }
    }
}

void A64Lifter::detect_frame_pointer() {
    has_frame_pointer_ = false;
    fp_off_ = kUnknownSp;
    const size_t n = std::min<size_t>(range_->count(), 8);
    for (size_t i = 0; i < n; ++i) {
        const cs_insn& ins = range_->insns()[i];
        const cs_arm64& a = ins.detail->arm64;
        const std::string mn = ins.mnemonic ? ins.mnemonic : "";
        // Frame pointer setup appears as `mov x29, sp` or `add x29, sp, #imm`
        // (clang uses the latter when it keeps a frame pointer with a red zone).
        const bool fp_from_sp =
            a.op_count >= 2 && a.operands[0].type == ARM64_OP_REG &&
            a.operands[0].reg == ARM64_REG_X29 && a.operands[1].type == ARM64_OP_REG &&
            a.operands[1].reg == ARM64_REG_SP;
        if (mn == "mov" && fp_from_sp) {
            has_frame_pointer_ = true;
            fn_.uses_frame_pointer = true;
            int64_t sp = 0;
            for (size_t k = 0; k <= i; ++k) {
                int64_t d = 0;
                if (a64_sp_effect(range_->insns()[k], d)) sp += d;
            }
            fp_off_ = sp;
            fn_.frame_base_off = sp;
            return;
        }
        if (mn == "add" && fp_from_sp && a.op_count == 3 && a.operands[2].type == ARM64_OP_IMM) {
            has_frame_pointer_ = true;
            fn_.uses_frame_pointer = true;
            int64_t sp = 0;
            for (size_t k = 0; k <= i; ++k) {
                int64_t d = 0;
                if (a64_sp_effect(range_->insns()[k], d)) sp += d;
            }
            fp_off_ = sp + a.operands[2].imm;
            fn_.frame_base_off = fp_off_;
            return;
        }
    }
}

bool A64Lifter::lift_insn(const cs_insn& insn, int64_t& cur_sp, bool& terminates) {
    terminates = false;
    const cs_arm64& a = insn.detail->arm64;
    const std::string mn = insn.mnemonic ? insn.mnemonic : "";
    cur_mnemonic_ = mn;
    cur_insn_addr_ = insn.address;
    cur_sp_ = cur_sp;
    const uint8_t w = op_width(a.op_count > 0 ? &a.operands[0] : nullptr);
    auto op = [&](int i) -> const cs_arm64_op& { return a.operands[i]; };
    const bool writes_sp =
        (a.op_count > 0 && a.operands[0].type == ARM64_OP_REG && a.operands[0].reg == ARM64_REG_SP);

    // The table load (and target-forming add) of a recovered jump table:
    // the Switch term at the `br` carries the dispatch, and the loaded code
    // address has no meaning in the reconstruction.
    if (table_insn_addrs_.count(insn.address)) {
        auto li = table_load_index_.find(insn.address);
        if (li != table_load_index_.end()) {
            Operand idx = Operand::make_loc(Location::reg_loc(li->second.first, 8));
            if (li->second.second < 8)
                idx = Operand::make_loc(compute(Op::Cast, {idx}, li->second.second));
            Location v = Location::temp_loc(new_temp(), li->second.second);
            assign(v, idx);
            table_index_temps_[insn.address] = v;
        }
        return true;
    }

    // ---- scalar floating point -------------------------------------------
    // s/d register arithmetic, comparison and conversion. `fmov` between two
    // FP registers and `fmov s/d, #imm` are scalar FP too; the fmov forms
    // that cross to a general register stay with the vector path below.
    {
        static const char* kFp[] = {
            "fadd", "fsub", "fmul", "fdiv", "fmax", "fmin", "fmaxnm", "fminnm",
            "fnmul", "fsqrt", "fabs", "fneg", "fcmp", "fcmpe", "fccmp", "fccmpe",
            "fcsel", "fcvt", "scvtf", "ucvtf", "fcvtzs", "fcvtzu", "fcvtns",
            "fcvtnu", "fcvtas", "fcvtau", "fcvtms", "fcvtmu", "fcvtps", "fcvtpu",
            "frintn", "frintz", "frinti", "frintp", "frintm", "frinta", "frintx",
            "fmadd", "fmsub", "fnmadd", "fnmsub", "fmulx", "frecpe", "frsqrte",
            "fcvtxn",
        };
        bool is_fp = false;
        for (const char* f : kFp)
            if (mn == f) is_fp = true;
        if (mn == "fmov" && a.op_count >= 2 &&
            (op(1).type == ARM64_OP_FP ||
             (op(0).type == ARM64_OP_REG && op(1).type == ARM64_OP_REG &&
              vec_lane_index(op(0).reg) >= 0 && vec_lane_index(op(1).reg) >= 0)))
            is_fp = true;
        if (is_fp) return lift_fp_insn(insn, a, mn, cur_sp);
    }

    // ---- NEON ------------------------------------------------------------
    // Anything that writes a v/q register is handled by the vector path, which
    // models the register as two 64-bit halves. Scalar and FP forms that target
    // d/s/h/b registers stay with the scalar paths below (and are reported as
    // unsupported, since there is no floating-point model).
    if (a.op_count > 0 && op(0).type == ARM64_OP_REG && vec_reg_index(op(0).reg) >= 0)
        return lift_vector_insn(insn, a, mn, cur_sp);
    // Some NEON instructions name the register through a lane alias instead of
    // a v/q register: `ldr d16, [x9, #0x2f0]` loads the low 64 bits of v16,
    // `addv s0, v0.4s` reduces into lane 0, and `fmov` moves a value between the
    // two register files. None of them is a scalar op, and none has a v
    // destination, so the dispatch above does not see them.
    if (a.op_count >= 1 && op(0).type == ARM64_OP_REG && vec_lane_index(op(0).reg) >= 0 &&
        (mn == "ldr" || mn == "ldur" || mn == "str" || mn == "stur" || mn == "ldp" ||
         mn == "stp" || mn == "addv" || mn == "dup" || mn == "mov" || mn == "movi" ||
         (mn == "fmov" && a.op_count >= 2 && op(1).type == ARM64_OP_REG &&
          vec_lane_index(op(1).reg) < 0)))
        return lift_vector_insn(insn, a, mn, cur_sp);
    // fmov in the other direction: a vector lane moved out to a general register.
    if (mn == "fmov" && a.op_count >= 2 && op(1).type == ARM64_OP_REG &&
        vec_lane_index(op(1).reg) >= 0)
        return lift_vector_insn(insn, a, mn, cur_sp);
    // A vector lane moved into a general register (`mov x0, v0.d[1]`, the UMOV
    // alias) is an extract, not a copy: it is how compilers get an integer out
    // of a vector without a floating-point move.
    if ((mn == "mov" || mn == "umov") && a.op_count == 2 && op(0).type == ARM64_OP_REG &&
        vec_reg_index(op(0).reg) < 0 && op(1).type == ARM64_OP_REG &&
        vec_reg_index(op(1).reg) >= 0) {
        const uint8_t esz = vas_esize(op(1).vas) ? vas_esize(op(1).vas) : uint8_t(8);
        VecVal s;
        if (!vec_read(op(1), s, cur_sp)) return false;
        const unsigned lane = op(1).vector_index >= 0 ? unsigned(op(1).vector_index) : 0u;
        const unsigned bitoff = lane * unsigned(esz) * 8u;
        Operand v = (bitoff < 64u) ? s.lo : s.hi;
        const unsigned sh = (bitoff < 64u) ? bitoff : bitoff - 64u;
        if (sh) v = Operand::make_loc(compute(Op::Shr, {v, Operand::make_imm(sh, 8)}, 8));
        if (esz < 8) {
            const uint64_t m = (1ull << (8u * esz)) - 1ull;
            v = Operand::make_loc(compute(Op::And, {v, Operand::make_imm(m, 8)}, 8));
        }
        return write_operand(op(0), v, w, cur_sp);
    }

    // ---- moves -----------------------------------------------------------
    if (mn == "mov") {
        if (a.op_count != 2) return false;
        if (writes_sp) return true;  // modelled by stack analysis
        const bool src_is_sp = op(1).type == ARM64_OP_REG && op(1).reg == ARM64_REG_SP;
        const bool dst_is_fp = op(0).type == ARM64_OP_REG && op(0).reg == ARM64_REG_X29;
        // `mov x29, sp` establishes the frame pointer; `mov sp, x29` tears it
        // down. Both are frame bookkeeping, not data movement.
        if (src_is_sp && dst_is_fp && has_frame_pointer_) return true;
        if (src_is_sp && cur_sp != kUnknownSp) {
            Operand addr = Operand::make_loc(compute_imm(Op::AddrOf, uint64_t(cur_sp), 8));
            return write_operand(op(0), addr, 8, cur_sp);
        }
        Operand v;
        if (!read_operand(op(1), w, v, cur_sp)) return false;
        return write_operand(op(0), v, w, cur_sp);
    }
    if (mn == "movz" || mn == "movk" || mn == "movn") {
        if (a.op_count < 2) return false;
        Operand v;
        if (!read_operand(op(1), w, v, cur_sp)) return false;
        // The `lsl #16/#32/#48` of a wide move hangs off the immediate operand in
        // Capstone; older encodings put it in a third operand. Both forms occur.
        uint16_t shift = 0;
        if (op(1).shift.type == ARM64_SFT_LSL)
            shift = uint16_t(op(1).shift.value);
        else if (a.op_count == 3 && op(2).type == ARM64_OP_IMM)
            shift = uint16_t(op(2).imm);
        if (mn == "movn") {
            // movn xd, #imm, lsl #s is ~(imm << s), not (~imm) << s: the
            // low bits below the shift are ones, not zeroes.
            if (shift)
                v = Operand::make_loc(
                    compute(Op::Shl, {v, Operand::make_imm(shift, w)}, w));
            Operand inv = Operand::make_loc(compute(Op::Not, {v}, w));
            return write_operand(op(0), inv, w, cur_sp);
        }
        if (shift)
            v = Operand::make_loc(compute(Op::Shl, {v, Operand::make_imm(shift, w)}, w));
        if (mn == "movz") return write_operand(op(0), v, w, cur_sp);
        // movk: insert 16 bits into the current value.
        Operand old;
        if (!read_operand(op(0), w, old, cur_sp)) return false;
        const uint64_t mask = ~(uint64_t(0xffff) << shift);
        Operand keep = Operand::make_loc(compute(Op::And, {old, Operand::make_imm(mask, w)}, w));
        Operand merged = Operand::make_loc(compute(Op::Or, {keep, v}, w));
        return write_operand(op(0), merged, w, cur_sp);
    }
    if (mn == "adrp") {
        if (a.op_count != 2) return false;
        Operand v;
        if (!read_operand(op(1), 8, v, cur_sp)) return false;
        return write_operand(op(0), v, 8, cur_sp);
    }
    if (mn == "adr") {
        Operand v;
        if (!read_operand(op(1), 8, v, cur_sp)) return false;
        return write_operand(op(0), v, 8, cur_sp);
    }
    if (mn == "negs") {
        Operand v;
        if (!read_operand(op(1), w, v, cur_sp)) return false;
        Operand r = Operand::make_loc(compute(Op::Neg, {v}, w));
        // NEGS is SUBS with a zero minuend, so the flags compare 0 against v.
        set_flags(Operand::make_imm(0, w), v, w, &r);
        return write_operand(op(0), r, w, cur_sp);
    }
    if (mn == "mvn") {
        Operand v;
        if (!read_operand(op(1), w, v, cur_sp)) return false;
        Operand r = Operand::make_loc(compute(Op::Not, {v}, w));
        return write_operand(op(0), r, w, cur_sp);
    }
    if (mn == "neg") {
        Operand v;
        if (!read_operand(op(1), w, v, cur_sp)) return false;
        Operand r = Operand::make_loc(compute(Op::Neg, {v}, w));
        return write_operand(op(0), r, w, cur_sp);
    }
    if (mn == "ubfx" || mn == "sbfx" || mn == "ubfiz" || mn == "sbfiz" || mn == "bfxil" ||
        mn == "bfi") {
        if (a.op_count < 4) return false;
        Operand src;
        if (!read_operand(op(1), w, src, cur_sp)) return false;
        const uint64_t lsb = uint64_t(op(2).imm);
        const uint64_t width = uint64_t(op(3).imm);
        const uint64_t reg_bits = uint64_t(w) * 8;
        if (width == 0 || width > reg_bits || lsb + width > reg_bits) {
            mark_incomplete("bitfield width out of range", insn.address);
            return false;
        }
        const uint64_t mask = (width >= 64) ? ~0ull : ((1ull << width) - 1ull);
        auto and_mask = [&](Operand v, uint64_t m) {
            return Operand::make_loc(compute(Op::And, {v, Operand::make_imm(m, w)}, w));
        };
        // Sign-extend a field of `width` bits to the register width.
        auto sext = [&](Operand v) {
            if (width >= reg_bits) return v;
            const uint64_t sh = reg_bits - width;
            Operand l = Operand::make_loc(compute(Op::Shl, {v, Operand::make_imm(sh, w)}, w));
            return Operand::make_loc(compute(Op::Sar, {l, Operand::make_imm(sh, w)}, w, true));
        };
        if (mn == "ubfx" || mn == "sbfx") {
            Operand field = src;
            if (lsb)
                field = Operand::make_loc(compute(Op::Shr, {src, Operand::make_imm(lsb, w)}, w));
            field = and_mask(field, mask);
            if (mn == "sbfx") field = sext(field);
            return write_operand(op(0), field, w, cur_sp);
        }
        // Insert forms. BFXIL takes its field from bits [lsb+width-1:lsb] of the
        // source and writes it at the low end of the destination; BFI, UBFIZ and
        // SBFIZ take the low bits of the source and write them at `lsb`.
        // Only BFI/BFXIL preserve the destination bits outside the field:
        // UBFIZ zeroes them and SBFIZ sign-fills above the field (the SBFM
        // alias semantics; cross-checked against rizin's arm_il64 bitfield
        // lifter, LGPL-3.0 — idea only, reimplemented here). Reading the old
        // destination for UBFIZ made `ubfiz x8, x1, #1, #16` depend on the
        // uninitialised x8 (44_manyargs fx_eight_wide).
        if (mn == "ubfiz" || mn == "sbfiz") {
            Operand field = and_mask(src, mask);
            if (mn == "sbfiz") field = sext(field);
            if (lsb)
                field = Operand::make_loc(
                    compute(Op::Shl, {field, Operand::make_imm(lsb, w)}, w));
            return write_operand(op(0), field, w, cur_sp);
        }
        Operand dst_old;
        if (!read_operand(op(0), w, dst_old, cur_sp)) return false;
        if (mn == "bfxil") {
            Operand field = src;
            if (lsb)
                field = Operand::make_loc(compute(Op::Shr, {src, Operand::make_imm(lsb, w)}, w));
            field = and_mask(field, mask);
            Operand keep = and_mask(dst_old, ~mask);
            Operand merged = Operand::make_loc(compute(Op::Or, {keep, field}, w));
            return write_operand(op(0), merged, w, cur_sp);
        }
        Operand field = and_mask(src, mask);
        if (lsb)
            field = Operand::make_loc(compute(Op::Shl, {field, Operand::make_imm(lsb, w)}, w));
        const uint64_t keep_mask = ~(mask << lsb);
        Operand keep = and_mask(dst_old, keep_mask);
        Operand merged = Operand::make_loc(compute(Op::Or, {keep, field}, w));
        return write_operand(op(0), merged, w, cur_sp);
    }
    if (mn == "sxtw" || mn == "uxtw" || mn == "sxth" || mn == "uxth" || mn == "sxtb" ||
        mn == "uxtb") {
        const uint8_t sw = (mn == "sxtw" || mn == "uxtw") ? 4 : (mn == "sxth" || mn == "uxth") ? 2 : 1;
        Operand v;
        if (!read_operand(op(1), sw, v, cur_sp)) return false;
        const bool sgn = (mn[0] == 's');
        // The destination width decides where the extension stops: `sxtb w0, w1`
        // leaves the top half of x0 clear, `sxtb x0, w1` fills it.
        Operand r = Operand::make_loc(compute(Op::Cast, {v}, w, sgn));
        return write_operand(op(0), r, w, cur_sp);
    }
    // Prologue and barrier hints. Pointer authentication is transparent to the
    // value flow of a reconstruction (there is no signed pointer to verify), so
    // PACIA/AUTIA and their XPAC counterparts are no-ops here; BTI is a landing
    // pad marker and the barriers order memory without producing a value.
    // CLREX clears the local exclusive monitor. It produces no value and
    // invalidates nothing the reconstruction models: the exclusive pair itself
    // is already lifted as an ordinary load/store (there is no other thread in
    // a decompiled program's model of itself), so the monitor clear is a no-op.
    if (mn == "clrex") return true;
    if (mn == "nop" || mn == "bti" || mn == "hint" || mn == "dmb" || mn == "dsb" ||
        mn == "isb" || mn == "csdb" || mn == "esb" || mn == "prfm" || mn == "prfum" ||
        mn == "paciasp" || mn == "pacibsp" || mn == "autiasp" || mn == "autibsp" ||
        mn == "paciza" || mn == "pacizb" || mn == "autiza" || mn == "autizb" ||
        mn == "xpaci" || mn == "xpacd" || mn == "xpaclri" || mn == "bti")
        return true;
    // rev / rev16 / rev32: byte reversal within the whole register or within
    // each 16/32-bit lane. No C operator does this, so it is a helper call.
    if (mn == "rev" || mn == "rev16" || mn == "rev32") {
        Operand x;
        if (!read_operand(op(1), w, x, cur_sp)) return false;
        const char* helper = (mn == "rev") ? ((w >= 8) ? "binoryx_bswap64" : "binoryx_bswap32")
                              : (mn == "rev16") ? "binoryx_bswap16"
                                                : "binoryx_bswap32";
        Operand r = Operand::make_loc(intrinsic_value(helper, {x}));
        return write_operand(op(0), r, w, cur_sp);
    }
    // CLZ / CLS / RBIT: bit-level operations on the whole register. The width is
    // passed to the helper because a 32-bit CLZ counts within 32 bits, not 64.
    if (mn == "clz" || mn == "cls" || mn == "rbit") {
        Operand x;
        if (!read_operand(op(1), w, x, cur_sp)) return false;
        const char* helper = (mn == "clz") ? "binoryx_clz" : (mn == "cls") ? "binoryx_cls" : "binoryx_rbit";
        Operand r = Operand::make_loc(
            intrinsic_value(helper, {x, Operand::make_imm(uint64_t(w), 8)}));
        return write_operand(op(0), r, w, cur_sp);
    }
    // ror: rotate right within the register width.
    if (mn == "ror") {
        Operand x, n;
        if (!read_operand(op(1), w, x, cur_sp)) return false;
        if (!read_operand(op(2), w, n, cur_sp)) return false;
        Operand r = Operand::make_loc(
            intrinsic_value("binoryx_ror", {x, n, Operand::make_imm(uint64_t(w), 8)}));
        return write_operand(op(0), r, w, cur_sp);
    }
    // extr: the concatenation of two registers shifted right, i.e. a rotate of
    // the pair (op1:op2) into the destination.
    if (mn == "extr") {
        if (a.op_count < 4) return false;
        Operand x, y;
        if (!read_operand(op(1), w, x, cur_sp)) return false;
        if (!read_operand(op(2), w, y, cur_sp)) return false;
        const uint64_t bits = uint64_t(w) * 8;
        const uint64_t n = uint64_t(op(3).imm) % bits;
        Operand r = x;
        if (n) {
            Operand lo = Operand::make_loc(compute(Op::Shr, {x, Operand::make_imm(n, w)}, w));
            Operand hi = Operand::make_loc(
                compute(Op::Shl, {y, Operand::make_imm(bits - n, w)}, w));
            r = Operand::make_loc(compute(Op::Or, {lo, hi}, w));
        }
        return write_operand(op(0), r, w, cur_sp);
    }
    // Load-acquire / store-release: the ordering is a barrier, not data flow, so
    // the value moves like an ordinary load or store.
    if (mn == "ldxr" || mn == "ldaxr" || mn == "ldar" || mn == "ldlar" ||
        mn == "ldxrb" || mn == "ldaxrb" || mn == "ldarb" ||
        mn == "ldxrh" || mn == "ldaxrh" || mn == "ldarh") {
        if (a.op_count < 2) return false;
        uint8_t lw = w;
        if (mn.back() == 'b' && mn != "ldarb") lw = 1;
        else if (mn.back() == 'h' && mn != "ldarh") lw = 2;
        if (mn == "ldarb") lw = 1;
        if (mn == "ldarh") lw = 2;
        Operand v;
        if (!read_operand(op(1), lw, v, cur_sp)) return false;
        return write_operand(op(0), v, w, cur_sp);
    }
    if (mn == "stxr" || mn == "stlxr" || mn == "stxrb" || mn == "stlxrb" ||
        mn == "stxrh" || mn == "stlxrh") {
        if (a.op_count < 3) return false;
        uint8_t sw = w;
        if (mn.back() == 'b') sw = 1;
        else if (mn.back() == 'h') sw = 2;
        Operand v;
        if (!read_operand(op(1), sw, v, cur_sp)) return false;
        if (!write_operand(op(2), v, sw, cur_sp)) return false;
        // The reconstruction is single-threaded, so the exclusive store succeeds.
        return write_operand(op(0), Operand::make_imm(0, 4), 4, cur_sp);
    }
    if (mn == "stlr" || mn == "stllr" || mn == "stlrb" || mn == "stlrh") {
        if (a.op_count < 2) return false;
        uint8_t sw = w;
        if (mn.back() == 'b') sw = 1;
        else if (mn.back() == 'h') sw = 2;
        Operand v;
        if (!read_operand(op(0), sw, v, cur_sp)) return false;
        return write_operand(op(1), v, sw, cur_sp);
    }
    // Pointer authentication, register forms: signing and authenticating
    // are transparent to the value flow of a reconstruction (there is no
    // signed pointer to verify), exactly like the SP forms above.
    if (mn == "pacia" || mn == "pacib" || mn == "pacda" || mn == "pacdb" ||
        mn == "autia" || mn == "autib" || mn == "autda" || mn == "autdb" ||
        mn == "pacga")
        return true;
    // Add/subtract with carry: the multi-precision arithmetic chain
    // (`adds`/`adcs`, `subs`/`sbcs`) compilers emit for __int128 and
    // bignum code. ngc/ngcs are sbc/sbcs with a zero minuend.
    if (mn == "adc" || mn == "adcs" || mn == "sbc" || mn == "sbcs" ||
        mn == "ngc" || mn == "ngcs") {
        const bool add = (mn == "adc" || mn == "adcs");
        const bool sets = (mn == "adcs" || mn == "sbcs" || mn == "ngcs");
        Operand carry;
        if (!condition(2, carry)) return false;  // C flag
        carry = snapshot_operand(
            Operand::make_loc(compute(Op::Cast, {carry}, w)));
        Operand x = Operand::make_imm(0, w), y;
        if (mn == "ngc" || mn == "ngcs") {
            if (!read_operand(op(1), w, y, cur_sp)) return false;
        } else {
            if (a.op_count < 3) return false;
            if (!read_operand(op(1), w, x, cur_sp)) return false;
            if (!read_operand(op(2), w, y, cur_sp)) return false;
        }
        Operand r;
        if (add) {
            Operand s = Operand::make_loc(compute(Op::Add, {x, y}, w));
            r = Operand::make_loc(compute(Op::Add, {s, carry}, w));
        } else {
            // x - y - (1 - C) == x + ~y + C
            Operand ny = Operand::make_loc(compute(Op::Not, {y}, w));
            Operand s = Operand::make_loc(compute(Op::Add, {x, ny}, w));
            r = Operand::make_loc(compute(Op::Add, {s, carry}, w));
        }
        if (sets) set_flags_carry(add, x, y, r, w);
        return write_operand(op(0), r, w, cur_sp);
    }
    // CRC32 (IEEE and Castagnoli polynomials), unrolled bitwise: no C
    // operator and no shared helper expresses it, and the reflected
    // algorithm is eight xor/shift/select steps per data byte.
    if (mn.rfind("crc32", 0) == 0) {
        if (a.op_count < 3) return false;
        const bool castagnoli = mn.size() > 5 && mn[5] == 'c';
        const char sz = mn.back();
        const int data_bytes = sz == 'b' ? 1 : sz == 'h' ? 2 : sz == 'w' ? 4 : 8;
        const uint32_t poly = castagnoli ? 0x82F63B78u : 0xEDB88320u;
        Operand crc, data;
        if (!read_operand(op(1), 4, crc, cur_sp)) return false;
        if (!read_operand(op(2), uint8_t(data_bytes), data, cur_sp)) return false;
        if (data_bytes < 8)
            data = Operand::make_loc(compute(Op::Cast, {data}, 8));
        for (int byte = 0; byte < data_bytes; ++byte) {
            Operand b = data;
            if (byte)
                b = Operand::make_loc(compute(
                    Op::Shr, {data, Operand::make_imm(uint64_t(8 * byte), 8)}, 8));
            b = Operand::make_loc(compute(Op::Cast, {b}, 1));
            b = Operand::make_loc(compute(Op::Cast, {b}, 4));
            crc = Operand::make_loc(compute(Op::Xor, {crc, b}, 4));
            for (int bit = 0; bit < 8; ++bit) {
                Operand lsb = Operand::make_loc(
                    compute(Op::And, {crc, Operand::make_imm(1, 4)}, 4));
                Operand shifted = Operand::make_loc(
                    compute(Op::Shr, {crc, Operand::make_imm(1, 4)}, 4));
                Operand xored = Operand::make_loc(
                    compute(Op::Xor, {shifted, Operand::make_imm(poly, 4)}, 4));
                crc = Operand::make_loc(
                    compute(Op::Select, {lsb, xored, shifted}, 4));
            }
        }
        return write_operand(op(0), crc, 4, cur_sp);
    }
    // LSE atomics (ARMv8.1): single-instruction read-modify-write and
    // compare-and-swap. The reconstruction is single-threaded, so each is
    // a load, a computation and a store of the result, returning the old
    // value. Families: ld<op>/st<op> (st forms return nothing), swp, cas;
    // ordering suffixes a/l/al and size suffixes b/h follow the family.
    {
        static const char* kLse[] = {"ldadd", "ldclr", "ldeor", "ldset",
                                     "ldsmax", "ldsmin", "ldumax", "ldumin",
                                     "stadd", "stclr", "steor", "stset",
                                     "stsmax", "stsmin", "stumax", "stumin",
                                     "swp", "cas"};
        std::string family;
        for (const char* f : kLse) {
            const std::string fam(f);
            if (mn.rfind(fam, 0) != 0) continue;
            const std::string rest = mn.substr(fam.size());
            if (rest.empty() || rest == "a" || rest == "l" || rest == "al" ||
                rest == "b" || rest == "h" || rest == "ab" || rest == "ah" ||
                rest == "lb" || rest == "lh" || rest == "alb" || rest == "alh") {
                family = fam;
                break;
            }
        }
        if (!family.empty()) {
            const bool is_store_only = family.rfind("st", 0) == 0;
            const bool is_cas = family == "cas";
            const int mem_idx = is_store_only ? 1 : 2;
            if (a.op_count <= mem_idx) return false;
            uint8_t aw = w;
            if (mn.find('b', family.size()) != std::string::npos) aw = 1;
            else if (mn.find('h', family.size()) != std::string::npos) aw = 2;
            Operand src;
            if (!read_operand(op(0), aw, src, cur_sp)) return false;
            Operand desired;
            if (is_cas && !read_operand(op(1), aw, desired, cur_sp)) return false;
            MemRef m = resolve_mem(op(mem_idx), aw, cur_sp);
            if (!m.ok) return false;
            Operand old;
            if (m.direct) {
                old = Operand::make_loc(m.loc);
            } else {
                old = Operand::make_loc(
                    compute(Op::Load, {Operand::make_loc(m.loc)}, aw));
            }
            old = snapshot_operand(old);
            const std::string oper = family.substr(2);
            Operand next;
            if (is_cas) {
                Operand eq = Operand::make_loc(compute(Op::Eq, {old, src}, aw));
                next = Operand::make_loc(
                    compute(Op::Select, {eq, desired, old}, aw));
            } else if (family == "swp") {
                next = src;
            } else if (oper == "add") {
                next = Operand::make_loc(compute(Op::Add, {old, src}, aw));
            } else if (oper == "clr") {
                Operand ns = Operand::make_loc(compute(Op::Not, {src}, aw));
                next = Operand::make_loc(compute(Op::And, {old, ns}, aw));
            } else if (oper == "eor") {
                next = Operand::make_loc(compute(Op::Xor, {old, src}, aw));
            } else if (oper == "set") {
                next = Operand::make_loc(compute(Op::Or, {old, src}, aw));
            } else {  // smax/smin/umax/umin
                const bool sgn = oper[0] == 's';
                const bool is_max = oper.substr(1) == "max";
                Operand lt = Operand::make_loc(compute(
                    sgn ? Op::Lt : Op::ULt, {old, src}, aw, sgn));
                next = Operand::make_loc(compute(
                    Op::Select, {lt, is_max ? src : old, is_max ? old : src}, aw));
            }
            if (m.direct) {
                assign(m.loc, next);
            } else {
                RawStmt& s = emit(RawStmt::Kind::Store);
                s.store_addr = m.loc;
                s.srcs.push_back(next);
                s.width = aw;
            }
            if (is_store_only) return true;
            // cas Rs, Rt, [Xn]: Rs is both the expected value and the
            // destination for the old value; every other form returns the
            // old value in Rt (operand 1).
            return write_operand(op(is_cas ? 0 : 1), old, w, cur_sp);
        }
    }

    // ---- arithmetic ------------------------------------------------------
    // A shifted operand carries an optional register extension (sxtb/sxth/sxtw,
    // uxtb/uxth/uxtw) followed by an optional LSL. The extension narrows the
    // operand to 1/2/4 bytes — sign- or zero-extending it — before the shift, so
    // `add w0, w8, w0, sxtb` adds a sign-extended byte, not the whole register.
    auto extend_of = [&](Operand v, uint8_t from, uint8_t to, bool sgn) -> Operand {
        Operand t = Operand::make_loc(compute(Op::Cast, {v}, from, sgn));
        if (to != from) t = Operand::make_loc(compute(Op::Cast, {t}, to, sgn));
        return t;
    };
    auto shift_of = [&](Operand v, const cs_arm64_op& o, uint8_t sw) -> Operand {
        switch (o.ext) {
            case ARM64_EXT_SXTB: v = extend_of(v, 1, sw, true); break;
            case ARM64_EXT_SXTH: v = extend_of(v, 2, sw, true); break;
            case ARM64_EXT_SXTW: v = extend_of(v, 4, sw, true); break;
            case ARM64_EXT_UXTB: v = extend_of(v, 1, sw, false); break;
            case ARM64_EXT_UXTH: v = extend_of(v, 2, sw, false); break;
            case ARM64_EXT_UXTW: v = extend_of(v, 4, sw, false); break;
            default: break;  // UXTX/SXTX are the identity at register width
        }
        if (o.shift.value == 0) return v;
        switch (o.shift.type) {
            case ARM64_SFT_LSL:
            case ARM64_SFT_INVALID:  // an extension with `lsl #n`
                return Operand::make_loc(
                    compute(Op::Shl, {v, Operand::make_imm(o.shift.value, sw)}, sw));
            case ARM64_SFT_LSR: {
                // Pin the operand's signedness with an explicit cast: the
                // same truncated value is often also read signed (asr for
                // the quotient, lsr #31 for the sign correction in magic
                // division), and a shared materialised variable then
                // renders the logical shift arithmetic (27_magic_div).
                Operand u = Operand::make_loc(compute(Op::Cast, {v}, sw, false));
                return Operand::make_loc(
                    compute(Op::Shr, {u, Operand::make_imm(o.shift.value, sw)}, sw));
            }
            case ARM64_SFT_ASR: {
                Operand sgn = Operand::make_loc(compute(Op::Cast, {v}, sw, true));
                return Operand::make_loc(compute(
                    Op::Sar, {sgn, Operand::make_imm(o.shift.value, sw)}, sw, true));
            }
            case ARM64_SFT_ROR:
                // `eor x0, x1, x2, ror #8`: a rotate, not a shift. The
                // default below silently turned it into a left shift.
                return Operand::make_loc(intrinsic_value(
                    "binoryx_ror", {v, Operand::make_imm(o.shift.value, 8),
                                Operand::make_imm(uint64_t(sw), 8)}));
            default:
                return Operand::make_loc(
                    compute(Op::Shl, {v, Operand::make_imm(o.shift.value, sw)}, sw));
        }
    };
    struct BinOp { const char* name; Op op; bool sets_flags; };
    static const BinOp kBin[] = {
        {"add", Op::Add, false},  {"sub", Op::Sub, false},  {"and", Op::And, false},
        {"orr", Op::Or, false},   {"eor", Op::Xor, false},  {"lsl", Op::Shl, false},
        {"lsr", Op::Shr, false},  {"asr", Op::Sar, false},  {"bic", Op::And, false},
        {"adds", Op::Add, true},  {"subs", Op::Sub, true},  {"ands", Op::And, true},
        {"bics", Op::And, true},  {"orn", Op::Or, false},   {"eon", Op::Xor, false},
    };
    for (const auto& b : kBin) {
        if (mn != b.name) continue;
        if (a.op_count < 3) return false;
        if (writes_sp) return true;
        // `add Xd, sp, #imm` computes the address of a stack slot.
        if ((mn == "add" || mn == "sub") && op(1).type == ARM64_OP_REG &&
            op(1).reg == ARM64_REG_SP && op(2).type == ARM64_OP_IMM &&
            cur_sp != kUnknownSp) {
            const int64_t off = cur_sp + ((mn == "add") ? op(2).imm : -op(2).imm);
            Operand addr = Operand::make_loc(compute_imm(Op::AddrOf, uint64_t(off), 8));
            return write_operand(op(0), addr, 8, cur_sp);
        }
        Operand x, y;
        if (!read_operand(op(1), w, x, cur_sp)) return false;
        if (!read_operand(op(2), w, y, cur_sp)) return false;
        x = shift_of(x, op(1), w);
        y = shift_of(y, op(2), w);
        if (mn == "bic" || mn == "bics" || mn == "orn" || mn == "eon")
            y = Operand::make_loc(compute(Op::Not, {y}, w));
        // ASR is arithmetic: the node must carry its signedness or the
        // shift renders logical on the unsigned-typed operand expression
        // (27_magic_div: smull + asr #34 gave a huge positive quotient for
        // negative dividends). A register shift count is taken modulo the
        // register width by the architecture; mask it so the C shift is
        // never out of range.
        if (b.op == Op::Shl || b.op == Op::Shr || b.op == Op::Sar)
            y = Operand::make_loc(compute(
                Op::And, {y, Operand::make_imm(8u * w - 1u, w)}, w));
        Operand r = Operand::make_loc(compute(b.op, {x, y}, w, b.op == Op::Sar));
        if (b.sets_flags) {
            // `subs` compares its operands; `adds` needs the addends to recover
            // carry and overflow; `ands`/`bics` clear C and V.
            if (mn == "subs")
                set_flags(x, y, w, &r);
            else if (mn == "adds")
                set_flags_add(x, y, r, w);
            else
                set_flags_logical(r, w);
            if (a.op_count > 0 && a.operands[0].type == ARM64_OP_REG &&
                a.operands[0].reg == ARM64_REG_XZR)
                return true;  // flags-only form (cmp/tst alias)
        }
        return write_operand(op(0), r, w, cur_sp);
    }
    if (mn == "umull" || mn == "smull") {
        if (a.op_count != 3) return false;
        Operand x, y;
        const uint8_t sw = 4;
        if (!read_operand(op(1), sw, x, cur_sp) || !read_operand(op(2), sw, y, cur_sp)) return false;
        const bool sgn = (mn[0] == 's');
        Operand wx = Operand::make_loc(compute(Op::Cast, {x}, 8, sgn));
        Operand wy = Operand::make_loc(compute(Op::Cast, {y}, 8, sgn));
        // The product's bit pattern is sign-neutral (the extension of the
        // factors carries the signedness). Declaring the Mul signed makes
        // a following ASR render as a logical shift on the unsigned-typed
        // product expression (27_magic_div smull+asr); unsigned here lets
        // the Sar operand acquire its signed cast.
        Operand r = Operand::make_loc(compute(Op::Mul, {wx, wy}, 8, false));
        return write_operand(op(0), r, 8, cur_sp);
    }
    // UMULH/SMULH read the *high* half of a 64 x 64 product, which no C operator
    // produces, so they go through a helper.
    if (mn == "umulh" || mn == "smulh") {
        if (a.op_count != 3) return false;
        Operand x, y;
        if (!read_operand(op(1), 8, x, cur_sp) || !read_operand(op(2), 8, y, cur_sp)) return false;
        Operand r = Operand::make_loc(intrinsic_value(
            (mn[0] == 's') ? "binoryx_mulhi_s" : "binoryx_mulhi_u", {x, y}));
        return write_operand(op(0), r, 8, cur_sp);
    }
    if (mn == "umaddl" || mn == "smaddl" || mn == "umsubl" || mn == "smsubl") {
        if (a.op_count != 4) return false;
        Operand w1, w2, acc;
        if (!read_operand(op(1), 4, w1, cur_sp)) return false;
        if (!read_operand(op(2), 4, w2, cur_sp)) return false;
        if (!read_operand(op(3), 8, acc, cur_sp)) return false;
        const bool sgn = (mn[0] == 's');
        Operand x = Operand::make_loc(compute(Op::Cast, {w1}, 8, sgn));
        Operand y = Operand::make_loc(compute(Op::Cast, {w2}, 8, sgn));
        Operand prod = Operand::make_loc(compute(Op::Mul, {x, y}, 8, false));
        const bool sub = (mn == "umsubl" || mn == "smsubl");
        Operand r = Operand::make_loc(
            compute(sub ? Op::Sub : Op::Add, {acc, prod}, 8, false));
        return write_operand(op(0), r, 8, cur_sp);
    }
    if (mn == "mul" || mn == "mneg") {
        Operand x, y;
        if (!read_operand(op(1), w, x, cur_sp) || !read_operand(op(2), w, y, cur_sp)) return false;
        Operand r = Operand::make_loc(compute(Op::Mul, {x, y}, w));
        if (mn == "mneg") r = Operand::make_loc(compute(Op::Neg, {r}, w));
        return write_operand(op(0), r, w, cur_sp);
    }
    if (mn == "madd" || mn == "msub") {
        if (a.op_count != 4) return false;
        Operand x, y, z;
        if (!read_operand(op(1), w, x, cur_sp) || !read_operand(op(2), w, y, cur_sp) ||
            !read_operand(op(3), w, z, cur_sp))
            return false;
        Operand p = Operand::make_loc(compute(Op::Mul, {x, y}, w));
        Operand r = Operand::make_loc(
            compute(mn == "madd" ? Op::Add : Op::Sub, {z, p}, w));
        return write_operand(op(0), r, w, cur_sp);
    }
    if (mn == "sdiv" || mn == "udiv") {
        Operand x, y;
        if (!read_operand(op(1), w, x, cur_sp) || !read_operand(op(2), w, y, cur_sp)) return false;
        const bool sgn = (mn == "sdiv");
        Operand r = Operand::make_loc(
            compute(sgn ? Op::SDiv : Op::UDiv, {x, y}, w, sgn));
        return write_operand(op(0), r, w, cur_sp);
    }
    if (mn == "cmp" || mn == "cmn" || mn == "tst") {
        Operand x, y;
        if (!read_operand(op(0), w, x, cur_sp) || !read_operand(op(1), w, y, cur_sp)) return false;
        // The second operand may carry an extension/shift (`cmp w9, w8,
        // uxtb` in strcmp loops); dropping it compares the whole register.
        x = shift_of(x, op(0), w);
        y = shift_of(y, op(1), w);
        if (mn == "tst") {
            set_flags_logical(Operand::make_loc(compute(Op::And, {x, y}, w)), w);
        } else if (mn == "cmn") {
            set_flags_add(x, y, Operand::make_loc(compute(Op::Add, {x, y}, w)), w);
        } else {
            set_flags(x, y, w);
        }
        return true;
    }
    // CCMP/CCMN: compare only when the previous flags satisfy `cc`; otherwise the
    // NZCV bits become the literal immediate. The guard is evaluated against the
    // flags that are live *now*, before they are replaced, so a chain of
    // conditional compares composes.
    if (mn == "ccmp" || mn == "ccmn") {
        if (a.op_count < 3) return false;
        const int cc = cc_from_arm64(a.cc);
        if (cc < 0) {
            mark_incomplete("conditional compare without a modelled condition", insn.address);
            return false;
        }
        Operand guard;
        if (!condition(cc, guard)) return false;
        Operand x, y;
        if (!read_operand(op(0), w, x, cur_sp)) return false;
        if (!read_operand(op(1), w, y, cur_sp)) return false;
        x = shift_of(x, op(0), w);
        y = shift_of(y, op(1), w);
        const uint8_t nzcv = uint8_t(op(2).type == ARM64_OP_IMM ? (uint64_t(op(2).imm) & 0xfull) : 0);
        if (mn == "ccmn")
            set_flags_add(x, y, Operand::make_loc(compute(Op::Add, {x, y}, w)), w);
        else
            set_flags(x, y, w);
        flags_.conditional = true;
        flags_.guard = guard;
        flags_.else_nzcv = nzcv;
        // The materialised NZCV cell must follow the same conditional:
        // set_flags wrote the compare's bits unconditionally.
        if (!materialise_nzcv_) return true;
        Operand sel = Operand::make_loc(compute(
            Op::Select,
            {guard, Operand::make_loc(Location::reg_loc(a64::NZCV, 8)),
             Operand::make_imm(nzcv, 8)},
            8));
        assign(Location::reg_loc(a64::NZCV, 8), sel);
        return true;
    }
    if (mn == "cset" || mn == "csetm") {
        int cc = cc_from_arm64(a.cc);
        if (cc < 0 && a.op_count >= 2 && op(1).type == ARM64_OP_IMM)
            cc = cc_from_arm64(arm64_cc(op(1).imm));
        if (cc < 0) {
            mark_incomplete("conditional select without a modelled condition", insn.address);
            return false;
        }
        Operand c;
        if (!condition(cc, c)) return false;
        // CSET yields 0/1, CSETM yields 0/-1 (all ones when the condition holds).
        Operand r = Operand::make_loc(compute(Op::Cast, {c}, w));
        if (mn == "csetm") r = Operand::make_loc(compute(Op::Neg, {r}, w));
        return write_operand(op(0), r, w, cur_sp);
    }
    if (mn == "cinc" || mn == "cinv" || mn == "cneg") {
        int cc = cc_from_arm64(a.cc);
        if (cc < 0) {
            mark_incomplete("conditional increment without a modelled condition",
                            insn.address);
            return false;
        }
        Operand c, x;
        if (!condition(cc, c)) return false;
        if (!read_operand(op(1), w, x, cur_sp)) return false;
        Operand r;
        if (mn == "cinc")
            r = Operand::make_loc(
                compute(Op::Select, {c, Operand::make_loc(compute(
                                              Op::Add, {x, Operand::make_imm(1, w)}, w)),
                                     x}, w));
        else if (mn == "cinv")
            r = Operand::make_loc(compute(
                Op::Select, {c, Operand::make_loc(compute(Op::Not, {x}, w)), x}, w));
        else
            r = Operand::make_loc(compute(
                Op::Select, {c, Operand::make_loc(compute(Op::Neg, {x}, w)), x}, w));
        return write_operand(op(0), r, w, cur_sp);
    }
    if (mn == "csel" || mn == "csinc" || mn == "csinv" || mn == "csneg") {
        if (a.op_count < 3) return false;
        int cc = cc_from_arm64(a.cc);
        if (cc < 0 && a.op_count == 4 && op(3).type == ARM64_OP_IMM)
            cc = cc_from_arm64(arm64_cc(op(3).imm));
        if (cc < 0) {
            mark_incomplete("conditional select without a modelled condition", insn.address);
            return false;
        }
        Operand c, x, y;
        if (!condition(cc, c)) return false;
        if (!read_operand(op(1), w, x, cur_sp) || !read_operand(op(2), w, y, cur_sp)) return false;
        if (mn != "csel") {
            if (mn == "csinc") y = Operand::make_loc(compute(Op::Add, {y, Operand::make_imm(1, w)}, w));
            else if (mn == "csinv") y = Operand::make_loc(compute(Op::Not, {y}, w));
            else y = Operand::make_loc(compute(Op::Neg, {y}, w));
        }
        Operand r = Operand::make_loc(compute(Op::Select, {c, x, y}, w));
        return write_operand(op(0), r, w, cur_sp);
    }

    // ---- memory ----------------------------------------------------------
    // Every load/store form comes in a scaled (`ldr`) and an unscaled (`ldur`)
    // spelling, and compilers pick the unscaled one whenever the displacement
    // does not fit the scaled immediate range. The two are the same access; only
    // the encoding of the offset differs, so both spellings share one handler.
    if (mn == "ldr" || mn == "ldur" || mn == "ldrb" || mn == "ldurb" || mn == "ldrh" ||
        mn == "ldurh" || mn == "ldrsw" || mn == "ldursw" || mn == "ldrsb" ||
        mn == "ldursb" || mn == "ldrsh" || mn == "ldursh") {
        if (a.op_count < 2) return false;
        Operand v;
        uint8_t lw = w;
        const bool sign_extend = (mn == "ldrsw" || mn == "ldursw" || mn == "ldrsb" ||
                                  mn == "ldursb" || mn == "ldrsh" || mn == "ldursh");
        if (mn == "ldrb" || mn == "ldurb" || mn == "ldrsb" || mn == "ldursb") lw = 1;
        else if (mn == "ldrh" || mn == "ldurh" || mn == "ldrsh" || mn == "ldursh") lw = 2;
        else if (mn == "ldrsw" || mn == "ldursw") lw = 4;
        if (!read_operand(op(1), lw, v, cur_sp)) return false;
        if (sign_extend && lw < w)
            v = Operand::make_loc(compute(Op::Cast, {v}, w, true));
        return write_operand(op(0), v, w, cur_sp);
    }
    if (mn == "str" || mn == "stur" || mn == "strb" || mn == "sturb" || mn == "strh" ||
        mn == "sturh") {
        if (a.op_count < 2) return false;
        uint8_t sw = w;
        if (mn == "strb" || mn == "sturb") sw = 1;
        else if (mn == "strh" || mn == "sturh") sw = 2;
        Operand v;
        if (!read_operand(op(0), sw, v, cur_sp)) return false;
        return write_operand(op(1), v, sw, cur_sp);
    }
    if (mn == "ldp" || mn == "ldpsw") {
        if (a.op_count < 3) return false;
        // ldpsw loads two 32-bit words and sign-extends each into its
        // 64-bit register; reading 8 bytes per element overlaps the pair.
        const uint8_t lw = (mn == "ldpsw") ? uint8_t(4) : w;
        Operand v0, v1;
        if (!read_operand(op(2), lw, v0, cur_sp)) return false;
        // Second register reads at +size from the same base.
        cs_arm64_op second = op(2);
        if (second.type == ARM64_OP_MEM) second.mem.disp += lw;
        if (!read_operand(second, lw, v1, cur_sp)) return false;
        if (mn == "ldpsw") {
            v0 = Operand::make_loc(compute(Op::Cast, {v0}, 8, true));
            v1 = Operand::make_loc(compute(Op::Cast, {v1}, 8, true));
        }
        write_operand(op(0), v0, w, cur_sp);
        write_operand(op(1), v1, w, cur_sp);
        return true;
    }
    if (mn == "stp") {
        if (a.op_count < 3) return false;
        Operand v0, v1;
        if (!read_operand(op(0), w, v0, cur_sp)) return false;
        if (!read_operand(op(1), w, v1, cur_sp)) return false;
        cs_arm64_op second = op(2);
        write_operand(op(2), v0, w, cur_sp);
        if (second.type == ARM64_OP_MEM) second.mem.disp += w;
        write_operand(second, v1, w, cur_sp);
        return true;
    }

    // ---- control flow ----------------------------------------------------
    if (mn == "b") {
        terminates = true;
        if (op(0).type == ARM64_OP_IMM) {
            const uint64_t target = uint64_t(op(0).imm);
            if (fn_limit_ > fn_.entry &&
                (target < fn_.entry || target >= fn_limit_)) {
                // A branch out of the function is a tail call: the callee
                // returns this function's result directly. All eight
                // argument registers carry the call state (some may be
                // pass-through values never written here); codegen trims
                // the call to the callee's recovered arity.
                RawStmt& call = emit(RawStmt::Kind::Call);
                call.width = 8;
                call.is_indirect_call = false;
                call.has_callee = true;
                call.callee_addr = target;
                append_call_args(call, true);
                call.dst = Location::reg_loc(ai_.ret, 8);
                cur_->term = TermKind::Return;
                RawStmt& ret = emit(RawStmt::Kind::Ret);
                ret.width = 8;
                ret.srcs.push_back(Operand::make_loc(Location::reg_loc(ai_.ret, 8)));
                return true;
            }
            cur_->term = TermKind::Jump;
            cur_->target = target;
        } else {
            Operand t;
            if (!read_operand(op(0), 8, t, cur_sp)) return false;
            cur_->term = TermKind::IndirectJump;
            cur_->cond = t.loc;
            mark_incomplete("indirect branch not reconstructed", insn.address);
        }
        return true;
    }
    if (mn.rfind("b.", 0) == 0) {
        // The condition is carried in the mnemonic suffix (b.eq, b.hi, ...);
        // cs.arm64.cc is not reliably populated by every Capstone build.
        static const std::map<std::string, int> kCc = {
            {"eq", 0}, {"ne", 1}, {"hs", 2}, {"cs", 2}, {"lo", 3}, {"cc", 3},
            {"mi", 10}, {"pl", 11}, {"hi", 4}, {"ls", 5}, {"ge", 6}, {"lt", 7},
            {"gt", 8}, {"le", 9}, {"vs", 12}, {"vc", 13},
        };
        auto it = kCc.find(mn.substr(2));
        if (it == kCc.end()) {
            mark_incomplete("unsupported branch '" + mn + "'", insn.address);
            return false;
        }
        Operand c;
        if (!condition(it->second, c)) return false;
        terminates = true;
        cur_->term = TermKind::CondJump;
        cur_->target = (op(0).type == ARM64_OP_IMM) ? uint64_t(op(0).imm) : 0;
        cur_->fallthrough = insn.address + insn.size;
        cur_->cond = c.loc;
        return true;
    }
    if (mn == "cbz" || mn == "cbnz") {
        Operand x;
        if (!read_operand(op(0), w, x, cur_sp)) return false;
        x = snapshot_operand(x);
        Operand c = Operand::make_loc(
            compute(mn == "cbz" ? Op::Eq : Op::Ne, {x, Operand::make_imm(0, w)}, w));
        terminates = true;
        cur_->term = TermKind::CondJump;
        cur_->target = (op(1).type == ARM64_OP_IMM) ? uint64_t(op(1).imm) : 0;
        cur_->fallthrough = insn.address + insn.size;
        cur_->cond = c.loc;
        return true;
    }
    if (mn == "tbz" || mn == "tbnz") {
        Operand x, bit;
        if (!read_operand(op(0), w, x, cur_sp)) return false;
        x = snapshot_operand(x);
        if (!read_operand(op(1), 8, bit, cur_sp)) return false;
        Operand shifted = Operand::make_loc(compute(Op::Shr, {x, bit}, w));
        Operand masked = Operand::make_loc(compute(Op::And, {shifted, Operand::make_imm(1, w)}, w));
        Operand c = Operand::make_loc(
            compute(mn == "tbz" ? Op::Eq : Op::Ne, {masked, Operand::make_imm(0, w)}, w));
        terminates = true;
        cur_->term = TermKind::CondJump;
        cur_->target = (op(2).type == ARM64_OP_IMM) ? uint64_t(op(2).imm) : 0;
        cur_->fallthrough = insn.address + insn.size;
        cur_->cond = c.loc;
        return true;
    }
    if (mn == "bl" || mn == "blr" || mn == "blraa" || mn == "blrab" ||
        mn == "blraaz" || mn == "blrabz") {
        const bool indirect = mn != "bl";
        Operand target;
        if (indirect && !read_operand(op(0), 8, target, cur_sp)) return false;
        const bool fp_result = call_fargc() > 0 && uses_fp_;
        RawStmt& s = emit(RawStmt::Kind::Call);
        s.width = 8;
        s.is_indirect_call = indirect;
        s.callee_addr = (!indirect && op(0).type == ARM64_OP_IMM)
                            ? uint64_t(op(0).imm)
                            : 0;
        s.has_callee = !indirect;
        append_call_args(s, false);
        if (indirect) s.store_addr = target.loc;
        s.dst = Location::reg_loc(ai_.ret, 8);
        // The result lands in x0 (and d0 for an FP callee); keep the
        // live-in snapshot of x0 mirroring it.
        auto snap = livein_snap_.find(a64::X0);
        if (snap != livein_snap_.end())
            assign(snap->second,
                   Operand::make_loc(Location::reg_loc(a64::X0, 8)));
        reset_arg_state_after_call(fp_result);
        return true;
    }
    if (mn == "br" || mn == "braa" || mn == "brab" || mn == "braaz" ||
        mn == "brabz") {
        terminates = true;
        auto jt = jump_tables_.find(insn.address);
        if (jt != jump_tables_.end()) {
            // Copy the index into a temp now: SSA resolves switch_value
            // after the block's statements, and the index register may be
            // reused by a case body.
            Location v;
            auto snap = table_index_temps_.find(jt->second.load_addr);
            if (snap != table_index_temps_.end()) {
                v = snap->second;
            } else {
                Operand idx = Operand::make_loc(
                    Location::reg_loc(jt->second.index_cell, 8));
                if (jt->second.index_width < 8)
                    idx = Operand::make_loc(
                        compute(Op::Cast, {idx}, jt->second.index_width));
                v = Location::temp_loc(new_temp(), jt->second.index_width);
                assign(v, idx);
            }
            cur_->term = TermKind::Switch;
            cur_->switch_value = v;
            cur_->switch_cases = jt->second.cases;
            cur_->fallthrough = cur_->end;
            // The range guard (`cmp w0, #n; b.hi default`) is the previous
            // block's conditional branch away from this dispatch.
            cur_->switch_default = 0;
            if (cur_->id > 0 && cur_->id <= fn_.blocks.size()) {
                const RawBlock& prev = fn_.blocks[cur_->id - 1];
                if (prev.end == cur_->start && prev.term == TermKind::CondJump &&
                    prev.target != cur_->start)
                    cur_->switch_default = prev.target;
            }
            return true;
        }
        Operand t;
        if (!read_operand(op(0), 8, t, cur_sp)) return false;
        // A branch through a register taken after the frame has been unwound is
        // a tail call: the callee returns the caller's result directly.
        if (cur_sp == 0) {
            RawStmt& call = emit(RawStmt::Kind::Call);
            call.width = 8;
            call.is_indirect_call = true;
            call.has_callee = false;
            call.store_addr = t.loc;
            append_call_args(call, true);
            call.dst = Location::reg_loc(ai_.ret, 8);
            cur_->term = TermKind::Return;
            RawStmt& ret = emit(RawStmt::Kind::Ret);
            ret.width = 8;
            ret.srcs.push_back(Operand::make_loc(Location::reg_loc(ai_.ret, 8)));
            return true;
        }
        cur_->term = TermKind::IndirectJump;
        cur_->cond = t.loc;
        mark_incomplete("indirect branch (jump table) not reconstructed", insn.address);
        return true;
    }
    if (mn == "ret" || mn == "retaa" || mn == "retab") {
        terminates = true;
        cur_->term = TermKind::Return;
        RawStmt& s = emit(RawStmt::Kind::Ret);
        s.width = 8;
        Operand a0;
        if (reg_read(ARM64_REG_X0, 8, a0)) s.srcs.push_back(a0);
        return true;
    }

    mark_incomplete("unsupported instruction '" + mn + "'", insn.address);
    return false;
}

// ---------------------------------------------------------------------------
// Vector (NEON) support
// ---------------------------------------------------------------------------
// A vector register is two 64-bit cells. Every vector instruction is expressed
// as a pair of 64-bit operations, and lane arithmetic that no C operator
// expresses goes through a named helper (binoryx_vadd / binoryx_vsub / binoryx_bcast), so the
// reconstructed code needs no compiler vector extension and stays portable.

int A64Lifter::vec_reg_index(unsigned cs_reg) {
    if (cs_reg >= ARM64_REG_V0 && cs_reg <= ARM64_REG_V0 + 31) return int(cs_reg - ARM64_REG_V0);
    if (cs_reg >= ARM64_REG_Q0 && cs_reg <= ARM64_REG_Q0 + 31) return int(cs_reg - ARM64_REG_Q0);
    return -1;
}

int A64Lifter::vec_lane_index(unsigned cs_reg) {
    const int full = vec_reg_index(cs_reg);
    if (full >= 0) return full;
    if (cs_reg >= ARM64_REG_D0 && cs_reg <= ARM64_REG_D0 + 31) return int(cs_reg - ARM64_REG_D0);
    if (cs_reg >= ARM64_REG_S0 && cs_reg <= ARM64_REG_S0 + 31) return int(cs_reg - ARM64_REG_S0);
    if (cs_reg >= ARM64_REG_H0 && cs_reg <= ARM64_REG_H0 + 31) return int(cs_reg - ARM64_REG_H0);
    if (cs_reg >= ARM64_REG_B0 && cs_reg <= ARM64_REG_B0 + 31) return int(cs_reg - ARM64_REG_B0);
    return -1;
}

// Bytes covered by a direct `ldr`/`str` of the register (16 for q, 8 for d, ...).
uint8_t A64Lifter::vec_reg_bytes(unsigned cs_reg) {
    if (cs_reg >= ARM64_REG_Q0 && cs_reg <= ARM64_REG_Q0 + 31) return 16;
    if (cs_reg >= ARM64_REG_V0 && cs_reg <= ARM64_REG_V0 + 31) return 16;
    if (cs_reg >= ARM64_REG_D0 && cs_reg <= ARM64_REG_D0 + 31) return 8;
    if (cs_reg >= ARM64_REG_S0 && cs_reg <= ARM64_REG_S0 + 31) return 4;
    if (cs_reg >= ARM64_REG_H0 && cs_reg <= ARM64_REG_H0 + 31) return 2;
    if (cs_reg >= ARM64_REG_B0 && cs_reg <= ARM64_REG_B0 + 31) return 1;
    return 0;
}

// Element size in bytes for a Capstone vector arrangement.
uint8_t A64Lifter::vas_esize(unsigned vas) {
    switch (vas) {
        case ARM64_VAS_16B: case ARM64_VAS_8B: case ARM64_VAS_4B: case ARM64_VAS_1B: return 1;
        case ARM64_VAS_8H: case ARM64_VAS_4H: case ARM64_VAS_2H: case ARM64_VAS_1H: return 2;
        case ARM64_VAS_4S: case ARM64_VAS_2S: case ARM64_VAS_1S: return 4;
        case ARM64_VAS_2D: case ARM64_VAS_1D: return 8;
        default: return 0;
    }
}

void A64Lifter::vec_assign(int idx, const Operand& lo, const Operand& hi) {
    assign(vec_cell(idx, false), lo);
    assign(vec_cell(idx, true), hi);
    uses_fp_ = true;
    if (idx >= 0 && idx < 8 && idx < int(fp_arg_written_.size()))
        fp_arg_written_[size_t(idx)] = true;
}

void A64Lifter::intrinsic(const char* name, std::vector<Operand> args, const Location& dst) {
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

Location A64Lifter::lane_intrinsic(const char* op, uint8_t esize, std::vector<Operand> args) {
    return intrinsic_value((std::string(op) + "_" + std::to_string(unsigned(esize))).c_str(),
                           std::move(args));
}

Location A64Lifter::intrinsic_value(const char* name, std::vector<Operand> args) {
    Location t = Location::temp_loc(new_temp(), 8);
    intrinsic(name, std::move(args), t);
    return t;
}

bool A64Lifter::vec_load(const cs_arm64_op& mem, uint8_t bytes, VecVal& out, int64_t cur_sp) {
    MemRef m = resolve_mem(mem, 8, cur_sp);
    if (!m.ok) return false;
    auto at = [&](int64_t delta, uint8_t w) -> Operand {
        if (m.direct) return Operand::make_loc(Location::stack_loc(m.loc.stack_off + delta, w));
        Operand addr = Operand::make_loc(m.loc);
        if (delta)
            addr = Operand::make_loc(compute(
                Op::Add, {addr, Operand::make_imm(uint64_t(delta), 8)}, 8));
        return Operand::make_loc(compute(Op::Load, {addr}, w));
    };
    const uint8_t lo_bytes = bytes >= 8 ? 8 : bytes;
    out.lo = at(0, lo_bytes);
    // A narrower load zeroes the rest of the register.
    out.hi = (bytes > 8) ? at(8, uint8_t(bytes - 8)) : Operand::make_imm(0, 8);
    return true;
}

bool A64Lifter::vec_store(const cs_arm64_op& mem, const VecVal& v, uint8_t bytes, int64_t cur_sp) {
    MemRef m = resolve_mem(mem, 8, cur_sp);
    if (!m.ok) return false;
    auto put = [&](int64_t delta, const Operand& src, uint8_t w) {
        if (m.direct) {
            assign(Location::stack_loc(m.loc.stack_off + delta, w), src);
            return;
        }
        Location a = m.loc;
        if (delta)
            a = compute(Op::Add, {Operand::make_loc(m.loc), Operand::make_imm(uint64_t(delta), 8)}, 8);
        RawStmt& s = emit(RawStmt::Kind::Store);
        s.store_addr = a;
        s.srcs.push_back(src);
        s.width = w;
    };
    const uint8_t lo_bytes = bytes >= 8 ? 8 : bytes;
    put(0, v.lo, lo_bytes);
    if (bytes > 8) put(8, v.hi, uint8_t(bytes - 8));
    return true;
}

bool A64Lifter::vec_read(const cs_arm64_op& op, VecVal& out, int64_t cur_sp) {
    if (op.type == ARM64_OP_REG) {
        const int idx = vec_lane_index(op.reg);
        if (idx < 0) return false;
        out.lo = Operand::make_loc(vec_cell(idx, false));
        out.hi = Operand::make_loc(vec_cell(idx, true));
        return true;
    }
    if (op.type == ARM64_OP_MEM) return vec_load(op, 16, out, cur_sp);
    return false;
}

bool A64Lifter::vec_write(const cs_arm64_op& op, const VecVal& v, int64_t cur_sp) {
    if (op.type == ARM64_OP_REG) {
        const int idx = vec_lane_index(op.reg);
        if (idx < 0) return false;
        vec_assign(idx, v.lo, v.hi);
        return true;
    }
    if (op.type == ARM64_OP_MEM) return vec_store(op, v, 16, cur_sp);
    return false;
}

// Scalar FP. The register representation is the NEON one (low cell holds the
// value, a float in its low 32 bits, upper half zero after every scalar
// write, as the architecture specifies). Arithmetic goes through the shared
// binoryx_*ss/binoryx_*sd helpers; the ss helpers preserve bits 63:32 of their first
// argument (the x86 merge), so a single-precision operand is masked to 32
// bits before the call, which makes the preserved bits the zeroes AArch64
// writes. Conversions saturate the way FCVTZ* does (NaN -> 0, out of range
// -> the nearest endpoint), which the x86 helpers alone do not: the
// saturation is selected around them with FP predicates.
bool A64Lifter::lift_fp_insn(const cs_insn& insn, const cs_arm64& a, const std::string& mn,
                             int64_t cur_sp) {
    (void)cur_sp;
    auto op = [&](int i) -> const cs_arm64_op& { return a.operands[i]; };
    auto mask32 = [&](const Operand& v) {
        return Operand::make_loc(
            compute(Op::And, {v, Operand::make_imm(0xffffffffull, 8)}, 8));
    };
    // Precision of an s/d register operand: true for single (s), false for
    // double (d). Half precision (h) is not modelled.
    auto is_single = [&](const cs_arm64_op& o, bool& single) {
        if (o.type != ARM64_OP_REG) return false;
        const uint8_t bytes = vec_reg_bytes(o.reg);
        if (bytes == 4) { single = true; return true; }
        if (bytes == 8) { single = false; return true; }
        return false;
    };
    auto read_fp = [&](const cs_arm64_op& o, bool single, Operand& out) {
        const int idx = (o.type == ARM64_OP_REG) ? vec_lane_index(o.reg) : -1;
        if (idx < 0) return false;
        out = Operand::make_loc(vec_cell(idx, false));
        if (single) out = mask32(out);
        return true;
    };
    auto write_fp = [&](const cs_arm64_op& o, const Operand& v, bool single) {
        const int idx = (o.type == ARM64_OP_REG) ? vec_lane_index(o.reg) : -1;
        if (idx < 0) return false;
        vec_assign(idx, single ? mask32(v) : v, Operand::make_imm(0, 8));
        return true;
    };
    auto const_bits = [&](bool single, double v) {
        if (single) {
            float f = float(v);
            uint32_t u = 0;
            std::memcpy(&u, &f, 4);
            return Operand::make_imm(u, 8);
        }
        uint64_t u = 0;
        std::memcpy(&u, &v, 8);
        return Operand::make_imm(u, 8);
    };
    auto pred = [&](const char* name, const Operand& x, const Operand& y, bool single) {
        Operand p = Operand::make_loc(intrinsic_value(
            (std::string("binoryx_fcmp") + name + (single ? "_ss" : "_sd")).c_str(), {x, y}));
        return Operand::make_loc(compute(Op::Cast, {p}, 1));
    };
    auto select = [&](const Operand& c, const Operand& x, const Operand& y) {
        return Operand::make_loc(compute(Op::Select, {c, x, y}, 8));
    };
    auto arith = [&](const char* name, const Operand& x, const Operand& y, bool single) {
        return Operand::make_loc(intrinsic_value(
            (std::string("binoryx_") + name + (single ? "ss" : "sd")).c_str(), {x, y}));
    };

    // ---- fmov -------------------------------------------------------------
    if (mn == "fmov") {
        bool single = false;
        if (!is_single(op(0), single)) return false;
        if (op(1).type == ARM64_OP_FP) return write_fp(op(0), const_bits(single, op(1).fp), single);
        Operand v;
        if (!read_fp(op(1), single, v)) return false;
        return write_fp(op(0), v, single);
    }
    // ---- binary arithmetic --------------------------------------------------
    if (mn == "fadd" || mn == "fsub" || mn == "fmul" || mn == "fdiv" ||
        mn == "fnmul") {
        bool single = false;
        if (a.op_count < 3 || !is_single(op(0), single)) return false;
        Operand x, y;
        if (!read_fp(op(1), single, x) || !read_fp(op(2), single, y)) return false;
        const char* name = (mn == "fadd") ? "add" : (mn == "fsub") ? "sub"
                           : (mn == "fdiv") ? "div" : "mul";
        Operand r = arith(name, x, y, single);
        if (mn == "fnmul")  // -(x*y): flip the product's sign bit
            r = Operand::make_loc(compute(
                Op::Xor, {r, Operand::make_imm(single ? 0x80000000ull
                                                      : 0x8000000000000000ull, 8)}, 8));
        return write_fp(op(0), r, single);
    }
    // FMAX/FMIN propagate a NaN (quieted); FMAXNM/FMINNM return the other
    // operand. Signed zeros order as +0 > -0. Selected on bit patterns so
    // every case, including the NaN payload, follows the architecture.
    if (mn == "fmax" || mn == "fmin" || mn == "fmaxnm" || mn == "fminnm") {
        bool single = false;
        if (a.op_count < 3 || !is_single(op(0), single)) return false;
        Operand x, y;
        if (!read_fp(op(1), single, x) || !read_fp(op(2), single, y)) return false;
        const bool is_max = (mn == "fmax" || mn == "fmaxnm");
        const bool num = (mn == "fmaxnm" || mn == "fminnm");
        const uint64_t quiet = single ? 0x00400000ull : 0x0008000000000000ull;
        Operand x_nan = pred("unord", x, x, single);
        Operand y_nan = pred("unord", y, y, single);
        Operand nan_val = select(
            x_nan,
            Operand::make_loc(compute(Op::Or, {x, Operand::make_imm(quiet, 8)}, 8)),
            Operand::make_loc(compute(Op::Or, {y, Operand::make_imm(quiet, 8)}, 8)));
        Operand other = select(x_nan, y, x);  // the non-NaN operand
        Operand equal = Operand::make_loc(compute(
            is_max ? Op::Or : Op::And, {x, y}, 8));  // +0/-0 ordering
        Operand r = select(pred(is_max ? "gt" : "lt", x, y, single), x,
                           select(pred(is_max ? "lt" : "gt", x, y, single), y, equal));
        r = select(pred("unord", x, y, single), num ? other : nan_val, r);
        (void)y_nan;
        return write_fp(op(0), r, single);
    }
    // ---- unary --------------------------------------------------------------
    if (mn == "fabs" || mn == "fneg" || mn == "fsqrt") {
        bool single = false;
        if (a.op_count < 2 || !is_single(op(0), single)) return false;
        Operand x;
        if (!read_fp(op(1), single, x)) return false;
        const uint64_t sign = single ? 0x80000000ull : 0x8000000000000000ull;
        Operand r;
        if (mn == "fabs")
            r = Operand::make_loc(compute(Op::And, {x, Operand::make_imm(~sign, 8)}, 8));
        else if (mn == "fneg")
            r = Operand::make_loc(compute(Op::Xor, {x, Operand::make_imm(sign, 8)}, 8));
        else if (single)
            r = Operand::make_loc(
                intrinsic_value("binoryx_sqrtss", {Operand::make_imm(0, 8), x}));
        else
            r = Operand::make_loc(intrinsic_value("binoryx_sqrtsd", {x}));
        return write_fp(op(0), r, single);
    }
    // FRINTZ/FRINTN/FRINTI (default rounding): round through int64 when the
    // magnitude allows; a larger magnitude is already integral (or inf/NaN,
    // which the instruction returns as itself).
    if (mn == "frintz" || mn == "frintn" || mn == "frinti") {
        bool single = false;
        if (a.op_count < 2 || !is_single(op(0), single)) return false;
        Operand x;
        if (!read_fp(op(1), single, x)) return false;
        const uint64_t sign = single ? 0x80000000ull : 0x8000000000000000ull;
        Operand mag = Operand::make_loc(compute(Op::And, {x, Operand::make_imm(~sign, 8)}, 8));
        Operand small = pred("lt", mag, const_bits(single, 9223372036854775808.0), single);
        const char* to_int = (mn == "frintz")
                                 ? (single ? "binoryx_cvttss2si" : "binoryx_cvttsd2si")
                                 : (single ? "binoryx_cvtss2si" : "binoryx_cvtsd2si");
        Operand iv = Operand::make_loc(intrinsic_value(to_int, {x}));
        Operand back = single
            ? Operand::make_loc(intrinsic_value("binoryx_cvtsi2ss", {Operand::make_imm(0, 8), iv}))
            : Operand::make_loc(intrinsic_value("binoryx_cvtsi2sd", {iv}));
        return write_fp(op(0), select(small, back, x), single);
    }
    // ---- compare ------------------------------------------------------------
    if (mn == "fcmp" || mn == "fcmpe") {
        bool single = false;
        if (a.op_count < 2 || !is_single(op(0), single)) return false;
        Operand x, y;
        if (!read_fp(op(0), single, x)) return false;
        if (op(1).type == ARM64_OP_FP) {
            y = const_bits(single, op(1).fp);
        } else if (!read_fp(op(1), single, y)) {
            return false;
        }
        flags_.valid = true;
        flags_.kind = FlagState::Kind::Float;
        flags_.a = snapshot_operand(x);
        flags_.b = snapshot_operand(y);
        flags_.width = single ? 4 : 8;
        flags_.fp_double = !single;
        flags_.conditional = false;
        return true;
    }
    if (mn == "fccmp" || mn == "fccmpe") {
        bool single = false;
        if (a.op_count < 3 || !is_single(op(0), single)) return false;
        const int cc = cc_from_arm64(a.cc);
        if (cc < 0) return false;
        Operand guard;
        if (!condition(cc, guard)) return false;
        Operand x, y;
        if (!read_fp(op(0), single, x) || !read_fp(op(1), single, y)) return false;
        flags_.valid = true;
        flags_.kind = FlagState::Kind::Float;
        flags_.a = snapshot_operand(x);
        flags_.b = snapshot_operand(y);
        flags_.width = single ? 4 : 8;
        flags_.fp_double = !single;
        flags_.conditional = true;
        flags_.guard = guard;
        flags_.else_nzcv = uint8_t(op(2).type == ARM64_OP_IMM
                                       ? (uint64_t(op(2).imm) & 0xfull)
                                       : 0);
        return true;
    }
    if (mn == "fcsel") {
        bool single = false;
        if (a.op_count < 3 || !is_single(op(0), single)) return false;
        const int cc = cc_from_arm64(a.cc);
        if (cc < 0) return false;
        Operand c, x, y;
        if (!condition(cc, c)) return false;
        if (!read_fp(op(1), single, x) || !read_fp(op(2), single, y)) return false;
        return write_fp(op(0), select(c, x, y), single);
    }
    // ---- precision change ---------------------------------------------------
    if (mn == "fcvt") {
        bool dst_single = false, src_single = false;
        if (a.op_count < 2 || !is_single(op(0), dst_single) ||
            !is_single(op(1), src_single))
            return false;
        Operand x;
        if (!read_fp(op(1), src_single, x)) return false;
        if (dst_single == src_single) return write_fp(op(0), x, dst_single);
        Operand r = src_single
            ? Operand::make_loc(intrinsic_value("binoryx_cvtss2sd", {x}))
            : Operand::make_loc(
                  intrinsic_value("binoryx_cvtsd2ss", {Operand::make_imm(0, 8), x}));
        return write_fp(op(0), r, dst_single);
    }
    // ---- integer -> FP --------------------------------------------------------
    if (mn == "scvtf" || mn == "ucvtf") {
        bool single = false;
        if (a.op_count < 2 || !is_single(op(0), single)) return false;
        const bool sgn = (mn == "scvtf");
        const uint8_t sw = op_width(&op(1));
        const int fbits = (a.op_count >= 3 && op(2).type == ARM64_OP_IMM)
                              ? int(op(2).imm)
                              : 0;
        Operand iv;
        if (!read_operand(op(1), sw, iv, cur_sp)) return false;
        Operand r;
        if (!sgn && sw == 8) {
            // No unsigned-64 helper: convert both halves exactly in double
            // (each half is < 2^32) and let the add round once.
            Operand hi = Operand::make_loc(
                compute(Op::Shr, {iv, Operand::make_imm(32, 8)}, 8));
            Operand lo = mask32(iv);
            Operand dhi = Operand::make_loc(intrinsic_value("binoryx_cvtsi2sd", {hi}));
            Operand dlo = Operand::make_loc(intrinsic_value("binoryx_cvtsi2sd", {lo}));
            Operand scaled = arith("mul", dhi, const_bits(false, 4294967296.0), false);
            r = arith("add", scaled, dlo, false);
            if (fbits)
                r = arith("mul", r, const_bits(false, std::ldexp(1.0, -fbits)), false);
            if (single)
                r = Operand::make_loc(
                    intrinsic_value("binoryx_cvtsd2ss", {Operand::make_imm(0, 8), r}));
            return write_fp(op(0), r, single);
        }
        Operand iv64 = (sw < 8)
            ? Operand::make_loc(compute(Op::Cast, {iv}, 8, sgn))
            : iv;
        r = single ? Operand::make_loc(
                         intrinsic_value("binoryx_cvtsi2ss", {Operand::make_imm(0, 8), iv64}))
                   : Operand::make_loc(intrinsic_value("binoryx_cvtsi2sd", {iv64}));
        if (fbits)  // fixed point: exact power-of-two scale
            r = arith("mul", r, const_bits(single, std::ldexp(1.0, -fbits)), single);
        return write_fp(op(0), r, single);
    }
    // ---- FP -> integer --------------------------------------------------------
    if (mn == "fcvtzs" || mn == "fcvtzu" || mn == "fcvtns" || mn == "fcvtnu") {
        bool single = false;
        if (a.op_count < 2 || !is_single(op(1), single)) return false;
        const bool sgn = (mn == "fcvtzs" || mn == "fcvtns");
        const bool trunc = (mn == "fcvtzs" || mn == "fcvtzu");
        const uint8_t dw = op_width(&op(0));
        const int fbits = (a.op_count >= 3 && op(2).type == ARM64_OP_IMM)
                              ? int(op(2).imm)
                              : 0;
        Operand x;
        if (!read_fp(op(1), single, x)) return false;
        if (fbits)
            x = arith("mul", x, const_bits(single, std::ldexp(1.0, fbits)), single);
        const unsigned bits = unsigned(dw) * 8;
        const double hi_bound = std::ldexp(1.0, int(sgn ? bits - 1 : bits));
        const uint64_t sat_hi = sgn ? ((1ull << (bits - 1)) - 1)
                                    : (bits >= 64 ? ~0ull : ((1ull << bits) - 1));
        const uint64_t sat_lo = sgn ? (1ull << (bits - 1)) : 0;
        Operand unord = pred("unord", x, x, single);
        // Round-to-nearest saturates half a unit earlier than truncation.
        Operand ge_hi = pred("ge", x,
                             const_bits(single, trunc ? hi_bound : hi_bound - 0.5), single);
        Operand le_lo = sgn ? pred("le", x, const_bits(single, -hi_bound), single)
                            : pred("lt", x, const_bits(single, 0.0), single);
        const char* to_int = trunc ? (single ? "binoryx_cvttss2si" : "binoryx_cvttsd2si")
                                   : (single ? "binoryx_cvtss2si" : "binoryx_cvtsd2si");
        Operand base;
        if (!sgn && dw == 8) {
            // Above 2^63 the signed helper cannot represent the result:
            // convert (x - 2^63) and add the offset back, selected by range.
            Operand big = pred("ge", x, const_bits(single, 9223372036854775808.0), single);
            Operand shifted = arith("sub", x, const_bits(single, 9223372036854775808.0), single);
            Operand hi_part = Operand::make_loc(compute(
                Op::Add,
                {Operand::make_loc(intrinsic_value(to_int, {shifted})),
                 Operand::make_imm(0x8000000000000000ull, 8)},
                8));
            Operand lo_part = Operand::make_loc(intrinsic_value(to_int, {x}));
            base = select(big, hi_part, lo_part);
        } else {
            base = Operand::make_loc(intrinsic_value(to_int, {x}));
        }
        Operand r = select(unord, Operand::make_imm(0, 8),
                           select(ge_hi, Operand::make_imm(sat_hi, 8),
                                  select(le_lo, Operand::make_imm(sat_lo, 8), base)));
        return write_operand(op(0), r, dw, cur_sp);
    }

    // Fused multiply-add. Semantics (verified under qemu): fmadd is
    // a + n*m, fmsub is a - n*m, fnmadd is -(a + n*m), fnmsub is
    // -(a - n*m). Single precision: widening to double is exact for the
    // product (24x24 significand bits fit in 53) and the double sum
    // rounds with at least 2p+2 bits, which is enough that the final
    // narrowing to float is the single rounding FMADD specifies. Double
    // precision has no wider helper, so it is a multiply and an add with
    // two roundings: that can differ from the fused result in the last
    // ulp, but modelling it beats dropping the rest of the block, which
    // is what reporting it unmodelled did (every instruction after a
    // double fmadd in the block was lost).
    if (mn == "fmadd" || mn == "fmsub" || mn == "fnmadd" || mn == "fnmsub") {
        bool single = false;
        if (a.op_count < 4 || !is_single(op(0), single)) {
            mark_incomplete("unsupported floating point instruction '" + mn + "'",
                            insn.address);
            return false;
        }
        Operand x, y, z;
        if (!read_fp(op(1), single, x) || !read_fp(op(2), single, y) ||
            !read_fp(op(3), single, z))
            return false;
        auto widen = [&](const Operand& v) {
            return single
                       ? Operand::make_loc(intrinsic_value("binoryx_cvtss2sd", {v}))
                       : v;
        };
        Operand prod = arith("mul", widen(x), widen(y), false);
        Operand dz = widen(z);
        const bool sub = (mn == "fmsub" || mn == "fnmsub");
        // Keep the historical operand order (prod first for add): swapping
        // it changed SSA materialisation in fx_fsum_loop's loop and the
        // exit compare re-expanded across the counter increment.
        Operand sum = sub ? arith("sub", dz, prod, false)
                          : arith("add", prod, dz, false);
        Operand r = single ? Operand::make_loc(intrinsic_value(
                                 "binoryx_cvtsd2ss", {Operand::make_imm(0, 8), sum}))
                           : sum;
        if (mn == "fnmadd" || mn == "fnmsub")
            r = Operand::make_loc(compute(
                Op::Xor,
                {r, Operand::make_imm(single ? 0x80000000ull
                                             : 0x8000000000000000ull, 8)},
                8));
        return write_fp(op(0), r, single);
    }

    // FRINTP/M/A/X, FCVTA/P/M* and the reciprocal estimates
    // have no exact helper; report rather than guess.
    mark_incomplete("unsupported floating point instruction '" + mn + "'", insn.address);
    return false;
}

bool A64Lifter::lift_vector_insn(const cs_insn& insn, const cs_arm64& a, const std::string& mn,
                                 int64_t& cur_sp) {
    auto op = [&](int i) -> const cs_arm64_op& { return a.operands[i]; };
    auto loc_of = [&](Location l) { return Operand::make_loc(l); };
    auto not_of = [&](const Operand& v) {
        return Operand::make_loc(compute(Op::Not, {v}, 8));
    };
    const uint8_t esize = (a.op_count > 0 && op(0).type == ARM64_OP_REG) ? vas_esize(op(0).vas)
                                                                        : 0;

    // ---- vector <-> memory ----------------------------------------------
    if (mn == "ldr" || mn == "ldur") {
        if (a.op_count < 2) return false;
        const uint8_t bytes = vec_reg_bytes(op(0).reg);
        VecVal v;
        if (!vec_load(op(1), bytes ? bytes : 16, v, cur_sp)) return false;
        return vec_write(op(0), v, cur_sp);
    }
    if (mn == "str" || mn == "stur") {
        if (a.op_count < 2) return false;
        const uint8_t bytes = vec_reg_bytes(op(0).reg);
        VecVal v;
        if (!vec_read(op(0), v, cur_sp)) return false;
        return vec_store(op(1), v, bytes ? bytes : 16, cur_sp);
    }
    if (mn == "ldp" || mn == "stp") {
        if (a.op_count < 3) return false;
        // The pair stride is the register size: 16 for q, 8 for d, 4 for s.
        // Loading a d/s pair as two 16-byte vectors both mis-addresses the
        // second register and leaves the first one's upper half non-zero.
        const uint8_t bytes = vec_reg_bytes(op(0).reg) ? vec_reg_bytes(op(0).reg) : 16;
        cs_arm64_op second = op(2);
        if (second.type == ARM64_OP_MEM) second.mem.disp += bytes;
        VecVal v0, v1;
        if (mn == "ldp") {
            if (!vec_load(op(2), bytes, v0, cur_sp) ||
                !vec_load(second, bytes, v1, cur_sp))
                return false;
            vec_write(op(0), v0, cur_sp);
            return vec_write(op(1), v1, cur_sp);
        }
        if (!vec_read(op(0), v0, cur_sp) || !vec_read(op(1), v1, cur_sp)) return false;
        if (!vec_store(op(2), v0, bytes, cur_sp)) return false;
        return vec_store(second, v1, bytes, cur_sp);
    }
    // ---- register moves --------------------------------------------------
    if (mn == "mov" || mn == "ins") {  // mov v0.16b, v1.16b is orr v0, v1, v1
        if (a.op_count < 2) return false;
        // `mov v0.s[1], w0` inserts a general register into one lane (the INS
        // alias), and `mov v1.s[3], v18.s[3]` copies one lane across. The
        // rest of the destination register is preserved either way, so this
        // is a read-modify-write of the destination, not a copy. (Lane
        // insert/extract as mask-merge of the two 64-bit halves is the same
        // modelling retdec's arm64 lifter uses for INS, MIT; reimplemented.)
        // Falling through to the whole-register copy below replaced all of
        // v1 with v18 (39_bitops fx_popcount_shift).
        if (op(0).vector_index >= 0 && op(1).type == ARM64_OP_REG) {
            const uint8_t esz = esize ? esize : 4;
            Operand src;
            if (vec_reg_index(op(1).reg) >= 0 || vec_lane_index(op(1).reg) >= 0) {
                VecVal s;
                if (!vec_read(op(1), s, cur_sp)) return false;
                const unsigned slane =
                    op(1).vector_index >= 0 ? unsigned(op(1).vector_index) : 0u;
                const unsigned sbit = slane * 8u * unsigned(esz);
                src = (sbit < 64u) ? s.lo : s.hi;
                const unsigned ssh = (sbit < 64u) ? sbit : sbit - 64u;
                if (ssh)
                    src = Operand::make_loc(
                        compute(Op::Shr, {src, Operand::make_imm(ssh, 8)}, 8));
                if (esz < 8) {
                    const uint64_t m = (1ull << (8u * esz)) - 1ull;
                    src = Operand::make_loc(
                        compute(Op::And, {src, Operand::make_imm(m, 8)}, 8));
                }
            } else if (!reg_read(op(1).reg, esz, src)) {
                return false;
            }
            VecVal d;
            if (!vec_read(op(0), d, cur_sp)) return false;
            const unsigned bitoff = unsigned(op(0).vector_index) * 8u * unsigned(esz);
            const uint64_t lm = (esz >= 8) ? ~0ull : ((1ull << (8u * esz)) - 1ull);
            if (bitoff < 64u) {
                const uint64_t keep = ~(lm << bitoff);
                Operand k = Operand::make_imm(keep, 8);
                Operand sh = Operand::make_imm(bitoff, 8);
                Operand placed = Operand::make_loc(compute(Op::Shl, {src, sh}, 8));
                if (bitoff + 8u * esz < 64u) {
                    const uint64_t m = lm << bitoff;
                    placed = Operand::make_loc(
                        compute(Op::And, {placed, Operand::make_imm(m, 8)}, 8));
                }
                Operand merged = Operand::make_loc(
                    compute(Op::Or, {Operand::make_loc(compute(Op::And, {d.lo, k}, 8)), placed}, 8));
                return vec_write(op(0), VecVal{merged, d.hi}, cur_sp);
            }
            const unsigned hi_off = bitoff - 64u;
            const uint64_t keep = ~(lm << hi_off);
            Operand k = Operand::make_imm(keep, 8);
            Operand sh = Operand::make_imm(hi_off, 8);
            Operand placed = Operand::make_loc(compute(Op::Shl, {src, sh}, 8));
            if (hi_off + 8u * esz < 64u) {
                const uint64_t m = lm << hi_off;
                placed = Operand::make_loc(compute(Op::And, {placed, Operand::make_imm(m, 8)}, 8));
            }
            Operand merged = Operand::make_loc(
                compute(Op::Or, {Operand::make_loc(compute(Op::And, {d.hi, k}, 8)), placed}, 8));
            return vec_write(op(0), VecVal{d.lo, merged}, cur_sp);
        }
        VecVal v;
        if (!vec_read(op(1), v, cur_sp)) return false;
        // `mov d0, d1` / `mov s0, s1` name one lane: the rest of the
        // destination register is zeroed, not copied.
        const uint8_t bytes = vec_reg_bytes(op(0).reg);
        if (bytes == 8) v.hi = Operand::make_imm(0, 8);
        if (bytes == 4) {
            v.lo = Operand::make_loc(
                compute(Op::And, {v.lo, Operand::make_imm(0xffffffffull, 8)}, 8));
            v.hi = Operand::make_imm(0, 8);
        }
        return vec_write(op(0), v, cur_sp);
    }
    if (mn == "movi" || mn == "mvni") {
        if (a.op_count < 2) return false;
        const cs_arm64_op& io = op(1);
        if (io.type != ARM64_OP_IMM) return false;  // FP-encoded immediate form
        // `movi d0, #0x00ffff0000ffff` and `movi s0, #1` name the register
        // through a lane alias, so Capstone reports no vector arrangement and
        // the whole register is one lane: the immediate *is* the pattern.
        if (esize == 0) {
            const uint8_t bytes = vec_reg_bytes(op(0).reg);
            if (bytes == 8) {
                const uint64_t pat = uint64_t(io.imm);
                return vec_write(op(0), VecVal{Operand::make_imm(pat, 8),
                                               Operand::make_imm(pat, 8)}, cur_sp);
            }
            if (bytes == 4) {
                return vec_write(op(0), VecVal{Operand::make_imm(uint64_t(io.imm), 8),
                                               Operand::make_imm(0, 8)}, cur_sp);
            }
            return false;
        }
        const uint64_t imm = uint64_t(io.imm);
        const uint64_t shift = (io.shift.type == ARM64_SFT_LSL) ? uint64_t(io.shift.value) : 0;
        const uint64_t lane_mask = (esize >= 8) ? ~0ull : ((1ull << (8u * esize)) - 1ull);
        // Capstone reports the encoded imm8 below 64-bit elements and the whole
        // 64-bit pattern for 2d/1d, so the shift only applies to the former.
        uint64_t lane = (esize >= 8) ? imm : (((imm & 0xffull) << shift) & lane_mask);
        if (mn == "mvni") lane = ~lane & lane_mask;
        uint64_t half = 0;
        for (unsigned sh = 0; sh < 64; sh += 8u * esize) half |= lane << sh;
        return vec_write(op(0), VecVal{Operand::make_imm(half, 8), Operand::make_imm(half, 8)},
                         cur_sp);
    }
    if (mn == "dup") {
        if (a.op_count < 2 || esize == 0) return false;
        const cs_arm64_op& so = op(1);
        Operand val;
        if (so.type == ARM64_OP_REG && vec_reg_index(so.reg) >= 0) {
            VecVal s;
            if (!vec_read(so, s, cur_sp)) return false;
            const unsigned lane = so.vector_index >= 0 ? unsigned(so.vector_index) : 0u;
            const unsigned bitoff = lane * unsigned(esize) * 8u;
            Operand src = (bitoff < 64u) ? s.lo : s.hi;
            const unsigned sh = (bitoff < 64u) ? bitoff : bitoff - 64u;
            if (sh)
                src = Operand::make_loc(compute(Op::Shr, {src, Operand::make_imm(sh, 8)}, 8));
            const uint64_t m = (esize >= 8) ? ~0ull : ((1ull << (8u * esize)) - 1ull);
            val = Operand::make_loc(compute(Op::And, {src, Operand::make_imm(m, 8)}, 8));
        } else if (so.type == ARM64_OP_REG) {
            if (!reg_read(so.reg, esize, val)) return false;
        } else {
            return false;
        }
        Operand h = Operand::make_loc(
            intrinsic_value("binoryx_bcast", {val, Operand::make_imm(esize, 8)}));
        return vec_write(op(0), VecVal{h, h}, cur_sp);
    }
    // ---- bitwise: no lane structure to preserve --------------------------
    if (mn == "bic" && a.op_count >= 2 && op(1).type == ARM64_OP_IMM) {
        // `bic v18.4h, #0xff, lsl #8`: clear the given bit pattern inside every
        // lane. The pattern is repeated per lane, so clearing it from the whole
        // 64-bit half is the same operation as clearing it lane by lane.
        if (esize == 0) return false;
        const uint64_t shift = (op(1).shift.type == ARM64_SFT_LSL) ? uint64_t(op(1).shift.value) : 0;
        const uint64_t lm = (esize >= 8) ? ~0ull : ((1ull << (8u * esize)) - 1ull);
        const uint64_t lane = (uint64_t(op(1).imm) << shift) & lm;
        uint64_t half = 0;
        for (unsigned sh = 0; sh < 64; sh += 8u * esize) half |= lane << sh;
        VecVal x;
        if (!vec_read(op(0), x, cur_sp)) return false;
        const Operand keep = Operand::make_imm(~half, 8);
        return vec_write(op(0),
                         VecVal{Operand::make_loc(compute(Op::And, {x.lo, keep}, 8)),
                                Operand::make_loc(compute(Op::And, {x.hi, keep}, 8))},
                         cur_sp);
    }
    // ---- orr with a replicated immediate ---------------------------------
    if (mn == "orr" && a.op_count >= 2 && op(1).type == ARM64_OP_IMM) {
        if (esize == 0) return false;
        const uint64_t shift = (op(1).shift.type == ARM64_SFT_LSL) ? uint64_t(op(1).shift.value) : 0;
        const uint64_t lm = (esize >= 8) ? ~0ull : ((1ull << (8u * esize)) - 1ull);
        const uint64_t lane = (uint64_t(op(1).imm) << shift) & lm;
        uint64_t half = 0;
        for (unsigned sh = 0; sh < 64; sh += 8u * esize) half |= lane << sh;
        VecVal x;
        if (!vec_read(op(0), x, cur_sp)) return false;
        const Operand pat = Operand::make_imm(half, 8);
        return vec_write(op(0),
                         VecVal{loc_of(compute(Op::Or, {x.lo, pat}, 8)),
                                loc_of(compute(Op::Or, {x.hi, pat}, 8))},
                         cur_sp);
    }
    if (mn == "and" || mn == "orr" || mn == "eor" || mn == "bic" || mn == "orn" ||
        mn == "not" || mn == "mvn") {
        VecVal x;
        if (a.op_count < 2 || op(1).type == ARM64_OP_IMM) return false;  // handled below
        if (!vec_read(op(1), x, cur_sp)) return false;
        if (mn == "not" || mn == "mvn")
            return vec_write(op(0), VecVal{not_of(x.lo), not_of(x.hi)}, cur_sp);
        if (a.op_count < 3) return false;
        VecVal y;
        if (!vec_read(op(2), y, cur_sp)) return false;
        Op o = Op::And;
        if (mn == "orr") o = Op::Or;
        else if (mn == "eor") o = Op::Xor;
        else if (mn == "orn") o = Op::Or;
        if (mn == "bic" || mn == "orn") y = VecVal{not_of(y.lo), not_of(y.hi)};
        return vec_write(op(0),
                         VecVal{loc_of(compute(o, {x.lo, y.lo}, 8)),
                                loc_of(compute(o, {x.hi, y.hi}, 8))},
                         cur_sp);
    }
    // ---- lane arithmetic -------------------------------------------------
    if (mn == "add" || mn == "sub") {
        if (a.op_count < 3 || esize == 0) return false;
        VecVal x, y;
        if (!vec_read(op(1), x, cur_sp) || !vec_read(op(2), y, cur_sp)) return false;
        const Op o = (mn == "add") ? Op::Add : Op::Sub;
        if (esize >= 8)  // 64-bit lanes: an ordinary add on each half
            return vec_write(op(0),
                             VecVal{loc_of(compute(o, {x.lo, y.lo}, 8)),
                                    loc_of(compute(o, {x.hi, y.hi}, 8))},
                             cur_sp);
        const char* helper = (mn == "add") ? "binoryx_vadd" : "binoryx_vsub";
        return vec_write(op(0),
                         VecVal{Operand::make_loc(lane_intrinsic(helper, esize, {x.lo, y.lo})),
                                Operand::make_loc(lane_intrinsic(helper, esize, {x.hi, y.hi}))},
                         cur_sp);
    }
    // ---- lane multiply ---------------------------------------------------
    if (mn == "mul" || mn == "mneg") {
        if (a.op_count < 3 || esize == 0) return false;
        VecVal x, y;
        if (!vec_read(op(1), x, cur_sp) || !vec_read(op(2), y, cur_sp)) return false;
        if (mn == "mneg") return false;
        return vec_write(op(0),
                         VecVal{Operand::make_loc(lane_intrinsic("binoryx_vmul", esize, {x.lo, y.lo})),
                                Operand::make_loc(lane_intrinsic("binoryx_vmul", esize, {x.hi, y.hi}))},
                         cur_sp);
    }
    // ---- lane compares: all ones inside a lane that satisfies the test ----
    if (mn == "cmeq" || mn == "cmhs" || mn == "cmhi" || mn == "cmge" || mn == "cmgt") {
        if (a.op_count < 3 || esize == 0) return false;
        VecVal x;
        if (!vec_read(op(1), x, cur_sp)) return false;
        if (op(2).type == ARM64_OP_IMM) {
            // Only the compare-with-zero form is modelled.
            if (mn != "cmeq" || op(2).imm != 0) return false;
            return vec_write(op(0),
                             VecVal{Operand::make_loc(lane_intrinsic("binoryx_vceqz", esize, {x.lo})),
                                    Operand::make_loc(lane_intrinsic("binoryx_vceqz", esize, {x.hi}))},
                             cur_sp);
        }
        VecVal y;
        if (!vec_read(op(2), y, cur_sp)) return false;
        const char* helper = (mn == "cmeq")  ? "binoryx_vcmpeq"
                             : (mn == "cmhs") ? "binoryx_vcmhs"
                             : (mn == "cmhi") ? "binoryx_vcmhi"
                             : (mn == "cmge") ? "binoryx_vcmge"
                                              : "binoryx_vcmgt";
        return vec_write(op(0),
                         VecVal{Operand::make_loc(lane_intrinsic(helper, esize, {x.lo, y.lo})),
                                Operand::make_loc(lane_intrinsic(helper, esize, {x.hi, y.hi}))},
                         cur_sp);
    }
    // ---- widening shift-left-long ----------------------------------------
    // Reads the low 64 bits and produces a full 128-bit result, so the two
    // halves are computed from the same source half.
    if (mn == "sshll" || mn == "ushll") {
        if (a.op_count < 3 || op(1).type != ARM64_OP_REG) return false;
        const uint8_t sesz = vas_esize(op(1).vas);
        if (sesz == 0) return false;
        const uint64_t shift = (op(2).type == ARM64_OP_IMM) ? uint64_t(op(2).imm) : 0;
        VecVal x;
        if (!vec_read(op(1), x, cur_sp)) return false;
        const Operand sh = Operand::make_imm(shift, 8);
        const Operand sgn = Operand::make_imm(mn == "sshll" ? 1 : 0, 8);
        return vec_write(op(0),
                         VecVal{Operand::make_loc(
                                    lane_intrinsic("binoryx_vshll_lo", sesz, {x.lo, sh, sgn})),
                                Operand::make_loc(
                                    lane_intrinsic("binoryx_vshll_hi", sesz, {x.lo, sh, sgn}))},
                         cur_sp);
    }
    // ---- horizontal reduction --------------------------------------------
    if (mn == "addv") {
        if (a.op_count < 2 || op(1).type != ARM64_OP_REG) return false;
        const uint8_t esz = vas_esize(op(1).vas);
        if (esz == 0) return false;
        VecVal s;
        if (!vec_read(op(1), s, cur_sp)) return false;
        const Operand r = Operand::make_loc(lane_intrinsic("binoryx_vaddv", esz, {s.lo, s.hi}));
        // The sum lands in lane 0 and the rest of the destination is zeroed.
        const int idx = vec_lane_index(op(0).reg);
        if (idx < 0) return false;
        vec_assign(idx, r, Operand::make_imm(0, 8));
        return true;
    }
    // ---- moves between the vector and the general register file ----------
    if (mn == "fmov" && a.op_count >= 2) {
        const int si = (op(1).type == ARM64_OP_REG) ? vec_lane_index(op(1).reg) : -1;
        const int di = (op(0).type == ARM64_OP_REG) ? vec_lane_index(op(0).reg) : -1;
        if (si >= 0 && di < 0) {
            // vector -> general register: lane 0, truncated to the destination.
            const uint8_t dw = op_width(&op(0));
            Operand v = Operand::make_loc(vec_cell(si, false));
            if (dw < 8) v = Operand::make_loc(compute(Op::Cast, {v}, dw));
            return reg_write(op(0).reg, v, dw);
        }
        if (di >= 0 && si < 0) {
            // general register -> vector: lane 0, upper lanes zeroed.
            Operand v;
            if (!reg_read(op(1).reg, op_width(&op(1)), v)) return false;
            vec_assign(di, Operand::make_loc(compute(Op::Cast, {v}, 8)),
                       Operand::make_imm(0, 8));
            return true;
        }
        return false;
    }
    // ---- immediate lane shifts (SHL / USHR / SSHR) ------------------------
    if (mn == "shl" || mn == "ushr" || mn == "sshr" || mn == "sli" || mn == "sri") {
        if (a.op_count < 3 || esize == 0 || op(2).type != ARM64_OP_IMM) return false;
        if (mn == "sli" || mn == "sri") return false;  // shift-and-insert forms
        VecVal x;
        if (!vec_read(op(1), x, cur_sp)) return false;
        const uint64_t sh = uint64_t(op(2).imm) & 63u;
        const Operand shv = Operand::make_imm(sh, 8);
        if (esize >= 8)
            return vec_write(op(0),
                             VecVal{loc_of(compute(mn == "shl" ? Op::Shl : Op::Shr, {x.lo, shv}, 8)),
                                    loc_of(compute(mn == "shl" ? Op::Shl : Op::Shr, {x.hi, shv}, 8))},
                             cur_sp);
        const char* helper = (mn == "shl")    ? "binoryx_vshl_i"
                             : (mn == "ushr") ? "binoryx_vshr_i"
                                              : "binoryx_vsshr_i";
        return vec_write(op(0),
                         VecVal{Operand::make_loc(lane_intrinsic(helper, esize, {x.lo, shv})),
                                Operand::make_loc(lane_intrinsic(helper, esize, {x.hi, shv}))},
                         cur_sp);
    }
    // ---- multiply-accumulate into the destination (MLA / MLS) ------------
    if (mn == "mla" || mn == "mls") {
        if (a.op_count < 3 || esize == 0) return false;
        VecVal d, x, y;
        if (!vec_read(op(0), d, cur_sp)) return false;  // destination is an input
        if (!vec_read(op(1), x, cur_sp) || !vec_read(op(2), y, cur_sp)) return false;
        const char* helper = (mn == "mla") ? "binoryx_vmla" : "binoryx_vmls";
        return vec_write(op(0),
                         VecVal{Operand::make_loc(
                                    lane_intrinsic(helper, esize, {x.lo, y.lo, d.lo})),
                                Operand::make_loc(
                                    lane_intrinsic(helper, esize, {x.hi, y.hi, d.hi}))},
                         cur_sp);
    }
    // ---- shift right and accumulate into the destination (USRA) ----------
    if (mn == "usra" || mn == "sra") {
        if (a.op_count < 3 || esize == 0 || op(2).type != ARM64_OP_IMM) return false;
        if (mn == "sra") return false;
        VecVal d, x;
        if (!vec_read(op(0), d, cur_sp)) return false;  // destination is an input
        if (!vec_read(op(1), x, cur_sp)) return false;
        const Operand shv = Operand::make_imm(uint64_t(op(2).imm) & 63u, 8);
        return vec_write(op(0),
                         VecVal{Operand::make_loc(
                                    lane_intrinsic("binoryx_vusra", esize, {x.lo, shv, d.lo})),
                                Operand::make_loc(
                                    lane_intrinsic("binoryx_vusra", esize, {x.hi, shv, d.hi}))},
                         cur_sp);
    }
    // ---- narrow (XTN / XTN2 / SHRN / SHRN2) ------------------------------
    // The result lanes are half as wide as the source's, so the whole 64-bit
    // result fits in one half of the destination and the upper half is
    // zeroed (the *2 forms write the upper half and keep the destination's
    // lower half). Expanded per lane in the IR: the binoryx_vshrn_8 helper
    // dropped the source's upper 64-bit lane entirely, which is exactly
    // the lane `shrn v0.2s, v0.2d, #32` packs into result lane 1
    // (27_magic_div fx_udiv_shift).
    if (mn == "xtn" || mn == "xtn2" || mn == "shrn" || mn == "shrn2") {
        if (a.op_count < 2 || op(1).type != ARM64_OP_REG) return false;
        const uint8_t sesz = vas_esize(op(1).vas);
        if (sesz == 0 || sesz == 1) return false;
        VecVal x;
        if (!vec_read(op(1), x, cur_sp)) return false;
        const uint64_t sh =
            ((mn == "shrn" || mn == "shrn2") && a.op_count >= 3 &&
             op(2).type == ARM64_OP_IMM)
                ? uint64_t(op(2).imm)
                : 0;
        const unsigned sbits = 8u * unsigned(sesz);
        const unsigned dbits = sbits / 2u;
        const unsigned lanes = 128u / sbits;
        const uint64_t dmask = (1ull << dbits) - 1ull;
        Operand narrowed = Operand::make_imm(0, 8);
        for (unsigned i = 0; i < lanes; ++i) {
            Operand src = (i < lanes / 2u) ? x.lo : x.hi;
            const unsigned off = (i % (lanes / 2u)) * sbits;
            const uint64_t total = uint64_t(off) + sh;
            if (total)
                src = Operand::make_loc(compute(
                    Op::Shr, {src, Operand::make_imm(total, 8)}, 8));
            Operand lane = Operand::make_loc(
                compute(Op::And, {src, Operand::make_imm(dmask, 8)}, 8));
            if (i * dbits)
                lane = Operand::make_loc(compute(
                    Op::Shl, {lane, Operand::make_imm(i * dbits, 8)}, 8));
            narrowed = Operand::make_loc(compute(Op::Or, {narrowed, lane}, 8));
        }
        if (mn == "xtn2" || mn == "shrn2") {  // keep destination's low half
            VecVal d;
            if (!vec_read(op(0), d, cur_sp)) return false;
            return vec_write(op(0), VecVal{d.lo, narrowed}, cur_sp);
        }
        return vec_write(op(0), VecVal{narrowed, Operand::make_imm(0, 8)}, cur_sp);
    }
    // ---- ZIP1/ZIP2, TRN1/TRN2, UZP1/UZP2: elements from both sources ------
    if (mn == "zip1" || mn == "zip2" || mn == "trn1" || mn == "trn2" ||
        mn == "uzp1" || mn == "uzp2") {
        if (a.op_count < 3 || esize == 0) return false;
        VecVal x, y;
        if (!vec_read(op(1), x, cur_sp) || !vec_read(op(2), y, cur_sp)) return false;
        const std::string base = "binoryx_v" + mn + "_";
        return vec_write(op(0),
                         VecVal{Operand::make_loc(lane_intrinsic(
                                    (base + "lo").c_str(), esize, {x.lo, x.hi, y.lo, y.hi})),
                                Operand::make_loc(lane_intrinsic(
                                    (base + "hi").c_str(), esize, {x.lo, x.hi, y.lo, y.hi}))},
                         cur_sp);
    }
    // ---- byte table lookup (TBL) -----------------------------------------
    // TBL Vd.16b, {Vn..}, Vm.16b: every byte of Vm indexes a byte of the
    // concatenated table registers. The table can be one to four registers,
    // which is the operand count minus the index vector.
    if (mn == "tbl") {
        if (a.op_count < 3) return false;
        const cs_arm64_op& idxop = op(a.op_count - 1);
        if (idxop.type != ARM64_OP_REG) return false;
        const size_t nregs = size_t(a.op_count) - 2;
        if (nregs < 1 || nregs > 4) return false;
        std::vector<Operand> args;
        for (size_t i = 0; i < 4; ++i) {
            if (i < nregs) {
                VecVal t;
                if (!vec_read(op(int(1 + i)), t, cur_sp)) return false;
                args.push_back(t.lo);
                args.push_back(t.hi);
            } else {
                args.push_back(Operand::make_imm(0, 8));
                args.push_back(Operand::make_imm(0, 8));
            }
        }
        VecVal idx;
        if (!vec_read(idxop, idx, cur_sp)) return false;
        args.push_back(Operand::make_imm(uint64_t(nregs), 8));
        std::vector<Operand> lo_args = args, hi_args = args;
        lo_args.insert(lo_args.end() - 1, idx.lo);
        hi_args.insert(hi_args.end() - 1, idx.hi);
        return vec_write(op(0),
                         VecVal{Operand::make_loc(intrinsic_value("binoryx_vtbl", std::move(lo_args))),
                                Operand::make_loc(intrinsic_value("binoryx_vtbl", std::move(hi_args)))},
                         cur_sp);
    }
    // ---- lane negation, reversal and population count --------------------
    if (mn == "neg") {
        if (a.op_count < 2 || esize == 0) return false;
        VecVal x;
        if (!vec_read(op(1), x, cur_sp)) return false;
        if (esize >= 8)
            return vec_write(op(0), VecVal{loc_of(compute(Op::Neg, {x.lo}, 8)),
                                           loc_of(compute(Op::Neg, {x.hi}, 8))}, cur_sp);
        return vec_write(op(0),
                         VecVal{Operand::make_loc(lane_intrinsic("binoryx_vneg", esize, {x.lo})),
                                Operand::make_loc(lane_intrinsic("binoryx_vneg", esize, {x.hi}))},
                         cur_sp);
    }
    if (mn == "rev64") {
        if (a.op_count < 2 || esize == 0) return false;
        VecVal x;
        if (!vec_read(op(1), x, cur_sp)) return false;
        if (esize >= 8)  // one element per half: REV64 is the identity
            return vec_write(op(0), x, cur_sp);
        return vec_write(op(0),
                         VecVal{Operand::make_loc(lane_intrinsic("binoryx_vrev64", esize, {x.lo})),
                                Operand::make_loc(lane_intrinsic("binoryx_vrev64", esize, {x.hi}))},
                         cur_sp);
    }
    if (mn == "cnt") {
        if (a.op_count < 2) return false;
        const uint8_t esz = vas_esize(op(1).vas);
        if (esz != 1) return false;  // CNT is defined on byte lanes only
        VecVal x;
        if (!vec_read(op(1), x, cur_sp)) return false;
        return vec_write(op(0),
                         VecVal{Operand::make_loc(lane_intrinsic("binoryx_vcnt", 1, {x.lo})),
                                Operand::make_loc(lane_intrinsic("binoryx_vcnt", 1, {x.hi}))},
                         cur_sp);
    }
    // ---- per-lane variable shift -----------------------------------------
    // USHL/SSHL take the shift count from the low 8 bits of each lane of
    // the second operand, *signed*: a negative count shifts right (logical
    // for USHL, arithmetic for SSHL), and a count at or beyond the lane
    // width produces zero (or the sign fill for an arithmetic right
    // shift). Compilers use exactly that to bring each bit to the lane LSB
    // in popcount-style code (39_bitops fx_popcount_shift: shift lanes
    // -1..-31), so modelling only left shifts silently zeroes most lanes.
    // Expanded per lane in the IR rather than through the binoryx_vushl helper,
    // whose contract is left-shift-only.
    if (mn == "ushl" || mn == "sshl") {
        if (a.op_count < 3 || esize == 0) return false;
        VecVal x, y;
        if (!vec_read(op(1), x, cur_sp) || !vec_read(op(2), y, cur_sp)) return false;
        const bool sgn = (mn == "sshl");
        const unsigned bits = 8u * unsigned(esize);
        const uint64_t lm = (bits >= 64u) ? ~0ull : ((1ull << bits) - 1ull);
        auto imm8 = [](uint64_t v) { return Operand::make_imm(v, 8); };
        auto bin = [&](Op op, const Operand& p, const Operand& q, bool s = false) {
            return Operand::make_loc(compute(op, {p, q}, 8, s));
        };
        auto shift_half = [&](const Operand& xh, const Operand& yh) {
            Operand acc = imm8(0);
            for (unsigned off = 0; off < 64u; off += bits) {
                Operand lane = xh;
                if (off) lane = bin(Op::Shr, lane, imm8(off));
                if (bits < 64u) lane = bin(Op::And, lane, imm8(lm));
                Operand cnt = yh;
                if (off) cnt = bin(Op::Shr, cnt, imm8(off));
                cnt = bin(Op::And, cnt, imm8(0xff));
                const Operand neg = bin(Op::UGe, cnt, imm8(128));
                // |count|: 256-cnt when negative (128 for cnt==128), else cnt.
                const Operand amt =
                    Operand::make_loc(compute(
                        Op::Select, {neg, bin(Op::Sub, imm8(256), cnt), cnt}, 8));
                const Operand too_far = bin(Op::UGe, amt, imm8(bits));
                // Clamp so the C shift itself is never out of range; the
                // too_far select below supplies the architectural result.
                const Operand amt_c = Operand::make_loc(
                    compute(Op::Select, {too_far, imm8(bits - 1u), amt}, 8));
                Operand left = bin(Op::Shl, lane, amt_c);
                if (bits < 64u) left = bin(Op::And, left, imm8(lm));
                Operand right;
                if (sgn && bits < 64u) {
                    // Sign-extend the lane to 64 bits, shift arithmetically,
                    // then mask back: that is the lane-width SAR.
                    const unsigned sh = 64u - bits;
                    Operand ext = bin(Op::Sar, bin(Op::Shl, lane, imm8(sh)), imm8(sh), true);
                    right = bin(Op::And, bin(Op::Sar, ext, amt_c, true), imm8(lm));
                } else if (sgn) {
                    right = bin(Op::Sar, lane, amt_c, true);
                } else {
                    right = bin(Op::Shr, lane, amt_c);
                }
                Operand res = Operand::make_loc(compute(Op::Select, {neg, right, left}, 8));
                Operand far_val = imm8(0);
                if (sgn) {
                    // Arithmetic right shift past the width: all sign bits.
                    const Operand sign_bit = bin(Op::And, lane, imm8(1ull << (bits - 1u)));
                    far_val = Operand::make_loc(compute(
                        Op::Select,
                        {neg,
                         Operand::make_loc(compute(
                             Op::Select,
                             {bin(Op::Ne, sign_bit, imm8(0)), imm8(lm), imm8(0)}, 8)),
                         imm8(0)},
                        8));
                }
                res = Operand::make_loc(compute(Op::Select, {too_far, far_val, res}, 8));
                if (off) res = bin(Op::Shl, res, imm8(off));
                acc = bin(Op::Or, acc, res);
            }
            return acc;
        };
        return vec_write(op(0), VecVal{shift_half(x.lo, y.lo), shift_half(x.hi, y.hi)},
                         cur_sp);
    }
    // ---- bitwise select: Vd = (Vn & Vd) | (Vm & ~Vd) ----------------------
    if (mn == "bsl") {
        if (a.op_count < 3) return false;
        VecVal mask, x, y;
        if (!vec_read(op(0), mask, cur_sp)) return false;  // destination is an input
        if (!vec_read(op(1), x, cur_sp) || !vec_read(op(2), y, cur_sp)) return false;
        auto pick = [&](const Operand& m, const Operand& a1, const Operand& a2) {
            Operand kept = Operand::make_loc(compute(Op::And, {a1, m}, 8));
            Operand nm = Operand::make_loc(compute(Op::Not, {m}, 8));
            Operand alt = Operand::make_loc(compute(Op::And, {a2, nm}, 8));
            return Operand::make_loc(compute(Op::Or, {kept, alt}, 8));
        };
        return vec_write(op(0), VecVal{pick(mask.lo, x.lo, y.lo), pick(mask.hi, x.hi, y.hi)},
                         cur_sp);
    }
    // ---- byte extract across the 128-bit register (EXT) ------------------
    // EXT concatenates the two sources and shifts the pair right by `#imm`
    // bytes, which is how a compiler moves data between the two halves of a
    // register (an unaligned vector load, a 16-byte shift).
    if (mn == "ext") {
        if (a.op_count < 4 || op(3).type != ARM64_OP_IMM) return false;
        const unsigned k = unsigned(op(3).imm) & 15u;
        VecVal x, y;
        if (!vec_read(op(1), x, cur_sp) || !vec_read(op(2), y, cur_sp)) return false;
        if (k == 0) return vec_write(op(0), x, cur_sp);
        if (k < 8) {
            const unsigned bits = 8u * k;
            Operand lo = Operand::make_loc(
                compute(Op::Or, {loc_of(compute(Op::Shr, {x.lo, Operand::make_imm(bits, 8)}, 8)),
                                 loc_of(compute(Op::Shl, {y.lo, Operand::make_imm(64u - bits, 8)}, 8))},
                        8));
            Operand hi = loc_of(compute(Op::Shr, {y.lo, Operand::make_imm(bits, 8)}, 8));
            return vec_write(op(0), VecVal{lo, hi}, cur_sp);
        }
        const unsigned bits = 8u * (k - 8u);
        Operand lo = bits ? loc_of(compute(Op::Shr, {y.lo, Operand::make_imm(bits, 8)}, 8)) : y.lo;
        Operand hi = bits ? loc_of(compute(Op::Shr, {y.hi, Operand::make_imm(bits, 8)}, 8)) : y.hi;
        return vec_write(op(0), VecVal{lo, hi}, cur_sp);
    }
    // ---- shift-left-long, widening from the *upper* half (USHLL2/SSHLL2) --
    if (mn == "ushll2" || mn == "sshll2") {
        if (a.op_count < 3 || op(1).type != ARM64_OP_REG) return false;
        const uint8_t sesz = vas_esize(op(1).vas);
        if (sesz == 0) return false;
        const uint64_t shift = (op(2).type == ARM64_OP_IMM) ? uint64_t(op(2).imm) : 0;
        VecVal x;
        if (!vec_read(op(1), x, cur_sp)) return false;
        const Operand sh = Operand::make_imm(shift, 8);
        const Operand sgn = Operand::make_imm(mn == "sshll2" ? 1 : 0, 8);
        return vec_write(op(0),
                         VecVal{Operand::make_loc(
                                    lane_intrinsic("binoryx_vshll_lo", sesz, {x.hi, sh, sgn})),
                                Operand::make_loc(
                                    lane_intrinsic("binoryx_vshll_hi", sesz, {x.hi, sh, sgn}))},
                         cur_sp);
    }
    // ---- widening add (UADDW) --------------------------------------------
    if (mn == "uaddw" || mn == "uaddw2") {
        if (a.op_count < 3) return false;
        const uint8_t sesz = vas_esize(op(2).vas);
        if (sesz == 0 || esize == 0) return false;
        VecVal x, y;
        if (!vec_read(op(1), x, cur_sp) || !vec_read(op(2), y, cur_sp)) return false;
        // UADDW2 widens from the upper half of the second source.
        const Operand b = (mn == "uaddw2") ? y.hi : y.lo;
        return vec_write(op(0),
                         VecVal{Operand::make_loc(lane_intrinsic("binoryx_vuaddw", sesz, {x.lo, b})),
                                Operand::make_loc(lane_intrinsic("binoryx_vuaddw", sesz, {x.hi, b}))},
                         cur_sp);
    }
    // ---- widening multiply long (UMULL/UMULL2, vector form) --------------
    if (mn == "umull" || mn == "umull2" || mn == "smull" || mn == "smull2") {
        if (a.op_count < 3) return false;
        const uint8_t sesz = vas_esize(op(1).vas);
        if (sesz == 0) return false;
        VecVal x, y;
        if (!vec_read(op(1), x, cur_sp) || !vec_read(op(2), y, cur_sp)) return false;
        const bool high = (mn == "umull2" || mn == "smull2");
        const bool sgn = (mn == "smull" || mn == "smull2");
        const Operand a_half = high ? x.hi : x.lo;
        const Operand b_half = high ? y.hi : y.lo;
        const std::string stem = sgn ? "binoryx_vsmull_" : "binoryx_vumull_";
        return vec_write(op(0),
                         VecVal{Operand::make_loc(
                                    lane_intrinsic((stem + "lo").c_str(), sesz, {a_half, b_half})),
                                Operand::make_loc(
                                    lane_intrinsic((stem + "hi").c_str(), sesz, {a_half, b_half}))},
                         cur_sp);
    }
    // ---- interleave the upper halves (ZIP2) ------------------------------
    // Only the 64-bit-lane form has a closed shape here: with two lanes per
    // register, ZIP2 of .2d is exactly {a[1], b[1]}, i.e. the upper halves.
    if (mn == "zip2") {
        if (a.op_count < 3 || esize != 8) return false;
        VecVal x, y;
        if (!vec_read(op(1), x, cur_sp) || !vec_read(op(2), y, cur_sp)) return false;
        return vec_write(op(0), VecVal{x.hi, y.hi}, cur_sp);
    }
    // ---- single-lane load/store (LD1/ST1 of one element) -----------------
    // `ld1 {v0.s}[2], [x10], #4` reads one element of the register file and
    // post-increments the base, so the writeback is part of the instruction.
    if ((mn == "ld1" || mn == "st1") && a.op_count >= 2 && op(0).vector_index >= 0 &&
        op(1).type == ARM64_OP_MEM) {
        const uint8_t esz = esize ? esize : 4;
        const unsigned bitoff = unsigned(op(0).vector_index) * 8u * unsigned(esz);
        const uint64_t lm = (esz >= 8) ? ~0ull : ((1ull << (8u * esz)) - 1ull);
        const unsigned off = (bitoff < 64u) ? bitoff : bitoff - 64u;
        // A post-indexed access addresses the base register itself: the
        // displacement is the writeback amount, not part of the address.
        cs_arm64_op memop = op(1);
        const bool post_index = a.writeback && memop.mem.base != ARM64_REG_INVALID;
        const int64_t post = post_index ? int64_t(memop.mem.disp) : 0;
        if (post_index) memop.mem.disp = 0;
        VecVal d;
        if (!vec_read(op(0), d, cur_sp)) return false;
        Operand& dst = (bitoff < 64u) ? d.lo : d.hi;
        if (mn == "ld1") {
            MemRef m = resolve_mem(memop, esz, cur_sp);
            if (!m.ok) return false;
            Operand loaded = m.direct ? Operand::make_loc(m.loc)
                                      : loc_of(compute(Op::Load, {loc_of(m.loc)}, esz));
            Operand placed = loaded;
            if (off) placed = loc_of(compute(Op::Shl, {placed, Operand::make_imm(off, 8)}, 8));
            const uint64_t keep = ~(lm << off);
            dst = loc_of(compute(
                Op::Or, {loc_of(compute(Op::And, {dst, Operand::make_imm(keep, 8)}, 8)), placed},
                8));
            if (!vec_write(op(0), d, cur_sp)) return false;
        } else {
            Operand lane = dst;
            if (off) lane = loc_of(compute(Op::Shr, {lane, Operand::make_imm(off, 8)}, 8));
            if (!vec_store(memop, VecVal{lane, lane}, esz, cur_sp)) return false;
        }
        if (post_index) {
            Operand base;
            if (!reg_read(memop.mem.base, 8, base)) return false;
            Operand next = loc_of(compute(
                Op::Add, {base, Operand::make_imm(uint64_t(post), 8)}, 8));
            if (!reg_write(memop.mem.base, next, 8)) return false;
        }
        return true;
    }
    mark_incomplete("unsupported vector instruction '" + mn + "'", insn.address);
    return false;
}

// Track SP height and base-register writeback within a block. Stack slots
// are named by offset from the entry SP, so a block that adjusts SP in its
// prologue (`sub sp, sp, #0xe0`, `stp x29, x30, [sp, #-48]!`) must name the
// locals it stores afterwards with the *new* height; using the block-entry
// height instead puts the store and a later block's load in different slots,
// which is how stack buffers and the AAPCS64 va_list register-save area were
// lost. A post/pre-indexed access likewise updates its base register, which
// pointer-bumping loops rely on.
void A64Lifter::apply_sp_writeback(const cs_insn& insn, int64_t& cur_sp) {
    const cs_arm64& a = insn.detail->arm64;
    const std::string mn = insn.mnemonic ? insn.mnemonic : "";
    auto op = [&](int i) -> const cs_arm64_op& { return a.operands[i]; };

    if (a.writeback) {
        int mem_idx = -1;
        for (int i = a.op_count - 1; i >= 0; --i)
            if (op(i).type == ARM64_OP_MEM) {
                mem_idx = i;
                break;
            }
        if (mem_idx < 0) return;
        const unsigned base = op(mem_idx).mem.base;
        int64_t delta = 0;
        if (a.post_index) {
            if (a.op_count > mem_idx + 1 && op(mem_idx + 1).type == ARM64_OP_IMM)
                delta = op(mem_idx + 1).imm;
        } else {
            delta = op(mem_idx).mem.disp;
        }
        if (base == ARM64_REG_SP) {
            if (cur_sp != kUnknownSp) cur_sp += delta;
            return;
        }
        // LD1/ST1 single-lane forms already emit their writeback in the
        // vector path; every other form leaves it to here.
        if (mn == "ld1" || mn == "st1") return;
        A64Reg br;
        if (!map_reg(base, br) || br.is_zero) return;
        // A load whose destination is its own base is unpredictable in the
        // architecture; keep the loaded value rather than the writeback.
        if (a.op_count > 0 && op(0).type == ARM64_OP_REG && op(0).reg == base &&
            mn.rfind("st", 0) != 0)
            return;
        Operand old;
        if (!reg_read(base, 8, old)) return;
        Operand next = Operand::make_loc(
            compute(Op::Add, {old, Operand::make_imm(uint64_t(delta), 8)}, 8));
        reg_write(base, next, 8);
        return;
    }
    if ((mn == "add" || mn == "sub") && a.op_count == 3 &&
        op(0).type == ARM64_OP_REG && op(0).reg == ARM64_REG_SP &&
        op(1).type == ARM64_OP_REG && op(2).type == ARM64_OP_IMM) {
        if (op(1).reg == ARM64_REG_SP) {
            if (cur_sp != kUnknownSp)
                cur_sp += (mn == "add") ? op(2).imm : -op(2).imm;
        } else if (op(1).reg == ARM64_REG_X29 && fp_off_ != kUnknownSp) {
            cur_sp = fp_off_ + ((mn == "add") ? op(2).imm : -op(2).imm);
        } else {
            cur_sp = kUnknownSp;
        }
        return;
    }
    if ((mn == "add" || mn == "sub") && a.op_count >= 2 &&
        op(0).type == ARM64_OP_REG && op(0).reg == ARM64_REG_SP) {
        cur_sp = kUnknownSp;  // dynamic allocation
        return;
    }
    if (mn == "mov" && a.op_count == 2 && op(0).type == ARM64_OP_REG &&
        op(0).reg == ARM64_REG_SP) {
        cur_sp = (op(1).type == ARM64_OP_REG && op(1).reg == ARM64_REG_X29 &&
                  fp_off_ != kUnknownSp)
                     ? fp_off_
                     : kUnknownSp;
    }
}

void A64Lifter::lift_block(RawBlock& b) {
    cur_ = &b;
    if (b.id == 0) {
        // Materialise live-in argument snapshots at entry (livein_snap_).
        for (const auto& [cell, snap] : livein_snap_)
            assign(snap, Operand::make_loc(Location::reg_loc(cell, 8)));
    }
    // Flags set by the immediately preceding block stay live on a plain
    // fallthrough edge (e.g. `cmp; tbnz; b.hi`).
    bool carry_flags = false;
    if (b.id > 0 && b.id <= fn_.blocks.size()) {
        const RawBlock& prev = fn_.blocks[b.id - 1];
        const bool contiguous = prev.end == b.start;
        const bool unique_entry = branch_target_hits_.find(b.start) == branch_target_hits_.end();
        if (contiguous && unique_entry &&
            (prev.term == TermKind::Fallthrough || prev.term == TermKind::CondJump))
            carry_flags = true;
    }
    if (!carry_flags) flags_.valid = false;
    int64_t cur_sp = (b.id < sp_in_.size()) ? sp_in_[b.id] : kUnknownSp;
    if (binoryx_env::get("BINORYX_DEBUG_SP"))
        fprintf(stderr, "  lift b%u @%llx sp=%lld\n", b.id, (unsigned long long)b.start,
                (long long)cur_sp);
    bool terminates = false;
    // An instruction the lifter cannot model must not cost the block its
    // terminator. Control flow does not depend on the value semantics of the
    // instructions before it, and stopping early silently deletes a CFG edge:
    // `cmp w0, w9; addv s0, v0.4s; fmov w8, s0; b.eq L` lost the `b.eq`, which
    // turned a guarded loop into one that is entered unconditionally and never
    // leaves. Everything after the first unmodelled instruction is skipped, so
    // no semantics are invented; only the branch (or the `ret`) is still lifted.
    bool skipping = false;
    for (size_t k = 0; k < insn_block_.size(); ++k) {
        if (insn_block_[k] != b.id) continue;
        const cs_insn& ins = range_->insns()[k];
        if (skipping && !is_control_flow_insn(ins)) continue;
        const size_t emitted_before = b.stmts.size();
        if (!lift_insn(ins, cur_sp, terminates)) {
            mark_incomplete(std::string("unmodelled instruction '") +
                                (ins.mnemonic ? ins.mnemonic : "?") + "'",
                            ins.address);
            // Drop whatever the failed attempt emitted before giving up on it:
            // a half-lifted statement would describe an instruction the lifter
            // has just declared it cannot model.
            b.stmts.resize(emitted_before);
            skipping = true;
            continue;
        }
        apply_sp_writeback(ins, cur_sp);
        if (terminates) break;
    }
    if (!terminates) {
        b.term = TermKind::Fallthrough;
        b.fallthrough = b.end;
    }
}

bool A64Lifter::run(uint64_t entry, uint64_t limit) {
    fn_.arch = Arch::AArch64;
    fn_.entry = entry;
    const size_t len = size_t(limit > entry ? limit - entry : 0);
    const uint8_t* code = bin_.vaddr_to_ptr(entry, len);
    if (!code) {
        diag_.error("lift.range", "function body is not mapped in the binary", entry);
        return false;
    }
    range_ = std::make_unique<DecodedRange>(Arch::AArch64, code, len, entry, diag_);
    if (range_->count() == 0) return false;
    arg_state_.assign(ai_.int_args.size(), 0);
    fp_arg_written_.assign(8, false);
    uses_fp_ = false;
    scan_livein_args();
    fn_.insn_count = uint32_t(range_->count());
    fn_limit_ = limit;
    partition();
    detect_frame_pointer();
    analyse_stack();
    scan_nzcv_need();
    for (auto& b : fn_.blocks) lift_block(b);
    link_blocks(fn_);
    return true;
}

}  // namespace

bool lift_aarch64(const Binary& bin, uint64_t entry, uint64_t limit, const std::string& name,
                  RawFunction& fn, DiagnosticSink& diag) {
    fn.name = name;
    A64Lifter lifter(bin, fn, diag);
    return lifter.run(entry, limit);
}

}  // namespace binoryx
