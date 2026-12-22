from __future__ import annotations
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class Transaction:
    """Representasi satu permintaan transaksi bus dari perangkat master."""
    tx_id: int
    master_id: int
    arrival_cycle: int
    burst_len: int
    label: str = ""
    start_cycle: Optional[int] = None
    end_cycle: Optional[int] = None
    dropped: bool = False
    drop_reason: str = ""

    def __post_init__(self) -> None:
        if self.burst_len < 1:
            raise ValueError(f"burst_len harus >= 1, diterima {self.burst_len} (tx_id={self.tx_id})")
        if self.arrival_cycle < 0:
            raise ValueError(f"arrival_cycle harus >= 0, diterima {self.arrival_cycle} (tx_id={self.tx_id})")
        if self.master_id < 0:
            raise ValueError(f"master_id harus >= 0, diterima {self.master_id} (tx_id={self.tx_id})")

    @property
    def wait_cycles(self) -> Optional[int]:
        if self.start_cycle is None:
            return None
        return self.start_cycle - self.arrival_cycle

    @property
    def turnaround_cycles(self) -> Optional[int]:
        if self.end_cycle is None:
            return None
        return self.end_cycle - self.arrival_cycle


@dataclass
class MasterRuntimeState:
    """Status dinamis sebuah master selama simulasi."""
    master_id: int
    name: str
    base_priority: int
    queue: list[Transaction] = field(default_factory=list)
    wait_cycles_head: int = 0
    last_completed_cycle: int = -1
    cooldown_active: bool = False
    consecutive_grants: int = 0
    total_granted: int = 0
    total_dropped: int = 0

    @property
    def breq(self) -> int:
        return 1 if self.queue else 0


@dataclass
class CycleSnapshot:
    """Rekaman sinyal perangkat keras per siklus clock untuk audit dan demo."""
    cycle: int
    fsm_state: str
    breq_bits: str
    bgnt_bits: str
    bbsy: int
    owner: Optional[int]
    active_tx_id: Optional[int]
    event: str
    wait_counters: dict[int, int]
    effective_priorities: dict[int, Optional[int]]
