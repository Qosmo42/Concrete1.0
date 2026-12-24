from pathlib import Path
import sqlite3
from parkflow.application.services import ParkingService
from parkflow.domain.models import SpotStatus
from parkflow.infrastructure.database import ParkingRepository


def make_service(tmp_path: Path):
    repo = ParkingRepository(tmp_path / "parkflow-test.db")
    return ParkingService(repo), repo


def test_repository_can_start_lazily_and_build_read_only_map_before_sqlite(tmp_path):
    from parkflow.domain.models import SpotStatus
    db_path = tmp_path / "lazy" / "parkflow.db"
    repo = ParkingRepository(db_path, initialize=False)
    service = ParkingService(repo)
    assert not db_path.exists()
    spots, nodes, edges = service.read_only_layout_snapshot()
    assert len(spots) == 94
    assert all(spot.status is SpotStatus.BLOCKED for spot in spots)
    assert len(nodes) > 0 and len(edges) > 0
    assert not db_path.exists()
    repo.initialize()
    assert db_path.exists()
    assert len(repo.list_spots()) == 94


def test_repository_connection_closes_after_context_manager(tmp_path):
    repo = ParkingRepository(tmp_path / "closed-connection.db")
    with repo._connection() as db:
        assert db.execute("SELECT 1").fetchone()[0] == 1
    try:
        db.execute("SELECT 1")
        assert False, "A conexão deveria estar fechada ao sair do bloco with"
    except sqlite3.ProgrammingError as exc:
        assert "closed database" in str(exc).casefold()


def test_seed_has_94_categoryless_spots_and_side_rows(tmp_path):
    service, repo = make_service(tmp_path)
    spots = service.spots()
    assert len(spots) == 94
    assert all(s.status is SpotStatus.FREE for s in spots)
    codes = {s.code for s in spots}
    assert "A01" in codes and "D20" in codes
    assert {f"E{i:02d}" for i in range(1, 8)}.issubset(codes)
    assert {f"F{i:02d}" for i in range(1, 8)}.issubset(codes)
    with repo.connect() as db:
        columns = {row["name"] for row in db.execute("PRAGMA table_info(spots)")}
        assert "category" not in columns
        edge_columns = {row["name"] for row in db.execute("PRAGMA table_info(route_edges)")}
    assert not ({"modes", "bidirectional", "directed_modes"} & edge_columns)


def test_active_car_persists_after_repository_reopen(tmp_path):
    db_path = tmp_path / "persist.db"
    service = ParkingService(ParkingRepository(db_path))
    service.register_car("A01")
    reopened = ParkingService(ParkingRepository(db_path))
    assert reopened.active_car() == "A01"
    assert reopened.spot("A01").status is SpotStatus.OCCUPIED


def test_end_parking_removes_active_record_and_releases_spot(tmp_path):
    service, _ = make_service(tmp_path)
    service.register_car("A01")
    released = service.end_parking()
    assert released == "A01"
    assert service.active_car() is None
    assert service.spot("A01").status is SpotStatus.FREE


def test_operator_change_persists_and_active_car_conflict_is_rejected(tmp_path):
    service, repo = make_service(tmp_path)
    service.change_spot_status("A01", SpotStatus.BLOCKED)
    assert ParkingService(ParkingRepository(repo.db_path)).spot("A01").status is SpotStatus.BLOCKED
    service.register_car("A02")
    try:
        service.change_spot_status("A02", SpotStatus.BLOCKED)
        assert False, "Não pode bloquear a vaga do veículo ativo"
    except ValueError as exc:
        assert "veículo registrado" in str(exc)


def test_seed_never_overwrites_existing_data(tmp_path):
    db_path = tmp_path / "no-reset.db"
    first = ParkingRepository(db_path)
    first.update_spot_status("A01", SpotStatus.BLOCKED)
    second = ParkingRepository(db_path)
    assert second.get_spot("A01").status is SpotStatus.BLOCKED
    assert len(second.list_spots()) == 94


