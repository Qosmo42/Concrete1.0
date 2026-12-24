# Web Testing Agent Farm

**Simulated people browse your website and tell you what is broken, confusing or untrustworthy.**

Agent Farm builds a "farm" of personas (a rushed student, a sceptical journalist, a retired teacher on a phone, a screen-reader user, someone on a slow connection…). Each one opens your site in its own Playwright browser, looks at the page, decides what to do like that person would, and writes down what goes wrong. At the end an analyst model merges all the findings into one prioritised report.

It works with **any website** (yours, locally or in staging). One project = one folder with a `project.json` and a list of persona archetypes.

> 🇪🇸 [Leer en español](README.es.md)

## What you get

- **N reproducible personas** (fixed seed) from your archetypes: age, language, device, technical level, patience, goal, worries, quirks, and cross-cutting accessibility needs.
- **One real browser per persona**: phone emulation, browser language, dark mode, slow 3G, 200 % / 400 % zoom, reduced motion, keyboard-only, screen-reader view.
- **A look → think → act loop**: the agent sees the page text and numbered clickable elements, picks one action, logs findings (bug, confusion, accessibility, content, trust, performance, mobile, positive, idea; severity 1–4) and finally says whether it understood the product, would come back, would recommend or pay, and why it left.
- **Automatic measurements on every page**: axe-core (WCAG), console and network errors, horizontal overflow, small touch targets, unnamed controls, missing alt text, tiny text, load times.
- **A joint report**: priorities P0–P3 with reach ("7 of 100 people, mostly mobile"), recommendation, evidence and screenshots; results by profile type, device, language, age and accessibility; a conversion funnel; quotes. Files: `informe.html`, `informe.md`, `hallazgos.csv`, `agentes.csv`, `datos.json`.
- **Reports and prompts in English or Spanish** (`"language"` in `project.json`; adding a language is one file).

## Quick start (free, 2 minutes)

You need Node.js 20+. This first run uses a built-in **mock brain**, so it costs nothing and needs no account.

```bash
git clone https://github.com/raulpfo/web-testing-agent-farm.git && cd web-testing-agent-farm
npm install
npx playwright install chromium        # one-time download of the browser

npm run demo-site &                    # a tiny fake site with planted flaws, on http://localhost:4173
FARM_BACKEND=mock node bin/farm.mjs check demo
FARM_BACKEND=mock node bin/farm.mjs run demo --run try-1
FARM_BACKEND=mock node bin/farm.mjs report demo --run try-1
open runs/demo/try-1/informe/informe.html      # (xdg-open on Linux)
```

With the mock brain the *answers* are canned, but everything else is real: the browsers, the guard, axe-core, the report. You will see axe find the planted flaws (missing `alt`, low contrast, unlabeled field…).

