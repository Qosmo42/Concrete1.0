#!/usr/bin/env python3
"""Keqing 共用的项目链接、Slack 消息格式和文件操作。"""

import argparse
from contextlib import contextmanager, ExitStack
from datetime import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import urllib.parse
from uuid import UUID

LISTEN_FLAG = "--listen-on-slack"
DEFAULT_INTERVAL = 600
MIN_INTERVAL = 60

TS_FILE = ".keqing-ts"
LINK_RE = re.compile(r"https?://[^\s/]+/archives/([A-Z0-9]+)/p(\d{10})(\d{6})(\?\S*)?")
TS_RE = re.compile(r"(?<![\d.])(\d{10}\.\d{6})(?![\d.])")
CHANNEL_RE = re.compile(r"(?<![A-Za-z0-9])([CDGU][A-Z0-9]{6,})(?![A-Za-z0-9])")


def validate_target(channel, ts, origin="Slack"):
    if not CHANNEL_RE.fullmatch(channel) or not TS_RE.fullmatch(ts):
        raise ValueError(f"{origin} 中的 channel 或 thread_ts 格式错误")


def slack_message(body):
    """按本机发送时间选择 Slack 前缀，终端日志始终使用项目名。"""
    prefix = "[Ganyu]" if datetime.now().hour < 8 else "[Keqing]"
    return f"{prefix} {body}"


def validate_receipt(link, channel, ts):
    url = urllib.parse.urlsplit(link)
    if url.scheme != "https" or not (url.hostname or "").endswith(".slack.com"):
        raise ValueError("Slack 未返回可识别的消息链接，请先检查 thread，避免重复发送")
    if (not url.path.startswith(f"/archives/{channel}/p")
            or urllib.parse.parse_qs(url.query).get("thread_ts") != [ts]):
        raise ValueError("Slack 回执与预期 thread 不一致，请先检查 Slack，避免重复发送")
    return link


def parse_text(text, origin):
    """从链接或 "<channel_id> <ts>" 中解析出 (channel_id, thread_ts)。"""
    text = "\n".join(ln.strip() for ln in text.splitlines() if ln.strip() and not ln.lstrip().startswith("#"))
    m = LINK_RE.search(text)
    if m:
        channel, ts = m.group(1), f"{m.group(2)}.{m.group(3)}"
        query = urllib.parse.parse_qs((m.group(4) or "").lstrip("?"))
        if query.get("thread_ts"):  # thread 内某条回复的链接：用它所在 thread 的根
            ts = query["thread_ts"][0]
        if query.get("cid"):
            channel = query["cid"][0]
        validate_target(channel, ts, origin)
        return channel, ts
    ts_m, ch_m = TS_RE.search(text), CHANNEL_RE.search(text)
    if ts_m and ch_m:
        return ch_m.group(1), ts_m.group(1)
    raise ValueError(f"{origin}: 没找到 Slack 消息链接（或 \"<channel_id> <ts>\"）。"
                     f"请在 thread 根消息上点 Copy link，把链接粘贴进来")


def parse_ts_file(path):
    with open(path, encoding="utf-8") as f:
        return parse_text(f.read(), path)


def project_file(directory):
    root = Path(directory).expanduser().resolve()
    if not root.is_dir():
        raise ValueError(f"目录不存在: {root}")
    for parent in (root, *root.parents):
        path = parent / TS_FILE
        if path.is_file():
            return path
    raise ValueError(f"{root} 及上级目录没有 {TS_FILE}，请先执行 ./init.sh --link '<链接>' '{root}'")


def project(directory):
    path = project_file(directory)
    channel, ts = parse_ts_file(path)
    return path.parent, channel, ts


def write_private(path, text):
    """在同一目录原子替换，临时文件和最终文件都只允许本人读写。"""
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    tmp = tempfile.NamedTemporaryFile(dir=path.parent, mode="w", encoding="utf-8", delete=False)
    try:
        with tmp as f:
            f.write(text)
        os.replace(tmp.name, path)
    finally:
        if os.path.exists(tmp.name):
            os.unlink(tmp.name)


