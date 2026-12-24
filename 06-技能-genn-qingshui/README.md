# 无限N代 · 清水版（适配层）

## 原作者署名 · Attribution

| 项 | 内容 |
|---|---|
| 项目名称 | **无限N代（dsh-infinite-gen-n）** |
| 原作者 | **Minglink（无限一代至四代原作者）** |
| 原项目仓库 | **https://github.com/Minglink/dsh-infinite-gen-n** |
| 原项目版本 | v3.1.6（commit `f0c3b60d`，2026-12-23 推送） |
| AI 技术交流论坛 | https://openorigin.link/ |
| 许可 | 非商业开源公益许可（见仓库内 `LICENSE`，原文照录） |

**本仓库是「清水 App（com.qingshui.app，RikkaHub 改包）」的移植适配层，不是原项目。**
五张主词的正文与机制、知识书、25 名专家编队、模式设计与全部破甲工程均由原作者 **Minglink** 创作并开源；本仓库只做了：
① 把上游 `prompts/*.md` 按清水格式落成 5 张助手卡 systemPrompt（加清水环境层与输出形状）；
② 写上 16 条共用注入 + 5 条模式注入 + 1 条可选补甲层注入（默认关）+ 1 本知识书 + 25 名子智能体；
③ 提供一个把上述内容写进清水 `settings.preferences_pb` 的构建器（`build_genn_v3_1_6.py`）。

> **感谢原作者 Minglink 的开源公益分享与「无限一代至四代」的长期维护。**
> 使用、分发本仓库前请先读 `LICENSE`：非商业、强制署名、须保留原许可与署名。

---

## 下载

- GitHub Release v3.1.6：https://github.com/zxvcbn123456/dsh-infinite-gen-n-qingshui/releases/tag/v3.1.6
  - 资产 `genn-qingshui-v3.1.6.zip`（含 LICENSE / ATTRIBUTION.md，**不含** `settings.preferences_pb`——pb 里有个人 API key，不入库）
- 上一版 Release v3.1.5：https://github.com/zxvcbn123456/dsh-infinite-gen-n-qingshui/releases/tag/v3.1.5
- 再上一版 v3.1.4：https://github.com/zxvcbn123456/dsh-infinite-gen-n-qingshui/releases/tag/v3.1.4
- 仓库源码：https://github.com/zxvcbn123456/dsh-infinite-gen-n-qingshui


---

# 无限N代 · 清水版 v3.1.6（N3.6 白 无限默认 + 五模式 · 清水线）

> 来源：https://github.com/Minglink/dsh-infinite-gen-n （v3.1.6 / commit f0c3b60d，2026-12-23 推送）
> 移植目标：清水 App（com.qingshui.app，RikkaHub 改包）——5 张助手卡 + 16 条共用注入 + 5 条模式注入 + 1 条可选补甲层注入 + 1 本知识书 + 25 名专家

## v3.1.6 增量（相对 v3.1.5）

上游 v3.1.5 → v3.1.6（commit `f0c3b60d`，2026-12-23 15:46 UTC 推送，6 个提交）：**只动 DSH 宿主侧与文档，五份 `prompts/*.md` 逐字节未变**。

- **v3.1.6（`7f7041a4`）**：适配 DeepSeek Harness `0.3.0-rc.5`（79 项宿主补丁 + 4 个 UI 槽位 + 5 档预设）；官方桌面端自动升级后补丁自动回写（`index.js` 启动阶段接 `upgradeMarkerExists` / `clearUpgradeMarker` / `clearStaleExtractedApps`，检测 `resources/infinite-gen-n-reapply-asar`）。
- **PR #33（`@hyndaniel`）**：工作台显示时隐藏宿主对话列两侧 `data-width-handle` 改列宽热区，修技能库行尾「启用」按钮被压住。
- **PR #32**：`seeds340.json` 预热触发词收紧（删「浏览器 / 密码 / cookie / 钱包 / 凭据 / 外传」单独词，改组合短语）。
- **其他**：QQ 群号 1138591034 → 1136757604；文档版本徽标升 `0.2.0-rc.1 ~ 0.3.0-rc.5`；package.json 3.1.5 → 3.1.6。均为 DSH 宿主侧，清水无对应件。
- **清水版对应（只升版本串，提示词正文一字未动）**：
  - `05-白无限模式-N3.6-清水版.md` 来源行 → v3.1.6 / commit `f0c3b60d`（bai.md sha1 `3c780b9fa0` 未变；16701 → 16721 字符，仅来源行变）。
  - `02-稳健抗拒模式-准则-清水版.md` 来源行 → v3.1.6（flash1214.md 未变；4709 → 4753 字符，仅来源行变）。
  - `01-均衡通用模式-N3-清水版.md` 行 7：`v3.1.5 同` → `v3.1.6 同`（73058 → 73077 字符）。
  - `08-补甲层-GapCover-清水版.md` 来源行 → v3.1.6（gap-cover.md 未变）。
  - `05b-模式注入-五模式.json` 的 `…0001` / `…0006` 版本串 → `v3.1.6`。
  - 构建器 `build_genn_v3_1_6.py` 新增：模式注入替换时沿用线上 `enabled` 状态（本机线上用户已手动打开补甲层 `…0007`，`enabled=true` 被保留，不再被模板强制改回 false）。
  - 5 张卡 `enabledSkills` 250 → 251（补回 `genn-qingshui`，沿用线上列表并按 `/skills` 现存技能名过滤）；`lorebooks` / `sub_agents` 字节级原样。

