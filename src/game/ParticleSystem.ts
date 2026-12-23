import { WORLD_2D, type FloatingPopup } from './types';

export type ParticleShape =
  | 'rect'
  | 'circle'
  | 'shard'
  | 'glass_shard'
  | 'splinter'
  | 'ember'
  | 'dust'
  | 'feather'
  | 'bubble'
  | 'star';

export type TrailStyle = 'dot' | 'dash' | 'bubble' | 'spark' | 'smoke' | 'feather' | 'ring';

export interface Particle2D {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: ParticleShape;
  gravity: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
  lineWidth?: number;
  scaleY?: number;
  fillColor?: string;
  growSpeed?: number;
}

export interface SpeedStreak {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
}

export interface TrailDot {
  x: number;
  y: number;
  r: number;
  color?: string;
  style?: TrailStyle;
  angle?: number;
  alpha?: number;
}

export type WorldPopup = FloatingPopup & { wx: number; wy: number; age: number };

const MAX_PARTICLES = 280;
const MIN_PARTICLES = 60;
const MAX_STREAKS = 48;
const MAX_RINGS = 32;
const MAX_PARTICLE_POOL = 280;
const MAX_RING_POOL = 32;
const MAX_STREAK_POOL = 48;

export interface ParticlePoolStats {
  activeParticles: number;
  pooledParticles: number;
  activeRings: number;
  pooledRings: number;
  activeStreaks: number;
  pooledStreaks: number;
  effectiveMaxParticles: number;
  reusedCount: number;
  allocatedCount: number;
}

export class ParticleSystem {
  public readonly particles: Particle2D[] = [];
  public readonly rings: ShockwaveRing[] = [];
  public readonly streaks: SpeedStreak[] = [];
  public readonly trailDots: TrailDot[] = [];
  public readonly popups: WorldPopup[] = [];

  private readonly particlePool: Particle2D[] = [];
  private readonly ringPool: ShockwaveRing[] = [];
  private readonly streakPool: SpeedStreak[] = [];

  private nextPopupId = 1;
  private maxParticles = MAX_PARTICLES;
  private adaptiveFactor = 1.0;
  private reusedCount = 0;
  private allocatedCount = 0;

  public setMaxParticles(limit: number): void {
    this.maxParticles = Math.max(MIN_PARTICLES, Math.min(MAX_PARTICLES, Math.round(limit)));
    this.trimToBudget();
  }

  public getMaxParticles(): number {
    return this.maxParticles;
  }

  public setAdaptiveFactor(factor: number): void {
    const clamped = Math.max(0.45, Math.min(1, Number.isFinite(factor) ? factor : 1));
    this.adaptiveFactor = clamped;
    this.trimToBudget();
  }

  public getAdaptiveFactor(): number {
    return this.adaptiveFactor;
  }

  public getEffectiveMaxParticles(): number {
    return Math.max(MIN_PARTICLES, Math.round(this.maxParticles * this.adaptiveFactor));
  }

  public getPoolStats(): ParticlePoolStats {
    return {
      activeParticles: this.particles.length,
      pooledParticles: this.particlePool.length,
      activeRings: this.rings.length,
      pooledRings: this.ringPool.length,
      activeStreaks: this.streaks.length,
      pooledStreaks: this.streakPool.length,
      effectiveMaxParticles: this.getEffectiveMaxParticles(),
      reusedCount: this.reusedCount,
      allocatedCount: this.allocatedCount,
    };
  }

  private trimToBudget(): void {
    const cap = this.getEffectiveMaxParticles();
    while (this.particles.length > cap) {
      const removed = this.particles.pop();
      if (removed) this.recycleParticle(removed);
    }
  }

  private acquireParticle(): Particle2D {
    const pooled = this.particlePool.pop();
    if (pooled) {
      this.reusedCount++;
      return pooled;
    }
    this.allocatedCount++;
    return {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 6,
      rot: 0,
      vRot: 0,
      color: '#ffffff',
      alpha: 1,
      life: 0,
      maxLife: 1,
      shape: 'circle',
      gravity: 0.2,
    };
  }

  private recycleParticle(p: Particle2D): void {
    if (this.particlePool.length < MAX_PARTICLE_POOL) {
      this.particlePool.push(p);
    }
  }

