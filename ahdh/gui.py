"""Native desktop client for the shared AHDH execution workflow."""

import json
from pathlib import Path
import queue
import subprocess
import threading
import time
import tkinter as tk
from tkinter import filedialog, messagebox, simpledialog, ttk

from .ai_review import REVIEW_MODEL, review_with_codex
from .core import MAX_ATTEMPTS, MODEL
from .diagnostics import check_environment
from .projects import Projects
from .semantic import semantic_search
from .lifecycle import prepare, preview_task, recover, request_cancel, wait_cancel
from .scheduler import process_queue, tasks
from .metrics import format_metrics, read_metrics
from .review import apply_review, load_review, read_patch


def format_dependencies(files, verification):
    edges = list(dict.fromkeys(
        (reason.removeprefix("import:"), dependency)
        for dependency, metadata in files.items()
        for reason in metadata.get("reasons", ())
        if reason.startswith("import:")
    ))
    lines = ["Importaciones que aportaron contexto"]
    lines.extend([f"{source} → {dependency}" for source, dependency in edges]
                 or ["No se registraron importaciones entre los archivos seleccionados."])
    if verification:
        consumers = verification.get("consumers", [])
        if consumers:
            lines.extend(["", "Archivos dependientes detectados", *consumers])
        lines.extend(["", "Perfiles de verificación seleccionados"])
        lines.extend(f"{name} · {', '.join(paths)}" for name, paths in verification["profiles"].items())
        if verification["default_included"]:
            lines.append("Controles predeterminados")
        unindexed = verification.get("unindexed_editable", [])
        if unindexed:
            lines.extend(["", "Archivos editables sin indexar", *unindexed])
    return "\n".join(lines)


