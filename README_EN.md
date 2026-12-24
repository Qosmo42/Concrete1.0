<p align="center">
  <img src="assets/icon.svg" width="88" height="88" alt="QuickShare Logo">
</p>

<h1 align="center">QuickShare</h1>

<p align="center">
  <a href="README.md">中文</a> · <strong>English</strong>
</p>

<p align="center">
  <strong>Zero-dependency, single-binary file sharing tool for Linux</strong><br>
  Drop it into any folder and run it to instantly serve both an HTTP Web UI and WebDAV, with built-in daemon mode
</p>

## Features

- **Drop-in Single Binary**: Compiled statically with pure Go standard library (zero external dependencies). Drop it into any folder and run it to share that directory immediately.
- **Self-Protection**: Automatically hides and blocks HTTP/WebDAV access to its own binary, PID file (`.quickshare.pid`), and log file (`.quickshare.log`).
- **Dual-Mode HTTP + WebDAV**:
  - **HTTP Web UI** (`http://<IP>:8080/`): Built-in offline file manager with light/dark theme, search, sorting, drag-and-drop multi-file upload, folder creation, rename, delete, and download.
  - **WebDAV** (`http://<IP>:8080/dav/`, root `/` also supported): RFC 4918 Class 1 & Class 2 (including `LOCK`/`UNLOCK`), compatible with macOS Finder, Linux `davfs2`/Nautilus, RaiDrive, Cyberduck, rclone, and more.
- **Built-in Background Daemon**: Run with `-d` to detach cleanly into the background (survives SSH disconnects), with `-status` and `-stop` for easy lifecycle management.
- **Access Control**: Optional HTTP Basic Auth (`-u` / `-pass`), read-only mode (`-ro`), and HTTPS TLS (`-cert` / `-key`).

## Quick Start (Linux)

Download the single binary for your architecture from [Releases](../../releases) and place it in the folder you want to share:

- **Linux (x86_64)**: `quickshare-linux-amd64`
- **Linux (ARM64)**: `quickshare-linux-arm64`

> macOS users can compile locally from source in one command (see **Build from Source** below).

```bash
chmod +x quickshare-linux-amd64

# 1. Run in foreground (default port 8080, HTTP + WebDAV)
./quickshare-linux-amd64

# 2. Run in background (daemon mode)
./quickshare-linux-amd64 -d

# 3. Background + custom port + Basic Auth + read-only
./quickshare-linux-amd64 -d -p 9000 -u admin -pass 123456 -ro

# 4. Check status / tail logs / stop daemon
./quickshare-linux-amd64 -status
tail -f .quickshare.log
./quickshare-linux-amd64 -stop
```

### Single-Protocol Mode

```bash
# HTTP only
./quickshare-linux-amd64 -d -mode http -p 8080

# WebDAV only
./quickshare-linux-amd64 -d -mode webdav -p 8080
```

## CLI Flags

| Flag | Default | Description |
| --- | --- | --- |
| `-p` / `-port` | `8080` | Listening port |
| `-host` | `0.0.0.0` | Bind address |
| `-dir` | Executable's directory | Custom directory to share |
| `-mode` | `both` | Sharing mode: `both` (HTTP + WebDAV), `http`, `webdav` |
| `-u` | empty | Basic Auth username (empty = no auth) |
| `-pass` | empty | Basic Auth password |
| `-ro` | `false` | Read-only mode (disables upload, mkdir, rename, delete) |
| `-show-hidden` | `false` | Show dotfiles starting with `.` |
| `-cert` / `-key` | empty | HTTPS TLS certificate and private key paths |
| `-d` / `-daemon` | `false` | Run in background daemon mode |
| `-status` | `false` | Show background daemon status |
| `-stop` | `false` | Gracefully stop background daemon |
| `-pid` | `<shared_dir>/.quickshare.pid` | Custom PID file path |
| `-log` | `<shared_dir>/.quickshare.log` | Custom log file path |
| `-version` | - | Print version |

## WebDAV Client Examples

- **macOS Finder**: Press `Cmd + K` and connect to `http://<IP>:8080/dav/`
- **Linux CLI (`curl`)**:
  ```bash
  # List directory
  curl -X PROPFIND -H "Depth: 1" http://<IP>:8080/dav/

  # Upload a file
  curl -T local.txt http://<IP>:8080/dav/local.txt
  ```
- **Windows**: Native Windows WebDAV requires HTTPS by default; for plain HTTP on a LAN, use RaiDrive / Cyberduck, or pass `-cert` / `-key` to enable HTTPS.

## Build from Source

Requires Go 1.22+ (pure standard library, no internet access needed):

```bash
# Build for your current OS (macOS / Linux)
go build -trimpath -ldflags="-s -w" -o quickshare .

# Or cross-compile Linux binaries into dist/
chmod +x build.sh
./build.sh
```

## License

[MIT](LICENSE)
