"""Self-updating GitHub README SVG card renderer."""

from __future__ import annotations

from html import escape

from .analyzer import AnalysisReport


def render_svg_card(report: AnalysisReport, theme: str = "dark") -> str:
    """Render a crisp 680x295 SVG card ready for GitHub README embedding."""
    is_dark = theme != "light"
    bg = "#0d1117" if is_dark else "#ffffff"
    border = "#30363d" if is_dark else "#d0d7de"
    card_bg = "#161b22" if is_dark else "#f6f8fa"
    text_primary = "#e6edf3" if is_dark else "#1f2328"
    text_muted = "#8b949e" if is_dark else "#656d76"
    track_bg = "#21262d" if is_dark else "#eaeef2"
    accent_ai = "#58a6ff" if is_dark else "#0969da"
    accent_human = "#3fb950" if is_dark else "#1a7f37"
    accent_warn = "#d29922" if is_dark else "#9a6700"

    repo_title = escape(report.repo_name[:42])
    ai_share = report.ai_line_share
    ai_surv = report.ai_survival_rate
    hu_surv = report.human_survival_rate

    ai_surv_text = f"{ai_surv:.1f}%" if ai_surv is not None else "n/a"
    hu_surv_text = f"{hu_surv:.1f}%" if hu_surv is not None else "n/a"

    bar_max = 370.0
    ai_share_w = max(4.0, (ai_share / 100.0) * bar_max) if ai_share > 0 else 0.0
    ai_surv_w = max(4.0, ((ai_surv or 0.0) / 100.0) * bar_max) if ai_surv else 0.0
    hu_surv_w = max(4.0, ((hu_surv or 0.0) / 100.0) * bar_max) if hu_surv else 0.0

    top_ai_agents = [a for a in report.agents if a.agent != "Human"][:4]
    pills_svg = []
    px = 24
    for ag in top_ai_agents:
        share = (ag.lines_added / report.total_lines_added * 100.0) if report.total_lines_added else 0.0
        label = f"{ag.agent} · {share:.0f}%"
        pill_w = max(92, len(label) * 7 + 22)
        if px + pill_w > 656:
            break
        pills_svg.append(
            f'<g transform="translate({px}, 228)">'
            f'<rect width="{pill_w}" height="24" rx="12" fill="{card_bg}" stroke="{border}" stroke-width="1"/>'
            f'<text x="{pill_w / 2:.1f}" y="16" text-anchor="middle" fill="{text_primary}" '
            f'font-size="11" font-weight="600">{escape(label)}</text>'
            f"</g>"
        )
        px += pill_w + 8

    if not pills_svg:
        pills_svg.append(
            f'<g transform="translate(24, 228)">'
            f'<rect width="210" height="24" rx="12" fill="{card_bg}" stroke="{border}" stroke-width="1"/>'
            f'<text x="105" y="16" text-anchor="middle" fill="{text_muted}" font-size="11">'
            f"No verified AI trailers yet</text></g>"
        )

    hotspot_count = len(report.hotspots)
    hotspot_color = accent_warn if hotspot_count > 0 else accent_human
    hotspot_label = (
        f"{hotspot_count} thrash hotspot{'s' if hotspot_count != 1 else ''}"
        if hotspot_count > 0
        else "0 thrash hotspots"
    )

    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="680" height="295" viewBox="0 0 680 295" role="img" aria-label="git-ai-lens report for {repo_title}">
  <style>
    text {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; }}
    .mono {{ font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace; }}
  </style>
  <rect x="0.5" y="0.5" width="679" height="294" rx="12" fill="{bg}" stroke="{border}" stroke-width="1"/>

  <!-- Header -->
  <text x="24" y="34" fill="{text_primary}" font-size="16" font-weight="700">{repo_title}</text>
  <text x="24" y="53" fill="{text_muted}" font-size="12">AI vs. Human Code Survival &amp; Forensics  ·  {report.total_commits:,} commits  ·  {report.survival_days}-day window</text>

  <!-- Hotspot Status Pill -->
  <g transform="translate(510, 20)">
    <rect width="146" height="26" rx="13" fill="{card_bg}" stroke="{border}" stroke-width="1"/>
    <circle cx="14" cy="13" r="4" fill="{hotspot_color}"/>
    <text x="25" y="17" fill="{text_primary}" font-size="11" font-weight="600">{escape(hotspot_label)}</text>
  </g>

  <line x1="24" y1="68" x2="656" y2="68" stroke="{border}" stroke-width="1"/>

  <!-- Metric Rows -->
  <text x="24" y="97" fill="{text_muted}" font-size="12" font-weight="600">AI-AUTHORED LINES</text>
  <rect x="190" y="85" width="{bar_max:.0f}" height="14" rx="7" fill="{track_bg}"/>
  <rect x="190" y="85" width="{ai_share_w:.1f}" height="14" rx="7" fill="{accent_ai}"/>
  <text x="656" y="97" text-anchor="end" fill="{text_primary}" font-size="13" font-weight="700" class="mono">{ai_share:.1f}%</text>

  <text x="24" y="137" fill="{text_muted}" font-size="12" font-weight="600">{report.survival_days}D AI SURVIVAL</text>
  <rect x="190" y="125" width="{bar_max:.0f}" height="14" rx="7" fill="{track_bg}"/>
  <rect x="190" y="125" width="{ai_surv_w:.1f}" height="14" rx="7" fill="{accent_ai}"/>
  <text x="656" y="137" text-anchor="end" fill="{text_primary}" font-size="13" font-weight="700" class="mono">{ai_surv_text}</text>

  <text x="24" y="177" fill="{text_muted}" font-size="12" font-weight="600">{report.survival_days}D HUMAN SURVIVAL</text>
  <rect x="190" y="165" width="{bar_max:.0f}" height="14" rx="7" fill="{track_bg}"/>
  <rect x="190" y="165" width="{hu_surv_w:.1f}" height="14" rx="7" fill="{accent_human}"/>
  <text x="656" y="177" text-anchor="end" fill="{text_primary}" font-size="13" font-weight="700" class="mono">{hu_surv_text}</text>

  <!-- Agent Breakdown Label -->
  <text x="24" y="216" fill="{text_muted}" font-size="11" font-weight="600">DETECTED CODING AGENTS</text>
  {"".join(pills_svg)}

  <!-- Footer -->
  <text x="24" y="278" fill="{text_muted}" font-size="10.5">Generated by git-ai-lens  ·  100% local &amp; zero dependencies</text>
  <text x="656" y="278" text-anchor="end" fill="{text_muted}" font-size="10.5" class="mono">{escape(report.analyzed_at)}</text>
</svg>
"""
