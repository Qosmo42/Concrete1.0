import type { TrilhaRules } from '../types';

export type TrilhaPhase = 'placing' | 'moving' | 'removing' | 'finished';

export interface TrilhaSnapshot {
  board: (0 | 1 | null)[]; // 24 nodes
  turn: 0 | 1;
  unplaced: [number, number];
  phase: TrilhaPhase;
  lastMillNodes: number[];
  lastMove: { from?: number; to: number } | null;
  movesWithoutCapture: number;
  winner: 0 | 1 | null;
  statusDetail: string;
}

export interface TrilhaGameState extends TrilhaSnapshot {
  history: TrilhaSnapshot[];
}

/**
 * 24-node coordinates on a 0..6 x 0..6 grid.
 * Ring 0 (outer): 0..7 clockwise from top-left
 * Ring 1 (middle): 8..15 clockwise from top-left
 * Ring 2 (inner): 16..23 clockwise from top-left
 */
export const TRILHA_NODE_COORDS: [number, number][] = [
  // Outer ring (0..7)
  [0, 0], [3, 0], [6, 0], [6, 3], [6, 6], [3, 6], [0, 6], [0, 3],
  // Middle ring (8..15)
  [1, 1], [3, 1], [5, 1], [5, 3], [5, 5], [3, 5], [1, 5], [1, 3],
  // Inner ring (16..23)
  [2, 2], [3, 2], [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [2, 3],
];

const BASE_EDGES: [number, number][] = [
  // Outer ring
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0],
  // Middle ring
  [8, 9], [9, 10], [10, 11], [11, 12], [12, 13], [13, 14], [14, 15], [15, 8],
  // Inner ring
  [16, 17], [17, 18], [18, 19], [19, 20], [20, 21], [21, 22], [22, 23], [23, 16],
  // Cardinal spokes
  [1, 9], [9, 17],
  [3, 11], [11, 19],
  [5, 13], [13, 21],
  [7, 15], [15, 23],
];

const DIAGONAL_EDGES: [number, number][] = [
  [0, 8], [8, 16],
  [2, 10], [10, 18],
  [4, 12], [12, 20],
  [6, 14], [14, 22],
];

const BASE_MILLS: [number, number, number][] = [
  // Outer
  [0, 1, 2], [2, 3, 4], [4, 5, 6], [6, 7, 0],
  // Middle
  [8, 9, 10], [10, 11, 12], [12, 13, 14], [14, 15, 8],
  // Inner
  [16, 17, 18], [18, 19, 20], [20, 21, 22], [22, 23, 16],
  // Cardinal spokes
  [1, 9, 17], [3, 11, 19], [5, 13, 21], [7, 15, 23],
];

const DIAGONAL_MILLS: [number, number, number][] = [
  [0, 8, 16], [2, 10, 18], [4, 12, 20], [6, 14, 22],
];

export function getTrilhaEdges(rules: TrilhaRules): [number, number][] {
  return rules.twelveMenVariant ? [...BASE_EDGES, ...DIAGONAL_EDGES] : BASE_EDGES;
}

export function getTrilhaMills(rules: TrilhaRules): [number, number, number][] {
  return rules.twelveMenVariant ? [...BASE_MILLS, ...DIAGONAL_MILLS] : BASE_MILLS;
}

export function getNeighbors(node: number, rules: TrilhaRules): number[] {
  const edges = getTrilhaEdges(rules);
  const res: number[] = [];
  for (const [a, b] of edges) {
    if (a === node) res.push(b);
    else if (b === node) res.push(a);
  }
  return res;
}

function makeSnapshot(s: TrilhaSnapshot): TrilhaSnapshot {
  return {
    board: [...s.board],
    turn: s.turn,
    unplaced: [s.unplaced[0], s.unplaced[1]],
    phase: s.phase,
    lastMillNodes: [...s.lastMillNodes],
    lastMove: s.lastMove ? { ...s.lastMove } : null,
    movesWithoutCapture: s.movesWithoutCapture,
    winner: s.winner,
    statusDetail: s.statusDetail,
  };
}

export function createInitialTrilhaState(rules: TrilhaRules): TrilhaGameState {
  const count = rules.twelveMenVariant ? 12 : 9;
  return {
    board: Array(24).fill(null),
    turn: 0,
    unplaced: [count, count],
    phase: 'placing',
    lastMillNodes: [],
    lastMove: null,
    movesWithoutCapture: 0,
    winner: null,
    statusDetail: '',
    history: [],
  };
}

