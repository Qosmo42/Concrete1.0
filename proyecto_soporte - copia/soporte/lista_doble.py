"""Lista doblemente enlazada.

La usamos como cola (entra por el final y sale por el frente). Como es doble,
también se puede sacar un nodo del medio sin recorrer la lista, que es lo que
necesitamos para cancelar.
"""


class Nodo:
    __slots__ = ("valor", "anterior", "siguiente")

    def __init__(self, valor):
        self.valor = valor
        self.anterior = None
        self.siguiente = None


class ListaDoble:
    def __init__(self):
        self._primero = None
        self._ultimo = None
        self._cantidad = 0

    def __len__(self):
        return self._cantidad

    def esta_vacia(self):
        return self._cantidad == 0

    def agregar_final(self, valor):
        """Agrega al final y devuelve el nodo. O(1)."""
        nodo = Nodo(valor)
        if self._ultimo is None:
            self._primero = nodo
            self._ultimo = nodo
        else:
            nodo.anterior = self._ultimo
            self._ultimo.siguiente = nodo
            self._ultimo = nodo
        self._cantidad += 1
        return nodo

    def ver_primero(self):
        """Muestra el primero sin sacarlo, o None si no hay. O(1)."""
        if self._primero is None:
            return None
        return self._primero.valor

    def quitar_primero(self):
        """Saca el primero y devuelve su valor, o None si no hay. O(1)."""
        if self._primero is None:
            return None
        nodo = self._primero
        self.quitar_nodo(nodo)
        return nodo.valor

    def quitar_nodo(self, nodo):
        """Saca un nodo de la lista uniendo sus vecinos. O(1)."""
        if nodo.anterior is None:
            self._primero = nodo.siguiente
        else:
            nodo.anterior.siguiente = nodo.siguiente
        if nodo.siguiente is None:
            self._ultimo = nodo.anterior
        else:
            nodo.siguiente.anterior = nodo.anterior
        nodo.anterior = None
        nodo.siguiente = None
        self._cantidad -= 1

    def __iter__(self):
        """Recorre desde el primero hasta el último."""
        nodo = self._primero
        while nodo is not None:
            yield nodo.valor
            nodo = nodo.siguiente
