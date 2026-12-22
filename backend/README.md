# 个人知识库 AI 处理服务

这是根据《个人知识库系统开发手册》和《个人知识库系统技术栈、架构、形式说明》初始化的 FastAPI 后端。它负责密文上传清单、会议聚合状态、PostgreSQL Job、加密结果元数据、pgvector 检索和受控问答。

## 本次实现边界

- “冻结上传”按 `finalize/seal` 实现：客户端先把密文分片上传到对象存储，再登记每片大小、SHA-256 与 ETag；冻结接口校验有序清单、总大小、整包声明哈希和对象版本，并生成不可变 `manifest_sha256`。
- D2 客户端联调增加 WAV 直传链路：服务端把通过校验的文件保存到 `data/audio/{meeting_id}/{audio_id}.wav`，数据库只保存音频元数据和任务引用。
- PostgreSQL 不保存录音、转写、知识正文、问题或答案明文，只保存租户/权限元数据、密文对象引用、哈希、来源定位和向量。
- 全文检索仍属于本地 SQLite FTS5。云端 `/search` 只做权限前置的 pgvector 检索，返回密文引用；控制服务解密最小候选后，才把临时上下文提交给 `/qa`。
- FastAPI 是内部 AI/处理服务。生产环境应由 Go 控制服务通过 mTLS 或签名身份传递下列请求头，不能把当前头部直接暴露给不可信客户端。
- S3 预签名 URL、第三方模型授权 UI 和 Go 控制服务不在本仓库内；本服务已包含真实 ASR Worker、逐字稿持久化，以及小米 MiMo 与阿里云兼容适配器。

## 目录

```text
app/
  api/          # FastAPI 路由、依赖和请求身份
  core/         # 配置、统一响应、错误处理、request_id
  db/           # SQLAlchemy async Database、PostgreSQL Job 租约
  models/       # PostgreSQL 元数据模型
  schemas/      # Pydantic 请求/响应契约
  services/     # 上传、会议、任务、结果、权限、检索和问答
  workers/      # 可注入 handler 的 fail-closed Worker
migrations/     # Alembic 初始迁移（含 vector 扩展和 HNSW）
openapi/        # 生成的 OpenAPI 初稿
scripts/        # OpenAPI 导出脚本
tests/          # API、状态机、权限和 PostgreSQL 集成测试
```

## 启动

建议使用干净的 Python 3.11 或 3.12 环境，并禁止混用用户级 site-packages。

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
Copy-Item .env.example .env
```

在 `.env` 中换成本地 PostgreSQL 连接信息。示例文件只含占位密码和空模型密钥。

```powershell
alembic upgrade head
python -m app.server --reload
```

`python -m app.server` is the official API entry point. On Windows it passes a
`SelectorEventLoop` factory directly to Uvicorn (including its reload child),
which is required by async Psycopg. Linux and macOS keep Uvicorn's default loop
selection. The entry point runs one API worker and supports normal signal-based
shutdown, FastAPI lifespan cleanup, and database-pool disposal.

Windows PowerShell can use the checked-in wrapper:

```powershell
.\scripts\start-api.ps1 -Reload
```

Do not use bare `python -m uvicorn app.main:app` as the Windows service command;
that bypasses the explicit Selector loop configuration.

默认入口：

- Swagger UI: `http://127.0.0.1:8000/docs`
- OpenAPI: `http://127.0.0.1:8000/openapi.json`
- 数据库就绪: `GET /health`
- 编排就绪探针: `GET /ready`
- 进程存活: `GET /health/live`
- 版本: `GET /version`

`/health` 会执行 PostgreSQL `SELECT 1`，数据库不可用时返回统一的 `503 DATABASE_UNAVAILABLE`。`/health/live` 不依赖外部服务。

## 身份与权限头

业务接口要求：

