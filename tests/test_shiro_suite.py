"""
Suite de pruebas automatizadas de Shiro-ls (compatible con unittest y pytest).
Se ejecuta sin requerir Ollama (< 3 s) y valida integridad de los 3 programas Adobe,
búsqueda híbrida, sinónimos bilingües, typos, seguridad, caché, media y telemetría.
"""

from __future__ import annotations

import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import numpy as np
from fastapi import HTTPException
from starlette.requests import Request

import buscador_rag as rag
import servidor_tutor as srv
from shiro.sinonimos import (
    buscar_match_typo,
    detectar_programa_en_consulta,
    distancia_edicion_le_1,
    expandir_consulta_sinonimos,
)
from shiro.telemetria import TelemetriaAula


class TestDatosYEsquemas(unittest.TestCase):
    def test_integridad_tres_programas_adobe(self) -> None:
        reporte = rag.validar_integridad_datos(lanzar_si_falla=True)
        self.assertTrue(reporte["valido"])
        self.assertGreaterEqual(reporte["total_guias"], 150)
        self.assertGreaterEqual(reporte["total_pasos_base"], 40)

        fichas = rag.cargar_fichas_resueltas()
        programas = {f["programa"] for f in fichas}
        self.assertEqual(programas, {"illustrator", "photoshop", "indesign"})


class TestTokenizadorSinonimosYTypos(unittest.TestCase):
    def test_terminos_genericos_sin_desajustes_stemming(self) -> None:
        for raw in rag._TERMINOS_GENERICOS_CRUDOS:
            self.assertIn(rag._stem_es(raw), rag.TERMINOS_GENERICOS_DISENO)

        toks = [t for t in rag.tokenizar_es("crear nuevo documento") if t not in rag.TERMINOS_GENERICOS_DISENO]
        self.assertEqual(toks, ["nuevo", "document"])

    def test_expansion_bilingue_adobe(self) -> None:
        exp, activados = expandir_consulta_sinonimos(rag.normalizar_texto("como hacer clipping mask"))
        self.assertIn("mascara recorte", exp)
        self.assertIn("clipping mask", activados)

        exp_ps, _ = expandir_consulta_sinonimos(rag.normalizar_texto("content aware fill"))
        self.assertIn("segun contenido", exp_ps)

        exp_id, _ = expandir_consulta_sinonimos(rag.normalizar_texto("text wrap en indesign"))
        self.assertIn("cenir texto", exp_id)

    def test_deteccion_programa_en_consulta(self) -> None:
        self.assertEqual(detectar_programa_en_consulta("como usar la pluma en photoshop"), "photoshop")
        self.assertEqual(detectar_programa_en_consulta("numerar paginas en indesing"), "indesign")
        self.assertEqual(detectar_programa_en_consulta("buscatrazos en ilustrator"), "illustrator")
        self.assertIsNone(detectar_programa_en_consulta("diferencia entre illustrator y photoshop"))

    def test_distancia_edicion_y_typo(self) -> None:
        self.assertTrue(distancia_edicion_le_1("buscatrazos", "buscatrasos"))
        self.assertTrue(distancia_edicion_le_1("contornos", "contronos"))
        self.assertFalse(distancia_edicion_le_1("pluma", "pincel"))
        self.assertEqual(buscar_match_typo("buscatrasos", {"buscatrazos", "degradado"}), "buscatrazos")


class TestAlmacenVectoresEIndice(unittest.TestCase):
    def test_almacen_npz_incremental_y_huerfanos(self) -> None:
        fichas = rag.cargar_fichas_resueltas()[:4]
        llamadas = []

        def fake_embed(docs):
            llamadas.append(len(docs))
            return [[0.5, 0.5, 0.5, 0.5] for _ in docs]

        with tempfile.TemporaryDirectory() as tmp:
            almacen = rag.inicializar_almacen_vectores(Path(tmp))
            with patch.object(rag, "cargar_fichas_resueltas", return_value=fichas), \
                 patch.object(rag, "obtener_embeddings_lote", side_effect=fake_embed):
                self.assertEqual(rag.indexar_base_datos(almacen), 4)
                self.assertEqual(llamadas, [4])

                # Recarga sin cambios -> 0 embeddings
                self.assertEqual(rag.indexar_base_datos(almacen), 4)
                self.assertEqual(llamadas, [4])

                # Cambio solo en media -> 0 embeddings
                fichas_mod = json.loads(json.dumps(fichas))
                fichas_mod[0]["pasos"][0]["media"] = "media/illustrator/nuevo.mp4"
                with patch.object(rag, "cargar_fichas_resueltas", return_value=fichas_mod):
                    rag.indexar_base_datos(almacen)
                self.assertEqual(llamadas, [4])

                # Cambio semántico -> 1 embedding
                fichas_sem = json.loads(json.dumps(fichas))
                fichas_sem[0]["titulo"] = "Guía modificada semánticamente"
                with patch.object(rag, "cargar_fichas_resueltas", return_value=fichas_sem):
                    rag.indexar_base_datos(almacen)
                self.assertEqual(llamadas, [4, 1])

                # Huérfano eliminado
                with patch.object(rag, "cargar_fichas_resueltas", return_value=fichas[:3]):
                    self.assertEqual(rag.indexar_base_datos(almacen), 3)
                self.assertEqual(almacen.count(), 3)


