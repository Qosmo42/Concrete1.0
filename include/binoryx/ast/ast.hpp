// BINORYX — high-level typed AST (the 0.7.0 decompiler representation).
// SPDX-License-Identifier: MIT
//
// Why this layer exists
// ---------------------
// Up to 0.6.1 the pipeline is: CFG -> SSA value DAG -> `Stmt` tree
// (include/binoryx/cfg/structurize.hpp) -> C text. `Stmt` is a tagged
// struct: it carries control structure (If/Loop/Switch/...) but no
// expression tree (conditions and definitions are bare SSA `ValueId`s),
// no types, and no provenance (which instruction / basic block a node
// came from). Code generation therefore re-derives expression shape,
// types and materialisation from the SSA DAG at print time, and there
// is nowhere to hang an independent, testable transformation pass.
//
// This header is the evolution of `Stmt`, not a parallel toy:
//   * every control construct `Stmt` can express has a typed node here
//     (Loop splits into While / DoWhile, and For is added for the
//     recovered-induction-variable form);
//   * expressions are real nodes (BinaryExpr, CallExpr, CastExpr,
//     ArrayAccess, MemberAccess, ...) instead of ValueId references,
//     while each node still records the SSA value it came from
//     (`ssa_value`) so analyses can walk back to the DAG;
//   * every node carries a `TypeRef` (filled from type recovery via
//     the bridge in binoryx/ast/bridge.hpp) and an `Origin`
//     (instruction addresses + basic-block ids);
//   * transformation passes (binoryx/ast/passes.hpp) and C generation
//     (binoryx/ast/c_printer.hpp, a Visitor) operate on this tree only.
//
// The bridge converts today's `StructuredFunction` + `SsaFunction`
// into this AST, so the structurizer and the existing code generator
// keep working unchanged while passes/printer are adopted node by
// node. See docs in the 0.7.0 AST report for the wiring steps that
// remain (origin stamping in the structurizer, materialisation policy
// moving from c_codegen into a pass, ...).

#pragma once

#include <cstdint>
#include <memory>
#include <optional>
#include <string>
#include <vector>

namespace binoryx::ast {

// ---------------------------------------------------------------------------
// Origin: provenance of a node in the original binary.
// ---------------------------------------------------------------------------
// `insn_addrs` are instruction addresses the node was recovered from
// (for a statement lowered from one basic block this is typically the
// block's range endpoints until the structurizer stamps exact
// per-statement addresses); `block_ids` are CFG/SSA basic-block ids.
// Both are sets: a node merged from several blocks (edge copies, a
// spliced branch) lists every contributor. Empty means "synthesised
// by a pass / not yet attributed", never "address 0".
struct Origin {
    std::vector<uint64_t> insn_addrs;
    std::vector<uint32_t> block_ids;

    bool empty() const { return insn_addrs.empty() && block_ids.empty(); }
    uint64_t primary_addr() const { return insn_addrs.empty() ? 0 : insn_addrs.front(); }

    void add_insn(uint64_t addr);
    void add_block(uint32_t id);
    void merge(const Origin& other);

    static Origin of_block(uint32_t id, uint64_t start_addr) {
        Origin o;
        o.add_block(id);
        if (start_addr != 0) o.add_insn(start_addr);
        return o;
    }
};

// ---------------------------------------------------------------------------
// TypeRef: the recovered C type of an expression / declaration.
// ---------------------------------------------------------------------------
// Deliberately a value type (cheap to copy onto every node) with a
// shared pointee/element. `name` preserves a recovered spelling that
// the structured form cannot express yet (e.g. "struct vtable_ops");
// `to_c()` then returns it verbatim. Width is in bytes, matching
// `Value::width` / `Var::width` in the SSA layer.
struct TypeRef {
    enum class Kind : uint8_t {
        Unknown = 0,
        Void,
        Bool,
        Int,      // signedness in is_signed, width in width_bytes
        Float,    // width 4 or 8
        Pointer,  // pointee may be null (= void*)
        Array,    // element + array_len (0 = unsized)
        Struct,   // name holds the tag
    } kind = Kind::Unknown;

