import { FILM_CHAPTERS, GOOGLE_COLORS, TOTAL_DURATION, type ChapterId } from './chapters';
import {
  drawChromeScene,
  drawCloudSiliconScene,
  drawPhotosWorkspaceScene,
  drawPixelScene,
  drawProductGlyph,
  drawWaymoScienceScene,
  drawYouTubeScene,
  type SceneRenderHelpers,
} from './extendedScenes';
import {
  drawAmbientHomeScene,
  drawCleanEnergyScene,
  drawDeepMindScene,
  drawOpenSourceScene,
  drawQuantumScene,
  drawTranslateScene,
} from './frontierScenes';
import {
  clamp,
  easeInOutCubic,
  easeInOutSine,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  easeOutQuart,
  invLerp,
  lerp,
  roundRectPath,
  seededRandom,
} from './math';

export const STAGE_W = 1920;
export const STAGE_H = 1080;

interface GraphNode {
  x: number;
  y: number;
  z: number;
  size: number;
  color: string;
  phase: number;
}

interface DustParticle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
}

const COLOR_LIST = [
  GOOGLE_COLORS.blue,
  GOOGLE_COLORS.red,
  GOOGLE_COLORS.yellow,
  GOOGLE_COLORS.green,
];

const SEARCH_QUERY = 'how does everything connect?';

const ORBITING_INNER: Array<{ id: ChapterId; label: string; color: string }> = [
  { id: 'search', label: 'Search', color: GOOGLE_COLORS.blue },
  { id: 'gmail', label: 'Gmail', color: GOOGLE_COLORS.red },
  { id: 'maps', label: 'Maps', color: GOOGLE_COLORS.green },
  { id: 'translate', label: 'Translate', color: GOOGLE_COLORS.blue },
  { id: 'youtube', label: 'YouTube', color: GOOGLE_COLORS.red },
  { id: 'chrome', label: 'Chrome', color: GOOGLE_COLORS.yellow },
  { id: 'android', label: 'Android', color: GOOGLE_COLORS.green },
  { id: 'photos', label: 'Photos', color: GOOGLE_COLORS.yellow },
];

const ORBITING_OUTER: Array<{ id: ChapterId; label: string; color: string }> = [
  { id: 'opensource', label: 'Open Source', color: GOOGLE_COLORS.green },
  { id: 'cloud', label: 'Cloud', color: GOOGLE_COLORS.blue },
  { id: 'pixel', label: 'Pixel', color: GOOGLE_COLORS.yellow },
  { id: 'nest', label: 'Home', color: GOOGLE_COLORS.yellow },
  { id: 'waymo', label: 'Waymo', color: GOOGLE_COLORS.green },
  { id: 'deepmind', label: 'DeepMind', color: GOOGLE_COLORS.blue },
  { id: 'quantum', label: 'Quantum', color: GOOGLE_COLORS.yellow },
  { id: 'energy', label: 'Energy', color: GOOGLE_COLORS.green },
];

export class GoogleFilmEngine {
  private images: Partial<Record<ChapterId, HTMLImageElement>> = {};
  private loadedFlags: Partial<Record<ChapterId, boolean>> = {};
  private grainCanvas: HTMLCanvasElement;
  private grainPattern: CanvasPattern | null = null;
  private vignetteGrad: CanvasGradient | null = null;
  private graphNodes: GraphNode[] = [];
  private graphEdges: Array<[number, number]> = [];
  private dust: DustParticle[] = [];
  private mapGridDots: Array<{ x: number; y: number; r: number; wave: number }> = [];
  private helpers: SceneRenderHelpers;

  constructor() {
    this.grainCanvas = this.createGrainTexture();
    this.initProceduralData();
    this.preloadImages();

    this.helpers = {
      stageW: STAGE_W,
      stageH: STAGE_H,
      drawBackdropImage: this.drawBackdropImage.bind(this),
      drawMaskedText: this.drawMaskedText.bind(this),
      drawChapterStamp: this.drawChapterStamp.bind(this),
    };
  }

  private createGrainTexture(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    if (g) {
      const img = g.createImageData(256, 256);
      const rand = seededRandom(1996);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(rand() * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 10;
      }
      g.putImageData(img, 0, 0);
    }
    return c;
  }

  private initProceduralData(): void {
    const rGraph = seededRandom(1998);
    const nodeCount = 92;
    for (let i = 0; i < nodeCount; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / nodeCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const radius = 250 + rGraph() * 210;
      this.graphNodes.push({
        x: radius * Math.sin(phi) * Math.cos(theta),
        y: radius * Math.cos(phi) * 0.72,
        z: radius * Math.sin(phi) * Math.sin(theta),
        size: i % 9 === 0 ? 7.5 : 2.6 + rGraph() * 3.8,
        color: i % 5 === 0 ? COLOR_LIST[i % 4] : '#E8EAED',
        phase: rGraph() * Math.PI * 2,
      });
    }
    for (let i = 0; i < nodeCount; i++) {
      const links = i % 9 === 0 ? 5 : 2;
      for (let k = 0; k < links; k++) {
        const target = Math.floor(rGraph() * nodeCount);
        if (target !== i) this.graphEdges.push([i, target]);
      }
    }

    const rDust = seededRandom(2004);
    for (let i = 0; i < 85; i++) {
      this.dust.push({
        x: rDust() * STAGE_W,
        y: rDust() * STAGE_H,
        r: 0.9 + rDust() * 2.8,
        vx: (rDust() - 0.5) * 14,
        vy: -5 - rDust() * 14,
        alpha: 0.14 + rDust() * 0.45,
        phase: rDust() * Math.PI * 2,
      });
    }

    for (let gx = -12; gx <= 12; gx++) {
      for (let gy = -6; gy <= 6; gy++) {
        const dist = Math.hypot(gx * 0.85, gy);
        if (dist <= 11.5) {
          this.mapGridDots.push({
            x: STAGE_W / 2 + gx * 68,
            y: STAGE_H / 2 + 25 + gy * 62,
            r: Math.max(1.4, 3.6 - dist * 0.14),
            wave: dist,
          });
        }
      }
    }
  }

