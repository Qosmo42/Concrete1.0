&#91;image: tacuara · Doc 3 · Arquitectura · Cómo está hecho\]

# Arquitectura: cómo está hecho y dónde va cada cosa

19 dic 2026 · @Hernán Gonzalez

Un monolito modular en TypeScript: una API y un worker que comparten código, una base PostgreSQL con seguridad por fila y un panel web en React, todo en Docker Compose sobre un VPS. Un solo código sirve para las dos modalidades: siempre es multi-organización, con una organización cargada en la instalación de UTEDyC (modalidad A) o muchas en la plataforma compartida de Tacuara (modalidad B).

*Diagram: Todo pasa por el backend de Tacuara; Meta solo transporta los mensajes (arquitectura · 6 componentes)*

## Principios

1. **Simple hasta que duela.** Sin microservicios ni Kubernetes: dos procesos (API y worker) y una base.
2. **La base garantiza el aislamiento.** Cada fila lleva su organización y las políticas RLS de PostgreSQL filtran el resto, aunque el código falle.
3. **Nada se pierde.** Todo evento de Meta se guarda antes de procesarse, una sola vez.
4. **El canal es un detalle.** La bandeja, las consultas y las derivaciones no saben si el mensaje vino de WhatsApp, Instagram o Messenger.
5. **Meta no guarda el historial por nosotros.** Lo que no se persiste en la base propia se pierde.

## Componentes

| Componente | Responsabilidad |
| --- | --- |
| Webhook de entrada | Valida la firma de Meta, registra el evento con su ID único y responde en menos de un segundo |
| Cola (BullMQ) | Procesa eventos entrantes, envíos salientes, descarga de adjuntos, plazos, cierres por inactividad y conciliación |
| API REST + Socket.IO | Sirve al panel y empuja los mensajes nuevos en tiempo real |
| Panel web | Una aplicación React con vistas por rol: operadora, área, administración, comisión y Tacuara |
| Página pública | Alta, consentimiento y validación de identidad por enlace de un solo uso |
| Base de datos | PostgreSQL 16 con RLS, archivado continuo (WAL) y cifrado de columnas sensibles |
| Archivos | Adjuntos descargados de Meta al recibirlos (sus enlaces vencen), en disco detrás de una interfaz de almacenamiento |

## Stack

| Capa | Elección | Por qué |
| --- | --- | --- |
| Lenguaje | TypeScript estricto, Node.js 22 LTS | Un lenguaje para todo y tipos compartidos |
| API | Express + Zod | Conocido por el equipo; Zod valida webhooks y formularios con los mismos esquemas |
| Base de datos | PostgreSQL 16 con RLS | Aislamiento garantizado por la base |
| Acceso a datos | Drizzle ORM + migraciones versionadas | Tipado, liviano, políticas RLS junto al esquema |
| Autenticación | Better Auth | Organizaciones, roles y segundo factor sin servicio externo |
| Colas y tareas | BullMQ sobre Valkey | Reintentos, tareas programadas, plazos |
| Tiempo real | Socket.IO con adaptador Valkey | Bandeja actualizada al instante |
| Frontend | React + Vite, TanStack Query y Router, Tailwind, shadcn/ui | Rápido de construir y consistente |
| Correo | SMTP de un proveedor transaccional | Avisos a áreas |
| Proxy y HTTPS | Caddy | Certificados automáticos, también por cliente |
| Despliegue | Docker Compose | Mismo armado para la instalación de UTEDyC y la compartida |
| Copias | pgBackRest (WAL continuo + completas) a almacenamiento externo cifrado | Pérdida máxima de 15 minutos |
| Monitoreo | Logs con pino, Uptime Kuma, rastreador de errores | Alertas si cae el webhook o fallan envíos |

## Contenedores

1. `caddy`: recibe todo el HTTPS y reparte entre panel, API, webhook y página pública
2. `api`: API REST, webhook, Socket.IO y archivos estáticos del panel
3. `worker`: consume las colas
4. `postgres`: base de datos
5. `valkey`: colas y tiempo real

Un VPS de 2 vCPU y 4 GB alcanza para UTEDyC y para los primeros clientes de la modalidad B; antes de vender la modalidad B a varios clientes se hace una prueba de carga. La base puede pasar a su propio servidor sin cambiar código.

## Recorrido de un mensaje

