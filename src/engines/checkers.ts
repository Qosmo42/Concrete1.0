import type { CheckersRules } from '../types';

export interface Pos {
  r: number;
  c: number;
}

export interface CheckersPiece {
  owner: 0 | 1;
  king: boolean;
}

export interface CaptureStep {
  to: Pos;
  captured: Pos;
}

export interface ActiveCaptureChain {
  origin: Pos;
  current: Pos;
  piece: CheckersPiece;
  capturedSoFar: Pos[];
  remainingPaths: CaptureStep[][];
}

export interface CheckersStateSnapshot {
  board: (CheckersPiece | null)[][];
  turn: 0 | 1;
  capturedCount: [number, number];
  movesWithoutProgress: number;
  lastMove: { from: Pos; to: Pos } | null;
  status: 'playing' | 'won' | 'draw';
  winner: 0 | 1 | null;
  statusDetail: string;
}

export interface CheckersGameState extends CheckersStateSnapshot {
  activeChain: ActiveCaptureChain | null;
  history: CheckersStateSnapshot[];
}

export interface CheckersMoveOption {
  from: Pos;
  to: Pos;
  isCapture: boolean;
  captured?: Pos;
  remainingPaths?: CaptureStep[][];
}

const DIRS: [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

function posKey(p: Pos): string {
  return `${p.r},${p.c}`;
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.r === b.r && a.c === b.c;
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function cloneBoard(board: (CheckersPiece | null)[][]): (CheckersPiece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function makeSnapshot(state: CheckersStateSnapshot): CheckersStateSnapshot {
  return {
    board: cloneBoard(state.board),
    turn: state.turn,
    capturedCount: [state.capturedCount[0], state.capturedCount[1]],
    movesWithoutProgress: state.movesWithoutProgress,
    lastMove: state.lastMove ? { from: { ...state.lastMove.from }, to: { ...state.lastMove.to } } : null,
    status: state.status,
    winner: state.winner,
    statusDetail: state.statusDetail,
  };
}

export function createInitialCheckersState(): CheckersGameState {
  const board: (CheckersPiece | null)[][] = Array.from({ length: 8 }, () => Array(8).fill(null));

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) {
        if (r < 3) {
          board[r][c] = { owner: 1, king: false };
        } else if (r > 4) {
          board[r][c] = { owner: 0, king: false };
        }
      }
    }
  }

  return {
    board,
    turn: 0,
    capturedCount: [0, 0],
    movesWithoutProgress: 0,
    lastMove: null,
    status: 'playing',
    winner: null,
    statusDetail: '',
    activeChain: null,
    history: [],
  };
}

/**
 * Recursively finds all maximal-continuation capture sequences from `pos`
 * for `piece`. Note: the piece is already lifted from `board` so it can
 * revisit its starting square if a loop capture occurs, while alreadyCaptured
 * pieces remain on the board as obstacles (official Brazilian/FMJD rule).
 */
