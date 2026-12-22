// Entry point. The game always imports visuals from src/visual/index.js, never from the stub.
import * as visual from "./visual/index.js";
import { createInput } from "./core/input.js";
import { PHYSICS } from "./game/config.js";
import { createMatch } from "./game/match.js";
import { LEVEL_LIST, levelById } from "./levels/index.js";
import { createHud } from "./ui/hud.js";
import { createMenus } from "./ui/menu.js";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("game");
const view = visual.createRenderer(canvas);
const input = createInput(window);
const hud = createHud(document.body);
const best = {}; // best stars this session (saving progress arrives in M3)

let match = null;
let current = 0;
let paused = false;
let loading = false;

const menus = createMenus(document.body, {
  levels: LEVEL_LIST,
  best,
  onPick: startLevel,
  onResume: resume,
  onRestart: () => startLevel(current),
  onMenu: showMenu,
  onNext: () => startLevel(current + 1),
});

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  view.resize(w, h);
  if (match) match.ctx.rig.setAspect(w / h);
}
window.addEventListener("resize", resize);

function endMatch() {
  if (match) match.dispose();
  match = null;
  hud.hide();
}

async function startLevel(id) {
  const level = levelById(id);
  if (!level || loading) return;
  loading = true;
  endMatch();
  menus.hideAll();
  input.clear();
  input.setEnabled(true);
  paused = false;
  current = id;
  const seed = Number(params.get("seed")) || 1 + Math.floor(Math.random() * 1e6);
  const m = await createMatch({ visual, view, level, input, hud, seed, aspect: window.innerWidth / window.innerHeight });
  match = m;
  m.on("end", (r) => {
    best[id] = Math.max(best[id] || 0, r.stars);
    setTimeout(() => {
      if (match !== m) return;
      input.setEnabled(false);
      menus.showResult(level, r, !!levelById(id + 1));
    }, 900);
  });
  hud.show();
  resize();
  loading = false;
}

function showMenu() {
  endMatch();
  paused = false;
  input.clear();
  input.setEnabled(false);
  menus.showLevels();
}

function pause() {
  if (!match || match.ended) return;
  paused = true;
  menus.showPause();
}

function resume() {
  paused = false;
  menus.hideAll();
  input.clear();
  input.setEnabled(true);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(PHYSICS.MAX_ACCUM, (now - last) / 1000);
  last = now;
  if (match && !match.ended && input.consume("pause")) {
    if (paused) resume();
    else pause();
  }
  if (match) {
    // Pause stops physics, AI, timers and animations; the frame is still drawn.
    const alpha = paused ? 1 : match.fixed.advance(dt);
    match.render(paused ? 0 : dt, alpha);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
resize();

if (params.has("debug")) {
  // Test hook for Playwright: read state and drive input.
  window.__rttc = {
    input,
    startLevel,
    showMenu,
    pause,
    resume,
    get paused() {
      return paused;
    },
    get state() {
      return match ? match.state() : null;
    },
    get ctx() {
      return match ? match.ctx : null;
    },
  };
}

const auto = Number(params.get("level"));
if (auto && levelById(auto)) startLevel(auto);
else showMenu();
