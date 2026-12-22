// Textos de la página pública (voseo). Los nombres de la organización y las etiquetas vienen de su configuración.
export const t = {
  cargando: 'Cargando tu validación',
  saltar: 'Ir al contenido',

  // Portada
  portadaMeta: 'Validación de datos',
  bienvenidaTitulo: (org: string) => `Bienvenido/a a ${org}`,
  bienvenidaTexto:
    'Para ayudarte mejor necesitamos validar tus datos. Son dos pasos y lleva un minuto.',
  indiceTitulo: 'Qué vas a hacer',
  indice: ['Elegir qué permisos nos das', 'Cargar tus datos'] as const,
  garantia: 'El DNI se carga solo en esta página. Nunca te lo vamos a pedir por el chat.',
  empezar: 'Empezar',

  // Regla de avance
  capitulos: ['Permisos', 'Datos', 'Listo'] as const,
  avance: (n: number, total: number) => `Paso ${n} de ${total}`,

  // Permisos
  permisosTitulo: 'Tus permisos',
  permisosBajada: 'Elegí qué podemos hacer. Podés cambiarlo cuando quieras escribiéndonos.',
  permisoAtencion:
    'Acepto que me respondan mis consultas por este canal (necesario para continuar).',
  permisoAvisos: 'Quiero recibir avisos de la organización (opcional).',
  necesario: 'Necesario',
  opcional: 'Opcional',
  permisoFalta: 'Para seguir necesitamos que aceptes el primer permiso.',
  textoCompleto: 'Texto completo',
  continuar: 'Continuar',
  volver: 'Volver',

  // Datos
  datosTitulo: 'Tus datos',
  datosBajada: 'Los usamos solo para confirmar que figurás. No los compartimos.',
  dni: 'Número de DNI',
  dniAyuda: 'Solo números, sin puntos.',
  dniError: 'Escribí tu DNI con 7 u 8 números, sin puntos ni espacios.',
  datoError: (campo: string) => `Completá este dato: ${campo.toLowerCase()}.`,
  enviar: 'Validar mis datos',
  enviando: 'Enviando…',
  errorGeneral:
    'No pudimos enviar tus datos. Revisá tu conexión y probá de nuevo; si sigue, escribinos por el chat.',
  selloErrorEnvio: 'No pudimos enviar',

  // Confirmación
  listoTitulo: 'Recibimos tu solicitud',
  listoTexto:
    'Si tus datos coinciden con el padrón, te avisamos por el chat en unos instantes. Ya podés cerrar esta página.',
  selloRecibida: 'Recibida',
  folio: 'N.º',
  folioNota: 'Constancia de envío de esta solicitud.',

  // Enlace inválido / error de carga
  invalidoSello: 'Enlace vencido',
  invalidoTitulo: 'Este enlace ya no sirve',
  enlaceInvalido:
    'Este enlace no es válido o ya venció. Volvé a escribirnos por el chat y te mandamos uno nuevo.',
  invalidoAyuda: 'Los enlaces duran 30 minutos y se usan una sola vez.',
  errorCargaSello: 'No pudimos cargar',
  errorCargaTitulo: 'La página no se abrió',
  errorCarga:
    'Esto no salió como esperábamos. Revisá tu conexión y reintentá; si sigue, escribinos por el chat.',
  reintentar: 'Reintentar',
} as const;
