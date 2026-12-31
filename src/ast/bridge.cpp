// BINORYX — bridge from SSA + Stmt to the high-level typed AST.
// SPDX-License-Identifier: MIT

#include "binoryx/ast/bridge.hpp"

#include <map>
#include <utility>

namespace binoryx::ast {

TypeRef type_of_value(const Value& value) {
    return TypeRef::integer(value.width ? value.width : 8, value.is_signed);
}

TypeRef type_of_var(const Var& var) {
    if (!var.ctype.empty()) return parse_ctype(var.ctype);
    TypeRef t = TypeRef::integer(var.width ? var.width : 8, var.is_signed);
    if (var.is_address) return TypeRef::pointer_to(t);
    if (var.extent > 0)
        return TypeRef::array_of(TypeRef::integer(1, false), uint64_t(var.extent));
    return t;
}

namespace {

std::string var_name(const SsaFunction& fn, uint32_t var) {
    if (var < fn.vars.size() && !fn.vars[var].name.empty()) return fn.vars[var].name;
    return "v" + std::to_string(var);
}

// Basic-block attribution index over the SSA function (see bridge.hpp).
struct Attribution {
    // (var, value) -> blocks containing that Def/Phi
    std::map<std::pair<uint32_t, ValueId>, Origin> defs;
    // (addr, value) -> blocks containing that Store
    std::map<std::pair<ValueId, ValueId>, Origin> stores;
    // return value -> blocks
    std::map<ValueId, Origin> returns;
    // branch condition value -> blocks
    std::map<ValueId, Origin> conds;
    // switch value -> blocks
    std::map<ValueId, Origin> switches;
    // block id -> origin (for Label statements, whose label is the
    // structurizer's block id)
    std::map<uint32_t, Origin> blocks;

    explicit Attribution(const SsaFunction& fn) {
        for (const SsaBlock& b : fn.blocks) {
            Origin origin = Origin::of_block(b.id, b.start);
            blocks[b.id] = origin;
            for (const SsaStmt& st : b.stmts) {
                switch (st.kind) {
                    case SsaStmt::Kind::Def:
                    case SsaStmt::Kind::Phi:
                        defs[{st.var, st.value}].merge(origin);
                        break;
                    case SsaStmt::Kind::Store:
                        stores[{st.addr, st.value}].merge(origin);
                        break;
                    case SsaStmt::Kind::Ret:
                        if (st.ret) returns[*st.ret].merge(origin);
                        break;
                    case SsaStmt::Kind::Nop:
                        break;
                }
            }
            if (b.cond != kNoValue) conds[b.cond].merge(origin);
            if (b.switch_value != kNoValue) switches[b.switch_value].merge(origin);
        }
    }
};

struct Lowerer {
    const SsaFunction& fn;
    BridgeOptions opt;
    BridgeStats* stats;
    Attribution attribution;
    int node_budget;

    Lowerer(const SsaFunction& f, const BridgeOptions& o, BridgeStats* s)
        : fn(f), opt(o), stats(s), attribution(f), node_budget(o.max_expr_nodes) {}

    ExprPtr placeholder(ValueId id, const Value& v) {
        if (stats) ++stats->truncated;
        auto e = VarExpr::make("v" + std::to_string(id), type_of_value(v));
        e->ssa_value = id;
        return e;
    }

