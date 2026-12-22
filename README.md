# Supreme Roofing Studio

Location OS for **Supreme Roofing LLC** (Palatine, IL · IL #104.018326).

Repo: **supremeRoofing**

- App: http://127.0.0.1:9920/
- n8n (tag `supreme-roofing` only): http://127.0.0.1:5678/
- Book: http://127.0.0.1:9920/book

## Run

Needs **Node.js 20+**. Copy env, then start Studio.

```bash
git clone https://github.com/polariceswiss/supremeRoofing.git
cd supremeRoofing
copy .env.example .env
```

Fill `.env` with your own keys. Never commit `.env`.

```bash
node tools/preview.mjs
```

Open http://127.0.0.1:9920/

Optional: Docker n8n on port 5678. Paste the n8n API key under **Connectors**, then **Automate**. Workflows must stay tagged `supreme-roofing`.

## Docs

Start at **[docs/INDEX.md](docs/INDEX.md)**.

| Doc | What |
|---|---|
| [User manual](docs/USER-MANUAL.md) | Operator. Word: [USER-MANUAL.docx](docs/USER-MANUAL.docx) |
| [Blueprint](docs/BLUEPRINT.md) | Architecture |
| [PRDs](docs/prd/) | Product, CRM, Marketing, Queue, n8n minds, data, leads |
| [Obsidian pack](docs/obsidian/) | Vault notes |

UI is English. Do not run this against Supreme Adjusting Marketing AI (9910/9911).

`.env` and `data/` stay local (keys, book, generated media). They are not in git.

## Tests

```bash
node --test tests/core.test.mjs tests/visual.test.mjs tests/crm.test.mjs tests/network-review.test.mjs tests/leads.test.mjs tests/photo-report.test.mjs
```
