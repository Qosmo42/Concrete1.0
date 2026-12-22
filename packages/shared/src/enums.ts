// Uniones de literales compartidas. Drizzle, el dominio y la interfaz usan las mismas listas.

export const ESTADOS_ORGANIZACION = ['activa', 'suspendida'] as const;
export type EstadoOrganizacion = (typeof ESTADOS_ORGANIZACION)[number];

export const ROLES_MIEMBRO = ['admin', 'operadora', 'suplente', 'area', 'comision'] as const;
export type RolMiembro = (typeof ROLES_MIEMBRO)[number];

export const ESTADOS_AFILIADO = ['activo', 'inactivo'] as const;
export type EstadoAfiliado = (typeof ESTADOS_AFILIADO)[number];

export const PREFERENCIAS_CONTACTO = ['whatsapp', 'correo', 'telefono'] as const;
export type PreferenciaContacto = (typeof PREFERENCIAS_CONTACTO)[number];

export const CANALES = ['whatsapp', 'instagram', 'messenger'] as const;
export type Canal = (typeof CANALES)[number];

export const ESTADOS_VALIDACION_CONTACTO = ['sin_validar', 'pendiente', 'validado'] as const;
export type EstadoValidacionContacto = (typeof ESTADOS_VALIDACION_CONTACTO)[number];

export const TIPOS_CONSENTIMIENTO = ['atencion', 'avisos'] as const;
export type TipoConsentimiento = (typeof TIPOS_CONSENTIMIENTO)[number];

export const ACCIONES_CONSENTIMIENTO = ['alta', 'baja'] as const;
export type AccionConsentimiento = (typeof ACCIONES_CONSENTIMIENTO)[number];

// 'mensaje' cubre la palabra BAJA escrita por el afiliado en el chat.
export const ORIGENES_CONSENTIMIENTO = ['enlace', 'qr', 'delegado', 'papel', 'mensaje'] as const;
export type OrigenConsentimiento = (typeof ORIGENES_CONSENTIMIENTO)[number];

export const RESULTADOS_VALIDACION = ['validado', 'no_encontrado', 'bloqueado'] as const;
export type ResultadoValidacion = (typeof RESULTADOS_VALIDACION)[number];

export const ESTADOS_CONSULTA = [
  'nueva',
  'en_atencion',
  'derivada',
  'escalada',
  'respuesta_area',
  'esperando_afiliado',
  'resuelta',
  'cerrada',
] as const;
export type EstadoConsulta = (typeof ESTADOS_CONSULTA)[number];

export const PRIORIDADES = ['normal', 'urgente'] as const;
export type Prioridad = (typeof PRIORIDADES)[number];

export const TIPOS_PLAZO = ['habiles', 'corridas'] as const;
export type TipoPlazo = (typeof TIPOS_PLAZO)[number];

export const DIRECCIONES_MENSAJE = ['entrante', 'saliente'] as const;
export type DireccionMensaje = (typeof DIRECCIONES_MENSAJE)[number];

export const ORIGENES_MENSAJE = ['afiliado', 'app', 'panel', 'sistema'] as const;
export type OrigenMensaje = (typeof ORIGENES_MENSAJE)[number];

export const TIPOS_MENSAJE = [
  'texto',
  'imagen',
  'audio',
  'video',
  'documento',
  'interactivo',
  'plantilla',
] as const;
export type TipoMensaje = (typeof TIPOS_MENSAJE)[number];

// 'pendiente' es el mensaje saliente que todavía no se mandó al canal.
export const ESTADOS_MENSAJE = ['pendiente', 'enviado', 'entregado', 'leido', 'fallido'] as const;
export type EstadoMensaje = (typeof ESTADOS_MENSAJE)[number];

export const CATEGORIAS_PLANTILLA = ['utilidad', 'marketing'] as const;
export type CategoriaPlantilla = (typeof CATEGORIAS_PLANTILLA)[number];

export const CATEGORIAS_USO = ['utilidad', 'marketing', 'servicio'] as const;
export type CategoriaUso = (typeof CATEGORIAS_USO)[number];

export const ESTADOS_APROBACION_PLANTILLA = ['pendiente', 'aprobada', 'rechazada'] as const;
export type EstadoAprobacionPlantilla = (typeof ESTADOS_APROBACION_PLANTILLA)[number];

export const ESTADOS_AVISO = [
  'borrador',
  'programado',
  'enviando',
  'enviado',
  'cancelado',
] as const;
export type EstadoAviso = (typeof ESTADOS_AVISO)[number];

export const ESTADOS_DESTINATARIO = [
  'pendiente',
  'enviado',
  'entregado',
  'leido',
  'fallido',
  'omitido',
] as const;
export type EstadoDestinatario = (typeof ESTADOS_DESTINATARIO)[number];

export const ESTADOS_CUENTA_CANAL = ['activa', 'inactiva'] as const;
export type EstadoCuentaCanal = (typeof ESTADOS_CUENTA_CANAL)[number];
