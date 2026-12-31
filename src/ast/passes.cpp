// BINORYX — independent transformation passes over the HL AST.
// SPDX-License-Identifier: MIT

#include "binoryx/ast/passes.hpp"

#include <algorithm>
#include <functional>
#include <map>
#include <utility>

namespace binoryx::ast {
namespace {

uint64_t mask_for(uint8_t width_bytes) {
    int w = width_bytes ? width_bytes * 8 : 64;
    return w >= 64 ? ~uint64_t(0) : ((uint64_t(1) << w) - 1);
}
int64_t sign_extend(uint64_t bits, uint8_t width_bytes) {
    int w = width_bytes ? width_bytes * 8 : 64;
    if (w >= 64) return static_cast<int64_t>(bits);
    uint64_t v = bits & mask_for(width_bytes);
    if (v & (uint64_t(1) << (w - 1))) v |= ~mask_for(width_bytes);
    return static_cast<int64_t>(v);
}

}  // namespace

std::optional<uint64_t> const_eval(const Expr& e) {
    switch (e.kind) {
        case Expr::Kind::IntLiteral:
            return static_cast<const IntLiteral&>(e).bits & mask_for(e.type.width_bytes);
        case Expr::Kind::Cast: {
            const auto& c = static_cast<const CastExpr&>(e);
            if (!c.operand) return std::nullopt;
            if (!e.type.is_integer() && e.type.kind != TypeRef::Kind::Unknown)
                return std::nullopt;
            auto v = const_eval(*c.operand);
            if (!v) return std::nullopt;
            // Widening a signed operand sign-extends first.
            if (c.operand->type.is_signed && e.type.width_bytes > c.operand->type.width_bytes)
                return static_cast<uint64_t>(sign_extend(*v, c.operand->type.width_bytes)) &
                       mask_for(e.type.width_bytes);
            return *v & mask_for(e.type.width_bytes);
        }
        case Expr::Kind::Unary: {
            const auto& u = static_cast<const UnaryExpr&>(e);
            if (!u.operand) return std::nullopt;
            auto v = const_eval(*u.operand);
            if (!v) return std::nullopt;
            uint64_t mask = mask_for(e.type.width_bytes);
            switch (u.op) {
                case UnaryOp::Neg: return (uint64_t(0) - *v) & mask;
                case UnaryOp::BitNot: return (~*v) & mask;
                case UnaryOp::LogicalNot: return *v == 0 ? 1 : 0;
                default: return std::nullopt;  // deref/addr-of/inc-dec
            }
        }
        case Expr::Kind::Conditional: {
            const auto& c = static_cast<const ConditionalExpr&>(e);
            if (!c.cond) return std::nullopt;
            auto cond = const_eval(*c.cond);
            if (!cond) return std::nullopt;
            const Expr* taken = *cond ? c.then_expr.get() : c.else_expr.get();
            if (!taken) return std::nullopt;
            auto v = const_eval(*taken);
            if (!v) return std::nullopt;
            return *v & mask_for(e.type.width_bytes);
        }
        case Expr::Kind::Binary: {
            const auto& b = static_cast<const BinaryExpr&>(e);
            if (!b.lhs || !b.rhs) return std::nullopt;
            auto l = const_eval(*b.lhs);
            if (b.op == BinaryOp::Comma) {
                // Sequencing: value is the rhs; lhs must itself be
                // a side-effect-free constant to fold at all.
                if (!l || expr_has_side_effects(*b.lhs)) return std::nullopt;
                auto r = const_eval(*b.rhs);
                if (!r) return std::nullopt;
                return *r & mask_for(e.type.width_bytes);
            }
            if (!l) return std::nullopt;
            // Short-circuit: the rhs is never evaluated, so it may
            // contain anything (including calls) and still fold.
            if (b.op == BinaryOp::LogicalAnd && *l == 0) return 0;
            if (b.op == BinaryOp::LogicalOr && *l != 0) return 1;
            auto r = const_eval(*b.rhs);
            if (!r) return std::nullopt;
            uint64_t mask = mask_for(e.type.width_bytes);
            bool is_signed = b.lhs->type.is_signed;
            int64_t ls = sign_extend(*l, b.lhs->type.width_bytes);
            int64_t rs = sign_extend(*r, b.rhs->type.width_bytes);
            switch (b.op) {
                case BinaryOp::Add: return (*l + *r) & mask;
                case BinaryOp::Sub: return (*l - *r) & mask;
                case BinaryOp::Mul: return (*l * *r) & mask;
                case BinaryOp::Div:
                    if (*r == 0) return std::nullopt;
                    if (is_signed) {
                        if (ls == INT64_MIN && rs == -1) return std::nullopt;
                        return static_cast<uint64_t>(ls / rs) & mask;
                    }
                    return (*l / *r) & mask;
                case BinaryOp::Mod:
                    if (*r == 0) return std::nullopt;
                    if (is_signed) {
                        if (ls == INT64_MIN && rs == -1) return std::nullopt;
                        return static_cast<uint64_t>(ls % rs) & mask;
                    }
                    return (*l % *r) & mask;
                case BinaryOp::BitAnd: return (*l & *r) & mask;
                case BinaryOp::BitOr: return (*l | *r) & mask;
                case BinaryOp::BitXor: return (*l ^ *r) & mask;
                case BinaryOp::Shl:
                    if (*r >= 64) return std::nullopt;
                    return (*l << *r) & mask;
                case BinaryOp::Shr:
                    if (*r >= 64) return std::nullopt;
                    return (*l & mask_for(b.lhs->type.width_bytes)) >> *r;
                case BinaryOp::Sar:
                    if (*r >= 64) return std::nullopt;
                    return static_cast<uint64_t>(ls >> *r) & mask;
                case BinaryOp::Eq: return *l == *r ? 1 : 0;
                case BinaryOp::Ne: return *l != *r ? 1 : 0;
                case BinaryOp::Lt: return (is_signed ? ls < rs : *l < *r) ? 1 : 0;
                case BinaryOp::Le: return (is_signed ? ls <= rs : *l <= *r) ? 1 : 0;
                case BinaryOp::Gt: return (is_signed ? ls > rs : *l > *r) ? 1 : 0;
                case BinaryOp::Ge: return (is_signed ? ls >= rs : *l >= *r) ? 1 : 0;
                case BinaryOp::LogicalAnd: return (*l && *r) ? 1 : 0;
                case BinaryOp::LogicalOr: return (*l || *r) ? 1 : 0;
                case BinaryOp::Comma: return std::nullopt;  // handled above
            }
            return std::nullopt;
        }
        default:
            return std::nullopt;
    }
}

namespace {

// Post-order statement rewriter: children blocks are rewritten first,
// then `handler` maps each statement to zero or more replacements
// (splicing). This is the one recursion every pass shares, so a new
// pass is just a handler.
using Handler = std::function<std::vector<StmtPtr>(StmtPtr&&, PassStats&)>;

void process_block(Block& block, const Handler& handler, PassStats& stats);

void process_children(StmtNode& s, const Handler& handler, PassStats& stats) {
    switch (s.kind) {
        case StmtNode::Kind::Block:
            process_block(static_cast<Block&>(s), handler, stats);
            break;
        case StmtNode::Kind::If: {
            auto& i = static_cast<IfStmt&>(s);
            if (i.then_block) process_block(*i.then_block, handler, stats);
            if (i.else_block) process_block(*i.else_block, handler, stats);
            break;
        }
        case StmtNode::Kind::Switch:
            for (auto& c : static_cast<SwitchStmt&>(s).cases)
                if (c.body) process_block(*c.body, handler, stats);
            break;
        case StmtNode::Kind::For: {
            auto& f = static_cast<ForStmt&>(s);
            if (f.body) process_block(*f.body, handler, stats);
            break;
        }
        case StmtNode::Kind::While:
            if (static_cast<WhileStmt&>(s).body)
                process_block(*static_cast<WhileStmt&>(s).body, handler, stats);
            break;
        case StmtNode::Kind::DoWhile:
            if (static_cast<DoWhileStmt&>(s).body)
                process_block(*static_cast<DoWhileStmt&>(s).body, handler, stats);
            break;
        default:
            break;
    }
}

void process_block(Block& block, const Handler& handler, PassStats& stats) {
    std::vector<StmtPtr> out;
    out.reserve(block.stmts.size());
    for (auto& s : block.stmts) {
        if (!s) continue;
        process_children(*s, handler, stats);
        std::vector<StmtPtr> repl = handler(std::move(s), stats);
        for (auto& r : repl)
            if (r) out.push_back(std::move(r));
    }
    block.stmts = std::move(out);
}

std::unique_ptr<Block> splice_block(std::unique_ptr<Block> body, const Origin& construct_origin) {
    auto block = body ? std::move(body) : std::make_unique<Block>();
    block->origin.merge(construct_origin);
    return block;
}

bool is_literal_one(const Expr* e) {
    return e && e->kind == Expr::Kind::IntLiteral &&
           static_cast<const IntLiteral*>(e)->bits == 1;
}

ExprPtr negate_condition(ExprPtr cond) {
    if (!cond) return IntLiteral::make(0, TypeRef::integer(4, true));
    if (cond->kind == Expr::Kind::Binary) {
        auto& b = static_cast<BinaryExpr&>(*cond);
        if (auto neg = negate_compare(b.op)) {
            b.op = *neg;
            return cond;
        }
    }
    if (cond->kind == Expr::Kind::Unary &&
        static_cast<UnaryExpr&>(*cond).op == UnaryOp::LogicalNot) {
        return std::move(static_cast<UnaryExpr&>(*cond).operand);
    }
    Origin origin = cond->origin;
    return UnaryExpr::make(UnaryOp::LogicalNot, std::move(cond),
                           TypeRef::integer(4, true), origin);
}

}  // namespace

// ------------------------------------------------------- constant condition
PassStats ConstantConditionPass::run(Block& root) {
    PassStats stats;
    Handler handler = [](StmtPtr&& s, PassStats& st) -> std::vector<StmtPtr> {
        switch (s->kind) {
            case StmtNode::Kind::If: {
                auto& i = static_cast<IfStmt&>(*s);
                if (!i.cond) break;
                auto v = const_eval(*i.cond);
                if (!v) break;
                Block* dropped = *v ? i.else_block.get() : i.then_block.get();
                if (dropped && contains_label(*dropped)) { ++st.skipped; break; }
                Origin origin = s->origin;
                std::unique_ptr<Block> taken =
                    *v ? std::move(i.then_block) : std::move(i.else_block);
                ++st.rewrites;
                std::vector<StmtPtr> out;
                out.push_back(splice_block(std::move(taken), origin));
                return out;
            }
            case StmtNode::Kind::While: {
                auto& w = static_cast<WhileStmt&>(*s);
                if (!w.cond) break;
                auto v = const_eval(*w.cond);
                if (!v) break;
                if (*v == 0) {
                    if (w.body && contains_label(*w.body)) { ++st.skipped; break; }
                    ++st.rewrites;
                    return {};
                }
                if (!is_literal_one(w.cond.get())) {
                    w.cond = IntLiteral::make(1, TypeRef::integer(4, true), w.cond->origin);
                    ++st.rewrites;
                }
                break;
            }
            case StmtNode::Kind::DoWhile: {
                auto& w = static_cast<DoWhileStmt&>(*s);
                if (!w.cond) break;
                auto v = const_eval(*w.cond);
                if (!v) break;
                if (*v == 0) {
                    if (w.body && (contains_own_break(*w.body) ||
                                   contains_own_continue(*w.body))) {
                        ++st.skipped;
                        break;
                    }
                    Origin origin = s->origin;
                    ++st.rewrites;
                    std::vector<StmtPtr> out;
                    out.push_back(splice_block(std::move(w.body), origin));
                    return out;
                }
                if (!is_literal_one(w.cond.get())) {
                    w.cond = IntLiteral::make(1, TypeRef::integer(4, true), w.cond->origin);
                    ++st.rewrites;
                }
                break;
            }
            case StmtNode::Kind::For: {
                auto& f = static_cast<ForStmt&>(*s);
                if (!f.cond) break;
                auto v = const_eval(*f.cond);
                if (!v || *v != 0) break;
                if (f.body && contains_label(*f.body)) { ++st.skipped; break; }
                ++st.rewrites;
                std::vector<StmtPtr> out;
                if (f.init) out.push_back(std::move(f.init));
                return out;
            }
            case StmtNode::Kind::Switch: {
                auto& sw = static_cast<SwitchStmt&>(*s);
                if (!sw.expr) break;
                auto v = const_eval(*sw.expr);
                if (!v) break;
                int64_t sv = sign_extend(*v, sw.expr->type.width_bytes);
                int match = -1, fallback = -1;
                for (size_t i = 0; i < sw.cases.size(); ++i) {
                    if (sw.cases[i].is_default) fallback = int(i);
                    for (int64_t cv : sw.cases[i].values)
                        if (cv == sv || static_cast<uint64_t>(cv) == *v) match = int(i);
                }
                int start = match >= 0 ? match : fallback;
                if (start < 0) {
                    for (const auto& c : sw.cases)
                        if (c.body && contains_label(*c.body)) { ++st.skipped; { std::vector<StmtPtr> keep; keep.push_back(std::move(s)); return keep; } }
                    ++st.rewrites;
                    return {};
                }
                // Scan fallthrough: collect case bodies from `start`
                // until a top-level break (exclusive) or the end.
                size_t stop = sw.cases.size();   // first dropped case after collection
                size_t break_case = sw.cases.size();
                size_t break_index = 0;
                for (size_t i = size_t(start); i < sw.cases.size(); ++i) {
                    bool hit = false;
                    if (sw.cases[i].body) {
                        const auto& body = sw.cases[i].body->stmts;
                        for (size_t j = 0; j < body.size(); ++j) {
                            if (body[j] && body[j]->kind == StmtNode::Kind::Break) {
                                break_case = i;
                                break_index = j;
                                stop = i + 1;
                                hit = true;
                                break;
                            }
                        }
                    }
                    if (hit) break;
                }
                // Safety: no label in dropped cases; no switch-bound
                // break inside collected code besides the terminal one.
                for (size_t i = 0; i < sw.cases.size(); ++i) {
                    bool collected = i >= size_t(start) && i < stop;
                    if (!collected && sw.cases[i].body && contains_label(*sw.cases[i].body)) {
                        ++st.skipped;
                        { std::vector<StmtPtr> keep; keep.push_back(std::move(s)); return keep; }
                    }
                }
                for (size_t i = size_t(start); i < stop; ++i) {
                    if (!sw.cases[i].body) continue;
                    const auto& body = sw.cases[i].body->stmts;
                    for (size_t j = 0; j < body.size(); ++j) {
                        if (!body[j]) continue;
                        if (i == break_case && j >= break_index) break;
                        if (contains_own_break(*body[j])) {
                            ++st.skipped;
                            { std::vector<StmtPtr> keep; keep.push_back(std::move(s)); return keep; }
                        }
                    }
                }
                auto block = std::make_unique<Block>();
                block->origin = s->origin;
                for (size_t i = size_t(start); i < stop; ++i) {
                    block->origin.merge(sw.cases[i].origin);
                    if (!sw.cases[i].body) continue;
                    auto& body = sw.cases[i].body->stmts;
                    size_t limit = (i == break_case) ? break_index : body.size();
                    for (size_t j = 0; j < limit; ++j)
                        if (body[j]) block->stmts.push_back(std::move(body[j]));
                }
                ++st.rewrites;
                std::vector<StmtPtr> out;
                out.push_back(std::move(block));
                return out;
            }
            default:
                break;
        }
        std::vector<StmtPtr> out;
        out.push_back(std::move(s));
        return out;
    };
    process_block(root, handler, stats);
    return stats;
}

// ------------------------------------------------------- empty-block cleanup
PassStats EmptyBlockCleanupPass::run(Block& root) {
    PassStats stats;
    Handler handler = [](StmtPtr&& s, PassStats& st) -> std::vector<StmtPtr> {
        switch (s->kind) {
            case StmtNode::Kind::Block: {
                auto& b = static_cast<Block&>(*s);
                if (b.empty()) {
                    ++st.rewrites;
                    return {};
                }
                // Flattening changes declaration scope; keep blocks
                // that declare variables at their top level.
                for (const auto& c : b.stmts)
                    if (c && c->kind == StmtNode::Kind::VarDecl) {
                        std::vector<StmtPtr> keep;
                        keep.push_back(std::move(s));
                        return keep;
                    }
                if (!b.stmts.empty() && b.stmts.front())
                    b.stmts.front()->origin.merge(s->origin);
                ++st.rewrites;
                return std::move(b.stmts);
            }
            case StmtNode::Kind::If: {
                auto& i = static_cast<IfStmt&>(*s);
                bool then_empty = !i.then_block || i.then_block->empty();
                bool else_empty = !i.else_block || i.else_block->empty();
                if (else_empty && i.else_block) {
                    i.else_block.reset();
                    ++st.rewrites;
                    else_empty = true;
                }
                if (then_empty && else_empty) {
                    ++st.rewrites;
                    if (i.cond && expr_has_side_effects(*i.cond)) {
                        Origin origin = s->origin;
                        std::vector<StmtPtr> out;
                        out.push_back(ExprStmt::make(std::move(i.cond), origin));
                        return out;
                    }
                    return {};
                }
                if (then_empty && !else_empty) {
                    i.cond = negate_condition(std::move(i.cond));
                    i.then_block = std::move(i.else_block);
                    i.else_block.reset();
                    ++st.rewrites;
                }
                break;
            }
            case StmtNode::Kind::ExprStmt: {
                auto& e = static_cast<ExprStmt&>(*s);
                if (e.expr && !expr_has_side_effects(*e.expr) &&
                    (e.expr->kind == Expr::Kind::IntLiteral ||
                     e.expr->kind == Expr::Kind::Var)) {
                    ++st.rewrites;
                    return {};
                }
                break;
            }
            default:
                break;
        }
        std::vector<StmtPtr> out;
        out.push_back(std::move(s));
        return out;
    };
    process_block(root, handler, stats);
    return stats;
}

// ------------------------------------------------------- constant folding
namespace {
void fold_expr(ExprPtr& e, PassStats& stats) {
    if (!e) return;
    switch (e->kind) {
        case Expr::Kind::Binary: {
            auto& b = static_cast<BinaryExpr&>(*e);
            fold_expr(b.lhs, stats);
            fold_expr(b.rhs, stats);
            break;
        }
        case Expr::Kind::Unary:
            fold_expr(static_cast<UnaryExpr&>(*e).operand, stats);
            break;
        case Expr::Kind::Cast:
            fold_expr(static_cast<CastExpr&>(*e).operand, stats);
            break;
        case Expr::Kind::Call: {
            auto& c = static_cast<CallExpr&>(*e);
            fold_expr(c.callee, stats);
            for (auto& a : c.args) fold_expr(a, stats);
            break;
        }
        case Expr::Kind::ArrayAccess: {
            auto& a = static_cast<ArrayAccess&>(*e);
            fold_expr(a.base, stats);
            fold_expr(a.index, stats);
            break;
        }
        case Expr::Kind::MemberAccess:
            fold_expr(static_cast<MemberAccess&>(*e).base, stats);
            break;
        case Expr::Kind::Assignment: {
            auto& a = static_cast<Assignment&>(*e);
            fold_expr(a.target, stats);
            fold_expr(a.value, stats);
            break;
        }
        case Expr::Kind::Conditional: {
            auto& c = static_cast<ConditionalExpr&>(*e);
            fold_expr(c.cond, stats);
            fold_expr(c.then_expr, stats);
            fold_expr(c.else_expr, stats);
            break;
        }
        default:
            break;
    }
    if (e->kind == Expr::Kind::IntLiteral) return;
    if (!e->type.is_integer() && e->type.kind != TypeRef::Kind::Unknown) return;
    auto v = const_eval(*e);
    if (!v) return;
    TypeRef type = e->type.kind == TypeRef::Kind::Unknown
                       ? TypeRef::integer(8, false)
                       : e->type;
    auto lit = IntLiteral::make(*v, type, e->origin);
    lit->ssa_value = e->ssa_value;
    e = std::move(lit);
    ++stats.rewrites;
}

void fold_stmt_exprs(StmtNode& s, PassStats& stats) {
    switch (s.kind) {
        case StmtNode::Kind::Block:
            for (auto& c : static_cast<Block&>(s).stmts)
                if (c) fold_stmt_exprs(*c, stats);
            break;
        case StmtNode::Kind::If: {
            auto& i = static_cast<IfStmt&>(s);
            fold_expr(i.cond, stats);
            if (i.then_block) fold_stmt_exprs(*i.then_block, stats);
            if (i.else_block) fold_stmt_exprs(*i.else_block, stats);
            break;
        }
        case StmtNode::Kind::Switch: {
            auto& sw = static_cast<SwitchStmt&>(s);
            fold_expr(sw.expr, stats);
            for (auto& c : sw.cases)
                if (c.body) fold_stmt_exprs(*c.body, stats);
            break;
        }
        case StmtNode::Kind::For: {
            auto& f = static_cast<ForStmt&>(s);
            if (f.init) fold_stmt_exprs(*f.init, stats);
            fold_expr(f.cond, stats);
            fold_expr(f.step, stats);
            if (f.body) fold_stmt_exprs(*f.body, stats);
            break;
        }
        case StmtNode::Kind::While: {
            auto& w = static_cast<WhileStmt&>(s);
            fold_expr(w.cond, stats);
            if (w.body) fold_stmt_exprs(*w.body, stats);
            break;
        }
        case StmtNode::Kind::DoWhile: {
            auto& w = static_cast<DoWhileStmt&>(s);
            fold_expr(w.cond, stats);
            if (w.body) fold_stmt_exprs(*w.body, stats);
            break;
        }
        case StmtNode::Kind::Return:
            fold_expr(static_cast<ReturnStmt&>(s).value, stats);
            break;
        case StmtNode::Kind::ExprStmt:
            fold_expr(static_cast<ExprStmt&>(s).expr, stats);
            break;
        case StmtNode::Kind::VarDecl:
            fold_expr(static_cast<VarDeclStmt&>(s).init, stats);
            break;
        default:
            break;
    }
}
}  // namespace

PassStats ConstantFoldPass::run(Block& root) {
    PassStats stats;
    fold_stmt_exprs(root, stats);
    return stats;
}

// ------------------------------------------------------- dead after terminator
namespace {
bool is_terminator(StmtNode::Kind k) {
    return k == StmtNode::Kind::Return || k == StmtNode::Kind::Break ||
           k == StmtNode::Kind::Continue || k == StmtNode::Kind::Goto;
}

void dead_in_block(Block& block, PassStats& stats) {
    // Recurse first so nested blocks are cleaned regardless.
    for (auto& s : block.stmts) {
        if (!s) continue;
        switch (s->kind) {
            case StmtNode::Kind::Block:
                dead_in_block(static_cast<Block&>(*s), stats);
                break;
            case StmtNode::Kind::If: {
                auto& i = static_cast<IfStmt&>(*s);
                if (i.then_block) dead_in_block(*i.then_block, stats);
                if (i.else_block) dead_in_block(*i.else_block, stats);
                break;
            }
            case StmtNode::Kind::Switch:
                for (auto& c : static_cast<SwitchStmt&>(*s).cases)
                    if (c.body) dead_in_block(*c.body, stats);
                break;
            case StmtNode::Kind::For:
                if (static_cast<ForStmt&>(*s).body)
                    dead_in_block(*static_cast<ForStmt&>(*s).body, stats);
                break;
            case StmtNode::Kind::While:
                if (static_cast<WhileStmt&>(*s).body)
                    dead_in_block(*static_cast<WhileStmt&>(*s).body, stats);
                break;
            case StmtNode::Kind::DoWhile:
                if (static_cast<DoWhileStmt&>(*s).body)
                    dead_in_block(*static_cast<DoWhileStmt&>(*s).body, stats);
                break;
            default:
                break;
        }
    }
    std::vector<StmtPtr> out;
    bool dead = false;
    for (auto& s : block.stmts) {
        if (!s) continue;
        if (dead) {
            if (s->kind == StmtNode::Kind::Label || contains_label(*s)) {
                dead = false;  // reachable again from here
            } else {
                ++stats.rewrites;
                continue;
            }
        }
        if (is_terminator(s->kind)) dead = true;
        out.push_back(std::move(s));
    }
    block.stmts = std::move(out);
}
}  // namespace

PassStats DeadAfterTerminatorPass::run(Block& root) {
    PassStats stats;
    dead_in_block(root, stats);
    return stats;
}

// ------------------------------------------------------- recovery helpers
namespace {

// Same variable? Names must match; var_ids must match when both are
// known (a same-named shadow with a different id is a different var).
bool same_var(const std::string& name_a, const std::optional<uint32_t>& id_a,
              const std::string& name_b, const std::optional<uint32_t>& id_b) {
    return !name_a.empty() && name_a == name_b && (!id_a || !id_b || *id_a == *id_b);
}

bool expr_refs_var(const Expr& e, const std::string& name,
                   const std::optional<uint32_t>& id) {
    switch (e.kind) {
        case Expr::Kind::Var: {
            const auto& v = static_cast<const VarExpr&>(e);
            return same_var(v.name, v.var_id, name, id);
        }
        case Expr::Kind::Binary: {
            const auto& b = static_cast<const BinaryExpr&>(e);
            return (b.lhs && expr_refs_var(*b.lhs, name, id)) ||
                   (b.rhs && expr_refs_var(*b.rhs, name, id));
        }
        case Expr::Kind::Unary: {
            const auto& u = static_cast<const UnaryExpr&>(e);
            return u.operand && expr_refs_var(*u.operand, name, id);
        }
        case Expr::Kind::Call: {
            const auto& c = static_cast<const CallExpr&>(e);
            if (c.callee && expr_refs_var(*c.callee, name, id)) return true;
            for (const auto& a : c.args)
                if (a && expr_refs_var(*a, name, id)) return true;
            return false;
        }
        case Expr::Kind::Cast: {
            const auto& c = static_cast<const CastExpr&>(e);
            return c.operand && expr_refs_var(*c.operand, name, id);
        }
        case Expr::Kind::ArrayAccess: {
            const auto& a = static_cast<const ArrayAccess&>(e);
            return (a.base && expr_refs_var(*a.base, name, id)) ||
                   (a.index && expr_refs_var(*a.index, name, id));
        }
        case Expr::Kind::MemberAccess: {
            const auto& m = static_cast<const MemberAccess&>(e);
            return m.base && expr_refs_var(*m.base, name, id);
        }
        case Expr::Kind::Assignment: {
            const auto& a = static_cast<const Assignment&>(e);
            return (a.target && expr_refs_var(*a.target, name, id)) ||
                   (a.value && expr_refs_var(*a.value, name, id));
        }
        case Expr::Kind::Conditional: {
            const auto& c = static_cast<const ConditionalExpr&>(e);
            return (c.cond && expr_refs_var(*c.cond, name, id)) ||
                   (c.then_expr && expr_refs_var(*c.then_expr, name, id)) ||
                   (c.else_expr && expr_refs_var(*c.else_expr, name, id));
        }
        default:
            return false;
    }
}

bool stmt_refs_var(const StmtNode& s, const std::string& name,
                   const std::optional<uint32_t>& id) {
    auto expr_refs = [&](const ExprPtr& e) { return e && expr_refs_var(*e, name, id); };
    auto block_refs = [&](const Block* b) {
        if (!b) return false;
        for (const auto& c : b->stmts)
            if (c && stmt_refs_var(*c, name, id)) return true;
        return false;
    };
    switch (s.kind) {
        case StmtNode::Kind::Block:
            return block_refs(&static_cast<const Block&>(s));
        case StmtNode::Kind::If: {
            const auto& i = static_cast<const IfStmt&>(s);
            return expr_refs(i.cond) || block_refs(i.then_block.get()) ||
                   block_refs(i.else_block.get());
        }
        case StmtNode::Kind::Switch: {
            const auto& sw = static_cast<const SwitchStmt&>(s);
            if (expr_refs(sw.expr)) return true;
            for (const auto& c : sw.cases)
                if (block_refs(c.body.get())) return true;
            return false;
        }
        case StmtNode::Kind::For: {
            const auto& f = static_cast<const ForStmt&>(s);
            return (f.init && stmt_refs_var(*f.init, name, id)) || expr_refs(f.cond) ||
                   expr_refs(f.step) || block_refs(f.body.get());
        }
        case StmtNode::Kind::While: {
            const auto& w = static_cast<const WhileStmt&>(s);
            return expr_refs(w.cond) || block_refs(w.body.get());
        }
        case StmtNode::Kind::DoWhile: {
            const auto& w = static_cast<const DoWhileStmt&>(s);
            return expr_refs(w.cond) || block_refs(w.body.get());
        }
        case StmtNode::Kind::Return:
            return expr_refs(static_cast<const ReturnStmt&>(s).value);
        case StmtNode::Kind::ExprStmt:
            return expr_refs(static_cast<const ExprStmt&>(s).expr);
        case StmtNode::Kind::VarDecl:
            return expr_refs(static_cast<const VarDeclStmt&>(s).init);
        default:
            return false;
    }
}

// Structural equality for the step-duplicate check: shape, operators,
// literal bits and variable identity; origin/ssa_value/type ignored
// (a cast's target type is part of the shape).
bool expr_equal(const Expr& a, const Expr& b) {
    if (a.kind != b.kind) return false;
    auto eq = [](const ExprPtr& x, const ExprPtr& y) {
        return (!x && !y) || (x && y && expr_equal(*x, *y));
    };
    switch (a.kind) {
        case Expr::Kind::IntLiteral:
            return static_cast<const IntLiteral&>(a).bits ==
                   static_cast<const IntLiteral&>(b).bits;
        case Expr::Kind::StringLiteral:
            return static_cast<const StringLiteral&>(a).text ==
                   static_cast<const StringLiteral&>(b).text;
        case Expr::Kind::Var: {
            const auto& x = static_cast<const VarExpr&>(a);
            const auto& y = static_cast<const VarExpr&>(b);
            return same_var(x.name, x.var_id, y.name, y.var_id);
        }
        case Expr::Kind::Binary: {
            const auto& x = static_cast<const BinaryExpr&>(a);
            const auto& y = static_cast<const BinaryExpr&>(b);
            return x.op == y.op && eq(x.lhs, y.lhs) && eq(x.rhs, y.rhs);
        }
        case Expr::Kind::Unary: {
            const auto& x = static_cast<const UnaryExpr&>(a);
            const auto& y = static_cast<const UnaryExpr&>(b);
            return x.op == y.op && eq(x.operand, y.operand);
        }
        case Expr::Kind::Call: {
            const auto& x = static_cast<const CallExpr&>(a);
            const auto& y = static_cast<const CallExpr&>(b);
            if (!eq(x.callee, y.callee) || x.args.size() != y.args.size()) return false;
            for (size_t i = 0; i < x.args.size(); ++i)
                if (!eq(x.args[i], y.args[i])) return false;
            return true;
        }
        case Expr::Kind::Cast: {
            const auto& x = static_cast<const CastExpr&>(a);
            const auto& y = static_cast<const CastExpr&>(b);
            return x.type.to_c() == y.type.to_c() && eq(x.operand, y.operand);
        }
        case Expr::Kind::ArrayAccess: {
            const auto& x = static_cast<const ArrayAccess&>(a);
            const auto& y = static_cast<const ArrayAccess&>(b);
            return eq(x.base, y.base) && eq(x.index, y.index);
        }
        case Expr::Kind::MemberAccess: {
            const auto& x = static_cast<const MemberAccess&>(a);
            const auto& y = static_cast<const MemberAccess&>(b);
            return x.field == y.field && x.arrow == y.arrow && x.offset == y.offset &&
                   eq(x.base, y.base);
        }
        case Expr::Kind::Assignment: {
            const auto& x = static_cast<const Assignment&>(a);
            const auto& y = static_cast<const Assignment&>(b);
            return x.op == y.op && eq(x.target, y.target) && eq(x.value, y.value);
        }
        case Expr::Kind::Conditional: {
            const auto& x = static_cast<const ConditionalExpr&>(a);
            const auto& y = static_cast<const ConditionalExpr&>(b);
            return eq(x.cond, y.cond) && eq(x.then_expr, y.then_expr) &&
                   eq(x.else_expr, y.else_expr);
        }
    }
    return false;
}

}  // namespace

// ------------------------------------------------------- for recovery
// The structurizer's real output shapes (measured on binary fixtures,
// not the textbook init+while+step): O0 loops are while (1) with
// condition-computation assignments before a head `if (c) break;`,
// a step assignment and a trailing `continue;`; O2/O3 loops are
// rotated do-while forms, sometimes under an entry guard, with
// condition-temporary assignments after the step. This pass therefore
// recognises, in addition to the plain while form:
//
//   init; while (1) { pre; if (c) break; body; step; continue; }
//     -> for (init; !c; step) { pre; body; }
//   init; while (1) { pre; if (c) { B } else break; body; step; }
//     -> for (init; c; step) { pre; B; body; }
//   init; if (c) { do { body; step; } while (c); }
//     -> for (init; c; step) { body; }        (rotated loop)
//   init; if (c) { while (c) { body; step; } } -> for (init; c; step)
//
// plus the local variations the bridge/materialisation shapes create:
// the init may have pure assignments between it and the loop, the
// step may be followed by a trailing continue and/or pure
// condition-temporary assignments (dropped when dead, kept when they
// provably commute with the step), the step may sit in a trailing
// nested block or at the end of both arms of a trailing if/else, and
// it may be split through a temporary (tmp = i + 1; i = tmp;).
//
// Every conversion is guarded so the two forms evaluate the same
// expressions the same number of times in the same order, up to
// pure assignments that are dropped (dead target, no deref) or
// commuted past the step/init (disjoint read/write sets, no calls,
// no derefs). Continue handling is as documented in passes.hpp: an
// own-continue must be dominated by an identical step statement,
// except a trailing continue at the very end of the body, which is
// redundant in both forms and is dropped. A goto into the body is
// preserved as-is (it binds the same in both forms); a label in the
// trailing region after the step rejects the conversion, because a
// jump to it would skip the step in the while form but run it in
// the for form.
namespace {

struct InitInfo {
    std::string name;
    std::optional<uint32_t> var_id;
    bool is_decl = false;
    // Memory-cell induction variable: the induction value lives in
    // the lvalue `cell` (a stack slot the bridge did not recover as
    // a variable, e.g. *(uint32_t *)((uint64_t)&ch + 76), or
    // ch.field_84 after array/member recovery). `name` is empty.
    ExprPtr cell = nullptr;
};

InitInfo clone_init(const InitInfo& a) {
    InitInfo out;
    out.name = a.name;
    out.var_id = a.var_id;
    out.is_decl = a.is_decl;
    if (a.cell) out.cell = a.cell->clone();
    return out;
}

bool same_induction(const InitInfo& a, const InitInfo& b) {
    if (a.cell || b.cell)
        return a.cell && b.cell && expr_equal(*a.cell, *b.cell);
    return same_var(a.name, a.var_id, b.name, b.var_id);
}

// Address expression of a dereference target, cast stripped, or
// nullptr when `e` is not a dereference.
const Expr* deref_addr(const Expr* e) {
    if (!e || e->kind != Expr::Kind::Unary) return nullptr;
    const auto& u = static_cast<const UnaryExpr&>(*e);
    if (u.op != UnaryOp::Deref || !u.operand) return nullptr;
    const Expr* addr = u.operand.get();
    if (addr->kind == Expr::Kind::Cast)
        addr = static_cast<const CastExpr*>(addr)->operand.get();
    return addr;
}

// Is `e` an lvalue that can be a memory-cell induction variable?
bool is_cell_lvalue(const Expr* e) {
    return e && (deref_addr(e) || e->kind == Expr::Kind::MemberAccess ||
                 e->kind == Expr::Kind::ArrayAccess);
}

// Does `e` read the induction variable (the same cell lvalue, for a
// memory-cell induction variable)?
bool expr_refs_induction(const Expr& e, const InitInfo& var) {
    if (!var.cell) return expr_refs_var(e, var.name, var.var_id);
    if (expr_equal(e, *var.cell)) return true;
    bool found = false;
    auto go = [&](const ExprPtr& p) {
        if (p && expr_refs_induction(*p, var)) found = true;
    };
    switch (e.kind) {
        case Expr::Kind::Binary: {
            const auto& b = static_cast<const BinaryExpr&>(e);
            go(b.lhs); go(b.rhs);
            break;
        }
        case Expr::Kind::Unary:
            go(static_cast<const UnaryExpr&>(e).operand);
            break;
        case Expr::Kind::Call: {
            const auto& c = static_cast<const CallExpr&>(e);
            go(c.callee);
            for (const auto& a : c.args) go(a);
            break;
        }
        case Expr::Kind::Cast:
            go(static_cast<const CastExpr&>(e).operand);
            break;
        case Expr::Kind::ArrayAccess: {
            const auto& a = static_cast<const ArrayAccess&>(e);
            go(a.base); go(a.index);
            break;
        }
        case Expr::Kind::MemberAccess:
            go(static_cast<const MemberAccess&>(e).base);
            break;
        case Expr::Kind::Assignment: {
            const auto& a = static_cast<const Assignment&>(e);
            go(a.target); go(a.value);
            break;
        }
        case Expr::Kind::Conditional: {
            const auto& c = static_cast<const ConditionalExpr&>(e);
            go(c.cond); go(c.then_expr); go(c.else_expr);
            break;
        }
        default:
            break;
    }
    return found;
}

// i = <expr>;   or   T i = <expr>;
std::optional<InitInfo> match_init(const StmtNode& s) {
    if (s.kind == StmtNode::Kind::VarDecl) {
        const auto& d = static_cast<const VarDeclStmt&>(s);
        if (!d.init || d.name.empty()) return std::nullopt;
        return InitInfo{d.name, d.var_id, true};
    }
    if (s.kind == StmtNode::Kind::ExprStmt) {
        const auto& e = static_cast<const ExprStmt&>(s);
        if (!e.expr || e.expr->kind != Expr::Kind::Assignment) return std::nullopt;
        const auto& a = static_cast<const Assignment&>(*e.expr);
        if (a.op != AssignOp::Assign || !a.target) return std::nullopt;
        if (is_cell_lvalue(a.target.get())) {
            InitInfo info;
            info.cell = a.target->clone();
            return info;
        }
        if (a.target->kind != Expr::Kind::Var) return std::nullopt;
        const auto& v = static_cast<const VarExpr&>(*a.target);
        if (v.name.empty()) return std::nullopt;
        return InitInfo{v.name, v.var_id, false};
    }
    return std::nullopt;
}

const Expr* init_rhs(const StmtNode& s) {
    if (s.kind == StmtNode::Kind::VarDecl)
        return static_cast<const VarDeclStmt&>(s).init.get();
    if (s.kind == StmtNode::Kind::ExprStmt) {
        const auto& e = static_cast<const ExprStmt&>(s);
        if (e.expr && e.expr->kind == Expr::Kind::Assignment)
            return static_cast<const Assignment&>(*e.expr).value.get();
    }
    return nullptr;
}

// A step statement writes one variable and reads it: i = i + 1,
// i += 2, i++, ++i. Returns the written variable.
std::optional<InitInfo> match_step(const StmtNode& s) {
    if (s.kind != StmtNode::Kind::ExprStmt) return std::nullopt;
    const auto& e = static_cast<const ExprStmt&>(s);
    if (!e.expr) return std::nullopt;
    if (e.expr->kind == Expr::Kind::Assignment) {
        const auto& a = static_cast<const Assignment&>(*e.expr);
        if (!a.target) return std::nullopt;
        if (is_cell_lvalue(a.target.get())) {
            InitInfo info;
            info.cell = a.target->clone();
            if (a.op == AssignOp::Assign &&
                !(a.value && expr_refs_induction(*a.value, info)))
                return std::nullopt;
            return info;
        }
        if (a.target->kind != Expr::Kind::Var) return std::nullopt;
        const auto& v = static_cast<const VarExpr&>(*a.target);
        if (v.name.empty()) return std::nullopt;
        // A plain i = <expr> is only an induction step if it reads i;
        // compound assignment reads it by construction.
        if (a.op == AssignOp::Assign &&
            !(a.value && expr_refs_var(*a.value, v.name, v.var_id)))
            return std::nullopt;
        return InitInfo{v.name, v.var_id, false};
    }
    if (e.expr->kind == Expr::Kind::Unary) {
        const auto& u = static_cast<const UnaryExpr&>(*e.expr);
        if (u.op != UnaryOp::PreInc && u.op != UnaryOp::PreDec &&
            u.op != UnaryOp::PostInc && u.op != UnaryOp::PostDec)
            return std::nullopt;
        if (!u.operand || u.operand->kind != Expr::Kind::Var) return std::nullopt;
        const auto& v = static_cast<const VarExpr&>(*u.operand);
        if (v.name.empty()) return std::nullopt;
        return InitInfo{v.name, v.var_id, false};
    }
    return std::nullopt;
}

// ---- read/write sets (by name: conservative across same-named ids) --
using VarSet = std::vector<std::string>;

bool set_has(const VarSet& s, const std::string& n) {
    return std::find(s.begin(), s.end(), n) != s.end();
}
void set_add(VarSet& s, const std::string& n) {
    if (!n.empty() && !set_has(s, n)) s.push_back(n);
}

void collect_reads_expr(const Expr& e, VarSet& out) {
    switch (e.kind) {
        case Expr::Kind::Var:
            set_add(out, static_cast<const VarExpr&>(e).name);
            break;
        case Expr::Kind::Binary: {
            const auto& b = static_cast<const BinaryExpr&>(e);
            if (b.lhs) collect_reads_expr(*b.lhs, out);
            if (b.rhs) collect_reads_expr(*b.rhs, out);
            break;
        }
        case Expr::Kind::Unary: {
            const auto& u = static_cast<const UnaryExpr&>(e);
            if (u.operand) collect_reads_expr(*u.operand, out);
            break;
        }
        case Expr::Kind::Call: {
            const auto& c = static_cast<const CallExpr&>(e);
            if (c.callee) collect_reads_expr(*c.callee, out);
            for (const auto& a : c.args)
                if (a) collect_reads_expr(*a, out);
            break;
        }
        case Expr::Kind::Cast: {
            const auto& c = static_cast<const CastExpr&>(e);
            if (c.operand) collect_reads_expr(*c.operand, out);
            break;
        }
        case Expr::Kind::ArrayAccess: {
            const auto& a = static_cast<const ArrayAccess&>(e);
            if (a.base) collect_reads_expr(*a.base, out);
            if (a.index) collect_reads_expr(*a.index, out);
            break;
        }
        case Expr::Kind::MemberAccess: {
            const auto& m = static_cast<const MemberAccess&>(e);
            if (m.base) collect_reads_expr(*m.base, out);
            break;
        }
        case Expr::Kind::Assignment: {
            const auto& a = static_cast<const Assignment&>(e);
            // The target root is written, not read (compound ops read
            // it); target subexpressions (index/base) are read.
            if (a.target) {
                if (a.target->kind == Expr::Kind::Var) {
                    if (a.op != AssignOp::Assign)
                        set_add(out, static_cast<const VarExpr&>(*a.target).name);
                } else {
                    collect_reads_expr(*a.target, out);
                }
            }
            if (a.value) collect_reads_expr(*a.value, out);
            break;
        }
        case Expr::Kind::Conditional: {
            const auto& c = static_cast<const ConditionalExpr&>(e);
            if (c.cond) collect_reads_expr(*c.cond, out);
            if (c.then_expr) collect_reads_expr(*c.then_expr, out);
            if (c.else_expr) collect_reads_expr(*c.else_expr, out);
            break;
        }
        default:
            break;
    }
}

void collect_reads_stmt(const StmtNode& s, VarSet& out) {
    auto expr = [&](const ExprPtr& e) {
        if (e) collect_reads_expr(*e, out);
    };
    auto block = [&](const Block* b) {
        if (!b) return;
        for (const auto& c : b->stmts)
            if (c) collect_reads_stmt(*c, out);
    };
    switch (s.kind) {
        case StmtNode::Kind::Block:
            block(&static_cast<const Block&>(s));
            break;
        case StmtNode::Kind::If: {
            const auto& i = static_cast<const IfStmt&>(s);
            expr(i.cond);
            block(i.then_block.get());
            block(i.else_block.get());
            break;
        }
        case StmtNode::Kind::Switch: {
            const auto& sw = static_cast<const SwitchStmt&>(s);
            expr(sw.expr);
            for (const auto& c : sw.cases) block(c.body.get());
            break;
        }
        case StmtNode::Kind::For: {
            const auto& f = static_cast<const ForStmt&>(s);
            if (f.init) collect_reads_stmt(*f.init, out);
            expr(f.cond);
            expr(f.step);
            block(f.body.get());
            break;
        }
        case StmtNode::Kind::While: {
            const auto& w = static_cast<const WhileStmt&>(s);
            expr(w.cond);
            block(w.body.get());
            break;
        }
        case StmtNode::Kind::DoWhile: {
            const auto& w = static_cast<const DoWhileStmt&>(s);
            expr(w.cond);
            block(w.body.get());
            break;
        }
        case StmtNode::Kind::Return:
            expr(static_cast<const ReturnStmt&>(s).value);
            break;
        case StmtNode::Kind::ExprStmt:
            expr(static_cast<const ExprStmt&>(s).expr);
            break;
        case StmtNode::Kind::VarDecl:
            expr(static_cast<const VarDeclStmt&>(s).init);
            break;
        default:
            break;
    }
}

// A load through an address-of-based address (a stack slot) cannot
// fault and has no observable effect beyond its value, unlike a
// general dereference.
bool addr_is_stack_based(const Expr& e) {
    if (e.kind == Expr::Kind::Unary &&
        static_cast<const UnaryExpr&>(e).op == UnaryOp::AddrOf)
        return true;
    if (e.kind == Expr::Kind::Cast)
        return addr_is_stack_based(
            *static_cast<const CastExpr&>(e).operand);
    if (e.kind == Expr::Kind::Binary) {
        const auto& b = static_cast<const BinaryExpr&>(e);
        return (b.lhs && addr_is_stack_based(*b.lhs)) ||
               (b.rhs && addr_is_stack_based(*b.rhs));
    }
    return false;
}

bool expr_has_deref(const Expr& e) {
    switch (e.kind) {
        case Expr::Kind::Unary: {
            const auto& u = static_cast<const UnaryExpr&>(e);
            if (u.op == UnaryOp::Deref)
                return !(u.operand && addr_is_stack_based(*u.operand));
            return u.operand && expr_has_deref(*u.operand);
        }
        case Expr::Kind::Binary: {
            const auto& b = static_cast<const BinaryExpr&>(e);
            return (b.lhs && expr_has_deref(*b.lhs)) ||
                   (b.rhs && expr_has_deref(*b.rhs));
        }
        case Expr::Kind::Call: {
            const auto& c = static_cast<const CallExpr&>(e);
            if (c.callee && expr_has_deref(*c.callee)) return true;
            for (const auto& a : c.args)
                if (a && expr_has_deref(*a)) return true;
            return false;
        }
        case Expr::Kind::Cast: {
            const auto& c = static_cast<const CastExpr&>(e);
            return c.operand && expr_has_deref(*c.operand);
        }
        case Expr::Kind::ArrayAccess: {
            const auto& a = static_cast<const ArrayAccess&>(e);
            // Subscripting a plain variable (array object) is a
            // stack/global load; through a deref/call it may fault.
            return !a.base || (a.base->kind != Expr::Kind::Var &&
                               a.base->kind != Expr::Kind::ArrayAccess &&
                               a.base->kind != Expr::Kind::MemberAccess);
        }
        case Expr::Kind::MemberAccess: {
            const auto& m = static_cast<const MemberAccess&>(e);
            // obj.field is an object load; obj->field may fault.
            return m.arrow;
        }
        case Expr::Kind::Assignment: {
            const auto& a = static_cast<const Assignment&>(e);
            return (a.target && a.target->kind != Expr::Kind::Var) ||
                   (a.value && expr_has_deref(*a.value));
        }
        case Expr::Kind::Conditional: {
            const auto& c = static_cast<const ConditionalExpr&>(e);
            return (c.cond && expr_has_deref(*c.cond)) ||
                   (c.then_expr && expr_has_deref(*c.then_expr)) ||
                   (c.else_expr && expr_has_deref(*c.else_expr));
        }
        default:
            return false;
    }
}

// A pure assignment to a plain variable: `v = <pure, no load>;` or a
// declaration with such an initializer. These are the only statements
// this pass drops or commutes.
struct PureAssign {
    std::string target;
    std::optional<uint32_t> var_id;
    const Expr* rhs = nullptr;
};

// A dead pure assignment may only be dropped when its target is a
// known SSA variable (bridge Defs always carry a var_id) and is not
// named like a recovered global (g_*/data_*): dropping a write to a
// global would be observable outside the function.
bool droppable_target(const PureAssign& pa) {
    return pa.var_id && pa.target.rfind("g_", 0) != 0 &&
           pa.target.rfind("data_", 0) != 0;
}

std::optional<PureAssign> match_pure_assign(const StmtNode& s) {
    if (s.kind == StmtNode::Kind::VarDecl) {
        const auto& d = static_cast<const VarDeclStmt&>(s);
        if (d.name.empty()) return std::nullopt;
        if (d.init && (expr_has_side_effects(*d.init) || expr_has_deref(*d.init)))
            return std::nullopt;
        return PureAssign{d.name, d.var_id, d.init.get()};
    }
    if (s.kind != StmtNode::Kind::ExprStmt) return std::nullopt;
    const auto& e = static_cast<const ExprStmt&>(s);
    if (!e.expr || e.expr->kind != Expr::Kind::Assignment) return std::nullopt;
    const auto& a = static_cast<const Assignment&>(*e.expr);
    if (!a.target || a.target->kind != Expr::Kind::Var || !a.value)
        return std::nullopt;
    if (expr_has_side_effects(*a.value) || expr_has_deref(*a.value))
        return std::nullopt;
    const auto& v = static_cast<const VarExpr&>(*a.target);
    if (v.name.empty()) return std::nullopt;
    return PureAssign{v.name, v.var_id, a.value.get()};
}

bool is_comment(const StmtPtr& s) {
    return s && s->kind == StmtNode::Kind::Comment;
}

// Every continue binding to this loop must be immediately preceded in
// its block by a statement identical to the step (the step then
// dominates that continue path). Collects those duplicate step
// statements for removal; returns false on the first continue that
// would skip the step. Nested loops capture their own continues; a
// switch does not. Continues in `exempt` (trailing continues at the
// body end, dropped by the conversion) are ignored.
bool collect_continue_duplicates(
    Block& block, const Expr& step_expr,
    std::vector<std::pair<Block*, size_t>>& dups,
    const std::vector<std::pair<Block*, size_t>>& exempt) {
    for (size_t i = 0; i < block.stmts.size(); ++i) {
        StmtNode* s = block.stmts[i].get();
        if (!s) continue;
        if (s->kind == StmtNode::Kind::Continue) {
            bool skip = false;
            for (const auto& e : exempt)
                if (e.first == &block && e.second == i) skip = true;
            if (skip) continue;
            size_t j = i;
            while (j > 0 && is_comment(block.stmts[j - 1])) --j;
            if (j == 0 || !block.stmts[j - 1] ||
                block.stmts[j - 1]->kind != StmtNode::Kind::ExprStmt)
                return false;
            const auto& prev = static_cast<const ExprStmt&>(*block.stmts[j - 1]);
            if (!prev.expr || !expr_equal(*prev.expr, step_expr)) return false;
            dups.push_back({&block, j - 1});
            continue;
        }
        switch (s->kind) {
            case StmtNode::Kind::Block:
                if (!collect_continue_duplicates(static_cast<Block&>(*s), step_expr,
                                                 dups, exempt))
                    return false;
                break;
            case StmtNode::Kind::If: {
                auto& ifs = static_cast<IfStmt&>(*s);
                if (ifs.then_block &&
                    !collect_continue_duplicates(*ifs.then_block, step_expr, dups,
                                                 exempt))
                    return false;
                if (ifs.else_block &&
                    !collect_continue_duplicates(*ifs.else_block, step_expr, dups,
                                                 exempt))
                    return false;
                break;
            }
            case StmtNode::Kind::Switch:
                for (auto& c : static_cast<SwitchStmt&>(*s).cases)
                    if (c.body &&
                        !collect_continue_duplicates(*c.body, step_expr, dups,
                                                     exempt))
                        return false;
                break;
            default:
                break;  // nested loops own their continues
        }
    }
    return true;
}

ExprPtr negate_cond(ExprPtr cond) {
    if (!cond) return cond;
    if (cond->kind == Expr::Kind::Binary) {
        auto& b = static_cast<BinaryExpr&>(*cond);
        if (auto neg = negate_compare(b.op)) {
            b.op = *neg;
            return cond;
        }
    }
    if (cond->kind == Expr::Kind::Unary) {
        auto& u = static_cast<UnaryExpr&>(*cond);
        if (u.op == UnaryOp::LogicalNot && u.operand)
            return std::move(u.operand);
    }
    Origin origin = cond->origin;
    return UnaryExpr::make(UnaryOp::LogicalNot, std::move(cond),
                           TypeRef::integer(4, true), origin);
}

bool cond_is_const(const Expr* e, bool& value) {
    if (!e) return false;
    auto v = const_eval(*e);
    if (!v) return false;
    value = *v != 0;
    return true;
}

// ---- step location -------------------------------------------------
// Where the step lives in the loop body and what must be removed or
// kept around it. Indices refer to `body` (or the nested block /
// if-arms for the wrapped forms) and are only mutated on conversion.
struct StepSite {
    InitInfo var;
    Block* block = nullptr;   // block directly holding the step stmt
    size_t idx = 0;           // step stmt index in `block`
    // Trailing if/else form: step at the end of both arms.
    bool both_arms = false;
    Block* arm_then = nullptr;
    Block* arm_else = nullptr;
    size_t arm_then_idx = 0;
    size_t arm_else_idx = 0;
    // Split-through-temporary form: tmp = rhs(i); i = tmp;
    bool via_tmp = false;
    size_t tmp_idx = 0;       // the tmp assignment, before idx
    // Statements after the step in `block` (trailing region), and
    // which of them are dropped on conversion (dead pure assigns and
    // trailing continues); the rest stay and commute with the step.
    std::vector<size_t> trailing_drop;
    std::vector<std::pair<Block*, size_t>> trailing_continues;
    const Expr* step_expr = nullptr;  // borrowed, for validation
    ExprPtr synthesized;              // via_tmp: the real step expr
};

// Last index in `block` that is not a comment/continue, or npos.
size_t last_real_stmt(const Block& block) {
    size_t i = block.stmts.size();
    while (i > 0) {
        const StmtPtr& s = block.stmts[i - 1];
        if (s && s->kind != StmtNode::Kind::Comment &&
            s->kind != StmtNode::Kind::Continue)
            return i - 1;
        --i;
    }
    return size_t(-1);
}

// Substitute pure temporary definitions into an expression
// (bounded rounds). Used for step synthesis and for a head-break
// condition that reads a temporary defined by the pre-assignments.
void substitute_defs(ExprPtr& expr,
                     const std::map<std::string, const Expr*>& defs,
                     const std::string& keep_name) {
    for (int round = 0; round < 4; ++round) {
        bool changed = false;
        std::function<void(ExprPtr&)> subst = [&](ExprPtr& p) {
            if (!p) return;
            if (p->kind == Expr::Kind::Var) {
                const auto& v = static_cast<const VarExpr&>(*p);
                auto it = defs.find(v.name);
                if (it != defs.end() && v.name != keep_name) {
                    p = it->second->clone();
                    changed = true;
                    return;
                }
            }
            auto go = [&](ExprPtr& q) { subst(q); };
            switch (p->kind) {
                case Expr::Kind::Binary: {
                    auto& b = static_cast<BinaryExpr&>(*p);
                    go(b.lhs); go(b.rhs);
                    break;
                }
                case Expr::Kind::Unary:
                    go(static_cast<UnaryExpr&>(*p).operand);
                    break;
                case Expr::Kind::Cast:
                    go(static_cast<CastExpr&>(*p).operand);
                    break;
                case Expr::Kind::Call: {
                    auto& c = static_cast<CallExpr&>(*p);
                    go(c.callee);
                    for (auto& arg : c.args) go(arg);
                    break;
                }
                case Expr::Kind::ArrayAccess: {
                    auto& aa = static_cast<ArrayAccess&>(*p);
                    go(aa.base); go(aa.index);
                    break;
                }
                case Expr::Kind::MemberAccess:
                    go(static_cast<MemberAccess&>(*p).base);
                    break;
                case Expr::Kind::Conditional: {
                    auto& c = static_cast<ConditionalExpr&>(*p);
                    go(c.cond); go(c.then_expr); go(c.else_expr);
                    break;
                }
                default:
                    break;
            }
        };
        subst(expr);
        if (!changed) break;
    }
}

// Find candidate steps in the trailing region of `body`: a step
// statement with only comments, continues and pure assignments after
// it (at most kTrailing statements), possibly wrapped in a trailing
// nested block or duplicated at the end of both arms of a trailing
// if/else, or split through a temporary. Candidates are returned
// closest-to-the-end first.
std::vector<StepSite> find_step_candidates(Block& body) {
    std::vector<StepSite> out;
    const size_t kTrailing = 8;
    auto scan_block = [&](Block& block, bool top_level) {
        size_t end = block.stmts.size();
        size_t scanned = 0;
        for (size_t pos = end; pos > 0 && scanned <= kTrailing; --pos) {
            size_t i = pos - 1;
            const StmtPtr& s = block.stmts[i];
            if (!s || is_comment(s) || s->kind == StmtNode::Kind::Continue)
                continue;
            ++scanned;
            if (auto step = match_step(*s)) {
                StepSite site;
                site.var = clone_init(*step);
                site.block = &block;
                site.idx = i;
                site.step_expr =
                    static_cast<const ExprStmt&>(*s).expr.get();
                out.push_back(std::move(site));
                continue;
            }
            // Step through a load temporary in the RHS:
            // u = *cell; *cell = u + 1; (or i = u + 1 with u = i).
            // Substituting the pure definition gives the step.
            if (s->kind == StmtNode::Kind::ExprStmt) {
                const auto& e = static_cast<const ExprStmt&>(*s);
                if (e.expr && e.expr->kind == Expr::Kind::Assignment) {
                    const auto& a = static_cast<const Assignment&>(*e.expr);
                    if (a.op == AssignOp::Assign && a.target && a.value &&
                        (a.target->kind == Expr::Kind::Var ||
                         is_cell_lvalue(a.target.get())) &&
                        !expr_has_side_effects(*a.value)) {
                        InitInfo dst;
                        if (is_cell_lvalue(a.target.get())) {
                            dst.cell = a.target->clone();
                        } else {
                            const auto& dv =
                                static_cast<const VarExpr&>(*a.target);
                            dst.name = dv.name;
                            dst.var_id = dv.var_id;
                        }
                        std::map<std::string, const Expr*> defs;
                        for (size_t j = i; j > 0 && i - j < 6; --j) {
                            const StmtPtr& prev = block.stmts[j - 1];
                            if (!prev || is_comment(prev)) continue;
                            auto pa = match_pure_assign(*prev);
                            if (!pa || !pa->rhs) break;
                            if (!defs.count(pa->target))
                                defs[pa->target] = pa->rhs;
                        }
                        ExprPtr expr = a.value->clone();
                        for (int round = 0; round < 4; ++round) {
                            bool changed = false;
                            std::function<void(ExprPtr&)> subst =
                                [&](ExprPtr& p) {
                                    if (!p) return;
                                    if (p->kind == Expr::Kind::Var) {
                                        const auto& v =
                                            static_cast<const VarExpr&>(*p);
                                        auto it = defs.find(v.name);
                                        if (it != defs.end() &&
                                            v.name != dst.name) {
                                            p = it->second->clone();
                                            changed = true;
                                            return;
                                        }
                                    }
                                    auto go = [&](ExprPtr& q) { subst(q); };
                                    switch (p->kind) {
                                        case Expr::Kind::Binary: {
                                            auto& b = static_cast<BinaryExpr&>(*p);
                                            go(b.lhs); go(b.rhs);
                                            break;
                                        }
                                        case Expr::Kind::Unary:
                                            go(static_cast<UnaryExpr&>(*p).operand);
                                            break;
                                        case Expr::Kind::Cast:
                                            go(static_cast<CastExpr&>(*p).operand);
                                            break;
                                        case Expr::Kind::Call: {
                                            auto& c = static_cast<CallExpr&>(*p);
                                            go(c.callee);
                                            for (auto& arg : c.args) go(arg);
                                            break;
                                        }
                                        case Expr::Kind::ArrayAccess: {
                                            auto& aa = static_cast<ArrayAccess&>(*p);
                                            go(aa.base); go(aa.index);
                                            break;
                                        }
                                        case Expr::Kind::MemberAccess:
                                            go(static_cast<MemberAccess&>(*p).base);
                                            break;
                                        case Expr::Kind::Conditional: {
                                            auto& c = static_cast<ConditionalExpr&>(*p);
                                            go(c.cond); go(c.then_expr); go(c.else_expr);
                                            break;
                                        }
                                        default:
                                            break;
                                    }
                                };
                            subst(expr);
                            if (!changed) break;
                        }
                        if (expr_refs_induction(*expr, dst) &&
                            !expr_refs_induction(*a.value, dst) &&
                            !expr_has_side_effects(*expr)) {
                            StepSite site;
                            site.var = clone_init(dst);
                            site.block = &block;
                            site.idx = i;
                            auto assign = Assignment::make(
                                a.target->clone(), std::move(expr),
                                AssignOp::Assign, s->origin);
                            site.synthesized = std::move(assign);
                            site.step_expr = site.synthesized.get();
                            out.push_back(std::move(site));
                            continue;
                        }
                    }
                }
            }
            // Split through temporaries: tmp = rhs(i); i = tmp; and
            // the chained form the bridge produces for a memory
            // cell (u = *cell; tmp = u + 1; *cell = tmp;). The
            // step expression is synthesised by substituting the
            // pure temporary definitions; the definitions stay in
            // the body (pure, hence harmless) unless the single-
            // temporary form proves the temporary dead.
            if (s->kind == StmtNode::Kind::ExprStmt) {
                const auto& e = static_cast<const ExprStmt&>(*s);
                if (e.expr && e.expr->kind == Expr::Kind::Assignment) {
                    const auto& a = static_cast<const Assignment&>(*e.expr);
                    if (a.op == AssignOp::Assign && a.target && a.value &&
                        a.value->kind == Expr::Kind::Var &&
                        (a.target->kind == Expr::Kind::Var ||
                         is_cell_lvalue(a.target.get()))) {
                        InitInfo dst;
                        if (is_cell_lvalue(a.target.get())) {
                            dst.cell = a.target->clone();
                        } else {
                            const auto& dv =
                                static_cast<const VarExpr&>(*a.target);
                            dst.name = dv.name;
                            dst.var_id = dv.var_id;
                        }
                        const auto& tmp = static_cast<const VarExpr&>(*a.value);
                        if (dst.cell || !same_var(dst.name, dst.var_id,
                                                  tmp.name, tmp.var_id)) {
                            // Pure assignments immediately before the
                            // step, by target name.
                            std::map<std::string, const Expr*> defs;
                            std::map<std::string, size_t> def_idx;
                            for (size_t j = i; j > 0 && i - j < 6; --j) {
                                const StmtPtr& prev = block.stmts[j - 1];
                                if (!prev || is_comment(prev)) continue;
                                auto pa = match_pure_assign(*prev);
                                if (!pa || !pa->rhs) break;
                                if (!defs.count(pa->target)) {
                                    defs[pa->target] = pa->rhs;
                                    def_idx[pa->target] = j - 1;
                                }
                            }
                            auto dit = defs.find(tmp.name);
                            if (dit != defs.end()) {
                                ExprPtr expr = dit->second->clone();
                                // Substitute temporary definitions
                                // (bounded; pure RHS only).
                                for (int round = 0; round < 4; ++round) {
                                    bool changed = false;
                                    std::function<void(ExprPtr&)> subst =
                                        [&](ExprPtr& p) {
                                            if (!p) return;
                                            if (p->kind == Expr::Kind::Var) {
                                                const auto& v =
                                                    static_cast<const VarExpr&>(*p);
                                                auto it = defs.find(v.name);
                                                if (it != defs.end() &&
                                                    v.name != dst.name) {
                                                    p = it->second->clone();
                                                    changed = true;
                                                    return;
                                                }
                                            }
                                            auto go = [&](ExprPtr& q) { subst(q); };
                                            switch (p->kind) {
                                                case Expr::Kind::Binary: {
                                                    auto& b = static_cast<BinaryExpr&>(*p);
                                                    go(b.lhs); go(b.rhs);
                                                    break;
                                                }
                                                case Expr::Kind::Unary:
                                                    go(static_cast<UnaryExpr&>(*p).operand);
                                                    break;
                                                case Expr::Kind::Cast:
                                                    go(static_cast<CastExpr&>(*p).operand);
                                                    break;
                                                case Expr::Kind::Call: {
                                                    auto& c = static_cast<CallExpr&>(*p);
                                                    go(c.callee);
                                                    for (auto& arg : c.args) go(arg);
                                                    break;
                                                }
                                                case Expr::Kind::ArrayAccess: {
                                                    auto& aa = static_cast<ArrayAccess&>(*p);
                                                    go(aa.base); go(aa.index);
                                                    break;
                                                }
                                                case Expr::Kind::MemberAccess:
                                                    go(static_cast<MemberAccess&>(*p).base);
                                                    break;
                                                case Expr::Kind::Conditional: {
                                                    auto& c = static_cast<ConditionalExpr&>(*p);
                                                    go(c.cond); go(c.then_expr); go(c.else_expr);
                                                    break;
                                                }
                                                default:
                                                    break;
                                            }
                                        };
                                    subst(expr);
                                    if (!changed) break;
                                }
                                if (expr_refs_induction(*expr, dst) &&
                                    !expr_has_side_effects(*expr)) {
                                    StepSite site;
                                    site.var = clone_init(dst);
                                    site.block = &block;
                                    site.idx = i;
                                    // Single-temporary form: the
                                    // definition is removed with the
                                    // step when provably dead.
                                    size_t j = i;
                                    while (j > 0 && is_comment(block.stmts[j - 1]))
                                        --j;
                                    if (j > 0 && def_idx[tmp.name] == j - 1 &&
                                        expr_refs_induction(*dit->second, dst)) {
                                        site.via_tmp = true;
                                        site.tmp_idx = j - 1;
                                    }
                                    auto assign = Assignment::make(
                                        a.target->clone(), std::move(expr),
                                        AssignOp::Assign, s->origin);
                                    site.synthesized = std::move(assign);
                                    site.step_expr = site.synthesized.get();
                                    out.push_back(std::move(site));
                                    continue;
                                }
                            }
                        }
                    }
                }
            }
            if (!match_pure_assign(*s)) {
                // A non-pure, non-step statement bounds the trailing
                // region: no step before it can move to the header.
                if (!top_level || i + 1 == end) {
                    // Still allow wrapped forms at the very end.
                }
                break;
            }
        }
    };
    scan_block(body, true);
    // Wrapped forms at the very end of the body.
    size_t last = last_real_stmt(body);
    if (last != size_t(-1) && body.stmts[last]) {
        StmtNode& s = *body.stmts[last];
        if (s.kind == StmtNode::Kind::Block) {
            scan_block(static_cast<Block&>(s), false);
        } else if (s.kind == StmtNode::Kind::If) {
            auto& ifs = static_cast<IfStmt&>(s);
            if (ifs.then_block && ifs.else_block) {
                size_t ti = last_real_stmt(*ifs.then_block);
                size_t ei = last_real_stmt(*ifs.else_block);
                if (ti != size_t(-1) && ei != size_t(-1) &&
                    ifs.then_block->stmts[ti] && ifs.else_block->stmts[ei]) {
                    auto ts = match_step(*ifs.then_block->stmts[ti]);
                    auto es = match_step(*ifs.else_block->stmts[ei]);
                    if (ts && es &&
                        same_induction(*ts, *es)) {
                        const Expr& te = *static_cast<const ExprStmt&>(
                                              *ifs.then_block->stmts[ti])
                                              .expr;
                        const Expr& ee = *static_cast<const ExprStmt&>(
                                              *ifs.else_block->stmts[ei])
                                              .expr;
                        if (expr_equal(te, ee)) {
                            StepSite site;
                            site.var = clone_init(*ts);
                            site.block = &body;
                            site.idx = last;
                            site.both_arms = true;
                            site.arm_then = ifs.then_block.get();
                            site.arm_else = ifs.else_block.get();
                            site.arm_then_idx = ti;
                            site.arm_else_idx = ei;
                            site.step_expr = &te;
                            out.push_back(std::move(site));
                        }
                    }
                }
            }
        }
    }
    return out;
}

// Validate (and classify) the statements after the step in its
// block. `body` is the whole loop body, `suffix_reads` the variables
// read after the loop. Fills site.trailing_drop /
// trailing_continues. Returns false when a trailing statement cannot
// be dropped or commuted past the step.
bool validate_trailing(StepSite& site, Block& body, const VarSet& suffix_reads) {
    Block& block = *site.block;
    const size_t step_end = site.both_arms ? site.idx + 1 : site.idx + 1;
    // Collect trailing statements.
    struct Trail {
        size_t idx;
        std::optional<PureAssign> pure;
        bool is_continue = false;
    };
    std::vector<Trail> trail;
    for (size_t i = step_end; i < block.stmts.size(); ++i) {
        const StmtPtr& s = block.stmts[i];
        if (!s || is_comment(s)) continue;
        if (s->kind == StmtNode::Kind::Continue) {
            trail.push_back(Trail{i, std::nullopt, true});
            continue;
        }
        auto pa = match_pure_assign(*s);
        if (!pa) return false;  // label/goto/control/call: cannot move
        trail.push_back(Trail{i, pa, false});
    }
    if (site.both_arms) {
        // Trailing continues inside the arms after the step are
        // redundant too; anything else after an arm step rejects.
        for (auto [arm, aidx] : {std::pair<Block*, size_t>{site.arm_then, site.arm_then_idx},
                                 std::pair<Block*, size_t>{site.arm_else, site.arm_else_idx}}) {
            for (size_t i = aidx + 1; i < arm->stmts.size(); ++i) {
                const StmtPtr& s = arm->stmts[i];
                if (!s || is_comment(s)) continue;
                if (s->kind == StmtNode::Kind::Continue) {
                    site.trailing_continues.push_back({arm, i});
                    continue;
                }
                return false;
            }
        }
    }
    // Variables read outside the trailing region: the rest of the
    // body plus the suffix. A trailing pure assignment whose target
    // is read nowhere outside the trailing region (and only by
    // other dropped trailing assignments inside it) is dead: this
    // is the condition-temporary chain of a rotated loop.
    VarSet outside_reads = suffix_reads;
    {
        // Reads in the body excluding the trailing statements
        // themselves: walk the body and skip trail indices in
        // `block` by temporarily using identity of statements.
        std::vector<const StmtNode*> trail_stmts;
        for (const auto& t : trail) trail_stmts.push_back(block.stmts[t.idx].get());
        std::function<void(const Block&)> walk = [&](const Block& b) {
            for (const auto& s : b.stmts) {
                if (!s) continue;
                bool is_trail = false;
                for (const StmtNode* t : trail_stmts)
                    if (t == s.get()) is_trail = true;
                if (is_trail) continue;
                if (s->kind == StmtNode::Kind::Block) {
                    walk(static_cast<const Block&>(*s));
                } else {
                    collect_reads_stmt(*s, outside_reads);
                }
            }
        };
        walk(body);
    }
    // Iteratively mark dead trailing assignments.
    std::vector<bool> drop(trail.size(), false);
    bool changed = true;
    while (changed) {
        changed = false;
        for (size_t k = 0; k < trail.size(); ++k) {
            if (drop[k] || trail[k].is_continue || !trail[k].pure) continue;
            const std::string& target = trail[k].pure->target;
            if (!droppable_target(*trail[k].pure)) continue;
            if (!site.var.cell && target == site.var.name)
                continue;  // writes induction var
            if (set_has(outside_reads, target)) continue;
            bool read_by_kept = false;
            for (size_t m = 0; m < trail.size(); ++m) {
                if (m == k || drop[m] || trail[m].is_continue || !trail[m].pure)
                    continue;
                VarSet reads;
                if (trail[m].pure->rhs) collect_reads_expr(*trail[m].pure->rhs, reads);
                if (set_has(reads, target)) read_by_kept = true;
            }
            if (!read_by_kept) {
                drop[k] = true;
                changed = true;
            }
        }
    }
    VarSet step_reads;
    if (site.step_expr) collect_reads_expr(*site.step_expr, step_reads);
    for (size_t k = 0; k < trail.size(); ++k) {
        if (trail[k].is_continue) {
            site.trailing_drop.push_back(trail[k].idx);
            site.trailing_continues.push_back({&block, trail[k].idx});
            continue;
        }
        if (drop[k]) {
            site.trailing_drop.push_back(trail[k].idx);
            continue;
        }
        // Kept: it will run before the header step instead of after
        // the body step. Safe only if it neither reads nor writes
        // the induction variable, the step does not read its target,
        // and the step itself is side-effect free.
        const PureAssign& pa = *trail[k].pure;
        if (!site.var.cell && pa.target == site.var.name) return false;
        VarSet reads;
        if (pa.rhs) collect_reads_expr(*pa.rhs, reads);
        if (!site.var.cell && set_has(reads, site.var.name)) return false;
        if (pa.rhs && expr_refs_induction(*pa.rhs, site.var))
            return false;
        if (site.var.cell) {
            VarSet addr_reads;
            collect_reads_expr(*site.var.cell, addr_reads);
            if (set_has(addr_reads, pa.target)) return false;
        }
        if (set_has(step_reads, pa.target)) return false;
        if (site.step_expr && expr_has_side_effects(*site.step_expr))
            return false;
    }
    return true;
}

// ---- loop shape extraction -----------------------------------------
struct LoopShape {
    Block* body = nullptr;
    ExprPtr cond;          // owned clone for validation; moved on convert
    bool cond_owned = false;
    // Head-break form bookkeeping.
    bool head_break = false;
    size_t head_idx = 0;               // the if-break in body
    bool break_in_then = true;
    std::vector<size_t> break_arm_drop;  // dead assigns before break
    size_t pre_count = 0;              // pure assigns before head if
    // Guard form: the loop sits inside an if arm in the parent.
    bool guarded = false;
    Origin origin;
};

// Try to read `stmt` (a While, or an If guarding a DoWhile/While) as
// a loop candidate. Returns false when it is not a candidate shape
// at all; validation against init/step happens later.
bool extract_loop_shape(StmtNode& stmt, LoopShape& shape,
                        const VarSet& suffix_reads) {
    if (stmt.kind == StmtNode::Kind::While) {
        auto& w = static_cast<WhileStmt&>(stmt);
        if (!w.body || !w.cond) return false;
        bool const_val = false;
        if (!cond_is_const(w.cond.get(), const_val)) {
            shape.body = w.body.get();
            shape.cond = w.cond->clone();
            shape.origin = w.origin;
            return true;
        }
        if (!const_val) return false;  // while (0): not a loop
        // while (1): look for a head if-break after pure pre-assigns.
        Block& body = *w.body;
        size_t h = 0;
        while (h < body.stmts.size()) {
            const StmtPtr& s = body.stmts[h];
            if (!s || is_comment(s)) { ++h; continue; }
            if (match_pure_assign(*s)) { ++h; continue; }
            break;
        }
        if (h >= body.stmts.size() || !body.stmts[h] ||
            body.stmts[h]->kind != StmtNode::Kind::If) {
            return false;
        }
        auto& ifs = static_cast<IfStmt&>(*body.stmts[h]);
        if (!ifs.cond || expr_has_side_effects(*ifs.cond)) return false;
        auto break_arm = [&](Block* arm, std::vector<size_t>& drop) {
            if (!arm) return false;
            size_t last = last_real_stmt(*arm);
            if (last == size_t(-1) || !arm->stmts[last] ||
                arm->stmts[last]->kind != StmtNode::Kind::Break)
                return false;
            // Pure assigns before the break run on the exit path;
            // they may only be dropped when their targets are not
            // read after the loop.
            for (size_t i = 0; i < arm->stmts.size(); ++i) {
                if (i == last) continue;
                const StmtPtr& s = arm->stmts[i];
                if (!s || is_comment(s)) continue;
                auto pa = match_pure_assign(*s);
                if (!pa || !droppable_target(*pa) ||
                    set_has(suffix_reads, pa->target))
                    return false;
                drop.push_back(i);
            }
            return true;
        };
        std::vector<size_t> drop;
        bool in_then = false;
        if (break_arm(ifs.then_block.get(), drop)) {
            in_then = true;
        } else {
            drop.clear();
            if (!break_arm(ifs.else_block.get(), drop)) return false;
            in_then = false;
        }
        // The non-break arm, if any, becomes the head of the body;
        // it must not contain a label (a jump into it would skip
        // the condition test in the while form).
        Block* other = in_then ? ifs.else_block.get() : ifs.then_block.get();
        if (other) {
            for (const auto& s : other->stmts)
                if (s && contains_label(*s)) return false;
        }
        shape.body = &body;
        shape.head_break = true;
        shape.head_idx = h;
        shape.break_in_then = in_then;
        shape.break_arm_drop = drop;
        shape.pre_count = h;
        shape.cond = in_then ? negate_cond(ifs.cond->clone())
                             : ifs.cond->clone();
        shape.origin = w.origin;
        return true;
    }
    if (stmt.kind == StmtNode::Kind::If) {
        auto& ifs = static_cast<IfStmt&>(stmt);
        if (!ifs.cond || expr_has_side_effects(*ifs.cond)) return false;
        auto arm_loop = [&](Block* arm) -> StmtNode* {
            if (!arm) return nullptr;
            StmtNode* found = nullptr;
            for (const auto& s : arm->stmts) {
                if (!s || is_comment(s)) continue;
                if (found) return nullptr;
                found = s.get();
            }
            if (found && (found->kind == StmtNode::Kind::DoWhile ||
                          found->kind == StmtNode::Kind::While))
                return found;
            return nullptr;
        };
        auto arm_empty = [&](Block* arm) {
            if (!arm) return true;
            for (const auto& s : arm->stmts)
                if (s && !is_comment(s)) return false;
            return true;
        };
        StmtNode* loop = arm_loop(ifs.then_block.get());
        bool in_then = true;
        if (!loop || !arm_empty(ifs.else_block.get())) {
            loop = arm_loop(ifs.else_block.get());
            in_then = false;
            if (!loop || !arm_empty(ifs.then_block.get())) return false;
        }
        Expr* loop_cond = nullptr;
        Block* loop_body = nullptr;
        if (loop->kind == StmtNode::Kind::DoWhile) {
            auto& dw = static_cast<DoWhileStmt&>(*loop);
            loop_cond = dw.cond.get();
            loop_body = dw.body.get();
        } else {
            auto& wl = static_cast<WhileStmt&>(*loop);
            loop_cond = wl.cond.get();
            loop_body = wl.body.get();
        }
        if (!loop_cond || !loop_body) return false;
        bool const_val = false;
        if (cond_is_const(loop_cond, const_val)) return false;
        if (expr_has_side_effects(*loop_cond)) return false;
        // Guard must be the loop condition (then arm) or its
        // negation (else arm), structurally.
        ExprPtr expected = in_then ? loop_cond->clone()
                                   : negate_cond(loop_cond->clone());
        if (!expr_equal(*expected, *ifs.cond)) return false;
        shape.body = loop_body;
        shape.cond = loop_cond->clone();
        shape.guarded = true;
        shape.origin = stmt.origin;
        shape.origin.merge(loop->origin);
        return true;
    }
    return false;
}


// The codegen materialisation repair substitutes a subexpression
// whose SSA value has a Def site with that Def's variable. That is
// only valid when the Def dominates the use: a condition/step moved
// into a for header is evaluated before the body, so any value
// defined by an assignment inside the body (the condition/step
// temporaries of the structurizer shape) must not be substituted
// there. Clearing those ssa_value tags makes the repair expand the
// expression against the variable cells, which hold exactly the
// values the original head/tail test observed at that point.
void collect_defined_values(const Block& block, std::vector<uint32_t>& out) {
    std::function<void(const StmtNode&)> walk = [&](const StmtNode& s) {
        auto note = [&](const ExprPtr& e) {
            if (e && e->ssa_value) out.push_back(*e->ssa_value);
        };
        auto blk = [&](const Block* b) {
            if (!b) return;
            for (const auto& c : b->stmts)
                if (c) walk(*c);
        };
        switch (s.kind) {
            case StmtNode::Kind::Block:
                blk(&static_cast<const Block&>(s));
                break;
            case StmtNode::Kind::If: {
                const auto& i = static_cast<const IfStmt&>(s);
                blk(i.then_block.get());
                blk(i.else_block.get());
                break;
            }
            case StmtNode::Kind::Switch:
                for (const auto& c : static_cast<const SwitchStmt&>(s).cases)
                    blk(c.body.get());
                break;
            case StmtNode::Kind::For: {
                const auto& f = static_cast<const ForStmt&>(s);
                if (f.init) walk(*f.init);
                blk(f.body.get());
                break;
            }
            case StmtNode::Kind::While:
                blk(static_cast<const WhileStmt&>(s).body.get());
                break;
            case StmtNode::Kind::DoWhile:
                blk(static_cast<const DoWhileStmt&>(s).body.get());
                break;
            case StmtNode::Kind::ExprStmt: {
                const auto& e = static_cast<const ExprStmt&>(s);
                if (e.expr && e.expr->kind == Expr::Kind::Assignment)
                    note(static_cast<const Assignment&>(*e.expr).value);
                break;
            }
            case StmtNode::Kind::VarDecl:
                note(static_cast<const VarDeclStmt&>(s).init);
                break;
            default:
                break;
        }
    };
    for (const auto& s : block.stmts)
        if (s) walk(*s);
}

void strip_defined_ssa(Expr& e, const std::vector<uint32_t>& defined) {
    if (e.ssa_value &&
        std::find(defined.begin(), defined.end(), *e.ssa_value) != defined.end())
        e.ssa_value = std::nullopt;
    auto go = [&](ExprPtr& p) {
        if (p) strip_defined_ssa(*p, defined);
    };
    switch (e.kind) {
        case Expr::Kind::Binary: {
            auto& b = static_cast<BinaryExpr&>(e);
            go(b.lhs); go(b.rhs);
            break;
        }
        case Expr::Kind::Unary:
            go(static_cast<UnaryExpr&>(e).operand);
            break;
        case Expr::Kind::Call: {
            auto& c = static_cast<CallExpr&>(e);
            go(c.callee);
            for (auto& a : c.args) go(a);
            break;
        }
        case Expr::Kind::Cast:
            go(static_cast<CastExpr&>(e).operand);
            break;
        case Expr::Kind::ArrayAccess: {
            auto& a = static_cast<ArrayAccess&>(e);
            go(a.base); go(a.index);
            break;
        }
        case Expr::Kind::MemberAccess:
            go(static_cast<MemberAccess&>(e).base);
            break;
        case Expr::Kind::Assignment: {
            auto& a = static_cast<Assignment&>(e);
            go(a.target); go(a.value);
            break;
        }
        case Expr::Kind::Conditional: {
            auto& c = static_cast<ConditionalExpr&>(e);
            go(c.cond); go(c.then_expr); go(c.else_expr);
            break;
        }
        default:
            break;
    }
}

enum class ForAttempt { NotCandidate, Skipped, Converted };

// Attempt to convert the loop at parent.stmts[loop_idx], with the
// statements before it in `preceding` (already-emitted siblings,
// where the init is searched) and the statements after it in the
// parent available from loop_idx+1 for suffix checks. On Converted,
// `out_for` holds the ForStmt and `init_pos` the index of the init
// statement inside `preceding` (to erase); the loop statement itself
// is consumed by the caller.
ForAttempt try_for_recovery(std::vector<StmtPtr>& preceding, Block& parent,
                            size_t loop_idx,
                            std::unique_ptr<ForStmt>& out_for,
                            size_t& init_pos) {
    StmtNode& stmt = *parent.stmts[loop_idx];
    VarSet suffix_reads;
    for (size_t i = loop_idx + 1; i < parent.stmts.size(); ++i)
        if (parent.stmts[i]) collect_reads_stmt(*parent.stmts[i], suffix_reads);

    LoopShape shape;
    if (!extract_loop_shape(stmt, shape, suffix_reads)) {
        return ForAttempt::NotCandidate;
    }
    if (!shape.body || shape.body->stmts.empty())
        return ForAttempt::NotCandidate;

    auto candidates = find_step_candidates(*shape.body);
    if (candidates.empty()) return ForAttempt::NotCandidate;


    // Adjacent init (for skipped accounting / shape recognition).
    std::optional<InitInfo> adjacent_init;
    for (size_t i = preceding.size(); i > 0; --i) {
        const StmtPtr& s = preceding[i - 1];
        if (!s || is_comment(s)) continue;
        adjacent_init = match_init(*s);
        break;
    }

    // Choose the candidate whose variable the condition reads and
    // which has an init before the loop; fall back to the first
    // candidate for skipped accounting.
    struct Choice {
        StepSite* site = nullptr;
        size_t init_idx = size_t(-1);
        InitInfo init;
    };
    auto find_init = [&](const InitInfo& var, size_t& idx,
                         InitInfo& info) -> bool {
        // Scan backwards over pure assignments (at most 8) for an
        // init of `var`; intervening statements must commute with
        // moving the init into the for header.
        size_t scanned = 0;
        for (size_t pos = preceding.size(); pos > 0 && scanned <= 8; --pos) {
            size_t i = pos - 1;
            const StmtPtr& s = preceding[i];
            if (!s || is_comment(s)) continue;
            ++scanned;
            auto init = match_init(*s);
            if (init && same_induction(*init, var)) {
                // Validate intervening statements.
                const Expr* rhs = init_rhs(*s);
                VarSet rhs_reads;
                if (rhs) collect_reads_expr(*rhs, rhs_reads);
                bool intervening = false;
                for (size_t k = i + 1; k < preceding.size(); ++k) {
                    const StmtPtr& t = preceding[k];
                    if (!t || is_comment(t)) continue;
                    intervening = true;
                    auto pa = match_pure_assign(*t);
                    if (!pa) return false;
                    if (!var.cell && pa->target == var.name) return false;
                    if (set_has(rhs_reads, pa->target)) return false;
                    VarSet reads;
                    if (pa->rhs) collect_reads_expr(*pa->rhs, reads);
                    if (!var.cell && set_has(reads, var.name)) return false;
                    if (pa->rhs && expr_refs_induction(*pa->rhs, var))
                        return false;
                    if (var.cell) {
                        VarSet addr_reads;
                        collect_reads_expr(*var.cell, addr_reads);
                        if (set_has(addr_reads, pa->target)) return false;
                    }
                }
                if (intervening && rhs && expr_has_side_effects(*rhs))
                    return false;
                idx = i;
                info = clone_init(*init);
                return true;
            }
            if (!match_pure_assign(*s)) return false;
            // An assignment to the induction variable that is not a
            // plain init (compound) bounds the search.
            auto pa = match_pure_assign(*s);
            if (pa && !var.cell && pa->target == var.name) return false;
        }
        return false;
    };

    if (shape.head_break && shape.cond) {
        // The head condition may read a temporary defined by the
        // pre-assignments (tmp = *cell; if (tmp > n) break;). The
        // for header evaluates the condition before those
        // assignments, so substitute their pure definitions.
        std::map<std::string, const Expr*> defs;
        for (size_t i = 0; i < shape.head_idx; ++i) {
            const StmtPtr& st = shape.body->stmts[i];
            if (!st || is_comment(st)) continue;
            auto pa = match_pure_assign(*st);
            if (pa && pa->rhs) defs[pa->target] = pa->rhs;
        }
        if (!defs.empty()) substitute_defs(shape.cond, defs, "");
    }
    Choice choice;
    for (auto& cand : candidates) {
        if (!shape.cond || !expr_refs_induction(*shape.cond, cand.var))
            continue;
        size_t idx;
        InitInfo info;
        if (find_init(cand.var, idx, info)) {
            choice.site = &cand;
            choice.init_idx = idx;
            choice.init = clone_init(info);
            break;
        }
    }
    if (!choice.site) {
        // Recognised loop shape with a step but no usable
        // init/condition pairing: a counted skip when an adjacent
        // init exists (the textbook shape with a defect), else not
        // a candidate (e.g. a while loop over a linked list).
        return adjacent_init ? ForAttempt::Skipped
                             : ForAttempt::NotCandidate;
    }
    StepSite& site = *choice.site;

    // Head-break pre-assignments: they stay at the body head, so
    // they must not write a variable the condition reads (the
    // condition now runs before them) and their targets must not be
    // read after the loop (the exit-iteration execution is lost).
    if (shape.head_break) {
        VarSet cond_reads;
        collect_reads_expr(*shape.cond, cond_reads);
        for (size_t i = 0; i < shape.head_idx; ++i) {
            const StmtPtr& s = shape.body->stmts[i];
            if (!s || is_comment(s)) continue;
            auto pa = match_pure_assign(*s);
            if (!pa) return ForAttempt::Skipped;
            if (set_has(cond_reads, pa->target)) return ForAttempt::Skipped;
            if (set_has(suffix_reads, pa->target)) return ForAttempt::Skipped;
        }
    }

    if (!validate_trailing(site, *shape.body, suffix_reads))
        return ForAttempt::Skipped;

    // Split-through-temporary: the temporary must be read nowhere
    // else in the body or after the loop.
    if (site.via_tmp) {
        const StmtPtr& tmp_stmt = site.block->stmts[site.tmp_idx];
        auto pa = match_pure_assign(*tmp_stmt);
        if (!pa || !droppable_target(*pa)) return ForAttempt::Skipped;
        if (set_has(suffix_reads, pa->target)) return ForAttempt::Skipped;
        // Count reads of tmp in the body outside the two step stmts.
        VarSet reads;
        for (const auto& s : shape.body->stmts) {
            if (!s || s.get() == tmp_stmt.get() ||
                s.get() == site.block->stmts[site.idx].get())
                continue;
            collect_reads_stmt(*s, reads);
        }
        if (set_has(reads, pa->target)) return ForAttempt::Skipped;
    }

    if (choice.init.is_decl) {
        // The declaration moves into the for header; the variable
        // must not be referenced after the loop in this block.
        for (size_t i = loop_idx + 1; i < parent.stmts.size(); ++i)
            if (parent.stmts[i] &&
                stmt_refs_var(*parent.stmts[i], choice.init.name,
                              choice.init.var_id))
                return ForAttempt::Skipped;
    }

    std::vector<std::pair<Block*, size_t>> dups;
    if (!collect_continue_duplicates(*shape.body, *site.step_expr, dups,
                                     site.trailing_continues))
        return ForAttempt::Skipped;
    // A duplicate step must not be one of the statements we are
    // already removing as the step itself.
    for (const auto& d : dups) {
        if (!site.both_arms && d.first == site.block && d.second == site.idx)
            return ForAttempt::Skipped;
    }

    // ---- convert ---------------------------------------------------
    Origin origin = shape.origin;
    origin.merge(preceding[choice.init_idx]->origin);

    // Extract the step expression.
    ExprPtr step_out;
    if (site.synthesized) {
        step_out = std::move(site.synthesized);
    } else if (site.both_arms) {
        step_out = static_cast<ExprStmt&>(*site.arm_then->stmts[site.arm_then_idx])
                       .expr->clone();
    } else {
        step_out = std::move(
            static_cast<ExprStmt&>(*site.block->stmts[site.idx]).expr);
    }

    // Collect every statement removal as (block, index), then erase
    // descending per block so indices stay valid.
    std::vector<std::pair<Block*, size_t>> removals = dups;
    for (size_t idx : site.trailing_drop)
        removals.push_back({site.block, idx});
    if (site.both_arms) {
        removals.push_back({site.arm_then, site.arm_then_idx});
        removals.push_back({site.arm_else, site.arm_else_idx});
        for (const auto& tc : site.trailing_continues) removals.push_back(tc);
    } else {
        removals.push_back({site.block, site.idx});
        if (site.via_tmp) removals.push_back({site.block, site.tmp_idx});
    }
    std::sort(removals.begin(), removals.end(),
              [](const auto& a, const auto& b) {
                  return a.first != b.first ? a.first < b.first
                                            : a.second > b.second;
              });
    removals.erase(std::unique(removals.begin(), removals.end()),
                   removals.end());
    for (auto& [blk, idx] : removals)
        blk->stmts.erase(blk->stmts.begin() + long(idx));

    // Head-break: splice the non-break arm into the body in place
    // of the if-break. (Indices above the head were already erased;
    // removals in the body block after the head do not shift it.)
    if (shape.head_break) {
        auto& ifs = static_cast<IfStmt&>(*shape.body->stmts[shape.head_idx]);
        Block* other = shape.break_in_then ? ifs.else_block.get()
                                           : ifs.then_block.get();
        std::vector<StmtPtr> spliced;
        if (other)
            for (auto& s : other->stmts) spliced.push_back(std::move(s));
        shape.body->stmts.erase(shape.body->stmts.begin() +
                                long(shape.head_idx));
        shape.body->stmts.insert(
            shape.body->stmts.begin() + long(shape.head_idx),
            std::make_move_iterator(spliced.begin()),
            std::make_move_iterator(spliced.end()));
    }

    // Take ownership of the body and condition.
    std::unique_ptr<Block> body_owner;
    ExprPtr cond_out = std::move(shape.cond);
    if (stmt.kind == StmtNode::Kind::While) {
        body_owner = std::move(static_cast<WhileStmt&>(stmt).body);
    } else {  // guarded if
        auto& ifs = static_cast<IfStmt&>(stmt);
        for (Block* arm : {ifs.then_block.get(), ifs.else_block.get()}) {
            if (!arm) continue;
            for (auto& s : arm->stmts) {
                if (!s) continue;
                if (s->kind == StmtNode::Kind::DoWhile)
                    body_owner = std::move(static_cast<DoWhileStmt&>(*s).body);
                else if (s->kind == StmtNode::Kind::While)
                    body_owner = std::move(static_cast<WhileStmt&>(*s).body);
            }
        }
    }
    if (!body_owner) return ForAttempt::Skipped;

    {
        std::vector<uint32_t> defined;
        collect_defined_values(*body_owner, defined);
        if (cond_out) strip_defined_ssa(*cond_out, defined);
        if (step_out) strip_defined_ssa(*step_out, defined);
    }
    out_for = std::make_unique<ForStmt>();
    out_for->origin = origin;
    out_for->init = std::move(preceding[choice.init_idx]);
    out_for->cond = std::move(cond_out);
    out_for->step = std::move(step_out);
    out_for->body = std::move(body_owner);
    init_pos = choice.init_idx;
    return ForAttempt::Converted;
}

void for_recovery_block(Block& block, PassStats& stats) {
    // Children first, so nested loops convert inside-out.
    for (auto& s : block.stmts) {
        if (!s) continue;
        switch (s->kind) {
            case StmtNode::Kind::Block:
                for_recovery_block(static_cast<Block&>(*s), stats);
                break;
            case StmtNode::Kind::If: {
                auto& i = static_cast<IfStmt&>(*s);
                if (i.then_block) for_recovery_block(*i.then_block, stats);
                if (i.else_block) for_recovery_block(*i.else_block, stats);
                break;
            }
            case StmtNode::Kind::Switch:
                for (auto& c : static_cast<SwitchStmt&>(*s).cases)
                    if (c.body) for_recovery_block(*c.body, stats);
                break;
            case StmtNode::Kind::For:
                if (static_cast<ForStmt&>(*s).body)
                    for_recovery_block(*static_cast<ForStmt&>(*s).body, stats);
                break;
            case StmtNode::Kind::While:
                if (static_cast<WhileStmt&>(*s).body)
                    for_recovery_block(*static_cast<WhileStmt&>(*s).body, stats);
                break;
            case StmtNode::Kind::DoWhile:
                if (static_cast<DoWhileStmt&>(*s).body)
                    for_recovery_block(*static_cast<DoWhileStmt&>(*s).body, stats);
                break;
            default:
                break;
        }
    }
    std::vector<StmtPtr> out;
    out.reserve(block.stmts.size());
    for (size_t i = 0; i < block.stmts.size(); ++i) {
        if (!block.stmts[i]) continue;
        StmtNode::Kind k = block.stmts[i]->kind;
        if (k == StmtNode::Kind::While || k == StmtNode::Kind::If) {
            std::unique_ptr<ForStmt> converted;
            size_t init_pos = size_t(-1);
            ForAttempt attempt =
                try_for_recovery(out, block, i, converted, init_pos);
            if (attempt == ForAttempt::Converted) {
                // Erase the init from the emitted siblings (comments
                // between init and loop stay in place).
                out.erase(out.begin() + long(init_pos));
                out.push_back(std::move(converted));
                ++stats.rewrites;
                continue;
            }
            if (attempt == ForAttempt::Skipped) ++stats.skipped;
        }
        out.push_back(std::move(block.stmts[i]));
    }
    block.stmts = std::move(out);
}

}  // namespace

PassStats ForRecoveryPass::run(Block& root) {
    PassStats stats;
    for_recovery_block(root, stats);
    return stats;
}

// ------------------------------------------------------- type inference
// Evidence-based refinement of the types the bridge stamped from SSA
// width/signedness and Var::ctype. The bridge encodes the signedness
// of the operation itself in a BinaryExpr's result type (SDiv/SMod/
// signed compares/Sar are signed, UDiv/UMod/unsigned compares/Shr
// are unsigned -- see bridge.cpp), and FP intrinsics carry Float
// types; this pass collects that evidence per variable and makes it
// explicit where the printed C would otherwise rely on a possibly
// wrong declared type:
//
//   * a variable unanimously used as signed (arithmetic shift,
//     signed division/modulo, signed comparison, sign-extending
//     cast source) or unsigned (logical shift, unsigned
//     division/modulo/comparison, zero-extending cast source) gets
//     that signedness on every VarExpr / VarDeclStmt;
//   * a variable dereferenced or subscripted is a pointer to the
//     accessed element type; a variable assigned an address-of or a
//     string literal is a pointer;
//   * a variable passed to / returned from an FP intrinsic
//     (binoryx_*ss = float, binoryx_*sd = double) is Float --
//     annotation only: the helpers take uint64_t bit patterns, so
//     no cast is ever inserted around them;
//   * operands of a signed/unsigned operation whose known type
//     disagrees get an explicit cast to the operation's signedness
//     at their own width, so the printed comparison/division/shift
//     has the machine semantics regardless of the declaration the
//     legacy emitter chose; integer literals in such a position get
//     the operation's signedness instead (0xffffffff prints as -1 in
//     a signed comparison).
//
// Conflicting evidence (a variable used both signed and unsigned --
// common for register cells) leaves the type alone and is counted
// as skipped; the per-operation casts still pin each use site.
namespace {

struct VarEvidence {
    int signed_votes = 0;
    int unsigned_votes = 0;
    int float_votes = 0;
    uint8_t float_width = 0;
    int pointer_votes = 0;
    TypeRef pointee;
    bool pointee_set = false;
};

using EvidenceMap = std::map<std::string, VarEvidence>;

std::string evidence_key(const std::string& name,
                         const std::optional<uint32_t>& id) {
    return name + "#" + (id ? std::to_string(*id) : std::string("-"));
}

// FP intrinsic classification by helper name (see
// src/codegen/intrinsic_helpers.cpp): returns the float width the
// named operand/result carries, or 0 when not an FP helper.
// `is_result` distinguishes cvttsd2si (double in, int out) from
// cvtsi2sd (int in, double out).
uint8_t fp_intrinsic_width(const std::string& name, bool is_result) {
    if (name.rfind("binoryx_", 0) != 0) return 0;
    auto has = [&](const char* sub) { return name.find(sub) != std::string::npos; };
    if (has("cvtsi2sd") || has("cvtss2sd")) return is_result ? 8 : 0;
    if (has("cvtsi2ss") || has("cvtsd2ss")) return is_result ? 4 : 0;
    if (has("cvttsd2si") || has("cvtsd2si")) return is_result ? 0 : 8;
    if (has("cvttss2si") || has("cvtss2si")) return is_result ? 0 : 4;
    if (has("fcmp")) {
        if (name.size() >= 3 && name.compare(name.size() - 3, 3, "_ss") == 0)
            return is_result ? 0 : 4;
        if (name.size() >= 3 && name.compare(name.size() - 3, 3, "_sd") == 0)
            return is_result ? 0 : 8;
        return 0;
    }
    if (name.size() >= 2 && name.compare(name.size() - 2, 2, "ss") == 0)
        return 4;
    if (name.size() >= 2 && name.compare(name.size() - 2, 2, "sd") == 0)
        return 8;
    return 0;
}

const VarExpr* as_var(const Expr* e) {
    if (!e) return nullptr;
    if (e->kind == Expr::Kind::Var) return static_cast<const VarExpr*>(e);
    if (e->kind == Expr::Kind::Cast)
        return as_var(static_cast<const CastExpr*>(e)->operand.get());
    return nullptr;
}

void vote_signed(EvidenceMap& ev, const Expr* e, bool is_signed) {
    const VarExpr* v = as_var(e);
    if (!v || v->name.empty()) return;
    VarEvidence& ve = ev[evidence_key(v->name, v->var_id)];
    if (is_signed) ++ve.signed_votes; else ++ve.unsigned_votes;
}

void vote_pointer(EvidenceMap& ev, const Expr* e, const TypeRef& elem) {
    const VarExpr* v = as_var(e);
    if (!v || v->name.empty()) return;
    VarEvidence& ve = ev[evidence_key(v->name, v->var_id)];
    ++ve.pointer_votes;
    if (!ve.pointee_set) {
        ve.pointee = elem;
        ve.pointee_set = true;
    }
}

void collect_evidence_expr(const Expr& e, EvidenceMap& ev) {
    switch (e.kind) {
        case Expr::Kind::Binary: {
            const auto& b = static_cast<const BinaryExpr&>(e);
            const bool compare = binary_op_is_compare(b.op) &&
                                 b.op != BinaryOp::Eq && b.op != BinaryOp::Ne;
            if (compare || b.op == BinaryOp::Div || b.op == BinaryOp::Mod) {
                // Result type carries the operation's signedness.
                vote_signed(ev, b.lhs.get(), e.type.is_signed);
                vote_signed(ev, b.rhs.get(), e.type.is_signed);
            } else if (b.op == BinaryOp::Sar) {
                vote_signed(ev, b.lhs.get(), true);
            } else if (b.op == BinaryOp::Shr) {
                vote_signed(ev, b.lhs.get(), false);
            }
            if (b.lhs) collect_evidence_expr(*b.lhs, ev);
            if (b.rhs) collect_evidence_expr(*b.rhs, ev);
            break;
        }
        case Expr::Kind::Unary: {
            const auto& u = static_cast<const UnaryExpr&>(e);
            if (u.op == UnaryOp::Deref && u.operand) {
                // *(T *)(base + ...) / *p: the base is a pointer to
                // the accessed element. For address arithmetic the
                // pointer evidence lands on the base variable.
                const Expr* addr = u.operand.get();
                if (addr->kind == Expr::Kind::Cast)
                    addr = static_cast<const CastExpr*>(addr)->operand.get();
                if (addr->kind == Expr::Kind::Binary) {
                    const auto& ab = static_cast<const BinaryExpr*>(addr);
                    if (ab->op == BinaryOp::Add || ab->op == BinaryOp::Sub) {
                        vote_pointer(ev, ab->lhs.get(), e.type);
                        vote_pointer(ev, ab->rhs.get(), e.type);
                    }
                } else {
                    vote_pointer(ev, addr, e.type);
                }
            }
            if (u.operand) collect_evidence_expr(*u.operand, ev);
            break;
        }
        case Expr::Kind::Call: {
            const auto& c = static_cast<const CallExpr&>(e);
            std::string callee;
            if (c.callee && c.callee->kind == Expr::Kind::Var)
                callee = static_cast<const VarExpr&>(*c.callee).name;
            if (uint8_t w = fp_intrinsic_width(callee, false)) {
                for (const auto& a : c.args) {
                    const VarExpr* v = as_var(a.get());
                    if (v && !v->name.empty()) {
                        VarEvidence& ve =
                            ev[evidence_key(v->name, v->var_id)];
                        ++ve.float_votes;
                        ve.float_width = w;
                    }
                }
            }
            if (c.callee) collect_evidence_expr(*c.callee, ev);
            for (const auto& a : c.args)
                if (a) collect_evidence_expr(*a, ev);
            break;
        }
        case Expr::Kind::Cast: {
            const auto& c = static_cast<const CastExpr&>(e);
            // Widening cast: signed target = sign-extension evidence
            // for the source, unsigned target = zero-extension.
            if (c.operand && e.type.is_integer() &&
                c.operand->type.is_integer() &&
                e.type.width_bytes > c.operand->type.width_bytes)
                vote_signed(ev, c.operand.get(), e.type.is_signed);
            if (c.operand) collect_evidence_expr(*c.operand, ev);
            break;
        }
        case Expr::Kind::ArrayAccess: {
            const auto& a = static_cast<const ArrayAccess&>(e);
            vote_pointer(ev, a.base.get(), e.type);
            if (a.base) collect_evidence_expr(*a.base, ev);
            if (a.index) collect_evidence_expr(*a.index, ev);
            break;
        }
        case Expr::Kind::MemberAccess: {
            const auto& m = static_cast<const MemberAccess&>(e);
            if (m.arrow) vote_pointer(ev, m.base.get(), e.type);
            if (m.base) collect_evidence_expr(*m.base, ev);
            break;
        }
        case Expr::Kind::Assignment: {
            const auto& a = static_cast<const Assignment&>(e);
            if (a.target && a.value) {
                if (a.value->kind == Expr::Kind::StringLiteral)
                    vote_pointer(ev, a.target.get(),
                                 TypeRef::integer(1, true));
                if (a.value->kind == Expr::Kind::Unary &&
                    static_cast<const UnaryExpr&>(*a.value).op ==
                        UnaryOp::AddrOf)
                    vote_pointer(ev, a.target.get(), a.value->type);
                if (a.value->kind == Expr::Kind::Call) {
                    const auto& call =
                        static_cast<const CallExpr&>(*a.value);
                    std::string callee;
                    if (call.callee &&
                        call.callee->kind == Expr::Kind::Var)
                        callee =
                            static_cast<const VarExpr&>(*call.callee).name;
                    if (uint8_t w = fp_intrinsic_width(callee, true)) {
                        const VarExpr* v = as_var(a.target.get());
                        if (v && !v->name.empty()) {
                            VarEvidence& ve =
                                ev[evidence_key(v->name, v->var_id)];
                            ++ve.float_votes;
                            ve.float_width = w;
                        }
                    }
                }
            }
            if (a.target) collect_evidence_expr(*a.target, ev);
            if (a.value) collect_evidence_expr(*a.value, ev);
            break;
        }
        case Expr::Kind::Conditional: {
            const auto& c = static_cast<const ConditionalExpr&>(e);
            if (c.cond) collect_evidence_expr(*c.cond, ev);
            if (c.then_expr) collect_evidence_expr(*c.then_expr, ev);
            if (c.else_expr) collect_evidence_expr(*c.else_expr, ev);
            break;
        }
        default:
            break;
    }
}

void collect_evidence_stmt(const StmtNode& s, EvidenceMap& ev) {
    auto expr = [&](const ExprPtr& e) {
        if (e) collect_evidence_expr(*e, ev);
    };
    auto block = [&](const Block* b) {
        if (!b) return;
        for (const auto& c : b->stmts)
            if (c) collect_evidence_stmt(*c, ev);
    };
    switch (s.kind) {
        case StmtNode::Kind::Block:
            block(&static_cast<const Block&>(s));
            break;
        case StmtNode::Kind::If: {
            const auto& i = static_cast<const IfStmt&>(s);
            expr(i.cond);
            block(i.then_block.get());
            block(i.else_block.get());
            break;
        }
        case StmtNode::Kind::Switch: {
            const auto& sw = static_cast<const SwitchStmt&>(s);
            expr(sw.expr);
            for (const auto& c : sw.cases) block(c.body.get());
            break;
        }
        case StmtNode::Kind::For: {
            const auto& f = static_cast<const ForStmt&>(s);
            if (f.init) collect_evidence_stmt(*f.init, ev);
            expr(f.cond);
            expr(f.step);
            block(f.body.get());
            break;
        }
        case StmtNode::Kind::While: {
            const auto& w = static_cast<const WhileStmt&>(s);
            expr(w.cond);
            block(w.body.get());
            break;
        }
        case StmtNode::Kind::DoWhile: {
            const auto& w = static_cast<const DoWhileStmt&>(s);
            expr(w.cond);
            block(w.body.get());
            break;
        }
        case StmtNode::Kind::Return:
            expr(static_cast<const ReturnStmt&>(s).value);
            break;
        case StmtNode::Kind::ExprStmt:
            expr(static_cast<const ExprStmt&>(s).expr);
            break;
        case StmtNode::Kind::VarDecl:
            expr(static_cast<const VarDeclStmt&>(s).init);
            break;
        default:
            break;
    }
}

// The refined type for a variable, or nullopt when evidence is
// absent/conflicting. Pointer and float evidence outrank signedness
// (a dereferenced cell is not an integer), but only when they do
// not conflict with each other.
std::optional<TypeRef> refined_type(const VarEvidence& ve,
                                    const TypeRef& current, bool& conflict,
                                    bool is_decl = false) {
    conflict = false;
    const bool has_signed = ve.signed_votes > 0;
    const bool has_unsigned = ve.unsigned_votes > 0;
    if (ve.pointer_votes > 0 && ve.float_votes > 0) {
        conflict = true;
        return std::nullopt;
    }
    if (ve.pointer_votes > 0) {
        if (current.is_pointer()) return std::nullopt;  // already known
        // A VarExpr occurrence must not become pointer-typed when
        // the variable's declaration (owned by legacy codegen, from
        // Var::ctype) is an integer: ArrayMemberRecovery would then
        // subscript an integer-declared variable, which does not
        // compile. Only an unknown-typed occurrence, or the
        // declaration itself (which prints the refined type), may
        // take the pointer type.
        if (!is_decl && current.kind != TypeRef::Kind::Unknown)
            return std::nullopt;
        TypeRef elem = ve.pointee_set ? ve.pointee
                                      : TypeRef::integer(1, false);
        if (elem.kind == TypeRef::Kind::Pointer)
            return TypeRef::pointer_to(elem);
        return TypeRef::pointer_to(elem);
    }
    if (ve.float_votes > 0) {
        if (current.kind == TypeRef::Kind::Float) return std::nullopt;
        TypeRef t;
        t.kind = TypeRef::Kind::Float;
        t.width_bytes = ve.float_width ? ve.float_width : 8;
        return t;
    }
    if (has_signed && has_unsigned) {
        conflict = true;
        return std::nullopt;
    }
    if (!has_signed && !has_unsigned) return std::nullopt;
    if (!current.is_integer() &&
        current.kind != TypeRef::Kind::Unknown)
        return std::nullopt;
    TypeRef t = TypeRef::integer(current.width_bytes ? current.width_bytes : 8,
                                 has_signed);
    if (current.is_integer() && current.is_signed == has_signed &&
        current.name.empty())
        return std::nullopt;  // already agrees
    return t;
}

void apply_evidence_expr(ExprPtr& e, const EvidenceMap& ev, PassStats& stats);
void apply_evidence_stmt(StmtNode& s, const EvidenceMap& ev, PassStats& stats);

// Pin one operand of a signed/unsigned operation: literal gets the
// operation's signedness; a leaf (var/deref/subscript/member/call)
// whose type disagrees gets an explicit cast at its own width.
void pin_operand(ExprPtr& operand, bool is_signed, PassStats& stats) {
    if (!operand) return;
    if (operand->kind == Expr::Kind::IntLiteral) {
        auto& lit = static_cast<IntLiteral&>(*operand);
        if (lit.type.is_integer() && lit.type.is_signed != is_signed) {
            lit.type.is_signed = is_signed;
            ++stats.rewrites;
        }
        return;
    }
    if (operand->kind == Expr::Kind::Cast) {
        // An existing cast already pins the operand type.
        return;
    }
    const bool leaf = operand->kind == Expr::Kind::Var ||
                      operand->kind == Expr::Kind::Call ||
                      operand->kind == Expr::Kind::ArrayAccess ||
                      operand->kind == Expr::Kind::MemberAccess ||
                      (operand->kind == Expr::Kind::Unary &&
                       static_cast<const UnaryExpr&>(*operand).op ==
                           UnaryOp::Deref);
    if (!leaf) return;
    if (!operand->type.is_integer() &&
        operand->type.kind != TypeRef::Kind::Unknown)
        return;
    if (operand->type.is_integer() && operand->type.is_signed == is_signed)
        return;
    uint8_t width = operand->type.width_bytes ? operand->type.width_bytes : 8;
    Origin origin = operand->origin;
    operand = CastExpr::make(TypeRef::integer(width, is_signed),
                             std::move(operand), origin);
    ++stats.rewrites;
}

void apply_evidence_expr(ExprPtr& e, const EvidenceMap& ev, PassStats& stats) {
    if (!e) return;
    switch (e->kind) {
        case Expr::Kind::Var: {
            auto& v = static_cast<VarExpr&>(*e);
            auto it = ev.find(evidence_key(v.name, v.var_id));
            if (it != ev.end()) {
                bool conflict = false;
                if (auto t = refined_type(it->second, v.type, conflict)) {
                    v.type = *t;
                    ++stats.rewrites;
                }
            }
            break;
        }
        case Expr::Kind::Binary: {
            auto& b = static_cast<BinaryExpr&>(*e);
            apply_evidence_expr(b.lhs, ev, stats);
            apply_evidence_expr(b.rhs, ev, stats);
            const bool compare = binary_op_is_compare(b.op) &&
                                 b.op != BinaryOp::Eq && b.op != BinaryOp::Ne;
            if (compare || b.op == BinaryOp::Div || b.op == BinaryOp::Mod) {
                pin_operand(b.lhs, e->type.is_signed, stats);
                pin_operand(b.rhs, e->type.is_signed, stats);
            } else if (b.op == BinaryOp::Sar) {
                pin_operand(b.lhs, true, stats);
            } else if (b.op == BinaryOp::Shr) {
                pin_operand(b.lhs, false, stats);
            }
            break;
        }
        case Expr::Kind::Unary:
            apply_evidence_expr(static_cast<UnaryExpr&>(*e).operand, ev, stats);
            break;
        case Expr::Kind::Call: {
            auto& c = static_cast<CallExpr&>(*e);
            apply_evidence_expr(c.callee, ev, stats);
            for (auto& a : c.args) apply_evidence_expr(a, ev, stats);
            break;
        }
        case Expr::Kind::Cast:
            apply_evidence_expr(static_cast<CastExpr&>(*e).operand, ev, stats);
            break;
        case Expr::Kind::ArrayAccess: {
            auto& a = static_cast<ArrayAccess&>(*e);
            apply_evidence_expr(a.base, ev, stats);
            apply_evidence_expr(a.index, ev, stats);
            break;
        }
        case Expr::Kind::MemberAccess:
            apply_evidence_expr(static_cast<MemberAccess&>(*e).base, ev, stats);
            break;
        case Expr::Kind::Assignment: {
            auto& a = static_cast<Assignment&>(*e);
            apply_evidence_expr(a.target, ev, stats);
            apply_evidence_expr(a.value, ev, stats);
            break;
        }
        case Expr::Kind::Conditional: {
            auto& c = static_cast<ConditionalExpr&>(*e);
            apply_evidence_expr(c.cond, ev, stats);
            apply_evidence_expr(c.then_expr, ev, stats);
            apply_evidence_expr(c.else_expr, ev, stats);
            break;
        }
        default:
            break;
    }
}

void apply_evidence_stmt(StmtNode& s, const EvidenceMap& ev, PassStats& stats) {
    auto block = [&](Block* b) {
        if (!b) return;
        for (auto& c : b->stmts)
            if (c) apply_evidence_stmt(*c, ev, stats);
    };
    switch (s.kind) {
        case StmtNode::Kind::Block:
            block(&static_cast<Block&>(s));
            break;
        case StmtNode::Kind::If: {
            auto& i = static_cast<IfStmt&>(s);
            apply_evidence_expr(i.cond, ev, stats);
            block(i.then_block.get());
            block(i.else_block.get());
            break;
        }
        case StmtNode::Kind::Switch: {
            auto& sw = static_cast<SwitchStmt&>(s);
            apply_evidence_expr(sw.expr, ev, stats);
            for (auto& c : sw.cases) block(c.body.get());
            break;
        }
        case StmtNode::Kind::For: {
            auto& f = static_cast<ForStmt&>(s);
            if (f.init) apply_evidence_stmt(*f.init, ev, stats);
            apply_evidence_expr(f.cond, ev, stats);
            apply_evidence_expr(f.step, ev, stats);
            block(f.body.get());
            break;
        }
        case StmtNode::Kind::While: {
            auto& w = static_cast<WhileStmt&>(s);
            apply_evidence_expr(w.cond, ev, stats);
            block(w.body.get());
            break;
        }
        case StmtNode::Kind::DoWhile: {
            auto& w = static_cast<DoWhileStmt&>(s);
            apply_evidence_expr(w.cond, ev, stats);
            block(w.body.get());
            break;
        }
        case StmtNode::Kind::Return:
            apply_evidence_expr(static_cast<ReturnStmt&>(s).value, ev, stats);
            break;
        case StmtNode::Kind::ExprStmt:
            apply_evidence_expr(static_cast<ExprStmt&>(s).expr, ev, stats);
            break;
        case StmtNode::Kind::VarDecl: {
            auto& d = static_cast<VarDeclStmt&>(s);
            auto it = ev.find(evidence_key(d.name, d.var_id));
            if (it != ev.end()) {
                bool conflict = false;
                if (auto t = refined_type(it->second, d.type, conflict, true)) {
                    // Float evidence is annotation-only (helpers
                    // carry bit patterns in uint64_t); never turn a
                    // declaration into float/double, which would
                    // convert the assigned bits numerically.
                    if (t->kind != TypeRef::Kind::Float) {
                        d.type = *t;
                        ++stats.rewrites;
                    }
                }
            }
            apply_evidence_expr(d.init, ev, stats);
            break;
        }
        default:
            break;
    }
}

}  // namespace

PassStats TypeInferencePass::run(Block& root) {
    PassStats stats;
    EvidenceMap ev;
    collect_evidence_stmt(root, ev);
    for (const auto& [key, ve] : ev) {
        (void)key;
        bool conflict = false;
        (void)refined_type(ve, TypeRef::unknown(), conflict);
        if (conflict) ++stats.skipped;
    }
    apply_evidence_stmt(root, ev, stats);
    return stats;
}

// ------------------------------------------------------- array/member recovery
namespace {

bool is_intish(const TypeRef& t) {
    return t.kind == TypeRef::Kind::Int || t.kind == TypeRef::Kind::Bool;
}

const TypeRef* pointee_of(const TypeRef& t) {
    if ((t.kind == TypeRef::Kind::Pointer || t.kind == TypeRef::Kind::Array) &&
        t.pointee)
        return t.pointee.get();
    return nullptr;
}

bool is_struct_ptr(const Expr& e) {
    const TypeRef* p = pointee_of(e.type);
    return e.type.kind == TypeRef::Kind::Pointer && p &&
           p->kind == TypeRef::Kind::Struct;
}

// base[i] is type-valid C for this base/elem pair: pointer or array
// of a same-kind, same-width element (signedness may differ; the
// bits are the same), or a string literal indexed by bytes.
bool array_compatible(const Expr& base, const TypeRef& elem) {
    if (base.kind == Expr::Kind::StringLiteral) return elem.width_bytes == 1;
    const TypeRef* p = pointee_of(base.type);
    if (!p || p->width_bytes != elem.width_bytes) return false;
    if (is_intish(*p) && is_intish(elem)) return true;
    if (p->kind == TypeRef::Kind::Float && elem.kind == TypeRef::Kind::Float)
        return true;
    return p->kind == TypeRef::Kind::Pointer && elem.kind == TypeRef::Kind::Pointer;
}

bool base_kind_ok(const Expr& e) {
    switch (e.kind) {
        case Expr::Kind::Var:
        case Expr::Kind::MemberAccess:
        case Expr::Kind::ArrayAccess:
        case Expr::Kind::Call:
        case Expr::Kind::Unary:  // deref of a pointer-to-pointer, &obj
        case Expr::Kind::StringLiteral:
            return true;
        default:
            return false;
    }
}

struct CastFlags {
    bool byte_ptr = false;    // (char *) / (uint8_t *) / (void *): byte offsets
    bool struct_ptr = false;  // (struct S *): object base
    bool ambiguous = false;   // (T *)base + ... : byte or scaled arithmetic?
};

// Walk a slot cursor through address casts -- pointer casts and
// full-width integer casts -- recording what they signal. A cast
// around the base of an addition to a wider-than-byte pointer type
// is ambiguous (the addition might already be scaled in C terms);
// a cast around the whole address is not, the addition is inside it.
ExprPtr* strip_addr_casts(ExprPtr* slot, CastFlags& flags, bool is_base) {
    while (*slot && (*slot)->kind == Expr::Kind::Cast) {
        const auto& cast = static_cast<const CastExpr&>(**slot);
        const TypeRef& t = cast.type;
        bool strippable = t.kind == TypeRef::Kind::Pointer ||
                          (is_intish(t) && t.width_bytes >= 8);
        if (!strippable || !cast.operand) break;
        if (t.kind == TypeRef::Kind::Pointer) {
            const TypeRef* p = pointee_of(t);
            if (!p || p->kind == TypeRef::Kind::Void ||
                (is_intish(*p) && p->width_bytes == 1))
                flags.byte_ptr = true;
            else if (p->kind == TypeRef::Kind::Struct)
                flags.struct_ptr = true;
            else if (is_base)
                flags.ambiguous = true;
        }
        slot = &static_cast<CastExpr&>(**slot).operand;
    }
    return slot;
}

void try_array_member_rewrite(ExprPtr& slot, PassStats& stats) {
    Expr& e = *slot;
    if (e.kind != Expr::Kind::Unary) return;
    auto& deref = static_cast<UnaryExpr&>(e);
    if (deref.op != UnaryOp::Deref || !deref.operand) return;

    // Element type: from the *(T *) cast when present, else from the
    // operand's pointer type. Struct/void elements are left alone.
    TypeRef elem = deref.type;
    ExprPtr* addr_slot = &deref.operand;
    if ((*addr_slot)->kind == Expr::Kind::Cast) {
        const auto& cast = static_cast<const CastExpr&>(**addr_slot);
        const TypeRef* p = pointee_of(cast.type);
        if (cast.type.kind != TypeRef::Kind::Pointer || !p || !cast.operand)
            return;
        if (p->kind == TypeRef::Kind::Void || p->kind == TypeRef::Kind::Struct ||
            p->kind == TypeRef::Kind::Unknown)
            return;
        if (deref.type.width_bytes && deref.type.width_bytes != p->width_bytes)
            return;
        elem = *p;
        addr_slot = &static_cast<CastExpr&>(**addr_slot).operand;
    } else {
        const TypeRef* p = pointee_of(deref.operand->type);
        if (!p || p->kind == TypeRef::Kind::Void ||
            p->kind == TypeRef::Kind::Struct || p->kind == TypeRef::Kind::Unknown)
            return;
        elem = *p;
    }
    if (elem.width_bytes == 0 || elem.width_bytes > 16) return;

    CastFlags outer;
    addr_slot = strip_addr_casts(addr_slot, outer, /*is_base=*/false);
    if (!*addr_slot) return;
    Expr& addr = **addr_slot;
    Origin origin = deref.origin;
    origin.merge(addr.origin);
    std::optional<uint32_t> ssa_value = deref.ssa_value;

    auto make_member = [&](ExprPtr base, bool arrow, int64_t offset) {
        auto m = std::make_unique<MemberAccess>();
        m->type = elem;
        m->origin = origin;
        m->ssa_value = ssa_value;
        m->base = std::move(base);
        m->field = "field_" + std::to_string(offset);
        m->arrow = arrow;
        m->offset = offset;
        slot = std::move(m);
        ++stats.rewrites;
    };
    auto make_array = [&](ExprPtr base, ExprPtr index) {
        auto a = std::make_unique<ArrayAccess>();
        a->type = elem;
        a->origin = origin;
        a->ssa_value = ssa_value;
        a->base = std::move(base);
        a->index = std::move(index);
        slot = std::move(a);
        ++stats.rewrites;
    };

    // No addition: *(T *)obj with an object signal -> obj->field_0.
    if (addr.kind != Expr::Kind::Binary ||
        (static_cast<const BinaryExpr&>(addr).op != BinaryOp::Add &&
         static_cast<const BinaryExpr&>(addr).op != BinaryOp::Sub)) {
        bool addr_of = addr.kind == Expr::Kind::Unary &&
                       static_cast<const UnaryExpr&>(addr).op == UnaryOp::AddrOf;
        if (addr_of) {
            auto& inner = static_cast<UnaryExpr&>(addr).operand;
            if (inner && (outer.byte_ptr || outer.struct_ptr ||
                          inner->type.kind == TypeRef::Kind::Struct))
                make_member(std::move(inner), /*arrow=*/false, 0);
            return;
        }
        if (base_kind_ok(addr) &&
            (is_struct_ptr(addr) || outer.byte_ptr || outer.struct_ptr))
            make_member(std::move(*addr_slot), /*arrow=*/true, 0);
        return;
    }

    auto& bin = static_cast<BinaryExpr&>(addr);
    if (!bin.lhs || !bin.rhs) return;
    auto is_scaled = [](const Expr& x) {
        return x.kind == Expr::Kind::Binary &&
               (static_cast<const BinaryExpr&>(x).op == BinaryOp::Mul ||
                static_cast<const BinaryExpr&>(x).op == BinaryOp::Shl);
    };
    ExprPtr* base_slot = &bin.lhs;
    ExprPtr* addend_slot = &bin.rhs;
    if (is_scaled(*bin.lhs) && is_scaled(*bin.rhs)) {
        ++stats.skipped;
        return;
    }
    if (is_scaled(*bin.lhs) ||
        (bin.lhs->kind == Expr::Kind::IntLiteral &&
         bin.rhs->kind != Expr::Kind::IntLiteral)) {
        base_slot = &bin.rhs;
        addend_slot = &bin.lhs;
    }
    CastFlags base_cast;
    base_slot = strip_addr_casts(base_slot, base_cast, /*is_base=*/true);
    if (!*base_slot) return;
    Expr& base = **base_slot;
    bool addr_of = base.kind == Expr::Kind::Unary &&
                   static_cast<const UnaryExpr&>(base).op == UnaryOp::AddrOf;
    if (!base_kind_ok(base) ||
        (base.type.kind == TypeRef::Kind::Struct && !addr_of)) {
        ++stats.skipped;
        return;
    }
    bool byte_signal = outer.byte_ptr || base_cast.byte_ptr;
    bool member_signal = byte_signal || outer.struct_ptr || base_cast.struct_ptr ||
                         is_struct_ptr(base) || addr_of;

    // Classify the addend: constant offset, scaled index, or bare
    // (unscaled) index.
    Expr& addend = **addend_slot;
    std::optional<int64_t> const_off;
    ExprPtr* index_slot = nullptr;
    uint64_t scale = 1;
    if (addend.kind == Expr::Kind::IntLiteral) {
        int64_t off = static_cast<const IntLiteral&>(addend).as_signed();
        const_off = bin.op == BinaryOp::Sub ? -off : off;
    } else if (bin.op == BinaryOp::Sub) {
        ++stats.skipped;  // base - i*scale: not recovered
        return;
    } else if (addend.kind == Expr::Kind::Binary &&
               static_cast<const BinaryExpr&>(addend).op == BinaryOp::Mul) {
        auto& mul = static_cast<BinaryExpr&>(addend);
        if (!mul.lhs || !mul.rhs) return;
        bool lhs_lit = mul.lhs->kind == Expr::Kind::IntLiteral;
        bool rhs_lit = mul.rhs->kind == Expr::Kind::IntLiteral;
        if (lhs_lit && rhs_lit) {
            uint64_t l = static_cast<const IntLiteral&>(*mul.lhs).bits;
            uint64_t r = static_cast<const IntLiteral&>(*mul.rhs).bits;
            if (l > (uint64_t(1) << 31) || r > (uint64_t(1) << 31)) {
                ++stats.skipped;
                return;
            }
            const_off = int64_t(l * r);
        } else if (lhs_lit || rhs_lit) {
            scale = static_cast<const IntLiteral&>(lhs_lit ? *mul.lhs : *mul.rhs).bits;
            index_slot = lhs_lit ? &mul.rhs : &mul.lhs;
        } else {
            ++stats.skipped;
            return;
        }
    } else if (addend.kind == Expr::Kind::Binary &&
               static_cast<const BinaryExpr&>(addend).op == BinaryOp::Shl) {
        auto& shl = static_cast<BinaryExpr&>(addend);
        if (!shl.lhs || !shl.rhs || shl.rhs->kind != Expr::Kind::IntLiteral)
            return;
        uint64_t k = static_cast<const IntLiteral&>(*shl.rhs).bits;
        if (k > 60) {
            ++stats.skipped;
            return;
        }
        scale = uint64_t(1) << k;
        index_slot = &shl.lhs;
    } else {
        index_slot = addend_slot;  // bare index, scale 1
    }

    if (const_off) {
        if (*const_off < 0 || base_cast.ambiguous) {
            ++stats.skipped;
            return;
        }
        if (member_signal) {
            if (addr_of) {
                auto& inner = static_cast<UnaryExpr&>(base).operand;
                if (!inner) return;
                make_member(std::move(inner), /*arrow=*/false, *const_off);
            } else {
                make_member(std::move(*base_slot), /*arrow=*/true, *const_off);
            }
            return;
        }
        if (array_compatible(base, elem) &&
            *const_off % elem.width_bytes == 0) {
            int64_t index = *const_off / elem.width_bytes;
            make_array(std::move(*base_slot),
                       IntLiteral::make(uint64_t(index),
                                        TypeRef::integer(
                                            index <= INT32_MAX ? 4 : 8, true)));
            return;
        }
        ++stats.skipped;
        return;
    }

    // Scaled / bare index form.
    if (scale != elem.width_bytes || base_cast.ambiguous || addr_of ||
        is_struct_ptr(base) || base_cast.struct_ptr) {
        ++stats.skipped;
        return;
    }
    if (!array_compatible(base, elem) && !byte_signal) {
        ++stats.skipped;
        return;
    }
    ExprPtr index = std::move(*index_slot);
    make_array(std::move(*base_slot), std::move(index));
}

void array_member_expr(ExprPtr& e, PassStats& stats) {
    if (!e) return;
    // Children first: an inner deref (obj->next) is recovered before
    // the outer access that uses it as its base.
    switch (e->kind) {
        case Expr::Kind::Binary: {
            auto& b = static_cast<BinaryExpr&>(*e);
            array_member_expr(b.lhs, stats);
            array_member_expr(b.rhs, stats);
            break;
        }
        case Expr::Kind::Unary:
            array_member_expr(static_cast<UnaryExpr&>(*e).operand, stats);
            break;
        case Expr::Kind::Cast:
            array_member_expr(static_cast<CastExpr&>(*e).operand, stats);
            break;
        case Expr::Kind::Call: {
            auto& c = static_cast<CallExpr&>(*e);
            array_member_expr(c.callee, stats);
            for (auto& a : c.args) array_member_expr(a, stats);
            break;
        }
        case Expr::Kind::ArrayAccess: {
            auto& a = static_cast<ArrayAccess&>(*e);
            array_member_expr(a.base, stats);
            array_member_expr(a.index, stats);
            break;
        }
        case Expr::Kind::MemberAccess:
            array_member_expr(static_cast<MemberAccess&>(*e).base, stats);
            break;
        case Expr::Kind::Assignment: {
            auto& a = static_cast<Assignment&>(*e);
            array_member_expr(a.target, stats);
            array_member_expr(a.value, stats);
            break;
        }
        case Expr::Kind::Conditional: {
            auto& c = static_cast<ConditionalExpr&>(*e);
            array_member_expr(c.cond, stats);
            array_member_expr(c.then_expr, stats);
            array_member_expr(c.else_expr, stats);
            break;
        }
        default:
            break;
    }
    try_array_member_rewrite(e, stats);
}

void array_member_stmt(StmtNode& s, PassStats& stats) {
    switch (s.kind) {
        case StmtNode::Kind::Block:
            for (auto& c : static_cast<Block&>(s).stmts)
                if (c) array_member_stmt(*c, stats);
            break;
        case StmtNode::Kind::If: {
            auto& i = static_cast<IfStmt&>(s);
            array_member_expr(i.cond, stats);
            if (i.then_block) array_member_stmt(*i.then_block, stats);
            if (i.else_block) array_member_stmt(*i.else_block, stats);
            break;
        }
        case StmtNode::Kind::Switch: {
            auto& sw = static_cast<SwitchStmt&>(s);
            array_member_expr(sw.expr, stats);
            for (auto& c : sw.cases)
                if (c.body) array_member_stmt(*c.body, stats);
            break;
        }
        case StmtNode::Kind::For: {
            auto& f = static_cast<ForStmt&>(s);
            if (f.init) array_member_stmt(*f.init, stats);
            array_member_expr(f.cond, stats);
            array_member_expr(f.step, stats);
            if (f.body) array_member_stmt(*f.body, stats);
            break;
        }
        case StmtNode::Kind::While: {
            auto& w = static_cast<WhileStmt&>(s);
            array_member_expr(w.cond, stats);
            if (w.body) array_member_stmt(*w.body, stats);
            break;
        }
        case StmtNode::Kind::DoWhile: {
            auto& w = static_cast<DoWhileStmt&>(s);
            array_member_expr(w.cond, stats);
            if (w.body) array_member_stmt(*w.body, stats);
            break;
        }
        case StmtNode::Kind::Return:
            array_member_expr(static_cast<ReturnStmt&>(s).value, stats);
            break;
        case StmtNode::Kind::ExprStmt:
            array_member_expr(static_cast<ExprStmt&>(s).expr, stats);
            break;
        case StmtNode::Kind::VarDecl:
            array_member_expr(static_cast<VarDeclStmt&>(s).init, stats);
            break;
        default:
            break;
    }
}

}  // namespace

PassStats ArrayMemberRecoveryPass::run(Block& root) {
    PassStats stats;
    array_member_stmt(root, stats);
    return stats;
}

// ------------------------------------------------------- pipeline
std::vector<std::unique_ptr<StmtPass>> default_passes() {
    std::vector<std::unique_ptr<StmtPass>> passes;
    passes.push_back(std::make_unique<TypeInferencePass>());
    passes.push_back(std::make_unique<ConstantFoldPass>());
    // Recovery before the structural cleanups: folding first gives
    // literal scales/offsets their simplest form, and a recovered
    // for/array is then subject to the same constant-condition and
    // dead-code rules as hand-written structure. Both recovery
    // passes are semantics-preserving under their guards (see
    // passes.hpp) and idempotent on their own output.
    passes.push_back(std::make_unique<ArrayMemberRecoveryPass>());
    passes.push_back(std::make_unique<ForRecoveryPass>());
    passes.push_back(std::make_unique<ConstantConditionPass>());
    passes.push_back(std::make_unique<EmptyBlockCleanupPass>());
    passes.push_back(std::make_unique<DeadAfterTerminatorPass>());
    return passes;
}

PassStats run_passes(Block& root, std::vector<std::unique_ptr<StmtPass>>& passes,
                     std::vector<std::string>* log) {
    PassStats total;
    for (auto& pass : passes) {
        PassStats st = pass->run(root);
        if (log) {
            log->push_back(std::string(pass->name()) + ": rewrites=" +
                           std::to_string(st.rewrites) + " skipped=" +
                           std::to_string(st.skipped));
        }
        total += st;
    }
    return total;
}

}  // namespace binoryx::ast
