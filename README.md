# json-patch

JSON 状态合并与回滚库，TypeScript（零依赖）和 Python 双实现，共享测试用例保证行为一致。

灵感来自 [RFC 6902 JSON Patch](https://www.rfc-editor.org/rfc/rfc6902)，但在语义上做了收窄，更适合协作编辑场景下的确定性状态管理。

---

## 核心 API

```ts
merge(state, ops) → { nextState, rollbacks }
```

- `state`：当前状态（`null` 表示初始化，从 `{}` 开始）
- `ops`：RFC 6902 格式的操作数组
- `nextState`：应用所有操作后的新状态（结构共享，React 友好）
- `rollbacks`：逆序的回滚操作数组，顺序应用可还原到 `state`

---

## 与 RFC 6902 的差异

### 真正偏离标准的地方（RFC 允许，本库抛错）

| 行为 | RFC 6902 标准 | 本库 |
|------|-------------|------|
| `add` 对 object 已有 key | 允许（等同 replace） | **抛错**，必须用 `replace` |
| `move`/`copy` 到已存在的 key | 允许（等同 add，即覆盖） | **抛错**，必须用 `replace` |
| `add`/`move`/`copy` 到根路径 `""` | 允许（指代整个文档） | **抛错**，不支持 |

原因有两条：一是避免静默覆盖掩盖调用方"以为这个 key 不存在"的错误假设；二是 rollback 正确性——`add` 的 rollback 固定是 `remove`，前提是这个 key 之前一定不存在，如果允许覆盖，rollback 就要区分"新建"和"覆盖"两种情况分别生成 `remove`/`replace`，等于把 `replace` 的逻辑掺进 `add` 里。根路径限制则是单纯的范围收窄：本库只允许通过 `replace` 表达"替换整个文档"，不通过 `add`/`move`/`copy`。

### 看似严格、实际是标准本身要求的地方

RFC 6902 对 `add` 的"目标路径可以不存在"这条豁免，**只适用于路径的最后一级**——前面每一级都要按标准 JSON Pointer（RFC 6901）的解析规则来，遇到缺失成员、`null` 值或标量都会报错；数组越界和下标语法本身 RFC 也有明文规定。所以下面这些不是本库自选的严格化，而是标准本来就要求的行为：

| 行为 | RFC 6902 / 6901 规定 | 本库 |
|------|-------------|------|
| `replace` 对不存在的 path | 目标路径必须存在，否则失败 | **抛错**，用 `add` 新增 |
| `remove` 对不存在的 path | 目标路径必须存在，否则失败 | **抛错** |
| `move`/`copy` 的 `from` 不存在 | `from` 必须存在，否则失败 | **抛错** |
| `add` 数组下标越界（> length） | 明文规定"下标不能超过数组长度" | **抛错**，用 `"-"` 追加到末尾 |
| `add` 穿透缺失/`null`/标量的中间节点 | 非末级路径按标准指针解析，无法穿透 | **抛错** |
| `add`/`move`/`copy` 数组负下标 | 不是合法的 JSON Pointer 语法 | **抛错** |

唯一一处本库比标准更宽松的地方：`replace` 到根路径 `""` —— RFC 允许（替换整个文档），本库也**允许**，rollback 同样正确还原。

### 其他增强（标准本身不涉及）

| 行为 | RFC 6902 标准 | 本库 |
|------|-------------|------|
| 返回回滚操作 | 不支持 | **支持**，每次 merge 返回 rollbacks |
| 结构共享 | 不要求 | **保证**，未修改的子树保持原引用 |

`add` / `replace` / `remove` 的语义是严格的：

- `add` → 仅新增，key 或数组位置必须不存在
- `replace` → 仅修改，path 必须已存在
- `remove` → 仅删除，path 必须已存在

---

## 项目结构

```
json-patch/
├── ts/                 TypeScript 实现（React / Node.js）
│   ├── src/
│   │   ├── pointer.ts  JSON Pointer (RFC 6901)
│   │   ├── operations.ts
│   │   └── index.ts
│   └── package.json
├── python/             Python 实现（后端服务）
│   └── json_patch_merge/
├── fixtures/
│   └── cases.json      两端共享的测试用例
└── docs/
    ├── usage.md        操作语法与使用示例
    └── submodule.md    作为 git 子模块引入
```

---

## 安装

本库通过 git submodule 引入，**请勿**从 npm / PyPI 注册表安装——注册表上的 `json-patch` 是其他项目的同名包，语义与本库不同：

```bash
git submodule add https://github.com/wmslei/json-patch.git vendor/json-patch
```

详细步骤见 [git 子模块引入 →](docs/submodule.md)。

---

## 文档

- [使用说明 →](docs/usage.md)
- [git 子模块引入 →](docs/submodule.md)

---

## 许可证

[MIT](LICENSE)
