"""Resolve Python definitions and static imports at a committed Git revision."""



import ast

from collections import defaultdict, deque

from dataclasses import dataclass

import os

from pathlib import PurePosixPath

import re

import time



from .context_index import metadata_for
from .web_index import EXTENSIONS as WEB_EXTENSIONS, web_modules

from .repository import blob_batch, digest, git, validate_path



CONTEXT_BYTES = 16000

MAX_FILE_BYTES = 12000

MAX_ANALYSIS_BYTES = 256 * 1024

MAX_EDITABLE = 8

MAX_CONTEXT_FILES = 32

IGNORED = {".venv", "venv", "node_modules", "dist", "build", "vendor", "__pycache__"}

SIMPLE_NAME = re.compile(r"\b[^\W\d]\w*\b", re.UNICODE)
QUALIFIED_NAME = re.compile(r"\b[^\W\d]\w*(?:\.[^\W\d]\w*)+\b", re.UNICODE)





@dataclass

class Context:

    files: dict[str, str]

    metadata: dict[str, dict]

    editable: tuple[str, ...]

    omitted: dict[str, str]

    index_stats: dict[str, int]
    consumers: tuple[str, ...] = ()
    unindexed_editable: tuple[str, ...] = ()





@dataclass(frozen=True)

class Module:

    names: tuple[str, ...]

    package: bool

    imports: list





def repository_files(repo, revision):

    listing = git(repo, "ls-tree", "-r", "-z", "--long", revision).stdout

    tracked = {}

    seen = set()

    for entry in listing.split(b"\0"):

        if not entry:

            continue

        attributes, raw_name = entry.split(b"\t", 1)

        mode, kind, oid, size = attributes.split()

        if mode not in (b"100644", b"100755") or kind != b"blob":

            continue

        try:

            name = validate_path(raw_name.decode())

        except ValueError:

            continue

        key = name.casefold()

        if key in seen:

            raise ValueError(f"El árbol contiene rutas incompatibles con Windows: {name}")

        seen.add(key)

        tracked[name] = (oid, int(size))

    return tracked





def module_names(name):

    parts = PurePosixPath(name).with_suffix("").parts

    package = parts[-1] == "__init__"

    parts = parts[:-1] if package else parts

    if not parts:

        return (), package

    options = [parts]

    if parts[0] == "src" and len(parts) > 1:

        options.insert(0, parts[1:])

    return tuple(".".join(option) for option in options), package





def python_index(entries, analysis):

    modules = {}

    by_module = defaultdict(set)

    by_symbol = defaultdict(set)

    for name, oid, _ in entries:

        entry = analysis[oid]

        if entry is None:

            continue

        names, package = module_names(name)

        modules[name] = Module(names, package, entry["imports"])

        for alias in names:

            by_module[alias].add(name)

        for definition in entry["symbols"]:

            by_symbol[definition.rsplit(".", 1)[-1]].add(name)

            by_symbol[definition].add(name)

            for alias in names:

                by_symbol[f"{alias}.{definition}"].add(name)

    return modules, by_module, by_symbol





def imports(module):

    for level, imported, names in module.imports:

        if level:

            prefixes = []

            for alias in module.names:

                parts = alias.split(".")

                package = parts if module.package else parts[:-1]

                if len(package) >= level:

                    prefixes.append(".".join(package[:len(package) - level + 1]))

        else:

            prefixes = [""]

        for prefix in prefixes:

            base = ".".join(part for part in (prefix, imported) if part)

            if base:

                yield base, names

                yield from ((f"{base}.{item}", ()) for item in names if item != "*")





def downstream_consumers(editable, modules, by_module):
    reverse = defaultdict(set)
    for consumer, module in modules.items():
        for imported, _ in imports(module):
            for dependency in by_module.get(imported, ()):
                if consumer != dependency:
                    reverse[dependency].add(consumer)
    seen = set(editable)
    pending = deque(editable)
    while pending:
        for consumer in reverse.get(pending.popleft(), ()):
            if consumer not in seen:
                seen.add(consumer)
                pending.append(consumer)
    return tuple(sorted(seen.difference(editable)))


