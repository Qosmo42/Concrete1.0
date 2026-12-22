# 02 · Alta y validación

Participan `apps/public` (página de alta) y `packages/domain`. El DNI nunca viaja por el chat: la identidad se valida en la página web.

```mermaid
sequenceDiagram
  actor A as Afiliado
  participant C as Canal (chat)
  participant S as Sistema
  participant W as Página pública
  participant O as Operadora
  A->>C: Escribe por el enlace o QR (mensaje ya escrito)
  C->>S: Mensaje entrante
  S->>A: Texto de consentimiento de atención con botón
  A->>S: Acepta atención
  S->>A: Texto de consentimiento de avisos con botón
  A->>S: Acepta o rechaza avisos (son independientes)
  S->>A: Enlace de validación (un solo uso, 30 minutos)
  A->>W: Abre el enlace e ingresa DNI y un segundo dato
  W->>S: Evalúa el intento
  S-->>W: "Recibimos tus datos" (siempre la misma respuesta)
  S->>O: Resultado real: validado, no encontrado o bloqueado
  Note over S: Si valida, el contacto queda vinculado al afiliado del padrón
```

## Reglas

- **Dos consentimientos separados** (`consentimientos.ts`): atención y avisos. Cada uno vale por su último registro; dar de baja uno no afecta al otro.
- **Solo se agregan filas:** cada alta o baja guarda origen (enlace, QR, delegado, papel o mensaje), versión del texto aceptado e identificador del mensaje. Si no cambia el estado, no se agrega fila. En la base, la aplicación solo tiene permiso de insertar y leer.
- **Enlace de validación** (`evaluarValidacion`):
  - un solo uso: después de validar queda consumido;
  - vence a los 30 minutos;
  - máximo 5 intentos; al llegar al quinto fallo se bloquea, aunque el siguiente sea correcto;
  - un intento bloqueado no suma intentos ni modifica el enlace.
- **No revela si el DNI existe:** la respuesta pública es siempre la misma; solo la operadora ve el resultado.
- **Segundo dato configurable** por organización (`configuracion_atencion.campo_validacion`: lugar de trabajo o zona).
- **Instagram y Messenger** no traen teléfono ni DNI: el contacto queda sin validar hasta que use el mismo enlace.
- **Afiliación inactiva:** retira el permiso de avisos efectivo (`puedeRecibirAvisos`).
- El token se guarda como hash; la base lo resuelve con una función que devuelve solo la organización y su marca pública.