function findCaptureSequences(
  boardWithoutMover: (CheckersPiece | null)[][],
  pos: Pos,
  piece: CheckersPiece,
  rules: CheckersRules,
  alreadyCaptured: Set<string>,
): CaptureStep[][] {
  const sequences: CaptureStep[][] = [];

  if (piece.king && rules.flyingKing) {
    for (const [dr, dc] of DIRS) {
      let r = pos.r + dr;
      let c = pos.c + dc;
      while (inBounds(r, c) && boardWithoutMover[r][c] === null) {
        r += dr;
        c += dc;
      }
      if (!inBounds(r, c)) continue;
      const target = boardWithoutMover[r][c];
      if (!target || target.owner === piece.owner) continue;
      const capPos: Pos = { r, c };
      const capKey = posKey(capPos);
      if (alreadyCaptured.has(capKey)) continue;

      const nextCaptured = new Set(alreadyCaptured);
      nextCaptured.add(capKey);

      // Try all empty squares beyond the captured piece
      let lr = r + dr;
      let lc = c + dc;
      const landingWithContinuations: CaptureStep[][] = [];
      const landingLeaves: CaptureStep[][] = [];

      while (inBounds(lr, lc) && boardWithoutMover[lr][lc] === null) {
        const landPos: Pos = { r: lr, c: lc };
        const step: CaptureStep = { to: landPos, captured: capPos };
        const subSeqs = findCaptureSequences(boardWithoutMover, landPos, piece, rules, nextCaptured);
        if (subSeqs.length > 0) {
          for (const sub of subSeqs) {
            landingWithContinuations.push([step, ...sub]);
          }
        } else {
          landingLeaves.push([step]);
        }
        lr += dr;
        lc += dc;
      }

      // If any landing square beyond this piece allows continuing the capture,
      // Brazilian/FMJD rules require taking a continuation rather than stopping short.
      if (landingWithContinuations.length > 0) {
        sequences.push(...landingWithContinuations);
      } else {
        sequences.push(...landingLeaves);
      }
    }
  } else {
    const allowedDirs: [number, number][] =
      piece.king || rules.backwardCapture
        ? DIRS
        : piece.owner === 0
          ? [
              [-1, -1],
              [-1, 1],
            ]
          : [
              [1, -1],
              [1, 1],
            ];

    for (const [dr, dc] of allowedDirs) {
      const mr = pos.r + dr;
      const mc = pos.c + dc;
      const lr = pos.r + dr * 2;
      const lc = pos.c + dc * 2;
      if (!inBounds(lr, lc)) continue;
      const target = boardWithoutMover[mr][mc];
      if (!target || target.owner === piece.owner) continue;
      if (boardWithoutMover[lr][lc] !== null) continue;
      const capPos: Pos = { r: mr, c: mc };
      const capKey = posKey(capPos);
      if (alreadyCaptured.has(capKey)) continue;

      const nextCaptured = new Set(alreadyCaptured);
      nextCaptured.add(capKey);
      const landPos: Pos = { r: lr, c: lc };
      const step: CaptureStep = { to: landPos, captured: capPos };

      const subSeqs = findCaptureSequences(boardWithoutMover, landPos, piece, rules, nextCaptured);
      if (subSeqs.length > 0) {
        for (const sub of subSeqs) {
          sequences.push([step, ...sub]);
        }
      } else {
        sequences.push([step]);
      }
    }
  }

  return sequences;
}

function getAllPlayerCaptureSequences(
  board: (CheckersPiece | null)[][],
  player: 0 | 1,
  rules: CheckersRules,
): Array<{ from: Pos; sequences: CaptureStep[][] }> {
  const all: Array<{ from: Pos; sequences: CaptureStep[][] }> = [];
  let maxLen = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece || piece.owner !== player) continue;
      const lifted = cloneBoard(board);
      lifted[r][c] = null;
      const seqs = findCaptureSequences(lifted, { r, c }, piece, rules, new Set());
      if (seqs.length > 0) {
        for (const s of seqs) {
          if (s.length > maxLen) maxLen = s.length;
        }
        all.push({ from: { r, c }, sequences: seqs });
      }
    }
  }

  if (rules.mandatoryCapture && rules.majorityRule && maxLen > 0) {
    return all
      .map((entry) => ({
        from: entry.from,
        sequences: entry.sequences.filter((s) => s.length === maxLen),
      }))
      .filter((entry) => entry.sequences.length > 0);
  }

  return all;
}

function getSimpleMovesForPiece(
  board: (CheckersPiece | null)[][],
  from: Pos,
  piece: CheckersPiece,
  rules: CheckersRules,
): CheckersMoveOption[] {
  const moves: CheckersMoveOption[] = [];

  if (piece.king && rules.flyingKing) {
    for (const [dr, dc] of DIRS) {
      let r = from.r + dr;
      let c = from.c + dc;
      while (inBounds(r, c) && board[r][c] === null) {
        moves.push({ from, to: { r, c }, isCapture: false });
        r += dr;
        c += dc;
      }
    }
  } else {
    const allowedDirs: [number, number][] = piece.king
      ? DIRS
      : piece.owner === 0
        ? [
            [-1, -1],
            [-1, 1],
          ]
        : [
            [1, -1],
            [1, 1],
          ];
    for (const [dr, dc] of allowedDirs) {
      const r = from.r + dr;
      const c = from.c + dc;
      if (inBounds(r, c) && board[r][c] === null) {
        moves.push({ from, to: { r, c }, isCapture: false });
      }
    }
  }

  return moves;
}

