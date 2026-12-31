// BINORYX — C11 code generation.
// SPDX-License-Identifier: MIT
//
// The generator works from the SSA value graph and the structured AST. Values
// that are safe to inline are inlined (this is what removes the artificial
// temporaries); values with side effects or repeated memory reads are
// materialised into named variables.

#include "binoryx/codegen/c_codegen.hpp"

#include "binoryx/analyses/naming.hpp"
#include "binoryx/analysis/string_evidence.hpp"
#include "binoryx/core/core.hpp"

#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <map>
#include <mutex>
#include <set>
#include <sstream>
#include <unordered_map>

#include "binoryx/architecture/arch.hpp"
#include "binoryx/codegen/intrinsic_helpers.hpp"
#include "binoryx/ast/bridge.hpp"
#include "binoryx/ast/c_printer.hpp"
#include "binoryx/ast/passes.hpp"

namespace binoryx {
namespace {

// C operator precedence (C11 6.5), higher binds tighter. Every generated
// sub-expression is parenthesised from this table alone: a node is wrapped
// when its own precedence is below the precedence its context requires, and
// the right operand of a left-associative operator requires one level more
// than the left, so `a - (b - c)` and `a << (b + c)` keep their grouping
// while `a + b * c` needs no parentheses at all. The full table, including
// levels this generator does not emit, is:
//
//   postfix  () [] . -> ++ --            P_Prim (primary/postfix)
//   unary    ! ~ + - * & sizeof cast     P_Unary
//   * / %                                P_Mul
//   + -                                  P_Add
//   << >>                                P_Shift
//   < <= > >=                            P_Rel
//   == !=                                P_Eq
//   &                                    P_And
//   ^                                    P_Xor
//   |                                    P_Or
//   &&                                   (not generated: comparisons are values)
//   ||                                   (not generated)
//   ?:                                   P_Ternary (Select, always parenthesised)
//   assignment, comma                    (statements, never sub-expressions)
//
// The precedence that matters is the precedence of the *rendered* text, not
// of the IR node: a constant naming a recovered object renders as
// `data_4010 + 16`, an additive expression, even though a constant is a
// primary. Rendering paths below therefore wrap by their rendered form.
enum Prec : int {
    P_Ternary = 0,
    P_Or = 1,
    P_Xor = 2,
    P_And = 3,
    P_Eq = 4,
    P_Rel = 5,
    P_Shift = 6,
    P_Add = 7,
    P_Mul = 8,
    P_Unary = 9,
    P_Prim = 10,
};

std::string wrap_prec(const std::string& s, int rendered_prec, int parent_prec) {
    return rendered_prec < parent_prec ? "(" + s + ")" : s;
}

int precedence_of(Op op) {
    switch (op) {
        case Op::Or: return P_Or;
        case Op::Xor: return P_Xor;
        case Op::And: return P_And;
        case Op::Eq:
        case Op::Ne: return P_Eq;
        case Op::Lt:
        case Op::Le:
        case Op::Gt:
        case Op::Ge:
        case Op::ULt:
        case Op::ULe:
        case Op::UGt:
        case Op::UGe: return P_Rel;
        case Op::Shl:
        case Op::Shr:
        case Op::Sar: return P_Shift;
        case Op::Add:
        case Op::Sub: return P_Add;
        case Op::Mul:
        case Op::SDiv:
        case Op::UDiv:
        case Op::SMod:
        case Op::UMod: return P_Mul;
        case Op::Neg:
        case Op::Not: return P_Unary;
        default: return P_Prim;
    }
}

const char* binop_text(Op op) {
    switch (op) {
        case Op::Add: return "+";
        case Op::Sub: return "-";
        case Op::Mul: return "*";
        case Op::SDiv: return "/";
        case Op::UDiv: return "/";
        case Op::SMod: return "%";
        case Op::UMod: return "%";
        case Op::And: return "&";
        case Op::Or: return "|";
        case Op::Xor: return "^";
        case Op::Shl: return "<<";
        case Op::Shr: return ">>";
        case Op::Sar: return ">>";
        case Op::Eq: return "==";
        case Op::Ne: return "!=";
        case Op::Lt: return "<";
        case Op::Le: return "<=";
        case Op::Gt: return ">";
        case Op::Ge: return ">=";
        case Op::ULt: return "<";
        case Op::ULe: return "<=";
        case Op::UGt: return ">";
        case Op::UGe: return ">=";
        default: return "?";
    }
}

bool is_unsigned_op(Op op) {
    switch (op) {
        case Op::Shr:
        case Op::UDiv:
        case Op::UMod:
        case Op::ULt:
        case Op::ULe:
        case Op::UGt:
        case Op::UGe: return true;
        default: return false;
    }
}

// Escape recovered text as a C string literal body.  Only printable text
// plus the whitespace a format string carries reaches here (see
// literal_text_of), so no hex escapes are needed.
std::string escape_c_literal(const std::string& text) {
    std::string esc;
    for (char c : text) {
        switch (c) {
            case '"': esc += "\\\""; break;
            case '\\': esc += "\\\\"; break;
            case '\n': esc += "\\n"; break;
            case '\t': esc += "\\t"; break;
            case '\r': esc += "\\r"; break;
            default: esc.push_back(c); break;
        }
    }
    return esc;
}

bool literal_text_ok(const std::string& text) {
    if (text.size() < 3) return false;
    size_t letters = 0;
    // Codepoint test: valid UTF-8 (Arabic and every other script) is
    // literal text; invalid bytes are not, however printable their
    // neighbours are.  escape_c_literal passes the bytes through, so
    // the literal recompiles byte-identical under a UTF-8 source
    // charset (the output's charset).
    for (size_t i = 0; i < text.size();) {
        uint32_t cp = 0;
        const size_t len = utf8_sequence_len(
            reinterpret_cast<const uint8_t*>(text.data()) + i,
            text.size() - i, &cp);
        if (!len) return false;
        if (cp < 0x80 &&
            !((cp >= 0x20 && cp <= 0x7e) || cp == '\n' || cp == '\t' ||
              cp == '\r'))
            return false;
        if (utf8_is_letter(cp)) ++letters;
        i += len;
    }
    return letters >= 2;
}

// The plain C string starting at `delta` inside a recovered object, when
// the object proves one is there: a recovered plain string (its suffix at
// a string boundary), or a data blob whose bytes at a NUL boundary form a
// terminated printable string -- the .rodata cluster a format string lives
// in, which the scan emits as one data_* array.  Writable objects keep
// their name (a literal cannot be written through), and encrypted strings
// keep theirs (the name carries the key provenance).
bool literal_text_of(const RecoveredString& rs, uint64_t delta, std::string& out) {
    if (rs.writable) return false;
    if (rs.is_string && rs.key == 0 && rs.xor_key.empty()) {
        if (delta >= rs.text.size()) return false;
        if (delta > 0 && rs.text[size_t(delta) - 1] != '\0') return false;
        std::string text = rs.text.substr(size_t(delta));
        const size_t nul = text.find('\0');
        if (nul != std::string::npos) text.resize(nul);
        if (!literal_text_ok(text)) return false;
        out = std::move(text);
        return true;
    }
    if (!rs.is_string && delta < rs.bytes.size() &&
        (delta == 0 || rs.bytes[size_t(delta) - 1] == 0)) {
        std::string text;
        for (size_t i = size_t(delta); i < rs.bytes.size() && rs.bytes[i] != 0; ++i)
            text.push_back(char(rs.bytes[i]));
        if (size_t(delta) + text.size() >= rs.bytes.size()) return false;
        if (!literal_text_ok(text)) return false;
        out = std::move(text);
        return true;
    }
    return false;
}

class CGen {
public:
    CGen(SsaFunction& fn, const StructuredFunction& sf, const CodegenOptions& opt)
        : fn_(fn), sf_(sf), opt_(opt) {
        build_index();
    }

    FunctionText run();

private:
    void build_index();
    void count_uses();
    void decide_materialisation();
    void materialise_value(ValueId v, uint32_t owner);
    void number_positions();
    void walk_positions(const std::vector<StmtPtr>& body, int& pos);
    void note_use(ValueId v, int pos, bool force_top, std::set<ValueId>& seen);
    void collect_read_vars(ValueId v, std::set<uint32_t>& out, std::set<ValueId>& seen) const;
    bool materialise_stale_reads();
    // Backward liveness over the structured AST and the dead-assignment
    // decisions derived from it (see compute_dead_defs). The idea is the
    // one angr's clinic applies on its AIL graph (s_liveness live-in/out
    // sets, dead assignment removal in the simplifier), reimplemented
    // here on BINORYX's structured statement tree: a definition whose
    // target is not live on any successor path is not emitted, a copy
    // into a dead cell is dropped, and a materialised value whose only
    // live destination is the cell it is copied into is written straight
    // to that cell. No angr code is used; angr is BSD-2-Clause and this
    // is a clean-room implementation of the standard dataflow equations.
    void compute_dead_defs();
    void build_temp_redirects();
    void build_inline_temps();
    // True when a snapshot write emitted in `written_ctx` runs on every
    // path reaching the current emission context (see definition).
    bool owner_write_available(const std::string& written_ctx) const;
    void mark_stale_reads();
    bool reads_var_of(ValueId id, const std::set<uint32_t>& vars) const;
    // True when re-expanding `id` would repeat a call/intrinsic anywhere
    // inside it, not only when the node itself is the call (`n * fact(n-1)`
    // is a Mul whose expansion calls fact every time it is printed).
    bool contains_side_effect(ValueId id) const;
    std::string var_name(uint32_t id) const {
        return id < fn_.vars.size() ? fn_.vars[id].name : "?";
    }
    std::string ctype_of(uint8_t width, bool sgn) const { return ArchInfo::ctype(width, sgn); }

    // How the value being rendered is consumed at this site. A bare immediate
    // whose value happens to fall inside a data section is not an address:
    // `x & 0x3ff`, `x * 1000` and `x + 1000` are integers even when 0x3ff or
    // 1000 lands inside `.dynstr`/`.rodata`, and rewriting them as
    // `(uintptr_t)data_3e8` corrupts the value. A constant may only be
    // written as the recovered object it names where the use proves it is
    // that object's address (Address: dereferenced, or the base of a
    // dereferenced sum), or where it flows to a sink that may take a pointer
    // and the data-flow label below proves it is an address (Pointer: call
    // argument, return, stored value, assignment). Everywhere else (Value)
    // it stays a number.
    enum class Ctx : uint8_t { Value, Pointer, Address };
    // What the value graph proves about a node's consumption, propagated
    // backwards from the sinks: dereference proves Address, an arithmetic
    // operand proves Integer, a call argument proves nothing.
    enum class Use : uint8_t { Unknown, Address, Integer, Both };

    std::string expr(ValueId id, int parent_prec = 0, bool allow_materialised = true,
                     Ctx ctx = Ctx::Value);
    std::string cond_expr(ValueId id, bool negate);
    bool stmt_emits(const Stmt& s) const;
    bool stmt_terminates(const Stmt& s) const;
    bool array_ref(ValueId addr, uint8_t width, std::string& out);
    // --- advanced type recovery (evidence-based, semantics-preserving) ---
    // Qualification (analyse_object_types): a base is claimed as a struct
    // only with >=2 distinct constant-offset fields seen in >=3 accesses,
    // no width conflict at any offset, no scaled indexing of the same
    // base, fields non-overlapping and naturally aligned; otherwise the
    // access renders as plain address arithmetic and no layout is
    // claimed.  Evidence is per-function access patterns only: layouts
    // are not merged across functions by cross-reference in 0.6.0, and
    // field names/types beyond width are not inferred.  The vtable form
    // likewise requires the exact dispatch shape (loaded vptr + constant
    // pointer-sized slot, called) and is labelled "vtable-like".
    // A base (pointer variable, frame object, recovered global, or a
    // pointer loaded from memory) accessed at several constant offsets
    // with consistent, non-overlapping, naturally aligned widths is a
    // struct-like object: those accesses render as `->field_<off>` through
    // a recovered `struct binoryx_obj_<layout-hash>` definition. A scaled
    // index (`base + i * stride`, stride a multiple of the access width)
    // is an array access and renders as a typed `((T *)base)[i]`. An
    // indirect call gets a named function-pointer type by arity, and a
    // call through `*(vptr + slot * ptr_width)` -- the vtable dispatch
    // shape -- renders through a recovered vtable struct. Every rendering
    // is the same address arithmetic the generic form emitted, only typed;
    // no layout is claimed without the accesses that prove it (see
    // analyse_object_types for the qualification rules).
    struct ObjectType {
        std::map<int64_t, uint8_t> fields;  // offset -> width
        int accesses = 0;
        bool conflict = false;  // overlapping / inconsistent-width fields
        bool indexed = false;   // also indexed: array-of-struct, not claimed
        bool qualified = false;
        std::string type_name;
        std::string definition;
    };
    void analyse_object_types();
    // Parse an address into (base key, base value, constant offset).
    // Returns false when the address has no recognisable object base.
    bool object_base(ValueId addr, std::string& key, ValueId& base,
                     int64_t& offset, bool* traced = nullptr) const;
    std::string object_base_expr(const std::string& key, ValueId base);
    bool field_ref(ValueId addr, uint8_t width, std::string& out);
    bool typed_array_ref(ValueId addr, uint8_t width, std::string& out);
    std::string fnptr_type(size_t argc);
    // Follow copy chains through single-definition temp variables to the
    // value that produced a pointer (e.g. a vtable slot load copied into
    // the register the indirect call jumps through).
    ValueId resolve_value(ValueId id) const;
    std::string vtable_type(int64_t slot, size_t argc);
    // Typed rendering of a vtable slot load itself, at its own site.
    bool vtable_slot_ref(ValueId id, const Value& load, std::string& out);
    // Vtable dispatch callee text for an indirect call, or "" when the
    // target is not the `*(vptr + slot)` shape.
    std::string vtable_callee(const Value& call);

    void analyse_uses();
    Use use_of(ValueId id) const {
        return (id != kNoValue && size_t(id) < use_.size()) ? use_[size_t(id)] : Use::Unknown;
    }
    uint8_t ptr_width() const { return arch_info(fn_.arch).pointer_width; }
    // The recovered object containing `x` (exact start preferred, otherwise
    // the containing object with the closest start); `delta` is the offset.
    const RecoveredString* recovered_object(uint64_t x, uint64_t& delta) const;
    bool const_in_recovered(ValueId id) const;
    // True when `id` is provably the address side of a sum (a dereferenced
    // value, `&local`, a loaded/called pointer, a sum with a proven base),
    // as opposed to an index or offset. A bare variable is not proof: an
    // index variable is marked address-used by type recovery just like a
    // pointer variable, so only its data-flow label can tell them apart.
    bool strong_address(ValueId id, int depth = 0) const;
    // Which operand of an Add/Sub is the base address, or -1 when neither
    // side is provably the base. The other operand is an index/offset and
    // its constants stay numeric.
    int base_operand(const Value& v, int depth = 0) const;
    // A constant addend is the base of `const + other` only when `other` is
    // not itself a proven address; a narrower-than-pointer constant also
    // needs an index-shaped other side, because a 32-bit immediate next to a
    // bare variable is an offset (`p + 0x400`), not a materialised address.
    bool const_base_ok(ValueId const_id, ValueId other) const;

    // Resolve `base` to a recovered data object, including when it points into
    // the middle of one; `delta` receives the byte displacement.
    bool recovered_ref(uint64_t base, std::string& name, uint64_t& delta) const;
    // Render one operand of a binary operator. `req_prec` is the precedence
    // the context requires (the operator's own level for its left operand,
    // one more for its right, by left-associativity).
    std::string operand(ValueId id, uint8_t width, bool sgn, Ctx ctx = Ctx::Value,
                        int req_prec = P_Unary);
    void uniquify_var_names();
    std::string reloc_patch_unit();
    std::string reloc_patch_unit_uncached();
    void emit_stmt(const Stmt& s, int indent);
    void emit_body(const std::vector<StmtPtr>& body, int indent);
    void line(const std::string& text, int indent) {
        out_ << std::string(size_t(indent) * 4, ' ') << text << "\n";
    }
    bool is_phi_var(uint32_t var) const { return phi_vars_.count(var) > 0; }
    std::string signature_string() const;

