"""Crea un CSV grande para probar con muchos datos.

Se corre con: python datos/crear_datos.py [N] [semilla]
Si no se pone N, crea 2000. Con la misma semilla sale el mismo archivo.
"""
import csv
import os
import random
import sys
from datetime import datetime, timedelta

N = int(sys.argv[1]) if len(sys.argv) > 1 else 2000
random.seed(int(sys.argv[2]) if len(sys.argv) > 2 else 2026)
TIPOS = ["EQUIPOS", "CONECTIVIDAD", "PLATAFORMAS", "SOFTWARE"]
ROLES = ["ESTUDIANTE", "PROFESOR", "FUNCIONARIO"]
ESTADOS = ["PENDIENTE"] * 6 + ["EN_ATENCION"] * 2 + ["RESUELTA"] * 3 + ["CANCELADA"]
ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                    "solicitudes_volumen.csv")
ids = random.sample(range(1, 10 * N), N)      # sin repetidos y en desorden
fecha = datetime(2026, 8, 3, 7, 0, 0)
with open(ruta, "w", newline="", encoding="utf-8") as archivo:
    escritor = csv.writer(archivo)
    escritor.writerow(["id", "fecha_registro", "solicitante", "rol", "tipo",
                "descripcion", "estado"])
    for i in range(N):
        fecha += timedelta(minutes=random.randint(1, 15))
        escritor.writerow([ids[i], fecha.strftime("%Y-%m-%d %H:%M:%S"),
                    f"Usuario {i + 1}", random.choice(ROLES),
                    random.choice(TIPOS), f"Solicitud de prueba {i + 1}",
                    random.choice(ESTADOS)])
print(f"{N} solicitudes escritas en {ruta}")
