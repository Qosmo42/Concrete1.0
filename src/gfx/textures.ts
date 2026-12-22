import {
  CanvasTexture, DataArrayTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType, type Texture,
} from 'three';
import { Rng } from '../core/random';
import { TileNoise } from './noise';

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): Ctx {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
}
function repeat<T extends Texture>(t: T, aniso = 8): T {
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** Close-range surface detail: RG = normal, B = roughness variation, A = grime. */
export function createDetailTexture(): DataTexture {
  const N = 512, n = new TileNoise(7), rng = new Rng(31);
  const g = canvas(N, N);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 260; i++) { // fine scratches
    const a = rng.range(-0.5, 0.5) + (rng.chance(0.3) ? 1.4 : 0), l = rng.range(8, 70);
    const x = rng.range(0, N), y = rng.range(0, N);
    g.strokeStyle = rng.chance(0.5) ? `rgba(255,255,255,${rng.range(0.05, 0.3)})` : `rgba(0,0,0,${rng.range(0.05, 0.35)})`;
    g.lineWidth = rng.range(0.4, 1.3);
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
      g.stroke();
    }
  }
  const scratch = g.getImageData(0, 0, N, N).data;
  const H = new Float32Array(N * N), grime = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N, k = j * N + i;
    H[k] = (scratch[k * 4]! / 255 - 0.5) * 1.1 + n.fbm(u, v, 64, 3) * 0.5 + n.fbm(u, v, 5, 3) * 0.5;
    grime[k] = n.fbm(u, v, 4, 6);
  }
  const out = new Uint8Array(N * N * 4);
  const at = (i: number, j: number): number => H[((j + N) % N) * N + ((i + N) % N)]!;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i;
    const dx = at(i - 1, j) - at(i + 1, j), dy = at(i, j - 1) - at(i, j + 1);
    const s = scratch[k * 4]! / 255 - 0.5;
    out[k * 4] = 128 + Math.max(-127, Math.min(127, dx * 150));
    out[k * 4 + 1] = 128 + Math.max(-127, Math.min(127, dy * 150));
    out[k * 4 + 2] = Math.max(0, Math.min(255, (0.5 + (grime[k]! - 0.5) * 1.5 - s * 0.7) * 255));
    out[k * 4 + 3] = Math.max(0, Math.min(255, (0.5 + (grime[k]! - 0.5) * 2.4) * 255));
  }
  return repeat(new DataTexture(out, N, N, RGBAFormat, UnsignedByteType), 8);
}

/** 2×2 atlas of density masks: two smoke puffs, turbulent fire, radial glow. */
export function createParticleAtlas(): DataTexture {
  const S = 256, N = S * 2, out = new Uint8Array(N * N * 4);
  const noises = [new TileNoise(11), new TileNoise(23), new TileNoise(37)];
  for (let t = 0; t < 4; t++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S, v = j / S, x = u * 2 - 1, y = v * 2 - 1, r = Math.hypot(x, y);
    let d: number, shade = 0.5;
    if (t === 3) d = Math.exp(-r * r * 5.5) * Math.max(0, 1 - r);
    else {
      const n = noises[t]!;
      const wx = u + (n.fbm(u, v, 4, 3) - 0.5) * 0.28, wy = v + (n.fbm(v, u, 4, 3) - 0.5) * 0.28;
      const f = n.fbm(wx, wy, t === 2 ? 5 : 4, 6);
      const ridge = 1 - Math.abs(f * 2 - 1);
      d = Math.max(0, Math.min(1, (t === 2 ? ridge * 1.25 - 0.1 : f * 1.7 - 0.12)));
      d *= Math.max(0, Math.min(1, (1 - r) * 2.1 + (f - 0.5) * 1.3)) * (r < 0.98 ? 1 : 0);
      shade = n.fbm(wx + 0.02, wy + 0.05, 4, 6) - f + 0.5;
    }
    const k = (((t >> 1) * S + j) * N + (t & 1) * S + i) * 4;
    out[k] = d * 255;
    out[k + 1] = Math.max(0, Math.min(255, (0.5 + (shade - 0.5) * 3) * 255));
    out[k + 2] = 0;
    out[k + 3] = 255;
  }
  const tex = new DataTexture(out, N, N, RGBAFormat, UnsignedByteType);
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Tiling wave normals packed as RG. */
export function createWaterNormals(): DataTexture {
  const N = 256, n = new TileNoise(91), out = new Uint8Array(N * N * 4);
  const h = (i: number, j: number): number => n.fbm(((i + N) % N) / N, ((j + N) % N) / N, 8, 5);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 4;
    out[k] = 128 + Math.max(-127, Math.min(127, (h(i - 1, j) - h(i + 1, j)) * 900));
    out[k + 1] = 128 + Math.max(-127, Math.min(127, (h(i, j - 1) - h(i, j + 1)) * 900));
    out[k + 2] = h(i, j) * 255;
    out[k + 3] = 255;
  }
  return repeat(new DataTexture(out, N, N, RGBAFormat, UnsignedByteType), 4);
}

