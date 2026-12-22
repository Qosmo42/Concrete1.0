# D15 服务端全量自动化测试报告

- 执行日期：2026-08-15
- 目标版本：`0.1.0`
- 构建号：`20260815.1`
- 数据库迁移：`0014_d15_release`
- 测试环境：Windows、Python 3.13、SQLite（常规测试）与 PostgreSQL 16.14 + pgvector 0.8.3（专项测试）

## 执行结果

最终全量命令通过环境变量显式接入隔离 PostgreSQL 测试库，因此 PostgreSQL 用例没有被跳过。JUnit 原始结果保存在 `reports/d15-full-server-junit.xml`。

| 项目 | 结果 |
|---|---:|
| 收集并执行 | 247 |
| 通过 | 247 |
| 失败 | 0 |
| 错误 | 0 |
| 跳过 | 0 |

覆盖关系证据、关系图谱、授权卡、文本与语音 QA、隐私设置、清理 Token、加密备份恢复、安全导出、U 盘失联、Release 配置、迁移、任务租约、幂等和权限 SQL 过滤。

## 重点结论

- 新备份头统一为 `kdf=argon2id`，随机盐和参数进入认证头部；旧 Scrypt 两种历史格式仍可验证和恢复。
- 关系证据哈希由真实逐字稿分段重新计算，伪造哈希返回 `RELATIONSHIP_EVIDENCE_HASH_MISMATCH`。
- L3 导出默认返回 `EXPORT_L3_DISABLED`，客户端字段无法覆盖服务端隐私策略、权限与二次确认。
- PostgreSQL 专项 9/9 通过，正式结果中没有 `skipped`。
- Release 红线、OpenAPI、API/Worker/客户端版本一致性均通过。

## 附加真实验收

- PostgreSQL Argon2id 备份、`pg_dump`/`pg_restore`、保护备份和故障回滚：通过。
- 真实阿里云语音链路：代码和隔离验收脚本已就绪，但供应商账户返回 `Arrearage`，未计入自动化通过项，详见真实语音问答报告。
