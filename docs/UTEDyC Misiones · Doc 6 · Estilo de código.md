&#91;image: tacuara · Doc 6 · Estilo de código · Una sola mano\]

# Estilo de código: que todo parezca escrito por la misma persona

19 dic 2026 · @Hernán Gonzalez

TypeScript estricto en todo el monorepo, con Biome para formato y reglas, nombres de dominio en español y términos técnicos en inglés. Las herramientas hacen cumplir casi todo esto solas: si el formateador y el linter pasan, el estilo está bien.

## Herramientas

| Herramienta | Uso |
| --- | --- |
| pnpm workspaces | Monorepo y dependencias |
| TypeScript 5, `strict: true`, `noUncheckedIndexedAccess: true` | Tipos en todo el código |
| Biome | Formato y reglas en un solo paso (`pnpm check`) |
| Vitest | Pruebas (ver Doc 7) |
| Husky + lint-staged | Formato y reglas antes de cada commit |

Formato: 2 espacios, comillas simples, punto y coma, ancho 100, comas finales.

## Nombres

- **Dominio en español, sin tildes ni ñ:** `afiliado`, `consulta`, `derivacion`, `consentimiento`, `anio`. Mismo nombre en la base, en el código y en la interfaz.
- **Técnica en inglés:** `handler`, `queue`, `repository`, `service`, `webhook`, `job`.
- Ejemplos: `consultaRepository`, `crearDerivacion()`, `ConsultaEstado`, `procesarEventoMeta`.

| Elemento | Forma | Ejemplo |
| --- | --- | --- |
| Variables y funciones | camelCase | `plazoVenceEn`, `asignarConsulta()` |
| Tipos, interfaces, clases | PascalCase | `Consulta`, `ChannelAdapter` |
| Constantes | UPPER\_SNAKE\_CASE | `VENTANA_HORAS` |
| Archivos | kebab-case | `asignar-consulta.ts` |
| Tablas y columnas | snake\_case | `consultas.plazo_vence_en` |
| Componentes React | PascalCase, un archivo cada uno | `FilaConversacion.tsx` |

Las funciones empiezan con un verbo y dicen lo que hacen. Nada de abreviaturas propias (`cons`, `afil`).

## Estructura

- `packages/domain`: reglas de negocio puras, sin Express, sin base y sin cola. Reciben datos y devuelven decisiones.
- `apps/*`: adaptan esas reglas al mundo (HTTP, colas, base).
- Una carpeta por módulo de dominio (`consultas/`, `avisos/`, `consentimientos/`), con sus esquemas, servicio, repositorio y rutas.
- Sin carpetas `utils` genéricas: cada función vive en el módulo que la usa.

## Reglas de TypeScript

- Prohibido `any`; si un tipo es desconocido, `unknown` y se valida con Zod.
- Todo lo que entra de afuera (webhooks, formularios, variables de entorno, archivos) se valida con Zod en el borde.
- Tipos de base derivados del esquema Drizzle, no escritos a mano.
- Estados y enums como uniones de literales compartidas desde `packages/shared`.
- Sin `!` para forzar no nulos; se maneja el caso vacío.

## Errores

- Errores de dominio con clases propias (`TransicionInvalida`, `VentanaVencida`, `CupoAgotado`) y un código estable.
- La API traduce cada error a una respuesta con código y mensaje en español para el panel; nunca devuelve trazas.
- Los jobs de la cola fallan con error explícito para que BullMQ reintente; los errores definitivos se marcan como no reintentables.
- Nunca se traga un error con un `catch` vacío.

## Logs

- pino con JSON estructurado: `logger.info({ consultaId, orgId }, 'consulta derivada')`.
- Prohibido loguear texto de mensajes, DNI, teléfonos, tokens o payloads completos de Meta.
- Cada pedido y cada job lleva un `requestId` o `jobId` para seguirlo.

## Base de datos

- Toda consulta pasa por `withOrg(orgId, tx => ...)`, que fija `app.org_id`; no existe otra forma de obtener una conexión en el código de la aplicación.
- Consultas con el constructor de Drizzle; SQL crudo solo con `sql` parametrizado, nunca concatenando texto.
- Una migración por cambio, con su política RLS si crea una tabla.

## Fechas

- Se guardan y calculan en UTC; se muestran en `America/Argentina/Buenos_Aires` (o la zona de la organización) con date-fns-tz.
- Los plazos en horas hábiles se calculan con el horario de la organización, en una sola función del dominio.

## Frontend

- Datos del servidor con TanStack Query; claves de consulta en un solo archivo por módulo.
- Estado local con `useState`; sin librerías de estado global salvo que haga falta.
- Componentes de shadcn/ui con los tokens del Doc 2; sin estilos sueltos ni colores escritos a mano.
- Todos los textos de la interfaz en un archivo `es-AR` por módulo, en voseo.
- Accesibilidad: cada control con etiqueta, foco visible y atajos del Doc 2.

## Comentarios

El código se explica con nombres; los comentarios dicen por qué, no qué. Las reglas de Meta o de la ley que justifican una decisión llevan un comentario con el enlace a la fuente.

## Git

- Rama principal `main`, siempre desplegable; ramas cortas `feat/...`, `fix/...`.
- Commits en español con Conventional Commits: `feat(consultas): reabrir dentro de los 7 días`.
- Pull requests chicos (menos de 400 líneas cuando se puede), con descripción, pruebas y capturas si cambia la interfaz.
- Nada entra a `main` sin pruebas en verde.

### Antes de abrir un pull request

- [ ] `pnpm check` y `pnpm test` en verde
- [ ] Pruebas nuevas para la regla que cambió
- [ ] Migración con política RLS si hay tabla nueva
- [ ] Sin datos personales en logs ni en fixtures
- [ ] Textos de interfaz en el archivo `es-AR`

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
