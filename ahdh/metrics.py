"""Read comparable timing and model usage from the task journal."""

from collections import defaultdict
import time

from .lifecycle import TERMINAL


RESULT_LABELS = {
    "queued": "en cola", "running": "en curso", "cancel_requested": "cancelando",
    "review": "en revisión", "checked": "verificación aprobada", "applied": "aplicada", "verification_failed": "falló pruebas",
    "planner_blocked": "plan bloqueado", "failed": "fallida", "cancelled": "cancelada",
    "interrupted": "interrumpida", "stale": "Git cambió", "timed_out": "plazo agotado",
    "dependency_failed": "falló una dependencia", "unknown": "sin estado",
}


def seconds(ns):
    return round(ns / 1e9, 6)


def observed_total(rows, field, calls):
    values = [row[field] for row in rows if type(row.get(field)) is int]
    if not calls:
        return 0
    return sum(values) if values else None


def model_usage(calls, usage, timings, fields):
    calls = max(calls, len(usage), len(timings))
    reported = sum(type(row.get(fields[0])) is int and type(row.get(fields[1])) is int for row in usage)
    elapsed = observed_total(timings, "elapsed_ns", calls)
    return {
        "calls": calls,
        "requests_with_token_counts": reported,
        "input_tokens": observed_total(usage, fields[0], calls),
        "output_tokens": observed_total(usage, fields[1], calls),
        "cached_input_tokens": observed_total(usage, fields[2], calls),
        "seconds": seconds(elapsed) if elapsed is not None and len(timings) == calls else None,
    }


def semantic_usage(events, requests, responses, timings):
    def call_count(event):
        if "calls" in event:
            return event["calls"]
        if "model" not in event:
            return 0
        return 2 if "catalog" in event and event.get("eligible_files", 0) > 12 else 1

    calls = len(requests) if requests else sum(map(call_count, events))
    usage = responses if requests else events
    reported = sum(event.get("requests_with_token_counts", 1 if requests else call_count(event))
                   for event in usage if type(event.get("input_tokens")) is int
                   and type(event.get("output_tokens")) is int)
    elapsed_ns = observed_total(timings or events, "elapsed_ns", calls or len(timings))
    return {
        "calls": calls,
        "requests_with_token_counts": reported,
        "input_tokens": observed_total(usage, "input_tokens", calls),
        "output_tokens": observed_total(usage, "output_tokens", calls),
        "seconds": seconds(elapsed_ns) if elapsed_ns is not None else None,
    }


def combined_usage(editor, search):
    if not search["calls"]:
        return editor

    def total(field):
        values = [usage[field] for usage in (editor, search) if usage[field] is not None]
        return sum(values) if values else None

    return {**editor, "calls": total("calls"),
            "requests_with_token_counts": total("requests_with_token_counts"),
            "input_tokens": total("input_tokens"), "output_tokens": total("output_tokens"),
            "cached_input_tokens": None, "server_seconds": None,
            "seconds": round(total("seconds"), 6) if editor["seconds"] is not None
            and search["seconds"] is not None else None}


def elapsed(start, end):
    return round(max(0, end - start), 6) if start is not None and end is not None else None


