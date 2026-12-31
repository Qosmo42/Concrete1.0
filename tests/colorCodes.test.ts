import { describe, it, expect } from 'vitest';
import {
  colorBandsToResistance,
  formatEngineeringValue,
  formatResistance,
  parseEngineeringValue,
  parseResistanceInput,
  resistanceToColorBands,
} from '../src/core/colorCodes';

describe('colorCodes — IEC 60062 4/5-band resistor math & parser', () => {
  it('computes accurate 4-band resistor color codes', () => {
    // 220 Ω ±5% -> Red Red Brown Gold
    const r220 = resistanceToColorBands(220, 4, 5);
    expect(r220.bands).toEqual(['red', 'red', 'brown', 'gold']);
    expect(r220.formattedValue).toBe('220 Ω');

    // 1 kΩ ±5% -> Brown Black Red Gold
    const r1k = resistanceToColorBands(1000, 4, 5);
    expect(r1k.bands).toEqual(['brown', 'black', 'red', 'gold']);

    // 4.7 kΩ ±5% -> Yellow Violet Red Gold
    const r4k7 = resistanceToColorBands(4700, 4, 5);
    expect(r4k7.bands).toEqual(['yellow', 'violet', 'red', 'gold']);

    // 10 kΩ ±5% -> Brown Black Orange Gold
    const r10k = resistanceToColorBands(10_000, 4, 5);
    expect(r10k.bands).toEqual(['brown', 'black', 'orange', 'gold']);

    // 4.7 Ω ±5% -> Yellow Violet Gold Gold
    const r4r7 = resistanceToColorBands(4.7, 4, 5);
    expect(r4r7.bands).toEqual(['yellow', 'violet', 'gold', 'gold']);
  });

  it('computes accurate 5-band precision resistor color codes', () => {
    // 4.7 kΩ ±1% -> Yellow Violet Black Brown Brown
    const r4k7 = resistanceToColorBands(4700, 5, 1);
    expect(r4k7.bands).toEqual(['yellow', 'violet', 'black', 'brown', 'brown']);
    expect(r4k7.tolerancePercent).toBe(1);

    // 10 kΩ ±1% -> Brown Black Black Red Brown
    const r10k = resistanceToColorBands(10_000, 5, 1);
    expect(r10k.bands).toEqual(['brown', 'black', 'black', 'red', 'brown']);

    // 100 kΩ ±1% -> Brown Black Black Orange Brown
    const r100k = resistanceToColorBands(100_000, 5, 1);
    expect(r100k.bands).toEqual(['brown', 'black', 'black', 'orange', 'brown']);
  });

  it('round-trips resistanceToColorBands <-> colorBandsToResistance', () => {
    const testValues = [4.7, 22, 220, 470, 1000, 4700, 10_000, 47_000, 100_000, 1_000_000];
    for (const val of testValues) {
      const b4 = resistanceToColorBands(val, 4, 5);
      const dec4 = colorBandsToResistance(b4.bands, 4);
      expect(dec4?.ohms).toBeCloseTo(val, 4);
      expect(dec4?.tolerancePercent).toBe(5);

      const b5 = resistanceToColorBands(val, 5, 1);
      const dec5 = colorBandsToResistance(b5.bands, 5);
      expect(dec5?.ohms).toBeCloseTo(val, 4);
      expect(dec5?.tolerancePercent).toBe(1);
    }
  });

  it('parses human resistance strings including RKM notation & Persian digits', () => {
    expect(parseResistanceInput('4.7k')).toBeCloseTo(4700, 6);
    expect(parseResistanceInput('4k7')).toBeCloseTo(4700, 6);
    expect(parseResistanceInput('10kΩ')).toBeCloseTo(10_000, 6);
    expect(parseResistanceInput('220')).toBeCloseTo(220, 6);
    expect(parseResistanceInput('1M')).toBeCloseTo(1_000_000, 6);
    expect(parseResistanceInput('470R')).toBeCloseTo(470, 6);
    expect(parseResistanceInput('2R2')).toBeCloseTo(2.2, 6);
    expect(parseResistanceInput('100 ohm')).toBeCloseTo(100, 6);
    expect(parseResistanceInput('۴.۷k')).toBeCloseTo(4700, 6);
    expect(parseResistanceInput('۱۰kΩ')).toBeCloseTo(10_000, 6);

    expect(parseResistanceInput('')).toBeNull();
    expect(parseResistanceInput('abc')).toBeNull();
    expect(parseResistanceInput('-100')).toBeNull();
  });

  it('formats & parses general SI engineering values cleanly', () => {
    expect(formatResistance(220)).toBe('220 Ω');
    expect(formatResistance(4700)).toBe('4.7 kΩ');
    expect(formatResistance(1_000_000)).toBe('1 MΩ');

    expect(parseEngineeringValue('100nF', 'F')).toBeCloseTo(100e-9, 14);
    expect(parseEngineeringValue('470µF', 'F')).toBeCloseTo(470e-6, 12);
    expect(parseEngineeringValue('22pF', 'F')).toBeCloseTo(22e-12, 16);
    expect(parseEngineeringValue('100uH', 'H')).toBeCloseTo(100e-6, 12);

    expect(formatEngineeringValue(100e-9, 'F')).toBe('100 nF');
    expect(formatEngineeringValue(470e-6, 'F')).toBe('470 µF');
    expect(formatEngineeringValue(22e-12, 'F')).toBe('22 pF');
  });
});
