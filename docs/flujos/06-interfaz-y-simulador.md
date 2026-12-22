# Interfaz, simulador y ingreso de desarrollo

## Cómo levantar todo

```bash
pnpm db:up && pnpm db:migrate && pnpm db:seed
pnpm dev          # api (3000), panel (5173) y página pública (5174)
```

- Panel: `http://localhost:5173/ingreso` (elegís organización y usuario sembrado, sin contraseña).
- Simulador de canales: `http://localhost:5173/dev/simulador`.
- Temas de ejemplo: `http://localhost:5173/dev/temas`.
- Correo de desarrollo: Mailpit en `http://localhost:8025`.

## Ingreso de desarrollo

El ingreso sin contraseña solo existe fuera de producción (`/api/dev/*`). En producción la app **no arranca**
hasta que Better Auth con TOTP obligatorio esté integrado (regla 11 de `AGENTS.md`); lo verifica
`apps/api/src/arranque.test.ts`.

## Quién ve qué

| Rol | Pantallas |
| --- | --- |
| Administración | Bandeja, afiliados, avisos, indicadores, configuración |
| Operadora y suplente | Bandeja, afiliados, indicadores (la operadora también avisos) |
| Área | Solo lo derivado a su área (nota y respuesta), sin la conversación |
| Comisión | Solo indicadores agregados, sin nombres ni mensajes |

## Simulador

El simulador arma un evento con el adaptador falso (`packages/channels/fake`) y lo procesa por el mismo
camino que usará el webhook: se guarda por su ID único (un evento repetido no se procesa dos veces), se crea
el contacto, la conversación y la consulta, y responde el menú de temas. Los identificadores llevan el
prefijo `fake_`. No se llama a ningún servicio externo.

## Tema de cada organización

Los colores salen de `organizaciones`. `construirTema` (en `packages/shared`) deriva el texto sobre el color
principal (blanco, oscuro o negro) para cumplir contraste AA 4.5:1, el hover, el fondo suave y una variante
del principal para usar como texto sobre blanco. La prueba recorre una grilla de colores para verificarlo.

## Pruebas de punta a punta (Playwright)

`pnpm test:e2e` (necesita la base de desarrollo levantada). Cubren los flujos 1, 2, 3, 6 y 7 del Doc 7. El
camino positivo de la validación con un DNI del padrón se prueba en la integración de la API, porque los DNI
sembrados están cifrados.

## Pendiente para la etapa siguiente

- Integración con Meta real (webhook firmado, envío real, estados de entrega).
- Better Auth con TOTP, y alta de usuarios.
- Qué categorías de Meta descuentan del cupo de avisos (hoy: solo marketing).
- Importación del padrón, segmentos guardados y programación de avisos.

## Worker (tareas programadas)

`pnpm dev` levanta también `apps/worker`, con BullMQ sobre Valkey. Tres trabajos, organización por organización
con `withOrg` (un fallo en una no frena a las demás) y todos idempotentes:

| Trabajo | Cada | Qué hace |
| --- | --- | --- |
| `vencimientos` | 5 min | Escala las derivadas con el plazo del área vencido. Si una urgente venció fuera del horario, avisa por correo a la administración una sola vez (sin nombres ni contenido) |
| `cierres` | 15 min | Pasa a Cerrada las Resueltas y Esperando respuesta tras los días configurados |
| `avisos-areas` | 5 min | Correo al área cuando le derivan una consulta (solo derivaciones de las últimas 48 h, para no inundar en la primera corrida) |

Los avisos ya enviados se recuerdan en `auditoria` (acciones `plazo.aviso_admin` y `derivacion.aviso_area`); si el
correo falla no se marca y se reintenta en la próxima corrida. Como en la API, el worker se niega a arrancar en
producción hasta integrar TOTP. La lista de organizaciones activas se lee con el rol `plataforma` (solo ids).
