"""Schedule, cancel and recover journaled jobs from either interface."""

from contextlib import closing, contextmanager
from dataclasses import asdict, replace
import json
import msvcrt
import os
from pathlib import Path
import shutil
import sqlite3
import stat
import subprocess
import sys
import time
import uuid

from .appcontainer import remove_profile, verifier_profile_name
from .codex_planner import PlannerUnavailable
from .context import select_context
from .core import Task, execute, structural_context_digest
from .credentials import CREDENTIAL_MARKERS, redact_credentials, sanitized_output_tail
from .process_tree import ProcessTree
from .projects import Projects
from .repository import digest, git
from .review import RUN_ID
from .routing import choose_route

TERMINAL = {"review", "checked", "verification_failed", "planner_blocked", "failed", "cancelled", "interrupted", "stale", "timed_out", "dependency_failed"}


class RunBusy(ValueError):
    """Another process holds the task ownership lease."""


def revision_at(repo):
    return git(repo, "rev-parse", "--verify", "HEAD^{commit}").stdout.decode().strip()


def snapshot(task):
    data = {**asdict(task), "repo": str(task.repo)}
    if not task.verification_only:
        del data["verification_only"]
    if task.verification_python_zip is None:
        del data["verification_python_zip"]
    if task.max_seconds is None:
        del data["max_seconds"]
    if not task.requirements:
        del data["requirements"]
    if not task.depends_on:
        del data["depends_on"]
    return data


def resolve_verification(task, journal, revision, context=None):
    policy = task.verification_policy
    if not policy:
        return task, None
    if context is None:
        context = select_context(task.repo, revision, task.files, task.symbols, task.objective,
                                 database=journal.root / "context-index.sqlite", include_consumers=True, read_only=task.read_only)
    impacted = (*context.editable, *context.consumers)
    matches = {
        name: [path for path in impacted if any(
            path == prefix or path.startswith(prefix + "/") for prefix in prefixes)]
        for name, prefixes in policy["paths"].items()
    }
    selected = {name: paths for name, paths in matches.items() if paths}
    covered = {path for paths in selected.values() for path in paths}
    fallback = bool(context.unindexed_editable) or not selected or any(path not in covered for path in impacted)
    commands = [task.verify, *task.verify_additional] if fallback else []
    commands.extend(tuple(command) for name in selected for command in policy["profiles"][name])
    commands = list(dict.fromkeys(commands))
    if len(commands) > 8:
        raise ValueError("Las reglas aplicables superan ocho comandos de verificación distintos.")
    selection = {
        "profiles": selected, "default_included": fallback, "editable": list(context.editable),
        "consumers": list(context.consumers),
    }
    if context.unindexed_editable:
        selection["unindexed_editable"] = list(context.unindexed_editable)
    return replace(task, verify=commands[0], verify_additional=tuple(commands[1:]),
                   verification_policy=None), selection


def resolve_preview(task, journal, revision):
    context = select_context(task.repo, revision, task.files, task.symbols, task.objective,
                             database=journal.root / "context-index.sqlite",
                             include_consumers=bool(task.verification_policy), read_only=task.read_only)
    task, verification = resolve_verification(task, journal, revision, context)
    task, routing = choose_route(task, journal, revision)
    preview = {
        "repo": str(task.repo), "revision": revision, "objective": task.objective,
        "editor": task.editor, "routing": routing, "max_attempts": task.max_attempts,
        "model": task.model if task.editor == "ollama" else "codex-plus",
        "editable": list(context.editable), "context": context.metadata, "context_order": list(context.files),
        "omitted": context.omitted,
        "semantic_scope": task.semantic_scope, "verification": verification,
        "verify": [task.verify, *task.verify_additional],
        "verification_isolation": task.verification_isolation,
    }
    if task.verification_python_zip is not None:
        preview["verification_python_zip"] = task.verification_python_zip
    if task.max_seconds is not None:
        preview["max_seconds"] = task.max_seconds
    if task.requirements:
        preview["requirements"] = task.requirements
    if task.depends_on:
        preview["depends_on"] = list(task.depends_on)
    preview["sha256"] = digest(json.dumps(
        {"task": snapshot(task), "preview": preview},
        sort_keys=True, ensure_ascii=False, separators=(",", ":"),
    ).encode("utf-8"))
    return task, preview


def validate_objective_for_submission(task):
    cloud_enabled = task.auto_cloud or "codex-plus" in (task.planner, task.editor)
    if cloud_enabled and CREDENTIAL_MARKERS.search(task.objective):
        raise ValueError("El objetivo contiene una posible credencial. Retírala antes de enviar la tarea a Codex.")


def preview_task(task, journal):
    validate_objective_for_submission(task)
    validate_dependencies(task, journal)
    _, preview = resolve_preview(task, journal, revision_at(task.repo))
    return preview


def prepare(task, journal, previous=None, *, expected_revision=None, expected_preview=None):
    validate_objective_for_submission(task)
    validate_dependencies(task, journal)
    revision = revision_at(task.repo)
    if expected_revision is not None and revision != expected_revision:
        raise ValueError(f"La revisión Git no coincide con la vista previa; HEAD está en {revision}.")
    if previous and revision != previous["revision"]:
        raise ValueError("La revisión Git cambió. Crea una tarea nueva para el HEAD actual.")
    expected_context = expected_order = None
    if previous:
        expected_context = previous.get("context_sha256")
        expected_order = previous.get("context_order")
        routing = previous.get("routing")
        verification = previous.get("verification")
    elif expected_preview is not None:
        task, preview = resolve_preview(task, journal, revision)
        if expected_preview != preview["sha256"]:
            raise ValueError("La tarea ya no coincide con la vista previa. Genera una nueva.")
        routing, verification = preview["routing"], preview["verification"]
        expected_context = structural_context_digest(preview["editable"], preview["context"], preview["omitted"])
        expected_order = preview["context_order"]
    else:
        task, verification = resolve_verification(task, journal, revision)
        task, routing = choose_route(task, journal, revision)
    run = uuid.uuid4().hex
    journal.record(run, "queued", task=snapshot(task), revision=revision, routing=routing, verification=verification,
                   preview_sha256=expected_preview, context_sha256=expected_context, context_order=expected_order,
                   recovered_from=previous["run"] if previous else None)
    return run


def last_status(events):
    return next((e["event"] for e in reversed(events) if e["event"] in TERMINAL), None)


def validate_dependencies(task, journal):
    for run in task.depends_on:
        if not any(event["event"] == "queued" for event in journal.events(run)):
            raise ValueError(f"No existe la dependencia {run} en la cola de AHDH.")


def dependency_status(journal, dependencies):
    waiting, failed = [], []
    for run in dependencies:
        status = last_status(journal.events(run))
        if status is None:
            waiting.append(run)
        elif status not in {"review", "checked"}:
            failed.append(run)
    return waiting, failed


def queued_event(events):
    return next((e for e in events if e["event"] == "queued"), None)


@contextmanager
def ownership(journal, run):
    if not RUN_ID.fullmatch(run):
        raise ValueError("El identificador de ejecución no es válido.")
    directory = journal.root / "locks"
    directory.mkdir(exist_ok=True)
    with (directory / f"{run}.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            yield False
        else:
            try:
                yield True
            finally:
                lock.seek(0)
                msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


def scratch_path(journal, run):
    if not RUN_ID.fullmatch(run):
        raise ValueError("El identificador de ejecución no es válido.")
    scratch = journal.root.resolve() / "scratch" / run
    if scratch.resolve() != scratch:
        raise ValueError("La copia temporal está fuera del directorio de AHDH.")
    return scratch


def cleanup(journal, run):
    scratch = scratch_path(journal, run)
    queued = queued_event(journal.events(run))
    if queued and queued["task"].get("verification_isolation") == "appcontainer":
        remove_profile(verifier_profile_name(run))
    def remove_read_only(function, path, error):
        target = Path(path)
        if (not isinstance(error, PermissionError) or target.is_symlink()
                or not target.resolve().is_relative_to(scratch.resolve())):
            raise error
        os.chmod(target, stat.S_IWRITE)
        function(path)

    for attempt in range(10):
        try:
            shutil.rmtree(scratch, onexc=remove_read_only)
            return
        except FileNotFoundError:
            if not scratch.exists():
                return
            raise
        except OSError:
            if attempt == 9:
                raise
            time.sleep(0.1)


def change_status(journal, run, finish=None):
    # Serialize cancellation and terminal publication so a late cancel cannot invalidate a finished review.
    with closing(sqlite3.connect(journal.database)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        seen = {row[0] for row in db.execute("SELECT event FROM events WHERE run = ?", (run,))}
        if "queued" not in seen:
            raise ValueError("La ejecución no existe o es anterior al control de tareas.")
        terminal = seen & TERMINAL
        if terminal:
            if finish:
                return next(iter(terminal))
            raise ValueError("La ejecución ya terminó.")
        if finish:
            status, details = finish
            if "cancel_requested" in seen and status != "cleanup_failed":
                status, details = "cancelled", {}
            elif status == "cleanup_failed":
                status = "interrupted"
            db.execute("INSERT INTO events (run, stamp, event, data) VALUES (?, ?, ?, ?)",
                       (run, time.time(), status, json.dumps(details, ensure_ascii=False)))
            return status
        if "cancel_requested" not in seen:
            db.execute("INSERT INTO events (run, stamp, event, data) VALUES (?, ?, 'cancel_requested', '{}')",
                       (run, time.time()))
        return "cancel_requested"


def request_cancel(journal, run):
    return change_status(journal, run)


def wait_cancel(journal, run):
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        status = last_status(journal.events(run))
        if status:
            return status
        with ownership(journal, run) as acquired:
            if acquired:
                return finish_run(journal, run, "interrupted", {})
        time.sleep(0.1)
    raise TimeoutError("La cancelación está solicitada. Consulta el estado con show.")


def existing_recovery(journal, run):
    with closing(sqlite3.connect(journal.database)) as db:
        rows = db.execute(
            "SELECT run FROM events WHERE event = 'queued' "
            "AND json_extract(data, '$.recovered_from') = ? ORDER BY seq DESC", (run,)
        ).fetchall()
    for (child,) in rows:
        if last_status(journal.events(child)) in (None, "review", "checked"):
            return child
    return None


def recover(journal, run):
    with ownership(journal, run) as acquired:
        if not acquired:
            raise ValueError("La ejecución sigue activa. Cancélala antes de recuperarla.")
        events = journal.events(run)
        original = queued_event(events)
        if not original:
            raise ValueError("La ejecución no dispone de datos de recuperación.")
        repo = Path(original["task"]["repo"])
        if revision_at(repo) != original["revision"]:
            raise ValueError("La revisión Git cambió. Crea una tarea nueva para el HEAD actual.")
        child = existing_recovery(journal, run)
        if child is not None:
            return child
        status = last_status(events)
        if status in {"review", "checked"}:
            raise ValueError("La ejecución ya terminó correctamente.")
        if status is None:
            finish_run(journal, run, "interrupted", {})
        cleanup(journal, run)
        params = dict(original["task"])
        params["repo"] = repo
        return prepare(Task(**params), journal, previous={"run": run, "revision": original["revision"],
                                                               "routing": original.get("routing"), "verification": original.get("verification"),
                                                               "context_sha256": original.get("context_sha256"),
                                                               "context_order": original.get("context_order")})


def finish_run(journal, run, status, details):
    try:
        cleanup(journal, run)
    except OSError as error:
        return change_status(journal, run, ("cleanup_failed", {"error": str(error)}))
    return change_status(journal, run, (status, details))


def run_job(journal, run, notify=lambda event: None, interrupt=None):
    with ownership(journal, run) as acquired:
        if not acquired:
            raise RunBusy("La ejecución ya está activa.")
        events = journal.events(run)
        if last_status(events):
            return last_status(events)
        if any(e["event"] == "cancel_requested" for e in events):
            return finish_run(journal, run, "interrupted", {})
        queued = queued_event(events)
        waiting, failed = dependency_status(journal, queued["task"].get("depends_on", ()))
        if failed:
            return finish_run(journal, run, "dependency_failed", {"dependencies": failed})
        if waiting:
            return "queued"
        try:
            current_revision = revision_at(Path(queued["task"]["repo"]))
        except (OSError, subprocess.SubprocessError) as error:
            return finish_run(journal, run, "failed", {"error": redact_credentials(str(error))})
        if current_revision != queued["revision"]:
            return finish_run(journal, run, "stale", {
                "error": "La revisión Git cambió mientras la tarea esperaba.",
                "expected": queued["revision"], "actual": current_revision})
        journal.record(run, "dispatched")
        max_seconds = queued["task"].get("max_seconds")
        deadline = time.monotonic() + max_seconds if max_seconds is not None else None
        notify("dispatched")
        scratch = scratch_path(journal, run)
        scratch.mkdir(parents=True)
        env = dict(os.environ, TEMP=str(scratch), TMP=str(scratch), TMPDIR=str(scratch))
        product = Path(__file__).resolve().parents[1]
        command = [sys.executable, "-m", "ahdh.worker", str(journal.root), run]
        failure = {}
        timed_out = False
        try:
            with ProcessTree() as tree, (scratch / "worker.log").open("wb") as log:
                with subprocess.Popen(command, cwd=product, env=env, stdin=subprocess.PIPE, stdout=log,
                                      stderr=subprocess.STDOUT, creationflags=subprocess.CREATE_NO_WINDOW) as child:
                    try:
                        tree.add(child.pid)
                        # The trusted worker never starts until Windows owns its entire process tree.
                        child.stdin.write(b"start\n")
                        child.stdin.flush()
                        child.stdin.close()
                        cursor = len(events)
                        while child.poll() is None:
                            try:
                                current = journal.events(run)
                                for event in current[cursor:]:
                                    notify(event["event"])
                                cursor = len(current)
                                if any(e["event"] == "cancel_requested" for e in current):
                                    break
                                if deadline is not None and time.monotonic() >= deadline:
                                    timed_out = True
                                    break
                                time.sleep(0.1)
                            except KeyboardInterrupt:
                                if interrupt:
                                    interrupt()
                                else:
                                    request_cancel(journal, run)
                    finally:
                        if not child.stdin.closed:
                            child.stdin.close()
                        tree.stop()
                        peak = tree.peak_commit_bytes()
                        if peak is not None:
                            journal.record(run, "process_resources", peak_commit_bytes=peak)
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            failure = {"error": redact_credentials(str(error))}
        if timed_out and not failure:
            return finish_run(journal, run, "timed_out", {"max_seconds": max_seconds})
        result = next((e for e in reversed(journal.events(run)) if e["event"] == "worker_result"), None)
        if result is not None and not failure:
            details = {key: value for key, value in result.items() if key not in ("event", "status")}
            return finish_run(journal, run, result["status"], details)
        if not failure:
            log_path = scratch / "worker.log"
            log_tail = ""
            try:
                with log_path.open("rb") as log:
                    log_tail = sanitized_output_tail(log, 2000)
            except OSError:
                pass
            failure = {"error": log_tail or "El proceso terminó antes de publicar un resultado."}
        return finish_run(journal, run, "interrupted", failure)


def execute_queued(journal, run):
    original = queued_event(journal.events(run))
    parameters = dict(original["task"])
    parameters["repo"] = Path(parameters["repo"])
    task = Task(**parameters)
    def authorize_cloud():
        if not task.project or "codex-plus" not in (task.planner, task.editor):
            return
        try:
            profile = Projects(journal).get(task.project)
            allowed = (
                Path(profile["repo"]) == task.repo
                and (task.planner != "codex-plus" or (
                    profile.get("planner") in ("auto", "codex-plus") and profile.get("allow_cloud") is True
                ))
                and (task.editor != "codex-plus" or (
                    profile.get("editor") == "codex-plus" and profile.get("allow_cloud_source") is True
                ))
            )
        except ValueError:
            allowed = False
        if not allowed:
            raise PlannerUnavailable("El perfil del proyecto ya no autoriza esta ejecución con Codex.")

    try:
        authorize_cloud()
    except PlannerUnavailable as error:
        journal.record(run, "worker_result", status="planner_blocked", error=str(error))
        return run, "planner_blocked"
    parent = journal.events(original["recovered_from"]) if original["recovered_from"] else []
    return execute(task, journal, run=run, revision=original["revision"],
                   scratch=scratch_path(journal, run), previous=parent, expected_context=original.get("context_sha256"),
                   expected_order=original.get("context_order"), authorize_cloud=authorize_cloud)

