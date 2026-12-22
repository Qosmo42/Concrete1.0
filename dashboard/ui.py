"""Visual layer of the dashboard: theme CSS, icons, KPI tiles, pills, progress rows and Plotly styling.

Every value that comes from the database goes through html.escape before it is placed in HTML: finding titles
and justifications can be written by the AI agent and are untrusted. No external font or script is loaded: the
dashboard stays local (fonts fall back to what the PC has).
"""
from html import escape

import pandas as pd
import streamlit as st

INK, MUTED, FAINT, LINE = "#1d1a16", "#6b6459", "#9a9288", "#ece5dc"
BRAND, BRAND_SOFT = "#b35a00", "#fff1de"
TONES = {  # text colour, soft background
    "ok": ("#14825a", "#e3f4ec"), "warn": ("#a8620a", "#fdf0dc"), "crit": ("#b42318", "#fbe7e5"),
    "info": ("#1f5fbf", "#e6effb"), "neutral": ("#5f6673", "#eef0f3"), "brand": (BRAND, BRAND_SOFT),
}
FONT = "Sora, 'Segoe UI', system-ui, -apple-system, sans-serif"
MONO = "'Fira Code', 'Cascadia Code', Consolas, monospace"

# Feather icons (MIT), stroke-only.
ICONS = {
    "activity": '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    "shield": '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    "check": '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    "user": '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/>'
            '<polyline points="17 11 19 13 23 9"/>',
    "file": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
    "alert": '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>'
             '<line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    "chart": '<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/>'
             '<line x1="6" y1="20" x2="6" y2="16"/>',
    "hash": '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/>'
            '<line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
    "clock": '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    "lock": '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    "x": '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
    "search": '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
}


def icon(name, size=18):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            f'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{ICONS[name]}</svg>')


