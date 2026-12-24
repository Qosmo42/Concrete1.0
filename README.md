# Aurora Harbor（极光港湾）

一个简洁、**无状态、纯本地可运行**的 Cloudflare Pages 边缘应用可视化编排工作台（仅供个人学习 React + Hono 全栈架构、Cloudflare API 编排与安全防护实践）。通过在本地运行并填写你自己的临时 API Token，即可通过三步可视化向导自动完成上游边缘应用（[cmliu/edgetunnel](https://github.com/cmliu/edgetunnel) 原版入口）的 Pages Direct Upload 部署、KV 存储绑定、自定义域名与 DNS 解析配置、默认开启 ECH 以及连通性诊断。

> **⚠️ 重要合规提示**：本项目**仅限个人本地（`127.0.0.1`）运行、学习研究及私有环境实验**。请勿将本项目部署为面向公众的公共代理/VPN 服务或在线收集他人 Cloudflare API Token 的第三方站点，使用时请严格遵守 [Cloudflare Self-Serve Subscription Agreement](https://www.cloudflare.com/terms/)（包括第 2.2.1(j) 条）及相关法律法规。

## 核心特性

1. **轻量架构，按需加载**
   - 控制台本身不内嵌上游大型脚本（构建产物 `_worker.js` 仅约 76 KB），在发起部署时按需从本地缓存或上游仓库拉取原版代码并通过 Cloudflare Pages Direct Upload API 上传。
2. **用完即弃，零服务端存储**
   - 无数据库、无账号系统，API Token 仅在单次请求内存中流转；部署结果（不含 Token）保存在浏览器本地 `localStorage`。
3. **三步极简可视化向导**
   - **第 1 步（获取授权码）**：内置 Cloudflare 官方 `permissionGroupKeys` 预填链接，自动勾选 `Pages / KV / Zone / DNS` 权限；支持「已有部署免授权恢复配置」。
   - **第 2 步（一键部署）**：自动创建/复用 KV 命名空间并注入环境变量；填写自有域名后，会自动等待新域名 SSL 证书签发激活再跳转下一步。
   - **第 3 步（配置与导入）**：提供桌面/移动端配置链接与二维码导出、实时状态诊断与网络连通性检测。
4. **全自动域名与 ECH 同步**
   - 自动匹配或新建 Cloudflare Zone、更新 CNAME 解析，兼容常见免费二级域名自动拼接 `node.` 子域；
   - 部署或绑定新域名后自动同步更新 KV `config.json` 中的 `HOST` / `HOSTS` 与默认 ECH 参数。

## 快速开始

> 运行环境要求：**Node.js >= 20**（推荐 Node.js 22+）

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/GaryLee1314/aurora-harbor.git
cd aurora-harbor
npm install

# 2. 一键启动前后端开发服务
npm run dev
```

启动后访问前端开发地址：`http://127.0.0.1:5173`（后端 API 运行在 `http://127.0.0.1:8787`）。

### 网络无法直连 GitHub 时的离线缓存

构建产物本身**不内嵌**上游源码文件，部署实例时按需加载。Cloudflare 云端运行时会自动实时拉取；如果本地 Node.js 运行且无法直连 GitHub，可提前运行 `npm run prepare:template` 将官方 [`_worker.js`](https://raw.githubusercontent.com/cmliu/edgetunnel/main/_worker.js) 缓存到本地：

- 默认缓存路径：`upstream/_worker.js`
- 或通过环境变量指定路径：`UPSTREAM_WORKER_PATH=/path/to/_worker.js`

如需强制更新本地缓存，运行：

```bash
npm run prepare:template:refresh
```

## 运行与私有部署方式

### 方式一：本地运行（最推荐 — 凭证永不离开本机，完整支持测速）

开发模式见上方「快速开始」（访问 `http://127.0.0.1:5173`）；如需本地生产构建后运行：

```bash
npm run build
npm start
```

支持通过环境变量自定义监听地址与端口：

```bash
PORT=8787 HOST=127.0.0.1 npm start
```

### 方式二：自有容器 / 私有 Cloudflare 边缘环境实验

如需在个人私有的 Cloudflare 静态托管或 Workers 环境（[wrangler.jsonc](wrangler.jsonc) 与 [src/server/worker.ts](src/server/worker.ts)）下验证无服务器构建：

- **构建命令**：`npm run build:pages`
- **构建输出目录**：`dist/client`（包含 `_routes.json`，静态资源直接直出不占用 Worker 请求配额）

> 说明：仅限个人私有账号下测试学习，请勿对外公开托管运营；服务端原始 TCP/TLS 连通性测速仅在本地 Node.js 模式下可用。

#### 可选：入口引导开关（默认关闭）

开源版本默认直接进入主界面；如在私有演示环境需要启用 X 关注/帖子格式核验引导，可在构建环境变量中设置（留空或设为 `off` 则保持关闭）：

- `VITE_GATE_HANDLE`：作者 X 用户名（例如 `author_handle`）
- `VITE_GATE_POST_ID`：限定允许通过的帖子数字 ID，多个用英文逗号分隔（可选）

## 项目结构

```text
├── scripts/
│   ├── dev.mjs                 # 开发期并发启动前后端
│   └── prepare-template.mjs    # 本地可选拉取并缓存上游 _worker.js
├── src/
│   ├── client/                 # React 19 + Tailwind CSS v4 前端向导
│   │   ├── components/         # 三步交互组件与离线二维码弹窗
│   │   └── lib/api.ts          # 前端 API 与预填授权 URL 构造
│   └── server/                 # Hono 全栈后端
│       ├── app.ts              # 无状态 REST API 路由
│       ├── cloudflare.ts       # Pages Direct Upload / KV / Zone / DNS 编排
│       ├── subscription.ts     # 端点列表与多格式配置生成
│       ├── tester.ts           # 分批并发连通性探测
│       ├── security.ts         # SSRF 防护、DNS 校验与基础限流模块
│       ├── dev.ts              # Node.js 启动与静态资源托管入口
│       └── worker.ts           # Cloudflare Workers / Pages 边缘入口
├── LICENSE
├── package.json
├── vite.config.ts
└── wrangler.jsonc
```

## 安全机制与免责声明

- **无状态与权限最小化**：本工具仅作为 Cloudflare 官方 API 的本地可视化自动化客户端，所有资源均部署在操作者自己的 Cloudflare 账号下；程序无数据库、不持久化任何 API Token，操作完成后可在 Cloudflare 后台随时吊销临时 Token。
- **公网部署防护**：后端内置公网 IP/端口白名单与 DNS Rebinding 拦截（防 SSRF）、接口速率限制以及默认同源 CORS 收敛（如需跨域，可配置环境变量 `ALLOWED_ORIGINS=https://example.com`）。
- **开源协议与合规声明**：本项目基于 [MIT License](LICENSE) 开源，仅作技术学习与研究用途，不提供任何商业或公共代理服务；使用者应自行承担因违规部署或违反第三方服务条款（如 Cloudflare Terms of Service 第 2.2.1(j) 条）产生的一切后果。
