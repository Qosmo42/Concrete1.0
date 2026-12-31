// BINORYX — codegen regression tests: copy/constant propagation into
// temp uses, canonical global emission, and weak stubs for called but
// unrecovered sub_<addr> callees.
//
// Standalone (not wired into CMake): build against the core library, e.g.
//   c++ -std=c++17 -I include tests/unit/codegen_copyprop_tests.cpp \
//       -L <build> -lbinoryx_core -o /tmp/codegen_copyprop_tests
// SPDX-License-Identifier: MIT

#include <cstdio>
#include <set>
#include <string>
#include <vector>

#include "binoryx/codegen/c_codegen.hpp"

namespace {

int failures = 0;
void check(bool ok, const char* what) {
    std::printf("%s %s\n", ok ? "PASS" : "FAIL", what);
    if (!ok) ++failures;
}
bool contains(const std::string& s, const std::string& needle) {
    return s.find(needle) != std::string::npos;
}
int count_of(const std::string& s, const std::string& needle) {
    int n = 0;
    for (size_t p = 0; (p = s.find(needle, p)) != std::string::npos; p += needle.size())
        ++n;
    return n;
}

binoryx::Value val(binoryx::Op op, uint8_t w,
                   std::vector<binoryx::ValueId> args = {}, uint64_t imm = 0,
                   uint64_t extra = 0) {
    binoryx::Value v;
    v.op = op;
    v.width = w;
    v.args = std::move(args);
    v.imm = imm;
    v.extra = extra;
    return v;
}

struct Fixture {
    binoryx::SsaFunction fn;
    binoryx::StructuredFunction sf;
    binoryx::SsaBlock block;
    uint32_t a = 0;    // param var
    uint32_t tmp = 0;  // temp var

    Fixture(const char* name) {
        fn.name = name;
        fn.arch = binoryx::Arch::X86_64;
        fn.ret_width = 8;
        binoryx::Var pa;
        pa.storage = binoryx::Var::Storage::Param;
        pa.width = 8;
        pa.is_param = true;
        pa.param_index = 0;
        pa.name = "a";
        pa.ctype = "uint64_t";
        a = fn.add_var(pa);
        fn.params = {a};
        binoryx::Var t;
        t.storage = binoryx::Var::Storage::Temp;
        t.width = 8;
        t.name = "tmp1";
        t.ctype = "uint64_t";
        tmp = fn.add_var(t);
    }
    binoryx::ValueId var_ref(uint32_t var) {
        return fn.add_value(val(binoryx::Op::Var, 8, {}, 0, var));
    }
    void def(uint32_t var, binoryx::ValueId value) {
        auto st = binoryx::Stmt::make(binoryx::Stmt::Kind::Def);
        st->var = var;
        st->value = value;
        sf.body.push_back(std::move(st));
        binoryx::SsaStmt ss;
        ss.kind = binoryx::SsaStmt::Kind::Def;
        ss.var = var;
        ss.value = value;
        block.stmts.push_back(ss);
    }
    void ret(binoryx::ValueId value) {
        auto st = binoryx::Stmt::make(binoryx::Stmt::Kind::Return);
        st->has_return = true;
        st->ret = value;
        sf.body.push_back(std::move(st));
        binoryx::SsaStmt ss;
        ss.kind = binoryx::SsaStmt::Kind::Ret;
        ss.ret = value;
        block.stmts.push_back(ss);
    }
    binoryx::FunctionText render() {
        fn.blocks.push_back(block);
        binoryx::CodegenOptions opt;
        return binoryx::generate_c(fn, sf, opt);
    }
    // tmp1 = a + 1
    void def_tmp_add() {
        auto add = fn.add_value(val(binoryx::Op::Add, 8,
                                    {var_ref(a),
                                     fn.add_value(val(binoryx::Op::Const, 8, {}, 1))}));
        def(tmp, add);
    }
};

}  // namespace