    SsaFunction& fn_;
    const StructuredFunction& sf_;
    CodegenOptions opt_;
    std::ostringstream out_;
    std::map<uint32_t, std::vector<ValueId>> value_uses_;
    std::unordered_map<uint32_t, int> use_count_;
    std::set<ValueId> materialised_;              // value -> rendered as a variable
    // The variable each side-effecting value was first written out as, so a
    // second destination for the same call becomes a copy instead of a second
    // call.
    // value -> (owner, emission context) first written out, so a second
    // destination for the same call in the same context becomes a copy
    // instead of a second call. A different context (another branch, loop
    // body or labelled block) is a different execution path: the first
    // write may never have run there, so the value is written again.
    std::map<ValueId, std::pair<uint32_t, std::string>> emitted_side_effects_;
    std::set<std::tuple<ValueId, uint32_t, std::string>> emitted_var_values_;
    std::string emit_context_;
    int emit_context_counter_ = 0;
    std::unordered_map<ValueId, uint32_t> value_var_;
    std::unordered_map<ValueId, uint32_t> mat_owner_;
    // Materialised value -> identical materialised value whose snapshot
    // variable it shares (see materialise_value).
    std::unordered_map<ValueId, ValueId> mat_alias_;
    // Identical-expression index over materialised values, built before
    // emission: a rebuilt copy of a pinned expression (a flags snapshot
    // that recomputes `result << 1` instead of naming the update value)
    // renders as the pinned variable when that variable was already
    // written in an enclosing emission context.
    std::map<std::vector<uint64_t>, ValueId> identical_mat_;
    // Codegen-created snapshot variables for materialised values whose
    // natural owner is a reused register/stack cell (see materialise_value).
    std::set<uint32_t> fresh_vars_;
    std::unordered_map<ValueId, uint32_t> fresh_owner_of_;
    std::unordered_map<uint32_t, ValueId> snapshot_value_;  // snapshot temp -> parked value
    std::unordered_map<ValueId, int> stmt_uses_;
    std::vector<Use> use_;        // per-value data-flow label, from analyse_uses()
    mutable std::unordered_map<uint64_t, std::pair<const RecoveredString*, uint64_t>>
        recovered_cache_;
    mutable uint64_t recovered_max_len_ = 0;
    mutable bool recovered_max_len_done_ = false;
    std::set<uint32_t> phi_vars_;
    std::set<ValueId> phi_edge_values_;
    // (var, value) pairs that are real SSA definition sites, and pairs that
    // only exist as phi incoming edges. A structured Def matching the second
    // but not the first is an edge copy the structurizer invented: it moves
    // an already-computed value into the phi variable, it does not recompute
    // it (see emit_stmt).
    std::set<std::pair<uint32_t, ValueId>> ssa_def_pairs_;
    std::set<std::pair<uint32_t, ValueId>> phi_incoming_pairs_;
    // (value, owner) snapshot writes already emitted, with the emission
    // context of each write. A write in a sibling branch does not make the
    // snapshot available on this path: emission order is not execution
    // order, and skipping the write here would read it uninitialised.
    std::map<std::pair<ValueId, uint32_t>, std::vector<std::string>>
        owner_written_;
    // Cell -> snapshot variable substituted while rendering one do-while
    // condition (see the Loop case in emit_stmt).
    std::map<uint32_t, uint32_t> cond_subst_;
    std::unordered_map<ValueId, uint32_t> phi_var_of_value_;
    // value -> phi variable it is assigned to (a loop-carried update)
    std::unordered_map<ValueId, uint32_t> phi_def_values_;
    std::unordered_map<uint32_t, ValueId> phi_value_of_var_;
    std::unordered_map<ValueId, int> def_pos_;
    std::map<uint32_t, std::vector<int>> var_def_pos_;
    std::unordered_map<ValueId, std::vector<int>> use_pos_;
    // Structured loop spans in the same linearised positions, so stale-read
    // analysis can see the back edge: a use inside a loop also executes
    // after everything the loop body writes, on the next iteration.
    std::vector<std::pair<int, int>> loop_span_;
    std::vector<int> loop_stack_;
    std::set<uint32_t> needed_vars_;
    std::set<uint32_t> declared_;
    // Dead-assignment elimination (the AILSimplifier/SPropagator idea from
    // angr, reimplemented here): a snapshot/temp variable that emission
    // writes but never reads back, whose defining expressions contain no
    // call or intrinsic, is dead. Emission is repeated with dead owners
    // suppressed until no new dead owner appears, so removing a dead copy
    // can in turn kill the copy it read. Only single-purpose temp/fresh
    // owners qualify: register/stack/phi cells may be read by name or be
    // live out, so they are never eliminated this way.
    std::set<uint32_t> read_vars_;   // vars rendered as rvalues, this pass
    std::set<uint32_t> dead_owners_; // computed after the first pass
    // Read attribution for the liveness closure: reads while rendering a
    // definition's RHS are attributed to its owner, reads anywhere else
    // (store, return, condition) are live roots. One closure computation
    // then replaces iterated re-emission.
    std::set<uint32_t> sink_reads_;
    std::map<uint32_t, std::set<uint32_t>> owner_reads_;
    std::vector<uint32_t> read_attrib_;
    struct WrittenOwner {
        bool side_effecting = false;
        bool cell_copy = false;
    };
    std::map<uint32_t, WrittenOwner> written_owners_;
    void note_read_var(uint32_t id) {
        declared_.insert(id);
        read_vars_.insert(id);
        if (read_attrib_.empty())
            sink_reads_.insert(id);
        else
            owner_reads_[read_attrib_.back()].insert(id);
    }
    // Last single assignment line emitted, for redundant-assignment
    // elimination: the same value written to the same variable again with
    // nothing emitted in between (same emission context) is provably dead,
    // even when it is a load -- no intervening statement can have changed
    // memory or the variable.
    bool last_assign_valid_ = false;
    uint32_t last_assign_lhs_ = 0;
    ValueId last_assign_value_ = kNoValue;
    std::string last_assign_ctx_;
    // Identity of the last assignment's expression, so a rebuilt copy of
    // the same load/copy (a distinct SSA node over the same operands) is
    // also recognised as the same write. Only used when neither side
    // contains a call/intrinsic: two distinct call nodes are two calls.
    std::string last_assign_key_;
    bool last_assign_side_effecting_ = false;
    static std::string assign_key(const Value& v) {
        std::string k = std::to_string(int(v.op)) + "/" +
                        std::to_string(v.width) + "/" +
                        (v.is_signed ? "1" : "0") + "/" +
                        std::to_string(v.extra) + "/" + v.name + "/" +
                        std::to_string(v.target);
        for (ValueId a : v.args) k += "/" + std::to_string(a);
        return k;
    }
    std::map<int64_t, uint32_t> stack_offset_var_;
    std::map<uint64_t, uint32_t> global_var_;
    std::map<std::string, ObjectType> object_types_;  // by base key
    bool object_types_done_ = false;
    // Vtable slot loads proven safe to render at the call site instead of
    // materialising into a temp (see decide_materialisation).
    std::set<ValueId> vtable_inline_;
    bool vtable_inline_done_ = false;
    // Typed rendering recurses through base loads; temp tracing can make
    // that graph cyclic (two cells defined through each other), so the
    // typed forms stop nesting past a small depth and fall back to the
    // generic rendering, which names the temp and terminates.
    int typed_render_depth_ = 0;
    std::map<uint32_t, std::vector<ValueId>> var_defs_;  // var -> Def values
    std::set<int64_t> addr_taken_offsets_;   // stack offsets with an AddrOf
    std::map<int64_t, int> addr_taken_count_;
    std::set<int64_t> store_written_offsets_;  // stack offsets stored via &slot
    std::map<int64_t, std::vector<ValueId>> store_values_by_offset_;
    // Slot load -> call arity, for loads that reach an indirect call
    // through copy chains (computed in analyse_object_types).
    std::map<ValueId, int> vtable_slot_loads_;
    std::set<std::string> used_type_defs_;  // struct/typedef definitions to emit
    std::map<std::string, int> externals_;
    std::vector<std::string> globals_;
    std::set<uint64_t> emitted_globals_;
    bool needs_indirect_call_ = false;
    // Dead-assignment decisions from compute_dead_defs, keyed by the
    // structured Def node. dead_defs_: emit nothing (pure) or, when the
    // node is also in bare_call_defs_, emit the right-hand side as a
    // bare expression statement so a call still runs exactly once.
    // dead_copy_defs_: write the materialised owner, drop the copy into
    // the (dead) defining cell. coalesce_defs_: write the defining cell
    // directly and drop the materialised owner variable.
    std::set<const Stmt*> dead_defs_;
    std::set<const Stmt*> bare_call_defs_;
    std::set<const Stmt*> dead_copy_defs_;
    std::set<const Stmt*> coalesce_defs_;
    // Single-definition Temp variable -> materialised owner variable
    // holding the same value: reads of the temp name the owner instead
    // (copy propagation; the temp assignment then dies by liveness).
    std::unordered_map<uint32_t, uint32_t> temp_redirect_;
    // Single-definition, single-use Temp variable -> its defining value,
    // substituted at the use site (see build_inline_temps).
    std::unordered_map<uint32_t, ValueId> inline_temp_;
    std::set<uint32_t> inline_stack_;
};

void CGen::build_index() {
    for (const auto& v : fn_.vars) {
        if (v.storage == Var::Storage::Stack) stack_offset_var_[v.stack_off] = v.id;
        if (v.storage == Var::Storage::Global) global_var_[v.global_addr] = v.id;
    }
    for (const Value& v : fn_.values)
        if (v.op == Op::AddrOf) {
            addr_taken_offsets_.insert(int64_t(v.extra));
            ++addr_taken_count_[int64_t(v.extra)];
        }
    for (const auto& b : fn_.blocks)
        for (const auto& s : b.stmts) {
            if (s.kind != SsaStmt::Kind::Store || s.addr == kNoValue) continue;
            const Value& a = fn_.values[s.addr];
            if (a.op == Op::AddrOf) {
                store_written_offsets_.insert(int64_t(a.extra));
                store_values_by_offset_[int64_t(a.extra)].push_back(s.value);
            } else if (a.op == Op::Add && a.args.size() == 2) {
                for (int k = 0; k < 2; ++k) {
                    const Value& x = fn_.values[a.args[size_t(k)]];
                    const Value& y = fn_.values[a.args[size_t(1 - k)]];
                    if (x.op == Op::AddrOf && y.op == Op::Const) {
                        const int64_t off = int64_t(x.extra) + int64_t(y.imm);
                        store_written_offsets_.insert(off);
                        store_values_by_offset_[off].push_back(s.value);
                    }
                }
            }
        }
    for (const auto& b : fn_.blocks) {
        for (const auto& s : b.stmts) {
            if (s.kind == SsaStmt::Kind::Phi) {
                phi_vars_.insert(s.var);
                phi_var_of_value_[s.value] = s.var;
                phi_value_of_var_[s.var] = s.value;
                for (ValueId in : s.incoming)
                    if (in != kNoValue) {
                        phi_edge_values_.insert(in);
                        phi_incoming_pairs_.insert({s.var, in});
                        // Only a value that actually flows into the phi is a
                        // loop-carried update of that variable. A reload that
                        // merely lands in the same register inside the loop
                        // (`result = data` restoring a spilled pointer, or
                        // `result = dst` before a compare) is not: claiming
                        // it for the phi variable makes every expansion of
                        // that value render the register name, so two
                        // distinct reloads compare as `result >= result` and
                        // a post-loop store addresses through whatever the
                        // loop last left in the register.
                        phi_def_values_.emplace(in, s.var);
                    }
            }
            if (s.kind == SsaStmt::Kind::Def) {
                ssa_def_pairs_.insert({s.var, s.value});
                value_var_.emplace(s.value, s.var);
                var_defs_[s.var].push_back(s.value);
                if (s.var < fn_.vars.size() && fn_.vars[s.var].snapshot)
                    snapshot_value_[s.var] = s.value;
            }
        }
    }
}

void CGen::count_uses() {
    // Statement-level use counts: a value referenced by two different
    // statements must be materialised, because re-expanding it at the second
    // statement re-reads memory the first may have changed.
    for (const auto& b : fn_.blocks) {
        for (const auto& s : b.stmts) {
            std::set<ValueId> here;
            auto note = [&](ValueId id) {
                if (id == kNoValue) return;
                here.insert(id);
                for (ValueId a : fn_.values[id].args)
                    if (a != kNoValue) here.insert(a);
            };
            if (s.kind == SsaStmt::Kind::Def) note(s.value);
            if (s.kind == SsaStmt::Kind::Store) { note(s.addr); note(s.value); }
            if (s.kind == SsaStmt::Kind::Ret && s.ret.has_value()) note(*s.ret);
            for (ValueId id : here) ++stmt_uses_[id];
        }
        if (b.cond != kNoValue) ++stmt_uses_[b.cond];
    }

    auto bump = [&](ValueId id) {
        if (id == kNoValue) return;
        ++use_count_[id];
    };
    for (const auto& v : fn_.values)
        for (ValueId a : v.args) bump(a);
    for (const auto& b : fn_.blocks) {
        for (const auto& s : b.stmts) {
            bump(s.addr);
            if (s.kind == SsaStmt::Kind::Store) bump(s.value);
            if (s.kind == SsaStmt::Kind::Ret && s.ret.has_value()) bump(*s.ret);
            for (ValueId in : s.incoming) bump(in);
        }
        bump(b.cond);
    }
}

void CGen::decide_materialisation() {
    // Vtable slot loads that may render at the call site: the load's only
    // use is one indirect call, the call is a direct definition in the
    // same block after the load's definition, and nothing between them
    // can change the slot or the address it is loaded through (no store,
    // no call, no write to a variable the address reads, no side-effecting
    // call argument whose evaluation order could interleave). Moving the
    // load to the call is then value-preserving, and the dispatch renders
    // through the recovered vtable type instead of an anonymous temp.
    if (!vtable_inline_done_) {
        vtable_inline_done_ = true;
        // Definition site (block, statement) per value, built once: a
        // per-call scan of every block is quadratic on large functions,
        // and decide_materialisation runs in a loop.
        std::map<ValueId, std::pair<size_t, size_t>> def_site;
        for (size_t bi = 0; bi < fn_.blocks.size(); ++bi)
            for (size_t si = 0; si < fn_.blocks[bi].stmts.size(); ++si) {
                const SsaStmt& st = fn_.blocks[bi].stmts[si];
                if (st.kind == SsaStmt::Kind::Def)
                    def_site.emplace(st.value, std::make_pair(bi, si));
            }
        for (size_t ci = 0; ci < fn_.values.size(); ++ci) {
            const Value& call = fn_.values[ci];
            if (call.op != Op::Call || call.target == kNoValue) continue;
            const ValueId load_id = call.target;
            if (use_count_[load_id] != 1) continue;
            const Value& load = fn_.values[load_id];
            if (load.op != Op::Load || load.args.empty() ||
                load.width != ptr_width() || load.extra == 1)
                continue;
            std::string key;
            ValueId base = kNoValue;
            int64_t off = 0;
            if (!object_base(load.args[0], key, base, off)) continue;
            if (key.empty() || key[0] != 'l' || off < 0 ||
                off % ptr_width() != 0 || off / ptr_width() > 64)
                continue;
            bool args_pure = true;
            for (ValueId a : call.args)
                if (contains_side_effect(a)) args_pure = false;
            if (!args_pure) continue;
            // Variables the slot address reads.
            std::set<uint32_t> addr_vars;
            {
                std::vector<ValueId> work{load.args[0]};
                std::set<ValueId> seen;
                while (!work.empty()) {
                    const ValueId cur = work.back();
                    work.pop_back();
                    if (cur == kNoValue || !seen.insert(cur).second) continue;
                    const Value& cv = fn_.values[cur];
                    if (cv.op == Op::Var || cv.op == Op::Phi ||
                        cv.op == Op::Reg)
                        addr_vars.insert(uint32_t(cv.extra));
                    for (ValueId a : cv.args) work.push_back(a);
                }
            }
            auto lit = def_site.find(load_id);
            auto cit = def_site.find(ValueId(ci));
            if (lit == def_site.end() || cit == def_site.end() ||
                lit->second.first != cit->second.first ||
                cit->second.second <= lit->second.second)
                continue;
            const auto& blk = fn_.blocks[lit->second.first];
            bool safe = true;
            for (size_t si = lit->second.second + 1;
                 si < cit->second.second && safe; ++si) {
                const SsaStmt& s = blk.stmts[si];
                if (s.kind == SsaStmt::Kind::Store) safe = false;
                if (s.kind == SsaStmt::Kind::Def) {
                    if (contains_side_effect(s.value)) safe = false;
                    if (addr_vars.count(s.var)) safe = false;
                }
            }
            if (safe) vtable_inline_.insert(load_id);
        }
    }
    // A phi variable is only worth writing back if one of its merged values is
    // actually read (a variable can have a phi in several blocks).
    for (const auto& b : fn_.blocks)
        for (const auto& st : b.stmts)
            if (st.kind == SsaStmt::Kind::Phi && use_count_[st.value] > 0)
                needed_vars_.insert(st.var);
    for (size_t i = 0; i < fn_.values.size(); ++i) {
        const Value& v = fn_.values[i];
        const int uses = use_count_[ValueId(i)];
        auto it = value_var_.find(ValueId(i));
        if (it == value_var_.end()) continue;
        const uint32_t var = it->second;
        // An instruction-level helper is pure arithmetic: re-expanding it at a
        // second use recomputes the same value from the same operands, so it may
        // be inlined freely. That matters because a value that is written both to
        // a register and to the stack slot it is spooled to has two defining
        // statements, and materialising it into one of them would read that
        // storage back after the other use had already overwritten it.
        const bool pure_helper = (v.op == Op::Call && is_intrinsic_helper(v.name));
        const bool side_effecting =
            !pure_helper &&
            (v.op == Op::Load || contains_side_effect(ValueId(i)));
        // A call always runs; a load or phi is materialised when it is read
        // more than once, so that memory is not touched twice.
        // Re-expanding a value that reads memory is unsafe once another
        // statement may have written it; pure arithmetic is safe to inline and
        // keeps the output readable.
        bool reads_memory = false;
        {
            std::vector<ValueId> work{ValueId(i)};
            std::set<ValueId> seen;
            while (!work.empty()) {
                const ValueId cur = work.back();
                work.pop_back();
                if (cur == kNoValue || !seen.insert(cur).second) continue;
                const Value& cv = fn_.values[cur];
                if (cv.op == Op::Load) { reads_memory = true; break; }
                for (ValueId a : cv.args) work.push_back(a);
            }
        }
        const bool many_statements =
            (reads_memory || contains_side_effect(ValueId(i))) &&
            stmt_uses_[ValueId(i)] >= 2;
        // A loop-carried update must be read back from the variable: re-expanding
        // `n - 8` after the body already subtracted would subtract twice. A phi
        // that is merely *copied* into another variable is not an update: the
        // copy's destination is a different variable that the loop may well
        // overwrite before the value is read, so the phi keeps the variable it
        // already lives in.
        // Constants, live-in variables and addresses render as themselves at
        // any use site; materialising them into the phi variable would make
        // unrelated uses of the same node read the loop variable instead.
        const bool def_to_phi = phi_def_values_.count(ValueId(i)) != 0 &&
                                v.op != Op::Phi && v.op != Op::Const && v.op != Op::Var &&
                                v.op != Op::AddrOf;
        if (binoryx_env::get("BINORYX_DEBUG_MAT") && many_statements)
            fprintf(stderr, "MAT v%zu op=%d stmts=%d uses=%d\n", i, int(v.op),
                    stmt_uses_[ValueId(i)], uses);
        // A frame-object load (extra=1, set by the SSA builder) is parked in
        // a fresh temp at the read point: it must be written there, or the
        // temp is read uninitialised and the load would be re-done wherever
        // the expression expands, after stores/calls that change the frame.
        const bool parked_frame_load = (v.op == Op::Load && v.extra == 1);
        if (v.op == Op::Phi || (side_effecting && uses != 1) ||
            (side_effecting && uses > 1) || many_statements || def_to_phi ||
            parked_frame_load) {
            auto pv = phi_var_of_value_.find(ValueId(i));
            const uint32_t owner = def_to_phi
                                       ? phi_def_values_[ValueId(i)]
                                       : ((pv != phi_var_of_value_.end()) ? pv->second : var);
            if (binoryx_env::get("BINORYX_DEBUG_MAT"))
                fprintf(stderr, "MAT %s v%zu op=%d owner=%s def_to_phi=%d many=%d uses=%d\n",
                        fn_.name.c_str(), i, int(v.op), var_name(owner).c_str(),
                        int(def_to_phi), int(many_statements), uses);
            materialise_value(ValueId(i), owner);
        }
    }
    mark_stale_reads();
}

// A value that is inlined is rendered as the expression that produced it, and
// that expression names the variables its operands live in. If a later statement
// in the same block redefines one of those variables, the inlined copy reads the
// new value instead of the one it was computed from. `add $-8,%eax; jne` is the
// canonical case: the branch tests the result, so rendering the condition as
// `result - 8` re-reads `result` after the subtraction and subtracts twice.
//
// Writing such a value to its variable at the point where it is defined keeps the
// read on the old value, so the condition becomes `result != 0`.
void CGen::mark_stale_reads() {
    // A value can have more than one definition site. The AArch64 lifter re-reads
    // a register into a fresh temporary, and when that copy folds back to the
    // value the register already holds (`tmp7 = tmp1`, identical width) the SSA
    // builder emits a second Def binding the *same* value to a *different*
    // variable. The second site is not available where the value is first read:
    // writing the materialisation there reads a variable that is still
    // uninitialised, which is a stale operand in the opposite direction.
    //
    // SSA guarantees the dominating definition precedes every use, so the first
    // site in program order is the one that is live at the read. Positions are
    // linearised over the function (blocks by entry address, statements in
    // order) so "first" means first executed, not first in vector order.
    std::vector<size_t> order(fn_.blocks.size());
    for (size_t i = 0; i < order.size(); ++i) order[i] = i;
    std::stable_sort(order.begin(), order.end(), [&](size_t a, size_t b) {
        return fn_.blocks[a].start < fn_.blocks[b].start;
    });
    // value -> (position, variable) for every site that defines it, ascending.
    std::map<ValueId, std::vector<std::pair<int, uint32_t>>> sites;
    std::map<uint32_t, std::vector<int>> var_writes;   // var -> write positions
    std::map<ValueId, int> first_use;                 // value -> first read position
    std::map<ValueId, int> last_use;                  // value -> last read position
    int pos = 0;
    // The first position at which a value is read. An inlined value is read
    // wherever its expansion is, so its operands count as read there too; the
    // walk is a worklist because an operand chain can be long.
    auto note_read = [&](ValueId id) {
        std::vector<ValueId> work{id};
        while (!work.empty()) {
            const ValueId cur = work.back();
            work.pop_back();
            if (cur == kNoValue || size_t(cur) >= fn_.values.size()) continue;
            last_use[cur] = pos;
            if (!first_use.emplace(cur, pos).second) continue;
            for (ValueId a : fn_.values[cur].args) work.push_back(a);
        }
    };
    for (size_t bi : order) {
        const SsaBlock& blk = fn_.blocks[bi];
        for (const auto& s : blk.stmts) {
            ++pos;
            switch (s.kind) {
                case SsaStmt::Kind::Def:
                    sites[s.value].emplace_back(pos, s.var);
                    var_writes[s.var].push_back(pos);
                    note_read(s.value);
                    break;
                case SsaStmt::Kind::Phi:
                    var_writes[s.var].push_back(pos);
                    for (ValueId in : s.incoming) note_read(in);
                    break;
                case SsaStmt::Kind::Store:
                    note_read(s.addr);
                    note_read(s.value);
                    break;
                case SsaStmt::Kind::Ret:
                    if (s.ret.has_value()) note_read(*s.ret);
                    break;
                default: break;
            }
        }
        if (blk.cond != kNoValue) {
            ++pos;
            note_read(blk.cond);
        }
    }

    for (const auto& b : fn_.blocks) {
        // For every statement, the set of variables a later statement redefines.
        std::vector<std::set<uint32_t>> late(b.stmts.size());
        std::set<uint32_t> seen;
        for (size_t i = b.stmts.size(); i-- > 0;) {
            late[i] = seen;
            const SsaStmt& s = b.stmts[i];
            if (s.kind == SsaStmt::Kind::Def || s.kind == SsaStmt::Kind::Phi) seen.insert(s.var);
        }
        for (size_t i = 0; i < b.stmts.size(); ++i) {
            const SsaStmt& s = b.stmts[i];
            if (s.kind != SsaStmt::Kind::Def) continue;
            if (materialised_.count(s.value)) continue;
            if (late[i].empty() || !reads_var_of(s.value, late[i])) continue;
            // Write the value out at the earliest site whose variable still
            // holds it when it is first read; fall back to this statement's own
            // variable when every earlier site is clobbered first.
            uint32_t owner = s.var;
            auto sit = sites.find(s.value);
            if (sit != sites.end()) {
                auto fu = first_use.find(s.value);
                const int bound = (fu == first_use.end()) ? INT32_MAX : fu->second;
                for (const auto& site : sit->second) {
                    bool clobbered = false;
                    auto wit = var_writes.find(site.second);
                    if (wit != var_writes.end())
                        for (int q : wit->second)
                            if (q > site.first && q <= bound) { clobbered = true; break; }
                    if (clobbered) continue;
                    owner = site.second;
                    break;
                }
            }
            // Pin the snapshot in a variable of its own, never in a reused
            // register/stack cell: the owner chosen above was only checked
            // against clobbering up to the *first* use, so rendering later
            // uses as the cell name re-reads whatever the cell was last
            // assigned. materialise_value parks register/stack/param
            // owners in a fresh variable written at the defining site.
            materialise_value(s.value, owner);
        }
    }
    // A value bound to a register cell renders as that cell wherever it is
    // inlined, but the cell is reused: `mov x13,x11; and x11,x8,#28;
    // sub x12,x13,x11` rendered as `r_x13 = r_x11; r_x11 = len & 28;
    // mat = r_x11 - (len & 28)` -- the copy's value read back from the
    // overwritten cell, so the subtraction was zero and the loop it bounded
    // never terminated (21_string_algo). When a value's defining cell is
    // written again before the value's last read, pin the value in its own
    // snapshot variable at the defining site.
    for (const auto& [value, value_sites] : sites) {
        if (materialised_.count(value)) continue;
        const Value& v = fn_.values[value];
        if (v.op == Op::Phi || v.op == Op::Var || v.op == Op::Reg ||
            v.op == Op::Const || v.op == Op::AddrOf || v.op == Op::Load ||
            v.op == Op::Call || v.op == Op::Intrinsic)
            continue;
        auto lu = last_use.find(value);
        if (lu == last_use.end()) continue;
        for (const auto& site : value_sites) {
            bool clobbered = false;
            auto wit = var_writes.find(site.second);
            if (wit != var_writes.end())
                for (int q : wit->second)
                    if (q > site.first && q <= lu->second) { clobbered = true; break; }
            if (clobbered) {
                materialise_value(value, site.second);
                break;
            }
        }
    }
}

bool CGen::contains_side_effect(ValueId id) const {
    std::vector<ValueId> work{id};
    std::set<ValueId> visited;
    while (!work.empty()) {
        const ValueId cur = work.back();
        work.pop_back();
        if (cur == kNoValue || size_t(cur) >= fn_.values.size()) continue;
        if (!visited.insert(cur).second) continue;
        const Value& v = fn_.values[cur];
        if (v.op == Op::Call && !is_intrinsic_helper(v.name)) return true;
        if (v.op == Op::Intrinsic) return true;
        for (ValueId a : v.args) work.push_back(a);
    }
    return false;
}

// True when the inlined expansion of `id` reads a variable in `vars`.
bool CGen::reads_var_of(ValueId id, const std::set<uint32_t>& vars) const {
    std::vector<ValueId> work{id};
    std::set<ValueId> visited;
    while (!work.empty()) {
        const ValueId cur = work.back();
        work.pop_back();
        if (cur == kNoValue || !visited.insert(cur).second) continue;
        const Value& v = fn_.values[cur];
        if (v.op == Op::Var || v.op == Op::Phi || v.op == Op::Reg)
            if (vars.count(uint32_t(v.extra))) return true;
        for (ValueId a : v.args) work.push_back(a);
    }
    return false;
}

// Emission contexts are paths of nested regions (`/E3/W5`: else branch,
// then loop). A snapshot write is available at the current site when the
// two contexts first diverge at sequential regions — a loop that has
// finished, an if that follows it — because the write was emitted earlier
// in structured order and those regions run in sequence. It is not
// available when they diverge at alternative regions (then vs else,
// different switch cases): that write may never have run on this path,
// and skipping the write here would read the snapshot uninitialised.
// A prefix context (enclosing region, or a finished inner region such as
// a loop body whose exit edge is being copied) is available.
bool CGen::owner_write_available(const std::string& written_ctx) const {
    auto segments = [](const std::string& ctx) {
        std::vector<std::string> out;
        size_t start = 0;
        while (start < ctx.size()) {
            const size_t slash = ctx.find('/', start + 1);
            out.push_back(ctx.substr(start, slash == std::string::npos
                                                ? std::string::npos
                                                : slash - start));
            if (slash == std::string::npos) break;
            start = slash;
        }
        return out;
    };
    const std::vector<std::string> written = segments(written_ctx);
    const std::vector<std::string> current = segments(emit_context_);
    const size_t n = std::min(written.size(), current.size());
    for (size_t i = 0; i < n; ++i) {
        if (written[i] == current[i]) continue;
        const char w = written[i].size() > 1 ? written[i][1] : '?';
        const char c = current[i].size() > 1 ? current[i][1] : '?';
        if ((w == 'I' && c == 'E') || (w == 'E' && c == 'I')) return false;
        if (w == 'S' && c == 'S') return false;
        return true;
    }
    return true;
}

void CGen::materialise_value(ValueId v, uint32_t owner) {
    // A vtable slot load proven safe to render at its call site stays
    // inline, so the dispatch renders as `vptr->slot_N(...)`.
    if (vtable_inline_.count(v)) return;
    // An identical pure expression over the same SSA operands is the same
    // value, however many identities it acquired (a snapshot-temp clone in
    // the SSA builder, a CSE rebuild in a sibling branch). Sharing the
    // first identity's snapshot variable keeps one pinned copy: with a
    // variable per identity, a loop-carried update was materialised and
    // edge-copied twice and ran twice per iteration (fx_double_until).
    if (!materialised_.count(v)) {
        const Value& val = fn_.values[v];
        const bool shareable = val.op != Op::Phi && val.op != Op::Var &&
                               val.op != Op::Reg && val.op != Op::Const &&
                               val.op != Op::AddrOf && val.op != Op::Load &&
                               val.op != Op::Call && val.op != Op::Intrinsic &&
                               !contains_side_effect(v);
        if (shareable) {
            for (ValueId other : materialised_) {
                if (other == v) continue;
                const Value& o = fn_.values[other];
                if (o.op != val.op || o.width != val.width ||
                    o.is_signed != val.is_signed || o.args != val.args ||
                    o.extra != val.extra || o.name != val.name ||
                    o.target != val.target)
                    continue;
                auto mo = mat_owner_.find(other);
                if (mo == mat_owner_.end()) continue;
                mat_alias_[v] = other;
                materialised_.insert(v);
                mat_owner_[v] = mo->second;
                return;
            }
        }
    }
    // A register cell or stack slot is reused for unrelated values, so it
    // cannot be the snapshot variable for a materialised value: the value
    // would render as the cell name at every use, including uses after the
    // cell was overwritten (`out = c; ... *(out + r*12)` addressing through
    // a loop counter, or a fill byte that changes with the loop index).
    // Park such values in a fresh variable written at the defining site;
    // emit_stmt still writes the cell itself when the cell is a phi/stack
    // variable whose merged value is read by name. Phi values keep their
    // phi variable, and temp/global owners are already single-purpose.
    if (owner < fn_.vars.size() && fn_.values[v].op != Op::Phi) {
        const Var& ov = fn_.vars[owner];
        if ((ov.storage == Var::Storage::Register ||
             (ov.storage == Var::Storage::Stack && ov.extent == 0) ||
             ov.storage == Var::Storage::Param) &&
            !fresh_vars_.count(owner)) {
            auto it = fresh_owner_of_.find(v);
            if (it != fresh_owner_of_.end()) {
                owner = it->second;
            } else {
                Var fresh;
                fresh.storage = Var::Storage::Temp;
                fresh.width = fn_.values[v].width ? fn_.values[v].width : 8;
                fresh.is_signed = fn_.values[v].is_signed;
                // Unique against every existing name, not just fresh ones:
                // a debug local may already be called `mat12`, and two
                // declarations of one name do not compile.
                {
                    std::set<std::string> taken;
                    for (const auto& var : fn_.vars) taken.insert(var.name);
                    size_t n = fn_.vars.size();
                    do {
                        fresh.name = "mat" + std::to_string(n++);
                    } while (taken.count(fresh.name));
                }
                fresh.ctype = ctype_of(fresh.width, fresh.is_signed);
                owner = fn_.add_var(std::move(fresh));
                fresh_vars_.insert(owner);
                fresh_owner_of_[v] = owner;
            }
        }
    }
    if (binoryx_env::get("BINORYX_DEBUG_MAT"))
        fprintf(stderr, "MATSET %s v%u owner=%s\n", fn_.name.c_str(), v,
                var_name(owner).c_str());
    materialised_.insert(v);
    mat_owner_[v] = owner;
}

// ---------------------------------------------------------------------------
// Stale operands
// ---------------------------------------------------------------------------
// Inlining an expression repeats it at the use site, which is only faithful
// while the variables it names still hold what they held where the expression
// was built. A loop body breaks that: it stores into the very variable the
// loop-carried value was read from, so `n = n - 8` followed by a re-expanded
// `n - 8` subtracts twice, and `b = t; b = t + b` is not `b = t + a`. Values
// whose operands get overwritten between their definition and their use are
// therefore written to a variable of their own and read back from there.
void CGen::number_positions() {
    def_pos_.clear();
    var_def_pos_.clear();
    use_pos_.clear();
    loop_span_.clear();
    loop_stack_.clear();
    int pos = 0;
    walk_positions(sf_.body, pos);
}

void CGen::walk_positions(const std::vector<StmtPtr>& body, int& pos) {
    for (const auto& s : body) {
        if (!s) continue;
        std::set<ValueId> seen;
        switch (s->kind) {
            case Stmt::Kind::Def:
                // The definition itself expands its own value (that is what is
                // being assigned), so it counts as a use of everything below it.
                // A definition that is not written out assigns nothing, and must
                // not look like an overwrite of its variable.
                ++pos;
                def_pos_.emplace(s->value, pos);
                if (stmt_emits(*s)) {
                    var_def_pos_[s->var].push_back(pos);
                    auto mo = mat_owner_.find(s->value);
                    if (mo != mat_owner_.end() && mo->second != s->var)
                        var_def_pos_[mo->second].push_back(pos);
                    note_use(s->value, pos, /*force_top=*/true, seen);
                }
                break;
            case Stmt::Kind::Store:
                ++pos;
                note_use(s->addr, pos, false, seen);
                note_use(s->store_value, pos, false, seen);
                break;
            case Stmt::Kind::Return:
                ++pos;
                if (s->has_return) note_use(s->ret, pos, false, seen);
                break;
            case Stmt::Kind::If:
                ++pos;
                if (!s->cond_is_imm) note_use(s->cond, pos, false, seen);
                walk_positions(s->body, pos);
                walk_positions(s->else_body, pos);
                break;
            case Stmt::Kind::Loop: {
                // The body runs before the test is evaluated again, so a value
                // the body defines is used by the condition *after* the body's
                // stores, whether or not the loop is a do/while.
                const int loop_id = int(loop_span_.size());
                loop_span_.emplace_back(pos + 1, pos + 1);
                loop_stack_.push_back(loop_id);
                walk_positions(s->body, pos);
                ++pos;
                note_use(s->cond, pos, false, seen);
                loop_span_[size_t(loop_id)].second = pos;
                loop_stack_.pop_back();
                break;
            }
            case Stmt::Kind::Switch:
                ++pos;
                note_use(s->switch_value, pos, false, seen);
                for (const auto& c : s->cases) walk_positions(c.body, pos);
                break;
            case Stmt::Kind::Seq: walk_positions(s->body, pos); break;
            default: break;
        }
    }
}

void CGen::note_use(ValueId v, int pos, bool force_top, std::set<ValueId>& seen) {
    if (v == kNoValue || size_t(v) >= fn_.values.size()) return;
    // A materialised value is read back from its variable, so the expression it
    // was built from is not repeated here.
    if (!force_top && materialised_.count(v)) return;
    if (!seen.insert(v).second) return;
    use_pos_[v].push_back(pos);
    const Value& val = fn_.values[v];
    if (val.op == Op::Const) return;
    for (ValueId a : val.args) note_use(a, pos, false, seen);
}

void CGen::collect_read_vars(ValueId v, std::set<uint32_t>& out,
                            std::set<ValueId>& seen) const {
    if (v == kNoValue || size_t(v) >= fn_.values.size()) return;
    if (!seen.insert(v).second) return;
    if (materialised_.count(v)) {
        auto it = mat_owner_.find(v);
        if (it != mat_owner_.end()) out.insert(it->second);
        return;
    }
    const Value& val = fn_.values[v];
    if (val.op == Op::Var || val.op == Op::Phi || val.op == Op::Reg)
        out.insert(uint32_t(val.extra));
    for (ValueId a : val.args) collect_read_vars(a, out, seen);
}

bool CGen::materialise_stale_reads() {
    // A snapshot-temp clone taken after a loop of a value computed inside
    // it (`add %edi,%ecx` after the unrolled loop, where %edi already
    // holds the loop update `phi - 8`): the clone is a distinct identity
    // with its defining site after the loop, so the overwrite scan below
    // sees no write between its definition and its use, yet expanding it
    // there re-reads the phi cell — which now holds the update, not the
    // phi — and applies the update a second time. Pinning the clone in a
    // fresh temp at its own site would bake in that same re-read. The
    // faithful rendering is the identical materialised value's snapshot,
    // written inside the loop on every iteration (the last write is the
    // value the clone snapshots), so materialise the clone and let
    // materialise_value alias it to that snapshot. Restricted to clones
    // bound to a temp (the SSA builder's snapshot shape), reading a phi
    // cell the loop overwrote, with the identical value defined inside
    // that loop and a use after it: a merely identical expression rebuilt
    // on a path the loop never ran keeps recomputing from its operands.
    for (const auto& kv : def_pos_) {
        const ValueId v = kv.first;
        const int defp = kv.second;
        if (materialised_.count(v)) continue;
        const Value& val = fn_.values[v];
        if (val.args.empty() || val.op == Op::Phi || val.op == Op::Var ||
            val.op == Op::Reg || val.op == Op::Const || val.op == Op::AddrOf ||
            val.op == Op::Load || val.op == Op::Call ||
            val.op == Op::Intrinsic || contains_side_effect(v))
            continue;
        bool temp_bound = false;
        for (const auto& pair : ssa_def_pairs_)
            if (pair.second == v && pair.first < fn_.vars.size() &&
                fn_.vars[pair.first].storage == Var::Storage::Temp) {
                temp_bound = true;
                break;
            }
        if (!temp_bound) continue;
        auto uit = use_pos_.find(v);
        if (uit == use_pos_.end()) continue;
        std::set<uint32_t> reads;
        std::set<ValueId> seen;
        for (ValueId a : val.args) collect_read_vars(a, reads, seen);
        bool reads_phi = false;
        for (uint32_t x : reads)
            if (phi_vars_.count(x)) { reads_phi = true; break; }
        if (!reads_phi) continue;
        for (ValueId other : materialised_) {
            if (other == v) continue;
            const Value& o = fn_.values[other];
            if (o.op != val.op || o.width != val.width ||
                o.is_signed != val.is_signed || o.args != val.args ||
                o.extra != val.extra || o.name != val.name ||
                o.target != val.target)
                continue;
            auto odit = def_pos_.find(other);
            auto mo = mat_owner_.find(other);
            if (odit == def_pos_.end() || mo == mat_owner_.end()) continue;
            for (const auto& span : loop_span_) {
                if (defp <= span.second) continue;
                if (odit->second < span.first || odit->second > span.second)
                    continue;
                bool use_after = false;
                for (int u : uit->second)
                    if (u > span.second) { use_after = true; break; }
                if (!use_after) continue;
                bool cell_overwritten = false;
                for (uint32_t x : reads) {
                    if (!phi_vars_.count(x)) continue;
                    auto dit = var_def_pos_.find(x);
                    if (dit == var_def_pos_.end()) continue;
                    for (int q : dit->second)
                        if (q >= span.first && q <= span.second &&
                            q >= odit->second) {
                            cell_overwritten = true;
                            break;
                        }
                    if (cell_overwritten) break;
                }
                if (!cell_overwritten) continue;
                auto vv = value_var_.find(v);
                materialise_value(v, vv != value_var_.end() ? vv->second
                                                            : mo->second);
                return true;
            }
        }
    }
    // Materialise the latest-defined offending value first: an outer value that
    // is written out stops its own operands from being repeated at the use, so
    // the operands no longer need a variable of their own.
    ValueId best = kNoValue;
    int best_def = -1;
    uint32_t best_owner = 0;
    for (const auto& kv : def_pos_) {
        const ValueId v = kv.first;
        const int defp = kv.second;
        if (materialised_.count(v)) continue;
        auto uit = use_pos_.find(v);
        if (uit == use_pos_.end()) continue;
        // A use that precedes the definition site in the structured order
        // cannot be served by a snapshot written at that site. This arises
        // when CSE shares one pure expression across sibling branches: the
        // node is first built (and bound to a snapshot temp) in one branch
        // and reused in the other, so parking it in that temp leaves the
        // other branch reading it uninitialised. Inlining recomputes from
        // operands that are available on both paths.
        bool use_before_def = false;
        for (int u : uit->second)
            if (u < defp) { use_before_def = true; break; }
        if (use_before_def) continue;

        std::set<uint32_t> reads;
        std::set<ValueId> seen;
        for (ValueId a : fn_.values[v].args) collect_read_vars(a, reads, seen);

        for (uint32_t x : reads) {
            auto dit = var_def_pos_.find(x);
            if (dit == var_def_pos_.end()) continue;
            // The first time the variable is overwritten after this definition.
            int overwrite = -1;
            for (int q : dit->second)
                if (q > defp && (overwrite < 0 || q < overwrite)) overwrite = q;
            if (overwrite < 0) continue;
            bool stale_use = false;
            for (int u : uit->second)
                if (u > overwrite) { stale_use = true; break; }
            // Back edge: a value defined before a loop and expanded inside
            // it is re-expanded on every iteration, but the snapshot it
            // names was taken once, before the loop. If the loop body
            // writes a variable the expansion reads — anywhere in the
            // body, even after the use in linear order — the second
            // iteration recomputes from the reassigned cell. Pinning the
            // value at its pre-loop definition is the faithful rendering.
            if (!stale_use) {
                for (const auto& span : loop_span_) {
                    if (defp >= span.first) continue;
                    bool use_in_loop = false;
                    for (int u : uit->second)
                        if (u >= span.first && u <= span.second) {
                            use_in_loop = true;
                            break;
                        }
                    if (!use_in_loop) continue;
                    for (int q : dit->second)
                        if (q >= span.first && q <= span.second) {
                            stale_use = true;
                            break;
                        }
                    if (stale_use) break;
                }
            }
            if (!stale_use) continue;
            if (defp <= best_def) break;
            // Write the value to a variable that still holds it at the use.
            std::vector<uint32_t> candidates;
            auto pd = phi_def_values_.find(v);
            if (pd != phi_def_values_.end()) candidates.push_back(pd->second);
            auto pv = phi_var_of_value_.find(v);
            if (pv != phi_var_of_value_.end()) candidates.push_back(pv->second);
            auto vv = value_var_.find(v);
            if (vv != value_var_.end()) candidates.push_back(vv->second);
            for (uint32_t c : candidates) {
                auto cit = var_def_pos_.find(c);
                bool clobbered = false;
                if (cit != var_def_pos_.end())
                    for (int q : cit->second)
                        if (q > defp && q < overwrite) { clobbered = true; break; }
                if (clobbered) continue;
                best = v;
                best_def = defp;
                best_owner = c;
                break;
            }
            break;
        }
    }
    if (best == kNoValue) return false;
    materialise_value(best, best_owner);
    return true;
}

// ---------------------------------------------------------------------------
// Immediate versus address
// ---------------------------------------------------------------------------
// Whether a constant is an address is decided by how it is consumed, never
// by where its value falls. The recovered-object map is keyed by every
// constant the code mentions that lands in a data section, so membership in
// it is circular evidence: `x * 1000` creates a `data_3e8` object at 1000
// and then "proves" 1000 is that object. The label below is the evidence:
// it is seeded at the sinks that demand an address (a dereference, an
// indirect call target) and at the operands that demand an integer (a mask,
// a multiplier, a shift, a comparison against a non-address), and it flows
// backwards through the operations that preserve the distinction (the base
// of an address sum, a widening cast, a phi/select branch). A call argument,
// a return value and a stored value demand neither, so a constant reaching
// only those stays Unknown and is substituted only when it is pointer-width
// and names a recovered string -- `puts(str)` -- not a data dump, which a
// plain `f(1000L)` would also create.
const RecoveredString* CGen::recovered_object(uint64_t x, uint64_t& delta) const {
    delta = 0;
    if (!opt_.recovered) return nullptr;
    auto cached = recovered_cache_.find(x);
    if (cached != recovered_cache_.end()) {
        delta = cached->second.second;
        return cached->second.first;
    }
    const RecoveredString* found = nullptr;
    auto it = opt_.recovered->find(x);
    if (it != opt_.recovered->end()) {
        found = &it->second;
    } else {
        // Interior: the containing object with the closest start. Walk
        // backwards from the first base above `x`, stopping once a base is
        // farther below `x` than the longest recovered object, so the scan
        // stays bounded however many strings the image carries.
        if (!recovered_max_len_done_) {
            recovered_max_len_done_ = true;
            for (const auto& [base, rs] : *opt_.recovered)
                if (rs.len > 0)
                    recovered_max_len_ = std::max(recovered_max_len_, uint64_t(rs.len));
        }
        auto jt = opt_.recovered->upper_bound(x);
        while (jt != opt_.recovered->begin()) {
            --jt;
            const uint64_t base = jt->first;
            if (x - base >= recovered_max_len_) break;
            if (jt->second.len > 0 && x < base + uint64_t(jt->second.len)) {
                found = &jt->second;
                delta = x - base;
                break;
            }
        }
    }
    recovered_cache_[x] = {found, delta};
    return found;
}

bool CGen::const_in_recovered(ValueId id) const {
    if (id == kNoValue || size_t(id) >= fn_.values.size()) return false;
    const Value& v = fn_.values[id];
    if (v.op != Op::Const) return false;
    const uint64_t m = (v.width >= 8) ? ~0ull : ((1ull << (v.width * 8)) - 1ull);
    uint64_t delta = 0;
    return recovered_object(v.imm & m, delta) != nullptr;
}

bool CGen::strong_address(ValueId id, int depth) const {
    if (id == kNoValue || size_t(id) >= fn_.values.size() || depth > 8) return false;
    const Value& v = fn_.values[id];
    if (v.op == Op::AddrOf) return true;
    const Use u = use_of(id);
    if (u == Use::Address || u == Use::Both) return true;
    if (u == Use::Integer) return false;
    switch (v.op) {
        case Op::Load:   // a pointer loaded from memory (a GOT slot, a field)
        case Op::Call:   // a pointer returned by a callee
            return true;
        case Op::Cast:
        case Op::Copy:
            return v.width >= ptr_width() && !v.args.empty() &&
                   strong_address(v.args[0], depth + 1);
        case Op::Add:
        case Op::Sub: {
            if (v.args.size() != 2) return false;
            if (v.op == Op::Sub)
                return const_in_recovered(v.args[0]) || strong_address(v.args[0], depth + 1);
            return const_in_recovered(v.args[0]) || const_in_recovered(v.args[1]) ||
                   strong_address(v.args[0], depth + 1) ||
                   strong_address(v.args[1], depth + 1);
        }
        case Op::Select:
            return v.args.size() == 3 &&
                   (strong_address(v.args[1], depth + 1) ||
                    strong_address(v.args[2], depth + 1));
        default:
            return false;
    }
}

bool CGen::const_base_ok(ValueId const_id, ValueId other) const {
    if (!const_in_recovered(const_id)) return false;
    if (other == kNoValue) return true;
    if (strong_address(other)) return false;
    if (fn_.values[const_id].width >= ptr_width()) return true;
    // A narrower-than-pointer immediate is an offset unless the other side
    // is shaped like an index, in which case the sum is a table access
    // through a 32-bit materialised base.
    const Value& o = fn_.values[other];
    switch (o.op) {
        case Op::Mul:
        case Op::Shl:
        case Op::And:
        case Op::Or:
        case Op::Xor:
            return true;
        case Op::Cast:
            return !o.args.empty() && fn_.values[o.args[0]].width < ptr_width();
        default:
            return false;
    }
}

int CGen::base_operand(const Value& v, int depth) const {
    if (v.args.size() != 2 || depth > 8) return -1;
    if (v.op == Op::Sub) {
        // `base - offset`: only the left side can be the base. A difference
        // of two addresses is an integer and is labelled as one by its sink.
        return (const_base_ok(v.args[0], v.args[1]) || strong_address(v.args[0], depth))
                   ? 0
                   : -1;
    }
    if (v.op != Op::Add) return -1;
    const bool ca = const_base_ok(v.args[0], v.args[1]);
    const bool cb = const_base_ok(v.args[1], v.args[0]);
    if (ca && !cb) return 0;
    if (cb && !ca) return 1;
    if (ca && cb) return -1;
    const bool sa = strong_address(v.args[0], depth);
    const bool sb = strong_address(v.args[1], depth);
    if (sa && !sb) return 0;
    if (sb && !sa) return 1;
    return -1;
}

void CGen::analyse_uses() {
    const size_t n = fn_.values.size();
    use_.assign(n, Use::Unknown);
    if (n == 0) return;
    std::vector<std::vector<ValueId>> parents(n);
    for (size_t i = 0; i < n; ++i) {
        const Value& v = fn_.values[i];
        for (ValueId a : v.args)
            if (a != kNoValue && size_t(a) < n) parents[size_t(a)].push_back(ValueId(i));
        if (v.target != kNoValue && size_t(v.target) < n)
            parents[size_t(v.target)].push_back(ValueId(i));
    }
    std::vector<ValueId> work;
    std::vector<char> queued(n, 0);
    auto enqueue = [&](ValueId id) {
        if (id == kNoValue || size_t(id) >= n || queued[size_t(id)]) return;
        queued[size_t(id)] = 1;
        work.push_back(id);
    };
    std::function<void(ValueId, Use)> add_label = [&](ValueId id, Use lab) {
        if (id == kNoValue || size_t(id) >= n || lab == Use::Unknown) return;
        Use& cur = use_[size_t(id)];
        const Use merged = (cur == Use::Unknown || cur == lab) ? lab : Use::Both;
        if (merged == cur) return;
        cur = merged;
        enqueue(id);  // propagate the new label to this node's operands
        for (ValueId p : parents[size_t(id)]) enqueue(p);  // and re-judge its parents
    };
    for (const auto& b : fn_.blocks) {
        for (const auto& s : b.stmts)
            if (s.kind == SsaStmt::Kind::Store) add_label(s.addr, Use::Address);
        if (b.cond != kNoValue) add_label(b.cond, Use::Integer);
        if (b.switch_value != kNoValue) add_label(b.switch_value, Use::Integer);
    }
    for (size_t i = n; i-- > 0;) enqueue(ValueId(i));
    while (!work.empty()) {
        const ValueId id = work.back();
        work.pop_back();
        queued[size_t(id)] = 0;
        const Value& v = fn_.values[id];
        const Use lab = use_[size_t(id)];
        auto arg = [&](size_t k) { return k < v.args.size() ? v.args[k] : kNoValue; };
        switch (v.op) {
            case Op::Load:
                add_label(arg(0), Use::Address);
                break;
            case Op::Call:
                if (v.target != kNoValue) add_label(v.target, Use::Address);
                break;
            case Op::Select:
                add_label(arg(0), Use::Integer);
                add_label(arg(1), lab);
                add_label(arg(2), lab);
                break;
            case Op::Copy:
            case Op::Phi:
                for (ValueId a : v.args) add_label(a, lab);
                break;
            case Op::Cast: {
                const uint8_t src_w =
                    v.args.empty() ? v.width : fn_.values[v.args[0]].width;
                // A cast that truncates below pointer width, or widens a
                // narrower-than-pointer value, produces an integer: the
                // address it came from does not survive it.
                add_label(arg(0),
                          (v.width < ptr_width() || src_w < ptr_width()) ? Use::Integer : lab);
                break;
            }
            case Op::Add:
            case Op::Sub: {
                if (lab == Use::Address || lab == Use::Both) {
                    const int base = base_operand(v);
                    if (base >= 0) {
                        add_label(arg(size_t(base)), Use::Address);
                        add_label(arg(size_t(1 - base)), Use::Integer);
                    }
                }
                if (lab == Use::Integer || lab == Use::Both) {
                    // An integer sum/difference: both sides are integers,
                    // including a constant that names a data object. The
                    // numeric difference of two addresses is the value the
                    // program computed; the symbol difference is not.
                    add_label(arg(0), Use::Integer);
                    add_label(arg(1), Use::Integer);
                }
                break;
            }
            case Op::Eq:
            case Op::Ne: {
                // `p == str` compares addresses; `i == 1000` compares
                // integers. The other side's label decides.
                for (int k = 0; k < 2; ++k) {
                    const ValueId other = arg(size_t(1 - k));
                    const bool other_addr =
                        other != kNoValue &&
                        (use_of(other) == Use::Address || use_of(other) == Use::Both ||
                         fn_.values[other].op == Op::AddrOf ||
                         ((fn_.values[other].op == Op::Add ||
                           fn_.values[other].op == Op::Sub) &&
                          base_operand(fn_.values[other]) >= 0 &&
                          const_in_recovered(
                              fn_.values[other].args[size_t(base_operand(fn_.values[other]))])));
                    add_label(arg(size_t(k)), other_addr ? Use::Address : Use::Integer);
                }
                break;
            }
            case Op::And:
            case Op::Or:
            case Op::Xor:
            case Op::Mul:
            case Op::SDiv:
            case Op::UDiv:
            case Op::SMod:
            case Op::UMod:
            case Op::Shl:
            case Op::Shr:
            case Op::Sar:
            case Op::Lt:
            case Op::Le:
            case Op::Gt:
            case Op::Ge:
            case Op::ULt:
            case Op::ULe:
            case Op::UGt:
            case Op::UGe:
            case Op::Neg:
            case Op::Not:
            case Op::Intrinsic:
                for (ValueId a : v.args) add_label(a, Use::Integer);
                break;
            default:
                break;
        }
    }
}

std::string CGen::operand(ValueId id, uint8_t width, bool sgn, Ctx ctx, int req_prec) {
    const Value& v = fn_.values[id];
    if (v.op == Op::Const) return expr(id, req_prec, true, ctx);
    // Cast so the operation itself has the intended signedness and width.
    // The cast applies to the whole operand value, so its operand is
    // rendered at unary precedence (parenthesised if it is a binary
    // expression); the cast expression itself is unary and satisfies any
    // binary context.
    if (v.width != width || v.is_signed != sgn) {
        return "(" + ctype_of(width, sgn) + ")" + expr(id, P_Unary, true, ctx);
    }
    return expr(id, req_prec, true, ctx);
}

std::string CGen::expr(ValueId id, int parent_prec, bool allow_materialised, Ctx ctx) {
    if (id == kNoValue) return "0";
    const Value& v = fn_.values[id];
    const int prec = precedence_of(v.op);
    auto wrap = [&](const std::string& s) {
        return prec < parent_prec ? "(" + s + ")" : s;
    };

    if (allow_materialised && materialised_.count(id)) {
        auto it = mat_owner_.find(id);
        if (it != mat_owner_.end()) {
            note_read_var(it->second);
            // The snapshot variable may carry the other signedness of the
            // same truncated value (asr and lsr #31 both read w8 in magic
            // division): reading it bare would make a logical shift
            // arithmetic. Cast back to this value's own type.
            if (it->second < fn_.vars.size()) {
                const Var& ov = fn_.vars[it->second];
                if (ov.width == v.width && ov.is_signed != v.is_signed)
                    return wrap_prec("(" + ctype_of(v.width, v.is_signed) + ")" +
                                         var_name(it->second),
                                     P_Unary, parent_prec);
            }
            return var_name(it->second);
        }
    }
    // A rebuilt copy of a pinned expression renders as the pinned
    // variable, but only once that variable was written in an enclosing
    // emission context, so the write runs on every path reaching here.
    // In a sibling branch the expression is recomputed from its operands,
    // which are available there; after the loop it is also recomputed,
    // because the pinned write may never have run.
    if (allow_materialised && !identical_mat_.empty() && !v.args.empty() &&
        v.args.size() <= 3 && v.op != Op::Load && v.op != Op::Call &&
        v.op != Op::Intrinsic && v.op != Op::Phi && v.op != Op::Var &&
        v.op != Op::Reg && v.op != Op::Const && v.op != Op::AddrOf) {
        std::vector<uint64_t> key{uint64_t(v.op), v.width,
                                  v.is_signed ? 1ull : 0ull, v.extra};
        for (ValueId a : v.args) key.push_back(uint64_t(a));
        auto hit = identical_mat_.find(key);
        if (hit != identical_mat_.end() && hit->second != id) {
            auto mo = mat_owner_.find(hit->second);
            auto ow = (mo == mat_owner_.end())
                          ? owner_written_.end()
                          : owner_written_.find({hit->second, mo->second});
            if (ow != owner_written_.end()) {
                for (const std::string& ctx : ow->second) {
                    if (emit_context_.compare(0, ctx.size(), ctx) == 0) {
                        note_read_var(mo->second);
                        return var_name(mo->second);
                    }
                }
            }
        }
    }

    switch (v.op) {
        case Op::Const: {
            const uint64_t m = (v.width >= 8) ? ~0ull : ((1ull << (v.width * 8)) - 1ull);
            const uint64_t x = v.imm & m;
            // An address the image supplies is written as the object it
            // names: a bare number would point at nothing once the file is
            // rebuilt. But only where the use proves it is an address. In a
            // Value context (`x & 0x3ff`, `x * 1000`) the constant is an
            // integer whatever section its value falls in. At a Pointer sink
            // (call argument, return, assignment) it must also be
            // pointer-width and either proven an address by the data flow
            // or name a recovered string; a data dump at the same value is
            // what a plain integer constant creates, so it proves nothing.
            if (ctx != Ctx::Value && opt_.recovered) {
                uint64_t delta = 0;
                const RecoveredString* rs = recovered_object(x, delta);
                const Use u = use_of(id);
                const bool proven = (u == Use::Address || u == Use::Both);
                // At a pointer sink, an address that lands on a plain C
                // string inside recovered data is written as that string:
                // `__printf_chk(2, (uint64_t)(uintptr_t)"fib15=%d\n", ...)`
                // instead of the numeric address 8196 or a data-blob
                // offset.  The string's own terminator and boundary are
                // the evidence, so this also covers format strings inside
                // a data_* cluster that no str_* object was claimed for.
                // Dereferenced addresses (Ctx::Address) keep the object
                // name: there the object itself is being read or written.
                if (rs && ctx == Ctx::Pointer && u != Use::Integer &&
                    v.width >= ptr_width()) {
                    std::string text;
                    if (literal_text_of(*rs, delta, text))
                        return wrap_prec("(uint64_t)(uintptr_t)\"" +
                                             escape_c_literal(text) + "\"",
                                         P_Unary, parent_prec);
                }
                if (rs && u != Use::Integer && (ctx == Ctx::Address ||
                           (v.width >= ptr_width() && (proven || rs->is_string)))) {
                    std::string s = (ctx == Ctx::Address)
                                        ? rs->name
                                        : "(uint64_t)(uintptr_t)" + rs->name;
                    if (delta) s += " + " + std::to_string(delta);
                    // With a displacement the rendered form is additive,
                    // whatever the IR node is: in a tighter context it must
                    // be parenthesised or the operator binds to the object
                    // alone (`x * data_4010 + 16`).
                    const int rendered = delta ? P_Add
                                               : (ctx == Ctx::Address ? P_Prim : P_Unary);
                    return wrap_prec(s, rendered, parent_prec);
                }
            }
            char buf[40];
            if (x < 10) {
                snprintf(buf, sizeof(buf), "%llu", (unsigned long long)x);
            } else if (x <= 0xffff) {
                snprintf(buf, sizeof(buf), "%llu", (unsigned long long)x);
            } else {
                // No integer suffix: a hex literal takes the first C type it
                // fits in, so `0xfffffff6` stays 32-bit and the operation keeps
                // the width the machine used. An `ULL` suffix would silently
                // promote a 32-bit add to 64 bits and change the result.
                snprintf(buf, sizeof(buf), "0x%llx", (unsigned long long)x);
            }
            return std::string(buf);
        }
        case Op::Var: {
            auto sub = cond_subst_.find(uint32_t(v.extra));
            if (sub != cond_subst_.end()) {
                note_read_var(sub->second);
                return var_name(sub->second);
            }
            // Copy propagation: a single-definition, single-use temp is
            // its defining expression at the use site.
            auto inl = inline_temp_.find(uint32_t(v.extra));
            if (inl != inline_temp_.end() &&
                !inline_stack_.count(uint32_t(v.extra))) {
                inline_stack_.insert(uint32_t(v.extra));
                const bool cast_needed =
                    fn_.values[inl->second].width != v.width ||
                    fn_.values[inl->second].is_signed != v.is_signed;
                // The inlined expression keeps its own precedence: it
                // must be rendered for the caller's context, not as if
                // it were a primary.  Rendering `x & 0xffffffff` at
                // P_Unary and appending `+ 20` (array index with a
                // displacement) produced `x & 0xffffffff + 20`, which
                // C parses as `x & (0xffffffff + 20)` -- measured
                // wrong-table read in a switch lookup table.  Only
                // when a cast wraps it is the result unary.
                std::string inner = expr(
                    inl->second, cast_needed ? P_Unary : parent_prec,
                    false, Ctx::Value);
                inline_stack_.erase(uint32_t(v.extra));
                if (cast_needed)
                    inner = "(" + ctype_of(v.width, v.is_signed) + ")" + inner;
                return cast_needed ? wrap_prec(inner, P_Unary, parent_prec)
                                   : inner;
            }
            // A single-definition temp whose value was materialised
            // into its own variable is that variable.
            auto redir = temp_redirect_.find(uint32_t(v.extra));
            if (redir != temp_redirect_.end()) {
                note_read_var(redir->second);
                return var_name(redir->second);
            }
            // A snapshot temp parks one value; if that value was materialised
            // into a fresh variable, the temp itself is never assigned and
            // reads of it must name the snapshot variable instead.
            auto sv = snapshot_value_.find(uint32_t(v.extra));
            if (sv != snapshot_value_.end() && materialised_.count(sv->second)) {
                auto mo = mat_owner_.find(sv->second);
                if (mo != mat_owner_.end() && mo->second != uint32_t(v.extra)) {
                    note_read_var(mo->second);
                    return var_name(mo->second);
                }
            }
            note_read_var(uint32_t(v.extra));
            return var_name(uint32_t(v.extra));
        }
        case Op::Phi: {
            auto sub = cond_subst_.find(uint32_t(v.extra));
            if (sub != cond_subst_.end()) {
                note_read_var(sub->second);
                return var_name(sub->second);
            }
            note_read_var(uint32_t(v.extra));
            return var_name(uint32_t(v.extra));
        }
        case Op::Reg: {
            auto sub = cond_subst_.find(uint32_t(v.extra));
            if (sub != cond_subst_.end()) {
                note_read_var(sub->second);
                return var_name(sub->second);
            }
            return var_name(uint32_t(v.extra));
        }
        case Op::Copy:
            return v.args.empty() ? "0" : expr(v.args[0], parent_prec, true, ctx);
        case Op::Cast: {
            if (v.args.empty()) return "0";
            const uint8_t src_w = fn_.values[v.args[0]].width;
            // Only a cast that keeps pointer width on both sides carries an
            // address through; a truncating or widening-from-narrow cast is
            // an integer conversion and its operand stays numeric.
            const Ctx inner_ctx =
                (v.width >= ptr_width() && src_w >= ptr_width()) ? ctx : Ctx::Value;
            if (v.is_signed && src_w < v.width) {
                // Sign extension: cast to the signed source type first, or the
                // widening conversion would zero-extend instead.
                return wrap_prec("(" + ctype_of(v.width, true) + ")(" +
                                     ctype_of(src_w, true) + ")" +
                                     expr(v.args[0], P_Unary, true, inner_ctx),
                                 P_Unary, parent_prec);
            }
            std::string inner = expr(v.args[0], P_Unary, true, inner_ctx);
            return wrap_prec("(" + ctype_of(v.width, v.is_signed) + ")" + inner, P_Unary,
                             parent_prec);
        }
        case Op::Load: {
            if (v.args.empty()) return "0";
            // Recovered struct field / typed array element, when the
            // access pattern proves the layout (see analyse_object_types).
            {
                std::string typed;
                if (vtable_slot_ref(id, v, typed)) return typed;
                if (field_ref(v.args[0], v.width, typed)) return typed;
                if (typed_array_ref(v.args[0], v.width, typed)) return typed;
            }
            // A load from recovered data is written as an array reference.
            if (opt_.recovered) {
                const Value& a0 = fn_.values[v.args[0]];
                uint64_t base = 0;
                ValueId idx = kNoValue;
                ValueId base_const = kNoValue;
                if (a0.op == Op::Const) {
                    base = a0.imm;
                    base_const = v.args[0];
                } else if (a0.op == Op::Add && a0.args.size() == 2) {
                    const Value& l = fn_.values[a0.args[0]];
                    const Value& r = fn_.values[a0.args[1]];
                    if (l.op == Op::Const) { base = l.imm; base_const = a0.args[0]; idx = a0.args[1]; }
                    else if (r.op == Op::Const) { base = r.imm; base_const = a0.args[1]; idx = a0.args[0]; }
                }
                // The constant addend is the object only when it is provably
                // the base; `*(p + 0x400)` with a proven pointer `p` is an
                // offset into `p`, not `data_400[p]`.
                if (base_const != kNoValue && !const_base_ok(base_const, idx)) {
                    base = 0;
                    base_const = kNoValue;
                    idx = kNoValue;
                }
                auto it = (base_const == kNoValue) ? opt_.recovered->end()
                                                   : opt_.recovered->find(base);
                // An access that starts *inside* a recovered object (the high
                // half of a 16-byte constant, a field of a recovered table) is
                // still that object: fold the displacement into the reference
                // rather than emitting a dead absolute address.
                std::string inside_name;
                uint64_t inside_delta = 0;
                const bool inside = base_const != kNoValue &&
                                    it == opt_.recovered->end() &&
                                    recovered_ref(base, inside_name, inside_delta);
                // A wider access keeps its type: `*(uint32_t *)(name + offset)`.
                if (it != opt_.recovered->end() && v.width != 1) {
                    std::string addr = it->second.name;
                    if (idx != kNoValue) addr += " + " + expr(idx, P_Add + 1);
                    return wrap_prec("*(" + ctype_of(v.width, false) + " *)(" + addr + ")", P_Unary,
                                     parent_prec);
                }
                if (inside && v.width != 1) {
                    std::string addr = inside_name;
                    if (inside_delta) addr += " + " + std::to_string(inside_delta);
                    if (idx != kNoValue) addr += " + " + expr(idx, P_Add + 1);
                    return wrap_prec("*(" + ctype_of(v.width, false) + " *)(" + addr + ")", P_Unary,
                                     parent_prec);
                }
                if (it != opt_.recovered->end() && it->second.len > 0) {
                    note_read_var(0);
                    const std::string& nm = it->second.name;
                    if (idx == kNoValue) return nm + "[0]";
                    return nm + "[" + expr(idx, 0) + "]";
                }
            }
            // Dereferencing the address of a recovered variable yields the
            // variable — unless it is the frame object (extent > 0), whose
            // name is an array, not the scalar being loaded.
            const Value& a = fn_.values[v.args[0]];
            if (a.op == Op::AddrOf) {
                auto it = stack_offset_var_.find(int64_t(a.extra));
                if (it != stack_offset_var_.end() && fn_.vars[it->second].extent == 0 &&
                    fn_.vars[it->second].param_snapshot == UINT32_MAX) {
                    note_read_var(it->second);
                    return var_name(it->second);
                }
            }
            std::string arr;
            if (array_ref(v.args[0], v.width, arr)) return arr;
            std::string addr = expr(v.args[0], P_Prim, true, Ctx::Address);
            return wrap_prec("*(" + ctype_of(v.width, false) + " *)(" + addr + ")", P_Unary,
                                     parent_prec);
        }
        case Op::AddrOf: {
            auto it = stack_offset_var_.find(int64_t(v.extra));
            // The address of an incoming stack object (a struct passed by
            // value on the stack) is, in the reconstructed ABI, the
            // parameter value itself: callers pass a pointer to their
            // outgoing copy, and field accesses read through it.
            if (it != stack_offset_var_.end() &&
                fn_.vars[it->second].param_snapshot != UINT32_MAX) {
                note_read_var(fn_.vars[it->second].param_snapshot);
                return var_name(fn_.vars[it->second].param_snapshot);
            }
            if (it == stack_offset_var_.end()) {
                // A frame offset no variable was recovered for: materialise
                // a byte object for it, or the name would be undeclared and
                // the file would not compile. 256 bytes covers the slot and
                // the fields addressed through it at small offsets.
                Var fresh;
                fresh.storage = Var::Storage::Stack;
                fresh.stack_off = int64_t(v.extra);
                fresh.extent = 256;
                fresh.width = 1;
                fresh.ctype = "uint8_t";
                const int64_t off = int64_t(v.extra);
                fresh.name = "local_at_" + std::to_string(off < 0 ? -off : off) +
                             (off < 0 ? "_neg" : "");
                std::set<std::string> taken;
                for (const auto& var : fn_.vars) taken.insert(var.name);
                std::string base = fresh.name;
                for (int n = 1; taken.count(fresh.name); ++n)
                    fresh.name = base + "_" + std::to_string(n);
                const uint32_t id = fn_.add_var(std::move(fresh));
                stack_offset_var_[int64_t(v.extra)] = id;
                it = stack_offset_var_.find(int64_t(v.extra));
            }
            note_read_var(it->second);
            // Addresses travel as integers of pointer width in the recovered IR.
            return wrap_prec("(uint64_t)(uintptr_t)&" + var_name(it->second), P_Unary,
                             parent_prec);
        }
        case Op::Call: {
            std::string callee;
            if (v.target != kNoValue) {
                needs_indirect_call_ = true;
                // Vtable dispatch when the target is a slot in a loaded
                // vptr; otherwise a named function-pointer type whose
                // arity is the call site's argument count.
                callee = vtable_callee(v);
                if (callee.empty())
                    callee = "((" + fnptr_type(v.args.size()) +
                             ")(uintptr_t)" +
                             expr(v.target, P_Prim, true, Ctx::Address) + ")";
            } else {
                callee = v.name.empty() ? ("sub_" + std::to_string(v.extra)) : v.name;
                if (opt_.local_names.find(callee) == opt_.local_names.end()) {
                    // External symbol: remember the arity for the prototype and
                    // make sure the call matches `uintptr_t f(uintptr_t, ...)`.
                    int& seen = externals_[callee];
                    seen = std::max(seen, int(v.args.size()));
                }
            }
            // A call must match the callee's recovered parameter count: extra
            // registers the argument heuristic over-counted are dropped, missing
            // ones are passed as zero rather than left as garbage.
            size_t nargs = v.args.size();
            auto ar = opt_.callee_arity.find(callee);
            if (ar != opt_.callee_arity.end()) nargs = std::min<size_t>(nargs, size_t(ar->second));
            std::string s = callee + "(";
            bool variadic_cast = false;
            if (v.target == kNoValue && ar == opt_.callee_arity.end() &&
                opt_.local_names.count(callee)) {
                variadic_cast = true;
                // A recovered local callee whose parameter count this pass
                // does not know: the definition may take fewer parameters
                // than this call site passes (measured: sub_4900 defined
                // `(void)`, called with 8 arguments, breaking gcc -c on
                // /bin/cat).  Calling through a variadic prototype keeps
                // every argument and compiles against any definition.
                s = "((uintptr_t (*)(uintptr_t, ...))(uintptr_t)" + callee + ")(";
            }
            for (size_t i = 0; i < nargs; ++i) {
                if (i) s += ", ";
                s += expr(v.args[i], 0, true, Ctx::Pointer);
            }
            if (ar != opt_.callee_arity.end() && ar->second > int(nargs)) {
                for (int i = int(nargs); i < ar->second; ++i) s += (i ? ", 0" : "0");
            }
            // The variadic cast prototype has one named parameter, so a
            // zero-argument call through it does not compile ("too few
            // arguments", measured on PE/bash/python/libstdc++ outputs);
            // pass a dummy first argument, as for externals.
            if (v.args.empty() && v.target == kNoValue &&
                (variadic_cast ||
                 opt_.local_names.find(callee) == opt_.local_names.end()))
                s += "0";
            s += ")";
            return s;
        }
        case Op::Select: {
            if (v.args.size() < 3) return "0";
            return wrap("(" + expr(v.args[0], 0) + " ? " +
                        expr(v.args[1], 0, true, ctx) + " : " +
                        expr(v.args[2], 0, true, ctx) + ")");
        }
        case Op::Neg:
            return wrap("-((" + ctype_of(v.width, false) + ")" +
                        (v.args.empty() ? std::string("0") : expr(v.args[0], P_Unary)) + ")");
        case Op::Not:
            return wrap("~(" + (v.args.empty() ? std::string("0") : expr(v.args[0], P_Unary)) + ")");
        case Op::Intrinsic:
            return v.name + "()";
        default: break;
    }

    if (v.args.size() == 2) {
        // Known-bits peephole (angr's clinic idea, narrow proven form): a
        // full-width mask over an unsigned cast of exactly the mask width
        // is the identity — `(uint64_t)(uint32_t)x & 0xffffffff` is already
        // zero-extended by the cast. Only this shape is dropped: a mask
        // over a wider-typed variable is what enforces the truncation,
        // and over a signed cast it differs from sign extension.
        if (v.op == Op::And) {
            for (int k = 0; k < 2; ++k) {
                const Value& c = fn_.values[v.args[size_t(k)]];
                const Value& o = fn_.values[v.args[size_t(1 - k)]];
                if (c.op == Op::Const && o.op == Op::Cast && !o.is_signed &&
                    o.width > 0 && o.width < 8 &&
                    c.imm == ((1ull << (o.width * 8)) - 1ull))
                    return wrap_prec(operand(v.args[size_t(1 - k)], v.width,
                                             false, Ctx::Value, prec),
                                     P_Unary, parent_prec);
            }
        }
        const bool uns = is_unsigned_op(v.op);
        const uint8_t w = v.width;
        // Operand contexts: arithmetic operands are integers. The one
        // exception is the base of an address sum -- and, at a Pointer sink,
        // only when the sum is proven an address or its base names a
        // recovered string, because `return n + 1000` and `return table + n`
        // have the same shape and the integer reading is the one that must
        // not be corrupted. An equality against a proven address compares
        // addresses, so its other side keeps the symbol.
        Ctx ca = Ctx::Value, cb = Ctx::Value;
        if ((v.op == Op::Add || v.op == Op::Sub) && ctx != Ctx::Value) {
            const int base = base_operand(v);
            if (base >= 0) {
                const Use u = use_of(id);
                const bool proven = (u == Use::Address || u == Use::Both);
                bool string_base = false;
                const Value& bv = fn_.values[v.args[size_t(base)]];
                if (bv.op == Op::Const && opt_.recovered) {
                    const uint64_t m =
                        (bv.width >= 8) ? ~0ull : ((1ull << (bv.width * 8)) - 1ull);
                    uint64_t delta = 0;
                    const RecoveredString* rs = recovered_object(bv.imm & m, delta);
                    string_base = rs && rs->is_string;
                }
                if (ctx == Ctx::Address || proven || string_base)
                    (base == 0 ? ca : cb) = ctx;
            }
        } else if (v.op == Op::Eq || v.op == Op::Ne) {
            auto addr_side = [&](ValueId o) {
                return o != kNoValue &&
                       (use_of(o) == Use::Address || use_of(o) == Use::Both ||
                        fn_.values[o].op == Op::AddrOf);
            };
            if (addr_side(v.args[0])) cb = Ctx::Pointer;
            if (addr_side(v.args[1])) ca = Ctx::Pointer;
        }
        const bool sgn = !uns && (v.op != Op::Add && v.op != Op::Sub && v.op != Op::Mul &&
                                  v.op != Op::And && v.op != Op::Or && v.op != Op::Xor);
        // Left-associativity: the left operand may share this operator's
        // precedence (`a - b - c` is `(a - b) - c`), the right may not
        // (`a - (b - c)` must keep its parentheses). A shifted index added
        // to a data symbol is the canonical case: in `data + (i << 3)` the
        // shift (P_Shift) is below the addition's right-operand requirement
        // (P_Add + 1) and is parenthesised, where `data + i << 3` would
        // parse as `(data + i) << 3` and not compile at all.
        std::string a = operand(v.args[0], w, sgn, ca, prec);
        std::string b = operand(v.args[1], w, sgn, cb, prec + 1);
        return wrap(a + " " + binop_text(v.op) + " " + b);
    }
    if (v.args.size() == 1) return wrap(binop_text(v.op) + expr(v.args[0], P_Unary));
    return "0";
}

namespace {
Op flipped_compare(Op op) {
    switch (op) {
        case Op::Eq: return Op::Ne;
        case Op::Ne: return Op::Eq;
        case Op::Lt: return Op::Ge;
        case Op::Ge: return Op::Lt;
        case Op::Le: return Op::Gt;
        case Op::Gt: return Op::Le;
        case Op::ULt: return Op::UGe;
        case Op::UGe: return Op::ULt;
        case Op::ULe: return Op::UGt;
        case Op::UGt: return Op::ULe;
        default: return Op::Intrinsic;
    }
}
}  // namespace

std::string CGen::cond_expr(ValueId id, bool negate) {
    if (id == kNoValue) return negate ? "1" : "0";
    const Value& v = fn_.values[id];
    if (negate && !materialised_.count(id) && v.op != Op::Const && v.op != Op::Var &&
        v.op != Op::Phi) {
        const Op f = flipped_compare(v.op);
        if (f != Op::Intrinsic) {
            Value copy = v;
            copy.op = f;
            // Render through a temporary value node with the flipped operator.
            ValueId nid = fn_.add_value(std::move(copy));
            std::string r = expr(nid, 0);
            fn_.values.pop_back();
            return r;
        }
        return "!(" + expr(id, 0) + ")";
    }
    std::string c = expr(id, 0);
    return negate ? "!(" + c + ")" : c;
}

void CGen::build_temp_redirects() {
    temp_redirect_.clear();
    std::map<uint32_t, std::pair<int, ValueId>> defs;  // var -> (sites, value)
    for (const auto& b : fn_.blocks)
        for (const auto& s : b.stmts)
            if (s.kind == SsaStmt::Kind::Def) {
                auto& d = defs[s.var];
                ++d.first;
                d.second = s.value;
            }
    for (const auto& [var, d] : defs) {
        if (d.first != 1 || var >= fn_.vars.size()) continue;
        if (fn_.vars[var].storage != Var::Storage::Temp) continue;
        if (phi_vars_.count(var)) continue;
        if (!materialised_.count(d.second)) continue;
        auto mo = mat_owner_.find(d.second);
        if (mo == mat_owner_.end() || mo->second == var) continue;
        temp_redirect_[var] = mo->second;
    }
}

// Copy propagation for single-use temporaries, in the spirit of angr's
// dephication/variable-recovery coalescing: a Temp variable defined
// once, with nothing between the definition and its uses that could
// change what the defining expression would compute, is substituted
// at the use sites (copy/constant propagation for plain copies and
// literals, expression inlining otherwise). The definition then dies
// by liveness and both the assignment and the declaration disappear.
// Chains collapse one level at a time through the same substitution,
// bounded by expanded-size caps so readability does not collapse.
//
// The safety conditions are the reaching-definition conditions:
//  * exactly one SSA definition site, and every read of the temp name
//    in the whole structured tree is in a later sibling of the
//    definition's statement list (own expression or nested body);
//  * no intervening statement (at any nesting depth) writes a variable
//    the defining expression reads, and no goto/label in the checked
//    subtrees can skip or repeat the definition;
//  * a nested use additionally requires its whole containing sibling
//    subtree to be free of operand writes and memory hazards, so the
//    substituted expression is invariant there;
//  * a defining expression that loads memory, or reads a stack/global
//    operand, additionally requires no intervening store or call
//    (including calls in conditions), which could change the value;
//  * a load is moved to a single use, never duplicated; a small pure
//    expression may be duplicated at a few uses under a size cap;
//  * a defining expression containing a call is never moved.
void CGen::build_inline_temps() {
    inline_temp_.clear();
    // SSA definition sites per variable.
    std::map<uint32_t, std::pair<int, ValueId>> defs;
    for (const auto& b : fn_.blocks)
        for (const auto& s : b.stmts)
            if (s.kind == SsaStmt::Kind::Def) {
                auto& d = defs[s.var];
                ++d.first;
                d.second = s.value;
            }
    // Reads of each variable name in the structured tree, mirroring
    // how emission expands expressions (materialised values stop the
    // expansion; a Def right-hand side expands its top value).
    std::map<uint32_t, int> read_count;
    auto count_reads = [&](ValueId root, bool top) {
        std::set<ValueId> seen;
        std::vector<std::pair<ValueId, bool>> work{{root, top}};
        while (!work.empty()) {
            const auto [id, is_top] = work.back();
            work.pop_back();
            if (id == kNoValue || size_t(id) >= fn_.values.size()) continue;
            if (!is_top && materialised_.count(id)) continue;
            if (!seen.insert(id).second) continue;
            const Value& v = fn_.values[id];
            if (v.op == Op::Var || v.op == Op::Phi || v.op == Op::Reg) {
                ++read_count[uint32_t(v.extra)];
                continue;
            }
            for (ValueId a : v.args) work.emplace_back(a, false);
            if (v.op == Op::Call && v.target != kNoValue)
                work.emplace_back(v.target, false);
        }
    };
    std::function<void(const std::vector<StmtPtr>&)> count_body =
        [&](const std::vector<StmtPtr>& body) {
            for (const auto& s : body) {
                if (!s) continue;
                switch (s->kind) {
                    case Stmt::Kind::Def:
                        count_reads(s->value, true);
                        break;
                    case Stmt::Kind::Store:
                        count_reads(s->addr, false);
                        count_reads(s->store_value, false);
                        break;
                    case Stmt::Kind::Return:
                        if (s->has_return) count_reads(s->ret, false);
                        break;
                    case Stmt::Kind::If:
                    case Stmt::Kind::Loop:
                        if (!s->cond_is_imm) count_reads(s->cond, false);
                        break;
                    case Stmt::Kind::Switch:
                        count_reads(s->switch_value, false);
                        break;
                    default:
                        break;
                }
                count_body(s->body);
                count_body(s->else_body);
                for (const auto& c : s->cases) count_body(c.body);
            }
        };
    count_body(sf_.body);

    // Variables an expression reads, and whether it loads memory.
    auto expr_reads = [&](ValueId root, std::set<uint32_t>& reads,
                          bool& loads) {
        std::set<ValueId> seen;
        std::vector<std::pair<ValueId, bool>> work{{root, true}};
        while (!work.empty()) {
            const auto [id, is_top] = work.back();
            work.pop_back();
            if (id == kNoValue || size_t(id) >= fn_.values.size()) continue;
            if (!is_top && materialised_.count(id)) {
                auto mo = mat_owner_.find(id);
                if (mo != mat_owner_.end()) reads.insert(mo->second);
                continue;
            }
            if (!seen.insert(id).second) continue;
            const Value& v = fn_.values[id];
            if (v.op == Op::Load) loads = true;
            if (v.op == Op::Var || v.op == Op::Phi || v.op == Op::Reg) {
                const uint32_t var = uint32_t(v.extra);
                auto inl = inline_temp_.find(var);
                if (v.op == Op::Var && inl != inline_temp_.end()) {
                    work.emplace_back(inl->second, true);
                    continue;
                }
                auto redir = temp_redirect_.find(var);
                reads.insert(redir != temp_redirect_.end() ? redir->second
                                                           : var);
                continue;
            }
            if (v.op == Op::AddrOf) {
                auto it = stack_offset_var_.find(int64_t(v.extra));
                if (it != stack_offset_var_.end()) reads.insert(it->second);
                continue;
            }
            for (ValueId a : v.args) work.emplace_back(a, false);
            if (v.op == Op::Call && v.target != kNoValue)
                work.emplace_back(v.target, false);
        }
    };
    // Expanded node count of a defining expression, following inline
    // candidates already chosen; capped.
    std::function<int(ValueId, std::set<ValueId>&)> expanded_size =
        [&](ValueId id, std::set<ValueId>& seen) -> int {
        if (id == kNoValue || size_t(id) >= fn_.values.size()) return 1;
        const Value& v = fn_.values[id];
        if (v.op == Op::Var) {
            auto it = inline_temp_.find(uint32_t(v.extra));
            if (it != inline_temp_.end()) return expanded_size(it->second, seen);
            return 1;
        }
        if (v.op == Op::Phi || v.op == Op::Reg || v.op == Op::Const ||
            v.op == Op::AddrOf)
            return 1;
        if (!seen.insert(id).second) return 1;
        int n = 1;
        for (ValueId a : v.args) {
            n += expanded_size(a, seen);
            if (n > 24) return n;
        }
        return n;
    };
    // Writes and control hazards in a statement subtree.
    auto subtree_hazards = [&](const Stmt& s, std::set<uint32_t>& writes,
                               bool& control, bool& store_or_call) {
        std::function<void(const Stmt&)> walk = [&](const Stmt& st) {
            switch (st.kind) {
                case Stmt::Kind::Def: {
                    writes.insert(st.var);
                    auto mo = mat_owner_.find(st.value);
                    if (materialised_.count(st.value) &&
                        mo != mat_owner_.end())
                        writes.insert(mo->second);
                    if (contains_side_effect(st.value)) store_or_call = true;
                    break;
                }
                case Stmt::Kind::Store:
                    store_or_call = true;
                    if (contains_side_effect(st.addr) ||
                        contains_side_effect(st.store_value))
                        store_or_call = true;
                    break;
                case Stmt::Kind::If:
                case Stmt::Kind::Loop:
                    // A call in a condition runs before any use in or
                    // after that statement, so it is a memory hazard
                    // exactly like a call in a definition.
                    if (!st.cond_is_imm && contains_side_effect(st.cond))
                        store_or_call = true;
                    break;
                case Stmt::Kind::Switch:
                    if (contains_side_effect(st.switch_value))
                        store_or_call = true;
                    break;
                case Stmt::Kind::Goto:
                case Stmt::Kind::Label:
                    // The only control hazards for substitution: a jump
                    // can reach a use without the definition having run
                    // on that path, or repeat a use after operand
                    // writes outside the checked subtree. Break,
                    // continue and return only exit; under the operand
                    // invariance checked here they cannot change what
                    // the substituted expression computes.
                    control = true;
                    break;
                case Stmt::Kind::Return:
                    if (st.has_return && contains_side_effect(st.ret))
                        store_or_call = true;
                    break;
                default:
                    break;
            }
            for (const auto& b : st.body)
                if (b) walk(*b);
            for (const auto& b : st.else_body)
                if (b) walk(*b);
            for (const auto& c : st.cases)
                for (const auto& b : c.body)
                    if (b) walk(*b);
        };
        walk(s);
    };
    // How many times does this statement read the temp name, mirroring
    // count_reads above exactly (materialised values stop expansion, a
    // Def right-hand side expands its top value)? With `subtree`, reads
    // in nested bodies count too; without it, only the statement's own
    // expressions. Comparing the two tells an own-expression use (read
    // once, before the statement's own writes) from a nested use (read
    // at an unknown point inside the subtree, possibly repeatedly).
    std::function<int(const Stmt&, uint32_t, bool)> count_stmt_reads =
        [&](const Stmt& s, uint32_t var, bool subtree) -> int {
        std::vector<std::pair<ValueId, bool>> roots;
        switch (s.kind) {
            case Stmt::Kind::Def: roots.emplace_back(s.value, true); break;
            case Stmt::Kind::Store:
                roots.emplace_back(s.addr, false);
                roots.emplace_back(s.store_value, false);
                break;
            case Stmt::Kind::Return:
                if (s.has_return) roots.emplace_back(s.ret, false);
                break;
            case Stmt::Kind::If:
            case Stmt::Kind::Loop:
                if (!s.cond_is_imm) roots.emplace_back(s.cond, false);
                break;
            case Stmt::Kind::Switch:
                roots.emplace_back(s.switch_value, false);
                break;
            default: break;
        }
        int n = 0;
        for (const auto& [root, top] : roots) {
            std::set<ValueId> seen;
            std::vector<std::pair<ValueId, bool>> work{{root, top}};
            while (!work.empty()) {
                const auto [id, is_top] = work.back();
                work.pop_back();
                if (id == kNoValue || size_t(id) >= fn_.values.size())
                    continue;
                if (!is_top && materialised_.count(id)) continue;
                if (!seen.insert(id).second) continue;
                const Value& v = fn_.values[id];
                if ((v.op == Op::Var || v.op == Op::Phi ||
                     v.op == Op::Reg) &&
                    uint32_t(v.extra) == var) {
                    ++n;
                    continue;
                }
                for (ValueId a : v.args) work.emplace_back(a, false);
                if (v.op == Op::Call && v.target != kNoValue)
                    work.emplace_back(v.target, false);
            }
        }
        if (subtree) {
            for (const auto& b : s.body)
                if (b) n += count_stmt_reads(*b, var, true);
            for (const auto& b : s.else_body)
                if (b) n += count_stmt_reads(*b, var, true);
            for (const auto& c : s.cases)
                for (const auto& b : c.body)
                    if (b) n += count_stmt_reads(*b, var, true);
        }
        return n;
    };

    std::function<void(const std::vector<StmtPtr>&)> scan_body =
        [&](const std::vector<StmtPtr>& body) {
            for (size_t i = 0; i < body.size(); ++i) {
                if (!body[i]) continue;
                const Stmt& s = *body[i];
                if (s.kind == Stmt::Kind::Def && s.var < fn_.vars.size() &&
                    fn_.vars[s.var].storage == Var::Storage::Temp &&
                    !phi_vars_.count(s.var) &&
                    !temp_redirect_.count(s.var)) {
                    const uint32_t var = s.var;
                    auto dit = defs.find(var);
                    const Value& val = fn_.values[s.value];
                    const int total_reads = read_count[var];
                    if (dit != defs.end() && dit->second.first == 1 &&
                        dit->second.second == s.value && total_reads >= 1 &&
                        val.width == fn_.vars[var].width &&
                        !contains_side_effect(s.value)) {
                        // Every read of the temp must be in a later
                        // sibling of this same list (own expression or
                        // nested body). A read anywhere else -- earlier
                        // in the list (a loop back edge), in an ancestor
                        // condition, in another branch -- is a read this
                        // substitution cannot prove safe, so the temp
                        // stays. Plain copies and constants are included:
                        // `tmp = (uint64_t)mat7`, `tmp = v3` and
                        // `tmp = 0` are the most common temp shapes in
                        // large outputs, and substituting the source name
                        // or literal is copy/constant propagation proper.
                        // The defining value need not be materialised:
                        // a non-materialised definition is not emitted
                        // at all, so substitution is also what connects
                        // the read to the expression that produced it.
                        std::vector<std::pair<size_t, bool>> uses;
                        int found = 0;
                        for (size_t j = i + 1; j < body.size(); ++j) {
                            if (!body[j]) continue;
                            const int sub =
                                count_stmt_reads(*body[j], var, true);
                            if (sub == 0) continue;
                            const int own =
                                count_stmt_reads(*body[j], var, false);
                            // A loop condition is re-evaluated after the
                            // body runs, so it is a nested use for hazard
                            // purposes even though it is an own expression.
                            const bool nested =
                                sub > own ||
                                body[j]->kind == Stmt::Kind::Loop;
                            uses.emplace_back(j, nested);
                            found += sub;
                        }
                        std::set<uint32_t> reads;
                        bool loads = false;
                        expr_reads(s.value, reads, loads);
                        std::set<ValueId> seen;
                        const int size = expanded_size(s.value, seen);
                        // A load is moved, never duplicated: one read
                        // only. A small pure expression may be duplicated
                        // at a few use sites (a cast of a snapshot read
                        // three times is one line saved, not three lines
                        // of recomputation); the caps keep total growth
                        // bounded and readability intact.
                        bool safe = found == total_reads && size <= 24 &&
                                    (!loads || total_reads == 1) &&
                                    (total_reads == 1 ||
                                     (size <= 8 && total_reads <= 8 &&
                                      size * total_reads <= 32));
                        // An operand living in memory (stack slot or
                        // global) can be changed by any intervening
                        // store or call, not only by a definition of
                        // its variable, so it is a memory hazard like a
                        // load.
                        bool memory_operand = loads;
                        for (uint32_t r : reads)
                            if (r < fn_.vars.size() &&
                                (fn_.vars[r].storage ==
                                     Var::Storage::Stack ||
                                 fn_.vars[r].storage ==
                                     Var::Storage::Global))
                                memory_operand = true;
                        auto hazard_ok = [&](const Stmt& st) {
                            std::set<uint32_t> writes;
                            bool control = false, store_or_call = false;
                            subtree_hazards(st, writes, control,
                                            store_or_call);
                            // A goto/label in the checked subtree could
                            // reach the use without the definition
                            // having run on that path, or repeat it
                            // after operand writes outside the subtree.
                            if (control) return false;
                            if (memory_operand && store_or_call)
                                return false;
                            for (uint32_t w : writes)
                                if (reads.count(w)) return false;
                            return true;
                        };
                        for (const auto& [j, nested] : uses) {
                            if (!safe) break;
                            // Nothing between the definition and this
                            // use may write an operand, touch memory the
                            // expression reads, or transfer control in a
                            // way that could skip/repeat the definition.
                            for (size_t k = i + 1; k < j && safe; ++k)
                                if (body[k] &&
                                    !hazard_ok(*body[k]))
                                    safe = false;
                            // A nested use sits at an unknown point inside
                            // its sibling (and may run repeatedly, in a
                            // loop), so the whole sibling subtree must be
                            // free of operand writes and memory hazards;
                            // the substituted expression is then
                            // loop-invariant and re-evaluates to the same
                            // value on every evaluation.
                            if (safe && nested &&
                                !hazard_ok(*body[j]))
                                safe = false;
                        }
                        if (safe) inline_temp_[var] = s.value;
                    }
                }
                scan_body(s.body);
                scan_body(s.else_body);
                for (const auto& c : s.cases) scan_body(c.body);
            }
        };
    scan_body(sf_.body);
}

// Backward liveness over the structured statement tree, then dead
// assignment elimination. This is the standard live-in/live-out
// fixpoint (the same equations angr's s_liveness solves over AIL
// blocks, with phi inputs live on the incoming edge; here phi edge
// copies are ordinary Def nodes in the structured tree, so they need
// no special edge treatment). Decisions are iterated: removing a dead
// definition removes the reads of its right-hand side, which can make
// the definitions feeding it dead in turn, so the analysis reruns
// until no new decision is taken. Every decision only removes reads,
// so liveness shrinks monotonically and the loop terminates.
//
// Safety rules, in order:
//  * A variable whose address is taken in a live expression, a frame
//    object, a global and an incoming stack object are always live:
//    they can be read through memory in ways this analysis cannot see.
//  * A definition whose value contains a call or intrinsic is never
//    dropped outright; when its target is dead it is emitted as a bare
//    expression statement, so the call still runs. If another live
//    definition site binds the same value, the assignment is kept
//    instead, because the existing one-call-two-destinations logic
//    copies from the first destination.
//  * Loads and pure arithmetic in a dead definition are dropped: they
//    have no observable effect in a defined execution.
//  * Stores, returns, conditions and switch values are roots and are
//    never removed.
void CGen::compute_dead_defs() {
    dead_defs_.clear();
    bare_call_defs_.clear();
    dead_copy_defs_.clear();
    coalesce_defs_.clear();

    // --- flatten the structured tree into a CFG -------------------------
    struct Flat {
        const Stmt* s = nullptr;
        std::vector<int> succ;
        std::vector<int> pred;
    };
    std::vector<Flat> flat;
    std::map<uint32_t, int> labels;
    std::vector<std::pair<int, uint32_t>> gotos;
    std::vector<std::vector<int>> break_ctx;
    std::vector<std::vector<int>> continue_ctx;
    auto new_node = [&](const Stmt* s) {
        flat.push_back(Flat{s, {}, {}});
        return int(flat.size()) - 1;
    };
    auto connect = [&](const std::vector<int>& from, int to) {
        if (to < 0) return;
        for (int f : from) flat[size_t(f)].succ.push_back(to);
    };
    // Returns {entry, exits}; entry is -1 for an empty body, in which
    // case the caller's exits flow straight through.
    std::function<std::pair<int, std::vector<int>>(const std::vector<StmtPtr>&)>
        build_body;
    std::function<std::pair<int, std::vector<int>>(const Stmt&)> build_stmt =
        [&](const Stmt& s) -> std::pair<int, std::vector<int>> {
        switch (s.kind) {
            case Stmt::Kind::Seq:
                return build_body(s.body);
            case Stmt::Kind::If: {
                const int c = new_node(&s);
                auto then_part = build_body(s.body);
                auto else_part = build_body(s.else_body);
                connect({c}, then_part.first);
                connect({c}, else_part.first);
                std::vector<int> exits = then_part.second;
                exits.insert(exits.end(), else_part.second.begin(),
                             else_part.second.end());
                if (then_part.first < 0 || else_part.first < 0) exits.push_back(c);
                return {c, exits};
            }
            case Stmt::Kind::Loop: {
                if (s.infinite) {
                    break_ctx.emplace_back();
                    continue_ctx.emplace_back();
                    auto body = build_body(s.body);
                    std::vector<int> breaks = break_ctx.back();
                    std::vector<int> continues = continue_ctx.back();
                    break_ctx.pop_back();
                    continue_ctx.pop_back();
                    if (body.first < 0) {
                        const int d = new_node(&s);
                        return {d, {d}};
                    }
                    connect(body.second, body.first);
                    connect(continues, body.first);
                    return {body.first, breaks};
                }
                if (s.is_do_while) {
                    break_ctx.emplace_back();
                    continue_ctx.emplace_back();
                    auto body = build_body(s.body);
                    std::vector<int> breaks = break_ctx.back();
                    std::vector<int> continues = continue_ctx.back();
                    break_ctx.pop_back();
                    continue_ctx.pop_back();
                    const int c = new_node(&s);
                    connect(body.second, c);
                    connect(continues, c);
                    connect({c}, body.first);
                    std::vector<int> exits = breaks;
                    exits.push_back(c);
                    return {body.first >= 0 ? body.first : c, exits};
                }
                const int c = new_node(&s);
                break_ctx.emplace_back();
                continue_ctx.emplace_back();
                auto body = build_body(s.body);
                std::vector<int> breaks = break_ctx.back();
                std::vector<int> continues = continue_ctx.back();
                break_ctx.pop_back();
                continue_ctx.pop_back();
                connect({c}, body.first);
                connect(body.second, c);
                connect(continues, c);
                std::vector<int> exits = breaks;
                exits.push_back(c);
                return {c, exits};
            }
            case Stmt::Kind::Switch: {
                const int c = new_node(&s);
                break_ctx.emplace_back();
                std::vector<int> exits;
                bool has_default = false;
                for (const auto& cs : s.cases) {
                    if (cs.is_default) has_default = true;
                    auto part = build_body(cs.body);
                    connect({c}, part.first);
                    if (part.first < 0) exits.push_back(c);
                    exits.insert(exits.end(), part.second.begin(),
                                 part.second.end());
                }
                std::vector<int> breaks = break_ctx.back();
                break_ctx.pop_back();
                exits.insert(exits.end(), breaks.begin(), breaks.end());
                if (!has_default) exits.push_back(c);
                return {c, exits};
            }
            case Stmt::Kind::Break: {
                const int n = new_node(&s);
                if (!break_ctx.empty()) break_ctx.back().push_back(n);
                return {n, {}};
            }
            case Stmt::Kind::Continue: {
                const int n = new_node(&s);
                if (!continue_ctx.empty()) continue_ctx.back().push_back(n);
                return {n, {}};
            }
            case Stmt::Kind::Goto: {
                const int n = new_node(&s);
                gotos.emplace_back(n, s.label);
                return {n, {}};
            }
            case Stmt::Kind::Label: {
                const int n = new_node(&s);
                labels[s.label] = n;
                return {n, {n}};
            }
            case Stmt::Kind::Return: {
                const int n = new_node(&s);
                return {n, {}};
            }
            default: {
                const int n = new_node(&s);
                return {n, {n}};
            }
        }
    };
    build_body = [&](const std::vector<StmtPtr>& body)
        -> std::pair<int, std::vector<int>> {
        int entry = -1;
        std::vector<int> exits;
        for (const auto& s : body) {
            if (!s) continue;
            auto part = build_stmt(*s);
            if (part.first < 0) continue;
            if (entry < 0) entry = part.first;
            connect(exits, part.first);
            exits = part.second;
        }
        return {entry, exits};
    };
    build_body(sf_.body);
    for (const auto& [n, label] : gotos) {
        auto it = labels.find(label);
        if (it != labels.end()) flat[size_t(n)].succ.push_back(it->second);
    }
    const int nn = int(flat.size());
    if (nn == 0) return;
    for (int i = 0; i < nn; ++i) {
        auto& succ = flat[size_t(i)].succ;
        std::sort(succ.begin(), succ.end());
        succ.erase(std::unique(succ.begin(), succ.end()), succ.end());
        for (int t : succ) flat[size_t(t)].pred.push_back(i);
    }

    // --- reads / writes / escaped variables per node --------------------
    std::map<ValueId, int> def_sites;
    for (const auto& b : fn_.blocks)
        for (const auto& s : b.stmts)
            if (s.kind == SsaStmt::Kind::Def) ++def_sites[s.value];

    auto collect_expr = [&](ValueId root, bool top, std::set<uint32_t>& reads,
                            std::set<uint32_t>& escaped) {
        std::set<ValueId> seen;
        std::vector<std::pair<ValueId, bool>> work{{root, top}};
        while (!work.empty()) {
            const auto [id, is_top] = work.back();
            work.pop_back();
            if (id == kNoValue || size_t(id) >= fn_.values.size()) continue;
            if (!is_top && materialised_.count(id)) {
                auto mo = mat_owner_.find(id);
                if (mo != mat_owner_.end()) reads.insert(mo->second);
                continue;
            }
            if (!seen.insert(id).second) continue;
            const Value& v = fn_.values[id];
            if (v.op == Op::Var || v.op == Op::Phi || v.op == Op::Reg) {
                const uint32_t var = uint32_t(v.extra);
                auto inl = inline_temp_.find(var);
                if (v.op == Op::Var && inl != inline_temp_.end()) {
                    work.emplace_back(inl->second, true);
                    continue;
                }
                auto redir = temp_redirect_.find(var);
                if (redir != temp_redirect_.end()) {
                    reads.insert(redir->second);
                    continue;
                }
                if (v.op == Op::Var) {
                    auto sv = snapshot_value_.find(var);
                    if (sv != snapshot_value_.end() &&
                        materialised_.count(sv->second)) {
                        auto mo = mat_owner_.find(sv->second);
                        if (mo != mat_owner_.end() && mo->second != var) {
                            reads.insert(mo->second);
                            continue;
                        }
                    }
                }
                reads.insert(var);
                continue;
            }
            if (v.op == Op::AddrOf) {
                auto it = stack_offset_var_.find(int64_t(v.extra));
                if (it != stack_offset_var_.end()) escaped.insert(it->second);
                continue;
            }
            if (v.op == Op::Load && v.args.size() == 1 &&
                fn_.values[v.args[0]].op == Op::AddrOf) {
                auto it = stack_offset_var_.find(
                    int64_t(fn_.values[v.args[0]].extra));
                if (it != stack_offset_var_.end() &&
                    fn_.vars[it->second].extent == 0) {
                    reads.insert(it->second);
                    continue;
                }
            }
            // A rebuilt copy of a pinned expression may render as the
            // pinned variable instead of its operands; count that read
            // as well as the operand reads (conservative).
            if (!is_top && !identical_mat_.empty() && !v.args.empty() &&
                v.args.size() <= 3 && v.op != Op::Load && v.op != Op::Call &&
                v.op != Op::Intrinsic && v.op != Op::Const &&
                v.op != Op::AddrOf) {
                std::vector<uint64_t> key{uint64_t(v.op), v.width,
                                          v.is_signed ? 1ull : 0ull, v.extra};
                for (ValueId a : v.args) key.push_back(uint64_t(a));
                auto hit = identical_mat_.find(key);
                if (hit != identical_mat_.end() && hit->second != id) {
                    auto mo = mat_owner_.find(hit->second);
                    if (mo != mat_owner_.end()) reads.insert(mo->second);
                }
            }
            for (ValueId a : v.args) work.emplace_back(a, false);
            if (v.op == Op::Call && v.target != kNoValue)
                work.emplace_back(v.target, false);
        }
    };

    struct NodeInfo {
        std::set<uint32_t> reads;
        std::set<uint32_t> writes;
        std::set<uint32_t> escaped;
        bool emitting_def = false;
        uint32_t owner = 0;
        bool has_owner = false;
    };
    std::vector<NodeInfo> info(static_cast<size_t>(nn));
    for (int i = 0; i < nn; ++i) {
        const Stmt& s = *flat[size_t(i)].s;
        NodeInfo& ni = info[size_t(i)];
        switch (s.kind) {
            case Stmt::Kind::Def: {
                if (s.var >= fn_.vars.size()) break;
                const Var& var = fn_.vars[s.var];
                if (var.storage == Var::Storage::Global) break;
                const bool mat = materialised_.count(s.value) > 0;
                const bool feeds_phi = is_phi_var(s.var) &&
                                       needed_vars_.count(s.var) > 0 &&
                                       phi_edge_values_.count(s.value) > 0;
                if (!mat && !feeds_phi) break;  // inlined at its use sites
                ni.emitting_def = true;
                collect_expr(s.value, true, ni.reads, ni.escaped);
                ni.writes.insert(s.var);
                if (mat) {
                    auto mo = mat_owner_.find(s.value);
                    if (mo != mat_owner_.end()) {
                        ni.owner = mo->second;
                        ni.has_owner = true;
                        ni.writes.insert(mo->second);
                        // A site that does not re-evaluate the value
                        // copies from the snapshot instead: an edge copy
                        // always does, and a duplicate site of a
                        // side-effecting value does (the call must not
                        // run twice). A duplicate pure site re-evaluates
                        // and writes the snapshot again, so it does not
                        // read it -- which is what lets an overwritten
                        // first assignment die.
                        const bool edge_copy =
                            phi_incoming_pairs_.count({s.var, s.value}) > 0 &&
                            ssa_def_pairs_.count({s.var, s.value}) == 0;
                        if (def_sites[s.value] > 1 &&
                            (edge_copy || contains_side_effect(s.value)))
                            ni.reads.insert(mo->second);
                    }
                }
                break;
            }
            case Stmt::Kind::Store: {
                bool direct = false;
                if (s.addr != kNoValue && size_t(s.addr) < fn_.values.size() &&
                    fn_.values[s.addr].op == Op::AddrOf) {
                    auto it = stack_offset_var_.find(
                        int64_t(fn_.values[s.addr].extra));
                    if (it != stack_offset_var_.end() &&
                        fn_.vars[it->second].extent == 0 &&
                        fn_.vars[it->second].param_snapshot == UINT32_MAX) {
                        ni.writes.insert(it->second);
                        direct = true;
                    }
                }
                if (!direct) collect_expr(s.addr, false, ni.reads, ni.escaped);
                collect_expr(s.store_value, false, ni.reads, ni.escaped);
                break;
            }
            case Stmt::Kind::Return:
                if (s.has_return)
                    collect_expr(s.ret, false, ni.reads, ni.escaped);
                break;
            case Stmt::Kind::If:
            case Stmt::Kind::Loop:
                if (!s.cond_is_imm && s.cond != kNoValue)
                    collect_expr(s.cond, false, ni.reads, ni.escaped);
                break;
            case Stmt::Kind::Switch:
                collect_expr(s.switch_value, false, ni.reads, ni.escaped);
                break;
            default:
                break;
        }
    }

    const size_t nvars = fn_.vars.size() + 64;
    const size_t words = (nvars + 63) / 64;
    auto bit = [](std::vector<uint64_t>& bs, uint32_t v) {
        bs[v / 64] |= 1ull << (v % 64);
    };
    auto has_bit = [](const std::vector<uint64_t>& bs, uint32_t v) {
        return (bs[v / 64] >> (v % 64)) & 1ull;
    };

    for (int round = 0; round < 256; ++round) {
        // Always-live variables for this round.
        std::set<uint32_t> always;
        for (int i = 0; i < nn; ++i) {
            const Stmt* s = flat[size_t(i)].s;
            if (s->kind == Stmt::Kind::Def && dead_defs_.count(s)) continue;
            always.insert(info[size_t(i)].escaped.begin(),
                          info[size_t(i)].escaped.end());
        }
        for (const auto& v : fn_.vars)
            if (v.extent > 0 || v.storage == Var::Storage::Global ||
                v.param_snapshot != UINT32_MAX)
                always.insert(v.id);

        // Per-node read/write bitsets under the current decisions.
        std::vector<std::vector<uint64_t>> reads_bs(
            static_cast<size_t>(nn), std::vector<uint64_t>(words, 0));
        std::vector<std::vector<uint64_t>> writes_bs(
            static_cast<size_t>(nn), std::vector<uint64_t>(words, 0));
        for (int i = 0; i < nn; ++i) {
            const Stmt& s = *flat[size_t(i)].s;
            const NodeInfo& ni = info[size_t(i)];
            const bool dead = s.kind == Stmt::Kind::Def && dead_defs_.count(&s);
            if (dead && !bare_call_defs_.count(&s)) continue;
            for (uint32_t v : ni.reads)
                if (v < nvars) bit(reads_bs[size_t(i)], v);
            if (dead) continue;  // bare call: reads only, writes nothing
            std::set<uint32_t> writes = ni.writes;
            if (s.kind == Stmt::Kind::Def && ni.has_owner) {
                if (coalesce_defs_.count(&s)) writes.erase(ni.owner);
                if (dead_copy_defs_.count(&s)) writes.erase(s.var);
            }
            for (uint32_t v : writes)
                if (v < nvars) bit(writes_bs[size_t(i)], v);
        }

        // Backward fixpoint.
        std::vector<std::vector<uint64_t>> live_in(
            static_cast<size_t>(nn), std::vector<uint64_t>(words, 0));
        std::vector<std::vector<uint64_t>> live_out(
            static_cast<size_t>(nn), std::vector<uint64_t>(words, 0));
        std::vector<int> worklist;
        std::vector<char> queued(static_cast<size_t>(nn), 1);
        for (int i = nn - 1; i >= 0; --i) worklist.push_back(i);
        while (!worklist.empty()) {
            const int i = worklist.back();
            worklist.pop_back();
            queued[size_t(i)] = 0;
            std::vector<uint64_t> out(words, 0);
            for (int t : flat[size_t(i)].succ)
                for (size_t w = 0; w < words; ++w)
                    out[w] |= live_in[size_t(t)][w];
            std::vector<uint64_t> in(words, 0);
            for (size_t w = 0; w < words; ++w)
                in[w] = reads_bs[size_t(i)][w] |
                        (out[w] & ~writes_bs[size_t(i)][w]);
            if (in == live_in[size_t(i)] && out == live_out[size_t(i)])
                continue;
            live_in[size_t(i)] = in;
            live_out[size_t(i)] = out;
            for (int p : flat[size_t(i)].pred)
                if (!queued[size_t(p)]) {
                    queued[size_t(p)] = 1;
                    worklist.push_back(p);
                }
        }

        bool changed = false;
        for (int i = 0; i < nn; ++i) {
            const Stmt& s = *flat[size_t(i)].s;
            if (s.kind != Stmt::Kind::Def || !info[size_t(i)].emitting_def)
                continue;
            if (dead_defs_.count(&s)) continue;
            const NodeInfo& ni = info[size_t(i)];
            std::set<uint32_t> writes = ni.writes;
            if (ni.has_owner) {
                if (coalesce_defs_.count(&s)) writes.erase(ni.owner);
                if (dead_copy_defs_.count(&s)) writes.erase(s.var);
            }
            bool any_live = false;
            for (uint32_t v : writes)
                if (always.count(v) ||
                    (v < nvars && has_bit(live_out[size_t(i)], v)))
                    any_live = true;
            if (!any_live) {
                // Only a side effect that emission would actually
                // render counts: a call behind a materialised operand
                // already ran at that operand's definition site.
                bool rendered_side_effect = false;
                {
                    std::set<ValueId> seen;
                    std::vector<std::pair<ValueId, bool>> work{{s.value, true}};
                    while (!work.empty() && !rendered_side_effect) {
                        const auto [id, is_top] = work.back();
                        work.pop_back();
                        if (id == kNoValue || size_t(id) >= fn_.values.size())
                            continue;
                        if (!is_top && materialised_.count(id)) continue;
                        if (!seen.insert(id).second) continue;
                        const Value& v = fn_.values[id];
                        if ((v.op == Op::Call &&
                             !is_intrinsic_helper(v.name)) ||
                            v.op == Op::Intrinsic)
                            rendered_side_effect = true;
                        for (ValueId a : v.args) work.emplace_back(a, false);
                        if (v.op == Op::Call && v.target != kNoValue)
                            work.emplace_back(v.target, false);
                    }
                }
                if (rendered_side_effect) {
                    // Keep the assignment when another live site binds
                    // the same value: that site copies from this
                    // destination instead of calling again.
                    bool other_live_site = false;
                    for (int j = 0; j < nn && !other_live_site; ++j) {
                        if (j == i) continue;
                        const Stmt& o = *flat[size_t(j)].s;
                        if (o.kind == Stmt::Kind::Def &&
                            o.value == s.value && !dead_defs_.count(&o) &&
                            info[size_t(j)].emitting_def)
                            other_live_site = true;
                    }
                    if (other_live_site) continue;
                    bare_call_defs_.insert(&s);
                }
                dead_defs_.insert(&s);
                changed = true;
                continue;
            }
            if (!ni.has_owner || ni.owner == s.var) continue;
            if (coalesce_defs_.count(&s) || dead_copy_defs_.count(&s))
                continue;
            const Var& var = fn_.vars[s.var];
            const bool phi_update =
                phi_incoming_pairs_.count({s.var, s.value}) > 0;
            const bool copy_definite =
                var.storage == Var::Storage::Stack ||
                (is_phi_var(s.var) && phi_update);
            const bool cell_live =
                always.count(s.var) ||
                (s.var < nvars && has_bit(live_out[size_t(i)], s.var));
            const bool owner_live =
                always.count(ni.owner) ||
                (ni.owner < nvars && has_bit(live_out[size_t(i)], ni.owner));
            if (!cell_live && owner_live) {
                dead_copy_defs_.insert(&s);
                changed = true;
            } else if (cell_live && !owner_live && copy_definite &&
                       def_sites[s.value] == 1 && !always.count(ni.owner)) {
                const bool edge_copy =
                    phi_update &&
                    ssa_def_pairs_.count({s.var, s.value}) == 0;
                if (!edge_copy) {
                    coalesce_defs_.insert(&s);
                    changed = true;
                }
            }
        }
        if (!changed) break;
    }
}

bool CGen::stmt_emits(const Stmt& s) const {
    if (s.kind != Stmt::Kind::Def) return true;
    if (dead_defs_.count(&s)) return bare_call_defs_.count(&s) > 0;
    const Var& var = fn_.vars[s.var];
    if (var.storage == Var::Storage::Global) return false;
    const bool is_phi = is_phi_var(s.var);
    const bool mat = materialised_.count(s.value) > 0;
    const bool feeds_phi = is_phi && needed_vars_.count(s.var) > 0 &&
                           phi_edge_values_.count(s.value) > 0;
    // Every defining site of a materialised value writes the owner: the
    // same value bound to different temps in sibling branches is read as
    // the owner in both, so writing it in only the owner's branch leaves
    // the other reading it uninitialised.
    return feeds_phi || mat;
}

// True when a statement already leaves the enclosing block, so no `break;` may
// be appended after it inside a switch case.
bool CGen::stmt_terminates(const Stmt& s) const {
    switch (s.kind) {
        case Stmt::Kind::Return:
        case Stmt::Kind::Break:
        case Stmt::Kind::Continue:
        case Stmt::Kind::Goto:
            return true;
        default:
            return false;
    }
}


bool CGen::recovered_ref(uint64_t base, std::string& name, uint64_t& delta) const {
    const RecoveredString* rs = recovered_object(base, delta);
    if (!rs) return false;
    name = rs->name;
    return true;
}

// --- advanced type recovery -------------------------------------------------
// Qualification rules for a struct-like object (all must hold):
//   * at least two distinct constant field offsets and at least three
//     accesses (loads or stores) through the same base in this function;
//   * one consistent width per offset, no overlapping fields (an overlap
//     is union-like and is left unclaimed), every field naturally aligned
//     to its width so the emitted struct layout is exact without packing;
//   * no scaled-index access through the same base (that is an array, or
//     an array of structs whose element type this pass does not claim).
// The struct type name is a hash of the field layout alone, so identical
// layouts recovered in different functions share one definition and
// different layouts never collide. Field types are unsigned, matching the
// cast the generic load/store form already emitted.

ValueId CGen::resolve_value(ValueId id) const {
    for (int depth = 0; depth < 8; ++depth) {
        if (id == kNoValue || size_t(id) >= fn_.values.size()) return id;
        const Value& v = fn_.values[id];
        if ((v.op == Op::Copy || v.op == Op::Cast) && !v.args.empty()) {
            id = v.args[0];
            continue;
        }
        if (v.op == Op::Load && !v.args.empty()) {
            // A reload from a stack slot whose only write is one SSA Def
            // (no memory store to the offset, no other address taken of
            // it) is a copy of that definition: the spilled vtable slot.
            const Value& a = fn_.values[v.args[0]];
            if (a.op == Op::AddrOf) {
                const int64_t off = int64_t(a.extra);
                // Exactly one memory store to the slot: the reload reads
                // the value that store wrote (the spill of the slot load).
                auto sit = store_values_by_offset_.find(off);
                if (sit != store_values_by_offset_.end() &&
                    sit->second.size() == 1) {
                    id = sit->second[0];
                    continue;
                }
                auto vit = stack_offset_var_.find(off);
                auto cit = addr_taken_count_.find(off);
                if (vit != stack_offset_var_.end() &&
                    !store_written_offsets_.count(off) &&
                    cit != addr_taken_count_.end() && cit->second == 1 &&
                    !phi_vars_.count(vit->second) &&
                    !fn_.vars[vit->second].is_param) {
                    auto dit = var_defs_.find(vit->second);
                    if (dit != var_defs_.end() && dit->second.size() == 1) {
                        id = dit->second[0];
                        continue;
                    }
                }
            }
            return id;
        }
        if (v.op == Op::Var || v.op == Op::Phi) {
            const uint32_t var = uint32_t(v.extra);
            if (var >= fn_.vars.size()) return id;
            // Only a single-definition variable is a pure copy of its
            // defining value. Parameters and globals have live-in values;
            // a stack slot additionally must not be address-taken or
            // stored through memory, or a write the SSA Def list does not
            // show could have replaced the value.
            const Var& vv = fn_.vars[var];
            if (vv.is_param || phi_vars_.count(var) ||
                vv.storage == Var::Storage::Global ||
                vv.storage == Var::Storage::Param)
                return id;
            if (vv.storage == Var::Storage::Stack &&
                (addr_taken_offsets_.count(vv.stack_off) ||
                 store_written_offsets_.count(vv.stack_off)))
                return id;
            auto it = var_defs_.find(var);
            if (it == var_defs_.end() || it->second.size() != 1) return id;
            id = it->second[0];
            continue;
        }
        return id;
    }
    return id;
}

bool CGen::object_base(ValueId addr, std::string& key, ValueId& base,
                       int64_t& offset, bool* traced) const {
    if (traced) *traced = false;
    // Recursive descent with an accumulated constant offset, depth-bounded.
    std::function<bool(ValueId, int64_t, int)> parse =
        [&](ValueId id, int64_t accum, int depth) -> bool {
        if (id == kNoValue || size_t(id) >= fn_.values.size() || depth > 6)
            return false;
        const Value& v = fn_.values[id];
        switch (v.op) {
            case Op::Var:
            case Op::Phi:
            case Op::Reg: {
                const uint32_t var = uint32_t(v.extra);
                if (var >= fn_.vars.size()) return false;
                // A global variable's name is its value, not its address.
                if (fn_.vars[var].storage == Var::Storage::Global) return false;
                // A single-definition temp holding `base + const` or a
                // loaded pointer is that address computation: trace it so
                // accesses through pointer copies pool their evidence
                // (the vtable slot address in a temp is the canonical
                // case). Callers that would re-render a traced load base
                // check `traced` before doing so.
                if (v.op != Op::Reg &&
                    fn_.vars[var].storage == Var::Storage::Temp &&
                    !fn_.vars[var].is_param && !phi_vars_.count(var)) {
                    auto it = var_defs_.find(var);
                    if (it != var_defs_.end() && it->second.size() == 1 &&
                        it->second[0] != id) {
                        std::string k2;
                        ValueId b2 = kNoValue;
                        int64_t o2 = 0;
                        if (parse(it->second[0], accum, depth + 1)) {
                            if (traced) *traced = true;
                            return true;
                        }
                    }
                }
                key = "v" + std::to_string(var);
                base = id;
                offset = accum;
                return true;
            }
            case Op::AddrOf:
                key = "s" + std::to_string(int64_t(v.extra));
                base = id;
                offset = accum;
                return true;
            case Op::Const: {
                if (!opt_.recovered) return false;
                uint64_t delta = 0;
                const RecoveredString* rs = recovered_object(v.imm, delta);
                // A recovered string is text, not a struct; leave it.
                if (!rs || rs->is_string) return false;
                key = "g" + std::to_string(rs->addr);
                base = id;
                offset = accum + int64_t(delta);
                return true;
            }
            case Op::Load:
                // A pointer loaded from memory (e.g. an object's vptr or a
                // nested object pointer): the load node is the base.
                if (v.width < ptr_width()) return false;
                key = "l" + std::to_string(id);
                base = id;
                offset = accum;
                return true;
            case Op::Copy:
                return !v.args.empty() && parse(v.args[0], accum, depth + 1);
            case Op::Cast:
                return v.width >= ptr_width() && !v.args.empty() &&
                       parse(v.args[0], accum, depth + 1);
            case Op::Add: {
                if (v.args.size() != 2) return false;
                const Value& l = fn_.values[v.args[0]];
                const Value& r = fn_.values[v.args[1]];
                if (r.op == Op::Const)
                    return parse(v.args[0], accum + int64_t(r.imm), depth + 1);
                if (l.op == Op::Const)
                    return parse(v.args[1], accum + int64_t(l.imm), depth + 1);
                return false;
            }
            case Op::Sub: {
                if (v.args.size() != 2) return false;
                const Value& r = fn_.values[v.args[1]];
                if (r.op != Op::Const) return false;
                return parse(v.args[0], accum - int64_t(r.imm), depth + 1);
            }
            default:
                return false;
        }
    };
    return parse(addr, 0, 0);
}

namespace {
// A scaled-index address: base + idx * stride + const_off.
struct ScaledAddr {
    std::string key;
    ValueId base = kNoValue;
    ValueId idx = kNoValue;
    int64_t stride = 0;
    int64_t const_off = 0;
};
}  // namespace

void CGen::analyse_object_types() {
    if (object_types_done_) return;
    object_types_done_ = true;
    auto note_indexed = [&](ValueId addr) {
        // Mark bases that are also indexed so they are not claimed as
        // plain structs. Only the base identity matters here.
        std::vector<ValueId> terms;
        std::function<void(ValueId, int)> flatten = [&](ValueId id, int depth) {
            if (id == kNoValue || size_t(id) >= fn_.values.size()) return;
            const Value& v = fn_.values[id];
            if (v.op == Op::Add && v.args.size() == 2 && depth < 4) {
                flatten(v.args[0], depth + 1);
                flatten(v.args[1], depth + 1);
            } else {
                terms.push_back(id);
            }
        };
        flatten(addr, 0);
        bool has_scaled = false;
        for (ValueId t : terms) {
            const Value& v = fn_.values[t];
            if ((v.op == Op::Shl || v.op == Op::Mul) && v.args.size() == 2)
                has_scaled = true;
        }
        if (!has_scaled) return;
        for (ValueId t : terms) {
            std::string key;
            ValueId base = kNoValue;
            int64_t off = 0;
            if (object_base(t, key, base, off) && off == 0)
                object_types_[key].indexed = true;
        }
    };
    auto note_access = [&](ValueId addr, uint8_t width) {
        if (width != 1 && width != 2 && width != 4 && width != 8) return;
        std::string key;
        ValueId base = kNoValue;
        int64_t off = 0;
        if (!object_base(addr, key, base, off)) {
            note_indexed(addr);
            return;
        }
        if (off < 0 || off > 8192) return;  // interior pointer / far field
        ObjectType& ot = object_types_[key];
        ++ot.accesses;
        auto inserted = ot.fields.emplace(off, width);
        if (!inserted.second && inserted.first->second != width)
            ot.conflict = true;
    };
    // Vtable slot loads: a pointer-width load through a loaded vptr at a
    // slot offset, whose value reaches an indirect call (possibly through
    // copy chains and a devirtualisation switch). The call arity types
    // the slot; conflicting arities for one load leave it unclaimed.
    for (const Value& v : fn_.values) {
        if (v.op != Op::Call || v.target == kNoValue) continue;
        const ValueId load_id = resolve_value(v.target);
        if (load_id == kNoValue || size_t(load_id) >= fn_.values.size())
            continue;
        const Value& load = fn_.values[load_id];
        if (load.op != Op::Load || load.args.empty() ||
            load.width != ptr_width())
            continue;
        std::string key;
        ValueId base = kNoValue;
        int64_t off = 0;
        if (!object_base(load.args[0], key, base, off)) continue;
        if (key.empty() || key[0] != 'l' || off < 0 ||
            off % ptr_width() != 0 || off / ptr_width() > 64)
            continue;
        auto inserted =
            vtable_slot_loads_.emplace(load_id, int(v.args.size()));
        if (!inserted.second &&
            inserted.first->second != int(v.args.size()))
            inserted.first->second = -1;
    }
    for (const Value& v : fn_.values)
        if (v.op == Op::Load && !v.args.empty()) note_access(v.args[0], v.width);
    for (const auto& b : fn_.blocks)
        for (const auto& s : b.stmts)
            if (s.kind == SsaStmt::Kind::Store) note_access(s.addr, s.width);

    for (auto& [key, ot] : object_types_) {
        (void)key;
        if (ot.conflict || ot.indexed) continue;
        if (ot.fields.size() < 2 || ot.accesses < 3) continue;
        int64_t prev_end = 0;
        bool ok = true;
        for (const auto& [off, width] : ot.fields) {
            if (off < prev_end || (width > 1 && off % width != 0)) {
                ok = false;  // overlap (union-like) or unaligned field
                break;
            }
            prev_end = off + width;
        }
        if (!ok) continue;
        // Layout hash (FNV-1a over the field list) names the type.
        uint64_t h = 1469598103934665603ull;
        for (const auto& [off, width] : ot.fields) {
            const std::string part =
                std::to_string(off) + ":" + std::to_string(unsigned(width)) + ";";
            for (char c : part) {
                h ^= uint64_t(uint8_t(c));
                h *= 1099511628211ull;
            }
        }
        char hash[16];
        snprintf(hash, sizeof(hash), "%08llx",
                 (unsigned long long)(h & 0xffffffffull));
        ot.type_name = std::string("binoryx_obj_") + hash;
        std::string def = "/* recovered object layout: " +
                          std::to_string(ot.fields.size()) + " fields, " +
                          std::to_string(prev_end) + " bytes */\nstruct " +
                          ot.type_name + " {\n";
        int64_t cur = 0;
        for (const auto& [off, width] : ot.fields) {
            if (off > cur)
                def += "    uint8_t pad_" + std::to_string(cur) + "[" +
                       std::to_string(off - cur) + "];\n";
            def += "    " + ctype_of(width, false) + " field_" +
                   std::to_string(off) + ";\n";
            cur = off + width;
        }
        def += "};";
        ot.definition = std::move(def);
        ot.qualified = true;
    }
}

std::string CGen::object_base_expr(const std::string& key, ValueId base) {
    const Value& v = fn_.values[base];
    if (v.op == Op::AddrOf) {
        auto it = stack_offset_var_.find(int64_t(v.extra));
        if (it == stack_offset_var_.end()) return "";
        const Var& var = fn_.vars[it->second];
        if (var.param_snapshot != UINT32_MAX) {
            // Incoming stack object: the parameter holds its address.
            note_read_var(var.param_snapshot);
            return var_name(var.param_snapshot);
        }
        note_read_var(it->second);
        return "&" + var_name(it->second);
    }
    if (v.op == Op::Const) {
        uint64_t delta = 0;
        const RecoveredString* rs = recovered_object(v.imm, delta);
        return rs ? rs->name : std::string();
    }
    (void)key;
    return expr(base, P_Prim, true, Ctx::Address);
}

bool CGen::field_ref(ValueId addr, uint8_t width, std::string& out) {
    if (typed_render_depth_ >= 4) return false;
    if (width != 1 && width != 2 && width != 4 && width != 8) return false;
    if (materialised_.count(addr)) return false;
    analyse_object_types();
    std::string key;
    ValueId base = kNoValue;
    int64_t off = 0;
    bool traced = false;
    if (!object_base(addr, key, base, off, &traced)) return false;
    // A traced load base that was not materialised would be re-loaded at
    // this access, where the original code read the temp that held it.
    if (traced && fn_.values[base].op == Op::Load &&
        !materialised_.count(base))
        return false;
    auto it = object_types_.find(key);
    if (it == object_types_.end() || !it->second.qualified) return false;
    auto fit = it->second.fields.find(off);
    if (fit == it->second.fields.end() || fit->second != width) return false;
    ++typed_render_depth_;
    const std::string base_expr = object_base_expr(key, base);
    --typed_render_depth_;
    if (base_expr.empty()) return false;
    used_type_defs_.insert(it->second.definition);
    out = "((struct " + it->second.type_name + " *)(uintptr_t)(" + base_expr +
          "))->field_" + std::to_string(off);
    return true;
}

bool CGen::typed_array_ref(ValueId addr, uint8_t width, std::string& out) {
    if (typed_render_depth_ >= 4) return false;
    if (width != 1 && width != 2 && width != 4 && width != 8) return false;
    if (materialised_.count(addr)) return false;
    // Flatten the additive address into terms and classify each one.
    std::vector<ValueId> terms;
    std::function<void(ValueId, int)> flatten = [&](ValueId id, int depth) {
        if (id == kNoValue || size_t(id) >= fn_.values.size()) return;
        const Value& v = fn_.values[id];
        if (v.op == Op::Add && v.args.size() == 2 && depth < 4) {
            flatten(v.args[0], depth + 1);
            flatten(v.args[1], depth + 1);
        } else {
            terms.push_back(id);
        }
    };
    flatten(addr, 0);
    if (terms.size() < 2) return false;
    ScaledAddr sa;
    for (ValueId t : terms) {
        const Value& v = fn_.values[t];
        // Scaled index: idx << k or idx * stride.
        int64_t stride = 0;
        ValueId idx = kNoValue;
        if (v.op == Op::Shl && v.args.size() == 2 &&
            fn_.values[v.args[1]].op == Op::Const &&
            fn_.values[v.args[1]].imm <= 6 &&
            fn_.values[v.args[0]].op != Op::Const) {
            stride = int64_t(1) << fn_.values[v.args[1]].imm;
            idx = v.args[0];
        } else if (v.op == Op::Mul && v.args.size() == 2) {
            for (int k = 0; k < 2; ++k) {
                const Value& c = fn_.values[v.args[size_t(k)]];
                const Value& o = fn_.values[v.args[size_t(1 - k)]];
                if (c.op == Op::Const && o.op != Op::Const && c.imm >= 1 &&
                    c.imm <= 64) {
                    stride = int64_t(c.imm);
                    idx = v.args[size_t(1 - k)];
                }
            }
        }
        if (idx != kNoValue) {
            if (sa.idx != kNoValue) return false;  // two indices: not an array
            sa.idx = idx;
            sa.stride = stride;
            continue;
        }
        std::string key;
        ValueId base = kNoValue;
        int64_t off = 0;
        bool traced = false;
        if (object_base(t, key, base, off, &traced)) {
            if (traced && fn_.values[base].op == Op::Load &&
                !materialised_.count(base))
                return false;
            if (sa.base != kNoValue) {
                // A second pointer-shaped term is a stride-1 index.
                if (sa.idx != kNoValue) return false;
                sa.idx = t;
                sa.stride = 1;
                continue;
            }
            sa.key = key;
            sa.base = base;
            sa.const_off += off;
            continue;
        }
        if (v.op == Op::Const) {
            sa.const_off += int64_t(v.imm);
            continue;
        }
        // Any other term is a stride-1 index.
        if (sa.idx != kNoValue) return false;
        sa.idx = t;
        sa.stride = 1;
    }
    if (sa.base == kNoValue || sa.idx == kNoValue) return false;
    if (sa.stride <= 0 || sa.stride % width != 0) return false;
    if (sa.const_off % width != 0 || sa.const_off < -8192 || sa.const_off > 8192)
        return false;
    // Byte indexing into a recovered string / frame object already renders
    // as `name[i]` through array_ref; that form is clearer than a cast.
    if (width == 1 && (sa.key[0] == 'g' || sa.key[0] == 's')) return false;
    const std::string base_expr = object_base_expr(sa.key, sa.base);
    if (base_expr.empty()) return false;
    const int64_t mult = sa.stride / width;
    const int64_t k = sa.const_off / width;
    // With a displacement appended, the index must render at additive
    // precedence: `x & 0xffffffff + 20` parses as `x & (0xffffffff + 20)`
    // and reads the wrong table (measured switch lookup table).
    std::string index = expr(sa.idx, (mult == 1 && k != 0) ? P_Add + 1 : 0);
    if (mult > 1) index = "(" + index + ") * " + std::to_string(mult);
    if (k > 0) index += " + " + std::to_string(k);
    if (k < 0) index += " - " + std::to_string(-k);
    out = "((" + ctype_of(width, false) + " *)(uintptr_t)(" + base_expr +
          "))[" + index + "]";
    return true;
}

std::string CGen::fnptr_type(size_t argc) {
    const std::string name = "binoryx_fnptr_" + std::to_string(argc);
    std::string def = "typedef uint64_t (*" + name + ")(";
    if (argc == 0) def += "void";
    for (size_t i = 0; i < argc; ++i) def += (i ? ", uint64_t" : "uint64_t");
    def += ");";
    used_type_defs_.insert(def);
    return name;
}

std::string CGen::vtable_type(int64_t slot, size_t argc) {
    const std::string name = "binoryx_vtable_s" + std::to_string(slot) + "_a" +
                             std::to_string(argc);
    std::string def = "/* vtable-like dispatch table: slot " +
                      std::to_string(slot) + " called with " +
                      std::to_string(argc) + " argument(s) */\nstruct " + name +
                      " {\n";
    for (int64_t i = 0; i < slot; ++i)
        def += "    uintptr_t slot_" + std::to_string(i) + ";\n";
    def += "    uint64_t (*slot_" + std::to_string(slot) + ")(";
    if (argc == 0) def += "void";
    for (size_t i = 0; i < argc; ++i) def += (i ? ", uint64_t" : "uint64_t");
    def += ");\n};";
    used_type_defs_.insert(def);
    return name;
}

bool CGen::vtable_slot_ref(ValueId id, const Value& load, std::string& out) {
    if (typed_render_depth_ >= 4) return false;
    analyse_object_types();
    auto it = vtable_slot_loads_.find(id);
    if (it == vtable_slot_loads_.end() || it->second < 0) return false;
    if (load.args.empty() || load.width != ptr_width()) return false;
    std::string key;
    ValueId base = kNoValue;
    int64_t off = 0;
    if (!object_base(load.args[0], key, base, off)) return false;
    if (key.empty() || key[0] != 'l' || off < 0 || off % ptr_width() != 0)
        return false;
    const int64_t slot = off / ptr_width();
    if (slot > 64) return false;
    // Rendered at the load's own site (its definition, or wherever the
    // existing inlining already re-rendered this load), so the typed form
    // performs exactly the loads the generic form did.
    ++typed_render_depth_;
    const std::string vptr = expr(base, P_Prim, true, Ctx::Value);
    --typed_render_depth_;
    out = "(uint64_t)(uintptr_t)((struct " +
          vtable_type(slot, size_t(it->second)) + " *)(uintptr_t)(" + vptr +
          "))->slot_" + std::to_string(slot);
    return true;
}

std::string CGen::vtable_callee(const Value& call) {
    if (call.target == kNoValue || materialised_.count(call.target)) return "";
    const Value& tv = fn_.values[call.target];
    if (tv.op != Op::Load || tv.args.empty() || tv.width != ptr_width())
        return "";
    std::string key;
    ValueId base = kNoValue;
    int64_t off = 0;
    if (!object_base(tv.args[0], key, base, off)) return "";
    // The dispatch shape: the slot address is a loaded vptr plus a
    // pointer-sized slot offset. A variable or global base is an
    // ops-struct field / function table, not a vtable.
    if (key.empty() || key[0] != 'l') return "";
    if (off < 0 || off % ptr_width() != 0) return "";
    const int64_t slot = off / ptr_width();
    if (slot > 64) return "";
    ++typed_render_depth_;
    const std::string vptr = expr(base, P_Prim, true, Ctx::Value);
    --typed_render_depth_;
    return "((struct " + vtable_type(slot, call.args.size()) +
           " *)(uintptr_t)(" + vptr + "))->slot_" + std::to_string(slot);
}

// Recognise an array reference in the address expression: `&local + i`,
// `&local`, `base_global + i`, or a recovered string. Rendering these as
// `name[index]` is what makes the output look like source rather than pointer
// arithmetic.
bool CGen::array_ref(ValueId addr, uint8_t width, std::string& out) {
    if (addr == kNoValue) return false;
    const Value& v = fn_.values[addr];
    uint64_t base_const = 0;
    ValueId base_const_id = kNoValue;
    int64_t stack_off = 0;
    bool have_base = false, base_is_stack = false;
    ValueId idx = kNoValue;

    int64_t const_off = 0;
    auto flatten = [&](auto&& self, const Value& b, int depth) -> void {
        if (depth > 4) return;
        if (b.op == Op::Const) {
            if (!have_base || base_is_stack) const_off += int64_t(b.imm);
            else base_const += b.imm;
            if (!have_base) {
                base_const = b.imm;
                base_const_id = ValueId(&b - &fn_.values[0]);
                have_base = true;
            }
            return;
        }
        if (b.op == Op::AddrOf) {
            stack_off = int64_t(b.extra);
            base_is_stack = true;
            have_base = true;
            return;
        }
        if (b.op == Op::Add && b.args.size() == 2) {
            self(self, fn_.values[b.args[0]], depth + 1);
            self(self, fn_.values[b.args[1]], depth + 1);
            return;
        }
        if (idx == kNoValue) idx = ValueId(&b - &fn_.values[0]);
    };

    auto classify = [&](const Value& b) {
        if (b.op == Op::AddrOf) {
            stack_off = int64_t(b.extra);
            base_is_stack = true;
            have_base = true;
            return true;
        }
        if (b.op == Op::Const) {
            base_const = b.imm;
            base_const_id = ValueId(&b - &fn_.values[0]);
            have_base = true;
            return true;
        }
        return false;
    };

    if (classify(v)) {
        // plain `&x` or a constant address
    } else if (v.op == Op::Add && v.args.size() == 2) {
        const Value& l = fn_.values[v.args[0]];
        const Value& r = fn_.values[v.args[1]];
        if (classify(l)) idx = v.args[1];
        else if (classify(r)) idx = v.args[0];
        else {
            // Nested arithmetic: `(&x + i) + constant`, `(base + i) - 4`.
            have_base = false;
            base_is_stack = false;
            base_const = 0;
            base_const_id = kNoValue;
            stack_off = 0;
            idx = kNoValue;
            flatten(flatten, v, 0);
            if (!have_base) return false;
        }
    } else {
        return false;
    }
    if (!have_base) return false;
    // A constant addend next to a proven pointer is an offset into that
    // pointer, not an array base: `p[0x400]`, never `data_400[p]`.
    if (!base_is_stack && idx != kNoValue && base_const_id != kNoValue &&
        !const_base_ok(base_const_id, idx))
        return false;
    if (base_is_stack) stack_off += const_off; else base_const += uint64_t(const_off);

    // `name[i]` scales by the element type, so it is only correct for a real
    // byte array. A recovered string is declared as `char[]`; a stack slot is a
    // scalar, and indexing it would silently multiply the offset by its size.
    if (width != 1) return false;

    std::string name;
    int64_t delta = 0;
    bool is_object = false;
    if (base_is_stack) {
        auto it = stack_offset_var_.find(stack_off);
        if (it == stack_offset_var_.end()) {
            // Inside the frame object: `&frame + delta + i` is frame[delta+i].
            for (const auto& [off, id] : stack_offset_var_) {
                const Var& cand = fn_.vars[id];
                if (cand.extent <= 0) continue;
                if (stack_off < off || stack_off >= off + cand.extent) continue;
                it = stack_offset_var_.find(off);
                delta = stack_off - off;
                break;
            }
            if (it == stack_offset_var_.end()) return false;
        }
        const Var& v = fn_.vars[it->second];
        if (v.width != 1) return false;  // not a byte object: keep the pointer form
        is_object = v.extent > 0;
        name = var_name(it->second);
        note_read_var(it->second);
    } else {
        if (opt_.recovered) {
            auto it = opt_.recovered->find(base_const);
            if (it != opt_.recovered->end() && it->second.len > 0) name = it->second.name;
        }
        if (name.empty()) {
            auto it = global_var_.find(base_const);
            if (it == global_var_.end()) return false;
            name = var_name(it->second);
        }
    }
    if (idx == kNoValue) {
        // A bare `&object` load/store is element 0, not the array itself.
        out = is_object ? name + "[" + std::to_string(delta) + "]" : name;
    } else if (delta != 0) {
        out = name + "[" + expr(idx, P_Add + 1) + " + " + std::to_string(delta) + "]";
    } else {
        out = name + "[" + expr(idx, 0) + "]";
    }
    return true;
}

void CGen::emit_stmt(const Stmt& s, int indent) {
    if (s.kind != Stmt::Kind::Def && s.kind != Stmt::Kind::Seq)
        last_assign_valid_ = false;
    switch (s.kind) {
        case Stmt::Kind::Label:
            out_ << "L" << s.label << ":;\n";
            emit_context_ += "/L" + std::to_string(++emit_context_counter_);
            break;
        case Stmt::Kind::Def: {
            const Var& var = fn_.vars[s.var];
            const bool is_phi = is_phi_var(s.var);
            const bool mat = materialised_.count(s.value) > 0;
            if (binoryx_env::get("BINORYX_DEBUG"))
                fprintf(stderr, "  def var=%s phi=%d mat=%d uses=%d op=%d\n",
                        var_name(s.var).c_str(), int(is_phi), int(mat),
                        use_count_[s.value], int(fn_.values[s.value].op));
            const uint32_t owner =
                (mat && mat_owner_.count(s.value)) ? mat_owner_[s.value] : s.var;
            const bool owns = mat && owner == s.var;
            const bool fresh = mat && fresh_vars_.count(owner) > 0;
            const bool feeds_phi = is_phi && needed_vars_.count(s.var) > 0 &&
                                   phi_edge_values_.count(s.value) > 0;
            // Dead by liveness: a pure definition is not emitted at all
            // (and its right-hand side is not even rendered, so it
            // declares nothing). A side-effecting one falls through to
            // the bare-call emission below.
            if (dead_defs_.count(&s) && !bare_call_defs_.count(&s)) break;
            if (!feeds_phi && !mat) break;  // inlined at the use site
            if (var.storage == Var::Storage::Global) break;
            const Value& sv = fn_.values[s.value];
            // Not only a bare call: `n * fact(n-1)` re-expanded at a second
            // defining site calls fact again (exponentially, for recursion).
            const bool side_effecting = contains_side_effect(s.value);
            // Dead-assignment elimination: a previous emission pass proved
            // this temp/fresh owner is written but never read, and no
            // defining site of it contains a call or intrinsic.
            if (dead_owners_.count(owner) && !side_effecting &&
                (s.var == owner || dead_owners_.count(s.var)))
                break;
            written_owners_[owner].side_effecting |= side_effecting;
            // A value already written to its snapshot variable is not written
            // again when re-evaluating it would repeat a call, or when the
            // expansion reads the snapshot itself (`x = x + a` twice on a
            // loop edge). A plain reload must be written at every defining
            // site: the loop body overwrote the cell, so skipping the
            // post-loop reload leaves the following store addressing through
            // the loop's last value.
            bool write_owner = true;
            // An edge copy moves an already-computed value into the phi
            // variable along one incoming edge. Re-expanding the expression
            // there re-reads its operand cells at edge time, but the value
            // was computed in the predecessor, before those cells were
            // updated: the unrolled-loop counter `edi - 8` recomputed on the
            // exit edge subtracts 8 a second time. Once the snapshot has
            // been written at the real definition site, the edge copy is a
            // plain copy from the snapshot. The same holds for any later
            // defining site of a value whose snapshot is already written:
            // the expression's operands may have moved on since it was
            // computed. A leaf that merely names a cell (Var/Reg/Phi) is
            // exempt: copying the cell's current contents is the whole
            // point of that site, as is a load at a non-edge site, which
            // may be a genuine re-read on a path the first site never ran.
            const bool edge_copy =
                phi_incoming_pairs_.count({s.var, s.value}) > 0 &&
                ssa_def_pairs_.count({s.var, s.value}) == 0;
            const bool leaf_cell = sv.op == Op::Var || sv.op == Op::Reg ||
                                   sv.op == Op::Phi;
            // The snapshot counts as written here only when a write was
            // emitted in an enclosing context (a prefix of the current
            // emission context), so it runs on every path reaching this
            // site. An edge copy is the exception: it executes exactly
            // when its predecessor ran, and the defining site in that
            // predecessor (often a loop body) is not an enclosing context
            // of the exit-edge copy, so any earlier write serves it.
            bool owner_available = false;
            {
                // An identical alias identity sharing this snapshot counts
                // as the same write: re-expanding here would recompute
                // the value from cells that may have moved on.
                auto canonical = [this](ValueId id) {
                    auto al = mat_alias_.find(id);
                    return al == mat_alias_.end() ? id : al->second;
                };
                for (const auto& [pair, contexts] : owner_written_) {
                    if (pair.second != owner) continue;
                    if (canonical(pair.first) != canonical(s.value)) continue;
                    for (const std::string& ctx : contexts) {
                        if (edge_copy || owner_write_available(ctx)) {
                            owner_available = true;
                            break;
                        }
                    }
                    if (owner_available) break;
                }
            }
            if (mat && owner != s.var &&
                (edge_copy || (!leaf_cell && sv.op != Op::Load)) &&
                owner_available)
                write_owner = false;
            if (mat && !emitted_var_values_
                            .insert({s.value, owner, emit_context_})
                            .second) {
                bool self_read = reads_var_of(s.value, {owner});
                if (!self_read) {
                    std::vector<ValueId> work{sv.args.begin(), sv.args.end()};
                    std::set<ValueId> seen;
                    while (!work.empty() && !self_read) {
                        const ValueId cur = work.back();
                        work.pop_back();
                        if (cur == kNoValue || !seen.insert(cur).second) continue;
                        auto mo = mat_owner_.find(cur);
                        if (materialised_.count(cur) && mo != mat_owner_.end() &&
                            mo->second == owner)
                            self_read = true;
                        for (ValueId a : fn_.values[cur].args) work.push_back(a);
                    }
                }
                if (self_read || side_effecting) write_owner = false;
            }
            // Redundant-assignment elimination: this site would emit
            // exactly the assignment line emitted immediately before it in
            // the same context, with nothing in between that could change
            // the variable or memory. The second write is dead.
            {
                const bool phi_upd =
                    phi_incoming_pairs_.count({s.var, s.value}) > 0;
                const bool cell_copy =
                    !coalesce_defs_.count(&s) && !dead_copy_defs_.count(&s) &&
                    s.var != owner && var_name(s.var) != var_name(owner) &&
                    (var.storage == Var::Storage::Stack ||
                     (is_phi && phi_upd) || (mat && !write_owner && !is_phi));
                auto al = mat_alias_.find(s.value);
                const ValueId canon = al == mat_alias_.end() ? s.value : al->second;
                if (last_assign_valid_ && last_assign_ctx_ == emit_context_ &&
                    (last_assign_value_ == canon ||
                     (!side_effecting && !last_assign_side_effecting_ &&
                      last_assign_key_ == assign_key(sv))) &&
                    ((write_owner && !cell_copy &&
                      last_assign_lhs_ == owner) ||
                     (!write_owner && cell_copy &&
                      last_assign_lhs_ == s.var)))
                    break;
            }
            // Render the value as an expression: this statement is the
            // definition that the materialisation refers to, so asking for the
            // variable here would produce `x = x`.
            // One call, two destinations: a value that lands in a register and
            // in the stack slot it is spooled to is one node with two defining
            // statements. Re-expanding it at the second would call the helper
            // twice. Copy the first destination instead.
            std::string rhs;
            auto first = emitted_side_effects_.find(s.value);
            const bool already_called =
                side_effecting && first != emitted_side_effects_.end() &&
                first->second.second == emit_context_;
            if (bare_call_defs_.count(&s) && (!write_owner || already_called))
                break;
            read_attrib_.push_back(owner);
            if (side_effecting && first != emitted_side_effects_.end() &&
                first->second.first != owner &&
                first->second.second == emit_context_) {
                note_read_var(first->second.first);
                rhs = var_name(first->second.first);
            } else {
                rhs = expr(s.value, 0, /*allow_materialised=*/false, Ctx::Pointer);
                if (side_effecting)
                    emitted_side_effects_[s.value] = {owner, emit_context_};
            }
            read_attrib_.pop_back();
            const std::string owner_name = var_name(owner);
            // Dead target, live side effect: the call runs as a bare
            // statement and no variable is declared for its result.
            // When the snapshot was already written on this path the
            // call has already run, so nothing is emitted.
            if (bare_call_defs_.count(&s)) {
                if (write_owner && !already_called && rhs != owner_name)
                    line(rhs + ";", indent);
                last_assign_valid_ = false;
                break;
            }
            // Coalescing: the materialised owner is dead and the cell
            // it would be copied into is live, so write the cell
            // directly. Only when this site really evaluates the value;
            // when the snapshot already holds it, the copy below is
            // the faithful emission.
            const bool coalesce = coalesce_defs_.count(&s) && write_owner;
            const uint32_t dest = coalesce ? s.var : owner;
            const std::string dest_name = var_name(dest);
            bool owner_line = false, cell_line = false;
            if (write_owner && rhs != dest_name) {
                owner_line = true;
                declared_.insert(dest);
                line(dest_name + " = " + rhs + ";", indent);
                if (mat && !coalesce)
                    owner_written_[{s.value, owner}].push_back(emit_context_);
            } else if (mat && write_owner && !coalesce) {
                // `owner = owner`: the snapshot already holds the value.
                owner_written_[{s.value, owner}].push_back(emit_context_);
            }
            // The defining cell itself still has to receive the value when
            // its merged (phi) value or its stack slot is read by name, and
            // whenever the snapshot write was skipped above because the
            // snapshot already holds the value: this site is then exactly
            // the copy from snapshot to cell.
            //
            // A phi cell is the exception that must be narrowed: writing a
            // value that does not flow into that cell's phi destroys the
            // merged value later expansions in the block still read by the
            // cell's name. ARM32 gcd is the canonical case: the quotient
            // call lands in r0 (`result = mat40`), then the remainder
            // snapshot expands as `result % r_r1` and reads the quotient
            // instead of the loop-carried dividend, so gcd(1071, 462)
            // returns 2 instead of 21. The materialised owner already
            // holds the new value for every SSA read of it; the phi cell
            // only needs the copy when this value is the phi's incoming
            // update. A stack slot keeps the copy unconditionally because
            // it is also read through memory by name.
            const bool phi_update =
                phi_incoming_pairs_.count({s.var, s.value}) > 0;
            if (!coalesce && !dead_copy_defs_.count(&s) &&
                s.var != owner && var_name(s.var) != owner_name &&
                (var.storage == Var::Storage::Stack ||
                 (is_phi && phi_update) ||
                 (mat && !write_owner && !is_phi))) {
                cell_line = true;
                written_owners_[owner].cell_copy = true;
                declared_.insert(s.var);
                read_attrib_.push_back(s.var);
                note_read_var(owner);
                read_attrib_.pop_back();
                line(var.name + " = " + owner_name + ";", indent);
            }
            if (owner_line != cell_line) {
                auto al = mat_alias_.find(s.value);
                last_assign_valid_ = true;
                last_assign_lhs_ = owner_line ? dest : s.var;
                last_assign_value_ =
                    al == mat_alias_.end() ? s.value : al->second;
                last_assign_ctx_ = emit_context_;
                last_assign_key_ = assign_key(sv);
                last_assign_side_effecting_ = side_effecting;
            } else if (owner_line) {
                last_assign_valid_ = false;
            }
            break;
        }
        case Stmt::Kind::Store: {
            const Value& addr = fn_.values[s.addr];
            {
                std::string typed;
                if (field_ref(s.addr, s.width, typed) ||
                    typed_array_ref(s.addr, s.width, typed)) {
                    line(typed + " = " +
                             expr(s.store_value, 0, true, Ctx::Pointer) + ";",
                         indent);
                    break;
                }
            }
            if (opt_.recovered) {
                uint64_t base = 0;
                ValueId idx = kNoValue;
                ValueId base_const = kNoValue;
                if (addr.op == Op::Const) {
                    base = addr.imm;
                    base_const = s.addr;
                } else if (addr.op == Op::Add && addr.args.size() == 2) {
                    const Value& l = fn_.values[addr.args[0]];
                    const Value& r = fn_.values[addr.args[1]];
                    if (l.op == Op::Const) { base = l.imm; base_const = addr.args[0]; idx = addr.args[1]; }
                    else if (r.op == Op::Const) { base = r.imm; base_const = addr.args[1]; idx = addr.args[0]; }
                }
                // As in the load path: a constant next to a proven pointer
                // is an offset into that pointer, not the object base.
                if (base_const != kNoValue && !const_base_ok(base_const, idx)) {
                    base = 0;
                    base_const = kNoValue;
                    idx = kNoValue;
                }
                auto it = (base_const == kNoValue) ? opt_.recovered->end()
                                                   : opt_.recovered->find(base);
                std::string inside_name;
                uint64_t inside_delta = 0;
                const bool inside = base_const != kNoValue &&
                                    it == opt_.recovered->end() &&
                                    recovered_ref(base, inside_name, inside_delta);
                if (it != opt_.recovered->end() && s.width != 1) {
                    std::string addr = it->second.name;
                    if (idx != kNoValue) addr += " + " + expr(idx, P_Add + 1);
                    line("*(" + ctype_of(s.width, false) + " *)(" + addr + ") = " +
                             expr(s.store_value, 0, true, Ctx::Pointer) + ";", indent);
                    break;
                }
                if (inside && s.width != 1) {
                    std::string addr = inside_name;
                    if (inside_delta) addr += " + " + std::to_string(inside_delta);
                    if (idx != kNoValue) addr += " + " + expr(idx, P_Add + 1);
                    line("*(" + ctype_of(s.width, false) + " *)(" + addr + ") = " +
                             expr(s.store_value, 0, true, Ctx::Pointer) + ";", indent);
                    break;
                }
                if (it != opt_.recovered->end() && it->second.len > 0) {
                    const std::string& nm = it->second.name;
                    const std::string lhs = (idx == kNoValue) ? nm + "[0]" : nm + "[" + expr(idx, 0) + "]";
                    line(lhs + " = " + expr(s.store_value, 0, true, Ctx::Pointer) + ";", indent);
                    break;
                }
            }
            if (addr.op == Op::AddrOf) {
                auto it = stack_offset_var_.find(int64_t(addr.extra));
                // The frame object is an array: a store to its base goes
                // through the array/pointer form below, not `name = value`.
                // Likewise a store to an incoming stack object writes through
                // the parameter pointer, not over the parameter itself.
                if (it != stack_offset_var_.end() && fn_.vars[it->second].extent == 0 &&
                    fn_.vars[it->second].param_snapshot == UINT32_MAX) {
                    declared_.insert(it->second);
                    line(var_name(it->second) + " = " + expr(s.store_value, 0, true, Ctx::Pointer) + ";", indent);
                    break;
                }
            }
            std::string arr;
            if (array_ref(s.addr, s.width, arr)) {
                line(arr + " = " + expr(s.store_value, 0, true, Ctx::Pointer) + ";", indent);
                break;
            }
            const std::string lhs = expr(s.addr, P_Prim, true, Ctx::Address);
            line("*(" + ctype_of(s.width, false) + " *)(" + lhs + ") = " + expr(s.store_value, 0, true, Ctx::Pointer) +
                     ";",
                 indent);
            break;
        }
        case Stmt::Kind::Return:
            if (s.has_return) {
                ValueId v = s.ret;
                const Value& val = fn_.values[v];
                if (val.op == Op::Cast && !val.args.empty() &&
                    fn_.values[val.args[0]].width == fn_.ret_width)
                    v = val.args[0];
                line("return " + expr(v, 0, true, Ctx::Pointer) + ";", indent);
            }
            else line("return;", indent);
            break;
        case Stmt::Kind::Break: line("break;", indent); break;
        case Stmt::Kind::Continue: line("continue;", indent); break;
        case Stmt::Kind::Goto: line("goto L" + std::to_string(s.label) + ";", indent); break;
        case Stmt::Kind::Comment: line("/* " + s.comment + " */", indent); break;
        case Stmt::Kind::If: {
            std::string cond = s.cond_is_imm ? (s.cond_imm ? "1" : "0")
                                             : cond_expr(s.cond, s.negate);
            line("if (" + cond + ") {", indent);
            {
                const std::string saved = emit_context_;
                emit_context_ = saved + "/I" + std::to_string(++emit_context_counter_);
                emit_body(s.body, indent + 1);
                if (!s.else_body.empty()) {
                    line("} else {", indent);
                    emit_context_ = saved + "/E" + std::to_string(++emit_context_counter_);
                    emit_body(s.else_body, indent + 1);
                }
                emit_context_ = saved;
            }
            line("}", indent);
            break;
        }
        case Stmt::Kind::Loop: {
            // Fail closed: a loop whose body produces no statement is a hole in
            // the reconstruction, and emitting it would hang the caller. A hang
            // is worse than a wrong answer because it cannot be triaged.
            bool body_emits = false;
            for (const auto& bs : s.body)
                if (bs && stmt_emits(*bs)) { body_emits = true; break; }
            if (!body_emits) {
                line("/* loop body not reconstructed: the region could not be lifted */",
                     indent);
                break;
            }
            if (s.infinite) {
                size_t first = 0;
                while (first < s.body.size() && s.body[first] && !stmt_emits(*s.body[first]))
                    ++first;
                if (first < s.body.size() && s.body[first] &&
                    s.body[first]->kind == Stmt::Kind::If && s.body[first]->else_body.empty() &&
                    s.body[first]->body.size() == 1 && s.body[first]->body[0] &&
                    s.body[first]->body[0]->kind == Stmt::Kind::Break) {
                    const Stmt& test = *s.body[first];
                    line("while (" + cond_expr(test.cond, !test.negate) + ") {", indent);
                    const std::string saved = emit_context_;
                    emit_context_ = saved + "/W" + std::to_string(++emit_context_counter_);
                    for (size_t k = first + 1; k < s.body.size(); ++k)
                        if (s.body[k]) emit_stmt(*s.body[k], indent + 1);
                    emit_context_ = saved;
                    line("}", indent);
                    break;
                }
                line("while (1) {", indent);
            } else if (s.is_do_while) {
                line("do {", indent);
                const std::string saved = emit_context_;
                emit_context_ = saved + "/D" + std::to_string(++emit_context_counter_);
                // The condition was computed in the loop block from the
                // values that entered the iteration: `cmp edi,2` runs before
                // `mov edi,ecx` installs the next counter, so the test is on
                // the old edi even though C evaluates the do-while condition
                // after the body has overwritten the cell. A leaf operand
                // (phi/live-in/register cell) that the body writes is
                // therefore snapshotted at the top of the body and the
                // condition reads the snapshot. Operands defined inside the
                // body are not leaves; they render through their own
                // materialisation.
                std::map<uint32_t, uint32_t> subst;
                if (s.cond != kNoValue && !materialised_.count(s.cond)) {
                    std::set<uint32_t> written;
                    std::function<void(const std::vector<StmtPtr>&)> collect =
                        [&](const std::vector<StmtPtr>& body) {
                            for (const auto& bs : body) {
                                if (!bs) continue;
                                if (bs->kind == Stmt::Kind::Def) {
                                    written.insert(bs->var);
                                    auto mo = mat_owner_.find(bs->value);
                                    if (materialised_.count(bs->value) &&
                                        mo != mat_owner_.end())
                                        written.insert(mo->second);
                                }
                                collect(bs->body);
                                collect(bs->else_body);
                                for (const auto& c : bs->cases) collect(c.body);
                            }
                        };
                    collect(s.body);
                    std::set<uint32_t> leaves;
                    std::vector<ValueId> work{s.cond};
                    std::set<ValueId> seen;
                    while (!work.empty()) {
                        const ValueId cur = work.back();
                        work.pop_back();
                        if (cur == kNoValue || !seen.insert(cur).second) continue;
                        if (cur != s.cond && materialised_.count(cur)) continue;
                        const Value& cv = fn_.values[cur];
                        if (cv.op == Op::Var || cv.op == Op::Phi ||
                            cv.op == Op::Reg)
                            leaves.insert(uint32_t(cv.extra));
                        for (ValueId a : cv.args) work.push_back(a);
                    }
                    for (uint32_t cell : leaves) {
                        if (!written.count(cell) || cell >= fn_.vars.size())
                            continue;
                        // A snapshot temp whose parked value lives in a
                        // materialised variable is never assigned itself;
                        // reading it here would read it uninitialised.
                        auto parked = snapshot_value_.find(cell);
                        if (parked != snapshot_value_.end() &&
                            materialised_.count(parked->second))
                            continue;
                        Var snap;
                        snap.storage = Var::Storage::Temp;
                        snap.width = 8;
                        snap.is_signed = false;
                        std::set<std::string> taken;
                        for (const auto& var : fn_.vars) taken.insert(var.name);
                        size_t n = fn_.vars.size();
                        do {
                            snap.name = "snap" + std::to_string(n++);
                        } while (taken.count(snap.name));
                        snap.ctype = ctype_of(snap.width, snap.is_signed);
                        const uint32_t snap_id = fn_.add_var(std::move(snap));
                        subst[cell] = snap_id;
                        declared_.insert(snap_id);
                        read_attrib_.push_back(snap_id);
                        note_read_var(cell);
                        read_attrib_.pop_back();
                        line(var_name(snap_id) + " = " + var_name(cell) + ";",
                             indent + 1);
                    }
                }
                emit_body(s.body, indent + 1);
                emit_context_ = saved;
                const std::map<uint32_t, uint32_t> saved_subst = cond_subst_;
                cond_subst_ = subst;
                const std::string cond = cond_expr(s.cond, false);
                cond_subst_ = saved_subst;
                line("} while (" + cond + ");", indent);
                return;
            } else {
                line("while (" + cond_expr(s.cond, s.negate) + ") {", indent);
            }
            {
                const std::string saved = emit_context_;
                emit_context_ = saved + "/W" + std::to_string(++emit_context_counter_);
                emit_body(s.body, indent + 1);
                emit_context_ = saved;
            }
            line("}", indent);
            break;
        }
        case Stmt::Kind::For: {
            // Recovered counted loop. The legacy emitter works
            // statement-wise, so init/step statements are rendered into
            // a scratch buffer and folded into the for header; that is
            // what makes `continue` run the step, as the structurizer's
            // contract requires. Only Def/Store statements can go in a
            // header; anything else falls back to init + while + step at
            // the body end (where continue skips the step, which is why
            // that form is only the fallback). Rendering is the single
            // emission of those statements, captured rather than printed,
            // so emitter state advances exactly as in-place emission.
            bool body_emits = false;
            for (const auto& bs : s.body)
                if (bs && stmt_emits(*bs)) { body_emits = true; break; }
            bool step_emits = false;
            for (const auto& bs : s.for_step)
                if (bs && stmt_emits(*bs)) { step_emits = true; break; }
            if (!body_emits && !step_emits) {
                // Fail closed, as for Loop: an empty counted loop whose
                // step also emits nothing would hang the caller.
                line("/* loop body not reconstructed: the region could not be lifted */",
                     indent);
                break;
            }
            auto header_part = [&](const std::vector<StmtPtr>& stmts,
                                   std::string& out) {
                // Kind check first: once a statement is rendered the
                // emitter state has advanced, so a later refusal could
                // not fall back without emitting it twice.
                for (const auto& st : stmts) {
                    if (!st || st->kind == Stmt::Kind::Comment) continue;
                    if (st->kind != Stmt::Kind::Def &&
                        st->kind != Stmt::Kind::Store)
                        return false;
                }
                std::vector<std::string> parts;
                for (const auto& st : stmts) {
                    if (!st || st->kind == Stmt::Kind::Comment) continue;
                    if (!stmt_emits(*st)) continue;
                    std::ostringstream saved;
                    saved.swap(out_);
                    emit_stmt(*st, 0);
                    std::string text = out_.str();
                    out_.swap(saved);
                    while (!text.empty() &&
                           (text.back() == '\n' || text.back() == ' ' ||
                            text.back() == ';'))
                        text.pop_back();
                    // Def/Store render one line; an annotation comment
                    // may add another. Flatten rather than refuse: the
                    // statement is already emitted exactly once.
                    for (char& c : text)
                        if (c == '\n') c = ' ';
                    if (!text.empty()) parts.push_back(text);
                }
                out.clear();
                for (size_t i = 0; i < parts.size(); ++i) {
                    if (i) out += ", ";
                    out += parts[i];
                }
                return true;
            };
            std::string init, step;
            const std::string cond = s.cond_is_imm
                                         ? (s.cond_imm ? "1" : "0")
                                         : cond_expr(s.cond, s.negate);
            // Both lists are kind-checked inside header_part before any
            // rendering, but init renders before step is checked, so the
            // step kinds are verified here first.
            bool step_kinds_ok = true;
            for (const auto& st : s.for_step)
                if (st && st->kind != Stmt::Kind::Comment &&
                    st->kind != Stmt::Kind::Def &&
                    st->kind != Stmt::Kind::Store)
                    step_kinds_ok = false;
            if (step_kinds_ok && header_part(s.for_init, init) &&
                header_part(s.for_step, step)) {
                line("for (" + init + "; " + cond + "; " + step + ") {",
                     indent);
                const std::string saved = emit_context_;
                emit_context_ =
                    saved + "/F" + std::to_string(++emit_context_counter_);
                emit_body(s.body, indent + 1);
                emit_context_ = saved;
                line("}", indent);
            } else {
                emit_body(s.for_init, indent);
                line("while (" + cond + ") {", indent);
                const std::string saved = emit_context_;
                emit_context_ =
                    saved + "/W" + std::to_string(++emit_context_counter_);
                emit_body(s.body, indent + 1);
                emit_body(s.for_step, indent + 1);
                emit_context_ = saved;
                line("}", indent);
            }
            break;
        }
        case Stmt::Kind::Switch: {
            line("switch (" + expr(s.switch_value, 0) + ") {", indent);
            for (const auto& c : s.cases) {
                if (c.is_default) line("default:", indent + 1);
                else line("case " + std::to_string(c.value) + ":", indent + 1);
                {
                    const std::string saved = emit_context_;
                    emit_context_ = saved + "/S" + std::to_string(++emit_context_counter_);
                    emit_body(c.body, indent + 2);
                    emit_context_ = saved;
                }
                // A case that does not leave the switch itself needs the break:
                // the structurizer routes each arm to the switch's join block.
                if (!c.body.empty() && !stmt_terminates(*c.body.back()))
                    line("break;", indent + 2);
            }
            line("}", indent);
            break;
        }
        case Stmt::Kind::Seq: emit_body(s.body, indent); break;
    }
}

void CGen::emit_body(const std::vector<StmtPtr>& body, int indent) {
    for (const auto& s : body) {
        if (s) emit_stmt(*s, indent);
    }
}

std::string CGen::signature_string() const {
    std::string name = opt_.function_name.empty() ? fn_.name : opt_.function_name;
    // `main` has a signature the C runtime dictates. Emitting the recovered one
    // (`uint32_t main(uint64_t, uint64_t)`) makes the whole file fail to compile,
    // so the body is renamed and a conforming entry point is generated instead.
    if (name == "main") name = "binoryx_main";
    std::string s = (opt_.emit_static ? "static " : "");
    // The producer's return type, when debug information supplied one that
    // type recovery adopted; otherwise the recovered width/signedness.
    s += fn_.ret_ctype.empty() ? ctype_of(fn_.ret_width, fn_.ret_signed)
                               : fn_.ret_ctype;
    s += " " + name + "(";
    if (fn_.params.empty()) {
        s += "void";
    } else {
        for (size_t i = 0; i < fn_.params.size(); ++i) {
            const Var& v = fn_.vars[fn_.params[i]];
            if (i) s += ", ";
            s += v.ctype + " " + v.name;
        }
    }
    s += ")";
    return s;
}

// Initialise pointer slots inside recovered data objects from the
// relocation evidence (see naming.hpp). A vtable / string table / ragged
// row table is emitted as a byte array whose pointer slots hold zeroes;
// without this unit, dereferencing one crashes. The unit is a single
// deterministic text block (identical from every function, so the
// assembler's set of globals keeps exactly one copy) containing:
//   * byte objects for data targets nothing else recovered,
//   * asm-label declarations for function/external targets (the patch runs
//     before the function forward declarations, and an asm label names the
//     symbol without a conflicting prototype),
//   * a constructor that stores each target address into its slot.
// Slots that cannot be resolved honestly are counted in the header comment
// by reason and left as they are, never guessed.
std::string CGen::reloc_patch_unit() {
    if (!opt_.recovered || opt_.recovered->empty()) return {};
    // The unit depends only on the recovered map, the local function names
    // and the relocation evidence, all identical for every function in a
    // pass. Cache the last unit (keyed by a hash of those inputs) instead
    // of rebuilding it per function; the mutex also makes -j workers share
    // one computation.
    const auto evidence = relocation_evidence();
    if (!evidence || evidence->empty()) return {};
    uint64_t hash = 1469598103934665603ull;
    auto mix = [&](uint64_t v) {
        hash ^= v;
        hash *= 1099511628211ull;
    };
    auto mix_str = [&](const std::string& s) {
        for (char c : s) mix(uint64_t(uint8_t(c)));
        mix(0xff);
    };
    mix(uint64_t(reinterpret_cast<uintptr_t>(evidence.get())));
    mix(evidence->size());
    for (const auto& [addr, rs] : *opt_.recovered) {
        mix(addr);
        mix(uint64_t(rs.len));
        mix(rs.writable ? 1 : 0);
        mix(rs.is_string ? 1 : 0);
        mix_str(rs.name);
    }
    for (const auto& n : opt_.local_names) mix_str(n);
    static std::mutex cache_mu;
    static uint64_t cache_key = 0;
    static std::string cache_unit;
    std::lock_guard<std::mutex> lock(cache_mu);
    if (cache_key == hash) return cache_unit;
    cache_unit = reloc_patch_unit_uncached();
    cache_key = hash;
    return cache_unit;
}

std::string CGen::reloc_patch_unit_uncached() {
    if (!opt_.recovered || opt_.recovered->empty()) return {};
    const auto evidence = relocation_evidence();
    if (!evidence || evidence->empty()) return {};

    struct Container {
        uint64_t base = 0;
        uint64_t len = 0;
        std::string name;
        bool writable = false;
        bool emitted = false;  // defined by this unit, so constness is ours
    };
    struct EmittedObject {
        uint64_t base = 0;
        std::vector<uint8_t> bytes;
        bool writable = false;
        std::string name;
    };
    std::vector<Container> recovered_containers;
    std::set<std::string> taken_names = opt_.local_names;
    for (const auto& [addr, rs] : *opt_.recovered) {
        taken_names.insert(rs.name);
        if (!rs.is_string && rs.len > 0)
            recovered_containers.push_back(
                {addr, uint64_t(rs.len), rs.name, rs.writable, false});
    }
    auto unique_name = [&](std::string want) {
        std::string name = want;
        while (taken_names.count(name)) name += "_bx";
        taken_names.insert(name);
        return name;
    };
    auto sanitise = [](const std::string& s) {
        std::string out;
        for (char c : s) {
            const bool ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
                            (c >= '0' && c <= '9') || c == '_';
            out.push_back(ok ? c : '_');
        }
        if (!out.empty() && out[0] >= '0' && out[0] <= '9') out = "_" + out;
        return out;
    };
    auto hex = [](uint64_t v) {
        char buf[24];
        snprintf(buf, sizeof(buf), "%llx", (unsigned long long)v);
        return std::string(buf);
    };

    std::map<uint64_t, EmittedObject> emitted;          // base -> object
    std::map<uint64_t, std::string> assignments;        // slot -> statement
    std::map<std::string, std::pair<std::string, bool>> externs;  // alias -> (symbol, weak)
    std::set<uint64_t> done_slots;
    bool need_stub = false;
    const std::string stub_name = unique_name("binoryx_missing_fn");
    const std::string ctor_name = unique_name("binoryx_apply_relocations");
    int stubbed = 0, skipped_const = 0;
    constexpr size_t kMaxAssignments = 20000;

    auto find_container = [&](uint64_t slot, uint8_t width) -> const Container* {
        // Emitted objects first: they are defined by this unit and are
        // always patchable. Recovered containers are few and sorted by the
        // map they came from; a linear scan is bounded by their count.
        for (const auto& [base, obj] : emitted) {
            if (slot >= base && slot + width <= base + obj.bytes.size()) {
                static thread_local Container c;
                c = {base, uint64_t(obj.bytes.size()), obj.name, true, true};
                return &c;
            }
        }
        // Recovered containers are in address order and disjoint; the
        // candidate is the last one starting at or before the slot.
        const auto it = std::upper_bound(
            recovered_containers.begin(), recovered_containers.end(), slot,
            [](uint64_t value, const Container& c) { return value < c.base; });
        if (it == recovered_containers.begin()) return nullptr;
        const Container& c = *(it - 1);
        if (slot + width <= c.base + c.len) return &c;
        return nullptr;
    };
    auto recovered_target = [&](uint64_t target, std::string& rhs) {
        auto it = opt_.recovered->upper_bound(target);
        if (it == opt_.recovered->begin()) return false;
        --it;
        const uint64_t delta = target - it->first;
        if (delta > uint64_t(it->second.len)) return false;
        rhs = it->second.name;
        if (delta) rhs += " + " + std::to_string(delta);
        return true;
    };

    // Fixpoint: patching a slot can create a data object that itself
    // contains pointer slots (a table of tables), whose targets may create
    // further objects. Each round either assigns a slot or creates an
    // object, so this terminates; the round cap is a belt-and-braces bound.
    for (int round = 0; round < 16; ++round) {
        bool changed = false;
        for (const auto& ev : *evidence) {
            if (done_slots.count(ev.slot)) continue;
            if (assignments.size() >= kMaxAssignments) break;
            const Container* cont = find_container(ev.slot, ev.width);
            if (!cont) continue;  // may become an emitted object later
            const Container container = *cont;
            if (!container.writable && !container.emitted) {
                // The recovered object is emitted const; writing through it
                // would be undefined behaviour. Leave the slot and say so.
                done_slots.insert(ev.slot);
                ++skipped_const;
                changed = true;
                continue;
            }
            if (ev.ambiguous) continue;  // counted as unresolved at the end
            std::string rhs;
            bool stub = false;
            // 1. A function we emitted, named by an asm label.
            for (const auto& fname : ev.target_function_names) {
                const std::string emitted_name = sanitise(fname);
                if (!opt_.local_names.count(emitted_name)) continue;
                std::string alias;
                for (const auto& [a, sym] : externs)
                    if (sym.first == emitted_name && !sym.second) alias = a;
                if (alias.empty()) {
                    alias = unique_name("binoryx_fn_" + emitted_name);
                    externs[alias] = {emitted_name, false};
                }
                rhs = alias;
                break;
            }
            if (rhs.empty() && !ev.target_function_names.empty()) {
                // The target function was not reconstructed: point the slot
                // at a stub returning zero rather than at address zero.
                rhs = stub_name;
                stub = true;
            }
            // 2. Inside a recovered object (a string in .rodata, a row
            //    array inside a recovered table, an ops struct).
            if (rhs.empty() && ev.symbol_defined && recovered_target(ev.target, rhs)) {
                // rhs already formed
            } else if (rhs.empty() && !ev.symbol_defined && !ev.symbol.empty() &&
                       ev.symbol.find('@') == std::string::npos) {
                // 3. An external symbol: the slot holds its address.
                std::string alias;
                for (const auto& [a, sym] : externs)
                    if (sym.first == ev.symbol && sym.second) alias = a;
                if (alias.empty()) {
                    alias = unique_name("binoryx_ext_" + sanitise(ev.symbol));
                    externs[alias] = {ev.symbol, true};
                }
                rhs = alias;
            } else if (rhs.empty() && ev.symbol_defined && !ev.target_executable &&
                       ev.target_extent > 0 &&
                       ev.target_bytes.size() == ev.target_extent) {
                // 4. A data object nothing else recovered: emit its bytes.
                bool inside_emitted = false;
                for (const auto& [base, obj] : emitted) {
                    if (ev.target >= base &&
                        ev.target <= base + obj.bytes.size()) {
                        rhs = obj.name;
                        if (ev.target > base)
                            rhs += " + " + std::to_string(ev.target - base);
                        inside_emitted = true;
                        break;
                    }
                }
                if (!inside_emitted) {
                    EmittedObject obj;
                    obj.base = ev.target;
                    obj.writable = ev.target_writable;
                    obj.name = unique_name("binoryx_obj_" + hex(ev.target));
                    uint64_t extent = ev.target_extent;
                    // Do not swallow a recovered object that starts inside
                    // this extent: two copies of one object would diverge
                    // under writes.
                    auto nit = opt_.recovered->upper_bound(ev.target);
                    if (nit != opt_.recovered->end() && nit->first < ev.target + extent)
                        extent = nit->first - ev.target;
                    obj.bytes.assign(ev.target_bytes.begin(),
                                     ev.target_bytes.begin() + size_t(extent));
                    rhs = obj.name;
                    emitted[obj.base] = std::move(obj);
                    changed = true;
                }
            }
            if (rhs.empty()) continue;  // unresolved; may resolve next round
            const std::string type = ev.width == 4 ? "uint32_t" : "uint64_t";
            std::string lhs = container.name;
            if (ev.slot > container.base)
                lhs += " + " + std::to_string(ev.slot - container.base);
            assignments[ev.slot] = "    *(" + type + " *)(" + lhs + ") = (" + type +
                                   ")(uintptr_t)(" + rhs + ");";
            done_slots.insert(ev.slot);
            if (stub) {
                need_stub = true;
                ++stubbed;
            }
            changed = true;
        }
        if (!changed) break;
    }

    // Slots inside a container that never resolved, by name: ambiguous
    // symbol, a label inside a function (jump-table entries), or a target
    // with no recovered/emittable object.
    int skipped_unresolved = 0;
    for (const auto& ev : *evidence) {
        if (done_slots.count(ev.slot)) continue;
        if (find_container(ev.slot, ev.width)) ++skipped_unresolved;
    }
    if (assignments.empty() && skipped_const == 0 && skipped_unresolved == 0)
        return {};

    std::ostringstream out;
    out << "/* Pointer-slot initialisation from relocation evidence: "
        << assignments.size() << " slot(s) patched";
    if (stubbed) out << ", " << stubbed << " to a stub (target not reconstructed)";
    if (skipped_const)
        out << ", " << skipped_const << " left in const recovered data";
    if (skipped_unresolved)
        out << ", " << skipped_unresolved << " unresolved (ambiguous symbol, "
               "intra-function label, or unrecovered target)";
    out << ". The table bytes in the image are zero; these stores give each "
           "slot the address of the reconstructed object or function it "
           "named. */\n";
    out << "#if defined(__GNUC__) || defined(__clang__)\n";
    if (need_stub)
        out << "static uint64_t " << stub_name << "(void) { return 0; }\n";
    for (const auto& [alias, sym] : externs) {
        // The asm label must precede attributes: `__attribute__((weak))
        // __asm__("x")` is a syntax error in both GCC and Clang, while
        // `__asm__("x") __attribute__((weak))` is accepted by both.
        out << "extern char " << alias << "[]";
        out << " __asm__(\"" << sym.first << "\")";
        if (sym.second) out << " __attribute__((weak))";
        out << ";\n";
    }
    for (const auto& [base, obj] : emitted) {
        // An object containing pointer slots must be writable for the
        // constructor to patch it, whatever section it came from.
        bool contains_slot = false;
        for (const auto& ev : *evidence)
            if (ev.slot >= base && ev.slot < base + obj.bytes.size()) {
                contains_slot = true;
                break;
            }
        out << "static " << (obj.writable || contains_slot ? "" : "const ")
            << "unsigned char " << obj.name << "[" << obj.bytes.size() << "] = {";
        for (size_t i = 0; i < obj.bytes.size(); ++i) {
            if (i) out << ",";
            if (i % 16 == 0) out << "\n    ";
            out << unsigned(obj.bytes[i]);
        }
        out << "\n};";
        if (opt_.annotate) out << "  /* data object at 0x" << hex(base) << " */";
        out << "\n";
    }
    if (!assignments.empty()) {
        out << "static void __attribute__((constructor)) " << ctor_name
            << "(void)\n{\n";
        for (const auto& [slot, stmt] : assignments) out << stmt << "\n";
        out << "}\n";
    }
    out << "#endif";
    return out.str();
}

// One C name per variable in the emitted function. Naming already assigns
// unique names, but variables also arrive from debug information, parameter
// snapshots and codegen itself, and a name can collide with a recovered
// data object or a called function — each of those is a redeclaration or a
// shadowed object in the output and the file does not compile (the corpus
// measured `uint32_t v;` declared twice). Claim names in a fixed order —
// recovered objects and local functions first (their names are referenced
// from other functions), then parameters, then the rest — sanitising
// anything that is not a C identifier and suffixing duplicates.
void CGen::uniquify_var_names() {
    static const std::set<std::string> kKeywords = {
        "auto", "break", "case", "char", "const", "continue", "default", "do",
        "double", "else", "enum", "extern", "float", "for", "goto", "if",
        "inline", "int", "long", "register", "restrict", "return", "short",
        "signed", "sizeof", "static", "struct", "switch", "typedef", "union",
        "unsigned", "void", "volatile", "while", "_Bool", "_Complex",
        "_Imaginary", "uint8_t", "uint16_t", "uint32_t", "uint64_t",
        "int8_t", "int16_t", "int32_t", "int64_t", "uintptr_t", "intptr_t",
        "size_t", "NULL", "true", "false"};
    std::set<std::string> used = kKeywords;
    if (opt_.recovered)
        for (const auto& [addr, rs] : *opt_.recovered) used.insert(rs.name);
    for (const auto& n : opt_.local_names) used.insert(n);
    if (!opt_.function_name.empty()) used.insert(opt_.function_name);
    used.insert(fn_.name);
    // A local variable named after a callee would shadow the function at
    // every call site in this body.
    for (const auto& v : fn_.values)
        if (v.op == Op::Call && !v.name.empty()) used.insert(v.name);

    auto sanitise = [](std::string s) {
        for (char& c : s) {
            const bool ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
                            (c >= '0' && c <= '9') || c == '_';
            if (!ok) c = '_';
        }
        if (!s.empty() && s[0] >= '0' && s[0] <= '9') s = "_" + s;
        return s;
    };
    auto claim = [&](Var& v) {
        std::string want = sanitise(v.name);
        if (want.empty()) want = "v" + std::to_string(v.id);
        if (used.insert(want).second) {
            v.name = want;
            return;
        }
        for (int n = 1;; ++n) {
            const std::string cand = want + "_" + std::to_string(n);
            if (used.insert(cand).second) {
                v.name = cand;
                return;
            }
        }
    };
    std::set<uint32_t> claimed_ids;
    for (uint32_t id : fn_.params)
        if (id < fn_.vars.size() && claimed_ids.insert(id).second) claim(fn_.vars[id]);
    // Debug names next: a DWARF global must keep its producer name in
    // every function that references it, or the assembler's declaration
    // set holds two objects for one address. A colliding local is the
    // one that takes the suffix.
    for (auto& v : fn_.vars)
        if (v.name_from_debug && claimed_ids.insert(v.id).second) claim(v);
    for (auto& v : fn_.vars)
        if (!v.is_param && claimed_ids.insert(v.id).second) claim(v);
}

FunctionText CGen::run() {
    uniquify_var_names();
    analyse_uses();
    count_uses();
    decide_materialisation();
    // Materialising a value stops its operands from being repeated, so the two
    // decisions feed each other: settle them together.
    for (int round = 0; round < 512; ++round) {
        number_positions();
        if (!materialise_stale_reads()) break;
        decide_materialisation();
    }
    identical_mat_.clear();
    for (ValueId id : materialised_) {
        const Value& v = fn_.values[id];
        if (v.op == Op::Phi || v.op == Op::Var || v.op == Op::Reg ||
            v.op == Op::Const || v.op == Op::AddrOf || v.op == Op::Load ||
            v.op == Op::Call || v.op == Op::Intrinsic || v.args.empty() ||
            v.args.size() > 3 || contains_side_effect(id))
            continue;
        std::vector<uint64_t> key{uint64_t(v.op), v.width,
                                  v.is_signed ? 1ull : 0ull, v.extra};
        for (ValueId a : v.args) key.push_back(uint64_t(a));
        identical_mat_.emplace(std::move(key), id);
    }

    build_temp_redirects();
    build_inline_temps();
    compute_dead_defs();

    FunctionText ft;
    ft.signature = signature_string();

    // Body first: emitting collects the variables that need declarations.
    // Dead-assignment elimination: the first pass records which temp/fresh
    // owners were written and which variables each definition read; a
    // liveness closure from the sink reads (stores, returns, conditions,
    // side-effecting definitions, non-temp cells) marks every owner that
    // is actually needed, and the rest are suppressed on a second pass.
    // Removing a dead copy therefore also kills the copy it read, in one
    // closure instead of iterated re-emission. A function with nothing
    // dead emits exactly once.
    std::string body_text;
    for (int pass = 0; pass < 2; ++pass) {
        out_.str("");
        out_.clear();
        declared_.clear();
        read_vars_.clear();
        sink_reads_.clear();
        owner_reads_.clear();
        read_attrib_.clear();
        written_owners_.clear();
        emitted_side_effects_.clear();
        emitted_var_values_.clear();
        owner_written_.clear();
        emit_context_.clear();
        emit_context_counter_ = 0;
        cond_subst_.clear();
        externals_.clear();
        needs_indirect_call_ = false;
        last_assign_valid_ = false;
        emit_body(sf_.body, 1);
        body_text = out_.str();
        if (pass == 1) break;
        std::set<uint32_t> live = sink_reads_;
        std::vector<uint32_t> work(live.begin(), live.end());
        for (const auto& [owner, info] : written_owners_) {
            const bool temp_owner =
                owner < fn_.vars.size() &&
                (fn_.vars[owner].storage == Var::Storage::Temp ||
                 fresh_vars_.count(owner));
            if ((info.side_effecting || !temp_owner) &&
                live.insert(owner).second)
                work.push_back(owner);
        }
        while (!work.empty()) {
            const uint32_t cur = work.back();
            work.pop_back();
            auto it = owner_reads_.find(cur);
            if (it == owner_reads_.end()) continue;
            for (uint32_t r : it->second)
                if (live.insert(r).second) work.push_back(r);
        }
        for (const auto& [owner, info] : written_owners_) {
            if (info.side_effecting || live.count(owner)) continue;
            if (owner >= fn_.vars.size()) continue;
            const Var& v = fn_.vars[owner];
            if (v.is_param || v.extent > 0) continue;
            if (v.storage != Var::Storage::Temp &&
                !fresh_vars_.count(owner))
                continue;
            dead_owners_.insert(owner);
        }
        if (dead_owners_.empty()) break;
    }
    // Ensure every assigned variable is declared.
    std::set<uint32_t> declared_final = declared_;
    std::ostringstream head;
    if (!sf_.complete) {
        head << "/* Reconstruction incomplete: " << sf_.note << " */\n";
    } else if (!sf_.note.empty()) {
        head << "/* Note: " << sf_.note << " */\n";
    }
    head << ft.signature << "\n{\n";
    std::vector<std::string> decls;
    const std::set<uint32_t> param_ids(fn_.params.begin(), fn_.params.end());
    std::set<std::string> decl_names;
    // Scalar declarations are grouped by type (`uint64_t a, b, c;`): a
    // recovered function can carry hundreds of snapshot temps, and one
    // declaration line each buries the body. Frame objects and annotated
    // register declarations keep their own line.
    std::vector<std::string> group_order;
    std::map<std::string, std::vector<std::string>> groups;
    for (uint32_t id : declared_final) {
        if (id >= fn_.vars.size()) continue;
        const Var& v = fn_.vars[id];
        if (v.is_param || param_ids.count(id)) continue;
        // Last line of defence against a redeclaration: one declaration per
        // name, whatever path produced the variables.
        if (!decl_names.insert(v.name).second) continue;
        if (v.storage == Var::Storage::Global) continue;
        // The frame object keeps its recovered extent and alignment: every
        // escaped local lives inside it at its original frame offset.
        if (v.extent > 0) {
            decls.push_back("    __attribute__((aligned(16))) uint8_t " +
                            v.name + "[" + std::to_string(v.extent) + "];");
        } else if ((opt_.annotate && v.storage == Var::Storage::Register) ||
                   v.ctype.find_first_of("*[") != std::string::npos) {
            decls.push_back("    " + v.ctype + " " + v.name + ";" +
                            ((opt_.annotate &&
                              v.storage == Var::Storage::Register)
                                 ? "  /* register, not provably initialised */"
                                 : ""));
        } else {
            if (!groups.count(v.ctype)) group_order.push_back(v.ctype);
            groups[v.ctype].push_back(v.name);
        }
    }
    for (const std::string& ctype : group_order) {
        std::string line = "    " + ctype + " ";
        bool first = true;
        for (const std::string& name : groups[ctype]) {
            if (!first && line.size() + name.size() + 2 > 100) {
                decls.push_back(line + ";");
                line = "    " + ctype + " ";
                first = true;
            }
            if (!first) line += ", ";
            line += name;
            first = false;
        }
        decls.push_back(line + ";");
    }
    for (const auto& d : decls) head << d << "\n";
    if (!decls.empty()) head << "\n";
    head << body_text;
    head << "}\n";
    ft.body = head.str();

    for (const auto& v : fn_.vars) {
        if (v.storage != Var::Storage::Global) continue;
        if (emitted_globals_.count(v.global_addr)) continue;
        emitted_globals_.insert(v.global_addr);
        if (v.has_recovered_data && v.recovered_len >= 8) {
            // Recovered string. When it was XOR-encrypted the key and the
            // ciphertext length are stated, so the recovery can be checked.
            std::string esc;
            for (char c : v.recovered_text) {
                if (c == '"' || c == '\\') { esc.push_back('\\'); esc.push_back(c); }
                else if (c == '\n') esc += "\\n";
                else if (c == '\t') esc += "\\t";
                else esc.push_back(c);
            }
            std::string head;
            if (v.is_encrypted) {
                char k[48];
                snprintf(k, sizeof(k), "/* XOR key 0x%02x, %d bytes */\n",
                         unsigned(v.xor_key), v.recovered_len);
                head += k;
            } else if (opt_.annotate) {
                head += "/* string literal */\n";
            }
            head += "static const char " + v.name + "[] = \"" + esc + "\";";
            globals_.push_back(head);
            continue;
        }
        if (v.width <= 8 && v.ctype.find_first_of("*[") == std::string::npos) {
            // One canonical definition per global name, whatever width
            // this function accessed it at.  The same address is routinely
            // read as uint8/16/32/64 by different functions (bash: g_0
            // defined four times with conflicting types, breaking gcc -c);
            // each function only sees its own view, so the declaration
            // must not depend on that view.  The widest scalar type holds
            // every view, reads and writes already cast to the access
            // width, and the assembler's set of declaration strings then
            // keeps exactly one copy.  The initial value cannot ride on
            // the declaration (a narrower view's truncation would make
            // the strings differ again), so each view contributes a
            // constructor that ORs its truncation in: the OR of the
            // truncations of one value is the widest view's value.
            globals_.push_back("static uint64_t " + v.name + ";");
            if (v.has_initial && v.initial != 0) {
                char buf[64];
                snprintf(buf, sizeof(buf), "0x%llxull",
                         (unsigned long long)v.initial);
                // The assembler's declaration set sorts these strings,
                // so a constructor block ("#if...") lands before the
                // plain declaration ("static...") and would use the
                // global before it is declared. Each constructor block
                // therefore carries its own tentative declaration first;
                // repeated tentative definitions of one name are legal
                // C and merge into the single canonical object.
                globals_.push_back(
                    "static uint64_t " + v.name + ";\n"
                    "#if defined(__GNUC__) || defined(__clang__)\n"
                    "static void __attribute__((constructor)) binoryx_ginit_" +
                    v.name + "_" + std::to_string(unsigned(v.width)) +
                    "(void) { " + v.name + " |= " + buf + "; }\n#endif");
            }
            continue;
        }
        std::string decl = "static " + v.ctype + " " + v.name;
        if (v.has_initial) {
            char buf[48];
            snprintf(buf, sizeof(buf), "0x%llx", (unsigned long long)v.initial);
            decl += " = " + std::string(buf);
        }
        decl += ";";
        globals_.push_back(decl);
    }
    // Called but not recovered: a sub_<addr> callee (or a `main` the entry
    // reconstruction renamed) has only the assembler's extern prototype,
    // so the output cannot link.  Emit a weak stub definition through the
    // globals channel -- identical from every caller, so the assembler's
    // declaration set keeps one copy -- and the reconstruction links
    // further; a real definition, when supplied, overrides the weak stub.
    // Real external symbols (libc and friends) are never stubbed: they
    // resolve at link time as themselves.
    for (const auto& [name, argc] : externals_) {
        (void)argc;
        bool stub = name == "main";
        if (!stub && name.rfind("sub_", 0) == 0 && name.size() > 4) {
            stub = true;
            for (size_t i = 4; i < name.size() && stub; ++i) {
                const char c = name[i];
                stub = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');
            }
        }
        if (!stub) continue;
        globals_.push_back(
            "/* " + name +
            ": called but not recovered; weak stub so the reconstruction "
            "links. Replace with the real function. */\n"
            "#if defined(__GNUC__) || defined(__clang__)\n"
            "__attribute__((weak)) uintptr_t " +
            name +
            "(uintptr_t binoryx_arg, ...) { (void)binoryx_arg; return 0; }\n"
            "#else\n"
            "uintptr_t " +
            name +
            "(uintptr_t binoryx_arg, ...) { (void)binoryx_arg; return 0; }\n"
            "#endif");
    }
    // Pointer tables recovered as byte arrays need their slots initialised
    // (see reloc_patch_unit). The unit is identical from every function, so
    // the assembler's global set keeps one copy.
    if (std::string patch = reloc_patch_unit(); !patch.empty())
        globals_.push_back(std::move(patch));
    // Recovered type definitions (struct layouts, vtable shapes,
    // function-pointer typedefs). Each string is a pure function of the
    // recovered layout/arity, so the assembler's declaration set keeps
    // exactly one copy however many functions recovered the same type.
    for (const std::string& def : used_type_defs_) globals_.push_back(def);
    ft.globals = globals_;
    ft.externals = externals_;
    return ft;
}

}  // namespace

std::string function_signature(const SsaFunction& fn, const CodegenOptions& opt) {
    std::string name = opt.function_name.empty() ? fn.name : opt.function_name;
    std::string s = fn.ret_ctype.empty()
                        ? ArchInfo::ctype(fn.ret_width, fn.ret_signed)
                        : fn.ret_ctype;
    s += " " + name + "(";
    if (fn.params.empty()) {
        s += "void";
    } else {
        for (size_t i = 0; i < fn.params.size(); ++i) {
            const Var& v = fn.vars[fn.params[i]];
            if (i) s += ", ";
            s += v.ctype + " " + v.name;
        }
    }
    return s + ")";
}

// ---------------------------------------------------------------------------
// HL-AST body emission (0.7.0): the AST is the actual code-generation
// representation for function bodies.
//
// Pipeline: structure() -> ast::lower_function() -> repair/materialise
// (below) -> ast::default_passes() -> ast::print_block(). The signature,
// local declarations, globals, recovered-data objects and external
// prototypes still come from the existing codegen run (generate_c runs it
// first), so declaration/global/external emission is unchanged; only the
// statement body is produced from the typed AST.
//
// The bridge lowers the SSA DAG faithfully but plainly: shared
// subexpressions are expanded per use, constants are bare numbers, call
// arity is unadjusted, and operand widths are not cast. The repair walk
// below is the codegen policy expressed as AST rewrites (the
// materialisation pass of the AST report, section 6.3, in codegen-local
// form):
//   * a subexpression whose SSA value has a structured Def site is
//     replaced by that Def's variable -- the Def assignment in the tree
//     is the materialisation point, so a call/load is evaluated once at
//     its Def and pure expressions are not re-expanded against variables
//     that may have been reassigned since (stale reads);
//   * pointer-context constants naming a recovered object / global are
//     rewritten to that object's name (string literal where the object
//     proves one), exactly the contexts the old emitter used;
//   * AddrOf is resolved through the stack-offset variable map;
//   * call arity is trimmed/padded to the recovered callee arity,
//     unknown-arity local and indirect callees are called through a
//     variadic function-pointer cast, external callees are recorded;
//   * binary/unary operands get the width/signedness casts the old
//     emitter inserted, sign-extending casts get their inner cast, and
//     loads are unsigned at the access width.
//
// A function falls back to the old body only when the AST form cannot be
// proven equivalent by construction: bridge truncation (expansion
// bound), a validate() failure, an unresolvable AddrOf/callee, a
// side-effecting SSA value still expanded more than once after
// materialisation, or a printed body far larger than the old one
// (expansion bloat). The reason is recorded in FunctionText::notes.
namespace {

struct AstBodyResult {
    bool ok = false;
    std::string body;
    std::string reason;
    std::map<std::string, int> externals;
};

struct AstRepair {
    SsaFunction& fn;
    const StructuredFunction& sf_ref;
    const CodegenOptions& opt;
    std::map<uint32_t, int> var_def_counts;
    std::map<ValueId, uint32_t> def_var;       // value -> first Def var
    std::map<int64_t, uint32_t> stack_var;     // stack offset -> var
    std::map<uint64_t, uint32_t> global_var;   // global addr -> var
    std::map<std::string, int> externals;
    std::string fail;
    bool materialise = true;
    std::set<uint64_t> proven_address_consts;
    mutable uint64_t recovered_max_len_ = 0;
    mutable bool recovered_max_len_done_ = false;
    // Snapshot variables for materialised values whose Def cell is not
    // safe to read at the use site (register/stack cell reassigned
    // between Def and use): value -> (fake var id, name, ctype). The
    // snapshot assignment is inserted right after the Def statement.
    std::map<ValueId, std::tuple<uint32_t, std::string, std::string>> snapshots;
    std::set<ValueId> direct_ok;
    uint32_t next_fake_id = 0;

