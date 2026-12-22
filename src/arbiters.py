from __future__ import annotations
from abc import ABC, abstractmethod
from typing import Optional
from .models import MasterRuntimeState


class BaseArbiter(ABC):
    """Antarmuka dasar untuk seluruh model arbiter bus."""

    def __init__(self, name: str, num_masters: int, arb_overhead_cycles: int = 0) -> None:
        self.name = name
        self.num_masters = num_masters
        self.arb_overhead_cycles = max(0, int(arb_overhead_cycles))

    @abstractmethod
    def select_master(
        self,
        cycle: int,
        masters: list[MasterRuntimeState],
        requesters: list[int],
    ) -> tuple[int, dict[int, Optional[int]]]:
        """Pilih satu master dari daftar requesters yang sedang mengaktifkan BREQ=1."""

    def on_grant(self, master_id: int, cycle: int, masters: list[MasterRuntimeState], other_waiting: bool) -> None:
        """Hook opsional saat bus diberikan kepada master_id."""

    def on_release(self, master_id: int, cycle: int, masters: list[MasterRuntimeState], other_waiting: bool) -> None:
        """Hook opsional saat master_id melepas bus (BBSY turun ke 0)."""

    @abstractmethod
    def hardware_cost_estimate(self) -> dict[str, int | str]:
        """Estimasi relatif biaya logika/register untuk analisis trade-off."""

    def reset(self) -> None:
        """Reset state internal arbiter sebelum eksperimen baru."""


class FixedPriorityArbiter(BaseArbiter):
    """Desain Baseline: Static Fixed-Priority / Daisy-Chaining (M0 > M1 > M2 > M3)."""

    def __init__(self, num_masters: int = 4, arb_overhead_cycles: int = 0) -> None:
        super().__init__(
            name="Baseline: Fixed-Priority (Daisy-Chain)",
            num_masters=num_masters,
            arb_overhead_cycles=arb_overhead_cycles,
        )

    def select_master(
        self,
        cycle: int,
        masters: list[MasterRuntimeState],
        requesters: list[int],
    ) -> tuple[int, dict[int, Optional[int]]]:
        if not requesters:
            raise ValueError("select_master dipanggil tanpa requester aktif")

        eff_prios: dict[int, Optional[int]] = {
            m.master_id: (m.base_priority if m.master_id in requesters else None)
            for m in masters
        }
        # Selalu memilih base_priority tertinggi; jika sama pilih indeks terkecil
        winner = max(requesters, key=lambda mid: (masters[mid].base_priority, -mid))
        return winner, eff_prios

    def hardware_cost_estimate(self) -> dict[str, int | str]:
        # Estimasi relatif dalam Gate Equivalents (GE) konseptual untuk perbandingan arsitektur
        priority_encoder_gates = 3 * self.num_masters
        control_fsm_ff = 2
        total_units = priority_encoder_gates + (control_fsm_ff * 2)
        return {
            "combinational_gates_est": priority_encoder_gates,
            "flip_flops_est": control_fsm_ff,
            "comparators_est": 0,
            "total_relative_cost_units": total_units,
            "note": "Model estimasi relatif konseptual (bukan hasil sintesis silikon/FPGA).",
        }


