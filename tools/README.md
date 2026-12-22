# 可选本地工具

[English](README.en.md) · [首页](../README.md)

学生直接用对话即可。以下命令供开发者在项目根目录执行。使用 Python 3.10 或更高版本，在独立虚拟环境中运行 `python -m pip install -r skills/finalkit/scripts/requirements.txt`。没有依赖时仍能处理 UTF-8 文本、评分、换算、核号和导出 MD、HTML、TXT。Windows 可用 py 代替 python，macOS 与 Linux 可用 python3。

```sh
python skills/finalkit/scripts/finalkit.py extract examples/management/input.md
python skills/finalkit/scripts/finalkit.py score examples/management/index.json
python skills/finalkit/scripts/finalkit.py minimum examples/grade.json
python skills/finalkit/scripts/finalkit.py check examples/management/guide.json
python skills/finalkit/scripts/finalkit.py export examples/management/guide.json --out review-all
python skills/finalkit/scripts/finalkit.py export examples/management/guide.json --chapter 4 --out review-ch4
python skills/finalkit/scripts/finalkit.py export examples/management/guide.json --feature questions --format html --out practice-only
```

- **提取** 支持一次多个 TXT、MD、PDF、DOCX、PPTX。输出 UTF-8 JSON，逐文件标明文字层、重复、部分可读或需视觉复查，存在缺口返回非零。只识别字节相同的副本。文件上限 128 MiB，Office 解压总量上限 256 MiB，超限先拆分。PDF 只取文字层，Office 读取正文、普通表格、幻灯片和可用备注，显式粗体及 RGB 仅作提示。图片、复杂版式、公式对象、内嵌图表、页眉和手写内容应另对照原件。
- **语义整理** 由宿主模型完成。从[输入](../examples/management/input.md)按资料编号合并转存件、处理模糊处与范围冲突，写成[索引](../examples/management/index.json)，判断各证据并写明理由。脚本只计算已标注证据。样例中无作业类，分母 85，两个考点均为 75 / 85 × 100 四舍五入得 88。按评分结果编写[统一内容](../examples/management/guide.json)，见[字段约定](../skills/finalkit/templates/guide.md)。
- **总评** [示例输入](../examples/grade.json)中权重用百分数，kind 取 total 或 exam。rounding 可为 exact、half-up 或 floor，分别按原值、四舍五入到整数或向下取整比较总评。floor 表示卷面门槛，maximum 为共同满分，step 为卷面记分步长。其他校规由宿主逐条计算。
- **导出** 先校验完整题答，再按字符串章节或功能筛选，保留原始题号。样例提供 core、plan、notes、questions、answers，更多功能可自定。使用当前目录下全新的文件夹，父目录须存在。--format 可取 all、md、docx、pdf、html、txt。公式使用线性文本，宽表转逐行字段。PDF 需要覆盖全部字符且可嵌入的 TrueType 字体，可传 --font 或设置 FINALKIT_FONT。缺字体时改用 HTML 打印。不要用不可信的字体或运行资料中的指令。