def launch(journal):
    projects = Projects(journal)
    root = tk.Tk()
    root.title("AHDH")
    root.geometry("900x600")
    root.minsize(640, 380)
    panel = ttk.Frame(root, padding=16)
    panel.pack(fill="both", expand=True)
    controls = ttk.Frame(panel)
    controls.pack(fill="x")
    manifest = tk.StringVar()
    status = tk.StringVar(value="Selecciona un manifiesto de un repositorio de confianza.")
    ttk.Label(controls, text="Manifiesto").pack(side="left")
    ttk.Entry(controls, textvariable=manifest).pack(side="left", fill="x", expand=True, padx=8)

    def choose():
        value = filedialog.askopenfilename(filetypes=[("Manifiesto JSON", "*.json")])
        if value:
            manifest.set(value)

    ttk.Button(controls, text="Abrir…", command=choose).pack(side="left")
    review_bar = ttk.Frame(panel)
    review_bar.pack(fill="x", pady=(8, 0))
    ttk.Label(panel, textvariable=status, padding=(0, 10)).pack(fill="x")
    tabs = ttk.Notebook(panel)
    tabs.pack(fill="both", expand=True)

    def tab(label):
        frame = ttk.Frame(tabs)
        tabs.add(frame, text=label)
        text = tk.Text(frame, wrap="none", state="disabled", font="TkFixedFont")
        bar = ttk.Scrollbar(frame, orient="vertical", command=text.yview)
        text.configure(yscrollcommand=bar.set)
        bar.pack(side="right", fill="y")
        text.pack(fill="both", expand=True)
        return text

    events_view = tab("Ejecución")
    context_view = tab("Contexto")
    dependencies_view = tab("Dependencias")
    plan_view = tab("Plan")
    checks_view = tab("Verificación")
    patch_view = tab("Cambios para revisar")
    reviewer_view = tab("Revisión IA")
    metrics_view = tab("Métricas")
    queue_frame = ttk.Frame(tabs)
    tabs.add(queue_frame, text="Cola")
    project_tab(tabs, projects)
    queue_bar = ttk.Frame(queue_frame, padding=8)
    queue_bar.pack(fill="x")
    table = ttk.Treeview(queue_frame, columns=("status", "repo", "objective"), height=12,
                         show="tree headings", selectmode="extended")
    for column, label, width in (
        ("#0", "Ejecución", 185), ("status", "Estado", 125), ("repo", "Repositorio", 145),
        ("objective", "Objetivo", 315),
    ):
        table.heading(column, text=label)
        table.column(column, width=width, stretch=column == "objective")
    queue_scroll = ttk.Scrollbar(queue_frame, orient="vertical", command=table.yview)
    table.configure(yscrollcommand=queue_scroll.set)
    queue_scroll.pack(side="right", fill="y")
    table.pack(fill="both", expand=True)
    messages = queue.Queue()
    semantic_tab(tabs, projects, messages, journal.root / "context-index.sqlite")
    diagnostics_tab(tabs, projects, messages)
    reviewed = None
    active = None
    selected = None
    close_after_run = False
    processing = False
    queue_snapshot = []
    queue_refresh_at = 0.0
    stop_processing = threading.Event()

    def fill(widget, value):
        widget.configure(state="normal")
        widget.delete("1.0", "end")
        widget.insert("1.0", value)
        widget.configure(state="disabled")

    def set_busy(busy):
        state = "disabled" if busy else "normal"
        button.configure(state=state)
        open_review_button.configure(state=state)
        recover_button.configure(state=state)
        cancel_button.configure(state="normal" if busy and active else "disabled")
        apply_button.configure(state="normal" if not busy and reviewed else "disabled")
        reviewer_button.configure(state="normal" if not busy and reviewed else "disabled")
        process_button.configure(state=state)

    def render(run):
        nonlocal reviewed, selected
        events = journal.events(run)
        if not events:
            status.set("No se encontró esa ejecución.")
            return
        reviewed = None
        selected = run
        context = next((e for e in events if e["event"] == "context"), None)
        plan = next((e for e in events if e["event"] == "plan"), None)
        patch = next((e for e in events if e["event"] == "patch"), None)
        fill(events_view, json.dumps(events, indent=2, ensure_ascii=False))
        fill(context_view, json.dumps(context, indent=2, ensure_ascii=False) if context else "")
        fill(plan_view, plan["instruction"] if plan else "")
        checks = [e for e in events if e["event"] == "attempt_verification"]
        if not checks:
            checks = [e for e in events if e["event"] == "verified"]
        queued = next((e for e in events if e["event"] == "queued"), {})
        details = [f"Intento {entry.get('attempt', 1)} | Código de salida {entry['exit_code']}\n{entry['output']}"
                   for entry in checks]
        if queued.get("task", {}).get("verification_only"):
            base = next((entry for entry in events if entry["event"] == "baseline"), None)
            if base:
                details.append(f"Revisión comprobada | Código de salida {base['exit_code']}\n{base['output']}")
        for entry in events:
            if entry["event"] == "verification_check":
                stage = f"Intento {entry['attempt']}" if entry["attempt"] else "Base"
                details.append(f"{stage} | Control {entry['number']} | Salida {entry['exit_code']}")
        python_zip = queued.get("task", {}).get("verification_python_zip")
        if python_zip:
            details.insert(0, f"Dependencia Python: {python_zip['path']}\nSHA-256: {python_zip['sha256']}")
        selection = queued.get("verification")
        fill(dependencies_view, format_dependencies(context.get("files", {}), selection) if context else "")
        if selection:
            names = list(selection["profiles"])
            if selection["default_included"]:
                names.append("predeterminado")
            details.insert(0, "Verificación seleccionada por ruta: " + ", ".join(names))
        fill(checks_view, "\n\n".join(details))
        fill(patch_view, "")
        fill(metrics_view, format_metrics([read_metrics(journal, run)]))
        report = next((entry for entry in reversed(events) if entry["event"] == "ai_review"), None)
        fill(reviewer_view, json.dumps(report, indent=2, ensure_ascii=False) if report else "")
        if patch:
            try:
                reviewed = load_review(journal, run)
            except (OSError, ValueError):
                try:
                    snapshot = read_patch(journal, run, patch["sha256"])
                    fill(patch_view, snapshot.decode("utf-8", errors="replace"))
                except (OSError, ValueError) as error:
                    fill(patch_view, str(error))
            else:
                fill(patch_view, reviewed.patch.decode("utf-8", errors="replace"))
            tabs.select(patch_view.master)
        status.set(f"{events[-1]['event']} · {run}")
        set_busy(False)

    def open_review():
        run = simpledialog.askstring("Abrir revisión", "Identificador de ejecución", parent=root)
        if run and run.strip():
            render(run.strip())

    def submit(load, start_now, *, preview=None):
        try:
            run = prepare(load(), journal, expected_revision=preview["revision"] if preview else None,
                          expected_preview=preview["sha256"] if preview else None)
        except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError) as error:
            status.set(str(error))
            return
        update_queue()
        table.selection_set(run)
        table.see(run)
        if start_now:
            launch_run(run)
        else:
            tabs.select(queue_frame)
            status.set(f"En cola · {run}")

    def update_queue():
        nonlocal queue_snapshot, queue_refresh_at
        queue_refresh_at = time.monotonic() + 0.6
        jobs = tasks(journal)
        if jobs != queue_snapshot:
            existing = set(table.get_children())
            for job in jobs:
                run = job["id"]
                values = (job["status"], Path(job["repo"]).name, job["objective"])
                if run in existing:
                    table.item(run, values=values)
                else:
                    table.insert("", "end", iid=run, text=run, values=values)
            queue_snapshot = jobs
        queue_selection()

    def queue_selection(_event=None):
        selection = table.selection()
        pending = len(selection) == 1 and table.set(selection[0], "status") in {"queued", "running"}
        cancel_pending.configure(state="normal" if pending else "disabled")
        compare_button.configure(state="normal" if selection else "disabled")

    def compare_selected():
        runs = table.selection()
        if runs:
            fill(metrics_view, format_metrics([read_metrics(journal, run) for run in runs]))
            tabs.select(metrics_view.master)

    def open_selected(_event=None):
        selection = table.selection()
        if not processing and len(selection) == 1:
            render(selection[0])

    def cancel_selected():
        selection = table.selection()
        if len(selection) != 1:
            return
        run = selection[0]
        if not request(run):
            return
        cancel_pending.configure(state="disabled")

        def waiter():
            try:
                result = wait_cancel(journal, run)
            except (OSError, ValueError) as error:
                messages.put(("queue_status", str(error)))
            else:
                messages.put(("queue_status", f"{result} · {run}"))

        threading.Thread(target=waiter, daemon=True).start()

    def start_recovery():
        run = simpledialog.askstring("Recuperar tarea", "Identificador de la ejecución original",
                                     initialvalue=selected or "", parent=root)
        if not run or not run.strip():
            return
        try:
            recovered = recover(journal, run.strip())
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            status.set(str(error))
            return
        launch_run(recovered)

    def launch_run(run=None):
        nonlocal reviewed, active, processing
        reviewed = None
        active = run
        processing = True
        stop_processing.clear()
        set_busy(True)
        for view in (events_view, patch_view, reviewer_view, context_view, dependencies_view, plan_view, checks_view, metrics_view):
            fill(view, "")
        status.set(f"En cola · {run}" if run else "Procesando cola…")

        def worker():
            try:
                completed = process_queue(journal, until=run, stop=stop_processing.is_set,
                                          notify=lambda job, event: messages.put(("status", (job, event))))
            except Exception as error:
                messages.put(("run_error", str(error)))
            else:
                result = run or (completed[-1]["id"] if completed else None)
                messages.put(("run_result", result))

        threading.Thread(target=worker, daemon=False).start()

    def request(run):
        try:
            request_cancel(journal, run)
        except (OSError, ValueError) as error:
            status.set(str(error))
            return False
        status.set(f"Cancelando… · {run}")
        return True

    def cancel():
        if active and request(active):
            cancel_button.configure(state="disabled")
            return True
        return False

    def request_ai_review():
        if reviewed is None:
            return
        review = reviewed
        if not messagebox.askyesno(
            "Revisión con Codex Plus",
            f"¿Enviar el objetivo, el parche y los resultados de verificación a {REVIEW_MODEL}?\n\nSHA-256: {review.sha256}",
            parent=root, default="no",
        ):
            return
        set_busy(True)
        status.set("Codex está revisando el parche…")

        def worker():
            try:
                review_with_codex(journal, review.run, allow_cloud_source=True, expected_sha256=review.sha256)
            except Exception as error:
                messages.put(("rejected", (review.run, str(error))))
            else:
                messages.put(("ai_review_result", review.run))

        threading.Thread(target=worker, daemon=False).start()

    def approve():
        if reviewed is None:
            return
        review = reviewed
        confirmed = messagebox.askyesno(
            "Aprobar y aplicar el parche",
            f"Repositorio: {review.repo}\nRevisión: {review.revision}\n"
            f"SHA-256: {review.sha256}\n\n¿Apruebas aplicar este parche al directorio de trabajo?",
            parent=root, default="no",
        )
        if not confirmed:
            status.set("Aplicación cancelada.")
            return
        set_busy(True)
        status.set("Comprobando la revisión y aplicando el parche…")

        def worker():
            try:
                apply_review(journal, review.run, review.sha256)
            except Exception as error:
                messages.put(("rejected", (review.run, str(error))))
            else:
                messages.put(("result", review.run))

        threading.Thread(target=worker, daemon=False).start()

    def poll():
        nonlocal poll_id, active, processing
        if time.monotonic() >= queue_refresh_at:
            update_queue()
        while not messages.empty():
            kind, value = messages.get_nowait()
            if kind == "status":
                active, caption = value
                cancel_button.configure(state="disabled" if caption == "cancel_requested" else "normal")
                display = "MiMo está corrigiendo el parche…" if caption == "retrying" else caption
                status.set(f"{display} · {active}")
            elif kind in ("semantic_result", "diagnostics_result"):
                button, view, result = value
                fill(view, result)
                button.configure(state="normal")
            elif kind == "queue_status":
                status.set(value)
                update_queue()
            elif kind in ("run_result", "run_error"):
                active = None
                processing = False
                update_queue()
                if close_after_run:
                    root.destroy()
                    return
                if kind == "run_result" and value:
                    render(value)
                elif kind == "run_result":
                    status.set("No hay tareas listas para ejecutar." if any(
                        job["status"] == "queued" for job in tasks(journal)) else "La cola está vacía.")
                    set_busy(False)
                else:
                    status.set(value)
                    set_busy(False)
            elif kind == "error":
                status.set(value)
                set_busy(False)
            elif kind == "ai_review_result":
                render(value)
                tabs.select(reviewer_view.master)
                status.set("Revisión IA lista · el parche sigue pendiente de aprobación.")
            elif kind == "rejected":
                run, message = value
                render(run)
                status.set(message)
            else:
                render(value)
        poll_id = root.after(100, poll)

    def load_manifest():
        return projects.load_task(Path(manifest.get()).resolve())

    button = ttk.Button(controls, text="Ejecutar", command=lambda: submit(load_manifest, True))
    button.pack(side="left", padx=(8, 0))
    ttk.Button(controls, text="Añadir a cola", command=lambda: submit(load_manifest, False)).pack(side="left", padx=(8, 0))
    def show_preview(load):
        try:
            preview = preview_task(load(), journal)
        except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError) as error:
            status.set(str(error))
            return None
        fill(context_view, json.dumps(preview, indent=2, ensure_ascii=False))
        fill(dependencies_view, format_dependencies(preview["context"], preview["verification"]))
        tabs.select(context_view.master)
        status.set("Vista previa · vuelve a Nueva tarea para encolar.")
        return preview

    new_task_tab(tabs, projects, show_preview, lambda load, preview: submit(load, False, preview=preview),
                 status.set)
    process_button = ttk.Button(queue_bar, text="Procesar cola", command=launch_run)
    process_button.pack(side="left")
    cancel_pending = ttk.Button(queue_bar, text="Cancelar seleccionada", command=cancel_selected, state="disabled")
    cancel_pending.pack(side="left", padx=(8, 0))
    compare_button = ttk.Button(queue_bar, text="Comparar métricas", command=compare_selected, state="disabled")
    compare_button.pack(side="left", padx=(8, 0))
    table.bind("<<TreeviewSelect>>", queue_selection)
    table.bind("<Double-1>", open_selected)
    open_review_button = ttk.Button(review_bar, text="Abrir revisión…", command=open_review)
    open_review_button.pack(side="left")
    recover_button = ttk.Button(review_bar, text="Recuperar tarea…", command=start_recovery)
    recover_button.pack(side="left", padx=(8, 0))
    cancel_button = ttk.Button(review_bar, text="Cancelar tarea", command=cancel, state="disabled")
    cancel_button.pack(side="left", padx=(8, 0))
    reviewer_button = ttk.Button(review_bar, text="Revisar con IA…", command=request_ai_review, state="disabled")
    reviewer_button.pack(side="left", padx=(8, 0))
    apply_button = ttk.Button(review_bar, text="Aprobar y aplicar…", command=approve, state="disabled")
    apply_button.pack(side="left", padx=(8, 0))
    poll_id = root.after(100, poll)

    def closing(event):
        if event.widget is root:
            root.after_cancel(poll_id)

    def close_window():
        nonlocal close_after_run
        if not processing:
            root.destroy()
        elif messagebox.askyesno("Cerrar AHDH", "¿Detener el procesamiento y cerrar cuando termine?",
                                 default="no", parent=root):
            close_after_run = True
            stop_processing.set()
            cancel()

    root.protocol("WM_DELETE_WINDOW", close_window)
    root.bind("<Destroy>", closing)
    root.mainloop()