```text
X-Vault-ID: <uuid>
X-Actor-ID: <uuid>
X-Actor-Role: owner | project_member | service | worker
X-Project-ID: <uuid，可选>
X-Classification-Ceiling: L0 | L1 | L2 | L3
```

创建上传、处理任务和会议 WAV 直传还要求 `Idempotency-Key`。同一音频重试必须复用原幂等键。Worker 领取、失败回调和结果发布要求 `X-Worker-ID`。

这些头表示上游已验证的身份上下文，不是最终认证机制。生产部署必须让 FastAPI 只信任控制服务注入的头，并在 Worker 真正解密、调用模型之前重新校验授权。

## Meeting list

`GET /api/v1/meetings` accepts `limit`, `cursor`, `project_id`,
`classification`, `capture_state`, `sync_state`, and `ingest_status`. Results
are ordered by `started_at DESC, id DESC`; pass `next_cursor` unchanged to get
the following page. Each item includes the three meeting state axes,
`audio_count`, and `latest_task`.

Vault, project-membership, and classification predicates are applied by the
database query. Project members are restricted to their current project, and
L3 meetings are excluded from the list for every role.

## Global knowledge workspace APIs

- `GET /api/v1/dashboard` returns permission-scoped meeting, review, indexing,
  task, and alert aggregates. L3 meetings are excluded from every dashboard
  count and recent-item query.
- `GET /api/v1/analysis-candidates` supports `status`, `category`,
  `meeting_id`, `project_id`, `limit`, and opaque `cursor` filters.
- `POST /api/v1/analysis-candidates/batch-confirm` and `batch-reject` accept at
  most 50 `{candidate_id, expected_version}` items and return per-item partial
  success results.
- `GET /api/v1/knowledge-objects` supports project, meeting, type, index state,
  active-state, and cursor filters without returning knowledge body text.
- `POST /api/v1/knowledge-objects/{id}/deactivate` and `reactivate` are
  owner-only optimistic-lock operations. Reactivation queues a fresh embedding
  generation while previous vectors remain inactive.
- `GET /api/v1/processing-tasks` supports task, status, meeting, project, and
  cursor filters and returns only a redacted error summary.

All list cursors are opaque and must be passed back unchanged. Permission,
project, classification, and status predicates are applied in SQL before rows
are returned.

## API 主流程

1. `POST /api/v1/meetings` 创建录音中的会议，初始状态为 `idle / pending / captured`。
2. 录音文件成功生成后，调用 `POST /api/v1/meetings/{id}/seal` 设置 `ended_at` 并封存会议。
3. `POST /api/v1/meetings/{id}/audio` 直传 WAV，服务端校验并自动创建 queued 转写任务。
4. `GET /api/v1/meetings/{id}` 查询会议及持久化的 `audio_files`。
5. 原有对象存储流程继续使用 `POST /api/v1/uploads`、分片完成接口和 `/freeze`。
6. `POST /api/v1/processing-tasks` 仍可按 `upload_id + manifest_sha256` 手动创建其他处理任务。
7. Worker 调用 `POST /api/v1/processing-tasks/internal/claim` 领取 Job。
8. Worker 重新加密结果后调用 `POST /api/v1/processing-tasks/{id}/results`。
9. 主人通过 `POST /api/v1/results/{id}/confirm` 或 `/reject` 审核候选。
10. `POST /api/v1/knowledge-indexes` 登记不含明文的向量索引。
11. `POST /api/v1/search` 先做租户、项目与密级过滤，再进行向量排序。
12. `POST /api/v1/qa` 校验临时上下文 ID、权限与内容哈希后回答；未配置模型时返回证据原文摘录。

## D2 WAV 直传契约

上传接口为：

```text
POST /api/v1/meetings/{meeting_id}/audio
Idempotency-Key: audio-upload-<客户端音频记录 UUID>
Content-Type: multipart/form-data
```

