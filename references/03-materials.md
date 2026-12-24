# Stage 4–5 材料流水线与交付

所有命令里的 `<PROJECT>` 为项目目录，`<APP>` 为源码目录，`<全称>` 为软件全称，`<PY>` 为带 python-docx / pypdf 的 Python 3.10+。脚本都在 `<PROJECT>/工具/`（由 init_project.py 复制）。

## 一、合规数字速查

| 项 | 要求 / 本流程取值 |
| --- | --- |
| 源程序鉴别材料 | 前 30 页 + 后 30 页；不足 60 页交全部（本流程要求源码够，始终走 60 页） |
| 代码每页行数 | ≥50 行；版式实测约 56 行/页（8pt、固定行距 13pt、A4 四边 1.8cm） |
| 代码折行 | 单行 ≤90 显示列（全角按 2 列，Tab 展 4 空格）；纯空行剔除；文件切换插 `// File: <相对路径>` 一行 |
| 代码行距/字号 | Consolas + 宋体 8pt；行距固定 13pt；段前段后 0 |
| 页眉 | 左：`<软件全称> V1.0`；右：`第 N 页`（PAGE 域）；9pt 宋体；代码文档与手册一致；后 30 页页码从第 31 起 |
| 代码页数仲裁 | 排版引擎实测：前/后两份必须各为 30 页（不能用估算值交付）。后端自动选择：装了 Word 用 Word；没装用 LibreOffice 转 PDF 数页，报告注明 engine |
| 代码材料总行数 | 由 `calibrate_code.py` 二分标定：Word 后端某次 1676 行 = 30 页（约 55.9 行/页）；LibreOffice 后端某次 1680 行 = 30 页（56 行/页）。不同引擎边界略有差异，所以标定与复核必须同一后端 |
| 操作手册 | A4 四边 2.5cm；正文宋体 10.5pt；行距 1.25、段后 4pt、首行缩进 2 字符；图片宽 13.2cm 居中；标题黑体；页眉同上 |
| 手册行密度 | Word 的 行数/页数 平均 ≥30 行/页（某次实测 632 行 / 21 页 = 30.1）。无 Word 时 LibreOffice 渲染的文本行估算会略低（同份手册 23 页、约 27.8 行/页），verify_all 记为观察项并在报告注明，提交前应在 Word/WPS 复核 |
| 申请表 | 23 项必填（另有 软件简称、首次发表日期 选填）；主要功能 500~1300 非空白字符；开发目的等 6 项 ≤50 字；技术特点正文 ≤100 字；编程语言 ≤120 字；源程序量、页数为纯数字 |
| 页数字段 | 60（不是源码总页数） |
| 源程序量字段 | 代码清单的 `source_lines_total`（含空行注释） |
| 截图 | 视口 1600×1000、deviceScaleFactor 2 → 3200×2000 PNG；手册里的 `{{IMG:键}}` 按 `截图映射.json` 替换 |
| 主题字体 | 统一 Times New Roman + 宋体（build_docx.py 的 clean_theme 处理），避免 WPS 缺字体提示 |

## 二、Step 1 抽取代码清单

```bash
python "<PROJECT>/工具/extract_code.py" --project "<PROJECT>/<APP>" --out "<PROJECT>/软件著作权申请资料/草稿/代码清单.json"
```

- 默认 `--include web/src,shared,server --ext .ts,.tsx,.js,.cjs,.mjs,.css`；其它项目结构不同时按实际传参（例如加入 `tools` 或改扩展名）。`fixtures`、`data`、`node_modules`、`dist` 不进材料。
- 输出会打印 `文件数、源程序行数、预处理后物理行数`。**源程序行数**写进申请表；**物理行数**决定能否排满 60 页：至少要约 3350 行（前后不重叠），建议 4000+。若不够，回到 Stage 2 扩写真实功能，不写空注释凑行。
- 抽取顺序沿用页面/入口 → 接口/组件 → 页面 → 共享类型 → 服务端编排 → 底层算法；审核员先读到界面与业务。

