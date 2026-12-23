# fapi

<p align="center">
  <strong>面向前端开发的 API 全流程管理工具</strong><br>
  Swagger / OpenAPI 文档 → 带类型的 Service 代码 · 确定性 Mock · 类 Postman 调试工作台
</p>

<p align="center">
  <a href="#安装">安装</a> · <a href="#快速开始">快速开始</a> · <a href="#cli-命令">命令</a> · <a href="#配置">配置</a> · <a href="#调试工作台">工作台</a>
</p>

---

## 它解决什么问题

| 痛点 | fapi 的做法 |
|---|---|
| 手写 service 函数、手抄字段名 | 从接口文档自动生成带类型的请求代码与 TS 类型 |
| 手写 mock、接口变更后失效 | 由 schema 编译生成确定性 Mock，文档变更自动同步 |
| 接口变了没人知道 | 每次生成产生版本快照，端点级 diff 一目了然 |
| 调试要在 Postman 里重填环境与参数 | 内置本地工作台：文档、Mock 调试、真实请求、版本管理 |

配置随仓库提交，产物进源码目录，**零部署成本**。

## 安装

```bash
npm i -D fapi-cli
```

要求 Node.js ≥ 20。安装后命令名是 `fapi`（不是 `fapi-cli`）。

## 快速开始

```bash
# 1) 交互式生成 fapi.config.ts（填入你的 Swagger 文档地址）
npx fapi init

# 2) 生成 Service 与 Mock，并创建版本快照
npx fapi gen

# 3) 在 vite.config.ts 启用拦截
#    import { fApiMock } from 'fapi-cli/vite-plugin'
#    plugins: [fApiMock({ open: 'badge', ui: true })]

pnpm dev        # 页面请求 /api/* 返回 Mock（响应头 x-fapi-mock 标识）

# 4) 打开调试工作台（接口文档 / Mock 调试 / 真实请求 / 版本管理）
npx fapi ui     # → http://127.0.0.1:7777
```

生成的产物长这样：

```
src/api/user-center/   # service 函数（按 tag 分文件）+ types.ts（全部 TS 类型）
mocks/user-center/     # 每端点一个 mock 模块（占位符 + seed 确定性渲染）
.fapi/                 # 版本快照 / 生成状态 / mock 开关
```

## CLI 命令

| 命令 | 说明 |
|---|---|
| `fapi init` | 交互式生成 `fapi.config.ts` |
| `fapi gen [project…]` | 生成 service + mock + 版本快照（`--force` 覆盖手改文件、`--dry` 预演） |
| `fapi list` | 项目、端点数与版本状态（`--json`） |
| `fapi diff [project]` | 两版本的端点级变更（`--from` / `--to`） |
| `fapi rollback [project]` | 回滚生成产物到快照（`--to v2`） |
| `fapi doctor` | 配置 / 文档可达性 / 产物一致性体检 |
| `fapi ui` | 启动本地调试工作台 |

## 配置

```ts
// fapi.config.ts
import { defineConfig } from 'fapi-cli/config'

export default defineConfig({
  projects: [
    {
      name: 'user-center',                       // 产物子目录 + 版本命名空间
      source: { type: 'url', url: 'http://gw.example.com/v3/api-docs' },
      // 或本地文档：{ type: 'file', path: './docs/api.yaml' }
      output: { service: 'src/api', mock: 'mocks' },
      request: { client: 'axios', baseURL: '/api', responsePath: 'data' },
      mock: { seedStrategy: 'stable', delay: 120 },
      environments: [                            // 工作台真实请求代理白名单
        { name: 'dev', baseURL: 'http://127.0.0.1:9999' },
      ],
    },
    // …多项目：每个后端服务一个条目，各自独立子目录与版本空间
  ],
  ui: { port: 7777, autoOpen: false },
  history: { keep: 10, gitignore: true },
})
```

支持 Swagger 2.0 / OpenAPI 3.0 / 3.1（3.1 按 2020-12 常用子集），YAML 与 JSON 均可。

## Vite 插件

```ts
// vite.config.ts
import { fApiMock } from 'fapi-cli/vite-plugin'

export default defineConfig({
  plugins: [
    fApiMock({
      open: 'badge',   // 页面右下角角标，点击打开工作台（false 关闭）
      ui: true,        // 随 dev server 同步启动工作台服务（关闭 dev server 时联动关闭）
      onMiss: 'next',  // 未命中 mock 时透传（生产构建零侵入）
    }),
  ],
})
```

- 命中请求返回确定性 Mock（响应头 `x-fapi-mock: <project>@v<N>` 标识），mock 文件热更新即时生效
- 工作台顶栏 Mock 总开关一键切换「Mock / 透传真实服务」

## 调试工作台

`fapi ui`（或随 dev server 自启）后打开 `http://127.0.0.1:7777`，四个工作区，URL 直达任意接口：

```
/:project/docs/:endpointId?       接口文档（参数表 / 响应结构 / Mock 示例）
/:project/mock/:endpointId?       Mock 调试（seed、延迟、状态码控制）
/:project/request/:endpointId?    真实请求（本机代理转发，无跨域）
/:project/versions/:version?      版本管理（diff / 回滚）
```

真实请求页支持**全局认证头**与**发送前脚本**（node vm 沙箱，可修改请求头/参数/请求体，`console.log` 日志随响应回传）；凭据保存在 `.fapi/auth-config.json`，已自动加入 .gitignore。

## 版本管理

- 每次 `fapi gen` 产生版本快照：接口元数据 + 产物文件写入 `.fapi/history/`
- 文档未变化自动跳过；手改过的生成文件自动跳过（`--force` 覆盖）
- `fapi diff` / 工作台版本页查看端点级与字段级变更；`fapi rollback` 一键回滚产物

## License

[MIT](./LICENSE)
