"""Pruebas del sistema: casos normales, límites y errores."""
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from soporte.manejo_csv import cargar_csv, guardar_csv
from soporte.menu import Consola
from soporte.errores import (DatosInvalidos, IdDuplicado, SinPendientes,
                             SolicitudNoEncontrada, TransicionInvalida,
                             ErrorSoporte)
from soporte.gestor import SistemaSoporte
from soporte.solicitud import (PENDIENTE, EN_ATENCION, RESUELTA, CANCELADA)

DATOS = os.path.join(os.path.dirname(__file__), "..", "datos")
FECHA_BASE = datetime(2026, 11, 1, 8, 0, 0)


def nuevo(n=0):
    sistema = SistemaSoporte()
    for i in range(n):
        sistema.registrar(f"Usuario {i}", "SOFTWARE", f"caso {i}", "ESTUDIANTE",
                    fecha=FECHA_BASE + timedelta(minutes=i))
    return sistema


class PruebasRegistro(unittest.TestCase):
    def test_registro_normal_asigna_ids_consecutivos(self):
        sistema = nuevo(3)
        self.assertEqual([solicitud.id for solicitud in sistema.listar_por_id()], [1, 2, 3])
        self.assertEqual(sistema.consultar(2).estado, PENDIENTE)
        sistema.verificar_invariantes()

    def test_id_explicito_y_siguiente_automatico(self):
        sistema = SistemaSoporte()
        sistema.registrar("A", "equipos", "x", "profesor", id=50)
        self.assertEqual(sistema.registrar("B", "equipos", "y", "profesor").id, 51)

    def test_id_duplicado(self):
        sistema = nuevo(1)
        with self.assertRaises(IdDuplicado):
            sistema.registrar("B", "SOFTWARE", "x", "ESTUDIANTE", id=1)
        self.assertEqual(len(sistema), 1)

    def test_datos_invalidos(self):
        sistema = SistemaSoporte()
        casos = [
            dict(solicitante="", tipo="SOFTWARE", descripcion="x"),
            dict(solicitante="A", tipo="IMPRESION", descripcion="x"),
            dict(solicitante="A", tipo="SOFTWARE", descripcion="  "),
            dict(solicitante="A", tipo="SOFTWARE", descripcion="x" * 201),
            dict(solicitante="A", tipo="SOFTWARE", descripcion="x", rol="X"),
            dict(solicitante="A", tipo="SOFTWARE", descripcion="x", id=0),
            dict(solicitante="A", tipo="SOFTWARE", descripcion="x", id=-3),
            dict(solicitante="A", tipo="SOFTWARE", descripcion="x", id="7"),
            dict(solicitante="A", tipo="SOFTWARE", descripcion="x",
                 id=True),
        ]
        for caso in casos:
            with self.assertRaises(DatosInvalidos, msg=str(caso)):
                sistema.registrar(**caso)
        self.assertEqual(len(sistema), 0)

    def test_descripcion_limite_200(self):
        sistema = SistemaSoporte()
        sistema.registrar("A", "SOFTWARE", "x" * 200)
        self.assertEqual(len(sistema), 1)

    def test_normaliza_tipo_con_tildes_y_minusculas(self):
        sistema = SistemaSoporte()
        solicitud = sistema.registrar("A", " conectividad ", "x", "Estudiante")
        self.assertEqual((solicitud.tipo, solicitud.rol), ("CONECTIVIDAD", "ESTUDIANTE"))


