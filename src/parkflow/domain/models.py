from __future__ import annotations
from dataclasses import dataclass
from enum import Enum


class SpotStatus(str, Enum):
    FREE = "livre"
    OCCUPIED = "ocupada"
    BLOCKED = "bloqueada"


@dataclass(frozen=True)
class ParkingSpot:
    """Vaga identificada por código, posição e estado; não possui categoria."""
    code: str
    status: SpotStatus
    x: float
    y: float
    access_node: str

    @property
    def is_available(self) -> bool:
        return self.status is SpotStatus.FREE


@dataclass(frozen=True)
class RouteNode:
    node_id: str
    x: float
    y: float
    label: str = ""
    reference: bool = False


@dataclass(frozen=True)
class RouteEdge:
    edge_id: str
    source: str
    target: str
    distance: float
    blocked: bool = False


@dataclass(frozen=True)
class RouteResult:
    nodes: tuple[str, ...]
    distance: float
    instructions: tuple[str, ...]
    # Para cada instrução de deslocamento (excluindo a linha inicial), guarda
    # o índice do nó em que aquele trecho completo termina. A apresentação usa
    # este mapeamento para sincronizar texto, marcador e progresso.
    instruction_targets: tuple[int, ...] = ()

    @property
    def found(self) -> bool:
        return bool(self.nodes)

    @property
    def step_count(self) -> int:
        return len(self.instruction_targets)

    def marker_node_index(self, completed_steps: int) -> int:
        """Índice do nó que corresponde à última instrução concluída.

        No passo zero o marcador permanece na origem; ao concluir cada
        instrução, ele salta para o nó final do segmento reto correspondente.
        """
        if not self.nodes:
            return 0
        if completed_steps <= 0 or not self.instruction_targets:
            return 0
        target_position = min(completed_steps, len(self.instruction_targets)) - 1
        return max(0, min(self.instruction_targets[target_position], len(self.nodes) - 1))
