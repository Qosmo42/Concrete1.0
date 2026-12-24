# Experimento 001 · CPU

En `experiments/tiny.py` se aprende una distribución sobre posiciones por cada salida. Para entrada 7 2 9 4 1, invertir exige 1 4 9 2 7. El evaluador es el único que compara predicciones con el objetivo durante la prueba. El modelo recibe la orden y los símbolos. Ningún dato personal entra al script.

Tres matrices 5×5 inicializadas al azar, una común A y dos específicas B. Para la orden c, $z=A+0.5B_c$, $h_0=0$, $h_{t+1}=h_t+\tanh(z+0.25h_t)$. La atención por fila es $p=\mathrm{softmax}(4h_K)$. El valor de cada símbolo es un vector indicador fijo. Se suman las probabilidades de posiciones con el mismo símbolo. Para el objetivo y, $s=\sum_{x_j=y}p_j$, pérdida $-\log s$ y derivada respecto al logit j igual a $p_j(1-[x_j=y]/s)$. Se propaga por las iteraciones mediante la regla de la cadena y SGD a 0,025. K=1 aquí también usa tanh. Coste $O(KT^2)$ para calcular atención, más acumulación de símbolos.

Cada semilla extrae sin reemplazo 8 000 series de cinco dígitos. 3 000 para copia, 3 000 para inversión, 1 000 desarrollo, 1 000 prueba final compartida por ambas órdenes. Se reemplaza cada quinto ejemplo de la segunda fase por un ejemplo anterior en la condición con repaso. Mismo número de pasos, menor exposición a inversión. Exactitud de secuencia completa.

|K|Repaso|Copia fase 1|Copia final semillas 11 / 23 / 47|Inversión final|
|---|---|---|---|---|
|1 o 2|0 %|100 %|1,4 / 0,8 / 0,5 %|100 %|
|1 o 2|20 %|100 %|100 / 100 / 100 %|100 %|

Copia inicial 0 % en las doce ejecuciones. Sin repaso se perdieron 98,6 a 99,5 puntos. Las coincidencias residuales son compatibles con palíndromos. Solo las variantes con repaso pasan el criterio provisional de pérdida ≤5 puntos e inversión ≥90 %. Sin ventaja de K=2. Duraciones individuales 0,1264–0,1600 s incluyendo evaluación pero excluyendo partición y arranque. RSS máximo acumulado del proceso 17 696 KiB, sin GPU. Segunda corrida con las mismas métricas de exactitud. Datos en `benchmarks/tiny.jsonl`. El conjunto final queda consumido para estas decisiones. Congelar nuevas semillas antes de ajustar el diseño.

La estructura ya permite copiar símbolos y usa una matriz específica por tarea. Solo aprende rutas de longitud fija. No demuestra generalización de longitud, español ni rendimiento de Nano.

## Control Transformer pendiente

`experiments/transformer.py` usa Mini con marcador de orden, cinco símbolos, separador y objetivos desplazados. Durante entrenamiento ve el prefijo correcto. En evaluación genera cinco símbolos sin ver el objetivo. A usa K=1, B comparte la pila K=2 o 4. Medir primero iguales parámetros y pasos, después igual tiempo GPU calibrado fuera de prueba y registrar ejemplos procesados. Repetir con tres semillas y repaso 0/20 %. No equiparar el control posicional de 75 pesos con A.

Después C añade recuperación externa sintética, D adaptadores y E parada adaptativa. Ablacionar cada añadido contra B ajustando ancho para igualar pesos y reportando desviación. Separar validación para selección y prueba bloqueada por un evaluador externo antes de promover. Agregar patrones, asociaciones, longitudes inéditas e intenciones españolas con partición por paráfrasis. Registrar exactitud por tarea, pérdida en puntos, ejemplos hasta umbral, latencia mediana y p95, RAM, VRAM, fallos y calidad conversacional con rúbrica ciega de utilidad, veracidad y estilo.
