import "./style.css";
import {
  buildIndex, decide, pasted, ruleFor, search, budgetCheck, bestSentence,
  type Corpus, type Desk, type Index, type Item, type Passage, type Pin, type Question,
} from "./engine.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const YEARS = [2026, 2027, 2028];

type State = {
  q: Question | null;              // a recorded question, or null for the visitor's own
  own: { text: string; pick: string | null };
  year: number; mode: "search" | "desk"; showBudget: boolean; touring: boolean; bar: number; k: number;
};

const [corpus, desk] = await Promise.all([
  fetch("/data/corpus.json").then((r) => r.json() as Promise<Corpus>),
  fetch("/data/desk.json").then((r) => r.json() as Promise<Desk>),
]);
const ix: Index = buildIndex(corpus);
const P = (id: string) => ix.byId.get(id)!;
const itemOf = (id: string | null) => desk.items.find((i) => i.id === id) ?? null;
const st: State = {
  q: desk.questions[0], own: { text: "", pick: null }, year: 2028, mode: "desk",
  showBudget: false, touring: !reduced, bar: 0.4, k: 3,
};

// ---------- static text from the data ----------
for (const id of ["srcLink", "footSrc"]) $<HTMLAnchorElement>(id).href = corpus.source.url;
const backlinks = corpus.source.chapter_pages_mentioning_budget_2026;
$("nBack").textContent = String(corpus.source.pages_total - 12);
$("nPages").textContent = String(Object.keys(corpus.pages).length);
$("stepSearch").textContent = `${corpus.passages.length} passages from ${Object.keys(corpus.pages).length} of ${corpus.source.pages_total} pages, ranked by word match.`;
const nPins = desk.items.reduce((s, i) => s + i.feature.length + i.chapter.length, 0);
$("stepCite").textContent = `Highlighted on EY's page. ${nPins} quotes checked word for word at build.`;

// ---------- the page clipping ----------
function clip(el: HTMLElement, passageId: string, sentences: number[], opts: { faded?: boolean; animate?: boolean } = {}) {
  const p = P(passageId);
  const page = corpus.pages[String(p.page)];
  const [bx0, by0, bx1, by1] = p.box;
  const x0 = Math.max(0, bx0 - 18), x1 = Math.min(page.w, bx1 + 18);
  const y0 = Math.max(0, by0 - 44), y1 = Math.min(page.h, by1 + 44);
  const avail = (el.parentElement?.clientWidth || 340) - 20;
  const W = Math.min(avail, (x1 - x0) * 1.5);                // at most 1.5 px per point
  el.style.width = `${W}px`;
  const s = W / (x1 - x0);
  const rects = sentences.flatMap((i) => p.sentences[i]?.rects ?? []);
  el.style.height = `${(y1 - y0) * s}px`;
  el.classList.toggle("faded", !!opts.faded);
  el.innerHTML = `<img alt="EY guide page ${p.page}, ${esc(p.section || p.chapter)}" src="/pages/p${String(p.page).padStart(3, "0")}.webp"
    style="width:${page.w * s}px;left:${-x0 * s}px;top:${-y0 * s}px" />` +
    rects.map((r, i) => `<i class="mark${opts.animate ? " sweep" : ""}" style="left:${(r[0] - x0) * s - 2}px;top:${(r[1] - y0) * s}px;width:${(r[2] - r[0]) * s + 4}px;height:${(r[3] - r[1]) * s}px;animation-delay:${0.15 + i * 0.22}s"></i>`).join("");
}

const pageLabel = (p: Passage) => `${p.page >= 8 && p.page <= 12 ? "Budget 2026 feature" : p.chapter.replace(/^CHAPTER (\d+).*/, "Chapter $1")} · p. ${p.page}`;
const pinText = (pin: Pin) => pin.sentences.map((i) => P(pin.passage).sentences[i].text).join(" ");
const yearLine = (item: Item, year: number) => {
  const r = ruleFor(item, year);
  return r === "unknown" ? "Start date not set yet" : r === "budget" ? `Applies to ${year}, if passed` : `Not yet. Starts ${item.fromLabel}`;
};

