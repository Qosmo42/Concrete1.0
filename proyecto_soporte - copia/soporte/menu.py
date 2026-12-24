"""Menú por consola."""
from .manejo_csv import cargar_csv, guardar_csv
from .errores import ErrorSoporte
from .solicitud import (ESTADOS, NOMBRE_ESTADO, TIPOS, ROLES, FORMATO_FECHA,
                        PENDIENTE)

MENU = """
================ SOPORTE TÉCNICO UNIVERSITARIO ================
 1. Registrar solicitud            6. Listar por estado
 2. Consultar solicitud por ID     7. Listar ordenado por ID
 3. Cambiar estado                 8. Listar ordenado por fecha
 4. Cancelar solicitud             9. Resumen
 5. Atender siguiente (FIFO)      10. Cargar desde CSV
                                  11. Guardar en CSV
 0. Salir
================================================================"""


def _recortar(texto, n):
    if len(texto) <= n:
        return texto
    return texto[:n - 1] + "…"


def tabla(solicitudes):
    """Arma una tabla, una fila por solicitud."""
    if not solicitudes:
        return "  (sin solicitudes)"
    encabezado = (f"{'ID':>5}  {'Fecha de registro':<19}  {'Solicitante':<18}  "
           f"{'Rol':<11}  {'Tipo':<12}  {'Estado':<11}  Descripción")
    filas = [encabezado, "-" * len(encabezado)]
    for solicitud in solicitudes:
        filas.append(
            f"{solicitud.id:>5}  {solicitud.fecha.strftime(FORMATO_FECHA):<19}  "
            f"{_recortar(solicitud.solicitante, 18):<18}  {solicitud.rol:<11}  "
            f"{solicitud.tipo:<12}  {NOMBRE_ESTADO[solicitud.estado]:<11}  "
            f"{_recortar(solicitud.descripcion, 40)}")
    return "\n".join(filas)


def detalle(solicitud):
    return (f"  ID:            {solicitud.id}\n"
            f"  Registrada:    {solicitud.fecha.strftime(FORMATO_FECHA)}\n"
            f"  Solicitante:   {solicitud.solicitante} ({solicitud.rol})\n"
            f"  Tipo:          {solicitud.tipo}\n"
            f"  Estado:        {NOMBRE_ESTADO[solicitud.estado]}\n"
            f"  Descripción:   {solicitud.descripcion}")


class Consola:
    def __init__(self, sistema, entrada=input, salida=print):
        self.sistema = sistema
        self._entrada = entrada
        self._salida = salida

    def _leer(self, mensaje):
        return self._entrada(mensaje).strip()

    def _leer_id(self):
        texto = self._leer("ID de la solicitud: ")
        try:
            return int(texto)
        except ValueError:
            raise ErrorSoporte(f"'{texto}' no es un identificador válido "
                               "(debe ser un número entero)")

    # opciones
    def _registrar(self):
        solicitante = self._leer("Solicitante (nombre o identificación): ")
        rol = self._leer(f"Rol [{'/'.join(ROLES)}]: ")
        tipo = self._leer(f"Tipo [{'/'.join(TIPOS)}]: ")
        descripcion = self._leer("Descripción breve: ")
        texto_id = self._leer("ID (Enter = asignar automáticamente): ")
        id = None
        if texto_id:
            try:
                id = int(texto_id)
            except ValueError:
                raise ErrorSoporte(f"'{texto_id}' no es un identificador "
                                   "válido")
        solicitud = self.sistema.registrar(solicitante, tipo, descripcion, rol, id)
        self._salida(f"✔ Solicitud registrada con ID {solicitud.id}.")

    def _consultar(self):
        self._salida(detalle(self.sistema.consultar(self._leer_id())))

    def _cambiar_estado(self):
        id = self._leer_id()
        nombres = " / ".join(NOMBRE_ESTADO[estado] for estado in ESTADOS)
        nuevo = self._leer(f"Nuevo estado [{nombres}]: ")
        solicitud = self.sistema.cambiar_estado(id, nuevo)
        self._salida(f"✔ Solicitud {solicitud.id} ahora está "
                     f"{NOMBRE_ESTADO[solicitud.estado]}.")

    def _cancelar(self):
        solicitud = self.sistema.cancelar(self._leer_id())
        self._salida(f"✔ Solicitud {solicitud.id} cancelada.")

    def _siguiente(self):
        solicitud = self.sistema.siguiente_pendiente()
        self._salida("✔ Solicitud en atención (la más antigua pendiente):")
        self._salida(detalle(solicitud))

    def _listar_estado(self):
        nombres = " / ".join(NOMBRE_ESTADO[estado] for estado in ESTADOS)
        estado = self._leer(f"Estado [{nombres}]: ")
        self._salida(tabla(self.sistema.listar_por_estado(estado)))

    def _resumen(self):
        datos = self.sistema.resumen()
        self._salida(f"Total de solicitudes registradas: {datos['total']}")
        for estado in ESTADOS:
            self._salida(f"  {NOMBRE_ESTADO[estado]:<12}: {datos['por_estado'][estado]}")

    def _cargar(self):
        ruta = self._leer("Ruta del archivo CSV: ")
        try:
            total, errores = cargar_csv(self.sistema, ruta)
        except OSError as error:
            raise ErrorSoporte(f"no se pudo leer el archivo: {error}")
        self._salida(f"✔ {total} solicitudes cargadas, {len(errores)} filas "
                     "con error.")
        for linea, mensaje in errores:
            self._salida(f"  línea {linea}: {mensaje}")

    def _guardar(self):
        ruta = self._leer("Ruta del archivo CSV de salida: ")
        try:
            total = guardar_csv(self.sistema, ruta)
        except OSError as error:
            raise ErrorSoporte(f"no se pudo escribir el archivo: {error}")
        self._salida(f"✔ {total} solicitudes guardadas en '{ruta}'.")

    def _listar_por_id(self):
        self._salida(tabla(self.sistema.listar_por_id()))

    def _listar_por_fecha(self):
        self._salida(tabla(self.sistema.listar_por_fecha()))

    # bucle
    def ejecutar(self):
        opciones = {
            "1": self._registrar,
            "2": self._consultar,
            "3": self._cambiar_estado,
            "4": self._cancelar,
            "5": self._siguiente,
            "6": self._listar_estado,
            "7": self._listar_por_id,
            "8": self._listar_por_fecha,
            "9": self._resumen,
            "10": self._cargar,
            "11": self._guardar,
        }
        while True:
            self._salida(MENU)
            try:
                opcion = self._leer("Opción: ")
            except EOFError:
                self._salida("\n(fin de la entrada)")
                return
            if opcion == "0":
                self._salida("Hasta pronto.")
                return
            accion = opciones.get(opcion)
            if accion is None:
                self._salida("✖ Opción no válida.")
                continue
            try:
                accion()
            except ErrorSoporte as error:
                self._salida(f"✖ Error: {error}")
            except EOFError:
                self._salida("\n(fin de la entrada)")
                return