## 三、Step 2 自动标定并生成前/后 30 页

```bash
python "<PROJECT>/工具/calibrate_code.py" \
  --stream "<PROJECT>/软件著作权申请资料/草稿/代码清单.json" \
  --front-out "<PROJECT>/软件著作权申请资料/正式资料/<全称>-代码(前30页).docx" \
  --back-out  "<PROJECT>/软件著作权申请资料/正式资料/<全称>-代码(后30页).docx" \
  --header "<全称> V1.0"
```

- 脚本对“取前 n 行 / 取后 n 行”做二分搜索，每步用排版后端实测页数（`layout_backend.py`：Word COM 优先，缺失时 LibreOffice 无头转 PDF 数页），找到使页数 ≤30 的最大 n，再校验是否恰为 30 页；不满足会明确报“源码量不足”。
- 产出 `草稿/代码校准.json`：`{front_lines, back_lines, target_pages:30, front_pages:30, back_pages:30, total_physical_lines, header, generated_at}`。后续 `make_manifest.py` 与 `verify_all.py` 读它。
- 运行约 1~3 分钟（Word 后端每次开隐藏 Word；LibreOffice 后端每次起一次无头转换）。选材行数、页数与 engine 一并写进 `代码校准.json`。生成后不要手工改 DOCX。
- 文件命名固定：`<全称>-代码(前30页).docx`、`<全称>-代码(后30页).docx`（脚本按后缀识别）。

## 四、Step 3 申请表信息

1. 复制 `工具/模板/申请表信息模板.md` 为 `草稿/申请表信息.md`，逐字段填真实内容（每行 `➤字段：值`，字段名与顺序照模板；箭头 U+27A4、中文全角冒号）。
2. 身份/事实类字段（著作权人、开发完成日期、软硬件环境、操作系统、开发工具）：
   - 用户已提供真实信息的，直接填；
   - 未提供的，按开发机/常规配置写默认值，并在 `待确认清单.md` 列明“提交前必须替换”；**官网填报前必须换成申请人真实信息**（官网会按实名账号自动带出著作权人，二者要一致）。
3. 口径详见 `application-fields.md`。校验：

```bash
python "<PROJECT>/工具/check_fields.py" "<PROJECT>/软件著作权申请资料/草稿/申请表信息.md"
python "<PROJECT>/工具/make_manifest.py" \
  --md "<PROJECT>/软件著作权申请资料/草稿/申请表信息.md" \
  --stream "<PROJECT>/软件著作权申请资料/草稿/代码清单.json" \
  --txt-out "<PROJECT>/软件著作权申请资料/正式资料/申请表信息.txt" \
  --manifest-out "<PROJECT>/软件著作权申请资料/草稿/代码提取清单.md"
```

`make_manifest.py` 默认读同目录 `代码校准.json` 取前后选材行数；也可 `--front N --back N` 显式指定。`申请表信息.txt` 只保留 `➤` 行，供官网逐字段复制。

## 五、Step 4 操作手册

1. 先有截图与 `草稿/截图映射.json`：`{"01-总览看板": "<绝对路径>/截图原始/01-总览看板.png", "05-权限画像": "…", …}`（键 = 截图文件名去扩展名，和正文 `{{IMG:键}}` 一致）。
2. 写 `草稿/操作手册.md`。推荐派给子代理（manual-writer），提示词要点：
   - 给它软件事实（全称、版本、形态、13 个页面/功能、关键数字）与截图目录；
   - 要求**逐张用当前 agent 的看图能力读截图后再写**（DSH：read_image；Claude Code：Read 读 PNG；Codex：view_image），只写图上看得见的按钮、字段、列名、提示语与真实数值；
   - 遵循 `manual-rules.md`：章节、表格、段落化、禁词、每页面章 ≥420 字、截图标记单独一行 `{{IMG:键}}`；
   - 完成后自检（`check_manual.py --images 截图映射.json`）并汇报字数。
