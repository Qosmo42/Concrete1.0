&#91;image: tacuara · Doc 4 · Base de datos · Qué guardamos\]

# Base de datos: qué guardamos y cómo se relaciona

19 dic 2026 · @Hernán Gonzalez

PostgreSQL 16 con seguridad por fila: cada tabla de negocio lleva `org_id` y una política RLS que solo deja ver las filas de la organización fijada en la transacción. La unidad de trabajo es la consulta; la conversación es el hilo por contacto y canal, y dentro de ella conviven varias consultas.

## Convenciones

- Tablas y columnas en español, `snake_case`, sin tildes ni ñ (`derivaciones`, `anio`).
- Clave primaria `id uuid` (UUID v7, ordenable por tiempo).
- Todas las tablas de negocio: `org_id uuid not null`, `creado_en timestamptz`, `actualizado_en timestamptz`.
- Fechas siempre en UTC (`timestamptz`); se muestran en hora de Argentina.
- Estados como tipos `enum` de PostgreSQL; las transiciones las valida `packages/domain` y una restricción en la base.
- Sin borrado lógico general: lo que se borra por pedido del afiliado o por retención se borra de verdad, y queda registro en `auditoria`.
- Columnas cifradas con sufijo `_cif` (`bytea`, pgcrypto) y una columna `_hash` para buscar sin descifrar.

## Tablas

### Organización y usuarios

| Tabla | Columnas principales | Notas |
| --- | --- | --- |
| `organizaciones` | nombre, slug, color\_org, logo\_url, zona\_horaria, plan, estado | Sin RLS; solo la ve el rol de plataforma |
| `usuarios` | nombre, email, totp\_activado | Las administra Better Auth |
| `miembros` | org\_id, usuario\_id, rol, area\_id, activo | Rol: admin, operadora, suplente, area, comision |
| `sesiones` | usuario\_id, expira\_en, revocada | Better Auth; revocación inmediata |

### Afiliados y contactos

| Tabla | Columnas principales | Notas |
| --- | --- | --- |
| `afiliados` | dni\_cif, dni\_hash, nombre, empleador, zona, fecha\_afiliacion, estado (activo, inactivo), preferencia\_contacto, email, telefono\_alt\_cif | Padrón importado |
| `afiliados_historial` | afiliado\_id, importacion\_id, campo, valor\_anterior, valor\_nuevo | Qué cambió en cada importación |
| `importaciones` | archivo, filas, altas, cambios, bajas, usuario\_id | Registro de cada carga del padrón |
| `contactos` | canal (whatsapp, instagram, messenger), id\_canal, bsuid, telefono\_cif, telefono\_hash, nombre\_perfil, afiliado\_id (nulo hasta validar), estado\_validacion | Único por (org\_id, canal, id\_canal) |
| `consentimientos` | contacto\_id, tipo (atencion, avisos), accion (alta, baja), origen (enlace, qr, delegado, papel), version\_texto, mensaje\_id\_meta | Solo se agregan filas, nunca se editan |
| `validaciones` | contacto\_id, token\_hash, expira\_en, usado\_en, intentos, resultado | Enlace de un solo uso |
| `etiquetas` / `contacto_etiquetas` | nombre, color / contacto\_id, etiqueta\_id |  |
| `segmentos` | nombre, regla (jsonb) | Regla sobre zona, empleador, etiquetas |

### Atención

| Tabla | Columnas principales | Notas |
| --- | --- | --- |
| `conversaciones` | contacto\_id, canal, ventana\_vence\_en, ultimo\_mensaje\_en | Una por contacto y canal |
| `consultas` | conversacion\_id, tema\_id, estado, prioridad (normal, urgente), responsable\_id, area\_id, plazo\_vence\_en, reabierta\_veces, resuelta\_en, cerrada\_en | Varias por conversación |
| `mensajes` | conversacion\_id, consulta\_id (nulo hasta asignar), direccion (entrante, saliente), origen (afiliado, app, panel, sistema), tipo, texto, id\_meta, estado (enviado, entregado, leido, fallido), estado\_en, error | Único por (org\_id, id\_meta) |
| `adjuntos` | mensaje\_id, tipo\_mime, tamanio, ruta, sha256 | Descargado de Meta al recibir |
| `notas` | consulta\_id, usuario\_id, texto | Notas internas |
| `derivaciones` | consulta\_id, area\_id, responsable\_id, nota, respuesta, respondida\_en, revisada\_por, plazo\_vence\_en | Circuito con el área |
| `temas` | nombre, area\_id, prioridad\_defecto, plazo\_horas, fuera\_de\_canal | Configuración |
| `areas` | nombre, email\_aviso | Configuración |
| `horarios` | dia\_semana, desde, hasta, mensaje\_fuera\_de\_horario | Configuración |
| `respuestas_rapidas` | atajo, texto, variables |  |
| `conocimiento` | titulo, contenido, tema\_id | Base de conocimiento |