class PruebasConsultaYEstados(unittest.TestCase):
    def test_consultar_inexistente(self):
        sistema = nuevo(2)
        with self.assertRaises(SolicitudNoEncontrada):
            sistema.consultar(99)
        with self.assertRaises(SolicitudNoEncontrada):
            nuevo().consultar(1)               # sistema vacío

    def test_consultar_id_invalido(self):
        with self.assertRaises(DatosInvalidos):
            nuevo(1).consultar("a")

    def test_flujo_completo_valido(self):
        sistema = nuevo(1)
        sistema.cambiar_estado(1, "en atención")
        self.assertEqual(sistema.consultar(1).estado, EN_ATENCION)
        sistema.cambiar_estado(1, "RESUELTA")
        self.assertEqual(sistema.consultar(1).estado, RESUELTA)
        sistema.verificar_invariantes()

    def test_transiciones_invalidas(self):
        sistema = nuevo(4)
        sistema.cambiar_estado(2, EN_ATENCION)
        sistema.cambiar_estado(3, EN_ATENCION)
        sistema.cambiar_estado(3, RESUELTA)
        sistema.cancelar(4)
        invalidas = [
            (1, RESUELTA),      # pendiente -> resuelta (salta atención)
            (1, PENDIENTE),     # mismo estado
            (2, PENDIENTE),     # no se regresa
            (3, EN_ATENCION),   # resuelta -> en atención
            (3, CANCELADA),     # resuelta no se cancela
            (4, EN_ATENCION),   # cancelada es final
            (4, PENDIENTE),
        ]
        for id, estado in invalidas:
            with self.assertRaises(TransicionInvalida, msg=(id, estado)):
                sistema.cambiar_estado(id, estado)
        sistema.verificar_invariantes()

    def test_estado_inexistente(self):
        with self.assertRaises(DatosInvalidos):
            nuevo(1).cambiar_estado(1, "ARCHIVADA")

    def test_cambiar_estado_id_inexistente(self):
        with self.assertRaises(SolicitudNoEncontrada):
            nuevo(1).cambiar_estado(5, EN_ATENCION)

    def test_cancelar_pendiente_y_en_atencion(self):
        sistema = nuevo(2)
        sistema.cambiar_estado(2, EN_ATENCION)
        sistema.cancelar(1)
        sistema.cancelar(2)
        self.assertEqual(sistema.resumen()["por_estado"][CANCELADA], 2)
        sistema.verificar_invariantes()

    def test_cancelar_resuelta_o_cancelada_o_inexistente(self):
        sistema = nuevo(2)
        sistema.cambiar_estado(1, EN_ATENCION)
        sistema.cambiar_estado(1, RESUELTA)
        sistema.cancelar(2)
        with self.assertRaises(TransicionInvalida):
            sistema.cancelar(1)                        # resuelta
        with self.assertRaises(TransicionInvalida):
            sistema.cancelar(2)                        # ya cancelada
        with self.assertRaises(SolicitudNoEncontrada):
            sistema.cancelar(77)


class PruebasSiguiente(unittest.TestCase):
    def test_orden_de_llegada(self):
        sistema = nuevo(3)
        self.assertEqual([sistema.siguiente_pendiente().id for _ in range(3)],
                         [1, 2, 3])
        with self.assertRaises(SinPendientes):
            sistema.siguiente_pendiente()

    def test_vacio(self):
        with self.assertRaises(SinPendientes):
            nuevo().siguiente_pendiente()

    def test_cancelada_sale_de_la_cola(self):
        sistema = nuevo(3)
        sistema.cancelar(1)                       # cancelar el primero
        self.assertEqual(sistema.siguiente_pendiente().id, 2)
        sistema.cancelar(3)                       # cancelar el último
        with self.assertRaises(SinPendientes):
            sistema.siguiente_pendiente()

    def test_cancelar_en_el_medio_no_rompe_la_cola(self):
        sistema = nuevo(5)
        sistema.cancelar(3)
        self.assertEqual([sistema.siguiente_pendiente().id for _ in range(4)],
                         [1, 2, 4, 5])
        sistema.verificar_invariantes()

    def test_atencion_manual_saca_de_la_cola(self):
        sistema = nuevo(3)
        sistema.cambiar_estado(2, EN_ATENCION)
        self.assertEqual(sistema.siguiente_pendiente().id, 1)
        self.assertEqual(sistema.siguiente_pendiente().id, 3)

    def test_ver_siguiente_no_modifica(self):
        sistema = nuevo(2)
        self.assertEqual(sistema.ver_siguiente().id, 1)
        self.assertEqual(sistema.consultar(1).estado, PENDIENTE)
        self.assertIsNone(nuevo().ver_siguiente())


