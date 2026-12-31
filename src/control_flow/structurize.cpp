// BINORYX — control-flow structuring.
// SPDX-License-Identifier: MIT
//
// Region structuring over the SSA CFG with explicit follow (stop) blocks.
//
// Design notes (clean-room reimplementation of standard published ideas —
// the region/follow-set structuring used by RetDec (MIT) and described for
// Snowman/Reko, natural-loop merging, and parallel-copy sequentialisation
// from the SSA-destruction literature; no code copied from any of them):
//
//  * Every region is structured against a single follow block: the block
//    execution reconverges on when the region finishes (immediate
//    post-dominator for if/switch arms, the header for a loop body).
//    Follow blocks of enclosing regions form a stack; an edge to one of
//    those is a transfer (goto/continue/break), never a silent fallthrough
//    into the wrong continuation.
//  * Phi edge copies are emitted on *every* edge — taken, fallthrough,
//    reconverging, break, continue, goto and switch-case edges alike —
//    and sequentialised as a parallel copy (standard algorithm): a copy
//    that reads a variable another copy writes is ordered before that
//    write; each true copy cycle (swap/rotation) is broken by parking
//    exactly one source in a fresh phi_swap temporary, never by
//    mis-ordering. Parking is bounded by the number of cycles, and a
//    parked temporary's own edge copy is writer-before-reader, so
//    re-emitting an edge (flat goto fallback) stays correct instead of
//    re-parking an unassigned temporary.
//  * `break`/`continue` are only used for the innermost enclosing loop,
//    and `break` only when the target is that loop's primary exit and no
//    switch intervenes (a C `break` inside a switch leaves the switch,
//    not the loop). Every other loop exit/header edge is a `goto` to a
//    label that is emitted after the loop, so multi-exit loops keep each
//    exit's own continuation instead of collapsing them onto one.
//  * A loop whose header is not a clean single-exit test (rotated loops
//    with the test in the latch, a header branch with both arms inside
//    the loop, header statements, several exits) is emitted as
//    `while (1) { <header block structured plainly> }`: the header block
//    itself is part of the body, its exit arm becomes break/goto, and no
//    arm or header statement is dropped. The clean shape keeps the
//    readable `while (cond)` / `do { } while (cond)` forms.
//  * Anything that still cannot be placed (irreducible flow that drops a
//    reachable block, a dangling label, budget exhaustion) falls back to
//    a flat goto form in which every reachable block is emitted once and
//    every edge is an explicit transfer. A faithful goto form is always
//    preferred over a structured guess, and a loop with no exit transfer
//    is reported incomplete rather than printed as if it terminated.

#include "binoryx/cfg/structurize.hpp"
#include "binoryx/core/core.hpp"
#include "binoryx/architecture/arch.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <map>
#include <set>

namespace binoryx {
namespace {

constexpr uint32_t kNoBlock = UINT32_MAX;
constexpr uint32_t kDone = UINT32_MAX - 1;

struct LoopInfo {
    uint32_t header = kNoBlock;
    std::set<uint32_t> body;
    std::set<uint32_t> exits;
    uint32_t primary_exit = kNoBlock;
};

bool may_fallthrough(const std::vector<StmtPtr>& body);

bool stmt_may_fallthrough(const Stmt& s) {
    switch (s.kind) {
        case Stmt::Kind::Return:
        case Stmt::Kind::Break:
        case Stmt::Kind::Continue:
        case Stmt::Kind::Goto:
            return false;
        case Stmt::Kind::If:
            if (s.else_body.empty()) return true;
            return may_fallthrough(s.body) || may_fallthrough(s.else_body);
        case Stmt::Kind::Loop:
            // while/do-while can always finish; while(1) finishes only via
            // a break that belongs to it. Approximating "true" is safe: it
            // only adds a transfer after the loop where execution would
            // have gone anyway.
            return true;
        case Stmt::Kind::Switch: {
            bool has_default = false;
            for (const auto& c : s.cases) {
                if (c.is_default) has_default = true;
                if (may_fallthrough(c.body)) return true;
            }
            return !has_default;
        }
        case Stmt::Kind::Seq:
            return may_fallthrough(s.body);
        default:
            return true;
    }
}

bool may_fallthrough(const std::vector<StmtPtr>& body) {
    if (body.empty()) return true;
    // Only the last statement decides: earlier statements that fall
    // through reach it, and it decides whether the sequence does.
    const Stmt* last = nullptr;
    for (const auto& s : body)
        if (s) last = s.get();
    if (!last) return true;
    return stmt_may_fallthrough(*last);
}


// Variables read by name from values reachable from statement roots
// (defs, stores, returns, conditions, phi inputs). Reads in dead
// value nodes do not count: a phi simplified to a constant whose
// variable is only read by dead values needs no edge copies, and
// counting those reads would keep copies codegen then drops, leaving
// empty if arms.
std::set<uint32_t> reachable_read_vars(const SsaFunction& fn) {
    std::set<uint32_t> reads;
    std::set<ValueId> visited;
    std::vector<ValueId> work;
    auto root = [&](ValueId id) {
        if (id != kNoValue) work.push_back(id);
    };
    for (const auto& b : fn.blocks) {
        root(b.cond);
        root(b.switch_value);
        for (const auto& st : b.stmts) {
            root(st.value);
            root(st.addr);
            if (st.ret) root(*st.ret);
            for (ValueId in : st.incoming) root(in);
        }
    }
    while (!work.empty()) {
        const ValueId id = work.back();
        work.pop_back();
        if (id == kNoValue || size_t(id) >= fn.values.size()) continue;
        if (!visited.insert(id).second) continue;
        const Value& v = fn.values[id];
        if (v.op == Op::Var || v.op == Op::Phi || v.op == Op::Reg) {
            reads.insert(uint32_t(v.extra));
            continue;
        }
        for (ValueId a : v.args) work.push_back(a);
        if (v.target != kNoValue) work.push_back(v.target);
    }
    return reads;
}

class Structurizer {
public:
    Structurizer(SsaFunction& fn, DiagnosticSink& diag) : fn_(fn), diag_(diag) {}

    StructuredFunction run();

private:
    enum class Flow { Stop, Continue, Break, Goto, Normal };

    struct Construct {
        size_t loop = SIZE_MAX;  // index into loops_, or SIZE_MAX for switch
        bool is_switch = false;
    };

    void build_loops();
    Flow classify(uint32_t target, uint32_t stop) const;
    const LoopInfo* innermost_loop(bool* switch_inside) const;
    std::vector<StmtPtr> region(uint32_t entry, uint32_t stop, int depth,
                                bool force_entry = false);
    // Structures the loop headed at h, appending to out. Returns the block
    // the enclosing region should continue with, or kDone when the region
    // is finished (pending exits emitted / no exit at all).
    uint32_t structure_loop(uint32_t h, uint32_t stop, int depth,
                            std::vector<StmtPtr>& out);
    void emit_block(uint32_t b, std::vector<StmtPtr>& into);
    void park_before_def(uint32_t b, size_t si, const SsaStmt& def,
                         std::vector<StmtPtr>& into);
    // Fresh phi_swap temporary + its phi registration in a destination
    // block (argi < 0: no incoming slot carries the parked value; the
    // park Def inside the block is the only assignment and the edge
    // copy is suppressed via parked_temps_).
    uint32_t make_park_temp(uint8_t width);
    ValueId register_park_phi(uint32_t dst_block, int argi, uint32_t temp_id,
                              ValueId incoming, uint8_t width);
    bool value_pure(ValueId id) const;
    std::set<uint32_t> leaf_reads(ValueId id, uint32_t block = UINT32_MAX,
                                  size_t after = SIZE_MAX) const;
    ValueId clone_replacing(ValueId id, uint32_t var, ValueId replacement,
                            std::map<ValueId, ValueId>& memo, int depth);
    void build_phi_incoming_index();
    void emit_recorded_parks(uint32_t b, size_t si,
                             std::vector<StmtPtr>& into);
    struct Copy {
        uint32_t var;
        ValueId value;
        uint8_t width;
    };
    std::vector<Copy> edge_copies(uint32_t from, uint32_t to) const;
    void emit_copies(std::vector<Copy> copies, std::vector<StmtPtr>& into,
                     uint32_t from = UINT32_MAX, uint32_t to = UINT32_MAX);
    // Stamp s with the origin of SSA block b (no-op out of range).
    void stamp(Stmt& s, uint32_t b) const {
        if (b >= fn_.blocks.size()) return;
        s.origin.block_id = b;
        s.origin.addr = fn_.blocks[b].start;
        s.origin.end_addr = fn_.blocks[b].end;
    }
    StmtOrigin origin_of(uint32_t b) const {
        StmtOrigin o;
        if (b < fn_.blocks.size()) {
            o.block_id = b;
            o.addr = fn_.blocks[b].start;
            o.end_addr = fn_.blocks[b].end;
        }
        return o;
    }
    void emit_edge_copies(uint32_t from, uint32_t to, std::vector<StmtPtr>& into) {
        // Edge copies execute in the predecessor: origin is `from`.
        emit_copies(edge_copies(from, to), into, from, to);
    }
    void emit_transfer(Flow f, uint32_t target, std::vector<StmtPtr>& into);
    void emit_transfer_to(uint32_t target, uint32_t stop, std::vector<StmtPtr>& into);
    std::set<uint32_t> reads_of(ValueId v) const;
    void prune_labels(std::vector<StmtPtr>& body, const std::set<uint32_t>& used);
    void collect_gotos(std::vector<StmtPtr>& body, std::set<uint32_t>& used);
    std::vector<StmtPtr> flat_form();
    void reset_state();
    void recover_missing_params();