  private acquireRing(): ShockwaveRing {
    const pooled = this.ringPool.pop();
    if (pooled) {
      this.reusedCount++;
      return pooled;
    }
    this.allocatedCount++;
    return {
      x: 0,
      y: 0,
      radius: 0,
      maxRadius: 50,
      alpha: 1,
      color: '#ffffff',
      lineWidth: 8,
      scaleY: 1,
      fillColor: undefined,
      growSpeed: 11,
    };
  }

  private recycleRing(r: ShockwaveRing): void {
    r.fillColor = undefined;
    if (this.ringPool.length < MAX_RING_POOL) {
      this.ringPool.push(r);
    }
  }

  private acquireStreak(): SpeedStreak {
    const pooled = this.streakPool.pop();
    if (pooled) {
      this.reusedCount++;
      return pooled;
    }
    this.allocatedCount++;
    return {
      x: 0,
      y: 0,
      angle: 0,
      length: 40,
      width: 3,
      color: '#ffffff',
      alpha: 1,
      life: 0,
      maxLife: 0.3,
      vx: 0,
      vy: 0,
    };
  }

  private recycleStreak(st: SpeedStreak): void {
    if (this.streakPool.length < MAX_STREAK_POOL) {
      this.streakPool.push(st);
    }
  }

  public clear(): void {
    while (this.particles.length > 0) {
      const p = this.particles.pop();
      if (p) this.recycleParticle(p);
    }
    while (this.rings.length > 0) {
      const r = this.rings.pop();
      if (r) this.recycleRing(r);
    }
    while (this.streaks.length > 0) {
      const st = this.streaks.pop();
      if (st) this.recycleStreak(st);
    }
    this.trailDots.length = 0;
    this.popups.length = 0;
  }

  public clearTrail(): void {
    this.trailDots.length = 0;
  }

