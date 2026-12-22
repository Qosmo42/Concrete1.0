import { PlayerProgression } from '../types/game';

export const SAVE_VERSION = 5;
export const MAX_LEVEL = 30;

/** XP needed to go from `level` to `level + 1`. */
export function xpForLevel(level: number): number {
  return Math.round(80 + 40 * Math.pow(level, 1.4));
}

/** Adds XP (and bonus points) and resolves level-ups. Returns the new state and levels gained. */
export function applyXp(
  prev: PlayerProgression,
  xpDelta: number,
  spDelta = 0,
): { next: PlayerProgression; levelsGained: number } {
  let level = prev.level;
  let xp = prev.xp + xpDelta;
  let skillPoints = prev.skillPoints + spDelta;
  let levelsGained = 0;
  while (level < MAX_LEVEL && xp >= xpForLevel(level)) {
    xp -= xpForLevel(level);
    level += 1;
    skillPoints += 1;
    levelsGained += 1;
  }
  if (level >= MAX_LEVEL) xp = Math.min(xp, xpForLevel(level));
  return {
    next: { ...prev, level, xp, xpToNext: xpForLevel(level), skillPoints },
    levelsGained,
  };
}

