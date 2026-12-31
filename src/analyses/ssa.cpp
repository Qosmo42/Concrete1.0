// BINORYX — SSA construction (Cytron-style phi placement) and folding.
// SPDX-License-Identifier: MIT

#include "binoryx/analysis/ssa.hpp"
#include "binoryx/core/core.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <limits>
#include <map>
#include <optional>
#include <set>
#include <tuple>
#include <unordered_map>
#include <unordered_set>

#include "binoryx/architecture/arch.hpp"

namespace binoryx {
namespace {

struct LocKey {
    int kind = 0;
    int64_t a = 0;
    bool operator<(const LocKey& o) const {
        return std::tie(kind, a) < std::tie(o.kind, o.a);
    }
};

LocKey key_of(const Location& l) {
    switch (l.kind) {
        case Location::Kind::Reg: return {1, int64_t(l.reg.id)};
        case Location::Kind::Temp: return {2, int64_t(l.temp)};
        case Location::Kind::Stack: return {3, l.stack_off};
        case Location::Kind::Global: return {4, int64_t(l.addr)};
        case Location::Kind::FrameBase: return {5, 0};
        default: return {0, 0};
    }
}

uint64_t width_mask(uint8_t w) {
    if (w >= 8) return ~0ull;
    return (1ull << (w * 8)) - 1ull;
}

int64_t sign_extend(uint64_t v, uint8_t width) {
    if (width >= 8) return int64_t(v);
    const uint64_t m = 1ull << (width * 8 - 1);
    v &= width_mask(width);
    return int64_t((v ^ m) - m);
}

// ---------------------------------------------------------------------------
// Expression metrics: expanded size, depth, purity
//
// Code generation inlines pure arithmetic at every use site, so the cost of
// a value is its *expanded tree* size, not its DAG size: a subexpression
// shared by two parents is written out twice, and sharing at every level
// doubles the output per level. Measured on the corpus before this bound
// existed: fx_array4d (46 x86_64 O2) has 890 SSA values whose largest
// expanded tree is 6.6e15 nodes, and fx_qsort_hash (56 aarch64 O2) expands
// to a single 20 MB return line. The builder therefore tracks expanded
// size/depth for every value (memoised over the DAG, so tracking itself is
// linear) and parks any expression past the bound in a variable
// (SsaBuilder::spill_value), which cuts the expansion back to a leaf.
//
// A phi/variable/register/constant/address renders as a name, so it is a
// leaf here even though a phi's incoming values form cycles in the DAG.
// Load/call/intrinsic are impure: dropping one would drop a memory read or
// a call, so simplification rules that discard a subexpression require it
// to be pure.
struct ExprInfo {
    uint32_t size = 1;   // expanded tree nodes, capped
    uint32_t depth = 1;
    bool pure = true;
};

constexpr uint32_t kExprSizeCap = 1u << 24;

bool expr_is_leaf(Op op) {
    return op == Op::Const || op == Op::Var || op == Op::Reg || op == Op::Phi ||
           op == Op::AddrOf;
}

// Iterative post-order with memoisation: a long operand chain must not
// overflow the stack while we are measuring it. `memo` is caller-owned so
// the builder can keep it across the whole function (value nodes are
// immutable once created, phi inputs aside, and a phi is a leaf).
ExprInfo expr_info(const SsaFunction& fn, ValueId root,
                   std::unordered_map<ValueId, ExprInfo>& memo) {
    auto hit = memo.find(root);
    if (hit != memo.end()) return hit->second;
    std::vector<std::pair<ValueId, bool>> work{{root, false}};
    std::unordered_set<ValueId> visiting;
    while (!work.empty()) {
        const auto [id, expanded] = work.back();
        work.pop_back();
        if (id == kNoValue || size_t(id) >= fn.values.size()) continue;
        if (memo.count(id)) continue;
        const Value& v = fn.values[id];
        if (!expanded) {
            if (expr_is_leaf(v.op) || v.op == Op::Intrinsic) {
                ExprInfo info;
                info.pure = v.op != Op::Intrinsic;
                memo[id] = info;
                continue;
            }
            if (!visiting.insert(id).second) continue;  // cycle: treat as leaf below
            work.emplace_back(id, true);
            for (ValueId a : v.args)
                if (a != kNoValue && !memo.count(a)) work.emplace_back(a, false);
            if (v.op == Op::Call && v.target != kNoValue && !memo.count(v.target))
                work.emplace_back(v.target, false);
            continue;
        }
        visiting.erase(id);
        ExprInfo info;
        info.pure = v.op != Op::Load && v.op != Op::Call;
        uint64_t size = 1;
        uint32_t depth = 1;
        auto absorb = [&](ValueId a) {
            if (a == kNoValue) return;
            auto it = memo.find(a);
            const ExprInfo child = it != memo.end() ? it->second : ExprInfo{};
            size += child.size;
            depth = std::max(depth, child.depth + 1);
            info.pure = info.pure && child.pure;
        };
        for (ValueId a : v.args) absorb(a);
        if (v.op == Op::Call) absorb(v.target);
        info.size = uint32_t(std::min<uint64_t>(size, kExprSizeCap));
        info.depth = depth;
        memo[id] = info;
    }
    auto it = memo.find(root);
    return it != memo.end() ? it->second : ExprInfo{};
}

// ---------------------------------------------------------------------------
// Algebraic simplification
//
// General, width-aware identities over the value graph, in the spirit of
// RetDec's backend arithmetic-expression simplification (the reference
// checkout in this tree carries no backend sources, so these are clean-room
// standard identities, not copied code). Every rule is exact modulo
// 2^(8*width) at the node's width, including overflow: reassociating
// constant addends, factoring a common factor out of a sum of products and
// x+x -> 2*x all hold in the ring Z/2^n. Rules that discard a subexpression
// (x*0, x-x, reflexive comparisons, a select with equal arms) require the
// discarded part to be pure, so a call or load is never optimised away.
// Division/modulo by a constant that could trap (0, -1 for signed) is left
// alone, as is 0/x.
struct SimplifyHooks {
    std::function<ValueId(uint64_t, uint8_t)> make_const;
    std::function<ValueId(Op, std::vector<ValueId>, uint8_t, bool)> mk;
    std::function<bool(ValueId)> pure;
};

// True when every step of a cast chain widens (or keeps) the width, so the
// chain carries no truncation and may be collapsed. Iterative: cast chains
// from a lifter can be long.
bool cast_chain_widens(const SsaFunction& fn, ValueId id) {
    while (true) {
        const Value& v = fn.values[id];
        if (v.op != Op::Cast || v.args.empty()) return true;
        const Value& in = fn.values[v.args[0]];
        if (in.width > v.width) return false;
        id = v.args[0];
    }
}

std::optional<ValueId> algebraic_simplify(const SsaFunction& fn, Op op,
                                          const std::vector<ValueId>& args, uint8_t width,
                                          bool is_signed, const SimplifyHooks& h) {
    const uint64_t mask = width_mask(width);
    const int bits = width * 8;
    auto node = [&](ValueId id) -> const Value& { return fn.values[id]; };
    auto const_of = [&](ValueId id, uint64_t& out) {
        if (id == kNoValue || size_t(id) >= fn.values.size()) return false;
        const Value& v = fn.values[id];
        if (v.op != Op::Const) return false;
        out = v.imm & width_mask(v.width);
        return true;
    };
    auto is_const = [&](size_t i, uint64_t want) {
        uint64_t c = 0;
        return i < args.size() && const_of(args[i], c) && (c & mask) == (want & mask);
    };
    // A constant operand of a binary op, with the other operand in `other`.
    auto const_operand = [&](uint64_t& c, ValueId& other) {
        if (args.size() != 2) return false;
        if (const_of(args[1], c)) { other = args[0]; return true; }
        if (const_of(args[0], c)) { other = args[1]; return true; }
        return false;
    };
    auto zero = [&] { return h.make_const(0, width); };
    auto one = [&] { return h.make_const(1, width); };
    // An identity that returns an operand must keep the node's width: the
    // operand may be wider (the operation truncated it) or narrower (the
    // operation extended it, unsigned for add/sub/mul/bitwise, signed for
    // the rest, matching how code generation casts operands).
    auto return_arg = [&](ValueId id, bool cast_signed) -> ValueId {
        if (node(id).width == width) return id;
        return h.mk(Op::Cast, {id}, width, cast_signed);
    };

    switch (op) {
        case Op::Copy:
            if (!args.empty()) {
                if (node(args[0]).width == width) return args[0];
                return h.mk(Op::Cast, {args[0]}, width, is_signed);
            }
            break;
        case Op::Cast: {
            if (args.empty()) break;
            const Value& src = node(args[0]);
            if (src.width == width) return args[0];
            if (src.op != Op::Cast || src.args.empty()) break;
            // Two safe collapses, and only these two:
            //  * truncating an already-wider value twice is truncating once
            //    (`(uint32_t)(uint64_t)x` == `(uint32_t)x`);
            //  * a widening cast of a chain that only ever widened is a single
            //    widening cast.
            // A chain that truncates anywhere must survive: `(uint32_t)(uint8_t)x`
            // is not `(uint32_t)x`, and dropping it changes the value.
            if (src.width >= width) {
                // Collapsing to a bare non-leaf subnode loses the identity
                // code generation pins in a variable: `(uint32_t)(uint64_t)
                // (a & 1 | r << 1)` at a loop exit became the inner Or node,
                // which has no defining site of its own, so it was
                // re-expanded after the loop from the final cell values
                // instead of reading the pinned loop-carried result
                // (fx_bitrev32 returned 0). Keep the cast node then; it
                // renders as a cast of the pinned value.
                const Value& inner = node(src.args[0]);
                if (inner.width == width && !expr_is_leaf(inner.op)) break;
                return h.mk(Op::Cast, {src.args[0]}, width, is_signed);
            }
            // Truncating a read-modify-write keeps only the inserted bits:
            // (T)((x & ~mask) | y) == (T)y when the mask has no bits inside T.
            if (src.op == Op::Or && src.args.size() == 2) {
                for (int k = 0; k < 2; ++k) {
                    const Value& keep = node(src.args[size_t(k)]);
                    if (keep.op != Op::And || keep.args.size() != 2) continue;
                    uint64_t m = 0;
                    if (!const_of(keep.args[1], m)) continue;
                    if ((m & mask) != 0) continue;
                    return h.mk(Op::Cast, {src.args[size_t(1 - k)]}, width, is_signed);
                }
            }
            if (src.width <= width && cast_chain_widens(fn, args[0]) &&
                src.is_signed == is_signed)
                return h.mk(Op::Cast, {src.args[0]}, width, is_signed);
            break;
        }
        case Op::Add: {
            if (args.size() != 2) break;
            if (is_const(1, 0)) return return_arg(args[0], false);
            if (is_const(0, 0)) return return_arg(args[1], false);
            // x + x == 2*x: one expansion of x instead of two.
            if (args[0] == args[1])
                return h.mk(Op::Mul, {args[0], h.make_const(2, width)}, width, is_signed);
            uint64_t c = 0;
            ValueId other = kNoValue;
            if (const_operand(c, other)) {
                // (x + c1) + c2 == x + (c1+c2); (x - c1) + c2 == x + (c2-c1).
                const Value& in = node(other);
                if ((in.op == Op::Add || in.op == Op::Sub) && in.width == width &&
                    in.args.size() == 2) {
                    uint64_t c1 = 0;
                    if (const_of(in.args[1], c1)) {
                        const uint64_t total =
                            (in.op == Op::Add ? (c1 + c) : (c - c1)) & mask;
                        if (total == 0) return return_arg(in.args[0], false);
                        return h.mk(Op::Add, {in.args[0], h.make_const(total, width)},
                                    width, is_signed);
                    }
                    if (in.op == Op::Add && const_of(in.args[0], c1)) {
                        const uint64_t total = (c1 + c) & mask;
                        if (total == 0) return return_arg(in.args[1], false);
                        return h.mk(Op::Add, {in.args[1], h.make_const(total, width)},
                                    width, is_signed);
                    }
                }
            }
            // Factor a common term: x*a + x*b == x*(a+b), x*a + x == x*(a+1).
            // Sound modulo 2^n, and one expansion of x instead of two.
            for (int k = 0; k < 2; ++k) {
                const Value& mul = node(args[size_t(k)]);
                if (mul.op != Op::Mul || mul.width != width || mul.args.size() != 2) continue;
                uint64_t a = 0;
                ValueId x = kNoValue;
                if (const_of(mul.args[1], a)) x = mul.args[0];
                else if (const_of(mul.args[0], a)) x = mul.args[1];
                else continue;
                const ValueId rest = args[size_t(1 - k)];
                if (rest == x)
                    return h.mk(Op::Mul, {x, h.make_const((a + 1) & mask, width)}, width,
                                is_signed);
                const Value& mul2 = node(rest);
                if (mul2.op == Op::Mul && mul2.width == width && mul2.args.size() == 2) {
                    uint64_t b = 0;
                    ValueId x2 = kNoValue;
                    if (const_of(mul2.args[1], b)) x2 = mul2.args[0];
                    else if (const_of(mul2.args[0], b)) x2 = mul2.args[1];
                    if (x2 == x)
                        return h.mk(Op::Mul, {x, h.make_const((a + b) & mask, width)},
                                    width, is_signed);
                }
            }
            // x + (-y) with no constant involved.
            for (int k = 0; k < 2; ++k) {
                const Value& neg = node(args[size_t(k)]);
                if (neg.op == Op::Neg && neg.width == width && !neg.args.empty())
                    return h.mk(Op::Sub, {args[size_t(1 - k)], neg.args[0]}, width,
                                is_signed);
            }
            break;
        }
        case Op::Sub: {
            if (args.size() != 2) break;
            if (is_const(1, 0)) return return_arg(args[0], false);
            if (args[0] == args[1] && h.pure(args[0])) return zero();
            uint64_t c = 0;
            if (const_of(args[1], c)) {
                // (x + c1) - c2 == x + (c1-c2); (x - c1) - c2 == x - (c1+c2).
                const Value& in = node(args[0]);
                if ((in.op == Op::Add || in.op == Op::Sub) && in.width == width &&
                    in.args.size() == 2) {
                    uint64_t c1 = 0;
                    if (const_of(in.args[1], c1)) {
                        const uint64_t total =
                            (in.op == Op::Add ? (c1 - c) : (0 - c1 - c)) & mask;
                        if (total == 0) return return_arg(in.args[0], false);
                        return h.mk(Op::Add, {in.args[0], h.make_const(total, width)},
                                    width, is_signed);
                    }
                }
            }
            // x - (-y) == x + y; 0 - x == -x.
            const Value& rhs = node(args[1]);
            if (rhs.op == Op::Neg && rhs.width == width && !rhs.args.empty())
                return h.mk(Op::Add, {args[0], rhs.args[0]}, width, is_signed);
            if (is_const(0, 0)) return h.mk(Op::Neg, {args[1]}, width, is_signed);
            // x*a - x*b == x*(a-b); x*a - x == x*(a-1).
            const Value& mul = node(args[0]);
            if (mul.op == Op::Mul && mul.width == width && mul.args.size() == 2) {
                uint64_t a = 0;
                ValueId x = kNoValue;
                if (const_of(mul.args[1], a)) x = mul.args[0];
                else if (const_of(mul.args[0], a)) x = mul.args[1];
                if (x != kNoValue) {
                    if (args[1] == x)
                        return h.mk(Op::Mul, {x, h.make_const((a - 1) & mask, width)},
                                    width, is_signed);
                    const Value& mul2 = node(args[1]);
                    if (mul2.op == Op::Mul && mul2.width == width &&
                        mul2.args.size() == 2) {
                        uint64_t b = 0;
                        ValueId x2 = kNoValue;
                        if (const_of(mul2.args[1], b)) x2 = mul2.args[0];
                        else if (const_of(mul2.args[0], b)) x2 = mul2.args[1];
                        if (x2 == x)
                            return h.mk(Op::Mul, {x, h.make_const((a - b) & mask, width)},
                                        width, is_signed);
                    }
                }
            }
            break;
        }
        case Op::Mul: {
            if (args.size() != 2) break;
            uint64_t c = 0;
            ValueId other = kNoValue;
            if (!const_operand(c, other)) break;
            c &= mask;
            if (c == 1) return return_arg(other, false);
            if (c == 0) {
                if (h.pure(other)) return zero();
                break;
            }
            if (c == mask)  // x * -1 == -x
                return h.mk(Op::Neg, {other}, width, is_signed);
            // (x * c1) * c2 == x * (c1*c2); (x << k) * c == x * (c << k).
            const Value& in = node(other);
            if (in.width == width && in.args.size() == 2) {
                uint64_t c1 = 0;
                if (in.op == Op::Mul) {
                    if (const_of(in.args[1], c1))
                        return h.mk(Op::Mul,
                                    {in.args[0], h.make_const((c1 * c) & mask, width)},
                                    width, is_signed);
                    if (const_of(in.args[0], c1))
                        return h.mk(Op::Mul,
                                    {in.args[1], h.make_const((c1 * c) & mask, width)},
                                    width, is_signed);
                } else if (in.op == Op::Shl && const_of(in.args[1], c1) &&
                           c1 < uint64_t(bits)) {
                    return h.mk(Op::Mul,
                                {in.args[0], h.make_const((c << c1) & mask, width)},
                                width, is_signed);
                }
            }
            break;
        }
        case Op::SDiv:
        case Op::UDiv:
            if (args.size() == 2 && is_const(1, 1)) return return_arg(args[0], op == Op::SDiv);
            break;
        case Op::SMod:
        case Op::UMod:
            if (args.size() == 2 && is_const(1, 1) && h.pure(args[0])) return zero();
            break;
        case Op::And: {
            if (args.size() != 2) break;
            if (args[0] == args[1]) return return_arg(args[0], false);
            uint64_t c = 0;
            ValueId other = kNoValue;
            if (const_operand(c, other)) {
                c &= mask;
                if (c == 0) {
                    if (h.pure(other)) return zero();
                    break;
                }
                if (c == mask) {
                    if (node(other).width == width) return other;
                    return h.mk(Op::Cast, {other}, width, is_signed);
                }
                // (x & c1) & c2 == x & (c1 & c2).
                const Value& in = node(other);
                if (in.op == Op::And && in.width == width && in.args.size() == 2) {
                    uint64_t c1 = 0;
                    if (const_of(in.args[1], c1))
                        return h.mk(Op::And,
                                    {in.args[0], h.make_const(c1 & c, width)}, width,
                                    is_signed);
                    if (const_of(in.args[0], c1))
                        return h.mk(Op::And,
                                    {in.args[1], h.make_const(c1 & c, width)}, width,
                                    is_signed);
                }
            }
            // Absorption: x & (x | y) == x, when y is pure enough to drop.
            for (int k = 0; k < 2; ++k) {
                const Value& orv = node(args[size_t(1 - k)]);
                if (orv.op != Op::Or || orv.width != width || orv.args.size() != 2) continue;
                for (int j = 0; j < 2; ++j)
                    if (orv.args[size_t(j)] == args[size_t(k)] &&
                        h.pure(orv.args[size_t(1 - j)]))
                        return return_arg(args[size_t(k)], false);
            }
            break;
        }
        case Op::Or: {
            if (args.size() != 2) break;
            if (args[0] == args[1]) return return_arg(args[0], false);
            uint64_t c = 0;
            ValueId other = kNoValue;
            if (const_operand(c, other)) {
                c &= mask;
                if (c == 0) {
                    if (node(other).width == width) return other;
                    return h.mk(Op::Cast, {other}, width, is_signed);
                }
                if (c == mask && h.pure(other)) return h.make_const(mask, width);
                const Value& in = node(other);
                if (in.op == Op::Or && in.width == width && in.args.size() == 2) {
                    uint64_t c1 = 0;
                    if (const_of(in.args[1], c1))
                        return h.mk(Op::Or, {in.args[0], h.make_const(c1 | c, width)},
                                    width, is_signed);
                    if (const_of(in.args[0], c1))
                        return h.mk(Op::Or, {in.args[1], h.make_const(c1 | c, width)},
                                    width, is_signed);
                }
            }
            // Absorption: x | (x & y) == x.
            for (int k = 0; k < 2; ++k) {
                const Value& andv = node(args[size_t(1 - k)]);
                if (andv.op != Op::And || andv.width != width || andv.args.size() != 2)
                    continue;
                for (int j = 0; j < 2; ++j)
                    if (andv.args[size_t(j)] == args[size_t(k)] &&
                        h.pure(andv.args[size_t(1 - j)]))
                        return return_arg(args[size_t(k)], false);
            }
            break;
        }
        case Op::Xor: {
            if (args.size() != 2) break;
            if (args[0] == args[1] && h.pure(args[0])) return zero();
            uint64_t c = 0;
            ValueId other = kNoValue;
            if (const_operand(c, other)) {
                c &= mask;
                if (c == 0) {
                    if (node(other).width == width) return other;
                    return h.mk(Op::Cast, {other}, width, is_signed);
                }
                if (c == mask && node(other).width == width)
                    return h.mk(Op::Not, {other}, width, is_signed);
                const Value& in = node(other);
                if (in.op == Op::Xor && in.width == width && in.args.size() == 2) {
                    uint64_t c1 = 0;
                    if (const_of(in.args[1], c1)) {
                        const uint64_t total = (c1 ^ c) & mask;
                        if (total == 0) return return_arg(in.args[0], false);
                        return h.mk(Op::Xor, {in.args[0], h.make_const(total, width)},
                                    width, is_signed);
                    }
                    if (const_of(in.args[0], c1)) {
                        const uint64_t total = (c1 ^ c) & mask;
                        if (total == 0) return return_arg(in.args[1], false);
                        return h.mk(Op::Xor, {in.args[1], h.make_const(total, width)},
                                    width, is_signed);
                    }
                }
            }
            break;
        }
        case Op::Shl:
        case Op::Shr:
        case Op::Sar: {
            if (args.size() != 2) break;
            uint64_t c = 0;
            if (!const_of(args[1], c)) break;
            if (c == 0) {
                if (node(args[0]).width == width) return args[0];
                return h.mk(Op::Cast, {args[0]}, width, is_signed);
            }
            // Shift counts at or past the width: the constant folder has
            // always defined these as 0 (logical) / sign-fill (arithmetic),
            // matching a lifter that already masked the hardware count.
            if (c >= uint64_t(bits)) {
                if (op == Op::Sar)
                    return h.mk(Op::Sar, {args[0], h.make_const(uint64_t(bits - 1), width)},
                                width, is_signed);
                if (h.pure(args[0])) return zero();
                break;
            }
            // (x << k) >> k (logical) keeps the low bits: x & mask(bits-k).
            const Value& in = node(args[0]);
            if (op == Op::Shr && in.op == Op::Shl && in.width == width &&
                in.args.size() == 2) {
                uint64_t k = 0;
                if (const_of(in.args[1], k) && k == c && k > 0)
                    return h.mk(Op::And,
                                {in.args[0],
                                 h.make_const((uint64_t(1) << (bits - int(k))) - 1,
                                              width)},
                                width, is_signed);
            }
            // (x * c) << k == x * (c << k), exact modulo 2^n.
            if (op == Op::Shl && in.op == Op::Mul && in.width == width &&
                in.args.size() == 2) {
                uint64_t c1 = 0;
                if (const_of(in.args[1], c1))
                    return h.mk(Op::Mul,
                                {in.args[0], h.make_const((c1 << c) & mask, width)},
                                width, is_signed);
                if (const_of(in.args[0], c1))
                    return h.mk(Op::Mul,
                                {in.args[1], h.make_const((c1 << c) & mask, width)},
                                width, is_signed);
            }
            break;
        }
        case Op::Neg: {
            if (args.size() != 1) break;
            const Value& in = node(args[0]);
            if (in.op == Op::Neg && in.width == width && !in.args.empty())
                return return_arg(in.args[0], false);
            // -(x - c) == c - x is left alone (readability); -(c - x) == x - c.
            if (in.op == Op::Sub && in.width == width && in.args.size() == 2) {
                uint64_t c = 0;
                if (const_of(in.args[0], c))
                    return h.mk(Op::Sub, {in.args[1], h.make_const(c, width)}, width,
                                is_signed);
            }
            break;
        }
        case Op::Not: {
            if (args.size() != 1) break;
            const Value& in = node(args[0]);
            if (in.op == Op::Not && in.width == width && !in.args.empty())
                return return_arg(in.args[0], false);
            break;
        }
        case Op::Eq:
        case Op::Ne:
        case Op::Lt:
        case Op::Le:
        case Op::Gt:
        case Op::Ge:
        case Op::ULt:
        case Op::ULe:
        case Op::UGt:
        case Op::UGe: {
            if (args.size() != 2) break;
            if (args[0] == args[1] && h.pure(args[0])) {
                const bool reflexive =
                    op == Op::Eq || op == Op::Le || op == Op::Ge || op == Op::ULe ||
                    op == Op::UGe;
                return reflexive ? one() : zero();
            }
            // Bounds that hold for every value of this width. The compared
            // value must actually be this width, or its range is wider.
            uint64_t c = 0;
            if (const_of(args[1], c) && c <= mask && node(args[0]).width == width &&
                h.pure(args[0])) {
                const int64_t sc = sign_extend(c, width);
                const int64_t smin = width >= 8 ? std::numeric_limits<int64_t>::min()
                                                : -(int64_t(1) << (bits - 1));
                const int64_t smax = width >= 8 ? std::numeric_limits<int64_t>::max()
                                                : (int64_t(1) << (bits - 1)) - 1;
                std::optional<bool> known;
                if (op == Op::ULt && c == 0) known = false;
                if (op == Op::UGe && c == 0) known = true;
                if (op == Op::ULe && c == mask) known = true;
                if (op == Op::UGt && c == mask) known = false;
                if (op == Op::Lt && sc == smin) known = false;
                if (op == Op::Ge && sc == smin) known = true;
                if (op == Op::Gt && sc == smax) known = false;
                if (op == Op::Le && sc == smax) known = true;
                if (known) return *known ? one() : zero();
            }
            break;
        }
        case Op::Select: {
            if (args.size() != 3) break;
            uint64_t c = 0;
            if (const_of(args[0], c))
                return return_arg(c != 0 ? args[1] : args[2], is_signed);
            if (args[1] == args[2] && h.pure(args[0]))
                return return_arg(args[1], is_signed);
            break;
        }
        default: break;
    }
    return std::nullopt;
}

// Constant folding for a node whose operands are all constants. Returns
// kNoValue when the operation must stay (division by zero, unknown op).
ValueId fold_constants(const SsaFunction& fn, Op op, const std::vector<ValueId>& args,
                       uint8_t width, bool is_signed,
                       const std::function<ValueId(uint64_t, uint8_t)>& make_const) {
    if (args.empty()) return kNoValue;
    for (ValueId a : args)
        if (a == kNoValue || size_t(a) >= fn.values.size() ||
            fn.values[a].op != Op::Const)
            return kNoValue;
    const uint64_t m = width_mask(width);
    auto c = [&](size_t i) { return fn.values[args[i]].imm & m; };
    auto out = [&](uint64_t v) { return make_const(v & m, width); };
    switch (op) {
        case Op::Copy: return out(c(0));
        case Op::Cast: {
            const Value& src = fn.values[args[0]];
            uint64_t v = src.imm & width_mask(src.width);
            if (is_signed && src.width < width)
                v = uint64_t(sign_extend(v, src.width));
            return out(v);
        }
        case Op::Select:
            return out((fn.values[args[0]].imm &
                        width_mask(fn.values[args[0]].width)) != 0
                           ? c(1)
                           : c(2));
        case Op::Add: return out(c(0) + c(1));
        case Op::Sub: return out(c(0) - c(1));
        case Op::Mul: return out(c(0) * c(1));
        case Op::And: return out(c(0) & c(1));
        case Op::Or: return out(c(0) | c(1));
        case Op::Xor: return out(c(0) ^ c(1));
        case Op::Shl:
        case Op::Shr:
        case Op::Sar: {
            const uint64_t amount =
                fn.values[args[1]].imm & width_mask(fn.values[args[1]].width);
            if (amount >= uint64_t(width * 8)) {
                if (op == Op::Sar) return out(sign_extend(c(0), width) < 0 ? m : 0);
                return out(0);
            }
            if (op == Op::Shl) return out(c(0) << amount);
            if (op == Op::Shr) return out(c(0) >> amount);
            return out(uint64_t(sign_extend(c(0), width) >> amount));
        }
        case Op::Not: return out(~c(0));
        case Op::Neg: return out(~c(0) + 1);
        case Op::SDiv:
        case Op::SMod: {
            const int64_t a = sign_extend(c(0), width), b = sign_extend(c(1), width);
            if (b == 0) return kNoValue;
            // INT_MIN / -1 wraps in the machine; in C++ it is UB, so fold it
            // to the wrapped result explicitly.
            if (a == std::numeric_limits<int64_t>::min() && b == -1)
                return out(op == Op::SDiv ? uint64_t(a) : 0);
            return out(uint64_t(op == Op::SDiv ? (a / b) : (a % b)));
        }
        case Op::UDiv:
        case Op::UMod: {
            if (c(1) == 0) return kNoValue;
            return out(op == Op::UDiv ? (c(0) / c(1)) : (c(0) % c(1)));
        }
        case Op::Eq: return out(c(0) == c(1) ? 1 : 0);
        case Op::Ne: return out(c(0) != c(1) ? 1 : 0);
        case Op::Lt:
            return out(sign_extend(c(0), width) < sign_extend(c(1), width) ? 1 : 0);
        case Op::Le:
            return out(sign_extend(c(0), width) <= sign_extend(c(1), width) ? 1 : 0);
        case Op::Gt:
            return out(sign_extend(c(0), width) > sign_extend(c(1), width) ? 1 : 0);
        case Op::Ge:
            return out(sign_extend(c(0), width) >= sign_extend(c(1), width) ? 1 : 0);
        case Op::ULt: return out(c(0) < c(1) ? 1 : 0);
        case Op::ULe: return out(c(0) <= c(1) ? 1 : 0);
        case Op::UGt: return out(c(0) > c(1) ? 1 : 0);
        case Op::UGe: return out(c(0) >= c(1) ? 1 : 0);
        default: return kNoValue;
    }
}

class SsaBuilder {
public:
    SsaBuilder(const RawFunction& raw, DiagnosticSink& diag) : raw_(raw), diag_(diag) {}

