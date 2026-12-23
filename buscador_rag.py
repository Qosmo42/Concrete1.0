"""
Motor RAG Híbrido Modular — Tutor Visual de Programas Adobe
-----------------------------------------------------------
En 3 líneas, ¿qué hace este archivo?
1. Resuelve fichas modulares ('datos/*.json' + 'pasos_base_*.json') con indexación incremental
   por huella SHA-256, embeddings en lote con Ollama ('bge-m3') y persistencia ligera en NumPy (.npz + JSON).
2. Ejecuta búsqueda híbrida de baja latencia (similitud semántica densa + BM25F español en memoria)
   con cliente persistente IPv4 (127.0.0.1), caché LRU de embeddings y escudo anti-alucinaciones calibrado.
3. Incluye detección de rama recomendada en bifurcaciones, catálogo agrupado para menús rápidos
   y el simulador interactivo de consola para pruebas locales.
"""

from __future__ import annotations

import copy
import hashlib
import json
import math
import os
import re
import sys
import unicodedata
from collections import Counter, OrderedDict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

try:
    import numpy as np
    import ollama
except ImportError as error:
    print("\n❌ Error: Falta instalar las librerías necesarias.")
    print(f"Detalle técnico: {error}")
    print("👉 Ejecuta en tu terminal: pip install ollama numpy\n")
    sys.exit(1)

from shiro.esquemas import GuiaSchema, PasoBaseSchema
from shiro.sinonimos import (
    buscar_match_typo,
    cargar_glosario_sinonimos,
    detectar_programa_en_consulta,
    expandir_consulta_sinonimos,
)


# ==============================================================================
# CONFIGURACIÓN GENERAL DEL MOTOR RAG
# ==============================================================================
CARPETA_DATOS = Path("datos")
CARPETA_INDICE = Path(os.getenv("TUTOR_CARPETA_INDICE", "indice_vectores"))
CARPETA_BD = CARPETA_INDICE  # Alias retrocompatible
MODELO_EMBEDDINGS = os.getenv("TUTOR_MODELO_EMBEDDINGS", "bge-m3")
EMBED_KEEP_ALIVE = os.getenv("TUTOR_EMBED_KEEP_ALIVE", "60m")
# KAMRUI E3B (Ryzen 5 7530U): 6 núcleos físicos Zen 3 (evitar SMT/12 hilos en llama.cpp CPU)
OLLAMA_NUM_THREAD = int(os.getenv("TUTOR_NUM_THREAD", "6"))
EMBED_BATCH_SIZE = int(os.getenv("TUTOR_EMBED_BATCH_SIZE", "16"))

# Usar 127.0.0.1 explícitamente evita picos de ~1000ms por fallback IPv6 (::1) en Windows
OLLAMA_HOST = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434")
if "://localhost" in OLLAMA_HOST:
    OLLAMA_HOST = OLLAMA_HOST.replace("://localhost", "://127.0.0.1")
if not OLLAMA_HOST.startswith(("http://", "https://")):
    OLLAMA_HOST = f"http://{OLLAMA_HOST}"

# Umbrales calibrados para el score híbrido (0.0 a 1.0)
UMBRAL_SIMILITUD = 0.46               # Confianza mínima para aceptar una guía
UMBRAL_ALTERNATIVA = 0.38             # Confianza mínima para mostrar alternativas
UMBRAL_DENSO_PURO_SIN_LEXICO = 0.58   # Exigencia más estricta si no hay coincidencia léxica

# Stopwords en español para BM25F (se eliminan palabras funcionales de relleno;
# se preservan términos con valor en comandos Adobe como 'crear', 'nuevo' y 'ver')
STOPWORDS_ES: Set[str] = {
    "a", "al", "algo", "algun", "alguna", "algunas", "alguno", "algunos", "ante",
    "aparece", "aparecen", "asi", "como", "con", "cual", "cuales", "cuando",
    "de", "del", "desde", "donde", "el", "ella", "ellas", "ello", "ellos", "en",
    "entre", "era", "es", "esa", "esas", "ese", "eso", "esos", "esta", "estan",
    "estar", "estas", "este", "esto", "estos", "hacer", "hago", "hasta", "hay",
    "la", "las", "le", "les", "lo", "los", "mas", "me", "mi", "mis", "mucho", "muy",
    "necesito", "ni", "no", "nos", "o", "otra", "otro", "para", "pero", "poder",
    "poner", "por", "porque", "puede", "puedo", "que", "quien", "quiero", "sale",
    "salen", "se", "sea", "ser", "si", "sin", "sobre", "solo", "son", "su", "sus",
    "tambien", "tan", "te", "tener", "tengo", "ti", "todo", "todos", "tu", "tus",
    "un", "una", "unas", "uno", "unos", "usar", "uso", "va", "vez", "y", "ya", "yo",
    "adobe", "illustrator", "photoshop", "indesign",
}

# Términos genéricos de interfaz que NO deben contar como evidencia léxica exclusiva
# (se normalizan con _stem_es() al cargar el módulo para evitar desajustes de stemming).
_TERMINOS_GENERICOS_CRUDOS: Set[str] = {
    "herramienta", "herramientas", "objeto", "objetos", "figura", "figuras",
    "dibujo", "dibujos", "dibujar", "elemento", "elementos", "cosa", "cosas",
    "parte", "partes", "opcion", "opciones", "menu", "menus", "icono", "iconos",
    "boton", "botones", "tecla", "teclas", "atajo", "atajos", "paso", "pasos",
    "pantalla", "programa", "archivo", "crear", "poner", "quitar",
    "cambiar", "trabajo", "aparecer", "salir", "ver", "clic", "click",
}

# Cliente HTTP persistente (reutiliza conexiones keep-alive -> ~18 ms constantes)
_cliente_ollama_sync: Optional[ollama.Client] = None


def obtener_cliente_ollama() -> ollama.Client:
    """Devuelve un cliente Ollama síncrono persistente apuntando a 127.0.0.1."""
    global _cliente_ollama_sync
    if _cliente_ollama_sync is None:
        _cliente_ollama_sync = ollama.Client(host=OLLAMA_HOST)
    return _cliente_ollama_sync


def crear_cliente_ollama_async() -> ollama.AsyncClient:
    """Crea un cliente Ollama asíncrono persistente para FastAPI."""
    return ollama.AsyncClient(host=OLLAMA_HOST)


# ==============================================================================
# CACHÉ LRU LIGERA PARA EMBEDDINGS DE CONSULTAS
# ==============================================================================
class _CacheLRU:
    """Caché LRU acotada en memoria para evitar recomputar embeddings repetidos."""

    def __init__(self, capacidad: int = 256) -> None:
        self.capacidad = capacidad
        self._datos: OrderedDict[str, List[float]] = OrderedDict()

    def get(self, clave: str) -> Optional[List[float]]:
        if clave not in self._datos:
            return None
        self._datos.move_to_end(clave)
        return self._datos[clave]

    def set(self, clave: str, valor: List[float]) -> None:
        self._datos[clave] = valor
        self._datos.move_to_end(clave)
        if len(self._datos) > self.capacidad:
            self._datos.popitem(last=False)

    def clear(self) -> None:
        self._datos.clear()

    def __len__(self) -> int:
        return len(self._datos)


_cache_embeddings = _CacheLRU(capacidad=512)


# ==============================================================================
# NORMALIZACIÓN Y TOKENIZACIÓN EN ESPAÑOL (SIN DEPENDENCIAS EXTERNAS)
# ==============================================================================
def normalizar_texto(texto: str) -> str:
    """Convierte a minúsculas, elimina tildes y colapsa espacios."""
    texto_nfkd = unicodedata.normalize("NFKD", texto.lower())
    sin_tildes = "".join(c for c in texto_nfkd if not unicodedata.combining(c))
    sin_tildes = re.sub(r"[^a-z0-9\+\s]", " ", sin_tildes)
    return re.sub(r"\s+", " ", sin_tildes).strip()


def _stem_es(token: str) -> str:
    """Stemming ligero conservador para español (plurales y flexiones comunes)."""
    if len(token) <= 3:
        return token

    # Sufijos verbales / nominales frecuentes en dudas de diseño
    for sufijo in ("aciones", "iciones", "amiento", "imiento", "acion", "icion"):
        if token.endswith(sufijo) and len(token) - len(sufijo) >= 4:
            return token[: -len(sufijo)]

    for sufijo in ("ando", "iendo", "ados", "adas", "idos", "idas"):
        if token.endswith(sufijo) and len(token) - len(sufijo) >= 4:
            return token[: -len(sufijo)]

    if token.endswith(("ar", "er", "ir")) and len(token) >= 5:
        return token[:-2]

    if token.endswith("ces") and len(token) >= 5:
        return token[:-3] + "z"

    if token.endswith("es") and len(token) >= 5 and token[-3] not in "aeiou":
        return token[:-2]

    if token.endswith("s") and len(token) >= 4:
        token = token[:-1]

    if token.endswith(("o", "a")) and len(token) >= 6:
        token = token[:-1]

    return token


