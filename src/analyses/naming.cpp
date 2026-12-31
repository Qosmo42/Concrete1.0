// BINORYX — readable naming.
// SPDX-License-Identifier: MIT

#include "binoryx/analyses/naming.hpp"

#include <algorithm>
#include <cstring>
#include <map>
#include <mutex>
#include <set>
#include <string>
#include <vector>

#include "binoryx/architecture/arch.hpp"

namespace binoryx {
namespace {

// What the code does with a variable, gathered from the value graph.
struct Usage {
    bool incremented = false;   // x = x + 1 / x = x - 1
    bool accumulated = false;   // x = x + something
    bool multiplied = false;    // x = x * something
    bool counted_down = false;  // x = x - 1 used as a loop test
    bool tested = false;        // feeds a comparison
    bool index = false;         // used as an array index
    bool dereferenced = false;  // used as an address
    bool called = false;        // used as an indirect call target
    bool returned = false;      // reaches a return
    bool call_arg = false;      // passed to a call
    bool stored = false;        // written to memory
    bool xored = false;         // combined with ^ (key schedule)
    int defs = 0;
    int first_block = 1 << 30;
};

bool is_const(const SsaFunction& fn, ValueId id, uint64_t value, bool& out) {
    if (id == kNoValue) return false;
    const Value& v = fn.values[id];
    if (v.op != Op::Const) return false;
    out = (v.imm == value);
    return true;
}

// True when `id` is the live-in or renamed value of variable `var`.
bool is_var_value(const SsaFunction& fn, ValueId id, uint32_t var) {
    if (id == kNoValue) return false;
    const Value& v = fn.values[id];
    if (v.op == Op::Var || v.op == Op::Phi) return uint32_t(v.extra) == var;
    return false;
}

class NameTable {
public:
    explicit NameTable(const SsaFunction& fn) : fn_(fn) {}