    uint8_t width_bytes = 8;
    bool is_signed = false;
    std::shared_ptr<TypeRef> pointee;  // Pointer target / Array element
    uint64_t array_len = 0;
    std::string name;  // Struct tag, or verbatim recovered spelling

    bool is_pointer() const { return kind == Kind::Pointer; }
    bool is_integer() const { return kind == Kind::Int || kind == Kind::Bool; }
    bool is_void() const { return kind == Kind::Void; }

    // C spelling of the type alone: "uint32_t", "int64_t", "char *",
    // "struct foo *", "uint8_t[16]".
    std::string to_c() const;
    // C declaration of `ident` with this type, handling the array /
    // pointer declarator placement: "uint8_t buf[16]", "char *p".
    std::string declare(const std::string& ident) const;

    static TypeRef unknown(uint8_t width = 8) {
        TypeRef t;
        t.kind = Kind::Unknown;
        t.width_bytes = width;
        return t;
    }
    static TypeRef void_type() {
        TypeRef t;
        t.kind = Kind::Void;
        t.width_bytes = 0;
        return t;
    }
    static TypeRef boolean() {
        TypeRef t;
        t.kind = Kind::Bool;
        t.width_bytes = 1;
        return t;
    }
    static TypeRef integer(uint8_t width, bool is_signed) {
        TypeRef t;
        t.kind = Kind::Int;
        t.width_bytes = width;
        t.is_signed = is_signed;
        return t;
    }
    static TypeRef pointer_to(TypeRef target) {
        TypeRef t;
        t.kind = Kind::Pointer;
        t.width_bytes = 8;
        t.pointee = std::make_shared<TypeRef>(std::move(target));
        return t;
    }
    static TypeRef array_of(TypeRef elem, uint64_t len) {
        TypeRef t;
        t.kind = Kind::Array;
        t.width_bytes = uint8_t(elem.width_bytes * (len ? len : 1));
        t.pointee = std::make_shared<TypeRef>(std::move(elem));
        t.array_len = len;
        return t;
    }
    static TypeRef named(std::string spelling, uint8_t width = 8) {
        TypeRef t;
        t.kind = Kind::Struct;
        t.width_bytes = width;
        t.name = std::move(spelling);
        return t;
    }
};

// Parse a recovered C type spelling ("uint64_t", "int32_t", "char *",
// "void **", "struct foo *", "uint8_t[16]", "float") into a TypeRef.
// Unrecognised spellings are preserved verbatim via TypeRef::named so
// no recovered information is lost. This is how `Var::ctype` (written
// by type recovery) enters the AST.
TypeRef parse_ctype(const std::string& spelling);

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------
enum class BinaryOp : uint8_t {
    Add, Sub, Mul, Div, Mod,
    BitAnd, BitOr, BitXor, Shl, Shr, Sar,
    Eq, Ne, Lt, Le, Gt, Ge,
    LogicalAnd, LogicalOr,
    Comma,  // a, b -- sequencing, for multi-statement for headers
};
const char* binary_op_spelling(BinaryOp op);
bool binary_op_is_compare(BinaryOp op);
// The comparison that is true exactly when `op` is false (Eq<->Ne,
// Lt<->Ge, ...). Returns nullopt for non-comparisons.
std::optional<BinaryOp> negate_compare(BinaryOp op);

enum class UnaryOp : uint8_t {
    Neg,         // -x
    BitNot,      // ~x
    LogicalNot,  // !x
    Deref,       // *x
    AddrOf,      // &x
    PreInc, PreDec, PostInc, PostDec,
};

enum class AssignOp : uint8_t {
    Assign, AddAssign, SubAssign, MulAssign, DivAssign, ModAssign,
    AndAssign, OrAssign, XorAssign, ShlAssign, ShrAssign,
};

struct Expr;
using ExprPtr = std::unique_ptr<Expr>;

struct IntLiteral;
struct StringLiteral;
struct VarExpr;
struct BinaryExpr;
struct UnaryExpr;
struct CallExpr;
struct CastExpr;
struct ArrayAccess;
struct MemberAccess;
struct Assignment;
struct ConditionalExpr;

struct ExprVisitor {
    virtual ~ExprVisitor() = default;
    virtual void visit(IntLiteral& e) = 0;
    virtual void visit(StringLiteral& e) = 0;
    virtual void visit(VarExpr& e) = 0;
    virtual void visit(BinaryExpr& e) = 0;
    virtual void visit(UnaryExpr& e) = 0;
    virtual void visit(CallExpr& e) = 0;
    virtual void visit(CastExpr& e) = 0;
    virtual void visit(ArrayAccess& e) = 0;
    virtual void visit(MemberAccess& e) = 0;
    virtual void visit(Assignment& e) = 0;
    virtual void visit(ConditionalExpr& e) = 0;
};

struct Expr {
    enum class Kind : uint8_t {
        IntLiteral, StringLiteral, Var, Binary, Unary, Call, Cast,
        ArrayAccess, MemberAccess, Assignment, Conditional,
    } kind;

    TypeRef type;
    Origin origin;
    // SSA value this expression was lowered from (binoryx::ValueId),
    // when known. Lets a pass consult def-use information without the
    // AST depending on the SSA headers.
    std::optional<uint32_t> ssa_value;

    explicit Expr(Kind k) : kind(k) {}
    virtual ~Expr() = default;
    Expr(const Expr&) = delete;
    Expr& operator=(const Expr&) = delete;

    virtual void accept(ExprVisitor& v) = 0;
    virtual ExprPtr clone() const = 0;

    // Used by clone() implementations; public so node subclasses in
    // other translation units can reuse it.
    void copy_base_to(Expr& dst) const {
        dst.type = type;
        dst.origin = origin;
        dst.ssa_value = ssa_value;
    }
};

struct IntLiteral : Expr {
    uint64_t bits = 0;  // value modulo 2^(8*type.width_bytes)
    IntLiteral() : Expr(Kind::IntLiteral) {}
    // Sign-extended view according to `type`.
    int64_t as_signed() const;
    bool is_zero() const { return bits == 0; }
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
    static std::unique_ptr<IntLiteral> make(uint64_t bits, TypeRef type, Origin origin = {});
};

struct StringLiteral : Expr {
    std::string text;  // decoded contents, unescaped
    StringLiteral() : Expr(Kind::StringLiteral) { type = TypeRef::pointer_to(TypeRef::integer(1, true)); }
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
};

struct VarExpr : Expr {
    std::string name;
    std::optional<uint32_t> var_id;  // binoryx::Var id, when known
    VarExpr() : Expr(Kind::Var) {}
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
    static std::unique_ptr<VarExpr> make(std::string name, TypeRef type,
                                         std::optional<uint32_t> var_id = std::nullopt,
                                         Origin origin = {});
};

struct BinaryExpr : Expr {
    BinaryOp op = BinaryOp::Add;
    ExprPtr lhs, rhs;
    BinaryExpr() : Expr(Kind::Binary) {}
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
    static std::unique_ptr<BinaryExpr> make(BinaryOp op, ExprPtr lhs, ExprPtr rhs,
                                            TypeRef type, Origin origin = {});
};

struct UnaryExpr : Expr {
    UnaryOp op = UnaryOp::Neg;
    ExprPtr operand;
    UnaryExpr() : Expr(Kind::Unary) {}
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
    static std::unique_ptr<UnaryExpr> make(UnaryOp op, ExprPtr operand, TypeRef type,
                                           Origin origin = {});
};

struct CallExpr : Expr {
    ExprPtr callee;  // VarExpr for a direct call, anything else indirect
    std::vector<ExprPtr> args;
    CallExpr() : Expr(Kind::Call) {}
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
};

struct CastExpr : Expr {
    ExprPtr operand;  // `type` (base) is the target type
    CastExpr() : Expr(Kind::Cast) {}
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
    static std::unique_ptr<CastExpr> make(TypeRef target, ExprPtr operand, Origin origin = {});
};

struct ArrayAccess : Expr {
    ExprPtr base;
    ExprPtr index;
    ArrayAccess() : Expr(Kind::ArrayAccess) {}
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
};

struct MemberAccess : Expr {
    ExprPtr base;
    std::string field;                 // "field_16" until named by recovery
    bool arrow = true;                 // base->field vs base.field
    std::optional<int64_t> offset;     // byte offset in the object, when known
    MemberAccess() : Expr(Kind::MemberAccess) {}
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
};

// Assignment is an expression (as in C) so it can appear as a For step
// or nested; as a statement it is wrapped in ExprStmt.
struct Assignment : Expr {
    AssignOp op = AssignOp::Assign;
    ExprPtr target;  // VarExpr / ArrayAccess / MemberAccess / Deref
    ExprPtr value;
    Assignment() : Expr(Kind::Assignment) {}
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
    static std::unique_ptr<Assignment> make(ExprPtr target, ExprPtr value,
                                            AssignOp op = AssignOp::Assign, Origin origin = {});
};

// cond ? then_expr : else_expr — the lowering of SSA `Select`.
struct ConditionalExpr : Expr {
    ExprPtr cond, then_expr, else_expr;
    ConditionalExpr() : Expr(Kind::Conditional) {}
    void accept(ExprVisitor& v) override { v.visit(*this); }
    ExprPtr clone() const override;
};

// True when evaluating `e` can have an observable effect (call,
// assignment, inc/dec). Loads are treated as pure for the passes
// here, matching simplify_value's rule in the SSA layer.
bool expr_has_side_effects(const Expr& e);

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------
struct StmtNode;
using StmtPtr = std::unique_ptr<StmtNode>;

struct Block;
struct IfStmt;
struct SwitchStmt;
struct ForStmt;
struct WhileStmt;
struct DoWhileStmt;
struct BreakStmt;
struct ContinueStmt;
struct ReturnStmt;
struct GotoStmt;
struct LabelStmt;
struct ExprStmt;
struct VarDeclStmt;
struct CommentStmt;

struct StmtVisitor {
    virtual ~StmtVisitor() = default;
    virtual void visit(Block& s) = 0;
    virtual void visit(IfStmt& s) = 0;
    virtual void visit(SwitchStmt& s) = 0;
    virtual void visit(ForStmt& s) = 0;
    virtual void visit(WhileStmt& s) = 0;
    virtual void visit(DoWhileStmt& s) = 0;
    virtual void visit(BreakStmt& s) = 0;
    virtual void visit(ContinueStmt& s) = 0;
    virtual void visit(ReturnStmt& s) = 0;
    virtual void visit(GotoStmt& s) = 0;
    virtual void visit(LabelStmt& s) = 0;
    virtual void visit(ExprStmt& s) = 0;
    virtual void visit(VarDeclStmt& s) = 0;
    virtual void visit(CommentStmt& s) = 0;
};

struct StmtNode {
    enum class Kind : uint8_t {
        Block, If, Switch, For, While, DoWhile, Break, Continue,
        Return, Goto, Label, ExprStmt, VarDecl, Comment,
    } kind;