# Conjunto ya procesado con _stem_es() para garantizar coincidencia exacta con tokenizar_es()
TERMINOS_GENERICOS_DISENO: Set[str] = {_stem_es(t) for t in _TERMINOS_GENERICOS_CRUDOS}


def _longitud_prefijo_comun(a: str, b: str) -> int:
    """Devuelve la longitud del prefijo común entre dos tokens."""
    limite = min(len(a), len(b))
    i = 0
    while i < limite and a[i] == b[i]:
        i += 1
    return i


def tokenizar_es(texto: str, incluir_atajos_letra: bool = True) -> List[str]:
    """
    Tokeniza una frase en español para BM25F:
    - Normaliza acentos y puntuación.
    - Conserva letras sueltas de atajo cuando se mencionan explícitamente (ej. 'tecla v', 'atajo p').
    - Aplica stemming ligero para unificar singular/plural y conjugaciones.
    """
    norm = normalizar_texto(texto)
    if not norm:
        return []

    palabras = norm.split()
    tokens: List[str] = []

    for i, palabra in enumerate(palabras):
        limpia = palabra.strip("+")
        if not limpia:
            continue

        # Preservar atajos de 1 letra cuando el alumno dice "tecla v", "pulsar a", "atajo m", etc.
        if len(limpia) == 1 and limpia.isalpha():
            if incluir_atajos_letra and i > 0 and palabras[i - 1] in {
                "tecla", "atajo", "pulsar", "presionar", "presiona", "letra", "ctrl", "cmd", "alt", "mayus", "shift"
            }:
                tokens.append(f"key_{limpia}")
            continue

        if limpia in STOPWORDS_ES:
            continue

        tokens.append(_stem_es(limpia))

    return tokens


# ==============================================================================
# 1. CONEXIÓN CON OLLAMA Y GENERACIÓN DE EMBEDDINGS (LOTE + CACHÉ)
# ==============================================================================
def listar_modelos_ollama(cliente: Optional[ollama.Client] = None) -> List[str]:
    """Devuelve la lista de modelos instalados en Ollama."""
    cli = cliente or obtener_cliente_ollama()
    respuesta = cli.list()
    modelos_crudos = (
        respuesta.get("models", [])
        if isinstance(respuesta, dict)
        else getattr(respuesta, "models", [])
    )
    nombres: List[str] = []
    for m in modelos_crudos:
        nombre = (
            m.get("model") or m.get("name")
            if isinstance(m, dict)
            else getattr(m, "model", "")
        )
        if nombre:
            nombres.append(nombre)
    return nombres


def verificar_ollama(salir_si_falla: bool = True) -> bool:
    """Comprueba que Ollama esté encendido y el modelo de embeddings descargado."""
    try:
        nombres_modelos = listar_modelos_ollama()
        if not any(MODELO_EMBEDDINGS in nombre for nombre in nombres_modelos):
            print(f"\n⚠️ Ollama está activo, pero no encontré el modelo '{MODELO_EMBEDDINGS}'.")
            print(f"👉 Ejecuta en tu terminal: ollama pull {MODELO_EMBEDDINGS}\n")
            if salir_si_falla:
                sys.exit(1)
            return False
        return True
    except Exception as error:
        print("\n❌ No se pudo conectar con Ollama.")
        print(f"Asegúrate de tener Ollama abierto en {OLLAMA_HOST}.")
        print(f"Detalle técnico: {error}\n")
        if salir_si_falla:
            sys.exit(1)
        return False


def obtener_embeddings_lote(textos: List[str]) -> List[List[float]]:
    """
    Genera embeddings en sub-lotes acotados (por defecto 16) con num_thread optimizado
    para evitar timeouts y picos de RAM en CPU (KAMRUI E3B) al crecer el catálogo.
    """
    if not textos:
        return []
    try:
        cliente = obtener_cliente_ollama()
        resultado_total: List[List[float]] = []
        tam_lote = max(1, EMBED_BATCH_SIZE)
        for i in range(0, len(textos), tam_lote):
            sublote = textos[i : i + tam_lote]
            respuesta = cliente.embed(
                model=MODELO_EMBEDDINGS,
                input=sublote,
                keep_alive=EMBED_KEEP_ALIVE,
                options={"num_thread": OLLAMA_NUM_THREAD},
            )
            embeddings = (
                respuesta["embeddings"]
                if isinstance(respuesta, dict)
                else respuesta.embeddings
            )
            resultado_total.extend(list(vec) for vec in embeddings)
        return resultado_total
    except Exception as error:
        raise RuntimeError(f"Error al generar embeddings por lote con Ollama: {error}") from error


def obtener_embedding(texto: str, usar_cache: bool = True) -> List[float]:
    """Convierte un texto en vector numérico usando bge-m3 en Ollama (con caché LRU)."""
    clave = normalizar_texto(texto)
    if usar_cache and clave:
        en_cache = _cache_embeddings.get(clave)
        if en_cache is not None:
            return en_cache

    try:
        cliente = obtener_cliente_ollama()
        respuesta = cliente.embed(
            model=MODELO_EMBEDDINGS,
            input=texto,
            keep_alive=EMBED_KEEP_ALIVE,
            options={"num_thread": OLLAMA_NUM_THREAD},
        )
        embeddings = (
            respuesta["embeddings"]
            if isinstance(respuesta, dict)
            else respuesta.embeddings
        )
        vector = list(embeddings[0])
        if usar_cache and clave:
            _cache_embeddings.set(clave, vector)
        return vector
    except Exception as error:
        raise RuntimeError(f"Error al generar embedding con Ollama: {error}") from error


async def obtener_embedding_async(
    texto: str,
    cliente_async: ollama.AsyncClient,
    usar_cache: bool = True,
) -> Tuple[List[float], bool]:
    """Versión asíncrona no bloqueante de obtener_embedding; devuelve (vector, cache_hit)."""
    clave = normalizar_texto(texto)
    if usar_cache and clave:
        en_cache = _cache_embeddings.get(clave)
        if en_cache is not None:
            return en_cache, True

    try:
        respuesta = await cliente_async.embed(
            model=MODELO_EMBEDDINGS,
            input=texto,
            keep_alive=EMBED_KEEP_ALIVE,
            options={"num_thread": OLLAMA_NUM_THREAD},
        )
        embeddings = (
            respuesta["embeddings"]
            if isinstance(respuesta, dict)
            else respuesta.embeddings
        )
        vector = list(embeddings[0])
        if usar_cache and clave:
            _cache_embeddings.set(clave, vector)
        return vector, False
    except Exception as error:
        raise RuntimeError(f"Error al generar embedding asíncrono con Ollama: {error}") from error


# ==============================================================================
# 2. CARGA DE PASOS BASE REUTILIZABLES Y RESOLUCIÓN DE FICHAS
# ==============================================================================
def cargar_catalogo_pasos_base() -> Dict[str, Dict[str, Any]]:
    """
    Lee todos los archivos 'pasos_base_*.json' dentro de 'datos/' y los combina.
    """
    catalogo: Dict[str, Dict[str, Any]] = {}
    if not CARPETA_DATOS.exists():
        return catalogo

    for archivo in sorted(CARPETA_DATOS.glob("pasos_base_*.json")):
        try:
            with archivo.open("r", encoding="utf-8") as f:
                contenido = json.load(f)

            if not isinstance(contenido, dict):
                print(f"⚠️ '{archivo.name}' debe ser un objeto JSON {{ ... }}.")
                continue

            catalogo.update(contenido)
            print(f"🧩 Catálogo cargado '{archivo.name}': {len(contenido)} pasos reutilizables.")

        except json.JSONDecodeError as error:
            raise RuntimeError(
                f"Error de sintaxis en '{archivo.name}' (línea {error.lineno}): {error.msg}"
            ) from error

    return catalogo


