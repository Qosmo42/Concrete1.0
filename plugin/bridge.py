"""Antigravity stdio MCP and detached Codex app-server worker."""
import fcntl, json, os, queue, re, shutil, subprocess, sys, threading, time
from contextlib import contextmanager, suppress
from pathlib import Path
from tempfile import NamedTemporaryFile
from uuid import UUID

os.umask(0o077)
HOME = Path.home()
STATE_DIR = Path(os.environ.get("CODEX_BRIDGE_STATE_DIR", HOME / ".local/state/codex-bridge")).expanduser()
STATE = STATE_DIR / "state.json"
OUT = Path(os.environ.get("CODEX_BRIDGE_OUTPUT_DIR", STATE_DIR / "outputs")).expanduser()
TMP_DIR = Path(os.environ.get("CODEX_BRIDGE_TMP_DIR", HOME / ".codex/tmp")).expanduser()
MODEL = os.environ.get("CODEX_BRIDGE_MODEL", "gpt-6.3-astra").strip()
DEFAULT_EFFORT = os.environ.get("CODEX_BRIDGE_EFFORT", "max").strip() or "max"
EFFORTS = ("low", "medium", "high", "xhigh", "max", "ultra", "persistent")
CONNECTING = "正在连接 Codex"
CLIENT = dict(name="codex-bridge", version="1.0.0")
REVIEW = dict(approvalPolicy="on-request", approvalsReviewer="auto_review")
INSTRUCTIONS = """你是 Antigravity 协同的工程执行与独立审计搭档。遵守用户全局和项目 AGENTS.md 及安全规范。
目标工作区脏、有冲突或需 merge/rebase 时立即停止。不可逆或高风险写操作回执不明时禁止重试。不得输出 API Key、私钥等凭据。
先独立复审方案漏洞及前提矛盾，重大问题停下报告，小细节自行修正。严格按委托阶段执行，区分仅本地验证与获准提交发布验收，同一授权不重复确认。
严格遵循指定验证级别：UI、文案、观测脚本或一次性小改动严禁新增低价值 Mock 单测；核心业务与关键状态逻辑只补核心不变量的最小回归用例，
复用已有核心测试及真实数据结构或样本，不新建碎片 test_*.py，不堆砌复杂 Fake。上线优先轻量只读自检真实配置与状态加载、服务健康、日志无报错与只读接口。
大规模分析或批量实验优先将非敏感结构化数据和关键明细写入输出目录，在回复中报告路径与口径。"""
PEM = re.compile(r"(?is)-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----.*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|\Z)")
SECRET = re.compile(r"(?i)\bbearer\s+[\w./+~=-]+|\b(?:sk-|ghp_|github_pat_)[\w-]{8,}"
                    r"""|["']?\b(?:\w+_)?(?:api[_-]?key|secret[_-]?key|access[_-]?token|private[_-]?key|password)\b["']?\s*[:=]\s*["']?[^\s"'<>|,;\x80-\uffff]{6,}["']?""")
SERVER_REPLY = {
    "item/commandExecution/requestApproval": {"decision": "decline"},
    "item/fileChange/requestApproval": {"decision": "decline"},
    "item/permissions/requestApproval": {"permissions": {}, "scope": "turn"},
    "item/tool/requestUserInput": {"answers": {}},
    "mcpServer/elicitation/request": {"action": "decline", "content": None, "_meta": None},
    "item/tool/call": {"success": False, "contentItems": []},
}

def find_codex():
    env_bin = os.environ.get("CODEX_BRIDGE_BIN", "").strip()
    if env_bin:
        return str(Path(env_bin).expanduser())
    desktop = Path("/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex")
    if desktop.is_file() and os.access(desktop, os.X_OK):
        return str(desktop)
    search_path = os.pathsep.join(filter(None, [
        os.environ.get("PATH", ""),
        "/opt/homebrew/bin", "/usr/local/bin", str(HOME / ".local/bin"), "/usr/bin", "/bin",
    ]))
    found = shutil.which("codex", path=search_path)
    if found:
        return found
    raise FileNotFoundError("未找到 codex 可执行文件，请安装 Codex CLI 或设置 CODEX_BRIDGE_BIN")

def clean(text):
    return SECRET.sub("[已隐藏]", PEM.sub("[已隐藏]", text))

