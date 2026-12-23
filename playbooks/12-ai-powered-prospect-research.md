# 12 · AI-powered prospect research

> Turn public evidence about an account into a short, cited, verified brief that lands in the CRM before the rep opens the account, so reps spend their minutes on judgment and conversations instead of tab-switching.

| | |
|---|---|
| **Owner** | GTM engineer or RevOps (pipeline), sales managers (adoption), AEs and SDRs (final verification) |
| **Time to first signal** | 3 to 4 weeks: 1 week to build, 1 week to evaluate on a golden set, 1 to 2 weeks of rep usage |
| **Best fit stage** | Any team running account-based outbound to more than ~300 named accounts, or AEs carrying 40+ named accounts |
| **Primary metric** | Verified claim precision (target 92%+), then rep research minutes per account and positive reply rate on researched accounts |

## 1. The business problem

Good outbound and good discovery both depend on knowing something specific and true about the account. Reps know this, so they research. In most teams that means 15 to 30 minutes per account [Assumption] across the company website, LinkedIn, a 10-K, two news articles and a careers page, with the findings left in a browser tab or a personal note that nobody else ever sees.

That creates three commercial costs. **Capacity:** at 20 minutes per account and 25 new accounts a week, an SDR spends about 8 hours a week researching. **Inconsistency:** top reps research well; average reps skim and burn accounts that cost money to identify. **No compounding:** one rep's research is invisible to the AE at hand-off, to CS, and to account scoring.

LLMs are good at reading a pile of documents and extracting structured facts. They are also confident when wrong. The engineering problem is not "summarize this company." It is: extract only claims that are traceable to a source a rep can open, reject the rest automatically, measure precision before rollout, and put the output where the rep already works.

## 2. When to use this (and when not to)

**Use it when:**

- Your ICP buys on initiatives that leave public traces: migrations, new product lines, regulatory deadlines, expansion into new regions, hiring for a specific team. Infrastructure, data, security, fintech and vertical software usually qualify.
- You have a CRM field strategy and a rep workflow to put the output into. A brief nobody opens is a cost line.

**Do not use it when:**

- Your buyers are small businesses with almost no public footprint (a 12-person dental practice has no 10-K, no engineering blog and two job posts). Use firmographic and intent signals instead ([04-signal-based-outbound.md](04-signal-based-outbound.md)).
- You are sending high-volume, low-ACV sequences where the first line will not change reply rates. Measure that first with a holdout ([14-gtm-experimentation.md](14-gtm-experimentation.md)).
- You want the model to write and send the email unreviewed. This playbook produces research, not outbound copy. Messaging generated from unverified facts is the fastest way to embarrass a brand at scale.

## 3. Required data and technology

**Data inputs**

| Field | Source | Refresh cadence | Owner |
|---|---|---|---|
| Account domain, legal name, HQ country, employee band | CRM plus enrichment (ZoomInfo, Apollo, Clearbit-style providers) | On create, then quarterly | RevOps |
| Annual report / 10-K business and risk sections, earnings call transcripts | SEC EDGAR for US public companies; investor relations pages | Quarterly | Pipeline (automated) |
| Job posts (title, team, location, description text) | Company careers page, ATS-hosted boards (Greenhouse, Lever, Ashby), job aggregators | Weekly | Pipeline |
| Press releases and news | Company newsroom, news APIs | Weekly | Pipeline |
| Engineering or product blog posts | Company blog RSS or sitemap | Monthly | Pipeline |
| Technographic data | BuiltWith-style providers, job post keyword extraction | Monthly | RevOps |
| First-party engagement | Website visits, product signups, community activity (Common Room-style tools), past opps | Daily | Marketing Ops |

Rules for sources: the pipeline fetches and stores every document itself with a `doc_id`, URL and publish date. The model never browses during extraction, so every claim can be traced to a stored file. Respect each site's terms of service and robots rules; prefer official APIs and licensed data where they exist.

