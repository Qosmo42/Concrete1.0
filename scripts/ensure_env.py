#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""软著全流程 · 环境自检与自动安装（ensure_env.py）

只用 Python 标准库启动，缺什么装什么：
  - Python 包：python-docx、pypdf、pymupdf（后两者用于页数/行数/合并 PDF）
  - 分页/导出后端：Microsoft Word（有则优先用）或 LibreOffice（没有 Word 时自动安装）
  - OfficeCLI（可选，OpenXML 结构校验）：缺失时尝试官方安装脚本
  - Node.js 20+ 与 npm（开发阶段用）：缺失时尝试 winget / brew / apt 安装
  - 截图浏览器：优先系统 Edge / Chrome；都没有时尝试 npm 安装 playwright + chromium
  - 截图库 playwright-core：各项目在开发阶段 npm i -D playwright-core（见 02-development.md）

用法：
  python ensure_env.py                # 检查并安装缺失项（非交互）
  python ensure_env.py --check-only   # 只报告，不安装
  python ensure_env.py --skip-heavy   # 不安装 Node / LibreOffice / OfficeCLI / 浏览器
  python ensure_env.py --json         # 机器可读输出
退出码：0 表示全部必需项就绪；1 表示仍有缺失（会列出原因与手动安装提示）。
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import platform
import re
import shutil
import subprocess
import sys
from pathlib import Path

for stream in (sys.stdout, sys.stderr):
    try:
        stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

IS_WIN = os.name == "nt"
IS_MAC = sys.platform == "darwin"
IS_LINUX = sys.platform.startswith("linux")

PY_PACKAGES = [
    ("python-docx", "docx", "生成 DOCX 正文、表格、页眉"),
    ("pypdf", "pypdf", "合并/读取 PDF 页数"),
    ("pymupdf", "fitz", "LibreOffice 后端统计 PDF 文本行数"),
]


def which(name: str) -> str | None:
    return shutil.which(name)


def run(cmd: list[str], timeout: int = 900, quiet: bool = False) -> tuple[int, str]:
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
        text = (proc.stdout or "") + (proc.stderr or "")
        if not quiet and text.strip():
            tail = text.strip().splitlines()[-3:]
            print("    " + " | ".join(t.strip()[:160] for t in tail))
        return proc.returncode, text
    except FileNotFoundError:
        return 127, "command not found: " + cmd[0]
    except subprocess.TimeoutExpired:
        return 124, "timeout: " + " ".join(cmd[:4])
    except Exception as exc:  # noqa: BLE001
        return 1, str(exc)


def has_pip() -> bool:
    code, _ = run([sys.executable, "-m", "pip", "--version"], timeout=60, quiet=True)
    return code == 0


def pip_install(names: list[str]) -> bool:
    """依次尝试：默认源 → 清华镜像；失败再试 --user / --break-system-packages。"""
    attempts = [
        [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "--no-input", *names],
        [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "--no-input", "-i", "https://pypi.tuna.tsinghua.edu.cn/simple", *names],
        [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "--no-input", "--user", *names],
        [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "--no-input", "--user", "--break-system-packages", *names],
    ]
    for cmd in attempts:
        print("    $ " + " ".join(cmd[-min(len(cmd), 6):] if "--user" not in cmd else cmd[-4:]))
        code, _ = run(cmd, timeout=900)
        if code == 0:
            return True
    return False


def check_python_packages(state: dict, check_only: bool) -> None:
    missing = [pkg for pkg, mod, _ in PY_PACKAGES if importlib.util.find_spec(mod) is None]
    if not missing:
        state["python_packages"] = {"status": "ok", "detail": "python-docx / pypdf / PyMuPDF 已安装"}
        return
    if check_only:
        state["python_packages"] = {"status": "missing", "detail": "缺少：" + "、".join(missing)}
        return
    if not has_pip():
        run([sys.executable, "-m", "ensurepip", "--upgrade"], timeout=300)
    if not has_pip():
        state["python_packages"] = {"status": "failed", "detail": "缺少 pip，且 ensurepip 不可用；请手动安装 pip 后执行 pip install python-docx pypdf pymupdf"}
        return
    if pip_install(missing):
        still = [pkg for pkg, mod, _ in PY_PACKAGES if importlib.util.find_spec(mod) is None]
        # 同一进程内 importlib 缓存可能看不到新装包，改用子进程确认
        if still:
            code, out = run([sys.executable, "-c", "import importlib.util,sys;sys.exit(0 if all(importlib.util.find_spec(m) for m in ['docx','pypdf','fitz']) else 1)"], timeout=60, quiet=True)
            still = [] if code == 0 else missing
        state["python_packages"] = {"status": "installed" if not still else "failed", "detail": ("已安装：" + "、".join(missing)) if not still else ("仍缺少：" + "、".join(still))}
    else:
        state["python_packages"] = {"status": "failed", "detail": "pip 安装失败（网络或权限）。可手动执行：pip install python-docx pypdf pymupdf"}