    std::unique_ptr<SsaFunction> run();

private:
    ValueId make_const(uint64_t v, uint8_t width) {
        Value val;
        val.op = Op::Const;
        val.width = width;
        val.imm = v & width_mask(width);
        return fn_->add_value(std::move(val));
    }
    ValueId mk(Op op, std::vector<ValueId> args, uint8_t width, bool is_signed = false,
               uint64_t extra = 0);
    ExprInfo info_of(ValueId id) { return expr_info(*fn_, id, info_memo_); }
    // Park a large/shared expression in a synthetic spill slot at its
    // definition point and return a load of that slot (a leaf), so code
    // generation writes the expression once instead of re-expanding the
    // shared DAG at every use. See the definition for why the slot is a
    // Store/Load pair rather than a Def.
    ValueId spill_value(ValueId value, uint8_t width);

    uint32_t var_for(const Location& loc);
    ValueId live_in(uint32_t var);
    // `snapshot` is set when the resolved value flows into a computed value
    // that may be read after intervening stores/calls: a coalesced stack
    // slot read is then parked in a fresh temp at the read point instead of
    // being re-loaded wherever the expression is later expanded.
    ValueId resolve(const Operand& op, bool snapshot = false);
    void plan_frame_object();
    bool coalesced(const Location& loc) const {
        return frame_object_ && loc.kind == Location::Kind::Stack &&
               loc.stack_off >= frame_base_ && loc.stack_off < frame_top_;
    }
    ValueId frame_addr(int64_t off);
    ValueId frame_load(int64_t off, uint8_t width);
    uint32_t fresh_temp(uint8_t width);
    void emit_slot_store(SsaBlock& sb, int64_t off, ValueId value, uint8_t width);
    void collect_defs();
    void compute_dominance_frontiers();
    void place_phis();
    void rename(uint32_t block);
    void materialise_phis();
    void resolve_params();
    void fill_switch_terminators();