class TestSeguridadCacheMediaYTelemetria(unittest.TestCase):
    def _req(self, host: str, headers=None) -> Request:
        raw = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
        return Request({"type": "http", "client": (host, 12345), "headers": raw})

    def test_acceso_admin_bloquea_proxy_sin_token(self) -> None:
        orig_token = srv.ADMIN_TOKEN
        try:
            srv.ADMIN_TOKEN = "clave_docente"
            srv._verificar_acceso_admin(self._req("127.0.0.1"), None)
            srv._verificar_acceso_admin(self._req("127.0.0.1", {"CF-Connecting-IP": "1.2.3.4"}), "clave_docente")
            with self.assertRaises(HTTPException) as ctx1:
                srv._verificar_acceso_admin(self._req("127.0.0.1", {"CF-Connecting-IP": "1.2.3.4"}), None)
            self.assertEqual(ctx1.exception.status_code, 403)
            with self.assertRaises(HTTPException) as ctx2:
                srv._verificar_acceso_admin(self._req("192.168.0.44"), "mal_token")
            self.assertEqual(ctx2.exception.status_code, 403)
        finally:
            srv.ADMIN_TOKEN = orig_token

    def test_cache_media_prioriza_mp4_sobre_gif(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p_gif = Path(tmp) / "clip.gif"
            p_mp4 = Path(tmp) / "clip.mp4"
            p_gif.write_bytes(b"GIF89a")
            p_mp4.write_bytes(b"\x00\x00\x00\x18ftypmp42")
            cm = srv.CacheMedia(ttl_segundos=15.0)
            ruta, existe, tipo = cm.resolver(str(p_gif))
            self.assertTrue(existe)
            self.assertEqual(tipo, "video")
            self.assertTrue(ruta.endswith(".mp4"))

    def test_preguntar_sobre_paso_y_telemetria(self) -> None:
        fichas = rag.cargar_fichas_resueltas()
        vectores = {f["id"]: [1.0, 0.0, 0.0, 0.0] for f in fichas}
        rag.indice_hibrido.reconstruir(fichas, vectores)
        srv.estado.coleccion = object()
        srv.estado.modelo_chat_disponible = False

        resp = asyncio.run(
            srv.preguntar_sobre_paso(
                srv.SolicitudPreguntaPaso(
                    guia_id="ai_001",
                    paso_indice=1,
                    pregunta="que pasa si no funciona la tecla v",
                )
            )
        )
        self.assertFalse(resp.desde_ia)
        self.assertTrue(len(resp.respuesta) > 10)

        with tempfile.TemporaryDirectory() as tmp:
            tel = TelemetriaAula(Path(tmp) / "tel.db")
            tel.inicializar()
            tel.registrar_consulta("illustrator", "como hacer algo", "como hacer algo", True, "ai_001", "Flecha negra", 92.5)
            tel.registrar_consulta("photoshop", "herramienta inventada", "herramienta inventada", False, None, None, 21.0)
            tel.registrar_rescate("illustrator", "ai_001", "Flecha negra", "Activar flecha", None)
            res = tel.obtener_resumen(dias=7)
            self.assertEqual(res["totales"]["consultas"], 2)
            self.assertEqual(res["totales"]["sin_guia"], 1)
            self.assertEqual(res["totales"]["rescates_abiertos"], 1)
            self.assertEqual(len(res["sin_respuesta"]), 1)

    def test_frontend_offline_sin_google_fonts(self) -> None:
        html = Path("frontend/index.html").read_text(encoding="utf-8")
        css = Path("frontend/styles.css").read_text(encoding="utf-8")
        self.assertNotIn("fonts.googleapis.com", html)
        self.assertNotIn("fonts.googleapis.com", css)
        self.assertNotIn("reload-guides-btn", html)
        self.assertTrue(Path("frontend/fonts/plus-jakarta-sans-latin.woff2").is_file())
        self.assertTrue(Path("frontend/fonts/plus-jakarta-sans-latin-ext.woff2").is_file())
        self.assertTrue(Path("frontend/admin.html").is_file())


if __name__ == "__main__":
    unittest.main()
