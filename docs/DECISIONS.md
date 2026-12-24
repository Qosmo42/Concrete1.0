# Decisiones · 20 de diciembre de 2026

1. Carpeta nexa independiente. Sin inicializar Git ni tocar Iris. Base Python 3.14 del sistema con uv offline por ausencia de caché y red. unittest ejecuta pruebas compatibles con pytest. No existe bloqueo de versiones de extras todavía.
2. Memoria por reglas y clave única para verificar el ciclo de Kipu incluso sin modelo. Consultas directas para reducir exposición. La corrección ambigua exige clave. No se guardan inferencias ni se alimenta el entrenamiento.
3. Dos adaptadores HTTP sin frameworks. Descarga solicitada a Ollama por turno para evitar residencia. Revisar latencia de arranque antes de adoptar una sesión persistente.
4. Nano sigue las seis capas distintas del PDF. K recorre toda la pila. g=1 y normalización previa como control. No se reivindica novedad. Se difieren memoria neuronal, adaptadores y parada aprendida hasta comparar A/B.
5. Ante ausencia de PyTorch, añadir un control de atención posicional diferenciable en Python. Sus resultados no sustituyen la referencia causal. Mantener los fallos sin repaso.
6. Sin crear directorios de habilidades, versiones o datasets hasta que exista contenido real. No se distribuyen modelos ni audios.

## Modo de llamada

Entorno separado de voz en Python 3.12 para mantener la terminal sin dependencias. Voz provisional Daniela y Whisper base en CPU. Captura continua con VAD local y transcripción por turno para limitar cómputo. Cancelación estructurada por tarea con historial únicamente de respuestas terminadas. Eco temporal con PipeWire sin cambiar el escritorio. Los auriculares permiten prescindir del módulo. El ensayo de asyncio inicialmente se bloqueó porque la sandbox impide enviar señales por socketpair. Las pruebas usan espera acotada del selector únicamente si detectan esa restricción.

## Acceso al escritorio y voz

Las herramientas reciben únicamente la petición directa y validan frases completas. La política permite consultas y reserva las acciones de escritorio para una confirmación de un solo uso. Los ejecutables y argumentos se fijan en código, con límite de cuatro segundos. No se entrega una consola al modelo. La salida de las herramientas se responde localmente y no se incluye en el contexto de Qwen. Registro en stderr de nombre de herramienta, estado y duración. Una orden ya enviada al escritorio puede terminar aunque se interrumpa la voz. La confirmación reduce activaciones accidentales y no verifica identidad.

El perfil pide tuteo y evita regionalismos. Dora se instala por separado para conservar la voz funcional. El clasificador de órdenes es determinista. Nano aún requiere entrenamiento lingüístico, vocabulario y evaluación independiente antes de poder sustituir a Qwen.

## Intenciones v1

Activar la red residual como respaldo de las reglas en ambos canales. La red sola eligió una herramienta incorrecta en 20 de 75 pruebas. Mantener umbral, validación léxica, extracción de argumentos y confirmaciones independientes. La inferencia no exige NumPy ni PyTorch. Separar el arranque de herramientas del servidor generativo. Conservar en el modo normal el reconocimiento previo dado el tamaño limitado de la prueba sintética y el coste potencial de búsqueda ampliada.

## Aprendizaje incremental de escritorio

Congelar la base y añadir detectores logísticos independientes para conservar capacidades previas y poder retirar sus pesos individualmente. La enseñanza se limita a combinaciones de lanzadores permitidos. Separar autorización de entrenamiento, persistencia y ejecución. Validar con conjuntos sintéticos y sin ejecutar aplicaciones. Usar coincidencia estricta para los permisos, incluso ante transcripción imperfecta. El repaso modificó pesos sin mejorar la exactitud en el primer ensayo. No se promovió ningún modelo personal durante el desarrollo.

## Distribución del código

El repositorio incluye los pesos del clasificador v1 entrenados con datos sintéticos. Los modelos externos se instalan por separado. Los recuerdos, las intenciones personales y los entornos locales quedan fuera del historial.