  private preloadImages(): void {
    const seen = new Set<string>();
    for (const ch of FILM_CHAPTERS) {
      if (ch.id === 'finale' || seen.has(ch.image)) continue;
      seen.add(ch.image);
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.images[ch.id] = img;
        this.loadedFlags[ch.id] = true;
      };
      img.onerror = () => {
        this.loadedFlags[ch.id] = false;
      };
      img.src = ch.image;
    }
  }

  public render(ctx: CanvasRenderingContext2D, rawTime: number, energy = 0.25): void {
    const t = clamp(rawTime, 0, TOTAL_DURATION);

    ctx.save();
    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    const transitionWindow = 1.0;

    for (const ch of FILM_CHAPTERS) {
      const startBlend = ch.id === 'prologue' ? -1 : ch.start - transitionWindow * 0.5;
      const endBlend = ch.id === 'finale' ? TOTAL_DURATION + 1 : ch.end + transitionWindow * 0.5;

      if (t >= startBlend && t <= endBlend) {
        let alpha = 1;
        if (ch.id !== 'prologue' && t < ch.start + transitionWindow * 0.5) {
          alpha = easeInOutCubic(invLerp(ch.start - transitionWindow * 0.5, ch.start + transitionWindow * 0.5, t));
        } else if (ch.id !== 'finale' && t > ch.end - transitionWindow * 0.5) {
          alpha = 1 - easeInOutCubic(invLerp(ch.end - transitionWindow * 0.5, ch.end + transitionWindow * 0.5, t));
        }

        if (alpha > 0.005) {
          ctx.save();
          ctx.globalAlpha = alpha;
          const local = clamp(t - ch.start, -transitionWindow, ch.end - ch.start + transitionWindow);
          const dur = ch.end - ch.start;
          const progress = clamp((t - ch.start) / dur);

          switch (ch.id) {
            case 'prologue':
              this.drawPrologue(ctx, t, local, progress);
              break;
            case 'search':
              this.drawSearch(ctx, t, local, progress);
              break;
            case 'gmail':
              this.drawGmail(ctx, t, local, progress);
              break;
            case 'maps':
              this.drawMaps(ctx, t, local, progress);
              break;
            case 'translate':
              drawTranslateScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'youtube':
              drawYouTubeScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'chrome':
              drawChromeScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'android':
              this.drawAndroid(ctx, t, local, progress);
              break;
            case 'photos':
              drawPhotosWorkspaceScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'opensource':
              drawOpenSourceScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'cloud':
              drawCloudSiliconScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'pixel':
              drawPixelScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'nest':
              drawAmbientHomeScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'waymo':
              drawWaymoScienceScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'deepmind':
              drawDeepMindScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'quantum':
              drawQuantumScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'energy':
              drawCleanEnergyScene(ctx, t, local, progress, energy, this.helpers);
              break;
            case 'ai':
              this.drawAI(ctx, t, local, progress, energy);
              break;
            case 'finale':
              this.drawFinale(ctx, t, local);
              break;
          }
          ctx.restore();
        }
      }
    }

    // Living "Thread of Curiosity" bridge relay line & caption across every chapter seam
    for (let i = 0; i < FILM_CHAPTERS.length - 1; i++) {
      const ch = FILM_CHAPTERS[i];
      const dist = Math.abs(t - ch.end);
      if (dist < 0.72 && ch.bridgeNote) {
        const seamFade = Math.sin((1 - dist / 0.72) * Math.PI * 0.5);
        const sweepP = invLerp(ch.end - 0.72, ch.end + 0.72, t);

        // Luminous thin connecting thread racing across horizon
        ctx.save();
        const beamX = lerp(0, STAGE_W, easeInOutCubic(sweepP));
        const g = ctx.createLinearGradient(beamX - 280, 0, beamX + 80, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.75, ch.accent);
        g.addColorStop(1, 'rgba(255,255,255,0.95)');
        ctx.globalAlpha = seamFade * 0.8;
        ctx.fillStyle = g;
        ctx.fillRect(0, STAGE_H - 92, STAGE_W, 2.5);

        // Quiet editorial bridge subtitle showing the causal connection between projects
        ctx.font = '500 18px "JetBrains Mono", monospace';
        ctx.fillStyle = '#F5F5F7';
        ctx.textAlign = 'center';
        ctx.globalAlpha = seamFade * 0.88;
        ctx.fillText(ch.bridgeNote.toUpperCase(), STAGE_W / 2, STAGE_H - 52);
        ctx.restore();

        // Subtle optical lens flash right on the cut
        if (dist < 0.34) {
          const flash = Math.pow(1 - dist / 0.34, 3) * 0.22;
          const beamGrad = ctx.createRadialGradient(
            STAGE_W / 2,
            STAGE_H / 2,
            20,
            STAGE_W / 2,
            STAGE_H / 2,
            STAGE_W * 0.72
          );
          beamGrad.addColorStop(0, `rgba(255,255,255,${flash})`);
          beamGrad.addColorStop(0.5, `rgba(66,133,244,${flash * 0.25})`);
          beamGrad.addColorStop(1, 'rgba(5,5,5,0)');
          ctx.fillStyle = beamGrad;
          ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        }
      }
    }

    // Cinematic subtle letterbox bars opening from Prologue & closing into Finale
    const introBar = 1 - easeInOutCubic(invLerp(6.2, 8.3, t));
    const outroBar = easeInOutCubic(invLerp(151.2, 153.6, t));
    const barHeight = Math.max(introBar, outroBar) * 86;
    if (barHeight > 0.5) {
      ctx.fillStyle = '#030304';
      ctx.fillRect(0, 0, STAGE_W, barHeight);
      ctx.fillRect(0, STAGE_H - barHeight, STAGE_W, barHeight);
    }

    // Film grain overlay (pre-cached pattern + fast source-over for high FPS)
    if (!this.grainPattern) {
      this.grainPattern = ctx.createPattern(this.grainCanvas, 'repeat');
    }
    if (this.grainPattern) {
      ctx.save();
      ctx.globalAlpha = 0.35;
      const ox = Math.floor((t * 173) % 256);
      const oy = Math.floor((t * 97) % 256);
      ctx.translate(-ox, -oy);
      ctx.fillStyle = this.grainPattern;
      ctx.fillRect(ox, oy, STAGE_W, STAGE_H);
      ctx.restore();
    }

    // Subtle film edge vignette (pre-cached gradient)
    if (!this.vignetteGrad) {
      const vig = ctx.createRadialGradient(
        STAGE_W / 2,
        STAGE_H / 2,
        STAGE_H * 0.36,
        STAGE_W / 2,
        STAGE_H / 2,
        STAGE_W * 0.7
      );
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.48)');
      this.vignetteGrad = vig;
    }
    ctx.fillStyle = this.vignetteGrad;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    ctx.restore();
  }

  private drawBackdropImage(
    ctx: CanvasRenderingContext2D,
    id: ChapterId,
    scale: number,
    panX: number,
    panY: number,
    opacity: number,
    fallbackColor: string
  ): void {
    const img = this.images[id];
    if (img && this.loadedFlags[id]) {
      const iw = img.naturalWidth || 16;
      const ih = img.naturalHeight || 9;
      const coverScale = Math.max(STAGE_W / iw, STAGE_H / ih) * scale;
      const dw = iw * coverScale;
      const dh = ih * coverScale;
      const dx = (STAGE_W - dw) / 2 + panX;
      const dy = (STAGE_H - dh) / 2 + panY;

      ctx.save();
      ctx.globalAlpha *= opacity;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } else {
      const grad = ctx.createRadialGradient(
        STAGE_W * 0.5 + panX,
        STAGE_H * 0.48 + panY,
        40,
        STAGE_W * 0.5,
        STAGE_H * 0.5,
        STAGE_W * 0.7
      );
      grad.addColorStop(0, fallbackColor);
      grad.addColorStop(1, '#050505');
      ctx.save();
      ctx.globalAlpha *= opacity;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      ctx.restore();
    }
  }

  private drawMaskedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    font: string,
    color: string,
    revealProgress: number,
    align: CanvasTextAlign = 'left',
    lineHeight = 96
  ): void {
    const p = easeOutExpo(revealProgress);
    if (p <= 0.001) return;
    ctx.save();
    ctx.font = font;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';

    ctx.beginPath();
    ctx.rect(0, y - lineHeight * 1.15, STAGE_W, lineHeight * 1.45);
    ctx.clip();

    ctx.globalAlpha *= clamp(revealProgress * 1.8);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y + (1 - p) * lineHeight * 0.78);
    ctx.restore();
  }

  private drawChapterStamp(
    ctx: CanvasRenderingContext2D,
    index: string,
    label: string,
    year: string,
    accent: string,
    alpha: number
  ): void {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha *= alpha;

    ctx.fillStyle = accent;
    ctx.fillRect(108, 86, 28, 2);

    ctx.font = '500 20px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(245,245,247,0.72)';
    ctx.textBaseline = 'middle';
    const stampPrefix = `${index}  /  ${year}`;
    ctx.fillText(stampPrefix, 152, 87);
    const prefixW = ctx.measureText(stampPrefix).width;

    ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(245,245,247,0.52)';
    ctx.fillText(`·  ${label}`, 152 + prefixW + 18, 87);
    ctx.restore();
  }

  private drawDust(ctx: CanvasRenderingContext2D, t: number, tint: string, intensity = 1): void {
    ctx.save();
    for (const d of this.dust) {
      const x = (d.x + d.vx * t + STAGE_W * 10) % STAGE_W;
      const y = (d.y + d.vy * t + STAGE_H * 10) % STAGE_H;
      const twinkle = 0.55 + 0.45 * Math.sin(t * 2.1 + d.phase);
      ctx.globalAlpha = d.alpha * twinkle * intensity;
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.arc(x, y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 00 · PROLOGUE (1996): The First Spark
  // ---------------------------------------------------------------------------
  private drawPrologue(ctx: CanvasRenderingContext2D, t: number, local: number, p: number): void {
    const zoom = lerp(1.06, 1.16, easeInOutSine(p));
    this.drawBackdropImage(ctx, 'prologue', zoom, lerp(-28, 18, p), lerp(8, -10, p), 0.62, '#1f160c');

    const scrim = ctx.createLinearGradient(0, 0, 0, STAGE_H);
    scrim.addColorStop(0, 'rgba(5,5,5,0.65)');
    scrim.addColorStop(0.5, 'rgba(5,5,5,0.42)');
    scrim.addColorStop(1, 'rgba(5,5,5,0.82)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    this.drawDust(ctx, t, '#F8D88C', 0.85);

    const weaveAlpha = easeInOutCubic(invLerp(0.15, 2.0, local));
    ctx.save();
    ctx.globalAlpha *= weaveAlpha * 0.85;
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.strokeStyle = COLOR_LIST[i];
      ctx.lineWidth = 2.4;
      const offset = (i - 1.5) * 0.45;
      for (let s = 0; s <= 120; s++) {
        const u = s / 120;
        const x = lerp(0, STAGE_W, u);
        const env = Math.sin(u * Math.PI);
        const converge = easeOutCubic(invLerp(0.2, 4.4, local));
        const amp = lerp(240, 26, converge) * env;
        const y =
          STAGE_H / 2 +
          Math.sin(u * 5.2 + t * 1.1 + offset * 3) * amp +
          Math.cos(u * 2.4 - t * 0.7 + i) * amp * 0.35;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    const slitOpen = easeOutExpo(invLerp(0.0, 1.35, local));
    const slitAlpha = 1 - easeOutCubic(invLerp(0.3, 1.6, local));
    if (slitAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = slitAlpha;
      ctx.fillStyle = '#FFFFFF';
      const w = STAGE_W * slitOpen;
      ctx.fillRect((STAGE_W - w) / 2, STAGE_H / 2 - 1.5, w, 3);
      ctx.restore();
    }

    const titleOut = 1 - easeInOutCubic(invLerp(6.7, 7.7, local));
    ctx.save();
    ctx.globalAlpha *= titleOut;

    ctx.save();
    ctx.globalAlpha *= easeOutCubic(invLerp(0.6, 1.9, local));
    ctx.font = '500 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = GOOGLE_COLORS.yellow;
    ctx.fillText('1996  —  2026   ·   18 CONNECTED ERAS', STAGE_W / 2, STAGE_H / 2 - 134);
    ctx.restore();

    this.drawMaskedText(
      ctx,
      'Every great leap begins',
      STAGE_W / 2,
      STAGE_H / 2 - 22,
      '300 92px "Fraunces", serif',
      '#F5F5F7',
      invLerp(1.0, 2.6, local),
      'center',
      115
    );
    this.drawMaskedText(
      ctx,
      'with a single question.',
      STAGE_W / 2,
      STAGE_H / 2 + 86,
      '300 92px "Fraunces", serif',
      '#F5F5F7',
      invLerp(1.35, 3.0, local),
      'center',
      115
    );

    ctx.save();
    ctx.globalAlpha *= easeOutCubic(invLerp(2.4, 3.9, local)) * 0.78;
    ctx.font = '400 26px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#D1D5DB';
    ctx.fillText('One connected thread from Search to DeepMind, Quantum, Clean Energy & AI.', STAGE_W / 2, STAGE_H / 2 + 168);
    ctx.restore();

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 01 · SEARCH (1998)
  // ---------------------------------------------------------------------------
  private drawSearch(ctx: CanvasRenderingContext2D, t: number, local: number, p: number): void {
    const zoom = lerp(1.02, 1.18, easeInOutSine(p));
    this.drawBackdropImage(ctx, 'search', zoom, 0, lerp(10, -14, p), 0.45, '#0b1629');

    const scrim = ctx.createRadialGradient(STAGE_W * 0.52, STAGE_H * 0.48, 80, STAGE_W * 0.5, STAGE_H * 0.5, STAGE_W * 0.65);
    scrim.addColorStop(0, 'rgba(8,14,28,0.48)');
    scrim.addColorStop(1, 'rgba(5,5,5,0.92)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    const burst = easeOutExpo(invLerp(2.9, 5.2, local));
    const constAlpha = easeOutCubic(invLerp(0.8, 2.2, local)) * lerp(0.32, 1.0, burst);
    const rotY = t * 0.24;
    const rotX = Math.sin(t * 0.17) * 0.16;
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    const cosX = Math.cos(rotX);
    const sinX = Math.sin(rotX);

    const cx = lerp(STAGE_W / 2, STAGE_W * 0.66, burst);
    const cy = lerp(STAGE_H / 2, STAGE_H * 0.5, burst);
    const scaleRadius = lerp(0.45, 1.08, burst);

    const projected = this.graphNodes.map((n) => {
      const rx = (n.x * cosY - n.z * sinY) * scaleRadius;
      const rz1 = (n.x * sinY + n.z * cosY) * scaleRadius;
      const ry = (n.y * cosX - rz1 * sinX) * scaleRadius;
      const rz = n.y * sinX + rz1 * cosX;
      const persp = 900 / (900 + rz);
      return {
        sx: cx + rx * persp,
        sy: cy + ry * persp,
        z: rz,
        persp,
        size: n.size,
        color: n.color,
        phase: n.phase,
      };
    });

    ctx.save();
    ctx.globalAlpha *= constAlpha;
    for (let i = 0; i < this.graphEdges.length; i++) {
      const [aIdx, bIdx] = this.graphEdges[i];
      const a = projected[aIdx];
      const b = projected[bIdx];
      const depthAlpha = clamp(((a.persp + b.persp) * 0.5 - 0.52) * 0.72, 0.04, 0.34);
      ctx.strokeStyle = i % 7 === 0 ? `rgba(66,133,244,${depthAlpha * 1.4})` : `rgba(210,224,250,${depthAlpha * 0.55})`;
      ctx.lineWidth = i % 7 === 0 ? 1.5 : 0.8;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();

      if (burst > 0.25 && i % 11 === 0) {
        const u = (t * 0.55 + i * 0.13) % 1;
        ctx.fillStyle = COLOR_LIST[i % 4];
        ctx.globalAlpha = constAlpha * 0.85;
        ctx.beginPath();
        ctx.arc(lerp(a.sx, b.sx, u), lerp(a.sy, b.sy, u), 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = constAlpha;
      }
    }

    ctx.strokeStyle = 'rgba(66,133,244,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 430 * scaleRadius, 120 * scaleRadius, -0.18, 0, Math.PI * 2);
    ctx.stroke();

    projected.sort((a, b) => b.z - a.z);
    for (const n of projected) {
      const r = n.size * n.persp * (0.85 + 0.15 * Math.sin(t * 2.8 + n.phase));
      ctx.fillStyle = n.color;
      ctx.beginPath();
      ctx.arc(n.sx, n.sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const barEnter = easeOutExpo(invLerp(0.15, 1.0, local));
    const barExit = easeInOutCubic(invLerp(3.1, 4.1, local));
    if (barExit < 0.99) {
      const bw = 900;
      const bh = 88;
      const bx = (STAGE_W - bw) / 2;
      const by = STAGE_H / 2 - bh / 2 + lerp(44, 0, barEnter) - barExit * 130;
      const barScale = lerp(0.94, 1.0, barEnter) * lerp(1.0, 1.18, barExit);

      ctx.save();
      ctx.globalAlpha = clamp(barEnter) * (1 - barExit);
      ctx.translate(STAGE_W / 2, by + bh / 2);
      ctx.scale(barScale, barScale);
      ctx.translate(-STAGE_W / 2, -(by + bh / 2));

      roundRectPath(ctx, bx, by, bw, bh, 44);
      ctx.fillStyle = 'rgba(14,18,28,0.88)';
      ctx.fill();
      ctx.strokeStyle = local > 2.8 ? GOOGLE_COLORS.blue : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = local > 2.8 ? 2.2 : 1.3;
      ctx.stroke();

      ctx.strokeStyle = GOOGLE_COLORS.blue;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bx + 48, by + bh / 2 - 2, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(bx + 57, by + bh / 2 + 7);
      ctx.lineTo(bx + 66, by + bh / 2 + 16);
      ctx.stroke();

      const chars = Math.floor(clamp((local - 0.85) / 1.95) * SEARCH_QUERY.length);
      const shown = SEARCH_QUERY.slice(0, chars);
      ctx.font = '400 31px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#F5F5F7';
      ctx.textBaseline = 'middle';
      ctx.fillText(shown, bx + 92, by + bh / 2 + 1);

      if (Math.floor(t * 2.4) % 2 === 0 || chars < SEARCH_QUERY.length) {
        const tw = ctx.measureText(shown).width;
        ctx.fillStyle = GOOGLE_COLORS.blue;
        ctx.fillRect(bx + 96 + tw, by + bh / 2 - 17, 2.5, 34);
      }
      ctx.restore();
    }

    this.drawChapterStamp(ctx, '01', 'Search', '1998', GOOGLE_COLORS.blue, invLerp(0.4, 1.4, local));

    const copyIn = invLerp(3.2, 4.4, local);
    if (copyIn > 0.01) {
      this.drawMaskedText(ctx, 'Search', 108, 412, '300 116px "Fraunces", serif', '#F5F5F7', copyIn, 'left', 130);
      this.drawMaskedText(
        ctx,
        'Organize the world’s',
        108,
        506,
        '400 44px "Plus Jakarta Sans", sans-serif',
        'rgba(245,245,247,0.88)',
        invLerp(3.55, 4.8, local),
        'left',
        62
      );
      this.drawMaskedText(
        ctx,
        'information.',
        108,
        562,
        '400 44px "Plus Jakarta Sans", sans-serif',
        'rgba(245,245,247,0.88)',
        invLerp(3.75, 5.0, local),
        'left',
        62
      );

      ctx.save();
      ctx.globalAlpha *= easeOutCubic(invLerp(4.4, 5.6, local));
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(108, 632, 340, 1);
      ctx.font = '600 44px "JetBrains Mono", monospace';
      ctx.fillStyle = GOOGLE_COLORS.blue;
      const trillions = easeOutQuart(invLerp(4.4, 7.2, local));
      ctx.fillText(trillions < 0.96 ? `${Math.floor(lerp(10, 980, trillions))}B+` : 'Trillions', 108, 704);
      ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = 'rgba(245,245,247,0.62)';
      ctx.fillText('web pages indexed and ranked in milliseconds', 108, 744);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------------------
  // 02 · GMAIL (2004)
  // ---------------------------------------------------------------------------
  private drawGmail(ctx: CanvasRenderingContext2D, t: number, local: number, p: number): void {
    const zoom = lerp(1.04, 1.14, easeInOutSine(p));
    this.drawBackdropImage(ctx, 'gmail', zoom, lerp(20, -20, p), lerp(-8, 12, p), 0.56, '#1c0f10');

    const scrim = ctx.createLinearGradient(0, 0, STAGE_W, 0);
    scrim.addColorStop(0, 'rgba(5,5,5,0.9)');
    scrim.addColorStop(0.55, 'rgba(10,12,18,0.58)');
    scrim.addColorStop(1, 'rgba(5,5,5,0.75)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    const threads = [
      { title: 'Welcome to Gmail — 1 GB awaits', from: 'April 1, 2004', accent: GOOGLE_COLORS.red, yOff: -210, delay: 0.4 },
      { title: 'Re: Search meets personal memory', from: 'Threaded Inbox', accent: GOOGLE_COLORS.blue, yOff: -72, delay: 0.85 },
      { title: 'Find any message in milliseconds', from: 'No more deleting', accent: GOOGLE_COLORS.yellow, yOff: 66, delay: 1.3 },
      { title: 'Connecting 1.8 billion people daily', from: 'Global Reach', accent: GOOGLE_COLORS.green, yOff: 204, delay: 1.75 },
    ];

    threads.forEach((card, i) => {
      const enter = easeOutBack(invLerp(card.delay, card.delay + 1.1, local));
      if (enter <= 0.01) return;
      const x = STAGE_W * 0.54 + lerp(260, 0, enter) + (i % 2 === 0 ? -18 : 18);
      const y = STAGE_H * 0.52 + card.yOff + Math.sin(t * 1.15 + i * 1.3) * 8;

      ctx.save();
      ctx.globalAlpha *= clamp(invLerp(card.delay, card.delay + 0.6, local));
      roundRectPath(ctx, x, y, 680, 108, 18);
      ctx.fillStyle = 'rgba(18, 20, 26, 0.84)';
      ctx.fill();
      ctx.strokeStyle = i === 0 && local > 1.8 ? 'rgba(234,67,53,0.45)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const gx = x + 36;
      const gy = y + 36;
      ctx.strokeStyle = card.accent;
      ctx.lineWidth = 2.4;
      roundRectPath(ctx, gx, gy, 42, 30, 5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx + 2, gy + 4);
      ctx.lineTo(gx + 21, gy + 19);
      ctx.lineTo(gx + 40, gy + 4);
      ctx.stroke();

      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#F5F5F7';
      ctx.fillText(card.title, x + 104, y + 49);
      ctx.font = '400 18px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(245,245,247,0.52)';
      ctx.fillText(card.from, x + 104, y + 80);
      ctx.restore();
    });

    this.drawChapterStamp(ctx, '02', 'Gmail', '2004', GOOGLE_COLORS.red, invLerp(0.3, 1.3, local));
    this.drawMaskedText(ctx, 'Gmail', 108, 368, '300 120px "Fraunces", serif', '#F5F5F7', invLerp(0.5, 1.8, local), 'left', 135);
    this.drawMaskedText(
      ctx,
      'Every message,',
      108,
      462,
      '400 44px "Plus Jakarta Sans", sans-serif',
      'rgba(245,245,247,0.88)',
      invLerp(0.9, 2.2, local),
      'left',
      60
    );
    this.drawMaskedText(
      ctx,
      'kept forever.',
      108,
      518,
      '400 44px "Plus Jakarta Sans", sans-serif',
      'rgba(245,245,247,0.88)',
      invLerp(1.1, 2.4, local),
      'left',
      60
    );

    const showToday = easeInOutCubic(invLerp(3.8, 4.8, local));
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(108, 594, 380, 1);

    ctx.save();
    ctx.globalAlpha = easeOutCubic(invLerp(1.5, 2.5, local)) * (1 - showToday);
    ctx.font = '600 92px "JetBrains Mono", monospace';
    ctx.fillStyle = GOOGLE_COLORS.red;
    ctx.fillText('1 GB', 108, 704);
    ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(245,245,247,0.68)';
    ctx.fillText('Free storage in 2004 — 100× the norm', 108, 748);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = showToday;
    ctx.font = '600 92px "JetBrains Mono", monospace';
    ctx.fillStyle = '#F5F5F7';
    ctx.fillText('1.8B+', 108, 704);
    ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(245,245,247,0.68)';
    ctx.fillText('People connected daily across the globe', 108, 748);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 03 · MAPS & EARTH (2005)
  // ---------------------------------------------------------------------------
  private drawMaps(ctx: CanvasRenderingContext2D, _t: number, local: number, p: number): void {
    const zoom = lerp(1.0, 1.24, easeInOutSine(p));
    this.drawBackdropImage(ctx, 'maps', zoom, lerp(-25, 25, p), lerp(20, -18, p), 0.78, '#091a32');

    const scrim = ctx.createRadialGradient(STAGE_W * 0.52, STAGE_H * 0.45, 100, STAGE_W * 0.5, STAGE_H * 0.5, STAGE_W * 0.68);
    scrim.addColorStop(0, 'rgba(6,16,32,0.16)');
    scrim.addColorStop(0.65, 'rgba(5,10,20,0.52)');
    scrim.addColorStop(1, 'rgba(5,5,5,0.88)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    ctx.save();
    ctx.globalAlpha = easeOutCubic(invLerp(0.4, 2.0, local)) * 0.24;
    ctx.strokeStyle = '#93C5FD';
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(STAGE_W * 0.58, STAGE_H * 1.15, 760 + i * 165, 580 + i * 105, -0.05, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
    ctx.restore();

    const cities = [
      { x: 960, y: 465, label: 'London', delay: 2.0, color: GOOGLE_COLORS.blue },
      { x: 1180, y: 550, label: 'Rome', delay: 2.8, color: GOOGLE_COLORS.red },
      { x: 1470, y: 480, label: 'Tokyo', delay: 3.6, color: GOOGLE_COLORS.green },
      { x: 1320, y: 690, label: 'Cairo', delay: 4.3, color: GOOGLE_COLORS.yellow },
    ];
    const arcs: Array<[number, number]> = [[0, 1], [1, 3], [1, 2], [0, 2]];

    arcs.forEach(([ai, bi], idx) => {
      const a = cities[ai];
      const b = cities[bi];
      const ap = easeInOutCubic(invLerp(1.4 + idx * 0.5, 3.4 + idx * 0.5, local));
      if (ap <= 0.01) return;
      const mx = (a.x + b.x) / 2;
      const my = Math.min(a.y, b.y) - 130 - idx * 24;
      ctx.strokeStyle = idx % 2 === 0 ? 'rgba(66,133,244,0.85)' : 'rgba(52,168,83,0.85)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let s = 0; s <= 48 * ap; s++) {
        const u = s / 48;
        const px = (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * mx + u * u * b.x;
        const py = (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * my + u * u * b.y;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    });

    cities.forEach((city) => {
      const drop = easeOutBack(invLerp(city.delay, city.delay + 0.75, local));
      if (drop <= 0.01) return;
      const py = city.y - (1 - drop) * 90;
      const ripple = clamp((local - city.delay) / 2.2);
      if (ripple > 0 && ripple < 1) {
        ctx.save();
        ctx.strokeStyle = city.color;
        ctx.globalAlpha = (1 - ripple) * 0.7;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(city.x, city.y, 16 + ripple * 76, (16 + ripple * 76) * 0.44, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(city.x, py);
      ctx.scale(clamp(drop), clamp(drop));
      ctx.fillStyle = city.color;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-20, -24, -22, -46, 0, -46);
      ctx.bezierCurveTo(22, -46, 20, -24, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0B1018';
      ctx.beginPath();
      ctx.arc(0, -28, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '500 18px "JetBrains Mono", monospace';
      ctx.fillStyle = '#F5F5F7';
      ctx.textAlign = 'center';
      ctx.fillText(city.label, 0, 26);
      ctx.restore();
    });

    this.drawChapterStamp(ctx, '03', 'Maps & Earth', '2005', GOOGLE_COLORS.green, invLerp(0.3, 1.3, local));
    this.drawMaskedText(ctx, 'Maps', 108, 368, '300 120px "Fraunces", serif', '#F5F5F7', invLerp(0.5, 1.8, local), 'left', 135);
    this.drawMaskedText(
      ctx,
      'See every corner',
      108,
      462,
      '400 44px "Plus Jakarta Sans", sans-serif',
      'rgba(245,245,247,0.9)',
      invLerp(0.9, 2.2, local),
      'left',
      60
    );
    this.drawMaskedText(
      ctx,
      'of Earth.',
      108,
      518,
      '400 44px "Plus Jakarta Sans", sans-serif',
      'rgba(245,245,247,0.9)',
      invLerp(1.1, 2.4, local),
      'left',
      60
    );

    ctx.save();
    ctx.globalAlpha *= easeOutCubic(invLerp(1.9, 3.1, local));
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(108, 594, 420, 1);
    ctx.font = '600 46px "JetBrains Mono", monospace';
    ctx.fillStyle = GOOGLE_COLORS.green;
    ctx.fillText('220+', 108, 668);
    ctx.font = '400 21px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(245,245,247,0.68)';
    ctx.fillText('countries & territories mapped', 108, 706);
    ctx.font = '600 46px "JetBrains Mono", monospace';
    ctx.fillStyle = '#F5F5F7';
    ctx.fillText('1B+', 108, 792);
    ctx.font = '400 21px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(245,245,247,0.68)';
    ctx.fillText('people navigating every month', 108, 830);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 07 · ANDROID (2008)
  // ---------------------------------------------------------------------------
  private drawAndroid(ctx: CanvasRenderingContext2D, t: number, local: number, p: number): void {
    const zoom = lerp(1.03, 1.13, easeInOutSine(p));
    this.drawBackdropImage(ctx, 'android', zoom, lerp(16, -24, p), lerp(-6, 8, p), 0.72, '#091b12');

    const scrim = ctx.createLinearGradient(0, 0, STAGE_W, STAGE_H);
    scrim.addColorStop(0, 'rgba(5,5,5,0.86)');
    scrim.addColorStop(0.55, 'rgba(8,16,12,0.42)');
    scrim.addColorStop(1, 'rgba(5,5,5,0.82)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    ctx.save();
    for (const dot of this.mapGridDots) {
      const waveVal = Math.sin(dot.wave * 0.75 - t * 2.6);
      const glow = clamp((waveVal + 0.25) * 0.65);
      ctx.globalAlpha = easeOutCubic(invLerp(0.4, 2.2, local)) * (0.08 + glow * 0.32);
      ctx.fillStyle = waveVal > 0.65 ? GOOGLE_COLORS.green : '#CBD5E1';
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, dot.r + glow * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const glyphs = [
      { cx: 1120, cy: 310, r: 44, color: GOOGLE_COLORS.green, shape: 'circle', delay: 0.6 },
      { cx: 1295, cy: 250, r: 38, color: GOOGLE_COLORS.blue, shape: 'squircle', delay: 0.9 },
      { cx: 1480, cy: 330, r: 42, color: GOOGLE_COLORS.yellow, shape: 'capsule', delay: 1.2 },
      { cx: 1220, cy: 790, r: 48, color: GOOGLE_COLORS.green, shape: 'arc', delay: 1.5 },
    ];
    glyphs.forEach((g, idx) => {
      const enter = easeOutBack(invLerp(g.delay, g.delay + 0.9, local));
      if (enter <= 0.01) return;
      ctx.save();
      ctx.translate(g.cx, g.cy + Math.sin(t * 1.6 + idx * 1.1) * 10);
      ctx.scale(enter, enter);
      ctx.strokeStyle = g.color;
      ctx.lineWidth = 3;
      if (g.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, g.r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (g.shape === 'squircle') {
        roundRectPath(ctx, -g.r, -g.r, g.r * 2, g.r * 2, g.r * 0.55);
        ctx.stroke();
      } else if (g.shape === 'capsule') {
        roundRectPath(ctx, -g.r * 1.35, -g.r * 0.55, g.r * 2.7, g.r * 1.1, g.r * 0.55);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 12, g.r, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-g.r * 0.45, -g.r * 0.55);
        ctx.lineTo(-g.r * 0.7, -g.r * 1.0);
        ctx.moveTo(g.r * 0.45, -g.r * 0.55);
        ctx.lineTo(g.r * 0.7, -g.r * 1.0);
        ctx.stroke();
      }
      ctx.restore();
    });

    this.drawChapterStamp(ctx, '07', 'Android', '2008', GOOGLE_COLORS.green, invLerp(0.3, 1.3, local));
    this.drawMaskedText(ctx, 'Android', 108, 376, '300 120px "Fraunces", serif', '#F5F5F7', invLerp(0.5, 1.8, local), 'left', 135);
    this.drawMaskedText(
      ctx,
      'An open platform',
      108,
      470,
      '400 44px "Plus Jakarta Sans", sans-serif',
      'rgba(245,245,247,0.9)',
      invLerp(0.9, 2.2, local),
      'left',
      60
    );
    this.drawMaskedText(
      ctx,
      'in billions of pockets.',
      108,
      526,
      '400 44px "Plus Jakarta Sans", sans-serif',
      'rgba(245,245,247,0.9)',
      invLerp(1.1, 2.4, local),
      'left',
      60
    );

    const counter = easeOutQuart(invLerp(1.6, 5.0, local));
    ctx.save();
    ctx.globalAlpha *= easeOutCubic(invLerp(1.4, 2.4, local));
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(108, 602, 380, 1);
    ctx.font = '600 96px "JetBrains Mono", monospace';
    ctx.fillStyle = GOOGLE_COLORS.green;
    ctx.fillText(counter > 0.96 ? '3B+' : `${lerp(0.1, 3.0, counter).toFixed(1)}B`, 108, 712);
    ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(245,245,247,0.7)';
    ctx.fillText('Active devices spanning 190+ countries', 108, 756);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 17 · ARTIFICIAL INTELLIGENCE (2017–2026): Every Thread Connected!
  // ---------------------------------------------------------------------------
  private drawAI(
    ctx: CanvasRenderingContext2D,
    t: number,
    local: number,
    p: number,
    energy: number
  ): void {
    const zoom = lerp(1.02, 1.15, easeInOutSine(p));
    this.drawBackdropImage(ctx, 'ai', zoom, lerp(-14, 18, p), lerp(8, -10, p), 0.62, '#091022');

    const scrim = ctx.createRadialGradient(STAGE_W * 0.5, STAGE_H * 0.45, 80, STAGE_W * 0.5, STAGE_H * 0.5, STAGE_W * 0.68);
    scrim.addColorStop(0, 'rgba(6,8,16,0.22)');
    scrim.addColorStop(1, 'rgba(5,5,5,0.88)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    // 4 layered silk-smooth harmonic spectral wave ribbons
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const converge = easeInOutCubic(invLerp(2.4, 4.6, local));
    const ribbonAlpha = easeOutCubic(invLerp(0.15, 1.6, local)) * lerp(0.75, 0.36, converge);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.strokeStyle = COLOR_LIST[i];
      ctx.globalAlpha = ribbonAlpha;
      ctx.lineWidth = lerp(3.4, 2.0, converge);
      const offset = (i - 1.5) * lerp(48, 12, converge);
      for (let s = 0; s <= 150; s++) {
        const u = s / 150;
        const x = u * STAGE_W;
        const env = Math.sin(u * Math.PI);
        const y =
          STAGE_H * 0.43 +
          offset +
          Math.sin(u * 6.5 - t * 1.9 + i * 0.7) * lerp(108, 34, converge) * env;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Central Gemini 4-point star surrounded by ALL 10 CONNECTED PRODUCT GLYPHS!
    const starIn = easeOutExpo(invLerp(1.2, 3.2, local));
    if (starIn > 0.01) {
      const scx = STAGE_W * 0.5;
      const scy = STAGE_H * 0.42;
      const size = lerp(18, 102, starIn) * (1 + energy * 0.06);

      ctx.save();
      ctx.translate(scx, scy);

      const halo = ctx.createRadialGradient(0, 0, 10, 0, 0, size * 2.8);
      halo.addColorStop(0, 'rgba(255,255,255,0.28)');
      halo.addColorStop(0.45, 'rgba(66,133,244,0.22)');
      halo.addColorStop(0.75, 'rgba(52,168,83,0.08)');
      halo.addColorStop(1, 'rgba(5,5,5,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, size * 2.8, 0, Math.PI * 2);
      ctx.fill();

      // Dual concentric orbit rings holding all 16 preceding eras cleanly
      const rings = [
        { items: ORBITING_INNER, rx: 380 * starIn, ry: 122 * starIn, speed: 0.22, dir: 1 },
        { items: ORBITING_OUTER, rx: 690 * starIn, ry: 214 * starIn, speed: 0.14, dir: -1 },
      ];

      rings.forEach((ring) => {
        ctx.strokeStyle = 'rgba(255,255,255,0.11)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, ring.rx, ring.ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        ring.items.forEach((prod, i) => {
          const ang = (i / ring.items.length) * Math.PI * 2 + t * ring.speed * ring.dir;
          const ox = Math.cos(ang) * ring.rx;
          const oy = Math.sin(ang) * ring.ry;
          const depth = (Math.sin(ang) + 1) / 2;

          // Filament line connecting every product directly into the AI core
          ctx.save();
          ctx.strokeStyle = prod.color;
          ctx.globalAlpha = lerp(0.08, 0.26, depth) * starIn;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(ox, oy);
          ctx.stroke();
          ctx.restore();

          // Crisp product glyph node + unboxed label
          ctx.save();
          ctx.translate(ox, oy);
          ctx.globalAlpha = lerp(0.4, 0.96, depth) * starIn;
          const nodeR = lerp(19, 28, depth);
          ctx.fillStyle = 'rgba(12,14,20,0.88)';
          ctx.beginPath();
          ctx.arc(0, 0, nodeR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = prod.color;
          ctx.lineWidth = 1.4;
          ctx.stroke();

          drawProductGlyph(ctx, prod.id, nodeR * 0.62, prod.color);

          ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
          ctx.fillStyle = '#F5F5F7';
          ctx.textAlign = 'center';
          ctx.fillText(prod.label, 0, nodeR + 18);
          ctx.restore();
        });
      });

      // Central 4-point faceted star
      const starGrad = ctx.createLinearGradient(-size, -size, size, size);
      starGrad.addColorStop(0, '#FFFFFF');
      starGrad.addColorStop(0.35, '#8AB4F8');
      starGrad.addColorStop(0.7, '#60A5FA');
      starGrad.addColorStop(1, '#34A853');

      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(0, 0, size, 0);
      ctx.quadraticCurveTo(0, 0, 0, size);
      ctx.quadraticCurveTo(0, 0, -size, 0);
      ctx.quadraticCurveTo(0, 0, 0, -size);
      ctx.closePath();
      ctx.fillStyle = starGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.68)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    this.drawChapterStamp(ctx, '17', 'Artificial Intelligence', '2017–2026', GOOGLE_COLORS.blue, invLerp(0.3, 1.3, local));

    this.drawMaskedText(
      ctx,
      'Every thread, connected.',
      STAGE_W / 2,
      816,
      '300 84px "Fraunces", serif',
      '#F5F5F7',
      invLerp(1.6, 3.0, local),
      'center',
      102
    );

    ctx.save();
    ctx.globalAlpha *= easeOutCubic(invLerp(2.8, 4.0, local)) * 0.78;
    ctx.font = '400 26px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#D1D5DB';
    ctx.fillText('All sixteen eras — from Search to DeepMind, Quantum & Clean Energy — united in AI.', STAGE_W / 2, 888);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // 18 · FINALE (1996–2026)
  // ---------------------------------------------------------------------------
  private drawFinale(ctx: CanvasRenderingContext2D, t: number, local: number): void {
    const glowIn = easeOutCubic(invLerp(0.2, 2.2, local));
    const glow = ctx.createRadialGradient(STAGE_W / 2, STAGE_H / 2, 20, STAGE_W / 2, STAGE_H / 2, 580);
    glow.addColorStop(0, `rgba(66,133,244,${0.12 * glowIn})`);
    glow.addColorStop(0.45, `rgba(52,168,83,${0.05 * glowIn})`);
    glow.addColorStop(1, 'rgba(5,5,5,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);

    this.drawDust(ctx, t, '#E5E7EB', 0.45);

    const ringIn = easeOutExpo(invLerp(0.1, 2.4, local));
    ctx.save();
    ctx.translate(STAGE_W / 2, STAGE_H / 2 - 42);
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = COLOR_LIST[i];
      ctx.globalAlpha = 0.42 * ringIn;
      ctx.lineWidth = 2;
      const startAng = t * 0.28 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(0, 0, 290 + i * 26, startAng, startAng + Math.PI * 0.56 * ringIn);
      ctx.stroke();
    }
    ctx.restore();

    const letters = [
      { char: 'G', color: GOOGLE_COLORS.blue },
      { char: 'o', color: GOOGLE_COLORS.red },
      { char: 'o', color: GOOGLE_COLORS.yellow },
      { char: 'g', color: GOOGLE_COLORS.blue },
      { char: 'l', color: GOOGLE_COLORS.green },
      { char: 'e', color: GOOGLE_COLORS.red },
    ];

    ctx.save();
    ctx.font = '700 148px "Plus Jakarta Sans", sans-serif';
    ctx.textBaseline = 'alphabetic';
    const widths = letters.map((l) => ctx.measureText(l.char).width);
    const tracking = -3;
    const totalW = widths.reduce((a, b) => a + b, 0) + tracking * (letters.length - 1);
    let cursorX = STAGE_W / 2 - totalW / 2;
    const baseY = STAGE_H / 2 - 10;

    letters.forEach((l, i) => {
      const lp = easeOutExpo(invLerp(0.45 + i * 0.12, 1.8 + i * 0.12, local));
      ctx.save();
      ctx.beginPath();
      ctx.rect(cursorX - 20, baseY - 170, widths[i] + 40, 210);
      ctx.clip();
      ctx.globalAlpha = clamp(lp * 1.4);
      ctx.fillStyle = l.color;
      ctx.fillText(l.char, cursorX, baseY + (1 - lp) * 110);
      ctx.restore();
      cursorX += widths[i] + tracking;
    });
    ctx.restore();

    const lineW = 380 * easeOutExpo(invLerp(1.6, 3.0, local));
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect((STAGE_W - lineW) / 2, STAGE_H / 2 + 46, lineW, 1);

    this.drawMaskedText(
      ctx,
      'Thirty years. One connected journey.',
      STAGE_W / 2,
      STAGE_H / 2 + 122,
      '300 52px "Fraunces", serif',
      '#F5F5F7',
      invLerp(1.8, 3.2, local),
      'center',
      74
    );

    ctx.save();
    ctx.globalAlpha = easeOutCubic(invLerp(2.4, 3.8, local)) * 0.68;
    ctx.font = '500 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#D1D5DB';
    ctx.fillText('1996 — 2026   ·   STILL JUST GETTING STARTED', STAGE_W / 2, STAGE_H / 2 + 186);
    ctx.restore();
  }
}
