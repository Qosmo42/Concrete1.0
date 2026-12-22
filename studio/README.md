# Egeberkina Studio（Linux 版）

按 egeberkina 风格定稿配方生图的桌面软件 + 命令行。

## 运行
```bash
python3 app.py            # 桌面版（需 python3-tk、Pillow）
python3 cli.py presets
python3 cli.py prompt 流浪地球-行星发动机
python3 cli.py post 原图.jpg 输出.jpg   # 后期颗粒
python3 cli.py custom "主体" "场景" --distance 特写 --gaze 俯视 --mood 压迫
```

## 接口生图（可选）
设置环境变量后点「接口生图」，Key 不落盘：
```bash
export IMAGE_API_KEY=...            # OpenAI 兼容接口
export IMAGE_API_BASE=https://api.openai.com/v1   # 可选
export IMAGE_MODEL=gpt-image-1      # 可选
python3 app.py
```
生图结果自动做后期颗粒，存 `~/egeberkina-output.jpg`。
没有 Key 也能用：生成提示词复制到任意生图工具，再用后期处理图片。
