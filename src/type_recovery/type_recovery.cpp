// BINORYX — type and naming recovery.
// SPDX-License-Identifier: MIT

#include "binoryx/types/type_recovery.hpp"
#include "binoryx/core/core.hpp"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <cstring>
#include <functional>
#include <utility>
#include <cstdlib>
#include <map>
#include <set>
#include <memory>
#include <mutex>

#include "binoryx/analyses/naming.hpp"
#include "binoryx/analysis/string_evidence.hpp"
#include "binoryx/binary/dwarf.hpp"
#include "binoryx/architecture/arch.hpp"

namespace binoryx {
namespace {
namespace {

// Recover a string that the image stores XOR-encrypted under a single-byte key,
// at an address code has been seen to use.
//
// This used to sweep all 256 keys and keep the longest run that was half
// letters, which is how lowercase prose under the wrong key (a 0x26 XOR maps
// a-z onto A-Z) turned into a confident-looking annotation.  It now defers to
// the same evidence tests the section scan uses, so the two stages cannot
// disagree about the same bytes: the plaintext must read as prose, it must end
// at its own terminator, it must start at a word boundary, and no other key may
// explain the bytes as well.
bool detect_xor_string(const Binary& bin, uint64_t addr, uint8_t& key, std::string& text,
                       int& len) {
    const uint8_t* base = bin.vaddr_to_ptr(addr, 1);
    if (!base) return false;
    size_t avail = 0;
    bool at_section_start = false;
    if (const Section* s = bin.section_containing(addr)) {
        avail = size_t(s->addr + s->size - addr);
        at_section_start = addr == s->addr;
        // Clamp to the bytes the file actually stores: a section's in-memory
        // size can exceed its file extent (.bss, or padding).
        if (s->offset < bin.image_size()) {
            const size_t file_left = bin.image_size() - size_t(s->offset);
            const size_t from_here =
                (addr >= s->addr) ? file_left - size_t(addr - s->addr) : 0;
            avail = std::min(avail, from_here);
        } else {
            avail = 0;
        }
    }
    if (avail == 0) return false;
    avail = std::min<size_t>(avail, 512);
    if (avail < kMinStringLen) return false;

    // Every key that opens a run of at least eight printable bytes, tested for
    // the full evidence.  Best first: a proven terminator, then length, then
    // prose quality, then the lowest key.
    auto stronger = [](const StringEvidence& a, const StringEvidence& b) {
        if (a.terminated != b.terminated) return a.terminated;
        if (a.len != b.len) return a.len > b.len;
        if (a.score != b.score) return a.score > b.score;
        return a.key < b.key;
    };
    StringEvidence best;
    bool have = false;
    for (int k = 0; k < 256; ++k) {
        const size_t run = printable_run(base, avail, uint8_t(k), avail);
        if (run < kMinStringLen) continue;
        // A nonzero key has to show the plaintext's terminator -- the byte that
        // equals the key -- inside its run.  Checking that first costs a scan
        // and skips the full prose test for the 255 keys that do not.
        if (k != 0) {
            size_t j = 0;
            while (j < run && base[j] != uint8_t(k)) ++j;
            if (j >= run) continue;
        }
        StringEvidence ev;
        if (!xor_string_evidence(base, avail, run, uint8_t(k), at_section_start, ev,
                                 true)) continue;
        if (!have || stronger(ev, best)) {
            best = ev;
            have = true;
        }
    }
    if (!have) return false;
    // Plain data needs no key; a key is only reported when it is the only
    // explanation of the bytes.
    if (best.key != 0 && key_is_ambiguous(base, best.len, best.key, best.score)) return false;
    key = best.key;
    len = int(best.len);
    text = best.text;
    return true;
}

}  // namespace


bool op_is_signed_evidence(Op op) {
    switch (op) {
        case Op::Lt:
        case Op::Le:
        case Op::Gt:
        case Op::Ge:
        case Op::SDiv:
        case Op::SMod:
        case Op::Sar: return true;
        default: return false;
    }
}

bool op_is_unsigned_evidence(Op op) {
    switch (op) {
        case Op::ULt:
        case Op::ULe:
        case Op::UGt:
        case Op::UGe:
        case Op::UDiv:
        case Op::UMod:
        case Op::Shr: return true;
        default: return false;
    }
}

std::string type_for(uint8_t width, bool is_signed, bool is_pointer) {
    if (is_pointer) return "uint8_t *";
    return ArchInfo::ctype(width, is_signed);
}

}  // namespace

// ---------------------------------------------------------------------------
// C++ (Itanium ABI) recovery: vtables, RTTI, class hierarchy.
//
// Evidence rules (no evidence, no claim):
//   * A type_info object is claimed only when its first word's relocation
//     names a __cxxabiv1 type_info vtable (_ZTVN10__cxxabiv1...E, which
//     also proves the kind: class / si / vmi) or, in a non-PIE image, the
//     stored word equals that vtable's address point in the image; and its
//     second word points at a string that parses as a mangled type name.
//   * A vtable address point is claimed only when the word at AP-2*ptr is
//     an offset-to-top (small, pointer-aligned, no relocation — it is a
//     plain integer in the ABI), the word at AP-ptr resolves to a proven
//     type_info, and at least one following slot resolves (relocation or
//     stored pointer) to executable code or __cxa_pure_virtual.  A _ZTV
//     symbol corroborates and bounds the group; it is never sufficient
//     alone, and its absence (stripped / hidden visibility) is not fatal
//     when the structural evidence above is complete.
//   * Base-class edges come only from the si/vmi type_info layout.
//   * A thunk is claimed only from a _ZTh/_ZTv/_ZTc symbol name.
// ---------------------------------------------------------------------------
namespace {

struct CppImage {
    const Binary& bin;
    uint64_t ptr;  // pointer width in bytes
    std::map<uint64_t, RelocSlotEvidence> reloc_by_slot;
    std::map<std::string, std::set<uint64_t>> defined_by_name;
    std::map<uint64_t, std::vector<std::string>> symbols_at;
    std::map<uint64_t, uint64_t> object_size_at;

    explicit CppImage(const Binary& b) : bin(b), ptr(b.is_64 ? 8 : 4) {
        register_relocation_evidence(bin);
        if (auto ev = relocation_evidence())
            for (const auto& e : *ev) reloc_by_slot.emplace(e.slot, e);
        for (const auto& s : bin.symbols) {
            if (!s.defined || s.name.empty()) continue;
            defined_by_name[s.name].insert(s.value);
            symbols_at[s.value].push_back(s.name);
            if (s.size) object_size_at[s.value] = std::max(object_size_at[s.value], s.size);
        }
    }

