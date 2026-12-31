# 第三方来源

- 设计参考：[threerocks/sweety-handdraw-video](https://github.com/threerocks/sweety-handdraw-video)，MIT。参考自包含技能、依赖检查、声音与验收组织方式；本包脚本为独立实现，不直接依赖其个人安装目录或复制其素材。
- [VoxCPM](https://github.com/OpenBMB/VoxCPM)、[openbmb/VoxCPM2](https://huggingface.co/openbmb/VoxCPM2)：运行时下载，使用其实际版本许可证；权重不随包分发。
- [mlx-audio](https://github.com/Blaizzy/mlx-audio)、[MLX VoxCPM2](https://huggingface.co/mlx-community/VoxCPM2-8bit)：Apple Silicon 推理与量化模型，独立许可。
- Pillow、fontTools：通过 PyPI 安装，保留各自许可证；FFmpeg 的许可取决于安装构建和启用编解码器。
- [OpenMono Regular v1.002](https://github.com/anomalyco/openmono/releases/tag/v1.002) 随包分发，版权与 SIL OFL 1.1 许可见 [OpenMono-OFL.txt](assets/fonts/OpenMono-OFL.txt)。
- [霞鹜文楷 Regular v1.530](https://github.com/lxgw/LxgwWenKai/releases/tag/v1.530) 原版字体随包分发，版权与 SIL OFL 1.1 许可见 [assets/fonts/OFL.txt](assets/fonts/OFL.txt)。

任何后续复制的第三方代码或资产必须保留对应版权及许可证，本文件不能替代其原许可证。

本次按用户要求同步其已有本地技能 `handle-drawn-ancient-poems-illustrations` 的文档与引用文件，原文及 SHA256 保留在 `dependencies/handle-drawn-ancient-poems-illustrations/`。该来源记录不改变被同步内容原有的授权范围。

- 公开仓库只提供 [xuegushi/gushi_k12](https://github.com/xuegushi/gushi_k12) 的适配代码、来源与校验清单。私人离线版可在本机保存[固定版本](https://github.com/xuegushi/gushi_k12/tree/01261207aca123d783d542b6857682e3ac860cda/src/data) 的四份 JSON。上游注明数据来自[学古诗](https://xuegushi.com)，详见[来源与哈希清单](dependencies/gushi_k12/manifest.json)。该版本未声明数据许可，本项目 MIT 许可不覆盖这些数据。公开导出排除原始 JSON。引用来源不授予再分发权。

- 图生视频客户端 `scripts/media_api/` 和 `scripts/media.py` 源自用户的 digital-human-studio，保留其 MIT 许可证与版权，见 `dependencies/digital-human-media/`。

- [gif-factory](https://github.com/WoYun520/gif-factory) / cinematic-title-lettering：F41～F50 手写参考图和风格规则，MIT，版权信息见 `assets/lettering/LICENSE`。参考图仅作为生图字形样本，不是字体文件。
# pinyin-pro 本地注音

可选拼音模块使用 [pinyin-pro](https://github.com/zh-lx/pinyin-pro) 3.28.1，按 MIT 许可证通过 pnpm 安装；安装包中的版权与许可声明应保留。实现依据该版本公开 API，不复制第三方应用组件。程序输出为机器注音候选，不代表教材读音已经核验。


- PeriTune 和 Kevin MacLeod 配乐节选适用 CC BY 4.0，作者、原曲链接与剪辑说明见 [配乐来源](assets/music/README.md)。
