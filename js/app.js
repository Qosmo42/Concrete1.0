import { CAREERS, CAREER_BY_ID, FAMILIES, STREAMS, SOURCES, DATA_STATUS, RIASEC, RIASEC_NAMES, STEPS } from "./data.js";
import { buildGraph, bestPath, reachableCareers } from "./graph.js";
import { QUIZ, recommend, scoreCareer, planB, interestVector, studentVector, studentStreams, WEIGHTS, FACTOR_LABELS, fmt } from "./recommend.js";
import { galaxyFrom } from "./galaxy.js";
import { GALAXY_DATA } from "./galaxy-data.js";
import { salaryCurve, paybackYears } from "./salary.js";
import { t, LANGS, getLang, setLang } from "./i18n.js";
import { tune, ratingsStore } from "./feedback.js";

const CLUSTER_COLORS = ["#ffb020", "#7c6cff", "#2bd4c0", "#ff5d73", "#5fb8ff", "#9ee35b", "#ff8ad8", "#f0883e", "#c9c9ff"];

const graph = buildGraph();
const app = document.getElementById("app");
document.getElementById("data-status").textContent = DATA_STATUS;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lakh = ([lo, hi]) => (hi === 0 ? "Free / paid stipend" : `₹${fmt(lo)}–${fmt(hi)} lakh`);
const lpa = ([lo, hi]) => `₹${fmt(lo)}–${fmt(hi)} LPA`;
const yrs = (y) => `${fmt(y)} yr${y === 1 ? "" : "s"}`;
const famColor = (c) => FAMILIES[c.family].color;
const FACTOR_COLORS = { interest: "#4b3fe0", budget: "#1f9d55", exams: "#ffb020", time: "#2bb3a3", govt: "#8e6bd8", location: "#e0569b" };

// ---------- profile (quiz answers) ----------
const store = {
  get() { try { return JSON.parse(localStorage.getItem("pathwise-profile")); } catch { return null; } },
  set(p) { try { localStorage.setItem("pathwise-profile", JSON.stringify(p)); } catch {} },
};
let profile = store.get();
const encode = (p) => btoa(unescape(encodeURIComponent(JSON.stringify(p)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (s) => { try { return JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))))); } catch { return null; } };

// ---------- router ----------
function route() {
  const [path, query] = (location.hash.slice(1) || "/").split("?");
  const parts = path.split("/").filter(Boolean);
  const params = new URLSearchParams(query || "");
  window.scrollTo(0, 0);
  if (parts[0] === "quiz") return renderQuiz();
  if (parts[0] === "results") {
    const shared = params.get("p") && decode(params.get("p"));
    if (shared) { profile = shared; store.set(profile); }
    return profile ? renderResults() : renderQuiz();
  }
  if (parts[0] === "career" && CAREER_BY_ID[parts[1]]) return renderCareer(parts[1]);
  if (parts[0] === "compare") return renderCompare(parts[1], parts[2]);
  if (parts[0] === "browse") return renderBrowse();
  if (parts[0] === "galaxy") return renderGalaxy();
  if (parts[0] === "describe") return renderDescribe();
  if (parts[0] === "report") return renderReport();
  renderHome();
}
window.addEventListener("hashchange", route);

// ---------- language ----------
function applyLang() {
  document.querySelectorAll("[data-t]").forEach((el) => (el.textContent = t(el.dataset.t)));
  document.getElementById("langs").innerHTML = Object.entries(LANGS).map(([k, label]) => `<button data-l="${k}" class="${getLang() === k ? "on" : ""}" aria-pressed="${getLang() === k}">${label}</button>`).join("");
  document.querySelectorAll("#langs button").forEach((b) => b.onclick = () => { setLang(b.dataset.l); applyLang(); route(); });
}
applyLang();

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 2200);
}

// ---------- home ----------
function heroMap() {
  const lines = [
    { c: "#ffb020", d: "M40 150 C 120 150, 140 60, 230 60 L 330 60", end: [330, 60], label: "Software Engineer" },
    { c: "#e5484d", d: "M40 150 C 120 150, 150 120, 230 120 L 330 120", end: [330, 120], label: "Doctor" },
    { c: "#8be0d4", d: "M40 150 C 120 150, 150 180, 230 180 L 330 180", end: [330, 180], label: "Designer" },
    { c: "#c5b8ff", d: "M40 150 C 120 150, 140 240, 230 240 L 330 240", end: [330, 240], label: "IAS Officer" },
  ];
  return `<svg class="hero-map" viewBox="0 0 440 290" role="img" aria-label="Career paths branching from Class 12">
    ${lines.map((l, i) => `<path d="${l.d}" fill="none" stroke="${l.c}" stroke-width="7" stroke-linecap="round" stroke-dasharray="400" stroke-dashoffset="400"><animate attributeName="stroke-dashoffset" to="0" dur="1.2s" begin="${i * 0.2}s" fill="freeze"/></path>
      <circle cx="230" cy="${l.end[1]}" r="7" fill="#1b1747" stroke="${l.c}" stroke-width="4"/>
      <circle cx="${l.end[0]}" cy="${l.end[1]}" r="10" fill="${l.c}"/>
      <text x="${l.end[0] - 4}" y="${l.end[1] - 16}" fill="#fff" font-family="Inter" font-size="13" font-weight="600" text-anchor="middle">${l.label}</text>`).join("")}
    <circle cx="40" cy="150" r="14" fill="#fff"/><text x="40" y="186" fill="#d9d6ff" font-family="Inter" font-size="13" text-anchor="middle">Class 12</text>
  </svg>`;
}

function renderHome() {
  const exams = new Set(Object.values(STEPS).map((s) => s.exam).filter(Boolean));
  app.innerHTML = `
    <section class="hero">
      <div>
        <h1>${t("hero_title")}</h1>
        <p>${t("hero_sub", { n: CAREERS.length })}</p>
        <div class="actions">
          <a class="btn" href="#/quiz">${t("cta_quiz")}</a>
          <a class="btn btn-ghost" href="#/describe">${t("cta_describe")}</a>
          <a class="btn btn-ghost" href="#/galaxy">🌌 ${t("nav_galaxy")}</a>
        </div>
      </div>
      ${heroMap()}
    </section>
    <div class="stats">
      <div class="stat"><b>${CAREERS.length}</b><span>${t("stat_careers")}</span></div>
      <div class="stat"><b>${Object.keys(STEPS).length}</b><span>${t("stat_steps")}</span></div>
      <div class="stat"><b>${exams.size}</b><span>${t("stat_exams")}</span></div>
      <div class="stat"><b>₹0</b><span>${t("stat_free")}</span></div>
    </div>
    <h2 class="section-title">${t("how")}</h2>
    <div class="steps-how">
      <div><b>${t("how1_t")}</b><p>${t("how1")}</p></div>
      <div><b>${t("how2_t")}</b><p>${t("how2")}</p></div>
      <div><b>${t("how3_t")}</b><p>${t("how3")}</p></div>
    </div>`;
}

