# Arquitectura y contratos

Los diagramas incluyen diseño futuro. Las ramas marcadas como pendientes no intervienen en la terminal actual.

## Arquitectura general

```mermaid
flowchart LR
 U[Persona] --> CLI[Terminal]
 U -.-> V[Voz completa pendiente]
 V -.-> CLI
 CLI --> R[Control de turno]
 R --> M[(SQLite)]
 R --> E[Engine]
 P[Perfil TOML] --> E
 E --> O[Ollama o llama.cpp]
 R -.-> S[Skills pendientes]
 D[Datos sintéticos] --> L[Laboratorio]
 L --> C[Core]
 C --> T[Evaluación]
 T -.-> A[Revisión humana]
```

## Flujo de información

```mermaid
flowchart TD
 I[Texto] --> Q{Orden explícita}
 Q -->|Memoria| SQL[Consultar o cambiar ficha]
 SQL --> CHECK[Verificar y confirmar transacción]
 CHECK --> OUT[Mostrar respuesta]
 Q -->|Charla| H[Perfil y últimos cuatro intercambios]
 H --> GEN[Motor local]
 GEN --> OUT
 OUT --> TIME[Latencia sin contenido]
 OUT -.-> AUDIO[Piper opcional]
```

`turn(db, engine, system, history, text)` devuelve texto. `handle` devuelve texto o None. `Engine.reply(messages)` acepta una lista de roles y contenido, devuelve una cadena o comunica error. No se interpreta la salida como órdenes. El servidor local debe ser de confianza y funcionar offline. Ollama recibe keep_alive=0, que puede causar arranques fríos en cada turno. llama.cpp requiere administrar su proceso aparte. Si el motor falla, la terminal conserva las operaciones de memoria.

## Núcleo neuronal

```mermaid
flowchart LR
 X[Índices] --> W[Embedding]
 W --> H[Estado]
 H --> N[RMSNorm]
 N --> Q[Q y K con RoPE más V]
 Q --> A[Atención causal]
 A --> R[Suma]
 H --> R
 R --> F[RMSNorm y SwiGLU]
 F --> Y[Suma]
 R --> Y
 Y --> Z[Siguiente bloque o salida]
```

## Procesamiento recurrente

```mermaid
flowchart LR
 I[Estado inicial] --> B[Pila de L bloques distintos]
 B --> K{Pasadas completas}
 K -->|Faltan| B
 K -->|K alcanzado| N[RMSNorm final]
 N --> P[Proyección ligada]
```

`Nano.forward(ids, passes)` acepta índices enteros B×T y devuelve logits B×T×V. El estado es local al cálculo. No hay caché persistente entre turnos. Probar causalidad perturbando el futuro y comprobar gradientes finitos. Un clasificador posterior podrá proponer intenciones, siempre sujetas a validación determinista.

## Voz e integración futura

```mermaid
flowchart LR
 Hot[Atajo] --> Mic[Micrófono]
 Mic --> AEC[Cancelación de eco]
 AEC --> VAD[Voz y fin de turno]
 VAD --> ASR[ASR local]
 ASR --> Chat[Turno]
 Chat --> Sent[Frases en flujo]
 Sent --> Piper[Piper]
 Piper --> Play[PipeWire]
 Play -->|Referencia| AEC
```

```mermaid
sequenceDiagram
 participant V as Detector
 participant T as Turno
 participant M as Motor
 participant A as Audio
 V->>T: Nueva voz confirmada
 T->>A: Detener y purgar cola
 T->>M: Cancelar generación
 T->>T: Cambiar identificador
 M-->>T: Fragmento anterior
 T->>T: Descartar fragmento tardío
```

```mermaid
flowchart LR
 Iris[Iris tras auditoría] -.-> Adapter[Adaptador de eventos]
 Adapter -.-> Turn[Texto e identificador de turno]
 Turn -.-> Nexa[Control NEXA]
 Nexa -.-> Speech[Frases cancelables]
 Speech -.-> Adapter
```

La terminal conserva la salida opcional mediante WAV temporal. El modo de llamada implementa captura continua y cancelación por tarea, descritas en VOICE.md. El atajo sigue pendiente. Comparar CPU INT8 con otras opciones en RESEARCH. Validar 20 turnos separando frío y caliente, mediana caliente ≤2 s hasta primer audio y p95 informado. Diez interrupciones con al menos nueve cortes ≤0,5 s y diez pausas con máximo un falso corte. Probar diez minutos sin red y auditar recursos al cerrar. Sin integrar código de Iris hasta verificar sus interfaces.

## Skills pendientes

Cada habilidad declarará nombre, esquema de argumentos, permisos y plazo. El mediador rechazará permisos ausentes y argumentos extra, pedirá confirmación para acciones sensibles y aislará el proceso con acceso mínimo. Registrar identificador, duración y resultado sin contenido sensible. Probar denegación, timeout e intentos de pasar texto como comando. Evitar un intérprete de órdenes libre.