def test_generated_pedestrian_graph_has_edges_and_no_operator_edge_management():
    from parkflow.domain.map_definition import build_seed_edges, spot_access_edges
    from parkflow.domain.routing import RouteGraph
    service_nodes = __import__("parkflow.domain.map_definition", fromlist=["build_complete_nodes"]).build_complete_nodes()
    edges = [*build_seed_edges(), *spot_access_edges()]
    assert len([edge for edge in edges if edge.edge_id.startswith("S_")]) == 94
    assert all(edge.source != edge.target and edge.distance > 0 for edge in edges)
    assert RouteGraph(service_nodes, edges).shortest_path("P_80_190", "S_A02").found
    assert not hasattr(ParkingService, "block_edge")


def test_blocked_destination_rejects_car_registration(tmp_path):
    service, _ = make_service(tmp_path)
    service.change_spot_status("A01", SpotStatus.BLOCKED)
    try:
        service.register_car("A01")
        assert False, "Vaga bloqueada não deve ser registrada como ocupada pelo motorista"
    except ValueError as exc:
        assert "vaga livre" in str(exc)
    assert service.active_car() is None
    assert service.spot("A01").status is SpotStatus.BLOCKED


def test_existing_data_is_preserved_even_if_seed_marker_is_missing(tmp_path):
    db_path = tmp_path / "preserve.db"
    repo = ParkingRepository(db_path)
    repo.update_spot_status("A01", SpotStatus.BLOCKED)
    with repo.connect() as db:
        db.execute("DELETE FROM app_meta WHERE key='seed_version'")
    repo = ParkingRepository(db_path)
    assert repo.get_spot("A01").status is SpotStatus.BLOCKED
    assert len(repo.list_spots()) == 94


def test_legacy_database_migrates_categories_away_and_keeps_active_car(tmp_path):
    db_path = tmp_path / "legacy.db"
    with sqlite3.connect(db_path) as db:
        db.executescript("""
          CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          CREATE TABLE spots (
            code TEXT PRIMARY KEY,
            category TEXT NOT NULL CHECK(category IN ('convencional','acessível','elétrica','motocicleta')),
            status TEXT NOT NULL CHECK(status IN ('livre','ocupada','reservada','bloqueada')),
            x REAL NOT NULL, y REAL NOT NULL, access_node TEXT NOT NULL,
            row_index INTEGER NOT NULL, spot_index INTEGER NOT NULL
          );
          CREATE TABLE route_edges (
            edge_id TEXT PRIMARY KEY, source TEXT NOT NULL, target TEXT NOT NULL,
            distance REAL NOT NULL CHECK(distance > 0), modes TEXT NOT NULL,
            bidirectional INTEGER NOT NULL, blocked INTEGER NOT NULL DEFAULT 0,
            directed_modes TEXT NOT NULL DEFAULT ''
          );
          CREATE TABLE active_parking (
            singleton INTEGER PRIMARY KEY CHECK(singleton=1),
            spot_code TEXT NOT NULL REFERENCES spots(code), started_at TEXT NOT NULL
          );
          INSERT INTO spots VALUES ('A01','convencional','ocupada',82,-37,'N_0_0',0,0);
          INSERT INTO spots VALUES ('A02','convencional','reservada',134,-37,'N_0_1',0,1);
          INSERT INTO route_edges VALUES ('H_0_0','N_0_0','N_0_1',52,'pedestre,veicular',0,1,'veicular');
          INSERT INTO route_edges VALUES ('V_ONLY','N_0_1','N_1_1',190,'veicular',1,0,'');
          INSERT INTO active_parking VALUES (1,'A01','2026-10-20T10:00:00+00:00');
        """)
    repo = ParkingRepository(db_path)
    assert repo.active_car_code() == "A01"
    assert repo.get_spot("A01").status is SpotStatus.OCCUPIED
    assert repo.get_spot("A02").status is SpotStatus.BLOCKED  # reservada legada não vira livre
    assert len(repo.list_spots()) == 94  # completa a planta sem apagar os dados existentes
    with repo.connect() as db:
        columns = {row["name"] for row in db.execute("PRAGMA table_info(spots)")}
        edge_columns = {row["name"] for row in db.execute("PRAGMA table_info(route_edges)")}
        vehicle_only = db.execute("SELECT 1 FROM route_edges WHERE edge_id='V_ONLY'").fetchone()
        fk_errors = db.execute("PRAGMA foreign_key_check").fetchall()
    assert "category" not in columns
    spots_sql = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='spots'").fetchone()[0]
    assert "reservada" not in spots_sql
    assert not ({"modes", "bidirectional", "directed_modes"} & edge_columns)
    assert vehicle_only is None  # a topologia antiga é substituída pela nova rede de pedestres
    assert repo.get_spot("E01") is not None and repo.get_spot("F07") is not None
    assert fk_errors == []