    std::string take(const std::string& base) {
        auto it = counters_.find(base);
        if (it == counters_.end()) {
            counters_[base] = 1;
            if (used_.insert(base).second) return base;
        }
        for (;;) {
            const int n = counters_[base]++;
            const std::string candidate = base + std::to_string(n);
            if (used_.insert(candidate).second) return candidate;
        }
    }
    void reserve(const std::string& n) { used_.insert(n); }
    // Claim an exact name (e.g. `str_4010`), suffixing until it is unique:
    // two variables with one name is a redeclaration in the output C.
    std::string claim(const std::string& want) {
        if (used_.insert(want).second) return want;
        for (int n = 1;; ++n) {
            const std::string candidate = want + "_" + std::to_string(n);
            if (used_.insert(candidate).second) return candidate;
        }
    }

private:
    const SsaFunction& fn_;
    std::set<std::string> used_;
    std::map<std::string, int> counters_;
};

// --- pointer-slot relocation evidence -------------------------------------
// See naming.hpp. The classification below is by relocation *meaning*, per
// architecture: only entries whose result is "the address of X" are kept.

struct RelocRegistry {
    std::mutex mu;
    std::string fingerprint;
    std::shared_ptr<const std::vector<RelocSlotEvidence>> slots =
        std::make_shared<const std::vector<RelocSlotEvidence>>();
};

RelocRegistry& reloc_registry() {
    static RelocRegistry reg;
    return reg;
}

// How a relocation type forms its value.
enum class RelocForm : uint8_t {
    Skip,       // not an address slot we may initialise (PLT, IRELATIVE, TLS…)
    Relative,   // target = addend (the file word is zero)
    Symbol,     // target = symbol value + addend
    Stored,     // target = the word already stored in the slot (PE base reloc)
};

RelocForm classify_reloc(const Binary& bin, uint32_t type, uint8_t& width) {
    width = bin.is_64 ? 8 : 4;
    if (bin.format == BinFormat::PE) {
        if (type == 10) { width = 8; return RelocForm::Stored; }   // DIR64
        if (type == 3) { width = 4; return RelocForm::Stored; }    // HIGHLOW
        return RelocForm::Skip;
    }
    switch (bin.arch) {
        case Arch::X86_64:
            switch (type) {
                case 8: return RelocForm::Relative;                 // R_X86_64_RELATIVE
                case 1: return RelocForm::Symbol;                   // R_X86_64_64
                case 6: return RelocForm::Symbol;                   // R_X86_64_GLOB_DAT
                case 10: case 11: width = 4; return RelocForm::Symbol;  // 32 / 32S
                default: return RelocForm::Skip;  // JUMP_SLOT 7, IRELATIVE 37, COPY 5, TLS…
            }
        case Arch::AArch64:
            switch (type) {
                case 1027: return RelocForm::Relative;              // R_AARCH64_RELATIVE
                case 257: return RelocForm::Symbol;                 // R_AARCH64_ABS64
                case 1025: return RelocForm::Symbol;                // R_AARCH64_GLOB_DAT
                case 258: width = 4; return RelocForm::Symbol;      // R_AARCH64_ABS32
                default: return RelocForm::Skip;  // JUMP_SLOT 1026, IRELATIVE 1032, TLS…
            }
        case Arch::ARM32:
            width = 4;
            switch (type) {
                case 23: return RelocForm::Relative;                // R_ARM_RELATIVE
                case 2: return RelocForm::Symbol;                   // R_ARM_ABS32
                case 21: return RelocForm::Symbol;                  // R_ARM_GLOB_DAT
                default: return RelocForm::Skip;  // JUMP_SLOT 22, TLS…
            }
        case Arch::X86_32:
            width = 4;
            switch (type) {
                case 8: return RelocForm::Relative;                 // R_386_RELATIVE
                case 1: return RelocForm::Symbol;                   // R_386_32
                case 6: return RelocForm::Symbol;                   // R_386_GLOB_DAT
                default: return RelocForm::Skip;
            }
        default:
            return RelocForm::Skip;
    }
}

bool special_section(const std::string& name) {
    // Sections whose contents are loader machinery, not program data: a slot
    // pointing into one, or sitting in one, is not a program pointer table.
    static const char* kSpecial[] = {".got", ".got.plt", ".plt", ".dynamic",
                                     ".eh_frame", ".eh_frame_hdr", ".init_array",
                                     ".fini_array", ".preinit_array", ".iplt"};
    for (const char* s : kSpecial)
        if (name == s) return true;
    return name.rfind(".note", 0) == 0 || name.rfind(".debug", 0) == 0 ||
           name.rfind(".rela", 0) == 0 || name.rfind(".rel", 0) == 0;
}

uint64_t read_slot_word(const Binary& bin, uint64_t addr, uint8_t width) {
    const uint8_t* p = bin.vaddr_to_ptr(addr, width);
    if (!p) return 0;
    uint64_t v = 0;
    for (uint8_t i = 0; i < width; ++i) v |= uint64_t(p[i]) << (8 * i);
    return bin.is_little ? v : __builtin_bswap64(v) >> (64 - 8 * width);
}

}  // namespace

void register_relocation_evidence(const Binary& bin) {
    // Fingerprint: the same Binary object is re-registered once per
    // function, so the common case must be a comparison, not a rebuild.
    std::string fp = bin.path;
    fp += "|" + std::to_string(bin.image_size());
    fp += "|" + std::to_string(bin.relocations.size());
    fp += "|" + std::to_string(bin.symbols.size());
    fp += "|" + std::to_string(reinterpret_cast<uintptr_t>(bin.image_data()));
    {
        std::lock_guard<std::mutex> lock(reloc_registry().mu);
        if (reloc_registry().fingerprint == fp) return;
    }

    std::vector<RelocSlotEvidence> out;
    std::set<uint64_t> seen_slots;
    // Bounds: evidence is copied (target bytes included), so cap both the
    // slot count and the total copied data well above real pointer tables.
    constexpr size_t kMaxSlots = 65536;
    constexpr size_t kMaxTargetBytesTotal = 8u << 20;
    constexpr uint64_t kMaxTargetExtent = 4096;
    size_t bytes_copied = 0;

    // Defined symbols by name and by address, for target resolution.
    std::map<std::string, std::set<uint64_t>> defined_by_name;
    std::map<uint64_t, std::vector<std::string>> functions_at;
    std::map<uint64_t, uint64_t> object_size_at;
    for (const auto& s : bin.symbols) {
        if (!s.defined || s.name.empty()) continue;
        defined_by_name[s.name].insert(s.value);
        if (s.kind == SymbolKind::Function) {
            functions_at[s.value].push_back(s.name);
            if (s.value & 1) functions_at[s.value & ~uint64_t(1)].push_back(s.name);
        }
        if (s.size > 0)
            object_size_at[s.value] = std::max(object_size_at[s.value], s.size);
    }

    for (const auto& rel : bin.relocations) {
        if (out.size() >= kMaxSlots) break;
        uint8_t width = 8;
        const RelocForm form = classify_reloc(bin, rel.type, width);
        if (form == RelocForm::Skip) continue;
        const Section* host = bin.section_containing(rel.offset);
        if (!host || !host->alloc || special_section(host->name)) continue;
        if (!seen_slots.insert(rel.offset).second) continue;

        RelocSlotEvidence ev;
        ev.slot = rel.offset;
        ev.width = width;
        ev.symbol = rel.has_symbol ? rel.symbol : "";
        const int64_t addend = int64_t(rel.addend);
        switch (form) {
            case RelocForm::Relative:
                // REL form (ARM32) stores the addend in the slot itself.
                ev.target = rel.addend ? rel.addend : read_slot_word(bin, rel.offset, width);
                ev.symbol_defined = true;
                break;
            case RelocForm::Stored:
                ev.target = read_slot_word(bin, rel.offset, width);
                ev.symbol_defined = true;
                break;
            case RelocForm::Symbol: {
                if (ev.symbol.rfind("@addr_", 0) == 0) {
                    // Unnamed defined symbol (typically a section symbol):
                    // the loader encoded its value, so the target is exact.
                    ev.target = std::stoull(ev.symbol.substr(6), nullptr, 16) +
                                uint64_t(addend);
                    ev.symbol_defined = true;
                    ev.symbol.clear();
                } else if (ev.symbol.empty() || ev.symbol.rfind("@local_", 0) == 0) {
                    continue;  // no usable symbol identity
                } else {
                    auto it = defined_by_name.find(ev.symbol);
                    if (it == defined_by_name.end()) {
                        ev.symbol_defined = false;  // external: resolve by name
                        ev.target = 0;
                    } else if (it->second.size() > 1) {
                        ev.ambiguous = true;  // same name, several objects
                        ev.symbol_defined = true;
                    } else {
                        ev.target = *it->second.begin() + uint64_t(addend);
                        ev.symbol_defined = true;
                    }
                }
                break;
            }
            case RelocForm::Skip:
                continue;
        }
        if (ev.symbol_defined && !ev.ambiguous && ev.target == 0) continue;

        if (ev.symbol_defined && !ev.ambiguous) {
            auto fit = functions_at.find(ev.target);
            if (fit == functions_at.end() && (ev.target & 1))
                fit = functions_at.find(ev.target & ~uint64_t(1));
            if (fit != functions_at.end()) {
                ev.target_function_names = fit->second;
                std::sort(ev.target_function_names.begin(), ev.target_function_names.end());
                ev.target_function_names.erase(
                    std::unique(ev.target_function_names.begin(),
                                ev.target_function_names.end()),
                    ev.target_function_names.end());
            }
            const Section* sec = bin.section_containing(ev.target);
            if (sec) {
                ev.target_section = sec->name;
                ev.target_executable = sec->executable;
                ev.target_writable = sec->writable;
                // Data target bytes, so code generation can emit the object
                // when nothing else recovered it. Extent comes from the
                // symbol size when known, else the next symbol or the
                // section end, always capped.
                if (sec->alloc && !sec->executable && !special_section(sec->name) &&
                    (sec->type == 1 || sec->type == 8)) {  // PROGBITS / NOBITS
                    uint64_t extent = kMaxTargetExtent;
                    auto sit = object_size_at.find(ev.target);
                    if (sit != object_size_at.end() && sit->second > 0)
                        extent = sit->second;
                    else {
                        auto nit = object_size_at.upper_bound(ev.target);
                        if (nit != object_size_at.end() && nit->first > ev.target)
                            extent = std::min(extent, nit->first - ev.target);
                    }
                    const uint64_t sec_left = sec->addr + sec->size - ev.target;
                    extent = std::min({extent, sec_left, kMaxTargetExtent});
                    if (extent > 0 && bytes_copied + extent <= kMaxTargetBytesTotal) {
                        ev.target_extent = extent;
                        ev.target_bytes.assign(size_t(extent), 0);
                        if (sec->type != 8) {  // NOBITS: zero-filled, no file bytes
                            const uint8_t* p = bin.vaddr_to_ptr(ev.target, 1);
                            if (p) {
                                // Only the file-backed part may be copied.
                                uint64_t avail = extent;
                                const uint64_t file_off = sec->offset + (ev.target - sec->addr);
                                if (file_off < bin.image_size())
                                    avail = std::min(avail, uint64_t(bin.image_size()) - file_off);
                                else
                                    avail = 0;
                                std::memcpy(ev.target_bytes.data(), p, size_t(avail));
                            }
                        }
                        bytes_copied += size_t(extent);
                    }
                }
            }
        }
        out.push_back(std::move(ev));
    }
    std::sort(out.begin(), out.end(),
              [](const RelocSlotEvidence& a, const RelocSlotEvidence& b) {
                  return a.slot < b.slot;
              });

    std::lock_guard<std::mutex> lock(reloc_registry().mu);
    reloc_registry().fingerprint = fp;
    reloc_registry().slots =
        std::make_shared<const std::vector<RelocSlotEvidence>>(std::move(out));
}

std::shared_ptr<const std::vector<RelocSlotEvidence>> relocation_evidence() {
    std::lock_guard<std::mutex> lock(reloc_registry().mu);
    return reloc_registry().slots;
}

NamingReport assign_readable_names(SsaFunction& fn, const Binary& bin) {
    // Code generation needs the pointer-slot evidence for this binary; the
    // naming pass is where the function and the image meet before codegen.
    register_relocation_evidence(bin);
    NamingReport rep;
    const size_t nv = fn.values.size();
    const ArchInfo& ai = arch_info(fn.arch);

    std::vector<std::vector<ValueId>> defs(fn.vars.size());
    for (const auto& b : fn.blocks)
        for (const auto& s : b.stmts)
            if (s.kind == SsaStmt::Kind::Def && s.var < defs.size())
                defs[s.var].push_back(s.value);

    // --- gather usage per variable -------------------------------------
    std::vector<Usage> use(fn.vars.size());
    auto note_value = [&](uint32_t var, ValueId id) {
        if (var >= use.size() || id == kNoValue) return;
        const Value& v = fn.values[id];
        Usage& u = use[var];
        ++u.defs;
        switch (v.op) {
            case Op::Add:
            case Op::Sub: {
                if (v.args.size() != 2) break;
                for (int k = 0; k < 2; ++k) {
                    bool one = false;
                    if (is_const(fn, v.args[size_t(1 - k)], 1, one) && one &&
                        is_var_value(fn, v.args[size_t(k)], var)) {
                        if (v.op == Op::Add) u.incremented = true;
                        else u.counted_down = true;
                    }
                }
                if (is_var_value(fn, v.args[0], var) || is_var_value(fn, v.args[1], var))
                    u.accumulated = true;
                break;
            }
            case Op::Mul:
                if (v.args.size() == 2 && (is_var_value(fn, v.args[0], var) ||
                                           is_var_value(fn, v.args[1], var)))
                    u.multiplied = true;
                break;
            case Op::Lt:
            case Op::Le:
            case Op::Gt:
            case Op::Ge:
            case Op::Eq:
            case Op::Ne:
            case Op::ULt:
            case Op::ULe:
            case Op::UGt:
            case Op::UGe:
                u.tested = true;
                break;
            case Op::Load:
                if (!v.args.empty() && is_var_value(fn, v.args[0], var)) u.dereferenced = true;
                break;
            default: break;
        }
    };

    for (size_t var = 0; var < fn.vars.size(); ++var)
        for (ValueId id : defs[var]) note_value(uint32_t(var), id);

    // A variable updated by an expression that contains its own value is an
    // accumulator even when the update is nested (`key = key * 31 + 7`).
    for (size_t var = 0; var < fn.vars.size(); ++var) {
        for (ValueId id : defs[var]) {
            const Value& v = fn.values[id];
            for (ValueId a : v.args) {
                if (a == kNoValue || a >= fn.values.size()) continue;
                const Value& inner = fn.values[a];
                for (ValueId b : inner.args) {
                    if (b == kNoValue || b >= fn.values.size()) continue;
                    if (is_var_value(fn, b, uint32_t(var))) {
                        use[var].accumulated = true;
                        if (v.op == Op::Add && inner.op == Op::Mul) use[var].multiplied = true;
                    }
                }
            }
        }
    }

    // Uses that are not definitions: comparisons, loads, calls, returns.
    for (size_t i = 0; i < nv; ++i) {
        const Value& v = fn.values[i];
        if (v.op == Op::Var || v.op == Op::Phi) continue;
        for (size_t k = 0; k < v.args.size(); ++k) {
            // Look through casts: `x ^ (uint8_t)key` still uses the key.
            ValueId arg = v.args[k];
            if (arg == kNoValue || arg >= fn.values.size()) continue;  // unfilled phi input
            const Value* a = &fn.values[arg];
            for (int depth = 0; depth < 3 && a->op == Op::Cast && !a->args.empty(); ++depth) {
                if (a->args[0] == kNoValue || a->args[0] >= fn.values.size()) break;
                a = &fn.values[a->args[0]];
            }
            if (a->op != Op::Var && a->op != Op::Phi) continue;
            const uint32_t var = uint32_t(a->extra);
            if (var >= use.size()) continue;
            Usage& u = use[var];
            switch (v.op) {
                case Op::Lt:
                case Op::Le:
                case Op::Gt:
                case Op::Ge:
                case Op::Eq:
                case Op::Ne:
                case Op::ULt:
                case Op::ULe:
                case Op::UGt:
                case Op::UGe: u.tested = true; break;
                case Op::Load: u.dereferenced = true; break;
                case Op::Add:
                    // A pointer plus this value means it is used as an index.
                    if (k == 1 && (fn.values[v.args[0]].op == Op::Var ||
                                   fn.values[v.args[0]].op == Op::Phi))
                        u.index = true;
                    break;
                case Op::Xor: u.xored = true; break;
            case Op::Call: u.call_arg = true; break;
                default: break;
            }
        }
    }
    // A variable used as an indirect call target is a function pointer:
    // that is the strongest type evidence a call site gives.
    for (const Value& v : fn.values) {
        if (v.op != Op::Call || v.target == kNoValue) continue;
        const Value& t = fn.values[v.target];
        if ((t.op == Op::Var || t.op == Op::Phi) && t.extra < use.size())
            use[t.extra].called = true;
    }
    for (const auto& b : fn.blocks) {
        for (const auto& s : b.stmts) {
            if (s.kind == SsaStmt::Kind::Store && s.value != kNoValue) {
                const Value& v = fn.values[s.value];
                if ((v.op == Op::Var || v.op == Op::Phi) && v.extra < use.size())
                    use[v.extra].stored = true;
            }
            if (s.kind == SsaStmt::Kind::Ret && s.ret.has_value()) {
                const Value& v = fn.values[*s.ret];
                if ((v.op == Op::Var || v.op == Op::Phi) && v.extra < use.size())
                    use[v.extra].returned = true;
            }
        }
    }
    // The ABI return register that reaches a return is the function's result.
    for (auto& v : fn.vars) {
        if (v.storage != Var::Storage::Register || v.reg_cell != ai.ret) continue;
        if (use[v.id].returned || use[v.id].defs > 0) use[v.id].returned = true;
    }

    // --- assign names ---------------------------------------------------
    NameTable names(fn);
    for (const char* reserved : {"main", "if", "while", "for", "switch", "return", "int",
                                 "long", "char", "void", "static", "const", "sizeof"})
        names.reserve(reserved);
    // Reserve every DWARF name up front: generated names (result/v/i) must
    // never collide with a debug local, whatever order fn.vars is in.
    for (const auto& v : fn.vars)
        if (v.name_from_debug && !v.name.empty()) names.reserve(v.name);

    // Parameters first: they are the most visible part of the signature.
    // A name that came from debug information is evidence, not a placeholder:
    // the producer said what the variable is called, so it is left as it is.
    for (uint32_t id : fn.params) {
        if (id >= fn.vars.size()) continue;
        Var& v = fn.vars[id];
        if (v.name_from_debug) continue;
        const Usage& u = use[id];
        std::string base;
        if (u.called) base = "callback";
        else if (u.dereferenced || v.is_address) base = "data";
        else if (u.tested && !u.incremented) base = "n";
        else if (u.incremented) base = "count";
        else base = "arg";
        v.name = names.take(base);
        ++rep.neutral;
    }

    for (auto& v : fn.vars) {
        if (v.is_param || v.name_from_debug) continue;
        const Usage& u = use[v.id];
        std::string base;
        switch (v.storage) {
            case Var::Storage::Register:
                if (v.reg_cell == ai.ret) base = "result";
                else if (u.incremented) base = "i";
                else base = std::string("r_") + ai.reg_name(v.reg_cell);
                break;
            case Var::Storage::Stack:
                if (u.xored && (u.accumulated || u.multiplied)) { base = "key"; ++rep.accumulators; }
                else if (u.dereferenced) { base = "ptr"; ++rep.pointers; }
                else if (u.incremented) { base = "i"; ++rep.induction; }
                else if (u.counted_down) { base = "count"; ++rep.induction; }
                else if (u.multiplied) { base = "product"; ++rep.accumulators; }
                else if (u.accumulated) { base = "sum"; ++rep.accumulators; }
                else if (v.width == 1) base = "ch";
                else { base = "v"; ++rep.neutral; }
                break;
            case Var::Storage::Global: {
                char buf[40];
                snprintf(buf, sizeof(buf), "g_%llx", (unsigned long long)v.global_addr);
                base = buf;
                break;
            }
            case Var::Storage::Temp:
                if (u.xored && u.accumulated) { base = "key"; ++rep.accumulators; }
                else if (u.returned) { base = "result"; ++rep.results; }
                else if (u.accumulated) { base = "sum"; ++rep.accumulators; }
                else base = "tmp";
                break;
            case Var::Storage::Param: break;
        }
        if (base == "v" || base == "tmp") {
            v.name = names.take(base);
        } else {
            v.name = names.take(base);
        }
        if (base == "result") ++rep.results;
    }

    // Globals that hold printable data get a name that says so.  Only a
    // byte-wide view can be the string object itself: a wider view of the
    // same address is a scalar, and naming it str_<addr> collides with
    // the recovered `static const char str_<addr>[]` another function
    // emits for the byte view, while g_<addr> is the one canonical scalar
    // name every width agrees on.
    for (auto& v : fn.vars) {
        if (v.storage != Var::Storage::Global || v.name_from_debug) continue;
        if (v.width != 1) continue;
        const uint8_t* p = bin.vaddr_to_ptr(v.global_addr, 4);
        bool printable = p != nullptr;
        for (int i = 0; printable && i < 4; ++i)
            if (p[i] < 0x20 || p[i] > 0x7e) printable = false;
        if (!printable) continue;
        char buf[40];
        snprintf(buf, sizeof(buf), "str_%llx", (unsigned long long)v.global_addr);
        v.name = names.claim(buf);
    }
    return rep;
}

}  // namespace binoryx