    SsaFunction& fn_;
    DiagnosticSink& diag_;
    StructuredFunction out_;
    std::vector<LoopInfo> loops_;
    std::map<uint32_t, size_t> header_index_;
    std::vector<bool> emitted_;
    std::set<uint32_t> label_targets_;
    std::vector<Construct> constructs_;   // enclosing loops / switches
    std::vector<uint32_t> outer_stops_;   // follow blocks of enclosing regions
    std::set<uint32_t> active_headers_;   // loop headers being emitted plainly
    std::map<ValueId, uint32_t> value_var_;  // value -> defining variable
    std::set<uint32_t> read_vars_;  // variables read by name in some value
    // Park temporaries created in emit_block (see park_before_def):
    // their park Def is emitted at the overwriting Def, so the
    // phi edge copy for the temporary itself must be suppressed
    // (it would re-read the already-overwritten cell).
    std::set<uint32_t> parked_temps_;
    // Cycle-park temporaries (emit_copies): their assignment IS an edge
    // copy, so on re-emission they participate as ordinary copies with
    // writer-before-reader precedence (fresh variable, single writer).
    std::set<uint32_t> cycle_temps_;
    // Block parks (park_before_def) recorded so the flat goto fallback,
    // which discards the structured tree and re-emits every block,
    // re-emits the park Def even though the phi incoming slot was
    // already rewritten to read the temporary.
    struct BlockPark {
        uint32_t block;
        size_t stmt_index;
        uint32_t temp;
        ValueId value;
        uint8_t width;
    };
    std::vector<BlockPark> block_parks_;
    std::set<size_t> emitted_block_parks_;  // indices, current tree only
    // cell var -> phi incoming slots whose value reads that cell.
    struct PhiSlot { uint32_t block; size_t stmt; size_t argi; ValueId in; };
    std::map<uint32_t, std::vector<PhiSlot>> phi_incoming_index_;
    std::map<ValueId, std::vector<PhiSlot>> phi_incoming_by_value_;
    // Reverse use indexes for value replacement after a stale-leaf
    // clone: parent value nodes, and statement/condition slots.
    std::map<ValueId, std::vector<ValueId>> value_users_;
    struct StmtSlot { uint32_t block; size_t stmt; int field; };
    std::map<ValueId, std::vector<StmtSlot>> stmt_uses_;
    void replace_value_everywhere(ValueId original, ValueId cloned);
    bool phi_index_built_ = false;
    mutable std::map<ValueId, std::set<uint32_t>> reads_cache_;
    // value -> (block, stmt index) of its Def/Phi, for lost-copy checks.
    std::map<ValueId, std::pair<uint32_t, size_t>> value_def_pos_;
    bool dropped_ = false;   // a reachable block was not emitted / dangling goto
    bool guard_hit_ = false;
    int guard_ = 0;
};

void Structurizer::reset_state() {
    out_ = StructuredFunction{};
    emitted_.assign(fn_.blocks.size(), false);
    label_targets_.clear();
    constructs_.clear();
    outer_stops_.clear();
    active_headers_.clear();
    emitted_block_parks_.clear();
    dropped_ = false;
    guard_hit_ = false;
    guard_ = 0;
}

void Structurizer::build_loops() {
    // Merge natural loops that share a header (several back edges): the
    // loop body is the union, otherwise the other latches look like exits.
    std::map<uint32_t, LoopInfo> by_header;
    for (size_t i = 0; i < fn_.cfg.loops.size(); ++i) {
        const uint32_t h = fn_.cfg.loop_headers[i];
        LoopInfo& li = by_header[h];
        li.header = h;
        for (uint32_t b : fn_.cfg.loops[i]) li.body.insert(b);
    }
    for (auto& kv : by_header) {
        LoopInfo& li = kv.second;
        li.body.insert(li.header);
        for (uint32_t b : li.body)
            for (uint32_t s : fn_.blocks[b].succs)
                if (!li.body.count(s)) li.exits.insert(s);
        // Primary exit: the one break lands on. Prefer the header's
        // immediate post-dominator, then any exit that post-dominates the
        // header, then the smallest id for determinism.
        li.primary_exit = kNoBlock;
        if (!li.exits.empty()) {
            const int32_t ip = li.header < fn_.cfg.ipdom.size()
                                   ? fn_.cfg.ipdom[li.header]
                                   : -1;
            if (ip >= 0 && li.exits.count(uint32_t(ip))) {
                li.primary_exit = uint32_t(ip);
            } else {
                size_t best_size = 0;
                for (uint32_t e : li.exits) {
                    if (li.header >= fn_.cfg.pdom.size()) break;
                    const auto& pd = fn_.cfg.pdom[li.header];
                    if (std::find(pd.begin(), pd.end(), e) == pd.end()) continue;
                    const size_t sz = e < fn_.cfg.pdom.size() ? fn_.cfg.pdom[e].size() : 0;
                    if (li.primary_exit == kNoBlock || sz > best_size) {
                        li.primary_exit = e;
                        best_size = sz;
                    }
                }
                if (li.primary_exit == kNoBlock) li.primary_exit = *li.exits.begin();
            }
        }
        header_index_[li.header] = loops_.size();
        loops_.push_back(std::move(li));
    }
    read_vars_ = reachable_read_vars(fn_);
    // Defining variable of every value, for parallel-copy read sets.
    for (const auto& b : fn_.blocks)
        for (size_t si = 0; si < b.stmts.size(); ++si) {
            const auto& st = b.stmts[si];
            if ((st.kind == SsaStmt::Kind::Def || st.kind == SsaStmt::Kind::Phi) &&
                st.value != kNoValue) {
                value_var_.emplace(st.value, st.var);
                value_def_pos_.emplace(st.value, std::make_pair(b.id, si));
            }
        }
}

const LoopInfo* Structurizer::innermost_loop(bool* switch_inside) const {
    bool sw = false;
    for (auto it = constructs_.rbegin(); it != constructs_.rend(); ++it) {
        if (it->is_switch) {
            sw = true;
            continue;
        }
        if (switch_inside) *switch_inside = sw;
        return &loops_[it->loop];
    }
    if (switch_inside) *switch_inside = sw;
    return nullptr;
}

Structurizer::Flow Structurizer::classify(uint32_t target, uint32_t stop) const {
    if (target == kNoBlock || target >= fn_.blocks.size()) return Flow::Stop;
    bool switch_inside = false;
    const LoopInfo* inner = innermost_loop(&switch_inside);
    if (inner) {
        if (target == inner->header) return Flow::Continue;
        if (inner->exits.count(target)) {
            if (target == inner->primary_exit && !switch_inside) return Flow::Break;
            return Flow::Goto;
        }
    }
    // An edge to an outer loop's header or exit cannot be break/continue
    // (those bind to the innermost loop in C): it is a goto to the label
    // emitted for that header / exit.
    for (const auto& c : constructs_) {
        if (c.is_switch) continue;
        const LoopInfo& li = loops_[c.loop];
        if (inner && &li == inner) continue;
        if (target == li.header || li.exits.count(target)) return Flow::Goto;
    }
    if (target == stop) return Flow::Stop;
    for (uint32_t s : outer_stops_)
        if (target == s) return Flow::Goto;
    return Flow::Normal;
}

void Structurizer::emit_transfer(Flow f, uint32_t target, std::vector<StmtPtr>& into) {
    switch (f) {
        case Flow::Continue:
            into.push_back(Stmt::make(Stmt::Kind::Continue));
            break;
        case Flow::Break:
            into.push_back(Stmt::make(Stmt::Kind::Break));
            break;
        case Flow::Goto: {
            auto g = Stmt::make(Stmt::Kind::Goto);
            g->label = target;
            into.push_back(std::move(g));
            label_targets_.insert(target);
            out_.uses_goto = true;
            break;
        }
        case Flow::Stop:
        case Flow::Normal:
            break;
    }
}

// Transfer to a follow block after a region that may fall through.
void Structurizer::emit_transfer_to(uint32_t target, uint32_t stop,
                                    std::vector<StmtPtr>& into) {
    if (target == kNoBlock || target >= fn_.blocks.size()) {
        auto r = Stmt::make(Stmt::Kind::Return);
        r->has_return = false;
        into.push_back(std::move(r));
        out_.complete = false;
        if (out_.note.empty())
            out_.note = "a control-flow path leaves the function without a return";
        return;
    }
    Flow f = classify(target, stop);
    if (f == Flow::Normal || f == Flow::Stop) f = Flow::Goto;
    emit_transfer(f, target, into);
}

// ---------------------------------------------------------------------------
// Lost-copy parking.
//
// The SSA value DAG is immutable, but the emitted C reads cells by name.
// A Def that overwrites cell V therefore destroys the old value that a
// not-yet-emitted use still needs:
//   * a phi incoming value on a later edge (the parallel copies are
//     split between block Defs and several edge-copy groups, so
//     sequentialising one edge group cannot see it: measured phi_swap
//     -O2, `r_rbx = mat82` in the latch block ran before the back-edge
//     copy `r_rdx = r_rbx`, parking the new z instead of the old), or
//   * a later statement/condition in the same block whose value was
//     defined before the overwrite (measured fx_while_rotated clang
//     -O2: `r_rcx = tmp34 + 7` ran before the select that still needed
//     the old r_rcx parity).
// In both cases park the old value in a fresh phi_swap temporary
// before the overwriting Def and point the use at the temporary.
// Bounded: each phi incoming slot is rewritten at most once (it then
// reads the temporary, not V), and each (block, cell) pair parks at
// most once for same-block uses.
// ---------------------------------------------------------------------------

uint32_t Structurizer::make_park_temp(uint8_t width) {
    Var temp;
    temp.storage = Var::Storage::Temp;
    temp.width = width ? width : 8;
    temp.name = "phi_swap";
    // Type recovery already ran; a var created here must carry its C
    // type or codegen declares it typeless.
    temp.ctype = temp.width <= 1   ? "uint8_t"
                 : temp.width == 2 ? "uint16_t"
                 : temp.width == 4 ? "uint32_t"
                                   : "uint64_t";
    return fn_.add_var(std::move(temp));
}

// The park must be a real phi of the destination block, not a bare
// temporary: codegen only emits a Def that feeds a phi (or a
// materialised value), so a plain `phi_swap = old` Def was dropped
// and the copy that read the temporary was redirected to the
// overwritten cell (measured phi_swap fixture still 1/5 with the
// park present in the Stmt tree).
ValueId Structurizer::register_park_phi(uint32_t dst_block, int argi,
                                        uint32_t temp_id, ValueId incoming,
                                        uint8_t width) {
    Value phi_val;
    phi_val.op = Op::Phi;
    phi_val.width = width ? width : 8;
    phi_val.extra = temp_id;
    const ValueId phi_id = fn_.add_value(std::move(phi_val));
    if (dst_block < fn_.blocks.size()) {
        SsaStmt phi;
        phi.kind = SsaStmt::Kind::Phi;
        phi.var = temp_id;
        phi.value = phi_id;
        phi.width = width ? width : 8;
        phi.incoming.assign(fn_.blocks[dst_block].preds.size(), kNoValue);
        if (argi >= 0 && size_t(argi) < phi.incoming.size())
            phi.incoming[size_t(argi)] = incoming;
        fn_.blocks[dst_block].stmts.push_back(std::move(phi));
    }
    value_var_[phi_id] = temp_id;
    read_vars_.insert(temp_id);
    reads_cache_.clear();
    return phi_id;
}

bool Structurizer::value_pure(ValueId id) const {
    std::set<ValueId> seen;
    std::vector<ValueId> work{id};
    while (!work.empty()) {
        const ValueId cur = work.back();
        work.pop_back();
        if (cur == kNoValue || cur >= fn_.values.size()) return false;
        if (!seen.insert(cur).second) continue;
        const Value& v = fn_.values[cur];
        if (v.op == Op::Load || v.op == Op::Call ||
            v.op == Op::Intrinsic)
            return false;
        if (v.op == Op::Phi || v.op == Op::Var || v.op == Op::Reg ||
            v.op == Op::Const || v.op == Op::AddrOf)
            continue;  // leaf read
        for (ValueId a : v.args) work.push_back(a);
        if (v.target != kNoValue) work.push_back(v.target);
    }
    return true;
}

// Cells read by name at the leaves of the value tree (no defining
// variables: a materialised sub-value renders by its own name, so an
// overwrite of a cell inside its definition does not affect this use).
std::set<uint32_t> Structurizer::leaf_reads(ValueId id, uint32_t block,
                                            size_t after) const {
    std::set<uint32_t> out;
    std::set<ValueId> seen;
    std::vector<ValueId> work{id};
    while (!work.empty()) {
        const ValueId cur = work.back();
        work.pop_back();
        if (cur == kNoValue || cur >= fn_.values.size()) continue;
        if (!seen.insert(cur).second) continue;
        const Value& v = fn_.values[cur];
        if (v.op == Op::Var || v.op == Op::Phi || v.op == Op::Reg) {
            out.insert(uint32_t(v.extra));
            continue;
        }
        // A sub-value with its own Def renders by that variable's
        // name, not by expanding its tree at this use site, so cells
        // read inside its definition are not read here. Descending
        // anyway over-parks (measured: parking `result` for a use of
        // the materialised tmp25) and perturbs materialisation.
        if (cur != id && value_def_pos_.count(cur)) {
            // Exception: a sub-value defined in this same block after
            // the overwriting Def may itself contain the stale leaf
            // and codegen may expand it at this use site instead of
            // rendering its variable (measured fx_while_rotated:
            // the loop-back test recomputed the select reading the
            // new r_rcx instead of reading tmp64).
            const auto& dp = value_def_pos_.at(cur);
            if (!(dp.first == block && dp.second > after)) continue;
        }
        for (ValueId a : v.args) work.push_back(a);
        if (v.target != kNoValue) work.push_back(v.target);
    }
    return out;
}

// Clone the value tree with every leaf read of `var` replaced by
// `replacement`. Subtrees not reading `var` are shared; memoisation
// keeps a shared DAG from expanding exponentially.
ValueId Structurizer::clone_replacing(ValueId id, uint32_t var,
                                      ValueId replacement,
                                      std::map<ValueId, ValueId>& memo,
                                      int depth) {
    if (id == kNoValue || id >= fn_.values.size() || depth > 512) return id;
    auto it = memo.find(id);
    if (it != memo.end()) return it->second;
    if (!leaf_reads(id).count(var)) {
        memo[id] = id;
        return id;
    }
    const Value v = fn_.values[id];  // copy: add_value may reallocate
    if (depth > 0 && value_def_pos_.count(id) &&
        v.op != Op::Var && v.op != Op::Phi && v.op != Op::Reg &&
        !leaf_reads(id).count(var)) {
        memo[id] = id;  // renders by its defining variable's name
        return id;
    }
    if ((v.op == Op::Var || v.op == Op::Phi || v.op == Op::Reg) &&
        uint32_t(v.extra) == var) {
        memo[id] = replacement;
        return replacement;
    }
    Value clone = v;
    for (ValueId& a : clone.args) a = clone_replacing(a, var, replacement, memo, depth + 1);
    if (clone.target != kNoValue)
        clone.target = clone_replacing(clone.target, var, replacement, memo, depth + 1);
    const ValueId nid = fn_.add_value(std::move(clone));
    memo[id] = nid;
    return nid;
}

void Structurizer::replace_value_everywhere(ValueId original, ValueId cloned) {
    if (original == cloned) return;
    auto users_it = value_users_.find(original);
    if (users_it != value_users_.end()) {
        const std::vector<ValueId> parents = users_it->second;
        for (ValueId parent : parents) {
            if (parent >= fn_.values.size()) continue;
            Value& pv = fn_.values[parent];
            for (ValueId& a : pv.args)
                if (a == original) a = cloned;
            if (pv.target == original) pv.target = cloned;
        }
        // Future replacements of the clone must find the same users.
        auto& dst = value_users_[cloned];
        dst.insert(dst.end(), parents.begin(), parents.end());
        value_users_.erase(users_it);
    }
    auto slots_it = stmt_uses_.find(original);
    if (slots_it != stmt_uses_.end()) {
        const std::vector<StmtSlot> slots = slots_it->second;
        for (const StmtSlot& slot : slots) {
            if (slot.block >= fn_.blocks.size()) continue;
            SsaBlock& blk = fn_.blocks[slot.block];
            if (slot.field == 3) {
                if (blk.cond == original) blk.cond = cloned;
            } else if (slot.field == 4) {
                if (blk.switch_value == original) blk.switch_value = cloned;
            } else if (slot.stmt < blk.stmts.size()) {
                SsaStmt& st = blk.stmts[slot.stmt];
                if (slot.field == 0 && st.value == original)
                    st.value = cloned;
                else if (slot.field == 1 && st.addr == original)
                    st.addr = cloned;
                else if (slot.field == 2 && st.ret && *st.ret == original)
                    st.ret = cloned;
            }
        }
        auto& dst = stmt_uses_[cloned];
        dst.insert(dst.end(), slots.begin(), slots.end());
        stmt_uses_.erase(slots_it);
    }
    auto phi_it = phi_incoming_by_value_.find(original);
    if (phi_it != phi_incoming_by_value_.end()) {
        const std::vector<PhiSlot> slots = phi_it->second;
        for (const PhiSlot& slot : slots) {
            if (slot.block >= fn_.blocks.size()) continue;
            SsaBlock& dst_blk = fn_.blocks[slot.block];
            if (slot.stmt >= dst_blk.stmts.size()) continue;
            SsaStmt& pst = dst_blk.stmts[slot.stmt];
            if (slot.argi < pst.incoming.size() &&
                pst.incoming[slot.argi] == original)
                pst.incoming[slot.argi] = cloned;
        }
        auto& dst = phi_incoming_by_value_[cloned];
        dst.insert(dst.end(), slots.begin(), slots.end());
        phi_incoming_by_value_.erase(phi_it);
    }
    reads_cache_.clear();
}

void Structurizer::build_phi_incoming_index() {
    if (phi_index_built_) return;
    phi_index_built_ = true;
    for (size_t i = 0; i < fn_.values.size(); ++i) {
        const Value& v = fn_.values[i];
        for (ValueId a : v.args) value_users_[a].push_back(ValueId(i));
        if (v.target != kNoValue) value_users_[v.target].push_back(ValueId(i));
    }
    for (const auto& blk : fn_.blocks) {
        if (blk.cond != kNoValue)
            stmt_uses_[blk.cond].push_back(StmtSlot{blk.id, 0, 3});
        if (blk.switch_value != kNoValue)
            stmt_uses_[blk.switch_value].push_back(StmtSlot{blk.id, 0, 4});
        for (size_t si = 0; si < blk.stmts.size(); ++si) {
            const SsaStmt& st = blk.stmts[si];
            if (st.value != kNoValue)
                stmt_uses_[st.value].push_back(StmtSlot{blk.id, si, 0});
            if (st.addr != kNoValue)
                stmt_uses_[st.addr].push_back(StmtSlot{blk.id, si, 1});
            if (st.ret)
                stmt_uses_[*st.ret].push_back(StmtSlot{blk.id, si, 2});
        }
    }
    for (const auto& dst : fn_.blocks)
        for (size_t si = 0; si < dst.stmts.size(); ++si) {
            const SsaStmt& st = dst.stmts[si];
            if (st.kind != SsaStmt::Kind::Phi) continue;
            for (size_t argi = 0; argi < st.incoming.size() &&
                                  argi < dst.preds.size(); ++argi) {
                const ValueId in = st.incoming[argi];
                if (in == kNoValue) continue;
                for (uint32_t cell : reads_of(in))
                    phi_incoming_index_[cell].push_back(
                        PhiSlot{dst.id, si, argi, in});
                phi_incoming_by_value_[in].push_back(
                    PhiSlot{dst.id, si, argi, in});
            }
        }
}

void Structurizer::emit_recorded_parks(uint32_t b, size_t si,
                                       std::vector<StmtPtr>& into) {
    for (size_t i = 0; i < block_parks_.size(); ++i) {
        const BlockPark& park = block_parks_[i];
        if (park.block != b || park.stmt_index != si) continue;
        if (!emitted_block_parks_.insert(i).second) continue;
        auto s = Stmt::make(Stmt::Kind::Def);
        s->var = park.temp;
        s->value = park.value;
        s->width = park.width;
        stamp(*s, b);
        into.push_back(std::move(s));
    }
}

void Structurizer::park_before_def(uint32_t b, size_t si, const SsaStmt& def,
                                   std::vector<StmtPtr>& into) {
    const uint32_t v = def.var;
    if (v >= fn_.vars.size()) return;
    build_phi_incoming_index();

    auto record_park = [&](uint32_t temp_id, ValueId value, uint8_t width) {
        block_parks_.push_back(BlockPark{b, si, temp_id, value, width});
        emitted_block_parks_.insert(block_parks_.size() - 1);
        auto park = Stmt::make(Stmt::Kind::Def);
        park->var = temp_id;
        park->value = value;
        park->width = width;
        stamp(*park, b);
        into.push_back(std::move(park));
    };

    // (1) Phi incoming values on edges whose predecessor is dominated
    // by this block (so the park Def has certainly run when the edge
    // copy reads the temporary), whose value reads cell v. A leaf
    // read parks the cell; a pure compound value parks the whole
    // expression, but only when no other cell it reads is overwritten
    // earlier in this block (parking then would already be too late
    // for that cell, and the value must be left as is rather than
    // silently changed).
    std::set<uint32_t> overwritten_before;
    for (size_t j = 0; j < si && j < fn_.blocks[b].stmts.size(); ++j)
        if (fn_.blocks[b].stmts[j].kind == SsaStmt::Kind::Def)
            overwritten_before.insert(fn_.blocks[b].stmts[j].var);

    auto index_it = phi_incoming_index_.find(v);
    if (index_it != phi_incoming_index_.end()) {
        // Copy: parking appends phi stmts to destination blocks.
        const std::vector<PhiSlot> slots = index_it->second;
        for (const PhiSlot& hit : slots) {
            if (hit.block >= fn_.blocks.size()) continue;
            SsaBlock& dst = fn_.blocks[hit.block];
            if (hit.stmt >= dst.stmts.size()) continue;
            SsaStmt& st = dst.stmts[hit.stmt];
            if (st.kind != SsaStmt::Kind::Phi || st.var == v) continue;
            if (parked_temps_.count(st.var) || cycle_temps_.count(st.var))
                continue;  // a park phi itself: its park Def already ran
            if (hit.argi >= st.incoming.size() ||
                st.incoming[hit.argi] != hit.in)
                continue;  // already rewritten by an earlier park
            if (hit.in == def.value) continue;
            const uint32_t pred = dst.preds[hit.argi];
            if (pred >= fn_.cfg.dom.size()) continue;
            const auto& doms = fn_.cfg.dom[pred];
            if (std::find(doms.begin(), doms.end(), b) == doms.end())
                continue;
            // Leaf reads only: parking a compound expression makes
            // codegen materialise the park Def at function entry
            // (measured fx_while_rotated clang -O2: phi_swap temps
            // assigned from uninitialised cells before the loop),
            // which is worse than the lost copy. Compound stale uses
            // in the same block are handled by cloning below, where
            // the park itself stays a leaf copy.
            if (hit.in >= fn_.values.size()) continue;
            const Value& in_val = fn_.values[hit.in];
            if (!((in_val.op == Op::Var || in_val.op == Op::Phi ||
                   in_val.op == Op::Reg) &&
                  uint32_t(in_val.extra) == v))
                continue;
            const std::set<uint32_t> reads = reads_of(hit.in);
            if (!reads.count(v)) continue;
            bool too_late = false;
            for (uint32_t cell : reads)
                if (cell != v && overwritten_before.count(cell))
                    too_late = true;
            if (too_late || !value_pure(hit.in)) continue;
            const uint8_t width = def.width ? def.width : 8;
            const uint32_t temp_id = make_park_temp(width);
            const ValueId phi_id = register_park_phi(
                hit.block, int(hit.argi), temp_id, hit.in, width);
            fn_.blocks[hit.block].stmts[hit.stmt].incoming[hit.argi] =
                phi_id;
            parked_temps_.insert(temp_id);
            record_park(temp_id, hit.in, width);
        }
    }

    // (2) Later uses in this same block (statement values, store
    // address/value, return value, block condition/switch value)
    // whose value was defined before this Def and reads cell v at a
    // leaf. Park the old cell once and clone those uses to read the
    // temporary. A use whose value is defined at/after this Def reads
    // the new cell legitimately and is left alone.
    // Identify stale uses by (stmt index, field), not by pointer:
    // registering the park phi appends a statement to this block and
    // may reallocate the statement vector.
    struct UseRef { size_t stmt; int field; };  // field: 0 value 1 addr 2 ret 3 cond 4 switch
    std::vector<UseRef> uses;
    {
        const SsaBlock& blk = fn_.blocks[b];
        for (size_t j = si + 1; j < blk.stmts.size(); ++j) {
            const SsaStmt& st = blk.stmts[j];
            if (st.kind == SsaStmt::Kind::Def ||
                st.kind == SsaStmt::Kind::Store)
                uses.push_back(UseRef{j, 0});
            if (st.kind == SsaStmt::Kind::Store) uses.push_back(UseRef{j, 1});
            if (st.kind == SsaStmt::Kind::Ret && st.ret)
                uses.push_back(UseRef{j, 2});
        }
    }
    uses.push_back(UseRef{0, 3});
    uses.push_back(UseRef{0, 4});
    auto use_value = [&](const UseRef& u) -> ValueId {
        const SsaBlock& blk = fn_.blocks[b];
        switch (u.field) {
            case 0: return blk.stmts[u.stmt].value;
            case 1: return blk.stmts[u.stmt].addr;
            case 2: return blk.stmts[u.stmt].ret.value_or(kNoValue);
            case 3: return blk.cond;
            default: return blk.switch_value;
        }
    };
    std::vector<UseRef> stale;
    // Only register/temp cells, and only uses whose value is defined
    // in this block (or this block's condition): a leaf read of a
    // stack/global cell, or a value defined elsewhere, may denote a
    // different reaching definition at other use sites, and cloning
    // plus global replacement then changes those sites (measured
    // fx_phi_rot16 clang -O0 regression). A value defined in this
    // block is one specific computation; all its uses mean it.
    const bool cell_ok =
        fn_.vars[v].storage == Var::Storage::Register;
    for (const UseRef& u : uses) {
        if (!cell_ok) break;
        const ValueId id = use_value(u);
        if (id == kNoValue || id == def.value) continue;
        if (u.field < 3) {
            auto dp = value_def_pos_.find(id);
            if (dp == value_def_pos_.end() || dp->second.first != b)
                continue;
        }
        if (!leaf_reads(id, b, si).count(v)) continue;
        // A leaf Var/Phi/Reg read of v always denotes the value v
        // held on entry to the block (or the phi value): a read of
        // the new v after this Def would use this Def's value node
        // directly, not a leaf. So every later leaf read is stale,
        // whenever the containing value node was defined (measured
        // fx_while_rotated: the select defining tmp64 sits after
        // `r_rcx = tmp34 + 7` but its parity leaf is the old r_rcx).
        stale.push_back(u);
    }
    if (binoryx_env::get("BINORYX_DEBUG_CFG"))
        fprintf(stderr, "CFG park2 %s b%u si%zu var%u stale%zu\n",
                fn_.name.c_str(), b, si, v, stale.size());
    if (!stale.empty()) {
        const uint8_t width = def.width ? def.width : 8;
        const uint32_t temp_id = make_park_temp(width);
        // Leaf read of the old cell, as the park Def's value.
        Value leaf;
        leaf.op = Op::Var;
        leaf.width = width;
        leaf.extra = v;
        const ValueId leaf_id = fn_.add_value(leaf);
        const ValueId phi_id =
            register_park_phi(b, -1, temp_id, kNoValue, width);
        parked_temps_.insert(temp_id);
        record_park(temp_id, leaf_id, width);
        std::map<ValueId, ValueId> memo;
        for (const UseRef& u : stale) {
            const ValueId original = use_value(u);
            const ValueId cloned =
                clone_replacing(original, v, phi_id, memo, 0);
            if (cloned != original) {
                // The clone is the same SSA value with the stale leaf
                // repaired; other uses of the original (phi incoming
                // slots on successor edges) must follow it, or
                // codegen materialises the now-undefined original at
                // the edge-copy site and reads that materialisation
                // on paths where it was never assigned (measured
                // fx_while_rotated: ast_mat_120 assigned only in the
                // break arm, read by the loop-back test).
                if (u.field == 0 &&
                    fn_.blocks[b].stmts[u.stmt].kind ==
                        SsaStmt::Kind::Def) {
                    value_var_[cloned] = fn_.blocks[b].stmts[u.stmt].var;
                    value_def_pos_[cloned] = {b, u.stmt};
                }
                replace_value_everywhere(original, cloned);
            }
            SsaBlock& blk = fn_.blocks[b];
            switch (u.field) {
                case 0: blk.stmts[u.stmt].value = cloned; break;
                case 1: blk.stmts[u.stmt].addr = cloned; break;
                case 2: blk.stmts[u.stmt].ret = cloned; break;
                case 3: blk.cond = cloned; break;
                default: blk.switch_value = cloned; break;
            }
        }
        reads_cache_.clear();
    }
}

void Structurizer::emit_block(uint32_t b, std::vector<StmtPtr>& into) {
    if (emitted_[b]) return;
    emitted_[b] = true;
    auto label = Stmt::make(Stmt::Kind::Label);
    label->label = b;
    stamp(*label, b);
    into.push_back(std::move(label));
    const size_t stmt_count = fn_.blocks[b].stmts.size();
    for (size_t si = 0; si < stmt_count; ++si) {
        const SsaStmt st = fn_.blocks[b].stmts[si];
        switch (st.kind) {
            case SsaStmt::Kind::Def: {
                // Parks recorded by a previous (discarded) tree first,
                // then any park this Def newly requires.
                emit_recorded_parks(b, si, into);
                park_before_def(b, si, st, into);
                auto s = Stmt::make(Stmt::Kind::Def);
                s->var = st.var;
                s->value = st.value;
                s->width = st.width;
                stamp(*s, b);
                into.push_back(std::move(s));
                break;
            }
            case SsaStmt::Kind::Store: {
                auto s = Stmt::make(Stmt::Kind::Store);
                s->addr = st.addr;
                s->store_value = st.value;
                s->width = st.width;
                stamp(*s, b);
                into.push_back(std::move(s));
                break;
            }
            case SsaStmt::Kind::Ret: {
                auto s = Stmt::make(Stmt::Kind::Return);
                s->has_return = st.ret.has_value();
                s->ret = st.ret.value_or(kNoValue);
                stamp(*s, b);
                into.push_back(std::move(s));
                break;
            }
            case SsaStmt::Kind::Phi:
            case SsaStmt::Kind::Nop: break;
        }
    }
}

std::set<uint32_t> Structurizer::reads_of(ValueId v) const {
    // Variables the expansion of v may read: live-in/phi/register reads in
    // the tree, plus the defining variable of every sub-value (the code
    // generator may render a materialised sub-value by its variable name).
    auto cached = reads_cache_.find(v);
    if (cached != reads_cache_.end()) return cached->second;
    std::set<uint32_t> out;
    std::set<ValueId> seen;
    std::vector<ValueId> work{v};
    while (!work.empty()) {
        const ValueId cur = work.back();
        work.pop_back();
        if (cur == kNoValue || cur >= fn_.values.size()) continue;
        if (!seen.insert(cur).second) continue;
        const Value& val = fn_.values[cur];
        if (val.op == Op::Var || val.op == Op::Phi || val.op == Op::Reg)
            out.insert(uint32_t(val.extra));
        auto it = value_var_.find(cur);
        if (it != value_var_.end()) out.insert(it->second);
        for (ValueId a : val.args) work.push_back(a);
        if (val.target != kNoValue) work.push_back(val.target);
    }
    reads_cache_[v] = out;
    return out;
}

std::vector<Structurizer::Copy> Structurizer::edge_copies(uint32_t from,
                                                          uint32_t to) const {
    std::vector<Copy> copies;
    if (to == kNoBlock || to >= fn_.blocks.size()) return copies;
    if (from == kNoBlock || from >= fn_.blocks.size()) return copies;
    const SsaBlock& dst = fn_.blocks[to];
    auto pos = std::find(dst.preds.begin(), dst.preds.end(), from);
    if (pos == dst.preds.end()) return copies;
    const size_t argi = size_t(pos - dst.preds.begin());
    // A block that already assigned the variable its outgoing value does
    // not need a second copy on the edge.
    std::map<uint32_t, ValueId> last_def;
    for (const auto& s : fn_.blocks[from].stmts)
        if (s.kind == SsaStmt::Kind::Def) last_def[s.var] = s.value;
    for (const auto& st : dst.stmts) {
        if (st.kind != SsaStmt::Kind::Phi) continue;
        if (parked_temps_.count(st.var)) continue;
        // A phi that constant/copy propagation simplified away (its
        // value node is no longer a Phi) needs no edge copy when the
        // phi variable itself is never read by name: users read the
        // constant / immutable variable directly. Stack/global cells
        // are excluded: they can be read through memory.
        if (st.value < fn_.values.size() &&
            fn_.values[st.value].op != Op::Phi &&
            !read_vars_.count(st.var) && st.var < fn_.vars.size() &&
            (fn_.vars[st.var].storage == Var::Storage::Register ||
             fn_.vars[st.var].storage == Var::Storage::Temp))
            continue;
        if (argi >= st.incoming.size()) continue;
        const ValueId v = st.incoming[argi];
        if (v == kNoValue) continue;
        auto ld = last_def.find(st.var);
        if (ld != last_def.end() && ld->second == v) continue;
        // Self copy: the phi value already lives in this variable.
        if (v < fn_.values.size()) {
            const Value& val = fn_.values[v];
            if ((val.op == Op::Var || val.op == Op::Phi || val.op == Op::Reg) &&
                uint32_t(val.extra) == st.var)
                continue;
        }
        copies.push_back(Copy{st.var, v, st.width});
    }
    return copies;
}

void Structurizer::emit_copies(std::vector<Copy> copies, std::vector<StmtPtr>& into,
                               uint32_t from, uint32_t to) {
    const uint32_t origin_block = from;
    if (copies.empty()) return;
    // Standard parallel-copy sequentialisation (SSA destruction):
    // copy i must run before copy j when i reads the variable j
    // writes (i needs the old value). Emit in topological order of
    // that precedence graph; when the remaining graph is stuck it
    // contains a true cycle (swap/rotation), which is broken by
    // parking exactly one cycle member's source in a fresh phi_swap
    // temporary. One temporary per cycle, at most n parks, so this
    // always terminates in O(n^2) precedence work -- the earlier
    // re-parking loop could add a fresh variable per iteration on a
    // dense graph (measured ~5.9 GB OOM on /bin/cat and /bin/ls).
    //
    // A cycle-park temporary is a fresh variable whose only writer is
    // its own edge copy, so on re-emission of the same edge (flat
    // goto fallback discards the structured tree) its copy is
    // writer-before-reader, not reader-before-writer: the graph is
    // then acyclic and no second park of an unassigned temporary
    // happens.
    const size_t n = copies.size();
    std::vector<std::set<uint32_t>> reads(n);
    for (size_t i = 0; i < n; ++i) reads[i] = reads_of(copies[i].value);

    auto emit_one = [&](size_t i) {
        auto s = Stmt::make(Stmt::Kind::Def);
        s->var = copies[i].var;
        s->value = copies[i].value;
        s->width = copies[i].width;
        stamp(*s, origin_block);
        into.push_back(std::move(s));
    };

    // Precedence matrix, rebuilt after each park (parks <= n, and a
    // park only rewrites one copy's read set). For very large copy
    // sets the quadratic matrix is still bounded by parking every
    // source first, which is trivially a correct parallel copy.
    if (n > 256) {
        std::vector<Copy> parked_copies;
        for (size_t i = 0; i < n; ++i) {
            const uint8_t width = copies[i].width ? copies[i].width : 8;
            const uint32_t temp_id = make_park_temp(width);
            cycle_temps_.insert(temp_id);
            const ValueId phi_id = register_park_phi(
                to, -1, temp_id, copies[i].value, width);
            // Point the destination phi's incoming slot at the temp
            // so codegen keeps both Defs (see register_park_phi).
            if (to < fn_.blocks.size()) {
                SsaBlock& dst = fn_.blocks[to];
                const auto pit =
                    std::find(dst.preds.begin(), dst.preds.end(), from);
                if (pit != dst.preds.end()) {
                    const size_t argi = size_t(pit - dst.preds.begin());
                    // register_park_phi appended with no incoming;
                    // fill this edge's slot now.
                    for (auto& st : dst.stmts)
                        if (st.kind == SsaStmt::Kind::Phi &&
                            st.var == temp_id && argi < st.incoming.size())
                            st.incoming[argi] = copies[i].value;
                    for (auto& st : dst.stmts)
                        if (st.kind == SsaStmt::Kind::Phi &&
                            st.var == copies[i].var &&
                            argi < st.incoming.size() &&
                            st.incoming[argi] == copies[i].value) {
                            st.incoming[argi] = phi_id;
                            break;
                        }
                }
            }
            auto park = Stmt::make(Stmt::Kind::Def);
            park->var = temp_id;
            park->value = copies[i].value;
            park->width = copies[i].width;
            stamp(*park, origin_block);
            into.push_back(std::move(park));
            parked_copies.push_back(Copy{copies[i].var, phi_id, copies[i].width});
        }
        for (const Copy& c : parked_copies) {
            auto s = Stmt::make(Stmt::Kind::Def);
            s->var = c.var;
            s->value = c.value;
            s->width = c.width;
            stamp(*s, origin_block);
            into.push_back(std::move(s));
        }
        return;
    }

    std::vector<bool> done(n, false);
    std::vector<bool> parked_copy(n, false);
    size_t emitted_count = 0;
    size_t parks = 0;
    while (emitted_count < n) {
        // before[i][j]: copy i must be emitted before copy j.
        std::vector<std::vector<bool>> before(n, std::vector<bool>(n, false));
        for (size_t i = 0; i < n; ++i) {
            if (done[i]) continue;
            for (size_t j = 0; j < n; ++j) {
                if (i == j || done[j]) continue;
                if (!reads[i].count(copies[j].var)) continue;
                if (cycle_temps_.count(copies[j].var))
                    before[j][i] = true;  // fresh temp: writer first
                else
                    before[i][j] = true;  // i needs old copies[j].var
            }
        }
        bool progress = false;
        for (size_t i = 0; i < n; ++i) {
            if (done[i]) continue;
            bool blocked = false;
            for (size_t k = 0; k < n; ++k)
                if (k != i && !done[k] && before[k][i]) blocked = true;
            if (blocked) continue;
            done[i] = true;
            ++emitted_count;
            progress = true;
            emit_one(i);
            break;  // precedence changed; recompute for determinism
        }
        if (progress) continue;

        // Stuck: the remaining copies contain a cycle. Park one
        // member's source. No already-emitted copy overwrote a cell
        // the parked source reads (such a copy had this copy as a
        // predecessor), so evaluating the source now is exact.
        // Pick a genuine cycle member: its destination is read by
        // another remaining copy AND it reads another remaining
        // copy's destination. Picking merely a blocked copy (one
        // whose source was already parked, waiting on the cycle)
        // re-parks it forever (measured fx_phi_nested_swap gcc -O2:
        // parks exhausted on copy0 while the r_r8/r_rcx cycle stayed).
        size_t pick = n;
        for (size_t i = 0; i < n && pick == n; ++i) {
            if (done[i] || parked_copy[i]) continue;
            if (cycle_temps_.count(copies[i].var)) continue;
            bool dst_read = false, reads_dst = false;
            for (size_t k = 0; k < n; ++k) {
                if (k == i || done[k]) continue;
                if (reads[k].count(copies[i].var)) dst_read = true;
                if (reads[i].count(copies[k].var)) reads_dst = true;
            }
            if (dst_read && reads_dst) pick = i;
        }
        if (pick == n || parks >= n) {
            // Unreachable in a correct precedence graph; emit the
            // rest in list order rather than loop forever, and say so.
            out_.complete = false;
            if (out_.note.empty())
                out_.note = "phi parallel copy could not be sequentialised";
            if (binoryx_env::get("BINORYX_DEBUG_CFG")) {
                fprintf(stderr, "CFG %s: parallel copy stuck from %u to %u parks%zu pick%zu\n",
                        fn_.name.c_str(), from, to, parks, pick);
                for (size_t i = 0; i < n; ++i) {
                    fprintf(stderr, "  copy%zu dst%u(%s) done%d reads",
                            i, copies[i].var,
                            copies[i].var < fn_.vars.size()
                                ? fn_.vars[copies[i].var].name.c_str() : "?",
                            int(done[i]));
                    for (uint32_t r : reads[i]) fprintf(stderr, " %u", r);
                    fprintf(stderr, "\n");
                }
            }
            for (size_t i = 0; i < n; ++i)
                if (!done[i]) {
                    done[i] = true;
                    ++emitted_count;
                    emit_one(i);
                }
            break;
        }
        ++parks;
        parked_copy[pick] = true;
        const uint8_t width = copies[pick].width ? copies[pick].width : 8;
        const uint32_t temp_id = make_park_temp(width);
        cycle_temps_.insert(temp_id);
        ValueId read_id;
        if (to < fn_.blocks.size()) {
            SsaBlock& dst = fn_.blocks[to];
            const auto pit =
                std::find(dst.preds.begin(), dst.preds.end(), from);
            const int argi = pit == dst.preds.end()
                                 ? -1
                                 : int(pit - dst.preds.begin());
            read_id = register_park_phi(to, argi, temp_id,
                                        copies[pick].value, width);
            if (argi >= 0) {
                SsaBlock& dst2 = fn_.blocks[to];
                for (auto& st : dst2.stmts) {
                    if (st.kind == SsaStmt::Kind::Phi &&
                        st.var == copies[pick].var &&
                        size_t(argi) < st.incoming.size() &&
                        st.incoming[size_t(argi)] == copies[pick].value) {
                        st.incoming[size_t(argi)] = read_id;
                        break;
                    }
                }
            }
        } else {
            read_id = register_park_phi(to, -1, temp_id,
                                        copies[pick].value, width);
        }
        auto park = Stmt::make(Stmt::Kind::Def);
        park->var = temp_id;
        park->value = copies[pick].value;
        park->width = copies[pick].width;
        stamp(*park, origin_block);
        into.push_back(std::move(park));
        copies[pick].value = read_id;
        reads[pick] = {temp_id};
        if (binoryx_env::get("BINORYX_DEBUG_CFG"))
            fprintf(stderr, "CFG %s: phi copy cycle parked in temp\n",
                    fn_.name.c_str());
    }
}

uint32_t Structurizer::structure_loop(uint32_t h, uint32_t stop, int depth,
                                      std::vector<StmtPtr>& out) {
    const size_t loop_idx = header_index_[h];
    const LoopInfo& li = loops_[loop_idx];
    const SsaBlock& hb = fn_.blocks[h];
    emitted_[h] = true;

    const bool header_has_work = [&] {
        for (const auto& st : hb.stmts)
            if (st.kind == SsaStmt::Kind::Def || st.kind == SsaStmt::Kind::Store)
                return true;
        return false;
    }();

    // Clean single-exit test in the header -> while (cond).
    uint32_t inside = kNoBlock;
    bool clean_while = false;
    bool negate = false;
    if (hb.term == TermKind::CondJump && hb.cond != kNoValue && !header_has_work &&
        li.exits.size() == 1 && hb.succs.size() == 2) {
        for (uint32_t s : hb.succs) {
            if (li.body.count(s) && s != h) inside = s;
        }
        const uint32_t exit_b = li.primary_exit;
        const bool succs_ok =
            inside != kNoBlock &&
            ((hb.target == inside && hb.fallthrough == exit_b) ||
             (hb.target == exit_b && hb.fallthrough == inside));
        // Header->exit phi copies must run only on the exit edge; with
        // copies present the general form places them correctly.
        if (succs_ok && edge_copies(h, exit_b).empty()) {
            clean_while = true;
            negate = (hb.target == exit_b);
        }
    }

    // Clean self-loop -> do { } while (cond), only when no edge copies
    // would be misplaced by the form.
    bool clean_do = false;
    if (!clean_while && hb.term == TermKind::CondJump && hb.cond != kNoValue &&
        li.body.size() == 1 && li.exits.size() == 1 && hb.target == h &&
        hb.fallthrough == li.primary_exit && edge_copies(h, h).empty() &&
        edge_copies(h, li.primary_exit).empty()) {
        clean_do = true;
    }

    auto loop = Stmt::make(Stmt::Kind::Loop);
    stamp(*loop, h);
    if (clean_while || clean_do) {
        // Label before the loop so a goto to the header from a nested
        // loop re-enters the loop (and re-tests a while condition)
        // faithfully. Pruned later when unused. The general form needs
        // no such label: the header block's own label sits at the top
        // of the while (1) body.
        auto label = Stmt::make(Stmt::Kind::Label);
        label->label = h;
        stamp(*label, h);
        out.push_back(std::move(label));
    }
    if (clean_do) {
        std::vector<StmtPtr> body;
        emitted_[h] = false;  // emit_block marks it again
        emit_block(h, body);
        // The pre-loop label replaces the block label (no duplicates).
        body.erase(std::remove_if(body.begin(), body.end(),
                                  [&](const StmtPtr& s) {
                                      return s && s->kind == Stmt::Kind::Label &&
                                             s->label == h;
                                  }),
                   body.end());
        loop->is_do_while = true;
        loop->cond = hb.cond;
        loop->body = std::move(body);
        out.push_back(std::move(loop));
        return li.primary_exit;
    }

    constructs_.push_back(Construct{loop_idx, false});
    outer_stops_.push_back(stop);
    if (clean_while) {
        loop->cond = hb.cond;
        loop->negate = negate;
        loop->is_do_while = false;
        loop->body = region(inside, h, depth + 1);
    } else {
        // General form: the header block is structured plainly inside
        // while (1). Its exit arm becomes break/goto, a jump back to the
        // header becomes continue, and no arm is dropped.
        loop->infinite = true;
        active_headers_.insert(h);
        emitted_[h] = false;  // region emits it as a plain block
        loop->body = region(h, h, depth + 1, /*force_entry=*/true);
        active_headers_.erase(h);
        emitted_[h] = true;
    }
    outer_stops_.pop_back();
    constructs_.pop_back();

    if (li.exits.empty()) {
        // No exit edge at all: the loop only leaves via return/goto from
        // inside, or never. Say so instead of printing a fallthrough.
        out.push_back(std::move(loop));
        out_.complete = false;
        if (out_.note.empty())
            out_.note = "loop has no exit edge (possible infinite loop)";
        return kDone;
    }

    // Pending exits: every exit except the primary (break target) and
    // except the enclosing follow block gets its own labelled region
    // after the loop, so each exit keeps its continuation.
    std::vector<uint32_t> pending;
    for (uint32_t e : li.exits) {
        if (e == li.primary_exit || e == stop) continue;
        if (e < emitted_.size() && emitted_[e]) continue;
        pending.push_back(e);
    }
    out.push_back(std::move(loop));
    if (pending.empty()) return li.primary_exit;

    outer_stops_.push_back(stop);
    {
        std::vector<StmtPtr> primary_body = region(li.primary_exit, kNoBlock, depth + 1);
        if (may_fallthrough(primary_body)) emit_transfer_to(stop, kNoBlock, primary_body);
        for (auto& s : primary_body) out.push_back(std::move(s));
    }
    for (uint32_t e : pending) {
        if (emitted_[e]) continue;
        std::vector<StmtPtr> body = region(e, kNoBlock, depth + 1);
        if (may_fallthrough(body)) emit_transfer_to(stop, kNoBlock, body);
        for (auto& s : body) out.push_back(std::move(s));
    }
    outer_stops_.pop_back();
    return kDone;
}

std::vector<StmtPtr> Structurizer::region(uint32_t entry, uint32_t stop, int depth,
                                          bool force_entry) {
    std::vector<StmtPtr> out;
    if (depth > 64 || guard_++ > 40000) {
        out_.complete = false;
        guard_hit_ = true;
        out_.note = "control-flow structuring exceeded its budget";
        return out;
    }
    uint32_t b = entry;
    bool first = true;
    while (b != kNoBlock && b < fn_.blocks.size()) {
        if (b == stop && !(first && force_entry)) return out;
        const bool forced = first && force_entry;
        first = false;
        if (!forced) {

        // Reached by reconvergence (join block / nested loop exit), not
        // by an explicit edge: transfer out of the innermost loop or to
        // an enclosing follow block instead of falling into it here.
        {
            bool switch_inside = false;
            const LoopInfo* inner = innermost_loop(&switch_inside);
            if (inner && b == inner->header) {
                emit_transfer(Flow::Continue, b, out);
                return out;
            }
            if (inner && inner->exits.count(b)) {
                if (b == inner->primary_exit && !switch_inside)
                    emit_transfer(Flow::Break, b, out);
                else
                    emit_transfer(Flow::Goto, b, out);
                return out;
            }
            bool outer = false;
            for (uint32_t s : outer_stops_)
                if (b == s) outer = true;
            if (outer && b != stop) {
                emit_transfer(Flow::Goto, b, out);
                return out;
            }
        }
        }

        if (emitted_[b]) {
            emit_transfer(Flow::Goto, b, out);
            return out;
        }

        // Loop header?
        auto hit = header_index_.find(b);
        if (hit != header_index_.end() && !active_headers_.count(b)) {
            bool already_inside = false;
            for (const auto& c : constructs_)
                if (!c.is_switch && loops_[c.loop].header == b) already_inside = true;
            if (!already_inside) {
                const uint32_t next = structure_loop(b, stop, depth, out);
                if (next == kDone) return out;
                b = next;
                continue;
            }
        }

        // Straight-line block.
        emit_block(b, out);
        const SsaBlock& sb = fn_.blocks[b];
        switch (sb.term) {
            case TermKind::Return:
                return out;
            case TermKind::Fallthrough:
            case TermKind::Jump: {
                const uint32_t target =
                    sb.term == TermKind::Jump ? sb.target : sb.fallthrough;
                if (target == kNoBlock || target >= fn_.blocks.size()) {
                    out_.complete = false;
                    if (out_.note.empty())
                        out_.note = "jump target outside the function";
                    return out;
                }
                const Flow f = classify(target, stop);
                emit_edge_copies(b, target, out);
                if (f == Flow::Stop) return out;
                if (f != Flow::Normal) {
                    emit_transfer(f, target, out);
                    return out;
                }
                b = target;
                continue;
            }
            case TermKind::CondJump: {
                uint32_t t_target = sb.target;
                uint32_t t_fall = sb.fallthrough;
                // Both arms to the same block (link_blocks deduplicates
                // the successor): an unconditional transfer.
                if (t_fall == kNoBlock && sb.succs.size() == 1) t_fall = t_target;
                if (t_target == kNoBlock && sb.succs.size() == 1) t_target = t_fall;
                if (t_target == t_fall) {
                    if (t_target == kNoBlock || t_target >= fn_.blocks.size()) {
                        out_.complete = false;
                        if (out_.note.empty())
                            out_.note = "conditional jump target outside the function";
                        return out;
                    }
                    const Flow f = classify(t_target, stop);
                    emit_edge_copies(b, t_target, out);
                    if (f == Flow::Stop) return out;
                    if (f != Flow::Normal) {
                        emit_transfer(f, t_target, out);
                        return out;
                    }
                    b = t_target;
                    continue;
                }
                const Flow ft = classify(t_target, stop);
                const Flow ff = classify(t_fall, stop);

                auto arm_body = [&](uint32_t target, Flow f) {
                    std::vector<StmtPtr> body;
                    emit_edge_copies(b, target, body);
                    if (f == Flow::Continue || f == Flow::Break || f == Flow::Goto)
                        emit_transfer(f, target, body);
                    return body;
                };

                if (ft == Flow::Normal && ff == Flow::Normal) {
                    // Two-way branch that reconverges at the immediate
                    // post-dominator.
                    const int32_t join = b < fn_.cfg.ipdom.size() ? fn_.cfg.ipdom[b] : -1;
                    const bool has_join =
                        join >= 0 && size_t(join) < fn_.blocks.size();
                    const uint32_t join_block = has_join ? uint32_t(join) : kNoBlock;
                    outer_stops_.push_back(stop);
                    std::vector<StmtPtr> then_body;
                    emit_edge_copies(b, t_target, then_body);
                    for (auto& s : region(t_target, join_block, depth + 1))
                        then_body.push_back(std::move(s));
                    std::vector<StmtPtr> else_body;
                    emit_edge_copies(b, t_fall, else_body);
                    for (auto& s : region(t_fall, join_block, depth + 1))
                        else_body.push_back(std::move(s));
                    outer_stops_.pop_back();
                    if (then_body.empty() && else_body.empty()) {
                        if (!has_join) return out;
                        b = join_block;
                        continue;
                    }
                    auto s = Stmt::make(Stmt::Kind::If);
                stamp(*s, b);
                    s->cond = sb.cond;
                    s->cond_is_imm = sb.cond_is_imm;
                    s->cond_imm = sb.cond_imm;
                    s->body = std::move(then_body);
                    s->else_body = std::move(else_body);
                    if (s->body.empty()) {
                        std::swap(s->body, s->else_body);
                        if (s->cond_is_imm)
                            s->cond_imm = s->cond_imm ? 0 : 1;
                        else
                            s->negate = true;
                    }
                    out.push_back(std::move(s));
                    if (!has_join) return out;
                    b = join_block;
                    continue;
                }

                if (ft == Flow::Stop && ff == Flow::Normal) {
                    outer_stops_.push_back(stop);
                    std::vector<StmtPtr> else_body;
                    emit_edge_copies(b, t_fall, else_body);
                    for (auto& s : region(t_fall, stop, depth + 1))
                        else_body.push_back(std::move(s));
                    outer_stops_.pop_back();
                    auto s = Stmt::make(Stmt::Kind::If);
                stamp(*s, b);
                    s->cond = sb.cond;
                    s->cond_is_imm = sb.cond_is_imm;
                    s->cond_imm = sb.cond_imm;
                    s->body = arm_body(t_target, ft);
                    s->else_body = std::move(else_body);
                    if (!s->body.empty() || !s->else_body.empty())
                        out.push_back(std::move(s));
                    return out;
                }
                if (ff == Flow::Stop && ft == Flow::Normal) {
                    outer_stops_.push_back(stop);
                    std::vector<StmtPtr> then_body;
                    emit_edge_copies(b, t_target, then_body);
                    for (auto& s : region(t_target, stop, depth + 1))
                        then_body.push_back(std::move(s));
                    outer_stops_.pop_back();
                    auto s = Stmt::make(Stmt::Kind::If);
                stamp(*s, b);
                    s->cond = sb.cond;
                    s->cond_is_imm = sb.cond_is_imm;
                    s->cond_imm = sb.cond_imm;
                    s->body = std::move(then_body);
                    s->else_body = arm_body(t_fall, ff);
                    if (!s->body.empty() || !s->else_body.empty())
                        out.push_back(std::move(s));
                    return out;
                }

                if (ft != Flow::Normal && ff != Flow::Normal) {
                    auto s = Stmt::make(Stmt::Kind::If);
                stamp(*s, b);
                    s->cond = sb.cond;
                    s->cond_is_imm = sb.cond_is_imm;
                    s->cond_imm = sb.cond_imm;
                    s->body = arm_body(t_target, ft);
                    s->else_body = arm_body(t_fall, ff);
                    if (s->body.empty()) {
                        std::swap(s->body, s->else_body);
                        if (s->cond_is_imm)
                            s->cond_imm = s->cond_imm ? 0 : 1;
                        else
                            s->negate = true;
                    }
                    if (!s->body.empty() || !s->else_body.empty())
                        out.push_back(std::move(s));
                    return out;
                }

                // One transfer arm, one normal arm: guard the transfer,
                // then continue with the normal arm.
                auto s = Stmt::make(Stmt::Kind::If);
                stamp(*s, b);
                s->cond = sb.cond;
                s->cond_is_imm = sb.cond_is_imm;
                s->cond_imm = sb.cond_imm;
                if (ft != Flow::Normal) {
                    s->body = arm_body(t_target, ft);
                    emit_edge_copies(b, t_fall, out);
                    out.push_back(std::move(s));
                    b = t_fall;
                } else {
                    s->negate = true;
                    s->body = arm_body(t_fall, ff);
                    emit_edge_copies(b, t_target, out);
                    out.push_back(std::move(s));
                    b = t_target;
                }
                continue;
            }
            case TermKind::IndirectJump: {
                auto c = Stmt::make(Stmt::Kind::Comment);
                stamp(*c, b);
                c->comment = "indirect branch not reconstructed";
                out.push_back(std::move(c));
                out_.complete = false;
                if (out_.note.empty()) out_.note = "indirect branch not reconstructed";
                return out;
            }
            case TermKind::Switch: {
                const int32_t join = b < fn_.cfg.ipdom.size() ? fn_.cfg.ipdom[b] : -1;
                const bool has_join = join >= 0 && size_t(join) < fn_.blocks.size();
                const uint32_t join_block = has_join ? uint32_t(join) : kNoBlock;

                // Group case values by target block. All labels of a
                // group are emitted consecutively with the body on the
                // last one, so an empty shared label can never fall
                // through into a different case's body.
                struct Group {
                    uint32_t target;
                    std::vector<uint64_t> values;
                    bool is_default = false;
                };
                std::vector<Group> groups;
                std::map<uint32_t, size_t> group_of;
                std::vector<std::pair<uint64_t, uint32_t>> cases = sb.switch_cases;
                std::sort(cases.begin(), cases.end());
                for (const auto& c : cases) {
                    auto it = group_of.find(c.second);
                    if (it == group_of.end()) {
                        group_of[c.second] = groups.size();
                        groups.push_back(Group{c.second, {}, false});
                        it = group_of.find(c.second);
                    }
                    groups[it->second].values.push_back(c.first);
                }
                const bool has_default = sb.switch_default != kNoBlock &&
                                         sb.switch_default < fn_.blocks.size();
                if (has_default) {
                    auto it = group_of.find(sb.switch_default);
                    if (it == group_of.end()) {
                        group_of[sb.switch_default] = groups.size();
                        groups.push_back(Group{sb.switch_default, {}, true});
                    } else {
                        groups[it->second].is_default = true;
                    }
                }
                // Order groups by smallest case value; a default-only
                // group goes last.
                std::stable_sort(groups.begin(), groups.end(),
                                 [](const Group& a, const Group& c) {
                                     const uint64_t av =
                                         a.values.empty() ? UINT64_MAX : a.values.front();
                                     const uint64_t cv =
                                         c.values.empty() ? UINT64_MAX : c.values.front();
                                     return av < cv;
                                 });

                auto s = Stmt::make(Stmt::Kind::Switch);
                stamp(*s, b);
                s->switch_value = sb.switch_value;
                constructs_.push_back(Construct{SIZE_MAX, true});
                outer_stops_.push_back(stop);
                for (const auto& g : groups) {
                    std::vector<StmtPtr> body;
                    emit_edge_copies(b, g.target, body);
                    for (auto& st : region(g.target, join_block, depth + 1))
                        body.push_back(std::move(st));
                    // A case that reconverges on the join must leave the
                    // switch explicitly — in particular an empty body
                    // (target == join, no copies) must not fall through
                    // into the next case.
                    if (may_fallthrough(body)) {
                        auto brk = Stmt::make(Stmt::Kind::Break);
                        stamp(*brk, g.target);
                        body.push_back(std::move(brk));
                    }
                    const size_t labels = g.values.size() + (g.is_default ? 1 : 0);
                    size_t emitted_labels = 0;
                    for (uint64_t v : g.values) {
                        Stmt::Case cs;
                        cs.value = int64_t(v);
                        cs.origin = origin_of(g.target);
                        if (++emitted_labels == labels) cs.body = std::move(body);
                        s->cases.push_back(std::move(cs));
                    }
                    if (g.is_default) {
                        Stmt::Case cs;
                        cs.is_default = true;
                        cs.origin = origin_of(g.target);
                        if (++emitted_labels == labels) cs.body = std::move(body);
                        s->cases.push_back(std::move(cs));
                    }
                }
                outer_stops_.pop_back();
                constructs_.pop_back();
                out.push_back(std::move(s));
                if (!has_join) return out;
                b = join_block;
                continue;
            }
        }
    }
    return out;
}

void Structurizer::collect_gotos(std::vector<StmtPtr>& body, std::set<uint32_t>& used) {
    for (auto& s : body) {
        if (!s) continue;
        if (s->kind == Stmt::Kind::Goto && s->label != kNoBlock) used.insert(s->label);
        collect_gotos(s->for_init, used);
        collect_gotos(s->body, used);
        collect_gotos(s->for_step, used);
        collect_gotos(s->else_body, used);
        for (auto& c : s->cases) collect_gotos(c.body, used);
    }
}

void Structurizer::prune_labels(std::vector<StmtPtr>& body,
                                const std::set<uint32_t>& used) {
    for (auto& s : body) {
        if (!s) continue;
        prune_labels(s->for_init, used);
        prune_labels(s->body, used);
        prune_labels(s->for_step, used);
        prune_labels(s->else_body, used);
        for (auto& c : s->cases) prune_labels(c.body, used);
    }
    body.erase(std::remove_if(body.begin(), body.end(),
                              [&](const StmtPtr& s) {
                                  return s && s->kind == Stmt::Kind::Label &&
                                         !used.count(s->label);
                              }),
               body.end());
}

namespace {
// ---------------------------------------------------------------------------
// AST cleanup post-pass (0.6.0): empty-arm ifs, constant conditions,
// head-break loops with an else arm, goto -> break/continue/fallthrough
// where the label is exactly where that transfer lands, dead code after
// a terminator, and duplication of small closed error tails (a label
// whose segment ends in Return) at their goto sites.
//
// Every rule is a local semantic identity on the structured tree:
//  * an arm holding only labels is empty; its labels move after the if
//    (a goto into the arm fell out of the if anyway);
//  * a constant condition keeps the taken arm, unless the untaken arm
//    holds a label some goto targets (that path bypasses the test);
//  * while (1) { if (c) break; else B; rest } == while (!c) { B; rest }
//    and the mirrored form, unless a used label at the loop head would
//    become a jump into the body past the test;
//  * goto L where L immediately follows the enclosing if/loop/switch
//    (or the goto itself) is fallthrough/break; goto to a loop-head
//    label from inside that loop is continue. Break/continue binding
//    follows C: a switch captures break but not continue, and only the
//    innermost loop captures either;
//  * statements after Return/Break/Continue/Goto in a sequence are
//    dead unless one holds a label a goto targets;
//  * duplicating a closed tail at a goto site executes exactly what
//    the jump executed (the segment ends in Return, holds no label,
//    and no break/continue bound outside it); the original is removed
//    only when no fallthrough path reaches it.
struct AstCleanup {
    const SsaFunction& fn;
    std::set<uint32_t> used;       // labels some goto targets
    std::set<uint32_t> read_vars;  // variables read by name in some value
    int changed = 0;
    size_t duplicated_stmts = 0;