def resolver_lista_pasos(
    pasos_crudos: List[Dict[str, Any]],
    catalogo_base: Dict[str, Dict[str, Any]],
    ficha_id: str,
) -> List[Dict[str, Any]]:
    """
    Reemplaza referencias {'ref': '...'} con el bloque real del catálogo base,
    respetando sobrescrituras y resolviendo recursivamente bifurcaciones.
    """
    pasos_resueltos: List[Dict[str, Any]] = []

    for item in pasos_crudos:
        if item.get("tipo") == "bifurcacion":
            bifurcacion = copy.deepcopy(item)
            ramas_resueltas = []
            for rama in bifurcacion.get("ramas", []):
                rama_copia = copy.deepcopy(rama)
                rama_copia["pasos"] = resolver_lista_pasos(
                    rama.get("pasos", []), catalogo_base, ficha_id
                )
                ramas_resueltas.append(rama_copia)
            bifurcacion["ramas"] = ramas_resueltas
            pasos_resueltos.append(bifurcacion)
            continue

        if "ref" in item:
            ref_id = item["ref"]
            if ref_id not in catalogo_base:
                print(
                    f"⚠️ Advertencia en '{ficha_id}': el paso base '{ref_id}' "
                    "no existe en pasos_base_*.json."
                )
                continue

            paso_final = copy.deepcopy(catalogo_base[ref_id])
            for clave, valor in item.items():
                if clave == "ref":
                    continue
                if (
                    clave == "rescate"
                    and isinstance(valor, dict)
                    and isinstance(paso_final.get("rescate"), dict)
                ):
                    paso_final["rescate"].update(valor)
                else:
                    paso_final[clave] = valor

            paso_final["tipo"] = "paso"
            paso_final["es_compartido"] = True
            paso_final["ref_origen"] = ref_id
            pasos_resueltos.append(paso_final)
            continue

        paso_normal = copy.deepcopy(item)
        paso_normal.setdefault("tipo", "paso")
        paso_normal["es_compartido"] = False
        pasos_resueltos.append(paso_normal)

    return pasos_resueltos


def cargar_fichas_resueltas() -> List[Dict[str, Any]]:
    """Carga los catálogos base y todas las fichas JSON de programas."""
    if not CARPETA_DATOS.exists():
        raise FileNotFoundError(f"No se encontró la carpeta '{CARPETA_DATOS}/'.")

    catalogo_base = cargar_catalogo_pasos_base()

    archivos_guias = [
        archivo
        for archivo in sorted(CARPETA_DATOS.glob("*.json"))
        if not archivo.name.startswith(("pasos_base_", "sinonimos_"))
    ]

    if not archivos_guias:
        raise FileNotFoundError(
            f"No hay archivos de guías (ej. illustrator.json) en '{CARPETA_DATOS}/'."
        )

    todas_las_fichas: List[Dict[str, Any]] = []

    for archivo in archivos_guias:
        try:
            with archivo.open("r", encoding="utf-8") as f:
                contenido = json.load(f)

            if not isinstance(contenido, list):
                print(f"⚠️ Se omitió '{archivo.name}': debe ser una lista JSON [ ... ].")
                continue

            for ficha in contenido:
                ficha_resuelta = copy.deepcopy(ficha)
                ficha_resuelta["pasos"] = resolver_lista_pasos(
                    ficha.get("pasos", []),
                    catalogo_base,
                    str(ficha.get("id", "sin_id")),
                )
                todas_las_fichas.append(ficha_resuelta)

            print(f"📄 Leído '{archivo.name}': {len(contenido)} guías resueltas.")

        except json.JSONDecodeError as error:
            raise RuntimeError(
                f"Error de sintaxis en '{archivo.name}' (línea {error.lineno}): {error.msg}"
            ) from error

    return todas_las_fichas


def validar_integridad_datos(lanzar_si_falla: bool = False) -> Dict[str, Any]:
    """
    Audita todos los JSON en 'datos/':
    - Sintaxis UTF-8 válida.
    - Sin IDs duplicados de guías.
    - Todas las referencias 'ref' existen en pasos_base_*.json (incluyendo bifurcaciones).
    - Todos los 'guia_rescate_id' apuntan a guías existentes.
    """
    errores: List[str] = []
    catalogo_base: Dict[str, Dict[str, Any]] = {}

    if not CARPETA_DATOS.exists():
        errores.append(f"No existe la carpeta '{CARPETA_DATOS}/'.")
    else:
        for archivo in sorted(CARPETA_DATOS.glob("pasos_base_*.json")):
            try:
                with archivo.open("r", encoding="utf-8") as f:
                    contenido = json.load(f)
                if not isinstance(contenido, dict):
                    errores.append(f"'{archivo.name}' debe ser un objeto JSON.")
                    continue
                for ref_k, bloque_v in contenido.items():
                    try:
                        PasoBaseSchema.model_validate(bloque_v)
                    except Exception as verr:
                        errores.append(f"Esquema inválido en '{archivo.name}:{ref_k}': {verr}")
                catalogo_base.update(contenido)
            except (UnicodeDecodeError, json.JSONDecodeError) as err:
                errores.append(f"JSON inválido en '{archivo.name}': {err}")

    guias_crudas: List[Tuple[str, Dict[str, Any]]] = []
    ids_vistos: Set[str] = set()
    ids_duplicados: List[str] = []

    if CARPETA_DATOS.exists():
        for archivo in sorted(CARPETA_DATOS.glob("*.json")):
            if archivo.name.startswith(("pasos_base_", "sinonimos_")):
                continue
            try:
                with archivo.open("r", encoding="utf-8") as f:
                    contenido = json.load(f)
                if not isinstance(contenido, list):
                    errores.append(f"'{archivo.name}' debe ser una lista JSON.")
                    continue
                for ficha in contenido:
                    fid = str(ficha.get("id", "")).strip()
                    if not fid:
                        errores.append(f"Guía sin 'id' en '{archivo.name}'.")
                        continue
                    try:
                        GuiaSchema.model_validate(ficha)
                    except Exception as verr:
                        errores.append(f"Esquema inválido en '{archivo.name}:{fid}': {verr}")
                    if fid in ids_vistos:
                        ids_duplicados.append(fid)
                    else:
                        ids_vistos.add(fid)
                    guias_crudas.append((archivo.name, ficha))
            except (UnicodeDecodeError, json.JSONDecodeError) as err:
                errores.append(f"JSON inválido en '{archivo.name}': {err}")

    if ids_duplicados:
        errores.append(f"IDs de guía duplicados: {sorted(set(ids_duplicados))}")

    refs_faltantes: List[str] = []
    rescates_faltantes: List[str] = []

    def _revisar_pasos(pasos: List[Dict[str, Any]], origen: str) -> None:
        for item in pasos:
            if item.get("tipo") == "bifurcacion":
                for rama in item.get("ramas", []):
                    _revisar_pasos(rama.get("pasos", []), f"{origen} > rama:{rama.get('id_rama', '?')}")
                continue
            if "ref" in item and item["ref"] not in catalogo_base:
                refs_faltantes.append(f"{origen} -> ref '{item['ref']}'")
            rescate = item.get("rescate")
            if isinstance(rescate, dict):
                rid = rescate.get("guia_rescate_id")
                if rid is not None and str(rid).strip() and rid not in ids_vistos:
                    rescates_faltantes.append(f"{origen} -> guia_rescate_id '{rid}'")

    for ref_id, paso_base in catalogo_base.items():
        rescate = paso_base.get("rescate")
        if isinstance(rescate, dict):
            rid = rescate.get("guia_rescate_id")
            if rid is not None and str(rid).strip() and rid not in ids_vistos:
                rescates_faltantes.append(f"paso_base:{ref_id} -> guia_rescate_id '{rid}'")

    for nombre_arch, ficha in guias_crudas:
        fid = str(ficha.get("id", "sin_id"))
        _revisar_pasos(ficha.get("pasos", []), f"{nombre_arch}:{fid}")

    if refs_faltantes:
        errores.append(f"Referencias 'ref' inexistentes: {refs_faltantes}")
    if rescates_faltantes:
        errores.append(f"Referencias 'guia_rescate_id' inexistentes: {rescates_faltantes}")

    reporte = {
        "valido": len(errores) == 0,
        "total_pasos_base": len(catalogo_base),
        "total_guias": len(ids_vistos),
        "errores": errores,
    }
    if errores and lanzar_si_falla:
        raise ValueError("Falló la validación de integridad de datos:\n- " + "\n- ".join(errores))
    return reporte


