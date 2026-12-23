"""
Servidor API del Tutor Visual de Adobe — FastAPI Async + RAG Híbrido + SSE Streaming
------------------------------------------------------------------------------------
En 3 líneas, ¿qué hace este archivo?
1. Expone una API asíncrona con FastAPI sobre el motor RAG híbrido (bge-m3 + BM25F español),
   entregando la guía interactiva en ~18 ms y transmitiendo la orientación de qwen2.5:3b por SSE.
2. Optimiza Ollama (cliente persistente 127.0.0.1, num_ctx=1024, keep_alive=30m, warm-up
   en segundo plano, control de concurrencia y caché LRU de aula para consultas repetidas).
3. Sirve la interfaz conversacional minimalista, un catálogo ligero (/guias) para menús
   desplegables y los archivos .gif con caché de navegador de 7 días.
"""

from __future__ import annotations

import asyncio
import copy
import hmac
import os
import socket
import time
from collections import OrderedDict
from collections.abc import AsyncIterable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Any, Dict, List, Literal, Optional, Tuple
from urllib.parse import quote, urlsplit

import numpy as np
import ollama
import uvicorn
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from fastapi.sse import EventSourceResponse, ServerSentEvent
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from buscador_rag import (
    EMBED_KEEP_ALIVE,
    MODELO_EMBEDDINGS,
    OLLAMA_HOST,
    OLLAMA_NUM_THREAD,
    UMBRAL_ALTERNATIVA,
    UMBRAL_SIMILITUD,
    buscar_guias_con_vector_async,
    crear_cliente_ollama_async,
    detectar_rama_recomendada,
    indexar_base_datos,
    indice_hibrido,
    inicializar_almacen_vectores,
    listar_modelos_ollama,
    normalizar_texto,
    obtener_guia_por_id,
    verificar_ollama,
)
from shiro.config_auth import ConfigAuth
from shiro.moodle_auth import ProveedorMoodleDB
from shiro.sesiones import GestorSesiones, LimitadorLogin, SesionActiva
from shiro.telemetria import TelemetriaAula

CONFIG_AUTH = ConfigAuth.desde_entorno()


# ==============================================================================
# CONFIGURACIÓN OPTIMIZADA PARA KAMRUI E3B (Ryzen 5 7530U · 6C/12T · 16 GB RAM)
# ==============================================================================
MODELO_CHAT = os.getenv("TUTOR_MODELO_CHAT", "qwen2.5:3b")
CHAT_KEEP_ALIVE = os.getenv("TUTOR_CHAT_KEEP_ALIVE", "60m")
CHAT_NUM_THREAD = int(os.getenv("TUTOR_NUM_THREAD", str(OLLAMA_NUM_THREAD)))  # 6 núcleos físicos Zen 3
# Prompt + few-shot + ficha + 85 tokens salida < 380 tokens: num_ctx=512 reduce tráfico KV en LPDDR4X
CHAT_NUM_CTX = int(os.getenv("TUTOR_CHAT_NUM_CTX", "512"))
CHAT_NUM_BATCH = int(os.getenv("TUTOR_CHAT_NUM_BATCH", "256"))
CHAT_NUM_PREDICT = int(os.getenv("TUTOR_CHAT_NUM_PREDICT", "85"))

# En CPU (LPDDR4X 16 GB, TDP 15-28 W), 1 inferencia LLM a la vez rinde más y evita throttling;
# si la cola supera LLM_MAX_ESPERA_COLA_SEG, el alumno recibe respaldo factual inmediato sin bloqueo.
MAX_CONCURRENCIA_LLM = int(os.getenv("TUTOR_MAX_CONCURRENCIA_LLM", "1"))
MAX_CONCURRENCIA_EMBED = int(os.getenv("TUTOR_MAX_CONCURRENCIA_EMBED", "2"))
LLM_MAX_ESPERA_COLA_SEG = float(os.getenv("TUTOR_LLM_MAX_ESPERA_COLA_SEG", "3.5"))

# Caché de aula para toda una clase (1 hora, 512 respuestas en RAM < 5 MB)
CACHE_CAPACIDAD = int(os.getenv("TUTOR_CACHE_CAPACIDAD", "512"))
CACHE_TTL_SEG = float(os.getenv("TUTOR_CACHE_TTL_SEG", "3600"))
# Caché LLM de 2 niveles: semántica (coseno >= 0.93) + por (programa, guia_id, rama_id)
CACHE_SEMANTICA_UMBRAL = float(os.getenv("TUTOR_CACHE_SEMANTICA_UMBRAL", "0.93"))
CACHE_POR_GUIA_ACTIVO = os.getenv("TUTOR_CACHE_POR_GUIA", "1").strip().lower() not in {"0", "false", "no"}
MARGEN_AMBIGUEDAD = float(os.getenv("TUTOR_MARGEN_AMBIGUEDAD", "0.06"))

CARPETA_MEDIA = Path("media")
CARPETA_FRONTEND = Path("frontend")
HOST_SERVIDOR = os.getenv("TUTOR_HOST", "0.0.0.0")
PUERTO_SERVIDOR = int(os.getenv("TUTOR_PUERTO", "8000"))
ADMIN_TOKEN = os.getenv("TUTOR_ADMIN_TOKEN", "").strip()
HOSTS_LOCALES_ADMIN = {"127.0.0.1", "::1", "localhost"}
HEADERS_PROXY_EXTERNO = (
    "cf-connecting-ip",
    "cf-ray",
    "cf-visitor",
    "x-forwarded-for",
    "x-real-ip",
    "forwarded",
)

ProgramaValido = Literal["illustrator", "photoshop", "indesign", "todos"]
PROGRAMAS_PERMITIDOS = {"illustrator", "photoshop", "indesign", "todos"}

# Prompt sobrio + few-shot para qwen2.5:3b: máxima fidelidad factual, tono natural y cero alucinaciones
SYSTEM_PROMPT = """Eres el tutor de diseño digital de Adobe (Illustrator, Photoshop e InDesign).
Responde en español natural y cercano, en 1 o 2 oraciones breves (máximo 40 palabras).
Reglas obligatorias:
1. Copia el nombre de la Guía, la Ruta exacta y el Atajo tal cual aparecen en la FICHA. Jamás inventes letras de atajo ni menús que no estén en la FICHA.
2. No describas gestos ni pasos adicionales: el estudiante seguirá la guía visual interactiva.
3. Si la ficha incluye un botón recomendado, dile exactamente qué botón elegir en la guía."""

SYSTEM_PROMPT_DESAMBIGUACION = """Eres el tutor de diseño digital de Adobe (Illustrator, Photoshop e InDesign).
El estudiante hizo una consulta que podría corresponder a 2 guías parecidas.
Responde en español natural y breve (máximo 50 palabras, 2 oraciones):
1. Indica por qué usar la Guía principal (citando su nombre y atajo exacto si existe).
2. En una frase corta, aclara cuándo preferir la Alternativa cercana sin inventar menús ni atajos."""

SYSTEM_PROMPT_PASO = """Eres el tutor de Adobe (Illustrator, Photoshop e InDesign) ayudando a un estudiante en un paso específico.
Responde en español claro, cercano y breve (máximo 55 palabras, 2 o 3 oraciones).
Reglas obligatorias:
1. Basa tu respuesta ÚNICAMENTE en la información del PASO ACTUAL, el AVISO DE RESCATE y el CONSEJO DEL PROFE proporcionados.
2. Si la duda no está cubierta en ese contexto, dilo con honestidad y sugiere consultar con el profesor sin inventar menús ni atajos."""

FEW_SHOT_EJEMPLOS: List[Dict[str, str]] = [
    {
        "role": "user",
        "content": (
            'Pregunta: "como recortar una foto"\n'
            "FICHA:\n"
            "Guía: Herramienta Recortar\n"
            "Ruta exacta: Barra de herramientas izquierda > Recortar\n"
            "Atajo: C"
        ),
    },
    {
        "role": "assistant",
        "content": (
            "Para eso usa la **Herramienta Recortar** (atajo **C**), ubicada en la barra de herramientas izquierda. "
            "Sigue los pasos de la guía interactiva."
        ),
    },
    {
        "role": "user",
        "content": (
            'Pregunta: "como exportar mi proyecto para web"\n'
            "FICHA:\n"
            "Guía: Exportar archivo final (PNG, JPG y PDF)\n"
            "Ruta exacta: Archivo > Exportar > Exportar como\n"
            'Botón recomendado en la guía: "Imagen ligera para pantalla (PNG o JPG)"'
        ),
    },
    {
        "role": "assistant",
        "content": (
            "Usa **Exportar archivo final (PNG, JPG y PDF)** desde **Archivo > Exportar > Exportar como**. "
            'En la guía interactiva elige la opción **"Imagen ligera para pantalla (PNG o JPG)"**.'
        ),
    },
]


# ==============================================================================
# CACHÉS EN MEMORIA (RESPUESTAS DE AULA + EXISTENCIA DE MEDIA)
# ==============================================================================
@dataclass
class _EntradaCacheRespuesta:
    timestamp: float
    payload: Dict[str, Any]


class CacheRespuestas:
    """Caché LRU con TTL para consultas repetidas en salón de clases."""

    def __init__(self, capacidad: int = 128, ttl_segundos: float = 600.0) -> None:
        self.capacidad = capacidad
        self.ttl_segundos = ttl_segundos
        self._datos: OrderedDict[Tuple[str, str, bool], _EntradaCacheRespuesta] = OrderedDict()

    def get(self, clave: Tuple[str, str, bool]) -> Optional[Dict[str, Any]]:
        entrada = self._datos.get(clave)
        if entrada is None:
            return None
        if (time.monotonic() - entrada.timestamp) > self.ttl_segundos:
            self._datos.pop(clave, None)
            return None
        self._datos.move_to_end(clave)
        return copy.deepcopy(entrada.payload)

    def set(self, clave: Tuple[str, str, bool], payload: Dict[str, Any]) -> None:
        self._datos[clave] = _EntradaCacheRespuesta(
            timestamp=time.monotonic(),
            payload=copy.deepcopy(payload),
        )
        self._datos.move_to_end(clave)
        if len(self._datos) > self.capacidad:
            self._datos.popitem(last=False)

    def clear(self) -> None:
        self._datos.clear()

    def __len__(self) -> int:
        return len(self._datos)


class CacheMedia:
    """
    Evita llamadas repetitivas a Path.is_file() en disco con refresco cada 15 s
    y resuelve automáticamente formatos modernos en prioridad: .mp4 -> .webm -> .webp -> .gif.
    """

    PRIORIDAD_EXT = (".mp4", ".webm", ".webp", ".gif")
    EXT_VIDEO = {".mp4", ".webm"}

    def __init__(self, ttl_segundos: float = 15.0) -> None:
        self.ttl_segundos = ttl_segundos
        self._datos: Dict[str, Tuple[float, str, bool, str]] = {}

    def resolver(self, ruta_limpia: str) -> Tuple[str, bool, str]:
        """Devuelve (ruta_resuelta, existe, media_tipo: 'video'|'image')."""
        ahora = time.monotonic()
        registro = self._datos.get(ruta_limpia)
        if registro is not None and (ahora - registro[0]) < self.ttl_segundos:
            return registro[1], registro[2], registro[3]

        p = Path(ruta_limpia)
        ruta_final = ruta_limpia
        existe = False
        media_tipo = "video" if p.suffix.lower() in self.EXT_VIDEO else "image"

        for ext in self.PRIORIDAD_EXT:
            candidato = p.with_suffix(ext)
            if candidato.is_file():
                ruta_final = str(candidato).replace("\\", "/").lstrip("/")
                existe = True
                media_tipo = "video" if ext in self.EXT_VIDEO else "image"
                break

        if not existe and p.is_file():
            existe = True

        self._datos[ruta_limpia] = (ahora, ruta_final, existe, media_tipo)
        return ruta_final, existe, media_tipo

    def existe(self, ruta_limpia: str) -> bool:
        _ruta, ok, _tipo = self.resolver(ruta_limpia)
        return ok

    def clear(self) -> None:
        self._datos.clear()


