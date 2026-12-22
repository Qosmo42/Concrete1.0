"""Sortable version identities for the four Exposure ecosystems."""

import re
from functools import lru_cache


ECOSYSTEMS = frozenset({"plain", "wren", "heron", "crane"})
_NUMBER = r"(?:0|[1-9][0-9]{0,8})"
_NUMBER_PATTERN = re.compile(_NUMBER)
_TRIPLET = rf"({_NUMBER})\.({_NUMBER})\.({_NUMBER})"
_IDENTIFIERS = r"[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*"
_PLAIN = re.compile(_TRIPLET)
_WREN = re.compile(rf"{_TRIPLET}(?:-({_IDENTIFIERS}))?(?:\+{_IDENTIFIERS})?")
_HERON = re.compile(
    rf"(?:({_NUMBER})!)?({_NUMBER}(?:\.{_NUMBER}){{0,4}})(?:(a|b|rc|\.post|\.dev)({_NUMBER}))?"
)
_HERON_SUFFIX = {".dev": 0, "a": 1, "b": 2, "rc": 3, None: 4, ".post": 5}
_CRANE = re.compile(rf"(?:({_NUMBER}):)?([0-9][0-9A-Za-z.+~]*)(?:-([0-9A-Za-z.+~]+))?")
_CRANE_RUNS = re.compile(r"([A-Za-z.+~]*)([0-9]*)")
_CRANE_CHAR = {"~": 0, ".": 123, "+": 124}
_CRANE_END = ((1,), 0)


def _match(pattern, text):
    match = pattern.fullmatch(text)
    if match is None:
        raise ValueError("Invalid version")
    return match.groups()


def _plain(text):
    return tuple(map(int, _match(_PLAIN, text)))


def _wren(text):
    major, minor, patch, prerelease = _match(_WREN, text)
    identifiers = []
    if prerelease is not None:
        for part in prerelease.split("."):
            if part.isdigit():
                if _NUMBER_PATTERN.fullmatch(part) is None:
                    raise ValueError("Invalid numeric prerelease identifier")
                identifiers.append((1, int(part)))
            else:
                identifiers.append((0, part))
    return int(major), int(minor), int(patch), prerelease is None, tuple(identifiers)


def _heron(text):
    epoch, release, suffix, serial = _match(_HERON, text)
    numbers = tuple(map(int, release.split(".")))
    padded = numbers + (0,) * (5 - len(numbers))
    return int(epoch or 0), padded, _HERON_SUFFIX[suffix], int(serial or 0)


def _crane_part(text):
    runs = []
    for nondigits, digits in _CRANE_RUNS.findall(text):
        if len(digits) > 9:
            raise ValueError("Crane digit run is too long")
        if nondigits or digits:
            letters = tuple(_CRANE_CHAR.get(char, ord(char)) for char in nondigits)
            runs.append((letters + (1,), int(digits or 0)))
    # A tilde following a zero digit run compares with the terminator after that run.
    runs.append(_CRANE_END)
    return tuple(runs)


def _crane(text):
    epoch, upstream, revision = _match(_CRANE, text)
    return int(epoch or 0), _crane_part(upstream), _crane_part(revision or "0")


_PARSERS = {"plain": _plain, "wren": _wren, "heron": _heron, "crane": _crane}


@lru_cache(maxsize=16384)
def _key(ecosystem, text):
    return _PARSERS[ecosystem](text)


def key(ecosystem, text):
    """Return a hashable key ordered within the ecosystem, or raise ValueError."""
    if not isinstance(ecosystem, str) or ecosystem not in ECOSYSTEMS:
        raise ValueError("Unknown ecosystem")
    if not isinstance(text, str) or len(text) > 64:
        raise ValueError("Invalid version text")
    return _key(ecosystem, text)
