# Revisión de diseño · 20 de diciembre de 2026

Revisión dirigida, sin metaanálisis. Los enlaces identifican trabajos y tareas publicadas. Las columnas de coste y viabilidad son inferencias de diseño para 6 GB, sin mediciones CUDA. D indica ensayo diminuto con operaciones densas, K exige comprobar kernels o rendimiento, P se pospone por coste o control. T es longitud, d ancho, L bloques, K en fórmulas es número de pasadas, P en fórmulas es número de pesos. Se omiten constantes y el lote. Ningún resultado externo se transfiere directamente a la laptop.

## Arquitecturas

|Fuente y evidencia|Mecanismo y ventaja|Coste y viabilidad|Aplicación y riesgo|
|---|---|---|---|
|[Transformer](https://arxiv.org/abs/1706.03762), traducción|softmax(QKᵀ/√d)V conecta posiciones en paralelo|O(T²d+Td²) por capa, D|A causal para aislar el efecto de compartir. Memoria cuadrática en atención explícita|
|[Universal Transformer](https://arxiv.org/abs/1807.03819), tareas algorítmicas|h siguiente = F compartida(h, paso), profundidad reutilizable|K veces el bloque, D|B sin señal de paso inicialmente. Puede saturarse|
|[Recursivo y relajado](https://arxiv.org/abs/2410.20672), conversión de modelos de lenguaje|repite grupos de capas, luego permite Wᵢ=W+BᵢAᵢ para especializar|K ejecuciones, extra 2Kdr por matriz cuadrada de rango r, D|B y D. Comprimir pesos ya aprendidos difiere de inicializar al azar|
|[Mamba](https://arxiv.org/abs/2312.00752), lenguaje y genómica|s'=A(x)s+B(x)x, lectura selectiva. Estado compacto|barrido O(Tdn) con estado n por canal, más proyecciones, K|comparar si crece T. Coste de kernels puede dominar en T corto|
|[RWKV](https://arxiv.org/abs/2305.13048), lenguaje|promedio exponencial normalizado de valores ponderados por claves, estado reutilizable|mezcla temporal lineal en T más O(Td²), K|decodificación larga. Decaimiento puede perder detalles|
|[xLSTM](https://arxiv.org/abs/2405.04517), lenguaje y recuerdo|compuertas exponenciales estabilizadas, mLSTM acumula productos vkᵀ|estado O(dh²) por cabeza de ancho dh, K|comparar recuperación. Normalización y precisión delicadas|
|[Titans](https://arxiv.org/abs/2501.00663), contexto largo|memoria neuronal M actualizada con gradiente de sorpresa y olvido|gradientes en inferencia y copia de M, P|solo laboratorio sintético. Retirada de datos difícil|
|[Hopfield moderno](https://arxiv.org/abs/2008.02217), clasificación de conjuntos|X softmax(βXᵀq) recupera patrones almacenados|O(Nd) por consulta, D|C con N fichas. Mezcla asociaciones similares|
|[Liquid Time-constant](https://arxiv.org/abs/2006.04439), series temporales|dinámica continua con constante de tiempo dependiente del estado|S subpasos por muestra, O(STd²) denso, P|posible señal acústica. Error de integración y poca evidencia para diálogo|
|[MoE](https://arxiv.org/abs/1701.06538), traducción|suma ponderada de k expertos entre E, cómputo condicional|residen E redes, se ejecutan k más router, P|especialización futura. Desequilibrio y VRAM|
|[Jamba](https://arxiv.org/abs/2403.19887), lenguaje largo|intercala SSM, atención y expertos para acceso directo y estado|suma de costes, persiste término cuadrático, P|ablación híbrida tras validar B. Muchas variables cambian juntas|

[Implementación de Mamba](https://github.com/state-spaces/mamba) y [xLSTM](https://github.com/NX-AI/xlstm) como controles de dependencias y kernels. Primero medir una referencia densa reproducible. [RMSNorm](https://arxiv.org/abs/1910.07467) reduce el cálculo de normalización, [RoPE](https://arxiv.org/abs/2104.09864) codifica desplazamiento en el producto interno y [SwiGLU](https://arxiv.org/abs/2002.05202) introduce multiplicación condicionada. Comparar cada cambio por separado si hay inestabilidad.

## Aprendizaje

|Fuente y evidencia|Regla y beneficio|Coste y viabilidad|Uso y fallo posible|
|---|---|---|---|
|[Continuo](https://arxiv.org/abs/1802.07569), revisión de tareas sucesivas|matriz Rᵢⱼ tras aprender i y probar j, separa retención y transferencia|O(n²) evaluaciones, D|medir todas las tareas. El promedio esconde regresiones|
|[En línea y replay](https://arxiv.org/abs/1902.10486), clasificación incremental|SGD por ejemplo, mezcla (1−ρ)L nueva + ρL previa para conservar señal|O(P) por actualización más búfer, D|ρ=0,2 sustituye ejemplos. Sesgo de muestreo y privacidad|
|[EWC](https://arxiv.org/abs/1612.00796), MNIST y Atari|penaliza λΣFᵢ(θᵢ−θᵢ*)²/2 para proteger pesos importantes|Fisher diagonal y ancla añaden 2P valores, D|comparar olvido. Puede impedir aprender|
|[MAML](https://arxiv.org/abs/1703.03400), clasificación y control|minimiza pérdida tras θ−α∇L de soporte, adaptación rápida|diferenciar pasos internos multiplica activaciones, P|intenciones futuras. Sobreajuste a familias de tareas|
|[Pocos ejemplos](https://arxiv.org/abs/2005.14165), tareas lingüísticas|p(y dado x y demostraciones) sin actualizar pesos|crece T, D con modelo local medido|diálogo. Sensible al orden y tamaño del modelo|
|[Autosupervisión](https://arxiv.org/abs/1810.04805), BERT en comprensión|predicción de tokens ocultos por entropía cruzada genera etiquetas|coste del codificador más proyección, D|Nano usará siguiente token causal. Evitar fugas de futuro|
|[Destilación](https://arxiv.org/abs/1503.02531), reconocimiento de voz|τ² KL entre distribuciones suavizadas de profesor y alumno|dos inferencias o logits almacenados, P|generar por separado. Hereda errores y requiere vocabularios compatibles para KL|
|[LoRA](https://arxiv.org/abs/2106.09685), adaptación lingüística|congela W y aprende BA de rango r, menos estado Adam|r(m+n) pesos para matriz m×n, D|D por tarea. Rango insuficiente o selección incorrecta|
|[QLoRA](https://arxiv.org/abs/2305.14314), instrucciones|base NF4 congelada más LoRA, reduce residencia|aprox. P/2 bytes más escalas, adaptadores y activaciones, K|profesor futuro. Cuantización y kernels, escasa ganancia en Nano|
|[Plasticidad diferenciable](https://arxiv.org/abs/1804.02464), asociaciones|traza hebbiana H'=λH+ηxyᵀ y pesos W+α⊙H, adaptación temporal|O(d²) por traza, D|reiniciar por tarea. Deriva o contaminación entre sesiones|

[TinyStories](https://arxiv.org/abs/2305.07759) aporta evidencia para lenguaje inglés acotado. Una prueba en español exige corpus propio con procedencia, licencias y particiones por familia de paráfrasis.

## Optimización

|Fuente y evidencia|Principio y ventaja|Coste y viabilidad|Uso y riesgo|
|---|---|---|---|
|[NAS](https://arxiv.org/abs/1611.01578), visión y lenguaje|controlador maximiza recompensa esperada de diseños|N entrenamientos, P|limitar a plantillas. Sobreajuste a validación|
|[Neuroevolución](https://arxiv.org/abs/1703.01041), imágenes|selección por aptitud y mutación exploran opciones discretas|población × generaciones, P|solo configuraciones. Alto coste y ruido|
|[RigL](https://arxiv.org/abs/1911.11134), visión|elimina magnitudes pequeñas y reactiva gradientes grandes con densidad fija|gradiente denso periódico, K|comparar tiempo real. Máscaras densas pueden ser lentas|
|[Poda](https://arxiv.org/abs/1506.02626), redes visuales|anular pesos bajo umbral y reajustar reduce almacenamiento|O(P) para umbral más reentrenamiento, K|preferir canales si acelera. Pérdida de capacidad|
|[Redes progresivas](https://arxiv.org/abs/1606.04671), transferencia en control|congelar columnas y añadir laterales preserva rutas|al menos lineal en tareas, P|limitar crecimiento a módulos. Agota memoria|
|[ACT](https://arxiv.org/abs/1603.08983), algoritmos|parar al acumular probabilidad ≥1−ε, penalizar pasos|hasta K máximo, D|E tras medir K fijo. Parada prematura y divergencia de lotes|
|[Optuna](https://arxiv.org/abs/1907.10902), búsqueda reproducible|proponer configuraciones según historial y cortar ensayos débiles|suma de pasos consumidos, D secuencial|Meta con presupuesto fijo. Sesgo hacia arranques rápidos|

## Sistemas locales

[SQLite FTS5](https://sqlite.org/fts5.html) recupera texto por términos y BM25. Para una clave única basta un árbol B. Para sinónimos ensayar primero coseno exacto sobre vectores normalizados, O(Nd) y 4Nd bytes FP32. [sqlite-vec](https://github.com/asg017/sqlite-vec) permite búsqueda local con extensión nativa. Exigir mejora de recall@5, medir p95 y borrar índices en la misma transacción antes de adoptarla.

[Ollama](https://docs.ollama.com/api/chat) permite controlar residencia por solicitud y [llama.cpp](https://github.com/ggml-org/llama.cpp/tree/master/tools/server) ofrece servidor local con GGUF. Medir tiempo al primer token, RAM y descarga real con la misma cuantización. [Faster-Whisper](https://github.com/SYSTRAN/faster-whisper) ofrece INT8 con CTranslate2. [whisper.cpp](https://github.com/ggml-org/whisper.cpp) facilita probar CPU cuantizada sin entorno Python para ASR. Medir errores de palabras en español y demora de fin de turno con el mismo audio autorizado. [Piper CLI](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/CLI.md) recarga voz por llamada. Contrastar con proceso residente solo durante sesión. Sin ganador local demostrado.
