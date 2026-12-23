---
title: "Auditoría Técnica y Plan Maestro de Mejoras — Shiro-ls"
date_created: "2026-12-21"
status: "Planned"
scope: "Adobe Illustrator, Photoshop e InDesign (exclusivamente)"
target_hardware: "KAMRUI E3B (AMD Ryzen 5 7530U · 6C/12T · 16 GB LPDDR4X · CPU-only · Ubuntu Linux)"
tags: ["auditoria", "arquitectura", "rag", "rendimiento", "kamrui-e3b", "ux-educativa", "roadmap"]
---

# Auditoría Técnica y Plan Maestro de Mejoras — Shiro-ls

> **Estado:** Propuesta para revisión y aprobación (no se ha ejecutado ningún cambio en el código ni en el servidor).  
> **Alcance del producto:** Tutor visual interactivo paso a paso para estudiantes, enfocado **exclusivamente en Adobe Illustrator, Photoshop e InDesign**.  
> **Hardware objetivo:** Mini PC **KAMRUI E3B** (Ryzen 5 7530U, 6 núcleos físicos / 12 hilos, 16 GB RAM LPDDR4X, sin GPU dedicada, corriendo Ubuntu Linux + `systemd` en red local de aula).

---

## 0. Resumen Ejecutivo y Estado de Skills

