// Wires everything together: start screen, settings panel, audio source, effects and the render loop.
import { openSource, listInputDevices, SOURCES } from "./core/audio-source.js";
import { listEffects, loadEffect, settingValues, liveServer } from "./core/effects.js";
import { Loop } from "./core/loop.js";
import { THEMES, themeColors } from "./core/palette.js";
import { loadSettings, getSettings, updateSettings, updateEffectSetting } from "./core/settings.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isDesktop = params.get("app") === "desktop";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = { effects: [], source: null };
const loop = new Loop({ canvas2d: $("c2d"), canvasGl: $("cgl"), onError: (effect, err) => markBroken(effect.id, err) });
// for the browser console: loopscope.loop.lastFrame shows what effects get right now
window.loopscope = { loop, state, startSource };

function showError(msg) {
  $("error").hidden = !msg;
  $("error").textContent = msg || "";
}

// ---------- effects ----------
async function refreshEffects(entries) {
  const loaded = await Promise.all(entries.map(loadEffect));
  state.effects = loaded.map((e) => (e.effect ? { ...e, effect: { ...e.effect, id: e.id } } : e));
  for (const e of state.effects) if (e.error) console.warn(`[loopscope] effect "${e.id}" not loaded:\n${e.error}`);
  renderEffectList();
  const s = getSettings();
  const wanted = state.effects.find((e) => e.id === s.effect && e.effect) || state.effects.find((e) => e.effect);
  if (wanted) selectEffect(wanted.id);
}

function renderEffectList() {
  $("fx-count").textContent = String(state.effects.length).padStart(2, "0");
  const ol = $("effects");
  ol.replaceChildren(
    ...state.effects.map((e, i) => {
      const li = document.createElement("li");
      li.dataset.id = e.id;
      if (e.error) li.className = "broken";
      const b = document.createElement("button");
      b.innerHTML = `<span class="n">${String(i + 1).padStart(2, "0")}</span><span class="name"></span><span class="by"></span>`;
      b.querySelector(".name").textContent = e.effect?.name || e.id;
      b.querySelector(".by").textContent = e.error ? "ERR" : e.effect.type === "shader" ? "GL" : "2D";
      b.title = e.error || e.effect.description || "";
      b.onclick = () => selectEffect(e.id);
      li.append(b);
      return li;
    }),
  );
}

function selectEffect(id) {
  const entry = state.effects.find((e) => e.id === id);
  if (!entry) return;
  if (entry.error) return showError(`effects/${id}.js could not be loaded:\n${entry.error}`);
  showError("");
  updateSettings({ effect: id });
  const values = settingValues(entry.effect, getSettings().effects[id]);
  try {
    loop.setEffect(entry.effect, values);
  } catch (err) {
    return markBroken(id, err);
  }
  for (const li of $("effects").children) li.classList.toggle("active", li.dataset.id === id);
  renderEffectSettings(entry.effect, values);
  $("fx-name").textContent = entry.effect.name;
  $("effects").querySelector("li.active")?.scrollIntoView({ block: "nearest" });
}

function markBroken(id, err) {
  const entry = state.effects.find((e) => e.id === id);
  if (entry) entry.error = err?.message || String(err);
  console.error(err);
  renderEffectList();
  showError(`effects/${id}.js stopped with an error:\n${err?.message || err}`);
}

function renderEffectSettings(effect, values) {
  const box = $("effect-settings");
  box.replaceChildren();
  for (const [key, s] of Object.entries(effect.settings || {})) {
    const label = document.createElement("label");
    const save = (v) => {
      values[key] = v;
      updateEffectSetting(effect.id, key, v);
    };
    if (s.type === "toggle") {
      label.className = "toggle";
      label.innerHTML = `<span></span><input type="checkbox" />`;
      const input = label.querySelector("input");
      input.checked = values[key];
      input.onchange = () => save(input.checked);
    } else {
      label.className = "field";
      label.innerHTML = `<span><span></span><output></output></span>`;
      let input;
      if (s.type === "select") {
        input = document.createElement("select");
        for (const o of s.options) input.add(new Option(o, o));
        input.value = values[key];
        input.onchange = () => save(input.value);
      } else {
        input = document.createElement("input");
        input.type = s.type === "color" ? "color" : "range";
        if (s.type === "range") Object.assign(input, { min: s.min, max: s.max, step: s.step ?? (s.max - s.min) / 100 });
        input.value = values[key];
        const out = label.querySelector("output");
        if (s.type === "range") out.textContent = values[key];
        input.oninput = () => {
          const v = s.type === "range" ? Number(input.value) : input.value;
          if (s.type === "range") out.textContent = v;
          save(v);
        };
      }
      label.append(input);
    }
    const title = label.querySelector("span span") || label.querySelector("span");
    title.textContent = s.label || key;
    box.append(label);
  }
}