def _extraer_campos_ficha(ficha: Dict[str, Any]) -> Dict[str, str]:
    """
    Extrae campos limpios y específicos de la ficha (omitiendo pasos compartidos genéricos
    como 'Ubicar la Barra de herramientas' para no contaminar vectores ni BM25).
    """
    titulo = str(ficha.get("titulo", "")).strip()
    preguntas_lista = list(ficha.get("preguntas_frecuentes", [])) + list(ficha.get("sintomas", []))
    preguntas = " | ".join(str(p).strip() for p in preguntas_lista if str(p).strip())
    ruta = str(ficha.get("ruta_resumen", ficha.get("ruta_acceso", ""))).strip()
    consejo = str(ficha.get("consejo_profe", "")).strip()

    atajos_dict = ficha.get("atajo_teclado", {}) or {}
    atajos_partes: List[str] = []
    for valor in (atajos_dict.get("windows", ""), atajos_dict.get("mac", "")):
        v = str(valor or "").strip()
        if v and "sin atajo" not in v.lower() and v not in atajos_partes:
            atajos_partes.append(v)
    atajos_str = " | ".join(atajos_partes)

    ramas_partes: List[str] = []
    pasos_partes: List[str] = []
    rescates_partes: List[str] = []

    def recolectar_pasos(lista_pasos: List[Dict[str, Any]]) -> None:
        for bloque in lista_pasos:
            if bloque.get("tipo") == "bifurcacion":
                if bloque.get("pregunta"):
                    ramas_partes.append(str(bloque["pregunta"]))
                for rama in bloque.get("ramas", []):
                    if rama.get("etiqueta_boton"):
                        ramas_partes.append(str(rama["etiqueta_boton"]))
                    for kw in rama.get("palabras_clave", []) or []:
                        if str(kw).strip():
                            ramas_partes.append(str(kw).strip())
                    recolectar_pasos(rama.get("pasos", []))
            else:
                # Excluimos pasos compartidos genéricos (ya aparecen en casi todas las fichas)
                if bloque.get("es_compartido"):
                    continue
                if bloque.get("titulo_corto"):
                    pasos_partes.append(str(bloque["titulo_corto"]))
                if bloque.get("texto"):
                    pasos_partes.append(str(bloque["texto"]))
                rescate = bloque.get("rescate")
                if isinstance(rescate, dict):
                    if rescate.get("etiqueta"):
                        rescates_partes.append(str(rescate["etiqueta"]))
                    if rescate.get("aviso"):
                        rescates_partes.append(str(rescate["aviso"]))

    recolectar_pasos(ficha.get("pasos", []))

    return {
        "titulo": titulo,
        "preguntas": preguntas,
        "ramas": " | ".join(ramas_partes),
        "pasos": " | ".join(pasos_partes),
        "ruta_atajos": " | ".join(p for p in (ruta, atajos_str) if p),
        "rescate_consejo": " | ".join(p for p in (" | ".join(rescates_partes), consejo) if p),
        "atajos_raw": atajos_str,
    }


def construir_texto_busqueda(ficha: Dict[str, Any]) -> str:
    """
    Construye un documento semántico rico y SIN boilerplate repetitivo para bge-m3.
    (El filtro por programa ya se aplica en metadatos; omitir encabezados repetitivos
    evita inflar falsos positivos entre consultas no relacionadas).
    """
    campos = _extraer_campos_ficha(ficha)
    partes = [campos["titulo"]]

    if campos["preguntas"]:
        partes.append(campos["preguntas"])
    if campos["ramas"]:
        partes.append(campos["ramas"])
    if campos["pasos"]:
        # Incluimos títulos y acciones específicas (recortado para mantener el vector enfocado)
        partes.append(campos["pasos"][:650])
    if campos["ruta_atajos"]:
        partes.append(campos["ruta_atajos"])
    if campos["rescate_consejo"]:
        partes.append(campos["rescate_consejo"][:300])

    return "\n".join(p for p in partes if p)


def _extraer_teclas_atajo(atajos_str: str) -> Set[str]:
    """Extrae tokens de atajo tipo 'key_v', 'key_a' desde el campo atajo_teclado."""
    if not atajos_str:
        return set()
    teclas: Set[str] = set()
    # Coincide con letras solas al inicio o tras separadores: "V", "M (Rectángulo) / L (Elipse)"
    for match in re.finditer(r"(?:^|[\s/\(])([A-Za-z])(?:\s|\(|$|/)", atajos_str):
        teclas.add(f"key_{match.group(1).lower()}")
    return teclas


def _calcular_hash_vector(texto_vector: str) -> str:
    """Huella determinística SHA-256 del texto semántico (decide si recalcular embedding)."""
    payload = f"v3|vec|{MODELO_EMBEDDINGS}|{texto_vector}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:20]


def _calcular_hash_ficha(texto_vector: str, ficha_json: str) -> str:
    """Huella determinística SHA-256 completa (metadatos + contenido visual)."""
    payload = f"v3|full|{MODELO_EMBEDDINGS}|{texto_vector}|{ficha_json}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:20]


# ==============================================================================
# 3. ÍNDICE HÍBRIDO EN MEMORIA (BM25F ESPAÑOL + VECTORES NORMALIZADOS)
# ==============================================================================
@dataclass
class _DocIndexado:
    ficha_id: str
    programa: str
    ficha: Dict[str, Any]
    vector_norm: np.ndarray
    tf_campos: Dict[str, Counter]
    long_campos: Dict[str, int]
    vocab_especifico: Set[str]
    teclas_atajo: Set[str]