/** The budget sentence to show: the one in this item's section that uses the matched term. */
function featureNote(item: Item, term?: string): { page: number; text: string } {
  const sections = new Set(item.feature.map((f) => P(f.passage).section));
  if (term) for (const p of corpus.passages) {
    if (p.page > 12 || !sections.has(p.section)) continue;
    const s = p.sentences.find((x) => x.text.toLowerCase().replace(/’/g, "'").includes(term.replace(/s$/, "")));
    if (s) return { page: p.page, text: s.text };
  }
  return { page: item.feature[0].page, text: pinText(item.feature[0]) };
}

// ---------- the desk ----------
type View = {
  sheet: { id: string; sents: number[]; faded?: boolean; cap: string };
  sticky: { item: Item; why: string; term?: string } | null;
  stamp: { kind: "cite" | "decline" | "missed"; text: string };
  answer: string; rule: string;
};

function viewFor(): View {
  const q = st.q;
  const item = q ? itemOf(q.item) : null;
  if (q && item && q.answer) {
    const key = item.chapter[q.chapterQuote ?? 0];
    const rule = ruleFor(item, st.year);
    if (st.mode === "desk") {
      const show = st.showBudget ? item.feature[0] : key;
      const sp = P(show.passage);
      return {
        sheet: { id: show.passage, sents: show.sentences, cap: `${pageLabel(sp)} · ${sp.section}` },
        sticky: { item, why: "Budget check: same topic on pages 8 to 12" },
        stamp: { kind: "cite", text: "Cited" },
        answer: `<p class="ans-year">For ${st.year}:</p><p class="ans">${esc(rule === "budget" ? q.answer.after : q.answer.before)}</p>
          <p class="cites">Cites <button type="button" data-cite="chapter" class="${st.showBudget ? "" : "on"}">${esc(pageLabel(P(key.passage)))}</button>
          <button type="button" data-cite="budget" class="${st.showBudget ? "on" : ""}">Budget · p. ${item.feature[0].page}</button></p>`,
        rule: rule === "budget" ? "Budget proposal" : "Chapter rule",
      };
    }
    const r = pasted(ix, desk, q, 3);
    const top = r.top[0].p;
    const sheet = r.chapterIn
      ? { id: key.passage, sents: key.sentences, cap: `${pageLabel(P(key.passage))} · in the pasted 3` }
      : { id: top.id, sents: [bestSentence(ix, top, q.q)], cap: `${pageLabel(top)} · search's top passage` };
    const missed = !r.budgetIn && rule === "budget";
    const list = r.top.map((h) => `<span class="slip ${item.feature.some((f) => f.passage === h.p.id) ? "y" : item.chapter.some((c) => c.passage === h.p.id) ? "b" : ""}">p. ${h.p.page}</span>`).join("");
    const status = r.budgetIn ? `The budget page made it into the 3 passages.`
      : missed ? `Budget 2026 changes this for ${st.year}, but page ${item.feature[0].page} was not among the 3 passages.`
      : `Page ${item.feature[0].page} was not pasted. For ${st.year} the chapter's rule still holds.`;
    return {
      sheet, sticky: r.budgetIn ? { item, why: "Pasted by the search" } : null,
      stamp: missed ? { kind: "missed", text: "Missed the budget" } : { kind: "cite", text: r.budgetIn ? (r.chapterIn ? "Both pasted" : "Budget pasted") : r.chapterIn ? "Chapter only" : "Key clause missed" },
      answer: `<p class="ans-year">What the search pasted:</p><p class="slips-inline">${list}</p><p class="ans small">${esc(status)}</p>`,
      rule: rule === "budget" ? "Budget proposal" : "Chapter rule",
    };
  }
  // the visitor's own question, or a recorded one the guide does not answer
  const text = q ? q.q : st.own.text;
  const chosen = !q && st.own.pick ? P(st.own.pick) : undefined;
  const v = decide(ix, desk, text, st.bar, chosen);
  if (v.kind === "decline") {
    const c = v.closest;
    return {
      sheet: c ? { id: c.p.id, sents: [], faded: true, cap: `Closest: ${pageLabel(c.p)} · ${Math.round(c.strength * 100)}% match` }
        : { id: desk.items[0].chapter[0].passage, sents: [], faded: true, cap: "No passage shares a word with the question" },
      sticky: null,
      stamp: { kind: "decline", text: "Declined" },
      answer: `<p class="ans-year">Declined</p><p class="ans">No clause in the ${Object.keys(corpus.pages).length} pages this desk reads covers this well enough to cite${c ? ` (best match ${Math.round(c.strength * 100)}%, bar ${Math.round(st.bar * 100)}%)` : ""}.</p>`,
      rule: "—",
    };
  }
  const found = st.mode === "desk" ? v.budget[0] ?? null : null;
  const feature = v.hit.p.page <= 12;
  const ownItem = found?.item ?? (feature ? budgetCheck(desk, v.hit.p)[0]?.item ?? null : null);
  const r = ownItem ? ruleFor(ownItem, st.year) : null;
  return {
    sheet: { id: v.hit.p.id, sents: [v.sentence], cap: `${pageLabel(v.hit.p)} · ${Math.round(v.hit.strength * 100)}% match` },
    sticky: found && !feature ? { item: found.item, why: `Budget check matched “${found.term}”`, term: found.term } : null,
    stamp: { kind: "cite", text: "Cited" },
    answer: `<p class="ans-year">Cites ${esc(pageLabel(v.hit.p))}:</p><p class="ans quote">“${esc(v.hit.p.sentences[v.sentence].text)}”</p>` +
      (st.mode === "search" ? `<p class="ans small">Budget check is off.</p>`
        : ownItem ? `<p class="ans small">Budget 2026: ${esc(ownItem.title)}. ${esc(yearLine(ownItem, st.year))}.</p>`
        : `<p class="ans small">No Budget 2026 item on pages 8 to 12 uses these words.</p>`),
    rule: r === "budget" ? "Budget proposal" : r === "chapter" ? "Chapter rule" : "—",
  };
}

