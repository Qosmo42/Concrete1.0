// BINORYX — PE32+ / PE32 (Windows .exe/.dll) loader.
// SPDX-License-Identifier: MIT
//
// Hand-written PE parser, mirroring the ELF loader's contract: fill a Binary
// with sections, segments, symbols and relocations, never read out of bounds,
// and bound every table a hostile header can inflate.
//
// What is modelled:
//   * DOS stub -> PE signature -> COFF header -> optional header (PE32+ and
//     PE32), data directories, section table (incl. long names via the COFF
//     string table).
//   * Exports (named and ordinal-only, forwarders recognised), imports and
//     delay-load imports (named and by ordinal), the .pdata exception
//     directory as function boundaries for PE32+, base relocations, the COFF
//     symbol table when the linker left one (MinGW does), and the CodeView
//     PDB path from the debug directory as a diagnostic.
//   * Import slots are also recorded as relocations (type kRelocImportSlot)
//     so the pipeline can name a call through the IAT after the import it
//     resolves to, the same way ELF GOT slots are named.
//
// Function discovery needs no scan on PE32+: exports plus .pdata
// RUNTIME_FUNCTION entries become defined function symbols with exact sizes,
// which is the same evidence the decompiler's symbol pass consumes for ELF.
//
// TLS callbacks are enumerated as functions. The PE32 SafeSEH handler
// table (load-config directory) is likewise enumerated: each entry is
// the RVA of a handler body reachable only through the fs:[0] chain, so
// seeding it as a function is what gets the body lifted at all. The
// fs:[0] registration chain itself is still not reconstructed by the
// lifter (it is reported by name there).
//
// Limits, by name: no .rsrc directory parsing, no bound imports, no
// unwind-info decoding beyond function begin/end, and no
// signature/certificate parsing.

#include "binoryx/binary/loader.hpp"

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <map>
#include <set>
#include <string>
#include <vector>

#include "binoryx/architecture/arch.hpp"

namespace binoryx {
namespace {

// Relocation::type value used for an import address-table slot. Base
// relocations keep their IMAGE_REL_BASED_* type (3 = HIGHLOW, 10 = DIR64);
// this sentinel cannot collide with those (they fit in 4 bits).
constexpr uint32_t kRelocImportSlot = 0x10000;

constexpr uint16_t kMachineI386 = 0x014c;
constexpr uint16_t kMachineAmd64 = 0x8664;
constexpr uint16_t kMachineArm64 = 0xaa64;
constexpr uint16_t kMachineArmNt = 0x01c4;

constexpr uint32_t kDirExport = 0, kDirImport = 1, kDirException = 3,
                   kDirBaseReloc = 5, kDirDebug = 6, kDirTls = 9,
                   kDirLoadConfig = 10, kDirDelayImport = 13;

constexpr size_t kMaxSections = 96;            // PE spec ceiling
constexpr size_t kMaxImportDlls = 4096;
constexpr size_t kMaxImportEntries = 1u << 20;
constexpr size_t kMaxExports = 1u << 20;
constexpr size_t kMaxPdata = 4u << 20;
constexpr size_t kMaxRelocations = 16u << 20;
constexpr size_t kMaxCoffSymbols = 4u << 20;

struct PeReader {
    const uint8_t* base = nullptr;
    uint64_t size = 0;

