export type RevealMode = 'combined' | 'pixel' | 'particle' | 'ascii';

export interface PhaseTick {
  position: number;
  label: string;
}

export interface ModeMeta {
  id: RevealMode;
  label: string;
  durationSec: number;
  description: string;
  ticks: PhaseTick[];
}

export const MODE_META: Record<RevealMode, ModeMeta> = {
  combined: {
    id: 'combined',
    label: 'Sequence',
    durationSec: 12.0,
    description: 'ASCII matrix, particle assembly, progressive pixels, and horizontal scan.',
    ticks: [
      { position: 0.14, label: 'ASCII Matrix' },
      { position: 0.36, label: 'Particle Assembly' },
      { position: 0.65, label: 'Pixel Scan' },
      { position: 0.87, label: 'Fine Lock' },
    ],
  },
  pixel: {
    id: 'pixel',
    label: 'Pixel',
    durationSec: 8.5,
    description: 'Multi-scale mosaic subdivision and pixel-by-pixel horizontal scan.',
    ticks: [
      { position: 0.2, label: 'Coarse Blocks' },
      { position: 0.45, label: 'Subdivision' },
      { position: 0.72, label: 'Pixel Sweep' },
    ],
  },
  particle: {
    id: 'particle',
    label: 'Particle',
    durationSec: 9.0,
    description: 'Thousands of true-color particles converging into exact pixel positions.',
    ticks: [
      { position: 0.25, label: 'Scatter Field' },
      { position: 0.6, label: 'Convergence' },
      { position: 0.85, label: 'Alignment' },
    ],
  },
  ascii: {
    id: 'ascii',
    label: 'ASCII',
    durationSec: 9.0,
    description: 'Luminance-sampled character matrix morphing into the exact photograph.',
    ticks: [
      { position: 0.28, label: 'Glyph Decode' },
      { position: 0.64, label: 'Color Lock' },
      { position: 0.84, label: 'Photo Morph' },
    ],
  },
};

export interface SampledPixel {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  hex: string;
}

export interface EngineInfo {
  naturalWidth: number;
  naturalHeight: number;
  aspectRatio: number;
  bufferWidth: number;
  bufferHeight: number;
  particleCount: number;
  asciiCols: number;
  asciiRows: number;
}

interface Particle {
  tx: number;
  ty: number;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  abgr: number;
  r: number;
  g: number;
  b: number;
  lum: number;
  edge: number;
  delay: number;
  dur: number;
  size: number;
}

interface AsciiCell {
  cx: number;
  cy: number;
  r: number;
  g: number;
  b: number;
  lum: number;
  color: string;
  charIdx: number;
  seed: number;
  rowNorm: number;
  colNorm: number;
}

const ASCII_RAMP = ' .,:;irsXA253hMHGS#9B&@';
const RAMP_LEN = ASCII_RAMP.length;
const BG_ABGR = 0xff090707; // #070709 in little-endian ABGR

