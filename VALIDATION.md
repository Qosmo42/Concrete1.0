# ReTeX Workshop 验证记录

## 0.5.0 公开样例回归

测试环境为 Apple Silicon macOS、VS Code 1.151.1、Node.js 24、TeX Live 2026 和外部 ReTeX 2.11.0。

- `npm test` 运行 24 项单元测试，覆盖主文档识别、模式选择、交叉引用、配置授权及变更、路径边界、环境变量、HTML 发布和日志脱敏。
- `npm run test:papers` 使用独立用户目录及扩展目录安装 VSIX。受限工作区打开 LaTeX 文件后，插件保持未激活。随后由独立 Node 进程调用安装包内的模块，检查七种引擎模式、SyncTeX、双向引用、latexindent、HTML 导出及多文件编译。两份测试文档分别使用 ctexart 和 article，源码、章节和文献在临时目录中生成。
- 若准备了下方的官方样例，测试还会检查原生 latexmk 驱动的 XeLaTeX 与 ReTeX Auto。原生测试仅允许本次执行由测试脚本生成并核对过的两行配置，指定引擎和索引样式。两种模式均为 139 页，索引各接受 595 条、拒绝 0 条。页数和索引一致不能证明版式相同。
- `npm run test:vsix -- --interactive` 另行测试编辑器交互，需要手动信任新建的临时样例工作区。本轮未重测该流程。

## CTeX 官方样例的历史逐页比较

[上游固定版本](https://github.com/CTeX-org/lshort-zh-cn/tree/3b6fbb2f88f81eb12a405db0988e53702cac10ee) 的三份 src 副本使用同一份源码和字体设置。标准版按上游的 XeLaTeX、MakeIndex、XeLaTeX、XeLaTeX 顺序构建，LuaLaTeX 对照组仅替换排版引擎。安装版插件直接调用 retex。最早禁用 latexmkrc 的试验只生成 138 页，索引文件为 647 行。恢复使用项目的 .ist 样式后，三个引擎均接受 595 条索引，生成 730 行索引文件。

| 与 retex 比较 | 提取文本一致页 | 96 DPI 整页 RGB 相同 | 交叉引用编号与页码一致 |
| --- | ---: | ---: | ---: |
| 官方 XeLaTeX | 28 / 139 | 4 / 139 | 236 / 238 |
| LuaLaTeX | 139 / 139 | 139 / 139 | 238 / 238 |

XeLaTeX 逐像素相同的 4 页均为空白页。图 5.1 在 XeLaTeX 的正文第 70 页、retex 的第 71 页。第 5.4.1 节从正文第 71 页移到第 70 页。打印页码 70、71 对应 PDF 的第 82、83 页。Poppler 提取的文本按页做 Unicode NFC 规范化并去掉空白，字形映射、断词、内容提取顺序都可能影响对比，不能把差异直接解释为正文缺失。LuaLaTeX 的原始提取文本、aux、toc、los、idx、ind 与 retex 也逐字节相同。PDF 本身哈希不同。结论仅适用于这个样例、这套工具版本和所测分辨率。

## 复测官方样例

从仓库根目录执行。准备好[开发指南](DEVELOPMENT.md)中列出的本机工具，确认信任上游源文件后再编译。无需准备个人论文。以下命令适用于首次运行。

~~~sh
npm ci --ignore-scripts
npm test
npm run package
mkdir -p build/lshort
git clone https://github.com/CTeX-org/lshort-zh-cn.git build/lshort/upstream
git -C build/lshort/upstream checkout --detach 3b6fbb2f88f81eb12a405db0988e53702cac10ee
npm run test:papers
~~~

检查 `build/papers-validation.log` 中的两条 lshort-zh-cn 记录。如果没有准备上游源码，脚本仅执行内置测试和生成的两份样例。

## 可选的逐页对比

逐页比较还需要 Python 3、NumPy、Pillow 和 Poppler。测试工作区会在结束时清除，所以下面的步骤单独保留三套编译结果。

~~~sh
cd build/lshort
for engine in xelatex lualatex retex; do
  cp -R upstream/src "$engine"
done
for engine in xelatex lualatex; do
  (
    set -e
    cd "$engine"
    "$engine" -no-shell-escape -interaction=nonstopmode -halt-on-error lshort-zh-cn.tex
    makeindex -s lshort-zh-cn.ist lshort-zh-cn
    "$engine" -no-shell-escape -interaction=nonstopmode -halt-on-error lshort-zh-cn.tex
    "$engine" -no-shell-escape -interaction=nonstopmode -halt-on-error lshort-zh-cn.tex
  )
done
cd ../..
node scripts/open.js build/lshort/retex/lshort-zh-cn.tex
~~~

在独立窗口中使用 ReTeX Auto 编译这份官方手册，保留默认输出路径和辅助文件。确认生成 PDF 后，从仓库根目录运行 `python3 scripts/compare.py`。逐页报告保存在 `build/lshort/index.html`，同目录下还有 `pages.csv`、`comparison.json` 及页面渲染图。构建目录可能包含本机路径，不应提交。
