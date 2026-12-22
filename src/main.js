import "./styles/launch.css";
import "./styles/touch-controls.css";
import "./styles/scenery.css";
import "./styles/settings.css";
import "./styles/settings-previews.css";
import "./styles/controller.css";
import { createMenuAudio } from "./audio.js";
import { createCinema } from "./cinema.js";
import { controllerInput } from "./controller-input.js";
import { keyboardBindings } from "./keyboard-bindings.js";
import { showRevealCount } from "./reveal-count.js";
import { createSettings } from "./settings.js";
import { createSetup, defaults, readSetupPreferences } from "./setup.js";
import { initTouchControls } from "./touch-controls.js";
import {
  announce,
  applyUiPreferences,
  byId,
  menuPrompt,
  padIcon,
  prompt,
  scenery,
  setNarrator,
  syncKeyboardHints,
  trackStage,
} from "./ui.js";

const storageKey = "grand-theft-gta.settings.v1";
const portraitDevice = matchMedia(
  "(orientation: portrait) and (pointer: coarse)",
);
const rotateDialog = byId("rotate-screen");
const bindingDialog = byId("binding-dialog");
const fullscreenTools = byId("fullscreen-tools");
const fullscreenToggle = byId("fullscreen-toggle");
const fullscreenHelp = byId("fullscreen-help");
const cinemaFooter = byId("cinema-footer");
const animatedPrompts =
  ".game-actions .prompt, .inline-settings, .settings-tabs [data-action]";
const cinematicScenes = new Set(["studio", "prologue", "presents", "end"]);
let heldPrompt;
let pendingPrompt;

function getSavedPrefs() {
  try {
    return JSON.parse(localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

const saved = getSavedPrefs();
const prefs = readSetupPreferences(saved);
const audio = createMenuAudio({
  getVolume: () => settings.volume("ui"),
  enabled: () => cinema.sound && !portraitDevice.matches,
});
const cinema = createCinema({
  onSetup: () => setup.open(),
  onSoundChange: () => audio.syncVolume(),
  onSceneChange: syncFullscreenControl,
  getVolume: (scene) => settings.volume(scene),
  keyHint: (action) => keyboardBindings.hint(action),
  announce,
  onReveal: showRevealCount,
  audio,
});
const getScene = () => cinema.scene;
const settings = createSettings({
  prefs,
  defaults,
  applyPrefs,
  audio,
  getScene,
  pressAction,
  store: storePrefs,
  onOpen: () => cinema.showScene("settings"),
  onBack: () => setup.open("finish"),
});
const setup = createSetup({
  prefs,
  audio,
  applyPrefs,
  getScene,
  isPressPending: () => Boolean(pendingPrompt),
  openSettings: settings.open,
  onOpen: () => cinema.showScene("setup"),
  onPageChange: (page) => {
    cinema.warmOpening(
      page === "legal" || page === "terms" ? "auto" : "metadata",
    );
  },
  onComplete() {
    storePrefs();
    cinema.opening();
  },
});

function storePrefs() {
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ ...prefs, advanced: settings.saved }),
    );
  } catch {
    // Storage restrictions do not interrupt the current launch.
  }
}

function applyPrefs() {
  applyUiPreferences(prefs);
  audio.syncVolume();
  cinema.syncVolume();
}

function installed() {
  return (
    navigator.standalone ||
    matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches
  );
}

function fullscreenActive() {
  return Boolean(
    document.fullscreenElement || document.webkitFullscreenElement,
  );
}

function syncFullscreenControl() {
  const active = fullscreenActive();
  fullscreenTools.hidden =
    cinema.scene !== "loading" || (installed() && !active);
  fullscreenToggle.toggleAttribute("data-active", active);
  const label = active ? "Exit fullscreen" : "Enter fullscreen";
  fullscreenToggle.setAttribute("aria-label", label);
  fullscreenToggle.title = label;
  fullscreenHelp.hidden = true;
}

async function enterFullscreen() {
  if (fullscreenActive() || installed()) return true;
  const root = document.documentElement;
  const request = root.requestFullscreen ?? root.webkitRequestFullscreen;
  if (
    !request ||
    !(document.fullscreenEnabled || document.webkitFullscreenEnabled)
  )
    return false;
  try {
    await request.call(root);
    return true;
  } catch {
    return false;
  }
}

