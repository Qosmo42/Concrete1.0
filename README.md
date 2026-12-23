# fapi

面向前端开发的 API 全流程管理工具：输入 Swagger/OpenAPI 接口文档（线上 URL 或本地路径），生成接口请求 Service 与 Mock 文件，在 Vite dev server 中拦截业务请求返回 Mock，并提供类 Postman 的本地调试工作台（接口文档 / Mock 调试 / 真实请求 / 版本管理）。每次 `fapi gen` 自动进行版本迭代，可在 UI 中查看端点级 diff 与回滚。

> 设计文档见 [docs/](./docs/)（可行性分析 / 概要设计 / 详细设计 / UI 交互原型）。

## 结构（pnpm monorepo）

```
packages/
├── shared/       @fapi/shared        配置 schema（zod）、IR 类型、命名工具
├── core/         @fapi/core          文档加载/解析归一化、mock 编译与渲染、代码生成、diff、版本管理
├── cli/          fapi                发布包，bin: fapi（init/gen/list/diff/rollback/doctor/ui）
├── vite-plugin/  @fapi/vite-plugin   fApiMock()：dev 拦截 + HMR + UI 角标注入（发布时并入 fapi/vite-plugin）
├── server/       @fapi/server     工作台本地服务（REST API + 白名单代理 + 静态托管）
└── ui/           @fapi/ui         React + Vite + Tailwind 调试工作台
examples/
└── demo-web/     端到端示例业务项目
```

## 快速开始（用示例项目体验）

```bash
pnpm install && pnpm build

cd examples/demo-web

# 1. 生成 service + mock + 版本快照（docs/user-api.yaml 为本地示例文档）
node ../../packages/cli/dist/bin.js gen

# 2. 启动业务 dev server（mock 拦截 + UI 服务随 dev server 同步启动）
pnpm dev            # → http://localhost:5173，页面右下角角标点击打开工作台

#    也可以不随 dev 启动，单独打开工作台（接口文档 / Mock 调试 / 真实请求 / 版本管理）
node ../../packages/cli/dist/bin.js ui    # → http://127.0.0.1:7777
```

发布后业务项目的用法：`pnpm dlx fapi-cli init && fapi gen && fapi ui`，vite 配置里加 `fApiMock()`。

## CLI 命令

| 命令 | 说明 |
|---|---|
| `fapi init` | 交互式生成 `fapi.config.ts` |
| `fapi gen [projects...]` | 生成 service + mock + 版本快照；`--force` 覆盖手改文件，`--dry` 预演，`--only-service/--only-mock` |
| `fapi list [--json]` | 项目、端点数、当前版本、文档 hash |
| `fapi diff [project]` | 两版本端点级变更（`--from/--to`） |
| `fapi rollback [project] --to vN` | 回滚生成产物到快照 |
| `fapi ui` 内置 | 全局认证头 + 发送前脚本（真实请求页「认证与脚本」，存于 .fapi/auth-config.json，不入库）；日间/夜间主题切换 |
| `fapi doctor` | 配置 / 文档可达性 / 产物一致性体检 |
| `fapi ui` | 启动本地调试工作台（127.0.0.1，端口占用自动 +1） |

## 配置（fapi.config.ts，多项目）

```ts
import { defineConfig } from 'fapi/config'   // monorepo 内为 'fapi/config'

export default defineConfig({
  projects: [
    {
      name: 'user-center',                       // 业务子目录名 + 版本命名空间
      source: { type: 'url', url: 'http://gw.example.com/v3/api-docs' },  // 或 { type: 'file', path: './docs/api.yaml' }
      output: { service: 'src/api', mock: 'mocks' },
      request: { client: 'axios', baseURL: '/api', responsePath: 'data' },
      mock: { seedStrategy: 'stable', delay: 120, maxArrayLength: 3 },
      include: ['用户'], exclude: ['内部'],
      environments: [{ name: 'dev', baseURL: 'http://127.0.0.1:9999' }],  // UI 真实请求代理白名单
    },
  ],
  ui: { port: 7777, autoOpen: false },
  history: { keep: 10, gitignore: true },
})
```

生成产物布局：

```
src/api/<project>/{index.ts, types.ts, <tag>.ts}   # service（文件头带生成标记，手改会被跳过并提示）
src/api/http.ts                                    # 请求实例（首次生成后归用户所有，不再覆盖）
mocks/<project>/<operationId>.mock.ts              # mock 模块（可手改，占位符 {{...}} 运行时确定性渲染）
.fapi/{manifest.json, state/, history/}           # 版本 manifest、生成状态、版本快照
```

## 实现状态（v0.1）

已实现并验证：多项目配置 → 解析归一化（Swagger 2.0 / OpenAPI 3.0，宽松校验）→ service/types/mock 生成（确定性 seed、手改检测、docHash 未变跳过）→ 版本快照 / diff / rollback → Vite dev 拦截（HMR、全局开关、`x-fapi-mock` 响应头、UI 角标）→ 本地服务与调试工作台四视图。

与设计文档（docs/03）的实现偏差：

- **mock 引擎内置**：占位符渲染器内置于 vite-plugin 与本地服务（core 同一份实现），不向业务仓库写入 `_engine.ts`；mock 文件即纯数据模块，业务项目零运行时依赖。
- **快照为全量存储**（每版本完整文件集，滚动保留 keep 版），而非增量文件；换取可靠的 rollback。
- **http.ts 请求实例**：生成 axios / fetch 两种模板之一（方法级响应壳解包），仅缺省时创建。
- 3.1 特性按常用子集支持（`prefixItems`→首项、`const`→enum，其余降级 `unknown` 并进警告）。
- 尚未实现（对应设计 M5）：发布打包（tsup 单文件 bin）、vitest 用例集、UI 代理目标扩展 header 编辑、WebSocket 等。

## 开发

```bash
pnpm build        # 全量构建（依赖拓扑序）
pnpm typecheck    # 全包类型检查
pnpm test         # vitest 单测（core 引擎：naming/parse/mockrender/diff/config）
```

## License

MIT

## 发布

`fapi` 以单包发布（CLI + `fapi/config` + `fapi/vite-plugin` + 工作台静态资源全部随包）：

```bash
pnpm build                 # cli 构建时自动打包 workspace 源码并复制 UI dist
cd packages/cli && npm pack
```

- 第三方运行时依赖（express/jiti/swagger-parser 等）保持为 fapi 的 dependencies 正常安装，workspace 源码由 tsup 并入产物
- 同时提供 ESM + CJS 双格式导出，CJS 老项目的 vite.config 也可直接 `require('fapi/vite-plugin')`
- 工作台页面为 SPA：路由 `/:project/(docs|mock|request|versions)/:endpointId?`，深链接可直达指定接口