    const RawFunction& raw_;
    DiagnosticSink& diag_;
    std::unique_ptr<SsaFunction> fn_;
    std::map<LocKey, uint32_t> loc_to_var_;
    std::vector<std::set<uint32_t>> defs_;        // per var: defining blocks
    std::vector<std::vector<uint32_t>> df_;       // per block: dominance frontier
    std::vector<std::vector<uint32_t>> dom_children_;
    std::vector<std::vector<uint32_t>> phis_;     // per block: var ids needing a phi
    std::vector<std::pair<uint32_t, ValueId>> phi_values_;  // (var, value) per block
    std::map<uint32_t, std::vector<std::pair<uint32_t, ValueId>>> block_phis_;
    std::vector<ValueId> current_;
    std::vector<bool> defined_any_;
    std::vector<bool> live_in_used_;
    std::vector<uint32_t> dom_tree_order_;
    std::map<uint64_t, uint32_t> start_to_block_;   // block entry address -> block id
    // Frame-object materialisation (plan_frame_object): when the address of
    // any local slot escapes, the whole local frame from the lowest escaped
    // address up to the incoming-argument area is one byte object, and every
    // direct slot access inside it is a memory access. Scalar SSA variables
    // for those slots would neither alias pointer writes (a callee filling
    // `buf[48]` through &buf) nor give the object its extent (declaring
    // `uint64_t buf` for a 48-byte buffer corrupts the reconstructed frame).
    bool frame_object_ = false;
    int64_t frame_base_ = 0;   // lowest escaped stack offset
    int64_t frame_top_ = 0;    // first incoming stack argument offset
    int64_t frame_extent_ = 0;
    uint32_t frame_var_ = 0;
    SsaBlock* cur_block_ = nullptr;
    uint32_t cur_block_id_ = 0;
    uint32_t snapshot_temp_ = 1u << 20;
    // Expression sharing/materialisation state. info_memo_ is valid for the
    // whole build because value nodes are immutable once created.
    std::unordered_map<ValueId, ExprInfo> info_memo_;
    struct CseEntry {
        ValueId id = kNoValue;
        uint32_t block = 0;
        bool spilled = false;  // id reads a spill slot written in `block`
    };
    std::map<std::vector<uint64_t>, CseEntry> cse_;
    // Value -> variable of its first Def, for snapshot-temp cloning in
    // rename (see there for why the first binding's storage matters).
    std::unordered_map<ValueId, uint32_t> bound_var_;
    int spill_count_ = 0;
    // Expanded-node bound for one expression; past it the expression
    // becomes a variable. 40 nodes is roughly a 300-character line: below
    // that inlining reads better, above it a named temporary does, and the
    // bound is what makes total output linear in the DAG size.
    // BINORYX_EXPR_SPILL_NODES overrides it (0 disables spilling, for
    // before/after measurement; the depth bound still applies).
    uint32_t spill_nodes_ = [] {
        const char* e = binoryx_env::get("BINORYX_EXPR_SPILL_NODES");
        if (!e) return 40u;
        const long v = std::strtol(e, nullptr, 10);
        return v <= 0 ? UINT32_MAX : uint32_t(v);
    }();
    static constexpr uint32_t kSpillDepth = 24;
};

// Park `value` in a synthetic spill slot in the current block and return a
// load of the slot.
//
// The slot is a stack variable at an offset far below any real frame slot
// or lifter parking slot (-50,000,000 downwards; lifters park at
// -100,000/-200,000, x86-32 at -1,000,000), written by a Store to its
// address and read by a Load from its address. That form is deliberate:
// code generation renders a store to `&slot` as `slot = expr;` and a load
// from `&slot` as `slot`, i.e. exactly a materialised temporary, whereas a
// plain Def of a pure value is inlined away at the use site by design
// (that inlining is the blow-up being bounded). Evaluating the expression
// here, at the instruction that produced it, is also the faithful point:
// its operands (register cells, loads) still hold what they held then,
// which a re-expansion at a later use site cannot promise.
//
// Each spill gets its own slot: slots are never reused, so a later spill
// cannot overwrite a value an earlier use still reads, and no liveness
// analysis is needed to prove reuse safe.
ValueId SsaBuilder::spill_value(ValueId value, uint8_t width) {
    const uint8_t w = width ? width : 8;
    const int64_t off = -50000000ll - int64_t(spill_count_++) * 8;
    const uint32_t var = var_for(Location::stack_loc(off, w));
    fn_->vars[var].snapshot = true;  // synthetic parking slot, not a frame local
    fn_->vars[var].width = w;

    Value addr;
    addr.op = Op::AddrOf;
    addr.width = 8;
    addr.extra = uint64_t(off);
    const ValueId addr_id = fn_->add_value(std::move(addr));

    SsaStmt store;
    store.kind = SsaStmt::Kind::Store;
    store.addr = addr_id;
    store.value = value;
    store.width = w;
    cur_block_->stmts.push_back(store);

    Value load;
    load.op = Op::Load;
    load.width = w;
    load.extra = 1;  // parked at the definition point, like a frame load
    load.args = {addr_id};
    const ValueId load_id = fn_->add_value(std::move(load));
    ++fn_->materialised_expressions;
    return load_id;
}

ValueId SsaBuilder::mk(Op op, std::vector<ValueId> args, uint8_t width, bool is_signed,
                       uint64_t extra) {
    // Constant folding, then algebraic identities. Both may recurse into
    // mk() for a smaller expression; every rule strictly shrinks the
    // expression or merges constants, so recursion terminates.
    const SimplifyHooks hooks{
        [this](uint64_t v, uint8_t w) { return make_const(v, w); },
        [this](Op o, std::vector<ValueId> a, uint8_t w, bool s) {
            return mk(o, std::move(a), w, s);
        },
        [this](ValueId id) { return info_of(id).pure; },
    };
    if (ValueId folded = fold_constants(*fn_, op, args, width, is_signed,
                                        hooks.make_const);
        folded != kNoValue)
        return folded;
    if (auto simplified = algebraic_simplify(*fn_, op, args, width, is_signed, hooks))
        return *simplified;

    // Common-subexpression sharing: an identical pure expression over the
    // same SSA operands is the same value, so reuse the node. A spilled
    // result may only be reused in the block that wrote its slot — another
    // block may not be dominated by that block, and reading the slot there
    // would read it uninitialised. An unspilled node is safe to share
    // across blocks: its operands are SSA values available wherever the
    // identical expression was rebuilt.
    // Sharing is only sound for a pure expression: an identical
    // `n * fact(n-1)` rebuilt in another block is a second call in the
    // original, and handing back the first node would either drop it or
    // (when codegen re-expands) run it at every use.
    bool args_pure = true;
    for (ValueId a : args)
        if (!info_of(a).pure) args_pure = false;
    const bool shareable = args_pure && !expr_is_leaf(op) && op != Op::Load &&
                           op != Op::Call && op != Op::Intrinsic;
    std::vector<uint64_t> key;
    if (shareable) {
        key.reserve(args.size() + 4);
        key.push_back(uint64_t(op));
        key.push_back(width);
        key.push_back(is_signed ? 1 : 0);
        key.push_back(extra);
        for (ValueId a : args) key.push_back(a);
        auto it = cse_.find(key);
        if (it != cse_.end() && (!it->second.spilled || it->second.block == cur_block_id_))
            return it->second.id;
    }

    Value v;
    v.op = op;
    v.width = width;
    v.is_signed = is_signed;
    v.extra = extra;
    v.args = args;
    const ValueId id = fn_->add_value(std::move(v));

    // Materialise past the size/depth bound. Only inside a block being
    // renamed (the definition point must be a real program point) and only
    // at a width a C variable can hold.
    const ExprInfo info = info_of(id);
    if (cur_block_ && width >= 1 && width <= 8 &&
        (info.size > spill_nodes_ || info.depth > kSpillDepth)) {
        const ValueId load = spill_value(id, width);
        if (shareable) cse_[key] = CseEntry{load, cur_block_id_, true};
        return load;
    }
    if (shareable) cse_[key] = CseEntry{id, cur_block_id_, false};
    return id;
}

uint32_t SsaBuilder::var_for(const Location& loc) {
    LocKey k = key_of(loc);
    auto it = loc_to_var_.find(k);
    if (it != loc_to_var_.end()) {
        Var& v = fn_->vars[it->second];
        if (loc.width > v.width) v.width = loc.width;
        return it->second;
    }
    Var v;
    switch (loc.kind) {
        case Location::Kind::Reg:
            v.storage = Var::Storage::Register;
            v.reg_cell = loc.reg.id;
            v.width = 8;
            v.name = std::string("reg_") + arch_info(raw_.arch).reg_name(loc.reg.id);
            break;
        case Location::Kind::Temp:
            v.storage = Var::Storage::Temp;
            v.width = loc.width;
            v.name = "t" + std::to_string(loc.temp);
            break;
        case Location::Kind::Stack:
            v.storage = Var::Storage::Stack;
            v.stack_off = loc.stack_off;
            v.width = loc.width;
            v.name = "local";
            break;
        case Location::Kind::Global:
            v.storage = Var::Storage::Global;
            v.global_addr = loc.addr;
            v.width = loc.width;
            v.name = "g";
            break;
        default:
            v.storage = Var::Storage::Temp;
            v.width = loc.width;
            v.name = "t";
            break;
    }
    uint32_t id = fn_->add_var(std::move(v));
    loc_to_var_[k] = id;
    if (defs_.size() < fn_->vars.size()) defs_.resize(fn_->vars.size());
    if (current_.size() < fn_->vars.size()) current_.resize(fn_->vars.size(), kNoValue);
    if (defined_any_.size() < fn_->vars.size()) defined_any_.resize(fn_->vars.size(), false);
    if (live_in_used_.size() < fn_->vars.size()) live_in_used_.resize(fn_->vars.size(), false);
    return id;
}

ValueId SsaBuilder::live_in(uint32_t var) {
    Value v;
    v.op = Op::Var;
    v.width = fn_->vars[var].width;
    v.extra = var;
    return fn_->add_value(std::move(v));
}

void SsaBuilder::plan_frame_object() {
    const int64_t arg_base = arch_info(raw_.arch).stack_arg_base;
    bool any = false;
    int64_t lowest = 0;
    for (const auto& rb : raw_.blocks) {
        for (const auto& st : rb.stmts) {
            if (st.kind != RawStmt::Kind::Compute || st.op != Op::AddrOf) continue;
            const int64_t off = int64_t(st.imm);
            // Synthetic parking slots (varargs save area, switch snapshots)
            // live at offsets <= -100000 by construction in the x86-64
            // lifter; they are not frame objects. Incoming stack arguments
            // (>= arg_base) keep their parameter variables.
            if (off <= -90000 || off >= arg_base) continue;
            if (!any || off < lowest) lowest = off;
            any = true;
        }
    }
    // Overlapping direct accesses are the other evidence for a frame
    // object: a struct returned in rax is stored as two 4-byte fields and
    // loaded back as one 8-byte value (`mov -8(%rbp),%rax` over p.x/p.y).
    // Exact-offset SSA slots cannot represent that load — it resolves to
    // the low field alone — so the slots have to be memory. A read that no
    // single defining access covers, but that overlaps one, is the trigger;
    // a narrower read of a wider spill is covered and stays scalar.
    {
        std::vector<std::pair<int64_t, int64_t>> defines, reads;
        int64_t min_access = 0;
        bool have_access = false;
        auto note = [&](const Location& loc, bool is_def) {
            if (loc.kind != Location::Kind::Stack) return;
            if (loc.stack_off <= -90000 || loc.stack_off >= arg_base) return;
            (is_def ? defines : reads)
                .emplace_back(loc.stack_off, loc.stack_off + loc.width);
            if (!have_access || loc.stack_off < min_access) min_access = loc.stack_off;
            have_access = true;
        };
        for (const auto& rb : raw_.blocks) {
            for (const auto& st : rb.stmts) {
                note(st.dst, true);
                note(st.store_addr, false);
                for (const auto& src : st.srcs)
                    if (!src.is_imm) note(src.loc, false);
            }
            note(rb.cond, false);
            note(rb.switch_value, false);
        }
        bool overlap = false;
        for (const auto& r : reads) {
            bool covered = false, touches = false;
            for (const auto& d : defines) {
                if (d.first <= r.first && d.second >= r.second) covered = true;
                if (d.first < r.second && r.first < d.second) touches = true;
            }
            if (touches && !covered) overlap = true;
        }
        if (overlap && have_access) {
            if (!any || min_access < lowest) lowest = min_access;
            any = true;
        }
    }
    if (!any) return;
    const int64_t extent = arg_base - lowest;
    if (extent <= 0 || extent > (int64_t(1) << 20)) return;
    frame_object_ = true;
    frame_base_ = lowest;
    frame_top_ = arg_base;
    frame_extent_ = extent;
    // A direct slot access near the top may be wider than the remaining
    // extent (a slot overlapping the return-address area); the object must
    // cover the whole access or the reconstructed load reads past it.
    auto cover = [&](const Location& loc) {
        if (loc.kind != Location::Kind::Stack) return;
        if (loc.stack_off < frame_base_ || loc.stack_off >= frame_top_) return;
        const int64_t end = loc.stack_off + loc.width - frame_base_;
        if (end > frame_extent_) frame_extent_ = end;
    };
    for (const auto& rb : raw_.blocks) {
        for (const auto& st : rb.stmts) {
            cover(st.dst);
            cover(st.store_addr);
            for (const auto& s : st.srcs)
                if (!s.is_imm) cover(s.loc);
        }
        cover(rb.cond);
        cover(rb.switch_value);
    }
    frame_var_ = var_for(Location::stack_loc(frame_base_, 1));
    Var& v = fn_->vars[frame_var_];
    v.width = 1;
    v.extent = frame_extent_;
}

ValueId SsaBuilder::frame_addr(int64_t off) {
    Value val;
    val.op = Op::AddrOf;
    val.width = 8;
    val.extra = uint64_t(frame_base_);
    ValueId base = fn_->add_value(std::move(val));
    if (off == frame_base_) return base;
    return mk(Op::Add, {base, make_const(uint64_t(off - frame_base_), 8)}, 8);
}

ValueId SsaBuilder::frame_load(int64_t off, uint8_t width) {
    Value val;
    val.op = Op::Load;
    val.width = width ? width : 8;
    // extra=1 marks a frame-object load: codegen materialises it into its
    // snapshot temp at the read point rather than re-loading later.
    val.extra = 1;
    val.args = {frame_addr(off)};
    return fn_->add_value(std::move(val));
}

uint32_t SsaBuilder::fresh_temp(uint8_t width) {
    const uint32_t id = var_for(Location::temp_loc(snapshot_temp_++, width ? width : 8));
    fn_->vars[id].snapshot = true;
    return id;
}

void SsaBuilder::emit_slot_store(SsaBlock& sb, int64_t off, ValueId value, uint8_t width) {
    // A side-effecting value stored to a slot may also be bound to a
    // register by a second defining statement; parking it in a fresh temp
    // first keeps the call/load from being emitted twice.
    const Op op = fn_->values[value].op;
    if (op == Op::Load) fn_->values[value].extra = 1;  // park: materialise at this point
    if (op == Op::Call || op == Op::Load || op == Op::Intrinsic) {
        const uint32_t temp = fresh_temp(fn_->values[value].width);
        SsaStmt def;
        def.kind = SsaStmt::Kind::Def;
        def.var = temp;
        def.value = value;
        def.width = fn_->values[value].width;
        sb.stmts.push_back(def);
        value = live_in(temp);
    }
    SsaStmt st;
    st.kind = SsaStmt::Kind::Store;
    st.addr = frame_addr(off);
    st.value = value;
    st.width = width ? width : 8;
    sb.stmts.push_back(st);
}

ValueId SsaBuilder::resolve(const Operand& op, bool snapshot) {
    if (op.is_imm) return make_const(op.imm, op.width);
    if (coalesced(op.loc)) {
        ValueId load = frame_load(op.loc.stack_off, op.width);
        if (!snapshot || !cur_block_) return load;
        const uint32_t temp = fresh_temp(op.width);
        SsaStmt def;
        def.kind = SsaStmt::Kind::Def;
        def.var = temp;
        def.value = load;
        def.width = op.width;
        cur_block_->stmts.push_back(def);
        return live_in(temp);
    }
    const LocKey k = key_of(op.loc);
    auto it = loc_to_var_.find(k);
    if (it == loc_to_var_.end()) {
        // A location that is never written: allocate a variable so it stays
        // visible in the output instead of silently disappearing.
        uint32_t var = var_for(op.loc);
        ValueId v = live_in(var);
        current_[var] = v;
        if (live_in_used_.size() > var) live_in_used_[var] = true;
        return v;
    }
    const uint32_t var = it->second;
    ValueId v = (var < current_.size() && current_[var] != kNoValue) ? current_[var]
                                                                    : kNoValue;
    if (v == kNoValue) {
        v = live_in(var);
        if (var < current_.size()) current_[var] = v;
        if (live_in_used_.size() > var) live_in_used_[var] = true;
    }
    // A narrow read of a wider slot keeps only the low bytes: `movzwl
    // -4(%rbp),%eax` reads two bytes of a four-byte local, and dropping that
    // truncation would carry the whole value into the result.
    const uint8_t have = fn_->values[v].width;
    if (op.width && have > op.width) return mk(Op::Cast, {v}, op.width, false);
    return v;
}

void SsaBuilder::collect_defs() {
    for (const auto& rb : raw_.blocks) {
        for (const auto& st : rb.stmts) {
            Location dst;
            bool has_dst = false;
            switch (st.kind) {
                case RawStmt::Kind::Compute:
                case RawStmt::Kind::Load:
                case RawStmt::Kind::Call:
                    dst = st.dst;
                    has_dst = dst.valid();
                    break;
                default: break;
            }
            if (!has_dst) continue;
            if (coalesced(dst)) continue;  // memory, not an SSA variable
            uint32_t var = var_for(dst);
            defs_.resize(fn_->vars.size());
            defs_[var].insert(rb.id);
        }
    }
    defs_.resize(fn_->vars.size());
    // A register/stack cell that is read and written somewhere has an
    // implicit live-in definition at entry. Without it, a cell written in
    // exactly one block inside a loop (`add $-2,%edi; jne loop` after the
    // parameter arrived in edi) gets no phi at the loop header, and every
    // read in the loop resolves to the parameter snapshot forever.
    if (!raw_.blocks.empty()) {
        std::set<uint32_t> read_vars;
        auto note_read = [&](const Operand& op) {
            if (op.is_imm || !op.loc.valid() || coalesced(op.loc)) return;
            if (op.loc.kind != Location::Kind::Reg &&
                op.loc.kind != Location::Kind::Stack)
                return;
            read_vars.insert(var_for(op.loc));
        };
        for (const auto& rb : raw_.blocks) {
            for (const auto& st : rb.stmts) {
                for (const auto& s : st.srcs) note_read(s);
                if (st.store_addr.valid()) {
                    Operand a;
                    a.loc = st.store_addr;
                    note_read(a);
                }
            }
            if (rb.cond.valid()) {
                Operand a;
                a.loc = rb.cond;
                note_read(a);
            }
            if (rb.switch_value.valid()) {
                Operand a;
                a.loc = rb.switch_value;
                note_read(a);
            }
        }
        defs_.resize(fn_->vars.size());
        for (uint32_t var : read_vars)
            if (var < defs_.size() && !defs_[var].empty())
                defs_[var].insert(raw_.blocks[0].id);
    }
    current_.assign(fn_->vars.size(), kNoValue);
    defined_any_.assign(fn_->vars.size(), false);
    live_in_used_.assign(fn_->vars.size(), false);
}

void SsaBuilder::compute_dominance_frontiers() {
    const size_t n = fn_->blocks.size();
    df_.assign(n, {});
    dom_children_.assign(n, {});
    for (size_t b = 1; b < n; ++b) {
        int32_t id = fn_->cfg.idom[b];
        if (id >= 0) dom_children_[size_t(id)].push_back(uint32_t(b));
    }
    // Dominance frontiers by the standard runner algorithm (Cooper et al.):
    // for every join block, walk each predecessor up the dominator tree to
    // the join's immediate dominator, adding the join to every frontier on
    // the way. The previous propagation excluded `y == b`, which dropped a
    // loop header from its own frontier: a register defined in the header
    // block itself (`lsl x0, x0, #1` at the head of the loop) got no phi
    // there, so every read in the loop resolved to the pre-loop snapshot
    // and the reconstructed loop recomputed from the entry value forever
    // (`mat82 = seed << 1` instead of doubling the loop-carried value).
    for (size_t b = 0; b < n; ++b) {
        if (fn_->blocks[b].preds.size() < 2) continue;
        const int32_t stop = (b < fn_->cfg.idom.size()) ? fn_->cfg.idom[b] : -1;
        for (uint32_t p : fn_->blocks[b].preds) {
            int32_t runner = int32_t(p);
            // Bounded walk: the dominator tree is acyclic, but a malformed
            // idom chain must not hang the builder.
            for (size_t steps = 0; runner >= 0 && runner != stop && steps <= n;
                 ++steps) {
                auto& frontier = df_[size_t(runner)];
                if (std::find(frontier.begin(), frontier.end(), uint32_t(b)) ==
                    frontier.end())
                    frontier.push_back(uint32_t(b));
                if (size_t(runner) >= fn_->cfg.idom.size()) break;
                const int32_t next = fn_->cfg.idom[size_t(runner)];
                if (next == runner) break;
                runner = next;
            }
        }
    }
}

void SsaBuilder::place_phis() {
    phis_.assign(fn_->blocks.size(), {});
    for (size_t var = 0; var < fn_->vars.size(); ++var) {
        if (binoryx_env::get("BINORYX_DEBUG_PHI") && defs_[var].size() >= 2) {
            fprintf(stderr, "phi candidate var=%s storage=%d blocks=", fn_->vars[var].name.c_str(),
                    int(fn_->vars[var].storage));
            for (uint32_t bb : defs_[var]) fprintf(stderr, "%u ", bb);
            fprintf(stderr, "\n");
        }
        if (defs_[var].size() < 2) continue;
        std::vector<uint32_t> work(defs_[var].begin(), defs_[var].end());
        std::set<uint32_t> placed;
        std::set<uint32_t> queued(work.begin(), work.end());
        while (!work.empty()) {
            uint32_t b = work.back();
            work.pop_back();
            for (uint32_t y : df_[b]) {
                if (!placed.insert(y).second) continue;
                phis_[y].push_back(uint32_t(var));
                if (!queued.insert(y).second) continue;
                work.push_back(y);
            }
        }
    }
}

void SsaBuilder::materialise_phis() {
    // Phi values must exist before any block is renamed: a predecessor fills
    // the incoming values, and predecessors are renamed first.
    for (size_t b = 0; b < phis_.size(); ++b) {
        for (uint32_t var : phis_[b]) {
            Value v;
            v.op = Op::Phi;
            v.width = fn_->vars[var].width;
            v.extra = var;
            v.args.assign(fn_->blocks[b].preds.size(), kNoValue);
            ValueId id = fn_->add_value(std::move(v));
            SsaStmt st;
            st.kind = SsaStmt::Kind::Phi;
            st.var = var;
            st.value = id;
            st.width = fn_->vars[var].width;
            fn_->blocks[b].stmts.push_back(st);
        }
    }
}

void SsaBuilder::rename(uint32_t block) {
    SsaBlock& sb = fn_->blocks[block];
    cur_block_ = &sb;
    cur_block_id_ = block;
    // Every variable this subtree renames has to be restored when the walk
    // leaves it, or a value defined in one branch leaks into its siblings.
    std::vector<std::pair<uint32_t, ValueId>> saved;
    std::set<uint32_t> saved_vars;
    auto remember = [&](uint32_t var) {
        if (saved_vars.insert(var).second) saved.emplace_back(var, current_[var]);
    };

    // Phi nodes were materialised before renaming; bind them here.
    for (const auto& st : sb.stmts) {
        if (st.kind != SsaStmt::Kind::Phi) continue;
        remember(st.var);
        current_[st.var] = st.value;
    }

    const RawBlock& raw_block = raw_.blocks[block];
    for (const auto& rs : raw_block.stmts) {
        switch (rs.kind) {
            case RawStmt::Kind::Compute: {
                std::vector<ValueId> args;
                args.reserve(rs.srcs.size());
                for (const auto& s : rs.srcs) args.push_back(resolve(s, true));
                ValueId v;
                if (rs.op == Op::AddrOf) {
                    const int64_t off = int64_t(rs.imm);
                    if (frame_object_ && off >= frame_base_ && off < frame_top_) {
                        v = frame_addr(off);
                    } else {
                        Value val;
                        val.op = Op::AddrOf;
                        val.width = rs.width;
                        val.extra = rs.imm;
                        v = fn_->add_value(std::move(val));
                        // Make sure the referenced stack slot has a variable.
                        var_for(Location::stack_loc(off, rs.width));
                        defs_.resize(fn_->vars.size());
                        current_.resize(fn_->vars.size(), kNoValue);
                        defined_any_.resize(fn_->vars.size(), false);
                    }
                } else {
                    v = mk(rs.op, args, rs.width, rs.is_signed, rs.imm);
                }
                if (coalesced(rs.dst)) {
                    emit_slot_store(sb, rs.dst.stack_off, v, rs.width);
                    break;
                }
                // A snapshot temp binding a pure non-leaf value that an
                // earlier temp already bound is a copy taken here: identity
                // folding (Copy/Cast/x+0) hands back the original node, so
                // later reads of this temp resolve to that node and code
                // generation re-expands its expression at the use site,
                // after the register cells it names have been reassigned.
                // Clone the node for this Def — same operands, distinct
                // identity — so the snapshot has a defining site of its own
                // and stale-read materialisation can pin it in the temp.
                // Only when the first binding was itself a temp: cloning a
                // value first bound to a register/stack cell splits a
                // loop-carried update into two identities that are
                // materialised and edge-copied separately, so the update
                // ran twice per iteration (fx_double_until doubled twice,
                // measured). Side-effecting values are never cloned: a
                // second identity could run a call/load twice. The clone
                // is not entered in the CSE map, so a later identical
                // computation still shares the original.
                if (rs.dst.kind == Location::Kind::Temp) {
                    auto bound = bound_var_.find(v);
                    if (bound != bound_var_.end() &&
                        bound->second < fn_->vars.size() &&
                        fn_->vars[bound->second].storage ==
                            Var::Storage::Temp &&
                        !expr_is_leaf(fn_->values[v].op) &&
                        fn_->values[v].width == rs.width && info_of(v).pure) {
                        const Value clone = fn_->values[v];
                        v = fn_->add_value(clone);
                    }
                }
                uint32_t var = var_for(rs.dst);
                bound_var_.emplace(v, var);
                current_.resize(fn_->vars.size(), kNoValue);
                defined_any_.resize(fn_->vars.size(), false);
                remember(var);
                current_[var] = v;
                defined_any_[var] = true;
                SsaStmt st;
                st.kind = SsaStmt::Kind::Def;
                st.var = var;
                st.value = v;
                st.width = rs.width;
                sb.stmts.push_back(st);
                break;
            }
            case RawStmt::Kind::Load: {
                std::vector<ValueId> args;
                for (const auto& s : rs.srcs) args.push_back(resolve(s, true));
                Value val;
                val.op = Op::Load;
                val.width = rs.width;
                val.args = args;
                ValueId v = fn_->add_value(std::move(val));
                if (coalesced(rs.dst)) {
                    emit_slot_store(sb, rs.dst.stack_off, v, rs.width);
                    break;
                }
                uint32_t var = var_for(rs.dst);
                current_.resize(fn_->vars.size(), kNoValue);
                remember(var);
                current_[var] = v;
                defined_any_[var] = true;
                SsaStmt st;
                st.kind = SsaStmt::Kind::Def;
                st.var = var;
                st.value = v;
                st.width = rs.width;
                sb.stmts.push_back(st);
                break;
            }
            case RawStmt::Kind::Store: {
                SsaStmt st;
                st.kind = SsaStmt::Kind::Store;
                st.addr = resolve(Operand::make_loc(rs.store_addr));
                st.value = resolve(rs.srcs.empty() ? Operand::make_imm(0, rs.width) : rs.srcs[0]);
                st.width = rs.width;
                sb.stmts.push_back(st);
                break;
            }
            case RawStmt::Kind::Call: {
                Value val;
                val.op = Op::Call;
                val.width = 8;
                val.extra = rs.callee_addr;
                // A call the lifter named itself (an instruction-level helper)
                // has no address to resolve: keep the name it carries.
                if (rs.has_callee && !rs.callee.empty()) val.name = rs.callee;
                if (rs.is_indirect_call) val.target = resolve(Operand::make_loc(rs.store_addr));
                for (const auto& s : rs.srcs) val.args.push_back(resolve(s));
                ValueId v = fn_->add_value(std::move(val));
                if (rs.dst.valid() && coalesced(rs.dst)) {
                    emit_slot_store(sb, rs.dst.stack_off, v, 8);
                } else if (rs.dst.valid()) {
                    uint32_t var = var_for(rs.dst);
                    current_.resize(fn_->vars.size(), kNoValue);
                    remember(var);
                    current_[var] = v;
                    defined_any_[var] = true;
                    SsaStmt st;
                    st.kind = SsaStmt::Kind::Def;
                    st.var = var;
                    st.value = v;
                    st.width = 8;
                    sb.stmts.push_back(st);
                }
                break;
            }
            case RawStmt::Kind::Ret: {
                SsaStmt st;
                st.kind = SsaStmt::Kind::Ret;
                st.width = 8;
                if (!rs.srcs.empty()) st.ret = resolve(rs.srcs[0]);
                sb.stmts.push_back(st);
                break;
            }
            case RawStmt::Kind::Barrier: break;
        }
    }

    if (raw_block.cond.valid()) {
        sb.cond = resolve(Operand::make_loc(raw_block.cond));
    } else if (raw_block.cond_is_imm) {
        sb.cond_is_imm = true;
        sb.cond_imm = raw_block.cond_imm;
    }

    // A switch dispatch: the case targets become block ids, and the value the
    // switch tests is resolved here, after the block's statements, so it names
    // the index value the table load consumed.
    if (raw_block.term == TermKind::Switch) {
        if (raw_block.switch_value.valid())
            sb.switch_value = resolve(Operand::make_loc(raw_block.switch_value));
        auto block_of = [&](uint64_t addr) -> uint32_t {
            auto it = start_to_block_.find(addr);
            return it == start_to_block_.end() ? UINT32_MAX : it->second;
        };
        for (const auto& c : raw_block.switch_cases) {
            const uint32_t t = block_of(c.second);
            if (t != UINT32_MAX) sb.switch_cases.emplace_back(c.first, t);
        }
        sb.switch_default = block_of(raw_block.switch_default);
    }

    // Fill successor phis.
    for (uint32_t s : sb.succs) {
        for (size_t i = 0; i < phis_[s].size(); ++i) {
            const uint32_t var = phis_[s][i];
            SsaBlock& sbk = fn_->blocks[s];
            auto pos = std::find(sbk.preds.begin(), sbk.preds.end(), block);
            if (pos == sbk.preds.end()) continue;
            const size_t argi = size_t(pos - sbk.preds.begin());
            // The phi statement is the i-th statement of the successor.
            for (auto& st : sbk.stmts) {
                if (st.kind == SsaStmt::Kind::Phi && st.var == var) {
                    Value& pv = fn_->values[st.value];
                    if (pv.args.size() <= argi) pv.args.resize(argi + 1, kNoValue);
                    pv.args[argi] = current_[var];
                    break;
                }
            }
        }
    }

    cur_block_ = nullptr;
    for (uint32_t child : dom_children_[block]) rename(child);

    for (auto it = saved.rbegin(); it != saved.rend(); ++it) current_[it->first] = it->second;
}

void SsaBuilder::resolve_params() {
    const ArchInfo& ai = arch_info(raw_.arch);
    // A parameter is a snapshot, not the register/slot it arrived in. The
    // register cell is reused for unrelated values all through the body
    // (`out` in rdx, then `movslq c,%rdx`, then the sum in edx); if the
    // parameter and the cell share one C variable, every later expansion of
    // the parameter value reads whatever the cell was last assigned, and a
    // store through the recovered pointer addresses through a loop counter.
    // Live-in reads (Op::Var) therefore move to a fresh Param variable,
    // while the cell/slot keeps its own mutable variable for phi merges and
    // reloads.
    auto snapshot_param = [&](uint32_t cell, bool stack_arg) {
        Var snap;
        snap.storage = Var::Storage::Param;
        snap.width = 8;
        snap.is_param = true;
        snap.is_stack_arg = stack_arg;
        snap.param_index = int(fn_->params.size());
        snap.name = "arg" + std::to_string(fn_->params.size() + 1);
        const uint32_t snap_id = fn_->add_var(std::move(snap));
        fn_->vars[cell].param_snapshot = snap_id;
        for (auto& val : fn_->values)
            if (val.op == Op::Var && val.extra == cell) val.extra = snap_id;
        fn_->params.push_back(snap_id);
    };
    // Register parameters, in ABI order.
    std::vector<uint32_t> reg_params;
    auto collect_reg = [&](const std::vector<uint16_t>& cells) {
        for (uint16_t cell : cells) {
            for (const auto& v : fn_->vars) {
                if (v.storage != Var::Storage::Register || v.reg_cell != cell) continue;
                if (!live_in_used_.empty() && v.id < live_in_used_.size() &&
                    !live_in_used_[v.id])
                    continue;
                reg_params.push_back(v.id);
            }
        }
    };
    collect_reg(ai.int_args);
    // Floating point parameters, in their own register file. They are appended
    // after the integer ones because that is the order the call site builds its
    // argument list in, which is what keeps the two sides agreeing even though
    // the recovered order need not match the source's.
    collect_reg(ai.fp_args);
    for (uint32_t id : reg_params) {
        fn_->vars[id].width = 8;
        snapshot_param(id, false);
    }
    // Stack parameters.
    std::vector<std::pair<int64_t, uint32_t>> stack_args;
    for (const auto& v : fn_->vars) {
        if (v.storage != Var::Storage::Stack) continue;
        if (v.id < defined_any_.size() && defined_any_[v.id]) continue;
        if (v.stack_off < ai.stack_arg_base) continue;
        stack_args.emplace_back(v.stack_off, v.id);
    }
    std::sort(stack_args.begin(), stack_args.end());
    for (auto& [off, id] : stack_args) snapshot_param(id, true);
}

std::unique_ptr<SsaFunction> SsaBuilder::run() {
    fn_ = std::make_unique<SsaFunction>();
    fn_->name = raw_.name;
    fn_->entry = raw_.entry;
    fn_->end = raw_.end;
    fn_->arch = raw_.arch;
    // DW_AT_location offsets (DW_OP_fbreg) are relative to the frame base, and
    // stack locations are relative to the entry SP; frame_offset is the bridge.
    fn_->frame_offset = raw_.uses_frame_pointer ? raw_.frame_base_off : 0;
    fn_->complete = raw_.complete;
    fn_->note = raw_.note;
    fn_->cfg = compute_cfg_info(raw_);

    // Raw switch cases carry target addresses; the structured CFG wants blocks.
    start_to_block_.clear();
    for (size_t i = 0; i < raw_.blocks.size(); ++i)
        start_to_block_[raw_.blocks[i].start] = uint32_t(i);

    for (const auto& rb : raw_.blocks) {
        SsaBlock sb;
        sb.id = rb.id;
        sb.start = rb.start;
        sb.end = rb.end;
        sb.term = rb.term;
        sb.succs = rb.succs;
        sb.preds = rb.preds;
        sb.cond_is_imm = rb.cond_is_imm;
        sb.cond_imm = rb.cond_imm;
        // Succs are recorded in (taken target, fallthrough) order by link_blocks;
        // raw terminators hold addresses, the structured CFG needs block ids.
        switch (rb.term) {
            case TermKind::Jump:
                sb.target = rb.succs.empty() ? UINT32_MAX : rb.succs[0];
                break;
            case TermKind::CondJump:
                sb.target = rb.succs.empty() ? UINT32_MAX : rb.succs[0];
                sb.fallthrough = rb.succs.size() > 1 ? rb.succs[1] : UINT32_MAX;
                break;
            case TermKind::Fallthrough:
                sb.fallthrough = rb.succs.empty() ? UINT32_MAX : rb.succs[0];
                sb.target = sb.fallthrough;
                break;
            default: break;
        }
        fn_->blocks.push_back(std::move(sb));
    }

    plan_frame_object();
    collect_defs();
    compute_dominance_frontiers();
    place_phis();
    materialise_phis();
    if (!fn_->blocks.empty()) rename(0);
    resolve_params();

    // Phi edge inputs live in the value node; mirror them onto the statement so
    // the structurizer can emit the edge copies.
    for (auto& b : fn_->blocks)
        for (auto& st : b.stmts)
            if (st.kind == SsaStmt::Kind::Phi) st.incoming = fn_->values[st.value].args;

    return std::move(fn_);
}

}  // namespace

std::unique_ptr<SsaFunction> build_ssa(const RawFunction& raw, DiagnosticSink& diag) {
    SsaBuilder b(raw, diag);
    return b.run();
}

namespace {

// In-place post-SSA simplifier. Node ids are preserved (a simplified node
// becomes a Copy/Cast/Const of its replacement) so every use, statement
// and phi input stays valid without a rewrite pass over the function.
// New nodes created by a rule are appended; they are already simplified
// and never larger than the node they replace, so this pass cannot
// reintroduce the expansion blow-up the builder bounded.
struct InPlaceSimplifier {
    explicit InPlaceSimplifier(SsaFunction& f) : fn(f) {
        // Variables assigned anywhere in the function (a Def, or a phi
        // whose edge copies assign it). A phi may only be replaced by a
        // read of another variable when that variable is never assigned:
        // otherwise the read would observe whatever the cell holds at
        // the use site, not the snapshot the phi's edge copies parked
        // in the phi variable at the join.
        for (const auto& b : fn.blocks)
            for (const auto& st : b.stmts)
                if (st.kind == SsaStmt::Kind::Def ||
                    st.kind == SsaStmt::Kind::Phi)
                    assigned_vars.insert(st.var);
    }
    SsaFunction& fn;
    std::unordered_map<ValueId, ExprInfo> memo;
    std::unordered_set<ValueId> done;
    std::unordered_set<uint32_t> assigned_vars;
    // Structural hash-consing (GVN-lite): first node seen for each pure
    // expression shape. A later duplicate becomes a Copy of the first,
    // which rendering treats transparently, so the only effects are the
    // ones wanted: identical operands become the same id (reflexive
    // folds, factoring, phi inputs agreeing) and code generation shares
    // one materialisation instead of two.
    std::map<std::vector<uint64_t>, ValueId> gvn;
    int changed = 0;
    int phi_changed = 0;
    int gvn_changed = 0;

