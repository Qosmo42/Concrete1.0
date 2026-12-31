# BINORYX 0.7.0 — High-Level Decompiler AST

Typed HL AST (`include/binoryx/ast`, `src/ast`): Block/If/Switch/For/While/
DoWhile/Break/Continue/Return/Goto/Label/Assignment/Binary/Unary/Call/Cast/
ArrayAccess/MemberAccess/Conditional, TypeRef + Origin (instruction
addresses + basic-block ids) on every node, Visitor C printer, independent
passes (constant fold, constant condition, empty-block, dead-after-
terminator, For recovery, array/member recovery). Function bodies are now
generated through the AST: structure -> lower_function -> repair ->
default_passes -> materialise/snapshot -> inline/dead temps -> validate ->
print; legacy path supplies signature/globals/recovered data/externals and
is the measured fallback (duplicated side effects). AST coverage:
fixtures 245/245 functions, /bin/ls 140/191, /bin/cat 19/26.
Structurizer stamps StmtOrigin; phi-copy parking is bounded (no OOM) and
edge copies fill missing phi incoming from recovered parameters.
Research: decomp (Unlicense), fcd (UIUC/NCSA), aletheia (no licence —
ideas only); no project copied, no AST dependency added.
Publish fixes: .gitignore no longer drops vendored Capstone; build scripts
renamed to binoryx/BINORYX_ throughout.

## Measured before/after (0.6.1 -> 0.7.0, 8 fixtures x O0/O2/O2-stripped)
- Differential: 72/105 -> 84/105; gcc -c 24/24 both.
- collatz O2 0/4 -> 4/4, O2s 1/4 -> 4/4; dense switch O0 0/5 -> 5/5.
- Remaining: phi_swap 1/5 x3, C++ virtual dispatch 0/3 x3.
- Lines 6698 -> 7399 (+10.5%), goto 23 -> 23. Target `for` still 0/24:
  ForRecoveryPass exists and is unit-tested, but structurizer output shape
  (while(1)/rotated loops) does not yet match its pattern on fixtures.
- Native tests 317 passed / 0 failed / 1 skipped; AST tests 102/102.
