// BINORYX — ELF32 loader (EM_ARM armv7 A32/Thumb, EM_386 x86-32).
// SPDX-License-Identifier: MIT
//
// The ELF64 loader rejects ELF32 outright; this is the narrow, explicit
// exception for EM_ARM, which is what `zig cc -target arm-linux-gnueabihf`
// and Android armeabi-v7a produce, and for EM_386, which is what
// `gcc -m32` / `zig cc -target x86-linux-gnu|musl` produce. The ELF32
// container layout is identical for both; only the Arch tag (and therefore
// the decoder/lifter the pipeline selects: lift_arm32 vs lift_x86_32) and
// the ARM EABI diagnostic differ. Same contract as the other loaders:
// bounded tables, no out-of-bounds reads, symbols/relocations in the shared
// Binary shape. ARM function symbol values keep bit 0 set for Thumb code,
// as the ELF ARM ABI encodes it; the decoder and lifter interpret that bit.
// The file/function name predates the EM_386 route and is kept because the
// declaration lives in loader.hpp.
//
// PT_DYNAMIC recovery (needed libraries, dynamic symbols/relocations and
// symbol versions when section headers are absent) and PT_NOTE build-id /
// ABI-tag parsing mirror the ELF64 loader. Limits, by name: little-endian
// only, no DWARF32 parsing (the sections are listed, .debug_info presence
// is flagged), REL/RELA relocations are recorded but not applied.

#include "binoryx/binary/loader.hpp"

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <map>
#include <string>
#include <vector>

#include "binoryx/architecture/arch.hpp"

