<div align="center">

# fl-agent

让 Agent 通过命令行，在后台操作 FL Studio。

`Windows x64` · `CLI + Codex Skill` · `0.3.1 alpha`

</div>

## 能力

| 模块 | 当前支持 |
| :--- | :--- |
| 工程 | 实例发现、显式 PID 连接、工程状态读取 |
| 音符 | 原生 Pattern 音符读写、表达属性、步进事件、并发指纹校验 |
| 通道与音色 | Sampler 创建／移除、本地音频加载、已识别的 FL 自带 generator 预设 |
| 混音与播放 | 通道／混音器参数、路由读取、公开插件参数、BPM 与播放控制 |
| Playlist | 读取片段，修改已有片段的位置、长度与轨道 |
| 本地素材 | 安装素材与用户目录索引、搜索、音频预览和技术分析 |
| Agent 任务 | JSON 接口、能力查询、串行批次、后台任务、取消与状态回验 |

**尚未支持：** Playlist 片段新建／删除、原生自动化、普通工程保存、FL 渲染／分轨、Edison／Newtone／Patcher 深度编辑。独立冷启动尚未通过完整就绪验收；`project.save` 仅开放专用测试工程。

> 原生桥接直接修改当前工程，存在崩溃及未保存改动丢失风险。使用前请手动保存工程。

## 安装

需要 Python 3.12+、PATH 中可用的 x64 `g++`，以及 **FL Studio 26.1.7.5653**。其他 FL 版本会被指纹校验拒绝。

```powershell
git clone https://github.com/FallingSkyQwQ/fl-agent.git
cd fl-agent

py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-build.lock -e .
.\.venv\Scripts\python.exe scripts\build.py
.\dist\fl-agent.exe install
```

安装会配置用户 PATH 与 Codex Skill；完成后新开终端。

## 使用

先在 FL Studio 打开工程，再选择目标 PID：

```powershell
fl-agent session list
fl-agent session attach --pid 1234
fl-agent capabilities --pid 1234
fl-agent project scene --pid 1234
```

```powershell
fl-agent channel list --pid 1234
fl-agent playlist clips --pid 1234
fl-agent notes read --pid 1234 --input notes-request.json
fl-agent notes write --pid 1234 --input notes.json
```

`notes-request.json`：

```json
{"pattern":1,"channel":0}
```

Channel／Mixer／插件参数从 **0** 起，Pattern／Playlist 轨道从 **1** 起。音符时间使用 ticks，并读取工程 PPQ；参数使用 normalized 值。

所有结果默认 JSON。`--input` 接收 UTF-8 JSON 文件，`--json` 接收参数对象；写入音符需携带读取结果中的 `expected_fingerprint`。

### 本地素材

```powershell
fl-agent assets add-root D:\Samples
fl-agent assets index
fl-agent assets search kick --type audio --limit 20
fl-agent assets preview RESOURCE_ID --output preview.wav --duration 5
fl-agent audio analyze preview.wav
```

素材预览只处理已有音频，不是 FL 渲染。

### 批量任务

`task.json`：

```json
{"steps":[{"operation":"channel.list","args":{}},{"operation":"transport.status","args":{}}]}
```

```powershell
fl-agent batch validate --input task.json
fl-agent batch run --pid 1234 --input task.json --async
fl-agent job status JOB_UUID
fl-agent job cancel JOB_UUID
```

批次遇错停止，不自动回滚；取消在当前操作结束后生效。超时或断连后先读实际状态，不直接重放。

## Codex Skill

安装后可使用 [`fl-studio-compose`](skill/fl-studio-compose/SKILL.md)：

```text
使用 $fl-studio-compose，先了解我的风格、情绪和时长，再检查 FL 工程并制定制作方案。
```

内置乐理、节奏编曲、音色设计、混音与反馈迭代指南。Agent 先检查实际能力，再执行可用操作；最终音乐质量由人类试听判断。

## 连接与安全

- 后台原生桥接，不模拟鼠标、键盘或窗口点击，不修改 FL 原始二进制。
- 使用本地素材与 FL 自带插件；不接入第三方插件适配、在线素材下载或硬件输入录音。
- 已有 FL 实例时，普通 `session start` 会拒绝启动，避免工程路径转发到原会话。
- `session detach --pid 1234` 仅断开桥接，不关闭 FL；`fl-agent uninstall` 移除受管理的安装文件。

## 开发

```powershell
.\.venv\Scripts\python.exe scripts\build.py --native-only
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe scripts\build.py --package-only
```

仓库不包含 FL 二进制、用户工程或素材。
