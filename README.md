# CodeCV Resume Watermark Remover

一个用于移除 CodeCV 导出简历 PDF 水印、近似修复 PNG 浅灰色重复水印的小脚本。

PDF 会删除内容流中的水印绘制指令；PNG 水印已混入像素，无法像 PDF 那样无损删除，脚本通过重复图案估计透明叠加层并反算像素，不会将正文整片涂白。

## 功能

- 移除 CodeCV 导出 PDF 中的 `CodeCV简历` 平铺水印
- 近似修复白底 PNG 中水平重复的浅灰色水印（可能留有少量残影，不保证无损）
- 支持两代水印实现：
  - **矢量平铺（旧版）**：`/Pattern` 颜色空间填充指令
  - **整页水印图（新版）**：铺满整页、带透明蒙版（SMask）的水印图片 XObject，通过 CTM 追踪识别"覆盖 ≥90% 页面的透明图"后整体移除
  - **已验证的图片指纹**：对于已确认的 1588 × 2246 CodeCV 透明水印图，还会校验解码后 RGB 像素和透明度蒙版的 SHA-256 指纹；匹配时无需满足整页覆盖条件
- 保留原 PDF 页数、页面尺寸和可抽取文本
- 支持命令行指定输入、输出路径
- 如果不指定输出路径，会自动生成 `*.clean.pdf`

## 致谢

本项目参考了 [peakxy/remove_codecv_watermark](https://github.com/peakxy/remove_codecv_watermark) 开源项目。

## 安装

需要 Python 3.10+。

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

也可以直接使用已有 Python 环境安装依赖：

```bash
python3 -m pip install -r requirements.txt
```

## 使用

最简单的方式——不带参数直接运行，脚本会自动扫描当前目录：

```bash
python3 remove_codecv_watermark.py
```

- 当前目录只有 1 个 PDF 时，自动处理并输出 `<原文件名>.clean.pdf`
- 脚本自己输出的 `*.clean.pdf` 会被忽略，重复运行不会互相干扰
- 当前目录没有 PDF 或有多个 PDF 时会报错提示（多个时列出文件清单，请改用下面的方式明确指定）

指定输出文件：

```bash
python3 remove_codecv_watermark.py "带水印简历.pdf" "去水印简历.pdf"
```

不指定输出文件时，默认输出到同目录的 `.clean.pdf` 文件：

```bash
python3 remove_codecv_watermark.py "带水印简历.pdf"
```

运行成功后会看到类似输出：

```text
Removed 0 pattern fill(s) and 2 watermark image(s).
Wrote: 带水印简历.clean.pdf
```

## PNG 图片

指定图片路径即可，默认输出到同目录的 `<原文件名>.clean.png`：

```bash
python3 remove_codecv_watermark.py "带水印简历.png"
```

也可以指定输出文件（须为不同路径的 PNG）：

```bash
python3 remove_codecv_watermark.py "带水印简历.png" "去水印简历.png"
```

图片水印已与原始像素混合，**只能近似恢复**；尤其是覆盖正文的水印，可能残留浅色边缘，不能保证还原原始像素。算法仅适用于白底、浅灰色、水平重复且能检测到稳定周期的 PNG；检测失败时不会生成输出。无参数运行仍只扫描 PDF。

参考：[OpenCV 图像修复示例](https://github.com/opencv/opencv/blob/master/samples/python/inpaint.py)；此处没有采用涂抹修复，因为它会重建并可能破坏水印下的文字。

## 快速检查

```bash
python3 remove_codecv_watermark.py --help
```

如果能正常显示帮助信息，说明依赖安装和脚本入口正常。

运行回归测试（使用合成 PDF，不需要真实简历）：

```bash
python3 -m unittest -v
```

## 注意事项

- 本脚本针对 CodeCV 导出 PDF 的两代水印实现（矢量 `/Pattern` 平铺、整页栅格水印图）。
- 新版水印图的判定条件：图片带透明蒙版（`/SMask`）且绘制范围覆盖 ≥90% 页面，普通头像、Logo 等小图不受影响。
- 图片指纹识别作为补充；图案、分辨率或透明度变化后需要重新验证指纹，不影响现有整页覆盖识别。
- 若两类移除计数均为 0，脚本会输出 `WARNING` 并以退出码 1 结束。生成了输出 PDF 并不代表去水印成功。
- 如果 CodeCV 后续改变导出实现，脚本可能需要调整。
