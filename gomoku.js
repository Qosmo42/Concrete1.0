/* Gomoku rules and scoring for MinnieMax, shared by the page and the tests.
 *
 * A state is { b, exact, w, m }:
 *   b      the board, 15 × 15 points row by row from the top: "." empty, "x" black, "o" white
 *   exact  true when only exactly five in a row wins (six or more doesn't); false: five or more
 *   w      the winner, "x" or "o", or "" while nobody has won
 *   m      the last point played, or -1
 * Player 1 plays black and moves first; player 2 plays white. A move is a point's number,
 * 0 to 224. A full board with no winner is a draw.
 *
 * The board has 225 points, too many to look at every one. MinnieMax gets only the empty
 * points within two of a stone, scored by the runs of five through them that either player
 * could still fill, and only the most promising few of those: always including any that
 * wins or stops a win.
 *
 * A win scores WIN plus the moves left to look ahead, so a sooner win scores higher. A
 * position the search stops short of scores by every run of five points a player could
 * still fill (none of the other's stones in it), by how many of their stones it holds.
 */
(function (root) {
  "use strict";

  const N = 15;
  const SIZE = N * N;
  const CENTER = (N * N - 1) / 2;
  const WIN = 1000000;
  const SYMBOLS = { 1: "x", 2: "o" };
  const NAMES = { x: "Black", o: "White" };
  /** What a run of five holding 0 to 4 of a player's stones (and none of the other's) is worth. */
  const RUN_WEIGHTS = [0, 1, 10, 80, 700];
  /** For choosing moves: what it's worth to bring a run to 1 to 5 stones. */
  const MOVE_WEIGHTS = [0, 1, 6, 40, 400, 50000];
  const MAX_MOVES = 12;

  const Grid = typeof Playset !== "undefined" ? Playset.grid : require("playset/utils").grid;
  const RUNS = Grid.lines(5, N); // every run of five points: 572 of them
  const RUNS_THROUGH = Array.from({ length: SIZE }, () => []);
  RUNS.forEach((run, k) => run.forEach((i) => RUNS_THROUGH[i].push(k)));
  /** The points within two of each point, for choosing where to play. */
  const NEAR = Array.from({ length: SIZE }, (_, i) => {
    const r = Math.floor(i / N), c = i % N, out = [];
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      const rr = r + dr, cc = c + dc;
      if ((dr || dc) && rr >= 0 && rr < N && cc >= 0 && cc < N) out.push(rr * N + cc);
    }
    return out;
  });
  const WAYS = [[0, 1], [1, 0], [1, 1], [1, -1]];

  const symbolOf = (player) => SYMBOLS[player];
  const other = (player) => (player === 1 ? 2 : 1);
  const otherSymbol = (s) => (s === "x" ? "o" : "x");

  function initialState(exact = false) {
    return { b: ".".repeat(SIZE), exact: !!exact, w: "", m: -1 };
  }

  const isFull = (b) => b.indexOf(".") === -1;
  const isOver = (state) => !!state.w || isFull(state.b);

  /** The longest unbroken lines through point i of its stone, one per direction that reaches five. */
  function runsAt(b, i) {
    const s = b[i];
    if (s === ".") return [];
    const r = Math.floor(i / N), c = i % N;
    const out = [];
    for (const [dr, dc] of WAYS) {
      const line = [i];
      for (const sign of [-1, 1]) {
        let rr = r + dr * sign, cc = c + dc * sign;
        while (rr >= 0 && rr < N && cc >= 0 && cc < N && b[rr * N + cc] === s) {
          if (sign < 0) line.unshift(rr * N + cc); else line.push(rr * N + cc);
          rr += dr * sign; cc += dc * sign;
        }
      }
      if (line.length >= 5) out.push(line);
    }
    return out;
  }

  /** Does the stone at i win? Five in a row, or with `exact`, exactly five. */
  function winsAt(b, i, exact) {
    return runsAt(b, i).some((line) => (exact ? line.length === 5 : true));
  }

  /** The winning line of stones for a finished game, or []. */
  function winningLine(state) {
    if (!state.w) return [];
    const tries = state.m >= 0 ? [state.m] : [];
    for (let i = 0; i < SIZE; i++) if (state.b[i] === state.w) tries.push(i);
    for (const i of tries) {
      if (state.b[i] !== state.w) continue;
      const line = runsAt(state.b, i).find((l) => (state.exact ? l.length === 5 : true));
      if (line) return line;
    }
    return [];
  }

  /** How promising point i is for the player to move: for their runs, and for blocking the other's. */
  function moveScore(b, i, s) {
    const t = otherSymbol(s);
    let attack = 0, defend = 0;
    for (const k of RUNS_THROUGH[i]) {
      let mine = 0, theirs = 0;
      for (const j of RUNS[k]) { if (b[j] === s) mine++; else if (b[j] === t) theirs++; }
      if (!theirs) attack += MOVE_WEIGHTS[mine + 1];
      if (!mine) defend += MOVE_WEIGHTS[theirs + 1];
    }
    // Winning beats blocking, and blocking a five beats anything short of winning.
    return attack * 1.1 + defend;
  }

  /** The empty points worth looking at, most promising first. */
  function candidates(b, s, limit = MAX_MOVES) {
    if (b.indexOf("x") < 0 && b.indexOf("o") < 0) return [CENTER];
    const near = new Set();
    for (let i = 0; i < SIZE; i++) if (b[i] !== ".") for (const j of NEAR[i]) if (b[j] === ".") near.add(j);
    const scored = [...near].map((i) => [i, moveScore(b, i, s)]).sort((a, z) => z[1] - a[1] || a[0] - z[0]);
    // Anything that wins or stops a win stays in, however many that is.
    const must = scored.filter(([, v]) => v >= MOVE_WEIGHTS[5]).length;
    return scored.slice(0, Math.max(limit, must)).map(([i]) => i);
  }

  function getMoves(state, player) {
    if (isOver(state)) return [];
    return candidates(state.b, symbolOf(player));
  }

  function getNextState(state, player, move) {
    if (isOver(state) || !(move >= 0 && move < SIZE) || state.b[move] !== ".") return { state, player };
    const s = symbolOf(player);
    const b = state.b.slice(0, move) + s + state.b.slice(move + 1);
    return { state: { b, exact: state.exact, w: winsAt(b, move, state.exact) ? s : "", m: move }, player: other(player) };
  }

  /** A state for a board set by hand, with the winner worked out. */
  function stateFor(b, exact, m = -1) {
    let w = "";
    for (let i = 0; i < SIZE && !w; i++) if (b[i] !== "." && winsAt(b, i, exact)) w = b[i];
    return { b, exact: !!exact, w, m: m >= 0 && m < SIZE && b[m] !== "." ? m : -1 };
  }

  /** A saved state from an older or broken copy: keep what makes sense, or start fresh. */
  function normalize(state) {
    if (!state || typeof state !== "object") return initialState();
    const exact = state.exact === true;
    const ok = typeof state.b === "string" && state.b.length === SIZE && /^[.xo]+$/.test(state.b);
    return ok ? stateFor(state.b, exact, Number.isInteger(state.m) ? state.m : -1) : initialState(exact);
  }

  /** How promising the board looks for one player: the runs of five they could still fill. */
  function promise(b, s) {
    const t = otherSymbol(s);
    let score = 0;
    for (const run of RUNS) {
      let mine = 0;
      for (const j of run) {
        const p = b[j];
        if (p === s) mine++;
        else if (p === t) { mine = -1; break; }
      }
      if (mine > 0) score += RUN_WEIGHTS[Math.min(mine, 4)];
    }
    return score;
  }

  /** MinnieMax's scorer: what the position is worth to `player`. */
  function getStateScore(state, player, movesRemaining) {
    const s = symbolOf(player);
    if (state.w) return state.w === s ? WIN + movesRemaining : 0;
    if (isFull(state.b)) return 0;
    return promise(state.b, s);
  }

  function outcome(score) {
    if (score >= WIN) return "win";
    if (score <= -WIN) return "lose";
    return "even";
  }

  const api = {
    N, SIZE, CENTER, WIN, NAMES, RUNS, MAX_MOVES, initialState, isFull, isOver, runsAt, winsAt, winningLine,
    moveScore, candidates, getMoves, getNextState, stateFor, normalize, promise, getStateScore, outcome, symbolOf, other,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Gomoku = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