namespace binoryx {
namespace {

constexpr uint32_t SHT_SYMTAB = 2, SHT_STRTAB = 3, SHT_RELA = 4, SHT_REL = 9,
                   SHT_DYNSYM = 11;
constexpr uint32_t SHF_WRITE = 1, SHF_ALLOC = 2, SHF_EXECINSTR = 4;
constexpr size_t kMaxSections = 1u << 20;
constexpr size_t kMaxSymbols = 4u << 20;
constexpr size_t kMaxRelocations = 16u << 20;

bool in_range(uint64_t off, uint64_t len, uint64_t size) {
    return off <= size && len <= size - off;
}

}  // namespace

std::unique_ptr<Binary> load_elf32_arm_binary(const std::string& path, Image image,
                                              DiagnosticSink& diag) {
    auto bin = std::make_unique<Binary>();
    bin->path = path;
    bin->format = BinFormat::ELF;
    bin->arch = Arch::ARM32;  // corrected below once e_machine is read
    bin->is_64 = false;
    bin->is_little = true;
    bin->set_image(std::move(image));
    set_x86_64_windows_abi(false);
    const uint8_t* base = bin->image_data();
    const uint64_t size = uint64_t(bin->image_size());
    auto u16 = [&](uint64_t off) {
        uint16_t v = 0;
        if (in_range(off, 2, size)) std::memcpy(&v, base + off, 2);
        return v;
    };
    auto u32 = [&](uint64_t off) {
        uint32_t v = 0;
        if (in_range(off, 4, size)) std::memcpy(&v, base + off, 4);
        return v;
    };

    if (size < 52) {
        diag.error("elf32.truncated", "file shorter than an ELF32 header");
        return nullptr;
    }
    // Caller (load_binary) has verified class/data/machine; re-check cheaply.
    const uint16_t machine = u16(18);
    if (base[4] != 1 || base[5] != 1 ||
        (machine != 40 /* EM_ARM */ && machine != 3 /* EM_386 */)) {
        diag.error("elf32.machine",
                   "not a little-endian ELF32 EM_ARM or EM_386 image");
        return nullptr;
    }
    bin->machine = machine;
    bin->arch = machine == 40 ? Arch::ARM32 : Arch::X86_32;
    bin->pie = u16(16) == 3;  // ET_DYN
    bin->entry = u32(24);
    const uint32_t phoff = u32(28);
    const uint32_t shoff = u32(32);
    const uint32_t e_flags = u32(36);
    const uint16_t phentsize = u16(42);
    uint32_t phnum = u16(44);
    // PN_XNUM: the real program-header count lives in section header 0's
    // sh_info when e_phnum is saturated (same extended numbering as ELF64).
    if (phnum == 0xffff && shoff && u16(46) == 40 && in_range(shoff, 40, size))
        phnum = u32(shoff + 28);
    const uint16_t shentsize = u16(46);
    uint32_t shnum = u16(48);
    uint32_t shstrndx = u16(50);
    if (machine == 40)
        diag.info("elf32.eabi", "ELF32 ARM, EABI version " +
                                    std::to_string((e_flags >> 24) & 0xff) +
                                    ((e_flags & 0x400) ? ", hard-float ABI" : ", soft-float ABI"));
    else
        diag.info("elf32.machine", "ELF32 x86-32 (EM_386)");

    // Extended section numbering lives in section header 0, as in ELF64.
    if (shoff && shentsize == 40 && in_range(shoff, 40, size)) {
        if (shnum == 0) shnum = u32(shoff + 20);        // sh_size of header 0
        if (shstrndx == 0xffff) shstrndx = u32(shoff + 24);  // sh_link of header 0
    }
    if (shnum > kMaxSections) {
        diag.warn("elf32.section_count", "section count exceeds the supported maximum; truncating");
        shnum = uint32_t(kMaxSections);
    }
    if (shoff && shentsize == 40) {
        const uint64_t fits = (size - std::min<uint64_t>(shoff, size)) / 40;
        if (shnum > fits) {
            diag.warn("elf32.shdrs_truncated", "section header table is truncated");
            shnum = uint32_t(fits);
        }
    } else {
        shnum = 0;
        diag.warn("elf32.no_shdrs", "section headers missing; falling back to segments");
    }
    struct Shdr { uint32_t name, type, flags, addr, offset, size, link, info, align, entsize; };
    auto sh_at = [&](uint32_t i) {
        const uint64_t at = uint64_t(shoff) + uint64_t(i) * 40;
        return Shdr{u32(at), u32(at + 4), u32(at + 8), u32(at + 12), u32(at + 16),
                    u32(at + 20), u32(at + 24), u32(at + 28), u32(at + 32), u32(at + 36)};
    };

    if (phoff && phnum && phentsize == 32 && in_range(phoff, uint64_t(phnum) * 32, size)) {
        for (uint32_t i = 0; i < phnum; ++i) {
            const uint64_t at = uint64_t(phoff) + uint64_t(i) * 32;
            Segment s;
            s.type = u32(at);
            s.offset = u32(at + 4);
            s.vaddr = u32(at + 8);
            s.filesz = u32(at + 16);
            s.memsz = u32(at + 20);
            s.flags = u32(at + 24);
            bin->segments.push_back(s);
            if (s.type == 1 && (bin->image_base == 0 || s.vaddr < bin->image_base))
                bin->image_base = s.vaddr;
        }
    }

    auto strtab_of = [&](uint32_t idx) -> std::pair<const char*, size_t> {
        if (idx >= shnum) return {nullptr, 0};
        const Shdr s = sh_at(idx);
        if (s.type != SHT_STRTAB || !in_range(s.offset, s.size, size)) return {nullptr, 0};
        return {reinterpret_cast<const char*>(base + s.offset), s.size};
    };
    auto str_at = [](const char* tab, size_t n, uint32_t off) -> std::string {
        if (!tab || off >= n) return {};
        return std::string(tab + off, strnlen(tab + off, n - off));
    };

    const auto [shstr, shstr_n] = strtab_of(shstrndx);
    for (uint32_t i = 0; i < shnum; ++i) {
        const Shdr s = sh_at(i);
        Section sec;
        sec.name = str_at(shstr, shstr_n, s.name);
        sec.type = s.type;
        sec.flags = s.flags;
        sec.addr = s.addr;
        sec.offset = s.offset;
        sec.size = s.size;
        sec.alloc = (s.flags & SHF_ALLOC) != 0;
        sec.writable = (s.flags & SHF_WRITE) != 0;
        sec.executable = (s.flags & SHF_EXECINSTR) != 0;
        bin->sections.push_back(sec);
        if (sec.name == ".debug_info" || sec.name == ".zdebug_info")
            bin->has_debug_info = true;
    }

    // Section-header-less images still have PT_LOAD segments; downstream
    // stages key executable/data ranges off sections, so materialise one
    // synthetic section per PT_LOAD (flags from p_flags: X=1, W=2, R=4)
    // instead of leaving the image section-less and undiscoverable.
    if (bin->sections.empty()) {
        int idx = 0;
        for (const auto& p : bin->segments) {
            if (p.type != 1 || !p.filesz) continue;
            Section sec;
            sec.name = "load" + std::to_string(idx++);
            sec.type = 1;  // SHT_PROGBITS shape
            sec.flags = SHF_ALLOC | ((p.flags & 2) ? SHF_WRITE : 0) |
                        ((p.flags & 1) ? SHF_EXECINSTR : 0);
            sec.addr = p.vaddr;
            sec.offset = p.offset;
            sec.size = p.filesz;
            sec.alloc = true;
            sec.writable = (p.flags & 2) != 0;
            sec.executable = (p.flags & 1) != 0;
            bin->sections.push_back(sec);
        }
        if (!bin->sections.empty())
            diag.info("elf32.segment_sections",
                      "synthesised " + std::to_string(bin->sections.size()) +
                          " sections from PT_LOAD segments (no section headers)");
    }

    // (position in bin->symbols, index in .dynsym) for DT_VERSYM attachment.
    std::vector<std::pair<size_t, size_t>> dynsym_positions;
    for (uint32_t si = 0; si < shnum; ++si) {
        const Shdr sh = sh_at(si);
        if (sh.type != SHT_SYMTAB && sh.type != SHT_DYNSYM) continue;
        if (sh.entsize != 16 || !in_range(sh.offset, sh.size, size)) continue;
        size_t count = sh.size / 16;
        if (count > kMaxSymbols) {
            diag.warn("elf32.symbol_count", "symbol count exceeds the supported maximum; truncating");
            count = kMaxSymbols;
        }
        bin->symbols.reserve(bin->symbols.size() + count);
        const auto [strtab, strn] = strtab_of(sh.link);
        for (size_t k = 1; k < count; ++k) {
            const uint64_t at = uint64_t(sh.offset) + k * 16;
            Symbol sym;
            sym.name = str_at(strtab, strn, u32(at));
            sym.value = u32(at + 4);  // bit 0 set => Thumb function
            sym.size = u32(at + 8);
            const uint8_t info = base[at + 12];
            sym.shndx = u16(at + 14);
            sym.defined = sym.shndx != 0;
            sym.source = sh.type == SHT_DYNSYM ? SymbolSource::Dynamic : SymbolSource::Static;
            const uint8_t bind = info >> 4, type = info & 0xf;
            sym.global = bind == 1 || bind == 2;
            sym.weak = bind == 2;
            sym.visibility = base[at + 13] & 0x3;  // st_other
            sym.ifunc = type == 10;                // STT_GNU_IFUNC
            switch (type) {
                case 1: sym.kind = SymbolKind::Object; break;
                case 2: case 10: sym.kind = SymbolKind::Function; break;
                case 3: sym.kind = SymbolKind::Section; break;
                case 4: sym.kind = SymbolKind::File; break;
                case 6: sym.kind = SymbolKind::Tls; break;
                default: sym.kind = SymbolKind::Unknown; break;
            }
            // $a/$t/$d mapping symbols mark instruction-set regions; they are
            // not functions and must not become candidates.
            if (!sym.name.empty() && sym.name[0] != '$') {
                if (sh.type == SHT_DYNSYM)
                    dynsym_positions.emplace_back(bin->symbols.size(), k);
                bin->symbols.push_back(sym);
            }
        }
        if (sh.type == SHT_SYMTAB) bin->has_symbols = true;
    }
    for (const auto& s : bin->symbols)
        if (!s.defined && s.source == SymbolSource::Dynamic && !s.name.empty())
            bin->has_symbols = true;

    for (uint32_t si = 0; si < shnum; ++si) {
        const Shdr sh = sh_at(si);
        if (sh.type != SHT_REL && sh.type != SHT_RELA) continue;
        const bool rela = sh.type == SHT_RELA;
        const uint32_t entsz = rela ? 12 : 8;
        if (sh.entsize != entsz || !in_range(sh.offset, sh.size, size)) continue;
        size_t n = sh.size / entsz;
        if (bin->relocations.size() + n > kMaxRelocations) {
            diag.warn("elf32.relocation_count",
                      "relocation count exceeds the supported maximum; truncating");
            if (bin->relocations.size() >= kMaxRelocations) continue;
            n = kMaxRelocations - bin->relocations.size();
        }
        // Linked symbol table, for naming.
        const Shdr symsh = sh.link < shnum ? sh_at(sh.link) : Shdr{};
        const auto [strtab, strn] = strtab_of(symsh.link);
        const size_t nsyms = (symsh.entsize == 16 && in_range(symsh.offset, symsh.size, size))
                                 ? symsh.size / 16 : 0;
        for (size_t k = 0; k < n; ++k) {
            const uint64_t at = uint64_t(sh.offset) + k * entsz;
            Relocation rel;
            rel.offset = u32(at);
            const uint32_t info = u32(at + 4);
            rel.type = info & 0xff;  // ELF32_R_TYPE
            if (rela) {
                // Sign-extend: a negative addend zero-extended would read
                // as a huge positive offset downstream.
                rel.addend = uint64_t(int64_t(int32_t(u32(at + 8))));
            } else if (const uint8_t* p = bin->vaddr_to_ptr(rel.offset, 4)) {
                // REL stores the addend in the slot itself; surface it so
                // consumers see one representation (as the ELF64 loader).
                uint32_t v = 0;
                std::memcpy(&v, p, 4);
                rel.addend = v;
            }
            const uint32_t symidx = info >> 8;  // ELF32_R_SYM
            if (symidx && symidx < nsyms) {
                const uint64_t sat = uint64_t(symsh.offset) + uint64_t(symidx) * 16;
                rel.has_symbol = true;
                rel.symbol = str_at(strtab, strn, u32(sat));
                if (rel.symbol.empty() && u16(sat + 14) != 0) {
                    // Unnamed defined symbol (typically a section symbol):
                    // encode its value so the target resolves exactly.
                    char buf[32];
                    std::snprintf(buf, sizeof(buf), "@addr_%llx",
                                  (unsigned long long)u32(sat + 4));
                    rel.symbol = buf;
                } else if (rel.symbol.empty()) {
                    rel.symbol = "@local_" + std::to_string(symidx);
                }
            }
            bin->relocations.push_back(rel);
        }
    }

    // --- PT_DYNAMIC + PT_NOTE: sectionless recovery, needed libs, notes ---
    // Parity with the ELF64 loader: when section headers were stripped
    // (sstrip shape) the dynamic segment is the only source of symbols and
    // relocations, and DT_NEEDED/SONAME/RUNPATH, symbol versions and the
    // build-id note are facts the pipeline reports regardless of sections.
    {
        auto v2o = [&](uint64_t vaddr, uint64_t len) -> int64_t {
            for (const auto& p : bin->segments) {
                if (p.type != 1 || vaddr < p.vaddr) continue;  // PT_LOAD
                const uint64_t delta = vaddr - p.vaddr;
                if (delta > p.filesz || len > p.filesz - delta) continue;
                const uint64_t off = p.offset + delta;
                if (in_range(off, len, size)) return int64_t(off);
            }
            return -1;
        };
        struct Dyn {
            uint32_t needed_off[64];
            size_t n_needed = 0;
            int64_t soname_off = -1, runpath_off = -1, rpath_off = -1;
            uint32_t strtab = 0, strsz = 0, symtab = 0, hash = 0, gnu_hash = 0;
            uint32_t rela = 0, relasz = 0, rel = 0, relsz = 0;
            uint32_t jmprel = 0, pltrelsz = 0, pltrel = 0;
            uint32_t init_array = 0, init_arraysz = 0;
            uint32_t fini_array = 0, fini_arraysz = 0;
            uint32_t versym = 0, verneed = 0, verneednum = 0;
            uint32_t verdef = 0, verdefnum = 0;
            uint32_t flags = 0, flags_1 = 0;
            bool bind_now = false;
        } dyn;
        bool have_dynamic = false;
        for (const auto& p : bin->segments) {
            if (p.type != 2) continue;  // PT_DYNAMIC
            if (!in_range(p.offset, p.filesz, size)) continue;
            have_dynamic = true;
            for (uint64_t off = p.offset; off + 8 <= p.offset + p.filesz; off += 8) {
                const int32_t tag = int32_t(u32(off));
                const uint32_t val = u32(off + 4);
                if (tag == 0) break;  // DT_NULL
                switch (tag) {
                    case 1: if (dyn.n_needed < 64) dyn.needed_off[dyn.n_needed++] = val; break;
                    case 14: dyn.soname_off = val; break;
                    case 5: dyn.strtab = val; break;
                    case 10: dyn.strsz = val; break;
                    case 6: dyn.symtab = val; break;
                    case 4: dyn.hash = val; break;
                    case int32_t(0x6ffffef5): dyn.gnu_hash = val; break;
                    case 7: dyn.rela = val; break;
                    case 8: dyn.relasz = val; break;
                    case 17: dyn.rel = val; break;
                    case 18: dyn.relsz = val; break;
                    case 23: dyn.jmprel = val; break;
                    case 2: dyn.pltrelsz = val; break;
                    case 20: dyn.pltrel = val; break;
                    case 25: dyn.init_array = val; break;
                    case 27: dyn.init_arraysz = val; break;
                    case 26: dyn.fini_array = val; break;
                    case 28: dyn.fini_arraysz = val; break;
                    case int32_t(0x6ffffff0): dyn.versym = val; break;
                    case int32_t(0x6ffffffe): dyn.verneed = val; break;
                    case int32_t(0x6fffffff): dyn.verneednum = val; break;
                    case int32_t(0x6ffffffc): dyn.verdef = val; break;
                    case int32_t(0x6ffffffd): dyn.verdefnum = val; break;
                    case 29: dyn.runpath_off = val; break;
                    case 15: dyn.rpath_off = val; break;
                    case 30: dyn.flags = val; break;
                    case int32_t(0x6ffffffb): dyn.flags_1 = val; break;
                    case 24: dyn.bind_now = true; break;
                    default: break;
                }
            }
            break;
        }
        if (have_dynamic) {
            const int64_t str_off = dyn.strtab ? v2o(dyn.strtab, 1) : -1;
            const char* dstr = str_off >= 0
                                   ? reinterpret_cast<const char*>(base + str_off) : nullptr;
            const size_t dstr_n = dstr ? size_t(std::min<uint64_t>(
                                             dyn.strsz ? dyn.strsz : size - uint64_t(str_off),
                                             size - uint64_t(str_off))) : 0;
            for (size_t i = 0; i < dyn.n_needed; ++i) {
                std::string lib = str_at(dstr, dstr_n, dyn.needed_off[i]);
                if (!lib.empty()) bin->needed_libraries.push_back(lib);
            }
            if (dyn.soname_off >= 0) bin->soname = str_at(dstr, dstr_n, uint32_t(dyn.soname_off));
            if (dyn.runpath_off >= 0) bin->runpath = str_at(dstr, dstr_n, uint32_t(dyn.runpath_off));
            if (dyn.rpath_off >= 0) bin->rpath = str_at(dstr, dstr_n, uint32_t(dyn.rpath_off));
            bin->dynamic_flags = dyn.flags;
            bin->dynamic_flags_1 = dyn.flags_1;
            bin->bind_now = dyn.bind_now || (dyn.flags & 0x8) || (dyn.flags_1 & 0x1);

            // Dynamic symbol count: DT_HASH nchain, else DT_GNU_HASH walk
            // (ELF32 bloom words are 4 bytes, unlike ELF64's 8).
            size_t dynsym_count = 0;
            if (dyn.hash) {
                const int64_t ho = v2o(dyn.hash, 8);
                if (ho >= 0) dynsym_count = u32(uint64_t(ho) + 4);
            }
            if (!dynsym_count && dyn.gnu_hash) {
                const int64_t go = v2o(dyn.gnu_hash, 16);
                if (go >= 0) {
                    const uint32_t nbuckets = u32(uint64_t(go));
                    const uint32_t symoffset = u32(uint64_t(go) + 4);
                    const uint32_t bloom_size = u32(uint64_t(go) + 8);
                    const uint64_t buckets = uint64_t(go) + 16 + uint64_t(bloom_size) * 4;
                    uint32_t max_sym = 0;
                    if (nbuckets <= kMaxSymbols && in_range(buckets, uint64_t(nbuckets) * 4, size))
                        for (uint32_t i = 0; i < nbuckets; ++i)
                            max_sym = std::max(max_sym, u32(buckets + uint64_t(i) * 4));
                    if (max_sym >= symoffset && max_sym > 0) {
                        const uint64_t chain = buckets + uint64_t(nbuckets) * 4;
                        size_t sym = max_sym;
                        while (sym < kMaxSymbols) {
                            const uint64_t at = chain + uint64_t(sym - symoffset) * 4;
                            if (!in_range(at, 4, size)) break;
                            ++sym;
                            if (u32(at) & 1) break;
                        }
                        dynsym_count = sym;
                    } else {
                        dynsym_count = symoffset;
                    }
                }
            }
            if (dynsym_count > kMaxSymbols) dynsym_count = kMaxSymbols;
            const int64_t sym_off = dyn.symtab ? v2o(dyn.symtab, 16) : -1;
            const bool have_dynsym = sym_off >= 0 && dynsym_count > 0 &&
                                     in_range(uint64_t(sym_off), dynsym_count * 16, size);
            auto dyn_sym = [&](size_t k, Symbol& sym) {
                const uint64_t at = uint64_t(sym_off) + k * 16;
                sym.name = str_at(dstr, dstr_n, u32(at));
                sym.value = u32(at + 4);
                sym.size = u32(at + 8);
                const uint8_t info = base[at + 12];
                sym.shndx = u16(at + 14);
                sym.defined = sym.shndx != 0;
                sym.source = SymbolSource::Dynamic;
                const uint8_t bind = info >> 4, type = info & 0xf;
                sym.global = bind == 1 || bind == 2;
                sym.weak = bind == 2;
                sym.visibility = base[at + 13] & 0x3;
                sym.ifunc = type == 10;
                switch (type) {
                    case 1: sym.kind = SymbolKind::Object; break;
                    case 2: case 10: sym.kind = SymbolKind::Function; break;
                    case 3: sym.kind = SymbolKind::Section; break;
                    case 4: sym.kind = SymbolKind::File; break;
                    case 6: sym.kind = SymbolKind::Tls; break;
                    default: sym.kind = SymbolKind::Unknown; break;
                }
            };
            bool have_dynamic_symbols = false;
            for (const auto& s : bin->symbols)
                if (s.source == SymbolSource::Dynamic) have_dynamic_symbols = true;
            size_t recovered_syms = 0, recovered_relocs = 0;
            if (!have_dynamic_symbols && have_dynsym) {
                for (size_t k = 1; k < dynsym_count; ++k) {
                    Symbol sym;
                    dyn_sym(k, sym);
                    if (sym.name.empty() || sym.name[0] == '$') continue;
                    dynsym_positions.emplace_back(bin->symbols.size(), k);
                    bin->symbols.push_back(sym);
                    ++recovered_syms;
                }
                if (recovered_syms) bin->has_symbols = true;
            }
            if (bin->relocations.empty()) {
                struct Range { uint32_t addr, bytes; bool rela; };
                const Range ranges[] = {{dyn.rela, dyn.relasz, true},
                                        {dyn.rel, dyn.relsz, false},
                                        {dyn.jmprel, dyn.pltrelsz, dyn.pltrel == 7}};
                for (const auto& rg : ranges) {
                    if (!rg.addr || !rg.bytes) continue;
                    if (rg.addr == dyn.jmprel && dyn.jmprel &&
                        ((dyn.rela && rg.addr >= dyn.rela && rg.addr < dyn.rela + dyn.relasz) ||
                         (dyn.rel && rg.addr >= dyn.rel && rg.addr < dyn.rel + dyn.relsz)))
                        continue;
                    const size_t entsz = rg.rela ? 12 : 8;
                    const int64_t ro = v2o(rg.addr, entsz);
                    if (ro < 0 || !in_range(uint64_t(ro), rg.bytes, size)) continue;
                    size_t n = rg.bytes / entsz;
                    if (bin->relocations.size() + n > kMaxRelocations)
                        n = kMaxRelocations - bin->relocations.size();
                    for (size_t k = 0; k < n; ++k) {
                        const uint64_t at = uint64_t(ro) + k * entsz;
                        Relocation rel;
                        rel.offset = u32(at);
                        const uint32_t info = u32(at + 4);
                        rel.type = info & 0xff;
                        if (rg.rela) rel.addend = uint64_t(int64_t(int32_t(u32(at + 8))));
                        else if (const uint8_t* p = bin->vaddr_to_ptr(rel.offset, 4)) {
                            uint32_t v = 0;
                            std::memcpy(&v, p, 4);
                            rel.addend = v;
                        }
                        const uint32_t symidx = info >> 8;
                        if (symidx && have_dynsym && symidx < dynsym_count) {
                            Symbol s;
                            dyn_sym(symidx, s);
                            rel.has_symbol = true;
                            rel.symbol = s.name;
                            if (rel.symbol.empty() && s.defined) {
                                char buf[32];
                                std::snprintf(buf, sizeof(buf), "@addr_%llx",
                                              (unsigned long long)s.value);
                                rel.symbol = buf;
                            } else if (rel.symbol.empty()) {
                                rel.symbol = "@local_" + std::to_string(symidx);
                            }
                        }
                        bin->relocations.push_back(rel);
                        ++recovered_relocs;
                    }
                }
            }
            auto add_array_section = [&](const char* name, uint32_t type, uint32_t addr,
                                         uint32_t bytes) {
                if (!addr || bytes < 4 || bin->section_by_name(name)) return;
                const int64_t off = v2o(addr, bytes);
                if (off < 0) return;
                Section sec;
                sec.name = name;
                sec.type = type;
                sec.flags = SHF_WRITE | SHF_ALLOC;
                sec.addr = addr;
                sec.offset = uint64_t(off);
                sec.size = bytes;
                sec.alloc = true;
                sec.writable = true;
                bin->sections.push_back(sec);
            };
            add_array_section(".init_array", 14, dyn.init_array, dyn.init_arraysz);
            add_array_section(".fini_array", 15, dyn.fini_array, dyn.fini_arraysz);
            if (recovered_syms || recovered_relocs)
                diag.info("elf32.dynamic_recovery",
                          "recovered " + std::to_string(recovered_syms) +
                              " dynamic symbols and " + std::to_string(recovered_relocs) +
                              " relocations from PT_DYNAMIC (section headers absent)");

            // GNU symbol versions (DT_VERSYM/VERNEED/VERDEF), ELF32 shape.
            if (dyn.versym && dynsym_count && !dynsym_positions.empty()) {
                struct VerInfo { std::string name, library; };
                std::map<uint32_t, VerInfo> versions;
                if (dyn.verneed && dyn.verneednum <= 4096) {
                    uint64_t cur = dyn.verneed;
                    for (uint64_t i = 0; i < dyn.verneednum && cur; ++i) {
                        const int64_t o = v2o(cur, 16);
                        if (o < 0) break;
                        const std::string lib = str_at(dstr, dstr_n, u32(uint64_t(o) + 4));
                        const uint32_t aux = u32(uint64_t(o) + 8);
                        const uint32_t next = u32(uint64_t(o) + 12);
                        uint64_t acur = aux ? cur + aux : 0;
                        for (int guard = 0; acur && guard < 65536; ++guard) {
                            const int64_t ao = v2o(acur, 16);
                            if (ao < 0) break;
                            const uint16_t other = u16(uint64_t(ao) + 6);
                            if (other >= 2)
                                versions[other] = {str_at(dstr, dstr_n, u32(uint64_t(ao) + 8)), lib};
                            const uint32_t anext = u32(uint64_t(ao) + 12);
                            if (!anext) break;
                            acur += anext;
                        }
                        if (!next) break;
                        cur += next;
                    }
                }
                if (dyn.verdef && dyn.verdefnum <= 4096) {
                    uint64_t cur = dyn.verdef;
                    for (uint64_t i = 0; i < dyn.verdefnum && cur; ++i) {
                        const int64_t o = v2o(cur, 20);
                        if (o < 0) break;
                        const uint16_t ndx = u16(uint64_t(o) + 4);
                        const uint32_t aux = u32(uint64_t(o) + 12);
                        const uint32_t next = u32(uint64_t(o) + 16);
                        if (ndx >= 2 && aux) {
                            const int64_t ao = v2o(cur + aux, 8);
                            if (ao >= 0 && !versions.count(ndx))
                                versions[ndx] = {str_at(dstr, dstr_n, u32(uint64_t(ao))), {}};
                        }
                        if (!next) break;
                        cur += next;
                    }
                }
                const int64_t vo = v2o(dyn.versym, 2);
                if (vo >= 0 && !versions.empty()) {
                    size_t attached = 0;
                    for (const auto& [pos, idx] : dynsym_positions) {
                        if (idx >= dynsym_count) continue;
                        const uint64_t at = uint64_t(vo) + idx * 2;
                        if (!in_range(at, 2, size)) continue;
                        const uint16_t v = u16(at);
                        auto it = versions.find(v & 0x7fff);
                        if ((v & 0x7fff) < 2 || it == versions.end()) continue;
                        bin->symbols[pos].version = it->second.name;
                        bin->symbols[pos].version_library = it->second.library;
                        bin->symbols[pos].version_default = (v & 0x8000) == 0;
                        ++attached;
                    }
                    if (attached)
                        diag.info("elf32.symbol_versions",
                                  "attached GNU symbol versions to " +
                                      std::to_string(attached) + " dynamic symbols");
                }
            }
        }
        // PT_NOTE: build-id + ABI tag (survive section-header stripping).
        size_t note_count = 0;
        auto parse_notes = [&](uint64_t off, uint64_t len) {
            uint64_t at = off;
            const uint64_t end = off + len;
            while (at + 12 <= end && in_range(at, 12, size)) {
                const uint32_t namesz = u32(at), descsz = u32(at + 4), type = u32(at + 8);
                const uint64_t name_at = at + 12;
                const uint64_t desc_at = name_at + ((uint64_t(namesz) + 3) & ~3ull);
                const uint64_t next = desc_at + ((uint64_t(descsz) + 3) & ~3ull);
                if (next <= at || next > end || !in_range(desc_at, descsz, size)) break;
                std::string owner;
                if (namesz && in_range(name_at, namesz, size))
                    owner.assign(reinterpret_cast<const char*>(base + name_at),
                                 strnlen(reinterpret_cast<const char*>(base + name_at), namesz));
                ++note_count;
                if (owner == "GNU" && type == 3 && descsz && descsz <= 64 &&
                    bin->build_id.empty()) {
                    static const char* hex = "0123456789abcdef";
                    for (uint32_t i = 0; i < descsz; ++i) {
                        const uint8_t b = base[desc_at + i];
                        bin->build_id += hex[b >> 4];
                        bin->build_id += hex[b & 0xf];
                    }
                } else if (owner == "GNU" && type == 1 && descsz >= 16 &&
                           bin->abi_tag.empty()) {
                    const uint32_t os = u32(desc_at);
                    const char* os_name = os == 0 ? "Linux" : os == 3 ? "FreeBSD" : "unknown";
                    bin->abi_tag = std::string(os_name) + " " +
                                   std::to_string(u32(desc_at + 4)) + "." +
                                   std::to_string(u32(desc_at + 8)) + "." +
                                   std::to_string(u32(desc_at + 12));
                }
                at = next;
            }
        };
        for (const auto& seg : bin->segments)
            if (seg.type == 4 && in_range(seg.offset, seg.filesz, size))
                parse_notes(seg.offset, seg.filesz);
        if (note_count == 0)
            for (const auto& sec : bin->sections)
                if (sec.type == 7 && in_range(sec.offset, sec.size, size))
                    parse_notes(sec.offset, sec.size);
        if (note_count) {
            std::string msg = "parsed " + std::to_string(note_count) + " ELF notes";
            if (!bin->build_id.empty()) msg += ", build-id " + bin->build_id;
            if (!bin->abi_tag.empty()) msg += ", ABI " + bin->abi_tag;
            diag.info("elf32.notes", msg);
        }
    }

    // Sectionless images (and stripped ones whose dynsym is imports-only)
    // otherwise reach discovery with no defined function seed at all and
    // the pipeline fails outright, even though e_entry is exact evidence
    // for one function. Seed it as _start, as the PE loader seeds its
    // entry point; sized/symbol-bearing images are untouched.
    if (bin->entry) {
        bool have_defined_func = false;
        for (const auto& s : bin->symbols)
            if (s.defined && s.kind == SymbolKind::Function && s.value)
                have_defined_func = true;
        bool entry_exec = false;
        for (const auto& p : bin->segments)
            if (p.type == 1 && (p.flags & 1) && bin->entry >= p.vaddr &&
                bin->entry < p.vaddr + p.filesz)
                entry_exec = true;
        if (!have_defined_func && entry_exec) {
            Symbol sym;
            sym.name = "_start";
            sym.value = bin->entry & ~1ull;  // Thumb bit is not an address bit
            sym.kind = SymbolKind::Function;
            sym.source = SymbolSource::Dynamic;
            sym.defined = true;
            sym.global = true;
            bin->symbols.push_back(sym);
            diag.info("elf32.entry_seed",
                      "no defined function symbols; seeded e_entry as _start");
        }
    }

    diag.info("elf32.loaded",
              std::string("loaded ELF32 ") + (machine == 40 ? "arm32" : "x86-32") + " (" +
                  std::to_string(bin->sections.size()) + " sections, " +
                  std::to_string(bin->symbols.size()) + " symbols, " +
                  std::to_string(bin->relocations.size()) + " relocations)" +
                  (bin->image_mapped() ? ", mapped" : ", buffered"));
    return bin;
}

}  // namespace binoryx