def test_operator_search_filters_by_status_and_code_only(tmp_path):
    service, _ = make_service(tmp_path)
    service.change_spot_status("A04", SpotStatus.BLOCKED)
    assert [s.code for s in service.operator_search(SpotStatus.BLOCKED, "A0")] == ["A04"]
    assert len(service.operator_search(None, "A01")) == 1


def test_operator_search_accepts_string_state_from_qt_combo(tmp_path):
    service, _ = make_service(tmp_path)
    service.change_spot_status("A03", "bloqueada")
    assert [s.code for s in service.operator_search("bloqueada", "A0")] == ["A03"]
    assert [s.code for s in service.operator_search("livre", "A")] == [f"A{i:02d}" for i in range(1, 3)] + [f"A{i:02d}" for i in range(4, 21)]


def test_origin_options_include_all_shopping_accesses_elevators_and_spots(tmp_path):
    service, _ = make_service(tmp_path)
    options = service.origin_options()
    ids = [node_id for node_id, _ in options]
    labels = [label for _, label in options]
    assert ids[:8] == [
        "P_80_190", "P_1160_190", "P_80_425", "P_1160_425",
        "P_230_535", "P_1010_535", "P_80_700", "P_1160_700",
    ]
    assert len(options) == 102
    assert any("Elevador" in label for label in labels)
    assert not any("Corredor" in label for label in labels)
    assert "S_A01" in ids and "Vaga A01" in labels
    assert "S_E01" in ids and "Vaga E01" in labels
    assert "S_F07" in ids and "Vaga F07" in labels


def test_legacy_reserved_status_is_removed_from_current_schema(tmp_path):
    db_path = tmp_path / "legacy-reserved.db"
    with sqlite3.connect(db_path) as db:
        db.executescript("""
          CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          CREATE TABLE spots (
            code TEXT PRIMARY KEY, status TEXT NOT NULL CHECK(status IN ('livre','ocupada','reservada','bloqueada')),
            x REAL NOT NULL, y REAL NOT NULL, access_node TEXT NOT NULL,
            row_index INTEGER NOT NULL, spot_index INTEGER NOT NULL
          );
          CREATE TABLE route_edges (
            edge_id TEXT PRIMARY KEY, source TEXT NOT NULL, target TEXT NOT NULL,
            distance REAL NOT NULL CHECK(distance > 0), blocked INTEGER NOT NULL DEFAULT 0
          );
          CREATE TABLE active_parking (
            singleton INTEGER PRIMARY KEY CHECK(singleton=1),
            spot_code TEXT NOT NULL REFERENCES spots(code), started_at TEXT NOT NULL
          );
          INSERT INTO spots VALUES ('A01','reservada',82,-37,'N_0_0',0,0);
          INSERT INTO active_parking VALUES (1,'A01','2026-10-20T10:00:00+00:00');
        """)
    repo = ParkingRepository(db_path)
    assert repo.get_spot("A01").status is SpotStatus.OCCUPIED
    assert repo.active_car_code() == "A01"
    with repo.connect() as db:
        sql = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='spots'").fetchone()[0]
        assert "reservada" not in sql
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []


def test_route_can_start_from_any_parking_spot(tmp_path):
    service, _ = make_service(tmp_path)
    service.register_car("B02")
    route = service.find_car_route("S_A01")
    assert route.found
    assert route.nodes[0] == "S_A01"
    assert route.nodes[-1] == "S_B02"
    assert route.distance > 0


