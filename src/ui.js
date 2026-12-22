import { keyboardBindings } from "./keyboard-bindings.js";

export const byId = (id) => document.getElementById(id);
export const frame = byId("frame");
export const menu = byId("menu");
export const stage = byId("stage");
export const subtitleSizes = [23.5, 22.5, 32.5, 52];

const directions = ["↑", "→", "↓", "←"];
const faceKeys = { A: "×", B: "○", X: "□", Y: "△" };
const faces = { "×": "cross", "○": "circle", "□": "square", "△": "triangle" };
const systemKeys = { "≡": "options", "▱": "touchpad" };
const entities = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const landscapes = {
  violet: [],
  settings: ["frond-edges", "palm-fronds", "palm-ink"],
  pool: [
    "ladder-steel",
    "water-edge",
    "pool-tiles",
    "pool-chrome",
    "float-wash",
    "float-body",
    "float-neck",
    "float-beak",
    "float-shadow",
    "float-shadow-deep",
  ],
  boulevard: [
    "facade-outline",
    "facade-windows",
    "facade-stone",
    "facade-fins",
  ],
  waterway: [
    "gator-outline",
    "gator-body",
    "gator-hide",
    "gator-scales",
    "gator-snout",
    "gator-teeth",
  ],
};
const colorScale = [1, 7 / 6, 4 / 3, 5 / 3];
const calibrationSource = "https://grandtheftgta.com/assets/calibration.svg";
let narrate = () => {};

export function escapeText(text) {
  return String(text)
    .replace(/\p{Cc}|[\u200b-\u200d\ufeff\u2060]/gu, "")
    .replace(/[&<>"']/g, (character) => entities[character]);
}

function dpad(active) {
  const lobes = directions.map((direction, index) => {
    const highlight = active.includes(direction) ? " lit" : "";
    return `<b class="lobe lobe-${index}${highlight}"></b>`;
  });
  return `<i class="dpad" aria-hidden="true">${lobes.join("")}</i>`;
}

export function padIcon(key) {
  const symbol = faceKeys[key] ?? key;
  if (directions.includes(symbol)) return dpad(symbol);

  const face = faces[symbol];
  const shoulder = /^[LR][12]$/.test(symbol);
  const shape = face ?? systemKeys[symbol] ?? (shoulder ? "shoulder" : "stick");
  const trigger = shoulder && symbol.endsWith("2") ? " pad-trigger" : "";
  const interior = face
    ? `<svg class="ps-symbol" viewBox="0 0 24 24" focusable="false"><use href="#ps-${face}"/></svg>`
    : systemKeys[symbol]
      ? ""
      : `<span>${escapeText(symbol)}</span>`;
  return `<i class="key pad-key pad-${shape}${trigger}" aria-hidden="true">${interior}</i>`;
}

function keyboardHint(action) {
  return `<kbd class="pc-key" data-key-hint="${action}" aria-hidden="true">
    <span>${escapeText(keyboardBindings.hint(action))}</span>
  </kbd>`;
}

export function syncKeyboardHints() {
  for (const hint of document.querySelectorAll("[data-key-hint]")) {
    hint.firstElementChild.textContent = keyboardBindings.hint(
      hint.dataset.keyHint,
    );
  }
}

export function keycap(action, pad) {
  return keyboardHint(action) + padIcon(pad);
}

export function prompt(action, label, pad) {
  const cap = keycap(action, pad);
  const hint =
    action === "restoreTab"
      ? `<span class="control-backplate">${cap}</span>`
      : cap;
  return `<button type="button" class="prompt" data-action="${action}">
    <span class="button-label">${escapeText(label)}</span>${hint}
  </button>`;
}

export function adjustHint(subject) {
  const buttons = ["decrease", "increase"].map((action) => {
    const label = action[0].toUpperCase() + action.slice(1);
    return `<button type="button" data-action="${action}" aria-label="${label} ${escapeText(subject)}">
      ${keyboardHint(action)}
    </button>`;
  });
  return `<span class="brightness-adjust"><span class="button-label">Adjust</span>
    <span class="direction-pair">${dpad("←→")}${buttons.join("")}</span>
  </span>`;
}

export function arrow(action, previous = false) {
  return `<button type="button" class="arrow${previous ? " prev" : ""}" data-action="${action}"
    aria-label="${previous ? "Previous" : "Next"} option"><b aria-hidden="true"></b></button>`;
}

export function setNarrator(handler) {
  narrate = handler;
}

export function announce(message) {
  byId("status").textContent = message;
  narrate(message);
}

export function menuPrompt(action) {
  return menu.querySelector(
    `:is(.game-actions .prompt,.settings-tabs button)[data-action="${CSS.escape(action)}"]`,
  );
}

export function scenery(theme) {
  const layers = landscapes[theme];
  if (!layers) return "";
  return `<div class="scenery scenery--${theme}" aria-hidden="true">
    ${layers.map((name) => `<i class="scene-${name}"></i>`).join("")}
  </div>`;
}

export function menuLayout(content) {
  return `<div class="menu-layout">${content}</div>`;
}

export function applyUiPreferences(prefs) {
  const luma = 0.82 + 0.012 * prefs.brightness;
  frame.style.setProperty("--text", colorScale[prefs.type]);
  frame.style.setProperty("--luma", luma);
  frame.style.setProperty(
    "--luma-filter",
    prefs.brightness === 15 ? "none" : `brightness(${luma})`,
  );
  stage.style.setProperty(
    "--caption-size",
    `${subtitleSizes[prefs.subtitles]}px`,
  );
}

export function brightnessScreen(prefs) {
  return `<img class="calibration" alt="Rockstar Games brightness calibration symbol"
      draggable="false" src="${calibrationSource}">
    <section class="brightness-box">
      <h1 class="small-title">Brightness</h1>
      <div class="range-panel">
        <label for="brightness" class="range-caption">Brightness Level <output id="level">${prefs.brightness}</output></label>
        <input id="brightness" type="range" min="0" max="30" value="${prefs.brightness}">
      </div>
      <p>Adjust the value until the symbol is barely visible.</p>
    </section>`;
}

export function syncBrightness(prefs, defaultBrightness = 15) {
  const range = byId("brightness");
  if (!range) return;
  range.value = prefs.brightness;
  range.style.setProperty("--fill", `${(prefs.brightness / 30) * 100}%`);
  byId("level").value = prefs.brightness;
  menu.querySelector(
    '[data-action="reset"],[data-action="restoreSetting"]',
  ).disabled = prefs.brightness === defaultBrightness;
  menu.querySelector(".calibration").style.filter =
    `brightness(${2 ** ((prefs.brightness - 15) / 4)})`;
}

export function trackStage() {
  const resize = () => {
    const { width, height } = frame.getBoundingClientRect();
    if (!width || !height) return;
    const fit = Math.min(width / 1920, height / 1080);
    const fill = Math.max(width / 1920, height / 1080);
    frame.style.setProperty("--scale", fit);
    stage.style.setProperty("--art-zoom", fill / fit);
  };
  new ResizeObserver(resize).observe(frame);
  resize();
}
