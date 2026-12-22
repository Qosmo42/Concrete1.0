import type { TipoPlazo } from '@plataforma/shared';
import { transicionar } from '../consultas/maquina-estados';
import type { Consulta } from '../consultas/tipos';
import {
  DerivacionSinRespuesta,
  NotaObligatoria,
  RespuestaVacia,
  TransicionInvalida,
} from '../errores';
import type { Calendario } from '../plazos/calendario';
import { calcularPlazo } from '../plazos/plazos';

export type Derivacion = {
  areaId: string;
  responsableId: string | null;
  nota: string;
  respuesta: string | null;
  respondidaEn: Date | null;
  revisadaPor: string | null;
  revisadaEn: Date | null;
  plazoVenceEn: Date | null;
  creadaEn: Date;
};

export function derivarConsulta(datos: {
  consulta: Consulta;
  areaId: string;
  responsableId: string | null;
  nota: string;
  plazoHoras: number | null;
  tipoPlazo: TipoPlazo | null;
  ahora: Date;
  calendario: Calendario;
}): { consulta: Consulta; derivacion: Derivacion } {
  if (datos.nota.trim() === '') throw new NotaObligatoria();
  const derivada = {
    ...transicionar(datos.consulta, 'derivada', datos.ahora),
    areaId: datos.areaId,
  };
  return {
    consulta: derivada,
    derivacion: {
      areaId: datos.areaId,
      responsableId: datos.responsableId,
      nota: datos.nota.trim(),
      respuesta: null,
      respondidaEn: null,
      revisadaPor: null,
      revisadaEn: null,
      plazoVenceEn: calcularPlazo({
        prioridad: datos.consulta.prioridad,
        plazoHoras: datos.plazoHoras,
        tipoPlazo: datos.tipoPlazo,
        desde: datos.ahora,
        calendario: datos.calendario,
      }),
      creadaEn: datos.ahora,
    },
  };
}

export function registrarRespuestaArea(datos: {
  consulta: Consulta;
  derivacion: Derivacion;
  respuesta: string;
  ahora: Date;
}): { consulta: Consulta; derivacion: Derivacion } {
  if (datos.respuesta.trim() === '') throw new RespuestaVacia();
  return {
    consulta: transicionar(datos.consulta, 'respuesta_area', datos.ahora),
    derivacion: {
      ...datos.derivacion,
      respuesta: datos.respuesta.trim(),
      respondidaEn: datos.ahora,
    },
  };
}

// La operadora revisa la respuesta del área y la envía al afiliado.
export function revisarYEnviar(datos: {
  consulta: Consulta;
  derivacion: Derivacion;
  revisorId: string;
  ahora: Date;
  resolver: boolean;
}): { consulta: Consulta; derivacion: Derivacion } {
  if (datos.consulta.estado !== 'respuesta_area') {
    throw new TransicionInvalida(
      datos.consulta.estado,
      datos.resolver ? 'resuelta' : 'esperando_afiliado',
    );
  }
  if (datos.derivacion.respondidaEn === null) throw new DerivacionSinRespuesta();
  return {
    consulta: transicionar(
      datos.consulta,
      datos.resolver ? 'resuelta' : 'esperando_afiliado',
      datos.ahora,
    ),
    derivacion: { ...datos.derivacion, revisadaPor: datos.revisorId, revisadaEn: datos.ahora },
  };
}

export function escalarConsulta(datos: { consulta: Consulta; ahora: Date }): Consulta {
  return transicionar(datos.consulta, 'escalada', datos.ahora);
}
