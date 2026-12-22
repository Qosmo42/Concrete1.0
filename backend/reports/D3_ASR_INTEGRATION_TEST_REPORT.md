# D3 真实 ASR 服务端联调测试报告

测试日期：2026-07-31
测试范围：真实 ASR、任务状态机、Worker 并发与租约、失败与重试、幂等、事务一致性、重启恢复
总体结论：通过；Git 提交号待本次工作树提交后补充。

## 1. 数据库迁移

- PostgreSQL 从 `0002_direct_audio_uploads` 成功升级至 `0003_real_asr_transcripts (head)`。
- `alembic check` 输出 `No new upgrade operations detected.`。
- 修复了 PostgreSQL CheckConstraint 在命名约定下被重复添加前缀的问题。
- 失败迁移使用事务型 DDL，首次失败已整体回滚；修复后重新执行成功。

## 2. 自动化测试结果

- 全量测试（包含真实 PostgreSQL 集成用例）：`67 passed`，耗时 `12.02s`。
- PostgreSQL 专项：`4 passed`，覆盖迁移、pgvector、通用任务 `SKIP LOCKED`、转写任务互斥租约及音频/任务双向外键写入顺序。
- Ruff：全部通过。
- `git diff --check`：通过。
- 测试环境有 4 条非失败警告：3 条为当前 Conda 环境未加载新版 pytest-asyncio 配置项，1 条为 Starlette TestClient 弃用提示。

## 3. 真实 Fun-ASR 调用记录

- 供应商：阿里云百炼 DashScope。
- 模型：`fun-asr`。
- 提交模式：`dashscope_temp`，本地 WAV 流式上传至临时 OSS，再提交 `oss://` 地址。
- 测试音频：阿里云官方非敏感双语样例重复拼接，WAV，时长 `11.504s`；报告不包含音频内容。
- 本地 Job：`b232d969-1297-4f5e-8c07-02d632e36ddd`。
- 脱敏供应商任务号：`7f112504...cfa3`。
- 脱敏最终请求号：`58b734ae...39a4`。
- 最终状态：`succeeded`，执行次数 `1/3`，无重试、无重复提交。
- 逐字稿：成功保存 `3` 个分段；sequence 连续、时间范围合法、完整文本与分段拼接一致。
- 重复读取验证：Job 状态稳定、`segment_id` 稳定、ASR 调用日志数量保持 `5 → 5`，未产生新供应商调用。
- HTTP 调用耗时：提交 `220ms`；状态查询 `193ms / 159ms / 187ms`；结果读取 `376ms`；合计 `1135ms`。
- 真实调用统计：任务提交 `1` 次、状态查询 `3` 次、结果读取 `1` 次、失败 `0` 次。
- 敏感扫描：未发现 API Key、Authorization、OSSAccessKeyId、Signature 或完整签名 URL。

详细机器可读记录：`reports/real-asr-smoke-2026-07-31.json`。

## 4. 状态机、重试与费用控制

- 覆盖 `queued → submitting → running → succeeded`。
- 覆盖 `submitting/running → retrying` 及最终失败。
- 自动重试延迟验证为 `10s / 30s`，第 3 次失败后终止。
- 非法 `queued → succeeded`、`succeeded → running`、`cancelled → queued` 均被统一状态机拒绝。
- 成功任务不会再次被 Worker 领取；成功任务手动重试返回冲突。
- 查询临时失败持续查询同一个 `provider_job_id`，不会重复上传。
- 真实提交结果未知且供应商不保证幂等时，任务以 `ASR_SUBMISSION_OUTCOME_UNKNOWN` 安全终止，避免重复计费。
- 临时 OSS 上传失败发生在真实任务提交前，可安全重试；测试确认重试后只产生一次 ASR submit。
- 429、5xx、连接超时映射为临时错误；400、401、音频哈希异常、格式错误和超限映射为永久错误。

## 5. Worker 并发、租约与恢复

- SQLite 并发测试确认两个 Worker 只能有一个提交同一任务。
- PostgreSQL 实测 `SELECT ... FOR UPDATE SKIP LOCKED` 和租约互斥通过。
- 已有 `provider_job_id` 的过期租约任务由新 Worker 接续查询，submit 次数保持不变。
- 提交前 `preparing_source` 阶段重启可重新准备来源并只执行一次真实 submit。
- 提交结果未知阶段不会盲目重传。
- 结果持久化注入失败时事务整体回滚，任务不成功；新 Worker 恢复后复用原供应商任务并只保存一份逐字稿。
- 单个任务永久失败后，Worker 能继续处理下一任务，进程不退出。

## 6. 幂等与数据一致性

- 同一上传幂等键重复请求复用原音频和任务。
- 同一会议、相同内容、不同幂等键仍只生成一份音频和任务。
- 同一幂等键提交不同内容返回幂等冲突。
- 同一会议上传不同最终音频返回冲突。
- 手动重试接口支持 Idempotency-Key 重放，不重复生成重试记录。
- 重复任务查询和逐字稿查询不写数据、不调用供应商。
- `segment_id` 由稳定输入生成，重复查询和服务重启后保持不变。
- 分段存储与任务成功状态在同一事务中；注入存储异常时逐字稿数量为 0，任务不进入 succeeded。
- 分段按 sequence 正序，空文本和非法时间范围被拒绝，`full_text` 严格由分段拼接生成。

## 7. 对应代码与测试

- 真实供应商：`app/asr/dashscope_provider.py`
- Worker：`app/workers/transcription.py`
- 状态机：`app/services/transcription_state.py`
- 事务与逐字稿：`app/services/transcription.py`
- 数据库迁移：`migrations/versions/0003_real_asr_transcripts.py`
- 真实联调脚本：`scripts/run_real_asr_e2e.py`
- Provider 测试：`tests/test_asr_provider.py`
- 状态机测试：`tests/test_transcription_state_machine.py`
- Worker/恢复/事务测试：`tests/test_transcription_workflow.py`
- PostgreSQL 并发测试：`tests/test_postgresql_integration.py`

## 8. Git 状态

- 当前分支：`master`。
- 真实 ASR 服务端实现提交：`db8daa49b35a3aaf113ab0b28819ef674064d0b6`。
- 已合并远程 D3 客户端提交：`86b22359723d0fb05e208a9b6e33f54a295f45fc`。
- 修改前基线提交：`962fbf33e1adb1df18d7c62486c81708812007c6`。
- 无关的 `src-tauri/Cargo.toml` 用户修改未纳入本次提交。

## 9. 安全与限制

- `.env` 被 Git 忽略；报告和测试输出不包含密钥、Token 或完整签名地址。
- DashScope 临时 OSS 文件 48 小时后自动失效，仅适合本地开发联调；生产高并发应改用自有私有 OSS。
- 真实测试记录保留在本地 PostgreSQL，便于复核任务、逐字稿和调用日志。
