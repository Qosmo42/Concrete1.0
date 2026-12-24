"""本地 Codex CLI 的 Keqing 集成。只在显式启用的会话里调用 Codex 原生 Slack 插件。"""

import json
import os
from pathlib import Path
import shlex
import socket
import subprocess
import sys
import tempfile
import threading
import time

from keqing import (LISTEN_FLAG, TS_FILE, collect_replies, listen_options, listener_lock,
                    project, record_turn, run_interactive, slack_message, validate_receipt, validate_target, write_private)

CODEX_HOME = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
HOOKS_FILE = CODEX_HOME / "hooks.json"
EVENTS = ("Stop", "PermissionRequest", "UserPromptSubmit")
MARKER = " # keqing-codex"
LISTENER = "KEQING_CODEX_LISTENER"
SERVER = "codex_apps"
WORKSPACES = "slack.slack_list_workspaces"
SEND_MESSAGE = "slack.slack_send_message"
READ_THREAD = "slack.slack_read_thread"
TIMEOUT = 20
CONNECT = "请用同一个 ChatGPT 工作区打开 https://chatgpt.com/plugins/slack 并选择 Connect"


def _request(proc, request_id, method, params):
    msg = {"method": method, "params": params}
    if request_id is not None:
        msg["id"] = request_id
    proc.stdin.write(json.dumps(msg, ensure_ascii=False).encode("utf-8") + b"\n")
    proc.stdin.flush()
    if request_id is None:
        return
    for raw in proc.stdout:
        response = json.loads(raw)
        if "method" in response:
            if "id" in response:
                # 不替用户确认授权，也不在无法交互的 hook 中等待审批。
                raise ValueError(f"Codex 要求用户交互（{response['method']}），未自动批准")
            continue
        if response.get("id") != request_id:
            continue
        if "error" in response:
            error = response["error"]
            if method == "mcpServer/tool/call":
                raise ValueError(f"{method} 失败 ({error.get('code')})，请检查 Slack 插件及工作区权限")
            raise ValueError(f"{method} 失败 ({error.get('code')})，请检查 Codex 版本和登录状态")
        return response["result"]
    raise ValueError("Codex app-server 未返回结果，请检查 codex 版本和插件状态")


def _invoke(proc, directory, tool, arguments):
    _request(proc, 1, "initialize", {
        "clientInfo": {"name": "keqing", "version": "1.0"},
        "capabilities": {"experimentalApi": True},
    })
    _request(proc, None, "initialized", {})
    start = _request(proc, 2, "thread/start", {"ephemeral": True, "cwd": directory})
    response = _request(proc, 3, "mcpServer/tool/call", {
        "threadId": start["thread"]["id"], "server": SERVER,
        "tool": tool, "arguments": arguments,
    })
    # 工作区列表一般是 structuredContent，发送回执也可能是文本中的 JSON。
    result = response.get("structuredContent")
    if not isinstance(result, dict) or not result:
        text = next((part["text"] for part in response.get("content", [])
                     if part.get("type") == "text"), "")
        if response.get("isError") and "not connected" in text:
            raise ValueError(CONNECT)
        try:
            result = json.loads(text)
        except ValueError:
            result = {}
    if not isinstance(result, dict):
        raise ValueError("无法识别 Slack 插件返回的结果")
    if response.get("isError") or result.get("ok") is False or result.get("error"):
        code = result.get("error_code") or result.get("error")
        if code == "USER_NOT_LOGGED_IN" or "not connected" in str(result.get("error", "")):
            raise ValueError(CONNECT)
        # 不把可能含有消息正文的完整插件响应写入 hook 日志。
        if not isinstance(code, str) or not code.replace("_", "").isalnum():
            code = "请检查 Slack 连接和操作权限"
        raise ValueError(f"Slack 插件调用失败: {code}")
    return result


def helper_env():
    env = os.environ.copy()
    env.pop("KEQING_CODEX_TARGET", None)
    env.pop(LISTENER, None)
    env.pop("SLACK_USER_TOKEN", None)
    return env