def listen_options(args, subcommands=()):
    """只消费分隔符前的监听参数，保留客户端选项和原始提示词。"""
    interval = None
    kept = []
    i = 0
    while i < len(args):
        arg = args[i]
        i += 1
        if arg == "--":
            kept.extend(args[i - 1:])
            break
        if arg != LISTEN_FLAG and not arg.startswith(LISTEN_FLAG + "="):
            kept.append(arg)
            continue
        if interval is not None:
            raise ValueError(f"{LISTEN_FLAG} 只能指定一次")
        value = str(DEFAULT_INTERVAL)
        if "=" in arg:
            value = arg.split("=", 1)[1]
        elif i < len(args) and (not args[i].startswith("-") or re.match(r"-\d", args[i])):
            if args[i] not in subcommands:
                value = args[i]
                i += 1
        if not re.fullmatch("[0-9]+", value) or int(value) < MIN_INTERVAL:
            raise ValueError(f"{LISTEN_FLAG} 的间隔必须是至少 {MIN_INTERVAL} 秒的整数，提示词可放在 -- 后面")
        interval = int(value)
    return interval, kept


@contextmanager
def listener_lock(channel, ts):
    """同一用户的两个客户端不能同时消费同一条 thread。退出时系统释放锁。"""
    locks = Path.home() / ".cache" / "keqing"
    locks.mkdir(mode=0o700, parents=True, exist_ok=True)
    name = hashlib.sha256(f"{channel}:{ts}".encode()).hexdigest() + ".lock"
    # 升级时旧版 Codex 可能仍在使用原来的锁。Claude 单独使用时不创建 Codex 配置。
    legacy = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex") / "keqing" / name
    with ExitStack() as stack:
        paths = [locks / name]
        if legacy.is_file() and legacy.resolve() != paths[0].resolve():
            paths.append(legacy)
        for path in paths:
            lock = stack.enter_context(path.open("a"))
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                raise ValueError("已有一个会话正在监听这个 Slack thread")
        yield


def run_interactive(argv, env, worker=None):
    """保持终端交给原客户端，退出时停止监听并释放外层的临时文件和锁。"""
    def shutdown(signum, frame):
        sys.exit(128 + signum)

    saved = {sig: signal.signal(sig, shutdown) for sig in (signal.SIGTERM, signal.SIGHUP)}
    finished = threading.Event()
    try:
        proc = subprocess.Popen(argv, env=env)
        try:
            if worker:
                threading.Thread(target=worker, args=(proc, finished), daemon=True).start()
            status = proc.wait()
            return status if status >= 0 else 128 - status
        finally:
            finished.set()
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
    finally:
        for sig, previous in saved.items():
            signal.signal(sig, previous)


def record_turn(path, session, turn, receipt, now):
    """只存会话和轮次标识，不将 Slack 正文或终端输入落盘。"""
    session = str(UUID(session))
    state = json.loads(path.read_text()) if path.exists() else {}
    if state.get("disabled"):
        return
    if state and state.get("session") != session:
        # /new 或切换会话后，不把同一 thread 的指令交给另一个会话。
        write_private(path, '{"disabled":true}')
        raise ValueError("会话已切换，Slack 监听已停止。如需监听，请重新启动客户端")
    if receipt is None:
        state.update(session=session, turn=turn, idle=False)
    else:
        if not turn or state.get("turn") != turn:
            if state:
                write_private(path, '{"disabled":true}')
            raise ValueError("未收到本轮开始事件，请检查 UserPromptSubmit hook")
        # 链接路径是本次回复的时间，查询参数 thread_ts 是更早的根消息时间。
        match = LINK_RE.fullmatch(receipt)
        if not match:
            raise ValueError("无法确定 Slack 消息时间")
        state.setdefault("after", f"{match[2]}.{match[3]}")
        state.update(idle=True, stopped=now)
    write_private(path, json.dumps(state))


def collect_replies(channel, ts, after, owner, read_page):
    """按 Slack 的精确时间戳去重，只接收当前授权用户本人新发的普通文本回复。"""
    args = {"channel_id": channel, "message_ts": ts, "oldest": after,
            "include_structured_content": True, "limit": 100}
    replies = {}
    newest = after
    cursors = set()
    while True:
        result = read_page(args)
        data = result.get("slack_data")
        if (not isinstance(data, dict) or data.get("schema_version") != 1 or data.get("ok") is not True
                or data.get("channel_id") != channel or data.get("message_ts") != ts
                or not isinstance(data.get("messages"), list)):
            raise ValueError("Slack 返回的 thread 数据不匹配")
        user = result.get("owner_id")
        if (not isinstance(user, str) or not re.fullmatch(r"[UW][A-Z0-9]{6,}", user)
                or (owner and user != owner)):
            raise ValueError("Slack 登录身份缺失或已变更")
        owner = user
        for msg in data["messages"]:
            if not isinstance(msg, dict) or not isinstance(msg.get("ts"), str):
                raise ValueError("Slack 消息缺少有效时间戳")
            stamp = msg.get("ts")
            if not TS_RE.fullmatch(stamp) or stamp <= after or stamp == ts or msg.get("thread_ts") != ts:
                continue
            newest = max(newest, stamp)
            body = msg["text"].strip() if isinstance(msg.get("text"), str) else ""
            if (msg.get("user") != owner or not body or body.startswith(("[Keqing]", "[Ganyu]"))
                    or any(msg.get(k) for k in ("bot_id", "bot_profile", "app_id", "subtype", "edited"))):
                continue
            replies[stamp] = body
        metadata = data.get("response_metadata") or {}
        if not isinstance(metadata, dict):
            raise ValueError("Slack 分页信息格式错误")
        cursor = metadata.get("next_cursor")
        if not cursor and not data.get("has_more"):
            break
        if not isinstance(cursor, str) or not cursor or cursor in cursors:
            raise ValueError("Slack 分页不完整")
        cursors.add(cursor)
        args = dict(args, cursor=cursor)
    return owner, newest, "\n\n".join(replies[key] for key in sorted(replies))


