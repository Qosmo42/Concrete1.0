// Menus for M1: level list, pause and result screens. (Full menus, shop and save come in M3.)
const CSS = `
.rt-ov{position:fixed;inset:0;display:grid;place-items:center;background:radial-gradient(120% 90% at 50% 0%,#1d2b5c 0%,#0b1530 60%,#070d20 100%);
  color:#fff;font:500 15px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;z-index:10;padding:20px;overflow:auto}
.rt-ov.dim{background:rgba(7,13,32,.78)}
.rt-ov[hidden]{display:none}
.rt-card{width:min(720px,100%)}
.rt-ov h1{font:900 clamp(34px,8vw,60px)/1 system-ui,sans-serif;margin:0 0 6px;letter-spacing:-.01em}
.rt-ov h1 em{font-style:normal;color:#ff7a2f}
.rt-ov h2{font:800 30px/1.1 system-ui,sans-serif;margin:0 0 8px}
.rt-ov p.sub{color:#b9c6f0;margin:0 0 20px}
.rt-levels{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.rt-lv{position:relative;text-align:left;border:0;border-radius:16px;padding:14px;min-height:96px;background:#16224a;color:#fff;cursor:pointer;
  font:inherit;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.08);transition:transform .12s,background .12s}
.rt-lv:hover:not(:disabled),.rt-lv:focus-visible{background:#223270;transform:translateY(-2px);outline:none}
.rt-lv:disabled{opacity:.45;cursor:default}
.rt-lv i{font-style:normal;font:800 13px/1 system-ui,sans-serif;color:#ff7a2f;letter-spacing:.08em}
.rt-lv b{display:block;font-size:17px;margin:6px 0 2px}
.rt-lv small{color:#b9c6f0;font-size:14px}
.rt-lv .st{position:absolute;right:12px;top:10px;color:#ffd34e;letter-spacing:2px}
.rt-btns{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}
.rt-btn{border:0;border-radius:12px;padding:12px 20px;min-height:48px;font:700 16px system-ui,sans-serif;background:#223270;color:#fff;cursor:pointer}
.rt-btn.p{background:#ff7a2f}
.rt-btn:focus-visible{outline:3px solid #ffd34e;outline-offset:2px}
.rt-stars{font-size:48px;letter-spacing:8px;color:#ffd34e;margin:6px 0}
.rt-stars span{color:rgba(255,255,255,.2)}
.rt-keys{margin-top:22px;color:#b9c6f0;font-size:14px;line-height:1.7}
.rt-keys kbd{display:inline-block;min-width:24px;padding:0 6px;border-radius:6px;background:#223270;color:#fff;font:700 13px/22px system-ui,sans-serif;text-align:center}
`;

const ENV_NAME = { street: "Street", training: "Training ground", stadium: "Stadium" };
const WEATHER_NAME = { day: "day", night: "night", rain_night: "rainy night" };
const starText = (n) => "★".repeat(n) + `<span>${"★".repeat(3 - n)}</span>`;

export function createMenus(root, { levels, best, onPick, onResume, onRestart, onMenu, onNext }) {
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);
  const make = (cls) => {
    const d = document.createElement("div");
    d.className = cls;
    d.hidden = true;
    root.appendChild(d);
    return d;
  };
  const levelsEl = make("rt-ov");
  const pauseEl = make("rt-ov dim");
  const resultEl = make("rt-ov dim");
  const all = [levelsEl, pauseEl, resultEl];

  function wire(el, handlers) {
    el.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => handlers[b.dataset.act](b.dataset.v)));
    const first = el.querySelector("button:not(:disabled)");
    if (first) first.focus();
  }

  return {
    hideAll() {
      all.forEach((e) => (e.hidden = true));
    },
    showLevels() {
      this.hideAll();
      levelsEl.innerHTML = `<div class="rt-card"><h1>Road to the <em>Cup</em></h1><p class="sub">Eight levels from the street to the final. Win a level to earn stars.</p>
        <div class="rt-levels">${levels
          .map(
            (l) => `<button class="rt-lv" data-act="pick" data-v="${l.id}" ${l.comingSoon ? "disabled" : ""}>
            <i>LEVEL ${l.id}</i>${best[l.id] ? `<span class="st">${"★".repeat(best[l.id])}</span>` : ""}<b>${l.name}</b>
            <small>${l.comingSoon ? "Coming soon" : `${ENV_NAME[l.env]}, ${WEATHER_NAME[l.weather]}`}</small></button>`,
          )
          .join("")}</div>
        <div class="rt-keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · <kbd>Shift</kbd> sprint · hold <kbd>Space</kbd> to shoot, <kbd>Q</kbd>/<kbd>R</kbd> while charging to curve ·
        <kbd>E</kbd> pass · <kbd>C</kbd> tackle · <kbd>Tab</kbd> switch · <kbd>V</kbd> camera · <kbd>Esc</kbd> pause. A gamepad works too.</div></div>`;
      levelsEl.hidden = false;
      wire(levelsEl, { pick: (v) => onPick(Number(v)) });
    },
    showPause() {
      this.hideAll();
      pauseEl.innerHTML = `<div class="rt-card"><h2>Paused</h2><div class="rt-btns">
        <button class="rt-btn p" data-act="resume">Resume</button><button class="rt-btn" data-act="restart">Restart</button><button class="rt-btn" data-act="menu">Levels</button></div></div>`;
      pauseEl.hidden = false;
      wire(pauseEl, { resume: onResume, restart: onRestart, menu: onMenu });
    },
    showResult(level, r, hasNext) {
      this.hideAll();
      resultEl.innerHTML = `<div class="rt-card"><h2>${r.won ? "Level complete" : "Not this time"}</h2>
        <p class="sub">${level.name}${r.summary ? ` · ${r.summary}` : ""}</p>
        <div class="rt-stars" aria-label="${r.stars} of 3 stars">${starText(r.stars)}</div>
        <div class="rt-btns">${r.won && hasNext ? `<button class="rt-btn p" data-act="next">Next level</button>` : ""}
        <button class="rt-btn ${r.won && hasNext ? "" : "p"}" data-act="retry">${r.won ? "Play again" : "Try again"}</button>
        <button class="rt-btn" data-act="menu">Levels</button></div></div>`;
      resultEl.hidden = false;
      wire(resultEl, { next: onNext, retry: onRestart, menu: onMenu });
    },
  };
}