def dependency_fragment(text, names, budget):

    lines = text.splitlines(keepends=True)

    ranges = []

    sections = []

    for node in ast.parse(text).body:

        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):

            bindings = {node.name}

            start = min([node.lineno, *(item.lineno for item in node.decorator_list)])

        elif isinstance(node, (ast.Assign, ast.AnnAssign)):

            targets = node.targets if isinstance(node, ast.Assign) else [node.target]

            bindings = {item.id for item in targets if isinstance(item, ast.Name)}

            start = node.lineno

        else:

            continue

        if not bindings.intersection(names):

            continue

        stop = node.end_lineno

        section = f"# Source lines {start}-{stop}\n" + "".join(lines[start - 1:stop])

        size = len(section.encode("utf-8"))

        if size > budget:

            continue

        budget -= size

        sections.append(section)

        ranges.append([start, stop])

    return "".join(sections), ranges





def select_context(repo, revision, explicit, symbols, objective, database=None, *, include_consumers=False, read_only=()):

    clock = time.perf_counter_ns()

    tracked = repository_files(repo, revision)

    for name in (*explicit, *read_only):

        if name not in tracked or tracked[name][1] > MAX_FILE_BYTES:

            raise ValueError(f"Archivo explícito no disponible o demasiado grande: {name}")

    entries = [(name, *meta) for name, meta in tracked.items()

               if name.endswith(".py") and meta[1] <= MAX_ANALYSIS_BYTES and (

                   name in explicit or not IGNORED.intersection(

                       part.casefold() for part in PurePosixPath(name).parts[:-1]))]

    analysis, index_stats = metadata_for(repo, entries, database)

    modules, by_module, by_symbol = python_index(entries, analysis)

    for name, row, dependencies in web_modules(repo, tracked, MAX_ANALYSIS_BYTES, IGNORED, database):
        alias = "web:" + name
        modules[name] = Module((alias,), False, [(0, "web:" + path, ()) for path in dependencies])
        by_module[alias].add(name)
        for symbol in row["symbols"]:
            by_symbol[symbol].add(name)
            by_symbol[f"{PurePosixPath(name).stem}.{symbol}"].add(name)

    index_stats["elapsed_ns"] = time.perf_counter_ns() - clock

    qualified = tuple(dict.fromkeys(
        name for name in QUALIFIED_NAME.findall(objective) if name in by_symbol))
    requested = symbols
    if not requested and not explicit:
        requested = qualified or tuple(dict.fromkeys(
            name for name in SIMPLE_NAME.findall(QUALIFIED_NAME.sub(" ", objective)) if name in by_symbol))

    reasons = {name: ["explicit"] for name in explicit}

    roots = list(explicit)

    for symbol in requested:

        candidates = sorted(by_symbol.get(symbol, ()))

        if not candidates:

            message = f"Símbolo no encontrado en los archivos indexados: {symbol}"
            if not os.environ.get("AHDH_TYPESCRIPT") and any(name.endswith(WEB_EXTENSIONS) for name in tracked):
                message += ". El índice JavaScript y TypeScript requiere AHDH_TYPESCRIPT. También puedes indicar files en lugar de symbols."
            raise ValueError(message)

        if len(candidates) > 1:

            scoped = [name for name in candidates if name in explicit]

            if len(scoped) == 1:

                candidates = scoped

            else:

                sample = ", ".join(candidates[:8])

                raise ValueError(f"Símbolo ambiguo: {symbol} ({sample}). Usa un nombre cualificado.")

        name = candidates[0]

        if name not in reasons:

            roots.append(name)

        reasons.setdefault(name, []).append(f"symbol:{symbol}")

    if not roots:

        raise ValueError("No se encontraron símbolos en el objetivo. Indica symbols o files.")

    editable = explicit or tuple(roots)

    if len(editable) > MAX_EDITABLE:

        raise ValueError("Demasiados archivos editables. Acota los símbolos de la tarea.")



    if {name.casefold() for name in editable} & {name.casefold() for name in read_only}:
        raise ValueError("Un archivo editable también se declaró como referencia.")
    for name in read_only:
        if name not in reasons:
            roots.append(name)
        reasons.setdefault(name, []).append("read_only")

    if explicit:
        for symbol in qualified:
            candidates = by_symbol[symbol]
            if len(candidates) == 1:
                name = next(iter(candidates))
                if name not in reasons:
                    roots.append(name)
                    reasons[name] = [f"objective_reference:{symbol}"]

    selected = []

    omitted = {}

    fragments = {}

    imported_names = defaultdict(set)

    budget = CONTEXT_BYTES

    objective_names = set(SIMPLE_NAME.findall(objective))

    # A path cited in the task may supply a contract without widening the edit scope.
    cited_paths = set(re.findall(r"(?<![\w./-])[\w./-]+\.(?:md|rst)(?![\w/-]|\.[\w])",
                                 objective, flags=re.IGNORECASE))
    cited_documents = cited_paths.intersection(tracked).difference(roots)
    for name in cited_documents:
        reasons[name] = ["objective_document"]
    pending = deque(roots)
    documentation = deque(sorted(cited_documents))
    visited = set(pending)

    while pending or documentation:

        name = pending.popleft() if pending else documentation.popleft()

        oid, size = tracked[name]

        limit = min(MAX_FILE_BYTES, budget)

        if len(selected) + len(fragments) >= MAX_CONTEXT_FILES or size > limit:

            if name in roots:

                raise ValueError(f"El archivo raíz {name} excede el presupuesto de contexto o el límite por archivo.")

            if imported_names[name] and len(selected) + len(fragments) < MAX_CONTEXT_FILES:

                _, raw = next(blob_batch(repo, [(name, oid, size)]))

                fragment, ranges = dependency_fragment(raw.decode("utf-8"), imported_names[name], limit)

                if fragment:

                    fragments[name] = (fragment, ranges, digest(raw))

                    budget -= len(fragment.encode("utf-8"))

                    continue

            omitted[name] = "file_size" if size > MAX_FILE_BYTES else "budget"

            continue

        selected.append((name, oid, size))

        budget -= size

        if name not in modules:

            continue

        targets = set()

        for imported, names in imports(modules[name]):

            for target in by_module.get(imported, ()):

                if target != name:

                    targets.add(target)

                    imported_names[target].update(names)

        for target in sorted(targets, key=lambda path: (objective_names.isdisjoint(imported_names[path]), path)):

            reasons.setdefault(target, []).append(f"import:{name}")

            if target not in visited:

                pending.append(target)

                visited.add(target)

    files = {}

    metadata = {}

    for name, data in blob_batch(repo, selected):

        try:

            if b"\0" in data:

                raise ValueError("archivo binario")

            files[name] = data.decode("utf-8")

        except ValueError:
            if name in cited_documents:
                omitted[name] = "not_utf8_text"
                continue
            raise ValueError(f"Archivo explícito fuera del contexto de texto UTF-8: {name}") from None

        metadata[name] = {"sha256": digest(data), "bytes": len(data),

                          "editable": name in editable, "reasons": reasons[name]}

    for name, (fragment, ranges, source_hash) in fragments.items():

        data = fragment.encode("utf-8")

        files[name] = fragment

        metadata[name] = {"sha256": digest(data), "source_sha256": source_hash, "bytes": len(data),

                          "editable": False, "reasons": reasons[name], "line_ranges": ranges}

    index_stats["context_files_read"] = len(files)

    consumers = downstream_consumers(editable, modules, by_module) if include_consumers else ()
    unindexed = tuple(name for name in editable if name.endswith((".py", *WEB_EXTENSIONS))
                      and name not in modules) if include_consumers else ()
    return Context(files, metadata, editable, omitted, index_stats, consumers, unindexed)

