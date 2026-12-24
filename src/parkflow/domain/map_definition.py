"""Definição canônica da planta do shopping e da rede de pedestres.

A geometria é independente da interface e do SQLite. A, B, C e D têm vinte
vagas cada; E e F são fileiras laterais com sete vagas cada (94 no total).
"""
from __future__ import annotations
from math import hypot
from .models import ParkingSpot, RouteEdge, RouteNode, SpotStatus

CANVAS_WIDTH = 1240
CANVAS_HEIGHT = 850
LAYOUT_VERSION = 10

# Eixos centrais dos corredores de circulação (unidades internas do desenho).
LANE_Y: tuple[float, ...] = (190.0, 280.0, 425.0, 575.0, 700.0)
SIDE_AISLE_X = {"E": 180.0, "F": 1060.0}
VERTICAL_CONNECTORS: tuple[float, ...] = (80.0, 1160.0)

# Quatro fileiras internas. A/D são horizontais e B/C formam uma ilha dupla,
# com vagas frente a frente e um corredor caminhável entre elas.
ROW_X: dict[str, tuple[float, ...]] = {
    "A": tuple(200.0 + i * 43.0 for i in range(20)),
    "B": tuple(295.0 + i * 33.0 for i in range(20)),
    "C": tuple(295.0 + i * 33.0 for i in range(20)),
    "D": tuple(200.0 + i * 43.0 for i in range(20)),
}
ROW_Y = {"A": 145.0, "B": 350.0, "C": 500.0, "D": 655.0}
ROW_ACCESS_Y = {"A": 190.0, "B": 425.0, "C": 425.0, "D": 700.0}

# Fileiras laterais com boxes verticais e ligações ao corredor lateral próximo.
SIDE_SPOT_Y: tuple[float, ...] = (230.0, 320.0, 375.0, 465.0, 525.0, 615.0, 660.0)
SIDE_SPOT_X = {"E": 125.0, "F": 1115.0}
# Os elevadores foram deslocados para os círculos azuis indicados pelo usuário.
# As arestas lógicas abaixo preservam o acesso pedonal aos elevadores sem
# desenhar pequenos segmentos de rua na planta.
ELEVATOR_X = {"OESTE": 230.0, "LESTE": 1010.0}
ELEVATOR_Y = 535.0
ROW_CODES = "ABCDEF"


def point_node_id(x: float, y: float) -> str:
    return f"P_{int(round(x))}_{int(round(y))}"


REFERENCE_NODES: dict[str, str] = {
    "ENTRADA_NORTE_OESTE": point_node_id(80, 190),
    "SAIDA_NORTE_LESTE": point_node_id(1160, 190),
    "ENTRADA_OESTE": point_node_id(80, 425),
    "ACESSO_LESTE": point_node_id(1160, 425),
    "ELEVADOR_OESTE": point_node_id(ELEVATOR_X["OESTE"], ELEVATOR_Y),
    "ELEVADOR_LESTE": point_node_id(ELEVATOR_X["LESTE"], ELEVATOR_Y),
    "SAIDA_SUL_OESTE": point_node_id(80, 700),
    "ENTRADA_SUL_LESTE": point_node_id(1160, 700),
}
REFERENCE_LABELS: dict[str, str] = {
    "ENTRADA_NORTE_OESTE": "Entrada do shopping — norte/oeste",
    "SAIDA_NORTE_LESTE": "Saída para o shopping — norte/leste",
    "ENTRADA_OESTE": "Entrada do shopping — oeste",
    "ACESSO_LESTE": "Acesso ao shopping — leste",
    "ELEVADOR_OESTE": "Elevador — oeste",
    "ELEVADOR_LESTE": "Elevador — leste",
    "SAIDA_SUL_OESTE": "Saída para o shopping — sul/oeste",
    "ENTRADA_SUL_LESTE": "Entrada do shopping — sul/leste",
}
_REFERENCE_LABELS_BY_NODE = {node: REFERENCE_LABELS[key] for key, node in REFERENCE_NODES.items()}
_REFERENCE_NODE_IDS = set(REFERENCE_NODES.values())


def lane_xs() -> tuple[float, ...]:
    xs = {float(x) for x in VERTICAL_CONNECTORS}
    xs.update(float(x) for x in SIDE_AISLE_X.values())
    for row in "ABCD":
        xs.update(ROW_X[row])
    return tuple(sorted(xs))


LANE_XS = lane_xs()
SIDE_PATH_Y: tuple[float, ...] = tuple(sorted({*LANE_Y, *SIDE_SPOT_Y, ELEVATOR_Y}))


