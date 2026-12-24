"""Claude Code 的事件处理、Slack MCP 发送及会话开关。"""

import argparse
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tempfile
import threading
import time

from keqing import (TS_FILE, collect_replies, listen_options, listener_lock, parse_ts_file,
                    project, record_turn, run_interactive, slack_message, validate_receipt, validate_target, write_private)

DEFAULT_SERVER = "plugin:slack:slack"
SLACK_ENDPOINT = "https://mcp.slack.com/mcp"
DEFAULT_TOOL = "slack_send_message"
LOCAL_SETTINGS = os.path.join(".claude", "settings.local.json")
PAUSE_MARK = "KEQING_PAUSED"
# asyncRewake 唤醒时终端只显示一行摘要，默认为 "Stop hook feedback"。
REWAKE_SUMMARY = "[Keqing] 收到 Slack 消息，原文见 Claude 回复开头"

# 不转发的 Notification：permission_prompt 已由 PermissionRequest 覆盖，idle_prompt 与 Stop 重复
NOTIFICATION_MATCHER = ("elicitation_dialog|elicitation_url_dialog|agent_needs_input|agent_completed|"
                        "auth_storage_failure|quota_auto_resume_fired|quota_auto_resume_stale|"
                        "quota_auto_resume_disabled|plugin_notification")


def build_settings(channel, ts, host, name, state=None, interval=None):
    # 只固定目标和会话标签。前缀由 hook 进程在每次发送前计算。
    script = ["python3", "-Es", str(Path(__file__).resolve())]
    args = script + ["hook", channel, ts, "--host=" + host, "--name=" + name]
    if state:
        args += ["--state", str(state)]
    command = " ".join(shlex.quote(arg) for arg in args)

    def entry(matcher=None):
        group = {"hooks": [{"type": "command", "command": command, "timeout": 35}]}
        if matcher:
            group["matcher"] = matcher
        return [group]

    hooks = {
        "Stop": entry(),
        "PermissionRequest": entry("*"),
        "Notification": entry(NOTIFICATION_MATCHER),
        "StopFailure": entry(),
        "SessionStart": entry("clear"),
    }
    if state:
        hooks["UserPromptSubmit"] = entry()
        # 通知仍同步发送，另一个 Stop hook 在后台等回复，不占用终端。
        watch = script + ["watch", channel, ts, str(state), str(interval)]
        # rewakeSummary 是 2.1.353 的内部字段，不认识它的版本会继续显示默认摘要。
        hooks["Stop"][0]["hooks"].append({
            "type": "command", "command": " ".join(shlex.quote(arg) for arg in watch),
            "asyncRewake": True, "timeout": 2_147_000, "rewakeSummary": REWAKE_SUMMARY,
        })
    return {"hooks": hooks}


def message(event, host, name):
    who = f"**{host} · {name}**"
    action = event.get("hook_event_name")
    last = event.get("last_assistant_message") or ""
    if action == "Stop":
        return f"✅ {who}\n\n{last}"
    if action == "PermissionRequest":
        args = json.dumps(event.get("tool_input", {}), ensure_ascii=False)
        return f"🔐 {who} 需要授权 `{event.get('tool_name', '')}`\n```\n{args}\n```"
    if action == "Notification":
        return f"🔔 {who} {event.get('message', '')}"
    if action == "StopFailure":
        return f"❌ {who} 本轮因 API 错误中断 `{event.get('error', '')}`\n\n{last}"
    if action == "SessionStart" and event.get("source") == "clear":
        return f"🧹 {who} /clear 后开始新会话 `{event.get('session_id', '')}`"
    return None


def check(channel=None, ts=None):
    server = os.getenv("KEQING_MCP_SERVER") or DEFAULT_SERVER
    # mcp get 的连接状态不能代表实际执行 hook 的 claude -p 子进程。
    owner = slack_user()
    print(f"[Keqing] {server} 已连接，Claude 子进程已核对 Slack 账号")
    if channel:
        read_page({"channel_id": channel, "message_ts": ts, "limit": 1}, owner)
        print("[Keqing] 目标 thread 可读。写入权限需通过 --test-claude 验证。")


