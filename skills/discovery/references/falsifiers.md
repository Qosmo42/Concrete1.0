# Falsifiers for phase test

For each surviving idea start two or more falsifiers at once, each from its own angle, then a judge that keeps
the strongest evidence. Tell each:

> Your job is to kill idea I<n> with the cheapest test the data at hand allows. Other falsifiers attack it
> from other angles. Yours: ANGLE. Lock the input, metric, threshold and baseline before running. Write
> `board.py write FAIL "idea=I<n> | evidence=<what ran, what it printed>"` if it dies, or `RESULT` with
> `metric=` if it survives your attack.

| Angle | Attack |
|---|---|
| boundary | The smallest input on which the idea and the baseline predict different outcomes. |
| leak | Information the idea uses that would not exist at decision time. |
| cause | Remove the proposed cause; does the gain vanish? |
| cost | The real cost the idea moves elsewhere: latency, state, money, queue position. |
| sample | Out-of-sample days or seeds the idea never saw; the interval, not the point. |

Evidence is what was run and what it printed. The board refuses placeholders such as `tbd`, `should work`,
`unverified`.
