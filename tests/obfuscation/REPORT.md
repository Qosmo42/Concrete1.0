# BINORYX obfuscation corpus — build and measurement report

Date: 2026-12-16
Compiler: Zig 0.17.1 (`python3 -m ziglang cc`), target `x86_64-linux-gnu`
Engine under test: `dist/binoryx` from `BINORYX-X.zip`

---

## 0. Status of the decompiler run — read this first

**The BINORYX engine could not be run, because it was not present.**

The task was given with the engine shipping inside `/scratch/input/BINORYX-X.zip`.
No such file exists in this session: `/scratch/input/` is empty, and a search of
`/scratch`, `/tmp`, `/root` and `/home` found no `BINORYX-X.zip`, no `dist/`
directory and no `binoryx` binary. Nothing was uploaded in this session.

A web search for a public "BINORYX" binary-to-C decompiler with a
`binoryx` interface returned no matching project (the closest hits were
unrelated tools with similar names, and a research paper of the same name whose
artefacts are an LLM pipeline, not a CLI decompiler). The engine is therefore
treated as an unavailable local artefact, not something that can be fetched.

Consequences, stated plainly:

| Required metric | Status |
| --- | --- |
| Functions fully reconstructed / total | **not measured — engine unavailable** |
| Instruction coverage percentage | **not measured — engine unavailable** |
| Verbatim excerpts of reconstructed C | **not available — no engine output exists** |
| Whether the engine folded XOR constants back | **not measured** |
| Whether the engine eliminated opaque predicates | **not measured** |

Everything below is what *could* be measured without the engine: the corpus
itself, its build matrix, an independent correctness check of every build, and
the compiler-side (objdump) view of what a decompiler would actually be handed.
The objdump evidence is labelled as disassembly throughout; **no line of this
report is presented as decompiler output.**

---

## 1. The corpus

Six C files, 14 exported functions, all named `fx_*`, integer in / integer out,
no libc calls, every loop bounded and clamped.

| File | Functions | Technique |
| --- | --- | --- |
| `xor_constants.c` | `fx_const_mix`, `fx_const_cmp`, `fx_const_nested` | every literal as `(K ^ MASK) ^ MASK`; 5 distinct masks (`0xA5A5A5A5`, `0x3C3C3C3C`, `0x0F0F0F0F`, `0x96699669`, `0xFFFFFFE0`), masks that are themselves XOR chains (2- and 3-deep), one literal repeated under three masks, and one block where a single mask is spread over three literals and removed once at the end |
| `xor_strings.c` | `fx_str_checksum`, `fx_str_rolling` | 17-byte payload `BINORYX-fixture` in a stack buffer XOR-encrypted with `0x5A`, decrypted in a loop; 20-byte payload `rolling-key-blob-001` decrypted with a rolling key `k = k*31 + 7`; FNV-1a / rotate-xor checksums |
| `opaque_predicates.c` | `fx_opq_basic`, `fx_opq_loop`, `fx_opq_arith` | branches on `((x^x)|1)==1`, `((x^x)|1)==0`, `(x|1)!=0`, `((x>>5)<<5)>x`, `(x^~0)!=x`, `((x+1)^2 - x^2 - 2x)==1`, `(x&0)^(x|0)==x`, `(x*(x+1))&1==0`; the real logic sits in the arm an analysis would call unreachable |
| `xor_switch.c` | `fx_switch_dispatch`, `fx_switch_table` | state variable kept masked, `switch (st)` against labels written as `(k ^ KEY)`, state re-mixed with the key every iteration; fixed trip counts |
| `vm_dispatch.c` | `fx_vm_run`, `fx_vm_run2` | 16- and 18-byte bytecode in a local buffer, XOR-encrypted (single key `0x6B`; position-dependent key `0x6B+7*i`), decrypted at entry; interpreter with accumulator, 8-slot stack, 9 opcodes, forward-only conditional skip, step budget 256 |
| `flattened_cfg.c` | `fx_flat_dispatch`, `fx_flat_nested` | `while` + `switch` on a masked state variable, each case computing the next state as `(((state ^ K) + n) ^ K)`; second function flattens twice (flattened loop nested inside a flattened loop) |

