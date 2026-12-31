// BINORYX — command line driver.
// SPDX-License-Identifier: MIT
//
//   binoryx -i input.so -o output.c
//   binoryx -i input.so --info
//   binoryx -i input.so -o out.c --arch auto -j4
//   binoryx --capabilities
//
// Progress: shown by default when stderr is a terminal, on stderr only, so
// `binoryx -i x.so > out.c` stays pure C and piped/redirected runs stay
// silent.  --progress forces it on (plain lines when stderr is not a tty),
// --no-progress forces it off; the last of the two wins.

#include <csignal>
#include <unistd.h>

#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "binoryx/analysis/call_graph.hpp"
#include "binoryx/api/binoryx_c.h"
#include "binoryx/binary/loader.hpp"
#include "binoryx/core/core.hpp"
#include "binoryx/decompiler/decompiler.hpp"

namespace {

void usage() {
    std::printf(
        "BINORYX %s — Binoryx Decompiler\n"
        "Binary Intelligence \xc2\xb7 Native Reconstruction\n"
        "\n"
        "usage: binoryx -i <input> [-o <output.c>] [options]\n"
        "\n"
        "options:\n"
        "  -i, --input <file>      input binary (ELF64, ELF32 x86/ARM, PE32+/PE32)\n"
        "  -o, --output <file>     write the reconstructed C to <file>\n"
        "      --arch <name>       auto | x86_64 | aarch64 | arm32 | x86_32\n"
        "                          (default auto)\n"
        "      --format <name>     c                        (default c)\n"
        "      --optimization <l>  balanced | aggressive    (default balanced)\n"
        "      --symbols <mode>    auto | ignore            (default auto)\n"
        "  -j, --jobs <n>          worker threads for the per-function passes\n"
        "                          (default 1, capped at 32; -j4 and --jobs=4\n"
        "                          are also accepted; output is identical for\n"
        "                          any job count)\n"
        "      --progress          show progress on stderr even when it is not\n"
        "                          a terminal (default: shown only on a tty;\n"
        "                          stdout and the output file stay clean)\n"
        "      --no-progress       never show progress\n"
        "      --max-functions <n> cap discovered functions (default: no cap,\n"
        "                          every function in the binary is recovered)\n"
        "      --discovery-timeout <s>\n"
        "                          discovery wall-clock budget in seconds\n"
        "                          (default: scaled to the binary size)\n"
        "      --function-timeout <s>\n"
        "                          per-function wall-clock hang guard: a\n"
        "                          function still running after <s> seconds\n"
        "                          is stubbed and the rest finishes\n"
        "                          (default 20, 0 disables)\n"
        "      --timeout <s>       overall soft deadline in seconds: past\n"
        "                          it, unstarted functions are stubbed and\n"
        "                          the output holds everything completed\n"
        "                          (default: none). Completed functions are\n"
        "                          streamed to the output file as they\n"
        "                          finish, and Ctrl-C / SIGTERM ends the\n"
        "                          run the same way instead of losing it\n"
        "      --discover          run function discovery even when symbols exist\n"
        "      --no-discovery      disable symbol-free function discovery\n"
        "      --annotate          add provenance/analysis comments\n"
        "                          (default: plain reconstructed C only)\n"
        "      --verify            compile-check the result when a compiler is found\n"
        "      --info              print the analysis report and exit\n"
        "      --json              print the report as JSON\n"
        "      --call-graph[=fmt]  print the call graph and exit instead of\n"
        "                          decompiling: fmt is text (default), dot\n"
        "                          (Graphviz) or json; --json selects json.\n"
        "                          Direct and tail calls are edges; indirect\n"
        "                          calls are edges only where a GOT/pointer\n"
        "                          slot or a proven constant names the\n"
        "                          target, otherwise they are counted\n"
        "                          unresolved. With -o the graph is written\n"
        "                          to that file\n"
        "      --capabilities      print the support matrix and exit\n"
        "      --version           print the version and exit\n",
        BINORYX_VERSION);
}

enum class ProgressMode { Auto, On, Off };

// Renders engine progress.  The engine reports (done, total) in
// function-passes: every candidate function is processed twice (pass 1
// recovers arities, pass 2 emits), so total == 2 * functions and the
// percentage is a real fraction of that work, not a timer.  Callbacks arrive
// serialised and monotonic from the engine, but the renderer still locks:
// it must never interleave two redraws if that ever changes.
struct ProgressRenderer {
    bool enabled = false;
    bool tty = false;
    bool drew = false;       // a tty line is on screen and needs closing
    bool saw_total = false;  // engine reported a function count
    int last_bucket = -1;    // last 10% bucket printed in non-tty mode
    std::mutex mu;
    std::chrono::steady_clock::time_point last_draw{};
    // Heartbeat state. Discovery, the string scan, inter-pass analysis
    // and final assembly report no unit count, and on a large binary
    // they (or a pass whose workers are all inside long functions) can
    // stay silent for minutes -- indistinguishable from a hang, which is
    // exactly what the 0.5.4 matrix recorded (progress 0% for 600 s on
    // kuna/rizin/node). A ticker thread prints elapsed time and the
    // last known count whenever no progress callback has arrived for
    // 5 s. It reports only measured facts: elapsed wall time, the last
    // (done,total) the engine actually sent, and how long ago.
    std::atomic<bool> heartbeat_run{false};
    std::atomic<long long> started_ms{0};
    std::atomic<long long> last_update_ms{0};
    std::atomic<int> last_done{-1};
    std::atomic<int> last_total{0};
    std::thread heartbeat;