CSS = f"""
<style>
:root {{ --pg-ink:{INK}; --pg-muted:{MUTED}; --pg-line:{LINE}; --pg-brand:{BRAND}; }}
/* Font comes from the theme (config.toml); overriding every element would also replace the icon font. */
[data-testid="stHeader"] {{ background:transparent; }}
[data-testid="stMainBlockContainer"] {{ padding-top:2.2rem; max-width:1480px; }}
h1 {{ font-weight:800 !important; letter-spacing:-.02em; color:{INK}; padding:0 !important; font-size:2.1rem !important; }}
/* Sidebar: white rail, radio styled as navigation (MADSC layout) */
[data-testid="stSidebar"] {{ background:#fff; border-right:1px solid {LINE}; }}
[data-testid="stSidebar"] [role="radiogroup"] {{ gap:2px; align-items:stretch; width:100%; }}
[data-testid="stSidebar"] [data-testid="stRadio"], [data-testid="stSidebar"] [data-testid="stRadio"] > div {{ width:100%; }}
[data-testid="stSidebar"] .stElementContainer:has([data-testid="stRadio"]) {{ width:100% !important; }}
[data-testid="stSidebar"] [role="radiogroup"] label {{ padding:9px 12px; border-radius:10px; margin:0; width:100%;
  font-weight:600; color:{INK}; transition:background .15s; display:flex; box-sizing:border-box; }}
[data-testid="stRadioOption"] > div > div:not([data-testid="stMarkdownContainer"]) {{ display:none; }}
[data-testid="stSidebar"] [role="radiogroup"] label:hover {{ background:#f7f1e9; }}
[data-testid="stSidebar"] [role="radiogroup"] label[data-selected="true"] {{
  background:linear-gradient(135deg,{BRAND},#8a4300); box-shadow:0 6px 16px rgba(179,90,0,.28); }}
[data-testid="stSidebar"] [role="radiogroup"] label[data-selected="true"] p {{ color:#fff; }}
/* Cards: keyed containers (st-key-cardN) */
.st-key-card, [class*="st-key-card"] {{ background:#fff; border:1px solid {LINE}; border-radius:14px;
  padding:18px 20px 14px; box-shadow:0 1px 2px rgba(29,26,22,.04); }}
[data-testid="stDataFrame"] {{ border:1px solid {LINE}; border-radius:10px; overflow:hidden; }}
[data-testid="stAlert"] {{ border-radius:12px; }}
[data-testid="stExpander"] details {{ border-radius:12px; border-color:{LINE}; background:#fff; }}
code {{ font-family:{MONO}; }}
/* Components */
.pg-brand {{ display:flex; align-items:center; gap:10px; margin:-8px 0 18px; }}
.pg-logo {{ font-family:{MONO}; font-weight:700; color:{BRAND}; background:{BRAND_SOFT}; border:1px solid #f1d2a6;
  border-radius:12px; padding:8px 10px; font-size:15px; }}
.pg-brand b {{ display:block; font-size:18px; color:{INK}; letter-spacing:-.01em; }}
.pg-brand small {{ display:block; font-size:10px; font-weight:700; letter-spacing:.14em; color:{BRAND}; }}
.pg-navlabel {{ font-size:10.5px; font-weight:700; letter-spacing:.12em; color:{FAINT}; margin:6px 0 4px 2px; }}
.pg-side-note {{ font-size:12px; color:{MUTED}; border-top:1px solid {LINE}; padding-top:12px; margin-top:16px; }}
.pg-eyebrow {{ font-family:{MONO}; font-size:12.5px; color:{BRAND}; margin-bottom:2px; }}
.pg-eyebrow span {{ color:{FAINT}; }}
.pg-sub {{ color:{MUTED}; font-size:14px; margin:-6px 0 10px; }}
.pg-pills {{ display:flex; gap:8px; flex-wrap:wrap; margin:0 0 14px; }}
.pg-pill {{ display:inline-flex; align-items:center; gap:6px; border-radius:999px; padding:5px 12px; font-size:12px;
  font-weight:700; letter-spacing:.02em; white-space:nowrap; }}
.pg-pill i {{ width:7px; height:7px; border-radius:50%; display:inline-block; }}
.pg-mono {{ font-family:{MONO}; font-size:12px; }}
.pg-banner {{ display:flex; gap:12px; align-items:center; border-radius:12px; padding:11px 16px; margin:4px 0 14px;
  font-size:13.5px; border:1px solid; }}
.pg-kpis {{ display:grid; grid-template-columns:repeat(auto-fit, minmax(165px, 1fr)); gap:14px; margin:2px 0 18px; }}
.pg-kpi {{ background:#fff; border:1px solid {LINE}; border-radius:14px; padding:16px 16px; display:flex; gap:12px;
  align-items:flex-start; min-height:104px; box-shadow:0 1px 2px rgba(29,26,22,.04); }}
.pg-kpi .ic {{ border-radius:12px; padding:10px; display:flex; }}
.pg-kpi .lb {{ font-size:12.5px; color:{MUTED}; font-weight:600; }}
.pg-kpi .vl {{ font-size:27px; font-weight:800; color:{INK}; line-height:1.15; margin:2px 0 3px; letter-spacing:-.02em; }}
.pg-kpi .vl.long {{ font-size:21px; }}
.pg-kpi .vl small {{ font-size:15px; color:{FAINT}; font-weight:700; }}
.pg-kpi .sb {{ font-size:11.5px; color:{FAINT}; }}
.pg-card-h {{ display:flex; align-items:baseline; gap:10px; margin-bottom:8px; }}
.pg-card-h b {{ font-size:15.5px; color:{INK}; }}
.pg-card-h span {{ font-size:12.5px; color:{FAINT}; }}
.pg-row {{ display:grid; grid-template-columns:minmax(150px,1.2fr) 2fr 120px; gap:14px; align-items:center;
  padding:7px 0; border-bottom:1px solid #f4efe8; font-size:13.5px; }}
.pg-row:last-child {{ border-bottom:0; }}
.pg-bar {{ height:8px; background:#f3ede5; border-radius:99px; overflow:hidden; }}
.pg-bar div {{ height:100%; border-radius:99px; }}
.pg-row .v {{ text-align:right; font-weight:700; color:{INK}; }}
.pg-row .v small {{ color:{FAINT}; font-weight:600; }}
.pg-chips {{ display:flex; flex-wrap:wrap; gap:6px; }}
.pg-dl {{ display:grid; grid-template-columns:150px 1fr; gap:6px 14px; font-size:13.5px; }}
.pg-dl dt {{ color:{FAINT}; font-weight:600; font-size:11px; letter-spacing:.08em; text-transform:uppercase; padding-top:2px; }}
.pg-dl dd {{ margin:0; color:{INK}; overflow-wrap:anywhere; }}
.pg-list {{ margin:0; padding-left:18px; font-size:13.5px; color:{INK}; }}
.pg-list li {{ margin:5px 0; }}
.pg-term {{ background:#17171f; color:#f4f1ec; border-radius:12px; padding:12px 16px; font-family:{MONO};
  font-size:12.5px; line-height:1.7; }}
.pg-term .p {{ color:#ffa500; }} .pg-term .ok {{ color:#3ddc97; }} .pg-term .ko {{ color:#ff6b5e; }}
</style>
"""