function bindDisplay() {
  rotateDialog.insertAdjacentHTML("afterbegin", scenery("settings"));
  const syncOrientation = () => {
    const portrait = portraitDevice.matches;
    cinema.setPortrait(portrait);
    document.body.classList.toggle("portrait-blocked", portrait);
    if (portrait && !rotateDialog.open) rotateDialog.showModal();
    else if (!portrait && rotateDialog.open) rotateDialog.close();
  };
  portraitDevice.addEventListener("change", syncOrientation);
  rotateDialog.addEventListener("cancel", (event) => event.preventDefault());
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (width && height)
      rotateDialog.style.setProperty(
        "--rotate-scale",
        Math.max(width / 1920, height / 1080),
      );
  }).observe(rotateDialog);

  fullscreenToggle.addEventListener("click", async () => {
    if (!fullscreenHelp.hidden) {
      fullscreenHelp.hidden = true;
      return;
    }
    if (fullscreenActive()) {
      const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
      try {
        await exit.call(document);
      } catch {
        syncFullscreenControl();
      }
      return;
    }
    fullscreenHelp.hidden = await enterFullscreen();
  });
  for (const event of ["fullscreenchange", "webkitfullscreenchange"]) {
    document.addEventListener(event, syncFullscreenControl);
  }
  document.addEventListener("pointerdown", (event) => {
    if (!fullscreenHelp.hidden && !fullscreenTools.contains(event.target))
      fullscreenHelp.hidden = true;
  });
  document.addEventListener("dragstart", (event) => event.preventDefault());
  document.addEventListener("contextmenu", (event) => event.preventDefault());
  return syncOrientation;
}

function action(name) {
  if (portraitDevice.matches) return;
  if (cinema.scene === "settings") {
    settings.act(name);
    return;
  }
  const startsStudio = name === "start" && cinema.scene === "cover";
  if (cinema.action(name)) {
    if (startsStudio && matchMedia("(pointer: coarse)").matches)
      void enterFullscreen();
    return;
  }
  if (cinema.scene === "setup") setup.act(name);
}

function releasePrompt(input, cancelled = false) {
  if (!heldPrompt || heldPrompt.input !== input) return;
  const press = heldPrompt;
  heldPrompt = null;
  if (cancelled) {
    press.button.classList.remove("pressed");
    pendingPrompt = null;
    return;
  }
  const delay = Math.max(0, 65 - (performance.now() - press.started));
  setTimeout(async () => {
    press.button.classList.remove("pressed");
    const transitions = press.button
      .getAnimations({ subtree: true })
      .filter((animation) =>
        ["color", "scale"].includes(animation.transitionProperty),
      );
    await Promise.allSettled(
      transitions.map((animation) => animation.finished),
    );
    pendingPrompt = null;
    if (cinema.scene === press.scene && press.button.isConnected) press.run();
  }, delay);
}

function pressAction(name, button, input = null, run = () => action(name)) {
  if (pendingPrompt || button?.disabled) return;
  if (setup.busy && cinema.scene === "setup") return;
  if (!button?.matches(animatedPrompts) || !button.getClientRects().length) {
    run();
    return;
  }
  button.classList.add("pressed");
  heldPrompt = pendingPrompt = {
    button,
    input,
    run,
    started: performance.now(),
    scene: cinema.scene,
  };
  if (!input) releasePrompt(null);
}

const controllerCinema = {
  playstation: { select: "shareX", triangle: "share" },
  xbox: { square: "shareX", triangle: "share" },
  nintendo: { select: "share", triangle: "shareX" },
};
const controllerKeys = { select: "A", square: "X", triangle: "Y" };
const settingsCommands = {
  select: "continue",
  back: "back",
  up: "previousRow",
  down: "nextRow",
  left: "decrease",
  right: "increase",
  square: "restoreSetting",
  triangle: "restoreTab",
  previousTab: "prevTab",
  nextTab: "nextTab",
  rightStick: "previewPause",
};

function cinemaButtonMap() {
  return (
    controllerCinema[document.documentElement.dataset.padFamily] ??
    controllerCinema.playstation
  );
}

function syncCinemaButtons() {
  const defaults = { share: "Y", shareX: "A" };
  for (const [button, command] of Object.entries(cinemaButtonMap()))
    defaults[command] = controllerKeys[button];
  for (const [command, symbol] of Object.entries(defaults)) {
    const hint = cinemaFooter.querySelector(`[data-key-hint="${command}"]`);
    if (hint?.nextElementSibling)
      hint.nextElementSibling.outerHTML = padIcon(symbol);
  }
}

function controllerShareOnX() {
  const destination = byId("x-share-link").href;
  const composer = window.open("about:blank", "_blank");
  if (!composer) {
    location.assign(destination);
    return;
  }
  composer.opener = null;
  composer.location.replace(destination);
}

function controllerCommand(input, heldBy) {
  if (portraitDevice.matches || pendingPrompt) return;
  let command;
  if (cinema.scene === "settings") command = settingsCommands[input];
  else if (cinema.scene === "setup") {
    const notice = ["legal", "terms"].includes(setup.page);
    command = {
      select: "continue",
      back: "back",
      left: "decrease",
      right: "increase",
      up: notice && "decrease",
      down: notice && "increase",
      square: setup.page === "brightness" && "reset",
      menu: setup.page === "finish" && "settings",
    }[input];
  } else if (!cinemaFooter.hidden) command = cinemaButtonMap()[input];
  else if (input === "select") command = cinema.interrupted ? "retry" : "start";
  if (command === "shareX") {
    controllerShareOnX();
    return;
  }
  if (command) pressAction(command, menuPrompt(command), heldBy);
}

