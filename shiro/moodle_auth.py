"""
Conector de SOLO LECTURA hacia la base de datos MariaDB/MySQL de Moodle local.
Verifica credenciales de usuarios activos ({prefix}user) y resuelve roles
({prefix}role_assignments, {prefix}role, {prefix}context y {prefix}config.siteadmins)
sin realizar jamás escrituras sobre la base de datos de Moodle.
"""

from __future__ import annotations

import hashlib
import hmac
from dataclasses import dataclass
from typing import Any, Dict, Iterable, Literal, Optional, Set, Tuple

import bcrypt

try:
    from argon2 import PasswordHasher
    from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
except ImportError:  # pragma: no cover - opcional si Moodle solo usa bcrypt
    PasswordHasher = None  # type: ignore[assignment]
    InvalidHashError = VerificationError = VerifyMismatchError = Exception  # type: ignore[assignment,misc]

try:
    import pymysql
    from pymysql.cursors import DictCursor
except ImportError:  # pragma: no cover
    pymysql = None  # type: ignore[assignment]
    DictCursor = None  # type: ignore[assignment]

from shiro.config_auth import ConfigAuth, validar_prefijo_moodle

RolShiro = Literal["admin", "docente", "alumno"]

# Hash bcrypt dummy precalculado (coste 10) para igualar tiempos cuando el usuario no existe
_DUMMY_BCRYPT_HASH = b"$2b$10$CwTycUXWue0Thq9StjUM0uJ8d2J6f5G4h9i7K2m1N3p5Q7r9S1t2u"
_ARGON2_HASHER = PasswordHasher() if PasswordHasher is not None else None


@dataclass(frozen=True)
class UsuarioMoodle:
    id: int
    username: str
    email: str
    nombre_completo: str
    roles_moodle: Tuple[str, ...]
    rol_shiro: RolShiro

    @property
    def puede_admin(self) -> bool:
        return self.rol_shiro in {"admin", "docente"}

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "username": self.username,
            "email": self.email,
            "nombre_completo": self.nombre_completo,
            "roles_moodle": list(self.roles_moodle),
            "rol_shiro": self.rol_shiro,
            "puede_admin": self.puede_admin,
        }


@dataclass(frozen=True)
class ResultadoAuthMoodle:
    ok: bool
    usuario: Optional[UsuarioMoodle]
    motivo: str
    error_conexion: bool = False


def es_hash_moodle_soportado(hash_moodle: str) -> bool:
    """Devuelve True si el valor de mdl_user.password es un hash bcrypt, argon2 o SHA-crypt ($5$/$6$)."""
    if not hash_moodle:
        return False
    h = hash_moodle.strip()
    return h.startswith(("$2y$", "$2b$", "$2a$", "$argon2id$", "$argon2i$", "$6$", "$5$"))


_CRYPT_B64_ALPHABET = "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

_SHA512_PERM = (
    (0, 21, 42), (22, 43, 1), (44, 2, 23), (3, 24, 45), (25, 46, 4),
    (47, 5, 26), (6, 27, 48), (28, 49, 7), (50, 8, 29), (9, 30, 51),
    (31, 52, 10), (53, 11, 32), (12, 33, 54), (34, 55, 13), (56, 14, 35),
    (15, 36, 57), (37, 58, 16), (59, 17, 38), (18, 39, 60), (40, 61, 19),
    (62, 20, 41),
)

_SHA256_PERM = (
    (0, 10, 20), (21, 1, 11), (12, 22, 2), (3, 13, 23), (24, 4, 14),
    (15, 25, 5), (6, 16, 26), (27, 7, 17), (18, 28, 8), (9, 19, 29),
)


def _crypt_b64_chunk(val: int, n_chars: int) -> str:
    out = []
    for _ in range(n_chars):
        out.append(_CRYPT_B64_ALPHABET[val & 0x3F])
        val >>= 6
    return "".join(out)


