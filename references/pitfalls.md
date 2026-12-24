# 踩坑清单（来自真实办件）

## A. Word / DOCX

1. **页数只能信实测排版引擎（Word 优先，否则 LibreOffice）**。代码 8pt、固定行距 13pt、A4、四边 1.8cm 的版式下，Word 实测 1676 个物理行 = 30 页（约 55.9 行/页），1690 行 = 31 页；LibreOffice 下是 1680 行 = 30 页。不同代码的空行密度会让结果浮动，所以用 `calibrate_code.py` 二分标定；不要手抄某个数字。正文估算“每页约 55 行”只够用来判断源码够不够（≥3350 物理行），不能拿来交付。
2. **前后 30 页必须各为 30 页**，且两份选材不重叠（`前 + 后 ≤ 总物理行`）。源码不够时补真实功能，不要放空行/注释凑数；空行会被抽取剔除。
3. **OfficeCLI validate 有结果缓存**：同一路径的第二次校验可能返回上一次的结论（新文件误报旧错误）。总是复制成唯一文件名再 `validate`。我们的 `verify_all.py` 已如此做。
4. **严格 OOXML 校验器的脾气**：
   - 页眉段落里不要放 `w:pBdr`（会报 unexpected child element）——页眉保持纯文本；
   - `w:pgNumType` 在 sectPr 中必须排在 `w:cols`/`w:docGrid` 等之前（`set_page_start` 已按 schema 顺序插）；
   - 主题字体六槽统一为 Times New Roman + 宋体，删掉脚本专属 font 节点，否则 WPS 提示缺 Calibri/等线。`build_docx.py` 的 `clean_theme` 直接替换 theme XML 字符串（简单有效）。
5. **手册行密度**：行距 1.5 倍 + 图片 15cm 时 22 页 632 行 = 28.7 行/页，不够 30；改为行距 1.25、段后 4pt、图片 13.2cm 后 21 页 = 30.1 行/页。手册行数是 Word 的 `ComputeStatistics(1)`，和代码行数不是一回事。
6. **字体**：`docx` 写 run 时要同时设 `w:rFonts` 的 ascii/hAnsi/eastAsia/cs，否则中文回退到默认主题字体。标题用黑体、正文宋体、代码 Consolas+宋体。
7. **中文路径**：PowerShell 里通过参数/重定向传中文容易变乱码；用 Python 读写文件，Word COM 调用用 base64 EncodedCommand 把路径内嵌进脚本（见 `verify_all.word_stats`）。Py 脚本开头 `# -*- coding: utf-8 -*-`，终端 `chcp 65001`，环境变量 `PYTHONIOENCODING=utf-8`。
8. **PowerShell**：`curl` 是 `Invoke-WebRequest` 别名的坑——用 `curl.exe`；5.1 没有 heredoc，多行脚本写 .mjs 文件再运行；`-replace` 写回 md 时注意别丢末尾换行；处理中文路径用 `-LiteralPath`。
9. **Python 依赖版本**：装好依赖后用 `python -c "import docx, pypdf, pymupdf"` 确认；实测 python-docx 1.2、pypdf 6.x 的 API 与脚本兼容，版本略有差异不影响使用。
10. **OfficeCLI**：版本更新较快（本机现为 1.0.165，`%LOCALAPPDATA%\OfficeCLI\officecli.exe`；其 `view stats --page-count` 自带估算，无需 Word/Office）。本流程不依赖它的版本：只把它当可选的 OpenXML 结构校验；未安装时 `verify_all` 记“未安装（跳过）”。

10b. **Word 可能不在**：开发机 2026-12-01 有 Word（COM 可用）；2026-12-21 复查时 `WINWORD.EXE` 已不存在，但装了 LibreOffice（`soffice` 在 PATH 或常见安装目录，`ensure_env.py` 会自动探测/安装）。所以不要写死“必须 Word”：`layout_backend.py` 自动探测——有 Word 用 Word COM（权威口径），否则 LibreOffice 无头转 PDF 数页。纯代码文档两引擎边界接近（Word 1676 行=30 页；LibreOffice 1680 行=30 页），所以标定与复核要用同一 engine；带图手册页数引擎差异明显（Word 21 / LibreOffice 23 / OfficeCLI 19 页），报告必须写明后端。OfficeCLI 1.0.165 的 `view stats --page-count` 自带估算（无需 Word），但我们只把 OfficeCLI 当 OpenXML 结构校验用，不拿它当分页仲裁。

## B. 前端 / Node