1. El afiliado escribe por WhatsApp; Meta llama al webhook.
2. El webhook verifica la firma `X-Hub-Signature-256`, guarda el evento en `eventos_meta` con su ID único (si ya existía, lo descarta) y responde 200.
3. El worker toma el evento, identifica la organización por el número, la página o la cuenta de Instagram, y abre una transacción con esa organización fijada.
4. Busca o crea el contacto (por BSUID o ID del canal) y la conversación; guarda el mensaje y encola la descarga de adjuntos.
5. Asigna el mensaje a la consulta activa o crea una nueva; si es el primer contacto, envía el menú de temas.
6. Empuja el mensaje a la bandeja por Socket.IO.
7. Cuando la operadora responde, la API crea un envío con clave de idempotencia y lo encola; el worker lo manda a Meta y actualiza el estado con cada webhook de estado.

## Canales

Un paquete `packages/channels` define una interfaz común con tres implementaciones:

| Operación | WhatsApp | Instagram | Messenger |
| --- | --- | --- | --- |
| Recibir | Webhook de WhatsApp Business | Webhook de Instagram | Webhook de la página |
| Enviar dentro de la ventana | Texto, adjuntos, botones, listas | Texto y adjuntos | Texto y adjuntos |
| Enviar fuera de la ventana | Plantilla aprobada | Etiqueta Human Agent (7 días) | Etiqueta Human Agent (7 días) |
| Identidad | BSUID y teléfono | ID de Instagram | ID de página |
| Ecos de la app | Sí (coexistencia) | No | No |

Todas las llamadas van directo a la Graph API de Meta, sin SDK de terceros. Una sola app de Meta recibe los tres canales; los permisos de Instagram, Messenger y Human Agent pasan por la revisión de la app.

## Confiabilidad

- **Idempotencia:** cada evento se registra por su ID antes de procesarse; un reenvío se descarta.
- **Orden:** mensajes y estados se ordenan por la marca de tiempo de Meta; un estado nunca retrocede (leído no vuelve a entregado).
- **Envíos sin duplicados:** cada envío tiene una clave; los reintentos la consultan antes de mandar.
- **Origen:** se distingue lo que escribe el afiliado, lo que sale del celular (eco) y lo que sale del panel.
- **Conciliación:** un proceso diario marca mensajes sin estado final.
- **Contingencia:** si Meta suspende el número o la API se cae, se atiende desde la app del celular; la coexistencia sincroniza al volver.

## Multi-organización

- Tabla `organizaciones` con marca, dirección, plan y estado; cada tabla de negocio lleva `org_id`.
- Cada organización conecta su propio número, página y cuenta de Instagram; las cuentas de Meta son del cliente.
- Dirección del panel: `atencion.tacuara.com.ar/<cliente>` en la modalidad B; dominio propio en la modalidad A.
- Configuración sin programar: temas, áreas, plazos, horario, respuestas, textos de consentimiento y marca.
- Panel de Tacuara para alta de organizaciones, uso de mensajería y monitoreo.
- Se posterga hasta el segundo cliente: alta integrada (Embedded Signup, con Tacuara como proveedor de tecnología en Meta), facturación y planes.

## Organización del código

```
apps/api          API REST, webhook, Socket.IO
apps/worker       procesos de las colas
apps/web          panel (operadora, áreas, administración, comisión, Tacuara)
apps/public       página de alta y validación
packages/db       esquema Drizzle, migraciones, políticas RLS
packages/channels interfaz común + whatsapp, instagram, messenger
packages/domain   reglas de negocio: consultas, estados, plazos, consentimientos
packages/shared   tipos y esquemas Zod compartidos
```

Las reglas de negocio viven en `packages/domain` y no dependen de Express ni de la cola: se prueban solas.

## Entornos

| Entorno | Datos | Meta |
| --- | --- | --- |
| Desarrollo local | Semillas ficticias | Webhooks simulados con eventos grabados |
| Pruebas | Datos ficticios | Número de prueba que da Meta |
| Producción | Reales | Número de UTEDyC |

## Decisiones descartadas

| Opción | Por qué no |
| --- | --- |
| Supabase autohospedado | Suma piezas (pooler, gateway, auth, storage) que no hacen falta; PostgreSQL con RLS alcanza |
| Librerías que automatizan WhatsApp Web | Meta bloquea los números |
| Proveedor intermediario (BSP) | Costo mensual y panel ajeno; el producto es propio |
| Microservicios o Kubernetes | Complejidad sin beneficio a esta escala |
| Antivirus en el servidor inicial | Consume más memoria de la disponible; se valida tipo y tamaño y se suma después en un servicio aparte |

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
