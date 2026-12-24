# AGENTS.md

NEXA es un asistente local en español y un laboratorio de aprendizaje incremental. Mantén separadas la conversación, la memoria personal y la investigación neuronal.

## Stack y estructura

- Python 3.11 o posterior, uv, SQLite y unittest. La terminal básica usa la biblioteca estándar.
- `src/nexa/` contiene el controlador, el diálogo, la voz, las herramientas y los clasificadores.
- `configs/` define personalidad y permisos. Las acciones deben pasar por el controlador, con argumentos validados y confirmación cuando corresponda.
- `experiments/`, `datasets/` y `benchmarks/` contienen experimentos, ejemplos sintéticos y resultados reproducibles. NumPy sirve para entrenamiento de intenciones. PyTorch es opcional para Nano.
- Consulta `README.md` y `docs/IMPLEMENTATION_STATUS.md` antes de cambiar el proyecto.

## Convenciones de commits

Utiliza Conventional Commits con la forma `<tipo>(<alcance>): <descripción breve en minúsculas>`. Escribe en español, en infinitivo y sin punto final. Elige un alcance concreto del proyecto.

- `feat` para capacidades nuevas, `fix` para errores, `refactor` para reorganización sin cambio de comportamiento, `perf` para mejoras medidas, `docs` para documentación y `chore` para mantenimiento.
- Agrupa cada cambio funcional con sus pruebas. Separa cambios independientes. Cuando haga falta, deja una línea en blanco y explica la motivación, el comportamiento y las limitaciones.
- Ejemplos válidos son `feat(voz): permitir interrupciones durante la reproducción` y `fix(memoria): evitar duplicados al corregir una ficha`.
- Revisa `git status --short`, `git diff --cached` y `git diff --cached --check`. Incluye solo archivos de la tarea. No hagas commits, push ni despliegues sin autorización.

## Verificación

Explica brevemente la lógica antes de programar. Ejecuta las pruebas correspondientes antes de cada commit. Si fallan, corrige la causa y vuelve a ejecutarlas. Conserva las pruebas y comunica cualquier omisión.

```bash
source .envrc.example
.venv/bin/python -m unittest discover -s tests -v
```

Para cambios de aprendizaje ejecuta también `.venv/bin/python experiments/incremental.py`. Comprueba que el conjunto final permanezca fuera del entrenamiento. Para cambios de voz distingue pruebas simuladas, síntesis local y pruebas físicas.

## Privacidad y trazabilidad

- Documenta en español. Registra decisiones en `docs/DECISIONS.md` y mantén actualizado `docs/IMPLEMENTATION_STATUS.md`. Distingue hipótesis, fallos y resultados medidos.
- No publiques secretos, transcripciones privadas, audio personal, bases de datos, adaptadores personales, entornos ni modelos descargados. Revisa los datos sintéticos antes de incluirlos.
- No uses conversaciones para entrenamiento sin permiso explícito. Evalúa candidatas por separado y preserva la recuperación.
- No modifiques Iris ni configuraciones globales. Evita cargas de GPU simultáneas, entrenamientos prolongados y descargas masivas sin autorización.
