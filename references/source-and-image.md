# 本地优先：来源、注音与图片衔接

## 准备本地记录

```bash
python3 scripts/poem_library.py prepare '咏鹅' work/yong-e
python3 scripts/poem_library.py prepare '咏鹅' work/yong-e-no-pinyin --no-pinyin
python3 scripts/poem_library.py prepare '卜算子' work/busuanzi --author '陆游'
```

已有索引直接复用。仅当 `dependencies/gushi_k12/` 有本地正文快照时才自动建库。公开版只保留来源清单，可按 [README](../README.md#本地诗词检索) 导入已获授权的数据。没有索引和快照时，优先使用用户提供的正文，只有诗名时走下方未命中流程。快照校验失败时先恢复原文件，保留已有索引和修订。

先匹配标题与作者，再调用拼音库；同题异作返回 `needs_selection`，可用返回的 `--id` 指定记录。未命中或无可用索引返回 `needs_web_search`；两种情况均不生成任务、不调用拼音库。`--no-pinyin` 路径完全不依赖 Node.js。新任务必须使用空目录，已有成果不覆盖。

本地匹配采用当前库内正文与修订，不再核验。精确题名优先；只输入词牌而有多首作品时，结合作者、诗句或册次确定正文。不能把不同首《绝句》《卜算子》混在一起。

## 仅未命中时读取网络

Agent 用可用搜索工具打开实际详情页，将读到的内容保存为如下 JSON。实际任务必须填真实值：

```json
{
  "title": "实际题名",
  "author": "实际作者",
  "dynasty": "实际朝代",
  "content": ["实际正文第一句。", "实际正文第二句。"],
  "translation": "已读取的译文；没有时可省略该字段",
  "source": {"citation": "实际来源名称", "url": "实际详情页 URL"}
}
```

运行 `python3 scripts/poem_library.py prepare-file SOURCE.json JOB`，无拼音时附加 `--no-pinyin`。用户指定原文可用同一格式，source.locator 记录附件或输入定位，追加 `--source-type user`。网页没有注音不阻塞，拼音统一来自 pinyin-pro 与本地修正。

## 任务与图片输出

朝代展示和默认朗读采用简称，例如「汉」「唐」「宋」「元」「明」「清」。索引保存规范展示值及原始记录，来源中的「唐代」「汉代」等仍可查阅。两汉、五代、近代、现代等完整时期名称按原值保留。

prepare 输出 `poem.json`（`validation_mode: source`）、`scene.json`（静态图默认空图层）、`selected-source.json`。来源真实保留，`source.verified: false` 只是表示没有做教材核验，普通来源模式可直接使用。教材核验的适用条件见[主 Skill](../SKILL.md#正文与拼音路由)。

默认 `show_pinyin: true`，生成 title_pinyin、每句 pinyin 与轻声位置；关闭时这些字段省略，渲染器不读取。无法识别的字为 null，排字前直接补本地读音，不能把 null 当拼音画出。多音字选项仅供发现问题时修正，不触发逐首核验。

补齐朝代与简短幼儿释义，按 scene.layout 在整页连续水彩场景中保留浅色低细节文字区，生成无字底图后，运行 `poetry.py poster JOB`。构图遵循 [美术与局部运动](art-and-motion.md)，不把留白理解为半页空纸。入口自动选择渲染解释器；此步骤不用配音、时间轴或 FFmpeg。图片输出 `outputs/<输入哈希>/poster.png`，`outputs/current-image.json` 指向本次图片，与视频指针分开。

## 直接修正本地库

先用 search 得到记录 ID，将需要修改的字段写入任务内补丁 JSON，再执行：

```bash
python3 scripts/poem_library.py correct 'poems.json:1' work/correction.json
```

补丁只写要改的字段，如 `{"author":"修正后的作者"}` 或 `{"content":["修正后的正文。"]}`。拼音按当前原始 content 数组位置写 `pinyin_override`：title 为标题音节数组，lines 为逐段数组，null 表示该段仍用机器注音。非 null 数组必须与对应汉字逐字匹配；改正文时同步更新修正拼音或将 pinyin_override 设为 null。

correct 立即更新 SQLite 和本地修订记录，标题/作者改动同时更新索引，后续检索及新图片使用修正结果。相同上游快照重建会重放修订；上游原条目变更或消失时保留原库并报告冲突，避免错贴到另一首诗。本地修订保存在 SQLite 中，请单独备份该文件，勿直接改动内置快照。

已生成任务和图片不自动改写。修库后在新的任务目录重建，或在明确调整该任务时同步修改 poem.json 再导出，原版本保留。
