# NEXA

Asistente local en español para Linux y laboratorio de aprendizaje incremental. Puedes consultar el equipo, recordar datos y enseñar órdenes de escritorio sin un servidor de conversación. Para charlar libremente, conecta Ollama o llama.cpp. El núcleo neuronal Nano sigue en investigación.

## Inicio rápido

Necesitas Python 3.11 o posterior y Git. La terminal básica usa solo la biblioteca estándar. Para las herramientas del escritorio se necesitan Omarchy y PipeWire. La voz se instala por separado.

```bash
git clone https://github.com/kharoldcanova/nexa.git
cd nexa
python3 -m venv .venv
source .envrc.example
.venv/bin/python -m nexa --solo-herramientas
```

Prueba «¿Qué hora es?» o «Mis intenciones». En una terminal nueva, vuelve a ejecutar `source .envrc.example` desde la raíz del repositorio.

## Enseñar una intención

Ejecuta `PYTHONPATH=src .venv/bin/python -m nexa --solo-herramientas`. Escribe «Aprende que abre mi entorno de trabajo significa abrir la terminal y el navegador». Revisa la propuesta, responde «autorizo entrenar» y después «activar intención». La ejecución requiere una confirmación aparte. [Uso, controles, resultados y recuperación](docs/LEARNING.md).

## Intenciones locales sin Qwen

Usa `./scripts/voz --solo-herramientas` para voz o `PYTHONPATH=src .venv/bin/python -m nexa --solo-herramientas` para texto. Prueba «¿Cómo anda la batería?», «Consulta el almacenamiento disponible» o «Abre mis archivos» y después «cancelar». El modo habitual también usa la red local antes de enviar la charla a Qwen. [Método y resultados](docs/INTENCIONES.md).

## Llamada continua

Con uv y curl disponibles, ejecuta `./scripts/voz instalar` una vez y luego `./scripts/voz` con Ollama activo y un modelo local. Con audífonos usa `./scripts/voz --auriculares`. Di «terminar llamada» o pulsa Ctrl+C. [Guía de voz y privacidad](docs/VOICE.md).

## Prueba de memoria

Usa /salir para cerrar. Reinicia con `.venv/bin/python -m nexa --solo-herramientas` antes de cada consulta de esta prueba.

```text
Recuerda que estoy desarrollando una aplicación llamada Kipu.
/salir
```

```text
¿Cómo se llama la aplicación que estoy desarrollando?
Corrige ese recuerdo, ahora se llama Kipu Finance.
/ver app
Olvida el nombre de mi aplicación.
/salir
```

```text
¿Cómo se llama la aplicación que estoy desarrollando?
```

El reconocimiento de estas frases es literal con tolerancia limitada. Para otras fichas usa `/guardar proyecto Kipu`, `/preferencia estilo breve`, `/listar`, `/ver proyecto`, `/corregir proyecto Kipu Finance` y `/olvidar proyecto`. El archivo predeterminado es `~/.local/share/nexa/state.sqlite`. Puedes probar con `--db /tmp/nexa-demo.sqlite` usando solo datos ficticios. Las copias contienen datos legibles. Mantenerlas fuera del repositorio.

```bash
.venv/bin/python -m nexa --exportar "$HOME/nexa-copia.json"
.venv/bin/python -m nexa --db "$HOME/nexa-restaurada.sqlite" --importar "$HOME/nexa-copia.json"
```

## Charla abierta

Con Ollama ya activo consulta `ollama list` y elige una etiqueta instalada localmente. Ejemplo si aparece qwen3.5:2b. Como alternativa usa llama-server ya iniciado en 127.0.0.1 puerto 8080. Ejecuta una sola alternativa.

```bash
.venv/bin/python -m nexa --model qwen3.5:2b
.venv/bin/python -m nexa --llama
```

Escribe «Solo quiero contarte algo. Hoy volví a programar». Para cambiar el perfil edita [personality.toml](configs/personality.toml). La charla no recibe las fichas automáticamente. Los adaptadores llaman a loopback sin proxy y rechazan redirecciones. Asegúrate de que el servidor también sea local, sin reenvío ni guardado de conversaciones. Con Piper, una voz ya instalada con su configuración y PipeWire activo, añade `--piper /ruta/voz.onnx`. La salida lee respuestas completas.

## Laboratorio y pruebas

```bash
source .envrc.example
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python experiments/tiny.py
.venv/bin/python experiments/tiny.py --final
```

El primer ensayo usa desarrollo y el segundo reproduce la prueba archivada. Las siguientes órdenes requieren dependencias opcionales previamente disponibles o conexión para instalarlas. Instalar PyTorch por separado según plataforma y compatibilidad del controlador. Evitar descargas grandes durante el diagnóstico.

```bash
uv pip install pytest ruff
.venv/bin/python -m pytest
.venv/bin/ruff check src experiments tests
# Con PyTorch compatible ya instalado y sin otra carga de GPU
.venv/bin/python experiments/transformer.py --steps 2 --k 1
.venv/bin/python experiments/transformer.py --steps 2 --k 2 --replay
```

## Guía

[Estado](docs/IMPLEMENTATION_STATUS.md) · [Visión](docs/VISION.md) · [Fuentes](docs/RESEARCH.md) · [Arquitectura y voz](docs/ARCHITECTURE.md) · [Cálculos](docs/MATHEMATICS.md) · [Memoria](docs/MEMORY.md) · [Intenciones](docs/INTENCIONES.md) · [Aprendizaje](docs/LEARNING.md) · [Meta](docs/SELF_MODIFICATION.md) · [Personalidad](docs/PERSONALITY.md) · [Experimentos](docs/EXPERIMENTS.md) · [Decisiones](docs/DECISIONS.md) · [Próximos pasos](docs/ROADMAP.md).

## Herramientas del escritorio y voz alternativa

En llamada o terminal di «herramientas», «¿cuánta batería queda?», «¿cuánta RAM tengo?», «¿cuánto espacio libre queda en disco?», «¿qué hora es?» o «¿cuál es el volumen actual?». Prueba «abre el navegador», «abre archivos», «abre la terminal» o «pon el volumen al cuarenta por ciento». Revisa la acción y di «confirmo» en el turno siguiente dentro de 20 segundos, o «cancelar». Las consultas son directas. Puedes quitar permisos en [permisos.toml](configs/permisos.toml) y reiniciar. La voz no autentica a quien habla. Cualquier persona al alcance del micrófono puede confirmar. No habilites acciones en lugares compartidos.

Para instalar y activar Dora en una instalación de voz existente, ejecuta `./scripts/voz neutra` y después `./scripts/voz`. Para comparar con la voz anterior usa `./scripts/voz --piper models/es_AR-daniela-high.onnx`. [Detalles de voz](docs/VOICE.md).
