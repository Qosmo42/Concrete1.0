# D4 会议分析客户端联调契约

客户端实现独立于转写状态的会议分析任务、结果展示、来源定位和幂等重试。服务端响应继续使用统一的 `success/data/error` envelope。

## 接口

- `POST /api/v1/meetings/{meeting_id}/analysis`：创建或幂等复用分析任务。
- `GET /api/v1/analysis-jobs/{job_id}`：只查询状态，不触发模型调用。
- `GET /api/v1/meetings/{meeting_id}/analysis`：读取成功结果。
- `POST /api/v1/analysis-jobs/{job_id}/retry`：幂等重试失败任务。
- `PATCH /api/v1/analysis-candidates/{candidate_id}`：仅更新标题、内容、负责人、截止时间，body 必须携带 `expected_version`。
- `POST /api/v1/analysis-candidates/{candidate_id}/confirm`：确认候选项，body 携带 `expected_version`。
- `POST /api/v1/analysis-candidates/{candidate_id}/reject`：拒绝候选项，body 携带 `expected_version`。

任务状态为 `queued | running | retrying | succeeded | failed`。创建接口至少返回 `job_id`、`meeting_id`、`status`、`created_at`、`updated_at`；失败响应只返回项目错误码和脱敏文案。

## 结果字段

结果至少包含 `title`、`overall_summary`、`key_points`、`decision_candidates`、`action_item_candidates`。每个候选项包含 `item_id`、`text`、可空的 `owner`、`due_at`、`confidence` 和 `source_segment_ids`。

候选项另需返回 `review_status`、`reviewed_at` 和正整数 `version`。服务端版本冲突使用 HTTP 409 和项目错误码 `VERSION_CONFLICT`；客户端收到冲突后放弃本地覆盖并重新读取整个分析结果。候选项审核不使用 LocalStorage。

来源中的 `segment_id` 必须直接引用逐字稿接口返回的原始标识。客户端通过 `/meetings/{meeting_id}/transcript?segment_id={segment_id}` 定位分段并将播放器跳转到原始 `start_ms`。
