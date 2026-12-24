// Joint analysis: statistics, automatic measurements, synthesis with a larger model, and an HTML + Markdown report with screenshots.
// All human-readable text comes from src/i18n/<language>.mjs (report section); the language is `project.language`.
import fs from "node:fs";
import path from "node:path";
import { askJson, totals } from "./llm.mjs";
import { loadResults } from "./runner.mjs";
import { getText } from "./i18n/index.mjs";
import { groupLabel, langRegex } from "./project.mjs";

const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const pct = (a, b) => (b ? Math.round((100 * a) / b) + " %" : "–");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const bold = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const IMPACT_RANK = { critical: 4, serious: 3, moderate: 2, minor: 1 };

async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

export async function buildReport({ project, projectDir, runDir, model, skipLlm = false }) {
  const T = getText(project.language);
  const R = T.report;
  const f1 = (x) => (x === null || x === undefined ? "–" : (Math.round(x * 10) / 10).toString().replace(".", R.decimal));
  const gname = (g) => groupLabel(project, g, T.code);
  const langRe = langRegex(project);
  const ageBand = (p) => (p.age < 18 ? R.ageBands[0] : p.age < 25 ? R.ageBands[1] : p.age < 40 ? R.ageBands[2] : p.age < 60 ? R.ageBands[3] : R.ageBands[4]);

  const results = loadResults(runDir);
  if (!results.length) throw new Error("No results in " + runDir);
  const outDir = path.join(runDir, "informe");
  fs.mkdirSync(outDir, { recursive: true });
  const N = results.length;
  const byId = Object.fromEntries(results.map((r) => [r.id, r]));

  // ───────────── 1. Findings with an id
  const findings = [];
  for (const r of results) {
    const p = r.persona;
    const add = (f, stepN, i, shot, pathName) => findings.push({ id: `${r.id}.${stepN}.${i}`, agent: r.id, group: p.group, fit: p.fit, lang: p.lang, device: p.device, a11y: p.a11y?.mode ?? null, tipo: f.tipo, gravedad: f.gravedad, texto: f.texto, donde: f.donde, path: pathName, shot: shot ? `agents/${r.id}/${shot}` : null, auto: !!f.auto });
    for (const s of r.steps) s.findings.forEach((f, i) => add(f, s.n, i + 1, s.shot, s.path));
    const last = r.steps.at(-1);
    (r.finalFindings ?? []).forEach((f, i) => add(f, "F", i + 1, last?.shot, last?.path ?? ""));
  }

  // ───────────── 2. Statistics
  const ok = results.filter((r) => r.verdict);
  const dims = {
    group: (p) => gname(p.group),
    fit: (p) => R.fit[p.fit] ?? p.fit,
    device: (p) => R.deviceNames[p.device] ?? p.device,
    language: (p) => R.langNames[p.lang] ?? p.lang,
    a11y: (p) => (p.a11y ? p.a11y.label : R.noA11y),
    age: ageBand,
    archetype: (p) => p.archetypeLabel,
  };
  function statsFor(list) {
    const v = list.filter((r) => r.verdict);
    const sevCount = (r) => findings.filter((f) => f.agent === r.id && f.tipo !== "positivo" && f.tipo !== "idea" && f.gravedad >= 3).length;
    return {
      n: list.length,
      volveria: avg(v.map((r) => Number(r.verdict.volveria)).filter(Number.isFinite)),
      recomendaria: avg(v.map((r) => Number(r.verdict.recomendaria)).filter(Number.isFinite)),
      entiende: pct(v.filter((r) => r.verdict.entendio_que_es === "si").length, v.length),
      entiendeAMedias: pct(v.filter((r) => r.verdict.entendio_que_es === "a-medias").length, v.length),
      pagaria: pct(v.filter((r) => r.verdict.pagaria === "si").length, v.filter((r) => r.verdict.pagaria !== "no-aplica").length),
      abandona: pct(v.filter((r) => r.verdict.abandono && !/^no\b/i.test(String(r.verdict.abandono))).length, v.length),
      graves: avg(list.map(sevCount)),
      pasos: avg(list.map((r) => r.steps.length)),
    };
  }
  const overall = statsFor(results);
  const tables = {};
  for (const [dim, key] of Object.entries(dims)) {
    const groups = {};
    for (const r of results) (groups[key(r.persona)] ??= []).push(r);
    tables[dim] = Object.entries(groups).map(([name, list]) => ({ name, ...statsFor(list) })).sort((a, b) => b.n - a.n);
  }
  const rec = ok.map((r) => Number(r.verdict.recomendaria)).filter(Number.isFinite);
  overall.promotores = pct(rec.filter((x) => x >= 9).length, rec.length);
  overall.detractores = pct(rec.filter((x) => x <= 6).length, rec.length);

  // Milestone funnel (project.json → milestones)
  const funnel = (project.milestones ?? []).map((m) => {
    const hit = (r) => {
      if (m.urlRegex && r.steps.some((s) => new RegExp(m.urlRegex).test(s.path))) return true;
      if (m.textRegex && r.steps.some((s) => (s.milestones ?? []).includes(m.id))) return true;
      if (m.clickRegex && r.steps.some((s) => s.clickedName && new RegExp(m.clickRegex, "i").test(s.clickedName))) return true;
      if (m.simulatedRegex && r.events.some((e) => e.kind === "simulado" && new RegExp(m.simulatedRegex).test(e.path))) return true;
      if (m.urlChangedLang) { const first = r.steps[0]?.path?.match(langRe)?.[1]; return r.steps.some((s) => { const l = s.path.match(langRe)?.[1]; return first && l && l !== first; }); }
      return false;
    };
    const by = {}; for (const r of results) { const g = gname(r.persona.group); (by[g] ??= { n: 0, h: 0 }).n++; if (hit(r)) by[g].h++; }
    return { id: m.id, label: m.label, n: results.filter(hit).length, byGroup: by };
  });

  // Aggregated automatic measurements
  const mech = { axe: {}, console: {}, failed: {}, overflow: {}, targets: {}, unnamed: {}, noAlt: {}, tiny: {}, slow: {}, lang: { desde: {} }, simulados: {}, externos: {} };
  for (const r of results) {
    for (const s of r.steps) {
      for (const v of s.axe ?? []) { const e = (mech.axe[v.id] ??= { id: v.id, impact: v.impact, help: v.help, agents: new Set(), pages: new Set(), nodes: 0 }); e.agents.add(r.id); e.pages.add(s.path); e.nodes += v.nodes; }
      for (const c of [...(s.console ?? []), ...(s.pageErrors ?? [])]) { const k = c.slice(0, 160); (mech.console[k] ??= { text: k, agents: new Set(), pages: new Set() }).agents.add(r.id); mech.console[k].pages.add(s.path); }
      for (const c of s.failed ?? []) { (mech.failed[c] ??= { text: c, agents: new Set() }).agents.add(r.id); }
      const m = s.measures ?? {};
      const bump = (bucket, cond, extra) => { if (cond) { const e = (bucket[s.path] ??= { path: s.path, agents: new Set(), max: 0 }); e.agents.add(r.id); e.max = Math.max(e.max, extra ?? 1); } };
      if (r.persona.device !== "desktop" || r.persona.a11y?.zoom > 1) bump(mech.overflow, m.overflowX);
      bump(mech.targets, r.persona.device !== "desktop" && m.smallTargets44 > 6, m.smallTargets44);
      bump(mech.unnamed, m.unnamedControls > 0, m.unnamedControls);
      bump(mech.noAlt, m.imgsNoAlt > 0, m.imgsNoAlt);
      bump(mech.tiny, m.tinyText > 3, m.tinyText);
      bump(mech.slow, s.loadMs > 3500, Math.round(s.loadMs / 100) / 10);
    }
    const first = r.steps[0]; const lm = first?.path?.match(langRe)?.[1];
    if (lm) { const k = `${r.persona.lang} → /${lm}`; mech.lang.desde[k] = (mech.lang.desde[k] ?? 0) + 1; }
    for (const e of r.events) {
      if (e.kind === "simulado") { const k = `${e.method} ${e.path} → ${e.status}`; mech.simulados[k] = (mech.simulados[k] ?? 0) + 1; }
      if (e.kind === "bloqueado-externo") { const k = new URL(e.url).origin; mech.externos[k] = (mech.externos[k] ?? 0) + 1; }
    }
  }
  const ser = (o) => Object.values(o).map((e) => ({ ...e, agents: e.agents ? e.agents.size : undefined, pages: e.pages ? [...e.pages] : undefined })).sort((a, b) => (b.agents ?? 0) - (a.agents ?? 0));
  const mechOut = {
    axe: ser(mech.axe).sort((a, b) => (IMPACT_RANK[b.impact] ?? 0) - (IMPACT_RANK[a.impact] ?? 0) || b.agents - a.agents),
    console: ser(mech.console), failed: ser(mech.failed), overflow: ser(mech.overflow), targets: ser(mech.targets), unnamed: ser(mech.unnamed), noAlt: ser(mech.noAlt), tiny: ser(mech.tiny), slow: ser(mech.slow),
    idiomaInicial: mech.lang.desde, simulados: mech.simulados, externos: mech.externos,
  };

  // ───────────── 3. Synthesis with the larger model
  const quotes = ok.map((r) => ({ agent: r.id, name: r.persona.name, group: r.persona.group, perfil: r.persona.archetypeLabel, cita: r.verdict.cita, reco: Number(r.verdict.recomendaria) })).filter((q) => q.cita);
  let themes = [], synth = null;
  if (!skipLlm) {
    const ctx = R.productLine(project.name, project.productContext);
    const system = R.analystSystem;
    const groupIds = [...new Set(results.map((r) => r.persona.group))];
    const mainLang = project.mainLanguage ?? results[0]?.persona.lang ?? "es";
    const stages = [
      ...groupIds.map((g) => ({ key: `g-${g}`, name: gname(g), filter: (r) => r.persona.group === g })),
      { key: "x-accesibilidad", name: R.stages.a11y, filter: (r) => !!r.persona.a11y },
      { key: "x-movil", name: R.stages.mobile, filter: (r) => r.persona.device !== "desktop" },
      { key: "x-idiomas", name: R.stages.langs(R.langNames[mainLang] ?? mainLang), filter: (r) => r.persona.lang !== mainLang },
    ].filter((s) => results.some(s.filter));

    const stageIn = (s) => {
      const ids = new Set(results.filter(s.filter).map((r) => r.id));
      const list = findings.filter((f) => ids.has(f.agent) && (f.gravedad >= 2 || f.tipo === "positivo" || f.tipo === "idea")).sort((a, b) => b.gravedad - a.gravedad).slice(0, 260);
      const people = results.filter(s.filter).map((r) => R.personLine(r));
      return R.stagePrompt({ ctx, name: s.name, n: ids.size, people: people.join("\n"), list: list.map((f) => `${f.id} | ${f.tipo} | ${f.gravedad} | ${f.path} | ${f.texto.slice(0, 230)}`).join("\n") });
    };
    const stageOut = await pool(stages, 4, async (s) => {
      try { const out = await askJson({ system, prompt: stageIn(s), model, effort: "medium", timeoutMs: 420_000 }); return { s, json: out.json }; }
      catch (e) { return { s, json: null, error: String(e.message ?? e) }; }
    });
    const validIds = new Set(findings.map((f) => f.id));
    for (const { s, json } of stageOut) {
      if (!json?.temas) continue;
      json.temas.forEach((t, i) => themes.push({ id: `${s.key}#${i + 1}`, segmento: s.name, stage: s.key, titulo: t.titulo, descripcion: t.descripcion, tipo: t.tipo, gravedad_max: t.gravedad_max, sugerencia: t.sugerencia, evidencia: (t.evidencia ?? []).filter((id) => validIds.has(id)) }));
    }
    const segSummaries = Object.fromEntries(stageOut.filter((x) => x.json?.resumen_segmento).map((x) => [x.s.name, x.json.resumen_segmento]));

    // Global synthesis
    const statLines = Object.entries(tables).filter(([k]) => k !== "archetype").map(([dim, rows]) => `${R.dims[dim]}:\n` + rows.map((r) => R.statLine(r, f1)).join("\n")).join("\n");
    const themeLines = themes.map((t) => R.themeLine(t, new Set(t.evidencia.map((e) => e.split(".")[0])).size)).join("\n");
    const join = (rows, fmt) => rows.map(fmt).join("; ");
    const mechLines = R.mechLines({
      axe: join(mechOut.axe.slice(0, 12), R.axeSummary),
      consoleErr: join(mechOut.console.slice(0, 6), (c) => `${c.text} (${c.agents})`),
      failed: join(mechOut.failed.slice(0, 8), (c) => `${c.text} (${c.agents})`),
      overflow: join(mechOut.overflow, (c) => `${c.path} (${c.agents})`),
      targets: join(mechOut.targets, (c) => `${c.path} (${c.max})`),
      unnamed: join(mechOut.unnamed, (c) => `${c.path} (${c.max})`),
      langs: JSON.stringify(mechOut.idiomaInicial),
    });
    const prompt = R.synthPrompt({ ctx, N, f1, overall, statLines, funnel: funnel.map((f) => `${f.label}: ${f.n}/${N}`).join("; "), mechLines, themeLines });
    try { synth = (await askJson({ system, prompt, model, effort: "medium", timeoutMs: 600_000 })).json; synth.segmentos = segSummaries; }
    catch (e) { synth = { error: String(e.message ?? e), segmentos: segSummaries }; }
  }

  // ───────────── 4. Resolve the evidence of each priority
  const themeById = Object.fromEntries(themes.map((t) => [t.id, t]));
  const findingById = Object.fromEntries(findings.map((f) => [f.id, f]));
  const priorities = (synth?.prioridades ?? []).map((p, i) => {
    const ev = [...new Set((p.temas ?? []).flatMap((t) => themeById[t]?.evidencia ?? []))].map((id) => findingById[id]).filter(Boolean);
    const agents = [...new Set(ev.map((f) => f.agent))];
    const groups = {}; for (const a of agents) { const g = gname(byId[a].persona.group); groups[g] = (groups[g] ?? 0) + 1; }
    const shots = [...ev].filter((f) => f.shot && f.tipo !== "positivo").sort((a, b) => b.gravedad - a.gravedad).filter((f, k, arr) => arr.findIndex((x) => x.shot === f.shot) === k).slice(0, 3);
    return { ...p, n: i + 1, alcance: agents.length, grupos: groups, shots, ejemplos: ev.sort((a, b) => b.gravedad - a.gravedad).slice(0, 4) };
  }).sort((a, b) => ({ P0: 0, P1: 1, P2: 2, P3: 3 }[a.prioridad] - { P0: 0, P1: 1, P2: 2, P3: 3 }[b.prioridad]) || b.alcance - a.alcance);

  // ───────────── 5. Files
  const data = { project: project.id, run: path.basename(runDir), agents: N, overall, tables, funnel, mechanical: mechOut, priorities: priorities.map(({ shots, ejemplos, ...rest }) => rest), themes, synth, findings, quotes, usage: totals };
  fs.writeFileSync(path.join(outDir, "datos.json"), JSON.stringify(data, null, 1));
  const csv = (rows) => rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""').replace(/\n/g, " ")}"`).join(",")).join("\n");
  fs.writeFileSync(path.join(outDir, "hallazgos.csv"), csv([R.csv.findings, ...findings.map((f) => [f.id, f.agent, f.group, f.fit, f.lang, f.device, f.a11y, f.tipo, f.gravedad, f.path, f.donde, f.texto, f.shot])]));
  fs.writeFileSync(path.join(outDir, "agentes.csv"), csv([R.csv.agents, ...results.map((r) => [r.id, r.persona.name, r.persona.age, r.persona.archetypeLabel, r.persona.group, r.persona.lang, r.persona.device, r.persona.a11y?.mode ?? "", r.status, r.steps.length, Math.round((r.durationMs ?? 0) / 1000), r.verdict?.volveria, r.verdict?.recomendaria, r.verdict?.pagaria, r.verdict?.entendio_que_es, r.verdict?.abandono, r.verdict?.resumen])]));

  const ctxObj = { project, R, f1, gname, results, overall, tables, funnel, mechOut, priorities, synth, themes, quotes, findings, runDir, outDir, N };
  fs.writeFileSync(path.join(outDir, "informe.md"), renderMd(ctxObj));
  fs.writeFileSync(path.join(outDir, "informe.html"), renderHtml(ctxObj));
  return { html: path.join(outDir, "informe.html"), md: path.join(outDir, "informe.md") };
}

