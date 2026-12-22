# D2 音频录音与上传联调

## 客户端职责

React 只负责按钮、计时、进度和状态展示。Tauri/Rust 负责：

1. 枚举 Windows 音频输入设备，并按用户选择打开麦克风。
2. `POST /api/v1/meetings` 创建会议并持久化 `meeting_id`。
3. 从所选输入设备采集音频，直接写入 16-bit PCM WAV。
4. 暂停时停止写入采样，继续时复用同一个 WAV Writer。
5. 结束时完成 WAV 文件头和落盘。
6. `POST /api/v1/meetings/{meeting_id}/seal` 封存会议。
7. 对最终完整 WAV 计算 SHA-256。
8. 以文件流发送 multipart 请求，不把完整 WAV 读入 WebView 或 Rust 内存。
9. 保存上传状态；网络失败后复用原 `Idempotency-Key` 重试。

## 本地数据

Windows 应用数据目录下保存：

- `recordings/{meeting_id}_{yyyyMMddTHHmmss}.wav`
- `latest-audio-upload.json`
- `audio-files.json`

历史文件包含会议 ID、WAV 路径、创建/结束时间、封存状态、文件大小、时长、采样率、声道数、SHA-256、幂等键、上传状态、错误信息及服务端返回 ID。

即使封存接口临时失败，WAV 和状态文件也会保留。重试动作会先补做封存，再上传音频。

客户端启动时会重新读取 `audio-files.json`，过滤已经不存在的文件，并通过仅限录音目录的 Tauri Asset Protocol 播放本地 WAV。

## 服务配置

默认地址：

```text
http://127.0.0.1:8000
```

启动前可覆盖：

```powershell
$env:PKB_API_BASE_URL = "http://127.0.0.1:8000"
npm.cmd run tauri dev
```

代码中的固定 UUID 只供 D2 本地联调使用，不是正式认证方案。

## Tauri 命令

| 命令 | 说明 |
| --- | --- |
| `list_audio_devices` | 枚举麦克风及系统默认设备 |
| `start_recording` | 创建会议并启动用户选择的麦克风 |
| `pause_recording` | 暂停写入采样 |
| `resume_recording` | 继续写入同一 WAV |
| `stop_recording` | 完成 WAV、封存、哈希并上传 |
| `retry_upload` | 使用持久化记录补封存或重试上传 |
| `latest_upload` | 恢复最近一次上传状态 |
| `list_audio_files` | 读取仍然存在的历史 WAV 记录 |
| `get_meeting` | 查询服务端会议及 `audio_files` |

## 验收限制

完整联调需要 `PKB_API_BASE_URL` 对应的 FastAPI 服务已实现附件约定的 `/api/v1/meetings` 接口。本仓库不包含该服务端实现。