    static long long now_ms() {
        return (long long)std::chrono::duration_cast<std::chrono::milliseconds>(
                   std::chrono::steady_clock::now().time_since_epoch())
            .count();
    }

    void heartbeat_loop() {
        while (heartbeat_run.load()) {
            for (int i = 0; i < 10 && heartbeat_run.load(); ++i)
                std::this_thread::sleep_for(std::chrono::milliseconds(500));
            if (!heartbeat_run.load()) break;
            const long long now = now_ms();
            const long long silent_s = (now - last_update_ms.load()) / 1000;
            if (silent_s < 5) continue;
            const long long elapsed_s = (now - started_ms.load()) / 1000;
            const int done = last_done.load();
            const int total = last_total.load();
            std::lock_guard<std::mutex> lock(mu);
            if (!heartbeat_run.load()) break;
            if (tty) {
                if (done >= 0 && total > 0)
                    std::fprintf(stderr,
                                 "\r\033[K[%s] %3d%%  %d/%d function-passes "
                                 "(%llds elapsed, last completion %llds ago)",
                                 bar((done * 100) / total).c_str(),
                                 (done * 100) / total, done, total, elapsed_s,
                                 silent_s);
                else
                    std::fprintf(stderr,
                                 "\r\033[K[%s]   --%%  loading / discovering "
                                 "functions (%llds elapsed)",
                                 bar(0).c_str(), elapsed_s);
                std::fflush(stderr);
                drew = true;
            } else {
                if (done >= 0 && total > 0)
                    std::fprintf(stderr,
                                 "progress: still working: %llds elapsed, "
                                 "%d/%d function-passes, last completion "
                                 "%llds ago\n",
                                 elapsed_s, done, total, silent_s);
                else
                    std::fprintf(stderr,
                                 "progress: still working: %llds elapsed, "
                                 "loading / discovering functions (no "
                                 "function count yet)\n",
                                 elapsed_s);
                std::fflush(stderr);
            }
        }
    }

    static std::string bar(int pct) {
        constexpr int kWidth = 24;
        const int filled = (pct * kWidth) / 100;
        return std::string(size_t(filled), '#') + std::string(size_t(kWidth - filled), '-');
    }