class PruebasListados(unittest.TestCase):
    def setUp(self):
        self.sistema = SistemaSoporte()
        # ids y fechas en orden distinto para distinguir ambos listados
        datos = [(30, 2), (10, 5), (20, 1), (40, 4), (5, 3)]
        for id, minuto in datos:
            self.sistema.registrar(f"U{id}", "EQUIPOS", "x", "PROFESOR", id=id,
                             fecha=FECHA_BASE + timedelta(minutes=minuto))

    def test_por_id(self):
        self.assertEqual([solicitud.id for solicitud in self.sistema.listar_por_id()],
                         [5, 10, 20, 30, 40])

    def test_por_fecha(self):
        self.assertEqual([solicitud.id for solicitud in self.sistema.listar_por_fecha()],
                         [20, 30, 5, 40, 10])

    def test_misma_fecha_desempata_por_orden_de_registro(self):
        sistema = SistemaSoporte()
        for id in (9, 3, 7):
            sistema.registrar("U", "EQUIPOS", "x", "PROFESOR", id=id, fecha=FECHA_BASE)
        self.assertEqual([solicitud.id for solicitud in sistema.listar_por_fecha()], [9, 3, 7])

    def test_por_estado(self):
        self.sistema.cambiar_estado(10, EN_ATENCION)
        self.sistema.cancelar(40)
        ids = lambda estado: [solicitud.id for solicitud in self.sistema.listar_por_estado(estado)]
        self.assertEqual(ids(PENDIENTE), [30, 20, 5])
        self.assertEqual(ids("en atención"), [10])
        self.assertEqual(ids(RESUELTA), [])
        self.assertEqual(ids(CANCELADA), [40])

    def test_listados_vacios(self):
        sistema = SistemaSoporte()
        self.assertEqual(sistema.listar_por_id(), [])
        self.assertEqual(sistema.listar_por_fecha(), [])
        self.assertEqual(sistema.listar_por_estado(PENDIENTE), [])

    def test_listar_estado_invalido(self):
        with self.assertRaises(DatosInvalidos):
            self.sistema.listar_por_estado("XYZ")

    def test_resumen(self):
        self.sistema.cambiar_estado(10, EN_ATENCION)
        self.sistema.cambiar_estado(10, RESUELTA)
        self.sistema.cancelar(40)
        datos = self.sistema.resumen()
        self.assertEqual(datos["total"], 5)
        self.assertEqual(datos["por_estado"], {PENDIENTE: 3, EN_ATENCION: 0,
                                           RESUELTA: 1, CANCELADA: 1})
        self.assertEqual(SistemaSoporte().resumen()["total"], 0)


