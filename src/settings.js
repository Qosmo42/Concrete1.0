import { controllerInput } from "./controller-input.js";
import { keyboardBindings } from "./keyboard-bindings.js";
import "./scroll-fade.js";
import { settingsTabs } from "./settings-data.js";
import { controllerArt, settingIllustration } from "./settings-previews.js";
import {
  adjustHint,
  announce,
  brightnessScreen,
  escapeText,
  keycap,
  menu,
  menuLayout,
  menuPrompt,
  padIcon,
  prompt,
  scenery,
  subtitleSizes,
  syncBrightness,
} from "./ui.js";

const categories = settingsTabs.map(({ name, groups }) => ({
  name,
  rows: groups.flatMap(({ name: group, rows }) =>
    rows.map((row) => ({
      ...row,
      group,
      key: row.id ?? [name, group, row.label].join("/"),
    })),
  ),
}));

const onFoot = [
  [
    "Map",
    "Holster",
    "Aim / Interact",
    "Cellphone",
    "Radio Controls",
    "Objective / Minimap",
    "Detonate Explosives",
    "Run",
    "Move",
  ],
  [
    "Pause",
    "Cover",
    "Shoot",
    "Interact",
    "Melee",
    "Crouch",
    "Jump / Climb",
    "Look Behind",
    "Look",
  ],
];
const diagramActions = {
  "On Foot": onFoot,
  Aiming: [
    [
      "Map",
      "Holster",
      "Aim / Interact",
      "Zoom Scope In",
      "Switch Shoulder",
      "Zoom Scope Out",
      "Detonate Explosives",
      "Run",
      "Move",
    ],
    [
      "Pause",
      "Cover",
      "Shoot",
      "Quick Swap Weapon",
      "Melee",
      "Crouch",
      "",
      "Zoom / Throw Path",
      "Look",
    ],
  ],
  Melee: [
    onFoot[0],
    [
      "Pause",
      "Cover",
      "Heavy Attack",
      "Grapple",
      "Light Attack",
      "Dodge",
      "Block",
      "Look Behind",
      "Look",
    ],
  ],
  "Land / Water Vehicles": [
    [
      "Map",
      "Handbrake",
      "Brake / Reverse",
      "Cellphone",
      "Radio Controls",
      "Objective / Minimap",
      "Headlights",
      "Horn",
      "Steer",
    ],
    [
      "Pause",
      "Take Cover",
      "Accelerate",
      "Exit Vehicle",
      "Change Weapon",
      "Cinematic Camera",
      "Handbrake",
      "Look Behind",
      "Look",
    ],
  ],
  Aircraft: [
    [
      "Map",
      "Yaw Left",
      "Decelerate",
      "Cellphone",
      "Radio Controls",
      "Objective / Minimap",
      "Landing Gear",
      "Gear",
      "Pitch / Roll",
    ],
    [
      "Pause",
      "Yaw Right",
      "Accelerate",
      "Exit Aircraft",
      "Change Weapon",
      "Cinematic Camera",
      "Fire",
      "Look Behind",
      "Look",
    ],
  ],
  Bicycle: [
    onFoot[0],
    [
      "Pause",
      "Rear Brake",
      "Front Brake",
      "Dismount",
      "Change Weapon",
      "Cinematic Camera",
      "Pedal",
      "Look Behind",
      "Look",
    ],
  ],
};
const diagramKeys = [
  ["▱", "L1", "L2", "↑", "←", "↓", "→", "L3", "L"],
  ["≡", "R1", "R2", "△", "□", "○", "×", "R3", "R"],
];
const heldActions = new Set(["Aim / Interact", "Look Behind"]);
const onFootAlternates = {
  Holster: "Loadout",
  Cellphone: "Waink App",
  "Radio Controls": "Radio Menu",
  "Objective / Minimap": "Quick Navigation",
  "Detonate Explosives": "Partner Menu",
  Crouch: "Rest",
};

const defaultValue = (row) => row.initial ?? 0;
const maxValue = (row) => row.max ?? (row.values?.length ?? 1) - 1;
const hasValue = (row) => row.values || row.max !== undefined;
const isInputRow = (row) =>
  ["input-method", "pair-controller"].includes(row.id);