def _generar_sha_crypt(password: str, alg: str, salt: str, rounds: Optional[int]) -> str:
    """
    Implementación pura en stdlib (Ulrich Drepper SHA-256/SHA-512 crypt, $5$ y $6$).
    Compatible con Python 3.11–3.14 en Linux y Windows sin depender de módulos C ni stdlib crypt.
    """
    es_512 = alg == "6"
    hash_fn = hashlib.sha512 if es_512 else hashlib.sha256
    block_size = 64 if es_512 else 32

    pw_b = password.encode("utf-8")
    salt_str = salt[:16]
    salt_b = salt_str.encode("utf-8")

    rounds_efectivas = 5000 if rounds is None else max(1000, min(999_999_999, rounds))

    def _repetir_bytes(bloque: bytes, longitud: int) -> bytes:
        q, r = divmod(longitud, block_size)
        return bloque * q + bloque[:r]

    # Paso 1-8: Digest B y Digest A
    b_digest = hash_fn(pw_b + salt_b + pw_b).digest()
    a_ctx = hash_fn(pw_b + salt_b)
    a_ctx.update(_repetir_bytes(b_digest, len(pw_b)))

    n = len(pw_b)
    while n > 0:
        a_ctx.update(b_digest if (n & 1) else pw_b)
        n >>= 1
    a_digest = a_ctx.digest()

    # Paso 13-16: Secuencia P (derivada de password)
    dp_ctx = hash_fn()
    for _ in range(len(pw_b)):
        dp_ctx.update(pw_b)
    p_seq = _repetir_bytes(dp_ctx.digest(), len(pw_b))

    # Paso 17-20: Secuencia S (derivada de salt)
    ds_ctx = hash_fn()
    for _ in range(16 + a_digest[0]):
        ds_ctx.update(salt_b)
    s_seq = _repetir_bytes(ds_ctx.digest(), len(salt_b))

    # Paso 21: Rondas iterativas
    c_digest = a_digest
    for i in range(rounds_efectivas):
        c_ctx = hash_fn()
        c_ctx.update(p_seq if (i & 1) else c_digest)
        if i % 3 != 0:
            c_ctx.update(s_seq)
        if i % 7 != 0:
            c_ctx.update(p_seq)
        c_ctx.update(c_digest if (i & 1) else p_seq)
        c_digest = c_ctx.digest()

    # Codificación base64 específica de crypt
    partes_b64 = []
    if es_512:
        for b2, b1, b0 in _SHA512_PERM:
            partes_b64.append(_crypt_b64_chunk((c_digest[b2] << 16) | (c_digest[b1] << 8) | c_digest[b0], 4))
        partes_b64.append(_crypt_b64_chunk(c_digest[63], 2))
    else:
        for b2, b1, b0 in _SHA256_PERM:
            partes_b64.append(_crypt_b64_chunk((c_digest[b2] << 16) | (c_digest[b1] << 8) | c_digest[b0], 4))
        partes_b64.append(_crypt_b64_chunk((c_digest[31] << 8) | c_digest[30], 3))

    prefijo_rounds = f"rounds={rounds_efectivas}$" if rounds is not None else ""
    return f"${alg}${prefijo_rounds}{salt_str}${''.join(partes_b64)}"


def _verificar_sha_crypt(password: str, hash_moodle: str) -> bool:
    """Verifica hashes Moodle SHA-512 ($6$) o SHA-256 ($5$) en tiempo constante."""
    partes = hash_moodle.split("$")
    # Formatos válidos:
    #   ['', '6', '<salt>', '<digest>']
    #   ['', '6', 'rounds=<N>', '<salt>', '<digest>']
    if len(partes) == 4 and partes[0] == "" and partes[1] in {"5", "6"}:
        alg, rounds, salt = partes[1], None, partes[2]
    elif len(partes) == 5 and partes[0] == "" and partes[1] in {"5", "6"} and partes[2].startswith("rounds="):
        alg = partes[1]
        r_raw = partes[2][7:]
        if not r_raw.isdigit():
            return False
        rounds = int(r_raw)
        salt = partes[3]
    else:
        return False

    if not salt or (rounds is not None and (rounds < 1000 or rounds > 5_000_000)):
        return False

    calculado = _generar_sha_crypt(password, alg, salt, rounds)
    return hmac.compare_digest(calculado, hash_moodle)


def _verificacion_dummy_tiempo() -> None:
    """Ejecuta una verificación bcrypt sintética para mitigar enumeración por tiempo."""
    try:
        bcrypt.checkpw(b"shiro_dummy_password_timing", _DUMMY_BCRYPT_HASH)
    except Exception:
        pass


def verificar_hash_moodle(password: str, hash_moodle: str) -> bool:
    """
    Verifica una contraseña en texto plano contra un hash generado por PHP en Moodle:
    - bcrypt ($2y$, $2b$, $2a$)
    - argon2id / argon2i ($argon2id$, $argon2i$)
    - SHA-512 crypt ($6$) y SHA-256 crypt ($5$) usados por Moodle 4.5+/5.x
    Maneja de forma segura contraseñas > 72 bytes en bcrypt sin lanzar excepciones.
    """
    if not password or not hash_moodle:
        return False

    h = hash_moodle.strip()
    if h.startswith(("$2y$", "$2b$", "$2a$")):
        pw_bytes = password.encode("utf-8")
        # bcrypt admite máximo 72 bytes; rechazar limpiamente evita ValueError en bcrypt>=4
        if len(pw_bytes) > 72:
            return False
        hash_bytes = h.encode("ascii", errors="ignore")
        try:
            return bool(bcrypt.checkpw(pw_bytes, hash_bytes))
        except ValueError:
            # Fallback por compatibilidad con bindings que solo acepten $2b$ en lugar de $2y$
            if hash_bytes.startswith(b"$2y$"):
                try:
                    return bool(bcrypt.checkpw(pw_bytes, b"$2b$" + hash_bytes[4:]))
                except ValueError:
                    return False
            return False

    if h.startswith(("$argon2id$", "$argon2i$")):
        if _ARGON2_HASHER is None:
            return False
        try:
            return bool(_ARGON2_HASHER.verify(h, password))
        except (VerifyMismatchError, InvalidHashError, VerificationError):
            return False

    if h.startswith(("$6$", "$5$")):
        return _verificar_sha_crypt(password, h)

    return False