class DynamicPriorityAgingArbiter(BaseArbiter):
    """
    Desain Usulan (Kontribusi Orisinal):
    Dynamic Priority dengan:
      1. Linear Aging Counter (menambah prioritas efektif selama menunggu di antrean)
      2. Anti-Monopoly Cooldown (penalti sementara untuk pemenang terakhir bila ada pesaing)
      3. Urgent Starvation Guard (override tegas bila waktu tunggu >= ambang starvation)
      4. Round-Robin Tie-Breaker (memutus seri secara adil relatif terhadap pemenang terakhir)
    """

    def __init__(
        self,
        num_masters: int = 4,
        arb_overhead_cycles: int = 1,
        aging_interval_cycles: int = 3,
        aging_step: int = 1,
        max_aging_bonus: int = 10,
        enable_anti_monopoly_cooldown: bool = True,
        cooldown_penalty: int = 2,
        enable_urgent_override: bool = True,
        urgent_wait_threshold: int = 12,
        lookahead_pipelined: bool = False,
    ) -> None:
        super().__init__(
            name=("Usulan v2 (Pipelined): Dynamic Priority + Aging + Anti-Monopoly"
                  if lookahead_pipelined else "Usulan v1: Dynamic Priority + Aging + Anti-Monopoly"),
            num_masters=num_masters,
            arb_overhead_cycles=arb_overhead_cycles,
        )
        self.aging_interval_cycles = max(1, int(aging_interval_cycles))
        self.aging_step = max(1, int(aging_step))
        self.max_aging_bonus = max(0, int(max_aging_bonus))
        self.enable_anti_monopoly_cooldown = bool(enable_anti_monopoly_cooldown)
        self.cooldown_penalty = max(0, int(cooldown_penalty))
        self.enable_urgent_override = bool(enable_urgent_override)
        self.urgent_wait_threshold = max(1, int(urgent_wait_threshold))
        self.lookahead_pipelined = bool(lookahead_pipelined)
        self.rr_pointer: int = 0
        self.last_winner: Optional[int] = None

    def reset(self) -> None:
        self.rr_pointer = 0
        self.last_winner = None

    def _compute_effective_priority(self, m: MasterRuntimeState) -> int:
        aging_bonus = min(
            self.max_aging_bonus,
            (m.wait_cycles_head // self.aging_interval_cycles) * self.aging_step,
        )
        penalty = self.cooldown_penalty if (self.enable_anti_monopoly_cooldown and m.cooldown_active) else 0
        return m.base_priority + aging_bonus - penalty

    def _rr_rank(self, master_id: int) -> int:
        # Jarak siklik dari rr_pointer; nilai lebih kecil berarti giliran lebih awal
        distance = (master_id - self.rr_pointer) % self.num_masters
        return -distance  # dinegasikan karena memakai max()

    def select_master(
        self,
        cycle: int,
        masters: list[MasterRuntimeState],
        requesters: list[int],
    ) -> tuple[int, dict[int, Optional[int]]]:
        if not requesters:
            raise ValueError("select_master dipanggil tanpa requester aktif")

        eff_prios: dict[int, Optional[int]] = {}
        for m in masters:
            if m.master_id in requesters:
                eff_prios[m.master_id] = self._compute_effective_priority(m)
            else:
                eff_prios[m.master_id] = None

        # Lapis 1: Urgent Starvation Guard (non-preemptive terhadap transfer aktif,
        # namun mengambil slot arbitrasi pertama segera setelah bus bebas).
        if self.enable_urgent_override:
            urgent = [
                mid for mid in requesters
                if masters[mid].wait_cycles_head >= self.urgent_wait_threshold
            ]
            if urgent:
                winner = max(
                    urgent,
                    key=lambda mid: (
                        masters[mid].wait_cycles_head,
                        eff_prios[mid] or 0,
                        self._rr_rank(mid),
                    ),
                )
                return winner, eff_prios

        # Lapis 2: Skor prioritas efektif + pemutus seri waktu tunggu + round-robin pointer
        winner = max(
            requesters,
            key=lambda mid: (
                eff_prios[mid] or 0,
                masters[mid].wait_cycles_head,
                self._rr_rank(mid),
            ),
        )
        return winner, eff_prios

    def on_grant(self, master_id: int, cycle: int, masters: list[MasterRuntimeState], other_waiting: bool) -> None:
        self.last_winner = master_id
        # Saat master menang, reset status cooldown master lain yang sempat ditahan
        for m in masters:
            if m.master_id != master_id:
                m.cooldown_active = False

    def on_release(self, master_id: int, cycle: int, masters: list[MasterRuntimeState], other_waiting: bool) -> None:
        self.rr_pointer = (master_id + 1) % self.num_masters
        if self.enable_anti_monopoly_cooldown:
            masters[master_id].cooldown_active = other_waiting
        else:
            masters[master_id].cooldown_active = False

    def hardware_cost_estimate(self) -> dict[str, int | str]:
        # Estimasi relatif dalam satuan konseptual (GE)
        wait_counter_ff = self.num_masters * 6       # 6-bit wait counter per master (maks 63 siklus)
        rr_pointer_ff = 2                            # 2-bit pointer untuk 4 master
        cooldown_ff = self.num_masters if self.enable_anti_monopoly_cooldown else 0
        fsm_ff = 3                                   # 4 state FSM + status handover
        lookahead_ff = 2 if self.lookahead_pipelined else 0  # latch pemenang siklus berikutnya
        total_ff = wait_counter_ff + rr_pointer_ff + cooldown_ff + fsm_ff + lookahead_ff

        comparators = self.num_masters - 1           # Pohon komparator 4-ke-1
        aging_logic_gates = self.num_masters * 10    # Adder/shifter & saturating cap
        urgent_logic_gates = self.num_masters * 4 if self.enable_urgent_override else 0
        cooldown_gates = self.num_masters * 3 if self.enable_anti_monopoly_cooldown else 0
        lookahead_gates = 4 if self.lookahead_pipelined else 0  # mux lookahead saat akhir transfer
        comb_gates = aging_logic_gates + urgent_logic_gates + cooldown_gates + lookahead_gates + (comparators * 8)

        total_units = comb_gates + (total_ff * 2)
        return {
            "combinational_gates_est": comb_gates,
            "flip_flops_est": total_ff,
            "comparators_est": comparators,
            "total_relative_cost_units": total_units,
            "note": "Model estimasi relatif konseptual untuk menunjukkan trade-off biaya logika vs keadilan akses.",
        }