def read_metrics(journal, run):
    timeline = journal.timed_events(run)
    if not timeline:
        raise ValueError(f"No se encontró la ejecución {run}.")
    events = defaultdict(list)
    for event, stamp in timeline:
        events[event["event"]].append((event, stamp))

    def records(kind):
        return [event for event, _ in events[kind]]

    def first(kind):
        return events[kind][0] if events[kind] else ({}, None)

    queued, submitted = first("queued")
    started, started_at = first("started")
    _, dispatched_at = first("dispatched")
    begin = dispatched_at if dispatched_at is not None else started_at
    terminal, ended = next(((e, ts) for e, ts in timeline if e["event"] in TERMINAL), ({}, None))
    now = time.time()
    outcome = terminal.get("event") or (
        "cancel_requested" if events["cancel_requested"] else
        "running" if begin is not None else "queued" if submitted is not None else "unknown"
    )
    _, applied_at = first("applied")
    if applied_at is not None:
        outcome = "applied"
    _, review_at = first("review")
    approved_at = next((stamp for _, stamp in reversed(events["approved"])
                        if applied_at is not None and stamp <= applied_at), None)
    review_end = approved_at if approved_at is not None else applied_at
    if review_end is None:
        review_end = now
    task = queued.get("task", {})
    planner = task.get("planner", started.get("planner", "codex-plus" if events["plan"] else "local"))
    plans = records("plan")
    proposals = records("proposal")
    cloud_proposals = [e for e in proposals if e.get("provider") == "codex-plus"]
    edit_requests = records("editing")
    cloud_attempts = sum(e.get("provider") == "codex-plus" for e in edit_requests)
    blocked = records("cloud_preflight_blocked")
    blocked_edits = {e["attempt"] for e in blocked if e["stage"] == "editing"}
    planning_blocked = any(e["stage"] == "planning" for e in blocked)
    cloud_calls = max(0, cloud_attempts - len(blocked_edits))
    planning_calls = 0 if planning_blocked else len(events["planning"])
    planner_timings = [] if planning_blocked else records("planner_timing")
    editor_timings = records("editor_timing")
    cloud_fields = ("input_tokens", "output_tokens", "cached_input_tokens")
    cloud_usage = ([e.get("usage") or {} for e in plans if not e.get("reused")]
                   + [e.get("usage") or {} for e in cloud_proposals])
    cloud_timings = planner_timings + [e for e in editor_timings if e.get("provider") == "codex-plus"
                                      and e.get("attempt") not in blocked_edits]
    codex = model_usage(planning_calls + cloud_calls, cloud_usage, cloud_timings, cloud_fields)
    codex["reused_plan"] = any(e.get("reused") is True for e in plans)
    review_events = records("ai_review")
    review_usage = [(e.get("codex") or {}).get("usage") or {} for e in review_events]
    review_timings = [e for e in review_events if type(e.get("elapsed_ns")) is int]
    reviewer = model_usage(len(review_events), review_usage, review_timings, cloud_fields)
    reviewer["models"] = list(dict.fromkeys(e["model"] for e in review_events if e.get("model")))
    reviewer["quota_snapshots"] = [
        {"stage": "review", "used_percent": status["used_percent"],
         "paid_credits": status.get("paid_credits")}
        for e in review_events if isinstance((status := e.get("codex") or {}).get("used_percent"), dict)
    ]
    cloud_total = model_usage(codex["calls"] + reviewer["calls"], cloud_usage + review_usage,
                              cloud_timings + review_timings, cloud_fields)
    codex["quota_snapshots"] = [
        {"stage": "planning" if event["event"] == "plan" else "editing",
         "used_percent": event["used_percent"], "paid_credits": event.get("paid_credits")}
        for event, _ in timeline
        if isinstance(event.get("used_percent"), dict)
        and (event["event"] == "plan" and not event.get("reused")
             or event["event"] == "proposal" and event.get("provider") == "codex-plus")
    ]
    proposals = [e for e in proposals if e.get("provider") != "codex-plus"]
    editor = model_usage(len(events["editing"]) - cloud_attempts, proposals,
                         [e for e in editor_timings if e.get("provider") != "codex-plus"],
                         ("prompt_tokens", "generated_tokens", "cached_prompt_tokens"))
    server_ns = observed_total(proposals, "duration_ns", editor["calls"])
    editor["server_seconds"] = seconds(server_ns) if server_ns is not None else None
    search = semantic_usage(records("semantic_context"), records("semantic_request"),
                            records("semantic_response"), records("semantic_timing"))
    tests = records("attempt_verification") or records("verified")
    baseline, _ = first("baseline")
    verification_only = task.get("verification_only", False)
    verification_exit = baseline.get("exit_code") if verification_only else None
    if tests:
        verification_exit = tests[-1]["exit_code"]
    rejected = records("proposal_rejected")
    verification_attempts = [
        {"number": e.get("attempt", e.get("attempts", 1)), "exit_code": e["exit_code"],
         "seconds": seconds(e["elapsed_ns"]) if "elapsed_ns" in e else None}
        for e in tests
    ]
    first_pass = None
    if verification_attempts:
        initial = verification_attempts[0]
        first_pass = initial["number"] == 1 and initial["exit_code"] == 0
    elif any(e.get("attempt") == 1 for e in rejected):
        first_pass = False
    test_times = [e.get("elapsed_ns") for e in records("baseline") + tests]
    test_elapsed = seconds(sum(test_times)) if test_times and all(type(ns) is int for ns in test_times) else None

    context, _ = first("context")
    requirement_sources = context.get("requirements", task.get("requirements", {}))
    requirements = {
        identifier: {"path": path, "sha256": context.get("files", {}).get(path, {}).get("sha256")}
        for identifier, path in requirement_sources.items()
    }
    resources, _ = first("process_resources")
    resident_samples = records("model_residency")
    cloud_only = task.get("editor") == "codex-plus" or bool(cloud_attempts)
    return {
        "id": run,
        "mode": "cloud" if cloud_only else "hybrid" if planner == "codex-plus" else "local",
        "model": "codex-plus" if cloud_only else task.get("model", started.get("model")),
        "revision": queued.get("revision", started.get("revision")),
        "result": outcome,
        "verification_only": verification_only,
        "timing": {
            "queue_seconds": elapsed(submitted, begin if begin is not None else ended if ended is not None else now),
            "execution_seconds": elapsed(begin, ended if ended is not None else now),
            "verification_seconds": test_elapsed,
            "review_wait_seconds": elapsed(review_at, review_end),
            "submitted_to_applied_seconds": elapsed(submitted, applied_at),
        },
        "codex": codex,
        "ai_review": reviewer,
        "cloud_total": cloud_total,
        "mimo": combined_usage(editor, search),
        "mimo_editor": editor,
        "mimo_search": search,
        "context": {
            "selected_bytes": context.get("bytes"),
            "editor_prepared_bytes": observed_total(edit_requests, "context_bytes", len(edit_requests)),
            "editor_repeated_bytes": observed_total(edit_requests, "repeated_context_bytes", len(edit_requests)),
        },
        "requirements": requirements,
        "resources": {
            "worker_peak_commit_bytes": resources.get("peak_commit_bytes"),
            "model_resident_vram_bytes": max((row["vram_bytes"] for row in resident_samples), default=None),
            "model_resident_vram_samples": len(resident_samples),
        },
        "retries": max(0, editor["calls"] + cloud_calls - 1),
        "verification": {
            "exit_code": verification_exit,
            "baseline_exit_code": baseline.get("exit_code"),
            "first_attempt_passed": first_pass,
            "attempts": verification_attempts,
            "rejected_proposals": [{"number": e.get("attempt"), "reason": e.get("reason")} for e in rejected],
        },
    }


