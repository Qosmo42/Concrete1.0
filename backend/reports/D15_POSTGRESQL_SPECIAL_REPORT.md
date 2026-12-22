# D15 PostgreSQL 与迁移专项报告

- 执行日期：2026-08-15
- PostgreSQL：16.14
- pgvector：0.8.3
- 数据库：隔离的 D15 测试数据库
- JUnit：`reports/d15-postgresql-junit.xml`

## 结果

9 项执行，9 项通过，0 失败，0 错误，0 跳过。此前 6 个依赖 PostgreSQL 的用例已经实际运行，不再以 skipped 交付。

验证内容：

- 空数据库执行 Alembic 至 `0014_d15_release` 并启用 vector 扩展。
- `FOR UPDATE SKIP LOCKED` 并发任务领取，覆盖通用任务、会议分析和转写任务。
- 真实 pgvector 写入与向量检索。
- 音频行和任务行的外键写入顺序。
- 游标分页、项目/密级 SQL 过滤和 `row_version` 乐观锁。
- 过期租约重新入队并由其他 Worker 恢复领取。
- D13 数据库升级到 D15，旧备份记录保留；最新迁移回滚到 0013 后重新升级。
- 人物、关系、授权卡、语音 QA、备份、导出等 D15 表清单存在。

所有测试数据均为本次运行创建的隔离数据，结束后删除临时数据库或测试行，不操作开发人员真实数据。
