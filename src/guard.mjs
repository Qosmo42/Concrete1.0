// Safety guard of the harness. It is enforced in code, so it does not depend on what each agent decides to do.
//
//  1. Only the allowed origins can be visited; everything else is blocked and noted.
//  2. Requests that WRITE (anything but GET/HEAD/OPTIONS) are answered by the guard instead of the server, so that
//     100 agents cannot send emails, create accounts, charge cards or fill your database. Three layers, in this order:
//       a. project.guard   optional JS module exporting `simulate(request)` → null (let it through) or { status, json | body }
//       b. project.simulate declarative rules in project.json: { "method": "POST", "pathRegex": "^/api/signup", "status": 200, "json": {…} }
//       c. project.allowWritePaths  regexes of paths whose writes are harmless (e.g. a search POST) and go through to the real server
//     Anything else that writes is answered with a generic 200 {"ok":true,"simulated":true}, unless project.writes is "allow".
//  Every intervention is recorded in `events` and shown in the report.
import path from "node:path";
import { pathToFileURL } from "node:url";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export async function installGuard(context, project, projectDir, events) {
  const allowed = new Set(project.allowedOrigins ?? [new URL(project.baseUrl).origin]);
  let custom = () => null;
  if (project.guard) {
    const mod = await import(pathToFileURL(path.resolve(projectDir, project.guard)).href);
    if (typeof mod.simulate === "function") custom = mod.simulate;
  }
  const rules = (project.simulate ?? []).map((r) => ({ ...r, re: new RegExp(r.pathRegex ?? ".*"), methods: r.method === undefined || r.method === "*" ? null : [].concat(r.method).map((m) => m.toUpperCase()) }));
  const passRe = (project.allowWritePaths ?? []).map((p) => new RegExp(p));

  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    if (url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("about:")) return route.continue();
    let origin;
    try { origin = new URL(url).origin; } catch { return route.abort("blockedbyclient"); }
    if (!allowed.has(origin)) {
      events.push({ t: Date.now(), kind: "bloqueado-externo", url: url.slice(0, 200), resource: request.resourceType() });
      return route.abort("blockedbyclient");
    }
    let sim = null, source = "guard";
    try {
      sim = await custom(request);
      if (!sim) {
        const method = request.method(), pathname = new URL(url).pathname;
        const rule = rules.find((r) => (!r.methods || r.methods.includes(method)) && r.re.test(pathname));
        if (rule) { sim = { status: rule.status ?? 200, json: rule.json, body: rule.body }; source = "rule"; }
        else if (!SAFE_METHODS.has(method) && project.writes !== "allow" && !passRe.some((re) => re.test(pathname))) { sim = { status: 200, json: { ok: true, simulated: true } }; source = "default"; }
      }
    } catch (e) { events.push({ t: Date.now(), kind: "error-guardia", detail: String(e).slice(0, 160) }); }
    if (sim) {
      const body = sim.json !== undefined ? JSON.stringify(sim.json) : (sim.body ?? "");
      events.push({ t: Date.now(), kind: "simulado", source, method: request.method(), path: new URL(url).pathname, status: sim.status ?? 200, payload: sanitize(request.postData()) });
      return route.fulfill({ status: sim.status ?? 200, contentType: sim.json !== undefined ? "application/json" : "text/plain", body });
    }
    return route.continue();
  });
}

/** For the report: records what was sent without keeping passwords, tokens or secrets. */
function sanitize(data) {
  if (!data) return null;
  try {
    const j = JSON.parse(data);
    if (j && typeof j === "object") for (const k of Object.keys(j)) if (/pass|token|secret|key|card|cvv/i.test(k)) j[k] = "***";
    return j;
  } catch { return String(data).slice(0, 80); }
}
