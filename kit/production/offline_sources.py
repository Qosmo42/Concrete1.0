"""Verify reviewed reference copies and their visual-only exports without opening places."""
from pathlib import Path
import hashlib
import json

INDEX = Path(__file__).with_name("offline_sources.json")


def manifest():
    return json.loads(INDEX.read_bytes())


def matches(root, relative, digest):
    p = root / relative
    try:
        return (p.resolve().is_relative_to(root.resolve()) and p.is_file()
                and hashlib.sha256(p.read_bytes()).hexdigest() == digest)
    except (OSError, RuntimeError):
        return False


def verify(root):
    data = manifest()
    errors = []
    for rel, record in data["sources"].items():
        if not matches(root, rel, record["sha256"]):
            errors.append("Missing or changed offline reference. Restore the reviewed vault copy of " + rel)
    for rel, (digest, _) in data["exports"].items():
        if not matches(root, rel, digest):
            errors.append("Missing or changed visual export. Recheck before import " + rel)
    return errors


def check_export(root, code, model):
    data = manifest()
    for rel, (digest, _) in data["exports"].items():
        if rel.endswith(" - " + str(code) + ".rbxmx") or model == root / rel:
            if model != root / rel or not matches(root, rel, digest):
                raise ValueError("Visual export changed. Restore the reviewed model and run doctor.")
            return True
    return False