/** Facade array layers. All but ground tile every FACADE_TILE metres with 16 bays x 16 floors. */
export const FACADE_TILE = 57.6;
export const LAYER = { concrete: 0, residential: 1, curtain: 2, cladding: 3, steel: 4, roof: 5, streets: 6, yard: 7, spire: 8 } as const;
const LAYERS = 9;

interface LayerCtx { a: Ctx; e: Ctx; rng: Rng; S: number }

const WARM = ['#ffb765', '#ffc98a', '#ffa64d', '#ffd9a6'], COOL = ['#cfe4ff', '#bcd8ff', '#e6f0ff'];

function windowGrid({ a, e, rng, S }: LayerCtx, o: { mx: number; mt: number; mb: number; lit: number; cool: number; glass: string; floorRuns?: boolean }): void {
  const c = S / 16;
  for (let j = 0; j < 16; j++) {
    const run = o.floorRuns && rng.chance(0.2);
    const floorTone = rng.chance(o.cool) ? rng.pick(COOL) : rng.pick(WARM);
    for (let i = 0; i < 16; i++) {
      const x = i * c + o.mx, y = j * c + o.mt, w = c - o.mx * 2, h = c - o.mt - o.mb;
      a.fillStyle = o.glass;
      a.globalAlpha = rng.range(0.75, 1);
      a.fillRect(x, y, w, h);
      a.globalAlpha = 1;
      if (run ? rng.chance(0.9) : rng.chance(o.lit)) {
        e.globalAlpha = rng.range(0.3, 1) ** 1.6;
        e.fillStyle = run ? floorTone : rng.chance(o.cool) ? rng.pick(COOL) : rng.pick(WARM);
        e.fillRect(x, y, w, h);
        e.globalAlpha = rng.range(0.1, 0.5); // blinds and furniture break up the glow
        e.fillStyle = '#000';
        e.fillRect(x, y, w, h * rng.range(0.1, 0.6));
        e.globalAlpha = 1;
      }
    }
  }
}

