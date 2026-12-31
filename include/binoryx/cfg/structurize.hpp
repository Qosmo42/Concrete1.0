// BINORYX — control-flow structuring: CFG regions to a statement AST.
// SPDX-License-Identifier: MIT

#pragma once

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

#include "binoryx/analysis/ssa.hpp"

namespace binoryx {

struct Stmt;
using StmtPtr = std::unique_ptr<Stmt>;

// Provenance of a Stmt in the original binary, stamped by the
// structurizer at emit/branch construction from the SSA block the
// statement was lowered from (block id + that block's address range;
// SsaStmt carries no per-instruction address, so addr/end_addr are
// the block endpoints). Empty (block_id == kNoBlockId) means
// synthesised (cleanup duplication keeps the original's origin;
// bridge attribution in binoryx/ast/bridge.hpp remains the fallback
// for empty origins). Consumers that need exact instruction
// addresses must refine from the block range.
struct StmtOrigin {
    static constexpr uint32_t kNoBlockId = UINT32_MAX;
    uint32_t block_id = kNoBlockId;
    uint64_t addr = 0;      // block start address, 0 if unknown
    uint64_t end_addr = 0;  // block end address, 0 if unknown
    bool empty() const { return block_id == kNoBlockId; }
};

struct Stmt {
    enum class Kind : uint8_t {
        Seq,
        If,
        Loop,
        // Recovered counted loop: for_init runs once before the
        // first test, cond is tested before each iteration (negate
        // as for Loop), for_step runs after each iteration (and on
        // continue). Both consumers handle it: the AST bridge lowers
        // it to a ForStmt and the legacy codegen emitter folds
        // init/step into a for header. The structurizer does not
        // emit it yet; counted loops are currently recovered by the
        // AST ForRecoveryPass from while shapes.
        For,
        Switch,
        Def,
        Store,
        Return,
        Break,
        Continue,
        Goto,
        Label,
        Comment,
    } kind = Kind::Seq;

    // Bodies.
    std::vector<StmtPtr> body;        // Seq items, If-then, Loop body, Switch case body
    std::vector<StmtPtr> else_body;   // If-else

    // If / Loop.
    ValueId cond = kNoValue;
    bool cond_is_imm = false;
    uint64_t cond_imm = 0;
    bool negate = false;

    // Loop.
    bool is_do_while = false;
    bool infinite = false;

    // For (see Kind::For): init/step statement lists.
    std::vector<StmtPtr> for_init;
    std::vector<StmtPtr> for_step;

    // Switch.
    ValueId switch_value = kNoValue;
    struct Case {
        int64_t value = 0;
        bool is_default = false;
        std::vector<StmtPtr> body;
        // Origin of the case target block (empty for a synthesised
        // label sharing another case's body origin).
        StmtOrigin origin;
    };
    std::vector<Case> cases;

    // Def.
    uint32_t var = 0;
    ValueId value = kNoValue;

    // Store.
    ValueId addr = kNoValue;
    ValueId store_value = kNoValue;
    uint8_t width = 8;

    // Return.
    bool has_return = false;
    ValueId ret = kNoValue;

    // Goto / Label.
    uint32_t label = 0;
    std::string comment;

    StmtOrigin origin;

    static StmtPtr make(Kind k) {
        auto s = std::make_unique<Stmt>();
        s->kind = k;
        return s;
    }
};

struct StructuredFunction {
    std::vector<StmtPtr> body;
    bool uses_goto = false;
    bool complete = true;
    std::string note;
};

StructuredFunction structure(SsaFunction& fn, DiagnosticSink& diag);

}  // namespace binoryx