def test_register_rejects_occupied_spot_without_creating_active_parking(tmp_path):
    service, _ = make_service(tmp_path)
    service.change_spot_status("A01", SpotStatus.OCCUPIED)
    try:
        service.register_car("A01")
        assert False, "Vaga ocupada não deve ser registrada como o carro atual"
    except ValueError as exc:
        assert "vaga livre" in str(exc)
    assert service.active_car() is None
    assert service.spot("A01").status is SpotStatus.OCCUPIED


def test_invalid_registration_does_not_replace_existing_active_car(tmp_path):
    service, _ = make_service(tmp_path)
    service.register_car("A01")
    service.change_spot_status("A02", SpotStatus.BLOCKED)
    try:
        service.register_car("A02")
        assert False, "Não deve substituir o estacionamento ativo"
    except ValueError as exc:
        assert "estacionamento ativo" in str(exc)
    assert service.active_car() == "A01"
    assert service.spot("A01").status is SpotStatus.OCCUPIED
    assert service.spot("A02").status is SpotStatus.BLOCKED


def test_new_layout_routes_all_spots_from_all_access_points(tmp_path):
    service, repo = make_service(tmp_path)
    spots = service.spots()
    nodes = service.nodes()
    edges = repo.list_edges()
    assert len(spots) == 94
    assert all(f"S_{spot.code}" in nodes for spot in spots)
    assert all(spot.access_node in nodes for spot in spots)
    assert len([edge for edge in edges if edge.edge_id.startswith("S_")]) == 94
    for origin_id, _label in service.references():
        for spot in spots:
            result = service._graph().shortest_path(origin_id, f"S_{spot.code}")
            assert result.found, f"Sem rota de {origin_id} até {spot.code}"
            assert result.nodes[0] == origin_id
            assert result.nodes[-1] == f"S_{spot.code}"


def test_layout_migration_preserves_spot_states_and_active_car(tmp_path):
    db_path = tmp_path / "layout-migration.db"
    service = ParkingService(ParkingRepository(db_path))
    service.change_spot_status("B10", SpotStatus.BLOCKED)
    service.register_car("A01")
    with service.repository.connect() as db:
        db.execute("UPDATE app_meta SET value='2' WHERE key='layout_version'")
        # Simula coordenadas antigas para garantir que a migração reposicione a vaga.
        db.execute("UPDATE spots SET x=82,y=128,access_node='N_0_0' WHERE code='A01'")
    migrated = ParkingService(ParkingRepository(db_path))
    assert len(migrated.spots()) == 94
    assert migrated.active_car() == "A01"
    assert migrated.spot("A01").status is SpotStatus.OCCUPIED
    assert migrated.spot("B10").status is SpotStatus.BLOCKED
    assert (migrated.spot("A01").x, migrated.spot("A01").y) == (200.0, 145.0)
    assert migrated.spot("E01") is not None and migrated.spot("F07") is not None
    assert migrated.find_car_route("P_80_190").nodes[-1] == "S_A01"


def test_v3_layout_migrates_to_corrected_v5_and_keeps_all_spots_visible_geometry(tmp_path):
    db_path = tmp_path / "layout-v3-to-v5.db"
    service = ParkingService(ParkingRepository(db_path))
    service.change_spot_status("C05", SpotStatus.BLOCKED)
    with service.repository.connect() as db:
        db.execute("UPDATE app_meta SET value='3' WHERE key='layout_version'")
        db.execute("UPDATE spots SET x=-500,y=-500 WHERE code='C05'")
    migrated = ParkingService(ParkingRepository(db_path))
    spots = migrated.spots()
    assert len(spots) == 94
    assert migrated.spot("C05").status is SpotStatus.BLOCKED
    assert (migrated.spot("C05").x, migrated.spot("C05").y) == (427.0, 500.0)
    assert all(0 <= spot.x <= 1240 and 0 <= spot.y <= 850 for spot in spots)
    for row in "ABCD":
        xs = sorted(spot.x for spot in spots if spot.code.startswith(row))
        assert len(xs) == 20
        minimum_spacing = 42.9 if row in "AD" else 32.9
        assert min(b-a for a, b in zip(xs, xs[1:])) >= minimum_spacing
    with migrated.repository.connect() as db:
        assert db.execute("SELECT value FROM app_meta WHERE key='layout_version'").fetchone()[0] == '10'


