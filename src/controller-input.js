const storageKey = "grand-theft-gta.input-method";
const commands = {
  0: "select",
  1: "back",
  2: "square",
  3: "triangle",
  4: "previousTab",
  5: "nextTab",
  9: "menu",
  11: "rightStick",
};
const directions = ["up", "down", "left", "right"];
const threshold = 0.55;
const scrollDeadzone = 0.18;
const scrollSpeed = 720;

function storedMethod() {
  try {
    const stored = localStorage.getItem(storageKey);
    return stored === "keyboard" || stored === "controller"
      ? stored
      : undefined;
  } catch {
    return undefined;
  }
}

function connectedPads() {
  return Array.from(navigator.getGamepads()).filter((pad) => pad?.connected);
}

function snapshots(pads) {
  const entries = pads.map((pad) => [
    pad.index,
    pad.buttons.map((button) => button.pressed || button.value > threshold),
  ]);
  return new Map(entries);
}

function directionOf(pad, buttons) {
  const pressed = directions.find((_, index) => buttons[12 + index]);
  if (pressed) return pressed;
  const [x = 0, y = 0] = pad.axes;
  if (Math.max(Math.abs(x), Math.abs(y)) < threshold) return "";
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? "left" : "right";
  return y < 0 ? "up" : "down";
}

function familyOf(id = "") {
  if (/xbox|xinput|045e/i.test(id)) return "xbox";
  if (/nintendo|joy-con|pro controller|057e/i.test(id)) return "nintendo";
  return "playstation";
}

let method = storedMethod();
let state = "waiting";
let active;
let pairByPress = false;
let disconnected = false;
let initialized = false;
let before = new Map();
let frameRequest = 0;
let heldDirection = "";
let repeatTime = 0;
let lastScrollFrame;
let scrollRemainder = 0;
let onInput, onStatus, onRelease, onScroll;

function status() {
  if (method !== "controller")
    return {
      label: "Keyboard",
      instructions:
        "Use the arrow keys to navigate, Enter to select, and Esc to go back.",
    };
  if (state === "connected") {
    const deviceName = active.id.replace(
      /\p{Cc}|[\u200B-\u200D\uFEFF\u2060]/gu,
      "",
    );
    return {
      label: "Connected · " + deviceName,
      instructions:
        "Use the D-pad or left stick to navigate. Use the bottom face button to select and the right face button to go back. Select Pair Controller to change controllers.",
    };
  }
  if (state === "unavailable")
    return {
      label: "Controller access unavailable",
      instructions: window.isSecureContext
        ? "Open this page directly in a browser with gamepad access, or choose Keyboard."
        : "Open this page over HTTPS or localhost to use a controller.",
    };
  if (state === "unmapped")
    return {
      label: "Unrecognized button layout",
      instructions:
        "Connect a controller with a standard gamepad layout, or choose Keyboard.",
    };
  if (pairByPress)
    return {
      label: "Choose a controller",
      instructions: "Press a button on the controller you want to use.",
    };
  return {
    label: disconnected
      ? "Controller disconnected · Waiting for input"
      : "Waiting for a controller",
    instructions:
      "Connect by USB or Bluetooth. If your controller doesn’t appear, press a button on it while this page is active.",
  };
}

function isActive(pad) {
  return active && pad?.index === active.index && pad.id === active.id;
}

function resetScroll() {
  lastScrollFrame = undefined;
  scrollRemainder = 0;
}

function update(nextState, pad) {
  if (
    nextState === state &&
    active?.index === pad?.index &&
    active?.id === pad?.id
  )
    return;
  if (active && !isActive(pad)) onRelease?.(null);
  resetScroll();
  state = nextState;
  active = pad ? { index: pad.index, id: pad.id } : undefined;
  if (active) disconnected = false;
  document.documentElement.dataset.padFamily = familyOf(active?.id);
  onStatus?.();
}

function scrollStick(tilt, time) {
  const elapsed = Math.min(time - (lastScrollFrame ?? time), 50) / 1000;
  lastScrollFrame = time;
  if (Math.abs(tilt) <= scrollDeadzone) {
    scrollRemainder = 0;
    return;
  }
  const intensity = (Math.abs(tilt) - scrollDeadzone) / (1 - scrollDeadzone);
  scrollRemainder += Math.sign(tilt) * intensity * scrollSpeed * elapsed;
  const pixels = Math.trunc(scrollRemainder);
  if (!pixels) return;
  scrollRemainder -= pixels;
  onScroll?.(pixels);
}