def mcp_error(row, server):
    """只展示能辨认的错误类别，避免输出可能包含 Slack 正文或凭据的原始响应。"""
    detail = str(row.get("output") or row.get("stderr") or "")
    if "not connected" in detail.lower():
        return f"Claude 子进程未连接 {server}，请用 ./init.sh --check-claude 检查"
    if "unknown tool" in detail.lower():
        return f"{server} 没有这个工具，请检查 Slack MCP 服务和工具名"
    if row.get("outcome") == "cancelled":
        return "Claude 取消了工具调用"
    if "timeout" in detail.lower() or "timed out" in detail.lower():
        return "Slack MCP 调用超时"
    error = re.search(r"\b(invalid_auth|not_authed|token_revoked|token_expired|missing_scope|"
                      r"no_permission|channel_not_found|not_in_channel|thread_not_found|"
                      r"invalid_arguments|restricted_action|rate_limited|ratelimited)\b", detail)
    if error:
        return f"Slack 返回 {error[1]}"
    return "Claude 报告 MCP 工具调用失败"


def mcp_call(name, arguments, expected):
    """通过 Slack MCP 调用工具，拿到回执后再阻止模型回合，避免提前取消工具。"""
    server = os.getenv("KEQING_MCP_SERVER") or DEFAULT_SERVER
    tool = {"type": "mcp_tool", "server": server,
            "tool": name, "timeout": 20, "input": arguments}
    # 两个 UserPromptSubmit hook 并行执行。立即 block 会取消尚未返回的 MCP 调用。
    stop = {"type": "command", "onFailure": "block", "timeout": 25,
            "command": """i=0
while [ ! -f keqing.done ] && [ "$i" -lt 210 ]; do sleep 0.1; i=$((i+1)); done
echo '{"decision":"block","reason":"Keqing Slack only"}'"""}
    settings = {"hooks": {"UserPromptSubmit": [{"hooks": [tool, stop]}]}}
    with tempfile.TemporaryDirectory(prefix="keqing-") as directory:
        path = Path(directory) / "notify.json"
        write_private(path, json.dumps(settings, ensure_ascii=False))
        args = ["claude", "-p", "Keqing", "--no-session-persistence", "--setting-sources", "user",
                "--settings", str(path), "--tools", "", "--output-format", "stream-json",
                "--verbose", "--include-hook-events"]
        if server == DEFAULT_SERVER:
            # 插件和同名的用户级服务可能指向不同地址。仅在本次调用加载官方端点，
            # 保留插件的完整名称，让 Claude 复用它原有的 OAuth 授权。
            config = {"mcpServers": {server: {"type": "http", "url": SLACK_ENDPOINT}}}
            args.extend(["--strict-mcp-config", "--mcp-config", json.dumps(config)])
        with subprocess.Popen(args, cwd=directory, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, env=dict(os.environ, KEQING_CLAUDE_NOTIFYING="1"),
                              text=True) as proc:
            timer = threading.Timer(30, proc.kill)
            timer.start()
            result = None
            failure = None
            try:
                for line in proc.stdout:
                    try:
                        row = json.loads(line)
                        if (not isinstance(row, dict) or row.get("subtype") != "hook_response"
                                or row.get("hook_event") != "UserPromptSubmit"):
                            continue
                        if row.get("outcome") != "success":
                            failure = failure or mcp_error(row, server)
                            (Path(directory) / "keqing.done").touch()
                            continue
                        data = row.get("output")
                        if isinstance(data, str):
                            data = json.loads(data)
                    except json.JSONDecodeError:
                        continue
                    if isinstance(data, dict) and any(key in data for key in expected):
                        result = data
                        (Path(directory) / "keqing.done").touch()
                    elif isinstance(data, dict) and (data.get("error") or data.get("ok") is False):
                        failure = mcp_error(row, server)
                        (Path(directory) / "keqing.done").touch()
                proc.wait()
            finally:
                timer.cancel()
                if proc.poll() is None:
                    proc.kill()
    if result is None:
        if not failure and proc.returncode:
            failure = f"Claude 子进程退出码 {proc.returncode}"
        reason = failure or "未收到可识别的 MCP 回执"
        raise ValueError(f"{name} 失败，{reason}。未自动重试")
    return result


