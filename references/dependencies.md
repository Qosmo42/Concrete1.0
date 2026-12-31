# 依赖与平台

`bash scripts/setup.sh --check` 只检测，不安装、不下载、不改配置；`bash scripts/setup.sh` 完成缺项安装并写入用户数据目录的 runtime.json。只有配置变化时才写入。独立运行可用 `--python-only` 准备解释器，`--pinyin` 仅处理注音，`--poster` 仅处理图片，`--render-only` 准备视频渲染和验收。四种均支持与 `--check` 组合。

| 项目 | 获取方式 | 检测与复用 |
|---|---|---|
| Codex 生图 | 当前会话内置工具 | Agent 检查实际可用工具；脚本不能凭登录状态判断 |
| Python 3.10+ | 已有解释器，缺少时已有系统包管理器 | 不升级可用解释器 |
| Node.js、pinyin-pro | 已有 Node.js + pnpm 或 npm，缺少系统工具时使用现有系统包管理器 | 仅对待注音内容检查固定版本并试加载模块；优先冻结 pnpm 锁文件，无 pnpm 时用 npm 固定版本，禁用安装脚本 |
| NumPy | 视频渲染环境 | 用于成片静止区域校验，图片不要求 |
| FFmpeg / FFprobe | Homebrew / apt / dnf | 两个都存在则跳过 |
| Pillow、fontTools | PyPI，独立 venv | 符合版本范围的现有环境直接复用，不修改共享环境 |
| 拼音字体 | 随包 OpenMono Regular | 带调音节逐字检查 |
| 中文字体 | 随包霞鹜文楷 Regular，缺失时回退到系统字体 | 逐字检查覆盖，不复制系统商业字体进包 |
| VoxCPM2 | Apple Silicon 使用 MLX；其余使用 PyTorch | 环境与本地模型匹配后复用 |
| 模型权重 | Hugging Face 公开仓库 | 命中完整缓存跳过；未命中下载，可能占数 GB |

默认 Apple Silicon 模型 `mlx-community/VoxCPM2-8bit`，其他平台 `openbmb/VoxCPM2`。首次配音前按需执行 setup，权重齐全后推理阶段离线。PyTorch 路径在 Apple Silicon 主机上不能验证，CPU 生成可能很慢。支持 macOS、Linux；Windows 使用 WSL，不宣称原生 Windows 已验证。

优先检测环境变量 POETRY_PYTHON、POETRY_VOICE_PYTHON、POETRY_MODEL、POETRY_FONT；然后本工具用户数据目录、当前解释器、已有 sweety-handdraw-video 环境与公开 HF 缓存。后者仅用于复用依赖，不调用该项目脚本，删除它后可通过 setup 重建本工具独立环境。

用户数据目录：`${XDG_DATA_HOME:-~/.local/share}/living-poem`。模型、运行配置和绝对路径只写在用户数据目录及忽略的本地文件。本地配音与渲染不需要账号；可选图生视频客户端从项目根目录被忽略的 .env 读取 Key，公共包只含无密钥示例。

安装器不自动安装 Homebrew、不绕过管理员密码、不接受模型的额外许可条款、不修改 Codex 登录或权限。遇到无包管理器、无系统安装权限、磁盘空间不足或网络不可达，报告具体缺项。自动安装不能消除这些环境限制。
