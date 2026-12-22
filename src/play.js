/**
 * The game screens: one trading day. Rules live in game.js; this file only draws.
 * All text is set with textContent, never as HTML.
 */
import { inr, pct, qty } from "./calc.js";
import {
  DAY, MAX_POINTS, STEPS, CONTRACTS, rng, pricePath, limitFor, valueOf,
  lotsToGrams, gramsToLots, worstLoss, mtmAt, playDay,
} from "./game.js";

const $ = (id) => document.getElementById(id);
const SVG = "http://www.w3.org/2000/svg";
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function setChange(el, value, text) {
  el.textContent = text;
  el.classList.add("chg");
  el.classList.toggle("up", value > 0);
  el.classList.toggle("down", value < 0);
  el.classList.toggle("flat", value === 0);
}

/** Move percentages are worked out from whole-rupee prices, so show at most two decimals. */
const movePct = (v, opts) => pct(Math.round(v * 100) / 100 + 0, opts);
/** The maths works in whole rupees per 10 g (MCX's tick); readers see the price per gram. */
const perGram = (p10) => inr(p10 / 10);
const lotsText = ({ gold, mini }) =>
  gold + mini === 0 ? "None" : [gold && `${gold} GOLD`, mini && `${mini} GOLD Mini`].filter(Boolean).join(" + ");

