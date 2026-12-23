---
name: validation-tester
description: "Valida el PBIP generado: estructura, JSON, TMDL (parser de Microsoft), referencias del informe, parámetros de campo, origen intacto, CLI oficial y consultas DAX de solo lectura; produce validation-results.json y validation-report.md sin afirmar más de lo probado. Úsala como última etapa."
metadata:
  version: 0.1.0
---

# validation-tester

**Entrada** — carpeta del proyecto + `measures-catalog.json` [+ `--dax-server --dax-database --dax-target source|generated --dax-sample N`].
**Salida** — `validation-results.json` y `validation-report.md` (veredicto `PASS` / `PASS-WITH-PENDING` / `FAIL`).

## Comprobaciones (cada una con su clase de evidencia)
`S1–S4` estructura, JSON, byPath, longitud de rutas · `S5` TMDL aceptado por `TmdlSerializer` de Microsoft · `S5b` columnas de tablas calculadas no enlazadas por nombre sin corchetes (el motor de Desktop lo rechaza; el parser de Microsoft no). Válidos: `[Col]` y `Tabla[Col]` · `S6–S8` objetos, relación, filas `NAMEOF`
= catálogo y destinos existentes · `S9–S10` referencias de los visuales resuelven y coinciden con el manifiesto · `S11–S12` layout y unicidad ·
`S13` modelo de origen sin cambios (sha256) · `S14` `powerbi-report-author validate` · `S15` esquema JSON remoto (se avisa si no hay red) ·
`D1` medidas devuelven escalar · `D2` expresión del catálogo ≡ medida del modelo (comparación de valores con medida gemela en `DEFINE`) ·
`D3` las particiones `NAMEOF` evalúan y dan el nº de filas esperado · `D4` medidas dinámicas resuelven nombre y DAX ·
`D5/M1–M3` **no ejecutadas**: apertura en Desktop, interacción del selector y render (manuales).

## Reglas
- **No afirmar** que se probó una visualización si solo se validó su JSON. El resultado incluye `claims.opensInDesktop=false` y `visualsRendered=false`.
- `--dax-target source` ejecuta contra una instancia con el modelo **original** (nunca escribe; solo `EVALUATE`/`DEFINE` locales). Ejecutar contra el modelo
  generado exige abrir el PBIP en Desktop y repetir con `--dax-target generated`.
- Las medidas que fallen D1 son candidatas a excluir del selector (`excludeNamesRegex`).