### Estado de Skills de Lluvia de Ideas y Planificación
Al revisar tu entorno local (`C:\Users\ikaru\.agents\skills\`), **ya cuentas con las skills de lluvia de ideas y planificación instaladas** y no fue necesario instalar paquetes adicionales (respetando además tu instrucción de no ejecutar acciones):

- **`brainstorming`** *(instalada)* — aplicada para cuestionar supuestos, separar lo que realmente aporta valor al alumno y proponer alternativas con trade-offs claros.
- **`writing-plans`** *(instalada)* — aplicada para descomponer cada mejora en fases atómicas, verificables e independientes.
- **`create-implementation-plan`** *(instalada)* — aplicada para estructurar restricciones, dependencias, riesgos y criterios de aceptación.
- **`breakdown-feature-implementation`** *(instalada)* — lista para cuando apruebes un plan concreto y pasemos a tareas granulares.
- **`rag-architect`** y **`ollama-optimizer`** *(instaladas)* — aplicadas en la auditoría del pipeline RAG híbrido y del perfil CPU-only de Ollama en la KAMRUI E3B.

*(Si más adelante deseas explorar o descargar skills adicionales desde el ecosistema abierto `skills.sh`, al final de este documento se incluyen los comandos opcionales listos para aprobar.)*

### Diagnóstico Global de Shiro-ls
**Shiro-ls tiene una base técnica sorprendentemente sólida y bien pensada para su objetivo.** El diseño modular de pasos reutilizables (`pasos_base_*.json`), la entrega inmediata de la guía interactiva por SSE antes del LLM (~18 ms), la protección anti-alucinaciones y la conciencia del hardware KAMRUI (`num_thread=6`, cliente IPv4 `127.0.0.1`, `MAX_CONCURRENCIA_LLM=1`, fallback de cola) demuestran muy buen criterio de ingeniería.

Sin embargo, la auditoría profunda del código y los datos reveló **cuatro grandes bloques de oportunidad** antes de escalar a **Photoshop e InDesign** y antes de grabar las **188+ animaciones faltantes**:

1. **Seguridad y estabilidad en aula:** `POST /recargar` está abierto a toda la red LAN sin autenticación y visible en el menú de todos los alumnos; además contiene llamadas síncronas bloqueantes y carece de lock de concurrencia.
2. **Cuello de botella real en la KAMRUI E3B:** El cuello de botella no es la RAM, sino la **CPU serializada de `qwen2.5:3b` (1 inferencia a la vez, ~2–5 s)** frente a un aula de 15–35 alumnos, agravado por un caché de texto exacto (sin caché por guía/rama ni semántica) y por la sobrecarga de **ChromaDB (~100 MB RAM)** usado únicamente como almacén clave-valor sin ejecutar jamás `coleccion.query()`.
3. **Bugs concretos en el motor de búsqueda RAG:** Existen **9 desajustes de stemming** en `TERMINOS_GENERICOS_DISENO`, stopwords que vacían consultas válidas (`"crear nuevo documento"` → 0 términos específicos), **penalización del 20% a términos Adobe en inglés** (`clipping mask`, `artboard`, `pen tool`), no determinismo en el matching por prefijo, y borrado de nombres de programas en modo `"todos"`.
4. **Experiencia visual y escalabilidad a 3 programas:** Solo Illustrator tiene guías (124); Photoshop e InDesign están vacíos pero se muestran igual en el selector; el menú `"Guías"` no filtra por programa activo; existe una inconsistencia entre `.webp` (`optimizar_webp.py`) y `.gif` (`datos/*.json`); y los GIFs en bucle no permiten al alumno pausar ni ver en cámara lenta un submenú rápido de Adobe.

### Fortalezas Actuales que Debemos Conservar
- **Entrega media-first por SSE** (`servidor_tutor.py:800-955`): la guía visual llega en ~20 ms sin esperar a que el LLM termine de redactar.
- **Reutilización modular de pasos base** (`datos/pasos_base_illustrator.json`): **45.8% de todos los pasos** (148 de 323) son referencias compartidas (`ref`), ahorrando decenas de grabaciones.
- **Validación automática de integridad en CI/CD** (`.github/workflows/deploy-kamrui.yml:57`): `validar_integridad_datos()` protege contra JSON rotos, IDs duplicados y rescates inexistentes.
- **Compresión GZip segura** (`servidor_tutor.py:517`): se verificó que la versión actual de Starlette excluye automáticamente `text/event-stream`, `image/gif`, `image/webp` y `video/*`.
- **Visor con pila de rescates anti-ciclos y modal de zoom/paneo táctil** (`frontend/app.js:1268-1331, 1804-2040`).

---

## 1. Arquitectura y Limitaciones Reales de la KAMRUI E3B

Cualquier propuesta de mejora debe respetar el perfil físico real del servidor donde viven los estudiantes conectados por LAN:

| Recurso | Especificación KAMRUI E3B | Límite práctico en aula (15–35 alumnos) |
| :--- | :--- | :--- |
| **CPU** | AMD Ryzen 5 7530U (Zen 3 · 6C / 12T) | TDP de 15–28 W: carga sostenida produce *thermal throttling*. Óptimo: `num_thread=6` (núcleos físicos) y **1 inferencia LLM a la vez**. |
| **Memoria RAM** | 16 GB LPDDR4X compartida (sin GPU dedicada para Ollama) | **Holgada en capacidad (~9–10 GB libres)**, pero el **ancho de banda de memoria** limita `qwen2.5:3b` a ~12–20 tokens/s en CPU. |
| **Modelo Embeddings** | `bge-m3` en Ollama (~1.2–1.5 GB RAM) | Muy rápido en consultas cortas (~15–40 ms) si permanece residente (`keep_alive=60m`). |
| **Modelo Chat** | `qwen2.5:3b` Q4_K_M (~2.3–2.8 GB RAM con `num_ctx=1024`) | **Principal cuello de botella**: ~1–2 s de *prompt eval* + ~2–3 s de generación = **3–5 s por petición no cacheada**. |
| **Catálogo objetivo** | Solo **Illustrator + Photoshop + InDesign** | Proyección realista: **~350–420 guías totales** (~120–140 por programa). En `float32` (dim 1024), 420 vectores ocupan apenas **1.7 MB en RAM**. |
| **Red y SO** | Ubuntu Linux + `systemd` (`tutor-adobe.service`) en LAN Ethernet | Ancho de banda local alto, pero los navegadores del aula pueden **no tener internet estable** (o estar tras proxy escolar). |

> **Conclusión de hardware:** Para 400 guías de 3 programas Adobe, el RAG en memoria es instantáneo (<1 ms de cálculo NumPy + BM25F). **El único recurso escaso es el tiempo de CPU del LLM y la latencia en picos simultáneos de clase.** Por lo tanto, el diseño debe **evitar invocar `qwen2.5:3b` cuando no aporta valor nuevo** y reservarlo para cuando realmente desambigua o destraba a un alumno.

---

## 2. Auditoría Técnica Detallada

### Métricas Reales Recolectadas del Proyecto Actual
- **Guías activas:** 124 (100% Illustrator; 5 de ellas marcadas `es_rescate`; 42 con bifurcaciones; 0 bifurcaciones anidadas; 0 guías de Photoshop; 0 guías de InDesign).
- **Pasos base reutilizables:** 23 bloques (`datos/pasos_base_illustrator.json`), usados 148 veces (45.8% de los 323 pasos totales).
- **Avance multimedia actual:** 10 de 23 animaciones comunes listas (`0.21 MB` total en `media/illustrator/comunes/*.gif`); **0 de 175 animaciones particulares** grabadas (**188 archivos `.gif` pendientes**).
- **Consumo medido del proceso Python:**
  - Python + NumPy puro: **26.7 MB RSS**
  - Python + ChromaDB (`PersistentClient` + carga de 124 docs): **100.4 MB RSS** (+73.7 MB de sobrecarga y **622 ms** solo para abrir y leer 124 filas de `chroma.sqlite3` de 4.6 MB).
- **Tamaño de archivos fuente:** `buscador_rag.py` (1,472 líneas), `servidor_tutor.py` (1,021 líneas), `frontend/app.js` (2,205 líneas), `frontend/styles.css` (2,695 líneas).

---

### A. Hallazgos de Arquitectura y Seguridad

| ID | Sev. | Hallazgo y Evidencia en Código | Impacto Real |
| :--- | :---: | :--- | :--- |
| **ARQ-01** | 🔴 | **`POST /recargar` sin autenticación, expuesto a toda la LAN y con botón visible para alumnos** (`servidor_tutor.py:979-1009`, `frontend/index.html:374-379`). Además ejecuta `verificar_ollama()` y `verificar_modelo_chat()` de forma **síncrona** dentro de `async def` (bloqueando el event loop) y no tiene `asyncio.Lock` contra recargas simultáneas. | Cualquier estudiante puede pulsar "Recargar guías" o bombardear el endpoint, vaciando las cachés del aula, causando condiciones de carrera en `indice_hibrido` y congelando el servidor. |
| **ARQ-02** | 🟠 | **ChromaDB subutilizado como almacén clave-valor pasivo** (`buscador_rag.py:1020-1184`). `coleccion.query()` **nunca se invoca**; toda búsqueda se hace en memoria con NumPy (`matriz @ q_vec`). ChromaDB solo guarda embeddings + copias completas de `ficha_json` (~329 KB duplicados en SQLite). | Consume +74 MB de RAM constantes, +622 ms de arranque, 4.6 MB de SQLite y decenas de subdependencias pesadas (Rust/SQLite/telemetría) para guardar lo que en NumPy `.npz` ocupa **0.5 MB** (1.7 MB con 420 guías). |
| **ARQ-03** | 🟠 | **Desajuste multi-programa en el Frontend** (`frontend/index.html:129-183`, `frontend/app.js:731-807`). 1) El selector inicial muestra Photoshop e InDesign al mismo nivel que Illustrator pese a tener 0 guías. 2) El menú desplegable `"Guías"` llama a `/guias?programa=todos` y **no filtra por el programa activo** ni muestra el badge `Ai`/`Ps`/`Id` por ítem. | Al entrar a Ps/Id hoy el alumno choca con un callejón sin salida. Cuando Ps e Id tengan ~120 guías cada uno, el menú desplegable mezclará 350+ guías sin distinción visual. |
| **ARQ-04** | 🟡 | **Desalineación de scripts de infraestructura KAMRUI** (`instalar_kamrui_e3b.ps1` es para Windows 11 Pro, mientras `desplegar_servidor.ps1` y `.github/workflows/deploy-kamrui.yml` despliegan sobre **Ubuntu Linux + `systemd`**). | No existe un script reproducible `instalar_kamrui_ubuntu.sh` ni configuración documentada del drop-in de `ollama.service` en Linux (`OLLAMA_KV_CACHE_TYPE`, `OLLAMA_FLASH_ATTENTION`, etc.). |
| **ARQ-05** | 🟡 | **Inconsistencia del pipeline multimedia (`.webp` vs `.gif`)** (`optimizar_webp.py:100-106, 251`, `datos/illustrator.json`). El script convierte a `.webp` pero su auditor (`--auditar`) fuerza `.gif`, y las 198 rutas en JSON son `.gif`. | Riesgo de grabar casi 200 animaciones en un formato obsoleto (GIF = 256 colores, archivos 3–5× más pesados, sin pausa) antes de estandarizar el formato definitivo. |
| **ARQ-06** | 🟡 | **Monolitos de 1,000–2,700 líneas y duplicación de assets** (`buscador_rag.py`, `servidor_tutor.py`, `app.js`, `styles.css`; el SVG de Shiro está duplicado 4 veces entre HTML y JS). | Aumenta el riesgo de regresiones al agregar nuevas funciones (telemetría, Ps/Id, modo diagnóstico) y dificulta las pruebas unitarias aisladas. |
| **ARQ-07** | 🟡 | **Ausencia total de suite de pruebas y evaluación RAG (`pytest`)**. | No hay forma automática de medir precisión Top-1, MRR, tasa de falsos positivos ni regresiones al ajustar BM25F o al incorporar Photoshop e InDesign. |

---

### B. Hallazgos de Eficiencia y Rendimiento (KAMRUI E3B)

| ID | Sev. | Hallazgo y Evidencia en Código | Impacto Real |
| :--- | :---: | :--- | :--- |
| **EFI-01** | 🔴 | **Caché de respuestas basada únicamente en texto exacto normalizado** (`servidor_tutor.py:140-172, 754, 814`). `"como hacer un triangulo"`, `"quiero hacer un triangulo"` y `"dibujar triangulo"` son 3 *cache misses* distintos aunque recuperen exactamente la misma `(guia_id, rama_id)`. | En un salón con 25 alumnos haciendo el mismo ejercicio con distintas palabras, `qwen2.5:3b` recalcula respuestas casi idénticas en serie, llenando la cola de 3.5 s y disparando `fallbacks_por_cola` y calor en la CPU de 15 W. |
| **EFI-02** | 🟠 | **`CacheRespuestas` congela `media_existe: False` hasta por 1 hora** (`servidor_tutor.py:679, 864-876`). `preparar_ficha_para_web()` se ejecuta antes de guardar en `CacheRespuestas` (TTL 3600 s). | Si despliegas nuevas animaciones con `desplegar_servidor.ps1 -SoloMedia` (que no llama `/recargar`), `CacheMedia` se refresca en 15 s pero los alumnos siguen recibiendo `media_existe: False` desde `CacheRespuestas` por hasta 60 minutos. |
| **EFI-03** | 🟠 | **Reconstrucción de matriz NumPy y unión de sets en cada búsqueda** (`buscador_rag.py:886, 893`). Cada consulta ejecuta `np.stack(...)` y `set().union(*(d.vocab_especifico for d in candidatos))`. | Trabajo O(N) y presión de Garbage Collector en cada petición. Con 400 guías conviene precomputar `matrices_por_programa` y `vocab_por_programa` una sola vez en `reconstruir()`. |
| **EFI-04** | 🟠 | **Re-embedding innecesario ante cambios cosméticos o de media** (`buscador_rag.py:1072-1073`). `_calcular_hash_ficha(texto_vector, ficha_json)` mezcla todo el JSON de la ficha en la huella que decide si llamar a `bge-m3`. | Cambiar una ruta de GIF, un texto de botón `confirmacion` o un `guia_rescate_id` obliga a la CPU de la KAMRUI a recalcular embeddings idénticos con `bge-m3`. |
| **EFI-05** | 🟡 | **Parámetros de Ollama conservadores en memoria/ancho de banda** (`servidor_tutor.py:63-65`). `CHAT_NUM_CTX=1024` cuando el prompt completo (system + 2 few-shot + ficha + 85 tokens de salida) consume <380 tokens; tampoco está configurado `OLLAMA_KV_CACHE_TYPE=q8_0`. | Reducir `num_ctx` a `512` (o `640` si se añade seguimiento) y activar KV cache `q8_0` reduce el tamaño del buffer KV y mejora estabilidad térmica/latencia en LPDDR4X. |
| **EFI-06** | 🟡 | **Dependencia de Google Fonts en aula LAN + pausa artificial de 1 segundo + blur continuo** (`frontend/index.html:10-12`, `app.js:70`, `styles.css`). `fonts.googleapis.com` falla o bloquea en redes escolares sin internet; `VIEW_FADEOUT_MS = 1000` bloquea la UI 1.7 s al cambiar programa; 12 `backdrop-filter` y 3 animaciones infinitas de orbs con `blur()` cargan GPUs integradas antiguas de equipos del aula. | Experiencia más lenta en las computadoras de los estudiantes y fallo tipográfico en redes locales cerradas. |

---

### C. Hallazgos en Calidad de Búsqueda (RAG) y Respuestas para Estudiantes

| ID | Sev. | Hallazgo y Evidencia en Código | Impacto Real |
| :--- | :---: | :--- | :--- |
| **RES-01** | 🔴 | **9 desajustes comprobados entre `_stem_es()` y `TERMINOS_GENERICOS_DISENO`, más stopwords destructivas** (`buscador_rag.py:64-86, 174`). `_stem_es` solo recorta `o`/`a` si `len >= 6`, por lo que `atajo`, `paso`, `guia`, `icono`, `tecla`, `mesa`, `cosa`, `parte` **nunca** coinciden con `'ataj'`, `'pas'`, `'gui'`, `'icon'`, `'tecl'`, `'mes'`, `'cos'`, `'part'`. A la inversa, `"crear nuevo documento"` queda con **`especificos=[]`** (0 tokens) porque `crear` y `nuevo` son stopwords y `document` es genérico. | Consultas reales como `"crear nuevo documento"` caen en la penalización sin evidencia léxica (`0.88 * dense`, exigiendo `dense >= 0.58`), mientras palabras ruido como `"atajo"` o `"icono"` cuentan falsamente como evidencia específica de herramienta. |
| **RES-02** | 🔴 | **El escudo anti-alucinaciones penaliza terminología Adobe en inglés** (`buscador_rag.py:898-928`). Se verificó que 9 de 11 términos frecuentes (`clipping mask`, `artboard`, `pen tool`, `eyedropper`, `feather`, `bleed`, `stroke`, `fill`, `layers`) **no aparecen en `illustrator.json`**. | Cuando un estudiante con Adobe en inglés (muy común en escuelas de diseño) pregunta `"como hacer clipping mask"` o `"cambiar artboard"`, `consulta_totalmente_desconocida` se activa y **recorta un 20% el score de `bge-m3`** — saboteando justo la ventaja multilingüe de `bge-m3`. |
| **RES-03** | 🟠 | **Matching por prefijo no determinista** (`buscador_rag.py:831-836`). `candidatos = [v for v in doc.vocab_especifico ...]; tok_match = candidatos[0]` toma el primer elemento de un `set` Python (orden aleatorio por `PYTHONHASHSEED` en cada reinicio). | Dos reinicios de la KAMRUI pueden asignar puntajes BM25F ligeramente distintos a la misma consulta con errores ortográficos o variantes. |
| **RES-04** | 🟠 | **Pérdida de señal de programa en modo `"todos"` y en alternativas** (`buscador_rag.py:76-77`, `servidor_tutor.py:566-570`). `"illustrator"`, `"photoshop"` e `"indesign"` están en `STOPWORDS_ES` sin detección previa, y `AlternativaGuia` no incluye el campo `programa`. | Si un alumno en modo `"Todos"` pregunta *"cómo usar la pluma en photoshop"*, el buscador borra `"photoshop"` y puede devolver la Pluma de Illustrator. Además, las alternativas no distinguen de qué programa vienen. |
| **RES-05** | 🟠 | **Relación costo/beneficio pobre del uso actual de `qwen2.5:3b`** (`servidor_tutor.py:86-128, 287-322`). El LLM recibe únicamente `titulo`, `ruta_resumen`, `atajo_teclado` y `rama_sugerida` para escribir ≤40 palabras casi idénticas al respaldo instantáneo (`_texto_respaldo_guia`). | Se gastan 2–5 segundos de CPU valiosos en parafrasear lo que la tarjeta ya muestra, mientras el LLM **no ayuda** cuando el alumno sí lo necesita: desambiguar entre 2 herramientas muy parecidas (*Buscatrazos vs Creador de formas*) o resolver una duda puntual sobre el paso en el que está atorado. |
| **RES-06** | 🟡 | **Detección de rama limitada a coincidencia léxica rígida** (`buscador_rag.py:978-1015`). `detectar_rama_recomendada()` exige `puntaje >= 2.0` solo por coincidencia exacta de stems sin sinónimos ni similitud semántica. | Si la pregunta usa sinónimos (ej. *"hacer un cuadrado de 5 cm"* frente a la rama *"Medida exacta"*), no se resalta el botón sugerido. |
| **RES-07** | 🟡 | **Falta de control de reproducción visual, selector Win/Mac y telemetría de aula**. | En un GIF los alumnos no pueden **pausar** un menú desplegable rápido ni ponerlo a **0.5×**; los usuarios de Mac siempre leen atajos de Windows primero; y el docente no tiene visibilidad de qué preguntas fallan (`encontrado=False`) o en qué pasos se atascan más los estudiantes. |

---

## 3. Lluvia de Ideas: Mejoras Realistas y Pedagógicas (Solo Ai · Ps · Id)

Todas las ideas fueron filtradas contra tres criterios estrictos: **1) Realista para la KAMRUI E3B**, **2) Alto impacto real en el aprendizaje visual del estudiante**, y **3) Escalable exactamente a 3 programas (Illustrator, Photoshop e InDesign)**.

### 💡 Propuesta 1 — Arquitectura de Respuesta Inteligente en 3 Niveles ("CPU Inteligente")
En lugar de invocar `qwen2.5:3b` para cada pregunta repetitiva y agotarse en clase:
- **Nivel 0 (<20 ms, 0% CPU LLM):** Si hay match claro en caché semántica (`coseno >= 0.93`) o caché por `(programa, guia_id, rama_id)`, entrega respuesta instantánea.
- **Nivel 1 (LLM para alto valor pedagógico):** Usar `qwen2.5:3b` solo cuando:
  - La consulta es nueva para esa guía/rama (se redacta 1 vez y se cachea por `(guia_id, rama_id)` para el resto de la clase), **O**
  - Existe **ambigüedad real** (`top1 - top2 < 0.06`, ej. *Recortar mesa de trabajo vs Recortar imagen*, *Pluma vs Lápiz*): el LLM explica en 2 frases breves la diferencia entre las 2 opciones y le indica cuál abrir.
- **Nivel 2 (Micro-ayuda contextual en el paso actual — opcional):** Un botón discreto *"¿Duda sobre este paso?"* dentro de la tarjeta activa. Envía a `qwen2.5:3b` un contexto ultra compacto (<300 tokens: solo el paso actual + aviso de rescate + consejo del profe) para responder preguntas como *"¿qué es el cuadro delimitador?"* o *"¿por qué me sale en gris?"* sin sacar al alumno de su guía.

### 💡 Propuesta 2 — Formato Multimedia "A Prueba de Aula": `<video>` MP4/WebM vs WebP vs GIF
Dado que **faltan 188 animaciones de Illustrator + ~300 futuras de Photoshop e InDesign**, este es el mejor momento para decidir el formato antes de grabar:

| Criterio | GIF actual | WebP animado | MP4 (H.264) / WebM (VP9) `<video>` *(Recomendado)* |
| :--- | :--- | :--- | :--- |
| **Peso por clip de 5 s (720p UI)** | 150–600 KB | 60–180 KB | **30–90 KB** (hasta 80% menor tráfico LAN) |
| **Nitidez de menús oscuros Adobe** | Baja (256 colores, banding) | Alta (24-bit) | **Excelente** (texto de menús nítido al hacer zoom) |
| **Controles para el estudiante** | Ninguno (loop infinito) | Ninguno (loop infinito) | **Pausa / Reiniciar / Velocidad 0.5×** (nativo HTML5) |
| **Carga CPU en KAMRUI E3B** | 0% (archivo estático) | 0% (archivo estático) | **0%** (archivo estático con caché HTTP 7 días) |
| **Compatibilidad navegadores** | 100% | 97%+ | **99.5%+** (MP4 H.264 con `autoplay loop muted playsinline`) |

*Nota:* El visor puede soportar **ambos** (`.mp4`/`.webm` con controles + `.webp`/`.gif` heredados) para que los 10 `.gif` ya grabados sigan funcionando sin retrabajo mientras las nuevas grabaciones aprovechan `<video>`.

### 💡 Propuesta 3 — Fallback Visual Rico (Breadcrumb de Ruta + Teclas) Mientras Faltan Clips
Mientras se graban los clips restantes de Illustrator, Photoshop e InDesign, reemplazar el mensaje plano *"Animación visual en preparación"* por un **mini-diagrama visual generado automáticamente desde los datos que ya existen en el JSON**:
- **Ruta visual en chips:** `Barra superior` ▸ `Objeto` ▸ `Trazado` ▸ `Desplazamiento...`
- **Atajo visual interactivo:** teclas estilizadas (`Ctrl` + `Shift` + `O`) adaptadas automáticamente a **Windows o Mac** según la preferencia del alumno (un pequeño toggle `Win / Mac` guardado en `localStorage`).

### 💡 Propuesta 4 — Glosario Bilingüe ES↔EN de Adobe + Detección Automática de Programa
- Un único archivo ligero `datos/sinonimos_adobe.json` (~150–200 mapeos ES↔EN para Illustrator, Photoshop e InDesign): `clipping mask → mascara de recorte`, `pathfinder → buscatrazos`, `artboard → mesa de trabajo`, `eyedropper → cuentagotas`, `magic wand → varita magica`, `content aware → segun contenido`, `master pages → paginas maestras`, `bleed → sangrado`, etc.
- Cuando el alumno escribe *"como hacer clipping mask en illustrator"*, la consulta expande el término localmente en <0.1 ms, eliminando la falsa penalización del escudo anti-alucinaciones.
- **Auto-detección de programa:** si el alumno está en `Todos` y menciona *"photoshop"*, filtra automáticamente a Photoshop. Si está en Illustrator pero pregunta por algo que solo existe en Photoshop (ej. *"tampón de clonar"*), muestra un aviso amable: *"Esta herramienta está en Photoshop — ¿Quieres abrirla?"*.

### 💡 Propuesta 5 — Modo "Solucionar un Problema" (Por Síntoma Visual)
Los estudiantes principiantes rara vez conocen el nombre de la herramienta; conocen el **síntoma** (*"se me desapareció la barra"*, *"no puedo mover mi figura"*, *"todo sale en gris"*, *"mi texto tiene un cuadrito rojo +"*).
- Agregar un filtro/pestaña **"Problemas comunes"** dentro del menú `"Guías"` (o sugerencias rápidas en pantalla inicial) alimentado por `es_rescate: true` y un campo opcional `sintomas: [...]` en las fichas.

### 💡 Propuesta 6 — Panel Docente Privado (`/admin`) y Telemetría Anónima de Aula
- Registrar en un archivo ligero SQLite local (`datos_runtime/telemetria.db`, ~2 MB al año, cero impacto en CPU) de forma **100% anónima**: fecha, programa, texto de la pregunta, `encontrado` (sí/no), `guia_id`, `similitud`, `respaldo_por_cola`, y rescates abiertos.
- Mover el botón de **"Recargar guías"** a un mini-panel `/admin` protegido con PIN/token (o variable de entorno `TUTOR_ADMIN_TOKEN`), donde el profesor pueda ver:
  1. **Top 20 preguntas que Shiro-ls no supo responder** → lista exacta de nuevas guías o FAQs por agregar.
  2. **Top guías y rescates más consultados en la semana** → termómetro real de qué cuesta más trabajo en clase.
  3. **Estado de salud de la KAMRUI** (hits de caché, fallbacks por cola, latencia promedio).

### 💡 Propuesta 7 — Plantilla Escalable para Photoshop e InDesign (Máxima Reutilización)
Replicar el éxito del 45.8% de reutilización de Illustrator antes de redactar `photoshop.json` e `indesign.json`:
- **`datos/pasos_base_photoshop.json`** (~18–20 bloques comunes: barra de herramientas Ps, panel Capas, crear máscara de capa, menú Imagen > Ajustes, menú Selección, menú Filtro, Archivo > Exportar, grupo Selección rápida/Varita, grupo Pincel/Lápiz, grupo Tampón/Pincel corrector).
- **`datos/pasos_base_indesign.json`** (~16–18 bloques comunes: barra de herramientas Id, panel Páginas, páginas maestras/principales, panel Vínculos, panel Estilos de párrafo/carácter, marco de texto/imagen, menú Archivo > Empaquetar y Exportar PDF, modo Previsualización `W`).
- **Esquema Pydantic estricto** en `validar_integridad_datos()` para validar automáticamente todas las fichas nuevas de los 3 programas en GitHub Actions antes de desplegar.

---

## 4. Planes de Implementación Modulares (Para Aprobación)

Cada plan es **independiente y entregable por separado**, ordenado de mayor retorno inmediato a expansión estructural. Marca los que apruebes para ejecutarlos en orden.

---

### Plan 1: Seguridad, Correcciones Críticas del RAG y Estabilidad (Quick Wins)
- **Prioridad:** 🔴 Crítica | **Esfuerzo estimado:** Bajo (1 sesión) | **Riesgo:** Muy bajo
- **Objetivo:** Cerrar la vulnerabilidad en aula de `/recargar`, corregir los bugs verificados del tokenizador/BM25F y eliminar trabajo redundante en cada búsqueda.
- **Archivos afectados:**
  - Modificar: `buscador_rag.py`, `servidor_tutor.py`, `frontend/index.html`, `frontend/app.js`
- **Tareas concretas:**
  - `TASK-1.1`: Proteger `POST /recargar` con `X-Admin-Token` (variable `TUTOR_ADMIN_TOKEN`, permitiendo `127.0.0.1` para GitHub Actions/local), añadir `asyncio.Lock` contra recargas concurrentes, mover `verificar_ollama()`/`verificar_modelo_chat()` a `asyncio.to_thread`, y remover el botón `"Recargar guías"` de la vista pública de estudiantes.
  - `TASK-1.2`: Corregir los 9 desajustes de stemming en `TERMINOS_GENERICOS_DISENO` (normalizarlo pasando los términos por `_stem_es()` al inicio) y retirar palabras con valor semántico de diseño (`"crear"`, `"nuevo"`, `"ver"`) de `STOPWORDS_ES` para que consultas como `"crear nuevo documento"` y `"crear contornos"` conserven señal léxica.
  - `TASK-1.3`: Hacer **determinista** el matching por prefijo en `IndiceHibrido._puntuar_bm25f()` (ordenar candidatos por mayor IDF / longitud de prefijo en lugar de `candidatos[0]` sobre un `set`).
  - `TASK-1.4`: Precomputar en `IndiceHibrido.reconstruir()` las matrices NumPy contiguas y el vocabulario específico por programa (`illustrator`, `photoshop`, `indesign`, `todos`), eliminando `np.stack()` y `set().union()` de la ruta crítica por consulta.
  - `TASK-1.5`: Separar `vector_hash` (solo `MODELO_EMBEDDINGS + texto_vector`) del `content_hash` completo, evitando recalcular embeddings `bge-m3` cuando solo cambian rutas de media, confirmaciones o rescates.
  - `TASK-1.6`: Corregir el caché obsoleto de `media_existe`: almacenar la ficha base en `CacheRespuestas` y resolver los flags `media_existe` desde `CacheMedia` (TTL 15 s) al servir la respuesta, para que `-SoloMedia` surta efecto en ≤15 s sin borrar toda la caché.
- **Criterios de verificación:**
  - `POST /recargar` desde IP externa sin token responde `403`; desde `127.0.0.1` o con token responde `200`.
  - `"crear nuevo documento"` produce términos específicos no vacíos y recupera la guía de Nuevo documento con >60% de confianza.
  - 100 búsquedas consecutivas producen puntajes idénticos entre distintos `PYTHONHASHSEED`.

---

### Plan 2: Optimización de Rendimiento para KAMRUI E3B (CPU, RAM y Aula Offline)
- **Prioridad:** 🔴 Alta | **Esfuerzo estimado:** Bajo-Medio (1 sesión) | **Riesgo:** Bajo
- **Objetivo:** Multiplicar la capacidad de alumnos simultáneos en la KAMRUI E3B reduciendo llamadas redundantes a `qwen2.5:3b`, afinando Ollama en Ubuntu y asegurando funcionamiento 100% offline en red LAN.
- **Archivos afectados:**
  - Modificar: `servidor_tutor.py`, `buscador_rag.py`, `requirements.txt` *(si se aprueba Opción A)*, `frontend/index.html`, `frontend/app.js`, `frontend/styles.css`
  - Crear: `instalar_kamrui_ubuntu.sh` (setup reproducible Ubuntu + drop-in `systemd` Ollama), `frontend/fonts/` (Plus Jakarta Sans woff2 local)
- **Decisión de diseño incluida (elige A o B):**
  - **Opción 2A *(Recomendada para KAMRUI)* — Reemplazar ChromaDB por almacén ligero `NumPy .npz + JSON`:** Dado que el proyecto solo cubrirá Ai/Ps/Id (~400 guías = 1.7 MB en `float32`) y nunca llama a `coleccion.query()`, eliminar ChromaDB ahorra **~74 MB de RAM**, reduce el arranque de **622 ms a <20 ms**, elimina la duplicación de `ficha_json` en SQLite y simplifica `requirements.txt`.
  - **Opción 2B — Conservar ChromaDB pero limpiarlo:** Mantener `chromadb`, eliminar el guardado duplicado de `ficha_json` en sus metadatos y usarlo únicamente como persistencia de vectores.
- **Tareas concretas:**
  - `TASK-2.1`: Implementar **Caché de 2 Niveles para el LLM**:
    1. Caché semántica rápida sobre el vector `bge-m3` de la consulta (coseno `>= 0.93` en el mismo programa → hit inmediato <5 ms).
    2. Caché de orientación por `(programa, guia_id, rama_id)`: si otro alumno llega a la misma guía y rama con una frase distinta y no hay ambigüedad, reutiliza la orientación ya generada por `qwen2.5:3b` (con opción de desactivarse si se requiere).
  - `TASK-2.2`: Ajustar `CHAT_NUM_CTX=512` (o `640`) y crear `instalar_kamrui_ubuntu.sh` con el drop-in de `systemd` (`/etc/systemd/system/ollama.service.d/kamrui-e3b.conf`) fijando `OLLAMA_FLASH_ATTENTION=1`, `OLLAMA_KV_CACHE_TYPE=q8_0`, `OLLAMA_MAX_LOADED_MODELS=2`, `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_KEEP_ALIVE=60m` y `OLLAMA_HOST=127.0.0.1:11434`.
  - `TASK-2.3`: Auto-hospedar `Plus Jakarta Sans` (pesos 400/500/600/700 en `woff2`) en `frontend/fonts/` para operación 100% offline en red de aula, reducir `VIEW_FADEOUT_MS` de `1000 ms` a `220 ms`, y optimizar/aligerar el blur de los orbs ambientales (pausar animaciones cuando la pestaña está oculta o durante el scroll).
  - `TASK-2.4`: Ejecutar Opción 2A o 2B según tu elección.
- **Criterios de verificación:**
  - Simulación de 20 consultas parafraseadas sobre 5 temas distintos reduce invocaciones reales a `qwen2.5:3b` en **≥70%** y `fallbacks_por_cola = 0`.
  - Con la red sin salida a internet (LAN pura), el frontend carga sin errores ni peticiones externas en DevTools.

---

### Plan 3: Inteligencia de Búsqueda Multi-Programa y Respuestas de Alto Valor
- **Prioridad:** 🟠 Alta | **Esfuerzo estimado:** Medio (1–2 sesiones) | **Riesgo:** Bajo-Medio
- **Objetivo:** Hacer que el tutor entienda español + inglés de Adobe, tolere errores tipográficos comunes, maneje correctamente los 3 programas y aproveche `qwen2.5:3b` cuando realmente ayuda al estudiante.
- **Archivos afectados:**
  - Crear: `datos/sinonimos_adobe.json`
  - Modificar: `buscador_rag.py`, `servidor_tutor.py`, `frontend/app.js`
- **Tareas concretas:**
  - `TASK-3.1`: Crear `datos/sinonimos_adobe.json` (glosario bilingüe ES↔EN y modismos estudiantiles para Illustrator, Photoshop e InDesign) e integrar **expansión ligera de consulta** antes de BM25F y del escudo anti-alucinaciones (eliminando la penalización de -20% sobre términos en inglés como `clipping mask`, `artboard`, `pen tool`).
  - `TASK-3.2`: Añadir **tolerancia ligera a typos** (distancia de edición 1 para tokens ≥5 letras ausentes del vocabulario, con costo <0.3 ms sobre ~1,500 tokens únicos del corpus).
  - `TASK-3.3`: Detectar menciones explícitas de programa en la pregunta (`"photoshop"`, `"illustrator"`, `"indesign"`, `"ps"`, `"ai"`, `"id"`) cuando el filtro es `"todos"`, e incluir `programa` en `AlternativaGuia`. Además, si el usuario tiene Illustrator seleccionado y no hay match pero existe un match claro (>0.65) en Photoshop o InDesign, sugerir cambiar de programa con un clic.
  - `TASK-3.4`: Mejorar `detectar_rama_recomendada()` soportando sinónimos del glosario y un campo opcional `palabras_clave` por rama en los JSON.
  - `TASK-3.5`: **Modo Desambiguación Inteligente con `qwen2.5:3b`**: cuando `top1 - top2 < 0.06` (dos guías muy cercanas), pasar ambas fichas resumidas (título + 1 línea de propósito) al LLM para explicar brevemente la diferencia y ayudar al alumno a elegir.
  - `TASK-3.6` *(Opcional — aprobar aparte)*: **Mini-consulta contextual sobre el paso activo** (`POST /preguntar/paso`): botón *"Tengo una duda sobre este paso"* que responde en ≤50 palabras usando solo el paso actual, su rescate y el `consejo_profe` (contexto <350 tokens, protegido por el mismo semáforo de cola).
- **Criterios de verificación:**
  - Consultas en inglés (`"clipping mask"`, `"artboard"`, `"eyedropper"`) y con typos (`"ilustrator buscatrasos"`, `"mascara de recrote"`) alcanzan Top-1 correcto sin falsos positivos en consultas fuera de dominio (`"receta de pasta"`, `"instalar minecraft"`).

---

### Plan 4: Evolución del Visor Visual, Controles Multimedia y UX Multi-Programa
- **Prioridad:** 🟠 Alta | **Esfuerzo estimado:** Medio (1–2 sesiones) | **Riesgo:** Bajo
- **Objetivo:** Convertir el visor paso a paso en una herramienta visual aún más clara para aprender Adobe y preparar el flujo multimedia antes de grabar las ~188 animaciones pendientes de Illustrator y las futuras de Ps/Id.
- **Archivos afectados:**
  - Modificar: `optimizar_webp.py` (o renombrar/ampliar a `optimizar_media.py`), `servidor_tutor.py`, `frontend/index.html`, `frontend/app.js`, `frontend/styles.css`
- **Tareas concretas:**
  - `TASK-4.1`: **Soporte dual de video corto `<video>` (MP4/WebM) + imagen (WebP/GIF)** en el visor paso a paso y en el modal de zoom, añadiendo controles limpios para el alumno: **Pausar/Reanudar**, **Reiniciar desde 0** y **Velocidad 0.5× / 1×**.
  - `TASK-4.2`: Unificar `optimizar_webp.py` para exportar al formato elegido (recomendado: MP4 H.264 ultraligero o WebP) y alinear `--auditar` con la extensión real usada en `datos/*.json` (incluyendo soporte de resolución automática `.mp4` → `.webp` → `.gif` en `preparar_media_en_pasos()` para transición sin romper nada).
  - `TASK-4.3`: **Fallback visual enriquecido**: cuando un paso aún no tenga archivo multimedia en disco, mostrar en su lugar un **Breadcrumb interactivo de la ruta** (`Archivo ▸ Exportar ▸ Exportar como`) y el **atajo de teclado en teclas visuales `<kbd>`**, en lugar de un recuadro vacío.
  - `TASK-4.4`: **Preferencia de sistema operativo (`Win` / `Mac`)** en un selector discreto (con auto-detección inicial por `navigator.platform` / `userAgentData`) para mostrar el atajo exacto del alumno en los textos y en la cabecera.
  - `TASK-4.5`: **Correcciones UX multi-programa y streaming**:
    - Filtrar el menú desplegable `"Guías"` por el programa activo (con opción de ver todos y badge `Ai`/`Ps`/`Id` cuando aplique) y añadir filtro rápido **"Solo rescates / problemas"**.
    - Mostrar el conteo real de guías en el selector inicial (con badge sutil *"Próximamente"* en Photoshop e InDesign mientras tengan 0 guías).
    - Añadir `AbortController` + botón *"Detener"* mientras el LLM está transmitiendo por SSE.
- **Criterios de verificación:**
  - Un clip de prueba de 5 s en MP4 pesa <90 KB, permite pausa y cámara lenta 0.5×, y los 10 GIFs existentes siguen cargando igual.
  - Al cambiar de programa en el selector, el menú `"Guías"` refleja inmediatamente solo las guías del programa elegido.

---

### Plan 5: Suite de Evaluación RAG (`pytest`) y Telemetría Docente Anónima
- **Prioridad:** 🟡 Media-Alta | **Esfuerzo estimado:** Medio (1–2 sesiones) | **Riesgo:** Muy bajo
- **Objetivo:** Dejar de ajustar el RAG "a ojo" y darle al profesor datos reales sobre qué preguntan los alumnos y dónde se atoran.
- **Archivos afectados:**
  - Crear: `tests/test_rag_unit.py`, `tests/test_api.py`, `tests/eval_queries.json`, `evaluar_rag.py`, `telemetria.py`, `frontend/admin.html` *(o vista simple en `/admin`)*
  - Modificar: `servidor_tutor.py`, `.github/workflows/deploy-kamrui.yml`
- **Tareas concretas:**
  - `TASK-5.1`: Construir un **dataset dorado de evaluación (`tests/eval_queries.json`)** con ~80–100 casos representativos de estudiantes: preguntas directas, parafraseo coloquial, términos en inglés, typos, bifurcaciones con rama esperada y ~15 preguntas fuera de dominio (para validar el escudo anti-alucinaciones).
  - `TASK-5.2`: Crear `evaluar_rag.py` que reporte automáticamente: **Precision@1**, **Recall@3**, **MRR**, **Tasa de falsos positivos (objetivo: 0%)**, **Precisión de rama sugerida** y **latencia p50/p95** — y tests unitarios `pytest` rápidos (sin requerir Ollama) para correr en cada push de GitHub Actions.
  - `TASK-5.3`: Implementar `telemetria.py` con SQLite local (`WAL mode`, escritura asíncrona no bloqueante, 100% anónima sin PII) registrando consultas fallidas (`encontrado=False`), guías abiertas, rescates activados y saturaciones de cola.
  - `TASK-5.4`: Crear endpoint protegido `/admin/metricas` y vista ligera `/admin` (con el token de `TASK-1.1`) para ver las dudas sin responder, las herramientas más consultadas y el botón seguro de `Recargar guías`.
- **Criterios de verificación:**
  - `pytest` pasa en <3 segundos sin depender de Ollama.
  - `python evaluar_rag.py` establece línea base medible antes y después de cada cambio del RAG (objetivos: `Top-1 >= 90%`, `Recall@3 >= 97%`, `Falsos positivos = 0%`).

---

### Plan 6: Modularización y Expansión Estructurada a Photoshop e InDesign
- **Prioridad:** 🟡 Media (estratégica) | **Esfuerzo estimado:** Medio-Alto (incremental) | **Riesgo:** Bajo
- **Objetivo:** Preparar el código y los esquemas de datos para escalar limpiamente de 124 guías (solo Ai) a ~380 guías (Ai + Ps + Id) sin que el repositorio se vuelva difícil de mantener.
- **Archivos afectados:**
  - Refactor backend: dividir `buscador_rag.py` y `servidor_tutor.py` en paquete `shiro/` (`config.py`, `datos.py`, `indice.py`, `llm.py`, `api.py`, `cli.py`) manteniendo `servidor_tutor.py` y `buscador_rag.py` como puntos de entrada retrocompatibles (sin romper `tutor-adobe.service` ni `deploy-kamrui.yml`).
  - Refactor frontend: dividir `app.js` en ES Modules nativos (`frontend/js/api.js`, `guideViewer.js`, `zoomModal.js`, `catalog.js`, `main.js` — **sin Node, sin npm, sin bundler**) y unificar el SVG de Shiro en un único `<symbol>` reutilizable.
  - Crear: `datos/pasos_base_photoshop.json`, `datos/pasos_base_indesign.json`, esqueletos validados `datos/photoshop.json` y `datos/indesign.json`, y esquema Pydantic `GuiaSchema` dentro de `validar_integridad_datos()`.
- **Criterios de verificación:**
  - `tutor-adobe.service`, `iniciar_tutor.bat` y `.github/workflows/deploy-kamrui.yml` siguen arrancando exactamente igual sin cambios de comando.
  - `validar_integridad_datos()` valida tipos, campos obligatorios, rutas media y referencias cruzadas para los 3 programas.

---

## 5. Matriz de Aprobación Rápida

Marca con `[x]` los planes o tareas que deseas aprobar para la siguiente fase (implementación):

| Plan | Enfoque Principal | Prioridad | Impacto en KAMRUI E3B | Impacto en Estudiantes | Aprobación |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Plan 1** | Seguridad `/recargar` + bugs críticos de RAG/caché | 🔴 Crítica | Alto (estabilidad + CPU) | Muy alto (búsqueda fiel) | `[x] Completado` |
| **Plan 2** | Caché semántica/guía + perfil Ollama Ubuntu + offline LAN | 🔴 Alta | **Muy alto** (-70% carga LLM) | Alto (menos esperas/cola) | `[x] Completado (Opción 2A)` |
| **Plan 3** | Glosario ES↔EN + typos + multi-programa + desambiguación LLM | 🟠 Alta | Neutro/Positivo | **Muy alto** (mejores respuestas) | `[x] Completado` |
| **Plan 4** | Visor `<video>` con pausa/0.5× + fallback visual + Win/Mac | 🟠 Alta | Positivo (-75% tráfico LAN) | **Muy alto** (aprendizaje visual) | `[x] Completado` |
| **Plan 5** | Suite `pytest` + benchmark RAG + panel docente `/admin` | 🟡 Media-Alta | Mínimo (~2 MB SQLite) | Alto (mejora continua real) | `[x] Completado` |
| **Plan 6** | Refactor modular + `pasos_base` de Photoshop e InDesign | 🟡 Media | Positivo (mantenibilidad) | Alto (cobertura Ai + Ps + Id) | `[x] Completado` |

---

## 6. Decisiones Abiertas Antes de Implementar (Brainstorming)

Para ejecutar exactamente lo que necesitas sin asumir preferencias tuyas, estas 5 decisiones definen el rumbo de los planes aprobados:

1. **Formato multimedia definitivo (Plan 4):** Como todavía faltan **188 clips de Illustrator** y todos los de Photoshop e InDesign, ¿prefieres migrar las nuevas grabaciones a **MP4 corto (`<video>` con pausa y cámara lenta 0.5×)** manteniendo compatibilidad con los 10 `.gif` actuales, o prefieres quedarte solo con **WebP animado** / **GIF**?
2. **ChromaDB vs NumPy ligero (Plan 2):** Dado que no agregarás más programas (máx. ~400 guías de Ai + Ps + Id), ¿prefieres **Opción 2A** (reemplazar ChromaDB por `.npz` + JSON para ahorrar ~74 MB RAM y acelerar el arranque) o **Opción 2B** (mantener ChromaDB limpio por si prefieres conservar un vector DB estándar)?
3. **Rol de `qwen2.5:3b` en clase (Planes 2 y 3):** ¿Quieres incluir la **micro-ayuda contextual por paso** (`TASK-3.6`, botón *"Tengo una duda sobre este paso"*) además de la desambiguación entre 2 herramientas, o prefieres mantener el flujo estrictamente de 1 turno por consulta para máxima velocidad en aula?
4. **Conectividad del aula (Plan 2):** ¿Las computadoras de los estudiantes acceden a la KAMRUI por una red local sin salida a internet (haciendo prioritario auto-hospedar las fuentes locales)?
5. **Calendario de Photoshop e InDesign (Planes 4 y 6):** ¿Deseas que mientras se redactan las guías de Photoshop e InDesign el selector inicial muestre una etiqueta discreta *"Próximamente"* (o deshabilitado visualmente), o prefieres empezar pronto con un lote inicial (ej. 20 guías esenciales de cada uno + sus `pasos_base_*.json`)?

---

## Anexo: Comandos Opcionales de Skills (Sin Ejecutar)

Ya tienes instaladas `brainstorming`, `writing-plans`, `create-implementation-plan`, `breakdown-feature-implementation`, `rag-architect` y `ollama-optimizer`. Si en el futuro deseas buscar o añadir otras skills abiertas desde `skills.sh`, puedes aprobar ejecutar:

```powershell
# Buscar skills adicionales de planificación o evaluación
npx skills find brainstorming
npx skills find planning
npx skills find product design
```