    // Before the engine knows the function count: loading, discovery and the
    // string scan are real work with no unit count yet, so say so instead of
    // inventing a percentage.
    void start() {
        if (!enabled) return;
        started_ms.store(now_ms());
        last_update_ms.store(started_ms.load());
        heartbeat_run.store(true);
        heartbeat = std::thread([this] { heartbeat_loop(); });
        if (tty) {
            std::fprintf(stderr, "\r\033[K[%s]   --%%  loading / discovering functions",
                         bar(0).c_str());
            std::fflush(stderr);
            drew = true;
        } else {
            std::fprintf(stderr, "progress: loading / discovering functions\n");
            std::fflush(stderr);
        }
    }

    void on_progress(int done, int total) {
        if (!enabled || total <= 0) return;
        // Record before any throttling below: the heartbeat measures
        // silence since the last engine callback, not since the last
        // line actually printed.
        last_done.store(done);
        last_total.store(total);
        last_update_ms.store(now_ms());
        std::lock_guard<std::mutex> lock(mu);
        saw_total = true;
        const int pct = (done * 100) / total;
        const int functions = total / 2;
        const int pass = (functions > 0 && done > functions) ? 2 : 1;
        if (tty) {
            // Redraw at most every 50 ms (plus the final 100%): with many
            // small functions a redraw per completion is pure terminal I/O.
            const auto now = std::chrono::steady_clock::now();
            if (done < total &&
                std::chrono::duration_cast<std::chrono::milliseconds>(now - last_draw).count() <
                    50)
                return;
            last_draw = now;
            std::fprintf(stderr,
                         "\r\033[K[%s] %3d%%  %d/%d function-passes (pass %d/2, %d functions)",
                         bar(pct).c_str(), pct, done, total, pass, functions);
            std::fflush(stderr);
            drew = true;
        } else {
            // Forced on into a pipe/file: one plain line per 10% step, not
            // one per function, so logs stay readable on large inputs.
            const int bucket = pct / 10;
            if (bucket == last_bucket && done < total) return;
            last_bucket = bucket;
            std::fprintf(stderr,
                         "progress: [%s] %3d%%  %d/%d function-passes (pass %d/2, %d functions)\n",
                         bar(pct).c_str(), pct, done, total, pass, functions);
            std::fflush(stderr);
        }
    }

    // Close the tty line so the result/error that follows starts clean.
    // `clear` erases an unfinished bar (load failure, no functions) instead
    // of leaving a stale percentage above the error message.
    void finish(bool clear) {
        if (heartbeat_run.exchange(false) && heartbeat.joinable())
            heartbeat.join();
        if (!enabled || !tty || !drew) return;
        std::lock_guard<std::mutex> lock(mu);
        if (clear || !saw_total)
            std::fprintf(stderr, "\r\033[K");
        else
            std::fprintf(stderr, "\n");
        std::fflush(stderr);
        drew = false;
    }
};

bool parse_jobs(const char* text, int& jobs) {
    if (!text || !*text) return false;
    char* end = nullptr;
    const long v = std::strtol(text, &end, 10);
    if (!end || *end != '\0' || v < 1 || v > 1024) return false;
    jobs = int(v);
    return true;
}

}  // namespace

