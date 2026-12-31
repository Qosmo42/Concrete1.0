# BINORYX — Cython corpus: build report

Date: 2026-12-16. Host: Debian 12, x86_64, non-root sandbox.

## 0. Status of the two halves of the task

| Part | Status |
|---|---|
| TASK 1 — four `.pyx` modules written | **Complete** |
| TASK 2 — cythonize each module | **Complete** (4/4, no errors) |
| TASK 2 — build x86_64-linux-gnu | **Complete** (4/4, loadable and functionally tested) |
| TASK 2 — build aarch64-linux-android | **Complete** (4/4 objects and shared objects produced) |
| TASK 2 — run BINORYX engine on both targets | **NOT DONE — engine not present in this environment** |
| TASK 2 — reconstruction metrics (total functions, fully reconstructed, instruction coverage %, re-compilability of the recovered C) | **NOT MEASURED — dependent on the engine** |
| TASK 2 — verbatim excerpts of reconstructed C | **NOT AVAILABLE — dependent on the engine** |

The numbers in section 3 are measurements of **my own build artifacts**, not of
any decompiler. No reconstruction-quality figure appears anywhere in this
report, because none was produced. Section 5 records exactly why.

## 1. Environment and toolchain actually used

| Item | Value |
|---|---|
| Python | 3.12.16 |
| Cython | 3.3.2 (pip) |
| C compiler | `zig cc` 0.17.1 (pip `ziglang`); no system `gcc`/`clang` present |
| Python headers | `/usr/local/include/python3.12` |

Two deviations from the brief, forced by the environment:

1. **No system C compiler.** `verify_requirements` reports no `gcc`/`clang`/`cc`
   binary, and `apt` is unsupported in this sandbox. I used the Zig compiler
   shipped as the `ziglang` pip wheel, which provides `zig cc` for both
   `x86_64-linux-gnu` and `aarch64-linux-android`. The compile flags are the
   same shape the brief describes; the driver is different.
2. **The engine and its runner were unavailable**, so I could not copy the
   runner's exact flag set. The build flags below are the closest faithful
   reconstruction of the procedure described in the brief
   (host preprocess → `__float128` rewrite → `-nostdlib -fPIC` aarch64 compile).

## 2. TASK 1 — the four modules

All in `/scratch/output/cython_corpus/`, each starting with
`# cython: language_level=3`.

| File | Contents |
|---|---|
| `algo_lists.pyx` | 7 `def` functions: `list_sum` (PyObject accumulation loop), `min_max` (two-variable scan), `find_index` (linear search with `-1` sentinel), `reverse_inplace` (two-index swap), `running_average` (double accumulator), `freq_count` (dict frequency table), `all_present` (set membership via `PySet_Contains`) |
| `algo_numeric.pyx` | typed `cdef int _gcd_int(...) nogil`; `def gcd`, `mod_pow` (repeated squaring, `long long`), `matmul3x3` (stack `cdef int a[9]`, `b[9]`, `m[9]`, triple nested loop), `bit_count` (Kernighan, `unsigned int`), `isqrt_newton` (`long long`, integer Newton iteration) |
| `algo_classes.pyx` | `cdef class Accumulator` (5 C attributes incl. `cdef public str name`, `__init__`, `__repr__`, `__len__`, mutating `add`/`extend`/`reset`, `cdef double _mean()` and `cdef double _variance()`, properties `mean`/`spread`/`label` with a `@label.setter`); `cdef class RingBuffer` with an instance-layout `cdef int[8] slots` circular buffer |
| `algo_strings.pyx` | `roundtrip` (encode/decode), `char_counts` (per-character loop), `tokenize` (hand-rolled single-char splitter with accumulator), `checksum` (FNV-1a over `PyBytes_AS_STRING`), `parse_positive` (try/except that re-raises `ValueError`), `first_mismatch` (early-exit compare) |

### Functional verification (verbatim output)

