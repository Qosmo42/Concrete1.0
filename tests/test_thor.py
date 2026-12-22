import json
import subprocess
import sys
import unittest
from pathlib import Path

from test_release import launch

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "results/thor"


class Thor(unittest.TestCase):
    def test_gates(self):
        for bf16 in ("0", "1"):
            for packed in ("0", "1"):
                (cmd,) = launch(
                    "thor",
                    MODEL="abl",
                    PROFILE="parallel",
                    BATCH_TOKENS="1024",
                    BF16_PREFILL=bf16,
                    PACKED_DECODE=packed,
                )
                self.assertEqual(cmd[cmd.index("--max-num-batched-tokens") + 1], "1024")
                self.assertEqual("MUSE_BF16_PREFILL=1" in cmd, bf16 == "1")
                self.assertEqual("MUSE_PACKED_DECODE=1" in cmd, packed == "1")
                for name in ("thor_decode.py", "flash_attn.py"):
                    self.assertEqual(
                        any(arg.endswith("/" + name + ":ro") for arg in cmd),
                        packed == "1",
                    )
                suffix = ("-bf16" if bf16 == "1" else "") + (
                    "-packed" if packed == "1" else "-fp8"
                )
                self.assertIn("thor-dual-64" + suffix + ":/root/.cache", " ".join(cmd))
        for flag in ("BF16_PREFILL", "PACKED_DECODE"):
            for device, opts in [
                ("spark", {flag: "1"}),
                ("thor", {flag: "1", "KERNEL": "marlin"}),
                ("thor", {flag: "2"}),
            ]:
                with self.assertRaises(subprocess.CalledProcessError):
                    launch(device, **opts)
        thor = launch("thor")[-1]
        self.assertIn("MUSE_BF16_PREFILL=1", thor)
        self.assertIn("--attention-config.flash_attn_version=4", thor)
        self.assertEqual(thor[thor.index("--max-num-batched-tokens") + 1], "1024")
        self.assertNotIn("thor_decode.py", " ".join(thor))
        spark = launch("spark")[-1]
        self.assertNotIn("MUSE_BF16_PREFILL=1", spark)
        self.assertNotIn("--attention-config.flash_attn_version=4", spark)
        self.assertEqual(spark[spark.index("--max-num-batched-tokens") + 1], "2048")
        off = launch("thor", BF16_PREFILL="0", FA4="0", BATCH_TOKENS="2048")[-1]
        self.assertNotIn("MUSE_BF16_PREFILL=1", off)
        self.assertNotIn("--attention-config.flash_attn_version=4", off)
        marlin = launch("thor", KERNEL="marlin")[-1]
        self.assertNotIn("MUSE_BF16_PREFILL=1", marlin)

    def test_fa4(self):
        (cmd,) = launch("thor", MODEL="abl", PROFILE="parallel", BATCH_TOKENS="1024", BF16_PREFILL="1", FA4="1")
        self.assertIn("--attention-config.flash_attn_version=4", cmd)
        packed = launch("thor", PACKED_DECODE="1")[-1]
        self.assertNotIn("--attention-config.flash_attn_version=4", packed)
        for device, opts in [
            ("spark", {"FA4": "1"}),
            ("thor", {"FA4": "1", "PACKED_DECODE": "1", "BF16_PREFILL": "1"}),
            ("thor", {"FA4": "2"}),
        ]:
            with self.assertRaises(subprocess.CalledProcessError):
                launch(device, **opts)

    def test_fp8_attention(self):
        (cmd,) = launch("thor")
        for flag, value in [("--kv-cache-dtype", "fp8"),
                            ("--kv-cache-dtype-skip-layers", "sliding_window")]:
            self.assertEqual(cmd[cmd.index(flag) + 1], value)
        for name, path in [
            ("fp8_cute_interface.py", "vllm_flash_attn/cute/interface.py"),
            ("fp8_fa_utils.py", "v1/attention/backends/fa_utils.py"),
            ("fp8_platform_interface.py", "platforms/interface.py"),
        ]:
            mount = f"/overlay/{name}:/usr/local/lib/python3.14/dist-packages/vllm/{path}:ro"
            self.assertTrue(any(arg.endswith(mount) for arg in cmd), mount)

        (off,) = launch("thor", FP8_ATTN="0")
        self.assertIn("--attention-config.flash_attn_version=4", off)
        self.assertIn("thor-dual-64-bf16:/root/.cache", " ".join(off))
        for args in (off, launch("thor", FA4="0")[-1], launch("thor", PACKED_DECODE="1")[-1],
                     launch("thor", KERNEL="marlin")[-1], launch("spark")[-1]):
            self.assertNotIn("--kv-cache-dtype", args)
            self.assertNotIn("--kv-cache-dtype-skip-layers", args)
            self.assertNotIn("/overlay/fp8_", " ".join(args))
            self.assertNotIn("-fp8:/root/.cache", " ".join(args))
        with self.assertRaises(subprocess.CalledProcessError):
            launch("thor", FA4="0", FP8_ATTN="1")
        with self.assertRaises(subprocess.CalledProcessError):
            launch("thor", FP8_ATTN="2")

    def test_results(self):
        out = subprocess.check_output(
            [sys.executable, ROOT / "benchmarks/thor_summary.py"]
        )
        self.assertEqual(out, (DATA / "summary.txt").read_bytes())
        expected = "Halcyon: 7Q-4482-ZK\nMarrow: B9-1037-TX\nQuillon: M2-8810-PE\nSorrel: K5-2264-WD"
        for name in ("fa2", "packed", "fa4"):
            row = json.loads((DATA / f"{name}.json").read_text())
            self.assertEqual(row["answer"], expected)
            self.assertEqual(row["prompt_tokens"], 383399)
            self.assertEqual(row["decode_prompt_tokens"], 383469)
            self.assertEqual(row["decode_tokens"], 256)
        fa4 = json.loads((DATA / "fa4-canaries.json").read_text())
        self.assertEqual(len(fa4), 3)
        for row in fa4:
            self.assertTrue(all(row[k + "_passed"] for k in ("code", "retrieval", "ledger", "agent")))
        rows = json.loads((DATA / "canaries.json").read_text())
        self.assertEqual(len(rows), 18)
        for row in rows:
            self.assertEqual(row["preemptions"], 0)
            self.assertEqual(
                row["quality"], [True, True, True, row["group"] != "threshold"]
            )
