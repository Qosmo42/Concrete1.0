// BINORYX — scalability / no-hang regression tests (standalone).
// SPDX-License-Identifier: MIT
//
// Not yet wired into CMakeLists.txt (that file is outside this change's
// ownership); build manually against the core library, e.g.:
//   c++ -std=c++20 -I include tests/unit/scalability_tests.cpp \
//       -L /tmp/bx-scalability -lbinoryx_core -o /tmp/scalability_tests \
//       -Wl,-rpath,/tmp/bx-scalability   (plus capstone/pthread as needed)
// usage: scalability_tests <fixture-binary>
//
// Covers the matrix failures: a complex function must degrade to a named
// stub instead of hanging, an overall deadline must still leave an output
// file holding every completed function, and a normal run must emit real
// bodies (the guards must not stub everything).

#include <cstdio>
#include <fstream>
#include <sstream>
#include <string>

#include "binoryx/decompiler/decompiler.hpp"

namespace {
int g_pass = 0, g_fail = 0;
void check(bool cond, const std::string& what) {
    if (cond) { ++g_pass; std::printf("  ok   %s\n", what.c_str()); }
    else { ++g_fail; std::printf("  FAIL %s\n", what.c_str()); }
}
std::string slurp(const std::string& path) {
    std::ifstream f(path, std::ios::binary);
    std::ostringstream ss;
    ss << f.rdbuf();
    return ss.str();
}
bool contains(const std::string& h, const std::string& n) {
    return h.find(n) != std::string::npos;
}
}  // namespace

int main(int argc, char** argv) {
    if (argc < 2) {
        std::printf("usage: scalability_tests <fixture-binary>\n");
        return 2;
    }
    const std::string fixture = argv[1];

    std::printf("- normal run emits real bodies\n");
    {
        binoryx::DecompileOptions opt;
        opt.input_file = fixture;
        opt.output_file = "/tmp/scalability_normal.c";
        opt.jobs = 4;
        auto r = binoryx::decompile(opt);
        check(r.stats.functions_total > 0, "functions found");
        check(r.stats.functions_complete > 0, "some functions complete");
        check(contains(slurp(opt.output_file), "return"),
              "output file holds bodies");
    }

    std::printf("- tiny work budget stubs by name, does not hang\n");
    {
        binoryx::DecompileOptions opt;
        opt.input_file = fixture;
        opt.output_file = "/tmp/scalability_budget.c";
        opt.max_function_values = 1;  // every real function exceeds this
        auto r = binoryx::decompile(opt);
        check(r.stats.functions_budget_exceeded > 0,
              "budget-exceeded functions counted");
        check(contains(slurp(opt.output_file), "work budget exceeded"),
              "stub names the budget in the output");
    }

    std::printf("- expired overall deadline still leaves output\n");
    {
        binoryx::DecompileOptions opt;
        opt.input_file = fixture;
        opt.output_file = "/tmp/scalability_deadline.c";
        opt.overall_timeout_s = 0.001;  // already past when passes start
        auto r = binoryx::decompile(opt);
        check(r.stats.partial, "run marked partial");
        check(r.stats.functions_total > 0, "functions still reported");
        const std::string out = slurp(opt.output_file);
        check(!out.empty(), "output file exists and is non-empty");
        check(contains(out, "Body not reconstructed"),
              "unstarted functions are explicit stubs, not missing");
    }

    std::printf("- tiny per-function timeout stubs, does not hang\n");
    {
        binoryx::DecompileOptions opt;
        opt.input_file = fixture;
        opt.output_file = "/tmp/scalability_fn_timeout.c";
        opt.function_timeout_s = 0.001;
        opt.jobs = 4;
        auto r = binoryx::decompile(opt);
        check(r.stats.functions_total > 0, "functions still reported");
        check(!slurp(opt.output_file).empty(), "output file non-empty");
    }

    std::printf("scalability tests: %d passed, %d failed\n", g_pass, g_fail);
    return g_fail ? 1 : 0;
}
