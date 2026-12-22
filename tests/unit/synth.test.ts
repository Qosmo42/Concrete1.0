import { describe, expect, it } from 'vitest';
import * as S from '../../src/audio/synth';

const all: Record<string, Float32Array> = {
  gun: S.gunshot(1), boom: S.explosion(1, 1), bigBoom: S.explosion(2, 2.6), hull: S.metalHit(1, 'hull'), armor: S.metalHit(1, 'armor'), weak: S.metalHit(1, 'weak'),
  dirt: S.dirtHit(1), plasma: S.plasmaShot(1), charge: S.chargeUp(), missile: S.missileLaunch(1), steam: S.steam(), casing: S.casing(1), horn: S.hornSwell(55, 3, 0.5),
  down: S.powerDown(), pulse: S.pulse(true), impulse: S.impulse(1), tick: S.tones([{ hz: 900, at: 0, len: 0.03 }], 0.05),
};
const loops: Record<string, Float32Array> = { wasp: S.waspLoop(), lancer: S.lancerLoop(), goliath: S.goliathLoop(), wind: S.windLoop(), city: S.cityLoop(), pad: S.padLoop() };
const stats = (b: Float32Array) => { let p = 0, e = 0, bad = 0; for (const s of b) { if (!Number.isFinite(s)) bad++; p = Math.max(p, Math.abs(s)); e += s * s; } return { p, rms: Math.sqrt(e / b.length), bad }; };

describe('synthesised audio', () => {
  it.each(Object.entries({ ...all, ...loops }))('%s is finite, audible and unclipped', (_n, b) => {
    const s = stats(b);
    expect(s.bad).toBe(0);
    expect(s.p).toBeLessThanOrEqual(1);
    expect(s.p).toBeGreaterThan(0.2);
    expect(s.rms).toBeGreaterThan(0.004);
  });
  it.each(Object.entries(all))('%s starts and ends near silence', (_n, b) => {
    expect(Math.abs(b[0]!)).toBeLessThan(0.02);
    expect(Math.abs(b[b.length - 1]!)).toBeLessThan(0.02);
  });
  it.each(Object.entries(loops))('%s loops without a click', (_n, b) => {
    let step = 0;
    for (let i = 1; i < b.length; i++) step = Math.max(step, Math.abs(b[i]! - b[i - 1]!));
    expect(Math.abs(b[0]! - b[b.length - 1]!)).toBeLessThanOrEqual(step * 1.05);
  });
});