export function getCheckersLegalMoves(state: CheckersGameState, rules: CheckersRules): CheckersMoveOption[] {
  if (state.status !== 'playing') return [];

  // If mid-chain capture, only remaining steps in the chain are legal
  if (state.activeChain) {
    const byLanding = new Map<string, { step: CaptureStep; nextPaths: CaptureStep[][] }>();
    for (const path of state.activeChain.remainingPaths) {
      if (path.length === 0) continue;
      const first = path[0];
      const key = posKey(first.to);
      const rest = path.slice(1);
      const existing = byLanding.get(key);
      if (existing) {
        if (rest.length > 0) existing.nextPaths.push(rest);
      } else {
        byLanding.set(key, {
          step: first,
          nextPaths: rest.length > 0 ? [rest] : [],
        });
      }
    }

    return Array.from(byLanding.values()).map(({ step, nextPaths }) => ({
      from: state.activeChain!.current,
      to: step.to,
      isCapture: true,
      captured: step.captured,
      remainingPaths: nextPaths,
    }));
  }

  const captureEntries = getAllPlayerCaptureSequences(state.board, state.turn, rules);
  const captureMoves: CheckersMoveOption[] = [];

  for (const { from, sequences } of captureEntries) {
    const byFirstLanding = new Map<string, { step: CaptureStep; nextPaths: CaptureStep[][] }>();
    for (const seq of sequences) {
      const first = seq[0];
      const key = posKey(first.to);
      const rest = seq.slice(1);
      const existing = byFirstLanding.get(key);
      if (existing) {
        if (rest.length > 0) existing.nextPaths.push(rest);
      } else {
        byFirstLanding.set(key, {
          step: first,
          nextPaths: rest.length > 0 ? [rest] : [],
        });
      }
    }

    for (const { step, nextPaths } of byFirstLanding.values()) {
      captureMoves.push({
        from,
        to: step.to,
        isCapture: true,
        captured: step.captured,
        remainingPaths: nextPaths,
      });
    }
  }

  if (captureMoves.length > 0 && rules.mandatoryCapture) {
    return captureMoves;
  }

  const simpleMoves: CheckersMoveOption[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = state.board[r][c];
      if (!piece || piece.owner !== state.turn) continue;
      simpleMoves.push(...getSimpleMovesForPiece(state.board, { r, c }, piece, rules));
    }
  }

  return [...captureMoves, ...simpleMoves];
}

export function hasMandatoryCapture(state: CheckersGameState, rules: CheckersRules): boolean {
  if (state.status !== 'playing') return false;
  if (state.activeChain) return true;
  if (!rules.mandatoryCapture) return false;
  return getAllPlayerCaptureSequences(state.board, state.turn, rules).length > 0;
}

