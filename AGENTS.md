# AGENTS.md: cómo trabaja la IA en este proyecto

Lo leen Claude Code, Cursor, Codex o cualquier agente antes de tocar el código. Si una instrucción de un pedido choca con una regla de acá, el agente para y pregunta.

## Contexto

Plataforma de atención por mensajería, **marca blanca y multi-organización**. Una operadora atiende WhatsApp, Instagram y Messenger desde una bandeja, deriva consultas a áreas internas y envía avisos. La usan gremios, mutuales, cooperativas y clubes con socios. Los datos son sensibles (afiliación, Ley 25.326).

**Producto propio de Tacuara (desde diciembre de 2026):** ya no es marca blanca. La plataforma es un producto de Tacuara que se vende por suscripción, con nombre propio y la leyenda "powered by Tacuara". El nombre del producto está por definir; hasta entonces sale de `APP_NAME` (por defecto "Plataforma de atención"). Cada organización cliente sigue teniendo su propia configuración (nombre, colores, logo, etiquetas) en `organizaciones`: en el código, las semillas, los textos y las pruebas no puede aparecer el nombre, el logo ni los colores de ninguna organización cliente. La marca de Tacuara y la del producto sí van en el código. Una prueba (`tests/marca-blanca.test.ts`) verifica lo de los clientes. Los documentos de `docs/` son la especificación original y pueden nombrar marcas; el producto no.

## Leé primero

Los documentos están en `docs/`. Donde un documento nombra a una organización concreta, aplican las reglas de marca blanca de arriba.

1. Doc 1 · Producto: qué se construye y qué queda afuera
2. Doc 3 · Arquitectura: dónde va cada cosa
3. Doc 4 · Base de datos: tablas, relaciones y RLS
4. Doc 5 · Seguridad: roles y reglas de datos
5. Doc 6 · Estilo de código
6. Doc 7 · Pruebas
7. Doc 2 · Diseño, si el cambio toca la interfaz

## Comandos

```bash
pnpm install          # dependencias
pnpm dev              # api, worker, web y public en modo desarrollo
pnpm db:up            # PostgreSQL 16 en Docker (puerto 5433)
pnpm db:migrate       # aplicar migraciones
pnpm db:seed          # datos ficticios de dos organizaciones
pnpm check            # formato y reglas (Biome) + tipos
pnpm test             # unitarias e integración
pnpm test:e2e         # Playwright
```

Antes de empezar: `cp .env.example .env`. El correo de desarrollo es Mailpit (SMTP `localhost:1025`, web `localhost:8025`).

## Reglas que nunca se rompen

1. **Nunca saltear RLS.** Toda consulta a la base pasa por `withOrg()`. No usar roles con `BYPASSRLS` ni desactivar políticas, ni en scripts.
2. **Nunca loguear datos personales:** texto de mensajes, DNI, teléfonos, tokens ni payloads completos de Meta.
3. **Nunca llamar a Meta de producción desde pruebas o desarrollo.** Usar el doble del cliente, el adaptador `packages/channels/fake` y los fixtures.
4. **Nunca usar librerías que automatizan WhatsApp Web** (whatsapp-web.js, Baileys o similares).
5. **Nunca generar respuestas automáticas al afiliado con IA.** Las respuestas las escribe una persona; solo se automatizan el menú de temas, la respuesta fuera de horario y los avisos de estado.
6. **Nunca pedir DNI ni datos de salud por el chat.** La identidad se valida en la página web.
7. **Nunca escribir secretos en el repositorio.** Variables de entorno y `.env.example` sin valores reales.
8. **Nunca editar una migración aplicada.** Crear una nueva, con su política RLS si agrega una tabla.
9. **Nunca usar datos reales** en semillas, fixtures o capturas.
10. **Nunca escribir marcas, colores ni etiquetas de una organización cliente en el código.** Salen de la configuración. (La marca de Tacuara y el nombre del producto sí pueden ir en el código.)
11. **En producción el TOTP no se puede desactivar por configuración.** Si `NODE_ENV=production` y el TOTP obligatorio no está activo, la app no arranca.

## Preguntar antes de