// ---------- quiz ----------
const Q_EXTRA = [
  { key: "budget", prefix: "b", opts: [["low", "💰"], ["mid", "💰💰"], ["high", "💰💰💰"], ["any", "🏦"]] },
  { key: "years", prefix: "y", opts: [["short", "⏱️"], ["medium", "📅"], ["long", "🎓"]] },
  { key: "govt", prefix: "g", opts: [["yes", "🏛️"], ["any", "🤷"], ["private", "🏢"]] },
  { key: "location", prefix: "l", opts: [["punjab", "🏡"], ["india", "🇮🇳"], ["abroad", "🌍"]] },
  { key: "exams", prefix: "e", opts: [["yes", "💪"], ["some", "🙂"], ["avoid", "😅"]] },
];

let draft = null;
function quizSteps() {
  const s = [{ type: "stage" }];
  if (draft.stage !== "10") s.push({ type: "stream" });
  QUIZ.interests.forEach((_, i) => s.push({ type: "interest", i }));
  Q_EXTRA.forEach((q) => s.push({ type: "extra", q }));
  return s;
}

function renderQuiz(step = 0) {
  if (step === 0 && !draft) draft = { interests: [] };
  const steps = quizSteps();
  const cur = steps[step];
  const pct = Math.round((step / steps.length) * 100);
  const choice = (val, label, icon, selected, sub = "") =>
    `<button class="choice ${selected ? "selected" : ""}" data-v="${esc(val)}"><span class="ico">${icon}</span><span>${esc(label)}${sub ? `<br><small>${esc(sub)}</small>` : ""}</span></button>`;
  let body = "";
  if (cur.type === "stage") {
    body = `<span class="kicker">${t("step1")}</span><h2>${t("q_stage")}</h2><div class="choices">
      ${choice("10", t("stage10"), "📘", draft.stage === "10", t("stage10_sub"))}
      ${choice("11", t("stage11"), "📗", draft.stage === "11")}
      ${choice("12", t("stage12"), "🎓", draft.stage === "12")}</div>`;
  } else if (cur.type === "stream") {
    body = `<span class="kicker">${t("your_stream")}</span><h2>${t("q_stream")}</h2><div class="choices">
      ${Object.entries(STREAMS).map(([k, v]) => choice(k, v, { PCM: "📐", PCB: "🧫", PCMB: "🔭", COM: "📒", ARTS: "📚" }[k], draft.stream === k)).join("")}</div>`;
  } else if (cur.type === "interest") {
    const it = QUIZ.interests[cur.i];
    body = `<span class="kicker">${t("interests_k", { i: cur.i + 1, n: QUIZ.interests.length })}</span>
      <span class="big-icon">${it.icon}</span><h2>${esc(t("q_enjoy", { x: t(`i${cur.i}`) }))}</h2>
      <div class="choices row">
        ${choice("1", t("yes"), "😍", draft.interests[cur.i] === 1)}
        ${choice("0.5", t("maybe"), "🤔", draft.interests[cur.i] === 0.5)}
        ${choice("0", t("no"), "🙅", draft.interests[cur.i] === 0)}</div>`;
  } else {
    const q = cur.q;
    body = `<span class="kicker">${t(`k_${q.key}`)}</span><h2>${esc(t(`q_${q.key}`))}</h2><div class="choices">
      ${q.opts.map(([v, i]) => choice(v, t(`${q.prefix}_${v}`), i, draft[q.key] === v)).join("")}</div>`;
  }
  app.innerHTML = `<section class="quiz">
    <div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div style="width:${pct}%"></div></div>
    ${body}
    <div class="quiz-nav">
      <button class="linkbtn" id="back">${step === 0 ? "" : t("back")}</button>
      <span class="linkbtn" aria-hidden="true">${step + 1} / ${steps.length}</span>
    </div></section>`;
  app.querySelector("#back").onclick = () => step > 0 && renderQuiz(step - 1);
  app.querySelectorAll(".choice").forEach((b) => b.onclick = () => {
    const v = b.dataset.v;
    if (cur.type === "stage") { draft.stage = v; if (v === "10") delete draft.stream; }
    else if (cur.type === "stream") draft.stream = v;
    else if (cur.type === "interest") draft.interests[cur.i] = Number(v);
    else draft[cur.q.key] = v;
    b.classList.add("selected");
    const next = step + 1;
    setTimeout(() => {
      if (next < quizSteps().length) renderQuiz(next);
      else { profile = draft; draft = null; aiSummary = null; store.set(profile); ratingsStore.set([]); location.hash = "#/results"; }
    }, 160);
  });
}

// ---------- results ----------
function breakdownBar(r) {
  return `<div class="breakdown" title="Why this score">${r.breakdown.map((b) => `<div style="width:${(b.points * 100).toFixed(1)}%;background:${FACTOR_COLORS[b.key]}" title="${b.label}: ${Math.round(b.fit * 100)}%"></div>`).join("")}</div>`;
}
const legend = () => `<div class="legend">${Object.keys(WEIGHTS).map((k) => `<span><i style="background:${FACTOR_COLORS[k]}"></i>${FACTOR_LABELS[k]}</span>`).join("")}</div>`;

function careerCard(c, extra = "") {
  return `<a class="card" href="#/career/${c.id}" style="--fam:${famColor(c)}">
    <div class="head"><span class="emoji">${c.icon}</span><div><h3>${esc(c.name)}</h3><span class="fam">${FAMILIES[c.family].name}</span></div>${extra}</div>`;
}

// What-if controls: change one answer and watch the ranking reshuffle live (arrows show what moved).
const WHAT_IF = [
  ["budget", "wi_budget", [["low", "< ₹2L"], ["mid", "₹2–5L"], ["high", "₹5–15L"], ["any", "Any"]]],
  ["years", "wi_years", [["short", "3–4 yrs"], ["medium", "5–6 yrs"], ["long", "7+ yrs"]]],
  ["exams", "wi_exams", [["yes", "💪"], ["some", "🙂"], ["avoid", "😅"]]],
  ["govt", "wi_govt", [["yes", "🏛️"], ["any", "🤷"], ["private", "🏢"]]],
];
let lastRanks = null;

