import type { Canal, EstadoConsulta } from '@plataforma/shared';

// Errores de dominio con código estable: la API los traduce a mensajes en español.
export class ErrorDeDominio extends Error {
  constructor(
    readonly codigo: string,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = new.target.name;
  }
}

export class TransicionInvalida extends ErrorDeDominio {
  constructor(
    readonly desde: EstadoConsulta,
    readonly hasta: EstadoConsulta,
  ) {
    super('TRANSICION_INVALIDA', `Una consulta ${desde} no puede pasar a ${hasta}`);
  }
}

export class ReaperturaFueraDePlazo extends ErrorDeDominio {
  constructor(readonly dias: number) {
    super(
      'REAPERTURA_FUERA_DE_PLAZO',
      `Pasaron más de ${dias} días: corresponde una consulta nueva (plazo de reapertura vencido)`,
    );
  }
}

export class VentanaVencida extends ErrorDeDominio {
  constructor(
    readonly canal: Canal,
    readonly alternativas: readonly string[],
  ) {
    super(
      'VENTANA_VENCIDA',
      `La ventana de respuesta de ${canal} está vencida: solo se puede enviar ${alternativas.join(' o ') || 'nada'}`,
    );
  }
}

export class CupoAgotado extends ErrorDeDominio {
  constructor() {
    super('CUPO_AGOTADO', 'Se agotó el cupo mensual de avisos');
  }
}

export class ConfiguracionInvalida extends ErrorDeDominio {
  constructor(mensaje: string) {
    super('CONFIGURACION_INVALIDA', mensaje);
  }
}

export class NotaObligatoria extends ErrorDeDominio {
  constructor() {
    super('NOTA_OBLIGATORIA', 'La derivación necesita una nota interna');
  }
}

export class RespuestaVacia extends ErrorDeDominio {
  constructor() {
    super('RESPUESTA_VACIA', 'La respuesta del área no puede estar vacía');
  }
}

export class DerivacionSinRespuesta extends ErrorDeDominio {
  constructor() {
    super('DERIVACION_SIN_RESPUESTA', 'El área todavía no respondió esta derivación');
  }
}

export class ConsentimientoInvalido extends ErrorDeDominio {
  constructor(mensaje: string) {
    super('CONSENTIMIENTO_INVALIDO', mensaje);
  }
}

export class CambioDeNumeroInvalido extends ErrorDeDominio {
  constructor(mensaje: string) {
    super('CAMBIO_DE_NUMERO_INVALIDO', mensaje);
  }
}

export class SeparacionInvalida extends ErrorDeDominio {
  constructor() {
    super('SEPARACION_INVALIDA', 'Solo se puede separar una consulta que fue reabierta');
  }
}
