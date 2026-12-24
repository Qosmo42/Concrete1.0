"""Tiny deterministic test framework for hidden tests (Python + SQL items)."""
import importlib
import json
import math
import sys
import traceback

_CASES = []
_MOD = {}


def case(fn):
    _CASES.append(fn)
    return fn


def sol():
    """Import ./solution.py once; re-raise the import error in every case."""
    if "m" not in _MOD:
        try:
            _MOD["m"] = importlib.import_module("solution")
        except BaseException as e:  # noqa: BLE001 - model code can raise anything
            _MOD["m"] = e
    if isinstance(_MOD["m"], BaseException):
        raise RuntimeError(f"import failed: {type(_MOD['m']).__name__}: {_MOD['m']}")
    return _MOD["m"]


def eq(got, want, msg=""):
    if got != want:
        raise AssertionError(f"{msg} got {got!r} want {want!r}")


def close(got, want, tol=1e-6, msg=""):
    if not isinstance(got, (int, float)) or isinstance(got, bool) or not math.isfinite(got) or abs(got - want) > tol:
        raise AssertionError(f"{msg} got {got!r} want {want!r} ±{tol}")


def raises(exc, fn, *a, **k):
    try:
        fn(*a, **k)
    except exc:
        return
    except BaseException as e:  # noqa: BLE001
        raise AssertionError(f"expected {exc.__name__}, got {type(e).__name__}: {e}")
    raise AssertionError(f"expected {exc.__name__}, nothing raised")


def run():
    passed, fails = 0, []
    for fn in _CASES:
        try:
            fn()
            passed += 1
        except BaseException as e:  # noqa: BLE001
            fails.append(f"{fn.__name__}: {type(e).__name__}: {str(e)[:240]}")
    sys.stdout.write("\nLQG_RESULT " + json.dumps({"passed": passed, "total": len(_CASES), "failures": fails}) + "\n")