  public spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    shape: ParticleShape,
    speed: number,
  ): void {
    const cap = this.getEffectiveMaxParticles();
    const available = cap - this.particles.length;
    const spawnCount = available < count ? Math.max(0, available) : count;
    for (let i = 0; i < spawnCount; i++) {
      const a =
        shape === 'dust'
          ? Math.PI + (Math.random() - 0.5) * 0.4 // spread sideways/up
          : Math.random() * Math.PI * 2;
      const vxDir =
        shape === 'dust' ? (Math.random() > 0.5 ? 1 : -1) * Math.abs(Math.cos(a)) : Math.cos(a);
      const sp = (0.35 + Math.random() * 0.9) * speed;
      const gravity =
        shape === 'ember' || shape === 'bubble'
          ? -0.045
          : shape === 'dust'
            ? -0.03
            : shape === 'feather'
              ? 0.055
              : shape === 'star'
                ? 0.08
                : shape === 'circle'
                  ? 0.14
                  : shape === 'splinter'
                    ? 0.31
                    : 0.28;
      const size =
        shape === 'dust'
          ? 9 + Math.random() * 10
          : shape === 'splinter'
            ? 8 + Math.random() * 9
            : shape === 'feather'
              ? 8 + Math.random() * 6
              : shape === 'bubble'
                ? 6 + Math.random() * 9
                : shape === 'star'
                  ? 6 + Math.random() * 5.5
                  : shape === 'ember'
                    ? 3.5 + Math.random() * 4.5
                    : shape === 'shard' || shape === 'glass_shard'
                      ? 5.5 + Math.random() * 8
                      : 5 + Math.random() * 8;
      const maxLife =
        shape === 'dust'
          ? 0.55 + Math.random() * 0.45
          : shape === 'feather'
            ? 0.85 + Math.random() * 0.55
            : shape === 'bubble'
              ? 0.7 + Math.random() * 0.55
              : shape === 'star'
                ? 0.45 + Math.random() * 0.35
                : shape === 'ember'
                  ? 0.45 + Math.random() * 0.45
                  : 0.65 + Math.random() * 0.6;

      const p = this.acquireParticle();
      p.x = x;
      p.y = y;
      p.vx = vxDir * sp;
      p.vy =
        shape === 'dust'
          ? -0.6 - Math.random() * 1.6
          : shape === 'bubble'
            ? -1.2 - Math.random() * 2.4 + Math.sin(a) * sp * 0.45
            : Math.sin(a) * sp - (shape === 'feather' ? 1.4 : 2.2);
      p.size = size;
      p.rot = Math.random() * Math.PI * 2;
      p.vRot =
        shape === 'dust' || shape === 'bubble'
          ? 0
          : shape === 'feather'
            ? (Math.random() - 0.5) * 0.14
            : (Math.random() - 0.5) * (shape === 'splinter' ? 0.42 : 0.3);
      p.color = color;
      p.alpha =
        shape === 'dust' ? 0.72 : shape === 'glass_shard' ? 0.78 : shape === 'bubble' ? 0.86 : 1;
      p.life = 0;
      p.maxLife = maxLife;
      p.shape = shape;
      p.gravity = gravity;
      this.particles.push(p);
    }
  }

  public spawnRing(
    x: number,
    y: number,
    radius: number,
    maxRadius: number,
    alpha: number,
    color: string,
    opts?: { lineWidth?: number; scaleY?: number; fillColor?: string; growSpeed?: number },
  ): void {
    if (this.rings.length >= MAX_RINGS) return;
    const r = this.acquireRing();
    r.x = x;
    r.y = y;
    r.radius = radius;
    r.maxRadius = maxRadius;
    r.alpha = alpha;
    r.color = color;
    r.lineWidth = opts?.lineWidth ?? 8;
    r.scaleY = opts?.scaleY ?? 1;
    r.fillColor = opts?.fillColor;
    r.growSpeed = opts?.growSpeed ?? 11;
    this.rings.push(r);
  }

  public spawnStreak(
    x: number,
    y: number,
    angle: number,
    color: string,
    count = 5,
    length = 46,
  ): void {
    const streakCap = Math.max(12, Math.round(MAX_STREAKS * this.adaptiveFactor));
    const available = streakCap - this.streaks.length;
    const spawnCount = available < count ? Math.max(0, available) : count;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const perpX = -sin;
    const perpY = cos;
    for (let i = 0; i < spawnCount; i++) {
      const spread = (i - (spawnCount - 1) * 0.5) * 14 + (Math.random() - 0.5) * 6;
      const lag = Math.random() * 24;
      const st = this.acquireStreak();
      st.x = x + perpX * spread - cos * lag;
      st.y = y + perpY * spread - sin * lag;
      st.angle = angle;
      st.length = length * (0.7 + Math.random() * 0.65);
      st.width = 2.5 + Math.random() * 2.5;
      st.color = color;
      st.alpha = 0.95;
      st.life = 0;
      st.maxLife = 0.28 + Math.random() * 0.16;
      st.vx = -cos * (1.2 + Math.random() * 1.6);
      st.vy = -sin * (1.2 + Math.random() * 1.6);
      this.streaks.push(st);
    }
  }

  public pushTrailDot(
    x: number,
    y: number,
    r: number,
    color?: string,
    style: TrailStyle = 'dot',
    angle = 0,
    alpha = 0.88,
  ): void {
    if (this.trailDots.length >= 56) {
      this.trailDots.shift();
    }
    this.trailDots.push({ x, y, r, color, style, angle, alpha });
  }

  public addPopup(
    wx: number,
    wy: number,
    text: string,
    color: string,
    scale: number,
    screenX: number,
    screenY: number,
  ): void {
    this.popups.push({
      id: this.nextPopupId++,
      text,
      color,
      scale,
      x: screenX,
      y: screenY,
      wx,
      wy,
      age: 0,
    });
  }

  public update(
    simDt: number,
    rawDt: number,
    worldToScreenX: (wx: number) => number,
    worldToScreenY: (wy: number) => number,
  ): void {
    // Particles (swap-and-pop removal + object pool recycle avoids GC churn)
    const simScale = simDt * 60;
    const particles = this.particles;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += simDt;
      if (p.life >= p.maxLife) {
        this.recycleParticle(p);
        const lastIdx = particles.length - 1;
        if (i !== lastIdx) particles[i] = particles[lastIdx];
        particles.pop();
        continue;
      }
      p.vy += p.gravity * simScale;
      p.x += p.vx * simScale;
      p.y += p.vy * simScale;
      p.rot += p.vRot * simScale;
      if (p.shape === 'dust') {
        p.vx *= 0.94;
        p.size += simDt * 18;
        p.alpha = 0.65 * (1 - p.life / p.maxLife);
      } else if (p.shape === 'feather') {
        p.vx *= 0.92;
        p.vx += Math.sin(p.life * 14 + p.rot) * 0.08 * simScale;
        p.alpha = Math.min(1, (1 - p.life / p.maxLife) * 1.2);
      } else if (p.shape === 'bubble') {
        p.vx *= 0.96;
        p.vx += Math.sin(p.life * 10 + p.size) * 0.06 * simScale;
        p.size += simDt * 5.5;
        p.alpha = 0.85 * (1 - p.life / p.maxLife);
      } else {
        p.alpha = 1 - p.life / p.maxLife;
      }
      if (
        p.y > WORLD_2D.GROUND_Y - 4 &&
        p.shape !== 'ember' &&
        p.shape !== 'dust' &&
        p.shape !== 'bubble'
      ) {
        p.y = WORLD_2D.GROUND_Y - 4;
        p.vy *= -0.35;
        p.vx *= 0.72;
      }
    }

    // Shockwave rings
    const rings = this.rings;
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      const ringLerp = Math.min(1, simDt * (r.growSpeed ?? 11));
      r.radius += (r.maxRadius - r.radius) * ringLerp;
      r.alpha -= simDt * (r.scaleY && r.scaleY < 1 ? 1.55 : 2.1);
      if (r.alpha <= 0) {
        this.recycleRing(r);
        const lastIdx = rings.length - 1;
        if (i !== lastIdx) rings[i] = rings[lastIdx];
        rings.pop();
      }
    }

    // Directional speed streaks
    const streaks = this.streaks;
    for (let i = streaks.length - 1; i >= 0; i--) {
      const st = streaks[i];
      st.life += simDt;
      if (st.life >= st.maxLife) {
        this.recycleStreak(st);
        const lastIdx = streaks.length - 1;
        if (i !== lastIdx) streaks[i] = streaks[lastIdx];
        streaks.pop();
        continue;
      }
      st.x += st.vx * simScale;
      st.y += st.vy * simScale;
      st.alpha = 1 - st.life / st.maxLife;
    }

    // Floating score popups tracking world positions
    const popups = this.popups;
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.age += rawDt;
      if (pop.age > 0.98) {
        popups.splice(i, 1);
      } else {
        pop.x = worldToScreenX(pop.wx);
        pop.y = worldToScreenY(pop.wy);
      }
    }
  }

  public renderTrail(ctx: CanvasRenderingContext2D): void {
    const len = this.trailDots.length;
    for (let i = 0; i < len; i++) {
      const dot = this.trailDots[i];
      const fade = (0.35 + 0.65 * ((i + 1) / Math.max(1, len))) * (dot.alpha ?? 1);
      const style = dot.style ?? 'dot';
      ctx.save();
      ctx.globalAlpha = Math.max(0.18, Math.min(1, fade));

      if (style === 'dash') {
        ctx.translate(dot.x, dot.y);
        ctx.rotate(dot.angle ?? 0);
        ctx.fillStyle = dot.color ?? 'rgba(253,224,71,0.92)';
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-dot.r * 2.1, -dot.r * 0.48, dot.r * 4.2, dot.r * 0.96, dot.r * 0.5);
        ctx.fill();
        ctx.stroke();
      } else if (style === 'bubble') {
        ctx.fillStyle = dot.color ?? 'rgba(251,207,232,0.42)';
        ctx.strokeStyle = 'rgba(255,255,255,0.88)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.r * 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(
          dot.x - dot.r * 0.42,
          dot.y - dot.r * 0.42,
          Math.max(1.2, dot.r * 0.34),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      } else if (style === 'spark') {
        ctx.translate(dot.x, dot.y);
        ctx.rotate((dot.angle ?? 0) + i * 0.6);
        const s = dot.r * 1.35;
        ctx.fillStyle = dot.color ?? 'rgba(224,242,254,0.95)';
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.32, -s * 0.32);
        ctx.lineTo(s, 0);
        ctx.lineTo(s * 0.32, s * 0.32);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.32, s * 0.32);
        ctx.lineTo(-s, 0);
        ctx.lineTo(-s * 0.32, -s * 0.32);
        ctx.closePath();
        ctx.fill();
      } else if (style === 'feather') {
        ctx.translate(dot.x, dot.y);
        ctx.rotate((dot.angle ?? 0) + Math.sin(i * 1.7) * 0.5);
        ctx.fillStyle = dot.color ?? 'rgba(255,255,255,0.88)';
        ctx.strokeStyle = 'rgba(15,23,42,0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, dot.r * 1.55, dot.r * 0.68, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (style === 'ring') {
        ctx.strokeStyle = dot.color ?? 'rgba(252,165,165,0.8)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.r * 1.45, 0, Math.PI * 2);
        ctx.stroke();
      } else if (style === 'smoke') {
        ctx.fillStyle = dot.color ?? 'rgba(100,116,139,0.58)';
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.r * 1.35, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = dot.color ?? 'rgba(255,255,255,0.78)';
        ctx.strokeStyle = 'rgba(15,23,42,0.16)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  public renderRings(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.alpha);
      ctx.translate(r.x, r.y);
      const sy = r.scaleY ?? 1;
      if (sy !== 1) ctx.scale(1, sy);
      if (r.fillColor) {
        ctx.fillStyle = r.fillColor;
        ctx.beginPath();
        ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(2, (r.lineWidth ?? 8) * Math.max(0.25, r.alpha));
      ctx.beginPath();
      ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Directional speed streaks
    for (let i = 0; i < this.streaks.length; i++) {
      const st = this.streaks[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, st.alpha);
      ctx.translate(st.x, st.y);
      ctx.rotate(st.angle);
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-st.length, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  public renderParticles(ctx: CanvasRenderingContext2D): void {
    const particles = this.particles;
    if (particles.length === 0) return;

    let lastColor = '';
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const a = p.alpha > 0 ? p.alpha : 0;
      ctx.globalAlpha = a;
      if (p.color !== lastColor) {
        ctx.fillStyle = p.color;
        lastColor = p.color;
      }
      if (p.shape === 'circle' || p.shape === 'dust' || p.shape === 'ember') {
        ctx.beginPath();
        ctx.arc(
          p.x,
          p.y,
          p.shape === 'ember' ? p.size * 0.55 : p.shape === 'dust' ? p.size * 0.9 : p.size * 0.65,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      } else if (p.shape === 'bubble') {
        ctx.save();
        ctx.fillStyle = p.color;
        ctx.globalAlpha = a * 0.45;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = a * 0.95;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(
          p.x - p.size * 0.28,
          p.y - p.size * 0.28,
          Math.max(1.2, p.size * 0.2),
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.restore();
        lastColor = '';
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.shape === 'shard') {
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.6, p.size * 0.7);
          ctx.lineTo(-p.size * 0.6, p.size * 0.4);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 'glass_shard') {
          ctx.globalAlpha = a * 0.52;
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 1.05);
          ctx.lineTo(p.size * 0.62, p.size * 0.55);
          ctx.lineTo(-p.size * 0.52, p.size * 0.78);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = a * 0.92;
          ctx.strokeStyle = 'rgba(255,255,255,0.92)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          lastColor = '';
        } else if (p.shape === 'splinter') {
          ctx.fillRect(-p.size * 0.95, -p.size * 0.16, p.size * 1.9, p.size * 0.32);
        } else if (p.shape === 'feather') {
          ctx.beginPath();
          ctx.moveTo(-p.size, 0);
          ctx.quadraticCurveTo(0, -p.size * 0.68, p.size, 0);
          ctx.quadraticCurveTo(0, p.size * 0.68, -p.size, 0);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 'star') {
          const s = p.size;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.lineTo(s * 0.3, -s * 0.3);
          ctx.lineTo(s, 0);
          ctx.lineTo(s * 0.3, s * 0.3);
          ctx.lineTo(0, s);
          ctx.lineTo(-s * 0.3, s * 0.3);
          ctx.lineTo(-s, 0);
          ctx.lineTo(-s * 0.3, -s * 0.3);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
        }
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  public popupsEqual(prev: FloatingPopup[]): boolean {
    if (prev.length !== this.popups.length) return false;
    for (let i = 0; i < prev.length; i++) {
      const a = prev[i];
      const b = this.popups[i];
      if (
        a.id !== b.id ||
        Math.round(a.x) !== Math.round(b.x) ||
        Math.round(a.y) !== Math.round(b.y)
      ) {
        return false;
      }
    }
    return true;
  }

  public snapshotPopups(): FloatingPopup[] {
    return this.popups.map((p) => ({
      id: p.id,
      text: p.text,
      x: Math.round(p.x),
      y: Math.round(p.y),
      color: p.color,
      scale: p.scale,
    }));
  }
}
