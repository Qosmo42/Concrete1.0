"""Measure semantic retrieval against known Django references."""

import argparse
import json
from tempfile import TemporaryDirectory
from pathlib import Path
from time import perf_counter

from ahdh.repository import git
from benchmarks.benchmark_contexto_literal import literal_search
from ahdh.context_index import metadata_for
from ahdh.semantic import search_entries, semantic_search, shortlist

CASES = (
    ("Convert a duration to an ISO 8601 representation", "django/utils/duration.py"),
    ("Lee una fecha y hora con zona horaria desde una cadena", "django/utils/dateparse.py"),
    ("Marca texto HTML como seguro para evitar el escape automático", "django/utils/safestring.py"),
    ("Administra conexiones persistentes con distintos motores de base de datos", "django/db/utils.py"),
    ("Does an uploaded file stay in memory or spill onto disk?", "django/core/files/uploadhandler.py"),
    ("Resuelve una ruta web a la vista correspondiente", "django/urls/resolvers.py"),
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--endpoint", default="http://127.0.0.1:11434")
    parser.add_argument("--literal", action="store_true", help="Measure the literal baseline in the same run")
    parser.add_argument("--model", default="mimo-v2.6:9b")
    parser.add_argument("--repo-map", type=Path, help="Score an exported, query-independent Aider RepoMap")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--no-expansion", action="store_true", help="Rank candidates without model-generated search terms")
    modes.add_argument("--structural-only", action="store_true", help="Use the structural shortlist without Ollama")
    args = parser.parse_args()
    repo = args.repo.resolve(strict=True)
    revision = git(repo, "rev-parse", "HEAD").stdout.decode().strip()
    repo_map = None
    if args.repo_map is not None:
        content = args.repo_map.read_bytes()
        listing = git(repo, "ls-tree", "-r", "-z", "--name-only", revision).stdout.decode()
        tracked = set(listing.rstrip("\0").split("\0"))
        paths = {line[:-1].replace("\\", "/") for line in content.decode("utf-8-sig").splitlines()
                 if line.endswith(":")} & tracked
        if not paths:
            parser.error("The exported RepoMap contains no recognizable tracked path headers")
        repo_map = {"files": len(paths), "bytes": len(content),
                    "references_in_map": sum(expected in paths for _, expected in CASES)}
    with TemporaryDirectory(prefix="ahdh-semantic-index-") as directory:
        cases = evaluate(args, repo, revision, Path(directory) / "index.sqlite")
    with args.output.open("x", encoding="utf-8") as file:
        json.dump({"revision": revision, "model": None if args.structural_only else args.model,
                   "expand_query": not (args.structural_only or args.no_expansion), "repo_map": repo_map, "cases": cases,
                   "hits_at_3": sum(case["rank"] is not None for case in cases)},
                  file, ensure_ascii=False, indent=2)


def evaluate(args, repo, revision, database):
    cases = []
    for query, expected in CASES:
        git(repo, "cat-file", "-e", f"{revision}:{expected}")
        baseline = {}
        if args.literal:
            start = perf_counter()
            paths = literal_search(repo, revision, query)
            baseline = {"literal": {"results": paths, "hit_at_3": expected in paths,
                                    "seconds": round(perf_counter() - start, 3)}}
        start = perf_counter()
        if args.structural_only:
            entries = search_entries(repo, revision, "django")
            records, index = metadata_for(repo, entries, database)
            catalog = [entry["path"] for entry in shortlist(entries, records, query, "")]
            result = {"results": catalog[:3], "catalog": catalog, "index": index, "calls": 0}
        else:
            result = semantic_search(repo, query, "django", args.endpoint, args.model, 3, revision=revision,
                                     database=database, expand_query=not args.no_expansion)
        rank = next((index for index, name in enumerate(result["results"], 1) if name == expected), None)
        cases.append({
            "query": query, "expected": expected, "rank": rank,
            "seconds": round(perf_counter() - start, 3), **result, **baseline,
            "shortlist_hit_at_3": expected in result["catalog"][:3],
        })
    return cases


if __name__ == "__main__":
    main()