The four x86_64 modules were imported and exercised. This is the raw output,
unedited:

```
list_sum 10
min_max (1, 5)
find_index 2 -1
reverse [5, 4, 3, 2, 1]
running_avg [2.0, 3.0, 4.0]
freq {'x': 2, 'y': 1}
all_present (True, []) (False, [9])
gcd 6 4
mod_pow 3
matmul [1, 2, 3, 4, 5, 6, 7, 8, 9]
bit_count 8 1
isqrt 1000000 0
acc Accumulator(name='t', count=3, total=15) {'count': 3, 'mean': 5.0, 'std': 2.943920288775949, 'range': (2.0, 9.0)} 5.0 7.0 t[3]
label set -> z 3
ring RingBuffer([1, 2, 3]) 1 3
roundtrip héllo
char_counts {'a': 2, 'b': 1}
tokenize ['a', 'b', '', 'c']
checksum 1335831723 1335831723
parse_positive 42
parse_positive err: parse_positive() requires a positive value, got 0
parse_positive err2: parse_positive() got a non-numeric value: 'zz'
first_mismatch 2 2
```

`matmul3x3` with the identity matrix returns the left operand unchanged, `gcd(48,18)=6`,
`gcd(-12,8)=4`, `mod_pow(3,13,7)=3`, `isqrt_newton(10**12)=1000000`,
`checksum("hello") == checksum(b"hello") == 1335831723` (FNV-1a 32-bit offset
basis check: the known FNV-1a value for `"hello"` is `0x4F9F2CAB` = 1335831723).

## 3. TASK 2 — build results (measured)

Commands, for module `$m` in `algo_lists algo_numeric algo_classes algo_strings`:

```sh
# cythonize
python3 -m cython -3 $m.pyx -o $m.c

# x86_64-linux-gnu
zig cc -target x86_64-linux-gnu -shared -fPIC -O0 -I/usr/local/include/python3.12 -I. $m.c -o build/x86_64/$m.so

# aarch64-linux-android (the runner's documented trick)
zig cc -target x86_64-linux-gnu -E -I/usr/local/include/python3.12 -I. $m.c -o build/$m.pre.c
sed 's/__float128/long double/g' build/$m.pre.c > build/$m.and.c
zig cc -target aarch64-linux-android -c -nostdlib -fPIC -O0 -I/usr/local/include/python3.12 -I. build/$m.and.c -o build/android_aarch64/$m.o
zig cc -target aarch64-linux-android -shared -nostdlib -fPIC build/android_aarch64/$m.o -o build/android_aarch64/$m.so
```

All four modules cythonized with **no diagnostics on stderr**. All four built
for both targets with **no diagnostics on stderr**. The aarch64 outputs are
confirmed aarch64 by `file`:

```
ELF 64-bit LSB shared object, ARM aarch64, version 1 (SYSV), dynamically linked, ...
```

### Measured artifact facts

`allFUNC` = defined `FUNC` symbols in `.symtab`; `__pyx_FUNC` = those whose name
starts with `__pyx_`; `__pyx_pf_` = the Python-level function bodies.

| Module | Target | generated C (lines) | `allFUNC` | `__pyx_FUNC` | `__pyx_pf_` | .so size |
|---|---|---|---|---|---|---|
| algo_lists | x86_64 | 12,281 | 1,521 | 25 | 7 | 4,628,296 B |
| algo_lists | android aarch64 | — | 223 | 25 | 7 | 668,144 B |
| algo_numeric | x86_64 | 10,796 | 1,488 | 21 | 5 | 4,528,680 B |
| algo_numeric | android aarch64 | — | 190 | 21 | 5 | 521,776 B |
| algo_classes | x86_64 | 16,091 | 1,603 | 83 | 24 | 4,853,536 B |
| algo_classes | android aarch64 | — | 305 | 83 | 24 | 982,880 B |
| algo_strings | x86_64 | 11,209 | 1,510 | 23 | 6 | 4,598,232 B |
| algo_strings | android aarch64 | — | 212 | 23 | 6 | 621,592 B |

