<p align="center">
  <img src="plugin/assets/logo.svg" width="96" height="96" alt="Antigravity Theme Studio Logo" />
</p>

<h1 align="center">Antigravity Theme Studio</h1>

<p align="center">
  <strong>Antigravity 可视化主题与壁纸工作室插件</strong><br />
  零 Token 消耗的 MCP App 界面 &middot; WCAG AA 护眼配色 &middot; 6 种纯 SVG/CSS 光效动画 &middot; 零运行时依赖
</p>

<p align="center">
  <a href="README.md">English</a> | <strong>简体中文</strong>
</p>

---

## 项目简介

**Antigravity Theme Studio** 是一款面向 Antigravity 的开源主题与壁纸可视化工作室插件。无需消耗大模型 Token，也无需手动编辑 JSON 或 SVG，即可在 Antigravity 内部直接设计、实时预览并管理个性化主题与动态壁纸。

基于 **MCP Apps** 架构（`@modelcontextprotocol/ext-apps`），Theme Studio 可从 Antigravity 左侧 **Sidebar（侧边栏）** 或右侧边栏 **`+`** 菜单一键打开，提供高保真的首页与对话界面实时预览，并将经过严格校验的主题方案直接写入插件目录。

## 效果预览

| 深色模式 · 夏夜微光（首页预览与壁纸滤镜） | 深色模式 · 对话预览与 WCAG AA 实时对比度体检 |
| :---: | :---: |
| ![夏夜微光首页与壁纸滤镜](docs/images/studio-firefly-home.png) | ![夏夜微光对话预览与 WCAG AA 审计](docs/images/studio-firefly-chat-palette.png) |
| **浅色模式 · 晴空溪畔（首页预览与 6 种纯 SVG/CSS 光效）** | **浅色模式 · 对话预览与 18 项 Prism 代码语法高亮** |
| ![晴空溪畔首页与 6 种光影特效](docs/images/studio-clear-stream-home-effects.png) | ![晴空溪畔对话预览与代码高亮](docs/images/studio-clear-stream-chat-syntax.png) |

## 核心特性

- **零 Token 消耗的 MCP App 界面**：主题列表加载、编辑、保存、复制、重置内置主题以及 JSON 导入导出全部通过仅限 App 调用的 MCP 工具（`visibility: ["app"]`）在界面与本地 Node.js 服务之间直接通信，完全不触发大模型调用。
- **内置两套护眼精品预设**：
  - **夏夜微光 · Firefly Night**（深色模式）：低眩光深石板暗色基底（`#0B1215`），搭配暖琥珀萤火（`#F6D365`）与薄荷青光（`#9EF0B8`）。
  - **晴空溪畔 · Clear Stream**（浅色模式）：柔和通透的日间浅蓝基底（`#F3F8FB`），搭配清泉青蓝语法高亮与夏日微风飘叶光效。
- **6 种纯 SVG/CSS 轻量光效动画**：
  - 支持 `无特效 (None)`、`萤火流光 (Fireflies)`、`夏日微风 (Summer Breeze)`、`轻雪纷飞 (Snowfall)`、`星海微尘 (Starlight)` 与 `落樱缤纷 (Sakura)`
  - 支持自由调节 **光效强度**（`low` / `medium` / `high`）、**动画速度**（`slow` / `normal` / `fast`）以及自定义 **主光色**
  - 纯 `<linearGradient>` / `<radialGradient>` 渐变与 CSS `@keyframes` 实现，**严禁 `<feGaussianBlur>` 高耗滤镜**，并完整支持 `@media (prefers-reduced-motion: reduce)` 减少动态效果偏好
- **自定义壁纸与智能画布压缩**：
  - 分别定制 **`Home（首页）`**、**`Chat（对话背景）`** 与 **`Chat Column（对话栏前景光效）`** 三个视觉层
  - 实时调节 **不透明度**、**亮度**、**对比度**、**饱和度** 及 **渲染模式**（`auto` / `pixelated`）
  - 浏览器端 Canvas 自动分级压缩，确保内嵌光效的混合 SVG 壁纸严格低于 `512 KiB`，独立位图壁纸严格低于 `4 MiB`
- **WCAG AA 护眼配色提取与一键修复**：
  - 支持 **从壁纸一键提取护眼配色**（基于中位切分法量化主色，自动生成低眩光深/浅色种子与 18 项 Prism 语法配色）
  - 实时运行 **WCAG 2.1 AA 对比度体检**（正文与主按钮 `>= 4.5:1`，强调色、链接、状态色与代码注释 `>= 3.0:1`，完整计算半透明卡片叠加后的真实对比度）
  - 一键 **自动修复对比度**：在 HSL 空间保持色相与视觉舒适度，柔和微调明度直至全部通过体检
- **最多 32 套预设与便携 JSON 分享**：
  - 支持新建、复制、重命名、删除及随时恢复内置预设
  - 支持将主题与壁纸资源打包导出为单个 `.json` 文件，或一键导入他人分享的主题包
