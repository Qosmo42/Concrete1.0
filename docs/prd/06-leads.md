# PRD 06 — Lead sessions

**Status:** shipped (local)  
**UI:** `#/leads` · `#/leads/:sessionId`  
**API:** `/api/leads`, `/api/leads/:id/run`, `/api/leads/:id/candidates/:cid/fill|accept|skip`  
**Code:** `tools/leads.mjs` · `tools/preview.mjs` `handleLeads`

## Problem

The setter needs **named commercial accounts** in northwest Illinois, not invented people. Research APIs can find public companies. A browser must then read the cited page for missing phone, email, or address. Nothing goes on the CRM spine until Polar Accepts.

## What a session does

1. Polar writes a brief (city + who to find) and/or pastes public company URLs.
2. **Hunt** calls the copy/search engine (Perplexity when `PERPLEXITY_API_KEY` is set and `search: true`; otherwise the configured text connector).
3. Every candidate must carry a `sourceUrl`. No citation → dropped.
4. Phone, email, and address from the copy engine are **discarded**. Playwright (Microsoft Edge channel, then Chromium, then `fetch`) opens that URL and is the only source for those fields. If the page cannot be opened, the row is skipped.
5. DNC and existing CRM phones/companies win. LinkedIn, Facebook, Instagram, TikTok, and Google Maps URLs are blocked.
6. **Accept into CRM** requires a 10-digit public phone. Creates a contact `source: leads_session`, tag `Leads`, opportunity **New Lead**, assigned to the setter.
7. **Skip** keeps the row out of the book.

Playwright is optional. If browsers are not installed, Studio still hunts and fills via HTTP fetch.

## Territory

Illinois northwest suburbs (Palatine, Arlington Heights, Schaumburg, Rolling Meadows, and the list in `IL_CITIES`). Out-of-state rows are skipped.

## Honest gaps

- Does not scrape social networks or Maps.
- Does not invent a phone, email, person, or job count. Empty stays empty.
- Does not send SMS or email.
- Does not auto-dial. Accept is the only write to the spine.
- Live hunt quality depends on a search/copy connector being configured under **Connectors**.

## Acceptance

- [x] `#/leads` English UI: Hunt, Fill from page, Accept, Skip.
- [x] No candidate without a public source URL.
- [x] DNC phone → 409, not booked.
- [x] Duplicate phone/company → already in book, not a second contact.
- [x] Contacts smart filter **Lead sessions** (`source=leads_session`).
- [x] Tests LD-01…LD-05.