def inject():
    global _cards
    _cards = 0  # same keys on every rerun
    st.markdown(CSS, unsafe_allow_html=True)


def pill(text, tone="neutral", mono=False):
    fg, bg = TONES[tone]
    cls = "pg-pill pg-mono" if mono else "pg-pill"
    return f'<span class="{cls}" style="color:{fg};background:{bg}"><i style="background:{fg}"></i>{escape(str(text))}</span>'


def banner(text, tone="warn", ic="alert"):
    fg, bg = TONES[tone]
    st.markdown(f'<div class="pg-banner" style="color:{fg};background:{bg};border-color:{fg}33">{icon(ic)}'
                f'<div>{escape(text)}</div></div>', unsafe_allow_html=True)


def header(title, eyebrow, subtitle, pills_html=""):
    st.markdown(f'<div class="pg-eyebrow">pentestguard@lab<span>:~$</span> {escape(eyebrow)}</div>',
                unsafe_allow_html=True)
    st.title(title)
    st.markdown(f'<div class="pg-sub">{escape(subtitle)}</div>'
                + (f'<div class="pg-pills">{pills_html}</div>' if pills_html else ""), unsafe_allow_html=True)


def kpis(items):
    """items: (icon, label, value, sub, tone). `value` may contain a ' / total' part, shown smaller."""
    tiles = []
    for ic, label, value, sub, tone in items:
        fg, bg = TONES[tone]
        main, _, rest = str(value).partition(" / ")
        val = escape(main) + (f" <small>/ {escape(rest)}</small>" if rest else "")
        size = " long" if len(main) > 7 else ""
        tiles.append(f'<div class="pg-kpi"><div class="ic" style="color:{fg};background:{bg}">{icon(ic)}</div>'
                     f'<div><div class="lb">{escape(label)}</div><div class="vl{size}">{val}</div>'
                     f'<div class="sb">{escape(sub)}</div></div></div>')
    st.markdown(f'<div class="pg-kpis">{"".join(tiles)}</div>', unsafe_allow_html=True)


def card_title(title, subtitle=""):
    st.markdown(f'<div class="pg-card-h"><b>{escape(title)}</b><span>{escape(subtitle)}</span></div>',
                unsafe_allow_html=True)


_cards = 0


def card():
    """A white card. Streamlit adds an st-key-<key> class to keyed containers; the CSS styles st-key-card*."""
    global _cards
    _cards += 1
    return st.container(key=f"card{_cards}")


def progress_rows(rows):
    """rows: (label, ratio dict {num, den, value}, tone)."""
    out = []
    for label, r, tone in rows:
        fg = TONES[tone][0]
        if r["value"] is None:
            bar, val = "", "n/a"
        else:
            bar = f'<div style="width:{max(r["value"] * 100, 1.5):.1f}%;background:{fg}"></div>'
            val = f'{r["value"]:.0%}'
        out.append(f'<div class="pg-row"><div>{escape(label)}</div><div class="pg-bar">{bar}</div>'
                   f'<div class="v">{val} <small>({r["num"]}/{r["den"]})</small></div></div>')
    st.markdown("".join(out), unsafe_allow_html=True)


def chips(values, tone):
    return '<div class="pg-chips">' + "".join(pill(v, tone, mono=True) for v in values) + "</div>"


def definition_list(pairs):
    st.markdown('<dl class="pg-dl">' + "".join(f"<dt>{escape(k)}</dt><dd>{v}</dd>" for k, v in pairs) + "</dl>",
                unsafe_allow_html=True)


def bullet_list(items):
    st.markdown('<ul class="pg-list">' + "".join(f"<li>{escape(x)}</li>" for x in items) + "</ul>",
                unsafe_allow_html=True)


# ---------- tables ----------