    enum class Ctx : uint8_t { Value, Pointer, Address };

    AstRepair(SsaFunction& f, const StructuredFunction& sf, const CodegenOptions& o)
        : fn(f), sf_ref(sf), opt(o) {
        var_def_counts = def_sites_per_var(sf);
        for (const auto& v : fn.vars) {
            if (v.storage == Var::Storage::Stack) stack_var[v.stack_off] = v.id;
            if (v.storage == Var::Storage::Global) global_var[v.global_addr] = v.id;
        }
        std::function<void(const std::vector<StmtPtr>&)> walk =
            [&](const std::vector<StmtPtr>& body) {
                for (const auto& s : body) {
                    if (!s) continue;
                    if (s->kind == Stmt::Kind::Def)
                        def_var.emplace(s->value, s->var);
                    walk(s->body); walk(s->for_init); walk(s->for_step);
                    walk(s->else_body);
                    for (const auto& c : s->cases) walk(c.body);
                }
            };
        walk(sf.body);
        next_fake_id = uint32_t(fn.vars.size());
        // Constants proven to be addresses: they appear in the address
        // tree of a load or store somewhere in the function. At a
        // pointer sink such a constant names its recovered object
        // even when the object is not a string (jump-table base
        // assigned to a temp, then dereferenced through it).
        std::function<void(ValueId)> collect_addr_consts =
            [&](ValueId id) {
                if (id == kNoValue || id >= fn.values.size()) return;
                const Value& v = fn.values[id];
                if (v.op == Op::Const) {
                    proven_address_consts.insert(v.imm);
                    return;
                }
                if (v.op == Op::Copy || v.op == Op::Cast) {
                    if (!v.args.empty()) collect_addr_consts(v.args[0]);
                    return;
                }
                if ((v.op == Op::Add || v.op == Op::Sub) &&
                    v.args.size() == 2) {
                    for (int side = 0; side < 2; ++side) {
                        const ValueId a = v.args[size_t(side)];
                        const ValueId other = v.args[size_t(1 - side)];
                        if (a >= fn.values.size() ||
                            other >= fn.values.size())
                            continue;
                        if (fn.values[a].op == Op::Const) {
                            // `proven_pointer + 0x400`: the constant is
                            // an offset, not a base. A scaled/masked
                            // index on the other side makes the
                            // constant the table base instead.
                            const Op oo = fn.values[other].op;
                            if (oo != Op::Var && oo != Op::Phi &&
                                oo != Op::Reg && oo != Op::Load &&
                                oo != Op::Call && oo != Op::AddrOf)
                                proven_address_consts.insert(
                                    fn.values[a].imm);
                        } else {
                            collect_addr_consts(a);
                        }
                    }
                }
            };
        for (const auto& v : fn.values)
            if (v.op == Op::Load && !v.args.empty())
                collect_addr_consts(v.args[0]);
        for (const auto& b : fn.blocks)
            for (const auto& st : b.stmts)
                if (st.kind == SsaStmt::Kind::Store)
                    collect_addr_consts(st.addr);
    }

