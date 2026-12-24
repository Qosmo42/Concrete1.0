# Llamada de voz local

Desde la raíz de nexa, con uv, curl y PipeWire disponibles, prepara la voz una vez con conexión. El instalador crea .voice con Python 3.12, instala el grupo voice y obtiene Whisper base multilingüe y la voz [Daniela de Piper](https://huggingface.co/rhasspy/piper-voices/tree/main/es/es_AR/daniela/high). Es una voz argentina provisional. Para otras voces usa --piper con la ruta del ONNX y su archivo .onnx.json al lado. Puedes elegir un directorio CTranslate2 local con --whisper.

```bash
./scripts/voz instalar
ollama list
./scripts/voz
```

Se requiere Ollama activo y un modelo de conversación ya instalado. Selección automática en orden qwen3.5:2b, granite4.1:3b, qwen3.5:4b. Para otra etiqueta local usa --model. Con llama-server en 127.0.0.1 puerto 8080 usa --llama. El instalador no descarga un modelo de conversación. Una vez preparados los modelos, el cliente usa loopback y reconocimiento offline.

## Uso

Espera el aviso del micrófono, habla y deja una pausa. No necesitas presionar teclas entre turnos. Habla encima de NEXA para cortar una frase. «Silencio» cancela la respuesta y mantiene la sesión. «Terminar llamada», «cuelga» o Ctrl+C cierran. No hay palabra de activación. Cualquier voz cercana puede activar órdenes explícitas de memoria, incluido el borrado. Usa un lugar privado y datos ficticios al calibrar.

```bash
./scripts/voz --auriculares --pausa-ms 850
```

Con auriculares se omite la cancelación de eco. Con altavoces se crea una pareja de nodos temporales mediante [PipeWire y WebRTC](https://docs.pipewire.org/page_module_echo_cancel.html). Si no aparecen, se aborta para evitar realimentación. Comprueba wpctl status, pw-cli y pw-dump. Sin cambios en la configuración global. La pausa predeterminada es 600 ms, configurable entre 300 y 2000. Aumentarla reduce cortes en pausas naturales.

## Flujo y límites

PCM mono de 16 kHz en bloques de 20 ms. WebRTC VAD y un umbral de energía requieren seis bloques positivos seguidos. Se conservan hasta 300 ms previos en RAM. Un turno continuo de 30 s se segmenta y puede ser interrumpido por el siguiente. [Faster-Whisper](https://github.com/SYSTRAN/faster-whisper) transcribe en CPU INT8 al final del turno. El micrófono sigue capturando. El servidor envía fragmentos, [Piper](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/API_PYTHON.md) sintetiza en CPU y pw-play reproduce por frase. Un corte cancela el grupo de tareas y el HTTP. Una operación nativa en un hilo puede terminar después, pero su audio se descarta. Los cambios de memoria ya confirmados permanecen.

No se crean WAV ni registros de transcripciones en modo llamada. La charla reciente se conserva en RAM. Revisar por separado el registro del servidor local. Ollama recibe keep_alive de dos minutos y una solicitud de liberación al cerrar. El servidor llama.cpp se administra aparte.

El contador envío_audio_ms comienza tras detectar el final del turno y termina antes de escribir PCM. Excluye pausa de detección y demora física del altavoz. No es la latencia de extremo a extremo. Para verificar la experiencia real usar las pruebas de 20 turnos, 10 interrupciones y 10 pausas de ARCHITECTURE.md.

## Perfil latinoamericano alternativo

El instalador opcional `./scripts/voz neutra` añade kokoro-onnx y descarga [Kokoro INT8 y los estilos de voz](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1) en models. Usa [ef_dora](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md), español latinoamericano es-419 y PCM a 24 kHz. Solo tras una síntesis de prueba activa el indicador models/.dora. Para forzar Daniela, usa --piper models/es_AR-daniela-high.onnx. Para volver de forma permanente a Piper retira únicamente el indicador models/.dora. La neutralidad del acento se debe evaluar escuchando ambas voces. Daniela ya usa es-419, pero su timbre y su prosodia proceden del modelo argentino.
