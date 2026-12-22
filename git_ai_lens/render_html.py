"""Self-contained interactive HTML forensics report renderer (zero CDN dependencies)."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from html import escape

from .analyzer import AnalysisReport


def render_html_report(report: AnalysisReport) -> str:
    """Render a single-file interactive HTML dashboard with no external assets."""
    repo_title = escape(report.repo_name)
    ai_surv = f"{report.ai_survival_rate:.1f}%" if report.ai_survival_rate is not None else "n/a"
    hu_surv = f"{report.human_survival_rate:.1f}%" if report.human_survival_rate is not None else "n/a"

    weekly_bars = []
    max_week_lines = max((w.ai_lines + w.human_lines for w in report.weekly), default=1) or 1
    chart_h = 130
    bar_w = 42
    gap = 20
    svg_w = max(360, len(report.weekly) * (bar_w + gap) + 40)
    for idx, wb in enumerate(report.weekly):
        x = 20 + idx * (bar_w + gap)
        total = wb.ai_lines + wb.human_lines
        h_total = int((total / max_week_lines) * chart_h)
        h_ai = int((wb.ai_lines / max_week_lines) * chart_h)
        h_hu = max(0, h_total - h_ai)
        y_hu = chart_h - h_total + 12
        y_ai = y_hu + h_hu
        weekly_bars.append(
            f'<g>'
            f'<rect x="{x}" y="{y_hu}" width="{bar_w}" height="{h_hu}" rx="4" fill="#3fb950" opacity="0.85">'
            f'<title>{escape(wb.week_label)} Human: +{wb.human_lines:,} lines</title></rect>'
            f'<rect x="{x}" y="{y_ai}" width="{bar_w}" height="{h_ai}" rx="4" fill="#58a6ff">'
            f'<title>{escape(wb.week_label)} AI: +{wb.ai_lines:,} lines</title></rect>'
            f'<text x="{x + bar_w / 2:.1f}" y="{chart_h + 30}" text-anchor="middle" fill="var(--muted)" font-size="11">{escape(wb.week_label[-3:])}</text>'
            f'</g>'
        )

    agent_rows = []
    for ag in report.agents:
        share = (ag.lines_added / report.total_lines_added * 100.0) if report.total_lines_added else 0.0
        surv_s = f"{ag.survival_rate:.1f}%" if ag.survival_rate is not None else "n/a"
        badge_cls = "badge-human" if ag.agent == "Human" else "badge-ai"
        agent_rows.append(
            f"<tr>"
            f'<td><span class="badge {badge_cls}">{escape(ag.agent)}</span></td>'
            f"<td class='num'>{ag.commits:,}</td>"
            f"<td class='num'>+{ag.lines_added:,}</td>"
            f"<td class='num'>{share:.1f}%</td>"
            f"<td class='num'>{surv_s}</td>"
            f"</tr>"
        )

    hotspot_rows = []
    for h in report.hotspots:
        sev = "sev-high" if h.rework_ratio >= 35 else "sev-med"
        hotspot_rows.append(
            f"<tr>"
            f"<td class='mono'>{escape(h.path)}</td>"
            f"<td class='num'>{h.ai_commits}</td>"
            f"<td class='num'>{h.rapid_ai_clusters}</td>"
            f"<td class='num'>+{h.ai_lines_added:,}</td>"
            f"<td class='num'><span class='{sev}'>{h.rework_ratio:.1f}%</span></td>"
            f"</tr>"
        )
    if not hotspot_rows:
        hotspot_rows.append(
            "<tr><td colspan='5' style='text-align:center;color:var(--muted);padding:18px;'>"
            "No repeated AI rework hotspots detected in this range.</td></tr>"
        )

    commits_payload = [
        {
            "sha": c.short_sha,
            "date": datetime.fromtimestamp(c.timestamp, tz=timezone.utc).strftime("%Y-%m-%d"),
            "agent": c.attribution.agent,
            "is_ai": c.attribution.is_ai,
            "confidence": c.attribution.confidence,
            "added": c.lines_added,
            "deleted": c.lines_deleted,
            "subject": c.subject,
        }
        for c in report.commits[:120]
    ]
    commits_json = json.dumps(commits_payload).replace("</", "<\\/")

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>git-ai-lens · {repo_title}</title>
<style>
  :root {{
    --bg: #0d1117; --surface: #161b22; --border: #30363d;
    --text: #e6edf3; --muted: #8b949e; --ai: #58a6ff; --human: #3fb950;
    --warn: #d29922; --danger: #f85149;
  }}
  [data-theme="light"] {{
    --bg: #f6f8fa; --surface: #ffffff; --border: #d0d7de;
    --text: #1f2328; --muted: #656d76; --ai: #0969da; --human: #1a7f37;
    --warn: #9a6700; --danger: #cf222e;
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0; padding: 32px 20px 64px; background: var(--bg); color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
    line-height: 1.5;
  }}
  .wrap {{ max-width: 1020px; margin: 0 auto; }}
  header {{ display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 24px; }}
  h1 {{ margin: 0; font-size: 24px; letter-spacing: -0.02em; }}
  .sub {{ color: var(--muted); font-size: 13px; margin-top: 4px; }}
  button.toggle {{
    background: var(--surface); color: var(--text); border: 1px solid var(--border);
    border-radius: 8px; padding: 8px 12px; cursor: pointer; font-size: 12px; font-weight: 600;
  }}
  .kpis {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; margin-bottom: 22px; }}
  .card {{
    background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 18px 20px;
  }}
  .kpi-label {{ font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); font-weight: 600; }}
  .kpi-val {{ font-size: 28px; font-weight: 700; margin-top: 6px; font-variant-numeric: tabular-nums; }}
  .kpi-sub {{ font-size: 12px; color: var(--muted); margin-top: 4px; }}
  .grid-2 {{ display: grid; grid-template-columns: 1.15fr 1fr; gap: 16px; margin-bottom: 20px; }}
  @media (max-width: 820px) {{ .grid-2 {{ grid-template-columns: 1fr; }} }}
  h2 {{ margin: 0 0 12px; font-size: 15px; font-weight: 600; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
  th, td {{ padding: 9px 8px; border-bottom: 1px solid var(--border); text-align: left; }}
  th {{ color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }}
  .num {{ text-align: right; font-variant-numeric: tabular-nums; }}
  .mono {{ font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }}
  .badge {{ display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600; }}
  .badge-ai {{ background: rgba(88, 166, 255, 0.16); color: var(--ai); }}
  .badge-human {{ background: rgba(63, 185, 80, 0.16); color: var(--human); }}
  .sev-high {{ color: var(--danger); font-weight: 700; }}
  .sev-med {{ color: var(--warn); font-weight: 600; }}
  .controls {{ display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }}
  .controls input, .controls select {{
    background: var(--bg); color: var(--text); border: 1px solid var(--border);
    border-radius: 8px; padding: 7px 10px; font-size: 13px;
  }}
  .legend {{ display: flex; gap: 16px; font-size: 12px; color: var(--muted); margin-bottom: 8px; }}
  .dot {{ display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }}
  footer {{ margin-top: 28px; color: var(--muted); font-size: 12px; text-align: center; }}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>git-ai-lens · {repo_title}</h1>
      <div class="sub">Generated {escape(report.analyzed_at)} · {report.total_commits:,} commits · {report.survival_days}-day survival window</div>
    </div>
    <button class="toggle" onclick="toggleTheme()">Toggle Theme</button>
  </header>

  <section class="kpis">
    <div class="card">
      <div class="kpi-label">AI-Authored Lines</div>
      <div class="kpi-val" style="color:var(--ai)">{report.ai_line_share:.1f}%</div>
      <div class="kpi-sub">+{report.ai_lines_added:,} of +{report.total_lines_added:,} lines</div>
    </div>
    <div class="card">
      <div class="kpi-label">{report.survival_days}-Day AI Survival</div>
      <div class="kpi-val" style="color:var(--ai)">{ai_surv}</div>
      <div class="kpi-sub">{report.ai_evaluated_lines:,} AI lines tracked</div>
    </div>
    <div class="card">
      <div class="kpi-label">{report.survival_days}-Day Human Survival</div>
      <div class="kpi-val" style="color:var(--human)">{hu_surv}</div>
      <div class="kpi-sub">{report.human_evaluated_lines:,} human lines tracked</div>
    </div>
    <div class="card">
      <div class="kpi-label">AI Thrash Hotspots</div>
      <div class="kpi-val" style="color:var(--warn)">{len(report.hotspots)}</div>
      <div class="kpi-sub">Files with repeated 48h AI rework</div>
    </div>
  </section>

  <section class="grid-2">
    <div class="card">
      <h2>Agent Breakdown</h2>
      <table>
        <thead><tr><th>Agent</th><th class="num">Commits</th><th class="num">Lines +</th><th class="num">Share</th><th class="num">{report.survival_days}d Surv</th></tr></thead>
        <tbody>{"".join(agent_rows)}</tbody>
      </table>
    </div>
    <div class="card">
      <h2>Weekly Lines Added (Last 8 Active Weeks)</h2>
      <div class="legend">
        <span><i class="dot" style="background:var(--ai)"></i>AI Agents</span>
        <span><i class="dot" style="background:var(--human)"></i>Human</span>
      </div>
      <svg viewBox="0 0 {svg_w} 172" width="100%" height="172">{"".join(weekly_bars)}</svg>
    </div>
  </section>

  <section class="card" style="margin-bottom:20px;">
    <h2>AI Thrash Hotspots</h2>
    <table>
      <thead><tr><th>File</th><th class="num">AI Edits</th><th class="num">48h Loops</th><th class="num">AI Lines +</th><th class="num">Rework</th></tr></thead>
      <tbody>{"".join(hotspot_rows)}</tbody>
    </table>
  </section>

  <section class="card">
    <h2>Recent Commits Ledger</h2>
    <div class="controls">
      <input id="q" type="search" placeholder="Filter by subject or SHA..." oninput="renderCommits()" />
      <select id="agentFilter" onchange="renderCommits()">
        <option value="all">All authors</option>
        <option value="ai">AI agents only</option>
        <option value="human">Human only</option>
      </select>
    </div>
    <table>
      <thead><tr><th>SHA</th><th>Date</th><th>Source</th><th>Subject</th><th class="num">Diff</th></tr></thead>
      <tbody id="commitBody"></tbody>
    </table>
  </section>

  <footer>Generated locally by git-ai-lens · Zero telemetry · Zero external dependencies</footer>
</div>
<script>
const COMMITS = {commits_json};
function toggleTheme() {{
  const cur = document.documentElement.getAttribute('data-theme');
  document.documentElement.setAttribute('data-theme', cur === 'light' ? 'dark' : 'light');
}}
function esc(s) {{
  return String(s).replace(/[&<>"']/g, c => ({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}}[c]));
}}
function renderCommits() {{
  const q = document.getElementById('q').value.toLowerCase();
  const mode = document.getElementById('agentFilter').value;
  const rows = COMMITS.filter(c => {{
    if (mode === 'ai' && !c.is_ai) return false;
    if (mode === 'human' && c.is_ai) return false;
    if (q && !(c.subject.toLowerCase().includes(q) || c.sha.includes(q) || c.agent.toLowerCase().includes(q))) return false;
    return true;
  }}).map(c => `<tr>
    <td class="mono">${{esc(c.sha)}}</td>
    <td class="mono">${{esc(c.date)}}</td>
    <td><span class="badge ${{c.is_ai ? 'badge-ai' : 'badge-human'}}">${{esc(c.agent)}}</span></td>
    <td>${{esc(c.subject)}}</td>
    <td class="num mono">+${{c.added}} / -${{c.deleted}}</td>
  </tr>`).join('');
  document.getElementById('commitBody').innerHTML = rows || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:16px;">No matching commits.</td></tr>';
}}
renderCommits();
</script>
</body>
</html>
"""
