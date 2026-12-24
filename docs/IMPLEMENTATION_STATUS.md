# Estado · primera ejecución del 20 de diciembre de 2026

## Entorno observado

Leído íntegramente NEXA-v0.1.pdf, páginas 1–8. Omarchy 4.6.1, kernel 7.3.10-1-omarchy, ASUS TUF F16 FX607VJ, Core 5 210H de 8 núcleos y 12 hilos, 15 GiB visibles. PCI identifica RTX 3050 Laptop 6 GB. nvidia-smi no comunica con el controlador y no hay dispositivos /dev/nvidia visibles. VRAM efectiva, CUDA y BF16 sin verificar. wpctl y pw-play presentes, conexión PipeWire denegada. Sin prueba de sesión gráfica ni micrófono.

Python predeterminado 3.15.3, entorno uv 0.13.12 creado con /usr/bin/python 3.14.10 y SQLite 3.54.1. PyPI sin resolución DNS desde shell. Instalación offline de pytest y Ruff fallida por caché ausente. Sin torch, Piper, Ollama en PATH ni inventario accesible en localhost:11434. La solicitud real desde Python devolvió operación no permitida. No es posible confirmar modelos instalados en el anfitrión. Sin descargas de modelos.

## Iris

El repositorio de Iris no existe en el entorno visible. Sin acceso a git, assistant.py, voice/listener.py, voice/barge_in.py, tts/audio.py, tts/piper_engine.py, MEMORY.md, TECH_DEBT.md o structure.md. Ningún cambio ni repetición de benchmarks. Los posibles adaptadores de audio, VAD y cancelación proceden de la descripción del proyecto y requieren auditoría. No hay conclusiones verificadas sobre errores o rendimiento de Iris.

## Implementado y verificado

Terminal y perfil TOML, fichas SQLite, conflictos, exportación e importación transaccional, tiempos de texto por stderr. Pruebas unittest en Python 3.14.10 con 8 aprobadas y 1 omitida por falta de torch. Incluyen 10 ciclos en 50 procesos y pruebas con dobles de motor, comandos de audio y redirección. compileall correcto.

## Experimental verificado

Atención posicional de 75 parámetros, dos fases, 12 condiciones y réplica de exactitudes. Ver [resultados](EXPERIMENTS.md) y [registro](../benchmarks/tiny.jsonl).

## Implementado sin verificación física

Adaptadores Ollama y llama.cpp, salida opcional Piper y pw-play. Nano, Mini y entrenamiento causal solo comprobados sintácticamente. Sin medición GPU, prueba de charla libre real ni audio reproducido. Sin ejecución de pytest o Ruff. Mermaid sin renderizado visual.

## Diseñado o pendiente

Los 13 diagramas describen también componentes futuros. Quedan ASR, VAD, interrupción, eco, streaming, integración Iris, memoria episódica y procedimental, preferencias automáticas, vectores, experiencias verificadas, entrenamiento de lenguaje, evaluador aislado, Meta, Skills y restauración de modelos. No hay modelo conversacional propio entrenado.

## Actualización posterior · llamada de voz

Implementados captura continua, detección de voz, ASR por turno, streaming de texto, síntesis anticipada por frases, interrupción, eco temporal y cierre por voz en [VOICE.md](VOICE.md). Sustituye el estado inicial de voz anterior. Pruebas sintéticas de pausas, corte de HTTP y reproducción, memoria, órdenes de cierre, flujos y limpieza de procesos. 15 pruebas aprobadas y 1 omitida por falta de torch. Bash y sintaxis Python comprobados.

Pendiente validar en el equipo la instalación, timbre, reconocimiento, cancelación acústica, audio físico, latencia y servidores reales. La sesión no conecta a PipeWire, no resuelve PyPI y carece de modelos locales visibles. La resolución offline del grupo voice falla por falta de faster-whisper en caché. No se descargaron modelos ni se modificó el sistema.

El servidor del usuario devolvió una lista de modelos vacía. Se unificó la selección de etiqueta y se agregó una indicación de descarga manual. 17 pruebas aprobadas y una omitida. El entorno de voz y los archivos de Daniela y Whisper ya son visibles. El acceso al socket de Ollama sigue bloqueado desde el agente.

## Herramientas y español latinoamericano

El usuario confirmó que la llamada original funciona. Consultas reales de batería, memoria y disco verificadas. Se probó cancelar la apertura de terminal. Permisos, caducidad, confirmación, lanzadores, volumen y selección de voz probados con dobles sin modificar el escritorio. 23 pruebas aprobadas y 1 omitida por falta de PyTorch. Síntesis de Daniela verificada a 22050 Hz en memoria. El instalador de Dora no pudo resolver PyPI en esta sesión. Pendiente verificar la instalación, escuchar el acento y probar las acciones de escritorio en la sesión gráfica real.

## Clasificador local de intenciones v1

Entrenado en CPU con NumPy, reproducido y conectado a voz y terminal. Se añadieron --solo-herramientas y evaluación independiente sin ejecutar acciones. Integrado 68/75 en texto y 12/20 en la prueba de audio sintético del modo dedicado. Fallos y metodología en [INTENCIONES.md](INTENCIONES.md). 30 pruebas aprobadas y una omitida por falta de PyTorch. Verificado el uso real de consultas desde terminal sin Ollama, la cancelación y la generación y transcripción sintética con Daniela y Whisper. Pendientes micrófono, generalización a habla espontánea y entrenamiento de Nano.

## Aprendizaje incremental de escritorio · 20 de diciembre de 2026

Implementados entrenamiento de candidatas en RAM, 42 controles, confirmaciones, persistencia SQLite, ejecución con permisos y recuperación de la versión anterior. Verificados terminal en cuatro procesos independientes con base temporal, llamada con transcripciones simuladas y regresión sintética con y sin repaso. 40 pruebas aprobadas y 1 omitida por falta de PyTorch. Ninguna aplicación abierta en las pruebas. Sin cambios en los pesos de v1 ni en las intenciones personales. El reconocimiento acústico de autorizaciones continúa siendo limitado. Ver [resultados](LEARNING.md).

## Distribución

El inicio rápido usa la terminal sin servicios externos. Los resultados de audio incluidos proceden de frases sintéticas. Los modelos de reconocimiento, síntesis y conversación se obtienen por separado.
