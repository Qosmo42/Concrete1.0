# 04 · Aviso a un grupo

Código: `packages/domain/src/avisos/cupo.ts` y `consentimientos/consentimientos.ts`. Los avisos van por plantilla aprobada; el envío real a Meta queda para la etapa de integración.

```mermaid
flowchart TD
  A[Administración o operadora elige plantilla y grupo] --> B[Vista previa tipo WhatsApp y costo estimado]
  B --> C{¿Queda cupo este mes?}
  C -->|no| X[CupoAgotado: no se envía]
  C -->|sí| D[Se arma la lista de destinatarios]
  D --> E{¿Tiene permiso de avisos vigente y afiliación activa?}
  E -->|no| F[Queda afuera: sin permiso, baja reciente o afiliación inactiva]
  E -->|sí| G[Destinatario: un envío con clave de idempotencia]
  G --> H[Estados de entrega: enviado, entregado, leído o fallido]
  H --> I[Seguimiento por destinatario y uso del cupo]
```

## Reglas

- **Solo reciben quienes dieron permiso de avisos** (`destinatariosDeAviso`). Una baja reciente, o BAJA, saca al contacto aunque haya dado el alta antes. Aceptar la atención no implica aceptar los avisos.
- **Cupo mensual** (`configuracion_atencion.cupo_avisos_mensual`): un aviso que cuenta descuenta uno; con el cupo agotado falla con `CupoAgotado`. Un aviso que no cuenta no descuenta ni se bloquea.
- La categoría aprobada por Meta (utilidad o marketing) la define Meta, no el sistema; el cupo se calcula sobre esa categoría. **Pendiente de definir:** qué categorías descuentan del cupo (hoy el aviso lleva el indicador `cuenta_cupo`).
- **Sin reintentos duplicados:** cada destinatario tiene un envío con clave de idempotencia única.
- Esta etapa no incluye facturación ni planes: el cupo es solo un número de configuración.