    bool in_range(uint64_t off, uint64_t len) const {
        return off <= size && len <= size - off;
    }
    uint16_t u16(uint64_t off) const {
        uint16_t v = 0;
        if (in_range(off, 2)) std::memcpy(&v, base + off, 2);
        return v;
    }
    uint32_t u32(uint64_t off) const {
        uint32_t v = 0;
        if (in_range(off, 4)) std::memcpy(&v, base + off, 4);
        return v;
    }
    uint64_t u64(uint64_t off) const {
        uint64_t v = 0;
        if (in_range(off, 8)) std::memcpy(&v, base + off, 8);
        return v;
    }
    // NUL-terminated string at a file offset, bounded by the image and a cap.
    std::string cstr(uint64_t off, size_t cap = 4096) const {
        if (off >= size) return {};
        const size_t room = size_t(std::min<uint64_t>(size - off, cap));
        const size_t len = strnlen(reinterpret_cast<const char*>(base + off), room);
        return std::string(reinterpret_cast<const char*>(base + off), len);
    }
};

struct SectionRaw {
    std::string name;
    uint32_t vsize = 0, vaddr = 0, raw_size = 0, raw_ptr = 0, chars = 0;
};

}  // namespace

std::unique_ptr<Binary> load_pe_binary(const std::string& path, Image image,
                                       DiagnosticSink& diag) {
    auto bin = std::make_unique<Binary>();
    bin->path = path;
    bin->format = BinFormat::PE;
    bin->set_image(std::move(image));
    PeReader r{bin->image_data(), uint64_t(bin->image_size())};

    if (r.size < 0x40 || r.u16(0) != 0x5a4d) {  // "MZ"
        diag.error("pe.dos", "missing DOS MZ signature");
        return nullptr;
    }
    const uint32_t pe_off = r.u32(0x3c);  // e_lfanew
    if (!r.in_range(pe_off, 24) || r.u32(pe_off) != 0x00004550) {  // "PE\0\0"
        diag.error("pe.signature", "missing PE signature at e_lfanew");
        return nullptr;
    }
    const uint64_t coff = uint64_t(pe_off) + 4;
    const uint16_t machine = r.u16(coff + 0);
    const uint16_t nsections = r.u16(coff + 2);
    const uint32_t symtab_ptr = r.u32(coff + 8);
    const uint32_t nsymbols = r.u32(coff + 12);
    const uint16_t opt_size = r.u16(coff + 16);
    const uint16_t characteristics = r.u16(coff + 18);
    bin->machine = machine;
    bin->is_little = true;
    const bool is_dll = (characteristics & 0x2000) != 0;

    switch (machine) {
        case kMachineAmd64: bin->arch = Arch::X86_64; bin->is_64 = true; break;
        case kMachineI386: bin->arch = Arch::X86_32; bin->is_64 = false; break;
        case kMachineArm64:
            diag.error("pe.machine",
                       "PE machine ARM64 (0xaa64) is not supported by this build "
                       "(supported: AMD64 PE32+, I386 PE32)");
            return nullptr;
        case kMachineArmNt:
            diag.error("pe.machine",
                       "PE machine ARMNT (0x01c4) is not supported by this build "
                       "(supported: AMD64 PE32+, I386 PE32)");
            return nullptr;
        default: {
            char buf[96];
            std::snprintf(buf, sizeof(buf),
                          "unsupported PE machine 0x%04x (supported: AMD64 PE32+, I386 PE32)",
                          machine);
            diag.error("pe.machine", buf);
            return nullptr;
        }
    }

    const uint64_t opt = coff + 20;
    if (!r.in_range(opt, opt_size) || opt_size < 96) {
        diag.error("pe.optional", "optional header missing or truncated");
        return nullptr;
    }
    const uint16_t magic = r.u16(opt);
    const bool pe32plus = magic == 0x20b;
    if (!pe32plus && magic != 0x10b) {
        diag.error("pe.optional", "unknown optional-header magic (not PE32/PE32+)");
        return nullptr;
    }
    if (pe32plus != bin->is_64) {
        diag.error("pe.optional", "optional-header class does not match the machine type");
        return nullptr;
    }
    // Field offsets differ between PE32 and PE32+ only where noted.
    const uint32_t entry_rva = r.u32(opt + 16);
    const uint64_t image_base = pe32plus ? r.u64(opt + 24) : r.u32(opt + 28);
    const uint32_t size_of_image = r.u32(opt + 56);
    const uint32_t size_of_headers = r.u32(opt + 60);
    const uint16_t subsystem = r.u16(opt + 68);
    const uint16_t dll_chars = r.u16(opt + 70);
    const uint32_t ndirs = r.u32(opt + (pe32plus ? 108 : 92));
    const uint64_t dirs = opt + (pe32plus ? 112 : 96);
    bin->image_base = image_base;
    bin->entry = entry_rva ? image_base + entry_rva : 0;
    bin->pie = (dll_chars & 0x0040) != 0;  // IMAGE_DLLCHARACTERISTICS_DYNAMIC_BASE
    set_x86_64_windows_abi(pe32plus);

    auto dir = [&](uint32_t idx) -> std::pair<uint32_t, uint32_t> {
        if (idx >= ndirs) return {0, 0};
        const uint64_t at = dirs + uint64_t(idx) * 8;
        if (!r.in_range(at, 8)) return {0, 0};
        return {r.u32(at), r.u32(at + 4)};
    };

    // --- COFF string table (long section/symbol names) ---------------------
    // It follows the COFF symbol table; its first dword is its own size.
    uint64_t strtab_off = 0;
    uint32_t strtab_size = 0;
    if (symtab_ptr && nsymbols) {
        const uint64_t after = uint64_t(symtab_ptr) + uint64_t(nsymbols) * 18;
        if (r.in_range(after, 4)) {
            strtab_off = after;
            strtab_size = r.u32(after);
            if (!r.in_range(strtab_off, strtab_size)) strtab_size = 0;
        }
    }
    auto long_name = [&](uint32_t off) -> std::string {
        if (!strtab_size || off >= strtab_size) return {};
        return r.cstr(strtab_off + off);
    };

    // --- sections ------------------------------------------------------------
    if (nsections > kMaxSections) {
        diag.error("pe.sections", "section count exceeds the PE specification maximum (96)");
        return nullptr;
    }
    const uint64_t sectab = opt + opt_size;
    if (!r.in_range(sectab, uint64_t(nsections) * 40)) {
        diag.error("pe.sections", "section table is truncated");
        return nullptr;
    }
    std::vector<SectionRaw> raw_sections;
    for (uint16_t i = 0; i < nsections; ++i) {
        const uint64_t s = sectab + uint64_t(i) * 40;
        SectionRaw sr;
        char namebuf[9] = {};
        std::memcpy(namebuf, r.base + s, 8);
        sr.name = namebuf;
        if (sr.name.size() > 1 && sr.name[0] == '/') {
            // "/<decimal offset>" into the COFF string table.
            const std::string ln = long_name(uint32_t(std::strtoul(sr.name.c_str() + 1, nullptr, 10)));
            if (!ln.empty()) sr.name = ln;
        }
        sr.vsize = r.u32(s + 8);
        sr.vaddr = r.u32(s + 12);
        sr.raw_size = r.u32(s + 16);
        sr.raw_ptr = r.u32(s + 20);
        sr.chars = r.u32(s + 36);
        raw_sections.push_back(sr);

        Section sec;
        sec.name = sr.name;
        sec.flags = sr.chars;
        sec.addr = image_base + sr.vaddr;
        // File-backed extent only: a section whose VirtualSize exceeds its
        // raw size has a zero-filled tail that is not in the file, and
        // claiming it would let vaddr_to_ptr read the next section's bytes.
        // A pure-BSS section (no raw data) gets an offset at EOF so reads
        // fail instead of landing in the headers.
        const uint32_t mapped = sr.vsize ? sr.vsize : sr.raw_size;
        sec.size = sr.raw_size ? std::min(mapped, sr.raw_size) : mapped;
        sec.offset = sr.raw_size ? sr.raw_ptr : r.size;
        sec.alloc = true;
        sec.executable = (sr.chars & 0x20000000) != 0;  // MEM_EXECUTE
        sec.writable = (sr.chars & 0x80000000) != 0;    // MEM_WRITE
        bin->sections.push_back(sec);

        Segment seg;
        seg.type = 1;  // PT_LOAD-shaped, for vaddr translation fallback
        seg.flags = ((sr.chars & 0x40000000) ? 4 : 0) | (sec.writable ? 2 : 0) |
                    (sec.executable ? 1 : 0);
        seg.vaddr = sec.addr;
        seg.offset = sr.raw_ptr;
        seg.filesz = sr.raw_size;
        seg.memsz = mapped;
        bin->segments.push_back(seg);
    }
    (void)size_of_image;

    // RVA -> file offset. Headers map 1:1 below SizeOfHeaders.
    auto rva_off = [&](uint32_t rva, uint64_t len = 1) -> int64_t {
        if (rva < size_of_headers && r.in_range(rva, len)) return int64_t(rva);
        for (const auto& s : raw_sections) {
            if (!s.raw_size || rva < s.vaddr) continue;
            const uint64_t delta = uint64_t(rva - s.vaddr);
            if (delta > s.raw_size || len > s.raw_size - delta) continue;
            const uint64_t off = uint64_t(s.raw_ptr) + delta;
            if (r.in_range(off, len)) return int64_t(off);
        }
        return -1;
    };
    auto rva_u32 = [&](uint32_t rva) -> uint32_t {
        const int64_t off = rva_off(rva, 4);
        return off < 0 ? 0 : r.u32(uint64_t(off));
    };
    auto rva_cstr = [&](uint32_t rva) -> std::string {
        const int64_t off = rva_off(rva, 1);
        return off < 0 ? std::string() : r.cstr(uint64_t(off));
    };
    auto in_exec = [&](uint64_t va) {
        const Section* s = bin->section_containing(va);
        return s && s->executable;
    };

    std::map<uint64_t, size_t> func_by_addr;  // VA -> index into bin->symbols
    auto add_function = [&](const std::string& name, uint64_t va, uint64_t size,
                            bool global) {
        auto it = func_by_addr.find(va);
        if (it != func_by_addr.end()) {
            Symbol& s = bin->symbols[it->second];
            if (size > s.size) s.size = size;
            // A real name beats a synthesised sub_<addr>.
            if (s.name.rfind("sub_", 0) == 0 && name.rfind("sub_", 0) != 0) s.name = name;
            s.global = s.global || global;
            return;
        }
        Symbol sym;
        sym.name = name;
        sym.value = va;
        sym.size = size;
        sym.kind = SymbolKind::Function;
        sym.source = SymbolSource::Dynamic;
        sym.defined = true;
        sym.global = global;
        func_by_addr[va] = bin->symbols.size();
        bin->symbols.push_back(sym);
    };

    // --- exports -------------------------------------------------------------
    size_t n_exports = 0, n_forwarders = 0;
    std::string export_dll_name;
    {
        const auto [erva, esize] = dir(kDirExport);
        const int64_t eoff = erva ? rva_off(erva, 40) : -1;
        if (eoff >= 0) {
            const uint64_t e = uint64_t(eoff);
            // IMAGE_EXPORT_DIRECTORY.Name: the DLL's own name, evidence for
            // which module these exports belong to (forwarders target it).
            export_dll_name = rva_cstr(r.u32(e + 12));
            const uint32_t ordinal_base = r.u32(e + 16);
            const uint32_t nfuncs = r.u32(e + 20);
            const uint32_t nnames = r.u32(e + 24);
            const uint32_t funcs_rva = r.u32(e + 28);
            const uint32_t names_rva = r.u32(e + 32);
            const uint32_t ords_rva = r.u32(e + 36);
            if (nfuncs > kMaxExports) {
                diag.warn("pe.exports", "export count exceeds the supported maximum; truncating");
            }
            const uint32_t nf = std::min<uint32_t>(nfuncs, uint32_t(kMaxExports));
            std::map<uint32_t, std::string> name_of_index;
            const uint32_t nn = std::min<uint32_t>(nnames, nf);
            for (uint32_t i = 0; i < nn; ++i) {
                const uint32_t name_rva = rva_u32(names_rva + i * 4);
                const int64_t ooff = rva_off(ords_rva + i * 2, 2);
                if (!name_rva || ooff < 0) continue;
                name_of_index[r.u16(uint64_t(ooff))] = rva_cstr(name_rva);
            }
            for (uint32_t i = 0; i < nf; ++i) {
                const uint32_t frva = rva_u32(funcs_rva + i * 4);
                if (!frva) continue;
                std::string name = name_of_index.count(i)
                                       ? name_of_index[i]
                                       : "ordinal_" + std::to_string(ordinal_base + i);
                // A forwarder RVA points back into the export directory at a
                // "DLL.Function" string; it is not code in this image.
                if (frva >= erva && uint64_t(frva) < uint64_t(erva) + esize) {
                    ++n_forwarders;
                    Symbol sym;
                    sym.name = name;
                    sym.value = 0;
                    sym.kind = SymbolKind::Function;
                    sym.source = SymbolSource::Dynamic;
                    sym.defined = false;
                    sym.global = true;
                    bin->symbols.push_back(sym);
                    continue;
                }
                const uint64_t va = image_base + frva;
                if (in_exec(va)) {
                    add_function(name, va, 0, true);
                } else {
                    Symbol sym;
                    sym.name = name;
                    sym.value = va;
                    sym.kind = SymbolKind::Object;
                    sym.source = SymbolSource::Dynamic;
                    sym.defined = true;
                    sym.global = true;
                    bin->symbols.push_back(sym);
                }
                ++n_exports;
            }
        }
    }

    // --- .pdata: exact function boundaries (PE32+ only) ----------------------
    size_t n_pdata = 0;
    {
        const auto [prva, psize] = dir(kDirException);
        const int64_t poff = prva ? rva_off(prva, 12) : -1;
        if (poff >= 0 && psize >= 12) {
            size_t count = psize / 12;
            if (count > kMaxPdata) {
                diag.warn("pe.pdata", ".pdata entry count exceeds the supported maximum; truncating");
                count = kMaxPdata;
            }
            for (size_t i = 0; i < count; ++i) {
                const uint64_t at = uint64_t(poff) + i * 12;
                if (!r.in_range(at, 12)) break;
                const uint32_t begin = r.u32(at);
                const uint32_t end = r.u32(at + 4);
                if (!begin || end <= begin) continue;
                const uint64_t va = image_base + begin;
                if (!in_exec(va)) continue;
                char nm[32];
                std::snprintf(nm, sizeof(nm), "sub_%llx", (unsigned long long)va);
                add_function(nm, va, end - begin, false);
                ++n_pdata;
            }
        } else if (pe32plus) {
            diag.warn("pe.pdata_missing",
                      "no exception directory (.pdata); function discovery falls back to "
                      "exports and the entry point");
        }
    }

    // --- imports (and delay-load imports) ------------------------------------
    size_t n_imports = 0, n_import_dlls = 0;
    auto parse_thunks = [&](uint32_t lookup_rva, uint32_t iat_rva,
                            const std::string& dll) {
        if (!lookup_rva) lookup_rva = iat_rva;
        const uint32_t entsz = pe32plus ? 8 : 4;
        const uint64_t ordinal_flag = pe32plus ? (1ull << 63) : (1ull << 31);
        for (size_t i = 0; i < kMaxImportEntries; ++i) {
            const int64_t off = rva_off(lookup_rva + uint32_t(i * entsz), entsz);
            if (off < 0) break;
            const uint64_t val = pe32plus ? r.u64(uint64_t(off)) : r.u32(uint64_t(off));
            if (!val) break;
            std::string name;
            if (val & ordinal_flag) {
                name = "ordinal_" + std::to_string(val & 0xffff);
            } else {
                // Hint (u16) followed by the name.
                name = rva_cstr(uint32_t(val) + 2);
            }
            if (name.empty()) continue;
            const uint64_t slot_va = image_base + iat_rva + i * entsz;
            Symbol sym;
            sym.name = name;
            sym.value = slot_va;  // the IAT slot that will hold its address
            sym.kind = SymbolKind::Function;
            sym.source = SymbolSource::Dynamic;
            sym.defined = false;
            sym.global = true;
            bin->symbols.push_back(sym);
            Relocation rel;
            rel.offset = slot_va;
            rel.type = kRelocImportSlot;
            rel.symbol = name;
            rel.has_symbol = true;
            bin->relocations.push_back(rel);
            ++n_imports;
            if (n_imports >= kMaxImportEntries) {
                diag.warn("pe.imports", "import count exceeds the supported maximum; truncating");
                return;
            }
        }
        (void)dll;
    };
    {
        const auto [irva, isize] = dir(kDirImport);
        (void)isize;
        for (size_t d = 0; irva && d < kMaxImportDlls; ++d) {
            const int64_t off = rva_off(irva + uint32_t(d * 20), 20);
            if (off < 0) break;
            const uint64_t at = uint64_t(off);
            const uint32_t oft = r.u32(at);
            const uint32_t name_rva = r.u32(at + 12);
            const uint32_t ft = r.u32(at + 16);
            if (!oft && !name_rva && !ft) break;
            const std::string dll = rva_cstr(name_rva);
            const size_t before = n_imports;
            parse_thunks(oft, ft, dll);
            ++n_import_dlls;
            diag.info("pe.imports", dll + ": " + std::to_string(n_imports - before) + " imports");
            if (n_imports >= kMaxImportEntries) break;
        }
        const auto [drva, dsize] = dir(kDirDelayImport);
        (void)dsize;
        for (size_t d = 0; drva && d < kMaxImportDlls; ++d) {
            const int64_t off = rva_off(drva + uint32_t(d * 32), 32);
            if (off < 0) break;
            const uint64_t at = uint64_t(off);
            const uint32_t attrs = r.u32(at);
            uint32_t name_rva = r.u32(at + 4);
            uint32_t iat_rva = r.u32(at + 12);
            uint32_t int_rva = r.u32(at + 16);
            if (!name_rva && !iat_rva && !int_rva) break;
            if (!(attrs & 1)) {
                // Old-style delay descriptors store virtual addresses.
                auto to_rva = [&](uint32_t va) {
                    return uint64_t(va) >= image_base ? uint32_t(uint64_t(va) - image_base) : va;
                };
                name_rva = to_rva(name_rva);
                iat_rva = to_rva(iat_rva);
                int_rva = to_rva(int_rva);
            }
            const std::string dll = rva_cstr(name_rva);
            const size_t before = n_imports;
            parse_thunks(int_rva, iat_rva, dll);
            ++n_import_dlls;
            diag.info("pe.delay_imports",
                      dll + ": " + std::to_string(n_imports - before) + " delay-load imports");
            if (n_imports >= kMaxImportEntries) break;
        }
    }

    // --- base relocations ------------------------------------------------------
    size_t n_base_relocs = 0;
    {
        const auto [rrva, rsize] = dir(kDirBaseReloc);
        uint32_t consumed = 0;
        while (rrva && consumed + 8 <= rsize) {
            const int64_t off = rva_off(rrva + consumed, 8);
            if (off < 0) break;
            const uint32_t page_rva = r.u32(uint64_t(off));
            const uint32_t block_size = r.u32(uint64_t(off) + 4);
            if (block_size < 8 || consumed + block_size > rsize) break;
            const size_t entries = (block_size - 8) / 2;
            for (size_t i = 0; i < entries; ++i) {
                const int64_t eoff = rva_off(rrva + consumed + 8 + uint32_t(i * 2), 2);
                if (eoff < 0) break;
                const uint16_t e = r.u16(uint64_t(eoff));
                const uint32_t type = e >> 12;
                if (type == 0) continue;  // ABSOLUTE: padding
                Relocation rel;
                rel.offset = image_base + page_rva + (e & 0xfff);
                rel.type = type;
                bin->relocations.push_back(rel);
                if (++n_base_relocs >= kMaxRelocations) break;
            }
            consumed += block_size;
            if (n_base_relocs >= kMaxRelocations) {
                diag.warn("pe.relocations",
                          "base relocation count exceeds the supported maximum; truncating");
                break;
            }
        }
    }

    // --- COFF symbol table (MinGW leaves one; MSVC usually does not) ----------
    size_t n_coff_named = 0;
    if (symtab_ptr && nsymbols && nsymbols <= kMaxCoffSymbols) {
        for (uint32_t i = 0; i < nsymbols; ++i) {
            const uint64_t at = uint64_t(symtab_ptr) + uint64_t(i) * 18;
            if (!r.in_range(at, 18)) break;
            const uint32_t name_word = r.u32(at);
            std::string name;
            if (name_word == 0) {
                name = long_name(r.u32(at + 4));
            } else {
                char buf[9] = {};
                std::memcpy(buf, r.base + at, 8);
                name = buf;
            }
            const uint32_t value = r.u32(at + 8);
            const int16_t section_number = int16_t(r.u16(at + 12));
            const uint16_t type = r.u16(at + 14);
            const uint8_t storage_class = r.base[at + 16];
            const uint8_t n_aux = r.base[at + 17];
            i += n_aux;  // auxiliary entries follow the symbol
            // Function type (derived type 2 in the high nibble), defined in a
            // section, external or static. In an image, Value is the VA
            // (MinGW) — accept an RVA-shaped value too by checking both.
            if (((type >> 4) & 0xf) != 2 || section_number < 1 ||
                section_number > int16_t(nsections))
                continue;
            if (storage_class != 2 && storage_class != 3) continue;
            if (name.empty() || name[0] == '.') continue;
            uint64_t va = value;
            if (!in_exec(va)) va = image_base + value;
            if (!in_exec(va)) continue;
            const bool had = func_by_addr.count(va) != 0;
            add_function(name, va, 0, storage_class == 2);
            if (!had) ++n_coff_named;
        }
    }

    // --- debug directory: CodeView PDB path, as evidence ----------------------
    {
        const auto [drva, dsize] = dir(kDirDebug);
        for (uint32_t at_rva = drva; drva && at_rva + 28 <= drva + dsize; at_rva += 28) {
            const int64_t off = rva_off(at_rva, 28);
            if (off < 0) break;
            const uint64_t at = uint64_t(off);
            if (r.u32(at + 12) != 2) continue;  // IMAGE_DEBUG_TYPE_CODEVIEW
            const uint32_t data_size = r.u32(at + 16);
            const uint32_t data_ptr = r.u32(at + 24);  // PointerToRawData (file offset)
            if (data_size > 24 && r.in_range(data_ptr, 4) &&
                std::memcmp(r.base + data_ptr, "RSDS", 4) == 0) {
                diag.info("pe.pdb", "CodeView PDB: " + r.cstr(uint64_t(data_ptr) + 24));
                bin->has_debug_info = true;
            }
        }
        const auto [trva, tsize] = dir(kDirTls);
        if (trva) {
            // IMAGE_TLS_DIRECTORY: AddressOfCallBacks is the fourth field
            // (VA-sized), pointing at a NULL-terminated array of callback
            // VAs. They run before the entry point, so they are functions.
            const int64_t toff = rva_off(trva, pe32plus ? 40 : 24);
            size_t n_callbacks = 0;
            if (toff >= 0) {
                const uint64_t callbacks_va =
                    pe32plus ? r.u64(uint64_t(toff) + 24)
                             : r.u32(uint64_t(toff) + 12);
                if (callbacks_va >= image_base) {
                    const uint32_t callbacks_rva =
                        uint32_t(callbacks_va - image_base);
                    const size_t entsz = pe32plus ? 8 : 4;
                    for (size_t i = 0; i < 1024; ++i) {
                        const int64_t coff2 =
                            rva_off(callbacks_rva + uint32_t(i * entsz), entsz);
                        if (coff2 < 0) break;
                        const uint64_t cb = pe32plus
                                                ? r.u64(uint64_t(coff2))
                                                : r.u32(uint64_t(coff2));
                        if (!cb) break;
                        if (in_exec(cb)) {
                            add_function("tls_callback_" +
                                             std::to_string(n_callbacks),
                                         cb, 0, false);
                            ++n_callbacks;
                        }
                    }
                }
            }
            diag.info("pe.tls", "TLS directory present (" + std::to_string(tsize) +
                                    " bytes, " + std::to_string(n_callbacks) +
                                    " callbacks enumerated)");
        }
        if (!pe32plus) {
            // IMAGE_LOAD_CONFIG_DIRECTORY32 carries the SafeSEH handler
            // table at offset 0x40 (table RVA, then count). Each entry
            // is the RVA of a handler body; those handlers are
            // reachable only through the fs:[0] chain, so enumerate
            // them as function seeds (bounded, executable-validated,
            // like TLS callbacks) instead of only reporting the count.
            // The fs:[0] registration chain itself remains
            // unreconstructed and is reported by name in the lifter.
            const auto [lrva, lsize] = dir(kDirLoadConfig);
            const int64_t loff = lrva ? rva_off(lrva, 72) : -1;
            if (loff >= 0 && lsize >= 72) {
                const uint32_t table_rva = r.u32(uint64_t(loff) + 64);
                const uint32_t handler_count = r.u32(uint64_t(loff) + 68);
                size_t n_handlers = 0;
                if (table_rva && handler_count &&
                    handler_count <= (1u << 16)) {
                    for (uint32_t i = 0; i < handler_count; ++i) {
                        const int64_t eoff =
                            rva_off(table_rva + 4 * i, 4);
                        if (eoff < 0) break;
                        const uint64_t va =
                            image_base + r.u32(uint64_t(eoff));
                        if (!in_exec(va)) continue;
                        add_function("seh_handler_" +
                                         std::to_string(n_handlers),
                                     va, 0, false);
                        ++n_handlers;
                    }
                }
                if (handler_count)
                    diag.info("pe.seh",
                              "SafeSEH handler table: " +
                                  std::to_string(handler_count) +
                                  " handlers, " +
                                  std::to_string(n_handlers) +
                                  " enumerated as functions (the fs:[0] "
                                  "SEH chain is not reconstructed)");
            }
        }
    }

    // --- DWARF frame FDEs: exact function boundaries -------------------------
    // MinGW PE32 images carry .debug_frame (MSVC PE32 has neither it nor
    // .pdata); each FDE names a function's [pc, pc+range) exactly, which
    // is the PE32 equivalent of the PE32+ .pdata table. Only the FDE
    // header is read; unwind instructions are not decoded.
    size_t n_fde = 0;
    for (const auto& sec : raw_sections) {
        // A long section name (".debug_frame" is 12 chars) travels through
        // the COFF string table, which a stripped image may not keep, so
        // an unresolved "/<offset>" name is also a candidate; the CIE
        // check below is what actually identifies a frame section.
        const bool named = sec.name == ".debug_frame" ||
                           sec.name == ".eh_frame" ||
                           (!sec.name.empty() && sec.name[0] == '/');
        if (!named) continue;
        if (!sec.raw_size || !r.in_range(sec.raw_ptr, sec.raw_size)) continue;
        {
            // First entry must be a CIE (id all-ones in .debug_frame,
            // zero in .eh_frame) with a plausible length.
            const uint32_t len0 = r.u32(sec.raw_ptr);
            if (len0 < 8 || uint64_t(sec.raw_ptr) + 4 + len0 >
                                uint64_t(sec.raw_ptr) + sec.raw_size)
                continue;
            const uint32_t cie0 = r.u32(uint64_t(sec.raw_ptr) + 4);
            if (cie0 != 0xffffffffu && cie0 != 0) continue;
        }
        const uint64_t sec_end = uint64_t(sec.raw_ptr) + sec.raw_size;
        uint64_t at = sec.raw_ptr;
        const uint32_t ptrsz = pe32plus ? 8 : 4;
        while (at + 8 <= sec_end && n_fde < (1u << 20)) {
            uint32_t len32 = r.u32(at);
            uint64_t hdr = 4, entry_len = len32;
            bool dwarf64 = false;
            if (len32 == 0xffffffffu) {
                entry_len = r.u64(at + 4);
                hdr = 12;
                dwarf64 = true;
            }
            if (entry_len < hdr + 2 * ptrsz || at + hdr + entry_len > sec_end)
                break;
            const uint64_t cie_id = dwarf64 ? r.u64(at + hdr) : r.u32(at + hdr);
            const bool is_cie = cie_id == (dwarf64 ? ~0ull : 0xffffffffull) ||
                                cie_id == 0;
            if (!is_cie) {
                const uint64_t body = at + hdr + (dwarf64 ? 8 : 4);
                uint64_t begin = pe32plus ? r.u64(body) : r.u32(body);
                const uint64_t range =
                    pe32plus ? r.u64(body + ptrsz) : r.u32(body + ptrsz);
                if (!in_exec(begin) && in_exec(image_base + begin))
                    begin = image_base + begin;  // RVA-shaped FDE
                if (range && range < (1ull << 31) && in_exec(begin)) {
                    char nm[32];
                    std::snprintf(nm, sizeof(nm), "sub_%llx",
                                  (unsigned long long)begin);
                    const bool had = func_by_addr.count(begin) != 0;
                    add_function(nm, begin, range, false);
                    if (!had) ++n_fde;
                }
            }
            at += hdr + entry_len;
        }
        if (n_fde)
            diag.info("pe.fde", sec.name + ": " + std::to_string(n_fde) +
                                    " functions from DWARF frame FDEs");
    }

    // Stripped PE32 (the MSVC shape: no COFF symbols, no .pdata) leaves
    // exports and the entry point as the only seeds, and every internal
    // function would be missed. Direct call targets are evidence: an
    // E8 rel32 whose target starts with a recognisable prologue is a
    // function entry. This runs only when no symbol/pdata seeds exist,
    // so a symbol-bearing image never gains guessed functions.
    size_t n_discovered = 0;
    if (!pe32plus && n_coff_named == 0 && n_pdata == 0 && n_fde == 0) {
        std::map<uint64_t, int> hits;
        for (const auto& sec : raw_sections) {
            if (!(sec.chars & 0x20000000) || !sec.raw_size) continue;
            const uint64_t base_off = sec.raw_ptr;
            if (!r.in_range(base_off, sec.raw_size)) continue;
            for (uint32_t i = 0; i + 5 <= sec.raw_size; ++i) {
                if (r.base[base_off + i] != 0xe8) continue;
                const int32_t rel = int32_t(r.u32(base_off + i + 1));
                const int64_t target_rva =
                    int64_t(sec.vaddr) + i + 5 + rel;
                if (target_rva <= 0 || target_rva > 0xffffffffll) continue;
                const uint64_t va = image_base + uint64_t(target_rva);
                if (!in_exec(va) || func_by_addr.count(va)) continue;
                const int64_t toff = rva_off(uint32_t(target_rva), 5);
                if (toff < 0) continue;
                const uint8_t* b = r.base + toff;
                const bool strong =
                    (b[0] == 0x55 && b[1] == 0x8b && b[2] == 0xec) ||  // push ebp; mov ebp,esp
                    (b[0] == 0x55 && b[1] == 0x89 && b[2] == 0xe5) ||  // push ebp; mov ebp,esp
                    (b[0] == 0x8b && b[1] == 0xff && b[2] == 0x55);    // mov edi,edi; push ebp
                const bool weak = b[0] == 0x83 && b[1] == 0xec;        // sub esp,imm8
                if (strong) hits[va] += 2;
                else if (weak) hits[va] += 1;
            }
        }
        for (const auto& [va, score] : hits) {
            if (score < 2 || n_discovered >= 100000) continue;
            char nm[32];
            std::snprintf(nm, sizeof(nm), "sub_%llx", (unsigned long long)va);
            add_function(nm, va, 0, false);
            ++n_discovered;
        }
        if (n_discovered)
            diag.info("pe.discovery",
                      "stripped PE32: " + std::to_string(n_discovered) +
                          " internal functions discovered from direct call "
                          "targets with a prologue (no COFF symbols/.pdata)");
    }

    // Entry point as a named function when nothing else claimed it, so an
    // export-less, .pdata-less image still decompiles from somewhere real.
    if (bin->entry && in_exec(bin->entry) && !func_by_addr.count(bin->entry))
        add_function(is_dll ? "DllEntryPoint" : "entry", bin->entry, 0, false);

    // Bound every defined function whose size no directory recorded
    // (exports, entry, TLS/SEH seeds, PE32 call-target discovery) by the
    // next known function in the same executable section, else the
    // section end. Exact .pdata/FDE sizes are left untouched. Without a
    // bound the discovery stage gets no end hint for these seeds and a
    // size-0 export at the top of .text can claim the whole section.
    size_t n_sized = 0;
    {
        std::vector<Symbol*> funcs;
        for (auto& s : bin->symbols)
            if (s.defined && s.kind == SymbolKind::Function && s.value && in_exec(s.value))
                funcs.push_back(&s);
        std::sort(funcs.begin(), funcs.end(),
                  [](const Symbol* a, const Symbol* b) { return a->value < b->value; });
        for (size_t i = 0; i < funcs.size(); ++i) {
            if (funcs[i]->size) continue;
            const Section* sec = bin->section_containing(funcs[i]->value);
            uint64_t limit = sec ? sec->addr + sec->size : funcs[i]->value;
            for (size_t k = i + 1; k < funcs.size(); ++k) {
                if (funcs[k]->value <= funcs[i]->value) continue;
                if (sec && funcs[k]->value < limit) limit = funcs[k]->value;
                break;
            }
            if (limit > funcs[i]->value && limit - funcs[i]->value < (1ull << 20)) {
                funcs[i]->size = limit - funcs[i]->value;
                ++n_sized;
            }
        }
    }

    bin->has_symbols = !bin->symbols.empty();
    // DllCharacteristics facts that change how the image may be treated:
    // ASLR (DYNAMIC_BASE), NX (NX_COMPAT), CFG (GUARD_CF), NO_SEH.
    std::string dll_chars_str;
    if (dll_chars & 0x0040) dll_chars_str += " ASLR";
    if (dll_chars & 0x0100) dll_chars_str += " NX";
    if (dll_chars & 0x4000) dll_chars_str += " CFG";
    if (dll_chars & 0x0400) dll_chars_str += " NO_SEH";
    diag.info("pe.loaded",
              std::string("loaded PE ") + (pe32plus ? "PE32+ x86-64" : "PE32 x86-32") +
                  (is_dll ? " DLL" : " EXE") +
                  (export_dll_name.empty() ? "" : " '" + export_dll_name + "'") +
                  " subsystem " + std::to_string(subsystem) +
                  (dll_chars_str.empty() ? "" : " dll_chars:" + dll_chars_str) +
                  " (" + std::to_string(bin->sections.size()) + " sections, " +
                  std::to_string(n_exports) + " exports, " +
                  std::to_string(n_forwarders) + " forwarders, " +
                  std::to_string(n_pdata) + " .pdata functions, " +
                  std::to_string(n_fde) + " FDE functions, " +
                  std::to_string(n_discovered) + " discovered functions, " +
                  std::to_string(n_sized) + " size-bounded functions, " +
                  std::to_string(n_imports) + " imports from " +
                  std::to_string(n_import_dlls) + " DLLs, " +
                  std::to_string(n_base_relocs) + " base relocations, " +
                  std::to_string(n_coff_named) + " COFF-named functions)" +
                  (bin->image_mapped() ? ", mapped" : ", buffered"));
    return bin;
}

}  // namespace binoryx