### Avisos

| Tabla | Columnas principales | Notas |
| --- | --- | --- |
| `plantillas` | nombre\_meta, idioma, categoria (utilidad, marketing), estado\_aprobacion, variables | Categoría que aprobó Meta |
| `avisos` | plantilla\_id, segmento\_id, programado\_para, estado, cuenta\_cupo | Un envío |
| `aviso_destinatarios` | aviso\_id, contacto\_id, envio\_id, estado, costo\_estimado |  |
| `publicaciones_canal` | texto, publicado\_en, usuario\_id | Registro del Canal de WhatsApp |
| `uso_mensajeria` | mes, categoria, cantidad, costo | Consumo para el tablero y la facturación |

### Infraestructura

| Tabla | Columnas principales | Notas |
| --- | --- | --- |
| `cuentas_canal` | canal, id\_externo (número, página o cuenta), token\_cif, estado | Mapea el webhook a la organización |
| `eventos_meta` | id\_evento (único), canal, payload, recibido\_en, procesado\_en, error | Idempotencia de entrada |
| `envios` | clave\_idempotencia (única), mensaje\_id, intentos, ultimo\_error, enviado\_en | Idempotencia de salida |
| `auditoria` | usuario\_id, accion, entidad, entidad\_id, detalle, ip | Lecturas sensibles, cambios, exportes |

## Relaciones

- Una **organización** tiene miembros, afiliados, contactos, consultas y configuración.
- Un **afiliado** puede tener varios **contactos** (WhatsApp, Instagram, Messenger, o un número nuevo); un contacto pertenece a un afiliado solo después de validar.
- Un **contacto** tiene una **conversación** por canal y muchos **consentimientos**.
- Una **conversación** tiene muchas **consultas** y muchos **mensajes**; cada mensaje se asigna a una consulta.
- Una **consulta** tiene **derivaciones** y **notas**.
- Un **aviso** usa una **plantilla** y un **segmento**, y genera un **destinatario** por contacto con permiso de avisos.

## Seguridad por fila

Cada transacción fija la organización antes de cualquier consulta, y cada tabla de negocio tiene la misma política:

```sql
alter table consultas enable row level security;
alter table consultas force row level security;

create policy org_aislada on consultas
  using (org_id = current_setting('app.org_id')::uuid)
  with check (org_id = current_setting('app.org_id')::uuid);
```

```ts
await db.transaction(async (tx) => {
  await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
  // consultas de esta organización
});
```

- La aplicación usa un rol `app` sin `BYPASSRLS`, tanto en la API como en el worker, las tareas programadas y los exportes.
- Solo las migraciones y el rol de plataforma (organizaciones, uso) usan un rol distinto, nunca desde un pedido de usuario.
- Si `app.org_id` no está fijado, `current_setting` falla y la consulta no devuelve nada.

## Índices clave

- `mensajes (org_id, conversacion_id, creado_en desc)` para el hilo.
- `consultas (org_id, estado, prioridad, plazo_vence_en)` para la bandeja.
- `contactos (org_id, canal, id_canal)` único y `contactos (org_id, telefono_hash)`.
- `afiliados (org_id, dni_hash)` único.
- `eventos_meta (id_evento)` único y `envios (clave_idempotencia)` único.

## Retención y borrado

| Dato | Conservación |
| --- | --- |
| Mensajes y adjuntos | Según la política que defina UTEDyC; borrado automático al vencer |
| Consentimientos | Mientras exista el contacto, más el plazo legal que defina el asesor |
| Auditoría | 2 años |
| `eventos_meta` | 30 días después de procesados |
| Validaciones | 90 días |

Un pedido de supresión de un afiliado borra su ficha, contactos, mensajes y adjuntos, y deja en `auditoria` el registro del borrado sin datos personales.

## Migraciones

- Drizzle Kit genera las migraciones; se revisan a mano antes de aplicarlas.
- Cada migración que crea una tabla de negocio incluye su política RLS en el mismo archivo.
- Nunca se edita una migración ya aplicada; se crea una nueva.
- Las migraciones corren en pruebas antes que en producción, con una copia restaurada.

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