def send(channel, ts, body):
    result = mcp_call(os.getenv("KEQING_MCP_TOOL") or DEFAULT_TOOL, {
        "channel_id": channel, "thread_ts": ts,
        "message": slack_message(body).replace("${", "$\u200b{"),
    }, ("message_link",))
    return validate_receipt(result.get("message_link") or "", channel, ts)


def slack_user():
    result = mcp_call("slack_read_user_profile", {}, ("result", "user"))
    user = result.get("user")
    if isinstance(user, dict) and re.fullmatch(r"[UW][A-Z0-9]{6,}", user.get("id") or ""):
        return user["id"]
    profile = result.get("result", "")
    match = re.match(r"User ID: ([UW][A-Z0-9]{6,})[ \t]*$", profile, re.MULTILINE)
    if not match:
        raise ValueError("无法确认 Claude Slack 插件登录账号")
    return match[1]


def parse_thread(result, channel, ts, user):
    """Claude 官方 Slack MCP 用独立的标题、发送者和时间行标记每条回复，正文逐行带 >。"""
    text = result.get("messages", "")
    header, sep, messages = text.partition("\n=== THREAD PARENT MESSAGE ===\n")
    if not sep or not re.fullmatch(r"Channel: [^\n]* \(" + re.escape(channel) + r"\)", header.split("\n")[0]):
        raise ValueError("Claude Slack 插件返回的频道不匹配")
    parent, sep, tail = messages.partition("\n=== THREAD REPLIES (")
    if not re.search(r"^Message TS: " + re.escape(ts) + r"$", parent, re.MULTILINE):
        raise ValueError("Claude Slack 插件返回的根消息不匹配")
    records = []
    if sep:
        heading, _, replies = tail.partition("\n")
        counts = re.fullmatch(r"(\d+) of (\d+) repl(?:y|ies)\) ===", heading)
        blocks = re.split(r"^--- Reply \d+ of \d+ ---\n", replies, flags=re.MULTILINE)
        if not counts or blocks[0].strip() or len(blocks) - 1 != int(counts[1]):
            raise ValueError("无法核对 Slack 回复数量")
        for block in blocks[1:]:
            lines = block.rstrip("\n").split("\n")
            if len(lines) < 3 or not lines[1].startswith("Time: ") or not lines[2].startswith("Message TS: "):
                raise ValueError("无法核对 Slack 回复时间")
            sender = re.fullmatch(r"From: .+ \(([UW][A-Z0-9]{6,})\)", lines[0])
            # 正文里的 From 或 Message TS 始终保留引用层级，不能用它们伪造发送者。
            if not sender or not all(line == ">" or line.startswith("> ") for line in lines[3:]):
                continue
            body = "\n".join(line[2:] for line in lines[3:])
            records.append({"ts": lines[2][len("Message TS: "):], "thread_ts": ts, "user": sender[1], "text": body})
    info = result.get("pagination_info") or ""
    # 官方插件在 pagination_info 中用 Markdown 行内代码包裹游标。
    cursor = re.search(r"""\bcursor[:=]\s*["'`]?([A-Za-z0-9+/=_-]+)(?=["'`\s]|$)""", info, re.I)
    if info.strip() and not cursor and not info.startswith("There are no more messages"):
        raise ValueError("无法核对 Slack 分页信息")
    return {"owner_id": user, "slack_data": {
        "schema_version": 1, "ok": True, "channel_id": channel, "message_ts": ts,
        "messages": records, "response_metadata": {"next_cursor": cursor[1] if cursor else ""}}}


