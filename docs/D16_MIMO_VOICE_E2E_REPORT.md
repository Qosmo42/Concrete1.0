# D16 MiMo 语音问答端到端报告

执行时间：2026-08-19（Asia/Shanghai）。数据为仓库脚本生成的非敏感验收数据；报告不保存问题正文、回答正文、API Key 或签名 URL。

| 阶段 | 实际结果 |
| --- | --- |
| 问题 WAV | 已生成并上传；SHA-256 已记录在脱敏 JSON 证据中 |
| MiMo ASR | `xiaomi_mimo` / `mimo-v2.5-asr` 成功 |
| 正式知识检索 | 命中 1 条；本环境为词法检索，Embedding 供应商调用次数为 0 |
| MiMo 回答 | `mimo-v2.5-pro` 成功，1 次供应商调用 |
| MiMo TTS | `mimo-v2.5-tts` 成功，生成 WAV 并完成 SHA-256 校验 |
| 幂等 | 相同上传重放得到验证；未出现重复 ASR/回答/TTS 调用 |
| 引用定位 | 返回了完整引用定位字段 |

最终状态：`succeeded`。机器可读脱敏证据：`backend/reports/D16_REAL_MIMO_VOICE_QA_REPORT_8_19.json`。

未替代的人工项目：桌面麦克风真实录制、播放器暂停/续播/停止、连续两轮不串音、USB 拔出和 WebSocket 断线恢复。