Read the `allFUNC` column with care: the x86_64 `.so` is linked without
`-nostdlib`, so Zig pulls its bundled compiler-rt and libc in statically and
that figure is dominated by library functions. The `__pyx_*` counts are the
meaningful, target-comparable ones, and they agree exactly across the two
targets (25/21/83/23) — the two builds carry the same Cython-level function
set, which is what a cross-target corpus needs.

The 24 `__pyx_pf_` symbols in `algo_classes` include the getset and pickling
machinery Cython generates for a `cdef class`, e.g. (verbatim from `nm`):

```
__pyx_pf_12algo_classes_11Accumulator_2__repr__
__pyx_pf_12algo_classes_11Accumulator_4mean___get__
__pyx_pf_12algo_classes_11Accumulator_5label___get__
__pyx_pf_12algo_classes_11Accumulator_5label_2__set__
__pyx_pf_12algo_classes_11Accumulator_6add
__pyx_pf_12algo_classes_10RingBuffer_2push
```

Note that `Accumulator._mean` and `_variance` are `cdef` methods and therefore
correctly have **no** `__pyx_pf_` wrapper — they are inlined into `add` and
`summary`.

### Two build findings worth keeping

**`-O2` destroys the corpus.** The first build used `-O2`. At that level Zig
inlined every `static` `__pyx_pf_*` body into its `__pyx_pw_*` wrapper and the
symbol disappeared from the object:

```
=== algo_lists (built -O2)
  x86_64/algo_lists.so: defined FUNC=67  __pyx_pf_*=0
```

With `-O0` the same source yields `__pyx_pf_*=7`. A corpus that wants to test
per-function reconstruction of Python-level bodies must be built unoptimised,
or the target function no longer exists as a function.

**The `__float128` rewrite is fragile.** My first attempt applied two
substitutions (`__float128` → `long double` and `_Float128` → `long double`).
The second one hit the glibc line `typedef __float128 _Float128;` twice over and
produced a typedef collision. Verbatim compiler output:

```
/scratch/.local/lib/python3.12/site-packages/ziglang/lib/libc/include/generic-glibc/math.h:184:26: error: typedef redefinition with different types ('long long' vs 'double')
  184 | typedef long double long double_t;
      |                          ^
/scratch/.local/lib/python3.12/site-packages/ziglang/lib/libc/include/generic-glibc/math.h:171:16: note: previous definition is here
  171 | typedef double double_t;
```

Applying only `s/__float128/long double/g` fixes it (line 86 becomes
`typedef long double _Float128;`, a harmless typedef). This is a real
reproducibility hazard for the Android path: the rewrite must touch exactly one
spelling.

## 4. TASK 2 — reconstruction metrics

**Not measured.** The required table cannot be filled:

| Module | Target | total functions | fully reconstructed | instruction coverage % | recovered C re-compiles | excerpts |
|---|---|---|---|---|---|---|
| algo_lists | x86_64 | not measured | not measured | not measured | not measured | none |
| algo_lists | aarch64 | not measured | not measured | not measured | not measured | none |
| algo_numeric | x86_64 | not measured | not measured | not measured | not measured | none |
| algo_numeric | aarch64 | not measured | not measured | not measured | not measured | none |
| algo_classes | x86_64 | not measured | not measured | not measured | not measured | none |
| algo_classes | aarch64 | not measured | not measured | not measured | not measured | none |
| algo_strings | x86_64 | not measured | not measured | not measured | not measured | none |
| algo_strings | aarch64 | not measured | not measured | not measured | not measured | none |

No excerpt of reconstructed C is quoted anywhere in this report, because the
decompiler produced no output to quote.

## 5. Why nothing was measured