class IndiceHibrido:
    """
    Índice híbrido ligero en memoria sincronizado con ChromaDB:
    - Búsqueda vectorial exacta por producto punto en NumPy (< 0.1 ms).
    - Búsqueda léxica BM25F en español con pesos por campo (< 0.2 ms).
    - Acceso O(1) por ID para /guia/{id} y catálogo agrupado para la UI.
    """

    PESOS_CAMPOS: Dict[str, float] = {
        "titulo": 3.4,
        "preguntas": 2.8,
        "ramas": 2.4,
        "pasos": 1.4,
        "ruta_atajos": 1.6,
        "rescate_consejo": 1.0,
    }

    def __init__(self) -> None:
        self.docs: List[_DocIndexado] = []
        self.por_id: Dict[str, _DocIndexado] = {}
        self.idf: Dict[str, float] = {}
        self.avg_len: Dict[str, float] = {}
        self.vocab_global: Set[str] = set()
        self.docs_por_programa: Dict[str, List[_DocIndexado]] = {}
        self.matrices_por_programa: Dict[str, np.ndarray] = {}
        self.vocab_por_programa: Dict[str, Set[str]] = {}
        self.prefijos5_por_programa: Dict[str, Set[str]] = {}

    def reconstruir(
        self,
        fichas: List[Dict[str, Any]],
        vectores_por_id: Dict[str, List[float]],
    ) -> None:
        """Reconstruye el índice en memoria a partir de las fichas resueltas y sus vectores."""
        nuevos_docs: List[_DocIndexado] = []
        por_id: Dict[str, _DocIndexado] = {}
        df_counter: Counter = Counter()
        suma_longs: Dict[str, int] = {c: 0 for c in self.PESOS_CAMPOS}
        vocab_global: Set[str] = set()

        for ficha in fichas:
            ficha_id = str(ficha.get("id", "")).strip()
            if not ficha_id or ficha_id not in vectores_por_id:
                continue

            vec = np.asarray(vectores_por_id[ficha_id], dtype=np.float32)
            norma = float(np.linalg.norm(vec))
            if norma > 0:
                vec = vec / norma

            campos = _extraer_campos_ficha(ficha)
            tf_campos: Dict[str, Counter] = {}
            long_campos: Dict[str, int] = {}
            vocab_doc: Set[str] = set()

            for nombre_campo in self.PESOS_CAMPOS:
                toks = tokenizar_es(campos.get(nombre_campo, ""), incluir_atajos_letra=True)
                tf_campos[nombre_campo] = Counter(toks)
                long_campos[nombre_campo] = len(toks)
                suma_longs[nombre_campo] += len(toks)
                vocab_doc.update(toks)

            teclas = _extraer_teclas_atajo(campos["atajos_raw"])
            if teclas:
                tf_campos["ruta_atajos"].update(teclas)
                vocab_doc.update(teclas)

            for tok in vocab_doc:
                df_counter[tok] += 1
            vocab_global.update(vocab_doc)

            doc = _DocIndexado(
                ficha_id=ficha_id,
                programa=str(ficha.get("programa", "desconocido")).strip().lower(),
                ficha=ficha,
                vector_norm=vec,
                tf_campos=tf_campos,
                long_campos=long_campos,
                vocab_especifico=vocab_doc - TERMINOS_GENERICOS_DISENO,
                teclas_atajo=teclas,
            )
            nuevos_docs.append(doc)
            por_id[ficha_id] = doc

        n_docs = max(1, len(nuevos_docs))
        idf: Dict[str, float] = {}
        for tok, df in df_counter.items():
            # Fórmula BM25+ IDF estable incluso en corpus pequeños (10-500 fichas)
            idf[tok] = math.log(1.0 + (n_docs - df + 0.5) / (df + 0.5))

        avg_len = {
            c: max(1.0, suma_longs[c] / n_docs) for c in self.PESOS_CAMPOS
        }

        # Precomputar índices contiguos por programa y 'todos' para búsqueda O(1) sin np.stack() por consulta
        docs_por_programa: Dict[str, List[_DocIndexado]] = {}
        if nuevos_docs:
            docs_por_programa["todos"] = nuevos_docs
            for doc in nuevos_docs:
                docs_por_programa.setdefault(doc.programa, []).append(doc)

        matrices_por_programa: Dict[str, np.ndarray] = {}
        vocab_por_programa: Dict[str, Set[str]] = {}
        prefijos5_por_programa: Dict[str, Set[str]] = {}

        for clave_prog, lista_docs in docs_por_programa.items():
            matrices_por_programa[clave_prog] = np.ascontiguousarray(
                np.stack([d.vector_norm for d in lista_docs], axis=0),
                dtype=np.float32,
            )
            vocab_prog: Set[str] = set()
            for d in lista_docs:
                vocab_prog.update(d.vocab_especifico)
            vocab_por_programa[clave_prog] = vocab_prog
            prefijos5_por_programa[clave_prog] = {
                v[:5] for v in vocab_prog if len(v) >= 5
            }

        self.docs = nuevos_docs
        self.por_id = por_id
        self.idf = idf
        self.avg_len = avg_len
        self.vocab_global = vocab_global
        self.docs_por_programa = docs_por_programa
        self.matrices_por_programa = matrices_por_programa
        self.vocab_por_programa = vocab_por_programa
        self.prefijos5_por_programa = prefijos5_por_programa

    def _puntuar_bm25f(self, tokens_query: List[str], doc: _DocIndexado) -> Tuple[float, int, int, int]:
        """
        Calcula (score_bm25f, hits_primarios, hits_especificos_total, total_terminos_especificos_query).
        Distingue coincidencias en campos de intención primaria (título, FAQ, ramas, ruta/atajos)
        frente a menciones incidentales en cuerpo de pasos o avisos de rescate.
        """
        if not tokens_query:
            return 0.0, 0, 0, 0

        campos_primarios = {"titulo", "preguntas", "ramas", "ruta_atajos"}
        k1 = 1.4
        b = 0.55
        score = 0.0
        vistos: Set[str] = set()
        hits_primarios = 0
        hits_especificos = 0
        terminos_especificos_q: Set[str] = set()

        for tok in tokens_query:
            es_generico = tok in TERMINOS_GENERICOS_DISENO
            if not es_generico:
                terminos_especificos_q.add(tok)

            if tok in vistos:
                continue
            vistos.add(tok)

            # Matching exacto, por prefijo determinista o por typo (edición <= 1 en >= 5 chars)
            tok_match = tok
            factor_aprox = 1.0
            if tok not in self.idf:
                if len(tok) >= 5:
                    candidatos = [
                        v for v in doc.vocab_especifico
                        if v.startswith(tok[:5]) or (len(v) >= 5 and tok.startswith(v[:5]))
                    ]
                    if candidatos:
                        tok_match = max(
                            candidatos,
                            key=lambda v: (_longitud_prefijo_comun(tok, v), self.idf.get(v, 0.0), v),
                        )
                        factor_aprox = 0.94
                    else:
                        typo_match = buscar_match_typo(tok, doc.vocab_especifico, self.idf)
                        if typo_match:
                            tok_match = typo_match
                            factor_aprox = 0.88
                        else:
                            continue
                else:
                    continue

            pseudo_tf = 0.0
            match_en_primario = False
            for campo, peso in self.PESOS_CAMPOS.items():
                tf = doc.tf_campos[campo].get(tok_match, 0)
                if tf > 0:
                    denom_norm = 1.0 - b + b * (doc.long_campos[campo] / self.avg_len[campo])
                    pseudo_tf += peso * (tf / max(0.3, denom_norm))
                    if campo in campos_primarios:
                        match_en_primario = True

            if pseudo_tf > 0:
                idf_val = self.idf.get(tok_match, 1.0)
                score += factor_aprox * idf_val * ((pseudo_tf * (k1 + 1.0)) / (pseudo_tf + k1))
                if not es_generico:
                    hits_especificos += 1
                    if match_en_primario:
                        hits_primarios += 1

        return score, hits_primarios, hits_especificos, len(terminos_especificos_q)

    def buscar_con_vector(
        self,
        vector_pregunta: List[float],
        pregunta_alumno: str,
        programa: Optional[str] = None,
        n_resultados: int = 3,
    ) -> List[Dict[str, Any]]:
        """
        Combina similitud coseno densa (bge-m3) + BM25F español en un score calibrado
        con escudo anti-alucinaciones para términos fuera de dominio.
        """
        prog = programa.strip().lower() if programa else None
        norm_pregunta = normalizar_texto(pregunta_alumno)

        # En modo 'todos', detectar si el alumno mencionó explícitamente un programa con guías cargadas
        if not prog or prog == "todos":
            prog_detectado = detectar_programa_en_consulta(norm_pregunta)
            if prog_detectado and prog_detectado in self.docs_por_programa:
                clave_prog = prog_detectado
            else:
                clave_prog = "todos"
        else:
            clave_prog = prog

        candidatos = self.docs_por_programa.get(clave_prog)
        if not candidatos:
            return []

        q_vec = np.asarray(vector_pregunta, dtype=np.float32)
        q_norm = float(np.linalg.norm(q_vec))
        if q_norm > 0:
            q_vec = q_vec / q_norm

        matriz = self.matrices_por_programa[clave_prog]
        similitudes_densas = np.clip(matriz @ q_vec, 0.0, 1.0)

        # Expandir términos Adobe en inglés y modismos (clipping mask, pathfinder, artboard...)
        texto_expandido, sinonimos_activados = expandir_consulta_sinonimos(norm_pregunta)
        tokens_q = tokenizar_es(texto_expandido, incluir_atajos_letra=True)

        # Si hubo expansión bilingüe (ej. "clipping mask" -> "clipping mask mascara recorte"),
        # descartar los tokens originales en inglés ausentes del corpus para no diluir la cobertura
        tokens_especificos_q = {t for t in tokens_q if t not in TERMINOS_GENERICOS_DISENO}
        vocab_candidatos = self.vocab_por_programa[clave_prog]
        prefijos5_candidatos = self.prefijos5_por_programa[clave_prog]

        def _es_conocido(t: str) -> bool:
            if t in vocab_candidatos:
                return True
            if len(t) >= 5 and t[:5] in prefijos5_candidatos:
                return True
            return buscar_match_typo(t, vocab_candidatos) is not None

        if sinonimos_activados:
            tokens_conocidos = [t for t in tokens_q if t in TERMINOS_GENERICOS_DISENO or _es_conocido(t)]
            if any(t not in TERMINOS_GENERICOS_DISENO for t in tokens_conocidos):
                tokens_q = tokens_conocidos
                tokens_especificos_q = {t for t in tokens_q if t not in TERMINOS_GENERICOS_DISENO}

        terminos_conocidos_en_corpus = sum(1 for t in tokens_especificos_q if _es_conocido(t))
        consulta_totalmente_desconocida = (
            len(tokens_especificos_q) > 0 and terminos_conocidos_en_corpus == 0
        )

        # Evaluar todos los candidatos
        evaluados: List[Dict[str, Any]] = []
        for idx, doc in enumerate(candidatos):
            dense = float(similitudes_densas[idx])
            bm25_raw, hits_prim, hits_esp, total_esp = self._puntuar_bm25f(tokens_q, doc)

            bm25_norm = bm25_raw / (bm25_raw + 3.2) if bm25_raw > 0 else 0.0
            cobertura = (hits_esp / total_esp) if total_esp > 0 else 0.0

            if hits_prim > 0:
                # Evidencia fuerte: coincidencia léxica en campos de intención primaria
                hibrido = 0.58 * dense + 0.34 * bm25_norm + 0.08 * cobertura
                if len(tokens_especificos_q) <= 2 and cobertura >= 0.99 and dense >= 0.36:
                    hibrido = max(hibrido, min(0.95, 0.56 + 0.35 * dense + 0.12 * bm25_norm))
            elif hits_esp > 0:
                # Solo coincidencia en pasos/rescate: exigir al menos 2 términos específicos
                # con alta cobertura (evita falsos positivos por una palabra incidental como 'mesa' o 'capas')
                if hits_esp >= 2 and cobertura >= 0.85 and dense >= 0.45:
                    hibrido = 0.62 * dense + 0.28 * bm25_norm + 0.10 * cobertura
                else:
                    hibrido = min(UMBRAL_SIMILITUD - 0.03, 0.72 * dense + 0.16 * bm25_norm)
            else:
                # Sin evidencia léxica específica: exigir señal semántica clara
                factor = 0.80 if consulta_totalmente_desconocida else 0.88
                hibrido = dense * factor
                if dense < UMBRAL_DENSO_PURO_SIN_LEXICO:
                    hibrido = min(hibrido, UMBRAL_SIMILITUD - 0.03)

            hibrido = float(min(0.99, max(0.0, hibrido)))
            evaluados.append({
                "id": doc.ficha_id,
                "programa": doc.programa,
                "similitud": hibrido,
                "similitud_densa": dense,
                "score_bm25": round(bm25_raw, 3),
                "hits_lexicos": hits_esp,
                "hits_primarios": hits_prim,
                "ficha": doc.ficha,
            })

        evaluados.sort(key=lambda item: (item["similitud"], item["similitud_densa"]), reverse=True)
        return evaluados[:n_resultados]

    def obtener_por_id(self, guia_id: str) -> Optional[Dict[str, Any]]:
        doc = self.por_id.get(guia_id)
        return doc.ficha if doc else None

    def listar_catalogo(self, programa: Optional[str] = None) -> List[Dict[str, Any]]:
        """Devuelve un resumen ligero de guías para poblar el menú desplegable de la UI."""
        prog = programa.strip().lower() if programa else None
        items: List[Dict[str, Any]] = []
        for doc in self.docs:
            if prog and prog != "todos" and doc.programa != prog:
                continue
            f = doc.ficha
            atajos = f.get("atajo_teclado", {}) or {}
            preguntas = [
                str(p).strip()
                for p in (f.get("preguntas_frecuentes") or [])
                if str(p).strip()
            ]
            items.append({
                "id": doc.ficha_id,
                "programa": doc.programa,
                "categoria": str(f.get("categoria", "")),
                "titulo": str(f.get("titulo", "")),
                "es_rescate": bool(f.get("es_rescate", False)),
                "atajo_win": str(atajos.get("windows", "")),
                "atajo_mac": str(atajos.get("mac", "")),
                "preguntas_frecuentes": preguntas,
            })
        return items