def format_metrics(items):
    def table(labels, rows):
        widths = [max(len(label), *(len(row[i]) for row in rows)) for i, label in enumerate(labels)]
        return "\n".join("  ".join(value.ljust(widths[i]) for i, value in enumerate(row)).rstrip()
                         for row in (labels, *rows))

    def duration(value):
        return "—" if value is None else f"{value:.2f}"

    def count(value):
        return "—" if value is None else str(value)

    def mib(value):
        return duration(value / (1024 ** 2) if value is not None else None)

    def usage(model):
        partial = "*" if model["requests_with_token_counts"] < model["calls"] else ""
        return f"{count(model['input_tokens'])}/{count(model['output_tokens'])}{partial}"

    def mode(item):
        return {"hybrid": "híbrido", "cloud": "cloud", "local": "local"}[item["mode"]]

    if not items:
        return "Selecciona una o más tareas para ver las métricas."
    timing = [
        (r["id"][:12], mode(r), duration(r["timing"]["queue_seconds"]),
         duration(r["timing"]["execution_seconds"]), duration(r["codex"]["seconds"]),
         duration(r["mimo"]["seconds"]), duration(r["mimo_search"]["seconds"]), duration(r["timing"]["verification_seconds"]),
         duration(r["timing"]["review_wait_seconds"]), duration(r["timing"]["submitted_to_applied_seconds"]))
        for r in items
    ]
    models = [
        (r["id"][:12], usage(r["codex"]), usage(r["cloud_total"]), usage(r["mimo"]), usage(r["mimo_search"]), str(r["retries"]),
         mib(r["resources"]["worker_peak_commit_bytes"]),
         mib(r["resources"]["model_resident_vram_bytes"]),
         {True: "Sí", False: "No"}.get(r["verification"]["first_attempt_passed"], "—"),
         RESULT_LABELS.get(r["result"], r["result"]))
        for r in items
    ]
    contexts = [
        (r["id"][:12], count(r["context"]["selected_bytes"]), count(r["context"]["editor_prepared_bytes"]),
         count(r["context"]["editor_repeated_bytes"])) for r in items
    ]
    reviews = [
        (r["id"][:12], ", ".join(review["models"]), str(review["calls"]),
         duration(review["seconds"]), usage(review))
        for r in items if (review := r["ai_review"])["calls"]
    ]
    requirements = [
        (r["id"][:12], identifier, source["path"], source["sha256"] or "—",
         RESULT_LABELS.get(r["result"], r["result"]))
        for r in items for identifier, source in r["requirements"].items()
    ]
    quotas = [
        (r["id"][:12], {"planning": "Planificación", "editing": "Edición", "review": "Revisión"}.get(snapshot["stage"], snapshot["stage"]),
         ", ".join(f"{label} {percent:g} %" for label, percent in snapshot["used_percent"].items()),
         {True: "Sí", False: "No"}.get(snapshot["paid_credits"], "—"))
        for r in items for snapshot in r["codex"]["quota_snapshots"] + r["ai_review"]["quota_snapshots"]
    ]
    return ("Tiempos en segundos\n" + table(
        ("Ejecución", "Modo", "Cola", "Total activo", "Codex", "MiMo total", "Búsqueda", "Pruebas", "Espera revisión", "Hasta aplicar"), timing)
        + "\n\nTokens de entrada/salida\n" + table(
        ("Ejecución", "Codex edición/plan (E/S)", "Cloud total (E/S)", "MiMo total (E/S)", "Búsqueda (E/S)", "Reintentos", "Memoria comprometida (MiB)", "VRAM modelo (MiB)", "Pasó al primer intento", "Resultado"), models)
        + "\n\nContexto en bytes\n" + table(
            ("Ejecución", "Seleccionado", "Preparado para edición", "Repetido"), contexts)
        + ("\n\nRevisión con IA\n" + table(
            ("Ejecución", "Modelo", "Llamadas", "Segundos", "Tokens (E/S)"), reviews) if reviews else "")
        + ("\n\nRequisitos vinculados\n" + table(
            ("Ejecución", "Requisito", "Documento", "SHA-256", "Estado de tarea"), requirements) if requirements else "")
        + ("\n\nCupo de la cuenta Codex al consultar\n" + table(
            ("Ejecución", "Etapa", "Cupo usado", "Créditos de pago"), quotas) if quotas else "")
        + "\n\n— sin dato registrado · * conteo parcial")
