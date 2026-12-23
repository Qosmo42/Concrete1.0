---
name: validation-model
description: "Crea una copia de trabajo del modelo semántico y le añade los objetos de validación (parámetros de campo Métricas, Campos Métrica y Campos Modelo, Diccionario Campos, tabla anfitriona y medidas dinámicas de nombre/DAX). Nunca toca el original. Úsala tras measure-catalog."
metadata:
  version: 0.1.0
---

# validation-model

**Entrada** — manifiesto + catálogo + `--out` (carpeta nueva, ruta corta) [+ `--name`]. **Salida** — `<name>.SemanticModel/` y `validation-model-manifest.json`.

## Pasos
1. `python scripts/build_validation_model.py --manifest <m> --catalog <c> --out C:/Users/<u>/pbv-poc/<n> [--name <n>]`
2. Comprueba en la salida `sourceUntouched: true` (hash sha256 del árbol de origen antes/después) y el recuento de objetos.

## Qué crea (patrón verificado en la herramienta de referencia)
| Objeto | Tipo | Función |
|---|---|---|
| `Métricas` | tabla calculada, parámetro de campo | selector de medidas (`NAMEOF`) |
| `Campos Métrica` | parámetro de campo + relación M:1 a `Métricas` | campos que participan por métrica |
| `Campos Modelo` | parámetro de campo | todos los campos (inspección de registros) |
| `Diccionario Campos` | tabla calculada sobre `INFO.VIEW.COLUMNS()` | ayuda de mantenimiento |
| `Validación` | tabla anfitriona (DATATABLE) | medidas `Nombre Métrica Seleccionada`, `DAX Métrica Seleccionada` |

Las medidas dinámicas son independientes del nombre de la tabla de medidas (la herramienta original lo tenía escrito a mano) y
devuelven BLANK si hay varias métricas seleccionadas.

## Reglas
- Copia: `definition/` completa + `definition.pbism` + `.platform` nuevo. La copia **conserva particiones y parámetros del origen
  (incluidos nombres de servidor): no publicar**.
- IDs/lineageTags deterministas (reejecución idempotente). Solo se borra una salida con marcador `.pbv-generated`.
- Límite: modelos remotos (`byConnection`) no se soportan; se necesita el TMDL del modelo.
- Dependencia: `INFO.VIEW.MEASURES()` (verificada en Desktop; **en el servicio la fórmula llegó vacía**, por eso la medida «DAX Métrica Seleccionada» recurre a una copia guardada del catálogo, rotulada como tal; RLS **[P]**).
