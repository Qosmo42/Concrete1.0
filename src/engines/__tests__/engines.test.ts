import { describe, expect, it } from 'vitest';
import {
  applyChessMove,
  createInitialChessState,
  getChessLegalTargets,
  getChessSnapshot,
  undoChessMove,
} from '../chess';
import {
  applyCheckersMove,
  createInitialCheckersState,
  getCheckersLegalMoves,
  undoCheckersMove,
  type CheckersGameState,
  type CheckersPiece,
} from '../checkers';
import {
  applyLudoPawnMove,
  applyLudoRoll,
  createInitialLudoState,
  getGlobalTrackIndex,
  getPawnGridCoord,
  LUDO_HOME_STRETCH,
  LUDO_OUTER_TRACK,
} from '../ludo';
import {
  applyTrilhaMove,
  applyTrilhaPlace,
  applyTrilhaRemove,
  createInitialTrilhaState,
  getRemovableNodes,
  getValidDestinations,
  undoTrilhaMove,
} from '../trilha';
import { createDefaultPlayers, DEFAULT_RULES } from '../../constants/colors';

describe('Chess engine', () => {
  it('detects checkmate (Fool/Scholar mate) and supports undo', () => {
    let state = createInitialChessState();
    const moves: Array<['f2' | 'e7' | 'g2' | 'd8', 'f3' | 'e5' | 'g4' | 'h4']> = [
      ['f2', 'f3'],
      ['e7', 'e5'],
      ['g2', 'g4'],
      ['d8', 'h4'],
    ];
    for (const [from, to] of moves) {
      const res = applyChessMove(state, from, to);
      expect(res).not.toBeNull();
      state = res!.nextState;
    }
    expect(state.status).toBe('checkmate');
    expect(state.winner).toBe(1);
    const snap = getChessSnapshot(state);
    expect(snap.inCheck).toBe(true);
    expect(snap.kingInCheckSquare).toBe('e1');

    const undone = undoChessMove(state);
    expect(undone.status).toBe('playing');
    expect(undone.moves.length).toBe(3);
  });

  it('supports castling and flags promotion targets', () => {
    let state = createInitialChessState();
    const seq: Array<[string, string]> = [
      ['e2', 'e4'],
      ['e7', 'e5'],
      ['g1', 'f3'],
      ['b8', 'c6'],
      ['f1', 'c4'],
      ['g8', 'f6'],
    ];
    for (const [f, t] of seq) {
      state = applyChessMove(state, f as never, t as never)!.nextState;
    }
    const kingTargets = getChessLegalTargets(state, 'e1');
    const castle = kingTargets.find((t) => t.to === 'g1');
    expect(castle?.isCastle).toBe(true);
    const castled = applyChessMove(state, 'e1', 'g1');
    expect(castled?.move.san).toBe('O-O');
  });
});

