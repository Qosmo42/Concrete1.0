# Intenciones v1 · 20 de diciembre de 2026

La red pequeña propone una de diez etiquetas a partir de una frase en español. El noveno tipo de herramienta ajusta el volumen. Las demás consultan hora, batería, RAM, disco y volumen, o solicitan abrir navegador, archivos y terminal. La décima etiqueta es charla. No se han entrenado el vocabulario generativo ni las capas de Nano. Las reglas anteriores ya permitían acciones literales sin recurrir al modelo conversacional.

## Diseño y límites

[Deep Unordered Composition](https://aclanthology.org/P15-1162/) y [Bag of Tricks](https://arxiv.org/abs/1607.01759) motivan una referencia ligera con representaciones de palabras agregadas. Aquí usamos 167 vectores de dimensión 24 aprendidos desde cero, una transformación residual compartida y una proyección de salida. Con n palabras conocidas,

$$h_0=\frac{\sum_i E[w_i]}{\sqrt{n}},\qquad h_{j+1}=h_j+\tanh(h_jW+b),\quad j=0,1.$$

$$p=\mathrm{softmax}(h_2 U+c).$$

Son 167×24 + 24² + 24 + 24×10 + 10 = 4 858 parámetros. Los pesos y el vocabulario están en src/nexa/intenciones-v1.json (52 550 bytes). NumPy entrena con entropía cruzada, derivación manual y 100 pasos Adam a 0,015 con lote completo. Inferencia en Python estándar. El orden de palabras se pierde en la red. Un softmax alto puede ser incorrecto y no es una probabilidad calibrada de autorización.

~~~mermaid
flowchart TD
 I[Texto de usuario o Whisper] --> R{Regla exacta}
 R -->|Sí| P[Permisos y argumentos]
 R -->|No| C[Clasificador y validación de vocabulario y objetivo]
 C -->|Propuesta válida| P
 C -->|Abstención| M[Memoria o conversación según modo]
 P -->|Consulta permitida| L[Lectura local]
 P -->|Acción permitida| A[Confirmación literal en 20 segundos]
 A --> V[Revisar permiso y ejecutar acción fija]
~~~

El clasificador solo amplía órdenes de escritorio. Las frases desconocidas, objetivos múltiples, negaciones, palabras fuera del vocabulario o puntuaciones insuficientes se descartan en la ruta neuronal. La validación exige un objetivo compatible con la etiqueta. El porcentaje se extrae por código y se limita a 1–100. Solo el controlador reconoce confirmaciones. Los permisos se cargan al iniciar. Ninguna salida generada se envía al selector. La voz no autentica identidad. Una mala transcripción puede omitir una negación. Revisa el resultado antes de confirmar.

## Experimento de texto

180 ejemplos de entrenamiento, 42 de desarrollo y 75 de prueba escritos para el experimento. Sin conversaciones, audio privado ni datos de SQLite. No hay duplicados normalizados. Hay vocabulario y construcciones parecidas entre particiones. La prueba mide paráfrasis limitadas y no es una muestra de hablantes reales. Se eligió entre semillas 11, 23, 47 y umbrales 0,80, 0,90, 0,95 y 0,99 minimizando primero selecciones incorrectas, luego omisiones y prefiriendo el umbral mayor en empates. Semilla 47 y umbral 0,99 lograron 41/42 en desarrollo. Una segunda ejecución en el mismo entorno produjo un archivo idéntico.

| Método | Aciertos de 75 | Selecciones incorrectas | Omisiones |
|---|---:|---:|---:|
| Reglas previas y rango de volumen | 38 | 0 | 37 |
| Red sola, solo etiqueta | 55 | 20 | 0 |
| Red con validación | 68 | 0 | 7 |
| Reglas y red con validación | 68 | 0 | 7 |

El integrado identificó 38 de 45 solicitudes y rechazó las 30 negativas. La métrica exige el porcentaje exacto salvo en la fila de la red sola. La prueba del integrado mide la selección antes de permisos y confirmaciones. Mediana 6,5 µs y p95 80,16 µs de enrutamiento en una corrida local sin normalización inicial, carga, ASR, TTS ni ejecución. El corpus es pequeño. No atribuir la mejora completa a la red porque también se añadieron validadores léxicos. Las siete omisiones, entre ellas «me das la hora», constan en benchmarks/intenciones-v1.json. Reservar ejemplos nuevos para futuras decisiones.

## Audio sintético

Daniela sintetiza en RAM, se remuestrea a 16 kHz y Whisper base transcribe en CPU. No se activan dispositivos ni se ejecutan acciones. Entre ocho ejemplos de desarrollo, la modalidad original acertó 4 y la modalidad de herramientas 5. Se probó en doce ejemplos adicionales con 6 y 7 aciertos respectivamente. Estos últimos son una comparación acústica, con frases que pueden aparecer en los datos de texto. Ambos grupos suman 10/20 frente a 12/20. En el modo de herramientas se reconocieron 7 de 15 solicitudes y se rechazaron los 5 controles de charla. Los ocho fallos fueron omisiones. «Lanza una terminal» se transcribió «Lans sona terminal». Esta evaluación no incluye el micrófono, el eco ni las pausas reales. El modo de herramientas usa vocabulario de escritorio y tres hipótesis de búsqueda, con posible coste de latencia. Se conserva el reconocimiento habitual para conversación libre.

## Reproducción desde la raíz

~~~bash
source .envrc.example
.venv/bin/python -m unittest discover -s tests -v
.venv/bin/python experiments/evaluate_intents.py
.venv/bin/python -m nexa --solo-herramientas
./scripts/voz --solo-herramientas
# El entrenamiento exige NumPy del entorno de voz y una ruta nueva
.voice/bin/python experiments/train_intents.py /tmp/candidata-nexa-v2.json
.venv/bin/python experiments/evaluate_intents.py /tmp/candidata-nexa-v2.json
HF_HUB_OFFLINE=1 OMP_NUM_THREADS=2 .voice/bin/python experiments/audio_intents.py --solo-herramientas --extra
~~~

Quita --extra para el grupo inicial y --solo-herramientas para el control de audio. El entrenamiento abre el destino en modo exclusivo. No activa ni sobreescribe pesos. El modo sin servidor conserva las órdenes de memoria y el perfil de permisos. Sin servidor no se genera conversación libre.