@dataclass
class _EntradaSemanticaLLM:
    timestamp: float
    vector_norm: np.ndarray
    mensaje_ia: str


class CacheOrientacionLLM:
    """
    Caché de 2 niveles para la orientación generada por qwen2.5:3b en aula:
    - Nivel 1A (Semántica): reutiliza la orientación si el vector de pregunta tiene
      similitud coseno >= umbral_semantico dentro del mismo (programa, guia_id, rama_id).
    - Nivel 1B (Por guía + rama): para consultas inequívocas (sin empate cercano entre guías),
      reutiliza la orientación ya generada para (programa, guia_id, rama_id) ante cualquier paráfrasis.
    """

    def __init__(
        self,
        capacidad_guias: int = 512,
        max_vectores_por_clave: int = 6,
        ttl_segundos: float = 3600.0,
        umbral_semantico: float = 0.93,
    ) -> None:
        self.capacidad_guias = capacidad_guias
        self.max_vectores_por_clave = max_vectores_por_clave
        self.ttl_segundos = ttl_segundos
        self.umbral_semantico = umbral_semantico
        self._por_guia: OrderedDict[Tuple[str, str, str], Tuple[float, str]] = OrderedDict()
        self._semantico: OrderedDict[Tuple[str, str, str], List[_EntradaSemanticaLLM]] = OrderedDict()

    @staticmethod
    def _normalizar_vector(vector: Optional[List[float]]) -> Optional[np.ndarray]:
        if not vector:
            return None
        arr = np.asarray(vector, dtype=np.float32)
        norma = float(np.linalg.norm(arr))
        if norma <= 0.0:
            return None
        return arr / norma

    def buscar(
        self,
        programa: str,
        guia_id: str,
        rama_id: Optional[str],
        vector_pregunta: Optional[List[float]],
        permitir_por_guia: bool = True,
    ) -> Optional[Tuple[str, str]]:
        """
        Devuelve (mensaje_ia, origen) donde origen es 'semantica' o 'guia', o None si hay miss.
        """
        ahora = time.monotonic()
        clave = (programa, guia_id, rama_id or "")

        # 1A. Coincidencia semántica sobre el vector de consulta (siempre segura: misma guía y rama)
        q_norm = self._normalizar_vector(vector_pregunta)
        if q_norm is not None and clave in self._semantico:
            vigentes = [
                e for e in self._semantico[clave]
                if (ahora - e.timestamp) <= self.ttl_segundos
            ]
            if vigentes:
                self._semantico[clave] = vigentes
                self._semantico.move_to_end(clave)
                mejor_sim = -1.0
                mejor_msg = ""
                for entrada in vigentes:
                    if entrada.vector_norm.shape == q_norm.shape:
                        sim = float(np.dot(entrada.vector_norm, q_norm))
                        if sim > mejor_sim:
                            mejor_sim = sim
                            mejor_msg = entrada.mensaje_ia
                if mejor_sim >= self.umbral_semantico and mejor_msg:
                    return mejor_msg, "semantica"
            else:
                self._semantico.pop(clave, None)

        # 1B. Caché directa por (programa, guia_id, rama_id) para consultas inequívocas en clase
        if permitir_por_guia and CACHE_POR_GUIA_ACTIVO and clave in self._por_guia:
            ts, msg = self._por_guia[clave]
            if (ahora - ts) <= self.ttl_segundos:
                self._por_guia.move_to_end(clave)
                return msg, "guia"
            self._por_guia.pop(clave, None)

        return None

    def guardar(
        self,
        programa: str,
        guia_id: str,
        rama_id: Optional[str],
        vector_pregunta: Optional[List[float]],
        mensaje_ia: str,
        guardar_por_guia: bool = True,
    ) -> None:
        texto = (mensaje_ia or "").strip()
        if not texto:
            return
        ahora = time.monotonic()
        clave = (programa, guia_id, rama_id or "")

        if guardar_por_guia and CACHE_POR_GUIA_ACTIVO:
            self._por_guia[clave] = (ahora, texto)
            self._por_guia.move_to_end(clave)
            if len(self._por_guia) > self.capacidad_guias:
                self._por_guia.popitem(last=False)

        q_norm = self._normalizar_vector(vector_pregunta)
        if q_norm is not None:
            lista = self._semantico.get(clave, [])
            lista = [e for e in lista if (ahora - e.timestamp) <= self.ttl_segundos]
            lista.append(_EntradaSemanticaLLM(timestamp=ahora, vector_norm=q_norm, mensaje_ia=texto))
            if len(lista) > self.max_vectores_por_clave:
                lista = lista[-self.max_vectores_por_clave :]
            self._semantico[clave] = lista
            self._semantico.move_to_end(clave)
            if len(self._semantico) > self.capacidad_guias:
                self._semantico.popitem(last=False)

    def clear(self) -> None:
        self._por_guia.clear()
        self._semantico.clear()

    def __len__(self) -> int:
        return max(len(self._por_guia), len(self._semantico))


# Estado compartido gestionado en el ciclo de vida de FastAPI
class EstadoServidor:
    def __init__(self) -> None:
        self.coleccion: Any = None
        self.cliente_ollama: Optional[ollama.AsyncClient] = None
        self.semaforo_llm: asyncio.Semaphore = asyncio.Semaphore(MAX_CONCURRENCIA_LLM)
        self.semaforo_embed: asyncio.Semaphore = asyncio.Semaphore(MAX_CONCURRENCIA_EMBED)
        self.lock_recarga: asyncio.Lock = asyncio.Lock()
        self.embeddings_disponible: bool = False
        self.modelo_chat_disponible: bool = False
        self.cache_respuestas: CacheRespuestas = CacheRespuestas(
            capacidad=CACHE_CAPACIDAD,
            ttl_segundos=CACHE_TTL_SEG,
        )
        self.cache_orientacion: CacheOrientacionLLM = CacheOrientacionLLM(
            capacidad_guias=CACHE_CAPACIDAD,
            ttl_segundos=CACHE_TTL_SEG,
            umbral_semantico=CACHE_SEMANTICA_UMBRAL,
        )
        self.cache_media: CacheMedia = CacheMedia(ttl_segundos=15.0)
        self.telemetria: TelemetriaAula = TelemetriaAula()
        self.config_auth: ConfigAuth = CONFIG_AUTH
        self.moodle: ProveedorMoodleDB = ProveedorMoodleDB(CONFIG_AUTH)
        self.sesiones: GestorSesiones = GestorSesiones(
            ruta_db=CONFIG_AUTH.ruta_sesiones_db,
            idle_ttl_seg=CONFIG_AUTH.sesion_idle_seg,
            max_ttl_seg=CONFIG_AUTH.sesion_max_seg,
        )
        self.limitador_login: LimitadorLogin = LimitadorLogin()
        self.moodle_db_disponible: bool = False
        self.total_consultas: int = 0
        self.cache_hits: int = 0
        self.llm_cache_hits: int = 0
        self.llm_llamadas: int = 0
        self.fallbacks_por_cola: int = 0
        self.suma_busqueda_ms: float = 0.0
        self.tarea_warmup: Optional[asyncio.Task] = None


estado = EstadoServidor()


def _detectar_ip_lan() -> Optional[str]:
    """Detecta la IP local de la red Ethernet/LAN para compartir con el aula."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return None


# ==============================================================================
# UTILIDADES: MODELOS, MEDIA Y CONTEXTO COMPACTO PARA EL LLM
# ==============================================================================
def verificar_modelo_chat() -> bool:
    """Comprueba si el modelo de chat (qwen2.5:3b) está descargado en Ollama."""
    try:
        nombres = listar_modelos_ollama()
        return any(MODELO_CHAT in nombre for nombre in nombres)
    except Exception:
        return False


def _actualizar_media_en_pasos_inplace(pasos: List[Dict[str, Any]]) -> None:
    """Actualiza 'media_url', 'media_existe' y 'media_tipo' in-place desde CacheMedia."""
    for bloque in pasos:
        if bloque.get("tipo") == "bifurcacion":
            for rama in bloque.get("ramas", []):
                _actualizar_media_en_pasos_inplace(rama.get("pasos", []))
        else:
            ruta_relativa = bloque.get("media", "")
            if ruta_relativa:
                ruta_limpia = ruta_relativa.replace("\\", "/").lstrip("/")
                ruta_resuelta, existe, media_tipo = estado.cache_media.resolver(ruta_limpia)
                bloque["media_url"] = f"/{ruta_resuelta}"
                bloque["media_existe"] = existe
                bloque["media_tipo"] = media_tipo
            else:
                bloque["media_url"] = None
                bloque["media_existe"] = False
                bloque["media_tipo"] = "image"


def preparar_media_en_pasos(pasos: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Enriquece pasos y ramas con 'media_url' y 'media_existe' usando caché ligera."""
    pasos_enriquecidos = copy.deepcopy(pasos)
    _actualizar_media_en_pasos_inplace(pasos_enriquecidos)
    return pasos_enriquecidos


def preparar_ficha_para_web(ficha: Dict[str, Any]) -> Dict[str, Any]:
    """Devuelve una copia de la ficha lista para la interfaz web."""
    ficha_web = copy.deepcopy(ficha)
    _actualizar_media_en_pasos_inplace(ficha_web.get("pasos", []))
    return ficha_web


