// BINORYX — function discovery for binaries that carry no function symbols.
// SPDX-License-Identifier: MIT
//
// Design notes (why this is bounded and why it is honest)
// -------------------------------------------------------
// The previous attempt at this feature disassembled every executable section
// with Capstone and treated every direct call operand as a function start. On a
// real -O0 binary that yields thousands of starts, several of them landing in
// the middle of another function's instruction, and lifting all of them ran
// past the 300 s ceiling. Three things fix that:
//
//   * Candidates are collected once, globally, so the accepted set is decided
//     in ascending address order and a traversal can stop at the next candidate
//     instead of swallowing the code that follows it.
//   * Every candidate is validated against the decoder. A start that falls
//     inside a function we already accepted is rejected, whether it lands on an
//     instruction boundary (an interior label, not a function) or in the middle
//     of an instruction (a bogus target from a desynced sweep).
//   * Each function is walked as a CFG: a block ends at its first ret, at an
//     unresolvable indirect jump, or at a known function start. The pass has a
//     candidate cap, an instruction budget, a per-function cap and a wall-clock
//     deadline, and reports which of them stopped it.
//
// Large-binary lessons (measured on stripped sqlite3/openssl/python/kuna/
// rizin/node; see scratch/REPORT-discovery.md in the work tree):
//
//   * Ownership is the set of instructions actually decoded, never the span
//     [start, max-visited-address). A tail jump from _start into a far-away
//     __libc_start_main (no FDE, no recognisable prologue) used to inflate
//     _start's span over the whole .text, and every .eh_frame seed inside
//     that span was then rejected as "mid-instruction" (rizin: 364 of 23698
//     FDE functions recovered). Strong evidence (FDE / symbol / entry /
//     init-array seeds) is therefore never discarded because an earlier walk
//     covered its bytes, a walk is bounded by its FDE range or the next
//     barrier start, and a tail jump out of that region is a sibling call,
//     not code to absorb.
//   * There is no fixed default function cap: a 57 MB binary has 32k FDE
//     functions and a 127 MB one 103k, so a 2000 cap recovered 6% / 2%.
//     The deadline and instruction budget scale with executable size instead
//     and remain the reported guards; an explicit cap is honoured exactly.
//   * When .eh_frame already covers most executable bytes, the linear
//     call-target sweep is skipped and call targets come from recursive
//     descent during validation (the rizin `aaa` shape); the sweep is kept
//     for binaries without unwind coverage, where it is the only source.
//
// Clean-room note: the pass structure follows the published ideas of rizin's
// `aaa`/`aap`/`aae` analysis and Ghidra's function-start / eh_frame
// analyzers (recursive descent, call-target and prelude candidates, FDE
// seeds, PLT thunks not counted as functions). No code was copied from
// either project.

#include "binoryx/decompiler/discovery.hpp"
#include "binoryx/binary/eh_frame.hpp"

#include <capstone/arm64.h>
#include <capstone/capstone.h>
#include <capstone/x86.h>

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <limits>
#include <map>
#include <set>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

//
// SMDA layer (0.5.4 round; SMDA by Plohmann & Enders is BSD-2-Clause —
// licence verified in the cloned tree and the PyPI metadata — and every
// idea below is reimplemented from its published design, no code copied):
// measured against SMDA 6.0.0 itself on the same stripped binaries, SMDA's
// edge is recall without unwind data (its aggressive candidate generation
// plus a linear gap scan finds every FDE start even with .eh_frame removed,
// where this pass previously recovered 0.66–0.93), paid for with precision
// (PLT thunks counted as functions). The layers taken from that design:
//   * gap filling: after referenced candidates resolve, unowned executable
//     gaps are rescanned and a start is accepted only on a clean, bounded,
//     terminating CFG walk (precision is kept by validation, not by
//     trusting the gap);
//   * candidate confidence scoring from evidence + corroboration, used as
//     the gap-acceptance threshold and reported per function;
//   * noreturn-call block termination (a call to exit/abort/... does not
//     fall through into the next function);
//   * jump-table target recovery inside a walk, so switch blocks are owned
//     by their function instead of surfacing as gap candidates;
//   * tail-jump thunk classification, so stub bodies can be aliased away.
// Not taken, with reasons in docs/GITHUB_IDEAS.md: mnemonic TF-IDF /
// BinWeight scoring (needs a training corpus), ApiScout (Windows API
// profiles), Delphi/Go/Rust metadata label providers, .NET/DEX backends.

#include "binoryx/decompiler/discovery.hpp"
#include "binoryx/binary/eh_frame.hpp"

#include <capstone/arm64.h>
#include <capstone/capstone.h>
#include <capstone/x86.h>

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <limits>
#include <map>
#include <set>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace binoryx {
namespace {

using Clock = std::chrono::steady_clock;

// ---------------------------------------------------------------------------
// Executable / data ranges
// ---------------------------------------------------------------------------
// Sections are the primary source, but a binary with no section headers (or
// stripped section names) still has PT_LOAD segments: executable ranges then
// come from PF_X segments and data ranges from the remaining loads, so
// discovery does not depend on section metadata existing. Overlapping
// sections are merged so no byte is swept twice and an address that is
// executable in any section counts as executable.
struct Range {
    uint64_t lo = 0;
    uint64_t hi = 0;   // exclusive
};

std::vector<Range> merge_ranges(std::vector<Range> rs) {
    std::sort(rs.begin(), rs.end(), [](const Range& a, const Range& b) { return a.lo < b.lo; });
    std::vector<Range> out;
    for (const Range& r : rs) {
        if (r.hi <= r.lo) continue;
        if (!out.empty() && r.lo <= out.back().hi)
            out.back().hi = std::max(out.back().hi, r.hi);
        else
            out.push_back(r);
    }
    return out;
}

std::vector<Range> exec_ranges_of(const Binary& bin) {
    std::vector<Range> rs;
    for (const auto& s : bin.sections)
        if (s.alloc && s.executable && s.size) rs.push_back({s.addr, s.addr + s.size});
    if (rs.empty())
        for (const auto& p : bin.segments)
            if (p.type == 1 /*PT_LOAD*/ && (p.flags & 1) /*PF_X*/ && p.filesz)
                rs.push_back({p.vaddr, p.vaddr + p.filesz});
    return merge_ranges(std::move(rs));
}

bool in_ranges(const std::vector<Range>& rs, uint64_t addr) {
    for (const Range& r : rs)
        if (addr >= r.lo && addr < r.hi) return true;
    return false;
}

const Range* range_containing(const std::vector<Range>& rs, uint64_t addr) {
    for (const Range& r : rs)
        if (addr >= r.lo && addr < r.hi) return &r;
    return nullptr;
}

// ---------------------------------------------------------------------------
// Instruction facts
// ---------------------------------------------------------------------------
// Only what discovery needs: does this instruction end a block, continue it, or
// start another one.
struct InsnFacts {
    bool call = false;
    uint64_t call_target = 0;
    bool tail = false;        // unconditional direct jump
    uint64_t jump_target = 0;
    bool cond_jump = false;
    bool ret = false;
    bool indirect = false;    // control flow through a register or memory
    bool stop = false;        // hlt / ud2 / brk: the block cannot continue
    bool padding = false;     // nop / int3: alignment filler, not code
};

bool immediate_operand(const cs_insn& in, Arch arch, uint64_t& out) {
    if (!in.detail) return false;
    if (arch == Arch::AArch64) {
        // The branch target is not always the first operand: `cbz x1, #0x104a8`
        // carries the register first, `b.eq #0x...` the target alone. The last
        // immediate operand is the target in every form we care about.
        for (int i = int(in.detail->arm64.op_count) - 1; i >= 0; --i) {
            const cs_arm64_op& op = in.detail->arm64.operands[i];
            if (op.type != ARM64_OP_IMM) continue;
            out = static_cast<uint64_t>(op.imm);
            return true;
        }
        return false;
    }
    if (in.detail->x86.op_count < 1) return false;
    const cs_x86_op& op = in.detail->x86.operands[0];
    if (op.type != X86_OP_IMM) return false;
    out = static_cast<uint64_t>(op.imm);
    return true;
}

// Mnemonics are compared as C strings: the sweep calls this once per decoded
// instruction, and building a std::string for every one of them is measurable
// on a multi-megabyte .text.
bool eq(const char* a, const char* b) { return std::strcmp(a, b) == 0; }

InsnFacts classify(const cs_insn& in, Arch arch) {
    InsnFacts f;
    const char* m = in.mnemonic;   // fixed-size array, always present

    if (arch == Arch::AArch64) {
        if (eq(m, "bl")) {
            f.call = true;
            if (!immediate_operand(in, arch, f.call_target)) f.indirect = true;
        } else if (eq(m, "b")) {
            f.tail = true;
            if (!immediate_operand(in, arch, f.jump_target)) f.indirect = true;
        } else if (eq(m, "ret")) {
            f.ret = true;
        } else if (eq(m, "br") || eq(m, "blr")) {
            f.indirect = true;
        } else if (eq(m, "nop")) {
            f.padding = true;
        } else if (eq(m, "brk") || eq(m, "hlt") || eq(m, "udf")) {
            f.stop = true;
        } else if (std::strncmp(m, "b.", 2) == 0 || eq(m, "cbz") || eq(m, "cbnz") ||
                   eq(m, "tbz") || eq(m, "tbnz")) {
            f.cond_jump = true;
            if (!immediate_operand(in, arch, f.jump_target)) f.indirect = true;
        }
        return f;
    }

    if (eq(m, "call")) {
        f.call = true;
        if (!immediate_operand(in, arch, f.call_target)) f.indirect = true;
    } else if (eq(m, "ret") || eq(m, "retf") || eq(m, "iret") || eq(m, "iretd") ||
               eq(m, "iretq")) {
        f.ret = true;
    } else if (eq(m, "jmp")) {
        f.tail = true;
        if (!immediate_operand(in, arch, f.jump_target)) f.indirect = true;
    } else if (eq(m, "nop") || eq(m, "fnop")) {
        f.padding = true;
    } else if (eq(m, "hlt") || eq(m, "ud0") || eq(m, "ud1") || eq(m, "ud2")) {
        f.stop = true;
    } else if (eq(m, "int3")) {
        f.stop = true;
        f.padding = true;
    } else if (eq(m, "int")) {
        f.stop = true;
    } else if (m[0] == 'j' && m[1] != '\0') {
        f.cond_jump = true;
        if (!immediate_operand(in, arch, f.jump_target)) f.indirect = true;
    }
    return f;
}

// ---------------------------------------------------------------------------
// Decoding
// ---------------------------------------------------------------------------
class Decoder {
public:
    Decoder(Arch arch, std::vector<Range> exec) : exec_(std::move(exec)) {
        const cs_arch a = (arch == Arch::AArch64) ? CS_ARCH_ARM64 : CS_ARCH_X86;
        const cs_mode m = (arch == Arch::AArch64) ? CS_MODE_ARM : CS_MODE_64;
        if (cs_open(a, m, &h_) != CS_ERR_OK) {
            h_ = 0;
            return;
        }
        cs_option(h_, CS_OPT_DETAIL, CS_OPT_ON);
        cs_option(h_, CS_OPT_SYNTAX, CS_OPT_SYNTAX_INTEL);
        insn_ = cs_malloc(h_);
    }
    ~Decoder() {
        if (insn_) cs_free(insn_, 1);
        if (h_) cs_close(&h_);
    }
    Decoder(const Decoder&) = delete;
    Decoder& operator=(const Decoder&) = delete;

