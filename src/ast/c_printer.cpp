// BINORYX — C generation from the HL AST via the Visitor interface.
// SPDX-License-Identifier: MIT

#include "binoryx/ast/c_printer.hpp"
#include "binoryx/analysis/string_evidence.hpp"

#include <cstdio>

namespace binoryx::ast {
namespace {

// C operator precedence (higher binds tighter), only the levels the
// AST can produce.
enum Prec : int {
    P_Comma = 0,
    P_Assign = 1,
    P_Cond = 2,
    P_LogicOr = 3,
    P_LogicAnd = 4,
    P_BitOr = 5,
    P_BitXor = 6,
    P_BitAnd = 7,
    P_Equality = 8,
    P_Relational = 9,
    P_Shift = 10,
    P_Add = 11,
    P_Mul = 12,
    P_Unary = 13,
    P_Postfix = 14,
    P_Primary = 15,
};

int binary_prec(BinaryOp op) {
    switch (op) {
        case BinaryOp::Comma: return P_Comma;
        case BinaryOp::LogicalOr: return P_LogicOr;
        case BinaryOp::LogicalAnd: return P_LogicAnd;
        case BinaryOp::BitOr: return P_BitOr;
        case BinaryOp::BitXor: return P_BitXor;
        case BinaryOp::BitAnd: return P_BitAnd;
        case BinaryOp::Eq: case BinaryOp::Ne: return P_Equality;
        case BinaryOp::Lt: case BinaryOp::Le:
        case BinaryOp::Gt: case BinaryOp::Ge: return P_Relational;
        case BinaryOp::Shl: case BinaryOp::Shr: case BinaryOp::Sar: return P_Shift;
        case BinaryOp::Add: case BinaryOp::Sub: return P_Add;
        case BinaryOp::Mul: case BinaryOp::Div: case BinaryOp::Mod: return P_Mul;
    }
    return P_Primary;
}

const char* assign_spelling(AssignOp op) {
    switch (op) {
        case AssignOp::Assign: return "=";
        case AssignOp::AddAssign: return "+=";
        case AssignOp::SubAssign: return "-=";
        case AssignOp::MulAssign: return "*=";
        case AssignOp::DivAssign: return "/=";
        case AssignOp::ModAssign: return "%=";
        case AssignOp::AndAssign: return "&=";
        case AssignOp::OrAssign: return "|=";
        case AssignOp::XorAssign: return "^=";
        case AssignOp::ShlAssign: return "<<=";
        case AssignOp::ShrAssign: return ">>=";
    }
    return "=";
}

std::string escape_string(const std::string& text) {
    std::string out = "\"";
    // Valid UTF-8 is emitted as itself (readable, and byte-identical
    // when recompiled from UTF-8 source).  Other non-printable bytes
    // use 3-digit octal, never \x: a hex escape is greedy and would
    // swallow a following hex digit ("\x85a" is one character, not
    // byte 0x85 then 'a').
    for (size_t i = 0; i < text.size();) {
        const unsigned char c = (unsigned char)(text[i]);
        switch (c) {
            case '"': out += "\\\""; ++i; break;
            case '\\': out += "\\\\"; ++i; break;
            case '\n': out += "\\n"; ++i; break;
            case '\r': out += "\\r"; ++i; break;
            case '\t': out += "\\t"; ++i; break;
            case '\0': out += "\\0"; ++i; break;
            default:
                if (c >= 0x20 && c < 0x7f) {
                    out += char(c);
                    ++i;
                } else if (c >= 0x80) {
                    const size_t len = utf8_sequence_len(
                        reinterpret_cast<const uint8_t*>(text.data()) + i,
                        text.size() - i);
                    if (len > 1) {
                        out.append(text, i, len);
                        i += len;
                    } else {
                        char buf[8];
                        std::snprintf(buf, sizeof(buf), "\\%03o", c);
                        out += buf;
                        ++i;
                    }
                } else {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\%03o", c);
                    out += buf;
                    ++i;
                }
        }
    }
    out += '"';
    return out;
}

// Expression printer: a Visitor that builds the rendered text in
// `out`, parenthesising by the precedence of the *rendered* form.
struct ExprPrinter : ExprVisitor {
    const CPrinterOptions& opt;
    std::string out;
    int prec = P_Primary;

