"""Pruebas del árbol y la lista."""
import math
import os
import random
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from soporte.arbol_rn import ArbolRojinegro
from soporte.lista_doble import ListaDoble


class PruebasArbol(unittest.TestCase):
    def test_vacio(self):
        arbol = ArbolRojinegro()
        self.assertEqual(len(arbol), 0)
        self.assertIsNone(arbol.buscar(1))
        self.assertEqual(list(arbol.en_orden()), [])
        arbol.validar()

    def test_un_elemento(self):
        arbol = ArbolRojinegro()
        self.assertTrue(arbol.insertar(5, "x"))
        self.assertEqual(arbol.buscar(5), "x")
        arbol.validar()

    def test_duplicado_no_se_inserta(self):
        arbol = ArbolRojinegro()
        self.assertTrue(arbol.insertar(1, "a"))
        self.assertFalse(arbol.insertar(1, "b"))
        self.assertEqual(arbol.buscar(1), "a")
        self.assertEqual(len(arbol), 1)

    def test_orden_ascendente_descendente_y_aleatorio(self):
        for datos in (list(range(500)), list(range(500, 0, -1)),
                      random.Random(1).sample(range(10000), 500)):
            arbol = ArbolRojinegro()
            for clave in datos:
                arbol.insertar(clave, clave * 2)
                arbol.validar()                     # revisar en cada inserción
            self.assertEqual([clave for clave, _ in arbol.en_orden()], sorted(datos))
            for clave in datos:
                self.assertEqual(arbol.buscar(clave), clave * 2)
            self.assertIsNone(arbol.buscar(-1))

    def test_altura_logaritmica_peor_caso_secuencial(self):
        """Si se insertan en orden, un árbol normal quedaría como una lista.
        El rojinegro debe mantener la altura <= 2 log2(n+1).
        """
        n = 20000
        arbol = ArbolRojinegro()
        for clave in range(n):
            arbol.insertar(clave, clave)
        self.assertLessEqual(arbol.altura(), 2 * math.log2(n + 1))
        arbol.validar()

    def test_claves_tupla(self):
        arbol = ArbolRojinegro()
        for clave in [(3, 1), (1, 2), (1, 1), (2, 9)]:
            arbol.insertar(clave, clave)
        self.assertEqual([clave for clave, _ in arbol.en_orden()],
                         [(1, 1), (1, 2), (2, 9), (3, 1)])


class PruebasLista(unittest.TestCase):
    def test_fifo(self):
        lista = ListaDoble()
        self.assertTrue(lista.esta_vacia())
        self.assertIsNone(lista.quitar_primero())
        for i in range(5):
            lista.agregar_final(i)
        self.assertEqual(len(lista), 5)
        self.assertEqual(lista.ver_primero(), 0)
        self.assertEqual([lista.quitar_primero() for _ in range(5)],
                         [0, 1, 2, 3, 4])
        self.assertTrue(lista.esta_vacia())

    def test_quitar_nodo_cabeza_medio_y_cola(self):
        lista = ListaDoble()
        nodos = [lista.agregar_final(i) for i in range(5)]
        lista.quitar_nodo(nodos[2])          # medio
        lista.quitar_nodo(nodos[0])          # cabeza
        lista.quitar_nodo(nodos[4])          # cola
        self.assertEqual(list(lista), [1, 3])
        self.assertEqual(len(lista), 2)
        lista.agregar_final(9)
        self.assertEqual(list(lista), [1, 3, 9])

    def test_quitar_unico_y_reusar(self):
        lista = ListaDoble()
        n = lista.agregar_final("a")
        lista.quitar_nodo(n)
        self.assertEqual(len(lista), 0)
        self.assertEqual(list(lista), [])
        lista.agregar_final("b")
        self.assertEqual(list(lista), ["b"])


if __name__ == "__main__":
    unittest.main()
