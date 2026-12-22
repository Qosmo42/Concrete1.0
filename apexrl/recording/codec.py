"""Serialisation of :class:`TelemetryFrame` to and from plain JSON types.

A recording is a stream of JSON objects, so a frame has to become nested lists and
scalars on the way out and has to be rebuilt into the right Python types on the way
back in: ``speed_kmh`` must come back as a ``float`` and ``surface_types`` as a
``tuple``, or every consumer downstream has to special-case replayed data.

Two rules make this safe rather than merely convenient:

* The type information comes from the :class:`TelemetryFrame` dataclass itself, not
  from a hand-maintained list that can drift. Both ends import the same class, so a
  field added to the model is handled without touching this module.
* Anything unusable falls back to the field's declared default. A recording is
  long-lived data, and one corrupt line must not be able to poison a whole replay with
  a ``None`` where a float was expected.
"""

from __future__ import annotations

import dataclasses
from typing import Any, get_origin, get_type_hints

from apexrl.telemetry.base import TelemetryFrame

#: Bumped whenever the on-disk frame layout changes in a way a reader must notice.
SCHEMA_VERSION = 1

_FIELDS = {f.name: f for f in dataclasses.fields(TelemetryFrame)}
_FIELD_NAMES = frozenset(_FIELDS)

# ``from __future__ import annotations`` leaves every annotation as a string, so the
# declared types have to be resolved before they can be inspected. This runs once at
# import time, not per frame, because a recording writes thousands of frames.
_HINTS = get_type_hints(TelemetryFrame)

_TUPLE_FIELDS = frozenset(
    name for name, hint in _HINTS.items() if get_origin(hint) is tuple
)
_DICT_FIELDS = frozenset(
    name for name, hint in _HINTS.items() if get_origin(hint) is dict
)
_FLOAT_FIELDS = frozenset(name for name, hint in _HINTS.items() if hint is float)
_INT_FIELDS = frozenset(name for name, hint in _HINTS.items() if hint is int)


def _default_for(name: str) -> Any:
    """The field's declared default, materialising a factory when there is one."""
    spec = _FIELDS[name]
    if spec.default is not dataclasses.MISSING:
        return spec.default
    if spec.default_factory is not dataclasses.MISSING:  # type: ignore[misc]
        return spec.default_factory()  # type: ignore[misc]
    return None


def _coerce(name: str, value: Any) -> Any:
    """Convert one JSON value to the type the frame field declares.

    Returns the field default when the value cannot be converted, so a malformed or
    out-of-date record degrades to a neutral value rather than raising.
    """
    if name in _TUPLE_FIELDS:
        if isinstance(value, (list, tuple)):
            return tuple(value)
        return _default_for(name)
    if name in _DICT_FIELDS:
        return dict(value) if isinstance(value, dict) else _default_for(name)
    if name in _FLOAT_FIELDS:
        if isinstance(value, bool):
            return _default_for(name)
        try:
            return float(value)
        except (TypeError, ValueError):
            return _default_for(name)
    if name in _INT_FIELDS:
        if isinstance(value, bool):
            return _default_for(name)
        try:
            return int(value)
        except (TypeError, ValueError):
            return _default_for(name)
    if name in ("mode", "source"):
        return value if isinstance(value, str) else _default_for(name)
    if name == "valid":
        return bool(value) if isinstance(value, bool) else _default_for(name)
    return value


def _is_default(name: str, value: Any) -> bool:
    """Whether a value equals the field's declared default.

    ``extra`` is never considered default: it is a free-form mapping, and an empty one
    is indistinguishable from a populated one that happens to be falsy, so it is always
    written.
    """
    if name == "extra":
        return False
    default = _default_for(name)
    if isinstance(default, (list, tuple)):
        return len(value) == len(default) and all(a == b for a, b in zip(value, default))
    if isinstance(default, dict):
        return not value
    # bool is a subclass of int, so a True must not match an int default of 1.
    if isinstance(default, bool) != isinstance(value, bool):
        return False
    return value == default


def frame_to_dict(frame: TelemetryFrame, *, sparse: bool = False) -> dict[str, Any]:
    """Flatten a frame into JSON-compatible types.

    Tuples become lists and mappings are shallow-copied, so mutating the result cannot
    reach back into the live frame.

    Args:
        sparse: Omit fields whose value equals the declared default. This is safe to read
            back because :func:`frame_from_dict` already fills a missing field with that
            same default, so the round trip is lossless.

            The saving depends entirely on how much of a frame sits at its default. For a
            freshly constructed or barely-populated frame it is large; for steady-state
            live telemetry, where most fields hold real non-default values, it is
            single-digit percent. It is on by default because it is free, but it is not a
            substitute for a compact binary format if storage becomes a problem. The
            dense form stays available because a hand-inspected or debugged recording is
            much easier to read when every field is present.
    """
    out: dict[str, Any] = {}
    for name in _FIELD_NAMES:
        value = getattr(frame, name, None)
        if isinstance(value, tuple):
            value = list(value)
        elif isinstance(value, dict):
            value = dict(value)
        if sparse and _is_default(name, value):
            continue
        out[name] = value
    return out


def frame_from_dict(data: dict[str, Any]) -> TelemetryFrame:
    """Rebuild a frame from :func:`frame_to_dict` output.

    Missing fields keep their declared defaults and unconvertible values fall back to
    those defaults, so a partial record still produces a usable frame.

    Fields present in ``data`` but unknown to this build of the model are preserved
    under ``extra["_unknown_fields"]``. That is what lets a recording written by a newer
    build replay here without silently losing data, and it makes the loss visible
    instead of invisible.
    """
    if not isinstance(data, dict):
        raise TypeError(f"frame record must be an object, got {type(data).__name__}")

    kwargs = {
        name: _coerce(name, value)
        for name, value in data.items()
        if name in _FIELD_NAMES
    }
    frame = TelemetryFrame(**kwargs)

    unknown = {k: v for k, v in data.items() if k not in _FIELD_NAMES}
    if unknown:
        extra = dict(frame.extra)
        extra["_unknown_fields"] = unknown
        frame.extra = extra
    return frame