    explicit ExprPrinter(const CPrinterOptions& o) : opt(o) {}

    std::string render(const Expr& e, int parent_prec) {
        ExprPrinter sub(opt);
        const_cast<Expr&>(e).accept(sub);
        if (sub.prec < parent_prec) return "(" + sub.out + ")";
        return sub.out;
    }

    void visit(IntLiteral& e) override {
        prec = P_Primary;
        if (e.type.kind == TypeRef::Kind::Bool) {
            out = e.bits ? "true" : "false";
            return;
        }
        if (e.type.is_signed && e.as_signed() < 0) {
            // INT64_MIN has no positive literal spelling; emit the
            // usual -(9223372036854775807LL - 1) form via cast.
            if (e.as_signed() == INT64_MIN) {
                out = "((int64_t)0x8000000000000000ULL)";
                return;
            }
            out = "-" + std::to_string(-e.as_signed());
            prec = P_Unary;
            return;
        }
        char buf[40];
        if (opt.hex_literals && e.bits > 9)
            std::snprintf(buf, sizeof(buf), "0x%llx", (unsigned long long)e.bits);
        else
            std::snprintf(buf, sizeof(buf), "%llu", (unsigned long long)e.bits);
        out = buf;
        if (e.type.width_bytes >= 8 && !e.type.is_signed) out += "ULL";
        else if (e.type.width_bytes >= 8 && e.type.is_signed) out += "LL";
        else if (e.bits > 0x7fffffffULL) out += "U";
    }
    void visit(StringLiteral& e) override {
        prec = P_Primary;
        out = escape_string(e.text);
    }
    void visit(VarExpr& e) override {
        prec = P_Primary;
        out = e.name.empty() ? "v_unknown" : e.name;
    }
    void visit(BinaryExpr& e) override {
        prec = binary_prec(e.op);
        std::string l = e.lhs ? render(*e.lhs, prec) : "0";
        // Right operand of a left-associative operator needs parens
        // at equal precedence: a - (b - c), a << (b << c).
        std::string r = e.rhs ? render(*e.rhs, prec + 1) : "0";
        if (e.op == BinaryOp::Comma)
            out = l + ", " + r;
        else
            out = l + " " + binary_op_spelling(e.op) + " " + r;
    }
    void visit(UnaryExpr& e) override {
        switch (e.op) {
            case UnaryOp::PostInc:
                prec = P_Postfix;
                out = render(*e.operand, P_Postfix) + "++";
                break;
            case UnaryOp::PostDec:
                prec = P_Postfix;
                out = render(*e.operand, P_Postfix) + "--";
                break;
            case UnaryOp::PreInc:
                prec = P_Unary;
                out = "++" + render(*e.operand, P_Unary);
                break;
            case UnaryOp::PreDec:
                prec = P_Unary;
                out = "--" + render(*e.operand, P_Unary);
                break;
            case UnaryOp::Neg:
                prec = P_Unary;
                out = "-" + render(*e.operand, P_Unary);
                break;
            case UnaryOp::BitNot:
                prec = P_Unary;
                out = "~" + render(*e.operand, P_Unary);
                break;
            case UnaryOp::LogicalNot:
                prec = P_Unary;
                out = "!" + render(*e.operand, P_Unary);
                break;
            case UnaryOp::Deref:
                prec = P_Unary;
                out = "*" + render(*e.operand, P_Unary);
                break;
            case UnaryOp::AddrOf:
                prec = P_Unary;
                out = "&" + render(*e.operand, P_Unary);
                break;
        }
    }
    void visit(CallExpr& e) override {
        prec = P_Postfix;
        out = e.callee ? render(*e.callee, P_Postfix) : "unknown_callee";
        out += "(";
        for (size_t i = 0; i < e.args.size(); ++i) {
            if (i) out += ", ";
            out += e.args[i] ? render(*e.args[i], P_Assign) : "0";
        }
        out += ")";
    }
    void visit(CastExpr& e) override {
        prec = P_Unary;
        out = "(" + e.type.to_c() + ")" +
              (e.operand ? render(*e.operand, P_Unary) : std::string("0"));
    }
    void visit(ArrayAccess& e) override {
        prec = P_Postfix;
        out = (e.base ? render(*e.base, P_Postfix) : std::string("0")) + "[" +
              (e.index ? render(*e.index, 0) : std::string("0")) + "]";
    }
    void visit(MemberAccess& e) override {
        prec = P_Postfix;
        out = (e.base ? render(*e.base, P_Postfix) : std::string("0")) +
              (e.arrow ? "->" : ".") + e.field;
    }
    void visit(Assignment& e) override {
        prec = P_Assign;
        out = (e.target ? render(*e.target, P_Unary) : std::string("v_unknown")) + " " +
              assign_spelling(e.op) + " " +
              (e.value ? render(*e.value, P_Assign) : std::string("0"));
    }
    void visit(ConditionalExpr& e) override {
        prec = P_Cond;
        out = (e.cond ? render(*e.cond, P_LogicOr) : std::string("0")) + " ? " +
              (e.then_expr ? render(*e.then_expr, 0) : std::string("0")) + " : " +
              (e.else_expr ? render(*e.else_expr, P_Cond) : std::string("0"));
    }
};

// Statement printer: also a Visitor; owns indentation and braces.
struct StmtPrinter : StmtVisitor {
    const CPrinterOptions& opt;
    std::string out;
    int level = 0;

