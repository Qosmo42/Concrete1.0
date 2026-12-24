# 猎看Agent客服系统（AIChat）CLI 命令全集参考 (v1.4.0)

全局选项（适用于所有子命令）：
- `--json`：以严格 JSON 格式输出（AI Agent 自动化推荐）
- `--profile <name>`：切换凭据 Profile（默认使用 `defaultProfile`）
- `--server <url>`：临时覆盖后端地址
- `--wait`：对异步任务自动轮询直至完成

## 认证、设备审批与 Skill 自升级
- `omnidesk auth login --server <url> --web-url <url> --name "<设备名>" [--profile default] [--scopes read,ops:write,web:deploy,auth:admin]`
- `omnidesk auth status [--json]`
- `omnidesk auth profiles [--json]`
- `omnidesk auth use <profile>`
- `omnidesk auth logout [--profile <name>]`
- `omnidesk auth password --current "<旧密码>" --new "<新密码>" [--json]`
- `omnidesk auth devices [--json]`
- `omnidesk auth revoke <deviceId> [--json]`
- `omnidesk auth pair-pending [--json]`
- `omnidesk auth pair-approve <OMD-XXXXXX> [--scopes read,ops:write,web:deploy,auth:admin] [--json]`
- `omnidesk auth pair-reject <OMD-XXXXXX> [--json]`
- `omnidesk auth upgrade-skill [--target all|agents|claude|codex] [--json]`

## 健康与总览
- `omnidesk health [--json]`
- `omnidesk dashboard [--range 7d|30d] [--site <siteId>] [--json]`

## 多站点配置、双模式策略、接入诊断与独立域名
- `omnidesk sites list [--json]`
- `omnidesk sites get <siteId|siteKey> [--json]`
- `omnidesk sites diagnostics <siteId> [--json]`
- `omnidesk sites create --name "<名>" --domain "<域名>" [--color "#0F62FE"] [--chat-mode service|marketing|hybrid] [--brand-title "..."] [--welcome "..."] [--kb-scope "..."] [--json]`
- `omnidesk sites update <siteId> [--name "..."] [--status active|paused] [--domains "a.com,b.com"] [--chat-mode service|marketing|hybrid] [--color "#0F62FE"] [--position right|left] [--brand-title "..."] [--welcome "..."] [--quick-prompts "问题1,问题2"] [--hmac-enabled true|false] [--spa-tracking true|false] [--persona-name "..."] [--persona-title "..."] [--value-hook "..."] [--sla-text "..."] [--lead-timing first_turn|after_answer|intent_or_turn2] [--intent-keywords "报价,价格"] [--system-prompt "..."] [--persist-history true|false] [--show-citations true|false] [--json-file ./patch.json] [--json]`
- `omnidesk sites rotate-secret <siteId> [--json]`
- `omnidesk sites delete <siteId> [--json]`
- `omnidesk sites demo-init [--json]` / `omnidesk sites demo-clear [--json]`
- `omnidesk sites faq-config get <siteId> [--json]`
- `omnidesk sites faq-config set <siteId> [--faq-enabled true|false] [--portal-enabled true|false] [--disabled-action not_found|redirect|maintenance] [--redirect-url "<url>"] [--redirect-status 301|302] [--preserve-path true|false] [--allow-default-path true|false] [--force-primary true|false] [--include-global true|false] [--embed-widget true|false] [--seo-index true|false] [--theme "<themeKey>"] [--portal-title "..."] [--portal-subtitle "..."] [--home-url "..."] [--logo-url "..."] [--favicon-url "..."] [--footer-text "..."] [--seo-description "..."] [--custom-css "..."] [--custom-css-file ./custom.css] [--header-links-json '[...]'] [--json]`
- `omnidesk sites domains list <siteId> / add <siteId> --domain "<help.brand.com>" [--primary true|false] [--protocol https|http] / verify <siteId> <domainId> / set-primary <siteId> <domainId> / delete <siteId> <domainId>`

