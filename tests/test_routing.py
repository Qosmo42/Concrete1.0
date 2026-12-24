import pytest
from parkflow.domain.models import RouteEdge, RouteNode
from parkflow.domain.routing import DijkstraStrategy, RouteGraph, RouteNotFoundError


def node(name, x, y=0):
    return RouteNode(name, x, y, name)


def test_astar_finds_expected_shortest_path():
    nodes = {"A": node("A", 0), "B": node("B", 1), "C": node("C", 2), "D": node("D", 1, 1)}
    edges = [
        RouteEdge("AB", "A", "B", 1),
        RouteEdge("BC", "B", "C", 1),
        RouteEdge("AD", "A", "D", 3),
        RouteEdge("DC", "D", "C", 3),
    ]
    result = RouteGraph(nodes, edges).shortest_path("A", "C")
    assert result.nodes == ("A", "B", "C")
    assert result.distance == 2


def test_disconnected_graph_reports_no_route():
    graph = RouteGraph({"A": node("A", 0), "B": node("B", 1)}, [])
    try:
        graph.shortest_path("A", "B")
        assert False, "Deveria lançar RouteNotFoundError"
    except RouteNotFoundError as exc:
        assert "Não existe rota" in str(exc)


def test_blocked_edge_is_avoided_when_alternative_exists():
    nodes = {"A": node("A", 0), "B": node("B", 1), "C": node("C", 2), "D": node("D", 1, 1)}
    edges = [
        RouteEdge("AB", "A", "B", 1, blocked=True),
        RouteEdge("BC", "B", "C", 1),
        RouteEdge("AD", "A", "D", 1.5),
        RouteEdge("DC", "D", "C", 1.5),
    ]
    result = RouteGraph(nodes, edges).shortest_path("A", "C")
    assert result.nodes == ("A", "D", "C")
    assert result.distance == 3


def test_pedestrian_path_is_available_in_both_directions():
    nodes = {"A": node("A", 0), "B": node("B", 10)}
    edge = RouteEdge("CORREDOR", "A", "B", 10)
    graph = RouteGraph(nodes, [edge])
    assert graph.shortest_path("A", "B").distance == 10
    assert graph.shortest_path("B", "A").distance == 10


def test_dijkstra_strategy_can_be_substituted():
    nodes = {"A": node("A", 0), "B": node("B", 1), "C": node("C", 2), "D": node("D", 1, 1)}
    edges = [
        RouteEdge("AB", "A", "B", 1),
        RouteEdge("BC", "B", "C", 1),
        RouteEdge("AD", "A", "D", 3),
        RouteEdge("DC", "D", "C", 3),
    ]
    result = RouteGraph(nodes, edges, strategy=DijkstraStrategy()).shortest_path("A", "C")
    assert result.nodes == ("A", "B", "C")
    assert result.distance == 2


def test_real_parking_layout_has_no_overlaps_and_all_origins_reach_car_spots():
    from parkflow.domain.map_definition import (
        EXPECTED_SPOT_CODES, REFERENCE_NODES, build_complete_nodes,
        build_seed_edges, spot_access_edges, validate_layout_geometry,
    )
    assert validate_layout_geometry() == []
    graph = RouteGraph(build_complete_nodes(), [*build_seed_edges(), *spot_access_edges()])
    origins = [*REFERENCE_NODES.values(), *(f"S_{code}" for code in EXPECTED_SPOT_CODES)]
    # Cada opção de origem é testada com um destino de carro; a conectividade
    # global já garante que todos os demais destinos pertencem à mesma malha.
    for origin in origins:
        result = graph.shortest_path(origin, "S_A01")
        assert result.found and result.distance >= 0
    for code in EXPECTED_SPOT_CODES:
        result = graph.shortest_path(REFERENCE_NODES["ENTRADA_NORTE_OESTE"], f"S_{code}")
        assert result.found and result.distance > 0


def test_instructions_compress_many_straight_edges_into_one_step():
    """Nós intermediários no mesmo corredor não viram instruções repetidas."""
    nodes = {
        "START": RouteNode("START", 80, 190, "Entrada principal", True),
        "P1": RouteNode("P1", 120, 190, "Ponto técnico 1"),
        "P2": RouteNode("P2", 180, 190, "Ponto técnico 2"),
        "P3": RouteNode("P3", 250, 190, "Ponto técnico 3"),
        "S_A01": RouteNode("S_A01", 300, 190, "Vaga A01"),
    }
    edges = [
        RouteEdge("E1", "START", "P1", 40),
        RouteEdge("E2", "P1", "P2", 60),
        RouteEdge("E3", "P2", "P3", 70),
        RouteEdge("E4", "P3", "S_A01", 50),
    ]
    result = RouteGraph(nodes, edges).shortest_path("START", "S_A01")

    assert result.instructions == (
        "Comece em Entrada principal.",
        "Siga reto até chegar à vaga A01.",
    )
    assert not any("Ponto técnico" in item or "ponto (" in item for item in result.instructions)