function renderResults() {
  const ratings = ratingsStore.get();
  const tuned = tune(graph, profile, ratings); // learns from 👍 / 👎 (feedback.js)
  const recs = recommend(graph, tuned, 9);
  const vec = studentVector(tuned);
  const rated = Object.fromEntries(ratings.map((r) => [r.id, r.like]));
  const who = profile.stage === "10" ? "Class 10 · any stream" : STREAMS[profile.stream] || "";
  const move = (id, i) => {
    if (!lastRanks) return "";
    const was = lastRanks.indexOf(id);
    if (was === -1) return `<span class="move up" title="New in your top 9">new</span>`;
    return was > i ? `<span class="move up" title="Up ${was - i}">▲${was - i}</span>` : was < i ? `<span class="move down" title="Down ${i - was}">▼${i - was}</span>` : "";
  };
  app.innerHTML = `
    <div class="results-head">
      <div><h1>${t("res_title")}</h1><p>${esc(who)} · ${t("res_ranked")}</p>${aiSummary ? `<p class="ai-summary">✨ ${esc(aiSummary)}</p>` : ""}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn btn-ghost btn-small" href="#/galaxy">${t("res_galaxy")}</a><a class="btn btn-ghost btn-small" href="#/report">${t("res_report")}</a><button class="btn btn-ghost btn-small" id="card">${t("res_image")}</button><button class="btn btn-ghost btn-small" id="retake">${t("res_retake")}</button><button class="btn btn-small" id="share">${t("res_share")}</button></div>
    </div>
    <div class="panel whatif"><b>${t("whatif")}</b> <span class="sub">${t("whatif_sub")}</span>
      <div class="whatif-row">${WHAT_IF.map(([key, label, opts]) => `<div><span class="sub">${t(label)}</span><div class="toggle" data-k="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${(profile[key] || (key === "govt" ? "any" : "")) === v ? "on" : ""}">${["exams", "govt"].includes(key) ? `${l} ${esc(t(`${key === "exams" ? "e" : "g"}_${v}`))}` : l}</button>`).join("")}</div></div>`).join("")}</div>
      <p class="sub rate-note">${ratings.length ? `🧠 ${t("rate_tuned", { n: ratings.length })} <button class="linkbtn" id="unrate">${t("rate_reset")}</button>` : t("rate_hint")}</p>
    </div>
    <div class="profile-card"><b>${t("profile_t")}</b>
      <div class="riasec-bars">${RIASEC.map((t, i) => `<div><div class="bar"><div style="height:${Math.max(6, vec[i] * 100)}%"></div></div><span>${RIASEC_NAMES[t]}</span></div>`).join("")}</div>
    </div>
    <div class="grid">${recs.map((r, i) => `${careerCard(r.career, `<div class="match">${Math.round(r.score * 100)}%<small>${t("match")} ${move(r.career.id, i)}</small></div>`)}
      <div class="chips"><span class="chip">⏱ ${yrs(r.path.years)}</span><span class="chip">💰 ${lakh(r.path.cost)}</span><span class="chip">📈 ${lpa(r.career.start)}</span>${r.path.exams.map((e) => `<span class="chip exam">${esc(e)}</span>`).join("")}</div>
      ${breakdownBar(r)}
      <ul class="reasons">${r.reasons.slice(0, 2).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <div class="rate"><button data-id="${r.career.id}" data-like="1" class="${rated[r.career.id] === true ? "on" : ""}" aria-label="More like this">👍</button><button data-id="${r.career.id}" data-like="0" class="${rated[r.career.id] === false ? "on" : ""}" aria-label="Less like this">👎</button></div></a>`).join("")}
    </div>
    ${legend()}`;
  lastRanks = null;
  const rerender = () => { lastRanks = recs.map((r) => r.career.id); const y = scrollY; renderResults(); scrollTo(0, y); };
  app.querySelectorAll(".rate button").forEach((b) => b.onclick = (e) => {
    e.preventDefault(); e.stopPropagation();
    const like = b.dataset.like === "1";
    const rest = ratingsStore.get().filter((r) => r.id !== b.dataset.id);
    ratingsStore.set(rated[b.dataset.id] === like ? rest : [...rest, { id: b.dataset.id, like }]);
    rerender();
  });
  app.querySelector("#unrate")?.addEventListener("click", () => { ratingsStore.set([]); rerender(); });
  app.querySelectorAll(".whatif .toggle button").forEach((b) => b.onclick = () => {
    lastRanks = recs.map((r) => r.career.id);
    profile = { ...profile, [b.parentElement.dataset.k]: b.dataset.v };
    store.set(profile);
    const y = scrollY;
    renderResults();
    scrollTo(0, y);
  });
  app.querySelector("#retake").onclick = () => { draft = null; ratingsStore.set([]); location.hash = "#/quiz"; };
  app.querySelector("#card").onclick = () => shareCard(recs.slice(0, 3));
  app.querySelector("#share").onclick = async () => {
    const url = `${location.origin}${location.pathname}#/results?p=${encode(profile)}`;
    try {
      if (navigator.share) await navigator.share({ title: "My Pathwise results", url });
      else { await navigator.clipboard.writeText(url); toast("Link copied: send it to your parents!"); }
    } catch { /* user cancelled share */ }
  };
}

// ---------- share as image (for WhatsApp / Instagram stories) ----------
async function shareCard(top) {
  const W = 1080, H = 1350, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  await document.fonts?.ready;
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#1b1747"); bg.addColorStop(1, "#3a2ea8");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const font = (w, px, fam = "Sora") => `${w} ${px}px ${fam}, Inter, system-ui, sans-serif`;
  g.fillStyle = "#fff"; g.font = font(700, 44); g.fillText("🧭 Pathwise", 80, 120);
  g.font = font(800, 76); g.fillText("My top 3 career paths", 80, 250);
  g.fillStyle = "#c9c4ff"; g.font = font(400, 34, "Inter");
  g.fillText(aiSummary ? "From what I wrote about myself" : "From my interests, budget and goals", 80, 310);
  top.forEach((r, i) => {
    const y = 380 + i * 270;
    g.fillStyle = "rgba(255,255,255,0.09)"; g.beginPath(); g.roundRect(70, y, W - 140, 240, 32); g.fill();
    g.fillStyle = CLUSTER_COLORS[i]; g.beginPath(); g.roundRect(70, y, 14, 240, 7); g.fill();
    g.font = font(400, 76, "system-ui"); g.fillStyle = "#fff"; g.fillText(r.career.icon, 110, y + 110);
    g.font = font(700, 46); g.fillText(r.career.name.length > 26 ? r.career.name.slice(0, 25) + "…" : r.career.name, 210, y + 92);
    g.fillStyle = "#ffb020"; g.font = font(800, 54); g.textAlign = "right"; g.fillText(`${Math.round(r.score * 100)}%`, W - 110, y + 92); g.textAlign = "left";
    g.fillStyle = "#d9d6ff"; g.font = font(400, 32, "Inter");
    g.fillText(`⏱ ${yrs(r.path.years)}   💰 ${lakh(r.path.cost)}`, 210, y + 150);
    g.fillText(`📈 Starts ${lpa(r.career.start)}${r.path.exams.length ? `   📝 ${r.path.exams.join(", ")}` : ""}`.slice(0, 60), 210, y + 200);
  });
  g.fillStyle = "#fff"; g.font = font(600, 34, "Inter"); g.fillText("Find yours free → " + location.host, 80, H - 70);
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  const file = new File([blob], "my-pathwise-paths.png", { type: "image/png" });
  try {
    if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: "My Pathwise paths" });
  } catch { return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast("Image saved: share it on WhatsApp!");
}

