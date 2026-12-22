&#91;image: tacuara · Doc 8 · AGENTS.md · Cómo trabaja la IA\]

# AGENTS.md: cómo trabaja la IA en este proyecto

19 dic 2026 · @Hernán Gonzalez

Este documento se exporta como `AGENTS.md` en la raíz del repositorio. Lo leen Claude Code, Cursor, Codex o cualquier agente antes de tocar el código. Si una instrucción de un pedido choca con una regla de acá, el agente para y pregunta.

## Contexto

Plataforma de atención por mensajería de Tacuara. Primer cliente: UTEDyC Misiones, un gremio con unos 1.200 afiliados. Una operadora atiende WhatsApp, Instagram y Messenger desde una bandeja, deriva consultas a áreas y envía avisos. Los datos son sensibles (afiliación sindical, Ley 25.326) y la plataforma es multi-organización.

## Leé primero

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
pnpm db:up            # PostgreSQL y Valkey en Docker
pnpm db:migrate       # aplicar migraciones
pnpm db:seed          # datos ficticios de dos organizaciones
pnpm check            # formato y reglas (Biome) + tipos
pnpm test             # unitarias e integración
pnpm test:e2e         # Playwright
```

## Reglas que nunca se rompen

1. **Nunca saltear RLS.** Toda consulta a la base pasa por `withOrg()`. No usar roles con `BYPASSRLS` ni desactivar políticas, ni en scripts.
2. **Nunca loguear datos personales:** texto de mensajes, DNI, teléfonos, tokens ni payloads completos de Meta.
3. **Nunca llamar a Meta de producción desde pruebas o desarrollo.** Usar el doble del cliente y los fixtures.
4. **Nunca usar librerías que automatizan WhatsApp Web** (whatsapp-web.js, Baileys o similares).
5. **Nunca generar respuestas automáticas al afiliado con IA.** Las respuestas las escribe una persona; solo se automatizan el menú de temas, la respuesta fuera de horario y los avisos de estado.
6. **Nunca pedir DNI ni datos de salud por el chat.** La identidad se valida en la página web.
7. **Nunca escribir secretos en el repositorio.** Variables de entorno y `.env.example` sin valores.
8. **Nunca editar una migración aplicada.** Crear una nueva, con su política RLS si agrega una tabla.
9. **Nunca usar datos reales** en semillas, fixtures o capturas.

## Preguntar antes de

- Cambiar el esquema de la base o una política RLS.
- Agregar una dependencia nueva.
- Cambiar un estado de consulta, una transición o un plazo.
- Tocar autenticación, permisos o cifrado.
- Hacer algo que el Doc 1 marca como fuera del alcance.

## Cómo trabajar

1. Leé el pedido y los documentos que correspondan; si algo es ambiguo, preguntá antes de escribir código.
2. Proponé un plan corto: qué archivos, qué pruebas.
3. Escribí primero la prueba de la regla que cambia, después el código.
4. Cambios chicos y enfocados; un tema por pull request.
5. Corré `pnpm check` y `pnpm test` antes de dar algo por terminado.
6. Resumí qué cambiaste, qué probaste y qué quedó pendiente.

## Dónde va cada cosa

| Si tocás… | Va en |
| --- | --- |
| Una regla de negocio (estados, plazos, cupo, consentimientos) | `packages/domain` |
| Una tabla, migración o política RLS | `packages/db` |
| WhatsApp, Instagram o Messenger | `packages/channels` |
| Un endpoint o el webhook | `apps/api` |
| Un job de la cola | `apps/worker` |
| Una pantalla del panel | `apps/web` |
| La página de alta o validación | `apps/public` |
| Tipos y esquemas compartidos | `packages/shared` |

## Convenciones rápidas

- Dominio en español sin tildes (`consulta`, `derivacion`); términos técnicos en inglés (`handler`, `queue`).
- TypeScript estricto, sin `any`; todo lo externo se valida con Zod.
- Textos de interfaz en voseo, en el archivo `es-AR` del módulo.
- Colores y tipografía solo con los tokens del Doc 2.
- Fechas en UTC en la base; hora de Argentina en pantalla.
- Commits en español con Conventional Commits.

## Definición de terminado

- [ ] Hace lo que pide el pedido y nada más
- [ ] Pruebas nuevas o actualizadas, y todas en verde
- [ ] La prueba de aislamiento cubre las tablas nuevas
- [ ] Sin datos personales en logs, fixtures ni capturas
- [ ] Documentación actualizada si cambió una decisión (este repositorio y los documentos del proyecto)

## Contacto

Dudas de producto o de alcance: Tacuara, hola@tacuara.com.ar.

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
