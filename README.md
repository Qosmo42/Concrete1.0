# Power BI Validation Agent

[![ci](https://github.com/DavidPazos09/powerbi-validation-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/DavidPazos09/powerbi-validation-agent/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![version](https://img.shields.io/badge/version-0.4.0%20(proof%20of%20concept)-orange)

Arnés agentic (un orquestador + cinco skills + scripts deterministas) que, a partir de un modelo semántico de Power BI, genera un **PBIP independiente**
con una herramienta de validación de métricas: selector de medidas, valor, fórmula DAX, desglose por los campos que participan e inspección de registros.
**No modifica el modelo de origen.**

![Página de validación de métricas](docs/img/validation-page.png)

<sub>Informe generado a partir del modelo sintético incluido (`examples/synthetic-model/`), abierto en Power BI Desktop. Segunda página: [inspección de registros](docs/img/records-page.png). Bajo la tabla de desglose, una franja ámbar avisa de que el valor se repite cuando la fórmula filtra por esos mismos campos.
Las capturas son de Power BI Desktop 2.161 (plantilla 0.2.1; la 0.3.0 solo cambia el tamaño opcional de página, la ocultación de páginas y el orden del teclado, no el aspecto); el diseño se puede cambiar editando los *tokens* de `templates/validation-report/layout.json`.</sub>

## Contenido
- [Cómo funciona](#cómo-funciona)
- [Instalación](#instalación)
- [Uso](#uso)
- [Qué está verificado y qué no](#qué-está-verificado-y-qué-no)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Contribuir](#contribuir)
- [Licencia](#licencia)

## Cómo funciona
Cinco etapas encadenadas, cada una con su `SKILL.md` y su script; cada etapa consume el JSON de la anterior:

| # | Skill | Qué hace | Salida |
|---|---|---|---|
| 1 | `model-inspector` | Lee (solo lectura) el modelo: tablas, medidas, relaciones, almacenamiento | `model-manifest.json` |
| 2 | `measure-catalog` | Catálogo de medidas, dependencias medida→campo (inferidas) y clasificación `direct / partial / manual` | `measures-catalog.json` |
| 3 | `validation-model` | Copia de trabajo del modelo + parámetros de campo y medidas dinámicas | modelo `.SemanticModel` |
| 4 | `validation-report` | Informe PBIR sobre el scaffold oficial | `.pbip` + `.Report` |
| 5 | `validation-tester` | Comprobaciones con **clase de evidencia** por cada una | `validation-report.md` |

Detalle en [`docs/architecture.md`](docs/architecture.md).

## Instalación
Requisitos (Windows):

| Requisito | Para qué | Obligatorio |
|---|---|---|
| Python 3.12 (solo biblioteca estándar) | scripts y tests | sí |
| Node ≥ 20 y `npm i -g @microsoft/powerbi-report-authoring-cli@0.5.0` | etapa 4 (scaffold y validación PBIR) | sí |
| Power BI Desktop | comprobación TMDL (S5) y consultas DAX | no: sin él esas comprobaciones salen como «no ejecutada» |

```powershell
git clone https://github.com/DavidPazos09/powerbi-validation-agent.git
cd powerbi-validation-agent
python tests/make_synthetic_model.py
python -m unittest discover -s tests -v
```

Las skills están en `.agents/skills/<nombre>/SKILL.md` (formato `SKILL.md` con `name` y `description`) y las instrucciones del orquestador en `AGENTS.md`.
**Se ha usado con un único asistente de código corporativo**; no se ha probado con Codex ni con Claude Code (ver `docs/getting-started.md`). Los scripts funcionan sin ningún asistente.

## Uso
Ejemplo reproducible con el modelo sintético incluido (usa una **ruta de salida corta**: las rutas largas rompen PBIR/TMDL):
```powershell
python scripts\run_pipeline.py --model-dir examples\synthetic-model\Synthetic.SemanticModel `
       --out C:\Users\<usuario>\pbv-poc\synth --name Synthetic-Validacion
```
Genera `Synthetic-Validacion.pbip`, `validation-report.md` y `validation-results.json`. El informe sale a 1280×720; con `--page-size 1920x1080` sale a ese tamaño, con la misma proporción (todo se escala junto; vale cualquier tamaño 16:9 entre 640 y 3840 px de ancho). Con un modelo propio, o desde una instancia abierta de Desktop: [`docs/getting-started.md`](docs/getting-started.md).

**Modelo publicado en un área de trabajo** (desde la v0.2.0, solo lectura; necesita Azure CLI con sesión iniciada en el tenant):
```powershell
python scripts\run_pipeline.py --workspace "<área>" --model "<modelo>" --tenant <tenant> --out C:\Users\<usuario>\pbv-poc\mi-modelo
```
El permiso se **sondea**: si la definición del modelo se puede leer, hay fórmulas y la tubería continúa; si no, se detiene y lo explica. Detalle y límites en [`docs/getting-started.md`](docs/getting-started.md) y [`SECURITY.md`](SECURITY.md).

> **Requisito de datos:** el PBIP generado no contiene datos. Para validar **valores** hay que abrirlo y actualizar con un usuario con acceso al origen.
> Sin acceso, la herramienta sigue mostrando métricas y **fórmulas DAX**, pero los valores saldrán vacíos.

## Qué está verificado y qué no
- **Verificado:** el PBIP generado abre en Power BI Desktop y el selector cambia valor, nombre y fórmula (confirmado por una persona en 3 modelos: uno sintético y dos de producción, con y sin DirectQuery); el TMDL generado lo acepta el parser de Microsoft; consultas DAX de solo lectura sobre los modelos generados.
- **Límite principal:** la inspección de registros **no reproduce** `CALCULATE`, relaciones inactivas, `TREATAS` ni iteradores; el catálogo lo marca (`partial` / `manual`).
- **No verificado:** el render automático (las capturas de `docs/img/` las revisa una persona, no una prueba que pase o falle), el panel «Filtros» en vista de lectura, el estado «hover» del navegador de páginas, el uso con otros asistentes y el servicio de Power BI.

Todo el detalle, con su evidencia, está en [`docs/limitations.md`](docs/limitations.md); cómo se prueba, en [`docs/testing.md`](docs/testing.md).

## Estructura del repositorio
| Ruta | Contenido |
|---|---|
| `AGENTS.md` | instrucciones del orquestador |
| `.agents/skills/` | las 5 skills |
| `scripts/` | un script por skill, `run_pipeline.py`, `fetch_published.py` (modelos publicados, solo lectura), `run_dax.ps1` (DAX solo lectura), `check_tmdl.ps1`, `audit_publish.py` |
| `templates/validation-report/` | plantilla genérica del informe (sin marca ni datos) |
| `examples/synthetic-model/` | modelo sintético de demostración |
| `tests/` | pruebas automáticas |
| `docs/` | arquitectura, primeros pasos, pruebas, limitaciones, publicación, [backlog](docs/backlog.md) |
| `CHANGELOG.md` | historial de versiones |

## Contribuir
Lee [`CONTRIBUTING.md`](CONTRIBUTING.md) y el [código de conducta](CODE_OF_CONDUCT.md). Los problemas de seguridad se reportan de forma privada: [`SECURITY.md`](SECURITY.md).
Proceso de publicación de versiones: [`docs/releasing.md`](docs/releasing.md).

## Licencia
MIT, ver [`LICENSE`](LICENSE) y [`NOTICE`](NOTICE). No se redistribuye código de terceros; Power BI Desktop y los CLI de Microsoft se instalan por separado.
