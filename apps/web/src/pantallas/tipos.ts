import type { Canal, EstadoConsulta } from '@plataforma/shared';

export type ItemBandeja = {
  id: string;
  canal: Canal;
  nombre: string;
  validado: boolean;
  extracto: string;
  ultimoEsEntrante: boolean;
  ultimoMensajeEn: string | null;
  consulta: {
    id: string;
    estado: EstadoConsulta;
    prioridad: 'normal' | 'urgente';
    tema: string | null;
    plazoVenceEn: string | null;
    vencida: boolean;
    reabierta: boolean;
    sinAsignar: boolean;
  };
  consultasAbiertas: number;
  ventana: { nivel: 'ok' | 'alerta' | 'vencida'; restanteMs: number; venceEn: string | null };
};

export type DetalleConversacion = {
  conversacion: { id: string; canal: Canal; ultimoEntranteEn: string | null };
  contacto: {
    id: string;
    nombrePerfil: string | null;
    validado: boolean;
    estadoValidacion: string;
  };
  afiliado: {
    id: string;
    numero: string;
    nombre: string;
    empleador: string | null;
    zona: string | null;
    estado: string;
    preferenciaContacto: string | null;
    fechaAfiliacion: string | null;
    dni: string;
  } | null;
  consentimientos: { atencion: boolean; avisos: boolean };
  consultas: {
    id: string;
    estado: EstadoConsulta;
    prioridad: 'normal' | 'urgente';
    temaId: string | null;
    tema: string | null;
    areaId: string | null;
    area: string | null;
    responsable: string | null;
    responsableId: string | null;
    plazoVenceEn: string | null;
    creadaEn: string;
    reabiertaVeces: number;
    vencida: boolean;
    derivacion: {
      id: string;
      nota: string;
      respuesta: string | null;
      respondidaEn: string | null;
      revisadaEn: string | null;
    } | null;
  }[];
  mensajes: {
    id: string;
    consultaId: string | null;
    direccion: 'entrante' | 'saliente';
    origen: 'afiliado' | 'panel' | 'sistema';
    texto: string | null;
    estado: string;
    creadoEn: string;
  }[];
  notas: {
    id: string;
    consultaId: string;
    texto: string;
    creadoEn: string;
    autor: string | null;
  }[];
  ventana: {
    nivel: 'ok' | 'alerta' | 'vencida';
    restanteMs: number;
    venceEn: string | null;
    ofrece: string[];
    abierta: boolean;
  };
};

export type RespuestaRapida = { id: string; atajo: string; texto: string };

export type Area = { id: string; nombre: string };
export type DerivacionArea = {
  id: string;
  consultaId: string;
  nota: string;
  respuesta: string | null;
  plazoVenceEn: string | null;
  creadoEn: string;
  estado: string;
  tema: string | null;
  area: string;
};
