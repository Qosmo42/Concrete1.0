"""Casos de uso do motorista e do operador; sem SQL ou widgets nesta camada."""
from __future__ import annotations
from parkflow.domain.models import RouteNode, RouteResult, SpotStatus, ParkingSpot
from parkflow.domain.map_definition import (
    REFERENCE_NODES, REFERENCE_LABELS, SPOT_DEFINITIONS,
    build_complete_nodes, build_seed_edges, spot_access_edges,
    canonical_spots,
)
from parkflow.domain.routing import RouteGraph
from parkflow.infrastructure.database import ParkingRepository


class ParkingService:
    def __init__(self, repository: ParkingRepository):
        self.repository = repository

    def spots(self) -> list[ParkingSpot]:
        return self.repository.list_spots()

    def spot(self, code: str) -> ParkingSpot | None:
        return self.repository.get_spot(code)

    def counts(self) -> dict[str, int]:
        return self.repository.counts()

    def active_car(self) -> str | None:
        return self.repository.active_car_code()

    def register_car(self, code: str) -> None:
        self.repository.register_car(str(code or "").strip().upper())

    def end_parking(self) -> str:
        return self.repository.end_parking()

    def change_spot_status(self, code: str, status: SpotStatus | str) -> None:
        try:
            normalized_status = status if isinstance(status, SpotStatus) else SpotStatus(str(status))
        except ValueError as exc:
            raise ValueError("Estado inválido. Use livre, ocupada ou bloqueada.") from exc
        normalized_code = str(code or "").strip().upper()
        if self.repository.active_car_code() == normalized_code and normalized_status is not SpotStatus.OCCUPIED:
            raise ValueError(
                "Esta é a vaga do veículo registrado. Encerre o estacionamento após retirar o carro antes de alterar seu estado."
            )
        self.repository.update_spot_status(normalized_code, normalized_status)

    def references(self) -> list[tuple[str, str]]:
        return [(node, REFERENCE_LABELS[key]) for key, node in REFERENCE_NODES.items()]

    def origin_options(self) -> list[tuple[str, str]]:
        options = self.references()
        options.extend((f"S_{code}", f"Vaga {code}") for code, *_ in SPOT_DEFINITIONS)
        return options

    def nodes(self) -> dict[str, RouteNode]:
        return build_complete_nodes()

    def edges(self):
        return self.repository.list_edges()

    def read_only_layout_snapshot(self, known_spots: list[ParkingSpot] | None = None):
        """Planta sempre desenhável, mesmo quando o SQLite não está disponível.

        Sem estados confiáveis, todas as vagas aparecem bloqueadas e somente
        para consulta. Os estados passados, quando conhecidos, são preservados.
        """
        known = {spot.code: spot for spot in (known_spots or [])}
        spots = []
        for spot in canonical_spots(SpotStatus.BLOCKED):
            previous = known.get(spot.code)
            spots.append(ParkingSpot(
                spot.code,
                previous.status if previous else SpotStatus.BLOCKED,
                spot.x, spot.y, spot.access_node,
            ))
        return spots, self.nodes(), [*build_seed_edges(), *spot_access_edges()]

    def _graph(self) -> RouteGraph:
        return RouteGraph(self.nodes(), self.repository.list_edges())

    def find_car_route(self, origin_node: str) -> RouteResult:
        code = self.active_car()
        if not code:
            raise ValueError("Você ainda não registrou onde estacionou o carro.")
        return self._graph().shortest_path(origin_node, f"S_{code}")

    def operator_search(self, status: SpotStatus | str | None, query: str = "") -> list[ParkingSpot]:
        if isinstance(status, str):
            status = SpotStatus(status) if status else None
        return self.repository.search_spots(status, query)