def test_v4_metadata_with_missing_spots_is_reconciled_to_all_94(tmp_path):
    db_path = tmp_path / "stale-v4-metadata.db"
    service, repo = make_service(tmp_path)
    # Use a different isolated path for a deliberately damaged old database.
    repo = ParkingRepository(db_path)
    service = ParkingService(repo)
    service.register_car("A01")
    service.change_spot_status("B10", SpotStatus.BLOCKED)
    with repo.connect() as db:
        db.execute("DELETE FROM spots WHERE code LIKE 'E%' OR code LIKE 'F%'")
        db.execute("UPDATE app_meta SET value='4' WHERE key='layout_version'")
    repaired = ParkingService(ParkingRepository(db_path))
    assert len(repaired.spots()) == 94
    assert repaired.spot("E01").status is SpotStatus.FREE
    assert repaired.spot("F07").status is SpotStatus.FREE
    assert repaired.spot("B10").status is SpotStatus.BLOCKED
    assert repaired.active_car() == "A01"
    with repaired.repository.connect() as db:
        assert db.execute("SELECT value FROM app_meta WHERE key='layout_version'").fetchone()[0] == '10'
    assert repaired.find_car_route("P_80_190").nodes[-1] == "S_A01"


def test_empty_spots_table_with_stale_layout_metadata_is_repopulated(tmp_path):
    db_path = tmp_path / "empty-spots-stale-layout.db"
    repo = ParkingRepository(db_path)
    with repo.connect() as db:
        db.execute("DELETE FROM active_parking")
        db.execute("DELETE FROM route_edges")
        db.execute("DELETE FROM spots")
        db.execute("UPDATE app_meta SET value='4' WHERE key='layout_version'")
        db.execute("UPDATE app_meta SET value='existing-preserved-v4' WHERE key='seed_version'")
    repaired = ParkingRepository(db_path)
    assert len(repaired.list_spots()) == 94
    assert repaired.get_spot("A01") is not None
    assert repaired.get_spot("F07") is not None
    assert len(repaired.list_edges()) > 94


def test_v6_repairs_legacy_unknown_status_and_populates_all_parking_boxes(tmp_path):
    db_path = tmp_path / "legacy-unknown-state.db"
    with sqlite3.connect(db_path) as db:
        db.executescript("""
          CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          INSERT INTO app_meta VALUES ('layout_version','5');
          INSERT INTO app_meta VALUES ('seed_version','5');
          CREATE TABLE spots (
            code TEXT PRIMARY KEY,
            status TEXT NOT NULL CHECK(status IN ('livre','ocupada','reservada','bloqueada','indisponivel')),
            x REAL NOT NULL, y REAL NOT NULL, access_node TEXT NOT NULL,
            row_index INTEGER NOT NULL, spot_index INTEGER NOT NULL
          );
          CREATE TABLE route_edges (
            edge_id TEXT PRIMARY KEY, source TEXT NOT NULL, target TEXT NOT NULL,
            distance REAL NOT NULL CHECK(distance > 0), blocked INTEGER NOT NULL DEFAULT 0
          );
          CREATE TABLE active_parking (
            singleton INTEGER PRIMARY KEY CHECK(singleton=1),
            spot_code TEXT NOT NULL REFERENCES spots(code), started_at TEXT NOT NULL
          );
          INSERT INTO spots VALUES ('A01','ocupada',0,0,'old-node',0,0);
          INSERT INTO spots VALUES ('B01','indisponivel',0,0,'old-node',1,0);
          INSERT INTO active_parking VALUES (1,'A01','2026-10-30T10:00:00+00:00');
        """)
    repo = ParkingRepository(db_path)
    assert len(repo.list_spots()) == 94
    assert repo.get_spot("A01").status is SpotStatus.OCCUPIED
    assert repo.get_spot("B01").status is SpotStatus.BLOCKED
    assert repo.active_car_code() == "A01"
    assert repo.get_spot("B01").x == 295.0
    with repo.connect() as db:
        fk_errors = db.execute("PRAGMA foreign_key_check").fetchall()
        layout_version = db.execute("SELECT value FROM app_meta WHERE key='layout_version'").fetchone()[0]
        spots_sql = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='spots'").fetchone()[0]
    assert fk_errors == []
    assert layout_version == "10"
    assert "indisponivel" not in spots_sql


