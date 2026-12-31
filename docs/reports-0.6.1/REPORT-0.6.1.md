# BINORYX 0.6.1 — CFG Structurization + Advanced Type Recovery

## Changes (actual source)
- `src/analyses/ssa.cpp`: GVN-lite hash-consing (pure nodes), phi congruence /
  SCCP-lite (Kosaraju SCC), pure-immutable phi-expression agreement.
  Same-tree ls 47710 -> 41778 lines (-12.4%), cat 9158 -> 8870 (-3.1%).
- `src/control_flow/structurize.cpp`: common-suffix factoring out of if/else
  arms; tail-break `while(1){B; if(c)break;}` -> `do{B}while(!c)`; goto-form
  note when irreducible flow is retained. A phi-copy cycle-ordering fix was
  measured to OOM on /bin/cat and /bin/ls (rc 137, ~5.9 GB) in the merged
  tree and was reverted before release; phi_swap lost-copy remains a named gap.
- `src/codegen/c_codegen.cpp`: struct field recovery
  (`struct binoryx_obj_<hash>` + `->field_<off>`), typed array index,
  `binoryx_fnptr_<argc>` typedefs, vtable slot recognition
  (`binoryx_vtable_s<slot>_a<argc>`, inline `vptr->slot_N(...)` when proven).
  No env kill-switch shipped.
- `src/analyses/naming.cpp`: indirect-call parameter named `callback`.

## Measured before/after (0.6.0 -> 0.6.1)
Control-structure fixtures, 10 structures x O0/O2/O2-stripped, differential
testing original vs recompiled decompiled C (harness in binoryx-061-tests):
- lines 9859 -> 8302; goto 75 -> 8; labels 163 -> 56
- mat/tmp avg 37.9% -> 31.6%; gcc -c 30/30 both
- differential 91/129 -> 98/129
- 07 jump-table switch: 0/5 -> 3/5 at O2/O2s (still 0/5 at O0)
- 09 struct/fptr: O0 0/3 -> 3/3, but O2 regressed 3/3 -> 0/3 (named)
- /bin/ls merged: 46241 lines (0.6.0: 45324), goto 1497 (1476),
  1949 `->field_` accesses, 34 fnptr mentions, gcc -c OK, 15.3 s at -j4.
  Line/goto growth on ls is struct definitions + type rendering; not hidden.
- Native tests: 317 passed, 0 failed, 1 skipped.

## Honest remaining gaps (not claimed)
- No `for` recovery in user code (target for = 0; needs AST kind + codegen).
- 03 collatz O2/O2s still wrong (0/4, 1/4); 10 C++ virtuals 0/3 all opts.
- Switch fallthrough (06) semantics 6/6 but not rendered as switch/case.
- Union, class hierarchy/RTTI, signed/float/pointer/nested field types,
  array-of-struct, DWARF type DIEs: not recovered.
- Standalone link of decompiled C still fails (assisted link used).