    // Count Def sites per variable (structured tree).
    std::map<uint32_t, int> def_sites_per_var(const StructuredFunction& sf) {
        std::map<uint32_t, int> counts;
        std::function<void(const std::vector<StmtPtr>&)> walk =
            [&](const std::vector<StmtPtr>& body) {
                for (const auto& st : body) {
                    if (!st) continue;
                    if (st->kind == Stmt::Kind::Def) ++counts[st->var];
                    walk(st->body);
                    walk(st->else_body);
                    walk(st->for_init);
                    walk(st->for_step);
                    for (const auto& c : st->cases) walk(c.body);
                }
            };
        walk(sf.body);
        return counts;
    }

    const Value* ssa(const ast::Expr& e) const {
        if (!e.ssa_value || *e.ssa_value >= fn.values.size()) return nullptr;
        return &fn.values[*e.ssa_value];
    }

    const RecoveredString* recovered_object(uint64_t x, uint64_t& delta) const {
        delta = 0;
        if (!opt.recovered) return nullptr;
        auto it = opt.recovered->find(x);
        if (it != opt.recovered->end()) return &it->second;
        if (!recovered_max_len_done_) {
            recovered_max_len_done_ = true;
            for (const auto& [base, rs] : *opt.recovered)
                if (rs.len > 0)
                    recovered_max_len_ =
                        std::max(recovered_max_len_, uint64_t(rs.len));
        }
        const uint64_t max_len = recovered_max_len_;
        auto jt = opt.recovered->upper_bound(x);
        while (jt != opt.recovered->begin()) {
            --jt;
            if (x - jt->first >= max_len) break;
            if (jt->second.len > 0 && x < jt->first + uint64_t(jt->second.len)) {
                delta = x - jt->first;
                return &jt->second;
            }
        }
        return nullptr;
    }

