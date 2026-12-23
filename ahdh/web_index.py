"""Optional index of JavaScript and TypeScript declarations and relative imports."""

from collections import defaultdict
import json
import os
from pathlib import Path, PurePosixPath
import posixpath
import shutil
import subprocess

from .context_index import metadata_for
from .repository import digest

EXTENSIONS = (".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".cts", ".tsx")

TYPESCRIPT_EXTENSIONS = {".ts", ".mts", ".cts", ".tsx"}
TYPESCRIPT_SUBSTITUTIONS = {
    ".js": (".ts", ".tsx", ".d.ts", ".js", ".jsx"),
    ".mjs": (".mts", ".d.mts", ".mjs"),
    ".cjs": (".cts", ".d.cts", ".cjs"),
    ".jsx": (".tsx", ".jsx"),
}


def relative_imports(name, imports, tracked):
    directory = posixpath.dirname(name)
    for specifier in imports:
        if not specifier.startswith(("./", "../")):
            continue
        base = posixpath.normpath(posixpath.join(directory, specifier))
        stem, suffix = posixpath.splitext(base)
        paths = [base]
        if suffix in TYPESCRIPT_SUBSTITUTIONS:
            substitutions = [stem + extension for extension in TYPESCRIPT_SUBSTITUTIONS[suffix]]
            paths = substitutions if PurePosixPath(name).suffix in TYPESCRIPT_EXTENSIONS else paths + substitutions
        elif not suffix:
            paths.extend(base + extension for extension in EXTENSIONS)
            paths.extend(base + "/index" + extension for extension in EXTENSIONS)
        match = next((path for path in paths if path in tracked and path.endswith(EXTENSIONS)), None)
        if match:
            yield match


def web_modules(repo, tracked, max_bytes, ignored, database=None):
    setting = os.environ.get("AHDH_TYPESCRIPT")
    if not setting:
        return
    compiler = Path(setting)
    node = shutil.which("node.exe")
    if not node or not compiler.is_absolute() or not compiler.is_file():
        raise ValueError("AHDH_TYPESCRIPT requiere Node y la ruta absoluta a un compilador TypeScript instalado.")
    script = Path(__file__).with_name("analyze_web_sources.cjs")
    groups = defaultdict(list)
    for name, meta in tracked.items():
        path = PurePosixPath(name)
        if (path.suffix in EXTENSIONS and meta[1] <= max_bytes
                and not ignored.intersection(part.casefold() for part in path.parts[:-1])):
            groups[path.suffix].append((name, *meta))
    if not groups:
        return
    identity = digest(compiler.read_bytes()) + ":" + digest(script.read_bytes())
    for suffix, entries in groups.items():
        for offset in range(0, len(entries), 128):
            batch = entries[offset:offset + 128]
            records, _ = metadata_for(
                repo, batch, database, parser=f"typescript:{suffix}:{identity}",
                analyze_batch=lambda blobs: analyze_sources(node, script, compiler, blobs),
            )
            for name, oid, _ in batch:
                row = records[oid]
                if row is not None:
                    yield name, row, tuple(relative_imports(name, row["imports"], tracked))


def analyze_sources(node, script, compiler, blobs):
    documents = []
    for name, raw in blobs:
        try:
            source = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            yield name, None
            continue
        documents.append({"name": name, "source": source})
    if not documents:
        return
    completed = subprocess.run(
        [node, str(script), str(compiler)], cwd=script.parent,
        input=json.dumps(documents, ensure_ascii=False).encode("utf-8"),
        capture_output=True, check=True, timeout=60, creationflags=subprocess.CREATE_NO_WINDOW,
    )
    for row in json.loads(completed.stdout)["files"]:
        result = None if row["syntaxErrors"] else {
            "symbols": row["symbols"], "imports": row["imports"],
            "description": "", "definition_docs": "",
        }
        yield row["name"], result
