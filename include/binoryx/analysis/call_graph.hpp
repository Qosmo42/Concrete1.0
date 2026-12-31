// BINORYX — call graph analysis.
// SPDX-License-Identifier: MIT
//
// Who calls whom, built from evidence in the binary itself:
//
//   * direct calls (and tail jumps to a known function start / PLT stub)
//     are edges to the addressed callee;
//   * an indirect call becomes an edge only where the target is proven:
//     a GOT/pointer slot a relocation names or whose stored word points at
//     a function, or a register a constant-tracking pass can show holds a
//     function address on the path to the call site.  A vtable or object
//     dispatch through an unknown base register is never guessed — it is
//     counted as an unresolved indirect call, with the operand shape that
//     made it unresolvable;
//   * PLT stubs and one-jump thunks are resolved through to the imported
//     symbol or final target they jump to, so `printf` is a node, not an
//     anonymous stub address.
//
// Function boundaries come from the same sources the decompiler uses:
// defined function symbols, plus the symbol-free discovery pass when the
// binary carries no static function symbols (or when forced).  Each
// function body is walked by recursive descent (conditional jumps and
// switch jump tables are followed, padding and embedded data are not
// decoded), under an instruction budget and an optional wall-clock
// deadline, so a pathological input terminates with the bound reported
// in the stats instead of hanging.
#pragma once

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

#include "binoryx/core/core.hpp"

namespace binoryx {

enum class CalleeKind {
    Internal,        // a function recovered from this binary
    External,        // an imported symbol (reached via PLT/GOT/thunk)
    UnknownAddress,  // executable target that is no recovered function
};

const char* callee_kind_name(CalleeKind k);

enum class CallKind { Direct, TailCall, Indirect };

const char* call_kind_name(CallKind k);

struct CallGraphNode {
    uint64_t address = 0;   // function / PLT stub address; 0 for a pure import
    std::string name;
    CalleeKind kind = CalleeKind::Internal;
    bool is_function = false;  // a recovered function body (a potential caller)
    uint64_t size = 0;         // body extent when known
    size_t callers = 0;        // distinct incoming edges
    size_t callees = 0;        // distinct outgoing edges
};

struct CallGraphEdge {
    uint64_t caller = 0;
    std::string caller_name;
    uint64_t callee = 0;       // node address (0 for a pure import node)
    std::string callee_name;
    CalleeKind callee_kind = CalleeKind::Internal;
    size_t sites = 0;          // call sites contributing to this edge
    size_t direct_sites = 0;
    size_t tail_sites = 0;
    size_t indirect_sites = 0;
    bool recursive = false;    // caller == callee
    std::vector<uint64_t> site_addresses;
};

// One call site that could not be resolved to a callee — or, with kind
// TailCall, an unresolved indirect jump (tail call, switch or computed
// goto; counted separately in stats.indirect_jumps_unresolved, not as a
// call site).  `reason` names the construct that blocked resolution
// (unknown-base memory operand, register with no constant evidence,
// slot with no relocation/stored target, direct target outside
// executable memory, ...).
struct UnresolvedCallSite {
    uint64_t caller = 0;
    std::string caller_name;
    uint64_t site = 0;
    CallKind kind = CallKind::Indirect;
    std::string reason;
};

struct CallGraphOptions {
    bool discovery_enabled = true;   // symbol-free discovery when needed
    bool force_discovery = false;    // run it even when symbols exist
    size_t max_functions = 0;        // discovery cap; 0 = no cap
    double discovery_timeout_s = 0;  // discovery wall clock; 0 = scaled
    // Wall-clock deadline for the graph scan itself (discovery has its
    // own).  0 = no deadline; the per-function instruction budget still
    // bounds every body.  Hitting it sets stats.deadline_hit and leaves
    // the functions not yet scanned without outgoing edges — reported,
    // never silent.
    double deadline_s = 0;
    size_t max_instructions_per_function = 1'000'000;
};

struct CallGraphStats {
    size_t functions = 0;          // recovered function bodies scanned
    size_t nodes = 0;
    size_t edges = 0;              // distinct caller -> callee pairs
    size_t call_sites = 0;         // distinct (caller, call/tail site) pairs
    size_t direct_sites = 0;
    size_t tail_sites = 0;
    size_t indirect_sites = 0;
    // A site reached with different evidence on different paths can be
    // both resolved (an edge exists) and unresolved (another path proved
    // nothing); the two counts are per-site verdicts, not a partition.
    size_t indirect_resolved_sites = 0;
    size_t indirect_unresolved_sites = 0;
    size_t direct_unresolved_sites = 0;  // direct target not executable
    size_t indirect_jumps_unresolved = 0;  // switch/other indirect jumps
    size_t jump_table_targets = 0;         // switch targets followed
    size_t external_callees = 0;           // distinct imported symbols
    size_t external_edges = 0;
    size_t recursive_edges = 0;
    size_t unknown_target_sites = 0;  // sites calling an unrecovered address
    size_t instructions_decoded = 0;
    size_t functions_truncated = 0;   // instruction budget / deadline cut
    size_t functions_discovered = 0;  // from the discovery pass, if it ran
    bool discovery_ran = false;
    bool discovery_deadline_hit = false;
    bool discovery_capped = false;
    bool deadline_hit = false;
    double elapsed_ms = 0.0;
};

struct CallGraph {
    std::vector<CallGraphNode> nodes;   // internal by address, then external
    std::vector<CallGraphEdge> edges;   // by caller address, then callee
    std::vector<UnresolvedCallSite> unresolved;  // by site address
    CallGraphStats stats;
};

// Build the call graph for a loaded binary.  Never throws; an unsupported
// architecture (ARM32 today) yields an empty graph and an error diagnostic
// rather than a wrong graph.  x86-64, x86-32 and AArch64 are supported.
CallGraph build_call_graph(const Binary& bin, const CallGraphOptions& opt,
                           DiagnosticSink& diag);

// Renderers.  `title` is a display name for the input (usually its path).
std::string call_graph_text(const CallGraph& graph, const std::string& title,
                            const std::string& arch);
std::string call_graph_dot(const CallGraph& graph, const std::string& title);
std::string call_graph_json(const CallGraph& graph, const std::string& title,
                            const std::string& arch);

}  // namespace binoryx
