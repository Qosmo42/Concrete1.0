# Primeros pasos

## Requisitos (Windows)
- Python 3.12 (solo biblioteca estándar).
- Node ≥ 20 y `npm i -g @microsoft/powerbi-report-authoring-cli@0.5.0` (obligatorio para la etapa 4) y, opcional, `@microsoft/powerbi-desktop-bridge-cli@1.1.0`.
- Power BI Desktop instalado (aporta ADOMD/AMO para `run_dax.ps1` y `check_tmdl.ps1`). Sin él: etapas 1–4 y comprobaciones estáticas funcionan; S5 y D* se omiten (`not-run`).
- **Una ruta corta** para la salida (p. ej. `C:\Users\<usuario>\pbv-poc\<nombre>`).

## Ejemplo reproducible con el modelo sintético
```powershell
python tests\make_synthetic_model.py
python scripts\run_pipeline.py --model-dir examples\synthetic-model\Synthetic.SemanticModel `
       --out C:\Users\<usuario>\pbv-poc\synth --name Synthetic-Validacion
```
Resultado: `C:\...\synth\Synthetic-Validacion.pbip`, `validation-report.md` (veredicto `PASS-WITH-PENDING`), `validation-results.json`, `run-record.json`.

## Con un modelo propio
```powershell
# a) desde un PBIP (solo lectura)
python scripts\run_pipeline.py --pbip "C:\ruta\Modelo.pbip" --out C:\Users\<usuario>\pbv-poc\mi-modelo --config mi-config.json
# b) desde Desktop (si hay varias instancias sale con código 3 y lista candidatos; repita con --pid)
python scripts\run_pipeline.py --desktop --pid 1234 --out C:\Users\<usuario>\pbv-poc\mi-modelo
# c) con pruebas DAX de solo lectura sobre la instancia que tiene el modelo ORIGEN
python scripts\run_pipeline.py --pbip ... --out ... --dax-server localhost:55077 --dax-database <guid> --dax-sample 25
```
Datos del servidor/base de datos: `python -c "import sys;sys.path.insert(0,'scripts');from pbv import common;print(common.desktop_instances())"`.

## Con un modelo publicado en un área de trabajo (solo lectura)
Lee la definición del modelo desde el servicio y sigue la tubería normal. Necesita **Azure CLI** con una sesión iniciada en el tenant donde está el modelo.
```powershell
az login --tenant <dominio-o-guid-del-tenant>
python scripts\\run_pipeline.py --workspace "<nombre-del-area>" --model "<nombre-del-modelo>" `
       --tenant <dominio-o-guid-del-tenant> --out C:\\Users\\<usuario>\\pbv-poc\\mi-modelo
```
- Acepta nombres o GUID. Si dos áreas o dos modelos comparten nombre, para y pide el GUID.
- Tras un proxy corporativo que inspecciona TLS, añade `--ca-bundle <fichero.pem>`. **La verificación TLS nunca se desactiva.**
- Si `az` no está en el PATH: `--az <ruta>`.
- Solo se hacen peticiones de lectura (ver `SECURITY.md`). La definición descargada puede incluir nombres de servidores de datos: **no la publique**.

**Qué ocurre según tus permisos** (se sondea, no se supone por el rol):

| Resultado del sondeo | Significado | Qué hace la tubería |
|---|---|---|
| `full` | `getDefinition` devolvió la definición: hay fórmulas DAX | continúa con las 5 etapas |
| `no-formulas` | el modelo es visible pero su definición está denegada | **se detiene** con un mensaje; no genera un informe de solo nombres y valores (aún no implementado) |
| `blocked` | área o modelo no encontrados, o servicio inalcanzable | se detiene con el motivo |

Códigos de salida: `0` correcto, `2` bloqueado, `4` sin fórmulas.

> **Nota sobre los permisos.** La documentación de Microsoft indica que `getDefinition` exige lectura y escritura sobre el modelo, y que `INFO.VIEW.MEASURES()` solo muestra la fórmula con permiso de escritura. En las pruebas, `getDefinition` funcionó con un usuario cuyo rol exacto no pudo consultarse, mientras que la consulta DAX devolvía las medidas sin la columna de fórmula. Por eso la herramienta **prueba** el acceso en lugar de deducirlo del rol. En el servicio, además, la fórmula llegó vacía incluso con la cuenta propietaria; desde la v0.3.3 el informe guarda una copia de la fórmula como respaldo (ver `limitations.md`, límite 16).

## Después de generar (pasos manuales — ver `limitations.md`)
> Si no tienes permisos en el origen de datos, la actualización quedará «evaluando» y los valores saldrán vacíos. Puedes validar igualmente que el selector cambia nombre y **fórmula DAX**.
1. Abra `<salida>\<nombre>.pbip` con doble clic y compruebe que el modelo carga (**M1**).
2. Elija una métrica en el segmentador: debe cambiar valor, nombre, fórmula y desglose (**M2**).
3. Para ejecutar el tester contra el modelo generado: `python scripts\validate_project.py --project <salida> --catalog <catalogo> --dax-server localhost:<puerto> --dax-database <guid> --dax-target generated`.

## Usar con un asistente de IA (agente + skills)
El repositorio contiene las instrucciones del orquestador (`AGENTS.md`, que varios asistentes de código leen como contexto del proyecto) y las 5 skills en
`.agents/skills/<nombre>/SKILL.md` (formato `SKILL.md` con frontmatter `name`/`description`; Codex documenta esa ruta para skills de repositorio).
Abra el asistente **con este repositorio como directorio de trabajo** y pida: «genera un informe de validación de métricas para este modelo».

- No se incluye una definición de «agente» propia de ninguna herramienta, porque cada una usa su formato y su carpeta. Si su asistente las admite, cree el agente
  con el contenido de `AGENTS.md` y apunte a estas skills; si no, basta con que lea `AGENTS.md` y ejecute los scripts de `scripts/` (ver arriba).
- Verificado con un único asistente corporativo interno. **No se ha probado con Codex ni con Claude Code**; las rutas se han contrastado solo con su documentación.
- Sin dar confianza al proyecto, muchos asistentes no cargan las skills ni los ficheros de contexto del repositorio.

## Configuración (`--config`)
```json
{ "includeHidden": true, "excludeNamesRegex": ["^Detalle "], "excludeFolders": ["Auxiliares"],
  "includeHiddenColumns": true, "fieldOverrides": {"Mi medida": [["Tabla", "Columna"]]},
  "tableNames": {"selector": "Métricas", "metricFields": "Campos Métrica", "modelFields": "Campos Modelo",
                 "dictionary": "Diccionario Campos", "host": "Validación"} }
```

## Tests
`python -m unittest discover -s tests -v` (la prueba de generación de informe requiere el CLI de authoring; se omite si falta).

## Antes de publicar el repositorio
```powershell
python scripts/audit_publish.py --denylist work/denylist.txt
```
Lista los ficheros que contendría un repositorio Git (aplicando `.gitignore`) y busca rutas de usuario, carpetas de nube sincronizadas, nombres de servidor SQL, correos,
GUID no sintéticos y los términos de **su** lista (`work/denylist.txt`, que nunca se versiona: nombra términos corporativos). Debe terminar con 0 hallazgos.
Lo que no detecta: términos que no estén en su lista, datos dentro de imágenes y el historial de Git si ya existiera.
Los detalles con nombres reales van en `docs/internal/` (ignorado por Git).
