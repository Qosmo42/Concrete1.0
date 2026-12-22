# 05 · Cambio de número

Código: `packages/domain/src/contactos/cambio-de-numero.ts`.

```mermaid
sequenceDiagram
  actor A as Afiliado
  participant N as Número nuevo
  participant S as Sistema
  participant O as Operadora
  A->>N: Escribe desde el número nuevo
  N->>S: Contacto nuevo, sin validar
  S->>A: Enlace de validación
  A->>S: Valida con su DNI (flujo 02)
  S->>S: ¿El nuevo contacto es del mismo afiliado, validado?
  S->>O: Propone el cambio de número
  O->>S: Confirma
  S->>S: Mueve el historial al contacto nuevo
  S->>S: Deja de baja el contacto anterior (reemplazado por el nuevo)
```

## Reglas

- **El historial se mueve** (conversaciones, consultas y mensajes) al contacto nuevo; el anterior queda de baja con `dado_de_baja_en` y `reemplazado_por_id`.
- Condiciones (`CambioDeNumeroInvalido` si no se cumplen): el número nuevo está validado, es del mismo afiliado, ambos son de WhatsApp, el anterior no estaba ya de baja y no es el mismo contacto.
- **Los permisos no se heredan:** cada número da sus consentimientos al validar. La agenda del teléfono anterior no se usa para avisos.
- La validación del número nuevo sigue las mismas reglas del flujo 02 (enlace de un solo uso, 30 minutos, 5 intentos).
