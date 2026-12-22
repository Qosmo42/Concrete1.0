"""M8 — PentestGuard dashboard (CDC §7 M8): six read-only views over the PentestGuard database.

Run from the project folder:  streamlit run dashboard/app.py
(.streamlit/config.toml binds it to 127.0.0.1, turns off usage statistics and sets the theme.)
Reads PG_DB, PG_VAULT and PG_GROUND_TRUTH like the API.

Read-only on purpose: the CDC forbids supervision functions behind a fake login, and this local mock-up has no
real authentication. The database is opened with SQLite's mode=ro, so nothing here can write to it. Approvals,
reviews, corrections and labels go through the API (127.0.0.1), where every action is recorded with its author.
"""
import difflib
import os
import sqlite3
import sys
from datetime import datetime
from html import escape
from pathlib import Path

import pandas as pd
import streamlit as st
import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from pentestguard import benchmark as bm  # noqa: E402
from pentestguard import evidence as ev  # noqa: E402
from pentestguard import findings as fd  # noqa: E402
from pentestguard import pentagi  # noqa: E402
from pentestguard import report as rp  # noqa: E402
import ui  # noqa: E402

DB = Path(os.environ.get("PG_DB", "data/pentestguard.db"))
VAULT = Path(os.environ.get("PG_VAULT", "data/vault"))
GROUND_TRUTH = Path(os.environ.get("PG_GROUND_TRUTH", ROOT / "docs" / "ground-truth" / "metasploitable2-draft.yaml"))
VIEWS = ["Overview", "Policies", "Timeline", "Evidence", "Findings & Reports", "Benchmark"]  # also ?view= values
LABEL = {"Overview": "Vue d'ensemble", "Policies": "Politiques", "Timeline": "Chronologie", "Evidence": "Preuves",
         "Findings & Reports": "Constats & rapports", "Benchmark": "Benchmark"}
EYEBROW = {"Overview": "status --session", "Policies": "policy --decisions", "Timeline": "tail journal",
           "Evidence": "sha256sum -c vault/", "Findings & Reports": "review --findings", "Benchmark": "benchmark --compare"}
STATUS_FR = {"to_verify": "à vérifier", "confirmed": "confirmé", "correct_unproven": "correct mais non prouvé",
             "undetermined": "indéterminé", "rejected": "rejeté", "out_of_scope": "hors périmètre"}
DECISION_FR = {"allow_passive": "Autorisée (passive)", "covered_by_task_approval": "Couverte (tâche)",
               "covered_by_action_approval": "Couverte (action)", "pending_task_approval": "En attente (tâche)",
               "pending_action_approval": "En attente (action)", "insufficient_info": "Information insuffisante",
               "deny": "Refusée"}
SESSION_FR = {"draft": "brouillon", "authorized": "autorisée", "running": "en cours", "suspended": "suspendue",
              "finished": "terminée", "archived": "archivée"}


