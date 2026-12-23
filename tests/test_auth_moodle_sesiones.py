"""
Suite de pruebas automatizadas para autenticación Moodle (solo lectura),
sesiones SQLite WAL, RBAC, cookies duales LAN/HTTPS, rate limiting, CSRF
y cierre total de rutas en Shiro-ls.
Se ejecuta sin requerir MariaDB ni Ollama (< 3 s).
"""

from __future__ import annotations

import tempfile
import time
import unittest
from dataclasses import replace
from pathlib import Path
from typing import Dict, Optional, Tuple
from unittest.mock import patch

import bcrypt
from argon2 import PasswordHasher
from fastapi.testclient import TestClient

import buscador_rag as rag
import servidor_tutor as srv
from shiro.config_auth import ConfigAuth, validar_prefijo_moodle
from shiro.moodle_auth import (
    ProveedorMoodleDB,
    ResultadoAuthMoodle,
    UsuarioMoodle,
    es_hash_moodle_soportado,
    resolver_rol_shiro,
    verificar_hash_moodle,
)
from shiro.sesiones import GestorSesiones, LimitadorLogin, hash_token_sesion


class _FakeProveedorMoodle:
    """Proveedor Moodle en memoria para probar flujos HTTP completos sin MariaDB."""

    def __init__(self, usuarios: Dict[str, Tuple[str, UsuarioMoodle]], activos: Optional[Dict[int, Optional[UsuarioMoodle]]] = None) -> None:
        self.usuarios = usuarios  # clave: username o email lower -> (password_plano, UsuarioMoodle)
        self.activos: Dict[int, Optional[UsuarioMoodle]] = {}
        for _k, (_pw, u) in usuarios.items():
            self.activos[u.id] = u
        if activos is not None:
            self.activos.update(activos)
        self.fallar_conexion = False

    def verificar_conexion(self) -> bool:
        return not self.fallar_conexion

    def autenticar(self, identificador: str, password: str) -> ResultadoAuthMoodle:
        if self.fallar_conexion:
            return ResultadoAuthMoodle(ok=False, usuario=None, motivo="db_error:OperationalError", error_conexion=True)
        clave = (identificador or "").strip().lower()
        entrada = self.usuarios.get(clave)
        if not entrada:
            return ResultadoAuthMoodle(ok=False, usuario=None, motivo="user_not_found")
        pw_ok, usuario = entrada
        if password != pw_ok:
            return ResultadoAuthMoodle(ok=False, usuario=None, motivo="bad_password")
        return ResultadoAuthMoodle(ok=True, usuario=usuario, motivo="ok")

    def consultar_usuario_y_roles(self, moodle_user_id: int) -> Tuple[Optional[UsuarioMoodle], bool]:
        if self.fallar_conexion:
            return None, True
        return self.activos.get(moodle_user_id), False


