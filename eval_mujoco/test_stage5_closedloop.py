"""CPU regression checks. Only write to temporary directories, never to archived episodes."""

from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import numpy as np

import benchmark_stage5_closedloop as bench
from sample_vram import NvmlDevice


class ClosedLoopTests(unittest.TestCase):
    def test_precision_order(self):
        # Eight calibration episodes spread across the fifty seed IDs.
        seen = set(bench.SEEDS[::7])
        arms = bench.canonical_arms(["arm4", "arm2", "arm1"])
        self.assertEqual(arms, ("arm1", "arm4", "arm2"))
        schedule = bench.arm_orders(arms, seen)
        for group in (seen, set(bench.SEEDS) - seen):
            orders = [schedule[str(seed)] for seed in group]
            for arm in arms:
                for other in set(arms) - {arm}:
                    self.assertEqual(
                        sum(order.index(arm) < order.index(other) for order in orders), len(group) // 2
                    )
            self.assertEqual(len(set(map(tuple, orders))), 6)

    def test_sensor_units_and_unavailable(self):
        def milliwatts(handle, ptr):
            ptr._obj.value = 23450
            return 0

        with patch("sample_vram.C.CDLL") as lib:
            api = lib.return_value
            api.nvmlInit_v2.return_value = api.nvmlDeviceGetHandleByIndex_v2.return_value = 0
            api.nvmlDeviceGetUUID.return_value = 0
            api.nvmlDeviceGetTemperature.return_value = api.nvmlDeviceGetClockInfo.return_value = 3
            api.nvmlDeviceGetPowerUsage.side_effect = milliwatts
            self.assertEqual(NvmlDevice(0).sensors(), [None, 23.45, None, None])
        data = {
            "samples": 2,
            "device_telemetry": dict(
                columns=["elapsed_s", *bench.SENSORS],
                samples=[[0.1, 48, 20, 800, None], [0.2, 50, 40, 900, None]],
            ),
        }
        stats = bench.telemetry_summary(data)
        self.assertEqual(stats["gpu_temp_c_mean"], 49)
        self.assertEqual(stats["gpu_power_w_max"], 40)
        self.assertIsNone(stats["gpu_mem_mhz_mean"])

    def test_invalid_actions(self):
        run = dict(expected_gpu_uuid="mock-gpu", sampling_interval_ms=20)
        vram = dict(gpu_uuid="mock-gpu", sampling_interval_ms=20, child_exit_code=0)
        result = dict(
            cuda_graph=True,
            external_proprio=True,
            warmup_predictions=3,
            chunks=50,
            steps=400,
            success=False,
            final_success=False,
            max_reward=0,
            final_reward=0,
            first_success_step=None,
        )
        trace = dict(env_actions=np.zeros((400, 7)), rewards=np.zeros(400), task_success=np.zeros(400, bool))
        path = Path("synthetic")
        bench.validate_episode(run, result, vram, trace, path)
        trace["env_actions"][0, 0] = np.nan
        with self.assertRaises(ValueError):
            bench.validate_episode(run, result, vram, trace, path)

    def test_resume_skips_completed_episodes(self):
        run = {"order": {"4300000": list(bench.PRECISION_TRIO)}}
        with TemporaryDirectory() as tmp, patch.object(bench, "measure") as measure:
            out = Path(tmp)
            for arm in bench.PRECISION_TRIO:
                (out / arm / "seed-4300000").mkdir(parents=True)
            bench.execute(out, run)
            measure.assert_not_called()

    def test_frozen_manifests(self):
        for arms, out in (
            (bench.ARMS, bench.OUT),
            (bench.ARM3_PAIR, bench.ARM3_OUT),
            (bench.GEMM_TRIO, bench.GEMM_OUT),
        ):
            with self.subTest(arms=arms):
                if not (out / "run.json").is_file():
                    self.skipTest(f"Requires a recorded run for {arms}")
                args = SimpleNamespace(plugin=bench.PLUGIN, no_plugin=False, arms=arms, gpu=0, interval_ms=20)
                self.assertEqual(bench.manifest(args), bench.read(out / "run.json"))

    @unittest.skipUnless((bench.OUT / "summary.json").is_file(), "Requires the Stage 5 closed-loop summary")
    def test_archived_summary(self):
        run = bench.read(bench.OUT / "run.json")
        with TemporaryDirectory() as tmp:
            out = Path(tmp)
            for arm in run["arms"]:
                (out / arm).symlink_to(bench.OUT / arm, target_is_directory=True)
            bench.summarize(out, run)
            self.assertEqual(bench.read(out / "summary.json"), bench.read(bench.OUT / "summary.json"))
            self.assertEqual((out / "seeds.csv").read_bytes(), (bench.OUT / "seeds.csv").read_bytes())


if __name__ == "__main__":
    unittest.main()
