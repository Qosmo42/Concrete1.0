"""Command-line interface for compositional-grid-synth."""

from __future__ import annotations

import argparse
import json
from collections.abc import Sequence
from dataclasses import asdict

from compositional_grid_synth.benchmarks import get_benchmark_suite, run_benchmark
from compositional_grid_synth.search import SearchMode


def build_parser() -> argparse.ArgumentParser:
    """Create CLI argument parser."""
    parser = argparse.ArgumentParser(
        prog="compositional-grid-synth",
        description=(
            "Compositional 2D-grid program synthesis with Lean 4 completeness-proved "
            "algebraic and observational search pruning."
        ),
    )
    parser.add_argument(
        "--benchmark",
        default="all",
        help="Benchmark task name to run, or 'all' for the 16-task suite (default: all).",
    )
    parser.add_argument(
        "--mode",
        choices=("pruned_mdl", "pucb_mcts", "unpruned_bfs"),
        default="pruned_mdl",
        help="Search strategy to evaluate (default: pruned_mdl).",
    )
    parser.add_argument(
        "--no-baseline",
        action="store_true",
        help="Skip unpruned MDL baseline comparison.",
    )
    parser.add_argument(
        "--max-cost",
        type=int,
        default=4,
        help="Maximum MDL step depth budget (default: 4).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit structured JSON report.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """Run CLI benchmark evaluation."""
    parser = build_parser()
    args = parser.parse_args(argv)

    task_names: Sequence[str] | None = None
    if args.benchmark != "all":
        known = {t.name for t in get_benchmark_suite()}
        if args.benchmark not in known:
            parser.error(
                f"Unknown benchmark {args.benchmark!r}. Available: {', '.join(sorted(known))}"
            )
        task_names = [args.benchmark]

    mode: SearchMode = args.mode
    include_baseline = (not args.no_baseline) and (mode != "unpruned_bfs")
    report = run_benchmark(
        mode=mode,
        include_unpruned_baseline=include_baseline,
        task_names=task_names,
        max_cost=args.max_cost,
    )

    if args.json:
        print(json.dumps(asdict(report), indent=2))
        return 0 if report.test_exact_count == report.total_tasks else 1

    print(
        f"Mode: {report.mode} | Held-out exact recovery: "
        f"{report.test_exact_count}/{report.total_tasks}"
    )
    if (
        report.overall_reduction_factor is not None
        and report.total_unpruned_evaluations is not None
    ):
        print(
            f"Candidate evaluations: {report.total_pruned_evaluations} pruned vs "
            f"{report.total_unpruned_evaluations} unpruned "
            f"({report.overall_reduction_factor:.2f}x reduction)"
        )
    else:
        print(f"Candidate evaluations: {report.total_pruned_evaluations}")
    print("-" * 92)
    for item in report.tasks:
        status = "PASS" if item.exact_test_match else "FAIL"
        ratio_str = (
            f"{item.reduction_factor:6.1f}x" if item.reduction_factor is not None else "   n/a "
        )
        print(
            f"[{status}] {item.name:<34} depth={item.target_depth} "
            f"evals={item.pruned_evaluations:<6} speedup={ratio_str} "
            f"prog={item.synthesized_program}"
        )

    return 0 if report.test_exact_count == report.total_tasks else 1


if __name__ == "__main__":
    raise SystemExit(main())
