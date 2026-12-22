# D4 真实千问会议分析联调测试报告

执行日期：2026-08-01（Asia/Shanghai）

合并基线：`master@d9af5e7`（已包含远程 D4 客户端工作流）

## 实现范围

- DashScope OpenAI 兼容 `ModelGateway`，会议分析模型为 `qwen-plus`。
- `POST /api/v1/meetings/{meeting_id}/analysis`。
- `GET /api/v1/meetings/{meeting_id}/analysis`。
- `GET /api/v1/analysis-jobs/{job_id}`。
- `POST /api/v1/analysis-jobs/{job_id}/retry`。
- 独立会议分析 Worker、任务租约隔离、异常退出费用保护和幂等重放。
- `meeting_analyses` 与 `analysis_retry_requests` 数据表及 Alembic 迁移。
- 严格 JSON/字段/置信度/真实 `source_segment_ids` 校验、基础去重和稳定候选 ID。
- 结果仅保存为 `needs_review`，未写入正式知识库。

## 数据库迁移

- 升级前版本：`0003_real_asr_transcripts`。
- 升级后版本：`0004_meeting_analysis (head)`。
- `alembic check`：`No new upgrade operations detected.`
- PostgreSQL + pgvector 专项测试：5 passed。
- 多 Worker `FOR UPDATE SKIP LOCKED`、分析任务/旧 `compile_meeting` 队列隔离通过。

## 自动化测试

- 完整普通测试：75 passed，5 个 PostgreSQL 专项用例在无 `TEST_DATABASE_URL` 的普通测试中按设计跳过。
- 单独配置本机 PostgreSQL 后：5 passed，75 deselected。
- Ruff：All checks passed。
- OpenAPI 已重新导出并通过结构校验。
- 远程 D4 客户端合同已联调：补充按分析任务 ID 查询接口、扁平兼容字段及幂等重试请求头/请求体。
- 客户端 Vitest：5 passed；Oxlint 通过；TypeScript + Vite 生产构建通过。
- 本机未配置 Rust 默认工具链，因此未执行 `cargo test`；Rust 改动仅为已有 reqwest 请求增加幂等头和 JSON 请求体。

覆盖内容包括：转写未完成、空逐字稿、任务幂等、真实网关请求合同、非法 JSON、空结果、必要字段缺失、未知来源分段、负责人/日期为空、候选去重、重复 Worker 执行、保存失败事务保护、查询只读、重试幂等、成功任务禁止重试、日志不包含密钥和完整逐字稿。

## 真实 DashScope 调用

测试输入使用此前 D3 非敏感中文 ASR 联调逐字稿；报告不包含逐字稿正文或模型结果正文。

### 提示合同 v1：受控失败验证

- 分析任务：`3fddd7c9-eefb-4f63-ac46-dd8449eb5dd1`。
- 模型：`qwen-plus`。
- 状态：`failed`。
- 统一错误码：`MODEL_RESULT_SCHEMA_INVALID`。
- 脱敏请求编号：`bdfb4b45...6bc4`。
- 调用耗时：1062 ms。
- 验证结果：不合法结构被拒绝，没有保存半成品结果，任务没有标记成功。

### 提示合同 v2：成功链路

- 分析任务：`2f89070a-5068-417d-b24b-9f9fd0a1b755`。
- 模型：`qwen-plus`。
- 状态：`succeeded`。
- 脱敏请求编号：`4125fd0c...fa28`。
- 调用耗时：3546 ms。
- 保存结果：是。
- 审核状态：`needs_review`。
- 关键要点：1 条；决策：0 条；待办：0 条。
- 候选 ID 唯一：是。
- 所有来源分段均真实存在：是。

### 幂等与费用控制

对同一会议、逐字稿哈希和提示词 v2 再次执行联调脚本：

- 返回同一分析任务 `2f89070a-5068-417d-b24b-9f9fd0a1b755`。
- `idempotent_job_replay=true`。
- `attempt_count` 保持 1。
- 复用原脱敏请求编号与已保存结果，没有再次调用模型。

## 安全检查

- `.env` 已由 Git 忽略，未纳入本报告或变更清单。
- `.env.example` 仅保留空密钥占位；DashScope 可复用本地 `ASR_API_KEY`。
- 请求认证头、API Key、原始模型响应、完整逐字稿均未写入数据库错误信息或日志。
- 供应商请求编号只保存脱敏形式。
- 三份 JSON 调用记录均明确标记 `transcript_included=false`、`result_text_included=false`、`secrets_included=false`。

## 对应材料

- `real-analysis-smoke-2026-08-01.json`：结构不合法的受控失败记录。
- `real-analysis-smoke-2026-08-01-v2.json`：真实千问成功调用记录。
- `real-analysis-idempotent-replay-2026-08-01.json`：无重复模型调用的幂等重放记录。
- 对应 Git 提交号：以包含本报告的 D4 服务端提交记录为准。