## 会话与人机协同
- `omnidesk conversations list [--status all|handoff_pending|human_active|ai_active|resolved] [--site <siteId>] [--q "<词>"] [--json]`
- `omnidesk conversations get <id> / reply <id> --content "<文案>" / note <id> --content "<内部备注>" / takeover <id> / handback <id> / resolve <id> / copilot <id> / analyze <id> [--json]`

## 营销线索管理、AI 清洗与 CSV 导出
- `omnidesk leads list [--site <siteId>] [--status new|contacted|qualified|closed|invalid] [--intent A|B|C] [--clean-status pending|cleaned|needs_review|invalid] [--q "<搜索>"] [--json]`
- `omnidesk leads get <leadId> [--json]`
- `omnidesk leads create --site <siteId> [--phone "..."] [--wechat "..."] [--name "..."] [--company "..."] [--email "..."] [--city "..."] [--budget "..."] [--raw-text "..."] [--ai-clean true|false] [--json]`
- `omnidesk leads update <leadId> [--status ...] [--intent A|B|C] [--score 0-100] [--tags "高意向,企业版"] [--owner "..."] [--notes "..."] [--phone "..."] [--wechat "..."] [--name "..."] [--company "..."] [--email "..."] [--city "..."] [--budget "..."] [--intent-summary "..."] [--clean-status ...] [--next-follow-up "2026-12-20T10:00:00+08:00"] [--json]`
- `omnidesk leads parse-preview --raw-text "<客户原话>" [--site <siteId>] [--json]`
- `omnidesk leads clean <leadId> [--json]`
- `omnidesk leads batch-clean [--site <siteId>] [--ids "id1,id2"] [--only-pending true|false] [--json]`
- `omnidesk leads export [--site <siteId>] [--status ...] [--intent ...] [--out ./leads.csv] [--json]`
- `omnidesk leads delete <leadId> [--json]`

## AI 供应商、场景路由、策略与用量
- `omnidesk ai providers list [--json]`
- `omnidesk ai providers create --name "<名称>" --type openai_compatible|anthropic|gemini --base-url "<url>" --api-key "<key>" [--models "gpt-4o-mini:chat,text-embedding-3-small:embedding"] [--timeout 20000]`
- `omnidesk ai providers update <providerId> [--name ...] [--base-url ...] [--api-key ...] [--models ...] [--timeout ...] [--max-retries ...] [--enabled true|false]`
- `omnidesk ai providers fetch-models <providerId> [--json]`
- `omnidesk ai providers test <providerId> [--model <modelId>] [--json]`
- `omnidesk ai providers delete <providerId> [--json]`
- `omnidesk ai routes get [--site <siteId>] [--json]`
- `omnidesk ai routes set --scene <scene> [--site <siteId>] --provider <providerId> --model <modelId> [--fallback-provider <id> --fallback-model <m>] [--temperature 0.2] [--max-tokens 1536] [--daily-token-limit <n>]`
- `omnidesk ai routes reset <scene> --site <siteId> [--json]`
- `omnidesk ai policy get / set [--confidence <30-99>] [--refund-cap <n>] [--supervisor true|false] [--router-model ...] [--reasoner-model ...]`
- `omnidesk ai usage [--range 1d|7d|30d] [--site <siteId>] [--json]`