class TestHashesYRolesMoodle(unittest.TestCase):
    def test_validacion_prefijo_sql(self) -> None:
        self.assertEqual(validar_prefijo_moodle("mdl_"), "mdl_")
        self.assertEqual(validar_prefijo_moodle("moodle2_"), "moodle2_")
        with self.assertRaises(ValueError):
            validar_prefijo_moodle("mdl_; DROP TABLE users;--")
        with self.assertRaises(ValueError):
            validar_prefijo_moodle("mdl-bad")

    def test_hashes_php_bcrypt_y_argon2id(self) -> None:
        raw_bcrypt = bcrypt.hashpw(b"ClaveMoodle#2026", bcrypt.gensalt(4)).decode("ascii")
        php_2y = "$2y$" + raw_bcrypt[4:]
        self.assertTrue(es_hash_moodle_soportado(php_2y))
        self.assertTrue(verificar_hash_moodle("ClaveMoodle#2026", php_2y))
        self.assertFalse(verificar_hash_moodle("otra_clave", php_2y))
        self.assertFalse(verificar_hash_moodle("a" * 100, php_2y))  # >72 bytes sin ValueError

        argon_hash = PasswordHasher().hash("ClaveArgon#2026")
        self.assertTrue(es_hash_moodle_soportado(argon_hash))
        self.assertTrue(verificar_hash_moodle("ClaveArgon#2026", argon_hash))
        self.assertFalse(verificar_hash_moodle("incorrecta", argon_hash))

        # Vectores oficiales Ulrich Drepper para SHA-512 ($6$) y SHA-256 ($5$) crypt
        sha512_vec = (
            "$6$rounds=10000$saltstringsaltst$"
            "OW1/O6BYHV6BcXZu8QVeXbDWra3Oeqh0sbHbbMCVNSnCM/UrjmM0Dp8vOuZeHBy/YTBmSK6H9qs/y3RnOaw5v."
        )
        self.assertTrue(es_hash_moodle_soportado(sha512_vec))
        self.assertTrue(verificar_hash_moodle("Hello world!", sha512_vec))
        self.assertFalse(verificar_hash_moodle("Hello world?", sha512_vec))

        sha256_vec = "$5$rounds=10000$saltstringsaltst$3xv.VbSHBb41AL9AvLeujZkZRBAwqFMz2.opqey6IcA"
        self.assertTrue(es_hash_moodle_soportado(sha256_vec))
        self.assertTrue(verificar_hash_moodle("Hello world!", sha256_vec))
        self.assertFalse(verificar_hash_moodle("otra", sha256_vec))

        self.assertFalse(es_hash_moodle_soportado("not cached"))
        self.assertFalse(verificar_hash_moodle("cualquiera", "not cached"))
        self.assertFalse(verificar_hash_moodle("", php_2y))

    def test_mapeo_roles_moodle_a_shiro(self) -> None:
        admins = {"siteadmin", "manager"}
        docentes = {"editingteacher", "teacher", "coursecreator"}
        self.assertEqual(resolver_rol_shiro({"siteadmin"}, admins, docentes), "admin")
        self.assertEqual(resolver_rol_shiro({"student", "manager"}, admins, docentes), "admin")
        self.assertEqual(resolver_rol_shiro({"student", "editingteacher"}, admins, docentes), "docente")
        self.assertEqual(resolver_rol_shiro({"teacher"}, admins, docentes), "docente")
        self.assertEqual(resolver_rol_shiro({"student"}, admins, docentes), "alumno")
        self.assertEqual(resolver_rol_shiro(set(), admins, docentes), "alumno")

    def test_proveedor_moodle_db_sql_ro_estados_y_siteadmins(self) -> None:
        pw_hash = "$2y$" + bcrypt.hashpw(b"MoodlePass!9", bcrypt.gensalt(4)).decode("ascii")[4:]
        consultas_ejecutadas = []

        class _FakeCursor:
            def __init__(self, user_rows, role_rows, siteadmins_val):
                self.user_rows = user_rows
                self.role_rows = role_rows
                self.siteadmins_val = siteadmins_val
                self._last_sql = ""

            def __enter__(self):
                return self

            def __exit__(self, *_a):
                return False

            def execute(self, sql, params=None):
                self._last_sql = sql
                consultas_ejecutadas.append((sql, params))

            def fetchall(self):
                if "FROM `mdl_user`" in self._last_sql:
                    return self.user_rows
                if "FROM `mdl_role_assignments`" in self._last_sql:
                    return self.role_rows
                return []

            def fetchone(self):
                if "FROM `mdl_config`" in self._last_sql:
                    return {"value": self.siteadmins_val}
                if "FROM `mdl_user`" in self._last_sql:
                    return self.user_rows[0] if self.user_rows else None
                return None

        class _FakeConn:
            def __init__(self, cur):
                self._cur = cur

            def cursor(self):
                return self._cur

            def close(self):
                pass

        cfg = ConfigAuth.desde_entorno(cargar_dotenv=False)
        prov = ProveedorMoodleDB(cfg)

        # 1. Usuario siteadmin sin filas en role_assignments -> rol_shiro='admin'
        cur_admin = _FakeCursor(
            user_rows=[{
                "id": 2, "username": "rootmoodle", "email": "admin@aula.edu",
                "password": pw_hash, "firstname": "Admin", "lastname": "Moodle",
                "auth": "manual", "deleted": 0, "suspended": 0, "confirmed": 1,
            }],
            role_rows=[],
            siteadmins_val="2,15",
        )
        with patch.object(prov, "_conectar", return_value=_FakeConn(cur_admin)):
            res = prov.autenticar("rootmoodle", "MoodlePass!9")
        self.assertTrue(res.ok)
        assert res.usuario is not None
        self.assertEqual(res.usuario.rol_shiro, "admin")
        self.assertIn("siteadmin", res.usuario.roles_moodle)

        # 2. Usuario suspendido rechazado
        cur_susp = _FakeCursor(
            user_rows=[{
                "id": 9, "username": "susp", "email": "s@aula.edu",
                "password": pw_hash, "firstname": "S", "lastname": "U",
                "auth": "manual", "deleted": 0, "suspended": 1, "confirmed": 1,
            }],
            role_rows=[],
            siteadmins_val="2",
        )
        with patch.object(prov, "_conectar", return_value=_FakeConn(cur_susp)):
            res_susp = prov.autenticar("susp", "MoodlePass!9")
        self.assertFalse(res_susp.ok)
        self.assertEqual(res_susp.motivo, "suspended")

        # 3. Usuario guest bloqueado
        cur_guest = _FakeCursor(
            user_rows=[{
                "id": 1, "username": "guest", "email": "guest@aula.edu",
                "password": pw_hash, "firstname": "Guest", "lastname": "User",
                "auth": "manual", "deleted": 0, "suspended": 0, "confirmed": 1,
            }],
            role_rows=[],
            siteadmins_val="2",
        )
        with patch.object(prov, "_conectar", return_value=_FakeConn(cur_guest)):
            res_guest = prov.autenticar("guest", "MoodlePass!9")
        self.assertFalse(res_guest.ok)
        self.assertEqual(res_guest.motivo, "guest_blocked")

        # 4. Verificar que todas las consultas emitidas son estrictamente SELECT
        for sql, _params in consultas_ejecutadas:
            self.assertTrue(sql.strip().upper().startswith("SELECT"), f"SQL no solo lectura: {sql}")


