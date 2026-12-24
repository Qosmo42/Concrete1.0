import { JsonValue, get, set, insert, remove, resolveArrayEnd, parse, compile, deepEqual } from './pointer';

export interface AddOp     { op: 'add';     path: string; value: JsonValue; }
export interface RemoveOp  { op: 'remove';  path: string; }
export interface ReplaceOp { op: 'replace'; path: string; value: JsonValue; }
export interface MoveOp    { op: 'move';    path: string; from: string; }
export interface CopyOp    { op: 'copy';    path: string; from: string; }
export interface TestOp    { op: 'test';    path: string; value: JsonValue; }

export type Op = AddOp | RemoveOp | ReplaceOp | MoveOp | CopyOp | TestOp;

export interface ApplyResult {
  nextState: JsonValue;
  rollback: Op | null;
}

export function applyOp(state: JsonValue, op: Op): ApplyResult {
  switch (op.op) {
    case 'add':     return _add(state, op);
    case 'remove':  return _remove(state, op);
    case 'replace': return _replace(state, op);
    case 'move':    return _move(state, op);
    case 'copy':    return _copy(state, op);
    case 'test':    return _test(state, op);
  }
}

function _parentOf(state: JsonValue, path: string): JsonValue | undefined {
  const keys = parse(path);
  if (keys.length === 0) return undefined;
  if (keys.length === 1) return state;
  return get(state, compile(keys.slice(0, -1)));
}

function _add(state: JsonValue, op: AddOp): ApplyResult {
  if (op.path === '') throw new Error('add failed: operation on root path is not supported');
  const resolvedPath = resolveArrayEnd(state, op.path);
  const parent = _parentOf(state, op.path);
  if (!Array.isArray(parent)) {
    const keys = parse(op.path);
    const lastKey = keys[keys.length - 1];
    if (parent == null) {
      throw new Error(`add failed: parent of "${op.path}" does not exist`);
    }
    if (typeof parent !== 'object') {
      throw new Error(`add failed: parent of "${op.path}" is not an object or array`);
    }
    if (Object.prototype.hasOwnProperty.call(parent, lastKey)) {
      throw new Error(`add failed: "${op.path}" already exists, use "replace" to update it`);
    }
  }
  const nextState = Array.isArray(parent)
    ? insert(state, op.path, op.value)
    : set(state, op.path, op.value);
  return { nextState, rollback: { op: 'remove', path: resolvedPath } };
}

function _remove(state: JsonValue, op: RemoveOp): ApplyResult {
  const oldValue = get(state, op.path);
  if (oldValue === undefined) {
    throw new Error(`remove failed: "${op.path}" does not exist`);
  }
  return {
    nextState: remove(state, op.path),
    rollback: { op: 'add', path: op.path, value: oldValue },
  };
}

function _replace(state: JsonValue, op: ReplaceOp): ApplyResult {
  const oldValue = get(state, op.path);
  if (oldValue === undefined) {
    throw new Error(`replace failed: "${op.path}" does not exist, use "add" to create it`);
  }
  return {
    nextState: set(state, op.path, op.value),
    rollback: { op: 'replace', path: op.path, value: oldValue },
  };
}

function _move(state: JsonValue, op: MoveOp): ApplyResult {
  if (op.path === '') throw new Error('move failed: operation on root path is not supported');
  const value = get(state, op.from);
  if (value === undefined) {
    throw new Error(`move failed: "${op.from}" does not exist`);
  }
  let next = remove(state, op.from);
  const resolvedToPath = resolveArrayEnd(next, op.path);
  const parent = _parentOf(next, op.path);
  if (!Array.isArray(parent) && parent == null) {
    throw new Error(`move failed: parent of "${op.path}" does not exist`);
  }
  if (!Array.isArray(parent) && parent != null) {
    if (typeof parent !== 'object') {
      throw new Error(`move failed: parent of "${op.path}" is not an object or array`);
    }
    const destKeys = parse(op.path);
    const destKey = destKeys[destKeys.length - 1];
    if (Object.prototype.hasOwnProperty.call(parent, destKey)) {
      throw new Error(`move failed: "${op.path}" already exists, use "replace" to update it`);
    }
  }
  next = Array.isArray(parent)
    ? insert(next, op.path, value)
    : set(next, op.path, value);
  return {
    nextState: next,
    rollback: { op: 'move', from: resolvedToPath, path: op.from },
  };
}

function _copy(state: JsonValue, op: CopyOp): ApplyResult {
  if (op.path === '') throw new Error('copy failed: operation on root path is not supported');
  const fromValue = get(state, op.from);
  if (fromValue === undefined) {
    throw new Error(`copy failed: "${op.from}" does not exist`);
  }
  const value = JSON.parse(JSON.stringify(fromValue)) as JsonValue;
  const resolvedPath = resolveArrayEnd(state, op.path);
  const parent = _parentOf(state, op.path);
  if (!Array.isArray(parent) && parent == null) {
    throw new Error(`copy failed: parent of "${op.path}" does not exist`);
  }
  if (!Array.isArray(parent) && parent != null) {
    if (typeof parent !== 'object') {
      throw new Error(`copy failed: parent of "${op.path}" is not an object or array`);
    }
    const destKeys = parse(op.path);
    const destKey = destKeys[destKeys.length - 1];
    if (Object.prototype.hasOwnProperty.call(parent, destKey)) {
      throw new Error(`copy failed: "${op.path}" already exists, use "replace" to update it`);
    }
  }
  const nextState = Array.isArray(parent)
    ? insert(state, op.path, value)
    : set(state, op.path, value);
  return { nextState, rollback: { op: 'remove', path: resolvedPath } };
}

function _test(state: JsonValue, op: TestOp): ApplyResult {
  const actual = get(state, op.path);
  if (actual === undefined) throw new Error(`test failed: "${op.path}" does not exist`);
  if (!deepEqual(actual, op.value)) {
    throw new Error(
      `Test failed at ${op.path}: expected ${JSON.stringify(op.value)}, got ${JSON.stringify(actual)}`
    );
  }
  return { nextState: state, rollback: null };
}
