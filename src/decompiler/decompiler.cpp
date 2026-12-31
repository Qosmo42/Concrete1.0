// BINORYX — pipeline orchestration: load, discover, lift, analyse, emit.
// SPDX-License-Identifier: MIT

#include "binoryx/decompiler/decompiler.hpp"
#include "binoryx/core/core.hpp"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdio>
#include <exception>
#include <cstdlib>
#include <fstream>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <set>
#include <sstream>
#include <thread>
#include <unordered_map>
#include <utility>
#include <vector>

#if defined(__linux__)
#include <pthread.h>
#include <sched.h>
#endif

#include "binoryx/analysis/ssa.hpp"
#include "binoryx/analysis/string_evidence.hpp"
#include "binoryx/binary/loader.hpp"
#include "binoryx/cfg/structurize.hpp"
#include "binoryx/codegen/c_codegen.hpp"
#include "binoryx/codegen/intrinsic_helpers.hpp"
#include "binoryx/decompiler/discovery.hpp"
#include "binoryx/lifter/lifter.hpp"
#include "binoryx/types/type_recovery.hpp"

namespace binoryx {

namespace {
std::atomic<bool> g_stop_requested{false};
}  // namespace

void request_stop() { g_stop_requested.store(true); }
void clear_stop_request() { g_stop_requested.store(false); }
bool stop_requested() { return g_stop_requested.load(); }

namespace {

// An AES key candidate: where it is, how long it is, and what it holds.
struct AesKeyHit {
    uint64_t addr = 0;
    size_t klen = 0;
    std::vector<uint8_t> bytes;
    bool verified = false;      // opens nearby ciphertext to structured text
    std::string plaintext;      // longest recovered text when verified
    std::vector<std::string> plaintexts;  // every payload the key opens
};

struct Candidate {
    std::string name;
    uint64_t address = 0;
    uint64_t size = 0;
    uint64_t limit = 0;
    bool from_symbol = false;
};

// Relocation lookups by slot offset, built once per decompile. The
// per-function passes used to linear-scan every relocation (and, on a
// hit, every symbol) for each load/call value: O(values x relocations)
// per function, which on a symbol-rich binary is the kind of quadratic
// that looks like a hang. First relocation per offset wins, matching
// the old scan order.
struct RelocIndex {
    std::unordered_map<uint64_t, uint64_t> got_value;   // slot -> symbol value
    std::unordered_map<uint64_t, std::string> slot_name;  // slot -> symbol name
};

std::shared_ptr<const RelocIndex> build_reloc_index(const Binary& bin) {
    auto idx = std::make_shared<RelocIndex>();
    if (bin.relocations.empty()) return idx;
    std::unordered_map<std::string, uint64_t> defined;
    for (const auto& s : bin.symbols)
        if (s.defined) defined.emplace(s.name, s.value);
    for (const auto& r : bin.relocations) {
        if (!r.has_symbol || r.symbol.empty()) continue;
        idx->slot_name.emplace(r.offset, r.symbol);
        auto it = defined.find(r.symbol);
        if (it != defined.end()) idx->got_value.emplace(r.offset, it->second);
    }
    return idx;
}

// Streaming partial output. The output file is opened before analysis
// and completed function bodies are appended (and flushed) as they
// finish, so a timeout, kill, or crash later in the run still leaves
// every completed function on disk instead of no file at all. The
// canonical assembled source replaces the streamed file at the end of
// a run that reaches assembly.
struct StreamWriter {
    std::ofstream f;
    std::mutex mu;
    bool enabled = false;
    int since_flush = 0;
    std::chrono::steady_clock::time_point last_flush{};

