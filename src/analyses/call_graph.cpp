// BINORYX — call graph analysis.
// SPDX-License-Identifier: MIT
//
// See call_graph.hpp for the evidence model.  Implementation shape:
//
//   1. Recover the function set exactly the way the decompiler does
//      (defined function symbols; symbol-free discovery when there are no
//      static function symbols or it is forced; entry point last), so the
//      graph and the reconstructed C agree on what a function is.
//   2. Map PLT stubs to imported symbols from the JUMP_SLOT relocation
//      order (the same layout rule the decompiler uses; that helper is
//      file-local to decompiler.cpp, so the rule is reimplemented here —
//      moving it into a shared header would remove the duplication).
//   3. Walk each body by recursive descent with a small abstract state:
//      which registers provably hold a constant address (lea/adr/adrp+add,
//      mov imm, a load from a slot whose relocation or stored word names
//      the target).  States merge at join points — a register that is not
//      the same constant on every incoming path becomes unknown — so an
//      indirect edge is emitted only on proof, and everything else is
//      counted unresolved with its operand shape named.
#include "binoryx/analysis/call_graph.hpp"

#include <capstone/arm64.h>
#include <capstone/capstone.h>
#include <capstone/x86.h>

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <map>
#include <optional>
#include <set>
#include <unordered_map>
#include <unordered_set>
#include <utility>

#include "binoryx/decompiler/discovery.hpp"

namespace binoryx {

const char* callee_kind_name(CalleeKind k) {
    switch (k) {
        case CalleeKind::Internal: return "internal";
        case CalleeKind::External: return "external";
        case CalleeKind::UnknownAddress: return "unknown-address";
    }
    return "unknown";
}

const char* call_kind_name(CallKind k) {
    switch (k) {
        case CallKind::Direct: return "direct";
        case CallKind::TailCall: return "tail";
        case CallKind::Indirect: return "indirect";
    }
    return "unknown";
}

namespace {

using Clock = std::chrono::steady_clock;

std::string hex_addr(uint64_t a) {
    char buf[32];
    std::snprintf(buf, sizeof(buf), "0x%llx", (unsigned long long)a);
    return buf;
}

bool eq(const char* a, const char* b) { return std::strcmp(a, b) == 0; }

// Capstone folds hint prefixes into the mnemonic ("notrack jmp" for a
// CET switch jump, "bnd jmp" in .plt.sec); they are not the operation.
const char* base_mnemonic(const char* m) {
    for (;;) {
        if (std::strncmp(m, "notrack ", 8) == 0) m += 8;
        else if (std::strncmp(m, "bnd ", 4) == 0) m += 4;
        else if (std::strncmp(m, "lock ", 5) == 0) m += 5;
        else return m;
    }
}

// Well-known noreturn runtime names: a call to one ends the block, so the
// walk does not fall through into padding or the next function.  Same
// evidence rule as discovery: names only, never shape.
bool is_noreturn_name(const std::string& raw) {
    const std::string n = raw.substr(0, raw.find('@'));
    static const char* kNames[] = {
        "exit", "_exit", "_Exit", "quick_exit", "abort", "__assert_fail",
        "__assert_perror_fail", "__stack_chk_fail", "__fortify_fail",
        "__chk_fail", "__libc_fatal", "err", "errx", "verr", "verrx",
        "__cxa_pure_virtual", "__cxa_deleted_virtual", "_ZSt9terminatev",
        "__throw_bad_alloc", "__throw_length_error", "__throw_out_of_range",
        "__throw_logic_error", "__throw_runtime_error", "__throw_bad_cast",
        "__throw_bad_typeid", "__throw_invalid_argument",
    };
    for (const char* k : kNames)
        if (n == k) return true;
    return false;
}

struct Func {
    uint64_t addr = 0;
    uint64_t limit = 0;  // first byte past the known extent
    std::string name;
};

// A value a register provably holds: either a concrete address, or an
// imported symbol (a GOT load whose relocation names the import and for
// which no PLT stub address is known).
struct Value {
    bool known = false;
    uint64_t addr = 0;
    std::string external;
    static Value of_addr(uint64_t a) { return Value{true, a, {}}; }
    static Value of_external(std::string n) { return Value{true, 0, std::move(n)}; }
    bool same(const Value& o) const {
        return known == o.known && addr == o.addr && external == o.external;
    }
};

struct State {
    std::map<int, Value> regs;      // canonical reg id -> proven value
    uint64_t jt_base = 0;           // switch table address, when proven
    uint8_t jt_entry = 0;           // table entry width in bytes
    uint64_t jt_target_base = 0;    // aarch64: base the entries offset from

    Value get(int reg) const {
        auto it = regs.find(reg);
        return it == regs.end() ? Value{} : it->second;
    }
    void set(int reg, Value v) {
        if (v.known)
            regs[reg] = std::move(v);
        else
            regs.erase(reg);
    }
    // Merge `in` into this state; true when this state changed (weakened
    // or gained a first value), so the block must be re-walked.
    bool merge_from(const State& in, bool first) {
        if (first) {
            *this = in;
            return true;
        }
        bool changed = false;
        for (auto it = regs.begin(); it != regs.end();) {
            auto jt = in.regs.find(it->first);
            if (jt == in.regs.end() || !it->second.same(jt->second)) {
                it = regs.erase(it);
                changed = true;
            } else {
                ++it;
            }
        }
        if (jt_base != in.jt_base || jt_entry != in.jt_entry) {
            if (jt_base || jt_entry) changed = true;
            jt_base = 0;
            jt_entry = 0;
        }
        if (jt_target_base != in.jt_target_base) {
            if (jt_target_base) changed = true;
            jt_target_base = 0;
        }
        return changed;
    }
};

struct SiteOutcome {
    uint64_t caller = 0;
    CallKind kind = CallKind::Direct;
    std::set<size_t> callees;  // node indices proven at this site
    bool unresolved = false;
    std::string reason;
    bool unknown_target = false;
};

struct Builder {
    Builder(const Binary& b, const CallGraphOptions& o, DiagnosticSink& d)
        : bin(b), opt(o), diag(d) {}

    const Binary& bin;
    const CallGraphOptions& opt;
    DiagnosticSink& diag;

    std::vector<Func> funcs;
    std::unordered_map<uint64_t, size_t> func_index;  // addr -> funcs index
    std::map<uint64_t, std::string> plt_map;          // stub addr -> import
    std::unordered_map<std::string, uint64_t> plt_by_name;
    std::unordered_map<uint64_t, const Relocation*> reloc_by_offset;
    std::unordered_map<std::string, uint64_t> defined_by_name;
    std::unordered_map<uint64_t, std::string> defined_name_by_addr;

    CallGraph graph;
    std::unordered_map<uint64_t, size_t> node_by_addr;      // internal+unknown
    std::unordered_map<std::string, size_t> node_by_external;
    // Keyed by (caller, site): a cold block shared by two functions must
    // not let the second walk overwrite the first caller's edges.
    std::map<std::pair<uint64_t, uint64_t>, SiteOutcome> sites;
    // (caller, site) -> reason, so an unresolved indirect jump (tail
    // call / switch / computed goto) is named, not only counted.
    std::map<std::pair<uint64_t, uint64_t>, std::string> unresolved_jumps;
    std::set<uint64_t> jt_sites;  // switch sites already counted
    Clock::time_point deadline{};
    bool has_deadline = false;

    bool executable(uint64_t addr) const {
        const Section* s = bin.section_containing(addr);
        if (s) return s->executable;
        for (const auto& p : bin.segments)
            if (p.type == 1 && (p.flags & 1) && addr >= p.vaddr &&
                addr < p.vaddr + p.filesz)
                return true;
        return false;
    }

    size_t internal_node(const Func& f) {
        auto it = node_by_addr.find(f.addr);
        if (it != node_by_addr.end()) return it->second;
        CallGraphNode n;
        n.address = f.addr;
        n.name = f.name;
        n.kind = CalleeKind::Internal;
        n.is_function = true;
        n.size = f.limit > f.addr ? f.limit - f.addr : 0;
        graph.nodes.push_back(std::move(n));
        node_by_addr[f.addr] = graph.nodes.size() - 1;
        return graph.nodes.size() - 1;
    }

