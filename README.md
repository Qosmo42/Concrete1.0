<div align="center">

<img src="assets/logo.png" alt="Antigravity Pixel Office Logo" width="88" height="88" />

# Antigravity Pixel Office

**像 Antigravity 原生长出来的「像素公司灵动岛」——把多 Agent 协作实时变成一座活在桌面的 2.5D 开罗风科技工作室**

**⚡ 打开 Antigravity 自动置顶弹出 · 关闭 Antigravity 同步瞬间退出 · 0 残留进程 · 0 额外 Token**

[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b.svg?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-22c55e.svg?style=flat-square)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-38bdf8.svg?style=flat-square)](#1-与-antigravity-同启同退的无边框悬浮小窗)
[![Tokens](https://img.shields.io/badge/Extra%20Tokens-0-a855f7.svg?style=flat-square)](#4-零阻塞--零额外-token--录屏友好)

<br />

<img src="assets/screenshots/antigravity-hero.jpg" alt="Antigravity 默认开启效果：顶部正中央无边框圆角像素公司悬浮小窗" width="880" />

<sub>▲ <b>Antigravity 默认开启效果</b>：启动 Antigravity 即自动悬浮在顶部正中，无标题栏、无边框、不占任务栏图标；关闭 Antigravity 自动随主程序退出，宛如原生组件</sub>

</div>

---

## ✨ 眼见为实：干活火力全开，摸鱼细节拉满

<div align="center">
  <img src="assets/screenshots/office-working.png" alt="全员开工实拍：Orchestrator + Subagents + Swarm 并行冲刺" width="880" />
  <br />
  <sub>▲ <b>多 Agent 满负荷开工</b>：研发经理玻璃间派单、执行助手白板 2x 接力、全栈 / 设计 / 资料 / 测试 / 进度管家同屏冲刺，实时展示 Token 与 93% 金色缓存命中</sub>
</div>

<br />

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/widget-hud.jpg" alt="无边框置顶悬浮小窗与实时 Token 监控" />
      <br />
      <sub><b>鼠标移入呼出极简控制栏</b>：点左上角绿点缩成公司图标、一键吸附顶中/右上、切换当前/多会话平层、实时 Token 与金色高缓存条</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/office-lounge.jpg" alt="极简纯享无边框画布与彩蛋派对" />
      <br />
      <sub><b>鼠标移开秒变极简纯享画布</b>：工具栏与数据条自动隐身，Dropout Bear 带动黑胶角 Lo-Fi 霓虹派对</sub>
    </td>
  </tr>
</table>

<details>
<summary>🌇 点击查看：夕阳窗景与彩蛋互动实拍</summary>
<br />
<div align="center">
  <img src="assets/screenshots/office-sunset.png" alt="夕阳窗景与 Dropout Bear 互动" width="820" />
</div>
</details>

---

## 🚀 核心亮点

### 1. 与 Antigravity 同启同退的无边框悬浮小窗
安装一次，之后全程无感伴生——完全不需要每次手动敲命令启动：
- **开软件即自启**：打开 Antigravity 时，像素办公室**自动弹出并置顶吸附在屏幕顶部正中**（鼠标移开自动隐藏顶栏与底栏，悬停呼出拖拽条、右下角缩放与快捷按钮）。
- **一键缩成悬浮公司图标**：在其他页面嫌小窗占地方？**点击左上角小绿点**即可缩成一枚 `58×58` 圆角公司图标贴边收纳（周围区域透明不挡点击、右上角状态灯实时指示干活/待命/告警、缩小期间暂停画布几乎零占用、支持按住任意拖动），**再点一下原位展开**。
- **关软件即同退**：退出 Antigravity 或关闭插件时，内核级父进程看门狗会**瞬间同步关闭悬浮小窗**，绝不留下任何后台僵尸进程。
- **双平台原生级体验**：
  - **Windows**：零依赖 Win32 原生无边框圆角裁切 + 120Hz 丝滑拖拽缩放，自动规避浏览器重启动与首次同步弹窗打扰。
  - **macOS**：内置零依赖原生 Swift `NSPanel + WKWebView`（首次自动本机编译缓存，免签名弹窗，支持全屏桌面悬浮）；无 `swiftc` 的 Mac / Linux 自动无感降级。
- **同时保留原生侧边栏**：Antigravity 右侧辅助栏可随时打开完整视图，顶栏点击 `🪟` 一键呼出或收起悬浮小窗（若只想用侧边栏不自动弹小窗，设置环境变量 `PIXEL_OFFICE_NO_WIDGET=1` 即可）。

### 2. 单 Agent 丝滑轮岗 × 多 Agent 全自动映射
无需任何配置，插件自动识别 Antigravity 当前正在运行的协作方式：
- **单 Agent 专家接力轮岗**：日常只跑 1 个主 Agent 时，工位依然严格只坐 1 个人（绝不虚报人数），但会按当前任务自动由对应专家接力上岗（查源码→资料员、改样式/审图→设计师、写代码→全栈开发、跑测试→测试员、更新清单→进度管家、报错或拍板→研发经理），内置防抖与面对面交接台词、飞任务单动画，告别“研发经理一个人包圆”。
- **`Orchestrator` 双模型接力**：玻璃间黑西装「研发经理」与白板黄背心「执行助手」实时交接蓝图、2x 速通落地。
- **`Subagents` 子任务派单**：调用子 Agent 时飞出任务单与纸飞机，对应岗位的像素员工立刻坐回工位开干。
- **`/swarm` 团队群聊**：自动同步花名册成员、`@mention` 面对面气泡对话与进度管家巡场。

### 3. 严格 1:1 真实干活人数 × 7 人灵魂摸鱼生态
拒绝“假装很忙”的演出动画：**Antigravity 里实际有几个 Agent 在运行，办公室就严格只有那几位员工坐工位干活**。没活干的同事会立刻离座，去吧台冲双倍浓缩、书架翻书、机房撸猫、沙发吐槽或去黑胶角戴耳机听歌。

| 角色 | 岗位定位 | 干活触发场景 | 摸鱼 / 彩蛋演出 |
| :--- | :--- | :--- | :--- |
| **研发经理** | 主控大脑 / Orchestrator | 统筹决策、拆解任务、派发子 Agent | 暖橙沙发放松吐槽 |
| **执行助手** | 双模型加速 Executor | 白板推演、快速落地与执行命令 | 咖啡吧台手冲意式浓缩 |
| **全栈开发** | 核心编码与构建 | 编写业务代码、跑构建脚本、后端服务 | 吧台端咖啡啜饮 |
| **设计师** | UI / 视觉与生图 | 修改样式界面、审图、调用生图工具 | 黑胶角戴耳机听 Lo-Fi |
| **资料员** | 源码检索与调研 | 翻阅源码、文档检索、联网搜索 | 书架捧书翻页 |
| **测试员** | QA 与浏览器验收 | 跑测试、Lint、浏览器自动化验收 | 机房伸手撸胖橘猫 |
| **进度管家** | 看板与流程编排 | 更新任务清单、规划方案、Swarm 巡场 | 沙发靠抱枕摸鱼 |
| **Dropout Bear** | 工作室吉祥物 | 全程自由巡场打气 | 靠近设计师开霓虹派对 · 连点 5 下洒彩带 |
| **机房橘猫** | 机房守护神 | 趴在主机顶实时感应缓存命中率 | 缓存 ≥90% 化身招财猫 · 偶尔跳键盘踩代码 |

### 4. 零阻塞 · 零额外 Token · 录屏友好
- **0 额外 Token**：100% 本地只读增量监听 `transcript.jsonl` 与 `swarm/`，绝不拦截模型请求、绝不消耗任何对话额度，隐藏窗口或缩成公司图标后自动暂停画布渲染。
- **实时遥测与双视角模式**：底部实时展示输入/输出 Token 与缓存省量（≥90% 亮起金色高缓存条）；顶栏极简清爽，自动紧跟当前活跃会话，并支持一键切换**「当前会话」**与**「多会话平层」**总览。
- **实用小开关**：一键录屏隐私脱敏（隐藏文件名与思考过程）、自动/白天/夕阳/深夜四档窗景切换、点击员工查看档案并直跳对应子对话或代码文件。

---

## ⚡ 30 秒快速安装

**环境要求**：Node.js `>= 20`（零外部运行时依赖，克隆即装）

```bash
# 1. 克隆仓库
git clone https://github.com/xiao346/antigravity-pixel-office.git
cd antigravity-pixel-office

# 2. 构建并一键安装到 Antigravity 本地插件目录 (~/.gemini/config/plugins/antigravity-pixel-office)
npm run install:plugin
```

安装完成后，**重启 Antigravity**（或在插件管理页启用 **Pixel Office**），以后每次打开 Antigravity 都会自动在顶部弹出无边框像素办公室，关闭软件自动同步退出！

### 更多启动方式

```bash
# 单独启动桌面置顶悬浮小窗（不依赖侧边栏）
npm run widget          # 吸附屏幕正上方
npm run widget:right    # 吸附屏幕右上角

# 启动本地独立网页预览（浏览器访问 http://127.0.0.1:4173/）
npm run dev
```

---

## 🗂️ 项目结构

```text
antigravity-pixel-office/
├── packages/
│   ├── core/       # 本地只读日志发现、O(delta) 增量解析、毫秒级文件监听
│   ├── web/        # 2.5D 等距像素渲染引擎、A* 寻路、家具绘制与员工社交导演
│   ├── widget/     # Windows 原生无边框桥接 + macOS 原生 Swift 悬浮窗外壳
│   ├── plugin/     # Antigravity Sidecar 后端与一键打包安装器
│   └── server/     # 零依赖独立本地预览服务（SSE 实时推送）
├── themes/
│   └── kairosoft-retro/  # 复古开罗风像素角色、家具与窗景主题包（CC0）
├── assets/         # 插件图标与展示截图
└── tools/          # 像素精灵提取与窗景生成工具脚本
```

---

## 📄 开源协议

本项目基于 [MIT License](LICENSE) 开源，内置复古开罗风像素素材包（`themes/kairosoft-retro/`）采用 CC0-1.0 协议，欢迎自由二次创作与自定义办公室主题！