    ValueId make_const(uint64_t v, uint8_t w) {
        Value val;
        val.op = Op::Const;
        val.width = w;
        val.imm = v & width_mask(w);
        return fn.add_value(std::move(val));
    }
    SimplifyHooks hooks() {
        return SimplifyHooks{
            [this](uint64_t v, uint8_t w) { return make_const(v, w); },
            [this](Op o, std::vector<ValueId> a, uint8_t w, bool s) {
                return mk_new(o, std::move(a), w, s);
            },
            [this](ValueId id) { return expr_info(fn, id, memo).pure; },
        };
    }
    ValueId mk_new(Op op, std::vector<ValueId> args, uint8_t width, bool is_signed) {
        const SimplifyHooks h = hooks();
        if (ValueId folded = fold_constants(fn, op, args, width, is_signed, h.make_const);
            folded != kNoValue)
            return folded;
        if (auto simplified = algebraic_simplify(fn, op, args, width, is_signed, h))
            return *simplified;
        Value v;
        v.op = op;
        v.width = width;
        v.is_signed = is_signed;
        v.args = std::move(args);
        return fn.add_value(std::move(v));
    }
    // Replace node `id` in place by `r`, preserving id and width.
    void replace_node(ValueId id, ValueId r) {
        Value& v = fn.values[id];
        if (fn.values[r].op == Op::Const) {
            v.op = Op::Const;
            v.imm = fn.values[r].imm & width_mask(v.width);
            v.args.clear();
        } else {
            // Preserve the node's width at every use: a same-width
            // replacement is a Copy, a narrower/wider one is a Cast with
            // the node's signedness (zero- or sign-extension as the
            // original operation's rendering would have produced).
            v.op = fn.values[r].width == v.width ? Op::Copy : Op::Cast;
            v.args = {r};
        }
        v.extra = 0;
        v.name.clear();
        v.target = kNoValue;
        memo.erase(id);
        ++changed;
    }

