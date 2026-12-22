# D15 数据库迁移说明

当前迁移头：`0014_d15_release`。

## 升级路径

```powershell
alembic current
alembic upgrade head
alembic current
```

- 空数据库：从 base 升级到 0014，并创建 pgvector 扩展和完整 D15 表。
- D13 数据库：先将旧 `encrypted_backups` 元数据安全迁移到 `backup_records`，再安装 D14/D15 最终结构。
- 旧备份文件保持原文件名和哈希，不自动改写为新格式；读取时按真实 KDF 分派。

## 一级回滚与重新升级

```powershell
alembic downgrade 0013_secure_exports
alembic upgrade 0014_d15_release
```

0014 是 D15 Release 边界迁移，不删除业务数据。自动化在真实 PostgreSQL 上验证一级回滚后重新升级，并在 D13→D15→D13 往返中保留旧备份记录。

## 生产注意事项

- 迁移前先创建当前状态保护备份并完成验证。
- 生产迁移角色需要 `CREATE EXTENSION vector` 或由 DBA 预装 pgvector。
- 正式配置保持 `AUTO_CREATE_SCHEMA=false`，只允许 Alembic 管理结构。
- 应用、Worker、客户端与迁移版本必须同时匹配 `release/version.json`。
- 若 `alembic current` 不是 `0014_d15_release`，API readiness 应失败，禁止 Worker 领取任务。