    size_t external_node(const std::string& name, uint64_t stub_addr) {
        auto it = node_by_external.find(name);
        if (it != node_by_external.end()) {
            if (!graph.nodes[it->second].address && stub_addr)
                graph.nodes[it->second].address = stub_addr;
            return it->second;
        }
        CallGraphNode n;
        n.address = stub_addr;
        n.name = name;
        n.kind = CalleeKind::External;
        graph.nodes.push_back(std::move(n));
        node_by_external[name] = graph.nodes.size() - 1;
        return graph.nodes.size() - 1;
    }

    size_t unknown_node(uint64_t addr) {
        auto it = node_by_addr.find(addr);
        if (it != node_by_addr.end()) return it->second;
        CallGraphNode n;
        n.address = addr;
        n.name = "sub_" + hex_addr(addr).substr(2);
        n.kind = CalleeKind::UnknownAddress;
        graph.nodes.push_back(std::move(n));
        node_by_addr[addr] = graph.nodes.size() - 1;
        return graph.nodes.size() - 1;
    }

    // What a pointer slot provably contains.  A relocation is the
    // strongest evidence (it is what the loader will write); the stored
    // word is next (a non-PIE function-pointer table).  A slot whose
    // contents prove nothing returns an unknown Value.
    Value resolve_slot(uint64_t slot) const {
        auto rit = reloc_by_offset.find(slot);
        if (rit != reloc_by_offset.end()) {
            const Relocation& r = *rit->second;
            if (r.has_symbol && !r.symbol.empty()) {
                auto dit = defined_by_name.find(r.symbol);
                if (dit != defined_by_name.end() && dit->second)
                    return Value::of_addr(dit->second + r.addend);
                // Import: prefer its PLT stub address so the node carries
                // a concrete address; the name is the identity either way.
                auto pit = plt_by_name.find(r.symbol);
                if (pit != plt_by_name.end()) return Value::of_addr(pit->second);
                return Value::of_external(r.symbol);
            }
            if (r.addend) return Value::of_addr(r.addend);  // RELATIVE/IRELATIVE
        }
        const uint64_t word = bin.is_64 ? bin.read_u64(slot) : bin.read_u32(slot);
        if (word && executable(word)) return Value::of_addr(word);
        return Value{};
    }

    // Map PLT stub addresses to imported symbols.  JUMP_SLOT relocations
    // are emitted in stub order; the header size differs per arch/layout
    // and is trusted only when it exactly accounts for the section size.
    void build_plt_map() {
        const Section* plt = bin.section_by_name(".plt");
        const Section* plt_sec = bin.section_by_name(".plt.sec");
        if (!plt && !plt_sec) return;
        const uint32_t jump_slot = bin.arch == Arch::AArch64 ? 1026u
                                   : bin.arch == Arch::ARM32 ? 22u
                                                             : 7u;
        std::vector<const Relocation*> slots;
        for (const auto& r : bin.relocations)
            if (r.type == jump_slot && r.has_symbol && !r.symbol.empty())
                slots.push_back(&r);
        std::sort(slots.begin(), slots.end(),
                  [](const Relocation* a, const Relocation* b) {
                      return a->offset < b->offset;
                  });
        if (slots.empty()) return;
        const Section* base = plt_sec ? plt_sec : plt;
        uint64_t stride = 16;
        uint64_t header = plt_sec ? 0 : stride;
        if (bin.arch == Arch::AArch64 && !plt_sec &&
            base->size == 32 + 16 * slots.size())
            header = 32;
        uint64_t first = base->addr + header;
        if (bin.arch == Arch::ARM32 && !plt_sec) {
            const uint64_t n = slots.size();
            if (base->size == 32 + 16 * n) {
                first = base->addr + 32;
            } else if (base->size == 20 + 12 * n) {
                first = base->addr + 20;
                stride = 12;
            }
        }
        for (size_t i = 0; i < slots.size(); ++i) {
            const uint64_t addr = first + i * stride;
            if (base->size && (addr < base->addr || addr >= base->addr + base->size))
                break;
            plt_map[addr] = slots[i]->symbol;
            plt_by_name.emplace(slots[i]->symbol, addr);
        }
    }

    // Function set: mirrors decompiler.cpp's discover_functions so the
    // graph names the same functions the decompiler reconstructs.
    void collect_functions() {
        std::vector<const Symbol*> syms;
        for (const auto& s : bin.symbols) {
            if (!s.defined || s.kind != SymbolKind::Function) continue;
            if (s.value == 0 || !executable(s.value)) continue;
            syms.push_back(&s);
        }
        std::sort(syms.begin(), syms.end(),
                  [](const Symbol* a, const Symbol* b) { return a->value < b->value; });
        // Next distinct symbol address for each entry, precomputed so a
        // binary with many zero-size symbols stays linear, not quadratic.
        std::vector<uint64_t> next_addr(syms.size(), 0);
        for (size_t i = syms.size(); i-- > 0;) {
            if (i + 1 < syms.size())
                next_addr[i] = syms[i + 1]->value > syms[i]->value
                                   ? syms[i + 1]->value
                                   : next_addr[i + 1];
        }
        std::set<uint64_t> seen;
        for (size_t i = 0; i < syms.size(); ++i) {
            const Symbol& s = *syms[i];
            if (!seen.insert(s.value).second) continue;
            uint64_t limit = s.value + s.size;
            if (s.size == 0) {
                const uint64_t next = next_addr[i];
                const Section* sec = bin.section_containing(s.value);
                const uint64_t sec_end = sec ? sec->addr + sec->size : s.value + 4096;
                limit = next ? std::min(next, sec_end) : sec_end;
            }
            if (limit <= s.value) limit = s.value + 1;
            funcs.push_back(Func{s.value, limit, s.name});
        }

        bool have_static = false;
        for (const Symbol* s : syms)
            if (s->source == SymbolSource::Static) have_static = true;
        const bool scan_supported =
            bin.arch == Arch::X86_64 || bin.arch == Arch::AArch64;
        const bool scan_wanted =
            opt.force_discovery || (bin.format == BinFormat::ELF && !have_static);
        if (scan_supported && scan_wanted && opt.discovery_enabled) {
            DiscoveryOptions dopt;
            dopt.max_functions = opt.max_functions;
            dopt.deadline_seconds = opt.discovery_timeout_s;
            const DiscoveryResult found =
                discover_functions_without_symbols(bin, dopt, diag);
            graph.stats.discovery_ran = true;
            graph.stats.functions_discovered = found.functions.size();
            graph.stats.discovery_deadline_hit = found.stats.deadline_hit;
            graph.stats.discovery_capped = found.stats.capped;

            std::vector<uint64_t> known;
            for (const auto& f : funcs) known.push_back(f.addr);
            for (const auto& f : found.functions) known.push_back(f.address);
            std::sort(known.begin(), known.end());
            for (const auto& f : found.functions) {
                if (seen.count(f.address) || !executable(f.address)) continue;
                uint64_t limit = f.end;
                auto next = std::upper_bound(known.begin(), known.end(), f.address);
                if (next != known.end()) limit = std::min(limit, *next);
                if (limit <= f.address) continue;
                seen.insert(f.address);
                char nm[32];
                std::snprintf(nm, sizeof(nm), "sub_%llx",
                              (unsigned long long)f.address);
                funcs.push_back(Func{f.address, limit, nm});
            }
        }

        if (funcs.empty() && bin.entry && executable(bin.entry)) {
            const Section* sec = bin.section_containing(bin.entry);
            const uint64_t limit = sec ? sec->addr + sec->size : bin.entry + 4096;
            funcs.push_back(Func{bin.entry, limit, "entry"});
            diag.warn("callgraph.entry_only",
                      "no function symbols or discovery results; graph covers "
                      "the entry point only",
                      bin.entry);
        }
        std::sort(funcs.begin(), funcs.end(),
                  [](const Func& a, const Func& b) { return a.addr < b.addr; });
        for (size_t i = 0; i < funcs.size(); ++i) func_index[funcs[i].addr] = i;
    }
};

// ---------------------------------------------------------------------------
// Decoding
// ---------------------------------------------------------------------------
struct Decoder {
    explicit Decoder(const Binary& bin) {
        cs_arch a = CS_ARCH_X86;
        cs_mode m = CS_MODE_64;
        if (bin.arch == Arch::AArch64) {
            a = CS_ARCH_ARM64;
            m = bin.is_little ? CS_MODE_ARM : cs_mode(CS_MODE_ARM | CS_MODE_BIG_ENDIAN);
        } else if (bin.arch == Arch::X86_32) {
            m = CS_MODE_32;
        }
        if (cs_open(a, m, &h) != CS_ERR_OK) {
            h = 0;
            return;
        }
        cs_option(h, CS_OPT_DETAIL, CS_OPT_ON);
        cs_option(h, CS_OPT_SYNTAX, CS_OPT_SYNTAX_INTEL);
        insn = cs_malloc(h);
    }
    ~Decoder() {
        if (insn) cs_free(insn, 1);
        if (h) cs_close(&h);
    }
    Decoder(const Decoder&) = delete;
    Decoder& operator=(const Decoder&) = delete;
    bool ok() const { return h != 0 && insn != nullptr; }

