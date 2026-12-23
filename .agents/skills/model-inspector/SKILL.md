---
name: model-inspector
description: "Inspecciona (solo lectura) un modelo semántico de Power BI desde un PBIP/TMDL o una instancia abierta de Desktop y genera model-manifest.json con tablas, columnas, medidas (incluidas ocultas), relaciones, almacenamiento y diagnóstico de compatibilidad. Úsala como primera etapa del arnés de validación."
metadata:
  version: 0.1.0
---

# model-inspector

**Entrada** — una de: `--pbip <ruta.pbip>` · `--model-dir <carpeta .SemanticModel>` · `--desktop [--pid N]` · **modelo publicado** `--workspace <área> --model <modelo>` (+ `--config` opcional con `tableNames`).
**Salida** — `model-manifest.json` (esquema 1.0) en `--out`. Sale con 0 / 2 (bloqueado) / 3 (instancia ambigua) / 4 (modelo publicado sin acceso a las fórmulas).

## Pasos
1. `python scripts/inspect_model.py --pbip "<ruta>" --out <work>/01-inspect` (o `--model-dir`, o `--desktop`).
   **Modelo publicado:** `python scripts/fetch_published.py --workspace "<área>" --model "<modelo>" --out <work>/00-fetch --tenant <tenant>` baja la definición (solo lectura) a una carpeta `.SemanticModel`; después se usa como `--model-dir`. `run_pipeline.py --workspace/--model` lo encadena. Requiere una sesión de Azure CLI; tras un proxy que inspecciona TLS, `--ca-bundle`. La verificación TLS nunca se desactiva.
   El resultado `fetch-result.json` dice el **modo**: `full` (hay fórmulas, se continúa), `no-formulas` (el modelo es visible pero su definición está denegada: parar y decir que hace falta acceso de escritura o el PBIP) o `blocked` (no encontrado / inalcanzable).
   El permiso se **sondea**, no se deduce del rol: un 403/404 solo significa «con esta cuenta, ahora, no».
2. Si sale con **3**: la salida estándar lista candidatos `{pid, file, server}`; pregunta cuál al usuario y repite con `--pid`.
3. Lee `compatibility.findings`. Bloqueantes: `REMOTE_MODEL`, `TMSL_ONLY`, `NO_DEFINITION`, `NO_MEASURES`, `DUPLICATE_MEASURE`,
   `NAME_COLLISION`, `ALREADY_VALIDATION_MODEL`. Informativos: `DIRECTQUERY`, `CALC_GROUP`, `INACTIVE_RELS`, `PARAMETERS`, `NO_LIVE_INSTANCE`.
4. Resume al usuario: nº de tablas/medidas, almacenamiento, capacidad real de ejecutar DAX (`capabilities.daxExecution`) y `infoViewMeasures`.

## Contrato (campos clave)
`source{kind,pbip,semanticModelDir,reportDir,desktop{pid,server,database}}` · `model{tableCount,measureCount,storageModeCounts}` ·
`tables[]{name,kind(regular|calculated|fieldParameter|calculationGroup|measureTable),storageModes,columns[],measures[]{id,name,table,displayFolder,formatString,isHidden,expression}}` ·
`relationships[]` · `capabilities{tmdlRead,daxExecution{available,reason},infoViewMeasures}` · `compatibility{level(full|partial|blocked),findings[]}`.

## Reglas
- No escribe nunca dentro de la carpeta del proyecto de origen (guardia explícita; probada).
- Leer TMDL **no** equivale a poder ejecutar DAX: `daxExecution` se prueba con `EVALUATE ROW("ok",1)` solo si hay instancia viva.
- Los valores de parámetros/particiones M **no** se copian al manifiesto.
- Evidencia: estructura = verificada desde TMDL; las dependencias son de la skill 2.
