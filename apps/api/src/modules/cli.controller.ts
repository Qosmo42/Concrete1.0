import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import JSZip from 'jszip';
import { z } from 'zod';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { AuditService } from '../common/audit.service.js';
import { CliScope, Public, RequireScopes } from '../common/auth.types.js';
import { AuthenticatedRequest, extractClientIp } from '../common/auth.guard.js';

export const SKILL_VERSION = '1.4.0';
export const MIN_COMPATIBLE_CLI_VERSION = '1.4.0';

const ALLOWED_SCOPES: CliScope[] = ['read', 'ops:write', 'web:deploy', 'auth:admin'];

const pairStartSchema = z.object({
  deviceName: z.string().min(1).max(80),
  hostname: z.string().max(120).optional(),
  platform: z.string().max(80).optional(),
  requestedScopes: z
    .array(z.enum(['read', 'ops:write', 'web:deploy', 'auth:admin']))
    .default(['read', 'ops:write', 'web:deploy', 'auth:admin']),
});

const pairPollSchema = z.object({
  code: z.string().min(4).max(20),
  pollSecret: z.string().min(16).max(200),
});

const approvePairSchema = z.object({
  scopes: z.array(z.enum(['read', 'ops:write', 'web:deploy', 'auth:admin'])).optional(),
});

function generatePairCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    part += chars[bytes[i] % chars.length];
  }
  return `OMD-${part.slice(0, 3)}${part.slice(3)}`;
}

