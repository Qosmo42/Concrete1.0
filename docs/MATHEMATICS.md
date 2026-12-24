# Presupuesto verificable

Una entrada de forma $B\times T$ selecciona vectores de dimensión $d$. En Nano, $d=384,H=6,f=1024,L=6,V=8192$. Cada cabeza tiene 64 coordenadas. Sin sesgos ni compuerta adicional, con dos escalas RMS por bloque y una final,

$$P=Vd+L(4d^2+3df+2d)+d.$$

|Término|Parámetros|
|---|---:|
|Entrada y salida ligadas|3 145 728|
|Q,K,V,O por bloque|589 824|
|SwiGLU por bloque|1 179 648|
|Dos RMS por bloque|768|
|Pila completa|10 621 440|
|RMS final|384|
|Total|13 767 552|

Las seis capas son distintas. Para K>1 se reutiliza toda la pila y se evitan $(K-1)10\,621\,440$ parámetros frente a desplegarla con pesos diferentes. Desligar la salida sumaría 3 145 728 en cualquier K. Mini usa (V,d,H,f,L)=(13,32,4,64,2), 21 056 parámetros.

|Tensores Nano|Bytes exactos de datos|
|---|---:|
|Pesos BF16 o gradientes BF16, cada grupo|27 535 104|
|Pesos FP32 o gradientes FP32, cada grupo|55 070 208|
|AdamW, dos momentos FP32|110 140 416|
|Entrenamiento FP32, pesos + gradientes + momentos|220 280 832|

Autocast BF16 puede mantener parámetros y gradientes FP32. Una copia maestra FP32 separada añadiría 55 070 208 bytes si se usan pesos BF16. Se excluyen contadores, temporales y asignador.

## Activaciones y trabajo

Para hacer exacta una cuenta hay que especificar qué se guarda. Inventario teórico BF16 por bloque y pasada: dos entradas residuales, Q/K/V, salida concatenada de atención y segunda entrada normalizada (7d), dos proyecciones y producto SwiGLU (3f), una matriz explícita de probabilidades por cabeza. Se incluye un tensor final de logits. Sin recomputación,

$$A=2B[KL(T(7d+3f)+HT^2)+TV]\ \mathrm{bytes}.$$

Para B=K=1 da 12 124 160 bytes a T=128 y 62 652 416 a T=512. Es un inventario hipotético. SDPA puede omitir matrices, autograd guardar otros tensores y la pérdida promover logits a FP32. La implementación recalcula el prefijo en generación, sin caché KV. Una caché convencional futura requeriría $2BKLTd$ elementos.

Multiplicaciones-acumulaciones de las matrices en propagación densa, contando el cuadrado causal completo y excluyendo activaciones, giros, normalización y softmax,

$$M=B[KL(T(4d^2+3df)+2T^2d)+TdV].$$

A B=K=1 son 1 837 105 152 y 8 254 390 272 MAC para T=128 y 512. Para cálculo triangular sustituir $2T^2$ por $T(T+1)$. Tiempo $\Theta(M)$ bajo ese algoritmo. Espacio de entrenamiento explícito $O(P+A)$, en inferencia se pueden reciclar activaciones entre capas. El tiempo de pared depende del kernel. Para verificar, medir lote 1, T=128, sincronizar GPU, reiniciar picos, hacer forward, backward y primer paso AdamW, registrar memoria asignada, reservada y del proceso. Repetir para K y T mayores solo con margen. Objetivos decimales de 5 GB y 2 GB.

## Estabilidad

$$N(h)=\gamma\odot h/\sqrt{\|h\|^2/d+10^{-6}},\quad h'=h+g\odot F_\theta(N(h),m,x).$$

Con x y memoria fijos el jacobiano es $I+D_gJ_FJ_N+D_FJ_g$, donde D denota diagonal. La ruta identidad facilita retropropagar. Si la norma del término adicional es como máximo c, la norma del producto se acota por $(1+c)^K$. Incluso con g entre cero y uno puede crecer. Para F(h)=h sin normalizar y g=1 se duplica el estado. RMSNorm limita la escala de entrada, no la suma residual. En código cada bloque tiene dos sumas pre-normalizadas y g=1. RoPE rota pares en Q y K, y la red calcula $W_o(\mathrm{SiLU}(W_a h)\odot W_b h)$ sobre la entrada normalizada.

Comparar K=1,2,4 y registrar por paso RMS, gradiente antes de recorte y $\|h'-h\|/(\|h\|+\epsilon)$. Mini recorta a 1 y aborta en valores no finitos. Ensayar después $h'=(1-\alpha)h+\alpha U(h,x,m)$ con α constante entre 0 y 1. Si U es contractiva con constante q<1, la cota es $1-\alpha+\alpha q<1$. Falta demostrar o imponer esa condición. Un cambio pequeño tampoco garantiza acierto. Validar parada adaptativa frente a K fijo.
