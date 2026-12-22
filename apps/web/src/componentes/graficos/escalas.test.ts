import { describe, expect, it } from 'vitest';
import { agruparResto, angulos, escalaLineal, nivelDeIntensidad, ticksBonitos } from './escalas';

describe('escalas', () => {
  it('escalaLineal mapea dominio a rango y tolera dominio vacío', () => {
    const e = escalaLineal([0, 10], [100, 0]);
    expect(e(0)).toBe(100);
    expect(e(5)).toBe(50);
    expect(escalaLineal([3, 3], [0, 10])(3)).toBe(0);
  });
  it('ticksBonitos usa pasos 1-2-5', () => {
    expect(ticksBonitos(0)).toEqual([0, 1]);
    expect(ticksBonitos(47, 4)).toEqual([0, 20, 40, 60]);
    expect(ticksBonitos(8, 4)).toEqual([0, 2, 4, 6, 8]);
    expect(ticksBonitos(1000, 4).at(-1)).toBeGreaterThanOrEqual(1000);
  });
  it('agruparResto pliega lo que excede en "Otros"', () => {
    const f = Array.from({ length: 8 }, (_, i) => ({ clave: `c${i}`, cantidad: 10 - i }));
    const r = agruparResto(f, 6, 'Otros');
    expect(r).toHaveLength(6);
    expect(r.at(-1)).toEqual({ clave: 'Otros', cantidad: 5 + 4 + 3 });
    expect(agruparResto(f.slice(0, 3), 6, 'Otros')).toHaveLength(3);
  });
  it('angulos suman una vuelta y saltean ceros', () => {
    const a = angulos([1, 1, 2]);
    expect(a[0]).toEqual({ inicio: 0, fin: Math.PI / 2 });
    expect(a[2]?.fin).toBeCloseTo(Math.PI * 2);
    expect(angulos([0, 0])).toEqual([]);
  });
  it('nivelDeIntensidad: 0 solo para cero', () => {
    expect(nivelDeIntensidad(0, 10, 4)).toBe(0);
    expect(nivelDeIntensidad(1, 10, 4)).toBe(1);
    expect(nivelDeIntensidad(10, 10, 4)).toBe(4);
  });
});