// ───────────────────────── Markdown
function mdTable(rows, cols) {
  const head = `| ${cols.map((c) => c[0]).join(" | ")} |\n|${cols.map(() => "---").join("|")}|`;
  return head + "\n" + rows.map((r) => `| ${cols.map((c) => String(c[1](r) ?? "").replace(/\|/g, "/")).join(" | ")} |`).join("\n");
}

function renderMd(c) {
  const { project, R, f1, overall, tables, funnel, mechOut, priorities, synth, quotes, N, results } = c;
  const S = R.statCols;
  const statCols = [[S.segment, (r) => r.name], [S.n, (r) => r.n], [S.back, (r) => f1(r.volveria)], [S.reco, (r) => f1(r.recomendaria)], [S.gets, (r) => r.entiende], [S.half, (r) => r.entiendeAMedias], [S.pay, (r) => r.pagaria], [S.leave, (r) => r.abandona], [S.severe, (r) => f1(r.graves)]];
  const L = [];
  L.push(`# ${R.title(N)} — ${project.name}`, "", R.runNote(path.basename(c.runDir), new Date().toISOString().slice(0, 10)), "");
  L.push(`## ${R.execSummary}`, "", synth?.resumen_ejecutivo ?? R.noSynthesisMd, "");
  L.push(`### ${R.figures}`, "", ...R.figLines({ N, okN: results.filter((r) => r.status === "ok").length, f1, o: overall }), "");
  L.push(`## ${R.priorities}`, "");
  for (const p of priorities) {
    L.push(`### ${p.prioridad} · ${p.titulo}`, "", R.prioMeta(p, N, Object.entries(p.grupos).map(([g, n]) => `${g}: ${n}`).join(", ")), "", p.descripcion, "", `**${R.recommendation}** ${p.recomendacion}`, "");
    if (p.ejemplos?.length) { L.push(R.evidence, ...p.ejemplos.map((f) => `- (${f.agent}, ${f.path}) ${f.texto}`)); if (p.shots?.length) L.push("", R.shotsLabel + p.shots.map((f) => `\`${f.shot}\``).join(", ")); L.push(""); }
  }
  if (synth?.victorias_rapidas?.length) L.push(`## ${R.quickWins}`, "", ...synth.victorias_rapidas.map((x) => `- ${x}`), "");
  if (synth?.fortalezas?.length) L.push(`## ${R.strengths}`, "", ...synth.fortalezas.map((x) => `- ${x}`), "");
  L.push(`## ${R.byProfile}`, "");
  for (const dim of Object.keys(tables)) { if (dim === "archetype") continue; L.push(`### ${R.dims[dim]}`, "", mdTable(tables[dim], statCols), ""); }
  if (synth?.segmentos) { L.push(`### ${R.bySegment}`, ""); for (const [k, v] of Object.entries(synth.segmentos)) L.push(`**${k}.** ${v}`, ""); }
  L.push(`### ${R.byArchetype}`, "", mdTable(tables.archetype, statCols), "");
  L.push(`## ${R.funnel}`, "", mdTable(funnel, [[R.milestone, (f) => f.label], [R.people, (f) => `${f.n}/${N} (${pct(f.n, N)})`]]), "");
  L.push(`## ${R.mechanical}`, "", `- ${R.landing}: ${JSON.stringify(mechOut.idiomaInicial)}`, `- ${R.simulated}: ${JSON.stringify(mechOut.simulados)}`, `- ${R.blockedOrigins}: ${JSON.stringify(mechOut.externos)}`, "");
  const A = R.axeCols;
  L.push(`### ${R.axeTitle}`, "", mechOut.axe.length ? mdTable(mechOut.axe.slice(0, 25), [[A.rule, (v) => v.id], [A.impact, (v) => v.impact], [A.what, (v) => v.help], [A.agents, (v) => v.agents], [A.pages, (v) => v.pages.slice(0, 3).join(", ")]]) : R.noAxe, "");
  const simple = (title, rows, fmt) => { L.push(`### ${title}`, "", rows.length ? rows.map(fmt).join("\n") : R.nothing, ""); };
  simple(R.sections.console, mechOut.console.slice(0, 10), (e) => `- ${R.consoleRow(e)}`);
  simple(R.sections.failed, mechOut.failed.slice(0, 10), (e) => `- ${R.failedRow(e)}`);
  simple(R.sections.overflow, mechOut.overflow, (e) => `- ${R.pathRow(e)}`);
  simple(R.sections.targets, mechOut.targets, (e) => `- ${R.targetsRow(e)}`);
  simple(R.sections.unnamed, mechOut.unnamed, (e) => `- ${R.unnamedRow(e)}`);
  simple(R.sections.slow, mechOut.slow, (e) => `- ${R.slowRow(e)}`);
  if (synth?.riesgos_negocio?.length) L.push(`## ${R.risks}`, "", ...synth.riesgos_negocio.map((x) => `- ${x}`), "");
  if (synth?.preguntas_abiertas?.length) L.push(`## ${R.openQuestions}`, "", ...synth.preguntas_abiertas.map((x) => `- ${x}`), "");
  L.push(`## ${R.howToRead}`, "", ...R.howToReadMd.map((x) => `- ${x}`), ...(synth?.limites_del_estudio ?? []).map((x) => `- ${x}`), "");
  L.push(`## ${R.quotes}`, "", ...quotes.sort((a, b) => a.reco - b.reco).slice(0, 14).map((q) => `- ${R.quoteMd(q)}`), "");
  const X = R.annexCols;
  L.push(`## ${R.annex}`, "", mdTable(results, [[X.id, (r) => r.id], [X.name, (r) => `${r.persona.name} (${r.persona.age})`], [X.profile, (r) => r.persona.archetypeLabel], [X.lang, (r) => r.persona.lang], [X.device, (r) => r.persona.device], [X.a11y, (r) => r.persona.a11y?.mode ?? ""], [X.steps, (r) => r.steps.length], [X.back, (r) => r.verdict?.volveria ?? ""], [X.leave, (r) => String(r.verdict?.abandono ?? "").slice(0, 80)]]), "");
  return L.join("\n");
}

