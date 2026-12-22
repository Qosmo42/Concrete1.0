import type { EtiquetasUi, TipoPlazo } from '@plataforma/shared';
import { logoSvg } from './utilidades';

export type DefinicionTema = {
  nombre: string;
  area: string | null;
  urgente: boolean;
  plazoHoras: number | null;
  tipoPlazo: TipoPlazo | null;
  fueraDeCanal: boolean;
  mensajes: string[];
};

export type DefinicionOrganizacion = {
  slug: string;
  nombre: string;
  nombreProducto: string | null;
  logoUrl: string;
  colorPrincipal: string;
  colorAcento: string;
  zonaHoraria: string;
  etiquetasUi: EtiquetasUi;
  campoValidacion: 'empleador' | 'zona';
  semilla: number;
  areas: { nombre: string; email: string }[];
  temas: DefinicionTema[];
  // 0 = domingo. Hora local de la organización.
  horarios: { dia: number; desde: string; hasta: string }[];
  feriados: { fecha: string; nombre: string }[];
  config: {
    textoBienvenida: string;
    mensajeFueraDeHorario: string;
    telefonoUrgencias: string;
    cupoAvisosMensual: number;
  };
  textosConsentimiento: { atencion: string[]; avisos: string[] };
  respuestas: { atajo: string; texto: string; variables: string[] }[];
  conocimiento: { titulo: string; contenido: string }[];
  empleadores: string[];
  zonas: string[];
  etiquetas: { nombre: string; color: string }[];
  segmentos: { nombre: string; regla: Record<string, unknown> }[];
  plantillas: {
    nombreMeta: string;
    categoria: 'utilidad' | 'marketing';
    cuerpo: string;
    variables: string[];
  }[];
  avisoTitulo: string;
  usuarios: {
    clave: string;
    nombre: string;
    rol: 'admin' | 'operadora' | 'suplente' | 'area' | 'comision';
    area?: string;
  }[];
};

