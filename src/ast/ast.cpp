// BINORYX — high-level typed AST: types, cloning, queries, validation.
// SPDX-License-Identifier: MIT

#include "binoryx/ast/ast.hpp"

#include <algorithm>
#include <cctype>
#include <set>

namespace binoryx::ast {

// ---------------------------------------------------------------- Origin
void Origin::add_insn(uint64_t addr) {
    if (addr != 0 && std::find(insn_addrs.begin(), insn_addrs.end(), addr) == insn_addrs.end())
        insn_addrs.push_back(addr);
}
void Origin::add_block(uint32_t id) {
    if (std::find(block_ids.begin(), block_ids.end(), id) == block_ids.end())
        block_ids.push_back(id);
}
void Origin::merge(const Origin& other) {
    for (uint64_t a : other.insn_addrs) add_insn(a);
    for (uint32_t b : other.block_ids) add_block(b);
}

// ---------------------------------------------------------------- TypeRef
std::string TypeRef::to_c() const {
    switch (kind) {
        case Kind::Void: return "void";
        case Kind::Bool: return "bool";
        case Kind::Int: {
            if (!name.empty()) return name;  // e.g. "char" keeps string semantics
            if (width_bytes == 1) return is_signed ? "int8_t" : "uint8_t";
            if (width_bytes == 2) return is_signed ? "int16_t" : "uint16_t";
            if (width_bytes == 4) return is_signed ? "int32_t" : "uint32_t";
            return is_signed ? "int64_t" : "uint64_t";
        }
        case Kind::Float: return width_bytes == 4 ? "float" : "double";
        case Kind::Pointer: {
            std::string base = pointee ? pointee->to_c() : std::string("void");
            return base + " *";
        }
        case Kind::Array: {
            std::string elem = pointee ? pointee->to_c() : std::string("uint8_t");
            return elem + "[" + (array_len ? std::to_string(array_len) : std::string()) + "]";
        }
        case Kind::Struct:
            return name.empty() ? std::string("uint64_t") : name;
        case Kind::Unknown:
        default:
            // Faithful default, as in type recovery: unsigned wraps.
            if (width_bytes == 1) return "uint8_t";
            if (width_bytes == 2) return "uint16_t";
            if (width_bytes == 4) return "uint32_t";
            return "uint64_t";
    }
}

std::string TypeRef::declare(const std::string& ident) const {
    if (kind == Kind::Array) {
        std::string elem = pointee ? pointee->declare(ident) : ("uint8_t " + ident);
        return elem + "[" + (array_len ? std::to_string(array_len) : std::string()) + "]";
    }
    if (kind == Kind::Pointer && pointee && pointee->kind == Kind::Array) {
        // Pointer to array needs parentheses: uint8_t (*p)[16].
        std::string inner = pointee->pointee ? pointee->pointee->to_c() : std::string("uint8_t");
        return inner + " (*" + ident + ")[" +
               (pointee->array_len ? std::to_string(pointee->array_len) : std::string()) + "]";
    }
    std::string t = to_c();
    if (!t.empty() && t.back() == '*') return t + ident;  // "char *p"
    return t + " " + ident;
}

namespace {
std::string trim(const std::string& s) {
    size_t b = 0, e = s.size();
    while (b < e && std::isspace(static_cast<unsigned char>(s[b]))) ++b;
    while (e > b && std::isspace(static_cast<unsigned char>(s[e - 1]))) --e;
    return s.substr(b, e - b);
}
}  // namespace

TypeRef parse_ctype(const std::string& spelling) {
    std::string s = trim(spelling);
    if (s.empty()) return TypeRef::unknown();

    // Trailing array dimension: "uint8_t[16]" / "char []".
    if (!s.empty() && s.back() == ']') {
        size_t open = s.rfind('[');
        if (open != std::string::npos) {
            std::string inside = trim(s.substr(open + 1, s.size() - open - 2));
            uint64_t len = 0;
            bool ok = true;
            for (char c : inside) {
                if (!std::isdigit(static_cast<unsigned char>(c))) { ok = false; break; }
                len = len * 10 + uint64_t(c - '0');
            }
            if (ok) return TypeRef::array_of(parse_ctype(s.substr(0, open)), len);
        }
    }
    // Trailing pointer stars (possibly spaced): "char **", "void*".
    int stars = 0;
    std::string base = s;
    while (!base.empty() && (base.back() == '*' || std::isspace(static_cast<unsigned char>(base.back())))) {
        if (base.back() == '*') ++stars;
        base.pop_back();
    }
    if (stars > 0) {
        TypeRef t = parse_ctype(base);
        for (int i = 0; i < stars; ++i) t = TypeRef::pointer_to(std::move(t));
        return t;
    }
    // const/volatile qualifiers do not change the recovered shape.
    for (const char* q : {"const ", "volatile ", "restrict "}) {
        std::string prefix = q;
        if (s.rfind(prefix, 0) == 0) return parse_ctype(s.substr(prefix.size()));
    }

    struct Known { const char* name; uint8_t width; bool is_signed; };
    static const Known kInts[] = {
        {"int8_t", 1, true},   {"uint8_t", 1, false},  {"int16_t", 2, true},
        {"uint16_t", 2, false},{"int32_t", 4, true},   {"uint32_t", 4, false},
        {"int64_t", 8, true},  {"uint64_t", 8, false}, {"char", 1, true},
        {"signed char", 1, true}, {"unsigned char", 1, false},
        {"short", 2, true},    {"unsigned short", 2, false},
        {"int", 4, true},      {"unsigned int", 4, false}, {"unsigned", 4, false},
        {"long", 8, true},     {"unsigned long", 8, false},
        {"long long", 8, true},{"unsigned long long", 8, false},
        {"size_t", 8, false},  {"ssize_t", 8, true},
        {"intptr_t", 8, true}, {"uintptr_t", 8, false},
    };
    for (const Known& k : kInts) {
        if (s == k.name) {
            TypeRef t = TypeRef::integer(k.width, k.is_signed);
            if (s == "char") t.name = "char";
            return t;
        }
    }
    if (s == "void") return TypeRef::void_type();
    if (s == "bool" || s == "_Bool") return TypeRef::boolean();
    if (s == "float") { TypeRef t; t.kind = TypeRef::Kind::Float; t.width_bytes = 4; return t; }
    if (s == "double") { TypeRef t; t.kind = TypeRef::Kind::Float; t.width_bytes = 8; return t; }
    // Anything else (struct/union/enum tags, typedefs) is kept verbatim.
    return TypeRef::named(s);
}

// ---------------------------------------------------------------- operators
const char* binary_op_spelling(BinaryOp op) {
    switch (op) {
        case BinaryOp::Add: return "+";
        case BinaryOp::Sub: return "-";
        case BinaryOp::Mul: return "*";
        case BinaryOp::Div: return "/";
        case BinaryOp::Mod: return "%";
        case BinaryOp::BitAnd: return "&";
        case BinaryOp::BitOr: return "|";
        case BinaryOp::BitXor: return "^";
        case BinaryOp::Shl: return "<<";
        case BinaryOp::Shr: return ">>";
        case BinaryOp::Sar: return ">>";
        case BinaryOp::Eq: return "==";
        case BinaryOp::Ne: return "!=";
        case BinaryOp::Lt: return "<";
        case BinaryOp::Le: return "<=";
        case BinaryOp::Gt: return ">";
        case BinaryOp::Ge: return ">=";
        case BinaryOp::LogicalAnd: return "&&";
        case BinaryOp::LogicalOr: return "||";
        case BinaryOp::Comma: return ",";
    }
    return "?";
}

bool binary_op_is_compare(BinaryOp op) {
    return op == BinaryOp::Eq || op == BinaryOp::Ne || op == BinaryOp::Lt ||
           op == BinaryOp::Le || op == BinaryOp::Gt || op == BinaryOp::Ge;
}

std::optional<BinaryOp> negate_compare(BinaryOp op) {
    switch (op) {
        case BinaryOp::Eq: return BinaryOp::Ne;
        case BinaryOp::Ne: return BinaryOp::Eq;
        case BinaryOp::Lt: return BinaryOp::Ge;
        case BinaryOp::Ge: return BinaryOp::Lt;
        case BinaryOp::Le: return BinaryOp::Gt;
        case BinaryOp::Gt: return BinaryOp::Le;
        default: return std::nullopt;
    }
}

// ---------------------------------------------------------------- factories
int64_t IntLiteral::as_signed() const {
    int bits_w = type.width_bytes ? type.width_bytes * 8 : 64;
    if (bits_w >= 64) return static_cast<int64_t>(bits);
    uint64_t mask = (uint64_t(1) << bits_w) - 1;
    uint64_t v = bits & mask;
    if (v & (uint64_t(1) << (bits_w - 1))) v |= ~mask;
    return static_cast<int64_t>(v);
}

std::unique_ptr<IntLiteral> IntLiteral::make(uint64_t bits, TypeRef type, Origin origin) {
    auto e = std::make_unique<IntLiteral>();
    e->type = std::move(type);
    e->origin = std::move(origin);
    int w = e->type.width_bytes ? e->type.width_bytes * 8 : 64;
    e->bits = w >= 64 ? bits : (bits & ((uint64_t(1) << w) - 1));
    return e;
}

std::unique_ptr<VarExpr> VarExpr::make(std::string name, TypeRef type,
                                       std::optional<uint32_t> var_id, Origin origin) {
    auto e = std::make_unique<VarExpr>();
    e->name = std::move(name);
    e->type = std::move(type);
    e->var_id = var_id;
    e->origin = std::move(origin);
    return e;
}

std::unique_ptr<BinaryExpr> BinaryExpr::make(BinaryOp op, ExprPtr lhs, ExprPtr rhs,
                                             TypeRef type, Origin origin) {
    auto e = std::make_unique<BinaryExpr>();
    e->op = op;
    e->lhs = std::move(lhs);
    e->rhs = std::move(rhs);
    e->type = std::move(type);
    e->origin = std::move(origin);
    return e;
}

std::unique_ptr<UnaryExpr> UnaryExpr::make(UnaryOp op, ExprPtr operand, TypeRef type,
                                           Origin origin) {
    auto e = std::make_unique<UnaryExpr>();
    e->op = op;
    e->operand = std::move(operand);
    e->type = std::move(type);
    e->origin = std::move(origin);
    return e;
}

std::unique_ptr<CastExpr> CastExpr::make(TypeRef target, ExprPtr operand, Origin origin) {
    auto e = std::make_unique<CastExpr>();
    e->type = std::move(target);
    e->operand = std::move(operand);
    e->origin = std::move(origin);
    return e;
}

std::unique_ptr<Assignment> Assignment::make(ExprPtr target, ExprPtr value, AssignOp op,
                                             Origin origin) {
    auto e = std::make_unique<Assignment>();
    e->op = op;
    e->target = std::move(target);
    e->value = std::move(value);
    if (e->target) e->type = e->target->type;
    e->origin = std::move(origin);
    return e;
}

std::unique_ptr<ExprStmt> ExprStmt::make(ExprPtr expr, Origin origin) {
    auto s = std::make_unique<ExprStmt>();
    s->origin = origin.empty() && expr ? expr->origin : std::move(origin);
    s->expr = std::move(expr);
    return s;
}

// ---------------------------------------------------------------- cloning
namespace {
template <typename T>
std::unique_ptr<T> cloned(const T& src) {
    auto dst = std::make_unique<T>();
    src.copy_base_to(*dst);
    return dst;
}
std::unique_ptr<Block> clone_block_ptr(const Block* b) {
    return b ? b->clone_block() : nullptr;
}
}  // namespace

ExprPtr IntLiteral::clone() const { auto d = cloned(*this); d->bits = bits; return d; }
ExprPtr StringLiteral::clone() const { auto d = cloned(*this); d->text = text; return d; }
ExprPtr VarExpr::clone() const {
    auto d = cloned(*this); d->name = name; d->var_id = var_id; return d;
}
ExprPtr BinaryExpr::clone() const {
    auto d = cloned(*this); d->op = op;
    d->lhs = lhs ? lhs->clone() : nullptr;
    d->rhs = rhs ? rhs->clone() : nullptr;
    return d;
}
ExprPtr UnaryExpr::clone() const {
    auto d = cloned(*this); d->op = op;
    d->operand = operand ? operand->clone() : nullptr;
    return d;
}
ExprPtr CallExpr::clone() const {
    auto d = cloned(*this);
    d->callee = callee ? callee->clone() : nullptr;
    for (const auto& a : args) d->args.push_back(a ? a->clone() : nullptr);
    return d;
}
ExprPtr CastExpr::clone() const {
    auto d = cloned(*this);
    d->operand = operand ? operand->clone() : nullptr;
    return d;
}
ExprPtr ArrayAccess::clone() const {
    auto d = cloned(*this);
    d->base = base ? base->clone() : nullptr;
    d->index = index ? index->clone() : nullptr;
    return d;
}
ExprPtr MemberAccess::clone() const {
    auto d = cloned(*this);
    d->base = base ? base->clone() : nullptr;
    d->field = field; d->arrow = arrow; d->offset = offset;
    return d;
}
ExprPtr Assignment::clone() const {
    auto d = cloned(*this); d->op = op;
    d->target = target ? target->clone() : nullptr;
    d->value = value ? value->clone() : nullptr;
    return d;
}
ExprPtr ConditionalExpr::clone() const {
    auto d = cloned(*this);
    d->cond = cond ? cond->clone() : nullptr;
    d->then_expr = then_expr ? then_expr->clone() : nullptr;
    d->else_expr = else_expr ? else_expr->clone() : nullptr;
    return d;
}

std::unique_ptr<Block> Block::clone_block() const {
    auto d = cloned(*this);
    for (const auto& s : stmts) d->stmts.push_back(s ? s->clone() : nullptr);
    return d;
}
StmtPtr Block::clone() const { return clone_block(); }
StmtPtr IfStmt::clone() const {
    auto d = cloned(*this);
    d->cond = cond ? cond->clone() : nullptr;
    d->then_block = clone_block_ptr(then_block.get());
    d->else_block = clone_block_ptr(else_block.get());
    return d;
}
StmtPtr SwitchStmt::clone() const {
    auto d = cloned(*this);
    d->expr = expr ? expr->clone() : nullptr;
    for (const Case& c : cases) {
        Case nc;
        nc.values = c.values;
        nc.is_default = c.is_default;
        nc.origin = c.origin;
        nc.body = clone_block_ptr(c.body.get());
        d->cases.push_back(std::move(nc));
    }
    return d;
}
StmtPtr ForStmt::clone() const {
    auto d = cloned(*this);
    d->init = init ? init->clone() : nullptr;
    d->cond = cond ? cond->clone() : nullptr;
    d->step = step ? step->clone() : nullptr;
    d->body = clone_block_ptr(body.get());
    return d;
}
StmtPtr WhileStmt::clone() const {
    auto d = cloned(*this);
    d->cond = cond ? cond->clone() : nullptr;
    d->body = clone_block_ptr(body.get());
    return d;
}
StmtPtr DoWhileStmt::clone() const {
    auto d = cloned(*this);
    d->cond = cond ? cond->clone() : nullptr;
    d->body = clone_block_ptr(body.get());
    return d;
}
StmtPtr BreakStmt::clone() const { return cloned(*this); }
StmtPtr ContinueStmt::clone() const { return cloned(*this); }
StmtPtr ReturnStmt::clone() const {
    auto d = cloned(*this);
    d->value = value ? value->clone() : nullptr;
    return d;
}
StmtPtr GotoStmt::clone() const { auto d = cloned(*this); d->label = label; return d; }
StmtPtr LabelStmt::clone() const { auto d = cloned(*this); d->label = label; return d; }
StmtPtr ExprStmt::clone() const {
    auto d = cloned(*this);
    d->expr = expr ? expr->clone() : nullptr;
    return d;
}
StmtPtr VarDeclStmt::clone() const {
    auto d = cloned(*this);
    d->name = name; d->type = type; d->var_id = var_id;
    d->init = init ? init->clone() : nullptr;
    return d;
}
StmtPtr CommentStmt::clone() const { auto d = cloned(*this); d->text = text; return d; }

// ---------------------------------------------------------------- queries
bool expr_has_side_effects(const Expr& e) {
    switch (e.kind) {
        case Expr::Kind::Call:
        case Expr::Kind::Assignment:
            return true;
        case Expr::Kind::Unary: {
            const auto& u = static_cast<const UnaryExpr&>(e);
            if (u.op == UnaryOp::PreInc || u.op == UnaryOp::PreDec ||
                u.op == UnaryOp::PostInc || u.op == UnaryOp::PostDec)
                return true;
            return u.operand && expr_has_side_effects(*u.operand);
        }
        case Expr::Kind::Binary: {
            const auto& b = static_cast<const BinaryExpr&>(e);
            return (b.lhs && expr_has_side_effects(*b.lhs)) ||
                   (b.rhs && expr_has_side_effects(*b.rhs));
        }
        case Expr::Kind::Cast:
            return static_cast<const CastExpr&>(e).operand &&
                   expr_has_side_effects(*static_cast<const CastExpr&>(e).operand);
        case Expr::Kind::ArrayAccess: {
            const auto& a = static_cast<const ArrayAccess&>(e);
            return (a.base && expr_has_side_effects(*a.base)) ||
                   (a.index && expr_has_side_effects(*a.index));
        }
        case Expr::Kind::MemberAccess: {
            const auto& m = static_cast<const MemberAccess&>(e);
            return m.base && expr_has_side_effects(*m.base);
        }
        case Expr::Kind::Conditional: {
            const auto& c = static_cast<const ConditionalExpr&>(e);
            return (c.cond && expr_has_side_effects(*c.cond)) ||
                   (c.then_expr && expr_has_side_effects(*c.then_expr)) ||
                   (c.else_expr && expr_has_side_effects(*c.else_expr));
        }
        default:
            return false;
    }
}

namespace {
// Recursive statement walk. `visit(s, loop_depth, switch_depth)` sees
// every statement; depths count enclosing loops/switches *outside* s.
template <typename F>
void walk_stmt(const StmtNode& s, int loop_depth, int switch_depth, F& visit) {
    visit(s, loop_depth, switch_depth);
    switch (s.kind) {
        case StmtNode::Kind::Block:
            for (const auto& c : static_cast<const Block&>(s).stmts)
                if (c) walk_stmt(*c, loop_depth, switch_depth, visit);
            break;
        case StmtNode::Kind::If: {
            const auto& i = static_cast<const IfStmt&>(s);
            if (i.then_block) walk_stmt(*i.then_block, loop_depth, switch_depth, visit);
            if (i.else_block) walk_stmt(*i.else_block, loop_depth, switch_depth, visit);
            break;
        }
        case StmtNode::Kind::Switch:
            for (const auto& c : static_cast<const SwitchStmt&>(s).cases)
                if (c.body) walk_stmt(*c.body, loop_depth, switch_depth + 1, visit);
            break;
        case StmtNode::Kind::For: {
            const auto& f = static_cast<const ForStmt&>(s);
            if (f.init) walk_stmt(*f.init, loop_depth, switch_depth, visit);
            if (f.body) walk_stmt(*f.body, loop_depth + 1, switch_depth, visit);
            break;
        }
        case StmtNode::Kind::While:
            if (static_cast<const WhileStmt&>(s).body)
                walk_stmt(*static_cast<const WhileStmt&>(s).body, loop_depth + 1, switch_depth, visit);
            break;
        case StmtNode::Kind::DoWhile:
            if (static_cast<const DoWhileStmt&>(s).body)
                walk_stmt(*static_cast<const DoWhileStmt&>(s).body, loop_depth + 1, switch_depth, visit);
            break;
        default:
            break;
    }
}
}  // namespace

bool contains_label(const StmtNode& s) {
    bool found = false;
    auto visit = [&](const StmtNode& n, int, int) {
        if (n.kind == StmtNode::Kind::Label) found = true;
    };
    walk_stmt(s, 0, 0, visit);
    return found;
}

bool contains_own_break(const StmtNode& s) {
    bool found = false;
    auto visit = [&](const StmtNode& n, int loop_depth, int switch_depth) {
        if (n.kind == StmtNode::Kind::Break && loop_depth == 0 && switch_depth == 0)
            found = true;
    };
    walk_stmt(s, 0, 0, visit);
    return found;
}

bool contains_own_continue(const StmtNode& s) {
    bool found = false;
    auto visit = [&](const StmtNode& n, int loop_depth, int) {
        if (n.kind == StmtNode::Kind::Continue && loop_depth == 0) found = true;
    };
    walk_stmt(s, 0, 0, visit);
    return found;
}

void collect_labels(const StmtNode& s, std::vector<std::string>& out) {
    auto visit = [&](const StmtNode& n, int, int) {
        if (n.kind == StmtNode::Kind::Label) out.push_back(static_cast<const LabelStmt&>(n).label);
    };
    walk_stmt(s, 0, 0, visit);
}

void collect_gotos(const StmtNode& s, std::vector<std::string>& out) {
    auto visit = [&](const StmtNode& n, int, int) {
        if (n.kind == StmtNode::Kind::Goto) out.push_back(static_cast<const GotoStmt&>(n).label);
    };
    walk_stmt(s, 0, 0, visit);
}

namespace {
void stats_expr(const Expr* e, AstStats& st, size_t depth) {
    if (!e) return;
    ++st.exprs;
    if (!e->origin.empty()) ++st.nodes_with_origin;
    st.max_depth = std::max(st.max_depth, depth);
    switch (e->kind) {
        case Expr::Kind::Binary: {
            const auto& b = static_cast<const BinaryExpr&>(*e);
            stats_expr(b.lhs.get(), st, depth + 1);
            stats_expr(b.rhs.get(), st, depth + 1);
            break;
        }
        case Expr::Kind::Unary:
            stats_expr(static_cast<const UnaryExpr&>(*e).operand.get(), st, depth + 1);
            break;
        case Expr::Kind::Cast:
            stats_expr(static_cast<const CastExpr&>(*e).operand.get(), st, depth + 1);
            break;
        case Expr::Kind::Call: {
            const auto& c = static_cast<const CallExpr&>(*e);
            stats_expr(c.callee.get(), st, depth + 1);
            for (const auto& a : c.args) stats_expr(a.get(), st, depth + 1);
            break;
        }
        case Expr::Kind::ArrayAccess: {
            const auto& a = static_cast<const ArrayAccess&>(*e);
            stats_expr(a.base.get(), st, depth + 1);
            stats_expr(a.index.get(), st, depth + 1);
            break;
        }
        case Expr::Kind::MemberAccess:
            stats_expr(static_cast<const MemberAccess&>(*e).base.get(), st, depth + 1);
            break;
        case Expr::Kind::Assignment: {
            const auto& a = static_cast<const Assignment&>(*e);
            stats_expr(a.target.get(), st, depth + 1);
            stats_expr(a.value.get(), st, depth + 1);
            break;
        }
        case Expr::Kind::Conditional: {
            const auto& c = static_cast<const ConditionalExpr&>(*e);
            stats_expr(c.cond.get(), st, depth + 1);
            stats_expr(c.then_expr.get(), st, depth + 1);
            stats_expr(c.else_expr.get(), st, depth + 1);
            break;
        }
        default:
            break;
    }
}

void stats_stmt(const StmtNode& s, AstStats& st, size_t depth) {
    ++st.stmts;
    if (!s.origin.empty()) ++st.nodes_with_origin;
    st.max_depth = std::max(st.max_depth, depth);
    switch (s.kind) {
        case StmtNode::Kind::Block:
            for (const auto& c : static_cast<const Block&>(s).stmts)
                if (c) stats_stmt(*c, st, depth + 1);
            break;
        case StmtNode::Kind::If: {
            const auto& i = static_cast<const IfStmt&>(s);
            stats_expr(i.cond.get(), st, depth + 1);
            if (i.then_block) stats_stmt(*i.then_block, st, depth + 1);
            if (i.else_block) stats_stmt(*i.else_block, st, depth + 1);
            break;
        }
        case StmtNode::Kind::Switch: {
            const auto& sw = static_cast<const SwitchStmt&>(s);
            stats_expr(sw.expr.get(), st, depth + 1);
            for (const auto& c : sw.cases)
                if (c.body) stats_stmt(*c.body, st, depth + 1);
            break;
        }
        case StmtNode::Kind::For: {
            const auto& f = static_cast<const ForStmt&>(s);
            if (f.init) stats_stmt(*f.init, st, depth + 1);
            stats_expr(f.cond.get(), st, depth + 1);
            stats_expr(f.step.get(), st, depth + 1);
            if (f.body) stats_stmt(*f.body, st, depth + 1);
            break;
        }
        case StmtNode::Kind::While: {
            const auto& w = static_cast<const WhileStmt&>(s);
            stats_expr(w.cond.get(), st, depth + 1);
            if (w.body) stats_stmt(*w.body, st, depth + 1);
            break;
        }
        case StmtNode::Kind::DoWhile: {
            const auto& w = static_cast<const DoWhileStmt&>(s);
            stats_expr(w.cond.get(), st, depth + 1);
            if (w.body) stats_stmt(*w.body, st, depth + 1);
            break;
        }
        case StmtNode::Kind::Return:
            stats_expr(static_cast<const ReturnStmt&>(s).value.get(), st, depth + 1);
            break;
        case StmtNode::Kind::ExprStmt:
            stats_expr(static_cast<const ExprStmt&>(s).expr.get(), st, depth + 1);
            break;
        case StmtNode::Kind::VarDecl:
            stats_expr(static_cast<const VarDeclStmt&>(s).init.get(), st, depth + 1);
            break;
        default:
            break;
    }
}
}  // namespace

AstStats ast_stats(const Block& root) {
    AstStats st;
    stats_stmt(root, st, 0);
    return st;
}

// ---------------------------------------------------------------- validate
std::vector<std::string> validate(const Block& root) {
    std::vector<std::string> problems;
    std::set<std::string> labels;
    std::vector<std::string> label_list, goto_list;
    collect_labels(root, label_list);
    collect_gotos(root, goto_list);
    for (const std::string& l : label_list) {
        if (!labels.insert(l).second) problems.push_back("duplicate label: " + l);
    }
    for (const std::string& g : goto_list) {
        if (!labels.count(g)) problems.push_back("goto to undefined label: " + g);
    }

    auto visit = [&](const StmtNode& n, int loop_depth, int switch_depth) {
        switch (n.kind) {
            case StmtNode::Kind::Break:
                if (loop_depth == 0 && switch_depth == 0)
                    problems.push_back("break outside loop/switch");
                break;
            case StmtNode::Kind::Continue:
                if (loop_depth == 0) problems.push_back("continue outside loop");
                break;
            case StmtNode::Kind::If: {
                const auto& i = static_cast<const IfStmt&>(n);
                if (!i.cond) problems.push_back("if without condition");
                if (!i.then_block) problems.push_back("if without then block");
                break;
            }
            case StmtNode::Kind::While:
                if (!static_cast<const WhileStmt&>(n).cond)
                    problems.push_back("while without condition");
                if (!static_cast<const WhileStmt&>(n).body)
                    problems.push_back("while without body");
                break;
            case StmtNode::Kind::DoWhile:
                if (!static_cast<const DoWhileStmt&>(n).cond)
                    problems.push_back("do-while without condition");
                if (!static_cast<const DoWhileStmt&>(n).body)
                    problems.push_back("do-while without body");
                break;
            case StmtNode::Kind::For:
                if (!static_cast<const ForStmt&>(n).body)
                    problems.push_back("for without body");
                break;
            case StmtNode::Kind::Switch: {
                const auto& sw = static_cast<const SwitchStmt&>(n);
                if (!sw.expr) problems.push_back("switch without expression");
                int defaults = 0;
                std::set<int64_t> seen;
                for (const auto& c : sw.cases) {
                    if (c.is_default) ++defaults;
                    if (!c.body) problems.push_back("switch case without body");
                    for (int64_t v : c.values)
                        if (!seen.insert(v).second)
                            problems.push_back("duplicate switch case value: " +
                                               std::to_string(v));
                }
                if (defaults > 1) problems.push_back("switch with multiple defaults");
                break;
            }
            case StmtNode::Kind::ExprStmt:
                if (!static_cast<const ExprStmt&>(n).expr)
                    problems.push_back("expression statement without expression");
                break;
            case StmtNode::Kind::VarDecl:
                if (static_cast<const VarDeclStmt&>(n).name.empty())
                    problems.push_back("variable declaration without name");
                break;
            default:
                break;
        }
    };
    walk_stmt(root, 0, 0, visit);
    return problems;
}

}  // namespace binoryx::ast
