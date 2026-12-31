// BINORYX — core types shared by every stage of the decompilation pipeline.
// SPDX-License-Identifier: MIT
#pragma once

#include <cstddef>
#include <cstdint>
#include <cstring>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

#include "binoryx/core/image.hpp"

#ifndef BINORYX_VERSION
#define BINORYX_VERSION "1.0.0"
#endif
#include <cstdlib>
namespace binoryx_env {
inline const char* get(const char* binoryx_name) {
    return std::getenv(binoryx_name);
}
}  // namespace binoryx_env

namespace binoryx {

enum class Arch { Unknown = 0, X86_64 = 1, AArch64 = 2, ARM32 = 3, X86_32 = 4 };
enum class BinFormat { Unknown = 0, ELF = 1, PE = 2 };

const char* arch_name(Arch a);
const char* format_name(BinFormat f);

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------
enum class Severity { Info = 0, Warning = 1, Error = 2 };

struct Diagnostic {
    Severity severity = Severity::Info;
    std::string code;      // stable machine-readable code, e.g. "elf.bad_shstrndx"
    std::string message;
    uint64_t address = 0;  // 0 when not address-specific
};

class DiagnosticSink {
public:
    void add(Severity s, std::string code, std::string message, uint64_t address = 0) {
        items_.push_back(Diagnostic{s, std::move(code), std::move(message), address});
    }
    void info(std::string code, std::string msg, uint64_t addr = 0) {
        add(Severity::Info, std::move(code), std::move(msg), addr);
    }
    void warn(std::string code, std::string msg, uint64_t addr = 0) {
        add(Severity::Warning, std::move(code), std::move(msg), addr);
    }
    void error(std::string code, std::string msg, uint64_t addr = 0) {
        add(Severity::Error, std::move(code), std::move(msg), addr);
    }
    const std::vector<Diagnostic>& items() const { return items_; }
    bool has_errors() const {
        for (const auto& d : items_)
            if (d.severity == Severity::Error) return true;
        return false;
    }
    void clear() { items_.clear(); }

private:
    std::vector<Diagnostic> items_;
};

// ---------------------------------------------------------------------------
// Loaded binary image
// ---------------------------------------------------------------------------
struct Section {
    std::string name;
    uint32_t type = 0;
    uint64_t flags = 0;
    uint64_t addr = 0;
    uint64_t offset = 0;
    uint64_t size = 0;
    bool alloc = false;
    bool writable = false;
    bool executable = false;
};

struct Segment {
    uint32_t type = 0;
    uint32_t flags = 0;
    uint64_t vaddr = 0;
    uint64_t offset = 0;
    uint64_t filesz = 0;
    uint64_t memsz = 0;
};

enum class SymbolKind { Unknown, Function, Object, Section, File, Tls };
enum class SymbolSource { Static, Dynamic };

struct Symbol {
    std::string name;
    uint64_t value = 0;
    uint64_t size = 0;
    SymbolKind kind = SymbolKind::Unknown;
    SymbolSource source = SymbolSource::Static;
    bool defined = false;
    bool global = false;
    bool weak = false;
    uint16_t shndx = 0;
    // GNU symbol versioning (.gnu.version / DT_VERNEED / DT_VERDEF, the
    // pyelftools gnuversions model): `version` is e.g. "GLIBC_2.2.5",
    // `version_library` the DT_NEEDED file that must provide it (empty for
    // a version this binary itself defines), and `version_default` is false
    // for a hidden (@@ vs @) non-default version.  Empty when unversioned.
    // The plain `name` stays version-free so callers match imports by name.
    std::string version;
    std::string version_library;
    bool version_default = true;
    // STT_GNU_IFUNC: an indirect function whose resolver returns the real
    // implementation address.  kind is Function (it is callable code and a
    // discovery seed); this flag records that it is a resolver.
    bool ifunc = false;
    uint8_t visibility = 0;  // ST_VISIBILITY: 0 default, 1 internal, 2 hidden, 3 protected
};

struct Relocation {
    uint64_t offset = 0;
    uint32_t type = 0;
    uint64_t addend = 0;
    std::string symbol;
    bool has_symbol = false;
};

// A parsed, mapped binary. Owns its bytes; every other stage borrows from it.
//
// The bytes are a read-only view of the file (`binoryx::Image`), memory-mapped
// where the platform allows it, so a multi-gigabyte input does not have to fit
// in the heap. `image_data()`, `image_size()` and `bytes()` behave exactly as
// they did when the image was a std::vector; `image()` now returns the view
// type instead of the vector, which offers the same `data()`/`size()`/
// `begin()`/`end()`/`operator[]` surface.
class Binary {
public:
    std::string path;
    BinFormat format = BinFormat::Unknown;
    Arch arch = Arch::Unknown;
    bool is_64 = true;
    bool is_little = true;
    uint16_t machine = 0;
    uint64_t entry = 0;
    uint64_t image_base = 0;   // lowest PT_LOAD vaddr
    bool pie = false;
    bool has_symbols = false;
    bool has_debug_info = false;

