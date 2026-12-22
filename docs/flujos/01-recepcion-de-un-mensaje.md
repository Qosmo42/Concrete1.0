# 01 · Recepción de un mensaje

Participan `apps/api` (webhook), `apps/worker`, `packages/channels` y `packages/domain`. En desarrollo el canal es el adaptador falso (`packages/channels/fake`); nunca se llama a Meta de producción.

```mermaid
flowchart TD
  A[El afiliado escribe por un canal] --> B[Webhook: valida la firma y guarda el evento por su ID único]
  B -->|ya existía| X[Se descarta: nunca hay dos mensajes por el mismo evento]
  B --> C[Responde 200 y encola el evento]
  C --> D[Worker: resuelve la organización por la cuenta del canal]
  D --> E[Abre una transacción con la organización fijada]
  E --> F[Busca o crea contacto y conversación; guarda el mensaje]
  F --> G{¿Dice BAJA?}
  G -->|sí| H[Retira el permiso de avisos; sigue pudiendo consultar]
  G -->|no| I{¿Qué hacer con el mensaje?}
  I -->|hay consulta activa| J[Asignarlo a la última activa<br/>si esperaba al afiliado, vuelve a En atención]
  I -->|hay una Resuelta dentro de 7 días| K[Reabrirla: En atención y reabierta_veces + 1]
  I -->|nada de eso| L[Crear consulta nueva con la prioridad del tema]
  J --> M
  K --> M
  L --> M{¿Primer contacto?}
  M -->|sí| N[Enviar menú de temas]
  M -->|no| O{¿Fuera de horario y todavía no se respondió hoy?}
  N --> O
  O -->|sí| P[Respuesta automática con horario y teléfono de urgencias]
  O -->|no| Q[Empujar a la bandeja por Socket.IO]
  P --> Q
```

## Reglas

- **Idempotencia:** el evento se guarda antes de procesarse; reenviarlo no crea otro mensaje ni otra consulta (`eventos_meta.id_evento` único).
- **Asignación** (`resolverAsignacionMensaje`): una consulta activa tiene prioridad sobre reabrir una resuelta; con varias activas se sugiere la última creada. La operadora puede reasignar el mensaje.
- **Ventana de respuesta** (`evaluarVentana`, `validarEnvioTexto`), contada desde el último mensaje del afiliado:
  - WhatsApp: 24 horas. Después solo plantilla aprobada.
  - Instagram y Messenger: 24 horas, o hasta 7 días con la etiqueta Human Agent. Después, nada.
  - Menos de 3 horas: alerta. Vencida: "Solo plantilla". Intentar texto libre fuera de la ventana falla con `VentanaVencida`, que ofrece las alternativas válidas.
- **Respuesta fuera de horario** (`debeResponderFueraDeHorario`): una sola vez por conversación y por día, contando el día en la zona de la organización. Es un texto fijo configurado, nunca generado por IA.
- **BAJA** (`procesarPalabraBaja`): reconoce la palabra sola (sin importar mayúsculas, tildes ni signos), no frases que la contienen. Retira solo el permiso de avisos.
- **Origen:** se distingue lo que escribe el afiliado, lo que sale del celular (eco) y lo que sale del panel.
- **Estados de entrega:** nunca retroceden (leído no vuelve a entregado).
