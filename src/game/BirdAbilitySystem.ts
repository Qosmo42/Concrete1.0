import Matter from 'matter-js';
import { soundEngine } from './audio';
import type { ActiveBirdEntity } from './CollisionSystem';
import type { ParticleShape, TrailStyle } from './ParticleSystem';
import { BIRD_META, type BirdType, type GamePhase } from './types';

export interface BirdAbilityContext {
  world: Matter.World;
  addShake: (amount: number) => void;
  addHitStop?: (duration: number) => void;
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
  triggerExplosion: (
    x: number,
    y: number,
    radius: number,
    strength: number,
    isTnt: boolean,
  ) => void;
  spawnExtraBird?: (type: BirdType, x: number, y: number, vx: number, vy: number) => void;
  spawnEgg?: (x: number, y: number, vx: number, vy: number) => void;
  applyRadialPush?: (
    x: number,
    y: number,
    radius: number,
    forceX: number,
    forceY: number,
    damage?: number,
    liftMode?: boolean,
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

const ABILITY_CALLOUTS: Record<BirdType, string> = {
  red: 'BATTLE CRY!',
  chuck: 'ZOOM!',
  bomb: 'KA-BOOM!',
  blues: 'TRIPLE!',
  matilda: 'EGG DROP!',
  terence: 'SLAM!',
  hal: 'SPIN BACK!',
  bubbles: 'PUFF!',
  stella: 'BUBBLES!',
  silver: 'LOOP DIVE!',
};

export class BirdAbilitySystem {
  public getAbilityCallout(type: BirdType): string {
    return ABILITY_CALLOUTS[type];
  }

  public isAbilityReady(phase: GamePhase, bird: ActiveBirdEntity | null): boolean {
    return (
      phase === 'launched' &&
      bird !== null &&
      bird.visible &&
      !bird.abilityUsed &&
      !bird.isEgg
    );
  }

  public spawnLaunchFX(
    type: BirdType,
    x: number,
    y: number,
    vx: number,
    vy: number,
    powerRatio: number,
    ctx: Pick<BirdAbilityContext, 'spawnBurst' | 'spawnRing' | 'spawnStreak'>,
  ): void {
    const angle = Math.atan2(vy, Math.max(0.1, vx));
    const strength = 0.7 + powerRatio * 0.6;
    if (type === 'red') {
      ctx.spawnBurst(x, y, '#ef4444', 6, 'feather', 3.6 * strength);
      ctx.spawnRing(x, y, 8, 52, 0.72, '#fca5a5', { lineWidth: 4, growSpeed: 15 });
    } else if (type === 'chuck') {
      ctx.spawnStreak?.(x, y, angle, '#fde047', 6, 48 * strength);
      ctx.spawnBurst(x, y, '#fef08a', 6, 'star', 4.2 * strength);
    } else if (type === 'bomb') {
      ctx.spawnBurst(x, y, '#fb923c', 7, 'ember', 4.0 * strength);
      ctx.spawnBurst(x, y, '#64748b', 5, 'dust', 2.8);
    } else if (type === 'blues') {
      ctx.spawnBurst(x, y, '#7dd3fc', 6, 'shard', 3.8 * strength);
      ctx.spawnBurst(x, y, '#bae6fd', 4, 'feather', 3.2);
    } else if (type === 'matilda') {
      ctx.spawnBurst(x, y, '#f8fafc', 7, 'feather', 3.6 * strength);
      ctx.spawnBurst(x, y, '#fde68a', 4, 'star', 3.0);
    } else if (type === 'terence') {
      ctx.spawnRing(x, y, 12, 74, 0.78, '#d6d3d1', { lineWidth: 7, scaleY: 0.45, growSpeed: 12 });
      ctx.spawnBurst(x, y, '#cbd5e1', 8, 'dust', 4.2 * strength);
    } else if (type === 'hal') {
      ctx.spawnBurst(x, y, '#4ade80', 7, 'feather', 3.8 * strength);
      ctx.spawnStreak?.(x, y, angle, '#86efac', 4, 34);
    } else if (type === 'bubbles') {
      ctx.spawnBurst(x, y, '#fdba74', 7, 'circle', 3.8 * strength);
      ctx.spawnRing(x, y, 6, 44, 0.7, '#fb923c', { lineWidth: 4, growSpeed: 16 });
    } else if (type === 'stella') {
      ctx.spawnBurst(x, y, '#f9a8d4', 7, 'bubble', 3.4 * strength);
      ctx.spawnBurst(x, y, '#fce7f3', 4, 'star', 3.0);
    } else if (type === 'silver') {
      ctx.spawnStreak?.(x, y, angle, '#e2e8f0', 5, 42 * strength);
      ctx.spawnBurst(x, y, '#e0f2fe', 6, 'star', 3.8 * strength);
    }
  }

  public tryActivate(
    phase: GamePhase,
    bird: ActiveBirdEntity | null,
    ctx: BirdAbilityContext,
  ): boolean {
    if (!bird || bird.abilityUsed || !bird.visible || bird.isEgg || phase !== 'launched') {
      return false;
    }

    const x = bird.body.position.x;
    const y = bird.body.position.y;
    const vx = bird.body.velocity.x;
    const vy = bird.body.velocity.y;

    if (bird.type === 'red') {
      bird.abilityUsed = true;
      bird.abilityAnimTimer = 0.48;
      Matter.Body.setVelocity(bird.body, {
        x: vx * 1.18 + 2.4,
        y: vy * 0.9,
      });
      soundEngine.playDash();
      ctx.addShake(9);
      ctx.addHitStop?.(0.028);
      ctx.spawnRing(x, y, 12, 152, 0.92, '#ef4444', {
        lineWidth: 8,
        fillColor: 'rgba(252, 165, 165, 0.22)',
        growSpeed: 12,
      });
      ctx.spawnRing(x, y, 6, 98, 0.85, '#fca5a5', { lineWidth: 4.5, growSpeed: 15 });
      ctx.spawnStreak?.(x, y, Math.atan2(vy, Math.max(0.1, vx)), '#fca5a5', 7, 52);
      ctx.spawnBurst(x, y, '#ef4444', 10, 'feather', 5.8);
      ctx.spawnBurst(x, y, '#fef08a', 6, 'star', 4.6);
      ctx.applyRadialPush?.(x, y, 156, 0.22, 0.08, 22, false);
      ctx.addPopupScore(180, x, y, ABILITY_CALLOUTS.red, '#fca5a5', 1.2);
      return true;
    }

    if (bird.type === 'chuck') {
      bird.abilityUsed = true;
      bird.abilityAnimTimer = 0.5;
      const nvx = Math.max(21, vx * 1.8);
      const nvy = vy * 0.42;
      Matter.Body.setVelocity(bird.body, { x: nvx, y: nvy });
      const angle = Math.atan2(nvy, nvx);
      soundEngine.playDash();
      ctx.spawnRing(x, y, 12, 102, 0.92, '#facc15', { lineWidth: 7, growSpeed: 13 });
      ctx.spawnRing(x, y, 6, 58, 0.78, '#fef9c3', { lineWidth: 4, growSpeed: 16 });
      ctx.spawnStreak?.(x, y, angle, '#fde047', 10, 72);
      ctx.spawnStreak?.(x, y, angle, '#ffffff', 5, 48);
      ctx.spawnBurst(x, y, '#fef08a', 12, 'star', 6.4);
      ctx.spawnBurst(x, y, '#facc15', 8, 'feather', 5.2);
      ctx.addPopupScore(200, x, y, ABILITY_CALLOUTS.chuck, '#fde047', 1.2);
      return true;
    }

    if (bird.type === 'bomb') {
      bird.abilityUsed = true;
      bird.abilityAnimTimer = 0.3;
      bird.visible = false;
      Matter.Composite.remove(ctx.world, bird.body);
      ctx.addHitStop?.(0.055);
      ctx.spawnRing(x, y, 18, 225, 0.95, '#fb923c', {
        lineWidth: 12,
        fillColor: 'rgba(254, 240, 138, 0.25)',
        growSpeed: 10,
      });
      ctx.spawnRing(x, y, 8, 145, 0.9, '#fef08a', { lineWidth: 6, growSpeed: 14 });
      ctx.triggerExplosion(x, y, 195, 0.28, false);
      ctx.spawnBurst(x, y, '#fef08a', 14, 'ember', 7.2);
      ctx.spawnBurst(x, y, '#cbd5e1', 10, 'dust', 3.4);
      ctx.spawnBurst(x, y, '#1e293b', 8, 'feather', 6.0);
      ctx.addPopupScore(300, x, y, ABILITY_CALLOUTS.bomb, '#fbbf24', 1.32);
      return true;
    }

    if (bird.type === 'blues') {
      bird.abilityUsed = true;
      bird.abilityAnimTimer = 0.42;
      soundEngine.playDash();
      ctx.spawnRing(x, y, 8, 76, 0.9, '#38bdf8', { lineWidth: 5, growSpeed: 14 });
      ctx.spawnStreak?.(x, y, Math.atan2(vy - 3.6, vx * 1.08), '#7dd3fc', 5, 44);
      ctx.spawnStreak?.(x, y, Math.atan2(vy + 3.6, vx * 1.08), '#7dd3fc', 5, 44);
      ctx.spawnBurst(x, y, '#bae6fd', 12, 'shard', 5.8);
      ctx.spawnBurst(x, y, '#38bdf8', 9, 'feather', 4.8);
      ctx.spawnBurst(x, y, '#ffffff', 6, 'star', 4.4);
      const baseVx = Math.max(8, vx * 1.08);
      ctx.spawnExtraBird?.('blues', x, y - 24, baseVx, vy - 3.6);
      ctx.spawnExtraBird?.('blues', x, y + 24, baseVx, vy + 3.6);
      ctx.addPopupScore(200, x, y, ABILITY_CALLOUTS.blues, '#7dd3fc', 1.18);
      return true;
    }

    if (bird.type === 'matilda') {
      bird.abilityUsed = true;
      bird.abilityAnimTimer = 0.48;
      soundEngine.playDash();
      Matter.Body.setVelocity(bird.body, { x: Math.max(8, vx * 0.85), y: -9.5 });
      ctx.spawnRing(x, y + 18, 8, 68, 0.86, '#fef3c7', { lineWidth: 5, growSpeed: 13 });
      ctx.spawnBurst(x, y, '#ffffff', 12, 'feather', 4.8);
      ctx.spawnBurst(x, y + 10, '#fde68a', 6, 'dust', 3.4);
      ctx.spawnBurst(x, y + 6, '#fef08a', 5, 'star', 3.8);
      ctx.spawnEgg?.(x, y + 26, vx * 0.12, 13.5);
      ctx.addPopupScore(220, x, y, ABILITY_CALLOUTS.matilda, '#fef3c7', 1.2);
      return true;
    }

    if (bird.type === 'terence') {
      bird.abilityUsed = true;
      bird.abilityAnimTimer = 0.52;
      bird.slamActive = true;
      Matter.Body.setVelocity(bird.body, {
        x: vx * 0.38,
        y: 21,
      });
      soundEngine.playDash();
      ctx.spawnRing(x, y, 10, 88, 0.88, '#f87171', { lineWidth: 7 });
      ctx.spawnStreak?.(x, y, Math.PI / 2, '#fde68a', 8, 60);
      ctx.spawnBurst(x, y, '#fca5a5', 10, 'rect', 5.2);
      ctx.spawnBurst(x, y, '#991b1b', 8, 'feather', 4.6);
      ctx.addShake(8);
      ctx.addPopupScore(200, x, y, ABILITY_CALLOUTS.terence, '#fde68a', 1.24);
      return true;
    }

    if (bird.type === 'hal') {
      bird.abilityUsed = true;
      bird.abilityAnimTimer = 0.55;
      bird.boomerangUsed = true;
      const nvx = -Math.max(15, Math.abs(vx) * 1.25);
      const nvy = -3.2;
      Matter.Body.setVelocity(bird.body, { x: nvx, y: nvy });
      Matter.Body.setAngularVelocity(bird.body, -0.52);
      soundEngine.playDash();
      ctx.spawnRing(x, y, 12, 84, 0.9, '#4ade80', { lineWidth: 6, growSpeed: 13 });
      ctx.spawnStreak?.(x, y, Math.PI, '#86efac', 7, 54);
      ctx.spawnBurst(x, y, '#4ade80', 10, 'feather', 5.4);
      ctx.spawnBurst(x, y, '#86efac', 8, 'splinter', 5.2);
      ctx.addPopupScore(200, x, y, ABILITY_CALLOUTS.hal, '#86efac', 1.18);
      return true;
    }

    if (bird.type === 'bubbles') {
      bird.abilityUsed = true;
      bird.abilityAnimTimer = 0.55;
      bird.inflated = true;
      const scaleFactor = 2.2;
      Matter.Body.scale(bird.body, scaleFactor, scaleFactor);
      Matter.Body.setMass(bird.body, bird.body.mass * 1.9);
      soundEngine.playExplosion();
      ctx.addShake(11);
      ctx.addHitStop?.(0.032);
      ctx.spawnRing(x, y, 16, 155, 0.92, '#fb923c', {
        lineWidth: 9,
        fillColor: 'rgba(253, 186, 116, 0.22)',
        growSpeed: 13,
      });
      ctx.spawnRing(x, y, 10, 96, 0.85, '#fef08a', { lineWidth: 5, growSpeed: 16 });
      ctx.spawnBurst(x, y, '#fdba74', 10, 'circle', 6.4);
      ctx.spawnBurst(x, y, '#fed7aa', 10, 'bubble', 5.2);
      ctx.applyRadialPush?.(x, y, 148, 0.2, 0.14, 24, false);
      ctx.addPopupScore(220, x, y, ABILITY_CALLOUTS.bubbles, '#fdba74', 1.24);
      return true;
    }

    if (bird.type === 'stella') {
      bird.abilityUsed = true;
      bird.abilityAnimTimer = 0.55;
      soundEngine.playDash();
      ctx.spawnRing(x, y, 12, 168, 0.92, '#f472b6', {
        lineWidth: 6,
        fillColor: 'rgba(251, 207, 232, 0.2)',
        growSpeed: 10,
      });
      ctx.spawnRing(x, y, 8, 102, 0.85, '#fbcfe8', { lineWidth: 4, growSpeed: 14 });
      ctx.spawnBurst(x, y, '#f9a8d4', 18, 'bubble', 5.6);
      ctx.spawnBurst(x, y, '#fce7f3', 8, 'star', 4.8);
      ctx.applyRadialPush?.(x, y, 168, 0.06, -0.22, 18, true);
      ctx.addPopupScore(220, x, y, ABILITY_CALLOUTS.stella, '#f9a8d4', 1.2);
      return true;
    }

    if (bird.type === 'silver') {
      bird.abilityUsed = true;
      bird.abilityAnimTimer = 0.58;
      bird.slamActive = true;
      bird.loopTimer = 0.2;
      bird.loopDone = false;
      // Snappy upward whip into loop before crushing vertical dive
      Matter.Body.setVelocity(bird.body, {
        x: Math.max(4, vx * 0.65),
        y: -11,
      });
      Matter.Body.setAngularVelocity(bird.body, -0.62);
      soundEngine.playDash();
      ctx.spawnRing(x, y, 12, 92, 0.92, '#cbd5e1', { lineWidth: 6, growSpeed: 14 });
      ctx.spawnRing(x, y, 6, 56, 0.82, '#38bdf8', { lineWidth: 3.5, growSpeed: 17 });
      ctx.spawnBurst(x, y, '#e2e8f0', 10, 'star', 5.8);
      ctx.spawnBurst(x, y, '#bae6fd', 8, 'shard', 4.8);
      ctx.addShake(6);
      ctx.addPopupScore(220, x, y, ABILITY_CALLOUTS.silver, '#e2e8f0', 1.2);
      return true;
    }

    return false;
  }

  /**
   * Advances Silver's mid-air loop-de-loop before snapping into her vertical crushing dive.
   */
  public tickLoopDive(
    bird: ActiveBirdEntity,
    simDt: number,
    ctx: Pick<BirdAbilityContext, 'spawnStreak' | 'spawnRing' | 'addShake'>,
  ): void {
    if (bird.type !== 'silver' || !bird.loopTimer || bird.loopDone) return;
    bird.loopTimer -= simDt;
    if (bird.loopTimer <= 0) {
      bird.loopTimer = 0;
      bird.loopDone = true;
      const x = bird.body.position.x;
      const y = bird.body.position.y;
      Matter.Body.setVelocity(bird.body, {
        x: bird.body.velocity.x * 0.16,
        y: 23.5,
      });
      Matter.Body.setAngularVelocity(bird.body, 0.52);
      ctx.spawnStreak?.(x, y, Math.PI / 2, '#e2e8f0', 9, 68);
      ctx.spawnRing(x, y, 8, 72, 0.88, '#7dd3fc', { lineWidth: 4.5, growSpeed: 16 });
      ctx.addShake(7);
    }
  }

  public tickAutoBoom(bird: ActiveBirdEntity, simDt: number, onDetonate: () => void): void {
    if (bird.autoBoomTimer > 0 && !bird.abilityUsed) {
      bird.autoBoomTimer -= simDt;
      if (bird.autoBoomTimer <= 0) {
        onDetonate();
      }
    }
  }

  public getTrailInterval(bird: ActiveBirdEntity): number {
    if (bird.abilityUsed && (bird.type === 'chuck' || bird.type === 'silver')) return 0.016;
    if (bird.abilityUsed && (bird.type === 'terence' || bird.type === 'hal')) return 0.024;
    if (bird.abilityUsed && bird.type === 'stella') return 0.028;
    if (bird.isEgg) return 0.024;
    return 0.044;
  }

  public getTrailStyle(bird: ActiveBirdEntity): TrailStyle {
    if (bird.isEgg) return 'spark';
    if (bird.type === 'chuck') return bird.abilityUsed ? 'dash' : 'dot';
    if (bird.type === 'bomb') return bird.autoBoomTimer > 0 ? 'smoke' : 'dot';
    if (bird.type === 'blues') return bird.abilityUsed ? 'spark' : 'dot';
    if (bird.type === 'matilda') return 'feather';
    if (bird.type === 'terence') return bird.abilityUsed ? 'ring' : 'dot';
    if (bird.type === 'hal') return bird.abilityUsed ? 'feather' : 'dot';
    if (bird.type === 'bubbles') return bird.abilityUsed ? 'bubble' : 'dot';
    if (bird.type === 'stella') return 'bubble';
    if (bird.type === 'silver') return bird.abilityUsed ? 'dash' : 'spark';
    if (bird.type === 'red') return bird.abilityUsed ? 'ring' : 'feather';
    return 'dot';
  }

  public getTrailColor(bird: ActiveBirdEntity): string | undefined {
    if (bird.isEgg) return 'rgba(254, 243, 199, 0.92)';
    if (bird.type === 'chuck' && bird.abilityUsed) return 'rgba(253, 224, 71, 0.95)';
    if (bird.type === 'terence' && bird.abilityUsed) return 'rgba(252, 165, 165, 0.92)';
    if (bird.type === 'silver' && bird.abilityUsed) return 'rgba(224, 242, 254, 0.95)';
    if (bird.type === 'hal' && bird.abilityUsed) return 'rgba(74, 222, 128, 0.9)';
    if (bird.type === 'stella') return 'rgba(249, 168, 212, 0.72)';
    if (bird.type === 'bubbles' && bird.abilityUsed) return 'rgba(253, 186, 116, 0.78)';
    if (bird.type === 'blues' && bird.abilityUsed) return 'rgba(125, 211, 252, 0.95)';
    if (bird.type === 'matilda') return 'rgba(248, 250, 252, 0.92)';
    if (bird.type === 'bomb' && bird.autoBoomTimer > 0) return 'rgba(71, 85, 105, 0.72)';
    if (bird.type === 'red') {
      return bird.abilityUsed ? 'rgba(248, 113, 113, 0.9)' : 'rgba(252, 165, 165, 0.8)';
    }
    return BIRD_META[bird.type].accent;
  }
}
