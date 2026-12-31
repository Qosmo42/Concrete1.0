// BINORYX acceptance-harness probe.
// SPDX-License-Identifier: MIT
//
// Classifies every exported fx_* function of one binary on the two
// in-engine layers of the unified harness (see README.md):
//
//   * AST construction  — lift + SSA + bridge lowering produced a body
//     without truncation (the generate_c note is not a construction
//     fallback: bridge-truncation / no-body / lift failure);
//   * AST structuring   — the structurizer completed AND the HL-AST
//     body was accepted by generate_c (ast_emitted, no fallback).
//
// It also reports the DWARF facts the reader recovered (present,
// functions, typed vars/params/returns, type declarations, globals)
// so the harness can measure type recovery separately from behaviour.
//
// Output: one JSON object on stdout. Exit 0 unless the binary cannot
// be loaded at all. This program only *reads* through the public
// internal headers; it is not part of the shipped engine.

#include <cstdio>
#include <map>
#include <set>
#include <string>
#include <vector>

#include "binoryx/analysis/ssa.hpp"
#include "binoryx/binary/dwarf.hpp"
#include "binoryx/binary/loader.hpp"
#include "binoryx/cfg/structurize.hpp"
#include "binoryx/codegen/c_codegen.hpp"
#include "binoryx/lifter/lifter.hpp"
#include "binoryx/types/type_recovery.hpp"

using namespace binoryx;

namespace {

std::string json_escape(const std::string& s) {
    std::string out;
    for (char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (static_cast<unsigned char>(c) < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out += c;
                }
        }
    }
    return out;
}

bool starts_with(const std::string& s, const char* prefix) {
    return s.rfind(prefix, 0) == 0;
}

}  // namespace