export function countOnBoard(board: (0 | 1 | null)[], player: 0 | 1): number {
  let n = 0;
  for (const cell of board) {
    if (cell === player) n++;
  }
  return n;
}

export function isPlayerFlying(state: TrilhaSnapshot, player: 0 | 1, rules: TrilhaRules): boolean {
  return rules.allowFlying && state.unplaced[player] === 0 && countOnBoard(state.board, player) === 3;
}

export function getMillsContaining(
  board: (0 | 1 | null)[],
  node: number,
  player: 0 | 1,
  rules: TrilhaRules,
): [number, number, number][] {
  return getTrilhaMills(rules).filter(
    (mill) =>
      mill.includes(node) &&
      board[mill[0]] === player &&
      board[mill[1]] === player &&
      board[mill[2]] === player,
  );
}

export function isInAnyMill(
  board: (0 | 1 | null)[],
  node: number,
  player: 0 | 1,
  rules: TrilhaRules,
): boolean {
  return getMillsContaining(board, node, player, rules).length > 0;
}

/**
 * Returns opponent node indices that can legally be removed.
 * Official rule: pieces in an existing opponent mill are protected
 * UNLESS every opponent piece on the board is part of a mill.
 */
export function getRemovableNodes(
  board: (0 | 1 | null)[],
  opponent: 0 | 1,
  rules: TrilhaRules,
): number[] {
  const allOpponent: number[] = [];
  const notInMill: number[] = [];

  for (let i = 0; i < 24; i++) {
    if (board[i] === opponent) {
      allOpponent.push(i);
      if (!isInAnyMill(board, i, opponent, rules)) {
        notInMill.push(i);
      }
    }
  }

  return notInMill.length > 0 ? notInMill : allOpponent;
}

export function getValidDestinations(
  state: TrilhaSnapshot,
  fromNode: number,
  rules: TrilhaRules,
): number[] {
  if (state.phase !== 'moving') return [];
  if (state.board[fromNode] !== state.turn) return [];

  if (isPlayerFlying(state, state.turn, rules)) {
    const empty: number[] = [];
    for (let i = 0; i < 24; i++) {
      if (state.board[i] === null) empty.push(i);
    }
    return empty;
  }

  return getNeighbors(fromNode, rules).filter((n) => state.board[n] === null);
}

export function hasAnyLegalMove(
  state: TrilhaSnapshot,
  player: 0 | 1,
  rules: TrilhaRules,
): boolean {
  if (state.unplaced[player] > 0) {
    return state.board.some((c) => c === null);
  }
  const onBoard = countOnBoard(state.board, player);
  if (onBoard < 3) return false;
  if (rules.allowFlying && onBoard === 3) {
    return state.board.some((c) => c === null);
  }
  for (let i = 0; i < 24; i++) {
    if (state.board[i] === player) {
      if (getNeighbors(i, rules).some((n) => state.board[n] === null)) {
        return true;
      }
    }
  }
  return false;
}

function finalizeTurnAdvance(
  base: TrilhaSnapshot,
  history: TrilhaSnapshot[],
  rules: TrilhaRules,
): TrilhaGameState {
  const currentMover = base.turn;
  const nextPlayer: 0 | 1 = currentMover === 0 ? 1 : 0;

  // Check if nextPlayer has lost (only once they have finished placing)
  if (base.unplaced[nextPlayer] === 0) {
    const oppOnBoard = countOnBoard(base.board, nextPlayer);
    if (oppOnBoard < 3) {
      return {
        ...base,
        turn: nextPlayer,
        phase: 'finished',
        winner: currentMover,
        statusDetail: 'O adversário ficou com menos de 3 peças!',
        history,
      };
    }

    const nextSnapshot: TrilhaSnapshot = { ...base, turn: nextPlayer, phase: 'moving' };
    if (!hasAnyLegalMove(nextSnapshot, nextPlayer, rules)) {
      return {
        ...nextSnapshot,
        phase: 'finished',
        winner: currentMover,
        statusDetail: 'O adversário ficou bloqueado sem movimentos!',
        history,
      };
    }
  }

  // 12-men variant edge case: board completely full during placing
  if (base.unplaced[nextPlayer] > 0 && !base.board.some((c) => c === null)) {
    return {
      ...base,
      turn: nextPlayer,
      phase: 'finished',
      winner: null,
      statusDetail: 'Empate — tabuleiro completamente preenchido.',
      history,
    };
  }

  // Draw after 50 non-capture moves in movement phase
  if (base.unplaced[0] === 0 && base.unplaced[1] === 0 && base.movesWithoutCapture >= 50) {
    return {
      ...base,
      turn: nextPlayer,
      phase: 'finished',
      winner: null,
      statusDetail: 'Empate por 50 lances consecutivos sem captura.',
      history,
    };
  }

  const nextPhase: TrilhaPhase = base.unplaced[nextPlayer] > 0 ? 'placing' : 'moving';
  return {
    ...base,
    turn: nextPlayer,
    phase: nextPhase,
    history,
  };
}