// ---------- one-page report for parents (print or save as PDF) ----------
function renderReport() {
  if (!profile) { location.hash = "#/quiz"; return; }
  const recs = recommend(graph, profile, 5);
  const vec = interestVector(profile.interests);
  const tops = RIASEC.map((t, i) => [RIASEC_NAMES[t], vec[i]]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n.toLowerCase());
  const pref = [
    profile.stage === "10" ? "In Class 10, choosing a stream" : `Stream: ${STREAMS[profile.stream] || "not given"}`,
    profile.budget && `Budget: ${{ low: "under ₹2 lakh", mid: "₹2–5 lakh", high: "₹5–15 lakh", any: "flexible / loan is fine" }[profile.budget]}`,
    profile.years && `Years of study: ${{ short: "3–4", medium: "5–6", long: "7 or more" }[profile.years]}`,
    profile.exams && `Entrance exams: ${{ yes: "ready for tough ones", some: "some are okay", avoid: "would rather avoid" }[profile.exams]}`,
    profile.govt && `Job type: ${{ yes: "government matters a lot", any: "no preference", private: "prefers private" }[profile.govt]}`,
  ].filter(Boolean);
  const today = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  app.innerHTML = `<article class="report">
    <div class="report-actions"><a class="back" href="#/results">← Back to results</a><button class="btn btn-small" id="print">🖨️ Print / Save as PDF</button></div>
    <header><h1>🧭 Pathwise career report</h1><p class="sub">Prepared ${today} · pathwise-puce.vercel.app</p></header>
    <section><h2>About the student</h2><p>Strongest interests: <b>${tops.join(" and ")}</b>.</p><ul>${pref.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${aiSummary ? `<p class="sub">${esc(aiSummary)}</p>` : ""}</section>
    <section><h2>Top ${recs.length} matching careers</h2>
      <div class="table-wrap"><table class="ctable"><thead><tr><th>Career</th><th>Match</th><th>Cheapest route</th><th>Years</th><th>Total cost</th><th>Starting pay</th><th>Exams</th></tr></thead>
      <tbody>${recs.map((r) => `<tr><td><b>${r.career.icon} ${esc(r.career.name)}</b></td><td>${Math.round(r.score * 100)}%</td><td>${r.path.steps.map((s) => esc(s.name)).join(" → ")}</td><td>${fmt(r.path.years)}</td><td>${lakh(r.path.cost)}</td><td>${lpa(r.career.start)}</td><td>${r.path.exams.length ? r.path.exams.map(esc).join(", ") : "None"}</td></tr>`).join("")}</tbody></table></div>
    </section>
    <section><h2>Plan B for the top choices</h2>${recs.slice(0, 3).map((r) => {
      const ex = r.path.exams[0];
      if (!ex) return `<p><b>${esc(r.career.name)}</b>: no make-or-break entrance exam on this route.</p>`;
      const alts = planB(graph, profile, r.career.id, ex, 3);
      return `<p><b>${esc(r.career.name)}</b>, if ${esc(ex)} doesn't work out: ${alts.map((a) => `${esc(a.career.name)} (${yrs(a.path.years)}, ${lakh(a.path.cost)})`).join("; ") || "talk to a counsellor"}.</p>`;
    }).join("")}</section>
    <section><h2>Good questions to discuss together</h2><ul>
      <li>Which of these would you enjoy on an ordinary weekday, not just on a good day?</li>
      <li>Can we manage the cost, and are there government colleges, scholarships or education loans for it?</li>
      <li>If the entrance exam doesn't go well, which Plan B are we comfortable with?</li>
      <li>Who could we talk to who already does this job?</li></ul></section>
    <p class="sub">Fees and salaries are ranges from public sources (checked December 2026). Always confirm fees, eligibility and dates on the official website before applying. Pathwise is a guide, not a replacement for a counsellor.</p>
  </article>`;
  app.querySelector("#print").onclick = () => print();
}

// ---------- career detail ----------
let detailMetric = "cost";
let detailStream = null;
let planBExam = null;

function renderCareer(id) {
  const c = CAREER_BY_ID[id];
  const eligibleStreams = Object.keys(STREAMS).filter((s) => bestPath(graph, [s], id));
  const mine = profile?.stage !== "10" && profile?.stream;
  if (!detailStream || !eligibleStreams.includes(detailStream)) detailStream = mine && eligibleStreams.includes(mine) ? mine : null;
  const streams = detailStream ? [detailStream] : eligibleStreams;
  const path = bestPath(graph, streams, id, detailMetric);
  const other = bestPath(graph, streams, id, detailMetric === "cost" ? "years" : "cost");
  const exams = [...new Set(path.exams)];
  if (!exams.includes(planBExam)) planBExam = exams[0] || null;
  const scored = profile ? scoreCareer(graph, c, profile) : null;
  const firstStep = path.steps[0];
  const opens = reachableCareers(graph, `step:${firstStep.id}`);
  const fam = famColor(c);

  app.innerHTML = `
    <a class="back" href="${profile ? "#/results" : "#/browse"}">← Back</a>
    <div class="detail-head" style="--fam:${fam}"><span class="emoji">${c.icon}</span>
      <div><h1>${esc(c.name)}</h1><p>${FAMILIES[c.family].name} · ${c.govt === true ? "Government" : c.govt === "mixed" ? "Government or private" : "Mostly private sector"}</p></div>
      ${scored?.eligible ? `<div class="match">${Math.round(scored.score * 100)}%<small>your match</small></div>` : ""}
    </div>

    <div class="panel"><h2>A day in this job</h2><p style="margin:0">${esc(c.day)}</p></div>

    <div class="panel" style="--fam:${fam}">
      <h2>Your route</h2>
      <p class="sub">Pathwise searches every route in the career graph (Dijkstra's algorithm) and shows the best one.</p>
      <div class="controls">
        <div class="toggle" id="metric"><button data-m="cost" class="${detailMetric === "cost" ? "on" : ""}">Cheapest</button><button data-m="years" class="${detailMetric === "years" ? "on" : ""}">Fastest</button></div>
        <div class="toggle" id="streams"><button data-s="" class="${!detailStream ? "on" : ""}">Best stream</button>${eligibleStreams.map((s) => `<button data-s="${s}" class="${detailStream === s ? "on" : ""}">${s === "ARTS" ? "Arts" : s === "COM" ? "Commerce" : s}</button>`).join("")}</div>
      </div>
      <div class="metro">
        <div class="station"><b>Class 12 · ${esc(STREAMS[path.stream])}</b><span class="meta">Start here</span></div>
        ${path.steps.map((s, i) => `<div class="station" style="animation-delay:${(i + 1) * 0.08}s"><b>${esc(s.name)}</b><span class="meta">${yrs(s.years)} · ${lakh(s.cost)}${s.exam ? ` · <span class="chip exam">${esc(s.exam)}</span>` : ""}</span></div>`).join("")}
        <div class="station end" style="animation-delay:${(path.steps.length + 1) * 0.08}s"><b>${c.icon} ${esc(c.name)}</b><span class="meta">Starting salary ${lpa(c.start)}</span></div>
      </div>
      <div class="totals"><span>Total time <b>${yrs(path.years)}</b></span><span>Total cost <b>${lakh(path.cost)}</b></span><span>Exams <b>${exams.length ? exams.map(esc).join(", ") : "None required"}</b></span></div>
      ${other && other.ids.join() !== path.ids.join() ? `<p class="sub" style="margin:12px 0 0">The ${detailMetric === "cost" ? "fastest" : "cheapest"} route is different: ${other.steps.map((s) => esc(s.name)).join(" → ")} (${yrs(other.years)}, ${lakh(other.cost)}).</p>` : ""}
    </div>

    <div class="panel">
      <h2>Money</h2>
      <div class="facts" style="margin-bottom:16px">
        <div class="fact"><span>Course cost</span><b>${lakh(path.cost)}</b></div>
        <div class="fact"><span>Starting salary</span><b>${lpa(c.start)}</b></div>
        <div class="fact"><span>Competition</span><b class="dots">${"●".repeat(c.competition)}${"○".repeat(5 - c.competition)}</b></div>
      </div>
      ${salaryChart(c)}
      <p class="sub" style="margin:12px 0 0">${path.cost[1] > 0 ? `On the middle estimate, about <b>${paybackYears(c, path.cost) ?? "10+"} year${paybackYears(c, path.cost) === 1 ? "" : "s"}</b> of full salary would equal the course cost.` : "This route pays you during training."} Years 6–10 are a projection where growth slows to half its early rate.</p>
    </div>

    ${scored?.eligible ? `<div class="panel"><h2>Why this score?</h2><p class="sub">Each factor's share of your ${Math.round(scored.score * 100)}% match.</p>
      ${scored.breakdown.map((b) => `<div class="salary-row" style="margin-bottom:8px"><span>${b.label}</span><div class="salary-track"><div class="salary-fill" style="left:0;width:${Math.max(b.fit * 100, 4)}%;min-width:0;background:${FACTOR_COLORS[b.key]}">${Math.round(b.fit * 100)}%</div></div></div>`).join("")}
      <p class="sub" style="margin:8px 0 0">Weights: ${Object.entries(WEIGHTS).map(([k, w]) => `${FACTOR_LABELS[k]} ${Math.round(w * 100)}%`).join(" · ")}</p></div>` : ""}

    <div class="panel">
      <h2>Plan B</h2>
      ${exams.length ? `<p class="sub">If an exam doesn't work out, Pathwise searches the graph again without it (breadth-first search) and ranks what's still open by similarity.</p>
        <div class="toggle" id="planb">${exams.map((e) => `<button data-e="${esc(e)}" class="${planBExam === e ? "on" : ""}">If ${esc(e)} doesn't work out</button>`).join("")}</div>
        <div class="planb-alts">${planB(graph, { ...(profile || {}), stage: detailStream ? "11" : "10", stream: detailStream }, id, planBExam).map((a) => `
          <a class="alt" href="#/career/${a.career.id}" style="--fam:${famColor(a.career)}"><span class="e">${a.career.icon}</span><span><b>${esc(a.career.name)}</b><small>${Math.round(a.similarity * 100)}% similar · ${yrs(a.path.years)} · ${lakh(a.path.cost)}</small></span></a>`).join("")}</div>`
        : `<p class="sub" style="margin:0">This route has no make-or-break entrance exam, so your main risk is low. Similar careers are in the same family on the browse page.</p>`}
    </div>

    <div class="panel">
      <h2>Keeps doors open</h2>
      <p class="sub">After <b>${esc(firstStep.name)}</b>, you can still reach <b>${opens.length}</b> career${opens.length === 1 ? "" : "s"} on the map:</p>
      <div class="chips">${opens.map((oid) => `<a class="chip" style="text-decoration:none" href="#/career/${oid}">${CAREER_BY_ID[oid].icon} ${esc(CAREER_BY_ID[oid].name)}</a>`).join("")}</div>
    </div>

    <div class="controls"><a class="btn" href="#/compare/${id}">Compare with another career</a></div>
    <p class="sources">Sources: ${c.src.map((s) => `<a href="${SOURCES[s].url}" target="_blank" rel="noopener">${esc(SOURCES[s].name)}</a>`).join(" · ")}</p>`;

  app.querySelectorAll("#metric button").forEach((b) => b.onclick = () => { detailMetric = b.dataset.m; renderCareer(id); });
  app.querySelectorAll("#streams button").forEach((b) => b.onclick = () => { detailStream = b.dataset.s || null; renderCareer(id); });
  app.querySelectorAll("#planb button").forEach((b) => b.onclick = () => { planBExam = b.dataset.e; renderCareer(id); });
}

// ---------- AI ----------
// Two engines, same buttons:
//   • "cloud": Claude via /api/ask, used only when the server says it's available (needs a paid key + credit).
//   • "local": free and on-device — keyword rules + a small embedding model in the browser (understand.js,
//     answer.js, local-ai.js). Used whenever the cloud isn't available, and as a fallback if a cloud call fails.
let cloud = false;
async function checkAI() {
  try {
    const r = await fetch("/api/ask");
    if (r.ok) cloud = (await r.json()).available === true;
  } catch {}
}
async function askCloud(payload) {
  if (!cloud) return null;
  try {
    const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await r.json().catch(() => ({}));
    if (r.ok && !data.refused) return data;
    if (r.status >= 500) cloud = false; // out of credit / not configured: stay local for this visit
  } catch {}
  return null; // any problem → the free local engine answers instead
}
let aiSummary = null;

// Don't download 23 MB on data-saver or very slow connections; quick (keyword) mode is used there.
const lowData = () => { const c = navigator.connection; return Boolean(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ""))); };

