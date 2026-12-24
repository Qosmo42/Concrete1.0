from __future__ import annotations
from abc import ABC, abstractmethod
from collections import defaultdict
from heapq import heappop, heappush
from math import hypot
from typing import Iterable
from .models import RouteEdge, RouteNode, RouteResult
from .map_definition import LANE_Y, SIDE_AISLE_X, VERTICAL_CONNECTORS


class RouteNotFoundError(ValueError):
    """Lançada quando não existe caminho válido entre os nós informados."""


class RouteStrategy(ABC):
    """Strategy para intercambiar o testar algoritmos de caminho mínimo."""
    @abstractmethod
    def calculate(self, graph: "RouteGraph", start: str, goal: str) -> RouteResult:
        raise NotImplementedError


class AStarStrategy(RouteStrategy):
    def calculate(self, graph: "RouteGraph", start: str, goal: str) -> RouteResult:
        return graph._shortest_path(start, goal, use_heuristic=True)


class DijkstraStrategy(RouteStrategy):
    """Alternativa sem heurística, útil quando a geometria não oferece heurística admissível."""
    def calculate(self, graph: "RouteGraph", start: str, goal: str) -> RouteResult:
        return graph._shortest_path(start, goal, use_heuristic=False)


class RouteGraph:
    def __init__(self, nodes: dict[str, RouteNode], edges: Iterable[RouteEdge],
                 strategy: RouteStrategy | None = None):
        self.nodes = nodes
        self.edges = tuple(edges)
        self.strategy = strategy or AStarStrategy()

    def shortest_path(self, start: str, goal: str) -> RouteResult:
        return self.strategy.calculate(self, start, goal)

    def _shortest_path(self, start: str, goal: str, use_heuristic: bool) -> RouteResult:
        if start not in self.nodes:
            raise RouteNotFoundError(f"O ponto inicial '{start}' não está conectado à planta.")
        if goal not in self.nodes:
            raise RouteNotFoundError(f"O destino '{goal}' não está conectado à planta.")
        if start == goal:
            return RouteResult((start,), 0.0, ("Você já está na vaga registrada.",), ())
        adjacency: dict[str, list[tuple[str, float, str]]] = defaultdict(list)
        for edge in self.edges:
            if edge.blocked:
                continue
            # A rede de navegação do ParkFlow é exclusivamente de pedestres;
            # cada conexão transitável pode ser percorrida nos dois sentidos.
            adjacency[edge.source].append((edge.target, edge.distance, edge.edge_id))
            adjacency[edge.target].append((edge.source, edge.distance, edge.edge_id))

        # A* usa distância euclidiana. Todas as arestas geométricas têm custo >= deslocamento direto.
        frontier: list[tuple[float, float, str]] = []
        initial_priority = self._heuristic(start, goal) if use_heuristic else 0.0
        heappush(frontier, (initial_priority, 0.0, start))
        came_from: dict[str, tuple[str, str]] = {}
        cost_so_far = {start: 0.0}
        while frontier:
            _, cost, current = heappop(frontier)
            if current == goal:
                break
            if cost > cost_so_far.get(current, float("inf")):
                continue
            for neighbor, distance, edge_id in adjacency.get(current, []):
                new_cost = cost + distance
                if new_cost < cost_so_far.get(neighbor, float("inf")):
                    cost_so_far[neighbor] = new_cost
                    came_from[neighbor] = (current, edge_id)
                    heuristic = self._heuristic(neighbor, goal) if use_heuristic else 0.0
                    heappush(frontier, (new_cost + heuristic, new_cost, neighbor))
        if goal not in cost_so_far:
            raise RouteNotFoundError("Não existe rota disponível. Escolha outra entrada/saída ou vaga, ou peça suporte técnico para revisar a rede de caminhos.")
        path = [goal]
        while path[-1] != start:
            path.append(came_from[path[-1]][0])
        path.reverse()
        instructions, instruction_targets = self._instructions(path)
        return RouteResult(
            tuple(path), cost_so_far[goal], tuple(instructions), tuple(instruction_targets)
        )

    def _heuristic(self, a: str, b: str) -> float:
        na, nb = self.nodes[a], self.nodes[b]
        return hypot(na.x - nb.x, na.y - nb.y)

    def _instructions(self, path: list[str]) -> tuple[list[str], list[int]]:
        """Gera orientações agrupadas e o nó final de cada orientação.

        O grafo pode conter vários nós intermediários no mesmo corredor. Esses
        nós são detalhes internos do roteamento e não devem virar instruções
        individuais para o motorista. A lista só ganha uma nova etapa quando
        a direção muda ou quando o destino é alcançado.
        """
        if len(path) == 1:
            return (["Você já está na vaga registrada."], [])

        first = self.nodes[path[0]]
        result = [f"Comece em {first.label or 'sua posição inicial' }."]
        instruction_targets: list[int] = []
        runs = self._straight_runs(path)

        for index, (start_index, end_index, direction) in enumerate(runs):
            start_node = self.nodes[path[start_index]]
            end_node = self.nodes[path[end_index]]
            if index == 0:
                prefix = "Siga reto"
            else:
                previous_direction = runs[index - 1][2]
                turn = self._turn_instruction(previous_direction, direction)
                prefix = f"{turn} e siga reto" if turn else "Continue reto"

            if end_node.node_id.startswith("S_"):
                code = end_node.node_id[2:]
                result.append(f"{prefix} até chegar à vaga {code}.")
            else:
                corridor = self._segment_corridor(start_node, end_node, direction)
                endpoint = self._segment_endpoint(end_node, direction)
                result.append(f"{prefix} {corridor} {endpoint}.")
            # O destino do marcador é exatamente o fim deste segmento agrupado.
            instruction_targets.append(end_index)

        return result, instruction_targets

    @staticmethod
    def _unit_direction(first: RouteNode, second: RouteNode) -> tuple[float, float]:
        dx = second.x - first.x
        dy = second.y - first.y
        length = hypot(dx, dy)
        if length <= 1e-9:
            return (0.0, 0.0)
        return (round(dx / length, 3), round(dy / length, 3))

    def _straight_runs(
        self, path: list[str]
    ) -> list[tuple[int, int, tuple[float, float]]]:
        """Agrupa arestas consecutivas com o mesmo sentido de deslocamento."""
        if len(path) < 2:
            return []
        first = self.nodes[path[0]]
        second = self.nodes[path[1]]
        current_direction = self._unit_direction(first, second)
        run_start = 0
        runs: list[tuple[int, int, tuple[float, float]]] = []

        for edge_index in range(1, len(path) - 1):
            previous = self.nodes[path[edge_index]]
            following = self.nodes[path[edge_index + 1]]
            direction = self._unit_direction(previous, following)
            if direction != current_direction:
                runs.append((run_start, edge_index, current_direction))
                run_start = edge_index
                current_direction = direction

        runs.append((run_start, len(path) - 1, current_direction))
        return runs

    @staticmethod
    def _turn_instruction(
        previous: tuple[float, float], current: tuple[float, float]
    ) -> str:
        """Traduz a mudança de vetor para direita/esquerda em coordenadas Qt.

        No mapa, o eixo Y cresce para baixo. Por isso, o produto vetorial
        positivo corresponde a uma curva à direita na perspectiva do pedestre.
        """
        cross = previous[0] * current[1] - previous[1] * current[0]
        dot = previous[0] * current[0] + previous[1] * current[1]
        if cross > 1e-6:
            return "Vire à direita"
        if cross < -1e-6:
            return "Vire à esquerda"
        if dot < 0:
            return "Faça o retorno"
        return ""

    @staticmethod
    def _segment_corridor(
        start: RouteNode, end: RouteNode, direction: tuple[float, float]
    ) -> str:
        """Identifica o corredor ou passagem sem expor cada nó técnico."""
        if abs(direction[0]) >= abs(direction[1]):
            middle_y = (start.y + end.y) / 2
            corridor_index, _ = min(
                enumerate(LANE_Y, start=1),
                key=lambda item: abs(item[1] - middle_y),
            )
            return f"pelo Corredor {corridor_index}"

        middle_x = (start.x + end.x) / 2
        west_x = SIDE_AISLE_X["E"]
        east_x = SIDE_AISLE_X["F"]
        if abs(middle_x - west_x) <= 1:
            return "pela passagem lateral oeste"
        if abs(middle_x - east_x) <= 1:
            return "pela passagem lateral leste"
        west_edge, east_edge = VERTICAL_CONNECTORS
        if abs(middle_x - west_edge) <= 1:
            return "pelo acesso lateral oeste"
        if abs(middle_x - east_edge) <= 1:
            return "pelo acesso lateral leste"
        return "pela travessa de acesso às vagas"

    @staticmethod
    def _segment_endpoint(end: RouteNode, direction: tuple[float, float]) -> str:
        """Diz onde termina o segmento reto em linguagem de orientação."""
        if abs(direction[0]) >= abs(direction[1]):
            return "até a próxima interseção"

        corridor_index, _ = min(
            enumerate(LANE_Y, start=1),
            key=lambda item: abs(item[1] - end.y),
        )
        if min(abs(value - end.y) for value in LANE_Y) <= 1:
            return f"até alcançar o Corredor {corridor_index}"
        return "até a próxima conexão"
