# Backlog

Tareas pendientes. Las dos primeras secciones llevan un orden acordado (primero cerrar la herramienta para un modelo único, después el siguiente alcance); el resto, sin orden de entrega cerrado. Lo que está **verificado** y lo que no está en [`limitations.md`](limitations.md); lo ya entregado, en [`../CHANGELOG.md`](../CHANGELOG.md).

## Cuando terminen los desarrollos en curso
- [ ] **Tabla «Métrica desglosada por los campos que participan en su cálculo»: el valor se repite en cada fila.** Petición del mantenedor, a partir de un caso real.

  **Síntoma.** Con una métrica cuya fórmula filtra por algunos de los mismos campos que la tabla agrupa, la tabla muestra todas las combinaciones de esos campos, pero la columna de la métrica repite el mismo valor oficial en las filas, en vez de repartirse entre las combinaciones.

  **Causa (análisis de la fórmula; no se reprodujo en vivo).** Un `CALCULATE` **sustituye** el filtro de cada columna que nombra, de modo que una fila de otro grupo vuelve a calcular lo mismo. No es un fallo de la tabla: es lo que la fórmula pide. Una medida con filtros propios no se puede desglosar por esos mismos campos sin reescribirla.

  **Medición** (un modelo de producción de 180 métricas, análisis de texto heurístico): el 43 % (79) admitiría una versión derivada por fila con seguridad (agregaciones simples, `CALCULATE` sobre medidas simples con filtros sencillos, sumas de medidas simples). El resto (86) lleva `DIVIDE`, `FILTER`, `ALL`, `VAR/IF`, `SELECTEDVALUE`…, y ningún porcentaje es derivable: un ratio por fila no es el ratio del total repartido y las filas no suman el valor oficial. Además, 15 métricas dependen de un grupo de cálculo de formato y ya están marcadas `manual`.

  **Opciones estudiadas.**
  - **A. Valor derivado por fila** (la métrica restringida a cada combinación): es lo que se espera ver, pero exige reescribir la fórmula y solo es fiable en las derivables. Una cifra derivada presentada como si fuera la oficial es el peor fallo para una herramienta de validación.
  - **B. Recuento de registros por combinación**: siempre correcto y automático, pero no es la métrica.
  - **C. Valor oficial una sola vez, sin repetirlo en cada fila**: fiel y sencillo, pero no responde a «¿cómo se reparte?».

  **Recomendación (sin implementar).** B para todas las métricas, A solo cuando se pueda derivar con seguridad y rotulada «versión derivada», una **comprobación de que las filas suman el total oficial** (con aviso si no) y «valor por fila no disponible» en ratios y complejas. Antes de construirlo, **hacer un prototipo** con una métrica simple contra un modelo real: generar a mano la versión derivada, ejecutarla en Desktop y comprobar que suma el valor oficial.

  **Mínimo viable alternativo:** un aviso visible junto a la tabla («el valor se repite porque la fórmula filtra por estos campos»). **Hecho** en la plantilla 0.2.1 (ver `CHANGELOG.md`); el resto sigue pendiente.

  **Qué no se sabe todavía:** si la derivación automática funciona sobre un caso real, si las filas derivadas suman el valor oficial y qué fracción de las derivables lo cumple. El análisis con el caso real está en `docs/internal/` (no publicado).

  **Decisión del mantenedor (22-dic-2026): se hará la opción A (valor derivado por fila).** Motivo: el resultado es una **validación funcional con el cliente**, que debe poder ver cómo se reparte la métrica entre las combinaciones de campos. No hace falta que cada cifra coincida con el cálculo DAX literal de la medida; **el criterio de aceptación es que las filas sean coherentes con el valor total que muestra la tarjeta de la métrica** (es decir, que sumen ese total).
  Lo que esta decisión deja **abierto** (a resolver antes o durante el prototipo; no está decidido):
  - Cómo se rotula la columna para no hacerla pasar por la medida oficial (propuesta: «versión derivada», como ya recomendaba el análisis).
  - Qué se hace con las métricas **no derivables** (ratios, `DIVIDE`, `ALL`, `VAR/IF`, `SELECTEDVALUE`...): un ratio por fila no es el ratio del total repartido y no suma. Opciones: «valor por fila no disponible», recuento de registros (B) o el valor oficial una sola vez (C).
  - Qué ocurre cuando las filas **no suman** el total de la tarjeta: aviso visible en el informe, no silencio.
  - Cómo se calcula la suma de control (medida aparte frente a fila de total de la tabla) y cómo se comporta con los filtros del informe.
  Orden previsto: (1) prototipo a mano con una métrica simple contra un modelo real, ejecutado en Desktop, comprobando que suma el valor de la tarjeta; (2) medir qué fracción de las métricas lo cumple; (3) automatizar la derivación solo en las seguras; (4) tests, documentación y capturas.