    explicit StmtPrinter(const CPrinterOptions& o) : opt(o) {}

    std::string pad() const { return std::string(size_t(level * opt.indent_width), ' '); }
    std::string expr(const Expr* e) const {
        if (!e) return "0";
        ExprPrinter p(opt);
        return p.render(*e, 0);
    }
    std::string origin_note(const Origin& origin) const {
        if (!opt.annotate_origin || origin.empty()) return "";
        std::string note = " /*";
        char buf[32];
        for (uint64_t a : origin.insn_addrs) {
            std::snprintf(buf, sizeof(buf), " 0x%llx", (unsigned long long)a);
            note += buf;
        }
        for (uint32_t b : origin.block_ids) note += " bb" + std::to_string(b);
        note += " */";
        return note;
    }
    void line(const std::string& text, const Origin& origin = {}) {
        out += pad() + text + origin_note(origin) + "\n";
    }
    // Print a block's statements at the current level (no braces).
    void stmts(const Block* block) {
        if (!block) return;
        for (const auto& s : block->stmts)
            if (s) s->accept(*this);
    }
    // "header {" ... "}" at the current level.
    void braced(const std::string& header, const Block* body, const Origin& origin) {
        line(header + " {", origin);
        ++level;
        stmts(body);
        --level;
        line("}");
    }