let lastSig = "";
function render(animate = !reduced) {
  const v = viewFor();
  const sig = `${v.sheet.id}|${v.sheet.sents}|${v.sticky?.item.id}|${v.stamp.kind}`;
  const fresh = sig !== lastSig;
  lastSig = sig;
  clip($("clip"), v.sheet.id, v.sheet.sents, { faded: v.sheet.faded, animate: animate && fresh });
  $("sheetCap").textContent = v.sheet.cap;
  const sticky = $("sticky");
  if (v.sticky) {
    const it = v.sticky.item, r = ruleFor(it, st.year);
    const note = featureNote(it, v.sticky.term);
    sticky.innerHTML = `<b>Budget 2026 · p. ${note.page}</b><span class="stk-q">“${esc(note.text)}”</span>
      <span class="stk-y ${r === "budget" ? "on" : ""}">${esc(yearLine(it, st.year))}</span><span class="stk-why">${esc(v.sticky.why)}</span>`;
    sticky.className = `sticky show${animate && fresh ? " land" : ""}${r === "chapter" ? " later" : ""}`;
  } else sticky.className = "sticky";
  const stamp = $("stamp");
  stamp.textContent = v.stamp.text;
  stamp.className = `stamp ${v.stamp.kind}${animate && fresh ? " thump" : ""}`;
  $("answer").innerHTML = v.answer;
  $("calYear").textContent = String(st.year);
  $("calRule").textContent = v.rule;
  for (const b of $("years").querySelectorAll("button")) b.setAttribute("aria-pressed", String(Number(b.dataset.y) === st.year));
  for (const b of $("modes").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.mode === st.mode));
  for (const b of $("qchips").querySelectorAll("button")) b.setAttribute("aria-pressed", String(st.q?.id === b.dataset.q));
  if (!st.q) renderSugs();
}