// Tema de ejemplo en verde y naranja (paleta del Doc 2 como tema de muestra).
const comercio: DefinicionOrganizacion = {
  slug: 'comercio-litoral',
  nombre: 'Sindicato de Trabajadores del Comercio del Litoral',
  nombreProducto: null,
  logoUrl: logoSvg('C', '#3D6E05'),
  colorPrincipal: '#3D6E05',
  colorAcento: '#D95B33',
  zonaHoraria: 'America/Argentina/Buenos_Aires',
  etiquetasUi: {
    afiliado: 'afiliado',
    afiliados: 'afiliados',
    padron: 'padrón',
    delegacion: 'delegación',
    empleador: 'lugar de trabajo',
  },
  campoValidacion: 'empleador',
  semilla: 20261219,
  areas: [
    { nombre: 'Asesoría Legal', email: 'legal@comercio-litoral.ejemplo.test' },
    { nombre: 'Secretaría Gremial', email: 'gremial@comercio-litoral.ejemplo.test' },
    { nombre: 'Tesorería', email: 'tesoreria@comercio-litoral.ejemplo.test' },
    { nombre: 'Administración', email: 'administracion@comercio-litoral.ejemplo.test' },
  ],
  temas: [
    {
      nombre: 'Conflicto laboral',
      area: 'Asesoría Legal',
      urgente: true,
      plazoHoras: 4,
      tipoPlazo: null,
      fueraDeCanal: false,
      mensajes: [
        'Me cambiaron el horario sin avisar y no me quieren pagar las horas extra.',
        'Mi encargado me amenaza con suspensiones si no hago horas de más.',
      ],
    },
    {
      nombre: 'Despido',
      area: 'Asesoría Legal',
      urgente: true,
      plazoHoras: 2,
      tipoPlazo: null,
      fueraDeCanal: false,
      mensajes: ['Hoy me avisaron que me despiden. ¿Qué tengo que hacer?'],
    },
    {
      nombre: 'Convenio y paritarias',
      area: 'Secretaría Gremial',
      urgente: false,
      plazoHoras: 48,
      tipoPlazo: null,
      fueraDeCanal: false,
      mensajes: ['¿Cuándo se define el aumento de la paritaria de este año?'],
    },
    {
      nombre: 'Licencias y vacaciones',
      area: 'Administración',
      urgente: false,
      plazoHoras: 24,
      tipoPlazo: null,
      fueraDeCanal: false,
      mensajes: ['Quiero saber cuántos días de vacaciones me corresponden este año.'],
    },
    {
      nombre: 'Cuota sindical',
      area: 'Tesorería',
      urgente: false,
      plazoHoras: 24,
      tipoPlazo: 'corridas',
      fueraDeCanal: false,
      mensajes: ['Me descontaron dos veces la cuota este mes, ¿lo pueden revisar?'],
    },
    {
      nombre: 'Obra social',
      area: null,
      urgente: false,
      plazoHoras: null,
      tipoPlazo: null,
      fueraDeCanal: true,
      mensajes: ['Necesito autorizar un estudio médico, ¿cómo hago?'],
    },
    {
      nombre: 'Otra consulta',
      area: null,
      urgente: false,
      plazoHoras: 24,
      tipoPlazo: null,
      fueraDeCanal: false,
      mensajes: ['Hola, tengo una consulta que no sé a quién dirigir.'],
    },
  ],
  horarios: [1, 2, 3, 4, 5].map((dia) => ({ dia, desde: '08:00', hasta: '16:00' })),
  feriados: [
    { fecha: '2026-12-25', nombre: 'Navidad' },
    { fecha: '2027-01-01', nombre: 'Año Nuevo' },
  ],
  config: {
    textoBienvenida:
      '¡Hola! Te damos la bienvenida al canal de atención del Sindicato de Trabajadores del Comercio del Litoral.',
    mensajeFueraDeHorario:
      'Recibimos tu mensaje. Atendemos de lunes a viernes de 8 a 16 h. Te respondemos apenas abramos. Si es una urgencia, llamá al 0800-555-0100.',
    telefonoUrgencias: '0800-555-0100',
    cupoAvisosMensual: 2,
  },
  textosConsentimiento: {
    atencion: [
      'Acepto que el Sindicato de Trabajadores del Comercio del Litoral me atienda por este canal y trate mis datos para responder mis consultas.',
    ],
    avisos: [
      'Acepto recibir avisos institucionales del Sindicato de Trabajadores del Comercio del Litoral por este canal.',
      'Acepto recibir avisos institucionales y novedades de convenio del Sindicato de Trabajadores del Comercio del Litoral. Puedo escribir BAJA cuando quiera.',
    ],
  },
  respuestas: [
    {
      atajo: 'saludo',
      texto: 'Hola {{nombre}}, gracias por escribirnos. ¿En qué te ayudamos?',
      variables: ['nombre'],
    },
    { atajo: 'horario', texto: 'Atendemos de lunes a viernes de 8 a 16 h.', variables: [] },
    {
      atajo: 'documentacion',
      texto:
        '{{nombre}}, para avanzar necesitamos que nos envíes una foto de tu último recibo de sueldo.',
      variables: ['nombre'],
    },
    {
      atajo: 'derivacion',
      texto: 'Derivamos tu consulta a {{area}}. Te vamos a responder por acá.',
      variables: ['area'],
    },
  ],
  conocimiento: [
    {
      titulo: 'Cómo pedir una licencia',
      contenido: 'La licencia se solicita con diez días de anticipación en Administración.',
    },
    {
      titulo: 'Documentación para consultas legales',
      contenido: 'Recibos de sueldo, telegrama y cualquier comunicación escrita del empleador.',
    },
  ],
  empleadores: [
    'Supermercado Del Puerto',
    'Tienda La Costanera',
    'Ferretería Don Aníbal',
    'Farmacia Central',
    'Librería El Estudiante',
    'Mayorista Litoral',
  ],
  zonas: ['Delegación Norte', 'Delegación Sur', 'Delegación Centro', 'Delegación Costa'],
  etiquetas: [
    { nombre: 'Delegado', color: '#3D6E05' },
    { nombre: 'Jubilado', color: '#8A887F' },
    { nombre: 'Joven', color: '#D95B33' },
  ],
  segmentos: [
    { nombre: 'Delegación Norte', regla: { zona: 'Delegación Norte' } },
    { nombre: 'Todo el padrón', regla: {} },
  ],
  plantillas: [
    {
      nombreMeta: 'recordatorio_asamblea',
      categoria: 'utilidad',
      cuerpo: 'Hola {{1}}, te recordamos la asamblea del {{2}}. Tu participación es importante.',
      variables: ['nombre', 'fecha'],
    },
    {
      nombreMeta: 'novedades_convenio',
      categoria: 'marketing',
      cuerpo: 'Hola {{1}}, tenemos novedades sobre el convenio. Mirá el detalle en {{2}}.',
      variables: ['nombre', 'enlace'],
    },
  ],
  avisoTitulo: 'Asamblea de fin de año',
  usuarios: [
    { clave: 'admin', nombre: 'Administración Institucional', rol: 'admin' },
    { clave: 'operadora', nombre: 'Operadora Titular', rol: 'operadora' },
    { clave: 'suplente', nombre: 'Operadora Suplente', rol: 'suplente' },
    {
      clave: 'legal',
      nombre: 'Responsable de Asesoría Legal',
      rol: 'area',
      area: 'Asesoría Legal',
    },
    { clave: 'gremial', nombre: 'Responsable Gremial', rol: 'area', area: 'Secretaría Gremial' },
    { clave: 'comision', nombre: 'Miembro de Comisión', rol: 'comision' },
  ],
};

