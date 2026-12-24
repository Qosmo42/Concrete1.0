"""EZ Windows MCP by mak1ShiMa. Everything that touches the PC: uv, the Windows-MCP server, Claude Desktop config, shortcuts, uninstall.

All data stays local. The access token is random and encrypted with Windows DPAPI (tied to your Windows login).
The server only listens on 127.0.0.1.
"""
import os, sys, json, glob, time, shutil, socket, ctypes, secrets, subprocess
from ctypes import wintypes as wt
from pathlib import Path

HOST, PORT = "127.0.0.1", 8000
URL = f"http://localhost:{PORT}/mcp/"
SERVER_NAME = "windows-mcp"
PRODUCT = "EZ Windows MCP"
APPDIR = Path(os.environ.get("APPDATA") or Path.home() / ".config") / "wmcp-easy"
LOGDIR = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share") / "wmcp-easy"
SECRETS, SETTINGS, PIDFILE = APPDIR / "secrets.bin", APPDIR / "settings.json", APPDIR / "server.pid"
LOG, EVENTS = LOGDIR / "server.log", LOGDIR / "launcher.log"  # server output / what the launcher did
NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)


# ---------- encrypted token (Windows DPAPI) ----------
class _Blob(ctypes.Structure):
    _fields_ = [("cbData", wt.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]


def _dpapi(data: bytes, encrypt: bool) -> bytes:
    if sys.platform != "win32":
        raise RuntimeError("The token is encrypted with Windows DPAPI, so this only runs on Windows.")
    crypt32, kernel32 = ctypes.windll.crypt32, ctypes.windll.kernel32
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    buf = ctypes.create_string_buffer(data, len(data))
    inb = _Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char)))
    out = _Blob()
    if encrypt:
        ok = crypt32.CryptProtectData(ctypes.byref(inb), "wmcp", None, None, None, 0, ctypes.byref(out))
    else:
        ok = crypt32.CryptUnprotectData(ctypes.byref(inb), None, None, None, None, 0, ctypes.byref(out))
    if not ok:
        raise ctypes.WinError()
    try:
        return ctypes.string_at(out.pbData, out.cbData)
    finally:
        kernel32.LocalFree(ctypes.cast(out.pbData, ctypes.c_void_p))


def load_token():
    try:
        return json.loads(_dpapi(SECRETS.read_bytes(), False).decode())["token"]
    except Exception:
        return None


def make_token(new=False):
    """Returns the saved token, creating (and encrypting) a random one if there is none."""
    tok = None if new else load_token()
    if not tok:
        tok = secrets.token_urlsafe(32)
        APPDIR.mkdir(parents=True, exist_ok=True)
        SECRETS.write_bytes(_dpapi(json.dumps({"token": tok}).encode(), True))
    return tok


def load_settings():
    try:
        return json.loads(SETTINGS.read_text(encoding="utf-8"))
    except Exception:
        return {}


def save_settings(d):
    APPDIR.mkdir(parents=True, exist_ok=True)
    SETTINGS.write_text(json.dumps(d, indent=2), encoding="utf-8")


# ---------- uv ----------
def find_uvx():
    home = Path.home()
    for c in (shutil.which("uvx"), home / ".local" / "bin" / "uvx.exe", home / ".cargo" / "bin" / "uvx.exe"):
        if c and Path(c).exists():
            return str(c)
    return None


def ensure_uv(log):
    uvx = find_uvx()
    if uvx:
        log(f"uv found: {uvx}")
        return uvx
    log("installing uv (the small Python tool runner from astral.sh)…")
    r = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
                        "irm https://astral.sh/uv/install.ps1 | iex"], capture_output=True, text=True,
                       creationflags=NOWIN, timeout=600)
    uvx = find_uvx()
    if not uvx:
        raise RuntimeError("uv install failed: " + (r.stderr or r.stdout)[-300:])
    log("uv installed.")
    return uvx


def prefetch(uvx, log):
    """Downloads Python 3.13+ (if needed) and the Windows-MCP package now, so the first start is fast."""
    log("downloading Windows-MCP (first time can take a minute or two)…")
    r = subprocess.run([uvx, "windows-mcp", "serve", "--help"], capture_output=True, text=True,
                       creationflags=NOWIN, timeout=900)
    if r.returncode != 0:
        raise RuntimeError("could not fetch windows-mcp: " + (r.stderr or r.stdout)[-300:])
    log("Windows-MCP is ready.")


