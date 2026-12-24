# CLAUDE.md — json-patch

Project context for AI-assisted sessions. Read this before making any changes.

---

## What this project is

A zero-dependency JSON state merging library with dual TypeScript and Python implementations. Core API:

```typescript
merge(state, ops) → { nextState, rollbacks }
```

- `state` — current JSON value (`null`/`undefined`/`{}` all treated as empty object)
- `ops` — RFC 6902-inspired patch operations
- `rollbacks` — inverse ops in reverse order; applying them to `nextState` restores `state`

Designed to be consumed as a git submodule in React/Node.js and Python projects. Zero runtime dependencies in the TS core.

---

## Recommended usage pattern (the "git model")

```typescript
// "git init" — empty object is the initialized repository
const empty = {};

// "first commit" — add initial content via ops
const { nextState: v1, rollbacks: r1 } = merge({}, [
  { op: 'add', path: '/id',     value: 'proj-1' },
  { op: 'add', path: '/title',  value: 'Untitled' },
  { op: 'add', path: '/scenes', value: [] },
]);

// "subsequent commit"
const { nextState: v2, rollbacks: r2 } = merge(v1, [
  { op: 'replace', path: '/title', value: 'My Project' },
]);

// "revert" — applying rollbacks to nextState restores prior state
const { nextState: restored } = merge(v2, r2); // === v1
```

`merge(null, ops)` and `merge(undefined, ops)` both normalize to `{}` before applying ops (see `ts/src/index.ts:20` and `python/json_patch_merge/merge.py:52`).

---

## Strict semantics (divergence from RFC 6902)

These are intentional, load-bearing decisions. Do not relax them without discussion.

### Genuine divergences (RFC allows it, this library throws)

| Operation | RFC 6902 | This library |
|-----------|----------|--------------|
| `add` on existing key | replaces | **throws** — use `replace` |
| `move`/`copy` to existing key | overwrites (same as `add`) | **throws** — same as `add` |
| `add`/`move`/`copy` to root path `""` | allowed (redefines whole document) | **throws** — not supported |

Rationale (two independent reasons):

1. **Catches mismatched state assumptions early.** A silent overwrite would mask bugs where the caller expected a key to be absent — e.g. two concurrent edits both trying to "create" the same field.
2. **Rollback correctness requires it.** `_add`'s rollback is unconditionally `{ op: 'remove', path }` (see `ts/src/operations.ts:55`, `python/json_patch_merge/merge.py:101`) — it assumes the key did not exist before. If `add` were allowed to overwrite per RFC, the rollback would need to branch: `remove` if the key was newly created, or `replace <old value>` if it overwrote something — which means checking existence and capturing the old value regardless, i.e. reimplementing half of `_replace` inside `_add`. Forbidding overwrite keeps `add`'s rollback a single unconditional case. `move`/`copy` to an existing key inherit the same constraint since they reuse `_add`'s destination-write path.

The root-path (`""`) restriction on `add`/`move`/`copy` doesn't share this rollback rationale (root-path `add`/`move`/`copy` would have a well-defined rollback same as `replace` at root) — it's a scope decision: this library only supports whole-document replacement via `replace`, not via `add`/`move`/`copy`, to keep "root redefinition" expressible one way.

### Not actually divergences — RFC mandates these too

These look like this library being "stricter than the standard," but RFC 6902 §4.1 defines them explicitly: the `add` error-suppression only forgives a missing *final* path segment; every earlier segment is still evaluated by strict RFC 6901 JSON Pointer resolution (which errors on a missing member, a `null` value, or a non-object/array value at any non-final segment). Array bounds and pointer syntax are separately spelled out in the RFC text itself.

| Operation | RFC 6902 says | This library |
|-----------|---------------|--------------|
| `replace` on missing path | target location MUST exist | **throws** — use `add` |
| `remove` on missing path | target location MUST exist | **throws** |
| `move`/`copy` with missing `from` | `from` location MUST exist | **throws** |
| `add` to array index > length | "index MUST NOT be greater than the number of elements" | **throws** — use `"-"` to append |
| `add` through null/missing/scalar intermediate | pointer resolution errors on any non-final segment that isn't a traversable object/array | **throws** |
| `add`/`move`/`copy` to array with negative index | not valid JSON Pointer syntax (RFC 6901 array-index ABNF is `0` or unsigned digits, plus `"-"`) | **throws** |

`replace` at root path `""` is the one case where this library matches RFC's permissive behavior: **allowed**, replaces the entire document, rollback correct.

---

## Architecture

### TypeScript — structural sharing

`_setIn`, `_insertIn`, `_removeIn` in `ts/src/pointer.ts` clone only the nodes along the mutated path; all other subtrees are shared. This makes `nextState` safe to use as React state (unchanged subtrees pass `===` checks, memo/useMemo work correctly).

### Python — deep copy

`set_value`, `insert_value`, `remove_value` in `python/json_patch_merge/pointer.py` do a full `deepcopy` of the state before mutating in-place. Simpler, correct for server-side use where React memo is irrelevant.

### Rollback generation

Each `applyOp` call computes the inverse operation before applying the forward op. `merge` collects rollbacks and reverses the array at the end, so applying them sequentially in order undoes the patch.

### Cross-language consistency

