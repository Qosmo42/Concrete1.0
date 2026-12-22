# Supreme Roofing Studio — index

**Product:** Supreme Roofing Studio  
**Company:** Supreme Roofing LLC · Palatine, IL · IL license #104.018326 · (847) 787-7363  
**Timezone:** America/Chicago  
**App:** http://127.0.0.1:9920/  
**n8n (tag `supreme-roofing` only):** http://127.0.0.1:5678/  
**Index version:** 2026-12-21 (12 minds v=31)

The product UI is in **English**. These documents use the same screen names.

**Obsidian:** `docs/obsidian/` copies into `Documents\NOVA_Obsidian_Vault` (hub: Supreme Roofing Index). Snapshot zip: Desktop `ezantips.zip`.

## Start here

| If you need… | Open |
|---|---|
| Day-to-day operation | [User manual](USER-MANUAL.md) · Word: [USER-MANUAL.docx](USER-MANUAL.docx) |
| How the system is built | [Blueprint](BLUEPRINT.md) |
| Full product (what it is / is not) | [PRD 00 · Product](prd/00-product.md) |
| CRM, DNC, inspections | [PRD 01 · CRM spine](prd/01-crm-spine.md) |
| Plan, Build, 14 fields, pieces | [PRD 02 · Marketing studio](prd/02-marketing-studio.md) |
| Line, timer, posted | [PRD 03 · Posting queue](prd/03-posting-queue.md) |
| n8n marketing minds | [PRD 04 · Marketing minds](prd/04-n8n-marketing-minds.md) |
| Memory, `db.json`, MCP | [PRD 05 · Data and memory](prd/05-data-memory-mcp.md) |
| Lead hunt (APIs + Playwright) | [PRD 06 · Lead sessions](prd/06-leads.md) |
| Inspection photos → report | [PRD 07 · Photo report](prd/07-photo-report.md) |

## App map

| Route | Screen | Purpose |
|---|---|---|
| `#/dashboard` | Dashboard | Live commercial pipeline and spine |
| `#/conversations` | Conversations | Threads (log only — no live SMS/email) |
| `#/calendars` | Calendars | Inspection appointments |
| `#/contacts` | Contacts | Contact record + DNC |
| `#/leads` | Leads | Hunt public commercial accounts; Accept → CRM |
| `#/opportunities` | Opportunities | Pipeline New Lead → Won/Lost |
| `#/marketing` | Marketing | Plan / Build / week / Recut from reviewer |
| `#/marketing/queue` | Posting queue | Line + Chicago timer |
| `#/automation` | Marketing minds | The 12 n8n minds |
| `#/sites` | Sites | Public form `/book` |
| `#/reputation` | Reputation | Ask for a review (Google is not connected) |
| `#/reporting` | Reporting | Real counts, n8n digest |
| `#/connectors` | Connectors | Keys, n8n, custom/local APIs (`#/settings` redirects here) |

## Canonical marketing flow

Plan → Build → Approve or Discard → Posting queue → Automate (n8n minds) → **Turn on** (nothing publishes until that button).

## Rules that always win

1. DNC overrides lists, tags, and storms.
2. Setter conversion = `Yes — inspection` only.
3. Live publish: Instagram, TikTok, YouTube. No LinkedIn / Facebook / Telegram.
4. Do not invent customers, reviews, completed jobs, or revenue.
5. Stripe and Google Business are **not** connected.
6. This product’s n8n uses **only** workflows tagged `supreme-roofing`. Do not touch Supreme Adjusting Marketing AI.
7. The book lives in `data/db.json` on this machine. n8n asks over HTTP; it does not store the CRM.
