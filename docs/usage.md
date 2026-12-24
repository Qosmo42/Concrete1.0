# 使用说明

## 快速上手

### TypeScript / Node.js

```ts
import { merge } from 'json-patch';

const state = { title: 'My Project', tags: ['a'] };

const { nextState, rollbacks } = merge(state, [
  { op: 'replace', path: '/title', value: 'New Title' },
  { op: 'add',     path: '/tags/-', value: 'b' },
]);

// nextState  → { title: 'New Title', tags: ['a', 'b'] }
// rollbacks  → [{ op: 'remove', path: '/tags/1' },
//               { op: 'replace', path: '/title', value: 'My Project' }]
```

### Python

```python
from json_patch_merge import merge

state = {'title': 'My Project', 'tags': ['a']}

result = merge(state, [
    {'op': 'replace', 'path': '/title', 'value': 'New Title'},
    {'op': 'add',     'path': '/tags/-', 'value': 'b'},
])

# result['nextState']  → {'title': 'New Title', 'tags': ['a', 'b']}
# result['rollbacks']  → [{'op': 'remove', 'path': '/tags/1'},
#                          {'op': 'replace', 'path': '/title', 'value': 'My Project'}]
```

---

## 路径格式（JSON Pointer）

路径遵循 [RFC 6901](https://www.rfc-editor.org/rfc/rfc6901)，以 `/` 开头，用 `/` 分隔层级：

| 路径 | 含义 |
|------|------|
| `/title` | 根对象的 `title` 字段 |
| `/scenes/0/name` | `scenes` 数组第 0 个元素的 `name` 字段 |
| `/tags/-` | `tags` 数组末尾（仅用于 `add`） |

特殊字符转义：`~` → `~0`，`/` → `~1`

---

## 操作类型

> 下面每种操作列出的抛错场景里，大部分其实是 RFC 6902 标准本身就要求的行为（比如目标路径必须存在、数组下标不能越界、路径不能穿透 `null`/标量），只有"`add`/`move`/`copy` 到已存在的 key"和"`add`/`move`/`copy` 到根路径 `""`"这两类是本库主动比标准更严格的地方。完整的标准对照见 [README「与 RFC 6902 的差异」](../README.md#与-rfc-6902-的差异)。

### add — 新增

向 **不存在** 的 key 或数组位置新增值。key 已存在时抛错（用 `replace` 更新）。

```json
{ "op": "add", "path": "/config/lang", "value": "zh-CN" }
```

**数组插入到指定位置**（在 index 1 处插入，原 index 1 及之后的元素右移）：

```json
{ "op": "add", "path": "/scenes/0/layers/1", "value": { "id": "l3", "type": "rect" } }
```

**数组追加到末尾**：

```json
{ "op": "add", "path": "/scenes/0/layers/-", "value": { "id": "l3", "type": "rect" } }
```

**会抛错的情况：**

- `path` 对应的 key 已存在（用 `replace` 更新）
- 数组下标越界，即 `> length`（用 `"-"` 追加到末尾）
- 数组下标为负数
- `path` 的 parent 路径不存在，或穿透了值为 `null` 的中间节点
- `path` 的 parent 是标量（string/number/boolean），不是 object 或 array
- `path` 是根路径 `""`（不支持，整个文档替换请用 `replace`）

---

### remove — 删除

删除 **已存在** 的 key 或数组元素。path 不存在时抛错。

```json
{ "op": "remove", "path": "/config/deprecated" }
```

删除数组元素（后续元素左移）：

```json
{ "op": "remove", "path": "/scenes/0/layers/1" }
```

**会抛错的情况：** `path` 不存在（包括中间节点缺失、为 `null`，或数组下标越界/负数）。

---

### replace — 修改

修改 **已存在** 的值。path 不存在时抛错（用 `add` 新增）。

```json
{ "op": "replace", "path": "/title", "value": "Updated Title" }
```

修改数组中某元素的字段：

```json
{ "op": "replace", "path": "/scenes/0/layers/0/style/color", "value": "#ff0000" }
```

根路径 `""` 是允许的特例，会替换整个文档，rollback 会正确还原到原文档：

```json
{ "op": "replace", "path": "", "value": { "id": "proj-2", "title": "New Doc" } }
```

**会抛错的情况：** `path` 不存在（`""` 除外，见上）。

---

### move — 移动

将 `from` 路径的值移动到 `path`（等同于先 remove 再 add）。

```json
{ "op": "move", "from": "/draft/title", "path": "/title" }
```

数组元素换位（将 index 0 移到 index 2）：

```json
{ "op": "move", "from": "/layers/0", "path": "/layers/2" }
```

**会抛错的情况：**

- `from` 不存在
- `path` 对应的 key 已存在（用 `replace` 更新）
- `path` 是根路径 `""`（不支持）
- `path` 的 parent 不存在、是 `null` 或是标量、或数组下标越界/负数（同 `add`）

---

### copy — 复制

将 `from` 路径的值复制到 `path`（深拷贝，原位置保留）。

```json
{ "op": "copy", "from": "/template", "path": "/scenes/-" }
```

**会抛错的情况：** 与 `move` 相同（`from` 不存在、`path` 已存在、`path` 是根路径 `""`、`path` 的 parent 无效）。

---

### test — 断言

断言某路径的值等于预期。用于在执行修改前校验当前状态，失败时抛错，整个操作序列中止。

```json
{ "op": "test", "path": "/version", "value": 3 }
```

典型用法：在 `replace` 前先 `test` 做乐观锁，防止并发冲突：

```json
[
  { "op": "test",    "path": "/version", "value": 3 },
  { "op": "replace", "path": "/title",   "value": "New Title" },
  { "op": "replace", "path": "/version", "value": 4 }
]
```

**会抛错的情况：** `path` 不存在，或值与预期不相等（严格类型比较：`true` 和 `1`、`false` 和 `0` 不相等）。

---

## 回滚

`rollbacks` 是**逆序**的操作数组，将其直接传给 `merge` 即可还原：

```ts
const { nextState, rollbacks } = merge(state, ops);

// 撤销：将 rollbacks 应用到 nextState
const { nextState: restored } = merge(nextState, rollbacks);
// restored 深度等于原始 state
```

`rollbacks` 的生成规则：

| 原操作 | rollback 操作 |
|--------|-------------|
| `add /path value` | `remove /path` |
| `remove /path` | `add /path <旧值>` |
| `replace /path value` | `replace /path <旧值>` |
| `move from /a path /b` | `move from /b path /a` |
| `copy from /a path /b` | `remove /b` |
| `test` | 无（不产生 rollback） |

多个 op 的 `rollbacks` 是整体逆序，**应用顺序不可打乱**。

---

## 初始化

### 推荐模式（类比 git）

`{}` 是"空仓库"，第一次 `merge` 就是第一个 commit，所有变更都有 rollback 记录：

```ts
// "git init" — 空对象
const empty = {};

// "第一个 commit" — 通过 ops 写入初始内容
const { nextState: v1, rollbacks: r1 } = merge({}, [
  { op: 'add', path: '/id',     value: 'proj-001' },
  { op: 'add', path: '/title',  value: 'Untitled' },
  { op: 'add', path: '/scenes', value: [] },
]);
// r1 可以将 v1 还原回 {}

// "后续 commit"
const { nextState: v2, rollbacks: r2 } = merge(v1, [
  { op: 'replace', path: '/title', value: 'My Project' },
]);
```

这样整个变更历史是完整的，每一步都可以撤销。

### 加载已有数据

从服务端或持久化存储加载已有 state 时，直接作为 `state` 传入即可，不需要经过初始化 ops：

```ts
const existingProject = await api.getProject('proj-001');
const { nextState, rollbacks } = merge(existingProject, ops);
```

### null / undefined

`state` 传 `null` 或 `undefined` 效果等同于 `{}`：

```ts
merge(null,      ops) // 等同于 merge({}, ops)
merge(undefined, ops) // 等同于 merge({}, ops)
```

---

## TypeScript 类型

```ts
import { merge, Op, MergeResult, JsonValue } from 'json-patch';

// Op 是所有操作的联合类型
const ops: Op[] = [
  { op: 'add',     path: '/name', value: 'Alice' },
  { op: 'replace', path: '/age',  value: 30 },
];

const result: MergeResult = merge(state, ops);
// result.nextState: JsonValue
// result.rollbacks: Op[]
```
