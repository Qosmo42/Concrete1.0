import { describe, expect, it } from 'vitest';
import { Quality } from '../../src/render/Quality';

const run = (q: Quality, ms: number, frames: number) => { let changes = 0; for (let i = 0; i < frames; i++) if (q.sample(ms / 1000)) changes++; return changes; };

describe('adaptive quality', () => {
  it('holds full quality at 60 fps, including isolated hitches', () => {
    const q = new Quality();
    for (let i = 0; i < 2000; i++) q.sample(i % 10 === 0 ? 0.033 : 0.0167);
    expect(q.current(2)).toEqual({ scale: 1, samples: 4 });
  });
  it('drops edge samples before resolution, then stops at a floor', () => {
    const q = new Quality();
    while (!q.sample(0.033));
    expect(q.current(2)).toEqual({ scale: 1, samples: 2 });
    run(q, 33, 3000);
    expect(q.current(2).scale).toBe(0.7);
  });
  it('never adapts in a fixed mode', () => {
    const q = new Quality();
    q.setMode('high');
    expect(run(q, 50, 2000)).toBe(0);
    expect(q.current(2).scale).toBe(1.5);
    expect(q.current(1).scale).toBe(1);
  });
});