def resolver_rol_shiro(
    roles_moodle: Iterable[str],
    roles_admin: Iterable[str],
    roles_docente: Iterable[str],
) -> RolShiro:
    """Mapea los shortnames de Moodle al rol jerárquico de Shiro-ls."""
    normalizados = {str(r).strip().lower() for r in roles_moodle if str(r).strip()}
    set_admin = {str(r).strip().lower() for r in roles_admin if str(r).strip()}
    set_docente = {str(r).strip().lower() for r in roles_docente if str(r).strip()}

    if normalizados & set_admin:
        return "admin"
    if normalizados & set_docente:
        return "docente"
    return "alumno"


def _formatear_nombre(row: Dict[str, Any]) -> str:
    partes = [
        str(row.get("firstname") or "").strip(),
        str(row.get("lastname") or "").strip(),
    ]
    completo = " ".join(p for p in partes if p)
    return completo or str(row.get("username") or "").strip()


def _parse_siteadmins(raw_value: Any) -> Set[int]:
    if raw_value is None:
        return set()
    ids: Set[int] = set()
    for parte in str(raw_value).split(","):
        limpia = parte.strip()
        if limpia.isdigit():
            ids.add(int(limpia))
    return ids


class ProveedorMoodleDB:
    """
    Cliente ligero y de SOLO LECTURA contra MariaDB/MySQL de Moodle local.
    Abre conexiones cortas con timeout acotado para evitar saturar conexiones en KAMRUI E3B.
    """

    def __init__(self, config: ConfigAuth) -> None:
        self.config = config
        self.prefix = validar_prefijo_moodle(config.moodle_db_prefix)

    def _conectar(self):
        if pymysql is None:
            raise RuntimeError("PyMySQL no está instalado en el entorno Python.")
        kwargs: Dict[str, Any] = {
            "user": self.config.moodle_db_user,
            "password": self.config.moodle_db_password,
            "database": self.config.moodle_db_name,
            "charset": "utf8mb4",
            "connect_timeout": self.config.moodle_db_timeout_seg,
            "read_timeout": self.config.moodle_db_timeout_seg,
            "write_timeout": self.config.moodle_db_timeout_seg,
            "autocommit": True,
            "cursorclass": DictCursor,
        }
        if self.config.moodle_db_socket:
            kwargs["unix_socket"] = self.config.moodle_db_socket
        else:
            kwargs["host"] = self.config.moodle_db_host
            kwargs["port"] = self.config.moodle_db_port

        conn = pymysql.connect(**kwargs)
        with conn.cursor() as cur:
            cur.execute("SET SESSION TRANSACTION READ ONLY")
        return conn

    def verificar_conexion(self) -> bool:
        """Comprueba si MariaDB de Moodle responde y el usuario RO puede consultar."""
        if not self.config.db_configurada:
            return False
        conn = None
        try:
            conn = self._conectar()
            with conn.cursor() as cur:
                cur.execute(f"SELECT 1 AS ok FROM `{self.prefix}config` WHERE name = 'siteadmins' LIMIT 1")
                cur.fetchone()
            return True
        except Exception:
            return False
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass

    def _consultar_roles_en_cursor(self, cur, user_id: int) -> Set[str]:
        p = self.prefix
        sql_roles = (
            f"SELECT DISTINCT r.shortname "
            f"FROM `{p}role_assignments` ra "
            f"INNER JOIN `{p}role` r ON r.id = ra.roleid "
            f"INNER JOIN `{p}context` c ON c.id = ra.contextid "
            f"WHERE ra.userid = %s AND c.contextlevel IN (10, 40, 50)"
        )
        cur.execute(sql_roles, (user_id,))
        roles: Set[str] = {
            str(r["shortname"]).strip().lower()
            for r in (cur.fetchall() or [])
            if r and r.get("shortname")
        }

        cur.execute(f"SELECT value FROM `{p}config` WHERE name = 'siteadmins' LIMIT 1")
        row_admin = cur.fetchone()
        if row_admin and user_id in _parse_siteadmins(row_admin.get("value")):
            roles.add("siteadmin")

        return roles

    def _construir_usuario(self, row: Dict[str, Any], roles_moodle: Set[str]) -> UsuarioMoodle:
        rol_shiro = resolver_rol_shiro(
            roles_moodle,
            self.config.roles_admin,
            self.config.roles_docente,
        )
        return UsuarioMoodle(
            id=int(row["id"]),
            username=str(row.get("username") or "").strip(),
            email=str(row.get("email") or "").strip(),
            nombre_completo=_formatear_nombre(row),
            roles_moodle=tuple(sorted(roles_moodle)),
            rol_shiro=rol_shiro,
        )

    def autenticar(self, identificador: str, password: str) -> ResultadoAuthMoodle:
        """
        Autentica un usuario de Moodle por username o email y resuelve sus roles.
        Nunca expone detalles internos de la cuenta en caso de error; devuelve `motivo`
        para auditoría interna segura.
        """
        ident_norm = (identificador or "").strip().lower()
        if not ident_norm or not password:
            _verificacion_dummy_tiempo()
            return ResultadoAuthMoodle(ok=False, usuario=None, motivo="empty_credentials")

        p = self.prefix
        sql_user = (
            f"SELECT id, username, email, password, firstname, lastname, auth, "
            f"deleted, suspended, confirmed "
            f"FROM `{p}user` "
            f"WHERE (LOWER(username) = %s OR LOWER(email) = %s) AND deleted = 0 "
            f"LIMIT 2"
        )

        conn = None
        try:
            conn = self._conectar()
            with conn.cursor() as cur:
                cur.execute(sql_user, (ident_norm, ident_norm))
                filas = list(cur.fetchall() or [])

                if not filas:
                    _verificacion_dummy_tiempo()
                    return ResultadoAuthMoodle(ok=False, usuario=None, motivo="user_not_found")

                fila: Optional[Dict[str, Any]] = None
                if len(filas) == 1:
                    fila = filas[0]
                else:
                    for cand in filas:
                        if str(cand.get("username") or "").strip().lower() == ident_norm:
                            fila = cand
                            break
                    if fila is None:
                        _verificacion_dummy_tiempo()
                        return ResultadoAuthMoodle(ok=False, usuario=None, motivo="ambiguous_email")

                username = str(fila.get("username") or "").strip().lower()
                if username == "guest":
                    _verificacion_dummy_tiempo()
                    return ResultadoAuthMoodle(ok=False, usuario=None, motivo="guest_blocked")

                if int(fila.get("suspended") or 0) != 0:
                    _verificacion_dummy_tiempo()
                    return ResultadoAuthMoodle(ok=False, usuario=None, motivo="suspended")

                if int(fila.get("confirmed") or 0) != 1:
                    _verificacion_dummy_tiempo()
                    return ResultadoAuthMoodle(ok=False, usuario=None, motivo="unconfirmed")

                hash_guardado = str(fila.get("password") or "")
                if not es_hash_moodle_soportado(hash_guardado):
                    _verificacion_dummy_tiempo()
                    return ResultadoAuthMoodle(ok=False, usuario=None, motivo="unsupported_auth")

                if not verificar_hash_moodle(password, hash_guardado):
                    return ResultadoAuthMoodle(ok=False, usuario=None, motivo="bad_password")

                roles = self._consultar_roles_en_cursor(cur, int(fila["id"]))
                usuario = self._construir_usuario(fila, roles)
                return ResultadoAuthMoodle(ok=True, usuario=usuario, motivo="ok")
        except Exception as err:
            return ResultadoAuthMoodle(
                ok=False,
                usuario=None,
                motivo=f"db_error:{type(err).__name__}",
                error_conexion=True,
            )
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass

    def consultar_usuario_y_roles(self, moodle_user_id: int) -> Tuple[Optional[UsuarioMoodle], bool]:
        """
        Revalida periódicamente que un usuario de Moodle siga activo (deleted=0,
        suspended=0, confirmed=1) y actualiza sus roles vigentes.
        Devuelve (UsuarioMoodle | None, error_conexion: bool).
        """
        p = self.prefix
        sql = (
            f"SELECT id, username, email, firstname, lastname, deleted, suspended, confirmed "
            f"FROM `{p}user` WHERE id = %s LIMIT 1"
        )
        conn = None
        try:
            conn = self._conectar()
            with conn.cursor() as cur:
                cur.execute(sql, (int(moodle_user_id),))
                fila = cur.fetchone()
                if not fila:
                    return None, False
                username = str(fila.get("username") or "").strip().lower()
                if (
                    username == "guest"
                    or int(fila.get("deleted") or 0) != 0
                    or int(fila.get("suspended") or 0) != 0
                    or int(fila.get("confirmed") or 0) != 1
                ):
                    return None, False
                roles = self._consultar_roles_en_cursor(cur, int(fila["id"]))
                return self._construir_usuario(fila, roles), False
        except Exception:
            return None, True
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass
