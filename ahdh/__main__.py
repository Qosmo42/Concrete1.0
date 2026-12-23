"""Run AHDH from a terminal or open its native desktop interface."""

import argparse
from dataclasses import replace
import json
from pathlib import Path
import subprocess
import sys

from .core import Journal, MODEL
from .semantic import semantic_search
from .projects import Projects
from .metrics import format_metrics, read_metrics
from .lifecycle import last_status, prepare, preview_task, recover, request_cancel, wait_cancel
from .scheduler import process_queue, tasks
from .review import ReviewError, apply_review, load_review


def main():
    parser = argparse.ArgumentParser(prog="ahdh")
    parser.add_argument("--state-dir", type=Path, default=Path(__file__).resolve().parents[1] / ".ahdh")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("gui", help="Abrir la interfaz de escritorio")
    run = commands.add_parser("run", help="Preparar, verificar y guardar una propuesta de edición")
    run.add_argument("manifest", type=Path)
    run.add_argument("--expect-revision", help="Revisión completa que debe coincidir con HEAD")
    run.add_argument("--expect-preview", help="Huella SHA-256 devuelta por preview")
    check = commands.add_parser("check", help="Verificar una revisión sin solicitar edición ni inferencia")
    check.add_argument("manifest", type=Path)
    check.add_argument("--expect-revision", help="Revisión completa que debe coincidir con HEAD")
    preview = commands.add_parser("preview", help="Previsualizar contexto, ruta y pruebas sin encolar")
    preview.add_argument("manifest", type=Path)
    show = commands.add_parser("show", help="Consultar el historial y el resultado de una ejecución")
    show.add_argument("id")
    review = commands.add_parser("review", help="Mostrar el parche verificado y su huella SHA-256")
    review.add_argument("id")
    ai_review = commands.add_parser("review-ai", help="Pedir una revisión consultiva del parche a Codex Plus")
    ai_review.add_argument("id")
    ai_review.add_argument("--allow-cloud-source", action="store_true",
                           help="Autorizar el envío del objetivo, el parche y el resultado de verificación")
    apply = commands.add_parser("apply", help="Aplicar un parche previamente revisado")
    apply.add_argument("id")
    apply.add_argument("--approve-sha256", required=True, help="Huella exacta del parche aprobado")
    cancel = commands.add_parser("cancel", help="Cancelar una tarea activa y esperar su finalización")
    cancel.add_argument("id")
    recovery = commands.add_parser("recover", help="Recuperar una tarea cancelada o interrumpida")
    recovery.add_argument("id")
    enqueue = commands.add_parser("enqueue", help="Añadir un manifiesto a la cola persistente")
    enqueue.add_argument("manifest", type=Path)
    enqueue.add_argument("--expect-revision", help="Revisión completa que debe coincidir con HEAD")
    enqueue.add_argument("--expect-preview", help="Huella SHA-256 devuelta por preview")
    commands.add_parser("queue", help="Mostrar la cola y el estado de cada tarea")
    commands.add_parser("work", help="Procesar la cola en orden de llegada")
    metrics = commands.add_parser("metrics", help="Comparar tiempos y uso de modelos de una o más tareas")
    metrics.add_argument("ids", nargs="+")
    metrics.add_argument("--json", action="store_true", help="Emitir las métricas como JSON")
    commands.add_parser("projects", help="Listar proyectos guardados")
    register = commands.add_parser("project-add", help="Guardar un perfil de proyecto JSON")
    register.add_argument("profile", type=Path)
    register.add_argument("--replace", action="store_true")
    search = commands.add_parser("search", help="Buscar archivos relacionados mediante Ollama local")
    search.add_argument("repo", type=Path)
    search.add_argument("query")
    search.add_argument("--scope", required=True, help="Ruta relativa de archivo o directorio")
    search.add_argument("--endpoint", default="http://127.0.0.1:11434")
    search.add_argument("--model", default=MODEL)
    search.add_argument("--limit", type=int, default=5)
    diagnostics = commands.add_parser("doctor", help="Comprobar requisitos sin ejecutar inferencia")
    diagnostics.add_argument("--endpoint", default="http://127.0.0.1:11434")
    diagnostics.add_argument("--model", default=MODEL)
    mode = diagnostics.add_mutually_exclusive_group()
    mode.add_argument("--mode", choices=("local", "hybrid", "cloud"), default="local")
    mode.add_argument("--codex", dest="mode", action="store_const", const="hybrid",
                      help="Equivalente a --mode hybrid")
    args = parser.parse_args()
    if args.command == "doctor":
        from .diagnostics import check_environment
        report = check_environment(args.endpoint, args.model, args.mode)
        print(json.dumps(report, indent=2, ensure_ascii=False))
        return 0 if all(check["ok"] for check in report.values()) else 1
    journal = Journal(args.state_dir.resolve())
    if args.command == "gui":
        from .gui import launch
        launch(journal)
        return 0
    if args.command in ("review", "apply"):
        try:
            if args.command == "review":
                patch = load_review(journal, args.id)
                print(f"Repositorio: {patch.repo}\nRevisión: {patch.revision}\nSHA-256: {patch.sha256}\n")
                print(patch.patch.decode("utf-8", errors="replace"), end="")
            else:
                files = apply_review(journal, args.id, args.approve_sha256)
                print(json.dumps({"id": args.id, "status": "applied", "files": files}))
        except (OSError, ReviewError) as error:
            print(error, file=sys.stderr)
            return 1
        return 0
    if args.command == "show":
        events = journal.events(args.id)
        if not events:
            print("No se encontró esa ejecución.", file=sys.stderr)
            return 1
        print(json.dumps(events, indent=2, ensure_ascii=False))
        return 0
    try:
        if args.command == "review-ai":
            from .ai_review import review_with_codex
            report = review_with_codex(journal, args.id, allow_cloud_source=args.allow_cloud_source)
            print(json.dumps(report, indent=2, ensure_ascii=False))
            return 0
        if args.command == "search":
            print(json.dumps(semantic_search(args.repo.resolve(strict=True), args.query, args.scope,
                                             args.endpoint, args.model, args.limit,
                                             database=journal.root / "context-index.sqlite"), indent=2, ensure_ascii=False))
            return 0
        projects = Projects(journal)
        if args.command == "preview":
            result = preview_task(projects.load_task(args.manifest.resolve()), journal)
            print(json.dumps(result, indent=2, ensure_ascii=False))
            return 0
        if args.command == "projects":
            print(json.dumps(projects.list(), indent=2, ensure_ascii=False))
            return 0
        if args.command == "project-add":
            path = args.profile.resolve()
            profile = projects.save(json.loads(path.read_text(encoding="utf-8-sig")), path.parent,
                                    replace=args.replace)
            print(json.dumps(profile, indent=2, ensure_ascii=False))
            return 0
        if args.command == "metrics":
            measures = [read_metrics(journal, run) for run in dict.fromkeys(args.ids)]
            print(json.dumps(measures, indent=2, ensure_ascii=False) if args.json else format_metrics(measures))
            return 0
        if args.command == "queue":
            print(json.dumps(tasks(journal), indent=2, ensure_ascii=False))
            return 0
        if args.command == "work":
            completed = process_queue(journal, notify=lambda run, event: print(
                f"{run} · {event}", file=sys.stderr, flush=True))
            print(json.dumps(completed))
            return int(any(item["status"] not in {"review", "checked", "cancelled"} for item in completed))
        if args.command == "cancel":
            request_cancel(journal, args.id)
            status = wait_cancel(journal, args.id)
            print(json.dumps({"id": args.id, "status": status}))
            return 0 if status == "cancelled" else 1
        if args.command == "recover":
            run_id = recover(journal, args.id)
        else:
            task = projects.load_task(args.manifest.resolve())
            if args.command == "check":
                task = replace(task, planner="local", auto_cloud=None, editor="ollama",
                               semantic_scope=None, verification_only=True)
            run_id = prepare(task, journal, expected_revision=args.expect_revision,
                             expected_preview=getattr(args, "expect_preview", None))
        print(f"Ejecución: {run_id}", file=sys.stderr, flush=True)
        if args.command == "enqueue":
            print(json.dumps({"id": run_id, "status": "queued"}))
            return 0
        process_queue(journal, until=run_id)
        status = last_status(journal.events(run_id))
        if status is None:
            state = next((job["status"] for job in tasks(journal) if job["id"] == run_id), None)
            status = "queued" if state == "queued" else wait_cancel(journal, run_id)
    except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError) as error:
        print(error, file=sys.stderr)
        return 2
    print(json.dumps({"id": run_id, "status": status}))
    return 0 if status in {"review", "checked"} else 130 if status == "cancelled" else 1


if __name__ == "__main__":
    sys.exit(main())
