# Roundtable

[English](README.md) · **简体中文**　|　[快速开始](#快速开始) · [摄影散步示例](#摄影散步示例) · [流程画布](#流程画布) · [给 AI 的安装步骤](#给-ai-的安装步骤)

> ## ⚠️ 仅供个人使用，严禁商用
>
> 只允许个人为自己学习、研究和兴趣使用。**严禁任何商业用途**：公司或机构使用（包括内部使用）、用于工作或接单、出售、收费部署、放进商业产品，都不允许。完整条款见 [LICENSE](LICENSE)。
>
> **Personal use only. Commercial use is strictly prohibited.** See [LICENSE](LICENSE).

在同一个窗口里向 Claude 或 GPT 提问、并排比较两家的方案，或者把不同任务连成一条流水线。Roundtable 在你的 Mac 上运行，沿用本机 Claude Code 和 Codex 的登录状态与账号额度。

![英文会议界面中，Claude 担任主持人，GPT 参与讨论，轮数设为一轮](docs/screenshots/council.png)

图中两家 AI 各回答一次，主持人再总结一次。发送前就能在输入框下方看到预计调用 **3 次**。截图统一使用英文界面，右上角的「中文 / EN」可以切换语言，浏览器会记住选择。

## 快速开始

目前只在 macOS 上测试过。单问只需一款已登录的命令行工具，会议需要至少两家 AI。

1. 安装 [Node.js](https://nodejs.org/) 20 或更高版本。使用 Claude 时安装 [Claude Code](https://code.claude.com/docs/en/setup)，运行 `claude auth login`。使用 GPT 时通过 [Codex 命令行](https://developers.openai.com/codex/cli) 或 ChatGPT 桌面版自带的 Codex 登录 ChatGPT。
2. [下载 ZIP](https://github.com/Sparta-FrontEnder/roundtable/archive/refs/heads/main.zip) 并解压。双击 `start.command`，或在项目目录运行 `npm start`。无需运行 `npm install`。
3. 打开 [localhost:4317](http://localhost:4317)，查看侧栏里的 AI 登录状态。关闭启动服务的终端窗口即可停止，下次双击 `start.command` 重新启动。

### 让 AI 帮你安装

如果希望两家 AI 一起讨论，请准备好两边的账号。

- 可以使用 Claude Code 的 **Claude** 账号
- **ChatGPT** 账号，套餐要能用 Codex（[查看套餐](https://learn.chatgpt.com/codex/pricing)）

打开一个能在你电脑上运行命令的 AI，比如 Claude 桌面版里的 Code，或者 ChatGPT 桌面版里的 Codex。把下面这段话整段复制给它：

```text
请帮我在这台 Mac 上安装并启动 Roundtable。我不懂代码，请用简单的中文，一步一步带我做。

项目地址：https://github.com/Sparta-FrontEnder/roundtable
请先读项目 README.zh-CN.md 里的「给 AI 的安装步骤」，按步骤操作。

能自己做的你直接做；需要我登录、输入密码或点同意时，停下来告诉我具体点哪里。
不要问我要密码、验证码或 API Key。
全部检查通过、网页打开以后，再告诉我装好了。
```

网页版的 Claude 或 ChatGPT 聊天窗口碰不到你的电脑，只能教你怎么做，不能替你装。

**以后每次使用：** 双击「文稿」里 `roundtable` 文件夹中的 `start.command`，网页会自动打开。关掉弹出的终端窗口就停止了。

## 摄影散步示例

### 单问（Direct）

想快速拿到一个答案，选「单问」，然后在「问谁」里选 GPT 或 Claude。模型旁边可以调整思考强度，日常问题可以先用 Medium。图中的 GPT 给出了三种雨天傍晚用手机拍街景的方法。

![单问界面显示 GPT 给出的三种街拍建议，输入框下方可以点开设置](docs/screenshots/direct.png)

### 多问（Ask several）

想看几个 AI 各自怎么答，又不需要主持人总结，选「多问」。在「问谁」里选 1 到 6 个 AI：点「加一个」下面的按钮或把它拖上去就能加进来，同一家可以加好几次（比如一个 Claude 用 Opus、一个用 Sonnet），每个都能单独选模型和思考强度，点 × 去掉。发出去后每个 AI 一栏，各答各的。底下的输入框会一起追问所有人，每个 AI 接着自己的对话；每一栏下面的小输入框只问那一个。改了选的 AI 之后再发，就开始新的一组。

### 会议（Council）

选「会议」，指定主持人和参与者。只想对比一次，就把最少和最多轮数都设为 **1**，关闭「先帮我理清问题」。如果想先确认范围，就打开它，和主持人梳理好问题后再点「开始思考」。

打开后，主持人还会判断这句话要不要讨论。已经聊得差不多时，直接说「帮我整理成 prompt」，它会根据前面的结论自己写好，可以一键复制。它没领会时，点「不用讨论，直接写」；想再听听几家的意见，点「还是让大家讨论一下」。

> 第一次组织社区摄影散步，应该固定路线还是让大家自由探索？我们有 60 分钟、12 位新手和一位领队。请给一个简短方案。

展开总结下方的两张回答卡片。两家都建议固定路线，但 GPT 想留出 45 分钟拍照，Claude 则希望给介绍和分享多留些时间。想知道某个方案的细节，可以在对应卡片下方单独追问。

![GPT 和 Claude 并排展示时间安排，两个回答下方各有独立的追问框](docs/screenshots/compare.png)

### 拍板（Save decision）

蓝色区域是主持人的最终建议，黄色区域列出需要你决定的分歧。可以选其中一个方案，也可以自己填写时间安排，再点「就这么定」。

想让它们按你的意思重新想，就点「带着我的回应再讨论一轮」。主持人会把你的选择和想法交给几位专家。写「不确定」或者说明你真正的目的也可以。专家们会再想一轮，主持人再出一份新的总结，上一版总结会留着方便对照。

讨论出结论后，可以点总结下面的「交给流程画布去做」：结论和你拍板的选择会填进流程画布的需求框，交给监工安排任务去做。

![主持人建议分三站拍摄，用户可选择两种时间分配方案之一或自己填写决定](docs/screenshots/decision.png)

## 流程画布

点「流程画布」（Workflows），选择「新建流程」。把 AI 拖到画布上，在它的框里点「加任务」，写好任务简介。**一个框就是一个 AI 的一个对话**，任务排成队列，从上到下一个一个做，所以它记得自己前面做过什么。要等另一个 AI 的结果，就从那个任务右侧的圆点拉线过来。

![流程画布里，GPT 画效果图，经用户确认后交给 Claude 制作 Figma 设计稿](docs/screenshots/workflow.png)

图中是自带的「出图 → 设计稿」（Mockup to Figma）运行前的配置。GPT 先画效果图，等你确认后交给 Claude 制作可编辑的设计稿。第二步需要在 Claude Code 中配置 Figma MCP。

- 「我的流程」里每个流程都有独立的画布、对话和项目文件夹。切换流程时只显示该流程的运行记录。点「新的运行」会沿用任务卡和连线，另开对话和文件夹。「重新开始一轮」则继续使用本次运行的对话和目录。过去的运行仍可从对应流程的侧栏打开。
- 任务可以拖动调整先后，也可以拖到别的 AI 那里。前面的任务还在等别人时，后面不用等的会先做。运行时点「看结果」，在下面写一句就能给这个 AI 再加一个任务。
- 需要同时做两件事，或者要让没参与的人来检查时，把同一个 AI 再拖一个到画布上，就是另开一个对话。监工默认用现有的对话，另开时会写明原因。
- 展开任务后，「做完」可以选确认方式：「监工帮我确认」（有监工时由监工检查，合格就往下走）、「等我确认」（做完先停下来，你看过或要求重做后才交给下一步）、「不用确认」（做完直接往下走）。
- 把 AI 拖到「监工」位置，它会先梳理需求，再逐个检查任务。每个任务最多自动打回两次。
- 有监工时画布可以是空的：直接在右边写要做什么，监工会把任务排进各个 AI 的队列、连好线。
- 监工梳理时还会按你的需求安排流程：缺的任务会加上、连好先后，每个任务的简介和确认方式也会写好。梳理完就直接摆到画布上（还没开始跑），改了什么也会列给你看；不满意可以点「撤回监工的改动」，或者直接在画布上接着改。点开始时按画布上当时的样子来。监工旁边可以选权限：「改流程先问我」（默认，排好后等你点开始）、「自动批准」（改好就直接开始，有问题要问时才等你）、「每步等我批准」（每个任务检查完都停下来等你确认）。
- 有监工的流程，右边对话框下面的输入框会跟着情况变：监工在等你回答时，写的话直接回给监工；流程跑完或在等你确认时，写哪里不满意，监工会判断是哪个任务的问题，只让那个任务和它后面的重做，你确认过的任务不会动。如果你换了某个任务要做的东西（比如从画整页效果图改成三个人物分开画），监工会把那张卡片的任务简介整段换成新的，画布上显示的永远是最新的任务，之后检查也按它；旧版本里留着当时的任务。只是小修小改的，任务简介不变。想从头再跑一遍，点「重新开始一轮」。
- 侧边对话框可左右切换、拖动调宽或收起。点「看结果」查看某个任务的输出。自建流程保存在 `data/flows/`。

## 设置与使用

每个 Roundtable 对话在 Codex「最近」里尽量只保留一个主会话，标题以 **Roundtable ·** 开头。会议检查、监工验收和总结等一次性调用用临时会话。其他 GPT 子任务运行时可能出现，结束后自动归档，需要改图或追问时由 Roundtable 恢复原会话。各角色的上下文彼此独立，完整交流和结果在 Roundtable 里查看。已有的 Codex 记录保持原样。旧版命令行不支持归档时，子任务可能留在「最近」中。

选择 GPT 时，侧栏显示「GPT · Codex 订阅」表示已确认本机 Codex 使用 ChatGPT 登录。单问、会议和流水线中的 GPT 任务都复用这个账号。登录检查失败时会停止请求。可运行 `codex login` 选择 ChatGPT 后刷新。对话百分比表示上下文占用，无法用它判断剩余订阅额度。

每家 AI 名字旁边可以直接选模型和思考强度，浏览器会记住。Claude 可选 Opus、Sonnet、Haiku、Fable，默认 Opus、Medium；GPT 固定使用 **GPT-6.3-Astra**（`gpt-6.3-astra`），默认强度 **Medium**。流程画布里每个任务和监工可以单独选，没选就跟着会议室里的。新消息和会议单独追问用当前选择，已发起的会议、流水线和重试保留原来的。强度越高越慢，也越费额度；Ultra 可能自动分派任务，消耗更多。

优先使用 ChatGPT 桌面版内置 CLI，可用 `ROUNDTABLE_CODEX_BIN` 指定 CLI。未选 MCP 时忽略用户配置，选择 MCP 时加载本机配置。

- 新建对话时点右上角「选择文件夹」，会弹出 Mac 自带的窗口，可以选，也可以新建；也能直接填完整路径。几家 AI 都能读里面的文件。对话开始后，点右上角的项目路径会在访达里打开它。
- 新建流程时会立即在 Roundtable 的 `projects/` 下创建以流程名命名的独立目录，重名时加序号。运行前可以选择未被其他流程占用的已有文件夹。点顶栏路径可在访达中打开。每个任务在当前项目目录工作，GPT 新生成的图片也会复制到这里。更改项目目录外的文件仍要先征得同意。旧记录的文件保留原位。
- 单问可以打开「可以改项目文件」，没填项目文件夹时文件写在 `data/workspace/`。外接工具（MCP）要逐个勾选，默认都关。Claude 只能改文件，不能运行命令；GPT 在沙箱里改文件和运行命令，要在沙箱外运行的命令也会先问你。
- **Gmail、日历、云端硬盘等服务**：在 [Claude 的连接器页面](https://claude.ai/customize/connectors) 或 [ChatGPT 的应用页面](https://chatgpt.com/apps) 里登录连接，回来点「外接工具 → 添加 Gmail 等服务 → 重新检查」。Roundtable 不经手登录信息。Claude 查看内容可以直接做，发送、修改、删除要你点同意；GPT 只能查看。没勾选的服务两家都用不了。
- 「可以用 Chrome」只有 Claude 有，默认关，需要装好 Claude 的 Chrome 扩展。它每次操作网页前都会列出要做什么，你点「同意这一次」才会执行。同一时间只有一个任务能用 Chrome。
- 开会时把 AI 拖到「主持人」位置，设最少和最多讨论几轮。只会讨论，不会改文件。
- **附件**：点「附件」、拖进来、粘贴截图，或者在文字里直接写路径（文件和文件夹都行，文件夹只能写路径）。支持图片（含 iPhone 照片）、PDF（扫描件会转成图片，最多前 10 页）、Word、Excel、PPT、文字和代码文件，每个最多 50 MB。文件会复制一份到 `data/uploads/`，内容会发给你选的 AI。PDF、旧版 Word、iPhone 照片靠 macOS 自带的工具转换，其他系统上读不了。旧版 Excel（.xls）、音频和视频读不了。
- 一家 AI 的对话用到 85% 时会自动压缩，然后接着做；实在放不下就换到新对话，带上之前的内容。聊天框上能看到「对话已用百分之几」。
- **中途提问**：AI 做到一半发现缺少关键信息，会停下来，在它的卡片上出现填写框。可以点选项、自己写、加附件，也可以跳过让它自己判断，填完它接着做。单问、会议、追问和流水线都可以，画图的任务除外（画完可以提意见重画）。等你回答时不耗额度。
- 「思考过程」以各家命令行肯给的为准：Claude 给思考摘要（简单问题可能没有，有时是英文），GPT 给进度说明。
- 对话和图片存在本机的 `data/`。左边列表里鼠标移到会话上，点 × 删除，图片和附件副本会一起删，不能恢复。
- 更新前先备份 `data/`，停止旧服务后再启动新版。请勿将服务开放到公网或给别人共用。

### 语音输入

装好下面两样，输入框旁边会出现「语音」按钮。点一下开始说，再点一下停，文字会放进输入框，不会自动发送。转文字全在这台电脑上做，录音用完马上删掉。每段最多 5 分钟。

1. 运行 `brew install whisper-cpp ffmpeg`。
2. 下载一个 [whisper.cpp 模型](https://huggingface.co/ggerganov/whisper.cpp/tree/main)，放进 Roundtable 的 `models/` 文件夹。中文推荐 `ggml-medium.bin`（约 1.5 GB）。已经有模型的，可以用环境变量 `ROUNDTABLE_WHISPER_MODEL` 写上它的完整路径。

装好后刷新网页，第一次用时浏览器会问能不能用麦克风。手机上请用键盘自带的听写。

## 给 AI 的安装步骤

<details>
<summary>展开 macOS 安装清单</summary>

先确认需要使用哪些助手，只安装和检查用户需要的工具。

**规则**

- 先检查，已经装好的就跳过，不要重装或升级。
- 不要用 `sudo`，不要修改 `~/.claude`、`~/.codex` 里的配置，不要读取或索要任何密码、令牌、API Key。
- 登录由用户本人在浏览器里完成。
- 不要把服务改成外网能访问。
- 用户如果要用于公司或赚钱，告诉对方许可证不允许，见 [LICENSE](LICENSE)。

**1. 检查电脑**

运行 `uname -s`，应为 `Darwin`。其他系统没有测试过，先告诉用户，再问要不要继续。

**2. Node.js 20 以上**

运行 `node -v`。没有或低于 20 时：有 Homebrew 就运行 `brew install node`；没有就请用户从 https://nodejs.org 下载 macOS 安装包，双击安装，完成后再检查一次。

**3. Claude Code**

```bash
export PATH="$HOME/.local/bin:$PATH"
claude --version || curl -fsSL https://claude.ai/install.sh | bash
claude auth status
```

最后一条退出码不是 0 就是没登录：请用户打开「终端」运行 `claude auth login`，在浏览器里登录。命令找不到时用完整路径 `~/.local/bin/claude`。

**4. Codex**

装了 ChatGPT 桌面版就自带，Roundtable 会自己找到，不在 PATH 里也没关系。先找一下：

```bash
CODEX="$(ls -d /Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex \
  /Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex 2>/dev/null | head -1)"
CODEX="${CODEX:-$(command -v codex)}"
if [ -n "$CODEX" ]; then "$CODEX" login status; fi
```

- 找不到：运行 `curl -fsSL https://chatgpt.com/codex/install.sh | sh`，再找一次。
- 要看到 `Logged in using ChatGPT` 才算好。否则把上面找到的完整路径告诉用户，请对方在「终端」运行 `"那个路径" login`，选择用 ChatGPT 登录。用 API Key 登录不行。

**5. 下载项目**

放到 `~/Documents/roundtable`。这个文件夹已经存在时不要覆盖，先看里面是什么。

```bash
cd ~/Documents && test ! -e roundtable && test ! -e roundtable-main && test ! -e roundtable.zip \
  && curl -fL https://github.com/Sparta-FrontEnder/roundtable/archive/refs/heads/main.zip -o roundtable.zip \
  && unzip -q roundtable.zip && mv roundtable-main roundtable
```

不需要 `npm install`，没有其他依赖。

**6. 启动**

```bash
open ~/Documents/roundtable/start.command
```

它会打开一个终端窗口和网页。如果提示端口被占用，先看是谁在用，不要直接关掉用户的程序，可以换端口：`cd ~/Documents/roundtable && PORT=4318 npm start`。

**7. 检查**

```bash
curl -s http://localhost:4317/api/setup
```

按实际端口查询。所需助手的 `found` 应为 `true`，`loggedIn` 不能为 `false`，并且没有登录提示（`hint`）。有提示就照着处理，然后刷新网页。

**8. 交给用户**

告诉用户：网页地址是 http://localhost:4317 ；以后双击 `start.command` 启动；先用「单问」发一句“你好”试试；用的是自己账号的额度，开会会调用很多次 AI，更费额度。

**以后更新：** 重新下载一份，保留旧文件夹里的 `data/`（聊天记录和图片都在里面），其他文件换成新的，再重新启动。动手前先备份 `data/`。

</details>

## 加一家新的 AI

在 `src/adapters/` 里放一个新文件，照着 `claude.js` 写，接口说明在 `index.js` 开头。会议室和流水线不用改。

## 账号、额度和条款

- Roundtable 只启动你本机安装的官方命令行，每个人用自己的账号。它不提供登录，不读取、不保存登录令牌，也不转卖或共用额度。
- 会用掉你自己的额度。开一次会要调用很多次 AI，两家讨论 2 到 5 轮是 8 到 16 次。
- 使用订阅账号前，请确认你的账号和用途符合服务商对第三方界面的要求。可查阅 [Claude Code 法律与合规](https://code.claude.com/docs/en/legal-and-compliance) 和 [OpenAI 使用条款](https://openai.com/policies/terms-of-use/)。
- 本项目是独立开发的，与 Anthropic、OpenAI 没有隶属、合作或背书关系。Claude、Claude Code、ChatGPT、GPT、Codex 等名称归各自的公司所有，这里只用来说明能接哪些工具。

## 状态

原名 Dual AI Council。早期版本（0.1.0），可能有问题，也可能随时改动。

- [开发计划](docs/PLAN.md)
- [第 1 步：出图验证](docs/STEP1-image-test.md)

## 许可证

[Roundtable 个人使用许可证](LICENSE)：**仅供个人使用，严禁商用**。源码公开，可以自己修改，也可以免费分享给别人个人使用，但必须附上同一份许可证。因为禁止商用，它不属于通常所说的“开源许可证”，准确的说法是“源码公开”（source-available）。

## 网页里用到的素材

都放在 `public/`，不从外网加载：动画 [GSAP](https://gsap.com)（GSAP 标准免费许可）、图标 [Phosphor Icons](https://phosphoricons.com)（MIT）、字体 [Noto Sans SC](https://github.com/notofonts/noto-cjk) 和 [Roboto Mono](https://github.com/googlefonts/robotomono)（OFL）。首页的圆桌图由 AI 生成。第三方素材各按自己的许可，见 [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md)。
