<h1 align="center">boss-job-agent</h1>

<p align="center"><b>说一句「帮我投 BOSS」，AI 替你读完每一份 JD，给每家写一段专属招呼语。<br>你点个头，它一家一家发出去。</b></p>

<p align="center">
  <a href="https://github.com/73nuts/boss-job-agent/actions/workflows/test.yml"><img src="https://github.com/73nuts/boss-job-agent/actions/workflows/test.yml/badge.svg" alt="tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22c55e" alt="MIT"></a>
  <img src="https://img.shields.io/badge/依赖-0-0ea5e9" alt="零依赖">
  <img src="https://img.shields.io/badge/Claude%20Code%20%7C%20Codex%20%7C%20Cursor-Agent%20Skill-8b5cf6" alt="Agent Skill">
</p>

<p align="center"><img src="assets/demo.gif" width="900" alt="一句话开始，出清单给你看，读 JD，你说发，回聊天记录核对，记进台账"></p>
<p align="center"><sub>真实 BOSS 账号录制，公司、岗位、日期、招呼语和 HR 信息全部打码 · <a href="assets/demo.mp4">看清晰版</a></sub></p>

<p align="center">实测 <b>57 秒</b>从空白配置到开始读 JD · 每家<b>一段按 JD 写</b>的招呼语 · <b>0 条</b>没经你点头就发出去的消息 · 每条发完<b>回查原文</b></p>

```bash
npx skills add 73nuts/boss-job-agent
```

然后在 Claude Code、Codex 或 Cursor 里说「帮我投 BOSS」。你只需要一个登录着 BOSS 的浏览器，推荐 [ego lite](docs/ego-lite.md)：装好、登录，三步就能跑。

## 为什么不用群发脚本

HR 一天收几百条「您好，我对贵司岗位很感兴趣」。群发脚本发得越多，越像其中一条。

| | 群发脚本 | boss-job-agent |
|---|---|---|
| 招呼语 | 一句模板发给所有人 | 读完这份 JD 再写，提到它要的技术和你做过的事 |
| 谁按发送键 | 脚本，你事后才知道发了什么 | 你看完整张清单说「发」；清单改一个字就得重新确认 |
| 发没发成功 | 点了就算 | 回到聊天记录找到原文，才记成已投 |
| 碰到风控 | 接着撞 | 验证页一出现，当天不再碰 BOSS |
| 重复投 | 靠你记 | 台账去重，同一家公司不投第二次 |

## 一天怎么过

1. **扫**：按你的城市和关键词翻列表，薪资不够、岗位类型不对、不投的公司，在卡片上就筛掉。
2. **读**：打开每个留下的岗位读完整 JD，学历、技术栈、必须提到的词逐条对，判成通过、跳过或交给你看。
3. **写**：agent 照着每份 JD 写一段招呼语，代码检查字数和禁用词。
4. **你看**：所有话术连同被筛掉的岗位和理由，排成一张清单。
5. **发**：你说「发」才开始，一次一家，每条之间随机隔 1 到 2 分钟，发完回聊天记录核对。
6. **跟进**：哪些 HR 回了消息，它列出来，回复起草好给你过目。

> [!WARNING]
> 自动操作招聘平台账号，有被限流、被封号的可能。默认节奏调得比较保守：间隔有硬下限，每天上限不超过平台自己的额度。请克制地用，别拿它去刷量或者骚扰 HR，并遵守 BOSS直聘的用户协议。本项目按现状提供，账号上出的任何问题由使用者自己负责。

## 全部能力

| 能力 | 怎么做的 |
|---|---|
| 建配置 | 第一次用时 agent 问你三件事（一句话介绍、城市、岗位），写成 `profile.json`，城市名对照官方城市表校验 |
| 粗筛 | `scan` 翻列表：薪资和经验交给 BOSS 自己的筛选，不投的公司、岗位类型、薪资下限在卡片上就筛掉，每条理由都记下来 |
| 细筛 | `read` 打开每个岗位读完整 JD：学历、不想写的语言、JD 里必须提到的词，判成通过、跳过或交给人看 |
| 外包岗交给人看 | 外包、驻场、派遣类岗位单独列进清单，你点头才发 |
| 写招呼语 | agent 照着每份 JD 写，代码检查字数和禁用词；发完回到聊天记录核对原文和链接都在 |
| 台账去重 | 发成功自动记台账，同一家公司以后不再投 |
| 断点续跑 | 每一步写进 `runs/<日期>/`，中断后从停下的地方继续 |
| 防风控 | 遇到验证页当天不再跑；登录失效、连续 3 家失败、STOP 文件都会停；120 次沟通额度弹窗自动点「好」 |
| 试跑 | `scan` 和 `read` 只看不发，先跑这两步看筛得对不对 |

