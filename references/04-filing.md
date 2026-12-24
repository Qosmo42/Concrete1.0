# Stage 6 官网登记填报（可选，浏览器自动化）

只在用户明确要求“提交 / 填报”时执行。

> **跨 agent 说明**：本文以 DeepSeek Harness 上的 ego-browser 为例（持久 taskSpace、`page.mouse.click`、`page.setInputFiles` 等 API）。在 Claude Code / Codex 里没有 ego-browser 时，改用可用的浏览器自动化能力——Playwright MCP、Chrome DevTools MCP，或自己写 Playwright 脚本连接**用户已登录**的浏览器会话——页面步骤、控件定位技巧与坑点完全适用；ego-browser 技能若可用则先加载它并运行 `ego-browser skill` 读指南。本文件是 2026-12 在中国版权保护中心登记系统（R11 计算机软件著作权登记申请）实测通过的操作序列与控件技巧，页面可能改版，以现场为准。

## 一、准备

1. 材料：`提交用PDF/<全称>-源程序鉴别材料(前30页+后30页).pdf`（60 页）、`提交用PDF/<全称>_操作手册.pdf`（≥30 行/页）；`正式资料/申请表信息.txt` 供逐字段复制。
2. 浏览器：用 ego-browser 的持久任务空间（`await taskSpace("软著登记提交")`），用户已登录登记系统（登录态在用户浏览器里）。不需要也不要去读用户的密码。
3. 脚本写法：每轮写一个新 `.mjs` 文件（如 `_ego/round-01.mjs`），PowerShell 里运行：
   `ego-browser nodejs -e "await import('file:///D:/…/_ego/round-06.mjs')"`。
   脚本里顶层 `await` 可用；`page.url` 在某些版本是 Promise，用 `typeof p.url === "function" ? await p.url() : String(p.url || "")` 兼容；TaskSpace 的页面在后续 invocation 里用 `task.page("p1")` 重新获取。
4. 产物：每步截图存 `办理过程记录/网上登记过程/NN-*.png`（如 04-form、16-confirm、17-after-submit、18-center）。最终回复证件号打码。

## 二、操作序列（R11，我是申请人）

### 1. 打开并进入登记

```js
const task = await taskSpace("软著登记提交");
const page = task.page("p1");
await page.goto("https://register.ccopyright.com.cn/registration.html#/registerSoft", { timeout: 45000 });
// 页面上有多张业务卡片，第一张是“计算机软件著作权登记申请”
```

- 找到文本为“立即登记”的第一个 `button`，`scrollIntoView` 后用 `page.mouse.click(中心坐标)` 点它。
- 进入后是六步向导：选择办理身份 → 软件申请信息 → 软件开发信息 → 软件功能与特点 → 确认信息 → 填报完成。
- 选“我是申请人”卡片：同样是取卡片矩形中心坐标后 `page.mouse.click(x, y)`（DOM click 不触发）。点中后页面应出现“权利取得方式 / 软件全称 / 软件简称 / 版本号 / 权利范围”。

通用点击辅助（本文件所有 `clickText` 均指这段逻辑，去找**可见且文本精确相等**的最小元素，滚动到视口中央后取中心坐标用原生鼠标点击）：

```js
async function clickText(page, text, label) {
  const r = await page.evaluate((t) => {
    const nodes = Array.from(document.querySelectorAll("button, div, span, label, li"));
    const el = nodes.filter((n) => (n.textContent || "").trim() === t)
      .sort((a, b) => a.getBoundingClientRect().width - b.getBoundingClientRect().width)[0];
    if (!el) return null;
    el.scrollIntoView({ block: "center" });
    const b = el.getBoundingClientRect();
    return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), w: Math.round(b.width) };
  }, text);
  if (!r || r.w === 0) { console.log("[miss]", text); return false; }
  await page.mouse.click(r.x, r.y, { label: label || ("点击 " + text) });
  await new Promise((res) => setTimeout(res, 700));
  return true;
}
```

### 2. 软件申请信息

- `input[placeholder="请输入软件全称"]`、`input[placeholder*="软件简称"]`、`input[placeholder="请输入版本号"]`：`page.fill(sel, value, { clearFirst: true })`；简称框若有 placeholder 校验（“如无简称请留空，不要填写无”），没有简称就不填。
- 单选“原始取得”“全部权利”：对文字节点中心坐标原生点击（点 `label`/`span` 都行，取宽度最小的那个）。
- 点“下一步”（`button` 文本精确等于“下一步”的坐标点击）。回读三个输入框值确认后再走。

### 3. 软件开发信息

- 软件分类：自定义下拉。点“请选择软件分类”文字中心 → 等菜单弹出 → 点“应用软件”（文本节点）→ Escape 收起。
- 软件说明：点“原创”；开发方式：点“单独开发”；发表状态：点“未发表”。
- 开发完成日期：`input[placeholder="请选择日期"]` 是 readonly。点开后会弹出年份列表等；不要在里面翻页，直接点快捷项“今天”（小号文本节点，宽度约 24px）把它填入为当天日期，再 Escape。→ 若与申请表里的开发完成日期不同，提交后同步材料（见 §四）。
- 著作权人：账号实名自动带出（国家/省市/自然人/姓名/证件类型/证件号四行），不用也不能乱改；只要确认可见。
- 点“下一步”。先截图（`11-dev-filled.png`）目检：四个单选高亮、日期有值、分类显示“应用软件”。