def test_v6_repairs_missing_spots_even_when_version_marker_claims_current(tmp_path):
    db_path = tmp_path / "current-marker-but-incomplete.db"
    repo = ParkingRepository(db_path)
    repo.update_spot_status("D08", SpotStatus.BLOCKED)
    with repo.connect() as db:
        db.execute("DELETE FROM spots WHERE code='C12'")
        db.execute("DELETE FROM route_edges")
        db.execute("UPDATE app_meta SET value='6' WHERE key='layout_version'")
        db.execute("UPDATE app_meta SET value='6' WHERE key='seed_version'")
    repaired = ParkingRepository(db_path)
    spots = repaired.list_spots()
    assert len(spots) == 94
    assert repaired.get_spot("C12") is not None
    assert repaired.get_spot("D08").status is SpotStatus.BLOCKED
    assert len(repaired.list_edges()) > 94
    service = ParkingService(repaired)
    for spot in spots:
        route = service.find_car_route("P_80_190") if service.active_car() else service._graph().shortest_path("P_80_190", f"S_{spot.code}")
        assert route.found, f"Não há rota de entrada até {spot.code}"


def test_new_geometry_uses_parking_boxes_from_first_layout_pattern(tmp_path):
    service, _repo = make_service(tmp_path)
    spots = service.spots()
    by_row = {prefix: [spot for spot in spots if spot.code.startswith(prefix)] for prefix in "ABCDEF"}
    assert [len(by_row[prefix]) for prefix in "ABCDEF"] == [20, 20, 20, 20, 7, 7]
    # As fileiras horizontais são boxes individuais, cada um com coordenada
    # própria e acesso ao grafo; E/F ficam nas bordas laterais.
    assert len({(spot.x, spot.y) for spot in spots}) == 94
    assert all(spot.access_node.startswith("P_") for spot in spots)
    assert all(spot.x > 250 for spot in by_row["B"])
    assert all(spot.x > 250 for spot in by_row["C"])
    assert all(spot.x < 200 for spot in by_row["E"])
    assert all(spot.x > 1000 for spot in by_row["F"])


def test_route_edges_with_incomplete_legacy_schema_are_normalized_and_layout_is_seeded(tmp_path):
    db_path = tmp_path / "route-edges-legacy.db"
    with sqlite3.connect(db_path) as db:
        db.executescript("""
          CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          CREATE TABLE spots (
            code TEXT PRIMARY KEY, status TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL,
            access_node TEXT NOT NULL, row_index INTEGER NOT NULL, spot_index INTEGER NOT NULL
          );
          CREATE TABLE route_edges (
            edge_id TEXT PRIMARY KEY, source TEXT NOT NULL, target TEXT NOT NULL,
            distance REAL NOT NULL
          );
          CREATE TABLE active_parking (
            singleton INTEGER PRIMARY KEY CHECK(singleton=1),
            spot_code TEXT NOT NULL REFERENCES spots(code), started_at TEXT NOT NULL
          );
          INSERT INTO spots VALUES ('A01','ocupada',0,0,'legacy',0,0);
          INSERT INTO route_edges VALUES ('H_190_200_243','legacy-a','legacy-b',42);
          INSERT INTO active_parking VALUES (1,'A01','2026-10-29T10:00:00+00:00');
        """)
    repo = ParkingRepository(db_path)
    assert len(repo.list_spots()) == 94
    assert repo.active_car_code() == "A01"
    assert repo.get_spot("A01").status is SpotStatus.OCCUPIED
    with repo.connect() as db:
        columns = {row["name"] for row in db.execute("PRAGMA table_info(route_edges)")}
        fk_errors = db.execute("PRAGMA foreign_key_check").fetchall()
        assert db.execute("SELECT COUNT(*) FROM route_edges").fetchone()[0] > 300
    assert {"edge_id", "source", "target", "distance", "blocked"}.issubset(columns)
    assert fk_errors == []


