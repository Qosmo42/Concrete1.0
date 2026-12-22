from __future__ import annotations
import unittest
from pathlib import Path
import json
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.arbiters import DynamicPriorityAgingArbiter, FixedPriorityArbiter
from src.models import Transaction
from src.simulator import BusSimulator


def load_masters_config() -> list[dict]:
    with (ROOT / "config" / "simulation_config.json").open("r", encoding="utf-8") as f:
        return json.load(f)["masters"]


class TestBusArbitrationScenarios(unittest.TestCase):
    """Minimal 6 (diimplementasikan 8) skenario uji fungsional termasuk edge cases."""

    def setUp(self) -> None:
        self.masters = load_masters_config()

    def _make_proposed(self, **overrides) -> DynamicPriorityAgingArbiter:
        params = dict(
            num_masters=4,
            arb_overhead_cycles=1,
            aging_interval_cycles=3,
            aging_step=1,
            max_aging_bonus=10,
            enable_anti_monopoly_cooldown=True,
            cooldown_penalty=2,
            enable_urgent_override=True,
            urgent_wait_threshold=12,
        )
        params.update(overrides)
        return DynamicPriorityAgingArbiter(**params)

    def _make_baseline(self) -> FixedPriorityArbiter:
        return FixedPriorityArbiter(num_masters=4, arb_overhead_cycles=0)

    def test_tc01_bus_idle(self) -> None:
        """TC01: Bus Idle — tanpa BREQ, seluruh BGNT=0000 dan BBSY=0 selama 20 siklus."""
        sim = BusSimulator(self.masters, self._make_proposed(), max_queue_depth=8)
        res = sim.run([], total_cycles=20)
        self.assertEqual(res.invariant_violations, [])
        self.assertEqual(res.busy_cycles, 0)
        self.assertEqual(res.idle_cycles, 20)
        for snap in res.snapshots:
            self.assertEqual(snap.fsm_state, "IDLE")
            self.assertEqual(snap.bgnt_bits, "0000")
            self.assertEqual(snap.breq_bits, "0000")
            self.assertEqual(snap.bbsy, 0)

    def test_tc02_single_master_request(self) -> None:
        """TC02: Permintaan tunggal M2 (burst 3 siklus) — tepat 1 arb + 3 tx lalu kembali IDLE."""
        txs = [Transaction(tx_id=1, master_id=2, arrival_cycle=2, burst_len=3, label="single")]
        sim = BusSimulator(self.masters, self._make_proposed(arb_overhead_cycles=1), max_queue_depth=8)
        res = sim.run(txs, total_cycles=12)
        self.assertEqual(res.invariant_violations, [])
        self.assertEqual(len(res.transactions), 1)
        tx = res.transactions[0]
        self.assertEqual(tx.start_cycle, 3)   # cycle 2 = ARBITRATE, cycle 3..5 = TRANSFER
        self.assertEqual(tx.end_cycle, 6)
        self.assertEqual(res.arb_overhead_cycles, 1)
        self.assertEqual(res.transfer_cycles, 3)
        self.assertEqual(res.snapshots[6].fsm_state, "IDLE")
        self.assertEqual(res.snapshots[6].bbsy, 0)

    def test_tc03_simultaneous_collision_all_masters(self) -> None:
        """TC03: Tabrakan serentak 4 master di siklus 0 — mutual exclusion wajib terjaga."""
        txs = [
            Transaction(tx_id=1, master_id=0, arrival_cycle=0, burst_len=2, label="col"),
            Transaction(tx_id=2, master_id=1, arrival_cycle=0, burst_len=3, label="col"),
            Transaction(tx_id=3, master_id=2, arrival_cycle=0, burst_len=2, label="col"),
            Transaction(tx_id=4, master_id=3, arrival_cycle=0, burst_len=2, label="col"),
        ]
        sim = BusSimulator(self.masters, self._make_proposed(), max_queue_depth=8)
        res = sim.run(txs, total_cycles=30)
        self.assertEqual(res.invariant_violations, [])
        self.assertEqual(len(res.transactions), 4)
        for snap in res.snapshots:
            self.assertLessEqual(snap.bgnt_bits.count("1"), 1)
        # Seluruh 4 master tepat terlayani satu kali
        self.assertEqual(sorted(tx.master_id for tx in res.transactions), [0, 1, 2, 3])

    def test_tc04_starvation_prevention_aging(self) -> None:
        """TC04: Uji Starvation — M0 membanjiri permintaan sementara M3 meminta di siklus 0."""
        txs = [Transaction(tx_id=999, master_id=3, arrival_cycle=0, burst_len=2, label="victim_m3")]
        tx_id = 1
        for cyc in range(0, 40, 2):
            txs.append(Transaction(tx_id=tx_id, master_id=0, arrival_cycle=cyc, burst_len=2, label="flood_m0"))
            tx_id += 1

        # Pada Baseline Fixed-Priority, M3 seharusnya mengalami starvation penuh (tidak terlayani)
        res_base = BusSimulator(self.masters, self._make_baseline(), max_queue_depth=8).run(txs, total_cycles=40)
        self.assertEqual(res_base.invariant_violations, [])
        m3_served_base = [tx for tx in res_base.transactions if tx.master_id == 3]
        self.assertEqual(len(m3_served_base), 0, "Baseline Fixed-Priority seharusnya membuat M3 starvation.")

        # Pada Desain Usulan (Aging + Urgent Override), M3 wajib terlayani cepat
        res_prop = BusSimulator(self.masters, self._make_proposed(), max_queue_depth=8).run(txs, total_cycles=40)
        self.assertEqual(res_prop.invariant_violations, [])
        m3_served_prop = [tx for tx in res_prop.transactions if tx.master_id == 3]
        self.assertEqual(len(m3_served_prop), 1, "Desain Usulan wajib melayani M3 tanpa starvation.")
        self.assertLessEqual(m3_served_prop[0].wait_cycles, 16)

    def test_tc05_back_to_back_anti_monopoly(self) -> None:
        """TC05: Anti-Monopoly — M0 dan M1 berebut terus-menerus; M0 tidak boleh memonopoli."""
        txs: list[Transaction] = []
        tx_id = 1
        for _ in range(5):
            txs.append(Transaction(tx_id=tx_id, master_id=0, arrival_cycle=0, burst_len=2, label="m0_b2b"))
            tx_id += 1
            txs.append(Transaction(tx_id=tx_id, master_id=1, arrival_cycle=0, burst_len=2, label="m1_b2b"))
            tx_id += 1

        res = BusSimulator(self.masters, self._make_proposed(arb_overhead_cycles=0), max_queue_depth=8).run(txs, total_cycles=25)
        self.assertEqual(res.invariant_violations, [])
        first_four_masters = [m for _, m, _ in res.grant_sequence[:4]]
        # Setelah M0 menang di slot 1, cooldown memastikan M1 mendapat slot 2
        self.assertEqual(first_four_masters[0], 0)
        self.assertEqual(first_four_masters[1], 1)

    def test_tc06_non_preemptive_release(self) -> None:
        """TC06: Transaksi aktif M3 (burst 4) tidak boleh diputus saat M0 tiba di tengah transfer."""
        txs = [
            Transaction(tx_id=1, master_id=3, arrival_cycle=0, burst_len=4, label="m3_active"),
            Transaction(tx_id=2, master_id=0, arrival_cycle=2, burst_len=2, label="m0_interrupt"),
        ]
        sim = BusSimulator(self.masters, self._make_proposed(arb_overhead_cycles=1), max_queue_depth=8)
        res = sim.run(txs, total_cycles=15)
        self.assertEqual(res.invariant_violations, [])
        m3 = next(tx for tx in res.transactions if tx.master_id == 3)
        m0 = next(tx for tx in res.transactions if tx.master_id == 0)
        self.assertEqual((m3.start_cycle, m3.end_cycle), (1, 5))
        # M0 harus menunggu M3 selesai di siklus 5 -> arb di 5 -> mulai di 6
        self.assertEqual(m0.start_cycle, 6)

    def test_tc07_queue_overflow_backpressure(self) -> None:
        """TC07: Kasus batas antrean penuh — transaksi berlebih ditandai DROP tanpa crash."""
        txs = [
            Transaction(tx_id=i + 1, master_id=1, arrival_cycle=0, burst_len=2, label="ovf")
            for i in range(6)
        ]
        sim = BusSimulator(self.masters, self._make_proposed(), max_queue_depth=4)
        res = sim.run(txs, total_cycles=20)
        self.assertEqual(res.invariant_violations, [])
        self.assertEqual(len(res.dropped_transactions), 2)
        self.assertEqual(len(res.transactions), 4)
        self.assertTrue(all(tx.drop_reason == "QUEUE_OVERFLOW" for tx in res.dropped_transactions))

    def test_tc08_invalid_input_guard(self) -> None:
        """TC08: Kasus batas input invalid — burst_len=0, master_id=-1, dan master_id=9 wajib ditolak."""
        with self.assertRaises(ValueError):
            Transaction(tx_id=1, master_id=0, arrival_cycle=0, burst_len=0, label="bad_burst")
        with self.assertRaises(ValueError):
            Transaction(tx_id=2, master_id=-1, arrival_cycle=0, burst_len=2, label="bad_master_neg")
        with self.assertRaises(ValueError):
            sim = BusSimulator(self.masters, self._make_proposed())
            sim.run([Transaction(tx_id=3, master_id=9, arrival_cycle=0, burst_len=2)], total_cycles=10)


if __name__ == "__main__":
    unittest.main(verbosity=2)
