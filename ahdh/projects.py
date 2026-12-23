"""Shared persistent project profiles for the CLI and desktop."""

from contextlib import closing
from dataclasses import replace
import json
from pathlib import Path
import re
import sqlite3

from .core import Task, validation_command
from .repository import git, validate_path

NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,47}")
PROFILE_FIELDS = {"name", "repo", "verify", "model", "endpoint", "planner", "max_attempts", "max_seconds", "allow_cloud", "verification_profiles", "verification_paths", "editor", "allow_cloud_source", "verification_isolation", "verification_python_zip", "read_only", "requirements"}
TASK_FIELDS = {"version", "project", "objective", "files", "symbols", "semantic_scope", "verification_profile", "read_only", "max_attempts", "max_seconds", "requirements", "depends_on"}


class Projects:
    def __init__(self, journal):
        self.database = journal.database
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS projects "
                       "(name TEXT PRIMARY KEY COLLATE NOCASE, settings TEXT NOT NULL)")

    def get(self, name):
        if not isinstance(name, str) or not NAME.fullmatch(name):
            raise ValueError("Identificador de proyecto no válido.")
        with closing(sqlite3.connect(self.database)) as db:
            row = db.execute("SELECT settings FROM projects WHERE name = ?", (name,)).fetchone()
        if row is None:
            raise ValueError(f"No se encontró el proyecto {name}.")
        return json.loads(row[0])

    def list(self):
        with closing(sqlite3.connect(self.database)) as db:
            return [json.loads(row[0]) for row in db.execute(
                "SELECT settings FROM projects ORDER BY name")]

    def save(self, data, base, *, replace=False):
        if not isinstance(data, dict) or data.keys() - PROFILE_FIELDS:
            raise ValueError("El perfil contiene campos no admitidos.")
        name = data.get("name")
        if not isinstance(name, str) or not NAME.fullmatch(name):
            raise ValueError("Usa de 1 a 48 caracteres, letras ASCII, números, punto, guion o guion bajo.")
        allow_cloud = data.get("allow_cloud", False)
        if type(allow_cloud) is not bool:
            raise ValueError("allow_cloud debe ser un booleano.")
        planner = data.get("planner", "local")
        task = Task.from_data({**data, "planner": "local" if planner == "auto" else planner,
                               "version": 1, "objective": "Validate project settings"}, base)
        if task.editor == "codex-plus" and planner == "auto":
            raise ValueError("Un perfil de edición cloud no puede usar el planificador automático.")
        if task.planner == "codex-plus" and not allow_cloud:
            raise ValueError("Codex Plus requiere allow_cloud=true en el perfil.")
        suites = data.get("verification_profiles", {})
        if not isinstance(suites, dict) or len(suites) > 16:
            raise ValueError("verification_profiles admite hasta 16 perfiles con nombre.")
        for suite, commands in suites.items():
            if not NAME.fullmatch(suite) or not isinstance(commands, list) or not 1 <= len(commands) <= 8:
                raise ValueError("Cada perfil de verificación requiere un nombre y entre uno y ocho comandos.")
            for command in commands:
                validation_command(command)
        paths = data.get("verification_paths", {})
        if not isinstance(paths, dict) or paths.keys() - suites.keys():
            raise ValueError("verification_paths solo puede referirse a perfiles de verificación guardados.")
        for prefixes in paths.values():
            if not isinstance(prefixes, list) or not 1 <= len(prefixes) <= 32:
                raise ValueError("Cada regla requiere entre una y 32 rutas.")
            for prefix in prefixes:
                if not isinstance(prefix, str):
                    raise ValueError("Las rutas de verificación deben ser texto.")
                validate_path(prefix)
        root = Path(git(task.repo, "rev-parse", "--show-toplevel").stdout.decode("utf-8").strip()).resolve()
        if root != task.repo:
            raise ValueError("Selecciona la raíz del repositorio Git.")
        git(root, "rev-parse", "--verify", "HEAD^{commit}")
        profile = {"name": name, "repo": str(root), "verify": list(task.verify), "model": task.model,
                   "endpoint": task.endpoint, "planner": planner, "max_attempts": task.max_attempts,
                   "allow_cloud": allow_cloud, "verification_profiles": suites, "verification_paths": paths,
                   "editor": task.editor, "allow_cloud_source": data.get("allow_cloud_source") is True,
                   "verification_isolation": task.verification_isolation}
        if data.get("read_only"):
            profile["read_only"] = data["read_only"]
        if task.requirements:
            profile["requirements"] = task.requirements
        if task.max_seconds is not None:
            profile["max_seconds"] = task.max_seconds
        if task.verification_python_zip is not None:
            profile["verification_python_zip"] = task.verification_python_zip
        statement = "INSERT INTO projects (name, settings) VALUES (?, ?)"
        if replace:
            statement += " ON CONFLICT(name) DO UPDATE SET settings=excluded.settings"
        try:
            with closing(sqlite3.connect(self.database)) as db, db:
                db.execute(statement, (name, json.dumps(profile, ensure_ascii=False)))
        except sqlite3.IntegrityError as error:
            raise ValueError(f"El proyecto {name} ya existe. Confirma su reemplazo explícitamente.") from error
        return profile

    def load_task(self, manifest):
        task = json.loads(manifest.read_text(encoding="utf-8-sig"))
        return self.resolve_task(task, manifest.parent)

    def resolve_task(self, task, base):
        if not isinstance(task, dict):
            raise ValueError("El manifiesto debe ser un objeto JSON.")
        if "project" in task:
            if task.keys() - TASK_FIELDS:
                raise ValueError("Una tarea con perfil solo puede declarar campos de tarea y elegir un perfil de verificación.")
            profile = self.get(task["project"])
            if "max_attempts" in task:
                limit = task["max_attempts"]
                if type(limit) is not int or not 1 <= limit <= profile["max_attempts"]:
                    raise ValueError(f"Indica entre 1 y {profile['max_attempts']} intentos para esta tarea.")
            if "max_seconds" in task and profile.get("max_seconds") is not None:
                limit = task["max_seconds"]
                if type(limit) is not int or not 1 <= limit <= profile["max_seconds"]:
                    raise ValueError(f"Indica entre 1 y {profile['max_seconds']} segundos para esta tarea.")
            task = {**profile, **task}
            selected = task.get("verification_profile")
            if selected is not None:
                if not isinstance(selected, str) or selected not in profile.get("verification_profiles", {}):
                    raise ValueError("El perfil de verificación seleccionado no existe.")
                commands = profile["verification_profiles"][selected]
                task["verify"], task["verify_additional"] = commands[0], commands[1:]
            resolved = Task.from_data({**task, "planner": "local"} if profile["planner"] == "auto"
                                      else task, base)
            policy = None
            if selected is None and profile.get("verification_paths"):
                policy = {"paths": profile["verification_paths"], "profiles": profile["verification_profiles"]}
            return replace(resolved, verification_policy=policy, project=profile["name"],
                           auto_cloud=profile["allow_cloud"] if profile["planner"] == "auto" else None)
        if "verification_profile" in task:
            raise ValueError("Selecciona un proyecto para usar un perfil de verificación.")
        return Task.from_data(task, base)
