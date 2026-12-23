import Matter from 'matter-js';
import { soundEngine } from './audio';
import type { ParticleShape } from './ParticleSystem';
import {
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type BlockMaterial,
  type BlockShape,
  type PigType,
} from './types';

export interface BlockEntity {
  id: number;
  material: BlockMaterial;
  shape?: BlockShape;
  body: Matter.Body;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  damageStage: 0 | 1 | 2;
  flashTimer: number;
  destroyed: boolean;
}

export interface PigEntity {
  id: number;
  type: PigType;
  body: Matter.Body;
  hp: number;
  maxHp: number;
  flashTimer: number;
  destroyed: boolean;
  blinkTimer: number;
  blinkDuration: number;
}

export interface ActiveBirdEntity {
  type: BirdType;
  body: Matter.Body;
  abilityUsed: boolean;
  visible: boolean;
  autoBoomTimer: number;
  isEgg?: boolean;
  inflated?: boolean;
  boomerangUsed?: boolean;
  slamActive?: boolean;
  slamLanded?: boolean;
  redFlareDone?: boolean;
  spawnIndex?: number;
  launchAnimTimer?: number;
  abilityAnimTimer?: number;
  impactTimer?: number;
  loopTimer?: number;
  loopDone?: boolean;
}

interface CollisionEventItem {
  a: Matter.Body;
  b: Matter.Body;
  speed: number;
}

export interface CollisionContext {
  world: Matter.World;
  blocks: BlockEntity[];
  pigs: PigEntity[];
  bodyToBlock: Map<number, BlockEntity>;
  bodyToPig: Map<number, PigEntity>;
  activeBird: ActiveBirdEntity | null;
  extraBirds?: ActiveBirdEntity[];
  countAlivePigs: () => number;
  addShake: (amount: number) => void;
  addHitStop?: (duration: number) => void;
  triggerSlowMo: (duration: number, force?: boolean) => void;
  onShotEvent?: (kind: 'pig' | 'block' | 'tnt' | 'ground', label?: string) => void;
  onBlast?: (x: number, y: number, radius: number, isBarrel: boolean) => void;
  onObstacleHit?: (body: Matter.Body, kind: 'bumper' | 'iron_pillar', bird: ActiveBirdEntity | null) => void;
  spawnBurst: (
    x: number,
    y: number,
    color: string,
    count: number,
    shape: ParticleShape,
    speed: number,
  ) => void;
  spawnRing: (
    x: number,
    y: number,
    radius: number,
    maxRadius: number,
    alpha: number,
    color: string,
    opts?: { lineWidth?: number; scaleY?: number; fillColor?: string; growSpeed?: number },
  ) => void;
  spawnStreak?: (
    x: number,
    y: number,
    angle: number,
    color: string,
    count?: number,
    length?: number,
  ) => void;
  addPopupScore: (
    points: number,
    wx: number,
    wy: number,
    text: string,
    color: string,
    scale?: number,
  ) => void;
}

export interface CollisionProfileSnapshot {
  lastFlushMs: number;
  avgFlushMs: number;
  maxFlushMs: number;
  lastBatchCount: number;
  totalProcessed: number;
  flushCount: number;
}

