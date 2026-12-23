import type { ActiveBirdEntity, BlockEntity, PigEntity } from './CollisionSystem';
import type { ParticleSystem } from './ParticleSystem';
import type { GraphicsQuality } from './settings';
import {
  drawBird2D,
  drawBlock2D,
  drawObstacle2D,
  drawPig2D,
  drawSkyBackdrop,
  drawSlingshotBack,
  drawSlingshotFront,
  drawTerrainPlatform2D,
  drawWindStreaks,
  drawWorldScenery,
} from './renderer2d';
import {
  BIRD_META,
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type GamePhase,
  type ObstacleDef,
  type PlatformDef,
  type PredictedTarget,
  type ThemeId,
} from './types';

export interface SceneRenderInput {
  dpr: number;
  viewW: number;
  viewH: number;
  camX: number;
  camY: number;
  camZoom: number;
  shake: number;
  elapsed: number;
  phase: GamePhase;
  theme: ThemeId;
  platforms: Array<PlatformDef & { detached?: boolean }>;
  obstacles?: Array<ObstacleDef & { bounceTimer?: number }>;
  windX?: number;
  blocks: BlockEntity[];
  pigs: PigEntity[];
  birdsQueue: BirdType[];
  loadedBirdType: BirdType | null;
  activeBird: ActiveBirdEntity | null;
  extraBirds: ActiveBirdEntity[];
  isAiming: boolean;
  aimSource: 'none' | 'mouse' | 'hand';
  pouchX: number;
  pouchY: number;
  launchVx: number;
  launchVy: number;
  powerPct: number;
  lastShotTrail: Array<{ x: number; y: number }>;
  precisionAim?: boolean;
  slingRecoil?: number;
  graphicsQuality?: GraphicsQuality;
  highContrastAim?: boolean;
}

/**
 * Coordinates Canvas 2D scene composition, trajectory prediction, and impact reticles
 * on top of the low-level drawing primitives in `renderer2d.ts`.
 */
export class Renderer2D {
  public detectTrajectoryHit(
    x: number,
    y: number,
    birdRadius: number,
    pigs: PigEntity[],
    blocks: BlockEntity[],
    platforms: PlatformDef[],
    obstacles: ObstacleDef[] = [],
  ): PredictedTarget | null {
    // 1. Living pigs (circle vs circle)
    for (let i = 0; i < pigs.length; i++) {
      const pig = pigs[i];
      if (pig.destroyed) continue;
      const pr = PIG_STATS[pig.type].radius + birdRadius * 0.72;
      const dx = x - pig.body.position.x;
      const dy = y - pig.body.position.y;
      if (dx * dx + dy * dy <= pr * pr) return 'pig';
    }

    // 2. Undestroyed blocks (rotated local-box check with forgiving bird radius pad)
    const pad = birdRadius * 0.65;
    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
      if (blk.destroyed) continue;
      const dx = x - blk.body.position.x;
      const dy = y - blk.body.position.y;
      const cos = Math.cos(-blk.body.angle);
      const sin = Math.sin(-blk.body.angle);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      if (Math.abs(lx) <= blk.w * 0.5 + pad && Math.abs(ly) <= blk.h * 0.5 + pad) {
        return blk.material;
      }
    }

