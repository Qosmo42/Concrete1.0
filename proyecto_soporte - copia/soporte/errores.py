"""Errores propios del sistema, uno por cada cosa que puede salir mal."""


class ErrorSoporte(Exception):
    """De esta heredan todos los demás errores."""


class DatosInvalidos(ErrorSoporte):
    """Algún dato está mal escrito o falta."""


class IdDuplicado(ErrorSoporte):
    """Ese id ya está usado."""


class SolicitudNoEncontrada(ErrorSoporte):
    """No hay ninguna solicitud con ese id."""


class TransicionInvalida(ErrorSoporte):
    """No se puede pasar de ese estado al otro."""


class SinPendientes(ErrorSoporte):
    """No queda nada por atender."""