const MIN_COLLISION_SPEED = 1.7;
const MIN_COLLISION_SPEED_SQ = MIN_COLLISION_SPEED * MIN_COLLISION_SPEED;

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export class CollisionSystem {
  private pendingCollisions: CollisionEventItem[] = [];
  private processingCollisions: CollisionEventItem[] = [];
  private pendingCollisionCount = 0;
  private processingCollisionCount = 0;
  private comboCount = 0;
  private comboTimer = 0;
  private explosionDepth = 0;

  // Lightweight rolling collision profiler
  private lastFlushMs = 0;
  private avgFlushMs = 0;
  private maxFlushMs = 0;
  private lastBatchCount = 0;
  private totalProcessed = 0;
  private flushCount = 0;

  public resetQueue(): void {
    this.pendingCollisionCount = 0;
    this.processingCollisionCount = 0;
    this.explosionDepth = 0;
  }

  public resetProfile(): void {
    this.lastFlushMs = 0;
    this.avgFlushMs = 0;
    this.maxFlushMs = 0;
    this.lastBatchCount = 0;
    this.totalProcessed = 0;
    this.flushCount = 0;
  }

  public getProfileSnapshot(): CollisionProfileSnapshot {
    return {
      lastFlushMs: this.lastFlushMs,
      avgFlushMs: this.avgFlushMs,
      maxFlushMs: this.maxFlushMs,
      lastBatchCount: this.lastBatchCount,
      totalProcessed: this.totalProcessed,
      flushCount: this.flushCount,
    };
  }

  public resetCombo(): void {
    this.comboCount = 0;
    this.comboTimer = 0;
  }

  public tickCombo(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.comboCount = 0;
      }
    }
  }

  public getComboCount(): number {
    return this.comboCount;
  }

  /**
   * Wake every undestroyed block and pig so interconnected structures always respond to gravity.
   */
  public wakeAll(ctx: CollisionContext): void {
    for (let i = 0; i < ctx.blocks.length; i++) {
      const blk = ctx.blocks[i];
      if (!blk.destroyed) Matter.Sleeping.set(blk.body, false);
    }
    for (let i = 0; i < ctx.pigs.length; i++) {
      const pig = ctx.pigs[i];
      if (!pig.destroyed) Matter.Sleeping.set(pig.body, false);
    }
  }

  /**
   * Wake sleeping blocks and pigs sitting above or beside a disturbed support.
   */
  public wakeAbove(x: number, y: number, halfWidth: number, ctx: CollisionContext): void {
    for (let i = 0; i < ctx.blocks.length; i++) {
      const blk = ctx.blocks[i];
      if (blk.destroyed) continue;
      if (blk.body.position.y <= y + 60 && Math.abs(blk.body.position.x - x) <= halfWidth) {
        Matter.Sleeping.set(blk.body, false);
      }
    }
    for (let i = 0; i < ctx.pigs.length; i++) {
      const pig = ctx.pigs[i];
      if (pig.destroyed) continue;
      if (pig.body.position.y <= y + 60 && Math.abs(pig.body.position.x - x) <= halfWidth) {
        Matter.Sleeping.set(pig.body, false);
      }
    }
  }

  public enqueuePairs(pairs: Matter.Pair[]): void {
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      const a = pair.bodyA;
      const b = pair.bodyB;
      const dvx = a.velocity.x - b.velocity.x;
      const dvy = a.velocity.y - b.velocity.y;
      const speedSq = dvx * dvx + dvy * dvy;
      if (speedSq > MIN_COLLISION_SPEED_SQ) {
        const speed = Math.sqrt(speedSq);
        const idx = this.pendingCollisionCount++;
        const slot = this.pendingCollisions[idx];
        if (slot) {
          slot.a = a;
          slot.b = b;
          slot.speed = speed;
        } else {
          this.pendingCollisions.push({ a, b, speed });
        }
      }
    }
  }

  /**
   * Flush queued collisions safely AFTER Matter.Engine.update() using a pooled double buffer.
   */
  public flush(ctx: CollisionContext): void {
    if (this.pendingCollisionCount <= 0) return;
    const t0 = nowMs();
    const tmp = this.pendingCollisions;
    this.pendingCollisions = this.processingCollisions;
    this.processingCollisions = tmp;
    const count = this.pendingCollisionCount;
    this.processingCollisionCount = count;
    this.pendingCollisionCount = 0;

    for (let i = 0; i < count; i++) {
      const item = this.processingCollisions[i];
      this.processCollision(item.a, item.b, item.speed, ctx);
    }
    this.processingCollisionCount = 0;

    const dtMs = Math.max(0, nowMs() - t0);
    this.lastFlushMs = dtMs;
    this.lastBatchCount = count;
    this.totalProcessed += count;
    this.flushCount++;
    this.avgFlushMs = this.flushCount === 1 ? dtMs : this.avgFlushMs * 0.85 + dtMs * 0.15;
    if (dtMs > this.maxFlushMs) this.maxFlushMs = dtMs;
  }

  private findCollidingBird(
    a: Matter.Body,
    b: Matter.Body,
    ctx: CollisionContext,
  ): ActiveBirdEntity | null {
    if (
      ctx.activeBird &&
      ctx.activeBird.visible &&
      (a.id === ctx.activeBird.body.id || b.id === ctx.activeBird.body.id)
    ) {
      return ctx.activeBird;
    }
    if (ctx.extraBirds) {
      for (let i = 0; i < ctx.extraBirds.length; i++) {
        const eb = ctx.extraBirds[i];
        if (eb.visible && (a.id === eb.body.id || b.id === eb.body.id)) {
          return eb;
        }
      }
    }
    return null;
  }

  public processCollision(
    a: Matter.Body,
    b: Matter.Body,
    speed: number,
    ctx: CollisionContext,
  ): void {
    const blkA = ctx.bodyToBlock.get(a.id);
    const blkB = ctx.bodyToBlock.get(b.id);
    const pigA = ctx.bodyToPig.get(a.id);
    const pigB = ctx.bodyToPig.get(b.id);

    const hitBird = this.findCollidingBird(a, b, ctx);
    const isBirdHit = hitBird !== null;

    if (hitBird) {
      const bx = hitBird.body.position.x;
      const by = hitBird.body.position.y;
      const hitGround = a.label === 'ground' || b.label === 'ground';

      // Matilda's egg bomb explodes immediately on first solid impact
      if (hitBird.isEgg) {
        hitBird.visible = false;
        Matter.Composite.remove(ctx.world, hitBird.body);
        ctx.addHitStop?.(0.05);
        this.triggerExplosion(bx, by, 165, 0.25, false, ctx);
        ctx.addPopupScore(250, bx, by, 'EGG BOOM!', '#fef3c7', 1.24);
        return;
      }

      if (hitGround) {
        ctx.onShotEvent?.('ground');
      }

      if (a.label === 'obstacle:bumper' || b.label === 'obstacle:bumper') {
        const obsBody = a.label === 'obstacle:bumper' ? a : b;
        ctx.onObstacleHit?.(obsBody, 'bumper', hitBird);
      } else if (a.label === 'obstacle:iron_pillar' || b.label === 'obstacle:iron_pillar') {
        const obsBody = a.label === 'obstacle:iron_pillar' ? a : b;
        ctx.onObstacleHit?.(obsBody, 'iron_pillar', hitBird);
      }

      // Terence Heavy Slam & Silver Loop Dive ground/structure impact -> wide visible dust ring!
      if (hitBird.slamActive && !hitBird.slamLanded && speed > 2.5) {
        hitBird.slamLanded = true;
        hitBird.slamActive = false;
        const ringY = hitGround ? Math.min(WORLD_2D.GROUND_Y - 2, by + 22) : by + 18;
        ctx.spawnRing(bx, ringY, 18, 168, 0.92, '#e2e8f0', {
          lineWidth: 11,
          scaleY: 0.34,
          fillColor: 'rgba(203, 213, 225, 0.25)',
          growSpeed: 9,
        });
        ctx.spawnRing(
          bx,
          ringY,
          10,
          105,
          0.9,
          hitBird.type === 'silver' ? '#7dd3fc' : '#fbbf24',
          {
            lineWidth: 6,
            scaleY: 0.34,
            growSpeed: 13,
          },
        );
        ctx.spawnBurst(bx, ringY - 4, '#d6d3d1', 16, 'dust', 6.5);
        ctx.spawnBurst(bx, ringY - 6, '#94a3b8', 10, 'rect', 5.8);
        ctx.addShake(hitBird.type === 'terence' ? 15 : 12);
        ctx.addHitStop?.(0.045);

        const slamRadius = hitBird.type === 'terence' ? 148 : 132;
        const slamDmg = hitBird.type === 'terence' ? 36 : 30;
        for (const blk of ctx.blocks) {
          if (blk.destroyed) continue;
          const dist = Math.hypot(blk.body.position.x - bx, blk.body.position.y - by);
          if (dist < slamRadius) {
            Matter.Sleeping.set(blk.body, false);
            this.damageBlock(blk, (1 - dist / slamRadius) * slamDmg, ctx);
          }
        }
        for (const pig of ctx.pigs) {
          if (pig.destroyed) continue;
          const dist = Math.hypot(pig.body.position.x - bx, pig.body.position.y - by);
          if (dist < slamRadius - 14) {
            Matter.Sleeping.set(pig.body, false);
            this.damagePig(pig, (1 - dist / (slamRadius - 14)) * 32, ctx);
          }
        }
      }

      // Red signature focused crimson-gold impact flare on first crisp hit
      if (
        hitBird.type === 'red' &&
        !hitBird.redFlareDone &&
        (blkA || blkB || pigA || pigB) &&
        speed > 4.2
      ) {
        hitBird.redFlareDone = true;
        ctx.spawnRing(bx, by, 10, 74, 0.85, '#f87171', { lineWidth: 5, growSpeed: 14 });
        ctx.spawnBurst(bx, by, '#fca5a5', 8, 'shard', 4.6);
        ctx.addHitStop?.(0.024);
      }

      if (speed > 2.2) {
        ctx.addShake(Math.min(10, speed * 0.6));
        if (speed > 3.1 && !hitBird.slamActive) {
          hitBird.impactTimer = Math.max(hitBird.impactTimer ?? 0, Math.min(0.85, 0.35 + speed * 0.05));
        }
        if (hitBird.type === 'bomb' && !hitBird.abilityUsed && hitBird.autoBoomTimer < 0) {
          hitBird.autoBoomTimer = 1.15;
        }
      }

      if (pigA || pigB) ctx.onShotEvent?.('pig');
      else if (
        blkA?.material === 'tnt' ||
        blkB?.material === 'tnt' ||
        blkA?.material === 'barrel' ||
        blkB?.material === 'barrel'
      ) {
        ctx.onShotEvent?.('tnt');
      } else if (blkA || blkB) ctx.onShotEvent?.('block');

      // Wake the entire structure on bird impact so upper tiers never stay frozen in mid-air
      if (blkA || blkB || pigA || pigB) {
        this.wakeAll(ctx);
      }
    } else if (blkA || blkB || pigA || pigB) {
      // Debris collisions also wake everything stacked above the struck pieces
      if (blkA && !blkA.destroyed) {
        this.wakeAbove(blkA.body.position.x, blkA.body.position.y, blkA.w * 0.5 + 160, ctx);
      }
      if (blkB && !blkB.destroyed) {
        this.wakeAbove(blkB.body.position.x, blkB.body.position.y, blkB.w * 0.5 + 160, ctx);
      }
      if (pigA && !pigA.destroyed) {
        this.wakeAbove(pigA.body.position.x, pigA.body.position.y, 160, ctx);
      }
      if (pigB && !pigB.destroyed) {
        this.wakeAbove(pigB.body.position.x, pigB.body.position.y, 160, ctx);
      }
    }

    const baseMult = isBirdHit
      ? hitBird.type === 'terence'
        ? 4.0
        : hitBird.type === 'silver' && hitBird.abilityUsed
          ? 3.4
          : hitBird.type === 'bubbles' && hitBird.inflated
            ? 3.2
            : 2.5
      : 1.7;

    const materialBonusFor = (blk: BlockEntity): number => {
      if (!hitBird) return 1;
      if (hitBird.type === 'blues' && blk.material === 'glass') return 2.6;
      if (hitBird.type === 'chuck' && hitBird.abilityUsed && blk.material === 'wood') return 1.85;
      if (
        hitBird.type === 'hal' &&
        hitBird.boomerangUsed &&
        (blk.material === 'wood' || blk.material === 'glass')
      ) {
        return 1.7;
      }
      if (hitBird.type === 'red' && hitBird.abilityUsed && blk.material === 'glass') return 1.45;
      return 1;
    };

    if (blkA && !blkA.destroyed) {
      this.damageBlock(blkA, speed * baseMult * materialBonusFor(blkA), ctx);
    }
    if (blkB && !blkB.destroyed) {
      this.damageBlock(blkB, speed * baseMult * materialBonusFor(blkB), ctx);
    }
    if (pigA && !pigA.destroyed) this.damagePig(pigA, speed * baseMult * 1.45, ctx);
    if (pigB && !pigB.destroyed) this.damagePig(pigB, speed * baseMult * 1.45, ctx);
  }

  public damageBlock(block: BlockEntity, rawDmg: number, ctx: CollisionContext): void {
    if (block.destroyed) return;
    const matFactor =
      block.material === 'glass'
        ? 1.75
        : block.material === 'barrel'
          ? 1.6
          : block.material === 'tnt'
            ? 1.4
            : block.material === 'wood'
              ? 1.0
              : 0.56;
    block.hp -= rawDmg * matFactor;
    soundEngine.playImpact(block.material, Math.min(1, rawDmg / 18));

    if (block.hp <= 0) {
      this.destroyBlock(block, true, ctx);
      return;
    }

    if (rawDmg >= 3.2) {
      block.flashTimer = 0.095;
      const chipColor =
        block.material === 'glass'
          ? '#e0f2fe'
          : block.material === 'stone'
            ? '#cbd5e1'
            : block.material === 'tnt' || block.material === 'barrel'
              ? '#fb923c'
              : '#dfa05c';
      const chipShape: ParticleShape =
        block.material === 'glass'
          ? 'glass_shard'
          : block.material === 'wood'
            ? 'splinter'
            : block.material === 'tnt' || block.material === 'barrel'
              ? 'ember'
              : 'rect';
      ctx.spawnBurst(
        block.body.position.x,
        block.body.position.y,
        chipColor,
        block.material === 'stone' ? 3 : 4,
        chipShape,
        3.6,
      );
      if (block.material === 'stone') {
        ctx.spawnBurst(block.body.position.x, block.body.position.y, '#cbd5e1', 2, 'dust', 2.2);
      }
    }
    const ratio = block.hp / block.maxHp;
    if (ratio < 0.36) {
      block.damageStage = 2;
    } else if (ratio < 0.72) {
      block.damageStage = 1;
    }
  }

  public destroyBlock(
    block: BlockEntity,
    awardScore: boolean,
    ctx: CollisionContext,
  ): void {
    if (block.destroyed) return;
    block.destroyed = true;
    const x = block.body.position.x;
    const y = block.body.position.y;
    Matter.Composite.remove(ctx.world, block.body);
    ctx.bodyToBlock.delete(block.body.id);
    // Crucial: Matter.js does NOT wake sleeping bodies resting on top of a removed support!
    this.wakeAll(ctx);

    if (block.material === 'tnt' || block.material === 'barrel') {
      const isBarrel = block.material === 'barrel';
      const blastRadius = isBarrel ? 215 : 185;
      const blastStrength = isBarrel ? 0.31 : 0.26;
      ctx.onShotEvent?.('tnt');
      ctx.addHitStop?.(isBarrel ? 0.06 : 0.055);
      if (awardScore) {
        this.comboCount++;
        this.comboTimer = 1.6;
        ctx.addPopupScore(
          isBarrel ? 1800 : 1500,
          x,
          y,
          isBarrel ? 'BARREL BOOM! +1800' : 'BOOM! +1500',
          isBarrel ? '#f97316' : '#fb923c',
          isBarrel ? 1.32 : 1.28,
        );
      }
      if (isBarrel) {
        ctx.spawnBurst(x, y, '#991b1b', 7, 'shard', 7.4);
      }
      ctx.onBlast?.(x, y, blastRadius, isBarrel);
      this.triggerExplosion(x, y, blastRadius, blastStrength, true, ctx, isBarrel);
      return;
    }

    // Distinct material-specific debris & atmospheric dust/glint (lean counts for smooth FPS)
    if (block.material === 'glass') {
      ctx.spawnRing(x, y, 6, 46, 0.72, '#e0f2fe', { lineWidth: 3.2, growSpeed: 16 });
      ctx.spawnBurst(x, y, '#7dd3fc', 8, 'glass_shard', 6.4);
      ctx.spawnBurst(x, y, '#f0f9ff', 5, 'glass_shard', 4.6);
    } else if (block.material === 'stone') {
      ctx.spawnBurst(x, y, '#64748b', 7, 'rect', 5.2);
      ctx.spawnBurst(x, y, '#475569', 5, 'shard', 4.2);
      ctx.spawnBurst(x, y, '#cbd5e1', 5, 'dust', 3.8);
      ctx.addShake(3.2);
    } else {
      ctx.spawnBurst(x, y, '#c98842', 7, 'splinter', 6.2);
      ctx.spawnBurst(x, y, '#92400e', 4, 'rect', 4.6);
      ctx.spawnBurst(x, y, '#e7c697', 4, 'dust', 2.8);
    }

    if (awardScore) {
      this.comboCount++;
      this.comboTimer = 1.65;
      const basePts = block.material === 'stone' ? 600 : block.material === 'wood' ? 400 : 250;
      const mult = this.comboCount >= 6 ? 2.5 : this.comboCount >= 4 ? 2 : this.comboCount >= 2 ? 1.5 : 1;
      const pts = Math.round(basePts * mult);
      const label =
        this.comboCount >= 4 && this.comboCount % 2 === 0
          ? `COLLAPSE ×${this.comboCount}! +${pts}`
          : `+${pts}`;
      const color =
        this.comboCount >= 4
          ? '#fb923c'
          : block.material === 'glass'
            ? '#7dd3fc'
            : '#fef08a';
      ctx.addPopupScore(pts, x, y, label, color, this.comboCount >= 4 ? 1.18 : 1);
    }

    // Dramatic slow motion when multiple blocks cascade rapidly
    let moving = 0;
    for (let i = 0; i < ctx.blocks.length; i++) {
      const bl = ctx.blocks[i];
      if (!bl.destroyed && bl.body.speed > 2.2) {
        moving++;
        if (moving >= 4) {
          ctx.triggerSlowMo(0.95);
          break;
        }
      }
    }
  }

  public damagePig(pig: PigEntity, dmg: number, ctx: CollisionContext): void {
    if (pig.destroyed) return;
    pig.hp -= dmg;
    if (dmg >= 3) pig.flashTimer = 0.11;
    if (pig.hp > 0) return;

    pig.destroyed = true;
    const x = pig.body.position.x;
    const y = pig.body.position.y;
    Matter.Composite.remove(ctx.world, pig.body);
    ctx.bodyToPig.delete(pig.body.id);
    this.wakeAbove(x, y, 220, ctx);

    soundEngine.playPigPop();
    ctx.spawnRing(x, y, 8, pig.type === 'king' ? 92 : 56, 0.85, '#86efac', {
      lineWidth: 6,
      growSpeed: 13,
    });
    ctx.spawnBurst(x, y, '#86efac', 14, 'circle', 6.2);
    ctx.spawnBurst(x, y, '#fef08a', pig.type === 'king' ? 12 : 4, 'ember', 5.2);
    if (pig.type === 'king') ctx.addHitStop?.(0.06);
    const pts = PIG_STATS[pig.type].score;
    ctx.addPopupScore(
      pts,
      x,
      y,
      pig.type === 'king' ? `KING +${pts}!` : `+${pts}`,
      '#86efac',
      pig.type === 'king' ? 1.35 : 1.08,
    );
    ctx.addShake(pig.type === 'king' ? 13 : 6);

    if (ctx.countAlivePigs() === 0) {
      ctx.triggerSlowMo(1.5, true);
    }
  }

  public triggerExplosion(
    x: number,
    y: number,
    radius: number,
    strength: number,
    isTnt: boolean,
    ctx: CollisionContext,
    isBarrel = false,
  ): void {
    if (this.explosionDepth > 4) return;
    this.explosionDepth++;
    try {
      soundEngine.playExplosion(isBarrel, isBarrel ? 1.18 : isTnt ? 1.0 : 0.86);
      ctx.addShake(isBarrel ? 21 : isTnt ? 18 : 14);
      ctx.triggerSlowMo(1.0);

      // Punchy explosive rings + dark soot/smoke plume + radial blast streaks (inspired by arcade blasts)
      ctx.spawnRing(x, y, 14, radius * 1.18, 0.94, isTnt ? '#fb923c' : '#fde047', {
        lineWidth: 11,
        fillColor: 'rgba(251, 146, 60, 0.24)',
        growSpeed: 10,
      });
      ctx.spawnRing(x, y, 6, radius * 0.72, 0.88, '#fef08a', { lineWidth: 6, growSpeed: 15 });
      if (ctx.spawnStreak) {
        for (let s = 0; s < 6; s++) {
          ctx.spawnStreak(x, y, (s * Math.PI * 2) / 6 + 0.2, '#f8fafc', 1, 56);
        }
      }
      ctx.spawnBurst(x, y, '#1e293b', 9, 'dust', 4.8);
      ctx.spawnBurst(x, y, '#334155', 6, 'shard', 7.2);
      ctx.spawnBurst(x, y, '#f97316', 10, 'circle', 8.0);
      ctx.spawnBurst(x, y, '#fef08a', 9, 'ember', 7.4);

      // Wake every structure body so nothing stays frozen after a blast removes lower supports
      this.wakeAll(ctx);

      for (const blk of ctx.blocks) {
        if (blk.destroyed) continue;
        const dx = blk.body.position.x - x;
        const dy = blk.body.position.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist < radius * 1.4) {
          Matter.Sleeping.set(blk.body, false);
        }
        if (dist < radius && dist > 0.001) {
          const f = (1 - dist / radius) * strength * Math.max(0.6, blk.body.mass * 0.25);
          Matter.Body.applyForce(blk.body, blk.body.position, {
            x: (dx / dist) * f,
            y: (dy / dist) * f - f * 0.35,
          });
          this.damageBlock(
            blk,
            (1 - dist / radius) * (blk.material === 'tnt' || blk.material === 'barrel' ? 46 : 64),
            ctx,
          );
        }
      }

      for (const pig of ctx.pigs) {
        if (pig.destroyed) continue;
        const dx = pig.body.position.x - x;
        const dy = pig.body.position.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist < radius * 1.15) {
          Matter.Sleeping.set(pig.body, false);
          const falloff = 1 - dist / (radius * 1.15);
          this.damagePig(pig, 95 * falloff, ctx);
        }
      }
    } finally {
      this.explosionDepth--;
    }
  }
}
