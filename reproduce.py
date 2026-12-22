"""Reproduce one KramaBench list-scoring error without LLM/API dependencies.

Usage: python reproduce.py path/to/KramaBench/benchmark/metrics.py
"""
import ast
import json
import logging
import sys
from pathlib import Path
from typing import List


root = Path(__file__).resolve().parent
if len(sys.argv) != 2:
    raise SystemExit("Usage: python reproduce.py path/to/KramaBench/benchmark/metrics.py")
source = Path(sys.argv[1])
fixture = json.loads((root / "fixture.json").read_text())

# Extract only the two relevant definitions; no project dependencies or model calls.
tree = ast.parse(source.read_text())
definitions = []
for node in tree.body:
    if isinstance(node, ast.FunctionDef) and node.name == "str_to_float":
        definitions.append(node)
    if isinstance(node, ast.ClassDef) and node.name == "F1":
        node.bases = []  # The generic Metric base adds no behavior to F1.
        definitions.append(node)
ns = {"ast": ast, "json": json, "logging": logging, "List": List}
exec(compile(ast.fix_missing_locations(ast.Module(body=definitions, type_ignores=[])),
             str(source), "exec"), ns)

score = ns["F1"]()(predicted=[1], target=fixture["answer"])[0]
print(f"task: {fixture['id']}")
print(f"target: {fixture['answer']}; prediction: [1]")
print(f"KramaBench F1 score: {score}")
assert score == 1.0, "The scorer behavior has changed; recheck the finding."
print("Reproduced: one item receives full credit for four required items.")