### 4. 软件功能与特点

页面控件从上到下：

| 顺序 | 字段 | 控件与技巧 |
| --- | --- | --- |
| 1~6 | 开发的硬件环境、运行的硬件环境、开发该软件的操作系统、软件开发环境 / 开发工具、该软件的运行平台 / 操作系统、软件运行支撑环境 / 支持软件 | 前 6 个 `textarea`（每框上限 50 字） |
| 7 | 编程语言（其他） | 第 7 个 textarea（上限 120），填预设之外的 “TypeScript、CSS” |
| 8 | 源程序量 | 页面上唯一 `input[placeholder="请输入..."]` 数字框；**必须原生键盘输入**：click → Ctrl+A → Delete → `keyboard.type("13628", { delay: 80 })` → Tab |
| 9~11 | 开发目的、面向领域 / 行业、软件的主要功能、软件的技术特点 | 第 8~11 个 textarea（对应：开发目的、面向领域/行业、主要功能、技术特点正文） |
| 选项 | 编程语言按钮、技术特点标签 | 点“展开更多”后，原生点击 “JavaScript”“HTML”；技术特点点 “人工智能软件”“信息安全软件”（选中后按钮出现蓝色角标） |
| 上传 | 程序鉴别材料、文档鉴别材料、其他相关证明文件 | 三个隐藏 `input[type=file]`，页面从上到下对应 index 0/1/2 |

写文本域的稳妥方式（触发输入框的字数统计与校验）：

```js
await page.evaluate(({ pairs }) => {
  const areas = Array.from(document.querySelectorAll("textarea"));
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
  for (const [idx, text] of pairs) {
    const el = areas[idx];
    el.focus();
    setter.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
  }
}, { pairs: [[0, "硬件环境…"], /* … 顺序见上表 */] });
```

上传：

```js
await page.evaluate(() => Array.from(document.querySelectorAll("input[type=file]")).forEach((el, i) => el.setAttribute("id", "ego-file-" + i)));
await page.setInputFiles("#ego-file-0", "D:/…/提交用PDF/<全称>-源程序鉴别材料(前30页+后30页).pdf");
await page.setInputFiles("#ego-file-1", "D:/…/提交用PDF/<全称>_操作手册.pdf");
```

- 上传后等进度条 100%（图上看得到文件卡片即可）；页面里残留的“请上传pdf格式/请先完成上传”可能是未刷新前的提示，以是否出现文件卡片为准；点“下一步”若被挡住，回看哪个必填还没满足。
- 源程序量输入用原生键盘后错误提示自动消失（DOM setter 不触发校验）。

### 5. 确认信息

- 点“下一步”进入确认页，截图并用 `document.body.innerText` 读取全文，逐项核对：软件全称、简称、版本号、分类、完成日期、说明/发表/开发方式、权利范围与取得方式、著作权人、六个环境字段、编程语言（预设按钮 + 其他）、源程序量、开发目的、面向领域、主要功能、技术特点（标签+正文）、两个上传文件名。
- 核对无误后点“确认填报” → 进入“填报完成”页：显示“申请确认签章页上传：请继续上传申请确认签章页的扫描件以完成提交。”，按钮“打印签章页”“继续登记”。
- 回用户中心（`https://register.ccopyright.com.cn/login.html`，登录后自动跳到 account 页），软件登记列表出现新记录：`流水号：2026R11L…`，状态“待提交材料”，操作“打印签章页 上传签章页 删除申请”。

### 6. 必须由用户完成的一步

- 告诉用户：在用户中心 → 软件登记 → 该流水号 → “打印签章页” → 在材料页点“打印” → 另存 PDF 或打印纸质 → **本人签字/单位盖章** → 扫描后回去点“上传签章页”。系统要求的手写签名不能由代理完成。
- 不要点“删除申请”。不要把“待提交材料（待上传签章页）”说成已受理。
- 记录流水号到 `交付说明.md` / `待确认清单.md`；最终回复只给掩码证件号。

## 三、关于签章页 PDF 的教训

尝试过：打印材料页（`printingMaterials.html?flowNumber=…`）只有“打印”按钮，点击后走浏览器打印对话框（CDP 默认不暴露为 PDF）；直接 `Page.printToPDF` 只能得到打印材料页壳，不是签章正文——不要把它当签章文件交付，更不能代签。正路就是让用户点打印。

## 四、提交后同步

官网控件常带来两处与草稿不同的事实：开发完成日期（“今天”）、著作权人六段（实名自动带出）。提交后：
1. 把 `申请表信息.md` 的 `开发完成日期`、`著作权人` 改成系统里的真实值；若 `源程序量`、`页数` 与系统一致则不动。
2. 重跑 `check_fields.py` + `make_manifest.py` 更新 `申请表信息.txt`。
3. 更新 `交付说明.md`（登记进度、流水号、待办签章）与 `待确认清单.md`（剩余动作），必要时重新打包交付包。
4. 若签章后用户告知完成，再更新状态为待受理/已受理。
