import { describe, expect, it } from 'vitest';
import { CupoAgotado } from '../errores';
import { art } from '../pruebas/fixtures';
import { type ContactoParaAviso, cupoRestante, descontarCupo, destinatariosDeAviso } from './cupo';

describe('cupo mensual de avisos', () => {
  it('calcula lo que queda', () => {
    expect(cupoRestante({ cupoMensual: 2, usadosEnElMes: 0 })).toBe(2);
    expect(cupoRestante({ cupoMensual: 2, usadosEnElMes: 5 })).toBe(0);
  });

  it('un aviso que cuenta descuenta uno', () => {
    expect(descontarCupo({ cupoMensual: 2, usadosEnElMes: 1, cuentaCupo: true })).toEqual({
      usadosEnElMes: 2,
      restante: 0,
    });
  });

  it('con el cupo agotado, un aviso que cuenta falla con CupoAgotado', () => {
    expect(() => descontarCupo({ cupoMensual: 2, usadosEnElMes: 2, cuentaCupo: true })).toThrow(
      CupoAgotado,
    );
  });

  it('un aviso que no cuenta no descuenta ni se bloquea', () => {
    expect(descontarCupo({ cupoMensual: 2, usadosEnElMes: 2, cuentaCupo: false })).toEqual({
      usadosEnElMes: 2,
      restante: 0,
    });
  });
});

describe('quiénes reciben el aviso', () => {
  const alta = {
    tipo: 'avisos' as const,
    accion: 'alta' as const,
    origen: 'enlace' as const,
    versionTexto: 1,
    creadaEn: art('2026-12-01', '10:00'),
    mensajeIdMeta: null,
  };
  const baja = { ...alta, accion: 'baja' as const, creadaEn: art('2026-12-20', '10:00') };
  const contactos: ContactoParaAviso[] = [
    { id: 'con-permiso', registros: [alta], afiliadoActivo: true },
    { id: 'sin-permiso', registros: [], afiliadoActivo: true },
    { id: 'baja-reciente', registros: [alta, baja], afiliadoActivo: true },
    { id: 'afiliacion-inactiva', registros: [alta], afiliadoActivo: false },
    {
      id: 'solo-atencion',
      registros: [{ ...alta, tipo: 'atencion' as const }],
      afiliadoActivo: true,
    },
  ];

  it('solo quienes dieron permiso de avisos y siguen afiliados', () => {
    expect(destinatariosDeAviso(contactos)).toEqual(['con-permiso']);
  });
});