function resolveCliBundlePath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), '../cli/dist/omnidesk.mjs'),
    path.resolve(process.cwd(), 'apps/cli/dist/omnidesk.mjs'),
    path.resolve(process.cwd(), '../../apps/cli/dist/omnidesk.mjs'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function buildSkillMarkdown(serverUrl: string, webUrl: string): string {
  return `---
name: omnidesk-admin
display_name: 猎看Agent客服系统（AIChat）CLI 全量运维与代码/页面热发布
description: 通过 omnidesk CLI 完整管理猎看Agent客服系统（AIChat）全量管理员能力（多站点配置与接入诊断、双模式 AI 回复与留资策略、独立 FAQ 域名绑定、会话协同、营销线索清洗与导出、AI 模型供应商与场景路由、知识库与向量索引、FAQ 中心与修订审核、关键词库、AOP 流程与连接器、自动质检、用户账号与设备配对审批），并支持线上直接拉取、更新、零停机发布及秒级回滚前端页面代码（console / widget / faq-portal）与服务端全栈系统代码（system）。不用于普通访客对话或绕过接口直接修改生产数据库。
version: "${SKILL_VERSION}"
---

# 猎看Agent客服系统（AIChat）CLI 全量运维与线上代码/页面热迭代

## 1. CLI 入口、安全设备绑定与自升级

1. 运行 \`omnidesk --help\`（或在仓库内运行 \`npm run cli -- --help\`）查看全部子命令；自动化调用务必附带 \`--json\`。
2. 执行前先运行 \`omnidesk auth status --json\` 核验当前 Profile、连通状态、目标地址、已授权限域与 CLI 版本兼容性；若提示服务端有新版 Skill，直接运行 \`omnidesk auth upgrade-skill --json\` 一键在线更新本机 CLI 与 Skill。
3. 首次连接或新增管理员设备时，运行：
   \`\`\`bash
   omnidesk auth login --profile default --server "${serverUrl}" --web-url "${webUrl}" --name "<设备名>" --scopes "read,ops:write,web:deploy,auth:admin"
   \`\`\`
   保持终端等待，把输出中的配对短码（\`OMD-XXXXXX\`）与审批链接 \`${webUrl}/cli?code=...\` 发给管理员。管理员在后台「CLI 发布 → CLI 设备授权」核对设备信息、按需勾选权限域并点击「批准永久授权」后，CLI 自动拉取并保存永久令牌（随时可在后台或通过 \`omnidesk auth revoke <id>\` 一键吊销，秒级失效）。
4. 凭据保存在 \`~/.omnidesk/credentials.json\`（权限 \`0600\`，支持 \`--profile\` 多环境切换）。**严禁读取、打印、上传或复制该凭据文件内容。**

## 2. 全量管理员后台能力路由（100% 对齐后台功能）

完整参数见 [references/command-reference.md](references/command-reference.md)：

- **健康与总览**：\`health\`、\`dashboard [--range 7d|30d] [--site <siteId>]\`
- **多站点配置、双模式策略、接入诊断与独立 FAQ 域名**：\`sites list / get <id> / diagnostics <id> / create / update <id> / rotate-secret <id> / delete <id> / demo-init / demo-clear\`、\`sites faq-config get|set <siteId>\`、\`sites domains list|add|verify|set-primary|delete <siteId>\`
- **会话与人机协同**：\`conversations list [--site <siteId>] / get / reply / note / takeover / handback / resolve / copilot / analyze\`
- **营销线索、AI 清洗与导出**：\`leads list / get / create / update / parse-preview / clean <id> / batch-clean / export [--out leads.csv] / delete\`
- **AI 供应商、场景路由与策略**：\`ai providers list / create / update / fetch-models / test / delete\`、\`ai routes get / set / reset\`、\`ai policy get / set\`、\`ai usage\`
- **知识库、归属范围与向量索引**：\`knowledge list / create / upload / scope <id> --sites <id1,id2|global> / sync / reindex --wait / search / delete\`
- **FAQ 中心、版本修订审核与候选池**：\`faqs list / get / create / update / export / generate / batch-generate / reviews / revision <faqId> <revId> --action approve|reject|rollback / publish / archive / delete / config get|set\`、\`faq list / generate / mine / update / approve / reject / publish / batch-publish / delete\`
- **FAQ 前台 UI 主题迭代**：\`faq-portal themes / pull [--theme <key>] --out <dir> / preview --dir <dir> [--site <id|key>]\`
- **关键词库管理**：\`keywords list / create / batch-create / update <id> / delete <id>\`
- **AOP 业务流程与连接器全生命周期**：\`procedures list / create / update <id> / toggle <id> / delete <id>\`、\`connectors list / create / update <id> / test <id> / delete <id>\`
- **自动质检与缺口分析**：\`qa list / gaps / run --wait\`
- **用户账号、设备审批、任务与审计**：\`users list / create --username ... / update <id> / reset-password <id> / delete <id> / logs <id>\`、\`auth devices / revoke / pair-pending / pair-approve / pair-reject / password / upgrade-skill\`、\`jobs list / get / watch\`、\`audit list\`

写操作执行前先用对应的 \`list\` / \`get\` 核对站点与目标 ID，完成后复查并向用户汇报实际变更结果。

## 3. 线上直接更新页面代码与全栈系统代码（零停机发布与秒级回滚）

完整流程见 [references/web-iteration-workflow.md](references/web-iteration-workflow.md) 与 [references/faq-portal-ui-workflow.md](references/faq-portal-ui-workflow.md)：

1. **无本地仓库机器随时拉取线上完整源码**：
   - 运行 \`omnidesk system pull --out ./omnidesk-src --json\` 即可从线上导出脱敏完整工程源码（自动剔除 \`.env\` 与密钥），在任意管理员设备上直接修改前后端代码。
2. **前端三端页面代码零停机热更新（\`console\` 管理中台 / \`widget\` 嵌入挂件 / \`faq-portal\` 帮助中心）**：
   - 修改页面或主题后，先预检：\`omnidesk web deploy --target console|widget|faq-portal [--theme <key>] [--dir <dir>] --dry-run --json\`
   - 正式零停机发布：\`omnidesk web deploy --target console|widget|faq-portal [--theme <key>] [--dir <dir>] --note "<改动说明>" --json\`
   - 拉取线上页面产物包：\`omnidesk web pull --target console|widget|faq-portal --out ./bundle --json\`
3. **服务端全栈系统代码在线热更新（\`api\` / \`ai-engine\` / \`cli\` / \`packages\` + 前端同步构建）**：
   - 先预检类型与源码包：\`omnidesk system deploy [--dir ./omnidesk-src] --dry-run --json\`
   - 正式推送并在服务端自动备份、热编译、同步前端产物与平滑重启核验：
     \`\`\`bash
     omnidesk system deploy [--dir ./omnidesk-src] --note "<本次系统代码升级说明>" --json
     \`\`\`
4. **线上版本核验与一键回滚**：
   - 查看状态与历史版本：\`omnidesk system status --json\`、\`omnidesk web releases --target console|widget|faq-portal --json\`、\`omnidesk system releases --json\`
   - 秒级回滚前端页面：\`omnidesk web rollback <WEB|WIDGET|FAQ-releaseNo> --json\`
   - 一键回滚服务端系统代码：\`omnidesk system rollback <SYS-releaseNo> --json\`
`;
}

function buildCommandReference(): string {
  return `# 猎看Agent客服系统（AIChat）CLI 命令全集参考 (v${SKILL_VERSION})

全局选项（适用于所有子命令）：
- \`--json\`：以严格 JSON 格式输出（AI Agent 自动化推荐）
- \`--profile <name>\`：切换凭据 Profile（默认使用 \`defaultProfile\`）
- \`--server <url>\`：临时覆盖后端地址
- \`--wait\`：对异步任务自动轮询直至完成

## 认证、设备审批与 Skill 自升级
- \`omnidesk auth login --server <url> --web-url <url> --name "<设备名>" [--profile default] [--scopes read,ops:write,web:deploy,auth:admin]\`
- \`omnidesk auth status [--json]\`
- \`omnidesk auth profiles [--json]\`
- \`omnidesk auth use <profile>\`
- \`omnidesk auth logout [--profile <name>]\`
- \`omnidesk auth password --current "<旧密码>" --new "<新密码>" [--json]\`
- \`omnidesk auth devices [--json]\`
- \`omnidesk auth revoke <deviceId> [--json]\`
- \`omnidesk auth pair-pending [--json]\`
- \`omnidesk auth pair-approve <OMD-XXXXXX> [--scopes read,ops:write,web:deploy,auth:admin] [--json]\`
- \`omnidesk auth pair-reject <OMD-XXXXXX> [--json]\`
- \`omnidesk auth upgrade-skill [--target all|agents|claude|codex] [--json]\`

## 健康与总览
- \`omnidesk health [--json]\`
- \`omnidesk dashboard [--range 7d|30d] [--site <siteId>] [--json]\`

## 多站点配置、双模式策略、接入诊断与独立域名
- \`omnidesk sites list [--json]\`
- \`omnidesk sites get <siteId|siteKey> [--json]\`
- \`omnidesk sites diagnostics <siteId> [--json]\`
- \`omnidesk sites create --name "<名>" --domain "<域名>" [--color "#0F62FE"] [--chat-mode service|marketing|hybrid] [--brand-title "..."] [--welcome "..."] [--kb-scope "..."] [--json]\`
- \`omnidesk sites update <siteId> [--name "..."] [--status active|paused] [--domains "a.com,b.com"] [--chat-mode service|marketing|hybrid] [--color "#0F62FE"] [--position right|left] [--brand-title "..."] [--welcome "..."] [--quick-prompts "问题1,问题2"] [--hmac-enabled true|false] [--spa-tracking true|false] [--persona-name "..."] [--persona-title "..."] [--value-hook "..."] [--sla-text "..."] [--lead-timing first_turn|after_answer|intent_or_turn2] [--intent-keywords "报价,价格"] [--system-prompt "..."] [--persist-history true|false] [--show-citations true|false] [--json-file ./patch.json] [--json]\`
- \`omnidesk sites rotate-secret <siteId> [--json]\`
- \`omnidesk sites delete <siteId> [--json]\`
- \`omnidesk sites demo-init [--json]\` / \`omnidesk sites demo-clear [--json]\`
- \`omnidesk sites faq-config get <siteId> [--json]\`
- \`omnidesk sites faq-config set <siteId> [--faq-enabled true|false] [--portal-enabled true|false] [--disabled-action not_found|redirect|maintenance] [--redirect-url "<url>"] [--redirect-status 301|302] [--preserve-path true|false] [--allow-default-path true|false] [--force-primary true|false] [--include-global true|false] [--embed-widget true|false] [--seo-index true|false] [--theme "<themeKey>"] [--portal-title "..."] [--portal-subtitle "..."] [--home-url "..."] [--logo-url "..."] [--favicon-url "..."] [--footer-text "..."] [--seo-description "..."] [--custom-css "..."] [--custom-css-file ./custom.css] [--header-links-json '[...]'] [--json]\`
- \`omnidesk sites domains list <siteId> / add <siteId> --domain "<help.brand.com>" [--primary true|false] [--protocol https|http] / verify <siteId> <domainId> / set-primary <siteId> <domainId> / delete <siteId> <domainId>\`

## 会话与人机协同
- \`omnidesk conversations list [--status all|handoff_pending|human_active|ai_active|resolved] [--site <siteId>] [--q "<词>"] [--json]\`
- \`omnidesk conversations get <id> / reply <id> --content "<文案>" / note <id> --content "<内部备注>" / takeover <id> / handback <id> / resolve <id> / copilot <id> / analyze <id> [--json]\`

## 营销线索管理、AI 清洗与 CSV 导出
- \`omnidesk leads list [--site <siteId>] [--status new|contacted|qualified|closed|invalid] [--intent A|B|C] [--clean-status pending|cleaned|needs_review|invalid] [--q "<搜索>"] [--json]\`
- \`omnidesk leads get <leadId> [--json]\`
- \`omnidesk leads create --site <siteId> [--phone "..."] [--wechat "..."] [--name "..."] [--company "..."] [--email "..."] [--city "..."] [--budget "..."] [--raw-text "..."] [--ai-clean true|false] [--json]\`
- \`omnidesk leads update <leadId> [--status ...] [--intent A|B|C] [--score 0-100] [--tags "高意向,企业版"] [--owner "..."] [--notes "..."] [--phone "..."] [--wechat "..."] [--name "..."] [--company "..."] [--email "..."] [--city "..."] [--budget "..."] [--intent-summary "..."] [--clean-status ...] [--next-follow-up "2026-12-20T10:00:00+08:00"] [--json]\`
- \`omnidesk leads parse-preview --raw-text "<客户原话>" [--site <siteId>] [--json]\`
- \`omnidesk leads clean <leadId> [--json]\`
- \`omnidesk leads batch-clean [--site <siteId>] [--ids "id1,id2"] [--only-pending true|false] [--json]\`
- \`omnidesk leads export [--site <siteId>] [--status ...] [--intent ...] [--out ./leads.csv] [--json]\`
- \`omnidesk leads delete <leadId> [--json]\`

## AI 供应商、场景路由、策略与用量
- \`omnidesk ai providers list [--json]\`
- \`omnidesk ai providers create --name "<名称>" --type openai_compatible|anthropic|gemini --base-url "<url>" --api-key "<key>" [--models "gpt-4o-mini:chat,text-embedding-3-small:embedding"] [--timeout 20000]\`
- \`omnidesk ai providers update <providerId> [--name ...] [--base-url ...] [--api-key ...] [--models ...] [--timeout ...] [--max-retries ...] [--enabled true|false]\`
- \`omnidesk ai providers fetch-models <providerId> [--json]\`
- \`omnidesk ai providers test <providerId> [--model <modelId>] [--json]\`
- \`omnidesk ai providers delete <providerId> [--json]\`
- \`omnidesk ai routes get [--site <siteId>] [--json]\`
- \`omnidesk ai routes set --scene <scene> [--site <siteId>] --provider <providerId> --model <modelId> [--fallback-provider <id> --fallback-model <m>] [--temperature 0.2] [--max-tokens 1536] [--daily-token-limit <n>]\`
- \`omnidesk ai routes reset <scene> --site <siteId> [--json]\`
- \`omnidesk ai policy get / set [--confidence <30-99>] [--refund-cap <n>] [--supervisor true|false] [--router-model ...] [--reasoner-model ...]\`
- \`omnidesk ai usage [--range 1d|7d|30d] [--site <siteId>] [--json]\`

## 知识库、FAQ 中心与关键词库
- \`omnidesk knowledge list [--site <siteId>] [--scope-mode effective|exclusive|global] / create --title "<标题>" [--type file|sitemap|faq|api] [--url "<url>"] [--content "<正文>"] [--sites "id1,id2"] / upload <filepath> [--title "<标题>"] [--sites "id1,id2"] / scope <id> --sites "id1,id2|global" / sync <id> / reindex [--source <id>] [--site <siteId>] [--wait] / search "<问题>" [--site <siteId>] / delete <id>\`
- \`omnidesk faqs list [--site <siteId>] [--status draft|pending_review|published|archived] [--q "<词>"] / get <id> / create --question "<问题>" (--answer "<Markdown>"|--answer-file ./a.md) [--site <siteId>] [--category "..."] / update <id> [...] / export <id> [--format md|html] [--out ./faq.md] / generate --question "<问题>"|--conversation <id>|--keyword <id> / batch-generate [--site <id>] [--limit 20] / reviews [--site <id>] / revision <faqId> <revId> --action approve|reject|rollback / publish <id> / archive <id> / delete <id>\`
- \`omnidesk faqs config get / set [--module-enabled true|false] [--hide-menu true|false] [--portal-enabled true|false] [--global-hub true|false] [--disabled-action not_found|redirect|maintenance] [--redirect-url "<url>"] [--redirect-status 301|302] [--cname-target "<host>"] [--default-theme "<key>"] [--auto-trigger true|false] [--auto-publish true|false] [--sync-kb true|false] [--json]\`
- \`omnidesk faq-portal themes / pull [--theme default] [--release <releaseNo>] --out ./faq-ui / preview --dir ./faq-ui [--site <siteId|siteKey>] [--port 4175] [--mock]\`
- \`omnidesk faq list [--status draft|approved|published] [--site <siteId>] / generate --source <sourceId> [--count 6] [--wait] / mine [--days 14] [--site <siteId>] [--max 8] [--wait] / update <id> [--question ...] [--answer ...] / approve <id> / reject <id> / publish <id> / batch-publish [--ids "id1,id2"] [--site <id>] / delete <id>\`
- \`omnidesk keywords list [--site <siteId>] [--coverage covered|gap] [--priority high|medium|low] [--q "<词>"] / create --keyword "<关键词>" [--site <siteId>] [--category "..."] [--synonyms "a,b"] / batch-create (--lines "..."|--file ./kw.txt) [--site <siteId>] / update <id> [...] / delete <id>\`

## 质检、AOP 流程与连接器、用户、任务与审计
- \`omnidesk qa list [--site <siteId>] / gaps [--site <siteId>] / run [--limit 20] [--site <siteId>] [--wait]\`
- \`omnidesk procedures list [--site <siteId>] / create --name "<名称>" --trigger "<触发描述>" (--steps "<步骤>"|--steps-file ./s.md) [--sites "id1,id2"] [--require-auth true|false] [--guardrail "..."] [--tools "t1,t2"] / update <id> [...] / toggle <id> / delete <id>\`
- \`omnidesk connectors list [--site <siteId>] / create --name "<名称>" --type mcp|rest --endpoint "<URL>" [--auth-config "API Key"] [--timeout 10000] [--desc "..."] [--sites "id1,id2"] / update <id> [...] / test <id> / delete <id>\`
- \`omnidesk users list / create --username "<账号>" --name "<姓名>" --password "<密码>" [--role super_admin|ops|agent] / update <id> [--name ...] [--role ...] [--status active|disabled] / reset-password <id> --password "<新密码>" / delete <id> / logs <id>\`
- \`omnidesk jobs list / get <jobId> / watch <jobId>\`
- \`omnidesk audit list [--limit 50]\`

## 前端页面热发版与全栈系统代码在线更新
- \`omnidesk web pull [--target console|widget|faq-portal] [--theme <key>] [--release <no>] --out <dir> [--json]\`
- \`omnidesk web build [--target console|widget|faq-portal] [--theme <key>] [--dir <dir>] [--json]\`
- \`omnidesk web deploy [--target console|widget|faq-portal] [--theme <key>] [--dir <dir>] --note "<说明>" [--dry-run] [--skip-build] [--json]\`
- \`omnidesk web releases [--target console|widget|faq-portal] [--theme <key>] [--json]\`
- \`omnidesk web current [--json]\`
- \`omnidesk web rollback <releaseNo> [--target console|widget|faq-portal] [--json]\`
- \`omnidesk system status [--json]\`
- \`omnidesk system pull [--out ./omnidesk-src] [--json]\`
- \`omnidesk system deploy [--dir <repoDir>] --note "<说明>" [--with-web true|false] [--restart true|false] [--skip-typecheck] [--dry-run] [--json]\`
- \`omnidesk system releases [--json]\`
- \`omnidesk system rollback <SYS-releaseNo> [--with-web true|false] [--restart true|false] [--json]\`
`;
}

function buildWebIterationWorkflow(): string {
  return `# 猎看Agent客服系统（AIChat）页面代码与全栈系统代码线上热迭代 SOP

## 一、适用范围
1. **前端三端零停机页面热发布（\`omnidesk web\`）**：
   - 管理中台：\`apps/console\`（\`--target console\`）
   - 嵌入客服挂件：\`apps/widget\`（\`--target widget\`）
   - FAQ 前台三页主题包：\`apps/faq-portal/themes/<themeKey>\` 或外部 \`--dir\`（\`--target faq-portal --theme <themeKey>\`，详见 \`faq-portal-ui-workflow.md\`）
2. **服务端全栈系统代码在线热更新（\`omnidesk system\`，需 \`auth:admin + web:deploy\`）**：
   - 涵盖 \`apps/api\`、\`apps/ai-engine\`、\`apps/cli\`、\`packages/*\`、\`infra/*\` 及前端工程源码；支持在无本地仓库的管理员设备上直接从线上 \`pull\` 源码、修改后 \`deploy\` 热编译并平滑重启生效。

## 二、前端页面零停机发布步骤
1. **环境核对**：运行 \`omnidesk auth status --json\`，确认目标 Profile 与 \`web:deploy\` 权限域无误。
2. **（可选）无本地仓库时先拉取源码或线上页面包**：
   - 拉取完整工程源码：\`omnidesk system pull --out ./omnidesk-src --json\`（进入目录安装依赖后即可修改 \`apps/console\` 或 \`apps/widget\`）
   - 或仅拉取某端线上静态/主题包：\`omnidesk web pull --target widget --out ./widget-bundle --json\`
3. **本地预检**：运行 \`omnidesk web deploy --target console --dry-run --json\` 执行完整 typecheck、build 与 SHA-256 清单校验。
4. **零停机推送上线**：
   \`\`\`bash
   omnidesk web deploy --target console --note "简述本次页面改动内容" --json
   \`\`\`
   后端自动完成路径安全校验、MinIO 归档并原子切换 \`current\` 目录，Nginx 即时生效且 \`index.html\` 不缓存。
5. **异常秒级回滚**：
   \`\`\`bash
   omnidesk web rollback <上一稳定releaseNo> --target console --json
   \`\`\`

## 三、服务端全栈系统代码在线更新步骤
1. **本地类型与打包预检**：
   \`\`\`bash
   omnidesk system deploy --dry-run --json
   \`\`\`
   自动剔除 \`.env*\`、密钥、\`node_modules\`、\`data/\` 等敏感与运行时文件并校验 SHA-256。
2. **推送服务端热编译与平滑重启**：
   \`\`\`bash
   omnidesk system deploy --note "简述后端接口或 AI 引擎升级内容" --json
   \`\`\`
   服务端先备份当前线上源码（若编译失败自动自愈恢复），随后执行 \`npm run build\`、默认同步激活新编译的前端产物、刷新 AI Engine 并平滑重启 API，CLI 会自动轮询 \`/api/health\` 与 \`/api/v1/system/status\` 直至新版本就绪。
3. **更新本机 CLI / Skill（如修改了 \`apps/cli\`）**：
   \`\`\`bash
   omnidesk auth upgrade-skill --json
   \`\`\`
4. **一键回滚系统代码**：
   \`\`\`bash
   omnidesk system releases --json
   omnidesk system rollback <上一稳定SYS-releaseNo> --json
   \`\`\`
`;
}

function buildFaqPortalUiWorkflow(): string {
  return `# 猎看Agent客服系统（AIChat）FAQ 前台三页 UI 迭代与主题发版 SOP

## 1. 主题目录与必需文件契约
每个 FAQ 前台主题包均为沙箱化 Handlebars 模板 + 静态资源目录（无服务端 JS 执行，零 RCE 风险，100% SSR SEO/GEO 友好）：
\`\`\`text
<theme-dir>/
├── theme.json            # 必填：themeKey, name, version, description
├── layout.hbs            # 必填：公共 HTML 壳（必须包含 <title>、canonical、{{{body}}}、SEO JSON-LD 与静态资源引入）
├── home.hbs              # 必填：FAQ 首页（搜索 Hero + 热门词 + 分类宫格 + 热门问题 + 最近更新 + 客服引导）
├── list.hbs              # 必填：FAQ 列表页（面包屑 + 分类/标签筛选 + 搜索 + 排序 + 服务端分页）
├── detail.hbs            # 必填：FAQ 详情页（面包屑 + TL;DR 直答 + Markdown 正文 + TOC 目录 + 反馈 + 相关推荐 + 上下篇）
├── unavailable.hbs       # 必填：站点关闭前台且选择维护页时的提示模板
├── partials/             # 可选：公共局部片段（*.hbs，自动注册为 {{> name}}）
└── assets/               # 静态资源（portal.css, portal.js, 图片等），模板中统一用 {{assetUrl "portal.css"}} 引用以自动破缓存
\`\`\`

## 2. 模板核心变量与安全 Helpers
- **公共上下文**：\`pageType\` (\`home|list|detail|unavailable\`)、\`site\` (\`portalTitle, portalSubtitle, name, themeColor, logoUrl, homeUrl, footerText, headerLinks, embedWidget, siteKey\`)、\`seo\` (\`title, description, keywords, canonicalUrl, robots, ogType, jsonLd, prevUrl, nextUrl\`)、\`paths\`、\`customCss\`。
- **首页 (\`home\`)**：\`home.totalFaqs\`、\`home.categories[]\` (\`name, count, url\`)、\`home.hotKeywords[]\` (\`keyword, url\`)、\`home.featuredFaqs[]\`、\`home.recentFaqs[]\`。
- **列表页 (\`list\`)**：\`list.query\`、\`list.activeCategory\`、\`list.activeTag\`、\`list.sort\`、\`list.sortUrls\` (\`hot, newest, helpful\`)、\`list.categories[]\`、\`list.popularTags[]\`、\`list.items[]\`、\`list.pagination\` (\`page, totalPages, hasPrev, hasNext, prevUrl, nextUrl, pages[]\`)。
- **详情页 (\`detail\`)**：\`detail.question\`、\`detail.summary\`、\`detail.answerHtml\`（请用三花括号 \`{{{detail.answerHtml}}}\` 输出已消毒的 HTML）、\`detail.toc[]\` (\`id, level, text\`)、\`detail.keywords[]\`、\`detail.relatedFaqs[]\`、\`detail.prevFaq\`、\`detail.nextFaq\`、\`detail.helpfulYes\`、\`detail.helpfulNo\`。
- **双模式路径 Helpers（严禁硬编码 /faq/ 或 /p/）**：
  - \`{{homeUrl}}\`、\`{{listUrl}}\`、\`{{sitemapUrl}}\`
  - \`{{detailUrl slug}}\`、\`{{categoryUrl category}}\`、\`{{tagUrl keyword}}\`
  - \`{{assetUrl "portal.css"}}\`（自动附加 \`?v=<releaseNo>\` 破缓存）
  - 逻辑与格式：\`eq\`、\`ne\`、\`gt\`、\`and\`、\`or\`、\`not\`、\`len\`、\`excerpt\`、\`formatDate\`、\`safeUrl\`、\`safeColor\`、\`jsonLd\`。

## 3. AI 迭代改造标准流程（无需克隆整个后端仓库）
1. **核对状态与主题**：
   \`\`\`bash
   omnidesk auth status --json
   omnidesk faq-portal themes --json
   \`\`\`
2. **拉取线上主题源码到本地工作区**：
   \`\`\`bash
   omnidesk faq-portal pull --theme default --out ./faq-ui-work --json
   \`\`\`
3. **修改 UI 与交互**：编辑 \`home.hbs\` / \`list.hbs\` / \`detail.hbs\` / \`layout.hbs\` / \`assets/portal.css\` / \`assets/portal.js\`；务必保留 \`<title>\`、\`canonical\`、\`jsonLd\`、\`{{{detail.answerHtml}}}\` 及 \`data-faq-slug\` 反馈容器。
4. **本地热预览（可选）**：
   \`\`\`bash
   omnidesk faq-portal preview --dir ./faq-ui-work --site <siteKey> --port 4175
   \`\`\`
5. **契约与 4 页冒烟试渲染预检**：
   \`\`\`bash
   omnidesk web deploy --target faq-portal --theme <themeKey> --dir ./faq-ui-work --dry-run --json
   \`\`\`
6. **零停机推送上线（默认主题用 \`default\`，单站专属主题用如 \`brand-a\`）**：
   \`\`\`bash
   omnidesk web deploy --target faq-portal --theme <themeKey> --dir ./faq-ui-work --note "说明本次 UI 改造内容" --json
   \`\`\`
7. **如为新建站点专属主题，绑定到目标站点**：
   \`\`\`bash
   omnidesk sites faq-config set <siteId> --theme <themeKey> --json
   \`\`\`
8. **异常秒级回滚**：
   \`\`\`bash
   omnidesk web releases --target faq-portal --theme <themeKey> --json
   omnidesk web rollback <上一稳定releaseNo> --target faq-portal --json
   \`\`\`
`;
}

function buildInstallSh(serverUrl: string, webUrl: string): string {
  return [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    '',
    'SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"',
    'SKILL_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"',
    'TARGET="${1:-agents}"',
    'PRIMARY_DEST=""',
    '',
    'install_skill_dir() {',
    '  local dest="$1"',
    '  mkdir -p "$(dirname "$dest")"',
    '  rm -rf "$dest"',
    '  cp -R "$SKILL_ROOT" "$dest"',
    '  if [ -z "$PRIMARY_DEST" ]; then',
    '    PRIMARY_DEST="$dest"',
    '  fi',
    '  echo "[omnidesk] Skill installed -> $dest"',
    '}',
    '',
    'case "$TARGET" in',
    '  agents)',
    '    install_skill_dir "${HOME}/.agents/skills/omnidesk-admin"',
    '    ;;',
    '  claude)',
    '    install_skill_dir "${HOME}/.claude/skills/omnidesk-admin"',
    '    ;;',
    '  codex)',
    '    install_skill_dir "${HOME}/.codex/skills/omnidesk-admin"',
    '    ;;',
    '  all)',
    '    install_skill_dir "${HOME}/.agents/skills/omnidesk-admin"',
    '    install_skill_dir "${HOME}/.claude/skills/omnidesk-admin"',
    '    install_skill_dir "${HOME}/.codex/skills/omnidesk-admin"',
    '    ;;',
    '  *)',
    '    echo "Usage: ./scripts/install.sh [agents|claude|codex|all]"',
    '    exit 1',
    '    ;;',
    'esac',
    '',
    'BIN_DIR="${HOME}/.local/bin"',
    'mkdir -p "$BIN_DIR"',
    'CLI_TARGET="${PRIMARY_DEST}/cli/omnidesk.mjs"',
    'chmod +x "$CLI_TARGET" 2>/dev/null || true',
    '',
    'cat > "${BIN_DIR}/omnidesk" <<EOF',
    '#!/usr/bin/env bash',
    'exec node "${CLI_TARGET}" "\\$@"',
    'EOF',
    'chmod +x "${BIN_DIR}/omnidesk"',
    '',
    'echo "[omnidesk] Global CLI wrapper installed -> ${BIN_DIR}/omnidesk"',
    'if ! echo ":$PATH:" | grep -q ":${BIN_DIR}:"; then',
    '  echo "[omnidesk] 请确保 ${BIN_DIR} 在 PATH 中，例如："',
    "  echo '  export PATH=\"$HOME/.local/bin:$PATH\"'",
    'fi',
    `echo "[omnidesk] 下一步执行设备配对授权："`,
    `echo '  omnidesk auth login --server "${serverUrl}" --web-url "${webUrl}" --name "'"$(hostname)"'"'`,
    '',
  ].join('\n');
}

function buildInstallPs1(serverUrl: string, webUrl: string): string {
  return [
    '$ErrorActionPreference = "Stop"',
    '$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path',
    '$SkillRoot = Split-Path -Parent $ScriptDir',
    '$Dest = Join-Path $HOME ".agents\\skills\\omnidesk-admin"',
    '',
    'New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Dest) | Out-Null',
    'if (Test-Path $Dest) { Remove-Item -Recurse -Force $Dest }',
    'Copy-Item -Recurse -Force $SkillRoot $Dest',
    '',
    '$BinDir = Join-Path $HOME ".local\\bin"',
    'New-Item -ItemType Directory -Force -Path $BinDir | Out-Null',
    '$CmdPath = Join-Path $BinDir "omnidesk.cmd"',
    '$CliPath = Join-Path $Dest "cli\\omnidesk.mjs"',
    '"@echo off`r`nnode `"$CliPath`" %*" | Set-Content -Encoding ASCII $CmdPath',
    '',
    'Write-Host "[omnidesk] Skill installed -> $Dest"',
    'Write-Host "[omnidesk] CLI command installed -> $CmdPath"',
    'Write-Host "[omnidesk] Add $BinDir to your User PATH, then run:"',
    `Write-Host '  omnidesk auth login --server "${serverUrl}" --web-url "${webUrl}" --name "$env:COMPUTERNAME"'`,
    '',
  ].join('\n');
}

export function buildSkillFiles(
  serverUrl: string,
  webUrl: string,
  cliContent: string,
): Record<string, { content: string; unixPermissions?: string }> {
  return {
    'omnidesk-admin/SKILL.md': { content: buildSkillMarkdown(serverUrl, webUrl) },
    'omnidesk-admin/references/command-reference.md': { content: buildCommandReference() },
    'omnidesk-admin/references/web-iteration-workflow.md': { content: buildWebIterationWorkflow() },
    'omnidesk-admin/references/faq-portal-ui-workflow.md': { content: buildFaqPortalUiWorkflow() },
    'omnidesk-admin/scripts/install.sh': { content: buildInstallSh(serverUrl, webUrl), unixPermissions: '755' },
    'omnidesk-admin/scripts/install.ps1': { content: buildInstallPs1(serverUrl, webUrl) },
    'omnidesk-admin/cli/omnidesk.mjs': { content: cliContent, unixPermissions: '755' },
    'omnidesk-admin/config.template.json': {
      content: JSON.stringify(
        {
          skillName: 'omnidesk-admin',
          skillVersion: SKILL_VERSION,
          minCompatibleCliVersion: MIN_COMPATIBLE_CLI_VERSION,
          serverUrl,
          webUrl,
          generatedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    },
  };
}

@ApiTags('cli')
@Controller('v1/cli')
export class CliController {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  private resolvePublicUrls(req: AuthenticatedRequest) {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || '127.0.0.1:8788';
    const inferred = `${proto}://${host}`;
    return {
      serverUrl: (process.env.PUBLIC_API_URL || inferred).replace(/\/+$/, ''),
      webUrl: (process.env.PUBLIC_WEB_URL || inferred).replace(/\/+$/, ''),
    };
  }

  @Public()
  @Post('pair/start')
  async startPairing(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const ip = extractClientIp(req);
    const rl = await this.redis.checkRateLimit(`cli_pair_start:${ip}`, 10, 60);
    if (!rl.allowed) {
      throw new HttpException('配对请求过于频繁，请 1 分钟后再试', HttpStatus.TOO_MANY_REQUESTS);
    }

    const parsed = pairStartSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const code = generatePairCode();
    const pollSecret = crypto.randomBytes(24).toString('hex');
    const pollSecretHash = this.crypto.sha256Hex(pollSecret);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.db.pool.query(
      `INSERT INTO cli_pairing_codes (
         tenant_id, code, device_name, hostname, platform, requested_scopes,
         status, poll_secret_hash, client_ip, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8, $9)`,
      [
        DEFAULT_TENANT_ID,
        code,
        d.deviceName.trim(),
        d.hostname || null,
        d.platform || null,
        d.requestedScopes,
        pollSecretHash,
        ip,
        expiresAt,
      ],
    );

    const { webUrl } = this.resolvePublicUrls(req);
    return {
      code,
      pollSecret,
      approveUrl: `${webUrl}/cli?code=${encodeURIComponent(code)}`,
      expiresAt: expiresAt.toISOString(),
      pollIntervalMs: 2500,
    };
  }

  @Public()
  @Post('pair/poll')
  async pollPairing(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const ip = extractClientIp(req);
    const rl = await this.redis.checkRateLimit(`cli_pair_poll:${ip}`, 60, 60);
    if (!rl.allowed) {
      throw new HttpException('轮询过于频繁', HttpStatus.TOO_MANY_REQUESTS);
    }

    const parsed = pairPollSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const code = parsed.data.code.trim().toUpperCase();
    const secretHash = this.crypto.sha256Hex(parsed.data.pollSecret);

    const res = await this.db.pool.query(
      `SELECT * FROM cli_pairing_codes WHERE code = $1 AND poll_secret_hash = $2`,
      [code, secretHash],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundException('配对记录不存在或校验失败');

    if (row.status === 'pending' && new Date(row.expires_at).getTime() < Date.now()) {
      await this.db.pool.query(
        `UPDATE cli_pairing_codes SET status = 'expired', updated_at = NOW() WHERE id = $1`,
        [row.id],
      );
      return { status: 'expired' };
    }

    if (row.status === 'approved' && row.issued_token_enc) {
      const plainToken = this.crypto.decrypt(String(row.issued_token_enc));
      // One-time retrieval: immediately wipe encrypted token
      await this.db.pool.query(
        `UPDATE cli_pairing_codes
         SET status = 'consumed', issued_token_enc = NULL, updated_at = NOW()
         WHERE id = $1`,
        [row.id],
      );
      const devRes = await this.db.pool.query(
        `SELECT id, name, scopes FROM cli_devices WHERE id = $1`,
        [row.approved_device_id],
      );
      return {
        status: 'approved',
        token: plainToken,
        deviceId: devRes.rows[0]?.id || row.approved_device_id,
        deviceName: devRes.rows[0]?.name || row.device_name,
        scopes: devRes.rows[0]?.scopes || row.requested_scopes,
      };
    }

    return { status: row.status };
  }

  @RequireScopes('auth:admin')
  @Get('pair/pending')
  async listPendingPairs() {
    await this.db.pool.query(
      `UPDATE cli_pairing_codes SET status = 'expired', updated_at = NOW()
       WHERE status = 'pending' AND expires_at < NOW()`,
    );
    const res = await this.db.pool.query(
      `SELECT code, device_name, hostname, platform, requested_scopes, status, client_ip, expires_at, created_at
       FROM cli_pairing_codes
       WHERE tenant_id = $1 AND status = 'pending'
       ORDER BY created_at DESC LIMIT 20`,
      [DEFAULT_TENANT_ID],
    );
    return {
      items: res.rows.map((r) => ({
        code: r.code,
        deviceName: r.device_name,
        hostname: r.hostname,
        platform: r.platform,
        requestedScopes: r.requested_scopes,
        status: r.status,
        clientIp: r.client_ip,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
      })),
    };
  }

  @RequireScopes('auth:admin')
  @Get('pair/:code')
  async getPairingCode(@Param('code') rawCode: string) {
    const code = rawCode.trim().toUpperCase();
    const res = await this.db.pool.query(
      `SELECT code, device_name, hostname, platform, requested_scopes, status, client_ip, expires_at, created_at
       FROM cli_pairing_codes WHERE code = $1 AND tenant_id = $2`,
      [code, DEFAULT_TENANT_ID],
    );
    const r = res.rows[0];
    if (!r) throw new NotFoundException('配对短码不存在');
    const isExpired = r.status === 'pending' && new Date(r.expires_at).getTime() < Date.now();
    return {
      item: {
        code: r.code,
        deviceName: r.device_name,
        hostname: r.hostname,
        platform: r.platform,
        requestedScopes: r.requested_scopes,
        status: isExpired ? 'expired' : r.status,
        clientIp: r.client_ip,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
      },
    };
  }

  @RequireScopes('auth:admin')
  @Post('pair/:code/approve')
  async approvePairing(
    @Param('code') rawCode: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    const code = rawCode.trim().toUpperCase();
    const parsed = approvePairSchema.safeParse(body || {});
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const cur = await this.db.pool.query(
      `SELECT * FROM cli_pairing_codes WHERE code = $1 AND tenant_id = $2`,
      [code, DEFAULT_TENANT_ID],
    );
    const row = cur.rows[0];
    if (!row) throw new NotFoundException('配对短码不存在');
    if (row.status !== 'pending') {
      throw new BadRequestException(`当前配对码状态为 ${row.status}，无法重复审批`);
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      await this.db.pool.query(`UPDATE cli_pairing_codes SET status = 'expired' WHERE id = $1`, [
        row.id,
      ]);
      throw new BadRequestException('配对短码已过期，请在终端重新运行 omnidesk auth login');
    }

    const grantedScopes = (parsed.data.scopes?.length
      ? parsed.data.scopes
      : row.requested_scopes || ['read', 'ops:write', 'web:deploy']
    ).filter((s: CliScope) => ALLOWED_SCOPES.includes(s));

    const plainToken = `omd_dev_${crypto.randomBytes(24).toString('hex')}`;
    const tokenPrefix = plainToken.slice(0, 14);
    const tokenHash = this.crypto.sha256Hex(plainToken);
    const adminId =
      req.actor?.actorType === 'admin' && req.actor.actorId !== 'dev-bypass'
        ? req.actor.actorId
        : null;

    const devRes = await this.db.pool.query(
      `INSERT INTO cli_devices (
         tenant_id, admin_user_id, name, hostname, platform, token_prefix, token_hash, scopes, status, last_ip
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9)
       RETURNING id, name, hostname, platform, token_prefix, scopes, status, created_at`,
      [
        DEFAULT_TENANT_ID,
        adminId,
        row.device_name,
        row.hostname,
        row.platform,
        tokenPrefix,
        tokenHash,
        grantedScopes,
        row.client_ip,
      ],
    );
    const device = devRes.rows[0];

    await this.db.pool.query(
      `UPDATE cli_pairing_codes
       SET status = 'approved', approved_device_id = $1, issued_token_enc = $2, updated_at = NOW()
       WHERE id = $3`,
      [device.id, this.crypto.encrypt(plainToken), row.id],
    );

    await this.audit.log({
      actor: req.actor,
      action: 'cli.device.approve',
      resourceType: 'cli_device',
      resourceId: String(device.id),
      summary: `批准 CLI 设备「${device.name}」永久授权（权限域：${grantedScopes.join(', ')}）`,
      meta: { code, scopes: grantedScopes, clientIp: row.client_ip },
    });

    return { ok: true, device };
  }

  @RequireScopes('auth:admin')
  @Post('pair/:code/reject')
  async rejectPairing(@Param('code') rawCode: string, @Req() req: AuthenticatedRequest) {
    const code = rawCode.trim().toUpperCase();
    const res = await this.db.pool.query(
      `UPDATE cli_pairing_codes SET status = 'rejected', updated_at = NOW()
       WHERE code = $1 AND tenant_id = $2 AND status = 'pending'
       RETURNING code, device_name`,
      [code, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('待审批配对短码不存在');
    await this.audit.log({
      actor: req.actor,
      action: 'cli.device.reject',
      resourceType: 'cli_pairing_code',
      resourceId: code,
      summary: `拒绝 CLI 设备「${res.rows[0].device_name}」授权申请`,
    });
    return { ok: true, code };
  }

  @RequireScopes('read')
  @Get('devices')
  async listDevices() {
    const res = await this.db.pool.query(
      `SELECT id, name, hostname, platform, token_prefix, scopes, status, last_used_at, last_ip, revoked_at, created_at
       FROM cli_devices
       WHERE tenant_id = $1
       ORDER BY created_at DESC`,
      [DEFAULT_TENANT_ID],
    );
    return {
      items: res.rows.map((r) => ({
        id: r.id,
        name: r.name,
        hostname: r.hostname,
        platform: r.platform,
        tokenPrefix: r.token_prefix,
        scopes: r.scopes || [],
        status: r.status,
        lastUsedAt: r.last_used_at,
        lastIp: r.last_ip,
        revokedAt: r.revoked_at,
        createdAt: r.created_at,
      })),
    };
  }

  @RequireScopes('auth:admin')
  @Post('devices/:id/revoke')
  async revokeDevice(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const res = await this.db.pool.query(
      `UPDATE cli_devices
       SET status = 'revoked', revoked_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING id, name, token_hash`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!res.rows[0]) throw new NotFoundException('CLI 设备不存在');

    // Immediate revocation cache in Redis
    await this.redis.client
      .set(`cli:revoked:${res.rows[0].token_hash}`, '1', 'EX', 60 * 60 * 24 * 30)
      .catch(() => {});

    await this.audit.log({
      actor: req.actor,
      action: 'cli.device.revoke',
      resourceType: 'cli_device',
      resourceId: id,
      summary: `吊销 CLI 设备「${res.rows[0].name}」授权令牌`,
    });

    return { ok: true, id, status: 'revoked' };
  }

  @RequireScopes('read')
  @Get('skill-meta')
  async getSkillMeta(@Req() req: AuthenticatedRequest) {
    const { serverUrl, webUrl } = this.resolvePublicUrls(req);
    const cliBundlePath = resolveCliBundlePath();
    let cliBundleSha256: string | null = null;
    if (cliBundlePath) {
      cliBundleSha256 = this.crypto.sha256Hex(fs.readFileSync(cliBundlePath));
    }
    return {
      skillName: 'omnidesk-admin',
      version: SKILL_VERSION,
      minCompatibleCliVersion: MIN_COMPATIBLE_CLI_VERSION,
      serverUrl,
      webUrl,
      bundleAvailable: Boolean(cliBundlePath),
      cliBundleSha256,
      downloadPath: '/api/v1/cli/skill-package',
    };
  }

  @RequireScopes('read')
  @Get('skill-package')
  async downloadSkillPackage(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    const { serverUrl, webUrl } = this.resolvePublicUrls(req);
    const cliBundlePath = resolveCliBundlePath();
    const cliContent = cliBundlePath
      ? fs.readFileSync(cliBundlePath, 'utf8')
      : '#!/usr/bin/env node\nconsole.error("CLI bundle not yet built. Run npm run build:cli first.");\nprocess.exit(1);\n';

    const files = buildSkillFiles(serverUrl, webUrl, cliContent);

    const checksumLines: string[] = [];
    const zip = new JSZip();
    for (const [filePath, meta] of Object.entries(files)) {
      const sha = this.crypto.sha256Hex(meta.content);
      checksumLines.push(`${sha}  ${filePath.replace(/^omnidesk-admin\//, '')}`);
      zip.file(filePath, meta.content, {
        unixPermissions: meta.unixPermissions,
      });
    }
    zip.file('omnidesk-admin/CHECKSUMS.sha256', checksumLines.join('\n') + '\n');

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      platform: 'UNIX',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    await this.audit.log({
      actor: req.actor,
      action: 'cli.skill.download',
      resourceType: 'skill_package',
      resourceId: `v${SKILL_VERSION}`,
      summary: `下载 AIChat 运维 Skill 安装包 (v${SKILL_VERSION})`,
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="omnidesk-admin-skill-v${SKILL_VERSION}.zip"`,
    );
    res.setHeader('X-OmniDesk-Skill-Version', SKILL_VERSION);
    res.send(buffer);
  }
}
