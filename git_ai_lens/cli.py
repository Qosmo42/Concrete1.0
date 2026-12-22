"""CLI entrypoint for git-ai-lens."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import List, Optional

from . import __version__
from .analyzer import analyze_repo
from .demo import create_demo_repo
from .render_cli import render_terminal
from .render_html import render_html_report
from .render_svg import render_svg_card
from .setup_guide import SETUP_GUIDE_TEXT, write_github_action


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="git-ai-lens",
        description=(
            "Zero-dependency Git forensics for AI-assisted repositories: "
            "measure AI vs. human code share, N-day code survival, and AI thrash hotspots."
        ),
    )
    parser.add_argument(
        "repo",
        nargs="?",
        default=".",
        help="Path to the Git repository to analyze (default: current directory).",
    )
    parser.add_argument(
        "--since",
        default=None,
        help='Limit history to commits after this date (e.g. "90 days ago", "2026-01-01").',
    )
    parser.add_argument(
        "--max-commits",
        type=int,
        default=None,
        help="Maximum number of non-merge commits to analyze.",
    )
    parser.add_argument(
        "--survival-days",
        type=int,
        default=14,
        help="Window in days to measure code survival (default: 14).",
    )
    parser.add_argument(
        "--include-heuristics",
        action="store_true",
        help="Include unattributed high-velocity burst commits alongside verified AI trailers.",
    )
    parser.add_argument(
        "--svg",
        metavar="PATH",
        default=None,
        help="Write a GitHub README SVG card to PATH (e.g. assets/ai-lens-card.svg).",
    )
    parser.add_argument(
        "--theme",
        choices=["dark", "light"],
        default="dark",
        help="Theme for the generated SVG card (default: dark).",
    )
    parser.add_argument(
        "--html",
        metavar="PATH",
        default=None,
        help="Write a self-contained interactive HTML report to PATH.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Output machine-readable JSON to stdout instead of the terminal dashboard.",
    )
    parser.add_argument(
        "--no-color",
        action="store_true",
        help="Disable ANSI colors in terminal output.",
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Run on a realistic temporary multi-agent sample repository.",
    )
    parser.add_argument(
        "--setup-attribution",
        action="store_true",
        help="Print copy-pasteable Git attribution configs for Claude Code, Cursor, Copilot, and Aider.",
    )
    parser.add_argument(
        "--init-action",
        action="store_true",
        help="Generate .github/workflows/ai-lens-badge.yml in the target repository.",
    )
    parser.add_argument(
        "--version",
        action="version",
        version=f"%(prog)s {__version__}",
    )
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

    parser = _build_parser()
    args = parser.parse_args(argv)

    if args.setup_attribution:
        print(SETUP_GUIDE_TEXT)
        return 0

    if args.init_action:
        target = write_github_action(Path(args.repo).resolve())
        print(f"Created GitHub Actions workflow: {target}")
        return 0

    try:
        if args.demo:
            with create_demo_repo() as demo_path:
                report = analyze_repo(
                    repo_path=demo_path,
                    since=args.since,
                    max_commits=args.max_commits,
                    survival_days=args.survival_days,
                    include_heuristics=args.include_heuristics,
                )
        else:
            report = analyze_repo(
                repo_path=args.repo,
                since=args.since,
                max_commits=args.max_commits,
                survival_days=args.survival_days,
                include_heuristics=args.include_heuristics,
            )
    except RuntimeError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    if args.svg:
        svg_path = Path(args.svg)
        svg_path.parent.mkdir(parents=True, exist_ok=True)
        svg_path.write_text(render_svg_card(report, theme=args.theme), encoding="utf-8")

    if args.html:
        html_path = Path(args.html)
        html_path.parent.mkdir(parents=True, exist_ok=True)
        html_path.write_text(render_html_report(report), encoding="utf-8")

    if args.json:
        print(json.dumps(report.to_dict(), indent=2))
    else:
        print(render_terminal(report, no_color=args.no_color))
        if args.svg:
            print(f"Saved SVG card   -> {args.svg}")
        if args.html:
            print(f"Saved HTML report -> {args.html}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
