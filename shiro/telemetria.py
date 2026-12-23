"""
Telemetría docente local y 100% anónima en SQLite (WAL mode) para la KAMRUI E3B.
No almacena IPs, nombres ni identificadores personales: solo consultas, aciertos y rescates
para que el profesor identifique dudas sin guía y pasos donde los alumnos se atascan.
"""

from __future__ import annotations

import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional

RUTA_TELEMETRIA_DEFAULT = Path(os.getenv("TUTOR_TELEMETRIA_DB", "datos_runtime/telemetria.db"))


class TelemetriaAula:
    """Almacén SQLite ligero con modo WAL y escrituras seguras bajo lock."""

    def __init__(self, ruta_db: Path = RUTA_TELEMETRIA_DEFAULT) -> None:
        self.ruta_db = Path(ruta_db)
        self._lock = threading.Lock()
        self._inicializado = False

    @contextmanager
    def _conectar(self) -> Iterator[sqlite3.Connection]:
        self.ruta_db.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(self.ruta_db), timeout=5.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA synchronous=NORMAL;")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def inicializar(self) -> None:
        with self._lock:
            if self._inicializado:
                return
            try:
                with self._conectar() as conn:
                    conn.executescript(
                        """
                        CREATE TABLE IF NOT EXISTS consultas (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            ts REAL NOT NULL,
                            programa TEXT NOT NULL,
                            pregunta TEXT NOT NULL,
                            pregunta_norm TEXT NOT NULL,
                            encontrado INTEGER NOT NULL,
                            guia_id TEXT,
                            guia_titulo TEXT,
                            similitud REAL NOT NULL,
                            respaldo_por_cola INTEGER NOT NULL DEFAULT 0,
                            desde_cache INTEGER NOT NULL DEFAULT 0
                        );
                        CREATE INDEX IF NOT EXISTS idx_consultas_ts ON consultas(ts);
                        CREATE INDEX IF NOT EXISTS idx_consultas_enc ON consultas(encontrado, pregunta_norm);
                        CREATE INDEX IF NOT EXISTS idx_consultas_guia ON consultas(guia_id);

                        CREATE TABLE IF NOT EXISTS rescates (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            ts REAL NOT NULL,
                            programa TEXT NOT NULL,
                            guia_id TEXT NOT NULL,
                            guia_titulo TEXT NOT NULL,
                            paso_titulo TEXT NOT NULL,
                            guia_rescate_id TEXT
                        );
                        CREATE INDEX IF NOT EXISTS idx_rescates_ts ON rescates(ts);
                        """
                    )
                self._inicializado = True
            except Exception as err:
                print(f"⚠️ Telemetría desactivada temporalmente ({err}).")

    def registrar_consulta(
        self,
        programa: str,
        pregunta: str,
        pregunta_norm: str,
        encontrado: bool,
        guia_id: Optional[str],
        guia_titulo: Optional[str],
        similitud: float,
        respaldo_por_cola: bool = False,
        desde_cache: bool = False,
    ) -> None:
        if not self._inicializado:
            self.inicializar()
        if not self._inicializado:
            return
        try:
            with self._lock, self._conectar() as conn:
                conn.execute(
                    """
                    INSERT INTO consultas (
                        ts, programa, pregunta, pregunta_norm, encontrado,
                        guia_id, guia_titulo, similitud, respaldo_por_cola, desde_cache
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        time.time(),
                        programa,
                        pregunta[:300],
                        pregunta_norm[:300],
                        1 if encontrado else 0,
                        guia_id,
                        guia_titulo,
                        float(similitud),
                        1 if respaldo_por_cola else 0,
                        1 if desde_cache else 0,
                    ),
                )
        except Exception:
            # La telemetría nunca debe interrumpir el flujo del estudiante
            pass

    def registrar_rescate(
        self,
        programa: str,
        guia_id: str,
        guia_titulo: str,
        paso_titulo: str,
        guia_rescate_id: Optional[str] = None,
    ) -> None:
        if not self._inicializado:
            self.inicializar()
        if not self._inicializado:
            return
        try:
            with self._lock, self._conectar() as conn:
                conn.execute(
                    """
                    INSERT INTO rescates (
                        ts, programa, guia_id, guia_titulo, paso_titulo, guia_rescate_id
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        time.time(),
                        programa,
                        guia_id[:64],
                        guia_titulo[:200],
                        paso_titulo[:200],
                        guia_rescate_id[:64] if guia_rescate_id else None,
                    ),
                )
        except Exception:
            pass

    def obtener_resumen(self, dias: int = 30, limite: int = 20) -> Dict[str, Any]:
        """Devuelve métricas agregadas para el panel docente /admin."""
        if not self._inicializado:
            self.inicializar()
        if not self._inicializado:
            return {
                "totales": {},
                "sin_respuesta": [],
                "guias_mas_consultadas": [],
                "rescates_frecuentes": [],
                "por_programa": [],
            }

        desde_ts = time.time() - max(1, dias) * 86400
        with self._lock, self._conectar() as conn:
            row_tot = conn.execute(
                """
                SELECT
                    COUNT(*) AS total,
                    SUM(CASE WHEN encontrado = 1 THEN 1 ELSE 0 END) AS encontradas,
                    SUM(CASE WHEN encontrado = 0 THEN 1 ELSE 0 END) AS sin_guia,
                    SUM(CASE WHEN respaldo_por_cola = 1 THEN 1 ELSE 0 END) AS fallbacks_cola,
                    SUM(CASE WHEN desde_cache = 1 THEN 1 ELSE 0 END) AS desde_cache,
                    AVG(similitud) AS similitud_media
                FROM consultas
                WHERE ts >= ?
                """,
                (desde_ts,),
            ).fetchone()

            total_rescates = conn.execute(
                "SELECT COUNT(*) AS c FROM rescates WHERE ts >= ?", (desde_ts,)
            ).fetchone()["c"]

            sin_resp_rows = conn.execute(
                """
                SELECT
                    pregunta_norm,
                    MAX(pregunta) AS ejemplo,
                    programa,
                    COUNT(*) AS veces,
                    ROUND(AVG(similitud), 1) AS sim_media,
                    MAX(ts) AS ultimo_ts
                FROM consultas
                WHERE ts >= ? AND encontrado = 0
                GROUP BY pregunta_norm, programa
                ORDER BY veces DESC, ultimo_ts DESC
                LIMIT ?
                """,
                (desde_ts, limite),
            ).fetchall()

            top_guias_rows = conn.execute(
                """
                SELECT
                    guia_id,
                    MAX(guia_titulo) AS titulo,
                    programa,
                    COUNT(*) AS veces,
                    ROUND(AVG(similitud), 1) AS sim_media
                FROM consultas
                WHERE ts >= ? AND encontrado = 1 AND guia_id IS NOT NULL
                GROUP BY guia_id, programa
                ORDER BY veces DESC
                LIMIT ?
                """,
                (desde_ts, limite),
            ).fetchall()

            top_rescates_rows = conn.execute(
                """
                SELECT
                    guia_id,
                    MAX(guia_titulo) AS guia_titulo,
                    paso_titulo,
                    guia_rescate_id,
                    COUNT(*) AS veces
                FROM rescates
                WHERE ts >= ?
                GROUP BY guia_id, paso_titulo, guia_rescate_id
                ORDER BY veces DESC
                LIMIT ?
                """,
                (desde_ts, limite),
            ).fetchall()

            por_prog_rows = conn.execute(
                """
                SELECT
                    programa,
                    COUNT(*) AS total,
                    SUM(CASE WHEN encontrado = 1 THEN 1 ELSE 0 END) AS encontradas
                FROM consultas
                WHERE ts >= ?
                GROUP BY programa
                ORDER BY total DESC
                """,
                (desde_ts,),
            ).fetchall()

        total = int(row_tot["total"] or 0)
        encontradas = int(row_tot["encontradas"] or 0)
        tasa_acierto = round((encontradas / total) * 100.0, 1) if total > 0 else 0.0

        return {
            "periodo_dias": dias,
            "totales": {
                "consultas": total,
                "encontradas": encontradas,
                "sin_guia": int(row_tot["sin_guia"] or 0),
                "tasa_acierto_pct": tasa_acierto,
                "fallbacks_cola": int(row_tot["fallbacks_cola"] or 0),
                "desde_cache": int(row_tot["desde_cache"] or 0),
                "similitud_media": round(float(row_tot["similitud_media"] or 0.0), 1),
                "rescates_abiertos": int(total_rescates or 0),
            },
            "sin_respuesta": [dict(r) for r in sin_resp_rows],
            "guias_mas_consultadas": [dict(r) for r in top_guias_rows],
            "rescates_frecuentes": [dict(r) for r in top_rescates_rows],
            "por_programa": [dict(r) for r in por_prog_rows],
        }