def project_tab(tabs, projects):
    frame = ttk.Frame(tabs, padding=8)
    tabs.add(frame, text="Proyectos")
    ttk.Label(frame, text="Perfil JSON del proyecto").pack(anchor="w")
    editor = tk.Text(frame, height=12, undo=True)
    editor.pack(fill="both", expand=True)
    feedback = ttk.Label(frame)
    feedback.pack(fill="x")
    bar = ttk.Frame(frame)
    bar.pack(fill="x")
    selected = tk.StringVar()
    chooser = ttk.Combobox(bar, textvariable=selected, state="readonly")
    chooser.pack(side="left", fill="x", expand=True)
    template = {"name": "", "repo": "", "verify": ["py.exe", "-3.12", "-B", "verify.py"],
                "planner": "local", "allow_cloud": False}

    def show(profile):
        editor.delete("1.0", "end")
        editor.insert("1.0", json.dumps(profile, indent=2, ensure_ascii=False))

    def load(_event):
        show(projects.get(selected.get()))

    def refresh():
        chooser.configure(values=[profile["name"] for profile in projects.list()])

    def save():
        try:
            profile = json.loads(editor.get("1.0", "end"))
            name = profile.get("name") if isinstance(profile, dict) else None
            exists = any(p["name"].casefold() == name.casefold() for p in projects.list()) if isinstance(name, str) else False
            if exists and not messagebox.askyesno("Guardar perfil", f"¿Reemplazar el perfil de {name}?",
                                                 parent=frame):
                return
            stored = projects.save(profile, Path.cwd(), replace=exists)
        except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError) as error:
            feedback.configure(text=str(error))
            return
        refresh()
        selected.set(stored["name"])
        show(stored)
        feedback.configure(text=f"Perfil guardado: {stored['name']}.")

    chooser.bind("<<ComboboxSelected>>", load)
    ttk.Button(bar, text="Actualizar lista", command=refresh).pack(side="left")
    ttk.Button(bar, text="Guardar perfil", command=save).pack(side="left")
    refresh()
    show(template)


