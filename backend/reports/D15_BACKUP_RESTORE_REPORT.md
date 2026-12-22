# D15 加密备份恢复验收报告

- 执行日期：2026-08-15
- 环境：隔离 PostgreSQL 16 + pgvector 测试库
- 机器可读证据：`reports/d15-postgresql-backup-acceptance-2026-08-15.json`
- 脚本：`scripts/run_postgresql_backup_acceptance.py`

## 结果

| 验收项 | 结果 |
|---|---|
| 新备份 KDF | Argon2id，通过 |
| 随机盐、认证头、AES-256-GCM | 通过 |
| 正确密码验证 | 通过 |
| 错误密码统一拒绝 | `BACKUP_PASSWORD_INVALID` |
| 篡改拒绝 | `BACKUP_INTEGRITY_FAILED` |
| 恢复影响预览 | 通过 |
| 恢复前保护备份 | 通过 |
| PostgreSQL 正式恢复 | 通过 |
| 真实恢复故障回滚 | 通过 |
| 音频 SHA-256 一致 | 通过 |
| 文件名不含人物/会议/项目名 | 通过 |

恢复后验证了会议、两个人物、已确认关系、正式知识、已启用授权卡和隐私配置的一致性。测试使用专用 vault 和临时受控音频/备份目录，完成后清理，不接触开发人员真实数据。

旧 D13 原始 Scrypt 配置包和 D14 带头 Scrypt 包均由自动化测试验证可读、可预览、可恢复；保护备份始终使用 Argon2id。
