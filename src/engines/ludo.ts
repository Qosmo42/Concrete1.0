import type { LudoCornerColor, LudoRules, PlayerConfig } from '../types';

export interface LudoPawn {
  id: number; // 0..3
  /** -1 = base, 0..50 = outer track, 51..55 = home stretch, 56 = finished */
  progress: number;
}

export interface LudoPlayerState {
  playerId: number;
  name: string;
  color: LudoCornerColor;
  pawns: LudoPawn[];
}

export interface LudoGameState {
  players: LudoPlayerState[];
  currentPlayerIndex: number;
  diceValue: number | null;
  consecutiveSixes: number;
  phase: 'rolling' | 'selecting' | 'finished';
  rankings: number[]; // indices into `players` in finishing order
  bannerMessage: string;
  lastMoveSteps: Array<{ playerIndex: number; pawnId: number; from: number; to: number }> | null;
  celebratedFirstWinner: boolean;
}

/**
 * 52-tile clockwise outer track mapped to 15x15 grid coordinates (row, col).
 * Matches the classic 4-in-1 wooden board photo:
 * Top-left: Blue (cobalt), Top-right: Green (emerald),
 * Bottom-right: Red (crimson), Bottom-left: Yellow (amber).
 */
export const LUDO_OUTER_TRACK: [number, number][] = [
  // 0..4: Blue start arm (row 6, cols 1..5)
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // 5..10: Up left side of top arm (col 6, rows 5..0)
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  // 11: Top center entry to Green home
  [0, 7],
  // 12..17: Down right side of top arm (col 8, rows 0..5); index 13 is Green start
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // 18..23: Right along top of right arm (row 6, cols 9..14)
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  // 24: Right center entry to Red home
  [7, 14],
  // 25..30: Left along bottom of right arm (row 8, cols 14..9); index 26 is Red start
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // 31..36: Down right side of bottom arm (col 8, rows 9..14)
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  // 37: Bottom center entry to Yellow home
  [14, 7],
  // 38..43: Up left side of bottom arm (col 6, rows 14..9); index 39 is Yellow start
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // 44..49: Left along bottom of left arm (row 8, cols 5..0)
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  // 50: Left center entry to Blue home
  [7, 0],
  // 51: Top-left corner of left arm
  [6, 0],
];

export const LUDO_START_INDEX: Record<LudoCornerColor, number> = {
  cobalt: 0,
  emerald: 13,
  crimson: 26,
  amber: 39,
};

