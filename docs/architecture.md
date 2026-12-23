# Arquitectura

Un **único agente orquestador** (`AGENTS.md`) + **cinco skills** + **scripts deterministas** (Python estándar + PowerShell).
La IA inspecciona, decide y diagnostica; los scripts hacen las transformaciones repetibles (parseo TMDL, ids, serialización PBIR/TMDL, validaciones).

```
 PBIP / .SemanticModel / Desktop          modelo publicado (área de trabajo)
        │ (solo lectura)                          │ fetch_published.py: sondeo + getDefinition (solo lectura)
        │                                         ▼  modo full → carpeta .SemanticModel de trabajo
        ▼◄────────────────────────────────────────┘  (no-formulas / blocked → se detiene con el motivo)
 [1 model-inspector] ──► model-manifest.json ──┐
        │                                      ▼
        └────────────────────────────► [2 measure-catalog] ──► measures-catalog.json
                                                │
                       ┌────────────────────────┴───────────────────────┐
                       ▼                                                ▼
              [3 validation-model]                              (config: tableNames,
   copia de trabajo + Métricas / Campos Métrica /                includeHidden, excludes,
   Campos Modelo / Diccionario / Validación + 2 medidas          fieldOverrides)
                       │ validation-model-manifest.json
                       ▼
              [4 validation-report] ── scaffold oficial + layout.json ──► .pbip + .Report (PBIR)
                       │
                       ▼
              [5 validation-tester] ──► validation-results.json + validation-report.md
```

## Contratos JSON (esquema 1.0)
| Fichero | Productor | Consumidores | Campos clave |
|---|---|---|---|
| `model-manifest.json` | 1 | 2, 3 | `source`, `model`, `tables[]`, `relationships[]`, `capabilities`, `compatibility` |
| `measures-catalog.json` | 2 | 3, 4, 5 | `measures[]`, `selector`, `metricFields`, `modelFields`, `summary`, `config.tableNames` |
| `validation-model-manifest.json` | 3 | 4, 5 | `project{baseName,root,semanticModelDir}`, `sourceUntouched{treeSha256}`, `created[]`, `objects` |
| `report-manifest.json` | 4 | 5 | `pages[]`, `initialState`, `semanticReferences[]`, `template` |
| `validation-results.json` | 5 | humano / CI | `verdict`, `counts`, `results[]{id,status,evidence,detail}`, `claims` |
| `run-record.json` | pipeline | humano | herramienta, plantilla, origen, decisiones, avisos (sin secretos) |

## Decisiones de diseño
- **Copia del modelo dentro del informe** (como la herramienta de referencia): único modo verificado de añadir parámetros de campo; no hay modelo remoto.
- **IDs deterministas** (`uuid5` / sha1) ⇒ reejecución idempotente; salida solo sobre carpetas con marcador `.pbv-generated`.
- **Base PBIR = scaffold oficial** (`powerbi-report-author scaffold --offline`) y estructuras de visual observadas en el original; validación con el CLI oficial.
- **Evidencia explícita** en cada comprobación; el tester nunca declara apertura en Desktop ni render.
- **Sin framework multiagente**: un orquestador + `run_pipeline.py` bastan.
- **DAX solo lectura**: `run_dax.ps1` (localhost, `EVALUATE`/`DEFINE`) y `check_tmdl.ps1` (parseo en memoria).
- **Diseño como datos**: los colores, fuentes y el radio son *tokens* en `layout.json`; `scripts/pbv/design.py` los convierte a objetos PBIR y a un tema del informe. Cada propiedad emitida
  se contrasta en los tests con el catálogo oficial de formato, y el aspecto se revisa con capturas del modelo sintético (nunca de datos de cliente).

## Estructura
`AGENTS.md` · `.agents/skills/<5>/SKILL.md` · `scripts/` (`pbv/` biblioteca, 1 script por skill, `run_pipeline.py`, `run_dax.ps1`, `check_tmdl.ps1`) ·
`templates/validation-report/layout.json` · `examples/synthetic-model/` · `tests/` · `docs/`.
