// The agents' brain. Three interchangeable backends (env FARM_BACKEND):
//  - "claude-cli" (default): calls `claude -p` (Claude Code, non-interactive) with no tools and no project context. It uses the Claude
//    login you already have on this machine: no API key needed. Every call reports tokens and an equivalent dollar cost.
//  - "anthropic-api": calls the Anthropic Messages API directly. Needs FARM_ANTHROPIC_API_KEY in the environment (never read from a file)
//    and a price per model (see setPricing) so that budgets can be enforced.
//  - "mock": no network, no tokens, no cost. Returns canned answers so you can test the whole pipeline (browser, guard, report) for free.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SANDBOX = path.join(os.tmpdir(), "agent-farm-sandbox"); // empty folder: `claude` finds no AGENTS.md/CLAUDE.md of any project
fs.mkdirSync(SANDBOX, { recursive: true });

export const totals = { calls: 0, inputTokens: 0, outputTokens: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0, errors: 0 };

function parseJsonLoose(text) {
  const t = String(text ?? "").trim();
  try { return JSON.parse(t); } catch {}
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
  if (fence) { try { return JSON.parse(fence[1]); } catch {} }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  return null;
}

// ───────────────────────── claude -p
function runClaude({ system, prompt, model, timeoutMs, effort }) {
  return new Promise((resolve, reject) => {
    const args = [...(effort ? ["--effort", effort] : []), "-p", "--model", model, "--tools", "", "--system-prompt", system, "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
      "--no-session-persistence", "--disable-slash-commands", "--output-format", "json"];
    const child = spawn(process.env.CLAUDE_BIN || "claude", args, { cwd: SANDBOX, env: process.env, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error(`timeout ${timeoutMs}ms`)); }, timeoutMs);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => { clearTimeout(timer); reject(e.code === "ENOENT" ? new Error("`claude` not found. Install Claude Code, or use FARM_BACKEND=anthropic-api, or FARM_BACKEND=mock to test for free.") : e); });
    child.on("close", (code) => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out);
        if (j.is_error) return reject(new Error(`claude: ${String(j.result ?? j.subtype).slice(0, 200)}`));
        const u = j.usage ?? {};
        resolve({ text: j.result ?? "", usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0, costUsd: j.total_cost_usd ?? 0 } });
      } catch {
        reject(new Error(`claude exited with ${code}: ${(err || out).slice(0, 200)}`));
      }
    });
    child.stdin.end(prompt);
  });
}

// ───────────────────────── Anthropic API
// Dollars per million tokens, per model. Nothing is assumed: prices change, so you provide them
// (project.json → "pricing", or env FARM_PRICES='{"model-id":{"in":1,"out":5}}'). Cache reads/writes are billed as plain input here (a safe overestimate).
let PRICES = {};
export function setPricing(map) { PRICES = { ...PRICES, ...(map ?? {}) }; }
try { if (process.env.FARM_PRICES) setPricing(JSON.parse(process.env.FARM_PRICES)); } catch { /* reported when a price is needed */ }

async function runApi({ system, prompt, model, timeoutMs }) {
  const key = process.env.FARM_ANTHROPIC_API_KEY;
  if (!key) throw new Error("FARM_ANTHROPIC_API_KEY is missing (needed by the anthropic-api backend).");
  const p = PRICES[model];
  if (!p) throw new Error(`No price known for model "${model}". Set it in project.json ("pricing": {"${model}": {"in": <$/M input tokens>, "out": <$/M output tokens>}}) or env FARM_PRICES, so budgets can be enforced. Check current prices at https://www.anthropic.com/pricing.`);
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: AbortSignal.timeout(timeoutMs),
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: Number(process.env.FARM_MAX_TOKENS) || 1500, system, messages: [{ role: "user", content: prompt }] }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`API ${res.status}: ${JSON.stringify(j).slice(0, 200)}`);
  const usage = { input: j.usage.input_tokens, output: j.usage.output_tokens, cacheRead: j.usage.cache_read_input_tokens ?? 0, cacheWrite: j.usage.cache_creation_input_tokens ?? 0 };
  usage.costUsd = ((usage.input + usage.cacheRead + usage.cacheWrite) * p.in + usage.output * p.out) / 1e6;
  return { text: j.content?.map((c) => c.text ?? "").join("") ?? "", usage };
}

