"""Mide cuánto se demoran las operaciones.

Se corre con: python medir_tiempos.py
Deja los resultados en evidencias/benchmark.csv y evidencias/memoria.txt.
Los tiempos por operación son promedios en microsegundos.
"""
import csv
import math
import os
import random
import time
import tracemalloc
from datetime import datetime, timedelta

from soporte.gestor import SistemaSoporte
from soporte.solicitud import EN_ATENCION

TAMANOS = [1000, 2000, 4000, 8000, 16000, 32000, 64000, 128000]
SALIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                      "evidencias")
FECHA_BASE = datetime(2026, 8, 1)


def llenar(n, azar):
    sistema = SistemaSoporte()
    ids = azar.sample(range(1, 10 * n), n)       # ids en desorden
    inicio = time.perf_counter()
    for i, id in enumerate(ids):
        sistema.registrar("Usuario", "SOFTWARE", "caso de prueba", "ESTUDIANTE",
                    id=id, fecha=FECHA_BASE + timedelta(seconds=i))
    return sistema, ids, (time.perf_counter() - inicio) / n * 1e6


def medir(n, semilla=7):
    azar = random.Random(semilla)
    sistema, ids, t_reg = llenar(n, azar)
    fila = {"n": n, "registrar_us": t_reg}

    muestra = [azar.choice(ids) for _ in range(n)]
    inicio = time.perf_counter()
    for id in muestra:
        sistema.consultar(id)
    fila["consultar_us"] = (time.perf_counter() - inicio) / n * 1e6

    mitad = n // 2
    inicio = time.perf_counter()
    for _ in range(mitad):
        sistema.siguiente_pendiente()
    fila["siguiente_us"] = (time.perf_counter() - inicio) / mitad * 1e6

    restantes = [solicitud.id for solicitud in sistema.listar_por_estado("PENDIENTE")]
    azar.shuffle(restantes)
    total = len(restantes) // 2
    inicio = time.perf_counter()
    for id in restantes[:total]:
        sistema.cancelar(id)
    fila["cancelar_us"] = (time.perf_counter() - inicio) / total * 1e6

    inicio = time.perf_counter()
    sistema.listar_por_id()
    fila["listar_id_ms"] = (time.perf_counter() - inicio) * 1e3
    inicio = time.perf_counter()
    sistema.listar_por_fecha()
    fila["listar_fecha_ms"] = (time.perf_counter() - inicio) * 1e3
    inicio = time.perf_counter()
    sistema.listar_por_estado("CANCELADA")
    fila["listar_estado_ms"] = (time.perf_counter() - inicio) * 1e3
    inicio = time.perf_counter()
    for _ in range(10000):
        sistema.resumen()
    fila["resumen_us"] = (time.perf_counter() - inicio) / 10000 * 1e6

    fila["altura_arbol"] = sistema._arbol_id.altura()
    fila["cota_2log2"] = 2 * math.log2(n + 1)
    return fila


def memoria(n=20000):
    tracemalloc.start()
    base = tracemalloc.take_snapshot()
    sistema, _, _ = llenar(n, random.Random(1))
    actual = tracemalloc.take_snapshot()
    total = sum(e.size_diff for e in actual.compare_to(base, "filename"))
    tracemalloc.stop()
    return total / n


def main():
    os.makedirs(SALIDA, exist_ok=True)
    filas = []
    columnas = None
    for n in TAMANOS:
        fila = medir(n)
        filas.append(fila)
        if columnas is None:
            columnas = list(fila)
            print("  ".join(f"{c:>15}" for c in columnas))
        print("  ".join(f"{v:>15.3f}" if isinstance(v, float)
                        else f"{v:>15}" for v in fila.values()))
    with open(os.path.join(SALIDA, "benchmark.csv"), "w", newline="") as archivo:
        escritor = csv.DictWriter(archivo, fieldnames=columnas)
        escritor.writeheader()
        escritor.writerows(filas)
    peso = memoria()
    print(f"\nMemoria aproximada por solicitud registrada: {peso:.0f} bytes")
    with open(os.path.join(SALIDA, "memoria.txt"), "w") as archivo:
        archivo.write(f"{peso:.0f}\n")


if __name__ == "__main__":
    main()
