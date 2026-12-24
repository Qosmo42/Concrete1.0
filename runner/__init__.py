"""Runner package.

The names below are loaded on first use, so that importing a light module of this package (for example
`runner.r3_policy` or `runner.guard`, which Deciplain itself uses) does not load the benchmark campaign tooling.
"""
from importlib import import_module

__all__ = ["RunPlanner", "PlannedRun", "BenchmarkExecutor", "BudgetExceededException", "CacheExperimentRunner"]
_WHERE = {"RunPlanner": "runner.planner", "PlannedRun": "runner.planner", "BenchmarkExecutor": "runner.executor",
          "BudgetExceededException": "runner.executor", "CacheExperimentRunner": "runner.cache_experiment"}


def __getattr__(name):
    if name in _WHERE:
        return getattr(import_module(_WHERE[name]), name)
    raise AttributeError(f"module 'runner' has no attribute {name!r}")