/** A seed from the address (?seed=123, for replays and tests) or a fresh random one. */
function newSeed(fixed) {
  if (fixed !== undefined) return fixed;
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

function el(name, attrs = {}, parent) {
  const e = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (parent) parent.appendChild(e);
  return e;
}

/**
 * The day's price line, drawn up to point `upto`, with the opening price dashed.
 * Fixed scales for the whole day so nothing jumps while it plays out.
 */
function drawChart(svg, r, upto) {
  // Drawn at the chart's real width, so text stays the same size on phones and desktops.
  const W = Math.max(260, Math.round(svg.getBoundingClientRect().width) || 600), L = 6, R = 6;
  const top = 22, H = 170;
  svg.setAttribute("viewBox", `0 0 ${W} 210`);
  const x = (k) => L + ((W - L - R) * k) / STEPS;
  const lo = Math.min(...r.path), hi = Math.max(...r.path);
  const pad = Math.max((hi - lo) * 0.15, r.open * 0.002);
  const y = (p) => top + H - ((p - (lo - pad)) / (hi - lo + 2 * pad)) * H;

  svg.replaceChildren();
  el("line", { x1: L, x2: W - R, y1: y(r.open), y2: y(r.open), class: "c-base" }, svg);
  const pts = r.path.slice(0, upto + 1).map((p, k) => `${x(k).toFixed(1)},${y(p).toFixed(1)}`).join(" ");
  el("polyline", { points: pts, class: "c-line" }, svg);
  const last = r.path[upto];
  el("circle", { cx: x(upto), cy: y(last), r: 5, class: "c-dot" }, svg);
  const openLbl = el("text", { x: L + 2, y: y(r.open) + (r.path.slice(1, 6).some((p) => p > r.open) ? 18 : -8), class: "c-lbl" }, svg);
  openLbl.textContent = `Open ${perGram(r.open)}/g`;
  const tag = el("text", { x: Math.min(x(upto), W - R - 4), y: y(last) + (last >= r.open ? -10 : 20), class: "c-lbl c-now", "text-anchor": upto > STEPS * 0.6 ? "end" : "middle" }, svg);
  tag.textContent = `${perGram(last)}/g`;
  const ends = [["Market opens", L + 2, "start"], ["Close", W - R - 2, "end"]];
  for (const [t, xx, anchor] of ends) {
    const lbl = el("text", { x: xx, y: 205, class: "c-lbl c-axis", "text-anchor": anchor }, svg);
    lbl.textContent = t;
  }
}

export function initPlay({ quantityKg, pricePerGram, seed: fixedSeed }) {
  const grams = quantityKg * 1000;
  const maxGold = Math.floor(grams / CONTRACTS.GOLD.grams);
  const maxGrams = Math.floor(grams / CONTRACTS.GOLDM.grams) * CONTRACTS.GOLDM.grams;
  const startPrice10 = Math.round(pricePerGram * 10);
  let state;
  let lots = { gold: 0, mini: 0 };
  let busy = false;
  let games = 0;

  const show = (id) => {
    for (const s of ["intro", "round"]) $(s).hidden = s !== id;
  };

  function newGame(seed) {
    state = { random: rng(seed), price: startPrice10 };
  }

  const mission = () => DAY;

  function drawDay() {
    const m = mission();
    const value = valueOf(grams, state.price);
    $("m-name").textContent = m.name;
    $("m-brief").textContent = m.brief;
    $("m-value-k").textContent = `Your ${qty(grams)} is worth`;
    $("m-value").textContent = inr(value);
    $("m-price").textContent = `(gold opens at ${perGram(state.price)} per gram)`;
    $("m-range").textContent = `±${pct(m.range)}`;
    $("m-limit").textContent = inr(limitFor(value, m.limitPct));
    lots = gramsToLots(Math.min(maxGrams, Math.round(grams / 2 / 100) * 100)); // start at about half
    drawChoice();
    $("choose").hidden = false;
    $("reveal").hidden = true;
    busy = false;
  }

  function setLots(gold, mini) {
    gold = Math.max(0, Math.min(maxGold, gold));
    mini = Math.max(0, Math.min(9, mini));
    // Never hedge more gold than the vault holds.
    while (lotsToGrams(gold, mini) > maxGrams && mini > 0) mini--;
    while (lotsToGrams(gold, mini) > maxGrams && gold > 0) gold--;
    lots = { gold, mini };
    drawChoice();
  }

  function drawChoice() {
    const m = mission();
    const value = valueOf(grams, state.price);
    const hedged = lotsToGrams(lots.gold, lots.mini);
    const share = grams > 0 ? (hedged / grams) * 100 : 0;
    const limit = limitFor(value, m.limitPct);
    const worst = worstLoss(grams, state.price, m.range, hedged);
    const points = 50 + Math.round((100 - share) / 2);

    $("gold-n").textContent = String(lots.gold);
    $("mini-n").textContent = String(lots.mini);
    $("gold-minus").disabled = lots.gold === 0;
    $("mini-minus").disabled = lots.mini === 0;
    $("gold-plus").disabled = lotsToGrams(lots.gold + 1, 0) > maxGrams;
    $("mini-plus").disabled = lots.mini >= 9 ? lotsToGrams(lots.gold + 1, 0) > maxGrams : lotsToGrams(lots.gold, lots.mini + 1) > maxGrams;
    $("g-hedged").textContent = `${qty(hedged)} of ${qty(grams)} (${movePct(share)})`;
    $("g-meter").style.width = `${Math.min(100, share)}%`;

    const fall = `If gold falls ${pct(m.range)}, you lose ${worst > 0 ? inr(worst) : "nothing"}`;
    const status = $("p-status");
    if (worst <= limit) {
      status.className = "status safe";
      status.textContent = `Safe. ${fall}, within the maximum loss allowed by the board (${inr(limit)}). You score ${points} points.`;
    } else {
      status.className = "status risky";
      status.textContent = `Risky. ${fall}, more than the maximum loss allowed by the board (${inr(limit)}). If gold doesn’t fall that far, you score ${points} points.`;
    }
  }

  // GOLD Mini past 9 rolls over into one more GOLD lot (10 × 100 g = 1 kg).
  $("gold-minus").addEventListener("click", () => setLots(lots.gold - 1, lots.mini));
  $("gold-plus").addEventListener("click", () => setLots(lots.gold + 1, lots.mini));
  $("mini-minus").addEventListener("click", () => setLots(lots.gold, lots.mini - 1));
  $("mini-plus").addEventListener("click", () => (lots.mini >= 9 ? setLots(lots.gold + 1, 0) : setLots(lots.gold, lots.mini + 1)));

  function burstCoins(anchor) {
    if (reduceMotion()) return;
    const app = document.querySelector(".app");
    const a = anchor.getBoundingClientRect();
    const b = app.getBoundingClientRect();
    for (let i = 0; i < 14; i++) {
      const c = document.createElement("i");
      c.className = "coin";
      c.style.left = `${a.right - b.left - 40}px`;
      c.style.top = `${a.top - b.top + a.height / 2}px`;
      const ang = (Math.PI * 2 * i) / 14 + Math.random() * 0.4;
      const dist = 50 + Math.random() * 60;
      c.style.setProperty("--dx", `${Math.cos(ang) * dist}px`);
      c.style.setProperty("--dy", `${Math.sin(ang) * dist - 30}px`);
      app.appendChild(c);
      setTimeout(() => c.remove(), 1100);
    }
  }

  function liveText(r, k) {
    const p = r.path[k];
    const ch = ((p - r.open) / r.open) * 100;
    const now = mtmAt(r.hedgedGrams, r.open, p);
    const pos = ch > 0 ? `up ${movePct(ch)}` : ch < 0 ? `down ${movePct(-ch)}` : "unchanged";
    const mtm = r.hedgedGrams === 0 ? "no futures sold"
      : now < 0 ? `if settled now, you’d pay MCX ${inr(-now)}` : now > 0 ? `if settled now, MCX would pay you ${inr(now)}` : "MTM so far: nothing";
    return `Gold ${perGram(p)}/g (${pos} on the day) · ${mtm}`;
  }

  function lock() {
    if (busy) return;
    busy = true;
    const m = mission();
    const hedgedGrams = lotsToGrams(lots.gold, lots.mini);
    const path = pricePath(state.random, state.price, m.range);
    const r = playDay({ grams, path, hedgedGrams, day: m });
    r.lots = { ...lots };

    $("choose").hidden = true;
    $("reveal").hidden = false;
    for (const id of ["v-inv", "v-hedge", "v-net", "v-mtm", "lesson"]) $(id).textContent = "";
    $("t-line").textContent = "The market is open…";
    $("t-day").hidden = false;
    $("t-day").textContent = "";
    for (const id of ["verdict", "next"]) $(id).hidden = true;
    for (const node of document.querySelectorAll(".sum, .mtm-line")) node.hidden = true;

    const svg = $("chart");
    const finish = () => {
      drawChart(svg, r, STEPS);
      $("t-day").hidden = true;
      showResult(r);
    };
    if (reduceMotion()) return finish();
    let k = 0;
    drawChart(svg, r, 0);
    $("t-day").textContent = liveText(r, 0);
    const timer = setInterval(() => {
      k += 1;
      drawChart(svg, r, k);
      $("t-day").textContent = liveText(r, k);
      if (k >= STEPS) { clearInterval(timer); setTimeout(finish, 450); }
    }, 110);
  }

  function showResult(r) {
    const word = r.movePct > 0 ? `rose ${movePct(r.movePct)}` : r.movePct < 0 ? `fell ${movePct(-r.movePct)}` : "ended where it started";
    const moveEl = document.createElement("span");
    setChange(moveEl, r.movePct, `Gold ${word} today:`);
    const prices = document.createElement("strong");
    prices.className = "nw";
    prices.textContent = r.close === r.open ? `${perGram(r.close)} per gram` : `${perGram(r.open)} → ${perGram(r.close)} per gram`;
    $("t-line").replaceChildren(moveEl, document.createTextNode(" "), prices);

    setChange($("v-inv"), r.inventoryChange, inr(r.inventoryChange, { signed: true }));
    setChange($("v-hedge"), r.mtm, inr(r.mtm, { signed: true }));
    setChange($("v-net"), r.netChange, inr(r.netChange, { signed: true }));
    const sold = `${lotsText(r.lots)} (${qty(r.hedgedGrams)})`;
    $("v-mtm").textContent = r.hedgedGrams === 0
      ? "No futures sold, so there was nothing to settle with MCX."
      : r.mtm < 0
        ? `MTM at the close: gold closed higher, so on your ${sold} you paid MCX ${inr(-r.mtm)} in cash today.`
        : r.mtm > 0
          ? `MTM at the close: gold closed lower, so on your ${sold} MCX paid you ${inr(r.mtm)} in cash today.`
          : "MTM at the close: gold closed where it opened, so nothing was paid either way.";
    for (const node of document.querySelectorAll(".sum, .mtm-line")) node.hidden = false;

    const verdict = $("verdict");
    verdict.className = `verdict ${r.breached ? "lose" : "win"}`;
    const text = document.createElement("span");
    text.textContent = r.breached
      ? `✕ More than the maximum loss allowed by the board (${inr(r.limit)})`
      : `✓ Within the maximum loss allowed by the board (${inr(r.limit)})`;
    const pts = document.createElement("span");
    pts.className = "pts";
    pts.textContent = `${r.points} / ${MAX_POINTS} points`;
    verdict.replaceChildren(text, pts);
    verdict.hidden = false;

    $("lesson").textContent = lessonFor(r);
    $("next").textContent = "Play again";
    $("next").hidden = false;
    $("next").focus({ preventScroll: true });
    if (!r.breached && r.points >= 75) burstCoins(verdict);
  }

  function lessonFor(r) {
    const safe = `${lotsText(gramsToLots(r.safeGrams))} (${qty(r.safeGrams)})`;
    if (r.breached) return `To be safe today you needed to sell at least ${safe}.`;
    if (r.hedgedGrams < r.safeGrams) return `Lucky! A bigger fall would have gone past the board’s maximum. The safe minimum was ${safe}.`;
    if (r.hedgedGrams === r.safeGrams) return `Perfect: ${safe} was the smallest safe hedge.`;
    return `The smallest safe hedge was ${safe}, so you could have sold fewer lots and scored more.`;
  }

  function playAgain() {
    newGame(newSeed(fixedSeed === undefined ? undefined : fixedSeed + ++games));
    drawDay();
    $("gold-plus").focus({ preventScroll: true });
  }

  $("intro-vault").textContent = qty(grams);
  $("intro-value").textContent = inr(valueOf(grams, startPrice10));
  $("intro-price").textContent = perGram(startPrice10);
  $("start").addEventListener("click", () => { newGame(newSeed(fixedSeed)); show("round"); drawDay(); $("gold-plus").focus({ preventScroll: true }); });
  // Play again with a fixed seed moves to the next seed, so the day isn't a repeat.
  $("lock").addEventListener("click", lock);
  $("next").addEventListener("click", playAgain);
  show("intro");
}
