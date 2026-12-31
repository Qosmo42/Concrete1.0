// BINORYX — SSA construction and dataflow.
// SPDX-License-Identifier: MIT
//
// Turns the raw, storage-shaped IR into SSA: every storage Location becomes a
// named variable, phi nodes are placed at dominance frontiers, and expressions
// are folded while values are built.

#pragma once

#include <cstdint>
#include <memory>
#include <optional>
#include <string>
#include <vector>

#include "binoryx/ir/ir.hpp"
#include "binoryx/lifter/lifter.hpp"

namespace binoryx {

struct Var {
    enum class Storage : uint8_t { Stack, Global, Param, Register, Temp } storage =
        Storage::Stack;
    uint32_t id = 0;
    int64_t stack_off = 0;
    // Stack object extent in bytes when this variable is the materialised
    // frame object (see SsaBuilder::plan_frame_object): declared as a byte
    // array of this size, and every stack slot inside it is accessed through
    // memory rather than as an independent SSA variable. 0 = scalar slot.
    int64_t extent = 0;
    uint64_t global_addr = 0;
    uint16_t reg_cell = 0;
    uint8_t width = 8;
    bool is_signed = false;
    bool is_param = false;
    int param_index = -1;
    bool is_stack_arg = false;
    bool is_address = false;      // used as a pointer/address operand
    bool snapshot = false;        // SSA-created temp parking one value at its read point
    uint32_t param_snapshot = UINT32_MAX;  // cell/slot var -> its Param snapshot var
    uint64_t initial = 0;         // globals: initialiser read from the image
    bool has_initial = false;
    std::string name;
    bool name_from_debug = false;  // the name came from debug information: keep it
    std::string ctype;
    // Data recovered from the image for a global: an XOR-encrypted string, or
    // a plain one, that the code refers to by address.
    bool has_recovered_data = false;
    bool is_encrypted = false;
    uint8_t xor_key = 0;
    int recovered_len = 0;
    std::string recovered_text;
};

struct SsaStmt {
    enum class Kind : uint8_t { Def, Phi, Store, Ret, Nop } kind = Kind::Nop;
    uint32_t var = 0;                 // Def/Phi destination variable
    ValueId value = kNoValue;         // Def value
    std::vector<ValueId> incoming;    // Phi inputs, in block->preds order
    ValueId addr = kNoValue;          // Store address
    uint8_t width = 8;
    std::optional<ValueId> ret;
};

struct SsaBlock {
    uint32_t id = 0;
    uint64_t start = 0;
    uint64_t end = 0;
    TermKind term = TermKind::Fallthrough;
    std::vector<SsaStmt> stmts;
    std::vector<uint32_t> succs;
    std::vector<uint32_t> preds;
    ValueId cond = kNoValue;
    bool cond_is_imm = false;
    uint64_t cond_imm = 0;
    uint32_t target = 0;
    uint32_t fallthrough = 0;
    std::vector<std::pair<uint64_t, uint32_t>> switch_cases;
    uint32_t switch_default = 0;
    ValueId switch_value = kNoValue;
};

struct SsaFunction {
    std::string name;
    uint64_t entry = 0;
    uint64_t end = 0;
    Arch arch = Arch::Unknown;
    std::vector<Value> values;
    std::vector<Var> vars;
    std::vector<SsaBlock> blocks;
    std::vector<uint32_t> params;  // var ids in ABI order
    uint8_t ret_width = 8;
    int64_t frame_offset = 0;   // frame pointer relative to the entry stack pointer
    bool ret_signed = false;
    // Producer's return type spelling from debug information, when it was
    // adopted (empty = use ret_width/ret_signed). Set by type recovery;
    // codegen prefers it in the signature.
    std::string ret_ctype;
    bool complete = true;
    std::string note;
    CfgInfo cfg;
    // Large/shared expressions the builder parked in a synthetic spill slot
    // instead of leaving them to be re-expanded at every use site (see
    // SsaBuilder::spill_value). Reported, never silent.
    int materialised_expressions = 0;

    ValueId add_value(Value v) {
        values.push_back(std::move(v));
        return ValueId(values.size() - 1);
    }
    const Value& value(ValueId id) const { return values[id]; }
    uint32_t add_var(Var v) {
        v.id = uint32_t(vars.size());
        vars.push_back(std::move(v));
        return vars.back().id;
    }
};

std::unique_ptr<SsaFunction> build_ssa(const RawFunction& raw, DiagnosticSink& diag);

// Fold a value graph: constants, algebraic identities, redundant casts.
// Simplification is in place (node ids stay valid for every use) and returns
// the root id. Rules are width-aware and never drop a side-effecting
// subexpression (call/load/intrinsic).
ValueId simplify_value(SsaFunction& fn, ValueId id);

// Simplify every value in the function; returns how many nodes changed.
// The builder already simplifies at construction, so this mainly catches
// nodes that became foldable after a later rewrite (e.g. a GOT load turned
// into a constant by the pipeline).
int simplify_function(SsaFunction& fn);

// Size of the value DAG as code generation would expand it: a phi, variable,
// constant or address renders as a leaf, everything else expands its
// operands, so a shared subexpression counts once per use. This is the
// number that used to reach 6.6e15 on an 890-value function and hang the
// emitter; the builder's spill bound keeps it small, and the pipeline's
// work budget checks it as a safety net.
struct ExpressionStats {
    size_t values = 0;
    size_t blocks = 0;
    size_t stmts = 0;
    uint32_t max_expanded_nodes = 0;  // capped at UINT32_MAX
    uint32_t max_depth = 0;
};
ExpressionStats expression_stats(const SsaFunction& fn);

}  // namespace binoryx
