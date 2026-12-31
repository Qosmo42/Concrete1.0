// BINORYX — format loader tests: ELF32 EM_386 / EM_ARM and PE32/PE32+ DLL.
// SPDX-License-Identifier: MIT
//
// Standalone (no framework): build against libbinoryx_core and pass fixture
// paths; each fixture is optional and skipped when absent.
//
// usage: format_elf32_pe_tests [elf32_x86] [elf32_x86_noshdr] [pe64_dll]
//                              [pe32_dll] [pe32_exe] [pe64_exe]
//
// The section-header-less ELF32 fixture is the sstrip shape (e_shoff /
// e_shnum / e_shstrndx zeroed): symbols, relocations, needed libraries and
// symbol versions must then come from PT_DYNAMIC alone.

#include <cstdio>
#include <cstring>
#include <string>

#include "binoryx/binary/loader.hpp"

namespace {
int g_pass = 0, g_fail = 0, g_skip = 0;
void check(bool cond, const std::string& what) {
    if (cond) {
        ++g_pass;
    } else {
        ++g_fail;
        std::printf("  FAIL %s\n", what.c_str());
    }
}
const binoryx::Symbol* find_sym(const binoryx::Binary& b, const char* name) {
    for (const auto& s : b.symbols)
        if (s.name == name) return &s;
    return nullptr;
}
bool has_diag(const binoryx::DiagnosticSink& d, const char* code) {
    for (const auto& i : d.items())
        if (i.code == code) return true;
    return false;
}
std::string diag_msg(const binoryx::DiagnosticSink& d, const char* code) {
    for (const auto& i : d.items())
        if (i.code == code) return i.message;
    return {};
}
}  // namespace

int main(int argc, char** argv) {
    using namespace binoryx;
    auto arg = [&](int i) -> const char* { return i < argc ? argv[i] : nullptr; };

    if (const char* p = arg(1)) {  // ELF32 x86 with section headers
        DiagnosticSink diag;
        auto bin = load_binary(p, diag);
        check(bin != nullptr, "elf32 x86 loads");
        if (bin) {
            check(bin->arch == Arch::X86_32 && !bin->is_64, "elf32 x86 arch tag");
            check(bin->machine == 3, "elf32 x86 EM_386");
            check(bin->entry != 0, "elf32 x86 entry");
            check(find_sym(*bin, "main") != nullptr, "elf32 x86 main symbol");
            check(find_sym(*bin, "fib") != nullptr, "elf32 x86 fib symbol");
            const Symbol* printf_sym = find_sym(*bin, "printf");
            check(printf_sym && !printf_sym->defined, "elf32 x86 printf import");
            check(printf_sym && printf_sym->version.rfind("GLIBC_", 0) == 0,
                  "elf32 x86 printf symbol version from DT_VERSYM");
            check(!bin->needed_libraries.empty() &&
                      bin->needed_libraries[0].find("libc") != std::string::npos,
                  "elf32 x86 DT_NEEDED libc");
            check(bin->bind_now, "elf32 x86 BIND_NOW");
            bool jump_slot = false;
            for (const auto& r : bin->relocations)
                if (r.has_symbol && r.symbol == "printf") jump_slot = true;
            check(jump_slot, "elf32 x86 printf JUMP_SLOT relocation named");
            const Section* text = bin->section_by_name(".text");
            check(text && text->executable, "elf32 x86 .text executable");
        }
    } else {
        ++g_skip;
    }

    if (const char* p = arg(2)) {  // ELF32 x86, section headers stripped
        DiagnosticSink diag;
        auto bin = load_binary(p, diag);
        check(bin != nullptr, "elf32 noshdr loads");
        if (bin) {
            check(bin->arch == Arch::X86_32, "elf32 noshdr arch tag");
            check(has_diag(diag, "elf32.dynamic_recovery"),
                  "elf32 noshdr PT_DYNAMIC recovery diagnostic");
            check(find_sym(*bin, "printf") != nullptr,
                  "elf32 noshdr printf recovered from PT_DYNAMIC");
            check(!bin->relocations.empty(),
                  "elf32 noshdr relocations recovered from PT_DYNAMIC");
            check(!bin->needed_libraries.empty(), "elf32 noshdr DT_NEEDED recovered");
            const Symbol* printf_sym = find_sym(*bin, "printf");
            check(printf_sym && printf_sym->version.rfind("GLIBC_", 0) == 0,
                  "elf32 noshdr printf version recovered");
        }
    } else {
        ++g_skip;
    }

    for (int i = 3; i <= 4; ++i) {  // PE32+ DLL, then PE32 DLL
        const char* p = arg(i);
        if (!p) {
            ++g_skip;
            continue;
        }
        DiagnosticSink diag;
        auto bin = load_binary(p, diag);
        check(bin != nullptr, i == 3 ? "pe64 dll loads" : "pe32 dll loads");
        if (!bin) continue;
        check(bin->format == BinFormat::PE, "pe dll format");
        check(bin->arch == (i == 3 ? Arch::X86_64 : Arch::X86_32), "pe dll arch");
        check(diag_msg(diag, "pe.loaded").find(" DLL") != std::string::npos,
              "pe dll reported as DLL");
        for (const char* name : {"add2", "fib", "clamp_sum", "use_helper"}) {
            const Symbol* s = find_sym(*bin, name);
            check(s && s->defined && s->kind == SymbolKind::Function,
                  std::string("pe dll export ") + name);
            check(s && s->size > 0, std::string("pe dll export size bounded ") + name);
        }
        check(find_sym(*bin, "DllEntryPoint") != nullptr, "pe dll entry named");
    }

    for (int i = 5; i <= 6; ++i) {  // PE32 EXE, then PE32+ EXE (CRT scale)
        const char* p = arg(i);
        if (!p) {
            ++g_skip;
            continue;
        }
        DiagnosticSink diag;
        auto bin = load_binary(p, diag);
        check(bin != nullptr, i == 5 ? "pe32 exe loads" : "pe64 exe loads");
        if (!bin) continue;
        size_t funcs = 0, sized = 0;
        for (const auto& s : bin->symbols)
            if (s.defined && s.kind == SymbolKind::Function) {
                ++funcs;
                if (s.size) ++sized;
            }
        check(funcs > 100, "pe exe function seeds at CRT scale");
        check(sized == funcs, "pe exe every function seed size-bounded");
    }

    std::printf("format_elf32_pe_tests: %d passed, %d failed, %d skipped\n", g_pass,
                g_fail, g_skip);
    return g_fail ? 1 : 0;
}
