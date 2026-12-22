# D15 服务端启动与故障排查

## 开发环境启动

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
Copy-Item .env.example .env
alembic upgrade head
python -m app.server --reload
```

另开终端启动 Worker：

```powershell
.\.venv\Scripts\Activate.ps1
python -m app.workers
```

Windows 必须使用 `python -m app.server` 或 `scripts/start-api.ps1`，以确保 async Psycopg 使用 Selector 事件循环。

## 正式 USB 模式

- `ENVIRONMENT=production`
- `RUNTIME_MODE=usb_license`
- `VAULT_STORAGE_MODE=usb`
- `SECRET_PROVIDER=windows`
- USB 授权公钥和程序清单公钥必须存在且相互独立。
- 正式配置禁止测试 ASR/TTS Provider、dev_local 和明文供应商密钥。

推荐使用 `scripts/start-portable.ps1` 启动 API、Worker 和客户端；脚本会交换一次性 Boot Credential，并把 PID/日志写入 U 盘受控 runtime 目录。

## 健康检查

```text
GET /health/live
GET /health
GET /ready
GET /version
GET /api/v1/runtime/status
GET /api/v1/diagnostics
```

授权失败时只开放健康、版本、运行状态和脱敏诊断接口；业务 API 返回授权错误，Worker 不领取任务。

## 常见故障

- `DATABASE_UNAVAILABLE`：检查 PostgreSQL 服务、连接参数、pg_hba 和网络；执行 `SELECT 1`。
- migration mismatch：执行 `alembic current`，确认等于 `0014_d15_release`，再按变更流程升级。
- vector extension missing：由 DBA 执行 `CREATE EXTENSION IF NOT EXISTS vector`。
- `USB_NOT_FOUND`：确认授权 U 盘仍在线、设备 ID 与许可证匹配；备份/导出不会回退系统盘。
- `APP_MANIFEST_SIGNATURE_INVALID`：重新验证程序清单、公钥和 Release 文件哈希，禁止绕过启动。
- `AUTHORIZATION_PROFILE_INACTIVE`：选择有效授权卡；语音会话每轮都会重新校验。
- `BACKUP_PASSWORD_INVALID`：只确认密码，不尝试从错误差异推断包内结构。
- `Arrearage`：供应商账户计费不可用；恢复账户后重跑真实联调脚本。

任何诊断报告不得包含 API Key、密码、签名 URL、完整硬件序列号、问题/回答正文或本机绝对路径。
