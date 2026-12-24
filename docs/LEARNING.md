# Aprendizaje y consolidación

```mermaid
flowchart LR
 A[Copia] --> Train[Actualizar pesos]
 Train --> E[Evaluar ambas órdenes]
 E --> B[Inversión]
 R[Repaso opcional] --> B
 B --> Train2[Segundo entrenamiento]
 Train2 --> Ret[Comparar retención e inversión]
```

```mermaid
flowchart TD
 U[Corrección] --> C{Permiso para entrenar}
 C -->|No| X[Excluir de datos]
 C -->|Sí| V[Verificador o revisión humana]
 V --> Q{Evidencia suficiente}
 Q -->|No| X
 Q -->|Sí| D[Eliminar duplicados y separar familias]
 D --> S[Versionar conjunto y procedencia]
 S --> A[Entrenar copia aislada]
```

El contexto adapta una respuesta durante la sesión. Una ficha persiste sin cambiar la red. SGD modifica parámetros. Una habilidad exige éxito repetible y generalizar exige éxito fuera del entrenamiento. Por ejemplo, consultar Kipu después de reiniciar prueba persistencia, mientras clasificar una paráfrasis inédita prueba transferencia a esa formulación.

El segundo diagrama describe la futura consolidación general. El flujo acotado de escritorio se detalla debajo. Exigir autorización independiente del permiso para recordar, procedencia revocable y pruebas externas. Comparar repaso, EWC y adaptadores con datos equivalentes. Evaluar retención por tarea. Una respuesta autogenerada nunca valida por sí misma una etiqueta.

## Enseñanza de intenciones de escritorio · primera versión

En la raíz de nexa, inicia la terminal sin modelo conversacional.

~~~bash
PYTHONPATH=src .venv/bin/python -m nexa --solo-herramientas
~~~

Escribe cada línea en un turno distinto. Comprueba que las aplicaciones y la frase que NEXA repite sean correctas antes de autorizar.

~~~text
Aprende que abre mi entorno de trabajo significa abrir la terminal y el navegador
Autorizo entrenar
Activar intención
Mis intenciones
¿Puedes abrir mi entorno de trabajo?
Cancelar
~~~

Para abrir las aplicaciones responde «confirmo» en vez de «cancelar». Para quitar la última intención usa «deshacer aprendizaje» y luego «confirmo deshacer». Se puede repetir en orden inverso de activación. La llamada lee la misma base si usas la misma ruta de --db. Si la llamada ya estaba iniciada con código antiguo, reiníciala.

~~~mermaid
flowchart TD
 P[Petición directa] --> F[Validar frase y aplicaciones]
 F --> C{Autorizo entrenar}
 C -->|Sí| B[Candidata en RAM]
 B --> R[Controles y retención]
 R -->|Fallo| X[Descartar]
 C -->|No| X
 R -->|Pasa| A{Activar intención}
 A -->|No| X
 A -->|Sí| S[(SQLite local)]
 S --> I[Propuesta al reconocer la frase]
 I --> V{Permisos y confirmación}
 V -->|Sí| E[Lanzadores fijos de Omarchy]
 S --> U[Deshacer última activación]
~~~

### Alcance y privacidad

Se aceptan de dos a seis palabras de contenido, hasta diez palabras en la frase original, y un máximo de 32 intenciones. Los únicos destinos son terminal, archivos y navegador, sin argumentos ni repeticiones. La confirmación para entrenar y activar dura 60 segundos en cada paso. Una respuesta distinta cancela la solicitud pendiente. Las aplicaciones se confirman aparte durante 20 segundos y se despachan en orden. Si una falla, se detiene la secuencia. Las aplicaciones ya lanzadas no se cierran.

La frase normalizada y su asociación permanecen en RAM hasta la activación. El entrenamiento usa únicamente esa frase autorizada y ejemplos sintéticos. SQLite almacena en skills_v1 la frase, pesos, sesgo, acciones, fecha e identificador de activación. La exportación de recuerdos no incluye esta tabla. Al deshacer se elimina la fila y se mantienen los modelos precedentes. No hay historial de contenido borrado. La confirmación de voz no autentica identidad. Una transcripción errónea podría enviarse como charla en el modo normal. Para enseñar usa preferentemente la terminal con --solo-herramientas.

### Método

Se congela el clasificador base y se añade una neurona logística por intención, implementada en Python estándar. Su puntuación es $p=1/(1+\exp(-(b+\sum_i w_i x_i)))$, donde $x_i$ indica presencia de una palabra de contenido. Se entrenan los pesos y sesgo desde cero mediante 400 pasos deterministas de descenso de gradiente, tasa 1,5, con entropía cruzada. Cada grupo tiene peso total uno. El ejemplo positivo es la frase autorizada. Los negativos incluyen variantes que omiten una palabra y el repaso de 180 frases sintéticas originales. Se agrupan vectores repetidos para ahorrar cómputo. Ninguna frase privada de una intención anterior se usa como dato de entrenamiento de otra.

La normalización descarta artículos y algunas palabras de cortesía y unifica seis formas verbales. Los términos adicionales desconocidos, las negaciones explícitas, los resultados múltiples y puntuaciones menores de 0,90 se rechazan. Las órdenes originales tienen prioridad. El orden de palabras no se modela. En este diseño el reconocimiento se parece a una coincidencia del conjunto de palabras. Una puntuación alta no acredita comprensión semántica. El modelo aprende la detección de la frase y el usuario define las acciones.

La evaluación de la candidata comprueba la frase y dos variantes simples, palabras omitidas, interferencia con intenciones anteriores y 42 controles de desarrollo. Se activa en una transacción únicamente si el conjunto de versiones no cambió. El evaluador externo de 75 frases solo se usa en el experimento sintético.

### Reproducción y resultados

~~~bash
source .envrc.example
.venv/bin/python experiments/incremental.py
.venv/bin/python -m unittest discover -s tests -v
HF_HUB_OFFLINE=1 OMP_NUM_THREADS=2 .voice/bin/python experiments/audio_learning.py
~~~

[Comparación con y sin repaso](../benchmarks/incremental.json). Tras tres etapas se conservaron 3/3 órdenes y 75/75 decisiones anteriores, incluidos los errores originales. Se reconocieron 6/9 variantes. Se omitieron las tres paráfrasis con vocabulario distinto. Ninguna de las nueve negativas activó una herramienta. Se añadieron once parámetros escalares entre las tres neuronas, además de los metadatos. No hubo ventaja de precisión del repaso frente al control. Los pesos congelados y las restricciones léxicas limitan la interferencia. Las pruebas no demuestran aprendizaje de sinónimos.

[Ensayo con Daniela y Whisper](../benchmarks/aprendizaje-audio.jsonl). Se generaron ocho muestras en RAM sin micrófono. Solo dos transcripciones normalizadas coincidieron literalmente. Ninguna de las cinco órdenes del flujo principal fue exacta. Una prueba exploratoria con más vocabulario y búsqueda ampliada tampoco reconoció de forma fiable el permiso de entrenamiento. Se conservó la confirmación exacta. Falta medir voces humanas y ruido real.
