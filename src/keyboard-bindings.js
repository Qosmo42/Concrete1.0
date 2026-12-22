const movement = {
  "Move forward": "KeyW",
  "Move left": "KeyA",
  "Move backward": "KeyS",
  "Move right": "KeyD",
};
const steering = { "Steer left": "KeyA", "Steer right": "KeyD" };
const common = { Map: "KeyM", Pause: "Escape" };

const layouts = {
  Menu: {
    previousRow: "ArrowUp",
    nextRow: "ArrowDown",
    decrease: "ArrowLeft",
    increase: "ArrowRight",
    continue: "Enter",
    back: "Escape",
    prevTab: "KeyQ",
    nextTab: "KeyE",
    restoreSetting: "KeyR",
    restoreTab: "Shift+KeyR",
    settings: "KeyF",
    previewPause: "KeyP",
    sound: "KeyM",
  },
  "On Foot": {
    ...movement,
    Run: "ShiftLeft",
    "Jump / Climb": "Space",
    Crouch: "ControlLeft",
    Cover: "KeyQ",
    Interact: "KeyE",
    Aim: "MouseRight",
    Shoot: "MouseLeft",
    Holster: "Tab",
    Melee: "KeyR",
    Cellphone: "ArrowUp",
    "Look Behind": "KeyC",
    ...common,
  },
  Aiming: {
    ...movement,
    Aim: "MouseRight",
    Shoot: "MouseLeft",
    Reload: "KeyR",
    "Zoom Scope In": "WheelUp",
    "Zoom Scope Out": "WheelDown",
    "Switch Shoulder": "KeyH",
    Cover: "KeyQ",
    ...common,
  },
  Melee: {
    ...movement,
    Run: "ShiftLeft",
    "Lock On": "MouseRight",
    "Light Attack": "MouseLeft",
    "Heavy Attack": "KeyR",
    Grapple: "KeyE",
    Dodge: "Space",
    Block: "KeyQ",
    ...common,
  },
  "Land / Water Vehicles": {
    Accelerate: "KeyW",
    "Brake / Reverse": "KeyS",
    ...steering,
    Handbrake: "Space",
    Horn: "KeyE",
    Headlights: "KeyH",
    "Exit Vehicle": "KeyF",
    "Radio Controls": "KeyQ",
    "Look Behind": "KeyC",
    ...common,
  },
  Aircraft: {
    Accelerate: "KeyW",
    Decelerate: "KeyS",
    "Yaw left": "KeyA",
    "Yaw right": "KeyD",
    "Pitch up": "Numpad5",
    "Pitch down": "Numpad8",
    "Roll left": "Numpad4",
    "Roll right": "Numpad6",
    "Landing Gear": "KeyG",
    Fire: "Space",
    "Exit Aircraft": "KeyF",
    ...common,
  },
  Bicycle: {
    Pedal: "KeyW",
    ...steering,
    Sprint: "CapsLock",
    "Front Brake": "KeyQ",
    "Rear Brake": "KeyS",
    "Bunny Hop": "Space",
    Dismount: "KeyF",
    "Look Behind": "KeyC",
    ...common,
  },
};

const menuNames = {
  previousRow: "Previous row",
  nextRow: "Next row",
  decrease: "Previous value",
  increase: "Next value",
  continue: "Select",
  back: "Back",
  prevTab: "Previous tab",
  nextTab: "Next tab",
  restoreSetting: "Restore default",
  restoreTab: "Restore all",
  settings: "Open settings",
  previewPause: "Pause preview",
  sound: "Toggle sound",
};
const keyNames = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Enter: "Enter ↵",
  Escape: "Esc",
  Space: "Space",
  Backquote: "`",
  Minus: "−",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  ShiftLeft: "Left Shift",
  ShiftRight: "Right Shift",
  ControlLeft: "Left Ctrl",
  ControlRight: "Right Ctrl",
  CapsLock: "Caps Lock",
  MouseLeft: "Left Click",
  MouseRight: "Right Click",
  WheelUp: "Wheel Up",
  WheelDown: "Wheel Down",
};
const menuAliases = {
  Space: "continue",
  Backspace: "back",
  PageUp: "prevTab",
  PageDown: "nextTab",
};
const hintAliases = { start: "continue", reset: "restoreSetting" };
const cinemaDefaults = { share: "KeyY", shareX: "KeyX" };
const cinemaFollow = "KeyA";
const storageKey = "grand-theft-gta.keyboard-bindings.v1";
const modifiers = /^(Shift|Control)(Left|Right)$/;
const tabAndModifiers =
  /(?:Tab|ShiftLeft|ShiftRight|ControlLeft|ControlRight|CapsLock)$/;
const allowedCode =
  /^(?:Shift\+)?(?:Key[A-Z]|Digit[0-9]|Numpad(?:[0-9]|Add|Subtract|Decimal|Divide|Multiply|Enter)|Arrow(?:Up|Down|Left|Right)|Enter|Escape|Space|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Shift(?:Left|Right)|Control(?:Left|Right)|CapsLock|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/;

function canBind(context, code) {
  return (
    typeof code === "string" &&
    allowedCode.test(code) &&
    (context !== "Menu" || !tabAndModifiers.test(code))
  );
}

function readBindings() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}

function checkedBindings(context, defaults, saved) {
  const changes = {};
  for (const [action, code] of Object.entries(defaults)) {
    const value = saved?.[action];
    if (canBind(context, value) && value !== code) changes[action] = value;
  }
  const combined = Object.values({ ...defaults, ...changes });
  return new Set(combined).size === combined.length ? changes : {};
}