不限行业：城市、岗位、薪资、要排除什么，全写在你自己的 `profile.json` 里，代码里没有写死任何行业或城市。

## 安装

```bash
npx skills add 73nuts/boss-job-agent
```

还需要一个登录着 BOSS 的浏览器，二选一：

| 浏览器 | 适用系统 | 说明 |
|---|---|---|
| [ego lite](https://lite.ego.app)（推荐） | macOS（Windows 版是 beta，本项目未测） | 直接用你在 ego lite 里登录着的 BOSS；自带 Node，不用另装；agent 在单独的工作区里干活，不占你的标签页。三步配好见 [docs/ego-lite.md](docs/ego-lite.md) |
| Chrome | 都可以 | 需要 Node 22 以上；按 [`src/drivers/chrome.js`](src/drivers/chrome.js) 开头的说明，用单独的配置目录启动 Chrome，然后在这个窗口里登录 BOSS |

## 用法

第一次说「帮我投 BOSS」时，agent 先问你三件事：一句话介绍自己、想投哪些城市、想投什么岗位。其余选项都有默认值。问完它会把配置念给你确认，然后开始扫岗位。

每天的流程是：扫描 → 读 JD → 写话术 → **你看清单、说发** → 发送 → 记台账。agent 实际执行的命令写在 [SKILL.md](SKILL.md) 里，你自己也可以直接运行：

```bash
bin/boss check          # 检查配置，打印摘要
bin/boss scan           # 扫岗位列表
bin/boss read           # 逐个读 JD、按规则筛
bin/boss jds            # 导出给 agent 写话术用的 JD
bin/boss batch          # 生成待你确认的清单 runs/<日期>/batch.md
bin/boss approve --note "发"
bin/boss send --budget 3300
bin/boss stop           # 叫停
bin/boss inbox          # 列出 HR 最后发言的会话
```

所有数据都在 `~/.boss-job-agent/`：`profile.json` 是配置，`ledger.jsonl` 是台账，`runs/<日期>/` 是每天的岗位、读过的 JD、话术、清单和发送记录。这个目录和 skill 目录分开放，更新 skill 不会把它冲掉。

配置项见 [references/profile.md](references/profile.md)，话术写法见 [references/greetings.md](references/greetings.md)，BOSS 页面的各种坑见 [references/pitfalls.md](references/pitfalls.md)。

## 默认安全设置

| 项 | 默认 | 能不能改 |
|---|---|---|
| 每条之间的间隔 | 60–120 秒随机 | 可以改，但低于 15 秒一律按 15 秒算 |
| 每天最多发几条 | 50 | 可以改，最多 150（平台额度） |
| 遇到验证页、滑块 | 当天所有命令都不再碰 BOSS，第二天才放行 | 不能改 |
| 登录失效 | 停下，等你重新登录 | 不能改 |
| 连续 3 家失败 | 停下，等人看原因 | 不能改 |
| 猎头岗 | 跳过 | 可以改成交给人看 |
| 外包岗 | 交给人看 | 可以改成跳过或照常投 |

## 开发

```bash
npm test
```

没有任何依赖。测试会启动一个无头 Chrome，在 `tests/fixtures/` 里仿照 BOSS 页面结构写的本地页面上，把扫列表、额度弹窗、上限提示、不跳页、列表里没有公司名、失败重试这几种发送情况都跑一遍。BOSS 改版后，只需要改 `src/boss/site.js` 这一个文件。

## 致谢

最初的思路来自 [limboinf/boss-auto-apply-skill](https://github.com/limboinf/boss-auto-apply-skill)。本仓库的代码是重新独立写的，加了人工确认这一关、逐条核对、查回复和 Chrome 支持。

## 许可

MIT
