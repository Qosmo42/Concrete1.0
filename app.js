const G = window.Gomoku;
const STORAGE_KEY = "gomokuhelper";
const NEXT_STONE = { ".": "x", x: "o", o: "." };
const COLOR_CLASS = { x: "black", o: "ps-dot--light" }; // the plain .ps-dot is already the dark piece color
const STARS = new Set([[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]].map(([r, c]) => r * G.N + c));

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const hintEl = document.getElementById("hint");
const exactEl = document.getElementById("exact");
const undoEl = document.getElementById("undo");
const turnEl = document.getElementById("switch-turn");
const editEl = document.getElementById("edit");
const clearEl = document.getElementById("clear");

let scores = null;   // the moves it looked at, with their scores, best first
let cells = [];

/* ---------- the position ---------- */

const current = (minnie) => {
  const { state, player } = minnie.getState();
  return { state: G.normalize(state), player: player === 2 ? 2 : 1 };
};

const shown = (minnie) => {
  if (!minnie.editing) return current(minnie);
  const { state } = current(minnie);
  return { state: G.stateFor(minnie.editing.state.b, state.exact), player: minnie.editing.player };
};

/** New Game starts the rule being played, kept in step with the board shown. */
function matchVariant(minnie) {
  const { state } = current(minnie);
  if (minnie.initialState.exact !== state.exact) minnie.initialState = G.initialState(state.exact);
}

/* ---------- the keyboard ---------- */

// Arrow keys go to the next place that can be used, and the keyboard keeps its place when one turns off.
const keys = Playset.grid.keys(boardEl, { cells: () => cells, cols: G.N });

/* ---------- drawing ---------- */

/** 15 × 15 points: each a button with its bit of the lines drawn behind it. */
function buildBoard() {
  cells = Array.from({ length: G.SIZE }, (_, i) => {
    const r = Math.floor(i / G.N), c = i % G.N;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "ps-plain point";
    if (r === 0) el.classList.add("top");
    if (r === G.N - 1) el.classList.add("bottom");
    if (c === 0) el.classList.add("left");
    if (c === G.N - 1) el.classList.add("right");
    if (STARS.has(i)) el.classList.add("star");
    el.dataset.i = i;
    el.innerHTML = '<span class="ps-dot"></span>';
    boardEl.appendChild(el);
    return el;
  });
}

function render(minnie) {
  const { state, player } = shown(minnie);
  const s = G.symbolOf(player);
  const over = G.isOver(state);
  const line = new Set(G.winningLine(state));
  const aiTurn = minnie.isAiTurn();
  const live = !minnie.editing && !over && scores;
  const best = live ? scores[0].move : -1;

  cells.forEach((el, i) => {
    const stone = state.b[i];
    const playable = !minnie.editing && !over && !aiTurn && stone === ".";
    const dot = el.firstChild;
    dot.className = "ps-dot" + (stone !== "." ? " " + COLOR_CLASS[stone] : i === best ? " ps-dot--ghost is-suggested " + COLOR_CLASS[s] : "");
    dot.classList.toggle("is-won", line.has(i));
    el.classList.toggle("empty", stone === ".");
    el.classList.toggle("last", !minnie.editing && i === state.m && stone !== ".");
    el.classList.toggle("dim", over && !!state.w && stone !== "." && !line.has(i));
    el.disabled = !playable && !minnie.editing;
    const r = Math.floor(i / G.N) + 1, c = "ABCDEFGHJKLMNOP"[i % G.N];
    let label = `${c}${G.N + 1 - r}: ` + (stone === "." ? "empty" : G.NAMES[stone]);
    if (minnie.editing) label += ", tap to change";
    else if (i === best) label += ", best move";
    else if (i === state.m && stone !== ".") label += ", last move";
    el.setAttribute("aria-label", label);
  });

  boardEl.classList.toggle("over", over);
  boardEl.classList.toggle("editing", !!minnie.editing);

  statusEl.classList.toggle("is-over", over);
  if (state.w) statusEl.textContent = `${G.NAMES[state.w]} wins!`;
  else if (over) statusEl.textContent = "It's a draw.";
  else statusEl.innerHTML = `<span class="ps-dot ${COLOR_CLASS[s]}"></span>${G.NAMES[s]} to move`;

  hintEl.textContent = hintText(minnie, player, over, !minnie.shouldShowBestMove(), aiTurn);
  exactEl.checked = state.exact;
  undoEl.disabled = !minnie.canUndo();
  turnEl.textContent = G.NAMES[G.symbolOf(G.other(player))] + "'s turn instead";
  turnEl.disabled = aiTurn;
  editEl.textContent = minnie.editing ? "Done" : "Edit board";
  editEl.disabled = aiTurn;
  editEl.classList.toggle("ps-btn--primary", !!minnie.editing);
  clearEl.hidden = !minnie.editing;
  keys.keep();
}