export function applyCheckersMove(
  state: CheckersGameState,
  from: Pos,
  to: Pos,
  rules: CheckersRules,
): { nextState: CheckersGameState; didCapture: boolean; didPromote: boolean; chainContinues: boolean } | null {
  const legal = getCheckersLegalMoves(state, rules);
  const chosen = legal.find((m) => samePos(m.from, from) && samePos(m.to, to));
  if (!chosen) return null;

  const isStartingNewTurn = state.activeChain === null;
  const nextHistory = isStartingNewTurn ? [...state.history, makeSnapshot(state)] : state.history;

  const nextBoard = cloneBoard(state.board);
  const mover = state.activeChain ? { ...state.activeChain.piece } : { ...nextBoard[from.r][from.c]! };
  nextBoard[from.r][from.c] = null;
  nextBoard[to.r][to.c] = mover;

  if (chosen.isCapture && chosen.captured) {
    const capturedSoFar = state.activeChain
      ? [...state.activeChain.capturedSoFar, chosen.captured]
      : [chosen.captured];
    const remainingPaths = chosen.remainingPaths ?? [];

    if (remainingPaths.length > 0) {
      // Mid-chain: keep piece at `to` and keep captured pieces marked until chain completes
      return {
        nextState: {
          ...state,
          board: nextBoard,
          lastMove: { from, to },
          activeChain: {
            origin: state.activeChain ? state.activeChain.origin : from,
            current: to,
            piece: mover,
            capturedSoFar,
            remainingPaths,
          },
          history: nextHistory,
        },
        didCapture: true,
        didPromote: false,
        chainContinues: true,
      };
    }

    // Chain completed: remove all captured pieces now
    for (const cap of capturedSoFar) {
      nextBoard[cap.r][cap.c] = null;
    }

    const promoRow = mover.owner === 0 ? 0 : 7;
    let didPromote = false;
    if (!mover.king && to.r === promoRow) {
      mover.king = true;
      nextBoard[to.r][to.c] = mover;
      didPromote = true;
    }

    const nextCaptured: [number, number] = [state.capturedCount[0], state.capturedCount[1]];
    nextCaptured[state.turn] += capturedSoFar.length;

    const nextTurn: 0 | 1 = state.turn === 0 ? 1 : 0;
    const candidate: CheckersGameState = {
      board: nextBoard,
      turn: nextTurn,
      capturedCount: nextCaptured,
      movesWithoutProgress: 0,
      lastMove: { from: state.activeChain ? state.activeChain.origin : from, to },
      status: 'playing',
      winner: null,
      statusDetail: '',
      activeChain: null,
      history: nextHistory,
    };

    return {
      nextState: evaluateEndState(candidate, state.turn, rules),
      didCapture: true,
      didPromote,
      chainContinues: false,
    };
  }

  // Simple non-capture move
  const promoRow = mover.owner === 0 ? 0 : 7;
  let didPromote = false;
  if (!mover.king && to.r === promoRow) {
    mover.king = true;
    nextBoard[to.r][to.c] = mover;
    didPromote = true;
  }

  const nextMovesWithoutProgress = mover.king && !didPromote ? state.movesWithoutProgress + 1 : 0;
  const nextTurn: 0 | 1 = state.turn === 0 ? 1 : 0;

  const candidate: CheckersGameState = {
    board: nextBoard,
    turn: nextTurn,
    capturedCount: [state.capturedCount[0], state.capturedCount[1]],
    movesWithoutProgress: nextMovesWithoutProgress,
    lastMove: { from, to },
    status: 'playing',
    winner: null,
    statusDetail: '',
    activeChain: null,
    history: nextHistory,
  };

  return {
    nextState: evaluateEndState(candidate, state.turn, rules),
    didCapture: false,
    didPromote,
    chainContinues: false,
  };
}

function evaluateEndState(
  state: CheckersGameState,
  lastMover: 0 | 1,
  rules: CheckersRules,
): CheckersGameState {
  const nextPlayer = state.turn;
  let nextCount = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (state.board[r][c]?.owner === nextPlayer) nextCount++;
    }
  }

  if (nextCount === 0) {
    return {
      ...state,
      status: 'won',
      winner: lastMover,
      statusDetail: 'Todas as peças adversárias foram capturadas!',
    };
  }

  const nextLegal = getCheckersLegalMoves(state, rules);
  if (nextLegal.length === 0) {
    return {
      ...state,
      status: 'won',
      winner: lastMover,
      statusDetail: 'Adversário sem movimentos disponíveis!',
    };
  }

  if (state.movesWithoutProgress >= 40) {
    return {
      ...state,
      status: 'draw',
      winner: null,
      statusDetail: 'Empate por 20 lances consecutivos de damas sem captura.',
    };
  }

  return state;
}

export function undoCheckersMove(state: CheckersGameState): CheckersGameState {
  if (state.history.length === 0) return state;
  const prev = state.history[state.history.length - 1];
  return {
    ...makeSnapshot(prev),
    activeChain: null,
    history: state.history.slice(0, -1),
  };
}