# Índice global en memoria sincronizado con ChromaDB
indice_hibrido = IndiceHibrido()


def detectar_rama_recomendada(pregunta_alumno: str, ficha: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """
    Si la ficha tiene bifurcación, identifica de forma determinística qué rama
    coincide mejor con la pregunta del alumno (incluyendo sinónimos ES↔EN,
    palabras_clave opcionales por rama y tolerancia ligera a prefijos/typos).
    """
    texto_expandido, _ = expandir_consulta_sinonimos(normalizar_texto(pregunta_alumno))
    tokens_q = set(tokenizar_es(texto_expandido, incluir_atajos_letra=True)) - TERMINOS_GENERICOS_DISENO
    if not tokens_q:
        return None

    def _contar_matches(toks_origen: Set[str], toks_objetivo: Set[str]) -> float:
        total = 0.0
        for tq in toks_origen:
            if tq in toks_objetivo:
                total += 1.0
            elif len(tq) >= 5 and any(
                tv.startswith(tq[:5]) or (len(tv) >= 5 and tq.startswith(tv[:5]))
                for tv in toks_objetivo
            ):
                total += 0.8
            elif len(tq) >= 5 and buscar_match_typo(tq, toks_objetivo) is not None:
                total += 0.75
        return total

    mejor_rama: Optional[Dict[str, Any]] = None
    mejor_puntaje = 0.0

    for bloque in ficha.get("pasos", []):
        if bloque.get("tipo") != "bifurcacion":
            continue
        for rama in bloque.get("ramas", []):
            etiqueta = str(rama.get("etiqueta_boton", ""))
            palabras_extra = " ".join(str(k) for k in (rama.get("palabras_clave") or []))
            toks_etiqueta = set(tokenizar_es(f"{etiqueta} {palabras_extra}")) - TERMINOS_GENERICOS_DISENO
            texto_subpasos = " ".join(
                f"{p.get('titulo_corto', '')} {p.get('texto', '')} {(p.get('rescate') or {}).get('aviso', '')}"
                for p in rama.get("pasos", [])
            )
            toks_pasos = set(tokenizar_es(texto_subpasos)) - TERMINOS_GENERICOS_DISENO

            hits_etiqueta = _contar_matches(tokens_q, toks_etiqueta)
            hits_pasos = _contar_matches(tokens_q, toks_pasos)
            puntaje = hits_etiqueta * 2.5 + hits_pasos * 1.0

            if puntaje > mejor_puntaje:
                mejor_puntaje = puntaje
                mejor_rama = {
                    "id_rama": rama.get("id_rama"),
                    "etiqueta_boton": etiqueta,
                    "puntaje": puntaje,
                }

    return mejor_rama if mejor_puntaje >= 1.8 else None


# ==============================================================================
# 4. ALMACÉN LIGERO DE VECTORES (NUMPY .NPZ + JSON) E INDEXACIÓN INCREMENTAL
# ==============================================================================
class AlmacenVectores:
    """
    Persistencia minimalista en disco sin ChromaDB (~27 MB RSS vs ~100 MB, arranque <15 ms):
    - vectores.npz   : matriz float32 (N x D) + array de IDs (allow_pickle=False).
    - metadatas.json : huellas SHA-256 (vector_hash, content_hash) y resumen por guía.
    Las escrituras son atómicas (archivo temporal + os.replace) para evitar corrupción.
    """

    def __init__(self, carpeta: Path = CARPETA_INDICE) -> None:
        self.carpeta = Path(carpeta)
        self.archivo_vectores = self.carpeta / "vectores.npz"
        self.archivo_metadatas = self.carpeta / "metadatas.json"
        self.carpeta.mkdir(parents=True, exist_ok=True)
        self._total_cache: int = 0

    def cargar(self) -> Tuple[Dict[str, Dict[str, Any]], Dict[str, np.ndarray]]:
        """Carga metadatos y vectores guardados en disco; devuelve ({}, {}) si no existen."""
        if not self.archivo_vectores.is_file() or not self.archivo_metadatas.is_file():
            self._total_cache = 0
            return {}, {}

        try:
            with self.archivo_metadatas.open("r", encoding="utf-8") as f:
                metas_raw = json.load(f)
            if not isinstance(metas_raw, dict):
                return {}, {}

            vectores: Dict[str, np.ndarray] = {}
            with np.load(self.archivo_vectores, allow_pickle=False) as data:
                ids_arr = data["ids"]
                embs_arr = data["embeddings"]
                for i, fid in enumerate(ids_arr):
                    vectores[str(fid)] = np.asarray(embs_arr[i], dtype=np.float32)

            self._total_cache = len(vectores)
            return metas_raw, vectores
        except Exception as err:
            print(f"⚠️ Índice vectorial dañado o incompatible ({err}); se regenerará limpio.")
            self._total_cache = 0
            return {}, {}

    def guardar(
        self,
        ids: List[str],
        vectores_por_id: Dict[str, Any],
        metadatas: Dict[str, Dict[str, Any]],
    ) -> None:
        """Persiste de forma atómica los vectores float32 y metadatos vigentes."""
        self.carpeta.mkdir(parents=True, exist_ok=True)

        tmp_npz = self.carpeta / "vectores.tmp.npz"
        tmp_meta = self.carpeta / "metadatas.tmp.json"

        ids_ordenados = [fid for fid in ids if fid in vectores_por_id]
        if ids_ordenados:
            matriz = np.stack(
                [np.asarray(vectores_por_id[fid], dtype=np.float32) for fid in ids_ordenados],
                axis=0,
            ).astype(np.float32, copy=False)
            ids_np = np.asarray(ids_ordenados, dtype=str)
        else:
            matriz = np.empty((0, 0), dtype=np.float32)
            ids_np = np.asarray([], dtype=str)

        np.savez(tmp_npz, ids=ids_np, embeddings=matriz)
        os.replace(tmp_npz, self.archivo_vectores)

        metas_vigentes = {fid: metadatas[fid] for fid in ids_ordenados if fid in metadatas}
        with tmp_meta.open("w", encoding="utf-8") as f:
            json.dump(metas_vigentes, f, ensure_ascii=False, indent=2, sort_keys=True)
        os.replace(tmp_meta, self.archivo_metadatas)
        self._total_cache = len(ids_ordenados)

    def count(self) -> int:
        """Devuelve la cantidad de guías persistidas en el almacén."""
        if self._total_cache > 0:
            return self._total_cache
        metas, _ = self.cargar()
        return len(metas)


def inicializar_almacen_vectores(carpeta: Optional[Path] = None) -> AlmacenVectores:
    """Abre o inicializa el almacén persistente ligero (NumPy .npz + JSON)."""
    return AlmacenVectores(carpeta or CARPETA_INDICE)


# Alias retrocompatible para código o scripts que importen inicializar_chromadb
inicializar_chromadb = inicializar_almacen_vectores


def indexar_base_datos(almacen: AlmacenVectores, forzar_reindex: bool = False) -> int:
    """
    Indexación incremental idempotente sobre AlmacenVectores (.npz + JSON):
    1. Lee y resuelve todas las fichas en 'datos/'.
    2. Descarta automáticamente guías huérfanas que ya no existen en JSON.
    3. Reutiliza vectores cuya huella semántica 'vector_hash' no haya cambiado (arranque <15 ms).
    4. Embedea en sub-lotes únicamente las fichas cuyo texto semántico cambió.
    5. Reconstruye el índice híbrido en memoria (BM25F + NumPy) y limpia cachés obsoletas.
    """
    cargar_glosario_sinonimos(forzar=True)
    fichas = cargar_fichas_resueltas()
    if not fichas:
        indice_hibrido.reconstruir([], {})
        almacen.guardar([], {}, {})
        return 0

    metas_existentes, mapa_vector_existente = almacen.cargar()

    ids_ordenados: List[str] = []
    ids_actuales: Set[str] = set()
    por_embedear_ids: List[str] = []
    por_embedear_docs: List[str] = []
    metadatas_finales: Dict[str, Dict[str, Any]] = {}
    vectores_finales: Dict[str, Any] = {}
    actualizaciones_meta = 0

    for ficha in fichas:
        ficha_id = str(ficha.get("id", "")).strip()
        if not ficha_id:
            continue
        ids_ordenados.append(ficha_id)
        ids_actuales.add(ficha_id)

        texto_vector = construir_texto_busqueda(ficha)
        ficha_json = json.dumps(ficha, ensure_ascii=False, sort_keys=True)
        vector_hash = _calcular_hash_vector(texto_vector)
        content_hash = _calcular_hash_ficha(texto_vector, ficha_json)

        meta_ficha = {
            "programa": str(ficha.get("programa", "desconocido")).lower(),
            "categoria": str(ficha.get("categoria", "")),
            "titulo": str(ficha.get("titulo", "")),
            "es_rescate": bool(ficha.get("es_rescate", False)),
            "vector_hash": vector_hash,
            "content_hash": content_hash,
        }
        metadatas_finales[ficha_id] = meta_ficha

        meta_prev = metas_existentes.get(ficha_id) or {}
        tiene_vector = ficha_id in mapa_vector_existente
        mismo_vector = (
            not forzar_reindex
            and tiene_vector
            and meta_prev.get("vector_hash") == vector_hash
        )

        if mismo_vector:
            vectores_finales[ficha_id] = mapa_vector_existente[ficha_id]
            if meta_prev.get("content_hash") != content_hash:
                actualizaciones_meta += 1
        else:
            por_embedear_ids.append(ficha_id)
            por_embedear_docs.append(texto_vector)

    huerfanos = [eid for eid in metas_existentes if eid not in ids_actuales]
    if huerfanos:
        print(f"🧹 Eliminadas {len(huerfanos)} guías obsoletas del índice vectorial.")

    if por_embedear_ids:
        print(
            f"🧠 Generando vectores en lote con '{MODELO_EMBEDDINGS}' "
            f"para {len(por_embedear_ids)} guía(s) nueva(s)/modificada(s)..."
        )
        nuevos_vectores = obtener_embeddings_lote(por_embedear_docs)
        for fid, vec in zip(por_embedear_ids, nuevos_vectores):
            vectores_finales[fid] = np.asarray(vec, dtype=np.float32)

    hubo_cambios = bool(huerfanos or por_embedear_ids or actualizaciones_meta)
    if hubo_cambios or not almacen.archivo_vectores.is_file():
        almacen.guardar(ids_ordenados, vectores_finales, metadatas_finales)
        if por_embedear_ids:
            print(f"✅ Índice vectorial (.npz) actualizado ({len(ids_actuales)} guías vigentes).")
        elif actualizaciones_meta:
            print(
                f"📝 Metadatos actualizados sin re-embedding para "
                f"{actualizaciones_meta} guía(s)."
            )
    else:
        print(f"⚡ Sin cambios en JSON: {len(ids_actuales)} vectores reutilizados al instante (.npz).")

    # Reconstruir índice híbrido en memoria y limpiar caché de embeddings
    indice_hibrido.reconstruir(fichas, vectores_finales)
    _cache_embeddings.clear()
    return len(ids_actuales)


def buscar_guias(
    coleccion,
    pregunta_alumno: str,
    programa: Optional[str] = None,
    n_resultados: int = 3,
) -> List[Dict[str, Any]]:
    """
    Búsqueda híbrida síncrona (compatible con la consola interactiva y llamadas previas).
    """
    if not indice_hibrido.docs:
        if coleccion is None or coleccion.count() == 0:
            return []
        indexar_base_datos(coleccion)

    vector_pregunta = obtener_embedding(pregunta_alumno)
    return indice_hibrido.buscar_con_vector(
        vector_pregunta=vector_pregunta,
        pregunta_alumno=pregunta_alumno,
        programa=programa,
        n_resultados=n_resultados,
    )


async def buscar_guias_con_vector_async(
    pregunta_alumno: str,
    cliente_async: ollama.AsyncClient,
    programa: Optional[str] = None,
    n_resultados: int = 3,
) -> Tuple[List[Dict[str, Any]], bool, List[float]]:
    """
    Búsqueda híbrida asíncrona no bloqueante para FastAPI.
    Devuelve (resultados, embedding_cache_hit, vector_pregunta) para alimentar la caché semántica.
    """
    if not indice_hibrido.docs:
        return [], False, []

    vector_pregunta, cache_hit = await obtener_embedding_async(pregunta_alumno, cliente_async)
    resultados = indice_hibrido.buscar_con_vector(
        vector_pregunta=vector_pregunta,
        pregunta_alumno=pregunta_alumno,
        programa=programa,
        n_resultados=n_resultados,
    )
    return resultados, cache_hit, vector_pregunta


async def buscar_guias_async(
    pregunta_alumno: str,
    cliente_async: ollama.AsyncClient,
    programa: Optional[str] = None,
    n_resultados: int = 3,
) -> Tuple[List[Dict[str, Any]], bool]:
    """
    Búsqueda híbrida asíncrona (firma retrocompatible sin vector).
    """
    resultados, cache_hit, _vec = await buscar_guias_con_vector_async(
        pregunta_alumno=pregunta_alumno,
        cliente_async=cliente_async,
        programa=programa,
        n_resultados=n_resultados,
    )
    return resultados, cache_hit


def obtener_guia_por_id(coleccion, guia_id: str) -> Optional[Dict[str, Any]]:
    """
    Recupera una guía exacta por su ID en O(1) desde el índice en memoria.
    """
    return indice_hibrido.obtener_por_id(guia_id)


# ==============================================================================
# 5. VISUALIZACIÓN RÁPIDA ("VER RUTA COMPLETA") Y SIMULADOR INTERACTIVO CLI
# ==============================================================================
def mostrar_ruta_completa(ficha: Dict[str, Any]) -> None:
    """Modo rápido para alumnos intermedios: muestra resumen, atajos y todos los pasos."""
    atajos = ficha.get("atajo_teclado", {})
    print("\n" + "=" * 65)
    print(f"⚡ MODO RUTA COMPLETA: {ficha.get('titulo')}")
    print("=" * 65)
    print(f"🧭 Ruta rápida: {ficha.get('ruta_resumen', '—')}")
    print(f"⌨️  Atajos: Win [{atajos.get('windows', '—')}] | Mac [{atajos.get('mac', '—')}]")
    print("\n📋 Todos los pasos:")

    numero = 1
    for bloque in ficha.get("pasos", []):
        if bloque.get("tipo") == "bifurcacion":
            print(f"\n   🔀 {bloque.get('pregunta')}")
            for rama in bloque.get("ramas", []):
                print(f"      ▸ Opción [{rama.get('etiqueta_boton')}]:")
                for subpaso in rama.get("pasos", []):
                    print(f"        • {subpaso.get('texto')}")
                    print(f"          🎞️  {subpaso.get('media')}")
        else:
            etiqueta_base = " [Paso compartido ♻️]" if bloque.get("es_compartido") else ""
            print(f"   {numero}. {bloque.get('titulo_corto', '')}{etiqueta_base}")
            print(f"      {bloque.get('texto')}")
            print(f"      🎞️  {bloque.get('media')}")
            numero += 1

    if ficha.get("consejo_profe"):
        print(f"\n💡 Consejo del profe: {ficha['consejo_profe']}")
    print("=" * 65 + "\n")


def simular_recorrido_interactivo(
    coleccion,
    ficha: Dict[str, Any],
    es_subguia_rescate: bool = False,
    pila_ids: Optional[Set[str]] = None,
) -> None:
    """Simulador interactivo en terminal para probar las guías paso a paso."""
    pasos = ficha.get("pasos", [])
    if not pasos:
        mostrar_ruta_completa(ficha)
        return

    pila_actual: Set[str] = set(pila_ids) if pila_ids else set()
    ficha_id_actual = str(ficha.get("id", "")).strip()
    if ficha_id_actual:
        pila_actual.add(ficha_id_actual)

    estado_actual: Tuple[int, Optional[Dict[str, Any]], int] = (0, None, 0)
    historial: List[Tuple[int, Optional[Dict[str, Any]], int]] = []

    encabezado = "🛟 GUÍA DE RESCATE" if es_subguia_rescate else "🎯 GUÍA INTERACTIVA"
    print(f"\n{encabezado}: {ficha.get('titulo')}")

    while True:
        idx_bloque, rama_activa, idx_subpaso = estado_actual

        if idx_bloque >= len(pasos):
            print("\n🎉 ¡Excelente! Completaste todos los pasos de esta guía.")
            if ficha.get("consejo_profe"):
                print(f"💡 Consejo del profe: {ficha['consejo_profe']}")
            atajos = ficha.get("atajo_teclado", {})
            print(
                f"⌨️  Atajo para la próxima: Win [{atajos.get('windows', '—')}] | "
                f"Mac [{atajos.get('mac', '—')}]"
            )
            if es_subguia_rescate:
                input("\nPresiona Enter para volver al paso donde te quedaste...")
            print()
            return

        bloque = pasos[idx_bloque]

        if bloque.get("tipo") == "bifurcacion" and rama_activa is None:
            ramas = bloque.get("ramas", [])
            print("\n" + "-" * 65)
            print(f"🔀 {bloque.get('pregunta')}")
            for i, rama in enumerate(ramas, start=1):
                print(f"   [{i}] {rama.get('etiqueta_boton')}")
            print("-" * 65)

            opciones_extra = []
            if historial:
                opciones_extra.append("[A] Atrás")
            opciones_extra.append("[R] Ver ruta completa")
            opciones_extra.append("[Q] Salir de la guía")
            print("   " + " | ".join(opciones_extra))

            eleccion = input("👉 Elige una opción > ").strip().lower()

            if eleccion == "q":
                return
            if eleccion == "r":
                mostrar_ruta_completa(ficha)
                continue
            if eleccion == "a" and historial:
                estado_actual = historial.pop()
                continue
            if eleccion.isdigit() and 1 <= int(eleccion) <= len(ramas):
                historial.append(estado_actual)
                estado_actual = (idx_bloque, ramas[int(eleccion) - 1], 0)
                continue

            print("⚠️ Opción no válida, intenta de nuevo.")
            continue

        if rama_activa is not None:
            lista_rama = rama_activa.get("pasos", [])
            paso = lista_rama[idx_subpaso]
            indicador = (
                f"Rama '{rama_activa.get('etiqueta_boton')}' "
                f"({idx_subpaso + 1}/{len(lista_rama)})"
            )
        else:
            paso = bloque
            indicador = f"Paso {idx_bloque + 1} de {len(pasos)}"

        etiqueta_compartido = " ♻️ [GIF reutilizable]" if paso.get("es_compartido") else ""

        print("\n" + "-" * 65)
        print(f"📍 {indicador} — {paso.get('titulo_corto', 'Instrucción')}{etiqueta_compartido}")
        print(f"📝 {paso.get('texto')}")
        print(f"🎞️  Animación (.gif): {paso.get('media', 'Sin archivo')}")
        print("-" * 65)

        texto_confirmar = paso.get("confirmacion", "Sí, ya lo vi / Siguiente")
        rescate = paso.get("rescate")

        botones = [f"[S] {texto_confirmar}"]
        if historial:
            botones.append("[A] Atrás")
        if rescate:
            botones.append(f"[N] {rescate.get('etiqueta', 'No lo encuentro')}")
        botones.append("[R] Ver ruta completa")
        botones.append("[Q] Salir")

        for b in botones:
            print(f"   {b}")

        accion = input("👉 Tu elección > ").strip().lower()

        if accion == "q":
            return
        if accion == "r":
            mostrar_ruta_completa(ficha)
            continue
        if accion == "a" and historial:
            estado_actual = historial.pop()
            continue
        if accion == "n" and rescate:
            print(f"\n🛟 AYUDA RÁPIDA: {rescate.get('aviso')}")
            rescate_id = rescate.get("guia_rescate_id")
            if rescate_id:
                if rescate_id in pila_actual:
                    print(f"ℹ️ La guía '{rescate_id}' ya está activa en tu recorrido; usa [Q] para volver a ella.")
                elif len(pila_actual) >= 4:
                    print("⚠️ Límite de guías de rescate anidadas alcanzado; vuelve a tu guía anterior.")
                else:
                    ir = input(f"👉 ¿Abrir guía de rescate [{rescate_id}]? (s/n) > ").strip().lower()
                    if ir == "s":
                        guia_rescate = obtener_guia_por_id(coleccion, rescate_id)
                        if guia_rescate:
                            simular_recorrido_interactivo(
                                coleccion,
                                guia_rescate,
                                es_subguia_rescate=True,
                                pila_ids=pila_actual,
                            )
                        else:
                            print(f"⚠️ La guía de rescate '{rescate_id}' no está cargada.")
            continue

        if accion in {"s", ""}:
            historial.append(estado_actual)
            if rama_activa is not None:
                if idx_subpaso + 1 < len(rama_activa.get("pasos", [])):
                    estado_actual = (idx_bloque, rama_activa, idx_subpaso + 1)
                else:
                    estado_actual = (idx_bloque + 1, None, 0)
            else:
                estado_actual = (idx_bloque + 1, None, 0)
            continue

        print("⚠️ Tecla no reconocida. Usa S, A, N, R o Q.")


def mostrar_ranking_y_lanzar(coleccion, resultados: List[Dict[str, Any]]) -> None:
    """Muestra el Top 3 de coincidencias híbridas y abre el simulador interactivo."""
    if not resultados:
        print("\n🤷 No hay guías cargadas para el programa seleccionado.\n")
        return

    print("\n" + "-" * 65)
    print("🔎 DIAGNÓSTICO HÍBRIDO (Dense + BM25F):")
    for pos, item in enumerate(resultados, start=1):
        porcentaje = item["similitud"] * 100
        densa = item.get("similitud_densa", 0.0) * 100
        bm25 = item.get("score_bm25", 0.0)
        titulo = item["ficha"].get("titulo", "Sin título")
        marca = "⭐" if pos == 1 and item["similitud"] >= UMBRAL_SIMILITUD else "  "
        print(
            f"  {marca} #{pos} [{item['id']}] {porcentaje:5.1f}% "
            f"(densa:{densa:4.1f}% bm25:{bm25:4.1f}) — {titulo}"
        )
    print("-" * 65)

    mejor = resultados[0]
    if mejor["similitud"] < UMBRAL_SIMILITUD:
        print(
            f"\n⚠️ Ninguna guía superó el umbral de confianza ({UMBRAL_SIMILITUD * 100:.0f}%).\n"
            "👉 La IA le indicará al alumno que consulte con el profesor sin inventar rutas.\n"
        )
        return

    simular_recorrido_interactivo(coleccion, mejor["ficha"])


def iniciar_consola_interactiva(coleccion) -> None:
    """Bucle principal para probar el buscador híbrido en terminal."""
    programa_activo = "illustrator"

    print("=" * 65)
    print("🤖 PROBADOR RAG HÍBRIDO MODULAR + SIMULADOR INTERACTIVO")
    print("=" * 65)
    print("Comandos útiles:")
    print("  • Escribe una duda de alumno (ej: 'como hacer un triangulo' o 'mover un solo nodo').")
    print("  • 'programa' → cambiar filtro (illustrator / photoshop / indesign / todos).")
    print("  • 'recargar' → re-leer los JSON y pasos base tras editarlos.")
    print("  • 'salir'    → cerrar el programa.\n")

    while True:
        try:
            entrada = input(f"[{programa_activo.upper()}] Duda del alumno > ").strip()
        except (KeyboardInterrupt, EOFError):
            print("\n👋 ¡Hasta luego!")
            break

        if not entrada:
            continue

        comando = entrada.lower()

        if comando in {"salir", "exit", "quit"}:
            print("👋 ¡Sesión de pruebas finalizada!")
            break

        if comando == "recargar":
            indexar_base_datos(coleccion)
            continue

        if comando == "programa":
            nuevo = input(
                "Elige programa (illustrator / photoshop / indesign / todos): "
            ).strip().lower()
            if nuevo in {"illustrator", "photoshop", "indesign", "todos"}:
                programa_activo = nuevo
                print(f"✅ Filtro cambiado a: {programa_activo.upper()}\n")
            else:
                print("⚠️ Opción no válida.\n")
            continue

        try:
            resultados = buscar_guias(
                coleccion=coleccion,
                pregunta_alumno=entrada,
                programa=programa_activo,
                n_resultados=3,
            )
            mostrar_ranking_y_lanzar(coleccion, resultados)
        except Exception as error:
            print(f"\n❌ Ocurrió un error al buscar: {error}\n")


def main() -> None:
    print("\n🚀 Iniciando verificaciones del sistema RAG híbrido...")
    verificar_ollama(salir_si_falla=True)
    coleccion = inicializar_chromadb()
    indexar_base_datos(coleccion)
    iniciar_consola_interactiva(coleccion)


if __name__ == "__main__":
    main()
