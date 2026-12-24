// Logged-in agents. project.json → "auth" lets the farm sign in ONCE per test account before any agent starts, keep the
// resulting session in memory (never on disk, never in the report) and hand a copy of it to every agent that is assigned
// that account, so they can explore the parts of the app that need a login.
//
//   "auth": {
//     "httpCredentials": { "username": "${STAGING_USER}", "password": "${STAGING_PASS}" },   // HTTP basic auth in front of the site
//     "extraHTTPHeaders": { "x-staging-key": "${STAGING_KEY}" },                              // any header the site needs
//     "login": { "path": "/login", "usernameSelector": "#email", "passwordSelector": "#password", "submitSelector": "button[type=submit]",
//                "successUrlRegex": "^/dashboard", "successSelector": "[data-testid=user-menu]", "failureSelector": ".error" },
//     "accounts": [
//       { "id": "customer", "label": "Customer", "username": "${FARM_USER}", "password": "${FARM_PASS}", "share": 3 },
//       { "id": "admin",    "label": "Admin",    "storageState": "admin.state.json" }          // session saved by `playwright codegen --save-storage`
//     ],
//     "anonymousShare": 0.2            // fraction of agents that stay logged out (to test the public face). Default 0.
//   }
//
// Login types ("login.type", default "form"): "form" fills the login page like a person; "request" posts credentials to an API
// ({ "type": "request", "url": "/api/login", "json": { "email": "{{username}}", "password": "{{password}}" },
//    "tokenJsonPath": "data.token", "tokenHeader": "Authorization", "tokenPrefix": "Bearer " }). An account may carry its own "login".
// An archetype may pin its people to an account with `account: "admin"` (or "none" for logged out).
// The login requests are the ONLY writes that reach the real server; everything the agents do afterwards is still simulated.
import fs from "node:fs";
import path from "node:path";
import { installGuard } from "./guard.mjs";

const USER_SEL = 'input[autocomplete="username"], input[type="email"], input[name*="email" i], input[name*="user" i], input[name*="login" i], input[id*="email" i], input[id*="user" i], input[type="text"]';
const PASS_SEL = 'input[type="password"]';
const SUBMIT_SEL = 'button[type="submit"], input[type="submit"]';

export const hasAuth = (project) => !!(project.auth?.accounts?.length);

/** Validation messages for project.json → "auth" (empty when fine). Never includes secret values. */
export function validateAuth(auth) {
  const errs = [];
  if (!auth) return errs;
  const accounts = auth.accounts ?? [];
  if (!Array.isArray(accounts)) return ['"auth.accounts" must be a list.'];
  const ids = new Set();
  for (const a of accounts) {
    if (!a.id) { errs.push('every auth account needs an "id".'); continue; }
    if (ids.has(a.id) || a.id === "none") errs.push(`auth account id "${a.id}" is ${a.id === "none" ? 'reserved ("none" means logged out)' : "duplicated"}.`);
    ids.add(a.id);
    if (!a.storageState && !(a.username && a.password)) errs.push(`auth account "${a.id}" needs "username" and "password", or a "storageState" file.`);
    const login = { ...(auth.login ?? {}), ...(a.login ?? {}) };
    if (!a.storageState) {
      if (login.type === "request" && !login.url) errs.push(`auth account "${a.id}": a "request" login needs "login.url".`);
      if (login.successUrlRegex) { try { new RegExp(login.successUrlRegex); } catch { errs.push(`auth account "${a.id}": invalid login.successUrlRegex.`); } }
    }
  }
  if (auth.anonymousShare !== undefined && !(auth.anonymousShare >= 0 && auth.anonymousShare <= 1)) errs.push('"auth.anonymousShare" must be between 0 and 1.');
  if (auth.httpCredentials && !(auth.httpCredentials.username && auth.httpCredentials.password)) errs.push('"auth.httpCredentials" needs "username" and "password".');
  return errs;
}

/** Decides which account each person uses: archetype.account wins, else weighted round-robin, with `anonymousShare` logged out. */
export function assignAccounts(profiles, project, archetypes = []) {
  const accounts = project.auth?.accounts ?? [];
  if (!accounts.length) return profiles;
  const pinned = new Map(archetypes.filter((a) => a.account).map((a) => [a.id, a.account]));
  const cycle = accounts.flatMap((a) => Array(Math.max(1, Math.round(Number(a.share ?? 1)))).fill(a.id));
  const anon = Number(project.auth.anonymousShare ?? 0);
  let k = 0;
  profiles.forEach((p, i) => {
    const want = pinned.get(p.archetype);
    if (want) { p.account = want === "none" ? null : want; return; }
    const isAnon = Math.floor((i + 1) * anon) > Math.floor(i * anon);
    p.account = isAnon ? null : cycle[k++ % cycle.length];
  });
  for (const p of profiles) if (p.account && !accounts.some((a) => a.id === p.account)) throw new Error(`An archetype uses account "${p.account}" but project.json → auth.accounts has no such id.`);
  return profiles;
}

