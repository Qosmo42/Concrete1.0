import Matter from 'matter-js';
import { describe, expect, it, vi } from 'vitest';
import {
  CollisionSystem,
  type BlockEntity,
  type CollisionContext,
  type PigEntity,
} from './CollisionSystem';

function makeContext(world: Matter.World) {
  const ctx: CollisionContext = {
    world,
    blocks: [],
    pigs: [],
    bodyToBlock: new Map(),
    bodyToPig: new Map(),
    activeBird: null,
    countAlivePigs: () => ctx.pigs.filter((p) => !p.destroyed).length,
    addShake: vi.fn(),
    triggerSlowMo: vi.fn(),
    spawnBurst: vi.fn(),
    spawnRing: vi.fn(),
    addPopupScore: vi.fn(),
  };
  return ctx;
}

describe('CollisionSystem', () => {
  it('filters slow contacts and processes fast queued collisions after update', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const blkBody = Matter.Bodies.rectangle(100, 100, 40, 40);
    const groundBody = Matter.Bodies.rectangle(100, 140, 200, 20, { isStatic: true });
    Matter.Composite.add(engine.world, [blkBody, groundBody]);

    const block: BlockEntity = {
      id: 1,
      material: 'wood',
      body: blkBody,
      w: 40,
      h: 40,
      hp: 20,
      maxHp: 20,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(block);
    ctx.bodyToBlock.set(blkBody.id, block);

    // Slow contact below threshold should be ignored
    Matter.Body.setVelocity(blkBody, { x: 0.5, y: 0 });
    collisions.enqueuePairs([{ bodyA: blkBody, bodyB: groundBody } as Matter.Pair]);
    collisions.flush(ctx);
    expect(block.hp).toBe(20);

    // Fast contact should damage the block and advance damageStage
    Matter.Body.setVelocity(blkBody, { x: 8, y: 0 });
    collisions.enqueuePairs([{ bodyA: blkBody, bodyB: groundBody } as Matter.Pair]);
    collisions.flush(ctx);
    expect(block.hp).toBeLessThan(20);
    expect(block.damageStage).toBeGreaterThanOrEqual(1);

    Matter.Engine.clear(engine);
  });

  it('destroys a pig on lethal damage, awards score, and triggers slow motion when last pig falls', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const pigBody = Matter.Bodies.circle(200, 200, 21);
    Matter.Composite.add(engine.world, pigBody);

    const pig: PigEntity = {
      id: 2,
      type: 'scout',
      body: pigBody,
      hp: 20,
      maxHp: 20,
      flashTimer: 0,
      destroyed: false,
      blinkTimer: 1,
      blinkDuration: 0,
    };
    ctx.pigs.push(pig);
    ctx.bodyToPig.set(pigBody.id, pig);

    collisions.damagePig(pig, 30, ctx);

    expect(pig.destroyed).toBe(true);
    expect(ctx.bodyToPig.size).toBe(0);
    expect(ctx.addPopupScore).toHaveBeenCalledWith(3000, 200, 200, '+3000', '#86efac', 1.08);
    expect(ctx.triggerSlowMo).toHaveBeenCalledWith(1.5, true);

    Matter.Engine.clear(engine);
  });

  it('spawns a wide ground dust ring when Terence slams into the ground', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const terenceBody = Matter.Bodies.circle(500, 590, 31);
    const groundBody = Matter.Bodies.rectangle(500, 680, 1000, 120, {
      isStatic: true,
      label: 'ground',
    });
    Matter.Composite.add(engine.world, [terenceBody, groundBody]);

    ctx.activeBird = {
      type: 'terence',
      body: terenceBody,
      abilityUsed: true,
      visible: true,
      autoBoomTimer: -1,
      slamActive: true,
      slamLanded: false,
    };

    collisions.processCollision(terenceBody, groundBody, 14, ctx);

    expect(ctx.activeBird.slamLanded).toBe(true);
    expect(ctx.activeBird.slamActive).toBe(false);
    expect(ctx.spawnRing).toHaveBeenCalledWith(
      500,
      612,
      18,
      168,
      0.92,
      '#e2e8f0',
      expect.objectContaining({ scaleY: 0.34 }),
    );
    expect(ctx.spawnBurst).toHaveBeenCalledWith(500, 608, '#d6d3d1', 16, 'dust', 6.5);

    Matter.Engine.clear(engine);
  });

  it('applies bonus glass damage for The Blues and detonates Matilda eggs on impact', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const glassBody = Matter.Bodies.rectangle(300, 300, 20, 80);
    const bluesBody = Matter.Bodies.circle(275, 300, 16);
    Matter.Composite.add(engine.world, [glassBody, bluesBody]);

    const glassBlock: BlockEntity = {
      id: 9,
      material: 'glass',
      body: glassBody,
      w: 20,
      h: 80,
      hp: 40,
      maxHp: 40,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(glassBlock);
    ctx.bodyToBlock.set(glassBody.id, glassBlock);
    ctx.activeBird = {
      type: 'blues',
      body: bluesBody,
      abilityUsed: true,
      visible: true,
      autoBoomTimer: -1,
    };

    collisions.processCollision(bluesBody, glassBody, 6, ctx);
    expect(glassBlock.destroyed).toBe(true);

    const eggBody = Matter.Bodies.circle(400, 500, 14);
    const groundBody = Matter.Bodies.rectangle(400, 680, 1000, 120, {
      isStatic: true,
      label: 'ground',
    });
    Matter.Composite.add(engine.world, [eggBody, groundBody]);
    const egg: NonNullable<CollisionContext['extraBirds']>[number] = {
      type: 'matilda',
      body: eggBody,
      abilityUsed: true,
      visible: true,
      autoBoomTimer: -1,
      isEgg: true,
    };
    ctx.extraBirds = [egg];

    collisions.processCollision(eggBody, groundBody, 10, ctx);
    expect(egg.visible).toBe(false);
    expect(ctx.addPopupScore).toHaveBeenCalledWith(250, 400, 500, 'EGG BOOM!', '#fef3c7', 1.24);

    Matter.Engine.clear(engine);
  });

  it('wakes sleeping upper blocks so they fall under gravity when their support is destroyed', () => {
    const engine = Matter.Engine.create({ enableSleeping: true });
    engine.gravity.y = 1;
    engine.gravity.scale = 0.001;
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const groundBody = Matter.Bodies.rectangle(500, 680, 1200, 120, {
      isStatic: true,
      label: 'ground',
    });
    const lowerBody = Matter.Bodies.rectangle(500, 580, 80, 80);
    const upperBody = Matter.Bodies.rectangle(500, 500, 80, 80);
    Matter.Sleeping.set(lowerBody, true);
    Matter.Sleeping.set(upperBody, true);
    Matter.Composite.add(engine.world, [groundBody, lowerBody, upperBody]);

    const lowerBlock: BlockEntity = {
      id: 10,
      material: 'wood',
      body: lowerBody,
      w: 80,
      h: 80,
      hp: 20,
      maxHp: 20,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    const upperBlock: BlockEntity = {
      id: 11,
      material: 'stone',
      body: upperBody,
      w: 80,
      h: 80,
      hp: 40,
      maxHp: 40,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(lowerBlock, upperBlock);
    ctx.bodyToBlock.set(lowerBody.id, lowerBlock);
    ctx.bodyToBlock.set(upperBody.id, upperBlock);

    const initialY = upperBody.position.y;
    collisions.destroyBlock(lowerBlock, true, ctx);

    expect(upperBody.isSleeping).toBe(false);

    for (let i = 0; i < 30; i++) {
      Matter.Engine.update(engine, 1000 / 60);
    }

    expect(upperBody.position.y).toBeGreaterThan(initialY + 20);

    Matter.Engine.clear(engine);
  });

  it('tracks collapse combos with escalating score multipliers and emits glass_shard debris', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const makeGlass = (id: number, x: number): BlockEntity => {
      const body = Matter.Bodies.rectangle(x, 400, 30, 30);
      Matter.Composite.add(engine.world, body);
      const blk: BlockEntity = {
        id,
        material: 'glass',
        body,
        w: 30,
        h: 30,
        hp: 10,
        maxHp: 10,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      };
      ctx.blocks.push(blk);
      ctx.bodyToBlock.set(body.id, blk);
      return blk;
    };

    const g1 = makeGlass(1, 300);
    const g2 = makeGlass(2, 340);
    const g3 = makeGlass(3, 380);
    const g4 = makeGlass(4, 420);

    collisions.destroyBlock(g1, true, ctx);
    collisions.destroyBlock(g2, true, ctx);
    collisions.destroyBlock(g3, true, ctx);
    collisions.destroyBlock(g4, true, ctx);

    expect(collisions.getComboCount()).toBe(4);
    expect(ctx.spawnBurst).toHaveBeenCalledWith(300, 400, '#7dd3fc', 8, 'glass_shard', 6.4);
    // 1st glass = 250 (1x), 4th glass = 500 (2x) with COLLAPSE ×4! popup
    expect(ctx.addPopupScore).toHaveBeenCalledWith(500, 420, 400, 'COLLAPSE ×4! +500', '#fb923c', 1.18);

    collisions.tickCombo(2.0);
    expect(collisions.getComboCount()).toBe(0);

    Matter.Engine.clear(engine);
  });

  it('triggers TNT chain reactions safely with soot plumes and radial blast streaks', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    ctx.spawnStreak = vi.fn();
    ctx.addHitStop = vi.fn();
    const collisions = new CollisionSystem();

    const makeTnt = (id: number, x: number): BlockEntity => {
      const body = Matter.Bodies.rectangle(x, 500, 42, 42);
      Matter.Composite.add(engine.world, body);
      const blk: BlockEntity = {
        id,
        material: 'tnt',
        body,
        w: 42,
        h: 42,
        hp: 7,
        maxHp: 7,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      };
      ctx.blocks.push(blk);
      ctx.bodyToBlock.set(body.id, blk);
      return blk;
    };

    const t1 = makeTnt(1, 500);
    const t2 = makeTnt(2, 560);

    collisions.destroyBlock(t1, true, ctx);

    expect(t1.destroyed).toBe(true);
    expect(t2.destroyed).toBe(true);
    expect(ctx.addHitStop).toHaveBeenCalled();
    expect(ctx.spawnStreak).toHaveBeenCalled();
    expect(ctx.spawnBurst).toHaveBeenCalledWith(500, 500, '#1e293b', 9, 'dust', 4.8);

    Matter.Engine.clear(engine);
  });

  it('detonates explosive barrels with wider radius and dispatches onBlast and onObstacleHit hooks', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    ctx.onBlast = vi.fn();
    ctx.onObstacleHit = vi.fn();
    const collisions = new CollisionSystem();

    const barrelBody = Matter.Bodies.rectangle(600, 500, 38, 46);
    Matter.Composite.add(engine.world, barrelBody);
    const barrel: BlockEntity = {
      id: 42,
      material: 'barrel',
      body: barrelBody,
      w: 38,
      h: 46,
      hp: 6,
      maxHp: 6,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(barrel);
    ctx.bodyToBlock.set(barrelBody.id, barrel);

    collisions.destroyBlock(barrel, true, ctx);
    expect(barrel.destroyed).toBe(true);
    expect(ctx.onBlast).toHaveBeenCalledWith(600, 500, 215, true);
    expect(ctx.addPopupScore).toHaveBeenCalledWith(1800, 600, 500, 'BARREL BOOM! +1800', '#f97316', 1.32);

    const birdBody = Matter.Bodies.circle(400, 400, 20);
    const bumperBody = Matter.Bodies.circle(420, 400, 24, { isStatic: true, label: 'obstacle:bumper' });
    ctx.activeBird = {
      type: 'red',
      body: birdBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };
    collisions.processCollision(birdBody, bumperBody, 8, ctx);
    expect(ctx.onObstacleHit).toHaveBeenCalledWith(bumperBody, 'bumper', ctx.activeBird);

    Matter.Engine.clear(engine);
  });

  it('tracks rolling physics collision flush profiling metrics and supports reset', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const bodyA = Matter.Bodies.rectangle(100, 100, 40, 40);
    const bodyB = Matter.Bodies.rectangle(100, 140, 200, 20, { isStatic: true });
    Matter.Body.setVelocity(bodyA, { x: 10, y: 0 });
    collisions.enqueuePairs([{ bodyA, bodyB } as Matter.Pair]);
    collisions.flush(ctx);

    const prof = collisions.getProfileSnapshot();
    expect(prof.flushCount).toBe(1);
    expect(prof.totalProcessed).toBe(1);
    expect(prof.lastBatchCount).toBe(1);
    expect(prof.lastFlushMs).toBeGreaterThanOrEqual(0);
    expect(prof.maxFlushMs).toBeGreaterThanOrEqual(prof.avgFlushMs);

    collisions.resetProfile();
    expect(collisions.getProfileSnapshot().flushCount).toBe(0);
    Matter.Engine.clear(engine);
  });
});

