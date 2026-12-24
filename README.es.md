# Granja de agentes para testear webs (Web Testing Agent Farm)

**Personas simuladas recorren tu web y te cuentan qué está roto, qué confunde y qué no inspira confianza.**

La granja crea un conjunto de personas (una estudiante con prisa, un periodista escéptico, una profesora jubilada desde el móvil, un usuario de lector de pantalla, alguien con mala conexión…). Cada una abre tu web en su propio navegador de Playwright, mira la página, decide qué hacer como lo haría esa persona y anota lo que va mal. Al final, un modelo analista junta todos los hallazgos en un único informe priorizado.

Funciona con **cualquier web** (la tuya, en local o en preproducción). Un proyecto = una carpeta con un `project.json` y una lista de arquetipos de persona.

> 🇬🇧 [Read in English](README.md)

## Qué obtienes

- **N personas reproducibles** (semilla fija) a partir de tus arquetipos: edad, idioma, dispositivo, nivel técnico, paciencia, objetivo, preocupaciones, manías y necesidades de accesibilidad transversales.
- **Un navegador real por persona**: móvil emulado, idioma del navegador, modo oscuro, 3G lento, zoom 200 % / 400 %, «reducir movimiento», solo teclado, vista de lector de pantalla.
- **Un bucle mirar → pensar → actuar**: el agente ve el texto de la página y los elementos pulsables numerados, elige una acción, anota hallazgos (fallo, confusión, accesibilidad, contenido, confianza, rendimiento, móvil, positivo, idea; gravedad 1-4) y al final dice si entendió el producto, si volvería, si lo recomendaría o pagaría, y por qué se fue.
- **Medidas automáticas en cada página**: axe-core (WCAG), errores de consola y de red, desbordamiento horizontal, objetivos táctiles pequeños, controles sin nombre, imágenes sin alt, texto diminuto, tiempos de carga.
- **Un informe conjunto**: prioridades P0-P3 con alcance («7 de 100 personas, sobre todo en móvil»), recomendación, evidencias y capturas; resultados por tipo de perfil, dispositivo, idioma, edad y accesibilidad; embudo de conversión; citas. Archivos: `informe.html`, `informe.md`, `hallazgos.csv`, `agentes.csv`, `datos.json`.
- **Prompts e informe en español o inglés** (`"language"` en `project.json`; añadir un idioma es un solo archivo).

## Primeros pasos (gratis, 2 minutos)

Necesitas Node.js 20+. Esta primera ejecución usa un **cerebro simulado** (`mock`): no cuesta nada y no necesita cuenta.

```bash
git clone https://github.com/raulpfo/web-testing-agent-farm.git && cd web-testing-agent-farm
npm install
npx playwright install chromium        # descarga única del navegador

npm run demo-site &                    # una web falsa con fallos plantados, en http://localhost:4173
FARM_BACKEND=mock node bin/farm.mjs check demo
FARM_BACKEND=mock node bin/farm.mjs run demo --run prueba-1
FARM_BACKEND=mock node bin/farm.mjs report demo --run prueba-1
open runs/demo/prueba-1/informe/informe.html      # (xdg-open en Linux)
```

Con el cerebro simulado las *respuestas* son enlatadas, pero todo lo demás es real: los navegadores, la guardia, axe-core y el informe. Verás que axe detecta los fallos plantados (falta `alt`, bajo contraste, campo sin etiqueta…).

