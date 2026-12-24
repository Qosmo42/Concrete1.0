<p align="center">
  <img src="assets/icon.svg" width="88" height="88" alt="QuickShare Logo">
</p>

<h1 align="center">QuickShare</h1>

<p align="center">
  <strong>中文</strong> · <a href="README_EN.md">English</a>
</p>

<p align="center">
  <strong>零依赖、单文件、放进目录即刻共享的轻量级 Linux 文件共享工具</strong><br>
  同时支持 HTTP 网页文件管理与 WebDAV 挂载，内置一行参数后台常驻运行
</p>

## 核心特性

- **单文件即插即用**：纯 Go 标准库静态编译（零第三方依赖），复制到任意文件夹运行即可共享该目录。
- **自动保护自身**：程序本体、PID 文件（`.quickshare.pid`）、日志文件（`.quickshare.log`）自动从目录列表中隐藏，且禁止通过 HTTP/WebDAV 下载或删除。
- **HTTP + WebDAV 双协议合一**：
  - **HTTP 网页管理**（`http://<IP>:8080/`）：内置离线极简 Web UI（支持深浅色主题、浏览、筛选、排序、拖拽多文件上传、新建文件夹、重命名、删除、下载）。
  - **WebDAV 挂载**（`http://<IP>:8080/dav/`，根路径 `/` 亦兼容）：支持 RFC 4918 Class 1 & Class 2（含 `LOCK`/`UNLOCK`），兼容 macOS 访达、Linux `davfs2`/Nautilus、RaiDrive、Cyberduck、rclone 等客户端。
- **内置后台守护与管理**：一行 `-d` 参数脱离终端后台常驻，自带 `-status` 查看状态、`-stop` 优雅停止，无需手动 `nohup` 或 `kill`。
- **安全与访问控制**：可选 Basic Auth 账号密码（`-u` / `-pass`）、只读模式（`-ro`）以及 HTTPS TLS 证书（`-cert` / `-key`）。

## 快速开始（Linux）

从 [Releases](../../releases) 页面下载对应架构的单文件二进制，放到想共享的文件夹中：

- **Linux (x86_64)**：`quickshare-linux-amd64`
- **Linux (ARM64)**：`quickshare-linux-arm64`

> macOS 用户请参考下方「从源码编译」章节在本机直接编译使用。

```bash
chmod +x quickshare-linux-amd64

# 1. 前台运行（默认监听 8080 端口，同时开启 HTTP + WebDAV）
./quickshare-linux-amd64

# 2. 后台运行（关掉 SSH 窗口也不会中断）
./quickshare-linux-amd64 -d

# 3. 后台运行 + 指定端口 + 账号密码 + 只读模式
./quickshare-linux-amd64 -d -p 9000 -u admin -pass 123456 -ro

# 4. 查看后台运行状态 / 实时日志 / 停止服务
./quickshare-linux-amd64 -status
tail -f .quickshare.log
./quickshare-linux-amd64 -stop
```

### 仅开启单一协议

```bash
# 仅开启 HTTP 网页共享
./quickshare-linux-amd64 -d -mode http -p 8080

# 仅开启 WebDAV 共享
./quickshare-linux-amd64 -d -mode webdav -p 8080
```

## 命令行参数

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `-p` / `-port` | `8080` | 监听端口 |
| `-host` | `0.0.0.0` | 监听地址 |
| `-dir` | 程序所在目录 | 手动指定共享目录 |
| `-mode` | `both` | 共享模式：`both`（HTTP + WebDAV）、`http`、`webdav` |
| `-u` | 空 | Basic Auth 用户名（留空则免密） |
| `-pass` | 空 | Basic Auth 密码 |
| `-ro` | `false` | 只读模式（禁止上传、新建、重命名、删除） |
| `-show-hidden` | `false` | 是否显示以 `.` 开头的隐藏文件 |
| `-cert` / `-key` | 空 | HTTPS TLS 证书和私钥路径 |
| `-d` / `-daemon` | `false` | 后台守护进程模式运行 |
| `-status` | `false` | 查看后台进程运行状态 |
| `-stop` | `false` | 优雅停止后台进程 |
| `-pid` | `<共享目录>/.quickshare.pid` | 自定义 PID 文件路径 |
| `-log` | `<共享目录>/.quickshare.log` | 自定义日志文件路径 |
| `-version` | - | 显示版本号 |

## WebDAV 客户端连接示例

- **macOS 访达**：按 `Cmd + K`，输入 `http://<IP>:8080/dav/`
- **Linux 命令行（curl）**：
  ```bash
  # 列出目录
  curl -X PROPFIND -H "Depth: 1" http://<IP>:8080/dav/

  # 上传文件
  curl -T local.txt http://<IP>:8080/dav/local.txt
  ```
- **Windows**：系统自带 WebDAV 默认要求 HTTPS；局域网内用 HTTP 建议使用 RaiDrive / Cyberduck，或通过 `-cert` / `-key` 为本程序启用 HTTPS。

## 从源码编译

需要 Go 1.22+（纯标准库，无需联网拉取任何第三方包）：

```bash
# 编译当前系统版本（macOS / Linux 均可直接运行）
go build -trimpath -ldflags="-s -w" -o quickshare .

# 或一键交叉编译 Linux 双架构版本（输出到 dist/）
chmod +x build.sh
./build.sh
```

## License

[MIT](LICENSE)
