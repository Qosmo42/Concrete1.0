# ocr — 通用图片 / PDF OCR 命令行

> `extras/bin/ocr`（由 `extras/install.sh` 装到 `~/bin/ocr`）：对图片或 PDF 做文字识别，
> 退出码可区分「有文本 / 参数或依赖错误 / 识别不出文本」。它取代原来只服务 DSH `pdf_read`
> 插件的 PDF OCR 流程，并把能力扩展到所有常见图片格式；调用系统 `tesseract` 和 poppler，
> 不依赖 `tesserocr` 或 Babry 的私有 OCR 环境。

## 用法

```bash
ocr screenshot.png                      # 直接输出纯文本
ocr scan.pdf --mode auto --pages 1-5,8,- --dpi 300
ocr scan.pdf --json -o scan.json        # JSON 含 pages / source / OCR 行框 lines
grim -g "$(slurp)" - | ocr - --psm 6    # stdin 读图片（只靠魔数判断格式）
```

- 位置参数可给多个文件；`-` 从 stdin 读单个图片或 PDF（stdin 不回退扩展名，只认魔数）。
- `-l/--lang` 默认 `chi_sim+eng`；`--psm` 0–13 默认 3（截图可试 6/11）。
- `--tessdata-dir` 显式指定；否则优先 `~/.local/share/dsh-pdf-ocr/tessdata`（需要的语言都在时），
  再回退 `/usr/share/tessdata`。
- `-o/--output` 写文件而非 stdout；多个输入文件时纯文本以 `## File: <path>` 分隔。
- 多页 PDF 纯文本带 `## Page N` 页标记（单页 PDF 和图片不加）；多帧 GIF/TIFF 按帧拼接。
- 不写持久缓存：图片/PDF 内容只进临时目录，用完即删。

## 支持格式

- **图片**：PNG、JPEG、WebP、BMP、TIFF（多帧）、GIF（多帧）、PPM/PGM/PBM 等；
  HEIC/HEIF、AVIF 通过 Pillow / ImageMagick / `heif-convert` / `ffmpeg` 之一解码；
  其余位图回退 Pillow 或 ImageMagick。
- **PDF**：`--mode auto` 逐页先用 `pdftotext` 检查文本层，可见字符 ≥ 20 直接用文本层，
  否则 `pdftoppm` 渲染灰度 PNG（默认 300 DPI，范围 100–600）再 `tesseract`。
  `--mode text` 仅取文本层；`--mode ocr` 强制全部选中页走 OCR。
  `--pages` 支持 `1-5,8,12-`、`-`（全部）；加密/无权限 PDF 可能失败。
- 输出前规范化换行、去掉多余空行和 form feed；多文件时无文本的文件会被跳过。

## JSON 与退出码

`--json` 输出单个 UTF-8 对象（非 ASCII 不转义）：

- 单文件：`input`、`kind`、`source`（`text` / `ocr` / `mixed`）、`text`、`pages[]`；
  每页带 `page`、`source`、`text`，OCR 页另带 `lines[]`（tesseract TSV 行框：`text`、
  `box{left,top,width,height}` 像素坐标、词置信度均值 `confidence` 0–100）。
- 多文件：顶层 `source`、`text`、`pages[]`（每页带 `input`）、`files[]`。
- 识别不到文本时仍返回合法 JSON，退出码为 3。

退出码：`0` 成功且有文本；`2` 参数错误 / 文件不存在或不可读 / 类型不支持 / 缺少依赖或语言数据 /
命令失败；`3` 输入有效但识别不出文本。

## 与桌面翻译的衔接

`Alt+T`（全屏）与 `Alt+Shift+T`（框选）由
[orbit-translate](orbit-translate.md) 调用：`--screen` 截当前显示器、`--region` 用 `slurp` 框选，
再把 PNG 经 stdin 交给 `ocr --lang chi_sim+eng -`，识别结果送入同一个 M3 翻译浮窗。
OCR 失败或识别不到文字时浮窗显示原因；框选按 Esc 取消。

## 依赖与测试

- 系统依赖：`tesseract`、`poppler`（`pdfinfo` / `pdftotext` / `pdftoppm`）；
  中文语言包 `chi_sim` 放在 `~/.local/share/dsh-pdf-ocr/tessdata/`（与 DSH `pdf_read` 共用）。
  HEIC/AVIF 另需 Pillow / ImageMagick / `heif-convert` / `ffmpeg` 之一。
- 安装：`./extras/install.sh` 会把它装到 `~/bin/ocr` 并写入 manifest；卸载/还原按 extras 流程走。
- 测试：`tests/test_ocr_cli.py`（图片/PDF、stdin、JSON、退出码、参数校验；需要系统 `tesseract`）。
- 旧的 DSH 插件 `pdf_read` 仍独立工作，说明见 `~/.dsh/notes/local-tools/pdf-ocr.md`。
