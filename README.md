# postshot

一个面向 AI 和渗透测试证据留存的 HTTP CLI：左侧显示请求包，右侧显示响应包；也支持无界面的 JSON 输出。

## 构建

```bash
go build -o postshot .
```

## 使用

```bash
./postshot --url https://example.com/api --json '{"name":"test"}'
./postshot --url https://example.com/upload --field name=test --file screenshot=/tmp/a.png
./postshot --method GET --url 'https://example.com/search' --field q=postshot
./postshot --method OPTIONS --url https://example.com/api
```

AI/脚本模式：

```bash
./postshot --input request.json --output-json
./postshot --schema     # 输出机器可读的参数说明
./postshot --examples   # 输出常用调用示例
```

`request.json`：

```json
{
  "method": "POST",
  "url": "https://example.com/upload",
  "headers": {"Authorization": "Bearer ${TOKEN}"},
  "fields": {"title": "页面异常"},
  "files": {"screenshot": "/tmp/error.png"},
  "timeout": 30
}
```

交互模式快捷键：`Tab` 切换窗口，方向键滚动，`PgUp/PgDn` 翻页，`q` 退出。

保存渗透测试证据：

```bash
./postshot --method GET --url https://www.baidu.com \
  --evidence ~/Desktop/baidu-001
```

会生成 `baidu-001.png`、`baidu-001.svg`、`baidu-001.json` 和 `baidu-001.txt`。请求头和认证信息会原样保留，并写入 SHA-256。

其他请求形式：

```bash
# PUT/PATCH/DELETE
postshot --method PUT --url https://target/api --body '<xml/>' --content-type application/xml

# GraphQL
postshot --url https://target/graphql --graphql-query '{ users { id } }' --graphql-variables '{"limit":10}'

# Burp/ZAP 原始请求
postshot --raw-request request.txt

# Cookie 文件、HTTP/SOCKS5 代理、禁止重定向
postshot --cookie-file cookies.txt --proxy socks5://user:password@127.0.0.1:1080 --no-redirect ...

# TLS、Basic Auth、保存二进制响应
postshot --insecure --basic-auth user:password \
  --response-file result.bin --url https://target/api

# 报告标题、备注和证据高亮
postshot --evidence ~/Desktop/PT-001 \
  --case-id PT-001 --title "认证绕过" \
  --note "响应返回未授权数据" --mark "未授权" --mark "admin"
```

二进制请求/响应内容会在终端和证据图中显示为摘要，避免破坏终端。

证据 PNG 使用基于官方 Noto Sans Mono CJK SC 的常用中文子集，字体许可证见 `internal/evidence/OFL.txt`。字体来源：https://github.com/notofonts/noto-cjk