function schedule() {
  if (
    !frameRequest &&
    method === "controller" &&
    onInput &&
    !document.hidden &&
    document.hasFocus() &&
    state !== "unavailable"
  ) {
    frameRequest = requestAnimationFrame(poll);
  }
}

function selectPad(pads, standard, pressed) {
  if (active) disconnected = true;
  heldDirection = "";
  update(pads.length && !standard.length ? "unmapped" : "waiting");
  const chosen = pairByPress
    ? standard.find((pad) =>
        pressed
          .get(pad.index)
          .some((held, index) => held && !before.get(pad.index)?.[index]),
      )
    : standard[0];
  if (!chosen) return;
  pairByPress = false;
  update("connected", chosen);
  // A held input can finish pairing. Wait for release before it operates the menu.
  heldDirection = directionOf(chosen, pressed.get(chosen.index));
  repeatTime = Infinity;
}

function readPad(pad, pressed, time) {
  const previous = before.get(pad.index) ?? [];
  for (const [index, command] of Object.entries(commands)) {
    if (previous[index] && !pressed[index]) onRelease?.("pad-" + command);
  }
  scrollStick(pad.axes[3] || 0, time);
  const edge = pressed.findIndex(
    (held, index) => held && !previous[index] && commands[index],
  );
  const navigation = directionOf(pad, pressed);
  let movement = "";
  if (heldDirection !== navigation) {
    heldDirection = navigation;
    repeatTime = time + 380;
    movement = navigation;
  } else if (navigation && time >= repeatTime) {
    repeatTime = time + 135;
    movement = navigation;
  }
  const button = commands[edge];
  if (button) onInput(button, "pad-" + button);
  else if (movement) onInput(movement, null);
}

function poll(time) {
  frameRequest = 0;
  let pads;
  try {
    pads = connectedPads();
  } catch {
    update("unavailable");
    return;
  }
  const pressed = snapshots(pads);
  const standard = pads.filter((pad) => pad.mapping === "standard");
  const pad = standard.find(isActive);
  if (pad) readPad(pad, pressed.get(pad.index), time);
  else selectPad(pads, standard, pressed);
  before = pressed;
  schedule();
}

function stop() {
  cancelAnimationFrame(frameRequest);
  frameRequest = 0;
  heldDirection = "";
  before.clear();
  resetScroll();
}

function prime() {
  if (method !== "controller") return;
  try {
    const pads = connectedPads();
    before = snapshots(pads);
    const pad = pads.find(isActive);
    heldDirection = pad ? directionOf(pad, before.get(pad.index)) : "";
    repeatTime = Infinity;
    if (state === "unavailable") update("waiting");
  } catch {
    update("unavailable");
  }
  schedule();
}

function pair() {
  if (method !== "controller") return;
  pairByPress = Boolean(active);
  disconnected = false;
  update("waiting");
  prime();
  onStatus?.();
}

function applyMethod() {
  stop();
  if (method) document.documentElement.dataset.inputMethod = method;
  if (method === "controller") {
    pair();
    return;
  }
  disconnected = false;
  pairByPress = false;
  update("waiting");
  onStatus?.();
}

function setMethod(next) {
  if (next === method || (next !== "keyboard" && next !== "controller")) return;
  method = next;
  try {
    localStorage.setItem(storageKey, method);
  } catch {
    // Controller changes are usable even when the browser rejects persistent storage.
  }
  applyMethod();
}

function init(handleInput, handleStatus, handleRelease, handleScroll) {
  onInput = handleInput;
  onStatus = handleStatus;
  onRelease = handleRelease;
  onScroll = handleScroll;
  if (!initialized) {
    initialized = true;
    window.addEventListener("blur", stop);
    window.addEventListener("focus", prime);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stop();
      else prime();
    });
    window.addEventListener("gamepadconnected", () => {
      if (state === "unavailable") prime();
      else schedule();
    });
    window.addEventListener("gamepaddisconnected", (event) => {
      before.delete(event.gamepad.index);
      if (!isActive(event.gamepad)) return;
      disconnected = true;
      update("waiting");
      schedule();
    });
  }
  applyMethod();
}

export const controllerInput = {
  init,
  setMethod,
  pair,
  status,
  get method() {
    return method;
  },
};
