# BINORYX 0.5.4 — large-binary matrix

Date: 2026-12-18. Engine: `binoryx 0.5.4`
(`~/workspace/binoryx-matrix-tests/build/binoryx`, `-j4 --progress`).
No code was changed; this file is the only artefact written in the tree.
Measured, not asserted; no failing cell is reclassified as invalid.

Method: every decompile ran under an explicit bounded timeout
(300 s for `cat`, 600 s for everything else). Syntax check is
`gcc -fsyntax-only -std=c11 -w`; link attempt is
`gcc -w -o rebuilt out.c -lm -ldl -lpthread` (no per-binary libraries).
Function counts are the engine's own discovered count (progress line /
`wrote … (N functions)`), compared with `.eh_frame` FDE counts from
`readelf --debug-dump=frames` and with prior bench ground truth where it
exists. FDE starts are not semantic functions (cold splits count), which
favours tools seeding from FDEs.

Timing caveat: the whole parallel matrix ran on a 1.5-CPU cell (load
average peaked above 11), so wall times are contention-inflated upper
bounds. User CPU time is given alongside and is the more comparable
number. One service restart mid-run wiped `/tmp` scratch and killed the
first `node` attempt (~2.5 min in); `node` and `python3.12` were re-run
after it, the other numbers are from completed runs recorded before it.

Availability: all requested binaries exist on this machine, with two
name caveats — there is no `sqlite` (only `/usr/bin/sqlite3`) and no
`python` (only `/usr/bin/python3.12`); `node`, `rizin` and `kuna` are not
on the default PATH and were taken from `~/workspace/tools/`
(node 126,879,696 B not stripped, rizin 59,344,432 B static not stripped,
kuna 57,241,328 B not stripped). The system binaries
(true/cat/ls/grep/bash/sqlite3/openssl/python3.12) are stripped x86-64.

## Results

| binary | input | timeout | decompile | functions discovered (vs ground truth) | output | gcc syntax | link / run |
|---|---|---|---|---|---|---|---|
| `/bin/true` | 26,936 B | 120 s | ✅ exit 0, 42.3 s wall / 5.4 s user (prior run same build: 4.22 s) | 19 (16 FDE) | 268,827 B / 5,880 lines | ✅ exit 0 | ❌ (prior) no `main`, undef `__gmon_start__`, `sub_4688` |
| `/bin/cat` | 39,384 B | 300 s | ✅ exit 0, 70.0 s wall / 7.3 s user | 26 (23 FDE) | 471,921 B / 8,759 lines | ✅ exit 0 | ❌ no `main`, undef `__gmon_start__`, `sub_9120` |
| `/bin/ls` | 142,312 B | 600 s | ✅ exit 0, 132.9 s wall / 26.9 s user | 191 (188 FDE) | 2,246,884 B / 44,840 lines | ✅ exit 0 | ❌ undef `freecon/getfilecon/lgetfilecon` (libselinux not linked), `sub_18096`, `sub_18112`, `sub_18128` |
| `/bin/grep` | 186,824 B | 600 s | ✅ exit 0, 150.8 s wall / 37.1 s user | 175 (172 FDE) | 4,001,081 B / 73,837 lines | ✅ exit 0 | ❌ no `main`, undef `pcre2_*_8` (libpcre2 not linked), `sub_18464`, `sub_18480` |
| `/usr/bin/sqlite3` | 327,872 B | 600 s | ✅ exit 0, 112.0 s wall / 35.9 s user | 378 (375 FDE; prior GT 372 excl. PLT, prior recall 99.2%) | 4,465,069 B / 81,770 lines | ✅ exit 0 | ❌ undef `sqlite3_*` (libsqlite3 not linked), `sub_36528` |
| `/usr/bin/openssl` | 1,005,368 B | 600 s | ✅ exit 0, 252.6 s wall / 157.7 s user | 540 (537 FDE; prior GT 534 excl. PLT, prior recall 99.4%) | 11,124,432 B / 175,920 lines | ✅ exit 0 | ❌ undef `BN_*`, `SSL_*`, `SRP_*`, `BIO_printf` (libssl/libcrypto not linked) |
| `/bin/bash` | 1,446,024 B | 300 s (prior) | ✅ exit 0, 245.2 s wall / 239.9 s user (prior run, same build) | 2,348 (2,345 FDE) | 26,212,127 B / 469,437 lines | ❌ exit 1, 5 errors (reproduced, below) | not attempted (syntax fails first) |
| `/usr/bin/python3.12` | 8,020,928 B | 600 s | ❌ timeout, 600.2 s wall / 285.4 s user, no output file | 11,687 (11,421 FDE) | — | — | — |
| kuna | 57,241,328 B | 600 s | ❌ timeout, 600.2 s wall / 474.9 s user, no output file | 32,336 (prior GT 32,336 — count equal) | — | — | — |
| rizin | 59,344,432 B | 600 s | ❌ timeout, 600.2 s wall / 143.0 s user, no output file | 24,255 (prior GT 24,255, prior found 24,060 — count equal to GT) | — | — | — |
| node | 126,879,696 B | 600 s | ❌ timeout, 600.2 s wall / 226.2 s user, no output file | 105,294 (prior GT 105,294, prior found 104,149 — count equal to GT) | — | — | — |

