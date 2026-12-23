# BDS site copy diet: less text, same information (design)

Date: 2026-12-14 · Status: draft for approval · Approach chosen: **B (restructure + rewrite)**

## 1. Intent and why

The redesign of Boyd Digital Studios (BDS) carries ~7,000 words; the homepage alone has ~1,800 words in 16 sections and the Business page ~2,300. Too much text blocks the design: sections cannot breathe, visuals get squeezed, and phone visitors face a very long scroll. The owner wants the least text that still gives every needed fact, written like a senior human copywriter, so the design can be improved.

Who it is for (from PRODUCT.md): small-business owners in Northern Ireland who want to see a working example, understand the price and speak to a real person. Success = a visitor requests the free 15-minute walkthrough or a written quote.

## 2. Goals, non-goals, anti-goals

Goals
- Homepage ~1,800 → ~600 words, 16 → 10 sections. Business ~2,300 → ~1,100. Other pages −30–50%.
- Every fact a buyer needs (what, price, scope, honesty qualifiers, who, how to contact) still reachable, each stated **once**, at the place it qualifies.
- A visitor who reads only headings and buttons understands the offer (layer-cake scanning).
- One consistent primary action label site-wide.
- Plain British English, short words, no jargon in body copy.

Non-goals
- No price changes, no new products, no new routes or pages.
- No change to the visual world (market hall, truss, swing tags), colours or motion system, beyond what removing sections and adding the "Good to know" block needs.
- Pages on the live site (industries, starter-shop, demos) are out of scope.

Anti-goals (failure even if it "works")
- Dropping a qualifier entirely (fictional demos, VAT/third-party fees, "not guaranteed", "proposed", "planned", "no affiliation").
- Inventing claims, numbers, testimonials or guarantees. "Book" wording that implies an automatic booking.
- Breaking anchors other pages link to: `/#post-ai-security`, `/business#starting-prices`, `/business#delivery-confidence`, `/business-showcase#business-demos`, `#business-management`, `#business-assistant`, `#journey`, `#projects`, `/contact#enquiry`.
- Copy that sounds like an AI template ("unlock", "elevate", "seamless", "cutting-edge", "in today's fast-paced world").

## 3. Constraints

- PRODUCT.md line "All copy … kept word for word" and the `.impeccable/surfaces/src-app-page-tsx.md` constraint "copy kept word for word" are **retired by the owner on 2026-12-14**; both files must be updated to say copy is now edited for brevity while every qualifier is kept once.
- Brand line "We make the tools that work your way, not ours." stays, but appears once per page at most (today it appears 2× on home, 2× on About, plus Business and Footer).
- Hero headline "Not ordinary. By design." stays (brand).
- Security section claim checked 2026-12-14: the NCSC did call for urgent post-quantum migration on 2 Dec 2026, so the claim is true; it is kept, shortened.

## 4. Approaches considered

| | Approach | Trade-off | |
|---|---|---|---|
| A | Trim sentences in place, keep all sections | Safe; ~35% cut; little design room gained | rejected |
| **B** | **Restructure + rewrite: merge duplicate sections, move detail to Business/FAQ, one "Good to know" block per page** | ~60% cut on home, no info lost, no new routes | **chosen by owner** |
| C | Tiny landing page + new /pricing, /how-we-work routes | Most room, but new routes and much more build | rejected |

## 5. The rules (science → concrete rule)