def spot_definitions() -> list[tuple[str, int, int, float, float, str]]:
    """Tuplas (código, índice da fileira, índice, x, y, nó de acesso)."""
    result: list[tuple[str, int, int, float, float, str]] = []
    for row_index, prefix in enumerate("ABCD"):
        for index, x in enumerate(ROW_X[prefix]):
            result.append((f"{prefix}{index + 1:02d}", row_index, index,
                           x, ROW_Y[prefix], point_node_id(x, ROW_ACCESS_Y[prefix])))
    for row_index, prefix in ((4, "E"), (5, "F")):
        aisle_x = SIDE_AISLE_X[prefix]
        for index, y in enumerate(SIDE_SPOT_Y):
            result.append((f"{prefix}{index + 1:02d}", row_index, index,
                           SIDE_SPOT_X[prefix], y, point_node_id(aisle_x, y)))
    return result


SPOT_DEFINITIONS = tuple(spot_definitions())
EXPECTED_SPOT_CODES = tuple(item[0] for item in SPOT_DEFINITIONS)


def spot_size(code: str) -> tuple[float, float]:
    """Largura e altura do box: somente as ilhas centrais B/C são verticais.

    A/D (topo/base) e E/F (laterais) usam a mesma orientação horizontal.
    """
    if code.startswith(("B", "C")):
        return 28.0, 44.0
    return 38.0, 30.0


# Escala física adotada para estimar distâncias exibidas ao motorista.
# A planta é esquemática, não um levantamento topográfico. A largura útil
# transversal de uma vaga padrão é adotada como 2,50 m. No desenho, a menor
# dimensão das vagas B/C é 28 u e a das vagas horizontais A/D/E/F é 30 u;
# usamos a média (29 u) como referência única para manter uma escala coerente
# em toda a planta. A largura adotada de 2,50 m é uma referência de projeto
# dentro da faixa de 2,20 m a 2,70 m indicada para largura efetiva de vaga no
# Manual Brasileiro de Sinalização de Trânsito (CONTRAN, Volume IV).
REFERENCE_STALL_WIDTH_METERS = 2.50
REFERENCE_STALL_WIDTH_UNITS = (spot_size("B01")[0] + spot_size("E01")[1]) / 2.0
MAP_UNIT_TO_METERS = REFERENCE_STALL_WIDTH_METERS / REFERENCE_STALL_WIDTH_UNITS

def map_units_to_meters(distance_units: float) -> float:
    """Converte distância do grafo em metros estimados pela escala da planta.

    A precisão é aproximada, pois a geometria é uma planta acadêmica
    esquemática; o fator de escala é calibrado pela largura de vaga adotada.
    """
    return max(0.0, float(distance_units)) * MAP_UNIT_TO_METERS


def spot_geometry(row: int, index: int) -> tuple[float, float, str]:
    prefix = ROW_CODES[row]
    if prefix in "ABCD":
        x = ROW_X[prefix][index]
        return x, ROW_Y[prefix], point_node_id(x, ROW_ACCESS_Y[prefix])
    y = SIDE_SPOT_Y[index]
    return SIDE_SPOT_X[prefix], y, point_node_id(SIDE_AISLE_X[prefix], y)


def build_nodes() -> dict[str, RouteNode]:
    coordinates: set[tuple[float, float]] = {(x, y) for y in LANE_Y for x in LANE_XS}
    for x in SIDE_AISLE_X.values():
        coordinates.update((x, y) for y in SIDE_PATH_Y)
    coordinates.add((ELEVATOR_X["OESTE"], ELEVATOR_Y))
    coordinates.add((ELEVATOR_X["LESTE"], ELEVATOR_Y))
    nodes: dict[str, RouteNode] = {}
    for x, y in coordinates:
        node_id = point_node_id(x, y)
        nodes[node_id] = RouteNode(node_id, x, y,
                                   _REFERENCE_LABELS_BY_NODE.get(node_id, ""),
                                   node_id in _REFERENCE_NODE_IDS)
    for key, node_id in REFERENCE_NODES.items():
        if key.startswith("ELEVADOR"):
            x = ELEVATOR_X["OESTE" if key.endswith("OESTE") else "LESTE"]
            nodes[node_id] = RouteNode(node_id, x, ELEVATOR_Y,
                                       REFERENCE_LABELS[key], True)
    return nodes


def build_complete_nodes() -> dict[str, RouteNode]:
    nodes = build_nodes()
    for code, _row, _index, x, y, access_node in SPOT_DEFINITIONS:
        nodes[access_node] = nodes.get(access_node, RouteNode(access_node, x, y))
        nodes[f"S_{code}"] = RouteNode(f"S_{code}", x, y, f"Vaga {code}")
    return nodes