// Segundo tema de ejemplo: azul tinta y ámbar, otro rubro y otras etiquetas.
const mutual: DefinicionOrganizacion = {
  slug: 'mutual-parana',
  nombre: 'Mutual Deportiva Río Paraná',
  nombreProducto: 'Atención al Socio',
  logoUrl: logoSvg('M', '#1E3A8A'),
  colorPrincipal: '#1E3A8A',
  colorAcento: '#B45309',
  zonaHoraria: 'America/Argentina/Buenos_Aires',
  etiquetasUi: {
    afiliado: 'socio',
    afiliados: 'socios',
    padron: 'registro de socios',
    delegacion: 'sede',
    empleador: 'categoría',
  },
  campoValidacion: 'zona',
  semilla: 20270105,
  areas: [
    { nombre: 'Tesorería', email: 'tesoreria@mutual-parana.ejemplo.test' },
    { nombre: 'Deportes', email: 'deportes@mutual-parana.ejemplo.test' },
    { nombre: 'Secretaría', email: 'secretaria@mutual-parana.ejemplo.test' },
    { nombre: 'Mantenimiento', email: 'mantenimiento@mutual-parana.ejemplo.test' },
  ],
  temas: [
    {
      nombre: 'Seguridad en instalaciones',
      area: 'Mantenimiento',
      urgente: true,
      plazoHoras: 6,
      tipoPlazo: null,
      fueraDeCanal: false,
      mensajes: ['El piso del vestuario está roto y hoy casi se lastima un chico.'],
    },
    {
      nombre: 'Accidente en actividad',
      area: 'Secretaría',
      urgente: true,
      plazoHoras: 3,
      tipoPlazo: null,
      fueraDeCanal: false,
      mensajes: ['Mi hijo se golpeó en el entrenamiento, ¿a quién tengo que avisar?'],
    },
    {
      nombre: 'Cuota social',
      area: 'Tesorería',
      urgente: false,
      plazoHoras: 24,
      tipoPlazo: null,
      fueraDeCanal: false,
      mensajes: [
        '¿Puedo pagar la cuota de este mes con tarjeta?',
        'No me figura el pago de la cuota de noviembre.',
      ],
    },
    {
      nombre: 'Actividades y turnos',
      area: 'Deportes',
      urgente: false,
      plazoHoras: 24,
      tipoPlazo: null,
      fueraDeCanal: false,
      mensajes: ['Quiero anotarme en natación para el año que viene, ¿hay cupo?'],
    },
    {
      nombre: 'Carnet y credenciales',
      area: 'Secretaría',
      urgente: false,
      plazoHoras: 48,
      tipoPlazo: null,
      fueraDeCanal: false,
      mensajes: ['Perdí mi carnet de socio, ¿cómo saco uno nuevo?'],
    },
    {
      nombre: 'Reintegros por lesión',
      area: null,
      urgente: false,
      plazoHoras: null,
      tipoPlazo: null,
      fueraDeCanal: true,
      mensajes: ['Necesito saber cómo se tramita un reintegro por una lesión.'],
    },
    {
      nombre: 'Baja de socio',
      area: 'Secretaría',
      urgente: false,
      plazoHoras: 72,
      tipoPlazo: 'corridas',
      fueraDeCanal: false,
      mensajes: ['Me mudo de ciudad y quiero dar de baja mi membresía.'],
    },
  ],
  horarios: [
    ...[1, 2, 3, 4, 5].map((dia) => ({ dia, desde: '09:00', hasta: '20:00' })),
    { dia: 6, desde: '09:00', hasta: '13:00' },
  ],
  feriados: [
    { fecha: '2026-12-25', nombre: 'Navidad' },
    { fecha: '2027-01-01', nombre: 'Año Nuevo' },
  ],
  config: {
    textoBienvenida:
      '¡Hola! Te damos la bienvenida a la atención al socio de la Mutual Deportiva Río Paraná.',
    mensajeFueraDeHorario:
      'Gracias por escribirnos. Atendemos de lunes a viernes de 9 a 20 h y sábados de 9 a 13 h. Para emergencias en el predio, llamá al 0800-555-0200.',
    telefonoUrgencias: '0800-555-0200',
    cupoAvisosMensual: 4,
  },
  textosConsentimiento: {
    atencion: [
      'Acepto que la Mutual Deportiva Río Paraná me atienda por este canal y trate mis datos para responder mis consultas.',
    ],
    avisos: [
      'Acepto recibir avisos de la Mutual Deportiva Río Paraná sobre actividades, torneos y novedades por este canal.',
    ],
  },
  respuestas: [
    {
      atajo: 'saludo',
      texto: '¡Hola {{nombre}}! Gracias por escribir a la Mutual. ¿En qué te ayudamos?',
      variables: ['nombre'],
    },
    {
      atajo: 'horario',
      texto: 'Atendemos de lunes a viernes de 9 a 20 h y sábados de 9 a 13 h.',
      variables: [],
    },
    {
      atajo: 'carnet',
      texto: '{{nombre}}, el carnet nuevo se retira en Secretaría presentando tu documento.',
      variables: ['nombre'],
    },
    {
      atajo: 'derivacion',
      texto: 'Pasamos tu consulta a {{area}}. Te respondemos por este medio.',
      variables: ['area'],
    },
  ],
  conocimiento: [
    {
      titulo: 'Horarios de la pileta',
      contenido: 'La pileta abre de lunes a sábado de 8 a 21 h, con turnos para clases.',
    },
    {
      titulo: 'Medios de pago de la cuota',
      contenido: 'Se puede abonar en Tesorería, por transferencia o con débito automático.',
    },
  ],
  empleadores: [
    'Categoría Activo',
    'Categoría Cadete',
    'Categoría Familiar',
    'Categoría Vitalicio',
  ],
  zonas: ['Sede Central', 'Sede Costanera', 'Sede Norte'],
  etiquetas: [
    { nombre: 'Jugador federado', color: '#1E3A8A' },
    { nombre: 'Familia', color: '#B45309' },
    { nombre: 'Veterano', color: '#64748B' },
  ],
  segmentos: [
    { nombre: 'Sede Central', regla: { zona: 'Sede Central' } },
    { nombre: 'Todos los socios', regla: {} },
  ],
  plantillas: [
    {
      nombreMeta: 'aviso_torneo',
      categoria: 'utilidad',
      cuerpo: 'Hola {{1}}, el torneo interno empieza el {{2}}. ¡Te esperamos!',
      variables: ['nombre', 'fecha'],
    },
    {
      nombreMeta: 'promo_actividades',
      categoria: 'marketing',
      cuerpo: 'Hola {{1}}, ya están abiertas las inscripciones a actividades de {{2}}.',
      variables: ['nombre', 'temporada'],
    },
  ],
  avisoTitulo: 'Torneo interno de verano',
  usuarios: [
    { clave: 'admin', nombre: 'Administración Institucional', rol: 'admin' },
    { clave: 'operadora', nombre: 'Operadora Titular', rol: 'operadora' },
    { clave: 'suplente', nombre: 'Operadora Suplente', rol: 'suplente' },
    { clave: 'deportes', nombre: 'Responsable de Deportes', rol: 'area', area: 'Deportes' },
    { clave: 'tesoreria', nombre: 'Responsable de Tesorería', rol: 'area', area: 'Tesorería' },
    { clave: 'comision', nombre: 'Miembro de Comisión', rol: 'comision' },
  ],
};

export const ORGANIZACIONES_FICTICIAS: readonly DefinicionOrganizacion[] = [comercio, mutual];

export const NOMBRES = [
  'Lucía',
  'Martín',
  'Camila',
  'Joaquín',
  'Valentina',
  'Mateo',
  'Sofía',
  'Tomás',
  'Julieta',
  'Nicolás',
  'Agustina',
  'Facundo',
  'Rocío',
  'Gonzalo',
  'Milagros',
  'Ezequiel',
  'Florencia',
  'Santiago',
  'Carolina',
  'Lautaro',
  'Daniela',
  'Federico',
  'Natalia',
  'Bruno',
  'Paula',
];
export const APELLIDOS = [
  'Acosta',
  'Benítez',
  'Cabrera',
  'Domínguez',
  'Escobar',
  'Figueroa',
  'Gómez',
  'Herrera',
  'Ibarra',
  'Juárez',
  'Luna',
  'Medina',
  'Navarro',
  'Ojeda',
  'Paz',
  'Quiroga',
  'Ríos',
  'Sosa',
  'Torres',
  'Vega',
  'Zárate',
  'Ledesma',
  'Maidana',
  'Rolón',
];