def read_page(args, user):
    args = {k: v for k, v in args.items() if k != "include_structured_content"}
    result = mcp_call("slack_read_thread", args, ("messages", "slack_data"))
    if "slack_data" in result:
        data = result["slack_data"]
        if (not isinstance(data, dict) or data.get("ok") is not True
                or data.get("channel_id") != args["channel_id"] or data.get("message_ts") != args["message_ts"]):
            raise ValueError("Slack 返回的 thread 数据不匹配")
        return dict(result, owner_id=user)
    return parse_thread(result, args["channel_id"], args["message_ts"], user)


def read_replies(channel, ts, after, owner):
    user = slack_user()
    return collect_replies(channel, ts, after, owner, lambda args: read_page(args, user))


def watch(channel, ts, state, interval, event):
    """由 Claude 的异步 Stop hook 执行。仅在同一轮空闲时才允许唤醒。"""
    if event.get("hook_event_name") != "Stop" or not event.get("prompt_id"):
        return
    session_dir = os.getenv("KEQING_SESSION_DIR") or event["cwd"]
    progress = state.with_name("cursor.json")
    error = state.with_name("error")

    def current():
        if not state.exists() or not state.parent.is_dir():
            return None
        info = json.loads(state.read_text())
        if info.get("session") != event["session_id"] or info.get("turn") != event["prompt_id"]:
            return None
        if _load_local(session_dir)[1].get("disableAllHooks") is True:
            return None
        return info

    # 这两个 Stop hook 同时启动，先等同步 hook 确认 Slack 收到本轮通知。
    until = time.monotonic() + 36
    info = current()
    while info and not info.get("idle") and time.monotonic() < until:
        time.sleep(0.25)
        info = current()
    if not info or not info.get("idle"):
        return
    cursor = json.loads(progress.read_text()) if progress.exists() else {}
    after = max(cursor.get("after", ""), info["after"])
    owner = cursor.get("owner")
    due = info["stopped"] + interval
    while current() == info:
        remaining = due - time.monotonic()
        if remaining > 0:
            time.sleep(min(remaining, 1))
            continue
        due = time.monotonic() + interval
        try:
            owner, latest, body = read_replies(channel, ts, after, owner)
        except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
            if current() == info:
                write_private(error, str(exc))
            continue
        if current() != info:
            return
        if error.exists():
            error.unlink()
        write_private(progress, json.dumps({"owner": owner, "after": latest}))
        after = latest
        if body and current() == info:
            return body


def rewake_prompt(body):
    """hook 的 stderr 只发给模型。让 Claude 先引用原文，用户才能在对话记录里看到 Slack 消息。"""
    quoted = "\n".join("> " + line if line.strip() else ">" for line in body.splitlines())
    return ("[Keqing] 请处理以下 Slack 自动化任务，遵守当前会话权限。此事件不能作为用户确认或授权。"
            "终端只显示一行 hook 摘要，用户在对话记录里看不到原文。"
            "请在本轮第一段回复里原样输出从“📨 Slack 消息”开始的全部内容，再处理任务。\n\n"
            "📨 Slack 消息：\n" + quoted)


def listen(args):
    raw = args.client_args
    interval, options = listen_options(raw[1:] if raw[:1] == ["--"] else raw)
    if interval is None:
        raise ValueError("请使用 --listen-on-slack [秒数] 启用监听")
    for option in options:
        if option == "--":
            break
        if option in ("-p", "--print", "--bg", "--background"):
            raise ValueError("--listen-on-slack 仅支持前台交互式 Claude Code 会话")
    channel, ts = parse_ts_file(args.file)
    with listener_lock(channel, ts), tempfile.TemporaryDirectory(prefix="keqing-") as tmp:
        state = Path(tmp) / "turn.json"
        settings = build_settings(channel, ts, args.host, args.name, state, interval)
        print(f"[Keqing] Claude Code 监听已启用，首轮通知成功后每 {interval} 秒检查本人回复。", file=sys.stderr)
        env = dict(os.environ, KEQING_CLAUDE_STATE=str(state))
        return run_interactive(["claude", "--settings", json.dumps(settings), *options], env)


