import { describe, expect, it, vi } from 'vitest';
import type { Dependencias } from './trabajos';

vi.mock('./trabajos', () => ({
  procesarVencimientos: vi.fn(async (_d: unknown, org: string) => {
    if (org === 'rota') throw new Error('falla');
    return { escaladas: 1, avisadas: 0 };
  }),
  procesarCierres: vi.fn(),
  procesarAvisosAAreas: vi.fn(),
}));

import { ejecutarTrabajo } from './planificador';

describe('ejecutarTrabajo', () => {
  it('un fallo en una organización no frena a las demás y queda registrado', async () => {
    const errores: string[] = [];
    const r = await ejecutarTrabajo('vencimientos', {} as Dependencias, ['a', 'rota', 'b'], (org) =>
      errores.push(org),
    );
    expect(Object.keys(r)).toEqual(['a', 'b']);
    expect(errores).toEqual(['rota']);
  });
});