    struct Ctx {
        std::set<uint32_t> break_labels;     // land after innermost loop/switch
        std::set<uint32_t> continue_labels;  // loop-head labels
    };

    static bool is_label(const StmtPtr& s) {
        return s && s->kind == Stmt::Kind::Label;
    }
    bool is_leaf_value(ValueId id) const {
        if (id == kNoValue || size_t(id) >= fn.values.size()) return false;
        const Value& v = fn.values[id];
        if (v.op == Op::Const || v.op == Op::Var || v.op == Op::Phi ||
            v.op == Op::Reg || v.op == Op::AddrOf)
            return true;
        return v.op == Op::Copy && v.args.size() == 1 &&
               is_leaf_value(v.args[0]);
    }
    // An arm is effectively empty when it holds only labels and leaf
    // copies that change nothing: a self-copy, a copy of the value the
    // variable already holds on every path reaching the if (the
    // preceding straight-line assignments in the same sequence), or a
    // copy into a register/temp variable nothing reads by name (the
    // dead edge copy of a simplified phi, which codegen would drop
    // and leave an empty arm in the output).
    // The cell a leaf value reads, or UINT32_MAX for const/address.
    uint32_t leaf_cell(ValueId id) const {
        std::set<ValueId> seen;
        while (id != kNoValue && size_t(id) < fn.values.size() &&
               seen.insert(id).second) {
            const Value& v = fn.values[id];
            if (v.op == Op::Var || v.op == Op::Phi || v.op == Op::Reg)
                return uint32_t(v.extra);
            if (v.op == Op::Copy && v.args.size() == 1) {
                id = v.args[0];
                continue;
            }
            break;
        }
        return UINT32_MAX;
    }
    bool arm_empty(const std::vector<StmtPtr>& v,
                   const std::map<uint32_t, ValueId>& preceding) const {
        for (const auto& s : v) {
            if (!s || s->kind == Stmt::Kind::Label) continue;
            if (s->kind != Stmt::Kind::Def || !is_leaf_value(s->value))
                return false;
            if (leaf_cell(s->value) == s->var) continue;
            auto it = preceding.find(s->var);
            if (it != preceding.end() && it->second == s->value)
                continue;
            if (!read_vars.count(s->var) && s->var < fn.vars.size() &&
                (fn.vars[s->var].storage == Var::Storage::Register ||
                 fn.vars[s->var].storage == Var::Storage::Temp))
                continue;
            return false;
        }
        return true;
    }
    // (take_labels below discards the dead leaf copies with the arm.)
    static std::vector<StmtPtr> take_labels(std::vector<StmtPtr>& v) {
        std::vector<StmtPtr> out;
        for (auto& s : v)
            if (is_label(s)) out.push_back(std::move(s));
        v.clear();
        return out;
    }
    static void collect_gotos(const std::vector<StmtPtr>& v,
                              std::set<uint32_t>& out) {
        for (const auto& s : v) {
            if (!s) continue;
            if (s->kind == Stmt::Kind::Goto) out.insert(s->label);
            collect_gotos(s->body, out);
            collect_gotos(s->else_body, out);
            for (const auto& c : s->cases) collect_gotos(c.body, out);
        }
    }
    static bool contains_used_label(const std::vector<StmtPtr>& v,
                                    const std::set<uint32_t>& used) {
        for (const auto& s : v) {
            if (!s) continue;
            if (s->kind == Stmt::Kind::Label && used.count(s->label))
                return true;
            if (contains_used_label(s->body, used) ||
                contains_used_label(s->else_body, used))
                return true;
            for (const auto& c : s->cases)
                if (contains_used_label(c.body, used)) return true;
        }
        return false;
    }
    // Break/continue bound to a construct outside `v` (not nested in a
    // loop/switch inside it). Continue inside a switch still binds the
    // enclosing loop, so it counts as outer-bound here.
    static bool contains_outer_transfer(const std::vector<StmtPtr>& v,
                                        int loop_depth, int switch_depth) {
        for (const auto& s : v) {
            if (!s) continue;
            if (s->kind == Stmt::Kind::Break &&
                loop_depth + switch_depth == 0)
                return true;
            if (s->kind == Stmt::Kind::Continue && loop_depth == 0)
                return true;
            const int ld = loop_depth + (s->kind == Stmt::Kind::Loop ? 1 : 0);
            const int sd =
                switch_depth + (s->kind == Stmt::Kind::Switch ? 1 : 0);
            if (contains_outer_transfer(s->body, ld, sd) ||
                contains_outer_transfer(s->else_body, ld, sd))
                return true;
            for (const auto& c : s->cases)
                if (contains_outer_transfer(c.body, ld, sd)) return true;
        }
        return false;
    }
    bool value_pure(ValueId id) const {
        std::set<ValueId> seen;
        std::vector<ValueId> work{id};
        while (!work.empty()) {
            const ValueId cur = work.back();
            work.pop_back();
            if (cur == kNoValue || size_t(cur) >= fn.values.size())
                return false;
            if (!seen.insert(cur).second) continue;
            const Value& v = fn.values[cur];
            if (v.op == Op::Load || v.op == Op::Call ||
                v.op == Op::Intrinsic)
                return false;
            if (v.op == Op::Phi || v.op == Op::Var || v.op == Op::Reg ||
                v.op == Op::Const || v.op == Op::AddrOf)
                continue;  // leaf read
            for (ValueId a : v.args) work.push_back(a);
            if (v.target != kNoValue) work.push_back(v.target);
        }
        return true;
    }
    bool cond_pure(const Stmt& s) const {
        return s.cond_is_imm ||
               (s.cond != kNoValue && value_pure(s.cond));
    }
    // The condition's value when it is a compile-time constant (an
    // immediate, or a value node constant/copy propagation folded).
    std::optional<bool> cond_const(const Stmt& s) const {
        if (s.cond_is_imm) return (s.cond_imm != 0) != s.negate;
        ValueId id = s.cond;
        std::set<ValueId> seen;
        while (id != kNoValue && size_t(id) < fn.values.size() &&
               seen.insert(id).second) {
            const Value& v = fn.values[id];
            if (v.op == Op::Const) {
                const uint64_t mask =
                    v.width >= 8 ? ~0ull : ((1ull << (v.width * 8)) - 1);
                return ((v.imm & mask) != 0) != s.negate;
            }
            if (v.op == Op::Copy && v.args.size() == 1) {
                id = v.args[0];
                continue;
            }
            break;
        }
        return std::nullopt;
    }
    static void negate_cond(Stmt& s) {
        // Codegen renders an immediate condition without consulting
        // `negate`, so flip the immediate itself in that case.
        if (s.cond_is_imm)
            s.cond_imm = s.cond_imm ? 0 : 1;
        else
            s.negate = !s.negate;
    }