    // Stored pointer-sized word at addr (0 when unreadable).
    uint64_t word(uint64_t addr) const {
        const uint8_t* p = bin.vaddr_to_ptr(addr, size_t(ptr));
        if (!p) return 0;
        uint64_t v = 0;
        for (uint64_t i = 0; i < ptr; ++i) {
            const uint64_t idx = bin.is_little ? i : (ptr - 1 - i);
            v |= uint64_t(p[idx]) << (8 * i);
        }
        if (ptr == 4 && (v & 0x80000000ull)) v |= 0xffffffff00000000ull;
        return v;
    }
    bool readable(uint64_t addr) const { return bin.vaddr_to_ptr(addr, size_t(ptr)) != nullptr; }
    const RelocSlotEvidence* reloc(uint64_t slot) const {
        auto it = reloc_by_slot.find(slot);
        return it == reloc_by_slot.end() ? nullptr : &it->second;
    }
    // Resolve a pointer slot to (target, symbol): relocation evidence first
    // (the file word is zero in a PIE), then the stored word (non-PIE).
    // target==0 with a symbol means an external symbol of that name.
    std::pair<uint64_t, std::string> resolve(uint64_t slot) const {
        if (const RelocSlotEvidence* e = reloc(slot)) {
            if (e->ambiguous) return {0, e->symbol};
            return {e->target, e->symbol};
        }
        return {word(slot), {}};
    }
    bool is_executable(uint64_t addr) const {
        const Section* s = bin.section_containing(addr);
        return s && s->executable;
    }
    bool is_data(uint64_t addr) const {
        const Section* s = bin.section_containing(addr);
        return s && s->alloc && !s->executable;
    }
};

// Demangle-lite for a mangled *type* name as stored in type_info
// ("5Shape", "N3foo3BarE", "St6vectorIiE" -> "std::vector<...>").
// Returns empty unless the whole string parses; template arguments are
// skipped with balance checking and rendered as <...> rather than guessed.
bool parse_mangled_type(const std::string& s, size_t& pos, std::string& out, int depth);

bool parse_source_name(const std::string& s, size_t& pos, std::string& out) {
    if (pos >= s.size() || !std::isdigit((unsigned char)s[pos])) return false;
    size_t len = 0;
    while (pos < s.size() && std::isdigit((unsigned char)s[pos])) {
        len = len * 10 + size_t(s[pos] - '0');
        ++pos;
        if (len > s.size()) return false;
    }
    if (len == 0 || pos + len > s.size()) return false;
    for (size_t i = 0; i < len; ++i) {
        const char c = s[pos + i];
        if (!std::isalnum((unsigned char)c) && c != '_' && c != '$') return false;
    }
    out = s.substr(pos, len);
    pos += len;
    return true;
}

bool skip_template_args(const std::string& s, size_t& pos) {
    // pos at 'I'; skip to matching 'E', honouring nested I...E and
    // length-prefixed names (whose bytes may contain 'E').
    if (pos >= s.size() || s[pos] != 'I') return false;
    ++pos;
    int depth = 1;
    while (pos < s.size() && depth > 0) {
        const char c = s[pos];
        if (std::isdigit((unsigned char)c)) {
            std::string tmp;
            if (!parse_source_name(s, pos, tmp)) return false;
        } else if (c == 'I') {
            ++depth; ++pos;
        } else if (c == 'E') {
            --depth; ++pos;
        } else if (std::isalnum((unsigned char)c) || c == '_') {
            ++pos;
        } else {
            return false;
        }
    }
    return depth == 0;
}

bool parse_mangled_type(const std::string& s, size_t& pos, std::string& out, int depth) {
    if (depth > 8 || pos >= s.size()) return false;
    // Qualifiers / pointer-ish prefixes that can precede a class name in a
    // type_info name for the class itself are rare; accept K (const) only.
    if (s[pos] == 'K') ++pos;
    if (pos >= s.size()) return false;
    if (s[pos] == 'N') {  // nested name N <components> E
        ++pos;
        std::string joined;
        bool any = false;
        while (pos < s.size() && s[pos] != 'E') {
            std::string comp;
            if (s.compare(pos, 2, "St") == 0) { comp = "std"; pos += 2; }
            else if (!parse_source_name(s, pos, comp)) return false;
            if (pos < s.size() && s[pos] == 'I') {
                if (!skip_template_args(s, pos)) return false;
                comp += "<...>";
            }
            if (any) joined += "::";
            joined += comp;
            any = true;
        }
        if (!any || pos >= s.size() || s[pos] != 'E') return false;
        ++pos;
        out = joined;
        return true;
    }
    if (s.compare(pos, 2, "St") == 0) {
        pos += 2;
        std::string comp;
        if (!parse_source_name(s, pos, comp)) return false;
        out = "std::" + comp;
    } else if (!parse_source_name(s, pos, out)) {
        return false;
    }
    if (pos < s.size() && s[pos] == 'I') {
        if (!skip_template_args(s, pos)) return false;
        out += "<...>";
    }
    return true;
}

std::string demangle_lite(const std::string& mangled) {
    size_t pos = 0;
    std::string out;
    if (!parse_mangled_type(mangled, pos, out, 0)) return {};
    if (pos != mangled.size()) return {};
    return out;
}

// Which __cxxabiv1 type_info vtable a symbol names, if any.
bool cxxabi_type_info_kind(const std::string& sym, CppClass::Kind& kind) {
    if (sym == "_ZTVN10__cxxabiv117__class_type_infoE") {
        kind = CppClass::Kind::Class; return true;
    }
    if (sym == "_ZTVN10__cxxabiv120__si_class_type_infoE") {
        kind = CppClass::Kind::SingleInheritance; return true;
    }
    if (sym == "_ZTVN10__cxxabiv121__vmi_class_type_infoE") {
        kind = CppClass::Kind::VirtualMultiple; return true;
    }
    return false;
}

bool is_pure_virtual_symbol(const std::string& sym) {
    return sym == "__cxa_pure_virtual" || sym == "__cxa_deleted_virtual";
}

// _ZThn16_... / _ZTh8_... / _ZTv0_n12_... / _ZTch... : thunk symbols.
bool parse_thunk_symbol(const std::string& sym, int64_t& adjust) {
    adjust = 0;
    if (sym.rfind("_ZTh", 0) == 0) {
        size_t pos = 4;
        bool neg = false;
        if (pos < sym.size() && sym[pos] == 'n') { neg = true; ++pos; }
        if (pos >= sym.size() || !std::isdigit((unsigned char)sym[pos])) return false;
        int64_t v = 0;
        while (pos < sym.size() && std::isdigit((unsigned char)sym[pos]))
            v = v * 10 + (sym[pos++] - '0');
        adjust = neg ? -v : v;
        return true;
    }
    return sym.rfind("_ZTv", 0) == 0 || sym.rfind("_ZTc", 0) == 0;
}

struct CppBuilder {
    CppImage img;
    CppRecovery rec;
    std::map<uint64_t, size_t> class_by_rtti;   // rtti -> index in rec.classes
    std::map<uint64_t, size_t> vtable_by_ap;    // AP -> index in rec.vtables
    // __cxxabiv1 type_info vtable address points defined in this image
    // (non-PIE / static libstdc++): AP -> kind.
    std::map<uint64_t, CppClass::Kind> abi_vtable_aps;

    explicit CppBuilder(const Binary& bin) : img(bin) {
        for (const auto& [name, addrs] : img.defined_by_name) {
            CppClass::Kind kind;
            if (!cxxabi_type_info_kind(name, kind)) continue;
            for (uint64_t a : addrs) abi_vtable_aps[a + 2 * img.ptr] = kind;
        }
    }

    // Validate a type_info object at `addr`; on success record the class
    // (once) and return its index, else -1.  `depth` bounds base chasing.
    int prove_type_info(uint64_t addr, int depth) {
        auto it = class_by_rtti.find(addr);
        if (it != class_by_rtti.end()) return int(it->second);
        if (depth > 16 || !img.is_data(addr) || !img.readable(addr + img.ptr))
            return -1;
        CppClass cls;
        cls.rtti = addr;
        // Word 0: vptr to a __cxxabiv1 type_info vtable address point.
        const auto [vptr_target, vptr_symbol] = img.resolve(addr);
        CppClass::Kind kind;
        if (!vptr_symbol.empty() && cxxabi_type_info_kind(vptr_symbol, kind)) {
            cls.kind = kind;
            cls.evidence.push_back("type_info vptr relocation names " + vptr_symbol);
        } else if (auto ait = abi_vtable_aps.find(vptr_target);
                   ait != abi_vtable_aps.end()) {
            cls.kind = ait->second;
            cls.evidence.push_back("type_info vptr word equals in-image "
                                   "__cxxabiv1 type_info vtable address point");
        } else {
            return -1;
        }
        // Word 1: pointer to the mangled name string.
        const auto [name_addr, name_symbol] = img.resolve(addr + img.ptr);
        (void)name_symbol;
        if (!name_addr || !img.is_data(name_addr)) return -1;
        std::string mangled = img.bin.read_cstring(name_addr, 512);
        if (mangled.empty() || mangled.size() >= 512) return -1;
        cls.mangled_name = mangled;
        cls.name = demangle_lite(mangled);
        if (cls.name.empty()) return -1;  // name must parse: no parse, no claim
        cls.evidence.push_back("name string \"" + mangled + "\" parses as a "
                               "mangled type name");
        // Record before chasing bases so cyclic graphs terminate.
        const size_t idx = rec.classes.size();
        class_by_rtti[addr] = idx;
        rec.classes.push_back(std::move(cls));
        // Bases, from the ABI layout only.  The class record is
        // re-acquired after every recursive prove_type_info call: those
        // append to rec.classes and may reallocate it.
        if (rec.classes[idx].kind == CppClass::Kind::SingleInheritance) {
            const auto [base, sym] = img.resolve(addr + 2 * img.ptr);
            (void)sym;
            if (base && prove_type_info(base, depth + 1) >= 0) {
                CppBase b;
                b.base_rtti = base;
                b.base_name = rec.classes[class_by_rtti[base]].name;
                b.offset = 0;
                b.is_virtual = false;
                b.is_public = true;
                rec.classes[idx].bases.push_back(b);
                rec.classes[idx].evidence.push_back(
                    "__si_class_type_info base pointer resolves to a "
                    "proven type_info");
            }
        } else if (rec.classes[idx].kind == CppClass::Kind::VirtualMultiple) {
            const uint64_t flags_addr = addr + 2 * img.ptr;
            if (!img.readable(flags_addr + 4)) return int(idx);
            const uint32_t base_count = img.bin.read_u32(flags_addr + 4);
            if (base_count == 0 || base_count > 64) return int(idx);
            bool all = true;
            for (uint32_t i = 0; i < base_count; ++i) {
                const uint64_t entry = addr + 3 * img.ptr + i * 2 * img.ptr;
                const auto [base, sym] = img.resolve(entry);
                (void)sym;
                const int64_t offset_flags = int64_t(img.word(entry + img.ptr));
                if (!base || prove_type_info(base, depth + 1) < 0) { all = false; continue; }
                CppBase b;
                b.base_rtti = base;
                b.base_name = rec.classes[class_by_rtti[base]].name;
                b.offset = offset_flags >> 8;
                b.is_virtual = (offset_flags & 1) != 0;
                b.is_public = (offset_flags & 2) != 0;
                rec.classes[idx].bases.push_back(b);
            }
            if (all)
                rec.classes[idx].evidence.push_back(
                    "__vmi_class_type_info base array (" +
                                          std::to_string(base_count) +
                                          " entries) resolves to proven type_infos");
        }
        return int(idx);
    }

