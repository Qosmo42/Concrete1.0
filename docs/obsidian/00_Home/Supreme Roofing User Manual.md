---
title: Supreme Roofing User Manual
type: guide
status: active
area: supreme-roofing
created: 2026-12-20
updated: 2026-12-20
tags:
  - supreme-roofing
  - manual
  - operator
---

# User manual — Supreme Roofing Studio

**Supreme Roofing LLC** · Palatine, IL · IL #104.018326 · (847) 787-7363  
The app is in English. Button names match the screen.  
Date: December 20, 2026.

Always open: http://127.0.0.1:9920/  
If you do not see changes, hard refresh (`Ctrl+F5`) or add `?v=26` to the URL.

Hub: [[Supreme Roofing Index]] · Module: [[Module - Supreme Roofing Studio]]

---

## 1. What this is

One place for:

1. The commercial-roofing **CRM** (contacts, inspections, pipeline).
2. The **studio** for pieces (Plan, Build, Approve).
3. The **posting queue** with a Chicago timer.
4. The **marketing minds** team in n8n (tag `supreme-roofing`).
5. **Lead sessions** that find public commercial accounts (research API + Playwright).

The book is on this machine: `studio/data/db.json`. n8n is not the database; it asks Studio over HTTP.

**It does not:** take payment (Stripe is not connected), send live SMS/email, invent Google reviews, or publish to LinkedIn/Facebook/Telegram.

---

## 2. Start it

1. Studio: in the `studio` folder, `node tools/preview.mjs` → port **9920**.
2. n8n: Docker on **5678**. The green **n8n live** dot at top right confirms API + network.
3. **Connectors**: DeepSeek (copy), optional Perplexity (lead hunt), n8n API key, Publish Router. Test.

If n8n is down you can still Plan/Build locally; there will be no live publish and no Automate.

---

## 3. Sidebar tour

| Menu | What you see |
|------|--------------|
| Dashboard | Pipeline and spine events |
| Conversations | Threads (log only) |
| Calendars | Inspections |
| Contacts | Records. DNC always wins |
| **Leads** | Hunt public companies; Accept into CRM |
| Opportunities | New Lead → Won/Lost |
| **Marketing** | Week, Plan/Build, pieces |
| **Automation** | Marketing minds + n8n canvas |
| Sites | `/book` form |
| Reputation | Ask for a review (opens Google Search; no GBP) |
| Reporting | Real counts |
| Connectors | Keys, n8n, custom/local APIs |

---

## 4. Create a piece (Marketing)

1. **New piece**.
2. Choose **Plan** (fields, no art) or **Build** (art).
3. Channel: Instagram / TikTok / YouTube.
4. Brief; the engine writes the 14 fields in English.
5. Optional: Jobsite reference (real roof photo).
6. PNG still or MP4 reel. Provider.
7. **Run plan** or **Build piece**.

The 14 fields live on the right. Plan fills them through **n8n Prompt Architect**. Build uses them. They are not the approved caption. A banner under the photo says if Architect wrote the fields, or if n8n missed.

If you do not like a field: **Keep**, **Refresh**, **Another**, **Undo**. **Refresh plan** rewrites unlocked fields. **New take** makes a new piece from the same brief with a different angle. Caption has Refresh / Another / Undo too.

**This week** (empty composer) is the Mon–Sun posting board. Pills show what is connected (teal = on). **Install minds** puts the n8n team on this book; it does not turn the queue on.

---

## 5. Approve, Discard, publish now

Under the photo (stay visible if you Hide fields):

| Button | Effect |
|--------|--------|
| **View full size** | Open the still or reel close up (or tap the phone) |
| **Approve** | Hash. Ready for the queue or publish. Works after the piece is built. |
| **Discard** | Does not post. Leaves the line. Memory Reject |
| **Save copy** | Writes caption, brief, and 14 fields |
| **Run Prompt Architect** | Re-runs the n8n 14-field team on this piece |
| **Refresh plan** | Rewrites unlocked 14 fields + caption |
| **New take** | New piece, same brief, different focal point |
| **Delete piece** | Confirm, then remove it from the book |

Right dock, after Approve:

| Button | Effect |
|--------|--------|
| **Add to posting queue** | Enters the line (requires Approve) |
| **Publish instagram** (or TT/YT) | Fire **now** to Publish Router |
| **To CRM** | Creates an opp on the spine |

If you change copy after Approve, approve again. Caption edits save when you leave the box or press Save copy.

---

## 6. Posting queue

Marketing → **Posting queue** (`#/marketing/queue`).