- **零运行时依赖**：
  - 构建产物为单文件 MCP 服务端（`plugin/dist/server.mjs`）与单文件 HTML 应用（`plugin/dist/app.html`），安装目录无需携带 `node_modules`。

---

## 快速安装

### 环境要求

- **Node.js >= 18**
- **pnpm >= 9**（推荐用于源码构建，也可使用 `npm`）
- Windows、macOS 或 Linux 平台上的 **Antigravity**

### 方式一：下载 Release 免编译安装包（推荐，零构建）

前往 [GitHub Releases](https://github.com/lenkel/antigravity-theme-studio/releases) 页面下载最新的 `antigravity-theme-studio-v1.0.0.zip`，解压后直接运行安装脚本（仅需本机装有 **Node.js >= 18**，无需 `pnpm` 或任何编译步骤）：

- **Windows（PowerShell）**：
  ```powershell
  .\scripts\install.ps1
  ```
- **macOS / Linux（Bash）**：
  ```bash
  chmod +x scripts/install.sh
  ./scripts/install.sh
  ```

### 方式二：从源码克隆构建

#### Windows（PowerShell）

```powershell
git clone https://github.com/lenkel/antigravity-theme-studio.git
cd antigravity-theme-studio
pnpm install
.\scripts\install.ps1 --build
```

#### macOS / Linux（Bash）

```bash
git clone https://github.com/lenkel/antigravity-theme-studio.git
cd antigravity-theme-studio
pnpm install
chmod +x scripts/install.sh
./scripts/install.sh --build
```

### 跨平台安装脚本选项

`install.ps1` 与 `install.sh` 均直接调用 `scripts/install.mjs`，支持以下参数：

```bash
# 将已构建好的插件安装至 ~/.gemini/config/plugins/theme-studio
pnpm install:plugin

# 一键构建并安装
node scripts/install.mjs --build

# 安全升级模式（默认）：更新清单、dist/、builtins/ 与内置资源，
# 自动保留已修改的内置主题以及所有用户自建主题与自定义壁纸
node scripts/install.mjs

# 强制覆盖内置主题 JSON（用户自建主题与自定义壁纸依然完全保留）
node scripts/install.mjs --force

# 安装到指定插件目录
node scripts/install.mjs --target=/path/to/plugins/theme-studio

# 卸载插件
node scripts/install.mjs --uninstall
```

### 手动安装

1. 执行 `pnpm install && pnpm build`。
2. 将 `plugin/` 目录中的内容复制到 `~/.gemini/config/plugins/theme-studio/`（Windows 路径为 `%USERPROFILE%\.gemini\config\plugins\theme-studio\`）。
3. 确认目标目录结构如下：
   ```text
   ~/.gemini/config/plugins/theme-studio/
   ├── plugin.json
   ├── mcp_config.json
   ├── dist/
   │   ├── server.mjs
   │   └── app.html
   ├── assets/
   ├── builtins/
   └── themes/
   ```

Antigravity 会自动发现 `~/.gemini/config/plugins/` 下的插件，无需额外注册。如果您是从旧版本升级且服务已在运行，请在 **Settings > MCP Servers** 中点击 **Refresh（刷新）** 以加载最新的 `server.mjs`。

---

## 使用指南

### 1. 打开 Theme Studio

可通过以下三种方式打开 Theme Studio：

- **左侧边栏全屏模式（推荐）**：点击 Antigravity 左侧 **Sidebar** 中的 **Theme Studio**，体验双栏工作室布局（左侧实时预览，右侧四大功能面板）。
- **右侧辅助面板**：点击侧边栏的 **`+`** 菜单并选择 **Theme Studio**，在对话旁以紧凑纵栏模式随时调色。
- **对话快捷提示词**：直接点击插件推荐提示词，让助手为您打开指定预设。

### 2. 自定义与保存

1. 在顶部 **预设栏** 中选择预设，或点击 **`+ 新建`** / **`复制`**。
2. **壁纸与滤镜**：切换 `首页` / `对话背景` / `对话栏前景`，拖入 `PNG` / `JPG` / `WebP` 图片，调节不透明度、亮度、对比度与饱和度。
3. **光效动画**：在 6 种纯 SVG/CSS 光效中选择心仪效果，调节强度、速度与自定义光效色。
4. **护眼配色**：点击 **从壁纸提取护眼配色**，按需微调玻璃透明度与发光色，查看实时 **WCAG AA 对比度体检** 并可一键自动修复。
5. **代码语法高亮**：精细定制全部 18 项 Prism 语法高亮配色，右侧实时预览代码块效果。
6. 点击 **保存**：服务端会自动完成安全校验、原子写入以及孤立自定义资源的清理。

### 3. 应用与实时热重载

1. 打开 Antigravity 的 **Settings > Appearance > Preset（设置 > 外观 > 预设）**。
2. 选中您保存的主题预设，点击一次 **Apply（应用）**。
3. 首次应用之后，后续在 Theme Studio 中对当前主题所做的修改只要点击保存，即可 **自动热重载生效**，无需反复重新应用！

---

## 平台限制与安全架构

### 平台配额限制

| 资源类型 | 平台硬限制 | Theme Studio 处理策略 |
| :--- | :--- | :--- |
| 单插件主题预设数量 | **32** 套 | 新建、复制与导入均严格校验，顶部实时显示 `N/32` |
| 单个主题 JSON 体积 | **64 KiB** | 写入前按 UTF-8 字节长度严格校验 |
| SVG 壁纸 / 混合动态 SVG | **512 KiB** | 前端画布自动压缩至 `<= 460 KiB` 安全余量，服务端拦截超限文件 |
| 位图壁纸（`webp`/`png`/`jpg`） | **4 MiB** | 前端画布自动控制至 `<= 3.8 MiB` 安全余量，服务端拦截超限文件 |
| MCP App HTML 资源 | **10 MiB** | 单文件构建产物远低于此上限 |

### 安全与稳定性设计

- **严格路径沙箱（Path Jail）**：所有文件读写均经 `resolveSafePath` 校验，彻底拦截 `..` 路径穿越、绝对路径、Windows 盘符、空字节以及指向沙箱外部的符号链接。
- **SVG 安全校验器**：强制检查 `<svg xmlns="http://www.w3.org/2000/svg">` 根节点，拒绝 `<!DOCTYPE`、`<!ENTITY`、`<script>`、内联事件处理器（`on*`）以及高开销的 `<feGaussianBlur>`。
- **原子写入与孤立资源回收（GC）**：文件先写入同目录临时文件再原子重命名；保存或删除主题后自动清理未被任何主题引用的 `assets/custom-*` 文件，绝不误删内置资源。
- **内置名称冲突保护**：禁止覆盖 Antigravity 内置主题保留名（如 `Default`、`Dracula`、`Tokyo Night`、`Solarized Dark` 等）。
- **服务端状态持久化**：由于沙箱化的 MCP App iframe 不保留浏览器本地存储，工作室元数据持久保存于 `${PLUGIN_DATA}/studio-state.json`。

### 目录结构

```text
antigravity-theme-studio/
├── plugin/                     # 可直接部署的 Antigravity 插件目录
│   ├── plugin.json             # 插件清单
│   ├── mcp_config.json         # MCP 服务配置（使用 ${PLUGIN_ROOT} 与 ${PLUGIN_DATA}）
│   ├── assets/                 # 图标与内置 SVG 壁纸
│   ├── builtins/               # 内置主题与资源的原始快照（用于一键重置）
│   ├── themes/                 # 默认内置主题 JSON
│   └── dist/                   # 构建产物（server.mjs + app.html，已加入 .gitignore）
├── scripts/
│   ├── build-server.mjs        # esbuild 零依赖服务端打包脚本
│   ├── install.mjs             # 跨平台安全升级安装脚本
│   ├── install.ps1             # Windows PowerShell 封装脚本
│   └── install.sh              # macOS / Linux Bash 封装脚本
├── src/
│   ├── shared/                 # 共享类型、常量、WCAG 色彩引擎、SVG 光效引擎与校验器
│   ├── server/                 # Node.js MCP 服务端、路径沙箱存储层与内置恢复模块
│   └── ui/                     # React 19 MCP App 工作室界面、Canvas 图像处理与双语支持
└── tests/                      # Vitest 单元测试与集成测试
```

---

## 开发与贡献

### 常用命令

```bash
# 安装依赖
pnpm install

# TypeScript 类型检查
pnpm typecheck

# 运行全部测试（色彩引擎、光效生成、校验器与 MCP 服务端存储测试）
pnpm test

# 构建生产版 MCP App HTML 与单文件 MCP 服务端
pnpm build

# 安装到本地 ~/.gemini/config/plugins/theme-studio
pnpm install:plugin
```

### UI 快速热迭代（`THEME_STUDIO_APP_HTML`）

开发界面时无需反复重启 MCP 服务：

1. 将环境变量 `THEME_STUDIO_APP_HTML` 指向您本地构建出的 `plugin/dist/app.html` 绝对路径（开发期间可在本地 `mcp_config.json` 的 `env` 中临时配置）。
2. 修改 UI 后运行 `pnpm build:ui`（或运行 `pnpm dev:ui` 在普通浏览器中以内置示例数据独立预览）。
3. 在 Antigravity 中关闭并重新打开 **Theme Studio** 视图，服务端会自动读取最新 HTML。

### 参与贡献

欢迎提交 Issue 与 Pull Request，分享您的新光效动画、护眼配色方案或体验改进！

1. Fork 本仓库并创建功能分支。
2. 提交前请确保 `pnpm typecheck`、`pnpm test` 和 `pnpm build` 全部通过。
3. 发起 Pull Request 并简述您的改动内容。

---

## 开源协议

本项目基于 **[GNU General Public License v3.0 (GPL-3.0)](LICENSE)** 开源 &copy; 2026 [lenkel](https://github.com/lenkel)。

您可以依据 GPL-3.0 协议自由使用、学习、分享与修改本项目；若对外分发修改版本或衍生作品，须同样采用 GPL-3.0 协议并公开对应源代码。
