import { beforeEach, describe, expect, it } from 'vitest';
import {
  LEVELS,
  dedupeBirdSquad,
  isLevelUnlocked,
  loadProgress,
  saveLevelProgress,
} from './levels';
import { PIG_STATS, WORLD_2D } from './types';

const STORAGE_KEY = 'featherfling2d_progress_v1';

describe('level progress & unlock rules', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('saves progress when a level is completed', () => {
    const saved = saveLevelProgress(1, 2, 12500);
    expect(saved[1]).toEqual({
      stars: 2,
      bestScore: 12500,
      completed: true,
    });

    const reloaded = loadProgress();
    expect(reloaded[1]).toEqual({
      stars: 2,
      bestScore: 12500,
      completed: true,
    });
  });

  it('unlocks the next level when completed with zero stars', () => {
    saveLevelProgress(1, 0, 2400);
    const progress = loadProgress();

    expect(progress[1]?.stars).toBe(0);
    expect(progress[1]?.completed).toBe(true);
    expect(isLevelUnlocked(2, progress)).toBe(true);
    expect(isLevelUnlocked(3, progress)).toBe(false);
  });

  it('preserves higher best score and star count across replays', () => {
    saveLevelProgress(1, 3, 19000);
    saveLevelProgress(1, 1, 8000);

    const progress = loadProgress();
    expect(progress[1]).toEqual({
      stars: 3,
      bestScore: 19000,
      completed: true,
    });
  });

  it('filters malformed or out-of-range localStorage progress entries', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        '1': { stars: 99, bestScore: 14500.8, completed: true },
        '2': { stars: -2, bestScore: -100 },
        '999': { stars: 3, bestScore: 50000 },
        abc: { stars: 2, bestScore: 10000 },
        '3': { stars: 'two', bestScore: 10000 },
        '4': { stars: 2, bestScore: 10000, completed: 'yes' },
        '5': null,
      }),
    );

    const progress = loadProgress();
    expect(progress[1]).toEqual({ stars: 3, bestScore: 14500, completed: true });
    expect(progress[2]).toEqual({ stars: 0, bestScore: 0 });
    expect(progress[3]).toBeUndefined();
    expect(progress[4]).toBeUndefined();
    expect(progress[5]).toBeUndefined();
    expect(progress[999]).toBeUndefined();
  });

  it('keeps level 1 unlocked by default and ignores invalid save IDs', () => {
    expect(isLevelUnlocked(1, {})).toBe(true);
    expect(isLevelUnlocked(2, {})).toBe(false);

    const saved = saveLevelProgress(LEVELS.length + 5, 3, 99999);
    expect(Object.keys(saved)).toHaveLength(0);
  });

  it('defines strictly unique birds in every level and deduplicates custom squads', () => {
    for (const level of LEVELS) {
      expect(new Set(level.birds).size).toBe(level.birds.length);
      expect(level.birds.length).toBeLessThanOrEqual(4);
    }

    expect(dedupeBirdSquad(['bomb', 'bomb', 'terence', 'bomb'], 3)).toEqual([
      'bomb',
      'terence',
      'red',
    ]);
  });

  it('keeps every pig reachable from the slingshot and every block/pig properly supported', () => {
    const gPerStep = WORLD_2D.GRAVITY_SCALE * WORLD_2D.STEP_MS * WORLD_2D.STEP_MS;
    const drag = 1 - WORLD_2D.AIR_DRAG;

    function bestTrajectoryDistance(targetX: number, targetY: number, pullFrac: number): number {
      const speed = WORLD_2D.MAX_PULL * pullFrac * WORLD_2D.LAUNCH_SPEED_SCALE;
      let best = Infinity;
      for (let deg = -5; deg <= 78; deg += 0.5) {
        const rad = (deg * Math.PI) / 180;
        let x = WORLD_2D.SLING_X;
        let y = WORLD_2D.POUCH_Y;
        let vx = Math.cos(rad) * speed;
        let vy = -Math.sin(rad) * speed;
        for (let step = 0; step < 300; step++) {
          vx *= drag;
          vy = vy * drag + gPerStep;
          x += vx;
          y += vy;
          const d = Math.hypot(x - targetX, y - targetY);
          if (d < best) best = d;
          if (y > WORLD_2D.GROUND_Y + 20 || x > 2000) break;
        }
      }
      return best;
    }

    for (const level of LEVELS) {
      const plats = (level.platforms ?? []).map((pl) => ({
        left: pl.x - pl.w / 2,
        right: pl.x + pl.w / 2,
        top: pl.topY,
        bottom: pl.topY + pl.h,
      }));
      const blocks = level.blocks.map((blk, idx) => ({
        idx,
        left: blk.x - blk.w / 2,
        right: blk.x + blk.w / 2,
        top: blk.y - blk.h / 2,
        bottom: blk.y + blk.h / 2,
      }));

      for (const pig of level.pigs) {
        const r = PIG_STATS[pig.type].radius;
        expect(
          bestTrajectoryDistance(pig.x, pig.y, 1.0),
          `Level ${level.id} (${level.name}) pig at (${pig.x}, ${pig.y}) should be reachable at full pull`,
        ).toBeLessThanOrEqual(28);
        expect(
          bestTrajectoryDistance(pig.x, pig.y, 0.88),
          `Level ${level.id} (${level.name}) pig at (${pig.x}, ${pig.y}) should be reachable at 88% pull`,
        ).toBeLessThanOrEqual(32);

        const bottom = pig.y + r;
        const supported =
          Math.abs(bottom - WORLD_2D.GROUND_Y) <= 4 ||
          plats.some(
            (pl) => Math.abs(bottom - pl.top) <= 5 && pig.x >= pl.left + 2 && pig.x <= pl.right - 2,
          ) ||
          blocks.some(
            (blk) => Math.abs(bottom - blk.top) <= 5 && pig.x >= blk.left + 2 && pig.x <= blk.right - 2,
          );
        expect(
          supported,
          `Level ${level.id} (${level.name}) pig at (${pig.x}, ${pig.y}) must be supported`,
        ).toBe(true);
      }

      for (const blk of blocks) {
        const onGround = Math.abs(blk.bottom - WORLD_2D.GROUND_Y) <= 3;
        const onPlat = plats.some(
          (pl) =>
            Math.abs(blk.bottom - pl.top) <= 4 &&
            Math.min(blk.right, pl.right) - Math.max(blk.left, pl.left) >= 6,
        );
        const onBlock = blocks.some(
          (other) =>
            other.idx !== blk.idx &&
            Math.abs(blk.bottom - other.top) <= 4 &&
            Math.min(blk.right, other.right) - Math.max(blk.left, other.left) >= 6,
        );
        expect(
          onGround || onPlat || onBlock,
          `Level ${level.id} (${level.name}) block #${blk.idx} must be supported`,
        ).toBe(true);
      }
    }
  });

  it('classifies all 10 levels into difficulty tiers and covers every Track 4 mechanic', () => {
    expect(LEVELS).toHaveLength(10);

    const tiers = new Set(LEVELS.map((l) => l.difficulty));
    expect(tiers.has('easy')).toBe(true);
    expect(tiers.has('intermediate')).toBe(true);
    expect(tiers.has('advanced')).toBe(true);

    for (const lvl of LEVELS) {
      expect(lvl.mechanicTag.trim().length).toBeGreaterThan(0);
      expect(lvl.bonusObjective).toBeDefined();
      expect(lvl.bonusObjective!.reward).toBeGreaterThan(0);
    }

    expect(LEVELS.some((l) => l.platforms?.some((p) => p.kind === 'moving'))).toBe(true);
    expect(LEVELS.some((l) => l.platforms?.some((p) => p.kind === 'suspended'))).toBe(true);
    expect(LEVELS.some((l) => l.blocks.some((b) => b.material === 'barrel'))).toBe(true);
    expect(LEVELS.some((l) => Boolean(l.wind))).toBe(true);
    expect(LEVELS.some((l) => (l.obstacles?.length ?? 0) > 0)).toBe(true);
    expect(LEVELS.some((l) => l.isChallenge && l.birds.length <= 3)).toBe(true);

    const saved = saveLevelProgress(2, 2, 18000, true);
    expect(saved[2]?.bonusComplete).toBe(true);
    const reloaded = loadProgress();
    expect(reloaded[2]?.bonusComplete).toBe(true);
    // Replaying without bonus should preserve earned bonusComplete
    const replayed = saveLevelProgress(2, 1, 9000, false);
    expect(replayed[2]?.bonusComplete).toBe(true);
  });
});
