/**
 * Starts the game. Runs standalone or inside an <iframe> on an article:
 * - options come from the address (?kg=10&price=13000&title=…&theme=light|dark&seed=123)
 * - when framed, it tells the parent page its height so the frame never needs a scrollbar.
 * All text is set with textContent, never as HTML.
 */
import { readParams } from "./calc.js";
import { initPlay } from "./play.js";

const $ = (id) => document.getElementById(id);
const start = readParams(location.search);
const embedded = window.parent !== window;
if (embedded) document.documentElement.classList.add("embedded");
if (start.theme !== "auto") document.documentElement.dataset.theme = start.theme;
if (start.title) { $("sim-title").textContent = start.title; document.title = `${start.title} — illustrative`; }

const q = new URLSearchParams(location.search);
const seed = /^\d{1,9}$/.test(q.get("seed") ?? "") ? Number(q.get("seed")) : undefined;
initPlay({ quantityKg: start.quantityKg, pricePerGram: start.pricePerGram, seed });

// Tell the article page how tall we are (it sizes the frame to fit). Height is not sensitive.
if (embedded) {
  let sent = 0;
  const report = () => {
    const h = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (h !== sent) { sent = h; window.parent.postMessage({ type: "tiple-embed:height", height: h }, "*"); }
  };
  new ResizeObserver(report).observe(document.documentElement);
  report();
}
