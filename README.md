# dsh-auto-rag

为 DSH 提供长期对话记忆，由本地 Python BGE-M3 检索服务提供支持。该插件捕获对话轮次，将其分块并计算哈希，写入后端，并在每个智能体步骤之前检索相关回忆，将其作为参考上下文注入。

本软件包包含一个**设置页面**，可配置后端 URL、检索调优、会话白名单，以及一个**一键后端下载器**。

> Python 后端、BGE-M3 模型和向量存储**未随包提供**。请单独安装它们（参见[后端设置](#backend-setup)）。

## 功能介绍

- 从配置的会话中捕获用户/助手消息（白名单为空 = 所有会话）。
- 将消息拆分为块，分配确定性的 ID，并写入后端（`POST /write`）。
- 在每个步骤之前，检索匹配的记忆（`POST /recall`），并将 `[参考记忆]` 块注入提示词。
- 包含三个面向模型的工具：`rag_recall`、`rag_zoom`、`rag_timeline`。

## 配置（设置页面）

打开**设置 → 自动记忆检索 / Auto memory recall**（或插件的配置卡片）进行编辑：

| 字段 | 含义 |
|---|---|
| `serviceUrl` | 后端地址，默认 `http://127.0.0.1:5000` |
| `topK` / `minScore` | 注入的结果数量和最低分数 |
| `injectMaxChars` | 注入记忆的字符预算 |
| `contextWindowMs` | 将上一条助手回复折叠进模糊查询的时间窗口 |
| `searchTimeoutMs` / `writeTimeoutMs` | HTTP 超时时间 |
| `sessionIds` | 以换行分隔的会话白名单；为空 = 所有会话 |
| `backendRepo` / `backendDir` | 用于一键下载的后端 Git URL 和本地克隆目录 |

使用**测试连接 / Test connection**来探测后端的 `/health` 端点。

设置会在插件重新加载后生效。

## 后端设置

一键下载器通过 `git clone --depth 1` 将 `backendRepo` 克隆到 `backendDir`。你可以从设置页面（**一键下载后端 / Download backend**）或命令行触发它：

```bash
node scripts/install-backend.mjs https://github.com/vghhghkff/bge-m3-rag.git ./dsh-auto-rag-backend
```

克隆完成后，下载 BGE-M3 模型、安装 Python 依赖，并自行启动服务：

```bash
cd dsh-auto-rag-backend
python -m venv .venv
# Windows: .venv\Scripts\activate   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
# download BAAI/bge-m3 to ./bge-m3-model, set "model_path" in rag.config.json
python final_migrate.py            # migrate if needed, then serve on 127.0.0.1:5000
# Windows alternative: .\start_rag.ps1
```

后端必须提供 `POST /recall`、`POST /write`、`/zoom`、`/timeline` 和 `GET /health`（参见后端仓库的 README）。在设置页面中将 `serviceUrl` 指向它。

默认后端是 [`github:vghhghkff/bge-m3-rag`](https://github.com/vghhghkff/bge-m3-rag)，这是一个与本插件并行维护的独立仓库。任何提供上述端点的 BGE-M3 后端都可以使用——如果你愿意，可以将 `backendRepo` 指向你自己的仓库。

## 在另一台电脑上安装

1. **DSH 插件面板（最简单）：** 插件 → 添加插件 → 选择此文件夹。
2. **GitHub 规格：** 使用 `github:vghhghkff/dsh-auto-rag` 安装，然后在设置中填写后端仓库 URL。
3. **手动复制：** 将此文件夹复制到 DSH 配置文件的插件目录。

无需构建步骤；浏览器部分是手写的 ModuleLoader 包。

## 许可证

MIT —— 参见 [LICENSE](LICENSE)。
