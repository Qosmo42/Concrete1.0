"""Árbol rojinegro.

Guarda pares clave -> valor ordenados por la clave. Insertar y buscar cuestan
O(log n), y recorrerlo en orden cuesta O(n).

No tiene eliminar porque en el sistema nunca se borran solicitudes, solo
cambian de estado.

Reglas del árbol (Cormen, cap. 13):
  1. Cada nodo es rojo o negro.
  2. La raíz es negra.
  3. Las hojas (NIL) son negras.
  4. Un nodo rojo no puede tener hijos rojos.
  5. Todos los caminos de un nodo a sus hojas tienen igual cantidad de negros.
Por eso la altura no pasa de 2*log2(n+1).
"""

ROJO = True
NEGRO = False


class _Nodo:
    __slots__ = ("clave", "valor", "color", "izq", "der", "padre")

    def __init__(self, clave, valor, color):
        self.clave = clave
        self.valor = valor
        self.color = color
        self.izq = None
        self.der = None
        self.padre = None


class ArbolRojinegro:
    def __init__(self):
        # un solo nodo NIL negro para todas las hojas
        self._vacio = _Nodo(None, None, NEGRO)
        self._vacio.izq = self._vacio.der = self._vacio.padre = self._vacio
        self._raiz = self._vacio
        self._cantidad = 0

    # utilidades
    def __len__(self):
        return self._cantidad

    def __contains__(self, clave):
        return self._buscar_nodo(clave) is not self._vacio

    # búsqueda
    def _buscar_nodo(self, clave):
        actual = self._raiz
        while actual is not self._vacio:
            if clave < actual.clave:
                actual = actual.izq
            elif actual.clave < clave:
                actual = actual.der
            else:
                return actual
        return self._vacio

    def buscar(self, clave, defecto=None):
        """Devuelve el valor de esa clave, o defecto si no está. O(log n)."""
        nodo = self._buscar_nodo(clave)
        return defecto if nodo is self._vacio else nodo.valor

    # rotaciones
    def _rotar_izq(self, nodo):
        hijo = nodo.der
        nodo.der = hijo.izq
        if hijo.izq is not self._vacio:
            hijo.izq.padre = nodo
        hijo.padre = nodo.padre
        if nodo.padre is self._vacio:
            self._raiz = hijo
        elif nodo is nodo.padre.izq:
            nodo.padre.izq = hijo
        else:
            nodo.padre.der = hijo
        hijo.izq = nodo
        nodo.padre = hijo

    def _rotar_der(self, nodo):
        hijo = nodo.izq
        nodo.izq = hijo.der
        if hijo.der is not self._vacio:
            hijo.der.padre = nodo
        hijo.padre = nodo.padre
        if nodo.padre is self._vacio:
            self._raiz = hijo
        elif nodo is nodo.padre.der:
            nodo.padre.der = hijo
        else:
            nodo.padre.izq = hijo
        hijo.der = nodo
        nodo.padre = hijo

    # inserción
    def insertar(self, clave, valor):
        """Inserta la clave con su valor. Si la clave ya estaba no hace nada y
        devuelve False. O(log n).
        """
        papa = self._vacio
        actual = self._raiz
        while actual is not self._vacio:
            papa = actual
            if clave < actual.clave:
                actual = actual.izq
            elif actual.clave < clave:
                actual = actual.der
            else:
                return False
        nuevo = _Nodo(clave, valor, ROJO)
        nuevo.izq = nuevo.der = self._vacio
        nuevo.padre = papa
        if papa is self._vacio:
            self._raiz = nuevo
        elif clave < papa.clave:
            papa.izq = nuevo
        else:
            papa.der = nuevo
        self._cantidad += 1
        self._reparar_insercion(nuevo)
        return True

    def _reparar_insercion(self, nodo):
        while nodo.padre.color == ROJO:
            abuelo = nodo.padre.padre
            if nodo.padre is abuelo.izq:
                tio = abuelo.der
                if tio.color == ROJO:               # caso 1: tío rojo, solo se recolorea
                    nodo.padre.color = NEGRO
                    tio.color = NEGRO
                    abuelo.color = ROJO
                    nodo = abuelo
                else:
                    if nodo is nodo.padre.der:            # caso 2: queda en zigzag, se rota primero
                        nodo = nodo.padre
                        self._rotar_izq(nodo)
                    nodo.padre.color = NEGRO           # caso 3: recolorear y rotar al abuelo
                    nodo.padre.padre.color = ROJO
                    self._rotar_der(nodo.padre.padre)
            else:
                tio = abuelo.izq
                if tio.color == ROJO:
                    nodo.padre.color = NEGRO
                    tio.color = NEGRO
                    abuelo.color = ROJO
                    nodo = abuelo
                else:
                    if nodo is nodo.padre.izq:
                        nodo = nodo.padre
                        self._rotar_der(nodo)
                    nodo.padre.color = NEGRO
                    nodo.padre.padre.color = ROJO
                    self._rotar_izq(nodo.padre.padre)
        self._raiz.color = NEGRO

    # recorridos
    def _minimo(self, nodo):
        while nodo.izq is not self._vacio:
            nodo = nodo.izq
        return nodo

    def _sucesor(self, nodo):
        if nodo.der is not self._vacio:
            return self._minimo(nodo.der)
        arriba = nodo.padre
        while arriba is not self._vacio and nodo is arriba.der:
            nodo = arriba
            arriba = arriba.padre
        return arriba

    def en_orden(self):
        """Va entregando (clave, valor) de menor a mayor. No usa memoria extra
        porque sube por los punteros al padre.
        """
        if self._raiz is self._vacio:
            return
        nodo = self._minimo(self._raiz)
        while nodo is not self._vacio:
            yield nodo.clave, nodo.valor
            nodo = self._sucesor(nodo)

    # diagnóstico
    def altura(self):
        """Cantidad de nodos en la rama más larga."""
        def alt(nodo):
            if nodo is self._vacio:
                return 0
            return 1 + max(alt(nodo.izq), alt(nodo.der))
        return alt(self._raiz)

    def validar(self):
        """Revisa que se cumplan las reglas del árbol (para las pruebas).
        Si algo falla lanza AssertionError, si no devuelve la altura negra.
        """
        assert self._raiz.color == NEGRO, "la raíz debe ser negra"
        assert self._vacio.color == NEGRO, "NIL debe ser negro"

        def revisar(nodo, minimo, maximo):
            if nodo is self._vacio:
                return 1
            if minimo is not None:
                assert minimo < nodo.clave, "viola orden ABB"
            if maximo is not None:
                assert nodo.clave < maximo, "viola orden ABB"
            if nodo.color == ROJO:
                assert nodo.izq.color == NEGRO and nodo.der.color == NEGRO, \
                    "nodo rojo con hijo rojo"
            if nodo.izq is not self._vacio:
                assert nodo.izq.padre is nodo, "puntero padre incorrecto"
            if nodo.der is not self._vacio:
                assert nodo.der.padre is nodo, "puntero padre incorrecto"
            negros_izq = revisar(nodo.izq, minimo, nodo.clave)
            negros_der = revisar(nodo.der, nodo.clave, maximo)
            assert negros_izq == negros_der, "altura negra distinta"
            return negros_izq + (1 if nodo.color == NEGRO else 0)

        return revisar(self._raiz, None, None)
