# Configuring a project

A project is a folder:

```
projects/my-site/
  project.json      required   what to test and how
  archetypes.mjs    required   the kinds of people that visit it
  guard.mjs         optional   custom code that answers requests instead of your server
```

`node bin/farm.mjs init my-site` creates it from [`examples/demo`](../examples/demo). Everything under `projects/` is git-ignored, so your private projects never end up in a public repo. A project may also live anywhere else: pass its path (`node bin/farm.mjs run ../somewhere/my-site`).

## `project.json`

Any string may use `${VAR}` or `${VAR:-default}`, replaced from the environment when the project is loaded (and `${projectDir}`). A missing variable without a default is a clear error. Use it for addresses and paths instead of hard-coding them:

```json
{ "baseUrl": "${SITE_URL:-http://localhost:3000}", "preflight": [{ "type": "envFile", "path": "${SITE_REPO}/.env.local", "key": "DATABASE_URL" }] }
```

### Basics

| Field | Default | Meaning |
|---|---|---|
| `name` | **required** | Human name, shown in the report. |
| `baseUrl` | **required** | Where the site is, e.g. `http://localhost:3000`. |
| `id` | folder name | Name of the runs folder (`runs/<id>/`). |
| `entryPath` | `"/"` | Where every agent starts. |
| `language` | `"en"` | Language of the prompts and the report (`en`, `es`; see `src/i18n`). |
| `mainLanguage` | most common persona language | Persona language that is *not* reported as "other language". |
| `urlLanguages` | `["es","en","fr","de","pt","it"]` | Language prefixes your URLs use (`/es/…`), for the "landing language" measurement and the `urlChangedLang` milestone. |
| `visitorIntro` | – | What a person knows when they arrive ("You heard about X, a site that…"). Keep it vague: they should discover the rest. |
| `focus` | – | What the team most wants learned (string or list), e.g. `["is the design of the forms consistent", "do teenagers feel the site is for them"]`. Added to every agent's instructions; they still behave like real visitors. |
| `productContext` | – | Facts for the analyst: what the product is and its declared target audience. |
| `groups` | group id | Readable names of the groups in your archetypes: `{ "cooks": "Home cooks" }`, or per language `{ "cooks": { "en": "Home cooks", "es": "Cocineros" } }`. |
| `a11y` | none | How many people get each accessibility need: `{ "screenreader": 2, "keyboard": 2, "lowvision": 1, "lowvision400": 1, "motor": 1, "dyslexia": 1, "cognitive": 1, "vestibular": 1 }`. They are spread across groups, only among archetypes with `a11yOk: true`. |
| `testData` | `{ "emailDomain": "example.com", "password": "Test-Password-2026!" }` | Fictitious data personas type into forms when *they* sign up. Keep a reserved domain (`example.com`). Logged-in agents use the real test accounts of `auth` (below). |
| `seed` | `20261220` | Seed of the persona generator (override per run with `--seed`). Same seed + same archetypes = same people. |

### Brain, limits and prices

| Field | Default | Meaning |
|---|---|---|
| `model` | `claude-haiku-5-5` | Model for the agents. Use the cheapest one that follows the JSON format reliably. |
| `analysisModel` | `claude-sonnet-5-5` | Model for the report's analysis. |
| `maxSteps` | `14` | Maximum steps per agent. |
| `defaults` | `{ n: 100, concurrency: 6, budgetUsd: 5, perAgentBudgetUsd: 0.25 }` | Defaults for `--n`, `--concurrency`, `--budget`, and the per-agent cap. |
| `pricing` | – | Only for `FARM_BACKEND=anthropic-api`: `{ "<model>": { "in": <USD per million input tokens>, "out": <USD per million output tokens> } }`. Not needed with `claude-cli`. |

### Safety