    // Follow identity copies to the value they name.
    ValueId representative(ValueId id) const {
        std::unordered_set<ValueId> seen;
        while (id != kNoValue && size_t(id) < fn.values.size() &&
               seen.insert(id).second) {
            const Value& v = fn.values[id];
            if (v.op != Op::Copy || v.args.size() != 1) break;
            if (fn.values[v.args[0]].width != v.width) break;
            id = v.args[0];
        }
        return id;
    }

    // Two incoming values that provably carry the same bits at the phi's
    // width: the same node, equal constants, reads of the same cell, or
    // the same recovered address.
    bool same_incoming(ValueId a, ValueId b, uint8_t width) const {
        if (a == b) return true;
        const Value& va = fn.values[a];
        const Value& vb = fn.values[b];
        if (va.op == Op::Const && vb.op == Op::Const)
            return (va.imm & width_mask(width)) ==
                   (vb.imm & width_mask(width));
        auto cell_read = [](Op op) {
            return op == Op::Var || op == Op::Phi || op == Op::Reg;
        };
        if (cell_read(va.op) && cell_read(vb.op)) return va.extra == vb.extra;
        if (va.op == Op::AddrOf && vb.op == Op::AddrOf)
            return va.extra == vb.extra;
        return false;
    }

    // Constant/copy propagation through a join or loop header. A phi
    // whose non-self inputs all agree is that value on every path
    // (self inputs are the loop back edge carrying the phi itself, so
    // phi(x, phi) == x by induction on iterations). The replacement is
    // restricted to values that stay valid when read at the use site
    // instead of at the join: a constant, a recovered address, or a
    // read of a variable that is never assigned in the function (a
    // parameter snapshot / live-in). A general expression or a mutable
    // cell read is NOT substituted: the phi variable is exactly the
    // snapshot that keeps such a value stable across the join, and
    // re-expanding it at uses could also duplicate a load/call.
    // stmt.incoming is left untouched, so the structurizer's edge
    // copies stay correct for any remaining reads of the phi variable;
    // copies that become dead are dropped by codegen liveness.
    bool simplify_phi(ValueId id, const Value& node) {
        if (node.args.empty()) return false;
        ValueId agreed = kNoValue;
        for (ValueId arg : node.args) {
            if (arg == id) continue;  // loop back edge carrying the phi
            if (arg == kNoValue || size_t(arg) >= fn.values.size())
                return false;  // undefined on that edge: cannot prove
            const ValueId rep = representative(arg);
            if (rep == id) continue;  // copy of the phi itself
            if (agreed == kNoValue) {
                agreed = rep;
            } else if (!same_incoming(agreed, rep, node.width)) {
                return false;
            }
        }
        if (agreed == kNoValue) return false;  // only self inputs
        if (!phi_replacement_safe(agreed, node)) return false;
        replace_node(id, agreed);
        ++phi_changed;
        return true;
    }