    bool at(const Binary& bin, uint64_t addr) {
        const uint8_t* p = bin.vaddr_to_ptr(addr, 1);
        if (!p) return false;
        // Bytes available from addr to the end of its section/segment.
        size_t avail = 16;
        const Section* s = bin.section_containing(addr);
        if (s) avail = size_t(std::min<uint64_t>(s->addr + s->size - addr, 16));
        const uint8_t* code = p;
        size_t size = avail;
        uint64_t pc = addr;
        return cs_disasm_iter(h, &code, &size, &pc, insn);
    }
    csh h = 0;
    cs_insn* insn = nullptr;
};

int x86_canon(unsigned reg) {
    switch (reg) {
        case X86_REG_RAX: case X86_REG_EAX: case X86_REG_AX:
        case X86_REG_AL: case X86_REG_AH: return X86_REG_RAX;
        case X86_REG_RBX: case X86_REG_EBX: case X86_REG_BX:
        case X86_REG_BL: case X86_REG_BH: return X86_REG_RBX;
        case X86_REG_RCX: case X86_REG_ECX: case X86_REG_CX:
        case X86_REG_CL: case X86_REG_CH: return X86_REG_RCX;
        case X86_REG_RDX: case X86_REG_EDX: case X86_REG_DX:
        case X86_REG_DL: case X86_REG_DH: return X86_REG_RDX;
        case X86_REG_RSI: case X86_REG_ESI: case X86_REG_SI:
        case X86_REG_SIL: return X86_REG_RSI;
        case X86_REG_RDI: case X86_REG_EDI: case X86_REG_DI:
        case X86_REG_DIL: return X86_REG_RDI;
        case X86_REG_RBP: case X86_REG_EBP: case X86_REG_BP:
        case X86_REG_BPL: return X86_REG_RBP;
        case X86_REG_RSP: case X86_REG_ESP: case X86_REG_SP:
        case X86_REG_SPL: return X86_REG_RSP;
        case X86_REG_R8: case X86_REG_R8D: case X86_REG_R8W:
        case X86_REG_R8B: return X86_REG_R8;
        case X86_REG_R9: case X86_REG_R9D: case X86_REG_R9W:
        case X86_REG_R9B: return X86_REG_R9;
        case X86_REG_R10: case X86_REG_R10D: case X86_REG_R10W:
        case X86_REG_R10B: return X86_REG_R10;
        case X86_REG_R11: case X86_REG_R11D: case X86_REG_R11W:
        case X86_REG_R11B: return X86_REG_R11;
        case X86_REG_R12: case X86_REG_R12D: case X86_REG_R12W:
        case X86_REG_R12B: return X86_REG_R12;
        case X86_REG_R13: case X86_REG_R13D: case X86_REG_R13W:
        case X86_REG_R13B: return X86_REG_R13;
        case X86_REG_R14: case X86_REG_R14D: case X86_REG_R14W:
        case X86_REG_R14B: return X86_REG_R14;
        case X86_REG_R15: case X86_REG_R15D: case X86_REG_R15W:
        case X86_REG_R15B: return X86_REG_R15;
        default: return int(reg) + 4096;  // untracked families never alias GP
    }
}

int arm64_canon(csh h, unsigned reg) {
    const char* name = cs_reg_name(h, reg);
    if (!name) return int(reg) + 4096;
    if (eq(name, "fp")) return 29;
    if (eq(name, "lr")) return 30;
    if (eq(name, "sp") || eq(name, "wsp")) return 31;
    if ((name[0] == 'x' || name[0] == 'w') && name[1] >= '0' && name[1] <= '9')
        return std::atoi(name + 1);
    return int(reg) + 4096;
}

// ---------------------------------------------------------------------------
// Target classification and site recording
// ---------------------------------------------------------------------------
struct Walker {
    Walker(Builder& b, Decoder& d, Decoder& td) : b(b), dec(d), thunk_dec(td) {}
    Builder& b;
    Decoder& dec;
    Decoder& thunk_dec;

    void record(const Func& f, uint64_t site, CallKind kind, size_t node,
                bool unknown_target) {
        SiteOutcome& o = b.sites[{f.addr, site}];
        o.caller = f.addr;
        o.kind = kind;
        o.callees.insert(node);
        if (unknown_target) o.unknown_target = true;
    }
    void record_unresolved(const Func& f, uint64_t site, CallKind kind,
                           std::string reason) {
        SiteOutcome& o = b.sites[{f.addr, site}];
        o.caller = f.addr;
        o.kind = kind;
        o.unresolved = true;
        if (o.reason.empty()) o.reason = std::move(reason);
    }

    // If `addr` is a one-jump thunk (PLT-shaped or a bare jmp/br as its
    // first real instruction), the value it jumps to.  Evidence is the
    // instruction shape itself; anything with a body is not chased.
    std::optional<Value> thunk_target(uint64_t addr) {
        uint64_t pc = addr;
        State st;
        for (int i = 0; i < 6; ++i) {
            if (!thunk_dec.at(b.bin, pc)) return std::nullopt;
            const cs_insn& in = *thunk_dec.insn;
            const uint64_t next = pc + (in.size ? in.size : 1);
            const char* m = base_mnemonic(in.mnemonic);
            if (eq(m, "endbr64") || eq(m, "endbr32") || eq(m, "nop") ||
                std::strncmp(m, "bti", 3) == 0) {
                pc = next;
                continue;
            }
            if (b.bin.arch == Arch::AArch64) {
                if (!in.detail) return std::nullopt;
                const cs_arm64& a = in.detail->arm64;
                if (eq(m, "b") && a.op_count >= 1 && a.operands[0].type == ARM64_OP_IMM)
                    return Value::of_addr(uint64_t(a.operands[0].imm));
                if ((eq(m, "br") || eq(m, "braa") || eq(m, "brab")) &&
                    a.op_count >= 1 && a.operands[0].type == ARM64_OP_REG) {
                    Value v = st.get(arm64_canon(thunk_dec.h, a.operands[0].reg));
                    if (v.known) return v;
                    return std::nullopt;
                }
                // adrp/adr/add/ldr setup instructions of a veneer: track
                // them with the same rules as the main walk, then loop.
                if (!track_arm64(in, pc, st)) return std::nullopt;
                pc = next;
                continue;
            }
            if (!in.detail) return std::nullopt;
            const cs_x86& x = in.detail->x86;
            if (eq(m, "jmp") && x.op_count >= 1) {
                const cs_x86_op& op = x.operands[0];
                if (op.type == X86_OP_IMM) return Value::of_addr(uint64_t(op.imm));
                if (op.type == X86_OP_REG) {
                    Value v = st.get(x86_canon(op.reg));
                    if (v.known) return v;
                }
                if (op.type == X86_OP_MEM) {
                    if (auto slot = x86_mem_slot(in, next, st)) {
                        Value v = b.resolve_slot(*slot);
                        if (v.known) return v;
                    }
                }
                return std::nullopt;
            }
            // Veneer setup (mov/lea/add a proven address, then jmp reg):
            // track it like the main walk; anything else is a body.
            if (eq(m, "mov") || eq(m, "movabs") || eq(m, "lea") ||
                eq(m, "add") || eq(m, "sub") || eq(m, "xor")) {
                track_x86(in, next, st);
                pc = next;
                continue;
            }
            return std::nullopt;  // a body, not a thunk
        }
        return std::nullopt;
    }

    // Classify a proven target address into a node.  Returns the node
    // index, or nullopt when the address is not executable code at all.
    std::optional<size_t> classify_addr(uint64_t addr, bool& unknown_target,
                                        int depth = 0) {
        unknown_target = false;
        auto pit = b.plt_map.find(addr);
        if (pit != b.plt_map.end()) return b.external_node(pit->second, addr);
        auto fit = b.func_index.find(addr);
        if (fit != b.func_index.end()) return b.internal_node(b.funcs[fit->second]);
        if (depth < 2) {
            if (auto v = thunk_target(addr)) {
                if (!v->external.empty()) return b.external_node(v->external, 0);
                if (v->addr != addr) return classify_addr(v->addr, unknown_target, depth + 1);
            }
        }
        if (b.executable(addr)) {
            unknown_target = true;
            return b.unknown_node(addr);
        }
        return std::nullopt;
    }

