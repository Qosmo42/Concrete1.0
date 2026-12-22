# D14 六场景专项联调报告

- 执行日期：2026-08-15
- 自动化证据：`tests/test_relationships.py`、`tests/test_feature_freeze_controls.py`、`tests/test_voice_qa.py`、`tests/test_voice_qa_authorization.py`、`tests/test_secure_exports.py`、`tests/test_d15_backup_kdf.py`
- 重点回归：56 项全部通过

## 六场景结果

1. 关系证据真实性：创建关系必须绑定真实会议、候选和分段；服务端重新计算逐字稿 SHA-256；伪造分段或哈希被拒绝。
2. 图谱权限过滤：确认后显示有方向边和证据定位；未确认默认不显示；跨项目、无会议权限和超密级关系均在 SQL/证据子查询层过滤；L3 数量不泄露。
3. 授权卡约束：白名单默认拒绝，禁止主题优先；停用卡立即阻断；回答期间版本变化丢弃结果；文本和语音每轮都重新校验。
4. 备份恢复：Argon2id 新备份和 Scrypt 旧备份均可恢复；错误密码、文件篡改被拒绝；恢复前创建保护备份，故障回滚成功。
5. 安全导出：单会议、项目、人物卡和正式知识支持 JSON、Markdown、CSV 清单；来源定位保留；无权限内容不进入包；L3 默认拒绝；幂等键只生成一个文件。
6. U 盘与 Release：备份/导出仅落受控目录，拔出后失败关闭且不回退系统盘；production 禁止 dev_local 和测试 Provider，授权失败 Worker 不领取任务。

## 明确错误码证据

- 关系哈希伪造：`RELATIONSHIP_EVIDENCE_HASH_MISMATCH`
- L3 默认导出：`EXPORT_L3_DISABLED`
- 授权卡停用：`AUTHORIZATION_PROFILE_INACTIVE`
- 回答期间版本变化：`AUTHORIZATION_VERSION_CHANGED`
- 禁止主题：`QUESTION_TOPIC_FORBIDDEN`
- 备份错误密码：`BACKUP_PASSWORD_INVALID`
- 备份篡改：`BACKUP_INTEGRITY_FAILED`
