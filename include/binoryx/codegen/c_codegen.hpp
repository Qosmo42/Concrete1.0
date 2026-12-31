// BINORYX — C11 code generation.
// SPDX-License-Identifier: MIT
#pragma once

#include <map>
#include <set>
#include <string>
#include <vector>
#include <vector>

#include "binoryx/analysis/ssa.hpp"
#include "binoryx/cfg/structurize.hpp"

namespace binoryx {

// A data object recovered from the image: a string (possibly under an XOR key)
// or a byte table the code indexes into. Emitting it as a named object is what
// makes the reconstructed C self-contained: an absolute address in the output
// would point at nothing once the file is rebuilt.
struct RecoveredString {
    uint64_t addr = 0;
    uint8_t key = 0;
    std::vector<uint8_t> xor_key;  // repeating multi-byte XOR key, when >1 byte
    int len = 0;
    size_t extent = 0;  // image bytes occupied (UTF-16/32); 0 = len
    std::string text;
    std::string name;
    bool is_string = true;
    bool writable = false;        // .bss / .data: must not be emitted const
    int aes_bits = 0;             // 128/192/256 when this looks like a key
    size_t aes_offset = 0;
    std::vector<uint8_t> bytes;   // raw bytes for a data table
    std::string method;           // decoder chain that recovered it, e.g. "base64+affine-xor"
};

struct CodegenOptions {
    std::string function_name;   // overrides fn.name
    bool annotate = false;       // emit provenance comments
    bool emit_static = false;    // mark the function static
    // Names of functions defined in this binary. Anything else that is called
    // is an external symbol and gets a prototype at file scope.
    std::set<std::string> local_names;
    // Recovered parameter count per local function, used to keep call sites and
    // definitions in agreement.
    std::map<std::string, int> callee_arity;
    // Recovered data, keyed by the address the code refers to.
    const std::map<uint64_t, RecoveredString>* recovered = nullptr;
};

struct FunctionText {
    std::string signature;              // "uint32_t add(uint32_t arg1, uint32_t arg2)"
    std::string body;                   // full function definition
    std::vector<std::string> globals;   // global declarations this function needs
    std::vector<std::string> notes;
    std::map<std::string, int> externals;  // external callee -> max argument count
    bool ast_emitted = false;  // body produced via HL AST (lower+passes+printer)
};

FunctionText generate_c(SsaFunction& fn, const StructuredFunction& sf, const CodegenOptions& opt);

// A stable, compilable signature for a function with an unknown body.
std::string function_signature(const SsaFunction& fn, const CodegenOptions& opt);

}  // namespace binoryx