// ───────────────────────── mock (free, offline, deterministic)
function runMock({ prompt }) {
  const ids = (re) => [...new Set([...prompt.matchAll(re)].map((m) => m[1]))];
  let obj;
  if (prompt.includes('"resumen_ejecutivo"')) {
    const themes = ids(/\b((?:g|x)-[\w-]+#\d+)\b/g);
    obj = { resumen_ejecutivo: "Mock summary.", prioridades: themes.length ? [{ titulo: "Mock priority", prioridad: "P1", impacto: "medium", esfuerzo: "S", descripcion: "Generated by the mock backend.", quien_lo_sufre: "everyone", temas: themes.slice(0, 3), recomendacion: "Nothing: this is a test." }] : [], victorias_rapidas: ["Mock quick win"], fortalezas: ["Mock strength"], por_perfil: {}, riesgos_negocio: [], preguntas_abiertas: [], limites_del_estudio: ["Mock backend: no real analysis."] };
  } else if (prompt.includes('"resumen_segmento"')) {
    const f = ids(/\b(a\d{3}\.(?:\d+|F)\.\d+)\b/g).slice(0, 2);
    obj = { resumen_segmento: "Mock segment summary.", temas: f.length ? [{ titulo: "Mock theme", descripcion: "Generated by the mock backend.", tipo: "confusion", gravedad_max: 2, evidencia: f, sugerencia: "Nothing: this is a test." }] : [] };
  } else if (prompt.includes('"veredicto"')) {
    obj = { veredicto: { entendio_que_es: "a-medias", volveria: 6, recomendaria: 6, pagaria: "quiza", abandono: "no", resumen: "Mock verdict.", cita: "Mock quote.", preocupaciones: [], te_faltaba: [], lo_mejor: [] }, hallazgos_finales: [{ tipo: "confianza", gravedad: 2, texto: "Mock global finding.", donde: "global" }] };
  } else {
    const step = Number(/(?:paso|step) (\d+) (?:de|of)/.exec(prompt)?.[1] ?? 1);
    const link = /^\s*\[(\d+)\] (?:enlace|link) /m.exec(prompt)?.[1];
    const action = step >= 3 ? { tipo: "terminar", motivo: "mock: enough" } : step === 2 || !link ? { tipo: "bajar" } : { tipo: "clic", ref: Number(link), motivo: "mock" };
    obj = { reaccion: `Mock reaction at step ${step}.`, hallazgos: step === 1 ? [{ tipo: "confusion", gravedad: 2, texto: "Mock finding.", donde: "page" }] : [], accion: action };
  }
  return { text: JSON.stringify(obj), usage: { input: 10, output: 10, cacheRead: 0, cacheWrite: 0, costUsd: 0 } };
}

/** Asks the model and returns { json, text, usage }. Retries once if the call fails or the answer is not JSON. */
export async function askJson({ system, prompt, model, backend = process.env.FARM_BACKEND || "claude-cli", timeoutMs = 120_000, retries = 1, effort = process.env.FARM_EFFORT || "low" }) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const run = backend === "anthropic-api" ? runApi : backend === "mock" ? runMock : runClaude;
      const r = await run({ system, prompt: attempt ? `${prompt}\n\n(Your previous answer was not valid JSON. Reply ONLY with the JSON object.)` : prompt, model, timeoutMs, effort });
      totals.calls++; totals.inputTokens += r.usage.input; totals.outputTokens += r.usage.output; totals.cacheRead += r.usage.cacheRead; totals.cacheWrite += r.usage.cacheWrite; totals.costUsd += r.usage.costUsd;
      const json = parseJsonLoose(r.text);
      if (json) return { json, text: r.text, usage: r.usage };
      lastErr = new Error("answer without JSON: " + r.text.slice(0, 120));
    } catch (e) {
      lastErr = e; totals.errors++;
      if (/No price known|FARM_ANTHROPIC_API_KEY|`claude` not found/.test(String(e.message))) throw e; // configuration problems: retrying will not help
    }
    await new Promise((res) => setTimeout(res, 800 * (attempt + 1)));
  }
  throw lastErr;
}