# ---------- Claude Desktop ----------
def claude_config_paths():
    """Normal install and the Microsoft Store (MSIX) install keep the config in different places."""
    out = []
    appdata, local = os.environ.get("APPDATA"), os.environ.get("LOCALAPPDATA")
    if appdata and (Path(appdata) / "Claude").is_dir():
        out.append(Path(appdata) / "Claude" / "claude_desktop_config.json")
    if local:
        for d in glob.glob(str(Path(local) / "Packages" / "Claude_*" / "LocalCache" / "Roaming" / "Claude")):
            out.append(Path(d) / "claude_desktop_config.json")
    return out


def _read_json(p):
    if not p.exists() or not p.read_text(encoding="utf-8").strip():
        return {}
    return json.loads(p.read_text(encoding="utf-8"))  # raises on broken JSON: we never overwrite a file we can't read


def _write_json(p, data):
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    os.replace(tmp, p)


def _backup(p):
    if p.exists():
        b = p.with_name(p.name + time.strftime(".wmcp-backup-%Y%m%d-%H%M%S"))
        shutil.copy2(p, b)
        return b


def claude_entry(uvx):
    return {"command": uvx, "args": ["windows-mcp", "serve"], "env": {"ANONYMIZED_TELEMETRY": "false"}}


def add_claude_entry(path, uvx):
    data = _read_json(path)
    b = _backup(path)
    data.setdefault("mcpServers", {})[SERVER_NAME] = claude_entry(uvx)
    _write_json(path, data)
    return b


def remove_claude_entry(path):
    data = _read_json(path)
    if SERVER_NAME not in data.get("mcpServers", {}):
        return False
    _backup(path)
    del data["mcpServers"][SERVER_NAME]
    _write_json(path, data)
    return True


# ---------- the server for Nod ----------
def port_open():
    try:
        with socket.create_connection((HOST, PORT), timeout=1):
            return True
    except OSError:
        return False


def serve_args(uvx):
    return [uvx, "windows-mcp", "serve", "--transport", "streamable-http", "--host", HOST, "--port", str(PORT)]


def event(msg):
    """One line in launcher.log (under %LOCALAPPDATA%\\wmcp-easy, folder name kept from earlier builds) for every start/stop attempt."""
    try:
        LOGDIR.mkdir(parents=True, exist_ok=True)
        with open(EVENTS, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n")
    except Exception:
        pass


def tail(path, n=14):
    try:
        return "\n".join(Path(path).read_text(encoding="utf-8", errors="replace").splitlines()[-n:])
    except Exception:
        return "(no log yet)"


def run_server():
    """ez-windows-mcp.exe --serve --quiet: runs the server hidden until it ends. Token comes from the encrypted file."""
    if port_open():
        event("run_server: port already open, nothing to do")
        return
    tok, uvx = load_token(), find_uvx()
    if not tok or not uvx:
        event(f"run_server: cannot start (token={'yes' if tok else 'NO'}, uvx={uvx})")
        raise RuntimeError("Not set up yet. Run the installer again.")
    env = dict(os.environ, WINDOWS_MCP_AUTH_KEY=tok, ANONYMIZED_TELEMETRY="false")  # env, not command line: not visible in the process list
    LOGDIR.mkdir(parents=True, exist_ok=True)
    with open(LOG, "ab") as lg:
        lg.write(f"--- start {time.strftime('%Y-%m-%d %H:%M:%S')} ---\n".encode())
        lg.flush()
        p = subprocess.Popen(serve_args(uvx), env=env, stdout=lg, stderr=lg, creationflags=NOWIN)
        APPDIR.mkdir(parents=True, exist_ok=True)
        PIDFILE.write_text(str(p.pid))
        event(f"run_server: started pid {p.pid}")
        code = p.wait()
        event(f"run_server: server ended with exit code {code}")
    PIDFILE.unlink(missing_ok=True)


def start_server_detached():
    flags = NOWIN | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
    subprocess.Popen(self_command("--serve", "--quiet"), creationflags=flags)
    event("start_server_detached: launched")


def listening_pid():
    """PID that listens on our port (works even when the pid file is missing or stale)."""
    try:
        out = subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True, creationflags=NOWIN).stdout
        for line in out.splitlines():
            p = line.split()
            if len(p) >= 5 and p[3] == "LISTENING" and p[1].endswith(f":{PORT}"):
                return int(p[4])
    except Exception:
        pass
    return None


def stop_server():
    """Returns True if something was stopped."""
    pids = []
    try:
        pids.append(int(PIDFILE.read_text()))
    except Exception:
        pass
    lp = listening_pid()
    if lp and lp not in pids:
        pids.append(lp)
    for pid in pids:
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True, creationflags=NOWIN)
    PIDFILE.unlink(missing_ok=True)
    event(f"stop_server: pids {pids}")
    return bool(pids)


