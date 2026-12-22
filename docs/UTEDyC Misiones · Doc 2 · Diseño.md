&#91;image: tacuara · Doc 2 · Diseño · Colores, letras y piezas\]

# Diseño: colores, letras y piezas

19 dic 2026 · @Hernán Gonzalez

El panel usa la identidad de Tacuara como base y deja que cada organización ponga su logo y su color principal. Es una herramienta de trabajo de muchas horas: prioriza lectura, densidad ordenada y estados claros por sobre la decoración.

## Principios

1. **La bandeja primero.** La pantalla principal es la bandeja; todo lo demás está a un clic.
2. **El estado se ve sin leer.** Estado, prioridad, canal y plazo se reconocen por color y forma antes que por texto.
3. **Nada urgente se esconde.** Urgentes y vencidas van arriba y con acento.
4. **Una sola voz.** El tono de los textos de la interfaz es claro, en voseo y sin jerga.
5. **Accesible.** Contraste AA como mínimo, todo usable con teclado y foco visible.

## Colores

### Marca (Tacuara)

| Token | Hex | Uso |
| --- | --- | --- |
| `verde-tacuara` | `#3D6E05` | Color principal por defecto: botones primarios, selección, encabezados |
| `verde-medio` | `#629A27` | Estados positivos, hover del principal |
| `verde-profundo` | `#234D09` | Texto sobre fondos claros de marca, barra lateral |
| `verde-claro` | `#CFE3B4` | Fondos de selección y resaltados suaves |
| `naranja` | `#D95B33` | Acento: nuevo, sin asignar, llamadas a la acción secundarias |
| `crema` | `#FAEEDD` | Fondos de tarjetas destacadas y paneles laterales |
| `oscuro` | `#1C2812` | Texto principal |
| `grafito` | `#2D2D2B` | Pie, barra superior oscura |

### Neutros

| Token | Hex | Uso |
| --- | --- | --- |
| `neutro-0` | `#FFFFFF` | Fondo de la aplicación |
| `neutro-50` | `#F7F6F2` | Fondo de la bandeja y de filas alternas |
| `neutro-200` | `#E4E2DA` | Bordes y separadores |
| `neutro-500` | `#8A887F` | Texto secundario, marcas de tiempo |
| `neutro-700` | `#4A4943` | Texto de apoyo |

### Semánticos

| Token | Hex | Uso |
| --- | --- | --- |
| `urgente` | `#B3261E` | Prioridad urgente, errores, ventana vencida |
| `alerta` | `#C98A0A` | Ventana por vencer (menos de 3 horas), plazo de área próximo |
| `ok` | `#629A27` | Resuelta, entregado, validado |
| `info` | `#2F6B8F` | Información neutra, enlaces |

Cada organización define `color-org` (su color principal) y su logo; si no lo define, se usa `verde-tacuara`. El sistema verifica que el texto blanco sobre `color-org` cumpla contraste AA y, si no, usa texto oscuro.

### Estados de una consulta

| Estado | Color | Forma |
| --- | --- | --- |
| Nueva | `naranja` | Punto lleno |
| En atención | `verde-tacuara` | Punto lleno |
| Derivada | `info` | Flecha |
| Escalada | `urgente` | Triángulo |
| Respuesta del área | `verde-medio` | Flecha de vuelta |
| Esperando afiliado | `neutro-500` | Reloj |
| Resuelta | `ok` | Tilde |
| Cerrada | `neutro-700` | Círculo vacío |

El color nunca es la única señal: cada estado lleva su forma y su nombre.

## Tipografía

| Uso | Fuente | Tamaño / peso |
| --- | --- | --- |
| Interfaz y texto | Inter | 14 px / 400; 13 px en listas densas |
| Títulos de pantalla | Inter Display | 20 px / 700 |
| Títulos de sección | Inter | 16 px / 600 |
| Nombres en la bandeja | Inter | 14 px / 600 |
| Datos y códigos (DNI enmascarado, IDs, horas) | IBM Plex Mono | 12–13 px / 400 |
| Etiquetas en mayúscula (estados, canales) | IBM Plex Mono | 11 px / 500, espaciado 0,06 em |

Interlineado 1,45 para texto y 1,25 para listas. Los mensajes del chat usan 14 px con interlineado 1,5.

## Espacios y formas

- **Espaciado:** escala de 4 px (4, 8, 12, 16, 24, 32, 48).
- **Radios:** 6 px en botones y campos, 10 px en tarjetas y burbujas, sin radios en tablas.
- **Bordes:** 1 px `neutro-200`; sin sombras salvo en menús y diálogos (sombra suave única).
- **Íconos:** Lucide, 16 px en listas y 20 px en botones; canales con su ícono propio y su nombre.
- **Figuras de marca** (círculo, cuadrado, triángulo, rombo de Tacuara): solo en pantallas vacías, inicio de sesión y página de alta; nunca en la bandeja.