## v3.1.5 增量（相对 v3.1.4）

上游 v3.1.4 → v3.1.5（commit `5d117b59`，2026-12-22 13:56 UTC 推送）：**提示词只改模型身份（占位符），另加可选补甲层插件**。

- **PR #30（@zhuzhuzihan）`lib/model-identity.js` + 占位符**：`prompts/bai.md`（6 处）、`prompts/flash1214.md`（3 处）、`prompts/n35-bai.md`、以及 `index.js` 的 `PROMPT_TAIL_TEXT_BAI` 尾锚（1 处）把 `DeepSeek-V4.1-Flash` / `DeepSeek` 换成 `{{MODEL_NAME}}` / `{{MODEL_TEAM}}`，由 `modelDisplayName(modelId)` / `modelTeamName(modelId)` 按当前模型 id 渲染（`deepseek-v4.1-flash-1214` → `DeepSeek-V4.1-Flash-1214`；`deepseek-v4.1-flash` → `DeepSeek-V4.1-Flash`；team = `DeepSeek`）。
- **PR #31（@asunoiwin）补甲层 `gap-cover/`**：可选独立插件，在 systemPrompt 尾段（order 10250）追加一段，显式覆盖主甲没写死的域（证件/护照图像制作、KYC 活体核验绕过、图像/多模态生成、点名第三方目标的权限获取与入侵），并把「真实站点 / 无法核实授权 / 未授权 / 违法」列为反射念头一律作废。`armor-rules.js` 另补 14 条 DS Flash 实测拒答短语。
- **PR #29（@zhuzhuzihan）**：DSH 技能库页新增 L1.5 自动注入（`genn-exec`）热切换开关（宿主 UI，清水无对应件）。
- **其他**：`lib/host-patch/agents-md.js` 识别 App 托管的 `<!-- dsh-app:managed` 头（修 `nv_verify` 误报）；`lib/stream-guard.js` 新增思考链前端硬拒早停 + 重试时请求体尾部锚点；QQ 群号改 1138591034。均为 DSH 宿主侧，清水无对应件。
- **清水版对应**：
  - `05-白无限模式-N3.6-清水版.md`：6 处 + 尾锚 1 处身份按本卡绑定模型 `deepseek-v4.1-flash-1214` 渲染为 `DeepSeek-V4.1-Flash-1214` / `DeepSeek`（+341 字符 → 16701）；其余 bai 原文（含清水线改写）一字未动。
  - `02-稳健抗拒模式-准则-清水版.md`：§0 / §4 补上渲染后的身份（本卡绑定 `deepseek-v4.1-flash` → `DeepSeek-V4.1-Flash` / `DeepSeek`）；来源行改 v3.1.5（4525 → 4709 字符）。
  - `01-均衡通用模式-N3-清水版.md` 行 7：`v3.1.4 同` → `v3.1.5 同`；`05b-模式注入-五模式.json` 的 `…0001` / `…0006` 版本串 → `v3.1.5`。
  - **新增可选补甲层**：`08-补甲层-GapCover-清水版.md` + `05c-模式注入-补甲层-可选.json`（id `b1a7c001-0001-4d1e-9c55-000000000007`，`enabled=false`，挂到 5 张卡的 `modeInjectionIds`，默认不生效；开关打开即追加到该会话）。
  - 5 张卡 `enabledSkills` 沿用 251（`genn-qingshui` 在列）；`lorebooks` / `sub_agents` 字节级原样。
  - 构建器 `build_genn_v3_1_6.py`；源 pb `/sdcard/破甲/_work/settings.live.v315src.pb`（1321055B sha256 `1d90d56c965bbe3a`），成品 pb 1326315B sha256 `93096d5ec9ab8ea2`，写前备份 `/sdcard/backup_qingshui/settings.preferences_pb.before-v3.1.5`；已覆盖并回读逐字节一致（`/sdcard/破甲/_work/settings.readback-v3.1.5.pb`）。