multipart 只包含 `file` 和 `sha256`。`sha256` 必须是完整 WAV 文件的 64 位小写十六进制 SHA-256。服务端只接受 `.wav`、`audio/wav` 或 `audio/x-wav`，并检查 RIFF/WAVE 文件头及 WAV 结构。文件硬上限为 500 MiB，可通过 `AUDIO_MAX_UPLOAD_BYTES` 调低，但不能调高；存储根目录由 `AUDIO_STORAGE_ROOT` 控制。

首次上传返回 201；同一 `Idempotency-Key`、会议和哈希的重试返回 200，并复用原 `audio.id` 与 queued `transcription_task.id`。同一幂等键对应不同会议或哈希时返回 `409 IDEMPOTENCY_CONFLICT`。

会议状态拆为三条轴：

- `capture_state`: `idle / recording / paused / sealed`
- `sync_state`: `pending / uploading / frozen / sync_failed`
- `ingest_status`: `captured / queued / compiled / needs_review / archived`

`GET /api/v1/meetings/{id}/status` 同时返回这三条轴和最新任务，客户端没有任意写“已完成”的状态接口。

## 数据库迁移

初始迁移会在 PostgreSQL 中执行：

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

随后创建会议、上传、音频、任务、结果、知识索引和审计表，并为 `vector(1536)` 建立 cosine HNSW 索引。生产环境建议由独立迁移角色执行，而不是开启 `AUTO_CREATE_SCHEMA`。

## Worker

```powershell
python -m app.workers
```

默认 Worker 会在授权复核或 handler 未配置时失败关闭，不会把“模型生成草稿”伪装成“已完成”。接入 faster-whisper、pyannote 或模型时，向 `TaskWorker` 注入对应 `TaskHandler` 和实时授权复核函数；handler 只能写重新加密后的结果引用。

## 测试与 OpenAPI

```powershell
pytest
python -m scripts.export_openapi
```

普通测试使用 SQLite 只验证 API、事务流程和权限不变量；`FOR UPDATE SKIP LOCKED`、pgvector、JSONB 和 Alembic 的生产语义必须用真实 PostgreSQL 验证：

```powershell
$env:TEST_DATABASE_URL="postgresql+psycopg://..."
pytest -m integration
```

## D3 真实语音转写与逐字稿

D3 在 D2 WAV 幂等上传之后加入独立的真实 ASR Worker。生产路径不生成模拟逐字稿，也不允许通过通用 `processing-results` 接口把转写任务直接标记为成功。Worker 必须先在同一数据库事务内保存 `transcripts` 与全部 `transcript_segments`，随后才能把任务改为 `succeeded`。

对外联调接口：

```text
GET  /api/v1/jobs/{job_id}
GET  /api/v1/meetings/{meeting_id}/transcript
POST /api/v1/jobs/{job_id}/retry
```

人工重试必须携带 `Idempotency-Key`。逐字稿和任务查询均为只读操作，不会创建任务或触发 ASR 调用。任务响应不会返回供应商任务编号、签名 URL、认证信息或本地文件路径。

在未配置真实供应商前，`ASR_PROVIDER=disabled`，转写 Worker 会拒绝启动。配置值只放在被 Git 忽略的 `.env` 中；完整无密钥模板见 `.env.example`。当前推荐配置为 `ASR_PROVIDER=xiaomi_mimo`、`ASR_MODEL=mimo-v2.5-asr`、`ASR_SUBMIT_MODE=file` 和 `ASR_SYNCHRONOUS=true`。Worker 按小米官方协议把受控音频编码为 Data URL 后同步识别，响应在供应商边界内规范化成至少一个带毫秒范围的真实逐字稿分段。接口未声明提交幂等能力，因此 `ASR_SUBMISSION_IDEMPOTENCY_SUPPORTED` 保持 `false`；调用结果未知时会安全失败，避免自动重复调用和计费。

```powershell
alembic upgrade head
python -m app.workers
```