    ExprPtr value(ValueId id, int depth) {
        if (id == kNoValue || id >= fn.values.size())
            return IntLiteral::make(0, TypeRef::integer(8, false));
        const Value& v = fn.values[id];
        if (depth > opt.max_expr_depth || node_budget-- <= 0) return placeholder(id, v);
        if (stats) ++stats->exprs;

        ExprPtr out;
        auto arg = [&](size_t i) -> ExprPtr {
            return i < v.args.size() ? value(v.args[i], depth + 1)
                                     : ExprPtr(IntLiteral::make(0, TypeRef::integer(8, false)));
        };
        auto binary = [&](BinaryOp op) {
            return BinaryExpr::make(op, arg(0), arg(1), type_of_value(v));
        };
        // The AST has one Div/Mod/Lt/... for both signednesses, so
        // the operation's signedness is encoded in the result type:
        // SDiv/SMod/signed compares/Sar produce a signed-typed node,
        // UDiv/UMod/unsigned compares/Shr an unsigned-typed one.
        // TypeInferencePass and const_eval read it from there; the
        // SSA value's own is_signed does not reliably carry it for
        // comparisons (the result is a boolean).
        auto binary_signed = [&](BinaryOp op, bool is_signed) {
            TypeRef t = type_of_value(v);
            t.kind = TypeRef::Kind::Int;
            t.is_signed = is_signed;
            return BinaryExpr::make(op, arg(0), arg(1), t);
        };

        switch (v.op) {
            case Op::Const:
                out = IntLiteral::make(v.imm, type_of_value(v));
                break;
            case Op::Var:
            case Op::Temp:
            case Op::Phi:
            case Op::Reg: {
                uint32_t var = uint32_t(v.extra);
                TypeRef t = var < fn.vars.size() ? type_of_var(fn.vars[var])
                                                 : type_of_value(v);
                out = VarExpr::make(var_name(fn, var), t,
                                    var < fn.vars.size() ? std::optional<uint32_t>(var)
                                                         : std::nullopt);
                break;
            }
            case Op::Copy:
                out = arg(0);
                break;
            case Op::AddrOf: {
                // extra = stack offset; name carries the recovered
                // variable name when type recovery found one.
                std::string name = v.name.empty() ? "local" : v.name;
                auto var = VarExpr::make(name, TypeRef::integer(1, false));
                out = UnaryExpr::make(UnaryOp::AddrOf, std::move(var),
                                      TypeRef::pointer_to(TypeRef::integer(1, false)));
                break;
            }
            case Op::Load: {
                TypeRef elem = type_of_value(v);
                auto cast = CastExpr::make(TypeRef::pointer_to(elem), arg(0));
                out = UnaryExpr::make(UnaryOp::Deref, std::move(cast), elem);
                break;
            }
            case Op::Add: out = binary(BinaryOp::Add); break;
            case Op::Sub: out = binary(BinaryOp::Sub); break;
            case Op::Mul: out = binary(BinaryOp::Mul); break;
            case Op::SDiv: out = binary_signed(BinaryOp::Div, true); break;
            case Op::UDiv: out = binary_signed(BinaryOp::Div, false); break;
            case Op::SMod: out = binary_signed(BinaryOp::Mod, true); break;
            case Op::UMod: out = binary_signed(BinaryOp::Mod, false); break;
            case Op::And: out = binary(BinaryOp::BitAnd); break;
            case Op::Or: out = binary(BinaryOp::BitOr); break;
            case Op::Xor: out = binary(BinaryOp::BitXor); break;
            case Op::Shl: out = binary(BinaryOp::Shl); break;
            case Op::Shr: out = binary_signed(BinaryOp::Shr, false); break;
            case Op::Sar: out = binary_signed(BinaryOp::Sar, true); break;
            case Op::Eq: out = binary(BinaryOp::Eq); break;
            case Op::Ne: out = binary(BinaryOp::Ne); break;
            case Op::Lt: out = binary_signed(BinaryOp::Lt, true); break;
            case Op::ULt: out = binary_signed(BinaryOp::Lt, false); break;
            case Op::Le: out = binary_signed(BinaryOp::Le, true); break;
            case Op::ULe: out = binary_signed(BinaryOp::Le, false); break;
            case Op::Gt: out = binary_signed(BinaryOp::Gt, true); break;
            case Op::UGt: out = binary_signed(BinaryOp::Gt, false); break;
            case Op::Ge: out = binary_signed(BinaryOp::Ge, true); break;
            case Op::UGe: out = binary_signed(BinaryOp::Ge, false); break;
            case Op::Not:
                out = UnaryExpr::make(UnaryOp::BitNot, arg(0), type_of_value(v));
                break;
            case Op::Neg:
                out = UnaryExpr::make(UnaryOp::Neg, arg(0), type_of_value(v));
                break;
            case Op::Cast:
                out = CastExpr::make(type_of_value(v), arg(0));
                break;
            case Op::Select: {
                auto c = std::make_unique<ConditionalExpr>();
                c->type = type_of_value(v);
                c->cond = arg(0);
                c->then_expr = arg(1);
                c->else_expr = arg(2);
                out = std::move(c);
                break;
            }
            case Op::Call:
            case Op::Intrinsic: {
                auto call = std::make_unique<CallExpr>();
                call->type = type_of_value(v);
                if (v.target != kNoValue) {
                    call->callee = value(v.target, depth + 1);
                } else {
                    std::string name = v.name;
                    if (name.empty() && v.extra != 0) {
                        char buf[32];
                        std::snprintf(buf, sizeof(buf), "sub_%llx",
                                      (unsigned long long)v.extra);
                        name = buf;
                    }
                    if (name.empty()) name = "unknown_callee";
                    call->callee = VarExpr::make(
                        name, TypeRef::pointer_to(TypeRef::void_type()));
                }
                for (size_t i = 0; i < v.args.size(); ++i)
                    call->args.push_back(value(v.args[i], depth + 1));
                // FP intrinsics (binoryx_*ss / binoryx_*sd helpers)
                // carry float/double bit patterns; stamp the Float
                // type on the result and arguments so type
                // inference has the evidence. The printed call is
                // unchanged (helpers take uint64_t).
                if (v.op == Op::Intrinsic && !v.name.empty()) {
                    const std::string& nm = v.name;
                    auto ends = [&](const char* suf) {
                        size_t n = std::string(suf).size();
                        return nm.size() >= n &&
                               nm.compare(nm.size() - n, n, suf) == 0;
                    };
                    auto has = [&](const char* sub) {
                        return nm.find(sub) != std::string::npos;
                    };
                    uint8_t arg_w = 0, res_w = 0;
                    if (has("cvtsi2sd") || has("cvtss2sd")) res_w = 8;
                    else if (has("cvtsi2ss") || has("cvtsd2ss")) res_w = 4;
                    else if (has("cvttsd2si") || has("cvtsd2si")) arg_w = 8;
                    else if (has("cvttss2si") || has("cvtss2si")) arg_w = 4;
                    else if (has("fcmp")) arg_w = ends("_ss") ? 4 : ends("_sd") ? 8 : 0;
                    else if (ends("ss")) arg_w = res_w = 4;
                    else if (ends("sd")) arg_w = res_w = 8;
                    auto float_type = [](uint8_t w) {
                        TypeRef t;
                        t.kind = TypeRef::Kind::Float;
                        t.width_bytes = w;
                        return t;
                    };
                    if (res_w) call->type = float_type(res_w);
                    if (arg_w)
                        for (auto& a : call->args)
                            if (a) a->type = float_type(arg_w);
                }
                out = std::move(call);
                break;
            }
        }
        if (!out) out = placeholder(id, v);
        out->ssa_value = id;
        return out;
    }

