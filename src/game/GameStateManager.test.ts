import { beforeEach, describe, expect, it } from 'vitest';
import { GameStateManager } from './GameStateManager';
import { isLevelUnlocked, loadProgress } from './levels';

describe('GameStateManager', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('awards zero stars below first threshold yet unlocks the next level', () => {
    const manager = new GameStateManager();
    manager.loadLevelState(1, 'launched');
    manager.addScore(1500);

    const res = manager.finishVictory(0);
    expect(res.alreadyVictory).toBe(false);
    expect(res.starsEarned).toBe(0);
    expect(res.isNewBest).toBe(true);
    expect(isLevelUnlocked(2, loadProgress())).toBe(true);
  });

  it('calculates bonus birds, star tiers, and guards duplicate finishVictory calls', () => {
    const manager = new GameStateManager();
    manager.loadLevelState(1, 'launched');
    manager.addScore(11000);

    // 2 remaining birds => +7000 => 18000 (3 stars on level 1: threshold 17000)
    const first = manager.finishVictory(2);
    expect(first.starsEarned).toBe(3);
    expect(manager.score).toBe(18000);

    const second = manager.finishVictory(2);
    expect(second.alreadyVictory).toBe(true);
    expect(manager.score).toBe(18000);
  });

  it('evaluates shot settlement outcomes accurately', () => {
    const manager = new GameStateManager();
    manager.loadLevelState(1, 'launched');

    expect(manager.evaluateShotEnd(0.1, 0, 0, true, false, false, 1)).toBe('victory');
    expect(manager.evaluateShotEnd(0.9, 1, 0, true, false, false, 1)).toBe('next_bird');

    manager.loadLevelState(1, 'launched');
    expect(manager.evaluateShotEnd(0.9, 1, 0, true, false, false, 0)).toBe('failed');
  });
});