// Load the on-device model, but never make the student wait more than `ms` for it.
async function modelWithin(ms, onProgress) {
  const { loadModel } = await import("./local-ai.js");
  const load = loadModel(onProgress).then(() => true).catch(() => false);
  return Promise.race([load, new Promise((r) => setTimeout(() => r(false), ms))]);
}

// ---------- AI: describe yourself ----------
function renderDescribe() {
  app.innerHTML = `<section class="quiz">
    <span class="kicker">${t("d_kicker")}</span>
    <h2>${t("d_title")}</h2>
    <p class="sub">${t("d_sub")}</p>
    <textarea id="about" maxlength="600" rows="6" placeholder="e.g. Main PCB mein hoon, biology aur logon ki help karna pasand hai, par NEET se dar lagta hai. Budget around 5 lakh."></textarea>
    <div class="quiz-nav"><span class="sub" id="count">0 / 600</span><button class="btn" id="go">${t("d_go")}</button></div>
    <p class="sub" id="msg" role="status"></p>
    <p class="sub" id="model-status" aria-live="polite"></p>
    <p class="sub">${cloud ? "Claude turns your words into a profile." : "A small language model runs <b>on your own device</b> (downloaded once, about 23 MB): what you write never leaves your phone."} Pathwise's own recommender then ranks the careers, so every match still shows why.</p>
  </section>`;
  const box = app.querySelector("#about");
  box.oninput = () => (app.querySelector("#count").textContent = `${box.value.length} / 600`);
  // Start fetching the on-device model now, while the student is still typing (it's ~23 MB the first time).
  if (!cloud && !lowData()) {
    const status = app.querySelector("#model-status");
    import("./local-ai.js").then((ai) => {
      if (ai.modelReady()) return;
      status.textContent = "⏳ Getting the free on-device AI ready while you type…";
      return ai.loadModel((p) => { if (status.isConnected) status.textContent = `⏳ Getting the free on-device AI ready while you type… ${Math.round(p * 100)}%`; })
        .then(() => { if (status.isConnected) status.textContent = "✅ On-device AI ready."; })
        .catch(() => { if (status.isConnected) status.textContent = ""; });
    }).catch(() => {});
  }
  app.querySelector("#go").onclick = async () => {
    const text = box.value.trim();
    const msg = app.querySelector("#msg");
    if (text.length < 15) { msg.textContent = "Write a little more about yourself (at least a sentence)."; return; }
    const btn = app.querySelector("#go");
    btn.disabled = true; btn.textContent = "…";
    const res = await askCloud({ mode: "profile", text });
    if (res?.profile) { profile = res.profile; aiSummary = res.summary; }
    else {
      const { understand, positiveClauses } = await import("./understand.js");
      let semantic = null;
      const ok = !lowData() && (await modelWithin(25000, (p) => (msg.textContent = `Getting the free on-device model ready (one time only)… ${Math.round(p * 100)}%`)));
      if (ok) {
        msg.textContent = "Reading what you wrote…";
        try { semantic = await (await import("./local-ai.js")).interestSimilarity(positiveClauses(text)); } catch {}
      }
      const u = understand(text, semantic);
      profile = u.profile; aiSummary = u.summary + (semantic ? "" : " (quick mode: keywords only)");
    }
    store.set(profile);
    ratingsStore.set([]);
    location.hash = "#/results";
  };
}

