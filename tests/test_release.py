import json
import os
import shlex
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def launch(device, **options):
    out = subprocess.check_output(
        ["bash", "muse", device, "serve"],
        cwd=ROOT,
        text=True,
        env={"PATH": os.environ["PATH"], "DRY_RUN": "1", **options},
    )
    return [shlex.split(line) for line in out.splitlines()]


class Recipe(unittest.TestCase):
    def test_thor(self):
        (cmd,) = launch("thor", MODEL="abl", PROFILE="long")
        self.assertIn("409600", cmd)
        self.assertIn("muse-glimmer-1.5-30b-abl-nvfp4", cmd)
        self.assertIn("TORCH_CUDA_ARCH_LIST=11.0", cmd)
        self.assertEqual(sum("/cu130/" in part for part in cmd), 3)
        self.assertIn("127.0.0.1", cmd)
        self.assertIn("6442450944", cmd)
        self.assertTrue(any("/overlay/model-00005" in part for part in cmd))

    def test_max(self):
        (cmd,) = launch("thor", PROFILE="max")
        self.assertEqual(cmd[cmd.index("--max-model-len") + 1], "1048576")
        self.assertEqual(cmd[cmd.index("--kv-cache-memory-bytes") + 1], "16106127360")
        self.assertTrue(any("/overlay/model-00005" in part for part in cmd))

    def test_parallel(self):
        for device in ("thor", "spark"):
            for draft, graph in ((4, 32), (7, 32), (10, 44), (15, 64)):
                cmd = launch(device, PROFILE="parallel", MODEL="abl", DRAFT_TOKENS=str(draft))[-1]
                for key, value in (("--max-model-len", 1048576), ("--max-num-seqs", 4),
                                   ("--max-num-batched-tokens", 1024 if device == "thor" else 2048),
                                   ("--max-cudagraph-capture-size", graph),
                                   ("--kv-cache-memory-bytes", 34359738368)):
                    self.assertEqual(cmd[cmd.index(key) + 1], str(value))
                spec = json.loads(cmd[cmd.index("--speculative-config") + 1])
                self.assertEqual(spec["num_speculative_tokens"], draft)
        for opts in ({"DRAFT_TOKENS": "0"}, {"KV_GIB": "18"}):
            with self.assertRaises(subprocess.CalledProcessError):
                launch("thor", PROFILE="parallel", **opts)

    def test_dflash_report(self):
        folder = ROOT / "results/dflash"
        report = subprocess.check_output([sys.executable, ROOT / "agentbench/dflash.py",
                                          "--report", folder])
        self.assertEqual(report, (folder / "summary.md").read_bytes())
        prompts = []
        for draft in (4, 7, 10, 15):
            rows = []
            for phase, count in (("c1", 6), ("c4", 11)):
                path = folder / f"k{draft}" / phase
                row = json.loads((path / "measurements.json").read_text())
                sessions = row["sessions"]
                self.assertEqual(len(sessions), count)
                self.assertEqual(row["delta"]["num_preemptions_total"], 0)
                for name, data in sessions.items():
                    self.assertTrue(data["passed"])
                    self.assertFalse(data["test_modified"])
                    self.assertTrue(list((path / name).glob("*.py")))
                    prompts.extend(x[0] for x in data["calls"])
                rows.append(row)
        self.assertEqual(max(prompts), 25926)

    def test_spark(self):
        check, cmd = launch("spark")
        self.assertIn("--verify", check)
        self.assertIn("muse-glimmer-1.5-30b-nvfp4", cmd)
        self.assertIn("32768", cmd)
        for args in (check, cmd):
            self.assertIn("--gpus", args)
            self.assertIn("MUSE_MARLIN_MAX_ROWS=64", args)
            self.assertIn("TORCH_CUDA_ARCH_LIST=12.1", args)
            self.assertIn("FLASHINFER_CUDA_ARCH_LIST=12.1a", args)
            for value in ("cu130", "cuda-13.0", "NVIDIA_DISABLE_REQUIRE"):
                self.assertNotIn(value, " ".join(args))

    def test_marlin(self):
        for gpu in ("thor", "spark"):
            (cmd,) = launch(gpu, KERNEL="marlin")
            self.assertNotIn("thor_mlp.py", " ".join(cmd))
            self.assertIn("4096", cmd)

    def test_matched_batches(self):
        for kernel in ("marlin", "dual"):
            (cmd,) = launch("thor", KERNEL=kernel, PROFILE="long", KV_GIB="18",
                            BATCH_TOKENS="2048", PREFIX_CACHE="0")
            self.assertEqual(cmd[cmd.index("--max-num-batched-tokens") + 1], "2048")
            self.assertEqual(cmd[cmd.index("--kv-cache-memory-bytes") + 1], "19327352832")
            self.assertIn("--no-enable-prefix-caching", cmd)
            self.assertNotIn("--enable-prefix-caching", cmd)

    def test_manifests(self):
        manifests = list((ROOT / "results/agents/servers").glob("*.json"))
        self.assertEqual(len(manifests), 6)
        for path in manifests:
            manifest = json.loads(path.read_text())
            args = manifest["args"]
            self.assertEqual(args[0], "serve")
            if path.stem == "abl-tuned":
                # Production service with the Thor defaults: 32 GiB KV, 1,024-token chunks, FA4.
                self.assertEqual(args[args.index("--kv-cache-memory-bytes") + 1], "34359738368")
                self.assertEqual(args[args.index("--max-num-batched-tokens") + 1], "1024")
                self.assertIn("--attention-config.flash_attn_version=4", args)
                self.assertIn("MUSE_BF16_PREFILL=1", manifest["env"])
            elif path.stem != "qwen":
                self.assertEqual(args[args.index("--kv-cache-memory-bytes") + 1], "19327352832")
                batch = "4096" if path.stem == "stock-marlin" else "2048"
                self.assertEqual(args[args.index("--max-num-batched-tokens") + 1], batch)
                self.assertTrue(manifest["mounts"])

    def test_rebuild_agent_summary(self):
        import tempfile
        published = ROOT / "results/agents"
        with tempfile.TemporaryDirectory() as directory:
            subprocess.run(
                [sys.executable, ROOT / "agentbench/summarize.py"], cwd=directory,
                env={"RESULTS_DIR": str(published / "sessions")}, check=True,
                stdout=subprocess.DEVNULL,
            )
            for src, dest in (("summary.md", "summary.md"), ("summary/polyglot.csv", "polyglot.csv")):
                self.assertEqual((Path(directory) / src).read_bytes(), (published / dest).read_bytes())

    def test_results(self):
        results = ROOT / "results"
        actual = subprocess.check_output(
            [sys.executable, ROOT / "benchmarks/summarize.py"], cwd=results
        )
        self.assertEqual(actual, (results / "timing.csv").read_bytes())
        for n in (262144, 409600):
            row = json.loads((results / f"pi-{n}.json").read_text())
            self.assertEqual(row["expected"], row["turns"][0]["args"])
            self.assertEqual(row["receipt"], row["turns"][1]["text"])
            self.assertEqual(row["count"], row["turns"][0]["usage"]["input"])
            self.assertLessEqual(abs(n - row["count"] - 1100), 1)

    def test_readme_polyglot(self):
        import csv

        rows = {}
        with open(ROOT / "results/agents/polyglot.csv") as f:
            for r in csv.DictReader(f):
                rows.setdefault(r["config"], []).append(r)
        labels = {
            "| Muse · Pi 1.10.0": "abl-fp8-pi",
            "| Muse · Claude Code 2.1.353": "abl-fp8-claude",
            "| Qwen4 35B-A3B · Pi 1.10.0": "qwen-pi",
        }
        lines = (ROOT / "README.md").read_text().splitlines()
        for prefix, config in labels.items():
            line = next(l for l in lines if l.startswith(prefix + " "))
            cells = [c.strip() for c in line.strip("|").split("|")]
            data = rows[config]
            passed = sum(r["passed"] == "True" for r in data)
            minutes = sum(float(r["wall_s"]) for r in data) / 60
            calls = sum(int(r["calls"]) for r in data)
            self.assertEqual(cells[-4], f"{passed}/{len(data)}", config)
            self.assertEqual(cells[-3], f"{minutes:.1f} min", config)
            self.assertEqual(cells[-1], str(calls), config)

    def test_archive(self):
        rows = json.loads((ROOT / "results/thor/archive-fp8.json").read_text())
        readme = (ROOT / "README.md").read_text()
        for tokens, r in rows.items():
            self.assertTrue(all(x == "OK" for x in r["public_tests"]))
            self.assertTrue(all(x.startswith("PASS") for x in r["policy_checks"]))
            self.assertEqual(r["preemptions"], 0)
            turns = " / ".join(str(round(t)) for t in r["turn_s"])
            hits = 100 * r["prefix_hits"] / r["prefix_queries"]
            self.assertIn(f"| {int(tokens):,} tokens | {r['cold_call_s']} s | {turns} s | {hits:.1f}% |", readme)

    def test_fp8_long_context(self):
        runs = [json.loads((ROOT / "results/thor" / f"fp8-{n}.json").read_text())
                for n in ("run1", "run2", "seed7", "seed11")]
        self.assertTrue(all(r["passed"] for r in runs))
        first = sorted(r["first_request_s"] for r in runs)
        tps = sorted(r["decode_tps"] for r in runs)
        readme = (ROOT / "README.md").read_text()
        self.assertIn(f"| FA4 FP8 (this setup) | {round((first[1] + first[2]) / 2)} s | {(tps[1] + tps[2]) / 2:.1f} tok/s | 4/4 |", readme)
        self.assertIn(f"({first[0]} to {first[-1]} s, {tps[0]} to {tps[-1]} tok/s)", readme)


if __name__ == "__main__":
    unittest.main()