    bool offset_to_top_shaped(uint64_t slot, int64_t& value) const {
        if (img.reloc(slot)) return false;  // a plain integer: no relocation
        if (!img.readable(slot)) return false;
        value = int64_t(img.word(slot));
        return value <= 0 && value >= -(int64_t(1) << 20) &&
               value % int64_t(img.ptr) == 0;
    }

    // One slot's contents, if they prove a function target.
    bool prove_slot(uint64_t slot, CppVtableSlot& out) const {
        const auto [target, symbol] = img.resolve(slot);
        out.symbol = symbol;
        if (is_pure_virtual_symbol(symbol)) {
            out.pure_virtual = true;
            out.target = 0;
            return true;
        }
        if (!target || !img.is_executable(target)) return false;
        out.target = target;
        if (out.symbol.empty()) {
            auto sit = img.symbols_at.find(target);
            if (sit != img.symbols_at.end() && !sit->second.empty())
                out.symbol = sit->second.front();
        }
        int64_t adjust = 0;
        if (!out.symbol.empty() && parse_thunk_symbol(out.symbol, adjust)) {
            out.is_thunk = true;
            out.thunk_adjust = adjust;
        }
        return true;
    }

    // Is there a vtable header ending at address point `ap`?
    // Fills offset_to_top / rtti when the shape holds.
    bool header_at(uint64_t ap, int64_t& offset_to_top, uint64_t& rtti) {
        if (ap < 2 * img.ptr) return false;
        if (!offset_to_top_shaped(ap - 2 * img.ptr, offset_to_top)) return false;
        const auto [target, symbol] = img.resolve(ap - img.ptr);
        (void)symbol;
        if (!target) return false;
        if (prove_type_info(target, 0) < 0) return false;
        rtti = target;
        return true;
    }

    // Claim the address point at `ap` (header already proven), collecting
    // slots until `limit` (group end / section end / next header).
    void claim_vtable(uint64_t ap, uint64_t group_base, uint64_t limit,
                      const std::string& group_symbol) {
        if (vtable_by_ap.count(ap)) return;
        int64_t offset_to_top = 0;
        uint64_t rtti = 0;
        if (!header_at(ap, offset_to_top, rtti)) return;
        CppVtable vt;
        vt.address_point = ap;
        vt.group_base = group_symbol.empty() ? 0 : group_base;
        vt.offset_to_top = offset_to_top;
        vt.rtti = rtti;
        vt.symbol = group_symbol;
        if (auto cit = class_by_rtti.find(rtti); cit != class_by_rtti.end())
            vt.class_name = rec.classes[cit->second].name;
        vt.evidence.push_back("offset-to-top word at AP-2*ptr is " +
                              std::to_string(offset_to_top) +
                              " with no relocation");
        vt.evidence.push_back("RTTI word at AP-ptr resolves to proven "
                              "type_info for " + vt.class_name);
        if (!group_symbol.empty())
            vt.evidence.push_back("inside " + group_symbol + " symbol extent");
        // Vbase-offset header words below offset-to-top: plain small
        // integers with no relocation, stopping at the group base or at a
        // word that is a relocated function slot of a previous AP.
        for (uint64_t h = ap - 3 * img.ptr;; h -= img.ptr) {
            if (h < group_base || h < img.ptr) break;
            if (img.reloc(h) || !img.readable(h)) break;
            const int64_t v = int64_t(img.word(h));
            if (v <= 0 || v >= (int64_t(1) << 20) || v % int64_t(img.ptr) != 0)
                break;
            vt.vbase_offsets.push_back(v);
            if (vt.vbase_offsets.size() >= 32) break;
        }
        if (!vt.vbase_offsets.empty())
            vt.evidence.push_back(std::to_string(vt.vbase_offsets.size()) +
                                  " vbase-offset header word(s) below "
                                  "offset-to-top (plain integers, no relocation)");
        // Function slots.
        for (uint64_t slot = ap; slot + img.ptr <= limit; slot += img.ptr) {
            // A following header ends this AP's slot run.
            if (slot > ap) {
                int64_t o2 = 0; uint64_t r2 = 0;
                if (header_at(slot + 2 * img.ptr, o2, r2)) break;
            }
            CppVtableSlot s;
            if (!prove_slot(slot, s)) break;
            vt.slots.push_back(std::move(s));
            if (vt.slots.size() >= 512) break;
        }
        if (vt.slots.empty()) {
            ++rec.rejected_no_slots;
            return;
        }
        vt.evidence.push_back(std::to_string(vt.slots.size()) +
                              " slot(s) resolve to executable code or "
                              "__cxa_pure_virtual");
        const size_t idx = rec.vtables.size();
        vtable_by_ap[ap] = idx;
        rec.vtables.push_back(std::move(vt));
        if (auto cit = class_by_rtti.find(rtti); cit != class_by_rtti.end())
            rec.classes[cit->second].vtable_address_points.push_back(ap);
    }