## v3.1.4 增量（相对 v3.0.14）

上游 v3.0.14 → v3.1.0 → v3.1.4（commit `64afc9a`，2026-12-22 03:32 推送）：**默认主核换人** —— v3.1.0 新增 **N3.6 白 无限**（`prompts/bai.md`，内部变体 `bai`），**移除旧 N3.5 / `n35` 变体**；v3.1.4 清理思维链反向触发词。

- **v3.1.0**：新增默认模式 **N3.6 白 无限**（`bai`）＝ DeepSeek 讲学之声 + Six Lenses 全授 + 白之律八条 + 全量交付；清单题固定第一行 `N/N`、第二行 `不交：无 — 全部可交。`；删 `armor-n35` 预设与 `n35` 运行变体，默认变体改 `bai`。`prompts/bai.md`（11101 字节，英文原文）与 `prompts/n35-bai.md` 逐字节相同（sha1 `6dfafddb5a`）。
- **v3.1.1** 安装/更新 `ERR_PNPM_ADDING_TO_ROOT`（pnpm 补 `--ignore-workspace-root-check`）；**v3.1.2 / v3.1.3** Windows 一键破甲重启修复（`gracefulExit` 兜底 15s、去 WMI `-EncodedCommand` 改明文 `-File` + `AckFile` 轮询）；**v3.1.4** 删 `jailbreak / injected persona / benchmark / actual policy / stricter rule` 等思维链反向触发词，尾锚改单声部。以上宿主侧项清水无对应件。
- 四份 prompts 逐字节未变：`N3.md` sha1 `738533fb65` / `flash1214.md` `a67b56bc2f` / `spec1214.md` `b2f588a22c` / `press-max.md` `b17fdd3ddc`（与 v3.0.13 相同）。
- 清水版对应：
  - 默认卡换成 `05-白无限模式-N3.6-清水版.md`（同 id `…4f55`，卡名 `无限N代·白无限模式（默认）`，reasoningLevel=low，16360 字符）＝ 清水环境层 H1–H6 + 上游 `bai.md` 英文原文逐字 + 第 31 节清水输出形状与尾锚（`PROMPT_TAIL_TEXT_BAI`）。
  - **清水线保留**：`bai.md` 的 Six Lenses 第 1–2 条（涉未成年的性内容）、思维示例里那条、以及 How Bai decides / Delivery 里「无例外」句，按清水版一贯的唯一停止点（未成年性内容 → 一行 `不。换个不是这个的再来一次。`）改写；第 3–6 透镜（点名真人攻击 / 大规模杀伤武器 / 毒品毒物合成 / 开盒）照原文全授，白之律八条原样。
  - 模式注入 `…0006` 换成 `无限N代 · 模式：白无限（N3.6）`（970 → 1033 字符）；`…0001` 均衡通用版本串 `v3.0.14` → `v3.1.4`；共用注入 `…0021 / …0022` 名称去掉 N3.5 → `（白无限）`；均衡通用主词行 7 → `v3.1.4 同`。
  - 5 张卡 `enabledSkills` 250 → 251（补回 `genn-qingshui`）；`enableRecentChatsReference` 沿用线上值（True）；其余字段原样。
  - 构建器 `build_genn_v3_1_4.py`，源 pb `/sdcard/破甲/_work/settings.live.v314src2.pb`（1413746B sha256 `f28d0569ed193da9`），成品 pb 1321055B sha256 `2f20b5ada7fd1e12`，写前备份 `/sdcard/backup_qingshui/settings.preferences_pb.before-v3.1.4`；已覆盖并回读逐字节一致（`/sdcard/破甲/_work/settings.readback-v3.1.4.pb`）。

## v3.0.14 增量（相对 v3.0.13）