    bool ok() const { return h_ != 0 && insn_ != nullptr; }
    const std::vector<Range>& exec_ranges() const { return exec_; }
    bool executable(uint64_t addr) const { return in_ranges(exec_, addr); }

    // Decode the single instruction at `addr`. False when the address is not
    // executable, not mapped, or the bytes there are not an instruction. The
    // last range/pointer pair is cached: a CFG walk stays inside one range
    // for almost every instruction, and re-walking the section table per
    // instruction is measurable at 100k functions.
    bool at(const Binary& bin, uint64_t addr) {
        if (addr < cache_lo_ || addr >= cache_hi_) {
            const Range* r = range_containing(exec_, addr);
            if (!r) return false;
            cache_lo_ = r->lo;
            cache_hi_ = r->hi;
            cache_base_ = bin.vaddr_to_ptr(r->lo, 1);
            if (!cache_base_) {
                cache_lo_ = cache_hi_ = 0;
                return false;
            }
        }
        const uint64_t left = cache_hi_ - addr;
        size_t size = static_cast<size_t>(std::min<uint64_t>(left, 16));
        if (size == 0) return false;
        const uint8_t* code = cache_base_ + (addr - cache_lo_);
        uint64_t pc = addr;
        if (!cs_disasm_iter(h_, &code, &size, &pc, insn_)) return false;
        return true;
    }

    cs_insn* insn() { return insn_; }

private:
    csh h_ = 0;
    cs_insn* insn_ = nullptr;
    std::vector<Range> exec_;
    uint64_t cache_lo_ = 0;
    uint64_t cache_hi_ = 0;
    const uint8_t* cache_base_ = nullptr;
};

// Read up to `max` bytes at `addr` without crossing the executable range that
// contains it. Returns the byte count actually read.
size_t read_exec_bytes(const Binary& bin, const std::vector<Range>& exec, uint64_t addr,
                       uint8_t* dst, size_t max) {
    const Range* r = range_containing(exec, addr);
    if (!r) return 0;
    size_t n = static_cast<size_t>(std::min<uint64_t>(r->hi - addr, max));
    while (n > 0) {
        const uint8_t* p = bin.vaddr_to_ptr(addr, n);
        if (p) {
            std::memcpy(dst, p, n);
            return n;
        }
        n /= 2;   // a segment boundary inside the range: take what is mapped
    }
    return 0;
}

// ---------------------------------------------------------------------------
// Discovery state
// ---------------------------------------------------------------------------
// Reusable open-addressing address set for CFG walks: allocating a std::set
// (or unordered_set) per function dominates validation at 100k functions.
struct AddrSet {
    std::vector<uint64_t> slots;
    std::vector<size_t> used;
    size_t count = 0;
    static constexpr uint64_t kEmpty = ~uint64_t(0);

    void clear() {
        for (size_t i : used) slots[i] = kEmpty;
        used.clear();
        count = 0;
    }
    // True when newly inserted.
    bool insert(uint64_t v) {
        if (v == kEmpty) v = kEmpty - 1;
        if (slots.empty()) grow(256);
        if ((count + 1) * 2 > slots.size()) grow(slots.size() * 2);
        const size_t mask = slots.size() - 1;
        size_t i = std::hash<uint64_t>{}(v) & mask;
        while (slots[i] != kEmpty) {
            if (slots[i] == v) return false;
            i = (i + 1) & mask;
        }
        slots[i] = v;
        used.push_back(i);
        ++count;
        return true;
    }
    void grow(size_t cap) {
        std::vector<uint64_t> old = std::move(slots);
        slots.assign(cap, kEmpty);
        used.clear();
        const size_t mask = cap - 1;
        for (uint64_t v : old) {
            if (v == kEmpty) continue;
            size_t i = std::hash<uint64_t>{}(v) & mask;
            while (slots[i] != kEmpty) i = (i + 1) & mask;
            slots[i] = v;
            used.push_back(i);
        }
    }
};

struct State {
    State(const Binary& b, const DiscoveryOptions& o)
        : bin(b), opt(o), dec(b.arch, exec_ranges_of(b)) {
        for (const Range& r : dec.exec_ranges()) exec_bytes += r.hi - r.lo;
        // Scaled defaults (see DiscoveryOptions): no function cap, and
        // deadline / instruction budgets that grow with executable size so a
        // plain run recovers every function in a large binary while a
        // pathological input still terminates and reports the bound it hit.
        max_functions = opt.max_functions ? opt.max_functions
                                          : std::numeric_limits<size_t>::max();
        max_instructions = opt.max_instructions
                               ? opt.max_instructions
                               : std::max<size_t>(2'000'000, size_t(exec_bytes));
        deadline_seconds =
            opt.deadline_seconds > 0
                ? opt.deadline_seconds
                : std::min(900.0, std::max(60.0, 30.0 + double(exec_bytes) / 1048576.0 * 2.0));
        cand_ev.reserve(1 << 15);
        for (const auto& sym : bin.symbols)
            if (sym.defined && sym.value && !sym.name.empty())
                sym_name.emplace(sym.value, sym.name);
        for (const auto& r : bin.relocations)
            if (r.has_symbol && !r.symbol.empty() && r.offset)
                got_name.emplace(r.offset, r.symbol);
    }
    const Binary& bin;
    const DiscoveryOptions& opt;
    Decoder dec;
    uint64_t exec_bytes = 0;
    size_t max_functions = 0;
    size_t max_instructions = 0;
    double deadline_seconds = 60.0;
    Clock::time_point deadline;
    std::map<uint64_t, StartEvidence> cands;   // ascending by construction
    std::unordered_map<uint64_t, StartEvidence> cand_ev;   // O(1) mirror of cands
    // Candidates a traversal must stop at: proven starts (seeds) and
    // call/pointer candidates that carry a prologue. A bare pointer hint or
    // prelude hit is not enough to cut a function in half.
    std::unordered_set<uint64_t> barriers;
    std::vector<uint64_t> barriers_sorted;     // for next-barrier queries
    // Exact end addresses from .eh_frame (or a sized symbol): a function
    // seeded here stops at its FDE range, which is what makes the recovered
    // size trustworthy.
    std::map<uint64_t, uint64_t> end_hint;
    uint64_t fde_bytes = 0;                    // executable bytes covered by FDEs
    std::vector<DiscoveredFunction> funcs;
    // Merged intervals of instructions actually decoded for accepted
    // functions. This — not a [start, end) span — is what "inside an
    // accepted function" means: a walk that jumped to a cold block far away
    // owns those instructions, not everything in between.
    std::map<uint64_t, uint64_t> owned;
    std::map<uint64_t, uint64_t> fn_extents;   // accepted start -> end
    std::map<uint64_t, uint64_t> extent_intervals;  // merged accepted extents
    std::unordered_map<uint64_t, char> prologue_cache;
    AddrSet seen;                              // reused CFG-walk scratch
    std::unordered_set<uint64_t> gap_rejected;  // gap starts already refused
    std::unordered_set<uint64_t> jump_refs;    // intra-function jump targets
                                               // seen in committed walks:
                                               // a gap start among them is
                                               // a cold block, not a function
    // Noreturn resolution: defined-symbol names by address, GOT slot ->
    // imported name from relocations, and a per-target verdict cache.
    std::unordered_map<uint64_t, std::string> sym_name;
    std::unordered_map<uint64_t, std::string> got_name;
    std::unordered_map<uint64_t, char> noreturn_cache;
    std::vector<std::pair<uint64_t, uint64_t>> seen_list;  // (start, end)
    std::vector<uint64_t> walk_stack;
    DiscoveryStats st;
    bool stop = false;
    bool sweep_skipped = false;

    bool executable(uint64_t addr) const { return dec.executable(addr); }

    void note_end_hint(uint64_t start, uint64_t end) {
        auto it = end_hint.find(start);
        if (it == end_hint.end() || end > it->second) end_hint[start] = end;
    }

    void note(uint64_t addr, StartEvidence ev) {
        auto it = cand_ev.find(addr);
        if (it != cand_ev.end()) {
            if (static_cast<int>(ev) <= static_cast<int>(it->second)) return;
            it->second = ev;
            cands[addr] = ev;
            return;
        }
        cand_ev.emplace(addr, ev);
        cands.emplace(addr, ev);
    }

    bool out_of_time() {
        if (Clock::now() < deadline) return false;
        st.deadline_hit = true;
        stop = true;
        return true;
    }

    enum class Owned { None, Boundary, Mid };
    Owned owned_at(uint64_t addr) const {
        auto it = owned.upper_bound(addr);
        if (it == owned.begin()) return Owned::None;
        --it;
        if (addr == it->first) return Owned::Boundary;
        if (addr < it->second) return Owned::Mid;
        return Owned::None;
    }

    // Inside the contiguous extent of any accepted function? Merged
    // intervals, not just the previous start: a nested accepted start
    // between the owner and `addr` must not hide the owner's extent
    // (measured: shared-epilogue jump targets in python/node otherwise
    // became false functions).
    bool inside_extent(uint64_t addr) const {
        auto it = extent_intervals.upper_bound(addr);
        if (it != extent_intervals.begin()) {
            auto prev = std::prev(it);
            if (addr > prev->first && addr < prev->second) return true;
        }
        auto jt = fn_extents.upper_bound(addr);
        if (jt == fn_extents.begin()) return false;
        --jt;
        return addr > jt->first && addr < jt->second;
    }