    std::optional<size_t> classify_value(const Value& v, bool& unknown_target) {
        unknown_target = false;
        if (!v.external.empty()) return b.external_node(v.external, 0);
        return classify_addr(v.addr, unknown_target);
    }

    bool callee_is_noreturn(size_t node) const {
        return is_noreturn_name(b.graph.nodes[node].name);
    }

    // Address of an x86 memory operand when every component is proven.
    std::optional<uint64_t> x86_mem_slot(const cs_insn& in, uint64_t next,
                                         const State& st) const {
        const cs_x86_op& op = in.detail->x86.operands[0];
        return x86_mem_addr(op, next, st);
    }
    std::optional<uint64_t> x86_mem_addr(const cs_x86_op& op, uint64_t next,
                                         const State& st) const {
        if (op.type != X86_OP_MEM) return std::nullopt;
        const auto& mem = op.mem;
        int64_t addr = mem.disp;
        if (mem.base == X86_REG_RIP || mem.base == X86_REG_EIP) {
            addr += int64_t(next);
        } else if (mem.base != X86_REG_INVALID) {
            Value v = st.get(x86_canon(mem.base));
            if (!v.known || !v.external.empty()) return std::nullopt;
            addr += int64_t(v.addr);
        }
        if (mem.index != X86_REG_INVALID) {
            Value v = st.get(x86_canon(mem.index));
            if (!v.known || !v.external.empty()) return std::nullopt;
            addr += int64_t(v.addr) * mem.scale;
        }
        return uint64_t(addr);
    }

    // --- abstract-state tracking -------------------------------------------
    // Returns true when the instruction was a tracking-relevant form the
    // caller may continue past (used by thunk_target); the main walk
    // ignores the result.  `handled` collects canonical regs whose value
    // this function set, so the generic regs_write clear skips them.
    bool track_x86(const cs_insn& in, uint64_t next, State& st) {
        const char* m = base_mnemonic(in.mnemonic);
        if (!in.detail) return false;
        const cs_x86& x = in.detail->x86;
        std::set<int> handled;
        auto dest_reg = [&]() -> int {
            if (x.op_count >= 1 && x.operands[0].type == X86_OP_REG)
                return x86_canon(x.operands[0].reg);
            return -1;
        };

        if ((eq(m, "lea") || eq(m, "mov") || eq(m, "movabs")) && x.op_count >= 2 &&
            x.operands[0].type == X86_OP_REG) {
            const int dst = dest_reg();
            const cs_x86_op& src = x.operands[1];
            handled.insert(dst);
            if (eq(m, "lea")) {
                if (auto a = x86_mem_addr(src, next, st)) {
                    st.set(dst, Value::of_addr(*a));
                    if (!b.executable(*a) && st.jt_base != *a) {
                        // Candidate switch table; re-lea of the same table
                        // (the O0 pattern loads, then lea's it again for
                        // the add) must not forget the entry width.
                        st.jt_base = *a;
                        st.jt_entry = 0;
                    }
                } else {
                    st.set(dst, Value{});
                }
            } else if (src.type == X86_OP_IMM) {
                st.set(dst, Value::of_addr(uint64_t(src.imm)));
            } else if (src.type == X86_OP_REG) {
                st.set(dst, st.get(x86_canon(src.reg)));
            } else if (src.type == X86_OP_MEM) {
                note_x86_table_load(src, st);
                if (auto slot = x86_mem_addr(src, next, st))
                    st.set(dst, b.resolve_slot(*slot));
                else
                    st.set(dst, Value{});
            } else {
                st.set(dst, Value{});
            }
        } else if ((eq(m, "movsxd") || eq(m, "movzx") || eq(m, "movsx")) &&
                   x.op_count >= 2) {
            if (x.operands[1].type == X86_OP_MEM) note_x86_table_load(x.operands[1], st);
            const int dst = dest_reg();
            if (dst >= 0) {
                handled.insert(dst);
                st.set(dst, Value{});
            }
        } else if (eq(m, "xor") && x.op_count >= 2 &&
                   x.operands[0].type == X86_OP_REG &&
                   x.operands[1].type == X86_OP_REG &&
                   x86_canon(x.operands[0].reg) == x86_canon(x.operands[1].reg)) {
            handled.insert(dest_reg());
            st.set(dest_reg(), Value::of_addr(0));
        } else if ((eq(m, "add") || eq(m, "sub")) && x.op_count >= 2 &&
                   x.operands[0].type == X86_OP_REG) {
            const int dst = dest_reg();
            handled.insert(dst);
            Value cur = st.get(dst);
            if (cur.known && cur.external.empty() &&
                x.operands[1].type == X86_OP_IMM) {
                const int64_t d = eq(m, "add") ? x.operands[1].imm
                                                : -x.operands[1].imm;
                st.set(dst, Value::of_addr(cur.addr + uint64_t(d)));
            } else if (cur.known && cur.external.empty() && eq(m, "add") &&
                       x.operands[1].type == X86_OP_REG) {
                Value o = st.get(x86_canon(x.operands[1].reg));
                if (o.known && o.external.empty())
                    st.set(dst, Value::of_addr(cur.addr + o.addr));
                else
                    st.set(dst, Value{});
            } else {
                st.set(dst, Value{});
            }
        }
        for (int i = 0; i < in.detail->regs_write_count; ++i) {
            const int r = x86_canon(in.detail->regs_write[i]);
            if (!handled.count(r)) st.set(r, Value{});
        }
        return true;
    }

    void note_x86_table_load(const cs_x86_op& src, State& st) const {
        if (src.type != X86_OP_MEM || src.mem.index == X86_REG_INVALID) return;
        // Entry width: the index scale when it encodes it (movslq
        // (table,index,4)), else the load width — O0 pre-scales the
        // index with a lea and loads scale-1: mov (scaled,table,1),%eax.
        const int entry = (src.mem.scale == 4 || src.mem.scale == 8)
                              ? src.mem.scale
                              : (src.size == 4 || src.size == 8 ? src.size : 0);
        if (!entry) return;
        if (src.mem.base == X86_REG_INVALID) {
            // jmp/mov through an absolute table: disp is the table.
            if (src.mem.disp) {
                st.jt_base = uint64_t(src.mem.disp);
                st.jt_entry = uint8_t(entry);
            }
            return;
        }
        // The table address may sit in the base or (O0 pattern) the index
        // register, with the scaled offset in the other.
        for (unsigned reg : {src.mem.base, src.mem.index}) {
            Value base = st.get(x86_canon(reg));
            if (base.known && base.external.empty() && !b.executable(base.addr)) {
                st.jt_base = base.addr + uint64_t(src.mem.disp);
                st.jt_entry = uint8_t(entry);
                return;
            }
        }
    }

