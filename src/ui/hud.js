// In-game HUD: objective, clock, stat, stamina, shot power + curve, toasts.
const CSS = `
.rt-hud{position:fixed;inset:0;pointer-events:none;font:600 15px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;
  padding:max(12px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left))}
.rt-hud[hidden]{display:none}
.rt-hud .box{background:rgba(9,14,32,.62);border-radius:12px;padding:8px 12px;backdrop-filter:blur(4px)}
.rt-tl{position:absolute;left:14px;top:12px;max-width:42vw}
.rt-tl b{display:block;font-size:17px;letter-spacing:.02em}
.rt-tl small{display:block;color:#c9d6ff;font-weight:500;font-size:14px}
.rt-tc{position:absolute;left:50%;top:12px;transform:translateX(-50%);font:800 26px/1 system-ui,sans-serif;font-variant-numeric:tabular-nums;min-width:84px;text-align:center}
.rt-tc:empty{display:none}
.rt-tr{position:absolute;right:14px;top:12px;font-size:16px}
.rt-bl{position:absolute;left:14px;bottom:12px;width:180px}
.rt-bl label,.rt-bc label{font-size:14px;color:#c9d6ff}
.rt-bar{height:10px;border-radius:6px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:4px}
.rt-bar i{display:block;height:100%;width:100%;background:#4ee38b;transform-origin:left;transition:transform .08s linear}
.rt-bl.low .rt-bar i{background:#ffb347}
.rt-bc{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);width:min(320px,60vw);text-align:center}
.rt-bc[hidden]{display:none}
.rt-bc .rt-bar{height:14px}
.rt-bc .rt-bar i{background:linear-gradient(90deg,#ffd34e,#ff6a3d)}
.rt-curve{display:block;margin-top:4px;font-size:14px;color:#ffd34e;min-height:18px}
.rt-toast{position:absolute;left:50%;top:24%;transform:translate(-50%,-50%) scale(.9);font:900 clamp(28px,7vw,56px)/1 system-ui,sans-serif;
  text-shadow:0 4px 18px rgba(0,0,0,.5);opacity:0;transition:opacity .2s,transform .2s;white-space:nowrap}
.rt-toast.on{opacity:1;transform:translate(-50%,-50%) scale(1)}
.rt-help{position:absolute;right:14px;top:58px;font-size:14px;color:#c9d6ff;max-width:300px;text-align:right}
@media (max-width:700px){.rt-help{display:none}.rt-tl small{display:none}}
`;

export function createHud(root = document.body) {
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = document.createElement("div");
  el.className = "rt-hud";
  el.hidden = true;
  el.innerHTML = `
    <div class="rt-tl box"><b data-k="name"></b><small data-k="obj"></small></div>
    <div class="rt-tc" data-k="clock"></div>
    <div class="rt-tr box" data-k="stat"></div>
    <div class="rt-bl box" data-k="stamWrap"><label>Stamina</label><div class="rt-bar"><i data-k="stam"></i></div></div>
    <div class="rt-bc box" data-k="powWrap" hidden><label>Power</label><div class="rt-bar"><i data-k="pow"></i></div><span class="rt-curve" data-k="curve"></span></div>
    <div class="rt-toast" data-k="toast" role="status" aria-live="polite"></div>
    <div class="rt-help box">WASD move · Shift sprint · Space shoot (hold) · Q/R curve · E pass · C tackle · V camera · Esc pause</div>`;
  root.appendChild(el);
  const $ = (k) => el.querySelector(`[data-k="${k}"]`);
  const cache = {};
  const text = (k, v) => {
    if (cache[k] === v) return;
    cache[k] = v;
    $(k).textContent = v;
  };
  let toastTimer = 0;

  return {
    show() {
      el.hidden = false;
    },
    hide() {
      el.hidden = true;
      for (const k in cache) delete cache[k];
      $("clock").textContent = "";
      $("toast").classList.remove("on");
    },
    setObjective(name, objective) {
      text("name", name);
      text("obj", objective);
    },
    setClock(t) {
      text("clock", t);
    },
    setStat(t) {
      text("stat", t);
    },
    setStamina(v) {
      const r = Math.round(v * 100) / 100;
      if (cache.stam === r) return;
      cache.stam = r;
      $("stam").style.transform = `scaleX(${r})`;
      $("stamWrap").classList.toggle("low", r < 0.25);
    },
    setPower(v, curve) {
      const r = Math.round(v * 100) / 100;
      const key = `${r}|${curve}`;
      if (cache.pow === key) return;
      cache.pow = key;
      $("powWrap").hidden = r <= 0;
      $("pow").style.transform = `scaleX(${r})`;
      $("curve").textContent = curve > 0 ? "◀ curve left" : curve < 0 ? "curve right ▶" : "";
    },
    toast(t) {
      const e = $("toast");
      e.textContent = t;
      e.classList.add("on");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => e.classList.remove("on"), 1300);
    },
  };
}