Two bugs in my own fixtures were found by the check described in §3 and fixed
before the results below were taken: `fx_switch_dispatch`/`fx_switch_table`
originally switched on the *unmasked* state against *masked* labels (no case
ever matched, everything fell to `default`), and `fx_opq_loop` used
`((x*2)>>1)==x` as an "always true" predicate, which is false for any `x` with
the top bit set. Both are fixed in the delivered files.

---

## 2. Build matrix

```
python3 -m ziglang cc -target x86_64-linux-gnu -shared -fPIC -nostdlib \
        -fno-sanitize=all -O{0,1,2} <file>.c -o <file>_O{n}.so
```

18 shared objects built, all 18 link clean:

* undefined symbols: **0** in every object (`nm -u` empty) — no libc calls, as required.
* dynamic exports: exactly the `fx_*` functions of that file, nothing else
  (helpers are `static`; e.g. `xor_constants_O2.so` exports
  `fx_const_cmp fx_const_mix fx_const_nested`).

---

## 3. Correctness and termination check (independent of the engine)

Because the engine could not produce results, the corpus was validated directly:

1. **Independent model.** Each of the 14 functions was re-implemented in Python
   (`models.py`) from its intended plaintext algorithm — not from the compiled
   code — with explicit 32-bit wraparound.
2. **Harness.** `harness.c` calls every function on 16 inputs: `0`, `1`, `-1`,
   `INT_MIN`, `UINT_MAX` (as the bit pattern `0xFFFFFFFF`), `INT_MAX`, `2`, `42`,
   `0xDEADBEEF`, `0x55555555`, and 6 LCG-generated values. 14 x 16 = **224 checks**.
3. **Result.** 224/224 match the model for the source-level build, and 672/672
   for the 18 shipped `.so` files (each object exports only its own file's
   functions, 16 inputs each), loaded with `dlopen` and called through `dlsym` —
   i.e. the actual artefacts a decompiler would be given.
   Every function returned within the harness timeout for every input, so the
   termination requirement holds for at least these inputs; the guarantee for
   *all* inputs comes from construction (all loops are either constant-bounded
   or bounded by an explicit step clamp).

Caveat, stated honestly: this proves the corpus is self-consistent and computes
what I intended. It does not test the engine.

---

## 4. Measured structure per build (objdump, not decompiler output)

Totals over the `fx_*` functions of each object. `xorimm` = `xor` instructions
with an immediate operand; `jcc` = conditional branches; `jt` = indirect jumps
(jump tables).

| File | -O | fx funcs | insns | xor | xorimm | jcc | jt |
| --- | --- | --- | --- | --- | --- | --- | --- |
| xor_constants | 0 | 3 | 94 | 14 | 9 | 2 | 0 |
| xor_constants | 1 | 3 | 40 | 7 | 6 | 0 | 0 |
| xor_constants | 2 | 3 | 40 | 7 | 6 | 0 | 0 |
| xor_strings | 0 | 2 | 95 | 5 | 1 | 4 | 0 |
| xor_strings | 1 | 2 | 13 | 1 | 1 | 0 | 0 |
| xor_strings | 2 | 2 | 13 | 1 | 1 | 0 | 0 |
| opaque_predicates | 0 | 3 | 176 | 18 | 8 | 13 | 0 |
| opaque_predicates | 1 | 3 | 36 | 5 | 4 | 0 | 0 |
| opaque_predicates | 2 | 3 | 36 | 5 | 4 | 0 | 0 |
| xor_switch | 0 | 2 | 128 | 14 | 12 | 4 | 2 |
| xor_switch | 1 | 2 | 145 | 31 | 21 | 2 | 2 |
| xor_switch | 2 | 2 | 145 | 31 | 21 | 2 | 2 |
| vm_dispatch | 0 | 2 | 324 | 10 | 5 | 27 | 2 |
| vm_dispatch | 1 | 2 | 170 | 14 | 4 | 24 | 2 |
| vm_dispatch | 2 | 2 | 170 | 14 | 4 | 24 | 2 |
| flattened_cfg | 0 | 2 | 253 | 44 | 36 | 11 | 2 |
| flattened_cfg | 1 | 2 | 104 | 13 | 4 | 6 | 1 |
| flattened_cfg | 2 | 2 | 104 | 13 | 4 | 6 | 1 |

