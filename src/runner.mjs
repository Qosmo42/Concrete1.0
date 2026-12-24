// Runs a list of agents N at a time. A run can be resumed (agents that already have a result.json are skipped),
// stopped by creating a file named STOP inside the run folder, and is cut off when the global budget is exceeded.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { runAgent } from "./agent.mjs";
import { authenticate } from "./auth.mjs";
import { totals } from "./llm.mjs";

export async function runFarm({ project, projectDir, profiles, runDir, concurrency = 6, maxSteps, model, budgetUsd = 5, perAgentBudgetUsd = project.defaults?.perAgentBudgetUsd ?? 0.25 }) {
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, "profiles.json"), JSON.stringify(profiles, null, 1));
  const logFile = path.join(runDir, "progress.log");
  const log = (msg) => { const line = `${new Date().toISOString().slice(11, 19)} ${msg}`; fs.appendFileSync(logFile, line + "\n"); if (process.env.FARM_VERBOSE) console.log(line); };
  const queue = profiles.filter((p) => !fs.existsSync(path.join(runDir, "agents", p.id, "result.json")));
  const total = profiles.length;
  let done = total - queue.length, spent = 0;
  const started = Date.now();
  const browser = await chromium.launch();
  // Sign in once per account that this run needs (a failed login stops everything before any agent starts).
  let sessions;
  try { sessions = await authenticate(browser, project, projectDir, { only: new Set(queue.map((p) => p.account).filter(Boolean)), log }); }
  catch (e) { await browser.close(); throw e; }
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length) {
      if (fs.existsSync(path.join(runDir, "STOP"))) { log("STOP file found: no more agents will be launched"); return; }
      if (totals.costUsd > budgetUsd) { log(`Global budget exceeded (${totals.costUsd.toFixed(2)} USD): no more agents will be launched`); return; }
      const agent = queue.shift();
      log(`▶ ${agent.id} ${agent.name} (${agent.archetype}, ${agent.lang}, ${agent.device}${agent.a11y ? ", " + agent.a11y.mode : ""})`);
      const r = await runAgent({ browser, sessions, agent, project, projectDir, runDir, maxSteps, model, budgetUsd: perAgentBudgetUsd, log }).catch((e) => ({ id: agent.id, status: "harness-failure", error: String(e) }));
      done++; spent = totals.costUsd;
      const secs = Math.round((Date.now() - started) / 1000);
      log(`■ ${agent.id} ${r.status} · ${r.steps?.length ?? 0} steps · ${Math.round((r.durationMs ?? 0) / 1000)} s · ${(r.usage?.cost ?? 0).toFixed(4)} USD · progress ${done}/${total} · total ${secs} s · ${spent.toFixed(2)} USD`);
      process.stdout.write(`\r[${done}/${total}] ${secs}s ${spent.toFixed(2)} USD   `);
    }
  });
  await Promise.all(workers);
  await browser.close();
  process.stdout.write("\n");
  const summary = { project: project.id, agents: total, finished: done, wallSeconds: Math.round((Date.now() - started) / 1000), concurrency, llm: { ...totals } };
  fs.writeFileSync(path.join(runDir, "run-summary.json"), JSON.stringify(summary, null, 1));
  return summary;
}

export function loadResults(runDir) {
  const base = path.join(runDir, "agents");
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base).sort().map((id) => { const f = path.join(base, id, "result.json"); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null; }).filter(Boolean);
}
