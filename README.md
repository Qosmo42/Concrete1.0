# 招聘面试官（recruit-interviewer）

面向企业招聘团队的一体化招聘流程管理工具：管理岗位与候选人、安排面试轮次与评价、AI 简历评分与人才画像、录用审批与录用通知书、招聘简章与数据统计。应用为纯静态前端（原生 JavaScript，无构建工具链），配套一个零依赖的自托管数据面服务、邮箱收件服务与浏览器扩展。

> 仓库内所有机构、联系人、地址、样例岗位均为演示数据，与任何真实组织无关。

## 功能概览

- **岗位管理**：招聘需求录入、招聘计划导入（Excel/CSV，内置示例计划）
- **候选人管理**：简历上传解析（PDF/Word/文本）、批量导入、简历池、锁定与回池
- **面试流程**：多轮面试安排、主面试官汇总评价、过程节点时间线
- **AI 能力**：简历岗位评分、人才画像（五维）、面试问题生成、评价辅助、AI 问数（可选，需配置模型接口）
- **录用流程**：拟录用审批单生成（横向 A4 打印）、录用通知书、入职材料跟踪、审批状态机
- **招聘运营**：招聘简章/海报文案生成、招聘漏斗与渠道转化统计
- **邮箱收简历**：手动导入与自动收件（IMAP 邮箱附件），由 `server/mailbox_server.py` 提供
- **浏览器扩展**：`extension/` 内为可选扩展（Manifest V3），用于在本地浏览器中执行招聘平台动作；不安装扩展不影响主流程

## 目录结构

```
src/                  前端源码（index.html、css/、js/、lib/、vendor/）
server/               自托管数据面 cloudserver.py、邮箱服务 mailbox_server.py、部署文件
extension/            可选浏览器扩展（Manifest V3）
tests/unit/           单元测试（Node 内置测试运行器，零依赖）
build.py              本地构建脚本：src/ → dist/，并给资源加缓存戳
```

## 快速开始

### 1. 本地预览（无需后端）

```bash
# 可选：任选一种静态服务器指向 src/ 目录，例如
npx serve src
# 或者用仓库自带的数据面服务（同时托管前端并提供数据接口）
python3 server/cloudserver.py
# 访问 http://127.0.0.1:8092/apps/<任意前缀>/
```

不配置数据面时，应用使用浏览器本地存储（localStorage）保存数据，可直接体验全部流程。

### 2. 配置大模型与外部接口（可选）

编辑 `src/index.html` 头部配置脚本，按需填写：

| 变量 | 说明 | 默认 |
|---|---|---|
| `RECRUIT_AI_KEY` | 大模型 API Key | 空（AI 功能不可用） |
| `RECRUIT_LLM_BASE` | OpenAI 兼容接口基址，如 `http://127.0.0.1:7992/v1` | 空（非 localhost 时走同源 `/llm/v1` 代理） |
| `RECRUIT_AI_VL_MODEL` | 视觉模型名称（简历图片识别，可选） | 空 |
| `RECRUIT_CLOUD_BASE` | 数据面基址 | 同源 `/cloudbase/v1` |
| `RECRUIT_PLATFORM_API` | 平台网关 `{ entry, tokenUrl, appId, appKey, appSecret }`，用于邮箱/Offer 接口 | 空（不启用） |

> 请勿把真实密钥提交到仓库；生产环境建议通过部署模板注入或反向代理透传。

### 3. 自托管数据面（SQLite）

```bash
python3 server/cloudserver.py
```

| 环境变量 | 说明 | 默认值 |
|---|---|---|
| `SERVE_PORT` | 监听端口 | `8092` |
| `SERVE_DB` | SQLite 文件路径 | `server/data/recruit.db` |
| `SERVE_DIST` | 静态文件目录 | 仓库根目录 `dist/` |
| `SERVE_LLM_UPSTREAM` | 大模型上游基址，同源 `/llm/v1` 转发目标 | `http://127.0.0.1:7992` |
| `MAPP_APP_ID` | 兼容 `/apps/<appId>/` 路径的应用 ID | `app` |

服务不校验 `X-Parse-*` 令牌，仅适合本地/内网演示；对外部署请加鉴权层。

### 4. 邮箱自动收简历服务（可选）

见 `server/README.md`。Docker 一键部署：

```bash
cd server && ./scripts/install.sh
```

### 5. 构建与测试

```bash
python3 build.py                                # src/ → dist/，资源带缓存戳
node --test tests/unit/*.test.mjs               # 运行单元测试
```

## 浏览器扩展（可选）

在 Chrome/Edge `chrome://extensions` 开启开发者模式，加载 `extension/` 目录即可。扩展只在本地浏览器与配置的招聘站点之间工作，默认权限已收窄到 localhost。

## 开源协议

[MIT](./LICENSE)
