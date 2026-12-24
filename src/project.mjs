// Per-project configuration: where a project lives, how project.json is read, defaults, validation and scaffolding.
//
// A project is a folder with:
//   project.json    required   what to test and how (see docs/CONFIG.md)
//   archetypes.mjs  required   the kinds of people that visit it
//   guard.mjs       optional   custom code that answers requests instead of the server (see docs/CONFIG.md → "Safety")
//
// `farm <command> <project>` accepts a project NAME (looked up in ./projects, then ./examples) or a PATH to a project folder.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { getText } from "./i18n/index.mjs";
import { validateAuth } from "./auth.mjs";

export const DEFAULTS = {
  entryPath: "/",
  language: "en",
  maxSteps: 14,
  model: "claude-haiku-5-5",
  analysisModel: "claude-sonnet-5-5",
  writes: "simulate",
  urlLanguages: ["es", "en", "fr", "de", "pt", "it"],
  testData: { emailDomain: "example.com", password: "Test-Password-2026!" },
  defaults: { n: 100, concurrency: 6, budgetUsd: 5, perAgentBudgetUsd: 0.25 },
};

/** Finds the project folder for a name or a path. */
export function resolveProjectDir(root, ref) {
  if (!ref) throw new Error("Missing project name or path.");
  const looksLikePath = ref.includes("/") || ref.includes(path.sep) || ref.startsWith(".") || ref.startsWith("~");
  const candidates = looksLikePath
    ? [path.resolve(ref.replace(/^~(?=$|\/)/, process.env.HOME ?? "~"))]
    : [path.join(root, "projects", ref), path.join(root, "examples", ref)];
  for (const dir of candidates) if (fs.existsSync(path.join(dir, "project.json"))) return dir;
  throw new Error(`Project "${ref}" not found. Looked for project.json in: ${candidates.join(", ")}. Create one with: node bin/farm.mjs init ${ref}`);
}

/** Lists the project names available (own projects first, then examples). */
export function listProjects(root) {
  const out = [];
  for (const base of ["projects", "examples"]) {
    const dir = path.join(root, base);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) if (fs.existsSync(path.join(dir, name, "project.json"))) out.push(base === "examples" ? `${name} (example)` : name);
  }
  return out;
}

/** Replaces ${VAR} and ${VAR:-default} in every string of the config (and ${projectDir}). */
function interpolate(value, env, projectDir, where = "project.json") {
  if (typeof value === "string") {
    return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g, (_, name, def) => {
      if (name === "projectDir") return projectDir;
      if (env[name] !== undefined && env[name] !== "") return env[name];
      if (def !== undefined) return def;
      throw new Error(`${where} uses \${${name}} but the environment variable ${name} is not set (use \${${name}:-default} to give it a default).`);
    });
  }
  if (Array.isArray(value)) return value.map((v, i) => interpolate(v, env, projectDir, `${where}[${i}]`));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolate(v, env, projectDir, `${where}.${k}`)]));
  return value;
}

export function isLocalHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return h === "localhost" || h === "::1" || h.endsWith(".localhost") || h.endsWith(".test") || h.endsWith(".local")
    || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
}

export function validateProject(p) {
  const errs = [];
  const need = (cond, msg) => { if (!cond) errs.push(msg); };
  need(typeof p.name === "string" && p.name, '"name" is required (a human name for the report).');
  let base = null;
  try { base = new URL(p.baseUrl); } catch { errs.push('"baseUrl" is required and must be a full URL, e.g. "http://localhost:3000".'); }
  need(p.language === undefined || /^[a-z]{2}$/.test(p.language), '"language" must be a 2-letter code ("en", "es"…).');
  need(!p.milestones || Array.isArray(p.milestones), '"milestones" must be a list.');
  for (const m of p.milestones ?? []) need(m.id && m.label, 'every milestone needs "id" and "label".');
  need(p.writes === "simulate" || p.writes === "allow", '"writes" must be "simulate" (default, safest) or "allow".');
  need(!p.simulate || Array.isArray(p.simulate), '"simulate" must be a list of rules.');
  for (const r of p.simulate ?? []) { try { new RegExp(r.pathRegex ?? ""); } catch { errs.push(`simulate rule has an invalid pathRegex: ${r.pathRegex}`); } }
  errs.push(...validateAuth(p.auth));
  // Safety: do not point the farm at someone else's server by accident.
  if (base) {
    const remote = [base.origin, ...(p.allowedOrigins ?? [])].filter((o) => { try { return !isLocalHost(new URL(o).hostname); } catch { return false; } });
    if (remote.length && !p.ownershipConfirmed) errs.push(`"${[...new Set(remote)].join(", ")}" is not a local address. The farm opens many automated browsers: only run it against sites you own or have permission to test, then set "ownershipConfirmed": true in project.json.`);
  }
  if (errs.length) throw new Error("Invalid project.json:\n- " + errs.join("\n- "));
}

