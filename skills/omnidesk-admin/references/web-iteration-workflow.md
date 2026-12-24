# 猎看Agent客服系统（AIChat）页面代码与全栈系统代码线上热迭代 SOP

## 一、适用范围
1. **前端三端零停机页面热发布（`omnidesk web`）**：
   - 管理中台：`apps/console`（`--target console`）
   - 嵌入客服挂件：`apps/widget`（`--target widget`）
   - FAQ 前台三页主题包：`apps/faq-portal/themes/<themeKey>` 或外部 `--dir`（`--target faq-portal --theme <themeKey>`，详见 `faq-portal-ui-workflow.md`）
2. **服务端全栈系统代码在线热更新（`omnidesk system`，需 `auth:admin + web:deploy`）**：
   - 涵盖 `apps/api`、`apps/ai-engine`、`apps/cli`、`packages/*`、`infra/*` 及前端工程源码；支持在无本地仓库的管理员设备上直接从线上 `pull` 源码、修改后 `deploy` 热编译并平滑重启生效。

## 二、前端页面零停机发布步骤
1. **环境核对**：运行 `omnidesk auth status --json`，确认目标 Profile 与 `web:deploy` 权限域无误。
2. **（可选）无本地仓库时先拉取源码或线上页面包**：
   - 拉取完整工程源码：`omnidesk system pull --out ./omnidesk-src --json`（进入目录安装依赖后即可修改 `apps/console` 或 `apps/widget`）
   - 或仅拉取某端线上静态/主题包：`omnidesk web pull --target widget --out ./widget-bundle --json`
3. **本地预检**：运行 `omnidesk web deploy --target console --dry-run --json` 执行完整 typecheck、build 与 SHA-256 清单校验。
4. **零停机推送上线**：
   ```bash
   omnidesk web deploy --target console --note "简述本次页面改动内容" --json
   ```
   后端自动完成路径安全校验、MinIO 归档并原子切换 `current` 目录，Nginx 即时生效且 `index.html` 不缓存。
5. **异常秒级回滚**：
   ```bash
   omnidesk web rollback <上一稳定releaseNo> --target console --json
   ```

## 三、服务端全栈系统代码在线更新步骤
1. **本地类型与打包预检**：
   ```bash
   omnidesk system deploy --dry-run --json
   ```
   自动剔除 `.env*`、密钥、`node_modules`、`data/` 等敏感与运行时文件并校验 SHA-256。
2. **推送服务端热编译与平滑重启**：
   ```bash
   omnidesk system deploy --note "简述后端接口或 AI 引擎升级内容" --json
   ```
   服务端先备份当前线上源码（若编译失败自动自愈恢复），随后执行 `npm run build`、默认同步激活新编译的前端产物、刷新 AI Engine 并平滑重启 API，CLI 会自动轮询 `/api/health` 与 `/api/v1/system/status` 直至新版本就绪。
3. **更新本机 CLI / Skill（如修改了 `apps/cli`）**：
   ```bash
   omnidesk auth upgrade-skill --json
   ```
4. **一键回滚系统代码**：
   ```bash
   omnidesk system releases --json
   omnidesk system rollback <上一稳定SYS-releaseNo> --json
   ```
