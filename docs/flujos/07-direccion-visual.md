# Dirección visual

Papel y tinta, en blanco y negro, como la landing: filetes finos, esquinas rectas y etiquetas en mono. Reemplaza a la dirección anterior (superficies gris-azuladas, radios grandes y sombras suaves); el test `estilo-prohibido` se eliminó porque prohibía justo lo que esa dirección usaba.

## Principios

- Base neutra, sin tinte de marca: blanco y negro en modo claro, negro y blanco en modo oscuro. Los valores salen de `construirTema` (`packages/shared/src/tema.ts`).
- Todo lleva borde de 1 px (`--linea`: `#d4d4d8` en claro, `#2f2f34` en oscuro): tarjetas, campos, filas de la bandeja, tablas, cajones. Cada consulta de la bandeja es una fila con su borde; la elegida lo lleva en tinta.
- Esquinas rectas: radio de 2 px en controles y tarjetas (`--radius-control`, `--radius-tarjeta`, y la escala de Tailwind `sm` a `3xl`). Solo son redondos los puntos, el conmutador y las barras de medida.
- Sin sombras: las superficies son planas. El foco se marca con contorno, no con relieve.
- Color de la organización solo como acento: ítem activo del menú, logo, botones principales, avatar y burbuja saliente. Sale de la configuración de la organización; el nombre y el color de un cliente no van escritos en el código.
- Tipografía: Geist Variable para el texto y Geist Mono para etiquetas, folios, sellos de estado (cuadrados, en mayúsculas) y atajos. Los títulos van con espaciado apretado.
- Movimiento: transición de pantalla con desvanecido corto; la barra lateral se abre con animación de ancho; gráficos con entrada y elevación al pasar el mouse.

## Estructura

- Barra lateral: riel de íconos de 56 px que se abre solo al pasar el mouse o al enfocarlo con el teclado (hasta 248 px), por encima del contenido, sin empujarlo. El foco por clic no la mantiene abierta; el de teclado sí (`:focus-visible`). Los textos siempre están en el DOM, así el nombre accesible no cambia. Una sola variante: no hay selector de barras ni atajo para colapsarla.
- En móvil (< 768 px) la barra lateral pasa a un cajón que se abre con el botón de menú de la barra superior.
- Barra superior: migas, búsqueda (⌘K) e interruptor claro/oscuro (sin opción "sistema").
- Detalles en cajones pegados al borde derecho, con un solo filete: la conversación en un cajón; la ficha en otro cajón, o al lado de la conversación (preferencia guardada). En el padrón, la ficha en cajón o junto a la lista (preferencia guardada).
- Todas las pantallas comparten título, tamaño y márgenes (`EncabezadoPanel`).

## Ingreso

- Dos columnas. A la izquierda, un panel con grilla fina que se invierte con el modo: negro con letras blancas en claro, blanco con letras negras en oscuro. Lleva el nombre del producto o de la organización elegida, y una ficha con una barra que sube y baja.
- Botón "Entrar" negro (en oscuro, blanco); deshabilitado, solo con filete.
- Al ingresar se muestra una transición de unos 2,8 segundos con el loader de puntos (`CargadorPuntos`) y el nombre de la organización, y después se abre el panel.
- Loaders de Uiverse (MIT) en `componentes/ui/cargador.tsx` y `cargador-puntos.tsx`, con el crédito de autoría en el encabezado de cada archivo. El de diez barras todavía no se usa.

## Landing

- `/` es la landing para visitantes (`pantallas/landing.tsx`, estilo "Papel y tinta"); quien ya tiene sesión pasa directo a su panel según el rol. El ingreso queda en `/ingreso`.
- La barra de navegación no es fija: se va con la página, y un botón fijo "Volver arriba" aparece al bajar. Los enlaces de la barra y del pie llevan a cada sección (`#plataforma`, `#funciones`, `#seguridad`, `#suscripcion`, `#preguntas`, `#contacto`).
- El nombre del producto es provisorio (`[Nombre]`, en `landing-datos.ts`) hasta que se defina. El pie lleva "powered by" con el logo de Tacuara, que enlaza al sitio de Tacuara. Privacidad y Términos todavía no tienen página.

## Confirmaciones

Todo envío o cambio pide confirmación con SweetAlert (`confirmar()` en `lib/alertas.ts`), con el mismo estilo plano: esquinas rectas, filete en tinta, botón de confirmar negro (rojo si es peligroso) y cancelar con filete; salvo los mensajes y notas de los chats. Los cajones y diálogos no se cierran al tocar la confirmación (`dejarPasarAlerta`).

## Gráficos

- Componentes "mono-charts" de Amicro en `src/vendor/amicro/mono-charts`, con su estilo original; solo se les inyectan datos y rótulos.
- Indicadores incluye "Mis gráficos": cada persona elige qué medir (columnas del reporte) y cómo verlo (barras, línea, área, apiladas, dona, torta, dispersión). Se guardan en el navegador por organización y usuario (`localStorage`); pasarlo a la base requiere una migración.
