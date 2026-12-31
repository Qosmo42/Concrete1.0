// BINORYX — bridge from the 0.6.x SSA + Stmt representation to the
// high-level typed AST.
// SPDX-License-Identifier: MIT
//
// This is the minimal-invasive integration path: the structurizer
// keeps producing `StructuredFunction` (Stmt tree) and codegen keeps
// consuming it, while this bridge lowers the same tree — plus the SSA
// value DAG it references and the types type-recovery wrote into
// `Var::ctype` — into the typed AST that passes and the C printer
// operate on. Nothing here mutates the SSA function.
//
// Linkage preserved per node:
//   * type      — from Value width/signedness and Var::ctype
//                 (parse_ctype), i.e. type recovery's output;
//   * ssa_value — the ValueId the expression was lowered from;
//   * var_id    — the Var a VarExpr / declaration refers to;
//   * origin    — basic-block attribution (see below).
//
// Origin attribution: `Stmt` carries no provenance today, so the
// bridge reconstructs it by matching statements back to the SSA
// blocks they came from (a Def by (var, value), a Store by
// (addr, value), a branch by its condition value, ...). A match
// yields the block id and the block's start address; ambiguous
// matches list every candidate block. This is best-effort provenance
// until the structurizer stamps exact instruction addresses onto
// Stmt at emit time — at which point only this file changes.
//
// Known faithful-but-plain lowerings (policy stays with codegen
// until it moves into passes):
//   * Load(addr)  -> *(T *)(addr)   (ArrayAccess/MemberAccess need
//     the recovered-object analysis codegen currently owns);
//   * a shared SSA subexpression is expanded at each use, bounded by
//     BridgeOptions::max_expr_depth / max_expr_nodes; past the bound
//     a placeholder VarExpr("v<id>") is emitted and counted in
//     BridgeStats::truncated — never silently, and never a hang;
//   * Phi/Reg/Var values become the variable they name.

#pragma once

#include <cstdint>
#include <string>

#include "binoryx/ast/ast.hpp"
#include "binoryx/cfg/structurize.hpp"  // Stmt, StructuredFunction, SsaFunction

namespace binoryx::ast {

struct BridgeOptions {
    // Emit VarDeclStmt for Def instead of Assignment. Off by default:
    // today declarations are collected and emitted by codegen, and a
    // Def is usually not the declaration site.
    bool declare_defs = false;
    // Expansion bounds for the SSA value DAG (see header note).
    int max_expr_depth = 64;
    int max_expr_nodes = 4096;
};

struct BridgeStats {
    int stmts = 0;
    int exprs = 0;
    int nodes_with_origin = 0;
    int truncated = 0;  // expressions replaced by a v<id> placeholder
};

// Lower one SSA value to an expression tree.
ExprPtr lower_value(const SsaFunction& fn, ValueId id, const BridgeOptions& opt = {},
                    BridgeStats* stats = nullptr);

// Lower a whole structured function. The returned HlFunction takes
// its name/return type/parameters from the SSA function (parameter
// types from Var::ctype when type recovery has run).
HlFunction lower_function(const SsaFunction& fn, const StructuredFunction& sf,
                          const BridgeOptions& opt = {}, BridgeStats* stats = nullptr);

// Type of a recovered variable: Var::ctype when present, else
// width/signedness, pointer when the variable is used as an address.
TypeRef type_of_var(const Var& var);
// Type of an SSA value from its width/signedness.
TypeRef type_of_value(const Value& value);

}  // namespace binoryx::ast