// ---------- AI: Ask Pathwise chat ----------
const chat = { open: false, history: [], last: [] };
function linkCareers(text) {
  let html = esc(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
  for (const c of [...CAREERS].sort((a, b) => b.name.length - a.name.length)) {
    const name = esc(c.name);
    if (html.includes(name)) html = html.split(name).join(`<a href="#/career/${c.id}">${name}</a>`);
  }
  return html;
}
function contextCareers() {
  const [path] = (location.hash.slice(1) || "/").split("?");
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "career") return [parts[1]];
  if (parts[0] === "compare") return parts.slice(1, 3);
  if (parts[0] === "results" && profile) return recommend(graph, profile, 3).map((r) => r.career.id);
  return [];
}
async function localAnswer(text) {
  const { answer } = await import("./answer.js");
  let semanticIds = [];
  try { const ai = await import("./local-ai.js"); if (ai.modelReady()) semanticIds = await ai.similarCareers(text); } catch {}
  // Follow-ups ("and the salary?") stay on the career we were just talking about.
  const res = answer(graph, text, { contextIds: [...chat.last, ...contextCareers()], profile, semanticIds });
  if (res.careers.length) chat.last = res.careers.slice(0, 1);
  return res.text;
}
function renderChat() {
  let el = document.getElementById("chat");
  if (!el) { el = document.createElement("div"); el.id = "chat"; document.body.append(el); }
  if (!chat.open) {
    el.innerHTML = `<button class="chat-fab" aria-label="Ask Pathwise a question">💬 Ask Pathwise</button>`;
    el.querySelector("button").onclick = () => { chat.open = true; renderChat(); };
    return;
  }
  el.innerHTML = `<section class="chat-panel" role="dialog" aria-label="Ask Pathwise">
    <header><b>💬 Ask Pathwise</b><button class="linkbtn" aria-label="Close chat">✕</button></header>
    <div class="chat-log" id="log">${chat.history.length ? chat.history.map((m) => `<div class="msg ${m.role}">${m.role === "assistant" ? linkCareers(m.text) : esc(m.text)}</div>`).join("") : `<div class="msg assistant">Ask about any of the ${CAREERS.length} careers: fees, exams, years, salary or Plan B. Answers come only from Pathwise's checked data${cloud ? "" : ", worked out right here on your device (free, no data sent)"}.</div>`}</div>
    <form id="chatform"><input id="q" maxlength="600" autocomplete="off" placeholder="e.g. NEET ke bina doctor jaisa kya kar sakte hain?" aria-label="Your question"/><button class="btn btn-small">Send</button></form>
  </section>`;
  const log = el.querySelector("#log"); log.scrollTop = log.scrollHeight;
  el.querySelector("header button").onclick = () => { chat.open = false; renderChat(); };
  el.querySelector("#q").focus();
  el.querySelector("#chatform").onsubmit = async (e) => {
    e.preventDefault();
    const text = el.querySelector("#q").value.trim();
    if (!text) return;
    const history = chat.history.slice(-6);
    chat.history.push({ role: "user", text });
    chat.history.push({ role: "assistant", text: "…" });
    renderChat();
    const res = await askCloud({ mode: "chat", text, history, careerIds: contextCareers() });
    chat.history[chat.history.length - 1] = { role: "assistant", text: res?.answer || (await localAnswer(text)) };
    renderChat();
  };
}

// ---------- salary growth chart ----------
function salaryChart(c) {
  const pts = salaryCurve(c);
  const W = 640, H = 230, L = 44, R = 16, T = 14, B = 30;
  const max = Math.ceil(Math.max(...pts.map((p) => p.hi)) / 10) * 10;
  const x = (t) => L + (t / 10) * (W - L - R);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const band = [...pts.map((p) => `${x(p.year)},${y(p.hi)}`), ...pts.slice().reverse().map((p) => `${x(p.year)},${y(p.lo)}`)].join(" ");
  const line = (from, to) => pts.slice(from, to + 1).map((p, i) => `${i ? "L" : "M"}${x(p.year)},${y(p.mid)}`).join(" ");
  const ticks = [0, max / 2, max];
  return `<svg class="salary-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Salary growth from ${lpa(c.start)} at the start to about ${lpa([pts[10].lo, pts[10].hi])} after 10 years">
    ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="axis">₹${fmt(v)}L</text>`).join("")}
    ${[0, 2, 4, 6, 8, 10].map((t) => `<text x="${x(t)}" y="${H - 8}" text-anchor="middle" class="axis">${t === 0 ? "Start" : `Yr ${t}`}</text>`).join("")}
    <rect x="${x(5)}" y="${T}" width="${x(10) - x(5)}" height="${H - T - B}" class="proj"/>
    <polygon points="${band}" class="band"/>
    <path d="${line(0, 5)}" class="mid"/><path d="${line(5, 10)}" class="mid dashed"/>
    ${[0, 5, 10].map((t) => `<circle cx="${x(t)}" cy="${y(pts[t].mid)}" r="4.5" class="dot"/><text x="${x(t) + (t === 10 ? -6 : 6)}" y="${y(pts[t].mid) - 10}" text-anchor="${t === 10 ? "end" : "start"}" class="label">${lpa([pts[t].lo, pts[t].hi])}</text>`).join("")}
    <text x="${x(7.5)}" y="${T + 16}" text-anchor="middle" class="axis">projection</text>
  </svg>`;
}

