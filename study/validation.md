# v0.3 validation plan

Freeze before running the new comparison. Use the existing synthetic project generator
on seeds 2000 through 2199. Compare the released swap algorithm with an additive
portfolio heuristic. Spend at most 64 distinct mask evaluations per method including
the empty mask. The heuristic receives item data and can sort by value per cost.
Charge each scored portfolio including infeasible ones. Report this information
advantage explicitly. Equal evaluation counts do not imply equal CPU or information.
Facilities have non-additive benefits and are out of scope.

Start with greedy portfolios at several objective weights, then exchange one selected
item for one unselected item around observed nondominated portfolios. Fall back
to unseen uniform draws. Primary outcome is paired change in normalized area
against exhaustive enumeration. Report paired bootstrap interval via experiment.interval,
wins, ties, losses, best sum ratios and raw results. Count as a gain on this distribution
only if the lower endpoint exceeds zero. Expect greedy ordering to fail on expensive
indivisible items. Do not tune against these results. Keep swap available.

Separately test incremental counts against full replay after every delivery including
duplicate, stale and delete-before-create events. Measure event applications only.
No inference about agent behavior from either software test.