@contextmanager
def record(key, write=False):
    # Lock the directory since atomic replacement changes the state file's inode.
    STATE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(STATE.parent, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        data = json.loads(STATE.read_text()) if STATE.exists() else {}
        row = data.get(key, {})
        if row.get("status") == "running":
            try:
                os.kill(row["pid"], 0)
            except ProcessLookupError:
                row.update(status="failed", progress="worker 已退出，请核实原会话，勿重复执行。")
        yield row
        if write and row:
            data[key] = dict(row, updated_at=time.time())
            with NamedTemporaryFile("w", dir=STATE.parent, delete=False) as tmp:
                json.dump(data, tmp, ensure_ascii=False)
            os.replace(tmp.name, STATE)
    finally:
        os.close(fd)

def update(key, **changes):
    with record(key, True) as row:
        row.update(changes)

def launch(key, row, prompt, cwd=str(HOME), mode="write", effort=DEFAULT_EFFORT, title="", new_thread=False, thread_id=None):
    if not prompt.strip() or mode not in ("write", "readonly") or effort not in EFFORTS:
        raise ValueError("请检查 prompt、mode 和 effort")
    cwd = Path(cwd).expanduser().resolve(strict=True)
    if not cwd.is_dir() or type(new_thread) is not bool or (thread_id and new_thread):
        raise ValueError("请检查 cwd、new_thread 和 thread_id")
    tid = None if new_thread else row.get("thread_id")
    if thread_id:
        tid = str(UUID(thread_id))
    title = (row.get("title") if tid and tid == row.get("thread_id") else None) or title or prompt.strip().splitlines()[0][:60]
    title = clean(title)
    proc = subprocess.Popen([sys.executable, "-I", "-S", "-B", __file__, "worker"], start_new_session=True,
                            stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, text=True)
    threading.Thread(target=proc.wait, daemon=True).start()
    with proc.stdin:
        json.dump(dict(key=key, prompt=prompt, mode=mode, effort=effort), proc.stdin)
    row.clear()
    row.update(thread_id=tid, title=title, cwd=str(cwd), pid=proc.pid, status="running",
               turn_id=None, progress=CONNECTING, output_path=None)

def call(name, args, aborted=None):
    if name not in TOOLS or not isinstance(args, dict):
        raise ValueError("无效工具或参数")
    a = dict(args)
    session_key = a.pop("session_key", None)
    timeout_seconds = a.pop("timeout_seconds", 14400) if name == "wait" else 0
    if not isinstance(session_key, str) or not session_key.strip():
        raise ValueError("无效 session_key")
    if name == "wait" and (type(timeout_seconds) is not int or timeout_seconds < 0):
        raise ValueError("无效 timeout_seconds")
    if name != "run" and a:
        raise ValueError("包含未知参数")
    already_running = False
    with record(session_key, name in ("run", "cancel")) as row:
        if name == "run":
            if row.get("status") == "running":
                already_running = True
            else:
                launch(session_key, row, **a)
        elif name == "cancel" and row.get("status") == "running":
            row.update(cancel=True, progress="已请求中断，已完成的操作不会撤销")
    deadline = time.monotonic() + (0 if already_running else (15 if name == "run" else timeout_seconds))
    while row.get("status") == "running" and time.monotonic() < deadline:
        if aborted and aborted.is_set():
            break
        if name == "run" and row.get("thread_id") and row["progress"] != CONNECTING:
            break
        step = 0.05 if name == "run" else 0.5
        if aborted:
            if aborted.wait(step):
                break
        else:
            time.sleep(step)
        with record(session_key) as row:
            pass
    tid, path = row.get("thread_id"), row.get("output_path")
    summary = row.get("progress", "")
    if path:
        try:
            with open(path) as report:
                summary = report.read(4001)
        except FileNotFoundError:
            summary = "报告已移除，请查看原会话。"
        if len(summary) > 4000:
            summary = summary[:3960] + "\n（摘要已截断，请读取 output_path 获取全文）"
    res = dict(session_key=session_key, status=row.get("status", "not_found"), thread_id=tid,
               link=f"codex://threads/{tid}" if tid else None, progress=row.get("progress"), summary=summary, output_path=path)
    if already_running:
        res["already_running"] = True
        res["summary"] = "已有任务在运行，本次新 prompt 未提交，请先 wait 等待或 cancel 中断。"
    return res

def execute(proc, key, prompt, mode, effort):
    with record(key) as row:
        tid, title = row["thread_id"], row["title"]
    events, finals = queue.Queue(), []
    turn, failure = None, ""

    def read():
        try:
            for line in proc.stdout:
                events.put(line)
        finally:
            events.put(None)

    def send(**msg):
        print(json.dumps(msg, ensure_ascii=False), file=proc.stdin, flush=True)

    def rpc(method=None, **params):
        """Wait for a response, or for turn/completed when no method is given."""
        nonlocal failure
        if method:
            send(id=method, method=method, params=params)
        deadline = time.monotonic() + 90 if method else float("inf")
        stopping, check = False, 0
        while True:
            now = time.monotonic()
            if now > deadline:
                raise TimeoutError("Codex 回执超时，请检查原会话，勿重复执行。")
            if turn and not stopping and now >= check:
                check = now + 0.5
                with record(key) as current:
                    if current.get("cancel"):
                        send(id="stop", method="turn/interrupt", params=dict(threadId=tid, turnId=turn))
                        stopping, deadline = True, now + 30
            try:
                line = events.get(timeout=0.5)
            except queue.Empty:
                continue
            if line is None:
                raise RuntimeError("Codex 已退出，请核实原会话。")
            msg = json.loads(line)
            event, ident, p = msg.get("method"), msg.get("id"), msg.get("params") or {}
            if event and ident is not None:
                if event in SERVER_REPLY:
                    send(id=ident, result=SERVER_REPLY[event])
                else:
                    send(id=ident, error=dict(code=-32601, message="Unsupported client request"))
            elif ident == "title" and msg.get("error"):
                update(key, progress="设置标题失败，继续等待当前任务")
            elif msg.get("error"):
                raise RuntimeError(f"{ident}: {msg['error'].get('message')}")
            elif method and ident == method:
                return msg["result"]
            elif tid and p.get("threadId", tid) != tid:
                continue
            elif event == "model/rerouted" and MODEL and p.get("toModel") != MODEL:
                if turn:
                    send(id="stop", method="turn/interrupt", params=dict(threadId=tid, turnId=turn))
                raise RuntimeError("Codex 切换模型，已中止")
            elif event == "error" and not p.get("willRetry"):
                failure = (p.get("error") or {}).get("message") or ""
            elif event == "item/completed" and p["item"]["type"] == "agentMessage":
                item = p["item"]
                if item.get("phase") in ("final_answer", None):
                    finals.append(item["text"])
                else:
                    update(key, progress=clean(item["text"])[:1000])
            elif event == "turn/completed" and p["turn"]["id"] == turn:
                return p["turn"]

    threading.Thread(target=read, daemon=True).start()
    rpc("initialize", clientInfo=CLIENT, capabilities={"experimentalApi": True})
    send(method="initialized", params={})
    write = mode == "write"
    OUT.mkdir(mode=0o700, parents=True, exist_ok=True)
    TMP_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    config = dict(model_reasoning_effort=effort, sandbox_workspace_write=dict(
        writable_roots=[str(TMP_DIR), str(OUT)]))
    opts = dict(cwd=row["cwd"], config=config, **REVIEW,
                sandbox="workspace-write" if write else "read-only",
                developerInstructions=INSTRUCTIONS + f"\n输出目录：{OUT}" + ("" if write else "\n本轮严格只读，不做任何写入。"))
    if MODEL:
        opts.update(model=MODEL, allowProviderModelFallback=False)
    if tid:
        reply = rpc("thread/resume", threadId=tid, excludeTurns=True, **opts)
        if reply["thread"]["id"] != tid:
            raise RuntimeError("续接线程 ID 不符")
        latest = rpc("thread/turns/list", threadId=tid, limit=1, sortDirection="desc", itemsView="notLoaded")["data"]
        if latest and latest[0]["status"] == "inProgress":
            return dict(status="busy", progress="Codex 线程仍在执行，请稍后续接")
    else:
        reply = rpc("thread/start", ephemeral=False, multiAgentMode="explicitRequestOnly", **opts)
        tid = reply["thread"]["id"]
    if (MODEL and reply["model"] != MODEL) or reply["reasoningEffort"] != effort:
        raise RuntimeError(f"模型或推理档位不符: {reply.get('model')} / {reply.get('reasoningEffort')}")
    if reply["sandbox"]["type"] != ("workspaceWrite" if write else "readOnly") or any(reply[k] != v for k, v in REVIEW.items()):
        raise RuntimeError("沙箱或审批设置不符")
    action = "thread/resume" if row["thread_id"] else "thread/start"
    with record(key, True) as current:
        current.update(thread_id=tid, progress=f"{reply['model']} / {effort} · {action}")
        if current.get("cancel"):
            return dict(status="cancelled", progress="已在执行前取消")
    turn_opts = dict(threadId=tid, input=[dict(type="text", text=prompt)], effort=effort, **REVIEW)
    if MODEL:
        turn_opts["model"] = MODEL
    started = rpc("turn/start", **turn_opts)
    turn = started["turn"]["id"]
    update(key, turn_id=turn)
    if not row["thread_id"]:
        send(id="title", method="thread/name/set", params=dict(threadId=tid, name="AG · " + title))
    end = rpc()
    if end["status"] == "interrupted":
        return dict(status="cancelled", progress="已中断，已完成的操作不会撤销")
    if end["status"] != "completed":
        raise RuntimeError((end.get("error") or {}).get("message") or failure or "Codex 执行失败")
    messages = [i["text"] for i in end.get("items") or []
                if i["type"] == "agentMessage" and i.get("phase") in ("final_answer", None)]
    answer = "\n\n".join(messages or finals)
    if not answer:
        raise RuntimeError("未收到最终回复，请核实原会话")
    path = OUT / f"{tid}_{turn}.md"
    path.write_text(clean(answer))
    return dict(status="completed", progress="已完成", output_path=str(path))

def worker(key, **args):
    TMP_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    env = {k: os.environ[k] for k in ("HOME", "USER", "LOGNAME", "LANG", "SHELL", "SSH_AUTH_SOCK") if k in os.environ}
    for k in ("CODEX_BRIDGE_BIN", "CODEX_BRIDGE_MODEL", "CODEX_BRIDGE_EFFORT", "CODEX_BRIDGE_STATE_DIR", "CODEX_BRIDGE_OUTPUT_DIR", "CODEX_BRIDGE_TMP_DIR"):
        if k in os.environ:
            env[k] = os.environ[k]
    env.update(TMPDIR=str(TMP_DIR),
               PATH=os.pathsep.join(filter(None, [
                   "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin",
                   str(HOME / ".local/bin"), os.environ.get("PATH", ""),
               ])))
    try:
        proc = subprocess.Popen([find_codex(), "app-server", "--stdio"], cwd=HOME, stdin=subprocess.PIPE, env=env,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1)
        try:
            result = execute(proc, key, **args)
        finally:
            with suppress(BrokenPipeError):
                proc.stdin.close()
            try:
                proc.wait(10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
    except Exception as exc:
        result = dict(status="failed", progress=clean(str(exc))[:1000])
    update(key, **result)

STRING = {"type": "string"}
RUN = dict(prompt=STRING, cwd=dict(STRING, default=str(HOME)), title=STRING, thread_id=STRING,
           mode=dict(STRING, enum=["write", "readonly"], default="write"),
           effort=dict(STRING, enum=list(EFFORTS), default=DEFAULT_EFFORT),
           new_thread=dict(type="boolean", default=False))
TOOLS = {
    "run": ("启动或续接 Codex。已运行时返回同一任务。", RUN),
    "wait": ("等待当前任务完成，超时后可继续等待。", dict(timeout_seconds=dict(type="integer", minimum=0, default=14400))),
    "status": ("查看会话、进度、摘要与全文路径。", {}),
    "cancel": ("请求中断当前任务，不撤销已完成操作。", {}),
}

def tools():
    for name, (description, fields) in TOOLS.items():
        props = dict(session_key=dict(STRING, description="Antigravity Conversation ID"), **fields)
        schema = dict(type="object", properties=props, required=["session_key", "prompt"] if name == "run" else ["session_key"],
                      additionalProperties=False)
        yield dict(name=name, description=description, inputSchema=schema)

def mcp():
    STATE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    lock, pending = threading.Lock(), {}
    def reply(i, **body):
        with lock:
            print(json.dumps(dict(jsonrpc="2.0", id=i, **body), ensure_ascii=False), flush=True)
    def invoke(i, params, aborted):
        try:
            text = json.dumps(call(params["name"], params.get("arguments") or {}, aborted), ensure_ascii=False)
            result = dict(content=[dict(type="text", text=text)])
        except Exception as exc:
            result = dict(isError=True, content=[dict(type="text", text=clean(str(exc))[:1000])])
        finally:
            with lock:
                pending.pop(i, None)
        if not aborted.is_set():
            reply(i, result=result)

    for line in sys.stdin:
        try:
            msg = json.loads(line)
            method, p = msg.get("method"), msg.get("params") or {}
            if method == "notifications/cancelled":
                with lock:
                    ev = pending.get(p.get("requestId"))
                if ev:
                    ev.set()
                continue
            if "id" not in msg:
                continue
            i = msg["id"]
            if method == "initialize":
                reply(i, result=dict(protocolVersion=p["protocolVersion"], serverInfo=CLIENT, capabilities={"tools": {}}))
            elif method == "tools/list":
                reply(i, result=dict(tools=list(tools())))
            elif method == "tools/call":
                ev = threading.Event()
                with lock:
                    pending[i] = ev
                threading.Thread(target=invoke, args=(i, p, ev), daemon=True).start()
            elif method == "ping":
                reply(i, result={})
            else:
                reply(i, error=dict(code=-32601, message="Method not found"))
        except (ValueError, KeyError, TypeError):
            reply(None, error=dict(code=-32700, message="Invalid JSON-RPC"))

if __name__ == "__main__":
    if sys.argv[1] == "mcp":
        mcp()
    elif sys.argv[1] == "worker":
        worker(**json.load(sys.stdin))
