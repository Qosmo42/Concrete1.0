"""Choose an execution route using comparable verified attempts."""

from contextlib import closing
from dataclasses import replace
import json
import sqlite3


def choose_route(task, journal, revision):
    if task.auto_cloud is None:
        return task, {"policy": "fixed", "reason": "explicit_configuration", "planner": task.planner}
    evidence = {}
    if task.auto_cloud:
        with closing(sqlite3.connect(journal.database)) as db:
            rows = db.execute(
                """SELECT submission.run, submission.data,
                          CASE WHEN result.event = 'failed' THEN 'proposal_rejected' ELSE result.event END
                   FROM events AS submission
                   JOIN events AS result ON result.run = submission.run
                   WHERE submission.event = 'queued'
                     AND (result.event IN ('review', 'verification_failed')
                          OR (result.event = 'failed' AND json_extract(result.data, '$.reason') = 'proposal_rejected'))
                     AND json_extract(submission.data, '$.revision') = ?
                     AND json_extract(submission.data, '$.task.repo') = ?
                     AND json_extract(submission.data, '$.task.objective') = ?
                   ORDER BY result.seq DESC""",
                (revision, str(task.repo), task.objective),
            )
            for run, data, status in rows:
                prior = json.loads(data)["task"]
                keys = ("model", "endpoint", "max_attempts", "max_seconds", "semantic_scope")
                sequences = ("files", "symbols", "verify", "read_only")
                if (prior.get("verification_only") or prior.get("editor", "ollama") != task.editor
                        or prior.get("verification_isolation", "trusted") != task.verification_isolation
                        or prior.get("verification_python_zip") != task.verification_python_zip
                        or prior.get("requirements", {}) != task.requirements
                        or any(prior.get(key) != getattr(task, key) for key in keys)
                        or any(tuple(prior.get(key, ())) != getattr(task, key) for key in sequences)
                        or tuple(map(tuple, prior.get("verify_additional", ()))) != task.verify_additional):
                    continue
                planner = prior.get("planner", "local")
                evidence.setdefault(planner, {"run": run, "result": status})
                if "local" in evidence and "codex-plus" in evidence:
                    break
    local = evidence.get("local", {})
    hybrid = evidence.get("codex-plus", {})
    comparable_failures = {"verification_failed", "proposal_rejected"}
    if not task.auto_cloud:
        reason = "cloud_not_authorized"
    elif local.get("result") == "review":
        reason = "local_verified"
    elif local.get("result") not in comparable_failures:
        reason = "no_comparable_local_failure"
    elif hybrid.get("result") in comparable_failures:
        reason = "hybrid_also_failed"
    else:
        reason = ("local_verification_failed" if local["result"] == "verification_failed"
                  else "local_proposal_rejected")
    planner = "codex-plus" if reason in {"local_verification_failed", "local_proposal_rejected"} else "local"
    return replace(task, planner=planner), {
        "policy": "auto", "reason": reason, "planner": planner, "evidence": evidence,
    }
