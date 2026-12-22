# D3 客户端转写联调

客户端只消费真实服务端数据，不生成模拟逐字稿，也不会在状态查询或逐字稿查询时提交新的 ASR 请求。

## 服务端契约

- `GET /api/v1/jobs/{job_id}`：返回 `job_id`、`meeting_id`、`audio_id`、`status`、`created_at`、`updated_at`，失败时可返回安全的 `error_code`、`error_message`。
- `POST /api/v1/jobs/{job_id}/retry`：仅用于失败任务。客户端会先提示可能产生 ASR 费用，并阻止重复点击。
- `GET /api/v1/meetings/{meeting_id}/transcript`：返回 `full_text` 与 `segments`。分段字段遵循 `TranscriptSegment`，时间单位为毫秒。

## 本地恢复

上传成功后，`audio-files.json` 同时保存上传状态和转写状态，并保存 `audio_id`、`job_id`、创建/更新时间。幂等上传复用原记录和原任务。即使本地 WAV 被移动，任务记录仍保留，页面会明确提示音频不可播放。

打开录音页时，所有未完成任务独立恢复轮询；打开逐字稿页时只为当前 `job_id` 保留一个定时器。前 30 秒每 2 秒一次，之后每 5 秒一次；连续网络异常指数退避，最长 10 秒。组件卸载或任务终态会停止轮询。

## 真实 ASR 链路

服务端已经提供上述三个 D3 路由，并接入小米 `mimo-v2.5-asr`。Worker 领取上传时创建的转写任务后，按小米官方 Chat Completions 音频协议同步识别受控音频，并将返回文本规范化为统一毫秒范围后写入 `transcript_segments`。

客户端查询任务和逐字稿不会再次提交 ASR。小米接口没有按任务 ID 再次拉取同步结果的能力，因此 Worker 会在同一次调用成功后立即持久化逐字稿；结果未知时不会自动重复计费调用。

本机真实录音验收结果：任务经过 Worker 完成，状态为 `succeeded`，服务端保存了真实 ASR 返回的分段和完整逐字稿；未使用固定文本或直接写数据库绕过 Worker。