1. Ready on the left: **Add** or **Add all approved**. Discarded below; they are not posted.
2. Center: the line. Times in CT. **Posted** stays marked.
3. Right: interval (30m–1d or minutes), **First post (Chicago)**, **Save timer**.
4. **Turn on** when you want n8n to start. **Pause queue** to stop.
5. **Post due now** forces the tick. If something is overdue and the queue is On, it **publishes for real**.

Nothing publishes while the queue is Off. Automate also does not turn the timer on.

---

## 7. Automate and the minds

**Automate** (Marketing, Queue, or Automation). Installs/updates the team in n8n and, if the line is empty, lines up approved pieces.

Then open **Automation** (title **Marketing minds**):

| Card | Job |
|------|-----|
| Floor chief | One brief → one piece, stops at Polar |
| Prompt architect | 14 fields for a real Palatine roof |
| Function engine | Cognitive DeepSeek functions |
| Week desk | Monday 07:00 CT builds the week. Does not post |
| Publisher | IG / TT / YT |
| Morning brief | 08:00 CT daily brief |
| Sales handoff | Note to the CRM |
| Network reviewer | Craft score and issues. Does not invent views |
| Quality auditor | Observer. Blocks deformed 14D and illegal claims |
| Sight · OCR | Looks at the PNG/MP4: brightness, lettering, purpose |
| Creative director | Hook, scripts, virality, what a facility director wants to see |
| Meta observer | Learns from Approve/Discard. Does not post |

Click a card: the n8n canvas is **that** mind. Right rail: how it talks, memory, DB file, MCP, last thoughts.

Reporting → **Rebuild with these notes** applies reviewer notes to the piece (Recut) and opens Build. Approve again before the queue. It does not auto-render.

**Run floor chief** (bottom): type a brief and fire the orchestrator.

---

## 8. Where everything lives

| Question | Answer |
|----------|--------|
| Where is memory? | `data/db.json` → `memory/*`. Approve/Discard write it. Automation lists it. |
| Where is the database? | The same `data/db.json`. Pieces, approvals, queue, contacts, KB. |
| How does n8n think? | Workflows. Trail in `audit/n8n/events/*` and Last thoughts. |
| How does it contact MCP? | Studio is **not** an MCP client. n8n can serve `/mcp-server/http`. Production minds are webhooks. |
| Who actually posts? | Publish Router in n8n, fired by the Studio timer or by Publish now. |

---

## 9. CRM and inspections

- **+ Add** → Contact, **Lead session**, or Inspection.
- Setter outcome: only **Yes — inspection** books.
- **Do not contact** = DNC. Wins against everything.
- `/book` (Sites) is the public form. DNC phone → error, nothing is created.

### Lead session

1. Open **Leads**.
2. City + brief (who to find). Optional public company URLs.
3. **Hunt leads**. Playwright/fetch fills missing phone/email from the cited page.
4. **Accept into CRM** only with a public phone. Skip the rest. DNC wins.

### Photo report

Contact → **Photo report**. Add real roof photos, **Compose report**, then **Mark sent (log only)**. Nothing is emailed. No invented damage.

---

## 10. Connectors

Connect → Test. Keys never leave this machine. Custom/local chat APIs can be added here.

Minimum for live marketing: DeepSeek (or another copy engine), n8n API key, n8n Publish Router webhook (Automate wires it). Meta / TikTok / YouTube tokens: in n8n.

---

## 11. If something fails

| Symptom | Look at |
|---------|---------|
| n8n grey | Docker 5678. Connectors → n8n API Test |
| Hunt returns nothing | Connectors: Perplexity or copy engine. Paste company URLs |
| Plan does not fill fields | Plan mode. Prompt Architect wired. DeepSeek Test |
| Build with no image | Provider connected. FFmpeg for MP4 |
| Add to posting queue grey | Approve first. Is it discarded? |
| Turn on and nothing posts | Due in the future? Publish Router connected? Wait 30s or Post due now |
| Firefox n8n iframe blank | Use Studio embed (`/n8n-live/`), not 5678 inside 9920 |
| Posted at the wrong time | Pause queue. Check First post CT |

Test queue: leave it **Off** until Polar wants it live.

---

## 12. Do not touch

- Supreme Adjusting `marketing-ai` folder (ports 9910/9911).
- n8n workflows without tag `supreme-roofing`.
- Restoring Desk / Stage / Dispatch.
- Inventing reviews, jobs, or revenue in copy.

License on every public piece: **IL #104.018326**. Phone **(847) 787-7363**.

See [[Supreme Roofing Decision Register]].