function flipCalendar() {
  const c = $("calendar");
  c.classList.remove("flip"); void c.offsetWidth; if (!reduced) c.classList.add("flip");
}

// ---------- controls ----------
$("years").innerHTML = YEARS.map((y) => `<button type="button" data-y="${y}">${y}</button>`).join("");
$("qchips").innerHTML = desk.questions.map((q) => `<button type="button" data-q="${q.id}">${esc(q.chip)}</button>`).join("");

$("years").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button"); if (!b) return;
  stopTour(); st.year = Number(b.dataset.y); flipCalendar(); render();
});
$("modes").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button"); if (!b) return;
  stopTour(); st.mode = b.dataset.mode as State["mode"]; st.showBudget = false; render();
});
$("qchips").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button"); if (!b) return;
  stopTour(); pickQuestion(desk.questions.find((q) => q.id === b.dataset.q)!, false);
});
$("answer").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button[data-cite]") as HTMLElement | null; if (!b) return;
  stopTour(); st.showBudget = b.dataset.cite === "budget"; render();
});

function pickQuestion(q: Question, typed: boolean) {
  st.q = q; st.showBudget = false;
  $("ownForm").hidden = true;
  const item = itemOf(q.item);
  if (st.touring && item?.from) { st.year = item.from; flipCalendar(); }
  typeInto($("askText"), q.q, typed ? render : null);
  if (!typed) render();
}

let typer = 0;
function typeInto(el: HTMLElement, text: string, done: (() => void) | null) {
  clearInterval(typer);
  if (!done || reduced) { el.textContent = text; done?.(); return; }
  let i = 0; el.textContent = "";
  el.classList.add("typing");
  typer = window.setInterval(() => {
    el.textContent = text.slice(0, ++i);
    if (i >= text.length) { clearInterval(typer); el.classList.remove("typing"); done(); }
  }, 28);
}

// ---------- the tour ----------
let tourTimer = 0, tourAt = 0;
function tourStep() {
  if (!st.touring) return;
  pickQuestion(desk.questions[tourAt % desk.questions.length], true);
  tourAt++;
  tourTimer = window.setTimeout(tourStep, 8200);
}
function stopTour() {
  if (!st.touring) return;
  st.touring = false; clearTimeout(tourTimer); clearInterval(typer);
  $("askText").classList.remove("typing");
  if (st.q) $("askText").textContent = st.q.q;
  $("pause").textContent = "▶ Play tour"; $("pause").setAttribute("aria-pressed", "true");
}
$("pause").addEventListener("click", () => {
  if (st.touring) { stopTour(); return; }
  st.touring = true; st.mode = "desk";
  $("pause").textContent = "❚❚ Pause tour"; $("pause").setAttribute("aria-pressed", "false");
  tourAt = Math.max(0, desk.questions.findIndex((q) => q.id === st.q?.id) + 1); tourStep();
});

