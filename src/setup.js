import { controllerInput } from "./controller-input.js";
import { keyboardBindings } from "./keyboard-bindings.js";
import {
  adjustHint,
  announce,
  arrow,
  brightnessScreen,
  escapeText,
  keycap,
  menu,
  menuLayout,
  padIcon,
  prompt,
  scenery,
  syncBrightness,
} from "./ui.js";

const pages = [
  "navigation",
  "type",
  "subtitles",
  "brightness",
  "finish",
  "legal",
  "terms",
];
const options = {
  navigation: {
    title: "Navigation Experience",
    items: [
      "Minimap (Dynamic)",
      "Minimap & Compass (Dynamic)",
      "Minimap Always On",
    ],
    help: [
      "Minimap displays dynamically or on demand.",
      "Compass and minimap display dynamically or on demand.",
      "Minimap remains visible at all times.",
    ],
  },
  type: {
    title: "UI Text Size",
    items: ["Small (Default)", "Medium", "Large", "Largest"],
    help: [
      "Text and icons are balanced in size.",
      "Text and icons are medium in size.",
      "Some text is larger in size.",
      "Some text is shown at its largest size.",
    ],
  },
  subtitles: {
    title: "Subtitles",
    items: ["Off", "Small (Default)", "Medium", "Large"],
    help: Array(4).fill("More options available in the Settings menu."),
  },
};
const titles = {
  brightness: "Brightness",
  finish: "Finish setup?",
  legal: "Legal Notices",
  terms: "Terms & Policies",
};
const themes = { finish: "pool", legal: "boulevard", terms: "waterway" };
const legalLabels = ["Copyright", "Photosensitivity Health Warning", "Next"];
const termsLabels = ["Privacy Policy", "Terms of Use", "Confirm"];
const consentLabels = [
  "I acknowledge that I have read and understand the Privacy Policy.",
  "I have read and agree to the Terms of Use.",
];
const paragraphs = {
  legal: [
    [
      "The Grand Theft Auto names and logos, characters, artwork and game footage are the property of Rockstar Games, Take-Two Interactive Software, Inc., or their respective licensors. All rights reserved.",
      "Grand Theft GTA is an independent browser port. It is unaffiliated with Rockstar Games and Take-Two Interactive.",
    ],
    [
      "IMPORTANT HEALTH WARNING: READ BEFORE PLAYING",
      "A very small percentage of individuals may experience epileptic seizures when exposed to certain light patterns or flashing lights, including some of the visual effects that appear in certain video games. Symptoms may even be experienced by individuals with no history of epilepsy or photosensitivity.",
      "If you or anyone in your family have an epileptic or photosensitivity condition, please consult your physician before playing.",
      "If you experience any of the following symptoms while playing, immediately discontinue use and consult your physician before resuming play: dizziness, altered vision, eye or muscle twitches, loss of awareness, disorientation, any involuntary movement, or convulsions.",
    ],
    ["Continue to the next screen."],
  ],
  terms: [
    [
      "Last updated December 20, 2026",
      "This policy describes how Grand Theft GTA handles information when you use this local copy. Your browser stores your setup preferences, input method and custom key bindings on this device.",
      "The site stores a random identifier in this browser and uses the local server to count each browser once when it reaches the reveal.",
      "Grand Theft GTA delivers the original media. Your browser may cache these files for playback.",
    ],
    [
      "Grand Theft GTA is an independent browser project. The Grand Theft Auto VI artwork, characters, logos and game footage shown here belong to Rockstar Games, Take-Two Interactive Software, Inc., or their respective licensors. All other trademarks and media belong to their respective owners.",
      "The browser version may contain bugs. By selecting Confirm, you agree to these Terms of Use and proceed to the Grand Theft GTA launch sequence.",
    ],
    ["Confirm your selections to begin."],
  ],
};

export const defaults = {
  navigation: 0,
  type: 0,
  subtitles: 1,
  brightness: 15,
};

export function readSetupPreferences(saved) {
  const prefs = { ...defaults };
  for (const [key, initial] of Object.entries(defaults)) {
    const max = key === "brightness" ? 30 : options[key].items.length - 1;
    const value = saved?.[key];
    prefs[key] =
      Number.isInteger(value) && value >= 0 && value <= max ? value : initial;
  }
  return prefs;
}