/** Loads project.json (with defaults, ${ENV} substitution and validation) and the project's archetypes. */
export async function loadProject(root, ref, env = process.env) {
  const projectDir = resolveProjectDir(root, ref);
  const raw = JSON.parse(fs.readFileSync(path.join(projectDir, "project.json"), "utf8"));
  const cfg = interpolate(raw, env, projectDir);
  const project = {
    ...DEFAULTS, ...cfg,
    id: cfg.id ?? path.basename(projectDir),
    testData: { ...DEFAULTS.testData, ...(cfg.testData ?? {}) },
    defaults: { ...DEFAULTS.defaults, ...(cfg.defaults ?? {}) },
  };
  project.allowedOrigins ??= project.baseUrl ? [safeOrigin(project.baseUrl)] : [];
  validateProject(project);
  // Relative paths inside the project (guard module, env files) are relative to the project folder.
  project.preflight = (project.preflight ?? []).map((c) => (c.path ? { ...c, path: path.resolve(projectDir, c.path.replace(/^~(?=$|\/)/, process.env.HOME ?? "~")) } : c));
  const archFile = path.join(projectDir, "archetypes.mjs");
  if (!fs.existsSync(archFile)) throw new Error(`Missing ${archFile} (the kinds of people that visit the site).`);
  const mod = await import(pathToFileURL(archFile).href);
  if (!Array.isArray(mod.archetypes) || !mod.archetypes.length) throw new Error(`${archFile} must export a non-empty "archetypes" array.`);
  return { project, projectDir, archetypes: mod.archetypes, a11yProfiles: mod.a11yProfiles ?? defaultA11yProfiles(project) };
}

/** Accessibility needs from the language pack, with the counts chosen in project.json → "a11y" ({ "screenreader": 2, … }). */
export function defaultA11yProfiles(project) {
  const counts = project.a11y ?? {};
  return getText(project.language).a11yProfiles.map((p) => ({ ...p, count: Number(counts[p.mode] ?? 0) })).filter((p) => p.count > 0);
}

function safeOrigin(url) { try { return new URL(url).origin; } catch { return url; } }

/** Label for a group id: project.groups[id] can be a string or { en: "…", es: "…" }; falls back to a readable id. */
export function groupLabel(project, id, lang = "en") {
  const g = project.groups?.[id];
  if (typeof g === "string") return g;
  if (g && typeof g === "object") return g[lang] ?? g.en ?? Object.values(g)[0];
  return String(id).replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** Regex that detects a language prefix in a URL path ("/es/…", "/en"). Group 1 is the language. */
export function langRegex(project) {
  const langs = (project.urlLanguages ?? DEFAULTS.urlLanguages).filter((l) => /^[a-z]{2}$/.test(l));
  return new RegExp(`^/(${langs.join("|")})(/|$)`);
}

/** `farm init <name> [--dir <folder>]`: copies the example project into <folder>/<name> (default: ./projects/<name>). */
export function initProject(root, name, { template = "demo", dir = null } = {}) {
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name)) throw new Error("Project names may only contain letters, numbers, dots, dashes and underscores.");
  const from = path.join(root, "examples", template);
  const parent = dir ? path.resolve(dir) : path.join(root, "projects");
  const to = path.join(parent, name);
  if (fs.existsSync(to)) throw new Error(`${to} already exists.`);
  fs.mkdirSync(parent, { recursive: true });
  fs.cpSync(from, to, { recursive: true });
  const file = path.join(to, "project.json");
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  cfg.id = name; cfg.name = name;
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
  return to;
}
