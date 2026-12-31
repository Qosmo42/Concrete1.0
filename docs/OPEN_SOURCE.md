# 开源发布检查

发布由用户另行发起，本 Skill 不推送仓库。MIT 许可证覆盖本项目代码，不代表模型、系统字体、生成结果或参考素材自动取得相同许可。

## 导出到全新目录

```bash
bash install.sh --public --target outputs/github/living-poem
python3 outputs/github/living-poem/scripts/validate_package.py --public
```

第二条命令可在导出后再次检查。导出会拒绝已有目录。公开版含代码、文档、示例、测试及注明来源的字体、字形和配乐。常见凭证模式检查无法识别所有秘密，发布前仍需人工核对文件列表及改动。

- [gushi_k12](https://github.com/xuegushi/gushi_k12) 对接版本未声明数据许可。只保留 `dependencies/gushi_k12/manifest.json`，不上传原始数据、克隆目录、数据库或私人离线包。
- 排除 `assets/style-reference/`、根目录账号资料和图像、真实环境配置及本地系列话题。无私人参考图时，按视觉规则建立当前任务的角色和画风基准。
- 如果在现有仓库发布，检查 `git ls-files` 和 `git diff --cached --stat`。忽略规则对已经跟踪的文件无效。
- 排除 work、outputs、local、runtime.json、环境目录、模型权重与个人声音。
- 不打包用户参考海报、第三方 X 视频、聊天全文或私人路径。
- 运行验证命令；搜索绝对本机路径、凭证、未完成模板和缓存目录。
- 检查 Python/FFmpeg/语音模型许可证与下载来源，记录测试过的版本。
- 用全新目录验证安装；Apple Silicon、Linux/CUDA、Linux/CPU 分别记录，不以一台机器通过声称全平台通过。
- 清楚区分分层动画与生成式视频、合成童声与真实儿童录音、自动工程检查与播放试听。
- 不把未经核对的示例诗词/拼音或未经授权的素材标成教学标准。
