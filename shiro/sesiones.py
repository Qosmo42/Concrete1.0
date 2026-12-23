"""
Almacén local de sesiones opacas (SQLite WAL), auditoría de accesos y
limitador anti-fuerza-bruta para Shiro-ls.
Completamente separado de datos_runtime/telemetria.db para preservar
el anonimato de las consultas educativas.
"""

from __future__ import annotations

import hashlib
import json
import secrets
import sqlite3
import threading
import time
from collections import deque
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Deque, Dict, Iterator, List, Optional, Tuple

from shiro.moodle_auth import RolShiro, UsuarioMoodle


def hash_token_sesion(token_raw: str) -> str:
    """Calcula SHA-256 hex de un token opaco para no almacenarlo jamás en texto plano."""
    return hashlib.sha256(token_raw.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class SesionActiva:
    token_hash: str
    moodle_user_id: int
    username: str
    email: str
    nombre_completo: str
    roles_moodle: Tuple[str, ...]
    rol_shiro: RolShiro
    creada_en: float
    ultima_actividad: float
    expira_en: float
    revalidada_en: float
    ip_origen: str = ""
    user_agent: str = ""

    @property
    def id_corto(self) -> str:
        return self.token_hash[:12]

    @property
    def puede_admin(self) -> bool:
        return self.rol_shiro in {"admin", "docente"}

    def to_user_dict(self) -> Dict[str, Any]:
        return {
            "id": self.moodle_user_id,
            "username": self.username,
            "email": self.email,
            "nombre_completo": self.nombre_completo,
            "roles_moodle": list(self.roles_moodle),
            "rol_shiro": self.rol_shiro,
            "puede_admin": self.puede_admin,
            "sesion_id": self.id_corto,
            "expira_en": self.expira_en,
        }


class GestorSesiones:
    """Almacén SQLite WAL seguro bajo lock para sesiones opacas y auditoría de login."""

    def __init__(
        self,
        ruta_db: Path = Path("datos_runtime/sesiones.db"),
        idle_ttl_seg: int = 28800,
        max_ttl_seg: int = 43200,
        intervalo_touch_seg: float = 60.0,
    ) -> None:
        self.ruta_db = Path(ruta_db)
        self.idle_ttl_seg = max(60, int(idle_ttl_seg))
        self.max_ttl_seg = max(self.idle_ttl_seg, int(max_ttl_seg))
        self.intervalo_touch_seg = max(1.0, float(intervalo_touch_seg))
        self._lock = threading.Lock()
        self._inicializado = False
        self._ultima_purga = 0.0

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
            with self._conectar() as conn:
                conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS sesiones (
                        token_hash TEXT PRIMARY KEY,
                        moodle_user_id INTEGER NOT NULL,
                        username TEXT NOT NULL,
                        email TEXT NOT NULL DEFAULT '',
                        nombre_completo TEXT NOT NULL,
                        roles_moodle_json TEXT NOT NULL,
                        rol_shiro TEXT NOT NULL,
                        creada_en REAL NOT NULL,
                        ultima_actividad REAL NOT NULL,
                        expira_en REAL NOT NULL,
                        revalidada_en REAL NOT NULL,
                        revocada INTEGER NOT NULL DEFAULT 0,
                        ip_origen TEXT NOT NULL DEFAULT '',
                        user_agent TEXT NOT NULL DEFAULT ''
                    );
                    CREATE INDEX IF NOT EXISTS idx_sesiones_user_rev
                        ON sesiones(moodle_user_id, revocada);
                    CREATE INDEX IF NOT EXISTS idx_sesiones_expira
                        ON sesiones(revocada, expira_en);

                    CREATE TABLE IF NOT EXISTS auditoria_login (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        ts REAL NOT NULL,
                        username_intentado TEXT NOT NULL,
                        moodle_user_id INTEGER,
                        evento TEXT NOT NULL,
                        detalle TEXT NOT NULL DEFAULT '',
                        ip_origen TEXT NOT NULL DEFAULT ''
                    );
                    CREATE INDEX IF NOT EXISTS idx_auditoria_ts
                        ON auditoria_login(ts, evento);
                    """
                )
            self._inicializado = True

    def _asegurar_inicializado(self) -> None:
        if not self._inicializado:
            self.inicializar()

    @staticmethod
    def _row_a_sesion(row: sqlite3.Row) -> SesionActiva:
        try:
            roles_list = json.loads(row["roles_moodle_json"] or "[]")
            if not isinstance(roles_list, list):
                roles_list = []
        except Exception:
            roles_list = []

        rol_raw = str(row["rol_shiro"] or "alumno")
        rol: RolShiro = rol_raw if rol_raw in {"admin", "docente", "alumno"} else "alumno"
        return SesionActiva(
            token_hash=str(row["token_hash"]),
            moodle_user_id=int(row["moodle_user_id"]),
            username=str(row["username"]),
            email=str(row["email"] or ""),
            nombre_completo=str(row["nombre_completo"]),
            roles_moodle=tuple(str(r) for r in roles_list),
            rol_shiro=rol,
            creada_en=float(row["creada_en"]),
            ultima_actividad=float(row["ultima_actividad"]),
            expira_en=float(row["expira_en"]),
            revalidada_en=float(row["revalidada_en"]),
            ip_origen=str(row["ip_origen"] or ""),
            user_agent=str(row["user_agent"] or ""),
        )

    def crear_sesion(
        self,
        usuario: UsuarioMoodle,
        ip_origen: str = "",
        user_agent: str = "",
        ahora: Optional[float] = None,
    ) -> Tuple[str, SesionActiva]:
        self._asegurar_inicializado()
        ts = float(time.time() if ahora is None else ahora)
        token_raw = secrets.token_urlsafe(32)
        token_hash = hash_token_sesion(token_raw)
        expira_en = ts + self.max_ttl_seg
        roles_json = json.dumps(list(usuario.roles_moodle), ensure_ascii=False)

        with self._lock, self._conectar() as conn:
            conn.execute(
                """
                INSERT INTO sesiones (
                    token_hash, moodle_user_id, username, email, nombre_completo,
                    roles_moodle_json, rol_shiro, creada_en, ultima_actividad,
                    expira_en, revalidada_en, revocada, ip_origen, user_agent
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
                """,
                (
                    token_hash,
                    int(usuario.id),
                    usuario.username[:120],
                    usuario.email[:200],
                    usuario.nombre_completo[:200],
                    roles_json,
                    usuario.rol_shiro,
                    ts,
                    ts,
                    expira_en,
                    ts,
                    (ip_origen or "")[:64],
                    (user_agent or "")[:240],
                ),
            )
            if (ts - self._ultima_purga) > 300.0:
                self._purgar_en_conn(conn, ts)
                self._ultima_purga = ts

        sesion = SesionActiva(
            token_hash=token_hash,
            moodle_user_id=usuario.id,
            username=usuario.username,
            email=usuario.email,
            nombre_completo=usuario.nombre_completo,
            roles_moodle=usuario.roles_moodle,
            rol_shiro=usuario.rol_shiro,
            creada_en=ts,
            ultima_actividad=ts,
            expira_en=expira_en,
            revalidada_en=ts,
            ip_origen=(ip_origen or "")[:64],
            user_agent=(user_agent or "")[:240],
        )
        return token_raw, sesion

    def obtener_sesion(
        self,
        token_raw: str,
        ahora: Optional[float] = None,
    ) -> Optional[SesionActiva]:
        if not token_raw or len(token_raw) < 16:
            return None
        self._asegurar_inicializado()
        ts = float(time.time() if ahora is None else ahora)
        token_hash = hash_token_sesion(token_raw)

        with self._lock, self._conectar() as conn:
            row = conn.execute(
                "SELECT * FROM sesiones WHERE token_hash = ? AND revocada = 0 LIMIT 1",
                (token_hash,),
            ).fetchone()
            if row is None:
                return None

            expira_en = float(row["expira_en"])
            ultima_act = float(row["ultima_actividad"])
            if ts >= expira_en or (ts - ultima_act) >= self.idle_ttl_seg:
                conn.execute(
                    "UPDATE sesiones SET revocada = 1 WHERE token_hash = ?",
                    (token_hash,),
                )
                return None

            sesion = self._row_a_sesion(row)
            if (ts - ultima_act) >= self.intervalo_touch_seg:
                conn.execute(
                    "UPDATE sesiones SET ultima_actividad = ? WHERE token_hash = ?",
                    (ts, token_hash),
                )
                sesion = SesionActiva(
                    token_hash=sesion.token_hash,
                    moodle_user_id=sesion.moodle_user_id,
                    username=sesion.username,
                    email=sesion.email,
                    nombre_completo=sesion.nombre_completo,
                    roles_moodle=sesion.roles_moodle,
                    rol_shiro=sesion.rol_shiro,
                    creada_en=sesion.creada_en,
                    ultima_actividad=ts,
                    expira_en=sesion.expira_en,
                    revalidada_en=sesion.revalidada_en,
                    ip_origen=sesion.ip_origen,
                    user_agent=sesion.user_agent,
                )
            return sesion

    def actualizar_desde_moodle(
        self,
        token_hash: str,
        usuario: UsuarioMoodle,
        ahora: Optional[float] = None,
    ) -> Optional[SesionActiva]:
        self._asegurar_inicializado()
        ts = float(time.time() if ahora is None else ahora)
        roles_json = json.dumps(list(usuario.roles_moodle), ensure_ascii=False)
        with self._lock, self._conectar() as conn:
            conn.execute(
                """
                UPDATE sesiones
                SET username = ?, email = ?, nombre_completo = ?,
                    roles_moodle_json = ?, rol_shiro = ?, revalidada_en = ?
                WHERE token_hash = ? AND revocada = 0
                """,
                (
                    usuario.username[:120],
                    usuario.email[:200],
                    usuario.nombre_completo[:200],
                    roles_json,
                    usuario.rol_shiro,
                    ts,
                    token_hash,
                ),
            )
            row = conn.execute(
                "SELECT * FROM sesiones WHERE token_hash = ? AND revocada = 0 LIMIT 1",
                (token_hash,),
            ).fetchone()
            return self._row_a_sesion(row) if row is not None else None

    def revocar_sesion(self, token_raw: str) -> bool:
        if not token_raw:
            return False
        return self.revocar_por_hash(hash_token_sesion(token_raw))

    def revocar_por_hash(self, token_hash: str) -> bool:
        if not token_hash:
            return False
        self._asegurar_inicializado()
        with self._lock, self._conectar() as conn:
            cur = conn.execute(
                "UPDATE sesiones SET revocada = 1 WHERE token_hash = ? AND revocada = 0",
                (token_hash,),
            )
            return cur.rowcount > 0

    def revocar_por_prefijo(self, id_corto: str) -> int:
        prefijo = (id_corto or "").strip().lower()
        if len(prefijo) < 8 or not all(c in "0123456789abcdef" for c in prefijo):
            return 0
        self._asegurar_inicializado()
        with self._lock, self._conectar() as conn:
            cur = conn.execute(
                "UPDATE sesiones SET revocada = 1 WHERE token_hash LIKE ? AND revocada = 0",
                (f"{prefijo}%",),
            )
            return int(cur.rowcount or 0)

    def revocar_todas_usuario(self, moodle_user_id: int) -> int:
        self._asegurar_inicializado()
        with self._lock, self._conectar() as conn:
            cur = conn.execute(
                "UPDATE sesiones SET revocada = 1 WHERE moodle_user_id = ? AND revocada = 0",
                (int(moodle_user_id),),
            )
            return int(cur.rowcount or 0)

    def revocar_todas_alumnos(self) -> int:
        """Cierra todas las sesiones activas de estudiantes (útil al finalizar clase)."""
        self._asegurar_inicializado()
        with self._lock, self._conectar() as conn:
            cur = conn.execute(
                "UPDATE sesiones SET revocada = 1 WHERE rol_shiro = 'alumno' AND revocada = 0"
            )
            return int(cur.rowcount or 0)

    def _purgar_en_conn(
        self,
        conn: sqlite3.Connection,
        ahora: float,
        retencion_auditoria_dias: int = 90,
    ) -> int:
        limite_idle = ahora - self.idle_ttl_seg
        cur = conn.execute(
            """
            DELETE FROM sesiones
            WHERE revocada = 1 OR expira_en <= ? OR ultima_actividad <= ?
            """,
            (ahora, limite_idle),
        )
        corte_audit = ahora - max(1, retencion_auditoria_dias) * 86400
        conn.execute("DELETE FROM auditoria_login WHERE ts < ?", (corte_audit,))
        return int(cur.rowcount or 0)

    def purgar_expiradas(
        self,
        ahora: Optional[float] = None,
        retencion_auditoria_dias: int = 90,
    ) -> int:
        self._asegurar_inicializado()
        ts = float(time.time() if ahora is None else ahora)
        with self._lock, self._conectar() as conn:
            self._ultima_purga = ts
            return self._purgar_en_conn(conn, ts, retencion_auditoria_dias)

    def contar_sesiones_activas(self, ahora: Optional[float] = None) -> int:
        self._asegurar_inicializado()
        ts = float(time.time() if ahora is None else ahora)
        limite_idle = ts - self.idle_ttl_seg
        with self._lock, self._conectar() as conn:
            row = conn.execute(
                """
                SELECT COUNT(*) AS c FROM sesiones
                WHERE revocada = 0 AND expira_en > ? AND ultima_actividad > ?
                """,
                (ts, limite_idle),
            ).fetchone()
            return int(row["c"] or 0) if row else 0

    def listar_sesiones_activas(
        self,
        limite: int = 100,
        ahora: Optional[float] = None,
    ) -> List[Dict[str, Any]]:
        self._asegurar_inicializado()
        ts = float(time.time() if ahora is None else ahora)
        limite_idle = ts - self.idle_ttl_seg
        with self._lock, self._conectar() as conn:
            rows = conn.execute(
                """
                SELECT token_hash, moodle_user_id, username, nombre_completo,
                       rol_shiro, creada_en, ultima_actividad, expira_en, ip_origen
                FROM sesiones
                WHERE revocada = 0 AND expira_en > ? AND ultima_actividad > ?
                ORDER BY ultima_actividad DESC
                LIMIT ?
                """,
                (ts, limite_idle, max(1, int(limite))),
            ).fetchall()
            return [
                {
                    "sesion_id": str(r["token_hash"])[:12],
                    "moodle_user_id": int(r["moodle_user_id"]),
                    "username": str(r["username"]),
                    "nombre_completo": str(r["nombre_completo"]),
                    "rol_shiro": str(r["rol_shiro"]),
                    "creada_en": float(r["creada_en"]),
                    "ultima_actividad": float(r["ultima_actividad"]),
                    "expira_en": float(r["expira_en"]),
                    "ip_origen": str(r["ip_origen"] or ""),
                }
                for r in rows
            ]

    def registrar_evento_login(
        self,
        username_intentado: str,
        moodle_user_id: Optional[int],
        evento: str,
        detalle: str = "",
        ip_origen: str = "",
    ) -> None:
        self._asegurar_inicializado()
        try:
            with self._lock, self._conectar() as conn:
                conn.execute(
                    """
                    INSERT INTO auditoria_login (
                        ts, username_intentado, moodle_user_id, evento, detalle, ip_origen
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        time.time(),
                        (username_intentado or "")[:120],
                        int(moodle_user_id) if moodle_user_id is not None else None,
                        (evento or "")[:40],
                        (detalle or "")[:160],
                        (ip_origen or "")[:64],
                    ),
                )
        except Exception:
            pass

    def listar_auditoria_reciente(self, limite: int = 25) -> List[Dict[str, Any]]:
        self._asegurar_inicializado()
        with self._lock, self._conectar() as conn:
            rows = conn.execute(
                """
                SELECT ts, username_intentado, moodle_user_id, evento, detalle, ip_origen
                FROM auditoria_login
                ORDER BY id DESC
                LIMIT ?
                """,
                (max(1, int(limite)),),
            ).fetchall()
            return [dict(r) for r in rows]

    def resumen_seguridad(self, dias: int = 7) -> Dict[str, Any]:
        self._asegurar_inicializado()
        desde = time.time() - max(1, dias) * 86400
        with self._lock, self._conectar() as conn:
            row = conn.execute(
                """
                SELECT
                    SUM(CASE WHEN evento = 'login_ok' THEN 1 ELSE 0 END) AS logins_ok,
                    SUM(CASE WHEN evento = 'login_fail' THEN 1 ELSE 0 END) AS logins_fail,
                    SUM(CASE WHEN evento = 'rate_limited' THEN 1 ELSE 0 END) AS bloqueos_rate
                FROM auditoria_login
                WHERE ts >= ?
                """,
                (desde,),
            ).fetchone()
        return {
            "sesiones_activas": self.contar_sesiones_activas(),
            "logins_ok": int((row["logins_ok"] if row else 0) or 0),
            "logins_fail": int((row["logins_fail"] if row else 0) or 0),
            "bloqueos_rate": int((row["bloqueos_rate"] if row else 0) or 0),
        }


class LimitadorLogin:
    """
    Limitador anti-fuerza-bruta en memoria con ventana deslizante:
    - Bloqueo primario por (ip, identificador): 5 fallos / 5 min (protege cuentas sin afectar NAT de aula)
    - Bloqueo secundario por ip: 20 fallos / 5 min (protege contra spraying masivo)
    """

    def __init__(
        self,
        ventana_seg: float = 300.0,
        max_por_usuario_ip: int = 5,
        max_por_ip: int = 20,
    ) -> None:
        self.ventana_seg = max(10.0, float(ventana_seg))
        self.max_por_usuario_ip = max(1, int(max_por_usuario_ip))
        self.max_por_ip = max(self.max_por_usuario_ip, int(max_por_ip))
        self._lock = threading.Lock()
        self._por_par: Dict[Tuple[str, str], Deque[float]] = {}
        self._por_ip: Dict[str, Deque[float]] = {}

    def _limpiar_cola(self, cola: Deque[float], ahora: float) -> None:
        corte = ahora - self.ventana_seg
        while cola and cola[0] <= corte:
            cola.popleft()

    def verificar_permitido(
        self,
        ip: str,
        identificador: str,
        ahora: Optional[float] = None,
    ) -> Tuple[bool, int]:
        ts = float(time.monotonic() if ahora is None else ahora)
        ip_norm = (ip or "unknown").strip()
        user_norm = (identificador or "").strip().lower()
        par = (ip_norm, user_norm)

        with self._lock:
            cola_par = self._por_par.get(par)
            if cola_par is not None:
                self._limpiar_cola(cola_par, ts)
                if not cola_par:
                    self._por_par.pop(par, None)
                elif len(cola_par) >= self.max_por_usuario_ip:
                    retry = max(1, int(self.ventana_seg - (ts - cola_par[0])) + 1)
                    return False, retry

            cola_ip = self._por_ip.get(ip_norm)
            if cola_ip is not None:
                self._limpiar_cola(cola_ip, ts)
                if not cola_ip:
                    self._por_ip.pop(ip_norm, None)
                elif len(cola_ip) >= self.max_por_ip:
                    retry = max(1, int(self.ventana_seg - (ts - cola_ip[0])) + 1)
                    return False, retry

        return True, 0

    def registrar_fallo(
        self,
        ip: str,
        identificador: str,
        ahora: Optional[float] = None,
    ) -> None:
        ts = float(time.monotonic() if ahora is None else ahora)
        ip_norm = (ip or "unknown").strip()
        user_norm = (identificador or "").strip().lower()
        par = (ip_norm, user_norm)

        with self._lock:
            cola_par = self._por_par.setdefault(par, deque())
            self._limpiar_cola(cola_par, ts)
            cola_par.append(ts)

            cola_ip = self._por_ip.setdefault(ip_norm, deque())
            self._limpiar_cola(cola_ip, ts)
            cola_ip.append(ts)

    def registrar_exito(self, ip: str, identificador: str) -> None:
        ip_norm = (ip or "unknown").strip()
        user_norm = (identificador or "").strip().lower()
        with self._lock:
            self._por_par.pop((ip_norm, user_norm), None)

    def limpiar(self) -> None:
        with self._lock:
            self._por_par.clear()
            self._por_ip.clear()
