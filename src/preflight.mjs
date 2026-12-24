// Pre-flight checks per project (project.json → "preflight"). If any fails, the farm does not start.
// Key example: check that .env.local points to your DEVELOPMENT database before any agent touches the site.
//
//   { "type": "http",    "url": "http://localhost:3000/", "expectStatus": [200] }
//   { "type": "envFile", "path": ".env.local", "key": "DATABASE_URL", "mustContain": "dev-branch-host", "note": "…" }
//   { "type": "envFile", "path": ".env.local", "key": "DATABASE_URL", "mustNotContain": "prod-host" }
//
// Relative paths are resolved against the project folder. Secret values are never printed: only the host.
import fs from "node:fs";

export async function preflight(project) {
  const results = [];
  for (const c of project.preflight ?? []) {
    try {
      if (c.type === "http") {
        const res = await fetch(c.url, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
        const ok = (c.expectStatus ?? [200]).includes(res.status);
        results.push({ ok, text: `${c.url} answers ${res.status}${ok ? "" : ` (expected ${(c.expectStatus ?? [200]).join(" or ")})`}` });
      } else if (c.type === "envFile") {
        const raw = fs.readFileSync(c.path, "utf8");
        const line = raw.split("\n").find((l) => l.trim().startsWith(c.key + "="));
        const value = line ? line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "") : "";
        // The value is never shown: only the host (no user or password).
        let host = "(not found)";
        try { host = new URL(value).host; } catch {}
        let ok = true, why = "";
        if (c.mustContain) { ok = value.includes(c.mustContain); why = `must contain «${c.mustContain}»`; }
        if (c.mustNotContain) { ok = !value.includes(c.mustNotContain); why = `must not contain «${c.mustNotContain}»`; }
        results.push({ ok, text: `${c.key} points to ${host}: ${why} → ${ok ? "OK" : "FAILS"}${c.note ? ` (${c.note})` : ""}` });
      } else {
        results.push({ ok: false, text: `unknown preflight type "${c.type}" (use "http" or "envFile")` });
      }
    } catch (e) { results.push({ ok: false, text: `${c.type} ${c.url ?? c.path}: ${String(e.message ?? e).slice(0, 120)}` }); }
  }
  return results;
}