| Source | Rule applied here |
|---|---|
| Cognitive Load Theory (Sweller); redundancy effect | One idea per section. Never state the same fact twice on a page. Remove sections that repeat another (Capabilities, Layers, SparkReveal all repeat the Journey's four screens). |
| Scanning research (NN/g F-pattern, layer-cake; 2024 eye-tracking cohort shows more skimming) | Headings must carry the message alone. Front-load the key word (price, product) in headings, bullets and buttons. |
| Progressive disclosure (NN/g) | Detail lives one click away: FAQ accordions, a "Good to know" block, the Business page. |
| Gestalt proximity & similarity | All fine print of a page sits in one visually distinct "Good to know" block, placed next to the prices it qualifies. |
| Hick's law | Max one primary + one secondary button per section. One primary label everywhere: **"Request a free walkthrough"**. |
| Serial-position & peak-end | Strongest promise first (hero) and last (close). |
| Von Restorff | Each price shown big once per page; elsewhere as text only. |
| Plain language (GOV.UK, DfE 2025 standard; Unbounce 2024: harder words −24% conversion) | Everyday words. Body sentences ≤ 20 words. Jargon (least-privilege, RPO, DNS, SKUs) only inside FAQ/detail. |
| Readability / Cognitive ergonomics, WCAG 2.2 (1.4.10 reflow, 1.4.12 spacing) | Body text 45–65ch wide, ≥ 16px on mobile, line-height ≥ 1.5. No horizontal scroll at 320px (extras table becomes stacked cards). |
| Fitts's law | Touch targets ≥ 44px; on < 640px buttons stack full width. |
| Mobile comprehension (NN/g 2016: hard text slows mobile readers) | On phones the hard text is the part hidden behind accordions. |
| Trust / honesty (PRODUCT.md principle 1; 2025 transparent-terms research) | Qualifiers stay, written plainly, once, near their claim. |

Word budgets: eyebrow ≤ 5 words · heading ≤ 8 · lead ≤ 25 (≈ 3 lines at 375px) · card body ≤ 18 · button ≤ 5.

## 6. Page by page

Legend: **KEEP** (as is) · **EDIT** (new copy given) · **MOVE** (to where) · **CUT** (gone; where its facts now live).

### 6.1 Home (`src/app/page.tsx`) — 10 sections, ~600 words

1. **Hero — EDIT**
   - Eyebrow: `Independent studio · Northern Ireland`
   - H1: `Not ordinary.` / `By design.` (keep)
   - Lede: `Websites, online shops and business tools, built around the way you work.`
   - Buttons: `Request a free walkthrough` (primary, /contact?interest=walkthrough) · `See how it works` (#journey)
   - Small link: `Makers & market traders: £29 starter shop →` (/starter-shop)
   - Right sign: header line `What we build`; four offers keep. Swing tag: label `Managed`, price `Websites from £59/mo`, note `See prices`.
2. **Glance strip — EDIT**: `Local, independent studio` · `Mobile-first design` · `Written quotes` · `Try demos first`.
3. **"Why" section — CUT.** It repeats the hero eyebrow, the brand line and the walkthrough CTA. Its facts move: towns → close section & Business; founder/written scope bullets → section 7; £59 → sections 1 and 5; industry chips → section 5.
4. **"Beyond the screen" (Capabilities) — CUT** from home (repeats the Journey's four screens). Component file stays.
5. **Journey (#journey) — EDIT**
   - Eyebrow: `01 — See it work`
   - Heading: `One idea.` / `Every screen.`
   - Lead: `Watch one fictional shop grow from website to app to dashboard. Try the sample order on the way.`
   - Chapters (in `Journey.tsx`):
     - 01 Discover — `Make the first` / `click count.` — `A fast, mobile-friendly website that shows what makes you different.`
     - 02 Connect — `Stay in their` / `pocket.` — `A branded app with offers and rewards that bring customers back.`
     - 03 Convert — `Turn interest` / `into action.` — `Place the sample order. It appears on the dashboard next. Real payments are set up per project.`
     - 04 Manage — `Less admin.` / `More clarity.` — `Orders, stock and bookings in one dashboard. Your sample order is here.`
   - Chips keep. Stage label `Scroll or pick a step`.
6. **"Everything. Connected." (Layers) — CUT** (same message and screens as Journey). **"From a spark" (SparkReveal) — CUT** from home. Component files stay.
7. **Showroom — EDIT**
   - Eyebrow: `02 — Your industry`
   - Heading: `Same care.` / `Different businesses.`
   - Lead: `Pick your industry to see how the look and customer journey change.`
   - Below: industry chips (moved from the Why section), then link `Browse all eight live demos ↗`.
8. **Prices (#prices) — EDIT** (absorbs the £29 section)
   - Eyebrow: `03 — Prices`
   - Heading: `Start simple.` / `Grow when you're ready.`
   - Lead: `Monthly prices with standard setup included. Or buy it outright.`
   - Stall 1 `Essential websites` · `From £59/month` · `Up to five pages, hosting, domain and support.` · `See Essential`
   - Stall 2 `Retail & online shops` · `From £99/month` · `A product catalogue. Full shop with checkout and stock from £129/month.` · `See retail demos`
   - Stall 3 `Trades & services` · `From £129/month` · `Enquiries, quotes and job scheduling in one place.` · `See trades demos`
   - £29 band (one row under the stalls, tag `Proposed`): `£29/mo starter shop for makers and market traders. Up to 50 products, your own checkout, no BDS commission.` · link `Explore the starter shop`
   - Buttons: `Compare all prices` (/business#starting-prices) · `Explore all eight industries` → **CUT** (duplicate of link in 7). One button only.
   - **Good to know** (home): `All demos are fictional: no real orders, payments or bookings.` · `Managed plans: standard setup included, cancel anytime. Buying outright is also possible.` · `Extras, third-party fees and any VAT are confirmed in writing before work starts.` · `The £29 starter plan is proposed; setup, domain, payment fees and support are confirmed before you commit.`
9. **Real work — EDIT**
   - Eyebrow: `Real work`
   - Heading: `A live platform,` / `not just a concept.`
   - H3 `UAPDisclosureDesk`; body: `Our own public research platform: source-linked news, a searchable archive and writing tools. Built and run by BDS, not a client commission.`
   - Bullets keep 3, shortened: `Search and filter records` · `Editing, citations and research boards` · `Responsive web and Android app`
   - Fine line CUT (merged into body). Buttons keep: `Read the case study` · `Visit the live platform`.
   - Caption: `Screenshot, November 2026. The live site may look newer.`
10. **People + approach — EDIT** (merges "Real people" and "Approach quote")
    - Eyebrow: `Who you're working with`
    - Kinetic quote as heading: `Not the way software` / `says you should work.` / `The way you actually do.`
    - Three items: `Talk to the founder` — `Your first chat is with Gary, about how your business runs.` → `Meet Gary` · `Try before you decide` — `Click through the customer side and the owner tools first.` → `Open the demos` · `Know the cost up front` — `Scope, price and support agreed in writing. No commitment on the first call.` → `How we plan support`
    - "Technology should make life easier" block **CUT** (its tasks list is in the Journey).
11. **Security (#post-ai-security) — EDIT, slimmed** (full detail MOVES to Business #delivery-confidence)
    - Eyebrow: `Security`
    - Heading: `Built for the` / `post-quantum era.`
    - Lead: `After the UK NCSC's December 2026 call to act, we're moving our sites to post-quantum-ready security, step by step.`
    - Three items, title + one line: `Future-ready connections` — `Hybrid post-quantum key exchange through Cloudflare, on supported devices.` · `Secure by habit` — `Protected secrets, minimal access, prompt patches and tested backups.` · `A clear upgrade path` — `Staged upgrades as new standards arrive.`
    - Fine (one line): `One layer of protection, not complete post-quantum security. No system is immune to attack.` + the three source links (keep).
    - Link: `Our security and support approach →` (/business#delivery-confidence)
12. **Studio projects (#projects) — EDIT** lead: `Software, games and fiction we make for ourselves.` List keeps.
13. **Close — EDIT**
    - Eyebrow: `04 — Let's talk`
    - Kinetic: `What could we` / `build for you?`
    - Lede: `Tell us what you'd like to improve. A free 15-minute walkthrough, no pressure and no promises we can't keep.`
    - Right column: H3 CUT. Buttons `Request a free walkthrough` · `Email us` (mailto). Link `Based in Northern Ireland, working across Belfast, Bangor and Ards & North Down.` as plain text, not link. "Explore our services" link CUT (nav has Business).

### 6.2 Business (`src/app/business/page.tsx`) — ~1,100 words

1. **Hero — EDIT** eyebrow `Business websites & apps`; H1 keep; lede `Websites, online shops and booking systems that fit how you work.`; buttons `See prices` (#starting-prices, primary) · `Try live demos`; £29 link as on home; chips keep.
2. **Why BDS — EDIT** heading keep (the page's one brand line); lead: `No two businesses work the same way. We build around yours — fewer forms, fewer taps, less admin.` Cards: `Branded website` — `Feels like your business, not a template.` · `Useful management` — `Schedules, enquiries and records in one place.` · `Mobile-first` — `Clear screens for customers and staff, with careful access control.`
3. **Takeaways — EDIT** body: `Let regulars order direct, under your own brand. You run the menu and orders, with zero BDS commission.` Fine: `Collection ordering is included. Delivery, hardware and other integrations are quoted separately.` Buttons keep.
4. **Growth — EDIT** lead: `Start with what you need. When you outgrow it, we review your real usage and agree the options and cost with you first.` The second H3 + paragraph CUT (now in lead; "no unnecessary rebuild" moves to FAQ "What if my business grows?").
5. **Prices (#starting-prices) — EDIT**
   - Eyebrow `Prices`; heading `Two ways` / `to pay.`; lead `Same solutions. Pay monthly and we run it, or buy it once and own it.`
   - Managed card: title `We build it. We run it.`; tag `From £59/month` note `No upfront build fee`; bullets: `Website and agreed tools` · `Hosting, domain and updates` · `Backups, SEO and a monthly report` · `Small edits and support` · `Cancel anytime`
   - Ownership card: title `Your system. Yours to keep.`; tag `One-off` note `Written quote`; bullets: `Agreed deliverables and handover` · `Training and launch support` · `No BDS subscription needed` · `Optional BDS maintenance`
   - Table keeps all 10 rows and prices; scope column shortened: Takeaways `Collection ordering and kitchen tools` · Hair & beauty `Website and bookings` · Boutique retail `Catalogue website` · Trades `Enquiries, jobs and scheduling` · Luxury `Signature cinematic website` · Essential `Up to 5 pages and enquiry form` · Professional `Service pages and consultation form` · Retail online shop `Checkout, stock and products` · Pet business `Daycare bookings, shop and stock scanner` · Takeaway delivery `Collection, delivery and drivers`.
   - Buttons: `Build your example package` (primary) only; "Browse all live demos" CUT (nav).
6. **FAQ — EDIT** (answers ~50% shorter; absorbs cut paragraphs). New order and copy:
   1. `What's included in Managed?` — `Design and setup in the agreed scope, domain renewal, hosting, security updates, backup checks, initial SEO, a monthly report and up to 30 minutes of small edits a month. We aim to reply to support requests within two working days. Bigger changes are quoted.`
   2. `Is Managed rent-to-own?` — `No. The subscription pays for the running service. Ownership doesn't transfer over time, but you can buy it separately.`
   3. `Who owns my domain and data?` — `You do. The domain is registered in your business's name. We run hosting and DNS while your plan is active and explain data export before launch.`
   4. `What if I cancel?` — `Cancel anytime; service runs to the end of the paid month. We export your data and help move your domain. A migration quote is available if you want to host it yourself.`
   5. `Can I buy it outright?` — `Yes. Your quote lists what you get, ownership rights, handover and training. No BDS subscription is needed; hosting, domain and payment fees are separate.`
   6. `How long does it take?` (NEW, from "Typical planning times") — `Once content and scope are approved: a simple site in about 1–3 weeks, booking or catalogue sites in 3–6 weeks, bigger systems in phases. A target, not a guarantee. You supply branding, accurate details, images you have rights to and timely feedback.`
   7. `Will I be top of Google?` — `We build a search-friendly site, target the right searches and report progress. Rankings depend on search engines and competition, so no position is guaranteed.`
   8. `What if my business grows?` (NEW) — `We review your real usage, then agree upgrade options and cost first. No rebuild where an upgrade will do. Big migrations are tested and quoted.`
   9. `Any other costs?` — `Standard setup is included and billing starts at launch. Payment fees, ads, heavy traffic, custom integrations, native apps, hardware and big changes are extra. Complex apps, stock, multi-location systems and data migration are quoted individually. Your written quote confirms scope, VAT and exceptions.`
   10. `Are the demos real customers?` (NEW) — `No. The demos use fictional businesses and data, with no real orders, payments or bookings. We'll only name clients with their permission.`
7. **Extras — EDIT** heading `Common extras`; intro: `Budget guides, not promises. Included features are never charged twice; your written quote confirms the final price.` Table keeps all 7 rows (becomes stacked cards < 640px). Example line: `Example: Essential at £59/mo plus appointment requests (£20–£40/mo) ≈ £79–£99/mo, before extras, VAT and third-party fees.` Second half of that fine print → covered by FAQ 9.
8. **Worked examples — EDIT** keep 3 cards, bodies: `£708 a year at the starting rate. Up to five pages.` · `£1,188 a year. Full shop from £129/mo (£1,548 a year).` · `£1,428 a year at the starting rate.` Fine → into Good to know. **"Example starting budget" — CUT** (repeats card 1 + extras table). **"Typical planning times" — MOVE** to FAQ 6.
9. **"Stay in control" + "Tell us how you work" — CUT.** Business Management already has its own section on Showcase; link to it moves into the closing band. Both blockquotes CUT.
10. **Switching, security & support (#delivery-confidence) — EDIT** (merges "Already have a website?" + "Practical security, recovery and support" + the security detail from home)
    - Eyebrow `Plan with confidence`; heading `Switching, security` / `and support.`; lead `We agree the plan before anything live changes.`
    - Four cards (title + one line): `Moving an existing site` — `We map pages, redirects and search rankings, then switch in stages with a way back.` · `Your data` — `Products and customer records imported and checked on a test copy first.` · `Backups & recovery` — `Backup frequency and restore tests agreed before launch.` · `Support` — `Normal requests answered within two working days. Urgent cover agreed separately.`
    - One accordion `Read the full details` containing (shortened): the four "Before launch" bullets; the example backup targets (marked "example, not a promised SLA"); the two-location growth scenario as its 3 steps (Map / Agree / Verify); the post-quantum detail (three paragraphs from home, original length allowed here); the SEO-report link (`See an example report` → /sample-report, "fictional template").
    - Buttons: `Discuss my existing website` · `Discuss growth plans`.
11. **Closing band (the last section, today's "Real work" panel at `page.tsx:578`) — EDIT** lede: `UAPDisclosureDesk is our own live research platform, not a demo or client project.` Buttons keep (`Read the case study` · `Request a free walkthrough`). Add one text link: `Explore Business Management →` (/business-showcase#business-management). This is the only closing section.
12. **Good to know** (business) — placed **inside #starting-prices, directly after the worked examples** (next to the prices it qualifies), not at page end: `Starting prices are for one business and the standard scope.` · `Managed billing starts at launch; cancel anytime.` · `Extras, third-party fees and any VAT confirmed in a written quote.` · `Worked examples and budget guides are illustrations, not quotes; nothing is committed until you agree one.` · `No universal delivery or uptime guarantee.` · `Demos use fictional data.`

### 6.3 Live demos (`src/app/business-showcase/page.tsx`) — ~450 words

1. Hero — EDIT: eyebrow `Live demos`; H1 keep; lede `Try a real website, booking system, shop or dashboard for your industry.`; buttons `Choose your industry` · `Request a free walkthrough`; "View all prices" → text link; fine `All demos are fictional. No real orders, payments or bookings.` (keep, it is the page's key qualifier); £29 link keep.
2. Industries — EDIT lead `Eight industries. Pick yours, try the demo, see the price.`; "Not listed?" keep.
3. "More than a website" — EDIT: drop the H2 and the "See for yourself" paragraph (repeats the fictional note). Keep H3 `It's your business. Make it work your way.`; Quad bodies ≤ 12 words: `Your look and customer journey, not a template.` · `Manage your own content, with training and handover.` · `Setup, running costs and support known before you commit.` · `Work directly with an independent NI developer.`
4. Business Management — EDIT: eyebrow `Optional add-on`; heading `All your numbers.` / `One simple place.`; lead `A private dashboard for sales, expenses, stock and trends, tailored to your business.`; Quad titles + ≤ 10-word lines; "Make it part of your package" → one line + link. Fine: `Proposed add-on, quoted separately and not yet shown as a full demo. Tax tools help organise records; they are not tax advice.`
5. Business Assistant — EDIT: eyebrow `Planned add-on`; heading keep; chip keep; body `We're planning an AI helper that knows your BDS system and walks you through everyday tasks in plain words.`; Quad ≤ 10-word lines; CUT the "Less frustration…" line and the "Interested?" paragraph → single link `Register interest`. Fine: `Planned, not yet available. It gives guidance only; it won't change your system or read customer records. Pricing and device support confirmed after testing.`
6. Steps — EDIT lead `Four steps. No commitment until you're happy with the proposal.`; step bodies ≤ 12 words.
7. Close — EDIT lede `We agree scope, timing and running costs before work starts. The first conversation is free.`

### 6.4 About (`src/app/about/page.tsx`) — ~250 words
- Hero lede: `One founder, one studio, in Northern Ireland. Straight answers about what your business actually needs.`
- Gary bio: keep the degree + support background sentence and "why I started" (shortened: `I started BDS because technology should fit the way people work, not the other way round.`). Approach para: `I start by listening: we map the tasks that eat your time, show you a working idea, agree scope and cost in writing, then test before launch.`
- Brand line: appears **once** (keep the display line after the bio; CUT the bolded repeat in "Our approach").
- "What is BDS?" → one sentence: `An independent NI studio making business software, apps, research tools, games and fiction.` Principles sentence keep, shortened.
- "Our approach" para 1 keep the four small-frustration examples, shortened. Para 2: `Many projects are still in development. We always label what's live, what's a prototype and what's planned.`
- The Unknown: keep, shortened to one line.

### 6.5 Contact (`src/app/contact/page.tsx`) — ~200 words
- Lede: `Tell us about your business. We'll talk through what you need and send a written quote.`
- Enquiry lede: `Not sure yet? Choose the free walkthrough and we'll explore it together.`
- Aside body: `Speak directly with Gary. We'll look at a relevant demo, your current process and a likely starting scope. Any industry welcome.` Email + buttons keep. Two fine lines merge: `No appointment is booked automatically; Gary confirms a time by email or your chosen method.`
- ContactForm labels/help text: trim helper text only where it repeats the label; no field changes.

### 6.6 Case study (`src/app/projects/disclosure-desk/page.tsx`) — light edit (−30%)
- Section 2 lead: `News, historical records, Who's Who profiles, official video, hearings and community discussion in one place, with source links to check it all.` Aside: `Updated regularly. Visit the live site for the current version.` Fine keep.
- Section 3 lead: `The challenge: bring scattered news, records and research tools into one public platform. Built and run by BDS, not a paid commission.` Card bodies ≤ 18 words. "What this means for businesses": keep first paragraph; second → `The case study shows the work; it doesn't promise a particular result.`

### 6.7 Apps, Games, The Unknown, Privacy, Terms
- Apps, Games, The Unknown: light edit, card bodies ≤ 25 words, keep every status label (Prototype, Testing, Private alpha, "no affiliation").
- Privacy and Terms: **KEEP** (legal; not shortened).

### 6.8 Shared
- Footer: remove the duplicate `£29 campaign` link (same target as `Starter shop`). Brand line stays (footer counts as its own place).
- Header: primary button label consistent with site CTA if it currently differs.

## 7. New shared piece: "Good to know"

One small block on home and business only (showcase needs none: its hero fine line covers the demos, and the Management and Assistant fine lines stay in their own sections because they qualify only that section — proximity wins). The block holds that page's qualifiers as a short bulleted list in `fine` text, headed `Good to know`. Built with the project's existing classes (`panel-flat`, `fine`, `Bullets`). Desktop: open. Phones (< 640px): a native `<details>` with summary `Good to know: fees, VAT & demos` — closed by default, fully readable when opened. The phrase "fictional" also stays visible next to each interactive demo label (it is already in component labels like "Interactive concept"), so honesty does not depend on opening the block.

## 8. Mobile behaviour

- Lead paragraphs ≤ 25 words so they fit ~3 lines at 375px.
- On < 640px: buttons stack, full width, ≥ 44px tall; max two per section.
- Extras table: stacked cards on < 640px (no horizontal scroll, WCAG 1.4.10).
- FAQ and the delivery-confidence details stay accordions.
- Body measure capped at 65ch on all sizes; mobile body ≥ 16px.
- Removing Capabilities, Layers, SparkReveal and two text sections from home cuts roughly 5–6 phone screens of scroll.

## 9. Left to the builder

- Exact spacing after sections are removed (follow existing `section`, `section-tight`, `Truss` rhythm; keep alternating `bg-panel/70`).
- Whether `Capabilities`, `Layers`, `SparkReveal` remain imported anywhere else; if unused, leave the files but drop the imports.
- Microcopy inside `CommandCentre`, `Showroom`, `Growth`, `StoreScreens`, `ContactForm`: apply the word budgets; keep labels that mark demo data.
- Verify every anchor in §2 still resolves; build passes; check at 375px and 1440px.

## 10. Calls made by Claude (owner to check)

- Primary CTA wording: "Request a free walkthrough" (not "Book", because nothing is booked automatically).
- Cutting Capabilities, Layers and SparkReveal from the homepage (they show the same four screens as the Journey).
- Moving the £29 offer into the prices section instead of its own section.
- "Good to know" collapsed on phones, open on desktop.
- Security section kept on home but slimmed; detail moved to Business.
- No "Good to know" on the showcase page (see §7).
- Copy not spelled out here (showcase Quad lines, step bodies, Apps/Games/The Unknown cards, component microcopy) is written by the builder to the word budgets in §5; the owner reviews the whole site in the browser preview before anything is published.
- Rule for any qualifier the builder finds that this doc doesn't place: keep it, shortened, in the same section, or move it to that page's Good to know / FAQ. Never delete one.