## Próximo alcance: supervisión de áreas de trabajo
**Cuándo:** cuando esté cerrada la primera versión de la herramienta para **un único modelo de datos** (incluida la tabla de desglose anterior). El criterio exacto de «cerrada» se acuerda con el mantenedor; hoy se entiende como: la tabla de desglose entregada y verificada, y revisadas las comprobaciones pendientes de aspecto que se decidan mantener.

**Idea (acordada con el responsable del proyecto, 22-dic-2026).** La herramienta ya sabe conectarse a la API de Power BI y leer un modelo publicado en un área de trabajo (solo lectura, desde la v0.2.0). El siguiente salto es que **se conecte a un área de trabajo completa y la supervise**, no solo valide un modelo. El objetivo es que el desarrollo **escale** y gane valor más allá de la validación de métricas.

**Qué se sabe y qué no.**
- **Decidido:** el sentido (de un modelo a un área de trabajo) y que va después de cerrar la herramienta de modelo único.
- **Por definir:** en qué se transforma la herramienta y **qué conviene obtener del área y mostrar**. Todavía no hay requisitos. Lo que sigue son **hipótesis a validar con el responsable del proyecto**, no compromisos:
  - Inventario del área: modelos semánticos, informes, páginas, conjuntos de datos y su relación (qué informe usa qué modelo).
  - Estado de actualización: historial de refrescos, fallos, programaciones (la API y las herramientas ya exponen historial y programación de refresco).
  - Calidad de los modelos: resumen de medidas, tablas, relaciones y modo de almacenamiento por modelo, reutilizando la inspección y el catálogo actuales.
  - Comparación entre entornos (desarrollo, pruebas, producción), en línea con el aviso de desfase ya anotado en «Modelos publicados».
  - Validación de métricas modelo a modelo, reutilizando la tubería actual.
- **Preguntas abiertas:** quién consume el resultado (equipo técnico, responsable, cliente) y en qué formato (informe de Power BI, documento, ambos); con qué frecuencia; qué permisos se tienen sobre el área y si bastan para lo que se quiere mostrar; tamaño máximo de áreas y límites de la API.

**Lo que ya existe y se reutiliza.** Resolución de área y modelo por nombre o GUID, descarga de la definición por la API, sondeo de permisos (completo / sin fórmulas / bloqueado), guardia de solo lectura, verificación TLS con `--ca-bundle`, pipeline de inspección, catálogo y generación del informe.

**Principios que se mantienen.** Solo lectura sobre el origen; evidencia honesta (no afirmar lo que no se ha comprobado); ninguna información del cliente en el repositorio público; una denegación de permisos solo significa «con esta cuenta, ahora, no».

**Riesgos a tener presentes.** Con más modelos por ejecución crecen el tiempo y el volumen de llamadas a la API; hay cuentas con permisos distintos en cada modelo del área (el sondeo se hace por modelo); y la verificación de varios modelos y de otros tenants sigue **sin probar** (ver «Modelos publicados»).

**Primeros pasos cuando se retome.** (1) Reunión de requisitos con el responsable para fijar qué se quiere ver; (2) listar el contenido de un área de prueba con la API en solo lectura y ver qué datos se obtienen realmente con los permisos disponibles; (3) decidir el formato de salida; (4) definir el alcance mínimo de una primera versión y anotarlo aquí.

