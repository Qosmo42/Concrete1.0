// One agent = one persona + one Playwright browser + a "look → think → act" loop.
import fs from "node:fs";
import path from "node:path";
import { devices } from "playwright";
import { askJson } from "./llm.mjs";
import { installGuard } from "./guard.mjs";
import { attachListeners, newBucket, observe, renderForAgent } from "./observe.mjs";
import { getText } from "./i18n/index.mjs";
import { baseOptions } from "./auth.mjs";

const KEYS = ["Tab", "Shift+Tab", "Enter", "Space", "ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Escape", "Home", "End"];
const KINDS = ["fallo", "confusion", "diseno", "accesibilidad", "contenido", "confianza", "rendimiento", "movil", "positivo", "idea"];

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
function normFindings(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 3).map((f) => ({ tipo: KINDS.includes(f?.tipo) ? f.tipo : "confusion", gravedad: Math.min(4, Math.max(1, num(f?.gravedad, 2))), texto: String(f?.texto ?? "").slice(0, 400), donde: String(f?.donde ?? "").slice(0, 100) })).filter((f) => f.texto);
}
const describe = (a, T) => {
  const D = T.agent.describe;
  if (!a) return D.none;
  const t = a.tipo;
  if (t === "clic") return D.click(a.ref);
  if (t === "escribir") return D.type(String(a.texto ?? "").slice(0, 40), a.ref ?? D.focus);
  if (t === "ir") return D.go(a.ruta);
  if (t === "tecla") return D.key(a.tecla);
  if (t === "terminar") return D.finish(String(a.motivo ?? "").slice(0, 80));
  return D.other[t] ?? t;
};

async function makeContext(browser, a, project, session) {
  const site = baseOptions(project);
  const base = { ...site, ...(session ? { storageState: session.storageState, extraHTTPHeaders: { ...site.extraHTTPHeaders, ...session.headers } } : {}), locale: a.locale, timezoneId: a.timezone, colorScheme: a.colorScheme, reducedMotion: a.a11y?.reducedMotion ? "reduce" : "no-preference", ignoreHTTPSErrors: true };
  let opts;
  if (a.device === "mobile" || a.device === "tablet") {
    opts = { ...devices[a.deviceName], ...base };
  } else if (a.a11y?.zoom > 1) {
    opts = { ...base, viewport: { width: Math.round(1280 / a.a11y.zoom), height: Math.round(720 / a.a11y.zoom) }, deviceScaleFactor: a.a11y.zoom };
  } else {
    opts = { ...base, viewport: a.viewport ?? { width: 1440, height: 900 } };
  }
  return browser.newContext(opts);
}