## Pantallas

### Bandeja (tres columnas)

| Columna | Ancho | Contenido |
| --- | --- | --- |
| Lista de conversaciones | 340 px | Filtros arriba; cada fila con canal, nombre, último mensaje, estado, prioridad y tiempo restante |
| Conversación | flexible | Mensajes agrupados por consulta, separadores de consulta, notas internas en `crema`, compositor abajo |
| Ficha | 320 px | Datos del padrón, consentimientos, consultas anteriores, etiquetas, preferencia de contacto |

### Otras pantallas

- **Panel de área:** solo la lista de consultas derivadas y el detalle con la respuesta; sin acceso a la bandeja.
- **Avisos:** editor con vista previa del mensaje como se ve en WhatsApp, selección de grupo, costo estimado y contador del cupo.
- **Tablero:** indicadores arriba en tarjetas, gráficos de tiempos por área y tema, tabla de vencidas.
- **Configuración:** temas, áreas, plazos, horario, respuestas preparadas, textos de consentimiento, marca.
- **Página de alta y validación:** pública, móvil primero, con la marca de la organización y una sola tarea por pantalla.

## Piezas

| Pieza | Comportamiento |
| --- | --- |
| Fila de conversación | Ícono de canal, nombre, extracto de una línea, insignia de estado, etiqueta URGENTE si aplica, contador de ventana |
| Contador de ventana | Verde con más de 3 h; `alerta` con menos de 3 h; `urgente` y “Solo plantilla” al vencer |
| Separador de consulta | Línea con tema, estado y responsable; clic para cambiar de consulta |
| Compositor | Texto, adjuntos, respuestas preparadas con `/`, nota interna con un interruptor |
| Insignia de estado | Forma + color + nombre en mayúsculas mono |
| Diálogo de derivación | Área, responsable sugerido, plazo, nota interna obligatoria |
| Tarjeta de consentimiento | Atención y avisos por separado, con fecha y origen |
| Aviso de error | Franja `urgente` con qué pasó y qué hacer, nunca un código suelto |
| Estados vacíos | Figura de marca y una frase que dice qué hacer |

Se construyen sobre shadcn/ui con estos tokens; no se agregan componentes de otra librería.

## Atajos de teclado

| Atajo | Acción |
| --- | --- |
| `J` / `K` | Conversación siguiente / anterior |
| `R` | Responder |
| `N` | Nota interna |
| `D` | Derivar |
| `E` | Marcar como resuelta |
| `/` | Respuestas preparadas |

## Textos

- Voseo y frases cortas: “Derivá la consulta”, “No hay consultas vencidas”.
- Botones con verbo: “Enviar aviso”, no “Aceptar”.
- Fechas relativas en la bandeja (“hace 12 min”) y absolutas en la ficha (19/12/2026 14:05, hora de Argentina).
- Mensajes al afiliado: cálidos, sin siglas internas y siempre con el nombre de la organización.

## Responsive

Escritorio primero (desde 1280 px con tres columnas). En tablet, la ficha pasa a un panel deslizable. En el celular, la operadora puede leer y responder con una columna por vez; la configuración y el tablero se usan desde escritorio. La página de alta es móvil primero.

## Documentos del proyecto

- [Propuesta · Canal de atención por WhatsApp](https://claude.ai/artifact/VKBixzz9T3t3facsiPMn4v)
- [Doc 1 · Producto (PRD)](https://claude.ai/artifact/AuE54WFGdsqBdx1pgKyPa8)
- [Doc 2 · Diseño](https://claude.ai/artifact/3czSkiZUUFsAoNQLAi4Ene)
- [Doc 3 · Arquitectura](https://claude.ai/artifact/KcBHS1NKahM1ca2q6D4LHd)
- [Doc 4 · Base de datos](https://claude.ai/artifact/CYEFswsr2XaW72jkKM5HHp)
- [Doc 5 · Seguridad](https://claude.ai/artifact/EsZ4u1XYHYLuKJL9WyK9gE)
- [Doc 6 · Estilo de código](https://claude.ai/artifact/GtdopVCExpc8Pep8odQKqs)
- [Doc 7 · Pruebas](https://claude.ai/artifact/WWgLxWWbRkkE6TmNjvdsVe)
- [Doc 8 · AGENTS.md](https://claude.ai/artifact/Y2e8bKgdbBtcyvy8KW4bgX)

&#91;image: tacuara · Un solo equipo · Tu proyecto, bien sostenido · tacuara.com.ar\]