The repository archive `BINORYX-X.zip` was not present at
`/scratch/input/BINORYX-X.zip`; `/scratch/input` was empty at the start of the
run and remained empty. `/scratch/saved` was also empty, so no earlier copy
existed. A filesystem-wide search for `binoryx` and for any `BINORYX-X`
archive returned nothing.

Consequently the files the brief instructs me to read first —
`BINORYX-X/tests/cython/run_cython_tests.py` and `tests/cython/mod.pyx` — do
not exist here, and the prebuilt engine under `dist/` does not exist. The
documented invocation fails verbatim:

```
$ ls /scratch/work/BINORYX-X
ls: cannot access '/scratch/work/BINORYX-X': No such file or directory

$ /scratch/work/BINORYX-X/dist/binoryx -i algo_lists.so --info
/tmp/cmd-c1359b99d30c4b9b8e5718706e410264.sh: line 1: /scratch/work/BINORYX-X/dist/binoryx: No such file or directory
exit=127
```

I also checked whether the tool could be obtained publicly. No binary-to-C
decompiler named BINORYX with a `binoryx` front end appears to be
published; the search returns an unrelated TypeScript "binoryx" library and
several other decompilers (redec, Reko, Fission, dEXE). So the engine could not
be substituted or rebuilt from source either.

Everything else was done rather than skipped: I did not stop at the missing
input, and I did not substitute a different decompiler, because any metrics
from another tool would not be BINORYX measurements and would misrepresent
the corpus.

## 6. Weaknesses observed in decompiled Cython output

**Cannot be reported.** This section requires reading BINORYX's reconstructed
C for the eight binaries. There is no reconstructed C, so any list of
weaknesses I wrote here would be invented. I am not filling it in.

What I can offer instead, clearly labelled as *predictions about the inputs*
rather than observations of a decompiler, are the properties of these eight
artifacts that a Cython decompiler most plausibly has to survive. These follow
from the generated C and the symbol tables, both of which I did inspect:

1. **Volume of generated helper code.** A 6-function `.pyx` file becomes
   10,796–16,091 lines of C and 20–83 `__pyx_*` functions. The Python-level
   body (`__pyx_pf_*`) is a small fraction of the artifact, so "fraction of
   functions fully reconstructed" will be dominated by `__Pyx_` runtime helpers
   rather than by the algorithm the corpus author wrote. That is a metric
   design issue, not yet a decompiler finding.
2. **A generated-state struct passed by pointer.** Every `__pyx_pf_*` takes
   `__pyx_obj_* *__pyx_self` / `struct __pyx_*_*__pyx_self *` style arguments
   and reaches module-level names through `__pyx_mstate_global`-style
   indirection, which is the pattern most likely to defeat parameter and type
   recovery.
3. **C++-style constructs in a C file** — `cdef class` instances are
   structs with a vtable, and the getset/pickling wrappers
   (`*_mean___get__`, `*_label_2__set__`, `__pyx_unpickle_*`) are separate
   functions with no Python source line behind them, so they must either be
   recognised as boilerplate or they will inflate the unresolved count.

These three are hypotheses the corpus is built to test. They are not results.

## 7. Reproducing the missing half

The build tree is `/scratch/work/cython_corpus/` with `build/x86_64/*.so` and
`build/android_aarch64/{*.o,*.so}` already produced. With the engine available,
the eight binaries are ready for:

```sh
export LD_LIBRARY_PATH=<repo>/dist
<repo>/dist/binoryx -i build/x86_64/algo_lists.so --info
<repo>/dist/binoryx -i build/x86_64/algo_lists.so -o algo_lists.x86_64.c
<repo>/dist/binoryx -i build/android_aarch64/algo_lists.so -o algo_lists.aarch64.c
```

Binaries are not shipped in the deliverable folder (the brief specifies the
`.pyx` files and this report); the commands above regenerate them in about 90
seconds.
