"""Windowless Windows background launcher for WeChat-OneBot Bridge."""

import logging
import os
import socket
import sys
import webbrowser
from logging.handlers import RotatingFileHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _port_open(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.6)
        return sock.connect_ex((host, port)) == 0


def _setup_file_logging() -> None:
    log_dir = ROOT / "data"
    log_dir.mkdir(parents=True, exist_ok=True)
    handler = RotatingFileHandler(
        log_dir / "gui_background.log",
        maxBytes=2 * 1024 * 1024,
        backupCount=3,
        encoding="utf-8",
    )
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        handlers=[handler],
        force=True,
    )


def main() -> None:
    os.chdir(ROOT)
    _setup_file_logging()
    host = os.getenv("WECHAT_ONEBOT_WEB_HOST", "127.0.0.1")
    port = int(os.getenv("WECHAT_ONEBOT_WEB_PORT", "6188"))
    open_host = "127.0.0.1" if host in ("0.0.0.0", "::", "") else host
    url = f"http://{open_host}:{port}"
    open_browser = "--autostart" not in sys.argv and "--no-browser" not in sys.argv

    if _port_open(open_host, port):
        if open_browser:
            webbrowser.open(url)
        return

    from wechat_onebot.web_ui import main as web_main

    argv = [
        "--web-host", host,
        "--web-port", str(port),
        "--config-file", str(ROOT / "data" / "config.json"),
        "--token-file", str(ROOT / "data" / "agent_wechat_token.txt"),
    ]
    if open_browser:
        argv.append("--open-browser")
    web_main(argv)


if __name__ == "__main__":
    main()