class PruebasArchivos(unittest.TestCase):
    def test_cargar_ejemplo(self):
        sistema = SistemaSoporte()
        n, errores = cargar_csv(sistema, os.path.join(DATOS,
                                                "solicitudes_ejemplo.csv"))
        self.assertEqual((n, errores), (15, []))
        self.assertEqual(sistema.resumen()["por_estado"],
                         {PENDIENTE: 9, EN_ATENCION: 2, RESUELTA: 3,
                          CANCELADA: 1})
        self.assertEqual(sistema.siguiente_pendiente().id, 105)
        self.assertEqual(sistema.registrar("Z", "SOFTWARE", "x").id, 116)
        sistema.verificar_invariantes()

    def test_cargar_con_errores_continua(self):
        sistema = SistemaSoporte()
        n, errores = cargar_csv(sistema, os.path.join(DATOS,
                                                "solicitudes_errores.csv"))
        self.assertEqual(n, 3)
        self.assertEqual([l for l, _ in errores],
                         [4, 5, 6, 7, 8, 9, 10, 11, 12])
        self.assertEqual(sistema.consultar(3).estado, EN_ATENCION)
        sistema.verificar_invariantes()

    def test_columnas_faltantes(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = os.path.join(carpeta, "mal.csv")
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("id,solicitante\n1,Ana\n")
            with self.assertRaises(ErrorSoporte):
                cargar_csv(SistemaSoporte(), ruta)

    def test_archivo_inexistente(self):
        with self.assertRaises(OSError):
            cargar_csv(SistemaSoporte(), "no_existe.csv")

    def test_archivo_vacio_solo_encabezado(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = os.path.join(carpeta, "v.csv")
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("id,fecha_registro,solicitante,rol,tipo,"
                        "descripcion,estado\n")
            self.assertEqual(cargar_csv(SistemaSoporte(), ruta), (0, []))

    def test_guardar_y_recargar_conserva_todo(self):
        sistema = SistemaSoporte()
        cargar_csv(sistema, os.path.join(DATOS, "solicitudes_ejemplo.csv"))
        sistema.registrar("Con, coma", "SOFTWARE", 'dice "hola", ok', "PROFESOR")
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = os.path.join(carpeta, "salida.csv")
            self.assertEqual(guardar_csv(sistema, ruta), 16)
            otro = SistemaSoporte()
            n, errores = cargar_csv(otro, ruta)
        self.assertEqual((n, errores), (16, []))
        self.assertEqual(
            [(solicitud.id, solicitud.estado, solicitud.solicitante, solicitud.descripcion)
             for solicitud in sistema.listar_por_id()],
            [(solicitud.id, solicitud.estado, solicitud.solicitante, solicitud.descripcion)
             for solicitud in otro.listar_por_id()])

    def test_volumen(self):
        sistema = SistemaSoporte()
        n, errores = cargar_csv(sistema, os.path.join(DATOS,
                                                "solicitudes_volumen.csv"))
        self.assertEqual((n, errores), (2000, []))
        sistema.verificar_invariantes()
        fechas = [solicitud.fecha for solicitud in sistema.listar_por_fecha()]
        self.assertEqual(fechas, sorted(fechas))


class PruebasConsola(unittest.TestCase):
    def ejecutar(self, entradas, sistema=None):
        salida = []
        pendientes = iter(entradas)

        def entrada(_mensaje):
            try:
                return next(pendientes)
            except StopIteration:
                raise EOFError

        consola = Consola(sistema or SistemaSoporte(), entrada=entrada,
                    salida=lambda linea="": salida.append(str(linea)))
        consola.ejecutar()
        return "\n".join(salida)

    def test_sesion_completa(self):
        texto = self.ejecutar([
            "1", "Ana", "estudiante", "software", "No abre Office", "",
            "1", "Luis", "profesor", "equipos", "PC no enciende", "",
            "5", "3", "1", "resuelta", "4", "2", "9", "0"])
        self.assertIn("registrada con ID 1", texto)
        self.assertIn("registrada con ID 2", texto)
        self.assertIn("Solicitud en atención", texto)
        self.assertIn("Solicitud 1 ahora está Resuelta", texto)
        self.assertIn("Solicitud 2 cancelada", texto)
        self.assertIn("Total de solicitudes registradas: 2", texto)

    def test_errores_no_detienen_el_menu(self):
        texto = self.ejecutar(["2", "abc", "2", "9", "5", "4", "3",
                             "3", "1", "x", "99", "0"])
        self.assertIn("no es un identificador válido", texto)
        self.assertIn("no existe la solicitud con id 9", texto)
        self.assertIn("no hay solicitudes pendientes", texto)
        self.assertIn("Opción no válida", texto)
        self.assertIn("Hasta pronto", texto)

    def test_fin_de_entrada(self):
        self.assertIn("fin de la entrada", self.ejecutar(["9"]))


if __name__ == "__main__":
    unittest.main()