export async function runAgent({ browser, sessions = new Map(), agent: a, project, projectDir, runDir, maxSteps, model, budgetUsd = 0.25, log = () => {} }) {
  const T = getText(project.language);
  const A = T.agent;
  const SYSTEM = A.systemHead(project) + A.systemActions(KEYS, KINDS);
  const DEBRIEF_SYSTEM = A.systemHead(project) + A.systemDebriefTail;
  const dir = path.join(runDir, "agents", a.id);
  fs.mkdirSync(path.join(dir, "shots"), { recursive: true });
  const events = [];
  const usage = { calls: 0, input: 0, output: 0, cost: 0 };
  const t0 = Date.now();
  const result = { id: a.id, persona: a, status: "ok", steps: [], verdict: null, finalFindings: [], events, usage, startedAt: new Date().toISOString() };
  const context = await makeContext(browser, a, project, a.account ? sessions.get(a.account) : null);
  context.setDefaultTimeout(8000);
  if (project.hideSelectors?.length) {
    // Hides elements that are not part of the site (e.g. the Next.js dev indicator) so they do not pollute screenshots or measurements.
    const css = project.hideSelectors.map((x) => `${x}{display:none!important}`).join("");
    await context.addInitScript((css) => { const add = () => { const st = document.createElement("style"); st.textContent = css; (document.head || document.documentElement).appendChild(st); }; if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add); else add(); }, css);
  }
  await installGuard(context, project, projectDir, events);
  const page = await context.newPage();
  if (a.network === "slow3g") {
    try { const cdp = await context.newCDPSession(page); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 300, downloadThroughput: 200_000, uploadThroughput: 90_000 }); } catch {}
  }
  const bucket = newBucket();
  attachListeners(page, bucket);
  const seenPaths = new Set();
  const history = [];
  const startUrl = new URL(project.entryPath ?? "/", project.baseUrl).href;
  const addUsage = (u) => { usage.calls++; usage.input += u.input + u.cacheRead + u.cacheWrite; usage.output += u.output; usage.cost += u.costUsd; };
  let nextNav = async () => { await page.goto(startUrl, { waitUntil: "domcontentloaded", timeout: 45_000 }); };
  let pendingNote = "";

  try {
    let lastSig = "", repeat = 0;
    for (let n = 1; n <= maxSteps; n++) {
      const tNav = Date.now();
      try { await nextNav(); } catch (e) { pendingNote = A.notes.navFailed(String(e.message ?? e).split("\n")[0].slice(0, 120)); }
      nextNav = async () => {};
      await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => {});
      await page.waitForTimeout(a.network === "slow3g" ? 1500 : 700);
      const loadMs = Date.now() - tNav;
      const urlPath = new URL(page.url()).pathname;
      const firstOnPath = !seenPaths.has(urlPath);
      seenPaths.add(urlPath);
      const obs = await observe(page, { agent: a, bucket, runAxe: firstOnPath, kinds: T.screen.kinds });
      const shot = `shots/${String(n).padStart(2, "0")}.jpg`;
      await page.screenshot({ path: path.join(dir, shot), type: "jpeg", quality: 55, animations: "disabled" }).catch(() => {});

      const user = A.turn({
        persona: A.personaCard(a, project), n, maxSteps,
        history: history.length ? history.slice(-8).map((h) => A.historyLine(h)).join("\n") : A.historyEmpty,
        note: pendingNote, screen: renderForAgent(obs, a, { loadMs, T }),
      });
      pendingNote = "";

      let out;
      try { out = await askJson({ system: SYSTEM, prompt: user, model }); }
      catch (e) { result.status = "error-llm"; result.error = String(e.message ?? e); break; }
      addUsage(out.usage);
      const j = out.json;
      const action = j.accion ?? { tipo: "terminar", motivo: T.agent.describe.none };
      const findings = normFindings(j.hallazgos);
      const step = {
        n, url: page.url(), path: urlPath, title: obs.facts.title, lang: obs.facts.lang, shot, loadMs,
        reaction: String(j.reaccion ?? "").slice(0, 400), findings, action, actionText: describe(action, T),
        measures: { overflowX: obs.facts.overflowX, imgsNoAlt: obs.facts.imgsNoAlt, unlabeledFields: obs.facts.unlabeledFields, unnamedControls: obs.facts.unnamedControls, smallTargets: obs.facts.smallTargets, smallTargets44: obs.facts.smallTargets44, tinyText: obs.facts.tinyText, h1: obs.facts.h1, controls: obs.facts.controls, innerWidth: obs.facts.innerWidth },
        milestones: (project.milestones ?? []).filter((m) => m.textRegex && new RegExp(m.textRegex, "i").test(obs.text)).map((m) => m.id),
        clickedName: action.tipo === "clic" ? (obs.elements.find((e) => e.ref === num(action.ref))?.name ?? null) : null,
        axe: firstOnPath ? obs.axe : undefined, console: obs.console, pageErrors: obs.pageErrors, failed: obs.failed, textSample: obs.text.slice(0, 300),
      };
      result.steps.push(step);
      log(`${a.id} paso ${n}: ${step.actionText}`);
      history.push({ n, where: urlPath, did: step.actionText, reaction: step.reaction.slice(0, 140) });

      if (action.tipo === "terminar") break;
      if (usage.cost > budgetUsd) { result.status = "tope-coste"; break; }
      const sig = `${urlPath}|${step.actionText}`;
      repeat = sig === lastSig ? repeat + 1 : 0; lastSig = sig;
      if (repeat >= 2) { result.status = "atascado"; break; }

      // ── perform the action
      try {
        const loc = (ref) => page.locator(`[data-farm="${num(ref)}"]`).first();
        const t = action.tipo;
        const mode = a.a11y?.mode;
        if (t === "clic") {
          if (mode === "keyboard") pendingNote = A.notes.noMouse;
          else {
            await loc(action.ref).click({ timeout: 6000 });
          }
        } else if (t === "escribir") {
          if (mode === "keyboard") { await page.keyboard.type(String(action.texto ?? ""), { delay: 30 }); }
          else {
            const el = loc(action.ref);
            const tag = await el.evaluate((e) => e.tagName.toLowerCase(), { timeout: 4000 });
            if (tag === "select") await el.selectOption({ label: String(action.texto) }).catch(() => el.selectOption(String(action.texto)));
            else await el.fill(String(action.texto ?? ""), { timeout: 5000 });
          }
        } else if (t === "ir") {
          const target = new URL(String(action.ruta ?? "/"), page.url());
          if (target.origin !== new URL(project.baseUrl).origin) pendingNote = A.notes.foreignUrl;
          else nextNav = async () => { await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 45_000 }); };
        } else if (t === "atras") { await page.goBack({ waitUntil: "domcontentloaded", timeout: 15_000 }).catch(() => { pendingNote = A.notes.noBack; }); }
        else if (t === "bajar") await page.evaluate(() => window.scrollBy(0, Math.round(innerHeight * 0.8)));
        else if (t === "subir") await page.evaluate(() => window.scrollBy(0, -Math.round(innerHeight * 0.8)));
        else if (t === "tecla") { const k = KEYS.includes(action.tecla) ? action.tecla : "Tab"; await page.keyboard.press(k); }
        else if (t === "esperar") await page.waitForTimeout(1500);
        else pendingNote = A.notes.unknownAction(t);
      } catch (e) {
        const msg = String(e.message ?? e).split("\n")[0];
        pendingNote = /intercepts pointer events/.test(msg) ? A.notes.covered : /not visible|outside of the viewport|detached/.test(msg) ? A.notes.notClickable : /Timeout/.test(msg) ? A.notes.timeout : msg.slice(0, 100);
        step.actionError = msg.slice(0, 200);
        if (/intercepts pointer events/.test(msg)) step.findings.push({ tipo: "fallo", gravedad: 3, texto: A.notes.coveredFinding(action.ref, msg.slice(0, 120)), donde: A.notes.coveredWhere, auto: true });
      }
      await page.waitForTimeout(250);
    }

    // ── the persona's final assessment
    const stepsText = result.steps.map((s) => `${s.n}. ${s.path} — «${s.reaction}» ${s.findings.length ? A.stepsFindingsLabel + ": " + s.findings.map((f) => `[${f.tipo}/${f.gravedad}] ${f.texto}`).join(" | ") : ""}`).join("\n");
    const debrief = A.debrief({ persona: A.personaCard(a, project), stepsText, noSteps: A.debriefNoSteps });
    try {
      const out = await askJson({ system: DEBRIEF_SYSTEM, prompt: debrief, model });
      addUsage(out.usage);
      result.verdict = out.json.veredicto ?? null;
      result.finalFindings = normFindings(out.json.hallazgos_finales);
    } catch (e) { result.verdictError = String(e.message ?? e); }
  } catch (e) {
    result.status = "error";
    result.error = String(e.stack ?? e).slice(0, 600);
  } finally {
    result.durationMs = Date.now() - t0;
    result.finalUrl = page.url();
    await context.close().catch(() => {});
    fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(result, null, 1));
  }
  return result;
}
