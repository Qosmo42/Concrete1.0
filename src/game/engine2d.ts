import Matter from 'matter-js';
import { soundEngine } from './audio';
import { BirdAbilitySystem } from './BirdAbilitySystem';
import {
  CollisionSystem,
  type ActiveBirdEntity,
  type BlockEntity,
  type CollisionContext,
  type PigEntity,
} from './CollisionSystem';
import { GameStateManager } from './GameStateManager';
import { InputController } from './InputController';
import { ParticleSystem, type ParticlePoolStats } from './ParticleSystem';
import { dedupeBirdSquad } from './levels';
import { Renderer2D } from './SceneRenderer2D';
import {
  GRAPHICS_CONFIG,
  SHAKE_MULTIPLIERS,
  createDefaultSettings,
  type GameSettings,
} from './settings';
import {
  BIRD_META,
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type BlockMaterial,
  type BlockShape,
  type GameHudSnapshot,
  type GamePhase,
  type HandInputState,
  type ObstacleDef,
  type PigType,
  type PlatformDef,
  type PredictedTarget,
} from './types';

export interface PlatformEntity extends PlatformDef {
  body: Matter.Body;
  baseX: number;
  baseTopY: number;
  curX: number;
  curTopY: number;
  detached?: boolean;
  detachTimer?: number;
}

export interface ObstacleEntity extends ObstacleDef {
  body: Matter.Body;
  bounceTimer: number;
}