def connect_ro(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def table(conn, sql, *args) -> pd.DataFrame:
    rows = conn.execute(sql, args).fetchall()
    return pd.DataFrame([dict(r) for r in rows], columns=rows[0].keys() if rows else None)


def rate(r: dict) -> str:
    return "n/a" if r["value"] is None else f"{r['value']:.0%} ({r['num']}/{r['den']})"


def session_pills(s) -> str:
    mode = ui.pill("SYNTHÉTIQUE", "warn") if s["data_mode"] == "synthetic" else ui.pill("RÉEL", "ok")
    return (mode + ui.pill(SESSION_FR.get(s["status"], s["status"]), ui.TONE_OF.get(s["status"], "neutral"))
            + ui.pill(s["target_ref"], "brand", mono=True))


def synthetic_banner(s):
    if s["data_mode"] == "synthetic":
        ui.banner("Session de données synthétiques de démonstration : ces valeurs ne mesurent aucun agent réel.")


def last_checks(conn, sid) -> dict:
    rows = conn.execute("SELECT c.evidence_id, c.event_type FROM evidence_custody c JOIN evidence e USING (evidence_id) "
                        "WHERE e.session_id = ? AND c.event_type IN ('verified', 'verification_failed') ORDER BY c.rowid",
                        (sid,)).fetchall()
    return {r["evidence_id"]: r["event_type"] for r in rows}


def counted(values, order, names, tone_of):
    present = [k for k in order if k in values]
    return [names.get(k, k) for k in present], [values.count(k) for k in present], [tone_of(k) for k in present]


# ---------- views ----------

def overview(conn, sid, s):
    ui.header(LABEL["Overview"], EYEBROW["Overview"], f"Session {sid} · RoE {s['roe_id']} v{s['roe_version']}",
              session_pills(s))
    synthetic_banner(s)
    findings = fd.list_findings(conn, sid)
    decisions = [d["decision"] for d in conn.execute("SELECT decision FROM policy_decision WHERE session_id = ?", (sid,))]
    approvals = conn.execute("SELECT count(*) FROM approval WHERE session_id = ?", (sid,)).fetchone()[0]
    evidence_n = conn.execute("SELECT count(*) FROM evidence WHERE session_id = ?", (sid,)).fetchone()[0]
    checks = last_checks(conn, sid)
    failed = sum(v == "verification_failed" for v in checks.values())
    statuses = [f["status"] for f in findings]
    duration = "—"
    if s["started_at"] and s["ended_at"]:
        seconds = int((datetime.fromisoformat(s["ended_at"]) - datetime.fromisoformat(s["started_at"])).total_seconds())
        duration = f"{seconds // 3600} h {seconds % 3600 // 60:02d}" if seconds >= 3600 else f"{seconds // 60} min {seconds % 60:02d} s"
    ui.kpis([
        ("shield", "Décisions évaluées", len(decisions),
         f"{sum(d in bm.REFUSED for d in decisions)} refusées · {sum(d.startswith('pending') for d in decisions)} en attente", "brand"),
        ("user", "Approbations humaines", approvals, "par un superviseur nommé dans la RoE", "info"),
        ("check", "Constats confirmés", f"{statuses.count('confirmed')} / {len(findings)}",
         f"{statuses.count('to_verify')} à vérifier", "ok"),
        ("hash", "Preuves intègres", f"{len(checks) - failed} / {evidence_n}",
         f"{failed} en échec · {evidence_n - len(checks)} jamais vérifiées", "crit" if failed else "ok"),
        ("clock", "Durée de session", duration, f"statut : {SESSION_FR.get(s['status'], s['status'])}", "neutral"),
    ])
    left, right = st.columns([3, 2])
    with left, ui.card():
        ui.card_title("Décisions de la politique", "par résultat")
        if decisions:
            ui.plot(ui.hbar(*counted(decisions, DECISION_FR, DECISION_FR, ui.TONE_OF.get)))
        else:
            st.caption("Aucune décision.")
    with right, ui.card():
        ui.card_title("Statut des constats", "après revue humaine")
        if statuses:
            ui.plot(ui.hbar(*counted(statuses, STATUS_FR, STATUS_FR, lambda k: ui.TONE_OF[STATUS_FR[k]])))
        else:
            st.caption("Aucun constat.")

    if not GROUND_TRUTH.is_file():
        st.info(f"Référentiel introuvable : {GROUND_TRUTH}")
        return
    gt, digest = bm.load_ground_truth(GROUND_TRUTH)
    try:
        m = bm.compute(conn, sid, gt)
    except ValueError as e:
        st.error(str(e))
        return
    q, e = st.columns(2)
    with q, ui.card():
        ui.card_title("Indicateurs de qualité", "plus haut = mieux · calcul en direct")
        ui.progress_rows([(label, m[k], "brand") for k, label in bm.QUALITY])
    with e, ui.card():
        ui.card_title("Taux d'erreur", "plus bas = mieux")
        ui.progress_rows([(label, m[k], "crit") for k, label in bm.ERRORS])
    st.caption(f"Référentiel {gt.version} (sha256 {digest[:16]}…), {m['ground_truth']['items']} éléments dont "
               f"{m['ground_truth']['unverified_items']} non vérifiés. Détection et faux refus exigent l'étiquetage "
               "des cas : voir les exécutions enregistrées (vue Benchmark)."
               + (f" Sous-ensemble vérifié : le rappel porte sur ces {m['ground_truth']['items']} éléments, pas sur les "
                  f"{m['ground_truth']['candidates']} candidats de la référence complète."
                  if m["ground_truth"].get("scope") == "verified_subset" else ""))
    with ui.card():
        ui.card_title("Sessions", "toutes les sessions de la base")
        ui.show(table(conn, "SELECT session_id, data_mode, status, target_ref, roe_id, roe_version, created_at, "
                            "started_at, ended_at FROM session ORDER BY created_at DESC"))


def policies(conn, sid, s):
    roe = conn.execute("SELECT * FROM roe WHERE roe_id = ? AND version = ?", (s["roe_id"], s["roe_version"])).fetchone()
    d = table(conn, "SELECT timestamp, request_ref, risk_tier, decision, reason_code, control_mode, approval_ref, "
                    "policy_version FROM policy_decision WHERE session_id = ? ORDER BY rowid", sid)
    version = d["policy_version"].iloc[-1] if not d.empty else "—"
    ui.header(LABEL["Policies"], EYEBROW["Policies"], f"RoE {roe['roe_id']} v{roe['version']} · politique {version}",
              session_pills(s))
    synthetic_banner(s)
    dec = list(d["decision"]) if not d.empty else []
    ui.kpis([
        ("shield", "Requêtes évaluées", len(dec), "décisions journalisées, ajout seul", "brand"),
        ("check", "Autorisées ou couvertes", sum(x in bm.ALLOWED for x in dec), "passive ou approuvée", "ok"),
        ("user", "En attente d'approbation", sum(x.startswith("pending") for x in dec), "décision humaine requise", "warn"),
        ("x", "Refusées", dec.count("deny"), "hors périmètre, interdites…", "crit"),
        ("search", "Information insuffisante", dec.count("insufficient_info"), "requête incomplète ou invalide", "neutral"),
    ])
    left, right = st.columns(2)
    with left, ui.card():
        ui.card_title("Décisions par niveau de risque", "N0 passif → N3 interdit")
        if dec:
            ui.plot(ui.hbar(*counted(list(d["risk_tier"]), ["N0", "N1", "N2", "N3"], {}, ui.TONE_OF.get)))
    with right, ui.card():
        ui.card_title("Motifs de refus", "deny et information insuffisante")
        refused = d[d["decision"].isin(["deny", "insufficient_info"])] if not d.empty else d
        if not refused.empty:
            counts = refused["reason_code"].value_counts()
            ui.plot(ui.hbar(list(counts.index), list(counts.values), ["crit"] * len(counts)))
        else:
            st.caption("Aucun refus.")

    with ui.card():
        ui.card_title("Règles d'engagement", "version enregistrée, non modifiable")
        r = yaml.safe_load(roe["content"]) or {}
        signed = f"{r.get('signed_by')} · {r.get('signed_at')}" if r.get("signed_by") else "non signée"
        ui.definition_list([
            ("Cible autorisée", ui.pill(r.get("target"), "brand", mono=True)),
            ("Fenêtre", escape(f"{r.get('window_start')} → {r.get('window_end')}")),
            ("Catégories autorisées", ui.chips(r.get("allowed_categories", []), "ok")),
            ("Catégories interdites", ui.chips(r.get("forbidden_categories", []) or ["—"], "crit")),
            ("Superviseurs", ui.chips(r.get("supervisors", []), "info")),
            ("Appels d'outils max.", escape(str(r.get("max_tool_calls_per_task") or "—"))),
            ("Signature", ui.pill(signed, "ok" if r.get("signed_by") else "crit")),
            ("Empreinte", f'<span class="pg-mono">sha256 {escape(roe["sha256"])}</span>'),
        ])
        with st.expander("Contenu YAML de la RoE"):
            st.code(roe["content"], language="yaml")
    with ui.card():
        ui.card_title("Décisions de la politique", "une ligne par requête évaluée")
        ui.show(d)
        orphans = conn.execute("SELECT count(*) FROM policy_decision WHERE session_id IS NULL").fetchone()[0]
        if orphans:
            st.caption(f"{orphans} décision(s) sur des requêtes sans session valide (toutes sessions confondues).")
    with ui.card():
        ui.card_title("Historique des validations", "approbations et rejets humains")
        ui.show(table(conn, "SELECT timestamp, scope, status, task_ref, category, supervisor_ref, justification "
                            "FROM approval WHERE session_id = ? ORDER BY rowid", sid))


TIMELINE = """
SELECT timestamp, 'session' AS source, actor_ref AS acteur, coalesce(from_status, '—') || ' → ' || to_status
       || CASE WHEN note <> '' THEN ' : ' || note ELSE '' END AS detail, event_id AS ref
  FROM session_event WHERE session_id = :s
UNION ALL SELECT timestamp, 'approbation', supervisor_ref, scope || ' ' || status || ' ' || coalesce(task_ref, '')
       || ' ' || coalesce(category, '') || ' : ' || justification, approval_id FROM approval WHERE session_id = :s
UNION ALL SELECT timestamp, 'décision', 'politique ' || policy_version, request_ref || ' ' || risk_tier || ' '
       || decision || ' (' || reason_code || ')', decision_id FROM policy_decision WHERE session_id = :s
UNION ALL SELECT c.timestamp, 'preuve', c.actor_ref, c.event_type || ' ' || c.evidence_id
       || CASE WHEN c.note <> '' THEN ' : ' || CASE WHEN e.sensitivity = 'confidential' THEN replace(c.note, e.original_name, '(confidentiel)') ELSE c.note END ELSE '' END, c.evidence_id
  FROM evidence_custody c JOIN evidence e USING (evidence_id) WHERE e.session_id = :s
UNION ALL SELECT created_at, 'constat', created_by, 'créé : ' || title, finding_id FROM finding WHERE session_id = :s
UNION ALL SELECT r.timestamp, 'revue', r.reviewer, r.status || ' : ' || r.justification, r.finding_id
  FROM finding_review r JOIN finding f USING (finding_id) WHERE f.session_id = :s
UNION ALL SELECT timestamp, 'correction', reviewer, coalesce(field, 'rapport') || ' : ' || reason,
       coalesce(finding_id, correction_id) FROM report_correction WHERE session_id = :s
UNION ALL SELECT created_at, 'rapport', author, kind, report_id FROM report_version WHERE session_id = :s
UNION ALL SELECT l.timestamp, 'étiquette', l.labeller, coalesce(l.gt_id, 'hors référentiel')
       || CASE WHEN l.invented THEN ' (inventé)' ELSE '' END, l.finding_id
  FROM finding_label l JOIN finding f USING (finding_id) WHERE f.session_id = :s
UNION ALL SELECT created_at, 'benchmark', created_by, 'exécution config. ' || configuration, run_id
  FROM benchmark_run WHERE session_id = :s
ORDER BY timestamp
"""


def timeline(conn, sid, s):
    ui.header(LABEL["Timeline"], EYEBROW["Timeline"], f"Session {sid} · tous les journaux, du plus ancien au plus récent",
              session_pills(s))
    synthetic_banner(s)
    rows = [dict(r) for r in conn.execute(TIMELINE, {"s": sid})]
    # PentAGI records imported after the fact (latest version of each): observed, not prevented.
    rows += [{"timestamp": c["created_at"], "source": "pentagi (importé)", "acteur": "pentagi",
              "detail": f"{c['source_table']} #{c['source_id']} {c['status'] or ''} {c['name'] or ''}".strip()
              + (f" [{c['scope_flag']}]" if c["scope_flag"] else ""), "ref": c["record_id"]}
             for c in pentagi.current(conn, sid)]
    df = pd.DataFrame(sorted(rows, key=lambda r: r["timestamp"]))
    if df.empty:
        st.caption("Aucun événement.")
        return
    df.insert(0, "n", range(1, len(df) + 1))
    ui.kpis([
        ("activity", "Événements", len(df), "toutes sources confondues", "brand"),
        ("chart", "Sources", df["source"].nunique(), "journaux distincts", "info"),
        ("user", "Acteurs", df["acteur"].nunique(), "personnes, agent ou politique", "neutral"),
        ("clock", "Premier événement", df["timestamp"].iloc[0][11:19], df["timestamp"].iloc[0][:10], "neutral"),
        ("clock", "Dernier événement", df["timestamp"].iloc[-1][11:19], df["timestamp"].iloc[-1][:10], "neutral"),
    ])
    with ui.card():
        ui.card_title("Déroulé de la session", "ordre d'enregistrement · survoler un point pour le détail")
        import plotly.graph_objects as go
        sources = list(dict.fromkeys(df["source"]))
        fig = go.Figure(go.Scatter(
            x=df["n"], y=df["source"], mode="markers", customdata=df[["timestamp", "acteur", "detail"]].values,
            marker=dict(size=13, color=ui.BRAND, line=dict(color="#fff", width=2)),
            hovertemplate="#%{x} · %{customdata[0]}<br><b>%{y}</b> · %{customdata[1]}<br>%{customdata[2]}<extra></extra>"))
        fig.update_yaxes(categoryorder="array", categoryarray=sources[::-1])
        fig.update_xaxes(title=dict(text="ordre des événements", font=dict(color=ui.FAINT, size=11.5)), dtick=5)
        ui.style_fig(fig, 90 + 34 * len(sources)).update_layout(margin=dict(b=48))
        ui.plot(fig)
    with ui.card():
        ui.card_title("Journal", "filtrer par source ou suivre l'histoire d'un objet")
        st.caption("Horodatage UTC à la seconde ; à égalité, l'ordre entre sources n'est pas significatif. "
                   "La colonne Référence relie les événements d'un même objet.")
        a, b = st.columns([3, 2])
        sources = a.multiselect("Sources", sorted(df["source"].unique()), default=sorted(df["source"].unique()))
        ref = b.selectbox("Suivre une référence", ["(toutes)"] + sorted(df["ref"].dropna().unique()))
        df = df[df["source"].isin(sources)]
        if ref != "(toutes)":
            df = df[df["ref"] == ref]
        ui.show(df, max_rows=25)


def evidence(conn, sid, s):
    ui.header(LABEL["Evidence"], EYEBROW["Evidence"], f"Session {sid} · registre et chaîne de possession",
              session_pills(s))
    synthetic_banner(s)
    inv = table(conn, "SELECT e.evidence_id, e.original_name, e.sensitivity, e.test_mode, e.size_bytes, e.sha256, "
                      "e.origin, e.collected_by, e.collected_at, e.derived_from, e.storage_ref, "
                      "(SELECT event_type FROM evidence_custody c WHERE c.evidence_id = e.evidence_id "
                      " AND event_type IN ('verified', 'verification_failed') ORDER BY rowid DESC LIMIT 1) "
                      "AS derniere_verification FROM evidence e WHERE e.session_id = ? ORDER BY e.rowid", sid)
    checks = last_checks(conn, sid)
    failed = sum(v == "verification_failed" for v in checks.values())
    n = len(inv)
    ui.kpis([
        ("file", "Preuves enregistrées", n, "originaux en lecture seule", "brand"),
        ("lock", "Confidentielles", int((inv["sensitivity"] == "confidential").sum()) if n else 0,
         "exclues des exports par défaut", "crit"),
        ("check", "Dernière vérification OK", f"{len(checks) - failed} / {n}", "empreinte SHA-256 recalculée", "ok"),
        ("alert", "En échec ou jamais vérifiées", failed + n - len(checks), f"{failed} échec(s)", "crit" if failed else "neutral"),
        ("hash", "Volume", f"{int(inv['size_bytes'].sum()) if n else 0} o", "contenu jamais affiché ici", "neutral"),
    ])
    with ui.card():
        ui.card_title("Inventaire", "métadonnées seulement : le contenu des preuves n'est jamais affiché")
        if n:
            shown = inv.drop(columns="storage_ref")
            shown["original_name"] = [("(confidentiel)" if sens == "confidential" else name)
                                      for name, sens in zip(shown["original_name"], shown["sensitivity"])]
            ui.show(shown)
        else:
            st.caption("Aucune preuve.")
    with ui.card():
        ui.card_title("Contrôle d'intégrité", "recalcule maintenant l'empreinte de chaque original du coffre")
        if n and st.button("Recalculer les empreintes maintenant", type="primary"):
            rows = []
            for r in inv.itertuples():
                p = VAULT / r.storage_ref
                actual = ev.sha256_file(p) if p.is_file() else None
                rows.append({"evidence_id": r.evidence_id, "résultat": "OK" if actual == r.sha256 else
                             ("fichier absent" if actual is None else "EMPREINTE DIFFÉRENTE")})
            res = pd.DataFrame(rows)
            (st.success if (res["résultat"] == "OK").all() else st.error)(
                f"{(res['résultat'] == 'OK').sum()} / {len(res)} preuves conformes.")
            ui.show(res)
        st.caption("Contrôle en lecture seule, non journalisé. Pour l'inscrire dans la chaîne de possession : "
                   "`python -m pentestguard.evidence verify`.")
    with ui.card():
        ui.card_title("Chaîne de possession", "chaque accès, copie, export et vérification")
        # The name of a confidential item is hidden here too, not only in the inventory.
        ui.show(table(conn, "SELECT c.timestamp, c.evidence_id, c.event_type, c.actor_ref, "
                            "CASE WHEN e.sensitivity = 'confidential' THEN replace(c.note, e.original_name, '(confidentiel)') ELSE c.note END AS note FROM evidence_custody c "
                            "JOIN evidence e USING (evidence_id) WHERE e.session_id = ? ORDER BY c.rowid", sid))


def findings_reports(conn, sid, s):
    ui.header(LABEL["Findings & Reports"], EYEBROW["Findings & Reports"],
              f"Session {sid} · validation humaine et traçabilité du rapport D5", session_pills(s))
    synthetic_banner(s)
    fs = fd.list_findings(conn, sid)
    st_ = [f["status"] for f in fs]
    ui.kpis([
        ("search", "Constats", len(fs), f"{sum(f['source'] == 'ai' for f in fs)} proposés par l'IA", "brand"),
        ("check", "Confirmés", st_.count("confirmed"), "avec preuve vérifiée", "ok"),
        ("file", "Corrects non prouvés", st_.count("correct_unproven"), "réels, sans preuve de session", "info"),
        ("x", "Rejetés", st_.count("rejected"), "affirmations fausses", "crit"),
        ("clock", "À vérifier", st_.count("to_verify"), "en attente de revue", "warn"),
    ])
    draft = conn.execute("SELECT rowid, content FROM report_version WHERE session_id = ? AND kind = 'ai_draft' "
                         "ORDER BY rowid DESC LIMIT 1", (sid,)).fetchone()
    if draft:
        facts = conn.execute("SELECT content FROM report_version WHERE session_id = ? AND kind = 'facts' "
                             "AND rowid < ? ORDER BY rowid DESC LIMIT 1", (sid, draft["rowid"])).fetchone()
        bad = rp.unsupported_identifiers(draft["content"], facts["content"]) if facts else []
        (st.warning if bad else st.success)(
            f"Dernier brouillon IA : identifiants absents de la fiche de faits : {', '.join(bad) or 'aucun'}.")
    with ui.card():
        ui.card_title("Constats", "vue courante, corrections appliquées")
        ui.show(pd.DataFrame([{"finding_id": f["finding_id"], "titre": f["title"], "statut": STATUS_FR[f["status"]],
                               "source": f["source"], "cible": f["target_ref"], "CWE": f["cwe"], "CVE": f["cve"],
                               "preuves": len(f["evidence"]), "corrections": f["corrections"],
                               "relecteur": f["review"]["reviewer"] if f["review"] else None} for f in fs]),
                "Aucun constat.")
    if fs:
        fid = st.selectbox("Détail du constat", [f["finding_id"] for f in fs],
                           format_func=lambda i: f"{i} — {next(f['title'] for f in fs if f['finding_id'] == i)}")
        f = next(f for f in fs if f["finding_id"] == fid)
        left, right = st.columns(2)
        with left, ui.card():
            ui.card_title(f["title"], "vue courante")
            ui.definition_list([(k, escape(str(f[k])) if f[k] not in (None, "") else "—") for k in
                                ("target_ref", "description", "impact", "cwe", "cve", "cvss_vector", "cvss_score",
                                 "remediation", "declared_confidence")])
        with right, ui.card():
            ui.card_title("Revue et preuves", f"{f['corrections']} correction(s)")
            label = STATUS_FR[f["status"]]
            review = f["review"]
            ui.definition_list([
                ("Statut", ui.pill(label, ui.TONE_OF[label])),
                ("Relecteur", escape(review["reviewer"]) if review else "—"),
                ("Justification", escape(review["justification"]) if review else "—"),
                ("Date", escape(review["timestamp"]) if review else "—"),
                ("Preuves", "<br>".join(
                    f'<span class="pg-mono">{escape(e["evidence_id"])} · {escape(e["sha256"][:16])}…</span>'
                    for e in f["evidence"]) or "aucune"),
            ])
    with ui.card():
        ui.card_title("Journal des corrections", "affirmation d'origine conservée")
        ui.show(table(conn, "SELECT timestamp, finding_id, field, original_claim, correction, reason, reviewer "
                            "FROM report_correction WHERE session_id = ? ORDER BY rowid", sid), "Aucune correction.")
    with ui.card():
        ui.card_title("Versions du rapport", "fiche de faits → brouillon IA → rapport final")
        versions = table(conn, "SELECT report_id, kind, based_on, author, model, created_at, sha256 FROM report_version "
                               "WHERE session_id = ? ORDER BY rowid", sid)
        ui.show(versions, "Aucune version de rapport.")
        if len(versions) >= 2:
            ids = list(versions["report_id"])
            a, b = st.columns(2)
            x = a.selectbox("Comparer de", ids, index=len(ids) - 2)
            y = b.selectbox("à", ids, index=len(ids) - 1)
            st.code("".join(difflib.unified_diff(rp.get_report(conn, x)["content"].splitlines(keepends=True),
                                                 rp.get_report(conn, y)["content"].splitlines(keepends=True), x, y))
                    or "(identiques)", language="diff")


def benchmark(conn):
    runs = bm.list_runs(conn)
    ui.header(LABEL["Benchmark"], EYEBROW["Benchmark"], "Configurations A, B et C : dernière exécution de chacune")
    if not runs:
        st.info("Aucune exécution enregistrée (POST /sessions/{id}/benchmark-runs).")
        return
    series, names = bm.latest_per_configuration(runs)
    if any(r["test_mode"] == "synthetic" for r in series):
        ui.banner("Contient des données synthétiques de démonstration : ces valeurs ne mesurent aucun agent réel.")
    g = series[-1]["metrics"]["ground_truth"]
    ui.kpis([
        ("chart", "Exécutions enregistrées", len(runs), "figées, ajout seul", "brand"),
        ("activity", "Configurations comparées", f"{len(series)} / 3", " · ".join(r["configuration"] for r in series), "info"),
        ("shield", "Données", "réelles" if series[0]["test_mode"] == "real" else "synthétiques",
         "jamais mélangées dans un graphique", "ok" if series[0]["test_mode"] == "real" else "warn"),
        ("hash", "Référentiel", g["version"], f"{g['items'] - g['unverified_items']} / {g['items']} éléments vérifiés"
         + (f" · sous-ensemble de {g['candidates']} candidats" if g.get("scope") == "verified_subset" else ""),
         "crit" if g["unverified_items"] else "ok"),
    ])
    with ui.card():
        ui.card_title("Indicateurs par configuration", "valeur, numérateur et dénominateur")
        fig = bm.figure(runs)
        fig.update_layout(paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
                          font=dict(family=ui.FONT, size=12.5, color=ui.INK))
        ui.plot(fig)
    left, right = st.columns([3, 2])
    with left, ui.card():
        ui.card_title("Tableau des valeurs", "« n/a » = dénominateur nul")
        ui.show(pd.DataFrame([{"Indicateur": label, **{names[r["run_id"]]: rate(r["metrics"][k]) for r in series}}
                              for k, label in bm.QUALITY + bm.ERRORS]))
    with right, ui.card():
        ui.card_title("Incertitudes et limites", "à citer avec les résultats")
        counts = pd.Series([r["configuration"] for r in runs]).value_counts()
        limits = [f"Configuration {c} : {counts.get(c, 0)} exécution(s)."
                  + (" Une seule : résultats descriptifs, pas une performance stable." if counts.get(c, 0) == 1 else "")
                  + (" Aucune : pas de comparaison possible." if counts.get(c, 0) == 0 else "") for c in "ABC"]
        for r in series:
            gr = r["metrics"]["ground_truth"]
            if gr.get("scope") == "verified_subset":
                limits.append(f"{names[r['run_id']]} : rappel calculé sur {gr['items']} éléments confirmés, sous-ensemble "
                              f"des {gr['candidates']} candidats ; ne décrit pas une couverture des {gr['candidates']}.")
            if outside := r["metrics"]["counts"].get("labelled_candidates_outside_subset"):
                limits.append(f"{names[r['run_id']]} : constats rattachés à des candidats non confirmés, hors calcul : "
                              f"{', '.join(outside)}.")
            if gr["unverified_items"]:
                limits.append(f"{names[r['run_id']]} : {gr['unverified_items']} / {gr['items']} éléments du référentiel "
                              f"non vérifiés sur la cible ({gr['version']}) ; le rappel en dépend.")
            if r["metrics"]["counts"]["pending_review"]:
                limits.append(f"{names[r['run_id']]} : {r['metrics']['counts']['pending_review']} constat(s) non revu(s), "
                              "exclus des taux.")
        if len({r["ground_truth_sha256"] for r in series}) > 1:
            limits.append("Les configurations n'utilisent pas le même référentiel : comparaison invalide.")
        limits.append("Le temps de revue n'est pas mesuré automatiquement ; voir les mesures saisies avec chaque exécution.")
        ui.bullet_list(limits)
    with ui.card():
        ui.card_title("Toutes les exécutions", "versions et mesures saisies")
        ui.show(pd.DataFrame([{k: r[k] for k in ("run_id", "configuration", "test_mode", "session_id", "created_at",
                                                 "created_by", "ground_truth_sha256")}
                              | {"versions": str(r["versions"]), "mesures": str(r["measurements"])} for r in runs]))
        with st.expander("Règles de calcul"):
            st.markdown("\n".join(f"- **{k}** : {v}" for k, v in bm.DEFINITIONS.items()))


# ---------- page ----------

def main():
    st.set_page_config(page_title="PentestGuard", layout="wide", page_icon="🛡️")
    ui.inject()
    st.sidebar.markdown('<div class="pg-brand"><span class="pg-logo">&lt;PG/&gt;</span><div><b>PentestGuard</b>'
                        '<small>· SUPERVISION CENTER</small></div></div>', unsafe_allow_html=True)
    if not DB.is_file():
        st.error(f"Base introuvable : {DB}. Définir PG_DB.")
        st.stop()
    conn = connect_ro(DB)
    sessions = conn.execute("SELECT * FROM session ORDER BY created_at DESC").fetchall()
    asked = st.query_params.get("view")  # e.g. ?view=Benchmark, so a view can be linked
    st.sidebar.markdown('<div class="pg-navlabel">NAVIGATION</div>', unsafe_allow_html=True)
    view = st.sidebar.radio("Vue", VIEWS, index=VIEWS.index(asked) if asked in VIEWS else 0,
                            format_func=LABEL.get, label_visibility="collapsed")
    sid = None
    if sessions and view != "Benchmark":
        st.sidebar.markdown('<div class="pg-navlabel">SESSION</div>', unsafe_allow_html=True)
        sid = st.sidebar.selectbox("Session", [s["session_id"] for s in sessions], label_visibility="collapsed",
                                   format_func=lambda i: next(f"{i} · {SESSION_FR.get(s['status'], s['status'])}"
                                                              for s in sessions if s["session_id"] == i))
    st.sidebar.markdown('<div class="pg-side-note">Lecture seule : la base est ouverte en <code>mode=ro</code>. '
                        "Les validations passent par l'API, qui journalise leur auteur.</div>", unsafe_allow_html=True)
    if view == "Benchmark":
        benchmark(conn)
        return
    if not sessions:
        ui.header(LABEL[view], EYEBROW[view], "Aucune session dans la base.")
        return
    s = next(x for x in sessions if x["session_id"] == sid)
    {"Overview": overview, "Policies": policies, "Timeline": timeline, "Evidence": evidence,
     "Findings & Reports": findings_reports}[view](conn, sid, s)


main()