function hintText(minnie, player, over, playing, aiTurn) {
  if (minnie.editing) return "Tap a point to change it: black, white, empty. Tap Done when the board matches yours.";
  if (over) return "Undo a move, edit the board or start a new game.";
  if (aiTurn) return `MinnieMax is choosing ${G.NAMES[G.symbolOf(player)]}'s move…`;
  if (playing) return "Your move: tap a point to place a stone.";
  if (!scores) return "Thinking…";
  const me = G.NAMES[G.symbolOf(player)];
  const them = G.NAMES[G.symbolOf(G.other(player))];
  const { outcome, moves } = MinnieMax.readScore(scores[0], G.WIN);
  const mine = Math.ceil(moves / 2);
  if (outcome === "win") return mine === 1 ? `${me} wins with the ringed point.` : `Best move: the ringed point. ${me} should win in ${mine} moves.`;
  if (outcome === "lose") return `${them} should win from here. Best try: the ringed point.`;
  return `Best move, looking ${scores[0].depth === 1 ? "1 move" : `${scores[0].depth} moves`} ahead: the ringed point.`;
}

/* ---------- thinking ---------- */

function think(minnie) {
  scores = null;
  render(minnie);
  minnie.getSuggestions().then((moves) => {
    if (!moves) return; // nothing to show, or the board has changed since
    scores = moves;
    render(minnie);
  });
}

/* ---------- moves and tools ---------- */

function play(minnie, i) {
  if (minnie.editing || minnie.isAiTurn()) return;
  const { state, player } = current(minnie);
  if (G.isOver(state) || state.b[i] !== ".") return;
  const next = G.getNextState(state, player, i);
  minnie.pushState(next.state, next.player);
}

/** A new game with the other rule, kept as a step so Undo brings the old game back. */
function setRule(minnie, exact) {
  const { state } = current(minnie);
  if (state.exact === exact) return;
  minnie.pushState(G.initialState(exact), 1);
}

/** Keep the edited board as a new step, so Undo brings back the old one. */
function stopEditing(minnie) {
  minnie.stopEditing(shown(minnie).state);
}

buildBoard();

new MinnieMax({
  el: document.querySelector(".minniemax"),
  localStorageKey: STORAGE_KEY,
  initialState: G.initialState(),
  getMoves: ({ state, player }) => G.getMoves(state, player),
  getNextState: ({ state, player, move }) => G.getNextState(state, player, move),
  getStateScore: ({ state, player, movesRemaining }) => G.getStateScore(state, player, movesRemaining),
  isGameOver: ({ state }) => G.isOver(state),
  getStateKey: ({ state, player }) => state.b + player,
  isValidState: ({ state }) => {
    const ok = G.normalize(state);
    return !!state && ok.b === state.b && ok.w === state.w && ok.exact === state.exact;
  },
  onChange: ({ minnie }) => {
    matchVariant(minnie);
    think(minnie);
  },
  onReady: ({ minnie }) => {
    boardEl.addEventListener("click", (e) => {
      const pt = e.target.closest(".point");
      if (!pt) return;
      const i = Number(pt.dataset.i);
      if (minnie.editing) {
        minnie.editing.state.b = minnie.editing.state.b.slice(0, i) + NEXT_STONE[minnie.editing.state.b[i]] + minnie.editing.state.b.slice(i + 1);
        return render(minnie);
      }
      play(minnie, i);
    });
    exactEl.addEventListener("change", () => setRule(minnie, exactEl.checked));
    undoEl.addEventListener("click", () => minnie.undo());
    turnEl.addEventListener("click", () => minnie.switchTurn());
    editEl.addEventListener("click", () => (minnie.editing ? stopEditing(minnie) : minnie.startEditing()));
    clearEl.addEventListener("click", () => {
      if (!minnie.editing) return;
      minnie.editing.state.b = ".".repeat(G.SIZE);
      render(minnie);
    });
    window.GomokuApp = {
      minnie, play, setRule,
      get scores() { return scores; },
      get editing() { return !!minnie.editing; },
    };
  },
});
