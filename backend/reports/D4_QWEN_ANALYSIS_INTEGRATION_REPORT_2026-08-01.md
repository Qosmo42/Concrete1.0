# D4 真实千问会议分析完整联调报告

执行日期：2026-08-01（Asia/Shanghai）

## 测试边界

- 使用专门创建的非敏感中文会议逐字稿夹具。
- 逐字稿包含 4 个有稳定 UUID 的分段，明确包含版本发布决定、两项有负责人和截止日期的待办，以及发布前安全审计要求。
- 本报告和 JSON 证据不包含逐字稿正文、分析正文、API Key、认证头或完整供应商请求编号。
- 真实模型使用 DashScope `qwen3.7-plus`，提示词版本 `meeting-analysis-v6`。

## 真实千问调用

- 会议：`5fbf011a-8d72-43aa-ad84-a0872a79d5ad`。
- 分析任务：`85f760e8-7057-4eca-b034-bacba773ed34`。
- 状态：`succeeded`。
- 调用次数：1。
- 脱敏供应商请求编号：`78e0eb5e...cab9`。
- 模型调用耗时：16905 ms。
- 结果保存：成功。
- 审核状态：`needs_review`。

## 结构化结果完整性

- 摘要标题和整体摘要均非空。
- 关键要点：2 条。
- 决策候选：2 条。
- 待办候选：2 条。
- 每条候选均完整包含 `candidate_id`、`title`、`content`、`owner`、`due_at`、`confidence`、`source_segment_ids`。
- 所有候选 ID 均为合法、唯一、稳定的 UUID。
- 所有置信度均位于 0 到 1。
- 两项待办均识别出负责人和可解析的 ISO 日期。
- 查询接口重复读取时返回内容和候选 ID 完全一致。

## 来源真实性和会议归属

- 所有候选的 `source_segment_ids` 均非空。
- 所有来源 ID 均真实存在于 `transcript_segments`。
- 所有来源分段的 `meeting_id`、`transcript_id` 均与当前分析任务一致。
- 分析结果、任务输入和当前逐字稿重新计算的 `transcript_hash` 完全一致。
- 按会议查询和按任务查询返回完全一致。
- API 返回的来源 ID 集合与数据库结果完全一致。

## 幂等和重复执行保护

- 使用同一会议、逐字稿哈希和提示词版本再次执行真实联调脚本。
- 返回原任务 `85f760e8-7057-4eca-b034-bacba773ed34`。
- `idempotent_job_replay=true`。
- `attempt_count` 保持 1。
- 供应商耗时和脱敏请求编号保持不变，没有再次调用模型。
- 自动化测试验证 Worker 再次运行不会重复调用模型或重复保存结果。
- 成功任务无法通过重试接口再次调用模型；失败任务重试请求支持幂等。

## 事务和日志安全

- 保存失败测试在 `MeetingAnalysis` INSERT 已执行 `flush` 后人为抛错。
- 外层事务完整回滚，`meeting_analyses` 中没有残留半成品。
- 对应任务最终状态为 `failed`，不会误标 `succeeded`。
- 未知或跨会议的来源分段 ID 被拒绝。
- 模型认证失败不会返回供应商原始响应或测试密钥。
- Worker 日志不包含模型密钥和完整逐字稿。
- 供应商请求编号只保存脱敏形式。
- 正式 `processing_results` 写入数为 0；分析候选没有自动进入正式知识库。

## 自动化结果

- Ruff：All checks passed。
- 普通测试：75 passed，5 个 PostgreSQL 专项按环境跳过。
- PostgreSQL 专项：5 passed。
- 重点失败注入：重复 Worker、未知来源、flush 后保存失败回滚、重试幂等、认证日志脱敏全部通过。

## 证据文件

- `real-analysis-semantic-completeness-v6-2026-08-01.json`：真实模型成功调用和完整性计数。
- `real-analysis-semantic-idempotent-replay-v6-2026-08-01.json`：幂等重放且无重复模型调用。