`-O1` and `-O2` produce byte-identical code here (same instruction counts
throughout); the findings below therefore apply to both.

Payload leak probe (searching the raw `.so` for the plaintext payloads):
`BINORYX-fixture` and `rolling-key-blob-001` appear in **none** of the 18
objects at any level. The string obfuscation itself survives into the binary.

---

## 5. Verbatim excerpts (disassembly — there is no decompiler output)

### 5.1 XOR constants: the mask never reaches the binary at all

`xor_constants_O0.so`, `fx_const_mix` — the source is
`x ^= ((0xDEADBEEF ^ 0xA5A5A5A5) ^ 0xA5A5A5A5)`; the mask is already gone at -O0:

```
0000000000001380 <fx_const_mix>:
    1380:	push   %rbp
    1381:	mov    %rsp,%rbp
    1384:	mov    %edi,-0x4(%rbp)
    1387:	mov    -0x4(%rbp),%eax
    138a:	mov    %eax,-0x8(%rbp)
    138d:	mov    -0x8(%rbp),%eax
    1390:	xor    $0xdeadbeef,%eax
    1395:	mov    %eax,-0x8(%rbp)
    1398:	imul   $0x1000193,-0x8(%rbp),%eax
    139f:	mov    %eax,-0x8(%rbp)
    13a2:	mov    -0x8(%rbp),%eax
    13a5:	add    $0x9e3779b9,%eax
```

Same function at `-O2`:

```
0000000000001380 <fx_const_mix>:
    1380:	push   %rbp
    1381:	mov    %rsp,%rbp
    1384:	xor    $0xdeadbeef,%edi
    138a:	imul   $0x1000193,%edi,%eax
    1390:	add    $0x9e3779b9,%eax
    1395:	xor    $0x85ebca6b,%eax
    139a:	rol    $0x13,%eax
    139d:	imul   $0xc2b2ae35,%eax,%eax
    13a3:	xor    $0x27d4eb2f,%eax
    13a8:	pop    %rbp
    13a9:	ret
```

Every plaintext constant (`0xdeadbeef`, `0x1000193`, `0x9e3779b9`, `0x85ebca6b`,
`0xc2b2ae35`, `0x27d4eb2f`) is a literal immediate in the object, at every
optimisation level. A grep of the immediates in `xor_constants_O0.so` shows the
mask `0xa5a5a5a5` **nowhere** in the file.

The one form that does survive to `-O0` is the mask spread across statements —
`xor_constants_O0.so`, `fx_const_nested` (`0x33CC33CC` is `0xA5A5A5A5 ^ 0x96699669`):

```
    146f:	movl   $0x33cc33cc,-0xc(%rbp)
    1476:	mov    -0xc(%rbp),%eax
    1479:	xor    $0x11111111,%eax
    147e:	mov    -0xc(%rbp),%ecx
    1481:	xor    $0x22222222,%ecx
    1487:	xor    %ecx,%eax
    1489:	mov    -0xc(%rbp),%ecx
    148c:	xor    $0x33333333,%ecx
    1492:	xor    %ecx,%eax
```

…and the same function at `-O1`, where the entire masked block has been folded
away (`lea 0x0(,%rdi,8)` / `sub %edi` is `x*7`, i.e. `x * (7 ^ MASK) ^ MASK`):

```
00000000000013e0 <fx_const_nested>:
    13e0:	push   %rbp
    13e1:	mov    %rsp,%rbp
    13e4:	xor    $0xbadc0de,%edi
    13ea:	lea    0x0(,%rdi,8),%ecx
    13f1:	sub    %edi,%ecx
    13f3:	add    $0xf,%ecx
    13f6:	xor    $0xffff0000,%ecx
    13fc:	mov    %ecx,%eax
    13fe:	shr    $0x5,%eax
    1401:	xor    %ecx,%eax
    1403:	pop    %rbp
    1404:	ret
```

### 5.2 Opaque predicates: present at -O0, gone at -O1

`opaque_predicates_O0.so`, `fx_opq_basic` — all five predicates are live
branches (`jne`, `jne`, `je`, `jbe`, `je`):

