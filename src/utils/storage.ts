import type { MatchConfig } from '../types';

const SAVED_MATCH_KEY = 'tabuleiro_4em1_saved_match_v1';

export interface SavedMatch {
  config: MatchConfig;
  gameState: unknown;
  updatedAt: number;
}

export function saveMatch(config: MatchConfig, gameState: unknown): void {
  try {
    const payload: SavedMatch = {
      config,
      gameState,
      updatedAt: Date.now(),
    };
    localStorage.setItem(SAVED_MATCH_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function loadSavedMatch(): SavedMatch | null {
  try {
    const raw = localStorage.getItem(SAVED_MATCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedMatch;
    if (!parsed || !parsed.config || !parsed.config.game || !parsed.gameState) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearSavedMatch(): void {
  try {
    localStorage.removeItem(SAVED_MATCH_KEY);
  } catch {
    // Ignore
  }
}