    std::vector<Section> sections;
    std::vector<Segment> segments;
    std::vector<Symbol> symbols;
    std::vector<Relocation> relocations;
    // From PT_DYNAMIC (DT_NEEDED / DT_SONAME); empty for static binaries
    // and for formats without a dynamic segment.
    std::vector<std::string> needed_libraries;
    std::string soname;
    // PT_NOTE facts (parsed from the segment, so they survive section-header
    // stripping): GNU build-id as hex, the NT_GNU_ABI_TAG description
    // (e.g. "Linux 3.2.0"), and decoded NT_GNU_PROPERTY_TYPE_0 features
    // (e.g. "x86 feature: IBT, SHSTK", "AArch64 feature: BTI, PAC").
    std::string build_id;
    std::string abi_tag;
    std::vector<std::string> gnu_properties;
    // Remaining PT_DYNAMIC facts that change how imports resolve.
    std::string runpath;   // DT_RUNPATH
    std::string rpath;     // DT_RPATH (legacy)
    uint64_t dynamic_flags = 0;    // DT_FLAGS
    uint64_t dynamic_flags_1 = 0;  // DT_FLAGS_1 (DF_1_PIE, DF_1_NOW, ...)
    bool bind_now = false;         // DT_BIND_NOW or DF_BIND_NOW/DF_1_NOW

    void set_image(Image image) { image_ = std::move(image); }
    void set_image(std::vector<uint8_t> bytes) { image_ = Image::from_bytes(std::move(bytes)); }
    const Image& image() const { return image_; }
    const uint8_t* image_data() const { return image_.data(); }
    size_t image_size() const { return image_.size(); }
    // True when the image is a file mapping rather than a heap copy.
    bool image_mapped() const { return image_.mapped(); }

    const Section* section_by_name(std::string_view name) const {
        for (const auto& s : sections)
            if (s.name == name) return &s;
        return nullptr;
    }
    const Section* section_containing(uint64_t vaddr) const {
        for (const auto& s : sections)
            if (s.alloc && s.size && vaddr >= s.addr && vaddr < s.addr + s.size) return &s;
        return nullptr;
    }
    // Translate a virtual address into a pointer into the file image.
    // All the address arithmetic below is done in 64 bits and without relying
    // on wrap-around: a section may live past the 4 GiB mark, and a malformed
    // header may hold an address near UINT64_MAX.
    const uint8_t* vaddr_to_ptr(uint64_t vaddr, size_t len = 1) const {
        const uint64_t n = uint64_t(len);
        for (const auto& s : sections) {
            if (!s.alloc || !s.size) continue;
            if (vaddr < s.addr) continue;
            const uint64_t delta = vaddr - s.addr;
            if (delta > s.size || n > s.size - delta) continue;
            const uint64_t off = s.offset + delta;   // may exceed 32 bits
            if (const uint8_t* p = image_.at(off, len)) return p;
        }
        for (const auto& p : segments) {
            if (vaddr < p.vaddr) continue;
            const uint64_t delta = vaddr - p.vaddr;
            if (delta > p.filesz || n > p.filesz - delta) continue;
            const uint64_t off = p.offset + delta;
            if (const uint8_t* q = image_.at(off, len)) return q;
        }
        return nullptr;
    }
    bool readable(uint64_t vaddr, size_t len = 1) const { return vaddr_to_ptr(vaddr, len) != nullptr; }

    // Read a NUL-terminated string from a virtual address (bounded).
    std::string read_cstring(uint64_t vaddr, size_t max_len = 4096) const {
        std::string out;
        for (size_t i = 0; i < max_len; ++i) {
            const uint8_t* p = vaddr_to_ptr(vaddr + i, 1);
            if (!p || *p == 0) break;
            out.push_back(static_cast<char>(*p));
        }
        return out;
    }

    uint64_t read_u64(uint64_t vaddr) const {
        uint64_t v = 0;
        const uint8_t* p = vaddr_to_ptr(vaddr, 8);
        if (!p) return 0;
        std::memcpy(&v, p, 8);
        return is_little ? v : __builtin_bswap64(v);
    }
    uint32_t read_u32(uint64_t vaddr) const {
        uint32_t v = 0;
        const uint8_t* p = vaddr_to_ptr(vaddr, 4);
        if (!p) return 0;
        std::memcpy(&v, p, 4);
        return is_little ? v : __builtin_bswap32(v);
    }

    // Raw file bytes, for format readers that work on the whole image.
    const uint8_t* bytes() const { return image_.empty() ? nullptr : image_.data(); }
    size_t size() const { return image_.size(); }

private:
    Image image_;
};

}  // namespace binoryx