    ast::ExprPtr cast_to(ast::ExprPtr e, uint8_t width, bool sgn) {
        auto c = ast::CastExpr::make(ast::TypeRef::integer(width, sgn), std::move(e));
        return c;
    }

    // Pointer/Address-context constant -> recovered object / global name.
    bool rewrite_const(ast::ExprPtr& e, Ctx ctx) {
        const Value* v = ssa(*e);
        ValueId const_id = e->ssa_value ? *e->ssa_value : kNoValue;
        while (v && v->op == Op::Copy && !v->args.empty() &&
               v->args[0] < fn.values.size()) {
            const_id = v->args[0];
            v = &fn.values[v->args[0]];
        }
        if (!v || v->op != Op::Const || ctx == Ctx::Value) return false;
        const uint64_t m = v->width >= 8 ? ~0ull : ((1ull << (v->width * 8)) - 1ull);
        const uint64_t x = v->imm & m;
        (void)const_id;
        uint64_t delta = 0;
        const RecoveredString* rs = recovered_object(x, delta);
        std::string name;
        if (rs) {
            name = rs->name;
            if (ctx == Ctx::Pointer && v->width >= 8) {
                std::string text;
                if (literal_text_of(*rs, delta, text)) {
                    auto lit = std::make_unique<ast::StringLiteral>();
                    lit->text = text;
                    e = cast_to(std::move(lit), 8, false);
                    return true;
                }
                // At a pointer sink a non-string recovered object
                // proves nothing (a plain integer constant creates
                // the same dump); only a recovered string, or a
                // dereferenced address, is rewritten. This mirrors
                // the legacy emitter's rule.
                if (!rs->is_string && delta == 0 &&
                    !proven_address_consts.count(x))
                    return false;
            }
        } else {
            auto git = global_var.find(x);
            if (git == global_var.end() || git->second >= fn.vars.size()) return false;
            name = fn.vars[git->second].name;
        }
        if (name.empty()) return false;
        ast::ExprPtr ref = ast::VarExpr::make(name, ast::TypeRef::pointer_to(
                                                         ast::TypeRef::integer(1, false)));
        if (ctx == Ctx::Pointer) ref = cast_to(std::move(ref), 8, false);
        if (delta) {
            ref = ast::BinaryExpr::make(
                ast::BinaryOp::Add, std::move(ref),
                ast::IntLiteral::make(delta, ast::TypeRef::integer(8, false)),
                ast::TypeRef::integer(8, false));
        }
        e = std::move(ref);
        return true;
    }

