import { describe, expect, it } from 'vitest';
import { cargarEntorno, NOMBRE_PRODUCTO_POR_DEFECTO } from './entorno';

describe('cargarEntorno', () => {
  it('usa el nombre de producto neutro cuando no hay APP_NAME', () => {
    expect(cargarEntorno({}).APP_NAME).toBe(NOMBRE_PRODUCTO_POR_DEFECTO);
  });

  it('toma APP_NAME y el SMTP de desarrollo del entorno', () => {
    const entorno = cargarEntorno({
      APP_NAME: 'Atención',
      SMTP_HOST: 'localhost',
      SMTP_PORT: '1025',
    });
    expect(entorno).toMatchObject({
      APP_NAME: 'Atención',
      SMTP_HOST: 'localhost',
      SMTP_PORT: 1025,
    });
  });

  it('rechaza un puerto inválido', () => {
    expect(() => cargarEntorno({ SMTP_PORT: 'abc' })).toThrow();
  });
});
