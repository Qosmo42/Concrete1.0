"""Approve a verified patch and apply its exact bytes to the recorded Git revision."""

from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
import re
import subprocess

from .repository import digest, git, git_command, repository_environment, validate_path

RUN_ID = re.compile(r"[a-f0-9]{32}")
GIT_ID = re.compile(r"(?:[a-f0-9]{40}|[a-f0-9]{64})")


class ReviewError(ValueError):
    """The patch cannot be reviewed or applied safely."""


@dataclass(frozen=True)
class Review:
    run: str
    repo: Path
    revision: str
    sha256: str
    editable: tuple[str, ...]
    patch: bytes


def read_patch(journal, run, expected_sha256):
    if not RUN_ID.fullmatch(run):
        raise ReviewError("El identificador de ejecución no es válido.")
    patch_path = journal.root / "artifacts" / f"{run}.patch"
    if not patch_path.resolve().is_relative_to(journal.root.resolve()):
        raise ReviewError("El parche está fuera del directorio de artefactos.")
    patch = patch_path.read_bytes()
    if not patch or digest(patch) != expected_sha256:
        raise ReviewError("El parche cambió desde su verificación.")

    return patch


def load_review(journal, run):
    if not RUN_ID.fullmatch(run):
        raise ReviewError("El identificador de ejecución no es válido.")
    events = journal.events(run)
    by_type = {event["event"]: event for event in events}
    if "applied" in by_type:
        raise ReviewError("El parche ya se aplicó.")
    if not {"started", "context", "patch", "verified", "review"} <= by_type.keys():
        raise ReviewError("La ejecución no tiene un parche verificado para aplicar.")
    if by_type["verified"].get("exit_code") != 0:
        raise ReviewError("El parche no superó la verificación.")
    original = by_type["started"]
    revision = original["revision"]
    if not GIT_ID.fullmatch(revision):
        raise ReviewError("La revisión registrada no es válida.")
    fingerprint = by_type["patch"].get("sha256")
    patch = read_patch(journal, run, fingerprint)

    context = by_type["context"]
    editable = context.get("editable")
    if editable is None:
        # Early runs had only an explicit edit list and no read-only context.
        editable = [name for name, metadata in context["files"].items() if metadata.get("editable", True)]
    paths = tuple(validate_path(name) for name in editable)
    if not paths or len({name.casefold() for name in paths}) != len(paths):
        raise ReviewError("El alcance de edición registrado no es válido.")
    return Review(run, Path(original["repo"]).resolve(strict=True), revision, fingerprint, paths, patch)


def assert_revision(review):
    current = git(review.repo, "rev-parse", "--verify", "HEAD^{commit}").stdout.decode().strip()
    if current != review.revision:
        raise ReviewError(f"La revisión Git cambió de {review.revision[:12]} a {current[:12]}.")


@contextmanager
def lock_revision(review):
    # A prepared verify-only transaction locks HEAD and its ref, then aborts without writing refs.
    command = git_command(review.repo, "update-ref", "--stdin")
    with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, env=repository_environment()) as process:
        try:
            process.stdin.write(f"start\nverify HEAD {review.revision}\nprepare\n".encode())
            process.stdin.flush()
            if process.stdout.readline().strip() != b"start: ok" or (
                    process.stdout.readline().strip() != b"prepare: ok"):
                assert_revision(review)
                raise ReviewError("Git no pudo bloquear la revisión para aplicar el parche.")
            yield
        finally:
            # Closing without a commit aborts, including when an exception interrupts apply.
            try:
                process.stdin.close()
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def patch_paths(review):
    report = git(review.repo, "apply", "--numstat", "-z", "-",
                 input_data=review.patch, preserve_eol=True).stdout
    names = []
    for row in report.rstrip(b"\0").split(b"\0"):
        added, removed, raw = row.split(b"\t", 2)
        if not added.isdigit() or not removed.isdigit() or not raw:
            raise ReviewError("El parche incluye un cambio binario o un movimiento de archivo.")
        name = validate_path(raw.decode("utf-8"))
        if name not in review.editable or name in names:
            raise ReviewError(f"El parche modifica una ruta fuera del alcance aprobado: {name}")
        names.append(name)
    return names


def check_worktree(review, names):
    root = Path(git(review.repo, "rev-parse", "--show-toplevel").stdout.decode().strip()).resolve()
    if root != review.repo:
        raise ReviewError("La ruta registrada ya no es la raíz del repositorio Git.")
    index = git(root, "diff", "--cached", "--quiet", review.revision, "--", *names, check=False,
                preserve_eol=True)
    if index.returncode:
        raise ReviewError("Hay cambios preparados en los archivos que modifica el parche.")
    for name in names:
        target = root / name
        if not target.is_file() or target.resolve() != target:
            raise ReviewError(f"Archivo ausente o redirigido en el repositorio: {name}")
        committed = git(root, "rev-parse", "--verify", f"{review.revision}:{name}").stdout.strip()
        current = git(root, "hash-object", f"--path={name}", "--", name,
                      preserve_eol=True).stdout.strip()
        if current != committed:
            raise ReviewError(f"Hay cambios locales en {name}.")


def apply_review(journal, run, approved_sha256):
    try:
        review = load_review(journal, run)
        if approved_sha256 != review.sha256:
            raise ReviewError("La huella aprobada no coincide con el parche verificado.")
        assert_revision(review)
        with lock_revision(review):
            # Check again under the Git reference lock, including the previous-apply event.
            fresh = load_review(journal, run)
            if fresh != review:
                raise ReviewError("La revisión o el contenido aprobado cambió durante la aplicación.")
            names = patch_paths(review)
            check_worktree(review, names)
            git(review.repo, "apply", "--check", "--whitespace=nowarn", "-",
                input_data=review.patch, preserve_eol=True)
            journal.record(run, "approved", sha256=review.sha256, revision=review.revision)
            git(review.repo, "apply", "--whitespace=nowarn", "-",
                input_data=review.patch, preserve_eol=True)
            journal.record(run, "applied", sha256=review.sha256, revision=review.revision, files=names)
        return names
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        message = str(error)
        if isinstance(error, subprocess.CalledProcessError) and error.stderr:
            message = error.stderr[:2000].decode("utf-8", errors="replace").strip()
        if RUN_ID.fullmatch(run) and journal.events(run):
            journal.record(run, "apply_rejected", error=message)
        raise ReviewError(message) from error