function menuCommand(event) {
  const key = event.key.toLowerCase();
  const menuBinding = keyboardBindings.command(event);
  if (menuBinding) return menuBinding;
  const alias = { a: "continue", b: "back", x: "restoreSetting" }[key];
  if (
    alias &&
    keyboardBindings.get("Menu", alias) === keyboardBindings.layouts.Menu[alias]
  )
    return alias;
}

function keyboardCommand(event) {
  const scene = cinema.scene;
  const binding =
    (!cinemaFooter.hidden && keyboardBindings.cinemaCommand(event)) ||
    menuCommand(event);
  if (binding === "sound") return "sound";
  if ((scene === "cover" || scene === "loading") && binding === "continue")
    return "start";
  if (scene === "setup") {
    if (binding === "settings")
      return setup.page === "finish" ? "settings" : undefined;
    if (binding === "restoreSetting")
      return setup.page === "brightness" ? "reset" : undefined;
    return {
      previousRow: "decrease",
      nextRow: "increase",
      decrease: "decrease",
      increase: "increase",
      continue: "continue",
      back: "back",
    }[binding];
  }
  if (
    cinematicScenes.has(scene) &&
    cinema.interrupted &&
    binding === "continue"
  )
    return "retry";
  if (!cinemaFooter.hidden && ["share", "shareX", "followX"].includes(binding))
    return binding;
}

function handleKeydown(event) {
  if (
    cinema.scene === "boot" ||
    portraitDevice.matches ||
    bindingDialog.open ||
    event.defaultPrevented ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.isComposing
  )
    return;
  const key = event.key.toLowerCase();
  const activation = key === "enter" || key === " ";
  const focused = event.target.closest(animatedPrompts);
  if (focused && activation) {
    event.preventDefault();
    if (!event.repeat) pressAction(focused.dataset.action, focused, event.code);
    return;
  }
  if (cinema.scene === "settings") {
    settings.key(event);
    return;
  }
  if (
    event.repeat &&
    activation &&
    cinema.scene === "setup" &&
    ["legal", "terms"].includes(setup.page)
  ) {
    event.preventDefault();
    return;
  }
  if (event.target.matches("a,button") && activation) return;
  if (event.target.matches("input") && (key.startsWith("arrow") || activation))
    return;
  const command = keyboardCommand(event);
  if (!command) return;
  event.preventDefault();
  if (!event.repeat || ["increase", "decrease"].includes(command)) {
    pressAction(
      command,
      cinema.scene === "setup" ? menuPrompt(command) : null,
      event.code,
    );
  }
}

function bindCommands() {
  for (const type of ["click", "keydown"]) {
    document.addEventListener(
      type,
      (event) => {
        if (
          event.isTrusted &&
          cinema.scene !== "boot" &&
          !portraitDevice.matches &&
          cinema.soundMayStart
        )
          audio.unlock();
      },
      { capture: true },
    );
  }
  document.addEventListener("click", (event) => {
    const control = event.target.closest("button[data-action]:enabled");
    if (control) pressAction(control.dataset.action, control);
  });
  document.addEventListener("keydown", handleKeydown);
  document.addEventListener("keyup", (event) => releasePrompt(event.code));
  const cancel = () => {
    if (heldPrompt) releasePrompt(heldPrompt.input, true);
  };
  window.addEventListener("blur", cancel);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancel();
  });
  document.addEventListener("keyboardbindingschange", syncKeyboardHints);
  controllerInput.init(
    controllerCommand,
    () => {
      settings.updateInputStatus();
      syncCinemaButtons();
    },
    (input) => {
      if (input) releasePrompt(input);
      else if (heldPrompt?.input?.startsWith("pad-"))
        releasePrompt(heldPrompt.input, true);
    },
    (pixels) => {
      if (cinema.scene === "setup" && !portraitDevice.matches)
        setup.scrollNotice(pixels);
    },
  );
}

async function boot() {
  try {
    await Promise.all(Array.from(document.fonts, (face) => face.load()));
    await document.fonts.ready;
  } catch {
    byId("font-error").hidden = false;
    return;
  }
  byId("x-share-link").insertAdjacentHTML(
    "beforebegin",
    prompt("share", "Pass it on", "Y"),
  );
  setNarrator(settings.narrate);
  settings.read(saved?.advanced);
  trackStage();
  cinema.bind();
  setup.bind();
  settings.bind();
  initTouchControls();
  const syncOrientation = bindDisplay();
  bindCommands();
  syncKeyboardHints();
  applyPrefs();
  audio.prepare();
  document.documentElement.classList.remove("loading-fonts");
  syncOrientation();
  cinema.beginLoading();
}

void boot();
