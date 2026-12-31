// BINORYX 0.7.0 HL AST — unit tests (AST core + recovery passes).
// Built by CMake as binoryx_ast_tests (see the unit_test foreach in
// CMakeLists.txt). Also builds standalone against the AST TUs only:
//   c++ -std=c++20 -I include tests/unit/ast_tests.cpp src/ast/*.cpp
//       -o ast_tests && ./ast_tests
#include <cstdio>
#include <memory>
#include <string>
#include <vector>

#include "binoryx/ast/bridge.hpp"
#include "binoryx/ast/c_printer.hpp"
#include "binoryx/ast/passes.hpp"

using namespace binoryx::ast;

namespace {
int failures = 0;
int checks = 0;
void check(bool ok, const char* what) {
    ++checks;
    std::printf("%s %s\n", ok ? "PASS" : "FAIL", what);
    if (!ok) ++failures;
}
bool contains(const std::string& s, const std::string& needle) {
    return s.find(needle) != std::string::npos;
}

ExprPtr lit(uint64_t v, uint8_t w = 8, bool is_signed = false) {
    return IntLiteral::make(v, TypeRef::integer(w, is_signed));
}
ExprPtr var(const char* name, uint8_t w = 8, bool is_signed = false) {
    return VarExpr::make(name, TypeRef::integer(w, is_signed));
}
ExprPtr bin(BinaryOp op, ExprPtr l, ExprPtr r) {
    TypeRef t = l->type;
    return BinaryExpr::make(op, std::move(l), std::move(r), t);
}
std::unique_ptr<Block> block_from(std::vector<StmtPtr> stmts) {
    auto b = std::make_unique<Block>();
    b->stmts = std::move(stmts);
    return b;
}
template <typename... Ts>
std::vector<StmtPtr> vec(Ts&&... ts) {
    std::vector<StmtPtr> v;
    (v.push_back(std::move(ts)), ...);
    return v;
}
template <typename... Ts>
std::unique_ptr<Block> block_of(Ts&&... ts) {
    return block_from(vec(std::move(ts)...));
}
StmtPtr expr_stmt(ExprPtr e) { return ExprStmt::make(std::move(e)); }
StmtPtr assign_stmt(const char* name, ExprPtr value) {
    return expr_stmt(Assignment::make(var(name), std::move(value)));
}
StmtPtr return_stmt(ExprPtr v) {
    auto r = std::make_unique<ReturnStmt>();
    r->value = std::move(v);
    return r;
}
ExprPtr var_t(const char* name, TypeRef type) {
    return VarExpr::make(name, std::move(type));
}
// Variable of pointer-to-elem type, e.g. ptr_var("base", integer(4,false))
// is uint32_t *base.
ExprPtr ptr_var(const char* name, TypeRef elem) {
    return VarExpr::make(name, TypeRef::pointer_to(std::move(elem)));
}
// *(elem *)(addr) -- the shape the bridge lowers Load/Store to.
ExprPtr deref_cast(TypeRef elem, ExprPtr addr) {
    auto cast = CastExpr::make(TypeRef::pointer_to(elem), std::move(addr));
    return UnaryExpr::make(UnaryOp::Deref, std::move(cast), elem);
}
StmtPtr while_stmt(ExprPtr cond, std::vector<StmtPtr> body) {
    auto w = std::make_unique<WhileStmt>();
    w->cond = std::move(cond);
    w->body = block_from(std::move(body));
    return w;
}
int count_occurrences(const std::string& s, const std::string& needle) {
    int n = 0;
    for (size_t pos = 0; (pos = s.find(needle, pos)) != std::string::npos;
         pos += needle.size())
        ++n;
    return n;
}
StmtPtr if_stmt(ExprPtr cond, std::vector<StmtPtr> then_stmts,
                std::vector<StmtPtr> else_stmts = {}) {
    auto i = std::make_unique<IfStmt>();
    i->cond = std::move(cond);
    i->then_block = block_from(std::move(then_stmts));
    if (!else_stmts.empty()) i->else_block = block_from(std::move(else_stmts));
    return i;
}
}  // namespace