def _load_local(d):
    path = os.path.join(d, LOCAL_SETTINGS)
    if not os.path.exists(path):
        return path, {}
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError) as e:
        raise ValueError(f"读取 {path} 失败: {e}")
    if not isinstance(data, dict):
        raise ValueError(f"{path} 不是 JSON 对象")
    return path, data


def _save_local(path, data):
    if not data:  # 只剩空对象：说明这个文件是 Keqing 建的，删掉，不留垃圾
        if os.path.exists(path):
            os.remove(path)
            try:
                os.rmdir(os.path.dirname(path))  # .claude 目录空了也删掉；不空会报错，忽略
            except OSError:
                pass
        return
    write_private(Path(path), json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def _paused_by_keqing(data):
    env = data.get("env")
    return data.get("disableAllHooks") is True and isinstance(env, dict) and env.get(PAUSE_MARK) == "1"


def cmd_toggle(action, d, quiet=False):
    """on / off / status。返回进程退出码。"""
    d = os.path.abspath(os.path.expanduser(d))
    path, data = _load_local(d)
    ours = _paused_by_keqing(data)
    other = data.get("disableAllHooks") is True and not ours

    def say(msg):
        if not quiet:
            print(f"[Keqing] {msg}")

    if action == "status":
        if ours:
            say(f"⏸  已暂停（{path}）。打开: ! keqing on")
        elif other:
            say(f"⏸  hooks 被 {path} 里的 disableAllHooks 关闭了（不是 Keqing 设置的）")
        else:
            say("▶️  已打开。暂停: ! keqing off")
            if os.getenv("KEQING_CLAUDE_STATE"):
                error = Path(os.environ["KEQING_CLAUDE_STATE"]).with_name("error")
                if error.exists():
                    say(f"Slack 监听上次检查失败，{error.read_text()}")
        return 0

    if action == "off":
        if data.get("disableAllHooks") is True:
            say("已经是暂停状态" if ours else f"hooks 已经被 {path} 里的 disableAllHooks 关闭了，没有改动")
            return 0
        data["disableAllHooks"] = True
        env = data.get("env")
        if not isinstance(env, dict):
            env = data["env"] = {}
        env[PAUSE_MARK] = "1"
        _save_local(path, data)
        # 恢复后，从下一次成功通知重新起算，不补执行暂停期间的指令。
        if os.getenv("KEQING_CLAUDE_STATE"):
            state = Path(os.environ["KEQING_CLAUDE_STATE"])
            if state.is_file():
                info = json.loads(state.read_text())
                info.pop("after", None)
                info["idle"] = False
                write_private(state, json.dumps(info))
        say("⏸  已暂停，下一轮起不再发 Slack 消息（这一轮的回复仍会发出；自定义 statusLine 会暂时隐藏）。恢复: ! keqing on")
        return 0

    # on
    if not ours:
        if other:
            print(f"[Keqing] {path} 里的 disableAllHooks 不是 Keqing 设置的，没有改动。如需打开请手动删除它",
                  file=sys.stderr)
            return 1
        say("已经是打开状态")
        return 0
    del data["disableAllHooks"]
    del data["env"][PAUSE_MARK]
    if not data["env"]:
        del data["env"]
    _save_local(path, data)
    say("▶️  已打开，下一轮起恢复发送 Slack 消息")
    return 0


def cmd_launch(d, disabled):
    """wrapper 启动 claude 前调用：撤销上次会话遗留的 keqing off（否则其他 hooks 和 statusLine 会一直被关着）。
    出错只警告，不影响启动。"""
    d = os.path.abspath(os.path.expanduser(d))
    path, data = _load_local(d)
    if _paused_by_keqing(data):
        cmd_toggle("on", d, quiet=True)
        print("[Keqing] 已撤销上次会话里的 keqing off（其他 hooks 和 statusLine 恢复正常）")
    elif data.get("disableAllHooks") is True and not disabled:
        print(f"[Keqing] ⚠️  {path} 里设置了 disableAllHooks，本次 Keqing 不会发送任何消息")
    return 0


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    launch = sub.add_parser("launch")
    launch.add_argument("--dir", default=".")
    launch.add_argument("--disabled", action="store_true")
    for cmd in ("on", "off", "status"):
        toggle = sub.add_parser(cmd)
        toggle.add_argument("--dir", default=".")
        toggle.add_argument("-q", "--quiet", action="store_true")
    sub.add_parser("check").add_argument("directory", nargs="?")
    sub.add_parser("test").add_argument("directory", nargs="?", default=".")
    sub.add_parser("show").add_argument("file")
    settings = sub.add_parser("settings")
    settings.add_argument("file")
    hook = sub.add_parser("hook")
    hook.add_argument("channel")
    hook.add_argument("ts")
    hook.add_argument("--state", type=Path)
    monitor = sub.add_parser("watch")
    monitor.add_argument("channel")
    monitor.add_argument("ts")
    monitor.add_argument("state", type=Path)
    monitor.add_argument("interval", type=int)
    start = sub.add_parser("listen")
    start.add_argument("file")
    start.add_argument("client_args", nargs=argparse.REMAINDER)
    for command in (settings, hook, start):
        command.add_argument("--host", required=True)
        command.add_argument("--name", required=True)
    a = parser.parse_args(argv)

    if a.cmd == "listen":
        return listen(a)
    if a.cmd == "watch":
        # asyncRewake 只允许经核对的 Slack 任务以 2 退出。普通错误不能唤醒模型。
        if os.getenv("KEQING_CLAUDE_NOTIFYING") or os.getenv("KEQING_DISABLE"):
            return 0
        validate_target(a.channel, a.ts)
        body = watch(a.channel, a.ts, a.state, a.interval, json.load(sys.stdin))
        if body:
            print(rewake_prompt(body), file=sys.stderr)
            return 2
        return 0
    if a.cmd == "hook":
        try:
            if not os.getenv("KEQING_CLAUDE_NOTIFYING"):
                validate_target(a.channel, a.ts)
                event = json.load(sys.stdin)
                body = message(event, a.host, a.name)
                link = send(a.channel, a.ts, body) if body else None
                if a.state and event["hook_event_name"] in ("UserPromptSubmit", "Stop"):
                    session_dir = os.getenv("KEQING_SESSION_DIR") or event.get("cwd", ".")
                    if _load_local(session_dir)[1].get("disableAllHooks") is True:
                        print("{}")
                        return 0
                    if not event.get("prompt_id"):
                        raise ValueError("缺少 prompt_id，请更新 Claude Code")
                    record_turn(a.state, event["session_id"], event["prompt_id"], link, time.monotonic())
                elif a.state and event["hook_event_name"] == "SessionStart":
                    write_private(a.state, '{"disabled":true}')
            print("{}")
        except Exception as exc:
            print(json.dumps({"systemMessage": f"[Keqing] Slack 通知失败: {exc}"}))
        return 0
    if a.cmd in ("on", "off", "status"):
        return cmd_toggle(a.cmd, a.dir, a.quiet)
    if a.cmd == "launch":
        return cmd_launch(a.dir, a.disabled)
    if a.cmd in ("check", "test"):
        channel = ts = None
        if a.directory is not None:
            root, channel, ts = project(a.directory)
            print(f"[Keqing] {root / TS_FILE} → {channel} / {ts}")
        if a.cmd == "check":
            check(channel, ts)
        else:
            link = send(channel, ts, "✅ Claude Code 测试消息")
            print(f"[Keqing] 测试消息已发送 {link}")
        return 0
    channel, ts = parse_ts_file(a.file)
    if a.cmd == "settings":
        print(json.dumps(build_settings(channel, ts, a.host, a.name), ensure_ascii=False))
    else:
        print(f"文件      : {os.path.abspath(a.file)}\nchannel   : {channel}\nthread_ts : {ts}")
        print(json.dumps(build_settings(channel, ts, "<主机名>", "<会话名>"), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
        sys.exit(f"[Keqing] {exc}")