def cmd_set(link, directory):
    d = Path(directory).expanduser().resolve()
    if not d.is_dir():
        raise ValueError(f"目录不存在: {d}")
    channel, ts = parse_text(link, "链接")
    path = d / TS_FILE
    old = None
    if path.exists():
        try:
            old = parse_ts_file(path)
        except (OSError, ValueError):
            old = ("?", "?")
    comment = "# Keqing: 在此目录及子目录启用 Keqing 时，Claude Code 和 Codex 共用这个 Slack thread"
    write_private(path.resolve(), f"{comment}\n{link.strip()}\n")
    print(f"[Keqing] 已写入 {path}\n  channel   : {channel}\n  thread_ts : {ts}")
    if old and old != (channel, ts):
        print(f"  （覆盖了原来的 {old[0]} / {old[1]}）")
    if (d / ".git").exists():
        print(f"  提示: 这是 git 仓库，如不想提交它，可执行: echo {TS_FILE} >> {d / '.git/info/exclude'}")


def update_shell(path, client):
    """维护一个可重复安装的 shell 片段，单独安装时保留已启用的另一个客户端。"""
    old = path.read_text(encoding="utf-8") if path.exists() else ""
    begin, end = "# >>> keqing >>>", "# <<< keqing <<<"
    block = re.compile(rf"^\n?{re.escape(begin)}\n.*?^{re.escape(end)}[ \t]*$\n?",
                       re.MULTILINE | re.DOTALL)
    if client != "uninstall":
        for match in block.finditer(old):
            mode = re.search(r'keqing-wrapper\.sh" (claude|codex|both)$', match.group(), re.MULTILINE)
            # 旧版本没有传参，原先就会加载两个函数。
            if not mode or mode.group(1) != client:
                client = "both"
    new = block.sub("", old)
    new = "".join(line for line in new.splitlines(keepends=True)
                  if ".claude/hooks/keqing-wrapper.sh" not in line)
    if client != "uninstall":
        if new and not new.endswith("\n"):
            new += "\n"
        home = shlex.quote(str(Path(__file__).resolve().parent))
        new += (f"\n{begin}\nexport KEQING_HOME={home}\n"
                f'[ -f "$KEQING_HOME/keqing-wrapper.sh" ] && . "$KEQING_HOME/keqing-wrapper.sh" {client}\n'
                f"{end}\n")
    if old != new:
        if path.exists():
            shutil.copy2(path, str(path) + ".keqing-bak")
        path.write_text(new, encoding="utf-8")
        print(f"[Keqing] 已更新 {path}")


def main(argv):
    # 兼容此前直接调用 keqing.py show/settings/on/off 等命令的脚本。
    if argv and argv[0] in ("show", "settings", "launch", "on", "off", "status"):
        from keqing_claude import main as claude_main
        return claude_main(argv)
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="cmd", required=True)
    store = commands.add_parser("set", help="写入项目的 Slack thread 链接")
    store.add_argument("link")
    store.add_argument("directory", nargs="?", default=".")
    find = commands.add_parser("find", help="在项目或上级目录查找 .keqing-ts")
    find.add_argument("directory", nargs="?", default=".")
    shell = commands.add_parser("shell", help="更新 shell 启动文件")
    shell.add_argument("client", choices=("claude", "codex", "both", "uninstall"))
    shell.add_argument("path", type=Path)
    args = parser.parse_args(argv)
    if args.cmd == "set":
        cmd_set(args.link, args.directory)
    elif args.cmd == "find":
        print(project_file(args.directory))
    elif args.cmd == "shell":
        update_shell(args.path, args.client)


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (OSError, ValueError) as exc:
        sys.exit(f"[Keqing] {exc}")
