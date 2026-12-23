# 邮箱简历服务（resume-mailbox）

`mailbox_server.py` 是招聘系统后端的邮箱读取与发送服务：用 IMAP 拉取收件箱简历附件并抽取文本，
以及通过 SMTP 发送录用通知书等通知邮件。无第三方 Web 框架依赖，只用到标准库 + 三个文档解析库
（`PyMuPDF` / `python-docx` / `pdfminer.six`，缺任何一个时服务仍能启动，但对应格式文本抽不出来）。

## 运行

```bash
# 直接运行（需要先装依赖）
pip install PyMuPDF==1.24.14 python-docx==1.1.2 pdfminer.six==20231228
MAILBOX_PORT=8190 python3 mailbox_server.py

# 或 Docker
./scripts/install.sh
```

| 变量 | 默认 | 说明 |
|------|------|------|
| `MAILBOX_PORT` | `8190` | 监听端口 |
| `MAILBOX_TOKEN` | 空 | 非空时，所有 `POST` 请求必须带 `X-Token: <值>`，否则 401 |

无状态：邮箱账号与授权码由调用方每次传入，服务端不落库，只把抽出的正文在内存里缓存
（15 分钟 / 最多 80 条）。

## HTTP 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/` `/health` | 健康检查 |
| POST | `/api/mailbox/test` | `{user, authcode}` 连接测试 |
| POST | `/api/mailbox/list` | `{user, authcode, limit, unseenOnly}` 读取含简历附件的邮件（只回元数据） |
| POST | `/api/mailbox/fetch` | `{user, authcode, uid, filename, offset, maxChars}` 取单份附件正文（分块） |
| POST | `/api/mailbox/send` | `{user, authcode, to, subject, text, cc?, fromName?}` 发送通知邮件 |
| POST | `/bridge` | c/r 单路由桥接入口，`{"c":"{\"method\":\"POST\",\"path\":\"/api/mailbox/list\",\"body\":{...}}"}` |

`list` 只回元数据（`filename / size / textLen / preview`），正文用 `fetch` 按块取，
`nextOffset=0` 表示取完；单份原件可用 `fetch` 的 `part=base64` 按块取。

业务失败（IMAP 登录失败等）返回 **HTTP 200 + `{"ok": false, "error": ...}`**，
只有 400（参数）/401（令牌）/404（路径）用非 200 状态码，调用方需要同时判断 `ok`。

示例：

```bash
curl -s http://127.0.0.1:8190/health
curl -s -X POST http://127.0.0.1:8190/api/mailbox/test \
  -H 'Content-Type: application/json' \
  -d '{"user":"someone@163.com","authcode":"邮箱客户端授权码"}'
```

OpenAPI 描述见 [docs/openapi.json](docs/openapi.json)（服务自身不提供 `/openapi.json` 端点）。

## 安全提示

服务会代表调用方登录邮箱并读取/发送邮件。部署到公网前务必设置 `MAILBOX_TOKEN`，并放在 HTTPS 反向代理之后；
前端的 `window.RECRUIT_PLATFORM_API` 或自建网关负责把 `/api/mailbox/*` 路由到这里。
