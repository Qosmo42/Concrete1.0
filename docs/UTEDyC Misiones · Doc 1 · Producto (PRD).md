&#91;image: tacuara · Doc 1 · Producto (PRD) · Qué construimos\]

# Producto: plataforma de atención por mensajería

19 dic 2026 · @Hernán Gonzalez

Una bandeja de atención que permite que una sola operadora sostenga el vínculo con 1.200 afiliados de UTEDyC Misiones por WhatsApp, Instagram y Facebook, con derivación a áreas, consentimiento registrado y avisos directos. El primer cliente es UTEDyC; el producto se construye desde el inicio para servir a otras organizaciones con socios.

## Problema

La comunicación con los afiliados dependía de una persona que conocía a todos y a todas las áreas. Al no estar, los mensajes se pierden, nadie sabe quién respondió qué y las áreas no tienen un circuito para recibir consultas. Hoy la atención por WhatsApp no tiene registro, ni plazos, ni forma de traspasarse a otra persona.

## Para quién

| Usuario | Qué necesita | Qué ve |
| --- | --- | --- |
| Afiliado | Consultar y recibir avisos por el canal que ya usa | Solo WhatsApp, Instagram o Facebook; nunca el sistema |
| Operadora titular | Atender todo sin perder mensajes | Bandeja completa, fichas, derivaciones, avisos |
| Operadora suplente | Reemplazar a la titular sin perder contexto | Lo mismo que la titular |
| Responsable de área | Recibir solo lo suyo y responder | Las consultas derivadas a su área |
| Administración institucional | Decidir sobre escalamientos y configurar | Configuración, escalamientos, auditoría |
| Comisión directiva | Saber cómo funciona la atención | Indicadores, sin contenido de conversaciones |
| Tacuara (plataforma) | Dar de alta organizaciones y operar el servicio | Panel de organizaciones, uso y monitoreo |

## Objetivos y métricas

| Objetivo | Métrica | Meta inicial |
| --- | --- | --- |
| Ningún mensaje sin responder | Consultas vencidas sin respuesta | 0 por semana |
| Respuesta rápida | Tiempo hasta la primera respuesta en horario | Menos de 2 horas hábiles |
| Áreas que responden | Derivaciones respondidas en plazo | Más del 90 % |
| Canal adoptado | Afiliados con alta validada | 40 % del padrón a 3 meses |
| Calidad de atención | Consultas resueltas en el primer contacto y reabiertas | Se mide desde el lanzamiento |
| Continuidad | La suplente puede atender sin capacitación extra | Probado antes de la entrega |

## Alcance

### Etapa 1 · Lanzamiento (enero 2027)

- Bandeja de WhatsApp con conversaciones, varias consultas por afiliado, estados, prioridad, notas internas, respuestas preparadas y contador de la ventana de 24 horas
- Ficha del afiliado cruzada con el padrón importado
- Menú de temas al primer mensaje y clasificación
- Dos consentimientos separados y validación de identidad en una página web
- Derivación a áreas por correo desde el sistema
- Respuesta automática fuera de horario
- Roles: titular, suplente y administración
- Auditoría y copias de seguridad

### Etapa 2 · Febrero

- Panel de áreas con plazos, vencimientos y escalamiento
- Circuito de revisión: el área responde, la operadora revisa y envía
- Avisos directos por plantilla con grupos, cupo mensual y seguimiento
- Base de conocimiento institucional
- Tablero de indicadores y acceso de solo indicadores para la comisión

### Etapa 3 · Marzo

- Mensajes directos de Instagram y Facebook Messenger en la misma bandeja
- Ajustes con datos reales de uso
- Sugerencia automática de tema (siempre confirmada por la operadora)
- Reportes para la comisión

### Fuera del alcance

- Respuestas automáticas con IA: todas las respuestas las escribe una persona
- Envíos masivos de marketing y listas de difusión de la app (la coexistencia las desactiva)
- Comentarios y publicaciones de redes (siguen a cargo de la persona de redes)
- Turnos, encuestas, carnet digital, gestión de beneficios y aplicación móvil
- Integraciones con obra social, cuotas o padrón nacional

