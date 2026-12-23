import Matter from 'matter-js';
import { describe, expect, it, vi } from 'vitest';
import { createMockCanvas2DContext } from '../test/canvasMock';
import type { BlockEntity, PigEntity } from './CollisionSystem';
import { ParticleSystem } from './ParticleSystem';
import { Renderer2D, type SceneRenderInput } from './SceneRenderer2D';
import { WORLD_2D } from './types';

function makeInput(overrides: Partial<SceneRenderInput> = {}): SceneRenderInput {
  return {
    dpr: 1,
    viewW: 1280,
    viewH: 720,
    camX: 760,
    camY: 390,
    camZoom: 0.9,
    shake: 0,
    elapsed: 1.5,
    phase: 'aiming',
    theme: 'meadow',
    platforms: [],
    blocks: [],
    pigs: [],
    birdsQueue: ['chuck', 'blues'],
    loadedBirdType: 'red',
    activeBird: null,
    extraBirds: [],
    isAiming: false,
    aimSource: 'none',
    pouchX: WORLD_2D.SLING_X,
    pouchY: WORLD_2D.POUCH_Y,
    launchVx: 0,
    launchVy: 0,
    powerPct: 0,
    lastShotTrail: [],
    ...overrides,
  };
}

describe('Renderer2D', () => {
  it('detects trajectory hits accurately against pigs, blocks, platforms, ground, and open sky', () => {
    const renderer = new Renderer2D();
    const pigBody = Matter.Bodies.circle(900, 480, 21);
    const pig: PigEntity = {
      id: 1,
      type: 'scout',
      body: pigBody,
      hp: 20,
      maxHp: 20,
      flashTimer: 0,
      destroyed: false,
      blinkTimer: 2,
      blinkDuration: 0,
    };

    const blkBody = Matter.Bodies.rectangle(1050, 520, 48, 48);
    const blk: BlockEntity = {
      id: 2,
      material: 'glass',
      body: blkBody,
      w: 48,
      h: 48,
      hp: 20,
      maxHp: 20,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };

    const platforms = [{ x: 1200, topY: 400, w: 120, h: 40, kind: 'island' as const }];

    expect(renderer.detectTrajectoryHit(900, 480, 20, [pig], [blk], platforms)).toBe('pig');
    expect(renderer.detectTrajectoryHit(1050, 520, 20, [pig], [blk], platforms)).toBe('glass');
    expect(renderer.detectTrajectoryHit(1200, 415, 20, [pig], [blk], platforms)).toBe('ground');
    expect(
      renderer.detectTrajectoryHit(500, WORLD_2D.GROUND_Y - 5, 20, [pig], [blk], platforms),
    ).toBe('ground');
    expect(renderer.detectTrajectoryHit(500, 120, 20, [pig], [blk], platforms)).toBeNull();
  });

  it('renders scene elements, updates predicted target while aiming, and delegates particles', () => {
    const renderer = new Renderer2D();
    const ctx = createMockCanvas2DContext();
    const particles = new ParticleSystem();
    const trailSpy = vi.spyOn(particles, 'renderTrail');
    const ringsSpy = vi.spyOn(particles, 'renderRings');
    const particlesSpy = vi.spyOn(particles, 'renderParticles');

    const idleTarget = renderer.render(ctx, makeInput(), particles);
    expect(idleTarget).toBe('none');
    expect(trailSpy).toHaveBeenCalledTimes(1);
    expect(ringsSpy).toHaveBeenCalledTimes(1);
    expect(particlesSpy).toHaveBeenCalledTimes(1);

    const aimingTarget = renderer.render(
      ctx,
      makeInput({
        isAiming: true,
        aimSource: 'mouse',
        pouchX: WORLD_2D.SLING_X - 80,
        pouchY: WORLD_2D.POUCH_Y + 30,
        launchVx: 14,
        launchVy: -6,
        powerPct: 72,
      }),
      particles,
    );
    expect(aimingTarget).toBe('ground');
  });

  it('supports precisionAim, slingRecoil, and target-aware trajectory prediction', () => {
    const renderer = new Renderer2D();
    const ctx = createMockCanvas2DContext();
    const particles = new ParticleSystem();

    const tntBody = Matter.Bodies.rectangle(580, 410, 48, 48);
    const tntBlock: BlockEntity = {
      id: 3,
      material: 'tnt',
      body: tntBody,
      w: 48,
      h: 48,
      hp: 7,
      maxHp: 7,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };

    const target = renderer.render(
      ctx,
      makeInput({
        isAiming: true,
        aimSource: 'mouse',
        precisionAim: true,
        loadedBirdType: 'blues',
        pouchX: WORLD_2D.SLING_X - 75,
        pouchY: WORLD_2D.POUCH_Y + 25,
        launchVx: 13.5,
        launchVy: -4.5,
        powerPct: 68,
        blocks: [tntBlock],
      }),
      particles,
    );
    expect(['tnt', 'ground', 'none']).toContain(target);

    // Post-launch recoil oscillation should render cleanly when not aiming
    const idleAfterLaunch = renderer.render(
      ctx,
      makeInput({
        isAiming: false,
        slingRecoil: 0.65,
        loadedBirdType: null,
        phase: 'launched',
      }),
      particles,
    );
    expect(idleAfterLaunch).toBe('none');
  });

  it('supports highContrastAim and skips wind streaks on low graphics quality', () => {
    const renderer = new Renderer2D();
    const ctxLow = createMockCanvas2DContext();
    const ctxHigh = createMockCanvas2DContext();
    const particles = new ParticleSystem();

    const strokeSpyLow = vi.spyOn(ctxLow, 'stroke');
    renderer.render(
      ctxLow,
      makeInput({
        windX: 0.0004,
        graphicsQuality: 'low',
        isAiming: true,
        highContrastAim: true,
        pouchX: WORLD_2D.SLING_X - 60,
        pouchY: WORLD_2D.POUCH_Y + 20,
        launchVx: 12,
        launchVy: -5,
        powerPct: 55,
      }),
      particles,
    );

    const strokeSpyHigh = vi.spyOn(ctxHigh, 'stroke');
    renderer.render(
      ctxHigh,
      makeInput({
        windX: 0.0004,
        graphicsQuality: 'high',
        isAiming: true,
        highContrastAim: true,
        pouchX: WORLD_2D.SLING_X - 60,
        pouchY: WORLD_2D.POUCH_Y + 20,
        launchVx: 12,
        launchVy: -5,
        powerPct: 55,
      }),
      particles,
    );

    // High quality draws extra wind streak strokes compared to low quality
    expect(strokeSpyHigh.mock.calls.length).toBeGreaterThan(strokeSpyLow.mock.calls.length);
  });
});

