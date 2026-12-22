import hashlib
from pathlib import Path
from .errors import AgentError

VERSION = "26.1.7.5653"
SUPPORTED = {
    "FL64.exe": "4c839f24da13885fef7190d81c792fe2a2e0248dcfce9cb5f400a48ae0520c65",
    "FLEngine_x64.dll": "b2c64da40921cf262c15c5b25c2b0422e4d1851e953c87e0bc38ed2c19f9496d",
    "Shared/Python/python312.dll": "0cc4e557972488eb99ea4aeb3d29f3ade974ef3bcd47c211911489a189a0b6f2",
}

def sha256(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as f:
        while block := f.read(1024 * 1024): h.update(block)
    return h.hexdigest()

def inspect_installation(executable):
    executable = Path(executable)
    results = []
    for relative, expected in SUPPORTED.items():
        path = executable.parent / relative
        actual = sha256(path) if path.is_file() else None
        results.append({"file": str(path), "expected_sha256": expected, "actual_sha256": actual, "matches": actual == expected})
    return {"target_version": VERSION, "supported": all(x["matches"] for x in results), "files": results}

def require_installation(executable):
    result = inspect_installation(executable)
    if not result["supported"]: raise AgentError("FL_VERSION_MISMATCH", "FL binaries do not match the tested installation; injection and writes are disabled", result)
    return result
