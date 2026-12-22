from __future__ import annotations
import copy
from dataclasses import dataclass
from typing import Optional
from .arbiters import BaseArbiter
from .models import CycleSnapshot, MasterRuntimeState, Transaction
from .workload_generator import live_request_stream


@dataclass
class SimulationResult:
    arbiter_name: str
    total_cycles: int
    busy_cycles: int
    transfer_cycles: int
    arb_overhead_cycles: int
    idle_cycles: int
    transactions: list[Transaction]
    dropped_transactions: list[Transaction]
    pending_transactions: list[Transaction]
    snapshots: list[CycleSnapshot]
    hardware_cost: dict[str, int | str]
    invariant_violations: list[str]
    grant_sequence: list[tuple[int, int, int]]  # (start_cycle, master_id, tx_id)


class BusSimulator:
    """
    Simulator Bus / I/O cycle-accurate berbasis FSM:
      - IDLE      : bus bebas, menunggu permintaan BREQ
      - ARBITRATE : siklus handover/arbitrasi selama tepat `arb_overhead_cycles` siklus
      - TRANSFER  : master aktif memegang bus selama tepat `burst_len` siklus (non-preemptive)
    """

    def __init__(
        self,
        masters_config: list[dict],
        arbiter: BaseArbiter,
        max_queue_depth: int = 8,
        non_preemptive: bool = True,
    ) -> None:
        self.masters_config = masters_config
        self.arbiter = arbiter
        self.max_queue_depth = int(max_queue_depth)
        self.non_preemptive = bool(non_preemptive)
        self.num_masters = len(masters_config)

    def _init_masters(self) -> list[MasterRuntimeState]:
        return [
            MasterRuntimeState(
                master_id=int(cfg["id"]),
                name=str(cfg["name"]),
                base_priority=int(cfg["base_priority"]),
            )
            for cfg in sorted(self.masters_config, key=lambda x: x["id"])
        ]

    @staticmethod
    def _bits_lsb_right(active_ids: set[int], num_masters: int) -> str:
        # Format vektor bit [M3 M2 M1 M0] mengikuti konvensi bus Verilog/Logisim BREQ[3:0]
        return "".join("1" if i in active_ids else "0" for i in range(num_masters - 1, -1, -1))

    def run(
        self,
        transactions: list[Transaction],
        total_cycles: int,
        drain_remaining: bool = False,
        max_drain_extra: int = 200,
    ) -> SimulationResult:
        self.arbiter.reset()
        masters = self._init_masters()

        # Salin transaksi agar eksperimen Baseline & Usulan terisolasi penuh
        tx_copies = [copy.deepcopy(tx) for tx in transactions]
        for tx in tx_copies:
            if not (0 <= tx.master_id < self.num_masters):
                raise ValueError(f"master_id {tx.master_id} tidak valid untuk {self.num_masters} master")

        completed: list[Transaction] = []
        dropped: list[Transaction] = []
        snapshots: list[CycleSnapshot] = []
        invariant_violations: list[str] = []
        grant_sequence: list[tuple[int, int, int]] = []

        fsm_state = "IDLE"
        active_owner: Optional[int] = None
        active_tx: Optional[Transaction] = None
        transfer_remaining = 0
        arb_remaining = 0
        pending_winner: Optional[int] = None

        busy_cycles = 0
        transfer_cycles = 0
        arb_cycles = 0
        idle_cycles = 0

        stream = live_request_stream(total_cycles, tx_copies)
        cycle = 0
        limit = total_cycles + (max_drain_extra if drain_remaining else 0)

        while cycle < limit:
            events: list[str] = []

            # 1) Generator kedatangan request otomatis per siklus clock
            if cycle < total_cycles:
                _, arrivals = next(stream)
                for tx in arrivals:
                    m = masters[tx.master_id]
                    if len(m.queue) >= self.max_queue_depth:
                        tx.dropped = True
                        tx.drop_reason = "QUEUE_OVERFLOW"
                        m.total_dropped += 1
                        dropped.append(tx)
                        events.append(f"DROP_OVF(M{m.master_id},tx{tx.tx_id})")
                    else:
                        m.queue.append(tx)
                        events.append(f"ARR(M{m.master_id},tx{tx.tx_id},b{tx.burst_len})")
            elif drain_remaining and fsm_state == "IDLE" and not any(m.queue for m in masters):
                break
            elif not drain_remaining and cycle >= total_cycles:
                break

            # Hitung usia antrean head-of-line untuk setiap master
            for m in masters:
                if m.queue:
                    m.wait_cycles_head = max(0, cycle - m.queue[0].arrival_cycle)
                else:
                    m.wait_cycles_head = 0

            # 2) Evaluasi state FSM pada siklus clock saat ini
            eff_prios: dict[int, Optional[int]] = {m.master_id: None for m in masters}
            requesters = [m.master_id for m in masters if m.queue]
            bgnt_set: set[int] = set()
            bbsy = 0
            cycle_state_label = fsm_state
            transition_to_transfer = False
            transition_to_idle = False

            if fsm_state == "IDLE":
                if requesters:
                    winner, eff_prios = self.arbiter.select_master(cycle, masters, requesters)
                    other_waiting = len(requesters) > 1
                    if self.arbiter.arb_overhead_cycles > 0:
                        cycle_state_label = "ARBITRATE"
                        pending_winner = winner
                        arb_remaining = self.arbiter.arb_overhead_cycles - 1
                        bbsy = 1
                        arb_cycles += 1
                        busy_cycles += 1
                        events.append(f"ARB(M{winner})")
                        if arb_remaining == 0:
                            transition_to_transfer = True
                        else:
                            fsm_state = "ARBITRATE"
                    else:
                        # Zero-cycle combinational arbitration -> langsung TRANSFER di siklus ini
                        active_owner = winner
                        active_tx = masters[winner].queue.pop(0)
                        active_tx.start_cycle = cycle
                        masters[winner].total_granted += 1
                        self.arbiter.on_grant(winner, cycle, masters, other_waiting)
                        grant_sequence.append((cycle, winner, active_tx.tx_id))
                        cycle_state_label = "TRANSFER"
                        fsm_state = "TRANSFER"
                        transfer_remaining = active_tx.burst_len
                        bgnt_set.add(winner)
                        bbsy = 1
                        transfer_cycles += 1
                        busy_cycles += 1
                        events.append(f"GRANT_TX(M{winner},tx{active_tx.tx_id})")
                        if transfer_remaining == 1:
                            transition_to_idle = True
                        else:
                            transfer_remaining -= 1
                else:
                    idle_cycles += 1
                    events.append("IDLE")

            elif fsm_state == "ARBITRATE":
                cycle_state_label = "ARBITRATE"
                bbsy = 1
                arb_cycles += 1
                busy_cycles += 1
                events.append(f"ARB_HOLD(M{pending_winner})")
                if arb_remaining <= 1:
                    transition_to_transfer = True
                else:
                    arb_remaining -= 1

            elif fsm_state == "TRANSFER":
                assert active_owner is not None and active_tx is not None
                cycle_state_label = "TRANSFER"
                bgnt_set.add(active_owner)
                bbsy = 1
                transfer_cycles += 1
                busy_cycles += 1
                events.append(f"TX(M{active_owner},tx{active_tx.tx_id},rem{transfer_remaining})")
                if transfer_remaining == 1:
                    transition_to_idle = True
                else:
                    transfer_remaining -= 1

            # 3) Pemeriksaan invarians perangkat keras setiap siklus
            if len(bgnt_set) > 1:
                invariant_violations.append(f"Cycle {cycle}: Mutual exclusion dilanggar, BGNT={bgnt_set}")
            if bbsy == 0 and bgnt_set:
                invariant_violations.append(f"Cycle {cycle}: BGNT aktif saat BBSY=0")
            if bbsy == 1 and cycle_state_label == "IDLE":
                invariant_violations.append(f"Cycle {cycle}: BBSY=1 saat FSM IDLE")

            breq_display = {m.master_id for m in masters if m.queue}
            if cycle_state_label == "TRANSFER" and active_owner is not None:
                breq_display.add(active_owner)
            elif cycle_state_label == "ARBITRATE" and pending_winner is not None:
                breq_display.add(pending_winner)

            snapshots.append(
                CycleSnapshot(
                    cycle=cycle,
                    fsm_state=cycle_state_label,
                    breq_bits=self._bits_lsb_right(breq_display, self.num_masters),
                    bgnt_bits=self._bits_lsb_right(bgnt_set, self.num_masters),
                    bbsy=bbsy,
                    owner=active_owner if cycle_state_label == "TRANSFER" else pending_winner,
                    active_tx_id=active_tx.tx_id if (cycle_state_label == "TRANSFER" and active_tx) else None,
                    event="; ".join(events),
                    wait_counters={m.master_id: m.wait_cycles_head for m in masters},
                    effective_priorities=eff_prios,
                )
            )

            # 4) Terapkan transisi tepi clock (pos-edge) ke siklus berikutnya
            if transition_to_transfer:
                assert pending_winner is not None
                winner = pending_winner
                pending_winner = None
                other_waiting = any(m.queue for m in masters if m.master_id != winner)
                active_owner = winner
                active_tx = masters[winner].queue.pop(0)
                active_tx.start_cycle = cycle + 1
                masters[winner].total_granted += 1
                self.arbiter.on_grant(winner, cycle + 1, masters, other_waiting)
                grant_sequence.append((active_tx.start_cycle, winner, active_tx.tx_id))
                fsm_state = "TRANSFER"
                transfer_remaining = active_tx.burst_len

            elif transition_to_idle:
                assert active_owner is not None and active_tx is not None
                active_tx.end_cycle = cycle + 1
                masters[active_owner].last_completed_cycle = cycle
                masters[active_owner].wait_cycles_head = 0
                completed.append(active_tx)
                other_waiting = any(m.queue for m in masters if m.master_id != active_owner)
                self.arbiter.on_release(active_owner, cycle, masters, other_waiting)
                active_owner = None
                active_tx = None
                fsm_state = "IDLE"

            cycle += 1

        pending: list[Transaction] = []
        if active_tx is not None:
            pending.append(active_tx)
        for m in masters:
            pending.extend(m.queue)

        total_accounted = len(completed) + len(dropped) + len(pending)
        if total_accounted != len(tx_copies):
            invariant_violations.append(
                f"Konservasi transaksi gagal: generated={len(tx_copies)}, accounted={total_accounted}"
            )

        return SimulationResult(
            arbiter_name=self.arbiter.name,
            total_cycles=cycle,
            busy_cycles=busy_cycles,
            transfer_cycles=transfer_cycles,
            arb_overhead_cycles=arb_cycles,
            idle_cycles=idle_cycles,
            transactions=completed,
            dropped_transactions=dropped,
            pending_transactions=pending,
            snapshots=snapshots,
            hardware_cost=self.arbiter.hardware_cost_estimate(),
            invariant_violations=invariant_violations,
            grant_sequence=grant_sequence,
        )