**Tech stack**

| Layer | Example tools | Build vs buy note |
|---|---|---|
| Enrichment waterfall | Clay, Apollo, ZoomInfo, Clearbit-style APIs | Buy. Waterfall across 2 to 3 providers for coverage; pay per successful match. |
| Document fetch and store | Python job, n8n, Clay HTTP actions; object storage (S3, GCS) | Build. You need stored text for verification. |
| LLM extraction | Claude, GPT-class or Gemini-class APIs with JSON-schema structured output | Buy the model, build the prompt and schema. |
| Verification | 100 lines of Python: quote matching, doc_id checks, number checks | Build. This is the core of trust and is not optional. |
| Orchestration | n8n, Airflow, Dagster, or Clay tables | Either. Clay is fastest to start; code is cheaper past ~5,000 accounts per month [Assumption]. |
| Destination | Salesforce or HubSpot custom fields plus a long-text field or related object; Slack | Required. |

## 4. Execution workflow

**Step 1. Define the questions that change a rep's action.** Owner: Head of Sales with 3 top reps. SLA: 3 days.

Research is only useful if it answers questions that change who you contact or what you say. Write 6 to 10 fields and, for each, the action it drives. Example for a data infrastructure seller:

| Field | Rep action it drives |
|---|---|
| Named data initiative with owner and timing | Who to call and the opener |
| Current warehouse and orchestration tools | Competitive or complementary positioning |
| Hiring for data platform roles in last 90 days | Urgency and the team to reference |
| Competitor currently in use | Displacement play ([05-competitive-displacement.md](05-competitive-displacement.md)) |
| Cost-cutting or freeze language | Deprioritize, or lead with cost savings |
| ICP hypotheses supported or contradicted | Tier assignment |

Anything that does not map to an action gets cut. "Company history" does not make the list.

**Step 2. Build the enrichment waterfall.** Owner: GTM engineer. SLA: 1 week.

Order providers by cost per successful match, not brand: call A, then B only for empty fields, then C. Log which provider filled each field and drop the one that rarely adds coverage. Standardize the domain first; most entity errors start there.

**Step 3. Fetch documents and rank them.** Owner: GTM engineer. SLA: runs nightly.

Per account, pull up to 12 documents [Assumption]: latest 10-K business and risk sections (public companies), last two earnings call transcripts, job posts from the last 90 days, press releases from the last 180 days, the last 5 engineering or product blog posts. Strip navigation and boilerplate. Cap input at about 60,000 tokens per account; rank by recency and by keyword hits on your field list, and drop the rest. More context raises cost and lowers precision.

**Step 4. Extract with a strict schema and verbatim quotes.** Owner: GTM engineer. SLA: same nightly run.

The prompt and JSON schema are in the template (section 10). Three design choices matter more than prompt wording:

1. **Every claim carries a `doc_id` and a verbatim quote of 30 words or fewer.** A claim without a quote is invalid by schema.
2. **Null is a valid answer.** The prompt says so explicitly, and the eval rewards it. Models fabricate most when they feel a field must be filled.
3. **Structured output mode.** Use the provider's JSON-schema output feature where available; otherwise validate against the schema and retry once. Note that some providers' native citation features cannot be combined with their structured-output mode in the same request, which is one reason this design has the model return its own quote and then checks it in code.

**Step 5. Verify in code before anything reaches the CRM.** Owner: GTM engineer. SLA: same run, blocking.

| Check | What it catches |
|---|---|
| Quote is a substring of the stored document (after normalizing case, whitespace, quote marks) | Fabricated or paraphrased evidence |
| `doc_id` exists in the set passed for this account | Invented sources |
| Every digit in the statement appears in the quote | Invented or "rounded" numbers |
| Document mentions the account's domain or legal name | Namesake companies (the most damaging error) |
| Publish date within 365 days, else marked stale and confidence capped at low | Old initiatives presented as current |
| Account-level gate: unsupported claims under 10% of claims | A bad run overall; route to manual queue |

