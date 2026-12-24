"""Aquí está la lógica principal del sistema.

Usamos estas estructuras:
  _arbol_id     árbol por id: buscar, evitar repetidos y listar por id.
  _arbol_fecha  árbol por (fecha, orden): listar por fecha.
  _listas       una lista por estado. La de pendientes es la cola.

Se atiende por orden de llegada: primero la pendiente que lleva más tiempo
en la cola.

En las complejidades, n es el total de solicitudes y k las que se devuelven.
"""
from datetime import datetime

from .arbol_rn import ArbolRojinegro
from .lista_doble import ListaDoble
from .errores import (DatosInvalidos, IdDuplicado, SolicitudNoEncontrada,
                      TransicionInvalida, SinPendientes)
from .solicitud import (Solicitud, ESTADOS, PENDIENTE, EN_ATENCION,
                        CANCELADA, TRANSICIONES, TIPOS, ROLES,
                        MAX_DESCRIPCION, NOMBRE_ESTADO, normalizar)


class SistemaSoporte:
    def __init__(self):
        self._arbol_id = ArbolRojinegro()
        self._arbol_fecha = ArbolRojinegro()
        self._listas = {}
        for estado in ESTADOS:
            self._listas[estado] = ListaDoble()
        self._siguiente_id = 1      # próximo id si no dan uno
        self._contador = 0       # cuántas se han registrado

    # validaciones
    @staticmethod
    def _validar_id(id):
        if isinstance(id, bool) or not isinstance(id, int) or id <= 0:
            raise DatosInvalidos(
                f"identificador inválido '{id}': debe ser un entero positivo")
        return id

    @staticmethod
    def _validar_estado(estado):
        estado_limpio = normalizar(estado)
        if estado_limpio not in ESTADOS:
            raise DatosInvalidos(
                f"estado inválido '{estado}'. Opciones: "
                + ", ".join(NOMBRE_ESTADO[opcion] for opcion in ESTADOS))
        return estado_limpio

    # registrar
    def registrar(self, solicitante, tipo, descripcion, rol="ESTUDIANTE",
                  id=None, fecha=None, estado=PENDIENTE):
        """Crea una solicitud nueva. O(log n).

        Si no se da id, se pone el siguiente libre. Si no se da fecha, se usa la
        actual. El estado casi siempre es pendiente; solo cambia cuando se cargan
        datos viejos desde un archivo.
        """
        solicitante = (solicitante or "").strip()
        descripcion = (descripcion or "").strip()
        tipo = normalizar(tipo or "")
        rol = normalizar(rol or "")
        estado = self._validar_estado(estado)
        if not solicitante:
            raise DatosInvalidos("el solicitante no puede estar vacío")
        if tipo not in TIPOS:
            raise DatosInvalidos(
                f"tipo inválido '{tipo}'. Opciones: " + ", ".join(TIPOS))
        if rol not in ROLES:
            raise DatosInvalidos(
                f"rol inválido '{rol}'. Opciones: " + ", ".join(ROLES))
        if not descripcion:
            raise DatosInvalidos("la descripción no puede estar vacía")
        if len(descripcion) > MAX_DESCRIPCION:
            raise DatosInvalidos(
                f"la descripción excede {MAX_DESCRIPCION} caracteres")
        if fecha is None:
            fecha = datetime.now().replace(microsecond=0)
        elif not isinstance(fecha, datetime):
            raise DatosInvalidos("la fecha debe ser un datetime")

        if id is None:
            id = self._siguiente_id            # es el mayor usado + 1, está libre
        else:
            self._validar_id(id)
            if id in self._arbol_id:           # O(log n)
                raise IdDuplicado(f"ya existe una solicitud con id {id}")

        solicitud = Solicitud(id, fecha, solicitante, rol, tipo, descripcion,
                        estado, self._contador)
        self._arbol_id.insertar(id, solicitud)                          # O(log n)
        self._arbol_fecha.insertar((fecha, self._contador), solicitud)  # O(log n)
        solicitud._nodo = self._listas[estado].agregar_final(solicitud)  # O(1)
        self._contador += 1
        if id >= self._siguiente_id:
            self._siguiente_id = id + 1
        return solicitud

    # consultar
    def consultar(self, id):
        """Busca una solicitud por su id. O(log n)."""
        self._validar_id(id)
        solicitud = self._arbol_id.buscar(id)
        if solicitud is None:
            raise SolicitudNoEncontrada(f"no existe la solicitud con id {id}")
        return solicitud

    # cambios de estado
    def _mover(self, solicitud, nuevo):
        """Saca la solicitud de su lista y la pone en la del nuevo estado. O(1)."""
        self._listas[solicitud.estado].quitar_nodo(solicitud._nodo)
        solicitud.estado = nuevo
        solicitud._nodo = self._listas[nuevo].agregar_final(solicitud)

    def cambiar_estado(self, id, nuevo_estado):
        """Cambia el estado si el cambio está permitido. O(log n)."""
        nuevo = self._validar_estado(nuevo_estado)
        solicitud = self.consultar(id)
        if nuevo == solicitud.estado:
            raise TransicionInvalida(
                f"la solicitud {id} ya está en estado "
                f"{NOMBRE_ESTADO[nuevo]}")
        if nuevo not in TRANSICIONES[solicitud.estado]:
            if not TRANSICIONES[solicitud.estado]:
                raise TransicionInvalida(
                    f"la solicitud {id} está cerrada "
                    f"({NOMBRE_ESTADO[solicitud.estado]}) y no admite cambios")
            raise TransicionInvalida(
                f"transición no permitida: {NOMBRE_ESTADO[solicitud.estado]} -> "
                f"{NOMBRE_ESTADO[nuevo]}. Desde "
                f"{NOMBRE_ESTADO[solicitud.estado]} solo se puede pasar a: "
                + ", ".join(NOMBRE_ESTADO[estado]
                            for estado in TRANSICIONES[solicitud.estado]))
        self._mover(solicitud, nuevo)
        return solicitud

    def cancelar(self, id):
        """Cancela una solicitud que no esté resuelta. O(log n)."""
        solicitud = self.consultar(id)
        if solicitud.estado == CANCELADA:
            raise TransicionInvalida(f"la solicitud {id} ya está cancelada")
        if solicitud.estado not in (PENDIENTE, EN_ATENCION):
            raise TransicionInvalida(
                f"la solicitud {id} ya fue resuelta y no puede cancelarse")
        self._mover(solicitud, CANCELADA)
        return solicitud

    # siguiente
    def siguiente_pendiente(self):
        """Pasa a atención la primera de la cola. O(1)."""
        solicitud = self._listas[PENDIENTE].ver_primero()
        if solicitud is None:
            raise SinPendientes("no hay solicitudes pendientes")
        self._mover(solicitud, EN_ATENCION)
        return solicitud

    def ver_siguiente(self):
        """Muestra cuál sigue, sin cambiar nada. O(1)."""
        return self._listas[PENDIENTE].ver_primero()

    # listados
    def listar_por_estado(self, estado):
        """Las de un estado, en el orden en que llegaron a él. O(k)."""
        estado_limpio = self._validar_estado(estado)
        return list(self._listas[estado_limpio])

    def listar_por_id(self):
        """Todas ordenadas por id. O(n)."""
        lista = []
        for clave, solicitud in self._arbol_id.en_orden():
            lista.append(solicitud)
        return lista

    def listar_por_fecha(self):
        """Todas ordenadas por fecha de registro. O(n)."""
        lista = []
        for clave, solicitud in self._arbol_fecha.en_orden():
            lista.append(solicitud)
        return lista

    # resumen
    def resumen(self):
        """Total y cuántas hay en cada estado. O(1)."""
        conteo = {}
        for estado in ESTADOS:
            conteo[estado] = len(self._listas[estado])
        return {"total": len(self._arbol_id), "por_estado": conteo}

    def __len__(self):
        return len(self._arbol_id)

    # diagnóstico/pruebas
    def verificar_invariantes(self):
        """Revisa que los árboles y las listas coincidan (para las pruebas)."""
        self._arbol_id.validar()
        self._arbol_fecha.validar()
        total = sum(len(lista) for lista in self._listas.values())
        assert total == len(self._arbol_id) == len(self._arbol_fecha), \
            "tamaños inconsistentes"
        for estado, lista in self._listas.items():
            for solicitud in lista:
                assert solicitud.estado == estado, "solicitud en lista equivocada"
                assert solicitud._nodo.valor is solicitud, "nodo desincronizado"
        return True