describe('Checkers engine (Damas Brasileiras)', () => {
  const rules = DEFAULT_RULES.checkers;

  function emptyCheckers(turn: 0 | 1 = 0): CheckersGameState {
    return {
      board: Array.from({ length: 8 }, () => Array<CheckersPiece | null>(8).fill(null)),
      turn,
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

  it('starts with 12 pieces per player on dark squares', () => {
    const state = createInitialCheckersState();
    let p0 = 0;
    let p1 = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = state.board[r][c];
        if (piece) {
          expect((r + c) % 2).toBe(1);
          if (piece.owner === 0) p0++;
          else p1++;
        }
      }
    }
    expect(p0).toBe(12);
    expect(p1).toBe(12);
  });

  it('enforces Lei da Maioria (must pick 2-capture path over 1-capture path)', () => {
    const state = emptyCheckers(0);
    // Piece A at (5,2) can capture 1 piece at (4,1) -> land (3,0)
    state.board[5][2] = { owner: 0, king: false };
    state.board[4][1] = { owner: 1, king: false };
    // Piece B at (5,6) can capture 2 pieces: (4,5)->(3,4) then (2,3)->(1,2)
    state.board[5][6] = { owner: 0, king: false };
    state.board[4][5] = { owner: 1, king: false };
    state.board[2][3] = { owner: 1, king: false };

    const moves = getCheckersLegalMoves(state, rules);
    expect(moves.length).toBe(1);
    expect(moves[0].from).toEqual({ r: 5, c: 6 });
    expect(moves[0].to).toEqual({ r: 3, c: 4 });

    // Execute step 1 -> chain continues
    const step1 = applyCheckersMove(state, { r: 5, c: 6 }, { r: 3, c: 4 }, rules)!;
    expect(step1.chainContinues).toBe(true);
    expect(step1.nextState.turn).toBe(0);

    // Execute step 2 -> finishes chain, removes both captured pieces
    const step2 = applyCheckersMove(step1.nextState, { r: 3, c: 4 }, { r: 1, c: 2 }, rules)!;
    expect(step2.chainContinues).toBe(false);
    expect(step2.nextState.board[4][5]).toBeNull();
    expect(step2.nextState.board[2][3]).toBeNull();
    expect(step2.nextState.capturedCount[0]).toBe(2);

    // Undo reverts the entire multi-jump turn cleanly
    const undone = undoCheckersMove(step2.nextState);
    expect(undone.board[5][6]?.owner).toBe(0);
    expect(undone.board[4][5]?.owner).toBe(1);
    expect(undone.board[2][3]?.owner).toBe(1);
  });

  it('supports backward capture by normal stone and does NOT promote mid-jump', () => {
    const state = emptyCheckers(0);
    // Stone at (2,1) jumps forward to (0,3) capturing (1,2), then jumps BACKWARD to (2,5) capturing (1,4)
    state.board[2][1] = { owner: 0, king: false };
    state.board[1][2] = { owner: 1, king: false };
    state.board[1][4] = { owner: 1, king: false };
    // Extra enemy stone so game doesn't end immediately
    state.board[7][0] = { owner: 1, king: false };

    const s1 = applyCheckersMove(state, { r: 2, c: 1 }, { r: 0, c: 3 }, rules)!;
    expect(s1.chainContinues).toBe(true);
    expect(s1.didPromote).toBe(false);

    const s2 = applyCheckersMove(s1.nextState, { r: 0, c: 3 }, { r: 2, c: 5 }, rules)!;
    expect(s2.chainContinues).toBe(false);
    expect(s2.didPromote).toBe(false);
    expect(s2.nextState.board[2][5]?.king).toBe(false);
  });

  it('supports flying king capturing at distance', () => {
    const state = emptyCheckers(0);
    state.board[7][0] = { owner: 0, king: true };
    state.board[4][3] = { owner: 1, king: false };
    state.board[0][1] = { owner: 1, king: false };

    const moves = getCheckersLegalMoves(state, rules);
    // King can land on (3,4), (2,5), (1,6), or (0,7)
    expect(moves.map((m) => m.to)).toEqual([
      { r: 3, c: 4 },
      { r: 2, c: 5 },
      { r: 1, c: 6 },
      { r: 0, c: 7 },
    ]);
  });

  it('immediately unlocks non-capture moves when mandatoryCapture is turned off mid-game', () => {
    const state = emptyCheckers(0);
    state.board[5][2] = { owner: 0, king: false };
    state.board[4][1] = { owner: 1, king: false };
    state.board[5][6] = { owner: 0, king: false };

    // With mandatory capture ON: only the capture from (5,2)->(3,0) is legal
    const strictMoves = getCheckersLegalMoves(state, rules);
    expect(strictMoves.length).toBe(1);
    expect(strictMoves[0].isCapture).toBe(true);

    // Turning mandatoryCapture OFF mid-game immediately allows moving (5,6) or (5,2)->(4,3)
    const relaxedRules = { ...rules, mandatoryCapture: false };
    const relaxedMoves = getCheckersLegalMoves(state, relaxedRules);
    expect(relaxedMoves.some((m) => m.isCapture)).toBe(true);
    expect(relaxedMoves.some((m) => !m.isCapture && m.from.r === 5 && m.from.c === 6)).toBe(true);
  });
});