```
    138d:	mov    -0x8(%rbp),%eax
    1390:	xor    -0x8(%rbp),%eax
    1393:	or     $0x1,%eax
    1396:	cmp    $0x0,%eax
    1399:	jne    13a4 <fx_opq_basic+0x24>
    139b:	movl   $0xbadbad,-0xc(%rbp)
    13a2:	jmp    13b0 <fx_opq_basic+0x30>
    13a4:	imul   $0x3,-0x8(%rbp),%eax
    13a8:	xor    $0x5a5a5a5a,%eax
    13ad:	mov    %eax,-0xc(%rbp)
```

`opaque_predicates_O2.so`, `fx_opq_basic` — 56 instructions become 11, and the
function contains **no conditional branch at all**; only the always-taken arms
survive (`xor $0x1234` and `add $0x1` are the two opaque-true bodies):

```
0000000000001380 <fx_opq_basic>:
    1380:	push   %rbp
    1381:	mov    %rsp,%rbp
    1384:	lea    (%rdi,%rdi,2),%ecx
    1387:	xor    $0x5a5a5a5a,%ecx
    138d:	shr    $0x2,%edi
    1390:	movzbl %dil,%eax
    1394:	add    %ecx,%eax
    1396:	xor    $0x1234,%eax
    139b:	add    $0x1,%eax
    139e:	pop    %rbp
    139f:	ret
```

### 5.3 XOR strings: the decrypt loop collapses to a single constant

`xor_strings_O0.so`, `fx_str_checksum` — the payload is copied from `.rodata` and
decrypted in a real loop (`xor $0x5a` at `13a7`, loop back-edge `jmp 1398`):

```
    1367:	mov    -0x10be(%rip),%rax        # 2b0 <fx_str_checksum-0x10b0>
    136e:	mov    %rax,-0x20(%rbp)
    1372:	mov    -0x10c1(%rip),%rax        # 2b8 <fx_str_checksum-0x10a8>
    1379:	mov    %rax,-0x18(%rbp)
    137d:	mov    -0x10c3(%rip),%al        # 2c0 <fx_str_checksum-0x10a0>
    1383:	mov    %al,-0x10(%rbp)
    1386:	movb   $0x5a,-0x21(%rbp)
    138a:	movl   $0x811c9dc5,-0x28(%rbp)
...
    1398:	cmpl   $0x11,-0x2c(%rbp)
    139c:	jge    13bf <fx_str_checksum+0x5f>
    139e:	movslq -0x2c(%rbp),%rax
    13a2:	movzbl -0x20(%rbp,%rax,1),%eax
    13a7:	xor    $0x5a,%eax
```

`xor_strings_O2.so`, `fx_str_checksum` — 43 instructions become 7, and the
checksum is a literal: `0x064E1AC3` is exactly the FNV-1a hash of
`BINORYX-fixture`, confirmed against the Python model:

```
0000000000001330 <fx_str_checksum>:
    1330:	push   %rbp
    1331:	mov    %rsp,%rbp
    1334:	movzwl %di,%eax
    1337:	xor    $0x64e1ac3,%eax
    133c:	pop    %rbp
    133d:	ret
```

### 5.4 What does survive: the bytecode interpreter and the flattened CFG

`vm_dispatch` keeps 24–27 conditional branches and both jump tables at every
level (324 → 170 instructions, but the interpreter is intact), and
`xor_switch_table` at `-O2` becomes a plain 4-way jump table indexed by the
recovered state — the masked labels are folded into the table and the
obfuscation disappears structurally:

```
0000000000001410 <fx_switch_table>:
    1410:	push   %rbp
    1411:	mov    %rsp,%rbp
    1414:	mov    %edi,%eax
    1416:	and    $0x3,%eax
    1419:	lea    -0x1154(%rip),%rcx        # 2cc <fx_switch_dispatch-0x10b4>
    1420:	movslq (%rcx,%rax,4),%rax
    1424:	add    %rcx,%rax
    1427:	jmp    *%rax
```

---

## 6. Per-file results

`reconstructed / total` and `coverage %` are engine metrics and are **not
available** (§0). What is measured per file is given instead.