`fixtures/cases.json` is the shared test oracle. Both test runners must pass all cases. The rollback round-trip (apply rollbacks to nextState, verify original state is restored) is also tested in both runners.

---

## Known past bugs — all fixed

These issues were found via an 8-angle code review and are confirmed fixed. Do not reintroduce them.

### Python `pointer.py` — `get()` called `.get()` on scalars
`get()` fell into the `else` branch for any non-list, non-None value, calling `obj.get(key)` which raises `AttributeError` on int/str/bool. Fixed: added `isinstance(obj, dict)` guard; scalar mid-path now returns `None`.

### Python `merge.py` — parent-None skipped existence checks
`_remove`, `_replace`, `_add`, `_move`, `_copy_op` all checked `isinstance(parent, dict/list)` but had no branch for `parent is None`. When an intermediate path segment was absent or null, `_parent_of` returned `None`, the guards were silently skipped, and the call crashed with a raw `KeyError`/`TypeError` inside the pointer helpers. Fixed: explicit `if parent is None: raise ValueError(...)` added before the isinstance checks in each op and in `_check_from_exists`.

### TS `operations.ts` — `_move` rollback stored unresolved `"-"` path
`_add` and `_copy` both called `resolveArrayEnd` before storing their rollback path; `_move` did not. A `move` to `/arr/-` stored `{ from: "/arr/-" }` in the rollback, which always threw when applied (`get(arr[NaN])` = `undefined`). Fixed: `resolveArrayEnd(next, op.path)` called on the post-remove state, resolved path stored in rollback.

### Python `merge.py` — `_test` used `!=` (bool/int equality)
Python's `bool` is a subclass of `int`: `True == 1` and `False == 0`. A `test` op with `value: 1` silently passed when the actual stored value was JSON `true`. Fixed: `type(actual) is not type(op['value']) or actual != op['value']`.

### TS `pointer.ts` — `_insertIn` NaN guard bypass
`Number('foo') = NaN` and `NaN > N` is always `false`, so a non-numeric key on an array path bypassed the bounds check and `splice(NaN, 0, v)` silently inserted at index 0. Fixed: explicit `isNaN(idx)` check added.

### TS `operations.ts` — `_add`/`_move`/`_copy` silently promoted null nodes
`_setIn` uses `(_clone(node) ?? {})`, replacing a `null` node with `{}` during traversal. `_add` did not validate that the parent existed before calling `set()`, so `add /a/b` on `{ a: null }` silently produced `{ a: { b: 1 } }`. Fixed: explicit `if (parent == null) throw` guard in `_add`, `_move`, `_copy` before calling `set()`/`insert()` on the destination.

### Python `merge.py` — `_check_from_exists` had no `parent is None` branch
Used by `_test` and `_copy_op`. When a path traversed through a stored `null` value, `_parent_of` returned `None`, neither `isinstance` branch fired, and the function returned silently — treating the path as existing. `_test` with `value: None` on a non-existent sub-path would then pass (`None != None` is `False`). Fixed: `if parent is None: raise ValueError(...)` added as first branch.

### TS `operations.ts` — `_add` used `in` operator (prototype chain)
`'constructor' in {}` is `true` in JS (inherited from `Object.prototype`). Adding any key matching an inherited property name (`/constructor`, `/toString`, `/valueOf`, etc.) incorrectly threw "already exists". Python's `in` on dicts checks only own keys. Fixed: replaced with `Object.prototype.hasOwnProperty.call(parent, lastKey)`.

---

## File map

```
json-patch/
├── ts/
│   ├── src/
│   │   ├── pointer.ts      # JSON Pointer (parse, get, set, insert, remove, deepEqual, resolveArrayEnd)
│   │   ├── operations.ts   # RFC 6902 ops + rollback generation
│   │   └── index.ts        # merge() export
│   └── test/index.test.ts  # test runner (reads fixtures/cases.json)
├── python/
│   └── json_patch_merge/
│       ├── pointer.py      # same as ts/src/pointer.ts, deep-copy semantics
│       ├── merge.py        # same as ts/src/operations.ts + merge()
│       └── __init__.py
│   └── test/test_merge.py  # test runner (reads fixtures/cases.json)
├── fixtures/
│   └── cases.json          # shared test oracle (64 cases as of last update)
├── docs/
│   ├── usage.md            # op syntax including array insert/append
│   └── submodule.md        # how to consume as git submodule
├── Dockerfile              # runs both test suites in one image
└── README.md               # RFC 6902 diff table + project structure
```

---

## Testing

```bash
# Python
python3 python/test/test_merge.py

# TypeScript
npm --prefix ts test

# Both in Docker
docker build -t json-patch . && docker run --rm json-patch
```

The test runner verifies three things per fixture:
1. `nextState` matches expected
2. `rollbacks` matches expected
3. Rollback round-trip: `merge(nextState, rollbacks).nextState` deep-equals original `state`

`throws: true` cases verify that the operation raises (any `Error` in TS, `ValueError`/`KeyError` in Python).

---

## Adding a new fixture case

Edit `fixtures/cases.json`. Shape:

```json
{
  "description": "human-readable name",
  "state": { ... },
  "ops": [ ... ],
  "nextState": { ... },
  "rollbacks": [ ... ]
}
```

For error cases replace `nextState`/`rollbacks` with `"throws": true`. Both test runners read the same file — a new case is automatically tested in both languages.
