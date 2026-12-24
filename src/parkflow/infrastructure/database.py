"""SQLite local, migração idempotente e persistência do estacionamento."""
from __future__ import annotations

import os
import sqlite3
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from parkflow.domain.map_definition import (
    LAYOUT_VERSION, SPOT_DEFINITIONS, EXPECTED_SPOT_CODES,
    build_seed_edges, spot_access_edges,
)
from parkflow.domain.models import ParkingSpot, RouteEdge, SpotStatus


def user_data_dir() -> Path:
    if sys.platform == "win32":
        root = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData/Local"))
    elif sys.platform == "darwin":
        root = Path.home() / "Library/Application Support"
    else:
        root = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local/share"))
    return root / "ParkFlow"


class ParkingRepository:
    """Repository: toda operação SQL do ParkFlow fica isolada nesta classe."""

    def __init__(self, db_path: str | Path | None = None, *, initialize: bool = True):
        self.db_path = Path(db_path) if db_path else user_data_dir() / "parkflow.db"
        # A UI pode ser construída em modo somente consulta antes de abrir o
        # SQLite. A inicialização padrão continua automática nos serviços/testes.
        if initialize:
            self.initialize()

    def connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(self.db_path, timeout=15)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA busy_timeout=15000")
        return db

    @contextmanager
    def _connection(self):
        """Abre uma conexão transacional e sempre fecha o arquivo ao terminar.

        O context manager nativo de sqlite3 não fecha a conexão; ele apenas
        confirma/desfaz a transação. O fechamento explícito evita manter o
        arquivo .db bloqueado no Windows após operações do repositório.
        """
        db = self.connect()
        try:
            with db:
                yield db
        finally:
            db.close()

    @staticmethod
    def _table_exists(db: sqlite3.Connection, name: str) -> bool:
        return db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)
        ).fetchone() is not None

    @staticmethod
    def _columns(db: sqlite3.Connection, table: str) -> set[str]:
        if not ParkingRepository._table_exists(db, table):
            return set()
        return {str(row["name"]) for row in db.execute(f"PRAGMA table_info({table})")}

    @staticmethod
    def _safe_status(value: Any) -> SpotStatus:
        text = str(value or "").strip().casefold()
        if text == SpotStatus.FREE.value:
            return SpotStatus.FREE
        if text == SpotStatus.OCCUPIED.value:
            return SpotStatus.OCCUPIED
        # Reservada e qualquer valor legado/desconhecido jamais viram livres.
        return SpotStatus.BLOCKED

    def initialize(self) -> None:
        """Cria/migra o banco e reconcilia a geometria canônica em transação.

        A planta tem uma fonte única (spot_definitions). Migrações preservam
        estados válidos e o carro ativo, mas sempre substituem coordenadas e
        arestas antigas por coordenadas e caminhos da planta atual.
        """
        with self._connection() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("PRAGMA foreign_keys=OFF")
            db.execute("BEGIN IMMEDIATE")
            try:
                db.execute("CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
                old_spots = self._read_old_spots(db)
                active_code, active_started = self._read_old_active(db)
                # A gestão administrativa de trechos foi removida. Na migração
                # para o layout v10, caminhos da topologia nova iniciam transitáveis;
                # bloqueios manuais da topologia anterior não são reaplicados.
                blocked_edges: dict[str, bool] = {}

                layout_meta = db.execute(
                    "SELECT value FROM app_meta WHERE key='layout_version'"
                ).fetchone()
                version_matches = bool(layout_meta and str(layout_meta["value"]) == str(LAYOUT_VERSION))
                expected_spot_cols = {
                    "code", "status", "x", "y", "access_node", "row_index", "spot_index"
                }
                expected_edge_cols = {"edge_id", "source", "target", "distance", "blocked"}
                expected_active_cols = {"singleton", "spot_code", "started_at"}
                current_schema = (
                    self._columns(db, "spots") == expected_spot_cols
                    and self._columns(db, "route_edges") == expected_edge_cols
                    and self._columns(db, "active_parking") == expected_active_cols
                )
                expected_edge_ids = {e.edge_id for e in self._expected_edges()}
                current_edge_ids = set()
                if self._table_exists(db, "route_edges") and "edge_id" in self._columns(db, "route_edges"):
                    current_edge_ids = {r["edge_id"] for r in db.execute("SELECT edge_id FROM route_edges")}
                expected_by_code = {item[0]: item for item in SPOT_DEFINITIONS}
                geometry_matches = set(old_spots) == set(EXPECTED_SPOT_CODES)
                if geometry_matches:
                    for code, row in old_spots.items():
                        definition = expected_by_code.get(code)
                        if not definition:
                            geometry_matches = False
                            break
                        _code, row_index, spot_index, x, y, access_node = definition
                        try:
                            if (abs(float(row.get("x", x)) - x) > 0.01
                                    or abs(float(row.get("y", y)) - y) > 0.01
                                    or str(row.get("access_node", access_node)) != access_node
                                    or int(row.get("row_index", row_index)) != row_index
                                    or int(row.get("spot_index", spot_index)) != spot_index):
                                geometry_matches = False
                                break
                        except (TypeError, ValueError):
                            geometry_matches = False
                            break

                needs_rebuild = (
                    not version_matches or not current_schema or not geometry_matches
                    or current_edge_ids != expected_edge_ids
                )
                if needs_rebuild:
                    self._rebuild_current_schema(db, old_spots, active_code, active_started, blocked_edges)
                else:
                    self._reconcile_current_layout(db, active_code, blocked_edges)

                db.execute("INSERT OR REPLACE INTO app_meta(key,value) VALUES('layout_version',?)",
                           (str(LAYOUT_VERSION),))
                db.execute("INSERT OR REPLACE INTO app_meta(key,value) VALUES('seed_version',?)",
                           (str(LAYOUT_VERSION),))
                db.execute("INSERT OR REPLACE INTO app_meta(key,value) VALUES('schema_version','3')")
                db.commit()
            except Exception:
                db.rollback()
                raise
            finally:
                db.execute("PRAGMA foreign_keys=ON")

    def _read_old_spots(self, db: sqlite3.Connection) -> dict[str, dict[str, Any]]:
        columns = self._columns(db, "spots")
        if "code" not in columns:
            return {}
        rows = db.execute("SELECT * FROM spots").fetchall()
        result: dict[str, dict[str, Any]] = {}
        for row in rows:
            code = str(row["code"] or "").strip().upper()
            if code:
                result[code] = dict(row)
        return result

    def _read_old_active(self, db: sqlite3.Connection) -> tuple[str | None, str | None]:
        columns = self._columns(db, "active_parking")
        if not {"spot_code", "started_at"}.issubset(columns):
            return None, None
        row = db.execute(
            "SELECT spot_code,started_at FROM active_parking WHERE singleton=1 LIMIT 1"
        ).fetchone()
        if not row:
            return None, None
        return str(row["spot_code"]).strip().upper(), str(row["started_at"])

    def _read_old_blocked_edges(self, db: sqlite3.Connection) -> dict[str, bool]:
        columns = self._columns(db, "route_edges")
        if not {"edge_id", "blocked"}.issubset(columns):
            return {}
        return {str(row["edge_id"]): bool(row["blocked"])
                for row in db.execute("SELECT edge_id,blocked FROM route_edges")}

    @staticmethod
    def _create_current_tables(db: sqlite3.Connection) -> None:
        db.execute("""CREATE TABLE spots (
            code TEXT PRIMARY KEY,
            status TEXT NOT NULL CHECK(status IN ('livre','ocupada','bloqueada')),
            x REAL NOT NULL, y REAL NOT NULL, access_node TEXT NOT NULL,
            row_index INTEGER NOT NULL, spot_index INTEGER NOT NULL
        )""")
        db.execute("""CREATE TABLE route_edges (
            edge_id TEXT PRIMARY KEY,
            source TEXT NOT NULL, target TEXT NOT NULL,
            distance REAL NOT NULL CHECK(distance > 0),
            blocked INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0,1))
        )""")
        db.execute("""CREATE TABLE active_parking (
            singleton INTEGER PRIMARY KEY CHECK(singleton=1),
            spot_code TEXT NOT NULL REFERENCES spots(code),
            started_at TEXT NOT NULL
        )""")

    @staticmethod
    def _expected_edges() -> list[RouteEdge]:
        return [*build_seed_edges(), *spot_access_edges()]

    def _rebuild_current_schema(
        self,
        db: sqlite3.Connection,
        old_spots: dict[str, dict[str, Any]],
        active_code: str | None,
        active_started: str | None,
        blocked_edges: dict[str, bool],
    ) -> None:
        # As FKs ficam desligadas apenas dentro desta transação de reconstrução.
        db.execute("DROP TABLE IF EXISTS active_parking")
        db.execute("DROP TABLE IF EXISTS route_edges")
        db.execute("DROP TABLE IF EXISTS spots")
        self._create_current_tables(db)
        valid_codes = set(EXPECTED_SPOT_CODES)
        if active_code not in valid_codes:
            active_code = None
        for code, row_index, spot_index, x, y, access_node in SPOT_DEFINITIONS:
            previous = old_spots.get(code, {})
            status = self._safe_status(previous.get("status", SpotStatus.FREE.value))
            if active_code == code:
                status = SpotStatus.OCCUPIED
            db.execute(
                "INSERT INTO spots(code,status,x,y,access_node,row_index,spot_index) VALUES(?,?,?,?,?,?,?)",
                (code, status.value, x, y, access_node, row_index, spot_index),
            )
        for edge in self._expected_edges():
            db.execute(
                "INSERT INTO route_edges(edge_id,source,target,distance,blocked) VALUES(?,?,?,?,?)",
                (edge.edge_id, edge.source, edge.target, edge.distance,
                 int(blocked_edges.get(edge.edge_id, False))),
            )
        if active_code:
            db.execute(
                "INSERT INTO active_parking(singleton,spot_code,started_at) VALUES(1,?,?)",
                (active_code, active_started or datetime.now(timezone.utc).isoformat(timespec="seconds")),
            )

    def _reconcile_current_layout(
        self,
        db: sqlite3.Connection,
        active_code: str | None,
        blocked_edges: dict[str, bool],
    ) -> None:
        existing = {
            row["code"]: row for row in db.execute("SELECT code,status FROM spots")
        }
        valid_codes = set(EXPECTED_SPOT_CODES)
        for code, row_index, spot_index, x, y, access_node in SPOT_DEFINITIONS:
            previous = existing.get(code)
            status = self._safe_status(previous["status"] if previous else SpotStatus.FREE.value)
            if active_code == code:
                status = SpotStatus.OCCUPIED
            db.execute("""INSERT INTO spots(code,status,x,y,access_node,row_index,spot_index)
                VALUES(?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET
                status=excluded.status,x=excluded.x,y=excluded.y,
                access_node=excluded.access_node,row_index=excluded.row_index,
                spot_index=excluded.spot_index""",
                (code, status.value, x, y, access_node, row_index, spot_index))
        if active_code not in valid_codes:
            db.execute("DELETE FROM active_parking WHERE singleton=1")
            active_code = None
        if active_code:
            db.execute("UPDATE spots SET status='ocupada' WHERE code=?", (active_code,))
        expected_edges = self._expected_edges()
        existing_edges = {row["edge_id"] for row in db.execute("SELECT edge_id FROM route_edges")}
        expected_ids = {edge.edge_id for edge in expected_edges}
        if existing_edges != expected_ids:
            db.execute("DELETE FROM route_edges")
            for edge in expected_edges:
                db.execute(
                    "INSERT INTO route_edges(edge_id,source,target,distance,blocked) VALUES(?,?,?,?,?)",
                    (edge.edge_id, edge.source, edge.target, edge.distance,
                     int(blocked_edges.get(edge.edge_id, False))),
                )
        else:
            # Mesmo com IDs iguais, origem/destino/distância devem coincidir com a
            # geometria atual; isso repara bancos legados parcialmente migrados.
            current = {row["edge_id"]: row for row in db.execute("SELECT * FROM route_edges")}
            mismatch = any(
                row["source"] != edge.source or row["target"] != edge.target
                or abs(float(row["distance"]) - edge.distance) > 0.01
                for edge in expected_edges for row in [current[edge.edge_id]]
            )
            if mismatch:
                db.execute("DELETE FROM route_edges")
                for edge in expected_edges:
                    db.execute(
                        "INSERT INTO route_edges(edge_id,source,target,distance,blocked) VALUES(?,?,?,?,?)",
                        (edge.edge_id, edge.source, edge.target, edge.distance,
                         int(blocked_edges.get(edge.edge_id, False))),
                    )

    def reconcile_layout(self) -> None:
        self.initialize()

    def list_spots(self) -> list[ParkingSpot]:
        with self._connection() as db:
            rows = {row["code"]: row for row in db.execute("SELECT * FROM spots")}
        missing = [code for code in EXPECTED_SPOT_CODES if code not in rows]
        if missing:
            self.initialize()
            with self._connection() as db:
                rows = {row["code"]: row for row in db.execute("SELECT * FROM spots")}
        result: list[ParkingSpot] = []
        for code, _row, _index, x, y, access_node in SPOT_DEFINITIONS:
            row = rows.get(code)
            status = self._safe_status(row["status"] if row else SpotStatus.BLOCKED.value)
            result.append(ParkingSpot(code, status, x, y, access_node))
        return result

    def get_spot(self, code: str) -> ParkingSpot | None:
        normalized = str(code or "").strip().upper()
        if normalized not in EXPECTED_SPOT_CODES:
            return None
        with self._connection() as db:
            row = db.execute("SELECT status FROM spots WHERE code=?", (normalized,)).fetchone()
        if row is None:
            self.initialize()
            with self._connection() as db:
                row = db.execute("SELECT status FROM spots WHERE code=?", (normalized,)).fetchone()
        if row is None:
            return None
        definition = next(item for item in SPOT_DEFINITIONS if item[0] == normalized)
        return ParkingSpot(normalized, self._safe_status(row["status"]),
                           definition[3], definition[4], definition[5])

    def update_spot_status(self, code: str, status: SpotStatus | str) -> None:
        normalized = str(code or "").strip().upper()
        status = status if isinstance(status, SpotStatus) else SpotStatus(str(status))
        with self._connection() as db:
            if db.execute("SELECT 1 FROM active_parking WHERE singleton=1 AND spot_code=?", (normalized,)).fetchone():
                if status is not SpotStatus.OCCUPIED:
                    raise ValueError("Não é possível alterar o estado da vaga enquanto o veículo estiver registrado nela.")
            cursor = db.execute("UPDATE spots SET status=? WHERE code=?", (status.value, normalized))
            if cursor.rowcount != 1:
                raise ValueError(f"A vaga {normalized or '(vazia)'} não foi encontrada.")

    def list_edges(self) -> list[RouteEdge]:
        with self._connection() as db:
            rows = db.execute("SELECT * FROM route_edges ORDER BY edge_id").fetchall()
        return [RouteEdge(row["edge_id"], row["source"], row["target"],
                          float(row["distance"]), bool(row["blocked"])) for row in rows]

    def active_car_code(self) -> str | None:
        with self._connection() as db:
            row = db.execute("SELECT spot_code FROM active_parking WHERE singleton=1").fetchone()
        return str(row["spot_code"]) if row else None

    def register_car(self, code: str) -> None:
        normalized = str(code or "").strip().upper()
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        with self._connection() as db:
            if db.execute("SELECT 1 FROM active_parking WHERE singleton=1").fetchone():
                raise ValueError("Já existe um estacionamento ativo. Encerre-o antes de registrar outro veículo.")
            row = db.execute("SELECT status FROM spots WHERE code=?", (normalized,)).fetchone()
            if row is None:
                raise ValueError(f"A vaga {normalized or '(vazia)'} não foi encontrada.")
            if self._safe_status(row["status"]) is not SpotStatus.FREE:
                raise ValueError("Não é possível registrar o veículo: a vaga selecionada está ocupada ou bloqueada. Escolha uma vaga livre.")
            db.execute("UPDATE spots SET status='ocupada' WHERE code=?", (normalized,))
            db.execute("INSERT INTO active_parking(singleton,spot_code,started_at) VALUES(1,?,?)", (normalized, now))

    def end_parking(self) -> str:
        with self._connection() as db:
            row = db.execute("SELECT spot_code FROM active_parking WHERE singleton=1").fetchone()
            if row is None:
                raise ValueError("Não há veículo registrado no momento.")
            code = str(row["spot_code"])
            db.execute("UPDATE spots SET status='livre' WHERE code=? AND status='ocupada'", (code,))
            db.execute("DELETE FROM active_parking WHERE singleton=1")
            return code

    def counts(self) -> dict[str, int]:
        spots = self.list_spots()
        result = {"total": len(spots), "livre": 0, "ocupada": 0, "bloqueada": 0}
        for spot in spots:
            result[spot.status.value] += 1
        return result

    def search_spots(self, status: SpotStatus | str | None = None, query: str = "") -> list[ParkingSpot]:
        if isinstance(status, str):
            status = SpotStatus(status) if status else None
        normalized_query = str(query or "").strip().upper()
        return [spot for spot in self.list_spots()
                if (status is None or spot.status is status)
                and (not normalized_query or normalized_query in spot.code)]

    def integrity_check(self) -> list[str]:
        with self._connection() as db:
            integrity = [str(row[0]) for row in db.execute("PRAGMA integrity_check")]
            foreign = db.execute("PRAGMA foreign_key_check").fetchall()
        return integrity + ([f"foreign_key_check: {foreign}"] if foreign else [])
