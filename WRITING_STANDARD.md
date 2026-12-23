# Writing standard for this repository

Every document in this repo is written for a CRO, VP Sales or head of RevOps at a venture-backed company. They have read a hundred generic sales playbooks. This one has to read like it was written by someone who has carried a number and built the systems behind it.

## Non-negotiables

1. **Operational, not inspirational.** Every recommendation names who does it, with what data, in which system, on what cadence, and how you know it worked. "Personalize outreach" is banned; "pull the last 90 days of job posts mentioning Snowflake from the account's careers page and reference the specific team in line 1" is the bar.
2. **Numbers carry their math.** Show formulas, not just results. `Pipeline needed = Quota / Win rate / (1 - slippage)`. Work at least one number through end to end.
3. **Label everything hypothetical.** All companies, people, results and benchmarks in examples are invented unless a real public source is cited inline. Use the tag `[Assumption]` after any invented number used as an input, and open every example with `> **Hypothetical example.** Company names, figures and results are invented for illustration.`
4. **No fake citations.** Do not attribute a statistic to a real firm (Gartner, Forrester, Bridge Group, OpenView, etc.) unless you have opened the source page and confirmed it. If you can't verify it, state it as an assumption instead. When you do cite, link the exact page.
5. **Technically feasible.** Name real, widely available tool categories and products where useful (Salesforce, HubSpot, Clay, Apollo, ZoomInfo, Common Room, Gong, Snowflake, dbt, n8n, Zapier, Outreach, Salesloft, LinkedIn Sales Navigator, Claude/LLM APIs), but describe the workflow so it works with substitutes. No invented product capabilities.
6. **Commercially intelligent.** Tie every play to revenue mechanics: pipeline, win rate, ACV, cycle time, CAC payback, NRR, gross margin. Say what the play costs (time, tools, opportunity cost) and when NOT to run it.
7. **Voice.** American English. Direct, confident, specific. Short paragraphs, tables where they help, checklists for execution. No filler ("In today's fast-paced world"), no hype words ("revolutionize", "game-changer", "supercharge", "unlock"), avoid em-dashes (use commas, colons, or periods). No emoji.

## Playbook structure (exact headings, in this order)

```
# NN · Playbook title

> One-sentence thesis of the play.

| | |
|---|---|
| **Owner** | ... |
| **Time to first signal** | ... |
| **Best fit stage** | ... |
| **Primary metric** | ... |

## 1. The business problem
## 2. When to use this (and when not to)
## 3. Required data and technology
## 4. Execution workflow
## 5. Example messaging
## 6. Automation opportunities
## 7. Metrics and success criteria
## 8. Failure modes
## 9. Realistic example
## 10. Reusable template
## Related playbooks
```

- Section 3: a table of data inputs (field, source, refresh cadence, owner) and a tech stack table (layer, example tools, build vs buy note).
- Section 4: numbered steps with owner and SLA per step; include decision gates.
- Section 5: at least 3 real-sounding messages (email, LinkedIn, call opener or exec note) with the variables shown in `{{braces}}`, plus a one-line note on why each works. Keep cold emails under 90 words.
- Section 6: a table: task, automation approach, human-in-the-loop checkpoint, risk if fully automated.
- Section 7: leading and lagging indicators with target ranges marked `[Assumption]` unless sourced, and the formula for each.
- Section 8: at least 5 failure modes, each with symptom, root cause, fix.
- Section 9: a worked hypothetical example with numbers and an outcome, including what went wrong.
- Section 10: a copy-paste template (markdown table, YAML, or CSV block). Also save it as a standalone file in `templates/` and link to it.
- Target length: 2,000 to 3,200 words per playbook. Depth beats breadth.