To use a **real brain** drop `FARM_BACKEND=mock` (see [The brain](#the-brain-where-the-tokens-come-from)). Do a small [pilot](#cost) first.

## Use it as a Claude skill (Claude Code plugin)

The repository is also a Claude Code plugin with one skill. Install it and ask Claude *"test my site with a farm of agents"*: it first **asks you** about your audience, where the app is exposed, test accounts/keys, and how many agents to create and run in parallel; then it creates the project in **your** repo, reads your code to write the personas, runs the safety checks and a pilot, **asks you before spending**, runs the farm and summarises the report.

```text
/plugin marketplace add raulpfo/web-testing-agent-farm
/plugin install web-testing-agent-farm@web-testing-agent-farm
```

Then, in your web project: *"use the web-testing-agent-farm skill to test http://localhost:3000"* (or `/web-testing-agent-farm:web-testing-agent-farm`). To try it from a local clone without installing: `claude --plugin-dir ./web-testing-agent-farm`.

Your projects and run results live in your own repo (`./agent-farm/`), never inside the plugin folder, so updating the plugin never deletes them. The first run does a one-time `npm install` and Chromium download.

**Updating:** the plugin only changes when its version changes. If the skill seems not to ask its opening questions, you probably have an old copy: run `/plugin marketplace update web-testing-agent-farm` and then `/plugin update web-testing-agent-farm@web-testing-agent-farm`, and restart Claude Code.

## Test your own site

```bash
node bin/farm.mjs init my-site          # creates ./projects/my-site from the example (private: git-ignored)
$EDITOR projects/my-site/project.json   # baseUrl, name, what a visitor knows, milestones…
$EDITOR projects/my-site/archetypes.mjs # who visits your site
node bin/farm.mjs check my-site         # safety checks: site up, brain available, right database…
node bin/farm.mjs profiles my-site      # preview the personas (free, no browser)
node bin/farm.mjs pilot my-site --n 6   # small real run + time and cost estimate for the full run
node bin/farm.mjs run my-site --n 100 --concurrency 6 --budget 5
node bin/farm.mjs report my-site --run <run-id>
```

`<project>` can also be a **path** to a folder anywhere on disk: `node bin/farm.mjs run ../my-company/farm/shop`.

A run can be **resumed** (same `--run`, finished agents are skipped) and **stopped** by creating a file named `STOP` inside `runs/<project>/<run>/`. Runs are saved in `./runs`, or wherever `FARM_RUNS_DIR` points.

Full reference of `project.json` and `archetypes.mjs`: **[docs/CONFIG.md](docs/CONFIG.md)**.

## Safety

The farm opens many automated browsers and fills in forms. Safety rules are enforced **in code**, not by trusting the agents:

| Rule | What it does |
|---|---|
| **Only sites you own** | Anything that is not a local address (`localhost`, `127.x`, `192.168.x`, `*.test`…) is refused unless you set `"ownershipConfirmed": true`. **Only run it against sites you own or have permission to test.** |
| **Allowed origins** | Agents can only visit `allowedOrigins` (default: your `baseUrl`). Anything else is blocked and listed in the report. |
| **Logged-in agents** | Add an `auth` block with test accounts (form or API login, or a saved Playwright session for SSO/2FA): the farm signs in once per account, keeps the session in memory only, and each agent starts logged in with the role it is given. Passwords come from environment variables, never from files. Only the login itself writes to the server. See [`docs/CONFIG.md`](docs/CONFIG.md#login-and-test-accounts-auth). |
| **Writes are simulated by default** | Any `POST`/`PUT`/`PATCH`/`DELETE` is answered by the guard, not by your server: no emails sent, no accounts created, no cards charged, no rows written, no shared-IP rate limit exhausted. You decide per path what is answered how (`simulate` rules, a custom `guard.mjs`) or let harmless writes through (`allowWritePaths`). `"writes": "allow"` switches this off. |
| **Pre-flight checks** | Before anything starts, `check` verifies the server answers and, for example, that `.env.local` points at your **development** database and not production. If a check fails, nothing is launched. Secrets are never printed (only the host). |
| **Fake data** | Forms get fictitious data (`@example.com` is a reserved domain with no mailbox). Passwords are masked in the report data. |
| **Budgets** | `--budget` caps the spend of a run; a per-agent cap stops runaway agents. |

The farm never edits your site's code and never uploads anything except to the model provider you choose (see below).

> **Privacy:** with a real brain, the *text of every page the agents see* is sent to the model provider (Anthropic). Don't point it at pages that show real customer data.

## Cost

**Short version:** a complete study of 100 agents cost about **3 USD** in our measured run, and most of it (about three quarters) is the final analysis report, not the agents. You can see an estimate of the agents' part *before* spending.

### What costs money

Every agent step is one model call that contains the persona card, the last 8 steps and the current page (text plus numbered elements, ~2,600 characters of text at most). An agent takes up to `maxSteps` steps (default 14; real agents average 5–10 because they stop when they have what they wanted), plus one final call for their assessment.

```
cost of the agents  ≈  agents × calls per agent × (input tokens × input price + output tokens × output price)
cost of the report  ≈  ~12 calls to a larger model (analysisModel), cost grows with the number of findings
```

### What it cost in practice

Measured with the default setup (`claude -p`, a Haiku-class model for agents, a Sonnet-class model for the report):

| Measurement | Result |
|---|---|
| One agent | ~10–12 calls on the demo site, 5–6 on a local app; ~20–30k input and ~6k output tokens; **≈ 0.006–0.007 USD** and 1–2 minutes |
| A full run of 100 agents (real site, same setup) | 756 calls, **0.72 USD**, 22 minutes with 8 in parallel |
| Report, 2 agents | 4 calls, **0.24 USD** |
| Report, 6 agents | 7 calls, **0.58 USD** |
| Report, 100 agents (2,050 findings) | 11 calls, **2.41 USD** |
| **A whole study: 100 agents + report** | **≈ 3.1 USD** (0.72 agents + 2.41 report), about 25 minutes |

The report costs far more per call because it sends all the findings to a larger model, and it grows with the number of findings (2,050 in the 100-agent run); it is the part to watch. **Always run `pilot` first**: it runs a few agents and prints a projection (tokens, USD, minutes) for the full run. If you only want statistics, `report --no-llm` builds the tables, funnel, axe results and screenshots **for free**.

### How to keep it low

| Lever | Effect |
|---|---|
| `--n` | Number of agents. Start with 6–15. |
| `maxSteps` / `--steps` | Cap on steps per agent (default 14). |
| `model` / `analysisModel` | Use the smallest model that follows the JSON format for agents; spend more only on the analysis. |
| `--budget <usd>` | Hard cap for a run (default 5 USD): no new agent starts once exceeded. Each agent also has its own cap (0.25 USD). |
| `FARM_EFFORT=low` | Default. How much each step "thinks". |
| `report --no-llm` | Free report without the analyst model. |
| `FARM_BACKEND=mock` | Free dry runs of the whole pipeline. |

`--concurrency` changes how fast it finishes and how likely you are to hit rate limits, **not** how much it costs.

### Who pays: your subscription or your API key

- **`claude-cli` backend (default):** uses the Claude Code login already on your machine. Each call reports an *equivalent* dollar cost. If you log in with a subscription it is not billed per token but it **counts against your usage limits** (100 agents is a lot of calls: use a pilot to see). If you log in with an API key, it is billed to that key.
- **`anthropic-api` backend:** billed to your API key. You must give a price per model so budgets can be enforced; the farm never assumes prices because they change (check <https://www.anthropic.com/pricing>):

```bash
export FARM_BACKEND=anthropic-api
export FARM_ANTHROPIC_API_KEY=...        # read only from the environment, never from a file
export FARM_PRICES='{"claude-haiku-5-5":{"in":1,"out":5},"claude-sonnet-5-5":{"in":3,"out":15}}'   # $ per million tokens: YOUR numbers
```

(or `"pricing"` in `project.json`).

## The brain: where the tokens come from

| `FARM_BACKEND` | What it is |
|---|---|
| `claude-cli` (default) | Runs `claude -p` (Claude Code, non-interactive) with **no tools and no project context**, in an empty temp folder. No API key needed; uses your logged-in Claude. |
| `anthropic-api` | Calls the Anthropic Messages API directly. Needs `FARM_ANTHROPIC_API_KEY` and prices (see above). |
| `mock` | No network, canned answers, zero cost. For trying the pipeline and for the test suite. |

Other environment variables: `FARM_EFFORT` (`low`|`medium`|`high`, default `low`), `FARM_RUNS_DIR`, `CLAUDE_BIN` (path to `claude`), `FARM_VERBOSE=1` (print progress), `FARM_MAX_TOKENS` (API output cap).

## How it works

```
profiles   archetypes + seed ──► N personas (name, age, language, device, needs, goal, worries…)
agent      launch a browser for the persona ──► repeat: observe page → model decides → act
guard      every request passes the guard: foreign origin? write? ──► blocked / simulated / allowed
report     findings + measurements ──► analyst model groups by segment ──► priorities, evidence, screenshots
```

Accessibility modes: screen reader (the agent only receives the accessibility tree), keyboard only (no clicks; sees whether there is a focus indicator), low vision (200 % / 400 % zoom), tremor (sees target sizes), dyslexia, ADHD, motion sensitivity.

### Project layout

```
bin/farm.mjs              command line
src/profiles.mjs          persona generator (fixed seed)
src/agent.mjs             agent loop + one browser per persona
src/observe.mjs           page → text, numbered elements and measurements (axe…)
src/guard.mjs             safety guard (origins, simulated writes)
src/llm.mjs               claude -p / Anthropic API / mock
src/runner.mjs            parallelism, resume, stop, budget
src/report.mjs            joint analysis → HTML / Markdown / CSV
src/project.mjs           project loading, ${ENV} substitution, validation
src/preflight.mjs         safety checks before launching
src/i18n/                 prompt and report texts per language (en, es)
.claude-plugin/           Claude Code plugin + marketplace manifests
skills/                   the Claude skill (SKILL.md)
examples/demo/            example project (config + archetypes)
examples/demo-site/       a tiny fake site with planted flaws
projects/                 YOUR projects (git-ignored)
runs/<project>/<run>/     agents/<id>/{result.json,shots/*.jpg} · informe/ · progress.log
test/                     npm test (free, uses the mock brain)
```

## Limits worth remembering

- The personas are **simulated by a language model**: they find failures, confusions and gaps quickly and at scale, but they **do not measure real purchase intent** and do not replace tests with real users.
- Agents read text and structure, not pixels: visual design, colour and contrast are covered by the automatic measurements (axe), not by their opinion.
- What an agent claims is a **hypothesis**: verify each serious finding on the site before acting. (During development a false positive of the harness itself was caught this way.)
- In development servers (`next dev`…) the first load of each page compiles and is slow: load times are not production times.
- Payments, email and logged-in areas are not exercised: the guard simulates them, or the agents cannot get past sign-up.

## Development

```bash
npm test      # free: unit tests + a complete end-to-end run with the mock brain (needs the Chromium download above)
```

The JSON that agents and the report exchange (`tipo`, `gravedad`, `accion`, `veredicto`…) uses Spanish keys for historical reasons. They are a stable wire format shared by all languages, and runs already saved on disk keep working, so they are not translated; only the text people read is.

Adding a language: copy `src/i18n/en.mjs` to `src/i18n/<code>.mjs`, translate it, register it in `src/i18n/index.mjs`.

## License

[MIT](LICENSE): free to use, copy, modify and distribute, including commercially.
