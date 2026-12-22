# KramaBench: duplicate answers can receive full list credit

**Independent reproduction, 20 December 2026.** This is a small evaluation finding, not a new agent result or a claim about the paper's reported overall scores.

## Finding

In `benchmark/metrics.py`, `F1.__call__` searches the complete predicted list separately for each target item. It records the matched prediction index, but it does not prevent that same index from satisfying another target item. If a reference list repeats an answer, one prediction can receive full recall for all repetitions.

The actual subtask `environment-easy-5-2` asks for a row count for **each of four regions**. Its reference is `[1, 1, 1, 1]` and its answer type is `list_exact`. The benchmark's F1 scorer gives prediction `[1]` a score of **1.0**. The predicted list supplies only one of the four requested outputs. A one-to-one multiset match would give precision 1, recall 0.25, and F1 **0.4**. The proposed 0.4 is a diagnostic comparison, not a verified replacement score for the project's combined evaluation.

I found **57** `list_exact` subtasks with at least one duplicate reference item across the six workload files: archaeology 20, astronomy 8, biomedical 5, environment 6, legal 13, wildfire 5. This count identifies potential exposure, **not** 57 observed model errors. No top-level `list_exact` tasks in those files had duplicate reference items. The standard CLI defaults to `--run_subtasks=false`, so this finding does **not** establish that the paper's published overall scores are affected.

## Reproduce

Clone the official KramaBench repository alongside this repository and run:

```bash
python reproduce.py ../KramaBench/benchmark/metrics.py
```

The script uses the real `F1` method from the source file and the saved fixture `environment-easy-5-2`, without installing the project's model/API dependencies. It prints `KramaBench F1 score: 1.0` and asserts that value. I ran it successfully against `benchmark/metrics.py` blob `f94a933891bd3276da8b1d621cc89d285f96394d`.

## Useful next research step

Implement a one-to-one matcher for repeated list items, then rescore **saved subtask predictions**, if available, to measure how often the inflated score occurs in practice. Report the number of changed subtasks and the score delta by domain. Review whether list order should matter for each task before interpreting results; row counts by region may require aligned positions rather than unordered matching.

## Primary sources

- [KramaBench repository](https://github.com/mitdbg/KramaBench)
- [F1 implementation](https://github.com/mitdbg/KramaBench/blob/main/benchmark/metrics.py)
- [Environment workload](https://github.com/mitdbg/KramaBench/blob/main/workload/environment.json)
- [Evaluation CLI and aggregation](https://github.com/mitdbg/KramaBench/blob/main/evaluate.py)
- [ICLR 2026 paper](https://proceedings.iclr.cc/paper_files/paper/2026/hash/e7132f7446c0d61726c523a1af7a6a74-Abstract-Conference.html)
