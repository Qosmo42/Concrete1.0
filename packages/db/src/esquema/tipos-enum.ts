import {
  ACCIONES_CONSENTIMIENTO,
  CANALES,
  CATEGORIAS_PLANTILLA,
  CATEGORIAS_USO,
  DIRECCIONES_MENSAJE,
  ESTADOS_AFILIADO,
  ESTADOS_APROBACION_PLANTILLA,
  ESTADOS_AVISO,
  ESTADOS_CONSULTA,
  ESTADOS_CUENTA_CANAL,
  ESTADOS_DESTINATARIO,
  ESTADOS_MENSAJE,
  ESTADOS_ORGANIZACION,
  ESTADOS_VALIDACION_CONTACTO,
  ORIGENES_CONSENTIMIENTO,
  ORIGENES_MENSAJE,
  PREFERENCIAS_CONTACTO,
  PRIORIDADES,
  RESULTADOS_VALIDACION,
  ROLES_MIEMBRO,
  TIPOS_CONSENTIMIENTO,
  TIPOS_MENSAJE,
  TIPOS_PLAZO,
} from '@plataforma/shared';
import { pgEnum } from 'drizzle-orm/pg-core';

export const estadoOrganizacionEnum = pgEnum('estado_organizacion', ESTADOS_ORGANIZACION);
export const rolMiembroEnum = pgEnum('rol_miembro', ROLES_MIEMBRO);
export const estadoAfiliadoEnum = pgEnum('estado_afiliado', ESTADOS_AFILIADO);
export const preferenciaContactoEnum = pgEnum('preferencia_contacto', PREFERENCIAS_CONTACTO);
export const canalEnum = pgEnum('canal', CANALES);
export const estadoValidacionContactoEnum = pgEnum(
  'estado_validacion_contacto',
  ESTADOS_VALIDACION_CONTACTO,
);
export const tipoConsentimientoEnum = pgEnum('tipo_consentimiento', TIPOS_CONSENTIMIENTO);
export const accionConsentimientoEnum = pgEnum('accion_consentimiento', ACCIONES_CONSENTIMIENTO);
export const origenConsentimientoEnum = pgEnum('origen_consentimiento', ORIGENES_CONSENTIMIENTO);
export const resultadoValidacionEnum = pgEnum('resultado_validacion', RESULTADOS_VALIDACION);
export const estadoConsultaEnum = pgEnum('estado_consulta', ESTADOS_CONSULTA);
export const prioridadEnum = pgEnum('prioridad', PRIORIDADES);
export const tipoPlazoEnum = pgEnum('tipo_plazo', TIPOS_PLAZO);
export const direccionMensajeEnum = pgEnum('direccion_mensaje', DIRECCIONES_MENSAJE);
export const origenMensajeEnum = pgEnum('origen_mensaje', ORIGENES_MENSAJE);
export const tipoMensajeEnum = pgEnum('tipo_mensaje', TIPOS_MENSAJE);
export const estadoMensajeEnum = pgEnum('estado_mensaje', ESTADOS_MENSAJE);
export const categoriaPlantillaEnum = pgEnum('categoria_plantilla', CATEGORIAS_PLANTILLA);
export const categoriaUsoEnum = pgEnum('categoria_uso', CATEGORIAS_USO);
export const estadoAprobacionPlantillaEnum = pgEnum(
  'estado_aprobacion_plantilla',
  ESTADOS_APROBACION_PLANTILLA,
);
export const estadoAvisoEnum = pgEnum('estado_aviso', ESTADOS_AVISO);
export const estadoDestinatarioEnum = pgEnum('estado_destinatario', ESTADOS_DESTINATARIO);
export const estadoCuentaCanalEnum = pgEnum('estado_cuenta_canal', ESTADOS_CUENTA_CANAL);
