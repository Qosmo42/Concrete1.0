"""Measure local embedding retrieval against known Python source references."""

import argparse
from contextlib import closing, nullcontext
import json
from math import isfinite, sqrt
from pathlib import Path
import sqlite3
from time import perf_counter

from ahdh.context_index import metadata_for
from ahdh.core import Ollama, local_endpoint
from ahdh.repository import digest, git, validate_path
from ahdh.scheduler import execution_slot
from ahdh.semantic import search_entries
from benchmarks.benchmark_semantico import CASES

BATCH_SIZE = 6
CACHE_VERSION = 1


def unit_vector(values):
    if not values or any(type(value) not in (int, float) or not isfinite(value) for value in values):
        raise ValueError("Invalid embedding")
    norm = sqrt(sum(value * value for value in values))
    if not norm or not isfinite(norm):
        raise ValueError("Invalid embedding norm")
    return tuple(value / norm for value in values)


def embed(client, texts):
    data = client.request("/api/embed", {"model": client.model, "input": texts, "truncate": False})
    vectors = data["embeddings"]
    if len(vectors) != len(texts):
        raise ValueError("Ollama returned a different number of embeddings than requested")
    return [unit_vector(vector) for vector in vectors]


def rank(query, indexed):
    def score(entry):
        path, vector = entry
        return -sum(a * b for a, b in zip(query, vector, strict=True)), path

    return [path for path, _ in sorted(indexed, key=score)[:3]]


def document_vectors(client, documents, model_digest, cache):
    connection = closing(sqlite3.connect(cache)) if cache is not None else nullcontext()
    indexed = []
    reused = 0
    with connection as db:
        if db is not None:
            db.execute("CREATE TABLE IF NOT EXISTS embeddings ("
                       "version INTEGER, model TEXT, input TEXT, vector TEXT NOT NULL, "
                       "PRIMARY KEY (version, model, input))")
        for offset in range(0, len(documents), BATCH_SIZE):
            batch = documents[offset:offset + BATCH_SIZE]
            vectors = {}
            missing = {}
            for _, text in batch:
                key = digest(text.encode("utf-8"))
                if db is not None:
                    row = db.execute("SELECT vector FROM embeddings WHERE version=? AND model=? AND input=?",
                                     (CACHE_VERSION, model_digest, key)).fetchone()
                    if row is not None:
                        vectors[text] = json.loads(row[0])
                        reused += 1
                        continue
                missing[text] = key
            if missing:
                generated = embed(client, list(missing))
                vectors.update(zip(missing, generated, strict=True))
                if db is not None:
                    with db:
                        db.executemany("INSERT OR REPLACE INTO embeddings VALUES (?, ?, ?, ?)",
                                       ((CACHE_VERSION, model_digest, key, json.dumps(vectors[text]))
                                        for text, key in missing.items()))
            indexed.extend((path, vectors[text]) for path, text in batch)
    return indexed, reused


def load_cases(path):
    if path is None:
        return CASES
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, list) or not data:
        raise ValueError("The case file must contain at least one [query, expected path] pair")
    cases = []
    for pair in data:
        if (not isinstance(pair, list) or len(pair) != 2 or not all(isinstance(item, str) for item in pair)
                or not pair[0].strip() or len(pair[0].encode("utf-8")) > 1800):
            raise ValueError("Each benchmark case needs a query of up to 1800 bytes and an expected path")
        cases.append((pair[0], validate_path(pair[1])))
    return cases


def measure(repo, revision, client, cache=None, *, queries=CASES, scope="django"):
    model = client.local_model(timeout=5)
    capabilities = client.request("/api/show", {"model": client.model}, timeout=5).get("capabilities")
    if isinstance(capabilities, list) and "embedding" not in capabilities:
        raise ValueError(f"Ollama does not advertise embedding support for {client.model}")
    begin = perf_counter()
    entries = search_entries(repo, revision, scope)
    records, _ = metadata_for(repo, entries)
    documents = [(path, "\n".join((path, entry["description"], " ".join(entry["symbols"]),
                                    entry["definition_docs"])))
                 for path, oid, _ in entries if (entry := records[oid]) is not None]
    available = {path for path, _ in documents}
    for _, expected in queries:
        if expected not in available:
            raise ValueError(f"Expected reference is outside the indexed files: {expected}")
    model_digest = model.get("digest")
    if cache is not None and not model_digest:
        raise ValueError("A model digest is required for the embedding cache")
    indexed, reused = document_vectors(client, documents, model_digest, cache)
    index_seconds = perf_counter() - begin
    cases = []
    for query, expected in queries:
        started = perf_counter()
        instruction = "Retrieve the Python source file that implements the requested behavior."
        vector, = embed(client, [f"Instruct: {instruction}\nQuery: {query}"])
        paths = rank(vector, indexed)
        cases.append({"query": query, "expected": expected, "results": paths,
                      "hit_at_3": expected in paths, "query_seconds": perf_counter() - started})
    return {"revision": revision, "scope": scope, "model": client.model, "model_digest": model_digest,
            "indexed_files": len(indexed), "index_seconds": index_seconds,
            "cache_hits": reused, "embedded_files": len(indexed) - reused,
            "hits_at_3": sum(case["hit_at_3"] for case in cases), "cases": cases}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--endpoint", default="http://127.0.0.1:11434")
    parser.add_argument("--model", default="qwen3-embedding:0.6b")
    parser.add_argument("--cache", type=Path, help="Reuse document vectors in this SQLite file")
    parser.add_argument("--cases", type=Path, help="JSON file of [query, expected path] pairs")
    parser.add_argument("--scope", default="django", help="Repository-relative Python source directory, or .")
    args = parser.parse_args()
    if args.output.exists() or not args.output.parent.is_dir():
        parser.error("Choose a new report path inside an existing directory")
    repo = args.repo.resolve(strict=True)
    if args.cache is not None:
        cache_path = args.cache.resolve()
        if (cache_path == args.output.resolve() or cache_path.is_relative_to(repo)
                or not cache_path.parent.is_dir()):
            parser.error("Choose a cache path outside the corpus and separate from the report")
    revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
    try:
        queries = load_cases(args.cases)
        scope = "." if args.scope == "." else validate_path(args.scope)
        client = Ollama(local_endpoint(args.endpoint), args.model)
        with execution_slot() as acquired:
            if not acquired:
                parser.error("AHDH is already running a task")
            report = measure(repo, revision, client, args.cache, queries=queries, scope=scope)
    except (OSError, ValueError, KeyError, TypeError, sqlite3.Error) as error:
        parser.error(str(error))
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(report, file, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