    bool track_arm64(const cs_insn& in, uint64_t pc, State& st) {
        const char* m = base_mnemonic(in.mnemonic);
        if (!in.detail) return false;
        const cs_arm64& a = in.detail->arm64;
        std::set<int> handled;
        auto reg_of = [&](int i) { return arm64_canon(dec.h, a.operands[i].reg); };

        if ((eq(m, "adrp") || eq(m, "adr")) && a.op_count >= 2 &&
            a.operands[0].type == ARM64_OP_REG &&
            a.operands[1].type == ARM64_OP_IMM) {
            const int dst = reg_of(0);
            handled.insert(dst);
            const uint64_t v = uint64_t(a.operands[1].imm);
            st.set(dst, Value::of_addr(v));
            if (eq(m, "adr") && b.executable(v)) st.jt_target_base = v;
        } else if ((eq(m, "add") || eq(m, "sub")) && a.op_count >= 3 &&
                   a.operands[0].type == ARM64_OP_REG &&
                   a.operands[1].type == ARM64_OP_REG) {
            const int dst = reg_of(0);
            handled.insert(dst);
            Value cur = st.get(reg_of(1));
            if (cur.known && cur.external.empty() &&
                a.operands[2].type == ARM64_OP_IMM) {
                const int64_t d = eq(m, "add") ? a.operands[2].imm
                                                : -a.operands[2].imm;
                st.set(dst, Value::of_addr(cur.addr + uint64_t(d)));
            } else if (cur.known && cur.external.empty() && eq(m, "add") &&
                       a.operands[2].type == ARM64_OP_REG &&
                       a.operands[2].shift.type == ARM64_SFT_INVALID) {
                Value o = st.get(reg_of(2));
                if (o.known && o.external.empty())
                    st.set(dst, Value::of_addr(cur.addr + o.addr));
                else
                    st.set(dst, Value{});
            } else {
                st.set(dst, Value{});
            }
        } else if (eq(m, "mov") && a.op_count >= 2 &&
                   a.operands[0].type == ARM64_OP_REG) {
            const int dst = reg_of(0);
            handled.insert(dst);
            if (a.operands[1].type == ARM64_OP_REG)
                st.set(dst, st.get(reg_of(1)));
            else if (a.operands[1].type == ARM64_OP_IMM)
                st.set(dst, Value::of_addr(uint64_t(a.operands[1].imm)));
            else
                st.set(dst, Value{});
        } else if ((eq(m, "movz") || eq(m, "movk")) && a.op_count >= 2 &&
                   a.operands[0].type == ARM64_OP_REG &&
                   a.operands[1].type == ARM64_OP_IMM) {
            const int dst = reg_of(0);
            handled.insert(dst);
            const int shift = a.operands[1].shift.type == ARM64_SFT_LSL
                                  ? int(a.operands[1].shift.value)
                                  : 0;
            const uint64_t imm = uint64_t(a.operands[1].imm) & 0xFFFF;
            if (eq(m, "movz")) {
                st.set(dst, Value::of_addr(imm << shift));
            } else {
                Value cur = st.get(dst);
                if (cur.known && cur.external.empty())
                    st.set(dst, Value::of_addr(
                                    (cur.addr & ~(uint64_t(0xFFFF) << shift)) |
                                    (imm << shift)));
                else
                    st.set(dst, Value{});
            }
        } else if (eq(m, "ldr") && a.op_count >= 2 &&
                   a.operands[0].type == ARM64_OP_REG) {
            const int dst = reg_of(0);
            handled.insert(dst);
            st.set(dst, Value{});
            const cs_arm64_op& src = a.operands[1];
            if (src.type == ARM64_OP_IMM) {  // literal load
                st.set(dst, b.resolve_slot(uint64_t(src.imm)));
            } else if (src.type == ARM64_OP_MEM) {
                const char* base_name = cs_reg_name(dec.h, src.mem.base);
                if (base_name && eq(base_name, "pc")) {
                    st.set(dst, b.resolve_slot(pc + uint64_t(src.mem.disp)));
                } else if (src.mem.index == ARM64_REG_INVALID) {
                    Value base = st.get(arm64_canon(dec.h, src.mem.base));
                    if (base.known && base.external.empty())
                        st.set(dst, b.resolve_slot(base.addr + uint64_t(src.mem.disp)));
                } else {
                    note_arm64_table_load(in, src, st);
                }
            }
        } else if ((eq(m, "ldrb") || eq(m, "ldrh") || eq(m, "ldrsw")) &&
                   a.op_count >= 2 && a.operands[1].type == ARM64_OP_MEM) {
            note_arm64_table_load(in, a.operands[1], st);
        }
        for (int i = 0; i < in.detail->regs_write_count; ++i) {
            const int r = arm64_canon(dec.h, in.detail->regs_write[i]);
            if (!handled.count(r)) st.set(r, Value{});
        }
        return true;
    }

    void note_arm64_table_load(const cs_insn& in, const cs_arm64_op& src,
                               State& st) const {
        if (src.mem.index == ARM64_REG_INVALID) return;
        Value base = st.get(arm64_canon(dec.h, src.mem.base));
        if (!base.known || !base.external.empty() || b.executable(base.addr))
            return;
        st.jt_base = base.addr + uint64_t(src.mem.disp);
        st.jt_entry = eq(in.mnemonic, "ldrb") ? 1 : eq(in.mnemonic, "ldrh") ? 2 : 4;
    }

    void clobber_after_call(State& st) const {
        st.jt_base = 0;
        st.jt_entry = 0;
        st.jt_target_base = 0;
        if (b.bin.arch == Arch::AArch64) {
            for (int r = 0; r <= 18; ++r) st.set(r, Value{});
            st.set(30, Value{});
        } else {
            for (int r : {X86_REG_RAX, X86_REG_RCX, X86_REG_RDX, X86_REG_RSI,
                          X86_REG_RDI, X86_REG_R8, X86_REG_R9, X86_REG_R10,
                          X86_REG_R11})
                st.set(r, Value{});
        }
    }

    // Switch jump-table targets from a proven table, or empty when the
    // table does not validate (fewer than two in-function targets).
    std::vector<uint64_t> jump_table_targets(const Func& f, const State& st) {
        std::vector<uint64_t> out;
        if (!st.jt_base || !st.jt_entry) return out;
        const uint64_t entry_base =
            st.jt_target_base ? st.jt_target_base : st.jt_base;
        for (uint64_t i = 0; i < 1024; ++i) {
            const uint64_t at = st.jt_base + i * st.jt_entry;
            uint64_t t = 0;
            if (st.jt_entry == 1 || st.jt_entry == 2) {
                const uint8_t* p = b.bin.vaddr_to_ptr(at, st.jt_entry);
                if (!p) break;
                uint32_t v = p[0];
                if (st.jt_entry == 2) v |= uint32_t(p[1]) << 8;
                if (!st.jt_target_base) break;  // scaled offsets need the base
                t = entry_base + uint64_t(v) * 4;
            } else if (st.jt_entry == 4) {
                const uint8_t* p = b.bin.vaddr_to_ptr(at, 4);
                if (!p) break;
                int32_t v = 0;
                std::memcpy(&v, p, 4);
                t = entry_base + uint64_t(int64_t(v));
            } else {  // 8: absolute pointers
                t = b.bin.read_u64(at);
                if (!t) break;
            }
            const bool plausible =
                b.executable(t) && !b.plt_map.count(t) &&
                (!b.func_index.count(t) || t == f.addr) &&
                (b.bin.arch != Arch::AArch64 || (t & 3) == 0);
            if (!plausible) break;
            out.push_back(t);
        }
        if (out.size() < 2) out.clear();
        return out;
    }

    // Resolve an indirect call/jump operand to a node, or explain why not.
    struct IndirectResult {
        std::optional<size_t> node;
        bool unknown_target = false;
        std::string reason;
    };

    IndirectResult resolve_x86_indirect(const cs_x86_op& op, uint64_t next,
                                        const State& st) {
        IndirectResult r;
        if (op.type == X86_OP_REG) {
            Value v = st.get(x86_canon(op.reg));
            if (v.known) {
                r.node = classify_value(v, r.unknown_target);
                if (!r.node)
                    r.reason = "register holds a proven non-executable address";
            } else {
                r.reason =
                    "register target with no constant evidence (function pointer)";
            }
            return r;
        }
        if (op.type == X86_OP_MEM) {
            if (auto slot = x86_mem_addr(op, next, st)) {
                Value v = b.resolve_slot(*slot);
                if (v.known) {
                    r.node = classify_value(v, r.unknown_target);
                    if (!r.node)
                        r.reason = "pointer slot " + hex_addr(*slot) +
                                   " resolves to a non-executable address";
                } else {
                    r.reason = "pointer slot " + hex_addr(*slot) +
                               " has no relocation or stored target";
                }
            } else if (op.mem.base != X86_REG_INVALID &&
                       op.mem.base != X86_REG_RIP && op.mem.base != X86_REG_EIP) {
                r.reason =
                    "memory target through unknown base register "
                    "(possible vtable/object dispatch)";
            } else {
                r.reason = "memory target through unknown index register";
            }
            return r;
        }
        r.reason = "unsupported indirect operand form";
        return r;
    }

    IndirectResult resolve_arm64_indirect(unsigned reg, const State& st) {
        IndirectResult r;
        Value v = st.get(arm64_canon(dec.h, reg));
        if (v.known) {
            r.node = classify_value(v, r.unknown_target);
            if (!r.node)
                r.reason = "register holds a proven non-executable address";
        } else {
            r.reason =
                "register target with no constant evidence (function pointer)";
        }
        return r;
    }

    bool in_plt_section(uint64_t addr) const {
        const Section* s = b.bin.section_containing(addr);
        return s && (s->name == ".plt" || s->name == ".plt.sec" ||
                     s->name == ".plt.got" || s->name == ".iplt");
    }