// ───────────────────────── HTML
function renderHtml(c) {
  const { project, R, f1, gname, overall, tables, funnel, mechOut, priorities, synth, quotes, N, results, runDir } = c;
  const imgCache = new Map();
  let imgBytes = 0;
  const img = (rel, cap) => {
    if (!rel) return "";
    if (!imgCache.has(rel)) {
      const f = path.join(runDir, rel);
      if (!fs.existsSync(f) || imgBytes > 6_000_000) { imgCache.set(rel, null); } else { const b = fs.readFileSync(f); imgBytes += b.length; imgCache.set(rel, "data:image/jpeg;base64," + b.toString("base64")); }
    }
    const src = imgCache.get(rel);
    return src ? `<figure><img src="${src}" alt="${esc(cap)}" loading="lazy"><figcaption>${esc(cap)}</figcaption></figure>` : "";
  };
  const bar = (v, max = 10) => `<span class="bar"><i style="width:${Math.max(0, Math.min(100, ((v ?? 0) / max) * 100))}%"></i></span>`;
  const table = (rows, cols) => `<table><thead><tr>${cols.map((c) => `<th>${esc(c[0])}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${c[2] ? c[1](r) : esc(c[1](r))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const S = R.statCols, H = R.htmlStatCols;
  const statHtml = [[S.segment, (r) => r.name], [S.n, (r) => r.n], [H.back, (r) => `${bar(r.volveria)} ${f1(r.volveria)}`, 1], [H.reco, (r) => `${bar(r.recomendaria)} ${f1(r.recomendaria)}`, 1], [S.gets, (r) => r.entiende], [H.half, (r) => r.entiendeAMedias], [S.pay, (r) => r.pagaria], [S.leave, (r) => r.abandona], [H.severe, (r) => f1(r.graves)]];
  const prioHtml = priorities.map((p) => `
    <article class="prio ${esc(p.prioridad)}">
      <header><span class="badge ${esc(p.prioridad)}">${esc(p.prioridad)}</span><h3>${esc(p.titulo)}</h3></header>
      <p class="meta">${bold(R.prioMeta(p, N, Object.entries(p.grupos).map(([g, n]) => `${g}: ${n}`).join(" · ")))}</p>
      <p>${esc(p.descripcion)}</p>
      <p class="rec"><b>${esc(R.recommendation)}</b> ${esc(p.recomendacion)}</p>
      ${p.ejemplos?.length ? `<ul class="ev">${p.ejemplos.map((f) => `<li><code>${esc(f.agent)}</code> <span class="path">${esc(f.path)}</span> — ${esc(f.texto)}</li>`).join("")}</ul>` : ""}
      <div class="shots">${(p.shots ?? []).map((f) => img(f.shot, `${f.agent} · ${f.path} · ${f.texto.slice(0, 90)}`)).join("")}</div>
    </article>`).join("");
  const dimHtml = Object.keys(tables).filter((d) => d !== "archetype").map((d) => `<h3>${esc(R.dims[d])}</h3>${table(tables[d], statHtml)}`).join("");
  const segHtml = synth?.segmentos ? Object.entries(synth.segmentos).map(([k, v]) => `<p><b>${esc(k)}.</b> ${esc(v)}</p>`).join("") : "";
  const list = (t, a) => (a?.length ? `<h2>${esc(t)}</h2><ul>${a.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  const quoteHtml = [...quotes].sort((a, b) => a.reco - b.reco).slice(0, 14).map((q) => `<blockquote>«${esc(q.cita)}»<cite>${esc(R.quoteCite(q))}</cite></blockquote>`).join("");
  // one cover screenshot per group, to see what they found first
  const groupIds = [...new Set(results.map((r) => r.persona.group))];
  const galleryByGroup = groupIds.map((g) => { const r = results.find((x) => x.persona.group === g && x.steps[0]); return r ? img(`agents/${r.id}/${r.steps[0].shot}`, R.shotCaption(gname(g), r, R.deviceNames[r.persona.device] ?? r.persona.device)) : ""; }).join("");
  const A = R.axeCols, X = R.annexCols;
  const code = (e) => `<code>${esc(e)}</code>`;
  const li = (title, rows, fmt, none) => `<li>${title}: ${rows.length ? rows.map(fmt).join("; ") : none}</li>`;
  return `<!doctype html><html lang="${R.htmlLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(R.docTitle(N, project.name))}</title>
<style>
:root{--ink:#1b2430;--mut:#5b6674;--line:#dfe4ea;--bg:#f7f8fa;--blue:#1f4e9c;--P0:#b3261e;--P1:#c2620a;--P2:#8a6d00;--P3:#4a5a6a}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:1120px;margin:0 auto;padding:40px 24px 80px}h1{font-size:30px;margin:0 0 4px}h2{margin:44px 0 12px;font-size:22px;border-bottom:2px solid var(--line);padding-bottom:6px}h3{margin:24px 0 8px;font-size:17px}
.sub{color:var(--mut)}.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:20px 0}.kpi{background:#fff;border:1px solid var(--line);border-radius:10px;padding:14px}.kpi b{display:block;font-size:26px;color:var(--blue)}.kpi span{color:var(--mut);font-size:13px}
.lead{background:#fff;border-left:4px solid var(--blue);padding:16px 20px;border-radius:6px}
table{border-collapse:collapse;width:100%;background:#fff;font-size:14px;margin:8px 0 20px}th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}th{background:#eef1f5}
.bar{display:inline-block;width:70px;height:8px;background:#e6eaef;border-radius:4px;vertical-align:middle;margin-right:6px}.bar i{display:block;height:100%;background:var(--blue);border-radius:4px}
.prio{background:#fff;border:1px solid var(--line);border-left:6px solid var(--P3);border-radius:8px;padding:14px 18px;margin:16px 0}.prio.P0{border-left-color:var(--P0)}.prio.P1{border-left-color:var(--P1)}.prio.P2{border-left-color:var(--P2)}
.prio header{display:flex;gap:10px;align-items:center}.prio h3{margin:0}.badge{color:#fff;font-weight:700;border-radius:5px;padding:2px 8px;font-size:13px;background:var(--P3)}.badge.P0{background:var(--P0)}.badge.P1{background:var(--P1)}.badge.P2{background:var(--P2)}
.meta{color:var(--mut);font-size:13px;margin:6px 0}.rec{background:#f1f6ff;padding:8px 12px;border-radius:6px}.ev{font-size:13.5px;color:#34404d}.path{color:var(--mut);font-family:ui-monospace,monospace;font-size:12px}
.shots{display:flex;flex-wrap:wrap;gap:12px;margin-top:10px}figure{margin:0;max-width:260px}figure img{width:100%;border:1px solid var(--line);border-radius:6px;display:block}figcaption{font-size:12px;color:var(--mut);margin-top:4px}
blockquote{background:#fff;border:1px solid var(--line);border-radius:8px;margin:10px 0;padding:10px 14px}cite{display:block;color:var(--mut);font-size:13px;font-style:normal;margin-top:4px}
code{background:#eef1f5;border-radius:4px;padding:0 4px}details{background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px 12px;margin:10px 0}
</style></head><body><main>
<h1>${esc(R.title(N))}</h1>
<p class="sub">${esc(project.name)} · ${esc(R.runLabel)} <code>${esc(path.basename(runDir))}</code> · ${new Date().toISOString().slice(0, 10)}</p>
<div class="kpis">
<div class="kpi"><b>${N}</b><span>${esc(R.kpis.people)}</span></div>
<div class="kpi"><b>${f1(overall.volveria)}/10</b><span>${esc(R.kpis.back)}</span></div>
<div class="kpi"><b>${f1(overall.recomendaria)}/10</b><span>${esc(R.kpis.reco(overall.promotores, overall.detractores))}</span></div>
<div class="kpi"><b>${overall.entiende}</b><span>${esc(R.kpis.gets(overall.entiendeAMedias))}</span></div>
<div class="kpi"><b>${overall.abandona}</b><span>${esc(R.kpis.leave)}</span></div>
<div class="kpi"><b>${overall.pagaria}</b><span>${esc(R.kpis.pay)}</span></div></div>
<h2>${esc(R.execSummary)}</h2><p class="lead">${esc(synth?.resumen_ejecutivo ?? R.noSynthesis)}</p>
<h2>${esc(R.priorities)}</h2>${prioHtml || `<p>${esc(R.noPriorities)}</p>`}
${list(R.quickWins, synth?.victorias_rapidas)}${list(R.strengths, synth?.fortalezas)}
<h2>${esc(R.byProfile)}</h2>${dimHtml}<h3>${esc(R.bySegment)}</h3>${segHtml}
<details><summary>${esc(R.byArchetype)} (${tables.archetype.length})</summary>${table(tables.archetype, statHtml)}</details>
<h2>${esc(R.firstScreen)}</h2><div class="shots">${galleryByGroup}</div>
<h2>${esc(R.funnel)}</h2>${table(funnel, [[R.milestone, (f) => f.label], [R.people, (f) => `${f.n}/${N} (${pct(f.n, N)})`]])}
<h2>${esc(R.mechanical)}</h2>
<p>${esc(R.landingShort)}: ${code(JSON.stringify(mechOut.idiomaInicial))}<br>${esc(R.simulated)}: ${code(JSON.stringify(mechOut.simulados))}<br>${esc(R.blockedOrigins)}: ${code(JSON.stringify(mechOut.externos))}</p>
<h3>${esc(R.axeTitle)}</h3>${mechOut.axe.length ? table(mechOut.axe.slice(0, 25), [[A.rule, (v) => v.id], [A.impact, (v) => v.impact], [A.what, (v) => v.help], [A.agents, (v) => v.agents], [A.pages, (v) => v.pages.slice(0, 3).join(", ")]]) : `<p>${esc(R.noAxe)}</p>`}
<h3>${esc(R.other)}</h3><ul>
${li(esc(R.sectionsHtml.console), mechOut.console.slice(0, 8), (e) => `${code(e.text)} (${e.agents})`, R.none)}
${li(esc(R.sectionsHtml.failed), mechOut.failed.slice(0, 8), (e) => `${code(e.text)} (${e.agents})`, R.noneF)}
${li(esc(R.sectionsHtml.overflow), mechOut.overflow, (e) => `${esc(e.path)} (${e.agents})`, R.none)}
${li(esc(R.sectionsHtml.targets), mechOut.targets, (e) => `${esc(e.path)} (${esc(R.upTo(e.max))})`, R.none)}
${li(esc(R.sectionsHtml.unnamed), mechOut.unnamed, (e) => `${esc(e.path)} (${e.max})`, R.none)}
${li(esc(R.sectionsHtml.slow), mechOut.slow, (e) => `${esc(e.path)} (${e.max} s)`, R.noneF)}</ul>
${list(R.risks, synth?.riesgos_negocio)}${list(R.openQuestions, synth?.preguntas_abiertas)}
<h2>${esc(R.howToRead)}</h2><ul>${R.howToReadHtml.map((x) => `<li>${x}</li>`).join("")}${(synth?.limites_del_estudio ?? []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<h2>${esc(R.quotes)}</h2>${quoteHtml}
<h2>${esc(R.annex)}</h2>${table(results, [[X.id, (r) => r.id], [X.name, (r) => `${r.persona.name} (${r.persona.age})`], [X.profile, (r) => r.persona.archetypeLabel], [X.lang, (r) => r.persona.lang], [X.device, (r) => r.persona.device], [X.a11y, (r) => r.persona.a11y?.mode ?? ""], [X.steps, (r) => r.steps.length], [X.back, (r) => r.verdict?.volveria ?? ""], [X.balance, (r) => String(r.verdict?.resumen ?? "").slice(0, 220)]])}
</main></body></html>`;
}
