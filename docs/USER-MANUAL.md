# User manual — Supreme Roofing Studio

**Supreme Roofing LLC** · Palatine, IL · IL #104.018326 · (847) 787-7363  
The app is in English. This manual names buttons as they appear on screen.  
Date: December 21, 2026.

Always open: http://127.0.0.1:9920/  
If you do not see changes, hard refresh (`Ctrl+F5`) or add `?v=34` to the URL.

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
|---|---|
| Dashboard | Pipeline and spine events |
| Conversations | Threads (log only) |
| Calendars | Inspections |
| Contacts | Records. DNC always wins |
| **Leads** | Hunt public companies; Accept into CRM |
| Opportunities | New Lead → Won/Lost |
| **Marketing** | Week, Plan/Build, pieces |
| **Automation** | AI planner (channels · days · hours) + minds + n8n canvas |
| Sites | `/book` form |
| Reputation | Ask for a review (opens Google Search; no GBP) |
| Reporting | Real counts |
| Connectors | Keys, n8n, custom/local APIs |

---

## 4. Create a piece (Marketing)

1. **New piece**.
2. Choose **Plan** (fields, no art) or **Build** (art).
3. Channel: Instagram / TikTok / YouTube.
4. Brief in English or whatever you use; the engine writes the 14 fields in English.
5. Optional: Jobsite reference (real roof photo).
6. PNG still or MP4 reel. Provider (Photoreal… or reel engine).
7. **Run plan** (fields only) or later **Build piece** (art).

**Plan never builds art.** After Plan, read the 14 fields on the right (Show fields if hidden), Keep / Refresh what you need, then switch the Plan|Build tab to **Build** and compose. Floor chief also stops at the plan (`render: none`) so you can approve the direction before any PNG/MP4.

The 14 fields live on the right. Plan fills them through **n8n Prompt Architect**. Build uses them. They are not the approved caption. A banner under the photo says if Architect wrote the fields, or if n8n missed and the local engine filled them. After Build, **Quality gate** (auditor, sight/OCR, creative director) scores the piece. Deformed work is blocked. Approve is still yours.

If you do not like a field: **Keep** (lock it), **Refresh** (rewrite it), **Another** (a different take), **Undo**. **Refresh plan** rewrites unlocked fields. **New take** makes a new piece from the same brief with a different angle — the old one stays. Caption has Refresh / Another / Undo too.

**This week** (top, empty composer) is the Mon–Sun posting board. The pills show what is connected (teal = on). **Install minds** puts the n8n team on this book; it does not turn the queue on.

---

## 5. Approve, Discard, publish now

Under the photo (stay visible if you Hide fields):

| Button | Effect |
|---|---|
| **View full size** | Open the still or reel close up (or tap the phone) |
| **Approve** | Hash. Ready for the queue or publish. Works after the piece is built. |
| **Discard** | Does not post. Leaves the line. Memory Reject |
| **Save copy** | Writes caption, brief, and 14 fields |
| **Run Prompt Architect** | Re-runs the n8n 14-field team on this piece |
| **Refresh plan** | Rewrites unlocked 14 fields + caption |
| **New take** | New piece, same brief, different focal point |
| **Quality gate** | Auditor · Sight · Director. High standard. Does not post. |
| **Delete piece** | Confirm, then remove it from the book |

Right dock, after Approve:

| Button | Effect |
|---|---|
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

**Automate** button (Marketing, Queue, or Automation). Installs/updates the team in n8n and, if the line is empty, lines up approved pieces.

Then open **Automation** (title **Marketing minds**):

### AI automation planner (top of Automation)

Live strip refreshes while the page is open: queue On/Off, ready / in line / posted, IG·TT·YT counts, sentiment of posted work, next due time, OCR status.

1. Choose **Instagram / TikTok / YouTube**, weekdays, Chicago hours, stills vs reels, posts/week, review-after hours, and whether only gate-passed pieces may enter.
2. **Generate plan with AI** → proposed day/hour/channel slots (DeepSeek when connected; otherwise a heuristic from your windows). Queue stays **Off**.
3. Tick the slots you want → **Apply slots to queue**.
4. **Save timer** / **Turn queue on** here or in Posting queue. Generating or applying a plan never arms the queue by itself.
5. **Refresh posted data** runs Network reviewer and updates sentiment/counts. OCR panel shows what Sight read (or that Tesseract is missing — brightness-only until installed).

| Card | Job |
|---|---|
| Floor chief | One brief → one piece, stops at Polar |
| Prompt architect | 14 fields for a real Palatine roof. Knows the other eleven. |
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

Click a card: the n8n canvas is **that** mind. On the right: how it talks, memory, DB file, MCP, last thoughts.

Reporting → **Rebuild with these notes** applies reviewer notes to the piece (Recut) and opens Build. Approve again before the queue. It does not auto-render.

**Run floor chief** (bottom): type a brief → plan only (no artwork). Open the piece in Marketing, read the fields, then Build.

---

## 8. Where everything lives (so you do not get lost)

| Question | Answer |
|---|---|
| Where is memory? | `data/db.json` → `memory/*`. Approve/Discard write it. Automation lists it. |
| Where is the database? | The same `data/db.json`. Pieces, approvals, queue, contacts, KB. |
| How does n8n think? | Workflows. Trail in `audit/n8n/events/*` and the Last thoughts rail. |
| How does it contact MCP? | Studio is **not** an MCP client. n8n can serve `/mcp-server/http`. Production minds are webhooks. |
| Who actually posts? | Publish Router in n8n, fired by the Studio timer or by Publish now. |

---

## 9. CRM and inspections

- **+ Add** → Contact, **Lead session**, or Inspection.
- Setter outcome: only **Yes — inspection** books.
- **Do not contact** = DNC. Wins against everything.
- `/book` (Sites) is the public form. DNC phone → error, nothing is created.

### Lead session

1. Open **Leads** (or + Add → Lead session).
2. City (default Palatine, IL) and a brief: who to find.
3. Optional: paste public company URLs.
4. **Hunt leads**. The search/copy API proposes names with a source URL. Playwright (or fetch) opens that page to fill missing phone/email/address.
5. **Fill from page** if a field is still empty. **Accept into CRM** only when a public phone is present. **Skip** the rest.
6. Do-not-contact and numbers already in the book are not created again.

Studio does not invent phones or scrape LinkedIn / Facebook / Maps.

### Photo report

After **Inspection done**, open the contact → **Photo report**.

1. **Add photos** (the real roof, 1–8).
2. Optional caption and area. Your words only.
3. **Compose report** — cover + pages with IL #104.018326.
4. **Mark sent (log only)** — pipeline → Report Sent. Gmail is not connected, so nothing leaves the machine.

Do not invent damage, leaks, or a price.

---

## 10. Connectors

Connect → Test. Keys never leave this machine. Custom/local chat APIs can be added here.

Minimum for live marketing:

- DeepSeek (or another copy engine)
- n8n API key
- n8n Publish Router webhook (Automate wires it)

Meta / TikTok / YouTube tokens: in n8n. You do not need to paste them into Studio.

---

## 11. If something fails

| Symptom | Look at |
|---|---|
| n8n grey | Docker 5678. Connectors → n8n API Test |
| Hunt returns nothing | Connectors: Perplexity or another copy engine. Paste company URLs and Hunt again |
| Fill from page empty | The cited page has no public phone/email. Skip or paste another URL |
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
