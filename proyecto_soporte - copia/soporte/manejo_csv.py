"""Leer y guardar solicitudes en CSV.

El archivo va en UTF-8 con estas columnas:
    id,fecha_registro,solicitante,rol,tipo,descripcion,estado

id, fecha_registro y estado pueden ir vacíos (se ponen solos). Las demás son
obligatorias. La fecha va como AAAA-MM-DD HH:MM:SS.

Si una fila está mal, se anota el número de línea y se sigue con las otras.
Si la descripción tiene comas, va entre comillas.
"""
import csv
import io

from .errores import ErrorSoporte
from .solicitud import parsear_fecha, FORMATO_FECHA, PENDIENTE

COLUMNAS = ["id", "fecha_registro", "solicitante", "rol", "tipo",
            "descripcion", "estado"]
OBLIGATORIAS = ("descripcion", "rol", "solicitante", "tipo")


def cargar_csv(sistema, ruta):
    """Carga el archivo. Devuelve cuántas se cargaron y una lista con los
    errores (línea, mensaje). O(m log n) para m filas.
    """
    cargadas = 0
    errores = []
    try:
        with open(ruta, newline="", encoding="utf-8-sig") as archivo:
            texto = archivo.read()
    except UnicodeDecodeError:
        raise ErrorSoporte("el archivo no está en UTF-8 (en Excel, "
                           "guárdelo como 'CSV UTF-8')")
    with io.StringIO(texto, newline="") as contenido:
        lector = csv.DictReader(contenido)
        columnas = lector.fieldnames or []
        faltan = []
        for nombre in OBLIGATORIAS:
            if nombre not in columnas:
                faltan.append(nombre)
        if faltan:
            raise ErrorSoporte(
                "el archivo no tiene las columnas obligatorias: "
                + ", ".join(faltan))
        for fila in lector:
            linea = lector.line_num
            try:
                texto_id = (fila.get("id") or "").strip()
                if texto_id:
                    try:
                        id = int(texto_id)
                    except ValueError:
                        raise ErrorSoporte(
                            f"identificador inválido '{texto_id}'")
                else:
                    id = None
                texto_fecha = (fila.get("fecha_registro") or "").strip()
                fecha = parsear_fecha(texto_fecha) if texto_fecha else None
                estado = (fila.get("estado") or "").strip() or PENDIENTE
                sistema.registrar(
                    solicitante=fila.get("solicitante"),
                    tipo=fila.get("tipo"),
                    descripcion=fila.get("descripcion"),
                    rol=fila.get("rol"),
                    id=id, fecha=fecha, estado=estado)
                cargadas += 1
            except (ErrorSoporte, ValueError) as error:
                errores.append((linea, str(error)))
    return cargadas, errores


def guardar_csv(sistema, ruta):
    """Guarda todo ordenado por fecha. O(n)."""
    total = 0
    with open(ruta, "w", newline="", encoding="utf-8") as archivo:
        escritor = csv.writer(archivo)
        escritor.writerow(COLUMNAS)
        for solicitud in sistema.listar_por_fecha():
            escritor.writerow([solicitud.id, solicitud.fecha.strftime(FORMATO_FECHA),
                               solicitud.solicitante, solicitud.rol, solicitud.tipo,
                               solicitud.descripcion, solicitud.estado])
            total += 1
    return total