// ---------- your own question ----------
const ownInput = $<HTMLInputElement>("ownInput");
function openOwn() {
  stopTour(); st.q = null; st.own = { text: "", pick: null };
  $("ownForm").hidden = false; $("askText").textContent = "Your question…"; ownInput.value = "";
  ownInput.focus(); render(false);
}
$("ownBtn").addEventListener("click", openOwn);
$("askText").addEventListener("click", openOwn);
$("ownForm").addEventListener("submit", (e) => e.preventDefault());
let debounce = 0;
ownInput.addEventListener("input", () => {
  clearTimeout(debounce);
  debounce = window.setTimeout(() => { st.own = { text: ownInput.value.trim(), pick: null }; $("askText").textContent = st.own.text || "Your question…"; renderSugs(); }, 180);
});
function renderSugs() {
  const box = $("sugs");
  if (!st.own.text) { box.innerHTML = `<p class="fine">Type a question about filing, instalments, credits, students, foreign property…</p>`; return; }
  const hits = search(ix, st.own.text, 3);
  if (!hits.length) { box.innerHTML = `<p class="fine">No passage shares a word with that. The desk declines.</p>`; st.own.pick = null; render(false); return; }
  box.innerHTML = hits.map((h) => {
    const weak = h.strength < st.bar;
    return `<button type="button" class="sug ${st.own.pick === h.p.id ? "on" : ""} ${weak ? "weak" : ""}" data-p="${h.p.id}">
      <span class="sug-where">${esc(pageLabel(h.p))}${h.p.section ? " · " + esc(h.p.section) : ""}</span>
      <span class="sug-text">${esc(h.p.sentences[bestSentence(ix, h.p, st.own.text)].text.slice(0, 120))}…</span>
      <span class="meter"><i style="width:${Math.round(h.strength * 100)}%"></i></span><span class="sug-pct">${Math.round(h.strength * 100)}%${weak ? " · below the bar" : ""}</span></button>`;
  }).join("");
}
$("sugs").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button[data-p]") as HTMLElement | null; if (!b) return;
  st.own.pick = b.dataset.p!; renderSugs(); render();
  $("sheet").scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
});
$("bar").addEventListener("input", () => {
  st.bar = Number($<HTMLInputElement>("bar").value) / 100;
  $("barOut").textContent = `${Math.round(st.bar * 100)}%`;
  render(false);
});

// ---------- section: tabs ----------
const ICON: Record<string, string> = {
  coins: '<circle cx="12" cy="14" r="6"/><circle cx="18" cy="10" r="6"/>',
  calendar: '<rect x="4" y="6" width="20" height="18" rx="2"/><path d="M4 11h20M9 3v6M19 3v6"/>',
  globe: '<circle cx="14" cy="14" r="10"/><path d="M4 14h20M14 4c4 4 4 16 0 20M14 4c-4 4-4 16 0 20"/>',
  hands: '<path d="M5 18c3-1 6-1 9 1l6-4c1-1 3 0 2 2l-7 6H6"/><circle cx="16" cy="8" r="3"/>',
  cap: '<path d="M2 11l12-5 12 5-12 5z"/><path d="M8 14v5c4 3 8 3 12 0v-5"/>',
  box: '<path d="M4 9l10-5 10 5v11l-10 5-10-5z"/><path d="M4 9l10 5 10-5M14 14v11"/>',
  car: '<path d="M4 18v-4l3-6h14l3 6v4z"/><circle cx="9" cy="19" r="2"/><circle cx="19" cy="19" r="2"/>',
  seedling: '<path d="M14 24V12"/><path d="M14 14c-6 0-8-4-8-8 5 0 8 3 8 8zM14 12c0-5 3-8 9-8 0 5-3 8-9 8z"/>',
  pill: '<rect x="3" y="10" width="22" height="9" rx="4.5" transform="rotate(-30 14 14)"/><path d="M11 9l6 10"/>',
  rocket: '<path d="M14 3c5 3 7 9 5 15h-10c-2-6 0-12 5-15z"/><path d="M9 18l-3 5 5-2M19 18l3 5-5-2"/><circle cx="14" cy="11" r="2"/>',
  scale: '<path d="M14 4v20M7 24h14M5 9h18"/><path d="M5 9l-3 7h6zM23 9l-3 7h6z"/>',
  gear: '<circle cx="14" cy="14" r="4"/><path d="M14 3v4M14 21v4M3 14h4M21 14h4M6 6l3 3M19 19l3 3M6 22l3-3M19 9l3-3"/>',
};
const icon = (k: string) => `<svg viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${ICON[k] ?? ""}</svg>`;
let tabSel = "instalments";
$("tabs").innerHTML = desk.items.map((it) => `<button type="button" role="tab" data-item="${it.id}">${icon(it.icon)}<span>${esc(it.title)}</span></button>`).join("");
$("tabs").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button"); if (!b) return;
  tabSel = b.dataset.item!; renderPair(true);
});
function renderPair(animate = false) {
  const it = itemOf(tabSel)!;
  for (const b of $("tabs").querySelectorAll("button")) b.setAttribute("aria-selected", String(b.dataset.item === tabSel));
  const ch = it.chapter[0];
  const back = backlinks.length;
  $("pair").innerHTML = `
    <div class="half"><h3>${ch ? esc(pageLabel(P(ch.passage))) : "No chapter clause"}</h3>${ch ? `<div class="clip" id="pairA"></div>` :
      `<p class="none">${it.id === "objections" ? "None of these pages states the objection deadline." : "These pages state no rule this item changes. It adds something new."}</p>`}
      <p class="meta">${ch ? `Points to the budget page: <b>${back ? "sometimes" : "no"}</b>` : ""}</p></div>
    <div class="arrow" aria-hidden="true">→</div>
    <div class="half y"><h3>Budget 2026 · p. ${it.feature[0].page}</h3><div class="clip" id="pairB"></div>
      <p class="meta">Points to: <b>${esc(it.pointsTo ?? "no chapter")}</b> · Starts: <b>${esc(it.fromLabel)}</b>${it.covered ? " · Chapter 6 already covers it" : ""}</p></div>`;
  if (ch) clip($("pairA"), ch.passage, ch.sentences, { animate });
  clip($("pairB"), it.feature[0].passage, it.feature[0].sentences, { animate });
}

