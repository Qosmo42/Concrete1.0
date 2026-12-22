import { describe, expect, it } from 'vitest';
import {
  mediana,
  porcentaje,
  resumenBarras,
  resumenCalor,
  resumenHistograma,
  resumenProporcion,
  resumenSerie,
  variacion,
} from './resumen';

describe('resumen de gráficos', () => {
  it('porcentaje redondea y no divide por cero', () => {
    expect(porcentaje(1, 3)).toBe(33);
    expect(porcentaje(0, 0)).toBe(0);
  });

  it('resumenBarras nombra el total y la categoría mayor', () => {
    const t = resumenBarras('Por canal', [
      { clave: 'WhatsApp', cantidad: 6 },
      { clave: 'Instagram', cantidad: 2 },
    ]);
    expect(t).toBe('Por canal: 8 en total. Mayor: WhatsApp, 6 (75 %).');
  });

  it('resumenBarras sin datos usa el texto de sin datos', () => {
    expect(resumenBarras('Por tema', [])).toBe('Por tema: todavía no hay datos de este período.');
    expect(resumenBarras('Por tema', [{ clave: 'A', cantidad: 0 }])).toBe(
      'Por tema: todavía no hay datos de este período.',
    );
  });

  it('resumenProporcion describe parte y total', () => {
    expect(resumenProporcion('Identidad validada', 3, 4)).toBe(
      'Identidad validada: 3 de 4 (75 %).',
    );
  });
});

describe('resúmenes de series, histograma y calor', () => {
  it('mediana', () => {
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([1, 2, 3, 4])).toBe(2.5);
    expect(mediana([])).toBeNull();
  });
  it('resumenSerie nombra rango, pico y total', () => {
    expect(resumenSerie('Volumen', ['1 may', '2 may', '3 may'], [4, 10, 6], 'consultas')).toBe(
      'Volumen: 20 consultas entre 1 may y 3 may. Pico: 10 el 2 may. Último período: 6.',
    );
  });
  it('resumenSerie sin datos', () => {
    expect(resumenSerie('Volumen', [], [], 'consultas')).toBe(
      'Volumen: todavía no hay datos de este período.',
    );
  });
  it('resumenHistograma informa el tramo más frecuente', () => {
    expect(
      resumenHistograma('Resolución', [
        { clave: '1 a 4 h', cantidad: 3 },
        { clave: '4 a 24 h', cantidad: 1 },
      ]),
    ).toBe('Resolución: 4 consultas resueltas. El tramo más frecuente es 1 a 4 h, con 3 (75 %).');
  });
  it('resumenCalor encuentra el pico', () => {
    const t = resumenCalor('Cuándo llegan', [
      { dia: 1, hora: 10, cantidad: 3 },
      { dia: 2, hora: 15, cantidad: 9 },
    ]);
    expect(t).toBe('Cuándo llegan: el pico es martes a las 15 h con 9 consultas (12 en total).');
  });
});

describe('variacion', () => {
  it('calcula el cambio porcentual', () => {
    expect(variacion(120, 100)).toBe('+20 %');
    expect(variacion(75, 100)).toBe('−25 %');
    expect(variacion(100, 100)).toBe('sin cambios');
    expect(variacion(5, 0)).toBeNull();
  });
});