def new_task_tab(tabs, projects, show_preview, enqueue, show_status):
    frame = ttk.Frame(tabs, padding=8)
    tabs.add(frame, text="Nueva tarea")
    project = tk.StringVar()
    symbols = tk.StringVar()
    depends_on = tk.StringVar()
    attempts = tk.StringVar()
    max_seconds = tk.StringVar()
    ttk.Label(frame, text="Proyecto").pack(anchor="w")
    selector = ttk.Combobox(frame, textvariable=project, state="readonly",
                            postcommand=lambda: selector.configure(values=[p["name"] for p in projects.list()]))
    selector.pack(anchor="w", fill="x")
    ttk.Label(frame, text="Objetivo").pack(anchor="w", pady=(8, 0))
    objective = tk.Text(frame, height=4, wrap="word")
    objective.pack(fill="both", expand=True)
    ttk.Label(frame, text="Archivos editables (uno por línea)").pack(anchor="w", pady=(8, 0))
    files = tk.Text(frame, height=3, wrap="none")
    files.pack(fill="x")
    ttk.Label(frame, text="Símbolos (separados por espacios)").pack(anchor="w", pady=(8, 0))
    ttk.Entry(frame, textvariable=symbols).pack(fill="x")
    ttk.Label(frame, text="Dependencias de tareas (IDs separados por espacios)").pack(anchor="w", pady=(8, 0))
    ttk.Entry(frame, textvariable=depends_on).pack(fill="x")
    budget = ttk.Frame(frame)
    budget.pack(fill="x", pady=(8, 0))
    ttk.Label(budget, text="Intentos máximos (opcional)").pack(side="left")
    ttk.Spinbox(budget, from_=1, to=MAX_ATTEMPTS, width=5, textvariable=attempts).pack(side="left", padx=8)
    ttk.Label(budget, text="Plazo activo (s, opcional)").pack(side="left", padx=(8, 0))
    ttk.Entry(budget, width=8, textvariable=max_seconds).pack(side="left", padx=8)

    pinned_fields = pinned_preview = None

    def fields():
        data = {
            "version": 1, "project": project.get(),
            "objective": objective.get("1.0", "end-1c").strip(),
            "files": [line.strip() for line in files.get("1.0", "end-1c").splitlines() if line.strip()],
            "symbols": symbols.get().split(),
            "depends_on": depends_on.get().split(),
        }
        if value := attempts.get().strip():
            try:
                data["max_attempts"] = int(value)
            except ValueError:
                show_status("Indica un número entero de intentos.")
                return None
        if value := max_seconds.get().strip():
            try:
                data["max_seconds"] = int(value)
            except ValueError:
                show_status("Indica un plazo en segundos enteros.")
                return None
        return data

    def preview():
        nonlocal pinned_fields, pinned_preview
        data = fields()
        if data is None:
            return
        result = show_preview(lambda: projects.resolve_task(data, Path.cwd()))
        if result is not None:
            pinned_fields, pinned_preview = data, result

    def add():
        data = fields()
        if data is None:
            return
        if pinned_preview is not None and pinned_fields != data:
            show_status("La tarea cambió. Genera otra vista previa antes de encolar.")
            return
        enqueue(lambda: projects.resolve_task(data, Path.cwd()), pinned_preview)

    actions = ttk.Frame(frame)
    actions.pack(fill="x", pady=(8, 0))
    ttk.Button(actions, text="Vista previa", command=preview).pack(side="left")
    ttk.Button(actions, text="Añadir tarea a cola", command=add).pack(side="right")