def test_read_only_map_snapshot_always_contains_94_individual_spots(tmp_path):
    service, _repo = make_service(tmp_path)
    known_a01 = service.spot("A01")
    service.repository.db_path.rename(service.repository.db_path.with_suffix(".offline"))
    spots, nodes, edges = service.read_only_layout_snapshot([known_a01])
    assert len(spots) == 94
    assert len({spot.code for spot in spots}) == 94
    assert spots[0].code == "A01" and spots[0].status is SpotStatus.FREE
    assert all(spot.status is SpotStatus.BLOCKED for spot in spots[1:])
    assert all(f"S_{spot.code}" in nodes for spot in spots)
    assert len(edges) >= 300


def test_edge_schema_migration_forces_rebuild_even_when_ids_match_new_layout(tmp_path):
    db_path = tmp_path / "edge-schema-same-ids.db"
    repo = ParkingRepository(db_path)
    expected_edges = repo.list_edges()
    with repo.connect() as db:
        db.execute("DROP TABLE route_edges")
        db.execute("""CREATE TABLE route_edges (
            edge_id TEXT PRIMARY KEY, source TEXT NOT NULL, target TEXT NOT NULL,
            distance REAL NOT NULL
        )""")
        db.executemany(
            "INSERT INTO route_edges(edge_id,source,target,distance) VALUES(?,?,?,?)",
            [(edge.edge_id, "legacy-empty", "legacy-empty", 1.0) for edge in expected_edges],
        )
    migrated = ParkingRepository(db_path)
    edges = migrated.list_edges()
    assert len(edges) == len(expected_edges)
    assert all(edge.source != "legacy-empty" and edge.target != "legacy-empty" for edge in edges)
    assert all(edge.distance > 0 for edge in edges)


def test_visual_layout_builds_all_94_spots_without_database_rows():
    from parkflow.domain.map_definition import complete_display_spots, spot_definitions

    spots = complete_display_spots([])
    assert len(spots) == 94
    assert len({spot.code for spot in spots}) == 94
    assert {spot.code for spot in spots} == {definition[0] for definition in spot_definitions()}
    # Sem informação confiável do SQLite, nenhuma vaga é anunciada como livre.
    assert all(spot.status is SpotStatus.BLOCKED for spot in spots)
    assert all(spot.access_node for spot in spots)


def test_visual_layout_preserves_known_states_but_uses_canonical_positions():
    from parkflow.domain.map_definition import complete_display_spots, spot_definitions
    from parkflow.domain.models import ParkingSpot

    supplied = [
        ParkingSpot("A01", SpotStatus.OCCUPIED, -500, -500, "legacy-node"),
        ParkingSpot("B03", SpotStatus.FREE, -100, -100, "old-node"),
    ]
    spots = complete_display_spots(supplied)
    by_code = {spot.code: spot for spot in spots}
    canonical = {entry[0]: entry for entry in spot_definitions()}

    assert len(spots) == 94
    assert by_code["A01"].status is SpotStatus.OCCUPIED
    assert by_code["B03"].status is SpotStatus.FREE
    assert (by_code["A01"].x, by_code["A01"].y, by_code["A01"].access_node) == canonical["A01"][3:]
    assert all(spot.status is SpotStatus.BLOCKED for spot in spots if spot.code not in {"A01", "B03"})




