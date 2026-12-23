"""Prepare read-only verifier inputs and launch supported runtimes in AppContainer."""

import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from zipfile import is_zipfile

from .appcontainer import run, temporary_profile, verifier_profile_name
from .context import repository_files


def copy_runtime(executable, destination):
    kind = executable.name.casefold()
    if kind == "node.exe":
        shutil.copy2(executable, destination)
    elif kind == "python.exe":
        for pattern in ("python.exe", "python3*.dll", "vcruntime*.dll"):
            for file in executable.parent.glob(pattern):
                shutil.copy2(file, destination)
        for name in ("Lib", "DLLs"):
            shutil.copytree(executable.parent / name, destination / name,
                            ignore=shutil.ignore_patterns("site-packages", "__pycache__"))
    return destination / executable.name


def stage_python_zip(spec, destination):
    limit = 64 * 1024 * 1024
    digest = hashlib.sha256()
    remaining = limit
    path = Path(spec["path"])
    if not path.is_file():
        raise ValueError("El ZIP de verificación Python debe ser un archivo local.")
    with path.open("rb") as source, destination.open("xb") as target:
        while chunk := source.read(1024 * 1024):
            remaining -= len(chunk)
            if remaining < 0:
                raise ValueError("El ZIP de verificación Python supera 64 MiB.")
            digest.update(chunk)
            target.write(chunk)
    if digest.hexdigest() != spec["sha256"]:
        raise ValueError("La huella SHA-256 del ZIP de verificación Python cambió.")
    if not is_zipfile(destination):
        raise ValueError("La dependencia de verificación Python no es un ZIP válido.")


def run_verifier(checkout, revision, verification_run, command, output, *, python_zip=None):
    executable = Path(command[0])
    kind = executable.name.casefold()
    if kind not in {"python.exe", "node.exe"}:
        raise ValueError("El aislamiento AppContainer admite verificadores Python y Node.")
    if kind == "python.exe" and not all((executable.parent / name).is_dir() for name in ("Lib", "DLLs")):
        if (executable.parent.parent / "pyvenv.cfg").is_file():
            raise ValueError(
                "AppContainer no admite el intérprete de un entorno virtual. Indica el Python base "
                "y usa dependencias versionadas que el verificador pueda importar, o elige el modo "
                "de confianza si necesitas usar ese entorno virtual."
            )
        raise ValueError("AppContainer necesita una instalación estándar de Python con Lib y DLLs.")
    environment = {key: os.environ[key] for key in ("SystemRoot", "USERPROFILE", "LOCALAPPDATA")}
    profile = verifier_profile_name(verification_run)
    with tempfile.TemporaryDirectory(prefix="ahdh-isolated-") as directory, temporary_profile(profile) as (sid, sid_text):
        root = Path(directory).resolve()
        payload = root / "input"
        tree = payload / "checkout"
        runtime = payload / "runtime"
        tree.mkdir(parents=True)
        runtime.mkdir()
        binary = copy_runtime(executable, runtime)
        if python_zip is not None and kind == "python.exe":
            archive = runtime / "dependency.zip"
            stage_python_zip(python_zip, archive)
            environment["PYTHONPATH"] = str(archive)
        for name in repository_files(checkout, revision):
            source = checkout / name
            if source.resolve() != source or not source.is_file():
                raise ValueError(f"No se puede copiar la ruta versionada para verificar: {name}")
            target = tree / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
        subprocess.run(
            [str(Path(environment["SystemRoot"]) / "System32" / "icacls.exe"),
             str(payload), "/grant", f"*{sid_text}:(OI)(CI)(RX)"],
            capture_output=True, check=True, timeout=15, creationflags=subprocess.CREATE_NO_WINDOW,
        )
        options = ["-B", "-S"] if kind == "python.exe" else ["--preserve-symlinks", "--preserve-symlinks-main"]
        return run(sid, [str(binary), *options, *command[1:]], tree, environment, output)