def call(tool, arguments):
    # 从空目录启动，避免载入项目 MCP 配置。独立 stdio 连接不占用当前对话。
    env = helper_env()
    with tempfile.TemporaryDirectory(prefix="keqing-") as directory:
        with subprocess.Popen(["codex", "app-server", "--listen", "stdio://"],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, cwd=directory, env=env) as proc:
            timer = threading.Timer(TIMEOUT, proc.kill)
            timer.start()
            try:
                return _invoke(proc, directory, tool, arguments)
            except (BrokenPipeError, ValueError) as exc:
                if timer.finished.is_set():
                    raise ValueError("Slack 调用超时，请先检查 thread，避免重复发送") from exc
                raise
            finally:
                timer.cancel()
                proc.stdin.close()
                try:
                    proc.wait(timeout=1)
                except subprocess.TimeoutExpired:
                    proc.kill()


def check():
    result = call(WORKSPACES, {"limit": 1, "include_icon": False})
    if not result.get("ok") or not result.get("teams"):
        raise ValueError(CONNECT)


def send(channel, ts, text):
    text = slack_message(text)
    if len(text) > 3900:
        text = text[:3890] + "…（已截断）"
    result = call(SEND_MESSAGE, {
        "channel_id": channel, "thread_ts": ts, "message": text,
        "reply_broadcast": False, "unfurl_app_links": False,
    })
    return validate_receipt(result.get("message_link") or "", channel, ts)


def read_replies(channel, ts, after, owner=None):
    return collect_replies(channel, ts, after, owner, lambda args: call(READ_THREAD, args))


def handler(event):
    # 普通 Codex 会话直接返回空 JSON，不启动 Python，也不读取项目和凭据。
    script = shlex.quote(str(Path(__file__).resolve()))
    guard = LISTENER if event == "UserPromptSubmit" else "KEQING_CODEX_TARGET"
    command = (f'if [ -n "${{{guard}:-}}" ]; then '
               f'exec python3 -Es {script} hook; ' + "else echo '{}'; fi" + MARKER)
    # exec 结束时可能取消后台 hook，Stop 等待插件返回回执。
    return {"type": "command", "command": command, "timeout": TIMEOUT + 5,
            "async": event == "PermissionRequest"}


def configure(action, listening=False):
    """只管理带 Keqing 标记的 handler，保留其它事件、分组和文件元数据。"""
    path = HOOKS_FILE.resolve()
    if not path.exists() and action == "uninstall":
        return
    raw = path.read_text(encoding="utf-8") if path.exists() else "{}"
    if action == "uninstall" and MARKER not in raw:
        return
    data = json.loads(raw)
    if not isinstance(data, dict) or not isinstance(data.get("hooks", {}), dict):
        raise ValueError(f"{path} 需要是包含 hooks 的 JSON 对象")
    hooks = data.setdefault("hooks", {})
    changed = False
    for event in EVENTS:
        groups = hooks.get(event, [])
        if not isinstance(groups, list):
            raise ValueError(f"{path}: {event} 需要是数组")
        own = {"hooks": [handler(event)]}
        if action == "check":
            if event == "UserPromptSubmit" and not listening:
                continue  # 旧版的两个 hook 仍能单独发送通知。
            if own not in groups:
                raise ValueError(f"请先执行 ./init.sh --codex 安装或更新 {event} hook")
            continue

        kept = []
        for group in groups:
            if not isinstance(group, dict) or not isinstance(group.get("hooks"), list):
                raise ValueError(f"{path}: 无法识别 {event} 的 hooks 分组")
            others = [h for h in group["hooks"] if not (
                isinstance(h, dict) and h.get("type") == "command"
                and str(h.get("command", "")).endswith(MARKER))]
            if others or not group["hooks"]:
                kept.append(dict(group, hooks=others))
        if action == "install":
            kept.append(own)
        if groups != kept:
            changed = True
            if kept:
                hooks[event] = kept
            else:
                del hooks[event]
    if changed:
        if not hooks:
            del data["hooks"]
        if data:
            write_private(path, json.dumps(data, ensure_ascii=False, indent=2) + "\n")
        else:
            path.unlink()
    if action == "install":
        print(f"[Keqing] 已配置 {path} 中的 Stop、PermissionRequest 和 UserPromptSubmit")
    elif action == "uninstall" and changed:
        print(f"[Keqing] 已从 {path} 移除 Keqing hooks")