Decision gate: if an account fails the account-level gate or any entity check, it is written to the CRM as `Research_Status__c = Needs Review` with no claims shown.

**Step 6. Evaluate on a golden set before rollout and on every change.** Owner: RevOps with two reps. SLA: 1 week initially, then 1 day per release.

Hand-label 50 accounts across segments [Assumption]: two reps fill the same fields independently from the same documents, and RevOps resolves disagreements. Then score the pipeline field by field:

- `Precision = correct claims / claims made`. Target 92%+ [Assumption].
- `Coverage = fields with a correct value / fields where the golden set has a value`. Target 70%+ [Assumption].
- `Unsupported rate = claims dropped by verification / claims made`. Target under 5% [Assumption].
- `Entity error rate = accounts with any wrong-company claim / accounts`. Target 0 to 2% [Assumption].

Ship gate: precision and unsupported rate meet target on a 25-account re-score after any prompt, model or source change. Trade-off to be explicit about: you can raise precision by lowering coverage (more nulls). Reps tolerate nulls; they do not tolerate a wrong fact in an email. Optimize precision first.

**Step 7. Land it in the rep workflow.** Owner: Sales manager plus RevOps. SLA: live in the account view the day research runs.

- Write 5 to 7 summary fields to the Account record (mapping in the template) and the full verified JSON to a long-text field or related object.
- Render the brief in the CRM account page and in the sequencing tool's task view as: three bullets, each with a clickable source link, plus "Open questions for first call."
- Post a Slack message to the owning rep only when a high-confidence, non-stale initiative or hiring signal appears on a Tier 1 account.
- Never auto-insert research into email copy. The rep picks a fact, opens the source, and writes or approves the line.

**Step 8. Define what humans must still verify.** Owner: Sales manager enforces. SLA: every first-touch email on Tier 1 and Tier 2.

Before using a fact externally, the rep opens the source and confirms it is the right company, still current, and not sensitive (layoffs, lawsuits, personal posts) in a way that makes the email feel invasive.

**Step 9. Monitor cost and drift.** Owner: GTM engineer. SLA: monthly. Track `Cost per account = LLM + enrichment + fetch + (review minutes × loaded cost per minute)`, and re-run the golden set whenever the model version changes, even if your code did not.

## 5. Example messaging

These show how verified research becomes copy. The rep writes or approves each line.

**Email 1: initiative-led (under 90 words)**

> Subject: {{initiative_short_name}}
>
> {{first_name}}, your {{source_type}} from {{source_month}} mentions {{initiative_paraphrase}}. Teams doing that usually hit {{specific_failure_point}} around {{phase}}, because {{mechanism}}.
>
> We help {{peer_type}} like {{reference_customer_type}} {{outcome_with_number}} during that phase.
>
> Worth 20 minutes to compare notes on how you're sequencing it? If it's owned by someone else on {{team_name}}, a pointer would help.

*Why it works:* references a fact the buyer can verify about their own company, names a mechanism rather than a feature, and makes routing easy if the guess about ownership is wrong.

**Email 2: hiring-signal-led (under 90 words)**

> Subject: {{role_title}} hire
>
> {{first_name}}, saw {{company}} is hiring a {{role_title}} on {{team_name}}, and the post calls out {{keyword_from_post}}. That usually means {{inferred_need}} is about to land on someone's plate.
>
> {{product}} takes {{task}} off that list; {{peer_type}} typically use it to {{outcome}} before the new hire starts.
>
> Open to a short call before the role is filled?

*Why it works:* the job post is public, recent and specific, and the timing ("before the role is filled") creates a reason to act now.

**Call opener for an AE using the brief's open questions**

> "{{first_name}}, thanks for the time. I read your last {{source_type}}; it said {{quote_paraphrase}}. Before I assume anything: is that still a priority this half, and who owns making it happen?"

