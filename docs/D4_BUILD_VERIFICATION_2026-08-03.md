# D4 Rust/Tauri 与客户端构建验证记录

- 验证日期：2026-08-03（Asia/Shanghai）
- Git 基线提交：`d9af5e7f7276ae5a3439abf7ba761a1eb39c7495`
- 验证工作树：包含本次尚未提交的 D4 候选项审核改动
- 平台：Windows x86_64

## Rust/Tauri

在 `src-tauri` 执行：

```powershell
cargo fmt -- --check
cargo check
cargo test
```

结果：全部通过。Rust 单元测试 4 项通过、0 失败；覆盖结构化错误、设备枚举、候选项编辑必须携带版本号、非法审核操作请求前拦截。

从仓库根目录执行：

```powershell
.\client\node_modules\.bin\tauri.cmd build --debug --no-bundle
```

结果：通过。Tauri 自动执行前端生产构建，Rust debug profile 构建完成，应用产物：

```text
src-tauri\target\debug\knowledge.exe
```

注意：从 `client` 目录直接执行 `npm run tauri -- build` 无法发现同级 `src-tauri`。本仓库必须从根目录运行上述命令。

## 客户端

在 `client` 执行：

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

结果：7 项测试通过、lint 通过、TypeScript 和 Vite 生产构建通过。

## D4 命令注册

以下命令已通过 Serde 参数类型、函数编译和 `tauri::generate_handler!` 注册校验：

- `create_meeting_analysis`
- `get_analysis_job`
- `get_meeting_analysis`
- `retry_analysis_job`
- `update_analysis_candidate`
- `review_analysis_candidate`
