"""Offline reader for an original handover ZIP. Check the trusted external digest separately."""

import hashlib, io, json, re, sys, zipfile
from pathlib import PurePosixPath, Path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def validate(path):
    assert sys.flags.optimize == 0
    base = "dataguard-ai/"
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        entries = z.namelist()
        assert len(entries) == len({n.casefold() for n in entries})
        for name in entries:
            p = PurePosixPath(name)
            assert (
                name.startswith(base)
                and str(p) == name
                and ".." not in p.parts
                and "\\" not in name
                and ":" not in name
            )
            assert not set(p.parts) & {
                ".git",
                ".data",
                ".venv",
                ".work",
                "node_modules",
                "__pycache__",
                "dist",
                "build",
                ".env",
                ".aws",
                "credentials",
                "local-secret",
            }
            assert not name.lower().endswith(
                (".tar.gz", ".pyc", ".pem", ".key", ".dll", ".so", ".pyd", ".log")
            )
        reader = lambda key: z.read(base + key)
        manifest = reader("validation/files.sha256").decode().splitlines()
        keys = set()
        for line in manifest:
            h, key = line.split("  ", 1)
            assert digest(reader(key)) == h, key
            keys.add(base + key)
        assert keys == set(entries) - {base + "validation/files.sha256"}
        print("SHA-256", digest(path.read_bytes()), "ZIP bytes", path.stat().st_size)
        print(
            "CRC and path checks",
            len(entries),
            "entries. Internal file hashes",
            len(keys),
            "(excludes the manifest itself).",
        )
        paths = reader("reference/Revised_Master.md").decode().split("## 2 ")[1].split("## 3 ")[0]
        expected = []
        for row in paths.splitlines():
            if row.startswith("- "):
                for item in re.split(r", ", row[2:]):
                    group = re.search(r"{([^}]+)}", item)
                    expected.extend(
                        [item.replace(group[0], k) for k in group[1].split(",")] if group else [item]
                    )
        missing = {n for n in expected if base + n not in keys}
        assert len(expected) > 50 and not missing, missing
        print("Required paths", len(expected), "present")
        hashes = json.loads(reader("artifacts/checksums.json"))
        assert set(hashes) == {"api_handler", "file_coordinator", "data_processor", "email_notifier"}
        for name, meta in hashes.items():
            data = reader("artifacts/" + name + ".zip")
            assert len(data) == meta["bytes"] < 15000000 and digest(data) == meta["sha256"]
            with zipfile.ZipFile(io.BytesIO(data)) as fn:
                assert fn.testzip() is None
                assert sum(e.file_size for e in fn.infolist()) == meta["expanded"]
                assert meta["expanded"] + 198437963 == meta["combined_reference"] < 250 * 1024 * 1024
                assert {"handler.py", "dependencies.json", "shared/__init__.py"} <= set(fn.namelist())
                for file in fn.namelist():
                    assert (
                        file.endswith(".py") or "license" in file.lower() or file == "dependencies.json"
                    )
                    if file.endswith(".py"):
                        compile(fn.read(file), file, "exec")
            print(name, len(data), meta["expanded"], meta["sha256"])
        for n in ("Project_Report", "Research_Paper"):
            assert reader("docs/" + n + ".pdf").startswith(b"%PDF-")
        with zipfile.ZipFile(io.BytesIO(reader("presentation/DataGuard_AI.pptx"))) as ppt:
            assert ppt.testzip() is None
            assert (
                len([n for n in ppt.namelist() if re.fullmatch("ppt/slides/slide[0-9]+.xml", n)]) == 16
            )
            assert sum(n.endswith(".xlsx") for n in ppt.namelist()) == 2
        print("PASS nested ZIP CRC, source compilation, reference sizes and academic file checks")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O")
    validate(Path(sys.argv[1]))