const isSwitch = (row) =>
  row.values?.length === 2 && row.values[0] === "Off" && row.values[1] === "On";
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
const wrap = (value, length) => (value + length) % length;

function diagramLabels(context, scheme) {
  const maps = diagramActions[context].map((side) => [...side]);
  const [left, right] = maps;
  if (scheme === 1 && context === "On Foot") {
    [left[7], right[4], right[5], right[6]] = [
      right[5],
      right[6],
      right[4],
      left[7],
    ];
  } else if (scheme === 1) {
    [right[3], right[6]] = [right[6], right[3]];
  } else if (scheme === 2) {
    for (const index of [1, 2, 7, 8]) {
      [left[index], right[index]] = [right[index], left[index]];
    }
  }
  return maps;
}

function bindingMarkup(name, key, alternate = false) {
  if (!name) return "";
  const icon = padIcon(key);
  const control =
    alternate || heldActions.has(name)
      ? `<span class="control-backplate">${icon}</span>`
      : icon;
  return `<span class="binding-state${alternate ? " alternate" : ""}">${control}<b>${escapeText(name)}</b></span>`;
}

function controllerPane(context, scheme) {
  const labels = diagramLabels(context, scheme)
    .map((side, sideIndex) => {
      const buttons = side
        .map((name, index) => {
          const key = diagramKeys[sideIndex][index];
          const alternate =
            context === "On Foot" ? onFootAlternates[name] : null;
          return `<span class="binding${alternate ? " has-alternate" : ""}">
        ${bindingMarkup(name, key)}${bindingMarkup(alternate, key, true)}
      </span>`;
        })
        .join("");
      return `<div class="pad-labels ${sideIndex ? "right" : "left"}">${buttons}</div>`;
    })
    .join("");
  return `<h2 class="controller-title">${escapeText(context)}</h2>${labels}${controllerArt()}`;
}

function keyboardPane(context) {
  const bindings = Object.keys(keyboardBindings.layouts[context]).map(
    (action) => {
      const name = escapeText(keyboardBindings.actionName(context, action));
      const key = escapeText(
        keyboardBindings.label(keyboardBindings.get(context, action)),
      );
      return `<div><dt>${name}</dt><dd>
      <button type="button" data-binding="${escapeText(action)}" aria-label="Remap ${name}">
        <kbd class="pc-key">${key}</kbd>
      </button>
    </dd></div>`;
    },
  );
  if (context !== "Menu")
    bindings.push("<div><dt>Look</dt><dd>Mouse</dd></div>");
  return `<h2>${escapeText(context === "Menu" ? "Menu controls" : context)}</h2>
    <div class="binding-tools"><p>Select a key to reassign it.</p>
      <button type="button" data-reset-keys>Restore bindings</button>
    </div>
    <dl class="keyboard-bindings">${bindings.join("")}</dl>`;
}

function bindScrollbar(rail, list) {
  let startY = 0;
  let startScroll = 0;
  const scrollRatio = () =>
    list.scrollHeight / rail.getBoundingClientRect().height;

  rail.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    if (event.target === rail) {
      const targetY = event.clientY - rail.getBoundingClientRect().top;
      list.scrollTop = targetY * scrollRatio() - list.clientHeight / 2;
    }
    startY = event.clientY;
    startScroll = list.scrollTop;
    rail.setPointerCapture(event.pointerId);
  });
  rail.addEventListener("pointermove", (event) => {
    if (rail.hasPointerCapture(event.pointerId)) {
      list.scrollTop = startScroll + (event.clientY - startY) * scrollRatio();
    }
  });
}

