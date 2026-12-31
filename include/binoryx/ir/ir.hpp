// BINORYX — architecture independent IR.
// SPDX-License-Identifier: MIT
//
// Two layers live here:
//   * the *raw* layer, produced by the per-architecture lifters. It is
//     machine-shaped: statements read and write storage Locations.
//   * the *SSA* layer, produced by the dataflow stage, where every value is an
//     immutable node in a def-use DAG and storage has been renamed.
// Structuring and code generation consume the SSA layer only.

#pragma once

#include <cstdint>
#include <limits>
#include <map>
#include <optional>
#include <string>
#include <vector>

#include "binoryx/core/core.hpp"

namespace binoryx {

using ValueId = uint32_t;
inline constexpr ValueId kNoValue = std::numeric_limits<ValueId>::max();
inline constexpr int64_t kUnknownSp = std::numeric_limits<int64_t>::min();

// ---------------------------------------------------------------------------
// Registers
// ---------------------------------------------------------------------------
// A register file is flattened into 64-bit cells; a RegRef names a cell plus
// the access width. Sub-register aliasing (al/ax/eax/rax) is resolved by the
// lifter into masked extracts of the owning cell.
struct RegRef {
    uint16_t id = 0;
    uint8_t width = 8;
    bool operator==(const RegRef& o) const { return id == o.id && width == o.width; }
};

// ---------------------------------------------------------------------------
// Storage locations
// ---------------------------------------------------------------------------
struct Location {
    enum class Kind : uint8_t { Invalid = 0, Reg, Temp, Stack, Global, FrameBase } kind =
        Kind::Invalid;
    RegRef reg;           // Kind::Reg
    uint32_t temp = 0;    // Kind::Temp — lifter scratch, renamed away by SSA
    int64_t stack_off = 0;  // Kind::Stack — byte offset from the function's entry SP
    uint64_t addr = 0;      // Kind::Global
    uint8_t width = 8;      // access width in bytes

    bool valid() const { return kind != Kind::Invalid; }
    static Location reg_loc(uint16_t id, uint8_t w) {
        Location l;
        l.kind = Kind::Reg;
        l.reg = RegRef{id, w};
        l.width = w;
        return l;
    }
    static Location temp_loc(uint32_t t, uint8_t w) {
        Location l;
        l.kind = Kind::Temp;
        l.temp = t;
        l.width = w;
        return l;
    }
    static Location stack_loc(int64_t off, uint8_t w) {
        Location l;
        l.kind = Kind::Stack;
        l.stack_off = off;
        l.width = w;
        return l;
    }
    static Location global_loc(uint64_t a, uint8_t w) {
        Location l;
        l.kind = Kind::Global;
        l.addr = a;
        l.width = w;
        return l;
    }
    static Location frame_base(uint8_t w = 8) {
        Location l;
        l.kind = Kind::FrameBase;
        l.width = w;
        return l;
    }
    bool same_storage(const Location& o) const {
        if (kind != o.kind) return false;
        switch (kind) {
            case Kind::Reg: return reg == o.reg;
            case Kind::Temp: return temp == o.temp;
            case Kind::Stack: return stack_off == o.stack_off;
            case Kind::Global: return addr == o.addr;
            case Kind::FrameBase: return true;
            default: return false;
        }
    }
};

struct Operand {
    bool is_imm = false;
    uint64_t imm = 0;
    Location loc;
    uint8_t width = 8;

