# v1.0.1 · 世界树 World Tree

路由准入 + 会话级搜索范围。

## 新增：本对话搜索范围

「管理」弹层多了「搜索范围」：可以勾一个或多个库（不选 = 所有库）。

- 设了范围后，`world-tree:index` 只列这些库；`kb_search` / `kb_read` / `kb_outline` 在工具层按会话状态（`exec.agent.id` → `kbScope`）**硬限制**在范围内，范围外的库会被拒绝。
- 与会话开关、待搜、引用一样存在 `sessions.json`（新增 `kbScope` 字段）。
- 范围只管检索；「引用」的资料不受它限制。

## 安全 / 兼容

- 所有 `/world-tree/*` HTTP 路由显式 `auth: 'required'`，走 DSH 的 `webserver/authorize` 路由准入（不是只靠自写的 Origin 检查）。
- `engines.dsh` 收紧到 `>=0.3.0-rc.1`（没有旧宿主会装上一个未受保护的版本）。

## 安装

**压缩包**：下载本 Release 的 `dsh-world-tree-1.0.1.tgz`。

```text
SHA-256: 291a560914b25f40b284604a8295de82a8c2211c3122c91b29a7e1d5b2774da5
```

**本地目录**：`git clone https://github.com/1122438/We-Plugin2` → `设置 → 插件 → 添加插件` 选 `We-Plugin2/dsh-world-tree/`。

## 测试

`npm test` 6 个测试文件全部通过（新增 v6：用假 ctx 跑真实 tools，验证 kbScope 的状态 / 提示词 / 工具层硬约束）。