export class FeatherFling2DEngine {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: GameHudSnapshot) => void;

  // Extracted subsystems
  private readonly particles = new ParticleSystem();
  private readonly collisions = new CollisionSystem();
  private readonly abilities = new BirdAbilitySystem();
  private readonly state = new GameStateManager();
  private readonly renderer = new Renderer2D();
  private readonly input: InputController;

  // Matter.js 2D physics
  private physics!: Matter.Engine;
  private bodyToBlock = new Map<number, BlockEntity>();
  private bodyToPig = new Map<number, PigEntity>();

  // Entities
  private platforms: PlatformEntity[] = [];
  private obstacles: ObstacleEntity[] = [];
  private blocks: BlockEntity[] = [];
  private pigs: PigEntity[] = [];
  private activeBird: ActiveBirdEntity | null = null;
  private extraBirds: ActiveBirdEntity[] = [];
  private birdsQueue: BirdType[] = [];
  private activeSquadOverride: BirdType[] | null = null;
  private loadedBirdType: BirdType | null = null;
  private nextEntityId = 1;

  // Adaptive frame-time tracking (for automatic particle scaling)
  private emaFrameMs = 16.6;
  private adaptiveFactor = 1.0;

  // Camera framing (in logical world coords)
  private camX = 760;
  private camY = 390;
  private camZoom = 1;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;
  private shake = 0;
  private hitStopTimer = 0;

  // Aiming feedback & shot diagnostics
  private predictedTarget: PredictedTarget = 'none';
  private lastShotTrail: Array<{ x: number; y: number }> = [];
  private birdsTotal = 0;
  private birdsUsed = 0;
  private abilitiesUsed = 0;
  private blastsTriggered = 0;
  private currentWindX = 0;
  private currentShotHitPig = false;
  private currentShotHitBlock = false;
  private currentShotHitTnt = false;
  private currentShotAbilityUsed = false;
  private currentShotMaxX = 0;
  private shotFeedback = '';
  private abilityFeedbackTimer = 0;
  private abilityCallout = '';
  private precisionAim = false;
  private slingRecoil = 0;

  // Loop & HUD throttling
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private accumulator = 0;
  private trailTimer = 0;
  private lastHudPush = 0;
  private lastHudSnapshot: GameHudSnapshot | null = null;
  private tabHidden = typeof document !== 'undefined' ? document.hidden : false;
  private disposed = false;
  private settings: GameSettings = createDefaultSettings();

  constructor(container: HTMLElement, onHudUpdate: (snapshot: GameHudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'block h-full w-full touch-none';
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;

    this.container.innerHTML = '';
    this.container.appendChild(this.canvas);

    this.input = new InputController({
      canvas: this.canvas,
      getPhase: () => this.state.phase,
      hasLoadedBird: () => this.loadedBirdType !== null,
      isPrecisionAim: () => this.precisionAim,
      getViewportWidth: () => this.viewW,
      screenToWorld: (sx, sy) => this.screenToWorld(sx, sy),
      onTriggerAbility: () => this.triggerBirdAbility(),
      onLaunchBird: () => this.launchBird(),
      onAimResetHint: (msg) => {
        this.state.setHint(msg);
        this.pushHud(true);
      },
      onResize: this.handleResize,
      onVisibilityChange: this.handleVisibilityChange,
    });

    this.handleResize();
    this.initPhysics();
    this.loadLevel(1, 'menu');
    this.input.bind();

    this.lastTs = performance.now();
    if (!this.tabHidden) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private get score(): number {
    return this.state.score;
  }

  private set score(value: number) {
    this.state.score = value;
  }

  private addShake = (amount: number): void => {
    const mult = this.settings.reducedMotion ? 0 : SHAKE_MULTIPLIERS[this.settings.shakeIntensity];
    if (mult <= 0) {
      this.shake = 0;
      return;
    }
    this.shake = Math.max(this.shake, amount * mult);
  };

  public getPerformanceSnapshot(): {
    emaFrameMs: number;
    adaptiveFactor: number;
    dpr: number;
    blocks: number;
    pigs: number;
    pool: ParticlePoolStats;
    collisions: ReturnType<CollisionSystem['getProfileSnapshot']>;
    inputBound: boolean;
  } {
    return {
      emaFrameMs: this.emaFrameMs,
      adaptiveFactor: this.adaptiveFactor,
      dpr: this.dpr,
      blocks: this.blocks.length,
      pigs: this.pigs.length,
      pool: this.particles.getPoolStats(),
      collisions: this.collisions.getProfileSnapshot(),
      inputBound: this.input.isBound(),
    };
  }

  public applySettings(settings: GameSettings): void {
    this.settings = { ...settings };
    soundEngine.syncSettings(settings);
    const preset = GRAPHICS_CONFIG[settings.graphicsQuality];
    this.particles.setMaxParticles(preset.maxParticles);
    if (settings.graphicsQuality === 'low') {
      this.adaptiveFactor = 1.0;
      this.particles.setAdaptiveFactor(1.0);
    }
    if (settings.reducedMotion || SHAKE_MULTIPLIERS[settings.shakeIntensity] === 0) {
      this.shake = 0;
    }
    this.handleResize();
    this.pushHud(true);
  }

  private addHitStop = (duration: number): void => {
    this.hitStopTimer = Math.max(this.hitStopTimer, duration);
  };

  private onShotEvent = (kind: 'pig' | 'block' | 'tnt' | 'ground'): void => {
    if (kind === 'pig') this.currentShotHitPig = true;
    else if (kind === 'tnt') this.currentShotHitTnt = true;
    else if (kind === 'block') this.currentShotHitBlock = true;
  };

  private triggerSlowMo = (duration: number, force = false): void => {
    if (this.state.triggerSlowMo(duration, force)) {
      soundEngine.playSlowMo();
    }
  };

  private addPopupScore = (
    points: number,
    wx: number,
    wy: number,
    text: string,
    color: string,
    scale = 1,
  ): void => {
    this.state.addScore(points);
    this.particles.addPopup(
      wx,
      wy,
      text,
      color,
      scale,
      this.worldToScreenX(wx),
      this.worldToScreenY(wy),
    );
  };

  private getCollisionContext(): CollisionContext {
    return {
      world: this.physics.world,
      blocks: this.blocks,
      pigs: this.pigs,
      bodyToBlock: this.bodyToBlock,
      bodyToPig: this.bodyToPig,
      activeBird: this.activeBird,
      extraBirds: this.extraBirds,
      countAlivePigs: this.countAlivePigs,
      addShake: this.addShake,
      addHitStop: this.addHitStop,
      triggerSlowMo: this.triggerSlowMo,
      onShotEvent: this.onShotEvent,
      spawnBurst: (x, y, color, count, shape, speed) =>
        this.particles.spawnBurst(x, y, color, count, shape, speed),
      spawnRing: (x, y, radius, maxRadius, alpha, color, opts) =>
        this.particles.spawnRing(x, y, radius, maxRadius, alpha, color, opts),
      spawnStreak: (x, y, angle, color, count, length) =>
        this.particles.spawnStreak(x, y, angle, color, count, length),
      onBlast: this.handleBlast,
      onObstacleHit: this.handleObstacleHit,
      addPopupScore: this.addPopupScore,
    };
  }

  private handleBlast = (x: number, y: number, radius: number, _isBarrel: boolean): void => {
    this.blastsTriggered++;
    // Snap any suspended platforms caught inside the blast radius
    for (let i = 0; i < this.platforms.length; i++) {
      const plat = this.platforms[i];
      if (plat.kind !== 'suspended' || plat.detached) continue;
      const dist = Math.hypot(plat.body.position.x - x, plat.body.position.y - y);
      if (dist < radius * 1.15) {
        this.detachSuspendedPlatform(plat);
      }
    }
  };

  private handleObstacleHit = (
    obsBody: Matter.Body,
    kind: 'bumper' | 'iron_pillar',
    bird: ActiveBirdEntity | null,
  ): void => {
    const obs = this.obstacles.find((o) => o.body.id === obsBody.id);
    if (!obs) return;
    obs.bounceTimer = 0.28;
    const ox = obsBody.position.x;
    const oy = obsBody.position.y;
    if (kind === 'bumper') {
      soundEngine.playImpact('glass', 0.85);
      this.particles.spawnRing(ox, oy, (obs.r ?? 24) * 0.7, (obs.r ?? 24) * 2.4, 0.9, '#f472b6', {
        lineWidth: 6,
        growSpeed: 15,
      });
      this.particles.spawnBurst(ox, oy, '#fbcfe8', 8, 'circle', 5.4);
      this.addShake(5);
      if (bird && bird.visible) {
        const dx = bird.body.position.x - ox;
        const dy = bird.body.position.y - oy;
        const d = Math.max(0.01, Math.hypot(dx, dy));
        const spd = Math.max(12, bird.body.speed * 1.15);
        Matter.Body.setVelocity(bird.body, {
          x: (dx / d) * spd + 1.5,
          y: (dy / d) * spd - 1.2,
        });
      }
    } else {
      soundEngine.playImpact('stone', 0.9);
      this.particles.spawnBurst(
        bird ? bird.body.position.x : ox,
        bird ? bird.body.position.y : oy,
        '#fde047',
        6,
        'ember',
        5.8,
      );
      this.addShake(6);
    }
  };

  private detachSuspendedPlatform(plat: PlatformEntity): void {
    if (plat.detached) return;
    plat.detached = true;
    plat.detachTimer = 0.6;
    Matter.Body.setStatic(plat.body, false);
    Matter.Sleeping.set(plat.body, false);
    Matter.Body.setVelocity(plat.body, { x: 0, y: 1.5 });
    this.collisions.wakeAll(this.getCollisionContext());
    soundEngine.playImpact('wood', 0.9);
    this.particles.spawnBurst(plat.body.position.x, plat.body.position.y - plat.h * 0.5, '#cbd5e1', 8, 'shard', 4.5);
    this.addShake(5);
    this.addPopupScore(300, plat.body.position.x, plat.body.position.y - 36, 'SNAPPED!', '#fde047', 1.12);
  }

  private initPhysics(): void {
    this.physics = Matter.Engine.create({
      enableSleeping: true,
      positionIterations: 8,
      velocityIterations: 6,
    });
    this.physics.gravity.x = 0;
    this.physics.gravity.y = 1.0;
    this.physics.gravity.scale = WORLD_2D.GRAVITY_SCALE;

    // Ground slab (top edge exactly at WORLD_2D.GROUND_Y!)
    const ground = Matter.Bodies.rectangle(
      WORLD_2D.WIDTH * 0.5,
      WORLD_2D.GROUND_Y + 60,
      WORLD_2D.WIDTH * 3,
      120,
      {
        isStatic: true,
        friction: 0.85,
        restitution: 0.25,
        label: 'ground',
      },
    );
    Matter.Composite.add(this.physics.world, ground);

    // Queue collisions safely — NEVER mutate world inside collisionStart!
    Matter.Events.on(this.physics, 'collisionStart', (event) => {
      if (
        this.state.phase === 'menu' ||
        this.state.phase === 'intro' ||
        this.state.phase === 'level_select'
      ) {
        return;
      }
      this.collisions.enqueuePairs(event.pairs);
    });
  }

  private clearLevel(): void {
    for (const plat of this.platforms) {
      Matter.Composite.remove(this.physics.world, plat.body);
    }
    for (const obs of this.obstacles) {
      Matter.Composite.remove(this.physics.world, obs.body);
    }
    for (const blk of this.blocks) {
      Matter.Composite.remove(this.physics.world, blk.body);
    }
    for (const pig of this.pigs) {
      Matter.Composite.remove(this.physics.world, pig.body);
    }
    if (this.activeBird) {
      Matter.Composite.remove(this.physics.world, this.activeBird.body);
      this.activeBird = null;
    }
    for (const eb of this.extraBirds) {
      if (eb.visible) {
        Matter.Composite.remove(this.physics.world, eb.body);
      }
    }

    this.platforms = [];
    this.obstacles = [];
    this.blocks = [];
    this.pigs = [];
    this.extraBirds = [];
    this.bodyToBlock.clear();
    this.bodyToPig.clear();
    this.collisions.resetQueue();
    this.collisions.resetCombo();
    this.particles.clear();
    this.shake = 0;
    this.hitStopTimer = 0;
    this.slingRecoil = 0;
    this.lastShotTrail = [];
    this.predictedTarget = 'none';
  }

  public loadLevel(
    levelId: number,
    targetPhase: GamePhase = 'intro',
    customBirds?: BirdType[] | null,
  ): void {
    this.clearLevel();
    const def = this.state.loadLevelState(levelId, targetPhase);
    soundEngine.setTheme(def.theme);
    if (customBirds && customBirds.length > 0) {
      const sanitized = dedupeBirdSquad(customBirds, def.birds.length);
      this.activeSquadOverride = sanitized.slice();
      this.birdsQueue = sanitized.slice();
    } else if (customBirds === null) {
      this.activeSquadOverride = null;
      this.birdsQueue = dedupeBirdSquad(def.birds, def.birds.length);
    } else {
      this.birdsQueue = dedupeBirdSquad(def.birds, def.birds.length);
    }
    this.birdsTotal = this.birdsQueue.length;
    this.birdsUsed = 0;
    this.abilitiesUsed = 0;
    this.blastsTriggered = 0;
    this.currentWindX = def.wind?.forceX ?? 0;
    this.shotFeedback = '';
    this.resetAim();

    if (def.platforms) {
      for (const pl of def.platforms) {
        this.spawnPlatform(pl);
      }
    }
    if (def.obstacles) {
      for (const ob of def.obstacles) {
        this.spawnObstacle(ob);
      }
    }
    for (const bd of def.blocks) {
      this.spawnBlock(bd.x, bd.y, bd.w, bd.h, bd.material, bd.angle ?? 0, bd.shape ?? 'rect');
    }
    for (const pd of def.pigs) {
      this.spawnPig(pd.x, pd.y, pd.type);
    }

    this.loadNextBird();
    this.pushHud(true);
  }

  private spawnPlatform(pl: PlatformDef): void {
    const body = Matter.Bodies.rectangle(pl.x, pl.topY + pl.h / 2, pl.w, pl.h, {
      isStatic: true,
      density: 0.005,
      friction: 0.9,
      restitution: 0.16,
      label: pl.kind === 'suspended' ? 'platform:suspended' : 'ground',
    });
    this.platforms.push({
      ...pl,
      body,
      baseX: pl.x,
      baseTopY: pl.topY,
      curX: pl.x,
      curTopY: pl.topY,
      detached: false,
      detachTimer: 0,
    });
    Matter.Composite.add(this.physics.world, body);
  }

  private spawnObstacle(ob: ObstacleDef): void {
    const body =
      ob.kind === 'bumper'
        ? Matter.Bodies.circle(ob.x, ob.y, ob.r ?? 24, {
            isStatic: true,
            restitution: 1.18,
            friction: 0.15,
            label: 'obstacle:bumper',
          })
        : Matter.Bodies.rectangle(ob.x, ob.y, ob.w ?? 24, ob.h ?? 150, {
            isStatic: true,
            restitution: 0.55,
            friction: 0.3,
            label: 'obstacle:iron_pillar',
          });
    this.obstacles.push({ ...ob, body, bounceTimer: 0 });
    Matter.Composite.add(this.physics.world, body);
  }

  private spawnBlock(
    x: number,
    y: number,
    w: number,
    h: number,
    material: BlockMaterial,
    angle: number,
    shape: BlockShape = 'rect',
  ): void {
    const densityMap: Record<BlockMaterial, number> = {
      wood: 0.0018,
      glass: 0.0011,
      stone: 0.0042,
      tnt: 0.0016,
      barrel: 0.0017,
    };
    const hpMap: Record<BlockMaterial, number> = {
      wood: 22,
      glass: 9,
      stone: 46,
      tnt: 7,
      barrel: 6,
    };
    const areaScale = Math.max(0.85, Math.sqrt((w * h) / 2200));
    const maxHp = hpMap[material] * areaScale;

    const body = Matter.Bodies.rectangle(x, y, w, h, {
      angle,
      density: densityMap[material],
      friction: material === 'glass' ? 0.35 : 0.72,
      restitution: material === 'glass' ? 0.14 : 0.08,
      frictionAir: 0.012,
      sleepThreshold: 75,
      label: `block:${material}`,
    });
    Matter.Sleeping.set(body, true);

    const entity: BlockEntity = {
      id: this.nextEntityId++,
      material,
      shape,
      body,
      w,
      h,
      hp: maxHp,
      maxHp,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    this.blocks.push(entity);
    this.bodyToBlock.set(body.id, entity);
    Matter.Composite.add(this.physics.world, body);
  }

  private spawnPig(x: number, y: number, type: PigType): void {
    const stats = PIG_STATS[type];
    const body = Matter.Bodies.circle(x, y, stats.radius, {
      density: stats.density,
      friction: 0.65,
      restitution: 0.22,
      frictionAir: 0.016,
      sleepThreshold: 75,
      label: `pig:${type}`,
    });
    Matter.Sleeping.set(body, true);

    const entity: PigEntity = {
      id: this.nextEntityId++,
      type,
      body,
      hp: stats.hp,
      maxHp: stats.hp,
      flashTimer: 0,
      destroyed: false,
      blinkTimer: 1.5 + Math.random() * 2.5,
      blinkDuration: 0,
    };
    this.pigs.push(entity);
    this.bodyToPig.set(body.id, entity);
    Matter.Composite.add(this.physics.world, body);
  }

  private countAlivePigs = (): number => {
    let alive = 0;
    for (let i = 0; i < this.pigs.length; i++) {
      if (!this.pigs[i].destroyed) alive++;
    }
    return alive;
  };

  private loadNextBird(): void {
    this.loadedBirdType = this.birdsQueue.shift() ?? null;
    this.input.centerPouch();
  }

  public startGame(levelId?: number, customBirds?: BirdType[]): void {
    soundEngine.unlock();
    this.loadLevel(levelId ?? this.state.level.id, 'intro', customBirds ?? null);
    soundEngine.startMusic();
  }

  public restartLevel(): void {
    soundEngine.unlock();
    this.loadLevel(this.state.level.id, 'aiming', this.activeSquadOverride);
    soundEngine.startMusic();
  }

  public nextLevel(): void {
    soundEngine.unlock();
    this.loadLevel(this.state.getNextLevelId(), 'intro', null);
    soundEngine.startMusic();
  }

  public openMenu(): void {
    this.state.phase = 'menu';
    this.resetAim();
    this.pushHud(true);
  }

  public openLevelSelect(): void {
    this.state.phase = 'level_select';
    this.resetAim();
    this.pushHud(true);
  }

  public resetAim(): void {
    this.input.resetAim();
    this.predictedTarget = 'none';
  }

  public togglePrecisionAim(): boolean {
    this.precisionAim = !this.precisionAim;
    this.pushHud(true);
    return this.precisionAim;
  }

  private launchBird(): void {
    if (!this.loadedBirdType) return;
    const pull = Math.hypot(
      WORLD_2D.SLING_X - this.input.pouchX,
      WORLD_2D.POUCH_Y - this.input.pouchY,
    );
    if (pull < WORLD_2D.MIN_PULL) {
      this.resetAim();
      return;
    }

    this.input.updateLaunchVector();
    const type = this.loadedBirdType;
    const meta = BIRD_META[type];
    this.loadedBirdType = null;
    this.particles.clearTrail();

    const body = Matter.Bodies.circle(this.input.pouchX, this.input.pouchY, meta.radius, {
      density: meta.density,
      restitution: 0.42,
      friction: 0.45,
      frictionAir: WORLD_2D.AIR_DRAG,
      label: `bird:${type}`,
    });
    Matter.Body.setVelocity(body, { x: this.input.launchVx, y: this.input.launchVy });
    Matter.Composite.add(this.physics.world, body);

    this.activeBird = {
      type,
      body,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
      slamActive: false,
      slamLanded: false,
      redFlareDone: false,
      launchAnimTimer: 0.34,
      abilityAnimTimer: 0,
      impactTimer: 0,
    };

    this.birdsUsed++;
    this.currentShotHitPig = false;
    this.currentShotHitBlock = false;
    this.currentShotHitTnt = false;
    this.currentShotAbilityUsed = false;
    this.currentShotMaxX = this.input.pouchX;
    this.predictedTarget = 'none';
    this.abilityFeedbackTimer = 0;
    this.abilityCallout = '';
    this.slingRecoil = 1;
    this.collisions.resetCombo();

    const powerRatio = Math.min(1, pull / WORLD_2D.MAX_PULL);
    soundEngine.playLaunch(powerRatio, type);
    this.abilities.spawnLaunchFX(
      type,
      this.input.pouchX,
      this.input.pouchY,
      this.input.launchVx,
      this.input.launchVy,
      powerRatio,
      {
        spawnBurst: (x, y, color, count, shape, speed) =>
          this.particles.spawnBurst(x, y, color, count, shape, speed),
        spawnRing: (x, y, radius, maxRadius, alpha, color, opts) =>
          this.particles.spawnRing(x, y, radius, maxRadius, alpha, color, opts),
        spawnStreak: (x, y, angle, color, count, length) =>
          this.particles.spawnStreak(x, y, angle, color, count, length),
      },
    );

    this.input.resetAfterLaunch();
    this.state.resetShotTimers();
    this.trailTimer = 0;
    this.state.phase = 'launched';
    this.pushHud(true);
  }

  public triggerBirdAbility(): void {
    const activated = this.abilities.tryActivate(this.state.phase, this.activeBird, {
      world: this.physics.world,
      addShake: this.addShake,
      addHitStop: this.addHitStop,
      spawnBurst: (x, y, color, count, shape, speed) =>
        this.particles.spawnBurst(x, y, color, count, shape, speed),
      spawnRing: (x, y, radius, maxRadius, alpha, color, opts) =>
        this.particles.spawnRing(x, y, radius, maxRadius, alpha, color, opts),
      spawnStreak: (x, y, angle, color, count, length) =>
        this.particles.spawnStreak(x, y, angle, color, count, length),
      triggerExplosion: (x, y, radius, strength, isTnt) =>
        this.collisions.triggerExplosion(
          x,
          y,
          radius,
          strength,
          isTnt,
          this.getCollisionContext(),
        ),
      spawnExtraBird: (type, x, y, vx, vy) => {
        const meta = BIRD_META[type];
        const body = Matter.Bodies.circle(x, y, meta.radius, {
          density: meta.density,
          restitution: 0.42,
          friction: 0.45,
          frictionAir: WORLD_2D.AIR_DRAG,
          label: `bird:${type}:extra`,
        });
        Matter.Body.setVelocity(body, { x: vx, y: vy });
        Matter.Composite.add(this.physics.world, body);
        this.extraBirds.push({
          type,
          body,
          abilityUsed: true,
          visible: true,
          autoBoomTimer: -1,
          spawnIndex: this.extraBirds.length + 1,
        });
      },
      spawnEgg: (x, y, vx, vy) => {
        const body = Matter.Bodies.circle(x, y, 14, {
          density: 0.0052,
          restitution: 0.2,
          friction: 0.4,
          frictionAir: 0.001,
          label: 'bird:egg',
        });
        Matter.Body.setVelocity(body, { x: vx, y: vy });
        Matter.Composite.add(this.physics.world, body);
        this.extraBirds.push({
          type: 'matilda',
          body,
          abilityUsed: true,
          visible: true,
          autoBoomTimer: -1,
          isEgg: true,
        });
      },
      applyRadialPush: (x, y, radius, forceX, forceY, damage = 0, liftMode = false) => {
        const colCtx = this.getCollisionContext();
        this.collisions.wakeAll(colCtx);
        for (const blk of this.blocks) {
          if (blk.destroyed) continue;
          const dx = blk.body.position.x - x;
          const dy = blk.body.position.y - y;
          const dist = Math.hypot(dx, dy);
          if (dist < radius && dist > 0.001) {
            Matter.Sleeping.set(blk.body, false);
            const falloff = 1 - dist / radius;
            if (liftMode) {
              Matter.Body.setVelocity(blk.body, {
                x: blk.body.velocity.x + (dx / dist) * 3.5 * falloff,
                y: -9.5 * falloff - 2.5,
              });
            } else {
              const f = falloff * forceX * Math.max(0.55, blk.body.mass * 0.22);
              Matter.Body.applyForce(blk.body, blk.body.position, {
                x: (dx / dist) * f,
                y: (dy / dist) * f - forceY * falloff * 0.12,
              });
            }
            if (damage > 0) this.collisions.damageBlock(blk, damage * falloff, colCtx);
          }
        }
        for (const pig of this.pigs) {
          if (pig.destroyed) continue;
          const dx = pig.body.position.x - x;
          const dy = pig.body.position.y - y;
          const dist = Math.hypot(dx, dy);
          if (dist < radius && dist > 0.001) {
            Matter.Sleeping.set(pig.body, false);
            const falloff = 1 - dist / radius;
            if (liftMode) {
              Matter.Body.setVelocity(pig.body, {
                x: (dx / dist) * 4.5 * falloff,
                y: -10.5 * falloff - 2,
              });
            }
            if (damage > 0) this.collisions.damagePig(pig, damage * falloff, colCtx);
          }
        }
      },
      addPopupScore: this.addPopupScore,
    });
    if (activated && this.activeBird) {
      this.abilitiesUsed++;
      this.currentShotAbilityUsed = true;
      this.abilityFeedbackTimer = 0.9;
      this.abilityCallout = this.abilities.getAbilityCallout(this.activeBird.type);
      this.pushHud(true);
    }
  }

  public applyHandInput(input: HandInputState): void {
    this.input.applyHandInput(input);
  }

  private worldToScreenX = (wx: number): number => {
    return (wx - this.camX) * this.camZoom + this.viewW * 0.5;
  };

  private worldToScreenY = (wy: number): number => {
    return (wy - this.camY) * this.camZoom + this.viewH * 0.5;
  };

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.viewW * 0.5) / this.camZoom + this.camX,
      y: (sy - this.viewH * 0.5) / this.camZoom + this.camY,
    };
  }

  private handleResize = (): void => {
    this.viewW = this.container.clientWidth || window.innerWidth;
    this.viewH = Math.max(1, this.container.clientHeight || window.innerHeight);
    const dprCap = GRAPHICS_CONFIG[this.settings.graphicsQuality].dprCap;
    this.dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
  };

  private handleVisibilityChange = (hidden: boolean): void => {
    this.tabHidden = hidden;
    if (this.tabHidden) {
      soundEngine.pauseMusic();
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else if (!this.disposed && !this.rafId) {
      soundEngine.resumeMusic();
      this.lastTs = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private updateCamera(rawDt: number): void {
    const baseZoom = Math.min(this.viewW / 1460, this.viewH / 760) * 1.02;
    let tx = 770;
    let ty = 400;
    let tz = baseZoom;

    if (this.state.phase === 'menu' || this.state.phase === 'level_select') {
      tx = 760 + Math.sin(this.elapsed * 0.25) * 120;
      ty = 385;
      tz = baseZoom * 1.02;
    } else if (this.state.phase === 'intro') {
      const stage = this.state.tickIntro(rawDt);
      if (stage === 'pan_fort') {
        tx = 1040;
        ty = 415;
        tz = baseZoom * 1.14;
      } else if (stage === 'pan_back') {
        tx = 760;
        ty = 400;
        tz = baseZoom;
      } else {
        this.pushHud(true);
      }
    } else if (this.state.phase === 'aiming') {
      tx = 760 - (this.input.isAiming ? (this.input.powerPct / 100) * 35 : 0);
      ty = 398;
      tz = baseZoom;
    } else if (this.state.phase === 'launched' && this.activeBird) {
      const bx = this.activeBird.body.position.x;
      const by = this.activeBird.body.position.y;
      tx = Math.max(660, Math.min(1060, bx + 120));
      ty = Math.max(320, Math.min(430, by + 40));
      tz = baseZoom * 1.08;
    } else if (this.state.phase === 'settling') {
      tx = 1020;
      ty = 410;
      tz = baseZoom * 1.1;
    } else if (this.state.phase === 'victory' || this.state.phase === 'failed') {
      tx = 1020;
      ty = 400;
      tz = baseZoom * 1.06;
    }

    const alpha = 1 - Math.exp(-4.2 * rawDt);
    this.camX += (tx - this.camX) * alpha;
    this.camY += (ty - this.camY) * alpha;
    this.camZoom += (tz - this.camZoom) * alpha;

    if (this.shake > 0.1) {
      this.shake *= Math.exp(-9 * rawDt);
    } else {
      this.shake = 0;
    }
  }

  private stepSimulation(simDt: number, rawDt: number): void {
    const fixedSec = WORLD_2D.STEP_MS / 1000;
    const windCfg = this.state.level.wind;
    if (windCfg) {
      this.currentWindX =
        windCfg.forceX + Math.sin(this.elapsed * (windCfg.gustSpeed ?? 1)) * (windCfg.gustAmp ?? 0);
    } else {
      this.currentWindX = 0;
    }

    this.accumulator = Math.min(this.accumulator + simDt, fixedSec * 4);

    while (this.accumulator >= fixedSec) {
      this.accumulator -= fixedSec;

      // Update moving platforms smoothly and carry resting bodies with them
      for (let i = 0; i < this.platforms.length; i++) {
        const pl = this.platforms[i];
        if (pl.kind === 'moving' && pl.motion) {
          const offset =
            Math.sin(this.elapsed * pl.motion.speed + (pl.motion.phase ?? 0)) * pl.motion.amplitude;
          const nextX = pl.motion.axis === 'x' ? pl.baseX + offset : pl.baseX;
          const nextTopY = pl.motion.axis === 'y' ? pl.baseTopY + offset : pl.baseTopY;
          const dx = nextX - pl.curX;
          const dy = nextTopY - pl.curTopY;
          if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
            const halfW = pl.w * 0.5 + 10;
            const prevTop = pl.curTopY;
            Matter.Body.setPosition(pl.body, { x: nextX, y: nextTopY + pl.h / 2 });
            Matter.Body.setVelocity(pl.body, { x: dx, y: dy });
            pl.curX = nextX;
            pl.curTopY = nextTopY;
            pl.x = nextX;
            pl.topY = nextTopY;

            // Carry blocks & pigs seated on top of the moving deck
            for (let bIdx = 0; bIdx < this.blocks.length; bIdx++) {
              const blk = this.blocks[bIdx];
              if (blk.destroyed) continue;
              const bx = blk.body.position.x;
              const bBot = blk.body.position.y + blk.h * 0.5;
              if (Math.abs(bx - nextX) <= halfW && bBot >= prevTop - 16 && bBot <= prevTop + 26) {
                Matter.Sleeping.set(blk.body, false);
                Matter.Body.translate(blk.body, { x: dx, y: dy });
              }
            }
            for (let pIdx = 0; pIdx < this.pigs.length; pIdx++) {
              const pig = this.pigs[pIdx];
              if (pig.destroyed) continue;
              const pr = PIG_STATS[pig.type].radius;
              const px = pig.body.position.x;
              const pBot = pig.body.position.y + pr;
              if (Math.abs(px - nextX) <= halfW && pBot >= prevTop - 16 && pBot <= prevTop + 26) {
                Matter.Sleeping.set(pig.body, false);
                Matter.Body.translate(pig.body, { x: dx, y: dy });
              }
            }
          }
        }
      }

      // Apply wind force to airborne birds during active flight
      if (this.currentWindX !== 0 && this.state.phase === 'launched') {
        if (this.activeBird && this.activeBird.visible) {
          Matter.Body.applyForce(this.activeBird.body, this.activeBird.body.position, {
            x: this.currentWindX * this.activeBird.body.mass * 0.35,
            y: 0,
          });
        }
        for (let i = 0; i < this.extraBirds.length; i++) {
          const eb = this.extraBirds[i];
          if (!eb.visible || eb.isEgg) continue;
          Matter.Body.applyForce(eb.body, eb.body.position, {
            x: this.currentWindX * eb.body.mass * 0.35,
            y: 0,
          });
        }
      }

      Matter.Engine.update(this.physics, WORLD_2D.STEP_MS);
      this.collisions.flush(this.getCollisionContext());
    }

    // Check if an airborne bird snaps a suspended platform's overhead cable
    if (this.state.phase === 'launched' && this.activeBird && this.activeBird.visible) {
      const bx = this.activeBird.body.position.x;
      const by = this.activeBird.body.position.y;
      const br = BIRD_META[this.activeBird.type].radius;
      for (let i = 0; i < this.platforms.length; i++) {
        const pl = this.platforms[i];
        if (pl.kind !== 'suspended' || pl.detached) continue;
        const anchorY = pl.anchorY ?? 40;
        const nearDeck =
          Math.abs(bx - pl.body.position.x) <= pl.w * 0.5 + br &&
          by >= pl.topY - br &&
          by <= pl.topY + pl.h + br;
        const nearCableLeft =
          Math.abs(bx - (pl.x - pl.w * 0.34)) <= br + 6 && by >= anchorY && by <= pl.topY;
        const nearCableRight =
          Math.abs(bx - (pl.x + pl.w * 0.34)) <= br + 6 && by >= anchorY && by <= pl.topY;
        if (nearDeck || nearCableLeft || nearCableRight) {
          this.detachSuspendedPlatform(pl);
        }
      }
    }

    // Update suspended platform visual positions once detached
    for (let i = 0; i < this.platforms.length; i++) {
      const pl = this.platforms[i];
      if (pl.detached) {
        pl.x = pl.body.position.x;
        pl.topY = pl.body.position.y - pl.h * 0.5;
        if (pl.detachTimer && pl.detachTimer > 0) {
          pl.detachTimer = Math.max(0, pl.detachTimer - rawDt);
        }
      }
    }
    for (let i = 0; i < this.obstacles.length; i++) {
      if (this.obstacles[i].bounceTimer > 0) {
        this.obstacles[i].bounceTimer = Math.max(0, this.obstacles[i].bounceTimer - rawDt);
      }
    }

    this.state.tickHint(rawDt);
    this.collisions.tickCombo(rawDt);
    if (this.slingRecoil > 0) {
      this.slingRecoil = Math.max(0, this.slingRecoil - rawDt * 2.8);
    }

    // Off-screen bounds cleanup & impact flash timers
    const colCtx = this.getCollisionContext();
    for (let i = 0; i < this.blocks.length; i++) {
      const blk = this.blocks[i];
      if (blk.destroyed) continue;
      if (blk.flashTimer > 0) blk.flashTimer = Math.max(0, blk.flashTimer - rawDt);
      if (blk.body.position.x > 1900 || blk.body.position.x < -300 || blk.body.position.y > 900) {
        this.collisions.destroyBlock(blk, false, colCtx);
      }
    }
    for (let i = 0; i < this.pigs.length; i++) {
      const pig = this.pigs[i];
      if (pig.destroyed) continue;
      if (pig.flashTimer > 0) pig.flashTimer = Math.max(0, pig.flashTimer - rawDt);
      pig.blinkTimer -= rawDt;
      if (pig.blinkTimer <= 0) {
        pig.blinkDuration = 0.14;
        pig.blinkTimer = 2.2 + Math.random() * 2.8;
      } else if (pig.blinkDuration > 0) {
        pig.blinkDuration -= rawDt;
      }
      if (pig.body.position.x > 1900 || pig.body.position.x < -250 || pig.body.position.y > 850) {
        this.collisions.damagePig(pig, 999, colCtx);
      }
    }

    if (this.abilityFeedbackTimer > 0) {
      this.abilityFeedbackTimer = Math.max(0, this.abilityFeedbackTimer - rawDt);
    }

    // Airborne animation timers, styled trail & special ability updates
    if (this.activeBird && this.activeBird.visible) {
      const b = this.activeBird;
      if ((b.launchAnimTimer ?? 0) > 0) {
        b.launchAnimTimer = Math.max(0, (b.launchAnimTimer ?? 0) - rawDt);
      }
      if ((b.abilityAnimTimer ?? 0) > 0) {
        b.abilityAnimTimer = Math.max(0, (b.abilityAnimTimer ?? 0) - rawDt);
      }
      if ((b.impactTimer ?? 0) > 0) {
        b.impactTimer = Math.max(0, (b.impactTimer ?? 0) - rawDt);
      }
      this.abilities.tickLoopDive(b, simDt, {
        spawnStreak: (x, y, angle, color, count, length) =>
          this.particles.spawnStreak(x, y, angle, color, count, length),
        spawnRing: (x, y, radius, maxRadius, alpha, color, opts) =>
          this.particles.spawnRing(x, y, radius, maxRadius, alpha, color, opts),
        addShake: this.addShake,
      });

      if (b.body.position.x > this.currentShotMaxX) {
        this.currentShotMaxX = b.body.position.x;
      }
      this.trailTimer += simDt;
      const trailGap = this.abilities.getTrailInterval(b);
      if (this.trailTimer > trailGap && b.body.speed > 3.2) {
        this.trailTimer = 0;
        const r =
          (b.type === 'terence' && b.abilityUsed ? 6 : 3.5) +
          (this.particles.trailDots.length % 2) * 2.5;
        const moveAngle = Math.atan2(b.body.velocity.y, b.body.velocity.x);
        this.particles.pushTrailDot(
          b.body.position.x,
          b.body.position.y,
          r,
          this.abilities.getTrailColor(b),
          this.abilities.getTrailStyle(b),
          moveAngle,
        );
      }
      this.abilities.tickAutoBoom(b, simDt, () => this.triggerBirdAbility());
    }

    for (let i = 0; i < this.extraBirds.length; i++) {
      const eb = this.extraBirds[i];
      if ((eb.impactTimer ?? 0) > 0) {
        eb.impactTimer = Math.max(0, (eb.impactTimer ?? 0) - rawDt);
      }
    }

    this.particles.update(simDt, rawDt, this.worldToScreenX, this.worldToScreenY);

    // Win/Lose/Next-bird state transitions
    if (this.state.phase === 'launched' || this.state.phase === 'settling') {
      const pigsAlive = this.countAlivePigs();
      const birdSpeed = this.activeBird && this.activeBird.visible ? this.activeBird.body.speed : 0;
      const activeEggFalling = this.extraBirds.some(
        (eb) => eb.visible && eb.isEgg && eb.body.position.y < 760,
      );
      const birdOut =
        !activeEggFalling &&
        (!this.activeBird ||
          !this.activeBird.visible ||
          this.activeBird.body.position.x > 1680 ||
          this.activeBird.body.position.x < -120 ||
          this.activeBird.body.position.y > 760);

      let movingBlocks = false;
      for (let i = 0; i < this.blocks.length; i++) {
        const bl = this.blocks[i];
        if (!bl.destroyed && bl.body.speed > 0.75) {
          movingBlocks = true;
          break;
        }
      }
      let movingPigs = false;
      if (!movingBlocks) {
        for (let i = 0; i < this.pigs.length; i++) {
          const pg = this.pigs[i];
          if (!pg.destroyed && pg.body.speed > 0.65) {
            movingPigs = true;
            break;
          }
        }
      }

      const outcome = this.state.evaluateShotEnd(
        rawDt,
        pigsAlive,
        birdSpeed,
        birdOut,
        movingBlocks,
        movingPigs,
        this.birdsQueue.length,
      );

      if (outcome === 'victory') {
        this.finishVictory();
      } else if (outcome === 'next_bird') {
        this.saveLastShotGhost();
        this.evaluateShotFeedback(this.activeBird?.type ?? null);
        if (this.activeBird && this.activeBird.visible) {
          Matter.Composite.remove(this.physics.world, this.activeBird.body);
        }
        for (const eb of this.extraBirds) {
          if (eb.visible) Matter.Composite.remove(this.physics.world, eb.body);
        }
        this.extraBirds = [];
        this.activeBird = null;
        this.loadNextBird();
        this.state.phase = 'aiming';
        this.pushHud(true);
      } else if (outcome === 'failed') {
        this.saveLastShotGhost();
        this.evaluateShotFeedback(this.activeBird?.type ?? null);
        this.state.markFailed();
        this.particles.spawnBurst(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y - 20, '#94a3b8', 10, 'circle', 3.2);
        soundEngine.playFail();
        this.pushHud(true);
      }
    }
  }

  private saveLastShotGhost(): void {
    const dots = this.particles.trailDots;
    if (dots.length < 2) return;
    const saved: Array<{ x: number; y: number }> = [];
    const stride = dots.length > 26 ? 2 : 1;
    for (let i = 0; i < dots.length; i += stride) {
      saved.push({ x: dots[i].x, y: dots[i].y });
    }
    this.lastShotTrail = saved;
  }

  private getFortBounds(): { minX: number; maxX: number } {
    let minX = 1400;
    let maxX = 800;
    for (let i = 0; i < this.blocks.length; i++) {
      const bl = this.blocks[i];
      if (bl.destroyed) continue;
      if (bl.body.position.x < minX) minX = bl.body.position.x;
      if (bl.body.position.x > maxX) maxX = bl.body.position.x;
    }
    for (let i = 0; i < this.pigs.length; i++) {
      const pg = this.pigs[i];
      if (pg.destroyed) continue;
      if (pg.body.position.x < minX) minX = pg.body.position.x;
      if (pg.body.position.x > maxX) maxX = pg.body.position.x;
    }
    return { minX, maxX };
  }

  private evaluateShotFeedback(birdType: BirdType | null): void {
    const { minX, maxX } = this.getFortBounds();
    let msg = '';
    if (this.currentShotHitTnt) {
      msg = 'TNT triggered — huge chain reaction!';
    } else if (this.currentShotHitPig) {
      msg = 'Direct hit on a pig!';
    } else if (!this.currentShotHitBlock) {
      if (this.currentShotMaxX < minX - 45) {
        msg = 'Too short — pull back farther or aim higher';
      } else if (this.currentShotMaxX > maxX + 80) {
        msg = 'Overshot — ease up on power or lower your arc';
      } else {
        msg = 'Narrow miss — compare against the dashed arc';
      }
    } else if (birdType && birdType !== 'red' && !this.currentShotAbilityUsed) {
      msg = `Tip: tap mid-air for ${BIRD_META[birdType].name}'s ${BIRD_META[birdType].abilityLabel}`;
    } else {
      msg = 'Solid strike — follow your dashed arc to finish';
    }
    this.shotFeedback = msg;
    this.state.setHint(msg, 2.2);
  }

  private countDestroyedBlocks(): number {
    let n = 0;
    for (let i = 0; i < this.blocks.length; i++) {
      if (this.blocks[i].destroyed) n++;
    }
    return n;
  }

  private evaluateBonusObjective(bonusBirdsOverride?: number): {
    label: string;
    achieved: boolean;
    reward: number;
    progressText?: string;
  } | undefined {
    const obj = this.state.level.bonusObjective;
    if (!obj) return undefined;
    const blocksTotal = this.blocks.length;
    const blocksDestroyed = this.countDestroyedBlocks();
    const destructionPct = blocksTotal > 0 ? Math.round((blocksDestroyed / blocksTotal) * 100) : 0;
    const remaining =
      bonusBirdsOverride ?? this.birdsQueue.length + (this.loadedBirdType ? 1 : 0);

    let achieved = false;
    let progressText = '';
    if (obj.type === 'save_bird') {
      achieved = remaining >= obj.target;
      progressText = `${remaining} left`;
    } else if (obj.type === 'destruction_pct') {
      achieved = destructionPct >= obj.target;
      progressText = `${destructionPct}%/${obj.target}%`;
    } else if (obj.type === 'trigger_blast') {
      achieved = this.blastsTriggered >= obj.target;
      progressText = `${this.blastsTriggered}/${obj.target}`;
    } else if (obj.type === 'use_ability') {
      achieved = this.abilitiesUsed >= obj.target;
      progressText = `${this.abilitiesUsed}/${obj.target}`;
    } else if (obj.type === 'one_shot') {
      achieved = this.birdsUsed <= 1;
      progressText = `${this.birdsUsed} used`;
    }

    return {
      label: obj.label,
      achieved,
      reward: obj.reward,
      progressText,
    };
  }

  private finishVictory(): void {
    const bonusBirds = this.birdsQueue.length + (this.loadedBirdType ? 1 : 0);
    const bonusStatus = this.evaluateBonusObjective(bonusBirds);
    const bonusComplete = Boolean(bonusStatus?.achieved);
    const bonusReward = bonusComplete ? (bonusStatus?.reward ?? 0) : 0;
    const result = this.state.finishVictory(bonusBirds, bonusComplete, bonusReward);
    if (result.alreadyVictory) return;

    // Celebratory particle burst over the cleared fort
    const cx = 1020;
    const cy = 360;
    if (result.starsEarned >= 1) {
      this.particles.spawnBurst(cx, cy, '#facc15', 18, 'rect', 7.5);
      this.particles.spawnBurst(cx - 120, cy + 20, '#38bdf8', 12, 'rect', 6.5);
      this.particles.spawnBurst(cx + 120, cy + 20, '#4ade80', 12, 'rect', 6.5);
    } else {
      this.particles.spawnBurst(cx, cy, '#e2e8f0', 14, 'circle', 5.2);
    }

    soundEngine.playVictory(result.starsEarned);
    this.pushHud(true);
  }

  private render(): void {
    this.predictedTarget = this.renderer.render(
      this.ctx,
      {
        dpr: this.dpr,
        viewW: this.viewW,
        viewH: this.viewH,
        camX: this.camX,
        camY: this.camY,
        camZoom: this.camZoom,
        shake: this.shake,
        elapsed: this.elapsed,
        phase: this.state.phase,
        theme: this.state.level.theme,
        platforms: this.platforms,
        obstacles: this.obstacles,
        windX: this.currentWindX,
        blocks: this.blocks,
        pigs: this.pigs,
        birdsQueue: this.birdsQueue,
        loadedBirdType: this.loadedBirdType,
        activeBird: this.activeBird,
        extraBirds: this.extraBirds,
        isAiming: this.input.isAiming,
        aimSource: this.input.aimSource,
        pouchX: this.input.pouchX,
        pouchY: this.input.pouchY,
        launchVx: this.input.launchVx,
        launchVy: this.input.launchVy,
        powerPct: this.input.powerPct,
        lastShotTrail: this.lastShotTrail,
        precisionAim: this.precisionAim,
        slingRecoil: this.slingRecoil,
        graphicsQuality: this.settings.graphicsQuality,
        highContrastAim: this.settings.highContrastAim,
      },
      this.particles,
    );
  }

  private birdsQueueEquals(prev: BirdType[]): boolean {
    if (prev.length !== this.birdsQueue.length) return false;
    for (let i = 0; i < prev.length; i++) {
      if (prev[i] !== this.birdsQueue[i]) return false;
    }
    return true;
  }

  private pushHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 55) return;

    const pigsAlive = this.countAlivePigs();
    const pigsTotal = this.pigs.length;
    const activeBird =
      this.state.phase === 'launched' ? (this.activeBird?.type ?? null) : this.loadedBirdType;
    const abilityReady = this.abilities.isAbilityReady(this.state.phase, this.activeBird);
    const slowMotion = this.state.isSlowMotionActive();
    const muted = soundEngine.isMuted();

    const blocksTotal = this.blocks.length;
    const blocksDestroyed = this.countDestroyedBlocks();

    const abilityState: 'none' | 'ready' | 'active' | 'used' =
      this.state.phase !== 'launched' || !this.activeBird || this.activeBird.isEgg
        ? 'none'
        : abilityReady
          ? 'ready'
          : this.abilityFeedbackTimer > 0
            ? 'active'
            : 'used';
    const abilityFeedbackPct =
      this.abilityFeedbackTimer > 0 ? Math.round((this.abilityFeedbackTimer / 0.9) * 100) : 0;
    const comboCount = this.collisions.getComboCount();
    const windSpeed = Math.round(this.currentWindX * 28000);
    const bonusObjective = this.evaluateBonusObjective();
    const curHand = this.input.handCursor;

    const prev = this.lastHudSnapshot;
    if (
      prev !== null &&
      prev.phase === this.state.phase &&
      prev.levelId === this.state.level.id &&
      prev.levelName === this.state.level.name &&
      prev.levelSubtitle === this.state.level.subtitle &&
      prev.theme === this.state.level.theme &&
      prev.score === this.state.score &&
      prev.bestScore === this.state.bestScore &&
      prev.pigsAlive === pigsAlive &&
      prev.pigsTotal === pigsTotal &&
      prev.activeBird === activeBird &&
      prev.abilityReady === abilityReady &&
      prev.abilityState === abilityState &&
      prev.abilityCallout === this.abilityCallout &&
      prev.abilityFeedbackPct === abilityFeedbackPct &&
      prev.isAiming === this.input.isAiming &&
      prev.aimSource === this.input.aimSource &&
      prev.powerPct === this.input.powerPct &&
      prev.pitchDeg === this.input.pitchDeg &&
      prev.slowMotion === slowMotion &&
      prev.starsEarned === this.state.starsEarned &&
      prev.bonusBirds === this.state.bonusBirds &&
      prev.isNewBest === this.state.isNewBest &&
      prev.muted === muted &&
      prev.progressHint === this.state.progressHint &&
      prev.blocksTotal === blocksTotal &&
      prev.blocksDestroyed === blocksDestroyed &&
      prev.birdsUsed === this.birdsUsed &&
      prev.birdsTotal === this.birdsTotal &&
      prev.abilitiesUsed === this.abilitiesUsed &&
      prev.predictedTarget === this.predictedTarget &&
      prev.shotFeedback === this.shotFeedback &&
      prev.precisionAim === this.precisionAim &&
      prev.comboCount === comboCount &&
      prev.windSpeed === windSpeed &&
      prev.bonusObjective?.achieved === bonusObjective?.achieved &&
      prev.bonusObjective?.progressText === bonusObjective?.progressText &&
      prev.handCursor.x === curHand.x &&
      prev.handCursor.y === curHand.y &&
      prev.handCursor.visible === curHand.visible &&
      prev.handCursor.pinching === curHand.pinching &&
      this.birdsQueueEquals(prev.birdsRemaining) &&
      this.particles.popupsEqual(prev.popups)
    ) {
      this.lastHudPush = now;
      return;
    }

    this.lastHudPush = now;

    const birdsRemaining =
      prev !== null && this.birdsQueueEquals(prev.birdsRemaining)
        ? prev.birdsRemaining
        : this.birdsQueue.slice();

    const popups =
      prev !== null && this.particles.popupsEqual(prev.popups)
        ? prev.popups
        : this.particles.snapshotPopups();

    const handCursor =
      prev !== null &&
      prev.handCursor.x === curHand.x &&
      prev.handCursor.y === curHand.y &&
      prev.handCursor.visible === curHand.visible &&
      prev.handCursor.pinching === curHand.pinching
        ? prev.handCursor
        : {
            x: curHand.x,
            y: curHand.y,
            visible: curHand.visible,
            pinching: curHand.pinching,
          };

    const snapshot: GameHudSnapshot = {
      phase: this.state.phase,
      levelId: this.state.level.id,
      levelName: this.state.level.name,
      levelSubtitle: this.state.level.subtitle,
      theme: this.state.level.theme,
      score: this.state.score,
      bestScore: this.state.bestScore,
      pigsAlive,
      pigsTotal,
      birdsRemaining,
      activeBird,
      abilityReady,
      isAiming: this.input.isAiming,
      aimSource: this.input.aimSource,
      powerPct: this.input.powerPct,
      yawDeg: 0,
      pitchDeg: this.input.pitchDeg,
      slowMotion,
      starsEarned: this.state.starsEarned,
      bonusBirds: this.state.bonusBirds,
      isNewBest: this.state.isNewBest,
      handCursor,
      popups,
      muted,
      progressHint: this.state.progressHint,
      blocksTotal,
      blocksDestroyed,
      birdsUsed: this.birdsUsed,
      birdsTotal: this.birdsTotal,
      abilitiesUsed: this.abilitiesUsed,
      predictedTarget: this.predictedTarget,
      shotFeedback: this.shotFeedback,
      abilityState,
      abilityCallout: this.abilityCallout,
      abilityFeedbackPct,
      precisionAim: this.precisionAim,
      comboCount,
      difficulty: this.state.level.difficulty,
      mechanicTag: this.state.level.mechanicTag,
      isChallenge: this.state.level.isChallenge,
      windSpeed,
      bonusObjective,
    };
    this.lastHudSnapshot = snapshot;
    this.onHudUpdate(snapshot);
  }

  private updateAdaptiveBudget(frameMs: number): void {
    this.emaFrameMs = this.emaFrameMs * 0.92 + frameMs * 0.08;
    if (this.emaFrameMs > 24 && this.adaptiveFactor > 0.5) {
      this.adaptiveFactor = Math.max(0.5, this.adaptiveFactor - 0.02);
      this.particles.setAdaptiveFactor(this.adaptiveFactor);
    } else if (this.emaFrameMs < 17.5 && this.adaptiveFactor < 1.0) {
      this.adaptiveFactor = Math.min(1.0, this.adaptiveFactor + 0.01);
      this.particles.setAdaptiveFactor(this.adaptiveFactor);
    }
  }

  private loop = (ts: number): void => {
    if (this.disposed || this.tabHidden) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);

    const deltaMs = ts - this.lastTs;
    const rawDt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    this.lastTs = ts;
    if (deltaMs > 0 && deltaMs < 120) {
      this.updateAdaptiveBudget(deltaMs);
    }

    // Brief hit-stop freeze-frame on heavy impacts for tactile punch
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      this.render();
      return;
    }

    const timeScale = this.state.tickSlowMo(rawDt);
    const simDt = rawDt * timeScale;
    this.elapsed += simDt;

    this.stepSimulation(simDt, rawDt);
    this.updateCamera(rawDt);
    this.render();
    this.pushHud(false);
  };

  public dispose(): void {
    this.disposed = true;
    soundEngine.stopMusic();
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.input.dispose();
    this.clearLevel();
    this.collisions.resetProfile();
    Matter.Engine.clear(this.physics);
  }
}