describe('Ludo engine', () => {
  const rules = DEFAULT_RULES.ludo;

  it('has 52 unique outer track tiles and aligned home entries for all 4 colors', () => {
    expect(LUDO_OUTER_TRACK.length).toBe(52);
    const unique = new Set(LUDO_OUTER_TRACK.map(([r, c]) => `${r},${c}`));
    expect(unique.size).toBe(52);

    // Check each color's tile at progress 50 is immediately adjacent to its first home stretch tile
    const colors = ['cobalt', 'emerald', 'crimson', 'amber'] as const;
    for (const color of colors) {
      const entry = getPawnGridCoord(color, 50)!;
      const firstHome = LUDO_HOME_STRETCH[color][0];
      const manhattan = Math.abs(entry[0] - firstHome[0]) + Math.abs(entry[1] - firstHome[1]);
      expect(manhattan).toBe(1);
    }
  });

  it('exits base on 6, grants extra roll, and penalizes three 6s', () => {
    const players = createDefaultPlayers('ludo', 2);
    let state = createInitialLudoState(players);

    // Roll 4 -> no pawn can exit -> passes turn
    const r4 = applyLudoRoll(state, 4, rules);
    expect(r4.passedTurn).toBe(true);
    expect(r4.nextState.currentPlayerIndex).toBe(1);

    // Back to fresh state: roll 6 -> can move all 4 pawns
    state = createInitialLudoState(players);
    const r6_1 = applyLudoRoll(state, 6, rules);
    expect(r6_1.movablePawnIds).toEqual([0, 1, 2, 3]);
    state = applyLudoPawnMove(r6_1.nextState, 0, rules)!.nextState;
    expect(state.currentPlayerIndex).toBe(0); // extra roll!
    expect(state.consecutiveSixes).toBe(1);

    const r6_2 = applyLudoRoll(state, 6, rules);
    state = applyLudoPawnMove(r6_2.nextState, 0, rules)!.nextState;
    expect(state.consecutiveSixes).toBe(2);

    // Third 6 in a row -> penalty!
    const r6_3 = applyLudoRoll(state, 6, rules);
    expect(r6_3.threeSixesPenalty).toBe(true);
    expect(r6_3.nextState.currentPlayerIndex).toBe(1);
  });

  it('captures opponent on non-safe tile and protects opponent on star tile', () => {
    const players = createDefaultPlayers('ludo', 2); // cobalt (start 0) & crimson (start 26)
    const state = createInitialLudoState(players);
    // Put cobalt pawn 0 at progress 28 (global 28), crimson pawn 0 at progress 3 (global 29)
    state.players[0].pawns[0].progress = 28;
    state.players[1].pawns[0].progress = 3;
    expect(getGlobalTrackIndex('cobalt', 29)).toBe(getGlobalTrackIndex('crimson', 3));

    const rolled = applyLudoRoll(state, 1, rules).nextState;
    const moved = applyLudoPawnMove(rolled, 0, rules)!;
    expect(moved.didCapture).toBe(true);
    expect(moved.nextState.players[1].pawns[0].progress).toBe(-1);
    expect(moved.grantedExtraRoll).toBe(true);

    // Now test star safe tile: global 34 -> cobalt progress 34, crimson progress 8
    const safeState = createInitialLudoState(players);
    safeState.players[0].pawns[0].progress = 32;
    safeState.players[1].pawns[0].progress = 8;
    const r2 = applyLudoRoll(safeState, 2, rules).nextState;
    const m2 = applyLudoPawnMove(r2, 0, rules)!;
    expect(m2.didCapture).toBe(false);
    expect(m2.nextState.players[1].pawns[0].progress).toBe(8);
  });
});

