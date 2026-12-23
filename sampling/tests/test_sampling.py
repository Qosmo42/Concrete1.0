import json
import subprocess
import sys
import tempfile
import unittest
from collections import Counter
from itertools import pairwise
from pathlib import Path
from unittest.mock import patch

from sampling import generate
from sampling.graph import Edge, Graph

ROOT = Path(__file__).resolve().parents[2]


def example():
    return json.loads((ROOT / "sampling/example.json").read_text(encoding="utf-8"))


def edge(subject, predicate, obj, **kwargs):
    return dict(
        subject=subject,
        predicate=predicate,
        object=obj,
        article_id="doc",
        chunk_id=f"{subject}-{predicate}-{obj}",
        **kwargs,
    )


def chain_fixture(*, cross_document=True):
    """A three-hop path with 3, 2, then 1 endpoint and alternatives for every predicate."""
    first = "paper-a"
    last = "paper-b" if cross_document else first
    triples = [
        ("a*", "p", "b1", first),
        ("a*", "p", "b2", first),
        ("a*", "p", "b3", first),
        ("a*", "q", "b4", first),
        ("b1", "r", "c1", first),
        ("b2", "r", "c2", first),
        ("b4", "r", "c3", first),
        ("b1", "q", "c3", first),
        ("c1", "s", "target", last),
        ("c1", "t", "extra", first),
        ("c3", "s", "extra", last),
        ("d1", "t", "target", last),
        ("d2", "t", "target", last),
    ]
    return {
        "aliases": {"a*": "base"},
        "edges": [
            dict(edge(s, p, o, layer="claim" if p == "s" else ""), article_id=doc)
            for s, p, o, doc in triples
        ],
    }


