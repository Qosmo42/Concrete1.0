import { describe, expect, it } from 'vitest';
import { CambioDeNumeroInvalido } from '../errores';
import { art } from '../pruebas/fixtures';
import { type ContactoNumero, planificarCambioDeNumero } from './cambio-de-numero';

const ahora = art('2026-12-21', '10:00');
const anterior: ContactoNumero = {
  id: 'viejo',
  canal: 'whatsapp',
  afiliadoId: 'af-1',
  estadoValidacion: 'validado',
  dadoDeBajaEn: null,
};
const nuevo: ContactoNumero = {
  id: 'nuevo',
  canal: 'whatsapp',
  afiliadoId: 'af-1',
  estadoValidacion: 'validado',
  dadoDeBajaEn: null,
};

describe('cambio de número', () => {
  it('el historial se mueve al número nuevo y el anterior queda de baja', () => {
    expect(planificarCambioDeNumero({ anterior, nuevo, ahora })).toEqual({
      moverHistorialDe: 'viejo',
      moverHistorialA: 'nuevo',
      bajaAnterior: { contactoId: 'viejo', dadoDeBajaEn: ahora, reemplazadoPorId: 'nuevo' },
      heredaConsentimientos: false,
    });
  });

  it('el nuevo número tiene que estar validado para el mismo afiliado', () => {
    expect(() =>
      planificarCambioDeNumero({
        anterior,
        nuevo: { ...nuevo, estadoValidacion: 'pendiente' },
        ahora,
      }),
    ).toThrow(CambioDeNumeroInvalido);
    expect(() =>
      planificarCambioDeNumero({ anterior, nuevo: { ...nuevo, afiliadoId: 'af-2' }, ahora }),
    ).toThrow(CambioDeNumeroInvalido);
    expect(() =>
      planificarCambioDeNumero({ anterior, nuevo: { ...nuevo, afiliadoId: null }, ahora }),
    ).toThrow(CambioDeNumeroInvalido);
  });

  it('no se cambia un número ya dado de baja, ni a sí mismo, ni entre canales distintos', () => {
    expect(() =>
      planificarCambioDeNumero({ anterior: { ...anterior, dadoDeBajaEn: ahora }, nuevo, ahora }),
    ).toThrow(CambioDeNumeroInvalido);
    expect(() => planificarCambioDeNumero({ anterior, nuevo: anterior, ahora })).toThrow(
      CambioDeNumeroInvalido,
    );
    expect(() =>
      planificarCambioDeNumero({ anterior, nuevo: { ...nuevo, canal: 'instagram' }, ahora }),
    ).toThrow(CambioDeNumeroInvalido);
  });
});
