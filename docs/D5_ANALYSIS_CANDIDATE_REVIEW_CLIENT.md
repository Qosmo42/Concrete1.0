# D5 分析候选项审核客户端联调约定

所有接口使用 `/api/v1` 前缀、D2 约定的身份请求头和统一 `success/data/error/meta` 响应包络。审核操作仅允许 `owner` 身份。

## 查询结果

`GET /api/v1/meetings/{meeting_id}/analysis` 与 `GET /api/v1/analysis-jobs/{job_id}` 保留 D4 的 `key_points`、`decisions`、`action_items`、`item_id` 和 `text` 等兼容字段，同时为每个候选项返回：

- `id` / `candidate_id`：同一个 D4 UUID5 候选 ID；
- `category`：`key_point | decision | action_item`；
- `original_title`、`original_content`、`original_owner`、`original_due_at`：AI 原始只读值；
- `title`、`content`、`owner`、`due_at`：当前可编辑值；
- `confidence`、`source_segment_ids`：系统只读值；
- `review_status`：`needs_review | approved | rejected`；
- `reviewer_id`、`reviewed_at`；
- `version`：下次写操作必须携带的乐观锁版本。

客户端不得提供修改原始字段、`confidence` 或 `source_segment_ids` 的请求入口。

## 编辑

```http
PATCH /api/v1/analysis-candidates/{candidate_id}
Content-Type: application/json
```

```json
{
  "expected_version": 1,
  "title": "调整后的标题",
  "content": "调整后的内容",
  "owner": "负责人",
  "due_at": "2026-08-10T18:00:00+08:00"
}
```

除 `expected_version` 外，至少提供一个可编辑字段；`owner` 和 `due_at` 可显式传 `null` 清空。任何只读字段都会以 `422 VALIDATION_ERROR` 拒绝。

## 确认与拒绝

```http
POST /api/v1/analysis-candidates/{candidate_id}/confirm
POST /api/v1/analysis-candidates/{candidate_id}/reject
Content-Type: application/json
```

```json
{
  "expected_version": 1
}
```

首次成功审核会递增 `version`。相同方向的重复请求返回 `200`、保持版本不变，并返回 `idempotent_replay: true`。确认后拒绝或拒绝后确认返回 `409 INVALID_STATE_TRANSITION`；终态候选项编辑返回 `409 CANDIDATE_NOT_EDITABLE`。

## 版本冲突

版本不一致返回 `409 VERSION_CONFLICT`，`error.details` 只包含：

```json
{
  "candidate_id": "候选 UUID",
  "expected_version": 1,
  "current_version": 2
}
```

客户端收到冲突后应重新查询分析结果，展示最新版本，再由用户决定是否重新提交；不要自动覆盖。确认候选项目前只改变审核状态，不会自动写入正式知识库。
