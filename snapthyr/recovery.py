"""Export verified restores as an independently decryptable age-encrypted ZIP."""

import hashlib
import io
import json
import tempfile
import zipfile
from pathlib import Path

import pyrage

from .agent.restore import _target_path

MAX_KIT = 128 * 1024**2


def new_identity():
    key = pyrage.x25519.Identity.generate()
    return str(key.to_public()), f"# public key: {key.to_public()}\n{key}\n"


def unlock(ciphertext: bytes, key_file: str) -> bytes:
    """Authenticate before returning any plaintext. Never extract uploaded paths."""
    if len(ciphertext) > MAX_KIT + 1024**2 or len(key_file) > 4096:
        raise ValueError("Recovery kit or key file exceeds the size limit")
    try:
        secret = next(
            line.strip() for line in key_file.splitlines() if line.startswith("AGE-SECRET-KEY-")
        )
        content = pyrage.decrypt(ciphertext, [pyrage.x25519.Identity.from_str(secret)])
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            if not archive.namelist() or any(
                item.compress_type != zipfile.ZIP_STORED for item in archive.infolist()
            ):
                raise ValueError("Unexpected ZIP format")
        return content
    except (
        StopIteration,
        pyrage.DecryptError,
        pyrage.IdentityError,
        ValueError,
        zipfile.BadZipFile,
    ) as exc:
        raise ValueError("Cannot open kit. Check the key and the encrypted file.") from exc


def _verified_paths(rt, event):
    base = rt.cfg.home_path / "restored"
    root = Path(event["target"])
    if (
        not root.is_dir()
        or root.resolve().parent != base.resolve()
        or base.resolve().parent != rt.cfg.home_path.resolve()
        or root.is_symlink()
        or getattr(root, "is_junction", lambda: False)()
    ):
        raise ValueError("Restored copy is missing. Restore the selected point again.")
    selection = json.loads(event["scope"])
    files = [
        f
        for f in rt.catalog.job_files(event["job_id"])
        if selection == ["*"]
        or any(f["path"] == name or f["path"].startswith(name.rstrip("/") + "/") for name in selection)
    ]
    if not files or len(files) != event["files_restored"]:
        raise ValueError("Incomplete restore record. Restore again.")
    for f in files:
        path = _target_path(root, f["path"])
        if path.resolve() != root.resolve() / f["path"] or not path.is_file() or path.is_symlink():
            raise ValueError("Restore output moved or missing")
        yield path, f


def _copy_checked(path, row, output):
    digest = hashlib.sha256()
    remaining = row["size"]
    with path.open("rb") as source:
        while piece := source.read(1024 * 1024):
            remaining -= len(piece)
            if remaining < 0:
                raise ValueError("Restored file grew. Restore again.")
            digest.update(piece)
            output.write(piece)
    if remaining or digest.hexdigest() != row["sha256"]:
        raise ValueError("Restored file changed since verification. Restore again.")


def download(rt, event, recipient=None):
    """Return a seekable verified snapshot. Ignore unrelated files in the output directory."""
    encrypted = recipient is not None
    if encrypted:
        if event["bytes_restored"] > MAX_KIT or event["files_restored"] > 10000:
            raise ValueError("Select at most 128 MiB and 10,000 files per recovery kit.")
        try:
            public_key = pyrage.x25519.Recipient.from_str(recipient.strip())
        except pyrage.RecipientError as exc:
            raise ValueError("Use an age public key beginning with age1.") from exc
    out = io.BytesIO() if encrypted else tempfile.SpooledTemporaryFile(max_size=8 * 1024**2)
    try:
        paths = _verified_paths(rt, event)
        if event["files_restored"] == 1 and not encrypted:
            path, row = next(paths)
            name = path.name
            _copy_checked(path, row, out)
        else:
            name = f"Snapthyr-{event['job_id']}.zip"
            with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as archive:
                for path, row in paths:
                    with archive.open(row["path"], "w", force_zip64=True) as member:
                        _copy_checked(path, row, member)
            if encrypted:
                if out.tell() > MAX_KIT:
                    raise ValueError("ZIP exceeds 128 MiB. Restore fewer files for this kit.")
                cipher = pyrage.encrypt(out.getvalue(), [public_key])
                out.close()
                return io.BytesIO(cipher), name + ".age"
        out.seek(0)
        return out, name
    except Exception:
        out.close()
        raise


def compare(cat, job_id):
    job = cat.job(job_id)
    if not job or job["expired"] or job["status"] != "success" or not job["manifest_key"]:
        raise ValueError("Select a retained point")
    prev = cat.last_job(job["source_id"], before_id=job_id)
    if not prev:
        return {"previous": None}

    def index(number):
        return {f["path"]: f["sha256"] for f in cat.job_files(number)}

    a, b = index(prev["id"]), index(job_id)
    groups = {
        "Added": b.keys() - a.keys(),
        "Removed": a.keys() - b.keys(),
        "Changed": {p for p in a.keys() & b.keys() if a[p] != b[p]},
    }
    return {
        "previous": prev["id"],
        "groups": {k: {"count": len(v), "paths": sorted(v)[:80]} for k, v in groups.items()},
    }