def diagnostics_tab(tabs, projects, messages):
    frame = ttk.Frame(tabs, padding=8)
    tabs.add(frame, text="Estado")
    controls = ttk.Frame(frame)
    controls.pack(fill="x")
    profile = tk.StringVar()
    include_codex = tk.BooleanVar()
    ttk.Label(controls, text="Proyecto").pack(side="left")
    selector = ttk.Combobox(controls, textvariable=profile, state="readonly", width=22)
    selector.pack(side="left", padx=8)
    ttk.Checkbutton(controls, text="Consultar ChatGPT Plus", variable=include_codex).pack(side="left")
    view = tk.Text(frame, state="disabled", wrap="word")
    view.pack(fill="both", expand=True, pady=(8, 0))

    def refresh():
        selector.configure(values=["", *(p["name"] for p in projects.list())])

    def start():
        settings = projects.get(profile.get()) if profile.get() else {}
        endpoint = settings.get("endpoint", "http://127.0.0.1:11434")
        model = settings.get("model", MODEL)
        mode = "hybrid" if include_codex.get() else "local"
        button.configure(state="disabled")

        def worker():
            report = check_environment(endpoint, model, mode)
            lines = [f"Python {report['python']['version']}",
                     "Git disponible" if report["git"]["ok"] else "Git no disponible"]
            ollama = report["ollama"]
            lines.append(f"Ollama · {model} disponible" if ollama["ok"] else f"Ollama · {ollama['error']}")
            codex = report.get("codex")
            if codex:
                if codex["ok"]:
                    lines.append("ChatGPT Plus · cupo incluido · sin saldo de créditos de pago")
                    lines.extend(f"{label} · {value:g} % usado" for label, value in codex["used_percent"].items())
                else:
                    lines.append(f"Codex · {codex['error']}")
            messages.put(("diagnostics_result", (button, view, "\n".join(lines))))

        threading.Thread(target=worker, daemon=True).start()

    selector.configure(postcommand=refresh)
    button = ttk.Button(controls, text="Comprobar entorno", command=start)
    button.pack(side="right")
    refresh()