def test_v9_database_migrates_to_v10_without_losing_car_or_spot_states(tmp_path):
    db_path = tmp_path / "v9-to-v10.db"
    repo = ParkingRepository(db_path)
    service = ParkingService(repo)
    service.register_car("A08")
    service.change_spot_status("C09", SpotStatus.BLOCKED)
    with repo.connect() as db:
        db.execute("UPDATE app_meta SET value='9' WHERE key='layout_version'")
        db.execute("UPDATE app_meta SET value='9' WHERE key='seed_version'")

    migrated = ParkingRepository(db_path)
    assert migrated.active_car_code() == "A08"
    assert migrated.get_spot("A08").status is SpotStatus.OCCUPIED
    assert migrated.get_spot("C09").status is SpotStatus.BLOCKED
    edges = migrated.list_edges()
    assert {"ELEVATOR_WEST_ACCESS", "ELEVATOR_EAST_ACCESS"}.issubset({e.edge_id for e in edges})
    with migrated.connect() as db:
        assert db.execute("SELECT value FROM app_meta WHERE key='layout_version'").fetchone()[0] == "10"
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
    service_after = ParkingService(migrated)
    assert service_after.find_car_route("P_230_535").nodes[-1] == "S_A08"
    assert service_after.find_car_route("P_1010_535").nodes[-1] == "S_A08"

def test_side_bays_are_horizontal_central_bays_vertical_and_elevators_moved():
    from parkflow.domain.map_definition import (
        ELEVATOR_X, ELEVATOR_Y, REFERENCE_NODES, build_complete_nodes,
        build_seed_edges, spot_access_edges, spot_size,
    )
    from parkflow.domain.routing import RouteGraph

    # Apenas as ilhas centrais B/C permanecem verticais.
    assert spot_size("B01") == (28.0, 44.0)
    assert spot_size("C20") == (28.0, 44.0)
    for code in ("A01", "D20", "E01", "E07", "F01", "F07"):
        assert spot_size(code) == (38.0, 30.0)

    assert REFERENCE_NODES["ELEVADOR_OESTE"] == "P_230_535"
    assert REFERENCE_NODES["ELEVADOR_LESTE"] == "P_1010_535"
    assert ELEVATOR_X == {"OESTE": 230.0, "LESTE": 1010.0}
    assert ELEVATOR_Y == 535.0

    nodes = build_complete_nodes()
    edges = [*build_seed_edges(), *spot_access_edges()]
    edge_ids = {edge.edge_id for edge in edges}
    assert "ELEVATOR_WEST_ACCESS" in edge_ids
    assert "ELEVATOR_EAST_ACCESS" in edge_ids
    graph = RouteGraph(nodes, edges)
    assert graph.shortest_path(REFERENCE_NODES["ELEVADOR_OESTE"], "S_A01").found
    assert graph.shortest_path(REFERENCE_NODES["ELEVADOR_LESTE"], "S_F07").found

def test_every_reference_and_every_spot_belongs_to_one_pedestrian_component():
    from collections import defaultdict, deque
    from parkflow.domain.map_definition import (
        EXPECTED_SPOT_CODES, REFERENCE_NODES, build_complete_nodes,
        build_seed_edges, spot_access_edges,
    )
    nodes = build_complete_nodes()
    edges = [*build_seed_edges(), *spot_access_edges()]
    adjacency = defaultdict(set)
    for edge in edges:
        if not edge.blocked:
            adjacency[edge.source].add(edge.target)
            adjacency[edge.target].add(edge.source)
    start = next(iter(REFERENCE_NODES.values()))
    visited = {start}
    queue = deque([start])
    while queue:
        current = queue.popleft()
        for neighbor in adjacency[current] - visited:
            visited.add(neighbor)
            queue.append(neighbor)
    expected_nodes = set(REFERENCE_NODES.values()) | {f"S_{code}" for code in EXPECTED_SPOT_CODES}
    assert expected_nodes.issubset(nodes)
    assert expected_nodes.issubset(visited)


def test_layout_migration_clears_old_manual_corridor_blocks(tmp_path):
    db_path = tmp_path / "legacy-edge-block.db"
    repo = ParkingRepository(db_path)
    edge = repo.list_edges()[0]
    with repo.connect() as db:
        db.execute("UPDATE route_edges SET blocked=1 WHERE edge_id=?", (edge.edge_id,))
        db.execute("UPDATE app_meta SET value='8' WHERE key='layout_version'")
    migrated = ParkingRepository(db_path)
    restored = {item.edge_id: item for item in migrated.list_edges()}
    assert restored[edge.edge_id].blocked is False
    assert migrated.integrity_check() == ["ok"]