    // Sequential flow may continue at `pc` when it is executable code that
    // no other recovered function owns (a cold block of this function
    // lives outside its extent and is owned by nobody).
    // Inside another recovered function's extent (not f's own, and not
    // the unowned gap after f where its cold blocks live)?
    bool inside_other_function(const Func& f, uint64_t pc) const {
        auto it = std::upper_bound(
            b.funcs.begin(), b.funcs.end(), pc,
            [](uint64_t v, const Func& fn) { return v < fn.addr; });
        if (it == b.funcs.begin()) return false;
        auto prev = std::prev(it);
        return prev->addr != f.addr && pc >= prev->addr && pc < prev->limit;
    }

    bool fallthrough_ok(const Func& f, uint64_t pc) const {
        if (!b.executable(pc) || in_plt_section(pc)) return false;
        if (pc != f.addr && (b.func_index.count(pc) || b.plt_map.count(pc)))
            return false;
        return !inside_other_function(f, pc);
    }

    void walk(const Func& f) {
        std::vector<std::pair<uint64_t, State>> stack;
        stack.emplace_back(f.addr, State{});
        std::unordered_map<uint64_t, State> visited;
        size_t steps = 0;
        bool truncated = false;

        while (!stack.empty() && !truncated) {
            auto [pc, st] = std::move(stack.back());
            stack.pop_back();
            for (;;) {
                if (pc != f.addr &&
                    (b.func_index.count(pc) || b.plt_map.count(pc) ||
                     in_plt_section(pc) || inside_other_function(f, pc)))
                    break;
                auto vit = visited.find(pc);
                const bool first = vit == visited.end();
                if (first) vit = visited.emplace(pc, State{}).first;
                if (!vit->second.merge_from(st, first)) break;
                st = vit->second;

                if (!dec.at(b.bin, pc)) break;
                const cs_insn& in = *dec.insn;
                const std::string m = base_mnemonic(in.mnemonic);
                const uint64_t next = pc + (in.size ? in.size : 1);
                ++steps;
                ++b.graph.stats.instructions_decoded;
                if (steps > b.opt.max_instructions_per_function) {
                    truncated = true;
                    break;
                }
                if ((steps & 0x3FF) == 0 && b.has_deadline &&
                    Clock::now() >= b.deadline) {
                    b.graph.stats.deadline_hit = true;
                    truncated = true;
                    break;
                }
                if (!in.detail) break;

                bool end_block = false;
                bool fall = true;
                std::vector<std::pair<uint64_t, State>> queue;

                auto record_direct = [&](uint64_t target, CallKind kind) {
                    bool unknown = false;
                    if (auto node = classify_addr(target, unknown)) {
                        record(f, pc, kind, *node, unknown);
                        return *node;
                    }
                    record_unresolved(f, pc, kind,
                                      "direct target " + hex_addr(target) +
                                          " is not executable code");
                    return size_t(-1);
                };
                // Unconditional direct jump: intra-function block, cold
                // block, or tail call.  A jump to a recovered start / PLT
                // stub is a tail call by construction; a jump outside the
                // extent to a prologue-shaped address is a tail call to an
                // unrecovered function; anything else outside the extent
                // is this function's cold block and is followed.
                auto direct_jump = [&](uint64_t target) {
                    if (target == f.addr || b.func_index.count(target) ||
                        b.plt_map.count(target)) {
                        record_direct(target, CallKind::TailCall);
                    } else if (target >= f.addr && target < f.limit) {
                        queue.emplace_back(target, st);
                    } else if (b.executable(target) &&
                               !has_recognisable_prologue(b.bin, target)) {
                        queue.emplace_back(target, st);
                    } else {
                        record_direct(target, CallKind::TailCall);
                    }
                    end_block = true;
                };
                auto cond_jump = [&](uint64_t target) {
                    if (target != f.addr &&
                        (b.func_index.count(target) || b.plt_map.count(target))) {
                        record_direct(target, CallKind::TailCall);
                    } else if (b.executable(target) && !in_plt_section(target)) {
                        queue.emplace_back(target, st);
                    }
                };
                auto indirect_jump = [&](const IndirectResult& r,
                                         const State& jt_state) {
                    if (r.node) {
                        record(f, pc, CallKind::TailCall, *r.node,
                               r.unknown_target);
                    } else {
                        auto targets = jump_table_targets(f, jt_state);
                        if (!targets.empty()) {
                            if (b.jt_sites.insert(pc).second)
                                b.graph.stats.jump_table_targets += targets.size();
                            for (uint64_t t : targets) queue.emplace_back(t, st);
                        } else {
                            b.unresolved_jumps.emplace(
                                std::make_pair(f.addr, pc),
                                "indirect jump unresolved (tail call, "
                                "switch or computed goto): " +
                                    r.reason +
                                    "; no validated jump table");
                        }
                    }
                    end_block = true;
                };

                if (b.bin.arch == Arch::AArch64) {
                    const cs_arm64& a = in.detail->arm64;
                    auto imm_target = [&]() -> std::optional<uint64_t> {
                        for (int i = int(a.op_count) - 1; i >= 0; --i)
                            if (a.operands[i].type == ARM64_OP_IMM)
                                return uint64_t(a.operands[i].imm);
                        return std::nullopt;
                    };
                    if (eq(m.c_str(), "bl")) {
                        if (auto t = imm_target()) {
                            const size_t node = record_direct(*t, CallKind::Direct);
                            if (node != size_t(-1) && callee_is_noreturn(node))
                                end_block = true;
                        }
                        clobber_after_call(st);
                    } else if (eq(m.c_str(), "blr") || eq(m.c_str(), "blraa") ||
                               eq(m.c_str(), "blrab")) {
                        if (a.op_count >= 1 && a.operands[0].type == ARM64_OP_REG) {
                            auto r = resolve_arm64_indirect(a.operands[0].reg, st);
                            if (r.node) {
                                record(f, pc, CallKind::Indirect, *r.node,
                                       r.unknown_target);
                                if (callee_is_noreturn(*r.node)) end_block = true;
                            } else {
                                record_unresolved(f, pc, CallKind::Indirect, r.reason);
                            }
                        }
                        clobber_after_call(st);
                    } else if (eq(m.c_str(), "b")) {
                        if (auto t = imm_target()) direct_jump(*t);
                        end_block = true;
                    } else if (eq(m.c_str(), "br") || eq(m.c_str(), "braa") ||
                               eq(m.c_str(), "brab")) {
                        if (a.op_count >= 1 && a.operands[0].type == ARM64_OP_REG)
                            indirect_jump(resolve_arm64_indirect(a.operands[0].reg, st), st);
                        end_block = true;
                    } else if (m.rfind("b.", 0) == 0 || eq(m.c_str(), "cbz") ||
                               eq(m.c_str(), "cbnz") || eq(m.c_str(), "tbz") ||
                               eq(m.c_str(), "tbnz")) {
                        if (auto t = imm_target()) cond_jump(*t);
                    } else if (eq(m.c_str(), "ret") || eq(m.c_str(), "brk") ||
                               eq(m.c_str(), "hlt") || eq(m.c_str(), "udf") ||
                               eq(m.c_str(), "eret")) {
                        end_block = true;
                    } else {
                        track_arm64(in, pc, st);
                    }
                } else {  // x86-64 / x86-32
                    const cs_x86& x = in.detail->x86;
                    if (eq(m.c_str(), "call") || eq(m.c_str(), "callf") ||
                        eq(m.c_str(), "lcall")) {
                        if (x.op_count >= 1 && x.operands[0].type == X86_OP_IMM) {
                            const size_t node = record_direct(
                                uint64_t(x.operands[0].imm), CallKind::Direct);
                            if (node != size_t(-1) && callee_is_noreturn(node))
                                end_block = true;
                        } else if (x.op_count >= 1) {
                            auto r = resolve_x86_indirect(x.operands[0], next, st);
                            if (r.node) {
                                record(f, pc, CallKind::Indirect, *r.node,
                                       r.unknown_target);
                                if (callee_is_noreturn(*r.node)) end_block = true;
                            } else {
                                record_unresolved(f, pc, CallKind::Indirect, r.reason);
                            }
                        }
                        clobber_after_call(st);
                    } else if (eq(m.c_str(), "jmp")) {
                        if (x.op_count >= 1 && x.operands[0].type == X86_OP_IMM) {
                            direct_jump(uint64_t(x.operands[0].imm));
                        } else if (x.op_count >= 1) {
                            State jt_state = st;
                            if (x.operands[0].type == X86_OP_MEM)
                                note_x86_table_load(x.operands[0], jt_state);
                            indirect_jump(resolve_x86_indirect(x.operands[0], next, st),
                                          jt_state);
                        }
                        end_block = true;
                    } else if ((m.size() > 1 && m[0] == 'j') ||
                               m.rfind("loop", 0) == 0 || eq(m.c_str(), "jcxz") ||
                               eq(m.c_str(), "jecxz") || eq(m.c_str(), "jrcxz")) {
                        if (x.op_count >= 1 && x.operands[0].type == X86_OP_IMM)
                            cond_jump(uint64_t(x.operands[0].imm));
                    } else if (eq(m.c_str(), "ret") || eq(m.c_str(), "retf") ||
                               eq(m.c_str(), "iret") || eq(m.c_str(), "iretd") ||
                               eq(m.c_str(), "iretq") || eq(m.c_str(), "hlt") ||
                               eq(m.c_str(), "ud0") || eq(m.c_str(), "ud1") ||
                               eq(m.c_str(), "ud2") || eq(m.c_str(), "int3") ||
                               eq(m.c_str(), "int")) {
                        end_block = true;
                    } else {
                        track_x86(in, next, st);
                    }
                }

                for (auto& q : queue) stack.push_back(std::move(q));
                if (end_block || !fall) break;
                pc = next;
                if (!fallthrough_ok(f, pc)) break;
            }
        }
        if (truncated) ++b.graph.stats.functions_truncated;
    }
};

}  // namespace

CallGraph build_call_graph(const Binary& bin, const CallGraphOptions& opt,
                           DiagnosticSink& diag) {
    const auto t0 = Clock::now();
    Builder b(bin, opt, diag);
    if (bin.arch != Arch::X86_64 && bin.arch != Arch::X86_32 &&
        bin.arch != Arch::AArch64) {
        diag.error("callgraph.unsupported_arch",
                   std::string("call graph is not implemented for ") +
                       arch_name(bin.arch) + " (x86-64, x86-32, AArch64 only)");
        b.graph.stats.elapsed_ms =
            std::chrono::duration<double, std::milli>(Clock::now() - t0).count();
        return std::move(b.graph);
    }

    for (const auto& r : bin.relocations) {
        if (!r.offset) continue;
        auto it = b.reloc_by_offset.find(r.offset);
        if (it == b.reloc_by_offset.end() ||
            (!it->second->has_symbol && r.has_symbol))
            b.reloc_by_offset[r.offset] = &r;
    }
    for (const auto& s : bin.symbols) {
        if (!s.defined || !s.value || s.name.empty()) continue;
        b.defined_by_name.emplace(s.name, s.value);
        b.defined_name_by_addr.emplace(s.value, s.name);
    }
    b.build_plt_map();
    b.collect_functions();
    for (const auto& f : b.funcs) b.internal_node(f);
    b.graph.stats.functions = b.funcs.size();

    if (opt.deadline_s > 0) {
        b.has_deadline = true;
        b.deadline = t0 + std::chrono::duration_cast<Clock::duration>(
                              std::chrono::duration<double>(opt.deadline_s));
    }
    Decoder dec(bin), thunk_dec(bin);
    if (!dec.ok() || !thunk_dec.ok()) {
        diag.error("callgraph.decoder_failed", "Capstone decoder unavailable");
        return std::move(b.graph);
    }
    Walker walker(b, dec, thunk_dec);
    for (const auto& f : b.funcs) {
        if (b.has_deadline && Clock::now() >= b.deadline) {
            b.graph.stats.deadline_hit = true;
            break;
        }
        walker.walk(f);
        if (b.graph.stats.deadline_hit) break;
    }

    // Aggregate per-site outcomes into edges and stats.
    CallGraphStats& st = b.graph.stats;
    st.call_sites = b.sites.size();
    st.indirect_jumps_unresolved = b.unresolved_jumps.size();
    std::map<std::pair<uint64_t, size_t>, CallGraphEdge> edge_map;
    std::unordered_map<uint64_t, std::string> caller_name;
    for (const auto& f : b.funcs) caller_name[f.addr] = f.name;
    for (const auto& [caller_site, o] : b.sites) {
        const uint64_t site = caller_site.second;
        switch (o.kind) {
            case CallKind::Direct: ++st.direct_sites; break;
            case CallKind::TailCall: ++st.tail_sites; break;
            case CallKind::Indirect: ++st.indirect_sites; break;
        }
        if (o.kind == CallKind::Indirect && !o.callees.empty())
            ++st.indirect_resolved_sites;
        if (o.kind == CallKind::Indirect && o.unresolved)
            ++st.indirect_unresolved_sites;
        if (o.kind == CallKind::Direct && o.unresolved)
            ++st.direct_unresolved_sites;
        if (o.unknown_target) ++st.unknown_target_sites;
        if (o.unresolved) {
            UnresolvedCallSite u;
            u.caller = o.caller;
            u.caller_name = caller_name[o.caller];
            u.site = site;
            u.kind = o.kind;
            u.reason = o.reason;
            b.graph.unresolved.push_back(std::move(u));
        }
        for (size_t node_idx : o.callees) {
            const CallGraphNode& node = b.graph.nodes[node_idx];
            CallGraphEdge& e = edge_map[{o.caller, node_idx}];
            if (e.sites == 0) {
                e.caller = o.caller;
                e.caller_name = caller_name[o.caller];
                e.callee = node.address;
                e.callee_name = node.name;
                e.callee_kind = node.kind;
                e.recursive = node.kind == CalleeKind::Internal &&
                              node.address == o.caller;
            }
            ++e.sites;
            if (o.kind == CallKind::Direct) ++e.direct_sites;
            if (o.kind == CallKind::TailCall) ++e.tail_sites;
            if (o.kind == CallKind::Indirect) ++e.indirect_sites;
            e.site_addresses.push_back(site);
        }
    }
    for (auto& [key, e] : edge_map) {
        std::sort(e.site_addresses.begin(), e.site_addresses.end());
        b.graph.edges.push_back(e);
        if (e.callee_kind == CalleeKind::External) ++st.external_edges;
        if (e.recursive) ++st.recursive_edges;
        ++b.graph.nodes[key.second].callers;
        auto cit = b.node_by_addr.find(e.caller);
        if (cit != b.node_by_addr.end()) ++b.graph.nodes[cit->second].callees;
    }
    // Unresolved indirect jumps are named alongside unresolved calls
    // (kind TailCall) but are not counted as call sites: a switch jump
    // is not a call, and the stats keep the two apart.
    for (const auto& [caller_site, reason] : b.unresolved_jumps) {
        UnresolvedCallSite u;
        u.caller = caller_site.first;
        u.caller_name = caller_name[caller_site.first];
        u.site = caller_site.second;
        u.kind = CallKind::TailCall;
        u.reason = reason;
        b.graph.unresolved.push_back(std::move(u));
    }
    std::sort(b.graph.unresolved.begin(), b.graph.unresolved.end(),
              [](const UnresolvedCallSite& a, const UnresolvedCallSite& c) {
                  if (a.site != c.site) return a.site < c.site;
                  return a.caller < c.caller;
              });
    std::sort(b.graph.edges.begin(), b.graph.edges.end(),
              [](const CallGraphEdge& a, const CallGraphEdge& c) {
                  if (a.caller != c.caller) return a.caller < c.caller;
                  if (a.callee_name != c.callee_name)
                      return a.callee_name < c.callee_name;
                  return a.callee < c.callee;
              });
    for (const auto& n : b.graph.nodes)
        if (n.kind == CalleeKind::External) ++st.external_callees;
    std::sort(b.graph.nodes.begin(), b.graph.nodes.end(),
              [](const CallGraphNode& a, const CallGraphNode& c) {
                  if (a.kind != c.kind) return a.kind < c.kind;
                  if (a.address != c.address) return a.address < c.address;
                  return a.name < c.name;
              });
    st.nodes = b.graph.nodes.size();
    st.edges = b.graph.edges.size();
    st.elapsed_ms =
        std::chrono::duration<double, std::milli>(Clock::now() - t0).count();
    return std::move(b.graph);
}

// ---------------------------------------------------------------------------
// Renderers
// ---------------------------------------------------------------------------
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

std::string summary_line(const CallGraphStats& st) {
    char buf[512];
    std::snprintf(buf, sizeof(buf),
                  "functions: %zu  nodes: %zu  edges: %zu  call sites: %zu "
                  "(direct %zu, tail %zu, indirect %zu: resolved %zu, "
                  "unresolved %zu)  external callees: %zu  recursive "
                  "edges: %zu  unresolved indirect jumps: %zu",
                  st.functions, st.nodes, st.edges, st.call_sites,
                  st.direct_sites, st.tail_sites, st.indirect_sites,
                  st.indirect_resolved_sites, st.indirect_unresolved_sites,
                  st.external_callees, st.recursive_edges,
                  st.indirect_jumps_unresolved);
    return buf;
}

}  // namespace