*Why it works:* shows preparation, but asks the buyer to confirm rather than asserting, which protects you if the fact is stale.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Enrichment waterfall | Clay or code calling providers in cost order | RevOps reviews match rate by provider monthly | Paying 3 providers for the same field |
| Document fetching | Nightly job, stored with doc_id and publish date | None per account; weekly failure report | Silent gaps when a careers site changes layout |
| Claim extraction | LLM with JSON schema, quotes required | None per account | Fabricated claims (caught by verification) |
| Verification | Code checks (quote match, numbers, entity, staleness) | Accounts failing gates go to a manual queue | None; this is the control |
| Signal alerts to reps | Slack post on new high-confidence initiative or hiring claim | Rep opens source before acting | Alert fatigue if thresholds are loose |
| First-line drafting | LLM drafts 2 options from verified claims only | Rep edits and approves every send | Wrong-company or stale fact sent at scale; brand damage |
| Eval re-scoring | Script compares output to golden labels on each release | RevOps signs off on the ship gate | Model upgrades quietly reduce precision |

## 7. Metrics and success criteria

| Indicator | Type | Formula | Target range |
|---|---|---|---|
| Verified claim precision | Leading (quality) | Correct claims / claims made, on golden set | 92%+ [Assumption] |
| Coverage | Leading (quality) | Correct non-null fields / fields with a golden value | 70%+ [Assumption] |
| Unsupported claim rate | Leading (quality) | Claims dropped by verification / claims made | Under 5% [Assumption] |
| Brief open rate | Leading (adoption) | Accounts where the rep opened the brief before first touch / accounts touched | 80%+ [Assumption] |
| Research minutes per account | Leading (efficiency) | Self-reported or time-tracked sample, before vs after | Down 60 to 75% [Assumption] |
| Cost per researched account | Efficiency | (LLM + enrichment + fetch + review cost) / accounts researched | $0.75 to $2.00 [Assumption] |
| Positive reply rate, researched vs holdout | Lagging | Accounts with a positive reply / accounts sequenced, by arm | +1 to +3 points absolute [Assumption]; must be tested, not assumed |
| Meetings per rep-week | Lagging | Meetings held / rep-weeks | +10 to 20% [Assumption] |
| External error incidents | Guardrail | Prospect replies pointing out a wrong fact, per 1,000 emails | Under 1 [Assumption] |

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Namesake company | Rep emails about a project run by a different company with a similar name | Domain not standardized; news search by name only | Entity check: document must contain domain or legal name; drop otherwise |
| Stale initiative | Prospect replies "we cancelled that last year" | Old 10-K or press release treated as current | Publish date on every doc; stale flag caps confidence; reps confirm before use |
| Plausible paraphrase | Claim sounds right but the source says something narrower | Model generalizes; no quote check | Verbatim quote required and matched in code |
| Precision drift after a model update | Error incidents rise with no code change | Provider model version changed | Pin model version; re-run golden set on every change |
| Cost creep | Monthly spend triples | Running daily on all accounts, unbounded context | Run on trigger (new signal, tier change, upcoming sequence); cap tokens per account |
| Creepy personalization | Prospects complain about personal details in emails | No rule on personal data | Research the company, not the person's private life; manager review on Tier 1 |
| No adoption | Fields populated, open rate under 30% | Brief lives in a tab reps never visit | Render in the sequencing task view; managers inspect in 1:1s |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Company:** Ridgeway Data, a Series B data observability vendor selling to mid-market and enterprise data teams. 8 SDRs, 2,000 named accounts across two tiers. ACV about $55,000 [Assumption].

**Before.** SDRs averaged 22 minutes of research per Tier 1 account and 25 new accounts per week each [Assumption]. Research quality varied by rep; managers could see it in reply rates but had no way to standardize it.

**Build.** A GTM engineer built the pipeline in Clay plus a small Python verification service in 9 working days. Ten fields, up to 12 documents per account, about 45,000 input tokens and 2,500 output tokens per account.

