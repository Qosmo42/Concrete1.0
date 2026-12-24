"""La clase Solicitud, sus estados y los cambios permitidos."""
import unicodedata
from datetime import datetime

# Estados
PENDIENTE = "PENDIENTE"
EN_ATENCION = "EN_ATENCION"
RESUELTA = "RESUELTA"
CANCELADA = "CANCELADA"
ESTADOS = (PENDIENTE, EN_ATENCION, RESUELTA, CANCELADA)

NOMBRE_ESTADO = {
    PENDIENTE: "Pendiente",
    EN_ATENCION: "En atención",
    RESUELTA: "Resuelta",
    CANCELADA: "Cancelada",
}

# A qué estado se puede pasar desde cada uno.
#   PENDIENTE   -> EN_ATENCION | CANCELADA
#   EN_ATENCION -> RESUELTA    | CANCELADA
#   RESUELTA y CANCELADA son estados finales (solicitud cerrada).
TRANSICIONES = {
    PENDIENTE: (EN_ATENCION, CANCELADA),
    EN_ATENCION: (RESUELTA, CANCELADA),
    RESUELTA: (),
    CANCELADA: (),
}

# Opciones válidas
TIPOS = ("EQUIPOS", "CONECTIVIDAD", "PLATAFORMAS", "SOFTWARE")
ROLES = ("ESTUDIANTE", "PROFESOR", "FUNCIONARIO")

FORMATO_FECHA = "%Y-%m-%d %H:%M:%S"
_FORMATOS_ACEPTADOS = (FORMATO_FECHA, "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M")

MAX_DESCRIPCION = 200


def normalizar(texto):
    """Quita tildes, pasa a mayúsculas y cambia espacios por _.
    Ej: 'en atención ' queda 'EN_ATENCION'.
    """
    sin_tildes = "".join(
        letra for letra in unicodedata.normalize("NFD", str(texto))
        if unicodedata.category(letra) != "Mn"
    )
    return "_".join(sin_tildes.strip().upper().split())


def parsear_fecha(texto):
    texto = str(texto).strip()
    for formato in _FORMATOS_ACEPTADOS:
        try:
            return datetime.strptime(texto, formato)
        except ValueError:
            pass
    raise ValueError(
        f"fecha inválida '{texto}' (use AAAA-MM-DD HH:MM:SS)")


class Solicitud:
    """Una solicitud de soporte.

    Además de los datos que pide el enunciado agregamos el rol, para saber si la
    hizo un estudiante, profesor o funcionario.

    _nodo apunta al nodo de la lista donde está guardada (así se mueve rápido).
    _orden es el número en que se registró, sirve si dos tienen la misma fecha.
    """
    __slots__ = ("id", "fecha", "solicitante", "rol", "tipo",
                 "descripcion", "estado", "_nodo", "_orden")

    def __init__(self, id, fecha, solicitante, rol, tipo, descripcion,
                 estado=PENDIENTE, orden=0):
        self.id = id
        self.fecha = fecha
        self.solicitante = solicitante
        self.rol = rol
        self.tipo = tipo
        self.descripcion = descripcion
        self.estado = estado
        self._nodo = None
        self._orden = orden

    def __repr__(self):
        return (f"Solicitud(id={self.id}, estado={self.estado}, "
                f"solicitante={self.solicitante!r})")