    // A read of a variable that is never assigned and cannot be written
    // through a pointer: a parameter snapshot / temp. A stack/global/
    // register cell can change between the join and a use site even
    // when no Def assigns it, so it is not immutable.
    bool immutable_read(const Value& v) const {
        return (v.op == Op::Var || v.op == Op::Reg) &&
               !assigned_vars.count(uint32_t(v.extra)) &&
               v.extra < fn.vars.size() &&
               (fn.vars[size_t(v.extra)].storage == Var::Storage::Param ||
                fn.vars[size_t(v.extra)].storage == Var::Storage::Temp);
    }

    // A pure expression over immutable leaves only (constants, recovered
    // addresses, immutable reads): re-expanding it at a use site yields
    // the same bits it had at the join, with no duplicated load/call.
    // Bounded so substitution cannot bloat a use site.
    bool pure_immutable_expr(ValueId root) {
        if (expr_info(fn, root, memo).size > 16) return false;
        std::vector<ValueId> work{root};
        std::unordered_set<ValueId> seen;
        while (!work.empty()) {
            const ValueId id = work.back();
            work.pop_back();
            if (id == kNoValue || size_t(id) >= fn.values.size())
                return false;
            if (!seen.insert(id).second) continue;
            if (seen.size() > 64) return false;
            const Value& v = fn.values[id];
            if (v.op == Op::Const || v.op == Op::AddrOf) continue;
            if (v.op == Op::Var || v.op == Op::Reg) {
                if (!immutable_read(v)) return false;
                continue;
            }
            // Phi/Load/Call/Intrinsic read mutable state or have effects.
            if (v.op == Op::Phi || v.op == Op::Load || v.op == Op::Call ||
                v.op == Op::Intrinsic)
                return false;
            for (ValueId a : v.args) work.push_back(a);
        }
        return true;
    }