`asr_call_logs` 仅保存调用类型、脱敏后的供应商/请求标识、耗时、结果和统一错误码，不保存认证头、原始供应商响应或音频内容。逐字稿正文按 D3 接口要求存储在服务端数据库中；部署时数据库与备份必须处于知识库的受控加密边界内。

## D4 真实 MiMo 会议分析

会议分析和知识问答通过统一 `ModelGateway` 调用小米 MiMo OpenAI 兼容接口。业务接口不会直接依赖供应商 SDK，也不会生成 Mock 摘要。文本、ASR 与 TTS 共用 `MIMO_API_KEY`；密钥不会写入数据库、响应或日志。小米当前官方模型清单没有 Embedding 模型，因此默认使用数据库内的中文词法检索定位正式知识，再把通过权限、密级和来源校验的结果交给 MiMo 生成回答。原有 1536 维向量索引及独立 `EMBEDDING_PROVIDER` 通道继续保留，后续配置可用的 Embedding 模型后可切回向量检索并重建索引。

```text
POST /api/v1/meetings/{meeting_id}/analysis
GET  /api/v1/meetings/{meeting_id}/analysis
GET  /api/v1/analysis-jobs/{job_id}
POST /api/v1/analysis-jobs/{job_id}/retry
```

只有最新转写任务为 `succeeded` 且逐字稿分段非空时才能创建分析任务。同一会议、逐字稿哈希和提示词版本使用稳定幂等键。独立分析 Worker 按 `sequence` 读取真实 `segment_id`，要求 MiMo 返回严格 JSON，校验来源分段、置信度和必要字段，并在同一事务中保存 `meeting_analyses` 结果后才标记任务成功。所有候选结果固定为 `needs_review`，不会自动写入正式知识库。

本机配置示例（密钥只放在被忽略的 `.env`）：

```text
MODEL_PROVIDER=xiaomi_mimo
MODEL_BASE_URL=https://api.xiaomimimo.com/v1
MIMO_API_KEY=
CHAT_MODEL=mimo-v2.5-pro
ANALYSIS_MODEL=mimo-v2.5-pro
ASR_PROVIDER=xiaomi_mimo
ASR_MODEL=mimo-v2.5-asr
ASR_ENDPOINT=https://api.xiaomimimo.com/v1/chat/completions
ASR_SUBMIT_MODE=file
ASR_SYNCHRONOUS=true
TTS_PROVIDER=xiaomi_mimo
TTS_MODEL=mimo-v2.5-tts
TTS_VOICE=mimo_default
TTS_ENDPOINT=https://api.xiaomimimo.com/v1/chat/completions

# 当前使用本地中文词法索引，不调用外部 Embedding。
LOCAL_LEXICAL_RETRIEVAL_ENABLED=true
QA_LEXICAL_MIN_SIMILARITY=0.15
LOCAL_LEXICAL_CANDIDATE_LIMIT=500
EMBEDDING_PROVIDER=disabled
EMBEDDING_BASE_URL=
EMBEDDING_API_KEY=
EMBEDDING_MODEL=
ANALYSIS_PROMPT_VERSION=meeting-analysis-v6
```

需要恢复向量检索时，将 `LOCAL_LEXICAL_RETRIEVAL_ENABLED=false`，配置独立的 `EMBEDDING_PROVIDER`、`EMBEDDING_BASE_URL`、`EMBEDDING_API_KEY` 和 `EMBEDDING_MODEL`，然后对正式知识执行重建索引。查询请求显式传入兼容的 `query_embedding` 时，保留的向量检索代码仍可直接使用。

Worker 进程会同时调度已启用的真实 ASR 和会议分析任务。模型调用开始前任务会记录 `requesting` 状态；若此时进程异常退出，任务会以结果未知安全失败，避免自动重复调用和重复计费。查询接口只读，人工重试仅允许失败任务并要求 `Idempotency-Key`。