const getPath = (obj, p) => String(p).split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
const fill = (v, vars) => (typeof v === "string" ? v.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? "") : Array.isArray(v) ? v.map((x) => fill(x, vars)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, vars)])) : v);

async function formLogin(context, project, account, login) {
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const loginPath = login.path ?? "/login";
  await page.goto(new URL(loginPath, project.baseUrl).href, { waitUntil: "domcontentloaded", timeout: 45_000 });
  await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => {});
  await page.locator(login.usernameSelector ?? USER_SEL).first().fill(account.username);
  await page.locator(login.passwordSelector ?? PASS_SEL).first().fill(account.password);
  const submit = page.locator(login.submitSelector ?? SUBMIT_SEL).first();
  if (await submit.count()) await submit.click(); else await page.locator(login.passwordSelector ?? PASS_SEL).first().press("Enter");
  const failed = login.failureSelector ? page.waitForSelector(login.failureSelector, { state: "visible" }).then(() => "failure").catch(() => new Promise(() => {})) : new Promise(() => {});
  let ok;
  if (login.successSelector) ok = page.waitForSelector(login.successSelector, { state: "visible" }).then(() => "ok");
  else if (login.successUrlRegex) { const re = new RegExp(login.successUrlRegex); ok = page.waitForURL((u) => re.test(u.pathname + u.search), { timeout: 15_000 }).then(() => "ok"); }
  else ok = page.waitForURL((u) => u.pathname !== new URL(loginPath, project.baseUrl).pathname, { timeout: 15_000 }).then(() => "ok");
  const outcome = await Promise.race([ok, failed]).catch(() => "timeout");
  await page.waitForLoadState("load", { timeout: 5_000 }).catch(() => {});
  if (outcome !== "ok") throw new Error(outcome === "failure" ? "the site showed its login error" : "the page did not leave the login screen or show the success marker in 15 s (check the credentials, or set login.successSelector / successUrlRegex)");
  await page.close();
  return {};
}

async function requestLogin(context, project, account, login) {
  const vars = { username: account.username, password: account.password };
  const method = (login.method ?? "POST").toUpperCase();
  const res = await context.request.fetch(new URL(login.url, project.baseUrl).href, {
    method, headers: fill(login.headers ?? {}, vars), ...(login.json !== undefined ? { data: fill(login.json, vars) } : {}), ...(login.form ? { form: fill(login.form, vars) } : {}),
  });
  if (!(login.expectStatus ?? [200, 201, 202, 204, 302]).includes(res.status())) throw new Error(`the login request answered HTTP ${res.status()}`);
  const out = {};
  if (login.tokenJsonPath) {
    const token = getPath(await res.json().catch(() => null), login.tokenJsonPath);
    if (!token) throw new Error(`no token found at "${login.tokenJsonPath}" in the login response`);
    out.headers = { [login.tokenHeader ?? "Authorization"]: `${login.tokenPrefix ?? "Bearer "}${token}` };
  }
  return out;
}

/** Signs in once per account. Returns Map(accountId → { storageState, headers }). Throws a clear error; secrets are never printed. */
export async function authenticate(browser, project, projectDir, { only = null, log = () => {} } = {}) {
  const sessions = new Map();
  for (const account of project.auth?.accounts ?? []) {
    if (only && !only.has(account.id)) continue;
    if (account.storageState) {
      const file = path.resolve(projectDir, account.storageState);
      if (!fs.existsSync(file)) throw new Error(`auth account "${account.id}": storageState file not found (${file}). Create it with: npx playwright codegen --save-storage=<file> ${project.baseUrl}`);
      sessions.set(account.id, { storageState: JSON.parse(fs.readFileSync(file, "utf8")), headers: {} });
      log(`auth: "${account.id}" session loaded from file`);
      continue;
    }
    const login = { ...(project.auth.login ?? {}), ...(account.login ?? {}) };
    const context = await browser.newContext({ ignoreHTTPSErrors: true, ...baseOptions(project) });
    try {
      // Origins stay restricted and ONLY this scripted login may write to the real server.
      await installGuard(context, { ...project, writes: "allow", simulate: [], guard: undefined }, projectDir, []);
      const extra = login.type === "request" ? await requestLogin(context, project, account, login) : await formLogin(context, project, account, login);
      sessions.set(account.id, { storageState: await context.storageState(), headers: extra.headers ?? {} });
      log(`auth: signed in as account "${account.id}"`);
    } catch (e) {
      throw new Error(`Login failed for account "${account.id}": ${String(e.message ?? e).split("\n")[0].replaceAll(account.password ?? "\u0000", "***").slice(0, 200)}`);
    } finally { await context.close().catch(() => {}); }
  }
  return sessions;
}

/** Context options that every agent (and the login itself) needs for the site's own protection layer. */
export function baseOptions(project) {
  const a = project.auth ?? {};
  const o = {};
  if (a.httpCredentials) o.httpCredentials = { ...a.httpCredentials, origin: new URL(project.baseUrl).origin };
  if (a.extraHTTPHeaders) o.extraHTTPHeaders = { ...a.extraHTTPHeaders };
  return o;
}