def node_version() -> tuple[bool, str]:
    node = which("node")
    if not node:
        return False, "未找到 node"
    code, out = run([node, "--version"], timeout=30, quiet=True)
    ver = out.strip()
    m = re.match(r"v?(\d+)", ver)
    ok = bool(m) and int(m.group(1)) >= 20
    return ok, ver or "unknown"


def install_node() -> bool:
    if IS_WIN and which("winget"):
        code, _ = run(["winget", "install", "--id", "OpenJS.NodeJS.LTS", "-e", "--silent", "--accept-package-agreements", "--accept-source-agreements"], timeout=1200)
        return code == 0
    if IS_MAC and which("brew"):
        code, _ = run(["brew", "install", "node"], timeout=1200)
        return code == 0
    if IS_LINUX:
        if which("apt-get"):
            code, _ = run(["sudo", "-n", "apt-get", "update"], timeout=600, quiet=True)
            code, _ = run(["sudo", "-n", "apt-get", "install", "-y", "nodejs", "npm"], timeout=1200)
            return code == 0
        if which("dnf"):
            code, _ = run(["sudo", "-n", "dnf", "install", "-y", "nodejs", "npm"], timeout=1200)
            return code == 0
    return False


def check_node(state: dict, check_only: bool, skip_heavy: bool) -> None:
    ok, ver = node_version()
    npm_ok = which("npm") is not None
    if ok and npm_ok:
        state["node"] = {"status": "ok", "detail": "node %s，npm %s" % (ver, which("npm"))}
        return
    if check_only or skip_heavy:
        state["node"] = {"status": "missing", "detail": ("node %s" % ver) + ("" if npm_ok else "；npm 缺失") + "（需要 Node.js 20+ 与 npm）"}
        return
    print("  [安装] Node.js 20+ …")
    installed = install_node()
    # winget 装完后当前进程 PATH 可能没刷新，补查常见路径
    extra = [r"C:\Program Files\nodejs\node.exe", str(Path.home() / "AppData/Roaming/npm/node.exe")]
    found = next((p for p in extra if Path(p).exists()), None)
    ok2, ver2 = node_version()
    if ok2 and which("npm"):
        state["node"] = {"status": "installed", "detail": "node %s" % ver2}
    elif installed and found:
        state["node"] = {"status": "installed", "detail": "已安装到 %s；新开的终端会自动识别 PATH（当前进程可能需重开）" % found}
    else:
        state["node"] = {"status": "failed", "detail": "自动安装未成功。可手动安装 Node.js 20+：https://nodejs.org/ （或 winget install OpenJS.NodeJS.LTS）"}


def browser_found() -> str | None:
    cands = []
    if IS_WIN:
        cands = [
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        ]
    elif IS_MAC:
        cands = [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        ]
    else:
        for n in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"):
            p = which(n)
            if p:
                return p
    for c in cands:
        if Path(c).exists():
            return c
    return None


def check_browser(state: dict, check_only: bool, skip_heavy: bool) -> None:
    found = browser_found()
    if found:
        state["browser"] = {"status": "ok", "detail": found}
        return
    if check_only or skip_heavy or not which("npm"):
        state["browser"] = {"status": "missing", "detail": "未发现 Edge/Chrome；需要截图时请安装浏览器，或执行 npm i -D playwright && npx playwright install chromium"}
        return
    print("  [安装] 无系统浏览器，尝试安装 playwright + chromium …")
    code, _ = run(["npm", "install", "-g", "playwright", "--no-audit", "--no-fund"], timeout=900)
    code2 = 1
    if code == 0:
        code2, _ = run(["npx", "--yes", "playwright", "install", "chromium"], timeout=1800)
    state["browser"] = {"status": "installed" if code2 == 0 else "failed", "detail": "playwright chromium" if code2 == 0 else "自动安装浏览器失败：请手动安装 Chrome/Edge 或运行 npx playwright install chromium"}


def backend_available() -> str | None:
    try:
        from layout_backend import soffice_exe, word_available

        if word_available():
            return "word"
        if soffice_exe():
            return "libreoffice"
    except Exception:
        pass
    return None


def install_libreoffice() -> bool:
    if IS_WIN and which("winget"):
        code, _ = run(["winget", "install", "--id", "TheDocumentFoundation.LibreOffice", "-e", "--silent", "--accept-package-agreements", "--accept-source-agreements"], timeout=2400)
        return code == 0
    if IS_MAC and which("brew"):
        code, _ = run(["brew", "install", "--cask", "libreoffice"], timeout=2400)
        return code == 0
    if IS_LINUX and which("apt-get"):
        code, _ = run(["sudo", "-n", "apt-get", "install", "-y", "libreoffice-writer", "libreoffice-core"], timeout=2400)
        return code == 0
    return False