    bool open_truncate(const std::string& path, const std::string& header) {
        std::lock_guard<std::mutex> lock(mu);
        if (f.is_open()) f.close();
        f.clear();
        f.open(path, std::ios::binary | std::ios::trunc);
        enabled = f.good();
        if (enabled) {
            f << header;
            f.flush();
            since_flush = 0;
            last_flush = std::chrono::steady_clock::now();
        }
        return enabled;
    }
    void append(const std::string& text) {
        if (!enabled || text.empty()) return;
        std::lock_guard<std::mutex> lock(mu);
        if (!f.good()) return;
        f << text << "\n";
        // Flush every completed function, not every 32: if the run is
        // killed while the next function hangs, up to 31 finished bodies
        // would otherwise sit in the stream buffer and be lost with it,
        // which is exactly the partial output this file exists to keep.
        // One flush per function is noise next to decompiling it.
        f.flush();
        since_flush = 0;
        last_flush = std::chrono::steady_clock::now();
    }
    void flush() {
        std::lock_guard<std::mutex> lock(mu);
        if (f.is_open()) f.flush();
        since_flush = 0;
        last_flush = std::chrono::steady_clock::now();
    }
    void close() {
        std::lock_guard<std::mutex> lock(mu);
        if (f.is_open()) {
            f.flush();
            f.close();
        }
        enabled = false;
    }
};

// Timeout policy resolution: explicit option beats environment beats
// default. The CLI passes its flags through the environment because the
// C API option table lives outside this file; the variables are also
// usable directly.
double resolve_function_timeout(const DecompileOptions& opt) {
    if (opt.function_timeout_s != 0) return opt.function_timeout_s;
    if (const char* e = binoryx_env::get("BINORYX_FUNCTION_TIMEOUT"))
        return std::strtod(e, nullptr);
    return 20.0;
}
double resolve_overall_timeout(const DecompileOptions& opt) {
    if (opt.overall_timeout_s != 0) return opt.overall_timeout_s;
    if (const char* e = binoryx_env::get("BINORYX_TIMEOUT"))
        return std::strtod(e, nullptr);
    return 0.0;
}

std::string sanitise_identifier(const std::string& in) {
    std::string out;
    for (char c : in) {
        if (std::isalnum(static_cast<unsigned char>(c)) || c == '_') out.push_back(c);
        else out.push_back('_');
    }
    if (out.empty()) out = "fn";
    if (std::isdigit(static_cast<unsigned char>(out[0]))) out = "_" + out;
    return out;
}

bool is_known_libc(const std::string& n) {
    static const std::set<std::string> k = {
        "printf", "puts", "putchar", "fprintf", "sprintf", "snprintf", "fputs", "fwrite",
        "malloc", "calloc", "realloc", "free", "exit", "abort", "atoi", "atol", "strtol",
        "strlen", "strcmp", "strncmp", "strcpy", "strncpy", "memcpy", "memset", "memmove",
        "memcmp", "strchr", "strrchr", "sqrt", "pow", "abs", "labs", "qsort", "rand", "srand",
        "fflush", "scanf", "sscanf", "getchar", "strdup", "toupper", "tolower", "isdigit",
    };
    return k.count(n) > 0;
}

void emit_headers_for(const std::string& n, std::set<std::string>& headers) {
    static const std::set<std::string> stdio = {"printf", "puts", "putchar", "fprintf", "sprintf",
                                                "snprintf", "fputs", "fwrite", "fflush", "scanf",
                                                "sscanf", "getchar"};
    static const std::set<std::string> stdlib = {"malloc", "calloc", "realloc", "free", "exit",
                                                 "abort", "atoi", "atol", "strtol", "qsort", "rand",
                                                 "srand", "abs", "labs"};
    static const std::set<std::string> string = {"strlen", "strcmp", "strncmp", "strcpy",
                                                 "strncpy", "memcpy", "memset", "memmove",
                                                 "memcmp", "strchr", "strrchr", "strdup"};
    static const std::set<std::string> ctype = {"toupper", "tolower", "isdigit"};
    if (stdio.count(n)) headers.insert("stdio.h");
    if (stdlib.count(n)) headers.insert("stdlib.h");
    if (string.count(n)) headers.insert("string.h");
    if (ctype.count(n)) headers.insert("ctype.h");
}

// Map PLT stub addresses to the imported symbol each stub jumps to. Without
// this, every call into the C runtime (PyLong_FromLong, memcpy, ...) would be
// reported as a call to an anonymous address.
std::map<uint64_t, std::string> build_plt_map(const Binary& bin) {
    std::map<uint64_t, std::string> out;
    const Section* plt = bin.section_by_name(".plt");
    const Section* plt_sec = bin.section_by_name(".plt.sec");
    if (!plt && !plt_sec) return out;

    // JUMP_SLOT relocations are emitted in the same order as the PLT stubs.
    const uint32_t jump_slot = bin.arch == Arch::AArch64 ? 1026u
                               : bin.arch == Arch::ARM32 ? 22u   // R_ARM_JUMP_SLOT
                                                         : 7u;   // R_X86_64_JUMP_SLOT
    std::vector<const Relocation*> slots;
    for (const auto& r : bin.relocations)
        if (r.type == jump_slot && r.has_symbol && !r.symbol.empty()) slots.push_back(&r);
    std::sort(slots.begin(), slots.end(),
              [](const Relocation* a, const Relocation* b) { return a->offset < b->offset; });
    if (slots.empty()) return out;

    const Section* base = plt_sec ? plt_sec : plt;
    uint64_t stride = 16;
    // .plt carries a header stub; .plt.sec does not. The header is 16 bytes
    // on x86-64 but 32 bytes (PLT0) on AArch64, whose stubs stay 16 bytes;
    // assuming 16 there shifts every mapping by one stub. Trust the layout
    // only when it exactly accounts for the section size.
    uint64_t header = plt_sec ? 0 : stride;
    if (bin.arch == Arch::AArch64 && !plt_sec &&
        base->size == 32 + 16 * slots.size())
        header = 32;
    uint64_t first = base->addr + header;
    if (bin.arch == Arch::ARM32 && !plt_sec) {
        // ARM PLT layout depends on the linker: lld emits a 32-byte header
        // and 16-byte stubs, GNU ld a 20-byte header and 12-byte stubs.
        // Pick the layout that exactly accounts for the section size.
        const uint64_t n = slots.size();
        if (base->size == 32 + 16 * n) {
            first = base->addr + 32;
            stride = 16;
        } else if (base->size == 20 + 12 * n) {
            first = base->addr + 20;
            stride = 12;
        }
    }
    for (size_t i = 0; i < slots.size(); ++i) {
        const uint64_t addr = first + i * stride;
        if (base->size && (addr < base->addr || addr >= base->addr + base->size)) break;
        out[addr] = slots[i]->symbol;
    }
    return out;
}

std::vector<Candidate> discover_functions(const Binary& bin, const DecompileOptions& opt,
                                         DecompileStats& stats, DiagnosticSink& diag) {
    std::vector<Candidate> out;
    std::map<uint64_t, size_t> by_addr;

    auto executable = [&](uint64_t addr) {
        const Section* s = bin.section_containing(addr);
        return s && s->executable;
    };

    // Pass 1: function symbols with a known size.
    std::vector<const Symbol*> funcs;
    for (const auto& s : bin.symbols) {
        if (!s.defined || s.kind != SymbolKind::Function) continue;
        if (s.value == 0 || !executable(s.value)) continue;
        funcs.push_back(&s);
    }
    std::sort(funcs.begin(), funcs.end(),
              [](const Symbol* a, const Symbol* b) { return a->value < b->value; });

    for (size_t i = 0; i < funcs.size(); ++i) {
        const Symbol& s = *funcs[i];
        if (by_addr.count(s.value)) continue;
        uint64_t size = s.size;
        uint64_t limit = s.value + size;
        if (size == 0) {
            // Extend to the next symbol or the end of the containing section.
            uint64_t next = 0;
            for (size_t k = i + 1; k < funcs.size(); ++k)
                if (funcs[k]->value > s.value) {
                    next = funcs[k]->value;
                    break;
                }
            const Section* sec = bin.section_containing(s.value);
            uint64_t sec_end = sec ? sec->addr + sec->size : s.value + 4096;
            limit = next ? std::min(next, sec_end) : sec_end;
            size = limit - s.value;
        }
        Candidate c;
        c.name = s.name;
        c.address = s.value;
        c.size = size;
        c.limit = limit;
        c.from_symbol = true;
        by_addr[s.value] = out.size();
        out.push_back(c);
    }

    // Pass 2: the code itself, which is all a stripped binary leaves us.
    //
    // This runs when the static symbol table has no function entries and is
    // off otherwise, because a symtab-bearing binary already gives exact
    // boundaries and the scan would only add guesses. Dynamic symbols do NOT
    // suppress it: a stripped shared library keeps its .dynsym exports (often
    // a single PyInit_*) while every internal function loses its name, so
    // treating "any symbol" as "symbols known" decompiled 3 of 248 functions
    // on a stripped Cython module. Like rizin's `aaa` and Ghidra, analysis
    // runs regardless of exports; symbols are seeds, not a substitute.
    // BINORYX_SCAN_CODE forces it on for a symtab-bearing input, which is useful
    // when comparing the two paths.
    bool have_static_symbols = false;
    for (const Symbol* s : funcs)
        if (s->source == SymbolSource::Static) have_static_symbols = true;
    const bool forced = binoryx_env::get("BINORYX_SCAN_CODE") != nullptr || opt.force_discovery;
    // The symbol-free scan decodes x86-64/AArch64 only, and only for ELF:
    // PE32+ carries .pdata boundaries and ARM32 ELF carries symbols, so
    // neither needs it; running it there would decode with the wrong
    // instruction set or duplicate the .pdata set.
    const bool scan_supported = bin.arch == Arch::X86_64 || bin.arch == Arch::AArch64;
    const bool scan_wanted = forced || (bin.format == BinFormat::ELF && !have_static_symbols);
    if (scan_supported && scan_wanted && opt.discovery_enabled) {
        DiscoveryOptions dopt;
        dopt.max_functions = opt.max_functions;
        dopt.deadline_seconds = opt.discovery_timeout_s;
        const DiscoveryResult found = discover_functions_without_symbols(bin, dopt, diag);
        stats.functions_discovered = found.functions.size();
        stats.discovery_ms = found.stats.elapsed_ms;
        stats.discovery_deadline_hit = found.stats.deadline_hit;
        stats.discovery_capped = found.stats.capped;

        // A discovered function never overrides a symbol-derived one, and its
        // limit stops at the next known start so the two sets cannot overlap.
        std::vector<uint64_t> known;
        known.reserve(out.size() + found.functions.size());
        for (const auto& c : out) known.push_back(c.address);
        for (const auto& f : found.functions) known.push_back(f.address);
        std::sort(known.begin(), known.end());

        for (const auto& f : found.functions) {
            if (by_addr.count(f.address)) continue;
            if (!executable(f.address)) continue;
            uint64_t limit = f.end;
            auto next = std::upper_bound(known.begin(), known.end(), f.address);
            if (next != known.end()) limit = std::min(limit, *next);
            if (limit <= f.address) continue;
            Candidate c;
            char nm[32];
            snprintf(nm, sizeof(nm), "sub_%llx", (unsigned long long)f.address);
            c.name = nm;
            c.address = f.address;
            c.size = limit - f.address;
            c.limit = limit;
            c.from_symbol = false;
            by_addr[f.address] = out.size();
            out.push_back(c);
        }
    }

    // Pass 3: the entry point, if nothing else was found.
    if (out.empty() && bin.entry && executable(bin.entry)) {
        Candidate c;
        c.name = "entry";
        c.address = bin.entry;
        const Section* sec = bin.section_containing(bin.entry);
        c.limit = sec ? sec->addr + sec->size : bin.entry + 4096;
        c.size = c.limit - c.address;
        out.push_back(c);
        diag.warn("discovery.symbols_missing",
                  "no function symbols found; decompiling from the entry point only");
    }
    return out;
}

struct FunctionOutcome {
    FunctionReport report;
    std::string text;
    std::vector<std::string> globals;
    std::map<std::string, int> externals;
    std::set<uint64_t> referenced;
    std::set<uint64_t> written;   // addresses the reconstructed code stores to
    std::map<uint64_t, int> constants;   // immediate value -> number of uses
    std::vector<Diagnostic> diagnostics;
    // First parameter is an incoming stack object accessed by address
    // (struct by value): callers must pass a pointer to their outgoing copy.
    bool first_param_stack_object = false;
};

// Emit an explicit stub for a function that was not reconstructed
// (work budget, per-function timeout, overall deadline). Never ship a
// hang, and never skip silently either: the stub body, the report note
// and a diagnostic all name the limit that was hit, and the function
// counts as incomplete.
FunctionOutcome stub_outcome(const Candidate& cand, const std::string& name,
                             int params, const std::string& kind,
                             const std::string& reason, bool timed_out) {
    FunctionOutcome res;
    std::string signature = "uint64_t " + name + "(";
    if (params <= 0) {
        signature += "void";
    } else {
        for (int i = 0; i < params; ++i) {
            if (i) signature += ", ";
            signature += "uint64_t arg" + std::to_string(i + 1);
        }
    }
    signature += ")";
    res.text = "/* BINORYX " + kind + ": " + reason +
               ". Body not reconstructed. */\n" + signature +
               "\n{\n    return 0;\n}\n";
    res.report.name = name;
    res.report.address = cand.address;
    res.report.size = cand.size;
    res.report.complete = false;
    res.report.note = kind + ": " + reason;
    res.report.signature = signature;
    res.report.params = params > 0 ? params : 0;
    res.report.budget_exceeded = true;
    res.report.timed_out = timed_out;
    DiagnosticSink diag;
    diag.warn(timed_out ? "budget.function_timeout" : "budget.function_exceeded",
              name + ": " + reason + "; body not reconstructed", cand.address);
    res.diagnostics = diag.items();
    return res;
}

FunctionOutcome budget_stub(const Candidate& cand, const std::string& name,
                            const RawFunction& raw, int params,
                            const std::string& reason, DiagnosticSink& diag) {
    FunctionOutcome res = stub_outcome(cand, name, params, "work budget exceeded",
                                       reason, false);
    res.report.instructions = raw.insn_count;
    res.report.blocks = int(raw.blocks.size());
    // Keep the caller's diagnostics (lift warnings) ahead of the stub's.
    auto items = diag.items();
    items.insert(items.end(), res.diagnostics.begin(), res.diagnostics.end());
    res.diagnostics = std::move(items);
    return res;
}

size_t max_function_values_of(const DecompileOptions& opt) {
    if (const char* e =
            binoryx_env::get("BINORYX_MAX_FUNCTION_VALUES")) {
        const long v = std::strtol(e, nullptr, 10);
        if (v >= 0) return size_t(v);
    }
    return opt.max_function_values;
}

// A lifter temp is a single-assignment snapshot taken at one program point
// (a flags operand, a register read parked for later). SSA value numbering
// folds that snapshot onto the value the register already held, so the
// temp's Def can bind a value that earlier statements in the same loop body
// already read -- `tmp69 = (uint32_t)r_esi` at the foot of an unrolled loop
// whose head addresses through `(uint32_t)r_esi + tmp69`-shaped expressions
// built from the very same node. The temp is not the definition serving
// those earlier reads, but a later stage that materialises a value into
// "its" variable cannot tell: it renders every use as the temp, which is
// still uninitialised on the first iteration (PE32 clamp_sum/fact/sum_bytes
// executed garbage). A snapshot temp nobody reads by name is dead, so drop
// its Def outright; one that is read gets its own copy of the value node --
// same operands, distinct identity -- so materialising the snapshot can
// never capture the earlier uses. Only pure values are touched (dropping
// or cloning a load/call would lose or duplicate its effect), phi inputs
// are left alone (they are loop-carried updates whose Def is the writeback
// the phi refers to), and values that render as themselves
// (const/var/phi/address-of) need no split.
void split_late_temp_snapshots(SsaFunction& fn) {
    const size_t n = fn.values.size();
    if (n == 0) return;
    // Program order linearised the way codegen linearises it: blocks by
    // entry address, statements in order, the condition last.
    std::vector<size_t> order(fn.blocks.size());
    for (size_t i = 0; i < order.size(); ++i) order[i] = i;
    std::stable_sort(order.begin(), order.end(), [&](size_t a, size_t b) {
        return fn.blocks[a].start < fn.blocks[b].start;
    });
    std::vector<int> first_use(n, -1);
    std::set<ValueId> phi_inputs;
    int pos = 0;
    auto note_read = [&](ValueId id) {
        std::vector<ValueId> work{id};
        while (!work.empty()) {
            const ValueId cur = work.back();
            work.pop_back();
            if (cur == kNoValue || size_t(cur) >= n) continue;
            if (first_use[size_t(cur)] >= 0) continue;
            first_use[size_t(cur)] = pos;
            for (ValueId a : fn.values[size_t(cur)].args) work.push_back(a);
        }
    };
    for (size_t bi : order) {
        const SsaBlock& blk = fn.blocks[bi];
        for (const auto& s : blk.stmts) {
            ++pos;
            switch (s.kind) {
                case SsaStmt::Kind::Def: note_read(s.value); break;
                case SsaStmt::Kind::Phi:
                    for (ValueId in : s.incoming) {
                        if (in != kNoValue) phi_inputs.insert(in);
                        note_read(in);
                    }
                    break;
                case SsaStmt::Kind::Store:
                    note_read(s.addr);
                    note_read(s.value);
                    break;
                case SsaStmt::Kind::Ret:
                    if (s.ret.has_value()) note_read(*s.ret);
                    break;
                default: break;
            }
        }
        if (blk.cond != kNoValue) {
            ++pos;
            note_read(blk.cond);
        }
    }
    // Purity of each value's subtree, memoised; a cycle cannot occur in the
    // value graph except through a phi, which is pure for this purpose.
    std::vector<char> pure(n, 2);  // 2 = unknown, 1 = pure, 0 = effecting
    std::function<bool(ValueId)> is_pure = [&](ValueId id) -> bool {
        if (id == kNoValue || size_t(id) >= n) return true;
        char& memo = pure[size_t(id)];
        if (memo != 2) return memo == 1;
        memo = 1;  // break phi cycles optimistically
        const Value& v = fn.values[size_t(id)];
        bool ok = v.op != Op::Load && v.op != Op::Call && v.op != Op::Intrinsic;
        if (ok)
            for (ValueId a : v.args)
                if (!is_pure(a)) { ok = false; break; }
        memo = ok ? 1 : 0;
        return ok;
    };
    // Variables read by name somewhere (a live-in/phi/register reference or
    // a parameter): their Defs are not dead even when they bind late.
    std::set<uint32_t> named_reads(fn.params.begin(), fn.params.end());
    for (const auto& v : fn.values)
        if (v.op == Op::Var || v.op == Op::Phi || v.op == Op::Reg)
            named_reads.insert(uint32_t(v.extra));
    pos = 0;
    for (size_t bi : order) {
        SsaBlock& blk = fn.blocks[bi];
        for (auto& s : blk.stmts) {
            ++pos;
            if (s.kind != SsaStmt::Kind::Def) continue;
            if (s.var >= fn.vars.size() || s.value == kNoValue ||
                size_t(s.value) >= n)
                continue;
            const Var& var = fn.vars[s.var];
            if (var.storage != Var::Storage::Temp || var.snapshot) continue;
            const Value& v = fn.values[size_t(s.value)];
            if (v.op == Op::Const || v.op == Op::Var || v.op == Op::Phi ||
                v.op == Op::AddrOf || v.op == Op::Reg)
                continue;
            if (phi_inputs.count(s.value)) continue;
            if (first_use[size_t(s.value)] < 0 ||
                first_use[size_t(s.value)] >= pos)
                continue;  // this Def is the earliest read: it is the definition
            if (!is_pure(s.value)) continue;
            if (named_reads.count(s.var))
                s.value = fn.add_value(v);
            else
                s.kind = SsaStmt::Kind::Nop;
        }
        if (blk.cond != kNoValue) ++pos;
    }
}

FunctionOutcome process_function(const Binary& bin, const Candidate& cand,
                                 const std::map<uint64_t, std::string>& name_by_addr,
                                 const std::set<std::string>& local_names,
                                 const std::map<std::string, int>* arities,
                                 const std::map<uint64_t, RecoveredString>* recovered,
                                 const DecompileOptions& opt,
                                 const std::set<std::string>* stack_object_callees = nullptr,
                                 const RelocIndex* reloc = nullptr) {
    FunctionOutcome res;
    DiagnosticSink diag;
    RawFunction raw;
    std::string name = cand.name.empty() ? ("sub_" + std::to_string(cand.address)) : cand.name;
    name = sanitise_identifier(name);

    bool lifted = false;
    if (bin.arch == Arch::X86_64)
        lifted = lift_x86_64(bin, cand.address, cand.limit, name, raw, diag);
    else if (bin.arch == Arch::AArch64)
        lifted = lift_aarch64(bin, cand.address, cand.limit, name, raw, diag);
    else if (bin.arch == Arch::ARM32)
        lifted = lift_arm32(bin, cand.address, cand.limit, name, raw, diag);
    else if (bin.arch == Arch::X86_32)
        lifted = lift_x86_32(bin, cand.address, cand.limit, name, raw, diag);

    if (!lifted) {
        res.report.name = name;
        res.report.address = cand.address;
        res.report.size = cand.size;
        res.report.complete = false;
        res.report.note = "function body could not be lifted";
        res.diagnostics = diag.items();
        return res;
    }

    // Deterministic work budget, checked before the passes whose cost is
    // superlinear in function size (phi placement, structurize, codegen
    // materialisation). Complexity rather than wall clock: a time limit
    // would make the output depend on machine load and worker count,
    // breaking byte-identical -j1/-j4 output.
    const size_t max_values = max_function_values_of(opt);
    {
        size_t raw_stmts = 0;
        for (const auto& b : raw.blocks) raw_stmts += b.stmts.size();
        if (opt.max_function_blocks && raw.blocks.size() > opt.max_function_blocks)
            return budget_stub(cand, name, raw, 0,
                               "blocks=" + std::to_string(raw.blocks.size()) +
                                   " exceeds limit " +
                                   std::to_string(opt.max_function_blocks),
                               diag);
        if (max_values && raw_stmts > max_values * 4)
            return budget_stub(cand, name, raw, 0,
                               "raw_statements=" + std::to_string(raw_stmts) +
                                   " exceeds limit " + std::to_string(max_values * 4),
                               diag);
    }

    auto ssa = build_ssa(raw, diag);
    {
        const ExpressionStats es = expression_stats(*ssa);
        std::string reason;
        if (max_values && es.values > max_values)
            reason = "values=" + std::to_string(es.values) + " exceeds limit " +
                     std::to_string(max_values);
        else if (opt.max_function_depth && es.max_depth > opt.max_function_depth)
            reason = "expression_depth=" + std::to_string(es.max_depth) +
                     " exceeds limit " + std::to_string(opt.max_function_depth);
        else if (opt.max_function_expanded_nodes &&
                 es.max_expanded_nodes > opt.max_function_expanded_nodes)
            reason = "expanded_expression_nodes=" +
                     std::to_string(es.max_expanded_nodes) + " exceeds limit " +
                     std::to_string(opt.max_function_expanded_nodes);
        if (!reason.empty()) {
            FunctionOutcome stub = budget_stub(cand, name, raw, int(ssa->params.size()),
                                               reason, diag);
            stub.report.materialised_expressions = ssa->materialised_expressions;
            return stub;
        }
    }

    // A load through a GOT slot yields the address of the symbol. AArch64 reaches
    // globals as `adrp + add` (a constant) followed by `ldr`, so by the time the
    // address is known it is a Const in the IR. Rewriting the load here keeps the
    // output independent of where the loader happened to place the slot.
    if (reloc && !reloc->got_value.empty()) {
        for (auto& v : ssa->values) {
            if (v.op != Op::Load || v.args.empty()) continue;
            ValueId a = v.args[0];
            if (a == kNoValue || a >= ssa->values.size()) continue;
            const Value& av = ssa->values[a];
            if (av.op != Op::Const) continue;
            auto it = reloc->got_value.find(av.imm);
            if (it == reloc->got_value.end()) continue;
            v.op = Op::Const;
            v.imm = it->second;
            v.args.clear();
        }
    }
    // The builder simplified at construction; this catches nodes that only
    // became foldable after the GOT rewrite above turned a load into a
    // constant. In place, width-aware, side-effect-preserving.
    const int simplified_expressions = simplify_function(*ssa);
    recover_types(*ssa, bin, diag);

    // One C name per variable. A parameter snapshot and the mutable cell it
    // arrived in are distinct SSA variables; debug naming can give the
    // snapshot the producer's name (`v`) while readable naming independently
    // gives a stack slot the same neutral name, which would redeclare it.
    // Parameters (and debug names) keep theirs; later duplicates are
    // suffixed until unique.
    {
        std::set<std::string> used;
        std::set<uint32_t> claimed_ids;
        auto claim = [&](Var& v) {
            // Each variable claims once, in priority order (params, then
            // debug names, then the rest). Without the id check the
            // later loops re-claimed an already-claimed variable, found
            // its own name taken, and suffixed every debug name (`peak`
            // became `peak_1`).
            if (v.name.empty() || !claimed_ids.insert(v.id).second) return;
            if (used.insert(v.name).second) return;
            for (int n = 1;; ++n) {
                std::string cand = v.name + "_" + std::to_string(n);
                if (used.insert(cand).second) {
                    v.name = cand;
                    return;
                }
            }
        };
        for (uint32_t id : ssa->params)
            if (id < ssa->vars.size()) claim(ssa->vars[id]);
        for (auto& v : ssa->vars)
            if (v.name_from_debug) claim(v);
        for (auto& v : ssa->vars) claim(v);
    }

    // Resolve callee names now that all candidates are known.
    // First store to each stack slot, indexed once: the AddrOf case below
    // used to rescan every block/statement for every indirect call, which
    // is O(calls x statements) on exactly the huge Cython init functions
    // that already dominate the runtime.
    std::unordered_map<uint64_t, ValueId> first_store_to_slot;
    for (const auto& b : ssa->blocks)
        for (const auto& st : b.stmts) {
            if (st.kind != SsaStmt::Kind::Store || st.addr == kNoValue ||
                st.addr >= ssa->values.size())
                continue;
            const Value& sav = ssa->values[st.addr];
            if (sav.op == Op::AddrOf)
                first_store_to_slot.emplace(sav.extra, st.value);
        }
    for (auto& v : ssa->values) {
        if (v.op != Op::Call) continue;
        if (v.target == kNoValue) {
            auto it = name_by_addr.find(v.extra);
            if (it != name_by_addr.end()) v.name = it->second;
            continue;
        }
        // A call through an import/GOT slot: the target is a load from a
        // constant slot address that a relocation names (PE IAT slot, ELF
        // GOT slot), the slot address itself as a constant, or a phi whose
        // incoming values all resolve to the same slot. Name the call after
        // that symbol instead of emitting an indirect call through an
        // absolute address.
        std::function<std::string(ValueId, int)> slot_symbol =
            [&](ValueId id, int depth) -> std::string {
            if (id == kNoValue || id >= ssa->values.size() || depth > 4) return {};
            const Value& tv = ssa->values[id];
            uint64_t slot = 0;
            if (tv.op == Op::Const) {
                slot = tv.imm;
            } else if (tv.op == Op::Load && !tv.args.empty()) {
                const ValueId a = tv.args[0];
                if (a == kNoValue || a >= ssa->values.size()) return {};
                const Value& av = ssa->values[a];
                if (av.op == Op::AddrOf) {
                    // The slot value was spilled to a stack slot and loaded
                    // back for the indirect call; follow the store.
                    auto sit = first_store_to_slot.find(av.extra);
                    if (sit != first_store_to_slot.end())
                        return slot_symbol(sit->second, depth + 1);
                    return {};
                }
                if (av.op != Op::Const) return {};
                slot = av.imm;
            } else if ((tv.op == Op::Cast || tv.op == Op::Copy) &&
                       !tv.args.empty()) {
                return slot_symbol(tv.args[0], depth + 1);
            } else if (tv.op == Op::Phi && !tv.args.empty()) {
                std::string agreed;
                for (ValueId in : tv.args) {
                    std::string s = slot_symbol(in, depth + 1);
                    if (s.empty()) return {};
                    if (agreed.empty()) agreed = s;
                    else if (agreed != s) return {};
                }
                return agreed;
            } else {
                return {};
            }
            if (reloc) {
                auto it = reloc->slot_name.find(slot);
                if (it != reloc->slot_name.end()) return it->second;
            }
            return {};
        };
        const std::string sym = slot_symbol(v.target, 0);
        if (!sym.empty()) {
            v.name = sanitise_identifier(sym);
            v.target = kNoValue;
        }
    }

    // A callee whose first parameter is a stack object (struct by value)
    // reads it through the parameter pointer in the reconstructed ABI, so
    // the call must pass the address of the outgoing copy the caller just
    // stored at the bottom of its frame — not whatever the first argument
    // register happened to hold (usually the source object, which would
    // read the wrong struct on the second call).
    if (stack_object_callees && !stack_object_callees->empty()) {
        for (auto& b : ssa->blocks) {
            for (size_t si = 0; si < b.stmts.size(); ++si) {
                const auto& st = b.stmts[si];
                if (st.kind != SsaStmt::Kind::Def || st.value >= ssa->values.size())
                    continue;
                Value& call = ssa->values[st.value];
                if (call.op != Op::Call || call.args.empty() ||
                    !stack_object_callees->count(call.name))
                    continue;
                int64_t best_delta = -1;
                ValueId best_addr = kNoValue;
                int stores = 0;
                int64_t cover_end = 0;
                for (size_t k = si; k-- > 0;) {
                    const auto& ps = b.stmts[k];
                    if (ps.kind == SsaStmt::Kind::Def && ps.value < ssa->values.size() &&
                        ssa->values[ps.value].op == Op::Call)
                        break;  // outgoing area is rebuilt after each call
                    if (ps.kind != SsaStmt::Kind::Store || ps.addr >= ssa->values.size())
                        continue;
                    const Value& av = ssa->values[ps.addr];
                    int64_t delta = -1;
                    if (av.op == Op::AddrOf) {
                        delta = 0;
                    } else if (av.op == Op::Add && av.args.size() == 2) {
                        for (int side = 0; side < 2; ++side) {
                            const Value& x = ssa->values[av.args[size_t(side)]];
                            const Value& y = ssa->values[av.args[size_t(1 - side)]];
                            if (x.op == Op::AddrOf && y.op == Op::Const)
                                delta = int64_t(y.imm);
                        }
                    }
                    if (delta < 0 || delta >= 128) continue;
                    ++stores;
                    cover_end = std::max(cover_end, delta + ps.width);
                    if (best_delta < 0 || delta < best_delta) {
                        best_delta = delta;
                        best_addr = ps.addr;
                    }
                }
                if (stores >= 2 && best_addr != kNoValue &&
                    cover_end - best_delta >= 16)
                    call.args[0] = best_addr;
            }
        }
    }

    split_late_temp_snapshots(*ssa);

    if (binoryx_env::get("BINORYX_DEBUG_IR")) {
        fprintf(stderr, "=== IR %s ===\n", name.c_str());
        for (const auto& v : ssa->values) {
            fprintf(stderr, "  v%zu op=%d w=%u imm=%llx extra=%llu args=[", &v - &ssa->values[0],
                    int(v.op), unsigned(v.width), (unsigned long long)v.imm,
                    (unsigned long long)v.extra);
            for (ValueId a : v.args) fprintf(stderr, "%u ", a);
            fprintf(stderr, "]\n");
        }
        for (const auto& b : ssa->blocks) {
            fprintf(stderr, " b%u:\n", b.id);
            for (const auto& st : b.stmts) {
                fprintf(stderr, "   kind=%d var=%s value=%d addr=%d ret=%d\n", int(st.kind),
                        st.var < ssa->vars.size() ? ssa->vars[st.var].name.c_str() : "?", int(st.value),
                        int(st.addr), st.ret ? int(*st.ret) : -1);
            }
            if (b.cond != kNoValue) fprintf(stderr, "   cond=v%d\n", int(b.cond));
        }
    }
    auto structured = structure(*ssa, diag);
    CodegenOptions copt;
    copt.local_names = local_names;
    if (arities) copt.callee_arity = *arities;
    copt.recovered = recovered;
    copt.function_name = name;
    copt.annotate = opt.annotate;
    copt.emit_static = false;
    auto ft = generate_c(*ssa, structured, copt);

    res.text = ft.body;
    res.globals = ft.globals;
    res.externals = ft.externals;
    for (const auto& v : ssa->values)
        if (v.op == Op::Const && v.imm > 0x100) res.referenced.insert(v.imm);
    // A store into a recovered object means it cannot be emitted `const`: a
    // reconstructed decrypt loop writes into the buffer it just read.
    for (const auto& b : ssa->blocks) {
        for (const auto& st : b.stmts) {
            if (st.kind != SsaStmt::Kind::Store) continue;
            if (st.addr == kNoValue || st.addr >= ssa->values.size()) continue;
            const Value& av = ssa->values[st.addr];
            if (av.op == Op::Const) res.written.insert(av.imm);
            else if (av.op == Op::Add && av.args.size() == 2) {
                for (ValueId a : av.args) {
                    if (a == kNoValue || a >= ssa->values.size()) continue;
                    const Value& iv = ssa->values[a];
                    if (iv.op == Op::Const) res.written.insert(iv.imm);
                }
            }
        }
    }
    for (const auto& v : ssa->values) {
        if (v.op != Op::Const) continue;
        // A constant that is not an address is a value the program uses: a mask,
        // a multiplier, a magic number, half of a key. It is reported, never hidden.
        if (v.imm >= 0x10000 && v.imm <= 0xffffffffffffull) ++res.constants[v.imm];
    }
    res.report.name = name;
    res.report.address = cand.address;
    res.report.size = cand.size;
    res.report.instructions = raw.insn_count;
    res.report.complete = structured.complete;
    res.report.note = structured.complete ? "" : structured.note;
    res.report.signature = ft.signature;
    res.report.blocks = int(raw.blocks.size());
    res.report.params = int(ssa->params.size());
    if (!ssa->params.empty() && ssa->vars[ssa->params[0]].is_stack_arg) {
        // One pass over the values, not vars x values.
        std::set<int64_t> addr_of_offsets;
        for (const auto& val : ssa->values)
            if (val.op == Op::AddrOf) addr_of_offsets.insert(int64_t(val.extra));
        for (const auto& v : ssa->vars)
            if (v.param_snapshot == ssa->params[0] &&
                addr_of_offsets.count(v.stack_off))
                res.first_param_stack_object = true;
    }
    for (const auto& v : ssa->vars)
        if (v.storage == Var::Storage::Stack && !v.is_param && !v.snapshot)
            ++res.report.locals;
    res.report.materialised_expressions = ssa->materialised_expressions;
    res.report.simplified_expressions = simplified_expressions;
    res.diagnostics = diag.items();
    return res;
}

// Run one whole per-function pass (pass 1 arity recovery or pass 2 emission)
// over every candidate, honouring opt.jobs for BOTH passes.  This used to be
// open-coded twice and only the second copy was parallel, so `-j 4` still ran
// the entire first pass on one thread -- a hidden serial half that capped the
// speedup no matter how many workers were asked for.
//
// Determinism: outcomes are indexed by candidate and assembly walks them in
// index order, so the emitted C is byte-identical for any job count (the
// wall-clock hang guard below is the one exception, and only when it fires).
// Progress callbacks are serialised and monotonic; `progress_done` is shared
// across the two passes with progress_total == 2 * candidates.
//
// Hang guard: a worker that is still inside one function after
// function_timeout_s is abandoned -- the function is recorded as an explicit
// timeout stub, the worker thread is parked at idle priority and detached
// (its result is discarded whenever it eventually returns), and a
// replacement worker keeps the pool at strength.  Shared inputs are held by
// shared_ptr and copied into each worker, so an abandoned thread never
// touches freed memory.  The overall deadline / stop flag is checked before
// each claim: past it, unstarted functions are stubbed immediately so the
// pass drains and assembly still runs with everything that completed.
// Completed bodies are streamed to the output file as they finish.
struct PassInputs {
    std::shared_ptr<const Binary> bin;
    std::shared_ptr<const std::map<uint64_t, std::string>> name_by_addr;
    std::shared_ptr<const std::set<std::string>> local_names;
    std::shared_ptr<const std::map<std::string, int>> arities;  // may be null
    std::shared_ptr<const std::map<uint64_t, RecoveredString>> recovered;
    std::shared_ptr<const std::set<std::string>> stack_object_callees;
    std::shared_ptr<const RelocIndex> reloc;
    DecompileOptions opt;
};

struct PassControl {
    double function_timeout_s = 20.0;  // <= 0 disables the hang guard
    bool has_deadline = false;
    std::chrono::steady_clock::time_point deadline{};
    std::set<uint64_t> skip_timed_out;  // addresses timed out in an earlier pass
    StreamWriter* stream = nullptr;
    // Pass-1 outcomes, when running pass 2. A function pass 2 cannot start
    // (deadline/stop) or finish (per-function timeout) keeps its completed
    // pass-1 body instead of being replaced by a stub: pass 1 already did
    // the work, and discarding it turned a SIGTERM during the inter-pass
    // phase into an output file of 11687 stubs on python3.12.
    const std::vector<FunctionOutcome>* fallback = nullptr;
    // Outputs:
    std::set<uint64_t> timed_out;
    bool deadline_hit = false;
};

bool past_deadline(const PassControl& ctl) {
    return stop_requested() ||
           (ctl.has_deadline && std::chrono::steady_clock::now() >= ctl.deadline);
}

void run_function_pass(const PassInputs& in, const std::vector<Candidate>& cands,
                       std::vector<FunctionOutcome>& outcomes, PassControl& ctl,
                       std::atomic<int>& progress_done, int progress_total) {
    outcomes.assign(cands.size(), FunctionOutcome{});
    if (cands.empty()) return;
    const int jobs = std::max(1, std::min<int>(in.opt.jobs, 32));

    // Claim order: the `jobs` largest functions first, then ascending
    // size.  Pure largest-first left the other workers chewing monsters
    // while almost nothing completed: on python3.12 (11687 functions)
    // a 90 s deadline produced 46 bodies and 11641 stubs, because the
    // thousands of small functions were claimed last.  Pure
    // smallest-first would instead leave one giant Cython init function
    // running alone at the end.  Seeding one monster per worker, then
    // flooding the pool with small functions, keeps both properties:
    // partial output grows immediately and no monster starts late.
    // Serial keeps index order so streamed partial output appears as
    // early as possible.
    std::vector<size_t> order(cands.size());
    for (size_t i = 0; i < order.size(); ++i) order[i] = i;
    if (jobs > 1 && order.size() > size_t(jobs)) {
        std::stable_sort(order.begin(), order.end(), [&](size_t a, size_t b) {
            return cands[a].size > cands[b].size;
        });
        std::stable_sort(order.begin() + jobs, order.end(),
                         [&](size_t a, size_t b) {
                             return cands[a].size < cands[b].size;
                         });
    }

    struct Slot {
        // Packed (generation << 2) | state: 0 idle, 1 busy, 2 timed out
        // (watchdog recorded the stub), 3 finished (worker recorded).
        // The generation makes the watchdog's CAS fail if the worker
        // finished one function and claimed the next in between, so a
        // just-started function is never timed out on its predecessor's
        // start time.  The CAS out of busy decides who records the
        // outcome, exactly once.
        std::atomic<uint64_t> state{0};
        uint64_t generation = 0;  // worker thread only
        std::atomic<size_t> idx{0};
        std::atomic<long long> start_ms{0};
        std::atomic<bool> exited{false};
#if defined(__linux__)
        std::atomic<pthread_t> tid{};
#endif
    };
    struct Shared {
        std::mutex mu;
        std::condition_variable cv;
        size_t done = 0;
        std::vector<std::exception_ptr> errors;
        std::atomic<size_t> next_claim{0};
        std::atomic<int> live_workers{0};
        std::atomic<bool> deadline_hit{false};
        std::mutex progress_mu;
    };
    auto shared = std::make_shared<Shared>();
    shared->errors.assign(cands.size(), nullptr);
    const auto epoch = std::chrono::steady_clock::now();
    auto now_ms = [&] {
        return (long long)std::chrono::duration_cast<std::chrono::milliseconds>(
                   std::chrono::steady_clock::now() - epoch)
            .count();
    };

    // Record one finished outcome: store, stream, progress, then count.
    // Counting last means the pass cannot return while a recorder is
    // still touching the stream or the outcomes vector.
    auto record = [&](size_t idx, FunctionOutcome&& outcome) {
        if (ctl.stream) ctl.stream->append(outcome.text);
        outcomes[idx] = std::move(outcome);
        if (in.opt.progress) {
            std::lock_guard<std::mutex> lock(shared->progress_mu);
            in.opt.progress(++progress_done, progress_total);
        } else {
            ++progress_done;
        }
        {
            std::lock_guard<std::mutex> lock(shared->mu);
            ++shared->done;
        }
        shared->cv.notify_all();
    };

    auto stub_or_fallback = [&ctl](size_t idx, const Candidate& cand,
                                   const std::string& reason) {
        if (ctl.fallback && idx < ctl.fallback->size()) {
            const FunctionOutcome& fb = (*ctl.fallback)[idx];
            if (!fb.text.empty() && !fb.report.budget_exceeded) {
                FunctionOutcome kept = fb;
                if (kept.report.note.empty())
                    kept.report.note = reason + "; pass 1 body retained";
                return kept;
            }
        }
        return stub_outcome(cand, cand.name, 0, "time budget exceeded",
                            reason, true);
    };

    auto worker = [in, &cands, &order, &ctl, shared, record, now_ms,
                   stub_or_fallback](
                      std::shared_ptr<Slot> slot) {
        shared->live_workers.fetch_add(1);
#if defined(__linux__)
        slot->tid.store(pthread_self());
#endif
        for (;;) {
            const size_t pos = shared->next_claim.fetch_add(1);
            if (pos >= order.size()) break;
            const size_t idx = order[pos];
            const Candidate cand = cands[idx];
            if (ctl.skip_timed_out.count(cand.address)) {
                record(idx, stub_or_fallback(idx, cand,
                                             "exceeded the per-function timeout "
                                             "in an earlier pass; not retried"));
                continue;
            }
            if (past_deadline(ctl)) {
                shared->deadline_hit.store(true);
                record(idx, stub_or_fallback(idx, cand,
                                             stop_requested()
                                                 ? "stop requested before this "
                                                   "function started"
                                                 : "overall timeout reached "
                                                   "before this function started"));
                continue;
            }
            slot->idx.store(idx);
            slot->start_ms.store(now_ms());
            const uint64_t gen = ++slot->generation;
            slot->state.store((gen << 2) | 1);
            FunctionOutcome outcome;
            std::exception_ptr error;
            try {
                outcome = process_function(
                    *in.bin, cand, *in.name_by_addr, *in.local_names,
                    in.arities ? in.arities.get() : nullptr, in.recovered.get(),
                    in.opt,
                    in.stack_object_callees ? in.stack_object_callees.get() : nullptr,
                    in.reloc.get());
            } catch (...) {
                error = std::current_exception();
            }
            uint64_t expected = (gen << 2) | 1;
            if (!slot->state.compare_exchange_strong(expected, (gen << 2) | 3)) {
                // The watchdog already recorded a timeout stub for this
                // function; discard the late result and retire.  Nothing
                // below may touch caller-owned state: the pass may have
                // returned and this thread is detached.
                slot->exited.store(true);
                shared->live_workers.fetch_sub(1);
                return;
            }
            if (error) {
                std::lock_guard<std::mutex> lock(shared->mu);
                shared->errors[idx] = error;
            }
            slot->state.store(gen << 2);
            record(idx, std::move(outcome));
        }
        slot->exited.store(true);
        shared->live_workers.fetch_sub(1);
    };

    struct WorkerHandle {
        std::shared_ptr<Slot> slot;
        std::thread thread;
        bool abandoned = false;
    };
    std::vector<WorkerHandle> handles;
    const int max_spawned = jobs + 16;  // replacement cap for abandoned workers
    handles.reserve(size_t(max_spawned) + 1);  // spawn() must not move handles
                                               // the watchdog is iterating
    auto spawn = [&] {
        auto slot = std::make_shared<Slot>();
        handles.push_back(WorkerHandle{slot, std::thread(worker, slot), false});
    };
    const int initial = std::min<int>(jobs, int(cands.size()));
    for (int t = 0; t < initial; ++t) spawn();

    // Watchdog on the calling thread.
    for (;;) {
        {
            std::unique_lock<std::mutex> lock(shared->mu);
            if (shared->done >= cands.size()) break;
            shared->cv.wait_for(lock, std::chrono::milliseconds(25));
            if (shared->done >= cands.size()) break;
        }
        if (ctl.function_timeout_s > 0) {
            const long long limit_ms = (long long)(ctl.function_timeout_s * 1000.0);
            const long long now = now_ms();
            for (auto& h : handles) {
                if (h.abandoned) continue;
                const uint64_t packed = h.slot->state.load();
                if ((packed & 3) != 1) continue;
                if (now - h.slot->start_ms.load() <= limit_ms) continue;
                uint64_t expected = packed;
                if (!h.slot->state.compare_exchange_strong(
                        expected, (packed & ~uint64_t(3)) | 2))
                    continue;
                const size_t idx = h.slot->idx.load();
                const Candidate& cand = cands[idx];
                ctl.timed_out.insert(cand.address);
                h.abandoned = true;
#if defined(__linux__)
                // Park the abandoned thread: it may spin for a long time
                // and must not starve the workers doing real work.
                sched_param param{};
                pthread_setschedparam(h.slot->tid.load(), SCHED_IDLE, &param);
#endif
                record(idx, stub_or_fallback(idx, cand,
                                             "exceeded the per-function timeout of " +
                                                 std::to_string(int(ctl.function_timeout_s)) +
                                                 " s (function size " +
                                                 std::to_string(cand.size) +
                                                 " bytes); worker abandoned"));
                if (int(handles.size()) < max_spawned &&
                    shared->next_claim.load() < order.size())
                    spawn();
            }
        }
        // No active worker left to claim the rest (every worker timed
        // out and the replacement cap is reached): stub whatever was
        // never claimed rather than wait for abandoned threads.
        int active = 0;
        for (auto& h : handles)
            if (!h.abandoned && !h.slot->exited.load()) ++active;
        if (active == 0 && shared->next_claim.load() < order.size()) {
            for (;;) {
                const size_t pos = shared->next_claim.fetch_add(1);
                if (pos >= order.size()) break;
                const size_t idx = order[pos];
                ctl.deadline_hit = true;
                record(idx, stub_or_fallback(idx, cands[idx],
                                             "worker pool exhausted by "
                                             "timed-out functions"));
            }
        }
    }
    ctl.deadline_hit = ctl.deadline_hit || shared->deadline_hit.load();
    for (auto& h : handles) {
        if (h.abandoned)
            h.thread.detach();
        else if (h.thread.joinable())
            h.thread.join();
    }
    for (const auto& e : shared->errors)
        if (e) std::rethrow_exception(e);
}


// ---------------------------------------------------------------------------
// String recovery
//
// A string is a run of printable bytes, possibly under a single-byte XOR key.
// For every byte value the set of keys that turn it into a printable character
// is a 256-bit mask, so "can one key start an 8-byte run here?" is the
// intersection of eight such masks.  Masks are precomputed per byte and per
// byte pair, which makes the question cost four lookups and three
// intersections, and makes the key set for every run length fall out of the
// same walk.
// ---------------------------------------------------------------------------

struct KeyMask {
    uint64_t w[4];
};

inline bool mask_empty(const KeyMask& m) {
    return (m.w[0] | m.w[1] | m.w[2] | m.w[3]) == 0;
}

inline KeyMask mask_and(const KeyMask& a, const KeyMask& b) {
    KeyMask r;
    for (int k = 0; k < 4; ++k) r.w[k] = a.w[k] & b.w[k];
    return r;
}

const KeyMask* key_mask_table() {
    static const std::vector<KeyMask> table = [] {
        std::vector<KeyMask> v(256);
        for (int b = 0; b < 256; ++b) {
            for (int k = 0; k < 256; ++k) {
                const uint8_t c = uint8_t(b ^ k);
                if ((c >= 0x20 && c <= 0x7e) || c == '	') v[b].w[k >> 6] |= 1ull << (k & 63);
            }
        }
        return v;
    }();
    return table.data();
}

// Which single-byte keys make both bytes printable.  The scanner asks this far
// more often than it asks about one byte, and one lookup replaces two lookups
// and an intersection.
const KeyMask* key_pair_table() {
    static const std::vector<KeyMask> table = [] {
        const KeyMask* one = key_mask_table();
        std::vector<KeyMask> v(size_t(1) << 16);
        for (size_t a = 0; a < 256; ++a)
            for (size_t b = 0; b < 256; ++b)
                v[(a << 8) | b] = mask_and(one[a], one[b]);
        return v;
    }();
    return table.data();
}

// Limits for one section, both of them reported when they bite.
//
// The scan is a best-effort pass over data that may be an enormous generated
// table, so it stops after this many bytes of a section: 8 MiB covers the
// .rodata of essentially every real binary, and a larger one is reported as
// truncated rather than silently half-scanned.
constexpr size_t kMaxScanBytesPerSection = size_t(8) << 20;
// Work is what the scan actually pays for: bytes read inside candidate runs and
// bytes read to score them.  Periodic data (one 4-byte word repeated) opens a
// 512-byte run under several keys at every single position, so a byte limit
// alone does not bound the time; this does.  It was 1<<30, which on
// python3.12 let this serial scan run ~42 s before pass 1 started (the
// large-binary wall: no function body streamed for most of a minute);
// 1<<26 brings that to ~5 s and is still far above what the Cython
// fixtures use (their output is byte-identical either way).  Sections
// that hit it are reported, not silently half-scanned.
constexpr size_t kMaxScanWorkPerSection = size_t(1) << 26;

// Recover printable strings from the image, including ones stored XOR-encrypted
// under a single-byte key.
//
// A run of printable bytes is not a string and a key is not a key until the data
// says so.  Every claim this pass makes has to clear four tests, all of them in
// string_evidence.cpp:
//
//   * prose     - the plaintext is text: letters in runs, word boundaries, no
//                 long repeats, no numeric dump (prose_score);
//   * terminator- for a nonzero key, the plaintext's own NUL is present and
//                 decrypts to zero, which a wrong key passes 1/256 of the time;
//   * boundary  - the text starts at a word boundary, not inside one;
//   * uniqueness- no other key explains the same bytes at least as well.  If
//                 several keys work, the evidence is weak and nothing is said.
//
// A candidate also has to be *referenced by code*: that test needs the SSA of
// pass 1, so it is applied by the caller once the reference set exists.
std::map<uint64_t, RecoveredString> scan_encrypted_strings(
    const Binary& bin, DiagnosticSink& diag, const PassControl* ctl = nullptr,
    int jobs = 1) {
    std::map<uint64_t, RecoveredString> out;
    // Each recovered string keeps its plaintext and raw bytes, so the count is
    // a memory limit as much as a quality one: a multi-gigabyte image of
    // string-dense data would otherwise build millions of entries.  The cap is
    // far above what a real binary yields.
    constexpr size_t kMaxRecoveredStrings = 200000;
    // A run is cut here.  The bound is generous because a run that is cut short
    // has no terminator inside it and would be refused: Cython's packed string
    // table is 759 bytes of text in one array.
    constexpr size_t kMaxRunLen = 4096;
    // Keys tried at one position.  The eight-byte prefilter admits the keys that
    // can start a run here, and in real data that is one or two of them; the cap
    // only bounds pathological data, where the work counter is the real limit.
    std::atomic<bool> capped{false};
    const KeyMask* pmask = key_pair_table();
    // Strongest evidence first: a proven terminator, then the longest text, then
    // the best prose, then the lowest key.  Length is the primary discriminator
    // because a wrong key stops at the first character it does not map into the
    // text alphabet; the prose and uniqueness tests decide whether the length
    // means anything.
    auto stronger = [](const StringEvidence& a, const StringEvidence& b) {
        if (a.terminated != b.terminated) return a.terminated;
        if (a.len != b.len) return a.len > b.len;
        if (a.score != b.score) return a.score > b.score;
        return a.key < b.key;
    };
    for (const auto& sec : bin.sections) {
        if (!sec.alloc || sec.executable || sec.size < kMinStringLen) continue;
        if (sec.name.rfind(".debug", 0) == 0) continue;
        if (sec.type == 8 /* SHT_NOBITS */) continue;   // .bss has no file bytes
        const uint8_t* base = bin.vaddr_to_ptr(sec.addr, 1);
        if (!base) continue;
        // Never read past the file image: the section's in-memory size can be
        // larger than the bytes actually stored for it.
        size_t limit = sec.size;
        if (sec.offset < bin.image_size())
            limit = std::min(limit, bin.image_size() - size_t(sec.offset));
        else
            continue;
        const size_t sec_size = limit;
        // Two limits, both per section, both reported.  A section can be
        // enormous (a generated table) and it can be pathological (periodic
        // data where every position opens a long run under several keys, so a
        // byte limit alone would not bound the time).  Neither may cost
        // unbounded time, and neither may skip bytes silently.
        const size_t scan_end = std::min(sec_size, kMaxScanBytesPerSection);
        // The scan is the largest serial phase on a big binary
        // (measured ~62 s of python3.12's run before pass 1, ~39 s
        // after the prefilter-key fix), so a large section is split
        // into per-worker chunks scanned in parallel and merged in
        // chunk order (first claim wins, as in the serial walk).
        // A chunk starting inside a string can claim a suffix the
        // serial walk would have jumped over; the caller's
        // referenced-by-code pruning drops unreferenced suffixes, and
        // small sections keep the exact serial path.
        const int nchunks =
            (jobs > 1 && scan_end >= (size_t(256) << 10))
                ? std::min<int>(jobs, 32)
                : 1;
        const size_t work_cap = kMaxScanWorkPerSection / size_t(nchunks);
        std::atomic<bool> deadline_hit{false};
        auto scan_range = [&](size_t begin, size_t scan_end,
                              std::map<uint64_t, RecoveredString>& out,
                              size_t& work, bool& work_capped) {
        size_t i = begin;
        while (i < scan_end) {
            // Overall deadline / stop: the scan is best-effort and must
            // not hold the whole run hostage on a huge image.
            if ((i & 0x3fff) == 0 &&
                (capped.load() || (ctl && past_deadline(*ctl)))) {
                if (ctl && past_deadline(*ctl)) deadline_hit.store(true);
                return;
            }
            if (scan_end - i < kMinStringLen) { ++i; continue; }
            if (work >= work_cap) { work_capped = true; break; }
            // Prefilter: the keys that make the eight bytes at i printable.  An
            // empty intersection means no key starts a run here -- the common
            // case, and it costs four lookups and three intersections instead
            // of eight lookups and seven.
            const KeyMask s = mask_and(mask_and(pmask[(size_t(base[i]) << 8) | base[i + 1]],
                                                pmask[(size_t(base[i + 2]) << 8) | base[i + 3]]),
                                       mask_and(pmask[(size_t(base[i + 4]) << 8) | base[i + 5]],
                                                pmask[(size_t(base[i + 6]) << 8) | base[i + 7]]));
            work += 8;
            // The mask prefilter is bytewise ASCII: a plain UTF-8 string
            // (Arabic, CJK, accented Latin...) has no key that makes its
            // first eight bytes ASCII-printable, key 0 included, so the
            // mask alone would skip it entirely.  Such a position gets
            // one extra candidate -- key 0 with a codepoint-validated
            // run -- gated to plausible string starts (a multi-byte lead
            // or ASCII text with a multi-byte byte inside the window,
            // not preceded by a word character or another UTF-8 byte)
            // so interiors of a string are not rescanned quadratically.
            // XOR-encrypted UTF-8 is not claimed here: no bytewise mask
            // can prefilter it without admitting most keys at every
            // position; the referenced-address pass tries every key
            // with the same codepoint-validated run and claims it there.
            bool plain_utf8_candidate = false;
            size_t plain_utf8_run = 0;
            if ((s.w[0] & 1ull) == 0) {
                const uint8_t b0 = base[i];
                bool gate = b0 >= 0xc2;
                if (!gate && ((b0 >= 0x20 && b0 <= 0x7e) || b0 == '\t')) {
                    for (size_t j = 1; j < kMinStringLen; ++j)
                        if (base[i + j] >= 0x80) { gate = true; break; }
                }
                if (gate && i > 0) {
                    const uint8_t prev = base[i - 1];
                    const uint8_t lower = uint8_t(prev | 0x20);
                    if ((prev >= 0x80 && prev <= 0xbf) ||
                        (lower >= 'a' && lower <= 'z') ||
                        (prev >= '0' && prev <= '9') || prev == '_')
                        gate = false;
                }
                if (gate) {
                    plain_utf8_run =
                        printable_run(base + i, sec_size - i, 0, kMaxRunLen);
                    work += plain_utf8_run;
                    plain_utf8_candidate = plain_utf8_run >= kMinStringLen;
                }
            }
            if (mask_empty(s) && !plain_utf8_candidate) { ++i; continue; }
            // The keys that start a run here, longest run first.  The candidate
            // list is not capped by key value: a run whose bytes are printable
            // under a dozen low keys would otherwise never reach the key that
            // actually explains it.
            struct KeyRun {
                size_t run;
                uint8_t key;
            };
            KeyRun cand[256];
            int nkeys = 0;
            // Only the keys the prefilter admitted can reach kMinStringLen;
            // measuring printable_run for all 256 keys at every candidate
            // position made this serial scan ~42 s of the python3.12 run
            // before pass 1 even started. Same candidates, same results.
            for (int w = 0; w < 4; ++w) {
                uint64_t bits = s.w[w];
                while (bits) {
                    const int k = w * 64 + __builtin_ctzll(bits);
                    bits &= bits - 1;
                    const size_t run =
                        printable_run(base + i, sec_size - i, uint8_t(k), kMaxRunLen);
                    work += run;
                    if (run < kMinStringLen) continue;
                    cand[nkeys].run = run;
                    cand[nkeys].key = uint8_t(k);
                    ++nkeys;
                }
            }
            if (plain_utf8_candidate) {
                cand[nkeys].run = plain_utf8_run;
                cand[nkeys].key = 0;
                ++nkeys;
            }
            std::sort(cand, cand + nkeys, [](const KeyRun& a, const KeyRun& b) {
                if (a.run != b.run) return a.run > b.run;
                return a.key < b.key;
            });
            // Plain-C-string veto, computed once per position: inside
            // xor_string_evidence every nonzero key first re-runs this
            // exact test (printable bytes ended by a NUL within 512,
            // length >= 4, at least 3 letters, letters >= 35% of the
            // token -- the strict-gate form of plain_c_string's veto)
            // and is rejected when it holds. On text-dense sections
            // that was ~45M evidence calls for python3.12, each
            // rescanning the same string.  Skipping nonzero keys here
            // is output-identical.
            bool plain_veto = false;
            {
                const size_t cap = std::min<size_t>(sec_size - i, 512);
                size_t n = 0, letters = 0, chars = 0;
                bool printable = true;
                while (n < cap && base[i + n] != 0) {
                    uint32_t cp = 0;
                    const size_t len =
                        utf8_sequence_len(base + i + n, cap - n, &cp);
                    if (!len || (cp < 0x80 &&
                                 !((cp >= 0x20 && cp <= 0x7e) || cp == '\n' ||
                                   cp == '\t' || cp == '\r'))) {
                        printable = false;
                        break;
                    }
                    if (utf8_is_letter(cp)) ++letters;
                    n += len;
                    ++chars;
                }
                plain_veto = printable && n < cap && n >= 4 && letters >= 3 &&
                             letters * 100 >= chars * 35;
            }
            StringEvidence best;
            bool have = false;
            for (int ci = 0; ci < nkeys; ++ci) {
                if (plain_veto && cand[ci].key != 0) continue;
                // Terminator necessity, also exact: xor_string_evidence
                // accepts a run shorter than kMinLongRun (32) only when
                // the plaintext terminator is present, i.e. a byte equal
                // to the key at offset >= kMinStringLen inside the run
                // (for key 0 the run itself ends at the NUL, so the
                // terminator sits at offset == run). Without it the
                // evidence call -- which decrypts the run into a fresh
                // allocation, ~44M times on python3.12 -- always fails.
                if (cand[ci].run < 32) {
                    bool has_term = cand[ci].key == 0;
                    for (size_t t = kMinStringLen; !has_term && t < cand[ci].run;
                         ++t)
                        has_term = base[i + t] == cand[ci].key;
                    if (!has_term) continue;
                }
                const size_t run = cand[ci].run;
                // Word-boundary prefilter, exact mirror of the check
                // inside xor_string_evidence (which runs only after
                // decrypting the whole run into a fresh vector): when
                // base[i] != 0 the lead is 0, so a key whose decrypted
                // previous byte is a word character is rejected there
                // anyway. Inside a long plain string this rejects every
                // key at every interior position without the allocation
                // -- the quadratic term that made this scan dominate
                // large binaries.
                if (i > 0 && base[i] != 0 && base[i - 1] != 0 &&
                    base[i - 1] != cand[ci].key) {
                    const uint8_t prev = uint8_t(base[i - 1] ^ cand[ci].key);
                    const uint8_t lower = uint8_t(prev | 0x20);
                    if ((prev >= 0x80 && prev <= 0xbf) ||
                        (lower >= 'a' && lower <= 'z') ||
                        (prev >= '0' && prev <= '9') || prev == '_')
                        continue;
                }
                StringEvidence ev;
                const bool ok_ev = xor_string_evidence(base + i, sec_size - i, run, cand[ci].key,
                                                       i == 0, ev);
                if (!ok_ev) continue;
                if (!have || stronger(ev, best)) {
                    best = ev;
                    have = true;
                }
            }
            if (!have) { ++i; continue; }
            // Plain data needs no key; if the bytes are already text under no
            // key, an XOR claim for them is the weaker explanation and the
            // ambiguity test says so.  Keys are only claimed when they are the
            // only explanation.
            if (best.key != 0 &&
                key_is_ambiguous(base + i + best.offset, best.len, best.key, best.score)) {
                ++i;
                continue;
            }
            RecoveredString rs;
            rs.addr = sec.addr + i + best.offset;
            rs.key = best.key;
            rs.len = int(best.len);
            rs.extent = best.source_len ? best.source_len : best.len;
            rs.text = best.text;
            rs.method = best.method;
            char nm[40];
            snprintf(nm, sizeof(nm), "%s_%llx", (best.key || !best.method.empty()) ? "decrypted" : "str",
                     (unsigned long long)rs.addr);
            rs.name = nm;
            out[rs.addr] = rs;
            if (out.size() >= kMaxRecoveredStrings) {
                capped.store(true);
                break;
            }
            // A packed table concatenates entries with no separator, so an
            // XOR claim can overrun into the plain entry behind it (the
            // decrypted garbage happens to be text) and the jump below
            // would skip that entry entirely (measured: a Cython bytes
            // literal packed behind an XOR payload).  Look inside the
            // claim for a maximal plain run starting after a non-text
            // byte; that is a separate object, not part of the payload.
            if (best.key != 0) {
                const size_t claim_begin = i + best.offset;
                const size_t claim_end = claim_begin + best.len;
                size_t j = claim_begin + kMinStringLen;
                while (j < claim_end && j < scan_end) {
                    const uint8_t prev = base[j - 1];
                    const bool prev_text = prev >= 0x80 ||
                        (prev >= 0x20 && prev <= 0x7e) || prev == '\t';
                    if (prev_text) { ++j; continue; }
                    const size_t run =
                        printable_run(base + j, sec_size - j, 0, kMaxRunLen);
                    work += run;
                    StringEvidence ev;
                    if (run >= 16 &&
                        xor_string_evidence(base + j, sec_size - j, run, 0,
                                            j == 0, ev) &&
                        ev.len >= 16) {
                        RecoveredString prs;
                        prs.addr = sec.addr + j + ev.offset;
                        prs.key = 0;
                        prs.len = int(ev.len);
                        prs.extent = ev.source_len ? ev.source_len : ev.len;
                        prs.text = ev.text;
                        char pnm[40];
                        snprintf(pnm, sizeof(pnm), "str_%llx",
                                 (unsigned long long)prs.addr);
                        prs.name = pnm;
                        if (!out.count(prs.addr)) out[prs.addr] = prs;
                        j += ev.offset + ev.len;
                    } else {
                        ++j;
                    }
                }
            }
            i += best.offset + best.len;
        }
        };
        // Drive the chunks. Each writes only its own map; merging in
        // chunk order keeps the result deterministic for a given job
        // count, and the single-chunk path is the original serial walk.
        struct ChunkResult {
            std::map<uint64_t, RecoveredString> found;
            size_t work = 0;
            bool work_capped = false;
        };
        std::vector<ChunkResult> chunks{size_t(nchunks)};
        if (nchunks == 1) {
            scan_range(0, scan_end, chunks[0].found, chunks[0].work,
                       chunks[0].work_capped);
        } else {
            std::vector<std::thread> pool;
            pool.reserve(size_t(nchunks));
            for (int c = 0; c < nchunks; ++c) {
                const size_t begin = scan_end * size_t(c) / size_t(nchunks);
                const size_t end = scan_end * size_t(c + 1) / size_t(nchunks);
                pool.emplace_back([&, c, begin, end] {
                    scan_range(begin, end, chunks[size_t(c)].found,
                               chunks[size_t(c)].work,
                               chunks[size_t(c)].work_capped);
                });
            }
            for (auto& t : pool) t.join();
        }
        size_t work = 0;
        bool work_capped = false;
        for (auto& chunk : chunks) {
            work += chunk.work;
            work_capped = work_capped || chunk.work_capped;
            for (auto& [addr, rs] : chunk.found) out.emplace(addr, std::move(rs));
        }
        if (deadline_hit.load()) {
            diag.warn("recover.scan_deadline",
                      "string recovery stopped at the overall deadline "
                      "inside section " +
                          sec.name);
            return out;
        }
        if (work_capped)
            diag.warn("recover.scan_work",
                      "string recovery stopped inside section " + sec.name + " after " +
                          std::to_string(work) + " bytes of candidate runs; the section holds " +
                          std::to_string(sec_size) + " bytes and the remainder was not examined");
        else if (scan_end < sec_size)
            diag.warn("recover.scan_cap",
                      "string recovery examined the first " + std::to_string(scan_end) +
                          " of " + std::to_string(sec_size) + " bytes of section " + sec.name +
                          "; strings beyond that offset are not reported");
        if (capped.load()) break;
    }
    if (capped.load())
        diag.warn("recover.string_cap",
                  "stopped string recovery at " + std::to_string(kMaxRecoveredStrings) +
                      " entries; the image holds more");
    return out;
}

}  // namespace

// Recovered strings/data emission, shared by the streamed partial
// output and the final assembly so both carry the same objects.
void emit_recovered(std::ostream& src,
                    const std::map<uint64_t, RecoveredString>& recovered,
                    bool annotate) {
if (!recovered.empty()) {
    if (annotate)
        src << "/* Recovered from the image: " << recovered.size()
            << " string(s). An XOR key is stated where the data was encrypted. */\n";
    for (const auto& [addr, rs] : recovered) {
        if (!rs.is_string) {
            src << "static " << (rs.writable ? "unsigned char " : "const unsigned char ")
                << rs.name << "[" << rs.len << "] = {";
            for (int i = 0; i < rs.len; ++i) {
                if (i) src << ",";
                if (i % 16 == 0) src << "\n    ";
                src << unsigned(rs.bytes[size_t(i)]);
            }
            src << "\n};";
            if (annotate || rs.aes_bits) {
                src << "  /* " << rs.len << " bytes at 0x" << std::hex << addr << std::dec;
                if (rs.aes_bits)
                    src << ", AES-" << std::dec << rs.aes_bits << " key at +0x" << std::hex
                        << rs.aes_offset << std::dec;
                src << " */";
            }
            src << "\n";
            continue;
        }
        std::string esc;
        // Valid UTF-8 is emitted as itself: the output source is UTF-8,
        // so an Arabic string reads as Arabic and recompiles to the
        // identical bytes.  Bytes that are not part of a valid sequence
        // keep the unambiguous 3-digit octal escape (never \x, whose
        // greedy hex parsing would swallow a following hex digit).
        for (size_t i = 0; i < rs.text.size();) {
            const unsigned char c = (unsigned char)(rs.text[i]);
            switch (c) {
                case '"': esc += "\\\""; ++i; break;
                case '\\': esc += "\\\\"; ++i; break;
                case '\n': esc += "\\n"; ++i; break;
                case '\t': esc += "\\t"; ++i; break;
                case '\r': esc += "\\r"; ++i; break;
                default:
                    if (c >= 0x20 && c <= 0x7e) {
                        esc.push_back(char(c));
                        ++i;
                    } else if (c >= 0x80) {
                        const size_t len = utf8_sequence_len(
                            reinterpret_cast<const uint8_t*>(rs.text.data()) + i,
                            rs.text.size() - i);
                        if (len > 1) {
                            esc.append(rs.text, i, len);
                            i += len;
                        } else {
                            char oct[8];
                            snprintf(oct, sizeof(oct), "\\%03o", unsigned(c));
                            esc += oct;
                            ++i;
                        }
                    } else {
                        char oct[8];
                        snprintf(oct, sizeof(oct), "\\%03o", unsigned(c));
                        esc += oct;
                        ++i;
                    }
                    break;
            }
        }
        src << "static const char " << rs.name << "[" << (rs.len + 1) << "] = \"" << esc
            << "\";";
        if (rs.xor_key.size() > 1) {
            src << "  /* XOR key {";
            for (size_t i = 0; i < rs.xor_key.size(); ++i) {
                if (i) src << ",";
                src << unsigned(rs.xor_key[i]);
            }
            src << "}, " << rs.len << " bytes at 0x" << std::hex << addr
                << std::dec << " */";
        } else if (!rs.method.empty() && rs.method != "xor") {
            src << "  /* recovered via " << rs.method << ", " << rs.len
                << " bytes at 0x" << std::hex << addr << std::dec << " */";
        } else if (rs.key) {
            char k[64];
            snprintf(k, sizeof(k), "  /* XOR 0x%02x, %d bytes at 0x%llx */", unsigned(rs.key),
                     rs.len, (unsigned long long)addr);
            src << k;
        } else if (annotate) {
            src << "  /* plain, at 0x" << std::hex << addr << std::dec << " */";
        }
        src << "\n";
    }
    src << "\n";
}
}

DecompileResult decompile(const DecompileOptions& opt) {
    DecompileResult out;
    // One timing number only: stats.elapsed_ms, which the CLI prints in its
    // single "wrote ... (N functions, X ms)" line.  No per-phase timing
    // output and no environment variable to enable it.
    auto t0 = std::chrono::steady_clock::now();
    DiagnosticSink diag;

    // Hang guard + overall deadline + streaming partial output.  The
    // stream opens as soon as the input loads, so even a run killed
    // during discovery leaves a file that says so, and every completed
    // function is appended as it finishes.
    DecompileOptions eff = opt;
    PassControl ctl;
    ctl.function_timeout_s = resolve_function_timeout(opt);
    const double overall_timeout_s = resolve_overall_timeout(opt);
    if (overall_timeout_s > 0) {
        ctl.has_deadline = true;
        ctl.deadline = t0 + std::chrono::duration_cast<std::chrono::steady_clock::duration>(
                                std::chrono::duration<double>(overall_timeout_s));
        // Discovery gets at most the remaining overall budget.
        if (eff.discovery_timeout_s <= 0 ||
            eff.discovery_timeout_s > overall_timeout_s)
            eff.discovery_timeout_s = overall_timeout_s;
    }
    StreamWriter stream;
    // The producer's own type definitions (struct/union/enum/typedef),
    // recovered from debug information and emitted once per translation
    // unit after the includes: signatures and declarations adopt those
    // type names, so the definitions must precede every use, in the
    // streamed partial output as well as the assembled source. Empty
    // when the binary carries no DWARF types. Filled after the load.
    std::string dwarf_decls;
    auto stream_header = [&](const char* stage) {
        std::string h = "/* Reconstructed by BINORYX (Binoryx Core) ";
        h += BINORYX_VERSION;
        h += "\n * input:  " + opt.input_file + "\n * " + stage +
             "\n * Completed functions are appended as they finish; a "
             "finished run\n * replaces this file with the canonical "
             "assembled source.\n */\n\n"
             "#include <stdint.h>\n#include <stddef.h>\n\n";
        if (!dwarf_decls.empty()) h += dwarf_decls + "\n";
        return h;
    };

    std::shared_ptr<const Binary> bin = load_binary(opt.input_file, diag);
    if (!bin) {
        out.ok = false;
        out.error_code = diag.items().empty() ? "load.failed" : diag.items().back().code;
        out.error_message = diag.items().empty() ? "failed to load the input" : diag.items().back().message;
        out.diagnostics = diag.items();
        return out;
    }
    out.arch = arch_name(bin->arch);
    out.format = format_name(bin->format);
    if (const auto dwarf = dwarf_info(*bin); dwarf && dwarf->present)
        dwarf_decls = dwarf->c_declarations();
    if (!opt.output_file.empty())
        stream.open_truncate(opt.output_file,
                             stream_header("partial output: analysis in progress"));

    if (opt.arch != "auto" && !opt.arch.empty()) {
        Arch want = Arch::Unknown;
        if (opt.arch == "x86_64" || opt.arch == "x86-64" || opt.arch == "amd64") want = Arch::X86_64;
        else if (opt.arch == "aarch64" || opt.arch == "arm64") want = Arch::AArch64;
        else if (opt.arch == "arm32" || opt.arch == "armv7" || opt.arch == "thumb")
            want = Arch::ARM32;
        else if (opt.arch == "x86_32" || opt.arch == "x86-32" || opt.arch == "i386")
            want = Arch::X86_32;
        if (want != Arch::Unknown && want != bin->arch) {
            diag.error("arch.mismatch", "requested architecture does not match the input binary");
        }
    }

    auto cands = discover_functions(*bin, eff, out.stats, diag);
    if (cands.empty()) {
        diag.error("discovery.empty", "no functions could be discovered in the input");
    }

    std::map<uint64_t, std::string> name_by_addr;
    std::set<std::string> used_names;
    // Imported runtime symbols reachable through the PLT get their real names.
    for (const auto& [addr, name] : build_plt_map(*bin)) name_by_addr[addr] = name;
    for (auto& c : cands) {
        std::string n = sanitise_identifier(c.name.empty() ? ("sub_" + std::to_string(c.address))
                                                          : c.name);
        if (!used_names.insert(n).second) {
            n += "_" + std::to_string(c.address & 0xffff);
            used_names.insert(n);
        }
        c.name = n;
        name_by_addr[c.address] = n;
        // ARM32 Thumb symbols carry bit 0; branch targets do not.
        if (bin->arch == Arch::ARM32) name_by_addr[c.address & ~uint64_t(1)] = n;
    }

    std::set<std::string> local_names;
    for (const auto& c : cands) local_names.insert(c.name);

    // Streamed prelude for pass 1: prototypes for every candidate plus
    // PLT import declarations, so the partial file is as compilable as
    // the completed bodies allow.
    if (stream.enabled) {
        std::string prelude;
        for (const auto& c : cands) prelude += "uint64_t " + c.name + "();\n";
        std::set<std::string> declared;
        for (const auto& [addr, name] : name_by_addr) {
            (void)addr;
            if (local_names.count(name) || !declared.insert(name).second) continue;
            prelude += "extern uintptr_t " + sanitise_identifier(name) +
                       "(uintptr_t, ...);\n";
        }
        prelude += "\n";
        stream.append(prelude);
        stream.flush();
    }

    auto recovered = (binoryx_env::get("BINORYX_NO_SCAN") || past_deadline(ctl))
                         ? std::map<uint64_t, RecoveredString>{}
                         : scan_encrypted_strings(*bin, diag, &ctl, eff.jobs);
    auto recovered_shared =
        std::make_shared<const std::map<uint64_t, RecoveredString>>(recovered);
    auto name_by_addr_shared =
        std::make_shared<const std::map<uint64_t, std::string>>(name_by_addr);
    auto reloc_index = build_reloc_index(*bin);

    // Pass 1 recovers each function's parameter count so that pass 2 can keep
    // call sites and definitions consistent.  Both passes go through
    // run_function_pass, so -j parallelises pass 1 as well as pass 2, and
    // progress counts function-passes: 2 per candidate, reported from 0 so a
    // renderer can show the stage before the first function finishes.
    std::map<std::string, int> arities;
    std::set<std::string> stack_object_callees;
    std::set<std::string> emittable;
    std::vector<FunctionOutcome> first;
    std::atomic<int> progress_done{0};
    const int progress_total = int(cands.size()) * 2;
    if (opt.progress && !cands.empty()) opt.progress(0, progress_total);
    ctl.stream = stream.enabled ? &stream : nullptr;
    {
        PassInputs in;
        in.bin = bin;
        in.name_by_addr = name_by_addr_shared;
        in.local_names = std::make_shared<const std::set<std::string>>(local_names);
        in.recovered = recovered_shared;
        in.reloc = reloc_index;
        in.opt = eff;
        run_function_pass(in, cands, first, ctl, progress_done, progress_total);
        for (const auto& o : first) {
            if (o.report.name.empty()) continue;
            // A function we could not reconstruct is treated as an external
            // symbol so that callers still compile.
            if (o.text.empty()) continue;
            arities[o.report.name] = o.report.params;
            if (o.first_param_stack_object) stack_object_callees.insert(o.report.name);
            emittable.insert(o.report.name);
        }
    }
    local_names = emittable;

    // Past the overall deadline (or on stop) after pass 1, the inter-pass
    // analysis and pass 2 are skipped and assembly runs on the pass-1
    // outcomes: partial results on disk and in the result, not a hang
    // and not an empty file.
    std::vector<FunctionOutcome> outcomes;
    const bool skip_pass2 = ctl.deadline_hit || past_deadline(ctl);
    if (skip_pass2) {
        out.stats.partial = true;
        diag.warn("budget.overall_timeout",
                  "overall deadline reached after pass 1; emitting the "
                  "functions completed so far");
        outcomes = first;
        progress_done.store(progress_total);
        if (opt.progress && !cands.empty())
            opt.progress(progress_total, progress_total);
    }

    // AES key candidates found while walking the referenced data.  Declared
    // outside the block below because the emitter prints them separately.
    std::vector<AesKeyHit> aes_hits;
    // Pointer-table targets, filled in the block below; the pruning pass
    // after it needs them too.
    std::set<uint64_t> pointer_targets;

    if (!skip_pass2) {
    // Any referenced address inside a data section becomes a named object, so
    // the output carries the data it indexes instead of a dead absolute address.
    {
        std::set<uint64_t> touched;
        for (const auto& o : first)
            for (uint64_t a : o.referenced) touched.insert(a);

        // Addresses a pointer in the image points at: relocation addends
        // and aligned pointer-sized values in data sections.  A Cython
        // string/bytes literal is reached through its string-table slot,
        // not addressed by code directly, so without this the pruning
        // below drops exactly the literals the table exists to hold
        // (measured: tests/strings_bytes Cython bytes literal and XOR
        // payload, both present in .rodata, both pruned).  A pointer to
        // the start of a recovered string is the same evidence as a code
        // reference to it.
        for (const auto& r : bin->relocations)
            if (r.addend && bin->readable(r.addend, 1))
                pointer_targets.insert(r.addend);
        {
            const size_t ptr_size = bin->is_64 ? 8 : 4;
            size_t scanned = 0;
            for (const auto& sec : bin->sections) {
                if (past_deadline(ctl)) break;
                if (!sec.alloc || sec.executable || sec.type == 8) continue;
                if (sec.offset >= bin->image_size()) continue;
                const size_t file_left = bin->image_size() - size_t(sec.offset);
                const size_t sec_size = std::min<size_t>(size_t(sec.size), file_left);
                if (scanned > (size_t(16) << 20)) break;
                scanned += sec_size;
                const uint8_t* base = bin->vaddr_to_ptr(sec.addr, 1);
                if (!base) continue;
                for (size_t o = 0; o + ptr_size <= sec_size; o += ptr_size) {
                    uint64_t v = 0;
                    for (size_t b = 0; b < ptr_size; ++b) {
                        const size_t idx = bin->is_little ? b : ptr_size - 1 - b;
                        v |= uint64_t(base[o + idx]) << (8 * b);
                    }
                    const Section* tgt = bin->section_containing(v);
                    if (tgt && tgt->alloc && !tgt->executable && tgt->type != 8)
                        pointer_targets.insert(v);
                }
            }
        }
        // Referenced for string purposes: code references plus pointer
        // targets.  (Data-object emission below still uses `touched`
        // alone, so this does not turn every table entry into a dump.)
        std::set<uint64_t> string_refs = touched;
        for (uint64_t a : pointer_targets) string_refs.insert(a);

        // Is `addr` strictly inside an already-recovered object?  Recovered
        // objects do not overlap (every insert below is guarded by this same
        // check), so only the predecessor in address order can contain it:
        // O(log n) instead of a linear scan over every recovered string.
        // The linear version made this whole inter-pass phase quadratic --
        // it is called per referenced address and per multi-XOR candidate
        // pair, so on a multi-MB binary with thousands of recovered strings
        // the bar froze at 49-50% (end of pass 1) for minutes on one thread
        // while the -j workers sat idle.
        auto inside_recovered = [&](uint64_t addr, bool strings_only) {
            auto it = recovered.upper_bound(addr);
            if (it == recovered.begin()) return false;
            --it;
            const RecoveredString& rs = it->second;
            if (strings_only && !rs.is_string) return false;
            return addr > it->first &&
                   addr < it->first + uint64_t(rs.extent ? rs.extent : size_t(rs.len));
        };

        // Short literals first: a 3-7 byte word that code addresses directly and
        // that ends in its own terminator.  This cannot live in the section-wide
        // scan (which needs eight printable bytes before it will look), and it
        // must not be left to the data-object pass below, which would report the
        // word as an unlabelled byte dump.  The evidence is the reference plus
        // the terminator: under a single-byte XOR the stored terminator is the
        // key itself, so one byte of the image pins the key exactly, and the
        // word boundary on both sides keeps a word cut out of longer text out.
        for (uint64_t addr : string_refs) {
            if (past_deadline(ctl)) break;
            if (recovered.count(addr)) continue;
            if (inside_recovered(addr, false)) continue;
            const Section* sec = bin->section_containing(addr);
            if (!sec || sec->executable || !sec->alloc || sec->type == 8) continue;
            const uint8_t* p = bin->vaddr_to_ptr(addr, kMinShortLen + 1);
            if (!p) continue;
            size_t avail = size_t(sec->addr + sec->size - addr);
            if (sec->offset < bin->image_size()) {
                const size_t file_left = bin->image_size() - size_t(sec->offset);
                if (addr - sec->addr >= file_left) continue;
                avail = std::min(avail, file_left - size_t(addr - sec->addr));
            } else {
                continue;
            }
            StringEvidence ev;
            if (!short_string_evidence(p, avail, addr == sec->addr, ev)) continue;
            RecoveredString rs;
            rs.addr = addr;
            rs.key = ev.key;
            rs.len = int(ev.len);
            rs.extent = ev.source_len ? ev.source_len : ev.len;
            rs.text = ev.text;
            rs.method = ev.method;
            char nm[40];
            snprintf(nm, sizeof(nm), "%s_%llx", (ev.key || !ev.method.empty()) ? "decrypted" : "str",
                     (unsigned long long)addr);
            rs.name = nm;
            recovered[addr] = rs;
        }

        // Referenced strings the section scan cannot claim: an
        // unterminated single-byte-XOR payload under the scan's 32-byte
        // floor, at an address code or a pointer table uses.  The
        // reference is the evidence that separates these from the packed
        // string-table runs the floor exists to reject.
        auto data_at = [&](uint64_t addr, const uint8_t*& ptr, size_t& avail,
                           const Section*& sec) -> bool {
            sec = bin->section_containing(addr);
            if (!sec || sec->executable || !sec->alloc || sec->type == 8) return false;
            // Loader metadata (.gnu.hash, .dynsym, .dynamic) is not a
            // payload or a key field, however its bytes decrypt.
            if (bin->format == BinFormat::ELF && sec->type != 1) return false;
            ptr = bin->vaddr_to_ptr(addr, 1);
            if (!ptr) return false;
            if (sec->offset >= bin->image_size()) return false;
            const size_t file_left = bin->image_size() - size_t(sec->offset);
            if (addr - sec->addr >= file_left) return false;
            avail = std::min<size_t>(size_t(sec->addr + sec->size - addr),
                                     file_left - size_t(addr - sec->addr));
            return avail > 0;
        };
        auto covered_by_string = [&](uint64_t addr) {
            if (recovered.count(addr)) return true;
            return inside_recovered(addr, true);
        };
        {
            size_t budget = 200000;
            for (uint64_t addr : string_refs) {
                if (past_deadline(ctl)) break;
                if (budget-- == 0) break;
                if (covered_by_string(addr)) continue;
                const uint8_t* ptr = nullptr;
                size_t avail = 0;
                const Section* sec = nullptr;
                if (!data_at(addr, ptr, avail, sec)) continue;
                StringEvidence ev;
                if (!referenced_string_evidence(ptr, avail, addr == sec->addr, ev))
                    continue;
                RecoveredString rs;
                rs.addr = addr + ev.offset;
                rs.key = ev.key;
                rs.len = int(ev.len);
            rs.extent = ev.source_len ? ev.source_len : ev.len;
                rs.text = ev.text;
                rs.method = ev.method;
                char nm[40];
                snprintf(nm, sizeof(nm), "%s_%llx", (ev.key || !ev.method.empty()) ? "decrypted" : "str",
                         (unsigned long long)rs.addr);
                rs.name = nm;
                recovered[rs.addr] = rs;
            }
        }

        // Repeating multi-byte XOR with the key itself in the image: try
        // key windows at referenced addresses against ciphertext at other
        // referenced addresses.  Neither side is guessed -- a key that is
        // not in the binary cannot be recovered this way, and the
        // evidence test (20+ prose bytes) cannot be satisfied by a wrong
        // pairing.  The pair budget bounds the quadratic search; both
        // candidate sets are restricted to non-text data first.
        {
            struct Cand { uint64_t addr; const uint8_t* ptr; size_t avail; bool at_start; };
            std::vector<Cand> cands;
            size_t examined = 0;
            for (uint64_t addr : string_refs) {
                if (past_deadline(ctl)) break;
                if (examined++ >= 4096) break;
                // Both sides must be unrecovered: a window already recovered
                // as a plain string is text, not ciphertext and not key
                // material (text-as-key over tables manufactures periodic
                // pseudo-prose).  Filter once here, not inside the pair
                // loop: on a normal binary almost every referenced address
                // is a plain string, so the in-loop check ran ~4096^2 map
                // lookups that the pair budget never counted -- measured
                // 41.6 s of single-threaded freeze at 50% on /bin/bash
                // (2348 functions), worse on larger binaries.
                if (covered_by_string(addr)) continue;
                const uint8_t* ptr = nullptr;
                size_t avail = 0;
                const Section* sec = nullptr;
                if (!data_at(addr, ptr, avail, sec) || avail < 20) continue;
                cands.push_back(Cand{addr, ptr, avail, addr == sec->addr});
            }
            size_t pair_budget = 300000;
            // Ciphertexts recovered by this loop itself: later candidates
            // inside one are covered, exactly as the old in-loop
            // covered_by_string check enforced.  Hits are rare, so a
            // linear scan of this list is free.
            std::vector<std::pair<uint64_t, uint64_t>> new_hits;
            auto inside_new_hit = [&](uint64_t addr) {
                for (const auto& [base, len] : new_hits)
                    if (addr >= base && addr < base + len) return true;
                return false;
            };
            for (const auto& ct : cands) {
                if (past_deadline(ctl)) break;
                if (inside_new_hit(ct.addr)) continue;
                bool done = false;
                for (const auto& kc : cands) {
                    if (done || pair_budget == 0) break;
                    if (kc.addr == ct.addr) continue;
                    if (inside_new_hit(kc.addr)) continue;
                    for (size_t klen = 2; klen <= 32 && klen <= kc.avail; ++klen) {
                        // Not pair_budget--: at 0 that wraps to SIZE_MAX,
                        // the kc-loop stop check never fires again, and
                        // the quadratic search runs unbounded -- the
                        // multi-minute freeze at 49-50% on large binaries.
                        if (pair_budget == 0) break;
                        --pair_budget;
                        std::string text;
                        int score = 0;
                        if (!multi_xor_evidence(ct.ptr, ct.avail, kc.ptr, klen,
                                                ct.at_start, text, score))
                            continue;
                        RecoveredString rs;
                        rs.addr = ct.addr;
                        rs.key = kc.ptr[0];
                        rs.xor_key.assign(kc.ptr, kc.ptr + klen);
                        rs.len = int(text.size());
                        rs.text = text;
                        char nm[40];
                        snprintf(nm, sizeof(nm), "decrypted_%llx",
                                 (unsigned long long)ct.addr);
                        rs.name = nm;
                        recovered[ct.addr] = rs;
                        new_hits.emplace_back(ct.addr, uint64_t(rs.len));
                        done = true;
                        break;
                    }
                }
            }
        }

        // --- AES key candidates ---------------------------------------------
        // A key is 16, 24 or 32 bytes of data that is random but *bounded*: a
        // field of the image, not the substance of it.  Three properties make
        // that checkable, and between them they stop the false positives the
        // old "distinct bytes and not printable" rule produced (it fired on
        // every 4 KiB blob, on a 320-byte blob, and twice on a build with no
        // AES in it at all):
        //
        //   * a key window is random and text is not: high entropy, few repeats,
        //     no run of four printable bytes, and not a table of small integers
        //     or of addresses (aes_key_evidence);
        //   * a key is not inside a random field.  In a blob, in a permutation
        //     table (an S-box) and in a compressed string table every offset of
        //     the neighbourhood looks like a key, so no offset in it is one;
        //   * a region that is random throughout is a blob, not a key.
        //
        // The pass walks the data each referenced address points at, not the
        // objects emitted below, because a key often sits inside a dump that
        // starts with text and is therefore reported as a string.
        {
            std::set<uint64_t> seen;
            // Regions already walked: touched addresses cluster (a string table
            // is referenced once per entry), and the same 4 KiB of .rodata must
            // not be scored once per reference.
            uint64_t skip_until = 0;
            // Known-plaintext verification budget.  Byte statistics cannot
            // separate a key inside random data from that data, so a dense or
            // unbounded cluster gets one stronger test: does this candidate
            // open nearby ciphertext to structured text?  Each attempt scans
            // +-4 KiB (~1-2 ms); the budget caps the worst case a random blob
            // can impose, and attempts are spent in address order.
            int verify_budget = 512;
            auto try_verify = [&](const uint8_t* kp, size_t klen,
                                  std::string& plain, size_t window = 4096,
                                  std::vector<std::string>* plains = nullptr) -> bool {
                if (verify_budget <= 0) return false;
                --verify_budget;
                // Every payload the key opens, not just the first block
                // that proves it: one key commonly seals several.
                std::vector<std::string> all =
                    aes_key_plaintexts(*bin, kp, klen, window);
                if (all.empty()) return false;
                plain = all.front();
                if (plains) *plains = std::move(all);
                return true;
            };
            // Referenced addresses first: a key array the code addresses
            // directly is the strongest candidate there is, and verifying it
            // before the cluster scan below means a random field elsewhere
            // cannot spend the whole budget before the real key is tried.
            for (uint64_t addr : touched) {
                if (past_deadline(ctl)) break;
                if (aes_hits.size() >= 16 || verify_budget <= 0) break;
                const Section* sec = bin->section_containing(addr);
                if (!sec || sec->executable || !sec->alloc || sec->type == 8) continue;
                const uint8_t* p = bin->vaddr_to_ptr(addr, 16);
                if (!p) continue;
                if (sec->offset >= bin->image_size()) continue;
                const size_t file_left = bin->image_size() - size_t(sec->offset);
                if (addr - sec->addr + 16 > file_left) continue;
                size_t avail = size_t(sec->addr + sec->size - addr);
                avail = std::min(avail, file_left - size_t(addr - sec->addr));
                for (size_t klen : {16u, 24u, 32u}) {
                    if (klen > avail) continue;
                    if (!aes_key_evidence(*bin, p, klen)) continue;
                    std::string plain;
                    std::vector<std::string> plains;
                    if (!try_verify(p, klen, plain, 4096, &plains)) continue;
                    AesKeyHit hit;
                    hit.addr = addr;
                    hit.klen = klen;
                    hit.bytes.assign(p, p + klen);
                    hit.verified = true;
                    hit.plaintext = plain;
                    hit.plaintexts = plains;
                    seen.insert(addr);
                    aes_hits.push_back(std::move(hit));
                    break;
                }
            }
            for (uint64_t addr : touched) {
                if (past_deadline(ctl)) break;
                if (aes_hits.size() >= 16) break;
                if (addr < skip_until) continue;
                const Section* sec = bin->section_containing(addr);
                if (!sec || sec->executable || !sec->alloc || sec->type == 8) continue;
                const uint8_t* p = bin->vaddr_to_ptr(addr, 1);
                if (!p) continue;
                if (sec->offset >= bin->image_size()) continue;
                const size_t file_left = bin->image_size() - size_t(sec->offset);
                if (addr - sec->addr >= file_left) continue;
                size_t avail = size_t(sec->addr + sec->size - addr);
                avail = std::min(avail, file_left - size_t(addr - sec->addr));
                avail = std::min<size_t>(avail, 4096);
                if (avail < 16) continue;
                skip_until = addr + avail;
                // Score every offset once; the neighbourhood tests below reuse
                // the answers instead of recomputing them 64 times.
                std::vector<uint8_t> keylike(avail, 0);
                std::vector<uint8_t> distinct(avail, 0);
                for (size_t o = 0; o + 16 <= avail; ++o) {
                    if (!aes_key_evidence(*bin, p + o, 16)) continue;
                    bool used[256] = {false};
                    size_t d = 0;
                    for (size_t i = 0; i < 16; ++i)
                        if (!used[p[o + i]]) { used[p[o + i]] = true; ++d; }
                    keylike[o] = 1;
                    distinct[o] = uint8_t(d);
                }
                // Data that decrypts to text under a single-byte key is
                // encrypted text, not a key: a window inside it is already
                // explained, and the string scan has said what it is.
                auto inside_encrypted_text = [&](uint64_t a) {
                    auto it = recovered.upper_bound(a);
                    if (it == recovered.begin()) return false;
                    --it;
                    return it->second.is_string && it->second.key != 0 &&
                           a < it->second.addr + uint64_t(it->second.len);
                };
                size_t off = 0;
                while (off + 16 <= avail && aes_hits.size() < 16) {
                    if (!keylike[off] || inside_encrypted_text(addr + off)) { ++off; continue; }
                    // How many windows of the neighbourhood look like a key?  A
                    // key is the only one of its kind; a random field is all of
                    // them.
                    const size_t lo = off >= 64 ? off - 64 : 0;
                    const size_t hi = std::min(avail - 16, off + 64);
                    size_t local = 0;
                    for (size_t o = lo; o <= hi; ++o) local += keylike[o];
                    if (local > 10) {
                        // Dense random neighbourhood: statistics cannot tell a
                        // key in here from the field around it, verification
                        // can.  Try the aligned keylike starts in the cluster
                        // (a key array is at least 8/16-aligned in practice);
                        // on failure skip the cluster instead of re-trying it
                        // at every offset.
                        bool rescued = false;
                        // AES-128 first across the whole cluster, then the
                        // longer keys; 4-byte alignment (a key array between
                        // other arrays is often only 4-aligned); ciphertext
                        // within 512 bytes for the rescue scan, which keeps
                        // each attempt sub-millisecond.
                        for (size_t klen : {16u, 24u, 32u}) {
                          for (size_t o = lo; o <= hi && !rescued; ++o) {
                            if (!keylike[o] || ((addr + o) % 4) != 0) continue;
                            if (inside_encrypted_text(addr + o)) continue;
                            {
                                if (o + klen > avail) continue;
                                if (klen > 16 && !aes_key_evidence(*bin, p + o, klen))
                                    continue;
                                std::string plain;
                                std::vector<std::string> plains;
                                if (!try_verify(p + o, klen, plain, 512, &plains)) continue;
                                if (!seen.count(addr + o)) {
                                    AesKeyHit hit;
                                    hit.addr = addr + o;
                                    hit.klen = klen;
                                    hit.bytes.assign(p + o, p + o + klen);
                                    hit.verified = true;
                                    hit.plaintext = plain;
                    hit.plaintexts = plains;
                                    seen.insert(hit.addr);
                                    aes_hits.push_back(std::move(hit));
                                }
                                rescued = true;
                                break;
                            }
                          }
                        }
                        off = hi + 1;
                        continue;
                    }
                    // The key is the most random-looking window of its cluster:
                    // a window shifted by a byte or two drags padding in and
                    // repeats values, a real key repeats almost none.
                    size_t best = off;
                    for (size_t o = lo; o <= hi; ++o)
                        if (keylike[o] && distinct[o] > distinct[best]) best = o;
                    // AES-192 and AES-256 keys are the same field, longer: take
                    // the longest length that still holds.
                    size_t klen = 16;
                    while (klen < 32 && best + klen + 8 <= avail &&
                           aes_key_evidence(*bin, p + best, klen + 8))
                        klen += 8;
                    // A key is also *delimited*: the equally sized window
                    // before it or the one after it must not be random too.  A
                    // random region has no field boundaries, so nothing in it
                    // can be called a field -- this is what separates a key in
                    // a dump from a random stretch of an obfuscated table.
                    {
                        const bool after_random =
                            best + 2 * klen <= avail &&
                            high_entropy_block(p + best + klen, klen);
                        const bool before_random =
                            best >= klen && high_entropy_block(p + best - klen, klen);
                        const bool bounded = avail == klen || !after_random ||
                                             (best >= klen && !before_random);
                        if (!bounded) {
                            // Random on both sides (ciphertext on one side and
                            // a random field on the other looks exactly like
                            // this): only known-plaintext verification can
                            // still identify the key.
                            std::string plain;
                            std::vector<std::string> plains;
                            bool ok = false;
                            for (size_t kl : {klen, size_t(16), size_t(24), size_t(32)}) {
                                if (best + kl > avail) continue;
                                if (kl != klen && !aes_key_evidence(*bin, p + best, kl))
                                    continue;
                                if (try_verify(p + best, kl, plain, 4096, &plains)) {
                                    klen = kl;
                                    ok = true;
                                    break;
                                }
                            }
                            if (!ok) {
                                ++off;
                                continue;
                            }
                            if (!seen.count(addr + best)) {
                                AesKeyHit hit;
                                hit.addr = addr + best;
                                hit.klen = klen;
                                hit.bytes.assign(p + best, p + best + klen);
                                hit.verified = true;
                                hit.plaintext = plain;
                    hit.plaintexts = plains;
                                seen.insert(hit.addr);
                                aes_hits.push_back(std::move(hit));
                            }
                            off = std::max(best + klen, off + 1);
                            continue;
                        }
                    }
                    if (!seen.count(addr + best)) {
                        AesKeyHit hit;
                        hit.addr = addr + best;
                        hit.klen = klen;
                        hit.bytes.assign(p + best, p + best + klen);
                        // A bounded statistical candidate stays a candidate,
                        // but when it also opens nearby ciphertext, say so
                        // and show the text: that is proof, not resemblance.
                        std::string plain;
                        std::vector<std::string> plains;
                        if (try_verify(p + best, klen, plain, 4096, &plains)) {
                            hit.verified = true;
                            hit.plaintext = plain;
                    hit.plaintexts = plains;
                        }
                        seen.insert(hit.addr);
                        aes_hits.push_back(std::move(hit));
                    }
                    // Never move backwards: the cluster may start before `off`,
                    // and re-testing it would not terminate.
                    off = std::max(best + klen, off + 1);
                }
            }
        }

        std::set<uint64_t> written_all;
        for (const auto& o : first)
            for (uint64_t w : o.written) written_all.insert(w);
        for (uint64_t addr : touched) {
            if (past_deadline(ctl)) break;
            if (recovered.count(addr)) continue;
            if (inside_recovered(addr, false)) continue;  // inside an emitted object
            // A dump starting inside an earlier dump is the same bytes
            // again: codegen already resolves an interior address to
            // container+delta, so a second overlapping copy (measured on
            // /bin/ls: 47 of 65 dumps, none of them ever referenced by
            // name, 169549 declared bytes) is pure duplication.  The
            // predecessor-only check above misses it whenever a recovered
            // string sits between the two dump starts, so scan back over
            // every object that could contain `addr` -- dumps are capped
            // at 4096 bytes below, which bounds the scan.
            bool inside_dump = false;
            for (auto it = recovered.upper_bound(addr); it != recovered.begin();) {
                --it;
                if (addr - it->first >= 4096) break;
                if (!it->second.is_string && it->second.len > 0 &&
                    addr < it->first + uint64_t(it->second.len)) {
                    inside_dump = true;
                    break;
                }
            }
            if (inside_dump) continue;
            const Section* sec = bin->section_containing(addr);
            if (!sec || sec->executable || !sec->alloc) continue;
            // Loader metadata (.dynsym, .dynstr, .rela.*, .dynamic, notes)
            // is not data the program indexes, however a coincidental
            // integer constant lands inside it -- the same rule data_at
            // applies above.  PROGBITS (1) and NOBITS/.bss (8) only.
            if (bin->format == BinFormat::ELF && sec->type != 1 && sec->type != 8)
                continue;
            const bool nobits = sec->type == 8;   // .bss: no file bytes, zero-filled
            const uint8_t* p = bin->vaddr_to_ptr(addr, 1);
            if (!p && !nobits) continue;
            size_t avail = size_t(sec->addr + sec->size - addr);
            if (!nobits) {
                if (sec->offset < bin->image_size()) {
                    const size_t file_left = bin->image_size() - size_t(sec->offset);
                    if (addr - sec->addr > file_left) continue;
                    avail = std::min(avail, file_left - size_t(addr - sec->addr));
                } else {
                    continue;
                }
            }
            avail = std::min<size_t>(avail, 4096);
            if (avail == 0) continue;
            RecoveredString rs;
            rs.addr = addr;
            rs.is_string = false;
            rs.writable = nobits || sec->writable;
            if (!rs.writable) {
                // Merged once (see written_all below): scanning every
                // function's written set for every dumped address was
                // O(addresses x functions) serial work between passes.
                auto wit = written_all.lower_bound(addr);
                if (wit != written_all.end() && *wit < addr + uint64_t(avail))
                    rs.writable = true;
            }
            rs.len = int(avail);
            if (nobits) rs.bytes.assign(avail, 0);
            else rs.bytes.assign(p, p + avail);
            char nm[40];
            snprintf(nm, sizeof(nm), "data_%llx", (unsigned long long)addr);
            rs.name = nm;
            for (const auto& hit : aes_hits)
                if (hit.addr >= addr && hit.addr + hit.klen <= addr + rs.len) {
                    rs.aes_bits = int(hit.klen * 8);
                    rs.aes_offset = size_t(hit.addr - addr);
                    break;
                }
            recovered[addr] = rs;
        }
    }

    // Drop recovered data that no reconstructed function ever addresses: it is
    // padding or an unrelated table, not a string the program uses.
    {
        std::set<uint64_t> touched;
        for (const auto& o : first)
            for (uint64_t a : o.referenced) touched.insert(a);
        // A pointer in the image to the string's start is use, exactly as
        // a code reference is (Cython string-table slots).
        for (uint64_t a : pointer_targets) touched.insert(a);
        for (auto it = recovered.begin(); it != recovered.end();) {
            // The string must be referenced *where it starts*: a hit anywhere in
            // a 512-byte region is not evidence that this text is the text the
            // code uses.  The first eight bytes are allowed because a decryption
            // loop may address the payload one field in.
            bool used = false;
            // Inside a referenced data region: a packed string/bytes
            // table is addressed by its base plus a length table, so its
            // entries have no reference of their own, yet they are the
            // data the code uses (Cython bytes literals).  The scan's
            // evidence tests have already vetted the claim itself.
            {
                auto pred = touched.upper_bound(it->second.addr);
                if (pred != touched.begin()) {
                    --pred;
                    if (it->second.addr - *pred < 8192) used = true;
                }
            }
            const uint64_t len = uint64_t(it->second.len);
            for (uint64_t a = it->second.addr; a < it->second.addr + std::min<uint64_t>(len, 8);
                 ++a)
                if (touched.count(a)) { used = true; break; }
            if (!used) it = recovered.erase(it);
            else ++it;
        }
    }

    // Pass 2: same parallel pass as pass 1, now with arities and the pruned
    // local-name set, continuing the same progress counter to 2 * candidates.
    // Functions that timed out in pass 1 are stubbed without retrying.
    // The deadline is re-checked here, not only before the inter-pass
    // phase: a stop/deadline landing during that phase used to let pass 2
    // stub every function and replace the completed pass-1 bodies with
    // stubs (measured on python3.12: 11687 stubs, no bodies). Past the
    // deadline, assembly runs on the pass-1 outcomes instead.
    if (past_deadline(ctl)) {
        out.stats.partial = true;
        ctl.deadline_hit = true;
        diag.warn("budget.overall_timeout",
                  "overall deadline reached during inter-pass analysis; "
                  "emitting the pass 1 functions completed so far");
        outcomes = first;
        progress_done.store(progress_total);
        if (opt.progress && !cands.empty())
            opt.progress(progress_total, progress_total);
    } else {
    if (stream.enabled) {
        // Rewrite the streamed file with the full prelude (recovered
        // data, globals, prototypes, externals from pass 1) so the
        // partial output during pass 2 is a near-complete translation
        // unit, then append pass-2 bodies as they finish.
        std::ostringstream prelude;
        prelude << stream_header("partial output: pass 2 in progress");
        emit_recovered(prelude, recovered, opt.annotate);
        std::set<std::string> globals;
        std::map<std::string, int> externals;
        for (const auto& o : first) {
            for (const auto& g : o.globals) globals.insert(g);
            for (const auto& [name, argc] : o.externals)
                externals[name] = std::max(externals[name], argc);
        }
        for (const auto& g : globals) prelude << g << "\n";
        if (!globals.empty()) prelude << "\n";
        for (const auto& o : first)
            if (!o.text.empty() && !o.report.signature.empty())
                prelude << o.report.signature << ";\n";
        prelude << "\n";
        for (const auto& [name, argc] : externals) {
            (void)argc;
            if (local_names.count(name) || is_intrinsic_helper(name)) continue;
            prelude << "extern uintptr_t " << name << "(uintptr_t, ...);\n";
        }
        prelude << "\n";
        stream.open_truncate(opt.output_file, prelude.str());
        ctl.stream = &stream;
    }
    {
        PassInputs in;
        in.bin = bin;
        in.name_by_addr = name_by_addr_shared;
        in.local_names = std::make_shared<const std::set<std::string>>(local_names);
        in.arities = std::make_shared<const std::map<std::string, int>>(arities);
        in.recovered =
            std::make_shared<const std::map<uint64_t, RecoveredString>>(recovered);
        in.stack_object_callees =
            std::make_shared<const std::set<std::string>>(stack_object_callees);
        in.reloc = reloc_index;
        in.opt = eff;
        ctl.skip_timed_out = ctl.timed_out;
        ctl.fallback = &first;
        run_function_pass(in, cands, outcomes, ctl, progress_done, progress_total);
        ctl.fallback = nullptr;
        if (ctl.deadline_hit) out.stats.partial = true;
    }
    }  // deadline not hit during inter-pass: pass 2 ran
    }  // if (!skip_pass2)

    // --- assemble the translation unit ------------------------------------
    std::set<std::string> headers = {"stdint.h", "stddef.h"};
    std::set<std::string> global_decls;
    for (auto& o : outcomes) {
        for (const auto& g : o.globals) global_decls.insert(g);
        for (const auto& d : o.diagnostics) {
            if (d.severity == Severity::Warning) ++out.stats.warnings;
            if (d.severity == Severity::Error) ++out.stats.errors;
        }
    }
    // External callees are collected by the code generator, which knows which
    // names are defined in this binary.
    std::map<std::string, int> externals;
    for (const auto& o : outcomes)
        for (const auto& [name, argc] : o.externals)
            externals[name] = std::max(externals[name], argc);
    // Instruction-level helpers are ours, not external symbols: they are emitted
    // as definitions below instead of being prototyped as unknown callees.
    std::string helper_text;
    for (auto it = externals.begin(); it != externals.end();) {
        if (!is_intrinsic_helper(it->first)) {
            ++it;
            continue;
        }
        if (const char* def = intrinsic_helper_definition(it->first)) helper_text += def;
        it = externals.erase(it);
    }

    std::ostringstream src;
    src << "/* Reconstructed by BINORYX (Binoryx Core) " << BINORYX_VERSION << "\n";
    src << " * input:  " << opt.input_file << "\n";
    src << " * format: " << out.format << ", architecture: " << out.arch << "\n";
    src << " * functions: " << outcomes.size() << "\n";
    src << " */\n\n";
    for (const auto& h : headers) src << "#include <" << h << ">\n";
    src << "\n";
    if (!dwarf_decls.empty()) src << dwarf_decls << "\n";
    if (!helper_text.empty()) {
        // Provenance/analysis comments are opt-in via --annotate; the
        // default output is just the reconstructed C.  Comments that carry
        // a recovery result (an XOR/AES key, a verified plaintext, an
        // incomplete reconstruction) are not provenance and stay either way.
        if (opt.annotate)
            src << "/* Semantic helpers for lifted instructions that no C operator\n"
                   " * expresses (SIMD lane arithmetic). Emitted only for the helpers this\n"
                   " * translation unit calls. */\n";
        // A lane helper expands to a handful of instructions and is called from
        // inside reconstructed loops, so it must not cost a call per use: the
        // output is routinely rebuilt without optimisation to be compared with
        // the original, and an un-inlined lane loop is two orders of magnitude
        // slower there than the vector instruction it replaces.
        src << "#if defined(__GNUC__) || defined(__clang__)\n"
               "#define BINORYX_LANE_HELPER static inline __attribute__((always_inline))\n"
               "#else\n"
               "#define BINORYX_LANE_HELPER static inline\n"
               "#endif\n";
        src << helper_text << "\n";
    }
    emit_recovered(src, recovered, opt.annotate);

    // A key is reported byte for byte, on its own line: a label on a 4 KiB dump
    // does not tell anyone what the key is, the bytes do.  Emitted whether or not
    // any string was recovered -- a key can sit in a binary with no text in it.
    if (!aes_hits.empty()) {
        if (opt.annotate)
            src << "/* AES key candidates: random, bounded fields the code refers to. */\n";
        for (const auto& hit : aes_hits) {
            src << "static const unsigned char aes_key_" << std::hex << hit.addr << std::dec
                << "[" << hit.klen << "] = {";
            for (size_t i = 0; i < hit.klen; ++i) {
                if (i) src << ",";
                if (i % 16 == 0) src << "\n    ";
                src << unsigned(hit.bytes[i]);
            }
            src << "\n};  /* AES-" << hit.klen * 8 << " key candidate, " << hit.klen
                << " bytes at 0x" << std::hex << hit.addr << std::dec;
            if (hit.verified) {
                const std::vector<std::string>& plains =
                    hit.plaintexts.empty()
                        ? std::vector<std::string>{hit.plaintext}
                        : hit.plaintexts;
                bool first_plain = true;
                for (const std::string& plain : plains) {
                    src << (first_plain
                                ? ", verified: decrypts nearby ciphertext to \""
                                : "; also decrypts nearby ciphertext to \"");
                    first_plain = false;
                    for (size_t ci = 0; ci < plain.size();) {
                        const unsigned char ch = (unsigned char)(plain[ci]);
                        if (ch >= 0x80) {
                            const size_t len = utf8_sequence_len(
                                reinterpret_cast<const uint8_t*>(plain.data()) +
                                    ci,
                                plain.size() - ci);
                            if (len > 1) {
                                src << plain.substr(ci, len);
                                ci += len;
                                continue;
                            }
                            ++ci;
                            continue;
                        }
                        if (ch == '"' || ch == '\\') src << '\\';
                        if (ch >= 0x20 && ch < 0x7f) {
                            src << char(ch);
                            if (ch == '*' && ci + 1 < plain.size() &&
                                plain[ci + 1] == '/')
                                src << ' ';
                        }
                        ++ci;
                    }
                    src << "\"";
                }
            }
            src << " */\n";
        }
        src << "\n";
    }

    // Fixed values the code uses, listed once so none of them is buried.
    // Pure analysis commentary -- every value already appears inline where
    // the code uses it -- so it is --annotate-only.
    if (opt.annotate) {
        std::map<uint64_t, int> merged;
        for (const auto& o : first)
            for (const auto& [val, n] : o.constants) merged[val] += n;
        if (!merged.empty()) {
            src << "/* Fixed values used by the code (value, uses). */\n";
            int shown = 0;
            for (const auto& [val, n] : merged) {
                if (shown++ >= 24) break;
                char line[80];
                snprintf(line, sizeof(line), "/*   0x%llx  x%d */\n", (unsigned long long)val, n);
                src << line;
            }
            src << "\n";
        }
    }
    if (!global_decls.empty()) {
        for (const auto& g : global_decls) src << g << "\n";
        src << "\n";
    }
    // Forward declarations keep mutual recursion compilable. The signature is
    // taken from the report, not from the first line of the body: an incomplete
    // function's body starts with a comment.
    for (const auto& o : outcomes) {
        if (o.text.empty() || o.report.signature.empty()) continue;
        src << o.report.signature << ";\n";
    }
    src << "\n";
    for (const auto& [name, argc] : externals) {
        // Every recovered value is an integer, so a uintptr_t prototype accepts
        // every call site without a cast at the boundary.
        src << "extern uintptr_t " << name << "(uintptr_t, ...);\n";
    }
    if (!externals.empty()) src << "\n";
    for (const auto& o : outcomes) {
        if (o.text.empty()) continue;
        src << o.text << "\n";
    }
    out.c_source = src.str();

    for (const auto& o : outcomes) {
        out.functions.push_back(o.report);
        out.stats.functions_total++;
        out.stats.instructions_total += o.report.instructions;
        out.stats.expressions_materialised +=
            size_t(std::max(0, o.report.materialised_expressions));
        out.stats.expressions_simplified +=
            size_t(std::max(0, o.report.simplified_expressions));
        if (o.report.budget_exceeded) out.stats.functions_budget_exceeded++;
        if (o.report.timed_out) out.stats.functions_timed_out++;
        if (o.report.complete) {
            out.stats.functions_complete++;
            out.stats.coverage += o.report.instructions;
        }
    }
    if (out.stats.instructions_total)
        out.stats.coverage /= double(out.stats.instructions_total);
    out.stats.mean_confidence =
        out.stats.functions_total
            ? double(out.stats.functions_complete) / double(out.stats.functions_total)
            : 0.0;

    for (const auto& d : diag.items()) out.diagnostics.push_back(d);
    for (const auto& o : outcomes)
        for (const auto& d : o.diagnostics) out.diagnostics.push_back(d);

    if (!opt.output_file.empty()) {
        // Canonical assembly replaces the streamed partial file.
        stream.close();
        std::ofstream f(opt.output_file, std::ios::binary | std::ios::trunc);
        if (!f) {
            out.ok = false;
            out.error_code = "io.write";
            out.error_message = "cannot write '" + opt.output_file + "'";
            return out;
        }
        f << out.c_source;
        f.flush();
        if (!f) {
            out.ok = false;
            out.error_code = "io.write";
            out.error_message = "failed writing '" + opt.output_file + "'";
            return out;
        }
    }

    auto t1 = std::chrono::steady_clock::now();
    out.stats.elapsed_ms =
        std::chrono::duration<double, std::milli>(t1 - t0).count();
    out.ok = !diag.has_errors();
    if (!out.ok) {
        out.error_code = "pipeline.errors";
        out.error_message = "one or more stages reported errors";
    }
    return out;
}

std::vector<CapabilityRow> capability_matrix() {
    return {
        {"ELF64 parsing", "yes", "yes"},
        {"ELF32 ARM parsing", "n/a", "n/a (arm32 A32+Thumb supported separately)"},
        {"PE32+ parsing", "yes (exports/imports/.pdata/relocations)", "n/a"},
        {"PE32 parsing", "yes (exports/imports/relocations; x86-32 lifting)", "n/a"},
        {"Mach-O parsing", "not implemented", "not implemented"},
        {"Instruction decoding", "Capstone (full)", "Capstone (full)"},
        {"Semantic lifting", "integer + scalar FP subset", "integer + scalar FP subset"},
        {"Integer arithmetic", "yes", "yes"},
        {"Multiply / divide", "yes", "yes"},
        {"Shifts / bitwise", "yes", "yes"},
        {"Conditional branches", "yes", "yes"},
        {"switch / jump tables", "yes (switch recovered; if/else fallback)", "yes (switch recovered; if/else fallback)"},
        {"Floating point", "partial (scalar FP via bit-pattern helpers; x87/varargs gaps)", "partial (scalar FP via bit-pattern helpers; NEON gaps)"},
        {"SIMD / vector", "partial (lane helpers for common SSE ops; vectorised loops are a named gap)", "partial (lane helpers; NEON-heavy code is a named gap)"},
        {"Stack frame recovery", "yes", "yes"},
        {"Parameter recovery", "yes (registers + stack)", "yes (registers + stack)"},
        {"Return value recovery", "yes", "yes"},
        {"Local variable recovery", "yes", "yes"},
        {"Global variable recovery", "yes (with initialisers)", "yes (with initialisers)"},
        {"Struct / array recovery", "partial (field/array/member recovery + DWARF types when present)", "partial (field/array/member recovery + DWARF types when present)"},
        {"C11 generation", "yes", "yes"},
        {"Differential execution testing", "yes", "compile-verified only"},
    };
}

}  // namespace binoryx