LABELS = {
    "timestamp": "Horodatage", "request_ref": "Requête", "risk_tier": "Niveau", "decision": "Décision",
    "reason_code": "Motif", "control_mode": "Contrôle", "approval_ref": "Approbation", "policy_version": "Politique",
    "scope": "Portée", "status": "Statut", "task_ref": "Tâche", "category": "Catégorie", "supervisor_ref": "Superviseur",
    "justification": "Justification", "source": "Source", "acteur": "Acteur", "detail": "Détail", "ref": "Référence",
    "evidence_id": "Preuve", "original_name": "Fichier", "sensitivity": "Sensibilité", "test_mode": "Mode",
    "size_bytes": "Octets", "sha256": "SHA-256", "origin": "Origine", "collected_by": "Collectée par",
    "collected_at": "Collectée le", "derived_from": "Dérivée de", "derniere_verification": "Dernière vérification",
    "event_type": "Événement", "actor_ref": "Acteur", "note": "Note", "finding_id": "Constat", "field": "Champ",
    "original_claim": "Affirmation d'origine", "correction": "Correction", "reason": "Motif", "reviewer": "Relecteur",
    "report_id": "Version", "kind": "Type", "author": "Auteur", "model": "Modèle", "created_at": "Créée le",
    "based_on": "Fondée sur", "session_id": "Session", "roe_id": "RoE", "roe_version": "v", "target_ref": "Cible",
    "data_mode": "Données", "started_at": "Démarrée", "ended_at": "Terminée", "run_id": "Exécution",
    "configuration": "Config.", "created_by": "Par", "ground_truth_sha256": "Référentiel (sha256)",
    "titre": "Titre", "statut": "Statut", "cible": "Cible", "preuves": "Preuves", "corrections": "Corrections",
    "relecteur": "Relecteur", "versions": "Versions", "mesures": "Mesures", "résultat": "Résultat", "n": "#",
}
TONE_OF = {
    "allow_passive": "ok", "covered_by_task_approval": "ok", "covered_by_action_approval": "ok",
    "pending_task_approval": "warn", "pending_action_approval": "warn", "insufficient_info": "neutral", "deny": "crit",
    "approved": "ok", "rejected": "crit", "verified": "ok", "verification_failed": "crit", "OK": "ok",
    "EMPREINTE DIFFÉRENTE": "crit", "fichier absent": "crit", "confirmé": "ok", "correct mais non prouvé": "info",
    "à vérifier": "warn", "indéterminé": "neutral", "rejeté": "crit", "hors périmètre": "neutral",
    "confidential": "crit", "internal": "warn", "public": "ok", "synthetic": "warn", "real": "ok",
    "running": "ok", "finished": "info", "authorized": "info", "draft": "neutral", "suspended": "warn",
    "archived": "neutral", "N0": "neutral", "N1": "info", "N2": "warn", "N3": "crit",
}


def _cell_style(v):
    tone = TONE_OF.get(v) if isinstance(v, str) else None
    if not tone:
        return ""
    fg, bg = TONES[tone]
    return f"color:{fg};background-color:{bg};font-weight:600"


def show(df: pd.DataFrame, empty="Aucune donnée.", max_rows=20):
    if df.empty:
        st.caption(empty)
        return
    config = {c: st.column_config.Column(LABELS.get(c, c)) for c in df.columns}
    st.dataframe(df.style.map(_cell_style), hide_index=True, use_container_width=True, column_config=config,
                 height=35 * (min(len(df), max_rows) + 1) + 3)


# ---------- charts ----------

def style_fig(fig, height):
    fig.update_layout(height=height, paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
                      font=dict(family=FONT, size=12.5, color=INK), margin=dict(l=8, r=24, t=8, b=8),
                      hoverlabel=dict(bgcolor="#fff", font_color=INK, bordercolor=LINE), showlegend=False)
    fig.update_xaxes(gridcolor="#f1ebe3", zeroline=False, showline=False, tickfont=dict(color=MUTED))
    fig.update_yaxes(gridcolor="#f1ebe3", zeroline=False, showline=False, tickfont=dict(color=INK), automargin=True,
                     ticksuffix="  ")
    return fig


def hbar(labels, values, tones, height=None):
    import plotly.graph_objects as go
    fig = go.Figure(go.Bar(
        x=values, y=labels, orientation="h", text=values, textposition="outside", cliponaxis=False,
        marker=dict(color=[TONES[t][0] for t in tones], cornerradius=4, line=dict(color="#fff", width=2)),
        hovertemplate="%{y} : %{x}<extra></extra>"))
    fig.update_yaxes(autorange="reversed")
    fig.update_xaxes(showticklabels=False, showgrid=False, range=[0, max(values or [1]) * 1.18])
    return style_fig(fig, height or 40 + 38 * len(labels))


def plot(fig):
    st.plotly_chart(fig, use_container_width=True, theme=None, config={"displaylogo": False, "displayModeBar": False})