// ---------- audio ----------
const sourceKinds = () => Object.keys(SOURCES);

// opens the folder or file picker; resolves with the chosen files (empty when cancelled)
function pickFiles(folder = true) {
  const input = $(folder ? "folder-input" : "files-input");
  return new Promise((resolve) => {
    input.value = "";
    input.onchange = () => resolve([...input.files]);
    input.oncancel = () => resolve([]);
    input.click();
  });
}

function updatePlayer() {
  const p = state.source?.player;
  $("player").hidden = !p;
  if (!p) return;
  $("track").textContent = `${p.index + 1}/${p.files.length} · ${p.title}`;
  $("play").textContent = p.playing ? "⏸" : "▶";
}

async function startSource(kind, files = null) {
  const s = getSettings();
  if (kind === "files" && !files) {
    files = await pickFiles(true);
    if (!files.length) {
      $("source").value = s.source;
      return false;
    }
  }
  state.source?.stop();
  state.source = null;
  $("start-hint").textContent = kind === "system" && !isDesktop ? 'Pick a screen or tab and tick "Share system audio".' : "";
  try {
    state.source = await openSource(kind, { deviceId: s.inputDeviceId, files });
    if (state.source.player) state.source.player.onChange = updatePlayer;
    updatePlayer();
  } catch (err) {
    $("start-hint").textContent = err.message;
    showError(err.message);
    return false;
  }
  updateSettings({ source: kind });
  loop.setSource(state.source);
  $("source").value = kind;
  await fillDevices();
  showError("");
  return true;
}

async function fillDevices() {
  const show = getSettings().source === "input";
  $("device-field").hidden = !show;
  if (!show) return;
  const devices = await listInputDevices();
  $("device").replaceChildren(...devices.map((d) => new Option(d.label, d.id)));
  $("device").value = getSettings().inputDeviceId || devices[0]?.id || "";
}

// ---------- panel ----------
function setTheme(id) {
  loop.theme = themeColors(id);
  document.documentElement.style.setProperty("--accent", loop.theme.colors.accent);
  updateSettings({ theme: id });
}

function togglePanel(show = $("panel").hidden) {
  $("panel").hidden = !show;
  $("show").hidden = show;
}

function buildPanel() {
  const s = getSettings();
  $("source").replaceChildren(...sourceKinds().map((k) => new Option(SOURCES[k], k)));
  $("source").value = s.source;
  $("source").onchange = () => startSource($("source").value);
  $("device").onchange = () => {
    updateSettings({ inputDeviceId: $("device").value });
    startSource("input");
  };
  $("theme").replaceChildren(...Object.entries(THEMES).map(([k, t]) => new Option(t.name, k)));
  $("theme").value = s.theme in THEMES ? s.theme : "ink";
  $("theme").onchange = () => setTheme($("theme").value);
  $("sensitivity").value = s.sensitivity;
  $("sens-out").textContent = `${Number(s.sensitivity).toFixed(2)}×`;
  $("sensitivity").oninput = () => {
    const v = Number($("sensitivity").value);
    loop.sensitivity = v;
    $("sens-out").textContent = `${v.toFixed(2)}×`;
    updateSettings({ sensitivity: v });
  };
  $("prev").onclick = () => state.source?.player?.previous();
  $("next").onclick = () => state.source?.player?.next();
  $("play").onclick = () => state.source?.player?.toggle();
  $("shuffle").onchange = () => state.source?.player && (state.source.player.shuffle = $("shuffle").checked);
  $("pick-folder").onclick = async () => { const f = await pickFiles(true); if (f.length) startSource("files", f); };
  $("pick-files").onclick = async () => { const f = await pickFiles(false); if (f.length) startSource("files", f); };
  $("hide").onclick = () => togglePanel(false);
  $("show").onclick = () => togglePanel(true);
  addEventListener("keydown", (e) => {
    if (e.target.closest?.("input, select, textarea")) return;
    if (e.key === "h" || e.key === "H") togglePanel();
    if (e.key === " " && state.source?.player) { e.preventDefault(); state.source.player.toggle(); }
  });
}