    // May phi `node` be replaced by `agreed`, read at the use sites
    // instead of at the join? Constants and addresses always; an
    // immutable read or a pure expression over immutable leaves at the
    // phi's width (a width change on the edge would need the edge
    // copy's extension signedness, which is not recorded here).
    bool phi_replacement_safe(ValueId agreed, const Value& node) {
        const Value& av = fn.values[agreed];
        if (av.op == Op::Const || av.op == Op::AddrOf) return true;
        if (av.width != node.width) return false;
        if (uint32_t(av.extra) == uint32_t(node.extra) &&
            (av.op == Op::Var || av.op == Op::Phi || av.op == Op::Reg))
            return false;  // the phi's own cell
        if (immutable_read(av)) return true;
        return pure_immutable_expr(agreed);
    }

    // Phi congruence (SCCP-lite): a set of phis that only feed each
    // other, plus external inputs that all agree on one safe value, are
    // that value on every path — tracing any execution back through
    // phi inputs must leave the set through an external input, and
    // they all carry the same bits. This solves the mutually recursive
    // case plain per-phi simplification cannot: A = phi(x, B),
    // B = phi(A, A) is x, although neither phi simplifies alone.
    // All phis in the set must share one width, so no edge copy inside
    // the set truncates or extends the circulating value.
    void simplify_phi_sccs() {
        std::vector<ValueId> phis;
        std::unordered_map<ValueId, uint32_t> index_of;
        for (size_t i = 0; i < fn.values.size(); ++i)
            if (fn.values[i].op == Op::Phi) {
                index_of[ValueId(i)] = uint32_t(phis.size());
                phis.push_back(ValueId(i));
            }
        if (phis.empty()) return;
        // Edges phi -> phi inputs (through identity copies).
        std::vector<std::vector<uint32_t>> edges(phis.size());
        std::vector<std::vector<uint32_t>> redges(phis.size());
        for (uint32_t i = 0; i < phis.size(); ++i)
            for (ValueId arg : fn.values[phis[i]].args) {
                if (arg == kNoValue || size_t(arg) >= fn.values.size())
                    continue;
                auto it = index_of.find(representative(arg));
                if (it == index_of.end()) continue;
                edges[i].push_back(it->second);
                redges[it->second].push_back(i);
            }
        // Kosaraju, iterative (phi chains can be long).
        std::vector<bool> seen(phis.size(), false);
        std::vector<uint32_t> order;
        for (uint32_t s = 0; s < phis.size(); ++s) {
            if (seen[s]) continue;
            std::vector<std::pair<uint32_t, size_t>> work{{s, 0}};
            seen[s] = true;
            while (!work.empty()) {
                auto& [v, next] = work.back();
                if (next < edges[v].size()) {
                    const uint32_t w = edges[v][next++];
                    if (!seen[w]) {
                        seen[w] = true;
                        work.emplace_back(w, 0);
                    }
                } else {
                    order.push_back(v);
                    work.pop_back();
                }
            }
        }
        std::vector<int32_t> comp(phis.size(), -1);
        std::vector<std::vector<uint32_t>> comps;
        for (auto it = order.rbegin(); it != order.rend(); ++it) {
            if (comp[*it] >= 0) continue;
            const int32_t c = int32_t(comps.size());
            std::vector<uint32_t> members;
            std::vector<uint32_t> work{*it};
            comp[*it] = c;
            while (!work.empty()) {
                const uint32_t v = work.back();
                work.pop_back();
                members.push_back(v);
                for (uint32_t w : redges[v])
                    if (comp[w] < 0) {
                        comp[w] = c;
                        work.push_back(w);
                    }
            }
            comps.push_back(std::move(members));
        }
        for (const auto& members : comps) {
            // A lone phi without a self edge is simplify_phi's job.
            bool cyclic = members.size() > 1;
            if (!cyclic)
                for (uint32_t w : edges[members[0]])
                    if (w == members[0]) cyclic = true;
            if (!cyclic) continue;
            const uint8_t width = fn.values[phis[members[0]]].width;
            bool ok = true;
            ValueId agreed = kNoValue;
            for (uint32_t m : members) {
                const Value& node = fn.values[phis[m]];
                if (node.width != width || node.args.empty()) ok = false;
                for (ValueId arg : node.args) {
                    if (arg == kNoValue ||
                        size_t(arg) >= fn.values.size()) {
                        ok = false;  // undefined on that edge
                        continue;
                    }
                    const ValueId rep = representative(arg);
                    auto it = index_of.find(rep);
                    if (it != index_of.end() &&
                        comp[it->second] == comp[m])
                        continue;  // circulates inside the set
                    if (agreed == kNoValue)
                        agreed = rep;
                    else if (!same_incoming(agreed, rep, width))
                        ok = false;
                }
            }
            if (!ok || agreed == kNoValue) continue;
            // Safe for every member (own-cell check is per phi).
            for (uint32_t m : members)
                if (!phi_replacement_safe(agreed, fn.values[phis[m]]))
                    ok = false;
            if (!ok) continue;
            for (uint32_t m : members) {
                replace_node(phis[m], agreed);
                ++phi_changed;
            }
        }
    }