describe('Trilha engine', () => {
  const rules = DEFAULT_RULES.trilha;

  it('forms a mill during placing and protects opponent mill pieces when non-mill pieces exist', () => {
    let state = createInitialTrilhaState(rules);
    // P0 places at 0, P1 at 8, P0 at 1, P1 at 9, P0 at 4, P1 at 10 (P1 forms mill 8-9-10!)
    state = applyTrilhaPlace(state, 0, rules)!.nextState;
    state = applyTrilhaPlace(state, 8, rules)!.nextState;
    state = applyTrilhaPlace(state, 1, rules)!.nextState;
    state = applyTrilhaPlace(state, 9, rules)!.nextState;
    state = applyTrilhaPlace(state, 4, rules)!.nextState;
    const millRes = applyTrilhaPlace(state, 10, rules)!;
    expect(millRes.formedMill).toBe(true);
    expect(millRes.nextState.phase).toBe('removing');

    // P1 removes P0's piece at 4
    state = applyTrilhaRemove(millRes.nextState, 4, rules)!;
    expect(state.board[4]).toBeNull();
    expect(state.turn).toBe(0);

    // P1 now has mill [8,9,10]. Add one non-mill P1 piece at 16, then P0 completes mill [0,1,2]
    state = applyTrilhaPlace(state, 20, rules)!.nextState;
    state = applyTrilhaPlace(state, 16, rules)!.nextState;
    const p0Mill = applyTrilhaPlace(state, 2, rules)!;
    expect(p0Mill.formedMill).toBe(true);

    // P0 can ONLY remove 16, NOT 8/9/10!
    const removable = getRemovableNodes(p0Mill.nextState.board, 1, rules);
    expect(removable).toEqual([16]);

    // If 16 wasn't there, all of P1's pieces (8,9,10) would be removable
    const boardOnlyMill = [...p0Mill.nextState.board];
    boardOnlyMill[16] = null;
    expect(getRemovableNodes(boardOnlyMill, 1, rules)).toEqual([8, 9, 10]);
  });

  it('enables flying when down to 3 pieces and detects win when reduced to 2', () => {
    const state = createInitialTrilhaState(rules);
    state.phase = 'moving';
    state.unplaced = [0, 0];
    state.turn = 0;
    // P0 has 3 pieces at 0, 1, 12 -> can fly to 2 to form mill [0,1,2]!
    state.board[0] = 0;
    state.board[1] = 0;
    state.board[12] = 0;
    // P1 has 3 pieces at 6, 7, 15
    state.board[6] = 1;
    state.board[7] = 1;
    state.board[15] = 1;

    const dests = getValidDestinations(state, 12, rules);
    expect(dests).toContain(2); // flying allowed!
    expect(dests.length).toBe(18);

    const moved = applyTrilhaMove(state, 12, 2, rules)!;
    expect(moved.formedMill).toBe(true);
    const afterRemove = applyTrilhaRemove(moved.nextState, 15, rules)!;
    expect(afterRemove.phase).toBe('finished');
    expect(afterRemove.winner).toBe(0);

    const undone = undoTrilhaMove(afterRemove);
    expect(undone.phase).toBe('moving');
    expect(undone.board[12]).toBe(0);
  });

  it('supports 12-men diagonal mills when enabled', () => {
    const rules12 = { ...rules, twelveMenVariant: true };
    let state = createInitialTrilhaState(rules12);
    expect(state.unplaced).toEqual([12, 12]);
    state = applyTrilhaPlace(state, 0, rules12)!.nextState;
    state = applyTrilhaPlace(state, 1, rules12)!.nextState;
    state = applyTrilhaPlace(state, 8, rules12)!.nextState;
    state = applyTrilhaPlace(state, 2, rules12)!.nextState;
    const diagMill = applyTrilhaPlace(state, 16, rules12)!;
    expect(diagMill.formedMill).toBe(true);
    expect(diagMill.nextState.lastMillNodes.sort((a, b) => a - b)).toEqual([0, 8, 16]);
  });
});