Para usar un **cerebro real**, quita `FARM_BACKEND=mock` (ver [El cerebro](#el-cerebro-de-dónde-salen-los-tokens)). Haz antes un [piloto](#coste) pequeño.

## Úsala como skill de Claude (plugin de Claude Code)

El repositorio es también un plugin de Claude Code con una skill. Instálala y pídele a Claude *«prueba mi web con una granja de agentes»*: primero **te pregunta** por tu público, dónde está expuesta la app, cuentas de prueba o claves, y cuántos agentes crear y cuántos ejecutar en paralelo; luego crea el proyecto en **tu** repositorio, lee tu código para escribir las personas, hace las comprobaciones de seguridad y un piloto, **te pregunta antes de gastar**, lanza la granja y te resume el informe.

```text
/plugin marketplace add raulpfo/web-testing-agent-farm
/plugin install web-testing-agent-farm@web-testing-agent-farm
```

Después, en el proyecto de tu web: *«usa la skill web-testing-agent-farm para probar http://localhost:3000»* (o `/web-testing-agent-farm:web-testing-agent-farm`). Para probarla desde un clon local sin instalar: `claude --plugin-dir ./web-testing-agent-farm`.

Tus proyectos y los resultados quedan en tu propio repositorio (`./agent-farm/`), nunca dentro de la carpeta del plugin, así que actualizar el plugin no los borra. La primera vez hace un `npm install` y la descarga de Chromium.

**Actualizar:** el plugin solo cambia cuando cambia su versión. Si la skill no te hace las preguntas iniciales, probablemente tienes una copia antigua: ejecuta `/plugin marketplace update web-testing-agent-farm` y luego `/plugin update web-testing-agent-farm@web-testing-agent-farm`, y reinicia Claude Code.

## Probar tu propia web

```bash
node bin/farm.mjs init mi-web           # crea ./projects/mi-web desde el ejemplo (privado: git lo ignora)
$EDITOR projects/mi-web/project.json    # baseUrl, nombre, qué sabe un visitante, hitos…
$EDITOR projects/mi-web/archetypes.mjs  # quién visita tu web
node bin/farm.mjs check mi-web          # comprobaciones de seguridad: web viva, cerebro disponible, base de datos correcta…
node bin/farm.mjs profiles mi-web       # ver las personas (gratis, sin navegador)
node bin/farm.mjs pilot mi-web --n 6    # prueba pequeña real + estimación de tiempo y coste de la tanda completa
node bin/farm.mjs run mi-web --n 100 --concurrency 6 --budget 5
node bin/farm.mjs report mi-web --run <id-de-la-ejecución>
```

`<proyecto>` también puede ser una **ruta** a una carpeta en cualquier sitio: `node bin/farm.mjs run ../mi-empresa/granja/tienda`.

Una ejecución se puede **reanudar** (mismo `--run`: se saltan los agentes terminados) y **parar** creando un archivo `STOP` dentro de `runs/<proyecto>/<run>/`. Las ejecuciones se guardan en `./runs`, o donde apunte `FARM_RUNS_DIR`.

Referencia completa de `project.json` y `archetypes.mjs`: **[docs/CONFIG.md](docs/CONFIG.md)** (en inglés; abajo tienes un resumen en español).

## Seguridad

La granja abre muchos navegadores automáticos y rellena formularios. Las reglas de seguridad se aplican **en código**, sin fiarse de los agentes:

| Regla | Qué hace |
|---|---|
| **Solo webs tuyas** | Todo lo que no sea una dirección local (`localhost`, `127.x`, `192.168.x`, `*.test`…) se rechaza salvo que pongas `"ownershipConfirmed": true`. **Úsala solo contra webs que sean tuyas o tengas permiso para probar.** |
| **Orígenes permitidos** | Los agentes solo visitan `allowedOrigins` (por defecto tu `baseUrl`). Lo demás se bloquea y aparece en el informe. |
| **Agentes con sesión iniciada** | Añade un bloque `auth` con cuentas de prueba (login por formulario o API, o una sesión de Playwright guardada para SSO/2FA): la granja inicia sesión una vez por cuenta, guarda la sesión solo en memoria y cada agente arranca ya identificado con el rol que le toca. Las contraseñas vienen de variables de entorno, nunca de archivos. Solo el propio login escribe en el servidor. Ver [`docs/CONFIG.md`](docs/CONFIG.md#login-and-test-accounts-auth). |
| **Las escrituras se simulan por defecto** | Cualquier `POST`/`PUT`/`PATCH`/`DELETE` lo responde la guardia, no tu servidor: no se envían correos, no se crean cuentas, no se cobran tarjetas, no se escribe en la base de datos, no se agotan los límites por IP. Tú decides por ruta qué se responde (`simulate`, un `guard.mjs` propio) o dejas pasar escrituras inofensivas (`allowWritePaths`). `"writes": "allow"` lo desactiva. |
| **Comprobaciones previas** | Antes de arrancar, `check` verifica que el servidor responde y, por ejemplo, que `.env.local` apunta a tu base de datos de **desarrollo** y no a producción. Si algo falla, no se lanza nada. Los secretos nunca se imprimen (solo el host). |
| **Datos ficticios** | Los formularios reciben datos inventados (`@example.com` es un dominio reservado sin buzón). Las contraseñas se ocultan en los datos del informe. |
| **Presupuestos** | `--budget` limita el gasto de una ejecución; cada agente tiene además su propio tope. |

La granja no modifica el código de tu web ni sube nada salvo al proveedor del modelo que elijas (ver abajo).

> **Privacidad:** con un cerebro real, el *texto de cada página que ven los agentes* se envía al proveedor del modelo (Anthropic). No la apuntes a páginas que muestren datos reales de clientes.

## Coste

**En corto:** un estudio completo de 100 agentes costó unos **3 USD** en nuestra ejecución medida, y la mayor parte (unas tres cuartas partes) es el informe final de análisis, no los agentes. Puedes ver una estimación de la parte de los agentes *antes* de gastar.

### Qué cuesta dinero

Cada paso de un agente es una llamada al modelo con la ficha de la persona, los últimos 8 pasos y la página actual (texto, como mucho ~2.600 caracteres, más los elementos numerados). Un agente da hasta `maxSteps` pasos (14 por defecto; en la práctica la media es de 5-10 porque paran cuando consiguen lo que buscaban), más una llamada final para su balance.

```
coste de los agentes ≈ agentes × llamadas por agente × (tokens de entrada × precio de entrada + tokens de salida × precio de salida)
coste del informe    ≈ ~12 llamadas a un modelo mayor (analysisModel); crece con el número de hallazgos
```

### Lo que ha costado en la práctica

Medido con la configuración por defecto (`claude -p`, un modelo tipo Haiku para los agentes y uno tipo Sonnet para el informe):

| Medición | Resultado |
|---|---|
| Un agente | ~10-12 llamadas en la web de demostración, 5-6 en una app local; ~20-30 k tokens de entrada y ~6 k de salida; **≈ 0,006-0,007 USD** y 1-2 minutos |
| Una tanda completa de 100 agentes (web real, misma configuración) | 756 llamadas, **0,72 USD**, 22 minutos con 8 en paralelo |
| Informe con 2 agentes | 4 llamadas, **0,24 USD** |
| Informe con 6 agentes | 7 llamadas, **0,58 USD** |
| Informe con 100 agentes (2.050 hallazgos) | 11 llamadas, **2,41 USD** |
| **Un estudio completo: 100 agentes + informe** | **≈ 3,1 USD** (0,72 los agentes + 2,41 el informe), unos 25 minutos |

El informe cuesta mucho más por llamada porque envía todos los hallazgos a un modelo mayor y crece con el número de hallazgos (2.050 en la tanda de 100): es la parte que conviene vigilar. **Haz siempre un `pilot` primero**: lanza unos pocos agentes y muestra una proyección (tokens, USD, minutos) para la tanda completa. Si solo quieres estadísticas, `report --no-llm` genera tablas, embudo, resultados de axe y capturas **gratis**.

### Cómo mantenerlo bajo

| Palanca | Efecto |
|---|---|
| `--n` | Número de agentes. Empieza con 6-15. |
| `maxSteps` / `--steps` | Tope de pasos por agente (14 por defecto). |
| `model` / `analysisModel` | Usa el modelo más pequeño que siga bien el formato JSON para los agentes; gasta más solo en el análisis. |
| `--budget <usd>` | Tope duro de una ejecución (5 USD por defecto): al superarlo no arranca ningún agente más. Cada agente tiene además su tope (0,25 USD). |
| `FARM_EFFORT=low` | Valor por defecto: cuánto «piensa» cada paso. |
| `report --no-llm` | Informe gratis sin el modelo analista. |
| `FARM_BACKEND=mock` | Ensayos gratis de todo el proceso. |

`--concurrency` cambia lo rápido que acaba y lo fácil que es chocar con límites de uso, **no** lo que cuesta.

### Quién paga: tu suscripción o tu clave de API

- **Backend `claude-cli` (por defecto):** usa la sesión de Claude Code que ya tienes en tu máquina. Cada llamada informa de un coste en dólares *equivalente*. Si inicias sesión con una suscripción no se factura por token, pero **cuenta contra tus límites de uso** (100 agentes son muchas llamadas: usa un piloto para verlo). Si inicias sesión con una clave de API, se factura a esa clave.
- **Backend `anthropic-api`:** se factura a tu clave de API. Debes indicar un precio por modelo para que los presupuestos funcionen; la granja nunca da precios por supuestos porque cambian (consulta <https://www.anthropic.com/pricing>):

```bash
export FARM_BACKEND=anthropic-api
export FARM_ANTHROPIC_API_KEY=...        # solo se lee del entorno, nunca de un archivo
export FARM_PRICES='{"claude-haiku-5-5":{"in":1,"out":5},"claude-sonnet-5-5":{"in":3,"out":15}}'   # $ por millón de tokens: TUS números
```

(o `"pricing"` en `project.json`).

## El cerebro: de dónde salen los tokens

| `FARM_BACKEND` | Qué es |
|---|---|
| `claude-cli` (por defecto) | Ejecuta `claude -p` (Claude Code en modo no interactivo) **sin herramientas ni contexto de proyecto**, en una carpeta temporal vacía. No necesita clave; usa tu Claude con sesión iniciada. |
| `anthropic-api` | Llama directamente a la API de Anthropic. Necesita `FARM_ANTHROPIC_API_KEY` y precios (ver arriba). |
| `mock` | Sin red, respuestas enlatadas, coste cero. Para probar el proceso y para los tests. |

Otras variables de entorno: `FARM_EFFORT` (`low`|`medium`|`high`, por defecto `low`), `FARM_RUNS_DIR`, `CLAUDE_BIN` (ruta de `claude`), `FARM_VERBOSE=1` (muestra el progreso), `FARM_MAX_TOKENS` (tope de salida en modo API).

## Configuración por proyecto (resumen)

Cada proyecto es una carpeta con `project.json` y `archetypes.mjs` (y, opcionalmente, `guard.mjs`). En `project.json`, cualquier texto admite `${VARIABLE}` o `${VARIABLE:-valor}` para no escribir rutas o direcciones fijas.

| Campo | Para qué |
|---|---|
| `name`, `baseUrl`, `entryPath` | Qué web y por dónde entran. |
| `language` | Idioma de los prompts y del informe (`en`, `es`). |
| `visitorIntro`, `productContext` | Lo que sabe una persona al llegar; qué producto es y a quién va dirigido. |
| `groups` | Nombres legibles de los grupos del informe (`{ "alumnos": "Alumnado" }`). |
| `a11y` | Cuántas personas con cada necesidad de accesibilidad (`{ "screenreader": 2, "keyboard": 2 }`). |
| `milestones` | Hitos del embudo: por URL, por texto visible, por clic o por petición simulada. |
| `writes`, `simulate`, `allowWritePaths`, `guard` | Qué hacer con las peticiones que escriben (ver Seguridad). |
| `preflight` | Comprobaciones previas: servidor vivo, base de datos de desarrollo… |
| `model`, `analysisModel`, `pricing`, `maxSteps`, `defaults` | Modelos, precios y límites por defecto. |
| `ownershipConfirmed`, `allowedOrigins` | Permiso para webs no locales; orígenes visitables. |

Descripción completa con ejemplos en [docs/CONFIG.md](docs/CONFIG.md).

## Cómo funciona

```
profiles   arquetipos + semilla ──► N personas (nombre, edad, idioma, dispositivo, necesidades, objetivo, preocupaciones…)
agent      lanza un navegador por persona ──► repite: observar página → el modelo decide → actuar
guard      toda petición pasa por la guardia: ¿origen ajeno? ¿escribe? ──► bloquea / simula / deja pasar
report     hallazgos + medidas ──► el modelo analista agrupa por segmento ──► prioridades, evidencias, capturas
```

Modos de accesibilidad: lector de pantalla (el agente solo recibe el árbol de accesibilidad), solo teclado (sin clic; ve si hay indicador de foco), baja visión (zoom 200 % / 400 %), temblor (ve el tamaño de los objetivos), dislexia, TDAH, sensibilidad al movimiento.

La estructura de carpetas está en el [README en inglés](README.md#project-layout).

## Límites que conviene recordar

- Son personas **simuladas** por un modelo de lenguaje: detectan fallos, confusiones y carencias rápido y a escala, pero **no miden intención real de compra** ni sustituyen pruebas con usuarios reales.
- Los agentes leen texto y estructura, no píxeles: el diseño visual, el color y el contraste se cubren con las medidas automáticas (axe), no con su opinión.
- Lo que un agente afirma es una **hipótesis**: conviene verificar cada hallazgo grave en la web antes de actuar. (Durante el desarrollo se cazó así un falso positivo del propio arnés.)
- En servidores de desarrollo (`next dev`…) la primera carga de cada página compila y es lenta: los tiempos de carga no son los de producción.
- Los pagos, el correo y las zonas con sesión iniciada no se ejercitan: la guardia los simula o los agentes no pasan del registro.

## Desarrollo

```bash
npm test      # tests gratuitos: unitarios + una ejecución completa con el cerebro simulado
```

El JSON que intercambian los agentes y el informe (`tipo`, `gravedad`, `accion`, `veredicto`…) usa claves en español por razones históricas. Es un formato estable compartido por todos los idiomas y las ejecuciones ya guardadas siguen funcionando, así que no se traduce; solo se traduce el texto que leen las personas.

Añadir un idioma: copia `src/i18n/en.mjs` a `src/i18n/<código>.mjs`, tradúcelo y regístralo en `src/i18n/index.mjs`.

## Licencia

[MIT](LICENSE): libre para usar, copiar, modificar y distribuir, también con fines comerciales.