    void expr(ast::ExprPtr& e, Ctx ctx, bool def_rhs_root = false) {
        if (!e || !fail.empty()) return;
        const Value* v = ssa(*e);
        // The bridge stamps a Copy value's id onto the node it lowered
        // from its operand, so resolve through Copy to the real op
        // (AddrOf/Const/Call identity lives on the operand value).
        while (v && v->op == Op::Copy && !v->args.empty() &&
               v->args[0] < fn.values.size())
            v = &fn.values[v->args[0]];
        // Materialisation: a value with a Def site is that variable.
        // The bridge negates a condition by flipping the comparison
        // operator in place while keeping the original ssa_value;
        // substituting the Def variable there would lose the negation.
        bool flipped_compare = false;
        if (v && e->kind == ast::Expr::Kind::Binary) {
            const auto& b = static_cast<const ast::BinaryExpr&>(*e);
            auto mapped = [](Op op) -> std::optional<ast::BinaryOp> {
                switch (op) {
                    case Op::Eq: return ast::BinaryOp::Eq;
                    case Op::Ne: return ast::BinaryOp::Ne;
                    case Op::Lt: case Op::ULt: return ast::BinaryOp::Lt;
                    case Op::Le: case Op::ULe: return ast::BinaryOp::Le;
                    case Op::Gt: case Op::UGt: return ast::BinaryOp::Gt;
                    case Op::Ge: case Op::UGe: return ast::BinaryOp::Ge;
                    default: return std::nullopt;
                }
            };
            if (auto m = mapped(v->op)) flipped_compare = (*m != b.op);
        }
        if (materialise && v && !def_rhs_root && !flipped_compare && e->ssa_value) {
            auto snap = snapshots.find(*e->ssa_value);
            if (snap != snapshots.end()) {
                e = ast::VarExpr::make(std::get<1>(snap->second),
                                       ast::parse_ctype(std::get<2>(snap->second)),
                                       std::get<0>(snap->second), e->origin);
                return;
            }
            auto it = def_var.find(*e->ssa_value);
            if (it != def_var.end() && it->second < fn.vars.size() &&
                direct_ok.count(*e->ssa_value) &&
                v->op != Op::Var && v->op != Op::Phi && v->op != Op::Reg &&
                v->op != Op::Temp && v->op != Op::Const && v->op != Op::AddrOf) {
                e = ast::VarExpr::make(fn.vars[it->second].name,
                                       ast::type_of_var(fn.vars[it->second]),
                                       it->second, e->origin);
                return;
            }
        }
        if (rewrite_const(e, ctx)) return;
        switch (e->kind) {
            case ast::Expr::Kind::Binary: {
                auto& b = static_cast<ast::BinaryExpr&>(*e);
                Ctx ca = Ctx::Value, cb = Ctx::Value;
                if (ctx != Ctx::Value &&
                    (b.op == ast::BinaryOp::Add || b.op == ast::BinaryOp::Sub)) {
                    ca = cb = ctx;
                    // `proven_pointer + 0x400`: the constant is an
                    // offset, not the recovered object at 0x400. Only
                    // when neither side is a proven address can a
                    // constant side be the object base.
                    auto address_like = [&](const ast::ExprPtr& side) {
                        if (!side) return false;
                        if (side->kind == ast::Expr::Kind::Var) {
                            const auto& ve =
                                static_cast<const ast::VarExpr&>(*side);
                            if (!ve.var_id || *ve.var_id >= fn.vars.size())
                                return false;
                            const Var& var = fn.vars[*ve.var_id];
                            return var.is_param || var.is_address ||
                                   var.extent > 0 ||
                                   var.ctype.find('*') != std::string::npos;
                        }
                        if (side->kind == ast::Expr::Kind::Call ||
                            side->kind == ast::Expr::Kind::Unary)
                            return true;
                        const Value* sv = ssa(*side);
                        while (sv && sv->op == Op::Copy && !sv->args.empty() &&
                               sv->args[0] < fn.values.size())
                            sv = &fn.values[sv->args[0]];
                        return sv && (sv->op == Op::Var || sv->op == Op::Phi ||
                                      sv->op == Op::Reg || sv->op == Op::Load ||
                                      sv->op == Op::Call ||
                                      sv->op == Op::AddrOf);
                    };
                    auto is_const = [&](const ast::ExprPtr& side) {
                        return side &&
                               side->kind == ast::Expr::Kind::IntLiteral;
                    };
                    auto proven_const = [&](const ast::ExprPtr& side) {
                        if (!is_const(side)) return false;
                        const auto& lit =
                            static_cast<const ast::IntLiteral&>(*side);
                        return proven_address_consts.count(lit.bits) > 0;
                    };
                    if (address_like(b.lhs) && is_const(b.rhs) &&
                        !proven_const(b.rhs))
                        cb = Ctx::Value;
                    else if (address_like(b.rhs) && is_const(b.lhs) &&
                             !proven_const(b.lhs))
                        ca = Ctx::Value;
                }
                expr(b.lhs, ca);
                expr(b.rhs, cb);
                if (v && v->args.size() == 2) {
                    const bool uns = is_unsigned_op(v->op);
                    const bool sgn = !uns && v->op != Op::Add && v->op != Op::Sub &&
                                     v->op != Op::Mul && v->op != Op::And &&
                                     v->op != Op::Or && v->op != Op::Xor &&
                                     v->is_signed;
                    auto fix = [&](ast::ExprPtr& side, ValueId arg) {
                        if (!side || arg >= fn.values.size()) return;
                        const Value& av = fn.values[arg];
                        if (av.op == Op::Const) return;
                        if (side->kind == ast::Expr::Kind::Cast) {
                            const auto& existing =
                                static_cast<const ast::CastExpr&>(*side);
                            if (existing.type.kind == ast::TypeRef::Kind::Int &&
                                existing.type.width_bytes == v->width &&
                                existing.type.is_signed == sgn)
                                return;
                        }
                        if (av.width != v->width || av.is_signed != sgn)
                            side = cast_to(std::move(side), v->width, sgn);
                    };
                    fix(b.lhs, v->args[0]);
                    fix(b.rhs, v->args[1]);
                }
                break;
            }
            case ast::Expr::Kind::Unary: {
                auto& u = static_cast<ast::UnaryExpr&>(*e);
                if (v && v->op == Op::AddrOf) { auto it = stack_var.find(int64_t(v->extra));
                    if (it == stack_var.end() || it->second >= fn.vars.size()) {
                        fail = "unresolved-addr-of";
                        return;
                    }
                    const Var& var = fn.vars[it->second]; if (var.param_snapshot != UINT32_MAX &&
                        var.param_snapshot < fn.vars.size()) {
                        e = ast::VarExpr::make(
                            fn.vars[var.param_snapshot].name,
                            ast::type_of_var(fn.vars[var.param_snapshot]),
                            var.param_snapshot, e->origin);
                        return;
                    }
                    auto inner = ast::VarExpr::make(var.name, ast::type_of_var(var),
                                                    it->second, e->origin);
                    u.operand = std::move(inner);
                    // Addresses travel as pointer-width integers.
                    e = cast_to(std::move(e), 8, false);
                    return;
                }
                expr(u.operand, u.op == ast::UnaryOp::Deref ? Ctx::Address : Ctx::Value);
                if (v && v->op == Op::Neg && !v->args.empty() && u.operand &&
                    u.operand->kind != ast::Expr::Kind::Cast) {
                    u.operand = cast_to(std::move(u.operand), v->width, false);
                }
                if (v && v->op == Op::Load && u.operand &&
                    u.operand->kind == ast::Expr::Kind::Cast) {
                    // Loads are unsigned at the access width; signedness is
                    // applied by the consuming operand cast.
                    auto& cast = static_cast<ast::CastExpr&>(*u.operand);
                    cast.type = ast::TypeRef::pointer_to(
                        ast::TypeRef::integer(v->width ? v->width : 8, false));
                }
                break;
            }
            case ast::Expr::Kind::Cast: {
                auto& c = static_cast<ast::CastExpr&>(*e);
                // Already-wrapped AddrOf (second repair): resolve the
                // inner variable without wrapping another cast.
                if (c.operand && c.operand->kind == ast::Expr::Kind::Unary &&
                    static_cast<ast::UnaryExpr&>(*c.operand).op ==
                        ast::UnaryOp::AddrOf &&
                    c.type.kind == ast::TypeRef::Kind::Int &&
                    c.type.width_bytes == 8 && !c.type.is_signed) {
                    auto& u = static_cast<ast::UnaryExpr&>(*c.operand);
                    const Value* av = ssa(*c.operand);
                    while (av && av->op == Op::Copy && !av->args.empty() &&
                           av->args[0] < fn.values.size())
                        av = &fn.values[av->args[0]];
                    if (av && av->op == Op::AddrOf) {
                        auto it = stack_var.find(int64_t(av->extra));
                        if (it != stack_var.end() && it->second < fn.vars.size() &&
                            fn.vars[it->second].param_snapshot == UINT32_MAX) {
                            u.operand = ast::VarExpr::make(
                                fn.vars[it->second].name,
                                ast::type_of_var(fn.vars[it->second]),
                                it->second, u.origin);
                            return;
                        }
                    }
                }
                Ctx inner = ctx;
                if (v && !v->args.empty() && v->args[0] < fn.values.size()) {
                    const uint8_t src_w = fn.values[v->args[0]].width;
                    if (v->width < 8 || src_w < 8) inner = Ctx::Value;
                    expr(c.operand, inner);
                    if (v->is_signed && src_w < v->width && c.operand) {
                        c.operand = cast_to(std::move(c.operand), src_w, true);
                    }
                } else {
                    expr(c.operand, inner);
                }
                break;
            }
            case ast::Expr::Kind::Call: {
                auto& call = static_cast<ast::CallExpr&>(*e);
                for (auto& a : call.args) expr(a, Ctx::Pointer);
                if (!v) break;
                if (v->op == Op::Intrinsic) {
                    call.args.clear();  // old emitter: name()
                    break;
                }
                if (v->target != kNoValue) {
                    const bool already_cast =
                        call.callee &&
                        call.callee->kind == ast::Expr::Kind::Cast &&
                        static_cast<ast::CastExpr&>(*call.callee).type.name ==
                            "uintptr_t (*)(uintptr_t, ...)";
                    expr(call.callee, Ctx::Address);
                    if (!already_cast) {
                        // Indirect: call through a variadic fn-pointer cast.
                        auto cast = ast::CastExpr::make(
                            ast::TypeRef::named("uintptr_t (*)(uintptr_t, ...)"),
                            std::move(call.callee));
                        call.callee = std::move(cast);
                    }
                    if (call.args.empty())
                        call.args.push_back(ast::IntLiteral::make(
                            0, ast::TypeRef::integer(8, false)));
                    break;
                }
                std::string callee = v->name.empty()
                                         ? ("sub_" + std::to_string(v->extra))
                                         : v->name;
                if (callee.empty() || callee == "unknown_callee" ||
                    callee == "sub_0") {
                    fail = "unknown-callee";
                    return;
                }
                call.callee = ast::VarExpr::make(
                    callee, ast::TypeRef::pointer_to(ast::TypeRef::void_type()));
                const bool local = opt.local_names.count(callee) > 0;
                auto ar = opt.callee_arity.find(callee);
                if (!local) {
                    int& seen = externals[callee];
                    seen = std::max(seen, int(call.args.size()));
                }
                if (ar != opt.callee_arity.end()) {
                    if (int(call.args.size()) > ar->second)
                        call.args.resize(size_t(std::max(ar->second, 0)));
                    while (int(call.args.size()) < ar->second)
                        call.args.push_back(ast::IntLiteral::make(
                            0, ast::TypeRef::integer(8, false)));
                } else if (local) {
                    auto cast = ast::CastExpr::make(
                        ast::TypeRef::named("uintptr_t (*)(uintptr_t, ...)"),
                        std::move(call.callee));
                    call.callee = std::move(cast);
                    if (call.args.empty())
                        call.args.push_back(ast::IntLiteral::make(
                            0, ast::TypeRef::integer(8, false)));
                } else if (call.args.empty()) {
                    call.args.push_back(ast::IntLiteral::make(
                        0, ast::TypeRef::integer(8, false)));
                }
                break;
            }
            case ast::Expr::Kind::Conditional: {
                auto& c = static_cast<ast::ConditionalExpr&>(*e);
                expr(c.cond, Ctx::Value);
                expr(c.then_expr, ctx);
                expr(c.else_expr, ctx);
                break;
            }
            case ast::Expr::Kind::Assignment: {
                auto& a = static_cast<ast::Assignment&>(*e);
                expr(a.target, Ctx::Address);
                bool self_def = def_rhs_root;
                if (!self_def && a.target &&
                    a.target->kind == ast::Expr::Kind::Var && a.value &&
                    a.value->ssa_value) {
                    auto it = def_var.find(*a.value->ssa_value);
                    const auto& tv = static_cast<ast::VarExpr&>(*a.target);
                    self_def = it != def_var.end() && tv.var_id &&
                               it->second == *tv.var_id;
                }
                expr(a.value, Ctx::Pointer, self_def);
                break;
            }
            case ast::Expr::Kind::ArrayAccess: {
                auto& a = static_cast<ast::ArrayAccess&>(*e);
                expr(a.base, Ctx::Address);
                expr(a.index, Ctx::Value);
                break;
            }
            case ast::Expr::Kind::MemberAccess: {
                auto& m = static_cast<ast::MemberAccess&>(*e);
                expr(m.base, Ctx::Address);
                if (!m.offset) {
                    fail = "member-no-offset";
                    return;
                }
                // No struct definition is emitted for recovered member
                // shapes on this path, so render the member as the
                // address arithmetic it was recovered from:
                // base->field_N == *(T *)((uint64_t)base + N), and
                // obj.field_N == *(T *)((uint64_t)&obj + N). Valid as
                // an lvalue, so stores through it keep working.
                ast::ExprPtr base = std::move(m.base);
                if (!m.arrow) {
                    base = ast::UnaryExpr::make(ast::UnaryOp::AddrOf,
                                                std::move(base),
                                                ast::TypeRef::pointer_to(
                                                    ast::TypeRef::integer(1, false)));
                }
                ast::TypeRef elem = m.type;
                if (elem.kind != ast::TypeRef::Kind::Int)
                    elem = ast::TypeRef::integer(8, false);
                ast::ExprPtr addr = cast_to(std::move(base), 8, false);
                if (*m.offset != 0) {
                    addr = ast::BinaryExpr::make(
                        ast::BinaryOp::Add, std::move(addr),
                        ast::IntLiteral::make(uint64_t(*m.offset),
                                              ast::TypeRef::integer(8, false)),
                        ast::TypeRef::integer(8, false));
                }
                auto cast = ast::CastExpr::make(ast::TypeRef::pointer_to(elem),
                                                std::move(addr));
                e = ast::UnaryExpr::make(ast::UnaryOp::Deref, std::move(cast),
                                         elem, e->origin);
                break;
            }
            default:
                break;
        }
    }