Notes on the counts: on every stripped binary up to bash the discovered
count is exactly FDE + 3 (16→19, 23→26, 188→191, 172→175, 375→378,
537→540, 2,345→2,348). For kuna/rizin/node the discovered count equals
the prior ground-truth denominator exactly; that is a count match, not
proof the same set of addresses was found (no address-level scoring was
run in this area). `python3.12` discovered 11,687 against 11,421 FDEs
(+266), so its extra candidates are proportionally far more than the
+3 pattern of the smaller stripped binaries.

## bash syntax failure — reproduced

Re-ran `gcc -fsyntax-only -std=c11 -w` on the existing 0.5.4 output
(`~/workspace/binoryx-matrix-tests/size/bash-stripped.c`, 469,437 lines):
exit 1, exactly 5 errors, all `conflicting types` for duplicate global
definitions at lines 16140–16151:

```
16140 | static uint16_t g_0  = 0x457f;
16141 | static uint32_t g_0  = 0x464c457f;          <- error
16144 | static uint32_t g_28 = 0x160908;
16145 | static uint32_t g_8  = 0x0;
16147 | static uint64_t g_0  = 0x10102464c457f;     <- error
16149 | static uint64_t g_28 = 0x160908;            <- error
16150 | static uint64_t g_8  = 0x0;                 <- error
16151 | static uint8_t  g_0  = 0x7f;                <- error
```

The values are the ELF header at overlapping offsets
(`0x7f 'E' 'L' 'F' …` = `0x464c457f`) emitted as globals `g_0/g_8/g_28`
at several widths (uint8/16/32/64) without deduplication by address, so
the same name is defined up to 4 times with conflicting types. No other
syntax errors exist in the file — these 5 are the whole failure. The
other six completed outputs (true/cat/ls/grep/sqlite3/openssl) are
syntax-clean, so this is not universal; bash is the only completed case
that emits these overlapping header globals.

## Named gaps

1. **No completion above ~1.4 MB within 600 s.** bash (2,348 functions)
   is the largest binary that finished. python3.12 (11,687 functions)
   reached 30% of pass 1 (7,013/23,374 function-passes) in 285 s user
   time — advancing, not hung, but on that rate needs roughly 950 s user
   time. kuna/rizin/node (24k–105k functions) did not finish either.
2. **Progress granularity hides slow-vs-stuck.** Progress updates in
   10% steps; kuna, rizin and node all sat at the printed `0%` line for
   the whole 600 s despite 143–475 s of user CPU, so from the outside
   "slow first decile" and "stuck on one huge function" are
   indistinguishable. No output file is written until the very end, so a
   timeout loses all work.
3. **bash output does not compile** (5 `conflicting types` errors,
   duplicate overlapping-width globals `g_0/g_8/g_28` from the ELF
   header, lines 16140–16151) — reproduced above.
4. **Nothing links into a runnable program.** Every completed output
   fails to link: no `main` is emitted (entry is `binoryx_main`/`_start`),
   external library symbols are unresolved without the original libraries
   on the link line (libselinux, libpcre2, libsqlite3, libssl/libcrypto),
   and several outputs reference internal functions that are never
   defined (`sub_9120` cat, `sub_18096/sub_18112/sub_18128` ls,
   `sub_18464/sub_18480` grep, `sub_36528` sqlite3, `sub_4688` true).
   Syntax-clean is therefore not "runnable" for any case measured.
5. **Discovery counts look complete, address-level recall unmeasured
   here.** Counts match FDE+3 (small) and the prior GT denominators
   exactly (kuna 32,336, rizin 24,255, node 105,294), but this area did
   not score which addresses were found; prior address-level numbers
   (rizin 24,060/24,255, node 104,149/105,294, sqlite/openssl recall
   99.2%/99.4%) remain the reference for that.
6. **python3.12 over-discovery**: 11,687 discovered vs 11,421 FDEs
   (+266), breaking the FDE+3 pattern of the other stripped binaries.
