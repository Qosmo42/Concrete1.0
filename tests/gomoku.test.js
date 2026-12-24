// Run with: npm test, or node tests/gomoku.test.js   (FUZZ=n for more random games)
"use strict";
const G = require("../gomoku.js");
const { seeded } = require("playset/utils").random;

const { check, eq, section, done } = require("./check.js").suite();

const N = G.N;
const at = (r, c) => r * N + c;
/** A board with stones at the given points: { x: [[r, c], ...], o: [...] }. */
function board({ x = [], o = [] }) {
  const b = ".".repeat(G.SIZE).split("");
  x.forEach(([r, c]) => (b[at(r, c)] = "x"));
  o.forEach(([r, c]) => (b[at(r, c)] = "o"));
  return b.join("");
}
const S = (stones, exact = false) => G.stateFor(board(stones), exact);

/* ---------- MinnieMax on its own ---------- */
const MinnieMax = require("minnie-max");
const timer = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => (ms ? timer(fn, ms, ...args) : setImmediate(fn, ...args));
const rules = {
  getMoves: ({ state, player }) => G.getMoves(state, player),
  getNextState: ({ state, player, move }) => G.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => G.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => G.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
};
const search = (state, player, movesAhead) =>
  new MinnieMax({ ...rules, maxMovesAhead: movesAhead, efforts: { medium: Infinity } }).getScoredMoves(state, player);

/** Plain search over every empty point near a stone (no pruning, no move limit): can the player force a win within `depth` moves? */
function forced(state, player, depth) {
  if (state.w) return state.w === G.symbolOf(player) ? 1 : -1;
  if (depth === 0) return 0;
  let best = -1;
  for (const m of G.candidates(state.b, G.symbolOf(player), Infinity)) {
    const nx = G.getNextState(state, player, m);
    const v = -forced(nx.state, nx.player, depth - 1);
    if (v > best) best = v;
    if (best === 1) break;
  }
  return best;
}

