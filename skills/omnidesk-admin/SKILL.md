---
name: omnidesk-admin
display_name: 猎看Agent客服系统（AIChat）CLI 全量运维与代码/页面热发布
description: 通过 omnidesk CLI 完整管理猎看Agent客服系统（AIChat）全量管理员能力（多站点配置与接入诊断、双模式 AI 回复与留资策略、独立 FAQ 域名绑定、会话协同、营销线索清洗与导出、AI 模型供应商与场景路由、知识库与向量索引、FAQ 中心与修订审核、关键词库、AOP 流程与连接器、自动质检、用户账号与设备配对审批），并支持线上直接拉取、更新、零停机发布及秒级回滚前端页面代码（console / widget / faq-portal）与服务端全栈系统代码（system）。不用于普通访客对话或绕过接口直接修改生产数据库。
version: "1.4.0"
---

# 猎看Agent客服系统（AIChat）CLI 全量运维与线上代码/页面热迭代

## 1. CLI 入口、安全设备绑定与自升级

1. 运行 `omnidesk --help`（或在仓库内运行 `npm run cli -- --help`）查看全部子命令；自动化调用务必附带 `--json`。
2. 执行前先运行 `omnidesk auth status --json` 核验当前 Profile、连通状态、目标地址、已授权限域与 CLI 版本兼容性；若提示服务端有新版 Skill，直接运行 `omnidesk auth upgrade-skill --json` 一键在线更新本机 CLI 与 Skill。
3. 首次连接或新增管理员设备时，运行：
   ```bash
   omnidesk auth login --profile default --server "http://127.0.0.1:8788" --web-url "http://127.0.0.1:8788" --name "<设备名>" --scopes "read,ops:write,web:deploy,auth:admin"
   ```
   保持终端等待，把输出中的配对短码（`OMD-XXXXXX`）与审批链接 `http://127.0.0.1:8788/cli?code=...` 发给管理员。管理员在后台「CLI 发布 → CLI 设备授权」核对设备信息、按需勾选权限域并点击「批准永久授权」后，CLI 自动拉取并保存永久令牌（随时可在后台或通过 `omnidesk auth revoke <id>` 一键吊销，秒级失效）。
4. 凭据保存在 `~/.omnidesk/credentials.json`（权限 `0600`，支持 `--profile` 多环境切换）。**严禁读取、打印、上传或复制该凭据文件内容。**

## 2. 全量管理员后台能力路由（100% 对齐后台功能）

完整参数见 [references/command-reference.md](references/command-reference.md)：

- **健康与总览**：`health`、`dashboard [--range 7d|30d] [--site <siteId>]`
- **多站点配置、双模式策略、接入诊断与独立 FAQ 域名**：`sites list / get <id> / diagnostics <id> / create / update <id> / rotate-secret <id> / delete <id> / demo-init / demo-clear`、`sites faq-config get|set <siteId>`、`sites domains list|add|verify|set-primary|delete <siteId>`
- **会话与人机协同**：`conversations list [--site <siteId>] / get / reply / note / takeover / handback / resolve / copilot / analyze`
- **营销线索、AI 清洗与导出**：`leads list / get / create / update / parse-preview / clean <id> / batch-clean / export [--out leads.csv] / delete`
- **AI 供应商、场景路由与策略**：`ai providers list / create / update / fetch-models / test / delete`、`ai routes get / set / reset`、`ai policy get / set`、`ai usage`
- **知识库、归属范围与向量索引**：`knowledge list / create / upload / scope <id> --sites <id1,id2|global> / sync / reindex --wait / search / delete`
- **FAQ 中心、版本修订审核与候选池**：`faqs list / get / create / update / export / generate / batch-generate / reviews / revision <faqId> <revId> --action approve|reject|rollback / publish / archive / delete / config get|set`、`faq list / generate / mine / update / approve / reject / publish / batch-publish / delete`
- **FAQ 前台 UI 主题迭代**：`faq-portal themes / pull [--theme <key>] --out <dir> / preview --dir <dir> [--site <id|key>]`
- **关键词库管理**：`keywords list / create / batch-create / update <id> / delete <id>`
- **AOP 业务流程与连接器全生命周期**：`procedures list / create / update <id> / toggle <id> / delete <id>`、`connectors list / create / update <id> / test <id> / delete <id>`
- **自动质检与缺口分析**：`qa list / gaps / run --wait`
- **用户账号、设备审批、任务与审计**：`users list / create --username ... / update <id> / reset-password <id> / delete <id> / logs <id>`、`auth devices / revoke / pair-pending / pair-approve / pair-reject / password / upgrade-skill`、`jobs list / get / watch`、`audit list`

写操作执行前先用对应的 `list` / `get` 核对站点与目标 ID，完成后复查并向用户汇报实际变更结果。

## 3. 线上直接更新页面代码与全栈系统代码（零停机发布与秒级回滚）

完整流程见 [references/web-iteration-workflow.md](references/web-iteration-workflow.md) 与 [references/faq-portal-ui-workflow.md](references/faq-portal-ui-workflow.md)：

1. **无本地仓库机器随时拉取线上完整源码**：
   - 运行 `omnidesk system pull --out ./omnidesk-src --json` 即可从线上导出脱敏完整工程源码（自动剔除 `.env` 与密钥），在任意管理员设备上直接修改前后端代码。
2. **前端三端页面代码零停机热更新（`console` 管理中台 / `widget` 嵌入挂件 / `faq-portal` 帮助中心）**：
   - 修改页面或主题后，先预检：`omnidesk web deploy --target console|widget|faq-portal [--theme <key>] [--dir <dir>] --dry-run --json`
   - 正式零停机发布：`omnidesk web deploy --target console|widget|faq-portal [--theme <key>] [--dir <dir>] --note "<改动说明>" --json`
   - 拉取线上页面产物包：`omnidesk web pull --target console|widget|faq-portal --out ./bundle --json`
3. **服务端全栈系统代码在线热更新（`api` / `ai-engine` / `cli` / `packages` + 前端同步构建）**：
   - 先预检类型与源码包：`omnidesk system deploy [--dir ./omnidesk-src] --dry-run --json`
   - 正式推送并在服务端自动备份、热编译、同步前端产物与平滑重启核验：
     ```bash
     omnidesk system deploy [--dir ./omnidesk-src] --note "<本次系统代码升级说明>" --json
     ```
4. **线上版本核验与一键回滚**：
   - 查看状态与历史版本：`omnidesk system status --json`、`omnidesk web releases --target console|widget|faq-portal --json`、`omnidesk system releases --json`
   - 秒级回滚前端页面：`omnidesk web rollback <WEB|WIDGET|FAQ-releaseNo> --json`
   - 一键回滚服务端系统代码：`omnidesk system rollback <SYS-releaseNo> --json`