int main(int argc, char** argv) {
    std::string input, output, arch = "auto", format = "c", optimization = "balanced",
                              symbols = "auto";
    int jobs = 1;
    ProgressMode progress_mode = ProgressMode::Auto;
    bool annotate = false, info = false, json = false, verify = false;
    bool call_graph = false;
    std::string call_graph_format;  // empty: text, or json when --json
    std::string max_functions, discovery_timeout, function_timeout, overall_timeout;
    bool discover = false, no_discovery = false;

    for (int i = 1; i < argc; ++i) {
        const std::string a = argv[i];
        auto need = [&](const char* what) -> const char* {
            if (i + 1 >= argc) {
                std::fprintf(stderr, "error: %s requires a value\n", what);
                return nullptr;
            }
            return argv[++i];
        };
        auto set_jobs = [&](const char* v) -> bool {
            if (parse_jobs(v, jobs)) return true;
            std::fprintf(stderr, "error: --jobs requires a positive integer, got '%s'\n",
                         v ? v : "");
            return false;
        };
        if (a == "-i" || a == "--input") {
            const char* v = need("--input");
            if (!v) return 2;
            input = v;
        } else if (a == "-o" || a == "--output") {
            const char* v = need("--output");
            if (!v) return 2;
            output = v;
        } else if (a == "--arch") {
            const char* v = need("--arch");
            if (!v) return 2;
            arch = v;
        } else if (a == "--format") {
            const char* v = need("--format");
            if (!v) return 2;
            format = v;
        } else if (a == "--optimization") {
            const char* v = need("--optimization");
            if (!v) return 2;
            optimization = v;
        } else if (a == "--symbols") {
            const char* v = need("--symbols");
            if (!v) return 2;
            symbols = v;
        } else if (a == "--progress") {
            progress_mode = ProgressMode::On;
        } else if (a == "--no-progress") {
            progress_mode = ProgressMode::Off;
        } else if (a == "--jobs" || a == "-j") {
            const char* v = need("--jobs");
            if (!v || !set_jobs(v)) return 2;
        } else if (a.rfind("--jobs=", 0) == 0) {
            if (!set_jobs(a.c_str() + 7)) return 2;
        } else if (a.rfind("-j", 0) == 0 && a.size() > 2) {
            if (!set_jobs(a.c_str() + 2)) return 2;
        } else if (a == "--max-functions") {
            const char* v = need("--max-functions");
            if (!v) return 2;
            max_functions = v;
        } else if (a.rfind("--max-functions=", 0) == 0) {
            max_functions = a.c_str() + 16;
        } else if (a == "--discovery-timeout") {
            const char* v = need("--discovery-timeout");
            if (!v) return 2;
            discovery_timeout = v;
        } else if (a.rfind("--discovery-timeout=", 0) == 0) {
            discovery_timeout = a.c_str() + 20;
        } else if (a == "--function-timeout") {
            const char* v = need("--function-timeout");
            if (!v) return 2;
            function_timeout = v;
        } else if (a.rfind("--function-timeout=", 0) == 0) {
            function_timeout = a.c_str() + 19;
        } else if (a == "--timeout") {
            const char* v = need("--timeout");
            if (!v) return 2;
            overall_timeout = v;
        } else if (a.rfind("--timeout=", 0) == 0) {
            overall_timeout = a.c_str() + 10;
        } else if (a == "--discover") {
            discover = true;
        } else if (a == "--no-discovery") {
            no_discovery = true;
        } else if (a == "--annotate") {
            annotate = true;
        } else if (a == "--verify") {
            verify = true;
        } else if (a == "--info") {
            info = true;
        } else if (a == "--json") {
            json = true;
        } else if (a == "--call-graph") {
            call_graph = true;
        } else if (a.rfind("--call-graph=", 0) == 0) {
            call_graph = true;
            call_graph_format = a.c_str() + 13;
            if (call_graph_format != "text" && call_graph_format != "dot" &&
                call_graph_format != "json") {
                std::fprintf(stderr,
                             "error: --call-graph format must be text, dot or "
                             "json, got '%s'\n",
                             call_graph_format.c_str());
                return 2;
            }
        } else if (a == "--capabilities") {
            std::printf("%s\n", binoryx_capabilities_json());
            return 0;
        } else if (a == "--version") {
            std::printf("binoryx %s\n", binoryx_version());
            return 0;
        } else if (a == "-h" || a == "--help") {
            usage();
            return 0;
        } else {
            std::fprintf(stderr, "error: unknown option '%s'\n", a.c_str());
            usage();
            return 2;
        }
    }

    if (input.empty()) {
        usage();
        return 2;
    }

    if (call_graph) {
        // Call-graph mode is an analysis, not a decompile: load the binary
        // and walk it directly, honouring the same discovery controls.
        binoryx::DiagnosticSink diag;
        auto bin = binoryx::load_binary(input, diag);
        if (!bin) {
            std::fprintf(stderr, "error: %s\n",
                         diag.items().empty()
                             ? "failed to load the input"
                             : diag.items().back().message.c_str());
            return 1;
        }
        if (arch != "auto" && !arch.empty()) {
            binoryx::Arch want = binoryx::Arch::Unknown;
            if (arch == "x86_64" || arch == "x86-64" || arch == "amd64")
                want = binoryx::Arch::X86_64;
            else if (arch == "aarch64" || arch == "arm64")
                want = binoryx::Arch::AArch64;
            else if (arch == "arm32" || arch == "armv7" || arch == "thumb")
                want = binoryx::Arch::ARM32;
            else if (arch == "x86_32" || arch == "x86-32" || arch == "i386")
                want = binoryx::Arch::X86_32;
            if (want == binoryx::Arch::Unknown) {
                std::fprintf(stderr, "error: unknown architecture '%s'\n",
                             arch.c_str());
                return 2;
            }
            if (want != bin->arch) {
                std::fprintf(stderr,
                             "error: requested architecture does not match "
                             "the input binary\n");
                return 1;
            }
        }
        binoryx::CallGraphOptions gopt;
        gopt.discovery_enabled = !no_discovery;
        gopt.force_discovery = discover;
        if (!max_functions.empty())
            gopt.max_functions = size_t(std::strtoull(max_functions.c_str(),
                                                      nullptr, 10));
        if (!discovery_timeout.empty())
            gopt.discovery_timeout_s = std::strtod(discovery_timeout.c_str(),
                                                   nullptr);
        if (!overall_timeout.empty())
            gopt.deadline_s = std::strtod(overall_timeout.c_str(), nullptr);
        const binoryx::CallGraph graph =
            binoryx::build_call_graph(*bin, gopt, diag);
        if (diag.has_errors()) {
            for (const auto& d : diag.items())
                if (d.severity == binoryx::Severity::Error)
                    std::fprintf(stderr, "error: %s: %s\n", d.code.c_str(),
                                 d.message.c_str());
            return 1;
        }
        const std::string fmt = !call_graph_format.empty()
                                    ? call_graph_format
                                    : (json ? "json" : "text");
        const std::string rendered =
            fmt == "dot"
                ? binoryx::call_graph_dot(graph, input)
                : fmt == "json"
                      ? binoryx::call_graph_json(graph, input,
                                                 binoryx::arch_name(bin->arch))
                      : binoryx::call_graph_text(graph, input,
                                                 binoryx::arch_name(bin->arch));
        if (output.empty()) {
            std::printf("%s", rendered.c_str());
        } else {
            std::FILE* f = std::fopen(output.c_str(), "w");
            if (!f) {
                std::fprintf(stderr, "error: cannot write %s\n", output.c_str());
                return 1;
            }
            std::fwrite(rendered.data(), 1, rendered.size(), f);
            std::fclose(f);
            std::printf("wrote %s (%zu functions, %zu edges, %.1f ms)\n",
                        output.c_str(), graph.stats.functions,
                        graph.stats.edges, graph.stats.elapsed_ms);
        }
        return 0;
    }

    binoryx_context* ctx = binoryx_create();
    if (!ctx) {
        std::fprintf(stderr, "error: out of memory\n");
        return 1;
    }
    binoryx_set_option(ctx, "arch", arch.c_str());
    binoryx_set_option(ctx, "format", format.c_str());
    binoryx_set_option(ctx, "optimization", optimization.c_str());
    binoryx_set_option(ctx, "symbols", symbols.c_str());
    const std::string jobs_str = std::to_string(jobs);
    binoryx_set_option(ctx, "jobs", jobs_str.c_str());
    if (!max_functions.empty()) binoryx_set_option(ctx, "max_functions", max_functions.c_str());
    if (!discovery_timeout.empty())
        binoryx_set_option(ctx, "discovery_timeout", discovery_timeout.c_str());
    if (discover) binoryx_set_option(ctx, "discover", "1");
    if (no_discovery) binoryx_set_option(ctx, "discovery_enabled", "0");
    binoryx_set_option(ctx, "annotate", annotate ? "1" : "0");
    binoryx_set_option(ctx, "verify", verify ? "1" : "0");

    // Timeouts travel through the environment: the C API option table
    // has no entries for them yet, and the engine already reads
    // BINORYX_FUNCTION_TIMEOUT / BINORYX_TIMEOUT as its fallback.
    auto set_timeout_env = [](const char* env_name, const char* flag,
                              const std::string& value) -> bool {
        if (value.empty()) return true;
        char* end = nullptr;
        const double v = std::strtod(value.c_str(), &end);
        if (!end || *end != '\0' || v < 0) {
            std::fprintf(stderr, "error: %s requires a non-negative number, got '%s'\n",
                         flag, value.c_str());
            return false;
        }
        setenv(env_name, value.c_str(), 1);
        return true;
    };
    if (!set_timeout_env("BINORYX_FUNCTION_TIMEOUT", "--function-timeout",
                         function_timeout) ||
        !set_timeout_env("BINORYX_TIMEOUT", "--timeout", overall_timeout)) {
        binoryx_destroy(ctx);
        return 2;
    }

    // First Ctrl-C / SIGTERM asks the engine to stop starting new
    // functions and assemble what completed (the streamed output file
    // already holds it); a second signal kills immediately.
    binoryx::clear_stop_request();
    std::signal(SIGINT, [](int sig) {
        binoryx::request_stop();
        std::signal(sig, SIG_DFL);
    });
    std::signal(SIGTERM, [](int sig) {
        binoryx::request_stop();
        std::signal(sig, SIG_DFL);
    });

    // Default: progress on a terminal only.  Redirected stderr (scripts,
    // CI, `2>log`) gets nothing unless --progress forces it, and stdout /
    // the output file never carry progress either way.
    ProgressRenderer progress;
    progress.tty = isatty(STDERR_FILENO) != 0;
    progress.enabled = progress_mode == ProgressMode::On ||
                       (progress_mode == ProgressMode::Auto && progress.tty);
    if (progress.enabled) {
        binoryx_set_progress(
            ctx,
            [](int done, int total, void* user) {
                static_cast<ProgressRenderer*>(user)->on_progress(done, total);
            },
            &progress);
        progress.start();
    }

    binoryx_result* res = binoryx_decompile(ctx, input.c_str(), output.empty() ? nullptr : output.c_str());
    if (!res) {
        progress.finish(true);
        std::fprintf(stderr, "error: decompilation failed to start\n");
        binoryx_destroy(ctx);
        return 1;
    }

    if (!res->ok) {
        progress.finish(true);
        std::fprintf(stderr, "error: %s: %s\n", res->error_code ? res->error_code : "",
                     res->error_message ? res->error_message : "");
        binoryx_result_free(res);
        binoryx_destroy(ctx);
        return 1;
    }
    progress.finish(false);

    if (json) {
        std::printf("%s\n", binoryx_result_json(res));
    } else if (info) {
        std::printf("input:      %s\n", input.c_str());
        std::printf("format:     %s\n", res->format);
        std::printf("arch:       %s\n", res->arch);
        std::printf("functions:  %zu (%zu fully reconstructed)\n", res->functions_total,
                    res->functions_complete);
        std::printf("instrs:     %zu\n", res->instructions_total);
        std::printf("coverage:   %.1f%%\n", res->coverage * 100.0);
        std::printf("warnings:   %d\n", res->warnings);
        std::printf("time:       %.1f ms\n", res->elapsed_ms);
        std::printf("source:     %zu bytes\n", res->c_source ? std::strlen(res->c_source) : 0);
    } else if (output.empty()) {
        std::printf("%s", res->c_source ? res->c_source : "");
    } else {
        std::printf("wrote %s (%zu functions, %.1f ms)\n", output.c_str(), res->functions_total,
                    res->elapsed_ms);
    }

    binoryx_result_free(res);
    binoryx_destroy(ctx);
    return 0;
}
