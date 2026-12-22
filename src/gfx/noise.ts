import { Rng } from '../core/random';

/** Tileable value noise + fbm used to bake textures on the CPU. */
export class TileNoise {
  private lattice: Float32Array;
  private static N = 256;
  constructor(seed: number) {
    const r = new Rng(seed);
    this.lattice = Float32Array.from({ length: TileNoise.N * TileNoise.N }, () => r.next());
  }
  /** u,v in 0..1; freq must be an integer for seamless tiling. */
  value(u: number, v: number, freqU: number, freqV = freqU): number {
    const x = u * freqU, y = v * freqV;
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const at = (i: number, j: number): number =>
      this.lattice[(((j % freqV) + freqV) % freqV) * TileNoise.N + (((i % freqU) + freqU) % freqU)]!;
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  fbm(u: number, v: number, freq: number, octaves: number): number {
    let sum = 0, amp = 0.5, norm = 0;
    for (let o = 0; o < octaves && freq <= 256; o++, freq *= 2, amp *= 0.5) {
      sum += this.value(u, v, freq) * amp;
      norm += amp;
    }
    return sum / norm;
  }
}