std::string call_graph_text(const CallGraph& graph, const std::string& title,
                            const std::string& arch) {
    std::string out = "call graph: " + title + " (" + arch + ")\n";
    out += summary_line(graph.stats) + "\n";
    if (graph.stats.deadline_hit) out += "note: deadline hit; graph is partial\n";
    if (graph.stats.functions_truncated)
        out += "note: " + std::to_string(graph.stats.functions_truncated) +
               " function(s) truncated by budget/deadline\n";
    out += "\n";
    for (const auto& e : graph.edges) {
        out += e.caller_name + " (" + hex_addr(e.caller) + ") -> " +
               e.callee_name;
        if (e.callee) out += " (" + hex_addr(e.callee) + ")";
        out += " [" + std::string(callee_kind_name(e.callee_kind));
        if (e.direct_sites) out += ", direct x" + std::to_string(e.direct_sites);
        if (e.tail_sites) out += ", tail x" + std::to_string(e.tail_sites);
        if (e.indirect_sites)
            out += ", indirect x" + std::to_string(e.indirect_sites);
        if (e.recursive) out += ", recursive";
        out += "] sites:";
        for (uint64_t s : e.site_addresses) out += " " + hex_addr(s);
        out += "\n";
    }
    if (!graph.unresolved.empty()) {
        out += "\nunresolved call / indirect-jump sites: " +
               std::to_string(graph.unresolved.size()) + "\n";
        for (const auto& u : graph.unresolved)
            out += "  " + u.caller_name + " @ " + hex_addr(u.site) + " [" +
                   call_kind_name(u.kind) + "]: " + u.reason + "\n";
    }
    return out;
}