function optionScreen(page, value) {
  const { title, items, help } = options[page];
  const dots = items.map(
    (item, index) =>
      `<button type="button" class="dot" data-option="${index}" aria-label="${item}" aria-pressed="${index === value}"></button>`,
  );
  const map =
    page === "navigation"
      ? '<div class="minimap" aria-hidden="true"><span class="map-pin">▲</span></div>'
      : "";
  const compass =
    page === "navigation" && value === 1
      ? `<div class="compass" aria-hidden="true"><i class="compass-rail"></i><i class="compass-heading"></i>
      <span class="compass-south">S</span><span class="compass-west">W</span></div>`
      : "";
  return `${compass}<h1 class="title">${title}</h1>
    <div class="choices">${arrow("decrease", true)}<span class="choice-value">${items[value]}</span>${arrow("increase")}</div>
    <div class="dots">${dots.join("")}</div>${map}<p class="help">${help[value]}</p>`;
}

function finishScreen() {
  const hint = (action) => escapeText(keyboardBindings.hint(action));
  const navigation =
    controllerInput.method === "controller"
      ? "the D-pad to navigate and the bottom face button to select"
      : `${hint("previousRow")} and ${hint("nextRow")} to navigate and ${hint("continue")} to select`;
  return `<div class="finish-copy"><h1>FINISH SETUP?</h1>
    <p>The <strong>controls</strong> for this browser port use ${navigation}.</p>
    <p>The UI and subtitles are <strong>customizable</strong> to suit your preferences.</p>
    <p>Explore <button class="inline-settings" type="button" data-action="settings">settings
      <span class="inline-hint">${keycap("settings", "≡")}</span></button> before you begin,
      or <span class="prompt-phrase">press <span class="inline-hint">${keycap("continue", "A")}</span></span> to continue.</p>
  </div>`;
}