    // Condition expression for If/Loop, honouring the immediate and
    // negate forms Stmt carries.
    ExprPtr condition(ValueId cond, bool cond_is_imm, uint64_t cond_imm, bool negate) {
        ExprPtr e;
        if (cond_is_imm) {
            e = IntLiteral::make(cond_imm, TypeRef::integer(8, false));
        } else if (cond != kNoValue) {
            e = value(cond, 0);
        } else {
            e = IntLiteral::make(1, TypeRef::integer(4, true));
        }
        if (negate) {
            if (e->kind == Expr::Kind::Binary) {
                auto& b = static_cast<BinaryExpr&>(*e);
                if (auto neg = negate_compare(b.op)) {
                    b.op = *neg;
                    return e;
                }
            }
            Origin origin = e->origin;
            e = UnaryExpr::make(UnaryOp::LogicalNot, std::move(e),
                                TypeRef::integer(4, true), origin);
        }
        return e;
    }

    Origin cond_origin(ValueId cond) const {
        auto it = attribution.conds.find(cond);
        return it == attribution.conds.end() ? Origin{} : it->second;
    }

    std::unique_ptr<Block> block(const std::vector<binoryx::StmtPtr>& body) {
        auto out = std::make_unique<Block>();
        for (const auto& s : body)
            if (s) out->stmts.push_back(stmt(*s));
        return out;
    }

