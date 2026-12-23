---
name: measure-catalog
description: "Construye el catálogo de medidas del modelo (measures-catalog.json): selector, identificadores estables, dependencias inferidas medida→columna, desglose por campos y clasificación de fiabilidad de la inspección de registros (direct/partial/manual). Úsala tras model-inspector."
metadata:
  version: 0.1.0
---

# measure-catalog

**Entrada** — `model-manifest.json` (+ `--config` opcional). **Salida** — `measures-catalog.json`.

## Pasos
1. `python scripts/build_catalog.py --manifest <01-inspect>/model-manifest.json [--config cfg.json] --out <work>/02-catalog`
2. Revisa `summary`: `selectable`, `excluded`, `rowInspection{direct,partial,manual}`, `selectableWithoutFields`, `duplicateLabels`.
3. Si hay medidas no escalares (texto/ayuda) añádelas a `excludeNamesRegex`/`excludeFolders`; para campos mal inferidos usa `fieldOverrides`.

## Config (todo opcional)
`includeHidden` (por defecto **true**, como la herramienta de referencia) · `excludeNamesRegex[]` · `excludeFolders[]` ·
`includeHiddenColumns` (true) · `fieldOverrides{medida:[[tabla,columna],…]}` · `tableNames{selector,metricFields,modelFields,dictionary,host}`.

## Contrato (campos clave)
`measures[]{id,name,table,expression,selectable,excludedReason,dependencies{measures,columns[{table,column}],columnsSource(inferred|curated|table-fallback),unresolved,functions,cycle,evidence:"inferred"},rowInspection{level,reasons,evidence:"inferred"}}` ·
`selector{tableName,items[{order,measureId,label,nameof}]}` · `metricFields{rows[]}` · `modelFields{rows[]}` · `summary`.

## Reglas de interpretación
- Las dependencias son **inferidas** de texto DAX (escáner heurístico, no motor DAX). Calidad medida contra el original curado:
  precisión/exhaustividad ≈ 98,9 %. Las referencias a grupos de cálculo se excluyen del desglose.
- `rowInspection.level`: `direct` (agregación sin modificadores de contexto) · `partial` (CALCULATE/FILTER/ALL…/iteradores) ·
  `manual` (USERELATIONSHIP, TREATAS, CROSSFILTER, SELECTEDMEASURE, inteligencia temporal, INFO.*, grupos de cálculo, ciclos).
  **Mostrar filas no reproduce la medida**; `partial`/`manual` exigen verificación humana.
- Las columnas que la propia medida define como cadena (`ADDCOLUMNS(..., "MinDays", ...)`) se reconocen como `localAliases` y no cuentan como referencias rotas.
- No asumas que toda medida es escalar en cualquier contexto: el tester lo comprueba por ejecución (D1).
