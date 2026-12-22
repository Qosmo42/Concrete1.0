from __future__ import annotations
import csv
import io
import json
import unittest
from pathlib import Path
from src.arbiters import DynamicPriorityAgingArbiter, FixedPriorityArbiter
from src.metrics import compute_metrics
from src.simulator import BusSimulator, SimulationResult
from src.workload_generator import generate_all_standard_workloads, load_workload_csv
from tests.test_scenarios import TestBusArbitrationScenarios

ROOT = Path(__file__).resolve().parent
CONFIG_PATH = ROOT / "config" / "simulation_config.json"
WORKLOADS_DIR = ROOT / "workloads"
OUTPUTS_DIR = ROOT / "outputs"


def export_trace_csv(result: SimulationResult, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow([
            "cycle", "fsm_state", "BREQ_3_0", "BGNT_3_0", "BBSY", "owner",
            "active_tx_id", "wait_M0", "wait_M1", "wait_M2", "wait_M3", "events"
        ])
        for s in result.snapshots:
            writer.writerow([
                s.cycle,
                s.fsm_state,
                s.breq_bits,
                s.bgnt_bits,
                s.bbsy,
                "" if s.owner is None else f"M{s.owner}",
                "" if s.active_tx_id is None else s.active_tx_id,
                s.wait_counters.get(0, 0),
                s.wait_counters.get(1, 0),
                s.wait_counters.get(2, 0),
                s.wait_counters.get(3, 0),
                s.event,
            ])


def run_unit_tests(report_path: Path) -> unittest.TestResult:
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(TestBusArbitrationScenarios)
    buf = io.StringIO()
    runner = unittest.TextTestRunner(stream=buf, verbosity=2)
    result = runner.run(suite)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(buf.getvalue(), encoding="utf-8")
    return result


def build_proposed(cfg: dict, num_masters: int) -> DynamicPriorityAgingArbiter:
    return DynamicPriorityAgingArbiter(
        num_masters=num_masters,
        arb_overhead_cycles=int(cfg["arb_overhead_cycles"]),
        aging_interval_cycles=int(cfg["aging_interval_cycles"]),
        aging_step=int(cfg["aging_step"]),
        max_aging_bonus=int(cfg["max_aging_bonus"]),
        enable_anti_monopoly_cooldown=bool(cfg["enable_anti_monopoly_cooldown"]),
        cooldown_penalty=int(cfg["cooldown_penalty"]),
        enable_urgent_override=bool(cfg["enable_urgent_override"]),
        urgent_wait_threshold=int(cfg["urgent_wait_threshold"]),
        lookahead_pipelined=bool(cfg.get("lookahead_pipelined", False)),
    )


def main() -> None:
    with CONFIG_PATH.open("r", encoding="utf-8") as f:
        config = json.load(f)

    OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
    masters = config["masters"]
    bus_cfg = config["bus"]
    base_cfg = config["arbiters"]["baseline_fixed_priority"]
    prop_v1_cfg = config["arbiters"]["proposed_dynamic_aging"]
    prop_v2_cfg = config["arbiters"]["proposed_dynamic_aging_pipelined"]
    starvation_th = int(bus_cfg["starvation_threshold_cycles"])

    # 1. Generate 3 standard deterministic workloads
    wl_paths = generate_all_standard_workloads(WORKLOADS_DIR, config)
    print(f"[1/4] Generated {len(wl_paths)} deterministic workloads di {WORKLOADS_DIR.name}/")

    # 2. Jalankan 8 skenario uji fungsional
    test_report_path = OUTPUTS_DIR / "test_report.txt"
    t_res = run_unit_tests(test_report_path)
    print(f"[2/4] Unit Test Skenario Fungsional: {t_res.testsRun} diuji, "
          f"{len(t_res.failures)} fail, {len(t_res.errors)} error")
    if not t_res.wasSuccessful():
        raise SystemExit("Pengujian fungsional gagal! Periksa outputs/test_report.txt")

    # 3. Benchmark terkontrol Baseline vs Usulan v1 (Unpipelined) vs Usulan v2 (Pipelined Lookahead)
    summary_rows: list[dict] = []
    per_master_rows: list[dict] = []
    comparison_json: dict = {"config": config["arbiters"], "results": {}}

    for wl_key, wl_path in wl_paths.items():
        wl_meta = config["workloads"][wl_key]
        total_cycles = int(wl_meta["total_cycles"])
        txs = load_workload_csv(wl_path, num_masters=len(masters))

        models = [
            ("baseline_fixed_priority", FixedPriorityArbiter(len(masters), int(base_cfg["arb_overhead_cycles"]))),
            ("proposed_v1_unpipelined", build_proposed(prop_v1_cfg, len(masters))),
            ("proposed_v2_pipelined", build_proposed(prop_v2_cfg, len(masters))),
        ]

        wl_entry: dict = {"description": wl_meta["description"], "total_generated_tx": len(txs)}

        for tag, arbiter in models:
            res = BusSimulator(masters, arbiter, max_queue_depth=bus_cfg["max_queue_depth"]).run(
                txs, total_cycles=total_cycles, drain_remaining=False
            )
            metrics = compute_metrics(res, masters, starvation_threshold=starvation_th)
            wl_entry[tag] = metrics

            summary_rows.append({
                "workload": wl_key,
                "model": tag,
                "total_cycles": metrics["total_cycles"],
                "completed_tx": metrics["completed_tx"],
                "pending_tx": metrics["pending_tx"],
                "dropped_tx": metrics["dropped_tx"],
                "avg_wait_cycles": metrics["avg_wait_cycles"],
                "p95_wait_cycles": metrics["p95_wait_cycles"],
                "max_wait_overall_cycles": metrics["max_wait_overall_cycles"],
                "bus_utilization_pct": metrics["bus_utilization_pct"],
                "arb_overhead_pct": metrics["arb_overhead_pct"],
                "throughput_tx_per_100_cycles": metrics["throughput_tx_per_100_cycles"],
                "jains_fairness_index": metrics["jains_fairness_index"],
                "starvation_events_total": metrics["starvation_events_total"],
                "relative_hardware_cost_units": metrics["relative_hardware_cost_units"],
                "invariant_violations": metrics["invariant_violations"],
            })
            for m_name, m_stats in metrics["per_master"].items():
                per_master_rows.append({
                    "workload": wl_key,
                    "model": tag,
                    "master": m_name,
                    **m_stats,
                })

            if wl_key == "workload_3_skewed":
                export_trace_csv(res, OUTPUTS_DIR / f"trace_workload3_{tag}.csv")

        comparison_json["results"][wl_key] = wl_entry

    # 4. Ekspor hasil CSV & JSON
    with (OUTPUTS_DIR / "results_summary.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(summary_rows[0].keys()))
        writer.writeheader()
        writer.writerows(summary_rows)

    with (OUTPUTS_DIR / "results_per_master.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(per_master_rows[0].keys()))
        writer.writeheader()
        writer.writerows(per_master_rows)

    with (OUTPUTS_DIR / "comparison_metrics.json").open("w", encoding="utf-8") as f:
        json.dump(comparison_json, f, indent=2)

    print("[3/4] Benchmark 3 workload (Baseline, Usulan v1, Usulan v2) selesai.")
    print(f"[4/4] Semua output diekspor ke {OUTPUTS_DIR.name}/")
    print("\n=== RINGKASAN HASIL ===")
    header = (f"{'Workload':<18} {'Model':<24} {'Done':>4} {'Drop':>4} {'AvgW':>6} {'MaxW':>6} "
              f"{'Util%':>6} {'Jain':>6} {'Cost':>5}")
    print(header)
    print("-" * len(header))
    for r in summary_rows:
        print(
            f"{r['workload']:<18} {r['model']:<24} {r['completed_tx']:>4} {r['dropped_tx']:>4} "
            f"{r['avg_wait_cycles']:>6.2f} {r['max_wait_overall_cycles']:>6.2f} "
            f"{r['bus_utilization_pct']:>6.2f} {r['jains_fairness_index']:>6.4f} "
            f"{r['relative_hardware_cost_units']:>5}"
        )


if __name__ == "__main__":
    main()
