"""Archivo principal del programa.

Para correrlo:
    python main.py
    python main.py --cargar datos/solicitudes_ejemplo.csv
"""
import argparse
import sys

from soporte.manejo_csv import cargar_csv
from soporte.menu import Consola
from soporte.errores import ErrorSoporte
from soporte.gestor import SistemaSoporte


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    lector = argparse.ArgumentParser(
        description="Gestión de solicitudes de soporte técnico")
    lector.add_argument("--cargar", metavar="ARCHIVO.csv",
                        help="carga solicitudes desde un CSV al iniciar")
    opciones_consola = lector.parse_args()

    sistema = SistemaSoporte()
    if opciones_consola.cargar:
        try:
            total, errores = cargar_csv(sistema, opciones_consola.cargar)
        except (OSError, ErrorSoporte) as error:
            print(f"✖ No se pudo cargar '{opciones_consola.cargar}': {error}")
            return 1
        print(f"✔ {total} solicitudes cargadas, {len(errores)} filas con error.")
        for linea, mensaje in errores:
            print(f"  línea {linea}: {mensaje}")
    Consola(sistema).ejecutar()
    return 0


if __name__ == "__main__":
    sys.exit(main())