class SamplingTests(unittest.TestCase):
    def test_example_sources(self):
        data = example()
        self.assertEqual(set(data["evidence"]), {e["chunk_id"] for e in data["edges"]})
        for e in data["edges"]:
            article = data["articles"][e["article_id"]]
            self.assertEqual(article["doi"], "https://doi.org/10.1186/s13756-019-0673-5")
            self.assertTrue(e["chunk_id"].startswith(e["article_id"] + ":chunk:"))
            self.assertTrue(any(text.strip() for text in data["evidence"][e["chunk_id"]]))

    def test_reproducible_proofs(self):
        data = example()
        rows = generate(data)
        data["edges"].reverse()
        self.assertEqual(rows, generate(data))
        self.assertEqual(
            Counter(r["difficulty"] for r in rows), {"easy": 12, "general": 12, "hard": 12}
        )
        self.assertEqual(len({r["id"] for r in rows}), len(rows))
        self.assertEqual(len({r["question"] for r in rows}), len(rows))
        graphs = {
            level: Graph(data, merge_aliases=level == "hard")
            for level in ("easy", "general", "hard")
        }
        for row in rows:
            graph = graphs[row["difficulty"]]
            proof = row["proof"]
            self.assertNotIn(row["answer"], row["question"])
            self.assertEqual(row["max_branch_depth"], max(map(len, proof)))
            self.assertEqual(set(row["evidence"]), {e["chunk_id"] for p in proof for e in p})
            solutions = []
            for branch in proof:
                path = tuple(Edge.parse(e) for e in branch)
                self.assertEqual(path[-1].object, row["answer"])
                for a, b in pairwise(path):
                    self.assertEqual(a.object, b.subject)
                for e in path:
                    self.assertIn((e.article_id, e.chunk_id), graph.support[e.triple])
                solutions.append(graph.solve(path).answers)
            self.assertEqual(set.intersection(*solutions), {row["answer"]})
            if row["topology"] == "STAR":
                for i in range(len(proof)):
                    self.assertGreater(
                        len(set.intersection(*(solutions[:i] + solutions[i + 1 :]))), 1
                    )

    def test_easy_buckets_and_full_star_ablation(self):
        rows = generate(example(), "easy")
        self.assertEqual(Counter(r["semantic_hop_count"] for r in rows), {1: 4, 2: 4, 3: 4})
        data = {
            "edges": [
                edge("a", "p", "x"),
                edge("a", "p", "y"),
                edge("b", "q", "x"),
                edge("b", "q", "z"),
                edge("b", "r", "y"),
            ]
        }
        # Dropping the first predicate must reveal an alternative in the intersection.
        self.assertFalse(any(r["topology"] == "STAR" for r in generate(data, "easy")))
        data["edges"].append(edge("a", "r", "z"))
        self.assertTrue(
            any(r["topology"] == "STAR" and r["answer"] == "x" for r in generate(data, "easy"))
        )

    def test_general_limits_and_single_document_chains(self):
        rows = generate(example(), "general", limit=100)
        self.assertEqual({r["semantic_hop_count"] for r in rows}, set(range(3, 8)))
        self.assertFalse(generate(chain_fixture(), "general"))
        chains = generate(chain_fixture(cross_document=False), "general")
        self.assertEqual({r["topology"] for r in chains}, {"CHAIN"})
        rows.extend(chains)
        self.assertEqual({r["topology"] for r in rows}, {"CHAIN", "STAR"})
        for row in rows:
            for p in row["proof"]:
                self.assertEqual(len({e["article_id"] for e in p}), 1)

    def test_alias_revalidation_of_cross_document_chain(self):
        data = chain_fixture()
        rows = generate(data, "hard")
        chain = next(r for r in rows if r["topology"] == "CHAIN")
        self.assertIn("base", chain["question"])
        self.assertEqual(chain["verification"]["candidate_counts"], [[3, 2, 1]])
        self.assertEqual({e["article_id"] for e in chain["proof"][0]}, {"paper-a", "paper-b"})
        # A second answer under an alternative name invalidates conceptual uniqueness.
        data["aliases"]["c1*"] = "c1"
        data["edges"].append(edge("c1*", "s", "alternative"))
        self.assertNotIn(chain["id"], {r["id"] for r in generate(data, "hard", limit=100)})

    def test_hard_ablates_semantic_positions_on_original_graph(self):
        data = chain_fixture()
        data["aliases"]["c1*"] = "c1"
        for row in data["edges"]:
            if row["subject"] == "c1" and row["predicate"] == "t":
                row["subject"] = "c1*"
        # Merging aliases would introduce a spurious alternative to the last predicate.
        rows = generate(data, "hard", limit=100)
        self.assertFalse(any(r["topology"] == "CHAIN" for r in rows))

    def test_hard_evidence_and_search_gates(self):
        data = example()
        rows = generate(data, "hard")
        self.assertTrue(any(row["topology"] == "STAR" for row in rows))
        for row in rows:
            if row["topology"] == "STAR":
                audit = row["verification"]
                self.assertLessEqual(audit["retrieval_calls"], 8)
                self.assertGreaterEqual(
                    audit["covered_semantic_steps"] * 3, row["semantic_hop_count"] * 2
                )
        chunks = {e["chunk_id"] for e in data["edges"]}
        for audit in [(9, chunks), (3, set())]:
            with patch("sampling.planner.retrieve", return_value=audit):
                self.assertFalse(any(r["topology"] == "STAR" for r in generate(data, "hard")))
        for graph in (data, chain_fixture()):
            for e in graph["edges"]:
                e.pop("layer", None)
            self.assertEqual(generate(graph, "hard"), [])

    def test_transition_and_quality_constraints(self):
        a = edge("汇编", "汇集", "报告", topic="统计", quality=0.60)
        b = edge("报告", "涉及", "研究", topic="计量")
        data = {"edges": [a, b, edge("报告", "r", "附表", quality=0.59)]}
        path = (Edge.parse(a), Edge.parse(b))
        graph = Graph(data)
        self.assertNotIn("附表", graph.incoming)
        self.assertFalse(graph.adjacent(*path))
        self.assertFalse(graph.connected((path,)))
        graph = Graph(dict(data, topic_transitions=[["统计", "计量"]]))
        self.assertTrue(graph.adjacent(*path))
        self.assertFalse(graph.adjacent(*reversed(path)))
        self.assertTrue(graph.connected((path,)))

    def test_default_transitions_and_explicit_override(self):
        source = Edge.parse(edge("甲", "q", "乙", topic="1"))
        target = Edge.parse(edge("乙", "r", "丙", topic="7"))
        default = Graph({"edges": []})
        self.assertEqual(len(default.transitions["topic"]), 8)
        self.assertEqual(len(default.transitions["scene"]), 17)
        self.assertTrue(default.adjacent(source, target))
        self.assertFalse(default.adjacent(target, source))
        custom = Graph({"edges": [], "topic_transitions": []})
        self.assertFalse(custom.adjacent(source, target))
        self.assertEqual(default.transitions["scene"], custom.transitions["scene"])

    def test_invalid_graph(self):
        invalid = [
            [],
            {"edges": [{}]},
            {"edges": "bad"},
            {"edges": [], "aliases": ["alias"]},
            {"edges": [], "aliases": {"a": "b", "b": "a"}},
            {"edges": [], "aliases": {"a": 42}},
            {"edges": [], "topic_transitions": ["AB"]},
            {"edges": [], "scene_transitions": [["A"]]},
            {"edges": [], "scene_transitions": [["A", None]]},
        ]
        with tempfile.TemporaryDirectory() as directory:
            graph = Path(directory) / "bad.json"
            for data in invalid:
                with self.subTest(data=data):
                    graph.write_text(json.dumps(data), encoding="utf-8")
                    result = subprocess.run(
                        [sys.executable, "-m", "sampling", "--graph", str(graph)],
                        cwd=ROOT,
                        capture_output=True,
                        text=True,
                        check=False,
                    )
                    self.assertEqual(result.returncode, 2)
                    self.assertNotIn("Traceback", result.stderr)

    def test_cli_jsonl(self):
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory) / "qa.jsonl"
            cmd = [
                sys.executable,
                "-m",
                "sampling",
                "--difficulty",
                "all",
                "--limit",
                "3",
                "--output",
                str(out),
            ]
            subprocess.run(cmd, cwd=ROOT, capture_output=True, check=True)
            rows = [json.loads(line) for line in out.read_text(encoding="utf-8").splitlines()]
            self.assertEqual(rows, generate(example(), limit=3))


if __name__ == "__main__":
    unittest.main()