int main(int argc, char** argv) {
    const bool dwarf_dump = argc >= 3 && std::string(argv[1]) == "--dwarf";
    if (argc < 2 || (dwarf_dump && argc < 3)) {
        std::fprintf(stderr, "usage: probe [--dwarf] <binary>\n");
        return 2;
    }
    DiagnosticSink diag;
    auto bin = load_binary(argv[dwarf_dump ? 2 : 1], diag);
    if (!bin) {
        std::printf("{\"load_ok\":false}\n");
        return 1;
    }

    // ---- DWARF facts -------------------------------------------------
    const DwarfInfo dwarf = read_dwarf(*bin);
    size_t dwarf_vars = 0, dwarf_vars_typed = 0, dwarf_params = 0,
           dwarf_params_typed = 0, dwarf_returns_typed = 0;
    for (const auto& [entry, fn] : dwarf.by_entry) {
        (void)entry;
        if (!fn.return_type.empty()) ++dwarf_returns_typed;
        for (const DwarfVarInfo& v : fn.vars) {
            ++dwarf_vars;
            if (!v.type.empty()) ++dwarf_vars_typed;
            if (v.is_param) {
                ++dwarf_params;
                if (!v.type.empty()) ++dwarf_params_typed;
            }
        }
    }
    size_t dwarf_globals_typed = 0;
    for (const DwarfVarInfo& g : dwarf.globals)
        if (!g.type.empty()) ++dwarf_globals_typed;

    if (dwarf_dump) {
        // Human-readable DWARF recovery dump: declarations exactly as
        // c_declarations() emits them, then per-function signatures and
        // globals. Used to eyeball/compile-check type recovery.
        std::printf("present=%d producer=%s language=%s\n",
                    dwarf.present ? 1 : 0, dwarf.producer.c_str(),
                    dwarf.language.c_str());
        std::printf("%s", dwarf.c_declarations().c_str());
        for (const auto& [entry, fn] : dwarf.by_entry) {
            std::printf("func %llx %s %s(", (unsigned long long)entry,
                        fn.return_type.c_str(), fn.name.c_str());
            bool first_param = true;
            for (const DwarfVarInfo& v : fn.vars) {
                if (!v.is_param) continue;
                std::printf("%s%s", first_param ? "" : ", ",
                            v.declaration.c_str());
                first_param = false;
            }
            std::printf("%s)\n", fn.is_variadic ? ", ..." : "");
            for (const DwarfVarInfo& v : fn.vars)
                if (!v.is_param)
                    std::printf("  local %s; /* fbreg=%lld size=%llu */\n",
                                v.declaration.c_str(), (long long)v.fbreg,
                                (unsigned long long)v.byte_size);
        }
        for (const DwarfVarInfo& g : dwarf.globals)
            std::printf("global %s; /* addr=%llx external=%d */\n",
                        g.declaration.c_str(), (unsigned long long)g.address,
                        g.is_external ? 1 : 0);
        return 0;
    }

    // ---- exported fx_* functions --------------------------------------
    struct Target {
        std::string name;
        uint64_t addr = 0;
        uint64_t limit = 0;
    };
    std::map<uint64_t, Target> by_addr;
    std::set<std::string> local_names;
    for (const Symbol& s : bin->symbols) {
        if (s.kind != SymbolKind::Function || !s.defined || s.value == 0)
            continue;
        local_names.insert(s.name);
        if (!starts_with(s.name, "fx_")) continue;
        Target t;
        t.name = s.name;
        t.addr = s.value;
        t.limit = s.size ? s.value + s.size : 0;
        by_addr.emplace(t.addr, t);
    }

    std::printf("{\"load_ok\":true,\"dwarf\":{\"present\":%s,"
                "\"functions\":%zu,\"vars\":%zu,\"vars_typed\":%zu,"
                "\"params\":%zu,\"params_typed\":%zu,\"returns_typed\":%zu,"
                "\"type_decls\":%zu,\"globals\":%zu,\"globals_typed\":%zu},"
                "\"functions\":[",
                dwarf.present ? "true" : "false", dwarf.by_entry.size(),
                dwarf_vars, dwarf_vars_typed, dwarf_params,
                dwarf_params_typed, dwarf_returns_typed, dwarf.types.size(),
                dwarf.globals.size(), dwarf_globals_typed);

    bool first = true;
    for (const auto& [addr, target] : by_addr) {
        DiagnosticSink fdiag;
        RawFunction raw;
        bool lifted = false;
        if (bin->arch == Arch::X86_64)
            lifted = lift_x86_64(*bin, addr, target.limit, target.name, raw, fdiag);
        else if (bin->arch == Arch::AArch64)
            lifted = lift_aarch64(*bin, addr, target.limit, target.name, raw, fdiag);
        else if (bin->arch == Arch::ARM32)
            lifted = lift_arm32(*bin, addr, target.limit, target.name, raw, fdiag);
        else if (bin->arch == Arch::X86_32)
            lifted = lift_x86_32(*bin, addr, target.limit, target.name, raw, fdiag);

        bool construction = false, structuring = false, ast_emitted = false,
             uses_goto = false;
        std::string construction_reason, structuring_reason;
        if (!lifted) {
            construction_reason = "lift-failed";
            structuring_reason = "lift-failed";
        } else {
            auto ssa = build_ssa(raw, fdiag);
            simplify_function(*ssa);
            recover_types(*ssa, *bin, fdiag);
            // Mirror the decompiler's name uniquification and callee
            // naming so the classification reflects the engine pipeline,
            // not probe simplifications.
            {
                std::set<std::string> used;
                auto claim = [&](Var& v) {
                    if (v.name.empty() || used.insert(v.name).second) return;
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
            for (auto& v : ssa->values) {
                if (v.op != Op::Call || v.target != kNoValue) continue;
                for (const Symbol& s : bin->symbols)
                    if (s.defined && s.value == v.extra &&
                        s.kind == SymbolKind::Function) {
                        v.name = s.name;
                        break;
                    }
            }
            StructuredFunction structured = structure(*ssa, fdiag);
            uses_goto = structured.uses_goto;
            CodegenOptions copt;
            copt.local_names = local_names;
            copt.function_name = target.name;
            FunctionText ft = generate_c(*ssa, structured, copt);
            ast_emitted = ft.ast_emitted;
            std::string fallback;
            for (const std::string& note : ft.notes)
                if (starts_with(note, "hl-ast-fallback:"))
                    fallback = note.substr(std::string("hl-ast-fallback:").size());
            // Construction failures are the bridge-level reasons; every
            // other fallback means the AST was built but structuring /
            // repair / validation rejected the body.
            if (fallback == "bridge-truncation" || fallback == "no-body") {
                construction = false;
                construction_reason = fallback;
            } else {
                construction = true;
            }
            if (!structured.complete) {
                structuring = false;
                structuring_reason = structured.note.empty()
                                         ? "structurizer-incomplete"
                                         : structured.note;
            } else if (!ast_emitted) {
                structuring = false;
                structuring_reason = fallback.empty() ? "ast-not-emitted" : fallback;
            } else {
                structuring = true;
            }
            if (!construction && structuring_reason.empty())
                structuring_reason = construction_reason;
        }

        std::printf("%s{\"name\":\"%s\",\"construction\":%s,"
                    "\"construction_reason\":\"%s\",\"structuring\":%s,"
                    "\"structuring_reason\":\"%s\",\"ast_emitted\":%s,"
                    "\"uses_goto\":%s}",
                    first ? "" : ",", json_escape(target.name).c_str(),
                    construction ? "true" : "false",
                    json_escape(construction_reason).c_str(),
                    structuring ? "true" : "false",
                    json_escape(structuring_reason).c_str(),
                    ast_emitted ? "true" : "false",
                    uses_goto ? "true" : "false");
        first = false;
    }
    std::printf("]}\n");
    return 0;
}