function drawLayer(layer: number, L: LayerCtx): void {
  const { a, e, rng, S } = L;
  const c = S / 16;
  const fill = (s: string): void => { a.fillStyle = s; a.fillRect(0, 0, S, S); };
  const lines = (step: number, col: string, w: number, horizontal: boolean): void => {
    a.fillStyle = col;
    for (let p = 0; p < S; p += step) horizontal ? a.fillRect(0, p, S, w) : a.fillRect(p, 0, w, S);
  };
  switch (layer) {
    case LAYER.concrete:
      fill('#8d8a86');
      lines(c * 2, 'rgba(30,30,34,.5)', 2, true);
      lines(c * 4, 'rgba(30,30,34,.42)', 2, false);
      windowGrid(L, { mx: 11, mt: 12, mb: 12, lit: 0.07, cool: 0.4, glass: '#17191f' });
      break;
    case LAYER.residential:
      fill('#807a74');
      lines(c, 'rgba(20,20,24,.45)', 3, true);
      windowGrid(L, { mx: 6, mt: 8, mb: 7, lit: 0.2, cool: 0.22, glass: '#14171d' });
      a.fillStyle = 'rgba(190,184,176,.6)';
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i += 4) a.fillRect(i * c + 2, (j + 1) * c - 7, c * 2 - 4, 4);
      break;
    case LAYER.curtain:
      fill('#4a5058');
      windowGrid(L, { mx: 1.5, mt: 2, mb: 6, lit: 0.13, cool: 0.6, glass: '#1c242e', floorRuns: true });
      lines(c * 4, '#767b82', 4, false);
      break;
    case LAYER.cladding:
      fill('#7c8084');
      for (let x = 0; x < S; x += 8) {
        a.fillStyle = 'rgba(255,255,255,.1)'; a.fillRect(x, 0, 3, S);
        a.fillStyle = 'rgba(0,0,0,.25)'; a.fillRect(x + 4, 0, 3, S);
      }
      lines(c * 4, 'rgba(20,22,26,.65)', 3, true);
      for (let i = 0; i < 4; i++) {
        const y = i * c * 4 + c * 1.4;
        for (let x = 0; x < 16; x++) {
          a.fillStyle = '#1a1d22'; a.fillRect(x * c + 4, y, c - 8, c * 0.7);
          if (rng.chance(i % 2 ? 0.5 : 0.12)) { e.globalAlpha = rng.range(0.4, 1); e.fillStyle = rng.pick(WARM); e.fillRect(x * c + 4, y, c - 8, c * 0.7); e.globalAlpha = 1; }
        }
      }
      break;
    case LAYER.steel:
      fill('#77716c');
      for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
        a.fillStyle = `rgba(${rng.chance(0.5) ? '150,96,60' : '50,54,60'},${rng.range(0.05, 0.28)})`;
        a.fillRect(((i + (j % 2) / 2) * S) / 4, (j * S) / 8, S / 4, S / 8);
      }
      lines(S / 8, 'rgba(15,15,18,.6)', 2, true);
      break;
    case LAYER.roof:
      fill('#4f5054');
      for (let i = 0; i < 26; i++) {
        a.fillStyle = `rgba(${rng.chance(0.5) ? '20,20,24' : '120,120,124'},${rng.range(0.08, 0.3)})`;
        a.fillRect(rng.range(0, S), rng.range(0, S), rng.range(10, 90), rng.range(10, 90));
      }
      lines(S / 4, 'rgba(15,15,18,.5)', 2, false);
      break;
    case LAYER.streets: {
      fill('#3a3b3f');
      const r = (S * 9) / 90; // half street width at each border
      a.fillStyle = '#1d1e22';
      a.fillRect(0, 0, S, r); a.fillRect(0, S - r, S, r); a.fillRect(0, 0, r, S); a.fillRect(S - r, 0, r, S);
      a.strokeStyle = '#77777a'; a.lineWidth = 2; a.strokeRect(r + 3, r + 3, S - 2 * r - 6, S - 2 * r - 6);
      a.fillStyle = 'rgba(200,190,150,.55)';
      for (let p = 0; p < S; p += 24) { a.fillRect(p, 0, 12, 1.5); a.fillRect(0, p, 1.5, 12); }
      for (let i = 0; i < 5; i++) for (const [x, y] of [[(i + 0.5) * S / 5, r], [(i + 0.5) * S / 5, S - r], [r, (i + 0.5) * S / 5], [S - r, (i + 0.5) * S / 5]] as const) {
        const g = e.createRadialGradient(x, y, 0, x, y, S * 0.075);
        g.addColorStop(0, 'rgba(255,170,84,.95)'); g.addColorStop(0.25, 'rgba(255,140,60,.35)'); g.addColorStop(1, 'rgba(255,120,40,0)');
        e.fillStyle = g; e.fillRect(x - S * 0.08, y - S * 0.08, S * 0.16, S * 0.16);
      }
      break;
    }
    case LAYER.yard: {
      fill('#3b3c3f');
      const r = (S * 9) / 90;
      a.fillStyle = '#1e1f23';
      a.fillRect(0, 0, S, r); a.fillRect(0, S - r, S, r); a.fillRect(0, 0, r, S); a.fillRect(S - r, 0, r, S);
      const cols = ['#7a3b2c', '#2f5560', '#8a7238', '#5d6166', '#39465c'];
      for (let j = 0; j < 9; j++) for (let i = 0; i < 5; i++) if (rng.chance(0.62)) {
        a.fillStyle = rng.pick(cols);
        a.fillRect(r + 22 + i * 74, r + 20 + j * 42, 64, 15);
        if (rng.chance(0.6)) a.fillRect(r + 22 + i * 74, r + 37 + j * 42, 64, 15);
      }
      for (let i = 0; i < 4; i++) {
        const x = (i % 2 ? 0.76 : 0.24) * S, y = (i < 2 ? 0.24 : 0.76) * S;
        const g = e.createRadialGradient(x, y, 0, x, y, S * 0.17);
        g.addColorStop(0, 'rgba(214,232,255,.55)'); g.addColorStop(0.35, 'rgba(160,190,230,.16)'); g.addColorStop(1, 'rgba(120,160,220,0)');
        e.fillStyle = g; e.fillRect(0, 0, S, S);
      }
      break;
    }
    case LAYER.spire:
      fill('#33383f');
      windowGrid(L, { mx: 1, mt: 1, mb: 3, lit: 0.1, cool: 0.8, glass: '#141a22', floorRuns: true });
      lines(c * 2, '#565d66', 5, false);
      lines(S / 2, '#20242a', 12, true);
      e.fillStyle = '#9fd0ff';
      for (let j = 0; j < 2; j++) e.fillRect(0, (j * S) / 2 + 5, S, 2);
      break;
  }
}