def update_turn(path, event, receipt=None):
    record_turn(path, event["session_id"], event["turn_id"], receipt, time.monotonic())


def queue_message(session, body):
    # 使用 UUID 精确定位已打开的会话。正文是一个参数，不经 shell 或终端按键。
    result = subprocess.run(["codex", "queue", "--thread", session, "--message=" + body],
                            env=helper_env(), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, timeout=TIMEOUT)
    if result.returncode:
        raise ValueError("codex queue 失败，请检查 CLI 版本及当前会话")


class SlackListener:
    def __init__(self, channel, ts, interval, path):
        self.channel, self.ts = channel, ts
        self.interval, self.path = interval, path
        self.owner = self.after = self.turn = None
        self.deadline = None

    def tick(self, running):
        if not self.path.exists():
            return
        state = json.loads(self.path.read_text())
        if not state.get("idle"):
            return
        if state["turn"] != self.turn:
            self.turn = state["turn"]
            self.deadline = state["stopped"] + self.interval
            self.after = self.after or state["after"]
        if self.deadline is None or time.monotonic() < self.deadline or not running():
            return
        self.deadline = time.monotonic() + self.interval
        self.owner, newest, body = read_replies(self.channel, self.ts, self.after, self.owner)
        # 查询期间用户可能手动开始了下一轮，或已退出终端。下次空闲再处理。
        if not running() or json.loads(self.path.read_text()) != state:
            return
        if body:
            try:
                queue_message(state["session"], body)
            except subprocess.TimeoutExpired:
                # 入队结果未知时不重复投递。
                self.after = newest
                self.deadline = None
                raise ValueError("入队超时，已暂停监听，请在终端核对本轮指令")
            self.deadline = None  # 等自动启动的这一轮再次 Stop。
        self.after = newest

    def run(self, proc, finished):
        # 每秒仅查看本地状态，只有计时到期时才启动 app-server。
        while not finished.wait(1):
            try:
                self.tick(lambda: not finished.is_set() and proc.poll() is None)
            except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
                print(f"[Keqing] Slack 监听异常，{exc}", file=sys.stderr)


def launch_listener(args, channel, ts, interval):
    with listener_lock(channel, ts), tempfile.TemporaryDirectory(prefix="keqing-") as tmp:
        path = Path(tmp) / "turn.json"
        listener = SlackListener(channel, ts, interval, path)
        print(f"[Keqing] Slack 监听已启用，首轮通知成功后每 {interval} 秒检查本人回复。"
              "请在 /hooks 中信任 UserPromptSubmit。", file=sys.stderr)
        env = os.environ.copy()
        env[LISTENER] = str(path)
        return run_interactive(["codex", *args], env, listener.run)


