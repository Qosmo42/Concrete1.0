# Sistema de gestión de solicitudes de soporte técnico universitario

Proyecto de curso — Análisis y Diseño de Algoritmos I · Sede Tuluá · Período 2026-2
Profesor: Mauricio López Benítez

Aplicación de consola que administra las solicitudes de soporte técnico desde su
recepción hasta su cierre. Las estructuras de datos están **implementadas
manualmente** (sin `dict`/`set`/`sorted`/`heapq` como índice de solicitudes).

## Requisitos

- **Python 3.8 o superior** (desarrollado y probado con Python 3.12).
- **No requiere instalar paquetes**: solo usa la biblioteca estándar.

## Ejecución

```bash
python main.py                                          # sistema vacío
python main.py --cargar datos/solicitudes_ejemplo.csv   # precarga un CSV
```

Menú:

| Opción | Acción |
|---|---|
| 1 | Registrar solicitud (ID automático o indicado) |
| 2 | Consultar solicitud por ID |
| 3 | Cambiar estado (respeta transiciones válidas) |
| 4 | Cancelar solicitud (si no está resuelta) |
| 5 | Atender la siguiente pendiente (política FIFO) |
| 6 | Listar por estado |
| 7 | Listar ordenado por ID |
| 8 | Listar ordenado por fecha de registro |
| 9 | Resumen (total y cantidad por estado) |
| 10 | Cargar solicitudes desde un CSV |
| 11 | Guardar todas las solicitudes en un CSV (persistencia opcional) |
| 0 | Salir |

El programa también funciona con entrada redirigida, por ejemplo
`python main.py < comandos.txt`.

## Pruebas

```bash
python -m unittest discover -s tests          # 46 pruebas
python medir_tiempos.py                           # mide tiempo/memoria (≈1 min)
python datos/crear_datos.py 5000 2026       # CSV de volumen (N, semilla)
```

## Reglas del sistema

- **Estados:** `PENDIENTE`, `EN_ATENCION`, `RESUELTA`, `CANCELADA`.
- **Transiciones válidas:** Pendiente → En atención | Cancelada;
  En atención → Resuelta | Cancelada. Resuelta y Cancelada son finales.
- **Política de atención:** orden de llegada (FIFO).
- **Tipos:** `EQUIPOS`, `CONECTIVIDAD`, `PLATAFORMAS`, `SOFTWARE`.
- **Roles:** `ESTUDIANTE`, `PROFESOR`, `FUNCIONARIO`.
- La descripción admite hasta 200 caracteres. Los textos se normalizan
  (`"en atención"` = `EN_ATENCION`; mayúsculas/minúsculas y tildes no importan).

## Formato del archivo CSV (entrada y salida)

UTF-8, con encabezado, separador coma:

```
id,fecha_registro,solicitante,rol,tipo,descripcion,estado
101,2026-11-02 08:05:00,Ana María Gómez,ESTUDIANTE,CONECTIVIDAD,Sin acceso a la red WiFi,RESUELTA
,,Carlos Ruiz,PROFESOR,EQUIPOS,"Proyector sin imagen, aula 204",
```

| Columna | Obligatoria | Detalle |
|---|---|---|
| `id` | No | Entero > 0 y único. Vacío = se asigna automáticamente. |
| `fecha_registro` | No | `AAAA-MM-DD HH:MM:SS`. Vacío = fecha y hora actual. |
| `solicitante` | Sí | Nombre o identificación. |
| `rol` | Sí | Ver roles. |
| `tipo` | Sí | Ver tipos. |
| `descripcion` | Sí | ≤ 200 caracteres; si contiene comas, va entre comillas dobles. |
| `estado` | No | Vacío = `PENDIENTE`. |

Las filas con errores no detienen la carga: se informan con su número de línea.
El orden de las filas del archivo define el orden de la cola de pendientes.

## Estructuras de datos

| Estructura | Archivo | Uso |
|---|---|---|
| Árbol rojinegro (clave = id) | `soporte/arbol_rn.py` | Consulta, duplicados, listado por ID |
| Árbol rojinegro (clave = fecha, nº de orden) | `soporte/arbol_rn.py` | Listado por fecha |
| 4 listas doblemente enlazadas (una por estado) | `soporte/lista_doble.py` | La de *Pendiente* es la cola FIFO; mover/cancelar en O(1) |

Complejidades: registrar, consultar, cambiar estado y cancelar **O(log n)**;
siguiente pendiente y resumen **O(1)**; listar por estado **O(k)**; listar por
ID o fecha **O(n)**. El análisis completo está en `informe/Informe_Proyecto_ADA1_2026-2.pdf`.

## Estructura del proyecto

```
main.py            punto de entrada
soporte/           código fuente (estructuras, lógica, CSV, consola)
tests/             pruebas unitarias y funcionales
datos/             CSV de prueba (ejemplo, errores, volumen) y generador
evidencias/        sesiones de consola y resultados del benchmark
informe/           informe en PDF
medir_tiempos.py       mediciones empíricas
```
