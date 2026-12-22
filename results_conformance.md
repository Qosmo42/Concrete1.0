| hidden machine | strategy | probes to exact (median, fails) | probes to first counterexample (median, never) |
|---|---|---|---|
| file_handle+flip | random | >200 (7/8) | 4.0 (0/8) |
| file_handle+flip | disagree | 61.5 (0/8) | 5.0 (0/8) |
| file_handle+flip | conformance | 66 (3/8) | 5.0 (0/8) |
| file_handle+extra | random | >200 (7/8) | 4.0 (0/8) |
| file_handle+extra | disagree | >200 (5/8) | 5.5 (0/8) |
| file_handle+extra | conformance | >200 (6/8) | 5.5 (0/8) |
| login_lockout+flip | random | >200 (8/8) | 4.5 (0/8) |
| login_lockout+flip | disagree | 75 (1/8) | 4.0 (0/8) |
| login_lockout+flip | conformance | >200 (8/8) | 4.0 (0/8) |
| login_lockout+extra | random | >200 (8/8) | 6.0 (0/8) |
| login_lockout+extra | disagree | 117 (1/8) | 4.5 (0/8) |
| login_lockout+extra | conformance | >200 (5/8) | 4.5 (0/8) |
| bounded_stack6+flip | random | >200 (8/8) | 7.5 (0/8) |
| bounded_stack6+flip | disagree | >200 (8/8) | 7.0 (0/8) |
| bounded_stack6+flip | conformance | >200 (8/8) | 21.0 (0/8) |
| bounded_stack6+extra | random | >200 (8/8) | 6.5 (0/8) |
| bounded_stack6+extra | disagree | >200 (8/8) | 7.0 (0/8) |
| bounded_stack6+extra | conformance | >200 (8/8) | 17.0 (0/8) |

| tool | single-fault mutants | W-suite words | W-suite detects | probes to detect (mean): W suite | random |
|---|---|---|---|---|---|
| file_handle | 168 | 302 | 168/168 | 123.3 | 50.2 (cap 3000, 0 missed) |
| login_lockout | 150 | 367 | 150/150 | 110.5 | 110.1 (cap 3000, 0 missed) |
| bounded_stack6 | 140 | 586 | 140/140 | 204.9 | 763.6 (cap 3000, 24 missed) |