    StmtPtr stmt(const Stmt& s) {
        if (stats) ++stats->stmts;
        StmtPtr out;
        switch (s.kind) {
            case Stmt::Kind::Seq:
                out = block(s.body);
                break;
            case Stmt::Kind::If: {
                auto node = std::make_unique<IfStmt>();
                node->cond = condition(s.cond, s.cond_is_imm, s.cond_imm, s.negate);
                node->then_block = block(s.body);
                if (!s.else_body.empty()) node->else_block = block(s.else_body);
                node->origin = cond_origin(s.cond);
                out = std::move(node);
                break;
            }
            case Stmt::Kind::Loop: {
                Origin origin = cond_origin(s.cond);
                if (s.infinite) {
                    auto node = std::make_unique<WhileStmt>();
                    node->cond = IntLiteral::make(1, TypeRef::integer(4, true));
                    node->body = block(s.body);
                    node->origin = origin;
                    out = std::move(node);
                } else if (s.is_do_while) {
                    auto node = std::make_unique<DoWhileStmt>();
                    node->cond = condition(s.cond, s.cond_is_imm, s.cond_imm, s.negate);
                    node->body = block(s.body);
                    node->origin = origin;
                    out = std::move(node);
                } else {
                    auto node = std::make_unique<WhileStmt>();
                    node->cond = condition(s.cond, s.cond_is_imm, s.cond_imm, s.negate);
                    node->body = block(s.body);
                    node->origin = origin;
                    out = std::move(node);
                }
                break;
            }
            case Stmt::Kind::For: {
                // Recovered counted loop (structurizer does not emit
                // it yet; see structurize.hpp). Init/step statement
                // lists become the header init/step, chained with
                // the comma operator when there are several.
                auto node = std::make_unique<ForStmt>();
                node->cond = condition(s.cond, s.cond_is_imm, s.cond_imm,
                                       s.negate);
                node->body = block(s.body);
                node->origin = cond_origin(s.cond);
                auto chain = [&](const std::vector<binoryx::StmtPtr>& stmts,
                                 bool& ok) -> ExprPtr {
                    ExprPtr acc;
                    ok = true;
                    for (const auto& st : stmts) {
                        if (!st || st->kind == Stmt::Kind::Comment) continue;
                        StmtPtr lowered = stmt(*st);
                        if (!lowered ||
                            lowered->kind != StmtNode::Kind::ExprStmt) {
                            ok = false;
                            return nullptr;
                        }
                        ExprPtr e = std::move(
                            static_cast<ExprStmt&>(*lowered).expr);
                        if (!acc) {
                            acc = std::move(e);
                        } else {
                            auto comma = BinaryExpr::make(
                                BinaryOp::Comma, std::move(acc), std::move(e),
                                TypeRef::integer(8, false));
                            acc = std::move(comma);
                        }
                    }
                    return acc;
                };
                bool init_ok = true, step_ok = true;
                if (s.for_init.size() == 1 && s.for_init[0]) {
                    node->init = stmt(*s.for_init[0]);
                } else if (!s.for_init.empty()) {
                    ExprPtr e = chain(s.for_init, init_ok);
                    if (init_ok && e) node->init = ExprStmt::make(std::move(e));
                }
                if (!s.for_step.empty()) {
                    ExprPtr e = chain(s.for_step, step_ok);
                    if (step_ok) node->step = std::move(e);
                }
                if (!init_ok || !step_ok) {
                    // A non-expression init/step cannot go in the
                    // header; keep the loop as a while with the
                    // step at the body end rather than dropping it.
                    auto wl = std::make_unique<WhileStmt>();
                    wl->cond = condition(s.cond, s.cond_is_imm, s.cond_imm,
                                         s.negate);
                    wl->body = block(s.body);
                    for (const auto& st : s.for_step)
                        if (st) wl->body->stmts.push_back(stmt(*st));
                    auto seq = std::make_unique<Block>();
                    for (const auto& st : s.for_init)
                        if (st) seq->stmts.push_back(stmt(*st));
                    seq->stmts.push_back(std::move(wl));
                    out = std::move(seq);
                } else {
                    out = std::move(node);
                }
                break;
            }
            case Stmt::Kind::Switch: {
                auto node = std::make_unique<SwitchStmt>();
                node->expr = value(s.switch_value, 0);
                auto it = attribution.switches.find(s.switch_value);
                if (it != attribution.switches.end()) node->origin = it->second;
                for (const Stmt::Case& c : s.cases) {
                    SwitchStmt::Case nc;
                    nc.is_default = c.is_default;
                    if (!c.is_default) nc.values.push_back(c.value);
                    nc.body = block(c.body);
                    nc.origin = node->origin;
                    node->cases.push_back(std::move(nc));
                }
                out = std::move(node);
                break;
            }
            case Stmt::Kind::Def: {
                TypeRef t = s.var < fn.vars.size() ? type_of_var(fn.vars[s.var])
                                                   : TypeRef::unknown();
                auto it = attribution.defs.find({s.var, s.value});
                Origin origin = it == attribution.defs.end() ? Origin{} : it->second;
                if (opt.declare_defs) {
                    auto decl = std::make_unique<VarDeclStmt>();
                    decl->name = var_name(fn, s.var);
                    decl->type = t;
                    decl->var_id = s.var;
                    decl->init = value(s.value, 0);
                    decl->origin = origin;
                    out = std::move(decl);
                } else {
                    auto target = VarExpr::make(var_name(fn, s.var), t, s.var, origin);
                    auto assign = Assignment::make(std::move(target), value(s.value, 0),
                                                   AssignOp::Assign, origin);
                    out = ExprStmt::make(std::move(assign), origin);
                }
                break;
            }
            case Stmt::Kind::Store: {
                auto it = attribution.stores.find({s.addr, s.store_value});
                Origin origin = it == attribution.stores.end() ? Origin{} : it->second;
                TypeRef elem = TypeRef::integer(s.width ? s.width : 8, false);
                auto cast = CastExpr::make(TypeRef::pointer_to(elem), value(s.addr, 0));
                auto target = UnaryExpr::make(UnaryOp::Deref, std::move(cast), elem, origin);
                auto assign = Assignment::make(std::move(target), value(s.store_value, 0),
                                               AssignOp::Assign, origin);
                out = ExprStmt::make(std::move(assign), origin);
                break;
            }
            case Stmt::Kind::Return: {
                auto node = std::make_unique<ReturnStmt>();
                if (s.has_return) {
                    node->value = value(s.ret, 0);
                    auto it = attribution.returns.find(s.ret);
                    if (it != attribution.returns.end()) node->origin = it->second;
                }
                out = std::move(node);
                break;
            }
            case Stmt::Kind::Break:
                out = std::make_unique<BreakStmt>();
                break;
            case Stmt::Kind::Continue:
                out = std::make_unique<ContinueStmt>();
                break;
            case Stmt::Kind::Goto: {
                auto node = std::make_unique<GotoStmt>();
                node->label = "L" + std::to_string(s.label);
                auto it = attribution.blocks.find(s.label);
                if (it != attribution.blocks.end()) node->origin = it->second;
                out = std::move(node);
                break;
            }
            case Stmt::Kind::Label: {
                auto node = std::make_unique<LabelStmt>();
                node->label = "L" + std::to_string(s.label);
                auto it = attribution.blocks.find(s.label);
                if (it != attribution.blocks.end()) node->origin = it->second;
                out = std::move(node);
                break;
            }
            case Stmt::Kind::Comment: {
                auto node = std::make_unique<CommentStmt>();
                node->text = s.comment;
                out = std::move(node);
                break;
            }
        }
        if (!out) out = std::make_unique<Block>();
        if (stats && !out->origin.empty()) ++stats->nodes_with_origin;
        return out;
    }
};

}  // namespace

ExprPtr lower_value(const SsaFunction& fn, ValueId id, const BridgeOptions& opt,
                    BridgeStats* stats) {
    Lowerer lowerer(fn, opt, stats);
    return lowerer.value(id, 0);
}

HlFunction lower_function(const SsaFunction& fn, const StructuredFunction& sf,
                          const BridgeOptions& opt, BridgeStats* stats) {
    Lowerer lowerer(fn, opt, stats);
    HlFunction out;
    out.name = fn.name.empty() ? "sub_unknown" : fn.name;
    out.return_type = TypeRef::integer(fn.ret_width ? fn.ret_width : 8, fn.ret_signed);
    out.origin.add_insn(fn.entry);
    if (!fn.blocks.empty()) out.origin.add_block(fn.blocks.front().id);
    for (uint32_t var : fn.params) {
        HlFunction::Param param;
        param.name = var_name(fn, var);
        param.type = var < fn.vars.size() ? type_of_var(fn.vars[var]) : TypeRef::unknown();
        param.var_id = var;
        out.params.push_back(std::move(param));
    }
    out.body = lowerer.block(sf.body);
    out.body->origin.merge(out.origin);
    return out;
}

}  // namespace binoryx::ast
