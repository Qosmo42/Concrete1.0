// BINORYX — ELF64 loader.
// SPDX-License-Identifier: MIT
//
// Hand-written ELF64 parser. LIEF is the intended production backend (see
// docs/dependencies.md); this parser is the self-contained baseline that keeps
// the default build dependency-free and gives an independent validation path.
//
// Coverage notes (surveyed against eliben/pyelftools 0.33, public domain;
// ideas reimplemented natively, no code copied and no Python at runtime):
// PT_DYNAMIC recovery + RELR, GNU hash symbol counting, symbol versioning
// (DT_VERSYM/DT_VERNEED/DT_VERDEF), PT_NOTE (build-id, ABI tag, GNU
// properties), DT_RUNPATH/RPATH/FLAGS, STT_GNU_IFUNC and ST_VISIBILITY are
// parsed here; compressed DWARF sections are handled in dwarf.cpp.  See
// docs/GITHUB_IDEAS.md for what was deliberately not taken.

#include "binoryx/architecture/arch.hpp"
#include "binoryx/binary/loader.hpp"

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <limits>
#include <map>
#include <string>
#include <vector>

namespace binoryx {
namespace {

// --- ELF64 on-disk structures ---------------------------------------------
#pragma pack(push, 1)
struct Elf64_Ehdr {
    uint8_t e_ident[16];
    uint16_t e_type, e_machine;
    uint32_t e_version;
    uint64_t e_entry, e_phoff, e_shoff;
    uint32_t e_flags;
    uint16_t e_ehsize, e_phentsize, e_phnum, e_shentsize, e_shnum, e_shstrndx;
};
struct Elf64_Shdr {
    uint32_t sh_name, sh_type;
    uint64_t sh_flags, sh_addr, sh_offset, sh_size;
    uint32_t sh_link, sh_info;
    uint64_t sh_addralign, sh_entsize;
};
struct Elf64_Phdr {
    uint32_t p_type, p_flags;
    uint64_t p_offset, p_vaddr, p_paddr, p_filesz, p_memsz, p_align;
};
struct Elf64_Sym {
    uint32_t st_name;
    uint8_t st_info, st_other;
    uint16_t st_shndx;
    uint64_t st_value, st_size;
};
struct Elf64_Rela {
    uint64_t r_offset;
    uint64_t r_info;
    int64_t r_addend;
};
struct Elf64_Rel {
    uint64_t r_offset;
    uint64_t r_info;
};
#pragma pack(pop)

constexpr uint32_t SHT_SYMTAB = 2, SHT_STRTAB = 3, SHT_RELA = 4, SHT_REL = 9, SHT_DYNSYM = 11;
constexpr uint64_t SHF_WRITE = 1, SHF_ALLOC = 2, SHF_EXECINSTR = 4;
constexpr uint16_t EM_X86_64 = 62, EM_AARCH64 = 183;
constexpr uint16_t ET_DYN = 3;
// ELF extended numbering (elf.h: SHN_XINDEX / PN_XNUM).  The 16-bit fields in
// the ELF header cannot describe more than 0xfffe sections, so a file with
// more uses a sentinel and puts the real value in section header 0.
constexpr uint16_t PN_XNUM = 0xffff;
constexpr uint16_t SHN_XINDEX = 0xffff;

// Sanity ceilings.  A corrupt or hostile header can claim millions of
// sections/symbols/relocations; the tables are materialised in memory, so the
// counts are bounded well above any real binary (the Linux kernel has ~30
// sections) to keep a malformed file from exhausting the heap.
constexpr size_t kMaxSections = 4u << 20;
constexpr size_t kMaxSymbols = 4u << 20;
constexpr size_t kMaxRelocations = 16u << 20;

// True when [off, off+len) lies inside an image of `size` bytes, without the
// addition overflowing.  Every offset in this file is 64-bit: an ELF section
// may legally sit past the 4 GiB mark.
bool in_range(uint64_t off, uint64_t len, uint64_t size) {
    return off <= size && len <= size - off;
}

const char* kind_name(uint8_t t) {
    switch (t) {
        case 0: return "NOTYPE";
        case 1: return "OBJECT";
        case 2: return "FUNC";
        case 3: return "SECTION";
        case 4: return "FILE";
        case 5: return "COMMON";
        case 6: return "TLS";
        default: return "OTHER";
    }
}

}  // namespace

const char* arch_name(Arch a) {
    switch (a) {
        case Arch::X86_64: return "x86-64";
        case Arch::AArch64: return "aarch64";
        case Arch::ARM32: return "arm32";
        case Arch::X86_32: return "x86-32";
        default: return "unknown";
    }
}
const char* format_name(BinFormat f) {
    switch (f) {
        case BinFormat::ELF: return "ELF";
        case BinFormat::PE: return "PE";
        default: return "unknown";
    }
}

// Fill the fields every ELF64 symbol table (section or PT_DYNAMIC) shares.
// STT_GNU_IFUNC (10) is callable code -- a resolver returning the real
// implementation -- so it maps to Function and is flagged, instead of
// falling into Unknown and losing e.g. libc's memcpy resolver as a seed.
void fill_symbol_common(Symbol& sym, const Elf64_Sym& es) {
    sym.value = es.st_value;
    sym.size = es.st_size;
    sym.shndx = es.st_shndx;
    sym.defined = es.st_shndx != 0;
    sym.visibility = es.st_other & 0x3;
    const uint8_t bind = es.st_info >> 4, type = es.st_info & 0xf;
    sym.global = bind == 1 || bind == 2;
    sym.weak = bind == 2;
    sym.ifunc = type == 10;  // STT_GNU_IFUNC
    switch (type) {
        case 1: sym.kind = SymbolKind::Object; break;
        case 2: case 10: sym.kind = SymbolKind::Function; break;
        case 3: sym.kind = SymbolKind::Section; break;
        case 4: sym.kind = SymbolKind::File; break;
        case 6: sym.kind = SymbolKind::Tls; break;
        default: sym.kind = SymbolKind::Unknown; break;
    }
}

BinFormat detect_format(const uint8_t* d, size_t n) {
    if (n >= 4 && d[0] == 0x7f && d[1] == 'E' && d[2] == 'L' && d[3] == 'F') return BinFormat::ELF;
    if (n >= 2 && d[0] == 'M' && d[1] == 'Z') return BinFormat::PE;
    return BinFormat::Unknown;
}

std::unique_ptr<Binary> load_binary(const std::string& path, DiagnosticSink& diag) {
    // The image is mapped, not read: a multi-gigabyte input stays in the page
    // cache and costs the process address space, not heap.  If mapping is
    // unavailable the Image falls back to owning a copy, which is the old
    // behaviour.
    std::string map_error;
    Image image = Image::map_file(path, &map_error);
    if (image.empty()) {
        if (!map_error.empty())
            diag.error("io.open", map_error);
        else
            diag.error("io.short", "file too small to be a binary ('" + path + "')");
        return nullptr;
    }
    if (image.size() < 16) {
        diag.error("io.short", "file too small to be a binary ('" + path + "')");
        return nullptr;
    }
    BinFormat fmt = detect_format(image.data(), image.size());
    if (fmt == BinFormat::PE) return load_pe_binary(path, std::move(image), diag);
    if (fmt != BinFormat::ELF) {
        diag.error("format.unsupported",
                   "unsupported container format (this build supports ELF64, ELF32 ARM, "
                   "ELF32 x86-32, and PE32+/PE32)");
        return nullptr;
    }
    // ELF32 is supported for EM_ARM (armv7) and EM_386 (x86-32); both share
    // the ELF32 parser in elf32_arm_loader.cpp (the historical file/function
    // name predates the x86-32 route). Other ELF32 machines keep the
    // explicit refusal below.
    if (image.size() >= 20 && image.data()[4] == 1 && image.data()[5] == 1) {
        uint16_t machine32 = 0;
        std::memcpy(&machine32, image.data() + 18, 2);
        if (machine32 == 40 || machine32 == 3)  // EM_ARM, EM_386
            return load_elf32_arm_binary(path, std::move(image), diag);
    }
    set_x86_64_windows_abi(false);

    auto bin = std::make_unique<Binary>();
    bin->path = path;
    bin->format = BinFormat::ELF;
    bin->set_image(std::move(image));
    const uint8_t* base = bin->image_data();
    const uint64_t size = uint64_t(bin->image_size());

    if (size < sizeof(Elf64_Ehdr)) {
        diag.error("elf.truncated", "file shorter than an ELF64 header");
        return nullptr;
    }
    Elf64_Ehdr eh;
    std::memcpy(&eh, base, sizeof(eh));

    bin->is_64 = eh.e_ident[4] == 2;
    if (!bin->is_64) {
        diag.error("elf.class",
                   "ELF32 is supported for EM_ARM (armv7) and EM_386 (x86-32) "
                   "only in this build");
        return nullptr;
    }
    if (eh.e_ident[5] != 1) {
        diag.error("elf.endian", "big-endian ELF is not supported by this build");
        return nullptr;
    }
    bin->is_little = true;
    bin->machine = eh.e_machine;
    bin->entry = eh.e_entry;
    bin->pie = (eh.e_type == ET_DYN);

    switch (eh.e_machine) {
        case EM_X86_64: bin->arch = Arch::X86_64; break;
        case EM_AARCH64: bin->arch = Arch::AArch64; break;
        default:
            diag.error("elf.machine",
                       "unsupported ELF machine " + std::to_string(eh.e_machine) +
                           " (supported: EM_X86_64, EM_AARCH64)");
            return nullptr;
    }

    // --- section header table location ------------------------------------
    // Read section header 0 first: when the header fields are saturated it
    // carries the real section count, section-name-table index and program
    // header count.  The table itself is never copied out of the image; it is
    // read in place, one entry at a time, so a file with a million section
    // headers does not allocate a second million-entry buffer.
    const uint8_t* shbase = nullptr;
    size_t sh_count = 0;
    uint32_t sh_strndx = eh.e_shstrndx;

    if (eh.e_shoff != 0 && eh.e_shentsize == sizeof(Elf64_Shdr) &&
        in_range(eh.e_shoff, sizeof(Elf64_Shdr), size)) {
        Elf64_Shdr sh0;
        std::memcpy(&sh0, base + eh.e_shoff, sizeof(sh0));
        uint64_t count = eh.e_shnum;
        if (count == 0) {
            // Extended numbering: the real count lives in section 0's sh_size.
            count = sh0.sh_size;
            if (count == 0) count = 1;  // a table holding only the null header
        }
        if (sh_strndx == SHN_XINDEX) sh_strndx = sh0.sh_link;
        if (count > kMaxSections) {
            diag.warn("elf.section_count",
                      "section header count " + std::to_string(count) +
                          " exceeds the supported maximum; using the first " +
                          std::to_string(kMaxSections));
            count = kMaxSections;
        }
        // The whole table has to be inside the image; entries past the end are
        // dropped rather than read out of bounds.
        const uint64_t entsize = sizeof(Elf64_Shdr);
        const uint64_t room = size - eh.e_shoff;
        const uint64_t fits = room / entsize;
        if (count > fits) {
            diag.warn("elf.shdrs_truncated",
                      "section header table claims " + std::to_string(count) +
                          " entries but the image holds " + std::to_string(fits));
            count = size_t(fits);
        }
        if (count > 0) {
            shbase = base + eh.e_shoff;
            sh_count = size_t(count);
        }
    }
    if (shbase == nullptr)
        diag.warn("elf.no_shdrs", "section headers missing or truncated; falling back to segments");

    auto sh_at = [&](size_t i) {
        Elf64_Shdr sh;
        std::memcpy(&sh, shbase + i * sizeof(Elf64_Shdr), sizeof(sh));
        return sh;
    };

    // --- program headers ---------------------------------------------------
    uint64_t phnum = eh.e_phnum;
    if (phnum == PN_XNUM && sh_count > 0) phnum = sh_at(0).sh_info;  // extended numbering
    if (eh.e_phoff && phnum && eh.e_phentsize == sizeof(Elf64_Phdr) &&
        in_range(eh.e_phoff, phnum * uint64_t(sizeof(Elf64_Phdr)), size)) {
        for (uint64_t i = 0; i < phnum; ++i) {
            Elf64_Phdr ph;
            std::memcpy(&ph, base + eh.e_phoff + i * sizeof(Elf64_Phdr), sizeof(ph));
            Segment s;
            s.type = ph.p_type;
            s.flags = ph.p_flags;
            s.vaddr = ph.p_vaddr;
            s.offset = ph.p_offset;
            s.filesz = ph.p_filesz;
            s.memsz = ph.p_memsz;
            bin->segments.push_back(s);
            if (ph.p_type == 1 && (bin->image_base == 0 || ph.p_vaddr < bin->image_base))
                bin->image_base = ph.p_vaddr;
        }
    } else if (phnum) {
        diag.warn("elf.no_phdrs", "program headers missing or truncated");
    }

    // --- section names -----------------------------------------------------
    auto sh_strtab = [&](uint32_t idx) -> std::pair<const char*, size_t> {
        if (idx >= sh_count) return {nullptr, 0};
        const Elf64_Shdr s = sh_at(idx);
        if (s.sh_type != SHT_STRTAB || !in_range(s.sh_offset, s.sh_size, size)) return {nullptr, 0};
        return {reinterpret_cast<const char*>(base + s.sh_offset), size_t(s.sh_size)};
    };
    auto str_at = [](const char* tab, size_t n, uint32_t off) -> std::string {
        if (!tab || off >= n) return {};
        size_t len = strnlen(tab + off, n - off);
        return std::string(tab + off, len);
    };

    const auto [shstr, shstr_n] = sh_strtab(sh_strndx);
    for (size_t i = 0; i < sh_count; ++i) {
        const auto s = sh_at(i);
        Section sec;
        sec.name = str_at(shstr, shstr_n, s.sh_name);
        sec.type = s.sh_type;
        sec.flags = s.sh_flags;
        sec.addr = s.sh_addr;
        sec.offset = s.sh_offset;   // 64-bit: may be past the 4 GiB mark
        sec.size = s.sh_size;
        sec.alloc = (s.sh_flags & SHF_ALLOC) != 0;
        sec.writable = (s.sh_flags & SHF_WRITE) != 0;
        sec.executable = (s.sh_flags & SHF_EXECINSTR) != 0;
        bin->sections.push_back(sec);
        if (sec.name == ".debug_info" || sec.name == ".zdebug_info") bin->has_debug_info = true;
    }

    // --- symbols -----------------------------------------------------------
    // `sym_table(i)` returns a pointer to the i-th entry of a symbol table
    // section, or nullptr when the table is not usable.
    auto sym_table = [&](const Elf64_Shdr& sh, size_t& count) -> const uint8_t* {
        count = 0;
        if (sh.sh_entsize != sizeof(Elf64_Sym) || !in_range(sh.sh_offset, sh.sh_size, size))
            return nullptr;
        count = size_t(sh.sh_size / sizeof(Elf64_Sym));
        return base + sh.sh_offset;
    };

    // (position in bin->symbols, index in .dynsym) for every dynamic symbol
    // kept, so DT_VERSYM entries can be attached after PT_DYNAMIC is read.
    std::vector<std::pair<size_t, size_t>> dynsym_positions;
    for (size_t si = 0; si < sh_count; ++si) {
        const auto sh = sh_at(si);
        if (sh.sh_type != SHT_SYMTAB && sh.sh_type != SHT_DYNSYM) continue;
        size_t count = 0;
        const uint8_t* tab = sym_table(sh, count);
        if (tab == nullptr) continue;
        const auto [strtab, strn] = sh_strtab(uint32_t(sh.sh_link));
        if (count > kMaxSymbols) {
            diag.warn("elf.symbol_count",
                      "symbol table holds " + std::to_string(count) +
                          " entries; using the first " + std::to_string(kMaxSymbols));
            count = kMaxSymbols;
        }
        bin->symbols.reserve(bin->symbols.size() + count);
        for (size_t k = 1; k < count; ++k) {
            Elf64_Sym es;
            std::memcpy(&es, tab + k * sizeof(Elf64_Sym), sizeof(es));
            Symbol sym;
            sym.name = str_at(strtab, strn, es.st_name);
            fill_symbol_common(sym, es);
            sym.source = sh.sh_type == SHT_DYNSYM ? SymbolSource::Dynamic : SymbolSource::Static;
            (void)kind_name;
            if (!sym.name.empty()) {
                if (sh.sh_type == SHT_DYNSYM)
                    dynsym_positions.emplace_back(bin->symbols.size(), k);
                bin->symbols.push_back(sym);
            }
        }
        if (sh.sh_type == SHT_SYMTAB) bin->has_symbols = true;
    }
    // Undefined dynamic symbols are the import table.
    for (const auto& s : bin->symbols)
        if (!s.defined && s.source == SymbolSource::Dynamic && !s.name.empty()) bin->has_symbols = true;

    // --- relocations -------------------------------------------------------
    // Names are resolved straight out of the linked symbol table instead of
    // being copied into a side vector first: a relocation table can be as
    // large as the code it describes, and the old cache doubled its cost.
    for (size_t si = 0; si < sh_count; ++si) {
        const auto sh = sh_at(si);
        if (sh.sh_type != SHT_RELA && sh.sh_type != SHT_REL) continue;
        if (!in_range(sh.sh_offset, sh.sh_size, size)) continue;

        const uint8_t* symtab = nullptr;
        size_t nsyms = 0;
        const char* strtab = nullptr;
        size_t strn = 0;
        if (sh.sh_link < sh_count) {
            const auto symsh = sh_at(size_t(sh.sh_link));
            symtab = sym_table(symsh, nsyms);
            const auto tab = sh_strtab(uint32_t(symsh.sh_link));
            strtab = tab.first;
            strn = tab.second;
        }

        const bool rela = sh.sh_type == SHT_RELA;
        const size_t entsz = rela ? sizeof(Elf64_Rela) : sizeof(Elf64_Rel);
        if (sh.sh_entsize != entsz) continue;
        size_t n = size_t(sh.sh_size / entsz);
        if (bin->relocations.size() + n > kMaxRelocations) {
            diag.warn("elf.relocation_count",
                      "relocation tables exceed the supported maximum; stopping at " +
                          std::to_string(kMaxRelocations));
            if (bin->relocations.size() >= kMaxRelocations) continue;
            n = kMaxRelocations - bin->relocations.size();
        }
        bin->relocations.reserve(bin->relocations.size() + n);
        for (size_t k = 0; k < n; ++k) {
            Relocation r;
            uint64_t info;
            if (rela) {
                Elf64_Rela er;
                std::memcpy(&er, base + sh.sh_offset + k * entsz, entsz);
                r.offset = er.r_offset;
                info = er.r_info;
                r.addend = uint64_t(er.r_addend);
            } else {
                Elf64_Rel er;
                std::memcpy(&er, base + sh.sh_offset + k * entsz, entsz);
                r.offset = er.r_offset;
                info = er.r_info;
            }
            r.type = uint32_t(info & 0xffffffffull);
            const uint32_t symidx = uint32_t(info >> 32);
            if (symidx && symidx < nsyms && symtab) {
                Elf64_Sym es;
                std::memcpy(&es, symtab + symidx * sizeof(Elf64_Sym), sizeof(es));
                r.has_symbol = true;
                r.symbol = str_at(strtab, strn, es.st_name);
                if (r.symbol.empty() && es.st_shndx != 0) {
                    // An unnamed defined symbol (typically a section symbol,
                    // the usual base for a local data pointer): its index
                    // identifies nothing outside this table, but its value
                    // does. Encode the value so later stages can resolve
                    // the relocation target exactly instead of guessing
                    // from a name that does not exist.
                    char buf[32];
                    snprintf(buf, sizeof(buf), "@addr_%llx",
                             (unsigned long long)es.st_value);
                    r.symbol = buf;
                } else if (r.symbol.empty()) {
                    r.symbol = "@local_" + std::to_string(symidx);
                }
            }
            if (!rela) {
                // REL form stores the addend in the slot itself. Surface it
                // as the addend so consumers see one representation; the
                // slot contents are otherwise indistinguishable from data.
                if (const uint8_t* p = bin->vaddr_to_ptr(r.offset, 8)) {
                    uint64_t v = 0;
                    std::memcpy(&v, p, 8);
                    r.addend = v;
                }
            }
            bin->relocations.push_back(r);
        }
    }

    // --- PT_DYNAMIC: RELR + sectionless recovery ---------------------------
    // The section-header path above recovers nothing when section headers
    // were stripped (sstrip/packed binaries): symbols and relocations then
    // exist only behind PT_DYNAMIC (DT_SYMTAB/DT_RELA/DT_STRTAB).  RELR
    // packed relative relocations (DT_RELR, the Android/modern-glibc
    // default) have no section-path equivalent at all — SHT_RELR was
    // previously ignored, silently dropping e.g. ~1067 of libc.so.6's
    // 1214 relocations.  Both are recovered here from the dynamic segment,
    // which the loader must honour anyway; no external ELF library is
    // needed for this (ELFIO/LIEF were evaluated: their accessors cover
    // what the section path already does, and neither decodes RELR into
    // this model — see docs/dependencies.md).
    {
        // vaddr -> file offset through PT_LOAD, bounds-checked.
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
        auto rd32 = [&](uint64_t off) {
            uint32_t v = 0;
            std::memcpy(&v, base + off, 4);
            return v;
        };
        auto rd64 = [&](uint64_t off) {
            uint64_t v = 0;
            std::memcpy(&v, base + off, 8);
            return v;
        };

        struct Dyn {
            uint64_t needed_off[64];
            size_t n_needed = 0;
            int64_t soname_off = -1;
            uint64_t strtab = 0, strsz = 0, symtab = 0, hash = 0, gnu_hash = 0;
            uint64_t rela = 0, relasz = 0, rel = 0, relsz = 0;
            uint64_t jmprel = 0, pltrelsz = 0, pltrel = 0;
            uint64_t relr = 0, relrsz = 0;
            uint64_t init_array = 0, init_arraysz = 0;
            uint64_t fini_array = 0, fini_arraysz = 0;
            uint64_t versym = 0, verneed = 0, verneednum = 0;
            uint64_t verdef = 0, verdefnum = 0;
            int64_t runpath_off = -1, rpath_off = -1;
            uint64_t flags = 0, flags_1 = 0;
            bool bind_now = false;
        } dyn;
        bool have_dynamic = false;
        for (const auto& p : bin->segments) {
            if (p.type != 2) continue;  // PT_DYNAMIC
            if (!in_range(p.offset, p.filesz, size)) continue;
            have_dynamic = true;
            for (uint64_t off = p.offset; off + 16 <= p.offset + p.filesz; off += 16) {
                const int64_t tag = int64_t(rd64(off));
                const uint64_t val = rd64(off + 8);
                if (tag == 0) break;  // DT_NULL
                switch (tag) {
                    case 1:  // DT_NEEDED
                        if (dyn.n_needed < 64) dyn.needed_off[dyn.n_needed++] = val;
                        break;
                    case 14: dyn.soname_off = int64_t(val); break;   // DT_SONAME
                    case 5: dyn.strtab = val; break;                  // DT_STRTAB
                    case 10: dyn.strsz = val; break;                  // DT_STRSZ
                    case 6: dyn.symtab = val; break;                  // DT_SYMTAB
                    case 4: dyn.hash = val; break;                    // DT_HASH
                    case 0x6ffffef5: dyn.gnu_hash = val; break;       // DT_GNU_HASH
                    case 7: dyn.rela = val; break;                    // DT_RELA
                    case 8: dyn.relasz = val; break;                  // DT_RELASZ
                    case 17: dyn.rel = val; break;                    // DT_REL
                    case 18: dyn.relsz = val; break;                  // DT_RELSZ
                    case 23: dyn.jmprel = val; break;                 // DT_JMPREL
                    case 2: dyn.pltrelsz = val; break;                // DT_PLTRELSZ
                    case 20: dyn.pltrel = val; break;                 // DT_PLTREL
                    case 36: dyn.relr = val; break;                   // DT_RELR
                    case 35: dyn.relrsz = val; break;                 // DT_RELRSZ
                    case 25: dyn.init_array = val; break;             // DT_INIT_ARRAY
                    case 27: dyn.init_arraysz = val; break;           // DT_INIT_ARRAYSZ
                    case 26: dyn.fini_array = val; break;             // DT_FINI_ARRAY
                    case 28: dyn.fini_arraysz = val; break;           // DT_FINI_ARRAYSZ
                    case 0x6ffffff0: dyn.versym = val; break;         // DT_VERSYM
                    case 0x6ffffffe: dyn.verneed = val; break;        // DT_VERNEED
                    case 0x6fffffff: dyn.verneednum = val; break;     // DT_VERNEEDNUM
                    case 0x6ffffffc: dyn.verdef = val; break;         // DT_VERDEF
                    case 0x6ffffffd: dyn.verdefnum = val; break;      // DT_VERDEFNUM
                    case 29: dyn.runpath_off = int64_t(val); break;   // DT_RUNPATH
                    case 15: dyn.rpath_off = int64_t(val); break;     // DT_RPATH
                    case 30: dyn.flags = val; break;                  // DT_FLAGS
                    case 0x6ffffffb: dyn.flags_1 = val; break;        // DT_FLAGS_1
                    case 24: dyn.bind_now = true; break;              // DT_BIND_NOW
                    default: break;
                }
            }
            break;
        }

        if (have_dynamic) {
            const int64_t str_off = dyn.strtab ? v2o(dyn.strtab, 1) : -1;
            const char* dstr = str_off >= 0 ? reinterpret_cast<const char*>(base + str_off)
                                            : nullptr;
            const size_t dstr_n = dstr ? size_t(std::min<uint64_t>(
                                             dyn.strsz ? dyn.strsz : size - uint64_t(str_off),
                                             size - uint64_t(str_off)))
                                       : 0;
            for (size_t i = 0; i < dyn.n_needed; ++i) {
                std::string lib = str_at(dstr, dstr_n, uint32_t(dyn.needed_off[i]));
                if (!lib.empty()) bin->needed_libraries.push_back(lib);
            }
            if (dyn.soname_off >= 0)
                bin->soname = str_at(dstr, dstr_n, uint32_t(dyn.soname_off));
            if (dyn.runpath_off >= 0)
                bin->runpath = str_at(dstr, dstr_n, uint32_t(dyn.runpath_off));
            if (dyn.rpath_off >= 0)
                bin->rpath = str_at(dstr, dstr_n, uint32_t(dyn.rpath_off));
            bin->dynamic_flags = dyn.flags;
            bin->dynamic_flags_1 = dyn.flags_1;
            // DF_BIND_NOW (0x8) in DT_FLAGS, DF_1_NOW (0x1) in DT_FLAGS_1.
            bin->bind_now = dyn.bind_now || (dyn.flags & 0x8) || (dyn.flags_1 & 0x1);

            // Dynamic symbol count: DT_HASH nchain, else walk DT_GNU_HASH
            // buckets/chain (the only count source when there are no
            // section headers to size .dynsym).
            size_t dynsym_count = 0;
            if (dyn.hash) {
                const int64_t ho = v2o(dyn.hash, 8);
                if (ho >= 0) dynsym_count = rd32(uint64_t(ho) + 4);  // nchain
            }
            if (!dynsym_count && dyn.gnu_hash) {
                const int64_t go = v2o(dyn.gnu_hash, 16);
                if (go >= 0) {
                    const uint32_t nbuckets = rd32(uint64_t(go));
                    const uint32_t symoffset = rd32(uint64_t(go) + 4);
                    const uint32_t bloom_size = rd32(uint64_t(go) + 8);
                    const uint64_t buckets = uint64_t(go) + 16 + uint64_t(bloom_size) * 8;
                    uint32_t max_sym = 0;
                    if (nbuckets <= kMaxSymbols && in_range(buckets, uint64_t(nbuckets) * 4, size))
                        for (uint32_t i = 0; i < nbuckets; ++i)
                            max_sym = std::max(max_sym, rd32(buckets + uint64_t(i) * 4));
                    if (max_sym >= symoffset && max_sym > 0) {
                        const uint64_t chain = buckets + uint64_t(nbuckets) * 4;
                        size_t sym = max_sym;
                        while (sym < kMaxSymbols) {
                            const uint64_t at = chain + uint64_t(sym - symoffset) * 4;
                            if (!in_range(at, 4, size)) break;
                            ++sym;
                            if (rd32(at) & 1) break;  // chain terminator
                        }
                        dynsym_count = sym;
                    } else {
                        dynsym_count = symoffset;
                    }
                }
            }
            if (dynsym_count > kMaxSymbols) dynsym_count = kMaxSymbols;

            const int64_t sym_off = dyn.symtab ? v2o(dyn.symtab, sizeof(Elf64_Sym)) : -1;
            auto dyn_sym = [&](size_t k, Elf64_Sym& es) {
                std::memcpy(&es, base + sym_off + k * sizeof(Elf64_Sym), sizeof(es));
            };
            const bool have_dynsym = sym_off >= 0 && dynsym_count > 0 &&
                                     in_range(uint64_t(sym_off),
                                              dynsym_count * sizeof(Elf64_Sym), size);

            bool have_dynamic_symbols = false;
            for (const auto& s : bin->symbols)
                if (s.source == SymbolSource::Dynamic) have_dynamic_symbols = true;

            size_t recovered_syms = 0, recovered_relocs = 0;
            if (!have_dynamic_symbols && have_dynsym) {
                for (size_t k = 1; k < dynsym_count; ++k) {
                    Elf64_Sym es;
                    dyn_sym(k, es);
                    Symbol sym;
                    sym.name = str_at(dstr, dstr_n, es.st_name);
                    if (sym.name.empty()) continue;
                    fill_symbol_common(sym, es);
                    sym.source = SymbolSource::Dynamic;
                    dynsym_positions.emplace_back(bin->symbols.size(), k);
                    bin->symbols.push_back(sym);
                    ++recovered_syms;
                }
                if (recovered_syms) bin->has_symbols = true;
            }

            if (bin->relocations.empty()) {
                struct Range { uint64_t addr, bytes; bool rela; };
                const Range ranges[] = {{dyn.rela, dyn.relasz, true},
                                        {dyn.rel, dyn.relsz, false},
                                        {dyn.jmprel, dyn.pltrelsz, dyn.pltrel == 7}};
                for (const auto& rg : ranges) {
                    if (!rg.addr || !rg.bytes) continue;
                    // DT_JMPREL normally sits outside DT_RELA/DT_REL; skip
                    // it if a linker folded it inside, to avoid duplicates.
                    if (rg.addr == dyn.jmprel && dyn.jmprel &&
                        ((dyn.rela && rg.addr >= dyn.rela && rg.addr < dyn.rela + dyn.relasz) ||
                         (dyn.rel && rg.addr >= dyn.rel && rg.addr < dyn.rel + dyn.relsz)))
                        continue;
                    const size_t entsz = rg.rela ? sizeof(Elf64_Rela) : sizeof(Elf64_Rel);
                    const int64_t ro = v2o(rg.addr, entsz);
                    if (ro < 0 || !in_range(uint64_t(ro), rg.bytes, size)) continue;
                    size_t n = size_t(rg.bytes / entsz);
                    if (bin->relocations.size() + n > kMaxRelocations)
                        n = kMaxRelocations - bin->relocations.size();
                    for (size_t k = 0; k < n; ++k) {
                        Relocation r;
                        uint64_t info;
                        if (rg.rela) {
                            Elf64_Rela er;
                            std::memcpy(&er, base + ro + k * entsz, entsz);
                            r.offset = er.r_offset;
                            info = er.r_info;
                            r.addend = uint64_t(er.r_addend);
                        } else {
                            Elf64_Rel er;
                            std::memcpy(&er, base + ro + k * entsz, entsz);
                            r.offset = er.r_offset;
                            info = er.r_info;
                            if (const uint8_t* p = bin->vaddr_to_ptr(r.offset, 8)) {
                                uint64_t v = 0;
                                std::memcpy(&v, p, 8);
                                r.addend = v;
                            }
                        }
                        r.type = uint32_t(info & 0xffffffffull);
                        const uint32_t symidx = uint32_t(info >> 32);
                        if (symidx && have_dynsym && symidx < dynsym_count) {
                            Elf64_Sym es;
                            dyn_sym(symidx, es);
                            r.has_symbol = true;
                            r.symbol = str_at(dstr, dstr_n, es.st_name);
                            if (r.symbol.empty() && es.st_shndx != 0) {
                                char buf[32];
                                snprintf(buf, sizeof(buf), "@addr_%llx",
                                         (unsigned long long)es.st_value);
                                r.symbol = buf;
                            } else if (r.symbol.empty()) {
                                r.symbol = "@local_" + std::to_string(symidx);
                            }
                        }
                        bin->relocations.push_back(r);
                        ++recovered_relocs;
                    }
                }
            }

            // Synthetic .init_array/.fini_array so discovery seeds survive
            // section-header stripping (it looks them up by name).
            auto add_array_section = [&](const char* name, uint32_t type, uint64_t addr,
                                         uint64_t bytes) {
                if (!addr || bytes < 8 || bin->section_by_name(name)) return;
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
                diag.info("elf.dynamic_recovery",
                          "recovered " + std::to_string(recovered_syms) +
                              " dynamic symbols and " + std::to_string(recovered_relocs) +
                              " relocations from PT_DYNAMIC (section headers absent)");

            // RELR: explicit addresses (even entries) interleaved with
            // 63-slot bitmaps (odd entries).  Each slot is an implicit
            // RELATIVE relocation whose addend is the slot contents.
            // Linkers keep RELR slots disjoint from RELA/REL, so these
            // never duplicate the section/dynamic ranges above.
            if (dyn.relr && dyn.relrsz >= 8) {
                const int64_t ro = v2o(dyn.relr, 8);
                if (ro >= 0 && in_range(uint64_t(ro), dyn.relrsz, size)) {
                    const uint32_t rel_type = bin->arch == Arch::AArch64 ? 1027 : 8;
                    size_t added = 0;
                    uint64_t where = 0;
                    auto emit = [&](uint64_t slot) {
                        if (bin->relocations.size() >= kMaxRelocations) return;
                        Relocation r;
                        r.offset = slot;
                        r.type = rel_type;
                        r.addend = bin->read_u64(slot);
                        bin->relocations.push_back(r);
                        ++added;
                    };
                    for (uint64_t at = uint64_t(ro); at + 8 <= uint64_t(ro) + dyn.relrsz;
                         at += 8) {
                        const uint64_t e = rd64(at);
                        if ((e & 1) == 0) {
                            where = e;
                            emit(where);
                            where += 8;
                        } else {
                            for (int i = 0; i < 63; ++i)
                                if (e & (uint64_t(1) << (i + 1))) emit(where + uint64_t(i) * 8);
                            where += 63 * 8;
                        }
                    }
                    if (added)
                        diag.info("elf.relr", "decoded " + std::to_string(added) +
                                                  " RELR relative relocations");
                }
            }

            // --- GNU symbol versioning -----------------------------------
            // DT_VERSYM holds one u16 per .dynsym entry: bit 15 marks a
            // hidden (non-default) version, the low 15 bits index either
            // DT_VERNEED (versions an import requires from a named library,
            // e.g. printf@GLIBC_2.2.5 from libc.so.6) or DT_VERDEF
            // (versions this binary defines, e.g. memcpy@@GLIBC_2.14).
            // Parsed from PT_DYNAMIC addresses, so it works with section
            // headers stripped.  Every walk is count- and bounds-limited:
            // a corrupt vn_next cycle must terminate, never hang.
            if (dyn.versym && dynsym_count && !dynsym_positions.empty()) {
                struct VerInfo { std::string name, library; };
                std::map<uint32_t, VerInfo> versions;
                auto rd16 = [&](uint64_t off) {
                    uint16_t v = 0;
                    std::memcpy(&v, base + off, 2);
                    return v;
                };
                // Verneed: {u16 vn_version, vn_cnt; u32 vn_file, vn_aux, vn_next}
                // Vernaux: {u32 vna_hash; u16 vna_flags, vna_other;
                //           u32 vna_name, vna_next}
                if (dyn.verneed && dyn.verneednum <= 4096) {
                    uint64_t cur = dyn.verneed;
                    for (uint64_t i = 0; i < dyn.verneednum && cur; ++i) {
                        const int64_t o = v2o(cur, 16);
                        if (o < 0) break;
                        const uint32_t file_off = rd32(uint64_t(o) + 4);
                        const uint32_t aux = rd32(uint64_t(o) + 8);
                        const uint32_t next = rd32(uint64_t(o) + 12);
                        const std::string lib = str_at(dstr, dstr_n, file_off);
                        uint64_t acur = aux ? cur + aux : 0;
                        for (int guard = 0; acur && guard < 65536; ++guard) {
                            const int64_t ao = v2o(acur, 16);
                            if (ao < 0) break;
                            const uint16_t other = rd16(uint64_t(ao) + 6);
                            const uint32_t name_off = rd32(uint64_t(ao) + 8);
                            const uint32_t anext = rd32(uint64_t(ao) + 12);
                            if (other >= 2)
                                versions[other] = {str_at(dstr, dstr_n, name_off), lib};
                            if (!anext) break;
                            acur += anext;
                        }
                        if (!next) break;
                        cur += next;
                    }
                }
                // Verdef: {u16 vd_version, vd_flags, vd_ndx, vd_cnt;
                //          u32 vd_hash, vd_aux, vd_next}
                // Verdaux: {u32 vda_name, vda_next}; first aux is the name.
                if (dyn.verdef && dyn.verdefnum <= 4096) {
                    uint64_t cur = dyn.verdef;
                    for (uint64_t i = 0; i < dyn.verdefnum && cur; ++i) {
                        const int64_t o = v2o(cur, 20);
                        if (o < 0) break;
                        const uint16_t ndx = rd16(uint64_t(o) + 4);
                        const uint32_t aux = rd32(uint64_t(o) + 12);
                        const uint32_t next = rd32(uint64_t(o) + 16);
                        if (ndx >= 2 && aux) {
                            const int64_t ao = v2o(cur + aux, 8);
                            if (ao >= 0 && !versions.count(ndx))
                                versions[ndx] = {str_at(dstr, dstr_n, rd32(uint64_t(ao))), {}};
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
                        const uint16_t v = rd16(at);
                        const uint32_t ndx = v & 0x7fff;
                        auto it = versions.find(ndx);
                        if (ndx < 2 || it == versions.end()) continue;
                        Symbol& sym = bin->symbols[pos];
                        sym.version = it->second.name;
                        sym.version_library = it->second.library;
                        sym.version_default = (v & 0x8000) == 0;
                        ++attached;
                    }
                    if (attached)
                        diag.info("elf.symbol_versions",
                                  "attached GNU symbol versions to " +
                                      std::to_string(attached) + " dynamic symbols (" +
                                      std::to_string(versions.size()) +
                                      " distinct versions)");
                }
            }
        }
    }

    // --- PT_NOTE: build-id, ABI tag, GNU properties ----------------------
    // Read from PT_NOTE segments (not .note.* sections) so the facts survive
    // section-header stripping; SHT_NOTE sections are the fallback for
    // relocatable/static files without the segment.  Note entries are
    // {u32 namesz, descsz, type} + name + desc, each 4-byte aligned.
    {
        size_t note_count = 0;
        auto parse_notes = [&](uint64_t off, uint64_t len) {
            uint64_t at = off;
            const uint64_t end = off + len;
            auto rd32n = [&](uint64_t o) {
                uint32_t v = 0;
                std::memcpy(&v, base + o, 4);
                return v;
            };
            while (at + 12 <= end && in_range(at, 12, size)) {
                const uint32_t namesz = rd32n(at), descsz = rd32n(at + 4);
                const uint32_t type = rd32n(at + 8);
                const uint64_t name_at = at + 12;
                const uint64_t desc_at = name_at + ((uint64_t(namesz) + 3) & ~3ull);
                const uint64_t next = desc_at + ((uint64_t(descsz) + 3) & ~3ull);
                if (next <= at || next > end || !in_range(desc_at, descsz, size)) break;
                std::string owner;
                if (namesz && in_range(name_at, namesz, size))
                    owner.assign(reinterpret_cast<const char*>(base + name_at),
                                 strnlen(reinterpret_cast<const char*>(base + name_at),
                                         namesz));
                ++note_count;
                if (owner == "GNU" && type == 3 && descsz && descsz <= 64 &&
                    bin->build_id.empty()) {
                    // NT_GNU_BUILD_ID: raw bytes, reported as hex.
                    static const char* hex = "0123456789abcdef";
                    for (uint32_t i = 0; i < descsz; ++i) {
                        const uint8_t b = base[desc_at + i];
                        bin->build_id += hex[b >> 4];
                        bin->build_id += hex[b & 0xf];
                    }
                } else if (owner == "GNU" && type == 1 && descsz >= 16 &&
                           bin->abi_tag.empty()) {
                    // NT_GNU_ABI_TAG: {u32 os, major, minor, patch}
                    const uint32_t os = rd32n(desc_at);
                    const char* os_name = os == 0   ? "Linux"
                                          : os == 1 ? "Hurd"
                                          : os == 2 ? "Solaris"
                                          : os == 3 ? "FreeBSD"
                                          : os == 4 ? "NetBSD"
                                                    : "unknown";
                    bin->abi_tag = std::string(os_name) + " " +
                                   std::to_string(rd32n(desc_at + 4)) + "." +
                                   std::to_string(rd32n(desc_at + 8)) + "." +
                                   std::to_string(rd32n(desc_at + 12));
                } else if (owner == "GNU" && type == 5) {
                    // NT_GNU_PROPERTY_TYPE_0: {u32 pr_type, pr_datasz, data}
                    // entries, 8-byte aligned in ELF64.
                    uint64_t pat = desc_at;
                    const uint64_t pend = desc_at + descsz;
                    while (pat + 8 <= pend && in_range(pat, 8, size)) {
                        const uint32_t pr_type = rd32n(pat);
                        const uint32_t pr_datasz = rd32n(pat + 4);
                        const uint64_t data_at = pat + 8;
                        if (pr_datasz > pend - data_at) break;
                        const uint32_t val =
                            pr_datasz >= 4 && in_range(data_at, 4, size) ? rd32n(data_at) : 0;
                        std::string feat;
                        if (pr_type == 0xc0000002) {  // X86_FEATURE_1_AND (IBT/SHSTK)
                            feat = "x86 feature:";
                            if (val & 1) feat += " IBT,";
                            if (val & 2) feat += " SHSTK,";
                            if (val & 4) feat += " LAM_U48,";
                            if (val & 8) feat += " LAM_U57";
                        } else if (pr_type == 0xc0008002 || pr_type == 0xc0010002) {
                            feat = pr_type == 0xc0008002 ? "x86 ISA needed:"
                                                         : "x86 ISA used:";
                            if (val & 1) feat += " x86-64-baseline,";
                            if (val & 2) feat += " x86-64-v2,";
                            if (val & 4) feat += " x86-64-v3,";
                            if (val & 8) feat += " x86-64-v4";
                        } else if (pr_type == 0xc0000000 &&
                                   bin->arch == Arch::AArch64) {  // AARCH64_FEATURE_1_AND
                            feat = "AArch64 feature:";
                            if (val & 1) feat += " BTI,";
                            if (val & 2) feat += " PAC";
                        } else if (pr_type == 1) {  // GNU_PROPERTY_STACK_SIZE
                            uint64_t v = 0;
                            if (pr_datasz >= 8 && in_range(data_at, 8, size))
                                std::memcpy(&v, base + data_at, 8);
                            feat = "stack size: " + std::to_string(v);
                        } else if (pr_type == 2) {  // GNU_PROPERTY_NO_COPY_ON_PROTECTED
                            feat = "no copy on protected";
                        }
                        if (!feat.empty() && feat.back() == ',') feat.pop_back();
                        if (!feat.empty() &&
                            std::find(bin->gnu_properties.begin(), bin->gnu_properties.end(),
                                      feat) == bin->gnu_properties.end())
                            bin->gnu_properties.push_back(feat);
                        pat = data_at + ((uint64_t(pr_datasz) + 7) & ~7ull);
                    }
                }
                at = next;
            }
        };
        for (const auto& seg : bin->segments)
            if (seg.type == 4 && in_range(seg.offset, seg.filesz, size))  // PT_NOTE
                parse_notes(seg.offset, seg.filesz);
        if (note_count == 0)
            for (const auto& sec : bin->sections)
                if (sec.type == 7 && in_range(sec.offset, sec.size, size))  // SHT_NOTE
                    parse_notes(sec.offset, sec.size);
        if (note_count) {
            std::string msg = "parsed " + std::to_string(note_count) + " ELF notes";
            if (!bin->build_id.empty()) msg += ", build-id " + bin->build_id;
            if (!bin->abi_tag.empty()) msg += ", ABI " + bin->abi_tag;
            for (const auto& g : bin->gnu_properties) msg += ", " + g;
            diag.info("elf.notes", msg);
        }
    }

    diag.info("elf.loaded",
              std::string("loaded ") + format_name(bin->format) + " " + arch_name(bin->arch) +
                  " (" + std::to_string(bin->sections.size()) + " sections, " +
                  std::to_string(bin->symbols.size()) + " symbols, " +
                  std::to_string(bin->relocations.size()) + " relocations)" +
                  (bin->image_mapped() ? ", mapped" : ", buffered"));
    return bin;
}

}  // namespace binoryx
