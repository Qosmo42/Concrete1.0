from __future__ import annotations

import copy as _copy
from typing import Dict, List, Literal, Optional, Tuple, TypedDict, Union

from .pointer import (
    JsonValue, get, set_value, insert_value, remove_value,
    resolve_array_end, parse, compile, _MISSING, _MissingType,
)


class AddOp(TypedDict):
    op: Literal['add']
    path: str
    value: JsonValue

class RemoveOp(TypedDict):
    op: Literal['remove']
    path: str

class ReplaceOp(TypedDict):
    op: Literal['replace']
    path: str
    value: JsonValue

# 'from' is a Python keyword — use functional TypedDict syntax
MoveOp = TypedDict('MoveOp', {'op': Literal['move'], 'path': str, 'from': str})
CopyOp = TypedDict('CopyOp', {'op': Literal['copy'], 'path': str, 'from': str})

class TestOp(TypedDict):
    op: Literal['test']
    path: str
    value: JsonValue

Op = Union[AddOp, RemoveOp, ReplaceOp, MoveOp, CopyOp, TestOp]


class MergeResult(TypedDict):
    nextState: JsonValue
    rollbacks: List[Op]


def merge(state: Optional[JsonValue], ops: List[Op]) -> MergeResult:
    """
    Apply a sequence of RFC 6902 operations to state and return the new state
    plus rollback operations (in reverse order — apply sequentially to undo).

    Args:
        state: Current state. Pass None to initialize as {}.
        ops:   RFC 6902 operations to apply.
    """
    current: JsonValue = _copy.deepcopy(state) if state is not None else {}
    rollbacks: List[Op] = []

    for op in ops:
        rollback, current = _apply_op(current, op)
        if rollback is not None:
            rollbacks.append(rollback)

    rollbacks.reverse()
    return MergeResult(nextState=current, rollbacks=rollbacks)


def _apply_op(state: JsonValue, op: Op) -> Tuple[Optional[Op], JsonValue]:
    op_type = op['op']
    if op_type == 'add':     return _add(state, op)      # type: ignore[arg-type]
    if op_type == 'remove':  return _remove(state, op)   # type: ignore[arg-type]
    if op_type == 'replace': return _replace(state, op)  # type: ignore[arg-type]
    if op_type == 'move':    return _move(state, op)      # type: ignore[arg-type]
    if op_type == 'copy':    return _copy_op(state, op)   # type: ignore[arg-type]
    if op_type == 'test':    return _test(state, op)      # type: ignore[arg-type]
    raise ValueError(f'Unknown operation: {op_type}')


def _parent_of(state: JsonValue, path: str) -> Union[JsonValue, _MissingType]:
    keys = parse(path)
    if not keys:
        return _MISSING
    parent_keys = keys[:-1]
    if not parent_keys:
        return state
    return get(state, compile(parent_keys))


def _add(state: JsonValue, op: AddOp) -> Tuple[RemoveOp, JsonValue]:
    path = op['path']
    if path == '':
        raise ValueError('add failed: operation on root path is not supported')
    resolved_path = resolve_array_end(state, path)
    parent = _parent_of(state, path)
    if not isinstance(parent, list):
        last_key = parse(path)[-1]
        if parent is _MISSING:
            raise ValueError(f'add failed: parent of "{path}" does not exist')
        if not isinstance(parent, dict):
            raise ValueError(f'add failed: parent of "{path}" is not an object or array')
        if last_key in parent:
            raise ValueError(f'add failed: "{path}" already exists, use "replace" to update it')
    next_state = insert_value(state, path, op['value']) if isinstance(parent, list) \
        else set_value(state, path, op['value'])
    return RemoveOp(op='remove', path=resolved_path), next_state


def _remove(state: JsonValue, op: RemoveOp) -> Tuple[AddOp, JsonValue]:
    path = op['path']
    old_value = get(state, path)
    if old_value is _MISSING:
        raise ValueError(f'remove failed: "{path}" does not exist')
    return AddOp(op='add', path=path, value=_copy.deepcopy(old_value)), remove_value(state, path)


def _replace(state: JsonValue, op: ReplaceOp) -> Tuple[ReplaceOp, JsonValue]:
    path = op['path']
    old_value = get(state, path)
    if old_value is _MISSING:
        raise ValueError(f'replace failed: "{path}" does not exist, use "add" to create it')
    return ReplaceOp(op='replace', path=path, value=_copy.deepcopy(old_value)), set_value(state, path, op['value'])


def _move(state: JsonValue, op: MoveOp) -> Tuple[MoveOp, JsonValue]:
    from_path: str = op['from']
    to_path = op['path']
    if to_path == '':
        raise ValueError('move failed: operation on root path is not supported')
    from_value = get(state, from_path)
    if from_value is _MISSING:
        raise ValueError(f'move failed: "{from_path}" does not exist')
    value = _copy.deepcopy(from_value)
    next_state = remove_value(state, from_path)
    resolved_to_path = resolve_array_end(next_state, to_path)
    parent = _parent_of(next_state, to_path)
    if parent is _MISSING:
        raise ValueError(f'move failed: parent of "{to_path}" does not exist')
    if not isinstance(parent, (dict, list)):
        raise ValueError(f'move failed: parent of "{to_path}" is not an object or array')
    if isinstance(parent, dict):
        keys = parse(to_path)
        last_key = keys[-1] if keys else None
        if last_key is not None and last_key in parent:
            raise ValueError(f'move failed: "{to_path}" already exists, use "replace" to update it')
    next_state = insert_value(next_state, to_path, value) if isinstance(parent, list) \
        else set_value(next_state, to_path, value)
    return MoveOp({'op': 'move', 'from': resolved_to_path, 'path': from_path}), next_state


def _copy_op(state: JsonValue, op: CopyOp) -> Tuple[RemoveOp, JsonValue]:
    from_path: str = op['from']
    to_path = op['path']
    if to_path == '':
        raise ValueError('copy failed: operation on root path is not supported')
    from_value = get(state, from_path)
    if from_value is _MISSING:
        raise ValueError(f'copy failed: "{from_path}" does not exist')
    value = _copy.deepcopy(from_value)
    resolved_path = resolve_array_end(state, to_path)
    parent = _parent_of(state, to_path)
    if parent is _MISSING:
        raise ValueError(f'copy failed: parent of "{to_path}" does not exist')
    if not isinstance(parent, (dict, list)):
        raise ValueError(f'copy failed: parent of "{to_path}" is not an object or array')
    if isinstance(parent, dict):
        keys = parse(to_path)
        last_key = keys[-1] if keys else None
        if last_key is not None and last_key in parent:
            raise ValueError(f'copy failed: "{to_path}" already exists, use "replace" to update it')
    next_state = insert_value(state, to_path, value) if isinstance(parent, list) \
        else set_value(state, to_path, value)
    return RemoveOp(op='remove', path=resolved_path), next_state


def _test(state: JsonValue, op: TestOp) -> Tuple[None, JsonValue]:
    import json as _json
    path = op['path']
    actual = get(state, path)
    if actual is _MISSING:
        raise ValueError(f'test failed: "{path}" does not exist')
    expected = op['value']
    if isinstance(actual, bool) or isinstance(expected, bool):
        type_ok = type(actual) is type(expected)
    elif isinstance(actual, (int, float)) and isinstance(expected, (int, float)):
        type_ok = True  # int and float are both JSON numbers
    else:
        type_ok = type(actual) is type(expected)
    if not type_ok or actual != expected:
        raise ValueError(
            f"Test failed at {path}: expected {_json.dumps(expected)}, got {_json.dumps(actual)}"
        )
    return None, state