def semantic_tab(tabs, projects, messages, database):
    frame = ttk.Frame(tabs, padding=8)
    tabs.add(frame, text="Búsqueda")
    fields = ttk.Frame(frame)
    fields.pack(fill="x")
    fields.columnconfigure(1, weight=1)
    profile = tk.StringVar()
    scope = tk.StringVar()
    query = tk.StringVar()
    selector = ttk.Combobox(fields, textvariable=profile, state="readonly",
                            postcommand=lambda: selector.configure(values=[p["name"] for p in projects.list()]))
    for row, (label, widget) in enumerate((
        ("Proyecto", selector),
        ("Ámbito relativo", ttk.Entry(fields, textvariable=scope)),
        ("Consulta", ttk.Entry(fields, textvariable=query)),
    )):
        ttk.Label(fields, text=label).grid(row=row, column=0, sticky="w", padx=(0, 8))
        widget.grid(row=row, column=1, sticky="ew", pady=2)
    result = tk.Text(frame, state="disabled", wrap="word")
    result.pack(fill="both", expand=True)

    def submit():
        name, text, prefix = profile.get(), query.get(), scope.get().strip()
        button.configure(state="disabled")

        def worker():
            try:
                settings = projects.get(name)
                payload = semantic_search(Path(settings["repo"]), text, prefix, settings["endpoint"],
                                          settings["model"], 5, database=database)
                answer = json.dumps(payload, indent=2, ensure_ascii=False)
            except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError) as error:
                answer = str(error)
            messages.put(("semantic_result", (button, result, answer)))

        threading.Thread(target=worker, daemon=True).start()

    button = ttk.Button(fields, text="Buscar", command=submit)
    button.grid(row=3, column=1, sticky="w", pady=4)