## Aspecto y diseño
Hecho en el rediseño visual (ver `CHANGELOG.md`): sistema de diseño con tokens, tema propio, navegador de páginas, capturas en `docs/img/`.
- [x] ~~Nombre de métrica largo en la tarjeta «Métrica seleccionada»~~: resuelto mostrándolo en una tabla de una columna (ajusta el texto). Queda el corte con «…» en el segmentador y en la cabecera del desglose.
- [ ] **Sangría de la fórmula DAX**: la celda de tabla no conserva los espacios iniciales. Descartado con evidencia: los espacios Unicode (el motor DAX los rechaza con `Invalid token`) y los tabuladores (el motor los acepta pero la celda no los muestra). Solo quedaría explorar otro tipo de visual.
- [x] ~~Panel «Filtros» en vista de lectura~~: verificado en el servicio (22-dic-2026, informe sintético publicado en «Mi área de trabajo», sin pulsar «Editar»): no aparece en ninguna de las dos páginas, el informe ocupa todo el ancho y no hay botón de filtros. En edición sí aparece (esperado).
- [x] ~~Estado «hover» del navegador de páginas~~: comprobado por una persona en Desktop (cambia de aspecto, se distingue del reposo, legible).
- [x] ~~Contraste de colores~~ medido (WCAG): todos los textos cumplen (mínimo 4,5; títulos y cifras grandes, 3). Único par bajo: el borde de las tarjetas sobre el lienzo (1,14 frente a 3 para componentes no textuales), decorativo; queda así a propósito.
- [x] ~~Texto alternativo~~ en todos los visuales (`general.altText`).
- [x] ~~Alto contraste del sistema y lector de pantalla~~: comprobados por una persona en el servicio (Narrador con `Tab`: funciona; alto contraste: texto legible). Falta una revisión detallada elemento a elemento si se quiere certificar accesibilidad.
- [ ] **Orden de tabulación**: corregido en la v0.4.0 (`tabOrder` de mayor a menor en el orden de lectura) tras ver que iba al revés en el servicio. **Falta verificarlo**: abrir el informe regenerado en el servicio y pulsar `Tab`: debe ir de la cabecera a la nota.
- [x] ~~Fórmula DAX en blanco en el servicio~~ (hallada el 22-dic-2026): `INFO.VIEW.MEASURES()` no devolvió `[Expression]`. Resuelto en la v0.3.3 con una copia guardada de la fórmula como respaldo. **Comprobado en el servicio** (22-dic-2026): la fórmula se ve para todas las métricas.
- [x] ~~Páginas ocultas y navegador en el servicio~~: verificado (22-dic-2026, informe sintético a 1920×1080 en el servicio): los botones y la navegación funcionan. Decisión del mantenedor: ocultar las páginas y navegar con los botones, pensando en las páginas futuras. Queda abierto qué hace el servicio con **todas** las páginas ocultas (la primera se deja visible) y revisar el navegador cuando haya más páginas (reparte su anchura fija entre todos los botones, en una sola fila).
- [ ] Otras tipografías, otras proporciones (4:3, vertical) y tamaños fuera de 1280-1920 px. Hecho: **1920×1080** (`--page-size`, escala entero el diseño; comprobado en Desktop con capturas del sintético). Con más de dos páginas habrá que revisar el navegador (reparte su anchura fija entre todos los botones, en una sola fila).
- [ ] Alinear cifras a la derecha en las cabeceras de las tablas cuyas columnas elige un parámetro de campo (hoy: cabecera a la izquierda, cifras a la derecha).
- [x] ~~Automatizar la captura de las páginas~~: `scripts/capture_pages.py` (recarga, captura y recorta al lienzo; solo biblioteca estándar; probado con el sintético a 1920×1080). Sigue siendo una ayuda visual, no una prueba.

## Modelos publicados
- [ ] **Informe «solo nombres y valores»** cuando el modelo es visible pero su definición está denegada (`no-formulas`): generar un modelo compuesto sobre el publicado. Hoy la tubería se detiene. Una prueba manual funcionó; falta generarlo y verificarlo, y asumir que no habrá fórmulas (las medidas remotas son `EXTERNALMEASURE`).
- [ ] **Verificar el modo `no-formulas`** con una cuenta de solo lectura (hoy solo con servicio simulado).
- [ ] **Aviso de desfase** entre un PBIP local y el modelo publicado: comparar medidas y avisar de las que difieren.
- [ ] **Aclarar la discrepancia de permisos**: `getDefinition` funcionó mientras `INFO.VIEW.MEASURES()` devolvía las medidas sin fórmula, y la documentación de Microsoft dice que ambas exigen escritura. **Reproducida en el servicio** (22-dic-2026): con la cuenta propietaria en «Mi área de trabajo» la fórmula también llegó vacía. La causa sigue sin explicar; mientras tanto el informe lleva una copia guardada de la fórmula (v0.3.3).
- [ ] Probar con cuentas invitadas de otros tenants y con modelos muy grandes (el tiempo máximo de espera de la operación es 180 s).

## Asistentes de IA
- [ ] Probar las skills y `AGENTS.md` con **Codex** y **Claude Code** (hoy solo contrastado con su documentación).
- [ ] Definición de «agente» para cada herramienta que lo admita (su formato y carpeta son propios de cada una).
- [ ] Ejecutar la tubería completa dentro de una sesión del asistente (requiere permisos de herramientas).

## Calidad
- [ ] Segundo y tercer modelo ajenos con **DirectQuery** para ampliar la cobertura de la tubería.
- [ ] Validar el esquema JSON remoto de PBIR cuando haya red (hoy solo validación estructural).
- [ ] Servicio de Power BI, RLS y usuarios distintos del propietario (`INFO.VIEW.MEASURES()` y medidas ocultas).
