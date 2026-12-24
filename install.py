#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""软著全流程技能安装器：把 software-copyright-pipeline 安装到本机各主流 agent 的技能目录，并自动配置运行环境。

支持：
  - DeepSeek Harness（DSH）：~/.agents/skills/software-copyright-pipeline/
  - Claude Code：~/.claude/skills/software-copyright-pipeline/
  - Codex：~/.codex/skills/software-copyright-pipeline/

用法：
  python install.py                      # 自动探测 agent；都没探测到时安装到全部三个位置
  python install.py --agent all          # 三个位置全部安装
  python install.py --agent claude       # 只装 Claude Code（dsh / codex / claude / all）
  python install.py --project <目录>     # 额外装一份到项目的 .claude/skills（Claude Code 项目级）
  python install.py --no-deps            # 只复制技能，不做环境配置
  python install.py --check              # 只显示将要安装到哪里，不动文件
  python install.py --home <目录>        # 指定用户主目录（测试用）

安装完成后默认调用技能里的 scripts/ensure_env.py 自动补齐环境（Python 包、Node、LibreOffice/Word 后端、浏览器、OfficeCLI 可选）。
退出码：0 全部成功；1 仍有环境依赖缺失（技能已安装，可稍后重跑 ensure_env.py）。
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

for stream in (sys.stdout, sys.stderr):
    try:
        stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

SKILL_NAME = "software-copyright-pipeline"
REPO = Path(__file__).resolve().parent
SRC = REPO  # 仓库根就是技能根（SKILL.md、scripts、references 都在这里）
AGENTS = ("dsh", "claude", "codex")


def which(name: str) -> str | None:
    return shutil.which(name)


def global_target(home: Path, agent: str) -> Path:
    if agent == "claude":
        return home / ".claude" / "skills" / SKILL_NAME
    if agent == "codex":
        return home / ".codex" / "skills" / SKILL_NAME
    if agent == "dsh":
        return home / ".agents" / "skills" / SKILL_NAME
    raise ValueError(agent)


def detect(home: Path) -> list[str]:
    found: list[str] = []
    if (home / ".agents").exists() or (home / ".dsh").exists() or which("dsh"):
        found.append("dsh")
    if (home / ".claude").exists() or which("claude"):
        found.append("claude")
    if (home / ".codex").exists() or which("codex"):
        found.append("codex")
    return found


def copy_skill(dest: Path) -> None:
    if dest.exists():
        shutil.rmtree(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    # 装进技能目录的是纯技能内容：SKILL.md + references + scripts + templates + 说明/许可
    shutil.copytree(SRC, dest, ignore=shutil.ignore_patterns(
        "__pycache__", "*.pyc", ".DS_Store", ".git", ".gitignore", ".claude-plugin",
        "install.py", "install.ps1", "install.sh"))


def main() -> int:
    parser = argparse.ArgumentParser(description="安装软著全流程技能（Claude Code / Codex / DeepSeek Harness）")
    parser.add_argument("--agent", choices=["auto", "all", *AGENTS], default="auto")
    parser.add_argument("--home", default="", help="用户主目录（默认 Path.home()）")
    parser.add_argument("--project", default="", help="额外安装到该项目的 .claude/skills（Claude Code 项目级）")
    parser.add_argument("--no-deps", action="store_true", help="只安装技能文件，不配置运行环境")
    parser.add_argument("--check", action="store_true", help="只显示安装位置，不改动文件")
    args = parser.parse_args()

    if not SRC.exists() or not (SRC / "SKILL.md").exists():
        print("找不到技能目录：" + str(SRC))
        return 1
    home = Path(args.home).expanduser().resolve() if args.home else Path.home()

    if args.agent == "auto":
        agents = detect(home)
        if not agents:
            print("未探测到 Claude Code / Codex / DSH 的用户目录，默认安装到全部三个位置。")
            agents = list(AGENTS)
    elif args.agent == "all":
        agents = list(AGENTS)
    else:
        agents = [args.agent]

    targets = [global_target(home, a) for a in agents]
    if args.project:
        targets.append(Path(args.project).expanduser().resolve() / ".claude" / "skills" / SKILL_NAME)

    print("== 软著全流程技能安装 ==")
    print("来源：" + str(SRC))
    for a in agents:
        print("  agent: %-6s -> %s" % (a, global_target(home, a)))
    if args.project:
        print("  项目级(Claude Code): " + str(targets[-1]))
    if args.check:
        print("（--check：仅预览，未写入）")
        return 0

    for dest in targets:
        copy_skill(dest)
        print("已安装：" + str(dest))

    if args.no_deps:
        print("已跳过环境配置（--no-deps）。之后可运行：python <技能目录>/scripts/ensure_env.py")
        return 0

    ensure = targets[0] / "scripts" / "ensure_env.py"
    print("\n开始自动配置运行环境（ensure_env.py）…", flush=True)
    code = subprocess.call([sys.executable, str(ensure)])
    if code == 0:
        print("\n全部完成：在 agent 里说“用软著流程做一个新项目，先联网选题给我确认”即可。")
    else:
        print("\n技能已安装，但仍有环境项未就绪（见上）。按提示处理后可重跑：" + str(ensure))
    return code if 0 <= code <= 2 else 1


if __name__ == "__main__":
    raise SystemExit(main())