    // Decide, per materialisation candidate, whether the Def cell can
    // be read directly at use sites (single-definition Temp), needs a
    // snapshot copy taken right after the Def (register/stack cell
    // that may be reassigned before the use), or must stay expanded
    // (Def not a plain block statement, e.g. a for-step).
    void plan(ast::Block& root) {
        std::set<ValueId> candidates;
        std::set<ValueId> block_def_values;
        std::function<void(const ast::Expr&, bool)> scan_expr =
            [&](const ast::Expr& e, bool self_def) {
                const Value* v = ssa(e);
                while (v && v->op == Op::Copy && !v->args.empty() &&
                       v->args[0] < fn.values.size())
                    v = &fn.values[v->args[0]];
                bool flipped = false;
                if (v && e.kind == ast::Expr::Kind::Binary &&
                    (v->op == Op::Eq || v->op == Op::Ne || v->op == Op::Lt ||
                     v->op == Op::ULt || v->op == Op::Le || v->op == Op::ULe ||
                     v->op == Op::Gt || v->op == Op::UGt || v->op == Op::Ge ||
                     v->op == Op::UGe)) {
                    const auto& b = static_cast<const ast::BinaryExpr&>(e);
                    ast::BinaryOp m = ast::BinaryOp::Eq;
                    switch (v->op) {
                        case Op::Eq: m = ast::BinaryOp::Eq; break;
                        case Op::Ne: m = ast::BinaryOp::Ne; break;
                        case Op::Lt: case Op::ULt: m = ast::BinaryOp::Lt; break;
                        case Op::Le: case Op::ULe: m = ast::BinaryOp::Le; break;
                        case Op::Gt: case Op::UGt: m = ast::BinaryOp::Gt; break;
                        default: m = ast::BinaryOp::Ge; break;
                    }
                    flipped = (m != b.op);
                }
                if (v && e.ssa_value && !self_def && !flipped &&
                    def_var.count(*e.ssa_value) &&
                    v->op != Op::Var && v->op != Op::Phi && v->op != Op::Reg &&
                    v->op != Op::Temp && v->op != Op::Const &&
                    v->op != Op::AddrOf)
                    candidates.insert(*e.ssa_value);
                switch (e.kind) {
                    case ast::Expr::Kind::Binary: {
                        const auto& b = static_cast<const ast::BinaryExpr&>(e);
                        if (b.lhs) scan_expr(*b.lhs, false);
                        if (b.rhs) scan_expr(*b.rhs, false);
                        break;
                    }
                    case ast::Expr::Kind::Unary: {
                        const auto& u = static_cast<const ast::UnaryExpr&>(e);
                        if (u.operand) scan_expr(*u.operand, false);
                        break;
                    }
                    case ast::Expr::Kind::Cast: {
                        const auto& c = static_cast<const ast::CastExpr&>(e);
                        if (c.operand) scan_expr(*c.operand, false);
                        break;
                    }
                    case ast::Expr::Kind::Call: {
                        const auto& c = static_cast<const ast::CallExpr&>(e);
                        if (c.callee) scan_expr(*c.callee, false);
                        for (const auto& a : c.args)
                            if (a) scan_expr(*a, false);
                        break;
                    }
                    case ast::Expr::Kind::Conditional: {
                        const auto& c = static_cast<const ast::ConditionalExpr&>(e);
                        if (c.cond) scan_expr(*c.cond, false);
                        if (c.then_expr) scan_expr(*c.then_expr, false);
                        if (c.else_expr) scan_expr(*c.else_expr, false);
                        break;
                    }
                    case ast::Expr::Kind::Assignment: {
                        const auto& a = static_cast<const ast::Assignment&>(e);
                        if (a.target) scan_expr(*a.target, false);
                        bool sd = false;
                        if (a.target && a.target->kind == ast::Expr::Kind::Var &&
                            a.value && a.value->ssa_value) {
                            auto it = def_var.find(*a.value->ssa_value);
                            const auto& tv =
                                static_cast<const ast::VarExpr&>(*a.target);
                            sd = it != def_var.end() && tv.var_id &&
                                 it->second == *tv.var_id;
                        }
                        if (a.value) scan_expr(*a.value, sd);
                        break;
                    }
                    case ast::Expr::Kind::ArrayAccess: {
                        const auto& a = static_cast<const ast::ArrayAccess&>(e);
                        if (a.base) scan_expr(*a.base, false);
                        if (a.index) scan_expr(*a.index, false);
                        break;
                    }
                    case ast::Expr::Kind::MemberAccess: {
                        const auto& m = static_cast<const ast::MemberAccess&>(e);
                        if (m.base) scan_expr(*m.base, false);
                        break;
                    }
                    default:
                        break;
                }
            };
        std::function<void(const ast::Block&)> scan_block =
            [&](const ast::Block& b) {
                for (const auto& st : b.stmts) {
                    if (!st) continue;
                    if (st->kind == ast::StmtNode::Kind::ExprStmt) {
                        const auto& es =
                            static_cast<const ast::ExprStmt&>(*st);
                        if (es.expr &&
                            es.expr->kind == ast::Expr::Kind::Assignment) {
                            const auto& a =
                                static_cast<const ast::Assignment&>(*es.expr);
                            if (a.target &&
                                a.target->kind == ast::Expr::Kind::Var &&
                                a.value && a.value->ssa_value) {
                                auto it = def_var.find(*a.value->ssa_value);
                                const auto& tv =
                                    static_cast<const ast::VarExpr&>(*a.target);
                                if (it != def_var.end() && tv.var_id &&
                                    it->second == *tv.var_id)
                                    block_def_values.insert(*a.value->ssa_value);
                            }
                        }
                    }
                    scan_stmt(*st, scan_block, scan_expr);
                }
            };
        scan_block(root);
        for (ValueId id : candidates) {
            const uint32_t var = def_var[id];
            if (var >= fn.vars.size()) continue;
            const Var& v = fn.vars[var];
            if (v.storage == Var::Storage::Temp &&
                var_def_counts[var] == 1 && !v.is_param) {
                direct_ok.insert(id);
            } else if (block_def_values.count(id)) {
                const Value& val = fn.values[id];
                snapshots[id] = {next_fake_id++,
                                 "ast_mat_" + std::to_string(id),
                                 ArchInfo::ctype(val.width ? val.width : 8,
                                                 val.is_signed)};
            }
        }
    }
    void scan_stmt(const ast::StmtNode& s,
                   const std::function<void(const ast::Block&)>& scan_block,
                   const std::function<void(const ast::Expr&, bool)>& scan_expr) {
        switch (s.kind) {
            case ast::StmtNode::Kind::Block:
                scan_block(static_cast<const ast::Block&>(s));
                break;
            case ast::StmtNode::Kind::If: {
                const auto& n = static_cast<const ast::IfStmt&>(s);
                if (n.cond) scan_expr(*n.cond, false);
                if (n.then_block) scan_block(*n.then_block);
                if (n.else_block) scan_block(*n.else_block);
                break;
            }
            case ast::StmtNode::Kind::While: {
                const auto& n = static_cast<const ast::WhileStmt&>(s);
                if (n.cond) scan_expr(*n.cond, false);
                if (n.body) scan_block(*n.body);
                break;
            }
            case ast::StmtNode::Kind::DoWhile: {
                const auto& n = static_cast<const ast::DoWhileStmt&>(s);
                if (n.body) scan_block(*n.body);
                if (n.cond) scan_expr(*n.cond, false);
                break;
            }
            case ast::StmtNode::Kind::For: {
                const auto& n = static_cast<const ast::ForStmt&>(s);
                if (n.init) scan_stmt(*n.init, scan_block, scan_expr);
                if (n.cond) scan_expr(*n.cond, false);
                if (n.step) scan_expr(*n.step, false);
                if (n.body) scan_block(*n.body);
                break;
            }
            case ast::StmtNode::Kind::Switch: {
                const auto& n = static_cast<const ast::SwitchStmt&>(s);
                if (n.expr) scan_expr(*n.expr, false);
                for (const auto& c : n.cases)
                    if (c.body) scan_block(*c.body);
                break;
            }
            case ast::StmtNode::Kind::Return: {
                const auto& n = static_cast<const ast::ReturnStmt&>(s);
                if (n.value) scan_expr(*n.value, false);
                break;
            }
            case ast::StmtNode::Kind::ExprStmt: {
                const auto& n = static_cast<const ast::ExprStmt&>(s);
                if (n.expr) scan_expr(*n.expr, false);
                break;
            }
            case ast::StmtNode::Kind::VarDecl: {
                const auto& n = static_cast<const ast::VarDeclStmt&>(s);
                if (n.init) scan_expr(*n.init, false);
                break;
            }
            default:
                break;
        }
    }

