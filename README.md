# Living Poem｜古诗绘本动画

在 Codex 中输入古诗词，先查本地库，未命中再联网；默认用 pinyin-pro 注音并支持无拼音。本项目内仅输入诗名、正文或教材截图时默认制作带朗诵的绘本动画。独立调用且未指定成品类型时输出绘本图。

这是可安装的 Agent Skill 与本地制作工具包，不是独立网页应用。Codex 负责诗意理解、内容核对、美术设计与内置生图；本地 Python、Pillow、VoxCPM2 和 FFmpeg 负责声音、排版、动画与导出。

儿童跟读视频默认在正文相邻两句间留约 2 秒，已录入的静音计入间隔。亲子定格采用共同姿态、逐人验收，详见[多人动作验收](references/job-format.md#多人动作验收)。

诗词检索接入了 [xuegushi/gushi_k12](https://github.com/xuegushi/gushi_k12)。**公开版只提供来源和校验清单**，可直接使用自己的诗文或教材截图，也可[配置本地诗库](#本地诗词检索)后离线查诗。

## 安装与使用

从 [GitHub 仓库](https://github.com/ban-ge/living-poem) 克隆并安装：

```bash
git clone https://github.com/ban-ge/living-poem.git
cd living-poem
bash install.sh
```

如果已下载 ZIP，解压后进入含 `install.sh` 的目录，直接运行 `bash install.sh`。

默认安装到 `${CODEX_HOME:-$HOME/.codex}/skills/living-poem`。使用其他支持 Skill 的工具时，可把安装目录指定为它的技能目录下的 `living-poem`，例如：

```bash
bash install.sh --target "$HOME/.agents/skills/living-poem"
```

安装会复制脚本、规则、字体和授权素材。若从私人离线版安装，也会复制该版本中的诗库快照和系列参考图。密钥、任务、运行缓存和个人声音均不随安装复制。目标已链接到本项目或文件相同时直接复用；已有其他版本或用户修改时停止，保留原目录。安装后可在新会话中调用：

```text
使用 $living-poem，把《游园不值》做成儿童朗诵水彩动画。
```

### 按需安装依赖

安装 Skill 时不下载模型。运行时先检查已有环境，只补当前任务缺少的工具，安装后复检并继续原任务。直接使用脚本时，先在安装目录运行 `bash scripts/setup.sh --python-only` 确保 Python 3.10+ 可用。

| 触发条件 | 自动检查与补装 |
|---|---|
| 有实际注音内容 | Node.js、pinyin-pro 3.28.1。无拼音任务跳过 |
| `poetry.py poster` | Pillow、fontTools、中文字体 |
| 视频渲染与验收 | 渲染环境、NumPy、FFmpeg 和 FFprobe |
| 首次本地配音 | 视频依赖、语音环境和 VoxCPM2 权重，缓存未命中时可能下载数 GB |

只检查环境可运行以下命令。去掉 `--check` 可提前补装对应依赖。完整视频检查不含可选的自动注音。

```bash
bash scripts/setup.sh --check --pinyin
bash scripts/setup.sh --check --poster
bash scripts/setup.sh --check --render-only
bash scripts/setup.sh --check
```

系统工具需要已有 Homebrew（macOS）或 apt/dnf（Linux、WSL）和相应权限。安装脚本不会绕过系统授权，不能代装宿主的生图能力。网络、权限或软件源受限时会报告阻塞项，解决后重试原命令。详见[依赖清单](references/dependencies.md)。

生图后打开实际原画，逐项检查诗句与季节环境、系列水彩画风、脚底或坐面的支撑、手势与视线，按[原画检查](references/job-format.md#原画检查)保存任务记录。运行 `python3 scripts/poetry.py check-art JOB`。标准配音、排版和渲染入口及成片签收会校验本次原画与诗文。换图后需要重新看图。

## 选择动画方案

- “用连续图片把《咏鹅》做成定格动画”会按朗诵节奏生成一组无字姿态图，在本地依次切换画面、叠加诗文并编码为 MP4。动作密度由姿态图数量和时间间隔决定。[任务字段与示例](references/job-format.md#连续图片定格动画)
- “用图生视频做《咏鹅》”沿用单张插画驱动完整镜头的流程。续作沿用已选路线。新视频任务未指定方案时使用本地连续图片。

两条路线都先用 GPT 生成完整无字原画，再按实际画面盘点可动对象、触发条件与相互回应，结合朗诵时间写成[共用动作剧本](references/art-and-motion.md#共用动作剧本)。连续图片路线借鉴 lemo-animi 的动作表，将节拍展开为姿态和曝光轨道。图生视频用同一原画与节拍编写完整镜头提示词。[参考项目](https://github.com/lemomo-ai/lemo-animi)

## 图生视频账号配置

可在 Skill 根目录创建 `.env`，参照 `.env.example` 填写 `LIVING_POEM_VIDEO_API_KEY` 与 `LIVING_POEM_VIDEO_BASE_URL`。它被 `.gitignore` 排除，`scripts/media.py` 自动读取，终端已设置的环境变量优先；不要将真实 Key 放入聊天、任务 JSON 或公开包。`providers.example.json` 的 Flatkey / Grok Imagine 模型及接口参数来自数字人口播项目的已有配置，并非 Seedance 配置；实际模型权限与费用需要在平台确认。

`python3 scripts/media.py plan TASKS.json` 本地预览参数，不上传也不计费；`run --execute` 才会上传参考图并提交生成，保留任务 ID 用于断点续查。参考图、提示词和输出属于第三方处理，先明确生成范围及费用，再发起。任务提交结果不明时不要盲目重试。当前媒体客户端可以生成并下载视频，但视频接入最终诗文合成流水线尚未完成，不能宣称一键全场景动画已可用。

## 文字样式

目前生成图片或视频时拼音默认使用 [OpenMono Regular](assets/fonts/OpenMono-Regular.ttf)，中文使用随包的[霞鹜文楷常规体](assets/fonts/LXGWWenKai-Regular.ttf)，可通过 `POETRY_FONT` 指定其他字体，不展示字体预览或等待选择。F41～F50 参考资料仍保留，仅在用户明确要求指定样式时使用；它们是手写风格参考，不是可安装的字体文件，字形需要逐字核验后合成。

```bash
python3 scripts/lettering.py list
python3 scripts/lettering.py plan work/my-poem --style F46
```

选择、生成、核对和 scene.json 字段见 [手写样式](references/lettering.md)。

## 实际制作

### 本地诗词检索

诗库来源为 [xuegushi/gushi_k12](https://github.com/xuegushi/gushi_k12)，上游注明数据来自[学古诗](https://xuegushi.com)。[对接版本](https://github.com/xuegushi/gushi_k12/tree/01261207aca123d783d542b6857682e3ac860cda/src/data)含 2,274 条诗文记录，包括同名作品和重复来源。该版本未声明数据再分发许可，项目的 MIT 许可证仅覆盖本项目代码。公开仓库仅保留[数据来源、版本与 SHA-256](dependencies/gushi_k12/manifest.json)，不附带原始数据，也不会在安装时下载诗库。

**没有本地库也能使用。** 提供原文或截图即可。只有诗名时，`prepare` 返回 `needs_web_search`，由助手按需查找来源。检索结果仍需按任务要求核对教材版本。

**可选离线检索。** 如已获授权使用上述版本，将下方路径替换为本地检出的 `src/data` 目录，在安装后的 Skill 根目录执行。脚本会核对两份正文文件的 SHA-256，校验通过后建立 SQLite 索引。

```bash
python3 scripts/poem_library.py build /path/to/gushi_k12/src/data
python3 scripts/poem_library.py search '登鹳雀楼' --author '王之涣' --no-pinyin
```

索引建好后直接复用，源站不可用时也能查诗。若本机已有完整的私人离线快照，首次查诗会自动建库，可用 `python3 scripts/poem_library.py build` 重建。使用外部数据目录时，重建需再次指定该目录。纯离线查正文加 `--no-pinyin`，首次安装注音依赖可能需要联网。

默认索引为 `work/poem-library/library.sqlite3`，可用 `--db` 指定位置。支持部分标题，忽略标题空格与标点，完整标题优先；暂不转换简繁体或识别错别字。返回正文、作者、现有年级/册次及精确来源；`--full` 额外返回译文、注释等原始字段。相同标题不同作者或不同来源记录分别保留，`total` 为匹配记录数，默认最多返回 10 条，可用 `--limit` 调整。同一作品在两个文件中出现时可能返回两条。

本地命中直接采用，不再核验或联网复查。用 `correct ID PATCH.json` 修正本地正文、作者或拼音，修订随相同上游快照重建保留。原始下载快照作备份。异常学期为 null，年级 0 不代表幼儿园。详见[本地数据与图片流程](references/source-and-image.md)。

自动注音会先检查 Node.js 和指定版本的 pinyin-pro。缺包时优先用 pnpm 按锁文件安装，仅有 npm 时按 package.json 的固定版本安装，均禁用依赖生命周期脚本。安装后可离线注音。仅查正文可用 `--no-pinyin`，不需要 Node.js。`search_library()` 在索引就绪后只读检索，`annotate_results()` 负责按需注音。

返回的 `pinyin` 对象包含引擎版本、参数、`title` 和逐段 `lines`。每段保留原文，`pinyin` 数组只对应汉字，标点、空白和英文不占音节位置；`neutral_tone_positions` 标识轻声，`polyphonic` 列出引擎发现的多音字及所选读音。无法注音的汉字占位为 null，并写入 `unresolved`，整体状态为 `partial`。完整自动结果也仅为 `candidate`、`verified: false`。注音按原有句段上下文执行，关闭“一／不”变调，保留 ü 和声调；不保证古诗多音字、通假字或教材指定读法准确。生成结果只随查询返回，不修改原始 JSON、SQLite 或既有制作任务。

`scripts/pinyin/readings.json` 保存有来源的精确词句修正，目前仅修正《咏鹅》“曲项向天歌”的 qū；查询结果的 `corrections` 返回实际命中的词条与来源。发现其他错误时用 correct 修改本地记录的 pinyin_override，优先于机器读音；不因候选状态增加核验阶段。

### 直接制作图片

```bash
python3 scripts/poem_library.py prepare '咏鹅' work/yong-e
python3 scripts/poem_library.py prepare '咏鹅' work/yong-e-no-pinyin --no-pinyin
```

本地唯一命中返回 prepared，写入 poem.json、scene.json、selected-source.json。needs_selection 表示需区分同题异作；needs_web_search 时由 Agent 联网打开详情页，再用 `prepare-file SOURCE.json JOB` 接入同一流程。无拼音时不调用、不检查 pinyin-pro。

补齐幼儿释义，生成整页连续水彩场景 assets/background.png，景物自然延伸到四周，按 scene.layout 保留浅色低细节文字区，再执行 `python3 scripts/poetry.py poster JOB`。不需要配音、时间轴、动态图层或教材核验报告；图片由 outputs/current-image.json 定位。明确要求视频时才执行后续视频命令。

生成的图片、任务素材、音频、视频、诗词索引和个人修订放在 `work/`、`outputs/` 或 `local/`，这些目录已被 Git 忽略；个人角色与画风图放在 `assets/style-reference/`，系列话题可写入 `local/publish-topic.txt`，均不进入公开导出。`.gitignore` 不会自动取消对已跟踪文件的跟踪。

### 网络候选与视频制作命令

`python3 scripts/baidu_poem.py 咏鹅` 可尝试百度搜索；百度教育的动态卡片当前不保证可由脚本读取。通过可用搜索工具找到百度汉语详情链接后，使用 `--detail-url` 抓正文和逐字拼音。示例：

```bash
python3 scripts/baidu_poem.py 咏鹅 --detail-url 'https://hanyu.baidu.com/shici/detail?pid=5285c5bc370b4ce1a3dfa72c909ac4fb'
```

实测该条目可提取《咏鹅》逐字注音；同名详情可能无拼音，脚本会返回 partial，绝不把猜测标成已核验。百度搜索在当前环境出现安全验证，无法保证仅靠 Python 从诗名直接定位链接。通过浏览器读取实际内容或使用权威替代来源，不能把返回搜索地址当作诗文核验结果。

prepare 初始设置 `validation_mode: source`。普通来源模式保存选中记录。用户指定教材或本项目教学成片需要核验时，按[教材核验流程](references/poem-validation.md)补齐记录并设置 `textbook`。未设置模式的旧任务沿用 `textbook` 行为。

Agent 按 SKILL.md 采用正文并建立任务，生成 `poem.json`、`scene.json` 与无字底图；分层微动使用动态图层，定格动画使用连续图片。`examples/` 是结构示例，没有附带可直接交付的图片；来源状态默认未核对，不能直接把它改为已核对而不查证。

```bash
python3 scripts/poetry.py voice work/my-poem
python3 scripts/poetry.py check work/my-poem
python3 scripts/poetry.py preview work/my-poem
python3 scripts/poetry.py render work/my-poem
python3 scripts/poetry.py verify work/my-poem
```

看图、播放并试听后填写 `review.json`，再执行 `finalize`。生成器输出版本位于任务 `outputs/<输入哈希>/`，`outputs/current.json` 指向当前版本，旧视频保留。视频、数据、图层、字体与引擎参与缓存校验。音频缓存独立，改字号无需重新生成声音。

配音和验收优先使用 `scene.json.narrator_override`（`boy` 或 `girl`），本系列新片由 Skill 指定 `boy`。未设置时根据最终画面的 `scene.json.child_cast` 选择一位朗读者，例如 `["女孩"]`、`["男孩", "女孩"]` 或 `[]`。逐人记录实际出镜的儿童，同性别也分别列出。唯一出镜的儿童是女孩时用女童声；男童单人、多个孩子或没有儿童时均用男童独读。成人陪伴不计入儿童人数。旧任务缺少该字段时读取 `child_voices`，两者都缺失时使用男童声。音色参考来自 `local/child-voices/profiles.json` 中对应的 `file` 和 `transcript`。未配置参考时按描述合成，显式指定 `voice.design` 时使用指定的音色描述。

视频工作流结合原画分析与实测朗诵时间轴编排动作和高亮；图生视频要求一次生成完整镜头，不能按诗句分段拼接，再合成并检查动作与声音的对应。模型不能覆盖完整时长时须报告限制。默认根据诗意选择适合的中式器乐纯音乐，保持朗诵清晰并记录音乐来源和许可；核心渲染自动按诗文和动作剧本选择具体录音的舒缓选段；定制视频用同一选择器 `scripts/music.py` 混音并输出署名。具体用法见[中式器乐配乐](references/poetry-and-voice.md#中式器乐配乐)。当前实现：中文/拼音排版、标题及朝代作者与正文的句段高亮、摆动/漂移/一次性事件、合成童声音色设计和参考复用、按真实句段采样长度同步、MP4 编码与完整解码检查。逐句生成可以同步句段，但跨句韵律和儿童音色仍需试听；短诗默认全诗同屏。voice 生成句段时间，核心渲染可读取核对后的 [char_starts](references/job-format.md#逐字跟读) 逐字跳读并累计着色。只有句段时间时保留句段高亮。新建带拼音任务在朝代已知时也生成署名候选注音。署名按 `〔朝代〕 作者` 同行居中，核心渲染检查上下净空。外部图生视频的成片合成也由 Agent 编排。

不支持或未自动完成：单张扁平图自动拆层、真实人物行走/转身、通用图生视频、字级强制对齐、自动判断诗词事实正确性。Codex 内置生图必须在所在环境实际可用；登录 Codex 并不保证所有安装方式都提供该工具。缺少工具时准确报告，不静默索取额外 API Key。

连续图片动画按曝光表从朗诵开头合成至结尾。使用 `scripts/sequence.py` 检查单一姿态停留并输出无字 PNG 序列，见[连续图片定格动画](references/job-format.md#连续图片定格动画)。

定制视频或重新混音后，运行 `python3 scripts/poetry.py finalize JOB --video 最终MP4`。验收记录格式见[成片验收](references/job-format.md#成片验收)。

## 准备公开发布

用 `bash install.sh --public --target outputs/github/living-poem` 导出到全新目录。导出时自动检查来源清单、文件引用和常见敏感信息，详见[发布检查](docs/OPEN_SOURCE.md)。普通安装和私人离线包可能包含本机素材，请勿直接上传。

## 验证

```bash
RENDER_PYTHON="$(bash scripts/setup.sh --check --render-only | python3 -c 'import json,sys; print(json.load(sys.stdin)["render_python"])')"
"$RENDER_PYTHON" -m unittest discover -s tests -v
python3 scripts/validate_package.py
python3 -m compileall -q scripts tests
pnpm --dir scripts/pinyin test
```

测试使用合成图形和测试音验证工程行为，不是用户成片或童声听感验收。平台验证状态见 [验证记录](docs/VALIDATION.md)。

## 目录职责

- `install.sh`：命令行安装入口。
- `SKILL.md`、`agents/`：Agent 入口与发现元数据。
- `references/`：教材校验接入、童声、美术、运动、格式与安装规则。
- `dependencies/gushi_k12/manifest.json` 记录可选诗库的版本、来源与文件哈希。原始数据仅在本机保存。
- `dependencies/handle-drawn-ancient-poems-illustrations/`：原古诗技能的内置快照、引用文件与来源哈希。
- `scripts/`：安装、声音生成、排版渲染、检查与验收。
- `examples/`：可编辑的任务数据结构。
- `tests/`：缓存、时间轴、运动边界、字体及真实编码回归。
- `docs/`：架构、当前范围、验证和发布说明。

本项目参考 sweety-handdraw-video 的“独立技能包、依赖检测、本地配音、可验证合成”组织方式，采用适合古诗动态绘本的独立实现；没有将其全部手绘/手写/广告功能搬入。参考链接和第三方许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。发布前按 [开源检查](docs/OPEN_SOURCE.md) 审核，不包含模型、个人声音、第三方视频或聊天全文。