See [Safety in the README](../README.md#safety). In short:

| Field | Default | Meaning |
|---|---|---|
| `ownershipConfirmed` | `false` | Required when `baseUrl` is not a local address. Set it only for sites you own or have permission to test. |
| `allowedOrigins` | `[origin of baseUrl]` | The only origins agents can load. Add your API/CDN origins if they live elsewhere. |
| `writes` | `"simulate"` | `"simulate"`: every request that writes is answered by the guard. `"allow"`: let them through (only if you know what you are doing). |
| `simulate` | `[]` | Rules for how to answer writes (below). |
| `allowWritePaths` | `[]` | Regexes of paths whose writes are harmless (a search `POST`, a GraphQL read…) and go to the real server. |
| `guard` | – | Path to a JS module for logic rules cannot express (below). |
| `preflight` | `[]` | Checks that must pass before anything launches (below). |
| `hideSelectors` | `[]` | CSS selectors hidden from screenshots and measurements (e.g. a framework's dev indicator: `"nextjs-portal"`). |

**`simulate` rules** are checked in order; the first match answers instead of your server:

```json
"simulate": [
  { "method": "POST", "pathRegex": "^/api/signup$", "status": 200, "json": { "ok": true } },
  { "method": ["POST", "PUT"], "pathRegex": "^/api/orders", "status": 201, "body": "created" }
]
```

`method` is one method, a list, or `"*"`. Respond with `json` or a plain `body`.

**`guard.mjs`** runs first and wins over rules. It exports `simulate(request)` (a Playwright [`Request`](https://playwright.dev/docs/api/class-request)) and returns `null` to let the request continue down the chain, or `{ status, json }` / `{ status, body }` to answer it:

```js
export function simulate(request) {
  const url = new URL(request.url());
  if (request.method() === "POST" && url.pathname === "/api/login") return { status: 401, json: { error: "Wrong email or password." } };
  return null;
}
```

Everything the guard answers, and every blocked foreign origin, appears in the report (passwords, tokens and card fields are masked).

**`preflight`** checks run in order; if any fails, nothing starts:

```json
"preflight": [
  { "type": "http", "url": "http://localhost:3000/", "expectStatus": [200, 308] },
  { "type": "envFile", "path": ".env.local", "key": "DATABASE_URL", "mustContain": "my-dev-branch-host", "note": "dev database" },
  { "type": "envFile", "path": ".env.local", "key": "DATABASE_URL", "mustNotContain": "my-production-host" }
]
```

`envFile` reads the key from a dotenv file, relative paths are relative to the project folder, and **only the host is ever printed**, never the credentials.

### Login and test accounts (`auth`)

By default agents arrive as anonymous visitors. To let them explore the parts of the app that need a login, add an `auth` block. The farm signs in **once per account** before any agent starts, keeps the session **in memory only** (never on disk, never in the report), and gives each agent a copy of the session of the account it is assigned. If a login fails, nothing else starts and the error never shows the password.

```json
"auth": {
  "login": { "path": "/login", "usernameSelector": "#email", "passwordSelector": "#password", "submitSelector": "button[type=submit]", "successUrlRegex": "^/dashboard" },
  "accounts": [
    { "id": "customer", "label": "Customer", "username": "${FARM_USER}", "password": "${FARM_PASS}", "share": 3 },
    { "id": "admin",    "label": "Admin",    "storageState": "admin.state.json" }
  ],
  "anonymousShare": 0.2,
  "httpCredentials": { "username": "${STAGING_USER}", "password": "${STAGING_PASS}" },
  "extraHTTPHeaders": { "x-staging-key": "${STAGING_KEY}" }
}
```

| Field | Meaning |
|---|---|
| `accounts[].id` / `label` | Id (used by archetypes and the report) and a readable role shown to the agent ("signed in as a Customer"). `none` is reserved. |
| `accounts[].username` / `password` | Test account credentials. **Always `${ENV_VAR}`**, never the literal value (see below). |
| `accounts[].storageState` | Alternative to username/password: a Playwright session file (relative to the project folder), for SSO, 2FA or captchas the farm cannot type. Create it with `npx playwright codegen --save-storage=admin.state.json <url>` (log in by hand, close the window) and keep it out of git. |
| `accounts[].share` | Weight when sharing accounts among people (default 1). Archetypes can pin an account instead: `account: "admin"` (or `"none"` for logged out). |
| `accounts[].login` | Per-account override of the shared `login`. |
| `login.type` | `"form"` (default): opens `login.path` and fills the form like a person. Selectors are guessed (email/user input, password input, submit button) unless you give `usernameSelector`, `passwordSelector`, `submitSelector`. Success is "left the login page", or `successUrlRegex` (tested on path + query), or `successSelector`; `failureSelector` makes a wrong password fail fast. |
| | `"request"`: posts the credentials to an API: `{ "type": "request", "url": "/api/login", "method": "POST", "json": { "email": "{{username}}", "password": "{{password}}" }, "expectStatus": [200], "tokenJsonPath": "data.token", "tokenHeader": "Authorization", "tokenPrefix": "Bearer " }`. Cookies are kept; the optional token is sent as a header on every request of the agents. |
| `anonymousShare` | Fraction (0–1) of people who stay logged out, so the public face is still tested. Default 0. |
| `httpCredentials`, `extraHTTPHeaders` | Protection in front of the site (basic auth, a staging key). Applied to every agent, only for the site's own origin (credentials) and allowed origins. |

**Safety.** The login itself is the only thing allowed to write to the real server (it may create a session or update "last login"); origins stay restricted. Everything the agents do afterwards (forms, checkout, profile changes…) is still simulated by the guard, and `check` signs in once with each account so a wrong password is found before spending anything. Use **dedicated test accounts** in a dev or staging environment, with no real data and the least privilege that still lets the agents see the screens you want tested. Keep passwords in environment variables (`export FARM_PASS=…`), never in `project.json`, chat or git, and add any `*.state.json` to `.gitignore`.

**Limits.** All agents of an account share one session: if the site allows a single session per user, or the session expires during the run, later agents will find themselves logged out (use more accounts, or a longer session on staging). Sessions that need 2FA or captcha need a `storageState`. Because writes are simulated, a flow like "change my password" is not really executed.

### Milestones (the funnel)

Each milestone is a yes/no per person ("did they ever reach it?") and becomes a row of the report's funnel. Give it an `id`, a `label` and **one** detector:

| Detector | True when… |
|---|---|
| `urlRegex` | the person visited a path matching the regex (`"/pricing"`) |
| `textRegex` | a page they saw contained text matching the regex (case-insensitive) |
| `clickRegex` | they clicked an element whose name matches |
| `simulatedRegex` | a write to a matching path was simulated by the guard (i.e. they submitted a form) |
| `urlChangedLang` | they ended up on a different language prefix than they started |

## `archetypes.mjs`

Exports `archetypes` (array) and, optionally, `a11yProfiles`.

```js
export const archetypes = [{
  id: "home-cook",           // unique
  group: "home-cooks",       // how the report splits results; names in project.json "groups"
  label: "Home cook",        // shown in tables
  fit: "primario",           // primario | secundario | fuera  = inside / near / outside your declared audience
  count: 8,                  // how many people of this kind (the total of all counts = size of the farm)
  age: [24, 65],
  langs: { en: 1 },          // language weights: es en fr de pt it
  devices: { mobile: 0.6, desktop: 0.4 },
  tech: [2, 4], patience: [2, 4],   // 1–5 ranges
  account: "customer",       // optional: log these people in with this `auth` account ("none" = logged out)
  finePrint: 0.1,            // optional, 0-1: chance that this person reads the privacy policy / terms (default 0.25 if tech reaches 4-5, else 0.05)
  a11yOk: true,              // may receive an accessibility need
  arrival: ["a friend sent you the link"],         // the generator picks one of each list
  goals: ["find out whether it is free"],
  concerns: ["that it costs money", "that it asks for too much data"],   // picks 3
  background: ["You cook for a family of four."],
  quirk: ["You read only the headings."],
}];
```

Write the text lists in the language of the project (`language`): the agent reads them as its own character sheet. `fit: "fuera"` is valuable: it shows whether people outside your target feel excluded or confused.

### Custom accessibility needs

The defaults come from the language pack. To define your own, export `a11yProfiles` (the `a11y` counts in `project.json` are then ignored):

```js
export const a11yProfiles = [
  { mode: "screenreader", label: "Screen reader user", count: 3, note: "You cannot see the screen. …" },
  { mode: "lowvision", label: "Low vision (200 % zoom)", count: 2, zoom: 2, note: "…" },
];
```

`mode` is interpreted by the harness: `screenreader` (the agent only gets the accessibility tree), `keyboard` (no clicking; sees whether the focus indicator is visible), `motor` (sees target sizes), `lowvision` / `lowvision400` (use `zoom`; are told about tiny text). Other modes (`dyslexia`, `cognitive`, `vestibular` with `reducedMotion: true`…) only change the character sheet and the browser preferences.

## Environment variables

| Variable | Meaning |
|---|---|
| `FARM_BACKEND` | `claude-cli` (default), `anthropic-api`, `mock` |
| `FARM_ANTHROPIC_API_KEY` | Key for `anthropic-api` (only from the environment) |
| `FARM_PRICES` | JSON `{ "<model>": { "in": …, "out": … } }`, USD per million tokens |
| `FARM_EFFORT` | `low` (default) \| `medium` \| `high`: how much each step thinks |
| `FARM_RUNS_DIR` | Where runs are saved (default `./runs`) |
| `CLAUDE_BIN` | Path to the `claude` executable |
| `FARM_VERBOSE` | `1` prints the progress log to the terminal |
| `FARM_MAX_TOKENS` | Output cap per call in `anthropic-api` mode |

## Run folder

```
runs/<project>/<run>/
  profiles.json
  progress.log
  agents/<id>/result.json        everything one agent did: steps, findings, measurements, verdict, usage
  agents/<id>/shots/NN.jpg       one screenshot per step
  informe/                       informe.html · informe.md · hallazgos.csv · agentes.csv · datos.json
  run-summary.json · estimate.json (pilot)
```