// DOT quoted-string escaping (json_escape leaves backslashes bare, which
// Graphviz would read as escape sequences in names and paths).
static std::string dot_escape(const std::string& s) {
    std::string out;
    for (char c : s) {
        if (c == '"' || c == '\\') out += '\\';
        if (c == '\n') {
            out += "\\n";
        } else if (static_cast<unsigned char>(c) >= 0x20) {
            out += c;
        }
    }
    return out;
}

std::string call_graph_dot(const CallGraph& graph, const std::string& title) {
    std::string out = "digraph call_graph {\n";
    out += "  label=\"" + dot_escape(title) + "\";\n  rankdir=LR;\n";
    std::map<std::pair<std::string, uint64_t>, std::string> ids;
    for (size_t i = 0; i < graph.nodes.size(); ++i) {
        const auto& n = graph.nodes[i];
        const std::string id = "n" + std::to_string(i);
        ids[{n.name, n.address}] = id;
        out += "  " + id + " [label=\"" + dot_escape(n.name);
        if (n.address) out += "\\n" + hex_addr(n.address);
        out += "\"";
        if (n.kind == CalleeKind::External) out += ", shape=box";
        if (n.kind == CalleeKind::UnknownAddress) out += ", style=dashed";
        out += "];\n";
    }
    for (const auto& e : graph.edges) {
        auto from = ids.find({e.caller_name, e.caller});
        auto to = ids.find({e.callee_name, e.callee});
        if (from == ids.end() || to == ids.end()) continue;
        out += "  " + from->second + " -> " + to->second + " [label=\"" +
               std::to_string(e.sites) + "\"";
        if (e.indirect_sites && !e.direct_sites && !e.tail_sites)
            out += ", style=dotted";
        out += "];\n";
    }
    out += "}\n";
    return out;
}

std::string call_graph_json(const CallGraph& graph, const std::string& title,
                            const std::string& arch) {
    const CallGraphStats& st = graph.stats;
    std::string out = "{\n";
    out += "  \"input\": \"" + json_escape(title) + "\",\n";
    out += "  \"arch\": \"" + json_escape(arch) + "\",\n";
    out += "  \"stats\": {";
    auto num = [&](const char* k, size_t v, bool last = false) {
        out += "\"" + std::string(k) + "\": " + std::to_string(v) +
               (last ? "" : ", ");
    };
    num("functions", st.functions);
    num("nodes", st.nodes);
    num("edges", st.edges);
    num("call_sites", st.call_sites);
    num("direct_sites", st.direct_sites);
    num("tail_sites", st.tail_sites);
    num("indirect_sites", st.indirect_sites);
    num("indirect_resolved_sites", st.indirect_resolved_sites);
    num("indirect_unresolved_sites", st.indirect_unresolved_sites);
    num("direct_unresolved_sites", st.direct_unresolved_sites);
    num("indirect_jumps_unresolved", st.indirect_jumps_unresolved);
    num("jump_table_targets", st.jump_table_targets);
    num("external_callees", st.external_callees);
    num("external_edges", st.external_edges);
    num("recursive_edges", st.recursive_edges);
    num("unknown_target_sites", st.unknown_target_sites);
    num("instructions_decoded", st.instructions_decoded);
    num("functions_truncated", st.functions_truncated);
    num("functions_discovered", st.functions_discovered);
    // A partial graph must say so in every format, not only in text.
    out += "\"discovery_ran\": ";
    out += st.discovery_ran ? "true" : "false";
    out += ", \"deadline_hit\": ";
    out += st.deadline_hit ? "true" : "false";
    out += ", \"discovery_deadline_hit\": ";
    out += st.discovery_deadline_hit ? "true" : "false";
    out += ", \"discovery_capped\": ";
    out += st.discovery_capped ? "true" : "false";
    out += "},\n  \"nodes\": [";
    for (size_t i = 0; i < graph.nodes.size(); ++i) {
        const auto& n = graph.nodes[i];
        if (i) out += ",";
        out += "\n    {\"name\": \"" + json_escape(n.name) +
               "\", \"address\": \"" + hex_addr(n.address) +
               "\", \"kind\": \"" + callee_kind_name(n.kind) +
               "\", \"is_function\": " + (n.is_function ? "true" : "false") +
               ", \"size\": " + std::to_string(n.size) +
               ", \"callers\": " + std::to_string(n.callers) +
               ", \"callees\": " + std::to_string(n.callees) + "}";
    }
    out += "\n  ],\n  \"edges\": [";
    for (size_t i = 0; i < graph.edges.size(); ++i) {
        const auto& e = graph.edges[i];
        if (i) out += ",";
        out += "\n    {\"caller\": \"" + json_escape(e.caller_name) +
               "\", \"caller_address\": \"" + hex_addr(e.caller) +
               "\", \"callee\": \"" + json_escape(e.callee_name) +
               "\", \"callee_address\": \"" + hex_addr(e.callee) +
               "\", \"callee_kind\": \"" + callee_kind_name(e.callee_kind) +
               "\", \"sites\": " + std::to_string(e.sites) +
               ", \"direct_sites\": " + std::to_string(e.direct_sites) +
               ", \"tail_sites\": " + std::to_string(e.tail_sites) +
               ", \"indirect_sites\": " + std::to_string(e.indirect_sites) +
               ", \"recursive\": " + (e.recursive ? "true" : "false") +
               ", \"site_addresses\": [";
        for (size_t j = 0; j < e.site_addresses.size(); ++j) {
            if (j) out += ", ";
            out += "\"" + hex_addr(e.site_addresses[j]) + "\"";
        }
        out += "]}";
    }
    out += "\n  ],\n  \"unresolved\": [";
    for (size_t i = 0; i < graph.unresolved.size(); ++i) {
        const auto& u = graph.unresolved[i];
        if (i) out += ",";
        out += "\n    {\"caller\": \"" + json_escape(u.caller_name) +
               "\", \"site\": \"" + hex_addr(u.site) + "\", \"kind\": \"" +
               call_kind_name(u.kind) + "\", \"reason\": \"" +
               json_escape(u.reason) + "\"}";
    }
    out += "\n  ]\n}\n";
    return out;
}

}  // namespace binoryx