    Origin origin;

    explicit StmtNode(Kind k) : kind(k) {}
    virtual ~StmtNode() = default;
    StmtNode(const StmtNode&) = delete;
    StmtNode& operator=(const StmtNode&) = delete;

    virtual void accept(StmtVisitor& v) = 0;
    virtual StmtPtr clone() const = 0;

    void copy_base_to(StmtNode& dst) const { dst.origin = origin; }
};

struct Block : StmtNode {
    std::vector<StmtPtr> stmts;
    Block() : StmtNode(Kind::Block) {}
    bool empty() const { return stmts.empty(); }
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
    std::unique_ptr<Block> clone_block() const;
};

struct IfStmt : StmtNode {
    ExprPtr cond;
    std::unique_ptr<Block> then_block;
    std::unique_ptr<Block> else_block;  // null = no else
    IfStmt() : StmtNode(Kind::If) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct SwitchStmt : StmtNode {
    struct Case {
        std::vector<int64_t> values;  // stacked labels sharing one body
        bool is_default = false;
        std::unique_ptr<Block> body;  // empty body = fallthrough to next case
        Origin origin;
    };
    ExprPtr expr;
    std::vector<Case> cases;
    SwitchStmt() : StmtNode(Kind::Switch) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct ForStmt : StmtNode {
    StmtPtr init;      // VarDeclStmt / ExprStmt, or null
    ExprPtr cond;      // null = always true
    ExprPtr step;      // Assignment / inc-dec / call, or null
    std::unique_ptr<Block> body;
    ForStmt() : StmtNode(Kind::For) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct WhileStmt : StmtNode {
    ExprPtr cond;
    std::unique_ptr<Block> body;
    WhileStmt() : StmtNode(Kind::While) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct DoWhileStmt : StmtNode {
    ExprPtr cond;
    std::unique_ptr<Block> body;
    DoWhileStmt() : StmtNode(Kind::DoWhile) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct BreakStmt : StmtNode {
    BreakStmt() : StmtNode(Kind::Break) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct ContinueStmt : StmtNode {
    ContinueStmt() : StmtNode(Kind::Continue) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct ReturnStmt : StmtNode {
    ExprPtr value;  // null = bare return
    ReturnStmt() : StmtNode(Kind::Return) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct GotoStmt : StmtNode {
    std::string label;
    GotoStmt() : StmtNode(Kind::Goto) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct LabelStmt : StmtNode {
    std::string label;
    LabelStmt() : StmtNode(Kind::Label) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct ExprStmt : StmtNode {
    ExprPtr expr;
    ExprStmt() : StmtNode(Kind::ExprStmt) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
    static std::unique_ptr<ExprStmt> make(ExprPtr expr, Origin origin = {});
};

struct VarDeclStmt : StmtNode {
    std::string name;
    TypeRef type;
    ExprPtr init;  // may be null
    std::optional<uint32_t> var_id;
    VarDeclStmt() : StmtNode(Kind::VarDecl) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

struct CommentStmt : StmtNode {
    std::string text;
    CommentStmt() : StmtNode(Kind::Comment) {}
    void accept(StmtVisitor& v) override { v.visit(*this); }
    StmtPtr clone() const override;
};

// ---------------------------------------------------------------------------
// Function
// ---------------------------------------------------------------------------
struct HlFunction {
    struct Param {
        std::string name;
        TypeRef type;
        std::optional<uint32_t> var_id;
        Origin origin;
    };
    std::string name;
    TypeRef return_type = TypeRef::integer(8, false);
    std::vector<Param> params;
    std::unique_ptr<Block> body;
    Origin origin;  // entry address / entry block
};

// ---------------------------------------------------------------------------
// Tree queries (used by passes; also the structurizer's future tools)
// ---------------------------------------------------------------------------
// Any LabelStmt at any depth inside `s`.
bool contains_label(const StmtNode& s);
// A Break that binds to the construct directly containing `s`
// (i.e. not inside a nested loop/switch).
bool contains_own_break(const StmtNode& s);
// A Continue that binds to the loop directly containing `s`
// (not inside a nested loop; a switch does not capture continue).
bool contains_own_continue(const StmtNode& s);

void collect_labels(const StmtNode& s, std::vector<std::string>& out);
void collect_gotos(const StmtNode& s, std::vector<std::string>& out);

struct AstStats {
    size_t stmts = 0;
    size_t exprs = 0;
    size_t nodes_with_origin = 0;
    size_t max_depth = 0;
};
AstStats ast_stats(const Block& root);

// Structural validation: break/continue placement, duplicate labels,
// goto targets defined, at most one switch default, non-null required
// children. Returns human-readable problems (empty = valid). Passes
// are expected to keep the tree valid; tests assert it.
std::vector<std::string> validate(const Block& root);

}  // namespace binoryx::ast
