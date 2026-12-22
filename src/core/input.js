// Keyboard + gamepad input. Held buttons are read each step; presses are latched
// until a physics step consumes them, so a quick tap is never lost between steps.
import { MOVE } from "../game/config.js";

const KEYS = {
  up: ["KeyW", "ArrowUp"],
  down: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  sprint: ["ShiftLeft", "ShiftRight"],
  shoot: ["Space"],
  curveLeft: ["KeyQ"],
  curveRight: ["KeyR"],
  pass: ["KeyE"],
  tackle: ["KeyC"],
  switch: ["Tab"],
  camera: ["KeyV"],
  pause: ["Escape", "KeyP"],
};
const PRESS = ["pass", "tackle", "switch", "camera", "pause", "shootDown", "shootUp"];
// Standard gamepad mapping.
const PAD = { shoot: 0, tackle: 1, pass: 2, switch: 3, curveLeft: 4, curveRight: 5, sprint: 7, camera: 8, pause: 9 };

export function createInput(target = typeof window !== "undefined" ? window : null) {
  const down = new Set();
  const latched = new Set();
  const virtual = { x: 0, y: 0, sprint: false, shoot: false, curveLeft: false, curveRight: false };
  let padPrev = {};
  let enabled = true;
  let shootWas = false;

  const has = (action) => KEYS[action].some((k) => down.has(k));
  const onKeyDown = (e) => {
    if (!enabled) return;
    const game = Object.values(KEYS).some((list) => list.includes(e.code));
    if (game) e.preventDefault();
    if (e.repeat) return;
    down.add(e.code);
    for (const a of ["pass", "tackle", "switch", "camera", "pause"]) if (KEYS[a].includes(e.code)) latched.add(a);
  };
  const onKeyUp = (e) => down.delete(e.code);
  const onBlur = () => down.clear();
  if (target) {
    target.addEventListener("keydown", onKeyDown);
    target.addEventListener("keyup", onKeyUp);
    target.addEventListener("blur", onBlur);
  }

  function readPad() {
    const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && Array.from(pads).find((p) => p && p.connected);
    if (!pad) return null;
    const btn = (i) => !!pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.3);
    const now = {};
    for (const [a, i] of Object.entries(PAD)) now[a] = btn(i);
    for (const a of ["pass", "tackle", "switch", "camera", "pause"]) if (now[a] && !padPrev[a]) latched.add(a);
    padPrev = now;
    let x = pad.axes[0] || 0;
    let y = -(pad.axes[1] || 0);
    if (Math.hypot(x, y) < MOVE.INPUT_DEADZONE) x = y = 0;
    return { ...now, x, y };
  }

  return {
    // Called once per physics step. move.x = right, move.y = forward (screen space).
    read() {
      const pad = readPad();
      let x = (has("right") ? 1 : 0) - (has("left") ? 1 : 0) + virtual.x;
      let y = (has("up") ? 1 : 0) - (has("down") ? 1 : 0) + virtual.y;
      if (pad) {
        x += pad.x;
        y += pad.y;
      }
      const m = Math.hypot(x, y);
      if (m > 1) {
        x /= m;
        y /= m;
      }
      const shoot = has("shoot") || virtual.shoot || !!(pad && pad.shoot);
      if (shoot && !shootWas) latched.add("shootDown");
      if (!shoot && shootWas) latched.add("shootUp");
      shootWas = shoot;
      return {
        x,
        y,
        sprint: has("sprint") || virtual.sprint || !!(pad && pad.sprint),
        shoot,
        curveLeft: has("curveLeft") || virtual.curveLeft || !!(pad && pad.curveLeft),
        curveRight: has("curveRight") || virtual.curveRight || !!(pad && pad.curveRight),
      };
    },
    consume(name) {
      if (!PRESS.includes(name) || !latched.has(name)) return false;
      latched.delete(name);
      return true;
    },
    // Scripted input for tests, bots and touch controls.
    setVirtual(state) {
      Object.assign(virtual, state);
    },
    press(name) {
      latched.add(name);
    },
    clear() {
      down.clear();
      latched.clear();
      Object.assign(virtual, { x: 0, y: 0, sprint: false, shoot: false, curveLeft: false, curveRight: false });
      shootWas = false;
    },
    setEnabled(on) {
      enabled = on;
      if (!on) down.clear();
    },
    dispose() {
      if (!target) return;
      target.removeEventListener("keydown", onKeyDown);
      target.removeEventListener("keyup", onKeyUp);
      target.removeEventListener("blur", onBlur);
    },
  };
}
