&#91;image: tacuara · Doc 7 · Pruebas · Lo que no puede fallar\]

# Pruebas: lo que no puede fallar nunca

19 dic 2026 · @Hernán Gonzalez

Siete cosas no pueden fallar nunca, y cada una tiene pruebas automáticas que corren en cada cambio. El resto se prueba en proporción a lo que cuesta un error: mucho en las reglas de negocio y el aislamiento de datos, poco en la estética.

## Lo que no puede fallar nunca

| # | Regla | Cómo se prueba |
| --- | --- | --- |
| 1 | Una organización nunca ve ni modifica datos de otra | Pruebas de aislamiento con dos organizaciones, en cada tabla y en API, worker y exportes |
| 2 | Ningún mensaje entrante se pierde | Webhook guarda antes de responder; prueba de caída del worker con reprocesamiento |
| 3 | Un mismo evento de Meta nunca crea dos mensajes ni dos consultas | Reenvío del mismo evento 3 veces y en paralelo |
| 4 | Nunca se responde dos veces el mismo envío | Reintentos con la misma clave de idempotencia |
| 5 | Solo reciben avisos quienes dieron ese permiso | Aviso a un segmento con contactos con y sin permiso, y con baja reciente |
| 6 | No se envía texto libre fuera de la ventana | Intento de respuesta con ventana vencida: debe ofrecer plantilla o etiqueta Human Agent |
| 7 | Las copias se pueden restaurar | Restauración mensual completa y a un momento puntual |

## Tipos de prueba

| Tipo | Herramienta | Qué cubre | Cuándo corre |
| --- | --- | --- | --- |
| Unitarias | Vitest | `packages/domain`: estados, plazos hábiles, reapertura, prioridad, cupo, consentimientos | Cada commit |
| Integración | Vitest + Testcontainers (PostgreSQL y Valkey reales) | Repositorios, RLS, colas, webhook de punta a punta | Cada pull request |
| Contrato de Meta | Vitest con eventos grabados | Parseo de mensajes, estados, ecos de coexistencia, BSUID, Instagram y Messenger | Cada pull request |
| De punta a punta | Playwright | Flujos completos en el panel y la página pública | Cada pull request a `main` |
| Carga | k6 | Webhook y bandeja bajo volumen | Antes de vender la modalidad B a varios clientes |
| Restauración | Script de pgBackRest | Copia completa y PITR en un servidor de prueba | Cada mes |
| Manual en Meta | Lista de control | Coexistencia y envíos reales con el número de prueba y el real | Fase 0 y antes de cada entrega |

## Reglas de negocio a cubrir

- Todas las transiciones de estado válidas y el rechazo de las inválidas.
- Reapertura dentro de los 7 días y cierre automático a los 7 días sin respuesta.
- Escalamiento cuando vence el plazo de un área.
- Plazos en horas hábiles con fines de semana, feriados y fuera de horario.
- Prioridad urgente por defecto en los temas marcados.
- Varias consultas abiertas en una conversación y asignación de mensajes.
- Respuesta automática fuera de horario, una sola vez por conversación y por día.
- Consentimientos separados: alta y baja de cada uno sin afectar al otro.
- Validación web: token de un solo uso, vencimiento, límite de intentos, respuesta que no revela si el DNI existe.
- Cambio de número: el historial se mueve y el número anterior queda de baja.
- Cupo de avisos: el contador descuenta según la categoría aprobada.

## Eventos de Meta

Los payloads reales se graban en el entorno de pruebas, se anonimizan y quedan como fixtures en `packages/channels/fixtures`. Cubren: texto, imagen, audio, documento, botón, lista interactiva, estados en todos los órdenes posibles, ecos de la app, BSUID sin teléfono, mensajes de Instagram y Messenger, y errores de envío. Ningún fixture tiene datos reales de afiliados.

Las pruebas nunca llaman a Meta de producción: el cliente de la Graph API se reemplaza por un doble que registra las llamadas.

## Aislamiento entre organizaciones

Una prueba genera dos organizaciones con datos en todas las tablas e intenta, con un usuario de la primera:

- leer cada tabla de la segunda (debe devolver cero filas);
- insertar y actualizar filas con el `org_id` de la segunda (debe fallar);
- procesar un evento de Meta dirigido a la segunda (debe quedar en la segunda);
- exportar datos (debe incluir solo la primera).

Cada tabla nueva se agrega a esta prueba; si falta, la prueba falla porque recorre el esquema.

## Flujos de punta a punta

1. Un afiliado escribe, recibe el menú, elige un tema y la consulta aparece en la bandeja.
2. Alta completa: dos consentimientos y validación web con DNI del padrón.
3. La operadora deriva, el área responde, la operadora revisa y envía, y la consulta se cierra.
4. Una derivación vence y se escala.
5. Un aviso a un segmento con su seguimiento de entregas.
6. La suplente toma una consulta de la titular.
7. La comisión ve indicadores sin poder abrir conversaciones.

## Prueba de coexistencia (Fase 0, manual)

- [ ] El número real califica y se conecta
- [ ] El historial se sincroniza
- [ ] Los mensajes entrantes llegan al webhook
- [ ] Los mensajes enviados desde el celular llegan como eco y se identifican
- [ ] Las respuestas por la API llegan al afiliado y se ven en el celular
- [ ] Los estados de entrega y lectura llegan
- [ ] La app sigue funcionando después de conectar
- [ ] Comportamiento cuando el teléfono pierde conexión y cuando se reinstala la app

## Integración continua

GitHub Actions en cada pull request: `pnpm check`, unitarias, integración con Testcontainers, contrato de Meta y aislamiento. En los cambios a `main` se suman los flujos de Playwright. Nada se despliega con pruebas en rojo.

## Cobertura

- `packages/domain`: 90 % de líneas y todas las transiciones.
- Webhook, colas y repositorios: los caminos felices y todos los de error conocidos.
- Interfaz: los siete flujos de punta a punta; no se persigue un porcentaje.

## Criterios de aceptación del cliente

La entrega se valida en producción con el número real: una consulta completa con derivación, un alta con dos consentimientos y validación, un aviso a un segmento con seguimiento, una restauración de copia y la capacitación de titular y suplente terminada.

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
