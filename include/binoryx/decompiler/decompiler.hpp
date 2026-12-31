// BINORYX — pipeline orchestration.
// SPDX-License-Identifier: MIT
#pragma once

#include <functional>
#include <string>
#include <vector>

#include "binoryx/core/core.hpp"

namespace binoryx {

struct DecompileOptions {
    std::string input_file;
    std::string output_file;      // empty: return the source in the result only
    std::string arch = "auto";    // auto | x86_64 | aarch64
    std::string format = "c";     // c
    std::string optimization = "balanced";
    std::string symbols = "auto";
    int jobs = 1;
    // Called once per finished function: (done, total). Never touches stdout.
    std::function<void(int, int)> progress;
    bool verify = false;
    bool annotate = false;
    bool keep_going = true;
    // Symbol-free function discovery. It runs by default when the input has no
    // function symbols, which is the only case it can improve on.
    size_t max_functions = 0;          // discovery cap; 0 = no cap (all functions)
    double discovery_timeout_s = 0;    // discovery wall clock; 0 = scaled to size
    bool discovery_enabled = true;     // false disables the discovery pass
    bool force_discovery = false;      // also run it on a symbol-bearing input
    // Deterministic per-function work budget. A function past any of these
    // limits is emitted as an explicit stub (complete=false, named note and
    // diagnostic) instead of risking an unbounded structurize/codegen pass.
    // Complexity, not wall clock, so -j1 and -j4 stay byte-identical.
    // 0 disables that limit. BINORYX_MAX_FUNCTION_VALUES overrides
    // max_function_values (used to exercise the stub path in tests).
    size_t max_function_blocks = 4096;
    size_t max_function_values = 20000;
    uint32_t max_function_depth = 384;
    uint32_t max_function_expanded_nodes = 4096;
    // Wall-clock hang guard, layered under the deterministic work budget
    // above: the budget cannot bound a stage that never returns (a lifter
    // loop, a combinatorial structurize on a function under the limits),
    // and one such function must not freeze the whole decompile. A
    // function still running after function_timeout_s is abandoned on its
    // worker thread (parked at idle priority, result discarded) and
    // emitted as an explicit stub; the rest of the binary finishes.
    // 0 = default (20 s, or BINORYX_FUNCTION_TIMEOUT); negative disables.
    // Unlike the work budget this can make output depend on machine load,
    // which is why the default is generous: it is a hang guard, not a
    // scheduler.
    double function_timeout_s = 0;
    // Soft overall deadline in seconds from decompile start (0 = none,
    // or BINORYX_TIMEOUT). Past it, unstarted functions are stubbed, the
    // remaining analysis phases are skipped, and assembly still runs, so
    // the output file holds every function that did complete. A function
    // pass 2 cannot reach keeps its completed pass-1 body rather than a
    // stub, and completed bodies are streamed (flushed) to the output
    // file as they finish, so even a kill leaves usable partial output.
    double overall_timeout_s = 0;
};

// Cooperative stop for a running decompile (e.g. from a SIGINT/SIGTERM
// handler): same effect as the overall deadline expiring now. The flag is
// process-wide and sticky; clear_stop_request() re-arms it before a run.
void request_stop();
void clear_stop_request();
bool stop_requested();

struct FunctionReport {
    std::string name;
    uint64_t address = 0;
    uint64_t size = 0;
    uint32_t instructions = 0;
    bool complete = true;
    std::string note;
    std::string signature;
    int blocks = 0;
    int params = 0;
    int locals = 0;
    int materialised_expressions = 0;  // large/shared exprs parked in a variable
    int simplified_expressions = 0;    // nodes folded by the post-SSA simplifier
    bool budget_exceeded = false;      // emitted as a stub, see note
    bool timed_out = false;            // stubbed by the wall-clock hang guard
};

struct DecompileStats {
    double elapsed_ms = 0.0;
    size_t functions_total = 0;
    size_t functions_complete = 0;
    size_t instructions_total = 0;
    int warnings = 0;
    int errors = 0;
    double coverage = 0.0;      // fraction of instructions in complete functions
    double mean_confidence = 0.0;
    // Populated only when the symbol-free discovery pass ran.
    size_t functions_discovered = 0;
    double discovery_ms = 0.0;
    bool discovery_deadline_hit = false;
    bool discovery_capped = false;
    size_t functions_budget_exceeded = 0;
    size_t functions_timed_out = 0;    // stubbed by function/overall timeout
    bool partial = false;              // deadline/stop cut the run short
    size_t expressions_materialised = 0;
    size_t expressions_simplified = 0;
};

struct DecompileResult {
    bool ok = false;
    std::string error_code;
    std::string error_message;
    std::string arch;
    std::string format;
    std::string c_source;
    std::vector<FunctionReport> functions;
    std::vector<Diagnostic> diagnostics;
    DecompileStats stats;
};

DecompileResult decompile(const DecompileOptions& opt);

// Capability matrix for the build, as (stage, architecture, status) rows.
struct CapabilityRow {
    std::string stage;
    std::string x86_64;
    std::string aarch64;
};
std::vector<CapabilityRow> capability_matrix();

}  // namespace binoryx
