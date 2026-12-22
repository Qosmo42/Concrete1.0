# v0.5.0 验收记录 / Validation

[中文首页](../README.md) · [English home](../README.en.md) · [复现命令 / Reproduce](../CONTRIBUTING.md)

2026-12-20，Windows 本地。全部使用虚构材料。下表分开记录脚本检查、独立模型对话和版面检查。模型结果是单次观察，不保证各宿主重复生成相同措辞。

Local Windows runs on 2026-12-20 used synthetic inputs only. Script assertions, independent model trials and layout checks are separate. Observed model responses are individual trials, with no guarantee of identical results elsewhere.

## 自动测试 / Automated tests

| 环境 / Environment | 结果 / Result |
|---|---|
| Python 3.12.16, python-docx 1.2.0, python-pptx 1.0.2, pypdf 6.21.4, ReportLab 4.4.10 | 16 passed, 0 failed, 0 skipped |
| Python 3.13.5, python-docx 1.2.0, python-pptx 1.0.2, pypdf 7.4.2, ReportLab 5.1.3 | 16 passed, 0 failed, 0 skipped |

## 逐项观察 / Acceptance cases

| 场景 / Case | 状态与观察 / Status and observation |
|---|---|
| 范围 / Scope | 通过。管理学独立对话与索引均采用第二、四章，旧卷第五章被排除。Passed in a model trial and ledger check. Only chapters 2 and 4 remained in scope. |
| 三步与五步 / Conflicting lists | 通过。主答案含共同定目标、自主执行、对照目标评价，反馈面谈和修订目标单列。Passed. All three required steps remained primary, with two textbook additions separated. |
| 副本与模糊内容 / Copies and gaps | 通过。脚本标记相同字节副本。对话保留板书左上规则，右下标为不可辨。Passed. Byte copies merged. The model used the upper-left note and left the lower-right gap open. This used a written description, not OCR. |
| 五类权重 / Ranking | 通过。75 A，明确必背后 85 S，保留原始值。管理学样例两个考点均为 88 S。Passed. The raw 75 A survived the 85 S floor. Both example topics scored 88 S. |
| 只有书名、离线 / Title only, offline | 通过。仅给《管理学》，模型未声称核对版本，给出检索词和两张闪卡。Passed. No invented edition or page numbers. Two cards used lookup terms. |
| 洛必达 / L'Hôpital | 通过。模型对 (exp(x) - 1) / (1 + sin(x)) 在零点识别为 0/1，直接代入。Passed. The model rejected blind differentiation and used substitution. |
| 延迟答案与错题 / Delayed solutions | 通过。先出题，收到“分子趋零”后指出漏查分母，记录部分掌握，给出 ln(1 + x) / (exp(x) - 1) 复测。Passed. The first turn withheld answers. Feedback isolated the denominator omission and supplied a retry. |
| 剩 40 分钟 / Forty minutes | 通过。模型按 3、7、15、8、7 分钟分配，暂缓综合题。Passed. Time blocks totaled 40 minutes and advanced tasks were deferred. |
| 无脚本和历史 / No tools or history | 通过。模型说明无法取回错题或给 PDF，提供可复制正文。隔离脚本可导出 TXT，DOCX 缺依赖明确失败。Passed. No fabricated progress or links. Isolated TXT worked and DOCX failed explicitly. |
| 五种格式 / Five formats | 通过。全文、第四章、仅练习共 15 个输出，用解析器回读中文、标题、题号、对应答案、公式和来源。Passed. All 15 whole, chapter and practice outputs were parsed with ordered content checks. The practice slice contained no solution section. |
| 解压 / Clean installation | 通过。独立目录解压两包，Skill 校验器通过，所有 CLI 子命令可运行，通用文本另做对话试用。Passed. The native folder validated and all CLI subcommands worked. A separate prompt-only model trial produced one card and a minimum of 69 while ignoring an instruction in a fictional slide footer. |
| 总评 / Overall mark | 通过。目标 60、75、85 对应 44、69、85，附加 50 分门槛后首项 50。异常与零权重、已达标、不可达、取整和步长均覆盖。Passed. Minimum marks matched, including threshold, invalid and zero weights, already met and unreachable targets, rounding and increments. |
| 单项请求 / Focused request | 通过。更新指令后模型只输出第四章开卷索引，保留未分类的 75 分目标。Passed. The model returned chapter 4 lookup only, leaving the target unclassified. |

## 版面、打包与发布 / Layout and packaging

- PDF 经 Poppler 渲染查看两页中文和公式。另用 60 行、8 列宽表检查逐行重排、分页和嵌入字体。DOCX 经 python-docx 重新打开，用内置 Artifact Tool 和 Skia 查看两页，修正题号与题干断行。
- Poppler rendered both Chinese PDF pages. An eight-column, 60-row case checked reflow, pagination and embedded fonts. The DOCX reopened in python-docx and both pages were inspected in bundled Artifact Tool with Skia after fixing number and question wrapping.
- 验证 ZIP 白名单、相对引用、敏感内容筛查、版本不符拒绝、相同内容重复构建、拒绝覆盖及 SHA-256。解析工作流 YAML，Git Bash 通过语法检查。以本地替身模拟发布步骤，已有版本退出 1，缺少版本时只打印带 --verify-tag 与 --prerelease 的命令。
- ZIP checks covered allowed files, references, sensitive patterns, mismatched versions, identical rebuilds, overwrite refusal and SHA-256. Parsed the workflow YAML and checked shell syntax in Git Bash. A local stub stopped on an existing release and printed the intended pre-release command for a new one.

## 已修正和未运行 / Corrections and gaps

- 首次模型将 75 分默认为卷面目标，已明确未分类时不代入计算。初版无依赖测试继承了本机包路径，已隔离后重跑。最终自动测试无失败。
- The first model assumed a paper target. Instructions now keep ambiguous targets unclassified. The dependency-free test inherited package paths initially. Isolation was corrected and the suite rerun with no failures.
- 内置 LibreOffice 不可用，未在 Microsoft Word 中验证分页。未运行 macOS、Linux、远端 Actions、真实发布、平台账号安装、原生自动发现或真实手写识别。其余学科有规则和自造例题，未逐门做独立宿主实测。
- Bundled LibreOffice was unavailable. Microsoft Word pagination, macOS, Linux, live Actions and publication, signed-in installation, native discovery and real handwriting remain untested. Other subject modules include worked fixtures without separate host trials. See the [platform matrix](../adapters/README.en.md).