// Fast deterministic PRNG (Mulberry32)
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function packABGR(r: number, g: number, b: number, a = 255): number {
  return ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

function blendABGR(bg: number, r: number, g: number, b: number, alpha: number): number {
  if (alpha <= 0) return bg;
  if (alpha >= 1) return packABGR(r, g, b, 255);
  const br = bg & 255;
  const bgC = (bg >> 8) & 255;
  const bb = (bg >> 16) & 255;
  const nr = (br + (r - br) * alpha) | 0;
  const ng = (bgC + (g - bgC) * alpha) | 0;
  const nb = (bb + (b - bb) * alpha) | 0;
  return packABGR(nr, ng, nb, 255);
}

function toHex(r: number, g: number, b: number): string {
  return (
    '#' +
    r.toString(16).padStart(2, '0') +
    g.toString(16).padStart(2, '0') +
    b.toString(16).padStart(2, '0')
  );
}

export function getStageStatus(mode: RevealMode, progress: number): {
  headline: string;
  detail: string;
  isComplete: boolean;
} {
  if (progress >= 0.999) {
    return {
      headline: 'PORTRAIT GENERATED SUCCESSFULLY',
      detail: 'Exact source photograph locked at native aspect ratio',
      isComplete: true,
    };
  }

  if (progress <= 0.08) {
    return {
      headline: 'INITIALIZING DIGITAL PORTRAIT...',
      detail: 'Sampling pixel luminance and edge topology from source ImageData',
      isComplete: false,
    };
  }

  if (mode === 'combined') {
    if (progress < 0.16) {
      return {
        headline: 'INITIALIZING DIGITAL PORTRAIT...',
        detail: 'Optical seed scan mapping high-contrast facial contours',
        isComplete: false,
      };
    }
    if (progress < 0.36) {
      return {
        headline: 'Synthesizing ASCII matrix',
        detail: 'Decoding luminance glyphs with sampled RGB tint',
        isComplete: false,
      };
    }
    if (progress < 0.65) {
      return {
        headline: 'Assembling digital particles',
        detail: 'Converging thousands of true-color elements to target coordinates',
        isComplete: false,
      };
    }
    if (progress < 0.87) {
      return {
        headline: 'Horizontal digital scan',
        detail: 'Rendering individual pixels behind the optical sweep',
        isComplete: false,
      };
    }
    return {
      headline: 'Finalizing photograph',
      detail: 'Resolving micro-pixel details into the exact original portrait',
      isComplete: false,
    };
  }

  if (mode === 'pixel') {
    if (progress < 0.25) {
      return {
        headline: 'Quantizing source blocks',
        detail: 'Averaging ImageData color regions across the canvas grid',
        isComplete: false,
      };
    }
    if (progress < 0.55) {
      return {
        headline: 'Subdividing pixel lattice',
        detail: 'Refining mosaic cells progressively down to micro-pixels',
        isComplete: false,
      };
    }
    if (progress < 0.9) {
      return {
        headline: 'Pixel-by-pixel scan',
        detail: 'Sweeping rows horizontally to lock exact pixel coordinates',
        isComplete: false,
      };
    }
    return {
      headline: 'Finalizing photograph',
      detail: 'Transitioning cleanly to the unedited source image',
      isComplete: false,
    };
  }

  if (mode === 'particle') {
    if (progress < 0.24) {
      return {
        headline: 'Dispersing sampled particles',
        detail: 'Projecting true-color pixels into orbital scatter coordinates',
        isComplete: false,
      };
    }
    if (progress < 0.72) {
      return {
        headline: 'Converging particle field',
        detail: 'Guiding each colored particle along a curved homing path',
        isComplete: false,
      };
    }
    if (progress < 0.92) {
      return {
        headline: 'Aligning portrait grid',
        detail: 'Snapping settled elements into high-density pixel rows',
        isComplete: false,
      };
    }
    return {
      headline: 'Finalizing photograph',
      detail: 'Locking exact native resolution across the canvas',
      isComplete: false,
    };
  }

  // ascii mode
  if (progress < 0.28) {
    return {
      headline: 'Decoding ASCII matrix',
      detail: 'Mapping brightness density across monospaced character cells',
      isComplete: false,
    };
  }
  if (progress < 0.64) {
    return {
      headline: 'Calibrating glyph colors',
      detail: 'Locking exact cell-averaged RGB values onto each character',
      isComplete: false,
    };
  }
  if (progress < 0.9) {
    return {
      headline: 'Morphing characters to pixels',
      detail: 'Contracting glyph strokes into the underlying photograph',
      isComplete: false,
    };
  }
  return {
    headline: 'Finalizing photograph',
    detail: 'Revealing exact original portrait fidelity',
    isComplete: false,
  };
}

export class PortraitRevealEngine {
  private img: HTMLImageElement;
  private origCanvas: HTMLCanvasElement;
  private bufCanvas: HTMLCanvasElement;
  private bufCtx: CanvasRenderingContext2D;
  private outImageData: ImageData;
  private outU32: Uint32Array;
  private origU32: Uint32Array;
  private origLum: Float32Array;
  private edgeMap: Float32Array;
  private pixelHash: Float32Array;
  private origFullData: Uint8ClampedArray;

  private bufW: number;
  private bufH: number;
  private naturalW: number;
  private naturalH: number;
  private isCompact: boolean;

  private particles: Particle[] = [];
  private asciiCells: AsciiCell[] = [];
  private asciiCols = 0;
  private asciiRows = 0;
  private asciiCellW = 0;
  private asciiCellH = 0;
  private seed = 1337;

  constructor(img: HTMLImageElement, isCompact = false) {
    this.img = img;
    this.isCompact = isCompact;
    this.naturalW = img.naturalWidth;
    this.naturalH = img.naturalHeight;

    // Preserve exact original image at full native resolution
    this.origCanvas = document.createElement('canvas');
    this.origCanvas.width = this.naturalW;
    this.origCanvas.height = this.naturalH;
    const octx = this.origCanvas.getContext('2d', { willReadFrequently: true });
    if (!octx) throw new Error('Could not initialize source canvas context.');
    octx.drawImage(img, 0, 0, this.naturalW, this.naturalH);
    this.origFullData = octx.getImageData(0, 0, this.naturalW, this.naturalH).data;

    // Optimal high-density backing buffer for blazing 60fps Uint32Array writes
    const targetBufW = isCompact ? 380 : 520;
    this.bufW = Math.min(targetBufW, this.naturalW);
    this.bufH = Math.max(1, Math.round((this.bufW * this.naturalH) / this.naturalW));

    this.bufCanvas = document.createElement('canvas');
    this.bufCanvas.width = this.bufW;
    this.bufCanvas.height = this.bufH;
    const bctx = this.bufCanvas.getContext('2d', { willReadFrequently: true });
    if (!bctx) throw new Error('Could not initialize buffer canvas context.');
    this.bufCtx = bctx;

    // Sample scaled exact source image via Canvas ImageData
    this.bufCtx.imageSmoothingEnabled = true;
    this.bufCtx.imageSmoothingQuality = 'high';
    this.bufCtx.drawImage(this.origCanvas, 0, 0, this.bufW, this.bufH);
    const srcImgData = this.bufCtx.getImageData(0, 0, this.bufW, this.bufH);
    const srcBytes = srcImgData.data;

    const totalPixels = this.bufW * this.bufH;
    this.origU32 = new Uint32Array(totalPixels);
    this.origLum = new Float32Array(totalPixels);
    this.edgeMap = new Float32Array(totalPixels);
    this.pixelHash = new Float32Array(totalPixels);

    for (let i = 0; i < totalPixels; i++) {
      const idx = i * 4;
      const r = srcBytes[idx];
      const g = srcBytes[idx + 1];
      const b = srcBytes[idx + 2];
      this.origU32[i] = packABGR(r, g, b, 255);
      this.origLum[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }

    // Sobel edge magnitude so facial details (eyes, brows, lips, hair) resolve with intention
    let maxEdge = 0.001;
    for (let y = 1; y < this.bufH - 1; y++) {
      const row = y * this.bufW;
      for (let x = 1; x < this.bufW - 1; x++) {
        const i = row + x;
        const gx =
          -this.origLum[i - this.bufW - 1] +
          this.origLum[i - this.bufW + 1] -
          2 * this.origLum[i - 1] +
          2 * this.origLum[i + 1] -
          this.origLum[i + this.bufW - 1] +
          this.origLum[i + this.bufW + 1];
        const gy =
          -this.origLum[i - this.bufW - 1] -
          2 * this.origLum[i - this.bufW] -
          this.origLum[i - this.bufW + 1] +
          this.origLum[i + this.bufW - 1] +
          2 * this.origLum[i + this.bufW] +
          this.origLum[i + this.bufW + 1];
        const mag = Math.sqrt(gx * gx + gy * gy);
        this.edgeMap[i] = mag;
        if (mag > maxEdge) maxEdge = mag;
      }
    }
    for (let i = 0; i < totalPixels; i++) {
      this.edgeMap[i] = Math.min(1, this.edgeMap[i] / (maxEdge * 0.48));
    }

    // Create reusable output buffer
    this.outImageData = this.bufCtx.createImageData(this.bufW, this.bufH);
    this.outU32 = new Uint32Array(this.outImageData.data.buffer);

    this.reseed(1337);
  }

  public getInfo(): EngineInfo {
    return {
      naturalWidth: this.naturalW,
      naturalHeight: this.naturalH,
      aspectRatio: this.naturalW / this.naturalH,
      bufferWidth: this.bufW,
      bufferHeight: this.bufH,
      particleCount: this.particles.length,
      asciiCols: this.asciiCols,
      asciiRows: this.asciiRows,
    };
  }

  public sampleColorAt(nx: number, ny: number): SampledPixel {
    const x = Math.max(0, Math.min(this.naturalW - 1, Math.floor(nx * this.naturalW)));
    const y = Math.max(0, Math.min(this.naturalH - 1, Math.floor(ny * this.naturalH)));
    const idx = (y * this.naturalW + x) * 4;
    const r = this.origFullData[idx];
    const g = this.origFullData[idx + 1];
    const b = this.origFullData[idx + 2];
    return { x, y, r, g, b, hex: toHex(r, g, b) };
  }

  public reseed(newSeed: number): void {
    this.seed = newSeed;
    const rand = mulberry32(newSeed);
    const totalPixels = this.bufW * this.bufH;

    // Seeded pixel reveal threshold map combining edge salience + gentle randomness
    for (let i = 0; i < totalPixels; i++) {
      this.pixelHash[i] = rand();
    }

    // Build high-density particle array directly from ImageData
    const stride = this.isCompact ? 4 : 4;
    const particles: Particle[] = [];
    const halfW = this.bufW * 0.5;
    const halfH = this.bufH * 0.5;
    const maxRadius = Math.hypot(halfW, halfH);

    for (let y = 0; y < this.bufH; y += stride) {
      for (let x = 0; x < this.bufW; x += stride) {
        const idx = y * this.bufW + x;
        const u32 = this.origU32[idx];
        const r = u32 & 255;
        const g = (u32 >> 8) & 255;
        const b = (u32 >> 16) & 255;
        const lum = this.origLum[idx];
        const edge = this.edgeMap[idx];

        // Organic orbital scatter around the canvas frame (mix of inner vortex + edge bursts)
        const angle = rand() * Math.PI * 2;
        const dist =
          rand() < 0.72
            ? maxRadius * (0.28 + rand() * 0.85)
            : maxRadius * (0.05 + rand() * 0.35);
        const sx = halfW + Math.cos(angle) * dist * (0.9 + rand() * 0.25);
        const sy = halfH + Math.sin(angle) * dist * (0.9 + rand() * 0.25);

        // Curved Bezier arc midpoint for graceful swirling convergence
        const midX = (sx + x) * 0.5;
        const midY = (sy + y) * 0.5;
        const dx = x - sx;
        const dy = y - sy;
        const perpScale = (rand() - 0.5) * 0.72;
        const cx = midX - dy * perpScale;
        const cy = midY + dx * perpScale;

        // Edge-rich facial features slightly lead the wave for dramatic recognition
        const radialNorm = Math.hypot(x - halfW, y - halfH) / maxRadius;
        const delay = clamp01(
          (1 - edge) * 0.2 + radialNorm * 0.14 + (y / this.bufH) * 0.12 + rand() * 0.22
        );
        const dur = 0.28 + rand() * 0.18;

        particles.push({
          tx: x,
          ty: y,
          sx,
          sy,
          cx,
          cy,
          abgr: u32,
          r,
          g,
          b,
          lum,
          edge,
          delay,
          dur,
          size: edge > 0.35 ? 2 : rand() < 0.4 ? 3 : 2,
        });
      }
    }
    this.particles = particles;

    // Build cell-averaged ASCII matrix preserving exact aspect ratio
    const cols = this.isCompact ? 58 : 82;
    const cellW = this.bufW / cols;
    const cellH = cellW * 1.44;
    const rows = Math.max(1, Math.floor(this.bufH / cellH));

    this.asciiCols = cols;
    this.asciiRows = rows;
    this.asciiCellW = this.bufW / cols;
    this.asciiCellH = this.bufH / rows;

    const cells: AsciiCell[] = [];
    for (let row = 0; row < rows; row++) {
      const y0 = Math.floor(row * this.asciiCellH);
      const y1 = Math.min(this.bufH, Math.ceil((row + 1) * this.asciiCellH));
      for (let col = 0; col < cols; col++) {
        const x0 = Math.floor(col * this.asciiCellW);
        const x1 = Math.min(this.bufW, Math.ceil((col + 1) * this.asciiCellW));
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let count = 0;
        for (let py = y0; py < y1; py++) {
          const rOff = py * this.bufW;
          for (let px = x0; px < x1; px++) {
            const c = this.origU32[rOff + px];
            sr += c & 255;
            sg += (c >> 8) & 255;
            sb += (c >> 16) & 255;
            count++;
          }
        }
        const r = Math.round(sr / Math.max(1, count));
        const g = Math.round(sg / Math.max(1, count));
        const b = Math.round(sb / Math.max(1, count));
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        // Boost shadow readability subtly in ASCII so dark hair/eyes remain sculpted
        const charIdx = Math.min(
          RAMP_LEN - 1,
          Math.max(1, Math.floor(Math.pow(lum, 0.85) * (RAMP_LEN - 1)))
        );
        cells.push({
          cx: (col + 0.5) / cols,
          cy: (row + 0.5) / rows,
          r,
          g,
          b,
          lum,
          color: `rgb(${r},${g},${b})`,
          charIdx,
          seed: Math.floor(rand() * 10000),
          rowNorm: row / Math.max(1, rows - 1),
          colNorm: col / Math.max(1, cols - 1),
        });
      }
    }
    this.asciiCells = cells;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    mode: RevealMode,
    progress: number,
    elapsedSec: number
  ): void {
    const p = clamp01(progress);

    ctx.save();
    ctx.fillStyle = '#070709';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Final exact pixel-accurate source photograph shortcut at 100%
    if (p >= 0.999) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.origCanvas, 0, 0, canvasW, canvasH);
      ctx.restore();
      return;
    }

    if (mode === 'combined') {
      this.renderCombined(ctx, canvasW, canvasH, p, elapsedSec);
    } else if (mode === 'pixel') {
      this.renderPixelMode(ctx, canvasW, canvasH, p);
    } else if (mode === 'particle') {
      this.renderParticleMode(ctx, canvasW, canvasH, p);
    } else {
      this.renderAsciiMode(ctx, canvasW, canvasH, p, elapsedSec);
    }

    ctx.restore();
  }

  // Draws subtle structural reference grid during early initialization
  private drawBlueprintGrid(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    alpha: number
  ): void {
    if (alpha <= 0.005) return;
    ctx.save();
    ctx.strokeStyle = `rgba(148, 163, 184, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 1;
    const cols = 12;
    const rows = 15;
    ctx.beginPath();
    for (let i = 1; i < cols; i++) {
      const x = Math.round((i / cols) * w) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let j = 1; j < rows; j++) {
      const y = Math.round((j / rows) * h) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    ctx.restore();
  }


  private writeSquare(x: number, y: number, size: number, abgr: number): void {
    const x0 = x | 0;
    const y0 = y | 0;
    if (x0 + size <= 0 || y0 + size <= 0 || x0 >= this.bufW || y0 >= this.bufH) return;
    const sx = x0 < 0 ? 0 : x0;
    const sy = y0 < 0 ? 0 : y0;
    const ex = x0 + size > this.bufW ? this.bufW : x0 + size;
    const ey = y0 + size > this.bufH ? this.bufH : y0 + size;
    for (let py = sy; py < ey; py++) {
      const off = py * this.bufW;
      for (let px = sx; px < ex; px++) {
        this.outU32[off + px] = abgr;
      }
    }
  }

  private renderAsciiLayer(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    revealNorm: number,
    colorBlend: number,
    opacity: number,
    elapsedSec: number,
    glyphShrink = 0
  ): void {
    if (opacity <= 0.01) return;
    const cellW = w / this.asciiCols;
    const cellH = h / this.asciiRows;
    const baseFontSize = Math.max(6, cellH * (0.94 - glyphShrink * 0.45));

    ctx.save();
    ctx.font = `500 ${baseFontSize.toFixed(1)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const cells = this.asciiCells;
    const frameTick = Math.floor(elapsedSec * 14);

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      // Organic radial + seeded cell reveal (no top-to-bottom horizontal line)
      const dx = c.colNorm - 0.5;
      const dy = c.rowNorm - 0.45;
      const radial = Math.min(1, Math.hypot(dx, dy) * 1.45);
      const trigger = radial * 0.42 + ((c.seed % 1000) / 1000) * 0.58;
      const cellReveal = clamp01((revealNorm - trigger * 0.8) / 0.2);
      if (cellReveal <= 0.01) continue;

      const x = c.cx * w;
      const y = c.cy * h;

      // Cycle scrambled glyphs briefly before settling on true luminance character
      const ch =
        cellReveal < 0.72
          ? ASCII_RAMP[(c.charIdx + frameTick + (c.seed % 17)) % RAMP_LEN]
          : ASCII_RAMP[c.charIdx];

      const alpha = opacity * cellReveal;
      if (colorBlend <= 0.05) {
        // Cool luminous monochrome blueprint tint before true color lock
        const lumBoost = Math.round(90 + c.lum * 165);
        ctx.fillStyle = `rgba(${Math.round(lumBoost * 0.72)},${Math.round(
          lumBoost * 0.86
        )},${lumBoost},${alpha.toFixed(3)})`;
      } else if (colorBlend >= 0.95) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = c.color;
      } else {
        const lumBoost = 85 + c.lum * 170;
        const r = Math.round(lumBoost * 0.72 * (1 - colorBlend) + c.r * colorBlend);
        const g = Math.round(lumBoost * 0.86 * (1 - colorBlend) + c.g * colorBlend);
        const b = Math.round(lumBoost * (1 - colorBlend) + c.b * colorBlend);
        ctx.globalAlpha = 1;
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
      }

      if (glyphShrink > 0.35 && cellReveal > 0.5) {
        // Transition glyph into crisp colored micro-dot matching source cell
        const dotR = Math.max(1, (cellW * 0.52) * glyphShrink);
        ctx.fillRect(x - dotR, y - dotR, dotR * 2, dotR * 2);
      } else {
        ctx.fillText(ch, x, y);
      }
    }

    ctx.restore();
  }

  private renderParticleBuffer(
    convergeProgress: number,
    brightnessBoost: number,
    pixelSizeBonus: number,
    trailSteps: number,
    clearBg: boolean
  ): void {
    if (clearBg) {
      this.outU32.fill(BG_ABGR);
    }

    const particles = this.particles;
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const localT = clamp01((convergeProgress - pt.delay * 0.62) / pt.dur);
      if (localT <= 0) continue;

      const eased = easeInOutCubic(localT);
      const inv = 1 - eased;

      // Quadratic Bezier curved homing trajectory
      const x = inv * inv * pt.sx + 2 * inv * eased * pt.cx + eased * eased * pt.tx;
      const y = inv * inv * pt.sy + 2 * inv * eased * pt.cy + eased * eased * pt.ty;

      // Subtle kinetic trail while particles are in flight
      if (trailSteps > 0 && localT > 0.04 && localT < 0.94) {
        const prevT = Math.max(0, localT - 0.06);
        const pe = easeInOutCubic(prevT);
        const pinv = 1 - pe;
        const px = pinv * pinv * pt.sx + 2 * pinv * pe * pt.cx + pe * pe * pt.tx;
        const py = pinv * pinv * pt.sy + 2 * pinv * pe * pt.cy + pe * pe * pt.ty;
        const tailAlpha = 0.42 * eased;
        const tailColor = clearBg
          ? blendABGR(BG_ABGR, pt.r, pt.g, pt.b, tailAlpha)
          : packABGR(pt.r, pt.g, pt.b, Math.round(tailAlpha * 255));
        for (let s = 1; s <= trailSteps; s++) {
          const f = s / (trailSteps + 1);
          this.writeSquare(px + (x - px) * f, py + (y - py) * f, 1, tailColor);
        }
      }

      // Slight sapphire-white arrival flash when locking into target position
      let r = pt.r;
      let g = pt.g;
      let b = pt.b;
      if (brightnessBoost > 0 && localT > 0.8 && localT < 0.99) {
        const flash = Math.sin(((localT - 0.8) / 0.19) * Math.PI) * brightnessBoost;
        r = Math.min(255, (r + (230 - r) * flash) | 0);
        g = Math.min(255, (g + (242 - g) * flash) | 0);
        b = Math.min(255, (b + (255 - b) * flash) | 0);
      }

      const alpha = Math.min(1, localT * 1.9);
      const col =
        alpha >= 0.99
          ? packABGR(r, g, b, 255)
          : clearBg
            ? blendABGR(BG_ABGR, r, g, b, alpha)
            : packABGR(r, g, b, Math.round(alpha * 255));
      const sz =
        localT > 0.95
          ? pt.size + pixelSizeBonus
          : Math.max(2, pt.size + (localT < 0.5 ? 1 : 0));

      this.writeSquare(x, y, sz, col);
    }
  }

  // Progressive organic pixel-by-pixel reveal into outU32 (no horizontal scan line)
  private writeProgressivePixels(progressNorm: number, fullLockThreshold: number, seedEdgeOnly = false): void {
    const w = this.bufW;
    const h = this.bufH;
    const p = clamp01(progressNorm);

    for (let y = 0; y < h; y++) {
      const rowOff = y * w;

      if (seedEdgeOnly) {
        for (let x = 0; x < w; x++) {
          const i = rowOff + x;
          const e = this.edgeMap[i];
          if (e > 0.24 && this.pixelHash[i] < p * e * 1.35) {
            const lum = Math.min(255, Math.round(80 + this.origLum[i] * 175));
            this.outU32[i] = packABGR((lum * 0.58) | 0, (lum * 0.78) | 0, lum, 255);
          }
        }
        continue;
      }

      if (fullLockThreshold >= 1) {
        for (let x = 0; x < w; x++) {
          const i = rowOff + x;
          this.outU32[i] = this.origU32[i];
        }
        continue;
      }

      for (let x = 0; x < w; x++) {
        const i = rowOff + x;
        const threshold = this.pixelHash[i] * 0.76 + (1 - this.edgeMap[i]) * 0.24;
        if (p >= threshold) {
          this.outU32[i] = this.origU32[i];
        }
      }
    }
  }

  private renderCombined(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    p: number,
    elapsedSec: number
  ): void {
    // Phase 1 (0.00 - 0.18): Blueprint grid + organic edge-contour seed
    const gridAlpha = p < 0.18 ? 0.12 : Math.max(0, 0.12 * (1 - (p - 0.18) / 0.24));
    this.drawBlueprintGrid(ctx, w, h, gridAlpha);

    if (p < 0.28) {
      this.outU32.fill(BG_ABGR);
      const seedProgress = easeOutCubic(p / 0.16);
      this.writeProgressivePixels(seedProgress, 0, true);
      this.bufCtx.putImageData(this.outImageData, 0, 0);
      ctx.save();
      ctx.globalAlpha = p < 0.16 ? 0.92 : Math.max(0, 1 - (p - 0.16) / 0.12);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.bufCanvas, 0, 0, w, h);
      ctx.restore();
    }

    // Phase 2 (0.11 - 0.56): ASCII matrix decoding -> color lock -> fades behind particle wave
    if (p > 0.1 && p < 0.62) {
      const asciiReveal = clamp01((p - 0.1) / 0.22);
      const asciiColor = smoothstep(0.18, 0.34, p);
      const asciiFade = p < 0.36 ? 1 : 1 - smoothstep(0.36, 0.58, p);
      this.renderAsciiLayer(ctx, w, h, asciiReveal, asciiColor, asciiFade * 0.96, elapsedSec, 0);
    }

    // Phase 3 (0.31 - 0.995): Thousands of colored particles flying into exact portrait coordinates
    if (p >= 0.31 && p < 0.995) {
      const convT = clamp01((p - 0.31) / 0.42);
      this.outU32.fill(0x00000000);
      this.renderParticleBuffer(convT, 0.42, convT > 0.72 ? 2 : 1, convT < 0.82 ? 2 : 0, false);

      // Phase 4 (0.61 - 0.995): Organic pixel-by-pixel reveal (no horizontal scan line)
      if (p >= 0.61) {
        const revealNorm = (p - 0.61) / 0.29;
        this.writeProgressivePixels(revealNorm, p > 0.9 ? 1 : 0, false);
      }

      this.bufCtx.putImageData(this.outImageData, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.bufCanvas, 0, 0, w, h);
      ctx.restore();
    }

    // Phase 5 (0.86 - 1.00): Silky lock to the exact native full-resolution photograph
    if (p >= 0.86) {
      const photoAlpha = smoothstep(0.86, 0.995, p);
      ctx.save();
      ctx.globalAlpha = photoAlpha;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.origCanvas, 0, 0, w, h);
      ctx.restore();
    }
  }

  private renderPixelMode(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    p: number
  ): void {
    this.outU32.fill(BG_ABGR);
    const bw = this.bufW;
    const bh = this.bufH;
    const halfW = bw * 0.5;
    const halfH = bh * 0.5;
    const maxR = Math.hypot(halfW, halfH);
    const steps = [32, 16, 8, 4, 2, 1];

    for (let y = 0; y < bh; y++) {
      const rowOff = y * bw;
      const dy = y - halfH;
      for (let x = 0; x < bw; x++) {
        const i = rowOff + x;
        const hash = this.pixelHash[i];
        const radial = Math.hypot(x - halfW, dy) / maxR;

        // Organic radial + edge-weighted refinement with no horizontal line
        const localProgress = clamp01(p * 1.42 - radial * 0.2 - hash * 0.28 + this.edgeMap[i] * 0.14);

        if (p < 0.08 && localProgress < 0.08) {
          continue;
        }

        let blockSize = 32;
        if (localProgress > 0.92) blockSize = 1;
        else if (localProgress > 0.74) blockSize = 2;
        else if (localProgress > 0.56) blockSize = 4;
        else if (localProgress > 0.38) blockSize = 8;
        else if (localProgress > 0.2) blockSize = 16;
        else blockSize = steps[0];

        if (blockSize === 1) {
          this.outU32[i] = this.origU32[i];
        } else {
          const bx = Math.min(bw - 1, Math.floor(x / blockSize) * blockSize + (blockSize >> 1));
          const by = Math.min(bh - 1, Math.floor(y / blockSize) * blockSize + (blockSize >> 1));
          const isGridEdge = blockSize >= 8 && (x % blockSize === 0 || y % blockSize === 0);
          if (isGridEdge) {
            const c = this.origU32[by * bw + bx];
            this.outU32[i] = blendABGR(BG_ABGR, c & 255, (c >> 8) & 255, (c >> 16) & 255, 0.52);
          } else {
            this.outU32[i] = this.origU32[by * bw + bx];
          }
        }
      }
    }

    if (p > 0.5) {
      const revealNorm = (p - 0.5) / 0.42;
      this.writeProgressivePixels(revealNorm, p > 0.94 ? 1 : 0, false);
    }

    this.bufCtx.putImageData(this.outImageData, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.bufCanvas, 0, 0, w, h);
    ctx.restore();

    if (p >= 0.88) {
      ctx.save();
      ctx.globalAlpha = smoothstep(0.88, 0.995, p);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.origCanvas, 0, 0, w, h);
      ctx.restore();
    }
  }

  private renderParticleMode(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    p: number
  ): void {
    this.drawBlueprintGrid(ctx, w, h, Math.max(0, 0.08 * (1 - p * 1.6)));

    const convT = clamp01(p / 0.88);
    this.renderParticleBuffer(convT, 0.55, convT > 0.78 ? 2 : 1, convT < 0.85 ? 3 : 0, true);

    if (p > 0.72) {
      const revealNorm = (p - 0.72) / 0.22;
      this.writeProgressivePixels(revealNorm, p > 0.94 ? 1 : 0, false);
    }

    this.bufCtx.putImageData(this.outImageData, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.bufCanvas, 0, 0, w, h);
    ctx.restore();

    if (p >= 0.88) {
      ctx.save();
      ctx.globalAlpha = smoothstep(0.88, 0.995, p);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.origCanvas, 0, 0, w, h);
      ctx.restore();
    }
  }

  private renderAsciiMode(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    p: number,
    elapsedSec: number
  ): void {
    if (p > 0.62) {
      const bgAlpha = smoothstep(0.62, 0.97, p);
      ctx.save();
      ctx.globalAlpha = bgAlpha;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.origCanvas, 0, 0, w, h);
      ctx.restore();
    }

    const reveal = clamp01(p / 0.42);
    const colorBlend = smoothstep(0.24, 0.62, p);
    const shrink = smoothstep(0.62, 0.94, p);
    const opacity = 1 - smoothstep(0.78, 0.98, p);

    this.renderAsciiLayer(ctx, w, h, reveal, colorBlend, opacity, elapsedSec, shrink);

    if (p >= 0.92) {
      ctx.save();
      ctx.globalAlpha = smoothstep(0.92, 0.995, p);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.origCanvas, 0, 0, w, h);
      ctx.restore();
    }
  }
}