def build_seed_edges() -> list[RouteEdge]:
    """Rede de pedestres: corredores horizontais e conexões laterais."""
    edges: list[RouteEdge] = []
    for y in LANE_Y:
        for first_x, second_x in zip(LANE_XS, LANE_XS[1:]):
            edges.append(RouteEdge(
                f"H_{int(y)}_{int(first_x)}_{int(second_x)}",
                point_node_id(first_x, y), point_node_id(second_x, y),
                hypot(second_x - first_x, 0.0),
            ))
    for x in VERTICAL_CONNECTORS:
        for first_y, second_y in zip(LANE_Y, LANE_Y[1:]):
            edges.append(RouteEdge(
                f"V_{int(x)}_{int(first_y)}_{int(second_y)}",
                point_node_id(x, first_y), point_node_id(x, second_y),
                hypot(0.0, second_y - first_y),
            ))
    for x in SIDE_AISLE_X.values():
        for first_y, second_y in zip(SIDE_PATH_Y, SIDE_PATH_Y[1:]):
            edges.append(RouteEdge(
                f"SIDE_{int(x)}_{int(first_y)}_{int(second_y)}",
                point_node_id(x, first_y), point_node_id(x, second_y),
                hypot(0.0, second_y - first_y),
            ))

    # Conexões lógicas de pedestres entre os elevadores e os corredores
    # laterais existentes. Elas mantêm os elevadores alcançáveis pelo roteador,
    # mas não são desenhadas como ruas na planta: o usuário pediu que esses
    # pequenos acessos visuais fossem removidos.
    edges.extend([
        RouteEdge("ELEVATOR_WEST_ACCESS",
                  point_node_id(SIDE_AISLE_X["E"], ELEVATOR_Y),
                  point_node_id(ELEVATOR_X["OESTE"], ELEVATOR_Y), 50.0),
        RouteEdge("ELEVATOR_EAST_ACCESS",
                  point_node_id(SIDE_AISLE_X["F"], ELEVATOR_Y),
                  point_node_id(ELEVATOR_X["LESTE"], ELEVATOR_Y), 50.0),
    ])
    return edges


def spot_access_edges() -> list[RouteEdge]:
    nodes = build_nodes()
    edges: list[RouteEdge] = []
    for code, _row, _index, x, y, access_node in SPOT_DEFINITIONS:
        node = nodes[access_node]
        distance = hypot(x - node.x, y - node.y)
        edges.append(RouteEdge(f"S_{code}", access_node, f"S_{code}", max(distance, 1.0)))
    return edges


def canonical_spots(default_status: SpotStatus = SpotStatus.BLOCKED) -> list[ParkingSpot]:
    """Gera as 94 vagas de geometria oficial, sem depender do SQLite."""
    return [ParkingSpot(code, default_status, x, y, access_node)
            for code, _row, _idx, x, y, access_node in SPOT_DEFINITIONS]


def complete_display_spots(spots: list[ParkingSpot] | None,
                           fallback_status: SpotStatus = SpotStatus.BLOCKED) -> list[ParkingSpot]:
    """Combina estados existentes com geometria canônica e completa vagas ausentes."""
    incoming: dict[str, ParkingSpot] = {}
    for spot in spots or []:
        code = str(getattr(spot, "code", "")).strip().upper()
        if code:
            incoming[code] = spot
    result: list[ParkingSpot] = []
    for code, _row, _index, x, y, access_node in SPOT_DEFINITIONS:
        previous = incoming.get(code)
        status = fallback_status
        if previous is not None:
            raw = getattr(previous, "status", fallback_status)
            try:
                status = raw if isinstance(raw, SpotStatus) else SpotStatus(str(raw))
            except (ValueError, TypeError):
                status = SpotStatus.BLOCKED
        result.append(ParkingSpot(code, status, x, y, access_node))
    return result


def validate_layout_geometry() -> list[str]:
    """Verifica 94 códigos únicos, limites do canvas e ausência de colisões."""
    errors: list[str] = []
    if len(SPOT_DEFINITIONS) != 94:
        errors.append(f"Esperadas 94 vagas, encontradas {len(SPOT_DEFINITIONS)}")
    codes = [item[0] for item in SPOT_DEFINITIONS]
    if len(codes) != len(set(codes)):
        errors.append("Existem códigos de vagas duplicados")
    for code, _row, _index, x, y, _access in SPOT_DEFINITIONS:
        width, height = spot_size(code)
        if x - width / 2 < 0 or y - height / 2 < 0 or x + width / 2 > CANVAS_WIDTH or y + height / 2 > CANVAS_HEIGHT:
            errors.append(f"Vaga {code} está fora do canvas")
    # Verificação bidimensional entre todas as fileiras: impede que uma baia
    # lateral invada uma fileira horizontal mesmo quando os códigos diferem.
    rectangles = []
    for code, _row, _index, x, y, _access in SPOT_DEFINITIONS:
        width, height = spot_size(code)
        rectangles.append((code, x - width / 2, y - height / 2,
                           x + width / 2, y + height / 2))
    for index, first in enumerate(rectangles):
        for second in rectangles[index + 1:]:
            overlap_x = min(first[3], second[3]) - max(first[1], second[1])
            overlap_y = min(first[4], second[4]) - max(first[2], second[2])
            if overlap_x > 0.01 and overlap_y > 0.01:
                errors.append(f"Vagas {first[0]} e {second[0]} se sobrepõem")
    return errors