## 知识库、FAQ 中心与关键词库
- `omnidesk knowledge list [--site <siteId>] [--scope-mode effective|exclusive|global] / create --title "<标题>" [--type file|sitemap|faq|api] [--url "<url>"] [--content "<正文>"] [--sites "id1,id2"] / upload <filepath> [--title "<标题>"] [--sites "id1,id2"] / scope <id> --sites "id1,id2|global" / sync <id> / reindex [--source <id>] [--site <siteId>] [--wait] / search "<问题>" [--site <siteId>] / delete <id>`
- `omnidesk faqs list [--site <siteId>] [--status draft|pending_review|published|archived] [--q "<词>"] / get <id> / create --question "<问题>" (--answer "<Markdown>"|--answer-file ./a.md) [--site <siteId>] [--category "..."] / update <id> [...] / export <id> [--format md|html] [--out ./faq.md] / generate --question "<问题>"|--conversation <id>|--keyword <id> / batch-generate [--site <id>] [--limit 20] / reviews [--site <id>] / revision <faqId> <revId> --action approve|reject|rollback / publish <id> / archive <id> / delete <id>`
- `omnidesk faqs config get / set [--module-enabled true|false] [--hide-menu true|false] [--portal-enabled true|false] [--global-hub true|false] [--disabled-action not_found|redirect|maintenance] [--redirect-url "<url>"] [--redirect-status 301|302] [--cname-target "<host>"] [--default-theme "<key>"] [--auto-trigger true|false] [--auto-publish true|false] [--sync-kb true|false] [--json]`
- `omnidesk faq-portal themes / pull [--theme default] [--release <releaseNo>] --out ./faq-ui / preview --dir ./faq-ui [--site <siteId|siteKey>] [--port 4175] [--mock]`
- `omnidesk faq list [--status draft|approved|published] [--site <siteId>] / generate --source <sourceId> [--count 6] [--wait] / mine [--days 14] [--site <siteId>] [--max 8] [--wait] / update <id> [--question ...] [--answer ...] / approve <id> / reject <id> / publish <id> / batch-publish [--ids "id1,id2"] [--site <id>] / delete <id>`
- `omnidesk keywords list [--site <siteId>] [--coverage covered|gap] [--priority high|medium|low] [--q "<词>"] / create --keyword "<关键词>" [--site <siteId>] [--category "..."] [--synonyms "a,b"] / batch-create (--lines "..."|--file ./kw.txt) [--site <siteId>] / update <id> [...] / delete <id>`

## 质检、AOP 流程与连接器、用户、任务与审计
- `omnidesk qa list [--site <siteId>] / gaps [--site <siteId>] / run [--limit 20] [--site <siteId>] [--wait]`
- `omnidesk procedures list [--site <siteId>] / create --name "<名称>" --trigger "<触发描述>" (--steps "<步骤>"|--steps-file ./s.md) [--sites "id1,id2"] [--require-auth true|false] [--guardrail "..."] [--tools "t1,t2"] / update <id> [...] / toggle <id> / delete <id>`
- `omnidesk connectors list [--site <siteId>] / create --name "<名称>" --type mcp|rest --endpoint "<URL>" [--auth-config "API Key"] [--timeout 10000] [--desc "..."] [--sites "id1,id2"] / update <id> [...] / test <id> / delete <id>`
- `omnidesk users list / create --username "<账号>" --name "<姓名>" --password "<密码>" [--role super_admin|ops|agent] / update <id> [--name ...] [--role ...] [--status active|disabled] / reset-password <id> --password "<新密码>" / delete <id> / logs <id>`
- `omnidesk jobs list / get <jobId> / watch <jobId>`
- `omnidesk audit list [--limit 50]`

## 前端页面热发版与全栈系统代码在线更新
- `omnidesk web pull [--target console|widget|faq-portal] [--theme <key>] [--release <no>] --out <dir> [--json]`
- `omnidesk web build [--target console|widget|faq-portal] [--theme <key>] [--dir <dir>] [--json]`
- `omnidesk web deploy [--target console|widget|faq-portal] [--theme <key>] [--dir <dir>] --note "<说明>" [--dry-run] [--skip-build] [--json]`
- `omnidesk web releases [--target console|widget|faq-portal] [--theme <key>] [--json]`
- `omnidesk web current [--json]`
- `omnidesk web rollback <releaseNo> [--target console|widget|faq-portal] [--json]`
- `omnidesk system status [--json]`
- `omnidesk system pull [--out ./omnidesk-src] [--json]`
- `omnidesk system deploy [--dir <repoDir>] --note "<说明>" [--with-web true|false] [--restart true|false] [--skip-typecheck] [--dry-run] [--json]`
- `omnidesk system releases [--json]`
- `omnidesk system rollback <SYS-releaseNo> [--with-web true|false] [--restart true|false] [--json]`