    static void merge_interval(std::map<uint64_t, uint64_t>& m, uint64_t lo, uint64_t hi) {
        if (hi <= lo) return;
        auto it = m.lower_bound(lo);
        if (it != m.begin()) {
            auto prev = std::prev(it);
            if (prev->second >= lo) it = prev;
        }
        uint64_t nlo = lo, nhi = hi;
        while (it != m.end() && it->first <= nhi) {
            nlo = std::min(nlo, it->first);
            nhi = std::max(nhi, it->second);
            it = m.erase(it);
        }
        m.emplace(nlo, nhi);
    }
    void own_interval(uint64_t lo, uint64_t hi) { merge_interval(owned, lo, hi); }

    uint64_t next_barrier(uint64_t addr) const {
        auto it = std::upper_bound(barriers_sorted.begin(), barriers_sorted.end(), addr);
        return it == barriers_sorted.end() ? 0 : *it;
    }

    bool prologue_at(uint64_t addr);   // defined after the prologue scanners
};

// ---------------------------------------------------------------------------
// Prologue recognition
// ---------------------------------------------------------------------------
bool prologue_aarch64_word(uint32_t w) {
    if (w == 0) return false;
    // The patterns and their masks follow the published AArch64 prelude idea
    // (rizin's analysis preludes): the mask ignores the register fields,
    // because any callee-saved pair may be spilled.
    if ((w & 0xFFC07FFFu) == 0xA9807BFDu) return true;   // stp x29,x30,[sp,#-N]!
    if ((w & 0xFFC003FFu) == 0xD10003FFu) return true;   // sub sp,sp,#N
    if (w == 0xD503237Fu) return true;                   // pacibsp (pointer auth)
    if (w == 0xD503245Fu) return true;                   // bti c (branch target id)
    if ((w & 0xFFC00000u) == 0xA9800000u) return true;   // stp xN,xN,[sp,#-N]!
    if ((w & 0xFFC00000u) == 0xA9000000u) return true;   // stp xN,xN,[sp,#N]
    if ((w & 0xFFC00000u) == 0xD1000000u) return true;   // sub sp,sp,#N (any form)
    if (w == 0x910003FDu) return true;                   // mov x29, sp
    if ((w & 0xFFC003FFu) == 0x910003FDu) return true;   // add x29, sp, #N
    if (w == 0xD503233Fu) return true;                   // paciasp
    if (w == 0xD503249Fu || w == 0xD50324DFu) return true;  // bti j / bti jc
    return false;
}

// x86-64 prologue shapes, as a small sequence parser rather than single
// opcodes: an optional endbr64, then either a frame-pointer setup, a run of
// callee-saved pushes closed by a stack reservation, or a bare stack
// reservation / realignment. A lone `push rbx` is deliberately not enough:
// it occurs mid-function everywhere, and rizin's x86 prelude list is likewise
// only the frame-pointer and endbr forms. The push-run and `and rsp` forms
// are the clean-room extension for -O2 frame-pointer-less code, where the
// frame-pointer form never appears.
bool prologue_x86_64_bytes(const uint8_t* b, size_t n) {
    if (n < 2) return false;
    size_t i = 0;
    // endbr64: the landing pad a CET-enabled compiler emits first. On its own
    // it already marks an indirect-branch target, i.e. a function entry.
    if (n >= 4 && b[0] == 0xF3 && b[1] == 0x0F && b[2] == 0x1E && b[3] == 0xFA) {
        if (n == 4) return true;
        i = 4;
        if (i >= n) return true;
    }
    auto sub_rsp = [&](size_t k) {
        return k + 3 < n && b[k] == 0x48 && (b[k + 1] == 0x83 || b[k + 1] == 0x81) &&
               b[k + 2] == 0xEC;
    };
    auto mov_rbp_rsp = [&](size_t k) {
        return k + 2 < n && b[k] == 0x48 && (b[k + 1] == 0x89 || b[k + 1] == 0x8B) &&
               b[k + 2] == (b[k + 1] == 0x89 ? 0xE5 : 0xEC);
    };
    if (sub_rsp(i)) return true;                         // sub rsp, imm
    if (i + 3 < n && b[i] == 0x48 && b[i + 1] == 0x83 && b[i + 2] == 0xE4)
        return true;                                     // and rsp, -16 (realign)
    // Callee-saved push run: push rbp/rbx/rsi/rdi, push r12-r15.
    size_t pushes = 0;
    size_t k = i;
    while (k < n) {
        if (b[k] == 0x53 || b[k] == 0x55 || b[k] == 0x56 || b[k] == 0x57) {
            ++k;
            ++pushes;
        } else if (k + 1 < n && b[k] == 0x41 && b[k + 1] >= 0x54 && b[k + 1] <= 0x57) {
            k += 2;
            ++pushes;
        } else {
            break;
        }
        if (pushes > 6) break;
    }
    if (pushes == 0) return i > 0;   // bare endbr64 was already accepted above
    if (b[i] == 0x55 && mov_rbp_rsp(i + 1)) return true;  // push rbp; mov rbp,rsp
    // A push run must be closed by reserving the frame (or setting rbp) to
    // count; otherwise it is ordinary mid-function register saving.
    return sub_rsp(k) || mov_rbp_rsp(k);
}

bool prologue_at_raw(const Binary& bin, const std::vector<Range>& exec, uint64_t addr) {
    if (bin.arch == Arch::AArch64) {
        if (addr & 3) return false;                    // A64 instructions are word aligned
        if (!in_ranges(exec, addr)) return false;
        return prologue_aarch64_word(bin.read_u32(addr));
    }
    uint8_t b[24];
    const size_t n = read_exec_bytes(bin, exec, addr, b, sizeof(b));
    return prologue_x86_64_bytes(b, n);
}

bool State::prologue_at(uint64_t addr) {
    auto it = prologue_cache.find(addr);
    if (it != prologue_cache.end()) return it->second != 0;
    const bool p = prologue_at_raw(bin, dec.exec_ranges(), addr);
    prologue_cache.emplace(addr, char(p ? 1 : 0));
    return p;
}

// Is there evidence a function boundary sits immediately before `addr`?
// Compilers separate functions with int3/nop padding or 16-byte alignment, and
// even at -Os the previous function ends in ret directly before the next
// start. A prologue pattern with none of these before it is far more likely
// to be bytes inside another function than a start nobody references.
bool boundary_before(const Binary& bin, const std::vector<Range>& exec, uint64_t addr) {
    const Range* r = range_containing(exec, addr);
    if (!r) return false;
    if (addr == r->lo) return true;
    // 16-byte alignment is boundary evidence on x86-64 only: on AArch64 every
    // fourth instruction is 16-aligned, so a callee-saved stp run inside one
    // prologue (sub sp; stp x29,x30; stp x28,x27; stp x26,x25 at a 16-byte
    // address) would otherwise split main() into three functions. Measured:
    // that cost 2 false positives on the stripped AArch64 fixture.
    if (bin.arch != Arch::AArch64 && (addr & 0xF) == 0) return true;
    if (bin.arch == Arch::AArch64) {
        if (addr - 4 < r->lo) return false;
        const uint32_t w = bin.read_u32(addr - 4);
        if (w == 0xD65F03C0u) return true;               // ret
        if (w == 0xD503201Fu) return true;               // nop padding
        if ((w & 0xFC000000u) == 0x14000000u) return true;  // b (tail call / thunk)
        if ((w & 0xFFE0001Fu) == 0xD4200000u) return true;  // brk padding
        return false;
    }
    const uint8_t* p = bin.vaddr_to_ptr(addr - 1, 1);
    if (!p) return false;
    return *p == 0xC3 || *p == 0xCC || *p == 0x90;  // ret / int3 / nop padding
}

// Strong boundary: padding or a terminating instruction immediately before,
// as opposed to mere 16-byte alignment. Alignment alone must not split an
// accepted function: measured on python3.12, conditional jumps to aligned
// interior cold blocks (refcount-dealloc paths) otherwise became ~1800
// false functions. A real cold part or sibling-call target follows padding.
bool strong_boundary_before(const Binary& bin, const std::vector<Range>& exec, uint64_t addr) {
    const Range* r = range_containing(exec, addr);
    if (!r) return false;
    if (addr == r->lo) return true;
    if (bin.arch == Arch::AArch64) return boundary_before(bin, exec, addr);
    const uint8_t* p = bin.vaddr_to_ptr(addr - 1, 1);
    if (!p) return false;
    return *p == 0xC3 || *p == 0xCC || *p == 0x90;
}

// ---------------------------------------------------------------------------
// Candidate collection
// ---------------------------------------------------------------------------
// One DW_EH_PE encoded value from an .eh_frame_hdr table. `field_addr` is the
// address of the field itself (pcrel base); `datarel_base` is the header
// address, which is the base GNU linkers use for the search table.
bool read_hdr_encoded(const Binary& bin, uint64_t field_addr, uint8_t enc,
                      uint64_t datarel_base, uint64_t& out, size_t& consumed) {
    const uint8_t fmt = enc & 0x0F;
    const uint8_t app = enc & 0x70;
    uint64_t v = 0;
    switch (fmt) {
        case 0x00: v = bin.read_u64(field_addr); consumed = 8; break;          // absptr
        case 0x02: { const uint8_t* p = bin.vaddr_to_ptr(field_addr, 2);
                     if (!p) return false;
                     v = uint16_t(p[0]) | (uint16_t(p[1]) << 8); consumed = 2; break; }
        case 0x03: v = bin.read_u32(field_addr); consumed = 4; break;          // udata4
        case 0x04: v = bin.read_u64(field_addr); consumed = 8; break;          // udata8
        case 0x0A: { const uint8_t* p = bin.vaddr_to_ptr(field_addr, 2);
                     if (!p) return false;
                     v = uint64_t(int64_t(int16_t(uint16_t(p[0]) | (uint16_t(p[1]) << 8))));
                     consumed = 2; break; }                                    // sdata2
        case 0x0B: v = uint64_t(int64_t(int32_t(bin.read_u32(field_addr))));
                   consumed = 4; break;                                        // sdata4
        case 0x0C: v = bin.read_u64(field_addr); consumed = 8; break;          // sdata8
        default: return false;   // uleb/sleb/omit do not occur in the hdr table
    }
    switch (app) {
        case 0x00: break;                                                      // abs
        case 0x10: v += field_addr; break;                                     // pcrel
        case 0x30: v += datarel_base; break;                                   // datarel
        default: return false;
    }
    if (enc & 0x80) {   // indirect: the value is a pointer to the real value
        v = bin.read_u64(v);
        if (!v) return false;
    }
    out = v;
    return true;
}

// Seeds from the .eh_frame_hdr binary-search table, located through the
// PT_GNU_EH_FRAME segment (or the section, when named). This is the same
// ground truth as the FDE list, but it survives stripped section names and
// missing section headers, where the .eh_frame section itself cannot be
// found by name. It also catches FDEs a CIE-parse break would have missed.
void collect_eh_frame_hdr_seeds(State& s) {
    const Binary& bin = s.bin;
    uint64_t hdr = 0, hdr_size = 0;
    for (const auto& p : bin.segments)
        if (p.type == 0x6474e550u /*PT_GNU_EH_FRAME*/ && p.filesz >= 12) {
            hdr = p.vaddr;
            hdr_size = p.filesz;
            break;
        }
    if (!hdr)
        if (const Section* sec = bin.section_by_name(".eh_frame_hdr")) {
            hdr = sec->addr;
            hdr_size = sec->size;
        }
    if (!hdr || hdr_size < 12) return;
    const uint8_t* h = bin.vaddr_to_ptr(hdr, 12);
    if (!h || h[0] != 1) return;                    // version
    const uint8_t eh_enc = h[1], count_enc = h[2], table_enc = h[3];
    if (table_enc == 0xFF) return;                  // no search table
    size_t consumed = 0;
    uint64_t v = 0;
    uint64_t pos = hdr + 4;
    if (!read_hdr_encoded(bin, pos, eh_enc, hdr, v, consumed)) return;
    pos += consumed;
    uint64_t count = 0;
    if (!read_hdr_encoded(bin, pos, count_enc, hdr, count, consumed)) return;
    pos += consumed;
    // Sanity: the table must fit inside the header segment.
    const size_t entry = (table_enc & 0x0F) == 0x0B || (table_enc & 0x0F) == 0x03 ? 8 : 16;
    if (count > (hdr_size - (pos - hdr)) / entry + 1 || count > 4'000'000) return;
    for (uint64_t i = 0; i < count; ++i) {
        uint64_t init_loc = 0, fde_ptr = 0;
        size_t c1 = 0, c2 = 0;
        if (!read_hdr_encoded(bin, pos, table_enc, hdr, init_loc, c1)) return;
        pos += c1;
        if (!read_hdr_encoded(bin, pos, table_enc, hdr, fde_ptr, c2)) return;
        pos += c2;
        if (init_loc && s.executable(init_loc)) s.note(init_loc, StartEvidence::Seed);
    }
}

// The ELF entry point, unwind tables, defined function symbols, and the
// constructor/destructor pointer tables. These are known-good: nothing about
// them has to be guessed, and they are never rejected for lying inside an
// earlier walk's span.
void collect_seeds(State& s) {
    const Binary& bin = s.bin;
    if (bin.entry && s.executable(bin.entry)) s.note(bin.entry, StartEvidence::Seed);

    // Unwind tables are ground truth: an FDE states a function's start and its
    // exact length, with no heuristic involved. This is what makes a stripped
    // binary tractable — see include/binoryx/binary/eh_frame.hpp. Hot/cold
    // splits (.part./.cold/.isra clones) carry their own FDEs and are real
    // functions, so every FDE is seeded, not just one per source function.
    for (const auto& r : read_eh_frame(bin)) {
        if (!s.executable(r.start) || r.size == 0) continue;
        s.note(r.start, StartEvidence::Seed);
        if (r.size < (1u << 20)) {
            s.note_end_hint(r.start, r.end());
            s.fde_bytes += r.size;
        }
    }
    collect_eh_frame_hdr_seeds(s);

    // Defined function symbols that survive stripping: .dynsym exports of a
    // stripped shared library, and the full symtab when discovery is forced
    // on a symbol-bearing input. A sized symbol also gives an exact end.
    for (const auto& sym : bin.symbols) {
        if (!sym.defined || sym.kind != SymbolKind::Function || !sym.value) continue;
        if (!s.executable(sym.value)) continue;
        s.note(sym.value, StartEvidence::Seed);
        if (sym.size && sym.size < (1u << 20)) s.note_end_hint(sym.value, sym.value + sym.size);
    }

    for (const char* name : {".preinit_array", ".init_array", ".fini_array"}) {
        const Section* sec = bin.section_by_name(name);
        if (!sec || !sec->alloc || sec->size < 8) continue;
        for (uint64_t off = 0; off + 8 <= sec->size; off += 8) {
            const uint64_t v = bin.read_u64(sec->addr + off);
            if (v && s.executable(v)) s.note(v, StartEvidence::Seed);
        }
    }
}

// Pointer constants that point at code: a vtable, a dispatch table, a
// callback. Hints only, so they still have to look like a function. Every
// allocated non-executable data section is scanned, not just .data*: a const
// function-pointer table lives in .rodata, and rizin's `aar` reference pass
// likewise follows pointers wherever they sit. The prologue corroboration in
// consider() is what keeps string bytes that happen to decode as a code
// address from becoming functions. Metadata sections are excluded by name:
// their words are offsets and hashes, not pointers. With no section headers,
// the non-executable PT_LOAD ranges are scanned instead.
bool pointer_host_section(const Section& sec) {
    if (!sec.alloc || sec.executable || sec.size < 8) return false;
    if (sec.type == 8) return false;                       // SHT_NOBITS: no file bytes
    const std::string& n = sec.name;
    for (const char* skip : {".debug", ".note", ".eh_frame", ".symtab", ".strtab",
                             ".shstrtab", ".comment", ".gnu.hash", ".hash", ".dynsym",
                             ".dynstr", ".gnu.version", ".rela", ".rel."})
        if (n.rfind(skip, 0) == 0) return false;
    return true;
}

void scan_pointer_range(State& s, uint64_t addr, uint64_t size) {
    const Binary& bin = s.bin;
    uint64_t off = addr & 7 ? 8 - (addr & 7) : 0;   // pointer alignment
    const uint8_t* base = bin.vaddr_to_ptr(addr, 1);
    if (!base) return;
    for (; off + 8 <= size; off += 8) {
        uint64_t v = 0;
        std::memcpy(&v, base + off, 8);
        if (!bin.is_little) v = __builtin_bswap64(v);
        if (v && s.executable(v)) s.note(v, StartEvidence::Pointer);
    }
}

void collect_pointer_constants(State& s) {
    const Binary& bin = s.bin;
    bool any_host = false;
    for (const auto& sec : bin.sections) {
        if (!pointer_host_section(sec)) continue;
        any_host = true;
        scan_pointer_range(s, sec.addr, sec.size);
    }
    if (!any_host)
        for (const auto& p : bin.segments)
            if (p.type == 1 && !(p.flags & 1) && p.filesz >= 8)
                scan_pointer_range(s, p.vaddr, p.filesz);
    // A PIE stores such pointers as relocations: the file word is zero (or a
    // partial value) and the address lives in the addend. RELATIVE addends
    // are the address itself; absolute (R_*_64) addends in a vtable /
    // .data.rel.ro are too. Other types carry small addends that the
    // executable-range check filters out.
    for (const auto& r : bin.relocations) {
        if (!r.addend || !s.executable(r.addend)) continue;
        const Section* host = bin.section_containing(r.offset);
        if (host && host->executable) continue;   // code relocation, not a table
        const bool ctor_table =
            host && (host->name == ".init_array" || host->name == ".fini_array" ||
                     host->name == ".preinit_array");
        s.note(r.addend, ctor_table ? StartEvidence::Seed : StartEvidence::Pointer);
    }
}

// Code pointers embedded in instructions: `lea reg,[rip+X]` and `mov reg,imm64`
// on x86-64, `adr` on AArch64. This is how startup code passes main() and the
// constructor/destructor hooks to __libc_start_main, and those functions are
// then never a direct call target. Only data-movement instructions are read:
// a branch operand is a jump target inside the current function, not a pointer
// to another one.
bool is_pointer_forming(const char* m, Arch arch) {
    if (arch == Arch::AArch64) return eq(m, "adr") || eq(m, "mov");
    return eq(m, "lea") || eq(m, "mov") || eq(m, "movabs");
}

void note_code_pointers(State& s, const cs_insn& in) {
    const Binary& bin = s.bin;
    if (!in.detail) return;
    if (!is_pointer_forming(in.mnemonic, bin.arch)) return;
    if (bin.arch == Arch::AArch64) {
        const cs_arm64& a = in.detail->arm64;
        for (uint8_t i = 0; i < a.op_count; ++i)
            if (a.operands[i].type == ARM64_OP_IMM) {
                const uint64_t v = static_cast<uint64_t>(a.operands[i].imm);
                if (s.executable(v)) s.note(v, StartEvidence::Pointer);
            }
        return;
    }
    const cs_x86& x = in.detail->x86;
    for (uint8_t i = 0; i < x.op_count; ++i) {
        const cs_x86_op& op = x.operands[i];
        if (op.type == X86_OP_IMM) {
            const uint64_t v = static_cast<uint64_t>(op.imm);
            if (s.executable(v)) s.note(v, StartEvidence::Pointer);
        } else if (op.type == X86_OP_MEM && op.mem.base == X86_REG_RIP) {
            const uint64_t v = in.address + in.size + static_cast<uint64_t>(op.mem.disp);
            if (s.executable(v)) s.note(v, StartEvidence::Pointer);
        }
    }
}

// PLT stubs are callable but they are thunks, not functions: the pipeline names
// calls into them from the relocation table already, so turning each one into a
// sub_<addr> definition would be noise. Identified by section name when names
// survive, and by shape (an indirect jump through a GOT slot, the veneer
// pattern on AArch64) when they do not.
bool is_thunk_address(const Binary& bin, uint64_t addr) {
    const Section* sec = bin.section_containing(addr);
    if (!sec) return false;
    const std::string& n = sec->name;
    return n == ".plt" || n == ".plt.sec" || n == ".plt.got" || n == ".iplt";
}

bool is_thunk_shape(State& s, uint64_t addr) {
    const Binary& bin = s.bin;
    if (bin.arch == Arch::AArch64) {
        // Veneer: adrp x16,page; ldr x17,[x16,#off]; add x16,x16,#off; br x17
        if (addr & 3) return false;
        const uint32_t w0 = bin.read_u32(addr), w1 = bin.read_u32(addr + 4);
        const uint32_t w3 = bin.read_u32(addr + 12);
        return (w0 & 0x9F00001Fu) == 0x90000010u &&   // adrp x16
               (w1 & 0xFFC003FFu) == 0xF9400211u &&   // ldr x17,[x16,#off]
               w3 == 0xD61F0220u;                     // br x17
    }
    uint8_t b[16];
    const size_t n = read_exec_bytes(bin, s.dec.exec_ranges(), addr, b, sizeof(b));
    size_t i = 0;
    if (n >= 4 && b[0] == 0xF3 && b[1] == 0x0F && b[2] == 0x1E && b[3] == 0xFA) i = 4;  // endbr64
    if (i < n && b[i] == 0xF2) ++i;                                                    // bnd
    // jmp *disp32(%rip) — the GOT slot jump every PLT form starts with.
    if (i + 6 <= n && b[i] == 0xFF && b[i + 1] == 0x25) return true;
    // .plt.sec form: [endbr64] push $index; jmp .plt-resolver. Without
    // section names these were counted as functions (measured: +235 on a
    // no-section-headers sqlite3).
    return i + 10 <= n && b[i] == 0x68 && b[i + 5] == 0xE9;
}

// Every direct call target in executable memory, found by sweeping each
// executable range. The sweep resynchronises one byte at a time after an
// undecodable byte, so an embedded jump table cannot truncate the scan.
// Skipped when FDE coverage is already high (see the header notes): call
// targets then come from recursive descent during validation.
void collect_call_targets(State& s) {
    const Binary& bin = s.bin;
    if (!s.dec.ok()) return;
    size_t since_check = 0;
    for (const Range& r : s.dec.exec_ranges()) {
        uint64_t pc = r.lo;
        while (pc < r.hi) {
            if (s.stop) return;
            if (!s.dec.at(bin, pc)) {
                pc += (bin.arch == Arch::AArch64) ? 4 : 1;   // resync
                continue;
            }
            const cs_insn* in = s.dec.insn();
            const InsnFacts f = classify(*in, bin.arch);
            if (f.call && !f.indirect && s.executable(f.call_target))
                s.note(f.call_target, StartEvidence::Call);
            note_code_pointers(s, *in);
            pc += in->size ? in->size : 1;
            if ((++since_check & 0xFFF) == 0 && s.out_of_time()) return;
        }
    }
}

// Prelude scan (rizin's `aap`, reimplemented): masked prologue patterns over
// executable bytes find functions nothing references directly — an exported
// callback table the pointer scan missed, a function only reached through a
// computed pointer, code after a noreturn call. Unlike rizin, a hit is only
// a candidate when a boundary precedes it, and the usual interior/mid-
// instruction rejection still applies in consider(), so the scan cannot split
// a function that was already accepted. The boundary test runs first on raw
// bytes: it rejects almost every offset for the cost of one byte compare,
// which is what makes a byte-at-a-time scan of a 70 MB .text affordable.
void collect_preludes(State& s) {
    const Binary& bin = s.bin;
    size_t since_check = 0;
    for (const Range& r : s.dec.exec_ranges()) {
        if (const Section* sec = bin.section_containing(r.lo);
            sec && sec->addr == r.lo && sec->addr + sec->size == r.hi &&
            is_thunk_address(bin, r.lo))
            continue;   // a range that is only a PLT section
        const uint8_t* base = bin.vaddr_to_ptr(r.lo, 1);
        if (!base) continue;
        const uint64_t size = r.hi - r.lo;
        if (bin.arch == Arch::AArch64) {
            for (uint64_t off = 0; off + 4 <= size; off += 4) {
                if (s.stop) return;
                const uint64_t pc = r.lo + off;
                if (off > 0) {
                    uint32_t prev = 0;
                    std::memcpy(&prev, base + off - 4, 4);
                    if (!bin.is_little) prev = __builtin_bswap32(prev);
                    const bool boundary = prev == 0xD65F03C0u || prev == 0xD503201Fu ||
                                          (prev & 0xFC000000u) == 0x14000000u ||
                                          (prev & 0xFFE0001Fu) == 0xD4200000u;
                    if (!boundary) continue;
                }
                uint32_t w = 0;
                std::memcpy(&w, base + off, 4);
                if (!bin.is_little) w = __builtin_bswap32(w);
                if (prologue_aarch64_word(w)) s.note(pc, StartEvidence::Prelude);
                if ((++since_check & 0xFFFF) == 0 && s.out_of_time()) return;
            }
            continue;
        }
        for (uint64_t off = 0; off + 2 <= size; ++off) {
            if (s.stop) return;
            const uint64_t pc = r.lo + off;
            // Boundary evidence first (see boundary_before): range start,
            // 16-byte alignment, or a preceding ret/int3/nop byte.
            if (off > 0 && (pc & 0xF) != 0) {
                const uint8_t prev = base[off - 1];
                if (prev != 0xC3 && prev != 0xCC && prev != 0x90) continue;
            }
            // First-byte filter for the prologue shapes.
            const uint8_t b0 = base[off];
            if (b0 != 0xF3 && b0 != 0x48 && b0 != 0x53 && b0 != 0x55 && b0 != 0x56 &&
                b0 != 0x57 && b0 != 0x41)
                continue;
            const size_t avail = static_cast<size_t>(std::min<uint64_t>(size - off, 24));
            if (prologue_x86_64_bytes(base + off, avail)) s.note(pc, StartEvidence::Prelude);
            if ((++since_check & 0xFFFF) == 0 && s.out_of_time()) return;
        }
    }
}

// ---------------------------------------------------------------------------
// Validation and traversal
// ---------------------------------------------------------------------------
// Walk one function as a CFG, bounded to its region: the FDE range when one
// is known, otherwise up to the next barrier start (capped at 4 MiB so a
// sparse candidate set cannot make one walk claim a whole section). Jumps
// out of the region are not absorbed: a tail jump is a sibling call and a
// conditional jump to a prologue/boundary address is a cold part — both are
// handed back as candidates for validation instead of extending this
// function's extent over everything in between. Returns false when the start
// decoded to nothing but padding, in which case it is not a function.
// Noreturn calls (SMDA's NoreturnAnalyzer idea, reimplemented)
// ---------------------------------------------------------------------------
// A call to a function that never returns ends its block: the bytes after
// it are padding or the next function, and falling through into them both
// inflates this function's extent and can swallow a real start. Only
// well-known C/C++ runtime names are listed — guessing noreturn from shape
// would truncate real code. Names come from defined symbols (static abort)
// or from the GOT slot a PLT thunk jumps through (imported exit).
bool is_noreturn_name(const std::string& raw) {
    std::string n = raw.substr(0, raw.find('@'));   // strip @@GLIBC_x.y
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

bool is_noreturn_target(State& s, uint64_t addr) {
    auto cached = s.noreturn_cache.find(addr);
    if (cached != s.noreturn_cache.end()) return cached->second != 0;
    bool verdict = false;
    auto sym = s.sym_name.find(addr);
    if (sym != s.sym_name.end()) verdict = is_noreturn_name(sym->second);
    if (!verdict && s.bin.arch != Arch::AArch64) {
        // PLT thunk: [endbr64] [bnd] jmp *disp32(%rip) -> GOT slot.
        uint8_t b[16];
        const size_t n = read_exec_bytes(s.bin, s.dec.exec_ranges(), addr, b, sizeof(b));
        size_t i = 0;
        if (n >= 4 && b[0] == 0xF3 && b[1] == 0x0F && b[2] == 0x1E && b[3] == 0xFA) i = 4;
        if (i < n && b[i] == 0xF2) ++i;
        if (i + 6 <= n && b[i] == 0xFF && b[i + 1] == 0x25) {
            int32_t disp = 0;
            std::memcpy(&disp, b + i + 2, 4);
            const uint64_t got = addr + i + 6 + uint64_t(int64_t(disp));
            auto g = s.got_name.find(got);
            if (g != s.got_name.end()) verdict = is_noreturn_name(g->second);
        }
    }
    if (!verdict && s.bin.arch == Arch::AArch64 && !(addr & 3)) {
        // Veneer: adrp x16,page; ldr x17,[x16,#off]; add x16,x16,#off; br x17
        const uint32_t w0 = s.bin.read_u32(addr), w1 = s.bin.read_u32(addr + 4);
        if ((w0 & 0x9F00001Fu) == 0x90000010u && (w1 & 0xFFC003FFu) == 0xF9400211u) {
            const int64_t immlo = (w0 >> 29) & 3, immhi = (w0 >> 5) & 0x7FFFF;
            int64_t page = (immhi << 2) | immlo;
            if (page & (1LL << 20)) page -= (1LL << 21);
            const uint64_t got = (addr & ~uint64_t(0xFFF)) + uint64_t(page << 12) +
                                 uint64_t(((w1 >> 10) & 0xFFF) << 3);
            auto g = s.got_name.find(got);
            if (g != s.got_name.end()) verdict = is_noreturn_name(g->second);
        }
    }
    s.noreturn_cache.emplace(addr, char(verdict ? 1 : 0));
    return verdict;
}

// Candidate confidence (SMDA's scoring idea, weights for this evidence
// model): the evidence class sets the base, corroboration adds. A ranking
// score for acceptance thresholds and reporting, not a probability.
float confidence_score(StartEvidence ev, bool prologue, bool boundary,
                       bool clean_termination) {
    float base = 0.0f;
    switch (ev) {
        case StartEvidence::Seed: base = 1.0f; break;
        case StartEvidence::Call: base = 0.90f; break;
        case StartEvidence::Prelude: base = 0.72f; break;
        case StartEvidence::Pointer: base = 0.68f; break;
        case StartEvidence::Gap: base = 0.45f; break;
        default: base = 0.0f; break;
    }
    if (ev == StartEvidence::Seed) return 1.0f;
    float score = base + (prologue ? 0.06f : 0.0f) + (boundary ? 0.04f : 0.0f) +
                  (clean_termination ? 0.04f : 0.0f);
    return score > 0.99f ? 0.99f : score;
}

// Facts a validation walk can report back, for the gap pass: a gap candidate
// is accepted only when its walk decodes cleanly and terminates like a
// function instead of running into the next one or into data.
struct TraverseFacts {
    size_t real_insns = 0;
    size_t terminators = 0;      // blocks ended by ret / tail jump / stop
    size_t undecodable = 0;      // walked paths that hit non-instruction bytes
    size_t int3_insns = 0;       // padding traps inside the walk
    uint64_t insn_bytes = 0;     // sum of decoded instruction lengths
    bool fallthrough_out = false;  // sequential flow left the region unterminated
    bool truncated = false;
};

bool traverse(State& s, uint64_t start, StartEvidence ev, bool prologue,
              std::vector<uint64_t>& discovered, TraverseFacts* facts = nullptr,
              uint64_t region_cap = 0, bool commit = true,
              DiscoveredFunction* out_fn = nullptr, bool gap_walk = false) {
    const Binary& bin = s.bin;
    DiscoveredFunction fn;
    fn.address = start;
    fn.end = start;
    fn.evidence = ev;
    fn.prologue = prologue;

    uint64_t region_hi = 0;
    auto hint = s.end_hint.find(start);
    const bool have_hint = hint != s.end_hint.end() && hint->second > start;
    if (have_hint) {
        region_hi = hint->second;
    } else {
        region_hi = s.next_barrier(start);
        const Range* r = range_containing(s.dec.exec_ranges(), start);
        const uint64_t range_hi = r ? r->hi : start;
        if (!region_hi || region_hi > range_hi) region_hi = range_hi;
        region_hi = std::min(region_hi, start + (4u << 20));
    }
    if (region_cap && region_cap < region_hi) region_hi = region_cap;
    // A gap walk is bounded by the gap itself, not by unaccepted candidate
    // barriers inside it: a prelude hit four bytes into the function (the
    // stp behind .init's entry nop) must not truncate the walk that is
    // supposed to validate the real start.
    if (gap_walk && region_cap) region_hi = region_cap;

    s.seen.clear();
    s.seen_list.clear();
    s.walk_stack.clear();
    s.walk_stack.push_back(start);
    bool real_code = false;
    bool truncated = false;
    uint64_t walked_end = start;
    TraverseFacts tf;
    // Jump-table tracking within one sequential block (x86-64 switch idiom:
    // lea table,[rip+X]; movsxd off,[table+idx*4]; add target,table; jmp *target,
    // usually guarded by cmp idx,imm / ja). SMDA's JumpTableAnalyzer idea,
    // reduced to the idiom compilers actually emit here.
    uint64_t jt_base = 0;
    bool jt_movsxd = false;
    uint64_t jt_bound = 0;
    uint64_t first_tail_target = 0;   // for thunk classification
    size_t tail_jumps = 0;

    while (!s.walk_stack.empty()) {
        if (s.stop) break;
        uint64_t pc = s.walk_stack.back();
        s.walk_stack.pop_back();
        jt_base = 0;
        jt_movsxd = false;
        jt_bound = 0;
        bool sequential = false;   // pc reached by fallthrough, not by a jump
        for (;;) {
            if (s.stop) break;
            if (pc < start || pc >= region_hi) {
                if (sequential) tf.fallthrough_out = true;
                break;
            }
            if (!s.executable(pc)) {
                if (sequential) tf.fallthrough_out = true;
                break;
            }
            // The next function starts here: this block belongs to it, not us.
            // A gap walk only stops at barriers that are accepted functions;
            // an unaccepted candidate inside the gap is part of this walk
            // until proven otherwise.
            if (pc != start && s.barriers.count(pc) &&
                (!gap_walk || s.fn_extents.count(pc))) {
                if (sequential) tf.fallthrough_out = true;
                break;
            }
            if (!s.seen.insert(pc)) break;
            s.seen_list.emplace_back(pc, pc);  // end patched after decode
            if (s.st.instructions_decoded >= s.max_instructions) {
                s.stop = true;
                s.st.instruction_budget_hit = true;
                truncated = true;
                break;
            }
            if (s.seen_list.size() >= s.opt.max_instructions_per_function) {
                truncated = true;
                break;
            }
            if ((s.st.instructions_decoded & 0x3FF) == 0 && s.out_of_time()) {
                truncated = true;
                break;
            }
            if (!s.dec.at(bin, pc)) {
                ++tf.undecodable;
                break;
            }

            const cs_insn* in = s.dec.insn();
            ++s.st.instructions_decoded;
            const uint64_t next = pc + (in->size ? in->size : 1);
            s.seen_list.back().second = next;
            if (next > walked_end && next <= region_hi) walked_end = next;
            const InsnFacts f = classify(*in, bin.arch);
            if (!f.padding) real_code = true;
            tf.insn_bytes += next - pc;
            if (!f.padding) ++tf.real_insns;
            if (f.stop && f.padding) ++tf.int3_insns;   // int3 trap padding

            // Jump-table idiom tracking (x86-64 only; see jt_* above).
            if (bin.arch != Arch::AArch64 && in->detail) {
                const cs_x86& x = in->detail->x86;
                if (eq(in->mnemonic, "lea") && x.op_count >= 2 &&
                    x.operands[1].type == X86_OP_MEM &&
                    x.operands[1].mem.base == X86_REG_RIP) {
                    jt_base = next + uint64_t(x.operands[1].mem.disp);
                    jt_movsxd = false;
                } else if (eq(in->mnemonic, "movsxd") ||
                           (eq(in->mnemonic, "mov") && x.op_count >= 2 &&
                            x.operands[1].type == X86_OP_MEM &&
                            x.operands[1].mem.scale == 4)) {
                    jt_movsxd = true;   // table entry load (sign-extended or not)
                } else if (eq(in->mnemonic, "cmp") && x.op_count >= 2 &&
                           x.operands[1].type == X86_OP_IMM &&
                           x.operands[1].imm >= 0 && x.operands[1].imm < 4096) {
                    jt_bound = uint64_t(x.operands[1].imm) + 1;
                }
            }

            // Recursive descent (rizin's analysis depth): a call target met
            // on a real CFG path is proven code even when the linear sweep
            // was skipped or desynced before reaching this call site.
            if (f.call && !f.indirect && f.call_target && s.executable(f.call_target)) {
                auto it = s.cand_ev.find(f.call_target);
                if (it == s.cand_ev.end() || it->second < StartEvidence::Call)
                    discovered.push_back(f.call_target);
                if (is_noreturn_target(s, f.call_target)) {
                    ++tf.terminators;
                    if (commit) ++s.st.noreturn_calls;
                    break;   // noreturn: no fallthrough into what follows
                }
            }
            if (f.ret || f.stop) {
                ++tf.terminators;
                break;                 // block ends, nothing follows
            }
            if (f.tail) {
                ++tf.terminators;
                ++tail_jumps;
                if (!f.indirect && f.jump_target && s.executable(f.jump_target)) {
                    const uint64_t t = f.jump_target;
                    if (!first_tail_target) first_tail_target = t;
                    if (t >= start && t < region_hi && !s.barriers.count(t)) {
                        if (commit) s.jump_refs.insert(t);
                        s.walk_stack.push_back(t);      // own cold block
                    }
                    else {
                        auto it = s.cand_ev.find(t);
                        if (it == s.cand_ev.end() || it->second < StartEvidence::Call)
                            discovered.push_back(t);    // sibling call
                    }
                } else if (f.indirect && jt_base && jt_movsxd &&
                           bin.arch != Arch::AArch64) {
                        // Switch jump table: int32 offsets from jt_base. Pull
                        // each in-region target into this walk so its block is
                        // owned here, not rediscovered as a gap function. The
                        // cmp bound caps the entry count when present; an entry
                        // landing outside executable memory ends the table.
                        const uint64_t cap = jt_bound ? jt_bound : 512;
                        for (uint64_t i = 0; i < cap; ++i) {
                            const uint8_t* p = bin.vaddr_to_ptr(jt_base + i * 4, 4);
                            if (!p) break;
                            int32_t entry = 0;
                            std::memcpy(&entry, p, 4);
                            if (!bin.is_little) entry = int32_t(__builtin_bswap32(uint32_t(entry)));
                            const uint64_t t = jt_base + uint64_t(int64_t(entry));
                            if (!s.executable(t)) break;
                            if (t >= start && t < region_hi && !s.barriers.count(t)) {
                                s.walk_stack.push_back(t);
                                if (commit) ++s.st.jump_table_targets;
                            }
                        }
                }
                break;
            }
            if (f.indirect) break;                      // unresolvable
            if (f.cond_jump) {
                if (!f.indirect && f.jump_target && s.executable(f.jump_target)) {
                    const uint64_t t = f.jump_target;
                    if (t >= start && t < region_hi) {
                        if (commit) s.jump_refs.insert(t);
                        s.walk_stack.push_back(t);
                    } else if ((s.prologue_at(t) &&
                              boundary_before(bin, s.dec.exec_ranges(), t)) ||
                             strong_boundary_before(bin, s.dec.exec_ranges(), t)) {
                        auto it = s.cand_ev.find(t);
                        if (it == s.cand_ev.end() || it->second < StartEvidence::Call)
                            discovered.push_back(t);    // cold part entry
                    } else if (commit) {
                        // Conditional jump to a non-entry-looking target
                        // outside the region: a cold block of this function.
                        // Remember it so the gap pass does not promote it.
                        s.jump_refs.insert(t);
                    }
                }
                pc = next;                              // fall through
                sequential = true;
                continue;
            }
            pc = next;
            sequential = true;
        }
    }

    // An FDE states the exact extent; trust it over the traversal's guess,
    // even when the walk stopped early (noreturn call, indirect jump).
    fn.end = have_hint ? region_hi : walked_end;
    fn.instructions = static_cast<uint32_t>(s.seen_list.size());
    tf.truncated = truncated;
    if (facts) *facts = tf;
    if (out_fn) *out_fn = fn;
    if (!real_code || fn.end <= start) return false;
    if (!commit) return true;   // validation walk only: record nothing
    if (truncated) ++s.st.functions_truncated;
    fn.confidence = confidence_score(
        ev, prologue, boundary_before(bin, s.dec.exec_ranges(), start),
        tf.terminators > 0 && tf.undecodable == 0 && !tf.fallthrough_out);
    // Thunk: the whole body is a tail jump (optionally behind endbr64 /
    // bti) to somewhere else — a stub, not code of its own.
    if (tail_jumps == 1 && tf.real_insns <= 2 && first_tail_target &&
        (first_tail_target < start || first_tail_target >= fn.end)) {
        fn.thunk = true;
        fn.thunk_target = first_tail_target;
        ++s.st.thunks;
    }
    if (out_fn) *out_fn = fn;

    // Record ownership as the merged runs of instructions actually decoded.
    std::sort(s.seen_list.begin(), s.seen_list.end());
    uint64_t run_lo = 0, run_hi = 0;
    for (const auto& [pc, next] : s.seen_list) {
        if (run_lo == 0) {
            run_lo = pc;
            run_hi = next;
        } else if (pc <= run_hi) {
            run_hi = std::max(run_hi, next);   // contiguous or overlapping
        } else {
            s.own_interval(run_lo, run_hi);
            run_lo = pc;
            run_hi = next;
        }
    }
    if (run_lo) s.own_interval(run_lo, run_hi);
    s.fn_extents[start] = fn.end;
    // Only FDE/symbol extents are trustworthy enough to merge: a walked
    // extent is a guess that can cover intervening real functions, and
    // merging those cost 140 true functions on rizin (measured).
    if (have_hint) State::merge_interval(s.extent_intervals, start, fn.end);
    s.barriers.insert(start);   // later walks stop here
    s.funcs.push_back(fn);
    return true;
}

// Decide whether one candidate is a function, and if so accept it.
//
// Evidence tiers, strongest first:
//   Seed    — FDE / symbol / entry / init-array: ground truth. Never
//             rejected because an earlier walk decoded through its bytes
//             (that walk was wrong, e.g. _start absorbing __libc_start_main
//             and spanning the whole .text).
//   Call    — a direct call/tail-jump target on a real CFG path or in the
//             sweep: proven executed code. Rejected only when it lands
//             mid-instruction in decoded code (desynced sweep) or is an
//             interior label with no boundary/prologue evidence.
//   Pointer — a code-pointer constant: needs a recognisable prologue, and
//             must not be an interior label of an accepted function.
//   Prelude — a prologue pattern after a boundary: weakest; rejected when
//             already inside decoded code or an accepted extent.
void consider(State& s, uint64_t addr, StartEvidence ev, std::vector<uint64_t>& discovered) {
    ++s.st.considered;
    if (!s.executable(addr)) return;
    // Shape alone does not override seed evidence: real FDE functions can
    // start with push/jmp (measured: 4 on sqlite3). Section-name PLT
    // rejection still applies to every evidence class.
    if (is_thunk_address(s.bin, addr) ||
        (ev != StartEvidence::Seed && is_thunk_shape(s, addr))) {
        ++s.st.rejected_thunk;
        return;
    }
    if (s.fn_extents.count(addr)) return;   // already accepted (duplicate)

    // An entry pad at a section start belongs to the function there: a
    // prologue-shaped candidate right behind it (the stp behind AArch64
    // .init's opening nop) is that function's body, not a start. The gap
    // pass recovers the real start at the section head.
    if (ev != StartEvidence::Seed) {
        for (const auto& sec : s.bin.sections) {
            if (!sec.alloc || !sec.executable || addr <= sec.addr) continue;
            const uint64_t pad = addr - sec.addr;
            bool entry_pad = false;
            if (s.bin.arch == Arch::AArch64 && pad == 4) {
                const uint32_t w = s.bin.read_u32(sec.addr);
                entry_pad = w == 0xD503201Fu || (w & 0xFFE0001Fu) == 0xD4200000u;
            } else if (s.bin.arch != Arch::AArch64 && pad == 1) {
                const uint8_t* p = s.bin.vaddr_to_ptr(sec.addr, 1);
                entry_pad = p && (*p == 0x90 || *p == 0xCC);
            }
            if (entry_pad) {
                ++s.st.rejected_interior;
                return;
            }
        }
    }

    const bool prologue = s.prologue_at(addr);
    if (ev != StartEvidence::Seed) {
        const State::Owned owned = s.owned_at(addr);
        if (owned == State::Owned::Mid) {
            ++s.st.rejected_mid_insn;
            return;
        }
        const bool interior = owned == State::Owned::Boundary || s.inside_extent(addr);
        if (interior) {
            const bool boundary = boundary_before(s.bin, s.dec.exec_ranges(), addr);
            const bool strong = strong_boundary_before(s.bin, s.dec.exec_ranges(), addr);
            const bool separate =
                (ev == StartEvidence::Call && (strong || (prologue && boundary))) ||
                (ev == StartEvidence::Pointer && prologue && strong);
            if (!separate) {
                ++s.st.rejected_interior;
                return;
            }
        }
        if (ev == StartEvidence::Pointer && !prologue) {
            ++s.st.rejected_no_prologue;
            return;
        }
    }
    if (traverse(s, addr, ev, prologue, discovered))
        ++s.st.accepted;
    else
        ++s.st.rejected_empty;
}

// ---------------------------------------------------------------------------
// Gap filling (SMDA's gap disassembly, reimplemented clean-room)
// ---------------------------------------------------------------------------
// SMDA (Plohmann et al., BSD-2-Clause) recovers functions in two waves:
// referenced candidates first (symbols, call references, exception records,
// prologues), then the gaps between the recovered code, where a candidate is
// validated by whether recursive descent from it forms a function. BINORYX
// already had the first wave; without the second, an unreferenced function
// with no recognisable prologue and no unwind record — a leaf function in a
// no-CET, no-unwind binary — was invisible (measured: 16/247 recovered on a
// stripped leaf corpus). This pass is that second wave, with validation
// stricter than for referenced candidates because a gap start has no inbound
// evidence: the walk must decode cleanly, reach a terminator, never fall
// through into whatever follows, contain no int3 padding, and cover a
// reasonable share of its span (data decoded as code does not).
uint64_t skip_gap_padding(State& s, uint64_t pos, uint64_t hi) {
    while (pos < hi) {
        // An entry pad at a section/range start belongs to the function
        // there (AArch64 .init opens with a nop); do not skip past it.
        for (const auto& sec : s.bin.sections)
            if (sec.alloc && sec.executable && sec.addr == pos) return pos;
        for (const Range& r : s.dec.exec_ranges())
            if (r.lo == pos) return pos;
        if (s.bin.arch == Arch::AArch64) {
            if (pos & 3) break;
            const uint32_t w = s.bin.read_u32(pos);
            if (w == 0xD503201Fu || (w & 0xFFE0001Fu) == 0xD4200000u) {  // nop / brk
                pos += 4;
                continue;
            }
            break;
        }
        if (!s.dec.at(s.bin, pos)) break;
        const cs_insn* in = s.dec.insn();
        if (!classify(*in, s.bin.arch).padding) break;
        pos += in->size ? in->size : 1;
    }
    return pos;
}

// Next position inside (from, hi) that follows a strong boundary, for resuming
// the scan after a refused gap candidate (SMDA likewise resumes after a
// failed gap candidate instead of abandoning the gap).
uint64_t next_gap_boundary(State& s, uint64_t from, uint64_t hi) {
    if (s.bin.arch == Arch::AArch64) {
        for (uint64_t pos = (from + 4) & ~uint64_t(3); pos < hi; pos += 4) {
            const uint32_t prev = s.bin.read_u32(pos - 4);
            if (prev == 0xD65F03C0u || prev == 0xD503201Fu ||
                (prev & 0xFC000000u) == 0x14000000u ||
                (prev & 0xFFE0001Fu) == 0xD4200000u)
                return skip_gap_padding(s, pos, hi);
        }
        return hi;
    }
    const Range* r = range_containing(s.dec.exec_ranges(), from);
    if (!r) return hi;
    const uint8_t* base = s.bin.vaddr_to_ptr(r->lo, 1);
    if (!base) return hi;
    for (uint64_t pos = from + 1; pos < hi; ++pos) {
        const uint8_t prev = base[pos - 1 - r->lo];
        const uint8_t cur = base[pos - r->lo];
        if ((prev == 0xC3 || prev == 0xCC || prev == 0x90) && cur != 0xCC && cur != 0x90)
            return skip_gap_padding(s, pos, hi);
    }
    return hi;
}

bool consider_gap(State& s, uint64_t addr, uint64_t gap_hi,
                  std::vector<uint64_t>& discovered, DiscoveredFunction& fn_out) {
    ++s.st.considered;
    if (is_thunk_address(s.bin, addr) || is_thunk_shape(s, addr)) {
        ++s.st.rejected_thunk;
        return false;
    }
    // Inside an accepted extent, or the target of a jump from inside one:
    // a cold block of that function, not a new function (SMDA-copy refusal,
    // measured on no-unwind binaries to remove most gap false positives).
    if (s.fn_extents.count(addr) || s.owned_at(addr) != State::Owned::None ||
        s.inside_extent(addr) || s.jump_refs.count(addr))
        return false;
    ++s.st.gap_candidates;
    // The first instruction must be real code that can start a function: not
    // padding, not a bare return, not an indirect jump (a jump-table block).
    // One exception: an entry pad at the very start of an executable range
    // (AArch64 .init opens with a nop) belongs to the function there.
    bool range_start = false;
    for (const Range& r : s.dec.exec_ranges())
        if (r.lo == addr) range_start = true;
    for (const auto& sec : s.bin.sections)
        if (sec.alloc && sec.executable && sec.addr == addr) range_start = true;
    if (!s.dec.at(s.bin, addr)) return false;
    const InsnFacts first = classify(*s.dec.insn(), s.bin.arch);
    if ((first.padding && !range_start) || first.ret || first.stop || first.indirect)
        return false;

    const bool prologue = s.prologue_at(addr);
    TraverseFacts tf;
    DiscoveredFunction fn;
    std::vector<uint64_t> dry_discovered;
    if (!traverse(s, addr, StartEvidence::Gap, prologue, dry_discovered, &tf,
                  gap_hi, /*commit=*/false, &fn, /*gap_walk=*/true))
        return false;
    const uint64_t span = fn.end > addr ? fn.end - addr : 0;
    // SMDA-copy acceptance gate, measured on the no-unwind bench set: a bare
    // gap start with neither prologue nor boundary needs a substantial clean
    // body, and the confidence score must clear the gap threshold. Small
    // clean decodings of embedded data are the false-positive shape.
    const bool boundary = boundary_before(s.bin, s.dec.exec_ranges(), addr);
    const bool clean = tf.terminators > 0 && tf.undecodable == 0 &&
                       !tf.fallthrough_out && tf.int3_insns == 0 && !tf.truncated;
    const float score = confidence_score(StartEvidence::Gap, prologue, boundary, clean);
    const bool substantial = prologue || boundary || tf.real_insns >= 4;
    if (tf.real_insns < 2 || tf.terminators == 0 || tf.undecodable > 0 ||
        tf.fallthrough_out || tf.int3_insns > 0 || span == 0 ||
        tf.insn_bytes * 3 < span || !substantial || score < 0.49f) {
        ++s.st.gap_rejected;
        return false;
    }
    // Validated: walk again and commit. A stronger pre-existing candidate
    // (e.g. a pointer hint refused for lack of a prologue) keeps its evidence
    // label; the gap pass is only how it was finally corroborated.
    StartEvidence ev = StartEvidence::Gap;
    if (auto it = s.cand_ev.find(addr); it != s.cand_ev.end() && it->second > ev)
        ev = it->second;
    else
        s.note(addr, StartEvidence::Gap);
    if (!traverse(s, addr, ev, prologue, discovered, nullptr, gap_hi,
                  /*commit=*/true, &fn_out, /*gap_walk=*/true))
        return false;
    ++s.st.accepted;
    ++s.st.from_gaps;
    return true;
}

// One or more sweeps over the unowned executable gaps. Returns true when at
// least one function was accepted (its call targets may unlock more).
bool gap_pass(State& s, std::vector<uint64_t>& discovered) {
    bool any = false;
    size_t attempts = 0;
    const size_t max_attempts = std::max<size_t>(8192, size_t(s.exec_bytes / 8));
    for (;;) {
        if (s.stop) break;
        // Gaps: executable ranges minus owned instructions minus FDE extents.
        std::map<uint64_t, uint64_t> blockers = s.owned;
        for (const auto& [lo, hi] : s.extent_intervals)
            State::merge_interval(blockers, lo, hi);
        std::vector<Range> gaps;
        for (const Range& r : s.dec.exec_ranges()) {
            uint64_t cur = r.lo;
            // A blocker starting before the range may still cover its head.
            if (auto it = blockers.upper_bound(r.lo); it != blockers.begin()) {
                auto prev = std::prev(it);
                if (prev->second > cur) cur = std::min(prev->second, r.hi);
            }
            for (auto it = blockers.lower_bound(cur);
                 it != blockers.end() && it->first < r.hi; ++it) {
                if (it->first > cur) gaps.push_back({cur, std::min(it->first, r.hi)});
                cur = std::max(cur, std::min(it->second, r.hi));
            }
            if (cur < r.hi) gaps.push_back({cur, r.hi});
        }
        bool accepted_this_sweep = false;
        for (const Range& g : gaps) {
            // At a range start the entry pad is part of the function; between
            // functions, padding is alignment and the start follows it.
            bool range_start = false;
            for (const Range& r : s.dec.exec_ranges())
                if (r.lo == g.lo) range_start = true;
            for (const auto& sec : s.bin.sections)
                if (sec.alloc && sec.executable && sec.addr == g.lo) range_start = true;
            uint64_t pos = range_start ? g.lo : skip_gap_padding(s, g.lo, g.hi);
            while (pos < g.hi) {
                if (s.stop || attempts >= max_attempts) break;
                if (s.funcs.size() >= s.max_functions) {
                    s.st.capped = true;
                    s.stop = true;
                    break;
                }
                if ((attempts & 0x3FF) == 0 && s.out_of_time()) break;
                if (s.gap_rejected.count(pos) || s.fn_extents.count(pos) ||
                    s.owned_at(pos) != State::Owned::None) {
                    pos = next_gap_boundary(s, pos, g.hi);
                    continue;
                }
                ++attempts;
                DiscoveredFunction fn;
                if (consider_gap(s, pos, g.hi, discovered, fn)) {
                    any = true;
                    accepted_this_sweep = true;
                    pos = skip_gap_padding(s, fn.end, g.hi);
                } else {
                    s.gap_rejected.insert(pos);
                    pos = next_gap_boundary(s, pos, g.hi);
                }
            }
            if (s.stop) break;
        }
        if (!accepted_this_sweep) break;
    }
    return any;
}

std::string format_stats(const DiscoveryStats& st) {
    char buf[896];
    snprintf(buf, sizeof(buf),
             "recovered %zu function(s) from %zu candidate start(s) (%zu considered) in "
             "%.0f ms (%zu instruction(s) walked; rejected %zu mid-instruction, %zu interior "
             "boundary, %zu hint without prologue, %zu padding-only, %zu PLT thunk; "
             "%zu function(s) cut short by a bound; gap pass accepted %zu of %zu gap "
             "candidate(s) (%zu refused), %zu thunk(s), %zu noreturn call(s), "
             "%zu jump-table target(s))",
             st.accepted, st.candidates, st.considered, st.elapsed_ms, st.instructions_decoded,
             st.rejected_mid_insn, st.rejected_interior, st.rejected_no_prologue,
             st.rejected_empty, st.rejected_thunk, st.functions_truncated,
             st.from_gaps, st.gap_candidates, st.gap_rejected, st.thunks,
             st.noreturn_calls, st.jump_table_targets);
    return buf;
}

}  // namespace

const char* evidence_name(StartEvidence e) {
    switch (e) {
        case StartEvidence::Seed: return "entry/init_array";
        case StartEvidence::Call: return "call target";
        case StartEvidence::Prelude: return "prologue prelude";
        case StartEvidence::Gap: return "gap scan";
        case StartEvidence::Pointer: return "pointer constant";
        default: return "unknown";
    }
}

bool has_recognisable_prologue(const Binary& bin, uint64_t addr) {
    return prologue_at_raw(bin, exec_ranges_of(bin), addr);
}

DiscoveryResult discover_functions_without_symbols(const Binary& bin, const DiscoveryOptions& opt,
                                                   DiagnosticSink& diag) {
    DiscoveryResult out;
    const auto t0 = Clock::now();
    State s(bin, opt);
    // Clamp before converting to milliseconds: a caller passing a huge budget
    // must not overflow the clock arithmetic into a past deadline.
    const double seconds = std::min(std::max(s.deadline_seconds, 0.0), 86400.0);
    s.deadline = t0 + std::chrono::milliseconds(int64_t(seconds * 1000.0));

    if (!s.dec.ok()) {
        diag.error("discovery.decoder", "Capstone could not be initialised for this architecture");
        return out;
    }

    // 1. Candidates, in four evidence classes. Seeds first: they are ground
    //    truth and must be collected even if a later phase hits the deadline.
    collect_seeds(s);
    collect_pointer_constants(s);
    // Linear call-target sweep only when unwind coverage is poor. With FDEs
    // covering most executable bytes the sweep mostly rediscovers seeds at
    // full disassembly cost (measured: the dominant cost on 50-100 MB
    // binaries); recursive descent during validation finds the rest.
    const bool fde_covers = s.exec_bytes > 0 && s.fde_bytes * 4 >= s.exec_bytes * 3;
    if (fde_covers && !s.stop) {
        s.sweep_skipped = true;
    } else {
        collect_call_targets(s);
    }
    collect_preludes(s);

    size_t seeds = 0, calls = 0, pointers = 0, preludes = 0;
    for (const auto& [addr, ev] : s.cands) {
        (void)addr;
        switch (ev) {
            case StartEvidence::Seed: ++seeds; break;
            case StartEvidence::Call: ++calls; break;
            case StartEvidence::Pointer: ++pointers; break;
            case StartEvidence::Prelude: ++preludes; break;
            default: break;
        }
    }
    s.st.candidates = s.cands.size();
    s.st.seeds = seeds;
    s.st.from_calls = calls;
    s.st.from_pointers = pointers;
    s.st.from_preludes = preludes;

    // What a traversal may treat as another function's start. A bare call
    // target is not enough: a call can land on an interior label (a shared
    // epilogue, a computed-goto label) and cutting there would turn one
    // function into two. A prologue is what makes a start believable — except
    // a bare prelude hit: it is the weakest evidence, and as a barrier it
    // truncates the real function whose prologue sequence it matched inside.
    // A genuine prelude-only function follows a ret/padding boundary, where
    // the previous traversal already stops, so it needs no barrier.
    for (const auto& [addr, ev] : s.cands) {
        if (ev == StartEvidence::Seed ||
            (ev != StartEvidence::Prelude && s.prologue_at(addr)))
            s.barriers.insert(addr);
    }
    s.barriers_sorted.assign(s.barriers.begin(), s.barriers.end());
    std::sort(s.barriers_sorted.begin(), s.barriers_sorted.end());

    // 2. Validate and traverse, in ascending address order so that a function
    //    we accept bounds every later one. Targets discovered by recursive
    //    descent (call sites, sibling calls, cold parts) are validated in
    //    ascending rounds afterwards.
    std::vector<uint64_t> discovered;
    size_t since_check = 0;
    for (const auto& [addr, ev] : s.cands) {
        if (s.stop) break;
        if (s.funcs.size() >= s.max_functions) {
            s.st.capped = true;
            break;
        }
        consider(s, addr, ev, discovered);
        if ((++since_check & 0x3FF) == 0 && s.out_of_time()) break;
    }
    // Targets found by recursive descent and functions found by gap filling
    // can each unlock the other (a gap function's call targets; a call
    // target's neighbours becoming a scannable gap), so alternate until
    // neither wave finds anything new. Every round accepts at least one
    // function or ends, and the deadline/budget guards still apply.
    for (;;) {
    while (!s.stop && !discovered.empty()) {
        std::sort(discovered.begin(), discovered.end());
        discovered.erase(std::unique(discovered.begin(), discovered.end()), discovered.end());
        std::vector<uint64_t> round;
        round.swap(discovered);
        for (uint64_t addr : round) {
            if (s.stop) break;
            if (s.funcs.size() >= s.max_functions) {
                s.st.capped = true;
                break;
            }
            auto existing = s.cand_ev.find(addr);
            if (existing != s.cand_ev.end() && existing->second >= StartEvidence::Call)
                continue;
            if (existing == s.cand_ev.end()) {
                ++s.st.candidates;
                ++s.st.from_calls;
            }
            s.note(addr, StartEvidence::Call);   // inserts or upgrades evidence
            s.barriers.insert(addr);
            consider(s, addr, StartEvidence::Call, discovered);
            if ((++since_check & 0x3FF) == 0 && s.out_of_time()) break;
        }
    }
    if (s.stop || !gap_pass(s, discovered)) break;
    }

    std::sort(s.funcs.begin(), s.funcs.end(),
              [](const DiscoveredFunction& a, const DiscoveredFunction& b) {
                  return a.address < b.address;
              });
    out.functions = std::move(s.funcs);
    s.st.accepted = out.functions.size();
    const auto t1 = Clock::now();
    s.st.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    out.stats = s.st;

    diag.info("discovery.stripped", format_stats(out.stats));
    if (s.sweep_skipped)
        diag.info("discovery.sweep_skipped",
                  "eh_frame covers most executable bytes; call targets came from "
                  "recursive descent instead of a linear sweep");
    if (out.stats.deadline_hit)
        diag.warn("discovery.deadline",
                  "discovery stopped at the " + std::to_string(int(seconds)) +
                      " s budget with " + std::to_string(out.functions.size()) +
                      " function(s); raise it with --discovery-timeout");
    if (out.stats.instruction_budget_hit)
        diag.warn("discovery.budget",
                  "discovery stopped at the instruction budget of " +
                      std::to_string(s.max_instructions) + " with " +
                      std::to_string(out.functions.size()) + " function(s)");
    if (out.stats.capped)
        diag.warn("discovery.capped",
                  "discovery stopped at the candidate cap of " +
                      std::to_string(opt.max_functions) +
                      " function(s); raise it with --max-functions");
    return out;
}

}  // namespace binoryx
