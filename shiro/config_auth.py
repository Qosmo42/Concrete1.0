"""
Configuración centralizada y validada para la autenticación contra Moodle
y la gestión de sesiones cerradas en Shiro-ls.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import FrozenSet, Literal, Optional, Tuple

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover - opcional si no está instalado
    load_dotenv = None

_REGEX_PREFIJO_SQL = re.compile(r"^[a-zA-Z0-9_]{1,20}$")

ModoAuth = Literal["moodle", "desactivado"]
ModoCookieSecure = Literal["auto", "true", "false"]


def _parse_csv_lower(raw: str, default: Tuple[str, ...]) -> FrozenSet[str]:
    items = [p.strip().lower() for p in (raw or "").split(",") if p.strip()]
    return frozenset(items) if items else frozenset(default)


def _parse_csv_origins(raw: str) -> Tuple[str, ...]:
    return tuple(p.strip().rstrip("/") for p in (raw or "").split(",") if p.strip())


def _parse_int(env_name: str, default: int, minimo: int = 1) -> int:
    raw = os.getenv(env_name, "").strip()
    if not raw:
        return default
    try:
        val = int(raw)
        return max(minimo, val)
    except ValueError:
        return default


def validar_prefijo_moodle(prefijo: str) -> str:
    """Valida estrictamente el prefijo de tablas SQL para prevenir inyección."""
    limpio = (prefijo or "mdl_").strip()
    if not _REGEX_PREFIJO_SQL.fullmatch(limpio):
        raise ValueError(
            f"Prefijo de tablas Moodle inválido: '{limpio}'. "
            "Solo se permiten letras, dígitos y guion bajo (1-20 caracteres)."
        )
    return limpio


@dataclass(frozen=True)
class ConfigAuth:
    modo: ModoAuth
    moodle_db_host: str
    moodle_db_port: int
    moodle_db_socket: Optional[str]
    moodle_db_name: str
    moodle_db_user: str
    moodle_db_password: str
    moodle_db_prefix: str
    moodle_db_timeout_seg: int
    roles_admin: FrozenSet[str]
    roles_docente: FrozenSet[str]
    revalidar_seg: int
    ruta_sesiones_db: Path
    sesion_idle_seg: int
    sesion_max_seg: int
    cookie_nombre: str
    cookie_secure: ModoCookieSecure
    cors_origins: Tuple[str, ...]
    docs_publicos: bool

    @property
    def auth_activa(self) -> bool:
        return self.modo == "moodle"

    @property
    def db_configurada(self) -> bool:
        return bool(self.moodle_db_name and self.moodle_db_user)

    @classmethod
    def desde_entorno(cls, cargar_dotenv: bool = True) -> "ConfigAuth":
        if cargar_dotenv and load_dotenv is not None:
            env_path = Path(".env")
            if env_path.is_file():
                load_dotenv(dotenv_path=env_path, override=False)

        modo_raw = os.getenv("TUTOR_AUTH_MODO", "moodle").strip().lower()
        modo: ModoAuth = "desactivado" if modo_raw in {"desactivado", "off", "disabled", "false", "0"} else "moodle"

        cookie_sec_raw = os.getenv("TUTOR_COOKIE_SECURE", "auto").strip().lower()
        if cookie_sec_raw in {"true", "1", "yes", "si", "on"}:
            cookie_secure: ModoCookieSecure = "true"
        elif cookie_sec_raw in {"false", "0", "no", "off"}:
            cookie_secure = "false"
        else:
            cookie_secure = "auto"

        prefijo = validar_prefijo_moodle(os.getenv("TUTOR_MOODLE_DB_PREFIX", "mdl_"))
        socket_raw = os.getenv("TUTOR_MOODLE_DB_SOCKET", "").strip() or None
        docs_raw = os.getenv("TUTOR_DOCS_PUBLICOS", "0").strip().lower()
        docs_publicos = docs_raw in {"1", "true", "yes", "si", "on"}

        idle_seg = _parse_int("TUTOR_SESION_IDLE_SEG", 28800, minimo=60)
        max_seg = _parse_int("TUTOR_SESION_MAX_SEG", 43200, minimo=idle_seg)

        return cls(
            modo=modo,
            moodle_db_host=os.getenv("TUTOR_MOODLE_DB_HOST", "127.0.0.1").strip() or "127.0.0.1",
            moodle_db_port=_parse_int("TUTOR_MOODLE_DB_PORT", 3306, minimo=1),
            moodle_db_socket=socket_raw,
            moodle_db_name=os.getenv("TUTOR_MOODLE_DB_NAME", "moodle").strip(),
            moodle_db_user=os.getenv("TUTOR_MOODLE_DB_USER", "shiro_auth").strip(),
            moodle_db_password=os.getenv("TUTOR_MOODLE_DB_PASSWORD", ""),
            moodle_db_prefix=prefijo,
            moodle_db_timeout_seg=_parse_int("TUTOR_MOODLE_DB_TIMEOUT_SEG", 3, minimo=1),
            roles_admin=_parse_csv_lower(
                os.getenv("TUTOR_MOODLE_ROLES_ADMIN", ""),
                ("siteadmin", "manager"),
            ),
            roles_docente=_parse_csv_lower(
                os.getenv("TUTOR_MOODLE_ROLES_DOCENTE", ""),
                ("editingteacher", "teacher", "coursecreator"),
            ),
            revalidar_seg=_parse_int("TUTOR_MOODLE_REVALIDAR_SEG", 300, minimo=30),
            ruta_sesiones_db=Path(os.getenv("TUTOR_SESIONES_DB", "datos_runtime/sesiones.db")),
            sesion_idle_seg=idle_seg,
            sesion_max_seg=max_seg,
            cookie_nombre=os.getenv("TUTOR_COOKIE_NOMBRE", "shiro_session").strip() or "shiro_session",
            cookie_secure=cookie_secure,
            cors_origins=_parse_csv_origins(os.getenv("TUTOR_CORS_ORIGINS", "")),
            docs_publicos=docs_publicos,
        )