// ---------- career galaxy ----------
let galaxy = null;
function renderGalaxy() {
  const gx = (galaxy ??= galaxyFrom(GALAXY_DATA)); // pre-computed by scripts/build-galaxy.js
  const W = 1000, H = 640, P = 70;
  // Scale each axis by its 5th–95th percentile (clamped) so a few outliers don't squash everyone else into the middle.
  const pct = (arr, q) => { const s = [...arr].sort((a, b) => a - b); return s[Math.round(q * (s.length - 1))]; };
  const axis = (vals, size, flip) => {
    const lo = pct(vals, 0.05), hi = pct(vals, 0.95);
    return (v) => { const t = Math.min(1.06, Math.max(-0.06, (v - lo) / (hi - lo || 1))); return P + (flip ? 1 - t : t) * (size - 2 * P); };
  };
  const sx = axis(gx.points.map((p) => p.x), W, false);
  const sy = axis(gx.points.map((p) => p.y), H, true);
  const you = profile?.interests ? gx.projectStudent(interestVector(profile.interests)) : null;
  const near = you ? gx.points.map((p) => ({ p, d: (p.x - you[0]) ** 2 + (p.y - you[1]) ** 2 })).sort((a, b) => a.d - b.d).slice(0, 3).map((n) => n.p) : [];
  const rand = (() => { let s = 3; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); })();
  const bgStars = Array.from({ length: 90 }, () => `<circle cx="${(rand() * W).toFixed(0)}" cy="${(rand() * H).toFixed(0)}" r="${(rand() * 1.3 + 0.3).toFixed(1)}" fill="#fff" opacity="${(rand() * 0.5 + 0.15).toFixed(2)}"/>`).join("");

  app.innerHTML = `
    <div class="results-head"><div><h1>🌌 Career Galaxy</h1>
      <p>All ${CAREERS.length} careers on one map. Similar careers sit close together; colours are the ${gx.k} career families the model found.</p></div>
      ${you ? "" : `<a class="btn btn-small" href="#/quiz">Take the quiz to see where you are</a>`}</div>
    <div class="galaxy-wrap">
      <svg class="galaxy" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of ${CAREERS.length} careers grouped into ${gx.k} families">
        <defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
        ${bgStars}
        ${you ? near.map((n) => `<line x1="${sx(you[0])}" y1="${sy(you[1])}" x2="${sx(n.x)}" y2="${sy(n.y)}" class="you-line"/>`).join("") : ""}
        ${gx.points.map((p, i) => {
          const c = CAREER_BY_ID[p.id];
          return `<g class="star" data-id="${p.id}" tabindex="0" role="link" aria-label="${esc(c.name)}" style="animation-delay:${(i * 0.015).toFixed(2)}s">
            <circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="9" fill="${CLUSTER_COLORS[p.cluster]}" filter="url(#glow)"/>
            <text x="${sx(p.x)}" y="${sy(p.y) + 26}" text-anchor="middle" class="star-label">${c.icon}</text></g>`;
        }).join("")}
        ${you ? `<g class="you"><circle cx="${sx(you[0])}" cy="${sy(you[1])}" r="14" class="you-pulse"/><circle cx="${sx(you[0])}" cy="${sy(you[1])}" r="8" fill="#fff"/><text x="${sx(you[0])}" y="${sy(you[1]) - 18}" text-anchor="middle" class="you-label">You</text></g>` : ""}
      </svg>
      <div class="galaxy-info" id="ginfo">${you ? `<b>Closest to you:</b> ${near.map((n) => `<a href="#/career/${n.id}">${CAREER_BY_ID[n.id].icon} ${esc(CAREER_BY_ID[n.id].name)}</a>`).join(" · ")}` : "Hover or tap a star to see the career."}</div>
    </div>
    <p class="sub" style="margin:0 0 6px">Career families (tap one to highlight it):</p>
    <div class="filters">${gx.clusters.map((c) => `<button data-c="${c.id}" style="--fam:${CLUSTER_COLORS[c.id]}"><span class="swatch" style="background:${CLUSTER_COLORS[c.id]}"></span>${esc(c.name)} · ${c.members.length}</button>`).join("")}</div>
    <div class="panel"><h2>How this map is made</h2>
      <p class="sub" style="margin:0">Each career becomes a list of ${gx.dims} numbers: its 6 interest scores, ${gx.vocabSize} word weights from its description and courses (TF-IDF), and 5 money-and-time numbers. <b>PCA</b> squeezes those onto two axes (keeping ${Math.round((gx.explained[0] + gx.explained[1]) * 100)}% of the variation), and <b>k-means</b> groups careers into families, with the number of families chosen by silhouette score (${gx.silhouette.toFixed(2)}). The axes have no fixed meaning: only distance matters.${you ? " Your star is placed from your quiz interests." : ""}</p></div>`;

  const info = app.querySelector("#ginfo");
  const show = (id) => {
    const c = CAREER_BY_ID[id];
    const cl = gx.clusters[gx.points.find((p) => p.id === id).cluster];
    info.innerHTML = `${c.icon} <b>${esc(c.name)}</b> · <span style="color:${CLUSTER_COLORS[cl.id]}">${esc(cl.name)}</span> · starts ${lpa(c.start)} · <a href="#/career/${id}">Open →</a>`;
  };
  app.querySelectorAll(".star").forEach((s) => {
    s.onmouseenter = s.onfocus = () => show(s.dataset.id);
    s.onclick = () => (matchMedia("(hover: hover)").matches ? (location.hash = `#/career/${s.dataset.id}`) : show(s.dataset.id));
    s.onkeydown = (e) => { if (e.key === "Enter") location.hash = `#/career/${s.dataset.id}`; };
  });
  app.querySelectorAll(".filters button").forEach((b) => b.onclick = () => {
    const on = !b.classList.contains("on");
    app.querySelectorAll(".filters button").forEach((x) => x.classList.remove("on"));
    b.classList.toggle("on", on);
    app.querySelectorAll(".star").forEach((s) => s.classList.toggle("dim", on && gx.points.find((p) => p.id === s.dataset.id).cluster !== Number(b.dataset.c)));
  });
}

