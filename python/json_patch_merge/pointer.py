from __future__ import annotations

import copy as _copy
from typing import Any, Dict, List, Optional, Union

JsonValue = Union[str, int, float, bool, None, Dict[str, Any], List[Any]]
JsonObject = Dict[str, Any]
JsonArray = List[Any]

class _MissingType:
    """Sentinel for 'path not found' — never a valid JSON value. Mirrors TS undefined."""
    __slots__ = ()
    def __repr__(self) -> str:
        return '<MISSING>'

_MISSING = _MissingType()

# Public alias — `get()` returns this to distinguish "path not found" from JSON null.
MISSING = _MISSING


def encode_path_segment(key: str) -> str:
    return key.replace('~', '~0').replace('/', '~1')


def decode_path_segment(segment: str) -> str:
    return segment.replace('~1', '/').replace('~0', '~')


def parse(path: str) -> List[str]:
    if path == '':
        return []
    if path[0] != '/':
        raise ValueError(f'Invalid JSON Pointer: {path}')
    return [decode_path_segment(s) for s in path[1:].split('/')]


def compile(keys: List[Union[str, int]]) -> str:
    """Inverse of parse: build a JSON Pointer string from its segments, encoding each along the way."""
    if not keys:
        return ''
    return '/' + '/'.join(encode_path_segment(str(k)) for k in keys)


def get(obj: JsonValue, path: str) -> Union[JsonValue, _MissingType]:
    cur: Union[JsonValue, _MissingType] = obj
    for key in parse(path):
        if cur is None or cur is _MISSING:
            return _MISSING
        if isinstance(cur, list):
            try:
                idx = int(key)
            except ValueError:
                raise ValueError(f'Invalid array index in JSON Pointer: "{key}"')
            if idx < 0:
                raise ValueError(f'Negative array index not allowed in JSON Pointer: {idx}')
            cur = cur[idx] if idx < len(cur) else _MISSING
        elif isinstance(cur, dict):
            cur = cur.get(key, _MISSING)
        else:
            return _MISSING
    return cur


def _navigate_to_parent(obj: JsonValue, keys: List[str]) -> JsonValue:
    cur: JsonValue = obj
    for key in keys[:-1]:
        cur = cur[int(key)] if isinstance(cur, list) else cur[key]  # type: ignore[index]
    return cur


def set_value(obj: JsonValue, path: str, value: JsonValue) -> JsonValue:
    obj = _copy.deepcopy(obj)
    keys = parse(path)
    if not keys:
        return value
    parent = _navigate_to_parent(obj, keys)
    last = keys[-1]
    if isinstance(parent, list):
        parent[int(last)] = value
    else:
        parent[last] = value  # type: ignore[index]
    return obj


def insert_value(obj: JsonValue, path: str, value: JsonValue) -> JsonValue:
    obj = _copy.deepcopy(obj)
    keys = parse(path)
    if not keys:
        raise ValueError('Cannot insert at root')
    parent = _navigate_to_parent(obj, keys)
    last = keys[-1]
    if not isinstance(parent, list):
        raise ValueError(f'insert requires an array target, got {type(parent).__name__}')
    idx = len(parent) if last == '-' else int(last)
    if last != '-':
        if idx < 0:
            raise ValueError(f'add failed: negative array index "{last}" not allowed')
        if idx > len(parent):
            raise ValueError(f'add failed: index {idx} out of bounds (length {len(parent)}), use "-" to append')
    parent.insert(idx, value)
    return obj


def remove_value(obj: JsonValue, path: str) -> JsonValue:
    obj = _copy.deepcopy(obj)
    keys = parse(path)
    if not keys:
        raise ValueError('Cannot remove root')
    parent = _navigate_to_parent(obj, keys)
    last = keys[-1]
    if isinstance(parent, list):
        parent.pop(int(last))
    else:
        del parent[last]  # type: ignore[arg-type]
    return obj


def resolve_array_end(obj: JsonValue, path: str) -> str:
    keys = parse(path)
    if not keys or keys[-1] != '-':
        return path
    parent_keys = keys[:-1]
    parent = get(obj, compile(parent_keys)) if parent_keys else obj
    if not isinstance(parent, list):
        return path
    return compile(parent_keys + [len(parent)])
