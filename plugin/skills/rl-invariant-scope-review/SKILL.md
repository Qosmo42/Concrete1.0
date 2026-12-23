---
name: rl-invariant-scope-review
description: Clarify what the product must support when domain identity, behavioral rules, or scope boundaries are uncertain. Use architecture review for design tradeoffs under settled requirements.
---

# Domain Invariants & Scope Review

## Understand

Begin read-only. Inspect relevant instructions, documentation, models, code, tests, and configuration. Reconstruct what users need to accomplish from their goals and commitments. Compare this with what the product supports today. Check who relies on existing behavior and stored data.

Trace consequential requirements to their sources. Code, tests, documentation, and agent notes derived from one assumption provide a single line of evidence. Seek independent confirmation before treating that assumption as a requirement.

## Investigate

Find where ambiguity, inconsistent rules, or hypothetical needs create extra work. Explore relevant questions and extend them to fit the domain.

- What identifies each entity? Which relationships, counts, and exceptions are valid?
- Do different names describe the same concept, or does one name hide distinct identities or lifecycles? Reconcile terms only where the rules agree.
- Who owns the data? Which source governs conflicts, defaults, and inferred intent?
- What must survive edits, synchronization, stale or partial data, failures, and recovery?
- What do dependencies actually guarantee? Which useful operations remain safe under uncertainty?
- What must users see or decide? What can stay internal?
- What scale and operating conditions matter? Which scenarios are excluded or merely hypothetical?

Separate verified facts, proposed invariants, implementation policies, explicit non-goals, and assumptions. Test proposed rules against counterexamples, including existing data. An undocumented pattern cannot establish a guarantee.

## Clarify

Lead with the most valuable simplifications, weighing benefit, effort, and risk. For each consequential ambiguity, give a concrete example, evidence, recommended rule, complexity it could remove, and meaningful tradeoffs.

Ask only about consequential gaps the evidence cannot resolve. Group related questions, recommend answers, and explain which decisions depend on them. Challenge assumptions where warranted. Revisit conclusions and look for further simplifications as answers arrive. Keep unresolved proposals conditional.

## Consolidate

Summarize agreed product behavior, invariants, boundaries, and remaining questions. Distinguish corrections under existing commitments from proposals that change user behavior, supported workflows, or compatibility. Identify divergences and prioritize corrective work. Indicate which rules belong in structure, validation, tests, or documentation and how to handle conflicting legacy data.

Preserve user intent, data integrity, privacy, security, accessibility, and necessary compatibility. Once decisions settle, update authoritative project documentation when authorized. Otherwise return proposed wording. Leave code, tests, and data unchanged unless implementation is explicitly requested.