(async () => {
  section("The board", () => {
    const s = G.initialState();
    eq("15 × 15, empty, five or more wins", [s.b.length, s.exact, s.w, s.m], [225, false, "", -1]);
    eq("572 runs of five", G.RUNS.length, 572);
    eq("the first move goes in the middle", G.getMoves(s, 1), [G.CENTER]);
    const one = G.getNextState(s, 1, G.CENTER).state;
    eq("then only points near a stone, at most a dozen", G.getMoves(one, 2).length, G.MAX_MOVES);
    check("all within two of it", G.getMoves(one, 2).every((i) => Math.abs(Math.floor(i / N) - 7) <= 2 && Math.abs((i % N) - 7) <= 2));
  });

  section("Five in a row", () => {
    eq("across", S({ x: [[3, 2], [3, 3], [3, 4], [3, 5], [3, 6]] }).w, "x");
    eq("down", S({ o: [[2, 9], [3, 9], [4, 9], [5, 9], [6, 9]] }).w, "o");
    eq("diagonally", S({ x: [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]] }).w, "x");
    eq("the other diagonal", S({ x: [[10, 14], [11, 13], [12, 12], [13, 11], [14, 10]] }).w, "x");
    eq("four isn't enough", S({ x: [[3, 2], [3, 3], [3, 4], [3, 5]] }).w, "");
    eq("a gap breaks it", S({ x: [[3, 2], [3, 3], [3, 5], [3, 6], [3, 7]] }).w, "");
    eq("lines don't wrap round the edge", S({ x: [[3, 12], [3, 13], [3, 14], [4, 0], [4, 1]] }).w, "");
    const six = { x: [[5, 1], [5, 2], [5, 3], [5, 4], [5, 5], [5, 6]] };
    eq("six in a row wins, normally", S(six).w, "x");
    eq("but not when only exactly five counts", S(six, true).w, "");
    const move = G.getNextState(S({ x: [[7, 3], [7, 4], [7, 6], [7, 7]], o: [[0, 0], [0, 1], [0, 2], [0, 3]] }), 1, at(7, 5));
    eq("filling the gap wins on the move", [move.state.w, move.state.m], ["x", at(7, 5)]);
    eq("and the line is found", G.winningLine(move.state), [at(7, 3), at(7, 4), at(7, 5), at(7, 6), at(7, 7)]);
    check("after a win, nothing more can be played", G.getMoves(move.state, 2).length === 0);
    eq("a taken point can't be played", G.getNextState(G.initialState(), 1, 300).state.b, ".".repeat(225));
  });

  section("Choosing moves", () => {
    const four = S({ x: [[7, 3], [7, 4], [7, 5], [7, 6]], o: [[6, 3], [6, 4], [6, 5]] });
    eq("a move that wins comes first", G.getMoves(four, 1)[0] === at(7, 7) || G.getMoves(four, 1)[0] === at(7, 2), true);
    check("a move that stops a win is always there", G.getMoves(four, 2).includes(at(7, 2)) && G.getMoves(four, 2).includes(at(7, 7)));
  });

  section("Saved games", () => {
    eq("nothing saved: a new game", G.normalize(null), G.initialState());
    eq("a broken board: a new game with its rule", G.normalize({ b: "zz", exact: true }), G.initialState(true));
    eq("a good save keeps its board, with the winner worked out again", G.normalize({ b: board({ x: [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5]] }), m: at(1, 5) }).w, "x");
    eq("a last move on an empty point is dropped", G.normalize({ b: ".".repeat(225), m: 4 }).m, -1);
  });

  section("Scoring", () => {
    const s = G.getNextState(G.initialState(), 1, G.CENTER).state;
    check("a stone in the middle helps black", G.promise(s.b, "x") > G.promise(s.b, "o"));
    check("three in a row beats three apart", G.promise(board({ x: [[7, 6], [7, 7], [7, 8]] }), "x") > G.promise(board({ x: [[2, 2], [7, 7], [12, 12]] }), "x"));
    const won = S({ x: [[3, 2], [3, 3], [3, 4], [3, 5], [3, 6]] });
    eq("a win scores WIN plus the moves left", G.getStateScore(won, 1, 2), G.WIN + 2);
    eq("a loss nothing", G.getStateScore(won, 2, 2), 0);
  });

  await section("MinnieMax", async () => {
    const four = S({ x: [[7, 3], [7, 4], [7, 5], [7, 6]], o: [[6, 3], [6, 4], [6, 5], [8, 8]] });
    const win = (await search(four, 1, 3))[0];
    eq("it takes a win", [G.outcome(win.score), [at(7, 2), at(7, 7)].includes(win.move)], ["win", true]);
    const threat = S({ x: [[7, 3], [7, 4], [7, 5], [7, 6], [0, 0]], o: [[6, 3], [6, 4], [6, 5], [8, 3]] });
    const block = (await search(threat, 2, 2))[0];
    check("it blocks a four", [at(7, 2), at(7, 7)].includes(block.move), block.move);
    const open = S({ x: [[7, 5], [7, 6], [7, 7]], o: [[6, 6], [8, 8]] });
    const stop = (await search(open, 2, 3))[0];
    check("it stops an open three before it becomes an open four", [at(7, 4), at(7, 8), at(7, 3), at(7, 9)].includes(stop.move), stop.move);
    const ahead = S({ x: [[7, 5], [7, 6], [7, 7]], o: [[3, 3], [12, 12]] });
    const make = (await search(ahead, 1, 3))[0];
    eq("an open three with its move: an open four wins", G.outcome(make.score), "win");

    // Against a plain search over every nearby point: wins it can force in 3 moves.
    const rnd = seeded(3);
    let tried = 0, agree = 0;
    for (let k = 0; k < 200 && tried < 8; k++) {
      let state = G.initialState(), player = 1;
      for (let m = 0; m < 12 && !state.w; m++) {
        const near = G.candidates(state.b, G.symbolOf(player), 6);
        ({ state, player } = G.getNextState(state, player, near[Math.floor(rnd() * near.length)]));
      }
      if (state.w) continue;
      const truth = forced(state, player, 3);
      if (truth !== 1) continue;
      tried++;
      const best = (await search(state, player, 3))[0];
      if (G.outcome(best.score) === "win") agree++;
    }
    check(`it finds every win a full search finds within 3 moves (${tried} positions)`, tried >= 4 && agree === tried, [agree, tried]);
  });

  section("Random games", () => {
    const fuzz = Number(process.env.FUZZ) || 60;
    const rnd = seeded(13);
    let ok = 0;
    for (let g = 0; g < fuzz; g++) {
      let state = G.initialState(g % 2 === 1), player = 1, plies = 0;
      while (!G.isOver(state) && plies < 225) {
        const empties = [];
        for (let i = 0; i < G.SIZE; i++) if (state.b[i] === ".") empties.push(i);
        ({ state, player } = G.getNextState(state, player, empties[Math.floor(rnd() * empties.length)]));
        plies++;
      }
      const again = G.stateFor(state.b, state.exact);
      const fine = G.isOver(state) && (!state.w || (again.w === state.w && G.winningLine(state).length >= 5));
      if (fine) ok++;
    }
    check(`random games end in a win or a full board, and the board agrees (${fuzz} games)`, ok === fuzz, ok);
  });

  done();
})();