// the deck's LCD: tempo, a small pixel spectrum, level LEDs and a scrolling line
const lcdPeaks = new Float32Array(25);
function updateMeter() {
  const f = loop.lastFrame;
  if (f && !$("panel").hidden) {
    $("m-bpm").textContent = f.bpm ? String(f.bpm).padStart(3, "0") : "---";
    for (const k of ["bass", "mid", "treble"]) $(`m-${k}`).style.transform = `scaleX(${(Math.round(f[k] * 20) / 20).toFixed(2)})`;
    const c = $("lcd-spec"), g = c.getContext("2d"), accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
    g.clearRect(0, 0, c.width, c.height);
    const cols = lcdPeaks.length, cw = c.width / cols, rows = 11, rh = c.height / rows;
    for (let i = 0; i < cols; i++) {
      const v = f.spectrum[Math.floor((i / cols) * 60)];
      lcdPeaks[i] = Math.max(v, lcdPeaks[i] - 0.04);
      const lit = Math.round(v * rows), peak = Math.min(rows - 1, Math.round(lcdPeaks[i] * rows));
      for (let r = 0; r < rows; r++) {
        g.fillStyle = accent;
        g.globalAlpha = r < lit ? 0.95 : r === peak ? 0.7 : 0.08;
        g.fillRect(i * cw + 1, c.height - (r + 1) * rh + 1, cw - 2, rh - 2);
      }
    }
    g.globalAlpha = 1;
    const p = state.source?.player;
    const line = [p ? `${p.index + 1}. ${p.title}` : state.source?.label || "NO INPUT", loop.effect?.name, f.bpm ? `${f.bpm} BPM` : ""].filter(Boolean).join("  ***  ").toUpperCase();
    if ($("marquee").textContent !== line) $("marquee").textContent = line;
  }
  setTimeout(updateMeter, 50);
}

// drag the deck by its title bar; the position is remembered
function makeDraggable() {
  const deck = $("panel"), bar = $("titlebar");
  const saved = JSON.parse(localStorage.getItem("loopscope:deck") || "null");
  if (saved) Object.assign(deck.style, { left: `${saved.x}px`, top: `${saved.y}px` });
  bar.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    const r = deck.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    bar.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const x = Math.max(0, Math.min(innerWidth - r.width, ev.clientX - dx)), y = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy));
      Object.assign(deck.style, { left: `${x}px`, top: `${y}px` });
    };
    const up = () => {
      bar.removeEventListener("pointermove", move);
      localStorage.setItem("loopscope:deck", JSON.stringify({ x: parseInt(deck.style.left), y: parseInt(deck.style.top) }));
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up, { once: true });
  });
}

// ---------- start ----------
async function init() {
  const s = await loadSettings();
  loop.sensitivity = s.sensitivity;
  setTheme(s.theme in THEMES ? s.theme : "ink");
  buildPanel();
  makeDraggable();
  await refreshEffects(await listEffects());

  // live reload: a saved or new effect file shows up without restarting
  if (liveServer) {
    const events = new EventSource("api/events");
    events.addEventListener("effects", async (e) => {
      const current = getSettings().effect;
      await refreshEffects(JSON.parse(e.data));
      selectEffect(current);
    });
  }

  const order = isDesktop ? ["system", "files", "demo", "input"] : ["files", "demo", "system", "input"];
  const labels = { system: isDesktop ? "Start with system audio" : "Use system audio", files: "Play a music folder", demo: "Try the demo signal", input: "Use a microphone / input" };
  $("start-buttons").replaceChildren(
    ...order.map((kind) => {
      const b = document.createElement("button");
      b.textContent = labels[kind];
      b.onclick = async () => {
        if (await startSource(kind)) {
          $("start").hidden = true;
          togglePanel(true);
        }
      };
      return b;
    }),
  );
  if (reducedMotion) $("start-hint").textContent = "Reduced motion is on: effects still react, but consider a calm effect like Bars.";
  loop.run();
  updateMeter();

  // ?source=demo skips the start screen (used by the screenshot script and handy while writing effects)
  const auto = params.get("source");
  if (params.get("effect")) selectEffect(params.get("effect"));
  if (auto && SOURCES[auto] && (await startSource(auto))) {
    $("start").hidden = true;
    togglePanel(params.get("panel") !== "0");
  }
}

init();