    void visit(Block& s) override {
        // A bare nested block keeps its braces (scope is visible).
        line("{", s.origin);
        ++level;
        stmts(&s);
        --level;
        line("}");
    }
    void visit(IfStmt& s) override {
        line("if (" + expr(s.cond.get()) + ") {", s.origin);
        ++level;
        stmts(s.then_block.get());
        --level;
        if (s.else_block) {
            // else-if chains print in the usual flat form.
            if (s.else_block->stmts.size() == 1 && s.else_block->stmts[0] &&
                s.else_block->stmts[0]->kind == StmtNode::Kind::If) {
                out += pad() + "} else ";
                // Render the nested if at this level without its pad.
                StmtPrinter sub(opt);
                sub.level = level;
                s.else_block->stmts[0]->accept(sub);
                std::string rendered = sub.out;
                size_t first = rendered.find_first_not_of(' ');
                if (first != std::string::npos) rendered.erase(0, first);
                out += rendered;
                return;
            }
            line("} else {");
            ++level;
            stmts(s.else_block.get());
            --level;
        }
        line("}");
    }
    void visit(SwitchStmt& s) override {
        line("switch (" + expr(s.expr.get()) + ") {", s.origin);
        ++level;
        for (const auto& c : s.cases) {
            if (c.is_default) {
                line("default:", c.origin);
            } else {
                for (int64_t v : c.values) line("case " + std::to_string(v) + ":", c.origin);
            }
            ++level;
            stmts(c.body.get());
            --level;
        }
        --level;
        line("}");
    }
    void visit(ForStmt& s) override {
        std::string init;
        if (s.init) {
            StmtPrinter sub(opt);
            s.init->accept(sub);
            init = sub.out;
            // Strip trailing ";\n" and indentation: the for-header
            // supplies its own semicolons.
            while (!init.empty() && (init.back() == '\n' || init.back() == ' ')) init.pop_back();
            if (!init.empty() && init.back() == ';') init.pop_back();
            size_t first = init.find_first_not_of(' ');
            if (first != std::string::npos) init.erase(0, first);
        }
        std::string header = "for (" + init + "; " +
                             (s.cond ? expr(s.cond.get()) : std::string()) + "; " +
                             (s.step ? expr(s.step.get()) : std::string()) + ")";
        braced(header, s.body.get(), s.origin);
    }
    void visit(WhileStmt& s) override {
        braced("while (" + expr(s.cond.get()) + ")", s.body.get(), s.origin);
    }
    void visit(DoWhileStmt& s) override {
        line("do {", s.origin);
        ++level;
        stmts(s.body.get());
        --level;
        line("} while (" + expr(s.cond.get()) + ");");
    }
    void visit(BreakStmt& s) override { line("break;", s.origin); }
    void visit(ContinueStmt& s) override { line("continue;", s.origin); }
    void visit(ReturnStmt& s) override {
        line(s.value ? "return " + expr(s.value.get()) + ";" : "return;", s.origin);
    }
    void visit(GotoStmt& s) override { line("goto " + s.label + ";", s.origin); }
    void visit(LabelStmt& s) override {
        // Labels sit one level out, as in the existing codegen.
        int saved = level;
        if (level > 0) --level;
        line(s.label + ":;", s.origin);
        level = saved;
    }
    void visit(ExprStmt& s) override { line(expr(s.expr.get()) + ";", s.origin); }
    void visit(VarDeclStmt& s) override {
        std::string decl = s.type.declare(s.name);
        if (s.init) decl += " = " + expr(s.init.get());
        line(decl + ";", s.origin);
    }
    void visit(CommentStmt& s) override { line("/* " + s.text + " */", s.origin); }
};

}  // namespace

std::string print_block(const Block& block, const CPrinterOptions& opt, int indent_level) {
    StmtPrinter printer(opt);
    printer.level = indent_level;
    printer.stmts(&block);
    return printer.out;
}

std::string print_expr(const Expr& expr, const CPrinterOptions& opt) {
    ExprPrinter printer(opt);
    return printer.render(expr, 0);
}

std::string print_function(const HlFunction& fn, const CPrinterOptions& opt) {
    std::string out = fn.return_type.declare(fn.name) + "(";
    if (fn.params.empty()) {
        out += "void";
    } else {
        for (size_t i = 0; i < fn.params.size(); ++i) {
            if (i) out += ", ";
            out += fn.params[i].type.declare(fn.params[i].name);
        }
    }
    out += ") {\n";
    if (fn.body) out += print_block(*fn.body, opt, 1);
    out += "}\n";
    return out;
}

}  // namespace binoryx::ast
