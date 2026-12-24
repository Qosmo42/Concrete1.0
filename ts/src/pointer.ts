export type JsonValue = string | number | boolean | null | JsonObject | JsonArray;
export type JsonObject = { [key: string]: JsonValue };
export type JsonArray = JsonValue[];

export function encodePathSegment(key: string): string {
  return key.replace(/~/g, '~0').replace(/\//g, '~1');
}

export function decodePathSegment(segment: string): string {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~');
}

export function parse(path: string): string[] {
  if (path === '') return [];
  if (path[0] !== '/') throw new Error('Invalid JSON Pointer: ' + path);
  return path.slice(1).split('/').map(decodePathSegment);
}

// Inverse of parse: build a JSON Pointer string from its segments, encoding each along the way.
export function compile(keys: Array<string | number>): string {
  if (keys.length === 0) return '';
  return '/' + keys.map(k => encodePathSegment(String(k))).join('/');
}

export function get(obj: JsonValue, path: string): JsonValue | undefined {
  const keys = parse(path);
  let cur: JsonValue | undefined = obj;
  for (const key of keys) {
    if (cur == null) return undefined;
    if (Array.isArray(cur)) {
      if (!/^\d+$/.test(key)) throw new Error(`Invalid array index in JSON Pointer: "${key}"`);
      cur = cur[Number(key)] as JsonValue | undefined;
    }
    else if (typeof cur === 'object') cur = (cur as JsonObject)[key] as JsonValue | undefined;
    else return undefined;
  }
  return cur;
}

function _clone(node: JsonValue): JsonValue {
  if (Array.isArray(node)) return [...node];
  if (node !== null && typeof node === 'object') return { ...node };
  return node;
}

// Structural sharing: clone nodes along path, replace value at end
export function set(obj: JsonValue, path: string, value: JsonValue): JsonValue {
  const keys = parse(path);
  if (keys.length === 0) return value;
  return _setIn(obj, keys, value);
}

function _setIn(node: JsonValue, keys: string[], value: JsonValue): JsonValue {
  const copy = (_clone(node) ?? {}) as JsonObject | JsonArray;
  const head = keys[0];
  const child = Array.isArray(copy) ? copy[Number(head)] : (copy as JsonObject)[head];
  const next = keys.length === 1 ? value : _setIn(child, keys.slice(1), value);
  if (Array.isArray(copy)) copy[Number(head)] = next;
  else (copy as JsonObject)[head] = next;
  return copy;
}

// Structural sharing: clone nodes along path, insert value into array at end
export function insert(obj: JsonValue, path: string, value: JsonValue): JsonValue {
  const keys = parse(path);
  if (keys.length === 0) throw new Error('Cannot insert at root');
  return _insertIn(obj, keys, value);
}

function _insertIn(node: JsonValue, keys: string[], value: JsonValue): JsonValue {
  const copy = (_clone(node) ?? {}) as JsonObject | JsonArray;
  const head = keys[0];
  if (keys.length === 1) {
    if (!Array.isArray(copy)) throw new Error('insert requires an array target, got: ' + typeof copy);
    const idx = head === '-' ? copy.length : Number(head);
    if (head !== '-') {
      if (isNaN(idx)) throw new Error(`add failed: invalid array index "${head}"`);
      if (idx < 0) throw new Error(`add failed: negative array index "${head}" not allowed`);
      if (idx > copy.length) throw new Error(`add failed: index ${idx} out of bounds (length ${copy.length}), use "-" to append`);
    }
    copy.splice(idx, 0, value);
  } else {
    const child = Array.isArray(copy) ? copy[Number(head)] : (copy as JsonObject)[head];
    const next = _insertIn(child, keys.slice(1), value);
    if (Array.isArray(copy)) copy[Number(head)] = next;
    else (copy as JsonObject)[head] = next;
  }
  return copy;
}

// Structural sharing: clone nodes along path, remove key or array index at end
export function remove(obj: JsonValue, path: string): JsonValue {
  const keys = parse(path);
  if (keys.length === 0) throw new Error('Cannot remove root');
  return _removeIn(obj, keys);
}

function _removeIn(node: JsonValue, keys: string[]): JsonValue {
  const copy = _clone(node) as JsonObject | JsonArray;
  const head = keys[0];
  if (keys.length === 1) {
    if (Array.isArray(copy)) copy.splice(Number(head), 1);
    else delete (copy as JsonObject)[head];
  } else {
    const child = Array.isArray(copy) ? copy[Number(head)] : (copy as JsonObject)[head];
    const next = _removeIn(child, keys.slice(1));
    if (Array.isArray(copy)) copy[Number(head)] = next;
    else (copy as JsonObject)[head] = next;
  }
  return copy;
}

// Deep equality for JsonValue — order-insensitive for objects, like Python's ==
export function deepEqual(a: JsonValue, b: JsonValue): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const aa = a as JsonArray;
    const bb = b as JsonArray;
    return aa.length === (b as JsonArray).length && aa.every((v, i) => deepEqual(v, bb[i]));
  }
  const ao = a as JsonObject;
  const bo = b as JsonObject;
  const keysA = Object.keys(ao);
  return keysA.length === Object.keys(bo).length && keysA.every(k => k in bo && deepEqual(ao[k], bo[k]));
}

// Resolve '-' (array append) to the actual numeric index given current state
export function resolveArrayEnd(obj: JsonValue, path: string): string {
  const keys = parse(path);
  if (keys.length === 0 || keys[keys.length - 1] !== '-') return path;
  const parentKeys = keys.slice(0, -1);
  const parent = parentKeys.length === 0 ? obj : get(obj, compile(parentKeys));
  if (!Array.isArray(parent)) return path;
  return compile([...parentKeys, parent.length]);
}