export function createSettings({
  prefs,
  defaults,
  applyPrefs,
  audio,
  onOpen,
  onBack,
  getScene,
  pressAction,
}) {
  const saved = Object.create(null);
  let tab = 0;
  let selected = 0;
  let preview = "On Foot";
  let subpage = "";
  let paused = false;
  let rows = [];
  let list;
  let rail;
  let bindingsInstalled = false;

  const currentCategory = () => categories[tab];
  const currentRow = () => rows[selected];
  const keyboardMode = () =>
    tab === 0 && controllerInput.method !== "controller";
  const activeRow = () => list.querySelector(".is-active");
  const dirtyBindings = () =>
    keyboardMode() &&
    Object.keys(keyboardBindings.layouts).some(keyboardBindings.dirty);
  const dirtyCategory = () =>
    dirtyBindings() ||
    currentCategory().rows.some((row) => value(row) !== defaultValue(row));

  function value(row) {
    switch (row.id) {
      case "input-method":
        return Number(controllerInput.method === "controller");
      case "ui-text-size":
        return prefs.type;
      case "subtitles":
        return prefs.subtitles ? saved[row.key] || defaultValue(row) : 0;
      case "subtitle-size":
        return prefs.subtitles
          ? prefs.subtitles - 1
          : (saved[row.key] ?? defaultValue(row));
      default:
        return saved[row.key] ?? defaultValue(row);
    }
  }

  function set(row, next) {
    if (row.id === "input-method") {
      controllerInput.setMethod(next ? "controller" : "keyboard");
      return;
    }
    saved[row.key] = next;
    if (row.id === "ui-text-size") prefs.type = next;
    if (row.id === "subtitle-size" && prefs.subtitles)
      prefs.subtitles = next + 1;
    if (row.id === "subtitles") {
      if (prefs.subtitles) saved["subtitle-size"] = prefs.subtitles - 1;
      prefs.subtitles = next
        ? (saved["subtitle-size"] ?? defaults.subtitles - 1) + 1
        : 0;
    }
    if (row.id === "screen-narration") {
      if (next) narrate("Screen narration on.");
      else window.speechSynthesis?.cancel();
    }
    applyPrefs();
  }

  function read(values) {
    if (!values || typeof values !== "object" || Array.isArray(values)) return;
    for (const category of categories) {
      for (const row of category.rows) {
        if (!hasValue(row)) continue;
        const next = values[row.key];
        if (Number.isInteger(next) && next >= 0 && next <= maxValue(row))
          saved[row.key] = next;
      }
    }
    if (Number.isInteger(values.safeZone) && Math.abs(values.safeZone) <= 8)
      saved.safeZone = values.safeZone;
  }

  function volume(scene) {
    const master = (saved["master-volume"] ?? 10) / 10;
    if (scene === "ui") return (master * (saved["Audio/Volume/UI"] ?? 10)) / 10;
    if (scene === "presents")
      return saved["mute-licensed-music"]
        ? 0
        : (master * (saved["music-volume"] ?? 10)) / 10;
    return master;
  }

  function narrate(message) {
    if (!saved["screen-narration"] || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const spoken = new SpeechSynthesisUtterance(message);
    spoken.lang = "en-US";
    window.speechSynthesis.speak(spoken);
  }

  function valueName(row) {
    const current = value(row);
    return (
      row.values?.[current] ?? (row.max !== undefined ? String(current) : "")
    );
  }

  function visibleRows() {
    const { rows: options } = currentCategory();
    return options.filter((row) => {
      if (!row.when) return true;
      const parent = options.find((option) => option.label === row.when.label);
      return parent && valueName(parent) === row.when.value;
    });
  }

  function adjustmentMarkup(row, index, label, current, currentName) {
    if (row.preview)
      return `<i class="preview-dot${preview === row.label ? " on" : ""}"></i>`;
    if (row.max !== undefined) {
      return `<input type="range" aria-label="${label}" data-slider="${index}" min="0" max="${row.max}"
        value="${current}" style="--fill:${(100 * current) / row.max}%"><output>${current}</output>`;
    }
    if (isSwitch(row))
      return `<span class="switch-name">${currentName}</span><i class="switch-track${current ? " on" : ""}"></i>`;
    if (!row.values) return "";
    return `${tab ? `<span class="option-name">${currentName}</span>` : ""}
      <span class="choice-count">${current + 1} <em>/</em> ${row.values.length}</span>
      <button type="button" class="setting-arrow minus" data-delta="-1" aria-label="Previous ${label}"></button>
      <button type="button" class="setting-arrow" data-delta="1" aria-label="Next ${label}"></button>`;
  }

  function rowMarkup(row, index) {
    const label = escapeText(row.label);
    const name = escapeText(row.preview ? "" : valueName(row));
    return `<div class="setting-row${selected === index ? " is-active" : ""}" data-setting="${index}">
      <button type="button" class="setting-name" aria-label="${label}${name ? `, ${name}` : ""}">
        <span>${!tab && row.values ? name : label}</span>
      </button>
      <span class="setting-adjust">${adjustmentMarkup(row, index, label, value(row), name)}</span>
    </div>`;
  }

  function syncScrollbar() {
    const height = list.clientHeight;
    if (!height) return;
    const overflow = list.scrollHeight - height;
    // The control scheme shows the same resting thumb even when there is no overflow.
    const thumb =
      tab === 0 && overflow === 0 ? 569 : (height * height) / list.scrollHeight;
    const position = overflow
      ? (list.scrollTop * (height - thumb)) / overflow
      : 0;
    rail.style.setProperty("--thumb", `${thumb}px`);
    rail.style.setProperty("--scroll-y", `${position}px`);
  }

  function fillList() {
    rows = visibleRows();
    selected = Math.min(selected, rows.length - 1);
    list.firstElementChild.innerHTML = rows
      .map((row, index) => {
        const newGroup = rows[index - 1]?.group !== row.group;
        const unlabelled =
          index === 0 && ["Display", "UI"].includes(currentCategory().name);
        const heading = unlabelled
          ? '<div class="settings-list-spacer"></div>'
          : `<h2>${escapeText(row.group)}</h2>`;
        return (newGroup ? heading : "") + rowMarkup(row, index);
      })
      .join("");
    syncScrollbar();
  }

  function updateInputStatus() {
    const pane = menu.querySelector(".setting-detail.input-detail");
    if (!pane) return;
    const status = controllerInput.status();
    pane.querySelector(".input-instructions").textContent = status.instructions;
    pane.querySelector('[role="status"]').textContent = status.label;
  }

  function syncKeys(pane) {
    const context = pane.dataset.keyContext;
    for (const button of pane.querySelectorAll("[data-binding]")) {
      button.firstElementChild.textContent = keyboardBindings.label(
        keyboardBindings.get(context, button.dataset.binding),
      );
    }
    pane.querySelector("[data-reset-keys]").disabled =
      !keyboardBindings.dirty(context);
  }

  function syncDetailPane(row, pane) {
    const keyboard = keyboardMode();
    const input = isInputRow(row);
    pane.classList.toggle("keyboard-detail", keyboard);
    pane.classList.toggle("input-detail", input && !keyboard);

    if (keyboard) {
      const context = input || row.id === "menu-bindings" ? "Menu" : preview;
      const diagram = `keyboard/${context}`;
      if (pane.dataset.diagram !== diagram) {
        pane.dataset.keyContext = context;
        pane.dataset.diagram = diagram;
        pane.innerHTML = keyboardPane(context);
        pane.scrollTop = 0;
      }
      syncKeys(pane);
    } else if (input) {
      delete pane.dataset.diagram;
      pane.innerHTML = `<h2>${escapeText(row.label)}</h2><p class="input-instructions"></p><p role="status"></p>`;
      updateInputStatus();
    } else if (tab === 0) {
      const scheme = value(
        rows.find((option) => option.label === "Control Scheme"),
      );
      const diagram = `${preview}/${scheme}`;
      if (pane.dataset.diagram !== diagram) {
        pane.dataset.diagram = diagram;
        pane.innerHTML = controllerPane(preview, scheme);
      }
      pane.classList.toggle("preview-paused", paused);
    } else {
      const subtitleLevel =
        row.id === "subtitle-size"
          ? value(row) + 1
          : prefs.subtitles ||
            (saved["subtitle-size"] ?? defaults.subtitles - 1) + 1;
      const art = settingIllustration(
        row,
        valueName(row),
        subtitleSizes[subtitleLevel],
      );
      const description = row.details?.[value(row)] ?? row.description ?? "";
      pane.innerHTML = `<h2>${escapeText(row.label)}</h2>${art}<p>${escapeText(description)}</p>`;
    }
  }

  function syncActions(row, pane) {
    const bar = menu.querySelector(".settings-actions");
    const keyboard = keyboardMode();
    const input = isInputRow(row);
    const previewAction =
      tab === 0 && !keyboard && !input
        ? prompt(
            "previewPause",
            paused ? "Resume preview" : "Pause preview",
            "R3",
          )
        : "";
    const selectAction =
      row.preview || row.open || input || row.id === "menu-bindings"
        ? prompt("continue", "Select", "A")
        : "";
    const resetAction = row.open
      ? ""
      : prompt("restoreSetting", "Restore default", "□");
    bar.innerHTML =
      previewAction +
      prompt("restoreTab", "Restore all", "△") +
      resetAction +
      selectAction +
      prompt("back", "Back", "B");
    menuPrompt("restoreTab").disabled = !dirtyCategory();

    const restore = menuPrompt("restoreSetting");
    if (restore) {
      const canResetKeys =
        keyboard && keyboardBindings.dirty(pane.dataset.keyContext);
      restore.disabled = !(
        canResetKeys ||
        (hasValue(row) && value(row) !== defaultValue(row))
      );
    }
  }

  function syncDetail() {
    const row = currentRow();
    const pane = menu.querySelector(".setting-detail");
    if (!row || !pane) return;
    syncDetailPane(row, pane);
    menu.querySelector(".list-count").innerHTML =
      `${selected + 1} <em>/</em> <small>${rows.length}</small>`;
    syncActions(row, pane);
  }

  function selectRow(index, { scroll = false, audible = true } = {}) {
    if (index < 0 || index >= rows.length) return;
    if (index !== selected) {
      if (audible) audio.play(index > selected ? "down" : "up");
      activeRow()?.classList.remove("is-active");
      selected = index;
      list
        .querySelector(`[data-setting="${index}"]`)
        .classList.add("is-active");
      syncDetail();
      narrate(`${currentRow().label}. ${valueName(currentRow())}`);
    }
    if (!scroll) return;
    const row = activeRow();
    const padding =
      Number.parseFloat(getComputedStyle(list).scrollPaddingTop) || 0;
    if (row.offsetTop < list.scrollTop + padding) {
      list.scrollTop = row.offsetTop - padding;
    } else if (
      row.offsetTop + row.offsetHeight >
      list.scrollTop + list.clientHeight - padding
    ) {
      list.scrollTop =
        row.offsetTop + row.offsetHeight - list.clientHeight + padding;
    }
  }

  function refresh(focusTarget) {
    const offset = list.scrollTop;
    fillList();
    list.scrollTop = offset;
    syncDetail();
    if (focusTarget) {
      const row = activeRow();
      (
        row.querySelector(focusTarget) ?? row.querySelector(".setting-name")
      ).focus({ preventScroll: true });
    }
  }

  function adjust(direction, focusTarget) {
    const row = currentRow();
    if (!hasValue(row)) return;
    const current = value(row);
    const max = maxValue(row);
    const next = row.values
      ? wrap(current + direction, max + 1)
      : clamp(current + direction, 0, max);
    if (next === current) return;
    set(row, next);
    audio.play("adjust");
    refresh(focusTarget);
  }

  function selectSetting() {
    const row = currentRow();
    if (row.id === "pair-controller") {
      controllerInput.pair();
      audio.play("confirm");
    } else if (row.id === "menu-bindings") {
      menu.querySelector("[data-binding]")?.focus();
    } else if (row.preview) {
      preview = row.label;
      audio.play("confirm");
      refresh(".setting-name");
    } else if (row.open) {
      subpage = row.open;
      audio.play("confirm");
      draw();
    } else {
      adjust(1, ".setting-name");
    }
  }

  function tabsMarkup() {
    const buttons = categories
      .map(
        ({ name }, index) =>
          `<button type="button" data-tab="${index}" aria-pressed="${index === tab}"><span>${escapeText(name)}</span></button>`,
      )
      .join("");
    return `<nav class="settings-tabs" aria-label="Settings categories">
      <button type="button" data-action="prevTab" aria-label="Previous category">${keycap("prevTab", "L1")}</button>
      ${buttons}
      <button type="button" data-action="nextTab" aria-label="Next category">${keycap("nextTab", "R1")}</button>
    </nav>`;
  }

  function syncCalibration() {
    if (subpage === "brightness") {
      syncBrightness(prefs);
      return;
    }
    const inset = saved.safeZone ?? 0;
    menu.style.setProperty("--safe-inset", `${40 + inset * 4}px`);
    menuPrompt("restoreSetting").disabled = inset === 0;
  }

  function draw() {
    menu.dataset.page = subpage || "settings";
    if (subpage) {
      const safe = subpage === "safe-zone";
      const backdrop = safe
        ? scenery("settings") +
          '<div class="safe-guide" aria-hidden="true"></div>'
        : "";
      const content = safe
        ? '<h1 class="legal-heading">Safe Zone</h1>'
        : brightnessScreen(prefs);
      menu.innerHTML =
        backdrop +
        menuLayout(`${content}<div class="game-actions stack">
        ${adjustHint(safe ? "safe zone" : "brightness")}${prompt("restoreSetting", "Restore default", "□")}
        ${prompt("back", "Back", "B")}</div>`);
      syncCalibration();
      return;
    }
    menu.innerHTML =
      scenery("settings") +
      menuLayout(`
      <h1 class="settings-heading">Settings</h1>${tabsMarkup()}
      <div class="settings-catalog${tab === 0 ? " scheme" : ""}">
        <div class="settings-list" aria-label="${escapeText(currentCategory().name)} options"><scroll-fade-content></scroll-fade-content></div>
        <div class="settings-scroll" aria-hidden="true"><i></i></div>
        <div class="list-count"></div>
        <section class="setting-detail" aria-label="Setting preview"></section>
      </div>
      <div class="game-actions settings-actions"></div>`);
    list = menu.querySelector(".settings-list");
    rail = menu.querySelector(".settings-scroll");
    list.addEventListener("scroll", syncScrollbar, { passive: true });
    bindScrollbar(rail, list);
    fillList();
    syncDetail();
  }

  function selectTab(index) {
    const next = wrap(index, categories.length);
    if (next === tab) return;
    tab = next;
    selected = 0;
    rows = [];
    audio.play("tab");
    draw();
    announce(currentCategory().name);
  }

  function open() {
    tab = 0;
    selected = 0;
    rows = [];
    preview = "On Foot";
    paused = false;
    subpage = "";
    onOpen();
    menu.setAttribute("aria-label", "Settings");
    draw();
  }

  function back() {
    audio.play("back");
    if (subpage) {
      subpage = "";
      draw();
      selectRow(selected, { scroll: true });
    } else {
      menu.setAttribute("aria-label", "Initial setup");
      onBack();
    }
  }

  function adjustCalibration(action) {
    if (action === "continue") {
      back();
      return;
    }
    if (!["decrease", "increase", "restoreSetting"].includes(action)) return;
    const direction = action === "increase" ? 1 : -1;
    const reset = action === "restoreSetting";
    const brightness = subpage === "brightness";
    const value = brightness ? prefs.brightness : (saved.safeZone ?? 0);
    const defaultLevel = brightness ? defaults.brightness : 0;
    const next = reset
      ? defaultLevel
      : clamp(value + direction, brightness ? 0 : -8, brightness ? 30 : 8);
    if (value === next) return;

    if (brightness) {
      prefs.brightness = next;
      applyPrefs();
    } else {
      saved.safeZone = next;
    }
    audio.play(reset ? "confirm" : "adjust");
    syncCalibration();
  }

  function togglePreview() {
    if (!menuPrompt("previewPause")) return;
    paused = !paused;
    audio.play("confirm");
    syncDetail();
  }

  function restoreSetting() {
    const context = menu.querySelector(".keyboard-detail")?.dataset.keyContext;
    if (context && keyboardBindings.dirty(context)) {
      keyboardBindings.restore(context);
      audio.play("confirm");
      return;
    }
    const row = currentRow();
    if (!hasValue(row) || value(row) === defaultValue(row)) return;
    set(row, defaultValue(row));
    audio.play("confirm");
    refresh();
  }

  function restoreCategory() {
    if (!dirtyCategory()) return;
    const restoreBindings = dirtyBindings();
    const changed = currentCategory().rows.filter(
      (row) => hasValue(row) && value(row) !== defaultValue(row),
    );
    if (restoreBindings) keyboardBindings.restoreAll();
    for (const row of changed) set(row, defaultValue(row));
    audio.play("confirm");
    refresh();
  }

  const commands = {
    prevTab: () => selectTab(tab - 1),
    nextTab: () => selectTab(tab + 1),
    previousRow: () => selectRow(Math.max(0, selected - 1), { scroll: true }),
    nextRow: () =>
      selectRow(Math.min(rows.length - 1, selected + 1), { scroll: true }),
    increase: () => adjust(1),
    decrease: () => adjust(-1),
    continue: selectSetting,
    previewPause: togglePreview,
    restoreSetting,
    restoreTab: restoreCategory,
  };

  function act(action) {
    if (action === "back") back();
    else if (subpage) adjustCalibration(action);
    else commands[action]?.();
  }

  function key(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const key = event.key.toLowerCase();
    if (
      key === "tab" ||
      (target.closest("button") && ["enter", " "].includes(key))
    )
      return;
    const action = keyboardBindings.command(event);
    if (!action) return;
    const focusedControl = target.closest(
      "[data-binding],[data-reset-keys],[data-tab]",
    );
    if (action === "continue" && focusedControl) {
      event.preventDefault();
      if (!event.repeat) focusedControl.click();
      return;
    }
    event.preventDefault();
    const button = menuPrompt(action);
    if (event.repeat && button) return;
    const inRows = Boolean(target.closest(".settings-list"));
    pressAction(action, button, event.code, () => {
      act(action);
      if (inRows && !subpage && getScene() === "settings") {
        activeRow()
          ?.querySelector(".setting-name")
          .focus({ preventScroll: true });
      }
    });
  }

  function handleSelection(event) {
    if (getScene() !== "settings" || subpage) return;
    const pane = event.target.closest(".keyboard-detail");
    if (pane) {
      const binding = event.target.closest("[data-binding]");
      if (binding)
        keyboardBindings.edit(
          pane.dataset.keyContext,
          binding.dataset.binding,
          binding,
        );
      if (event.target.closest("[data-reset-keys]"))
        keyboardBindings.restore(pane.dataset.keyContext);
      return;
    }
    const tabButton = event.target.closest("[data-tab]");
    if (tabButton) {
      selectTab(Number(tabButton.dataset.tab));
      menu.querySelector(`[data-tab="${tab}"]`).focus({ preventScroll: true });
      return;
    }
    const row = event.target.closest("[data-setting]");
    const button = event.target.closest("button");
    if (!row || event.target.matches("input")) return;
    selectRow(Number(row.dataset.setting), { audible: false });
    if (button?.dataset.delta) {
      adjust(
        Number(button.dataset.delta),
        `[data-delta="${button.dataset.delta}"]`,
      );
    } else {
      selectSetting();
    }
  }

  function handleRangeInput(event) {
    if (getScene() !== "settings") return;
    const input = event.target;
    const next = Number(input.value);
    if (subpage === "brightness" && input.id === "brightness") {
      if (prefs.brightness === next) return;
      prefs.brightness = next;
      audio.play("adjust");
      applyPrefs();
      syncCalibration();
      return;
    }
    const row = rows[Number(input.dataset.slider)];
    if (!row || next === value(row)) return;
    selectRow(Number(input.dataset.slider), { audible: false });
    set(row, next);
    audio.play("adjust");
    input.style.setProperty("--fill", `${(100 * next) / row.max}%`);
    input.nextElementSibling.value = next;
    input
      .closest("[data-setting]")
      .querySelector(".setting-name")
      .setAttribute("aria-label", `${row.label}, ${next}`);
    syncDetail();
  }

  function bind() {
    if (bindingsInstalled) return;
    bindingsInstalled = true;
    document.addEventListener("keyboardbindingschange", () => {
      if (getScene() === "settings" && menu.querySelector(".keyboard-detail"))
        syncDetail();
    });
    menu.addEventListener("pointermove", (event) => {
      if (getScene() !== "settings" || subpage || event.pointerType === "touch")
        return;
      const row = event.target.closest("[data-setting]");
      if (row) selectRow(Number(row.dataset.setting));
    });
    menu.addEventListener("focusin", (event) => {
      if (getScene() !== "settings" || subpage) return;
      const row = event.target.closest("[data-setting]");
      if (row)
        selectRow(Number(row.dataset.setting), {
          audible: event.target.matches(":focus-visible"),
        });
    });
    menu.addEventListener("click", handleSelection);
    menu.addEventListener("input", handleRangeInput);
  }

  return {
    open,
    act,
    key,
    bind,
    read,
    volume,
    saved,
    narrate,
    updateInputStatus,
  };
}