def check_layout(state: dict, check_only: bool, skip_heavy: bool) -> None:
    backend = backend_available()
    if backend == "word":
        state["layout"] = {"status": "ok", "detail": "Microsoft Word（优先口径）"}
        return
    if backend == "libreoffice":
        state["layout"] = {"status": "ok", "detail": "LibreOffice（Word 缺失时的回退后端）"}
        return
    if check_only or skip_heavy:
        state["layout"] = {"status": "missing", "detail": "未发现 Word 或 LibreOffice；二者必备其一用于实测页数/导出 PDF"}
        return
    print("  [安装] 未发现 Word/LibreOffice，尝试安装 LibreOffice …")
    installed = install_libreoffice()
    backend = backend_available()
    if backend:
        state["layout"] = {"status": "installed" if installed else "ok", "detail": "LibreOffice"}
    else:
        state["layout"] = {"status": "failed", "detail": "自动安装未成功。手动安装 LibreOffice（https://www.libreoffice.org/download/）或 Microsoft Word 后重跑 ensure_env.py"}


def officecli_path() -> str | None:
    exe = which("officecli")
    if exe:
        return exe
    cands = [
        Path.home() / "AppData/Local/OfficeCLI/officecli.exe",
        Path.home() / ".local/bin/officecli",
        Path("/usr/local/bin/officecli"),
    ]
    for c in cands:
        if c.exists():
            return str(c)
    return None


def check_officecli(state: dict, check_only: bool, skip_heavy: bool) -> None:
    exe = officecli_path()
    if exe:
        state["officecli"] = {"status": "ok", "detail": exe}
        return
    if check_only or skip_heavy:
        state["officecli"] = {"status": "optional-missing", "detail": "未安装（可选，仅用于 OpenXML 结构校验）"}
        return
    print("  [安装] OfficeCLI（可选）…")
    if IS_WIN:
        ps = "irm https://raw.githubusercontent.com/iOfficeAI/OfficeCLI/main/install.ps1 | iex"
        code, _ = run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps], timeout=900)
    else:
        code, _ = run(["bash", "-lc", "curl -fsSL https://raw.githubusercontent.com/iOfficeAI/OfficeCLI/main/install.sh | bash"], timeout=900)
    exe = officecli_path()
    state["officecli"] = {"status": "installed" if exe else "optional-missing", "detail": exe or "安装失败（可选，不影响主流程；verify_all 会注明跳过结构校验）"}


def main() -> int:
    parser = argparse.ArgumentParser(description="软著全流程环境自检与自动安装")
    parser.add_argument("--check-only", action="store_true", help="只检查，不安装")
    parser.add_argument("--skip-heavy", action="store_true", help="不安装 Node/LibreOffice/OfficeCLI/浏览器")
    parser.add_argument("--json", action="store_true", help="输出 JSON")
    args = parser.parse_args()

    print("== 软著全流程环境检查 ==")
    print("Python %s · %s %s · %s" % (platform.python_version(), platform.system(), platform.release(), sys.executable))
    state: dict = {}
    print("[1/5] Python 包")
    check_python_packages(state, args.check_only)
    print("[2/5] 分页/导出后端（Word 或 LibreOffice）")
    check_layout(state, args.check_only, args.skip_heavy)
    print("[3/5] OfficeCLI（可选）")
    check_officecli(state, args.check_only, args.skip_heavy)
    print("[4/5] Node.js / npm")
    check_node(state, args.check_only, args.skip_heavy)
    print("[5/5] 截图浏览器")
    check_browser(state, args.check_only, args.skip_heavy)

    if args.json:
        print(json.dumps(state, ensure_ascii=False, indent=2))
    else:
        print("\n== 结果 ==")
        for key, info in state.items():
            mark = {"ok": "[就绪]", "installed": "[已安装]", "missing": "[缺失]", "failed": "[失败]", "optional-missing": "[可选·未装]"}.get(info["status"], "[" + info["status"] + "]")
            print("  %-8s %s %s" % (mark, key, info["detail"]))
    required_ok = all(state[k]["status"] in ("ok", "installed") for k in ("python_packages", "layout", "node", "browser"))
    if required_ok:
        print("\n环境就绪。开发新项目时，在其目录执行 npm install（playwright-core 等项目依赖由 npm 自动安装）。")
        return 0
    print("\n仍有必需项未就绪（见上）；按提示手动处理后重跑本脚本。OfficeCLI 为可选项，不影响主流程。")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