    void block(ast::Block& b) {
        std::vector<ast::StmtPtr> out;
        for (auto& s : b.stmts) {
            stmt(s);
            // Snapshot copy right after a materialised Def.
            ast::StmtPtr snapshot_stmt;
            if (materialise && s &&
                s->kind == ast::StmtNode::Kind::ExprStmt) {
                auto& es = static_cast<ast::ExprStmt&>(*s);
                if (es.expr && es.expr->kind == ast::Expr::Kind::Assignment) {
                    auto& a = static_cast<ast::Assignment&>(*es.expr);
                    if (a.target && a.target->kind == ast::Expr::Kind::Var &&
                        a.value && a.value->ssa_value) {
                        auto snap = snapshots.find(*a.value->ssa_value);
                        const auto& tv =
                            static_cast<const ast::VarExpr&>(*a.target);
                        if (snap != snapshots.end() && tv.var_id &&
                            def_var[*a.value->ssa_value] == *tv.var_id) {
                            auto target = ast::VarExpr::make(
                                std::get<1>(snap->second),
                                ast::parse_ctype(std::get<2>(snap->second)),
                                std::get<0>(snap->second));
                            auto source = ast::VarExpr::make(
                                fn.vars[*tv.var_id].name,
                                ast::type_of_var(fn.vars[*tv.var_id]),
                                *tv.var_id);
                            snapshot_stmt = ast::ExprStmt::make(
                                ast::Assignment::make(std::move(target),
                                                      std::move(source)));
                        }
                    }
                }
            }
            out.push_back(std::move(s));
            if (snapshot_stmt) out.push_back(std::move(snapshot_stmt));
        }
        b.stmts = std::move(out);
    }
    void stmt(ast::StmtPtr& s) {
        if (!s || !fail.empty()) return;
        switch (s->kind) {
            case ast::StmtNode::Kind::Block:
                block(static_cast<ast::Block&>(*s));
                break;
            case ast::StmtNode::Kind::If: {
                auto& n = static_cast<ast::IfStmt&>(*s);
                expr(n.cond, Ctx::Value);
                if (n.then_block) block(*n.then_block);
                if (n.else_block) block(*n.else_block);
                break;
            }
            case ast::StmtNode::Kind::While: {
                auto& n = static_cast<ast::WhileStmt&>(*s);
                expr(n.cond, Ctx::Value);
                if (n.body) block(*n.body);
                break;
            }
            case ast::StmtNode::Kind::DoWhile: {
                auto& n = static_cast<ast::DoWhileStmt&>(*s);
                if (n.body) block(*n.body);
                expr(n.cond, Ctx::Value);
                break;
            }
            case ast::StmtNode::Kind::For: {
                auto& n = static_cast<ast::ForStmt&>(*s);
                if (n.init) stmt(n.init);
                expr(n.cond, Ctx::Value);
                expr(n.step, Ctx::Value);
                if (n.body) block(*n.body);
                break;
            }
            case ast::StmtNode::Kind::Switch: {
                auto& n = static_cast<ast::SwitchStmt&>(*s);
                expr(n.expr, Ctx::Value);
                for (auto& c : n.cases)
                    if (c.body) block(*c.body);
                break;
            }
            case ast::StmtNode::Kind::Return: {
                auto& n = static_cast<ast::ReturnStmt&>(*s);
                expr(n.value, Ctx::Pointer);
                break;
            }
            case ast::StmtNode::Kind::ExprStmt: {
                auto& n = static_cast<ast::ExprStmt&>(*s);
                // A Def assignment's RHS root is the materialisation
                // point: expand it, do not substitute its own variable.
                bool def_root = false;
                if (n.expr && n.expr->kind == ast::Expr::Kind::Assignment) {
                    auto& a = static_cast<ast::Assignment&>(*n.expr);
                    if (a.target && a.target->kind == ast::Expr::Kind::Var &&
                        a.value && a.value->ssa_value) {
                        auto it = def_var.find(*a.value->ssa_value);
                        const auto& tv = static_cast<ast::VarExpr&>(*a.target);
                        def_root = it != def_var.end() && tv.var_id &&
                                   it->second == *tv.var_id;
                    }
                }
                expr(n.expr, Ctx::Value, def_root);
                break;
            }
            case ast::StmtNode::Kind::VarDecl: {
                auto& n = static_cast<ast::VarDeclStmt&>(*s);
                expr(n.init, Ctx::Pointer);
                break;
            }
            default:
                break;
        }
    }
};

// Collect referenced var ids, and count expansions of side-effecting SSA
// values (a call/load evaluated twice is a semantic change).
struct AstCollect {
    const SsaFunction& fn;
    std::set<uint32_t> vars;
    std::map<uint32_t, int> side_effect_expansions;
    std::map<uint32_t, int> reads;
    std::set<std::string> unknown_names;
    bool bad_var = false;
    bool has_member = false;
    bool bad_array_base = false;

    void expr(const ast::Expr& e, bool is_target = false) {
        if (e.ssa_value && *e.ssa_value < fn.values.size()) {
            const Value* sv = &fn.values[*e.ssa_value];
            while (sv->op == Op::Copy && !sv->args.empty() &&
                   sv->args[0] < fn.values.size())
                sv = &fn.values[sv->args[0]];
            const Op op = sv->op;
            if (op == Op::Call || op == Op::Intrinsic || op == Op::Load)
                ++side_effect_expansions[*e.ssa_value];
        }
        switch (e.kind) {
            case ast::Expr::Kind::Var: {
                const auto& v = static_cast<const ast::VarExpr&>(e);
                if (!v.var_id) unknown_names.insert(v.name);
                if (v.var_id) {
                    if (*v.var_id >= fn.vars.size() &&
                        v.name.rfind("ast_mat_", 0) != 0)
                        bad_var = true;
                    vars.insert(*v.var_id);
                    if (!is_target) ++reads[*v.var_id];
                }
                break;
            }
            case ast::Expr::Kind::Binary: {
                const auto& b = static_cast<const ast::BinaryExpr&>(e);
                if (b.lhs) expr(*b.lhs);
                if (b.rhs) expr(*b.rhs);
                break;
            }
            case ast::Expr::Kind::Unary: {
                const auto& u = static_cast<const ast::UnaryExpr&>(e);
                if (u.operand) expr(*u.operand);
                break;
            }
            case ast::Expr::Kind::Cast: {
                const auto& c = static_cast<const ast::CastExpr&>(e);
                if (c.operand) expr(*c.operand);
                break;
            }
            case ast::Expr::Kind::Call: {
                const auto& c = static_cast<const ast::CallExpr&>(e);
                if (c.callee) expr(*c.callee);
                for (const auto& a : c.args)
                    if (a) expr(*a);
                break;
            }
            case ast::Expr::Kind::Conditional: {
                const auto& c = static_cast<const ast::ConditionalExpr&>(e);
                if (c.cond) expr(*c.cond);
                if (c.then_expr) expr(*c.then_expr);
                if (c.else_expr) expr(*c.else_expr);
                break;
            }
            case ast::Expr::Kind::Assignment: {
                const auto& a = static_cast<const ast::Assignment&>(e);
                if (a.target) expr(*a.target, true);
                if (a.value) expr(*a.value);
                break;
            }
            case ast::Expr::Kind::ArrayAccess: {
                const auto& a = static_cast<const ast::ArrayAccess&>(e);
                if (a.base) {
                    // base[index] needs a pointer/array base in C.
                    bool ok = a.base->type.is_pointer() ||
                              a.base->kind == ast::Expr::Kind::Cast ||
                              a.base->kind == ast::Expr::Kind::StringLiteral;
                    if (a.base->kind == ast::Expr::Kind::Var) {
                        const auto& bv =
                            static_cast<const ast::VarExpr&>(*a.base);
                        if (bv.var_id && *bv.var_id < fn.vars.size()) {
                            const Var& var = fn.vars[*bv.var_id];
                            ok = ok || var.extent > 0 ||
                                 var.ctype.find_first_of("*[") !=
                                     std::string::npos;
                        } else if (!bv.var_id) {
                            ok = true;  // recovered object name (array)
                        }
                    }
                    if (!ok) bad_array_base = true;
                    expr(*a.base);
                }
                if (a.index) expr(*a.index);
                break;
            }
            case ast::Expr::Kind::MemberAccess: {
                const auto& m = static_cast<const ast::MemberAccess&>(e);
                has_member = true;
                if (m.base) expr(*m.base);
                break;
            }
            default:
                break;
        }
    }
    void block(const ast::Block& b) {
        for (const auto& s : b.stmts)
            if (s) stmt(*s);
    }
    void stmt(const ast::StmtNode& s) {
        switch (s.kind) {
            case ast::StmtNode::Kind::Block:
                block(static_cast<const ast::Block&>(s));
                break;
            case ast::StmtNode::Kind::If: {
                const auto& n = static_cast<const ast::IfStmt&>(s);
                if (n.cond) expr(*n.cond);
                if (n.then_block) block(*n.then_block);
                if (n.else_block) block(*n.else_block);
                break;
            }
            case ast::StmtNode::Kind::While: {
                const auto& n = static_cast<const ast::WhileStmt&>(s);
                if (n.cond) expr(*n.cond);
                if (n.body) block(*n.body);
                break;
            }
            case ast::StmtNode::Kind::DoWhile: {
                const auto& n = static_cast<const ast::DoWhileStmt&>(s);
                if (n.body) block(*n.body);
                if (n.cond) expr(*n.cond);
                break;
            }
            case ast::StmtNode::Kind::For: {
                const auto& n = static_cast<const ast::ForStmt&>(s);
                if (n.init) stmt(*n.init);
                if (n.cond) expr(*n.cond);
                if (n.step) expr(*n.step);
                if (n.body) block(*n.body);
                break;
            }
            case ast::StmtNode::Kind::Switch: {
                const auto& n = static_cast<const ast::SwitchStmt&>(s);
                if (n.expr) expr(*n.expr);
                for (const auto& c : n.cases)
                    if (c.body) block(*c.body);
                break;
            }
            case ast::StmtNode::Kind::Return: {
                const auto& n = static_cast<const ast::ReturnStmt&>(s);
                if (n.value) expr(*n.value);
                break;
            }
            case ast::StmtNode::Kind::ExprStmt: {
                const auto& n = static_cast<const ast::ExprStmt&>(s);
                if (n.expr) expr(*n.expr);
                break;
            }
            case ast::StmtNode::Kind::VarDecl: {
                const auto& n = static_cast<const ast::VarDeclStmt&>(s);
                if (n.var_id) vars.insert(*n.var_id);
                if (n.init) expr(*n.init);
                break;
            }
            default:
                break;
        }
    }
};

bool ast_expr_has_call(const ast::Expr& e) {
    if (e.kind == ast::Expr::Kind::Call) return true;
    bool found = false;
    auto go = [&](const ast::ExprPtr& p) {
        if (p && ast_expr_has_call(*p)) found = true;
    };
    switch (e.kind) {
        case ast::Expr::Kind::Binary: {
            const auto& b = static_cast<const ast::BinaryExpr&>(e);
            go(b.lhs); go(b.rhs);
            break;
        }
        case ast::Expr::Kind::Unary:
            go(static_cast<const ast::UnaryExpr&>(e).operand);
            break;
        case ast::Expr::Kind::Cast:
            go(static_cast<const ast::CastExpr&>(e).operand);
            break;
        case ast::Expr::Kind::Call: {
            const auto& c = static_cast<const ast::CallExpr&>(e);
            go(c.callee);
            for (const auto& a : c.args) go(a);
            break;
        }
        case ast::Expr::Kind::Conditional: {
            const auto& c = static_cast<const ast::ConditionalExpr&>(e);
            go(c.cond); go(c.then_expr); go(c.else_expr);
            break;
        }
        case ast::Expr::Kind::Assignment: {
            const auto& a = static_cast<const ast::Assignment&>(e);
            go(a.target); go(a.value);
            break;
        }
        case ast::Expr::Kind::ArrayAccess: {
            const auto& a = static_cast<const ast::ArrayAccess&>(e);
            go(a.base); go(a.index);
            break;
        }
        case ast::Expr::Kind::MemberAccess:
            go(static_cast<const ast::MemberAccess&>(e).base);
            break;
        default:
            break;
    }
    return found;
}

// Dead Temp assignments: a Temp never read whose RHS has no call is
// removed; with a call, the call stays as a bare statement (runs once).
// Iterated, since removing one can kill the copy it read.
void ast_drop_dead_temps(ast::Block& root, const SsaFunction& fn) {
    for (int round = 0; round < 64; ++round) {
        AstCollect collect{fn};
        collect.block(root);
        bool changed = false;
        std::function<void(ast::Block&)> sweep = [&](ast::Block& b) {
            std::vector<ast::StmtPtr> kept;
            for (auto& s : b.stmts) {
                bool drop = false;
                if (s && s->kind == ast::StmtNode::Kind::ExprStmt) {
                    auto& es = static_cast<ast::ExprStmt&>(*s);
                    if (es.expr &&
                        es.expr->kind == ast::Expr::Kind::Assignment) {
                        auto& a = static_cast<ast::Assignment&>(*es.expr);
                        if (a.target &&
                            a.target->kind == ast::Expr::Kind::Var && a.value) {
                            const auto& tv =
                                static_cast<const ast::VarExpr&>(*a.target);
                            if (tv.var_id &&
                                tv.name.rfind("ast_mat_", 0) == 0 &&
                                collect.reads[*tv.var_id] == 0) {
                                drop = true;
                                changed = true;
                            } else if (tv.var_id && *tv.var_id < fn.vars.size() &&
                                fn.vars[*tv.var_id].storage !=
                                    Var::Storage::Global &&
                                !fn.vars[*tv.var_id].is_param &&
                                fn.vars[*tv.var_id].extent == 0 &&
                                collect.reads[*tv.var_id] == 0) {
                                if (ast_expr_has_call(*a.value)) {
                                    es.expr = std::move(a.value);
                                } else {
                                    drop = true;
                                }
                                changed = true;
                            }
                        }
                    }
                }
                if (!drop && s) {
                    // Recurse into nested blocks.
                    switch (s->kind) {
                        case ast::StmtNode::Kind::Block:
                            sweep(static_cast<ast::Block&>(*s));
                            break;
                        case ast::StmtNode::Kind::If: {
                            auto& n = static_cast<ast::IfStmt&>(*s);
                            if (n.then_block) sweep(*n.then_block);
                            if (n.else_block) sweep(*n.else_block);
                            break;
                        }
                        case ast::StmtNode::Kind::While: {
                            auto& n = static_cast<ast::WhileStmt&>(*s);
                            if (n.body) sweep(*n.body);
                            break;
                        }
                        case ast::StmtNode::Kind::DoWhile: {
                            auto& n = static_cast<ast::DoWhileStmt&>(*s);
                            if (n.body) sweep(*n.body);
                            break;
                        }
                        case ast::StmtNode::Kind::For: {
                            auto& n = static_cast<ast::ForStmt&>(*s);
                            if (n.body) sweep(*n.body);
                            break;
                        }
                        case ast::StmtNode::Kind::Switch: {
                            auto& n = static_cast<ast::SwitchStmt&>(*s);
                            for (auto& c : n.cases)
                                if (c.body) sweep(*c.body);
                            break;
                        }
                        default:
                            break;
                    }
                    kept.push_back(std::move(s));
                }
            }
            b.stmts = std::move(kept);
        };
        sweep(root);
        if (!changed) break;
    }
}

// Copy propagation for single-definition Temps (the legacy emitter's
// inline_temp_ policy as an AST rewrite): a Temp defined once at the
// top level of the body by a small pure expression over variables that
// are never reassigned (params, single-definition Temps) is substituted
// at its reads; the assignment then dies in ast_drop_dead_temps.
// Skipped entirely when the body contains a goto/label, which could
// jump over the definition.
void ast_inline_temps(ast::Block& root, const SsaFunction& fn,
                      const std::map<uint32_t, int>& var_def_counts) {
    bool has_goto_label = false;
    std::function<void(const ast::Block&)> scan_labels =
        [&](const ast::Block& b) {
            for (const auto& s : b.stmts) {
                if (!s) continue;
                if (s->kind == ast::StmtNode::Kind::Goto ||
                    s->kind == ast::StmtNode::Kind::Label)
                    has_goto_label = true;
                switch (s->kind) {
                    case ast::StmtNode::Kind::Block:
                        scan_labels(static_cast<const ast::Block&>(*s));
                        break;
                    case ast::StmtNode::Kind::If: {
                        const auto& n = static_cast<const ast::IfStmt&>(*s);
                        if (n.then_block) scan_labels(*n.then_block);
                        if (n.else_block) scan_labels(*n.else_block);
                        break;
                    }
                    case ast::StmtNode::Kind::While: {
                        const auto& n = static_cast<const ast::WhileStmt&>(*s);
                        if (n.body) scan_labels(*n.body);
                        break;
                    }
                    case ast::StmtNode::Kind::DoWhile: {
                        const auto& n = static_cast<const ast::DoWhileStmt&>(*s);
                        if (n.body) scan_labels(*n.body);
                        break;
                    }
                    case ast::StmtNode::Kind::For: {
                        const auto& n = static_cast<const ast::ForStmt&>(*s);
                        if (n.body) scan_labels(*n.body);
                        break;
                    }
                    case ast::StmtNode::Kind::Switch: {
                        const auto& n = static_cast<const ast::SwitchStmt&>(*s);
                        for (const auto& c : n.cases)
                            if (c.body) scan_labels(*c.body);
                        break;
                    }
                    default:
                        break;
                }
            }
        };
    scan_labels(root);
    if (has_goto_label) return;

    auto expr_pure_small = [&](const ast::Expr& e, int& nodes,
                               std::set<uint32_t>& reads) {
        std::function<bool(const ast::Expr&)> go =
            [&](const ast::Expr& x) -> bool {
            if (++nodes > 9) return false;
            switch (x.kind) {
                case ast::Expr::Kind::Var: {
                    const auto& v = static_cast<const ast::VarExpr&>(x);
                    if (v.var_id) reads.insert(*v.var_id);
                    return true;
                }
                case ast::Expr::Kind::IntLiteral:
                case ast::Expr::Kind::StringLiteral:
                    return true;
                case ast::Expr::Kind::Binary: {
                    const auto& b = static_cast<const ast::BinaryExpr&>(x);
                    return b.lhs && b.rhs && go(*b.lhs) && go(*b.rhs);
                }
                case ast::Expr::Kind::Unary: {
                    const auto& u = static_cast<const ast::UnaryExpr&>(x);
                    return u.op != ast::UnaryOp::Deref &&
                           u.op != ast::UnaryOp::AddrOf && u.operand &&
                           go(*u.operand);
                }
                case ast::Expr::Kind::Cast: {
                    const auto& c = static_cast<const ast::CastExpr&>(x);
                    return c.operand && go(*c.operand);
                }
                case ast::Expr::Kind::Conditional: {
                    const auto& c = static_cast<const ast::ConditionalExpr&>(x);
                    return c.cond && c.then_expr && c.else_expr &&
                           go(*c.cond) && go(*c.then_expr) && go(*c.else_expr);
                }
                default:
                    return false;
            }
        };
        return go(e);
    };

    // Candidate Temps: top-level Def in the root block.
    struct Candidate {
        uint32_t var;
        const ast::Expr* rhs;
        size_t stmt_index;
    };
    std::vector<Candidate> candidates;
    for (size_t i = 0; i < root.stmts.size(); ++i) {
        const auto& s = root.stmts[i];
        if (!s || s->kind != ast::StmtNode::Kind::ExprStmt) continue;
        const auto& es = static_cast<const ast::ExprStmt&>(*s);
        if (!es.expr || es.expr->kind != ast::Expr::Kind::Assignment) continue;
        const auto& a = static_cast<const ast::Assignment&>(*es.expr);
        if (!a.target || a.target->kind != ast::Expr::Kind::Var || !a.value)
            continue;
        const auto& tv = static_cast<const ast::VarExpr&>(*a.target);
        if (!tv.var_id || *tv.var_id >= fn.vars.size()) continue;
        const Var& var = fn.vars[*tv.var_id];
        if (var.storage != Var::Storage::Temp || var.is_param ||
            var.extent > 0)
            continue;
        auto dc = var_def_counts.find(*tv.var_id);
        if (dc == var_def_counts.end() || dc->second != 1) continue;
        int nodes = 0;
        std::set<uint32_t> reads;
        if (!expr_pure_small(*a.value, nodes, reads)) continue;
        bool reads_stable = true;
        for (uint32_t r : reads) {
            if (r >= fn.vars.size()) {
                reads_stable = false;
                break;
            }
            const Var& rv = fn.vars[r];
            auto rc = var_def_counts.find(r);
            const bool single_def =
                rc != var_def_counts.end() && rc->second == 1;
            const bool param_stable =
                rv.is_param && (rc == var_def_counts.end() || rc->second == 0);
            if (!param_stable &&
                !(rv.storage == Var::Storage::Temp && single_def))
                reads_stable = false;
        }
        if (!reads_stable || reads.count(*tv.var_id)) continue;
        candidates.push_back({*tv.var_id, a.value.get(), i});
    }
    if (candidates.empty()) return;

    for (const Candidate& cand : candidates) {
        AstCollect collect{fn};
        collect.block(root);
        const int read_count = collect.reads[cand.var];
        if (read_count == 0 || read_count > 4) continue;
        // Replace reads in root statements after the definition.
        std::function<void(ast::ExprPtr&, bool)> subst =
            [&](ast::ExprPtr& e, bool is_target) {
                if (!e) return;
                if (!is_target && e->kind == ast::Expr::Kind::Var) {
                    const auto& v = static_cast<const ast::VarExpr&>(*e);
                    if (v.var_id && *v.var_id == cand.var) {
                        e = cand.rhs->clone();
                        return;
                    }
                }
                switch (e->kind) {
                    case ast::Expr::Kind::Binary: {
                        auto& b = static_cast<ast::BinaryExpr&>(*e);
                        subst(b.lhs, false);
                        subst(b.rhs, false);
                        break;
                    }
                    case ast::Expr::Kind::Unary: {
                        auto& u = static_cast<ast::UnaryExpr&>(*e);
                        subst(u.operand, false);
                        break;
                    }
                    case ast::Expr::Kind::Cast: {
                        auto& c = static_cast<ast::CastExpr&>(*e);
                        subst(c.operand, false);
                        break;
                    }
                    case ast::Expr::Kind::Call: {
                        auto& c = static_cast<ast::CallExpr&>(*e);
                        subst(c.callee, false);
                        for (auto& a : c.args) subst(a, false);
                        break;
                    }
                    case ast::Expr::Kind::Conditional: {
                        auto& c = static_cast<ast::ConditionalExpr&>(*e);
                        subst(c.cond, false);
                        subst(c.then_expr, false);
                        subst(c.else_expr, false);
                        break;
                    }
                    case ast::Expr::Kind::Assignment: {
                        auto& a = static_cast<ast::Assignment&>(*e);
                        subst(a.target, true);
                        subst(a.value, false);
                        break;
                    }
                    case ast::Expr::Kind::ArrayAccess: {
                        auto& a = static_cast<ast::ArrayAccess&>(*e);
                        subst(a.base, false);
                        subst(a.index, false);
                        break;
                    }
                    case ast::Expr::Kind::MemberAccess: {
                        auto& m = static_cast<ast::MemberAccess&>(*e);
                        subst(m.base, false);
                        break;
                    }
                    default:
                        break;
                }
            };
        std::function<void(ast::Block&)> subst_block =
            [&](ast::Block& b) {
                for (auto& s : b.stmts) {
                    if (!s) continue;
                    switch (s->kind) {
                        case ast::StmtNode::Kind::Block:
                            subst_block(static_cast<ast::Block&>(*s));
                            break;
                        case ast::StmtNode::Kind::If: {
                            auto& n = static_cast<ast::IfStmt&>(*s);
                            subst(n.cond, false);
                            if (n.then_block) subst_block(*n.then_block);
                            if (n.else_block) subst_block(*n.else_block);
                            break;
                        }
                        case ast::StmtNode::Kind::While: {
                            auto& n = static_cast<ast::WhileStmt&>(*s);
                            subst(n.cond, false);
                            if (n.body) subst_block(*n.body);
                            break;
                        }
                        case ast::StmtNode::Kind::DoWhile: {
                            auto& n = static_cast<ast::DoWhileStmt&>(*s);
                            if (n.body) subst_block(*n.body);
                            subst(n.cond, false);
                            break;
                        }
                        case ast::StmtNode::Kind::For: {
                            auto& n = static_cast<ast::ForStmt&>(*s);
                            if (n.init) {
                                ast::Block wrap;
                                wrap.stmts.push_back(std::move(n.init));
                                subst_block(wrap);
                                n.init = std::move(wrap.stmts[0]);
                            }
                            subst(n.cond, false);
                            subst(n.step, false);
                            if (n.body) subst_block(*n.body);
                            break;
                        }
                        case ast::StmtNode::Kind::Switch: {
                            auto& n = static_cast<ast::SwitchStmt&>(*s);
                            subst(n.expr, false);
                            for (auto& c : n.cases)
                                if (c.body) subst_block(*c.body);
                            break;
                        }
                        case ast::StmtNode::Kind::Return: {
                            auto& n = static_cast<ast::ReturnStmt&>(*s);
                            subst(n.value, false);
                            break;
                        }
                        case ast::StmtNode::Kind::ExprStmt: {
                            auto& n = static_cast<ast::ExprStmt&>(*s);
                            subst(n.expr, false);
                            break;
                        }
                        case ast::StmtNode::Kind::VarDecl: {
                            auto& n = static_cast<ast::VarDeclStmt&>(*s);
                            subst(n.init, false);
                            break;
                        }
                        default:
                            break;
                    }
                }
            };
        ast::Block tail;
        for (size_t i = cand.stmt_index + 1; i < root.stmts.size(); ++i)
            tail.stmts.push_back(std::move(root.stmts[i]));
        subst_block(tail);
        for (size_t i = 0; i < tail.stmts.size(); ++i)
            root.stmts[cand.stmt_index + 1 + i] = std::move(tail.stmts[i]);
    }
}

AstBodyResult try_ast_body(SsaFunction& fn, const StructuredFunction& sf,
                           const CodegenOptions& opt,
                           const FunctionText& legacy) {
    AstBodyResult result;
    ast::BridgeOptions bopt;
    bopt.max_expr_depth = 64;
    bopt.max_expr_nodes = 60000;
    ast::BridgeStats stats;
    ast::HlFunction hl = ast::lower_function(fn, sf, bopt, &stats);
    if (stats.truncated > 0) {
        result.reason = "bridge-truncation";
        return result;
    }
    if (!hl.body) {
        result.reason = "no-body";
        return result;
    }
    // Stmt::Kind::For needs no fallback: the bridge lowers it to a
    // ForStmt (init/step chained with the comma operator, or a while
    // with the step at the body end when an init/step statement is not
    // an expression), and repair/collect/inline all handle ForStmt.
    AstRepair repair(fn, sf, opt);
    // Repair, then passes (constant folding, for/array/member
    // recovery, structural cleanup), then repair again: recovery
    // passes rebuild address expressions from the repaired form
    // (AddrOf already names its variable), and the second repair
    // materialises anything the passes cloned or exposed.
    repair.materialise = false;
    repair.block(*hl.body);
    if (!repair.fail.empty()) {
        result.reason = repair.fail;
        return result;
    }
    auto passes = ast::default_passes();
    ast::run_passes(*hl.body, passes);
    repair.materialise = true;
    repair.plan(*hl.body);
    repair.block(*hl.body);
    if (!repair.fail.empty()) {
        result.reason = repair.fail;
        return result;
    }
    ast_inline_temps(*hl.body, fn, repair.var_def_counts);
    ast_drop_dead_temps(*hl.body, fn);
    if (!ast::validate(*hl.body).empty()) {
        result.reason = "validate";
        return result;
    }
    AstCollect collect{fn};
    collect.block(*hl.body);
    if (collect.bad_var) {
        result.reason = "bad-var";
        return result;
    }
    {
        std::set<std::string> allowed = opt.local_names;
        for (const auto& [name, argc] : repair.externals) allowed.insert(name);
        for (const auto& [name, argc] : legacy.externals) allowed.insert(name);
        if (opt.recovered)
            for (const auto& [addr, rs] : *opt.recovered) allowed.insert(rs.name);
        for (const auto& var : fn.vars)
            if (var.storage == Var::Storage::Global) allowed.insert(var.name);
        for (const std::string& name : collect.unknown_names) {
            if (!allowed.count(name)) {
                result.reason = "undeclared-name";
                return result;
            }
        }
    }
    if (collect.bad_array_base) {
        result.reason = "array-base";
        return result;
    }
    for (const auto& [id, count] : collect.side_effect_expansions) {
        (void)id;
        if (count > 1) {
            result.reason = "duplicated-side-effect";
            return result;
        }
    }
    // Declarations for every referenced non-param, non-global variable,
    // grouped by type like the legacy emitter.
    std::ostringstream head;
    if (!sf.complete) {
        head << "/* Reconstruction incomplete: " << sf.note << " */\n";
    } else if (!sf.note.empty()) {
        head << "/* Note: " << sf.note << " */\n";
    }
    head << legacy.signature << "\n{\n";
    const std::set<uint32_t> param_ids(fn.params.begin(), fn.params.end());
    std::vector<std::string> decls;
    std::set<std::string> decl_names;
    std::vector<std::string> group_order;
    std::map<std::string, std::vector<std::string>> groups;
    for (uint32_t id : collect.vars) {
        if (id >= fn.vars.size()) continue;
        const Var& v = fn.vars[id];
        if (v.is_param || param_ids.count(id)) continue;
        if (v.storage == Var::Storage::Global) continue;
        if (!decl_names.insert(v.name).second) continue;
        std::string ctype = v.ctype.empty()
                                ? ArchInfo::ctype(v.width, v.is_signed)
                                : v.ctype;
        if (v.extent > 0) {
            decls.push_back("    __attribute__((aligned(16))) uint8_t " +
                            v.name + "[" + std::to_string(v.extent) + "];");
        } else if (ctype.find_first_of("*[") != std::string::npos) {
            decls.push_back("    " + ctype + " " + v.name + ";");
        } else {
            if (!groups.count(ctype)) group_order.push_back(ctype);
            groups[ctype].push_back(v.name);
        }
    }
    for (const auto& [value_id, snap] : repair.snapshots) {
        (void)value_id;
        if (!collect.vars.count(std::get<0>(snap))) continue;
        if (!decl_names.insert(std::get<1>(snap)).second) continue;
        const std::string& ctype = std::get<2>(snap);
        if (!groups.count(ctype)) group_order.push_back(ctype);
        groups[ctype].push_back(std::get<1>(snap));
    }
    for (const std::string& ctype : group_order) {
        std::string line = "    " + ctype + " ";
        bool first = true;
        for (const std::string& name : groups[ctype]) {
            if (!first && line.size() + name.size() + 2 > 100) {
                decls.push_back(line + ";");
                line = "    " + ctype + " ";
                first = true;
            }
            if (!first) line += ", ";
            line += name;
            first = false;
        }
        decls.push_back(line + ";");
    }
    for (const auto& d : decls) head << d << "\n";
    if (!decls.empty()) head << "\n";
    ast::CPrinterOptions popt;
    popt.annotate_origin = opt.annotate;
    std::string body_text = ast::print_block(*hl.body, popt, 1);
    head << body_text;
    if (body_text.empty() || body_text.back() != '\n') head << "\n";
    head << "}\n";
    std::string body = head.str();
    auto count_lines = [](const std::string& s) {
        return size_t(std::count(s.begin(), s.end(), '\n'));
    };
    if (count_lines(body) > count_lines(legacy.body) * 3 / 2 + 40) {
        result.reason = "body-bloat";
        return result;
    }
    result.ok = true;
    result.body = std::move(body);
    result.externals = std::move(repair.externals);
    return result;
}

}  // namespace

FunctionText generate_c(SsaFunction& fn, const StructuredFunction& sf, const CodegenOptions& opt) {
    // Legacy run first: signature, declarations policy, globals,
    // recovered-data objects and externals come from it unchanged, and
    // it uniquifies variable names the AST body then uses.
    CGen gen(fn, sf, opt);
    FunctionText ft = gen.run();
    // HL-AST is the actual body representation when it can be proven
    // equivalent by construction (see try_ast_body); otherwise the
    // legacy body stands and the reason is recorded.
    AstBodyResult ast = try_ast_body(fn, sf, opt, ft);
    if (ast.ok) {
        ft.body = std::move(ast.body);
        for (const auto& [name, argc] : ast.externals) {
            int& seen = ft.externals[name];
            seen = std::max(seen, argc);
        }
        ft.ast_emitted = true;
        ft.notes.push_back("hl-ast-body");
    } else {
        ft.ast_emitted = false;
        ft.notes.push_back("hl-ast-fallback:" + ast.reason);
    }
    return ft;
}

}  // namespace binoryx
