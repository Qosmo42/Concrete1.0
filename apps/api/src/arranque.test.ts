import { cargarEntorno } from '@plataforma/shared';
import { describe, expect, it } from 'vitest';
import { verificarArranque } from './arranque';

const base = {
  APP_DATABASE_URL: 'postgres://app:x@localhost:5433/plataforma',
  CLAVE_CIFRADO: 'una-clave-de-prueba-larga',
  CLAVE_HASH: 'otra-clave-de-prueba-larga',
};

describe('verificación de arranque', () => {
  it('en desarrollo y pruebas arranca con la sesión de desarrollo', () => {
    expect(() =>
      verificarArranque(cargarEntorno({ ...base, NODE_ENV: 'development' })),
    ).not.toThrow();
    expect(() => verificarArranque(cargarEntorno({ ...base, NODE_ENV: 'test' }))).not.toThrow();
  });

  it('en producción no arranca: falta el TOTP obligatorio y la sesión de desarrollo no se monta', () => {
    expect(() => verificarArranque(cargarEntorno({ ...base, NODE_ENV: 'production' }))).toThrow(
      /TOTP/,
    );
  });
});