    // Labels execution lands on when it falls off the end of the
    // statement at index i: the consecutive labels after it, plus the
    // sequence's own tail labels when only labels remain.
    static std::set<uint32_t> following_labels(
        const std::vector<StmtPtr>& v, size_t i,
        const std::set<uint32_t>& tail) {
        std::set<uint32_t> out;
        for (size_t j = i + 1; j < v.size(); ++j) {
            if (!is_label(v[j])) return out;
            out.insert(v[j]->label);
        }
        out.insert(tail.begin(), tail.end());
        return out;
    }

    void seq(std::vector<StmtPtr>& body, const std::set<uint32_t>& tail,
             const Ctx& ctx) {
        std::vector<StmtPtr> out;
        // Straight-line leaf assignments since the last label in this
        // sequence: guaranteed to hold at the next statement on every
        // path that reaches it within the sequence.
        std::map<uint32_t, ValueId> preceding;
        auto note_appended = [&](const Stmt& st) {
            if (st.kind == Stmt::Kind::Label) {
                preceding.clear();
            } else if (st.kind == Stmt::Kind::Def) {
                for (auto it = preceding.begin(); it != preceding.end();) {
                    if (leaf_cell(it->second) == st.var)
                        it = preceding.erase(it);
                    else
                        ++it;
                }
                if (is_leaf_value(st.value))
                    preceding[st.var] = st.value;
                else
                    preceding.erase(st.var);
            } else if (st.kind != Stmt::Kind::Comment) {
                preceding.clear();
            }
        };
        for (size_t i = 0; i < body.size(); ++i) {
            StmtPtr s = std::move(body[i]);
            if (!s) continue;
            const size_t out_before = out.size();
            const std::set<uint32_t> follow = following_labels(body, i, tail);
            switch (s->kind) {
                case Stmt::Kind::Goto: {
                    if (follow.count(s->label)) {
                        ++changed;  // jump to the next statement
                        continue;
                    }
                    if (ctx.break_labels.count(s->label)) {
                        s->kind = Stmt::Kind::Break;
                        ++changed;
                    } else if (ctx.continue_labels.count(s->label)) {
                        s->kind = Stmt::Kind::Continue;
                        ++changed;
                    }
                    out.push_back(std::move(s));
                    break;
                }
                case Stmt::Kind::Seq: {
                    seq(s->body, follow, ctx);
                    for (auto& t : s->body) out.push_back(std::move(t));
                    ++changed;
                    break;
                }
                case Stmt::Kind::If: {
                    seq(s->body, follow, ctx);
                    seq(s->else_body, follow, ctx);
                    if (auto c = cond_const(*s)) {
                        std::vector<StmtPtr>& taken =
                            *c ? s->body : s->else_body;
                        std::vector<StmtPtr>& untaken =
                            *c ? s->else_body : s->body;
                        if (!contains_used_label(untaken, used)) {
                            for (auto& t : taken)
                                out.push_back(std::move(t));
                            ++changed;
                            break;
                        }
                    }
                    // if (c) goto L; else goto L; == goto L (pure cond).
                    if (cond_pure(*s) && s->body.size() == 1 &&
                        s->else_body.size() == 1 && s->body[0] &&
                        s->else_body[0] &&
                        s->body[0]->kind == Stmt::Kind::Goto &&
                        s->else_body[0]->kind == Stmt::Kind::Goto &&
                        s->body[0]->label == s->else_body[0]->label) {
                        out.push_back(std::move(s->body[0]));
                        ++changed;
                        break;
                    }
                    if (factor_common_suffix(s, out)) break;
                    const bool then_empty = arm_empty(s->body, preceding);
                    const bool else_empty = arm_empty(s->else_body, preceding);
                    if (then_empty && else_empty) {
                        if (cond_pure(*s)) {
                            for (auto& t : take_labels(s->body))
                                out.push_back(std::move(t));
                            for (auto& t : take_labels(s->else_body))
                                out.push_back(std::move(t));
                            ++changed;
                            break;
                        }
                        out.push_back(std::move(s));
                    } else if (then_empty) {
                        std::vector<StmtPtr> labels = take_labels(s->body);
                        s->body = std::move(s->else_body);
                        s->else_body.clear();
                        negate_cond(*s);
                        out.push_back(std::move(s));
                        for (auto& t : labels) out.push_back(std::move(t));
                        ++changed;
                    } else if (else_empty) {
                        std::vector<StmtPtr> labels =
                            take_labels(s->else_body);
                        out.push_back(std::move(s));
                        for (auto& t : labels) out.push_back(std::move(t));
                        ++changed;
                    } else {
                        out.push_back(std::move(s));
                    }
                    break;
                }
                case Stmt::Kind::Loop: {
                    Ctx inner;
                    inner.break_labels = follow;
                    for (const auto& t : s->body) {
                        if (!is_label(t)) break;
                        inner.continue_labels.insert(t->label);
                    }
                    // A label immediately before the loop re-enters it at
                    // the test (while/infinite), which is continue; for
                    // do-while it restarts the body without the test,
                    // which continue does not, so it is excluded there.
                    if (!s->is_do_while) {
                        for (size_t j = out.size(); j-- > 0;) {
                            if (!is_label(out[j])) break;
                            inner.continue_labels.insert(out[j]->label);
                        }
                    }
                    seq(s->body, {}, inner);
                    if (auto c = cond_const(*s);
                        c && !s->infinite && !s->is_do_while && !*c &&
                        !contains_used_label(s->body, used)) {
                        ++changed;  // while (0) with no jump into it
                        break;
                    }
                    if (auto c = cond_const(*s);
                        c && !s->infinite && !s->is_do_while && *c) {
                        s->infinite = true;  // while (1)
                        ++changed;
                    }
                    if (auto c = cond_const(*s);
                        c && s->is_do_while && !*c &&
                        !contains_outer_transfer(s->body, 0, 0)) {
                        // do { B } while (0) == B, when no break/continue
                        // in B binds to this loop.
                        for (auto& t : s->body) out.push_back(std::move(t));
                        ++changed;
                        break;
                    }
                    // A trailing continue bound to this loop jumps
                    // exactly where falling off the body goes (head
                    // for while/infinite, test for do-while).
                    if (!s->body.empty() && s->body.back() &&
                        s->body.back()->kind == Stmt::Kind::Continue) {
                        s->body.pop_back();
                        ++changed;
                    }
                    head_break(*s);
                    tail_break(*s);
                    out.push_back(std::move(s));
                    break;
                }
                case Stmt::Kind::Switch: {
                    Ctx inner = ctx;  // continue still binds the loop
                    inner.break_labels = follow;
                    for (auto& cs : s->cases) seq(cs.body, {}, inner);
                    if (switch_const(s, out)) break;
                    out.push_back(std::move(s));
                    break;
                }
                default:
                    out.push_back(std::move(s));
                    break;
            }
            for (size_t k = out_before; k < out.size(); ++k)
                if (out[k]) note_appended(*out[k]);
        }
        // Dead code after a terminator, unless a goto targets a label
        // in the remainder.
        for (size_t i = 0; i < out.size(); ++i) {
            const Stmt::Kind k = out[i]->kind;
            if (k != Stmt::Kind::Return && k != Stmt::Kind::Break &&
                k != Stmt::Kind::Continue && k != Stmt::Kind::Goto)
                continue;
            std::vector<StmtPtr> rest(
                std::make_move_iterator(out.begin() + long(i) + 1),
                std::make_move_iterator(out.end()));
            if (!rest.empty() && !contains_used_label(rest, used)) {
                out.erase(out.begin() + long(i) + 1, out.end());
                ++changed;
            } else {
                // Put the remainder back untouched.
                for (size_t j = 0; j < rest.size(); ++j)
                    out[i + 1 + j] = std::move(rest[j]);
            }
            break;
        }
        body = std::move(out);
    }