# ---------- shortcuts ----------
def self_command(*args):
    if getattr(sys, "frozen", False):
        return [str(APPDIR / EXE_NAME), *args]
    return [sys.executable.replace("python.exe", "pythonw.exe"), "-m", "wmcp", *args]


def install_self():
    """Copy the exe somewhere permanent so shortcuts keep working after the download is deleted."""
    if getattr(sys, "frozen", False):
        APPDIR.mkdir(parents=True, exist_ok=True)
        dst = APPDIR / EXE_NAME
        if Path(sys.executable).resolve() != dst.resolve():
            shutil.copy2(sys.executable, dst)
        (APPDIR / LEGACY_EXE).unlink(missing_ok=True)  # old name from earlier builds (the server was stopped before)


def _lnk(path, cmd, desc):
    ps = ("$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%s');$s.TargetPath='%s';$s.Arguments='%s';"
          "$s.Description='%s';$s.IconLocation='%s';$s.Save()") % (
        str(path).replace("'", "''"), cmd[0].replace("'", "''"), " ".join(cmd[1:]), desc, cmd[0].replace("'", "''"))
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, creationflags=NOWIN)


def desktop_dir():
    r = subprocess.run(["powershell", "-NoProfile", "-Command", "[Environment]::GetFolderPath('Desktop')"],
                       capture_output=True, text=True, creationflags=NOWIN)
    return Path(r.stdout.strip() or Path.home() / "Desktop")


def startup_lnk():
    return _startup_dir() / "EZ Windows MCP.lnk"


def _startup_dir():
    return Path(os.environ["APPDATA"]) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup"


LEGACY_DESKTOP = ["Start Windows-MCP server.lnk", "Stop Windows-MCP server.lnk", "Windows-MCP connection info.lnk"]  # names used by v0.1.0 test builds
LEGACY_EXE = "wmcp-easy.exe"
EXE_NAME = "ez-windows-mcp.exe"


def desktop_names():
    return ["EZ Windows MCP - Start.lnk", "EZ Windows MCP - Stop.lnk", "EZ Windows MCP - Connection info.lnk"] + LEGACY_DESKTOP


def make_shortcuts(autostart):
    d = desktop_dir()
    for n in LEGACY_DESKTOP:
        (d / n).unlink(missing_ok=True)
    (_startup_dir() / "Windows-MCP server.lnk").unlink(missing_ok=True)
    _lnk(d / "EZ Windows MCP - Start.lnk", self_command("--serve"), "Start the local Windows-MCP server for Nod")
    _lnk(d / "EZ Windows MCP - Stop.lnk", self_command("--stop"), "Stop the local Windows-MCP server")
    _lnk(d / "EZ Windows MCP - Connection info.lnk", self_command("--info"), "Show the URL and token to paste into Nod")
    if autostart:
        _lnk(startup_lnk(), self_command("--serve", "--quiet"), "Start Windows-MCP server at logon (EZ Windows MCP)")
    else:
        startup_lnk().unlink(missing_ok=True)


# ---------- uninstall ----------
def uninstall(log):
    stop_server(); log("server stopped.")
    for p in claude_config_paths():
        try:
            if remove_claude_entry(p):
                log(f"removed from Claude Desktop config ({p}); backup saved next to it.")
        except Exception as e:
            log(f"could not edit {p}: {e}")
    try:
        d = desktop_dir()
        for n in desktop_names():
            (d / n).unlink(missing_ok=True)
        startup_lnk().unlink(missing_ok=True)
        (_startup_dir() / "Windows-MCP server.lnk").unlink(missing_ok=True)
        log("shortcuts removed.")
    except Exception as e:
        log(f"shortcut cleanup: {e}")
    # the exe may be the running program itself: delete everything else now, the exe last (best effort)
    shutil.rmtree(LOGDIR, ignore_errors=True)
    for f in (SECRETS, SETTINGS, PIDFILE):
        f.unlink(missing_ok=True)
    mine = {(APPDIR / EXE_NAME).resolve(), (APPDIR / LEGACY_EXE).resolve()}
    if sys.platform == "win32" and getattr(sys, "frozen", False) and Path(sys.executable).resolve() in mine:
        subprocess.Popen(["cmd", "/c", f'ping 127.0.0.1 -n 3 >nul & rmdir /s /q "{APPDIR}"'], creationflags=NOWIN)
    else:
        shutil.rmtree(APPDIR, ignore_errors=True)
    log("encrypted token and settings deleted. uv and the Windows-MCP download stay on the PC (small, shared cache).")