def test_instructions_report_only_real_turns_and_final_parking_spot():
    nodes = {
        "START": RouteNode("START", 80, 190, "Entrada norte/oeste", True),
        "A": RouteNode("A", 180, 190),
        "B": RouteNode("B", 180, 280),
        "C": RouteNode("C", 1060, 280),
        "D": RouteNode("D", 1060, 425),
        "S_B18": RouteNode("S_B18", 1060, 500, "Vaga B18"),
    }
    edges = [
        RouteEdge("E1", "START", "A", 100),
        RouteEdge("E2", "A", "B", 90),
        RouteEdge("E3", "B", "C", 880),
        RouteEdge("E4", "C", "D", 145),
        RouteEdge("E5", "D", "S_B18", 75),
    ]
    result = RouteGraph(nodes, edges).shortest_path("START", "S_B18")

    instructions = result.instructions
    assert instructions[0] == "Comece em Entrada norte/oeste."
    assert any(item.startswith("Vire à direita") for item in instructions)
    assert any(item.startswith("Vire à esquerda") for item in instructions)
    assert instructions[-1].endswith("até chegar à vaga B18.")
    assert len(instructions) == 5  # início + quatro segmentos retos
    assert all("ponto (" not in item for item in instructions)


def test_real_layout_instructions_do_not_enumerate_every_graph_node():
    from parkflow.domain.map_definition import (
        EXPECTED_SPOT_CODES, REFERENCE_NODES, build_complete_nodes,
        build_seed_edges, spot_access_edges,
    )

    graph = RouteGraph(build_complete_nodes(), [*build_seed_edges(), *spot_access_edges()])
    result = graph.shortest_path(REFERENCE_NODES["ENTRADA_NORTE_OESTE"], "S_B18")
    # A rede pode ter dezenas de nós internos, mas a orientação deve ser curta.
    assert len(result.instructions) <= 10
    assert all("ponto (" not in item for item in result.instructions)
    assert any("vaga B18" in item for item in result.instructions)


def test_route_instruction_targets_align_marker_with_each_complete_instruction():
    nodes = {
        "START": RouteNode("START", 0, 0, "Entrada", True),
        "A": RouteNode("A", 10, 0),
        "B": RouteNode("B", 20, 0),
        "C": RouteNode("C", 20, 10),
        "D": RouteNode("D", 20, 20),
        "S_A01": RouteNode("S_A01", 30, 20, "Vaga A01"),
    }
    edges = [
        RouteEdge("E1", "START", "A", 10),
        RouteEdge("E2", "A", "B", 10),
        RouteEdge("E3", "B", "C", 10),
        RouteEdge("E4", "C", "D", 10),
        RouteEdge("E5", "D", "S_A01", 10),
    ]
    result = RouteGraph(nodes, edges).shortest_path("START", "S_A01")

    # 5 arestas internas viram 3 instruções de deslocamento: Leste, Sul, Leste.
    assert result.instructions[0] == "Comece em Entrada."
    assert result.step_count == 3
    assert result.instruction_targets == (2, 4, 5)
    assert result.marker_node_index(0) == 0
    assert result.marker_node_index(1) == 2
    assert result.marker_node_index(2) == 4
    assert result.marker_node_index(3) == 5
    assert result.marker_node_index(99) == 5


def test_route_already_at_destination_has_no_movement_steps():
    node = RouteNode("S_A01", 10, 10, "Vaga A01")
    result = RouteGraph({"S_A01": node}, []).shortest_path("S_A01", "S_A01")
    assert result.step_count == 0
    assert result.marker_node_index(0) == 0
    assert result.instructions == ("Você já está na vaga registrada.",)


def test_reference_parking_stall_width_calibrates_map_distance_to_meters():
    from parkflow.domain.map_definition import (
        MAP_UNIT_TO_METERS, REFERENCE_STALL_WIDTH_METERS,
        REFERENCE_STALL_WIDTH_UNITS, map_units_to_meters,
    )
    assert REFERENCE_STALL_WIDTH_METERS == 2.5
    assert REFERENCE_STALL_WIDTH_UNITS == 29.0
    assert MAP_UNIT_TO_METERS == pytest.approx(2.5 / 29.0)
    assert map_units_to_meters(29.0) == pytest.approx(2.5)
    assert map_units_to_meters(0) == 0
    assert map_units_to_meters(-10) == 0


def test_real_parking_route_targets_end_on_each_instruction_and_finish_at_destination():
    from parkflow.domain.map_definition import (
        REFERENCE_NODES, build_complete_nodes, build_seed_edges, spot_access_edges,
    )
    graph = RouteGraph(build_complete_nodes(), [*build_seed_edges(), *spot_access_edges()])
    route = graph.shortest_path(REFERENCE_NODES["ENTRADA_NORTE_OESTE"], "S_B18")
    assert route.step_count == len(route.instructions) - 1
    assert tuple(sorted(route.instruction_targets)) == route.instruction_targets
    assert route.marker_node_index(route.step_count) == len(route.nodes) - 1
    assert route.nodes[route.marker_node_index(route.step_count)] == "S_B18"
    assert all(0 < target < len(route.nodes) for target in route.instruction_targets)
