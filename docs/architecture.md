# Architecture

BINORYX is a staged pipeline. Every stage has one job, a narrow interface,
and no knowledge of the stages after it. The engine never pattern-matches on
instruction text: instructions are decoded to structured operands and lifted to
explicit, width-carrying IR before anything is inferred.

```
  binary bytes
      |
      v
 [1] load      src/formats/elf_loader.cpp        sections, symbols, relocations,
               pe_loader.cpp, elf32_arm_loader.cpp  DWARF, .eh_frame
      |
      v
 [2] discover  src/decompiler/decompiler.cpp     function boundaries
      |
      v
 [3] decode    src/decoder/decoder.cpp           Capstone, operand detail on
      |
      v
 [4] lift      src/lifters/lifter_x86_64.cpp     machine code -> raw IR
               src/lifters/lifter_aarch64.cpp
      |
      v
 [5] cfg       src/control_flow/cfg_builder.cpp  successors, dominators,
                                                 post-dominators, natural loops
      |
      v
 [6] ssa       src/analyses/ssa.cpp              phi placement, renaming,
                                                 constant/copy folding
      |
      v
 [7] types     src/type_recovery/type_recovery.cpp  signedness, names, globals
      |
      v
 [8] structure src/control_flow/structurize.cpp  if/else, loops, switch,
      |                                            break/continue
      v
 [9] ast       src/ast/                          typed high-level AST,
      |                                            cleanup passes, C printer
      v
[10] codegen   src/codegen/c_codegen.cpp         C11, expression inlining
      |
      v
   C source
```

## Raw IR

The lifters emit a machine-shaped IR: an ordered list of statements over storage
`Location`s (register cell, stack slot, global, temporary) with explicit byte
widths. Two properties matter:

- **Widths are explicit.** A 32-bit write zero-extends into the 64-bit cell; an
  8-bit write is a read-modify-write. This is modelled, not assumed.
- **Nothing is named yet.** A stack slot is an offset from the function's entry
  stack pointer, not a variable. Naming is a later, evidence-based step.

Stack offsets are computed by a fixpoint over the CFG that tracks the stack
pointer through `push`/`pop`/`sub rsp`/`stp`/`ldp`, so both frame-pointer and
frame-pointer-less code produce identical slot identities.

## SSA

`build_ssa` converts every storage location into a variable and places phi nodes
at dominance frontiers (Cytron-style). Values are immutable nodes in a def-use
DAG; operands are resolved through a dominator-tree walk with per-variable
version stacks.

Folding happens while values are built: constant folding for every arithmetic
and comparison operator, plus the algebraic identities that matter for
readability (`x + 0`, `x * 1`, `x ^ x`, redundant casts, `x - x`).

Registers that are read before being written become parameters. This is decided
per read, not per variable, which is why `add w0, w1, w0` recovers two
parameters rather than one.

## Structuring

`structure()` walks regions recursively:

- two-way branch with a reconvergence point → `if`/`else`, using the immediate
  post-dominator as the join;
- natural loops → `while`, `do`/`while`, or `while (1)` with an early test;
- jumps to an enclosing loop header → `continue`, to a loop exit → `break`;
- anything irreducible → a faithful `goto` form, flagged in the report.

Loops whose header carries real work are emitted as `while (1) { work; if (!c)
break; ... }` and collapsed back to `while (c)` by the code generator when the
header turns out to contribute no statements.

## Code generation

The generator decides, per value, whether to inline it at its use or materialise
it into a variable:

- inline by default (this is what removes the artificial temporaries);
- materialise calls, loads and phis that are used more than once;
- materialise a variable's phi only when the merged value is actually read.

Expressions are parenthesised by precedence, and operands are cast so that the
operation has the intended signedness: shifts, unsigned division and unsigned
comparisons are computed on unsigned types, so the C semantics match the machine
semantics regardless of how the variable was declared.

## Why no LLVM / Remill

Remill was evaluated as a lifting backend and rejected for this build: Remill's architecture coverage is uneven, its output is LLVM IR that
would then need a second, lossy translation into a decompiler IR, and it would
add a very large dependency to a pipeline whose supported instruction subset is
already explicitly enumerated. The lifter interface
(`lift_x86_64` / `lift_aarch64`) is deliberately narrow so a different backend can
replace either implementation without touching the rest of the pipeline.
