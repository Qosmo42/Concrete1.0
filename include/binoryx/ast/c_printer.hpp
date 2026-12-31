// BINORYX — C generation from the HL AST via the Visitor interface.
// SPDX-License-Identifier: MIT
//
// This printer renders exactly what the AST says: precedence-aware
// parentheses, no re-derivation from SSA. Policy that today lives in
// c_codegen (which expressions to materialise, recovered-string
// naming, vtable shapes, liveness-based dead-def removal) belongs in
// passes / bridge options that shape the AST before printing, so the
// printed C is a pure function of the tree.

#pragma once

#include <string>

#include "binoryx/ast/ast.hpp"

namespace binoryx::ast {

struct CPrinterOptions {
    int indent_width = 4;
    // Append " /* 0x401000 bb3 */" provenance comments from Origin.
    bool annotate_origin = false;
    // Print integer literals in hex (0x2a) instead of decimal.
    bool hex_literals = false;
};

// Render a statement block as C statements (no enclosing braces),
// each line indented by `indent_level`.
std::string print_block(const Block& block, const CPrinterOptions& opt = {},
                        int indent_level = 0);

// Render one expression as C (precedence-correct standalone).
std::string print_expr(const Expr& expr, const CPrinterOptions& opt = {});

// Render a full function definition:
//   uint64_t name(uint64_t a, char *b) { ... }
std::string print_function(const HlFunction& fn, const CPrinterOptions& opt = {});

}  // namespace binoryx::ast
