import Matter from 'matter-js';
import { describe, expect, it, vi } from 'vitest';
import { BirdAbilitySystem, type BirdAbilityContext } from './BirdAbilitySystem';
import type { ActiveBirdEntity } from './CollisionSystem';

function makeContext(world: Matter.World): BirdAbilityContext {
  return {
    world,
    addShake: vi.fn(),
    addHitStop: vi.fn(),
    spawnBurst: vi.fn(),
    spawnRing: vi.fn(),
    spawnStreak: vi.fn(),
    triggerExplosion: vi.fn(),
    spawnExtraBird: vi.fn(),
    spawnEgg: vi.fn(),
    applyRadialPush: vi.fn(),
    addPopupScore: vi.fn(),
  };
}

describe('BirdAbilitySystem', () => {
  it('activates Red Battle Cry and Chuck superspeed dash once while ignoring repeated triggers', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const system = new BirdAbilitySystem();

    const redBody = Matter.Bodies.circle(0, 0, 22);
    Matter.Body.setVelocity(redBody, { x: 10, y: -2 });
    const red: ActiveBirdEntity = {
      type: 'red',
      body: redBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };
    expect(system.isAbilityReady('launched', red)).toBe(true);
    expect(system.tryActivate('launched', red, ctx)).toBe(true);
    expect(red.abilityUsed).toBe(true);
    expect(ctx.applyRadialPush).toHaveBeenCalledWith(0, 0, 156, 0.22, 0.08, 22, false);
    expect(system.tryActivate('launched', red, ctx)).toBe(false);

    const chuckBody = Matter.Bodies.circle(100, 100, 20);
    Matter.Body.setVelocity(chuckBody, { x: 10, y: -5 });
    const chuck: ActiveBirdEntity = {
      type: 'chuck',
      body: chuckBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };

    expect(system.isAbilityReady('launched', chuck)).toBe(true);
    expect(system.tryActivate('launched', chuck, ctx)).toBe(true);
    expect(chuck.abilityUsed).toBe(true);
    expect(chuck.body.velocity.x).toBeGreaterThanOrEqual(21);
    expect(ctx.spawnStreak).toHaveBeenCalled();
    expect(ctx.addPopupScore).toHaveBeenCalledTimes(2);

    expect(system.tryActivate('launched', chuck, ctx)).toBe(false);
    expect(ctx.addPopupScore).toHaveBeenCalledTimes(2);

    Matter.Engine.clear(engine);
  });

  it('detonates Bomb and removes its physics body when auto-boom fuse expires', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const system = new BirdAbilitySystem();

    const bombBody = Matter.Bodies.circle(300, 200, 25);
    Matter.Composite.add(engine.world, bombBody);
    const bomb: ActiveBirdEntity = {
      type: 'bomb',
      body: bombBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: 0.2,
    };

    const onDetonate = vi.fn(() => {
      system.tryActivate('launched', bomb, ctx);
    });

    system.tickAutoBoom(bomb, 0.1, onDetonate);
    expect(onDetonate).not.toHaveBeenCalled();

    system.tickAutoBoom(bomb, 0.15, onDetonate);
    expect(onDetonate).toHaveBeenCalledTimes(1);
    expect(bomb.visible).toBe(false);
    expect(ctx.spawnRing).toHaveBeenCalledTimes(2);
    expect(ctx.triggerExplosion).toHaveBeenCalledWith(300, 200, 195, 0.28, false);

    Matter.Engine.clear(engine);
  });

  it('splits The Blues into 3 birds and drops Matilda egg bomb', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const system = new BirdAbilitySystem();

    const bluesBody = Matter.Bodies.circle(250, 180, 16);
    Matter.Body.setVelocity(bluesBody, { x: 11, y: -2 });
    const blues: ActiveBirdEntity = {
      type: 'blues',
      body: bluesBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };
    expect(system.tryActivate('launched', blues, ctx)).toBe(true);
    expect(ctx.spawnExtraBird).toHaveBeenCalledTimes(2);

    const matildaBody = Matter.Bodies.circle(320, 160, 23);
    Matter.Body.setVelocity(matildaBody, { x: 9, y: 0 });
    const matilda: ActiveBirdEntity = {
      type: 'matilda',
      body: matildaBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };
    expect(system.tryActivate('launched', matilda, ctx)).toBe(true);
    expect(matilda.body.velocity.y).toBeLessThan(0);
    expect(ctx.spawnEgg).toHaveBeenCalledTimes(1);

    Matter.Engine.clear(engine);
  });

  it('activates Terence slam, Hal boomerang, Bubbles inflate, Stella lift, and Silver dive', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const system = new BirdAbilitySystem();

    const terenceBody = Matter.Bodies.circle(400, 180, 31);
    Matter.Body.setVelocity(terenceBody, { x: 10, y: -2 });
    const terence: ActiveBirdEntity = {
      type: 'terence',
      body: terenceBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };
    expect(system.tryActivate('launched', terence, ctx)).toBe(true);
    expect(terence.slamActive).toBe(true);
    expect(terence.body.velocity.y).toBe(21);

    const halBody = Matter.Bodies.circle(420, 180, 21);
    Matter.Body.setVelocity(halBody, { x: 12, y: 0 });
    const hal: ActiveBirdEntity = {
      type: 'hal',
      body: halBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };
    expect(system.tryActivate('launched', hal, ctx)).toBe(true);
    expect(hal.boomerangUsed).toBe(true);
    expect(hal.body.velocity.x).toBeLessThan(0);

    const bubblesBody = Matter.Bodies.circle(440, 180, 17);
    const bubbles: ActiveBirdEntity = {
      type: 'bubbles',
      body: bubblesBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };
    expect(system.tryActivate('launched', bubbles, ctx)).toBe(true);
    expect(bubbles.inflated).toBe(true);
    expect(ctx.applyRadialPush).toHaveBeenCalledWith(440, 180, 148, 0.2, 0.14, 24, false);

    const stellaBody = Matter.Bodies.circle(460, 180, 19);
    const stella: ActiveBirdEntity = {
      type: 'stella',
      body: stellaBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };
    expect(system.tryActivate('launched', stella, ctx)).toBe(true);
    expect(ctx.applyRadialPush).toHaveBeenCalledWith(460, 180, 168, 0.06, -0.22, 18, true);

    const silverBody = Matter.Bodies.circle(480, 160, 20);
    Matter.Body.setVelocity(silverBody, { x: 11, y: -1 });
    const silver: ActiveBirdEntity = {
      type: 'silver',
      body: silverBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };
    expect(system.tryActivate('launched', silver, ctx)).toBe(true);
    expect(silver.slamActive).toBe(true);
    expect(silver.body.velocity.y).toBeLessThan(0);
    system.tickLoopDive(silver, 0.25, ctx);
    expect(silver.loopDone).toBe(true);
    expect(silver.body.velocity.y).toBeGreaterThan(20);

    // Distinct flight trails & launch FX per character
    expect(system.getTrailStyle(stella)).toBe('bubble');
    expect(system.getTrailStyle(hal)).toBe('feather');
    expect(system.getTrailStyle(bubbles)).toBe('bubble');
    expect(system.getTrailStyle(silver)).toBe('dash');
    expect(system.getTrailStyle(terence)).toBe('ring');

    system.spawnLaunchFX('stella', 250, 480, 16, -8, 0.8, ctx);
    expect(ctx.spawnBurst).toHaveBeenCalledWith(250, 480, '#f9a8d4', 7, 'bubble', expect.any(Number));

    Matter.Engine.clear(engine);
  });
});
