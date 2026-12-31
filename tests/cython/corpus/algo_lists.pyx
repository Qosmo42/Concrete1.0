# cython: language_level=3
# algo_lists.pyx -- list/tuple/dict/set algorithms.
#
# The point of this module is to exercise the Cython code paths that a
# decompiler most often gets wrong: PyList_GET_ITEM fast indexing with a
# bounds assumption, PyObject_RichCompare for equality search, dict
# insertion with PyDict_SetItem, and set membership via PySet_Contains.

from cpython.dict cimport PyDict_GetItem, PyDict_SetItem
from cpython.list cimport PyList_GET_SIZE, PyList_GET_ITEM, PyList_SET_ITEM
from cpython.set cimport PySet_Contains


def list_sum(values):
    """Plain PyObject* accumulation loop over a list or tuple."""
    cdef Py_ssize_t i, n
    cdef object total
    cdef object item
    if not isinstance(values, (list, tuple)):
        raise TypeError("list_sum() expects a list or a tuple")
    n = len(values)
    total = 0
    for i in range(n):
        item = values[i]
        total = total + item
    return total


def min_max(values):
    """Two-variable running scan returning a tuple."""
    cdef Py_ssize_t i, n
    cdef object lo, hi, item
    n = len(values)
    if n == 0:
        raise ValueError("min_max() of empty sequence")
    lo = values[0]
    hi = values[0]
    for i in range(1, n):
        item = values[i]
        if item < lo:
            lo = item
        elif item > hi:
            hi = item
    return (lo, hi)


def find_index(values, target):
    """Linear search; returns -1 when absent. Mirrors list.index() but
    without raising, so the decompiler must keep the sentinel path."""
    cdef Py_ssize_t i, n
    n = len(values)
    for i in range(n):
        if values[i] == target:
            return i
    return -1


def reverse_inplace(values):
    """Swap-in-place reversal using two indices moving toward each other."""
    cdef Py_ssize_t i, j
    cdef object tmp
    if not isinstance(values, list):
        raise TypeError("reverse_inplace() expects a list")
    i = 0
    j = len(values) - 1
    while i < j:
        tmp = values[i]
        values[i] = values[j]
        values[j] = tmp
        i = i + 1
        j = j - 1
    return values


def running_average(values):
    """Float accumulator; result length equals input length."""
    cdef Py_ssize_t i, n
    cdef double acc = 0.0
    cdef object out = []
    n = len(values)
    for i in range(n):
        acc = acc + <double>values[i]
        out.append(acc / <double>(i + 1))
    return out


def freq_count(values):
    """Dictionary frequency table built with plain dict operations."""
    cdef dict counts = {}
    cdef Py_ssize_t i, n
    cdef object key
    cdef object current
    n = len(values)
    for i in range(n):
        key = values[i]
        current = counts.get(key, 0)
        counts[key] = current + 1
    return counts


def all_present(sequence, candidates):
    """Set-like membership test over an arbitrary iterable."""
    cdef object seen = set(sequence)
    cdef object wanted = list(candidates)
    cdef Py_ssize_t i, n = len(wanted)
    cdef list missing = []
    for i in range(n):
        if not PySet_Contains(<object>seen, wanted[i]):
            missing.append(wanted[i])
    return (len(missing) == 0, missing)