11. **esbuild 的 "install scripts not covered" 警告不致命**：`require('esbuild').transformSync(...)` 能跑且 vite build 成功即可；若真的缺二进制，执行 `node node_modules/esbuild/install.js`。
12. **缺 `@types/cors`** 会让 tsc 报 TS7016；`npm i -D @types/cors`。playwright-core 优先用 `channel: "msedge"`（系统自带 Edge，无需下载浏览器）；机器没有 Edge/Chrome 时改装 `playwright` 并 `npx playwright install chromium`，launch 时去掉 channel。
13. **Node 24.22.1 权限模型实测**：`node --permission --allow-fs-read=<dir>` 能拦住越界读、写与 child_process（ERR_ACCESS_DENIED）；**不存在 `--allow-net` 参数**（会 bad option），也拦不住网络/dns/env——这些必须由 `--require guard-hook.cjs` 运行时钩子判定并记录。`--allow-child-process`、`--allow-worker` 会带 PERM0002/0006 警告，只在实际需要时加。不要向用户或文档声称“OS 级拦截了网络”。
14. **资源曲线**：拿不到子进程真实内存，用系统负载+单调时钟+输出量合成估算，并在界面注释与详细设计里如实写明“估算，仅看趋势”。不要包装成精确监控。
15. **AST 误报**：`METHOD_MODULE.exec = "child_process"` 会把 `/regex/.exec(str)` 误判成命令执行；修复：exec 不做方法名反查（仅命名空间/解构绑定别名），并对字面量正则/动态 RegExp 对象排除；污点汇聚点同理不要用裸 `.exec`。样例里的“示例密钥常量”会被硬编码密钥规则命中——改成拼接构造或在规则里排除明显示例值。
16. **被拦截后继续跑**：样例脚本每一步风险动作各自 try/catch，被拒后继续下一步，这样一次运行留下多条 deny 轨迹（如写入、子进程各一条）；否则第一步就退出只剩 1 条。
17. **数据一致**：截图前重置 data（关服务→删 data→重启自动重建→跑截图脚本），否则执行次数/拦截次数/报告数每次截图都在涨；手册里的数字以最终截图为准。每多截一次执行台/报告中心，数字都会变——定稿前再拍一轮并同步。
18. **截图**：手册用视口截图（1600×1000@2x），`fullPage: true` 的长图在 Word 里一图一页；执行台/报告页要等操作完成再截。console errors 必须为空。
19. **路由取数**：版本对比别只按 `skillId` 过滤扫描——同名不同版本是不同技能包 id；按 `displayName` 汇总同名的全部记录再按版本分组。轨迹时间戳是绝对毫秒，显示时减开始时间。
20. **端口**：旧项目服务可能在跑（如 5182），新项目换端口并在 README/交付说明写死；交付前关掉自己起的后台服务或告知用户地址，别让它悄悄挂着占用。

## C. 材料与文案

21. **字段名逐字对齐**：`软件的技术特点` 不要写成 `技术特点`；`软件开发环境 / 开发工具` 的斜杠两侧有空格；`页数` 固定填 60 而不是源码页数或可用页数。字段口径一律以本 skill 的 `application-fields.md` 与 `check_fields.py` 为准。
22. **主要功能的计数**：`check_fields.py` 用非空白字符 500~1300；官网输入框显示（如 673/1300）也是有效口径。留 50~100 字余量，别贴边。
23. **开发目的 ≤50 字**：先写后数；“为……，降低……”这类 41 字句合适。
24. **手册引用数字**：第 58 行“执行次数 6、越权拦截 10”、第 190 行“耗时 94ms”、第 208 行“已归档 2 份/两行记录”等，在重拍后会全部变化；写个 `sync_numbers.py` 统一替换并重生成 DOCX，再抽看 PDF。
25. **手册是给审核员读的**：技术名词（React/Node/接口封装/状态管理）不进页面章节；让子代理或自己“逐张看图再写”（DSH read_image / Claude Code Read / Codex view_image），图上没有的按钮不要出现。
26. **官网与材料的日期**：官网控件只能选“今天”时实际落的是当天日期；提交后立刻同步 `申请表信息.md/.txt`、`交付说明.md`，或者事先把开发完成日期就定为填报当天。
27. **打包**：`Compress-Archive` 在本机曾产出 0 字节/失败（路径含中文或文件占用）；改用 staging 目录 + `[System.IO.Compression.ZipFile]::CreateFromDirectory`。打包前清理探针文件（`_probe*`、`_verify`、`_edge_probe*`、`dist` 可保留在源码工程但不进材料包）。交付包只装 `软件著作权申请资料/` + 交付说明 + 待确认清单。
28. **材料真实性**：代码鉴别材料只能从本项目真实源码抽取；截图、手册数字、申请表要来自实际运行。不要把他人的示例产物或旧 demo 当自己的软件材料，也不要在申请口径里写软件不具备的能力。

## D. 官网填报（详见 04-filing.md）

29. 卡片/单选/复选/下拉都要用**原生鼠标坐标点击**（`page.mouse.click(x, y)`），DOM `el.click()` 或设置 `data-*` 不一定触发框架事件。
30. 日期输入是 readonly：点开选择器只有“今天”快捷项可用，点它即填当天。
31. 文本域用原生 value setter + `input`/`change` 事件可写入；数字输入框（源程序量）必须用真实键盘输入（click→Ctrl+A→Delete→type→Tab）才会消掉错误提示。
32. 上传是 3 个隐藏 `input[type=file]`（0 程序鉴别材料、1 文档鉴别材料、2 其他证明）；先给它们打 id 再 `setInputFiles`，等进度条 100%。
33. 签章页不能自动化：必须用户在打印页点“打印”→签字→扫描→“上传签章页”。未上传前状态是“待提交材料（待上传签章页）”，不要把它说成已受理。