def _refrescar_media_en_cache_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Refresca los flags 'media_existe' en una respuesta recuperada de CacheRespuestas
    para que nuevas animaciones subidas con -SoloMedia aparezcan en ≤15 s sin esperar 1 h.
    """
    guia = payload.get("guia")
    if isinstance(guia, dict) and isinstance(guia.get("pasos"), list):
        _actualizar_media_en_pasos_inplace(guia["pasos"])
    return payload


def _es_acceso_loopback_directo(request: Request) -> bool:
    client_host = request.client.host if request.client else ""
    viene_de_proxy = any(request.headers.get(h) for h in HEADERS_PROXY_EXTERNO)
    return client_host in HOSTS_LOCALES_ADMIN and not viene_de_proxy


def _tiene_acceso_admin_sistema(request: Request, x_admin_token: Optional[str]) -> bool:
    """Autoriza automatización local (127.0.0.1 directo) o header X-Admin-Token válido."""
    if ADMIN_TOKEN and x_admin_token and hmac.compare_digest(x_admin_token.strip(), ADMIN_TOKEN):
        return True
    return _es_acceso_loopback_directo(request)


def _verificar_acceso_admin(request: Request, x_admin_token: Optional[str]) -> None:
    """
    Restringe endpoints administrativos a loopback local directo (127.0.0.1 / ::1
    sin cabeceras de proxy/túnel como CF-Connecting-IP o X-Forwarded-For) o a
    clientes que envíen el header X-Admin-Token coincidente con TUTOR_ADMIN_TOKEN.
    """
    if _tiene_acceso_admin_sistema(request, x_admin_token):
        return
    raise HTTPException(
        status_code=403,
        detail="Acceso administrativo denegado. Usa 127.0.0.1 local directo o envía un header X-Admin-Token válido.",
    )


def _extraer_ip_cliente(request: Request) -> str:
    """
    Extrae la IP real del cliente confiando en cabeceras de proxy/Cloudflare
    únicamente cuando la conexión TCP entrante proviene de loopback local (127.0.0.1/::1).
    """
    client_host = request.client.host if request.client else "unknown"
    if client_host in HOSTS_LOCALES_ADMIN:
        cf_ip = (request.headers.get("cf-connecting-ip") or "").strip()
        if cf_ip:
            return cf_ip
        xff = (request.headers.get("x-forwarded-for") or "").strip()
        if xff:
            primera = xff.split(",")[0].strip()
            if primera:
                return primera
        x_real = (request.headers.get("x-real-ip") or "").strip()
        if x_real:
            return x_real
    return client_host


def _es_peticion_https(request: Request) -> bool:
    """Determina si la cookie debe llevar bandera Secure (soporte dual LAN HTTP + HTTPS Tunnel)."""
    modo = estado.config_auth.cookie_secure
    if modo == "true":
        return True
    if modo == "false":
        return False
    if request.url.scheme.lower() == "https":
        return True
    client_host = request.client.host if request.client else ""
    if client_host in HOSTS_LOCALES_ADMIN:
        xfp = (request.headers.get("x-forwarded-proto") or "").strip().lower()
        if xfp == "https":
            return True
        cf_vis = (request.headers.get("cf-visitor") or "").lower()
        if '"https"' in cf_vis or "'https'" in cf_vis:
            return True
    return False


def _sanitizar_next_url(next_url: Optional[str]) -> str:
    """Evita Open Redirect permitiendo exclusivamente rutas relativas internas."""
    if not next_url:
        return "/"
    candidato = next_url.strip()
    if not candidato.startswith("/") or candidato.startswith("//") or "\\" in candidato:
        return "/"
    partes = urlsplit(candidato)
    if partes.scheme or partes.netloc:
        return "/"
    return candidato


def _validar_origen_csrf(request: Request) -> None:
    """
    Defensa CSRF para peticiones mutantes autenticadas por cookie:
    valida Origin (o Referer) contra Host / X-Forwarded-Host / orígenes CORS configurados.
    """
    if request.method.upper() not in {"POST", "PUT", "PATCH", "DELETE"}:
        return

    origin = (request.headers.get("origin") or "").strip()
    referer = (request.headers.get("referer") or "").strip()
    if not origin and not referer:
        return

    if origin.lower() == "null":
        raise HTTPException(status_code=403, detail="Origen de solicitud no permitido (CSRF).")

    hosts_permitidos = set()
    host_hdr = (request.headers.get("host") or "").strip().lower()
    if host_hdr:
        hosts_permitidos.add(host_hdr)
    client_host = request.client.host if request.client else ""
    if client_host in HOSTS_LOCALES_ADMIN:
        xfh = (request.headers.get("x-forwarded-host") or "").strip().lower()
        if xfh:
            hosts_permitidos.add(xfh.split(",")[0].strip())

    origenes_cors = {o.lower() for o in estado.config_auth.cors_origins}

    if origin:
        if origin.rstrip("/").lower() in origenes_cors:
            return
        netloc = urlsplit(origin).netloc.lower()
        if netloc and netloc in hosts_permitidos:
            return
        raise HTTPException(status_code=403, detail="Origen de solicitud no permitido (CSRF).")

    netloc_ref = urlsplit(referer).netloc.lower()
    if netloc_ref and netloc_ref in hosts_permitidos:
        return
    raise HTTPException(status_code=403, detail="Referer de solicitud no permitido (CSRF).")


def _establecer_cookie_sesion(response: Response, request: Request, token_raw: str) -> None:
    response.set_cookie(
        key=estado.config_auth.cookie_nombre,
        value=token_raw,
        max_age=estado.config_auth.sesion_max_seg,
        httponly=True,
        samesite="lax",
        secure=_es_peticion_https(request),
        path="/",
    )


def _borrar_cookie_sesion(response: Response, request: Request) -> None:
    response.delete_cookie(
        key=estado.config_auth.cookie_nombre,
        path="/",
        httponly=True,
        samesite="lax",
        secure=_es_peticion_https(request),
    )


def _sesion_desarrollo_desactivada() -> SesionActiva:
    ahora = time.time()
    return SesionActiva(
        token_hash="0" * 64,
        moodle_user_id=0,
        username="dev_local",
        email="",
        nombre_completo="Modo Desarrollo",
        roles_moodle=("siteadmin",),
        rol_shiro="admin",
        creada_en=ahora,
        ultima_actividad=ahora,
        expira_en=ahora + 86400,
        revalidada_en=ahora,
    )


async def obtener_sesion_opcional(request: Request) -> Optional[SesionActiva]:
    """
    Obtiene y valida la sesión activa desde cookie HttpOnly.
    Revalida periódicamente contra MariaDB de Moodle (cada TUTOR_MOODLE_REVALIDAR_SEG)
    para reflejar suspensiones o cambios de rol en vivo.
    """
    if not estado.config_auth.auth_activa:
        return _sesion_desarrollo_desactivada()

    token_raw = request.cookies.get(estado.config_auth.cookie_nombre)
    if not token_raw:
        return None

    sesion = await asyncio.to_thread(estado.sesiones.obtener_sesion, token_raw)
    if sesion is None:
        return None

    ahora = time.time()
    if (ahora - sesion.revalidada_en) >= estado.config_auth.revalidar_seg:
        usuario_actual, error_conn = await asyncio.to_thread(
            estado.moodle.consultar_usuario_y_roles,
            sesion.moodle_user_id,
        )
        if not error_conn:
            estado.moodle_db_disponible = True
            if usuario_actual is None:
                await asyncio.to_thread(estado.sesiones.revocar_por_hash, sesion.token_hash)
                await asyncio.to_thread(
                    estado.sesiones.registrar_evento_login,
                    sesion.username,
                    sesion.moodle_user_id,
                    "revalidacion_suspendido",
                    "Cuenta suspendida, eliminada o inactiva en Moodle",
                    _extraer_ip_cliente(request),
                )
                return None
            actualizada = await asyncio.to_thread(
                estado.sesiones.actualizar_desde_moodle,
                sesion.token_hash,
                usuario_actual,
                ahora,
            )
            if actualizada is not None:
                sesion = actualizada
        else:
            estado.moodle_db_disponible = False

    return sesion


async def requerir_sesion(request: Request) -> SesionActiva:
    """Dependencia obligatoria para todo endpoint de tutor, catálogo y media."""
    _validar_origen_csrf(request)
    sesion = await obtener_sesion_opcional(request)
    if sesion is None:
        raise HTTPException(
            status_code=401,
            detail="Sesión requerida. Inicia sesión con tu cuenta de Moodle.",
        )
    return sesion


async def requerir_docente_o_admin(
    request: Request,
    x_admin_token: Annotated[Optional[str], Header(alias="X-Admin-Token")] = None,
) -> Optional[SesionActiva]:
    """
    Protege endpoints administrativos (/admin/metricas, /admin/sesiones, /recargar):
    1. Si viene X-Admin-Token válido, autoriza automatización.
    2. Si viene cookie de sesión, exige rol docente o admin (nunca permite alumno ni en loopback).
    3. Sin cookie, permite loopback local directo (127.0.0.1/::1 sin headers de proxy) para CI/CD.
    """
    if ADMIN_TOKEN and x_admin_token and hmac.compare_digest(x_admin_token.strip(), ADMIN_TOKEN):
        return None

    tiene_cookie = bool(request.cookies.get(estado.config_auth.cookie_nombre))
    if not estado.config_auth.auth_activa:
        return _sesion_desarrollo_desactivada()

    if tiene_cookie:
        _validar_origen_csrf(request)
        sesion = await obtener_sesion_opcional(request)
        if sesion is None:
            raise HTTPException(status_code=401, detail="Sesión expirada. Inicia sesión nuevamente.")
        if not sesion.puede_admin:
            raise HTTPException(
                status_code=403,
                detail="Acceso restringido a docentes y administradores de Moodle.",
            )
        return sesion

    if _es_acceso_loopback_directo(request):
        return None

    if x_admin_token:
        raise HTTPException(status_code=403, detail="Header X-Admin-Token inválido.")

    raise HTTPException(
        status_code=401,
        detail="Se requiere sesión docente/administrador o credencial administrativa.",
    )


def _texto_respaldo_guia(ficha: Dict[str, Any], rama_sugerida: Optional[Dict[str, Any]] = None) -> str:
    """Mensaje limpio, instantáneo y sin alucinaciones cuando se omite o falla el LLM."""
    titulo = ficha.get("titulo", "esta herramienta")
    atajos = ficha.get("atajo_teclado", {}) or {}
    atajo_win = str(atajos.get("windows", "")).strip()
    atajo_txt = (
        f" (atajo: **{atajo_win}**)"
        if atajo_win and "sin atajo" not in atajo_win.lower()
        else ""
    )

    if rama_sugerida and rama_sugerida.get("etiqueta_boton"):
        return (
            f"Para esto usa **{titulo}**{atajo_txt}. "
            f"Al llegar a la pregunta de la guía, elige **\"{rama_sugerida['etiqueta_boton']}\"**."
        )
    return f"Para resolverlo usa **{titulo}**{atajo_txt}. Puedes seguir los pasos visuales aquí o abrir la ruta completa."


def resumir_ficha_para_ia(
    ficha: Dict[str, Any],
    rama_sugerida: Optional[Dict[str, Any]] = None,
) -> str:
    """
    Extrae exclusivamente los hechos estructurados (título, ruta exacta, atajo y botón recomendado)
    para que qwen2.5:3b redacte una orientación impecable sin mezclar ni inventar pasos.
    """
    lineas = [
        f"Guía: {ficha.get('titulo', '')}",
        f"Ruta exacta: {ficha.get('ruta_resumen', '')}",
    ]

    atajos = ficha.get("atajo_teclado", {}) or {}
    win = str(atajos.get("windows", "")).strip()
    mac = str(atajos.get("mac", "")).strip()
    if win and "sin atajo" not in win.lower():
        if mac and mac != win:
            lineas.append(f"Atajo: Windows ({win}) / Mac ({mac})")
        else:
            lineas.append(f"Atajo: {win}")

    if rama_sugerida and rama_sugerida.get("etiqueta_boton"):
        lineas.append(f'Botón recomendado en la guía: "{rama_sugerida["etiqueta_boton"]}"')
    else:
        etiquetas: List[str] = []
        for bloque in ficha.get("pasos", []):
            if bloque.get("tipo") == "bifurcacion":
                for rama in bloque.get("ramas", []):
                    etq = str(rama.get("etiqueta_boton", "")).strip()
                    if etq:
                        etiquetas.append(f'"{etq}"')
        if etiquetas:
            lineas.append(f"Opciones dentro de la guía: {', '.join(etiquetas)}")

    return "\n".join(lineas)


def _construir_mensajes_chat(
    pregunta_alumno: str,
    ficha: Dict[str, Any],
    rama_sugerida: Optional[Dict[str, Any]] = None,
    alternativa_cercana: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, str]]:
    contexto = resumir_ficha_para_ia(ficha, rama_sugerida=rama_sugerida)
    if alternativa_cercana is not None:
        ctx_alt = resumir_ficha_para_ia(alternativa_cercana, rama_sugerida=None)
        mensaje_usuario = (
            f'Pregunta: "{pregunta_alumno}"\n'
            f"GUÍA PRINCIPAL:\n{contexto}\n\n"
            f"ALTERNATIVA CERCANA:\n{ctx_alt}"
        )
        return [
            {"role": "system", "content": SYSTEM_PROMPT_DESAMBIGUACION},
            {"role": "user", "content": mensaje_usuario},
        ]

    mensaje_usuario = f'Pregunta: "{pregunta_alumno}"\nFICHA:\n{contexto}'
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        *FEW_SHOT_EJEMPLOS,
        {"role": "user", "content": mensaje_usuario},
    ]


def _opciones_ollama_chat() -> Dict[str, Any]:
    return {
        "temperature": 0.1,
        "top_p": 0.85,
        "repeat_penalty": 1.08,
        "num_ctx": CHAT_NUM_CTX,
        "num_batch": CHAT_NUM_BATCH,
        "num_thread": CHAT_NUM_THREAD,
        "num_predict": CHAT_NUM_PREDICT,
    }


async def _adquirir_slot_llm_con_limite() -> bool:
    """
    Intenta tomar el turno exclusivo de CPU para el LLM sin exceder LLM_MAX_ESPERA_COLA_SEG.
    Si el aula satura momentáneamente la mini-PC, devuelve False para usar respaldo instantáneo.
    """
    try:
        await asyncio.wait_for(estado.semaforo_llm.acquire(), timeout=LLM_MAX_ESPERA_COLA_SEG)
        return True
    except asyncio.TimeoutError:
        estado.fallbacks_por_cola += 1
        return False


def _registrar_telemetria_consulta_bg(
    programa: str,
    pregunta: str,
    encontrado: bool,
    guia: Optional[Dict[str, Any]],
    similitud: float,
    respaldo_por_cola: bool = False,
    desde_cache: bool = False,
) -> None:
    """Programa el registro anónimo en SQLite fuera del camino crítico del alumno."""
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(
            asyncio.to_thread(
                estado.telemetria.registrar_consulta,
                programa,
                pregunta,
                normalizar_texto(pregunta),
                encontrado,
                str(guia.get("id")) if isinstance(guia, dict) and guia.get("id") else None,
                str(guia.get("titulo")) if isinstance(guia, dict) and guia.get("titulo") else None,
                similitud,
                respaldo_por_cola,
                desde_cache,
            )
        )
    except RuntimeError:
        pass


async def generar_intro_con_ia_async(
    pregunta_alumno: str,
    ficha: Dict[str, Any],
    rama_sugerida: Optional[Dict[str, Any]] = None,
    alternativa_cercana: Optional[Dict[str, Any]] = None,
) -> str:
    """Genera la orientación completa (o desambiguación) de forma asíncrona protegiendo la CPU."""
    respaldo = _texto_respaldo_guia(ficha, rama_sugerida)
    if not estado.modelo_chat_disponible or estado.cliente_ollama is None:
        return respaldo

    if not await _adquirir_slot_llm_con_limite():
        return respaldo

    mensajes = _construir_mensajes_chat(
        pregunta_alumno,
        ficha,
        rama_sugerida,
        alternativa_cercana=alternativa_cercana,
    )
    try:
        opts = _opciones_ollama_chat()
        if alternativa_cercana is not None:
            opts["num_predict"] = max(CHAT_NUM_PREDICT, 105)
        respuesta = await estado.cliente_ollama.chat(
            model=MODELO_CHAT,
            messages=mensajes,
            keep_alive=CHAT_KEEP_ALIVE,
            options=opts,
        )
        contenido = (
            respuesta["message"]["content"]
            if isinstance(respuesta, dict)
            else respuesta.message.content
        )
        texto_limpio = str(contenido or "").strip()
        return texto_limpio if texto_limpio else respaldo
    except Exception as error:
        print(f"⚠️ Aviso: {MODELO_CHAT} no respondió ({error}). Usando texto de respaldo.")
        return respaldo
    finally:
        estado.semaforo_llm.release()


async def _precalentar_modelos() -> None:
    """
    Pre-carga secuencial de bge-m3 y qwen2.5:3b en RAM con exactamente los mismos
    parámetros (num_ctx, num_batch, num_thread) para evitar recargas en la primera consulta.
    """
    if estado.cliente_ollama is None:
        return
    try:
        if estado.embeddings_disponible:
            await estado.cliente_ollama.embed(
                model=MODELO_EMBEDDINGS,
                input="warmup",
                keep_alive=EMBED_KEEP_ALIVE,
                options={"num_thread": CHAT_NUM_THREAD},
            )
        if estado.modelo_chat_disponible:
            opts_warmup = _opciones_ollama_chat()
            opts_warmup["num_predict"] = 1
            await estado.cliente_ollama.chat(
                model=MODELO_CHAT,
                messages=[{"role": "system", "content": SYSTEM_PROMPT}, *FEW_SHOT_EJEMPLOS, {"role": "user", "content": "ok"}],
                keep_alive=CHAT_KEEP_ALIVE,
                options=opts_warmup,
            )
        print(
            f"🔥 Modelos precalentados en RAM (num_thread={CHAT_NUM_THREAD}, "
            f"num_ctx={CHAT_NUM_CTX}, keep_alive={CHAT_KEEP_ALIVE})."
        )
    except Exception as error:
        print(f"ℹ️ Warm-up omitido: {error}")


# ==============================================================================
# ARCHIVOS ESTÁTICOS CON POLÍTICAS DE CACHÉ DIFERENCIADAS
# ==============================================================================
class MediaConCache(StaticFiles):
    """Sirve archivos .gif con caché de 7 días (reutilización de pasos compartidos)."""

    async def get_response(self, path: str, scope):
        respuesta = await super().get_response(path, scope)
        if respuesta.status_code == 200:
            respuesta.headers["Cache-Control"] = "public, max-age=604800"
        return respuesta


class FrontendSinCacheObsoleto(StaticFiles):
    """
    Evita que CSS/JS actualizados queden atrapados en caché agresiva del navegador,
    pero aplica caché inmutable (30 días) a fuentes locales .woff2 para uso offline LAN.
    """

    async def get_response(self, path: str, scope):
        respuesta = await super().get_response(path, scope)
        if respuesta.status_code == 200:
            if path.lower().endswith((".woff2", ".woff")):
                respuesta.headers["Cache-Control"] = "public, max-age=2592000, immutable"
            else:
                respuesta.headers["Cache-Control"] = "no-cache"
        return respuesta


# ==============================================================================
# CICLO DE VIDA DE LA APLICACIÓN
# ==============================================================================
@asynccontextmanager
async def ciclo_de_vida(app: FastAPI):
    """Inicialización no bloqueante, indexación incremental y warm-up en segundo plano."""
    print(f"\n🚀 Iniciando Servidor API del Tutor Adobe (Ollama: {OLLAMA_HOST})...")
    CARPETA_MEDIA.mkdir(parents=True, exist_ok=True)
    CARPETA_FRONTEND.mkdir(parents=True, exist_ok=True)
    (CARPETA_MEDIA / "illustrator" / "comunes").mkdir(parents=True, exist_ok=True)
    (CARPETA_MEDIA / "photoshop" / "comunes").mkdir(parents=True, exist_ok=True)
    (CARPETA_MEDIA / "indesign" / "comunes").mkdir(parents=True, exist_ok=True)
    estado.telemetria.inicializar()
    estado.sesiones.inicializar()
    estado.sesiones.purgar_expiradas()

    if estado.config_auth.auth_activa:
        estado.moodle_db_disponible = await asyncio.to_thread(estado.moodle.verificar_conexion)
        if estado.moodle_db_disponible:
            print(
                f"🔐 Sistema cerrado activo: conexión RO a Moodle MariaDB OK "
                f"(bd='{estado.config_auth.moodle_db_name}', prefijo='{estado.config_auth.moodle_db_prefix}')."
            )
        else:
            print(
                "⚠️ Sistema cerrado activo pero MariaDB de Moodle no respondió al arranque "
                "(fail-closed: las rutas permanecen bloqueadas hasta restablecer conexión)."
            )
    else:
        print("⚠️ AVISO: TUTOR_AUTH_MODO=desactivado (modo desarrollo sin autenticación).")

    estado.cliente_ollama = crear_cliente_ollama_async()
    estado.embeddings_disponible = verificar_ollama(salir_si_falla=False)
    estado.modelo_chat_disponible = verificar_modelo_chat()

    if estado.modelo_chat_disponible:
        print(
            f"🤖 Modelo de chat '{MODELO_CHAT}' detectado "
            f"(perfil KAMRUI E3B: num_thread={CHAT_NUM_THREAD}, num_ctx={CHAT_NUM_CTX}, "
            f"max_concurrencia={MAX_CONCURRENCIA_LLM})."
        )
    else:
        print(f"⚠️ No se encontró '{MODELO_CHAT}' en Ollama. Funcionará con respuestas de respaldo.")

    coleccion = inicializar_almacen_vectores()
    estado.coleccion = coleccion

    if estado.embeddings_disponible:
        total = await asyncio.to_thread(indexar_base_datos, coleccion)
        print(f"📚 Base de datos lista con {total} guías cargadas.")
        estado.tarea_warmup = asyncio.create_task(_precalentar_modelos())
    else:
        print("⚠️ Embeddings no disponibles al arranque; usa POST /recargar cuando enciendas Ollama.")

    ip_lan = _detectar_ip_lan()
    print(f"🎨 Interfaz local:              http://127.0.0.1:{PUERTO_SERVIDOR}/")
    if ip_lan:
        print(f"🌐 Acceso aula (Ethernet LAN):  http://{ip_lan}:{PUERTO_SERVIDOR}/")
    print(f"🧪 Documentación OpenAPI:       http://127.0.0.1:{PUERTO_SERVIDOR}/docs\n")

    yield

    if estado.tarea_warmup and not estado.tarea_warmup.done():
        estado.tarea_warmup.cancel()
    print("\n👋 Cerrando Servidor API del Tutor Adobe...")


app = FastAPI(
    title="Tutor Visual de Adobe",
    description="API asíncrona del Tutor Visual Conversacional para Illustrator, Photoshop e InDesign.",
    version="2.1.0",
    lifespan=ciclo_de_vida,
    docs_url="/docs" if CONFIG_AUTH.docs_publicos else None,
    redoc_url="/redoc" if CONFIG_AUTH.docs_publicos else None,
    openapi_url="/openapi.json" if CONFIG_AUTH.docs_publicos else None,
)

# CORS cerrado por defecto (mismo origen); solo habilita credenciales si se declaran orígenes explícitos
if CONFIG_AUTH.cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(CONFIG_AUTH.cors_origins),
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "X-Admin-Token", "X-Requested-With"],
    )
# Compresión GZip ligera (nivel 4 = bajo uso de CPU en 15 W; excluye SSE y .gif automáticamente)
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=4)

CARPETA_MEDIA.mkdir(parents=True, exist_ok=True)
CARPETA_FRONTEND.mkdir(parents=True, exist_ok=True)
app.mount("/static", FrontendSinCacheObsoleto(directory=str(CARPETA_FRONTEND)), name="static")


# ==============================================================================
# RUTAS DE AUTENTICACIÓN, INTERFAZ Y MEDIA PROTEGIDA
# ==============================================================================
class SolicitudLogin(BaseModel):
    usuario: str = Field(min_length=1, max_length=150)
    password: str = Field(min_length=1, max_length=256)


class SolicitudRevocarSesiones(BaseModel):
    alcance: Literal["sesion", "usuario", "alumnos"]
    sesion_id: Optional[str] = Field(default=None, max_length=64)
    moodle_user_id: Optional[int] = Field(default=None, ge=1)


@app.get("/login", include_in_schema=False)
async def servir_login(
    request: Request,
    next: Annotated[Optional[str], Query()] = None,
):
    """Sirve la pantalla de inicio de sesión o redirige si el usuario ya tiene sesión válida."""
    sesion = await obtener_sesion_opcional(request)
    if sesion is not None:
        return RedirectResponse(url=_sanitizar_next_url(next), status_code=302)

    archivo_login = CARPETA_FRONTEND / "login.html"
    if archivo_login.is_file():
        return FileResponse(archivo_login, headers={"Cache-Control": "no-store"})
    return HTMLResponse(
        content="<h2>Shiro-ls · Iniciar sesión</h2><p>No se encontró <code>frontend/login.html</code>.</p>",
        status_code=200,
    )


@app.post("/auth/login", tags=["Autenticación"])
async def iniciar_sesion(
    solicitud: SolicitudLogin,
    request: Request,
    response: Response,
) -> Dict[str, Any]:
    """Autentica al usuario contra MariaDB de Moodle (solo lectura) y emite cookie HttpOnly."""
    _validar_origen_csrf(request)
    ip = _extraer_ip_cliente(request)
    identificador = solicitud.usuario.strip()

    if not estado.config_auth.auth_activa:
        dev = _sesion_desarrollo_desactivada()
        return {"autenticado": True, "auth_activa": False, "usuario": dev.to_user_dict()}

    permitido, retry_after = estado.limitador_login.verificar_permitido(ip, identificador)
    if not permitido:
        await asyncio.to_thread(
            estado.sesiones.registrar_evento_login,
            identificador,
            None,
            "rate_limited",
            f"retry_after={retry_after}s",
            ip,
        )
        return JSONResponse(
            status_code=429,
            content={
                "detail": f"Demasiados intentos fallidos. Espera {retry_after} segundos antes de reintentar."
            },
            headers={"Retry-After": str(retry_after)},
        )

    resultado = await asyncio.to_thread(
        estado.moodle.autenticar,
        identificador,
        solicitud.password,
    )

    if resultado.error_conexion:
        estado.moodle_db_disponible = False
        await asyncio.to_thread(
            estado.sesiones.registrar_evento_login,
            identificador,
            None,
            "login_db_error",
            resultado.motivo,
            ip,
        )
        raise HTTPException(
            status_code=503,
            detail="Servicio de autenticación de Moodle temporalmente no disponible.",
        )

    estado.moodle_db_disponible = True

    if not resultado.ok or resultado.usuario is None:
        estado.limitador_login.registrar_fallo(ip, identificador)
        await asyncio.to_thread(
            estado.sesiones.registrar_evento_login,
            identificador,
            None,
            "login_fail",
            resultado.motivo,
            ip,
        )
        raise HTTPException(
            status_code=401,
            detail="Usuario o contraseña incorrectos.",
        )

    estado.limitador_login.registrar_exito(ip, identificador)
    user_agent = (request.headers.get("user-agent") or "")[:240]
    token_raw, sesion = await asyncio.to_thread(
        estado.sesiones.crear_sesion,
        resultado.usuario,
        ip,
        user_agent,
    )
    await asyncio.to_thread(
        estado.sesiones.registrar_evento_login,
        sesion.username,
        sesion.moodle_user_id,
        "login_ok",
        f"rol={sesion.rol_shiro}",
        ip,
    )
    _establecer_cookie_sesion(response, request, token_raw)
    return {
        "autenticado": True,
        "auth_activa": True,
        "usuario": sesion.to_user_dict(),
    }


@app.get("/auth/me", tags=["Autenticación"])
async def obtener_usuario_actual(
    sesion: Annotated[SesionActiva, Depends(requerir_sesion)],
) -> Dict[str, Any]:
    """Devuelve el perfil y rol activo de la sesión autenticada."""
    return {
        "autenticado": True,
        "auth_activa": estado.config_auth.auth_activa,
        "usuario": sesion.to_user_dict(),
    }


@app.post("/auth/logout", tags=["Autenticación"])
async def cerrar_sesion(request: Request, response: Response) -> Dict[str, str]:
    """Revoca la sesión actual en SQLite y elimina la cookie del navegador."""
    _validar_origen_csrf(request)
    token_raw = request.cookies.get(estado.config_auth.cookie_nombre)
    if token_raw and estado.config_auth.auth_activa:
        sesion = await asyncio.to_thread(estado.sesiones.obtener_sesion, token_raw)
        await asyncio.to_thread(estado.sesiones.revocar_sesion, token_raw)
        if sesion is not None:
            await asyncio.to_thread(
                estado.sesiones.registrar_evento_login,
                sesion.username,
                sesion.moodle_user_id,
                "logout",
                "cierre_manual",
                _extraer_ip_cliente(request),
            )
    _borrar_cookie_sesion(response, request)
    return {"estado": "sesion_cerrada"}


@app.post("/auth/logout-all", tags=["Autenticación"])
async def cerrar_todas_las_sesiones(
    request: Request,
    response: Response,
    sesion: Annotated[SesionActiva, Depends(requerir_sesion)],
) -> Dict[str, Any]:
    """Revoca todas las sesiones activas del usuario autenticado en cualquier equipo."""
    revocadas = 0
    if estado.config_auth.auth_activa:
        revocadas = await asyncio.to_thread(
            estado.sesiones.revocar_todas_usuario,
            sesion.moodle_user_id,
        )
        await asyncio.to_thread(
            estado.sesiones.registrar_evento_login,
            sesion.username,
            sesion.moodle_user_id,
            "logout_all",
            f"revocadas={revocadas}",
            _extraer_ip_cliente(request),
        )
    _borrar_cookie_sesion(response, request)
    return {"estado": "sesiones_cerradas", "revocadas": revocadas}


@app.get("/media/{ruta:path}", include_in_schema=False, dependencies=[Depends(requerir_sesion)])
def servir_media_protegida(ruta: str):
    """
    Sirve animaciones (.mp4/.webm/.webp/.gif) exclusivamente a sesiones válidas,
    con protección contra path traversal y Cache-Control: private para no filtrar en proxies/CDN.
    """
    base = CARPETA_MEDIA.resolve()
    try:
        objetivo = (base / ruta).resolve()
    except Exception:
        raise HTTPException(status_code=400, detail="Ruta de recurso inválida.")

    if not objetivo.is_relative_to(base):
        raise HTTPException(status_code=403, detail="Acceso denegado.")
    if not objetivo.is_file():
        raise HTTPException(status_code=404, detail="Recurso multimedia no encontrado.")

    return FileResponse(objetivo, headers={"Cache-Control": "private, max-age=604800"})


@app.get("/", include_in_schema=False)
async def servir_interfaz_web(request: Request):
    """Sirve frontend/index.html solo con sesión válida; redirige a /login si es anónimo."""
    sesion = await obtener_sesion_opcional(request)
    if sesion is None:
        return RedirectResponse(url="/login", status_code=302)

    archivo_index = CARPETA_FRONTEND / "index.html"
    if archivo_index.is_file():
        return FileResponse(archivo_index, headers={"Cache-Control": "no-store"})

    return HTMLResponse(
        content=(
            "<h2>Tutor Adobe API activo</h2>"
            "<p>No se encontró <code>frontend/index.html</code>.</p>"
        ),
        status_code=200,
    )


# ==============================================================================
# ESQUEMAS DE ENTRADA Y SALIDA (PYDANTIC V2)
# ==============================================================================
class SolicitudPregunta(BaseModel):
    pregunta: str = Field(
        min_length=2,
        max_length=400,
        description="Duda escrita por el alumno en lenguaje natural.",
        examples=["como hacer un triangulo con medidas exactas"],
    )
    programa: str = Field(
        default="illustrator",
        description="Filtro de programa: illustrator, photoshop, indesign o todos.",
        examples=["illustrator"],
    )
    usar_ia: bool = Field(
        default=True,
        description="Si es False, responde al instante sin invocar qwen2.5:3b.",
    )


class AlternativaGuia(BaseModel):
    id: str
    titulo: str
    programa: str = ""
    similitud_porcentaje: float


class SugerenciaPrograma(BaseModel):
    programa: str
    id: str
    titulo: str
    similitud_porcentaje: float


class RespuestaPregunta(BaseModel):
    encontrado: bool
    mensaje_ia: str
    similitud_porcentaje: float
    tiempo_segundos: float
    guia: Optional[Dict[str, Any]] = None
    alternativas: List[AlternativaGuia] = Field(default_factory=list)
    rama_sugerida: Optional[str] = None
    sugerencia_programa: Optional[SugerenciaPrograma] = None
    desde_cache: bool = False


class SolicitudPreguntaPaso(BaseModel):
    guia_id: str = Field(min_length=2, max_length=64)
    paso_indice: int = Field(ge=0, le=50)
    rama_id: Optional[str] = Field(default=None, max_length=80)
    subpaso_indice: int = Field(default=0, ge=0, le=50)
    pregunta: str = Field(min_length=2, max_length=250)


class RespuestaPreguntaPaso(BaseModel):
    respuesta: str
    desde_ia: bool = True
    tiempo_segundos: float = 0.0


class EventoRescate(BaseModel):
    programa: str = Field(default="illustrator", max_length=32)
    guia_id: str = Field(min_length=2, max_length=64)
    guia_titulo: str = Field(default="", max_length=200)
    paso_titulo: str = Field(default="", max_length=200)
    guia_rescate_id: Optional[str] = Field(default=None, max_length=64)


class ItemCatalogo(BaseModel):
    id: str
    programa: str
    categoria: str
    titulo: str
    es_rescate: bool = False
    atajo_win: str = ""
    atajo_mac: str = ""
    preguntas_frecuentes: List[str] = Field(default_factory=list)


class RespuestaCatalogo(BaseModel):
    total: int
    guias: List[ItemCatalogo]


# ==============================================================================
# LÓGICA COMPARTIDA DE RECUPERACIÓN RAG
# ==============================================================================
def _validar_programa(programa: str) -> str:
    programa_limpio = programa.strip().lower()
    if programa_limpio not in PROGRAMAS_PERMITIDOS:
        raise HTTPException(
            status_code=400,
            detail="Programa no válido. Usa: illustrator, photoshop, indesign o todos.",
        )
    return programa_limpio


async def _ejecutar_busqueda_rag(
    pregunta_limpia: str,
    programa_limpio: str,
) -> Tuple[Dict[str, Any], float]:
    """
    Ejecuta la recuperación híbrida asíncrona (~18 ms) y devuelve (paquete_retrieval, ms_busqueda).
    """
    if estado.coleccion is None or estado.cliente_ollama is None:
        raise HTTPException(status_code=503, detail="La base de datos aún no está inicializada.")
    if not estado.embeddings_disponible:
        raise HTTPException(
            status_code=503,
            detail=f"El modelo de embeddings '{MODELO_EMBEDDINGS}' no está disponible en Ollama.",
        )

    t0 = time.perf_counter()
    try:
        async with estado.semaforo_embed:
            resultados, _emb_hit, vector_pregunta = await buscar_guias_con_vector_async(
                pregunta_alumno=pregunta_limpia,
                cliente_async=estado.cliente_ollama,
                programa=programa_limpio,
                n_resultados=4,
            )
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"Error en la búsqueda híbrida: {error}")

    busqueda_ms = round((time.perf_counter() - t0) * 1000, 1)
    estado.total_consultas += 1
    estado.suma_busqueda_ms += busqueda_ms

    if not resultados:
        sug_prog = None
        if programa_limpio != "todos" and vector_pregunta:
            en_otros = indice_hibrido.buscar_con_vector(
                vector_pregunta=vector_pregunta,
                pregunta_alumno=pregunta_limpia,
                programa="todos",
                n_resultados=1,
            )
            if en_otros and en_otros[0]["similitud"] >= 0.62 and en_otros[0].get("programa") != programa_limpio:
                top_otro = en_otros[0]
                sug_prog = SugerenciaPrograma(
                    programa=str(top_otro.get("programa", "")),
                    id=top_otro["id"],
                    titulo=str(top_otro["ficha"].get("titulo", "")),
                    similitud_porcentaje=round(top_otro["similitud"] * 100, 1),
                )
        return {
            "encontrado": False,
            "mensaje_base": "Todavía no hay guías cargadas para ese programa. Consulta con tu profesor en clase.",
            "similitud_porcentaje": 0.0,
            "guia": None,
            "alternativas": [],
            "rama_sugerida_obj": None,
            "alternativa_cercana_ficha": None,
            "sugerencia_programa": sug_prog,
            "vector_pregunta": vector_pregunta,
            "es_ambigua": False,
        }, busqueda_ms

    mejor = resultados[0]
    similitud_pct = round(mejor["similitud"] * 100, 1)

    alternativas = [
        AlternativaGuia(
            id=item["id"],
            titulo=item["ficha"].get("titulo", ""),
            programa=str(item.get("programa") or item["ficha"].get("programa", "")),
            similitud_porcentaje=round(item["similitud"] * 100, 1),
        )
        for item in resultados[1:]
        if item["similitud"] >= UMBRAL_ALTERNATIVA
    ]

    if mejor["similitud"] < UMBRAL_SIMILITUD:
        sug_prog = None
        if programa_limpio != "todos" and vector_pregunta:
            en_otros = indice_hibrido.buscar_con_vector(
                vector_pregunta=vector_pregunta,
                pregunta_alumno=pregunta_limpia,
                programa="todos",
                n_resultados=2,
            )
            for cand in en_otros:
                if cand.get("programa") != programa_limpio and cand["similitud"] >= 0.62:
                    sug_prog = SugerenciaPrograma(
                        programa=str(cand.get("programa", "")),
                        id=cand["id"],
                        titulo=str(cand["ficha"].get("titulo", "")),
                        similitud_porcentaje=round(cand["similitud"] * 100, 1),
                    )
                    break
        return {
            "encontrado": False,
            "mensaje_base": (
                "No tengo una guía verificada para esa herramienta o tarea todavía. "
                "Para no darte una ruta equivocada, pregúntale a tu profesor o describe "
                "el nombre del menú o herramienta con otras palabras."
            ),
            "similitud_porcentaje": similitud_pct,
            "guia": None,
            "alternativas": alternativas,
            "rama_sugerida_obj": None,
            "alternativa_cercana_ficha": None,
            "sugerencia_programa": sug_prog,
            "vector_pregunta": vector_pregunta,
            "es_ambigua": False,
        }, busqueda_ms

    ficha_lista = preparar_ficha_para_web(mejor["ficha"])
    rama_sugerida_obj = detectar_rama_recomendada(pregunta_limpia, ficha_lista)
    es_ambigua = (
        len(resultados) > 1
        and resultados[1]["similitud"] >= UMBRAL_ALTERNATIVA
        and (mejor["similitud"] - resultados[1]["similitud"]) < MARGEN_AMBIGUEDAD
    )
    alternativa_cercana_ficha = resultados[1]["ficha"] if es_ambigua else None

    return {
        "encontrado": True,
        "mensaje_base": _texto_respaldo_guia(ficha_lista, rama_sugerida_obj),
        "similitud_porcentaje": similitud_pct,
        "guia": ficha_lista,
        "alternativas": alternativas,
        "rama_sugerida_obj": rama_sugerida_obj,
        "alternativa_cercana_ficha": alternativa_cercana_ficha,
        "sugerencia_programa": None,
        "vector_pregunta": vector_pregunta,
        "es_ambigua": es_ambigua,
    }, busqueda_ms


# ==============================================================================
# ENDPOINTS DE LA API
# ==============================================================================
def _construir_salud_detallada() -> Dict[str, Any]:
    """Construye el diagnóstico detallado para docentes, admins y sondas locales."""
    programas = sorted({doc.programa for doc in indice_hibrido.docs})
    promedio_ms = (
        round(estado.suma_busqueda_ms / estado.total_consultas, 1)
        if estado.total_consultas > 0
        else 0.0
    )
    sesiones_activas = (
        estado.sesiones.contar_sesiones_activas()
        if estado.config_auth.auth_activa
        else 0
    )
    return {
        "estado": "activo" if estado.embeddings_disponible else "limitado",
        "auth_requerida": estado.config_auth.auth_activa,
        "auth": {
            "modo": estado.config_auth.modo,
            "moodle_db_disponible": estado.moodle_db_disponible,
            "sesiones_activas": sesiones_activas,
        },
        "perfil_hardware": "kamrui_e3b_cpu",
        "almacen_vectores": "numpy_npz",
        "guias_indexadas": len(indice_hibrido.docs),
        "programas_disponibles": programas,
        "modelo_embeddings": MODELO_EMBEDDINGS,
        "embeddings_disponible": estado.embeddings_disponible,
        "modelo_chat": MODELO_CHAT,
        "modelo_chat_disponible": estado.modelo_chat_disponible,
        "ajuste_cpu": {
            "num_thread": CHAT_NUM_THREAD,
            "num_ctx": CHAT_NUM_CTX,
            "max_concurrencia_llm": MAX_CONCURRENCIA_LLM,
            "llm_max_espera_cola_seg": LLM_MAX_ESPERA_COLA_SEG,
            "cache_semantica_umbral": CACHE_SEMANTICA_UMBRAL,
            "cache_por_guia": CACHE_POR_GUIA_ACTIVO,
        },
        "metricas": {
            "consultas_totales": estado.total_consultas,
            "cache_hits": estado.cache_hits,
            "llm_cache_hits": estado.llm_cache_hits,
            "llm_llamadas": estado.llm_llamadas,
            "cache_entradas": len(estado.cache_respuestas),
            "cache_orientaciones": len(estado.cache_orientacion),
            "fallbacks_por_cola": estado.fallbacks_por_cola,
            "busqueda_promedio_ms": promedio_ms,
        },
    }


@app.get("/salud", tags=["Sistema"])
async def verificar_salud(
    request: Request,
    x_admin_token: Annotated[Optional[str], Header(alias="X-Admin-Token")] = None,
) -> Dict[str, Any]:
    """
    Liveness check:
    - Anónimo: devuelve únicamente estado básico sin filtrar métricas internas.
    - Sesión válida (alumno): estado básico + guías/modelos para el indicador de la UI.
    - Docente/Admin, loopback local directo o X-Admin-Token: diagnóstico completo.
    """
    es_admin_sys = _tiene_acceso_admin_sistema(request, x_admin_token)
    sesion = await obtener_sesion_opcional(request)

    if es_admin_sys or not estado.config_auth.auth_activa or (sesion is not None and sesion.puede_admin):
        return await asyncio.to_thread(_construir_salud_detallada)

    if sesion is not None:
        return {
            "estado": "activo" if estado.embeddings_disponible else "limitado",
            "auth_requerida": True,
            "guias_indexadas": len(indice_hibrido.docs),
            "programas_disponibles": sorted({doc.programa for doc in indice_hibrido.docs}),
            "embeddings_disponible": estado.embeddings_disponible,
            "modelo_chat": MODELO_CHAT,
            "modelo_chat_disponible": estado.modelo_chat_disponible,
        }

    return {
        "estado": "activo" if estado.embeddings_disponible else "limitado",
        "auth_requerida": True,
    }


@app.get("/guias", tags=["Tutor"], dependencies=[Depends(requerir_sesion)])
def listar_guias(
    programa: Annotated[str, Query(description="Filtro por programa o 'todos'.")] = "todos",
) -> RespuestaCatalogo:
    """Devuelve el catálogo ligero de guías para poblar menús desplegables al instante."""
    programa_limpio = _validar_programa(programa)
    items = indice_hibrido.listar_catalogo(programa=programa_limpio)
    return RespuestaCatalogo(
        total=len(items),
        guias=[ItemCatalogo(**item) for item in items],
    )


@app.post("/preguntar", tags=["Tutor"], dependencies=[Depends(requerir_sesion)])
async def preguntar_al_tutor(solicitud: SolicitudPregunta) -> RespuestaPregunta:
    """
    Flujo RAG híbrido completo (retrocompatible):
    1. Revisa caché de aula para respuestas repetidas (< 2 ms).
    2. Búsqueda híbrida (bge-m3 + BM25F español) en ~18 ms.
    3. Escudo anti-alucinaciones y generación breve con qwen2.5:3b.
    """
    inicio = time.perf_counter()
    pregunta_limpia = solicitud.pregunta.strip()
    programa_limpio = _validar_programa(solicitud.programa)

    clave_cache = (programa_limpio, normalizar_texto(pregunta_limpia), solicitud.usar_ia)
    en_cache = estado.cache_respuestas.get(clave_cache)
    if en_cache is not None:
        estado.cache_hits += 1
        _refrescar_media_en_cache_payload(en_cache)
        en_cache["tiempo_segundos"] = round(time.perf_counter() - inicio, 3)
        en_cache["desde_cache"] = True
        _registrar_telemetria_consulta_bg(
            programa_limpio,
            pregunta_limpia,
            bool(en_cache["encontrado"]),
            en_cache.get("guia"),
            float(en_cache.get("similitud_porcentaje", 0.0)),
            respaldo_por_cola=False,
            desde_cache=True,
        )
        return RespuestaPregunta(**en_cache)

    paquete, _ms = await _ejecutar_busqueda_rag(pregunta_limpia, programa_limpio)

    if not paquete["encontrado"]:
        duracion = round(time.perf_counter() - inicio, 2)
        respuesta = RespuestaPregunta(
            encontrado=False,
            mensaje_ia=paquete["mensaje_base"],
            similitud_porcentaje=paquete["similitud_porcentaje"],
            tiempo_segundos=duracion,
            guia=None,
            alternativas=paquete["alternativas"],
            sugerencia_programa=paquete.get("sugerencia_programa"),
        )
        estado.cache_respuestas.set(clave_cache, respuesta.model_dump())
        _registrar_telemetria_consulta_bg(
            programa_limpio,
            pregunta_limpia,
            False,
            None,
            paquete["similitud_porcentaje"],
        )
        return respuesta

    ficha_lista = paquete["guia"]
    rama_obj = paquete["rama_sugerida_obj"]
    alt_cercana = paquete.get("alternativa_cercana_ficha")
    guia_id = str(ficha_lista.get("id", ""))
    rama_id = str(rama_obj.get("id_rama", "")) if rama_obj else ""
    desde_cache_llm = False
    uso_fallback_cola = False

    if solicitud.usar_ia and estado.modelo_chat_disponible:
        hit_orientacion = estado.cache_orientacion.buscar(
            programa=programa_limpio,
            guia_id=guia_id,
            rama_id=rama_id,
            vector_pregunta=paquete.get("vector_pregunta"),
            permitir_por_guia=not paquete.get("es_ambigua", False),
        )
        if hit_orientacion is not None:
            mensaje_ia, _origen_cache = hit_orientacion
            estado.llm_cache_hits += 1
            desde_cache_llm = True
        else:
            fallbacks_antes = estado.fallbacks_por_cola
            estado.llm_llamadas += 1
            mensaje_ia = await generar_intro_con_ia_async(
                pregunta_limpia,
                ficha_lista,
                rama_obj,
                alternativa_cercana=alt_cercana,
            )
            uso_fallback_cola = estado.fallbacks_por_cola > fallbacks_antes
            if not uso_fallback_cola:
                estado.cache_orientacion.guardar(
                    programa=programa_limpio,
                    guia_id=guia_id,
                    rama_id=rama_id,
                    vector_pregunta=paquete.get("vector_pregunta"),
                    mensaje_ia=mensaje_ia,
                    guardar_por_guia=not paquete.get("es_ambigua", False),
                )
    else:
        mensaje_ia = paquete["mensaje_base"]

    duracion = round(time.perf_counter() - inicio, 2)
    respuesta = RespuestaPregunta(
        encontrado=True,
        mensaje_ia=mensaje_ia,
        similitud_porcentaje=paquete["similitud_porcentaje"],
        tiempo_segundos=duracion,
        guia=ficha_lista,
        alternativas=paquete["alternativas"],
        rama_sugerida=rama_obj["etiqueta_boton"] if rama_obj else None,
        desde_cache=desde_cache_llm,
    )
    if not uso_fallback_cola:
        estado.cache_respuestas.set(clave_cache, respuesta.model_dump())
    _registrar_telemetria_consulta_bg(
        programa_limpio,
        pregunta_limpia,
        True,
        ficha_lista,
        paquete["similitud_porcentaje"],
        respaldo_por_cola=uso_fallback_cola,
        desde_cache=desde_cache_llm,
    )
    return respuesta


@app.post("/preguntar/stream", response_class=EventSourceResponse, tags=["Tutor"], dependencies=[Depends(requerir_sesion)])
async def preguntar_al_tutor_stream(
    solicitud: SolicitudPregunta,
) -> AsyncIterable[ServerSentEvent]:
    """
    Flujo RAG conversacional en streaming nativo (SSE):
    - Evento 'meta': entrega en ~20 ms la guía interactiva, confianza y alternativas.
    - Evento 'token': transmite progresivamente el texto de qwen2.5:3b.
    - Evento 'done': confirma cierre con tiempo total y estado de caché.
    """
    inicio = time.perf_counter()
    pregunta_limpia = solicitud.pregunta.strip()
    programa_limpio = _validar_programa(solicitud.programa)

    clave_cache = (programa_limpio, normalizar_texto(pregunta_limpia), solicitud.usar_ia)
    en_cache = estado.cache_respuestas.get(clave_cache)
    if en_cache is not None:
        estado.cache_hits += 1
        _refrescar_media_en_cache_payload(en_cache)
        _registrar_telemetria_consulta_bg(
            programa_limpio,
            pregunta_limpia,
            bool(en_cache["encontrado"]),
            en_cache.get("guia"),
            float(en_cache.get("similitud_porcentaje", 0.0)),
            respaldo_por_cola=False,
            desde_cache=True,
        )
        yield ServerSentEvent(
            event="meta",
            data={
                "encontrado": en_cache["encontrado"],
                "similitud_porcentaje": en_cache["similitud_porcentaje"],
                "guia": en_cache["guia"],
                "alternativas": en_cache["alternativas"],
                "rama_sugerida": en_cache.get("rama_sugerida"),
                "sugerencia_programa": en_cache.get("sugerencia_programa"),
                "busqueda_ms": round((time.perf_counter() - inicio) * 1000, 1),
                "desde_cache": True,
            },
        )
        yield ServerSentEvent(event="token", data={"texto": en_cache["mensaje_ia"]})
        yield ServerSentEvent(
            event="done",
            data={
                "mensaje_ia": en_cache["mensaje_ia"],
                "tiempo_segundos": round(time.perf_counter() - inicio, 3),
                "desde_cache": True,
            },
        )
        return

    paquete, busqueda_ms = await _ejecutar_busqueda_rag(pregunta_limpia, programa_limpio)
    alternativas_dump = [a.model_dump() for a in paquete["alternativas"]]
    sug_prog = paquete.get("sugerencia_programa")
    sug_prog_dump = sug_prog.model_dump() if sug_prog is not None else None
    rama_obj = paquete["rama_sugerida_obj"]
    rama_etiqueta = rama_obj["etiqueta_boton"] if rama_obj else None

    # 1. Entregar de inmediato la guía interactiva (~18 ms) sin esperar al LLM
    yield ServerSentEvent(
        event="meta",
        data={
            "encontrado": paquete["encontrado"],
            "similitud_porcentaje": paquete["similitud_porcentaje"],
            "guia": paquete["guia"],
            "alternativas": alternativas_dump,
            "rama_sugerida": rama_etiqueta,
            "sugerencia_programa": sug_prog_dump,
            "busqueda_ms": busqueda_ms,
            "desde_cache": False,
        },
    )

    # 2. Si no hubo coincidencia o el usuario activó Modo Rápido (sin IA), terminar al instante
    if not paquete["encontrado"] or not solicitud.usar_ia or not estado.modelo_chat_disponible:
        texto_final = paquete["mensaje_base"]
        duracion = round(time.perf_counter() - inicio, 2)
        estado.cache_respuestas.set(
            clave_cache,
            {
                "encontrado": paquete["encontrado"],
                "mensaje_ia": texto_final,
                "similitud_porcentaje": paquete["similitud_porcentaje"],
                "tiempo_segundos": duracion,
                "guia": paquete["guia"],
                "alternativas": alternativas_dump,
                "rama_sugerida": rama_etiqueta,
                "sugerencia_programa": sug_prog_dump,
                "desde_cache": False,
            },
        )
        _registrar_telemetria_consulta_bg(
            programa_limpio,
            pregunta_limpia,
            bool(paquete["encontrado"]),
            paquete.get("guia"),
            paquete["similitud_porcentaje"],
        )
        yield ServerSentEvent(event="token", data={"texto": texto_final})
        yield ServerSentEvent(
            event="done",
            data={
                "mensaje_ia": texto_final,
                "tiempo_segundos": duracion,
                "desde_cache": False,
            },
        )
        return

    # 3. Revisar caché de orientación LLM de 2 niveles (semántica >= 0.93 + por guía/rama)
    ficha_lista = paquete["guia"]
    alt_cercana = paquete.get("alternativa_cercana_ficha")
    guia_id = str(ficha_lista.get("id", ""))
    rama_id = str(rama_obj.get("id_rama", "")) if rama_obj else ""
    es_ambigua = bool(paquete.get("es_ambigua", False))
    vector_pregunta = paquete.get("vector_pregunta")

    hit_orientacion = estado.cache_orientacion.buscar(
        programa=programa_limpio,
        guia_id=guia_id,
        rama_id=rama_id,
        vector_pregunta=vector_pregunta,
        permitir_por_guia=not es_ambigua,
    )
    if hit_orientacion is not None:
        texto_cache, origen_cache = hit_orientacion
        estado.llm_cache_hits += 1
        duracion = round(time.perf_counter() - inicio, 3)
        estado.cache_respuestas.set(
            clave_cache,
            {
                "encontrado": True,
                "mensaje_ia": texto_cache,
                "similitud_porcentaje": paquete["similitud_porcentaje"],
                "tiempo_segundos": duracion,
                "guia": ficha_lista,
                "alternativas": alternativas_dump,
                "rama_sugerida": rama_etiqueta,
                "sugerencia_programa": None,
                "desde_cache": True,
            },
        )
        _registrar_telemetria_consulta_bg(
            programa_limpio,
            pregunta_limpia,
            True,
            ficha_lista,
            paquete["similitud_porcentaje"],
            desde_cache=True,
        )
        yield ServerSentEvent(event="token", data={"texto": texto_cache})
        yield ServerSentEvent(
            event="done",
            data={
                "mensaje_ia": texto_cache,
                "tiempo_segundos": duracion,
                "desde_cache": True,
                "origen_cache_llm": origen_cache,
            },
        )
        return

    # 4. Streaming token a token con qwen2.5:3b (con desambiguación si hay empate cercano)
    mensajes = _construir_mensajes_chat(
        pregunta_limpia,
        ficha_lista,
        rama_obj,
        alternativa_cercana=alt_cercana,
    )
    fragmentos: List[str] = []
    uso_respaldo_por_cola = False
    hubo_error_stream = False

    if await _adquirir_slot_llm_con_limite():
        estado.llm_llamadas += 1
        try:
            opts_stream = _opciones_ollama_chat()
            if alt_cercana is not None:
                opts_stream["num_predict"] = max(CHAT_NUM_PREDICT, 105)
            flujo = await estado.cliente_ollama.chat(
                model=MODELO_CHAT,
                messages=mensajes,
                stream=True,
                keep_alive=CHAT_KEEP_ALIVE,
                options=opts_stream,
            )
            async for parte in flujo:
                msg = parte.get("message") if isinstance(parte, dict) else getattr(parte, "message", None)
                trozo = (
                    msg.get("content", "")
                    if isinstance(msg, dict)
                    else getattr(msg, "content", "")
                )
                if trozo:
                    fragmentos.append(trozo)
                    yield ServerSentEvent(event="token", data={"texto": trozo})
        except Exception as error:
            hubo_error_stream = True
            print(f"⚠️ Aviso en stream ({MODELO_CHAT}): {error}. Usando texto de respaldo.")
            if not fragmentos:
                respaldo = paquete["mensaje_base"]
                fragmentos.append(respaldo)
                yield ServerSentEvent(event="token", data={"texto": respaldo})
        finally:
            estado.semaforo_llm.release()
    else:
        uso_respaldo_por_cola = True
        respaldo = paquete["mensaje_base"]
        fragmentos.append(respaldo)
        yield ServerSentEvent(event="token", data={"texto": respaldo})

    texto_final = "".join(fragmentos).strip() or paquete["mensaje_base"]
    duracion = round(time.perf_counter() - inicio, 2)

    if not uso_respaldo_por_cola and not hubo_error_stream:
        estado.cache_orientacion.guardar(
            programa=programa_limpio,
            guia_id=guia_id,
            rama_id=rama_id,
            vector_pregunta=vector_pregunta,
            mensaje_ia=texto_final,
            guardar_por_guia=not es_ambigua,
        )
        estado.cache_respuestas.set(
            clave_cache,
            {
                "encontrado": True,
                "mensaje_ia": texto_final,
                "similitud_porcentaje": paquete["similitud_porcentaje"],
                "tiempo_segundos": duracion,
                "guia": ficha_lista,
                "alternativas": alternativas_dump,
                "rama_sugerida": rama_etiqueta,
                "sugerencia_programa": None,
                "desde_cache": False,
            },
        )

    _registrar_telemetria_consulta_bg(
        programa_limpio,
        pregunta_limpia,
        True,
        ficha_lista,
        paquete["similitud_porcentaje"],
        respaldo_por_cola=uso_respaldo_por_cola,
        desde_cache=False,
    )

    yield ServerSentEvent(
        event="done",
        data={
            "mensaje_ia": texto_final,
            "tiempo_segundos": duracion,
            "desde_cache": False,
            "respaldo_por_cola": uso_respaldo_por_cola,
        },
    )


@app.get("/guia/{guia_id}", tags=["Tutor"], dependencies=[Depends(requerir_sesion)])
def obtener_guia_directa(guia_id: str) -> Dict[str, Any]:
    """
    Devuelve una guía exacta por su ID desde memoria en < 1 ms (sin pasar por el LLM).
    Usado por: guías de rescate, alternativas y el menú desplegable del catálogo.
    """
    if estado.coleccion is None:
        raise HTTPException(status_code=503, detail="Base de datos no disponible.")

    ficha = obtener_guia_por_id(estado.coleccion, guia_id)
    if not ficha:
        raise HTTPException(
            status_code=404,
            detail=f"No se encontró ninguna guía con el ID '{guia_id}'.",
        )

    return {
        "encontrado": True,
        "guia": preparar_ficha_para_web(ficha),
    }


@app.post("/preguntar/paso", tags=["Tutor"], dependencies=[Depends(requerir_sesion)])
async def preguntar_sobre_paso(solicitud: SolicitudPreguntaPaso) -> RespuestaPreguntaPaso:
    """
    Micro-ayuda contextual para resolver una duda puntual sobre el paso activo (<300 tokens).
    Protegida por el mismo semáforo de CPU que /preguntar, con respaldo factual instantáneo.
    """
    inicio = time.perf_counter()
    ficha = obtener_guia_por_id(estado.coleccion, solicitud.guia_id)
    if not ficha:
        raise HTTPException(status_code=404, detail=f"Guía '{solicitud.guia_id}' no encontrada.")

    pasos = ficha.get("pasos") or []
    paso_activo: Optional[Dict[str, Any]] = None
    if 0 <= solicitud.paso_indice < len(pasos):
        bloque = pasos[solicitud.paso_indice]
        if bloque.get("tipo") == "bifurcacion" and solicitud.rama_id:
            for rama in bloque.get("ramas", []):
                if str(rama.get("id_rama")) == solicitud.rama_id:
                    subpasos = rama.get("pasos") or []
                    if 0 <= solicitud.subpaso_indice < len(subpasos):
                        paso_activo = subpasos[solicitud.subpaso_indice]
                    break
        elif bloque.get("tipo") != "bifurcacion":
            paso_activo = bloque

    if paso_activo is None:
        raise HTTPException(status_code=400, detail="Paso no válido para esta guía.")

    rescate = paso_activo.get("rescate") or {}
    aviso_rescate = str(rescate.get("aviso", "")).strip()
    consejo = str(ficha.get("consejo_profe", "")).strip()
    respaldo_partes = [p for p in (aviso_rescate, consejo) if p]
    respaldo = (
        " ".join(respaldo_partes)
        if respaldo_partes
        else f"Sigue la indicación del paso: {paso_activo.get('texto', '')}"
    )

    if not estado.modelo_chat_disponible or estado.cliente_ollama is None:
        return RespuestaPreguntaPaso(
            respuesta=respaldo,
            desde_ia=False,
            tiempo_segundos=round(time.perf_counter() - inicio, 2),
        )

    if not await _adquirir_slot_llm_con_limite():
        return RespuestaPreguntaPaso(
            respuesta=respaldo,
            desde_ia=False,
            tiempo_segundos=round(time.perf_counter() - inicio, 2),
        )

    contexto_paso = (
        f"Guía: {ficha.get('titulo', '')} ({ficha.get('programa', '')})\n"
        f"PASO ACTUAL: {paso_activo.get('titulo_corto', '')} — {paso_activo.get('texto', '')}\n"
        f"AVISO DE RESCATE: {aviso_rescate or 'No especificado'}\n"
        f"CONSEJO DEL PROFE: {consejo or 'No especificado'}\n"
        f'DUDA DEL ESTUDIANTE: "{solicitud.pregunta.strip()}"'
    )
    try:
        estado.llm_llamadas += 1
        opts = _opciones_ollama_chat()
        opts["num_predict"] = 100
        resp = await estado.cliente_ollama.chat(
            model=MODELO_CHAT,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT_PASO},
                {"role": "user", "content": contexto_paso},
            ],
            keep_alive=CHAT_KEEP_ALIVE,
            options=opts,
        )
        contenido = (
            resp["message"]["content"]
            if isinstance(resp, dict)
            else resp.message.content
        )
        texto = str(contenido or "").strip() or respaldo
        return RespuestaPreguntaPaso(
            respuesta=texto,
            desde_ia=True,
            tiempo_segundos=round(time.perf_counter() - inicio, 2),
        )
    except Exception:
        return RespuestaPreguntaPaso(
            respuesta=respaldo,
            desde_ia=False,
            tiempo_segundos=round(time.perf_counter() - inicio, 2),
        )
    finally:
        estado.semaforo_llm.release()


@app.post("/evento/rescate", tags=["Tutor"], dependencies=[Depends(requerir_sesion)])
async def registrar_evento_rescate(evento: EventoRescate) -> Dict[str, str]:
    """Registra de forma anónima qué paso generó apertura de ayuda de rescate."""
    await asyncio.to_thread(
        estado.telemetria.registrar_rescate,
        evento.programa.strip().lower(),
        evento.guia_id,
        evento.guia_titulo,
        evento.paso_titulo,
        evento.guia_rescate_id,
    )
    return {"estado": "ok"}


@app.get("/admin", include_in_schema=False)
async def servir_panel_docente(request: Request):
    """Sirve el panel docente únicamente a usuarios con rol docente/admin de Moodle."""
    sesion = await obtener_sesion_opcional(request)
    if sesion is None:
        return RedirectResponse(url=f"/login?next={quote('/admin', safe='/')}", status_code=302)
    if not sesion.puede_admin:
        return HTMLResponse(
            status_code=403,
            content=(
                "<!DOCTYPE html><html lang='es'><head><meta charset='UTF-8'>"
                "<meta name='viewport' content='width=device-width, initial-scale=1.0'>"
                "<title>Shiro-ls · Acceso restringido</title>"
                "<link rel='stylesheet' href='/static/styles.css'></head>"
                "<body style='display:grid;place-items:center;min-height:100vh;padding:24px;'>"
                "<main style='max-width:440px;background:var(--surface);border:1px solid var(--border);"
                "border-radius:16px;padding:24px;text-align:center;'>"
                "<h1 style='margin:0 0 8px;font-size:1.2rem;'>Acceso restringido</h1>"
                "<p style='margin:0 0 16px;color:var(--ink-secondary);font-size:0.92rem;'>"
                "El Panel Docente está reservado para profesores y administradores de Moodle.</p>"
                "<a href='/' class='btn btn-primary' style='text-decoration:none;'>Volver al tutor</a>"
                "</main></body></html>"
            ),
            headers={"Cache-Control": "no-store"},
        )

    archivo_admin = CARPETA_FRONTEND / "admin.html"
    if archivo_admin.is_file():
        return FileResponse(archivo_admin, headers={"Cache-Control": "no-store"})
    raise HTTPException(status_code=404, detail="Panel docente no encontrado.")


@app.get("/admin/metricas", tags=["Administración"])
async def obtener_metricas_docente(
    _actor: Annotated[Optional[SesionActiva], Depends(requerir_docente_o_admin)],
    dias: Annotated[int, Query(ge=1, le=365)] = 30,
) -> Dict[str, Any]:
    """Devuelve estado en vivo de KAMRUI + telemetría anónima del aula + resumen de seguridad."""
    resumen, salud, seguridad = await asyncio.gather(
        asyncio.to_thread(estado.telemetria.obtener_resumen, dias, 20),
        asyncio.to_thread(_construir_salud_detallada),
        asyncio.to_thread(estado.sesiones.resumen_seguridad, dias),
    )
    return {
        "salud": salud,
        "telemetria": resumen,
        "seguridad": seguridad,
    }


@app.get("/admin/sesiones", tags=["Administración"])
async def listar_sesiones_admin(
    _actor: Annotated[Optional[SesionActiva], Depends(requerir_docente_o_admin)],
    limite: Annotated[int, Query(ge=1, le=250)] = 100,
) -> Dict[str, Any]:
    """Lista sesiones activas y auditoría reciente de accesos para docentes y admins."""
    activas, auditoria, resumen = await asyncio.gather(
        asyncio.to_thread(estado.sesiones.listar_sesiones_activas, limite),
        asyncio.to_thread(estado.sesiones.listar_auditoria_reciente, 30),
        asyncio.to_thread(estado.sesiones.resumen_seguridad, 7),
    )
    return {
        "resumen": resumen,
        "sesiones_activas": activas,
        "auditoria_reciente": auditoria,
    }


@app.post("/admin/sesiones/revocar", tags=["Administración"])
async def revocar_sesiones_admin(
    solicitud: SolicitudRevocarSesiones,
    request: Request,
    actor: Annotated[Optional[SesionActiva], Depends(requerir_docente_o_admin)],
) -> Dict[str, Any]:
    """Permite a docentes/admins cerrar una sesión específica, todas las de un usuario o todas las de alumnos."""
    if solicitud.alcance == "sesion":
        if not solicitud.sesion_id:
            raise HTTPException(status_code=400, detail="Debes indicar 'sesion_id'.")
        revocadas = await asyncio.to_thread(estado.sesiones.revocar_por_prefijo, solicitud.sesion_id)
    elif solicitud.alcance == "usuario":
        if not solicitud.moodle_user_id:
            raise HTTPException(status_code=400, detail="Debes indicar 'moodle_user_id'.")
        revocadas = await asyncio.to_thread(
            estado.sesiones.revocar_todas_usuario,
            solicitud.moodle_user_id,
        )
    else:
        revocadas = await asyncio.to_thread(estado.sesiones.revocar_todas_alumnos)

    actor_nombre = actor.username if actor else "admin_sistema"
    await asyncio.to_thread(
        estado.sesiones.registrar_evento_login,
        actor_nombre,
        actor.moodle_user_id if actor else None,
        "sesion_revocada",
        f"alcance={solicitud.alcance} revocadas={revocadas}",
        _extraer_ip_cliente(request),
    )
    return {"estado": "ok", "alcance": solicitud.alcance, "revocadas": revocadas}


@app.post("/recargar", tags=["Administración"])
async def recargar_guias(
    _actor: Annotated[Optional[SesionActiva], Depends(requerir_docente_o_admin)],
) -> Dict[str, Any]:
    """
    Re-lee los JSON y pasos base en 'datos/' con indexación incremental,
    limpia cachés y refresca el estado de los modelos de Ollama sin reiniciar.
    Protegido: requiere sesión docente/admin, origen local directo (127.0.0.1/::1) o X-Admin-Token válido.
    """
    if estado.coleccion is None:
        raise HTTPException(status_code=503, detail="Base de datos no disponible.")

    async with estado.lock_recarga:
        try:
            embeddings_ok, chat_ok = await asyncio.gather(
                asyncio.to_thread(verificar_ollama, False),
                asyncio.to_thread(verificar_modelo_chat),
            )
            estado.embeddings_disponible = embeddings_ok
            estado.modelo_chat_disponible = chat_ok
            estado.cache_media.clear()
            estado.cache_respuestas.clear()
            estado.cache_orientacion.clear()

            if not estado.embeddings_disponible:
                raise HTTPException(
                    status_code=503,
                    detail=f"Ollama o el modelo '{MODELO_EMBEDDINGS}' no están disponibles.",
                )

            total = await asyncio.to_thread(indexar_base_datos, estado.coleccion)
            return {
                "estado": "recargado",
                "guias_indexadas": total,
                "modelo_chat_disponible": estado.modelo_chat_disponible,
            }
        except HTTPException:
            raise
        except Exception as error:
            raise HTTPException(status_code=500, detail=f"Error al recargar las guías: {error}")


# ==============================================================================
# PUNTO DE ENTRADA
# ==============================================================================
if __name__ == "__main__":
    uvicorn.run(
        "servidor_tutor:app",
        host=HOST_SERVIDOR,
        port=PUERTO_SERVIDOR,
        reload=False,
    )
