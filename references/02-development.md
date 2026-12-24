# Stage 2 开发手册（多子代理并行）

目标：把确认后的选题做成一个**本机可运行、每个功能都真实计算、截图好看、代码量够**的软件。形态优先选“本地 Web 管理台”：React 单页应用 + Node 服务端 + 内置 SQLite，浏览器访问。它最利于出截图，也最容易自然写到 4000~7000 行。

> **跨 agent 说明**：文中“主代理 / lead”指当前会话的主 agent，“子代理”按当前 agent 的并行能力落地——Claude Code 用 Task/Agent 工具、Codex 用子代理（如可用）、DeepSeek Harness 用 `subagent`（完成后 `send_message` 给 lead）；没有子代理能力就按分工表顺序自己实现。工具路径里的 `<SKILL>` 指技能安装目录。新项目先确保 Stage 0 的 `ensure_env.py` 已跑过，Node 与依赖都在位。

## 一、默认技术栈（已验证）

| 层 | 选型 | 备注 |
| --- | --- | --- |
| 前端 | React 18 + Vite 5 + TypeScript strict + react-router-dom v6 + recharts + clsx | 设计令牌集中在一个 theme.css；页面用轻量组件库（自写 ui.tsx） |
| 服务端 | Express 4 + zod + tsx（直接跑 TS） | REST 前缀 /api；错误统一 {error, detail} |
| 解析/分析 | acorn + acorn-walk（语法树）；必要时自写 YAML 子集 / ZIP 目录解析 | 算法必须是真实现，能给出可解释证据 |
| 存储 | Node 24 内置 `node:sqlite` 的 `DatabaseSync` | 免原生依赖；数据在 data/*.db；首次启动自举样例 |
| 构建 | vite build → dist/web；`tsx server/index.ts --serve-static` 单端口交付 | 开发时 vite proxy /api 到 5182 |
| 截图/验证 | playwright-core，`chromium.launch({ channel: "msedge", headless: true })` | 有系统 Edge/Chrome 时不必下载浏览器；没有时 `npx playwright install chromium` 后去掉 channel |
| 测试 | tsc --noEmit + vite build + tools/smoke.ts + 真实接口 curl/Invoke-RestMethod | 至少一条“真行为”端到端验证 |

端口：按项目错开（第一个 5182，第二个 5192…），避免与旧项目冲突。Node ≥ 20；本机为 24.22.1。

## 二、工程骨架（可参考 01 项目 agent-skill-audit）

```text
<app>/
├── package.json  tsconfig.json  vite.config.ts  README.md  start.bat
├── shared/types.ts             ← 前后端唯一真值：领域模型
├── server/
│   ├── index.ts  db.ts  services.ts  bootstrap.ts
│   ├── routes/api.ts
│   ├── lib/                    ← 解析、规则、评分、策略、沙箱、报告等
│   └── runtime/guard-hook.cjs  ← 运行期钩子（若做隔离执行类）
├── web/{index.html, src/{main.tsx, App.tsx, api/, components/, pages/, styles/}}
├── fixtures/...                ← 样例数据（截图与自测素材）
├── tools/{smoke.ts, shoot.mjs}
└── docs/CONTRACT.md
```

## 三、先写契约，再并行

### 3.1 `docs/CONTRACT.md` 必含

1. 产品定位与软件全称/版本。
2. 运行方式：命令、端口、数据位置。
3. **目录与文件归属表**：每个角色只能写自己名下的文件；公共文件（package.json、App.tsx、components、api、样式）归 lead，别人不得改。
4. 代码规范：TS strict、服务端 ESM 相对导入带 `.js` 后缀、中文注释与中文界面、不新增依赖、不写 TODO/占位假数据。
5. 数据结构：指向 `shared/types.ts` 为唯一真值；内部结构写在 `server/lib/source-types.ts` 等。
6. HTTP 接口表（方法、路径、入参、返回类型）。
7. 服务端库函数签名（名字、入参、返回类型）——子代理按签名实现，lead 按签名集成。
8. 页面清单（路由、文件、归属、内容）+ 设计语言（主色、字号、圆角、禁止紫色渐变/英文按钮等）。
9. 禁止事项：不伪造数据、不硬编码业务数据、不用 alert/confirm、不留 TODO。

### 3.2 先写 `shared/types.ts`

全部接口返回与页面消费的类型都在这里。子代理的提示词里要求“不确定时以契约与类型为准，不得自创字段”。

### 3.3 lead 自己的活

- 脚手架：package.json（依赖固定）、tsconfig（含 @shared、@ 别名与 paths）、vite.config（root=web、端口、proxy、fs.allow）、web/index.html、main.tsx、App.tsx（全部路由）、api/client.ts（api 对象）、api/useAsync.ts、components/{ui,charts,Layout}.tsx、styles/theme.css。
- 服务层：db.ts（SQLite 表与读写）、services.ts（导入/扫描/执行/报告编排）、routes/api.ts、bootstrap.ts（首启导入样例、默认策略、跑首轮扫描，甚至跑一次示例执行）、index.ts（静态托管）。
- 集成期间发现接口不一致，改 lead 的胶水层或让对应子代理修，别让公共文件烂尾。

### 3.4 子代理拆分（一次并行派发）

| 子代理 | 归属 | 产出 |
| --- | --- | --- |
| server-core | 解析器、清单、权限画像、规则引擎及规则集（分文件，60+ 条） | 可单测的库函数 |
| server-analysis | AST 分析、污点传播、评分、策略编译、沙箱执行、轨迹、差异、报告、运行时钩子 | 可单测的库函数 |
| web-core | 总览、列表/导入、详情、权限对比页 | 3~5 个页面 |
| web-analysis | 扫描结果、链路图、评分报告页 | 2~3 个页面 |
| web-runtime | 策略编辑、执行台、轨迹审计、版本对比、报告中心 | 4~5 个页面 |
| fixtures | 样例数据/样例技能包（让首屏有内容、能触发各类结果） | fixtures/** + README |

规模大时可再拆，但保持每个文件只有一个写入者。子代理完成后向主代理汇报“改了哪些文件、导出函数、已知限制”（DSH 用 send_message；Claude Code / Codex 直接返回最终消息）。

### 3.5 子代理提示词模板

```text
项目路径：<abs>

这是"<软件全称> V1.0"的源码工程，用于软件著作权登记，源码会原样进入鉴别材料，每个文件必须真实、可读、有中文注释、无占位代码。

开工前必须按顺序读：docs/CONTRACT.md、shared/types.ts、（如适用）server/lib/source-types.ts、web/src/api/client.ts、components、theme.css。

硬性约束：
- 只能创建/修改契约中划归你的文件；不要碰 package.json、不要跑 npm install、不要改他人文件。
- TypeScript strict；服务端 ESM 且相对导入带 .js；不新增依赖（已装依赖列表见 package.json）。
- 中文注释、中文界面文案；不得留 TODO/FIXME/占位假数据；算法必须真跑通。
- 接口行为以契约的类型与签名为准，不要自创字段。
- 完成后向主代理汇报（DSH：send_message；Claude Code / Codex：直接返回最终消息）：文件清单、导出函数/接口、已知限制（200 字内）。

你的归属文件（<角色名>）：<列表与职责、每个文件的要点、质量要求>
```

把“已核实的环境事实”写进提示词（例如 Node 24 的 `--permission` 能拦越界读写与子进程，但没有 `--allow-net`，网络需运行时钩子拦截；`node:sqlite` 可用；服务端是 ESM，钩子须为 .cjs 用 `--require` 加载），别让子代理猜。

## 四、真实性与可解释性

- 核心能力必须真算法：规则匹配要给出真实行号与片段；AST 行号来自节点 loc；污点链保留 source→中间→sink 且能在样例上跑出多条；评分的每个因子都要有证据说明；沙箱要能真的拦住并计数。冒烟脚本（tools/smoke.ts）打印每个样例的指标，数字对不上就修。
- 若实现有近似或限制（如资源曲线用系统负载+单调时钟估算、不测真实子进程内存），要在界面注释与设计文档中如实说明，不要写成精确测量。
- 样例数据/测试夹具要有好有坏（低危对照 + 高危样本 + 一个可版本对比的 1.0/1.1），让截图与手册有对比度。
- 首启自举：服务首次启动自动导入样例、建默认策略、扫描全部样例，最好跑一次演示执行并生成一份报告，保证截图时各页有数据。

### 常见集成坑

- 文本规则与 AST 规则会重复命中同一处（可接受，但去重或分工要在契约里写清；总量别失控）。
- 误报要修：例如正则对象的 `.exec()` 被当成 child_process.exec、示例密钥常量被当成真密钥。修检测逻辑或样例写法，并在回归时确认低危对照为 0 命中。
- 让样例脚本在每一步风险操作各自 try/catch（被拦截后继续），这样一次运行能留下多条拦截轨迹，截图更有说服力。
- 样例里的进程/网络/删除动作只能用于演示且必须无害（不可解析的 example 域名、只动包内 tmp 目录）。
- 为了 Word 排版，前端界面与代码注释保持中文；代码行宽尽量 ≤90 显示列（抽取时会硬折行）。

## 五、验收清单（交付前逐项过）

```powershell
cd <app>
npx tsc -p tsconfig.json --noEmit          # 0 错误
npx vite build                             # 产物到 dist/web
npx tsx server/index.ts --serve-static     # 后台起服务（另开窗口或后台任务）
npx tsx tools/smoke.ts                     # 打印每个样例的分析/评分指标
# 真实接口验证（用 Invoke-RestMethod 或 curl）：
#   GET /api/health、/api/stats/overview、/api/skills、/api/policies、/api/runs、/api/reports
#   POST /api/scans {skillId}；POST /api/runs {skillId, policyId} 看 violationCount>0 与 trace 的 deny 事件
#   GET /api/skills/:id/diff?from=…&to=…；POST /api/reports {skillId, format}
```

- 首页、列表、各详情页真实能打开，无 404/白屏/控制台报错。
- 至少一条端到端业务链真实生效（如隔离执行真的拦截越权并计数；扫描真的产出发现；对比真的算出变化）。
- README.md 写明功能、架构、目录、环境、安装启动（含 start.bat）、自检命令、样例说明、免责声明（样例无害）。
- 不要提交 node_modules、data、临时探针文件进交付包（源代码工程可以保留 lock 文件）。

## 六、截图脚本（Stage 3 用）

依赖：`npm i -D playwright-core`（有系统 Edge/Chrome 即可用其 channel；没有系统浏览器时改装 `playwright` 并 `npx playwright install chromium`，或设置环境变量 `SHOOT_CHANNEL` 指定 chrome/msedge）。脚本放在 <app>/tools/shoot.mjs，输出到环境变量或固定相对路径（建议按脚本位置解析到 `../软件著作权申请资料/截图原始`）：

```js
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const base = process.env.SHOOT_BASE || "http://127.0.0.1:5182";
const outDir = process.env.SHOOT_OUT || "<…>/软件著作权申请资料/截图原始";
fs.mkdirSync(outDir, { recursive: true });

const shots = [
  ["01-总览看板", "/"],
  ["02-技能包库", "/skills"],
  // ["06-规则扫描", "/skills/x/scan", async (page) => { await page.locator(".table tbody tr").first().click(); await page.waitForTimeout(600); }],
];

// 有系统 Edge 用 msedge、Chrome 用 chrome；都没有时先 npx playwright install chromium 再去掉 channel 选项
const browser = await chromium.launch({ channel: process.env.SHOOT_CHANNEL || "msedge", headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
await context.addInitScript(() => { try { if (!localStorage.getItem("lastSkillId")) localStorage.setItem("lastSkillId", "…"); } catch {} });
const page = await context.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(e.message));

for (const [name, route, action] of shots) {
  await page.goto(base + route, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForTimeout(1000);
  if (action) await action(page).catch((e) => console.log("操作失败 " + name + ": " + e.message));
  await page.screenshot({ path: path.join(outDir, name + ".png") }); // 视口截图，不要 fullPage
}
console.log(errors.length ? errors.join("\n") : "console errors: none");
await browser.close();
```

操作型截图（手册观感的关键）：扫描页先点一行命中，执行台选策略后点“开始执行”并等结果，版本对比点“开始对比”，报告中心点“生成报告”，轨迹页打开最近一次 run。截图前重置数据到干净状态（关闭服务→删 data→重启→重跑截图脚本），使截图里所有计数与时间自洽。
