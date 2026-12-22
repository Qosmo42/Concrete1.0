"""Terminal ANSI dashboard renderer for git-ai-lens."""

from __future__ import annotations

import os
import sys
from typing import Optional

from .analyzer import AnalysisReport


class _Palette:
    def __init__(self, enabled: bool) -> None:
        self.enabled = enabled

    def _w(self, code: str, text: str) -> str:
        return f"\033[{code}m{text}\033[0m" if self.enabled else text

    def bold(self, s: str) -> str:
        return self._w("1", s)

    def dim(self, s: str) -> str:
        return self._w("2", s)

    def cyan(self, s: str) -> str:
        return self._w("36", s)

    def green(self, s: str) -> str:
        return self._w("32", s)

    def yellow(self, s: str) -> str:
        return self._w("33", s)

    def red(self, s: str) -> str:
        return self._w("31", s)

    def magenta(self, s: str) -> str:
        return self._w("35", s)


def _bar(pct: float, width: int = 24, filled: str = "█", empty: str = "░") -> str:
    clamped = max(0.0, min(100.0, pct))
    n = int(round((clamped / 100.0) * width))
    return filled * n + empty * (width - n)


def _fmt_rate(rate: Optional[float], p: _Palette) -> str:
    if rate is None:
        return p.dim("n/a")
    s = f"{rate:5.1f}%"
    if rate >= 80.0:
        return p.green(s)
    if rate >= 60.0:
        return p.yellow(s)
    return p.red(s)


def render_terminal(report: AnalysisReport, no_color: bool = False) -> str:
    """Render a crisp, screenshot-friendly terminal summary."""
    use_color = not no_color and os.environ.get("NO_COLOR") is None and sys.stdout.isatty()
    if os.environ.get("FORCE_COLOR") and not no_color:
        use_color = True
    p = _Palette(use_color)

    lines: list[str] = []
    width = 66
    lines.append(p.bold(f"git-ai-lens  ·  {report.repo_name}"))
    scope = f"since {report.since}" if report.since else "full history"
    mode = "verified + heuristics" if report.include_heuristics else "verified trailers only"
    lines.append(p.dim(f"Scope: {scope}  |  Window: {report.survival_days}-day survival  |  Mode: {mode}"))
    lines.append(p.dim("─" * width))

    if report.total_commits == 0:
        lines.append(p.yellow("No non-merge commits found in the selected range."))
        return "\n".join(lines)

    lines.append("")
    lines.append(p.bold("OVERVIEW"))
    ai_bar = _bar(report.ai_line_share, width=26)
    lines.append(
        f"  AI-Authored Lines   {p.cyan(ai_bar)}  {p.bold(f'{report.ai_line_share:5.1f}%')} "
        f"{p.dim(f'({report.ai_lines_added:,} / {report.total_lines_added:,} lines)')}"
    )
    lines.append(
        f"  AI-Authored Commits {p.magenta(_bar(report.ai_commit_share, width=26))}  "
        f"{p.bold(f'{report.ai_commit_share:5.1f}%')} "
        f"{p.dim(f'({report.ai_commits} / {report.total_commits} commits)')}"
    )

    lines.append("")
    lines.append(p.bold(f"{report.survival_days}-DAY CODE SURVIVAL (LINES NOT REWRITTEN/DELETED)"))
    ai_surv_bar = _bar(report.ai_survival_rate or 0.0, width=26)
    hu_surv_bar = _bar(report.human_survival_rate or 0.0, width=26)
    lines.append(
        f"  AI Code Survival    {p.cyan(ai_surv_bar)}  {_fmt_rate(report.ai_survival_rate, p)} "
        f"{p.dim(f'({report.ai_evaluated_lines:,} lines tracked)')}"
    )
    lines.append(
        f"  Human Code Survival {p.green(hu_surv_bar)}  {_fmt_rate(report.human_survival_rate, p)} "
        f"{p.dim(f'({report.human_evaluated_lines:,} lines tracked)')}"
    )

    if report.ai_survival_rate is not None and report.human_survival_rate is not None:
        delta = round(report.ai_survival_rate - report.human_survival_rate, 1)
        sign = "+" if delta >= 0 else ""
        verdict = (
            p.green(f"AI code survives {sign}{delta}pp vs human baseline")
            if delta >= -5.0
            else p.yellow(f"AI code churns {abs(delta):.1f}pp faster than human code")
        )
        lines.append(f"  Delta               {verdict}")

    lines.append("")
    lines.append(p.bold("AGENT BREAKDOWN"))
    lines.append(p.dim(f"  {'Agent':<18} {'Commits':>8} {'Lines +':>10} {'Share':>8} {f'{report.survival_days}d Surv':>10}"))
    for ag in report.agents:
        share = (ag.lines_added / report.total_lines_added * 100.0) if report.total_lines_added else 0.0
        surv_str = f"{ag.survival_rate:5.1f}%" if ag.survival_rate is not None else "  n/a"
        name_col = p.green(f"{ag.agent:<18}") if ag.agent == "Human" else p.cyan(f"{ag.agent:<18}")
        lines.append(
            f"  {name_col} {ag.commits:>8} {ag.lines_added:>10,} {share:>7.1f}% {surv_str:>10}"
        )

    if report.hotspots:
        lines.append("")
        lines.append(p.bold("AI THRASH HOTSPOTS (REPEATED AI REWORK WITHIN 48H)"))
        lines.append(p.dim(f"  {'File':<34} {'AI Edits':>8} {'48h Loops':>9} {'Rework':>9}"))
        for h in report.hotspots[:6]:
            display_path = h.path if len(h.path) <= 34 else "…" + h.path[-33:]
            rework_s = f"{h.rework_ratio:5.1f}%"
            colored_rework = p.red(f"{rework_s:>9}") if h.rework_ratio >= 35 else p.yellow(f"{rework_s:>9}")
            lines.append(
                f"  {display_path:<34} {h.ai_commits:>8} {h.rapid_ai_clusters:>9} {colored_rework}"
            )

    if report.ai_commits == 0:
        lines.append("")
        lines.append(p.yellow("  No explicit AI co-author trailers found in this repo yet."))
        if report.unattributed_burst_commits > 0 and not report.include_heuristics:
            lines.append(
                p.dim(
                    f"  Detected {report.unattributed_burst_commits} unattributed high-velocity burst commit(s). "
                    "Re-run with --include-heuristics to inspect."
                )
            )
        lines.append(
            p.dim("  Tip: Run `git-ai-lens --setup-attribution` to enable git trailers in Claude Code, Cursor, Copilot, or Aider.")
        )
    elif report.unattributed_burst_commits > 0 and not report.include_heuristics:
        lines.append("")
        lines.append(
            p.dim(
                f"  Note: {report.unattributed_burst_commits} additional unattributed burst commit(s) detected "
                "(excluded from verified stats; pass --include-heuristics to include)."
            )
        )

    lines.append(p.dim("─" * width))
    return "\n".join(lines)
