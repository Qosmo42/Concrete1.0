"""
Glosario bilingüe ES↔EN de Adobe, detección automática de programa y tolerancia a typos
para Illustrator, Photoshop e InDesign (costo < 0.3 ms en CPU de KAMRUI E3B).
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Set, Tuple

RUTA_SINONIMOS_DEFAULT = Path("datos") / "sinonimos_adobe.json"

_FRASES_CACHE: Dict[str, str] = {}
_PROGRAMAS_ALIAS_CACHE: Dict[str, List[str]] = {
    "illustrator": ["illustrator", "ilustrator", "ilustrador", "adobe illustrator", "en ai"],
    "photoshop": ["photoshop", "fotoshop", "fotosop", "adobe photoshop", "en ps"],
    "indesign": ["indesign", "indesing", "in design", "adobe indesign", "en id"],
}
_CARGADO = False


def cargar_glosario_sinonimos(ruta: Path = RUTA_SINONIMOS_DEFAULT, forzar: bool = False) -> Dict[str, str]:
    """Carga datos/sinonimos_adobe.json en memoria (ordenado de frases largas a cortas)."""
    global _FRASES_CACHE, _PROGRAMAS_ALIAS_CACHE, _CARGADO
    if _CARGADO and not forzar:
        return _FRASES_CACHE

    _FRASES_CACHE = {}
    if ruta.is_file():
        try:
            datos = json.loads(ruta.read_text(encoding="utf-8"))
            frases = datos.get("frases") if isinstance(datos, dict) else None
            if isinstance(frases, dict):
                # Ordenar de más larga a más corta para priorizar frases compuestas ('clipping mask')
                for k, v in sorted(frases.items(), key=lambda kv: len(kv[0]), reverse=True):
                    kl = str(k).strip().lower()
                    vl = str(v).strip().lower()
                    if kl and vl:
                        _FRASES_CACHE[kl] = vl
            aliases = datos.get("programas_alias") if isinstance(datos, dict) else None
            if isinstance(aliases, dict):
                nuevos: Dict[str, List[str]] = {}
                for prog, lista in aliases.items():
                    if prog in {"illustrator", "photoshop", "indesign"} and isinstance(lista, list):
                        nuevos[prog] = [str(a).strip().lower() for a in lista if str(a).strip()]
                if nuevos:
                    _PROGRAMAS_ALIAS_CACHE = nuevos
        except Exception as err:
            print(f"⚠️ No se pudo leer '{ruta}': {err}")

    _CARGADO = True
    return _FRASES_CACHE


def detectar_programa_en_consulta(texto_normalizado: str) -> Optional[str]:
    """
    Detecta si el estudiante mencionó explícitamente Illustrator, Photoshop o InDesign
    (incluyendo errores frecuentes como 'ilustrator', 'fotoshop', 'indesing').
    Si menciona más de un programa, devuelve None para no sesgar.
    """
    if not texto_normalizado:
        return None
    if not _CARGADO:
        cargar_glosario_sinonimos()

    detectados: Set[str] = set()
    padded = f" {texto_normalizado} "
    for programa, aliases in _PROGRAMAS_ALIAS_CACHE.items():
        for alias in aliases:
            if f" {alias} " in padded:
                detectados.add(programa)
                break

    if len(detectados) == 1:
        return next(iter(detectados))
    return None


def expandir_consulta_sinonimos(texto_normalizado: str) -> Tuple[str, List[str]]:
    """
    Expande frases/términos en inglés o modismos estudiantiles de Adobe a sus equivalentes
    en español del catálogo. Devuelve (texto_expandido, sinonimos_activados).
    """
    if not texto_normalizado:
        return "", []
    if not _CARGADO:
        cargar_glosario_sinonimos()
    if not _FRASES_CACHE:
        return texto_normalizado, []

    agregados: List[str] = []
    padded = f" {texto_normalizado} "
    activados: List[str] = []

    for frase_src, equivalentes in _FRASES_CACHE.items():
        if f" {frase_src} " in padded:
            agregados.append(equivalentes)
            activados.append(frase_src)

    if not agregados:
        return texto_normalizado, []

    texto_final = f"{texto_normalizado} {' '.join(agregados)}"
    return re.sub(r"\s+", " ", texto_final).strip(), activados


def distancia_edicion_le_1(a: str, b: str) -> bool:
    """
    Comprueba en O(len) si dos tokens difieren a lo sumo en 1 edición
    (inserción, borrado, sustitución o transposición adyacente Damerau-Levenshtein).
    """
    if a == b:
        return True
    la, lb = len(a), len(b)
    if abs(la - lb) > 1:
        return False

    if la == lb:
        diffs = [i for i in range(la) if a[i] != b[i]]
        if len(diffs) == 1:
            return True
        if len(diffs) == 2:
            i, j = diffs
            return j == i + 1 and a[i] == b[j] and a[j] == b[i]
        return False

    # Asegurar que 'corta' sea la de menor longitud
    corta, larga = (a, b) if la < lb else (b, a)
    i = j = 0
    usado = False
    while i < len(corta) and j < len(larga):
        if corta[i] == larga[j]:
            i += 1
            j += 1
        elif not usado:
            usado = True
            j += 1
        else:
            return False
    return True


def buscar_match_typo(
    token: str,
    vocabulario: Iterable[str],
    idf_map: Optional[Dict[str, float]] = None,
) -> Optional[str]:
    """
    Busca de forma determinista el mejor término del vocabulario a distancia de edición <= 1
    para tokens de >= 5 caracteres (evita falsos positivos en palabras cortas).
    """
    if len(token) < 5:
        return None
    lt = len(token)
    primera = token[0]
    candidatos = [
        v for v in vocabulario
        if len(v) >= 5
        and abs(len(v) - lt) <= 1
        and (v[0] == primera or v[1:3] == token[1:3])
        and distancia_edicion_le_1(token, v)
    ]
    if not candidatos:
        return None
    if idf_map:
        return max(candidatos, key=lambda v: (idf_map.get(v, 0.0), v))
    return min(candidatos)