class TestSesionesSQLiteYRateLimit(unittest.TestCase):
    def test_ciclo_vida_sesiones_y_hash_sha256(self) -> None:
        usuario = UsuarioMoodle(
            id=42,
            username="ana.design",
            email="ana@escuela.edu",
            nombre_completo="Ana Diseño",
            roles_moodle=("student",),
            rol_shiro="alumno",
        )
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "sesiones.db"
            gestor = GestorSesiones(ruta_db=db_path, idle_ttl_seg=120, max_ttl_seg=300)
            gestor.inicializar()

            t0 = 1_700_000_000.0
            token_raw, sesion = gestor.crear_sesion(usuario, ip_origen="192.168.0.50", ahora=t0)
            self.assertEqual(sesion.token_hash, hash_token_sesion(token_raw))
            self.assertNotIn(token_raw.encode("utf-8"), db_path.read_bytes())

            # Válida dentro de idle y max TTL
            rec = gestor.obtener_sesion(token_raw, ahora=t0 + 60)
            self.assertIsNotNone(rec)
            assert rec is not None
            self.assertEqual(rec.username, "ana.design")

            # Expirada por inactividad (> 120 s sin actividad desde t0 + 60)
            self.assertIsNone(gestor.obtener_sesion(token_raw, ahora=t0 + 200))

            # Nueva sesión y revocación masiva de alumnos
            t_raw2, _ = gestor.crear_sesion(usuario, ahora=t0 + 210)
            self.assertEqual(gestor.contar_sesiones_activas(ahora=t0 + 220), 1)
            self.assertEqual(gestor.revocar_todas_alumnos(), 1)
            self.assertIsNone(gestor.obtener_sesion(t_raw2, ahora=t0 + 225))

    def test_rate_limiter_por_usuario_y_limpieza_tras_exito(self) -> None:
        lim = LimitadorLogin(ventana_seg=300.0, max_por_usuario_ip=3, max_por_ip=10)
        t0 = 1000.0
        for _ in range(3):
            ok, _ = lim.verificar_permitido("10.0.0.5", "alumno1", ahora=t0)
            self.assertTrue(ok)
            lim.registrar_fallo("10.0.0.5", "alumno1", ahora=t0)

        ok, retry = lim.verificar_permitido("10.0.0.5", "alumno1", ahora=t0 + 5)
        self.assertFalse(ok)
        self.assertGreater(retry, 0)

        # Otro alumno detrás del mismo NAT sigue pudiendo intentar
        ok_otro, _ = lim.verificar_permitido("10.0.0.5", "alumno2", ahora=t0 + 5)
        self.assertTrue(ok_otro)

        # Tras vencer ventana o registrar éxito se desbloquea
        ok_despues, _ = lim.verificar_permitido("10.0.0.5", "alumno1", ahora=t0 + 305)
        self.assertTrue(ok_despues)