int main() {
    using namespace binoryx;

    {
        // Multi-use small pure temp: substituted at both uses, no
        // assignment or declaration for the temp remains.
        Fixture f("multi_use");
        f.def_tmp_add();
        auto sum = f.fn.add_value(
            val(Op::Add, 8, {f.var_ref(f.tmp), f.var_ref(f.tmp)}));
        f.ret(sum);
        const std::string body = f.render().body;
        check(count_of(body, "a + 1") == 2, "multi-use temp inlined at both uses");
        check(!contains(body, "tmp1"), "multi-use temp assignment/declaration gone");
    }
    {
        // Nested use: the only read is inside a following if body.
        Fixture f("nested_use");
        f.def_tmp_add();
        auto cond = f.fn.add_value(
            val(Op::Ne, 8, {f.var_ref(f.a),
                            f.fn.add_value(val(Op::Const, 8, {}, 0))}));
        auto ifs = Stmt::make(Stmt::Kind::If);
        ifs->cond = cond;
        auto r = Stmt::make(Stmt::Kind::Return);
        r->has_return = true;
        r->ret = f.var_ref(f.tmp);
        ifs->body.push_back(std::move(r));
        f.sf.body.push_back(std::move(ifs));
        f.ret(f.fn.add_value(val(Op::Const, 8, {}, 0)));
        const std::string body = f.render().body;
        check(contains(body, "a + 1"), "nested temp use inlined");
        check(!contains(body, "tmp1"), "nested temp assignment/declaration gone");
    }
    {
        // Hazard: the operand is rewritten between definition and use,
        // so substitution would read the new value. The temp must stay.
        Fixture f("hazard");
        f.def_tmp_add();
        auto five = f.fn.add_value(val(Op::Const, 8, {}, 5));
        f.def(f.a, five);
        f.ret(f.var_ref(f.tmp));
        const std::string body = f.render().body;
        check(contains(body, "tmp1"), "operand rewrite keeps the temp");
        check(!contains(body, "return (a + 1)"),
              "operand rewrite blocks substitution");
    }
    {
        // Plain copy propagation: tmp1 = a, read once.
        Fixture f("copy_prop");
        f.def(f.tmp, f.var_ref(f.a));
        f.ret(f.var_ref(f.tmp));
        const std::string body = f.render().body;
        check(contains(body, "return a;"), "copy temp propagated to use");
        check(!contains(body, "tmp1"), "copy temp assignment/declaration gone");
    }
    {
        // Overlapping-width views of one global (bash g_0): two
        // functions, each seeing a different width, must contribute one
        // canonical declaration string between them.
        std::set<std::string> globals;
        for (auto [width, initial] :
             {std::pair<uint8_t, uint64_t>{2, 0x457f},
              std::pair<uint8_t, uint64_t>{8, 0x10102464c457full}}) {
            Fixture f("global_view");
            Var g;
            g.storage = Var::Storage::Global;
            g.width = width;
            g.global_addr = 0;
            g.name = "g_0";
            g.ctype = width == 2 ? "uint16_t" : "uint64_t";
            g.initial = initial;
            g.has_initial = true;
            f.fn.add_var(g);
            f.ret(f.var_ref(f.a));
            for (const auto& s : f.render().globals) globals.insert(s);
        }
        int decls = 0, self_declared_ctors = 0;
        for (const auto& s : globals) {
            if (s == "static uint64_t g_0;") ++decls;
            if (contains(s, "binoryx_ginit_g_0_") &&
                s.rfind("static uint64_t g_0;\n", 0) == 0)
                ++self_declared_ctors;
        }
        check(decls == 1, "one canonical declaration per global name");
        check(self_declared_ctors == 2,
              "each initialiser block declares the global before use");
        check(globals.size() == 3,
              "canonical decl plus one initialiser per width view");
    }
    {
        // Called but not recovered: a weak stub definition is emitted
        // through the globals channel so the output can link.
        Fixture f("missing_callee");
        Value call = val(Op::Call, 8, {f.var_ref(f.a)});
        call.name = "sub_4176";
        auto call_id = f.fn.add_value(call);
        f.ret(call_id);
        const FunctionText ft = f.render();
        bool stub = false;
        for (const auto& s : ft.globals)
            if (contains(s, "weak") && contains(s, "sub_4176(uintptr_t"))
                stub = true;
        check(stub, "weak stub emitted for unrecovered sub_ callee");
        check(ft.externals.count("sub_4176") == 1,
              "unrecovered callee still recorded as external");
    }

    std::printf("%s (%d failures)\n", failures ? "FAILED" : "OK", failures);
    return failures ? 1 : 0;
}