// ---------- section: how many passages to paste ----------
const keyed = desk.questions.filter((q) => q.item);
function renderSlips() {
  const k = st.k;
  $("kOut").textContent = String(k);
  let reached = 0, checked = 0;
  $("slips").innerHTML = keyed.map((q) => {
    const item = itemOf(q.item)!;
    const r = pasted(ix, desk, q, k);
    const viaCheck = r.top.some((h) => budgetCheck(desk, h.p).some((b) => b.item.id === item.id));
    if (r.budgetIn) reached++;
    if (r.budgetIn || viaCheck) checked++;
    const slips = r.top.map((h, i) => {
      const cls = item.feature.some((f) => f.passage === h.p.id) ? "y" : item.chapter.some((c) => c.passage === h.p.id) ? "b" : "";
      return `<span class="slip ${cls}" style="--i:${i}" title="${esc(h.p.section)}">p. ${h.p.page}</span>`;
    }).join("");
    return `<div class="row ${r.budgetIn ? "ok" : "miss"}"><span class="rq">${icon(item.icon)}${esc(q.chip)}</span><span class="stack">${slips}</span>
      <span class="res">${r.budgetIn ? "Budget page pasted" : viaCheck ? "Missed · budget check finds it" : "Missed"}</span></div>`;
  }).join("");
  $("pasteLede").textContent = `Paste ${k} passage${k > 1 ? "s" : ""} and the budget page reaches ${reached} of ${keyed.length} questions. Adding the budget check reaches ${checked} of ${keyed.length}.`;
}
$("k").addEventListener("input", () => { st.k = Number($<HTMLInputElement>("k").value); renderSlips(); });

// ---------- start ----------
let lastW = 0;
new ResizeObserver(() => {
  const w = $("sheet").clientWidth;
  if (w === lastW) return;
  if (lastW) { render(false); renderPair(); }
  lastW = w;
}).observe($("sheet"));
renderPair(); renderSlips();
if (st.touring) tourStep();
else { $("askText").textContent = st.q!.q; render(false); $("pause").textContent = "▶ Play tour"; }
