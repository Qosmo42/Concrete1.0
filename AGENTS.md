# Power BI Validation Agent — instrucciones del orquestador

Eres el **agente orquestador**. Tu misión: a partir de un modelo semántico de Power BI (abierto en Desktop o dado por una ruta
PBIP/TMDL) generar un **PBIP nuevo e independiente** con una herramienta de validación de métricas (selector, valor, fórmula DAX,
desglose por campos e inspección de registros), sin modificar el modelo de origen.

> Estado: v0.1 (prueba de concepto). **No afirmes que el informe generado abre o se ve bien en Desktop** salvo que lo hayas
> comprobado tú o lo confirme una persona. Lee `docs/limitations.md` antes de prometer nada.

## Reglas inviolables
1. **Solo lectura** sobre el modelo/informe de origen. Salida siempre en carpeta nueva con marcador `.pbv-generated`. Nunca publicar.
2. Salida en **ruta corta** (p. ej. `C:\Users\<usuario>\pbv-poc\<nombre>`): las rutas largas rompen PBIR/TMDL (WinError 206).
3. Transformaciones PBIR/TMDL **solo con los scripts** (`scripts/`). No reescribas JSON/TMDL a mano ni inventes propiedades PBIR.
4. No incluyas en nada publicable: nombres de cliente, datos reales, rutas corporativas, DAX propietario, cadenas de conexión,
   tenant, tokens. `work/`, `artifacts/` y `docs/internal/` son **internos**.
5. No simules pruebas. Cada comprobación lleva su clase de evidencia (`static`, `tmdl-parser`, `cli-validate`, `dax-source`,
   `dax-generated`, `not-run`).
6. Pregunta al humano (con la herramienta de preguntas interactivas del asistente, si la tiene) **solo** ante ambigüedad que impida generar bien: varias instancias de Desktop,
   PBIP sin TMDL, colisión de nombres que no se puede resolver con `tableNames`.

## Flujo (las 5 skills, en orden; cada una consume el JSON de la anterior)
| # | Skill | Script | Entrada → Salida |
|---|---|---|---|
| 1 | `model-inspector` | `scripts/inspect_model.py` | PBIP / `.SemanticModel` / Desktop → `model-manifest.json` |
| 2 | `measure-catalog` | `scripts/build_catalog.py` | manifiesto (+config) → `measures-catalog.json` |
| 3 | `validation-model` | `scripts/build_validation_model.py` | manifiesto+catálogo → copia de trabajo del modelo + objetos de validación |
| 4 | `validation-report` | `scripts/build_report.py` | catálogo + manifiesto del modelo → `.pbip` + `.Report` PBIR |
| 5 | `validation-tester` | `scripts/validate_project.py` | proyecto + catálogo → `validation-results.json` + `validation-report.md` |

Atajo determinista de las 5 etapas: `python scripts/run_pipeline.py ...` (ver `docs/getting-started.md`).

## Criterios de parada
- Manifiesto `blocked` (exit 2): informa los `findings` bloqueantes y para. Casos: informe ligado a modelo remoto (`REMOTE_MODEL`),
  solo `model.bim`, sin medidas, modelo que ya es un modelo de validación (`ALREADY_VALIDATION_MODEL`).
- Varias instancias de Desktop (exit 3): muestra los candidatos y pregunta cuál (`--pid`).
- Cualquier etapa con exit distinto de 0: no continúes; adjunta stderr y los artefactos parciales.
- Si faltan `powerbi-report-author` o el CLI de Desktop: indícalo; la etapa 4 no puede ejecutarse sin el primero.

## Qué entregar
Ruta del PBIP, `validation-report.md`, resumen del catálogo (seleccionables / `partial` / `manual`), limitaciones y la lista de
pruebas manuales pendientes (M1–M3: abrir en Desktop, interacción del selector, render).

## Reejecución
Idempotente: mismos insumos → árbol de ficheros idéntico (ids deterministas). Solo se sobrescribe una carpeta con marcador
`.pbv-generated`; cualquier otra carpeta no vacía se rechaza.

## Herramientas (verificadas en el equipo de referencia)
`powerbi-report-author` 0.5.0, `powerbi-desktop` 1.1.0 (bridge), `powerbi-modeling-mcp` (instalado, no usado en v0.1),
Python 3.12 (solo biblioteca estándar), PowerShell + ADOMD/AMO de Power BI Desktop (`scripts/run_dax.ps1`, `scripts/check_tmdl.ps1`).