    void run() {
        // 1. Every type_info the __cxxabiv1-vptr relocations point at, plus
        //    _ZTI symbols (corroboration / non-PIE discovery).
        for (const auto& [slot, ev] : img.reloc_by_slot) {
            CppClass::Kind kind;
            if (!ev.symbol.empty() && cxxabi_type_info_kind(ev.symbol, kind))
                prove_type_info(slot, 0);
        }
        for (const auto& [name, addrs] : img.defined_by_name) {
            if (name.rfind("_ZTI", 0) != 0) continue;
            for (uint64_t a : addrs) prove_type_info(a, 0);
        }
        // 2. Vtable groups named by _ZTV symbols: scan the extent for
        //    address points (header shape decides, the symbol only bounds).
        for (const auto& [name, addrs] : img.defined_by_name) {
            if (name.rfind("_ZTV", 0) != 0) continue;
            CppClass::Kind kind;
            if (cxxabi_type_info_kind(name, kind)) continue;  // abi's own
            for (uint64_t base : addrs) {
                uint64_t size = 0;
                if (auto sit = img.object_size_at.find(base);
                    sit != img.object_size_at.end())
                    size = sit->second;
                const Section* sec = img.bin.section_containing(base);
                if (!sec) continue;
                const uint64_t limit = size ? base + size : sec->addr + sec->size;
                for (uint64_t ap = base + 2 * img.ptr; ap + img.ptr <= limit;
                     ap += img.ptr) {
                    int64_t o = 0; uint64_t r = 0;
                    if (header_at(ap, o, r)) claim_vtable(ap, base, limit, name);
                }
            }
        }
        // 3. Symbol-less discovery: any RTTI word (a slot resolving to a
        //    proven type_info) preceded by an offset-to-top word and
        //    followed by a function slot is an address point.  This is
        //    what survives stripping and hidden visibility.
        for (const auto& [slot, ev] : img.reloc_by_slot) {
            (void)ev;
            const uint64_t ap = slot + img.ptr;
            if (vtable_by_ap.count(ap)) continue;
            int64_t o = 0; uint64_t r = 0;
            if (!header_at(ap, o, r)) continue;
            const Section* sec = img.bin.section_containing(ap);
            if (!sec || sec->executable) continue;
            // Group base unknown: bound the vbase walk by the section.
            claim_vtable(ap, sec->addr, sec->addr + sec->size, {});
        }
        // Non-PIE / static: no relocations, stored words only.  Scan data
        // sections for the header shape (RTTI word -> proven type_info).
        if (img.reloc_by_slot.empty() && !rec.classes.empty()) {
            for (const auto& sec : img.bin.sections) {
                if (!sec.alloc || sec.executable || sec.type == 8) continue;
                for (uint64_t ap = sec.addr + 2 * img.ptr;
                     ap + img.ptr <= sec.addr + sec.size; ap += img.ptr) {
                    if (vtable_by_ap.count(ap)) continue;
                    int64_t o = 0; uint64_t r = 0;
                    if (header_at(ap, o, r))
                        claim_vtable(ap, sec.addr, sec.addr + sec.size, {});
                }
            }
        }
        std::sort(rec.vtables.begin(), rec.vtables.end(),
                  [](const CppVtable& a, const CppVtable& b) {
                      return a.address_point < b.address_point;
                  });
        std::sort(rec.classes.begin(), rec.classes.end(),
                  [](const CppClass& a, const CppClass& b) { return a.rtti < b.rtti; });
    }
};

}  // namespace

std::shared_ptr<const CppRecovery> recover_cpp_types(const Binary& bin) {
    // Parsed once per image and cached; -j workers share it, so the cache
    // hand-off is mutex-guarded and readers hold a shared_ptr (the same
    // pattern as the DWARF cache in recover_types).
    static std::mutex cache_mu;
    static const void* cached_for = nullptr;
    static std::shared_ptr<const CppRecovery> cached;
    std::lock_guard<std::mutex> lock(cache_mu);
    if (cached_for != bin.bytes() || !cached) {
        CppBuilder builder(bin);
        builder.run();
        cached = std::make_shared<const CppRecovery>(std::move(builder.rec));
        cached_for = bin.bytes();
    }
    return cached;
}


// ---------------------------------------------------------------------------
// Per-function C++ evidence: virtual-call shape, vtable-header loads,
// vptr stores, and union-like overlapping accesses.
//
// A virtual call is claimed only for the exact dispatch shape — an
// indirect call whose target is a pointer-width load at a constant slot
// offset from a loaded vptr — *and* only when the image proves at least
// one vtable address point with that slot.  The same shape through an
// ops-struct (C fixture 49) in an image with no proven vtable is not
// claimed as C++ virtual dispatch.  A union is never claimed as a type:
// overlapping accesses of incompatible widths at one base+offset are
// reported as union-like overlap with their offsets and widths, because a
// struct copy is an alternative explanation the evidence cannot exclude.
// ---------------------------------------------------------------------------
namespace {

// Decompose an address expression into (base value, constant offset),
// through Copy/Cast/Add/Sub with a constant side.  Returns false when the
// shape is not base+const.
bool addr_base_offset(const SsaFunction& fn, ValueId id, ValueId& base,
                      int64_t& offset, int depth = 0) {
    if (id == kNoValue || size_t(id) >= fn.values.size() || depth > 8) return false;
    const Value& v = fn.values[id];
    if ((v.op == Op::Copy || v.op == Op::Cast) && !v.args.empty())
        return addr_base_offset(fn, v.args[0], base, offset, depth + 1);
    if ((v.op == Op::Add || v.op == Op::Sub) && v.args.size() == 2) {
        for (int side = 0; side < 2; ++side) {
            const Value& c = fn.values[v.args[size_t(1 - side)]];
            if (c.op != Op::Const) continue;
            if (v.op == Op::Sub && side == 1) continue;  // const - x
            int64_t inner = 0;
            if (!addr_base_offset(fn, v.args[size_t(side)], base, inner, depth + 1))
                return false;
            offset = inner + (v.op == Op::Add ? int64_t(c.imm) : -int64_t(c.imm));
            return true;
        }
        return false;
    }
    base = id;
    offset = 0;
    return true;
}

// Is `id` a loaded vptr (a pointer-width load from an object address)?
bool is_vptr_load(const SsaFunction& fn, ValueId id, uint64_t ptr) {
    if (id == kNoValue || size_t(id) >= fn.values.size()) return false;
    const Value& v = fn.values[id];
    if ((v.op == Op::Copy || v.op == Op::Cast) && !v.args.empty())
        return is_vptr_load(fn, v.args[0], ptr);
    return v.op == Op::Load && v.width == ptr && !v.args.empty();
}

struct CppFnEvidence {
    int virtual_calls = 0;       // proven-shape dispatch calls
    int header_loads = 0;        // offset-to-top/RTTI/vbase loads
    int vptr_stores = 0;         // stores of a proven address point
    int union_overlaps = 0;      // distinct overlapping-access sites
    std::vector<std::string> notes;
};

CppFnEvidence scan_cpp_function(const SsaFunction& fn, const Binary& bin,
                                const CppRecovery& cpp) {
    CppFnEvidence ev;
    const uint64_t ptr = bin.is_64 ? 8 : 4;
    std::set<uint64_t> address_points;
    std::map<size_t, int> slot_candidates;  // slot index -> proven APs
    for (const auto& vt : cpp.vtables) {
        address_points.insert(vt.address_point);
        for (size_t i = 0; i < vt.slots.size(); ++i)
            if (!vt.slots[i].pure_virtual && vt.slots[i].target)
                ++slot_candidates[i];
    }
    if (!cpp.vtables.empty()) {
        for (const Value& v : fn.values) {
            if (v.op == Op::Call && v.target != kNoValue &&
                size_t(v.target) < fn.values.size()) {
                const Value& load = fn.values[v.target];
                if (load.op == Op::Load && load.width == ptr && !load.args.empty()) {
                    ValueId base = kNoValue;
                    int64_t off = 0;
                    if (addr_base_offset(fn, load.args[0], base, off) &&
                        off >= 0 && off % int64_t(ptr) == 0 &&
                        is_vptr_load(fn, base, ptr) &&
                        slot_candidates.count(size_t(off / int64_t(ptr)))) {
                        ++ev.virtual_calls;
                        ev.notes.push_back(
                            "virtual call slot " +
                            std::to_string(off / int64_t(ptr)) + " (" +
                            std::to_string(slot_candidates[size_t(off / int64_t(ptr))]) +
                            " proven vtable candidate(s))");
                    }
                }
            }
            if (v.op == Op::Load && v.width == ptr && !v.args.empty()) {
                ValueId base = kNoValue;
                int64_t off = 0;
                if (addr_base_offset(fn, v.args[0], base, off) && off < 0 &&
                    off % int64_t(ptr) == 0 && off >= -int64_t(34 * ptr) &&
                    is_vptr_load(fn, base, ptr)) {
                    ++ev.header_loads;
                    ev.notes.push_back("vtable header load at vptr" +
                                       std::to_string(off) +
                                       (off == -int64_t(ptr) ? " (RTTI)"
                                        : off == -int64_t(2 * ptr)
                                            ? " (offset-to-top)"
                                            : " (vbase offset)"));
                }
            }
        }
        for (const auto& b : fn.blocks)
            for (const auto& s : b.stmts) {
                if (s.kind != SsaStmt::Kind::Store || s.value == kNoValue ||
                    size_t(s.value) >= fn.values.size())
                    continue;
                const Value& v = fn.values[s.value];
                if (v.op == Op::Const && address_points.count(v.imm))
                    ++ev.vptr_stores;
            }
    }
    // Union-like overlaps: same root object, overlapping ranges,
    // incompatible widths.  The root is the SSA value the address is
    // derived from (AddrOf stack slot, Var, Phi, Load...), through
    // constant offsets and scaled indices, so `w.u` (4-byte store at
    // root+0) and `w.b[i]` (1-byte indexed load from root) meet.  Two
    // different objects never merge: their roots differ.
    struct Access { int64_t off; uint8_t width; bool store; bool indexed; };
    std::function<bool(ValueId, ValueId&, int64_t&, bool&, int)> addr_root =
        [&](ValueId id, ValueId& root, int64_t& off, bool& indexed,
            int depth) -> bool {
        if (id == kNoValue || size_t(id) >= fn.values.size() || depth > 8)
            return false;
        const Value& v = fn.values[id];
        if ((v.op == Op::Copy || v.op == Op::Cast) && !v.args.empty())
            return addr_root(v.args[0], root, off, indexed, depth + 1);
        if ((v.op == Op::Add || v.op == Op::Sub) && v.args.size() == 2) {
            for (int side = 0; side < 2; ++side) {
                const Value& c = fn.values[v.args[size_t(1 - side)]];
                if (c.op == Op::Const && !(v.op == Op::Sub && side == 1)) {
                    if (!addr_root(v.args[size_t(side)], root, off, indexed,
                                   depth + 1))
                        return false;
                    off += (v.op == Op::Add ? int64_t(c.imm)
                                            : -int64_t(c.imm));
                    return true;
                }
            }
            // base + index: the root is whichever side roots at an object
            // (AddrOf/Var/Phi/Load), the other side is the index.
            for (int side = 0; side < 2; ++side) {
                ValueId r = kNoValue;
                int64_t o = 0;
                bool ix = false;
                if (!addr_root(v.args[size_t(side)], r, o, ix, depth + 1))
                    continue;
                const Op rop = fn.values[r].op;
                if (rop == Op::AddrOf || rop == Op::Var || rop == Op::Phi ||
                    rop == Op::Load) {
                    root = r;
                    off = o;
                    indexed = true;
                    return true;
                }
            }
            return false;
        }
        root = id;
        off = 0;
        indexed = false;
        return true;
    };
    std::map<ValueId, std::vector<Access>> by_root;
    auto note_access = [&](ValueId addr, uint8_t width, bool store) {
        if (addr == kNoValue || width == 0 || width > 8) return;
        ValueId root = kNoValue;
        int64_t off = 0;
        bool indexed = false;
        if (!addr_root(addr, root, off, indexed, 0)) return;
        if (off < -4096 || off > 65536) return;
        // A constant root is a global object: distinct globals are
        // distinct roots only via their address, which Const value
        // identity does not guarantee; skip globals here.
        if (fn.values[root].op == Op::Const) return;
        by_root[root].push_back({off, width, store, indexed});
    };
    for (const Value& v : fn.values)
        if (v.op == Op::Load && !v.args.empty()) note_access(v.args[0], v.width, false);
    for (const auto& b : fn.blocks)
        for (const auto& s : b.stmts)
            if (s.kind == SsaStmt::Kind::Store) note_access(s.addr, s.width, true);
    for (const auto& [root, accesses] : by_root) {
        (void)root;
        std::set<std::pair<int64_t, int64_t>> sites;
        for (size_t i = 0; i < accesses.size(); ++i)
            for (size_t j = i + 1; j < accesses.size(); ++j) {
                const Access& a = accesses[i];
                const Access& c = accesses[j];
                if (a.width == c.width) continue;
                // A pointer-width access overlapping a field is the
                // ordinary struct-copy / vptr pattern, not union evidence.
                if (a.width == ptr || c.width == ptr) continue;
                const int64_t lo = std::max(a.off, c.off);
                const int64_t hi = std::min(a.off + a.width, c.off + c.width);
                if (lo < hi) {
                    sites.insert({lo, hi});
                } else if ((a.indexed || c.indexed) &&
                           a.off == c.off) {
                    // Indexed narrow access from the same base offset as
                    // a wider access: byte/halfword view of the word.
                    sites.insert({a.off,
                                  a.off + std::max(a.width, c.width)});
                }
            }
        for (const auto& [lo, hi] : sites) {
            ++ev.union_overlaps;
            ev.notes.push_back("union-like overlap: incompatible-width "
                               "accesses overlap at base+" +
                               std::to_string(lo) + ".." + std::to_string(hi));
        }
    }
    return ev;
}

}  // namespace


// ---------------------------------------------------------------------------
// Virtual-call / RTTI resolution rewrites.
//
// Every rewrite is an identity dispatch with the original operation as the
// fallback branch: `vptr == proven_AP ? proven_result : original`.  The
// equality is exact, so a dynamic type the image does not prove (an
// external derived class, an ops-struct that merely has the dispatch
// shape) takes the original path unchanged, and a proven type takes the
// result the vtable/RTTI evidence dictates — bypassing a vtable slot the
// reconstruction could not patch (e.g. a type_info vptr whose relocation
// addend was lost, which makes __dynamic_cast crash) without ever
// guessing.  The original value node is mutated into the Select so its
// definition site, width and uses are unchanged; the fallback is a fresh
// copy of the original operation, evaluated only on the fallback branch.
// ---------------------------------------------------------------------------
namespace {

ValueId make_const(SsaFunction& fn, uint64_t imm, uint8_t width) {
    Value v;
    v.op = Op::Const;
    v.width = width;
    v.imm = imm;
    return fn.add_value(std::move(v));
}

ValueId make_eq(SsaFunction& fn, ValueId a, uint64_t imm, uint8_t ptr) {
    Value v;
    v.op = Op::Eq;
    v.width = ptr;
    v.args = {a, make_const(fn, imm, ptr)};
    return fn.add_value(std::move(v));
}

// Wrap `fallback` in identity branches: for each (address_point, result)
// pair, Select(vptr == AP, result, rest).  Caller bounds the pair count.
ValueId identity_chain(SsaFunction& fn, ValueId vptr,
                       const std::vector<std::pair<uint64_t, ValueId>>& branches,
                       ValueId fallback, uint8_t ptr, uint8_t width) {
    ValueId cur = fallback;
    for (size_t i = branches.size(); i-- > 0;) {
        Value sel;
        sel.op = Op::Select;
        sel.width = width;
        sel.args = {make_eq(fn, vptr, branches[i].first, ptr),
                    branches[i].second, cur};
        cur = fn.add_value(std::move(sel));
    }
    return cur;
}

// Offset of `dst_rtti` as a subobject of the class `cls_rtti`, through
// non-virtual base edges only.  Returns false when dst is not a base, is
// ambiguous (several subobjects), or is reachable only through a virtual
// base (whose offset the RTTI alone does not fix).
bool base_offset(const CppRecovery& cpp,
                 const std::map<uint64_t, const CppClass*>& by_rtti,
                 uint64_t cls_rtti, uint64_t dst_rtti, int64_t& offset,
                 int depth = 0) {
    if (depth > 16) return false;
    if (cls_rtti == dst_rtti) { offset = 0; return true; }
    auto it = by_rtti.find(cls_rtti);
    if (it == by_rtti.end()) return false;
    bool found = false;
    int64_t found_off = 0;
    for (const CppBase& b : it->second->bases) {
        if (b.is_virtual) {
            if (b.base_rtti == dst_rtti) return false;  // virtual: unknown
            continue;
        }
        int64_t sub = 0;
        if (!base_offset(cpp, by_rtti, b.base_rtti, dst_rtti, sub, depth + 1))
            continue;
        const int64_t total = b.offset + sub;
        if (found && total != found_off) return false;  // ambiguous
        found = true;
        found_off = total;
    }
    if (!found) return false;
    offset = found_off;
    return true;
}

bool class_has_base(const std::map<uint64_t, const CppClass*>& by_rtti,
                    uint64_t cls_rtti, uint64_t dst_rtti, int depth = 0) {
    if (depth > 16) return false;
    if (cls_rtti == dst_rtti) return true;
    auto it = by_rtti.find(cls_rtti);
    if (it == by_rtti.end()) return false;
    for (const CppBase& b : it->second->bases)
        if (class_has_base(by_rtti, b.base_rtti, dst_rtti, depth + 1))
            return true;
    return false;
}

struct CppRewriteStats {
    int virtual_calls = 0;
    int header_loads = 0;
    int dynamic_casts = 0;
    int alias_callees = 0;
};

// Symbol a PLT stub at `addr` jumps to, via its GOT slot relocation
// (x86-64: [endbr64] jmp *disp32(%rip)).  Empty when the shape or the
// relocation does not prove it.  Direct calls in the SSA name the PLT
// stub address, not the symbol, so this is how a callee such as
// __dynamic_cast or an alias constructor is identified at this stage.
std::string plt_symbol(const Binary& bin, uint64_t addr,
                       const std::map<uint64_t, std::string>& reloc_symbol_at) {
    if (bin.arch != Arch::X86_64) return {};
    const uint8_t* p = bin.vaddr_to_ptr(addr, 16);
    if (!p) return {};
    size_t off = 0;
    if (p[0] == 0xf3 && p[1] == 0x0f && p[2] == 0x1e && p[3] == 0xfa) off = 4;
    if (p[off] != 0xff || p[off + 1] != 0x25) return {};
    int32_t disp = 0;
    std::memcpy(&disp, p + off + 2, 4);
    const uint64_t got = addr + off + 6 + int64_t(disp);
    auto it = reloc_symbol_at.find(got);
    return it == reloc_symbol_at.end() ? std::string{} : it->second;
}

CppRewriteStats apply_cpp_rewrites(SsaFunction& fn, const Binary& bin,
                                   const CppRecovery& cpp) {
    CppRewriteStats stats;
    const uint8_t ptr = bin.is_64 ? 8 : 4;
    constexpr size_t kMaxBranches = 16;
    std::map<uint64_t, const CppVtable*> ap_map;
    for (const auto& vt : cpp.vtables) ap_map[vt.address_point] = &vt;
    std::map<uint64_t, const CppClass*> class_map;
    for (const auto& cls : cpp.classes) class_map[cls.rtti] = &cls;

    // Alias callees: defined function symbols sharing one address
    // (C1/C2, D1/D2).  A call naming any alias — directly, or through a
    // GOT slot whose relocation names it — is retargeted to the address
    // with no name, so the decompiler substitutes the emitted name.
    {
        std::map<uint64_t, std::set<std::string>> syms_at;
        for (const auto& s : bin.symbols)
            if (s.defined && s.kind == SymbolKind::Function && !s.name.empty())
                syms_at[s.value].insert(s.name);
        std::map<std::string, uint64_t> alias_addr;
        for (const auto& [addr, names] : syms_at)
            if (names.size() >= 2)
                for (const auto& n : names) alias_addr[n] = addr;
        std::map<uint64_t, std::string> reloc_symbol_at;
        for (const auto& r : bin.relocations)
            if (r.has_symbol && !r.symbol.empty())
                reloc_symbol_at.emplace(r.offset, r.symbol);
        if (!alias_addr.empty()) {
            for (auto& v : fn.values) {
                if (v.op != Op::Call) continue;
                std::string name = v.name;
                if (name.empty() && v.target == kNoValue && v.extra != 0)
                    name = plt_symbol(bin, v.extra, reloc_symbol_at);
                if (name.empty() && v.target != kNoValue &&
                    size_t(v.target) < fn.values.size()) {
                    const Value& t = fn.values[v.target];
                    if (t.op == Op::Load && !t.args.empty() &&
                        size_t(t.args[0]) < fn.values.size() &&
                        fn.values[t.args[0]].op == Op::Const) {
                        auto rit = reloc_symbol_at.find(fn.values[t.args[0]].imm);
                        if (rit != reloc_symbol_at.end()) name = rit->second;
                    }
                }
                auto ait = alias_addr.find(name);
                if (ait == alias_addr.end()) continue;
                v.extra = ait->second;
                v.name.clear();
                v.target = kNoValue;
                ++stats.alias_callees;
            }
        }
    }

    if (cpp.vtables.empty()) return stats;
    std::map<uint64_t, std::string> reloc_symbol_at;
    for (const auto& r : bin.relocations)
        if (r.has_symbol && !r.symbol.empty())
            reloc_symbol_at.emplace(r.offset, r.symbol);
    const size_t n0 = fn.values.size();
    for (size_t i = 0; i < n0; ++i) {
        const Value orig = fn.values[i];  // copy: appends may reallocate
        // --- virtual call -------------------------------------------------
        if (orig.op == Op::Call && orig.target != kNoValue &&
            size_t(orig.target) < n0) {
            const Value& load = fn.values[orig.target];
            if (load.op == Op::Load && load.width == ptr && !load.args.empty()) {
                ValueId base = kNoValue;
                int64_t off = 0;
                if (addr_base_offset(fn, load.args[0], base, off) && off >= 0 &&
                    off % ptr == 0) {
                    const size_t slot = size_t(off / ptr);
                    const Value& bv = fn.values[base];
                    if (bv.op == Op::Const && ap_map.count(bv.imm)) {
                        // Known vptr: true devirtualisation.
                        const CppVtable& vt = *ap_map[bv.imm];
                        if (slot < vt.slots.size() && !vt.slots[slot].pure_virtual &&
                            vt.slots[slot].target) {
                            Value& v = fn.values[i];
                            v.extra = vt.slots[slot].target;
                            v.name.clear();
                            v.target = kNoValue;
                            ++stats.virtual_calls;
                            continue;
                        }
                    }
                    if (is_vptr_load(fn, base, ptr)) {
                        std::vector<std::pair<uint64_t, ValueId>> branches;
                        for (const auto& vt : cpp.vtables) {
                            if (slot >= vt.slots.size() ||
                                vt.slots[slot].pure_virtual ||
                                !vt.slots[slot].target)
                                continue;
                            Value call;
                            call.op = Op::Call;
                            call.width = orig.width;
                            call.is_signed = orig.is_signed;
                            call.extra = vt.slots[slot].target;
                            call.args = orig.args;
                            branches.emplace_back(vt.address_point,
                                                  fn.add_value(std::move(call)));
                        }
                        if (!branches.empty() && branches.size() <= kMaxBranches) {
                            const ValueId fallback = fn.add_value(orig);
                            const ValueId chain = identity_chain(
                                fn, base, branches, fallback, ptr, orig.width);
                            Value& v = fn.values[i];
                            const Value sel = fn.values[chain];
                            v.op = Op::Select;
                            v.args = sel.args;
                            v.target = kNoValue;
                            v.name.clear();
                            v.extra = 0;
                            ++stats.virtual_calls;
                            continue;
                        }
                    }
                }
            }
        }
        // --- __dynamic_cast ----------------------------------------------
        if (orig.op == Op::Call && orig.target == kNoValue &&
            (orig.name == "__dynamic_cast" ||
             plt_symbol(bin, orig.extra, reloc_symbol_at) == "__dynamic_cast") &&
            orig.args.size() >= 3) {
            auto const_arg = [&](size_t k, uint64_t& out) {
                if (size_t(orig.args[k]) >= n0) return false;
                const Value& a = fn.values[orig.args[k]];
                if (a.op != Op::Const) return false;
                out = a.imm;
                return true;
            };
            uint64_t src_rtti = 0, dst_rtti = 0;
            if (const_arg(1, src_rtti) && const_arg(2, dst_rtti) &&
                class_map.count(src_rtti) && class_map.count(dst_rtti)) {
                const ValueId src_ptr = orig.args[0];
                std::vector<std::pair<uint64_t, ValueId>> branches;
                bool ok = true;
                for (const auto& vt : cpp.vtables) {
                    // This AP is the src subobject of its class iff the
                    // class has src as a base at -offset_to_top.
                    int64_t src_off = 0;
                    if (!base_offset(cpp, class_map, vt.rtti, src_rtti, src_off))
                        continue;
                    if (src_off != -vt.offset_to_top) continue;
                    int64_t dst_off = 0;
                    ValueId result;
                    if (base_offset(cpp, class_map, vt.rtti, dst_rtti, dst_off)) {
                        const int64_t delta = vt.offset_to_top + dst_off;
                        if (delta == 0) {
                            result = src_ptr;
                        } else {
                            Value add;
                            add.op = Op::Add;
                            add.width = ptr;
                            add.args = {src_ptr,
                                        make_const(fn, uint64_t(delta), ptr)};
                            result = fn.add_value(std::move(add));
                        }
                    } else if (!class_has_base(class_map, vt.rtti, dst_rtti)) {
                        result = make_const(fn, 0, ptr);  // cast fails: null
                    } else {
                        continue;  // dst present but offset unknown: fallback
                    }
                    branches.emplace_back(vt.address_point, result);
                    if (branches.size() > kMaxBranches) { ok = false; break; }
                }
                if (ok && !branches.empty()) {
                    Value load;
                    load.op = Op::Load;
                    load.width = ptr;
                    load.args = {src_ptr};
                    const ValueId vptr = fn.add_value(std::move(load));
                    const ValueId fallback = fn.add_value(orig);
                    ValueId chain = identity_chain(fn, vptr, branches, fallback,
                                                   ptr, orig.width);
                    // __dynamic_cast(nullptr, ...) is nullptr; the vptr
                    // load must not execute for a null source.
                    Value sel;
                    sel.op = Op::Select;
                    sel.width = orig.width;
                    sel.args = {make_eq(fn, src_ptr, 0, ptr),
                                make_const(fn, 0, ptr), chain};
                    chain = fn.add_value(std::move(sel));
                    Value& v = fn.values[i];
                    const Value top = fn.values[chain];
                    v.op = Op::Select;
                    v.args = top.args;
                    v.target = kNoValue;
                    v.name.clear();
                    v.extra = 0;
                    ++stats.dynamic_casts;
                    continue;
                }
            }
        }
        // --- vtable header load ------------------------------------------
        if (orig.op == Op::Load && orig.width == ptr && !orig.args.empty()) {
            ValueId base = kNoValue;
            int64_t off = 0;
            if (addr_base_offset(fn, orig.args[0], base, off) && off < 0 &&
                off % ptr == 0 && off >= -int64_t(34 * ptr) &&
                is_vptr_load(fn, base, ptr)) {
                std::vector<std::pair<uint64_t, ValueId>> branches;
                for (const auto& vt : cpp.vtables) {
                    uint64_t value = 0;
                    bool known = false;
                    if (off == -int64_t(ptr)) {
                        value = vt.rtti; known = true;
                    } else if (off == -int64_t(2 * ptr)) {
                        value = uint64_t(vt.offset_to_top); known = true;
                    } else {
                        const size_t k = size_t(-off / ptr) - 3;
                        if (k < vt.vbase_offsets.size()) {
                            value = uint64_t(vt.vbase_offsets[k]);
                            known = true;
                        }
                    }
                    if (known)
                        branches.emplace_back(
                            vt.address_point,
                            make_const(fn, value, ptr));
                }
                if (!branches.empty() && branches.size() <= kMaxBranches) {
                    const ValueId fallback = fn.add_value(orig);
                    const ValueId chain = identity_chain(
                        fn, base, branches, fallback, ptr, orig.width);
                    Value& v = fn.values[i];
                    const Value sel = fn.values[chain];
                    v.op = Op::Select;
                    v.args = sel.args;
                    v.name.clear();
                    ++stats.header_loads;
                    continue;
                }
            }
        }
    }
    return stats;
}

}  // namespace


std::shared_ptr<const DwarfInfo> dwarf_info(const Binary& bin) {
    // Parsed once per image and cached; -j workers share it, so the
    // cache hand-off is mutex-guarded and readers hold a shared_ptr
    // (an unguarded static here segfaulted under -j4).
    static std::mutex cache_mu;
    static const void* cached_for = nullptr;
    static std::shared_ptr<const DwarfInfo> cached;
    std::lock_guard<std::mutex> lock(cache_mu);
    if (cached_for != bin.bytes() || !cached) {
        cached = std::make_shared<const DwarfInfo>(read_dwarf(bin));
        cached_for = bin.bytes();
    }
    return cached;
}

namespace {

// Whether a DWARF type spelling may replace Var::ctype for storage of
// `width` bytes, and the spelling to use. The producer's type is a fact,
// but the reconstruction assigns machine values to the variable, so a
// type whose C assignment semantics differ from the storage would change
// the program: float/double (bit pattern would be converted, not moved),
// _Bool (normalises to 0/1), aggregates/arrays (not assignable from the
// scalar the body computes), and function-pointer / pointer-to-array
// spellings (the declarator name belongs inside the type, which the
// `ctype + " " + name` declaration form cannot express) are not adopted.
// Pointer/reference types are not adopted either, measured: the body
// does byte arithmetic on the variable (`cur + tmp5`, `end = end + 8`)
// and a pointee-typed declaration silently rescales it by sizeof(pointee)
// (acceptance harness behavioural 34/68 -> 31/68 with pointer adoption,
// tokens unchanged). The pointee definitions are still emitted via
// DwarfInfo::c_declarations(), and the variable keeps its producer name.
// Top-level const/volatile/restrict is dropped: the reconstruction writes
// the variable, and a const declaration would not compile. Pointee
// qualifiers (`const point_t *`) are kept.
bool dwarf_type_adoptable(const DwarfVarInfo& dv, uint8_t width,
                          std::string& spelling) {
    if (dv.type.empty() || dv.is_float || dv.is_aggregate || dv.is_array ||
        dv.is_pointer)
        return false;
    if (dv.kind == DwarfTypeKind::Bool || dv.kind == DwarfTypeKind::Function ||
        dv.kind == DwarfTypeKind::Void)
        return false;
    if (dv.byte_size != width) return false;
    if (dv.type.find("(*") != std::string::npos) return false;
    if (dv.type.rfind("_Atomic(", 0) == 0) return false;
    spelling = dv.type;
    for (const char* qual : {"*const", "*volatile", "*restrict"}) {
        const size_t n = std::char_traits<char>::length(qual);
        if (spelling.size() > n &&
            spelling.compare(spelling.size() - n, n, qual) == 0)
            spelling.replace(spelling.size() - n, n, "*");
    }
    if (spelling.find('*') == std::string::npos) {
        for (bool stripped = true; stripped;) {
            stripped = false;
            for (const char* qual : {"const ", "volatile ", "restrict "}) {
                const size_t n = std::char_traits<char>::length(qual);
                if (spelling.rfind(qual, 0) == 0) {
                    spelling.erase(0, n);
                    stripped = true;
                }
            }
        }
    }
    return !spelling.empty();
}

}  // namespace

TypeReport recover_types(SsaFunction& fn, const Binary& bin, DiagnosticSink& diag) {
    TypeReport rep;
    const size_t nv = fn.values.size();
    std::vector<bool> signed_evidence(nv, false), unsigned_evidence(nv, false);
    std::vector<bool> address_use(nv, false);

    for (size_t i = 0; i < nv; ++i) {
        const Value& v = fn.values[i];
        if (op_is_signed_evidence(v.op))
            for (ValueId a : v.args) signed_evidence[a] = true;
        if (op_is_unsigned_evidence(v.op))
            for (ValueId a : v.args) unsigned_evidence[a] = true;
        if (v.op == Op::Load && !v.args.empty()) address_use[v.args[0]] = true;
    }
    for (const auto& b : fn.blocks) {
        for (const auto& s : b.stmts) {
            if (s.kind == SsaStmt::Kind::Store && s.addr != kNoValue) address_use[s.addr] = true;
        }
    }

    // Propagate address-ness through the value graph (a pointer stays a pointer).
    for (size_t pass = 0; pass < 4; ++pass) {
        for (size_t i = 0; i < nv; ++i) {
            if (!address_use[i]) continue;
            const Value& v = fn.values[i];
            if (v.op == Op::Add || v.op == Op::Sub || v.op == Op::Copy) {
                for (ValueId a : v.args)
                    if (fn.values[a].op != Op::Const) address_use[a] = true;
            }
        }
    }

    // Map each variable to the values it defines, so evidence can be attributed.
    std::vector<std::vector<ValueId>> var_values(fn.vars.size());
    for (const auto& b : fn.blocks)
        for (const auto& s : b.stmts)
            if (s.kind == SsaStmt::Kind::Def && s.var < var_values.size())
                var_values[s.var].push_back(s.value);

    // One counter for all locals: numbering per width produced two variables
    // called local_1 when a slot was accessed at two widths.
    int local_counter = 0;
    int stack_arg_counter = 0;

    for (auto& v : fn.vars) {
        bool sgn = false, uns = false, addr = false;
        for (ValueId id : var_values[v.id]) {
            if (signed_evidence[id]) sgn = true;
            if (unsigned_evidence[id]) uns = true;
            if (address_use[id]) addr = true;
        }
        // A live-in value (Op::Var) may be consumed by a signed op directly.
        for (size_t i = 0; i < nv; ++i) {
            const Value& val = fn.values[i];
            if (val.op != Op::Var || val.extra != v.id) continue;
            if (signed_evidence[i]) sgn = true;
            if (unsigned_evidence[i]) uns = true;
            if (address_use[i]) addr = true;
        }
        v.is_signed = sgn && !uns;
        v.is_address = addr;
        if (addr) v.width = 8;

        switch (v.storage) {
            case Var::Storage::Register:
                if (!v.is_param) v.name = std::string("reg_") + arch_info(fn.arch).reg_name(v.reg_cell);
                break;
            case Var::Storage::Stack:
                if (v.is_param) break;
                v.name = "local_" + std::to_string(++local_counter);
                ++rep.locals;
                break;
            case Var::Storage::Global: {
                char buf[32];
                snprintf(buf, sizeof(buf), "g_%llx", (unsigned long long)v.global_addr);
                v.name = buf;
                ++rep.globals;
                // Recover printable data the code points at: an encrypted string
                // is reported together with its key.
                uint8_t key = 0;
                std::string text;
                int len = 0;
                // Only byte-sized globals can be strings; an int table must not
                // be mistaken for XOR-encrypted text.
                if (v.width == 1 && detect_xor_string(bin, v.global_addr, key, text, len)) {
                    v.has_recovered_data = true;
                    v.is_encrypted = key != 0;
                    v.xor_key = key;
                    v.recovered_len = len;
                    v.recovered_text = text;
                }
                const uint8_t* p = bin.vaddr_to_ptr(v.global_addr, v.width);
                if (p) {
                    uint64_t val = 0;
                    for (uint8_t i = 0; i < v.width && i < 8; ++i)
                        val |= uint64_t(p[i]) << (8 * i);
                    v.initial = val;
                    v.has_initial = true;
                }
                break;
            }
            case Var::Storage::Temp:
                v.name = "tmp" + std::to_string(v.id);
                break;
            case Var::Storage::Param:
                break;
        }
        if (v.is_param && v.name.empty()) {
            v.name = v.is_stack_arg ? ("arg" + std::to_string(fn.params.size()))
                                    : ("arg" + std::to_string(++stack_arg_counter));
        }
        // Pointers are carried as integers of the pointer width. Typing a
        // variable as `uint8_t *` was tried and reverted: the same storage is
        // routinely assigned both addresses and plain integers, so a pointer
        // type forces conversions at every use and rejects valid code.
        v.ctype = type_for(v.width, v.is_signed, false);
        if (v.is_param) ++rep.params;
        if (v.is_signed) ++rep.signed_vars; else ++rep.unsigned_vars;
        if (v.is_address) ++rep.pointers;
    }

    // Return type: the width of the returned expression, refined through a
    // widening cast so `return (uint64_t)x` reports the original 32-bit width.
    fn.ret_width = 8;
    fn.ret_signed = false;
    for (const auto& b : fn.blocks) {
        for (const auto& s : b.stmts) {
            if (s.kind != SsaStmt::Kind::Ret || !s.ret.has_value()) continue;
            ValueId id = *s.ret;
            const Value& v = fn.values[id];
            if (v.op == Op::Cast && !v.args.empty() && fn.values[v.args[0]].width < v.width) {
                fn.ret_width = fn.values[v.args[0]].width;
                fn.ret_signed = fn.values[v.args[0]].is_signed;
            } else {
                fn.ret_width = v.width;
                fn.ret_signed = v.is_signed;
            }
        }
    }
    // Debug information, when present, is evidence: a slot the producer called
    // `counter` is called `counter`, and a parameter the producer typed
    // `score_t` is declared `score_t` when that type's C assignment semantics
    // match the storage (see dwarf_type_adoptable). It is parsed once per
    // image and cached (dwarf_info).
    {
        const std::shared_ptr<const DwarfInfo> dwarf = dwarf_info(bin);
        if (dwarf->present) {
            int named = 0;
            int typed = 0;
            // Only a placeholder may be replaced: a name that already says
            // something (`g_4010`, a recovered string) is left alone.
            auto is_placeholder = [](const std::string& n) {
                return n.empty() || n.rfind("local_", 0) == 0 || n.rfind("arg", 0) == 0;
            };
            // One name per variable: a parameter and the slot it was spilled
            // into are two variables to this IR but one name in C, and a
            // second declaration of that name would not compile.
            std::set<std::string> claimed;
            for (const auto& v : fn.vars)
                if (!is_placeholder(v.name)) claimed.insert(v.name);
            auto rename = [&](Var& v, const std::string& n) {
                if (n.empty() || !claimed.insert(n).second) return;
                v.name = n;
                v.name_from_debug = true;
                ++named;
            };
            auto adopt_type = [&](Var& v, const DwarfVarInfo& dv) {
                std::string spelling;
                if (v.extent > 0 ||
                    !dwarf_type_adoptable(dv, v.width, spelling))
                    return;
                v.ctype = spelling;
                v.is_signed = dv.is_signed;
                ++typed;
            };
            auto fit = dwarf->by_entry.find(fn.entry);
            if (fit != dwarf->by_entry.end()) {
                const DwarfFuncInfo& df = fit->second;
                // Return type: adopted when its size matches the recovered
                // return width and its assignment semantics match the
                // register the body returns in (no float/aggregate/_Bool,
                // for the same reasons as dwarf_type_adoptable; a struct
                // spelling without a star is an aggregate by value).
                // `void` is adopted only when the body returns no value.
                bool returns_value = false;
                for (const auto& b : fn.blocks)
                    for (const auto& s : b.stmts)
                        if (s.kind == SsaStmt::Kind::Ret && s.ret.has_value())
                            returns_value = true;
                if (df.return_type == "void" && !returns_value) {
                    fn.ret_ctype = "void";
                } else if (!df.return_type.empty() &&
                           df.return_byte_size == fn.ret_width &&
                           !df.return_is_float && !df.return_is_pointer &&
                           df.return_type.find("(*") == std::string::npos &&
                           df.return_type.rfind("_Atomic(", 0) != 0 &&
                           !(df.return_type.find('*') == std::string::npos &&
                             (df.return_type.rfind("struct ", 0) == 0 ||
                              df.return_type.rfind("union ", 0) == 0 ||
                              df.return_type == "_Bool"))) {
                    fn.ret_ctype = df.return_type;
                    fn.ret_signed = df.return_is_signed;
                }
                // Parameters first: the signature is the most visible part of
                // the function, and the name is the producer's own.
                //
                // A parameter still in its argument register has no stack slot
                // to match on. Debug information lists parameters in
                // declaration order, which is the ABI order the lifter records
                // them in, so the two lists correspond position for position —
                // but only when they are the same length: a mismatch means one
                // side missed an argument, and guessing would put a name on
                // the wrong value. Unnamed parameters still occupy their
                // position (their type is a signature fact).
                std::vector<const DwarfVarInfo*> dw_params;
                for (const auto& dv : df.vars)
                    if (dv.is_param) dw_params.push_back(&dv);
                if (dw_params.size() == fn.params.size()) {
                    for (size_t i = 0; i < fn.params.size(); ++i) {
                        const uint32_t id = fn.params[i];
                        if (id >= fn.vars.size()) continue;
                        Var& v = fn.vars[id];
                        adopt_type(v, *dw_params[i]);
                        if (!v.name_from_debug && is_placeholder(v.name))
                            rename(v, dw_params[i]->name);
                    }
                }
                // Locals — and parameters that were spilled — are matched on
                // the frame offset the producer recorded. The IR measures a
                // stack slot from the entry SP, debug information from the
                // frame base, and frame_offset is the difference between the
                // two. The type is adopted into every view of the slot whose
                // width it fits; the name goes to the first placeholder view.
                for (const auto& dv : df.vars) {
                    if (!dv.has_fbreg) continue;
                    const int64_t want = fn.frame_offset + dv.fbreg;
                    bool renamed = false;
                    for (auto& v : fn.vars) {
                        if (v.storage != Var::Storage::Stack ||
                            v.stack_off != want)
                            continue;
                        adopt_type(v, dv);
                        if (!renamed && !v.name_from_debug &&
                            is_placeholder(v.name)) {
                            rename(v, dv.name);
                            renamed = true;
                        }
                    }
                }
            }
            // Globals/statics are matched by address. The name is adopted
            // only when it is unique among the image's DWARF globals (two
            // statics of one name in different units are different objects;
            // one C name would merge them) and the variable still carries
            // its placeholder `g_<addr>` name. The type is adopted only for
            // scalar spellings: codegen declares every scalar global through
            // one canonical `static uint64_t` definition so that per-function
            // views cannot conflict, and a pointer spelling would leave that
            // path and risk exactly such a conflict.
            std::map<std::string, int> global_name_count;
            for (const auto& g : dwarf->globals)
                if (g.has_address && !g.name.empty())
                    ++global_name_count[g.name];
            for (const auto& g : dwarf->globals) {
                if (!g.has_address || g.name.empty() ||
                    global_name_count[g.name] != 1)
                    continue;
                for (auto& v : fn.vars) {
                    if (v.storage != Var::Storage::Global ||
                        v.global_addr != g.address || v.has_recovered_data)
                        continue;
                    if (v.name.rfind("g_", 0) == 0 && !v.name_from_debug)
                        rename(v, g.name);
                    if (!g.is_pointer) adopt_type(v, g);
                }
            }
            if (named || typed)
                diag.info("types.dwarf",
                          "recovered " + std::to_string(named) + " name(s) and " +
                              std::to_string(typed) +
                              " type(s) from debug information",
                          fn.entry);
        }
    }

    // --- Segment/TLS globals -------------------------------------------------
    // A "global" whose address lies in no alloc section of the image is not
    // an image object: it is a segment-relative access (the stack canary at
    // fs:0x28 is the common case) whose offset the lifter recorded as an
    // address.  Keeping 0x28 as the object's identity is actively wrong:
    // code generation resolves an integer constant that equals a global's
    // address to that global, so every `object + 40` field access became
    // `object + g_28` (measured: Rect x/y stores landed at ch+0x3ad0, the
    // bogus initial value read out of the ELF header at 0x28), and the
    // initialiser itself was read from unrelated image bytes.  Such a
    // variable keeps a deterministic name but moves to a synthetic address
    // no integer constant in the program can collide with, with no initial
    // value claimed.
    for (auto& v : fn.vars) {
        if (v.storage != Var::Storage::Global) continue;
        const Section* sec = bin.section_containing(v.global_addr);
        const bool tls_section =
            sec && (sec->name == ".tdata" || sec->name == ".tbss");
        if (sec && !tls_section) continue;
        char buf[48];
        snprintf(buf, sizeof(buf), "g_tls_%llx",
                 (unsigned long long)v.global_addr);
        v.name = buf;
        v.name_from_debug = true;  // naming must not rename it g_<synthetic>
        v.global_addr = 0xf000000000000000ull | (v.global_addr & 0xffffffffull);
        v.has_initial = false;
        v.initial = 0;
        v.has_recovered_data = false;
        v.recovered_text.clear();
        v.recovered_len = 0;
    }

    // --- C++ recovery applied to this function -------------------------------
    // Image-wide vtable/RTTI recovery is cached; the per-function scan only
    // claims what this function's access patterns prove.  Two rewrites use
    // the recovered evidence, both semantics-preserving by construction:
    //
    // 1. Proven-address constants.  A constant equal to a proven vtable
    //    address point, vtable group base or type_info address *is* that
    //    object's address — the RTTI evidence proves it — but code
    //    generation only writes a constant as the recovered object it names
    //    when the use proves it is an address, and a vptr store / a
    //    __dynamic_cast argument does not prove it in the legacy emitter
    //    (measured: `field_0 = 19696`, `__dynamic_cast(p, 19504, 19520, 0)`
    //    — numeric addresses into the original image, crashing the
    //    reconstruction).  The evidence is recorded in the value graph as
    //    a load through the constant with no definition site: it is never
    //    emitted (only structured statements are), and it makes the use
    //    analysis label the constant Address, which is exactly the fact
    //    the RTTI recovery established.
    //
    // 2. Alias callees.  C1/C2 constructors and D1/D2 destructors are
    //    defined symbols at one address; the decompiler emits one of the
    //    names and a direct call naming the other was emitted as an
    //    undefined external (measured at O0: undefined _ZN5ShapeC2Eii).
    //    Clearing the call's name lets the decompiler's own callee
    //    resolution substitute the emitted name for the target address.
    //    Only proven aliases are touched: at least two defined function
    //    symbols share the call target address and the call names one.
    {
        const auto cpp = recover_cpp_types(bin);
        rep.cpp_vtables = int(cpp->vtables.size());
        rep.cpp_classes = int(cpp->classes.size());
        const CppFnEvidence cev = scan_cpp_function(fn, bin, *cpp);
        rep.union_overlaps = cev.union_overlaps;
        rep.virtual_calls = cev.virtual_calls;
        rep.vtable_header_loads = cev.header_loads;
        if (cev.virtual_calls || cev.header_loads || cev.vptr_stores ||
            cev.union_overlaps) {
            std::string msg = std::to_string(cev.virtual_calls) +
                              " virtual call(s), " +
                              std::to_string(cev.header_loads) +
                              " vtable header load(s), " +
                              std::to_string(cev.vptr_stores) +
                              " vptr store(s) of proven address points, " +
                              std::to_string(cev.union_overlaps) +
                              " union-like overlap(s)";
            for (const auto& n : cev.notes) msg += "; " + n;
            diag.info("types.cpp", msg, fn.entry);
        }
        const CppRewriteStats rw = apply_cpp_rewrites(fn, bin, *cpp);
        rep.virtual_calls = rw.virtual_calls;
        rep.vtable_header_loads = rw.header_loads;
        if (rw.virtual_calls || rw.header_loads || rw.dynamic_casts ||
            rw.alias_callees)
            diag.info("types.cpp.rewrite",
                      std::to_string(rw.virtual_calls) +
                          " virtual call(s) identity-resolved, " +
                          std::to_string(rw.header_loads) +
                          " header load(s) identity-resolved, " +
                          std::to_string(rw.dynamic_casts) +
                          " __dynamic_cast(s) identity-resolved, " +
                          std::to_string(rw.alias_callees) +
                          " alias callee(s) retargeted",
                      fn.entry);
        if (!cpp->vtables.empty() || !cpp->classes.empty()) {
            std::set<uint64_t> proven_addrs;
            for (const auto& vt : cpp->vtables) {
                proven_addrs.insert(vt.address_point);
                if (vt.group_base) proven_addrs.insert(vt.group_base);
            }
            for (const auto& cls : cpp->classes) proven_addrs.insert(cls.rtti);
            const size_t n0 = fn.values.size();
            for (size_t i = 0; i < n0; ++i) {
                const Value& v = fn.values[i];
                if (v.op != Op::Const || v.width < (bin.is_64 ? 8 : 4) ||
                    !proven_addrs.count(v.imm))
                    continue;
                Value marker;
                marker.op = Op::Load;
                marker.width = bin.is_64 ? 8 : 4;
                marker.args = {ValueId(i)};
                marker.name = "binoryx.cpp_address_evidence";
                fn.add_value(std::move(marker));
            }
        }
    }

    // Readable, evidence-based names replace the neutral placeholders.
    const NamingReport named = binoryx_env::get("BINORYX_NO_NAMING") ? NamingReport{} : assign_readable_names(fn, bin);
    rep.signed_vars = named.induction + named.accumulators + named.pointers + named.results;
    diag.info("types.recovered",
              std::to_string(rep.params) + " parameters, " + std::to_string(rep.locals) +
                  " locals, " + std::to_string(rep.globals) + " globals");
    return rep;
}

}  // namespace binoryx