export const LUDO_HOME_STRETCH: Record<LudoCornerColor, [number, number][]> = {
  cobalt: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  emerald: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  crimson: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  amber: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

// Safe tiles on the 52-tile track: 4 start tiles + 4 star tiles
export const LUDO_START_TILES = new Set([0, 13, 26, 39]);
export const LUDO_STAR_TILES = new Set([8, 21, 34, 47]);
export const LUDO_SAFE_TILES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export function getGlobalTrackIndex(color: LudoCornerColor, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (LUDO_START_INDEX[color] + progress) % 52;
}

export function getPawnGridCoord(
  color: LudoCornerColor,
  progress: number,
): [number, number] | null {
  if (progress < 0 || progress >= 56) return null;
  if (progress <= 50) {
    const idx = (LUDO_START_INDEX[color] + progress) % 52;
    return LUDO_OUTER_TRACK[idx];
  }
  return LUDO_HOME_STRETCH[color][progress - 51];
}

export function createInitialLudoState(players: PlayerConfig[]): LudoGameState {
  // Order players clockwise around the board for natural pass-and-play cadence
  const clockOrder: LudoCornerColor[] = ['cobalt', 'emerald', 'crimson', 'amber'];
  const sorted = [...players].sort(
    (a, b) =>
      clockOrder.indexOf(a.color as LudoCornerColor) -
      clockOrder.indexOf(b.color as LudoCornerColor),
  );

  return {
    players: sorted.map((p) => ({
      playerId: p.id,
      name: p.name,
      color: p.color as LudoCornerColor,
      pawns: [0, 1, 2, 3].map((id) => ({ id, progress: -1 })),
    })),
    currentPlayerIndex: 0,
    diceValue: null,
    consecutiveSixes: 0,
    phase: 'rolling',
    rankings: [],
    bannerMessage: `Vez de ${sorted[0].name} jogar o dado`,
    lastMoveSteps: null,
    celebratedFirstWinner: false,
  };
}

export function isPlayerFinished(player: LudoPlayerState): boolean {
  return player.pawns.every((p) => p.progress === 56);
}

export function canPawnMove(progress: number, dice: number, rules: LudoRules): boolean {
  if (progress === 56) return false;
  if (progress === -1) {
    return dice === 6 || (rules.exitOnOneOrSix && dice === 1);
  }
  if (rules.exactFinish) {
    return progress + dice <= 56;
  }
  return true;
}

export function getMovablePawnIds(
  state: LudoGameState,
  dice: number,
  rules: LudoRules,
): number[] {
  const player = state.players[state.currentPlayerIndex];
  if (!player) return [];
  return player.pawns
    .filter((p) => canPawnMove(p.progress, dice, rules))
    .map((p) => p.id);
}

function getNextActivePlayerIndex(state: LudoGameState, fromIndex: number, rankings: number[]): number {
  const n = state.players.length;
  for (let offset = 1; offset <= n; offset++) {
    const idx = (fromIndex + offset) % n;
    if (!rankings.includes(idx)) return idx;
  }
  return fromIndex;
}

export function applyLudoRoll(
  state: LudoGameState,
  dice: number,
  rules: LudoRules,
): {
  nextState: LudoGameState;
  movablePawnIds: number[];
  passedTurn: boolean;
  threeSixesPenalty: boolean;
} {
  if (state.phase !== 'rolling') {
    return { nextState: state, movablePawnIds: [], passedTurn: false, threeSixesPenalty: false };
  }

  const player = state.players[state.currentPlayerIndex];

  if (dice === 6 && rules.threeSixesPenalty && state.consecutiveSixes >= 2) {
    const nextIdx = getNextActivePlayerIndex(state, state.currentPlayerIndex, state.rankings);
    const nextPlayer = state.players[nextIdx];
    return {
      nextState: {
        ...state,
        diceValue: dice,
        consecutiveSixes: 0,
        currentPlayerIndex: nextIdx,
        phase: 'rolling',
        bannerMessage: `${player.name} tirou três 6 seguidos e perdeu a vez! Agora é ${nextPlayer.name}.`,
      },
      movablePawnIds: [],
      passedTurn: true,
      threeSixesPenalty: true,
    };
  }

  const movable = getMovablePawnIds(state, dice, rules);
  const nextSixes = dice === 6 ? state.consecutiveSixes + 1 : 0;

  if (movable.length === 0) {
    const nextIdx = getNextActivePlayerIndex(state, state.currentPlayerIndex, state.rankings);
    const nextPlayer = state.players[nextIdx];
    return {
      nextState: {
        ...state,
        diceValue: dice,
        consecutiveSixes: 0,
        currentPlayerIndex: nextIdx,
        phase: 'rolling',
        bannerMessage: `${player.name} tirou ${dice}, sem jogada possível. Vez de ${nextPlayer.name}.`,
      },
      movablePawnIds: [],
      passedTurn: true,
      threeSixesPenalty: false,
    };
  }

  return {
    nextState: {
      ...state,
      diceValue: dice,
      consecutiveSixes: nextSixes,
      phase: 'selecting',
      bannerMessage: `${player.name} tirou ${dice} — escolha um peão destacado`,
    },
    movablePawnIds: movable,
    passedTurn: false,
    threeSixesPenalty: false,
  };
}

export function applyLudoPawnMove(
  state: LudoGameState,
  pawnId: number,
  rules: LudoRules,
): {
  nextState: LudoGameState;
  didCapture: boolean;
  didReachHome: boolean;
  playerJustFinished: boolean;
  grantedExtraRoll: boolean;
} | null {
  if (state.phase !== 'selecting' || state.diceValue === null) return null;
  const dice = state.diceValue;
  const pIdx = state.currentPlayerIndex;
  const player = state.players[pIdx];
  const pawn = player.pawns.find((p) => p.id === pawnId);
  if (!pawn || !canPawnMove(pawn.progress, dice, rules)) return null;

  const fromProgress = pawn.progress;
  const toProgress = fromProgress === -1 ? 0 : Math.min(56, fromProgress + dice);

  // Clone players
  const nextPlayers: LudoPlayerState[] = state.players.map((pl) => ({
    ...pl,
    pawns: pl.pawns.map((pw) => ({ ...pw })),
  }));

  nextPlayers[pIdx].pawns[pawnId].progress = toProgress;

  // Check capture on outer track
  let didCapture = false;
  let capturedNames: string[] = [];
  const destGlobal = getGlobalTrackIndex(player.color, toProgress);
  const isSafe = destGlobal !== null && rules.safeStars && LUDO_SAFE_TILES.has(destGlobal);

  if (destGlobal !== null && !isSafe) {
    for (let oi = 0; oi < nextPlayers.length; oi++) {
      if (oi === pIdx) continue;
      const opp = nextPlayers[oi];
      for (const opPawn of opp.pawns) {
        const opGlobal = getGlobalTrackIndex(opp.color, opPawn.progress);
        if (opGlobal === destGlobal) {
          opPawn.progress = -1;
          didCapture = true;
          if (!capturedNames.includes(opp.name)) capturedNames.push(opp.name);
        }
      }
    }
  }

  const didReachHome = toProgress === 56;
  const playerJustFinished = isPlayerFinished(nextPlayers[pIdx]);

  const nextRankings = [...state.rankings];
  if (playerJustFinished && !nextRankings.includes(pIdx)) {
    nextRankings.push(pIdx);
  }

  // Check if entire game is over (only 1 player left unfinished)
  const remainingUnfinished = nextPlayers
    .map((_, idx) => idx)
    .filter((idx) => !nextRankings.includes(idx));

  if (remainingUnfinished.length <= 1) {
    const finalRankings = [...nextRankings, ...remainingUnfinished];
    const champ = nextPlayers[finalRankings[0]];
    return {
      nextState: {
        ...state,
        players: nextPlayers,
        rankings: finalRankings,
        phase: 'finished',
        diceValue: null,
        consecutiveSixes: 0,
        bannerMessage: `${champ.name} venceu a partida!`,
        lastMoveSteps: [{ playerIndex: pIdx, pawnId, from: fromProgress, to: toProgress }],
      },
      didCapture,
      didReachHome,
      playerJustFinished,
      grantedExtraRoll: false,
    };
  }

  // Determine whether player rolls again
  const extraFromSix = dice === 6 && rules.extraTurnOnSix;
  const extraFromBonus = (didCapture || didReachHome) && rules.bonusOnCaptureOrHome;
  const grantedExtraRoll = !playerJustFinished && (extraFromSix || extraFromBonus);

  const nextPlayerIndex = grantedExtraRoll
    ? pIdx
    : getNextActivePlayerIndex(state, pIdx, nextRankings);
  const nextConsecutiveSixes = grantedExtraRoll && dice === 6 ? state.consecutiveSixes : 0;

  let bannerMessage = '';
  if (playerJustFinished) {
    bannerMessage = `${player.name} completou os 4 peões (${nextRankings.length}º lugar)! Vez de ${nextPlayers[nextPlayerIndex].name}.`;
  } else if (didCapture && grantedExtraRoll) {
    bannerMessage = `${player.name} capturou ${capturedNames.join(' e ')} e ganhou jogada extra!`;
  } else if (didReachHome && grantedExtraRoll) {
    bannerMessage = `${player.name} chegou ao centro e ganhou jogada extra!`;
  } else if (extraFromSix) {
    bannerMessage = `${player.name} tirou 6 — jogue o dado novamente!`;
  } else {
    bannerMessage = `Vez de ${nextPlayers[nextPlayerIndex].name} jogar o dado`;
  }

  return {
    nextState: {
      ...state,
      players: nextPlayers,
      currentPlayerIndex: nextPlayerIndex,
      diceValue: null,
      consecutiveSixes: nextConsecutiveSixes,
      phase: 'rolling',
      rankings: nextRankings,
      bannerMessage,
      lastMoveSteps: [{ playerIndex: pIdx, pawnId, from: fromProgress, to: toProgress }],
    },
    didCapture,
    didReachHome,
    playerJustFinished,
    grantedExtraRoll,
  };
}