def launch(args):
    """在启动时固定 thread，后续修改项目文件不会改变已启动会话的目的地。"""
    directory = "."
    os.environ.pop(LISTENER, None)
    interval, args = listen_options(args, ("resume", "fork", "exec", "e", "review"))
    ask = sys.stdin.isatty() and sys.stdout.isatty() and not os.getenv("KEQING_NO_ASK")
    options = iter(args)
    for arg in options:
        if arg == "--":
            break
        if arg in ("--help", "-h", "-V", "--version"):
            os.execvp("codex", ["codex", *args])
        if arg in ("--remote", "--cloud", "agents") or arg.startswith("--remote="):
            raise ValueError("Keqing 仅支持本地 Codex 会话")
        if arg in ("-C", "--cd"):
            directory = next(options, ".")
        elif arg.startswith("--cd="):
            directory = arg.split("=", 1)[1]
        elif arg.startswith("-C") and len(arg) > 2:
            directory = arg[2:].lstrip("=")
        elif interval and arg in ("exec", "e", "review"):
            raise ValueError(f"{LISTEN_FLAG} 仅支持交互式 Codex 会话")
        elif arg in ("exec", "e", "review", "resume", "fork"):
            ask = False

    configure("check", listening=interval is not None)
    root, channel, ts = project(directory)
    host = os.getenv("KEQING_HOST") or socket.gethostname().split(".")[0]
    name = root.name or "codex"
    print(f"[Keqing] Codex · {root / TS_FILE} → {channel} / {ts}", file=sys.stderr)
    if ask:
        host = input(f"[Keqing] 主机名 [{host}]: ").strip() or host
        name = input(f"[Keqing] 会话名 [{name}]: ").strip() or name
    os.environ.update(KEQING_CODEX_TARGET=f"{channel}:{ts}", KEQING_HOST=host,
                      KEQING_CODEX_NAME=name)
    # 启动时确定发送范围，避免升级脚本后改变正在运行的会话。
    os.environ.setdefault("KEQING_CODEX_DETAILS", "reply")
    # 共享后台进程可能沿用另一个终端的环境，启用时使用独立进程。
    if "--no-daemon" not in args:
        args = ["--no-daemon", *args]
    if interval is not None:
        return launch_listener(args, channel, ts, interval)
    os.execvp("codex", ["codex", *args])


def message(event):
    name = event.get("hook_event_name")
    who = f"{os.getenv('KEQING_HOST', '')} · {os.getenv('KEQING_CODEX_NAME', '')}"
    details = os.getenv("KEQING_CODEX_DETAILS")
    if name == "Stop":
        text = f"✅ Codex · {who} 本轮结束"
        if details in ("reply", "1") and event.get("last_assistant_message"):
            text += "\n\n" + event["last_assistant_message"]
    elif name == "PermissionRequest":
        text = f"🔐 Codex · {who} 需要授权 {event.get('tool_name', '')}"
        if details == "1" and event.get("tool_input"):
            text += "\n" + json.dumps(event["tool_input"], ensure_ascii=False)
    else:
        return None
    return text


def hook():
    target = os.environ.get("KEQING_CODEX_TARGET")
    if target and not os.getenv("KEQING_DISABLE"):
        channel, ts = target.split(":")
        validate_target(channel, ts)
        event = json.load(sys.stdin)
        listener = os.getenv(LISTENER)
        text = message(event)
        link = send(channel, ts, text) if text else None
        if listener and event["hook_event_name"] in ("UserPromptSubmit", "Stop"):
            try:
                update_turn(Path(listener), event, link)
            except (OSError, ValueError, KeyError) as exc:
                return {"systemMessage": f"[Keqing] Slack 监听异常，{exc}"}
    return {}


def main(action, args):
    if action == "hook":
        # 通知失败只给用户提示，始终保留 Codex 自己的停止和审批流程。
        try:
            output = hook()
        except Exception as exc:
            output = {"systemMessage": f"[Keqing] Slack 通知失败: {exc}"}
        print(json.dumps(output))
    elif action in ("install", "uninstall"):
        configure(action)
    elif action == "launch":
        return launch(args)
    elif action in ("check", "test"):
        configure("check")
        root, channel, ts = project(args[0])
        print(f"[Keqing] {root / TS_FILE} → {channel} / {ts}")
        if action == "test":
            link = send(channel, ts, "✅ Codex 测试消息")
            print(f"[Keqing] 测试消息已发送 {link}")
        else:
            check()
            print(f"[Keqing] {HOOKS_FILE} 已配置，Slack 只读连接成功。请在 /hooks 中检查信任状态。")
    else:
        raise ValueError("请使用 ./init.sh --help 查看用法")


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1], sys.argv[2:]))
    except (OSError, ValueError, EOFError, IndexError) as exc:
        print(f"[Keqing] {exc}", file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        sys.exit(130)