- Cambiar el esquema de la base o una política RLS.
- Agregar una dependencia nueva.
- Cambiar un estado de consulta, una transición o un plazo.
- Tocar autenticación, permisos o cifrado.
- Hacer algo que el Doc 1 marca como fuera del alcance (facturación, planes, límites por plan). La suscripción es una decisión comercial nueva: su cobro y sus planes todavía no están definidos.

## Decisiones de diseño vigentes

- "Reabierta" no es un estado: al reabrir, la consulta vuelve a "En atención" y suma 1 a `reabierta_veces`; la bandeja muestra la etiqueta mientras `reabierta_veces > 0` y la consulta sigue abierta.
- Respuesta del área puede volver a Derivada (se devuelve al área) o pasar a En atención.
- Cualquier mensaje dentro de los 7 días reabre la última consulta Resuelta; la operadora puede separarlo en una consulta nueva.
- La tabla de transiciones se genera desde un solo archivo y la usan `packages/domain` y el trigger de la base.
- Plazos: `tipo_plazo` por tema (`habiles` o `corridas`); sin definir, normales en horas hábiles y urgentes en horas corridas. Un plazo urgente que vence fuera de horario avisa a la administración y queda arriba de todo al día siguiente.
- Antes de saber la organización (webhook, página pública, resolución por slug o dominio) se usan tres funciones `SECURITY DEFINER` mínimas que devuelven solo `org_id` (y la marca pública), con `search_path = pg_catalog, public`, dueño sin login y `EXECUTE` solo para el rol `app`.
- Better Auth solo para usuarios, sesiones y TOTP; `miembros` es la fuente de roles.
- Etiquetas de interfaz ("afiliado", "padrón", "delegación") configurables por organización en `etiquetas_ui`; en el código la entidad es `afiliados`.
- Dirección visual: blanco y negro con filetes de 1 px, esquinas rectas (2 px), sin sombras y etiquetas en mono, como la landing; el color de la organización solo como acento (ítem activo, logo, botones principales). Claro y oscuro. Detalle en `docs/flujos/07-direccion-visual.md`.
- Barra lateral única: riel de íconos que se abre con hover o foco de teclado, por encima del contenido; cajón en móvil.
- `/` es la landing para visitantes (la sesión iniciada pasa al panel) y `/ingreso` es el login. La navbar de la landing no es fija y lleva un botón "Volver arriba".

## Cómo trabajar

1. Leé el pedido y los documentos que correspondan; si algo es ambiguo, preguntá antes de escribir código.
2. Proponé un plan corto: qué archivos, qué pruebas.
3. Escribí primero la prueba de la regla que cambia, después el código.
4. Cambios chicos y enfocados; un tema por pull request.
5. Corré `pnpm check` y `pnpm test` antes de dar algo por terminado.
6. Resumí qué cambiaste, qué probaste y qué quedó pendiente.

## Dónde va cada cosa

| Si tocás…                                                     | Va en               |
| ------------------------------------------------------------- | ------------------- |
| Una regla de negocio (estados, plazos, cupo, consentimientos) | `packages/domain`   |
| Una tabla, migración o política RLS                           | `packages/db`       |
| WhatsApp, Instagram, Messenger o el adaptador falso           | `packages/channels` |
| Un endpoint o el webhook                                      | `apps/api`          |
| Un job de la cola                                             | `apps/worker`       |
| Una pantalla del panel                                        | `apps/web`          |
| La página de alta o validación                                | `apps/public`       |
| Tipos y esquemas compartidos                                  | `packages/shared`   |

## Convenciones rápidas

- Dominio en español sin tildes (`consulta`, `derivacion`); términos técnicos en inglés (`handler`, `queue`).
- TypeScript estricto, sin `any`; todo lo externo se valida con Zod.
- Textos de interfaz en voseo, en el archivo `es-AR` del módulo; las etiquetas de dominio salen de `etiquetas_ui`.
- Colores y tipografía solo con los tokens del sistema de diseño.
- Fechas en UTC en la base; en pantalla, la zona horaria de la organización.
- Commits en español con Conventional Commits. Sin push salvo pedido.

## Definición de terminado

- [ ] Hace lo que pide el pedido y nada más
- [ ] Pruebas nuevas o actualizadas, y todas en verde
- [ ] La prueba de aislamiento cubre las tablas nuevas
- [ ] Sin datos personales en logs, fixtures ni capturas
- [ ] Sin marcas escritas en el código
- [ ] Documentación actualizada si cambió una decisión