int main() {
    // ---------------------------------------------------------- types
    check(parse_ctype("uint64_t").to_c() == "uint64_t", "parse_ctype uint64_t");
    check(parse_ctype("char *").to_c() == "char *", "parse_ctype char*");
    check(parse_ctype("void **").to_c() == "void * *", "parse_ctype void**");
    check(parse_ctype("struct foo *").to_c() == "struct foo *", "parse_ctype struct ptr");
    check(parse_ctype("uint8_t[16]").declare("buf") == "uint8_t buf[16]",
          "parse_ctype array declare");
    check(parse_ctype("int32_t").is_signed, "parse_ctype signed");
    check(parse_ctype("my_typedef").to_c() == "my_typedef", "parse_ctype verbatim fallback");
    check(TypeRef::pointer_to(TypeRef::integer(1, true)).declare("p") == "int8_t *p",
          "pointer declare");

    // ---------------------------------------------------------- printer: expressions
    check(print_expr(*bin(BinaryOp::Sub, var("a"),
                          bin(BinaryOp::Sub, var("b"), var("c")))) == "a - (b - c)",
          "printer right-nested subtraction parenthesised");
    check(print_expr(*bin(BinaryOp::Add, bin(BinaryOp::Mul, var("a"), var("b")),
                          var("c"))) == "a * b + c",
          "printer precedence mul over add");
    check(print_expr(*UnaryExpr::make(UnaryOp::LogicalNot,
                                      bin(BinaryOp::Eq, var("a"), lit(0)),
                                      TypeRef::integer(4, true))) == "!(a == 0ULL)",
          "printer logical not of comparison");
    {
        auto arr = std::make_unique<ArrayAccess>();
        arr->type = TypeRef::integer(4, false);
        arr->base = var("table");
        arr->index = bin(BinaryOp::Add, var("i"), lit(1));
        check(print_expr(*arr) == "table[i + 1ULL]", "printer array access");
        auto mem = std::make_unique<MemberAccess>();
        mem->type = TypeRef::integer(8, false);
        mem->base = var("obj");
        mem->field = "field_16";
        mem->arrow = true;
        mem->offset = 16;
        check(print_expr(*mem) == "obj->field_16", "printer member access");
        auto cast = CastExpr::make(TypeRef::pointer_to(TypeRef::integer(4, false)), var("p"));
        auto deref = UnaryExpr::make(UnaryOp::Deref, std::move(cast),
                                     TypeRef::integer(4, false));
        check(print_expr(*deref) == "*(uint32_t *)p", "printer deref cast");
        auto call = std::make_unique<CallExpr>();
        call->type = TypeRef::integer(4, true);
        call->callee = var("printf");
        auto str = std::make_unique<StringLiteral>();
        str->text = "hi\n\"x\"";
        call->args.push_back(std::move(str));
        call->args.push_back(var("n"));
        check(print_expr(*call) == "printf(\"hi\\n\\\"x\\\"\", n)", "printer call + string escape");
        auto cond = std::make_unique<ConditionalExpr>();
        cond->type = TypeRef::integer(8, false);
        cond->cond = bin(BinaryOp::Lt, var("a"), var("b"));
        cond->then_expr = var("a");
        cond->else_expr = var("b");
        check(print_expr(*cond) == "a < b ? a : b", "printer conditional");
        auto neg = IntLiteral::make(uint64_t(-5), TypeRef::integer(4, true));
        check(print_expr(*neg) == "-5", "printer negative literal");
    }

    // ---------------------------------------------------------- printer: function
    {
        HlFunction fn;
        fn.name = "sum_to";
        fn.return_type = TypeRef::integer(8, false);
        fn.params.push_back({"n", TypeRef::integer(8, false), std::nullopt, {}});
        std::vector<StmtPtr> body;
        auto decl = std::make_unique<VarDeclStmt>();
        decl->name = "total";
        decl->type = TypeRef::integer(8, false);
        decl->init = lit(0);
        body.push_back(std::move(decl));
        auto for_stmt = std::make_unique<ForStmt>();
        auto idecl = std::make_unique<VarDeclStmt>();
        idecl->name = "i";
        idecl->type = TypeRef::integer(8, false);
        idecl->init = lit(0);
        for_stmt->init = std::move(idecl);
        for_stmt->cond = bin(BinaryOp::Lt, var("i"), var("n"));
        for_stmt->step = UnaryExpr::make(UnaryOp::PostInc, var("i"),
                                         TypeRef::integer(8, false));
        std::vector<StmtPtr> loop_body;
        loop_body.push_back(expr_stmt(Assignment::make(var("total"), var("i"),
                                                       AssignOp::AddAssign)));
        for_stmt->body = block_from(std::move(loop_body));
        for_stmt->origin = Origin::of_block(3, 0x401000);
        body.push_back(std::move(for_stmt));
        body.push_back(return_stmt(var("total")));
        fn.body = block_from(std::move(body));
        std::string text = print_function(fn);
        check(contains(text, "uint64_t sum_to(uint64_t n) {"), "printer function signature");
        check(contains(text, "for (uint64_t i = 0ULL; i < n; i++) {"), "printer for loop");
        check(contains(text, "total += i;"), "printer compound assignment");
        CPrinterOptions annotated;
        annotated.annotate_origin = true;
        check(contains(print_function(fn, annotated), "/* 0x401000 bb3 */"),
              "printer origin annotation");
        check(validate(*fn.body).empty(), "validate clean function");
        AstStats st = ast_stats(*fn.body);
        check(st.stmts > 5 && st.exprs > 5 && st.nodes_with_origin >= 1, "ast_stats counts");
    }
    {
        // else-if chain + switch + do-while + goto/label
        std::vector<StmtPtr> body;
        std::vector<StmtPtr> else_part;
        else_part.push_back(if_stmt(bin(BinaryOp::Eq, var("x"), lit(2)),
                                    vec(assign_stmt("y", lit(2))),
                                    vec(assign_stmt("y", lit(3)))));
        body.push_back(if_stmt(bin(BinaryOp::Eq, var("x"), lit(1)),
                               vec(assign_stmt("y", lit(1))), std::move(else_part)));
        auto sw = std::make_unique<SwitchStmt>();
        sw->expr = var("x");
        SwitchStmt::Case c1;
        c1.values = {1};
        c1.body = block_of();
        SwitchStmt::Case c2;
        c2.values = {2};
        std::vector<StmtPtr> c2body;
        c2body.push_back(assign_stmt("y", lit(9)));
        c2body.push_back(std::make_unique<BreakStmt>());
        c2.body = block_from(std::move(c2body));
        SwitchStmt::Case cd;
        cd.is_default = true;
        std::vector<StmtPtr> cdbody;
        cdbody.push_back(std::make_unique<BreakStmt>());
        cd.body = block_from(std::move(cdbody));
        sw->cases.push_back(std::move(c1));
        sw->cases.push_back(std::move(c2));
        sw->cases.push_back(std::move(cd));
        body.push_back(std::move(sw));
        auto dw = std::make_unique<DoWhileStmt>();
        dw->cond = bin(BinaryOp::Lt, var("i"), lit(10));
        dw->body = block_of(expr_stmt(UnaryExpr::make(UnaryOp::PostInc, var("i"),
                                                       TypeRef::integer(8, false))));
        body.push_back(std::move(dw));
        auto label = std::make_unique<LabelStmt>();
        label->label = "L7";
        body.push_back(std::move(label));
        auto go = std::make_unique<GotoStmt>();
        go->label = "L7";
        body.push_back(std::move(go));
        auto root = block_from(std::move(body));
        std::string text = print_block(*root);
        check(contains(text, "} else if (x == 2ULL) {"), "printer else-if chain");
        check(contains(text, "switch (x) {") && contains(text, "case 1:") &&
                  contains(text, "default:"),
              "printer switch");
        check(contains(text, "do {") && contains(text, "} while (i < 10ULL);"),
              "printer do-while");
        check(contains(text, "L7:;") && contains(text, "goto L7;"), "printer goto/label");
        check(validate(*root).empty(), "validate switch/do-while/goto tree");
    }

    // ---------------------------------------------------------- validate rejects
    {
        auto root = block_of(std::make_unique<BreakStmt>());
        check(!validate(*root).empty(), "validate break outside loop");
        auto go = std::make_unique<GotoStmt>();
        go->label = "nowhere";
        auto root2 = block_of(std::move(go));
        check(!validate(*root2).empty(), "validate goto undefined label");
    }

    // ---------------------------------------------------------- clone independence
    {
        auto root = block_of(if_stmt(var("c"), vec(assign_stmt("x", lit(1)))));
        auto copy = root->clone_block();
        auto& orig_if = static_cast<IfStmt&>(*root->stmts[0]);
        static_cast<VarExpr&>(*orig_if.cond).name = "changed";
        auto& copy_if = static_cast<IfStmt&>(*copy->stmts[0]);
        check(static_cast<VarExpr&>(*copy_if.cond).name == "c", "clone is deep");
    }

    // ---------------------------------------------------------- constant fold
    {
        auto root = block_of(assign_stmt(
            "x", bin(BinaryOp::Mul, bin(BinaryOp::Add, lit(2), lit(3)), var("y"))));
        ConstantFoldPass pass;
        PassStats st = pass.run(*root);
        std::string text = print_block(*root);
        check(st.rewrites >= 1 && contains(text, "x = 5ULL * y;"), "fold (2+3)*y");
    }
    {
        // Width-aware cast fold and div-by-zero refusal.
        auto root = block_of(assign_stmt(
            "x", CastExpr::make(TypeRef::integer(1, false), lit(0x1ff))));
        ConstantFoldPass pass;
        pass.run(*root);
        check(contains(print_block(*root), "x = 255;"), "fold (uint8_t)0x1ff == 255");
        auto root2 = block_of(assign_stmt("x", bin(BinaryOp::Div, lit(1), lit(0))));
        PassStats st2 = pass.run(*root2);
        check(st2.rewrites == 0, "fold refuses div by zero");
        // Short-circuit: 0 && f() folds, dropping the never-called call.
        auto call = std::make_unique<CallExpr>();
        call->callee = var("f");
        auto root3 = block_of(assign_stmt(
            "x", bin(BinaryOp::LogicalAnd, lit(0), std::move(call))));
        pass.run(*root3);
        check(contains(print_block(*root3), "x = 0ULL;"), "fold 0 && f()");
    }

    // ---------------------------------------------------------- constant condition
    {
        auto root = block_of(if_stmt(lit(1), vec(assign_stmt("x", lit(1))),
                                      vec(assign_stmt("x", lit(2)))));
        ConstantConditionPass pass;
        pass.run(*root);
        EmptyBlockCleanupPass cleanup;
        cleanup.run(*root);
        std::string text = print_block(*root);
        check(contains(text, "x = 1ULL;") && !contains(text, "x = 2"), "if(1) keeps then");
    }
    {
        auto w = std::make_unique<WhileStmt>();
        w->cond = lit(0);
        w->body = block_of(assign_stmt("x", lit(1)));
        auto root = block_of(std::move(w), return_stmt(lit(0)));
        ConstantConditionPass pass;
        PassStats st = pass.run(*root);
        check(st.rewrites == 1 && !contains(print_block(*root), "while"),
              "while(0) removed");
    }
    {
        // do { ...; break; } while (0) must NOT splice (break would orphan).
        auto dw = std::make_unique<DoWhileStmt>();
        dw->cond = lit(0);
        dw->body = block_of(assign_stmt("x", lit(1)), std::make_unique<BreakStmt>());
        auto root = block_of(std::move(dw));
        ConstantConditionPass pass;
        PassStats st = pass.run(*root);
        check(st.skipped == 1 && contains(print_block(*root), "do {"),
              "do-while(0) with break skipped");
        check(validate(*root).empty(), "do-while(0) tree still valid");
    }
    {
        // if (0) with a label in the dropped then-branch: skip.
        auto label = std::make_unique<LabelStmt>();
        label->label = "L1";
        auto root = block_of(if_stmt(lit(0), vec(std::move(label), assign_stmt("x", lit(1))),
                                      vec(assign_stmt("x", lit(2)))));
        ConstantConditionPass pass;
        PassStats st = pass.run(*root);
        check(st.skipped == 1 && contains(print_block(*root), "L1:;"),
              "if(0) with label in dropped branch skipped");
    }
    {
        // switch (2): case 1 falls through into case 2, break stops.
        auto sw = std::make_unique<SwitchStmt>();
        sw->expr = lit(2);
        SwitchStmt::Case c1;
        c1.values = {1};
        c1.body = block_of(assign_stmt("a", lit(1)));
        SwitchStmt::Case c2;
        c2.values = {2};
        c2.body = block_of(assign_stmt("b", lit(2)), std::make_unique<BreakStmt>(),
                            assign_stmt("c", lit(3)));
        SwitchStmt::Case c3;
        c3.values = {3};
        c3.body = block_of(assign_stmt("d", lit(4)));
        sw->cases.push_back(std::move(c1));
        sw->cases.push_back(std::move(c2));
        sw->cases.push_back(std::move(c3));
        auto root = block_of(std::move(sw));
        ConstantConditionPass pass;
        pass.run(*root);
        EmptyBlockCleanupPass cleanup;
        cleanup.run(*root);
        std::string text = print_block(*root);
        check(contains(text, "b = 2ULL;") && !contains(text, "a = 1") &&
                  !contains(text, "c = 3") && !contains(text, "d = 4") &&
                  !contains(text, "break"),
              "switch(2) splices taken case honouring break");
        check(validate(*root).empty(), "switch(2) result valid");
    }
    {
        // switch (1) with fallthrough into case 2.
        auto sw = std::make_unique<SwitchStmt>();
        sw->expr = lit(1);
        SwitchStmt::Case c1;
        c1.values = {1};
        c1.body = block_of(assign_stmt("a", lit(1)));
        SwitchStmt::Case c2;
        c2.values = {2};
        c2.body = block_of(assign_stmt("b", lit(2)), std::make_unique<BreakStmt>());
        sw->cases.push_back(std::move(c1));
        sw->cases.push_back(std::move(c2));
        auto root = block_of(std::move(sw));
        ConstantConditionPass pass;
        pass.run(*root);
        EmptyBlockCleanupPass cleanup;
        cleanup.run(*root);
        std::string text = print_block(*root);
        check(contains(text, "a = 1ULL;") && contains(text, "b = 2ULL;"),
              "switch(1) keeps fallthrough");
    }

    // ---------------------------------------------------------- empty-block cleanup
    {
        auto root = block_of(if_stmt(bin(BinaryOp::Lt, var("a"), var("b")), vec(),
                                      vec(assign_stmt("x", lit(1)))));
        EmptyBlockCleanupPass pass;
        pass.run(*root);
        check(contains(print_block(*root), "if (a >= b) {"),
              "empty then negates comparison and swaps");
    }
    {
        auto call = std::make_unique<CallExpr>();
        call->callee = var("tick");
        auto root = block_of(if_stmt(std::move(call), vec(), vec()));
        // else empty vector => no else_block; then empty.
        EmptyBlockCleanupPass pass;
        pass.run(*root);
        check(contains(print_block(*root), "tick();"),
              "empty if keeps side-effecting condition");
    }
    {
        auto inner = block_of(assign_stmt("x", lit(1)));
        std::vector<StmtPtr> outer;
        outer.push_back(std::move(inner));
        outer.push_back(std::make_unique<Block>());
        auto root = block_from(std::move(outer));
        EmptyBlockCleanupPass pass;
        PassStats st = pass.run(*root);
        std::string text = print_block(*root);
        check(st.rewrites == 2 && contains(text, "x = 1ULL;") && !contains(text, "{"),
              "nested block flattened, empty block dropped");
    }

    // ---------------------------------------------------------- dead after terminator
    {
        auto label = std::make_unique<LabelStmt>();
        label->label = "L9";
        auto root = block_of(return_stmt(lit(1)), assign_stmt("x", lit(1)),
                              std::move(label), assign_stmt("y", lit(2)));
        DeadAfterTerminatorPass pass;
        PassStats st = pass.run(*root);
        std::string text = print_block(*root);
        check(st.rewrites == 1 && !contains(text, "x = 1") && contains(text, "y = 2ULL;"),
              "dead code removed, label stops removal");
    }

    // ---------------------------------------------------------- default pipeline
    {
        auto root = block_of(
            if_stmt(bin(BinaryOp::Eq, bin(BinaryOp::Add, lit(1), lit(1)), lit(2)),
                    vec(assign_stmt("x", lit(7))), vec(assign_stmt("x", lit(8)))),
            return_stmt(var("x")),
            assign_stmt("dead", lit(0))
        );
        auto passes = default_passes();
        std::vector<std::string> log;
        run_passes(*root, passes, &log);
        std::string text = print_block(*root);
        check(contains(text, "x = 7ULL;") && !contains(text, "x = 8") &&
                  !contains(text, "dead"),
              "default pipeline folds + simplifies end to end");
        // 7 passes: TypeInferencePass joined the default pipeline
        // (before ConstantFold) in the 0.8.0 round.
        check(log.size() == 7, "default pipeline logs each pass");
        check(validate(*root).empty(), "default pipeline result valid");
    }


    // ---------------------------------------------------------- for recovery
    {
        // i = 0; while (i < n) { sum += i; i = i + 1; } -> for loop.
        auto root = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(expr_stmt(Assignment::make(var("sum"), var("i"),
                                                      AssignOp::AddAssign)),
                           assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))))),
            return_stmt(var("sum")));
        ForRecoveryPass pass;
        PassStats st = pass.run(*root);
        std::string text = print_block(*root);
        check(st.rewrites == 1 &&
                  contains(text, "for (i = 0ULL; i < n; i = i + 1ULL) {") &&
                  !contains(text, "while") && contains(text, "sum += i;"),
              "for recovery basic init+while+step");
        check(validate(*root).empty(), "for recovery result valid");
        PassStats again = pass.run(*root);
        check(again.rewrites == 0, "for recovery idempotent");
    }
    {
        // VarDecl init, variable unused after the loop: decl moves
        // into the for header. Compound step.
        auto decl = std::make_unique<VarDeclStmt>();
        decl->name = "i";
        decl->type = TypeRef::integer(8, false);
        decl->init = lit(0);
        auto root = block_of(
            std::move(decl),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(expr_stmt(Assignment::make(var("i"), lit(2),
                                                      AssignOp::AddAssign)))),
            return_stmt(lit(0)));
        ForRecoveryPass pass;
        PassStats st = pass.run(*root);
        check(st.rewrites == 1 &&
                  contains(print_block(*root),
                           "for (uint64_t i = 0ULL; i < n; i += 2ULL) {"),
              "for recovery VarDecl init + compound step");
    }
    {
        // VarDecl init but i is used after the loop: moving the decl
        // into the header would change its scope -- skip.
        auto decl = std::make_unique<VarDeclStmt>();
        decl->name = "i";
        decl->type = TypeRef::integer(8, false);
        decl->init = lit(0);
        auto root = block_of(
            std::move(decl),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(expr_stmt(UnaryExpr::make(UnaryOp::PostInc, var("i"),
                                                      TypeRef::integer(8, false))))),
            return_stmt(var("i")));
        ForRecoveryPass pass;
        PassStats st = pass.run(*root);
        check(st.rewrites == 0 && st.skipped == 1 &&
                  contains(print_block(*root), "while (i < n) {"),
              "for recovery VarDecl used after loop skipped");
    }
    {
        // Own continue would skip the step in the while form but run
        // it in the for form: not converted.
        auto root = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(if_stmt(bin(BinaryOp::Eq, var("i"), lit(3)),
                                   vec(std::make_unique<ContinueStmt>())),
                           assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))))));
        ForRecoveryPass pass;
        PassStats st = pass.run(*root);
        check(st.rewrites == 0 && st.skipped == 1 &&
                  contains(print_block(*root), "while (i < n) {") &&
                  contains(print_block(*root), "continue;"),
              "for recovery own continue skipping step rejected");
    }
    {
        // Continue immediately preceded by the identical step: the
        // step dominates that path, the duplicate is removed and the
        // for header runs it exactly once.
        auto root = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(
                bin(BinaryOp::Lt, var("i"), var("n")),
                vec(if_stmt(bin(BinaryOp::Eq, var("i"), lit(3)),
                            vec(assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))),
                                std::make_unique<ContinueStmt>())),
                    expr_stmt(Assignment::make(var("sum"), var("i"),
                                               AssignOp::AddAssign)),
                    assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))))));
        ForRecoveryPass pass;
        PassStats st = pass.run(*root);
        std::string text = print_block(*root);
        check(st.rewrites == 1 && contains(text, "for (i = 0ULL; i < n;") &&
                  contains(text, "continue;") &&
                  count_occurrences(text, "i = i + 1ULL") == 1,
              "for recovery continue dominated by step duplicate");
        check(validate(*root).empty(), "for recovery dominated-continue valid");
    }
    {
        // Continue inside a switch still binds to the loop: rejected.
        auto sw = std::make_unique<SwitchStmt>();
        sw->expr = var("i");
        SwitchStmt::Case c1;
        c1.values = {3};
        c1.body = block_of(std::make_unique<ContinueStmt>());
        sw->cases.push_back(std::move(c1));
        auto root = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(std::move(sw),
                           assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))))));
        ForRecoveryPass pass;
        PassStats st = pass.run(*root);
        check(st.rewrites == 0 && st.skipped == 1,
              "for recovery continue in switch rejected");
    }
    {
        // Nested loops: both convert, inside-out. The inner continue
        // binds to the inner loop only... here the inner loop has no
        // own continue, so both become for loops.
        auto inner = while_stmt(
            bin(BinaryOp::Lt, var("j"), var("m")),
            vec(expr_stmt(Assignment::make(var("sum"), var("j"),
                                           AssignOp::AddAssign)),
                assign_stmt("j", bin(BinaryOp::Add, var("j"), lit(1)))));
        auto root = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(assign_stmt("j", lit(0)), std::move(inner),
                           assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))))));
        ForRecoveryPass pass;
        PassStats st = pass.run(*root);
        std::string text = print_block(*root);
        check(st.rewrites == 2 &&
                  contains(text, "for (i = 0ULL; i < n; i = i + 1ULL) {") &&
                  contains(text, "for (j = 0ULL; j < m; j = j + 1ULL) {") &&
                  !contains(text, "while"),
              "for recovery nested loops both convert");
        check(validate(*root).empty(), "for recovery nested result valid");
    }
    {
        // Continue in a nested loop does not block the outer loop;
        // the inner loop itself is rejected (its continue skips its
        // step) and stays a while.
        auto inner = while_stmt(
            bin(BinaryOp::Lt, var("k"), var("m")),
            vec(if_stmt(bin(BinaryOp::Eq, var("k"), lit(3)),
                        vec(std::make_unique<ContinueStmt>())),
                assign_stmt("k", bin(BinaryOp::Add, var("k"), lit(1)))));
        auto root = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(assign_stmt("k", lit(0)), std::move(inner),
                           assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))))));
        ForRecoveryPass pass;
        PassStats st = pass.run(*root);
        std::string text = print_block(*root);
        check(st.rewrites == 1 && st.skipped == 1 &&
                  contains(text, "for (i = 0ULL; i < n;") &&
                  contains(text, "while (k < m) {"),
              "for recovery nested continue blocks only inner loop");
    }
    {
        // Rejections: step writes a different variable; condition
        // does not read the induction variable; step not last. None
        // convert. A non-adjacent init whose intervening assignments
        // are pure and commute with it does convert (0.8.0): the
        // intervening assignment stays before the loop.
        ForRecoveryPass pass;
        auto wrong_step = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(assign_stmt("j", bin(BinaryOp::Add, var("j"), lit(1))))));
        PassStats st1 = pass.run(*wrong_step);
        check(st1.rewrites == 0 && st1.skipped == 1,
              "for recovery step variable mismatch rejected");
        auto cond_no_i = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(bin(BinaryOp::Eq, var("done"), lit(0)),
                       vec(assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))))));
        PassStats st2 = pass.run(*cond_no_i);
        check(st2.rewrites == 0 && st2.skipped == 1,
              "for recovery condition without induction var rejected");
        auto step_not_last = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))),
                           assign_stmt("sum", var("i")))));
        PassStats st3 = pass.run(*step_not_last);
        check(st3.rewrites == 0 &&
                  contains(print_block(*step_not_last), "while (i < n) {"),
              "for recovery step not at body end rejected");
        auto init_not_adjacent = block_of(
            assign_stmt("i", lit(0)), assign_stmt("x", lit(1)),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))))));
        PassStats st4 = pass.run(*init_not_adjacent);
        check(st4.rewrites == 1 &&
                  contains(print_block(*init_not_adjacent), "x = 1ULL;") &&
                  contains(print_block(*init_not_adjacent), "for (i = 0ULL;"),
              "for recovery non-adjacent pure init converts");
        // Break in the body is fine (same binding in both forms).
        auto with_break = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(if_stmt(bin(BinaryOp::Eq, var("i"), lit(3)),
                                   vec(std::make_unique<BreakStmt>())),
                           assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))))));
        PassStats st5 = pass.run(*with_break);
        check(st5.rewrites == 1 &&
                  contains(print_block(*with_break), "for (i = 0ULL;") &&
                  contains(print_block(*with_break), "break;"),
              "for recovery break in body converts");
    }

    // ---------------------------------------------------------- array/member recovery
    {
        // *(uint32_t *)(base + i * 4) -> base[i]; swapped and
        // scale-first spellings too.
        ArrayMemberRecoveryPass pass;
        auto root = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            bin(BinaryOp::Add, ptr_var("base", TypeRef::integer(4, false)),
                                bin(BinaryOp::Mul, var("i"), lit(4))))));
        PassStats st = pass.run(*root);
        check(st.rewrites == 1 && contains(print_block(*root), "x = base[i];"),
              "array recovery base + i*scale");
        auto swapped = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            bin(BinaryOp::Add,
                                bin(BinaryOp::Mul, lit(4), var("i")),
                                ptr_var("base", TypeRef::integer(4, false))))));
        pass.run(*swapped);
        check(contains(print_block(*swapped), "x = base[i];"),
              "array recovery scale*i + base");
        auto shifted = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(8, false),
                            bin(BinaryOp::Add, ptr_var("base", TypeRef::integer(8, false)),
                                bin(BinaryOp::Shl, var("i"), lit(3))))));
        pass.run(*shifted);
        check(contains(print_block(*shifted), "x = base[i];"),
              "array recovery base + (i << 3)");
        auto byte_indexed = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(1, false),
                            bin(BinaryOp::Add, ptr_var("base", TypeRef::integer(1, false)),
                                var("i")))));
        pass.run(*byte_indexed);
        check(contains(print_block(*byte_indexed), "x = base[i];"),
              "array recovery byte base + i");
        // Store target: *(uint32_t *)(base + i * 4) = v -> base[i] = v.
        auto store = block_of(expr_stmt(Assignment::make(
            deref_cast(TypeRef::integer(4, false),
                       bin(BinaryOp::Add, ptr_var("base", TypeRef::integer(4, false)),
                           bin(BinaryOp::Mul, var("i"), lit(4)))),
            var("v"))));
        pass.run(*store);
        check(contains(print_block(*store), "base[i] = v;"),
              "array recovery store target");
        check(validate(*store).empty(), "array recovery result valid");
        PassStats again = pass.run(*root);
        check(again.rewrites == 0, "array recovery idempotent");
    }
    {
        // Member forms: struct-pointer base, (char *) cast, &obj,
        // and offset zero.
        ArrayMemberRecoveryPass pass;
        auto struct_ptr = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(8, false),
                            bin(BinaryOp::Add,
                                var_t("obj", TypeRef::pointer_to(
                                                 TypeRef::named("struct foo"))),
                                lit(16)))));
        PassStats st = pass.run(*struct_ptr);
        check(st.rewrites == 1 &&
                  contains(print_block(*struct_ptr), "x = obj->field_16;"),
              "member recovery struct ptr + offset");
        auto& assign = static_cast<Assignment&>(
            *static_cast<ExprStmt&>(*struct_ptr->stmts[0]).expr);
        check(assign.value->kind == Expr::Kind::MemberAccess &&
                  static_cast<MemberAccess&>(*assign.value).offset ==
                      std::optional<int64_t>(16),
              "member recovery records byte offset");
        auto char_cast = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            bin(BinaryOp::Add,
                                CastExpr::make(TypeRef::pointer_to(
                                                   TypeRef::integer(1, true)),
                                               var("obj")),
                                lit(8)))));
        pass.run(*char_cast);
        check(contains(print_block(*char_cast), "x = obj->field_8;"),
              "member recovery (char *)obj + offset");
        auto addr_of = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            bin(BinaryOp::Add,
                                CastExpr::make(
                                    TypeRef::pointer_to(TypeRef::integer(1, true)),
                                    UnaryExpr::make(UnaryOp::AddrOf, var("obj"),
                                                    TypeRef::pointer_to(
                                                        TypeRef::integer(1, false)))),
                                lit(8)))));
        pass.run(*addr_of);
        check(contains(print_block(*addr_of), "x = obj.field_8;"),
              "member recovery (char *)&obj + offset");
        auto offset_zero = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(8, false),
                            var_t("obj", TypeRef::pointer_to(
                                             TypeRef::named("struct foo"))))));
        pass.run(*offset_zero);
        check(contains(print_block(*offset_zero), "x = obj->field_0;"),
              "member recovery offset zero");
        // Plain T * base plus constant is an array element, not a member.
        auto const_index = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            bin(BinaryOp::Add, ptr_var("base", TypeRef::integer(4, false)),
                                lit(16)))));
        pass.run(*const_index);
        check(contains(print_block(*const_index), "x = base[4];"),
              "array recovery base + constant");
        // Nested base: obj->next is uint32_t *, indexed access.
        auto next = std::make_unique<MemberAccess>();
        next->type = TypeRef::pointer_to(TypeRef::integer(4, false));
        next->base = var_t("obj", TypeRef::pointer_to(TypeRef::named("struct foo")));
        next->field = "next";
        next->arrow = true;
        auto nested = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            bin(BinaryOp::Add, std::move(next),
                                bin(BinaryOp::Mul, var("i"), lit(4))))));
        pass.run(*nested);
        check(contains(print_block(*nested), "x = obj->next[i];"),
              "array recovery nested member base");
    }
    {
        // Conservative rejections: wrong scale, integer-typed base,
        // unscaled index into wider elements, negative offset,
        // scaled index into a struct pointer. Plain deref untouched.
        ArrayMemberRecoveryPass pass;
        auto wrong_scale = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            bin(BinaryOp::Add, ptr_var("base", TypeRef::integer(4, false)),
                                bin(BinaryOp::Mul, var("i"), lit(8))))));
        PassStats st1 = pass.run(*wrong_scale);
        check(st1.rewrites == 0 && st1.skipped == 1 &&
                  contains(print_block(*wrong_scale), "*(uint32_t *)"),
              "array recovery wrong scale rejected");
        auto int_base = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            bin(BinaryOp::Add, var("base"),
                                bin(BinaryOp::Mul, var("i"), lit(4))))));
        PassStats st2 = pass.run(*int_base);
        check(st2.rewrites == 0 && st2.skipped == 1,
              "array recovery integer-typed base rejected");
        auto unscaled = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            bin(BinaryOp::Add, ptr_var("base", TypeRef::integer(4, false)),
                                var("i")))));
        PassStats st3 = pass.run(*unscaled);
        check(st3.rewrites == 0 && st3.skipped == 1,
              "array recovery unscaled index rejected");
        auto negative = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(8, false),
                            bin(BinaryOp::Sub,
                                var_t("obj", TypeRef::pointer_to(
                                                 TypeRef::named("struct foo"))),
                                lit(8)))));
        PassStats st4 = pass.run(*negative);
        check(st4.rewrites == 0 && st4.skipped == 1,
              "member recovery negative offset rejected");
        auto struct_scaled = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            bin(BinaryOp::Add,
                                var_t("obj", TypeRef::pointer_to(
                                                 TypeRef::named("struct foo"))),
                                bin(BinaryOp::Mul, var("i"), lit(4))))));
        PassStats st5 = pass.run(*struct_scaled);
        check(st5.rewrites == 0 && st5.skipped == 1,
              "array recovery scaled struct ptr rejected");
        auto plain = block_of(assign_stmt(
            "x", deref_cast(TypeRef::integer(4, false),
                            ptr_var("base", TypeRef::integer(4, false)))));
        PassStats st6 = pass.run(*plain);
        check(st6.rewrites == 0 &&
                  contains(print_block(*plain), "x = *(uint32_t *)base;"),
              "array recovery plain deref untouched");
    }
    {
        // Default pipeline end to end: for + array recovery compose
        // with folding/cleanup.
        auto root = block_of(
            assign_stmt("i", lit(0)),
            while_stmt(bin(BinaryOp::Lt, var("i"), var("n")),
                       vec(assign_stmt(
                               "x",
                               deref_cast(TypeRef::integer(4, false),
                                          bin(BinaryOp::Add,
                                              ptr_var("base", TypeRef::integer(4, false)),
                                              bin(BinaryOp::Mul, var("i"), lit(4))))),
                           assign_stmt("i", bin(BinaryOp::Add, var("i"), lit(1))))),
            return_stmt(var("x")));
        auto passes = default_passes();
        std::vector<std::string> log;
        run_passes(*root, passes, &log);
        std::string text = print_block(*root);
        check(contains(text, "for (i = 0ULL; i < n; i = i + 1ULL) {") &&
                  contains(text, "x = base[i];"),
              "default pipeline recovers for + array");
        check(log.size() == 7 && validate(*root).empty(),
              "default pipeline with recovery valid");
    }

    // ---------------------------------------------------------- bridge
    {
        using namespace binoryx;
        SsaFunction fn;
        fn.name = "demo";
        fn.entry = 0x401000;
        fn.ret_width = 8;
        Var pa;
        pa.storage = Var::Storage::Param;
        pa.width = 8;
        pa.is_param = true;
        pa.param_index = 0;
        pa.name = "a";
        pa.ctype = "uint64_t";
        uint32_t a = fn.add_var(pa);
        fn.params = {a};
        Var tmp;
        tmp.storage = Var::Storage::Temp;
        tmp.width = 8;
        tmp.name = "tmp1";
        tmp.ctype = "uint64_t";
        uint32_t tmp_id = fn.add_var(tmp);

        auto mk = [&](Op op, uint8_t w, std::vector<ValueId> args = {}, uint64_t imm = 0,
                      uint64_t extra = 0, const char* name = "") {
            Value v;
            v.op = op;
            v.width = w;
            v.args = std::move(args);
            v.imm = imm;
            v.extra = extra;
            v.name = name;
            return fn.add_value(std::move(v));
        };
        ValueId va = mk(Op::Var, 8, {}, 0, a);
        ValueId one = mk(Op::Const, 8, {}, 1);
        ValueId sum = mk(Op::Add, 8, {va, one});
        ValueId ten = mk(Op::Const, 8, {}, 10);
        ValueId cmp = mk(Op::ULt, 8, {sum, ten});
        ValueId load = mk(Op::Load, 4, {va});
        ValueId call = mk(Op::Call, 8, {sum}, 0, 0x402000, "helper");

        // SSA blocks for origin attribution.
        SsaBlock b0;
        b0.id = 0;
        b0.start = 0x401000;
        SsaStmt def;
        def.kind = SsaStmt::Kind::Def;
        def.var = tmp_id;
        def.value = sum;
        b0.stmts.push_back(def);
        b0.cond = cmp;
        fn.blocks.push_back(b0);
        SsaBlock b1;
        b1.id = 1;
        b1.start = 0x401020;
        SsaStmt ret;
        ret.kind = SsaStmt::Kind::Ret;
        ret.ret = call;
        b1.stmts.push_back(ret);
        fn.blocks.push_back(b1);

        StructuredFunction sf;
        auto def_stmt = Stmt::make(Stmt::Kind::Def);
        def_stmt->var = tmp_id;
        def_stmt->value = sum;
        sf.body.push_back(std::move(def_stmt));
        auto if_stmt_old = Stmt::make(Stmt::Kind::If);
        if_stmt_old->cond = cmp;
        auto store = Stmt::make(Stmt::Kind::Store);
        store->addr = va;
        store->store_value = load;
        store->width = 4;
        if_stmt_old->body.push_back(std::move(store));
        sf.body.push_back(std::move(if_stmt_old));
        auto loop = Stmt::make(Stmt::Kind::Loop);
        loop->infinite = true;
        loop->body.push_back(Stmt::make(Stmt::Kind::Break));
        sf.body.push_back(std::move(loop));
        auto ret_stmt = Stmt::make(Stmt::Kind::Return);
        ret_stmt->has_return = true;
        ret_stmt->ret = call;
        sf.body.push_back(std::move(ret_stmt));

        BridgeStats stats;
        HlFunction hl = lower_function(fn, sf, {}, &stats);
        std::string text = print_function(hl);
        check(contains(text, "uint64_t demo(uint64_t a) {"), "bridge signature from SSA");
        check(contains(text, "tmp1 = a + 1ULL;"), "bridge Def -> assignment with expr tree");
        check(contains(text, "if (a + 1ULL < 10ULL) {"), "bridge If condition lowered");
        check(contains(text, "*(uint32_t *)a = *(uint32_t *)a;"), "bridge Store/Load deref");
        check(contains(text, "while (1) {") && contains(text, "break;"),
              "bridge infinite Loop -> while(1)");
        check(contains(text, "return helper(a + 1ULL);"), "bridge Call + Return");
        check(stats.nodes_with_origin >= 3, "bridge origin attribution found blocks");
        CPrinterOptions annotated;
        annotated.annotate_origin = true;
        check(contains(print_function(hl, annotated), "bb0"),
              "bridge origin prints block id");
        check(validate(*hl.body).empty(), "bridge result validates");

        // Expression ssa_value linkage.
        ExprPtr e = lower_value(fn, sum);
        check(e && e->ssa_value && *e->ssa_value == sum, "bridge expr keeps ssa_value");
        check(e && e->kind == Expr::Kind::Binary, "bridge Add -> BinaryExpr");

        // Truncation bound: deep chain, tiny depth budget.
        ValueId cur = va;
        for (int i = 0; i < 40; ++i) cur = mk(Op::Add, 8, {cur, one});
        BridgeOptions tight;
        tight.max_expr_depth = 4;
        BridgeStats tstats;
        ExprPtr deep = lower_value(fn, cur, tight, &tstats);
        check(deep && tstats.truncated > 0, "bridge expansion bound truncates, counted");
        check(contains(print_expr(*deep), "v"), "bridge truncation placeholder prints");
    }

    std::printf("%d checks, %d failures\n", checks, failures);
    return failures ? 1 : 0;
}