    // Hash-cons one pure node: a structurally identical earlier node
    // (same op/width/signedness/extra/imm over the same representative
    // operands) is the same value, so this node becomes a Copy of it.
    // Impure nodes are never merged — two identical loads/calls are two
    // memory reads / two calls. Phis keep their identity (their
    // statement's incoming list names them), constants already compare
    // equal by value everywhere, and a named node keeps its name.
    void hash_cons(ValueId id) {
        const Value& v = fn.values[id];
        if (v.op == Op::Phi || v.op == Op::Copy || v.op == Op::Const ||
            v.op == Op::Load || v.op == Op::Call ||
            v.op == Op::Intrinsic || !v.name.empty())
            return;
        if (!expr_info(fn, id, memo).pure) return;
        std::vector<uint64_t> key;
        key.reserve(v.args.size() + 5);
        key.push_back(uint64_t(v.op));
        key.push_back(v.width);
        key.push_back(v.is_signed ? 1 : 0);
        key.push_back(v.extra);
        key.push_back(v.imm);
        for (ValueId a : v.args) key.push_back(representative(a));
        auto it = gvn.find(key);
        if (it == gvn.end()) {
            gvn.emplace(std::move(key), id);
            return;
        }
        if (it->second == id) return;
        // The first node may itself have been replaced since it was
        // registered; only merge into a node still of this shape.
        const Value& first = fn.values[it->second];
        if (first.op != v.op || first.width != v.width) return;
        replace_node(id, it->second);
        ++gvn_changed;
    }

    void visit(ValueId id) {
        if (id == kNoValue || size_t(id) >= fn.values.size()) return;
        if (!done.insert(id).second) return;
        // Copy the node: visiting children may append values and reallocate.
        const Value node = fn.values[id];
        for (ValueId a : node.args) visit(a);
        if (node.op == Op::Call) visit(node.target);
        if (node.op == Op::Phi) {
            simplify_phi(id, node);
            return;
        }
        if (node.op == Op::Load || node.op == Op::Call ||
            node.op == Op::Intrinsic)
            return;
        if (expr_is_leaf(node.op)) {
            hash_cons(id);  // Var/Reg/AddrOf duplicates merge; Const/Phi skip
            return;
        }
        // Operands through identity copies: a child merged by hash-consing
        // or simplified to a Copy must not hide its shape from the rules
        // (an Add behind a Copy still reassociates, a constant behind a
        // Copy still folds). Copies are same-width identities, so the
        // replacement built from representatives is the same value.
        std::vector<ValueId> args;
        args.reserve(node.args.size());
        for (ValueId a : node.args) args.push_back(representative(a));
        const SimplifyHooks h = hooks();
        std::optional<ValueId> replacement;
        if (ValueId folded =
                fold_constants(fn, node.op, args, node.width, node.is_signed,
                               h.make_const);
            folded != kNoValue)
            replacement = folded;
        else
            replacement =
                algebraic_simplify(fn, node.op, args, node.width, node.is_signed, h);
        if (replacement && *replacement != id) {
            const ValueId r = *replacement;
            // Already in replaced form (a later fixpoint round): not a change.
            const bool already =
                (node.op == Op::Copy || node.op == Op::Cast) &&
                node.args.size() == 1 && representative(node.args[0]) == r &&
                node.op == (fn.values[r].width == node.width ? Op::Copy
                                                              : Op::Cast);
            if (!already) {
                replace_node(id, r);
                return;
            }
        }
        hash_cons(id);
    }
};

}  // namespace

ValueId simplify_value(SsaFunction& fn, ValueId id) {
    InPlaceSimplifier s{fn};
    s.visit(id);
    return id;
}

int simplify_function(SsaFunction& fn) {
    // Iterate to a fixpoint while phi simplification or hash-consing
    // keeps firing: a phi turned into a constant can fold its users
    // (conditions included), a folded user can be the last disagreeing
    // input of another phi, and merged duplicates make phi inputs and
    // reflexive operands agree by id. Each round first solves phi
    // congruence over SCCs of mutually recursive phis, then re-runs
    // the algebraic/constant folder over every value. Rounds are
    // capped; a phi whose inputs agree only on a mutable cell read or
    // a general expression stays a phi (it is the snapshot), by name.
    int total = 0;
    for (int round = 0; round < 8; ++round) {
        InPlaceSimplifier s{fn};
        s.simplify_phi_sccs();
        const size_t n = fn.values.size();
        for (size_t i = 0; i < n; ++i) s.visit(ValueId(i));
        total += s.changed;
        if (s.phi_changed == 0 && s.gvn_changed == 0) break;
    }
    return total;
}

ExpressionStats expression_stats(const SsaFunction& fn) {
    ExpressionStats stats;
    stats.values = fn.values.size();
    stats.blocks = fn.blocks.size();
    for (const auto& b : fn.blocks) stats.stmts += b.stmts.size();
    std::unordered_map<ValueId, ExprInfo> memo;
    memo.reserve(fn.values.size() * 2);
    for (size_t i = 0; i < fn.values.size(); ++i) {
        const ExprInfo info = expr_info(fn, ValueId(i), memo);
        stats.max_expanded_nodes = std::max(stats.max_expanded_nodes, info.size);
        stats.max_depth = std::max(stats.max_depth, info.depth);
    }
    return stats;
}

}  // namespace binoryx