// ---------- compare ----------
function renderCompare(a, b) {
  a = CAREER_BY_ID[a] ? a : "doctor";
  b = CAREER_BY_ID[b] ? b : CAREERS.find((c) => c.id !== a && c.family === CAREER_BY_ID[a].family)?.id || "software";
  const opts = (sel) => Object.entries(FAMILIES).map(([fk, f]) => `<optgroup label="${f.name}">${CAREERS.filter((c) => c.family === fk).map((c) => `<option value="${c.id}" ${c.id === sel ? "selected" : ""}>${c.icon} ${esc(c.name)}</option>`).join("")}</optgroup>`).join("");
  const streams = profile && profile.stage !== "10" && profile.stream ? [profile.stream] : Object.keys(STREAMS);
  const info = [a, b].map((id) => {
    const c = CAREER_BY_ID[id];
    const p = bestPath(graph, streams, id, "cost") || bestPath(graph, Object.keys(STREAMS), id, "cost");
    const s = profile ? scoreCareer(graph, c, profile) : null;
    return { c, p, s };
  });
  const rows = [
    ["Your match", (x) => (x.s?.eligible ? Math.round(x.s.score * 100) : -1), (x) => (x.s?.eligible ? `${Math.round(x.s.score * 100)}%` : profile ? "Not open from your stream" : "Take the quiz"), "high"],
    ["Cheapest route", null, (x) => x.p.steps.map((s) => esc(s.name)).join(" → ")],
    ["Total time", (x) => x.p.years, (x) => yrs(x.p.years), "low"],
    ["Total cost", (x) => x.p.cost[0] + x.p.cost[1], (x) => lakh(x.p.cost), "low"],
    ["Entrance exams", (x) => x.c.competition, (x) => (x.p.exams.length ? x.p.exams.map(esc).join(", ") : "None"), "low"],
    ["Starting salary", (x) => x.c.start[0] + x.c.start[1], (x) => lpa(x.c.start), "high"],
    ["After ~5 years", (x) => x.c.five[0] + x.c.five[1], (x) => lpa(x.c.five), "high"],
    ["Competition", (x) => x.c.competition, (x) => `<span class="dots">${"●".repeat(x.c.competition)}${"○".repeat(5 - x.c.competition)}</span>`, "low"],
    ["Job type", null, (x) => (x.c.govt === true ? "Government" : x.c.govt === "mixed" ? "Govt or private" : "Private")],
    ["A day in the job", null, (x) => esc(x.c.day)],
  ];
  app.innerHTML = `<h1>Compare careers</h1>
    <div class="compare-pick"><select id="ca" aria-label="First career">${opts(a)}</select><select id="cb" aria-label="Second career">${opts(b)}</select></div>
    <div class="panel table-wrap"><table class="ctable">
      <thead><tr><th></th>${info.map((x) => `<th style="color:var(--ink);font-weight:700"><a href="#/career/${x.c.id}" style="color:inherit;text-decoration:none">${x.c.icon} ${esc(x.c.name)}</a></th>`).join("")}</tr></thead>
      <tbody>${rows.map(([label, val, show, better]) => {
        let win = -1;
        if (val) {
          const [va, vb] = info.map(val);
          if (va !== vb && va >= 0 && vb >= 0) win = (better === "high" ? va > vb : va < vb) ? 0 : 1;
        }
        return `<tr><th>${label}</th>${info.map((x, i) => `<td class="${i === win ? "win" : ""}">${show(x)}</td>`).join("")}</tr>`;
      }).join("")}</tbody></table></div>
    <p class="sources">Green marks the better value in each row (cheaper, shorter, higher pay, or easier entry).</p>`;
  const go = () => { location.hash = `#/compare/${app.querySelector("#ca").value}/${app.querySelector("#cb").value}`; };
  app.querySelector("#ca").onchange = go;
  app.querySelector("#cb").onchange = go;
}

// ---------- browse ----------
let browseFamily = "";
let browseQuery = "";
function renderBrowse() {
  app.innerHTML = `<h1>All ${CAREERS.length} careers</h1>
    <input type="search" id="q" placeholder="Search careers, courses or exams (e.g. NEET, design, bank)" value="${esc(browseQuery)}" aria-label="Search careers" />
    <div class="filters" id="fams"><button data-f="" class="${!browseFamily ? "on" : ""}">All</button>${Object.entries(FAMILIES).map(([k, f]) => `<button data-f="${k}" style="--fam:${f.color}" class="${browseFamily === k ? "on" : ""}">${f.name}</button>`).join("")}</div>
    <div class="grid" id="list"></div>`;
  const draw = () => {
    const q = browseQuery.trim().toLowerCase();
    const list = CAREERS.filter((c) => (!browseFamily || c.family === browseFamily) && (!q || [c.name, c.day, ...c.routes.flat().map((s) => `${STEPS[s].name} ${STEPS[s].exam || ""}`)].join(" ").toLowerCase().includes(q)));
    app.querySelector("#list").innerHTML = list.length ? list.map((c) => {
      const p = bestPath(graph, Object.keys(STREAMS), c.id, "cost");
      return `${careerCard(c)}<div class="chips"><span class="chip">⏱ ${yrs(p.years)}</span><span class="chip">💰 ${lakh(p.cost)}</span><span class="chip">📈 ${lpa(c.start)}</span></div><p class="reasons" style="margin:0">${esc(c.day)}</p></a>`;
    }).join("") : `<p>No careers match “${esc(browseQuery)}”.</p>`;
  };
  draw();
  app.querySelector("#q").oninput = (e) => { browseQuery = e.target.value; draw(); };
  app.querySelectorAll("#fams button").forEach((b) => b.onclick = () => { browseFamily = b.dataset.f; renderBrowse(); });
}

route();
renderChat();
checkAI();

// ---------- offline + installable (service worker) ----------
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
const offlineNote = () => {
  document.getElementById("offline")?.remove();
  if (navigator.onLine) return;
  const n = document.createElement("div");
  n.id = "offline"; n.className = "offline-note"; n.setAttribute("role", "status");
  n.textContent = "You're offline. Everything still works except AI answers.";
  document.body.prepend(n);
};
addEventListener("online", offlineNote);
addEventListener("offline", offlineNote);
offlineNote();
