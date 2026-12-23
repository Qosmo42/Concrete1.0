---
name: validation-report
description: "Genera el informe PBIR de validación (.pbip + .Report) sobre un scaffold oficial, con selector, valor, fórmula DAX, desglose por campos e inspección de registros, enlazado al modelo de validación, con un diseño propio configurable (tokens). Úsala tras validation-model."
metadata:
  version: 0.2.0
---

# validation-report

**Entrada** — `measures-catalog.json` + `validation-model-manifest.json` [+ `--initial-metric`, `--layout`]. **Salida** — `<name>.pbip`, `<name>.Report/` (con su tema), `report-manifest.json`.

## Pasos
1. `python scripts/build_report.py --catalog <c> --model-manifest <out>/validation-model-manifest.json`
2. El script llama a `powerbi-report-author scaffold --offline` (base oficial), registra el tema y escribe páginas/visuales desde `templates/validation-report/layout.json`.
3. Valida de inmediato: `powerbi-report-author validate <pbip> --no-schema` (0 errores esperados).

## Plantilla (genérica, sin marca ni datos de cliente)
Página 1 «Validación de métricas»: slicer de métrica (selección única) · cardVisual valor · cardVisual nombre · tableEx fórmula DAX ·
tableEx métrica por campos · nota Nivel 1/2. Página 2 «Inspección de registros»: slicer `Campos Modelo` + tableEx de registros.
Ambas con cabecera, navegador de páginas y nota; cuadrícula de 8 px sobre 1280×720.

## Diseño
- Los **tokens** (colores, fuentes, radio) están en el bloque `design` de `layout.json`; `scripts/pbv/design.py` los convierte a objetos PBIR y al **tema** del informe
  (`StaticResources/RegisteredResources/<Nombre>-<hash>.json`, registrado en `report.json`). Para cambiar el aspecto basta editar los tokens.
- **Todas las propiedades de formato deben existir en el catálogo oficial** (`powerbi-report-author formatting describe-object`); `tests/test_design.py` lo comprueba.
  Ojo: `padding` es del **contenedor** del visual, no de la tarjeta.
- El `name` del tema **debe coincidir con el nombre del fichero** registrado (si no, Power BI no carga el tema; el validador oficial lo detecta).
- Bucle de revisión visual (manual, con el informe abierto en Desktop): regenerar → `powerbi-desktop reload` → `powerbi-desktop screenshot-all`. Usa siempre el modelo **sintético**
  para las capturas que vayan al repositorio.

## Reglas
- Estructuras de visual copiadas de las observadas en el informe de referencia (`fieldParameters` con `index/length`, proyección inicial real,
  filtro guardado del slicer). No inventes propiedades: ante duda usa `powerbi-report-author catalog describe` / `formatting`.
- **`fieldParameters.index` es la posición del bloque, no de la proyección**: en la tabla de desglose, `Campo` lleva `0/n` y `Métricas` lleva `1/1` sea cual sea `n`.
  Un `index` igual al número de campos hace que Desktop falle al abrir con 2 o más campos.
- `report-manifest.json` lista cada referencia semántica (tabla/columna/medida) para el tester.
- **El render y la apertura en Desktop NO están verificados por esta skill**: solo una persona (o una captura revisada) puede confirmarlos.
- Mantén rutas cortas; el tester falla si alguna ruta generada supera 240 caracteres.