**Cost per account [Assumption on all prices]:**

| Component | Math | Cost |
|---|---|---|
| LLM | 45,000 × $3 per million input + 2,500 × $15 per million output | $0.17 |
| Enrichment credits (waterfall average) | | $0.60 |
| Search and fetch | | $0.25 |
| **Total per account per run** | | **$1.02** |
| 2,000 accounts, one run | | $2,045 |

**Evaluation.** On a 60-account golden set (10 fields each, 600 field slots), the first version made 512 claims with 471 correct: precision 92.0%. But the first version had citations without quote verification, and 3 of the 41 wrong claims were namesake-company errors. One of those reached a prospect in a rep's hand-written email before the eval was finished; the prospect replied that the "warehouse migration" belonged to a different company. Adding the entity check and quote matching cut claims to 468, with 452 correct (96.6% precision) and zero entity errors, at the cost of more nulls.

**Rollout and results.** Briefs rendered in the Outreach task view and the Salesforce account page. Research time fell from 22 to about 6 minutes per account, which across 8 SDRs × 25 accounts × 16 minutes saved is about 53 hours a week, more than one full-time SDR of capacity [Assumption on time study].

Reply impact was tested with an account-level holdout ([14-gtm-experimentation.md](14-gtm-experimentation.md)): 900 Tier 1 accounts per arm. Positive reply rate was 6.1% for researched accounts (55 accounts) vs 4.4% for the control (40 accounts). That is a 1.7-point lift but a two-sided p-value of about 0.11, so not significant at the planned 0.05 level. The CRO kept the program because the capacity gain alone justified $2,000 a month, and extended the test for another cycle instead of declaring victory.

**What went wrong.**

- Shipping citations without verification first. "It has sources" felt safe, and it was not.
- Running every account nightly in month one cost about 4x the plan. Moving to trigger-based refresh (new job posts, new filings, account entering a sequence) fixed it.
- Brief open rate was 34% in week two because the brief lived only on the Account page. It rose above 80% only after it was added to the sequencing task view and managers asked "what did the brief say?" in pipeline reviews.

## 10. Reusable template

The full spec (system prompt, user prompt template, JSON schema, verification rules, CRM field mapping and eval rubric) is saved as [../templates/12-account-research-spec.yaml](../templates/12-account-research-spec.yaml). The schema validates under JSON Schema draft 2020-12. Core excerpt:

```yaml
system_prompt: |
  Use ONLY the documents provided between <doc> tags. Do not use prior knowledge.
  Every claim must include the doc_id and a verbatim quote of 30 words or fewer.
  If a field has no support, return null and status "not_found". Never guess.
  Do not infer headcount, revenue or budget from indirect hints.

output_schema (claim object):
  statement:  {type: string, maxLength: 300}
  confidence: {enum: [high, medium, low]}
  evidence:   [{doc_id, quote (<=240 chars), published, stale}]   # minItems: 1

verification_rules:
  V1_quote_exists:   quote is a substring of stored doc text  -> else drop claim
  V3_entity_match:   doc mentions account domain or legal name -> else drop doc, flag account
  V4_numbers_quoted: every digit in statement appears in quote -> else drop claim
  V6_account_gate:   unsupported / total <= 0.10               -> else "Needs Review", nothing to CRM
```

## Related playbooks

- [02-icp-development-and-segmentation.md](02-icp-development-and-segmentation.md): verified research fields become scoring inputs.
- [04-signal-based-outbound.md](04-signal-based-outbound.md): research is the "why now" behind a signal.
- [05-competitive-displacement.md](05-competitive-displacement.md): competitor-in-use claims feed displacement lists.
- [06-enterprise-account-penetration.md](06-enterprise-account-penetration.md): initiatives map to buying centers inside large accounts.
- [14-gtm-experimentation.md](14-gtm-experimentation.md): prove the reply-rate lift with a holdout.