    // 3. Special environmental obstacles
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      if (ob.kind === 'bumper') {
        const r = (ob.r ?? 24) + birdRadius * 0.65;
        const dx = x - ob.x;
        const dy = y - ob.y;
        if (dx * dx + dy * dy <= r * r) return 'obstacle';
      } else {
        const hw = (ob.w ?? 24) * 0.5 + pad;
        const hh = (ob.h ?? 150) * 0.5 + pad;
        if (Math.abs(x - ob.x) <= hw && Math.abs(y - ob.y) <= hh) return 'obstacle';
      }
    }

    // 4. Static floating islands, terraces, moving lifts, & suspended platforms
    for (let i = 0; i < platforms.length; i++) {
      const pl = platforms[i];
      if (
        x >= pl.x - pl.w * 0.5 - pad &&
        x <= pl.x + pl.w * 0.5 + pad &&
        y >= pl.topY - pad &&
        y <= pl.topY + pl.h + pad
      ) {
        return 'ground';
      }
    }

    if (y >= WORLD_2D.GROUND_Y - Math.max(10, birdRadius * 0.7)) {
      return 'ground';
    }
    return null;
  }

  public drawTrajectory(ctx: CanvasRenderingContext2D, input: SceneRenderInput): PredictedTarget {
    // Subtle previous-shot ghost arc so players can dial in their next shot (skipped on low quality)
    if (
      input.graphicsQuality !== 'low' &&
      input.phase === 'aiming' &&
      input.lastShotTrail.length > 1
    ) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 8]);
      ctx.beginPath();
      ctx.moveTo(input.lastShotTrail[0].x, input.lastShotTrail[0].y);
      for (let i = 1; i < input.lastShotTrail.length; i++) {
        ctx.lineTo(input.lastShotTrail[i].x, input.lastShotTrail[i].y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const last = input.lastShotTrail[input.lastShotTrail.length - 1];
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(last.x, last.y, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const pull = Math.hypot(WORLD_2D.SLING_X - input.pouchX, WORLD_2D.POUCH_Y - input.pouchY);
    if (!input.isAiming || pull < WORLD_2D.MIN_PULL) {
      return 'none';
    }

    // Exact discrete Matter.js step prediction so dots match real flight!
    let x = input.pouchX;
    let y = input.pouchY;
    let vx = input.launchVx;
    let vy = input.launchVy;
    const gStep = WORLD_2D.GRAVITY_SCALE * WORLD_2D.STEP_MS * WORLD_2D.STEP_MS;
    const windStep = (input.windX ?? 0) * 0.35 * WORLD_2D.STEP_MS * WORLD_2D.STEP_MS;
    const drag = 1 - WORLD_2D.AIR_DRAG;
    const birdRadius = input.loadedBirdType ? BIRD_META[input.loadedBirdType].radius : 20;

    const birdType = input.loadedBirdType ?? 'red';
    const powerRatio = Math.min(1, pull / WORLD_2D.MAX_PULL);
    const hue = Math.round(115 - powerRatio * 95);
    const precision = Boolean(input.precisionAim);
    const maxSteps = precision ? 168 : 112;
    const dotEvery = precision ? 3 : 4;

    // First pass: simulate exact Matter.js trajectory (+ wind drift) so dots dynamically recolor!
    const arcPts: Array<{ x: number; y: number; step: number; vx: number; vy: number }> = [];
    let impactX: number | null = null;
    let impactY: number | null = null;
    let impactKind: PredictedTarget = 'none';
    let postImpactDots = 0;

    for (let step = 1; step <= maxSteps; step++) {
      vx = vx * drag + windStep;
      vy = vy * drag + gStep;
      x += vx;
      y += vy;

      if (impactKind === 'none') {
        const hit = this.detectTrajectoryHit(
          x,
          y,
          birdRadius,
          input.pigs,
          input.blocks,
          input.platforms,
          input.obstacles ?? [],
        );
        if (hit !== null) {
          impactKind = hit;
          impactX = x;
          impactY = hit === 'ground' ? WORLD_2D.GROUND_Y : y;
          arcPts.push({ x, y, step, vx, vy });
          if (hit === 'ground') break;
        } else {
          arcPts.push({ x, y, step, vx, vy });
        }
      } else {
        if (step % dotEvery === 0) {
          postImpactDots++;
          if (postImpactDots > 4) break;
        }
        arcPts.push({ x, y, step, vx, vy });
      }
    }

    const targetColor =
      impactKind === 'pig'
        ? '#4ade80'
        : impactKind === 'tnt' || impactKind === 'barrel'
          ? '#fb923c'
          : impactKind === 'obstacle'
            ? '#f472b6'
            : impactKind === 'glass'
              ? '#38bdf8'
              : impactKind === 'stone'
                ? '#e2e8f0'
                : impactKind === 'wood'
                  ? '#fbbf24'
                  : null;

    // Pull-strength arc around slingshot + optional fine precision compass
    ctx.save();
    const arcRadius = input.aimSource === 'hand' ? 68 : precision ? 64 : 56;
    const startA = Math.PI * 0.65;
    const spanA = Math.PI * 0.8;
    if (input.aimSource === 'hand') {
      ctx.strokeStyle = targetColor ?? `hsla(${hue}, 95%, 62%, 0.45)`;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(input.pouchX, input.pouchY);
      ctx.lineTo(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.36)';
    ctx.lineWidth = input.aimSource === 'hand' ? 8 : 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y, arcRadius, startA, startA + spanA);
    ctx.stroke();

    ctx.strokeStyle = targetColor ?? BIRD_META[birdType].accent;
    ctx.lineWidth = input.aimSource === 'hand' ? 5 : 4;
    ctx.beginPath();
    ctx.arc(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y, arcRadius, startA, startA + powerRatio * spanA);
    ctx.stroke();

    // Calibration ticks (finer ticks in Precision Mode)
    ctx.strokeStyle = precision ? 'rgba(56, 189, 248, 0.72)' : 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = precision ? 1.4 : 1.6;
    const tickCount = precision ? 8 : 2;
    for (let t = 1; t <= tickCount; t++) {
      const frac = precision ? t / (tickCount + 1) : t === 1 ? 0.33 : 0.66;
      const ta = startA + frac * spanA;
      ctx.beginPath();
      ctx.moveTo(
        WORLD_2D.SLING_X + Math.cos(ta) * (arcRadius - 5),
        WORLD_2D.POUCH_Y + Math.sin(ta) * (arcRadius - 5),
      );
      ctx.lineTo(
        WORLD_2D.SLING_X + Math.cos(ta) * (arcRadius + 5),
        WORLD_2D.POUCH_Y + Math.sin(ta) * (arcRadius + 5),
      );
      ctx.stroke();
    }

    if (precision) {
      // Fine aim-axis crosshair through slingshot anchor
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y, arcRadius + 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // Character-specific ability trajectory adjustment / ghost preview cue
    if (arcPts.length >= 16) {
      const midPt = arcPts[Math.min(arcPts.length - 1, Math.floor(arcPts.length * 0.56))];
      const moveA = Math.atan2(midPt.vy, Math.max(0.1, midPt.vx));
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = BIRD_META[birdType].accent;
      ctx.globalAlpha = 0.58;
      if (birdType === 'blues') {
        for (const offsetA of [-0.24, 0.24]) {
          ctx.beginPath();
          ctx.moveTo(midPt.x, midPt.y);
          ctx.lineTo(midPt.x + Math.cos(moveA + offsetA) * 92, midPt.y + Math.sin(moveA + offsetA) * 92);
          ctx.stroke();
        }
      } else if (birdType === 'chuck') {
        ctx.beginPath();
        ctx.moveTo(midPt.x, midPt.y);
        ctx.lineTo(midPt.x + Math.cos(moveA) * 145, midPt.y + Math.sin(moveA) * 60);
        ctx.stroke();
      } else if (birdType === 'matilda') {
        ctx.beginPath();
        ctx.moveTo(midPt.x, midPt.y);
        ctx.lineTo(midPt.x + 10, Math.min(WORLD_2D.GROUND_Y, midPt.y + 150));
        ctx.stroke();
      } else if (birdType === 'terence' || birdType === 'silver') {
        ctx.beginPath();
        if (birdType === 'silver') {
          ctx.arc(midPt.x + 16, midPt.y - 16, 18, Math.PI * 0.85, -Math.PI * 0.1, true);
        } else {
          ctx.moveTo(midPt.x, midPt.y);
        }
        ctx.lineTo(midPt.x + 16, Math.min(WORLD_2D.GROUND_Y, midPt.y + 145));
        ctx.stroke();
      } else if (birdType === 'hal') {
        ctx.beginPath();
        ctx.arc(midPt.x - 16, midPt.y - 18, 34, 0.2, Math.PI * 1.15);
        ctx.stroke();
      } else if (birdType === 'red') {
        ctx.beginPath();
        ctx.arc(midPt.x, midPt.y, 44, -0.7, 0.7);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Second pass: draw dynamic target-colored trajectory dots
    let passedImpact = false;
    for (let i = 0; i < arcPts.length; i++) {
      const pt = arcPts[i];
      if (impactX !== null && pt.x === impactX && pt.y === impactY) passedImpact = true;
      if (pt.step % dotEvery !== 0) continue;

      if (passedImpact) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const idx = pt.step / dotEvery;
        const alpha = Math.max(0.32, 0.96 - idx * 0.018);
        const highContrast = Boolean(input.highContrastAim);
        const r = Math.max(
          precision ? 3.2 : highContrast ? 5 : 4,
          (input.aimSource === 'hand' ? 8.2 : precision ? 5.6 : highContrast ? 8.4 : 7.2) -
            idx * 0.09,
        );
        ctx.fillStyle = highContrast
          ? targetColor ?? '#fde047'
          : targetColor ?? `hsla(${hue}, 95%, 65%, ${alpha})`;
        ctx.globalAlpha = highContrast ? 1 : alpha;
        ctx.strokeStyle = highContrast ? '#020617' : `rgba(15, 23, 42, ${alpha * 0.65})`;
        ctx.lineWidth = highContrast ? 2.6 : precision ? 1.2 : 1.6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // Color-coded predicted impact reticle + ability blast/lift preview ring
    if (impactX !== null && impactY !== null) {
      const pulse = 1 + Math.sin(input.elapsed * 9) * 0.16;
      ctx.save();
      ctx.translate(impactX, impactY);

      if (birdType === 'bomb' || birdType === 'bubbles' || birdType === 'stella' || impactKind === 'tnt') {
        const previewR = birdType === 'bomb' ? 115 : birdType === 'stella' ? 92 : birdType === 'bubbles' ? 84 : 96;
        const previewCol =
          birdType === 'stella'
            ? 'rgba(244, 114, 182, 0.45)'
            : birdType === 'bubbles'
              ? 'rgba(251, 146, 60, 0.45)'
              : 'rgba(251, 146, 60, 0.48)';
        ctx.save();
        ctx.strokeStyle = previewCol;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, previewR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      if (impactKind === 'ground') {
        ctx.scale(pulse, pulse * 0.35);
        ctx.strokeStyle = `hsl(${hue}, 95%, 62%)`;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const c = targetColor ?? '#fbbf24';
        ctx.strokeStyle = c;
        ctx.lineWidth = impactKind === 'tnt' || impactKind === 'pig' ? 3.6 : 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, (precision ? 15 : 18) * pulse, 0, Math.PI * 2);
        ctx.stroke();

        // Crisp crosshair ticks for direct target hits
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-25, 0);
        ctx.lineTo(-10, 0);
        ctx.moveTo(10, 0);
        ctx.lineTo(25, 0);
        ctx.moveTo(0, -25);
        ctx.lineTo(0, -10);
        ctx.moveTo(0, 10);
        ctx.lineTo(0, 25);
        ctx.stroke();

        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();

        // Matchup effectiveness micro-callout above predicted impact
        const badge =
          impactKind === 'tnt' || impactKind === 'barrel'
            ? 'BOOM!'
            : impactKind === 'pig'
              ? 'HIT!'
              : impactKind === 'obstacle'
                ? 'BANK!'
                : birdType === 'blues' && impactKind === 'glass'
                  ? 'STRONG!'
                  : birdType === 'chuck' && impactKind === 'wood'
                    ? 'SLICE!'
                    : birdType === 'terence' && impactKind === 'stone'
                      ? 'CRUSH!'
                      : null;
        if (badge) {
          ctx.font = 'bold 12px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.beginPath();
          ctx.roundRect(-28, -46, 56, 18, 6);
          ctx.fill();
          ctx.fillStyle = c;
          ctx.fillText(badge, 0, -33);
        }
      }
      ctx.restore();
    }

    return impactKind;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    input: SceneRenderInput,
    particles: ParticleSystem,
  ): PredictedTarget {
    ctx.setTransform(input.dpr, 0, 0, input.dpr, 0, 0);

    drawSkyBackdrop(ctx, input.viewW, input.viewH, input.theme, input.elapsed, input.camX);

    const sx = input.shake > 0 ? Math.sin(input.elapsed * 62) * input.shake : 0;
    const sy = input.shake > 0 ? Math.cos(input.elapsed * 71) * input.shake * 0.7 : 0;

    ctx.save();
    ctx.translate(input.viewW * 0.5 + sx, input.viewH * 0.5 + sy);
    ctx.scale(input.camZoom, input.camZoom);
    ctx.translate(-input.camX, -input.camY);

    drawWorldScenery(ctx, input.theme, input.elapsed, input.camX);
    if (input.windX && input.graphicsQuality !== 'low') {
      drawWindStreaks(ctx, input.windX, input.elapsed);
    }

    // Floating islands, terraces, moving lifts, & suspended platforms
    for (let i = 0; i < input.platforms.length; i++) {
      const pl = input.platforms[i];
      ctx.save();
      ctx.translate(pl.x, pl.topY + pl.h / 2);
      drawTerrainPlatform2D(ctx, pl.w, pl.h, pl.kind, input.theme, {
        detached: pl.detached,
        anchorY: pl.anchorY,
        topY: pl.topY,
        time: input.elapsed,
        motionAxis: pl.motion?.axis,
      });
      ctx.restore();
    }

    // Environmental obstacles (bouncy bumpers & iron deflector pillars)
    if (input.obstacles) {
      for (let i = 0; i < input.obstacles.length; i++) {
        const ob = input.obstacles[i];
        ctx.save();
        ctx.translate(ob.x, ob.y);
        drawObstacle2D(ctx, ob.kind, {
          r: ob.r,
          w: ob.w,
          h: ob.h,
          bounceTimer: ob.bounceTimer,
        });
        ctx.restore();
      }
    }

    const isVictory = input.phase === 'victory';

    // Queued birds waiting behind the slingshot with character-specific idle animations
    for (let i = 0; i < input.birdsQueue.length; i++) {
      const bt = input.birdsQueue[i];
      const r = BIRD_META[bt].radius;
      const bx = WORLD_2D.SLING_X - 78 - i * 52;
      const t = input.elapsed + i * 0.9;
      let hop = 0;
      let squash = 0;
      let tilt = 0;

      if (isVictory) {
        const cheer = Math.abs(Math.sin(t * 7.5));
        hop = cheer * 22;
        squash = cheer < 0.14 ? 0.18 : -cheer * 0.12;
        tilt = Math.sin(t * 7.5) * 0.16;
      } else if (bt === 'chuck') {
        const burst = Math.pow(Math.abs(Math.sin(t * 6.4)), 0.7);
        hop = burst * 14;
        squash = burst < 0.18 ? 0.18 : -burst * 0.1;
        tilt = Math.sin(t * 14) * 0.08;
      } else if (bt === 'terence') {
        const thump = Math.max(0, Math.sin(t * 2.1));
        hop = thump > 0.7 ? (thump - 0.7) * 14 : 0;
        squash = thump < 0.25 ? 0.08 : -0.02;
      } else if (bt === 'stella') {
        hop = 6 + Math.sin(t * 3.8) * 6;
        tilt = Math.sin(t * 2.9) * 0.12;
      } else if (bt === 'bomb') {
        hop = Math.max(0, Math.sin(t * 2.2)) * 4;
        tilt = Math.sin(t * 1.8) * 0.07;
      } else if (bt === 'blues') {
        const bounce = Math.abs(Math.sin(t * 5.8));
        hop = bounce * 15;
        squash = bounce < 0.16 ? 0.16 : -bounce * 0.1;
      } else if (bt === 'matilda') {
        hop = Math.abs(Math.sin(t * 2.5)) * 5;
        squash = Math.sin(t * 2.5) * 0.06;
      } else if (bt === 'hal') {
        hop = Math.abs(Math.sin(t * 3.6)) * 10;
        tilt = Math.sin(t * 3.6) * 0.14;
      } else if (bt === 'bubbles') {
        const puff = Math.abs(Math.sin(t * 4.9));
        hop = puff * 11;
        squash = Math.sin(t * 4.9) * 0.12;
      } else if (bt === 'silver') {
        const spring = Math.pow(Math.abs(Math.sin(t * 4.5)), 0.85);
        hop = spring * 12;
        tilt = Math.sin(t * 4.5) * 0.09;
      } else {
        // Red: determined rhythmic leader hop
        const hopPhase = Math.abs(Math.sin(t * 3.4));
        hop = hopPhase * 10;
        squash = hopPhase < 0.16 ? 0.14 : -hopPhase * 0.08;
      }

      ctx.save();
      ctx.translate(bx, WORLD_2D.GROUND_Y - r - hop);
      ctx.fillStyle = 'rgba(15,23,42,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, r + hop + 2, r * (0.72 - hop * 0.01), 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(tilt);
      ctx.scale(1 + squash, 1 - squash);
      drawBird2D(ctx, bt, input.elapsed + i * 0.7, {
        expression: isVictory ? 'victory' : 'idle',
      });
      ctx.restore();
    }

    const predictedTarget = this.drawTrajectory(ctx, input);
    const pullRatio = input.isAiming ? Math.min(1, input.powerPct / 100) : 0;
    const recoil = !input.isAiming && (input.slingRecoil ?? 0) > 0 ? (input.slingRecoil ?? 0) : 0;
    const bandPouchX =
      input.pouchX + (recoil > 0 ? Math.sin(recoil * Math.PI * 5) * 18 * recoil : 0);
    const bandPouchY =
      input.pouchY + (recoil > 0 ? Math.cos(recoil * Math.PI * 4) * 5 * recoil : 0);

    drawSlingshotBack(ctx, bandPouchX, bandPouchY, pullRatio);

    if (input.loadedBirdType) {
      ctx.save();
      const loadedIdleBob =
        !input.isAiming && !isVictory ? Math.sin(input.elapsed * 4.2) * 2.5 : isVictory ? -Math.abs(Math.sin(input.elapsed * 7)) * 12 : 0;
      ctx.translate(input.pouchX, input.pouchY + loadedIdleBob);
      const aimPower = input.isAiming ? input.powerPct / 100 : 0;
      if (input.isAiming) {
        const aimAngle = Math.atan2(input.launchVy, Math.max(0.1, input.launchVx));
        ctx.rotate(aimAngle * 0.55);
      } else if (isVictory) {
        ctx.rotate(Math.sin(input.elapsed * 7) * 0.14);
      }
      drawBird2D(ctx, input.loadedBirdType, input.elapsed, {
        aimPower,
        expression: isVictory ? 'victory' : input.isAiming ? 'aiming' : 'idle',
      });
      ctx.restore();
    }

    drawSlingshotFront(ctx, bandPouchX, bandPouchY, pullRatio);

    for (let i = 0; i < input.blocks.length; i++) {
      const blk = input.blocks[i];
      if (blk.destroyed) continue;
      ctx.save();
      ctx.translate(blk.body.position.x, blk.body.position.y);
      ctx.rotate(blk.body.angle);
      drawBlock2D(
        ctx,
        blk.w,
        blk.h,
        blk.material,
        blk.damageStage,
        blk.flashTimer,
        input.elapsed,
        blk.shape ?? 'rect',
      );
      ctx.restore();
    }

    const pigsScared =
      input.phase === 'launched' ||
      (input.phase === 'aiming' && input.isAiming && input.powerPct > 45);
    for (let i = 0; i < input.pigs.length; i++) {
      const pig = input.pigs[i];
      if (pig.destroyed) continue;
      ctx.save();
      ctx.translate(pig.body.position.x, pig.body.position.y);
      ctx.rotate(pig.body.angle);
      drawPig2D(
        ctx,
        pig.type,
        pig.blinkDuration > 0,
        pig.hp / pig.maxHp,
        input.elapsed,
        pigsScared,
        pig.flashTimer,
        pig.id * 1.1,
      );
      ctx.restore();
    }

    particles.renderTrail(ctx);

    if (input.activeBird && input.activeBird.visible) {
      const ab = input.activeBird;
      ctx.save();
      ctx.translate(ab.body.position.x, ab.body.position.y);
      const flightAngle =
        ab.autoBoomTimer < 0 && ab.body.speed > 2.5
          ? Math.atan2(ab.body.velocity.y, ab.body.velocity.x)
          : ab.body.angle;
      ctx.rotate(flightAngle);
      const expr = isVictory
        ? 'victory'
        : (ab.impactTimer ?? 0) > 0
          ? 'hurt'
          : (ab.abilityAnimTimer ?? 0) > 0
            ? 'ability'
            : 'flying';
      drawBird2D(ctx, ab.type, input.elapsed, {
        flying: true,
        abilityReady: !ab.abilityUsed,
        abilityUsed: ab.abilityUsed,
        fuseUrgent: ab.type === 'bomb' && ab.autoBoomTimer > 0 && !ab.abilityUsed,
        inflated: ab.inflated,
        expression: expr,
        launchStretch: Math.max(0, Math.min(1, (ab.launchAnimTimer ?? 0) / 0.34)),
        abilityPulse: Math.max(0, Math.min(1, (ab.abilityAnimTimer ?? 0) / 0.5)),
      });
      ctx.restore();
    }

    // Extra split birds (The Blues triplets) & Matilda's egg bomb
    for (let i = 0; i < input.extraBirds.length; i++) {
      const eb = input.extraBirds[i];
      if (!eb.visible) continue;
      ctx.save();
      ctx.translate(eb.body.position.x, eb.body.position.y);
      const angle = eb.isEgg
        ? eb.body.angle
        : eb.body.speed > 2.2
          ? Math.atan2(eb.body.velocity.y, eb.body.velocity.x)
          : eb.body.angle;
      ctx.rotate(angle);
      drawBird2D(ctx, eb.type, input.elapsed + i * 0.4, {
        flying: true,
        abilityUsed: true,
        isEgg: eb.isEgg,
        expression: isVictory ? 'victory' : (eb.impactTimer ?? 0) > 0 ? 'hurt' : 'flying',
      });
      ctx.restore();
    }

    particles.renderRings(ctx);
    particles.renderParticles(ctx);

    ctx.restore();
    return predictedTarget;
  }
}
