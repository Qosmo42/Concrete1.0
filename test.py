"""Run game-rule checks and optional two-client network tests on loopback."""
from pathlib import Path
import argparse
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
GAME = ROOT / "game"


def main():
    cli = argparse.ArgumentParser(description="运行《西北民族大学校园游戏》规则与联机测试")
    cli.add_argument("--lan", action="store_true", help="测试已构建的局域网版，仅监听本机临时端口")
    cli.add_argument("--extended", action="store_true", help="增加全场篮球和三项球类的完整对局模拟")
    cli.add_argument("--out", type=Path, default=ROOT / "dist", help="构建输出目录")
    opts = cli.parse_args()
    node = shutil.which("node")
    if not node:
        cli.error("请安装 Node.js 22 或更高版本。")
    with tempfile.TemporaryDirectory(prefix="game-tests-") as tmp:
        def run(test, *args):
            print(f"\n[{test}]", flush=True)
            subprocess.run([node, str(GAME / f"test_{test}.cjs"), *args],
                           cwd=tmp, check=True, timeout=200)
        for name in ("courts", "full", "netgames", "tables", "practice"):
            run(name)
        if opts.extended:
            run("full_league", "24")
            run("net_league", "7")
        if opts.lan:
            server = opts.out.resolve() / "lan" / "server.cjs"
            if not server.exists():
                cli.error("请先运行 python build.py --lan")
            for name in ("network", "team_network"):
                with subprocess.Popen([node, str(server), "--test"], cwd=tmp,
                                      stdout=subprocess.PIPE, text=True, encoding="utf8") as proc:
                    try:
                        info = proc.stdout.readline().strip()
                        if not info.startswith("TEST_PORT="):
                            raise RuntimeError("Local room failed to start")
                        port = int(info.split("=", 1)[1])
                        run(name, str(port))
                    finally:
                        proc.terminate()
                        try:
                            proc.wait(5)
                        except subprocess.TimeoutExpired:
                            proc.kill()
    print("\nAll selected checks passed.")


if __name__ == "__main__":
    main()