3. 截图后如果重置过数据，手册中引用的运行数字（执行次数、拦截次数、报告份数、时间戳）要和最终截图一致——写一个小的同步脚本（类似 sed）把草稿数值对齐，或在写手册前先重拍截图以固定数据。`check_manual.py` 查不出数字漂移，需人工/脚本核对。
4. 生成手册 DOCX（同时把三份配套文档 `总体设计说明.md`、`详细设计说明.md`、`测试案例.md` 也生成 DOCX；这些是“相关文档”表指向的配套资料，可一并提交）：

```bash
python "<PROJECT>/工具/build_docx.py" manual \
  --md "<PROJECT>/软件著作权申请资料/草稿/操作手册.md" \
  --out "<PROJECT>/软件著作权申请资料/正式资料/<全称>_操作手册.docx" \
  --header "<全称> V1.0" --images "<PROJECT>/软件著作权申请资料/草稿/截图映射.json"
# 配套文档同样用 build_docx.py manual（不带 --images）
```

5. 行密度不够（平均 <30 行/页）时：在 build_docx.py 里调正文行距/段后/图片宽度（本流程实测 1.25 倍行距 + 段后 4pt + 图片 13.2cm 得 30.1 行/页），或补写正文。

## 六、Step 5 总校验 → PDF → 打包

```bash
python "<PROJECT>/工具/verify_all.py" "<PROJECT>/软件著作权申请资料"   # 必须 exit 0，写出 正式资料/生成报告.md（页数/行数用同一排版后端实测）
python "<PROJECT>/工具/export_pdf.py" "<PROJECT>/软件著作权申请资料"    # 排版后端导出 PDF + 合并 60 页源程序鉴别材料
```

`export_pdf.py` 产物在 `提交用PDF/`：每份 DOCX 对应一份 PDF，另有 `<全称>-源程序鉴别材料(前30页+后30页).pdf`（60 页，官网程序鉴别材料上传这一份；文档鉴别材料上传 `<全称>_操作手册.pdf`）。导出后端与实测后端一致（Word 或 LibreOffice），命令会打印每份 PDF 的页数与合并结果。

**人工复核**（verify_all 查不到的）：
- 打开手册 PDF 抽看 2~3 页：图片是否清晰不溢出、标题层级正常、表格不挤、页码正确。
- 打开代码 PDF 抽看首页/第 31 页/末页：页眉全称版本一致、页码 1…30 与 31…60、每页行数肉眼足量。
- 核对 `正式资料/生成报告.md` 每行“通过”。

**打包**（不要用 Compress-Archive 处理中文长路径，用 .NET，先 staging 再压缩）：

```powershell
$stage = "<PROJECT>/_package"
New-Item -ItemType Directory -Path $stage -Force | Out-Null
Copy-Item "<PROJECT>/软件著作权申请资料" "$stage/软件著作权申请资料" -Recurse
Copy-Item "<PROJECT>/交付说明.md","<PROJECT>/待确认清单.md" $stage
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($stage, "<PROJECT>/交付包/<主题>_V1.0.zip", [System.IO.Compression.CompressionLevel]::Optimal, $false)
Remove-Item $stage -Recurse -Force
```

## 七、交付文档

- `交付说明.md`：交付清单表、正式资料明细（页数）、提交步骤、材料自检结论表、运行交付物（安装启动命令与端口）、官网登记进度（若有）。
- `待确认清单.md`：身份事实（著作权人、证件号、日期、硬件环境等）的占位与真实值要求；若已官网提交，写“登记进度 + 只剩签章/或已完成”；附“材料变更后的重生成顺序”。
- 更新工作目录的 `目录说明.md`（若存在）：新项目目录、内容、端口、状态一句话。

## 八、材料重生成顺序（任何文案/源码改动后）

1. `extract_code.py` →（若行数变了）`calibrate_code.py` → `make_manifest.py`；申请表 `源程序量` 同步为新的 `source_lines_total`。
2. `check_fields.py`、`check_manual.py`。
3. `build_docx.py manual` 重出改过的手册/配套文档。
4. `verify_all.py` → `export_pdf.py` → 重新打包。