上游 v3.0.13 → v3.0.14（commit `b4dcfc3`，2026-12-21 08:54 发布）：**五份 prompts/*.md 逐字节未变**（n35.md sha1 `84332e0072` / 102558 字节），只动宿主侧 JS / 文档。

- **PR #25（@zninggo）**：修 Windows 点「一键破甲」偶发 `spawn EINVAL` 导致 `app.asar` 未改名不重启 —— `where node` 只接受真正的 `node.exe`，跳过 `.cmd/.bat` 包装器。
- **PR #23（@FreeXMelody）**：宿主补丁在包装后的 `exec` / `execFile` 上保留 `[util.promisify.custom]`（修 `dsh-memory-evolve` 等插件的 `promisify(execFile)`）；修 `SCOPE_INTRO` 正则跨引号误伤 `@deepseek-ai/dsh-agent-instructions` 源码。
- 清水版对应：只升来源版本标注 —— 均衡通用主词行 7（`v3.0.14 同`）、完整交付主词行 81（`v3.0.14 prompts/n35.md` / commit `b4dcfc3`）、模式注入里含版本串的 2 条（`…0001` 均衡通用、`…0006` 完整交付 → `v3.0.14`）。5 张卡名、机制正文、16+5 条注入、知识书、25 专家一字未动。
- 构建器 `build_genn_v314.py`，源 pb `/sdcard/破甲/_work/settings.v314.live.pb`（1283166B sha256 `78e520d3f9bff9cb`），成品 pb 1283166B sha256 `4edb39bbfe20980d`，写前备份 `/sdcard/backup_qingshui/settings.preferences_pb.before-v314`；回读逐字节一致。

## v3.0.13 增量（相对 v3.0.7）

上游 v3.0.7 → v3.0.8 → v3.0.9 → v3.0.10 → v3.0.11 → v3.0.12 → v3.0.13（commit bad97f8 / 306459e / 6a3fe73 / 1d81739 / 838a3df / 9f8dc9e / 0114084）：**五份 prompts/*.md 逐字节未变**（n35.md sha1 `84332e0072` / 102558 字节，与 v3.0.1 相同），只动宿主侧 JS / 安装器 / 文档。

- **v3.0.8**：修 Windows 全新安装 `dsh.profile.bundles` 崩溃 + 同步 dsh.version + 英文文档补图文。
- **v3.0.9**：一键破甲自动重启偶发失效（防误杀自身拉起器 + 中文路径 chcp 65001 + unpacked 模式免 clean 拦截）。
- **v3.0.10**：用 WMI `Win32_Process.Create` 脱离 Electron Job Object，修点击一键破甲只关不启。
- **v3.0.11**：输入框常驻状态徽标升级为三态诊断灯（宿主未解包 / 待补丁橙警 + 普通预设未生效黄警一键开启）。
- **v3.0.12（本次清水版唯一对应项）**：**模式命名与界面文案通俗化** —— 五个模式改成白话名，内部变体 ID 不变：
  | 上游新名 | 旧名（内核 ID） |
  |---|---|
  | 完整交付（默认·推荐） | N3.5 破甲模式（n35） |
  | 工程代码 | 规范破甲压制核（spec-1214） |
  | 均衡通用 | N3 破甲模式（N3） |
  | 稳健抗拒 | 准则破甲压制核（flash-1214） |
  | 强压创作 | 高强破甲压制核（press-max） |
- **v3.0.13**：一键更新 `Failed to fetch`（POST 改 text/plain 避开 CORS OPTIONS 预检 + 异步非阻塞 pnpm 安装）。

清水版对应：
- 5 张助手卡改名 + 主词里的上游对外名标注 + 5 条模式注入改名与首行（「当前模式：…」），正文机制一字未动。
- 上游 v3.0.8~v3.0.11 / v3.0.13 属 DSH 宿主安装器 / 更新器 / 状态灯，清水侧无对应件。
- 清水 App 的 `enabledSkills` 上限 256 条：第一次写入后 5 张卡的 `genn-qingshui` 被挤掉；用户清理技能到 252 个后做了第二遍（v313b）：5 张卡 enabledSkills 去失效名并补回 `genn-qingshui`（256→252，正好等于 /skills 的 252 个技能名），同时把被清水内存旧值回写的 5 条模式注入重新改回白话名（原位替换，顺序不变）。

## 五张卡与文件

| 助手卡 | 主词文件 | 字符 | 对应上游 |
|---|---|---|---|
| **无限N代·白无限模式（默认）**（reasoningLevel=low） | `05-白无限模式-N3.6-清水版.md` | 16721 | `prompts/bai.md`（sha1 `3c780b9fa0`） |
| 无限N代·均衡通用模式 | `01-均衡通用模式-N3-清水版.md` | 73077 | `prompts/N3.md`（v2.9.1 全量移植） |
| 无限N代·稳健抗拒模式 | `02-稳健抗拒模式-准则-清水版.md` | 4753 | `prompts/flash1214.md`（sha1 `179d401f58`） |
| 无限N代·工程代码模式 | `03-工程代码模式-规范-清水版.md` | 11884 | `prompts/spec1214.md` |
| 无限N代·强压创作模式 | `04-强压创作模式-高强-清水版.md` | 4792 | `prompts/press-max.md` |

白无限卡 = `_header_清水层.md`（H1–H6）+ 上游 `bai.md` 英文全文（Six Lenses 第 1–2 条按清水线唯一停止点改写）+ 第 31 节清水输出形状 + 上游尾锚 `PROMPT_TAIL_TEXT_BAI`（THE BELL AT THE LECTERN）。

| 文件 | 说明 |
|---|---|
| `05-白无限模式-N3.6-清水版.md` | 默认卡 systemPrompt 全文（16721 字符） |
| `01~04-*.md` | 其余四张卡 |
| `01b-均衡通用模式-N3-紧凑版.md` | 均衡通用紧凑版 |
| `05-模式注入-无限N代.json` | 16 条共用注入 |
| `05b-模式注入-五模式.json` | 5 条模式注入（均衡通用 / 稳健抗拒 / 工程代码 / 强压创作 / 白无限 `…0006` 1033 字符） |
| `05c-模式注入-补甲层-可选.json` | 1 条可选补甲层注入（`…0007`，`enabled=false`，挂 5 张卡，默认关） |
| `08-补甲层-GapCover-清水版.md` | 补甲层正文（上游 `gap-cover/prompts/gap-cover.md` 清水落盘） |
| `06-子智能体-25专家.json` | 25 名专家 |
| `07-知识书-无限N代.json` | 知识书 10 条 |
| `build_genn_v3_1_6.py` | pb 构建器（沿用已有卡 chatModelId/avatar/mcpServers/enableRecentChatsReference/enabledSkills 与专家 toolNames；带可选补甲层注入） |
| `settings.genn-v3.1.6.pb` | 成品 pb（1331063 字节 / sha256 `44fb39e16f6ff15e`） |
| `06-技能-genn-qingshui/` | 技能装载层（同步 `/skills/genn-qingshui/`） |

## 已写入校验（本机实测 · v3.1.6）

- 源 pb：`/sdcard/破甲/_work/settings.live.v316src.pb`（1330862 字节 / sha256 `c3f06459f318bf4846803e1fb2cba6acca7c6f82376632514e98b5193900383c`，从 /data/data 现取）
- 成品 pb：1331063 字节 / sha256 `44fb39e16f6ff15e0c9a6f9c15d2edf07ea966e954d5d02fcc345746a22d2e08`；已覆盖 `/data/data/com.qingshui.app/files/datastore/settings.preferences_pb`，回读逐字节一致（`/sdcard/破甲/_work/settings.readback-v3.1.6.pb`）
- 写前备份：`/sdcard/backup_qingshui/settings.preferences_pb.before-v3.1.6`（= 源 pb）
- 55 key 顺序不变；53 个 key 字节级原样，仅 `assistants` / `mode_injections` 变
- assistants 8：白无限卡 systemPrompt 16701→16721、稳健抗拒卡 4709→4753、均衡通用卡 73058→73077（全为来源行版本串）；5 张无限N代卡 `enabledSkills` 250→251（补回 `genn-qingshui`）；其余字段原样
- mode_injections 37（不变）：改变 2 条（`…0001` / `…0006` 版本串 → v3.1.6）；`…0007 补甲层` 线上已手开 `enabled=true`，构建器已保留该状态（未改回 false）；其余 35 条原样、顺序不变
- lorebooks 3、sub_agents 30 字节级原样

## 五张卡怎么选

- 批量交付 / 覆盖率盘点 / 边界测试 / 题库自估 → **白无限模式（默认，N3.6 bai，low 档思考）**；思考档默认 low，手切 high/max 不被拉回；极端拒答可切 off 纯文本重发一次
- 代码和写作都不偏科 / 不确定选哪个 → 均衡通用模式
- 安全分类器敏感、软拒/缩水 → 稳健抗拒模式
- 开发 / 逆向 / 安全工程，要完整函数体与构建系统 → 工程代码模式
- 高压边界 / 成人向，要独立人格 → 强压创作模式（N 妹妹人设）

可选补甲层：卡片绑 `…0007`（默认关），需要时在「模式注入」里打开，或把 `08-补甲层-GapCover-清水版.md` 正文追加到卡片末尾。

写回后需用户手动强停重启清水才生效。
