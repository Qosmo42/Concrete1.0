# 当前架构

本包由 Codex Agent 编排，无 Web 服务或云端鉴权。按需创建的本地 SQLite 索引负责诗词标题检索，不参与成片验收。Agent 输入古诗 → 本地匹配直接采用，未命中才联网 → 默认 pinyin-pro 注音，无拼音则跳过 → 内置生图生成无字插画 → Pillow 确定性排字输出 PNG。视频任务另外使用图层、童声、时间轴与 FFmpeg。本项目的诗名输入默认进入视频路线。

`install.sh` 将技能运行文件复制到宿主的技能目录，不携带本机任务、密钥和已安装的依赖。普通安装保留本机可选的诗库快照和参考图。`--public --target` 仅向全新目录导出公开文件，在临时目录用 `validate_package.py --public` 检查，成功后才移至目标目录。个人话题配置保存在 `local/publish-topic.txt`，不进入公开版。启动制作前，`setup.sh --python-only` 引导 Python。查库入口只在需要注音时检查 Node.js 和本地模块。统一制作入口在配音、静态排版或视频处理前分别调用 setup，复检后切换解释器，安装日志写入标准错误，标准输出保留任务 JSON。宿主生图、可选媒体服务和本地诗词数据不属于系统依赖。

common.py 维护输入契约、SHA256 和媒体探测；setup.py 检测/复用/安装依赖并写用户级 runtime.json；voice.py 只调用本地 MLX/PyTorch VoxCPM2，独立语音环境；render.py 管理字体覆盖、文字框、运动包络与帧合成；poetry.py 是统一入口，负责验证与绑定人工/Agent 审核记录。

配音按 `scene.json.child_cast` 中实际出镜的儿童选择一位朗读者：逐人记录实际出镜的儿童，同性别也分别列出。唯一出镜的儿童是女孩时用女童声；男童单人、多个孩子或没有儿童时均用男童独读。成人陪伴不计入儿童人数。标题、朝代、作者与正文共用音色，产出一条干声和实测句段时间轴。

文字不进入生图模型。图层素材由 Codex 内置图像工具生成，程序只排版、变换、合成，不擅自重绘。setup 可以联网安装公开依赖；voice 运行强制离线。依赖与素材下载不授权上传、发布或共享。

任务数据保存在安装目录外。配音和渲染使用不同缓存，最终视频按输入与引擎哈希存版本；检查拒绝过期音频时间轴、素材或视频。完整解码、文字结构检查和听感/语义检查分开，不伪造验收结果。

仅在显式 textbook 模式下应用以下教材核验：规则来自 dependencies/handle-drawn-ancient-poems-illustrations 的完整文档快照，通过 references/poem-validation.md 限定为内容校验用途。原技能的海报生成流程不会替代 Living Poem 的视频流程。poem-check.json 由 Agent 根据实际来源写入并在主流程复核，common.py 在配音、预览和渲染前检查记录状态、来源/依据、未解决项及正文哈希；记录也参与成片输入指纹。它不具备自动查证教材事实的能力。

可选媒体客户端 `scripts/media.py` 与 `scripts/media_api/` 源自 digital-human-studio，可读项目根目录已忽略的 `.env`，支持任务计划、提交、断点轮询及下载；生成的视频尚未接入最终画面合成。默认诗文渲染与本地配音不依赖媒体账号。

可选 F41–F50 手写字形使用 `scripts/lettering.py` 和 `assets/lettering/` 的主参考/校准图及规则，Agent 用生图生成诗名和正文的逐字透明图层并目视核验；renderer 按字槽合成且保留拼音与逐句高亮。scene.json 中的字图路径和逐字核验记录绑定到合成指纹；默认不设置 lettering，仍沿用原有宋体。结构/哈希检查不能证明图中汉字正确。

百度查询由 `scripts/baidu_poem.py` 只读执行：仅在页面提供完整唯一匹配的逐字结构化数据时输出未验证候选；动态卡片不可读取时明确返回待页面核对。预生成核验与完成后真实画面的逐字视觉核验分开。脚本对拼音格式的检查不证明某字读音正确。

本地查询由 `scripts/poem_library.py` 负责。公开仓库仅含 `dependencies/gushi_k12/manifest.json`。本机有完整快照时首次使用自动建库，也可用 `build` 指定有权使用的上游 `src/data` 目录。没有独立清单时使用随包清单校验正文哈希，在 `work/poem-library/` 创建 SQLite 索引。没有索引和快照时，`prepare` 返回 `needs_web_search`，助手优先使用用户提供的版本，必要时按题名查找。已有库或显式指定的其他库不会自动重建。search 以只读方式查询标题和作者，保留来源版本与原始记录。两份诗文 JSON 分别索引，其他选集和诗人生平 JSON 原样保留。SQLite 同时保留 local_edits 修订，correct 更新正文、索引和本地拼音修正；build 对相同上游原记录重放修订，上游发生冲突则保留原库。安装包不含开发用 Git 克隆、SQLite 文件或个人修订。

命令行检索默认通过 stdin/stdout JSON 调用 `scripts/pinyin/annotate.mjs`，使用项目内固定版本 pinyin-pro 按句段生成标题和正文注音；不上传数据、不执行 shell 拼接、不回写索引。`--no-pinyin` 保留纯 Python 检索能力。注音结果带引擎版本、多音字候选、未识别字位置与未核验状态；“一／不”使用本调，与朗读变调分开。该模块不设置 source.verified，也不生成核验通过报告。普通 source 模式接受候选注音。教材核验模式另行验证正文及注音。

prepare / prepare-file 创建 source 模式任务。show_pinyin 控制是否调用注音库及是否排版拼音；poster 使用无音频的 Painter，不要求动态图层，输出独立 current-image.json。旧任务缺省仍为 textbook 模式，保留原校验记录约束。

本地 Painter 支持 scene.frame_sequence，按输出帧序号切换整幅无字画面，再合成文字。各姿态图参与视频输入哈希，海报只读首帧。

核心渲染与定制混音共用 `scripts/music.py`。选曲读取随包及可选本机选段目录，匹配诗文和动作剧本，以 SQLite 保存同任务选曲和同分轮换。录音哈希与选段范围参与视频指纹。

连续图片任务可通过 `scripts/sequence.py` 从曝光轨道合成整段无字画面。剧情互动组共享轨道，环境资产按遮挡关系叠加。该脚本验证轨道时长并从第 0 帧连续输出至配音结束。
