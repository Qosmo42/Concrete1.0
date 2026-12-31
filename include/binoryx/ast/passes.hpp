// BINORYX — independent transformation passes over the HL AST.
// SPDX-License-Identifier: MIT
//
// Each pass is a self-contained, unit-testable rewrite of a Block
// tree: it needs no SSA/CFG state, reports how many rewrites it made
// (and how many candidates it deliberately skipped for safety), and
// must keep the tree `validate()`-clean. Passes compose: run them in
// any order, repeatedly, via run_passes() / default_passes().
//
// Safety rules shared by every pass here:
//   * never drop a LabelStmt that a goto outside the dropped region
//     could target (checked with contains_label);
//   * never drop an expression with side effects (call/assignment);
//   * never turn a break/continue into a context where it no longer
//     binds to the same construct;
//   * preserve Origin: spliced/flattened nodes merge the origin of
//     the construct they came from.

#pragma once

#include <memory>
#include <optional>
#include <string>
#include <vector>

#include "binoryx/ast/ast.hpp"

namespace binoryx::ast {

struct PassStats {
    int rewrites = 0;  // nodes changed/removed/spliced
    int skipped = 0;   // candidates left alone for safety (see header)
    PassStats& operator+=(const PassStats& o) {
        rewrites += o.rewrites;
        skipped += o.skipped;
        return *this;
    }
};

struct StmtPass {
    virtual ~StmtPass() = default;
    virtual const char* name() const = 0;
    virtual PassStats run(Block& root) = 0;
};

// Evaluate an expression made only of integer literals (binary/unary/
// cast/conditional), width-aware. Returns the value modulo the
// expression type's width, or nullopt when not a compile-time
// constant (or when folding would be undefined: div/mod by zero,
// oversized shift). Shared by the passes and usable by callers.
std::optional<uint64_t> const_eval(const Expr& e);

// if (1) A else B  ->  A          if (0) A else B  ->  B
// while (0) A      ->  (removed)  while (nonzero)  ->  while (1)
// do A while (0)   ->  A          (unless A has own break/continue)
// for (i; 0; s) A  ->  i          switch (const)   ->  taken case(s),
//                                  honouring fallthrough and break
struct ConstantConditionPass : StmtPass {
    const char* name() const override { return "constant-condition"; }
    PassStats run(Block& root) override;
};

// Flatten nested blocks, drop empty blocks / empty else arms, turn
// if (c) {} else B into if (!c) B, and drop an if with two empty arms
// (keeping a side-effecting condition as an expression statement).
struct EmptyBlockCleanupPass : StmtPass {
    const char* name() const override { return "empty-block-cleanup"; }
    PassStats run(Block& root) override;
};

// Fold literal arithmetic in every expression position:
// (2 + 3) * x -> 5 * x, (uint8_t)0x1ff -> 255, a ? ... with constant
// condition picks the arm (the other arm must be side-effect free).
struct ConstantFoldPass : StmtPass {
    const char* name() const override { return "constant-fold"; }
    PassStats run(Block& root) override;
};

// Remove statements after return/break/continue/goto in the same
// block, stopping at the first label (reachable via goto) or at a
// statement containing a label.
struct DeadAfterTerminatorPass : StmtPass {
    const char* name() const override { return "dead-after-terminator"; }
    PassStats run(Block& root) override;
};

// Recover a C for loop from the structurizer's real output shapes:
//
//   i = init;  while (cond(i)) { body; i = step(i); }
//     ->  for (i = init; cond(i); i = step(i)) { body; }
//   i = init;  while (1) { pre; if (c) break; body; i = step(i);
//                          continue; }
//     ->  for (i = init; !c; i = step(i)) { pre; body; }
//   i = init;  if (c) { do { body; i = step(i); } while (c); }
//     ->  for (i = init; c; i = step(i)) { body; }   (rotated loop)
//
// The init may be an assignment statement or a VarDeclStmt with an
// initializer (the declaration then moves into the for header, so it
// is only taken when the variable is not referenced after the loop in
// the enclosing block), and pure assignments may sit between the init
// and the loop when they commute with it. The step must write the
// init variable and read it (i = i + 1, i += 2, i++, p = p + 4 for a
// pointer induction variable, or split through a temporary
// tmp = i + 1; i = tmp;), may sit in a trailing nested block or at
// the end of both arms of a trailing if/else, and may be followed by
// a trailing continue and/or pure condition-temporary assignments
// (dropped when dead, kept when they provably commute with the
// step). The condition must read the induction variable, so the loop
// is unambiguously an induction loop. An unguarded do-while is not
// converted: its first iteration is unconditional, and no entry
// proof is available at this layer.
//
// Continue handling is the one semantic difference between the forms:
// in a while, `continue` jumps to the condition and skips the step at
// the body end; in a for, `continue` runs the step first. Conversion
// is therefore only done when the body has no continue binding to
// this loop (a continue inside a nested loop is fine; one inside a
// switch still binds here), or when every such continue is
// immediately preceded in its block by a statement identical to the
// step -- the step then already dominates that continue path, the
// duplicate is removed, and the for header's step runs it exactly
// once, as the original did. A trailing continue at the very end of
// the body is redundant in both forms and is dropped. Any other
// own-continue is a counted skip, never a guess about which block
// the continue targeted.
//
// The recovered condition/step have their ssa_value tags cleared for
// values defined inside the body, so codegen materialisation cannot
// substitute a body-defined temporary into the header, where it
// would be read before its definition on the first iteration.
struct ForRecoveryPass : StmtPass {
    const char* name() const override { return "for-recovery"; }
    PassStats run(Block& root) override;
};

// Evidence-based type refinement. The bridge encodes an operation's
// signedness in its result type (signed division/comparison and
// arithmetic shift are signed; unsigned division/comparison and
// logical shift are unsigned) and FP intrinsics carry Float types.
// This pass collects that evidence per variable -- signed/unsigned
// operations, widening casts, dereference/subscript/member access
// (pointer), FP intrinsic arguments/results (float/double) -- and
// applies the unanimous conclusion to every VarExpr/VarDeclStmt,
// pins operands of signed/unsigned operations with an explicit cast
// when their known type disagrees (literals get the operation's
// signedness instead), and counts conflicting evidence as skipped.
// Float refinement is annotation-only: FP helpers carry bit
// patterns in uint64_t, so no cast or declaration change is made
// that would convert the bits numerically.
struct TypeInferencePass : StmtPass {
    const char* name() const override { return "type-inference"; }
    PassStats run(Block& root) override;
};

// Recover array / member accesses from raw deref-of-address shapes
// (the bridge lowers every Load/Store to *(T *)(addr)):
//
//   *(T *)(base + i * sizeof(T))   ->  base[i]        (also i << k,
//   *(T *)(base + i)  (sizeof(T)==1) ->  base[i]        scale on
//   *(T *)(base + const)           ->  base[const/sizeof(T)]
//   *(T *)((char *)obj + const)    ->  obj->field_const
//   *(T *)(obj + const)  obj: struct S *  ->  obj->field_const
//   *(T *)((char *)&obj + const)   ->  obj.field_const
//
// Address arithmetic in this AST is byte arithmetic (it comes from
// the SSA DAG), so these rewrites also fix the printed C: with base
// declared T *, `*(T *)(base + i * 4)` would scale twice in C, while
// base[i] says exactly what the address computation meant.
//
// Conservative by construction -- a shape is only rewritten when it
// is unambiguous, otherwise it is left alone (counted as skipped
// when an address-arithmetic shape was recognised but rejected):
//   * the scale must equal the element width exactly (a strided
//     *(uint32_t *)(base + i * 8) is not an array access);
//   * for base[i], base must be typed as a pointer/array of a
//     compatible element kind and width, or the address must carry
//     an explicit byte-pointer cast ((char *)base + i * 4); a bare
//     integer-typed base is not subscripted;
//   * for obj->field_N there must be an object signal: a byte-pointer
//     cast around the base, a struct-pointer base type, or &obj.
//     A plain T * base plus a constant is base[k], not a member;
//   * negative offsets, unscaled indices into wider elements, and
//     scaled indices into a struct pointer are left alone.
// Assignment targets are rewritten too: *(T *)(base + i*4) = v
// becomes base[i] = v. Base and index are moved, never duplicated,
// so side effects still evaluate exactly once.
struct ArrayMemberRecoveryPass : StmtPass {
    const char* name() const override { return "array-member-recovery"; }
    PassStats run(Block& root) override;
};

// The default cleanup pipeline, in a sensible order. Callers may run
// it to a fixed point; every pass is idempotent on its own output.
std::vector<std::unique_ptr<StmtPass>> default_passes();

// Run passes in order; returns summed stats. When `log` is given,
// one "name: rewrites=N skipped=M" line per pass is appended.
PassStats run_passes(Block& root, std::vector<std::unique_ptr<StmtPass>>& passes,
                     std::vector<std::string>* log = nullptr);

}  // namespace binoryx::ast