| File | fx functions | Engine: reconstructed/total | Engine: coverage | Measured: plaintext constants in binary | Measured: control flow at -O2 |
| --- | --- | --- | --- | --- | --- |
| xor_constants.c | 3 | not measured | not measured | all 6 present at -O0/-O1/-O2 | straight-line, 0 jcc |
| xor_strings.c | 2 | not measured | not measured | payload absent (encrypted); checksum constant `0x64e1ac3` present at -O1/-O2 | fully folded, 0 jcc |
| opaque_predicates.c | 3 | not measured | not measured | — | all 13 predicates eliminated by -O1, 0 jcc |
| xor_switch.c | 2 | not measured | not measured | — | 2 jump tables, masked labels folded |
| vm_dispatch.c | 2 | not measured | not measured | — | interpreter intact: 24 jcc, 2 jump tables |
| flattened_cfg.c | 2 | not measured | not measured | — | 6 jcc, 1 jump table, state machine intact |

---

## 7. Weaknesses observed in the corpus (measured, not hypothesised)

1. **The compiler front end, not just the optimiser, defeats `(K ^ MASK) ^ MASK`.**
   The mask never appears in the object file even at `-O0`: LLVM folds the
   constant expression before code generation. The plaintext immediates
   (`0xdeadbeef`, `0x9e3779b9`, …) are literal in `xor_constants_O0.so`. The only
   form that survives to `-O0` is a mask spread across separate statements, and
   that is removed by `-O1`. For a corpus that must stress a decompiler's
   constant folding, same-expression masks are worthless — the decompiler never
   sees them.
2. **Opaque predicates built from algebraic identities are removed wholesale by
   `-O1`.** 13 conditional branches in `opaque_predicates.c` at `-O0` become 0 at
   `-O1`, with the dead arms deleted. A decompiler fed an `-O1`/`-O2` build never
   gets an opaque predicate to eliminate; the test only exercises anything at
   `-O0`.
3. **Compile-time-evaluable obfuscation collapses to a constant.** The whole
   string decrypt + FNV hash in `fx_str_checksum` becomes `xor $0x64e1ac3` at
   `-O1` — 43 instructions to 7. Anything the obfuscator computes from
   input-independent data at run time is a candidate for full constant folding,
   which turns a decryption loop into a single immediate and gives the decompiler
   nothing to recover.
4. **The masked switch becomes an ordinary jump table.** In `xor_switch_table`
   at `-O2` the masked state is recovered (`and $0x3`) and the masked labels are
   folded into a table of code addresses, so the switch obfuscation leaves no
   structural trace. `-O1` here produces *more* instructions than `-O0` (145 vs
   128) because the compiler duplicates case bodies around the table — the
   obfuscation does add code size, but not ambiguity.
5. **Corpus caveat that limits any future engine measurement:** these objects are
   unstripped, so `.symtab` still carries `fx_const_mix`, `fx_str_checksum`, etc.
   A decompiler will name every function for free and function identification
   will trivially score 100%. The corpus should be stripped (`strip --strip-all`)
   before it is used to measure "functions fully reconstructed".

---

## 8. Reproducing the build and the checks

```
python3 -m ziglang cc -target x86_64-linux-gnu -shared -fPIC -nostdlib \
        -fno-sanitize=all -O0 xor_constants.c -o xor_constants_O0.so
nm -u  xor_constants_O0.so      # empty: no libc
nm -D --defined-only xor_constants_O0.so   # only fx_*
objdump -d --no-show-raw-insn xor_constants_O0.so
```

To complete the engine part of this task once `BINORYX-X.zip` is available:

```
unzip BINORYX-X.zip -d /scratch/work
export LD_LIBRARY_PATH=/scratch/work/BINORYX-X/dist
for f in *_O0.so *_O1.so *_O2.so; do
  /scratch/work/BINORYX-X/dist/binoryx -i "$f" --info
  /scratch/work/BINORYX-X/dist/binoryx -i "$f" -o "${f%.so}.c"
  /scratch/work/BINORYX-X/dist/binoryx -i "$f" --json > "${f%.so}.json"
done
```

The `--info` output gives functions found/recovered, and the `--json` output
should give per-instruction coverage; those two fields are what §6 is missing.