const stored = readBindings();
const changes = Object.fromEntries(
  Object.entries(layouts).map(([context, defaults]) => [
    context,
    checkedBindings(context, defaults, stored[context]),
  ]),
);
// Older profiles may include custom cinema shortcuts. Keep the current Follow shortcut free.
const storedCinema = Object.fromEntries(
  Object.entries(stored.Menu ?? {}).filter(([, code]) => code !== cinemaFollow),
);
const cinemaChanges = checkedBindings("Menu", cinemaDefaults, storedCinema);
const cinemaKeys = {
  ...cinemaDefaults,
  ...cinemaChanges,
  followX: cinemaFollow,
};

function save() {
  const bindings = { ...changes, Menu: { ...changes.Menu, ...cinemaChanges } };
  try {
    localStorage.setItem(storageKey, JSON.stringify(bindings));
  } catch {
    // The current page still honors the binding when storage is unavailable.
  }
  document.dispatchEvent(new Event("keyboardbindingschange"));
}

function get(context, action) {
  if (
    !Object.hasOwn(layouts, context) ||
    !Object.hasOwn(layouts[context], action)
  )
    return undefined;
  return changes[context]?.[action] ?? layouts[context][action];
}

function actionName(context, action) {
  return context === "Menu" ? menuNames[action] : action;
}

function label(code = "") {
  if (code.startsWith("Shift+")) return "Shift + " + label(code.slice(6));
  return (
    keyNames[code] ??
    code
      .replace(/^(Key|Digit)/, "")
      .replace(/^Numpad/, "Num ")
      .replace(/^Page(Up|Down)$/, "Page $1")
  );
}

function hint(action) {
  return label(
    cinemaKeys[action] ?? get("Menu", hintAliases[action] ?? action),
  );
}

function combination(event) {
  return (
    (event.shiftKey && !event.code.startsWith("Shift") ? "Shift+" : "") +
    event.code
  );
}

function command(event) {
  if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing)
    return undefined;
  const code = combination(event);
  const match = Object.keys(layouts.Menu).find(
    (action) => get("Menu", action) === code,
  );
  if (match) return match;
  const alias = menuAliases[code];
  return alias && get("Menu", alias) === layouts.Menu[alias]
    ? alias
    : undefined;
}

function cinemaCommand(event) {
  if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing)
    return undefined;
  const code = combination(event);
  return Object.keys(cinemaKeys).find((action) => cinemaKeys[action] === code);
}

function assignBinding(context, action, code) {
  const defaults = layouts[context];
  const conflict = Object.keys(defaults).find(
    (other) => other !== action && get(context, other) === code,
  );
  if (conflict)
    return (
      "Already assigned to " +
      actionName(context, conflict) +
      ". Choose another key."
    );
  if (code === defaults[action]) delete changes[context][action];
  else changes[context][action] = code;
  save();
  return "";
}

function edit(context, action, button) {
  const dialog = document.getElementById("binding-dialog");
  const current = get(context, action);
  if (!dialog || dialog.open || current === undefined) return;

  const message = dialog.querySelector('[role="status"]');
  const reset = dialog.querySelector("[data-key-default]");
  const cancel = dialog.querySelector("[data-key-cancel]");
  const defaultCode = layouts[context][action];
  dialog.querySelector("h2").textContent = actionName(context, action);
  message.textContent = "Press a key to assign it.";
  reset.disabled = current === defaultCode;

  function apply(code) {
    const error = assignBinding(context, action, code);
    if (error) message.textContent = error;
    else dialog.close();
  }

  let heldModifier = "";
  reset.onclick = () => apply(defaultCode);
  cancel.onclick = () => dialog.close();
  dialog.onkeydown = (event) => {
    event.stopPropagation();
    if (!event.repeat)
      heldModifier = modifiers.test(event.code) ? event.code : "";
    if (context === "Menu" && event.key === "Tab") return;
    if (event.key === "Escape") {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (
      (event.key === "Enter" || event.key === " ") &&
      event.target.closest("button")
    )
      return;
    event.preventDefault();
    if (event.repeat || event.isComposing || modifiers.test(event.code)) return;
    const code = combination(event);
    if (
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      !canBind(context, code)
    ) {
      message.textContent =
        "Choose a letter, number, arrow, or another keyboard key.";
      return;
    }
    apply(code);
  };
  dialog.onkeyup = (event) => {
    event.stopPropagation();
    if (
      context !== "Menu" &&
      event.code === heldModifier &&
      !event.altKey &&
      !event.metaKey
    )
      apply(event.code);
  };
  dialog.onclose = () => {
    dialog.onkeydown = null;
    dialog.onkeyup = null;
    reset.onclick = null;
    cancel.onclick = null;
    if (button?.isConnected) button.focus({ preventScroll: true });
  };
  dialog.showModal();
  message.focus({ preventScroll: true });
}

function dirty(context) {
  return Object.keys(changes[context] ?? {}).length > 0;
}

function restore(context) {
  if (!Object.hasOwn(changes, context)) return;
  changes[context] = {};
  save();
}

function restoreAll() {
  for (const context of Object.keys(changes)) changes[context] = {};
  save();
}

export const keyboardBindings = {
  layouts,
  actionName,
  get,
  label,
  hint,
  command,
  cinemaCommand,
  edit,
  dirty,
  restore,
  restoreAll,
};
