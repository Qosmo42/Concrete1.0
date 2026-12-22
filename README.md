# FinFlow：交互式个人记账与财务可视化看板

> **《web高级编程技术》课程期末项目**  
> **学院**：信息科学与技术学院 · **专业**：软件工程 · **姓名**：代光金 · **学号**：2026112011095  
> **公网在线演示（HTTPS）**：https://karucko-lgtm.github.io/finflow/  
> **GitHub 源码仓库与 CI/CD**：https://github.com/karucko-lgtm/finflow

FinFlow 是一款基于 **React 18 + TypeScript + Vite** 构建、采用 **Bento Grid（便当盒模块化）** 视觉风格的交互式个人记账与财务可视化看板，搭配 **Node.js + Express + SQLite** 轻量后端实现完整的鉴权、记账、预算预警、多维统计与安全导出闭环，完整覆盖课程讲授的 11 项前端核心知识点。

## 核心亮点

- **Bento Grid 12 列响应式布局**：支持桌面端（12 列）、平板端（6 列）、移动端（1 列 + 底部 Tab 栏）自适应重排；基于 CSS 变量实现浅色 / 深色 / 跟随系统零刷新换肤，图表配色同步联动。
- **金额精度零误差**：全链路以整数“分”（`amount_cents`）存储与计算，展示层通过 `Intl.NumberFormat` + `tabular-nums` 等宽数字排版渲染，彻底规避浮点误差。
- **多维交互可视化**：按需引入 ECharts 6，封装 `useECharts` 自定义 Hook（`ResizeObserver` 自适应重绘 + 主题自动同步 + 防内存泄漏）；支持近 6 月收支趋势图、点击联动跳转的分类环形图、星期消费分布与年度消费热力图。
- **5,000 条流水虚拟滚动压测**：内置「性能压测模式」，一键切换普通全量渲染（5,000 DOM 节点，436.8 ms）与 `@tanstack/react-virtual` 虚拟滚动（18 DOM 节点，21.0 ms，渲染提速 **20.8×**）。
- **全链路安全防护与 0 漏洞依赖**：覆盖 XSS 防护（React 自动转义 + Helmet CSP）、CSV 公式注入转义、JWT + 越权隔离（IDOR）、参数化 SQL 防注入、登录接口限流防爆破，前后端生产依赖 `npm audit` 均为 **0 漏洞**。
- **工程化与自动化部署**：TypeScript 严格模式 + ESLint + Prettier + Husky + Commitlint + Vitest（38 项自动化测试）+ GitHub Actions + Vercel + Render + Docker 一体化镜像。

## 界面预览

| 浅色模式总览（Bento Grid） | 深色模式总览（CSS 变量联动） |
| :---: | :---: |
| ![浅色模式总览](./docs/screenshots/02-dashboard-light.png) | ![深色模式总览](./docs/screenshots/03-dashboard-dark.png) |

| 5,000 条虚拟滚动压测对比 | 深度报表与年度消费热力图 |
| :---: | :---: |
| ![虚拟滚动压测](./docs/screenshots/06-transactions-stress-virtual.png) | ![深度报表](./docs/screenshots/08-analytics.png) |

## 快速启动

> 环境要求：Node.js ≥ 22.5（内置 `node:sqlite`，零 C++ 原生编译依赖）

```bash
# 1. 安装前后端依赖
npm run install:all

# 2. 开发模式（分别在两个终端运行）
npm run dev:server   # 后端 API：http://localhost:3000（自动建表并写入演示数据）
npm run dev:client   # 前端 Vite：http://localhost:5173（自动代理 /api）

# 3. 或一键构建后由后端单端口直接运行生产版
npm run build
npm start            # 访问 http://localhost:3000
```

- **演示账号**：登录页点击「**一键体验演示账号**」，或使用 `demo` / `demo123456` 登录（内置近 6 个月约 150 条逼真流水与分类预算）。

## 常用质量与验证命令

```bash
npm run lint         # 前后端 ESLint 检查（0 error 0 warning）
npm run typecheck    # TypeScript 严格模式静态检查
npm run test         # 前后端 Vitest 单元测试 + 14 项安全专项测试（共 38 项）
npm run analyze      # Vite 生产分包构建并输出 client/dist/stats.html 体积树状图
npm run check        # 串行执行 lint → typecheck → test → build 全套门禁
```

## 目录结构

```text
finflow/
├── .github/workflows/ci.yml        # GitHub Actions 自动化质量门禁
├── .husky/                         # pre-commit 与 commit-msg 提交钩子
├── client/                         # React 18 + TypeScript + Vite 前端工程
│   ├── src/
│   │   ├── api/                    # Axios 实例、Bearer/401 拦截器与业务接口
│   │   ├── components/
│   │   │   ├── ui/                 # 无状态基础件（Button, Card, Modal, Field, Skeleton）
│   │   │   └── business/           # 业务与图表件（TrendChart, CategoryDonut, HeatmapChart 等）
│   │   ├── hooks/                  # useDebounce, useTheme, useECharts, useMediaQuery, queries
│   │   ├── layouts/                # AppLayout 导航框架与 ProtectedRoute 路由守卫
│   │   ├── pages/                  # Auth, Dashboard, Transactions, Budgets, Analytics, Settings
│   │   ├── router/                 # 嵌套路由与 React.lazy 路由级懒加载
│   │   ├── stores/                 # Zustand（authStore, uiStore + persist）
│   │   ├── styles/                 # CSS 变量双主题与 Bento 工具类
│   │   └── utils/                  # 金额精度、CSV 防注入转义、预算预警、压测生成与单测
│   ├── vercel.json                 # Vercel SPA 重写与安全响应头配置
│   └── vite.config.ts              # 手动分包与体积分析配置
├── server/                         # Express + SQLite 轻量后端
│   ├── src/
│   │   ├── db/                     # 建表语句与 initDbAndSeed 自动预置演示数据
│   │   ├── middleware/             # JWT 鉴权、Zod 校验与统一错误处理
│   │   └── routes/                 # auth, transactions, budgets, categories, analytics, export
│   └── tests/                      # 业务接口测试（13 项）与安全专项测试（14 项）
├── docs/                           # 配套设计、安全性能与部署文档及实机截图
├── Dockerfile / docker-compose.yml # 单机容器化部署配置
└── render.yaml                     # Render 后端自动化部署蓝图
```

## 配套文档索引

- [项目设计说明书](./docs/项目设计说明书.md)（架构、Bento 规范、11 大课堂知识点映射、API 与数据库设计）
- [安全测试与性能优化报告](./docs/安全测试与性能优化报告.md)（5 项安全验收矩阵、依赖漏洞清零、分包体积与 5,000 条压测实测数据）
- [部署上线指南](./docs/部署上线指南.md)（GitHub Actions + Vercel + Render 自动化上线与 Docker 备选方案）