export function applyTrilhaPlace(
  state: TrilhaGameState,
  node: number,
  rules: TrilhaRules,
): { nextState: TrilhaGameState; formedMill: boolean } | null {
  if (state.phase !== 'placing') return null;
  if (node < 0 || node >= 24 || state.board[node] !== null) return null;

  const history = [...state.history, makeSnapshot(state)];
  const nextBoard = [...state.board];
  nextBoard[node] = state.turn;
  const nextUnplaced: [number, number] = [state.unplaced[0], state.unplaced[1]];
  nextUnplaced[state.turn]--;

  const mills = getMillsContaining(nextBoard, node, state.turn, rules);
  const opponent: 0 | 1 = state.turn === 0 ? 1 : 0;
  const removable = mills.length > 0 ? getRemovableNodes(nextBoard, opponent, rules) : [];

  if (mills.length > 0 && removable.length > 0) {
    const millNodes = Array.from(new Set(mills.flat()));
    return {
      nextState: {
        ...state,
        board: nextBoard,
        unplaced: nextUnplaced,
        phase: 'removing',
        lastMillNodes: millNodes,
        lastMove: { to: node },
        movesWithoutCapture: 0,
        history,
      },
      formedMill: true,
    };
  }

  const nextState = finalizeTurnAdvance(
    {
      ...state,
      board: nextBoard,
      unplaced: nextUnplaced,
      lastMillNodes: [],
      lastMove: { to: node },
      movesWithoutCapture: 0,
    },
    history,
    rules,
  );
  return { nextState, formedMill: false };
}

export function applyTrilhaMove(
  state: TrilhaGameState,
  from: number,
  to: number,
  rules: TrilhaRules,
): { nextState: TrilhaGameState; formedMill: boolean } | null {
  if (state.phase !== 'moving') return null;
  const dests = getValidDestinations(state, from, rules);
  if (!dests.includes(to)) return null;

  const history = [...state.history, makeSnapshot(state)];
  const nextBoard = [...state.board];
  nextBoard[from] = null;
  nextBoard[to] = state.turn;

  const mills = getMillsContaining(nextBoard, to, state.turn, rules);
  const opponent: 0 | 1 = state.turn === 0 ? 1 : 0;
  const removable = mills.length > 0 ? getRemovableNodes(nextBoard, opponent, rules) : [];

  if (mills.length > 0 && removable.length > 0) {
    const millNodes = Array.from(new Set(mills.flat()));
    return {
      nextState: {
        ...state,
        board: nextBoard,
        phase: 'removing',
        lastMillNodes: millNodes,
        lastMove: { from, to },
        movesWithoutCapture: 0,
        history,
      },
      formedMill: true,
    };
  }

  const nextState = finalizeTurnAdvance(
    {
      ...state,
      board: nextBoard,
      lastMillNodes: [],
      lastMove: { from, to },
      movesWithoutCapture: state.movesWithoutCapture + 1,
    },
    history,
    rules,
  );
  return { nextState, formedMill: false };
}

export function applyTrilhaRemove(
  state: TrilhaGameState,
  targetNode: number,
  rules: TrilhaRules,
): TrilhaGameState | null {
  if (state.phase !== 'removing') return null;
  const opponent: 0 | 1 = state.turn === 0 ? 1 : 0;
  const removable = getRemovableNodes(state.board, opponent, rules);
  if (!removable.includes(targetNode)) return null;

  const nextBoard = [...state.board];
  nextBoard[targetNode] = null;

  return finalizeTurnAdvance(
    {
      ...state,
      board: nextBoard,
      lastMillNodes: [],
      movesWithoutCapture: 0,
    },
    state.history,
    rules,
  );
}

export function undoTrilhaMove(state: TrilhaGameState): TrilhaGameState {
  if (state.history.length === 0) return state;
  const prev = state.history[state.history.length - 1];
  return {
    ...makeSnapshot(prev),
    history: state.history.slice(0, -1),
  };
}
