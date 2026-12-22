import { Chess, type PieceSymbol, type Square } from 'chess.js';

export interface ChessMoveRecord {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
  san: string;
  color: 'w' | 'b';
  captured?: PieceSymbol;
}

export interface ChessBoardCell {
  square: Square;
  type: PieceSymbol;
  color: 'w' | 'b';
}

export type ChessStatus =
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'draw_insufficient'
  | 'draw_threefold'
  | 'draw_fifty'
  | 'draw_agreed'
  | 'resigned'
  | 'timeout';

export interface ChessGameState {
  moves: ChessMoveRecord[];
  status: ChessStatus;
  winner: 0 | 1 | null;
  statusDetail: string;
}

export interface ChessLegalTarget {
  to: Square;
  isCapture: boolean;
  isPromotion: boolean;
  isCastle: boolean;
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
  k: 0,
};

const SORT_ORDER: Record<PieceSymbol, number> = {
  q: 0,
  r: 1,
  b: 2,
  n: 3,
  p: 4,
  k: 5,
};

export function createInitialChessState(): ChessGameState {
  return {
    moves: [],
    status: 'playing',
    winner: null,
    statusDetail: '',
  };
}

export function buildChessInstance(moves: ChessMoveRecord[]): Chess {
  const chess = new Chess();
  for (const m of moves) {
    chess.move({ from: m.from, to: m.to, promotion: m.promotion });
  }
  return chess;
}

export function getChessSnapshot(state: ChessGameState) {
  const chess = buildChessInstance(state.moves);
  const rawBoard = chess.board();
  const board: (ChessBoardCell | null)[][] = rawBoard.map((row) =>
    row.map((cell) =>
      cell
        ? {
            square: cell.square,
            type: cell.type,
            color: cell.color,
          }
        : null,
    ),
  );

  const turn: 0 | 1 = chess.turn() === 'w' ? 0 : 1;
  const inCheck = chess.inCheck();

  let kingInCheckSquare: Square | null = null;
  if (inCheck) {
    const targetColor = chess.turn();
    for (const row of board) {
      for (const cell of row) {
        if (cell && cell.type === 'k' && cell.color === targetColor) {
          kingInCheckSquare = cell.square;
        }
      }
    }
  }

  const capturedBy: [PieceSymbol[], PieceSymbol[]] = [[], []];
  for (const m of state.moves) {
    if (m.captured) {
      if (m.color === 'w') capturedBy[0].push(m.captured);
      else capturedBy[1].push(m.captured);
    }
  }
  capturedBy[0].sort((a, b) => SORT_ORDER[a] - SORT_ORDER[b]);
  capturedBy[1].sort((a, b) => SORT_ORDER[a] - SORT_ORDER[b]);

  const mat0 = capturedBy[0].reduce((sum, p) => sum + PIECE_VALUES[p], 0);
  const mat1 = capturedBy[1].reduce((sum, p) => sum + PIECE_VALUES[p], 0);

  const lastMove = state.moves.length > 0 ? state.moves[state.moves.length - 1] : null;

  return {
    chess,
    board,
    turn,
    inCheck,
    kingInCheckSquare,
    capturedBy,
    materialDiff: mat0 - mat1,
    lastMove,
  };
}

export function getChessLegalTargets(state: ChessGameState, from: Square): ChessLegalTarget[] {
  if (state.status !== 'playing') return [];
  const chess = buildChessInstance(state.moves);
  const verboseMoves = chess.moves({ square: from, verbose: true });

  const map = new Map<Square, ChessLegalTarget>();
  for (const m of verboseMoves) {
    if (!map.has(m.to)) {
      map.set(m.to, {
        to: m.to,
        isCapture: Boolean(m.captured),
        isPromotion: m.flags.includes('p'),
        isCastle: m.flags.includes('k') || m.flags.includes('q'),
      });
    }
  }
  return Array.from(map.values());
}

export function applyChessMove(
  state: ChessGameState,
  from: Square,
  to: Square,
  promotion?: PieceSymbol,
): { nextState: ChessGameState; move: ChessMoveRecord } | null {
  if (state.status !== 'playing') return null;
  const chess = buildChessInstance(state.moves);

  let result;
  try {
    result = chess.move({ from, to, promotion });
  } catch {
    return null;
  }
  if (!result) return null;

  const record: ChessMoveRecord = {
    from: result.from,
    to: result.to,
    promotion: result.promotion,
    san: result.san,
    color: result.color,
    captured: result.captured,
  };

  const moves = [...state.moves, record];
  let status: ChessStatus = 'playing';
  let winner: 0 | 1 | null = null;
  let statusDetail = '';

  if (chess.isCheckmate()) {
    status = 'checkmate';
    winner = result.color === 'w' ? 0 : 1;
    statusDetail = 'Xeque-mate!';
  } else if (chess.isStalemate()) {
    status = 'stalemate';
    statusDetail = 'Empate por afogamento (sem lances legais).';
  } else if (chess.isInsufficientMaterial()) {
    status = 'draw_insufficient';
    statusDetail = 'Empate por material insuficiente.';
  } else if (chess.isThreefoldRepetition()) {
    status = 'draw_threefold';
    statusDetail = 'Empate por repetição tripla da posição.';
  } else if (chess.isDraw()) {
    status = 'draw_fifty';
    statusDetail = 'Empate pela regra dos 50 lances.';
  }

  return {
    nextState: {
      moves,
      status,
      winner,
      statusDetail,
    },
    move: record,
  };
}

export function undoChessMove(state: ChessGameState): ChessGameState {
  if (state.moves.length === 0) return state;
  return {
    moves: state.moves.slice(0, -1),
    status: 'playing',
    winner: null,
    statusDetail: '',
  };
}