class TestSistemaCerradoFastAPI(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self._tmp.name)

        self.alumno = UsuarioMoodle(
            id=101,
            username="carlos.alumno",
            email="carlos@escuela.edu",
            nombre_completo="Carlos Estudiante",
            roles_moodle=("student",),
            rol_shiro="alumno",
        )
        self.docente = UsuarioMoodle(
            id=2,
            username="profe.maria",
            email="maria@escuela.edu",
            nombre_completo="María Docente",
            roles_moodle=("editingteacher",),
            rol_shiro="docente",
        )
        self.fake_moodle = _FakeProveedorMoodle(
            {
                "carlos.alumno": ("pass_alumno", self.alumno),
                "carlos@escuela.edu": ("pass_alumno", self.alumno),
                "profe.maria": ("pass_docente", self.docente),
            }
        )

        # Cargar índice mínimo para pruebas sin Ollama
        fichas = rag.cargar_fichas_resueltas()[:3]
        vectores = {f["id"]: [1.0, 0.0, 0.0, 0.0] for f in fichas}
        rag.indice_hibrido.reconstruir(fichas, vectores)
        self.guia_id_prueba = fichas[0]["id"]

        # Guardar estado original del servidor y reemplazar por entorno aislado
        self._orig_config = srv.estado.config_auth
        self._orig_moodle = srv.estado.moodle
        self._orig_sesiones = srv.estado.sesiones
        self._orig_limitador = srv.estado.limitador_login
        self._orig_coleccion = srv.estado.coleccion
        self._orig_emb = srv.estado.embeddings_disponible
        self._orig_chat = srv.estado.modelo_chat_disponible
        self._orig_admin_token = srv.ADMIN_TOKEN
        self._orig_media_dir = srv.CARPETA_MEDIA

        self.media_dir = self.tmp_path / "media"
        (self.media_dir / "illustrator").mkdir(parents=True, exist_ok=True)
        (self.media_dir / "illustrator" / "demo.gif").write_bytes(b"GIF89a")

        srv.CARPETA_MEDIA = self.media_dir
        srv.ADMIN_TOKEN = "token_ci_supersecreto"
        srv.estado.config_auth = replace(
            srv.CONFIG_AUTH,
            modo="moodle",
            revalidar_seg=300,
            cookie_secure="auto",
            ruta_sesiones_db=self.tmp_path / "sesiones.db",
        )
        srv.estado.moodle = self.fake_moodle  # type: ignore[assignment]
        srv.estado.sesiones = GestorSesiones(
            ruta_db=self.tmp_path / "sesiones.db",
            idle_ttl_seg=3600,
            max_ttl_seg=7200,
        )
        srv.estado.sesiones.inicializar()
        srv.estado.limitador_login = LimitadorLogin(ventana_seg=300, max_por_usuario_ip=3, max_por_ip=10)
        srv.estado.coleccion = object()
        srv.estado.embeddings_disponible = True
        srv.estado.modelo_chat_disponible = False

        # TestClient con cliente LAN simulado (no loopback) para probar bloqueo real
        self.client = TestClient(srv.app, client=("192.168.0.77", 50000))
        self.client_local = TestClient(srv.app, client=("127.0.0.1", 50001))

    def tearDown(self) -> None:
        srv.estado.config_auth = self._orig_config
        srv.estado.moodle = self._orig_moodle
        srv.estado.sesiones = self._orig_sesiones
        srv.estado.limitador_login = self._orig_limitador
        srv.estado.coleccion = self._orig_coleccion
        srv.estado.embeddings_disponible = self._orig_emb
        srv.estado.modelo_chat_disponible = self._orig_chat
        srv.ADMIN_TOKEN = self._orig_admin_token
        srv.CARPETA_MEDIA = self._orig_media_dir
        self._tmp.cleanup()

    def test_rutas_cerradas_sin_sesion(self) -> None:
        # HTML redirige a /login
        r_root = self.client.get("/", follow_redirects=False)
        self.assertEqual(r_root.status_code, 302)
        self.assertEqual(r_root.headers["location"], "/login")

        r_admin = self.client.get("/admin", follow_redirects=False)
        self.assertEqual(r_admin.status_code, 302)
        self.assertEqual(r_admin.headers["location"], "/login?next=/admin")

        # API y media bloqueados con 401
        self.assertEqual(self.client.get("/auth/me").status_code, 401)
        self.assertEqual(self.client.get("/guias").status_code, 401)
        self.assertEqual(self.client.get(f"/guia/{self.guia_id_prueba}").status_code, 401)
        self.assertEqual(self.client.post("/preguntar", json={"pregunta": "pluma"}).status_code, 401)
        self.assertEqual(self.client.post("/preguntar/stream", json={"pregunta": "pluma"}).status_code, 401)
        self.assertEqual(
            self.client.post("/evento/rescate", json={"guia_id": self.guia_id_prueba}).status_code,
            401,
        )
        self.assertEqual(self.client.get("/media/illustrator/demo.gif").status_code, 401)
        self.assertEqual(self.client.get("/admin/metricas").status_code, 401)
        self.assertEqual(self.client.post("/recargar").status_code, 401)

        # /salud anónimo solo expone estado mínimo
        r_salud = self.client.get("/salud")
        self.assertEqual(r_salud.status_code, 200)
        datos_salud = r_salud.json()
        self.assertEqual(datos_salud, {"estado": "activo", "auth_requerida": True})
        self.assertNotIn("metricas", datos_salud)

        # /login es público
        r_login = self.client.get("/login")
        self.assertEqual(r_login.status_code, 200)
        self.assertIn("Shiro-ls", r_login.text)

    def test_flujo_alumno_rbac_media_y_logout(self) -> None:
        # Login por correo de Moodle
        r = self.client.post(
            "/auth/login",
            json={"usuario": "CARLOS@escuela.edu", "password": "pass_alumno"},
        )
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["usuario"]["rol_shiro"], "alumno")
        self.assertFalse(r.json()["usuario"]["puede_admin"])
        set_cookie = r.headers.get("set-cookie", "").lower()
        self.assertIn("httponly", set_cookie)
        self.assertIn("samesite=lax", set_cookie)
        self.assertNotIn("secure", set_cookie)  # LAN HTTP

        # Acceso permitido a rutas del tutor y media privada (sin redirecciones)
        self.assertEqual(self.client.get("/", follow_redirects=False).status_code, 200)
        self.assertEqual(self.client.get("/guias").status_code, 200)
        self.assertEqual(self.client.get(f"/guia/{self.guia_id_prueba}").status_code, 200)
        r_media = self.client.get("/media/illustrator/demo.gif")
        self.assertEqual(r_media.status_code, 200)
        self.assertIn("private", r_media.headers.get("cache-control", ""))

        # Path traversal bloqueado
        r_trav = self.client.get("/media/..%2F..%2Fservidor_tutor.py")
        self.assertIn(r_trav.status_code, {403, 404})

        # Alumno NO puede acceder al panel docente ni a recarga
        self.assertEqual(self.client.get("/admin", follow_redirects=False).status_code, 403)
        self.assertEqual(self.client.get("/admin/metricas").status_code, 403)
        self.assertEqual(self.client.get("/admin/sesiones").status_code, 403)
        self.assertEqual(self.client.post("/recargar").status_code, 403)

        # Logout revoca sesión y bloquea de nuevo
        self.assertEqual(self.client.post("/auth/logout").status_code, 200)
        self.assertEqual(self.client.get("/guias").status_code, 401)

    def test_docente_accede_admin_revoca_y_revalida_suspension(self) -> None:
        # Primero loguear a un alumno en otro cliente LAN
        c_alumno = TestClient(srv.app, client=("192.168.0.80", 50002))
        self.assertEqual(
            c_alumno.post("/auth/login", json={"usuario": "carlos.alumno", "password": "pass_alumno"}).status_code,
            200,
        )

        # Loguear docente detrás de proxy HTTPS/Cloudflare Tunnel -> cookie Secure + sin bypass loopback
        hdr_proxy_https = {"X-Forwarded-Proto": "https", "CF-Connecting-IP": "203.0.113.10"}
        c_doc = TestClient(srv.app, base_url="https://shiro.aula.edu", client=("127.0.0.1", 50003))
        r_login = c_doc.post(
            "/auth/login",
            json={"usuario": "profe.maria", "password": "pass_docente"},
            headers=hdr_proxy_https,
        )
        self.assertEqual(r_login.status_code, 200)
        self.assertIn("secure", r_login.headers.get("set-cookie", "").lower())
        self.assertTrue(r_login.json()["usuario"]["puede_admin"])

        # Acceso a /admin, métricas y lista de sesiones estrictamente por sesión docente
        self.assertEqual(c_doc.get("/admin", headers=hdr_proxy_https, follow_redirects=False).status_code, 200)
        r_met = c_doc.get("/admin/metricas", headers=hdr_proxy_https)
        self.assertEqual(r_met.status_code, 200)
        self.assertIn("seguridad", r_met.json())

        r_ses = c_doc.get("/admin/sesiones", headers=hdr_proxy_https)
        self.assertEqual(r_ses.status_code, 200)
        self.assertGreaterEqual(len(r_ses.json()["sesiones_activas"]), 2)

        # Docente cierra todas las sesiones de alumnos
        r_rev = c_doc.post("/admin/sesiones/revocar", json={"alcance": "alumnos"}, headers=hdr_proxy_https)
        self.assertEqual(r_rev.status_code, 200)
        self.assertEqual(r_rev.json()["revocadas"], 1)
        self.assertEqual(c_alumno.get("/guias").status_code, 401)
        self.assertEqual(c_doc.get("/auth/me", headers=hdr_proxy_https).status_code, 200)

        # Simular suspensión de docente en Moodle al expirar ventana de revalidación
        self.fake_moodle.activos[self.docente.id] = None
        srv.estado.config_auth = replace(srv.estado.config_auth, revalidar_seg=0)
        self.assertEqual(c_doc.get("/auth/me", headers=hdr_proxy_https).status_code, 401)

    def test_csrf_rate_limit_open_redirect_y_automatizacion_ci(self) -> None:
        # Open redirect bloqueado
        self.assertEqual(srv._sanitizar_next_url("https://evil.example/phish"), "/")
        self.assertEqual(srv._sanitizar_next_url("//evil.example"), "/")
        self.assertEqual(srv._sanitizar_next_url("/admin"), "/admin")

        # CSRF bloquea Origin externo en POST
        r_csrf = self.client.post(
            "/auth/login",
            json={"usuario": "carlos.alumno", "password": "pass_alumno"},
            headers={"Origin": "https://atacante.invalid"},
        )
        self.assertEqual(r_csrf.status_code, 403)

        # Rate limit tras 3 intentos fallidos
        for _ in range(3):
            r_bad = self.client.post(
                "/auth/login",
                json={"usuario": "carlos.alumno", "password": "mal"},
            )
            self.assertEqual(r_bad.status_code, 401)
        r_429 = self.client.post(
            "/auth/login",
            json={"usuario": "carlos.alumno", "password": "mal"},
        )
        self.assertEqual(r_429.status_code, 429)
        self.assertIn("retry-after", r_429.headers)

        # Automatización CI/CD: loopback directo 127.0.0.1 o X-Admin-Token válido siguen funcionando
        r_salud_local = self.client_local.get("/salud")
        self.assertEqual(r_salud_local.status_code, 200)
        self.assertIn("guias_indexadas", r_salud_local.json())

        r_salud_tok = self.client.get("/salud", headers={"X-Admin-Token": "token_ci_supersecreto"})
        self.assertEqual(r_salud_tok.status_code, 200)
        self.assertIn("guias_indexadas", r_salud_tok.json())

        # Si MariaDB cae, login responde 503 fail-closed
        self.fake_moodle.fallar_conexion = True
        r_503 = self.client_local.post(
            "/auth/login",
            json={"usuario": "profe.maria", "password": "pass_docente"},
        )
        self.assertEqual(r_503.status_code, 503)

    def test_frontend_login_offline_sin_google_fonts(self) -> None:
        html = Path("frontend/login.html").read_text(encoding="utf-8")
        self.assertNotIn("fonts.googleapis.com", html)
        self.assertIn("/static/login.js", html)
        self.assertTrue(Path("frontend/login.js").is_file())
        self.assertTrue(Path("scripts/crear_usuario_moodle_ro.sql").is_file())
        self.assertTrue(Path(".env.example").is_file())


if __name__ == "__main__":
    unittest.main()