    // while (1) { [labels] if (c) break; else B; rest }
    //   -> while (!c) { B; rest }, and the mirrored form.
    void head_break(Stmt& loop) {
        if (!loop.infinite) return;
        size_t i = 0;
        while (i < loop.body.size() && is_label(loop.body[i])) {
            if (used.count(loop.body[i]->label)) return;
            ++i;
        }
        if (i >= loop.body.size()) return;
        Stmt* head = loop.body[i].get();
        if (!head || head->kind != Stmt::Kind::If) return;
        auto is_break_arm = [](const std::vector<StmtPtr>& v) {
            return v.size() == 1 && v[0] &&
                   v[0]->kind == Stmt::Kind::Break;
        };
        std::vector<StmtPtr> kept;
        bool negate = false;
        if (is_break_arm(head->body)) {
            kept = std::move(head->else_body);
            negate = true;
        } else if (is_break_arm(head->else_body)) {
            kept = std::move(head->body);
            negate = false;
        } else {
            return;
        }
        loop.infinite = false;
        loop.is_do_while = false;
        loop.cond = head->cond;
        loop.cond_is_imm = head->cond_is_imm;
        loop.cond_imm = head->cond_imm;
        loop.negate = head->negate;
        if (negate) {
            // Loop rendering consults `negate` even for an immediate
            // condition (cond is then kNoValue), unlike If rendering.
            loop.negate = !loop.negate;
        }
        std::vector<StmtPtr> body;
        for (size_t j = 0; j < i; ++j)
            body.push_back(std::move(loop.body[j]));
        for (auto& t : kept) body.push_back(std::move(t));
        for (size_t j = i + 1; j < loop.body.size(); ++j)
            body.push_back(std::move(loop.body[j]));
        loop.body = std::move(body);
        ++changed;
    }

    // A continue bound to the loop whose body is `v` (not to a nested
    // loop; a switch does not capture continue).
    static bool contains_bound_continue(const std::vector<StmtPtr>& v,
                                        int loop_depth) {
        for (const auto& s : v) {
            if (!s) continue;
            if (s->kind == Stmt::Kind::Continue && loop_depth == 0)
                return true;
            const int ld = loop_depth + (s->kind == Stmt::Kind::Loop ? 1 : 0);
            if (contains_bound_continue(s->body, ld) ||
                contains_bound_continue(s->else_body, ld))
                return true;
            for (const auto& c : s->cases)
                if (contains_bound_continue(c.body, ld)) return true;
        }
        return false;
    }

    // while (1) { B; if (c) break; } -> do { B } while (!c), and the
    // mirrored else-break form. The test runs after B on every
    // iteration in both forms. A continue bound to this loop would
    // change meaning (it would jump to the test instead of the head),
    // and a label in either arm of the trailing if would be a jump
    // past/into the test, so both reject the rewrite.
    void tail_break(Stmt& loop) {
        if (!loop.infinite || loop.body.size() < 2) return;
        Stmt* tail = loop.body.back().get();
        if (!tail || tail->kind != Stmt::Kind::If) return;
        auto is_break_arm = [](const std::vector<StmtPtr>& v) {
            return v.size() == 1 && v[0] &&
                   v[0]->kind == Stmt::Kind::Break;
        };
        bool negate = false;
        if (is_break_arm(tail->body) && tail->else_body.empty()) {
            negate = true;
        } else if (is_break_arm(tail->else_body) && tail->body.empty()) {
            negate = false;
        } else {
            return;
        }
        if (contains_bound_continue(loop.body, 0)) return;
        loop.infinite = false;
        loop.is_do_while = true;
        loop.cond = tail->cond;
        loop.cond_is_imm = tail->cond_is_imm;
        loop.cond_imm = tail->cond_imm;
        loop.negate = tail->negate;
        if (negate) loop.negate = !loop.negate;
        loop.body.pop_back();
        ++changed;
    }

    static bool suffix_stmt_equal(const Stmt& a, const Stmt& b) {
        if (a.kind != b.kind) return false;
        switch (a.kind) {
            case Stmt::Kind::Def:
                return a.var == b.var && a.value == b.value;
            case Stmt::Kind::Store:
                return a.addr == b.addr &&
                       a.store_value == b.store_value && a.width == b.width;
            case Stmt::Kind::Return:
                return a.has_return == b.has_return && a.ret == b.ret;
            default:
                return false;
        }
    }

    // Factor a common suffix out of both arms:
    //   if (c) { A; X } else { B; X }  ->  if (c) { A } else { B }  X
    // X (identical Def/Store/Return statements, no labels or transfers)
    // executes exactly once on every path that reached it in either
    // arm; a path that left an arm early (return/break/continue/goto)
    // still leaves before X. Identical arms collapse to one copy when
    // the condition is pure. Returns true when it appended to `out`.
    bool factor_common_suffix(StmtPtr& s, std::vector<StmtPtr>& out) {
        auto& then_arm = s->body;
        auto& else_arm = s->else_body;
        if (then_arm.empty() || else_arm.empty()) return false;
        size_t k = 0;
        const size_t cap = std::min<size_t>(
            4, std::min(then_arm.size(), else_arm.size()));
        while (k < cap &&
               suffix_stmt_equal(*then_arm[then_arm.size() - 1 - k],
                                 *else_arm[else_arm.size() - 1 - k]))
            ++k;
        if (k == 0) return false;
        if (k == then_arm.size() && k == else_arm.size()) {
            if (!cond_pure(*s)) return false;
            for (auto& t : then_arm) out.push_back(std::move(t));
            ++changed;
            return true;
        }
        std::vector<StmtPtr> suffix;
        for (size_t j = then_arm.size() - k; j < then_arm.size(); ++j)
            suffix.push_back(std::move(then_arm[j]));
        then_arm.resize(then_arm.size() - k);
        else_arm.resize(else_arm.size() - k);
        if (then_arm.empty() && !else_arm.empty()) {
            then_arm = std::move(else_arm);
            else_arm.clear();
            negate_cond(*s);
        }
        out.push_back(std::move(s));
        for (auto& t : suffix) out.push_back(std::move(t));
        ++changed;
        return true;
    }

    // switch (const) with no jump into any case: keep the selected
    // case body, dropping the break that left the switch.
    bool switch_const(StmtPtr& s, std::vector<StmtPtr>& out) {
        ValueId id = s->switch_value;
        std::set<ValueId> seen;
        std::optional<uint64_t> value;
        while (id != kNoValue && size_t(id) < fn.values.size() &&
               seen.insert(id).second) {
            const Value& v = fn.values[id];
            if (v.op == Op::Const) {
                const uint64_t mask =
                    v.width >= 8 ? ~0ull : ((1ull << (v.width * 8)) - 1);
                value = v.imm & mask;
                break;
            }
            if (v.op == Op::Copy && v.args.size() == 1) {
                id = v.args[0];
                continue;
            }
            break;
        }
        if (!value) return false;
        for (const auto& cs : s->cases)
            if (contains_used_label(cs.body, used)) return false;
        Stmt::Case* selected = nullptr;
        for (auto& cs : s->cases) {
            if (!cs.is_default && uint64_t(cs.value) == *value)
                selected = &cs;
            if (cs.is_default && !selected) selected = &cs;
        }
        // A later exact match overrides an earlier default.
        for (auto& cs : s->cases)
            if (!cs.is_default && uint64_t(cs.value) == *value)
                selected = &cs;
        if (!selected) {
            ++changed;  // no case taken, no default
            return true;
        }
        std::vector<StmtPtr> body = std::move(selected->body);
        // The trailing break left the switch; any other switch-level
        // break would bind to an outer construct after splicing.
        StmtPtr trailing_break;
        if (!body.empty() && body.back() &&
            body.back()->kind == Stmt::Kind::Break) {
            trailing_break = std::move(body.back());
            body.pop_back();
        }
        if (contains_outer_transfer(body, 0, 0)) {
            if (trailing_break) body.push_back(std::move(trailing_break));
            selected->body = std::move(body);
            return false;
        }
        for (auto& t : body) out.push_back(std::move(t));
        ++changed;
        return true;
    }

    static StmtPtr clone_stmt(const Stmt& s) {
        auto c = Stmt::make(s.kind);
        c->cond = s.cond;
        c->cond_is_imm = s.cond_is_imm;
        c->cond_imm = s.cond_imm;
        c->negate = s.negate;
        c->is_do_while = s.is_do_while;
        c->infinite = s.infinite;
        c->switch_value = s.switch_value;
        c->var = s.var;
        c->value = s.value;
        c->addr = s.addr;
        c->store_value = s.store_value;
        c->width = s.width;
        c->has_return = s.has_return;
        c->ret = s.ret;
        c->label = s.label;
        c->comment = s.comment;
        c->origin = s.origin;
        for (const auto& t : s.for_init) c->for_init.push_back(clone_stmt(*t));
        for (const auto& t : s.for_step) c->for_step.push_back(clone_stmt(*t));
        for (const auto& t : s.body) c->body.push_back(clone_stmt(*t));
        for (const auto& t : s.else_body)
            c->else_body.push_back(clone_stmt(*t));
        for (const auto& cs : s.cases) {
            Stmt::Case cc;
            cc.value = cs.value;
            cc.is_default = cs.is_default;
            cc.origin = cs.origin;
            for (const auto& t : cs.body) cc.body.push_back(clone_stmt(*t));
            c->cases.push_back(std::move(cc));
        }
        return c;
    }
    static size_t stmt_count(const std::vector<StmtPtr>& v) {
        size_t n = 0;
        for (const auto& s : v) {
            if (!s) continue;
            ++n;
            n += stmt_count(s->body) + stmt_count(s->else_body);
            for (const auto& c : s->cases) n += stmt_count(c.body);
        }
        return n;
    }
    static size_t count_gotos(const std::vector<StmtPtr>& v,
                              uint32_t label) {
        size_t n = 0;
        for (const auto& s : v) {
            if (!s) continue;
            if (s->kind == Stmt::Kind::Goto && s->label == label) ++n;
            n += count_gotos(s->body, label) +
                 count_gotos(s->else_body, label);
            for (const auto& c : s->cases) n += count_gotos(c.body, label);
        }
        return n;
    }

    struct Tail {
        uint32_t label = 0;
        size_t seg_top = 0;    // top-level statements in the segment
        size_t seg_all = 0;    // recursive statement count
        size_t gotos = 0;
        bool erase_original = false;
        std::vector<StmtPtr> segment;  // clones, labels stripped
    };
    static bool contains_goto_to(const std::vector<StmtPtr>& v,
                                 uint32_t label) {
        for (const auto& s : v) {
            if (!s) continue;
            if (s->kind == Stmt::Kind::Goto && s->label == label)
                return true;
            if (contains_goto_to(s->body, label) ||
                contains_goto_to(s->else_body, label))
                return true;
            for (const auto& c : s->cases)
                if (contains_goto_to(c.body, label)) return true;
        }
        return false;
    }
    static void collect_labels(const std::vector<StmtPtr>& v,
                               std::set<uint32_t>& out) {
        for (const auto& s : v) {
            if (!s) continue;
            if (s->kind == Stmt::Kind::Label) out.insert(s->label);
            collect_labels(s->body, out);
            collect_labels(s->else_body, out);
            for (const auto& c : s->cases) collect_labels(c.body, out);
        }
    }
    // A candidate segment: statements (labels stripped in the clones)
    // ending in Return, with no goto back to its own label and no
    // break/continue bound outside it. `erase_original` is set only
    // when nothing else can reach the original: no fallthrough into
    // it, no continuation shared with the enclosing sequence, and no
    // label inside it that a goto targets.
    void consider_tail(uint32_t label, const std::vector<const Stmt*>& seg,
                       bool erase_original,
                       const std::vector<StmtPtr>& root,
                       std::vector<Tail>& out) {
        if (seg.empty() || seg.size() > 8) return;
        if (seg.back()->kind != Stmt::Kind::Return) return;
        Tail t;
        t.label = label;
        t.erase_original = erase_original;
        for (const Stmt* st : seg) {
            if (st->kind == Stmt::Kind::Label) continue;
            // A label nested inside a segment statement would be
            // duplicated by cloning; only top-level labels (stripped
            // above) are safe.
            std::set<uint32_t> nested;
            collect_labels(st->body, nested);
            collect_labels(st->else_body, nested);
            for (const auto& c : st->cases) collect_labels(c.body, nested);
            if (!nested.empty()) return;
            t.segment.push_back(clone_stmt(*st));
        }
        if (t.segment.empty()) return;
        t.seg_top = t.segment.size();
        t.seg_all = stmt_count(t.segment);
        if (t.seg_all > 16) return;
        if (contains_goto_to(t.segment, label) ||
            contains_outer_transfer(t.segment, 0, 0))
            return;
        std::set<uint32_t> inner_labels;
        for (const Stmt* st : seg) {
            std::vector<StmtPtr> one;
            one.push_back(clone_stmt(*st));
            collect_labels(one, inner_labels);
        }
        for (uint32_t inner : inner_labels)
            if (inner != label && used.count(inner))
                t.erase_original = false;
        t.gotos = count_gotos(root, label);
        if (t.gotos == 0) return;
        out.push_back(std::move(t));
    }
    // Statements after index i in v, up to and including a Return;
    // when the sequence ends first, the enclosing continuation (what
    // follows the construct holding v) is appended. Empty when no
    // Return is reached within the size bound.
    static std::vector<const Stmt*> continuation_after(
        const std::vector<StmtPtr>& v, size_t i,
        const std::vector<const Stmt*>& outer) {
        std::vector<const Stmt*> out;
        for (size_t j = i + 1; j < v.size() && out.size() <= 8; ++j) {
            out.push_back(v[j].get());
            if (v[j]->kind == Stmt::Kind::Return) return out;
        }
        if (out.size() > 8) return {};
        for (const Stmt* st : outer) {
            out.push_back(st);
            if (st->kind == Stmt::Kind::Return) return out;
            if (out.size() > 8) return {};
        }
        return {};
    }
    void find_tails(const std::vector<StmtPtr>& v,
                    const std::vector<StmtPtr>& root,
                    const std::vector<const Stmt*>& outer_cont,
                    std::vector<Tail>& out) {
        for (size_t i = 0; i < v.size(); ++i) {
            if (!v[i]) continue;
            if (v[i]->kind == Stmt::Kind::Label) {
                const uint32_t label = v[i]->label;
                // Local segment within this sequence.
                std::vector<const Stmt*> seg;
                bool local_return = false;
                for (size_t j = i + 1; j < v.size() && seg.size() <= 8;
                     ++j) {
                    seg.push_back(v[j].get());
                    if (v[j]->kind == Stmt::Kind::Return) {
                        local_return = true;
                        break;
                    }
                }
                if (local_return) {
                    const bool fallthrough =
                        i == 0 || stmt_may_fallthrough(*v[i - 1]);
                    consider_tail(label, seg, !fallthrough, root, out);
                } else if (!outer_cont.empty()) {
                    // The label's segment runs off the end of this
                    // sequence into the enclosing continuation (e.g. a
                    // label at the end of an if arm, then `return`
                    // after the if). The original continuation is
                    // shared, so it is never erased.
                    std::vector<const Stmt*> full = seg;
                    for (const Stmt* st : outer_cont) {
                        full.push_back(st);
                        if (st->kind == Stmt::Kind::Return) break;
                    }
                    consider_tail(label, full, false, root, out);
                }
            }
            // Continuation for children: an if/seq arm falls out to
            // what follows the construct; a loop body iterates and a
            // switch case falls into the next case, so neither has a
            // return continuation.
            std::vector<const Stmt*> child_cont;
            if (v[i]->kind == Stmt::Kind::If ||
                v[i]->kind == Stmt::Kind::Seq)
                child_cont = continuation_after(v, i, outer_cont);
            find_tails(v[i]->body, root, child_cont, out);
            find_tails(v[i]->else_body, root, child_cont, out);
            for (const auto& c : v[i]->cases)
                find_tails(c.body, root, {}, out);
        }
    }
    // Replace every goto to `label` with a clone of `segment`.
    void splice_at_gotos(std::vector<StmtPtr>& v, uint32_t label,
                         const std::vector<StmtPtr>& segment) {
        std::vector<StmtPtr> out;
        for (auto& s : v) {
            if (!s) continue;
            if (s->kind == Stmt::Kind::Goto && s->label == label) {
                for (const auto& t : segment)
                    out.push_back(clone_stmt(*t));
                ++changed;
                continue;
            }
            splice_at_gotos(s->body, label, segment);
            splice_at_gotos(s->else_body, label, segment);
            for (auto& c : s->cases) splice_at_gotos(c.body, label, segment);
            out.push_back(std::move(s));
        }
        v = std::move(out);
    }
    // Erase the original label..Return segment for `label`.
    bool erase_tail(std::vector<StmtPtr>& v, uint32_t label) {
        for (size_t i = 0; i < v.size(); ++i) {
            if (!v[i]) continue;
            if (v[i]->kind == Stmt::Kind::Label && v[i]->label == label) {
                size_t j = i + 1;
                while (j < v.size() && v[j]->kind != Stmt::Kind::Return)
                    ++j;
                if (j >= v.size()) return false;
                v.erase(v.begin() + long(i), v.begin() + long(j) + 1);
                return true;
            }
            if (erase_tail(v[i]->body, label) ||
                erase_tail(v[i]->else_body, label))
                return true;
            for (auto& c : v[i]->cases)
                if (erase_tail(c.body, label)) return true;
        }
        return false;
    }
    void duplicate_tails(std::vector<StmtPtr>& root) {
        for (int round = 0; round < 64; ++round) {
            used.clear();
            collect_gotos(root, used);
            std::vector<Tail> tails;
            find_tails(root, root, {}, tails);
            const Tail* best = nullptr;
            for (const Tail& t : tails) {
                // Budget: duplication must not explode the output. When
                // the original stays (fallthrough/continuation), only
                // very small segments are worth copying.
                if (!t.erase_original && t.seg_top > 4) continue;
                if (!t.erase_original && t.gotos == 1 && t.seg_top > 2)
                    continue;
                if (t.gotos * t.seg_all > 96) continue;
                if (duplicated_stmts + t.gotos * t.seg_all > 512)
                    continue;
                if (!best || t.gotos > best->gotos ||
                    (t.gotos == best->gotos && t.seg_all < best->seg_all))
                    best = &t;
            }
            if (binoryx_env::get("BINORYX_DEBUG_CFG"))
                fprintf(stderr, "CFG cleanup %s: %zu tail candidates\n",
                        fn.name.c_str(), tails.size());
            if (!best) return;
            Tail chosen;
            chosen.label = best->label;
            chosen.seg_all = best->seg_all;
            chosen.gotos = best->gotos;
            chosen.erase_original = best->erase_original;
            for (const auto& t : best->segment)
                chosen.segment.push_back(clone_stmt(*t));
            splice_at_gotos(root, chosen.label, chosen.segment);
            duplicated_stmts += chosen.gotos * chosen.seg_all;
            if (chosen.erase_original) erase_tail(root, chosen.label);
        }
    }

    void run(std::vector<StmtPtr>& root) {
        read_vars = reachable_read_vars(fn);
        for (int pass = 0; pass < 3; ++pass) {
            used.clear();
            collect_gotos(root, used);
            const int before = changed;
            seq(root, {}, Ctx{});
            if (changed == before) break;
        }
        duplicate_tails(root);
        // Duplication can expose empty arms / dead code at the sites.
        used.clear();
        collect_gotos(root, used);
        seq(root, {}, Ctx{});
    }
};

void cleanup_ast(const SsaFunction& fn, std::vector<StmtPtr>& body) {
    AstCleanup c{fn, {}, {}, 0, 0};
    c.run(body);
}
}  // namespace

// Flat goto form: every reachable block once, every edge an explicit
// transfer with its phi copies. Used when structuring dropped a block.
std::vector<StmtPtr> Structurizer::flat_form() {
    std::vector<StmtPtr> out;
    if (fn_.blocks.empty()) return out;
    // Breadth-first order from the entry, then any remaining reachable
    // blocks in id order.
    std::vector<uint32_t> order;
    std::vector<bool> seen(fn_.blocks.size(), false);
    std::vector<uint32_t> queue{0};
    seen[0] = true;
    for (size_t qi = 0; qi < queue.size(); ++qi) {
        const uint32_t b = queue[qi];
        order.push_back(b);
        for (uint32_t s : fn_.blocks[b].succs)
            if (s < fn_.blocks.size() && !seen[s]) {
                seen[s] = true;
                queue.push_back(s);
            }
    }
    for (uint32_t b : order) {
        emit_block(b, out);
        const SsaBlock& sb = fn_.blocks[b];
        auto goto_to = [&](uint32_t target) {
            if (target == kNoBlock || target >= fn_.blocks.size()) {
                auto c = Stmt::make(Stmt::Kind::Comment);
                c->comment = "jump target outside the function";
                out.push_back(std::move(c));
                out_.complete = false;
                if (out_.note.empty()) out_.note = "jump target outside the function";
                auto r = Stmt::make(Stmt::Kind::Return);
                out.push_back(std::move(r));
                return;
            }
            emit_edge_copies(b, target, out);
            emit_transfer(Flow::Goto, target, out);
            if (!out.empty() && out.back()) stamp(*out.back(), b);
        };
        switch (sb.term) {
            case TermKind::Return:
                break;
            case TermKind::Fallthrough:
                goto_to(sb.fallthrough);
                break;
            case TermKind::Jump:
                goto_to(sb.target);
                break;
            case TermKind::CondJump: {
                uint32_t t = sb.target, f = sb.fallthrough;
                if (f == kNoBlock && sb.succs.size() == 1) f = t;
                if (t == kNoBlock && sb.succs.size() == 1) t = f;
                if (t == f) {
                    goto_to(t);
                    break;
                }
                auto s = Stmt::make(Stmt::Kind::If);
                stamp(*s, b);
                s->cond = sb.cond;
                s->cond_is_imm = sb.cond_is_imm;
                s->cond_imm = sb.cond_imm;
                if (t != kNoBlock && t < fn_.blocks.size()) {
                    emit_edge_copies(b, t, s->body);
                    auto g = Stmt::make(Stmt::Kind::Goto);
                    g->label = t;
                    s->body.push_back(std::move(g));
                    label_targets_.insert(t);
                    out_.uses_goto = true;
                } else {
                    auto c = Stmt::make(Stmt::Kind::Comment);
                    c->comment = "conditional jump target outside the function";
                    s->body.push_back(std::move(c));
                    out_.complete = false;
                }
                out.push_back(std::move(s));
                goto_to(f);
                break;
            }
            case TermKind::Switch: {
                auto s = Stmt::make(Stmt::Kind::Switch);
                stamp(*s, b);
                s->switch_value = sb.switch_value;
                std::vector<std::pair<uint64_t, uint32_t>> cases = sb.switch_cases;
                std::sort(cases.begin(), cases.end());
                for (const auto& c : cases) {
                    Stmt::Case cs;
                    cs.value = int64_t(c.first);
                    cs.origin = origin_of(c.second);
                    emit_edge_copies(b, c.second, cs.body);
                    auto g = Stmt::make(Stmt::Kind::Goto);
                    g->label = c.second;
                    cs.body.push_back(std::move(g));
                    label_targets_.insert(c.second);
                    out_.uses_goto = true;
                    s->cases.push_back(std::move(cs));
                }
                if (sb.switch_default != kNoBlock &&
                    sb.switch_default < fn_.blocks.size()) {
                    Stmt::Case cs;
                    cs.is_default = true;
                    cs.origin = origin_of(sb.switch_default);
                    emit_edge_copies(b, sb.switch_default, cs.body);
                    auto g = Stmt::make(Stmt::Kind::Goto);
                    g->label = sb.switch_default;
                    cs.body.push_back(std::move(g));
                    label_targets_.insert(sb.switch_default);
                    out_.uses_goto = true;
                    s->cases.push_back(std::move(cs));
                } else {
                    out_.complete = false;
                    if (out_.note.empty())
                        out_.note = "switch default outside the function";
                }
                out.push_back(std::move(s));
                // No case matched and no default: leave via a return
                // rather than falling into the next block.
                if (sb.switch_default == kNoBlock ||
                    sb.switch_default >= fn_.blocks.size()) {
                    auto r = Stmt::make(Stmt::Kind::Return);
                    out.push_back(std::move(r));
                }
                break;
            }
            case TermKind::IndirectJump: {
                auto c = Stmt::make(Stmt::Kind::Comment);
                c->comment = "indirect branch not reconstructed";
                out.push_back(std::move(c));
                out_.complete = false;
                if (out_.note.empty()) out_.note = "indirect branch not reconstructed";
                auto r = Stmt::make(Stmt::Kind::Return);
                out.push_back(std::move(r));
                break;
            }
        }
    }
    return out;
}

// A phi whose incoming value on some edge is kNoValue means SSA rename
// reached that predecessor with the variable never defined and never
// materialised as a live-in: the value is whatever the register held at
// function entry. When that register is an integer argument register
// and the phi value is genuinely used, the entry value is an argument
// the parameter recovery dropped (measured: collatz_steps at -O2, where
// the loop-header phi for rdi has no entry input, the signature came
// out `collatz_steps(void)`, and the body read an uninitialised r_rdi,
// returning garbage instead of the step count). Recover it here: create
// the parameter snapshot SSA would have created, insert it in ABI
// order, and fill the phi's missing incoming slot with a read of it
// so the edge copy initialises the cell. The proper
// fix belongs in SSA rename/resolve_params (mark the live-in used when
// a phi input is missing); this keeps the structured output faithful
// until then. Floating-point argument registers are not recovered:
// their snapshot type/width handling lives in SSA.
void Structurizer::recover_missing_params() {
    if (fn_.blocks.empty()) return;
    const ArchInfo& ai = arch_info(fn_.arch);
    if (ai.int_args.empty()) return;
    auto arg_index = [&](uint16_t cell) {
        for (size_t i = 0; i < ai.int_args.size(); ++i)
            if (ai.int_args[i] == cell) return int(i);
        return -1;
    };
    // Values genuinely used: roots are conditions, switch values and
    // non-phi statement values; phi inputs alone do not make a phi used
    // (dead register phis at joins would otherwise invent parameters).
    std::set<ValueId> used;
    std::vector<ValueId> work;
    auto root = [&](ValueId id) {
        if (id != kNoValue) work.push_back(id);
    };
    for (const auto& b : fn_.blocks) {
        root(b.cond);
        root(b.switch_value);
        for (const auto& st : b.stmts) {
            if (st.kind != SsaStmt::Kind::Phi) root(st.value);
            root(st.addr);
            if (st.ret) root(*st.ret);
        }
    }
    std::set<uint32_t> cell_reads;
    while (!work.empty()) {
        const ValueId id = work.back();
        work.pop_back();
        if (id == kNoValue || size_t(id) >= fn_.values.size()) continue;
        if (!used.insert(id).second) continue;
        const Value& v = fn_.values[id];
        if (v.op == Op::Var || v.op == Op::Phi || v.op == Op::Reg)
            cell_reads.insert(uint32_t(v.extra));
        for (ValueId a : v.args) work.push_back(a);
        if (v.target != kNoValue) work.push_back(v.target);
    }
    // Candidate cells, in ABI order, deduplicated.
    std::map<int, uint32_t> candidates;  // arg index -> cell var
    for (const auto& b : fn_.blocks) {
        for (const auto& st : b.stmts) {
            if (st.kind != SsaStmt::Kind::Phi) continue;
            if (st.var >= fn_.vars.size()) continue;
            const Var& cell = fn_.vars[st.var];
            if (cell.storage != Var::Storage::Register) continue;
            const int idx = arg_index(cell.reg_cell);
            if (idx < 0) continue;
            if (!used.count(st.value)) continue;
            bool missing = false;
            for (ValueId in : st.incoming)
                if (in == kNoValue) missing = true;
            if (!missing) continue;
            // With a snapshot already present the argument exists; only
            // the cell initialisation below is missing, and only when
            // the cell itself is read by name.
            if (cell.param_snapshot != UINT32_MAX &&
                !cell_reads.count(st.var))
                continue;
            candidates.emplace(idx, st.var);
        }
    }
    for (const auto& [idx, cell_id] : candidates) {
        uint32_t snap_id = fn_.vars[cell_id].param_snapshot;
        if (snap_id == UINT32_MAX) {
            Var snap;
            snap.storage = Var::Storage::Param;
            snap.width = 8;
            snap.is_param = true;
            snap.ctype = "uint64_t";
            std::set<std::string> taken;
            for (const auto& v : fn_.vars) taken.insert(v.name);
            snap.name = "arg" + std::to_string(idx + 1);
            for (int n = 1; taken.count(snap.name); ++n)
                snap.name = "arg" + std::to_string(idx + 1) + "_" +
                            std::to_string(n);
            snap_id = fn_.add_var(std::move(snap));
            fn_.vars[cell_id].param_snapshot = snap_id;
            // Insert in ABI order among the integer parameters, before
            // any floating-point/stack parameters (the order SSA's
            // resolve_params builds).
            size_t pos = 0;
            for (size_t i = 0; i < fn_.params.size(); ++i) {
                const uint32_t pid = fn_.params[i];
                if (pid >= fn_.vars.size()) continue;
                // The cell a parameter arrived in, via its snapshot link.
                int pidx = -1;
                for (const auto& v : fn_.vars)
                    if (v.param_snapshot == pid &&
                        v.storage == Var::Storage::Register)
                        pidx = arg_index(v.reg_cell);
                if (pidx >= 0 && pidx < idx) pos = i + 1;
            }
            fn_.params.insert(fn_.params.begin() + long(pos), snap_id);
            for (size_t i = 0; i < fn_.params.size(); ++i)
                if (fn_.params[i] < fn_.vars.size())
                    fn_.vars[fn_.params[i]].param_index = int(i);
        }
        Value read;
        read.op = Op::Var;
        read.width = 8;
        read.extra = snap_id;
        const ValueId read_id = fn_.add_value(std::move(read));
        // Fill every missing incoming slot of this cell's phis with
        // the argument read: the edge copy then emits
        // `cell = argN` on exactly the edge where the register was
        // never defined. (A standalone entry Def was tried first:
        // codegen drops Defs that do not feed a phi, so the cell
        // stayed uninitialised and collatz_steps -O2 still failed.)
        for (auto& b : fn_.blocks)
            for (auto& st : b.stmts)
                if (st.kind == SsaStmt::Kind::Phi && st.var == cell_id)
                    for (ValueId& in : st.incoming)
                        if (in == kNoValue) in = read_id;
    }
}

StructuredFunction Structurizer::run() {
    recover_missing_params();
    reset_state();
    build_loops();
    if (binoryx_env::get("BINORYX_DEBUG_CFG")) {
        fprintf(stderr, "CFG %s: %zu blocks, %zu loops\n", fn_.name.c_str(),
                fn_.blocks.size(), loops_.size());
        for (const auto& b : fn_.blocks) {
            fprintf(stderr, "  b%u @%llx term=%d succs=", b.id,
                    (unsigned long long)b.start, int(b.term));
            for (uint32_t s : b.succs) fprintf(stderr, "%u ", s);
            fprintf(stderr, " preds=");
            for (uint32_t p : b.preds) fprintf(stderr, "%u ", p);
            fprintf(stderr, "\n");
        }
        for (const auto& l : loops_) {
            fprintf(stderr, "  loop h=%u body=", l.header);
            for (uint32_t b : l.body) fprintf(stderr, "%u ", b);
            fprintf(stderr, " exits=");
            for (uint32_t b : l.exits) fprintf(stderr, "%u ", b);
            fprintf(stderr, " primary=%u\n", l.primary_exit);
        }
    }
    if (!fn_.blocks.empty()) out_.body = region(0, kNoBlock, 0);

    // Reachable blocks the structured form never emitted, or a goto to a
    // label that does not exist, mean the structured form dropped part
    // of the CFG: redo it flat rather than ship a wrong/hanging loop.
    std::set<uint32_t> reachable;
    if (!fn_.blocks.empty()) {
        std::vector<uint32_t> stack{0};
        reachable.insert(0);
        while (!stack.empty()) {
            const uint32_t b = stack.back();
            stack.pop_back();
            for (uint32_t s : fn_.blocks[b].succs)
                if (s < fn_.blocks.size() && reachable.insert(s).second)
                    stack.push_back(s);
        }
    }
    for (uint32_t b : reachable)
        if (!emitted_[b]) dropped_ = true;

    std::set<uint32_t> used;
    collect_gotos(out_.body, used);
    std::set<uint32_t> present;
    std::function<void(const std::vector<StmtPtr>&)> collect =
        [&](const std::vector<StmtPtr>& v) {
            for (const auto& s : v) {
                if (!s) continue;
                if (s->kind == Stmt::Kind::Label) present.insert(s->label);
                collect(s->body);
                collect(s->else_body);
                for (const auto& c : s->cases) collect(c.body);
            }
        };
    collect(out_.body);
    for (uint32_t g : used)
        if (!present.count(g)) dropped_ = true;

    if ((dropped_ || guard_hit_) && !fn_.blocks.empty()) {
        const std::string note = out_.note;
        reset_state();
        out_.body = flat_form();
        out_.complete = out_.complete && !guard_hit_;
        if (!note.empty() && out_.note.empty()) out_.note = note;
        if (out_.note.empty())
            out_.note = "irreducible control flow emitted in goto form";
        used.clear();
        collect_gotos(out_.body, used);
    }

    out_.complete = out_.complete && fn_.complete;
    if (!fn_.complete && out_.note.empty()) out_.note = fn_.note;
    else if (!fn_.complete && !fn_.note.empty() &&
             out_.note.find(fn_.note) == std::string::npos)
        out_.note += "; " + fn_.note;

    prune_labels(out_.body, used);

    // A jump to a block that was never emitted would be a dangling label;
    // turn it into an explicit note and mark the function incomplete
    // instead of producing C that does not compile.
    present.clear();
    collect(out_.body);
    std::function<void(std::vector<StmtPtr>&)> fix_dangling =
        [&](std::vector<StmtPtr>& v) {
            for (auto& s : v) {
                if (!s) continue;
                if (s->kind == Stmt::Kind::Goto && !present.count(s->label)) {
                    s->kind = Stmt::Kind::Comment;
                    s->comment =
                        "jump to unreconstructed block " + std::to_string(s->label);
                    out_.complete = false;
                    if (out_.note.empty())
                        out_.note = "a control-flow edge leaves the region";
                }
                fix_dangling(s->body);
                fix_dangling(s->else_body);
                for (auto& c : s->cases) fix_dangling(c.body);
            }
        };
    fix_dangling(out_.body);

    cleanup_ast(fn_, out_.body);
    used.clear();
    collect_gotos(out_.body, used);
    prune_labels(out_.body, used);
    out_.uses_goto = !used.empty();
    // Goto is never removed by force: the cleanup above only applies
    // local semantic identities (a goto whose label is exactly where
    // the transfer lands, a small closed tail duplicated at its sites).
    // Anything left -- irreducible flow, multiple-entry loops, shared
    // cleanup tails -- stays in goto form, and says so in the output
    // instead of being silently presented as structured code.
    if (out_.uses_goto &&
        out_.note.find("goto") == std::string::npos) {
        size_t jumps = 0;
        std::function<void(const std::vector<StmtPtr>&)> count =
            [&](const std::vector<StmtPtr>& v) {
                for (const auto& st : v) {
                    if (!st) continue;
                    if (st->kind == Stmt::Kind::Goto) ++jumps;
                    count(st->body);
                    count(st->else_body);
                    for (const auto& c : st->cases) count(c.body);
                }
            };
        count(out_.body);
        const std::string goto_note =
            "goto form retained for " + std::to_string(jumps) +
            " jump(s): irreducible / multiple-entry / shared-tail "
            "control flow not safely structurizable";
        out_.note = out_.note.empty() ? goto_note
                                      : out_.note + "; " + goto_note;
    }
    return std::move(out_);
}

}  // namespace

namespace {
void dump_ast(const SsaFunction& fn_, const std::vector<StmtPtr>& v, int depth) {
    for (const auto& s : v) {
        if (!s) continue;
        fprintf(stderr, "%*s", depth * 2, "");
        switch (s->kind) {
            case Stmt::Kind::Seq: fprintf(stderr, "Seq(%zu)\n", s->body.size()); break;
            case Stmt::Kind::If: fprintf(stderr, "If cond=v%d negate=%d\n", int(s->cond), int(s->negate)); break;
            case Stmt::Kind::Loop:
                fprintf(stderr, "Loop cond=v%d dowhile=%d infinite=%d negate=%d\n", int(s->cond),
                        int(s->is_do_while), int(s->infinite), int(s->negate));
                break;
            case Stmt::Kind::Def: fprintf(stderr, "Def var=%u(%s) value=v%d\n", s->var, s->var < fn_.vars.size() ? fn_.vars[s->var].name.c_str() : "?", int(s->value)); break;
            case Stmt::Kind::Store: fprintf(stderr, "Store\n"); break;
            case Stmt::Kind::Return: fprintf(stderr, "Return v%d\n", int(s->ret)); break;
            case Stmt::Kind::Break: fprintf(stderr, "Break\n"); break;
            case Stmt::Kind::Continue: fprintf(stderr, "Continue\n"); break;
            case Stmt::Kind::Goto: fprintf(stderr, "Goto L%u\n", s->label); break;
            case Stmt::Kind::Label: fprintf(stderr, "Label L%u\n", s->label); break;
            case Stmt::Kind::Comment: fprintf(stderr, "Comment %s\n", s->comment.c_str()); break;
            case Stmt::Kind::Switch: fprintf(stderr, "Switch\n"); break;
            case Stmt::Kind::For: fprintf(stderr, "For cond=v%d negate=%d\n", int(s->cond), int(s->negate)); break;
        }
        dump_ast(fn_, s->for_init, depth + 1);
        dump_ast(fn_, s->body, depth + 1);
        dump_ast(fn_, s->for_step, depth + 1);
        dump_ast(fn_, s->else_body, depth + 1);
        for (const auto& c : s->cases) dump_ast(fn_, c.body, depth + 1);
    }
}
}  // namespace

StructuredFunction structure(SsaFunction& fn, DiagnosticSink& diag) {
    Structurizer s(fn, diag);
    auto r = s.run();
    if (binoryx_env::get("BINORYX_DEBUG_AST")) {
        fprintf(stderr, "=== AST %s ===\n", fn.name.c_str());
        dump_ast(fn, r.body, 0);
    }
    return r;
}

}  // namespace binoryx