export interface FacadeTextures { albedo: DataArrayTexture; emissive: DataArrayTexture }

/** Albedo.a = glass mask (drives roughness); emissive holds lit windows and street lamps. */
export function createFacadeTextures(): FacadeTextures {
  const S = 512, size = S * S * 4;
  const A = new Uint8Array(size * LAYERS), E = new Uint8Array(size * LAYERS);
  const noise = new TileNoise(5);
  for (let l = 0; l < LAYERS; l++) {
    const a = canvas(S, S), e = canvas(S, S);
    e.fillStyle = '#000';
    e.fillRect(0, 0, S, S);
    drawLayer(l, { a, e, rng: new Rng(100 + l), S });
    const ai = a.getImageData(0, 0, S, S).data, ei = e.getImageData(0, 0, S, S).data;
    const facade = l !== LAYER.roof && l !== LAYER.streets && l !== LAYER.yard && l !== LAYER.steel;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const s = (j * S + i) * 4, d = l * size + ((S - 1 - j) * S + i) * 4; // flip: v grows upward
      const u = i / S, v = j / S;
      const grime = 0.72 + noise.fbm(u, v, 6, 5) * 0.56, streak = facade ? 0.86 + noise.value(u, v, 128, 4) * 0.28 : 1;
      const lum = ai[s]! + ai[s + 1]! + ai[s + 2]!;
      for (let ch = 0; ch < 3; ch++) {
        A[d + ch] = Math.min(255, ai[s + ch]! * grime * streak);
        E[d + ch] = ei[s + ch]!;
      }
      A[d + 3] = facade && lum < 150 ? 255 : 0;
      E[d + 3] = 255;
    }
  }
  const make = (data: Uint8Array<ArrayBuffer>): DataArrayTexture => {
    const t = repeat(new DataArrayTexture(data, S, S, LAYERS), 4);
    t.format = RGBAFormat;
    t.colorSpace = SRGBColorSpace;
    return t;
  };
  return { albedo: make(A), emissive: make(E) };
}

/** Stencilled deck markings for the rooftop, drawn as a transparent decal sheet. */
export function createDeckDecals(): CanvasTexture {
  const g = canvas(1024, 1024);
  const rng = new Rng(8);
  g.clearRect(0, 0, 1024, 1024);
  g.save();
  g.translate(512, 512);
  g.strokeStyle = 'rgba(214,160,60,.85)';
  g.lineWidth = 12;
  g.beginPath(); g.arc(0, 0, 400, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 5;
  g.beginPath(); g.arc(0, 0, 366, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.fillStyle = 'rgba(214,160,60,.85)'; g.fillRect(-7, -455, 14, 70); }
  g.fillStyle = 'rgba(225,226,222,.85)';
  g.font = '700 250px "DIN Condensed","Avenir Next Condensed","Arial Narrow",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('B-07', 0, 10);
  g.font = '600 46px "DIN Condensed","Avenir Next Condensed","Arial Narrow",sans-serif';
  g.fillText('AIR DEFENCE GRID', 0, 150);
  g.restore();
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(0,0,0,${rng.range(0.1, 0.7)})`;
    g.fillRect(rng.range(0, 1024), rng.range(0, 1024), rng.range(1, 26), rng.range(1, 5));
  }
  const t = new CanvasTexture(g.canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

