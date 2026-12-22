"""Extrae portadas EPUB sin añadir dependencias a PySide6."""

import posixpath
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from urllib.parse import unquote, urlsplit

# Límite para evitar descomprimir imágenes enormes accidentalmente.
MAX_PORTADA_BYTES = 15 * 1024 * 1024
EXTENSIONES_IMAGEN = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp")


def _nombre_tag(elemento):
    return elemento.tag.rsplit("}", 1)[-1]


def _ruta_interna(directorio_opf, href):
    """Convierte una referencia OPF a la ruta del fichero dentro del ZIP."""
    return posixpath.normpath(
        posixpath.join(directorio_opf, unquote(urlsplit(href).path))
    )


def leer_portada_epub(ruta):
    """Devuelve bytes de la portada de un EPUB, o None si no se encuentra."""
    try:
        with zipfile.ZipFile(Path(ruta)) as epub:
            # La especificación EPUB indica dónde está su paquete OPF.
            contenedor = ET.fromstring(epub.read("META-INF/container.xml"))
            opf_path = next(
                (n.get("full-path") for n in contenedor.iter()
                 if _nombre_tag(n) == "rootfile" and n.get("full-path")),
                None,
            )
            if not opf_path:
                return None

            opf = ET.fromstring(epub.read(opf_path))
            directorio_opf = posixpath.dirname(opf_path)
            manifiesto = {}
            cover_id = None

            for nodo in opf.iter():
                if _nombre_tag(nodo) == "item" and nodo.get("id"):
                    manifiesto[nodo.get("id")] = nodo
                elif _nombre_tag(nodo) == "meta":
                    if nodo.get("name", "").lower() == "cover":
                        cover_id = nodo.get("content")

            candidatos = []
            if cover_id in manifiesto:
                candidatos.append(manifiesto[cover_id])

            # EPUB 3: properties="cover-image" en el manifiesto.
            candidatos.extend(
                item for item in manifiesto.values()
                if "cover-image" in item.get("properties", "").split()
            )

            # Fallback EPUB con imágenes de portada pero sin metadatos explícitos.
            candidatos.extend(
                item for item in manifiesto.values()
                if "cover" in item.get("href", "").lower()
            )

            vistos = set()
            for item in candidatos:
                href = item.get("href", "")
                nombre = _ruta_interna(directorio_opf, href)
                if nombre in vistos or not nombre.lower().endswith(EXTENSIONES_IMAGEN):
                    continue
                vistos.add(nombre)
                try:
                    info = epub.getinfo(nombre)
                    if info.file_size <= MAX_PORTADA_BYTES:
                        return epub.read(info)
                except KeyError:
                    continue

            # Último recurso: imagen en una carpeta con "cover" en el nombre.
            for info in epub.infolist():
                nombre = info.filename.lower()
                if (
                    "cover" in nombre
                    and nombre.endswith(EXTENSIONES_IMAGEN)
                    and info.file_size <= MAX_PORTADA_BYTES
                ):
                    return epub.read(info)

    except (OSError, zipfile.BadZipFile, RuntimeError, ET.ParseError, KeyError):
        return None

    return None
