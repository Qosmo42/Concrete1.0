"""Storage package. `ResultsExporter` (benchmark reports) is loaded on first use, not with `storage.db`."""
from importlib import import_module

from storage.db import BenchmarkDB

__all__ = ["BenchmarkDB", "ResultsExporter"]


def __getattr__(name):
    if name == "ResultsExporter":
        return import_module("storage.exporter").ResultsExporter
    raise AttributeError(f"module 'storage' has no attribute {name!r}")
