# cython: language_level=3
# algo_strings.pyx -- bytes/str handling, character loops and exceptions.
#
# Exercises PyUnicode_AsUTF8AndSize / PyBytes_AS_STRING paths, the
# zero-terminated vs counted string distinction, and the generated
# __Pyx_Raise helper for a ValueError raised from inside a loop.

from cpython.bytes cimport PyBytes_AS_STRING, PyBytes_GET_SIZE


def roundtrip(text):
    """Encode to UTF-8 and decode straight back."""
    cdef bytes encoded
    if not isinstance(text, str):
        raise TypeError("roundtrip() expects a str")
    encoded = text.encode("utf-8")
    return encoded.decode("utf-8")


def char_counts(text):
    """Per-character frequency table built one character at a time."""
    cdef dict counts = {}
    cdef Py_ssize_t i, n
    cdef str ch
    n = len(text)
    for i in range(n):
        ch = text[i]
        counts[ch] = counts.get(ch, 0) + 1
    return counts


def tokenize(text, str sep=","):
    """Hand-rolled splitter: a character loop with an accumulator."""
    cdef Py_ssize_t i, n
    cdef list out = []
    cdef list current = []
    cdef str ch
    cdef str s = text
    if len(sep) != 1:
        raise ValueError("tokenize() needs a single-character separator")
    n = len(s)
    for i in range(n):
        ch = s[i]
        if ch == sep:
            out.append("".join(current))
            current = []
        else:
            current.append(ch)
    out.append("".join(current))
    return out


def checksum(data):
    """FNV-1a over the raw bytes, 32-bit unsigned."""
    cdef const unsigned char *buf
    cdef Py_ssize_t i, n
    cdef unsigned int h = 2166136261u
    cdef bytes b
    if isinstance(data, str):
        b = (<str>data).encode("utf-8")
    elif isinstance(data, bytes):
        b = data
    else:
        raise TypeError("checksum() expects str or bytes")
    buf = <const unsigned char *>PyBytes_AS_STRING(b)
    n = PyBytes_GET_SIZE(b)
    for i in range(n):
        h = h ^ <unsigned int>buf[i]
        h = (h * 16777619u) & 0xFFFFFFFFu
    return h


def parse_positive(text):
    """Converts and validates; the raise lives inside a try/except so the
    decompiler has to keep both the cleanup and the error path."""
    cdef long value
    try:
        value = int(text)
    except (TypeError, ValueError):
        raise ValueError("parse_positive() got a non-numeric value: %r" % (text,))
    if value <= 0:
        raise ValueError("parse_positive() requires a positive value, got %d" % value)
    return value


def first_mismatch(a, b):
    """Character-wise comparison with an early exit and an IndexError path."""
    cdef Py_ssize_t i, n, m
    cdef str sa = a
    cdef str sb = b
    n = len(sa)
    m = len(sb)
    for i in range(n if n < m else m):
        if sa[i] != sb[i]:
            return i
    if n != m:
        return n if n < m else m
    return -1