## Canales

| Canal | Uso | Regla de Meta que condiciona el diseño |
| --- | --- | --- |
| WhatsApp (Cloud API en coexistencia) | Atención y avisos directos | Texto libre solo dentro de las 24 horas del último mensaje; fuera, plantillas aprobadas |
| Canal de WhatsApp | Novedades generales | Público y unidireccional; no se sabe quién lo sigue |
| Instagram y Messenger | Mensajes directos | 24 horas, o 7 días con la etiqueta Human Agent |

Decisiones de WhatsApp:

- **Coexistencia.** El número funciona a la vez en la app del celular y en la API, y los mensajes enviados desde el celular quedan en el sistema ([360dialog](https://docs.360dialog.com/docs/hub/embedded-signup/whatsapp-coexistence)). La coexistencia desactiva las listas de difusión de la app ([Infobip](https://www.infobip.com/docs/whatsapp/manage-integration/coexistence)) y Meta la habilita según la antigüedad y calidad de la cuenta ([respond.io](https://respond.io/help/whatsapp/whatsapp-coexistence)).
- **Avisos directos con cupo.** Dos envíos al padrón completo por mes incluidos en el abono. Meta decide si cada plantilla es de utilidad o de marketing; un aviso institucional general suele quedar como marketing, y el cupo se calcula sobre la categoría aprobada.
- **Límites de envío.** Una cuenta nueva llega a 250 destinatarios por día con plantillas y a 2.000 al verificar la empresa ([Bloomreach](https://documentation.bloomreach.com/engagement/docs/whatsapp-messaging-limits)). Meta también limita cuántos mensajes de marketing recibe cada persona ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/marketing-templates/per-user-limits/)).
- **Identidad por BSUID.** Con los nombres de usuario de WhatsApp, algunas personas llegan sin teléfono y con un identificador propio de cada empresa ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids)).
- **Sin librerías no oficiales.** Nada que automatice WhatsApp Web: Meta bloquea los números que las usan.

## Consentimiento e identidad

Meta exige permiso previo, que puede ser general pero tiene que dejar claro de qué organización se reciben mensajes ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in.md)). La Ley 25.326 considera dato sensible la afiliación sindical ([texto oficial](https://www.argentina.gob.ar/normativa/nacional/norma-64790/texto)) y exige consentimiento libre, expreso e informado.

1. **Contacto por enlace o QR** con un mensaje ya escrito; lo envía el afiliado, así que no cuesta plantilla.
2. **Dos consentimientos con botones:** atención por WhatsApp y avisos institucionales, por separado.
3. **Validación en página web** con un enlace de un solo uso: DNI y lugar de trabajo, verificados contra el padrón. El DNI nunca viaja por el chat.
4. **Registro** de fecha, origen, versión del texto e identificador del mensaje, por cada permiso.
5. **Invitación al Canal.**
6. **Baja** con la palabra BAJA: se retira el permiso de avisos, pero se puede seguir consultando.

Instagram y Facebook no traen teléfono ni DNI: el contacto queda sin validar hasta que usa el mismo enlace de validación. Si un afiliado cambia de número, se valida desde el nuevo y su historial se mueve. Cada ficha guarda una preferencia de contacto (WhatsApp, correo o teléfono). La agenda del teléfono anterior no se usa para avisos.

## Funcionalidades

### Bandeja

- Una conversación por afiliado y por canal, con un ícono que distingue WhatsApp, Instagram y Messenger, y la ficha al costado
- Filtros: sin asignar, urgentes, esperando al área, esperando al afiliado, vencidas
- Contador de ventana de respuesta y aviso cuando quedan menos de 3 horas
- Respuestas preparadas con variables y adjuntos guardados en la ficha

### Consultas

| Estado | Quién actúa | Pasa a |
| --- | --- | --- |
| Nueva | Operadora | En atención o Derivada |
| En atención | Operadora | Esperando afiliado, Derivada o Resuelta |
| Derivada | Área | Respuesta del área, o Escalada si vence el plazo |
| Escalada | Administración | Derivada (a otra persona) o En atención |
| Respuesta del área | Operadora | Esperando afiliado o Resuelta |
| Esperando afiliado | Afiliado | En atención, o Cerrada a los 7 días |
| Resuelta | — | Reabierta si escribe sobre lo mismo en 7 días; si no, Cerrada |
| Cerrada | — | Final; un mensaje nuevo abre otra consulta |

### Reglas de atención

- **Varias consultas a la vez** dentro de una conversación; la operadora asigna cada mensaje y el sistema sugiere la última activa.
- **Prioridad** normal o urgente; los temas sensibles (conflicto laboral, despido) son urgentes por defecto, con plazo en horas.
- **Escalamiento** a la administración cuando un área no responde o responde incompleto.
- **Fuera de horario**: respuesta automática con el horario y un teléfono para urgencias.
- **Temas fuera del canal** (por ejemplo, datos de salud): se define adónde se derivan; no se piden datos de salud por chat ([política de WhatsApp Business](https://whatsappbusiness.com/es/policy/)).
- **Continuidad**: titular, suplente y administración; todo queda en el sistema y un manual acompaña el reemplazo.
- **Base de conocimiento** institucional mantenida por UTEDyC.
- **Padrón con historial**: cada importación registra qué cambió; las bajas de afiliación retiran el permiso de avisos.

### Avisos y Canal

- Avisos por plantilla a todo el padrón o a un grupo, con vista previa, costo estimado, cupo mensual y seguimiento por destinatario
- Solo reciben quienes dieron permiso de avisos
- Calendario de publicaciones del Canal (se publica desde la app y el sistema lo registra)

### Tablero

- Consultas abiertas, primera respuesta y resolución por área y tema
- Resueltas en el primer contacto, reabiertas, derivaciones sin respuesta y vencidas
- Altas y bajas, avisos enviados, entregas, lecturas, uso del cupo y gasto en Meta

## Visión de producto

El sistema es la plataforma de atención de Tacuara, no una pieza única para UTEDyC. Desde el inicio: identidad configurable por organización, aislamiento real de datos, temas, áreas y plazos configurables, cuentas de Meta a nombre de cada cliente, exportación independiente e instalación reproducible. Se vende de dos formas: desarrollo con licencia de uso no exclusiva (modalidad A) o suscripción (modalidad B).

Clientes posibles después de UTEDyC Misiones:

- **Otras seccionales de UTEDyC**, con la misma necesidad, sin volver a desarrollar
- **Gremios, mutuales, cooperativas y clubes** con socios y un WhatsApp desordenado
- **Servicios adicionales**: diseño de comunicados, campañas de incorporación, reportes y módulos nuevos

No se construye todavía lo que solo necesita el segundo cliente: alta integrada de Meta (Embedded Signup), facturación de suscripciones y planes llegan cuando haya un segundo cliente.

## Decisiones tomadas

| Decisión | Motivo |
| --- | --- |
| Un número en coexistencia, Canal para novedades, avisos con cupo | Las listas de difusión no funcionan en coexistencia; dos números confunden a los afiliados |
| Validación de identidad por web, no por chat | Seguridad y Ley 25.326 |
| Dos consentimientos separados | Aceptar atención no implica aceptar avisos |
| Atención solo humana | Vínculo con el afiliado y política de Meta |
| Código de Tacuara, licencia no exclusiva en la modalidad A | Permite reutilizar el producto |
| Instagram y Messenger en la etapa 3 | Requieren revisión de la app de Meta |

## Preguntas abiertas

- ¿El número real de UTEDyC califica para coexistencia?
- ¿Qué temas son urgentes y cuáles no se atienden por el canal?
- ¿Cuánto tiempo se conservan los mensajes?
- ¿Instagram y Messenger entran en el precio del desarrollo o se cotizan aparte?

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