    static Operand make_imm(uint64_t v, uint8_t w) {
        Operand o;
        o.is_imm = true;
        o.imm = v;
        o.width = w;
        return o;
    }
    static Operand make_loc(Location l) {
        Operand o;
        o.is_imm = false;
        o.loc = l;
        o.width = l.width;
        return o;
    }
};

// ---------------------------------------------------------------------------
// Value nodes (SSA layer)
// ---------------------------------------------------------------------------
enum class Op : uint8_t {
    Const = 0,
    Reg,        // an unrenamed register cell (live-in, or architectural state)
    Temp,       // SSA value of a renamed location
    Copy,       // identity move (width conversion happens through Cast)
    Var,        // live-in value of a variable (parameter or uninitialised slot)
    AddrOf,     // address of a recovered variable (extra = stack offset, name set by types)
    Phi,
    Load,
    Add,
    Sub,
    Mul,
    SDiv,
    UDiv,
    SMod,
    UMod,
    And,
    Or,
    Xor,
    Shl,
    Shr,
    Sar,
    Not,
    Neg,
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
    ULt,
    ULe,
    UGt,
    UGe,
    Cast,       // truncate / zero-extend / sign-extend to node width
    Select,
    Call,
    Intrinsic,  // architecture specific, emitted as a named helper call
};

const char* op_name(Op op);
bool op_is_compare(Op op);
bool op_is_commutative(Op op);

struct Value {
    Op op = Op::Const;
    uint8_t width = 8;   // result width in bytes
    bool is_signed = false;
    uint64_t imm = 0;    // Const
    uint64_t extra = 0;  // Intrinsic id / call target address
    std::string name;    // intrinsic or callee name
    std::vector<ValueId> args;
    ValueId target = kNoValue;  // Call: indirect target value
};

// ---------------------------------------------------------------------------
// Raw statements (lifter output)
// ---------------------------------------------------------------------------
struct RawStmt {
    enum class Kind : uint8_t { Compute, Load, Store, Call, Ret, Barrier } kind = Kind::Compute;
    Op op = Op::Add;
    Location dst;
    std::vector<Operand> srcs;
    uint8_t width = 4;
    bool is_signed = false;
    uint64_t imm = 0;
    // Call
    std::string callee;
    bool has_callee = false;
    uint64_t callee_addr = 0;
    bool is_indirect_call = false;
    // Store address (when the destination is memory rather than a Location)
    bool store_to_memory = false;
    Location store_addr;      // location holding the address expression
    uint64_t store_addr_global = 0;  // absolute address when known
    bool store_addr_is_global = false;
};

enum class TermKind : uint8_t {
    Fallthrough = 0,
    Jump,
    CondJump,
    Switch,
    Return,
    IndirectJump,
};

struct RawBlock {
    uint32_t id = 0;
    uint64_t start = 0;
    uint64_t end = 0;
    std::vector<RawStmt> stmts;
    TermKind term = TermKind::Fallthrough;
    uint64_t target = 0;       // Jump target / CondJump taken target
    uint64_t fallthrough = 0;  // address of the next block when not taken
    bool cond_is_false = false;  // condition means "fall through when true"
    Location cond;               // location holding the condition
    bool cond_is_imm = false;
    uint64_t cond_imm = 0;
    std::vector<std::pair<uint64_t, uint64_t>> switch_cases;  // (value, target)
    uint64_t switch_default = 0;
    Location switch_value;
    std::vector<uint32_t> succs;
    std::vector<uint32_t> preds;
    uint64_t last_insn_addr = 0;
    uint32_t flags_unknown = 0;  // diagnostics
};

struct RawFunction {
    std::string name;
    uint64_t entry = 0;
    uint64_t end = 0;
    std::vector<RawBlock> blocks;
    std::vector<uint32_t> params;  // register ids observed live-in
    uint8_t ret_width = 8;
    bool uses_frame_pointer = false;
    // The frame base (rbp / x29) relative to the function's entry SP. Every
    // stack Location is measured from the entry SP, while debug information
    // measures a variable from the frame base, so this is what reconciles the
    // two: stack_off == frame_base_off + fbreg.
    int64_t frame_base_off = 0;
    int64_t frame_size = 0;
    uint32_t insn_count = 0;
    Arch arch = Arch::Unknown;
    bool complete = true;  // false when control flow could not be resolved
    std::string note;
};

}  // namespace binoryx