export function createSetup({
  prefs,
  audio,
  applyPrefs,
  openSettings,
  onOpen,
  onPageChange = () => {},
  onComplete,
  getScene,
  isPressPending,
}) {
  let page = "navigation";
  let activeRow = 0;
  let policyChecked = [false, false];
  let warningRead = false;
  let warningDeadline = 0;
  let warningTimer;
  let transitioning = false;

  const isNotices = () => page === "legal" || page === "terms";
  const getTitle = () => options[page]?.title ?? titles[page];
  const rowLabel = (index) =>
    (page === "terms" ? termsLabels : legalLabels)[index];

  function rowDisabled(index) {
    if (page === "legal") {
      if (index === 2) return !warningRead;
      return Boolean(warningDeadline) && index !== 1;
    }
    return index === 2 && !policyChecked.every(Boolean);
  }

  function row(index, label) {
    const style = index === 2 ? "next-row" : "control-row";
    const active = index === activeRow;
    const isPolicy = page === "terms" && index < 2;
    const checked = isPolicy && policyChecked[index];
    const checkBox = isPolicy
      ? `<span class="checkbox${checked ? " checked" : ""}" aria-hidden="true"></span>`
      : "";
    const lock =
      page === "legal" && !index
        ? '<i class="notice-lock" aria-hidden="true"></i>'
        : "";
    return `<button type="button" class="${style}${active ? " is-active" : ""}" data-row="${index}"
      aria-controls="read-panel"${active ? ' aria-current="true"' : ""}${isPolicy ? ` aria-pressed="${checked}"` : ""}
      ${rowDisabled(index) ? "disabled" : ""}>${checkBox}${lock}<span class="row-label">${label}</span></button>`;
  }

  function reading() {
    const copy = paragraphs[page][activeRow].map(
      (text) => `<p>${escapeText(text)}</p>`,
    );
    return `<scroll-fade-content><h2 class="small-title">${rowLabel(activeRow)}</h2>${copy.join("")}</scroll-fade-content>`;
  }

  function notices() {
    const list =
      page === "terms"
        ? `<h2 class="section-title">Privacy policy</h2>${row(0, consentLabels[0])}
        <h2 class="section-title">Terms of use</h2>${row(1, consentLabels[1])}`
        : row(0, legalLabels[0]) + row(1, legalLabels[1]);
    return `<h1 class="legal-heading">${getTitle()}</h1>
      <div class="left-list">${list}${row(2, rowLabel(2))}</div>
      <section class="reading" id="read-panel">${reading()}</section>`;
  }

  function actions() {
    const notice = isNotices();
    const scroll = notice
      ? `<span class="prompt notice-scroll"><span class="button-label">Scroll</span>
      <span class="sr-only"> with the right stick</span>${padIcon("R")}</span>`
      : "";
    const timer =
      page === "legal"
        ? `<span class="notice-timer" hidden role="timer" aria-label="Seconds remaining">
      <span class="notice-seconds"></span><i class="loading-spinner" aria-hidden="true"></i></span>`
        : "";
    const back = page !== "navigation" ? prompt("back", "Back", "B") : "";
    const settings =
      page === "finish" ? prompt("settings", "Settings", "≡") : "";
    const calibration =
      page === "brightness"
        ? adjustHint("brightness") + prompt("reset", "Restore default", "X")
        : "";
    return `<div class="game-actions${calibration ? " stack" : ""}">${calibration}${settings}${scroll}
      ${prompt("continue", notice ? "Select" : "Continue", "A")}${back}${timer}</div>`;
  }

  function render(speak = true) {
    const former = menu.contains(document.activeElement)
      ? document.activeElement
      : null;
    const action = former?.dataset.action;
    const content = options[page]
      ? optionScreen(page, prefs[page])
      : {
          brightness: () => brightnessScreen(prefs),
          finish: finishScreen,
          legal: notices,
          terms: notices,
        }[page]();
    const background =
      page !== "brightness" ? scenery(themes[page] ?? "violet") : "";
    menu.dataset.page = page;
    menu.innerHTML = background + menuLayout(content + actions());
    if (page === "legal" && !warningRead) {
      menu.insertAdjacentHTML(
        "beforeend",
        '<i class="notice-progress" aria-hidden="true"></i>',
      );
    }
    applyPrefs();
    syncBrightness(prefs);
    if (action)
      menu
        .querySelector(`[data-action="${CSS.escape(action)}"]`)
        ?.focus({ preventScroll: true });
    if (speak)
      announce(
        `${getTitle()}. ${options[page]?.items[prefs[page]] ?? ""}`.trim(),
      );
  }

  function open(target = "navigation") {
    clearTimeout(warningTimer);
    warningDeadline = 0;
    warningRead = false;
    policyChecked = [false, false];
    activeRow = 0;
    page = target;
    onOpen();
    onPageChange(page);
    menu.setAttribute("aria-label", "Initial setup");
    render();
  }

  function syncRows() {
    for (const button of menu.querySelectorAll("[data-row]")) {
      const index = Number(button.dataset.row);
      const selected = index === activeRow;
      button.disabled = rowDisabled(index);
      button.classList.toggle("is-active", selected);
      if (selected) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
      if (page === "terms" && index < 2) {
        button.setAttribute("aria-pressed", String(policyChecked[index]));
        button
          .querySelector(".checkbox")
          .classList.toggle("checked", policyChecked[index]);
      }
    }
    const timer = menu.querySelector(".notice-timer");
    if (timer) timer.hidden = !warningDeadline;
  }

  function focusRow(index, { audible = false, move = false } = {}) {
    if (isPressPending() || rowDisabled(index) || activeRow === index) return;
    const moveFocus =
      move || document.activeElement?.matches("#menu [data-row]");
    if (audible) audio.play(index > activeRow ? "down" : "up");
    activeRow = index;
    syncRows();
    const panel = menu.querySelector("#read-panel");
    panel.innerHTML = reading();
    panel.scrollTop = 0;
    if (moveFocus)
      menu
        .querySelector(`[data-row="${index}"]`)
        .focus({ preventScroll: true });
  }

  function tickWarning() {
    const remaining = warningDeadline - performance.now();
    const seconds = Math.ceil(remaining / 1000);
    if (seconds > 0) {
      menu.querySelector(".notice-seconds").textContent = seconds;
      warningTimer = setTimeout(
        tickWarning,
        Math.ceil(remaining - (seconds - 1) * 1000),
      );
      return;
    }
    warningRead = true;
    warningDeadline = 0;
    syncRows();
    focusRow(2);
    announce("Next highlighted. Select to continue to Terms & Policies.");
  }

  async function transition(target) {
    transitioning = true;
    const restoreFocus = menu.contains(document.activeElement);
    const curtain = document.createElement("div");
    curtain.className = "notice-transition";
    curtain.setAttribute("aria-hidden", "true");
    menu.after(curtain);
    menu.inert = true;
    const duration = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 200;
    const fade = (start, end) =>
      curtain.animate([{ opacity: start }, { opacity: end }], {
        duration,
        easing: "ease-in-out",
        fill: "forwards",
      }).finished;
    try {
      await fade(0, 1);
      await new Promise((resolve) => setTimeout(resolve, 830));
      open(target);
      await fade(1, 0);
    } finally {
      curtain.remove();
      menu.inert = false;
      transitioning = false;
      if (restoreFocus)
        menu
          .querySelector("[data-row].is-active")
          ?.focus({ preventScroll: true });
    }
  }

  function selectRow(index) {
    if (rowDisabled(index) || warningDeadline || transitioning) return;
    audio.play("confirm");
    if (index === 2) {
      if (page === "legal") {
        focusRow(2);
        void transition("terms");
      } else {
        transitioning = true;
        const button = menu.querySelector(".next-row");
        button.classList.add("committing");
        setTimeout(() => {
          transitioning = false;
          onComplete();
        }, 100);
      }
      return;
    }
    if (page === "legal") {
      if (warningRead) {
        focusRow(index + 1);
        announce(legalLabels[activeRow]);
        return;
      }
      focusRow(1);
      warningDeadline = performance.now() + 5000;
      menu.querySelector(".notice-progress")?.remove();
      syncRows();
      tickWarning();
      announce("Photosensitivity Health Warning. Five seconds remaining.");
      return;
    }
    policyChecked[index] = !policyChecked[index];
    const next = policyChecked.every(Boolean) ? 2 : 1 - index;
    syncRows();
    focusRow(policyChecked[index] ? next : index);
    announce(
      `${termsLabels[index]}${policyChecked[index] ? ` checked. ${termsLabels[next]}.` : " unchecked."}`,
    );
  }

  function setBrightness(value, { cue = "option", redraw = false } = {}) {
    const next = Math.max(0, Math.min(30, value));
    if (prefs.brightness === next) return;
    prefs.brightness = next;
    audio.play(cue);
    if (redraw) {
      render();
      return;
    }
    applyPrefs();
    syncBrightness(prefs);
  }

  function changeOption(value) {
    if (prefs[page] !== value) audio.play("option");
    prefs[page] = value;
    render();
  }

  function changeValue(direction) {
    if (options[page]) {
      const count = options[page].items.length;
      changeOption((prefs[page] + direction + count) % count);
    } else if (page === "brightness") {
      setBrightness(prefs.brightness + direction, { redraw: true });
    } else if (isNotices()) {
      const candidates = [1, 2, 3].map(
        (offset) => (activeRow + offset * direction + 3) % 3,
      );
      focusRow(
        candidates.find((index) => !rowDisabled(index)),
        { audible: true, move: page === "legal" },
      );
    }
  }

  function act(action) {
    if (transitioning || warningDeadline) return;
    const index = pages.indexOf(page);
    const actionsByName = {
      continue() {
        if (isNotices()) selectRow(activeRow);
        else {
          audio.play("confirm");
          open(pages[index + 1]);
        }
      },
      increase: () => changeValue(1),
      decrease: () => changeValue(-1),
      reset: () =>
        setBrightness(defaults.brightness, { cue: "confirm", redraw: true }),
      settings() {
        if (page !== "finish") return;
        audio.play("confirm");
        openSettings();
      },
      back() {
        if (!index) return;
        audio.play("back");
        if (page === "terms") void transition("legal");
        else open(pages[index - 1]);
      },
    };
    actionsByName[action]?.();
  }

  function scrollNotice(pixels) {
    const panel = menu.querySelector("#read-panel[data-scrollable]");
    if (!transitioning && panel) panel.scrollTop += pixels;
  }

  function bind() {
    const usingSetup = () => getScene() === "setup" && !transitioning;
    menu.addEventListener("click", (event) => {
      if (!usingSetup() || isPressPending()) return;
      const option = event.target.closest("[data-option]");
      const noticeRow = event.target.closest("[data-row]");
      if (option) {
        changeOption(Number(option.dataset.option));
        menu
          .querySelector(`[data-option="${option.dataset.option}"]`)
          .focus({ preventScroll: true });
      } else if (noticeRow) {
        selectRow(Number(noticeRow.dataset.row));
      }
    });
    menu.addEventListener("input", (event) => {
      if (usingSetup() && event.target.id === "brightness")
        setBrightness(Number(event.target.value));
    });
    menu.addEventListener("pointerover", (event) => {
      if (!usingSetup() || event.pointerType === "touch") return;
      const rowButton = event.target.closest("[data-row]:enabled");
      if (!rowButton || rowButton.contains(event.relatedTarget)) return;
      const index = Number(rowButton.dataset.row);
      if (page === "terms" || (page === "legal" && index === 2))
        focusRow(index, { audible: true });
    });
    menu.addEventListener("focusin", (event) => {
      if (!usingSetup()) return;
      const rowButton = event.target.closest("[data-row]");
      if (!rowButton) return;
      const keyboard = rowButton.matches(":focus-visible");
      if (page === "terms" || keyboard)
        focusRow(Number(rowButton.dataset.row), { audible: keyboard });
    });
  }

  return {
    open,
    render,
    act,
    bind,
    scrollNotice,
    get page() {
      return page;
    },
    get busy() {
      return transitioning || Boolean(warningDeadline);
    },
  };
}
